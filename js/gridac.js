// 1.40.0 交流潮流：網ごとに各節点の電圧の大きさ・位相と、線の有効・無効電力を高速分離法（XB 形）で解く
// 1.41.0 G.acRules が true の系統（1.41.2 から本番も）では、タップ・電力用コンデンサ・分路リアクトル・同期調相機・水力の調相運転・発電所送り出し電圧・進相限界を反映する
// 仕様：Code依頼_1.40.0_交流潮流（電圧と無効電力の計算）.md、Code依頼_1.41.0_電圧の決まりと調相設備（デモでお試し）.md
// 基準 100 MVA・各線の kV（runKv があればそれ）を基準電圧。変電所はインピーダンスのない理想変圧器（タップは低い kV の線の端に掛ける）
import { CABLE_C, HYDRO_COND_Q_K, LINE_C, LINES, lineKv, optOn, SYNC_COND_LEAD_K } from './griddata.js';
import { hydroCondPlants, lineCircuits, lineVEnd, lineXohm, plantVNode, solve, subVarActive, townVNode } from './gridnet.js';

export const AC_SB = 100e3; // 基準容量 100 MVA（kW で）
export const AC_TOL = 1e-6; // 収束：ミスマッチ ≤ 1e-6 pu（0.1 kW）
export const AC_MAX_IT = 50;
export const AC_V_LO = 0.5; // 途中でこの範囲を外れたら「電圧が保てない（電圧崩壊）」
export const AC_V_HI = 2;
export const AC_QMAX_K = 0.62; // 発電機の無効電力の上限＝定格 × 0.62（力率 0.85。ゲームの値）
export const AC_QMIN_K = 0.3; // 1.41.0 発電機の進相側の限界＝−定格 × 0.3（ゲームの値）
const PV_MAX_FLIPS = 4; // PV ↔ PQ 切り替えの往復上限（チャタリング防止）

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

// 1.41.2 受電端円線図（送配電工学1 U06）：π 形の線（r・x・bsh は pu）から A = 1 + ZY/2、B = Z。
// 受電端の電力 Pr + jQr（受電端へ届く向き。Q は遅れが正）は、Vs・Vr を決めると 中心 −(A*/B*)·Vr²・半径 Vs·Vr/|B| の円の上
export function lineAbcd({ r, x, bsh }) {
  // A = 1 + (r + jx)(j·bsh)/2 = 1 − x·bsh/2 + j·r·bsh/2
  return { A: [1 - (x * bsh) / 2, (r * bsh) / 2], B: [r, x] };
}
export function recvCircle(pi, vs, vr) {
  const { A, B } = lineAbcd(pi);
  // A*/B* = conj(A)·B / |B|²
  const b2 = B[0] * B[0] + B[1] * B[1];
  const re = (A[0] * B[0] + A[1] * B[1]) / b2, im = (A[0] * B[1] - A[1] * B[0]) / b2;
  return { cx: -re * vr * vr, cy: -im * vr * vr, R: (vs * vr) / Math.sqrt(b2) };
}
// 円の上で有効電力 P のときの Q（上側の交点。届かないときは null）
export function recvCircleQ(c, p) {
  const d = c.R * c.R - (p - c.cx) * (p - c.cx);
  return d < 0 ? null : c.cy + Math.sqrt(d);
}

// LU 分解（並べ替えなし。B′・B″ は対角が強いので足りる）。1.41.1 分解したあと 0 でない所だけを覚えて、解くときは疎に（木の網はほとんど 0）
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
  const lIdx = [], lVal = [], uIdx = [], uVal = [], d = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const Ai = A[i], li = [], lv = [], ui = [], uv = [];
    for (let j = 0; j < i; j++) if (Ai[j]) (li.push(j), lv.push(Ai[j]));
    for (let j = i + 1; j < m; j++) if (Ai[j]) (ui.push(j), uv.push(Ai[j]));
    lIdx.push(Int32Array.from(li)), lVal.push(Float64Array.from(lv)), uIdx.push(Int32Array.from(ui)), uVal.push(Float64Array.from(uv));
    d[i] = Ai[i];
  }
  return { m, lIdx, lVal, uIdx, uVal, d };
}
function luSolve(F, y) {
  const { m, lIdx, lVal, uIdx, uVal, d } = F;
  for (let i = 0; i < m; i++) { const ix = lIdx[i], vl = lVal[i]; let s = y[i]; for (let j = 0; j < ix.length; j++) s -= vl[j] * y[ix[j]]; y[i] = s; }
  for (let i = m - 1; i >= 0; i--) { const ix = uIdx[i], vl = uVal[i]; let s = y[i]; for (let j = 0; j < ix.length; j++) s -= vl[j] * y[ix[j]]; y[i] = s / d[i]; }
  return y;
}

