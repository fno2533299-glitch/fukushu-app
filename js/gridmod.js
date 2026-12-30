// 1.36.0 火力の改造（再生・再熱・超臨界圧・水素冷却・燃料の転換）：研究で開き、発電所ごとに工事する。工事中は発電所が止まる
// 効率の上限は griddata.js の plantChain（方式・発電機・燃料で変わる）、燃料・最低出力は plantFuel・plantMin
// 画面は gridplant.js の「改造」の欄。払い方（コイン・円・社債・肩代わり）は建設と同じ（gridsel.js の pay）

import {
  YEAR_DAYS, buildPrice, defaultTurbine, ERAS, HYDRO_VIEW, hydroCavK, hydroHeadOf, hydroTurbEtaOf, hydroUnits, nodeOf, PLANT_VIEW, plantChain, plantCyc, plantEra, plantFuel, plantMin, PLANTS, TURBINES, turbineAllowed, turbOff,
} from './griddata.js';
import { geoDecay, geoSteam, geoUsed, geoWellRatio, geoWells, GEO_WELL_K, isGeo } from './gridgeo.js';
import { BESS_KINDS, bessCapK, bessHeat, bessKind, bessPartK, storeMax } from './gridbess.js'; // 1.76.0
import { addReport, fmtKw, note } from './gridevents.js';
import { buildHours, eraStatus } from './gridbuild.js';
import { fuelPrice, plantEff } from './gridnet.js';
import { isVs, VS } from './gridvs.js'; // 1.83.0
import { techDone, techOf } from './gridtech.js';

// 対象（types）・前の方式（from）→ 方式（to）・燃料（fuelFrom → fuelTo）・開く時代と研究・費用の割合・工期の倍率（建設の時間 ×）
export const PLANT_MODS = {
  regen: { name: '再生（給水加熱器）', short: '再生', types: ['acCoal'], from: 'small', to: 'small_regen', era: 3, tech: 'regen', costK: 0.15, buildK: 0.3 },
  reheat: { name: '高温高圧＋再熱', short: '再熱', types: ['bigCoal'], from: 'regen', to: 'reheat', era: 6, tech: 'reheat', costK: 0.25, buildK: 0.5 },
  sc: { name: '超臨界圧（貫流ボイラ）', short: '超臨界', types: ['bigCoal', 'oilFire'], from: 'reheat', to: 'sc', era: 6, tech: 'sc', costK: 0.35, buildK: 0.7, need: 'reheat' },
  h2: { name: '発電機の水素冷却', short: '水素冷却', types: ['acCoal', 'bigCoal', 'oilFire', 'lngFire'], era: 5, tech: 'h2cool', costK: 0.06, buildK: 0.2 },
  toOil: { name: '燃料の転換（石炭 → 重油）', short: '重油', types: ['acCoal', 'bigCoal'], fuelFrom: 'coal', fuelTo: 'oil', coast: true, era: 5, tech: 'oilConv', costK: 0.15, buildK: 0.3 },
  toCoal: { name: '燃料の転換（重油 → 石炭）', short: '石炭', types: ['acCoal', 'bigCoal', 'oilFire'], fuelFrom: 'oil', fuelTo: 'coal', era: 6, tech: 'coalConv', costK: 0.3, buildK: 0.5 },
  low: { name: '低負荷運転（変圧運転）', short: '低負荷', types: ['bigCoal', 'oilFire', 'lngFire'], era: 6, tech: 'lowLoad', costK: 0.12, buildK: 0.3 }, // 1.58.0 最低出力を下げる（griddata.js の LOW_MIN）
  vs: { name: '可変速（二重給電誘導機）', short: '可変速', types: ['pumped'], era: 6, tech: 'varSpeed', costK: 0.2, buildK: 0.3 }, // 1.83.0 回転子を三相の巻線に替え、励磁装置と水車も替える（gridvs.js）
};
export const PLANT_MOD_KEYS = Object.keys(PLANT_MODS);
export const CYC_SHORT = { small: '低圧', small_regen: '再生', regen: '再生', reheat: '再熱', sc: '超臨界' };
export const MOD_WHY = {
  coast: '重油はタンカーで受け取るので、海沿いの発電所だけ',
  shock: '石油危機のあとに研究できる',
  work: '工事中',
  build: '発電所の建設が終わってから',
};
export const plantModding = (p, t) => !!p && p.modAt > t;
const isCoast = (G, p) => (nodeOf(G, p.site)?.tags || []).includes('coast');

