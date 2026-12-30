// 1.73.0 解説の動く図：制御（極と応答・最適レギュレータ・オブザーバ・リアプノフ関数・動的計画法・ナイキスト線図）
import { num, note, range } from './figflow.js';
import { PI2, curve, at, gl, pa, pt, box, svg, cross, move, n0, clamp, memo, cx } from './figplot.js';

const eg = (Q) => (Q.eg ? note(Q.eg) : '');
const sg = (x, d = 2) => (x < 0 ? `(${n0(x, d)})` : n0(x, d));

// ẍ ＋ c1 ẋ ＋ c0 x ＝ 0 の極と、x(0) ＝ 1・ẋ(0) ＝ 0 からの動き
export function poles2(c0, c1) {
  const h = -c1 / 2, D = h * h - c0;
  return D >= 0 ? [[h + Math.sqrt(D), 0], [h - Math.sqrt(D), 0]] : [[h, Math.sqrt(-D)], [h, -Math.sqrt(-D)]];
}
export function free2(c0, c1, t) {
  const h = -c1 / 2, D = h * h - c0, e = Math.exp(h * t);
  if (Math.abs(D) < 1e-9) return [e * (1 - h * t), -e * h * h * t];
  if (D > 0) { const w = Math.sqrt(D); return [e * (Math.cosh(w * t) - (h / w) * Math.sinh(w * t)), -(e * c0 * Math.sinh(w * t)) / w]; }
  const w = Math.sqrt(-D);
  return [e * (Math.cos(w * t) - (h / w) * Math.sin(w * t)), -(e * c0 * Math.sin(w * t)) / w];
}
// ẍ ＋ a1 ẋ ＋ a0 x ＝ u、J ＝ ∫(q1 x² ＋ q2 ẋ² ＋ r u²)dt の最適ゲイン（リカッチ方程式の正定な解）
export function lqr2({ a0, a1, q1, q2, r }) {
  const p12 = r * (-a0 + Math.sqrt(a0 * a0 + q1 / r)), p22 = r * (-a1 + Math.sqrt(a1 * a1 + (2 * p12 + q2) / r));
  return { p11: a1 * p12 + a0 * p22 + (p12 * p22) / r, p12, p22, k1: p12 / r, k2: p22 / r };
}
const poleText = (p) => (p[0][1] > 1e-9 ? `${n0(p[0][0]) === '0' ? '' : n0(p[0][0])}±j${n0(p[0][1])}` : Math.abs(p[0][0] - p[1][0]) < 5e-3 ? `${n0(p[0][0])}（重根）` : `${n0(p[0][0])}、${n0(p[1][0])}`);

