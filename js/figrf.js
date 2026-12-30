// 1.73.0 解説の動く図：無線（定在波・1/4 波長整合・信号点・振幅変調・二重積分・OFDM のガードインターバル・回り込み・電波通路）
import { num, note, range } from './figflow.js';
import { PI2, curve, at, gl, pa, pt, box, svg, stem, move, n0, clamp, cx } from './figplot.js';

const eg = (Q) => (Q.eg ? note(Q.eg) : '');
const still = { calc: () => ({ i: {}, ref: 1 }), paths: () => ({}) };
const G = '|Γ|';

// ---- 定在波。l：負荷からの距離（波長が単位）、g：反射係数（実数）
export function line(g, l) {
  const e = [Math.cos(2 * PI2 * l), -Math.sin(2 * PI2 * l)], v = [1 + g * e[0], g * e[1]], i = [1 - g * e[0], -g * e[1]];
  return { v: cx.abs(v), i: cx.abs(i), z: cx.abs(i) < 1e-9 ? [Infinity, 0] : cx.div(v, i) };
}
export function waveFig(Q) {
  const X = (l) => 328 - 250 * l, em = Q.em, V = Q.v ?? 1, Z0 = Q.z0 ?? 50, u = Q.v ? ' V' : '', om = (x) => (x > 9999 ? '∞' : `${num(x, 1)} Ω`), L = 1.25;
  return {
    own: '最初の値に戻す', period: 4, s: { g: Q.g, l: Q.l ?? 0.25, t: 0.1 }, ...still,
    sliders: () => [...(em ? [] : [range('g', '反射係数 Γ', -1, 1, Q.gs ?? 0.05)]), range('l', em ? '表面から l' : '負荷から l', 0, 1.25, 0.0125)],
    fmt: (k, v) => (k === 'g' ? num(v, 2) : `${n0(v, 3)}λ`),
    plot: (S) => {
      const Y = (v) => 78 - 33 * v, E = (s) => curve((q) => [X(q * L), Y(s * line(S.g, q * L).v)], 200);
      return svg(172, '入射波と反射波が重なってできる定在波', `${gl(12, Y(0), 332, Y(0))}${gl(328, 6, 328, 150, em ? 'fl-w' : 'fl-now')}${pa(E(1), 'fl-tan')}${pa(E(-1), 'fl-tan')}<path class="fl-dl" data-v="f"/><path class="fl-dl fl-b" data-v="r"/><path class="fl-ca" data-v="s"/>${gl(X(S.l), 8, X(S.l), 148, 'fl-now')}${pt(X(S.l), Y(line(S.g, S.l).v), ' fl-b')}
        ${[0, 0.25, 0.5, 0.75, 1].map((l) => at(X(l), 164, l ? `${n0(l)}λ` : em ? '導体' : '負荷', l ? 'middle' : 'end')).join('')}`);
    },
    live: (S, C, el) => {
      const w = PI2 * S.t, Y = (v) => 78 - 33 * v, f = (l) => Math.cos(w + PI2 * l), r = (l) => S.g * Math.cos(w - PI2 * l);
      for (const [k, h] of [['f', f], ['r', r], ['s', (l) => f(l) + r(l)]]) el.querySelector(`[data-v="${k}"]`)?.setAttribute('d', curve((q) => [X(q * L), Y(h(q * L))], 160));
    },
    cap: () => '',
    fml: (S) => {
      const a = Math.abs(S.g), p = line(S.g, S.l);
      if (em) return `電界の大きさ ＝ 2E<sub>0</sub>|sin(2π × ${n0(S.l, 3)})| ＝ <b>${num(p.v, 2)}E<sub>0</sub></b>${eg(Q)}`;
      const m = (x) => (Q.v ? `${num(V * x, 0)} V` : `${n0(x)}|V<sub>f</sub>|`);
      return `最大 ${Q.v ? num(V, 0) : `|V<sub>f</sub>|`}(1＋${G}) ＝ <b>${m(1 + a)}</b>、最小 <b>${m(1 - a)}</b>、S ＝ <b>${a > 0.999 ? '∞' : n0((1 + a) / (1 - a))}</b><br>この点：電圧 ${m(p.v)}、電流 ${Q.v ? `${num((V * p.i) / Z0, 2)} A` : `${n0(p.i)}|V<sub>f</sub>|／Z<sub>0</sub>`} → 大きさ <b>${om(Z0 * cx.abs(p.z))}</b>${eg(Q)}`;
    },
    say: (S) => {
      const p = line(S.g, S.l), a = Math.abs(S.g);
      if (em) return p.v < 0.02 ? 'ここは節。いつ見ても電界が 0 で、導体の表面から半波長ごとに並ぶよ。' : p.v > 1.98 ? 'ここは腹。入射波と反射波がいつも同じ向きに重なって、いちばん大きく揺れるんだ。' : '薄い 2 本は左右に進んでいるのに、足した太い波は進まない。その場で上下に揺れるだけの「定在波」だよ。';
      if (a < 0.03) return '反射がないと、点線（電圧の大きさ）は平ら。どこでも同じ電圧で、波が負荷へ進んでいくだけだよ。';
      if (p.v < 1 - a + 0.02) return '電圧がいちばん小さい点。電流は逆にいちばん大きいので、インピーダンスは Z₀／S まで小さくなるよ。';
      if (p.v > 1 + a - 0.02) return '電圧がいちばん大きい点。電流はいちばん小さいので、インピーダンスは S × Z₀ まで大きくなるよ。';
      return '点線は、その場所での電圧の大きさ。最大と最小は 1／4 波長ごとに入れ替わるよ。';
    },
  };
}

