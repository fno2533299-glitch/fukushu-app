// 動く系統の計算（1.32.0）：照明の相談（商店街の売り場の照明。光束法）と型番・納品効果・寿命
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 数値はゲームの値。検算 試作/検算/検算_照明の相談_v1.mjs（全 24 通り）。内容決め 試作/照明の相談_内容決め.md

import { LOADS, newEconDay, nodeOf, rnd, YEAR_DAYS } from './griddata.js';
import { addReport, note } from './gridevents.js';
import { askKind, ensureMach, MACH_EVAL_YEARS, MACH_MAX_ASKS, MACH_MAX_MODELS, MACH_REP_GAIN, MACH_SPREAD_DAYS, MACH_ASK_HOURS, machUsageCounts } from './gridconsult.js';

export const LIGHT_ERA = 5; // 戦後復興（era 5）から
export const LIGHT_ROOM = { X: 10, Y: 15, H: 2.4, E: 300 }; // 売り場 間口 10 m × 奥行 15 m、作業面から器具まで 2.4 m、目標 300 lx（ゲームの値）
export const LIGHT_A = LIGHT_ROOM.X * LIGHT_ROOM.Y; // 150 m²
export const LIGHT_K = (LIGHT_ROOM.X * LIGHT_ROOM.Y) / (LIGHT_ROOM.H * (LIGHT_ROOM.X + LIGHT_ROOM.Y)); // 室指数 2.5
export const LIGHT_HOURS = 5 * 365; // 1 年の点灯時間（夕方 18〜22 時の 5 時間）
export const LIGHT_SHARE = 0.3; // 町の電灯の需要のうち店と街路の分（ゲームの値）
export const LIGHT_SRC = {
  inc: { name: '白熱電球 100 W', short: '白熱', code: 'IN', F: 1500, W: 100, color: true, glare: false, fix: { direct: 1500, semi: 2500 }, lamp: 100, life: 1000, text: '白熱電球：フィラメントを熱して光らせる。安くて色が自然だが、電力のほとんどが熱になる（約 15 lm/W）' },
  fl: { name: '蛍光灯 40 W', short: '蛍光灯', code: 'FL', F: 2400, W: 48, color: true, glare: false, fix: { direct: 6000, semi: 8000 }, lamp: 300, life: 5000, text: '蛍光灯：放電の紫外線で管の蛍光体を光らせる（安定器込み 48 W で約 50 lm/W）。1940 年に日本で実用化（法隆寺金堂）。戦後に広まった' },
  hg: { name: '水銀灯 400 W', short: '水銀灯', code: 'HG', F: 20000, W: 425, color: false, glare: true, fix: { direct: 40000, semi: 50000 }, lamp: 3000, life: 6000, text: '水銀灯：効率がよく（約 47 lm/W）、道路や工場の高い天井に向く。青白い光で、低い天井では 1 灯がまぶしい' },
};
export const LIGHT_FIX = {
  direct: { name: '直接形', code: 'D', text: '直接形：光のほとんどを下へ向ける。作業面に届く割合（照明率）が大きい' },
  semi: { name: '半間接形', code: 'S', text: '半間接形：光の多くを天井へ向け、反射させてから下へ届ける。まぶしさは減るが、届く割合（照明率）が小さい' },
};
export const LIGHT_ROOMC = {
  light: { name: '明るく塗り替える', short: '明るい', code: 'B', cost: 30000, text: '内装：天井と壁を明るい色にすると反射率が上がり、照明率が大きくなる（塗り替え 30,000 円）' },
  dark: { name: '今のまま（暗い）', short: '暗い', code: 'N', cost: 0, text: '内装：天井と壁が暗い色のままだと、当たった光を吸ってしまい照明率が小さい' },
};
export const LIGHT_U = { 'direct-light': 0.6, 'direct-dark': 0.48, 'semi-light': 0.4, 'semi-dark': 0.24 }; // K = 2.5 のときの照明率（ゲームの値）
export const LIGHT_CLEAN = {
  y1: { name: '年 1 回', code: '1', M: 0.65, cost: 1000, text: '掃除：器具とランプのほこりで光が減る。年 1 回だと保守率 M = 0.65（掃除代 1,000 円/年）' },
  y4: { name: '年 4 回', code: '4', M: 0.75, cost: 4000, text: '掃除：年 4 回にすると汚れが少なく、保守率 M = 0.75（掃除代 4,000 円/年）' },
};
export const LIGHT_STD_DESIGN = { src: 'inc', fix: 'direct', room: 'dark', clean: 'y1' }; // 今の売り場（おまかせ）
export const LIGHT_TRIGGERS = { app: '新しい電灯の申し込み', life: '照明の入れ替え' };
export const LIGHT_UNITS = ['denken3-kikai-U07', 'denken2-kikai-U07'];
export const LIGHT_WHY = '300 lx・光束・照明率・保守率・値段・寿命はゲームの値（照度基準 JIS Z 9110 は 1958 年制定。当時の売り場の値は確かめていない）';
export const LIGHT_ASK_P = 0.3; // 電灯の申し込みを受けたとき・入れ替えのときに相談が届く割合

