// 1.37.0 送電線の輪：線が切れたあとの流れの移り（報告の 1 行）・事故波及防止リレー・「この線が切れたら」（N-1）・電圧の違う線の接続（kvMix）
// 潮流そのもの（直流法）は gridnet.js の dcModel・loopFlows。画面や保存に依存しない。外からは grid.js（入口）を通して使う

import { lineCapAt, lineKv, LINES, nodeOf, recordRepair, repairCost } from './griddata.js';
import { dcModel, lineCircuits, solve, townVNode } from './gridnet.js';
import { addReport, fmtKw, lineName, note, raise } from './gridevents.js';
import { techDone } from './gridtech.js';

export const SPS_HOURS = 12; // リレーで切った負荷は 12 時間か、切れた線が戻るまで切ったまま
export const SPS_WHY = '線が切れると、流れはリアクタンスの比でほかの線に移る。移った先が送れる量を超えると、その線も保護で切れて連鎖する。事故波及防止リレーは、いちばん効く町の負荷を先に切って連鎖を止める';
const SPS_UNITS = ['power-system-U14', 'power-system-U07'];

// 線の動いている回線の数（周波数違いで切れている線は 0）
const circuitsNow = (l, t) => (l.hzTrip ? 0 : lineCircuits(l, t));

// この時間に切れた線（前の時間より動いている回線が減った線。事故・過負荷・脱調のどれでも）。G.trips に 3 時間分残す
export function trackTrips(G, t) {
  const prev = G.last?.lines || {};
  const now = [];
  for (const l of G.lines) {
    const pv = prev[l.id];
    if (!pv || !(pv.n > 0) || LINES[l.kind].dc) continue;
    const n = circuitsNow(l, t);
    if (n < pv.n) now.push({ id: l.id, t, a: l.a, b: l.b, n0: pv.n });
  }
  const keep = (G.trips || []).filter((x) => x.t >= t - 2 && x.t < t);
  G.trips = keep.length || now.length ? [...keep, ...now] : undefined;
  return now;
}
// 過負荷の報告の 1 行：同じ網でその前の 2 時間以内に線が切れていたら「◯◯線が切れて、流れがこの線に移った」
export function shiftText(G, net, line, t) {
  const x = [...(G.trips || [])].reverse().find((r) => r.id !== line.id && r.t >= t - 2 && r.t <= t && (net.nodes.includes(r.a) || net.nodes.includes(r.b)));
  const l = x && G.lines.find((y) => y.id === x.id);
  return l ? `${lineName(G, l)}が切れて、流れがこの線に移った。` : '';
}

