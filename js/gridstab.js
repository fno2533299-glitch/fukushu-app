// 1.64.0 過渡安定度：66 kV 以上の線がショートしたとき、発電機が加速しすぎて同期を外れる（脱調する）か
// 発電機は「過渡リアクタンスの先の一定の電圧」、負荷は一定のアドミタンスとみなす。加速する側とそれ以外の 2 つの集まりにまとめて、等面積法で判定する
// 事故は、線の端の三相短絡（いちばん厳しい場合）。画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 出典：遮断までの時間（1965 年の 275 kV の主保護 0.1 秒・後備保護 1 秒近く。科博「電力系統と電力系統技術発展の系統化調査」2020、500 kV の計算の 0.08 秒。日立評論 1975 年 11 月）。
// 油遮断器の 0.2 秒とリアクタンスはゲームの値。内容決め 試作/安定度_内容決め.md
import { lineKv, lineLmh, nodeOf } from './griddata.js';
import { lineCircuits, lineVEnd, lineXohm, networks, plantVNode, subVarActive, townVNode } from './gridnet.js';
import { cbKey, cbLine, XG } from './gridcb.js';
import { INERTIA_H, plantH } from './gridinertia.js';

export const CB_SEC = { oil: 0.2, air: 0.1, gas: 0.08, gas63: 0.07 }; // 事故が起きてから切れるまで（保護リレー ＋ 遮断器）
export const BACKUP_SEC = 1; // 遮断器で切れず、後備保護で切れるまで
export const STAB_UNITS = ['transmission-1-U09', 'transmission-1-U10'];
const PF = 0.85, SB = 100, QK = 0.2; // QK：発電機の端の無効電力（有効電力の割合）
const DT = 0.005, T_MAX = 1.5;

// ---- 複素数の行列（実部・虚部を交互に並べた Float64Array） ----
function inverse(re, im, n) {
  // 対称・対角が大きいので、並べ替えなしの掃き出し（その場で逆行列にする）
  for (let k = 0; k < n; k++) {
    const pr = re[k][k], pi = im[k][k], d = pr * pr + pi * pi, qr = pr / d, qi = -pi / d;
    const Rk = re[k], Ik = im[k];
    Rk[k] = 1; Ik[k] = 0;
    for (let j = 0; j < n; j++) {
      const a = Rk[j], b = Ik[j];
      if (!a && !b) continue;
      Rk[j] = a * qr - b * qi; Ik[j] = a * qi + b * qr;
    }
    for (let i = 0; i < n; i++) {
      if (i === k) continue;
      const Ri = re[i], Ii = im[i], fr = Ri[k], fi = Ii[k];
      if (!fr && !fi) continue;
      Ri[k] = 0; Ii[k] = 0;
      for (let j = 0; j < n; j++) {
        const a = Rk[j], b = Ik[j];
        if (!a && !b) continue;
        Ri[j] -= fr * a - fi * b; Ii[j] -= fr * b + fi * a;
      }
    }
  }
}