export const lightOpen = (G) => (G?.era || 1) >= LIGHT_ERA;

export function normalizeLightDesign(raw = {}) {
  return {
    src: LIGHT_SRC[raw.src] ? raw.src : 'inc',
    fix: LIGHT_FIX[raw.fix] ? raw.fix : 'direct',
    room: LIGHT_ROOMC[raw.room] ? raw.room : 'dark',
    clean: LIGHT_CLEAN[raw.clean] ? raw.clean : 'y1',
  };
}
export function lightModelId(raw) {
  const d = normalizeLightDesign(raw);
  return `LT-${LIGHT_SRC[d.src].code}-${LIGHT_FIX[d.fix].code}-${LIGHT_ROOMC[d.room].code}-${LIGHT_CLEAN[d.clean].code}`;
}
export const lightDesignName = (raw) => {
  const d = normalizeLightDesign(raw);
  return `${LIGHT_SRC[d.src].name}・${LIGHT_FIX[d.fix].name}・内装 ${LIGHT_ROOMC[d.room].short}・掃除 ${LIGHT_CLEAN[d.clean].name}`;
};
// 光束法：N = E·A ÷ (F·U·M)（切り上げ。浮動小数の誤差で 1 灯増えないよう 1e-9 を引く）、できた平均照度 E' = N·F·U·M ÷ A
function calc(d) {
  const S = LIGHT_SRC[d.src];
  const U = LIGHT_U[`${d.fix}-${d.room}`];
  const M = LIGHT_CLEAN[d.clean].M;
  const raw = (LIGHT_ROOM.E * LIGHT_A) / (S.F * U * M);
  const N = Math.ceil(raw - 1e-9);
  const Eg = (N * S.F * U * M) / LIGHT_A;
  const kW = (N * S.W) / 1000;
  return { S, U, M, raw, N, Eg, kW };
}
const BASE_KW = calc(normalizeLightDesign(LIGHT_STD_DESIGN)).kW; // 今の売り場 9.70 kW
export const LIGHT_BASE_KW = BASE_KW;
const fmt = (v, n = 0) => v.toLocaleString('ja-JP', { minimumFractionDigits: n, maximumFractionDigits: n });

export function evaluateLight(raw) {
  const d = normalizeLightDesign(raw);
  const { S, U, M, raw: nRaw, N, Eg, kW } = calc(d);
  const r = kW / BASE_KW;
  const k = 1 - LIGHT_SHARE * (1 - r);
  const kWh = kW * LIGHT_HOURS;
  const rate = LOADS.lamp.rate;
  const cost = N * S.fix[d.fix] + LIGHT_ROOMC[d.room].cost;
  const lampYen = N * (LIGHT_HOURS / S.life) * S.lamp;
  const run = lampYen + LIGHT_CLEAN[d.clean].cost; // ランプ代＋掃除代（円/年）
  const yenYear = kWh * rate;
  const checks = [
    { key: 'lux', name: `平均照度 ${LIGHT_ROOM.E} lx 以上`, ok: Eg >= LIGHT_ROOM.E - 1e-9, val: `${fmt(Eg)} lx` },
    { key: 'color', name: '品物の色が自然に見える', ok: S.color, val: S.color ? '自然に見える' : '青白く、品物の色が違って見える' },
    { key: 'glare', name: 'まぶしくない', ok: !S.glare, val: S.glare ? '低い天井では光源がまぶしい' : 'まぶしくない' },
  ];
  const formula = `N = ${LIGHT_ROOM.E} × ${LIGHT_A} ÷ (${fmt(S.F)} × ${U.toFixed(2)} × ${M.toFixed(2)}) = ${fmt(LIGHT_ROOM.E * LIGHT_A)} ÷ ${fmt(S.F * U * M, Number.isInteger(S.F * U * M) ? 0 : 1)} = ${nRaw.toFixed(1)} → ${N} 灯`;
  return { id: lightModelId(d), d, kind: 'light', N, Eg, U, M, F: S.F, W: S.W, kW, r, k, kWh, rate, yenYear, cost, lampYen, run, checks, pass: checks.every((c) => c.ok), formula };
}
// 元が取れる年数（今の売り場と比べる。設備費 ÷（電気代＋ランプ代・掃除代の差））。減らないなら null
export function lightPayYears(ev) {
  const now = evaluateLight(LIGHT_STD_DESIGN);
  if (!(ev.r < 1 - 1e-9)) return null;
  return ev.cost / Math.max(1, (now.kWh - ev.kWh) * now.rate + (now.run - ev.run));
}

