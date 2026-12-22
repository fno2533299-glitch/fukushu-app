// 動く系統の計算（1.53.0）：肥料工場の電解槽の相談（電流密度と槽の数）と、余った水力の電気を安く売る契約
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 数値はゲームの値。検算 試作/検算/電熱と電気化学/測る_電解槽の余り運転.mjs。内容決め 試作/電気化学と電熱の相談_内容決め.md

import { newEconDay, nodeOf, rnd } from './griddata.js';
import { addReport, note } from './gridevents.js';
import { askForTown, ensureMach, MACH_ASK_HOURS, MACH_EVAL_YEARS, MACH_MAX_ASKS, MACH_MAX_MODELS, MACH_REP_GAIN, machUsageCounts } from './gridconsult.js';
import { networks, plantReady } from './gridnet.js';
import { isVre } from './gridvre.js';

export const CELL_ERA = 3; // 大正（era 3）から
export const CELL_ASK_P = 0.2;
export const CELL_Q = 2400; // 1 日に作りたい水素 Nm³
export const CELL_K = 2.393; // 水素 1 Nm³ に要る電気量 kA·h（2F ÷ 22.4 L）
export const CELL_AREA = 2; // 槽 1 つの電極の面積 m²
export const CELL_ETA = 0.95; // 電流効率
export const CELL_YEN = 60000; // 槽 1 つの値段
export const CELL_MAX_N = 400; // 建屋に入る槽の数
export const CELL_MAX_HEAT = 3; // 槽 1 つの熱の上限 kW
export const CELL_E_TN = 1.48; // 水の燃焼熱から（285.8 kJ/mol ÷ 2F）。これより高い電圧の分が熱になる
export const CELL_J = [0.5, 1, 2, 3]; // 電流密度 kA/m²
export const CELL_USE = {
  always: { name: 'いつも', code: 'N', hours: 24, rate: 18, text: '工場の契約のうちの電気を 1 日 24 時間使う。1 kWh 18 円。町の需要は今のまま' },
  surplus: { name: '余ったときだけ', code: 'S', hours: 8, rate: 5, text: '電気が余っている間だけ使う契約。1 kWh 5 円。1 日 8 時間で作れる大きさにするので、槽は 3 倍いる。足りなくなると先に止まる' },
};
export const CELL_FEE_K = 0.01; // 相談料＝設備費の 1%
export const CELL_UNITS = ['denken2-kikai-U08', 'denken3-kikai-U08'];
export const CELL_TRIGGERS = { app: '工場を新しくつないだとき' };
export const CELL_THINK = '電流密度を下げると電気は減るが、槽が増える。電気が安いほど、槽を減らして電流を増やすほうが安くつく';
export const CELL_WINTER = '冬は川の水が減るので、余りも、作れる水素も減る';
export const CELL_FACTS = [
  '旭化成は、創業のころから五ヶ瀬川の水系の水力発電で工場を動かしてきた。五ヶ瀬川発電所は 1925 年にできて、13,500 kW（旭化成のお知らせ、2018 年）',
  '1923 年に延岡の工場で、水を電気分解した水素からアンモニアを作り始めた（参考）',
  'アルミの電解は、止めると溶けた中身が固まるので、余った電気だけでは動かせない',
];
export const CELL_STD_DESIGN = { j: 1, use: 'always' };