// 事故波及防止リレー（研究 sps）：その時間に線が切れた網で、ほかの線が送れる量（100%）を超えたら、いちばん効く町の負荷を切って 100% 以内に戻す
export function spsHour(G, lc, t, o, tripped) {
  // 切った負荷を戻す（12 時間たったか、切れた線が戻った）
  if (G.sps?.length) {
    const back = [];
    G.sps = G.sps.filter((x) => {
      const l = G.lines.find((y) => y.id === x.line);
      const ok = x.until <= t || !l || circuitsNow(l, t) >= (x.n0 || 1);
      if (ok) back.push(x);
      return !ok;
    });
    for (const x of back) note(G, `事故波及防止リレーで切った${nodeOf(G, x.town).name}の負荷を戻した`);
    if (!G.sps.length) delete G.sps;
  }
  if (!tripped.length || !techDone(G, 'sps', lc)) return [];
  // 解き直しながら切る（損失も減るので、1 回目は見積もりの 6 割。2 回目からは実際の効き方〔gain〕で直す）
  const added = [];
  let prev = null;
  let stuck = null;
  for (let it = 0; it < 8; it++) {
    const sol = solve(G, lc, t, { ...o, dry: true, noNoise: true });
    let step = null;
    for (const r of sol.results) {
      if (!r.net || r.net.dc || !r.flows || !r.net.edges.length) continue;
      const tr = tripped.find((x) => r.net.nodes.includes(x.a) || r.net.nodes.includes(x.b));
      if (!tr) continue;
      step = spsStep(G, t, r, sol, tr, prev);
      if (step) break;
    }
    if (!step) break;
    if (!step.town) {
      stuck = step;
      break;
    }
    const x = { town: step.town, kw: step.kw, at: t, until: t + SPS_HOURS, line: step.tr.id, n0: step.tr.n0, guard: step.line };
    (G.sps ||= []).push(x);
    added.push(x);
    prev = step;
  }
  // 町ごとにまとめて報告
  const byTown = new Map();
  for (const x of added) {
    const y = byTown.get(x.town);
    if (y) y.kw += x.kw;
    else byTown.set(x.town, { ...x });
  }
  if (added.length) G.sps = [...G.sps.filter((x) => !added.includes(x)), ...byTown.values()];
  for (const x of byTown.values()) {
    const e = G.lines.find((y) => y.id === x.guard), tl = G.lines.find((y) => y.id === x.line);
    addReport(G, {
      title: '事故波及防止リレーが働いた',
      what: `${e ? lineName(G, e) : '送電線'}を守るため、${nodeOf(G, x.town).name}の負荷を ${fmtKw(x.kw)} 切った${tl ? `（${lineName(G, tl)}が切れて、流れが移った）` : ''}。切った負荷は ${SPS_HOURS} 時間か、切れた線が戻るまで切ったまま（その分は売れない）。`,
      why: SPS_WHY,
      units: SPS_UNITS,
    });
    note(G, `事故波及防止リレーが${nodeOf(G, x.town).name}の負荷を ${fmtKw(x.kw)} 切った`);
  }
  if (stuck) {
    const e = G.lines.find((y) => y.id === stuck.line);
    addReport(G, { title: '事故波及防止リレー：守れる負荷がない', what: `${e ? lineName(G, e) : '送電線'}を守れる負荷が見つからなかった。`, why: SPS_WHY, units: SPS_UNITS });
  }
  return [...byTown.values()];
}
// 1 回分：送れる量（100%）を超えたいちばん重い線を、いちばん効く町の負荷で下げる量を見積もる
function spsStep(G, t, r, sol, tr, prev) {
  const net = r.net;
  let k = -1, ku = 1.0001;
  net.edges.forEach((e, j) => {
    const u = r.flows.get(e.id)?.util || 0;
    if (u > ku) (ku = u), (k = j);
  });
  if (k < 0) return null;
  const e = net.edges[k];
  const M = dcModel(G, net, t);
  // 流れ（a → b を正）と、そこから組み立てた節点の注入（消費が正）
  const inj = new Float64Array(M.N);
  let pk = 0;
  net.edges.forEach((x, j) => {
    const f = r.flows.get(x.id);
    if (!f) return;
    const v = (f.child === M.ends[j][1] ? 1 : -1) * f.p;
    if (j === k) pk = v;
    inj[M.ix.get(M.ends[j][1])] += v;
    inj[M.ix.get(M.ends[j][0])] -= v;
  });
  // 負荷を減らした分は、今発電している側が同じ割合で減らすとみなす
  const genW = new Float64Array(M.N);
  let gsum = 0;
  for (let i = 0; i < M.N; i++) if (inj[i] < 0) (genW[i] = -inj[i]), (gsum += -inj[i]);
  if (gsum <= 0) return { line: e.id, tr, town: null };
  for (let i = 0; i < M.N; i++) genW[i] /= gsum;
  // 実際の効き方：前の回と同じ線なら、見積もりに対して実際にどれだけ下がったか
  const P = Math.abs(pk);
  let gain = null;
  if (prev && prev.line === e.id && prev.kw > 0 && prev.dp > 0) gain = Math.min(5, Math.max(0.3, (prev.P - P) / (prev.kw * prev.dp)));
  let best = null;
  for (const n of net.nodes) {
    if (!nodeOf(G, n)?.town || !M.ix.has(townVNode(G, n))) continue;
    const left = sol.dem.get(n)?.genA ?? sol.dem.get(n)?.a ?? 0;
    if (!(left > 1)) continue;
    const d = new Float64Array(M.N);
    for (let i = 0; i < M.N; i++) d[i] = genW[i];
    d[M.ix.get(townVNode(G, n))] -= 1;
    const dk = M.flowsOf(M.solveTh((v) => d[M.ix.get(v)]))[k];
    const dp = P - Math.abs(pk + dk);
    if (dp > 1e-4 && (!best || dp > best.dp)) best = { n, dp, left };
  }
  if (!best) return { line: e.id, tr, town: null };
  // 負荷を切ると P と Q が同じ割合で減るとみなす（線の力率はそのまま）。|P| を 1/使用率 倍まで下げる
  const over = P * (1 - 1 / ku) * 1.002;
  const kw = Math.min(best.left, (over / (best.dp * (gain ?? 1))) * (gain == null ? 0.6 : 1));
  return { line: e.id, tr, town: best.n, kw, dp: best.dp, P };
}

