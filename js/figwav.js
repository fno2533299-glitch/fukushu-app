// 1.78.0 解説の動く図：電波の伝わり方（変位電流・偏波・減衰と表皮の深さ・斜めの境界・垂直の境界・平面波・大地の反射・電離層・フリスの公式）
import { ln, tx, sb, num, note, range } from './figflow.js';
import { PI2, curve, at, gl, pa, pt, box, svg, n0, clamp, cx, memo } from './figplot.js';
import { len, freq, sci } from './figant.js';

const eg = (Q) => (Q.eg ? note(Q.eg) : '');
const still = { calc: () => ({ i: {}, ref: 1 }), paths: () => ({}) };
const deg = Math.PI / 180, E0 = 8.854e-12, U0 = 4e-7 * Math.PI;
const set = (el, k, d) => el.querySelector(`[data-v="${k}"]`)?.setAttribute('d', d);
const srcAc = (x, y) => `<circle class="fl-w fl-box" cx="${x}" cy="${y}" r="11"/><path class="fl-w" d="M${x - 6} ${y}q3 -7 6 0t6 0"/>`;

// ---- 変位電流。m：'c' 真空のコンデンサ・'s' 電気を通す物質（海水）をはさんだとき
export const lossR = (sg, er, f) => sg / (PI2 * f * er * E0);
export function dispFig(Q) {
  const sea = Q.m === 's', a = (S) => { const r = lossR(Q.sg, Q.er, 10 ** S.lf); return { r, c: Math.min(1, r), d: Math.min(1, 1 / r) }; };
  return {
    h: 150, aria: 'コンデンサを含む回路。電線の電流と、すき間の変位電流', own: '最初の値に戻す', period: 3.6, s: sea ? { lf: Math.log10(Q.f), t: 0 } : { f: 1, t: 0 },
    sliders: () => [sea ? range('lf', '周波数', 5, 11, 0.05) : range('f', '周波数', 0.4, 2, 0.1)], fmt: (k, v) => (k === 'lf' ? (v < 6 ? `${num(10 ** (v - 3), 0)} kHz` : freq(10 ** v)) : `${num(v, 1)} 倍`),
    paths: () => (sea ? { w: ['M224 60H296V126H48V60H120'], c: ['M120 42H224'], d: ['M120 80H224', ' fl-b'] } : { w: ['M202 60H296V126H48V60H142'], d1: ['M142 34H202', ' fl-b'], d2: ['M142 60H202', ' fl-b'], d3: ['M142 86H202', ' fl-b'] }),
    svg: () => { const [l, r] = sea ? [120, 224] : [142, 202]; return `${sea ? box(l, 14, r - l, 92, 'fl-area') : ''}${ln(`M${l} 60H48V83M48 105V126H296V60H${r}`)}${srcAc(48, 94)}<path class="fl-w" style="stroke-width:4" d="M${l} 14V106M${r} 14V106"/>${sea ? tx(172, 34, '伝導電流 σE', 'middle') + tx(172, 100, '変位電流 ε∂E／∂t', 'middle') : `<ellipse class="fl-gr2" cx="94" cy="60" rx="7" ry="24"/><ellipse class="fl-gr2" cx="172" cy="60" rx="11" ry="54"/>${tx(94, 28, '磁界', 'middle')}${tx(172, 146, '電線：電荷が流れる　すき間：電束が変化する', 'middle', 'fl-l2')}${tx(130, 24, '', 'middle', 'fl-l', 'q')}${tx(214, 24, '', 'middle', 'fl-l', 'p')}`}`; },
    calc: (S) => { const w = PI2 * S.t, c = Math.cos(w), s = Math.sin(w); if (sea) { const k = a(S); return { w, i: { w: k.c * c - k.d * s, c: k.c * c, d: -k.d * s }, ref: 1.1 }; } const i = S.f * c; return { w, s, i: { w: i, d1: i * 0.6, d2: i * 0.6, d3: i * 0.6 }, ref: 2 }; },
    texts: (S, C) => (sea ? {} : { q: Math.abs(C.s) < 0.15 ? '0' : C.s > 0 ? '＋' : '−', p: Math.abs(C.s) < 0.15 ? '0' : C.s > 0 ? '−' : '＋' }),
    plot: (S) => {
      if (sea) { const X = (l) => 44 + 47 * (l - 5), Y = (r) => 66 - 13 * Math.log10(r), r = a(S).r; return svg(142, '伝導電流と変位電流の比', `${[5, 6, 7, 8, 9, 10, 11].map((l) => gl(X(l), 8, X(l), 116) + at(X(l), 130, { 5: '100 kHz', 7: '10 MHz', 9: '1 GHz', 11: '100 GHz' }[l] || '', l === 11 ? 'end' : 'middle')).join('')}${gl(44, Y(1), 326, Y(1), 'fl-tan')}${at(40, Y(1) + 4, '1', 'end')}${at(40, Y(1000) + 4, '1000', 'end')}${pa(`M${X(5)} ${Y(lossR(Q.sg, Q.er, 1e5))}L${X(11)} ${Y(lossR(Q.sg, Q.er, 1e11))}`, 'fl-ca')}${pt(X(S.lf), Y(r), ' fl-b')}`); }
      const X = (u) => 30 + 300 * u; return svg(96, '電束と電流の波形', `${gl(30, 44, 330, 44)}${pa(curve((u) => [X(u), 44 - 32 * Math.sin(PI2 * u)], 80), 'fl-tan')}${pa(curve((u) => [X(u), 44 - 18 * S.f * Math.cos(PI2 * u)], 80), 'fl-cb')}<path class="fl-now" data-v="n"/>${at(30, 92, '点線：電束密度 D　赤：変位電流 ∂D／∂t', 'start')}`);
    },
    live: (S, C, el) => { if (!sea) set(el, 'n', `M${(30 + 300 * S.t).toFixed(1)} 6V82`); },
    fml: (S) => {
      if (!sea) return `電線の電流 ＝ すき間の変位電流（いつも同じ大きさ）<br>大きさは変化の速さに比例 → 周波数 ${num(S.f, 1)} 倍なら電流も <b>${num(S.f, 1)} 倍</b>${eg(Q)}`;
      const r = a(S).r; return `σ／(ωε) ＝ <b>${r >= 100 ? num(r, 0) : n0(r, r < 0.1 ? 4 : 2)}</b>（伝導電流 ÷ 変位電流）${eg(Q)}`;
    },
    say: (S) => { if (!sea) return 'すき間を電荷は通らない。それでも電束が変化しているので、電線のまわりと同じように磁界ができるんだ。赤い波は、D がいちばん急に変わる所で最大だよ。'; const r = a(S).r; return r > 20 ? '伝導電流がずっと大きい。金属の仲間として、良導体の式を使ってよい所だよ。' : r < 0.05 ? '変位電流のほうがずっと大きい。もう、ほぼ誘電体としてふるまうよ。' : '2 つが同じくらいの大きさ。良導体とも誘電体とも言えない、近似の使えない所だよ。'; },
  };
}

