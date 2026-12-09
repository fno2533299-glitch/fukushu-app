// 動く系統の計算（1.29.0）：電鉄の相談（新しい電車の制御装置。チョッパ制御と回生ブレーキ）と型番・納品効果・寿命
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 数値はゲームの値。検算 試作/検算/検算_電鉄のチョッパ_v1.mjs。史実 試作/Gemini関係/Claude確認_電気機器の史実.md

import { LOADS, newEconDay, nodeOf, rnd, YEAR_DAYS } from './griddata.js';
import { addReport, note } from './gridevents.js';
import { askKind, ensureMach, MACH_EVAL_YEARS, MACH_MAX_ASKS, MACH_MAX_MODELS, MACH_REP_GAIN, MACH_SPREAD_DAYS, MACH_ASK_HOURS, machUsageCounts } from './gridconsult.js';

export const TRAIN_ERA = 6; // 高度成長（E5 = era 6）から
export const TRAIN_E = 1500; // 架線 直流 1,500 V（ゲームの値）
export const TRAIN_CTRL = {
  res: { name: '抵抗制御', short: '抵抗', cost: 10000000, run: 1.0, regen: 0, chop: false, year: '1895〜', text: '加速の間、電流を抵抗で熱にして捨てる。ノッチを進めると抵抗が減る' },
  fch: { name: '界磁チョッパ', short: '界磁', cost: 13000000, run: 0.97, regen: 0.2, chop: true, year: '1971〜', text: '界磁の電流だけをチョッパで加減する。起動の抵抗は残るが、回生ブレーキが使える' },
  ach: { name: '電機子チョッパ', short: '電機子', cost: 20000000, run: 0.85, regen: 0.2, chop: true, year: '1970〜', text: '電動機の電流そのものをチョッパで刻む。抵抗で捨てる分がなくなる' },
};
export const TRAIN_FQ = { lo: { name: '低い', hz: 300, runAdd: 0, cost: 0 }, hi: { name: '高い', hz: 600, runAdd: 0.02, cost: 1500000 } };
export const TRAIN_FL = { s: { name: '小さい', mh: 5, cost: 0 }, l: { name: '大きい', mh: 15, cost: 1000000 } };
export const TRAIN_RIPPLE_MAX = 130; // 信号の誘導障害：電流の波打ち ΔI の上限（A。ゲームの値）
export const TRAIN_ACCEL = 3.0; // 加速度 km/h/s（どの方式も満たす）
export const TRAIN_VMAX = 100; // 最高速度 km/h
export const TRAIN_BASE_KWH = 3000; // 1 編成の 1 日の電力（抵抗制御。ゲームの値）
export const TRAIN_STD_DESIGN = { ctrl: 'res', regen: false, fq: 'lo', fl: 's' };
export const TRAIN_TRIGGERS = { app: '新しい電鉄の接続', convCap: '変換所の容量が足りない', life: '電車の入れ替え' };
export const TRAIN_CONVCAP_H = 7; // 1 日のうち変換所の容量不足がこの時間（ラッシュの間ずっと）続いたら相談（1 回だけ）
export const TRAIN_UNITS = ['machinery-2-U01', 'machinery-2-U02', 'machinery-2-U03', 'denken3-kikai-U05', 'denken2-kikai-U05', 'denken3-kikai-U06', 'denken2-kikai-U06'];
export const TRAIN_WHY = '史実：電機子チョッパは 1966 年に営団で現車試験、1970 年に阪神 7000形が力行だけで営業、1971 年に営団 6000系が回生ブレーキつきで走った。界磁チョッパは 1971 年に京王帝都 3100形へ納められた（確かめた）';
export const INV_HARMONIC = 'インバータは電流がひずみ、系統に高調波が出る（交流リアクトルやフィルタで抑える）';

export const trainOpen = (G) => (G?.era || 1) >= TRAIN_ERA;
// 電鉄の架線の電圧の書き方（本人の決め 2026-12-09）：高度成長より前は路面電車の 600 V、高度成長からは郊外電車・地下鉄の 1,500 V も
export const tramVolt = (G) => (trainOpen(G) ? '直流 600 V（路面電車）・1,500 V（郊外電車・地下鉄）' : '直流 600 V');

