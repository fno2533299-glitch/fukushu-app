// 動く系統の計算（1.55.0）：染物工場の湯の相談（電熱ボイラとヒートポンプ、湯をためる槽）と、納めた町の工場に足す電気
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 効率・COP・値段・夜の料金・受電設備の空きはゲームの値。検算 試作/検算/電熱と電気化学/検算_湯の相談と蓄電池_v1.py。内容決め 試作/電気化学と電熱の相談_内容決め.md

import { newEconDay, nodeOf, rnd } from './griddata.js';
import { addReport, note } from './gridevents.js';
import { askForTown, ensureMach, MACH_ASK_HOURS, MACH_EVAL_YEARS, MACH_MAX_ASKS, MACH_MAX_MODELS, MACH_REP_GAIN, machUsageCounts } from './gridconsult.js';

export const HOT_ERA = 6; // 高度成長（era 6）から
export const HOT_ASK_P = 0.2;
export const HOT_KG = 20000; // 1 日の水 kg
export const HOT_T0 = 15;
export const HOT_T1 = 65;
export const HOT_C = 4.186; // 水の比熱 kJ/(kg·K)
export const HOT_KWH = (HOT_KG * HOT_C * (HOT_T1 - HOT_T0)) / 3600; // 要る熱 kWh/日
export const HOT_HOURS = 8;
export const HOT_SRC = {
  heater: { name: '電熱ボイラ', short: '電熱ボイラ', code: 'H', k: 0.95, yen: 10000, text: '水の中の電熱線で温める。使った電気の 95% が湯の熱になる。1 kW 1 万円' },
  hp3: { name: 'ヒートポンプ COP 3', short: 'COP 3', code: 'P3', k: 3, yen: 80000, text: '電気で冷媒を回し、外の熱をくみ上げる。電気の 3 倍の熱を運ぶ。1 kW 8 万円' },
  hp4: { name: 'ヒートポンプ COP 4', short: 'COP 4', code: 'P4', k: 4, yen: 140000, text: '電気で冷媒を回し、外の熱をくみ上げる。電気の 4 倍の熱を運ぶ。1 kW 14 万円' },
};
export const HOT_TANK_YEN = 2000000;
export const HOT_TANK_LOSS = 0.05; // 槽でさめる分（電気が増える割合）
export const HOT_USE = {
  no: { name: 'なし（昼に沸かす）', short: '昼に沸かす', code: 'D', rate: 18, max: 100, text: '使う時間に沸かす。昼の 8〜16 時、1 kWh 18 円' },
  yes: { name: 'あり（夜にためる）', short: '夜にためる', code: 'N', rate: 9, max: 200, text: '夜の 22〜6 時に沸かして槽にためる。1 kWh 9 円。槽は 200 万円で、さめる分だけ電気が 5% 増える' },
};
export const HOT_BASE_DAY = HOT_KWH / HOT_SRC.heater.k; // 電熱ボイラ・槽なしの kWh/日（r＝1）
export const HOT_LOAD_KWH = 1; // 納めた町の工場：契約 1 kW につき 1 日 1.0 kWh × r
export const HOT_COLD = 10; // 外の熱の温度 ℃
export const HOT_COP_MAX = (HOT_T1 + 273.15) / (HOT_T1 - HOT_COLD); // 理論の上限
export const HOT_UNITS = ['denken2-kikai-U07', 'denken3-kikai-U07'];
export const HOT_TRIGGERS = { app: '工場を新しくつないだとき' };
export const HOT_THINK = 'COP 4 は、電気 1 で熱を 4 運ぶこと。熱を作るのではなく、外の熱をくみ上げる';
export const HOT_STD_DESIGN = { src: 'heater', tank: 'no' };