// ---- 1/4 波長整合
export const zin = (Z, R, l) => { const c = Math.cos(PI2 * l), s = Math.sin(PI2 * l), q = cx.div([R * c, Z * s], [Z * c, R * s]); return [Z * q[0], Z * q[1]]; };
export function qwFig(Q) {
  const { z0, r } = Q, X = (l) => 34 + 596 * l, Y = (v) => 128 - 0.4 * v;
  return {
    own: '最初の値に戻す', s: { l: Q.l ?? 0.25, z: Q.z ?? Math.sqrt(z0 * r) }, ...still,
    sliders: () => [range('l', '線の長さ l', 0, 0.5, 0.01), range('z', '線の Z', 40, 220, 5)], fmt: (k, v) => (k === 'l' ? `${n0(v)}λ` : `${num(v, 0)} Ω`),
    plot: (S) => {
      const p = zin(S.z, r, S.l), f = (k) => curve((q) => { const v = zin(S.z, r, q / 2)[k], y = Y(v); return y < 2 || y > 200 ? [NaN, NaN] : [X(q / 2), y]; }, 200);
      return svg(222, '線の長さと、見えるインピーダンス', `${gl(34, Y(0), 332, Y(0))}${gl(34, Y(z0), 332, Y(z0), 'fl-tan')}${at(330, Y(z0) - 5, 'Z<tspan dy="2" font-size="8">0</tspan>', 'end', ' fl-hl')}${pa(f(0), 'fl-ca')}${pa(f(1), 'fl-cb')}${gl(X(S.l), 14, X(S.l), 200, 'fl-now')}${Y(p[0]) > 4 ? pt(X(S.l), Y(p[0])) : ''}${Y(p[1]) < 200 && Y(p[1]) > 4 ? pt(X(S.l), Y(p[1]), ' fl-b') : ''}${[0, 200].map((v) => at(30, Y(v) + 4, v, 'end')).join('')}${at(30, Y(-100) + 4, '−100', 'end')}${[0, 0.125, 0.25, 0.375, 0.5].map((l) => at(X(l), 214, l ? `${['', '1／8', '1／4', '3／8', '1／2'][l * 8]} λ` : '0', l === 0.5 ? 'end' : 'middle')).join('')}`);
    },
    fml: (S) => { const p = zin(S.z, r, S.l), g = cx.abs(cx.div([p[0] - z0, p[1]], [p[0] + z0, p[1]])); return `Z<sub>x</sub> ＝ <b>${num(p[0], 1)}${Math.abs(p[1]) < 0.05 ? '' : `${p[1] < 0 ? '−' : '＋'}j${num(Math.abs(p[1]), 1)}`} Ω</b>、反射 |Γ| ＝ <b>${num(g, 2)}</b><br>整合の Z ＝ √(Z<sub>0</sub>R) ＝ √(${z0}×${r}) ＝ <b>${num(Math.sqrt(z0 * r), 0)} Ω</b>${eg(Q)}`; },
    cap: () => '青：抵抗の分　オレンジ：リアクタンスの分',
    say: (S) => { const p = zin(S.z, r, S.l), g = cx.abs(cx.div([p[0] - z0, p[1]], [p[0] + z0, p[1]])); return g < 0.02 ? '反射がなくなった。1／4 波長の線をはさむと、負荷が Z²／R に化けて、Z₀ とぴったり合うんだ。' : Math.abs(S.l - 0.25) < 0.006 ? '1／4 波長だと、オレンジが 0 で純抵抗になる。あとは Z を合わせるだけだよ。' : S.l < 0.006 || S.l > 0.494 ? '長さ 0 や 1／2 波長では、負荷の R がそのまま見える。はさんでも変わらないよ。' : '長さが 1／4 波長からずれると、リアクタンスの分が残って、反射が出てしまうよ。'; },
  };
}