// 発電所の詳細・運転パネルに出す方式の短い名前（改造したときだけ。例「再熱・水素冷却」「重油に転換」）
export function plantModTag(p) {
  if (isVs(p)) return '可変速';
  if (!p || !PLANT_VIEW[p.type]?.cyc) return '';
  const out = [];
  const cyc = plantCyc(p);
  if (cyc !== PLANT_VIEW[p.type].cyc) out.push(CYC_SHORT[cyc]);
  if (p.h2) out.push('水素冷却');
  if (p.low) out.push('低負荷');
  const f = plantFuel(p);
  if (f !== PLANTS[p.type].fuel) out.push(f === 'oil' ? '重油に転換' : '石炭に転換');
  return out.join('・');
}

// 改造の状態：{ st: 'done' | 'can' | 'lock' | 'no' | 'hide', why }（選ぶ前の判定。得かどうかは出さない）
export function plantModState(G, lc, p, key) {
  const M = PLANT_MODS[key];
  if (!M || !p || !(PLANT_VIEW[p.type]?.cyc || p.type === 'pumped')) return { st: 'hide' };
  const cyc = plantCyc(p);
  const fuel = plantFuel(p);
  const base = PLANTS[p.type].fuel;
  // 済み・出さない
  if (key === 'regen' && p.type === 'bigCoal') return { st: 'done', built: true, why: '大型の石炭火力は、建てたときから給水加熱器が 2 段付いている' };
  if (!M.types.includes(p.type)) return { st: 'hide' };
  if (M.to) {
    if (cyc === M.to || (key === 'reheat' && cyc === 'sc')) return { st: 'done' };
  }
  if (key === 'h2' && p.h2) return { st: 'done' };
  if (key === 'low' && p.low) return { st: 'done' };
  if (key === 'vs' && p.vs) return { st: 'done' };
  if (key === 'toOil' && fuel === 'oil') return base === 'oil' ? { st: 'hide' } : { st: 'done' };
  if (key === 'toCoal' && fuel === 'coal') return base === 'oil' ? { st: 'done' } : { st: 'hide' };
  // できない・まだ
  if (M.coast && !isCoast(G, p)) return { st: 'no', why: MOD_WHY.coast };
  const es = eraStatus(G, M.era, 0, lc);
  if (es === 'no' || (G?.era || 1) < M.era) return { st: 'lock', era: true, why: `${ERAS[M.era - 1].name}から` };
  if (M.from && cyc !== M.from) {
    if (M.need) return { st: 'lock', why: `先に「${PLANT_MODS[M.need].name}」が要る` };
    return { st: 'hide' };
  }
  if (!techDone(G, M.tech, lc)) {
    if (techOf(M.tech)?.oilShock && G?.lastOilShock == null) return { st: 'lock', tech: M.tech, why: MOD_WHY.shock };
    return { st: 'lock', tech: M.tech, why: `研究「${techOf(M.tech)?.name || M.name}」が済むと改造できる` };
  }
  if (p.readyAt > G.t) return { st: 'lock', why: MOD_WHY.build };
  if (plantModding(p, G.t)) return { st: 'lock', why: MOD_WHY.work };
  return { st: 'can' };
}