// ---- 町の電灯の load と結びつける（ld.light。寿命は工場と同じ ld.machAt・ld.machNext） ----
const kMemo = new Map();
export function lightFactor(raw) {
  const id = lightModelId(raw);
  if (!kMemo.has(id)) kMemo.set(id, evaluateLight(raw).k);
  return kMemo.get(id);
}
export function lampLoadFactor(ld) {
  if (!ld?.light || ld.light.auto) return 1;
  return lightFactor(ld.light);
}
function lightLifeRand(G, ld, salt = 0) {
  let h = ((G?.rng || 1) ^ ((G?.t || 0) * 2654435761) ^ (salt * 1597334677)) | 0;
  const s = `${ld?.id || ''}:${ld?.town || ''}:lt`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 2246822519) | 0;
  h = (h + 0x6d2b79f5) | 0;
  let x = Math.imul(h ^ (h >>> 15), 1 | h);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}
const lightLifeH = () => 5 * YEAR_DAYS * 24; // 実際の照明器具は 8〜10 年（日本照明工業会、未確認）。ゲームでは工場・電鉄と同じ 5 年
export function initLampLife(G, ld, { existing = false } = {}) {
  if (!ld || ld.type !== 'lamp') return;
  const age = existing ? Math.round(lightLifeH() * lightLifeRand(G, ld, 2)) : 0;
  ld.machAt = (G?.t || 0) - age;
  ld.machNext = ld.machAt + Math.round(lightLifeH() * (0.8 + 0.4 * lightLifeRand(G, ld, 1)));
}
export function applyLampLight(G, ld, { modelId = null, d = null, auto = false, lifeExisting = false } = {}) {
  if (!ld || ld.type !== 'lamp') return null;
  if (auto || !d) ld.light = { auto: true, ...LIGHT_STD_DESIGN, deliveredAt: G.t };
  else {
    const nd = normalizeLightDesign(d);
    ld.light = { modelId: modelId || lightModelId(nd), ...nd, deliveredAt: G.t };
  }
  initLampLife(G, ld, { existing: lifeExisting });
  return ld.light;
}
// 15 年分の総費用（設備費＋電気代）がいちばん安い ○ の型番（なければ今の売り場＝白熱）
export function pickLightForTown(G) {
  const m = ensureMach(G);
  let best = null;
  for (const mod of m?.models || []) {
    if (mod.kind !== 'light') continue;
    const ev = evaluateLight(mod.d);
    if (!ev.pass) continue;
    const c15 = ev.cost + ev.yenYear * MACH_EVAL_YEARS;
    if (!best || c15 < best.c15) best = { model: mod, d: ev.d, ev, c15, auto: false };
  }
  return best || { model: null, d: { ...LIGHT_STD_DESIGN }, ev: null, auto: true };
}
// 毎日：寿命を過ぎた電灯の照明を入れ替える（戦後復興から）。入れ替えのとき 30% で相談が届く（届いたら入れ替えは相談の期限のあとへ）
export function replaceExpiredLights(G) {
  if (!lightOpen(G) || !G?.loads?.length) return [];
  const out = [];
  for (const ld of G.loads) {
    if (ld.type !== 'lamp') continue;
    if (ld.machAt == null || ld.machNext == null) {
      initLampLife(G, ld, { existing: true });
      continue;
    }
    if (ld.machNext > G.t) continue;
    const m = ensureMach(G);
    if (m.asks.length < MACH_MAX_ASKS && !lightAskForTown(G, ld.town) && rnd(G) < LIGHT_ASK_P) {
      const a = addLightAsk(G, ld.town, { trigger: 'life', loadId: ld.id });
      if (a) {
        ld.machNext = a.until + 24;
        note(G, `${nodeOf(G, ld.town)?.name || ld.town}の商店街から、売り場の照明の相談が届いた（照明の入れ替え）`);
        out.push({ loadId: ld.id, town: ld.town, ask: a.id });
        continue;
      }
    }
    const pick = pickLightForTown(G);
    applyLampLight(G, ld, { modelId: pick.model?.id || null, d: pick.d, auto: pick.auto });
    if (!pick.auto) note(G, `${nodeOf(G, ld.town)?.name || ld.town}の売り場の照明が入れ替わった（${pick.model.id}）`); // 今の売り場のままの入れ替えは知らせない（町の数だけ出るため）
    out.push({ loadId: ld.id, town: ld.town, label: pick.auto ? '白熱電球' : pick.model.id });
  }
  return out;
}