// ---- 信号点。隣との間隔は同じ
function gauss(n, seed = 7) { // いつも同じ並びの正規乱数
  let s = seed;
  const u = () => { s = (s * 1103515245 + 12345) % 2147483648; return (s + 0.5) / 2147483648; };
  return Array.from({ length: n }, () => Math.sqrt(-2 * Math.log(u())) * Math.cos(PI2 * u()));
}
export const QAM = { 2: [[-1, 0], [1, 0]], 16: null, 64: null };
for (const m of [4, 8]) { const a = Array.from({ length: m }, (_, k) => 2 * k - m + 1); QAM[m * m] = a.flatMap((x) => a.map((y) => [x, y])); }
export const qamPow = (M) => { const p = QAM[M].map(([x, y]) => x * x + y * y); return { avg: p.reduce((a, b) => a + b, 0) / M, peak: Math.max(...p) }; };
const NZ = gauss(1200);
export function iqFig(Q) {
  const D = 11.5, nr = { 2: 60, 16: 9, 64: 4 };
  const run = (S) => { const P = QAM[S.M], m = S.M === 2 ? 1 : Math.sqrt(S.M) - 1, near = (v) => clamp(2 * Math.round((v - 1) / 2) + 1, -m, m), out = []; let j = 0; for (const [x, y] of P) for (let k = 0; k < nr[S.M]; k++) { const a = x + S.n * NZ[j++ % 1200], b = y + S.n * NZ[j++ % 1200]; out.push([a, b, S.M === 2 ? Math.sign(a) !== Math.sign(x) : near(a) !== x || near(b) !== y]); } return out; };
  return {
    own: '最初の値に戻す', s: { M: Q.M, n: Q.n ?? 0.2 }, calc: (S) => { const d = run(S); return { i: {}, ref: 1, d, bad: d.filter((p) => p[2]).length }; }, paths: () => ({}),
    tabs: () => ({ k: 'M', list: [[2, 'BPSK'], [16, '16QAM'], [64, '64QAM']] }), sliders: () => [range('n', '雑音の大きさ', 0, 1, 0.05)], fmt: (k, v) => num(v, 2),
    plot: (S, C) => svg(206, '信号点と雑音', `${gl(60, 100, 284, 100)}${gl(172, 2, 172, 198)}${C.d.map(([a, b, x]) => `<circle class="${x ? 'fl-bad' : 'fl-ok'}" cx="${(172 + D * a).toFixed(1)}" cy="${(100 - D * b).toFixed(1)}" r="1.7"/>`).join('')}${QAM[S.M].map(([x, y]) => `<circle class="fl-f" cx="${172 + D * x}" cy="${100 - D * y}" r="2.4"/>`).join('')}${at(290, 104, 'I', 'start')}${at(178, 10, 'Q', 'start')}`),
    fml: (S, C) => { const p = qamPow(S.M), pk = p.peak; return `平均電力 ＝ BPSK の <b>${n0(p.avg)} 倍</b>、ピーク電力 ＝ <b>${n0(pk)} 倍</b>（${num(10 * Math.log10(pk), 0)} dB）<br>1シンボル ${Math.log2(S.M)} bit、隣とまちがえた点 <b>${C.bad} / ${C.d.length}</b>${eg(Q)}`; },
    say: (S) => (S.M === 2 ? '点は 2 つだけ。間隔が同じなら、原点に近いので電力が小さくてすむよ。' : S.M === 16 ? '間隔をそろえたまま点を増やすと、外側の点が遠くなる。そのぶん大きな電力がいるんだ。' : 'BPSK の 6 倍の情報を送れるけれど、平均で 42 倍の電力がいる。電力を増やせないと、点がつまって雑音に弱くなるよ。'),
  };
}
// 2 値の判定：分布の重なり
export function erfc(x) { // 数値積分（シンプソン）
  if (x < 0) return 2 - erfc(-x);
  const n = 400, b = x + 7, h = (b - x) / n;
  let s = 0;
  for (let k = 0; k <= n; k++) s += (k === 0 || k === n ? 1 : k % 2 ? 4 : 2) * Math.exp(-((x + k * h) ** 2));
  return (2 / Math.sqrt(Math.PI)) * (s * h) / 3;
}
export const qf = (x) => erfc(x / Math.SQRT2) / 2;
export function bellFig(Q) {
  const c = (S) => (S.m === 'b' ? [-1, 1] : [0, 1]);
  return {
    own: '最初の値に戻す', s: { m: Q.m || 'b', n: Q.n ?? 0.4 }, ...still, tabs: () => ({ k: 'm', list: [['b', 'BPSK（±A）'], ['a', '2値 ASK（A と 0）']] }),
    sliders: () => [range('n', '雑音の σ', 0.15, 1, 0.05)], fmt: (k, v) => `${num(v, 2)}A`,
    plot: (S) => {
      const [a, b] = c(S), th = (a + b) / 2, X = (v) => 172 + 58 * v, g = (v, m) => Math.exp(-((v - m) ** 2) / (2 * S.n ** 2)), Y = (v) => 128 - 104 * v * Math.min(1, 0.3 / S.n + 0.25), P = (m, u0, u1) => curve((q) => { const v = u0 + q * (u1 - u0); return [X(v), Y(g(v, m))]; }, 160);
      const tail = (m, u0, u1) => `${P(m, u0, u1)}L${X(u1).toFixed(1)} 128L${X(u0).toFixed(1)} 128Z`;
      return svg(168, '検波した出力の分布', `${gl(6, 128, 338, 128)}${pa(tail(a, th, 2.8), 'fl-ov')}${pa(tail(b, -2.8, th), 'fl-ov')}${pa(P(a, -2.8, 2.8), 'fl-cb')}${pa(P(b, -2.8, 2.8), 'fl-ca')}${gl(X(th), 10, X(th), 128, 'fl-now')}${at(X(a), 144, S.m === 'b' ? '−A' : '0')}${at(X(b), 144, '＋A')}${at(X(th), 160, '判定の境目')}`);
    },
    fml: (S) => { const [a, b] = c(S), d = (b - a) / 2 / S.n; return `中心どうしの距離 ＝ <b>${S.m === 'b' ? '2A' : 'A'}</b>、境目まで ${S.m === 'b' ? 'A' : 'A／2'} ＝ σ の <b>${num(d, 2)} 倍</b><br>誤り率 ＝ <b>${qf(d) < 1e-4 ? '0.01 % より小さい' : `${num(100 * qf(d), 2)} %`}</b>${eg(Q)}`; },
    say: (S) => (S.m === 'b' ? '赤い所が、境目をこえて判定をまちがえる分。中心が 2A 離れているので、重なりが小さいよ。' : '同じ雑音でも、中心の距離が A しかない。すその重なりが大きくなって、まちがいが増えるんだ。'),
  };
}