// 網の形 → アドミタンス行列（疎な隣の一覧）。網の形・周波数・分路リアクトル・タップ・調相設備で決まる（16 件まで覚える）
// 1.41.1 B′・B″ の分解は Y に付けて覚える（長い鍵の文字列を毎回くらべない）。B″ は PV の組み合わせごとに 64 件まで
const Y_CACHE = new Map();
const remember = (C, k, v, max = 16) => {
  if (C.size >= max) C.delete(C.keys().next().value);
  C.set(k, v);
  return v;
};
const B2_MAX = 64;
// 1.41.1 決まりの系統：前の 1 時間の解。1.41.2 系統（G）ごと・網の形の鍵（keyY）と slack ごとに覚える
// （Y の覚え直しや別の系統の解に左右されない＝同じ状態から同じ結果。保存はしない）
const WARM = new WeakMap();
const WARM_MAX = 32;
export const acCacheStat = () => ({ y: Y_CACHE.size, b1: [...Y_CACHE.values()].reduce((a, Y) => a + Y.b1.size, 0), b2: [...Y_CACHE.values()].reduce((a, Y) => a + Y.b2.size, 0) });
export function acClearCache() {
  Y_CACHE.clear();
}

// 線の一覧（{ id, a, b, r, x, bsh, ta?, tb? }。a・b は節点の名前）から Y を作る。vs：節点の名前の一覧（先に並べる順）
// nodeShunts：節点名 → 対地アドミタンス b（pu。コンデンサが正・リアクトルが負）
function buildY(vs, lines, nodeShunts = null) {
  const ix = new Map();
  for (const v of vs) if (!ix.has(v)) ix.set(v, ix.size);
  for (const l of lines) for (const v of [l.a, l.b]) if (!ix.has(v)) ix.set(v, ix.size);
  const N = ix.size;
  const ids = new Array(N);
  for (const [v, i] of ix) ids[i] = v;
  const Gd = new Float64Array(N), Bd = new Float64Array(N), Bpd = new Float64Array(N);
  const off = Array.from({ length: N }, () => new Map()); // k → { g, b, bp }
  const L = [];
  for (const l of lines) {
    const i = ix.get(l.a), k = ix.get(l.b);
    if (i === k) continue;
    const ta = l.ta ?? 1, tb = l.tb ?? 1;
    const z2 = l.r * l.r + l.x * l.x, g = l.r / z2, bb = -l.x / z2, bp = 1 / l.x;
    Gd[i] += g * ta * ta; Gd[k] += g * tb * tb;
    Bd[i] += (bb + l.bsh / 2) * ta * ta; Bd[k] += (bb + l.bsh / 2) * tb * tb;
    Bpd[i] += bp; Bpd[k] += bp;
    for (const [u, w] of [[i, k], [k, i]]) {
      const o = off[u].get(w) || { g: 0, b: 0, bp: 0 };
      o.g -= g * ta * tb; o.b -= bb * ta * tb; o.bp -= bp;
      off[u].set(w, o);
    }
    L.push({ id: l.id, i, k, g, bb, bsh: l.bsh, ta, tb });
  }
  if (nodeShunts) {
    for (const [v, b] of nodeShunts) {
      const i = ix.get(v);
      if (i != null && b) Bd[i] += b;
    }
  }
  // 計算用：隣（自分を含む）の番号と G・B を平らな配列に
  const nbIdx = [], nbG = [], nbB = [];
  for (let i = 0; i < N; i++) {
    const ks = [i, ...off[i].keys()];
    nbIdx.push(Int32Array.from(ks));
    nbG.push(Float64Array.from(ks, (k) => (k === i ? Gd[i] : off[i].get(k).g)));
    nbB.push(Float64Array.from(ks, (k) => (k === i ? Bd[i] : off[i].get(k).b)));
  }
  return { ix, ids, N, Gd, Bd, Bpd, off, L, nbIdx, nbG, nbB, b1: new Map(), b2: new Map() };
}