// 見積もり：費用＝その発電所の建設費 × 割合（試作なら 3 倍）を、建てた時代の倍率・定着の値引きで。工期＝建設の時間 × 倍率
export function quotePlantMod(G, lc, plantId, key) {
  const p = (G.plants || []).find((x) => x.id === plantId);
  if (!p) return { ok: false, why: '発電所がない' };
  const M = PLANT_MODS[key];
  if (!M) return { ok: false, why: '改造が見つからない' };
  const s = plantModState(G, lc, p, key);
  if (s.st === 'done') return { ok: false, done: true, why: s.why || 'もう改造してある' };
  if (s.st === 'hide') return { ok: false, why: 'この発電所ではできない改造' };
  if (s.st !== 'can') return { ok: false, ...s };
  const D = PLANTS[p.type];
  const proto = eraStatus(G, M.era, 0, lc) === 'proto';
  const base = Math.max(50, Math.round((p.cost || 0) * M.costK * (proto ? 3 : 1)));
  const hours = Math.max(1, Math.round(buildHours(D.build, lc, D.perf, G) * M.buildK));
  const pr = buildPrice(base, plantEra(p.type, p.kw), lc, D.perf);
  return { ok: true, ...pr, base, hours, proto, plant: p, key, mod: M };
}

// 前後の表の材料（いまの出力で比べる。止まっていれば定格）
export function plantModSnap(G, lc, p, refKw = null) {
  if (p.type === 'pumped') return { lo: isVs(p) ? VS.lo : 1 }; // 1.83.0 くみ上げの入力を下げられる所
  const eff = plantEff(p, lc, G);
  const fuel = plantFuel(p);
  const c = plantChain(p);
  const kw = refKw ?? Math.max(0, G.last?.plants?.[p.id] || 0);
  const ref = kw > 1e-6 ? kw : p.kw;
  const cost = fuelPrice(G, G.t, p.site, fuel) / eff;
  return { eff, top: c?.top || 0, cost, day: cost * ref * 24, kw: ref, cyc: plantCyc(p), fuel, aux: c?.aux || 0, min: plantMin(p) };
}

export function startPlantMod(G, lc, plantId, key) {
  const q = quotePlantMod(G, lc, plantId, key);
  if (!q.ok) return q;
  const p = q.plant;
  p.modAt = G.t + q.hours;
  p.modKey = key;
  p.modFrom = { t: G.t, yen: q.yen, cost: q.cost, hours: q.hours, before: plantModSnap(G, lc, p) };
  // 工事のあいだは止まる（起動の途中も取りやめ）
  p.on = false;
  p.onAt = null;
  p.offAt = null;
  note(G, `${nodeOf(G, p.site).name}の${PLANTS[p.type].short}で${q.mod.name}の工事を始めた（工事中は止まる）`);
  return { ...q, readyAt: p.modAt };
}

// 工事の完成（毎時）。方式・燃料・発電機を替え、前後の表を p.modLast に残して報告する
export function finishPlantMods(G, lc, t) {
  for (const p of G.plants || []) {
    if (!p.modKey || p.modAt > t) continue;
    const key = p.modKey;
    const M = PLANT_MODS[key];
    const from = p.modFrom || {};
    delete p.modAt;
    delete p.modKey;
    delete p.modFrom;
    if (!M) continue;
    if (M.to) p.cyc = M.to;
    if (key === 'h2') p.h2 = true;
    if (key === 'low') p.low = true;
    if (key === 'vs') {
      finishVs(G, p, from, t);
      continue;
    }
    if (M.fuelTo) p.fuel = M.fuelTo === PLANTS[p.type].fuel ? undefined : M.fuelTo;
    if (p.fuel === undefined) delete p.fuel;
    const before = from.before || null;
    const after = plantModSnap(G, lc, p, before?.kw ?? null);
    p.modLast = { key, t, days: Math.max(1, Math.round((from.hours || 24) / 24)), yen: from.yen || 0, before, after };
    (p.mods ||= []).push(key);
    const where = `${nodeOf(G, p.site).name}の${PLANTS[p.type].short}`;
    const pc = (x) => `${(x * 100).toFixed(1)}%`;
    const effTxt = key === 'low' ? `最低出力 ${before ? `${Math.round(before.min * 100)}% → ` : ''}${Math.round(after.min * 100)}%（${fmtKw(after.min * p.kw)}）` : before ? `送電端 ${pc(before.eff)} → ${pc(after.eff)}${Math.abs(before.top - after.top) > 1e-6 ? `、上限 ${pc(before.top)} → ${pc(after.top)}` : ''}` : `送電端 ${pc(after.eff)}`;
    note(G, `${where}で${M.name}の工事が終わった（${effTxt}）`);
    const save = before ? before.day - after.day : 0;
    addReport(G, {
      title: `火力の改造：${M.name}`,
      what: `${where}（${fmtKw(p.kw)}）で${M.name}の工事が終わった。${effTxt}・燃料費 ${before ? `${before.cost.toFixed(2)} → ` : ''}${after.cost.toFixed(2)} 円/kWh。${key !== 'low' && save > 0 && p.modLast.yen > 0 ? `1 日の燃料費が約 ${Math.round(save).toLocaleString('ja-JP')} 円安くなり、改造の円は約 ${Math.round(p.modLast.yen / save).toLocaleString('ja-JP')} 日で取り戻せる見込み。` : ''}${Math.abs(after.eff - before?.eff) < 1e-6 && after.top > (before?.top || 0) ? 'いまの効率は、火力の単元の定着で上限に近づく。' : ''}くわしくは「発電所を見る」の改造の欄。`,
      units: ['generation-U06', 'generation-U05'],
      ok: true,
    });
  }
}