// ---- 振幅変調
export const amPow = (m) => ({ c: 1, s: (m * m) / 4, all: 1 + (m * m) / 2, pk: (1 + m) ** 2 }); // 搬送波電力を 1 とする
export function amFig(Q) {
  return {
    own: '最初の値に戻す', s: { m: Q.m }, ...still, sliders: () => [range('m', '変調度 m', 0, 1.3, 0.05)], fmt: (k, v) => `${num(v * 100, 0)} %`,
    plot: (S) => {
      const X = (u) => 12 + 320 * u, Y = (v) => 58 - 22 * v, e = (u) => 1 + S.m * Math.cos(2 * PI2 * u), B = (v) => 196 - 52 * v;
      return svg(228, '変調した波とスペクトル', `${gl(12, 58, 332, 58)}${pa(curve((u) => [X(u), Y(e(u) * Math.cos(26 * PI2 * u))], 900), 'fl-ca2')}${pa(curve((u) => [X(u), Y(e(u))], 120), 'fl-cb')}${pa(curve((u) => [X(u), Y(-e(u))], 120), 'fl-cb')}${at(12, 126, 'スペクトル', 'start', ' fl-hl')}${gl(40, 196, 304, 196)}${stem(172, 196, B(1))}${S.m > 0 ? stem(102, 196, B(S.m / 2), ' fl-b') + stem(242, 196, B(S.m / 2), ' fl-b') : ''}${at(180, B(1) + 4, 'A', 'start', ' fl-hl')}${S.m > 0 ? at(250, B(S.m / 2) + 4, 'mA／2', 'start', ' fl-hl') : ''}${at(172, 212, 'f<tspan dy="2" font-size="8">c</tspan>')}${at(102, 212, 'f<tspan dy="2" font-size="8">c</tspan><tspan dy="-2">−f</tspan><tspan dy="2" font-size="8">m</tspan>')}${at(242, 212, 'f<tspan dy="2" font-size="8">c</tspan><tspan dy="-2">＋f</tspan><tspan dy="2" font-size="8">m</tspan>')}`);
    },
    fml: (S) => { const p = amPow(S.m); return `搬送波の電力を 1 とすると、側帯波は 1 本 m²／4 ＝ <b>${num(p.s, 4)}</b><br>全体 1＋m²／2 ＝ <b>${num(p.all, 3)}</b>、ピーク (1＋m)² ＝ <b>${num(p.pk, 2)}</b>${S.m > 0 && Q.db ? `<br>搬送波と側帯波の差 ＝ 20log(2／m) ＝ <b>${num(20 * Math.log10(2 / S.m), 1)} dB</b>` : ''}${eg(Q)}`; },
    say: (S) => (S.m < 0.001 ? '変調しないと、線は搬送波の 1 本だけ。情報はまだ乗っていないよ。' : S.m > 1.001 ? '100 % をこえた（過変調）。包絡線が 0 を突きぬけて、もとの音の形が崩れてしまうよ。' : Math.abs(S.m - 1) < 0.001 ? 'ちょうど 100 %。谷で 0、山で 2 倍。電力は 2² で 4 倍になるよ。' : 'm を変えても、真ん中の搬送波の線は変わらない。増えるのは両側の側帯波だけなんだ。'),
  };
}
// x(t) cos ωc t のスペクトル
export function shiftFig(Q) {
  const X = (w) => 172 + 26 * w, tri = (c, h) => `M${X(c - 1)} 112L${X(c)} ${112 - 84 * h}L${X(c + 1)} 112Z`;
  return {
    own: '最初の値に戻す', s: { w: Q.w ?? 3.5 }, ...still, sliders: () => [range('w', 'cos の ω<sub>c</sub>', 0, 5, 0.1)], fmt: (k, v) => `幅の ${num(v, 1)} 倍`,
    plot: (S) => svg(146, 'スペクトルが左右に動く', `${gl(8, 112, 336, 112)}${pa(tri(0, 1), 'fl-tan')}${pa(tri(S.w, 0.5), 'fl-tri')}${pa(tri(-S.w, 0.5), 'fl-tri fl-b')}${at(172, 20, 'もとの X(ω)')}${at(172, 126, '0')}${S.w >= 0.8 ? at(X(S.w), 126, '＋ω<tspan dy="2" font-size="8">c</tspan>') + at(X(-S.w), 126, '−ω<tspan dy="2" font-size="8">c</tspan>') : ''}${at(338, 143, '角周波数 ω', 'end')}`),
    fml: () => `cos ω<sub>c</sub>t ＝ (e<sup>jω<sub>c</sub>t</sup>＋e<sup>−jω<sub>c</sub>t</sup>)／2<br>→ 右へ動いた分と左へ動いた分が、<b>半分の高さ</b>で 1 つずつ${eg(Q)}`,
    say: (S) => (S.w < 0.05 ? 'ω<sub>c</sub> ＝ 0 なら cos は 1。左右の半分ずつが重なって、もとの形に戻るよ。' : S.w < 1 ? '動かす量が足りなくて、左右が重なっている。これだと後でもとに戻しにくいよ。' : 'しっかり離れた。これが振幅変調のしくみで、低い音を電波の高い周波数まで運べるんだ。'),
  };
}