// ---- 偏波。E_x ＝ a cosωt、E_y ＝ b cos(ωt−δ)。画面の手前へ進んでくる波を見る
export const polAmp = (s) => [Math.min(1, 2 - 2 * s), Math.min(1, 2 * s)];
export function polName(s, d) {
  const [a, b] = polAmp(s), q = Math.abs(d);
  if (b < 0.03) return '水平偏波'; if (a < 0.03) return '垂直偏波';
  if (q < 3 || q > 177) return '斜めの直線偏波';
  return `${d > 0 ? '右旋' : '左旋'}${Math.abs(a - b) < 0.05 && Math.abs(q - 90) < 3 ? '円' : 'だ円'}偏波`;
}
export function polFig(Q) {
  const e = (S, w) => { const [a, b] = polAmp(S.s); return [a * Math.cos(w), b * Math.cos(w - S.d * deg)]; }, R = 64, X = (u) => 204 + 130 * u;
  return {
    own: '最初の値に戻す', period: 4, s: { s: Q.s ?? 0.5, d: Q.d ?? 90, t: 0 }, ...still, sliders: () => [range('d', '縦の遅れ', -180, 180, 5), range('s', '横と縦の強さ', 0, 1, 0.05)],
    fmt: (k, v) => (k === 'd' ? `${num(v, 0)}°` : polAmp(v).map((x) => num(x, 1)).join('：')),
    plot: (S) => svg(186, '電界の矢印の先がえがく形', `${gl(12, 90, 172, 90)}${gl(92, 12, 92, 168)}${pa(`${curve((q) => { const [x, y] = e(S, PI2 * q); return [92 + R * x, 90 - R * y]; }, 90)}Z`, 'fl-dl')}<path class="fl-ca" data-v="x"/><path class="fl-cb" data-v="y"/><path class="fl-w" style="stroke-width:3" data-v="e"/>${at(174, 86, 'x')}${at(100, 14, 'y', 'start')}${gl(204, 48, 334, 48)}${gl(204, 134, 334, 134)}${pa(curve((q) => [X(q), 48 - 28 * e(S, PI2 * q)[0]], 60), 'fl-ca')}${pa(curve((q) => [X(q), 134 - 28 * e(S, PI2 * q)[1]], 60), 'fl-cb')}<path class="fl-now" data-v="n"/>${at(204, 12, '横 E<tspan dy="2" font-size="8">x</tspan>', 'start', ' fl-hl')}${at(204, 98, '縦 E<tspan dy="2" font-size="8">y</tspan>', 'start', ' fl-hl')}${at(92, 182, '手前へ進んでくる波を見た図')}`),
    live: (S, C, el) => { const [x, y] = e(S, PI2 * S.t), a = (92 + R * x).toFixed(1), b = (90 - R * y).toFixed(1); set(el, 'x', `M92 90H${a}`); set(el, 'y', `M${a} 90V${b}`); set(el, 'e', `M92 90L${a} ${b}`); set(el, 'n', `M${X(S.t).toFixed(1)} 16V164`); },
    fml: (S) => `位相差 <b>${num(Math.abs(S.d), 0)}°</b> → <b>${polName(S.s, S.d)}</b>${Q.q ? `<br>進む向きに ${n0(Math.abs(S.d) / 360, 3)} 波長ずらすと、位相差は 360°×${n0(Math.abs(S.d) / 360, 3)} ＝ ${num(Math.abs(S.d), 0)}°` : ''}${eg(Q)}`,
    say: (S) => { const n = polName(S.s, S.d); return n.includes('円') && !n.includes('だ') ? (S.d > 0 ? '横が最大のとき縦は 0、次に縦が最大。矢印の長さが変わらないまま、x から y へ回るよ。' : '今度は y のマイナス側へ回る。遅れと進みを入れかえると、回る向きが逆になるんだ。') : n.includes('だ円') ? '位相差が 90° でないか、強さがそろっていないので、つぶれた円になるよ。' : n.startsWith('斜め') ? '縦と横が同時に大きくなって、同時に 0 になる。だから斜めの線の上を往復するだけだよ。' : '片方しかないので、位相差に関係なく直線の上を往復するよ。電界の向きが、そのまま偏波の名前になるんだ。'; },
  };
}