// 1.83.0 可変速への改造が終わった
function finishVs(G, p, from, t) {
  p.vs = true;
  p.modLast = { key: 'vs', t, days: Math.max(1, Math.round((from.hours || 24) / 24)), yen: from.yen || 0, before: from.before || { lo: 1 }, after: { lo: VS.lo } };
  (p.mods ||= []).push('vs');
  const where = `${nodeOf(G, p.site).name}の${PLANTS[p.type].short}`;
  note(G, `${where}で${PLANT_MODS.vs.name}の工事が終わった`);
  addReport(G, {
    title: `揚水の改造：${PLANT_MODS.vs.name}`,
    what: `${where}（${fmtKw(p.kw)}）で、回転子を三相の巻線に替える工事が終わった。くみ上げ中の電力は、1 台ずつ ${Math.round(VS.lo * 100)}〜100% の間で変えられる。周波数がずれると、くみ上げの電力を増減して受け止める。くわしくは「発電所を見る」の可変速の欄。`,
    units: ['generation-U04', 'machinery-2-U04'],
    ok: true,
  });
}

// 地点の発電所のうち、いま改造できる数（発電所を見るの見出し「改造できる ◯」）
export const plantModCan = (G, lc, p) => PLANT_MOD_KEYS.filter((k) => plantModState(G, lc, p, k).st === 'can').length;

// ---- 1.48.0 水車の取り替え工事（流れ込み・調整池・貯水池：1 台ずつ取り替え。工事中は残りの台で発電）----
export const TURB_SWAP_TYPES = ['ror', 'pond', 'dam'];
export const TURB_ORDER = ['pelton', 'francis', 'diag', 'prop'];
export const TURB_ERA = { pelton: 2, francis: 2, prop: 5, diag: 6 };
export const TURB_TECH = { pelton: null, francis: 'turbFrancis', prop: 'turbKaplan', diag: 'turbDiag' };
export const TURB_SWAP_COST_K = 0.2;
export const TURB_SWAP_BUILD_K = 0.1;

export const turbSwapping = (p, t) => !!(p?.turbWork && p.turbWork.until > t);

// 水車が開いているか（建設・取り替え共用）。forSwap：取り替えの文言にする
export function turbOpenState(G, lc, k, forSwap = false) {
  const T = TURBINES[k];
  if (!T) return { ok: false, why: '水車が見つからない' };
  const era = TURB_ERA[k] || 2;
  if (era > 2 && (G?.era || 1) < era) {
    return { ok: false, era: true, why: `${ERAS[era - 1].name}から` };
  }
  const tid = TURB_TECH[k];
  if (tid && !techDone(G, tid, lc)) {
    return { ok: false, tech: tid, why: `研究「${techOf(tid)?.name || T.name}」が済むと${forSwap ? '取り替えられる' : '選べる'}` };
  }
  return { ok: true };
}