export function normalizeTrainDesign(raw = {}) {
  const ctrl = TRAIN_CTRL[raw.ctrl] ? raw.ctrl : 'res';
  const chop = TRAIN_CTRL[ctrl].chop;
  return { ctrl, regen: chop ? !!raw.regen : false, fq: chop && TRAIN_FQ[raw.fq] ? raw.fq : 'lo', fl: chop && TRAIN_FL[raw.fl] ? raw.fl : 's' };
}
export function trainModelId(raw) {
  const d = normalizeTrainDesign(raw);
  if (d.ctrl === 'res') return 'RS';
  return `CH-${d.ctrl === 'ach' ? 'A' : 'F'}-${d.regen ? 'R' : 'N'}-${d.fq === 'hi' ? 'H' : 'L'}-${d.fl === 'l' ? 'L' : 'S'}`;
}
// 回生の受け取り率（回生失効）：近くを走る電車の数しだい。電鉄の需要の形が 1（ラッシュ）なら 0.9、0.6（昼・宵）なら 0.5、それより少ない時間は 0.3
export function regenTake(h) {
  const v = LOADS.tram.shape[((h % 24) + 24) % 24];
  return v >= 1 ? 0.9 : v >= 0.6 ? 0.5 : 0.3;
}
// 力行の倍率（抵抗損・周波数の損失）
export function trainRun(raw) {
  const d = normalizeTrainDesign(raw);
  return TRAIN_CTRL[d.ctrl].run + (TRAIN_CTRL[d.ctrl].chop ? TRAIN_FQ[d.fq].runAdd : 0);
}
// 時刻 h の電力の倍率＝力行の倍率 − 回生で返せる量 × 受け取り率
export function trainFactor(raw, h) {
  const d = normalizeTrainDesign(raw);
  const C = TRAIN_CTRL[d.ctrl];
  return trainRun(d) - (d.regen ? C.regen * regenTake(h) : 0);
}
// 1 日の平均（電鉄の需要の形で重みづけ）
export function trainDayAvg(raw) {
  const sh = LOADS.tram.shape;
  let w = 0, s = 0;
  for (let h = 0; h < 24; h++) (w += sh[h]), (s += sh[h] * trainFactor(raw, h));
  return w > 0 ? s / w : 1;
}
// 電流の波打ち（リップル）の最大 ΔI＝E ÷（4 f L）。抵抗制御は刻まないので 0
export function trainRipple(raw) {
  const d = normalizeTrainDesign(raw);
  if (!TRAIN_CTRL[d.ctrl].chop) return 0;
  return TRAIN_E / (4 * TRAIN_FQ[d.fq].hz * TRAIN_FL[d.fl].mh * 1e-3);
}
export function trainCost(raw) {
  const d = normalizeTrainDesign(raw);
  const C = TRAIN_CTRL[d.ctrl];
  return C.cost + (C.chop ? TRAIN_FQ[d.fq].cost + TRAIN_FL[d.fl].cost : 0);
}
export function evaluateTrain(raw) {
  const d = normalizeTrainDesign(raw);
  const C = TRAIN_CTRL[d.ctrl];
  const ripple = trainRipple(d);
  const avg = trainDayAvg(d);
  const rate = LOADS.tram.rate;
  const kwhDay = TRAIN_BASE_KWH * avg;
  const checks = [
    { key: 'accel', name: `加速度 ${TRAIN_ACCEL.toFixed(1)} km/h/s 以上`, ok: true, val: `${TRAIN_ACCEL.toFixed(1)} km/h/s` },
    { key: 'vmax', name: `最高速度 ${TRAIN_VMAX} km/h`, ok: true, val: `${TRAIN_VMAX} km/h` },
    C.chop
      ? { key: 'ripple', name: `信号の誘導障害：電流の波打ち ${TRAIN_RIPPLE_MAX} A 以下`, ok: ripple <= TRAIN_RIPPLE_MAX + 1e-9, val: `ΔI＝${TRAIN_E}÷(4×${TRAIN_FQ[d.fq].hz}×${TRAIN_FL[d.fl].mh / 1000}) ＝ ${Math.round(ripple)} A` }
      : { key: 'ripple', name: `信号の誘導障害：電流の波打ち ${TRAIN_RIPPLE_MAX} A 以下`, ok: true, val: '刻まないので波打ちなし' },
  ];
  return {
    id: trainModelId(d),
    d,
    kind: 'train',
    run: trainRun(d),
    regen: d.regen ? C.regen : 0,
    rush: trainFactor(d, 7),
    mid: trainFactor(d, 12),
    avg,
    ripple,
    kwhDay,
    yenDay: kwhDay * rate,
    rate,
    cost: trainCost(d),
    checks,
    pass: checks.every((c) => c.ok),
  };
}
export const trainDesignName = (raw) => {
  const d = normalizeTrainDesign(raw);
  const C = TRAIN_CTRL[d.ctrl];
  return C.chop ? `${C.name}・回生${d.regen ? 'あり' : 'なし'}・${TRAIN_FQ[d.fq].hz} Hz・${TRAIN_FL[d.fl].mh} mH` : C.name;
};