// kind：k（ゲイン 2 つ）・c（速度のゲインだけ）・mk（ばねとダンパ）・pole（極を直接動かす）・r（最適レギュレータの重み）
export function fbFig(Q) {
  const T = Q.T ?? 6, K = Q.kind, Lr = (S) => 10 ** S.lr, L0 = Q.re ?? -6.5, IM = Q.im ?? 4;
  const co = (S) => {
    if (K === 'pole') return { c0: S.a ** 2 + S.b ** 2, c1: -2 * S.a, k1: 0, k2: 0 };
    if (K === 'mk') return { c0: S.k, c1: S.mu, k1: 0, k2: 0 };
    if (K === 'x2') return { c0: -2 * (1 + S.k1), c1: -(3 + S.k2), k1: S.k1, k2: S.k2 };
    const g = K === 'r' ? lqr2({ ...Q, r: Lr(S) }) : { k1: S.k1 ?? 0, k2: S.k2 };
    return { ...g, c0: Q.a0 + g.k1, c1: Q.a1 + g.k2 };
  };
  const calc = (S) => { const c = co(S), p = poles2(c.c0, c.c1), re = Math.max(p[0][0], p[1][0]), x = free2(c.c0, c.c1, S.t * T); return { i: {}, ref: 1, ...c, p, re, x, u: -c.k1 * x[0] - c.k2 * x[1] }; };
  const SX = (v) => 6 + (142 * (v - L0)) / (2 - L0), SY = (v) => 78 - (62 * v) / IM, CX = 256, CY = 78;
  const lim = (c) => { let m = 1; for (let k = 0; k <= 120; k++) m = Math.max(m, Math.abs(free2(c.c0, c.c1, (T * k) / 120)[1])); return Math.min(m, 6); };
  const X = (t) => 26 + (306 * t) / T, Y = (v) => 208 - 34 * v;
  const PX = (v) => CX + 58 * v, PY = (v, m) => CY - (58 * v) / m, um = (C) => Math.max(0.2, Math.abs(C.k1) || 0, ...Array.from({ length: 61 }, (_, k) => { const x = free2(C.c0, C.c1, (T * k) / 60); return Math.abs(C.k1 * x[0] + C.k2 * x[1]); }));
  const say = (S, C) => {
    if (C.re > 1e-6) return '右半平面に極がある。勝手に大きくなって止まらない、不安定な状態だよ。';
    if (C.re > -1e-6) return C.p[0][1] > 0 ? '極が虚軸の上。減りも増えもせず、同じ幅で揺れ続ける。「安定だが、漸近安定ではない」だよ。' : '極が原点にある。離れたまま、0 に戻ってこないんだ。';
    const z = C.c1 / 2 / Math.sqrt(C.c0);
    if (K === 'r') return Lr(S) >= 3 ? 'r が大きいと、入力を節約する。そのぶん極が虚軸に近づいて、戻るのがゆっくりになるよ。' : Lr(S) <= 0.3 ? 'r が小さいと、入力を惜しまず使う。極が左へ離れて、すばやく戻るよ。' : 'r は「入力を使うことへの罰金」。左右に動かして、青（位置）とオレンジ（入力）を見比べてみよう。';
    if (z < 0.35) return '虚部が大きくて実部が小さいから、揺れながらゆっくり減っていく。実部が減る速さ、虚部が揺れる速さだよ。';
    if (z < 0.999) return 'まだ少し行き過ぎるけれど、揺れはすぐ収まる。実軸に近いほど、行き過ぎは小さいよ。';
    if (z < 1.001) return 'ちょうど重根（ζ ＝ 1）。行き過ぎないで、いちばん速く戻る境目だよ。';
    return '極がどちらも実軸の上だから、揺れずに戻る。遅いほうの極（虚軸に近いほう）が、戻る速さを決めるよ。';
  };
  return {
    own: '最初の値に戻す', period: 6, s: { t: 0, ...Q.s, ...(K === 'r' ? { lr: Q.lr ?? 0 } : {}) },
    sliders: () => ({
      k: () => [range('k1', 'k<sub>1</sub>（位置）', ...(Q.r1 || [-2, 14, 0.5])), range('k2', 'k<sub>2</sub>（速度）', ...(Q.r2 || [-2, 8, 0.5]))],
      x2: () => [range('k1', 'f<sub>1</sub>', -8, 1, 0.5), range('k2', 'f<sub>2</sub>', -10, 0, 0.5)],
      c: () => [range('k2', '速度のゲイン c', 0, 6, 0.1)], mk: () => [range('k', 'ばね k', 0.5, 12, 0.5), range('mu', 'ダンパ μ', 0, 8, 0.2)],
      pole: () => [range('a', '極の実部', -5, 0.6, 0.1), range('b', '極の虚部', 0, 3.6, 0.1)], r: () => [range('lr', '重み r', -2, 2, 0.1)],
    }[K]()),
    buttons: () => (Q.pick ? [{ k: 'pk', list: Q.pick.map((p, k) => [k + 1, p[0]]) }] : []),
    onSet: (S, k) => { if (k === 'pk') { [, S.a, S.b] = Q.pick[S.pk - 1]; } },
    fix: (S) => { if (Q.pick) { const k = Q.pick.findIndex((p) => Math.abs(p[1] - S.a) < 0.06 && Math.abs(p[2] - S.b) < 0.06); S.pk = k + 1; } },
    fmt: (k, v, S) => (k === 'lr' ? n0(Lr(S), Lr(S) < 0.1 ? 3 : 2) : num(v, k === 'k1' || (k === 'k2' && K !== 'c') || k === 'k' ? 1 : 1)),
    calc, paths: () => ({}),
    plot: (S, C) => {
      const m = lim(C), ph = curve((u) => { const x = free2(C.c0, C.c1, u * T); return Math.abs(x[0]) > 1.25 || Math.abs(x[1]) > m * 1.25 ? [NaN, NaN] : [PX(x[0]), PY(x[1], m)]; }, 240), U = um(C), inn = C.p.every((p) => p[0] >= L0 && p[0] <= 2 && Math.abs(p[1]) <= IM);
      return svg(268, '極の位置、状態の動き、応答', `${box(6, 12, SX(0) - 6, 132)}${gl(4, SY(0), 150, SY(0))}${gl(SX(0), 8, SX(0), 148)}${at(8, 24, '左半平面＝安定', 'start')}${C.p.map((p) => (p[0] >= L0 && p[0] <= 2 && Math.abs(p[1]) <= IM ? cross(SX(p[0]), SY(p[1]), p[0] > 1e-6 ? ' fl-b' : '') : '')).join('')}${inn ? '' : at(78, 122, '枠の外にも極がある')}${at(SX(0), 160, '虚軸')}${at(6, 160, '実軸 ←', 'start')}
        ${gl(CX - 70, CY, CX + 70, CY)}${gl(CX, 10, CX, 146)}${pa(ph, 'fl-ca')}${pt(0, 0, '', 5, 'p')}${at(CX + 80, CY + 13, 'x<tspan dy="2" font-size="8">1</tspan>', 'end')}${at(CX + 5, 16, 'x<tspan dy="2" font-size="8">2</tspan>', 'start')}${at(CX, 160, '状態の軌道')}
        ${gl(26, Y(0), 332, Y(0))}${at(22, Y(1) + 4, '1', 'end')}${at(22, Y(0) + 4, '0', 'end')}${pa(curve((u) => { const v = free2(C.c0, C.c1, u * T)[0]; return Math.abs(v) > 1.4 ? [NaN, NaN] : [X(u * T), Y(v)]; }, 240), 'fl-ca')}${K === 'r' ? pa(curve((u) => { const x = free2(C.c0, C.c1, u * T); return [X(u * T), Y((-C.k1 * x[0] - C.k2 * x[1]) / U)]; }, 240), 'fl-cb') + at(332, 178, `オレンジ：入力 u（最大 ${n0(U)}）`, 'end') : ''}${pt(0, 0, '', 4.5, 'q')}${at(26, 264, '0')}${at(332, 264, `${T} 秒`, 'end')}${at(180, 264, '位置 x の時間変化')}`);
    },
    live: (S, C, el) => {
      const m = lim(C), ok = Math.abs(C.x[0]) <= 1.25 && Math.abs(C.x[1]) <= m * 1.25;
      for (const [k, x, y] of [['p', PX(C.x[0]), PY(C.x[1], m)], ['q', X(S.t * T), Y(C.x[0])]]) { el.querySelector(`[data-m="${k}"]`)?.setAttribute('visibility', ok ? 'visible' : 'hidden'); if (ok) move(el, k, x, y); }
    },
    fml: (S, C) => {
      const ch = `s²${Math.abs(C.c1) < 1e-9 ? '' : `${C.c1 < 0 ? '−' : '＋'}${n0(Math.abs(C.c1)) === '1' ? '' : n0(Math.abs(C.c1))}s`}${Math.abs(C.c0) < 1e-9 ? '' : `${C.c0 < 0 ? '−' : '＋'}${n0(Math.abs(C.c0))}`} ＝ 0`;
      const head = K === 'r' ? `r ＝ ${n0(Lr(S), 3)} → k<sub>1</sub> ＝ <b>${n0(C.k1)}</b>、k<sub>2</sub> ＝ <b>${n0(C.k2)}</b>（J の最小値 ${n0(C.p11)}）<br>` : '';
      return `${head}特性方程式：${ch}<br>極 ＝ <b>${poleText(C.p)}</b>${K === 'c' || K === 'mk' ? `、ζ ＝ <b>${num(C.c1 / 2 / Math.sqrt(C.c0), 2)}</b>` : ''}${eg(Q)}`;
    },
    say,
  };
}