// 建設時の初期水車：既定の水車が開いていればそれ、なければ開いている水車のうち落差の外れがいちばん小さいもの（同値は pelton → francis → diag → prop）
export function defaultOpenTurbine(G, lc, type, node = null, H = null) {
  if (type === 'pumped') return 'pumpt';
  const h = H ?? node?.hH ?? HYDRO_VIEW[type]?.H ?? 100;
  const def = defaultTurbine(type, node, h);
  if (turbOpenState(G, lc, def).ok) return def;
  const opens = TURB_ORDER.filter((k) => turbineAllowed(type, k) && turbOpenState(G, lc, k).ok);
  if (!opens.length) return def;
  return opens.reduce((best, k) => (Math.abs(turbOff(k, h)) < Math.abs(turbOff(best, h)) - 1e-9 ? k : best), opens[0]);
}

// 取り替えの状態：{ st: 'now' | 'can' | 'lock' | 'hide', why }
export function turbSwapState(G, lc, p, k) {
  if (!p || !TURB_SWAP_TYPES.includes(p.type) || !turbineAllowed(p.type, k)) return { st: 'hide' };
  const cur = p.turb && turbineAllowed(p.type, p.turb) ? p.turb : defaultTurbine(p.type, nodeOf(G, p.site));
  if (k === cur) return { st: 'now' };
  const open = turbOpenState(G, lc, k, true);
  if (!open.ok) return { st: 'lock', ...open };
  if (p.readyAt > G.t) return { st: 'lock', why: MOD_WHY.build };
  if (turbSwapping(p, G.t)) return { st: 'lock', why: MOD_WHY.work };
  if (p.convUntil > G.t) return { st: 'lock', why: '周波数をそろえる工事中' };
  return { st: 'can' };
}

// 見積もり：費用＝p.cost × 0.2（試作の発電所 p.proto なら ×3）を buildPrice で。工期＝1 台あたり建設の時間の 1 割 × 台数
export function quoteTurbSwap(G, lc, plantId, k) {
  const p = (G.plants || []).find((x) => x.id === plantId);
  if (!p) return { ok: false, why: '発電所がない' };
  const T = TURBINES[k];
  if (!T || !TURB_SWAP_TYPES.includes(p.type) || !turbineAllowed(p.type, k)) {
    return { ok: false, why: 'この発電所では取り替えられない水車' };
  }
  const s = turbSwapState(G, lc, p, k);
  if (s.st === 'now') return { ok: false, now: true, why: 'いまの水車' };
  if (s.st !== 'can') return { ok: false, ...s };
  const D = PLANTS[p.type];
  const node = nodeOf(G, p.site);
  const cur = p.turb && turbineAllowed(p.type, p.turb) ? p.turb : defaultTurbine(p.type, node);
  const units = hydroUnits(p.kw, node);
  const base = Math.max(50, Math.round((p.cost || 0) * TURB_SWAP_COST_K * (p.proto ? 3 : 1)));
  const per = Math.max(1, Math.round(buildHours(D.build, lc, D.perf, G) * TURB_SWAP_BUILD_K));
  const hours = per * units;
  const pr = buildPrice(base, plantEra(p.type, p.kw), lc, D.perf);
  return { ok: true, ...pr, base, per, units, hours, plant: p, from: cur, to: k, turb: T };
}

// 前後の表の材料（川の水 100% として比べる）
export function turbSwapSnap(G, p, turbKey = null) {
  const node = nodeOf(G, p.site);
  const k = turbKey || (p.turb && turbineAllowed(p.type, p.turb) ? p.turb : defaultTurbine(p.type, node));
  const H = hydroHeadOf(G, p);
  const etaT = hydroTurbEtaOf(k, H);
  const etaTRated = TURBINES[k]?.eff || 1;
  const turbK = etaT / etaTRated;
  const capMax = (p.kw || 0) * turbK;
  const dayMwh = (capMax * 24) / 1000;
  const cavK = hydroCavK(G, { ...p, turb: k, H });
  return { turb: k, H, etaT, turbK, capMax, dayMwh, cavK };
}

