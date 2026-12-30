// 1.73.0 解説の動く図：回路と電磁誘導（RL・RC の過渡現象・ダイオードの組み合わせ・導体棒・磁界を横切るコイル・単相インバータ）
import { ln, tx, dot, resV, resH, coilV, capV, batV, dio, sw, num, note, range, sb } from './figflow.js';
import { PI2, curve, at, gl, pa, pt, box, svg, move, n0, clamp } from './figplot.js';

const eg = (Q) => (Q.eg ? note(Q.eg) : '');
const now = (el, x, y) => { const l = el.querySelector('[data-now]'); l?.setAttribute('x1', x); l?.setAttribute('x2', x); move(el, 'q', x, y); };
const NOW = '<line class="fl-now" data-now x1="0" x2="0" y1="8" y2="106"/>';

// ---- RL 直列に直流を加える
export function rlFig(Q) {
  const V = Q.V, tau = (S) => S.L / S.R, T = 5, X = (t) => 40 + (290 * t) / T, im = V / 5, Y = (i) => 100 - (84 * i) / im;
  const calc = (S) => { const t = S.t * T, i = (V / S.R) * (1 - Math.exp(-t / tau(S))); return { t, i0: i, vl: V - S.R * i, i: { a: i }, ref: im }; };
  return {
    h: 156, aria: 'コイルと抵抗の直列回路。電流が点で流れる', period: 7, own: '最初の値に戻す', s: { R: Q.R, L: Q.L, t: 0 },
    sliders: () => [range('R', '抵抗 R', 5, 20, 1), range('L', 'コイル L', 2, 20, 1)], fmt: (k, v) => `${num(v, 0)} ${k === 'R' ? 'Ω' : 'H'}`,
    paths: () => ({ a: ['M40 140V24H290V140H40'] }),
    svg: () => `${ln('M40 78V24H92M116 24H170M198 24H290V52M290 100V140H40V85')}${batV(40, 78)}${sw('s', 92, 24)}${resH(170, 24)}${coilV(290, 52)}${tx(56, 88, `${V} V`)}${tx(104, 44, 'S', 'middle')}${tx(184, 12, 'R', 'middle')}${tx(278, 72, 'L', 'end')}${tx(278, 90, '', 'end', 'fl-l', 'vl')}${tx(184, 46, '', 'middle', 'fl-l', 'vr')}${tx(165, 132, '', 'middle', 'fl-l', 'i')}`,
    calc, sws: () => ({ s: true }), texts: (S, C) => ({ i: `${num(C.i0, 2)} A`, vl: `${num(C.vl, 1)} V`, vr: `${num(S.R * C.i0, 1)} V` }),
    fml: (S) => `時定数 ＝ L／R ＝ ${n0(S.L)}／${n0(S.R)} ＝ <b>${num(tau(S), 2)} s</b>、最終値 ＝ V／R ＝ <b>${num(V / S.R, 2)} A</b><br>t ＝ L／R で 1−1／e ＝ 0.632 倍の <b>${num(0.63212 * (V / S.R), 2)} A</b>${eg(Q)}`,
    key: (S) => (S.t * T < 0.35 * tau(S) ? 0 : S.t * T > 3 * tau(S) ? 2 : 1),
    say: (S) => ['入れた直後は電流がほぼ 0。電圧は、ほとんど全部コイルにかかっているよ。', '電流が増えるほど抵抗の電圧が増えて、コイルの分が減る。だから増え方がだんだんゆるやかになるんだ。', 'もうほとんど変わらない。コイルの電圧は 0 に近く、ただの線と同じになったよ。'][S.t * T < 0.35 * tau(S) ? 0 : S.t * T > 3 * tau(S) ? 2 : 1],
    plot: (S) => { const f = V / S.R, k = tau(S); return svg(136, '電流の時間変化', `${gl(40, 100, 330, 100)}${gl(40, Y(f), 330, Y(f), 'fl-tan')}${pa(curve((u) => [X(u * T), Y(f * (1 - Math.exp((-u * T) / k)))], 120), 'fl-ca')}${pa(`M${X(Math.min(k, T)).toFixed(1)} 100V${Y(f * (1 - Math.exp(-Math.min(k, T) / k))).toFixed(1)}`, 'fl-dl')}${NOW}${pt(0, 0, ' fl-b', 4.5, 'q')}${at(36, Y(f) + 4, 'V／R', 'end')}${at(36, 104, '0', 'end')}${at(X(Math.min(k, T)), 118, 'L／R', 'middle', ' fl-hl')}${at(330, 132, `${T} 秒`, 'end')}`); },
    live: (S, C, el) => now(el, X(C.t), Y(C.i0)),
  };
}