// ---- 減りながら進む波。表皮の深さ、または α・β
export const skinD = (f, sg) => 1 / Math.sqrt(Math.PI * f * U0 * sg);
const um = (d) => (d < 1e-3 ? `${num(d * 1e6, 2)} μm` : len(d));
export function skinFig(Q) {
  const g = Q.m === 'g', sg = Q.sg ?? 5.8e7, f0 = Q.f ?? 1e8, l0 = Math.log10(f0), D0 = g ? 1 : skinD(f0, sg), X = (z) => 34 + 296 * z, Y = (v) => 66 - 52 * v;
  const p = (S) => (g ? { al: S.a, be: S.b } : (() => { const d = skinD(10 ** S.lf, sg * (S.sg ?? 1)); return { d, al: (5 * D0) / d, be: (5 * D0) / d }; })());
  return {
    own: '最初の値に戻す', period: 3, s: g ? { a: 1.2, b: 14, t: 0 } : { lf: l0, z: Q.z ?? 1, ...(Q.sig ? { sg: 1 } : {}), t: 0 }, ...still,
    sliders: () => (g ? [range('a', '減衰定数 α', 0, 4, 0.1), range('b', '位相定数 β', 4, 30, 1)] : [range('lf', '周波数', l0 - 0.6, l0 + 1.2, 0.02), Q.sig ? range('sg', '導電率 σ', 0.2, 2, 0.1) : range('z', '見る深さ', 0, 5, 0.1)]),
    fmt: (k, v) => (k === 'lf' ? freq(10 ** v) : k === 'z' ? `δ の ${num(v, 1)} 倍` : k === 'sg' ? `${num(v, 1)} 倍` : num(v, k === 'a' ? 1 : 0)),
    plot: (S) => { const q = p(S), z = g ? null : ((S.z ?? 1) * q.d) / (5 * D0); return svg(146, '減りながら進む波', `${box(34, 8, 302, 116, 'fl-area')}${gl(34, 66, 336, 66)}${pa(curve((u) => [X(u), Y(Math.exp(-q.al * u))], 90), 'fl-tan')}${pa(curve((u) => [X(u), Y(-Math.exp(-q.al * u))], 90), 'fl-tan')}<path class="fl-ca" data-v="w"/>${gl(34, 8, 34, 124, 'fl-w')}${z !== null && z <= 1 ? gl(X(z), 8, X(z), 124, 'fl-now') + pt(X(z), Y(Math.exp(-(S.z ?? 1))), ' fl-b') : ''}${at(34, 140, '表面', 'start')}${at(336, 140, g ? '進む向き z →' : `深さ ${um(5 * D0)}`, 'end')}`); },
    live: (S, C, el) => { const q = p(S); set(el, 'w', curve((u) => [X(u), Y(Math.exp(-q.al * u) * Math.cos(PI2 * S.t - q.be * u))], 160)); },
    fml: (S) => {
      if (g) return `波 ＝ E<sub>0</sub>e<sup>−αz</sup>（点線：大きさ）× cos(ωt−βz)（青：山と谷）<br>図の端まで行くと、大きさは <b>${num(Math.exp(-S.a), 2)} 倍</b>、波長 2π／β は図の幅の <b>${num(PI2 / S.b, 2)} 倍</b>${eg(Q)}`;
      const d = p(S).d; return `δ ＝ 1／√(πfμσ) ＝ <b>${um(d)}</b>${Q.sig ? '（ここで表面の 37 %）' : `<br>深さ ${um(S.z * d)} で、振幅は e<sup>−${num(S.z, 1)}</sup> ＝ <b>${num(Math.exp(-S.z), 3)} 倍</b>（${num(-8.686 * S.z, 1)} dB）`}${eg(Q)}`;
    },
    say: (S) => (g ? (S.a < 0.05 ? 'α ＝ 0 なら、点線が平ら。大きさはそのままで、どこまでも進んでいくよ。' : 'α を変えると減り方だけ、β を変えると波の細かさだけが変わる。役目がきれいに分かれているんだ。') : 10 ** S.lf > f0 * 1.05 ? '周波数を上げると、もっと表面にへばりつく。4 倍で深さは半分だよ。' : 10 ** S.lf < f0 * 0.95 ? '周波数を下げると、奥までもぐれるようになるよ。' : Q.sig ? (S.sg < 0.95 ? '電気を通しにくいと、打ち消す電流が弱くなって、奥までもぐるよ。' : '点の所が表皮の深さ。σ や f を大きくすると、浅いほうへ動くよ。') : Math.abs(S.z - 1) < 0.05 ? '表皮の深さは「0 になる深さ」ではなく、表面の 1／e（約 37 %）になる深さだよ。' : '深さが δ だけ増えるたびに、振幅は 1／e 倍、約 8.7 dB ずつ減るんだ。'),
  };
}