// 線の詳細の「この線が切れたら」：今の状態でその線を外して解き直し、使用率がいちばん高くなる線と、停電する量
// （詳細を開いたときだけ計算。開いたまま進めても、設備が変わらなければ 6 時間は覚えておく）
const cutCache = new Map();
export function lineCutCheck(G, lc, id) {
  const l = G.lines.find((x) => x.id === id);
  if (!l || LINES[l.kind].dc) return null;
  const t = G.t;
  const key = `${G.islandNo ?? ''}|${id}|${Math.floor(t / 6)}|${G.nextId}|${G.lines.length}|${G.plants.length}|${G.subs.length}|${G.loads.length}|${G.lines.map((x) => `${x.kind}:${lineCircuits(x, t)}`).join(',')}`;
  if (cutCache.has(key)) return cutCache.get(key);
  const o = { dry: true, noNoise: true };
  const utilOf = (sol) => {
    const m = new Map();
    for (const r of sol.results) if (r.flows) for (const [lid, f] of r.flows) m.set(lid, f.util || 0);
    return m;
  };
  const shortOf = (sol) => {
    let s = 0;
    for (const [n, d] of sol.dem) s += Math.max(0, d.a * (1 - Math.min(1, sol.served.get(n) || 0)));
    return s;
  };
  const base = solve(G, lc, t, o);
  const keep = l.downUntil;
  let cut;
  try {
    l.downUntil = Math.max(keep || 0, t + 1);
    cut = solve(G, lc, t, o);
  } finally {
    l.downUntil = keep;
  }
  const u0 = utilOf(base), u1 = utilOf(cut);
  let worst = null;
  for (const [lid, u] of u1) if (lid !== id && (!worst || u > worst.util)) worst = { id: lid, util: u, now: u0.get(lid) || 0 };
  const res = { worst, short: Math.max(0, shortOf(cut) - shortOf(base)) };
  if (cutCache.size > 20) cutCache.clear();
  cutCache.set(key, res);
  return res;
}

// 電圧の違う線の接続（kvMix）：11 kV 以上の線ができあがったとき、町の端に動いている変電所がなく、同じ町に電圧の違う 11 kV 以上の線がすでにある
export function kvMixCheck(G, lc, l, t) {
  if (!LINES[l.kind].hv) return null;
  for (const id of [l.a, l.b]) {
    if (!nodeOf(G, id)?.town) continue; // 発電所の地点は対象外
    if (G.subs.some((s) => s.town === id && s.readyAt <= t && s.downUntil <= t)) continue;
    const o = G.lines.find((x) => x !== l && LINES[x.kind].hv && x.readyAt <= t && (x.a === id || x.b === id) && lineKv(x) !== lineKv(l));
    if (!o) continue;
    const town = nodeOf(G, id).name;
    return raise(G, lc, 'kvMix', {
      line: l.id,
      other: o.id,
      town: id,
      what: `変電所のない${town}に、${lineName(G, l)}（${lineKv(l)} kV）ができあがった。この町にはすでに${lineName(G, o)}（${lineKv(o)} kV）が来ている。`,
      cool: 24,
    });
  }
  return null;
}
// kvMix の結果：正解＝被害なし（その線は今と同じく変電所ができるまで動かない）。不正解＝その線と、同じ町の電圧の違う線を 48 時間止める＋修理費
export function kvMixResolve(G, inc, correct) {
  if (correct) return '変電所（変圧器）ができるまで、新しい線は入れずに待った。被害はない。';
  const ls = [inc.line, inc.other].map((id) => G.lines.find((x) => x.id === id)).filter(Boolean);
  for (const x of ls) {
    x.downUntil = Math.max(x.downUntil || 0, G.t + 48);
    x.downCause = 'other';
    recordRepair(G, repairCost(x));
  }
  return '電圧の違う線をじかにつないでしまい、大きな電流が流れて保護で切れた。2 本とも 48 時間止まり、修理費がかかった。';
}