// ---- 相談 ----
export function lightAskForTown(G, townId) {
  return (G?.mach?.asks || []).find((a) => a.town === townId && askKind(a) === 'light') || null;
}
export function addLightAsk(G, townId, { trigger = 'app', loadId = null } = {}) {
  if (!G || !lightOpen(G) || !townId) return null;
  if (!(G.loads || []).some((l) => l.town === townId && l.type === 'lamp')) return null;
  const m = ensureMach(G);
  const cur = lightAskForTown(G, townId);
  if (cur) return cur;
  if (m.asks.length >= MACH_MAX_ASKS) return null;
  const ask = { id: `M${G.nextId++}`, kind: 'light', town: townId, loadId: loadId || null, trigger: LIGHT_TRIGGERS[trigger] ? trigger : 'app', at: G.t, until: G.t + MACH_ASK_HOURS };
  m.asks.push(ask);
  return ask;
}
// 電灯の申し込みを受けたとき 30%
export function maybeAskOnLamp(G, ld) {
  if (!G || !ld || ld.type !== 'lamp' || !lightOpen(G)) return null;
  const m = ensureMach(G);
  if (m.asks.length >= MACH_MAX_ASKS || lightAskForTown(G, ld.town)) return null;
  if (rnd(G) >= LIGHT_ASK_P) return null;
  return addLightAsk(G, ld.town, { trigger: 'app', loadId: ld.id });
}