// ---- 斜めに入る平面波（スネル・フレネル）
export function snell(e1, e2, a) {
  const n1 = Math.sqrt(e1), n2 = Math.sqrt(e2), s = (n1 / n2) * Math.sin(a * deg), c = Math.cos(a * deg);
  if (s >= 1) return { s, tot: true, te: 1, tm: 1 };
  const t = Math.sqrt(1 - s * s);
  return { s, th: Math.asin(s) / deg, te: (n1 * c - n2 * t) / (n1 * c + n2 * t), tm: Math.abs((n2 * c - n1 * t) / (n2 * c + n1 * t)) };
}
export function snellFig(Q) {
  const O = [172, 90], ray = (a, up, dir, w, c = '') => { const s = Math.sin(a * deg), k = Math.cos(a * deg), P = (r) => [O[0] + dir * r * s, O[1] + (up ? -1 : 1) * r * k]; return { P, s, k, d: w > 0.004 ? `<path class="fl-vec${c}" style="stroke-width:${(1 + 6 * w).toFixed(1)}" d="M${P(4).map((v) => v.toFixed(1))}L${P(84).map((v) => v.toFixed(1))}"/>` : '' }; };
  const mark = (r, te, dir, up, w) => (w < 0.004 ? '' : [32, 54, 74].map((q) => { const [x, y] = r.P(q), a = 8 * r.k, b = 8 * r.s * dir * (up ? 1 : -1); return te ? `<circle class="fl-w fl-box" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.4"/><circle class="fl-f" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.5"/>` : `<path class="fl-w" d="M${(x - a).toFixed(1)} ${(y - b).toFixed(1)}L${(x + a).toFixed(1)} ${(y + b).toFixed(1)}"/>`; }).join(''));
  return {
    own: '最初の値に戻す', s: { m: Q.m || 'te', a: Q.a ?? 30, e1: Q.e1 ?? 1, e2: Q.e2 ?? 4 }, ...still, tabs: () => ({ k: 'm', list: [['te', 'TE（電界は紙に垂直）'], ['tm', 'TM（電界は紙の面内）']] }),
    sliders: () => [range('a', '入射角 θ<sub>i</sub>', 0, 88, 1), range('e1', '上の ε<sub>r1</sub>', 1, 9, 0.1), range('e2', '下の ε<sub>r2</sub>', 1, 9, 0.1)], fmt: (k, v) => (k === 'a' ? `${num(v, 0)}°` : num(v, 1)),
    plot: (S) => {
      const r = snell(S.e1, S.e2, S.a), te = S.m === 'te', R = r[S.m] ** 2, i = ray(S.a, 1, -1, 1), b = ray(S.a, 1, 1, R, ' fl-b'), t = r.tot ? null : ray(r.th, 0, 1, 1 - R), X = (a) => 40 + (290 * a) / 90, Y = (p) => 282 - 66 * p, C = (k, c) => pa(curve((q) => [X(90 * q), Y(snell(S.e1, S.e2, 90 * q)[k] ** 2)], 180), c);
      return svg(302, '境界での反射と屈折', `${box(4, 90, 336, 88, 'fl-area')}${gl(4, 90, 340, 90, 'fl-w')}${gl(172, 4, 172, 176, 'fl-now')}${i.d}${b.d}${t?.d || ''}${mark(i, te, -1, 1, 1)}${mark(b, te, 1, 1, R)}${t ? mark(t, te, 1, 0, 1 - R) : ''}${at(8, 84, '入射', 'start', ' fl-hl')}${at(336, 84, '反射', 'end', ' fl-hl')}${at(8, 172, r.tot ? '屈折波なし（全反射）' : '屈折', 'start', ' fl-hl')}
        ${at(40, 206, '反射される電力の割合', 'start', ' fl-hl')}${gl(40, 282, 330, 282)}${gl(40, 216, 330, 216)}${at(36, 220, '100 %', 'end')}${at(36, 286, '0', 'end')}${C('te', 'fl-ca')}${C('tm', 'fl-cb')}${gl(X(S.a), 212, X(S.a), 282, 'fl-now')}${pt(X(S.a), Y(R), te ? '' : ' fl-b')}${[0, 30, 60, 90].map((a) => at(X(a), 297, `${a}°`)).join('')}`);
    },
    cap: () => '線の太さは電力。グラフは青が TE、赤が TM',
    fml: (S) => { const r = snell(S.e1, S.e2, S.a), te = S.m === 'te', v = r[S.m]; return `sinθ<sub>t</sub> ＝ √(${n0(S.e1)}／${n0(S.e2)})×sin ${num(S.a, 0)}° ＝ <b>${num(r.s, 3)}</b>${r.tot ? ' → 1 以上なので<b>全反射</b>' : ` → θ<sub>t</sub> ＝ <b>${num(r.th, 1)}°</b><br>電界の反射係数 ${te ? 'R<sub>TE</sub>' : '|R<sub>TM</sub>|'} ＝ <b>${num(v, 2)}</b>、反射する電力 <b>${num(100 * v * v, 1)} %</b>`}<br>ブルースター角 tan<sup>−1</sup>√(${n0(S.e2)}／${n0(S.e1)}) ＝ <b>${num(Math.atan(Math.sqrt(S.e2 / S.e1)) / deg, 1)}°</b>${S.e1 > S.e2 ? `、臨界角 <b>${num(Math.asin(Math.sqrt(S.e2 / S.e1)) / deg, 1)}°</b>` : ''}${eg(Q)}`; },
    say: (S) => { const r = snell(S.e1, S.e2, S.a), b = Math.abs(S.a - Math.atan(Math.sqrt(S.e2 / S.e1)) / deg) < 1; return r.tot ? '屈折した波が寝ころびきって、もう外へ出られない。全部はね返っているよ。' : Math.abs(S.e1 - S.e2) < 0.05 ? '同じ物質なら境目がないのと同じ。まっすぐ進んで、反射もしないよ。' : b && S.m === 'tm' ? 'ブルースター角だよ。反射の線が消えて、全部が下へ入った。反射と屈折の向きがちょうど直角なんだ。' : b ? '同じ角度でも、TE なら反射が残る。だから反射した光は、電界が面に平行なものばかりになるよ。' : S.e2 > S.e1 ? '誘電率の大きいほうでは、法線（点線）に近づくように曲がるよ。' : '誘電率の小さいほうへ出るときは、法線から離れるように曲がる。もう少し傾けると全反射だよ。'; },
  };
}