export function startTurbSwap(G, lc, plantId, k) {
  const q = quoteTurbSwap(G, lc, plantId, k);
  if (!q.ok) return q;
  const p = q.plant;
  const before = turbSwapSnap(G, p, q.from);
  p.turbWork = {
    to: k,
    from: q.from,
    n: 0,
    units: q.units,
    per: q.per,
    nextAt: G.t + q.per,
    until: G.t + q.hours,
    yen: q.yen,
    cost: q.cost,
    before,
  };
  if (q.units <= 1) {
    p.on = false;
    p.onAt = null;
    p.offAt = null;
  }
  note(G, `${nodeOf(G, p.site).name}の水力で${TURBINES[k].name}への取り替え工事を始めた（${q.units}台・1台ずつ）`);
  return { ...q, readyAt: p.turbWork.until };
}

// 工事の進行・完成（毎時）。1 台ずつ進め、全部の台が終わったときに p.turb を替えて報告する
export function finishTurbSwaps(G, lc, t) {
  for (const p of G.plants || []) {
    if (!p.turbWork) continue;
    const nm = nodeOf(G, p.site)?.name || p.site;
    while (p.turbWork && p.turbWork.nextAt <= t) {
      p.turbWork.n++;
      if (p.turbWork.n < p.turbWork.units) {
        p.turbWork.nextAt += p.turbWork.per;
        note(G, `${nm}の水力：${p.turbWork.n} 号機の水車の取り替えが終わった（残り ${p.turbWork.units - p.turbWork.n} 台）`);
      } else {
        const w = p.turbWork;
        delete p.turbWork;
        const from = w.from || p.turb || defaultTurbine(p.type, nodeOf(G, p.site));
        p.turb = w.to;
        const before = w.before || turbSwapSnap(G, p, from);
        const after = turbSwapSnap(G, p, w.to);
        p.turbLast = { from, to: w.to, t, units: w.units, yen: w.yen || 0, before, after };
        const H = after.H;
        const bad = turbOff(w.to, H) !== 0 && after.turbK < before.turbK - 1e-9;
        const hTxt = Math.round(H * 10) / 10;
        const pc = (x) => `${(x * 100).toFixed(1)}%`;
        const kwFmt = (x) => Math.round(x).toLocaleString('ja-JP');
        note(G, `${nm}の水力：${TURBINES[w.to].name}への取り替えが終わった（全 ${w.units} 台）`);
        addReport(G, {
          title: `水車の取り替え：${TURBINES[w.to].name}`,
          what: `${nm}の水力（${kwFmt(p.kw)} kW・有効落差 ${hTxt} m）で${TURBINES[from].name} ${w.units} 台を${TURBINES[w.to].name}に取り替えた。水車の効率 ${pc(before.etaT)} → ${pc(after.etaT)}・出せる上限 ${kwFmt(before.capMax)} → ${kwFmt(after.capMax)} kW・キャビテーションの故障 ×${before.cavK} → ×${after.cavK}。くわしくは「発電所を見る」の水車の取り替えの欄。${bad ? 'この落差には合わない水車なので、同じ水で出せる電気が減った。' : ''}`,
          units: ['generation-U03', 'generation-U04', 'denken3-denryoku-U01'],
          ok: after.turbK >= before.turbK - 1e-9 && after.cavK <= before.cavK,
        });
      }
    }
  }
}

export const turbSwapCan = (G, lc, p) => TURB_ORDER.filter((k) => turbSwapState(G, lc, p, k).st === 'can').length;