// ---- 二重積分。基準電圧 1 V・積分期間 1（クロック 1000 個）。ρ：積分期間が雑音の周期の何倍か
export const dslope = (v, rho = 0, vn = 0) => v + (rho ? (vn * (1 - Math.cos(PI2 * rho))) / (PI2 * rho) : 0);
export function dslFig(Q) {
  const X = (t) => 26 + 118 * t, VN = 0.6;
  return {
    own: '最初の値に戻す', s: { v: Q.v ?? 1.2, cr: 1, p: Q.noise ? 1.5 : 0 }, ...still,
    sliders: () => [range('v', '入力 E<sub>i</sub>', 0.2, 1.5, 0.05), ...(Q.noise ? [range('p', '積分期間', 0.5, 4, 0.1)] : [range('cr', 'CR のずれ', 0.7, 1.3, 0.05)])],
    fmt: (k, v) => (k === 'v' ? `${num(v, 2)} V` : k === 'cr' ? `${num(v, 2)} 倍` : `雑音の ${num(v, 1)} 周期`),
    plot: (S) => {
      const m = dslope(S.v, S.p, VN), Y = (v) => 22 + (52 * v) / S.cr, T2 = m, w = (t) => S.v * t + (S.p ? (VN * (1 - Math.cos(PI2 * S.p * t))) / (PI2 * S.p) : 0);
      return svg(186, '積分回路の出力電圧', `${box(X(0), 12, X(1) - X(0), 144)}${gl(26, 22, 336, 22)}${at(22, 26, '0', 'end')}${pa(curve((t) => [X(t), Y(w(t))], 200), 'fl-ca')}${gl(X(1), 12, X(1), 156, 'fl-now')}${pa(`M${X(1)} ${Y(m).toFixed(1)}L${X(1 + T2).toFixed(1)} 22`, 'fl-cb')}${S.p ? pa(`M${X(0)} 22L${X(1)} ${Y(S.v).toFixed(1)}`, 'fl-tan') : ''}${pt(X(1), Y(m))}${pt(X(1 + T2), 22, ' fl-b')}${at(X(0.5), 168, '入力 E<tspan dy="2" font-size="8">i</tspan><tspan dy="-2"> を積分</tspan>')}${at(X(0.5), 181, 'N<tspan dy="2" font-size="8">1</tspan><tspan dy="-2"> ＝ 1000（固定）</tspan>')}${at(X(1.95), 168, '逆向きの E<tspan dy="2" font-size="8">r</tspan><tspan dy="-2"> で戻す</tspan>')}${at(X(1.95), 181, `N<tspan dy="2" font-size="8">2</tspan><tspan dy="-2"> ＝ ${num(1000 * T2, 0)}</tspan>`, 'middle', ' fl-hl')}`);
    },
    fml: (S) => { const m = dslope(S.v, S.p, VN); return `E<sub>i</sub> ＝ E<sub>r</sub>N<sub>2</sub>／N<sub>1</sub> ＝ 1.00 × ${num(1000 * m, 0)}／1000 ＝ <b>${num(m, 3)} V</b>${Q.noise ? `<br>本当の値との差 ＝ <b>${num(1000 * (m - S.v), 0)} mV</b>` : ''}${eg(Q)}`; },
    say: (S) => (Q.noise ? (Math.abs(S.p - Math.round(S.p)) < 0.01 ? '雑音のちょうど整数周期だけ積分すると、プラスとマイナスが打ち消し合う。雑音があっても正しい値になるよ。' : '半端な所で積分をやめると、雑音の打ち消し残りが誤差になる。点線は雑音がないときだよ。')
      : S.cr !== 1 ? 'CR がずれると深さは変わる。でも戻る速さも同じだけ変わるので、N₂ は変わらないんだ。' : '入力が大きいほど深くたまって、戻るのに時間がかかる。その時間を数えれば電圧がわかるよ。'),
  };
}