// 高速分離法の本体。buses：[{ p, q（注入。発電が正・pu）, vSet?, gen: { qmax（pu）, qmin?（pu）, qLoad（pu）, vSet? } | null }]、slack：節点の番号
// Y：buildY の結果（B′・B″ の分解もここに覚える）
// warm：1.41.1 前の 1 時間の解（{ V, th, clamped }。同じ網の形・同じ slack のとき）。そこから解き始め、上限に当たっていた発電機は PQ から始める（決まりの系統だけ）
function fdSolve(Y, buses, slack, warm = null) {
  const { N, nbIdx, nbG, nbB } = Y;
  const th = new Float64Array(N), V = new Float64Array(N).fill(1);
  const Psp = new Float64Array(N), Qsp = new Float64Array(N), vSet = new Float64Array(N).fill(1);
  const isPV = new Uint8Array(N), qmax = new Float64Array(N), qmin = new Float64Array(N), qLoad = new Float64Array(N);
  const clamped = new Int8Array(N), flips = new Uint8Array(N);
  const w = warm && warm.V.length === N ? warm : null;
  for (let i = 0; i < N; i++) {
    const b = buses[i];
    Psp[i] = b.p;
    Qsp[i] = b.q;
    const vs = b.gen?.vSet ?? b.vSet ?? 1;
    vSet[i] = vs;
    if (w) (V[i] = w.V[i]), (th[i] = w.th[i]);
    if (i === slack) V[i] = vs;
    else if (b.gen) {
      isPV[i] = 1;
      V[i] = vs;
      qmax[i] = b.gen.qmax;
      qmin[i] = b.gen.qmin ?? -b.gen.qmax;
      qLoad[i] = b.gen.qLoad;
      if (w?.clamped[i]) {
        isPV[i] = 0;
        clamped[i] = w.clamped[i];
        Qsp[i] = (clamped[i] > 0 ? qmax[i] : qmin[i]) - qLoad[i];
        V[i] = w.V[i];
      }
    }
  }
  const nonSlack = [];
  for (let i = 0; i < N; i++) if (i !== slack) nonSlack.push(i);
  let B1 = Y.b1.get(slack);
  if (!B1) {
    const pos = new Map(nonSlack.map((i, j) => [i, j]));
    const A = nonSlack.map(() => new Float64Array(nonSlack.length));
    nonSlack.forEach((i, j) => {
      A[j][j] = Y.Bpd[i];
      for (const [k, o] of Y.off[i]) if (pos.has(k)) A[j][pos.get(k)] = o.bp;
    });
    B1 = remember(Y.b1, slack, luDense(A));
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
    // 1.41.0 PV ↔ PQ 切り替え：1 回に 1 台ずつ、設定電圧に戻ったら PV に戻す（チャタリング防止で往復上限）
    let switched = false;
    if (it >= 1) {
      let bestDrop = -1, bestDropDiff = 0, bestSign = 0;
      for (let i = 0; i < N; i++) {
        if (!isPV[i]) continue;
        const qg = Q[i] + qLoad[i];
        if (qg > qmax[i] + 1e-7 && qg - qmax[i] > bestDropDiff) (bestDrop = i), (bestDropDiff = qg - qmax[i]), (bestSign = 1);
        else if (qg < qmin[i] - 1e-7 && qmin[i] - qg > bestDropDiff) (bestDrop = i), (bestDropDiff = qmin[i] - qg), (bestSign = -1);
      }
      if (bestDrop >= 0) {
        isPV[bestDrop] = 0;
        clamped[bestDrop] = bestSign;
        Qsp[bestDrop] = (bestSign > 0 ? qmax[bestDrop] : qmin[bestDrop]) - qLoad[bestDrop];
        flips[bestDrop]++;
        qHit++;
        switched = true;
      } else {
        let bestBack = -1, bestBackDiff = 0;
        for (let i = 0; i < N; i++) {
          if (!clamped[i] || flips[i] >= PV_MAX_FLIPS) continue;
          const okBack = clamped[i] > 0 ? V[i] > vSet[i] + 1e-5 : V[i] < vSet[i] - 1e-5;
          if (okBack && Math.abs(V[i] - vSet[i]) > bestBackDiff) (bestBack = i), (bestBackDiff = Math.abs(V[i] - vSet[i]));
        }
        if (bestBack >= 0) {
          isPV[bestBack] = 1;
          clamped[bestBack] = 0;
          V[bestBack] = vSet[bestBack];
          flips[bestBack]++;
          switched = true;
          calc();
        }
      }
    }
    let k2 = '';
    for (const i of nonSlack) if (isPV[i]) k2 += `${i},`;
    if (k2 !== pvKey) {
      pvKey = k2;
      pq = nonSlack.filter((i) => !isPV[i]);
      const kb = `${slack}#${k2}`;
      B2 = Y.b2.get(kb);
      if (!B2) {
        const pos = new Map(pq.map((i, j) => [i, j]));
        const A = pq.map(() => new Float64Array(pq.length));
        pq.forEach((i, j) => {
          A[j][j] = -Y.Bd[i];
          for (const [k, o] of Y.off[i]) if (pos.has(k)) A[j][pos.get(k)] = -o.b;
        });
        B2 = remember(Y.b2, kb, luDense(A), B2_MAX);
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
    if (!switched && mis <= AC_TOL) break;
    if (!Number.isFinite(mis)) { collapse = true; why = 'it'; break; }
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
      // 1.41.0 対地の容量（コンデンサ・充電容量）が線の直列のサセプタンスを上回る節点がある（B″ の対角が正でない）ときは、
      // 高速分離法の 1 回目で電圧が負に飛んで「低い」に見えても、実際は上がりすぎ（異常な過電圧）。r の大きい配電線で起きる
      if (why === 'low' && pq.some((i) => !(-Y.Bd[i] > 0))) why = 'high';
      it++;
      break;
    }
  }
  if (!collapse && !(mis <= AC_TOL)) (collapse = true), (why = 'it'); // 最大反復で収束しないときも同じ扱い
  if (!collapse) calc();
  let lowIdx = 0, highIdx = 0;
  for (let i = 1; i < N; i++) {
    if (V[i] < V[lowIdx]) lowIdx = i;
    if (V[i] > V[highIdx]) highIdx = i;
  }
  return { it, mis, V, th, P, Q, qHit, collapse, why, lowIdx, highIdx, clamped };
}

// 線の両端の電力（pu）：pa・qa は a の側から線に入る向き、pb・qb は b の側へ出る向き（受け端に届く）
function branchPower(L, V, th) {
  const { i, k, g, bb, bsh, ta = 1, tb = 1 } = L;
  const vi = ta * V[i], vk = tb * V[k];
  const d = th[i] - th[k], c = Math.cos(d), s = Math.sin(d), vv = vi * vk;
  const pab = vi * vi * g - vv * (g * c + bb * s);
  const qab = -vi * vi * (bb + bsh / 2) - vv * (g * s - bb * c);
  const pba = vk * vk * g - vv * (g * c - bb * s);
  const qba = -vk * vk * (bb + bsh / 2) - vv * (-g * s - bb * c);
  return { pa: pab, qa: qab, pb: -pba, qb: -qba, loss: pab + pba, charge: (bsh / 2) * (vi * vi + vk * vk) };
}

// 汎用の入口（テスト・検算用）：buses：[{ id, p, q（消費が正。kW・kvar）, shunt?（kvar、正がコンデンサ）, gen: { v?（pu、既定 1.0）, qmax（kvar）, qmin?（kvar）} | null }]
// lines：[{ id, a, b, r, x, bsh（pu）, ta?, tb? }]。slack：節点の id（省略で buses[0]）
export function acSolveBuses(buses, lines, { slack = null } = {}) {
  const shunts = new Map();
  for (const b of buses) if (b.shunt) shunts.set(b.id, (shunts.get(b.id) || 0) + b.shunt / AC_SB);
  const Y = buildY(buses.map((b) => b.id), lines, shunts.size ? shunts : null);
  const bs = new Array(Y.N);
  for (const [v, i] of Y.ix) bs[i] = { p: 0, q: 0, vSet: 1, gen: null };
  for (const b of buses) {
    const x = bs[Y.ix.get(b.id)];
    x.p -= b.p / AC_SB;
    x.q -= b.q / AC_SB;
    if (b.gen) {
      const qmax = (b.gen.qmax ?? Infinity) / AC_SB;
      const qmin = b.gen.qmin != null ? b.gen.qmin / AC_SB : -qmax;
      x.gen = { qmax, qmin, qLoad: b.q / AC_SB, vSet: b.gen.v ?? 1 };
      x.vSet = x.gen.vSet;
    }
  }
  const s = Y.ix.get(slack ?? buses[0].id);
  const r = fdSolve(Y, bs, s);
  const V = new Map(), th = new Map();
  for (const [v, i] of Y.ix) (V.set(v, r.V[i]), th.set(v, r.th[i]));
  const lineRes = new Map();
  for (const L of Y.L) {
    const b = branchPower(L, r.V, r.th);
    lineRes.set(L.id, { pa: b.pa * AC_SB, qa: b.qa * AC_SB, pb: b.pb * AC_SB, qb: b.qb * AC_SB, loss: b.loss * AC_SB, charge: b.charge * AC_SB });
  }
  return { ok: !r.collapse, collapse: r.collapse, why: r.why, it: r.it, mis: r.mis * AC_SB, qHit: r.qHit, V, th, lines: lineRes, lowNode: Y.ids[r.lowIdx], highNode: Y.ids[r.highIdx] };
}

// ゲームの網を解く。inj：flowsFor と同じ形（vnode → { p, q }。消費が正・発電が負。kW・kvar）、gens：flowsFor の gens（{ id, v, kw, p, q, on }。q は inj に足した無効電力）
// o.waste：使わない（1.42.0 から runNet が最低出力の余りを引いた出力で inj・genInj を作る）、o.pumping：くみ上げ中の揚水 Set
// → { ok, collapse, why（'low' 電圧崩壊・'high' 上がりすぎ・'it' 収束しない）, it, V: Map<vnode, pu>, th: Map<vnode, rad>, lines: Map<id, { pa, qa, pb, qb, loss, charge }>, qGen: Map<plantId, kvar>, slack, lowNode, highNode }
export function acFlow(G, net, t, inj, gens = [], o = {}) {
  const none = { ok: false, collapse: false, none: true, it: 0, V: new Map(), th: new Map(), lines: new Map(), qGen: new Map(), slack: null, lowNode: null, highNode: null };
  if (!net || net.dc) return none;
  const rules = !!G?.acRules;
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
  // 網の形（dcModel と同じ鍵に、周波数・分路リアクトル・1.41.0 のタップと節点シャントを足す）
  const ends = net.edges.map((e) => [lineVEnd(G, e, 'a'), lineVEnd(G, e, 'b')]);
  const ns = net.edges.map((e) => lineCircuits(e, t));
  const keyB1 = `${f0}|${(net.vnodes || []).join(',')}|${net.edges.map((e, k) => `${e.id}:${ends[k][0]}>${ends[k][1]}:${ns[k]}:${e.runKv || 0}`).join('|')}`;
  // 1.41.0 変電所のタップ・調相設備
  const vTap = new Map();
  const maxKvAt = new Map();
  const shunts = new Map();
  let sv = null;
  if (rules) {
    const inNet = new Set(net.nodes || []);
    const tapAgg = new Map();
    for (const s of G.subs || []) {
      if (!inNet.has(s.town) || s.readyAt > t || s.downUntil > t) continue;
      const tap = s.tap ?? 1;
      if (tap !== 1) {
        const a = tapAgg.get(s.town) || { sum: 0, w: 0 };
        a.sum += tap * s.mva;
        a.w += s.mva;
        tapAgg.set(s.town, a);
      }
    }
    for (const [town, a] of tapAgg) if (a.w > 0) vTap.set(townVNode(G, town), a.sum / a.w);
    if (vTap.size) {
      net.edges.forEach((e, k) => {
        const kv = lineKv(e);
        for (const v of ends[k]) if (vTap.has(v)) maxKvAt.set(v, Math.max(maxKvAt.get(v) || 0, kv));
      });
    }
    sv = subVarActive(G, net, t);
    for (const c of sv.caps) {
      const vn = townVNode(G, c.town);
      shunts.set(vn, (shunts.get(vn) || 0) + (c.mvar * 1000) / AC_SB);
    }
    for (const r of sv.res) {
      const vn = townVNode(G, r.town);
      shunts.set(vn, (shunts.get(vn) || 0) - (r.mvar * 1000) / AC_SB);
    }
  }
  const tapOfEdge = (e, k) => {
    if (!rules || !vTap.size) return { ta: 1, tb: 1 };
    const kv = lineKv(e), [va, vb] = ends[k];
    const ta = vTap.has(va) && kv < (maxKvAt.get(va) || 0) ? vTap.get(va) : 1;
    const tb = vTap.has(vb) && kv < (maxKvAt.get(vb) || 0) ? vTap.get(vb) : 1;
    return { ta, tb };
  };
  const keyTap = rules && vTap.size ? `|tap:${net.edges.map((e, k) => { const tp = tapOfEdge(e, k); return tp.ta !== 1 || tp.tb !== 1 ? `${k}=${tp.ta},${tp.tb}` : ''; }).filter(Boolean).join(';')}` : '';
  const keySh = rules && shunts.size ? `|sh:${[...shunts].map(([k, v]) => `${k}=${v.toFixed(6)}`).join(';')}` : '';
  const keyY = `${keyB1}|r:${net.edges.map((e) => (e.cableKm > 0 && optOn(e, 'reactor', t) ? 1 : 0)).join('')}${keyTap}${keySh}`;
  let Y = Y_CACHE.get(keyY);
  if (!Y) {
    const lines = net.edges.map((e, k) => ({ id: e.id, a: ends[k][0], b: ends[k][1], ...acLinePu(e, f0, ns[k], t), ...tapOfEdge(e, k) }));
    Y = remember(Y_CACHE, keyY, buildY(net.vnodes || [], lines, shunts.size ? shunts : null));
  }
  if (!Y.ix.has(slackV)) return none;
  // 節点の注入（pu）。発電機の節点の無効電力は解き直すので、inj に足した分を引いて「負荷の分」を覚える
  const bs = new Array(Y.N);
  for (let i = 0; i < Y.N; i++) bs[i] = { p: 0, q: 0, vSet: 1, gen: null };
  for (const [v, x] of inj || []) {
    const i = Y.ix.get(v);
    if (i == null) continue;
    bs[i].p -= (x.p || 0) / AC_SB;
    bs[i].q -= (x.q || 0) / AC_SB;
  }
  const plantById = rules ? new Map((net.plants || []).map((p) => [p.id, p])) : null;
  const genAt = new Map();
  const pvLim = new Map(); // i → { qmax, qmin, vSet, vKw }（pu）
  const liveIds = new Set();
  for (const g of live) {
    liveIds.add(g.id);
    const i = Y.ix.get(g.v);
    if (i == null) continue;
    (genAt.get(i) || genAt.set(i, []).get(i)).push(g);
    const lim = pvLim.get(i) || { qmax: 0, qmin: 0, vSet: 1, vKw: -1 };
    lim.qmax += (g.kw * AC_QMAX_K) / AC_SB;
    lim.qmin -= (g.kw * (rules ? AC_QMIN_K : AC_QMAX_K)) / AC_SB;
    if (rules) {
      const vs = g.vSet ?? plantById.get(g.id)?.vSet ?? 1;
      if (g.kw > lim.vKw) (lim.vSet = vs), (lim.vKw = g.kw);
    }
    pvLim.set(i, lim);
  }
  if (rules) {
    for (const p of hydroCondPlants(G, net, t, liveIds, o.pumping)) {
      const i = Y.ix.get(plantVNode(G, p));
      if (i == null) continue;
      const lim = pvLim.get(i) || { qmax: 0, qmin: 0, vSet: p.vSet ?? 1, vKw: -1 };
      const qk = (p.kw * HYDRO_COND_Q_K) / AC_SB;
      lim.qmax += qk;
      lim.qmin -= qk;
      if (lim.vKw < 0 && p.kw > lim.vKw) (lim.vSet = p.vSet ?? 1), (lim.vKw = p.kw);
      pvLim.set(i, lim);
    }
    for (const sc of sv.syncs) {
      const i = Y.ix.get(townVNode(G, sc.town));
      if (i == null) continue;
      const lim = pvLim.get(i) || { qmax: 0, qmin: 0, vSet: 1, vKw: 0 };
      lim.qmax += (sc.mvar * 1000) / AC_SB;
      lim.qmin -= (sc.mvar * 1000 * SYNC_COND_LEAD_K) / AC_SB;
      pvLim.set(i, lim);
    }
  }
  for (const [i, lim] of pvLim) {
    const gs = genAt.get(i) || [];
    const qGenInj = gs.reduce((a, g) => a + (g.q || 0), 0); // inj に足した発電機の無効電力（消費が正の向き）
    const qLoad = -bs[i].q - qGenInj / AC_SB; // 負荷の無効電力（消費が正。pu）
    bs[i].gen = { qmax: lim.qmax, qmin: lim.qmin, qLoad, vSet: lim.vSet };
    bs[i].vSet = lim.vSet;
    bs[i].q = -qLoad; // PQ になったとき、ここに発電機・調相の上限／下限を足す
  }
  const s = Y.ix.get(slackV);
  // 1.41.1 毎刻み解く（o.warm）ときは、前の 1 時間の解から始める（反復と B″ の分解のやり直しを減らす）
  const wg = o.warm && G && typeof G === 'object' ? WARM.get(G) || (WARM.set(G, new Map()), WARM.get(G)) : null;
  const wm = wg ? wg.get(keyY) || remember(wg, keyY, new Map(), WARM_MAX) : null;
  const r = fdSolve(Y, bs, s, wm ? wm.get(s) : null);
  if (wm) {
    if (r.collapse) wm.delete(s);
    else wm.set(s, { V: r.V, th: r.th, clamped: r.clamped });
  }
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
  return { ok: !r.collapse, collapse: r.collapse, why: r.why, none: false, it: r.it, mis: r.mis * AC_SB, qHit: r.qHit, V, th, lines: lineRes, qGen, slack: slackV, hz: f0, lowNode: Y.ids[r.lowIdx], highNode: Y.ids[r.highIdx] };
}

// 1.41.1 網の無効電力の収支（測った事実。Mvar）：線の充電容量（1 pu で）・入っている分路リアクトル・電力用コンデンサ・同期調相機・発電機の無効電力の上限と下限
// gens：flowsFor の gens（運転中だけ数える）。電圧崩壊の報告に出す（「◯◯を外すと直る」は書かない）
export function acVarBalance(G, net, t, gens = [], o = {}) {
  const f0 = net.plants.find((p) => p.hz)?.hz || G.hz || 50;
  let charge = 0;
  for (const e of net.edges) charge += (acLinePu(e, f0, lineCircuits(e, t), t).bsh * AC_SB) / 1000;
  const sv = subVarActive(G, net, t);
  const live = (gens || []).filter((g) => g.on !== false);
  const liveIds = new Set(live.map((g) => g.id));
  let qmax = live.reduce((a, g) => a + (g.kw * AC_QMAX_K) / 1000, 0);
  let qmin = live.reduce((a, g) => a + (g.kw * (G?.acRules ? AC_QMIN_K : AC_QMAX_K)) / 1000, 0);
  const cond = G?.acRules ? hydroCondPlants(G, net, t, liveIds, o.pumping) : [];
  for (const p of cond) (qmax += (p.kw * HYDRO_COND_Q_K) / 1000), (qmin += (p.kw * HYDRO_COND_Q_K) / 1000);
  return {
    charge,
    re: sv.res.reduce((a, x) => a + x.mvar, 0),
    cap: sv.caps.reduce((a, x) => a + x.mvar, 0),
    sync: sv.syncs.reduce((a, x) => a + x.mvar, 0),
    syncLead: sv.syncs.reduce((a, x) => a + x.mvar * SYNC_COND_LEAD_K, 0),
    genQmax: qmax,
    genQmin: qmin,
    gens: live.length + cond.length,
  };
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
// 町の電圧：{ v（pu）, kv（いちばん高い電圧の線の kV）, collapse, why, pen? } | null（交流の網につながっていない・解けない網）
export function acTownView(G, lc, id) {
  if (G?.acRules && G.acLast && G.acLast.t === G.t - 1) return G.acLast.towns?.[id] || null;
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
// 線の電圧と無効電力：{ ac（acFlow の結果）, f（その線の結果）, va, vb, ta, tb, kv } | null
export function acLineView(G, lc, id) {
  const l = G.lines.find((x) => x.id === id);
  if (!l || LINES[l.kind].dc) return null;
  if (G?.acRules && G.acLast && G.acLast.t === G.t - 1) {
    const e = G.acLast.lines?.[id];
    return e ? { ac: G.acLast.nets?.[e.netKey] || { collapse: e.collapse, why: e.why }, collapse: e.collapse, why: e.why, f: e.f, va: e.va, vb: e.vb, ta: e.ta, tb: e.tb, kv: e.kv } : null;
  }
  const S = viewOf(G, lc);
  const r = S.sol.results.find((x) => !x.net.dc && x.net.edges.includes(l));
  if (!r) return null;
  const ac = acOfResult(G, S, r);
  if (!ac || ac.none) return null;
  const a = lineVEnd(G, l, 'a'), b = lineVEnd(G, l, 'b');
  return { ac, collapse: ac.collapse, f: ac.lines.get(id), va: ac.V.get(a), vb: ac.V.get(b), ta: ac.th.get(a), tb: ac.th.get(b), kv: lineKv(l) };
}
// 1.43.0 短絡容量（MVA）：Y 行列から PV・Slack 節点を除いた部分行列の逆行列の対角成分 Z_th を求め、S_sc = (1 / |Z_th|) × 100 MVA を返す
// 発電機や同期調相機が電圧を固定している町は Infinity、網にない／電源がないときは null
function solveComplexDiag(Ar, Ai, target) {
  const m = Ar.length;
  const br = new Float64Array(m), bi = new Float64Array(m);
  br[target] = 1;
  for (let k = 0; k < m; k++) {
    let piv = k, best = Ar[k][k] * Ar[k][k] + Ai[k][k] * Ai[k][k];
    for (let i = k + 1; i < m; i++) {
      const mag = Ar[i][k] * Ar[i][k] + Ai[i][k] * Ai[i][k];
      if (mag > best) (best = mag), (piv = i);
    }
    if (!(best > 1e-24)) return null;
    if (piv !== k) {
      [Ar[k], Ar[piv]] = [Ar[piv], Ar[k]];
      [Ai[k], Ai[piv]] = [Ai[piv], Ai[k]];
      const tr = br[k], ti = bi[k];
      br[k] = br[piv]; bi[k] = bi[piv];
      br[piv] = tr; bi[piv] = ti;
    }
    const pr = Ar[k][k], pi = Ai[k][k], pd = pr * pr + pi * pi;
    for (let i = k + 1; i < m; i++) {
      const ar = Ar[i][k], ai = Ai[i][k];
      if (!ar && !ai) continue;
      const fr = (ar * pr + ai * pi) / pd;
      const fi = (ai * pr - ar * pi) / pd;
      for (let j = k + 1; j < m; j++) {
        Ar[i][j] -= fr * Ar[k][j] - fi * Ai[k][j];
        Ai[i][j] -= fr * Ai[k][j] + fi * Ar[k][j];
      }
      br[i] -= fr * br[k] - fi * bi[k];
      bi[i] -= fr * bi[k] + fi * br[k];
    }
  }
  const xr = new Float64Array(m), xi = new Float64Array(m);
  for (let i = m - 1; i >= 0; i--) {
    let sr = br[i], si = bi[i];
    for (let j = i + 1; j < m; j++) {
      sr -= Ar[i][j] * xr[j] - Ai[i][j] * xi[j];
      si -= Ar[i][j] * xi[j] + Ai[i][j] * xr[j];
    }
    const pr = Ar[i][i], pi = Ai[i][i], pd = pr * pr + pi * pi;
    xr[i] = (sr * pr + si * pi) / pd;
    xi[i] = (si * pr - sr * pi) / pd;
  }
  return { r: xr[target], x: xi[target] };
}
export function shortCircuitMva(G, net, town, t = G.t, o = {}) {
  if (!net || net.dc || !net.edges?.length) return null;
  const vn = townVNode(G, town);
  const targetV = (net.vnodes || []).includes(vn) ? vn : town;
  const rules = !!G?.acRules;
  const f0 = net.plants.find((p) => p.hz)?.hz || G.hz || 50;
  const ends = net.edges.map((e) => [lineVEnd(G, e, 'a'), lineVEnd(G, e, 'b')]);
  const ns = net.edges.map((e) => lineCircuits(e, t));
  const vTap = new Map(), maxKvAt = new Map(), shunts = new Map();
  let sv = null;
  if (rules) {
    const inNet = new Set(net.nodes || []);
    const tapAgg = new Map();
    for (const s of G.subs || []) {
      if (!inNet.has(s.town) || s.readyAt > t || s.downUntil > t) continue;
      const tap = s.tap ?? 1;
      if (tap !== 1) {
        const a = tapAgg.get(s.town) || { sum: 0, w: 0 };
        a.sum += tap * s.mva; a.w += s.mva;
        tapAgg.set(s.town, a);
      }
    }
    for (const [tw, a] of tapAgg) if (a.w > 0) vTap.set(townVNode(G, tw), a.sum / a.w);
    if (vTap.size) {
      net.edges.forEach((e, k) => {
        const kv = lineKv(e);
        for (const v of ends[k]) if (vTap.has(v)) maxKvAt.set(v, Math.max(maxKvAt.get(v) || 0, kv));
      });
    }
    sv = subVarActive(G, net, t);
    for (const c of sv.caps) { const cv = townVNode(G, c.town); shunts.set(cv, (shunts.get(cv) || 0) + (c.mvar * 1000) / AC_SB); }
    for (const r of sv.res) { const rv = townVNode(G, r.town); shunts.set(rv, (shunts.get(rv) || 0) - (r.mvar * 1000) / AC_SB); }
  }
  const tapOfEdge = (e, k) => {
    if (!rules || !vTap.size) return { ta: 1, tb: 1 };
    const kv = lineKv(e), [va, vb] = ends[k];
    return {
      ta: vTap.has(va) && kv < (maxKvAt.get(va) || 0) ? vTap.get(va) : 1,
      tb: vTap.has(vb) && kv < (maxKvAt.get(vb) || 0) ? vTap.get(vb) : 1,
    };
  };
  const lines = net.edges.map((e, k) => ({ id: e.id, a: ends[k][0], b: ends[k][1], ...acLinePu(e, f0, ns[k], t), ...tapOfEdge(e, k) }));
  const Y = buildY(net.vnodes || [], lines, shunts.size ? shunts : null);
  const ti = Y.ix.get(targetV);
  if (ti == null) return null;
  const pvSet = new Set();
  const liveIds = new Set();
  if (o.gens) {
    for (const g of o.gens) if (g.on !== false) (liveIds.add(g.id), pvSet.add(Y.ix.get(g.v)));
  } else {
    const readyPs = (net.plants || []).filter((p) => p.readyAt <= t && !(p.downUntil > t) && !p.idle);
    const activePs = readyPs.filter((p) => p.on !== false);
    for (const p of activePs.length ? activePs : readyPs) (liveIds.add(p.id), pvSet.add(Y.ix.get(plantVNode(G, p))));
  }
  if (rules) {
    for (const p of hydroCondPlants(G, net, t, liveIds, o.pumping)) pvSet.add(Y.ix.get(plantVNode(G, p)));
    for (const sc of sv?.syncs || []) pvSet.add(Y.ix.get(townVNode(G, sc.town)));
  }
  pvSet.delete(undefined);
  if (!pvSet.size) return null;
  if (pvSet.has(ti)) return Infinity;
  const pq = [];
  for (let i = 0; i < Y.N; i++) if (!pvSet.has(i)) pq.push(i);
  const pos = new Map(pq.map((i, j) => [i, j]));
  const m = pq.length;
  const Ar = Array.from({ length: m }, () => new Float64Array(m));
  const Ai = Array.from({ length: m }, () => new Float64Array(m));
  pq.forEach((i, j) => {
    Ar[j][j] = Y.Gd[i];
    Ai[j][j] = Y.Bd[i];
    for (const [k, oe] of Y.off[i]) {
      const col = pos.get(k);
      if (col != null) (Ar[j][col] = oe.g), (Ai[j][col] = oe.b);
    }
  });
  const z = solveComplexDiag(Ar, Ai, pos.get(ti));
  if (!z) return null;
  const zAbs = Math.hypot(z.r, z.x);
  return zAbs > 1e-12 ? (AC_SB / 1000) / zAbs : Infinity;
}
// 画面用：町の短絡容量（MVA）と今の電圧
export function acTownScMva(G, lc, town) {
  const S = viewOf(G, lc);
  const r = S.sol.results.find((x) => !x.net.dc && x.net.nodes.includes(town) && x.net.edges.length);
  if (!r) return null;
  const mva = shortCircuitMva(G, r.net, town, G.t, { gens: r.genInj, pumping: r.pumping });
  if (mva == null) return null;
  const v = acTownView(G, lc, town)?.v ?? null;
  return { mva, pv: !Number.isFinite(mva), v };
}
// テスト用：網を作って、今の時刻の注入で解く（dry）
export function acNetsNow(G, lc, t = G.t) {
  const sol = solve(G, lc, t, { dry: true, noNoise: true });
  return sol.results.filter((r) => !r.net.dc && r.inj).map((r) => ({ r, ac: acFlow(G, r.net, t, r.inj, r.genInj, { waste: r.plantWaste }) }));
}