// ---- 誘電体の面に垂直に当たる波
export const bndR = (e) => (1 - Math.sqrt(e)) / (1 + Math.sqrt(e));
export function bndFig(Q) {
  const l = 84, Y = (v) => 74 - 30 * v;
  return {
    own: '最初の値に戻す', period: 2.4, s: { e: Q.e ?? 4, t: 0 }, ...still, sliders: () => [range('e', '比誘電率 ε<sub>r</sub>', 1, 16, 0.1)], fmt: (k, v) => num(v, 1),
    plot: (S) => `${svg(158, '境界での反射と透過', `${box(172, 6, 166, 126, 'fl-area')}${gl(6, 74, 338, 74)}${gl(172, 6, 172, 132, 'fl-w')}<path class="fl-dl" data-v="f"/><path class="fl-cb" data-v="r"/><path class="fl-ca" data-v="s"/>${gl(20, 142, 20 + l, 142, 'fl-now')}${gl(180, 142, 180 + l / Math.sqrt(S.e), 142, 'fl-now')}${at(20, 155, '空気中の 1 波長', 'start')}${at(180, 155, '誘電体の中の 1 波長', 'start')}`)}`,
    live: (S, C, el) => { const w = PI2 * S.t, R = bndR(S.e), k = PI2 / l, f = (x) => Math.cos(w - k * x), r = (x) => R * Math.cos(w + k * x), X = (q) => -166 + 166 * q, c = (g) => curve((q) => [172 + X(q), Y(g(X(q)))], 100); set(el, 'f', c(f)); set(el, 'r', c(r)); set(el, 's', c((x) => f(x) + r(x)) + curve((q) => [172 + 166 * q, Y((1 + R) * Math.cos(w - k * Math.sqrt(S.e) * 166 * q))], 160)); },
    cap: () => '濃い青：実際の電界　薄い青：入射波　赤：反射波',
    fml: (S) => { const R = bndR(S.e), n = Math.sqrt(S.e); return `R ＝ (1−${n0(n)})／(1＋${n0(n)}) ＝ <b>${num(R, 2)}</b>、T ＝ 1＋R ＝ <b>${num(1 + R, 2)}</b><br>電力は 反射 R² ＝ <b>${num(100 * R * R, 1)} %</b>、透過 <b>${num(100 * (1 - R * R), 1)} %</b>${Q.l0 ? `<br>波長 ＝ ${Q.l0}／√${n0(S.e)} ＝ <b>${num(Q.l0 / n, 1)} cm</b>` : ''}${eg(Q)}`; },
    say: (S) => (S.e < 1.05 ? '比誘電率 1 は空気と同じ。境目がないので、反射も 0 だよ。' : S.e > 12 ? '差が大きいほど、反射も大きくなる。金属はこれを極端にしたもので、R は −1 に近づくよ。' : '境目で青い線が切れずにつながっているのがわかるかな。中では進むのが遅いぶん、波長が縮むんだ。'),
  };
}