// ---- 電鉄の load と結びつける（ld.train。寿命は工場と同じ ld.machAt・ld.machNext） ----
export function tramLoadFactor(ld, t) {
  if (!ld?.train || ld.train.auto) return 1;
  return trainFactor(ld.train, t % 24);
}
function trainLifeRand(G, ld, salt = 0) {
  let h = ((G?.rng || 1) ^ ((G?.t || 0) * 2654435761) ^ (salt * 1597334677)) | 0;
  const s = `${ld?.id || ''}:${ld?.town || ''}:tr`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 2246822519) | 0;
  h = (h + 0x6d2b79f5) | 0;
  let x = Math.imul(h ^ (h >>> 15), 1 | h);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}
const trainLifeH = () => 5 * YEAR_DAYS * 24;
export function initTramLife(G, ld, { existing = false } = {}) {
  if (!ld || ld.type !== 'tram') return;
  const age = existing ? Math.round(trainLifeH() * trainLifeRand(G, ld, 2)) : 0;
  ld.machAt = (G?.t || 0) - age;
  ld.machNext = ld.machAt + Math.round(trainLifeH() * (0.8 + 0.4 * trainLifeRand(G, ld, 1)));
}
export function applyTramTrain(G, ld, { modelId = null, d = null, auto = false, lifeExisting = false } = {}) {
  if (!ld || ld.type !== 'tram') return null;
  if (auto || !d) ld.train = { auto: true, ...TRAIN_STD_DESIGN, deliveredAt: G.t };
  else {
    const nd = normalizeTrainDesign(d);
    ld.train = { modelId: modelId || trainModelId(nd), ...nd, deliveredAt: G.t };
  }
  initTramLife(G, ld, { existing: lifeExisting });
  return ld.train;
}
// 15 年分の総費用（設備費＋電気代）がいちばん安い型番（なければ抵抗制御）
export function pickTrainForTown(G) {
  const m = ensureMach(G);
  let best = null;
  for (const mod of m?.models || []) {
    if (mod.kind !== 'train') continue;
    const ev = evaluateTrain(mod.d);
    if (!ev.pass) continue;
    const c15 = ev.cost + ev.yenDay * 365 * MACH_EVAL_YEARS;
    if (!best || c15 < best.c15) best = { model: mod, d: ev.d, ev, c15, auto: false };
  }
  return best || { model: null, d: { ...TRAIN_STD_DESIGN }, ev: null, auto: true };
}
// 毎日：寿命を過ぎた電鉄の電車を入れ替える（高度成長から。見返りなし）
export function replaceExpiredTrains(G) {
  if (!trainOpen(G) || !G?.loads?.length) return [];
  const out = [];
  for (const ld of G.loads) {
    if (ld.type !== 'tram') continue;
    if (ld.machAt == null || ld.machNext == null) {
      initTramLife(G, ld, { existing: true });
      continue;
    }
    if (ld.machNext > G.t) continue;
    const pick = pickTrainForTown(G);
    applyTramTrain(G, ld, { modelId: pick.model?.id || null, d: pick.d, auto: pick.auto });
    const label = pick.auto ? '抵抗制御' : pick.model.id;
    note(G, `${nodeOf(G, ld.town)?.name || ld.town}の電鉄の電車が入れ替わった（${label}）`);
    out.push({ loadId: ld.id, town: ld.town, label });
  }
  return out;
}