export const hotHour = (night, h) => (night ? h >= 22 || h < 6 : h >= 8 && h < 16);
export function normalizeHotDesign(raw = {}) {
  return { src: HOT_SRC[raw?.src] ? raw.src : 'heater', tank: HOT_USE[raw?.tank] ? raw.tank : 'no' };
}
export function hotModelId(raw) {
  const d = normalizeHotDesign(raw);
  return `HW-${HOT_SRC[d.src].code}-${HOT_USE[d.tank].code}`;
}
export const hotDesignName = (raw) => {
  const d = normalizeHotDesign(raw);
  return `${HOT_SRC[d.src].name}・${HOT_USE[d.tank].short}`;
};
export function evaluateHot(raw) {
  const d = normalizeHotDesign(raw);
  const S = HOT_SRC[d.src], U = HOT_USE[d.tank], night = d.tank === 'yes';
  const day = (HOT_KWH / S.k) * (night ? 1 + HOT_TANK_LOSS : 1);
  const kw = day / HOT_HOURS;
  const cost = kw * S.yen + (night ? HOT_TANK_YEN : 0);
  const yenYear = day * U.rate * 365;
  const f = (v) => Math.round(v).toLocaleString('ja-JP');
  const checks = [
    { key: 'hot', name: '1 日 20 t を温められる', ok: true, val: `${f(kw)} kW × ${HOT_HOURS} 時間` },
    { key: 'kw', name: `受電設備の空きに入る（${night ? '夜' : '昼'} ${U.max} kW 以下）`, ok: kw <= U.max + 1e-9, val: `${f(kw)} kW` },
  ];
  return {
    id: hotModelId(d), d, kind: 'hot', k: S.k, night, day, kw, cost, rate: U.rate, yenYear, checks,
    pass: checks.every((c) => c.ok),
    cost15: cost + yenYear * MACH_EVAL_YEARS,
    r: day / HOT_BASE_DAY,
    formula: `${f(HOT_KWH)} ÷ ${S.k}${night ? ` × ${1 + HOT_TANK_LOSS}` : ''} = ${f(day)} kWh/日`,
  };
}
export const HOT_HEAT_FORMULA = `${HOT_KG.toLocaleString('ja-JP')} kg × ${HOT_C} × ${HOT_T1 - HOT_T0} K ÷ 3,600 = ${Math.round(HOT_KWH).toLocaleString('ja-JP')} kWh/日`;
export const hotFee = (ev) => Math.round(ev?.cost || 0); // 相談料＝設備費

// ---- 需要（gridnet.js の loadKw・loadKwC から）。季節・使用制限では変わらない ----
export const hotKw = (ld, t) => (ld?.hot && hotHour(ld.hot.night, ((t % 24) + 24) % 24) ? (ld.kw * HOT_LOAD_KWH * ld.hot.r) / HOT_HOURS : 0);
export const hotRate = (ld) => (ld.hot.night ? HOT_USE.yes.rate : HOT_USE.no.rate);
export const townHotDesign = (G, town) => G?.mach?.hotD?.[town] || null;
// あとから来た工場にも同じ設備が付く
export function applyHot(G, ld) {
  const d = ld?.type === 'factory' ? townHotDesign(G, ld.town) : null;
  if (!d) return null;
  const ev = evaluateHot(d);
  ld.hot = { modelId: ev.id, r: ev.r, night: ev.night };
  return ld.hot;
}
// 町の湯の設備（納めていなければ null）。now＝いま使っている kW、level＝槽にたまった割合
export function townHot(G, town, t = G?.t || 0) {
  const d = townHotDesign(G, town);
  if (!d) return null;
  const h = ((t % 24) + 24) % 24;
  const now = (G.loads || []).reduce((a, l) => (l.town === town && l.type === 'factory' ? a + hotKw(l, t) : a), 0);
  return { d, ev: evaluateHot(d), now, level: d.tank === 'yes' ? hotTankLevel(h) : null };
}
// 槽にたまった割合：22〜6 時にたまり、8〜16 時に使う
export const hotTankLevel = (h) => (h >= 22 ? (h - 22) / 8 : h < 6 ? (h + 2) / 8 : h < 8 ? 1 : h < 16 ? (16 - h) / 8 : 0);