// ---- 電源−R1−（R2 と C の並列）。スイッチを閉じると充電、開くと R2 で放電
export const rcSteady = ({ E, R1, R2 }) => (E * R2) / (R1 + R2);
export function rcV(Q, t, on) { const v = rcSteady(Q); return on ? v * (1 - Math.exp(-t / ((Q.C * Q.R1 * Q.R2) / (Q.R1 + Q.R2)))) : v * Math.exp(-t / (Q.C * Q.R2)); }
export function rcFig(Q) {
  const { E, R1, R2, C: c } = Q, vf = rcSteady(Q), T = (S) => (S.m === 'on' ? Q.T1 ?? 5 : Q.T2 ?? 10), X = (t, S) => 40 + (290 * t) / T(S), Y = (v) => 100 - (84 * v) / (vf * 1.12);
  const calc = (S) => {
    const t = S.t * T(S), v = rcV(Q, t, S.m === 'on'), i1 = S.m === 'on' ? (E - v) / R1 : 0, i2 = v / R2;
    return { t, v, i1, i2, ic: i1 - i2, i: { a: i1, r: i2, c: i1 - i2 }, ref: E / R1 };
  };
  return {
    h: 168, aria: 'コンデンサの充電と放電。電流が点で流れる', period: 7, own: '最初に戻す', s: { m: Q.m, t: 0 },
    tabs: () => ({ k: 'm', list: [['on', 'S を閉じる（充電）'], ['off', 'S を開く（放電）']] }), onSet: (S) => { S.t = 0; },
    paths: () => ({ a: ['M190 150H40V26H190'], r: ['M190 26V150', ' fl-b'], c: ['M190 26H296V150H190'] }),
    svg: () => `${ln('M40 84V26H72M96 26H124M152 26H296V84M296 90V150H40V91M190 26V74M190 102V150')}${batV(40, 84)}${sw('s', 72, 26)}${resH(124, 26)}${resV(190, 74)}${capV(296, 84)}${dot(190, 26)}${dot(190, 150)}${tx(56, 94, `${E} V`)}${tx(84, 46, 'S', 'middle')}${tx(138, 14, `${R1} Ω`, 'middle')}${tx(180, 92, `${R2} Ω`, 'end')}${tx(280, 80, `${c} F`, 'end')}${tx(280, 98, '', 'end', 'fl-l', 'v')}${tx(138, 48, '', 'middle', 'fl-l', 'i1')}${tx(200, 122, '', 'start', 'fl-l', 'i2')}${tx(304, 122, '', 'start', 'fl-l', 'ic')}`,
    calc, sws: (S) => ({ s: S.m === 'on' }), texts: (S, C) => ({ v: `${num(C.v, 2)} V`, i1: `${num(C.i1, 1)} A`, i2: `${num(C.i2, 1)} A`, ic: `${num(C.ic, 1)} A` }),
    fml: (S) => (S.m === 'on' ? `最終値 ＝ ${E}×${R2}／(${R1}＋${R2}) ＝ <b>${n0(vf)} V</b>、時定数 ＝ (${R1} と ${R2} の並列)×${c} ＝ <b>${n0((c * R1 * R2) / (R1 + R2))} s</b><br>最初の傾き ＝ ${E}／${R1}／${c} ＝ <b>${n0(E / R1 / c)} V/s</b>` : `出だし <b>${n0(vf)} V</b>、時定数 ＝ ${R2}×${c} ＝ <b>${n0(R2 * c)} s</b>${Q.vt ? `<br>${Q.vt} V になる時間 ＝ ${n0(R2 * c)} ln(${n0(vf)}／${Q.vt}) ＝ <b>${num(R2 * c * Math.log(vf / Q.vt), 2)} s</b>` : ''}`) + eg(Q),
    key: (S) => (S.t < 0.08 ? 0 : S.t > 0.7 ? 2 : 1),
    say: (S) => { const k = S.t < 0.08 ? 0 : S.t > 0.7 ? 2 : 1; return S.m === 'on' ? [`始まりは v ＝ 0 なので、${R2} Ω には流れない。電流は全部コンデンサへ入るよ。`, `電圧が上がるほど、${R2} Ω へ流れる分が増えて、コンデンサの分が減っていくんだ。`, 'コンデンサにはもう流れない。2つの抵抗の分圧だけで決まる電圧に落ち着いたよ。'][k] : ['電源から切り離された。コンデンサにたまった分だけで流し続けるよ。', `電流はコンデンサから ${R2} Ω へ。${R1} Ω は電源と一緒に切れているので、時定数には入らないんだ。`, 'だいぶ減った。残りが少ないほど、減り方もゆるやかになるよ。'][k]; },
    plot: (S) => svg(136, 'コンデンサの電圧の時間変化', `${gl(40, 100, 330, 100)}${S.m === 'on' ? gl(40, Y(vf), 330, Y(vf), 'fl-tan') : Q.vt ? gl(40, Y(Q.vt), 330, Y(Q.vt), 'fl-tan') : ''}${pa(curve((u) => [X(u * T(S), S), Y(rcV(Q, u * T(S), S.m === 'on'))], 120), 'fl-ca')}${NOW}${pt(0, 0, ' fl-b', 4.5, 'q')}${at(36, Y(vf) + 4, n0(vf), 'end')}${S.m === 'off' && Q.vt ? at(36, Y(Q.vt) + 4, Q.vt, 'end') : ''}${at(36, 104, '0', 'end')}${at(40, 118, '0 秒')}${at(330, 118, `${T(S)} 秒`, 'end')}${at(180, 132, 'コンデンサの電圧 [V]')}`),
    live: (S, C, el) => now(el, X(C.t, S), Y(C.v)),
  };
}

