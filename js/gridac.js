// 1.40.0 交流潮流：網ごとに各節点の電圧の大きさ・位相と、線の有効・無効電力を高速分離法（XB 形）で解く
// この版は「見るだけ」：町の詳細・線の詳細を開いたときだけ解く（遊びの決まり・損失・料金は今の計算のまま）
// 仕様：Code依頼_1.40.0_交流潮流（電圧と無効電力の計算）。検算：試作/検算/交流潮流/検算_高速分離法_v1.mjs
// 基準 100 MVA・各線の kV（runKv があればそれ）を基準電圧。変電所はインピーダンスのない理想変圧器（電圧の違う線が同じ町につながっても 1 つの節点）
import { CABLE_C, LINE_C, LINES, lineKv, optOn } from './griddata.js';
import { lineCircuits, lineVEnd, lineXohm, solve, townVNode } from './gridnet.js';

export const AC_SB = 100e3; // 基準容量 100 MVA（kW で）
export const AC_TOL = 1e-6; // 収束：ミスマッチ ≤ 1e-6 pu（0.1 kW）
export const AC_MAX_IT = 30;
export const AC_V_LO = 0.5; // 途中でこの範囲を外れたら「電圧が保てない（電圧崩壊）」
export const AC_V_HI = 2;
export const AC_QMAX_K = 0.62; // 発電機の無効電力の上限＝定格 × 0.62（力率 0.85。ゲームの値）

// 線 → π 形の r・x・対地 bsh（全体）。どれも pu（基準 100 MVA・線の kV）。n は動いている回線の数、hz は網の周波数
export function acLinePu(e, hz, n, t = Infinity) {
  const kv = lineKv(e), zb = (kv * kv) / (AC_SB / 1000), m = Math.max(1, n);
  const cab = Math.min(e.km || 0, e.cableKm || 0);
  const re = cab > 0 && (t === Infinity ? !!e.opts?.reactor : optOn(e, 'reactor', t)); // 分路リアクトル：ケーブルの部分の b を半分（cableCapFactor の「L を半分」と同じ考え）
  const cUf = LINE_C * Math.max(0, (e.km || 0) - cab) + (CABLE_C[kv] || 0) * cab * (re ? 0.5 : 1);
  return {
    r: (LINES[e.kind].r * (e.km || 0)) / m / zb,
    x: Math.max(lineXohm(e, hz, m), 1e-9) / zb,
    bsh: 2 * Math.PI * hz * cUf * 1e-6 * m * zb,
  };
}

// 密な行列の LU 分解（並べ替えなし。B′・B″ は対角が強いので足りる）と解き方
function luDense(A) {
  const m = A.length;
  for (let k = 0; k < m; k++) {
    const Ak = A[k];
    for (let i = k + 1; i < m; i++) {
      const Ai = A[i];
      const f = (Ai[k] /= Ak[k]);
      if (!f) continue;
      for (let j = k + 1; j < m; j++) Ai[j] -= f * Ak[j];
    }
  }
  return A;
}
function luSolve(A, y) {
  const m = A.length;
  for (let i = 0; i < m; i++) { const Ai = A[i]; let s = y[i]; for (let j = 0; j < i; j++) s -= Ai[j] * y[j]; y[i] = s; }
  for (let i = m - 1; i >= 0; i--) { const Ai = A[i]; let s = y[i]; for (let j = i + 1; j < m; j++) s -= Ai[j] * y[j]; y[i] = s / Ai[i]; }
  return y;
}

// 網の形 → アドミタンス行列（疎な隣の一覧）。網の形・周波数・分路リアクトルで決まる。B′・B″ の分解はそれぞれ 16 件まで覚える
const Y_CACHE = new Map();
const B1_CACHE = new Map();
const B2_CACHE = new Map();
const remember = (C, k, v) => {
  if (C.size >= 16) C.delete(C.keys().next().value);
  C.set(k, v);
  return v;
};
export const acCacheStat = () => ({ y: Y_CACHE.size, b1: B1_CACHE.size, b2: B2_CACHE.size });
export function acClearCache() {
  Y_CACHE.clear();
  B1_CACHE.clear();
  B2_CACHE.clear();
}