// ---- OFDM。有効シンボル Tu ＝ 180（図の座標）、GI はその 1/4
const TU = 180, GI = 45, KS = [6, 9, 11, 14, 17, 19, 22, 25];
// サブキャリアの位相（シンボルごとに違う、いつも同じ並び）。種は、合わない所の相関がいちばん小さいもの
const PH = (() => { let s = 17164; const u = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; for (let i = 0; i < 5; i++) u(); return Array.from({ length: 5 }, () => KS.map(() => PI2 * u())); })();
const sym = (t, j) => KS.reduce((s, k, i) => s + Math.sin((PI2 * k * t) / TU + PH[((j % 5) + 5) % 5][i]), 0) / 4.6;
export function ofdm(x) { // x ＝ 0 が、真ん中のシンボルの GI の始まり
  const n = Math.floor(x / (TU + GI));
  return sym(x - n * (TU + GI) - GI, n + 2);
}
export function corr(x, D) { let s = 0, a = 0, b = 0; for (let k = 0; k < GI; k++) { const p = ofdm(x - k), q = ofdm(x - k - D); s += p * q; a += p * p; b += q * q; } return s / Math.sqrt(a * b); }
export function giFig(Q) {
  const X0 = 58, us = (p) => (3.2 * p) / TU, W = (y, d) => curve((u) => [8 + 328 * u, y - 15 * ofdm(8 + 328 * u - X0 - d)], 656);
  return {
    own: '最初の値に戻す', s: { m: Q.m || 'gi', d: 30, D: Q.D ?? 180 }, ...still, tabs: () => ({ k: 'm', list: [['gi', '遅れた波が来ると'], ['co', '区切りを見つける']] }),
    sliders: (S) => [S.m === 'gi' ? range('d', '遅れ', 0, 90, 4.5) : range('D', 'ずらす時間', 90, 225, 4.5)], fmt: (k, v) => `${num(us(v), 2)} μs`,
    plot: (S) => {
      const e = X0 + GI, z = e + TU, bar = (y, d) => `${box(X0 + d, y - 24, GI, 48, 'fl-band')}${box(Math.max(8, z - GI + d), y - 24, Math.min(GI, 336 - (z - GI + d)), 48, 'fl-band')}${gl(X0 + d, y - 24, X0 + d, y + 24, 'fl-now')}${z + d < 336 ? gl(z + d, y - 24, z + d, y + 24, 'fl-now') : ''}`;
      if (S.m === 'gi') {
        const bad = X0 + S.d - e;
        return svg(188, '直接波と遅れた波', `${at(8, 12, '直接の波', 'start', ' fl-hl')}${bar(42, 0)}${pa(W(42, 0), 'fl-ca')}${at(8, 82, '遅れた波', 'start', ' fl-hl')}${bar(112, S.d)}${bad > 0 ? box(e, 88, bad, 48, 'fl-ov') : ''}${pa(W(112, S.d), 'fl-cb')}${pa(`M${e} 146V152H${z}V146`, 'fl-w')}${at((e + z) / 2, 166, '受信側が切り出す所（有効シンボル）')}${at(X0 + 22, 182, 'GI')}${at(z - 22, 182, '同じ波形')}`);
      }
      return svg(206, 'ずらした信号との相関', `${at(8, 12, '受信した信号', 'start', ' fl-hl')}${bar(40, 0)}${pa(W(40, 0), 'fl-ca')}${at(8, 78, 'ずらした信号', 'start', ' fl-hl')}${box(X0 + S.D, 80, Math.min(GI, 336 - X0 - S.D), 48)}${pa(W(104, S.D), 'fl-cb')}${at(8, 146, '似ている度合い（GI の長さで積分）', 'start', ' fl-hl')}${gl(8, 192, 336, 192)}${pa(curve((u) => { const x = 8 + 328 * u; return [x, 192 - 36 * Math.max(-0.2, corr(x - X0, S.D))]; }, 164), 'fl-ca')}${gl(z, 150, z, 196, 'fl-now')}`);
    },
    fml: (S) => (S.m === 'gi' ? `遅れ <b>${num(us(S.d), 2)} μs</b>、GI ＝ <b>0.80 μs</b> → ${S.d <= GI + 1e-9 ? 'GI の中に収まる' : '<b>前のシンボルが入り込む</b>'}` : `有効シンボル長 ＝ <b>3.20 μs</b>、ずらした時間 ＝ <b>${num(us(S.D), 2)} μs</b>`) + eg(Q),
    say: (S) => (S.m === 'gi' ? (S.d <= GI + 1e-9 ? 'GI は終わりの部分の写し。だから遅れても、切り出した中身は同じシンボルだけで、整数周期のままだよ。' : '赤い所は、前のシンボルのはみ出し。遅れが GI より長いと、別のデータが混ざってしまうんだ。')
      : Math.abs(S.D - TU) < 1 ? 'ちょうど有効シンボル 1 つ分ずらすと、GI ともとの終わりの部分が重なる。シンボルの切れ目に山が立つよ。' : 'ずらす量が合わないと、違う波形どうしなので山が立たない。有効シンボル長ぴったりに合わせてみよう。'),
  };
}