// ---- 抵抗 1 kΩ と理想のダイオード・定電圧ダイオード（2 V）。単位は V・mA
export const VI = {
  rd: { v: true, f: (v) => Math.max(0, v), t: ['R と D の直列', 'D'] }, rz: { v: true, f: (v) => (v > 0 ? v : v < -2 ? v + 2 : 0), t: ['R と DZ の直列', 'DZ'] },
  pd: { f: (i) => Math.min(0, i), t: ['R と D の並列', 'D'] }, pz: { f: (i) => (i > 0 ? 0 : Math.max(-2, i)), t: ['R と DZ の並列', 'DZ'] },
  zz: { f: (i) => (i < 0 ? -4 : 0), t: ['DZ 2 つの直列', 'DZ'] },
};
export function viFig(Q) {
  const M = VI[Q.k], par = Q.k[0] === 'p', z = Q.k !== 'rd' && Q.k !== 'pd', X = (v) => 172 + 27 * v, Y = (i) => 78 - 13.5 * i;
  const vi = (x) => (M.v ? [x, M.f(x)] : [M.f(x), x]), zd = (x, y) => dio(x, y) + (z ? ln(`M${x + 6} ${y - 7}h-4M${x + 6} ${y + 7}h4`) : '');
  return {
    h: 112, aria: '抵抗とダイオードの回路。電流が点で流れる', own: '最初の値に戻す', s: { x: Q.x ?? 3 },
    sliders: () => [range('x', M.v ? '電圧 V' : '電流 I', -5, 5, 0.1)], fmt: (k, v) => `${num(v, 1)} ${M.v ? 'V' : 'mA'}`,
    paths: () => (par ? { a: ['M20 52H110'], r: ['M110 52V84H234V52'], d: ['M110 52V20H234V52', ' fl-b'], b: ['M234 52H324'] } : { a: ['M20 52H324'] }),
    svg: () => (par ? `${ln('M20 52H110V20H166M178 20H234V52H324M110 52V84H158M186 84H234V52')}${resH(158, 84)}${zd(172, 20)}${dot(110, 52)}${dot(234, 52)}${tx(172, 106, 'R ＝ 1 kΩ', 'middle')}${tx(188, 14, z ? sb('D', 'Z') : 'D')}`
      : Q.k === 'zz' ? `${ln('M20 52H124M136 52H208M220 52H324')}${zd(130, 52)}${zd(214, 52)}${tx(130, 34, sb('D', 'Z'), 'middle')}${tx(214, 34, sb('D', 'Z'), 'middle')}` : `${ln('M20 52H106M134 52H208M220 52H324')}${resH(106, 52)}${zd(214, 52)}${tx(120, 34, 'R ＝ 1 kΩ', 'middle')}${tx(214, 34, z ? sb('D', 'Z') : 'D', 'middle')}`)
      + `<circle class="fl-w fl-box" cx="17" cy="52" r="3"/><circle class="fl-w fl-box" cx="327" cy="52" r="3"/>${tx(17, 40, 'a', 'middle')}${tx(327, 40, 'b', 'middle')}`,
    calc: (S) => { const [v, i] = vi(S.x), r = par ? v : i; return { v, i0: i, i: { a: i, b: i, r, d: i - r }, ref: 5 }; },
    plot: (S, C) => {
      const zr = Q.k === 'pd' ? 'M172 10.5V78L37 145.5' : { rd: 'M37 78H172L307 10.5', rz: 'M37 118.5L118 78H172L307 10.5', pz: 'M172 10.5V78L118 105V145.5', zz: 'M172 10.5V78H64V145.5' }[Q.k];
      return svg(166, '電圧と電流の関係', `${gl(30, 78, 314, 78)}${gl(172, 6, 172, 150)}${[-4, -2, 2, 4].map((v) => at(X(v), 162, num(v, 0)) + gl(X(v), 75, X(v), 81)).join('')}${at(X(0), 162, '0')}${[-4, -2, 2, 4].map((i) => at(166, Y(i) + 4, num(i, 0), 'end')).join('')}${at(340, 74, 'V [V]', 'end')}${at(178, 12, 'I [mA]', 'start')}${pa(zr, 'fl-ca')}${pt(X(C.v), Y(C.i0), ' fl-b')}`);
    },
    fml: (S, C) => `V ＝ <b>${num(C.v, 1)} V</b>、I ＝ <b>${num(C.i0, 1)} mA</b>${note(M.v ? '' : '電流のほうを動かしている（電圧が一定のまま流れる所があるため）')}`.replace('<br><span class="fl-note"></span>', ''),
    say: (S, C) => ({
      rd: S.x > 0 ? '順方向だと、D はただの線と同じ。抵抗だけの直線 I ＝ V／R になるよ。' : '逆方向だと、D が開いて電流は流れない。電圧は全部 D が引き受けるんだ。',
      rz: S.x > 0 ? '順方向なので、ふつうのダイオードと同じ。抵抗だけの直線だよ。' : S.x >= -2 ? '−2 V までは降伏していないので、電流は 0 のままだよ。' : 'D が降伏して流れ始めた。でも直列の抵抗があるので、電流は V＋2 の分だけ直線的に増えるんだ。',
      pd: S.x > 0 ? '順方向の D が短絡になって、抵抗を素通り。いくら流しても電圧は 0 のままだよ。' : '逆方向だと D が開くので、全部が抵抗を通る。抵抗だけの直線になるんだ。',
      pz: S.x > 0 ? '順方向の D が短絡になるので、電圧は 0 のままだよ。' : S.x >= -2 ? '−2 V までは D が開いていて、抵抗だけの直線。電流は全部、抵抗を通るよ。' : '−2 V で D が降伏した。電圧はそこで止まり、増えた分の電流は全部 D を通るんだ。',
      zz: S.x > 0 ? '2 つとも順方向なので、電圧は 0 のまま流れるよ。' : S.x < 0 ? '2 つとも降伏してはじめて流れる。2＋2 ＝ 4 V 分が必要なんだ。' : '電流が 0 の間は、電圧は 0 と −4 V のあいだのどこにでもなれるよ。',
    }[Q.k]),
  };
}