// 線の一覧（{ id, a, b, r, x, bsh }。a・b は節点の名前）から Y を作る。vs：節点の名前の一覧（先に並べる順）
function buildY(vs, lines) {
  const ix = new Map();
  for (const v of vs) if (!ix.has(v)) ix.set(v, ix.size);
  for (const l of lines) for (const v of [l.a, l.b]) if (!ix.has(v)) ix.set(v, ix.size);
  const N = ix.size;
  const Gd = new Float64Array(N), Bd = new Float64Array(N), Bpd = new Float64Array(N);
  const off = Array.from({ length: N }, () => new Map()); // k → { g, b, bp }
  const L = [];
  for (const l of lines) {
    const i = ix.get(l.a), k = ix.get(l.b);
    if (i === k) continue;
    const z2 = l.r * l.r + l.x * l.x, g = l.r / z2, bb = -l.x / z2, bp = 1 / l.x;
    Gd[i] += g; Gd[k] += g;
    Bd[i] += bb + l.bsh / 2; Bd[k] += bb + l.bsh / 2;
    Bpd[i] += bp; Bpd[k] += bp;
    for (const [u, w] of [[i, k], [k, i]]) {
      const o = off[u].get(w) || { g: 0, b: 0, bp: 0 };
      o.g -= g; o.b -= bb; o.bp -= bp;
      off[u].set(w, o);
    }
    L.push({ id: l.id, i, k, g, bb, bsh: l.bsh });
  }
  // 計算用：隣（自分を含む）の番号と G・B を平らな配列に
  const nbIdx = [], nbG = [], nbB = [];
  for (let i = 0; i < N; i++) {
    const ks = [i, ...off[i].keys()];
    nbIdx.push(Int32Array.from(ks));
    nbG.push(Float64Array.from(ks, (k) => (k === i ? Gd[i] : off[i].get(k).g)));
    nbB.push(Float64Array.from(ks, (k) => (k === i ? Bd[i] : off[i].get(k).b)));
  }
  return { ix, N, Bd, Bpd, off, L, nbIdx, nbG, nbB };
}

// 高速分離法の本体。buses：[{ v, p, q（注入。発電が正・pu）, gen: { qmax（pu）, qLoad（pu）} | null }]、slack：節点の番号
// Y：buildY の結果、keyY：その鍵（B′・B″ を覚えるため）。PV の節点は 1.0 pu
function fdSolve(Y, keyY, buses, slack) {
  const { N, nbIdx, nbG, nbB } = Y;
  const th = new Float64Array(N), V = new Float64Array(N).fill(1);
  const Psp = new Float64Array(N), Qsp = new Float64Array(N);
  const isPV = new Uint8Array(N), qmax = new Float64Array(N), qLoad = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const b = buses[i];
    Psp[i] = b.p;
    Qsp[i] = b.q;
    if (b.gen && i !== slack) (isPV[i] = 1), (qmax[i] = b.gen.qmax), (qLoad[i] = b.gen.qLoad);
  }
  const nonSlack = [];
  for (let i = 0; i < N; i++) if (i !== slack) nonSlack.push(i);
  const k1 = `${keyY}#${slack}`;
  let B1 = B1_CACHE.get(k1);
  if (!B1) {
    const pos = new Map(nonSlack.map((i, j) => [i, j]));
    const A = nonSlack.map(() => new Float64Array(nonSlack.length));
    nonSlack.forEach((i, j) => {
      A[j][j] = Y.Bpd[i];
      for (const [k, o] of Y.off[i]) if (pos.has(k)) A[j][pos.get(k)] = o.bp;
    });
    B1 = remember(B1_CACHE, k1, luDense(A));
  }
  let pq = null, B2 = null, pvKey = null;
  const P = new Float64Array(N), Q = new Float64Array(N);
  const calc = () => {
    for (let i = 0; i < N; i++) {
      const ks = nbIdx[i], gs = nbG[i], bs = nbB[i], vi = V[i], ti = th[i];
      let p = 0, q = 0;
      for (let j = 0; j < ks.length; j++) {
        const k = ks[j], d = ti - th[k], c = Math.cos(d), s = Math.sin(d), vv = vi * V[k];
        p += vv * (gs[j] * c + bs[j] * s);
        q += vv * (gs[j] * s - bs[j] * c);
      }
      P[i] = p;
      Q[i] = q;
    }
  };
  let it = 0, mis = Infinity, qHit = 0, collapse = false, why = null;
  for (; it < AC_MAX_IT; it++) {
    calc();
    // PV の発電機が無効電力の上限に当たったら、上限で固定して PQ にする
    for (let i = 0; i < N; i++) {
      if (!isPV[i]) continue;
      const qg = Q[i] + qLoad[i];
      if (Math.abs(qg) > qmax[i]) (isPV[i] = 0), (Qsp[i] = Math.sign(qg) * qmax[i] - qLoad[i]), qHit++;
    }
    let k2 = '';
    for (const i of nonSlack) if (isPV[i]) k2 += `${i},`;
    if (k2 !== pvKey) {
      pvKey = k2;
      pq = nonSlack.filter((i) => !isPV[i]);
      const kb = `${keyY}#${slack}#${k2}`;
      B2 = B2_CACHE.get(kb);
      if (!B2) {
        const pos = new Map(pq.map((i, j) => [i, j]));
        const A = pq.map(() => new Float64Array(pq.length));
        pq.forEach((i, j) => {
          A[j][j] = -Y.Bd[i];
          for (const [k, o] of Y.off[i]) if (pos.has(k)) A[j][pos.get(k)] = -o.b;
        });
        B2 = remember(B2_CACHE, kb, luDense(A));
      }
    }
    mis = 0;
    const dP = new Float64Array(nonSlack.length);
    nonSlack.forEach((i, j) => {
      const d = Psp[i] - P[i];
      dP[j] = d / V[i];
      if (Math.abs(d) > mis) mis = Math.abs(d);
    });
    for (const i of pq) if (Math.abs(Qsp[i] - Q[i]) > mis) mis = Math.abs(Qsp[i] - Q[i]);
    if (!(mis <= AC_TOL)) {
      if (!Number.isFinite(mis)) { collapse = true; why = 'it'; break; }
    } else break;
    const a = luSolve(B1, dP);
    nonSlack.forEach((i, j) => (th[i] += a[j]));
    calc();
    if (pq.length) {
      const v = luSolve(B2, Float64Array.from(pq, (i) => (Qsp[i] - Q[i]) / V[i]));
      pq.forEach((i, j) => (V[i] += v[j]));
    }
    // 電圧が保てない：0.5 pu を下回る（電圧崩壊）か 2 pu を超える（軽い負荷の長い線の充電電流で上がりすぎる）
    if (V.some((x) => !(x > AC_V_LO && x < AC_V_HI))) {
      collapse = true;
      why = V.some((x) => x >= AC_V_HI) && !V.some((x) => !(x > AC_V_LO)) ? 'high' : 'low';
      it++;
      break;
    }
  }
  if (!collapse && !(mis <= AC_TOL)) (collapse = true), (why = 'it'); // 30 回で収束しないときも同じ扱い
  if (!collapse) calc();
  return { it, mis, V, th, P, Q, qHit, collapse, why };
}