// ---- 平面波の電界と磁界。良導体では減りながら、磁界が 45° 遅れる
export function pwFig(Q) {
  const N = 25, x0 = 28, st = 12.3, P = (S) => (S.m === 'm' ? { k: 1 / 52, a: 1 / 52, l: Math.PI / 4 } : { k: PI2 / 132, a: 0, l: 0 });
  return {
    own: '最初の値に戻す', period: 4, s: { m: Q.m || 'a', e: 1, t: 0 }, ...still, tabs: () => ({ k: 'm', list: [['a', '真空中'], ['m', '良導体の中']] }), sliders: (S) => (S.m === 'a' ? [range('e', '電界の強さ', 0.2, 1.5, 0.1)] : []), fmt: (k, v) => `${num(v, 1)} V/m`,
    plot: (S) => svg(192, '電界と磁界が進むようす', `${gl(20, 100, 336, 100, 'fl-w')}<path class="fl-dl" data-v="el"/><path class="fl-dl fl-b" data-v="hl"/><path class="fl-ca" data-v="e"/><path class="fl-cb" data-v="h"/>${at(336, 116, 'z（進む向き）', 'end')}${at(24, 14, '電界 E<tspan dy="2" font-size="8">x</tspan><tspan dy="-2">（たて）</tspan>', 'start', ' fl-hl')}${at(24, 186, '磁界 H<tspan dy="2" font-size="8">y</tspan><tspan dy="-2">（手前向き）</tspan>', 'start', ' fl-hl')}`),
    live: (S, C, el) => {
      const p = P(S), w = PI2 * S.t, A = S.m === 'a' ? 26 + 34 * S.e : 78, d = (x) => Math.exp(-p.a * (x - x0)), e = (x) => A * d(x) * Math.cos(w - p.k * (x - x0)), h = (x) => A * d(x) * Math.cos(w - p.k * (x - x0) - p.l), hp = (x) => [x - 0.42 * h(x), 100 + 0.5 * h(x)], X = Array.from({ length: N }, (_, j) => x0 + st * j), c = (f) => curve((q) => f(x0 + st * (N - 1) * q), 110);
      set(el, 'e', c((x) => [x, 100 - e(x)])); set(el, 'h', c(hp));
      set(el, 'el', X.map((x) => `M${x} 100V${(100 - e(x)).toFixed(1)}`).join('')); set(el, 'hl', X.map((x) => `M${x} 100L${hp(x).map((v) => v.toFixed(1))}`).join(''));
    },
    fml: (S) => (S.m === 'a' ? `|H| ＝ |E|／ζ<sub>0</sub> ＝ ${num(S.e, 1)}／377 ＝ <b>${num((S.e / 377) * 1000, 2)} mA/m</b><br>山と谷は<b>同じ場所</b>（位相差 0°）` : 'ζ ∝ 1＋j → 偏角 <b>45°</b>。磁界が電界より <b>45° 遅れる</b><br>1／e に減る深さと、位相が 1 rad 進む深さが同じ') + (Q.eg ? eg(Q) : ''),
    say: (S) => (S.m === 'a' ? '電界から磁界へ右ねじを回すと、進む向き z になる。空気がなくても、この 2 つが支え合って進んでいくよ。' : '磁界の山が、電界の山より少し遅れて通っていく。しかも、1 波長も進まないうちにほとんど消えてしまうんだ。'),
  };
}