// ---- オブザーバ：ẍ ＝ u、y ＝ x。u ＝ −[8 4]x̂（極 −2±j2）。推定誤差の極 −p1・−p2
export function obsSim(p1, p2, { T = 4, n = 800, k = [8, 4] } = {}) {
  const L = [p1 + p2, p1 * p2], h = T / n, f = (z) => { const u = -k[0] * z[2] - k[1] * z[3], e = z[0] - z[2]; return [z[1], u, z[3] + L[0] * e, u + L[1] * e]; };
  let z = [1, 0, 0, 0];
  const out = [z];
  for (let j = 0; j < n; j++) {
    const a = f(z), b = f(z.map((v, i) => v + (h / 2) * a[i])), c = f(z.map((v, i) => v + (h / 2) * b[i])), d = f(z.map((v, i) => v + h * c[i]));
    z = z.map((v, i) => v + (h / 6) * (a[i] + 2 * b[i] + 2 * c[i] + d[i]));
    out.push(z);
  }
  return out;
}
export function obsFig(Q) {
  const T = 4, n = 800, sim = memo((a, b) => obsSim(a, b)), X = (t) => 30 + (302 * t) / T;
  return {
    own: '最初の値に戻す', period: 7, s: { p1: Q.p1, p2: Q.p2, t: 0 },
    sliders: () => [range('p1', '誤差の極 1', 0.5, 14, 0.5), range('p2', '誤差の極 2', 0.5, 14, 0.5)], fmt: (k, v) => `−${n0(v)}`,
    calc: (S) => { const z = sim(S.p1, S.p2); return { i: {}, ref: 1, z, x: z[Math.round(S.t * n)] }; }, paths: () => ({}),
    plot: (S, C) => {
      const m = Math.max(1, ...C.z.map((z) => Math.max(Math.abs(z[1]), Math.abs(z[3])))), A = (v) => 62 - (46 * v) / m, B = (v) => 176 - 40 * clamp(v, -1.35, 1.3);
      return svg(244, '本当の状態とオブザーバの推定', `${at(30, 10, '速度 x<tspan dy="2" font-size="8">2</tspan><tspan dy="-2">（測っていない）：青 本物・オレンジ 推定</tspan>', 'start')}${gl(30, A(0), 332, A(0))}${at(22, A(0) + 4, '0', 'end')}${pa(curve((u) => [X(u * T), A(C.z[Math.round(u * n)][1])], 200), 'fl-ca')}${pa(curve((u) => [X(u * T), A(C.z[Math.round(u * n)][3])], 200), 'fl-cb')}${pt(0, 0, '', 4.5, 'a')}${pt(0, 0, ' fl-b', 4.5, 'b')}
        ${at(30, 128, '位置 x<tspan dy="2" font-size="8">1</tspan><tspan dy="-2">：青 この制御・点線 本物の状態を使えたとき</tspan>', 'start')}${gl(30, B(0), 332, B(0))}${at(22, B(0) + 4, '0', 'end')}${at(22, B(1) + 4, '1', 'end')}${pa(curve((u) => [X(u * T), B(free2(8, 4, u * T)[0])], 200), 'fl-tan')}${pa(curve((u) => [X(u * T), B(C.z[Math.round(u * n)][0])], 200), 'fl-ca')}${pt(0, 0, '', 4.5, 'c')}${at(30, 240, '0')}${at(332, 240, `${T} 秒`, 'end')}`);
    },
    live: (S, C, el) => {
      const m = Math.max(1, ...C.z.map((z) => Math.max(Math.abs(z[1]), Math.abs(z[3])))), A = (v) => 62 - (46 * v) / m;
      move(el, 'a', X(S.t * T), A(C.x[1])); move(el, 'b', X(S.t * T), A(C.x[3])); move(el, 'c', X(S.t * T), 176 - 40 * clamp(C.x[0], -1.35, 1.3));
    },
    fml: (S) => `K ＝ [p<sub>1</sub>＋p<sub>2</sub>、p<sub>1</sub>p<sub>2</sub>] ＝ <b>[${n0(S.p1 + S.p2)}、${n0(S.p1 * S.p2)}]</b><br>全体の極 ＝ フィードバックの −2±j2 と、オブザーバの <b>−${n0(S.p1)}、−${n0(S.p2)}</b>${note(Q.eg)}`,
    say: (S) => { const p = Math.min(S.p1, S.p2); return p < 2 ? '誤差がなかなか消えない。まちがった速度を使って制御するから、位置も大きく行き過ぎるよ。' : p < 4 ? 'だいぶ追いついた。もう少し左に置くと、推定がもっと先に合うよ。' : p <= 10 ? '推定がすぐ本物に重なる。出だしだけ位置がずれるけれど、そのあとは理想の動きに乗るよ。目安は、フィードバックの極の 2〜5 倍。' : 'すごく速く合う。でも左に置きすぎるとゲインが大きくなって、測定の雑音まで大きくしてしまうんだ。'; },
  };
}