// ---- SFN の回り込み
export const echoA = (r, phi) => 1 / Math.sqrt(1 - 2 * r * Math.cos(phi) + r * r);
export function echoFig(Q) {
  const X = (f) => 34 + 298 * f;
  return {
    own: '最初の値に戻す', s: { r: 0.5, td: 2 }, ...still, sliders: () => [range('r', '回り込み r', 0, 0.9, 0.05), range('td', '遅れ t<sub>d</sub>', 1, 6, 0.5)], fmt: (k, v) => (k === 'r' ? num(v, 2) : `${num(v, 1)} μs`),
    plot: (S) => { const m = 1 / (1 - S.r), Y = (v) => 132 - (112 * v) / Math.max(2, m); return svg(166, '回り込みがあるときの周波数特性', `${gl(34, 132, 332, 132)}${gl(34, Y(1), 332, Y(1), 'fl-tan')}${at(30, Y(1) + 4, '1', 'end')}${pa(curve((f) => [X(f), Y(echoA(S.r, PI2 * f * S.td))], 400), 'fl-ca')}${S.td >= 1.5 ? `${gl(X(0), 142, X(1 / S.td), 142, 'fl-now')}${at(X(0.5 / S.td), 158, '1／t<tspan dy="2" font-size="8">d</tspan>')}` : at(X(0.5), 158, '端から端までで 1／t<tspan dy="2" font-size="8">d</tspan>')}${S.td >= 1.5 ? at(332, 158, '1 MHz', 'end') : ''}`); },
    fml: (S) => `いちばん大きい 1／(1−r) ＝ <b>${num(1 / (1 - S.r), 2)}</b>、小さい 1／(1＋r) ＝ <b>${num(1 / (1 + S.r), 2)}</b><br>波打ちの周期 ＝ 1／t<sub>d</sub> ＝ <b>${num(1000 / S.td, 0)} kHz</b>${eg(Q)}`,
    say: (S) => (S.r > 0.75 ? '回り込みが 1 に近づくと山がとがってくる。1 になると発振してしまうよ。' : S.r < 0.03 ? '回り込みがなければ、平ら。どの周波数も同じように中継できるよ。' : '回り込みと同じ向きに重なる周波数で大きく、逆向きの周波数で小さくなる。遅れが長いほど、波打ちは細かいよ。'),
  };
}