export function normalizeCellDesign(raw = {}) {
  const j = Number(raw.j);
  return { j: CELL_J.includes(j) ? j : 1, use: CELL_USE[raw.use] ? raw.use : 'always' };
}
export function cellModelId(raw) {
  const d = normalizeCellDesign(raw);
  return `EL-${CELL_USE[d.use].code}-${String(Math.round(d.j * 10)).padStart(2, '0')}`;
}
export const cellDesignName = (raw) => {
  const d = normalizeCellDesign(raw);
  return `電流密度 ${d.j} kA/m²・${CELL_USE[d.use].name}`;
};
export function evaluateCell(raw) {
  const d = normalizeCellDesign(raw);
  const U = CELL_USE[d.use];
  const I = d.j * CELL_AREA; // kA
  const E = 1.6 + 0.2 * d.j; // V
  const per = (I * CELL_ETA) / CELL_K; // 槽 1 つが 1 時間に作る Nm³
  const n = Math.ceil(CELL_Q / U.hours / per - 1e-9);
  const kw = n * I * E;
  const w = (CELL_K * E) / CELL_ETA; // kWh/Nm³
  const heat = (E - CELL_E_TN) * I;
  const cost = n * CELL_YEN;
  const yenDay = w * CELL_Q * U.rate;
  const f = (v, k = 0) => v.toLocaleString('ja-JP', { minimumFractionDigits: k, maximumFractionDigits: k });
  const checks = [
    { key: 'floor', name: `槽が建屋に入る（${CELL_MAX_N} 以下）`, ok: n <= CELL_MAX_N, val: `${f(n)} 槽` },
    { key: 'heat', name: `槽が熱くなりすぎない（1 つ ${CELL_MAX_HEAT} kW 以下）`, ok: heat <= CELL_MAX_HEAT + 1e-9, val: `${heat.toFixed(2)} kW` },
  ];
  return {
    id: cellModelId(d), d, kind: 'cell', I, E, per, n, kw, w, heat, cost, hours: U.hours, rate: U.rate, yenDay, checks,
    pass: checks.every((c) => c.ok),
    cost15: cost + yenDay * 365 * MACH_EVAL_YEARS,
    formulaE: `E = 1.60 + 0.20 × ${d.j} = ${E.toFixed(2)} V`,
    formulaW: `${CELL_K} × ${E.toFixed(2)} ÷ ${CELL_ETA} = ${w.toFixed(2)} kWh/Nm³`,
    formulaN: `${f(CELL_Q)} ÷ ${U.hours} 時間 ÷（${I} kA × ${CELL_ETA} ÷ ${CELL_K}）→ ${f(n)} 槽`,
    formulaP: `${f(n)} × ${I} kA × ${E.toFixed(2)} V = ${f(kw)} kW`,
  };
}
export const cellFee = (ev) => Math.round((ev?.cost || 0) * CELL_FEE_K);

// ---- 相談 ----
export const cellAskForTown = (G, townId) => askForTown(G, townId, 'cell');
// 同じ交流の網に、動いている水力（流れ込み・調整池・貯水池）があるか
export function cellHydroNear(G, townId) {
  const t = G.t;
  if (!(G.plants || []).some((p) => (SURPLUS_HYDRO.includes(p.type) || isVre(p.type)) && plantReady(p, t))) return false;
  const net = networks(G, t, false).find((x) => x.nodes.includes(townId));
  return !!net && (net.plants.some((p) => SURPLUS_HYDRO.includes(p.type) && plantReady(p, t)) || !!net.vre?.some((p) => p.type !== 'roof' && plantReady(p, t))); // 1.54.0 太陽光・風力も
}
export function addCellAsk(G, townId, { trigger = 'app', loadId = null } = {}) {
  if (!G || (G.era || 1) < CELL_ERA || !townId) return null;
  if (!(G.loads || []).some((l) => l.town === townId && l.type === 'factory')) return null;
  const m = ensureMach(G);
  const cur = cellAskForTown(G, townId);
  if (cur) return cur;
  if (m.asks.length >= MACH_MAX_ASKS || m.cellByTown?.[townId] > 0) return null; // 1 つの町に 1 回だけ
  const ask = { id: `M${G.nextId++}`, kind: 'cell', town: townId, loadId: loadId || null, trigger, at: G.t, until: G.t + MACH_ASK_HOURS };
  m.asks.push(ask);
  return ask;
}
// 工場の申し込みを受けたとき：電動機・抄紙機の相談が来ず、同じ網に動いている水力があれば 20%
export function maybeAskCellOnFactory(G, ld) {
  if (!G || !ld || ld.type !== 'factory' || (G.era || 1) < CELL_ERA) return null;
  const m = ensureMach(G);
  if (m.asks.length >= MACH_MAX_ASKS || m.cellByTown?.[ld.town] > 0 || cellAskForTown(G, ld.town) || !cellHydroNear(G, ld.town)) return null;
  if (rnd(G) >= CELL_ASK_P) return null;
  return addCellAsk(G, ld.town, { trigger: 'app', loadId: ld.id });
}
export function saveCellModel(G, rawD, { delivered = false } = {}) {
  const m = ensureMach(G);
  const ev = evaluateCell(rawD);
  const item = { id: ev.id, kind: 'cell', d: ev.d, pass: ev.pass, cost: ev.cost, delivered: !!delivered, savedAt: G.t };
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
export function deliverCell(G, askId, rawD) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const ask = m.asks[idx];
  if (ask.kind !== 'cell') return { ok: false, why: 'この相談は電解槽の相談ではない' };
  const ev = evaluateCell(rawD);
  if (!ev.pass) return { ok: false, why: '相談の条件をすべて満たす必要がある' };
  const sv = saveCellModel(G, ev.d, { delivered: true });
  if (!sv.ok) return sv;
  m.asks.splice(idx, 1);
  m.done += 1;
  (m.cellByTown ||= {})[ask.town] = (m.cellByTown[ask.town] || 0) + 1;
  const fee = cellFee(ev);
  G.yen = (G.yen || 0) + fee;
  (G.econCur ||= newEconDay()).reward += fee;
  const rep0 = G.rep[ask.town] ?? 1;
  G.rep[ask.town] = Math.min(1, rep0 + MACH_REP_GAIN);
  const repUp = G.rep[ask.town] > rep0 + 1e-9;
  const surplus = ev.d.use === 'surplus';
  if (surplus) ((G.surplus ||= {}).towns ||= {})[ask.town] = { kw: ev.kw, j: ev.d.j, kwhNm3: ev.w, at: G.t };
  const tname = nodeOf(G, ask.town)?.name || ask.town;
  const feeTxt = `相談料 +${fee.toLocaleString('ja-JP')} 円`;
  note(G, `${tname}の肥料工場に電解槽 ${ev.id} を納めた（${feeTxt}）`);
  addReport(G, {
    title: `${tname}の肥料工場に電解槽を納めた`,
    what: `型番 ${ev.id}（${cellDesignName(ev.d)}・${ev.n} 槽・${Math.round(ev.kw).toLocaleString('ja-JP')} kW）を納めた。${feeTxt}（設備費の 1%）${repUp ? '／町の信用が上がった' : ''}／${surplus ? '電気が余っている間だけ、1 kWh 5 円で電気を売る契約を結んだ（町の詳細でやめられる）' : '工場の契約のうちの電気で動くので、町の需要は変わらない'}。`,
    units: CELL_UNITS,
    ok: true,
  });
  return { ok: true, id: ev.id, fee, town: ask.town, ev, repUp, surplus };
}
// おまかせ：ほかの会社が納める。見返りなし
export function deliverCellAuto(G, askId) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const [ask] = m.asks.splice(idx, 1);
  note(G, `${nodeOf(G, ask.town)?.name || ask.town}の肥料工場はおまかせ（見返りなし）で済ませた`);
  return { ok: true, town: ask.town, auto: true };
}