// ---- リアプノフ関数：V ＝ U(x1) ＋ x2²／2（sp だけ V はその 2 倍）
export const LYAP = {
  sp: { f: ([a, b]) => [-a + b, -a - b], U: (x) => x * x / 2, k: 2, r: 1.6, x0: [1.4, 0], T: 5 },
  pen: { f: ([a, b], c) => [b, -Math.sin(a) - c * b], U: (x) => 1 - Math.cos(x), k: 1, r: Math.PI, x0: [1.6, 0], T: 20 },
  cub: { f: ([a, b]) => [b, -(a ** 3) - b], U: (x) => x ** 4 / 4, k: 1, r: 1.6, x0: [1.4, 0], T: 16 },
};
export function lyapSim(sys, x0, c = 0, n = 1200) {
  const L = LYAP[sys], h = L.T / n;
  let z = [x0, 0];
  const out = [z];
  for (let j = 0; j < n; j++) {
    const g = (d, w) => z.map((v, i) => v + w * d[i]), a = L.f(z, c), b = L.f(g(a, h / 2), c), q = L.f(g(b, h / 2), c), d = L.f(g(q, h), c);
    z = z.map((v, i) => v + (h / 6) * (a[i] + 2 * b[i] + 2 * q[i] + d[i]));
    out.push(z);
  }
  return out;
}
export const lyapV = (sys, z) => LYAP[sys].k * (LYAP[sys].U(z[0]) + z[1] ** 2 / 2);
export function lyapFig(Q) {
  const L = LYAP[Q.sys], n = 1200, sim = memo((a, c) => lyapSim(Q.sys, a, c)), PX = (v) => 88 + (78 * v) / L.r, ym = Q.sys === 'pen' ? 2.1 : 1.7, PY = (v) => 84 - (70 * v) / ym, X = (t) => 196 + (138 * t) / L.T;
  const ring = (V) => { // 等高線
    const e = V / L.k;
    let lo = 0, hi = L.r;
    if (L.U(hi) < e) lo = hi; else for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (L.U(m) < e) lo = m; else hi = m; }
    const y = (x) => Math.sqrt(Math.max(0, 2 * (e - L.U(x))));
    return curve((u) => { const x = lo * Math.cos(PI2 * u); return [PX(x), PY((u < 0.5 ? 1 : -1) * y(Math.abs(x)))]; }, 96);
  };
  return {
    own: '最初の値に戻す', period: 9, s: { a: L.x0[0], c: Q.c ?? 0, t: 0 },
    sliders: () => [range('a', Q.sys === 'pen' ? '最初の角度' : '最初の x<sub>1</sub>', 0.2, Q.sys === 'pen' ? 2.6 : 1.5, 0.1), ...(Q.sys === 'pen' ? [range('c', '摩擦', 0, 0.5, 0.05)] : [])], fmt: (k, v) => (k === 'a' && Q.sys === 'pen' ? `${num((v * 180) / Math.PI, 0)}°` : num(v, 2)),
    calc: (S) => { const z = sim(S.a, S.c); return { i: {}, ref: 1, z, x: z[Math.round(S.t * n)], v0: lyapV(Q.sys, z[0]) }; }, paths: () => ({}),
    plot: (S, C) => {
      const vm = lyapV(Q.sys, [Q.sys === 'pen' ? 2.6 : 1.5, 0]), VY = (v) => 148 - (118 * v) / C.v0;
      return svg(180, '状態の軌道とリアプノフ関数の値', `${[0.15, 0.45, 1].map((k) => pa(ring(vm * k), 'fl-ring')).join('')}${gl(6, 84, 170, 84)}${gl(88, 8, 88, 160)}${pa(curve((u) => { const z = C.z[Math.round(u * n)]; return [PX(z[0]), PY(z[1])]; }, 400), 'fl-ca')}<path class="fl-tan" data-v="r"/>${pt(0, 0, '', 5, 'p')}${at(172, 97, 'x<tspan dy="2" font-size="8">1</tspan>', 'end')}${at(93, 14, 'x<tspan dy="2" font-size="8">2</tspan>', 'start')}${at(88, 176, '点線：今の V と同じ高さ')}
        ${gl(196, 148, 334, 148)}${gl(196, 24, 196, 148)}${pa(curve((u) => [X(u * L.T), VY(lyapV(Q.sys, C.z[Math.round(u * n)]))], 160), 'fl-cb')}${pt(0, 0, ' fl-b', 4.5, 'v')}${at(200, 16, 'V（エネルギーのようなもの）', 'start')}${at(334, 162, '時間 →', 'end')}`);
    },
    live: (S, C, el) => { const v = lyapV(Q.sys, C.x); move(el, 'p', PX(C.x[0]), PY(C.x[1])); move(el, 'v', X(S.t * L.T), 148 - (118 * v) / C.v0); el.querySelector('[data-v="r"]')?.setAttribute('d', ring(v)); },
    fml: (S) => `${{ sp: 'V ＝ x<sub>1</sub>²＋x<sub>2</sub>²<br>dV／dt ＝ −2x<sub>1</sub>²−2x<sub>2</sub>² ＝ <b>−2V</b>', pen: `V ＝ (g／L)(1−cos x<sub>1</sub>)＋x<sub>2</sub>²／2<br>dV／dt ＝ <b>${S.c > 0 ? `−${num(S.c, 2)}x<sub>2</sub>²` : '0'}</b>`, cub: 'V ＝ x<sub>1</sub>⁴／4＋x<sub>2</sub>²／2<br>dV／dt ＝ <b>−x<sub>2</sub>²</b>' }[Q.sys]}${eg(Q)}`,
    say: (S) => ({ sp: 'V がいつも減るので、状態は等高線の内側へ、内側へと入っていく。だから原点に着くしかないんだ。', pen: S.c > 0 ? '摩擦があると V が少しずつ減る。揺れが小さくなって、真下で止まるよ（漸近安定）。' : '摩擦がないと V が減らない。同じ等高線の上をぐるぐる回るだけ。遠くへは行かないけれど、止まりもしないんだ。', cub: 'x₂ ＝ 0 の瞬間だけ V の減りが止まる。でもそこで止まってはいられないから、また減り始めて原点へ向かうよ。' }[Q.sys]),
  };
}