// 線の両端の電力（pu）：pa・qa は a の側から線に入る向き、pb・qb は b の側へ出る向き（受け端に届く）
function branchPower(L, V, th) {
  const { i, k, g, bb, bsh } = L;
  const d = th[i] - th[k], c = Math.cos(d), s = Math.sin(d), vv = V[i] * V[k];
  const pab = V[i] * V[i] * g - vv * (g * c + bb * s);
  const qab = -V[i] * V[i] * (bb + bsh / 2) - vv * (g * s - bb * c);
  const pba = V[k] * V[k] * g - vv * (g * c - bb * s);
  const qba = -V[k] * V[k] * (bb + bsh / 2) - vv * (-g * s - bb * c);
  return { pa: pab, qa: qab, pb: -pba, qb: -qba, loss: pab + pba, charge: (bsh / 2) * (V[i] * V[i] + V[k] * V[k]) };
}

// 汎用の入口（テスト・検算用）：buses：[{ id, p, q（消費が正。kW・kvar）, gen: { v（pu、使わない＝1.0）, qmax（kvar）} | null }]（gen のある節点で定格最大を slack にしたいときは slack を指定）
// lines：[{ id, a, b, r, x, bsh（pu）}]。slack：節点の id（省略で buses[0]）
export function acSolveBuses(buses, lines, { slack = null } = {}) {
  const Y = buildY(buses.map((b) => b.id), lines);
  const keyY = `raw:${buses.map((b) => b.id).join(',')}|${lines.map((l) => `${l.a}>${l.b}:${l.r}:${l.x}:${l.bsh}`).join('|')}`;
  const bs = new Array(Y.N);
  for (const [v, i] of Y.ix) bs[i] = { p: 0, q: 0, gen: null };
  for (const b of buses) {
    const x = bs[Y.ix.get(b.id)];
    x.p -= b.p / AC_SB;
    x.q -= b.q / AC_SB;
    if (b.gen) x.gen = { qmax: (b.gen.qmax ?? Infinity) / AC_SB, qLoad: b.q / AC_SB };
  }
  const s = Y.ix.get(slack ?? buses[0].id);
  const r = fdSolve(Y, keyY, bs, s);
  const V = new Map(), th = new Map();
  for (const [v, i] of Y.ix) (V.set(v, r.V[i]), th.set(v, r.th[i]));
  const lineRes = new Map();
  for (const L of Y.L) {
    const b = branchPower(L, r.V, r.th);
    lineRes.set(L.id, { pa: b.pa * AC_SB, qa: b.qa * AC_SB, pb: b.pb * AC_SB, qb: b.qb * AC_SB, loss: b.loss * AC_SB, charge: b.charge * AC_SB });
  }
  return { ok: !r.collapse, collapse: r.collapse, why: r.why, it: r.it, mis: r.mis * AC_SB, qHit: r.qHit, V, th, lines: lineRes };
}