export function saveLightModel(G, rawD, { delivered = false } = {}) {
  const m = ensureMach(G);
  const ev = evaluateLight(rawD);
  const item = { id: ev.id, kind: 'light', d: ev.d, pass: ev.pass, cost: ev.cost, kW: ev.kW, yenYear: ev.yenYear, k: ev.k, delivered: !!delivered, savedAt: G.t };
  const idx = m.models.findIndex((x) => x.id === item.id);
  if (idx >= 0) {
    item.delivered = !!(m.models[idx].delivered || delivered);
    m.models[idx] = item;
    return { ok: true, model: item, updated: true };
  }
  if (m.models.length >= MACH_MAX_MODELS) {
    const usage = machUsageCounts(G);
    const rmIdx = m.models.findIndex((x) => !x.delivered && x.id !== m.standard && !(usage.byModel[x.id] > 0));
    if (rmIdx < 0) return { ok: false, why: `型番は ${MACH_MAX_MODELS} 個まで（納めた・標準・使用中の型番は消せない）` };
    m.models.splice(rmIdx, 1);
  }
  m.models.push(item);
  return { ok: true, model: item, updated: false };
}
function findTargetLamp(G, ask) {
  const ls = (G.loads || []).filter((l) => l.town === ask.town && l.type === 'lamp');
  if (!ls.length) return null;
  if (ask.loadId) {
    const hit = ls.find((l) => l.id === ask.loadId);
    if (hit) return hit;
  }
  return ls.find((l) => !l.light || l.light.auto) || ls[0];
}
// 1.28.0 と同じ前倒しの広まり：同じ町のほかの電灯（今の売り場か、電力が多い型番）の入れ替えを 1 年以内に
export function lightSpreadTargets(G, townId, ev, exceptLd = null) {
  return (G?.loads || []).filter((ld) => {
    if (ld.type !== 'lamp' || ld.town !== townId || ld === exceptLd) return false;
    if (!ld.light || ld.light.auto) return ev.k < 1 - 1e-9;
    return lightFactor(ld.light) > ev.k + 1e-9;
  });
}
function spreadLight(G, townId, ev, exceptLd) {
  const lim = G.t + MACH_SPREAD_DAYS * 24;
  const hit = [];
  for (const ld of lightSpreadTargets(G, townId, ev, exceptLd)) {
    if (ld.machNext != null && ld.machNext <= lim) continue;
    ld.machNext = G.t + Math.max(24, Math.round(MACH_SPREAD_DAYS * 24 * lightLifeRand(G, ld, 3)));
    hit.push(ld);
  }
  return hit;
}
export function lightRewardPreview(G, askId, ev) {
  const ask = (G?.mach?.asks || []).find((a) => a.id === askId);
  if (!ask) return null;
  const ld = findTargetLamp(G, ask);
  const lim = G.t + MACH_SPREAD_DAYS * 24;
  const spread = ev?.pass ? lightSpreadTargets(G, ask.town, ev, ld).filter((x) => !(x.machNext != null && x.machNext <= lim)).length : 0;
  return { fee: Math.round(ev?.cost || 0), spread };
}
export function deliverLight(G, askId, rawD) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const ask = m.asks[idx];
  if (askKind(ask) !== 'light') return { ok: false, why: askKind(ask) === 'train' ? '電鉄の相談は電車の制御装置で答える' : '工場の相談は電動機で答える' };
  const ev = evaluateLight(rawD);
  if (!ev.pass) return { ok: false, why: '相談の条件をすべて満たす必要がある' };
  const sv = saveLightModel(G, ev.d, { delivered: true });
  if (!sv.ok) return sv;
  m.asks.splice(idx, 1);
  m.done += 1;
  m.lightByTown[ask.town] = (m.lightByTown[ask.town] || 0) + 1;
  const fee = Math.round(ev.cost); // 相談料＝設備費（工場・電鉄と同じ）
  G.yen = (G.yen || 0) + fee;
  (G.econCur ||= newEconDay()).reward += fee;
  const rep0 = G.rep[ask.town] ?? 1;
  G.rep[ask.town] = Math.min(1, rep0 + MACH_REP_GAIN);
  const repUp = G.rep[ask.town] > rep0 + 1e-9;
  const ld = findTargetLamp(G, ask);
  if (ld) applyLampLight(G, ld, { modelId: ev.id, d: ev.d });
  const spread = spreadLight(G, ask.town, ev, ld);
  const tname = nodeOf(G, ask.town)?.name || ask.town;
  const cut = Math.round((1 - ev.k) * 100);
  const cutTxt = cut > 0 ? `電灯 −${cut}%` : cut < 0 ? `電灯 +${-cut}%` : '電灯 ±0%';
  note(G, `${tname}の商店街に ${ev.id} を納めた（相談料 +${fee.toLocaleString('ja-JP')} 円・${cutTxt}）`);
  addReport(G, {
    title: `${tname}の商店街に売り場の照明を納めた`,
    what: `型番 ${ev.id}（${lightDesignName(ev.d)}・${ev.N} 灯・${ev.kW.toFixed(2)} kW）を納めた。相談料 +${fee.toLocaleString('ja-JP')} 円（設備費）${repUp ? '／町の信用が上がった' : ''}／町の電灯の需要 ×${ev.k.toFixed(3)}（売り場の電力は今の ${ev.r.toFixed(2)} 倍。電灯のうち店と街路の分 ${Math.round(LIGHT_SHARE * 100)}% に効く）／町の賑わい ＋1 点（照明）。${spread.length ? `評判を聞いて、${tname}の電灯 ${spread.length} か所が 1 年以内に入れ替える。` : ''}`,
    units: LIGHT_UNITS,
    ok: true,
  });
  return { ok: true, id: ev.id, fee, town: ask.town, load: ld, ev, spread: spread.length, repUp, cut };
}
// おまかせ：今の売り場のまま（白熱・直接・暗い・年 1 回）。見返りなし
export function deliverLightAuto(G, askId) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const [ask] = m.asks.splice(idx, 1);
  const ld = findTargetLamp(G, ask);
  if (ld) applyLampLight(G, ld, { auto: true });
  note(G, `${nodeOf(G, ask.town)?.name || ask.town}の商店街はおまかせ（今の白熱電球のまま・見返りなし）で済ませた`);
  return { ok: true, town: ask.town, auto: true };
}

// ---- 賑わい・町を見る ----
// 照明の相談で納めた型番がその町の電灯に入っている町
export function lightTowns(G) {
  const delivered = new Set((G?.mach?.models || []).filter((x) => x.kind === 'light' && x.delivered).map((x) => x.id));
  const out = new Set();
  if (!delivered.size) return out;
  for (const ld of G?.loads || []) if (ld.type === 'lamp' && ld.light && !ld.light.auto && delivered.has(ld.light.modelId)) out.add(ld.town);
  return out;
}
// 町を見るの店先の灯りの色：いちばん新しく入れた型番の光源（白熱は null）
export function townLightSrc(G, townId) {
  let best = null;
  for (const ld of G?.loads || []) {
    if (ld.type !== 'lamp' || ld.town !== townId || !ld.light || ld.light.auto) continue;
    if (!best || (ld.light.deliveredAt || 0) >= (best.deliveredAt || 0)) best = ld.light;
  }
  return best && best.src !== 'inc' ? best.src : null;
}