// ---- 1.72.0 地熱の補充井：1 本掘ると、蒸気が井戸 1 本分（1 ÷ 生産井の数）戻る。ほかの井戸は使い続けるので、発電は止まらない ----
export const GEO_DRILL_H = 240; // 1 本を掘る時間（ゲームの値。史実の資料では 1 本に約 4〜6 か月）
export const geoGain = (p) => Math.min(1 - geoSteam(p), 1 / geoWells(p));
export const geoDrilling = (p, t) => p?.drillAt > t;
export function quoteGeoWell(G, lc, plantId) {
  const p = (G.plants || []).find((x) => x.id === plantId);
  if (!isGeo(p)) return { ok: false, why: '地熱発電所がない' };
  if (p.readyAt > G.t) return { ok: false, why: MOD_WHY.build };
  if (geoDrilling(p, G.t)) return { ok: false, why: '補充井を掘っている途中', doing: true };
  if (geoSteam(p) > 0.995) return { ok: false, why: '蒸気は、ほとんど減っていない', full: true };
  const D = PLANTS.geo, n = geoWells(p), size = D.sizes.find((z) => z[0] === p.kw)?.[1] || p.cost;
  const base = Math.max(50, Math.round((size * GEO_WELL_K * geoWellRatio(p.site, p.gm, p.gT)) / n));
  return { ok: true, ...buildPrice(base, plantEra(p.type, p.kw), lc, D.perf), base, hours: buildHours(GEO_DRILL_H, lc, D.perf, G), plant: p, wells: n, gain: geoGain(p) };
}
export function startGeoWell(G, lc, plantId) {
  const q = quoteGeoWell(G, lc, plantId);
  if (!q.ok) return q;
  q.plant.drillAt = G.t + q.hours;
  note(G, `${nodeOf(G, q.plant.site).name}の地熱で、補充井を掘り始めた（発電は続ける）`);
  return { ...q, readyAt: q.plant.drillAt };
}
// 毎時：蒸気の減り（休止中は減らない）・補充井の完成・井戸 1 本分減ったときのお知らせ（掘るまで 1 回だけ）
export function geoHour(G, lc, t) {
  for (const p of G.plants || []) {
    if (!isGeo(p) || p.readyAt > t) continue;
    const nm = nodeOf(G, p.site)?.name || p.site;
    if (!p.idle) {
      const used = geoUsed(G.plants.filter((x) => x.readyAt <= t && !x.idle), p.site);
      p.stm = geoSteam({ stm: geoSteam(p) * (1 - geoDecay(p, used).all / (YEAR_DAYS * 24)) });
    }
    if (p.drillAt && p.drillAt <= t) {
      const a = geoSteam(p);
      delete p.drillAt;
      delete p.stmTold;
      p.stm = Math.min(1, a + geoGain(p));
      p.wellsAdd = (p.wellsAdd || 0) + 1;
      note(G, `${nm}の地熱：補充井ができた（出せる上限 ${fmtKw(p.kw * a)} → ${fmtKw(p.kw * p.stm)}）`);
    }
    if (!p.stmTold && !p.drillAt && 1 - geoSteam(p) >= 1 / geoWells(p) - 1e-9) {
      p.stmTold = true;
      const d = geoDecay(p, geoUsed(G.plants, p.site));
      addReport(G, {
        title: '地熱の蒸気が減ってきた',
        what: `${nm}の地熱発電所（${fmtKw(p.kw)}）で、井戸 1 本分の蒸気が減り、出せる上限が ${fmtKw(p.kw * geoSteam(p))} になった。いまの減り方は 1 年に約 ${(d.all * 100).toFixed(1)}%${d.scale > 0.0005 ? `（うち ${(d.scale * 100).toFixed(1)}% は、冷えた熱水からシリカが析出して井戸が詰まる分）` : ''}。「発電所を見る」から補充井を掘れる。`,
        units: ['generation-U10', 'denken3-denryoku-U04'],
      });
    }
  }
}