// ゲームの網を解く。inj：flowsFor と同じ形（vnode → { p, q }。消費が正・発電が負。kW・kvar）、gens：flowsFor の gens（{ id, v, kw, p, q, on }。q は inj に足した無効電力）
// o.waste：発電機 → 最低出力で捨てた分 kW（runNet の plantWaste。給電の決まりで捨てた分は網に出さない）
// → { ok, collapse, why（'low' 電圧崩壊・'high' 上がりすぎ・'it' 収束しない）, it, V: Map<vnode, pu>, th: Map<vnode, rad>, lines: Map<id, { pa, qa, pb, qb, loss, charge }>, qGen: Map<plantId, kvar>, slack }
// 発電機の節点は PV（1.0 pu。無効電力は定格 × 0.62 まで）。slack は網の中でいちばん定格の大きい運転中の発電機（同じなら id の順）。
// 発電機がなく FC・直流送電で受けるだけの網はその受け口（注入がいちばん大きい節点）。どちらもなければ解かない（none: true）
export function acFlow(G, net, t, inj, gens = [], o = {}) {
  const none = { ok: false, collapse: false, none: true, it: 0, V: new Map(), th: new Map(), lines: new Map(), qGen: new Map(), slack: null };
  if (!net || net.dc) return none;
  const f0 = net.plants.find((p) => p.hz)?.hz || G.hz || 50;
  const live = (gens || []).filter((g) => g.on !== false);
  // slack
  let slackV = null;
  if (live.length) {
    const big = [...live].sort((a, b) => b.kw - a.kw || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0))[0];
    slackV = big.v;
  } else {
    let best = -1e-6;
    for (const [v, x] of inj || []) if ((x.p || 0) < best) (best = x.p), (slackV = v);
  }
  if (slackV == null) return none;
  // 網の形（dcModel と同じ鍵に、周波数・分路リアクトルを足す）
  const ends = net.edges.map((e) => [lineVEnd(G, e, 'a'), lineVEnd(G, e, 'b')]);
  const ns = net.edges.map((e) => lineCircuits(e, t));
  const keyY = `${f0}|${(net.vnodes || []).join(',')}|${net.edges.map((e, k) => `${e.id}:${ends[k][0]}>${ends[k][1]}:${ns[k]}:${e.runKv || 0}:${e.cableKm > 0 && optOn(e, 'reactor', t) ? 1 : 0}`).join('|')}`;
  let Y = Y_CACHE.get(keyY);
  if (!Y) {
    const lines = net.edges.map((e, k) => ({ id: e.id, a: ends[k][0], b: ends[k][1], ...acLinePu(e, f0, ns[k], t) }));
    Y = remember(Y_CACHE, keyY, buildY(net.vnodes || [], lines));
  }
  if (!Y.ix.has(slackV)) return none;
  // 節点の注入（pu）。発電機の節点の無効電力は解き直すので、inj に足した分を引いて「負荷の分」を覚える
  const bs = new Array(Y.N);
  for (let i = 0; i < Y.N; i++) bs[i] = { p: 0, q: 0, gen: null };
  for (const [v, x] of inj || []) {
    const i = Y.ix.get(v);
    if (i == null) continue;
    bs[i].p -= (x.p || 0) / AC_SB;
    bs[i].q -= (x.q || 0) / AC_SB;
  }
  const genAt = new Map();
  for (const g of live) {
    const i = Y.ix.get(g.v);
    if (i == null) continue;
    (genAt.get(i) || genAt.set(i, []).get(i)).push(g);
    const w = Math.min(Math.max(0, g.p || 0), o.waste?.get(g.id) || 0);
    if (w > 0) bs[i].p -= w / AC_SB;
  }
  for (const [i, gs] of genAt) {
    const qGenInj = gs.reduce((a, g) => a + (g.q || 0), 0); // inj に足した発電機の無効電力（消費が正の向き）
    const qLoad = -bs[i].q - qGenInj / AC_SB; // 負荷の無効電力（消費が正。pu）
    bs[i].gen = { qmax: gs.reduce((a, g) => a + g.kw * AC_QMAX_K, 0) / AC_SB, qLoad };
    bs[i].q = -qLoad; // PQ になったとき、ここに発電機の上限を足す
  }
  const s = Y.ix.get(slackV);
  const r = fdSolve(Y, keyY, bs, s);
  const V = new Map(), th = new Map();
  for (const [v, i] of Y.ix) (V.set(v, r.V[i]), th.set(v, r.th[i]));
  const lineRes = new Map();
  for (const L of Y.L) {
    const b = branchPower(L, r.V, r.th);
    lineRes.set(L.id, { pa: b.pa * AC_SB, qa: b.qa * AC_SB, pb: b.pb * AC_SB, qb: b.qb * AC_SB, loss: b.loss * AC_SB, charge: b.charge * AC_SB });
  }
  // 発電機の無効電力：節点の Q ＋ 負荷の分を、定格の比で分ける
  const qGen = new Map();
  if (!r.collapse) {
    for (const [i, gs] of genAt) {
      const qg = (r.Q[i] + (bs[i].gen?.qLoad || 0)) * AC_SB;
      const sum = gs.reduce((a, g) => a + g.kw, 0);
      for (const g of gs) qGen.set(g.id, sum > 0 ? (qg * g.kw) / sum : qg / gs.length);
    }
  }
  return { ok: !r.collapse, collapse: r.collapse, why: r.why, none: false, it: r.it, mis: r.mis * AC_SB, qHit: r.qHit, V, th, lines: lineRes, qGen, slack: slackV, hz: f0 };
}