// ---- 大気の屈折。g：屈折率の傾き（N 単位／km）。地球の丸みは 157
export const rayK = (g) => 1 / (1 + g / 157);
export function rayFig(Q) {
  const c = 74;
  return {
    own: '最初の値に戻す', s: { g: -39 }, ...still, sliders: () => [range('g', '屈折率の傾き', -240, 40, 1)], fmt: (k, v) => `${num(v, 0)} /km`,
    plot: (S) => {
      const q = -S.g / 157, X = (x) => 8 + 190 * x, hit = q > 1 ? Math.sqrt(26 / (c * (q - 1))) : 9, e = Math.min(1, hit), sl = S.g + 157;
      const mx = 288 + clamp((sl * 88) / 200, -60, 48);
      return svg(172, '電波の通り道と M 曲線', `<path class="fl-tri fl-off2" d="M8 72${curve((x) => [X(x), 72 + c * x * x], 40).replace('M', 'L')}L198 166L8 166Z"/>${pa(`M8 46H198`, 'fl-tan')}${pa(curve((x) => [X(x * e), 46 + q * c * (x * e) ** 2], 60), 'fl-ca')}${pt(8 + 4, 46, '', 4)}${at(196, 38, 'まっすぐ進んだとき', 'end')}${at(20, 156, '地球', 'start')}
        ${gl(236, 140, 340, 140)}${gl(236, 20, 236, 140)}${pa(`M288 140L${mx.toFixed(1)} 26`, 'fl-cb')}${at(232, 16, '高さ h', 'start')}${at(340, 156, 'M →', 'end')}${at(288, 170, 'M 曲線')}`);
    },
    fml: (S) => `M の傾き ＝ 屈折率の傾き＋157 ＝ ${num(S.g, 0)}＋157 ＝ <b>${num(S.g + 157, 0)} /km</b><br>${S.g > -156 ? `見かけの地球の半径 ＝ 本物の <b>${num(rayK(S.g), 2)} 倍</b>` : '電波の曲がりが、地球の丸みより<b>大きい</b>'}${note('−39 /km が標準大気。地球の丸みは大げさに描いている')}`,
    say: (S) => (S.g < -157 ? 'M が高さとともに減っている。電波が地面のほうへ戻ってきて閉じ込められる、ラジオダクトの状態だよ。' : S.g > -5 ? '上へ行っても屈折率が変わらないと、電波はまっすぐ進む。そのぶん、地面からどんどん離れていくよ。' : '上へ行くほど屈折率が小さいので、電波は地面のほうへ少し曲がる。見通しより遠くまで届くんだ。'),
  };
}
