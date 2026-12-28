// 1.40.0 交流潮流：網ごとに各節点の電圧の大きさ・位相と、線の有効・無効電力を高速分離法（XB 形）で解く
// 1.41.0 G.acRules が true の系統（1.41.2 から本番も）では、タップ・電力用コンデンサ・分路リアクトル・同期調相機・水力の調相運転・発電所送り出し電圧・進相限界を反映する
// 仕様：Code依頼_1.40.0_交流潮流（電圧と無効電力の計算）.md、Code依頼_1.41.0_電圧の決まりと調相設備（デモでお試し）.md
// 基準 100 MVA・各線の kV（runKv があればそれ）を基準電圧。変電所はインピーダンスのない理想変圧器（タップは低い kV の線の端に掛ける）
import { cabKm, CABLE_C, HYDRO_COND_Q_K, LINE_C, LINES, wireR, lineKv, optOn, SYNC_COND_LEAD_K } from './griddata.js';
import { hydroCondPlants, lineCircuits, lineVEnd, lineXohm, nodeIdOf, plantVNode, solve, subVarActive, townVNode } from './gridnet.js';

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
  const cab = Math.min(e.km || 0, cabKm(e));
  const re = cab > 0 && (t === Infinity ? !!e.opts?.reactor : optOn(e, 'reactor', t)); // 分路リアクトル：ケーブルの部分の b を半分（cableCapFactor の「L を半分」と同じ考え）
  const cUf = LINE_C * Math.max(0, (e.km || 0) - cab) + (CABLE_C[kv] || 0) * cab * (re ? 0.5 : 1);
  return {
    r: ((e.wire ? LINES[e.kind].r * wireR(e.wire) : LINES[e.kind].r) * (e.km || 0)) / m / zb,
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
const pvCache = new Map();
export function acClearCache() {
  Y_CACHE.clear();
  pvCache.clear();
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

// 1.44.0 崩壊の判定を解き方に左右されないようにする（続けて解く方法＝連続法）
// 高速分離法が崩壊と言ったときだけ、注入（発電・負荷）と対地分（線の充電容量・コンデンサ・リアクトル）を 0 倍から 1 倍まで
// 少しずつ増やし、各段でニュートン法で解き直す。1 倍まで届き、電圧が 0.5〜2 pu の中なら崩壊ではない（その答えを使う）。
export const AC_CPF = true; // false にすると今までの判定に戻る
// 高い側（過電圧）は「解けるか」ではなく、解けた電圧の値で決める（ゲームの値）。
// net：網のいちばん高い節点がこれを超えたら網全体を「異常な過電圧」。back：前の 1 時間が過電圧ならこれ以下になるまで戻らない
export const AC_HIGH_RULE = { net: 1.2, back: 1.17 };
const CPF_TOL = 1e-8;
function cpfLuFactor(A) {
  const n = A.length;
  const pivIdx = new Int32Array(n), nz = new Int32Array(n);
  for (let k = 0; k < n; k++) {
    let p = k, mx = Math.abs(A[k][k]);
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > mx) (mx = Math.abs(A[i][k])), (p = i);
    if (!(mx > 1e-14)) return null;
    pivIdx[k] = p;
    if (p !== k) { const tmp = A[k]; A[k] = A[p]; A[p] = tmp; }
    const ak = A[k], piv = ak[k];
    let m = 0;
    for (let j = k + 1; j < n; j++) if (ak[j] !== 0) nz[m++] = j;
    for (let i = k + 1; i < n; i++) {
      const ai = A[i], f = ai[k] / piv;
      if (!f) continue;
      ai[k] = f;
      for (let t = 0; t < m; t++) { const j = nz[t]; ai[j] -= f * ak[j]; }
    }
  }
  return { A, pivIdx, n };
}
function cpfLuSolve(F, b) {
  const { A, pivIdx, n } = F;
  const x = Float64Array.from(b);
  for (let k = 0; k < n; k++) {
    const p = pivIdx[k];
    if (p !== k) { const tmp = x[k]; x[k] = x[p]; x[p] = tmp; }
    const xk = x[k];
    if (!xk) continue;
    for (let i = k + 1; i < n; i++) { const f = A[i][k]; if (f) x[i] -= f * xk; }
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = x[i]; const ai = A[i];
    for (let j = i + 1; j < n; j++) if (ai[j]) s -= ai[j] * x[j];
    x[i] = s / ai[i];
  }
  return x;
}
function cpfCalc(Y, V, th, P, Q) {
  const { N, nbIdx, nbG, nbB } = Y;
  for (let i = 0; i < N; i++) {
    const ks = nbIdx[i], gs = nbG[i], bs = nbB[i];
    let p = 0, q = 0;
    for (let j = 0; j < ks.length; j++) {
      const k = ks[j], d = th[i] - th[k], c = Math.cos(d), s = Math.sin(d), vv = V[i] * V[k];
      p += vv * (gs[j] * c + bs[j] * s); q += vv * (gs[j] * s - bs[j] * c);
    }
    P[i] = p; Q[i] = q;
  }
}
// isPV が 1 の節点は電圧を固定。Psp・Qsp に合わせてニュートン法で解く
function cpfNewton(Y, slack, isPV, Psp, Qsp, V, th, maxIt = 30, tol = CPF_TOL) {
  const { N, nbIdx, nbG, nbB } = Y;
  const P = new Float64Array(N), Q = new Float64Array(N);
  const aI = [], vI = [], pos = new Int32Array(N).fill(-1), vpos = new Int32Array(N).fill(-1);
  for (let i = 0; i < N; i++) if (i !== slack) { pos[i] = aI.length; aI.push(i); }
  for (let i = 0; i < N; i++) if (i !== slack && !isPV[i]) { vpos[i] = aI.length + vI.length; vI.push(i); }
  const n = aI.length + vI.length;
  let prevMis = Infinity, luF = null;
  for (let it = 0; it < maxIt; it++) {
    cpfCalc(Y, V, th, P, Q);
    const f = new Float64Array(n); let mis = 0;
    for (const i of aI) { const d = Psp[i] - P[i]; f[pos[i]] = d; if (Math.abs(d) > mis) mis = Math.abs(d); }
    for (const i of vI) { const d = Qsp[i] - Q[i]; f[vpos[i]] = d; if (Math.abs(d) > mis) mis = Math.abs(d); }
    if (!Number.isFinite(mis)) return { ok: false, it, P, Q };
    if (mis <= tol) return { ok: true, it, P, Q, mis };
    if (it >= 4 && mis > prevMis * 2 && mis > 1e-2) return { ok: false, it, P, Q };
    if (!luF || mis > prevMis * 0.45) {
      const J = Array.from({ length: n }, () => new Float64Array(n));
      for (let i = 0; i < N; i++) {
        if (i === slack) continue;
        const ks = nbIdx[i], gs = nbG[i], bs = nbB[i], Gii = gs[0], Bii = bs[0];
        const rp = pos[i], rq = vpos[i];
        for (let j = 0; j < ks.length; j++) {
          const k = ks[j];
          if (k === i) {
            J[rp][pos[i]] = -Q[i] - Bii * V[i] * V[i];
            if (vpos[i] >= 0) J[rp][vpos[i]] = P[i] / V[i] + Gii * V[i];
            if (rq >= 0) {
              J[rq][pos[i]] = P[i] - Gii * V[i] * V[i];
              J[rq][vpos[i]] = Q[i] / V[i] - Bii * V[i];
            }
            continue;
          }
          const d = th[i] - th[k], c = Math.cos(d), s = Math.sin(d), g = gs[j], b = bs[j];
          if (pos[k] >= 0) J[rp][pos[k]] = V[i] * V[k] * (g * s - b * c);
          if (vpos[k] >= 0) J[rp][vpos[k]] = V[i] * (g * c + b * s);
          if (rq >= 0) {
            if (pos[k] >= 0) J[rq][pos[k]] = -V[i] * V[k] * (g * c + b * s);
            if (vpos[k] >= 0) J[rq][vpos[k]] = V[i] * (g * s - b * c);
          }
        }
      }
      luF = cpfLuFactor(J);
      if (!luF) return { ok: false, it, P, Q, singular: true };
    }
    prevMis = mis;
    const dx = cpfLuSolve(luF, f);
    for (const i of aI) th[i] += dx[pos[i]];
    for (const i of vI) V[i] += dx[vpos[i]];
    for (const i of vI) if (!(V[i] > 0.05 && V[i] < 5)) return { ok: false, it, P, Q };
  }
  return { ok: false, it: maxIt, P, Q };
}
// λ での解：PV↔PQ をまとめて切り替えながら
function cpfSolveAt(Y0, buses, slack, lam, st, o = null) {
  const Y = st.shY ? st.shY(lam) : Y0;
  const N = Y.N, Psp = new Float64Array(N), Qsp = new Float64Array(N);
  const maxIt = o?.maxIt ?? 30, tol = o?.tol ?? CPF_TOL;
  for (let outer = 0; outer < 20; outer++) {
    const isPV = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const b = buses[i];
      Psp[i] = lam * b.p; Qsp[i] = lam * b.q;
      if (i === slack) continue;
      if (b.gen) {
        if (st.cl[i]) Qsp[i] = (st.cl[i] > 0 ? b.gen.qmax : (b.gen.qmin ?? -b.gen.qmax)) - lam * b.gen.qLoad;
        else { isPV[i] = 1; st.V[i] = b.gen?.vSet ?? b.vSet ?? 1; }
      }
    }
    const V = Float64Array.from(st.V), th = Float64Array.from(st.th);
    const r = cpfNewton(Y, slack, isPV, Psp, Qsp, V, th, maxIt, tol);
    st.nIt += r.it;
    if (!r.ok) return false;
    let changed = false;
    for (let i = 0; i < N; i++) {
      const g = buses[i].gen; if (!g || i === slack) continue;
      const vs = g.vSet ?? 1, qmax = g.qmax, qmin = g.qmin ?? -g.qmax, qg = r.Q[i] + lam * g.qLoad;
      if (!st.cl[i]) {
        if (qg > qmax + 1e-7) { st.cl[i] = 1; changed = true; } else if (qg < qmin - 1e-7) { st.cl[i] = -1; changed = true; }
      } else if (st.cl[i] > 0 ? V[i] > vs + 1e-7 : V[i] < vs - 1e-7) { st.cl[i] = 0; changed = true; }
    }
    st.V.set(V); st.th.set(th);
    if (!changed) { st.P = r.P; st.Q = r.Q; return true; }
  }
  return false;
}
// scaleShunt：対地分（線の充電容量・コンデンサなど、対角から直列分を引いた残り）も λ 倍する。
// λ=0 は「負荷も対地分もない網」で、電圧がほぼ設定値の答えから必ず始められる
function contSolve(Y, buses, slack, { minStep = 1e-4, scaleShunt = true } = {}) {
  const N = Y.N;
  const st = { V: new Float64Array(N).fill(1), th: new Float64Array(N), cl: new Int8Array(N), nIt: 0 };
  if (scaleShunt) {
    const gsh = new Float64Array(N), bsh = new Float64Array(N);
    for (let i = 0; i < N; i++) { let sg = 0, sb = 0; for (let j = 1; j < Y.nbIdx[i].length; j++) (sg += Y.nbG[i][j]), (sb += Y.nbB[i][j]); gsh[i] = Y.nbG[i][0] + sg; bsh[i] = Y.nbB[i][0] + sb; }
    const Yl = { N, nbIdx: Y.nbIdx, nbG: Y.nbG.map((a) => Float64Array.from(a)), nbB: Y.nbB.map((a) => Float64Array.from(a)) };
    st.shY = (lam) => { for (let i = 0; i < N; i++) { Yl.nbG[i][0] = Y.nbG[i][0] - (1 - lam) * gsh[i]; Yl.nbB[i][0] = Y.nbB[i][0] - (1 - lam) * bsh[i]; } return Yl; };
  }
  for (let i = 0; i < N; i++) { const b = buses[i]; if (b.gen || i === slack) st.V[i] = b.gen?.vSet ?? b.vSet ?? 1; }
  if (!cpfSolveAt(Y, buses, slack, 0, st)) return { ok: false, lamMax: 0, nIt: st.nIt, why: 'noload' };
  let lam = 0, step = 0.25, prev = null;
  while (lam < 1) {
    const l1 = Math.min(1, lam + step);
    const save = { V: Float64Array.from(st.V), th: Float64Array.from(st.th), cl: Int8Array.from(st.cl) };
    if (prev) { const k = (l1 - lam) / (lam - prev.lam); for (let i = 0; i < N; i++) { st.V[i] += k * (st.V[i] - prev.V[i]); st.th[i] += k * (st.th[i] - prev.th[i]); } }
    if (cpfSolveAt(Y, buses, slack, l1, st)) { prev = { lam, V: save.V, th: save.th }; lam = l1; step = Math.min(0.25, step * 1.5); }
    else { st.V.set(save.V); st.th.set(save.th); st.cl.set(save.cl); step /= 2; if (step < minStep) break; }
  }
  let lo = Infinity, hi = -Infinity; for (const x of st.V) { if (x < lo) lo = x; if (x > hi) hi = x; }
  return { ok: lam >= 1, lamMax: lam, V: st.V, th: st.th, clamped: st.cl, Q: st.Q, nIt: st.nIt, vMin: lo, vMax: hi };
}
// 高速分離法で解き、崩壊と出たら連続法で決め直す（AC_CPF）
function fdSolveDecided(Y, buses, slack, warm = null) {
  const r = fdSolve(Y, buses, slack, warm);
  if (!r.collapse || !AC_CPF) return r;
  const c = contSolve(Y, buses, slack);
  // 負荷も分路の設備も 0 倍（λ=0）で解けない：線の充電電流だけで電圧が保てないので、高い側の崩壊とする（V は高速分離法の途中の値）
  if (!c.V) return { ...r, collapse: true, why: 'high', cpf: true, lamMax: 0 };
  const N = c.V.length;
  let lowIdx = 0, highIdx = 0;
  for (let i = 1; i < N; i++) { if (c.V[i] < c.V[lowIdx]) lowIdx = i; if (c.V[i] > c.V[highIdx]) highIdx = i; }
  if (c.ok && c.vMin > AC_V_LO && c.vMax < AC_V_HI) {
    const P = new Float64Array(N), Q = new Float64Array(N);
    cpfCalc(Y, c.V, c.th, P, Q);
    return { it: r.it, mis: 0, V: c.V, th: c.th, P, Q, qHit: r.qHit, collapse: false, why: null, lowIdx, highIdx, clamped: c.clamped, cpf: true, lamMax: 1 };
  }
  let nAbs = 0, nProd = 0;
  if (c.clamped) for (let i = 0; i < N; i++) (c.clamped[i] < 0 && nAbs++), (c.clamped[i] > 0 && nProd++);
  const high = c.ok ? c.vMax >= AC_V_HI && c.vMin > AC_V_LO : nAbs && !nProd ? true : nProd && !nAbs ? false : c.vMax > 1.1 && c.vMin >= 0.9;
  return { it: r.it, mis: r.mis, V: c.V, th: c.th, P: r.P, Q: r.Q, qHit: r.qHit, collapse: true, why: high ? 'high' : 'low', lowIdx, highIdx, clamped: c.clamped, cpf: true, lamMax: c.lamMax };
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
  const r = fdSolveDecided(Y, bs, s);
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
  const keyB1 = `${f0}|${(net.vnodes || []).join(',')}|${net.edges.map((e, k) => `${e.id}:${ends[k][0]}>${ends[k][1]}:${ns[k]}:${e.kind}:${e.runKv || 0}:${e.km}:${cabKm(e)}${e.clrMh ? `:${e.clrMh}` : ''}${e.srcMh ? `:s${e.srcMh}` : ''}`).join('|')}`; // 1.61.0 長さとケーブルの長さも（id が同じ別の網で使い回さない）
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
  const keyWire = net.edges.some((e) => e.wire) ? `|w:${net.edges.map((e) => e.wire || '').join(',')}` : ''; // 1.60.0
  const keyY = `${keyB1}${keyWire}|r:${net.edges.map((e) => (cabKm(e) > 0 && optOn(e, 'reactor', t) ? 1 : 0)).join('')}${keyTap}${keySh}`;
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
  const r = fdSolveDecided(Y, bs, s, wm ? wm.get(s) : null);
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
  const out = { ok: !r.collapse, collapse: r.collapse, why: r.why, none: false, it: r.it, mis: r.mis * AC_SB, qHit: r.qHit, V, th, lines: lineRes, qGen, slack: slackV, hz: f0, lowNode: Y.ids[r.lowIdx], highNode: Y.ids[r.highIdx] };
  if (!r.collapse) {
    // 高い側の決まり（AC_HIGH_RULE）：解けた答えの電圧の値で決める
    const rule = AC_HIGH_RULE, vMax = r.V[r.highIdx], hn = Y.ids[r.highIdx];
    const lim = o.wasOver && rule.back != null ? rule.back : rule.net;
    if (lim != null && vMax > lim) {
      out.over = { v: vMax, node: hn, net: true };
      Object.assign(out, { ok: false, collapse: true, why: 'high' });
    }
  }
  return out;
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
  const key = `${G.islandNo ?? ''}|${t}|${G.nextId}|${G.lines.length}|${G.plants.length}|${G.subs.length}|${G.loads.length}|${(G.priority || []).join(',')}|${G.lines.map((x) => `${x.kind}:${lineCircuits(x, t)}`).join(',')}`;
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
  return { collapse: ac.collapse, why: ac.why, v: ac.V.get(vnOk), kv, it: ac.it, ...(ac.over ? { over: ac.over } : {}) };
}
// 線の電圧と無効電力：{ ac（acFlow の結果）, f（その線の結果）, va, vb, ta, tb, kv } | null
export function acLineView(G, lc, id) {
  const l = G.lines.find((x) => x.id === id);
  if (!l || LINES[l.kind].dc) return null;
  if (G?.acRules && G.acLast && G.acLast.t === G.t - 1) {
    const e = G.acLast.lines?.[id];
    const netInf = e ? G.acLast.nets?.[e.netKey] || { collapse: e.collapse, why: e.why } : null;
    return e ? { ac: netInf, collapse: e.collapse, why: e.why, f: e.f, va: e.va, vb: e.vb, ta: e.ta, tb: e.tb, kv: e.kv, ...(netInf?.over ? { over: netInf.over } : {}) } : null;
  }
  const S = viewOf(G, lc);
  const r = S.sol.results.find((x) => !x.net.dc && x.net.edges.includes(l));
  if (!r) return null;
  const ac = acOfResult(G, S, r);
  if (!ac || ac.none) return null;
  const a = lineVEnd(G, l, 'a'), b = lineVEnd(G, l, 'b');
  return { ac, collapse: ac.collapse, why: ac.why, f: ac.lines.get(id), va: ac.V.get(a), vb: ac.V.get(b), ta: ac.th.get(a), tb: ac.th.get(b), kv: lineKv(l), ...(ac.over ? { over: ac.over } : {}) };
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

// ---- 1.44.0 P-V 曲線（受け端の町の負荷だけを今の力率のまま増やし、ノーズ P_cr まで連続法でたどる）----
function cpfSolveAtPv(Y, buses, slack, recvIdx, pBase, qBase, qLoadBase, tanPhi, pLoad, st, fast = false) {
  const bR = buses[recvIdx];
  const saveP = bR.p, saveQ = bR.q, saveQL = bR.gen ? bR.gen.qLoad : 0;
  bR.p = pBase - pLoad;
  bR.q = qBase - pLoad * tanPhi;
  if (bR.gen) bR.gen.qLoad = qLoadBase + pLoad * tanPhi;
  try {
    if (fast) {
      const r = fdSolve(Y, buses, slack, { V: st.V, th: st.th, clamped: st.cl });
      if (!r.collapse && r.V[recvIdx] > 0.1) {
        st.V.set(r.V); st.th.set(r.th); st.cl.set(r.clamped);
        return 'fd';
      }
    }
    return cpfSolveAt(Y, buses, slack, 1, st, { maxIt: 12, tol: 1e-5 }) ? 'nr' : false;
  } finally {
    bR.p = saveP; bR.q = saveQ;
    if (bR.gen) bR.gen.qLoad = saveQL;
  }
}
function tracePvCurve(Y, bs, slack, recvIdx, pNowPu, tanPhi, initV = null, initTh = null) {
  const N = Y.N;
  const bR = bs[recvIdx];
  const pBase = bR.p + pNowPu;
  const qBase = bR.q + pNowPu * tanPhi;
  const qLoadBase = bR.gen ? bR.gen.qLoad - pNowPu * tanPhi : 0;
  const makeSt = () => {
    const st = { V: new Float64Array(N).fill(1), th: new Float64Array(N), cl: new Int8Array(N), nIt: 0 };
    if (initV && initTh) { st.V.set(initV); st.th.set(initTh); }
    else for (let i = 0; i < N; i++) { const b = bs[i]; if (b.gen || i === slack) st.V[i] = b.gen?.vSet ?? b.vSet ?? 1; }
    return st;
  };
  let st = makeSt();
  let p = 0;
  let useFd = N > 6;
  if (!cpfSolveAtPv(Y, bs, slack, recvIdx, pBase, qBase, qLoadBase, tanPhi, 0, st, useFd)) {
    st = makeSt();
    if (!cpfSolveAtPv(Y, bs, slack, recvIdx, pBase, qBase, qLoadBase, tanPhi, pNowPu, st, useFd)) return null;
    p = pNowPu;
  }
  const mwOf = (x) => (x * AC_SB) / 1000;
  const pts = [{ p: mwOf(p), v: st.V[recvIdx] }];
  const qHits = [];
  const seenQ = new Set();
  for (let i = 0; i < N; i++) if (st.cl[i] > 0) seenQ.add(i);
  let dp = Math.max(0.1, pNowPu > 0.05 ? pNowPu * 0.4 : 0.25);
  let prev = null;
  let hitFail = false;
  for (let guard = 0; guard < 100; guard++) {
    const p1 = p + dp;
    if (p1 > 500) break;
    const save = { V: Float64Array.from(st.V), th: Float64Array.from(st.th), cl: Int8Array.from(st.cl) };
    if (prev && p - prev.p > 1e-9) {
      const k = (p1 - p) / (p - prev.p);
      for (let i = 0; i < N; i++) { st.V[i] += k * (st.V[i] - prev.V[i]); st.th[i] += k * (st.th[i] - prev.th[i]); }
    }
    const res = cpfSolveAtPv(Y, bs, slack, recvIdx, pBase, qBase, qLoadBase, tanPhi, p1, st, useFd);
    if (res === 'nr') useFd = false;
    const ok = !!res && st.V[recvIdx] > 0.1;
    if (ok) {
      prev = { p, V: save.V, th: save.th };
      p = p1;
      for (let i = 0; i < N; i++) {
        if (st.cl[i] > 0 && !seenQ.has(i)) {
          seenQ.add(i);
          qHits.push({ p: mwOf(p), v: st.V[recvIdx], bus: Y.ids[i], nodeId: nodeIdOf(Y.ids[i]) });
        }
      }
      if (pts.length < 59) pts.push({ p: mwOf(p), v: st.V[recvIdx] });
      else pts[58] = { p: mwOf(p), v: st.V[recvIdx] };
      if (!hitFail) dp = Math.min(dp * 1.6, Math.max(1.5, p * 0.4));
    } else {
      st.V.set(save.V); st.th.set(save.th); st.cl.set(save.cl);
      hitFail = true;
      useFd = false;
      dp /= 2;
      if (dp < Math.max(1e-3, p * 0.005)) break;
    }
  }
  const last = pts[pts.length - 1];
  const pCr = mwOf(p), vCr = st.V[recvIdx];
  if (!last || Math.abs(last.p - pCr) > 1e-4) {
    if (pts.length >= 60) pts[59] = { p: pCr, v: vCr };
    else pts.push({ p: pCr, v: vCr });
  }
  return { pts, pCr, vCr, qHits };
}
// テスト・検算用：汎用母線データから P-V 曲線を求める（recvId の負荷 P・Q を力率一定で増やす）
export function acPvSolveBuses(buses, lines, recvId, { slack = null } = {}) {
  const shunts = new Map();
  for (const b of buses) if (b.shunt) shunts.set(b.id, (shunts.get(b.id) || 0) + b.shunt / AC_SB);
  const Y = buildY(buses.map((b) => b.id), lines, shunts.size ? shunts : null);
  const bs = new Array(Y.N);
  for (const [v, i] of Y.ix) bs[i] = { p: 0, q: 0, vSet: 1, gen: null };
  let pNowPu = 0, qNowPu = 0;
  for (const b of buses) {
    const x = bs[Y.ix.get(b.id)];
    x.p -= b.p / AC_SB;
    x.q -= b.q / AC_SB;
    if (b.id === recvId) (pNowPu = b.p / AC_SB), (qNowPu = b.q / AC_SB);
    if (b.gen) {
      const qmax = (b.gen.qmax ?? Infinity) / AC_SB;
      const qmin = b.gen.qmin != null ? b.gen.qmin / AC_SB : -qmax;
      x.gen = { qmax, qmin, qLoad: b.q / AC_SB, vSet: b.gen.v ?? 1 };
      x.vSet = x.gen.vSet;
    }
  }
  const s = Y.ix.get(slack ?? buses[0].id);
  const ri = Y.ix.get(recvId);
  if (s == null || ri == null || s === ri) return { ok: false, reason: 'invalid' };
  const tanPhi = pNowPu > 1e-9 ? qNowPu / pNowPu : 0;
  const tr = tracePvCurve(Y, bs, s, ri, pNowPu, tanPhi);
  if (!tr) return { ok: false, reason: 'collapse' };
  return { ok: true, recvId, pNow: (pNowPu * AC_SB) / 1000, pCr: tr.pCr, vCr: tr.vCr, margin: tr.pCr - (pNowPu * AC_SB) / 1000, pts: tr.pts, qHits: tr.qHits };
}
// 1.44.0 線の詳細の P-V 曲線（網全体を連続法で解く。6 時間ごとのキャッシュ。cut: true で 1 回線停止）
export function acPvCurve(G, lc, lineId, { cut = false } = {}) {
  const l = G.lines.find((x) => x.id === lineId);
  if (!l || LINES[l.kind].dc) return { ok: false, reason: 'invalid' };
  const t = G.t;
  const key = `${G.islandNo ?? ''}|${Math.floor(t / 6)}|${lineId}|${cut ? 1 : 0}|${G.acRules ? 1 : 0}|${G.nextId}|${G.lines.length}|${G.plants.length}|${G.subs.length}|${G.loads.length}|${G.lines.map((x) => `${x.kind}:${lineCircuits(x, t)}`).join(',')}|${(G.subs || []).map((s) => `${s.tap ?? 1}:${s.varDev?.cap?.mvar || 0}${(s.varDev?.cap?.auto ?? s.varDev?.cap?.mode) || ''}:${s.varDev?.re?.mvar || 0}${(s.varDev?.re?.auto ?? s.varDev?.re?.mode) || ''}:${s.varDev?.sync?.mvar || 0}`).join(',')}`;
  const cached = pvCache.get(key);
  if (cached) return cached;
  const saveCache = (res) => {
    if (pvCache.size >= 32) pvCache.delete(pvCache.keys().next().value);
    pvCache.set(key, res);
    return res;
  };
  const S = viewOf(G, lc);
  const r = S.sol.results.find((x) => !x.net.dc && x.net.edges.includes(l));
  if (!r || !r.inj) return saveCache({ ok: false, reason: 'noNet' });
  const ac0 = acOfResult(G, S, r);
  if (!ac0 || ac0.none || ac0.collapse) return saveCache({ ok: false, reason: 'collapse' });
  const fl0 = ac0.lines.get(lineId);
  const aSend = fl0 ? fl0.pa >= 0 : true;
  const sendId = aSend ? l.a : l.b;
  const recvId = aSend ? l.b : l.a;
  const recvV = lineVEnd(G, l, aSend ? 'b' : 'a');
  if (recvV === ac0.slack) return saveCache({ ok: false, reason: 'slack', recvId, sendId });
  const net = r.net;
  const nCur = lineCircuits(l, t);
  const edges = [];
  const ns = [];
  for (const e of net.edges) {
    if (e.id === lineId && cut) {
      if (nCur <= 1) continue;
      edges.push(e); ns.push(nCur - 1);
    } else {
      edges.push(e); ns.push(lineCircuits(e, t));
    }
  }
  const ends = edges.map((e) => [lineVEnd(G, e, 'a'), lineVEnd(G, e, 'b')]);
  if (cut && nCur <= 1) {
    // 線を外すと受け端が基準発電機から切れるか確認
    const adj = new Map();
    for (const [va, vb] of ends) {
      (adj.get(va) || adj.set(va, []).get(va)).push(vb);
      (adj.get(vb) || adj.set(vb, []).get(vb)).push(va);
    }
    const seen = new Set([ac0.slack]);
    const q = [ac0.slack];
    while (q.length) {
      const cur = q.shift();
      for (const nxt of adj.get(cur) || []) if (!seen.has(nxt)) (seen.add(nxt), q.push(nxt));
    }
    if (!seen.has(recvV)) return saveCache({ ok: false, reason: 'island', recvId, sendId });
  }
  const rules = !!G?.acRules;
  const f0 = net.plants.find((p) => p.hz)?.hz || G.hz || 50;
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
    for (const [town, a] of tapAgg) if (a.w > 0) vTap.set(townVNode(G, town), a.sum / a.w);
    if (vTap.size) {
      edges.forEach((e, k) => {
        const kv = lineKv(e);
        for (const v of ends[k]) if (vTap.has(v)) maxKvAt.set(v, Math.max(maxKvAt.get(v) || 0, kv));
      });
    }
    sv = subVarActive(G, net, t);
    for (const c of sv.caps) { const vn = townVNode(G, c.town); shunts.set(vn, (shunts.get(vn) || 0) + (c.mvar * 1000) / AC_SB); }
    for (const re of sv.res) { const vn = townVNode(G, re.town); shunts.set(vn, (shunts.get(vn) || 0) - (re.mvar * 1000) / AC_SB); }
  }
  const tapOfEdge = (e, k) => {
    if (!rules || !vTap.size) return { ta: 1, tb: 1 };
    const kv = lineKv(e), [va, vb] = ends[k];
    return {
      ta: vTap.has(va) && kv < (maxKvAt.get(va) || 0) ? vTap.get(va) : 1,
      tb: vTap.has(vb) && kv < (maxKvAt.get(vb) || 0) ? vTap.get(vb) : 1,
    };
  };
  // 1 回線外した後に島になった孤立節点を除き、slack とつながる節点だけで Y を組む
  let activeVnodes = net.vnodes || [];
  let activeEdges = edges, activeEnds = ends, activeNs = ns;
  if (cut && nCur <= 1) {
    const adj = new Map();
    for (const [va, vb] of ends) {
      (adj.get(va) || adj.set(va, []).get(va)).push(vb);
      (adj.get(vb) || adj.set(vb, []).get(vb)).push(va);
    }
    const reach = new Set([ac0.slack]);
    const q = [ac0.slack];
    while (q.length) {
      const cur = q.shift();
      for (const nxt of adj.get(cur) || []) if (!reach.has(nxt)) (reach.add(nxt), q.push(nxt));
    }
    activeVnodes = activeVnodes.filter((v) => reach.has(v));
    activeEdges = []; activeEnds = []; activeNs = [];
    for (let k = 0; k < edges.length; k++) {
      if (reach.has(ends[k][0]) && reach.has(ends[k][1])) {
        activeEdges.push(edges[k]); activeEnds.push(ends[k]); activeNs.push(ns[k]);
      }
    }
  }
  const lines = activeEdges.map((e, k) => ({ id: e.id, a: activeEnds[k][0], b: activeEnds[k][1], ...acLinePu(e, f0, activeNs[k], t), ...tapOfEdge(e, k) }));
  const Y = buildY(activeVnodes, lines, shunts.size ? shunts : null);
  const sIdx = Y.ix.get(ac0.slack), rIdx = Y.ix.get(recvV);
  if (sIdx == null || rIdx == null) return saveCache({ ok: false, reason: 'island', recvId, sendId });
  const bs = new Array(Y.N);
  for (let i = 0; i < Y.N; i++) bs[i] = { p: 0, q: 0, vSet: 1, gen: null };
  for (const [v, x] of r.inj || []) {
    const i = Y.ix.get(v);
    if (i == null) continue;
    bs[i].p -= (x.p || 0) / AC_SB;
    bs[i].q -= (x.q || 0) / AC_SB;
  }
  const live = (r.genInj || []).filter((g) => g.on !== false);
  const plantById = rules ? new Map((net.plants || []).map((p) => [p.id, p])) : null;
  const genAt = new Map(), pvLim = new Map(), liveIds = new Set();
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
    const pumpingIds = new Set([...(r.pump || [])].filter(([, v]) => v > 1e-6).map(([k]) => k));
    for (const p of hydroCondPlants(G, net, t, liveIds, pumpingIds)) {
      const i = Y.ix.get(plantVNode(G, p));
      if (i == null) continue;
      const lim = pvLim.get(i) || { qmax: 0, qmin: 0, vSet: p.vSet ?? 1, vKw: -1 };
      const qk = (p.kw * HYDRO_COND_Q_K) / AC_SB;
      lim.qmax += qk; lim.qmin -= qk;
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
    const qGenInj = gs.reduce((a, g) => a + (g.q || 0), 0);
    const qLoad = -bs[i].q - qGenInj / AC_SB;
    bs[i].gen = { qmax: lim.qmax, qmin: lim.qmin, qLoad, vSet: lim.vSet };
    bs[i].vSet = lim.vSet;
    bs[i].q = -qLoad;
  }
  const dem = S.sol.dem?.get(recvId);
  const sr = r.served?.get(recvId) ?? 1;
  let pLoadKw = (dem?.a || 0) * sr, qLoadKvar = (dem?.q || 0) * sr;
  if (!(pLoadKw > 1e-6)) {
    const ri0 = r.inj.get(recvV);
    if (ri0 && ri0.p > 1e-6) (pLoadKw = ri0.p), (qLoadKvar = Math.max(0, ri0.q || 0));
  }
  const pNowPu = pLoadKw / AC_SB;
  const tanPhi = pLoadKw > 1e-6 ? qLoadKvar / pLoadKw : 0;
  const initV = new Float64Array(Y.N), initTh = new Float64Array(Y.N);
  for (let i = 0; i < Y.N; i++) {
    initV[i] = ac0.V.get(Y.ids[i]) ?? 1;
    initTh[i] = ac0.th.get(Y.ids[i]) ?? 0;
  }
  const tr = tracePvCurve(Y, bs, sIdx, rIdx, pNowPu, tanPhi, initV, initTh);
  if (!tr) return saveCache({ ok: false, reason: 'collapse', recvId, sendId });
  const pNow = pLoadKw / 1000;
  return saveCache({
    ok: true, recvId, sendId, pNow, vNow: ac0.V.get(recvV),
    pCr: tr.pCr, vCr: tr.vCr, margin: tr.pCr - pNow,
    pts: tr.pts, qHits: tr.qHits, cut: !!cut,
  });
}
// テスト用：網を作って、今の時刻の注入で解く（dry）
export function acNetsNow(G, lc, t = G.t) {
  const sol = solve(G, lc, t, { dry: true, noNoise: true });
  return sol.results.filter((r) => !r.net.dc && r.inj).map((r) => ({ r, ac: acFlow(G, r.net, t, r.inj, r.genInj, { waste: r.plantWaste }) }));
}