// ---- 1.76.0 蓄電池の工事：電池の取り替え（減った容量を戻す）と、レドックスフローのタンクの追加（出せる時間だけを伸ばす）。1 台ずつ進めるので、充電と放電は止まらない ----
export const BESS_WORK_H = { cell: 96, tank: 120 }; // 工期（ゲームの値）
export const BESS_WORK_NAME = { cell: '電池の取り替え', tank: 'タンクの追加' };
export const BESS_WORN = 0.8; // 容量がここまで減ったら知らせる（寿命の目安。JST の資料も 80% までを寿命とみている）
export function quoteBessWork(G, lc, plantId, k) {
  const p = (G.plants || []).find((x) => x.id === plantId), K = p?.type === 'bess' ? bessKind(p) : null;
  if (!K || !BESS_WORK_H[k]) return { ok: false, why: '工事できる蓄電池がない' };
  if (p.readyAt > G.t) return { ok: false, why: MOD_WHY.build };
  if (p.bwk) return { ok: false, why: `${BESS_WORK_NAME[p.bwk.k]}の途中`, doing: true };
  if (k === 'cell' && !K.cell) return { ok: false, why: '電解液は使い続けられるので、取り替えはいらない' };
  if (k === 'cell' && bessCapK(p) > 0.97) return { ok: false, why: '容量は、ほとんど減っていない', full: true };
  if (k === 'tank' && !K.tank) return { ok: false, why: 'タンクを足せるのは、レドックスフロー電池だけ' };
  if (k === 'tank' && p.bh + K.tank > K.max) return { ok: false, why: `タンクは ${K.max} 時間分まで`, full: true };
  const D = PLANTS.bess, size = D.sizes.find((z) => z[0] === p.kw)?.[1] || p.kw * 2.5;
  const base = Math.max(50, Math.round(size * bessPartK(k === 'cell' ? K.cell * p.bh : K.kwhc * K.tank)));
  return { ok: true, ...buildPrice(base, plantEra(p.type, p.kw), lc, D.perf), base, hours: buildHours(BESS_WORK_H[k], lc, D.perf, G), plant: p, k, from: k === 'cell' ? bessCapK(p) : p.bh, to: k === 'cell' ? 1 : p.bh + K.tank };
}
export function startBessWork(G, lc, plantId, k) {
  const q = quoteBessWork(G, lc, plantId, k);
  if (!q.ok) return q;
  q.plant.bwk = { k, at: G.t + q.hours };
  note(G, `${nodeOf(G, q.plant.site).name}の${bessKind(q.plant).name}で、${BESS_WORK_NAME[k]}を始めた（充電と放電は続ける）`);
  return { ...q, readyAt: q.plant.bwk.at };
}
// 毎時：保温・工事の完成・容量が 8 割まで減ったときのお知らせ（取り替えるまで 1 回だけ）
export function bessWorkHour(G, t) {
  bessHeat(G, t);
  for (const p of G.plants || []) {
    if (p.type !== 'bess' || !p.bt || p.readyAt > t) continue;
    const K = BESS_KINDS[p.bt], nm = nodeOf(G, p.site)?.name || p.site;
    if (p.bwk && p.bwk.at <= t) {
      const k = p.bwk.k;
      delete p.bwk;
      if (k === 'cell') (p.cyc = 0), delete p.capTold;
      else p.bh += K.tank;
      note(G, `${nm}の${K.name}：${BESS_WORK_NAME[k]}が終わった（満タンで ${k === 'cell' ? `${p.bh} 時間分に戻った` : `${p.bh} 時間分`}）`);
    }
    if (p.store > storeMax(p)) p.store = storeMax(p); // 容量が減った分だけ、満タンの上限も下がる
    if (K.cell && !p.capTold && !p.bwk && bessCapK(p) <= BESS_WORN) {
      p.capTold = true;
      addReport(G, {
        title: '蓄電池の容量が減ってきた',
        what: `${nm}の${K.name}（${fmtKw(p.kw)}）は、充電と放電を ${Math.round(p.cyc).toLocaleString('ja-JP')} 回ぶん繰り返し、ためられる量が建てたときの 8 割になった。地点の詳細から電池を取り替えると、元に戻る。`,
        units: ['generation-U11', 'denken3-kikai-U08'],
      });
    }
  }
}