// ---- 画面から：町の詳細・線の詳細を開いたとき、その網を 1 回解く（開いたままなら 1 時間ごと。lineCutCheck と同じ）----
const viewCache = new Map();
function viewOf(G, lc) {
  const t = G.t;
  const key = `${G.islandNo ?? ''}|${t}|${G.nextId}|${G.lines.length}|${G.plants.length}|${G.subs.length}|${G.loads.length}|${(G.priority || []).join(',')}|${G.lines.map((x) => lineCircuits(x, t)).join('')}`;
  let S = viewCache.get(key);
  if (!S) {
    const sol = solve(G, lc, t, { dry: true, noNoise: true });
    S = { sol, byNet: new Map() };
    if (viewCache.size > 4) viewCache.clear();
    viewCache.set(key, S);
  }
  return S;
}
function acOfResult(G, S, r) {
  if (!S.byNet.has(r)) S.byNet.set(r, r.inj ? acFlow(G, r.net, G.t, r.inj, r.genInj, { waste: r.plantWaste }) : null);
  return S.byNet.get(r);
}
// 町の電圧：{ v（pu）, kv（いちばん高い電圧の線の kV）, collapse } | null（交流の網につながっていない・解けない網）
export function acTownView(G, lc, id) {
  const S = viewOf(G, lc);
  const r = S.sol.results.find((x) => !x.net.dc && x.net.nodes.includes(id) && x.net.edges.length);
  if (!r) return null;
  const ac = acOfResult(G, S, r);
  if (!ac || ac.none) return null;
  const vn = townVNode(G, id);
  const vnOk = r.net.vnodes.includes(vn) ? vn : id;
  const kv = Math.max(0, ...r.net.edges.filter((e) => e.a === id || e.b === id).map((e) => lineKv(e)));
  if (!(kv > 0)) return null;
  return { collapse: ac.collapse, why: ac.why, v: ac.V.get(vnOk), kv, it: ac.it };
}
// 線の電圧と無効電力：{ ac（acFlow の結果）, l（その線の結果）, va, vb, ta, tb, kv } | null
export function acLineView(G, lc, id) {
  const l = G.lines.find((x) => x.id === id);
  if (!l || LINES[l.kind].dc) return null;
  const S = viewOf(G, lc);
  const r = S.sol.results.find((x) => !x.net.dc && x.net.edges.includes(l));
  if (!r) return null;
  const ac = acOfResult(G, S, r);
  if (!ac || ac.none) return null;
  const a = lineVEnd(G, l, 'a'), b = lineVEnd(G, l, 'b');
  return { ac, collapse: ac.collapse, f: ac.lines.get(id), va: ac.V.get(a), vb: ac.V.get(b), ta: ac.th.get(a), tb: ac.th.get(b), kv: lineKv(l) };
}
// テスト用：網を作って、今の時刻の注入で解く（dry）
export function acNetsNow(G, lc, t = G.t) {
  const sol = solve(G, lc, t, { dry: true, noNoise: true });
  return sol.results.filter((r) => !r.net.dc && r.inj).map((r) => ({ r, ac: acFlow(G, r.net, t, r.inj, r.genInj, { waste: r.plantWaste }) }));
}