// ---- 相談 ----
export const hotAskForTown = (G, townId) => askForTown(G, townId, 'hot');
export function addHotAsk(G, townId, { trigger = 'app', loadId = null } = {}) {
  if (!G || (G.era || 1) < HOT_ERA || !townId) return null;
  if (!(G.loads || []).some((l) => l.town === townId && l.type === 'factory')) return null;
  const m = ensureMach(G);
  const cur = hotAskForTown(G, townId);
  if (cur) return cur;
  if (m.asks.length >= MACH_MAX_ASKS || m.hotByTown?.[townId] > 0) return null; // 1 つの町に 1 回だけ
  const ask = { id: `M${G.nextId++}`, kind: 'hot', town: townId, loadId: loadId || null, trigger, at: G.t, until: G.t + MACH_ASK_HOURS };
  m.asks.push(ask);
  return ask;
}
// 工場の申し込みを受けたとき：電動機・抄紙機・電解槽の相談が来なければ 20%
export function maybeAskHotOnFactory(G, ld) {
  if (!G || !ld || ld.type !== 'factory' || (G.era || 1) < HOT_ERA) return null;
  const m = ensureMach(G);
  if (m.asks.length >= MACH_MAX_ASKS || m.hotByTown?.[ld.town] > 0 || hotAskForTown(G, ld.town)) return null;
  if (rnd(G) >= HOT_ASK_P) return null;
  return addHotAsk(G, ld.town, { trigger: 'app', loadId: ld.id });
}
export function saveHotModel(G, rawD, { delivered = false } = {}) {
  const m = ensureMach(G);
  const ev = evaluateHot(rawD);
  const item = { id: ev.id, kind: 'hot', d: ev.d, pass: ev.pass, cost: Math.round(ev.cost), delivered: !!delivered, savedAt: G.t };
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
export function deliverHot(G, askId, rawD) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const ask = m.asks[idx];
  if (ask.kind !== 'hot') return { ok: false, why: 'この相談は湯の相談ではない' };
  const ev = evaluateHot(rawD);
  if (!ev.pass) return { ok: false, why: '相談の条件をすべて満たす必要がある' };
  const sv = saveHotModel(G, ev.d, { delivered: true });
  if (!sv.ok) return sv;
  m.asks.splice(idx, 1);
  m.done += 1;
  (m.hotByTown ||= {})[ask.town] = (m.hotByTown[ask.town] || 0) + 1;
  (m.hotD ||= {})[ask.town] = { ...ev.d };
  for (const ld of G.loads || []) if (ld.town === ask.town) applyHot(G, ld);
  const fee = hotFee(ev);
  G.yen = (G.yen || 0) + fee;
  (G.econCur ||= newEconDay()).reward += fee;
  const rep0 = G.rep[ask.town] ?? 1;
  G.rep[ask.town] = Math.min(1, rep0 + MACH_REP_GAIN);
  const repUp = G.rep[ask.town] > rep0 + 1e-9;
  const tname = nodeOf(G, ask.town)?.name || ask.town;
  const feeTxt = `相談料 +${fee.toLocaleString('ja-JP')} 円`;
  const eff = ev.night ? '夜の需要が増えて、火力の最低出力の余りが減る' : '昼の需要が少し増える';
  note(G, `${tname}の染物工場に湯の設備 ${ev.id} を納めた（${feeTxt}）`);
  addReport(G, {
    title: `${tname}の染物工場に湯の設備を納めた`,
    what: `型番 ${ev.id}（${hotDesignName(ev.d)}・${Math.round(ev.kw)} kW）を納めた。${feeTxt}（設備費と同じ）${repUp ? '／町の信用が上がった' : ''}／油のボイラが電気に替わり、${eff}。`,
    units: HOT_UNITS,
    ok: true,
  });
  return { ok: true, id: ev.id, fee, town: ask.town, ev, repUp, eff };
}
// おまかせ：今の油のボイラを使い続ける。見返りなし・電気の需要は変わらない
export function deliverHotAuto(G, askId) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const [ask] = m.asks.splice(idx, 1);
  note(G, `${nodeOf(G, ask.town)?.name || ask.town}の染物工場は、今の油のボイラを使い続ける（見返りなし）`);
  return { ok: true, town: ask.town, auto: true };
}