// ---- 動的計画法：ゴールから逆向きに、残りの費用の最小値を書き込む
export const DP = { ab1: 3, ab2: 4, b11: 2, b12: 6, b21: 5, b22: 3, c1: 4, c2: 1 };
export function dpSolve(w) {
  const c1 = w.c1, c2 = w.c2, b1 = Math.min(w.b11 + c1, w.b12 + c2), b2 = Math.min(w.b21 + c1, w.b22 + c2), a = Math.min(w.ab1 + b1, w.ab2 + b2);
  return { c1, c2, b1, b2, a, e: { c1: true, c2: true, b11: w.b11 + c1 === b1, b12: w.b12 + c2 === b1, b21: w.b21 + c1 === b2, b22: w.b22 + c2 === b2, ab1: w.ab1 + b1 === a, ab2: w.ab2 + b2 === a } };
}
export function dpFig(Q) {
  const N = { A: [24, 92], B1: [122, 36], B2: [122, 148], C1: [222, 36], C2: [222, 148], D: [320, 92] }, E = { ab1: ['A', 'B1', 0.5], ab2: ['A', 'B2', 0.5], b11: ['B1', 'C1', 0.5], b12: ['B1', 'C2', 0.3], b21: ['B2', 'C1', 0.3], b22: ['B2', 'C2', 0.5], c1: ['C1', 'D', 0.5], c2: ['C2', 'D', 0.5] };
  const ST = { c1: 1, c2: 1, b11: 2, b12: 2, b21: 2, b22: 2, ab1: 3, ab2: 3 }, w = (S) => ({ ...DP, ab1: S.x });
  return {
    own: '最初に戻す', s: { st: 0, x: 3 }, buttons: () => [{ k: 'st', list: [[1, '① C から'], [2, '② B から'], [3, '③ A から']] }], sliders: () => [range('x', 'A→B1 の費用', 1, 9, 1)], fmt: (k, v) => `${v}`,
    calc: (S) => ({ i: {}, ref: 1, ...dpSolve(w(S)) }), paths: () => ({}),
    plot: (S, C) => {
      const on = new Set();
      if (S.st === 3) { const go = (n) => { for (const [k, [a, b]] of Object.entries(E)) if (a === n && C.e[k]) { on.add(k); go(b); } }; go('A'); }
      const val = { C1: S.st >= 1 && C.c1, C2: S.st >= 1 && C.c2, B1: S.st >= 2 && C.b1, B2: S.st >= 2 && C.b2, A: S.st >= 3 && C.a, D: S.st >= 1 && '0' };
      return svg(192, '道の費用と、ゴールまでの残り費用', `${Object.entries(E).map(([k, [a, b, u]]) => { const [x1, y1] = N[a], [x2, y2] = N[b], q = S.st >= ST[k] && C.e[k], x = x1 + (x2 - x1) * u, y = y1 + (y2 - y1) * u; return `<path class="${on.has(k) ? 'fl-vec' : q ? 'fl-ca' : 'fl-gr2'}" d="M${x1} ${y1}L${x2} ${y2}"/><text class="fl-bv" x="${x}" y="${y + 4}" text-anchor="middle">${w(S)[k]}</text>`; }).join('')}${Object.entries(N).map(([k, [x, y]]) => `<circle class="fl-w fl-box" cx="${x}" cy="${y}" r="15"/>${tx0(x, y + 4, k)}${val[k] ? `<text class="fl-bv" style="fill:var(--primary)" x="${x}" y="${y + (y < 92 ? -20 : 30)}" text-anchor="middle">残り ${val[k]}</text>` : ''}`).join('')}`);
    },
    fml: (S, C) => { const q = w(S); return `${['ゴール D から逆向きに、①→②→③ と押していこう', `C1 から ＝ <b>${C.c1}</b>、C2 から ＝ <b>${C.c2}</b>`, `B1 から ＝ min(${q.b11}＋${C.c1}, ${q.b12}＋${C.c2}) ＝ <b>${C.b1}</b><br>B2 から ＝ min(${q.b21}＋${C.c1}, ${q.b22}＋${C.c2}) ＝ <b>${C.b2}</b>`, `A から ＝ min(${q.ab1}＋${C.b1}, ${q.ab2}＋${C.b2}) ＝ <b>${C.a}</b>`][S.st]}${eg(Q)}`; },
    say: (S) => ['数字は道の費用。全部の道を試さなくても、後ろから順に決めていけるよ。', 'まず、ゴールの 1 つ手前から。ここは道が 1 本ずつなので、そのままの値だよ。', '次は B から。先の「残り」はもう計算済みだから、足して小さいほうを選ぶだけ。', '太い線がいちばん安い道。途中の点から先も、その点から見ていちばん安い道になっている（最適性の原理）よ。'][S.st],
  };
}
const tx0 = (x, y, s) => `<text class="fl-l" x="${x}" y="${y}" text-anchor="middle">${s}</text>`;