// ---- 網のモデル：last（1 時間前の結果）の出力と需要で組み立てる。発電機は地点ごとにまとめる ----
export function stabModel(G, net, t, last = G.last) {
  if (!last?.plants) return null;
  const f0 = net.plants.find((p) => p.hz)?.hz || G.hz || 50, ix = new Map();
  const at = (v) => (ix.has(v) || ix.set(v, ix.size), ix.get(v));
  const es = net.edges.map((l) => {
    const n = lineCircuits(l, t);
    return { l, n, i: at(lineVEnd(G, l, 'a')), j: at(lineVEnd(G, l, 'b')), y: n > 0 ? (lineKv(l) ** 2 / SB) / Math.max(lineXohm(l, f0, n), 1e-9) : 0 };
  });
  // 機械：地点ごとに、容量 MVA・出力 MW・慣性 MW·s を足す
  const by = new Map(), out = new Map(); // out：発電機の出力 MW
  const add = (v, site, mva, mw, H, p) => {
    if (!ix.has(v) && net.edges.length) return;
    const m = by.get(v) || { v, site, i: at(v), mva: 0, mw: 0, h: 0, plants: [] };
    m.mva += mva; m.mw += mw; m.h += H; if (p) m.plants.push(p);
    by.set(v, m);
  };
  for (const p of net.plants) {
    const H = plantH(p), o = last.plants[p.id] || 0, pump = last.pumpBy?.[p.id] || 0;
    if (!H || !(o > 0.05 || pump > 0.05)) continue;
    out.set(p.id, (o - pump) / 1000);
    add(plantVNode(G, p), p.site, p.kw / 1000 / PF, (o - pump) / 1000, (H * p.kw) / 1000, p);
  }
  for (const s of subVarActive(G, net, t).syncs) add(townVNode(G, s.town), s.town, s.mvar, 0, INERTIA_H.sync * s.mvar, null);
  const ms = [...by.values()], n = ix.size;
  if (ms.length < 2 || n < 2) return null;
  const re = Array.from({ length: n }, () => new Float64Array(n)), im = Array.from({ length: n }, () => new Float64Array(n));
  for (const e of es) { if (e.i === e.j) continue; im[e.i][e.i] -= e.y; im[e.j][e.j] -= e.y; im[e.i][e.j] += e.y; im[e.j][e.i] += e.y; }
  for (const id of net.nodes) {
    const v = nodeOf(G, id)?.town ? townVNode(G, id) : null, d = v && last.towns?.[id]?.ac;
    if (d > 0 && ix.has(v)) re[ix.get(v)][ix.get(v)] += d / 1000 / SB;
  }
  for (const m of ms) {
    m.x = (XG * SB) / m.mva; m.b = 1 / m.x;
    im[m.i][m.i] -= m.b;
    // 端の電圧 1 pu、無効電力は有効電力の QK 倍とみなしたときの、過渡リアクタンスの先の電圧
    const p = m.mw / SB, q = Math.max((0.1 * m.mva) / SB, Math.abs(p) * QK);
    m.E = Math.hypot(1 + m.x * q, m.x * p);
    m.th = Math.atan2(m.x * p, 1 + m.x * q); // 端の電圧から見た角
    m.M = (2 * m.h) / SB / (2 * Math.PI * f0);
  }
  inverse(re, im, n);
  // 端の電圧の角：直流法（Z の虚部）ではなく、いまの流れから。線の流れ × x を木の順にたどる
  const ang = new Float64Array(n), seen = new Uint8Array(n);
  const adj = Array.from({ length: n }, () => []);
  for (const e of es) {
    const f = last.lines?.[e.l.id], to = f?.to, p = (f?.p || 0) / 1000 / SB, d = e.y > 0 ? Math.asin(Math.min(1, p / e.y)) : 0;
    const s = to === e.l.b ? d : -d; // a → b に流れるとき、a の角が大きい
    adj[e.i].push([e.j, -s]); adj[e.j].push([e.i, s]);
  }
  for (let r = 0; r < n; r++) {
    if (seen[r]) continue;
    const st = [r]; seen[r] = 1;
    while (st.length) { const u = st.pop(); for (const [w, s] of adj[u]) if (!seen[w]) (seen[w] = 1), (ang[w] = ang[u] + s), st.push(w); }
  }
  for (const m of ms) m.d0 = ang[m.i] + m.th;
  const S = { net, f0, ix, es, ms, re, im, n, out, flt: new Map() };
  S.pre = reduce(S);
  S.fit = balance(S);
  return S;
}
// 事故の前の釣り合い：発電機ごとの電気の出力が実際の値になる角 d0 を、ニュートン法で求める。
// 端の電圧を 1 pu とみなした分のずれ（負荷の合計と発電の合計の差）は、容量の割合で全部の発電機に配る
function balance(S) {
  const { ms, pre } = S, g = ms.length, cap = ms.reduce((a, m) => a + m.mva, 0);
  const el = () => {
    const P = new Float64Array(g), J = Array.from({ length: g }, () => new Float64Array(g + 1));
    for (let i = 0; i < g; i++) for (let j = 0; j < g; j++) {
      const EE = ms[i].E * ms[j].E, d = ms[i].d0 - ms[j].d0, c = Math.cos(d), s = Math.sin(d), G0 = pre.G[i][j] * EE, B0 = pre.B[i][j] * EE;
      P[i] += G0 * c + B0 * s;
      if (i !== j) { const k = -G0 * s + B0 * c; J[i][i] += k; J[i][j] -= k; }
    }
    return { P, J };
  };
  let err = Infinity;
  for (let it = 0; it < 12; it++) {
    const { P, J } = el();
    const gap = (P.reduce((a, x) => a + x, 0) - ms.reduce((a, m) => a + m.mw / SB, 0)) / cap;
    err = 0;
    ms.forEach((m, i) => { m.pm = m.mw / SB + gap * m.mva; err = Math.max(err, Math.abs(m.pm - P[i]) / (m.mva / SB)); });
    if (err < 1e-4) break;
    // 1 台目の角は止めておく
    const n = g - 1, A = Array.from({ length: n }, (_, r) => { const R = new Float64Array(n + 1); for (let c = 0; c < n; c++) R[c] = J[r + 1][c + 1]; R[n] = ms[r + 1].pm - P[r + 1]; return R; });
    for (let k = 0; k < n; k++) {
      if (Math.abs(A[k][k]) < 1e-9) return false;
      for (let r = 0; r < n; r++) { if (r === k) continue; const f = A[r][k] / A[k][k]; if (f) for (let c = k; c <= n; c++) A[r][c] -= f * A[k][c]; }
    }
    for (let r = 0; r < n; r++) ms[r + 1].d0 += Math.max(-0.5, Math.min(0.5, A[r][n] / A[r][r]));
  }
  for (const m of ms) if (m.pm == null) m.pm = m.mw / SB;
  return err < 0.01;
}
// 発電機の内側どうしのアドミタンス。fault：母線 k を接地、cut：線の y を dy だけ減らす（[{ i, j, dy }]）
function reduce(S, { fault = -1, cut = [], ms = S.ms } = {}) {
  const { re, im } = S, g = ms.length;
  const idx = ms.map((m) => m.i), Zr = idx.map((i) => Float64Array.from(idx, (j) => re[i][j])), Zi = idx.map((i) => Float64Array.from(idx, (j) => im[i][j]));
  const upd = (cr, ci, dr, di) => { // Z ← Z − c cᵀ ÷ d
    const q = dr * dr + di * di;
    for (let a = 0; a < g; a++) for (let b = 0; b < g; b++) {
      const xr = cr[a] * cr[b] - ci[a] * ci[b], xi = cr[a] * ci[b] + ci[a] * cr[b];
      Zr[a][b] -= (xr * dr + xi * di) / q; Zi[a][b] -= (xi * dr - xr * di) / q;
    }
  };
  if (fault >= 0) upd(idx.map((i) => re[i][fault]), idx.map((i) => im[i][fault]), re[fault][fault], im[fault][fault]);
  // 線を外す：Y' = Y − y (ei − ej)(ei − ej)ᵀ、y ＝ −j·dy。順に当てるので、列も一緒に直す
  if (cut.length) {
    // j が -1 のときは、母線 i と大地の間（発電機の分）を外す
    const df = (R, c) => R[c.i] - (c.j < 0 ? 0 : R[c.j]);
    const cols = cut.map((c) => ({ c, r: re.map((R) => df(R, c)), m: im.map((I) => df(I, c)) }));
    for (let k = 0; k < cols.length; k++) {
      const { c, r, m } = cols[k];
      // d ＝ 1/y' ＋ uᵀZu（y' ＝ −y ＝ j·dy → 1/y' ＝ −j/dy）
      const dr = df(r, c), di = df(m, c) - 1 / c.dy;
      if (dr * dr + di * di < 1e-18) return null;
      upd(idx.map((i) => r[i]), idx.map((i) => m[i]), dr, di);
      const q = dr * dr + di * di;
      for (let h = k + 1; h < cols.length; h++) {
        const o = cols[h], sr = df(r, o.c), si = df(m, o.c), fr = (sr * dr + si * di) / q, fi = (si * dr - sr * di) / q;
        for (let v = 0; v < r.length; v++) { const a = r[v], b = m[v]; o.r[v] -= a * fr - b * fi; o.m[v] -= a * fi + b * fr; }
      }
    }
  }
  // Y ＝ y − y Z y（y ＝ −j b）→ y Z y ＝ −b_a b_b Z。Y ＝ −j b δ ＋ b_a b_b Z
  const Gg = Zr, Bb = Zi;
  for (let a = 0; a < g; a++) for (let b = 0; b < g; b++) { const k = ms[a].b * ms[b].b; Gg[a][b] *= k; Bb[a][b] = Bb[a][b] * k - (a === b ? ms[a].b : 0); }
  return { G: Gg, B: Bb };
}
// 集まり S（番号の Set）とそれ以外の、角の差 δ に対する電気の出力の差：P ＝ C ＋ A sin δ ＋ D cos δ
function omib(ms, Y, set, ref) {
  let Ms = 0, Mo = 0;
  ms.forEach((m, i) => (set.has(i) ? (Ms += m.M) : (Mo += m.M)));
  const c = [0, 0, 0], ws = Mo / (Ms + Mo), wo = -Ms / (Ms + Mo), tie = { v: 0 };
  // 三角関数は 1 台に 1 回だけ（cos(a−b) ＝ cos a cos b ＋ sin a sin b）。台数の 2 乗の所を軽くする
  const n = ms.length, E = ms.map((m) => m.E), co = ref.map(Math.cos), sn = ref.map(Math.sin), inS = ms.map((_, i) => set.has(i));
  for (let i = 0; i < n; i++) {
    const Gi = Y.G[i], Bi = Y.B[i], si = inS[i], w = si ? ws : wo, s = si ? 1 : -1; // 角の差 ＝ s·δ ＋ d
    let c0 = 0, c1 = 0, c2 = 0;
    for (let j = 0; j < n; j++) {
      const EE = E[i] * E[j], g = Gi[j] * EE, b = Bi[j] * EE, cd = co[i] * co[j] + sn[i] * sn[j], sd = sn[i] * co[j] - co[i] * sn[j];
      if (si === inS[j]) c0 += g * cd + b * sd;
      else {
        c1 += (b * cd - g * sd) * s;
        c2 += g * cd + b * sd;
        if (si) tie.v += Math.abs(b);
      }
    }
    c[0] += w * c0; c[1] += w * c1; c[2] += w * c2;
  }
  return { C: c[0], A: c[1], D: c[2], R: Math.hypot(c[1], c[2]), ph: Math.atan2(c[2], c[1]), M: (Ms * Mo) / (Ms + Mo), Ms, Mo, tie: tie.v };
}
const pOf = (k, d) => k.C + k.A * Math.sin(d) + k.D * Math.cos(d);
const iOf = (k, d) => k.C * d - k.A * Math.cos(d) + k.D * Math.sin(d); // P の積分

