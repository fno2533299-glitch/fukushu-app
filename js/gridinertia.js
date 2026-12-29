// 動く系統の計算（1.57.0）：慣性。回っている機械の重りと、発電機が落ちた直後に周波数の下がる速さ
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 太陽光・風力（屋根を含む）のない網では何もしない。内容決め 試作/慣性_内容決め.md（出典・測った値）

import { isHydroType, nodeOf, PLANTS } from './griddata.js';
import { ccRunUnits, ccUnits, isCc } from './gridcc.js';
import { capNow, hydroCondPlants, networks, plantReady, subVarActive } from './gridnet.js';
import { bessUsable } from './gridbess.js';
import { isVre } from './gridvre.js';

// 単位慣性定数 H（秒）：容量と同じ電力を何秒出せるだけの回転のエネルギーか
export const INERTIA_H = { th: 4, nuc: 4, hy: 5, sync: 8, gfm: 8 };
export const INERTIA_NAMES = { th: '火力', nuc: '原子力', hy: '水力', sync: '同期調相機', gfm: '蓄電池' };
export const INERTIA_UNITS = ['power-system-U01', 'power-system-U03', 'generation-U10', 'control-1-U05'];
export const ROCOF_MAX = 2; // Hz/s。これを超えると、太陽光・風力のインバータが運転を続けられない
// 2 Hz/s のすぐ近くだけ、超えたかどうかが分かるように小数 2 桁で
export const rocofTxt = (r) => r.toFixed(Math.abs(r - ROCOF_MAX) < 0.05 ? 2 : 1);
const ROCOF_AIM = 1.9; // 多めに回すときの目標（少し余裕を見る）
const kindOf = (p) => (p.type === 'nuclear' ? 'nuc' : isHydroType(p.type) ? 'hy' : 'th');
export const plantH = (p) => (!PLANTS[p?.type]?.ac || isVre(p.type) || p.type === 'bess' ? 0 : INERTIA_H[kindOf(p)]);
// 1.69.0 出力 out のときに回っている容量（コンバインドサイクルは動いている軸だけ）と、1 台落ちたときに失う容量・出力
export const spinKw = (p, out) => (isCc(p) ? (p.kw * ccRunUnits(p, out / p.kw)) / ccUnits(p) : p.kw);
const lose1 = (x) => (isCc(x.p) ? { kw: x.p.kw / ccUnits(x.p), out: x.out / Math.max(1, ccRunUnits(x.p, x.out / x.p.kw)) } : { kw: x.p.kw, out: x.out });
export const gfmOn = (G) => !!G?.tech?.gfm; // 研究「グリッドフォーミング」
export const gfmLive = (p) => bessUsable(p) > p.kw * 0.05; // 残りが少しでもあれば（3 分分）、一瞬の支えはできる
// 落ちた電力 kW と慣性 M（kW·s）から、周波数の下がる速さ（Hz/s）
export const rocofOf = (kw, M, f0) => (!(kw > 0) ? 0 : M > 1e-9 ? (kw * f0) / (2 * M) : Infinity);

// 発電機のほかに回っているもの：同期調相機・調相運転の水力・くみ上げ中の揚水・慣性の働きを持つ蓄電池（kW·s）
export function inertiaBase(G, net, t, liveIds, pumpIds = null) {
  const b = { th: 0, nuc: 0, hy: 0, sync: 0, gfm: 0 };
  for (const s of subVarActive(G, net, t).syncs) b.sync += INERTIA_H.sync * s.mvar * 1000;
  for (const p of hydroCondPlants(G, net, t, liveIds, pumpIds)) b.hy += INERTIA_H.hy * p.kw;
  if (pumpIds) for (const p of net.plants) if (pumpIds.has(p.id) && p.type === 'pumped' && !liveIds.has(p.id)) b.hy += INERTIA_H.hy * p.kw;
  if (gfmOn(G)) for (const p of net.bess || []) if (plantReady(p, t) && !(p.hold > t) && gfmLive(p)) b.gfm += INERTIA_H.gfm * p.kw;
  return b;
}
export const sumM = (b) => b.th + b.nuc + b.hy + b.sync + b.gfm;
// 発電機ごとの出力 [{ p, out }] と、ほかの慣性 base から、1 台落ちたときにいちばん速く下がる場合
export function rocofN1(list, base, f0) {
  let M = base, top = null, r = 0;
  for (const x of list) M += plantH(x.p) * spinKw(x.p, x.out);
  for (const x of list) {
    const o = lose1(x);
    const v = rocofOf(o.out, M - plantH(x.p) * o.kw, f0);
    if (v > r) (r = v), (top = x);
  }
  return { M, r, top };
}