// ---- 余ったときだけ使う契約（G.surplus.towns[町] = { kw, j, kwhNm3, at, off, cur, prev }） ----
// 需要・停電・D_max に数えない。足りない時間は 0。計算は gridnet.js の runNet（揚水のくみ上げのあと）
export const SURPLUS_HYDRO = ['ror', 'pond', 'dam'];
export const SURPLUS_YEN = CELL_USE.surplus.rate;
export const surplusOf = (G, town) => G?.surplus?.towns?.[town] || null;
export function setSurplusContract(G, town, on) {
  const c = surplusOf(G, town);
  if (!c) return { ok: false, why: '電解槽の相談で「余ったときだけ」を納めた町で結べる' };
  if (on) delete c.off;
  else c.off = true;
  return { ok: true, on: !!on };
}
// 1 時間分の記録。uses：町 → kW。返り値：{ kwh, yen, h2 }
export function surplusHour(G, uses, t) {
  const day = Math.floor(t / 24);
  const out = { kwh: 0, yen: 0, h2: 0 };
  for (const [town, c] of Object.entries(G.surplus?.towns || {})) {
    if (!c.cur || c.cur.d !== day) {
      c.prev = c.cur?.d === day - 1 ? c.cur : null;
      c.cur = { d: day, kwh: 0, h: 0 };
    }
    const kw = uses.get(town) || 0;
    if (!(kw > 1e-6)) continue;
    c.cur.kwh += kw;
    c.cur.h += 1;
    out.kwh += kw;
    out.h2 += kw / c.kwhNm3;
  }
  out.yen = out.kwh * SURPLUS_YEN;
  return out;
}
export function surplusYesterday(G, town) {
  const c = surplusOf(G, town);
  if (!c?.cur) return null;
  const day = Math.floor((G.t || 0) / 24);
  const r = c.cur.d === day ? c.prev : c.cur.d === day - 1 ? c.cur : null;
  return r ? { kwh: r.kwh, h: r.h, h2: r.kwh / c.kwhNm3, yen: r.kwh * SURPLUS_YEN } : null;
}
// 水素（Nm³）からできるアンモニア（t）。N₂＋3H₂→2NH₃
export const h2ToNh3 = (nm3) => ((nm3 / 22.4) * (2 / 3) * 17) / 1000;
// 町を見る：電解槽の建屋（納めた町だけ）
export function townCell(G, town) {
  if (!(G?.mach?.cellByTown?.[town] > 0)) return null;
  const c = surplusOf(G, town);
  return c ? { use: 'surplus', now: G.last?.surplus?.[town] || 0, kw: c.kw, off: !!c.off } : { use: 'always' };
}