// 1 つの集まりの判定。tc：切れるまでの秒、ma：切れたあとの発電機（電源制限で減らしたとき）
function judge(ms, Yp, Yf, Ya, set, tc, ma = ms, quick = false) {
  let Ms = 0, Mo = 0, cs = 0, co = 0;
  ms.forEach((m, i) => (set.has(i) ? ((Ms += m.M), (cs += m.M * m.d0)) : ((Mo += m.M), (co += m.M * m.d0))));
  cs /= Ms; co /= Mo;
  const ref = ms.map((m, i) => m.d0 - (set.has(i) ? cs : co)); // 集まりの中の角の差は変わらないとみなす
  const pre = omib(ms, Yp, set, ref), flt = omib(ms, Yf, set, ref), post = omib(ma, Ya, set, ref);
  const d0 = cs - co, inOf = (list, k) => list.reduce((a, m, i) => a + ((set.has(i) ? k.Mo : -k.Ms) / (k.Ms + k.Mo)) * m.pm, 0);
  const Pm0 = inOf(ms, pre), Pm = inOf(ma, post); // 機械の入力：事故の間・切れたあと
  const out = { set, mw: ms.reduce((a, m, i) => a + (set.has(i) ? m.mw : 0), 0), pre, flt, post, d0, Pm: Pm0, Pa: Pm, cct: 0, dc: d0, ok: false };
  if (post.tie < 1e-6) return { ...out, split: true, ok: true, cct: Infinity };
  // 事故のあとの曲線で、減速できる限界の角（右の交点）
  const v = (Pm - post.C) / post.R;
  if (v >= 1) return { ...out, none: true }; // 切れたあとの線では、いまの電気を送りきれない
  const du = Math.PI - Math.asin(Math.max(-1, v)) - post.ph;
  out.du = du; out.ds = Math.asin(Math.max(-1, v)) - post.ph;
  const dec = (d) => iOf(post, du) - iOf(post, d) - Pm * (du - d); // d から du までに取れる減速の面積
  let d = d0, w = 0, T = 0, cct = null, at = null, last = dec(d0);
  if (dec(d0) < 0) return { ...out, none: true };
  while (T < T_MAX) {
    const a1 = (Pm0 - pOf(flt, d)) / pre.M, d2 = d + w * DT + (a1 * DT * DT) / 2, a2 = (Pm0 - pOf(flt, d2)) / pre.M;
    const wn = w + ((a1 + a2) / 2) * DT;
    if (at == null && T + DT > tc - 1e-9) { const k = (tc - T) / DT; at = { d: d + (d2 - d) * k, w: w + (wn - w) * k }; }
    d = d2; w = wn; T += DT;
    const m = d >= du ? -1 : dec(d) - (post.M * w * w) / 2; // 余り：減速できる面積 − たまった加速
    if (cct == null && m < 0) cct = T - DT + (DT * last) / Math.max(last - m, 1e-12);
    last = m;
    if (at && (cct != null || quick)) break; // quick：切れるまでに限界を超えるかだけを見る（一覧）
  }
  Object.assign(out, { cct: cct ?? Infinity, ok: cct == null || cct >= tc - 1e-9, dc: Math.min(at?.d ?? d, du) });
  if (out.ok && at) {
    // 折り返す角：減速の面積が、たまった加速と等しくなる所
    const K = (post.M * at.w ** 2) / 2;
    let lo = at.d, hi = du;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (iOf(post, m) - iOf(post, at.d) - Pm * (m - at.d) < K) lo = m; else hi = m; }
    out.dm = hi;
  }
  return out;
}

