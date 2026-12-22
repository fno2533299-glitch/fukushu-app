// 動く系統の計算（1.56.0）：ためる電源。揚水の決まりを広げて、蓄電池も同じ仕組みで動かす
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 値はゲームの値。検算 試作/検算/再エネと蓄電池/検算_設備の値_v1.mjs。内容決め 試作/太陽光・風力と蓄電池_内容決め.md

import { PLANTS, PUMPED_HOURS } from './griddata.js';
import { commitNet, plantReady, pumpedEff } from './gridnet.js';
import { isVre } from './gridvre.js';

export const BESS_HOURS = 4; // 出せる時間（定格で）
export const BESS_EFF = 0.85; // 往復効率
export const BESS_DROOP = 0.02; // 調定率（火力・水力は 5%）
export const isBess = (type) => type === 'bess';
export const isInv = (type) => isVre(type) || type === 'bess'; // 同期機でないもの（パワーコンディショナで網につながる。周波数・調速機・送り出し電圧・優先順位を持たない）

// ためる電源の決まり。p.store は「入れた電気の kWh」（出せるのは store × eff）
export const storeSpec = (p, lc = null, G = null) => (p.type === 'bess' ? { hours: BESS_HOURS / BESS_EFF, eff: BESS_EFF } : { hours: PUMPED_HOURS, eff: pumpedEff(p, lc, G) });
export const storeMax = (p) => p.kw * (p.type === 'bess' ? BESS_HOURS / BESS_EFF : PUMPED_HOURS);
export const bessUsable = (p) => Math.max(0, p.store || 0) * BESS_EFF; // いま出せる kWh
export const bessList = (net, t) => (net.bess || []).filter((p) => plantReady(p, t) && !(p.hold > t));

// Σ min(kW, max(0, R − L)) ＝ E になる高さ L（lo より下は削らない）。戻り値：時間ごとに出す kW
export function shave(R, kw, E, lo = 0) {
  const at = (L) => R.map((r) => Math.min(kw, Math.max(0, r - L)));
  const sum = (L) => R.reduce((a, r) => a + Math.min(kw, Math.max(0, r - L)), 0);
  if (!(E > 1e-9) || !(kw > 1e-9) || !R.length) return R.map(() => 0);
  if (sum(lo) <= E) return at(lo);
  let a = lo, b = Math.max(...R);
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    if (sum(m) > E) a = m;
    else b = m;
  }
  return at(b);
}

// 48 時間の見通し。resid(k)＝k 時間後の残りの需要（損失込み。太陽光・風力を引いた分。負もある）、floor＝火力などの最低出力と、下げない電源の分
// D[k]＝k 時間後に出す kW（24 時間分。next()＝その次の日）、sur＝これから 24 時間に余る見込みで入れられる kWh
export function bessPlan(net, t, resid, floor) {
  const list = bessList(net, t);
  if (!list.length) return null;
  const kw = list.reduce((a, p) => a + p.kw, 0), C = list.reduce((a, p) => a + storeMax(p), 0), S = list.reduce((a, p) => a + (p.store || 0), 0);
  const day = Array.from({ length: 24 }, (_, k) => resid(k));
  const surAt = (r) => Math.min(kw, Math.max(0, floor - r));
  const sur = day.reduce((a, r) => a + surAt(r), 0);
  const k0 = day.findIndex((r) => surAt(r) > 1e-6); // 次に余りはじめる時間
  const E = S * BESS_EFF;
  let d1;
  if (k0 < 0) d1 = shave(day, kw, E, floor);
  else {
    // 余りが来る前と後に分ける。前：入れる場所が空くまでは必ず使う。後：余りでためた分も使える
    const pre = day.slice(0, k0), post = day.slice(k0);
    const all = shave(day, kw, E + sur * BESS_EFF, floor);
    const must = Math.max(0, S + sur - C) * BESS_EFF;
    const useA = Math.min(E, Math.max(must, all.slice(0, k0).reduce((a, b) => a + b, 0)));
    const dA = shave(pre, kw, useA, floor);
    const left = E - dA.reduce((a, b) => a + b, 0);
    d1 = [...dA, ...shave(post, kw, Math.min(C * BESS_EFF, left + sur * BESS_EFF), floor)];
  }
  // その次の日は、夜と昼の余りで満ちているとみる（使うときだけ計算する）
  let d2 = null;
  const next = () => (d2 ||= shave(Array.from({ length: 24 }, (_, k) => resid(24 + k)), kw, C * BESS_EFF, floor));
  return { D: d1, next, sur, kw, C, S, floor };
}
// k 時間後に出す見込みの kW（48 時間より先は、2 日目と同じ）
export const bessAt = (bp, k) => (!bp || k < 0 ? 0 : k < 24 ? bp.D[k] : (bp.next?.() || bp.D)[k % 24]);