// ---- 相談 ----
export function trainAskForTown(G, townId) {
  return (G?.mach?.asks || []).find((a) => a.town === townId && askKind(a) === 'train') || null;
}
export function addTrainAsk(G, townId, { trigger = 'app', loadId = null } = {}) {
  if (!G || !trainOpen(G) || !townId) return null;
  if (!(G.loads || []).some((l) => l.town === townId && l.type === 'tram')) return null;
  const m = ensureMach(G);
  const cur = trainAskForTown(G, townId);
  if (cur) return cur;
  if (m.asks.length >= MACH_MAX_ASKS) return null;
  const ask = { id: `M${G.nextId++}`, kind: 'train', town: townId, loadId: loadId || null, trigger: TRAIN_TRIGGERS[trigger] ? trigger : 'app', at: G.t, until: G.t + MACH_ASK_HOURS };
  m.asks.push(ask);
  return ask;
}
// 電鉄の申し込みを受けたとき 50%
export function maybeAskOnTram(G, ld) {
  if (!G || !ld || ld.type !== 'tram' || !trainOpen(G)) return null;
  const m = ensureMach(G);
  if (m.asks.length >= MACH_MAX_ASKS || trainAskForTown(G, ld.town)) return null;
  if (rnd(G) >= 0.5) return null;
  return addTrainAsk(G, ld.town, { trigger: 'app', loadId: ld.id });
}
// 1 時間ごと：変換所の容量不足（tramWhy の convCap）を数え、1 日で TRAIN_CONVCAP_H 時間に届いた町に 1 回だけ相談
export function trackConvCap(G, t, tramWhy) {
  if (!trainOpen(G)) return null;
  const m = ensureMach(G);
  const day = Math.floor(t / 24);
  const cc = (m.convCap ||= { day, h: {}, asked: {} });
  if (cc.day !== day) (cc.day = day), (cc.h = {});
  let ask = null;
  for (const [n, w] of tramWhy || []) {
    if (w?.k !== 'convCap') continue;
    cc.h[n] = (cc.h[n] || 0) + 1;
    if (cc.h[n] >= TRAIN_CONVCAP_H && !cc.asked[n]) {
      const a = addTrainAsk(G, n, { trigger: 'convCap' });
      if (a) {
        cc.asked[n] = true;
        ask = a;
        note(G, `${nodeOf(G, n)?.name || n}の電鉄から、電車の制御装置の相談が届いた（変換所の容量が足りない）`);
      }
    }
  }
  return ask;
}