// ---- 磁界の中のレールの上を動く導体棒
export function railFig(Q) {
  const f = (S) => { const e = S.v * S.B * Q.l, i = e / Q.R; return { e, i0: i, F: i * S.B * Q.l, P: e * i }; };
  return {
    h: 160, aria: 'レールの上を動く導体棒と回路の電流', period: 5, own: '最初の値に戻す', s: { v: 2, B: 1, t: 0 },
    sliders: () => [range('v', '速さ v', 0, 4, 0.2), range('B', '磁束密度 B', 0, 2, 0.1)], fmt: (k, v) => `${num(v, 1)} ${k === 'v' ? 'm/s' : 'T'}`,
    paths: () => ({ a: ['M230 26V134H50V26H230'] }),
    svg: () => `${ln('M50 66V26H320M50 94V134H320')}${resV(50, 66)}${[[100, 56], [160, 56], [100, 104], [160, 104], [290, 56], [290, 104]].map(([x, y]) => `<circle class="fl-gr2" cx="${x}" cy="${y}" r="6"/><circle class="fl-f" cx="${x}" cy="${y}" r="1.8"/>`).join('')}<path class="fl-w" style="stroke-width:5" d="M230 18V142"/>${ln('M240 80H276M270 75L276 80L270 85')}${tx(38, 84, 'R', 'end')}${tx(230, 12, 'X', 'middle')}${tx(230, 156, 'Y', 'middle')}${tx(44, 18, 'a')}${tx(44, 152, 'c')}${tx(258, 72, 'F', 'middle')}${tx(130, 84, '', 'middle', 'fl-l', 'i')}`,
    calc: (S) => { const c = f(S); return { ...c, i: { a: c.i0 }, ref: (4 * 2 * Q.l) / Q.R / 2 }; }, texts: (S, C) => ({ i: `${num(C.i0, 2)} A` }),
    fml: (S, C) => `起電力 vBl ＝ <b>${num(C.e, 2)} V</b>、I ＝ vBl／R ＝ <b>${num(C.i0, 2)} A</b><br>F ＝ IBl ＝ vB²l²／R ＝ <b>${num(C.F, 2)} N</b>、Fv ＝ RI² ＝ <b>${num(C.P, 2)} W</b>${eg(Q)}`,
    say: (S, C) => (C.i0 < 1e-9 ? '動いていないか、磁界がないと、起電力は出ない。電流も力も 0 だよ。' : '電流は棒を X→Y、抵抗を c→a と回る。磁界から受ける力は左向き（ブレーキ）なので、同じ大きさで引き続けないと止まってしまうんだ。引く仕事は、全部抵抗の熱になるよ。'),
    plot: (S) => { const m = (v, B) => (v * B * B * Q.l ** 2) / Q.R, X = (v) => 40 + 72 * v, top = m(4, 2), Y = (F) => 84 - (70 * F) / top; return svg(116, '速さと引く力の関係', `${gl(40, 84, 330, 84)}${gl(40, 10, 40, 84)}${pa(`M40 84L${X(4)} ${Y(m(4, S.B)).toFixed(1)}`, 'fl-ca')}${pt(X(S.v), Y(m(S.v, S.B)), ' fl-b')}${[0, 1, 2, 3, 4].map((v) => at(X(v), 98, v)).join('')}${at(46, 14, '引く力 F [N]', 'start')}${at(334, 113, '速さ v [m/s]', 'end')}`); },
  };
}