// 1 時間分の動き（runNet から）。use＝予定して出す kW、up＝調速機と不足で足した kW、chg＝入れる kW（発電所ごと）
export function bessRun(net, t) {
  const list = bessList(net, t).map((p) => ({ p, kw: p.kw, able: Math.min(p.kw, bessUsable(p)), gov: bessUsable(p) >= p.kw - 1e-6 }));
  if (!list.length) return null;
  const able = list.reduce((a, x) => a + x.able, 0);
  const B = { list, able, use: 0, planned: 0, cut: 0, up: new Map(), chg: new Map(), chgSur: 0 };
  // 予定：発電機に割り振る量 need から、見通しの分を引く。最低出力より下には押し下げない
  B.plan = (need, floor, over) => {
    B.use = over || !net.bp ? 0 : Math.max(0, Math.min(net.bp.D[0], able, need - floor));
    B.planned = B.use;
    return need - B.use;
  };
  const useOf = (x) => (able > 1e-9 ? (B.use * x.able) / able : 0);
  // 調速機と同じ働き（残りが 1 時間分以上ある蓄電池だけ）。freqOutcome に渡す形
  B.govUnits = () => list.filter((x) => x.gov).map((x) => ({ x, kw: x.kw, droop: BESS_DROOP, head: Math.max(0, x.able - useOf(x) + (B.chg.get(x.p.id) || 0)) }));
  B.left = () => list.reduce((a, x) => a + Math.max(0, x.able - useOf(x) - (B.up.get(x.p.id) || 0) + (B.chg.get(x.p.id) || 0)), 0);
  B.addUp = (x, v) => v > 0 && B.up.set(x.p.id, (B.up.get(x.p.id) || 0) + v);
  // 足りないとき：残っている分を出す（出した kW を返す）
  B.force = (e) => {
    const l = B.left(), g = Math.min(e, l);
    if (!(g > 1e-9)) return 0;
    for (const x of list) B.addUp(x, (g * Math.max(0, x.able - useOf(x) - (B.up.get(x.p.id) || 0) + (B.chg.get(x.p.id) || 0))) / l);
    return g;
  };
  B.room = (x) => Math.max(0, Math.min(x.kw, storeMax(x.p) - (x.p.store || 0)) - (B.chg.get(x.p.id) || 0));
  B.off = () => (B.use = 0, B.planned = 0, B.up.clear(), B.chg.clear(), (B.chgSur = 0));
  // 発電所ごとの差し引き（正＝出す、負＝入れる）。同じ時間に両方はしない
  B.net = () => new Map(list.map((x) => [x.p.id, useOf(x) + (B.up.get(x.p.id) || 0) - (B.chg.get(x.p.id) || 0)]));
  return B;
}

// 供給力に数える kW：満ちた蓄電池で 1 日の山 R を削れる分（4 時間分しかないので、定格がそのまま数えられるとは限らない）
export function bessFirm(list, R) {
  const kw = list.reduce((a, p) => a + p.kw, 0);
  if (!(kw > 0) || !R.length) return 0;
  const d = shave(R, kw, kw * BESS_HOURS);
  return Math.max(0, Math.max(...R) - Math.max(...R.map((r, i) => r - d[i])));
}

// ---- 蓄電池がなかったときの起動の回数（1 年のリザルト用）。火力の運転・停止だけを、蓄電池なしの見込みで並べて動かす ----
export function bessShadow(G, lc, t, net, fc, o) {
  const st = (G.bessNo ||= {});
  const units = net.plants.map((p) => {
    const s = st[p.id] || { on: p.on, onAt: p.onAt, offAt: p.offAt, ws: p._wsOff };
    return { ...p, on: !!s.on, onAt: s.onAt ?? null, offAt: s.offAt ?? null, _ucKept: false, _wsOff: !!s.ws }; // 写し（元の発電所は変えない。Object.create で作ると、元のほうの読み書きが遅くなる）
  });
  const cm = commitNet(G, lc, t, { ...net, plants: units, bess: undefined }, (_, tt) => fc(net, tt), { ...o, shadow: true }); // 見通しは、覚えてある元の網の値を使う
  if (t % 24 === 0) for (const id of Object.keys(st)) if (!G.plants.some((p) => p.id === id)) delete st[id];
  for (const q of units) if (PLANTS[q.type].start > 0) st[q.id] = { on: q.on, onAt: q.onAt, offAt: q.offAt, ...(q._wsOff ? { ws: 1 } : {}) };
  return cm.started.length;
}
// 1 時間の記録：残り・きょうの出入り・1 年の合計
export function bessHour(G, r, t, last) {
  const B = r.bess, d = Math.floor(t / 24);
  let inn = 0, out = 0;
  last.batIn ||= {};
  for (const [id, v] of r.bat) {
    const p = B.list.find((x) => x.p.id === id).p;
    if (p.bday?.d !== d) p.bday = { d, i: 0, o: 0 };
    if (v < 0) {
      p.store = Math.min(storeMax(p), (p.store || 0) - v);
      p.bday.i -= v;
      inn -= v;
      last.batIn[id] = -v;
    } else if (v > 0) {
      p.store = Math.max(0, (p.store || 0) - v / BESS_EFF);
      p.bday.o += v;
      out += v;
    }
    last.plants[id] = Math.max(0, v);
  }
  const y = (G.yr.bess ||= {});
  for (const id of r.tripped || []) if (G.bessNo?.[id]) G.bessNo[id] = { on: false, onAt: null, offAt: null }; // 事故などで外れた発電機は、蓄電池なしの見込みでも止める
  y.i = (y.i || 0) + inn;
  y.o = (y.o || 0) + out;
  y.sv = (y.sv || 0) + (r.batSaved || 0);
  y.st0 = (y.st0 || 0) + (r.startsNo || 0);
  y.st1 = (y.st1 || 0) + (r.started?.length || 0);
  return { inn, out };
}
// いまの系統の蓄電池のまとめ（画面用）
export function bessSum(G, t = G.t) {
  const list = (G.plants || []).filter((p) => p.type === 'bess' && p.readyAt <= t);
  if (!list.length) return null;
  const kw = list.reduce((a, p) => a + p.kw, 0), use = list.reduce((a, p) => a + bessUsable(p), 0);
  const out = list.reduce((a, p) => a + (G.last?.plants?.[p.id] || 0), 0), inn = list.reduce((a, p) => a + (G.last?.batIn?.[p.id] || 0), 0);
  return { n: list.length, kw, use, max: kw * BESS_HOURS, k: kw > 0 ? use / (kw * BESS_HOURS) : 0, out, inn };
}