// ---- L(s) ＝ α(1−s)／{s(s＋1)²} のベクトル軌跡と、閉ループのステップ応答
export const nyqL = (w, a = 1) => { const d = cx.mul([0, w], cx.mul([1, w], [1, w])); return cx.div([a, -a * w], d); };
export function nyqStep(a, T = 40, n = 2000) { // s³＋2s²＋(1−α)s＋α ＝ 0、y ＝ α(z − ż)
  const h = T / n, f = (z) => [z[1], z[2], 1 - a * z[0] - (1 - a) * z[1] - 2 * z[2]];
  let z = [0, 0, 0];
  const out = [0];
  for (let j = 0; j < n; j++) {
    const g = (d, w) => z.map((v, i) => v + w * d[i]), k1 = f(z), k2 = f(g(k1, h / 2)), k3 = f(g(k2, h / 2)), k4 = f(g(k3, h));
    z = z.map((v, i) => v + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
    out.push(a * (z[0] - z[1]));
  }
  return out;
}
export function nyqFig(Q) {
  const X = (v) => 118 + 48 * v, Y = (v) => 84 - 48 * v, w3 = 1 / Math.sqrt(3), st = memo((a) => nyqStep(a));
  return {
    own: '最初の値に戻す', s: { a: Q.a, w: Q.w ?? 0.58 }, sliders: () => [range('a', 'ゲイン α', 0.1, 1.2, Q.a === 1 / 3 ? 1 / 30 : 0.05), range('w', '角周波数 ω', 0.3, 5, 0.02)], fmt: (k, v) => num(v, 2),
    calc: (S) => ({ i: {}, ref: 1, y: st(S.a), l: nyqL(S.w, S.a) }), paths: () => ({}),
    plot: (S, C) => svg(262, 'ベクトル軌跡と閉ループの応答', `${gl(4, Y(0), 200, Y(0))}${gl(X(0), 6, X(0), 162)}${pa(curve((u) => { const l = nyqL(0.22 * (60 / 0.22) ** u, S.a), x = X(l[0]), y = Y(l[1]); return x < 2 || y > 164 || y < 4 ? [NaN, NaN] : [x, y]; }, 300), 'fl-ca')}${cross(X(-1), Y(0), ' fl-b')}${at(X(-1), Y(0) - 10, '−1', 'middle', ' fl-hl')}${X(C.l[0]) > 2 && Y(C.l[1]) < 164 && Y(C.l[1]) > 4 ? pt(X(C.l[0]), Y(C.l[1])) : ''}${at(X(0) + 5, 14, '虚軸', 'start')}${at(204, Y(0) + 4, '実軸', 'start')}
      ${at(214, 30, `交点 −${num(1.5 * S.a, 2)}`, 'start', ' fl-hl')}${at(214, 48, `ゲイン余裕 ${num(1 / (1.5 * S.a), 2)} 倍`, 'start', ' fl-hl')}
      ${gl(26, 214, 332, 214)}${gl(26, 192, 332, 192, 'fl-now')}${at(22, 196, '1', 'end')}${pa(curve((u) => { const v = C.y[Math.round(u * 2000)]; return Math.abs(v - 1) > 2 ? [NaN, NaN] : [26 + 306 * u, 214 - 22 * v]; }, 500), 'fl-cb')}${at(26, 174, '目標を 1 にしたときの出力', 'start')}${at(332, 258, '40 秒', 'end')}`),
    fml: (S, C) => `実軸と交わる点 ＝ −(3／2)α ＝ <b>−${num(1.5 * S.a, 2)}</b>（ω ＝ 1／√3 ＝ ${num(w3, 2)}）<br>ω ＝ ${num(S.w, 2)} のとき |L| ＝ <b>${num(cx.abs(C.l), 2)}</b>${eg(Q)}`,
    say: (S) => (Math.abs(S.a - 2 / 3) < 0.02 ? 'ちょうど −1 の上を通る。揺れが減りも増えもしない、安定と不安定の境目だよ。' : S.a > 2 / 3 ? '−1 が軌跡の内側に入った。揺れがどんどん大きくなる、不安定な状態だよ。' : S.a > 0.45 ? '安定だけど、−1 に近い。余裕が少なくて、長く揺れるよ。' : '−1 から離れていて余裕がある。α を大きくすると、軌跡全体がふくらんで −1 に近づくよ。'),
  };
}