// ---- 同期発電機を多めに回す（運転のパネルの切り替え。commitNet から）----
// k 時間後に、運転を決めた発電機 list（p・cap）だけで 1 台落ちても ROCOF_AIM を超えないか。V＝太陽光・風力、need＝残りの需要
export function inertiaShort(G, net, t, list, need, V, f0) {
  if (!(V > 0.05 * (need + V))) return false; // 太陽光・風力がほとんど出ていない時間は要らない
  if (list.length < 2) return true;
  const minOf = (c) => (c.p.type === 'nuclear' || c.p.type === 'ror' ? c.cap : Math.min(c.min, c.cap));
  // 出力の見込み：最低出力から始めて、決めた順に足す（いちばん大きく出る場合に寄せる）
  let left = need - list.reduce((a, c) => a + minOf(c), 0);
  const us = list.map((c) => {
    const m = minOf(c), g = Math.min(Math.max(0, left), c.cap - m);
    left -= g;
    return { p: c.p, out: m + g };
  });
  return rocofN1(us, sumM(inertiaBase(G, net, t, new Set(list.map((c) => c.p.id)))), f0).r > ROCOF_AIM;
}

// ---- いまの網ごとの慣性（画面用）----
export function inertiaNets(G, lc = null) {
  const l = G.last;
  if (!l?.plants) return [];
  const t = Math.max(0, G.t - 1);
  return networks(G, G.t, false).filter((n) => !n.dc && n.vre?.length && n.plants.length).map((net) => {
    const f0 = net.plants.find((p) => p.hz)?.hz || G.hz || 50;
    const live = net.plants.filter((p) => (l.plants[p.id] || 0) > 0.05).map((p) => ({ p, out: l.plants[p.id] }));
    const pumps = new Set(net.plants.filter((p) => (l.pumpBy?.[p.id] || 0) > 1e-6).map((p) => p.id));
    const part = inertiaBase(G, net, t, new Set(live.map((x) => x.p.id)), pumps);
    const n1 = rocofN1(live, sumM(part), f0);
    for (const x of live) part[kindOf(x.p)] += plantH(x.p) * spinKw(x.p, x.out);
    const vre = net.vre.reduce((a, p) => a + (p.type === 'roof' ? l.roof?.[p.site] || 0 : l.plants[p.id] || 0), 0);
    const inv = vre + (net.bess || []).reduce((a, p) => a + (l.plants[p.id] || 0), 0);
    const gen = live.reduce((a, x) => a + x.out, 0);
    const rest = n1.top ? n1.M - plantH(n1.top.p) * lose1(n1.top).kw : 0;
    const lack = n1.top ? Math.max(0, (lose1(n1.top).out * f0) / (2 * ROCOF_MAX) - rest) : 0; // 2 Hz/s に収めるのに足りない慣性
    const main = [...net.nodes].sort((a, b) => (l.towns?.[b]?.d || 0) - (l.towns?.[a]?.d || 0))[0];
    return { net, f0, name: nodeOf(G, main)?.name || '', part, M: n1.M, r: n1.r, top: n1.top, vre, inv, gen, load: l.nets?.find((x) => !x.dc && net.nodes.includes(x.main))?.load || gen + inv, lack, over: n1.r > ROCOF_MAX && vre > 1, live: live.length, capFree: lc ? live.reduce((a, x) => a + Math.max(0, capNow(G, x.p, G.t, false, lc) - x.out), 0) : 0 };
  }).filter((x) => x.live > 0).sort((a, b) => b.load - a.load);
}