export const clearSec = (l, t = Infinity) => CB_SEC[cbKey(l, t)] ?? CB_SEC.oil;
// 線 l の事故の判定。端はどちらか厳しい方。drop：切れたあとに止まる線と回線の数（省略すると、この線の 1 回線）。shed：切れるのと同時に切る発電機の id（電源制限）
export function lineStab(G, l, { t = G.t, tc = null, drop = null, model = undefined, net = null, shed = null, quick = false } = {}) {
  if (!cbLine(l)) return null;
  if (model === undefined && !net) net = networks(G, t, false).find((n) => n.edges.includes(l));
  const S = model === undefined ? net && stabModel(G, net, t) : model;
  const e0 = S?.es.find((e) => e.l === l);
  if (!e0 || !(e0.n > 0)) return null;
  const sec = tc ?? clearSec(l, t), ms = S.ms;
  const cut = (drop || [{ l, n: 1 }]).map(({ l: x, n }) => { const e = S.es.find((q) => q.l === x); return e && e.n > 0 && n > 0 && e.i !== e.j ? { i: e.i, j: e.j, dy: (e.y * Math.min(n, e.n)) / e.n * (1 - 1e-9) } : null; }).filter(Boolean); // 全回線を外すと行列が解けないことがあるので、ごく細い線を残す
  let ma = ms;
  if (shed?.size) {
    ma = ms.map((m) => {
      const off = m.plants.filter((p) => shed.has(p.id));
      if (!off.length) return m;
      const kw = off.reduce((a, p) => a + p.kw, 0), mva = m.mva - kw / 1000 / PF, k = Math.max(mva / m.mva, 1e-6);
      const out = off.reduce((a, p) => a + (S.out.get(p.id) || 0), 0), h = off.reduce((a, p) => a + (plantH(p) * p.kw) / 1000, 0);
      cut.push({ i: m.i, j: -1, dy: m.b * (1 - k) });
      return { ...m, mva: m.mva * k, b: m.b * k, x: m.x / k, pm: Math.max(0, m.pm - out / SB), M: m.M * Math.max(1 - h / m.h, 1e-6) };
    });
  }
  const Ya = reduce(S, { cut, ms: ma });
  if (!Ya) return null;
  let worst = null;
  for (const [end, k] of [['a', e0.i], ['b', e0.j]]) {
    const Yf = S.flt.get(k) || S.flt.set(k, reduce(S, { fault: k })).get(k); // 同じ母線の事故は 1 回だけ
    // 事故の瞬間に速く加速する順に、1 か所・2 か所…とまとめて試す
    const acc = ms.map((m, i) => {
      let P = 0;
      ms.forEach((q, j) => { const EE = m.E * q.E, d = m.d0 - q.d0; P += EE * (Yf.G[i][j] * Math.cos(d) + Yf.B[i][j] * Math.sin(d)); });
      return { i, a: (m.pm - P) / m.M };
    }).filter((x) => ms[x.i].mw > 0).sort((a, b) => b.a - a.a);
    const set = new Set();
    for (const x of acc.slice(0, Math.min(8, ms.length - 1))) {
      if (x.a <= 0) break;
      set.add(x.i);
      const r = judge(ms, S.pre, Yf, Ya, new Set(set), sec, ma, quick);
      if (!worst || r.cct < worst.cct || (r.cct === worst.cct && !r.ok && worst.ok)) worst = { ...r, end, town: l[end] };
    }
  }
  if (!worst) return { ok: true, cct: Infinity, sec, idle: true, f0: S.f0, sites: [], plants: [] };
  const on = [...worst.set].map((i) => ms[i]);
  return { ...worst, sec, f0: S.f0, sites: [...new Set(on.map((m) => m.site))], plants: on.flatMap((m) => m.plants) };
}
// 限界の時間が遮断の時間より短い線の一覧（運転のパネル）
export function stabOverList(G, t = G.t) {
  const out = [];
  for (const net of networks(G, t, false)) {
    const ls = net.edges.filter(cbLine);
    if (!ls.length) continue;
    const model = stabModel(G, net, t);
    if (!model) continue;
    for (const l of ls) if (lineStab(G, l, { t, model, quick: true })?.ok === false) out.push({ line: l, ...lineStab(G, l, { t, model }) });
  }
  return out;
}