// ---- 大地の反射（平面大地・反射係数 −1）
export const h2Amp = ({ h1, d, l }, h) => 2 * Math.abs(Math.sin((PI2 * h1 * h) / (l * d)));
export function h2Fig(Q) {
  const { h1, d, l } = Q, hm = Q.hm ?? 100, H = (h) => 150 - (126 * h) / hm, X = (v) => 236 + 46 * v, top = Math.min(hm, h1);
  return {
    own: '最初の値に戻す', s: { h: Q.h ?? 50 }, ...still, sliders: () => [range('h', '受信点 h<sub>2</sub>', 0, hm, hm / 100)], fmt: (k, v) => `${n0(v, 1)} m`,
    plot: (S) => { const y1 = H(top), y2 = H(S.h), xr = 30 + (160 * top) / (top + S.h || 1), a = h2Amp(Q, S.h); return svg(186, '直接波と反射波、受信点の高さと電界', `${gl(8, 150, 206, 150, 'fl-w')}${gl(30, y1, 30, 150, 'fl-w')}${gl(190, y2, 190, 150, 'fl-w')}${pa(`M30 ${y1}L190 ${y2}`, 'fl-ca')}${pa(`M30 ${y1}L${xr.toFixed(1)} 150L190 ${y2}`, 'fl-cb')}${pt(30, y1)}${pt(190, y2, ' fl-b')}${gl(190, y2, X(a), y2, 'fl-now')}${gl(236, 16, 236, 150)}${gl(X(1), 16, X(1), 150, 'fl-tan')}${gl(X(2), 16, X(2), 150)}${pa(curve((q) => [X(h2Amp(Q, hm * q)), H(hm * q)], 160), 'fl-ca')}${pt(X(a), y2, ' fl-b')}${at(30, 166, '送信点')}${at(190, 166, '受信点')}${at(236, 166, '0')}${at(X(1), 166, '1 倍')}${at(X(2), 166, '2 倍')}${at(X(1), 181, '直接波だけとの比')}`); },
    cap: () => '青：直接波　赤：反射波（距離はちぢめて描いている）',
    fml: (S) => { const p = (2 * h1 * S.h) / d, a = h2Amp(Q, S.h); return `道のりの差 ＝ 2h<sub>1</sub>h<sub>2</sub>／d ＝ <b>${num(p, 2)} m</b> ＝ 波長の <b>${num(p / l, 2)} 倍</b><br>電界 ＝ 直接波だけの 2|sin ${num((180 * p) / l, 0)}°| ＝ <b>${num(a, 2)} 倍</b>${Q.e0 ? ` → ${Q.e0}×${num(a, 2)} ＝ <b>${num(Q.e0 * a, 0)} μV/m</b>` : ''}${eg(Q)}`; },
    say: (S) => { const a = h2Amp(Q, S.h); return S.h < hm * 0.03 ? '地面すれすれでは道のりが同じ。でも反射で上下がひっくり返るので、打ち消し合って 0 だよ。' : a > 1.97 ? '道のりの差が半波長。反射での反転と合わせて元の向きに戻り、ちょうど強め合うよ。' : a < 0.12 ? '道のりの差が 1 波長ぴったり。山どうしがそろうはずが、反射で裏返っているので打ち消し合うんだ。' : '高さを変えるだけで、強い所と弱い所が交互に出てくる。これがハイトパターンだよ。'; },
  };
}

// ---- 電離層。高さ 100〜300 km で電子密度がまっすぐ増える（地面は平ら）。fp：いちばん濃い所のプラズマ周波数
const FPK = 10e6;
export const ionoTop = (f, a) => (Math.cos(a * deg) * f / FPK) ** 2; // 折り返す高さ（層の厚さが 1。1 より大きいと突き抜ける）
export const ionoRay = memo((f, a) => {
  const s = Math.sin(a * deg), r2 = (FPK / f) ** 2, P = [[0, 0]], h = 2;
  let x = 0, z = 0, p = Math.cos(a * deg);
  for (let j = 0; j < 1500 && z >= 0 && z < 420 && x < 860; j++) { const g = z > 100 && z < 300 ? -r2 / 400 : z >= 300 && z < 500 ? r2 / 400 : 0, m = p + (g * h) / 2; x += s * h; z += m * h; p += g * h; P.push([x, z]); }
  return P;
});
export function ionoFig(Q) {
  const X = (x) => 8 + 0.4 * x, Y = (z) => 170 - 0.4 * z;
  return {
    own: '最初の値に戻す', s: { f: Q.f ?? 10, a: Q.a ?? 50 }, ...still, sliders: () => [range('f', '周波数', 3, 60, 0.5), range('a', '真上からの角度', 0, 80, 1)], fmt: (k, v) => (k === 'f' ? `${num(v, 1)} MHz` : `${num(v, 0)}°`),
    plot: (S) => { const P = ionoRay(S.f * 1e6, S.a), t = ionoTop(S.f * 1e6, S.a); return svg(188, '電離層で曲がる電波', `${[0, 1, 2, 3, 4].map((k) => `<rect class="fl-area" x="4" y="${Y(300)}" width="336" height="${80 - 16 * k}"/>`).join('')}${gl(4, 170, 340, 170, 'fl-w')}${pa(P.map(([x, z], j) => `${j ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(z).toFixed(1)}`).join(''), 'fl-ca')}${t < 1 ? gl(4, Y(100 + 200 * t), 340, Y(100 + 200 * t), 'fl-now') : ''}${pt(8, 170, ' fl-b')}${at(336, Y(300) + 12, '電子がいちばん多い', 'end', ' fl-hl')}${at(336, Y(100) + 12, '電離層の下の端', 'end')}${at(336, 184, '地面', 'end')}`); },
    fml: (S) => { const t = ionoTop(S.f * 1e6, S.a); return `n sinθ はずっと sin ${num(S.a, 0)}° ＝ <b>${num(Math.sin(S.a * deg), 2)}</b> のまま<br>${t < 1 ? `n が ${num(Math.sin(S.a * deg), 2)} まで下がる高さ <b>${num(100 + 200 * t, 0)} km</b> で折り返す` : 'n がそこまで下がらないので<b>突き抜ける</b>'}${eg(Q)}`; },
    say: (S) => (ionoTop(S.f * 1e6, S.a) >= 1 ? '電子がいちばん多い所でも曲げきれず、宇宙へ抜けていった。UHF などの高い周波数はこうなるよ。' : S.a < 5 ? '真上に出すと、まっすぐ登って同じ道を戻ってくるよ。' : 'n が小さくなるぶん sinθ が大きくなって、だんだん横に寝ていく。水平になった所が折り返し点だよ。'),
  };
}

