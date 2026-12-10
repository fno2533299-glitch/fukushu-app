// 1.36.0 火力の改造（再生・再熱・超臨界圧・水素冷却・燃料の転換）：研究で開き、発電所ごとに工事する。工事中は発電所が止まる
// 効率の上限は griddata.js の plantChain（方式・発電機・燃料で変わる）、燃料・最低出力は plantFuel・plantMin
// 画面は gridplant.js の「改造」の欄。払い方（コイン・円・社債・肩代わり）は建設と同じ（gridsel.js の pay）

import { buildPrice, ERAS, nodeOf, PLANT_VIEW, plantChain, plantCyc, plantEra, plantFuel, plantMin, PLANTS } from './griddata.js';
import { addReport, fmtKw, note } from './gridevents.js';
import { buildHours, eraStatus } from './gridbuild.js';
import { fuelPrice, plantEff } from './gridnet.js';
import { techDone, techOf } from './gridtech.js';

// 対象（types）・前の方式（from）→ 方式（to）・燃料（fuelFrom → fuelTo）・開く時代と研究・費用の割合・工期の倍率（建設の時間 ×）
export const PLANT_MODS = {
  regen: { name: '再生（給水加熱器）', short: '再生', types: ['acCoal'], from: 'small', to: 'small_regen', era: 3, tech: 'regen', costK: 0.15, buildK: 0.3 },
  reheat: { name: '高温高圧＋再熱', short: '再熱', types: ['bigCoal'], from: 'regen', to: 'reheat', era: 6, tech: 'reheat', costK: 0.25, buildK: 0.5 },
  sc: { name: '超臨界圧（貫流ボイラ）', short: '超臨界', types: ['bigCoal', 'oilFire'], from: 'reheat', to: 'sc', era: 6, tech: 'sc', costK: 0.35, buildK: 0.7, need: 'reheat' },
  h2: { name: '発電機の水素冷却', short: '水素冷却', types: ['acCoal', 'bigCoal', 'oilFire', 'lngFire'], era: 5, tech: 'h2cool', costK: 0.06, buildK: 0.2 },
  toOil: { name: '燃料の転換（石炭 → 重油）', short: '重油', types: ['acCoal', 'bigCoal'], fuelFrom: 'coal', fuelTo: 'oil', coast: true, era: 5, tech: 'oilConv', costK: 0.15, buildK: 0.3 },
  toCoal: { name: '燃料の転換（重油 → 石炭）', short: '石炭', types: ['acCoal', 'bigCoal', 'oilFire'], fuelFrom: 'oil', fuelTo: 'coal', era: 6, tech: 'coalConv', costK: 0.3, buildK: 0.5 },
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
  if (!p || !PLANT_VIEW[p.type]?.cyc) return '';
  const out = [];
  const cyc = plantCyc(p);
  if (cyc !== PLANT_VIEW[p.type].cyc) out.push(CYC_SHORT[cyc]);
  if (p.h2) out.push('水素冷却');
  const f = plantFuel(p);
  if (f !== PLANTS[p.type].fuel) out.push(f === 'oil' ? '重油に転換' : '石炭に転換');
  return out.join('・');
}

// 改造の状態：{ st: 'done' | 'can' | 'lock' | 'no' | 'hide', why }（選ぶ前の判定。得かどうかは出さない）
export function plantModState(G, lc, p, key) {
  const M = PLANT_MODS[key];
  if (!M || !p || !PLANT_VIEW[p.type]?.cyc) return { st: 'hide' };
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
    if (key === 'toCoal' && G?.lastOilShock == null) return { st: 'lock', tech: M.tech, why: MOD_WHY.shock };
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
    if (M.fuelTo) p.fuel = M.fuelTo === PLANTS[p.type].fuel ? undefined : M.fuelTo;
    if (p.fuel === undefined) delete p.fuel;
    const before = from.before || null;
    const after = plantModSnap(G, lc, p, before?.kw ?? null);
    p.modLast = { key, t, days: Math.max(1, Math.round((from.hours || 24) / 24)), yen: from.yen || 0, before, after };
    (p.mods ||= []).push(key);
    const where = `${nodeOf(G, p.site).name}の${PLANTS[p.type].short}`;
    const pc = (x) => `${(x * 100).toFixed(1)}%`;
    const effTxt = before ? `送電端 ${pc(before.eff)} → ${pc(after.eff)}${Math.abs(before.top - after.top) > 1e-6 ? `、上限 ${pc(before.top)} → ${pc(after.top)}` : ''}` : `送電端 ${pc(after.eff)}`;
    note(G, `${where}で${M.name}の工事が終わった（${effTxt}）`);
    const save = before ? before.day - after.day : 0;
    addReport(G, {
      title: `火力の改造：${M.name}`,
      what: `${where}（${fmtKw(p.kw)}）で${M.name}の工事が終わった。${effTxt}・燃料費 ${before ? `${before.cost.toFixed(2)} → ` : ''}${after.cost.toFixed(2)} 円/kWh。${save > 0 && p.modLast.yen > 0 ? `1 日の燃料費が約 ${Math.round(save).toLocaleString('ja-JP')} 円安くなり、改造の円は約 ${Math.round(p.modLast.yen / save).toLocaleString('ja-JP')} 日で取り戻せる見込み。` : ''}${Math.abs(after.eff - before?.eff) < 1e-6 && after.top > (before?.top || 0) ? 'いまの効率は、火力の単元の定着で上限に近づく。' : ''}くわしくは「発電所を見る」の改造の欄。`,
      units: ['generation-U06', 'generation-U05'],
      ok: true,
    });
  }
}

// 地点の発電所のうち、いま改造できる数（発電所を見るの見出し「改造できる ◯」）
export const plantModCan = (G, lc, p) => PLANT_MOD_KEYS.filter((k) => plantModState(G, lc, p, k).st === 'can').length;