// ---- 一様な磁界を横切る正方形のコイル。a：1 辺（＝1）、磁界は x ＝ x0〜x0＋w
export function loopEmf(x, x0, w) { const f = (y) => clamp(Math.min(y, x0 + w) - Math.max(y - 1, x0), 0, 1); return { phi: f(x), e: x > x0 && x < x0 + 1 ? 1 : x > x0 + w && x < x0 + w + 1 ? -1 : 0 }; }
export function loopFig(Q) {
  const x0 = Q.x0 ?? 1, w = Q.w ?? 2, L = x0 + w + 2, U = 300 / (L + 1), X = (x) => 22 + U * (x + 1), sg = Q.neg ? -1 : 1, TX = (x) => 40 + (290 * x) / L;
  const tk = [x0, x0 + 1, x0 + w, x0 + w + 1], nm = Q.neg ? ['a／v', '2a／v', '3a／v', '4a／v'] : ['t₁', 't₂', 't₃', 't₄'];
  const cw = (C) => (C.e > 0) === !!Q.neg; // ⊙ の磁束が増えるときは時計回り、⊗ なら反時計回り
  return {
    own: '最初に戻す', period: 7, s: { t: 0, v: 1 }, sliders: () => [range('v', '速さ v', 0.5, 2, 0.1)], fmt: (k, v) => `${num(v, 1)} 倍`,
    calc: (S) => { const x = S.t * L; return { i: {}, ref: 1, x, ...loopEmf(x, x0, w) }; }, paths: () => ({}), key: (S, C) => `${C.e}${C.phi > 0.999}${C.x > x0 + 1}`,
    plot: (S, C) => {
      const wv = (f, y0, h) => curve((u) => [TX(u * L), y0 - h * f(u * L)], 580), e = (x) => (sg * loopEmf(x, x0, w).e * S.v) / 2;
      return svg(272, '磁界を横切るコイルと、磁束・起電力', `${box(X(x0), 8, U * w, 84)}${at(X(x0 + w / 2), 20, '磁界')}${[0.25, 0.75].map((q) => `<circle class="fl-gr2" cx="${X(x0 + w * q)}" cy="80" r="5"/>${Q.neg ? `<circle class="fl-f" cx="${X(x0 + w * q)}" cy="80" r="1.6"/>` : pa(`M${X(x0 + w * q) - 3.5} 76.5l7 7m0 -7l-7 7`, 'fl-gr2')}`).join('')}<g data-g><rect class="fl-w" x="0" y="${50 - U / 2}" width="${U}" height="${U}" style="stroke-width:3"/>${C.e ? `<path class="fl-vec fl-b" d="${cw(C) ? `M${U * 0.72} ${50 - U * 0.24}A${U * 0.3} ${U * 0.3} 0 1 1 ${U * 0.28} ${50 - U * 0.24}M${U * 0.72} ${50 - U * 0.24}` : `M${U * 0.28} ${50 - U * 0.24}A${U * 0.3} ${U * 0.3} 0 1 0 ${U * 0.72} ${50 - U * 0.24}`}"/>${cw(C) ? pa(`M${U * 0.28 - 5} ${50 - U * 0.24 + 7}L${U * 0.28} ${50 - U * 0.24}L${U * 0.28 + 7} ${50 - U * 0.24 + 5}`, 'fl-vec fl-b') : pa(`M${U * 0.72 + 5} ${50 - U * 0.24 + 7}L${U * 0.72} ${50 - U * 0.24}L${U * 0.72 - 7} ${50 - U * 0.24 + 5}`, 'fl-vec fl-b')}` : ''}</g>
        ${at(8, 112, 'コイルを貫く磁束', 'start', ' fl-hl')}${gl(40, 156, 332, 156)}${pa(wv((x) => loopEmf(x, x0, w).phi, 156, 32), 'fl-ca')}${at(2, 178, '起電力', 'start', ' fl-hl')}${gl(40, 220, 332, 220)}${pa(wv(e, 220, 32), 'fl-cb')}${tk.map((x, k) => at(TX(x), 268, nm[k])).join('')}<line class="fl-now" data-now x1="0" x2="0" y1="118" y2="254"/>${pt(0, 0, '', 4.5, 'f')}${pt(0, 0, ' fl-b', 4.5, 'q')}`);
    },
    live: (S, C, el) => { el.querySelector('[data-g]')?.setAttribute('transform', `translate(${X(C.x - 1).toFixed(1)} 0)`); now(el, TX(C.x), 220 - (32 * sg * C.e * S.v) / 2); move(el, 'f', TX(C.x), 156 - 32 * C.phi); },
    fml: (S, C) => `起電力の大きさ ＝ 磁束の変わる速さ ＝ <b>${C.e ? 'Blv' : '0'}</b>${C.e && S.v !== 1 ? `（速さ ${num(S.v, 1)} 倍なら ${num(S.v, 1)} 倍）` : ''}${Q.neg ? `<br>磁界から受ける力 ＝ <b>${C.e ? '左向き（ブレーキ）' : '0'}</b>` : ''}${eg(Q)}`,
    say: (S, C) => (C.e > 0 ? '入っていく途中。貫く磁束が一定の速さで増えるので、起電力は一定。電流は、増えるのをじゃまする向きに流れるよ。' : C.e < 0 ? '出ていく途中。磁束が減るので、起電力の向きが逆になる。今度は減るのをじゃまするんだ。' : C.phi > 0.99 ? '全体が磁界の中。動いていても、貫く磁束は変わらないので、起電力は 0 だよ。' : 'まだ磁界の外。磁束がないので、何も起きないよ。'),
  };
}