// ---- フリスの公式を dB の足し算・引き算で見る
export const fsl = (d, f) => 20 * Math.log10((4 * Math.PI * d * f) / 3e8);
const pw = (dbm) => { const w = 10 ** (dbm / 10 - 3), [k, u] = w >= 1 ? [1, 'W'] : w >= 1e-3 ? [1e3, 'mW'] : w >= 1e-6 - 1e-12 || w > 1e-7 ? [1e6, 'μW'] : w >= 1e-9 ? [1e9, 'nW'] : [1e12, 'pW']; return `${sci(w * k, 1)} ${u}`; };
export function frisFig(Q) {
  const Y = (v) => 62 - 0.66 * v, X = [26, 92, 158, 246, 312];
  return {
    own: '最初の値に戻す', s: { ld: Math.log10(Q.d), lf: Math.log10(Q.f), ...(Q.gs ? { g: Q.g } : {}) }, ...still,
    sliders: () => [range('ld', '距離 d', Q.gs ? 0 : 2, 5, 0.01), Q.gs ? range('g', '利得 G（両方）', 0, 30, 0.1) : range('lf', '周波数 f', 8.5, 10.5, 0.01)], fmt: (k, v) => (k === 'ld' ? len(10 ** v) : k === 'g' ? `${num(v, 1)} dB` : freq(10 ** v)),
    plot: (S) => { const g = S.g ?? Q.g, L = fsl(10 ** S.ld, 10 ** S.lf), a = 30, b = a + g, c = b - L, e = c + g; return svg(196, '送信から受信までの電力', `${[50, 0, -50, -100].map((v) => gl(26, Y(v), 338, Y(v)) + at(24, Y(v) + 4, num(v, 0), 'end')).join('')}${pa(`M${X[0] + 4} ${Y(a)}H${X[1]}V${Y(b)}H${X[2]}L${X[3]} ${Y(c)}V${Y(e)}H338`, 'fl-ca')}${pt(X[1], Y(b))}${pt(X[3], Y(c), ' fl-b')}${pt(X[4], Y(e))}${at(60, Y(a) + 14, '送信電力', 'middle', ' fl-hl')}${at(X[1] + 4, Y(b) - 9, `利得 ＋${n0(g, 1)}`, 'start', ' fl-hl')}${at((X[2] + X[3]) / 2 + 8, (Y(b) + Y(c)) / 2, `−${num(L, 1)} dB`, 'start', ' fl-hl')}${at(338, Y(e) - 9, '受信電力', 'end', ' fl-hl')}${at(26, 192, '縦の目盛り：dBm（1 mW が 0）', 'start')}`); },
    fml: (S) => { const g = S.g ?? Q.g, L = fsl(10 ** S.ld, 10 ** S.lf), p = 30 + 2 * g - L; return `伝送損 20log(4πd／λ) ＝ <b>${num(L, 1)} dB</b>（λ ＝ ${len(3e8 / 10 ** S.lf)}）<br>${Q.gs ? `P<sub>r</sub>／P<sub>t</sub> ＝ 2×${num(g, 1)}−${num(L, 1)} ＝ <b>${num(p - 30, 1)} dB</b>（${sci(10 ** ((p - 30) / 10))} 倍）、G ＝ <b>${num(10 ** (g / 10), 1)} 倍</b>` : `受信電力 ＝ 30＋${n0(g, 1)}−${num(L, 1)}＋${n0(g, 1)} ＝ <b>${num(p, 1)} dBm</b>（${pw(p)}）`}${eg(Q)}`; },
    say: () => (Q.gs ? '利得は送信と受信の両方で足される。だから 1 dB 上げると、受信電力は 2 dB 増えるよ。' : 'アンテナの利得で上がって、空間で大きく下がる。距離か周波数を 2 倍にするたびに、6 dB ずつ余分に下がるんだ。'),
  };
}