// ---- 線の事故のとき ----
export const OOS_H = 6; // 脱調した発電機が止まる時間（点検してから並列し直す）
export const SHED_H = 1; // 電源制限で切った発電機
export const STAB_GRACE_D = 30; // 前からある系統：この日数はお知らせだけ
export const STAB_WHY = '線がショートすると電圧が下がり、発電機は電気を送り出せない。タービンの力は変わらないので、回転が速くなる。切れるまでに加速しすぎると、切れたあとも引き戻せず、同期を外れる（脱調）';
export const STAB_INCIDENT = { q: ['Q60', 'Q61', 'Q62'], qEra: { Q61: 5, Q62: 5 }, title: '線の事故で発電機が脱調した', units: STAB_UNITS };
export const STAB_OK_K = 0.5;
export const STAB_NG_K = 1.5;
// 初めて開いたとき：66 kV 以上の線がもうあれば、30 日はお知らせだけにする
export function stabTick(G, t) {
  if (G.stabFrom == null) G.stabFrom = G.lines.some((l) => cbLine(l) && l.readyAt <= t) ? t + 24 * STAB_GRACE_D : t;
}
export const stabGraceLeft = (G, t = G.t) => Math.max(0, (G.stabFrom ?? 0) - t);
// 事故の前の形を覚える（線を止める前に呼ぶ）
export function stabBefore(G, l, t) {
  if (!cbLine(l)) return null;
  const net = networks(G, t, false).find((n) => n.edges.includes(l));
  return net ? stabModel(G, net, t) : null;
}
// 線を止めたあとに呼ぶ。miss：遮断器で切れなかった（後備保護）。sps：事故波及防止リレーがある → 足りる分だけ発電機を先に切る
export function stabAfter(G, S, l, t, { miss = false, sps = false } = {}) {
  if (!S) return null;
  const drop = S.es.map((e) => ({ l: e.l, n: e.n - lineCircuits(e.l, t) })).filter((x) => x.n > 0);
  // 線が 1 本も減らない（海底ケーブルなど、数え方の都合）ときも、事故の線の 1 回線は切れたとみなす
  const o = { t, model: S, drop: drop.length ? drop : null, tc: miss ? BACKUP_SEC : null };
  const r = lineStab(G, l, o);
  if (!r || r.ok) return null;
  const ps = [...r.plants].sort((a, b) => (S.out.get(b.id) || 0) - (S.out.get(a.id) || 0));
  if (sps) for (let k = 1; k < ps.length; k++) {
    const shed = new Set(ps.slice(0, k).map((p) => p.id)), q = lineStab(G, l, { ...o, shed });
    if (q?.ok) return { ...r, shed: true, off: ps.slice(0, k) };
  }
  return { ...r, shed: false, off: ps };
}

// ---- 直列コンデンサ：線のリアクタンスの半分を打ち消す。事故のときは短絡して守るので、短絡電流は増えない（gridcb.js では数えない） ----
export const SRC_K = 0.5;
export const srcMhOf = (l) => Math.round(lineLmh({ ...l, srcMh: 0, clrMh: 0 }) * SRC_K * 1000) / 1000;