export function saveTrainModel(G, rawD, { delivered = false } = {}) {
  const m = ensureMach(G);
  const ev = evaluateTrain(rawD);
  const item = { id: ev.id, kind: 'train', d: ev.d, pass: ev.pass, cost: ev.cost, kwhDay: ev.kwhDay, yenDay: ev.yenDay, avg: ev.avg, delivered: !!delivered, savedAt: G.t };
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
function findTargetTram(G, ask) {
  const ts = (G.loads || []).filter((l) => l.town === ask.town && l.type === 'tram');
  if (!ts.length) return null;
  if (ask.loadId) {
    const hit = ts.find((l) => l.id === ask.loadId);
    if (hit) return hit;
  }
  return ts.find((l) => !l.train || l.train.auto) || ts[0];
}
// 1.28.0 と同じ前倒しの広まり：同じ町のほかの電鉄（抵抗制御か、電気代が高い型番）の入れ替えを 1 年以内に
export function trainSpreadTargets(G, townId, ev, exceptLd = null) {
  return (G?.loads || []).filter((ld) => {
    if (ld.type !== 'tram' || ld.town !== townId || ld === exceptLd) return false;
    if (!ld.train || ld.train.auto) return true;
    return evaluateTrain(ld.train).yenDay > ev.yenDay + 1e-9;
  });
}
function spreadTrain(G, townId, ev, exceptLd) {
  const lim = G.t + MACH_SPREAD_DAYS * 24;
  const hit = [];
  for (const ld of trainSpreadTargets(G, townId, ev, exceptLd)) {
    if (ld.machNext != null && ld.machNext <= lim) continue;
    ld.machNext = G.t + Math.max(24, Math.round(MACH_SPREAD_DAYS * 24 * trainLifeRand(G, ld, 3)));
    hit.push(ld);
  }
  return hit;
}
export function trainRewardPreview(G, askId, ev) {
  const ask = (G?.mach?.asks || []).find((a) => a.id === askId);
  if (!ask) return null;
  const ld = findTargetTram(G, ask);
  const lim = G.t + MACH_SPREAD_DAYS * 24;
  const spread = ev?.pass ? trainSpreadTargets(G, ask.town, ev, ld).filter((x) => !(x.machNext != null && x.machNext <= lim)).length : 0;
  return { fee: Math.round(ev?.cost || 0), spread };
}
export function deliverTrain(G, askId, rawD) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const ask = m.asks[idx];
  if (askKind(ask) !== 'train') return { ok: false, why: '工場の相談は電動機で答える' };
  const ev = evaluateTrain(rawD);
  if (!ev.pass) return { ok: false, why: '相談の条件をすべて満たす必要がある' };
  const sv = saveTrainModel(G, ev.d, { delivered: true });
  if (!sv.ok) return sv;
  m.asks.splice(idx, 1);
  m.done += 1;
  m.trainByTown[ask.town] = (m.trainByTown[ask.town] || 0) + 1;
  const fee = Math.round(ev.cost); // 相談料＝制御装置の値段（1.28.0 と同じ）
  G.yen = (G.yen || 0) + fee;
  (G.econCur ||= newEconDay()).reward += fee;
  const rep0 = G.rep[ask.town] ?? 1;
  G.rep[ask.town] = Math.min(1, rep0 + MACH_REP_GAIN);
  const repUp = G.rep[ask.town] > rep0 + 1e-9;
  const ld = findTargetTram(G, ask);
  if (ld) applyTramTrain(G, ld, { modelId: ev.id, d: ev.d });
  const spread = spreadTrain(G, ask.town, ev, ld);
  const tname = nodeOf(G, ask.town)?.name || ask.town;
  const cut = Math.round((1 - ev.avg) * 100);
  note(G, `${tname}の電鉄に ${ev.id} を納めた（相談料 +${fee.toLocaleString('ja-JP')} 円・電力 −${cut}%）`);
  addReport(G, {
    title: `${tname}の電鉄に電車の制御装置を納めた`,
    what: `型番 ${ev.id}（${trainDesignName(ev.d)}）を納めた。相談料 +${fee.toLocaleString('ja-JP')} 円（制御装置の値段）${repUp ? '／町の信用が上がった' : ''}／電鉄の電力 1 日平均 −${cut}%（ラッシュ ×${ev.rush.toFixed(2)}・昼 ×${ev.mid.toFixed(2)}）。変換所の損失と使用率も同じ割合で下がる。${spread.length ? `評判を聞いて、${tname}の電鉄 ${spread.length} か所が 1 年以内に入れ替える。` : ''}`,
    units: TRAIN_UNITS,
    ok: true,
  });
  return { ok: true, id: ev.id, fee, town: ask.town, load: ld, ev, spread: spread.length, repUp, cut };
}
// おまかせ：抵抗制御のまま。見返りなし
export function deliverTrainAuto(G, askId) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const [ask] = m.asks.splice(idx, 1);
  const ld = findTargetTram(G, ask);
  if (ld) applyTramTrain(G, ld, { auto: true });
  note(G, `${nodeOf(G, ask.town)?.name || ask.town}の電鉄はおまかせ（抵抗制御・見返りなし）で済ませた`);
  return { ok: true, town: ask.town, auto: true };
}