// ---- 単相フルブリッジ。負荷は RL 直列、時定数 τ（周期 T が 1）
export function hbI(p, tau) { // 定常の負荷電流（E／R を 1）。p：0〜1
  const m = Math.tanh(0.25 / tau), q = p < 0.5 ? p : p - 0.5, i = 1 - (1 + m) * Math.exp(-q / tau);
  return p < 0.5 ? i : -i;
}
export function hbFig(Q) {
  const X = [96, 176], ya = 70, yb = 100, TX = (p) => 40 + 146 * p;
  const calc = (S) => {
    const i = hbI(S.t, S.tau), up = S.t < 0.5, dc = up ? i : -i, a = Math.abs(i), pos = dc >= 0, r = { q1: 0, q2: 0, q3: 0, q4: 0, d1: 0, d2: 0, d3: 0, d4: 0 };
    if (up) { if (pos) r.q1 = r.q4 = a; else r.d1 = r.d4 = a; } else if (pos) r.q3 = r.q2 = a; else r.d3 = r.d2 = a;
    return { i0: i, dc, up, pos, i: { ...r, p: dc, n: dc, l: i, pq: up ? 0 : dc, nq: up ? dc : 0 }, ref: 1 };
  };
  const el1 = (k, x, y) => `${sw(`q${k}`, x, y, true)}${dio(x + 30, y + 12, 'u')}${ln(`M${x} ${y}h30V${y + 5}M${x + 30} ${y + 18}V${y + 24}H${x}`)}${tx(x - 14, y + 16, `S<tspan dy="3" font-size="8.5">${k}</tspan>`, 'end')}${tx(x + 40, y + 16, `D<tspan dy="3" font-size="8.5">${k}</tspan>`)}`;
  const D = (x, y0, y1, y) => `M${x} ${y1}V${y + 24}H${x + 30}V${y}H${x}V${y0}`;
  return {
    h: 216, aria: '単相インバータと誘導性の負荷。電流が点で流れる', period: 8, own: '最初の値に戻す', s: { tau: 0.25, t: 0 }, sliders: () => [range('tau', '負荷の時定数', 0.02, 0.6, 0.01)], fmt: (k, v) => `${num(v, 2)}T`,
    paths: () => ({
      p: ['M24 100V14H96'], pq: ['M96 14H176'], n: ['M96 202H24V100'], nq: ['M176 202H96'],
      q1: [`M96 14V${ya}`], q2: [`M96 ${ya}V202`], q3: [`M176 14V${yb}`], q4: [`M176 ${yb}V202`],
      d1: [D(96, 14, ya, 32), ' fl-b'], d2: [D(96, ya, 202, 150), ' fl-b'], d3: [D(176, 14, yb, 32), ' fl-b'], d4: [D(176, yb, 202, 150), ' fl-b'],
      l: [`M96 ${ya}H318V146H258V${yb}H176`],
    }),
    svg: () => `${ln(`M24 96V14H176M24 103V202H176M96 14V32M96 56V150M96 174V202M176 14V32M176 56V150M176 174V202M96 ${ya}H318V76M318 104V108M318 136V146H258V${yb}H176`)}${batV(24, 96)}${tx(34, 90, 'E')}${el1(1, 96, 32)}${el1(3, 176, 32)}${el1(2, 96, 150)}${el1(4, 176, 150)}${coilV(318, 76, 28, 3)}${resV(318, 108)}${tx(308, 92, 'L', 'end')}${tx(308, 126, 'R', 'end')}${dot(96, ya)}${dot(176, yb)}${tx(336, 60, '', 'end', 'fl-l', 'i')}`,
    calc, sws: (S, C) => ({ q1: C.up, q4: C.up, q2: !C.up, q3: !C.up }), texts: (S, C) => ({ i: `負荷 ${num(C.i0, 2)}` }),
    cap: (S, C) => `${C.up ? 'S₁・S₄' : 'S₂・S₃'} がオン。電流が流れているのは ${C.up ? (C.pos ? 'S₁ と S₄' : 'D₁ と D₄') : C.pos ? 'S₂ と S₃' : 'D₂ と D₃'}`,
    key: (S, C) => `${C.up}${C.pos}`,
    fml: (S) => { const m = Math.tanh(0.25 / S.tau); return `切り替えの瞬間の負荷電流 ＝ <b>±${num(m, 2)} E／R</b><br>電流の向きが変わるまで ＝ τ ln(1＋${num(m, 2)}) ＝ <b>${num(S.tau * Math.log(1 + m), 3)}T</b>${eg(Q)}`; },
    say: (S, C) => (C.pos ? 'オンの IGBT を通って、電源から負荷へ流れている。直流側の電流は正だよ。' : '切り替えた直後。コイルのせいで電流はまだ前の向き。IGBT は逆向きに流せないので、ダイオードを通って電源へ戻るんだ。'),
    plot: (S) => {
      const W = (f, y) => curve((u) => [TX(u * 2), y - 26 * f((u * 2) % 1)], 580);
      return svg(172, '電圧と電流の波形', `${[34, 88, 142].map((y) => gl(40, y, 332, y)).join('')}${pa(W((p) => (p < 0.5 ? 0.8 : -0.8), 34), 'fl-gr2')}${pa(W((p) => hbI(p, S.tau), 88), 'fl-ca')}${pa(W((p) => (p < 0.5 ? 1 : -1) * hbI(p, S.tau), 142), 'fl-cb')}${at(2, 24, '負荷の', 'start')}${at(2, 38, '電圧', 'start')}${at(2, 78, '負荷の', 'start')}${at(2, 92, '電流', 'start')}${at(2, 132, '直流側', 'start')}${at(2, 146, 'の電流', 'start')}<line class="fl-now" data-now x1="0" x2="0" y1="6" y2="168"/>${pt(0, 0, ' fl-b', 4.5, 'q')}`);
    },
    live: (S, C, el) => now(el, TX(S.t), 142 - 26 * C.dc),
  };
}
