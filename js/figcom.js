// 1.79.0 解説の動く図：移動通信（2 つのパス・ドップラー・散乱波の合成・ダイバーシチ・合成法・送信の重み・TPC と AMC・閉ループ・ハイブリッド ARQ・スケジューリング・距離の減衰）
import { num, note, range, bars } from './figflow.js';
import { PI2, curve, at, gl, pa, pt, box, svg, stem, n0, clamp } from './figplot.js';

const eg = (Q) => (Q.eg ? note(Q.eg) : '');
const still = { calc: () => ({ i: {}, ref: 1 }), paths: () => ({}) };
const deg = Math.PI / 180, dB = (x) => 10 * Math.log10(x);
const pc = (p) => (p >= 0.0995 ? `${num(100 * p, 0)} %` : p >= 0.001 ? `${num(100 * p, 1)} %` : `${n0(100 * p, 4)} %`);
const set = (el, k, d) => el.querySelector(`[data-v="${k}"]`)?.setAttribute('d', d);

// ---- 時間差のある 2 つのパス。τ：μs、f：MHz
export const twoAmp = (a, tau, f) => Math.sqrt(1 + a * a + 2 * a * Math.cos(PI2 * f * tau));
export function twopFig(Q) {
  const X = (f) => 40 + 29 * f, T = (t) => 60 + 120 * t, Y = (v) => 186 - 42 * v;
  return {
    own: '最初の値に戻す', s: { t: Q.t ?? 0.5, a: Q.a ?? 1 }, ...still, sliders: () => [range('t', '時間差 τ', 0.1, 2, 0.05), range('a', '遅れた波の強さ', 0, 1, 0.05)], fmt: (k, v) => (k === 't' ? `${num(v, 2)} μs` : `${num(v, 2)} 倍`),
    plot: (S) => svg(218, '電力遅延プロファイルと周波数特性', `${at(8, 12, '遅れて届くようす（電力遅延プロファイル）', 'start', ' fl-hl')}${gl(40, 72, 334, 72)}${stem(T(0), 72, 28)}${S.a > 0.01 ? stem(T(S.t), 72, 72 - 44 * S.a * S.a, ' fl-b') : ''}${at(334, 86, '遅れ →', 'end')}${at(8, 98, '周波数ごとの受信レベル', 'start', ' fl-hl')}${gl(40, 186, 334, 186)}${gl(40, Y(1), 334, Y(1), 'fl-tan')}${pa(curve((q) => [X(10 * q), Y(twoAmp(S.a, S.t, 10 * q))], 400), 'fl-ca')}${1.5 / S.t <= 10 ? `${gl(X(0.5 / S.t), 194, X(1.5 / S.t), 194, 'fl-now')}` : ''}${at(40, 210, '0')}${at(334, 210, '10 MHz', 'end')}${1.5 / S.t <= 10 ? at(clamp(X(1 / S.t), 98, 270), 210, `1／τ ＝ ${n0(1 / S.t)} MHz`, 'middle', ' fl-hl') : ''}`),
    fml: (S) => `落ち込みの間隔 ＝ 1／τ ＝ 1／${n0(S.t)} μs ＝ <b>${n0(1 / S.t)} MHz</b><br>いちばん強い所 ${num(1 + S.a, 2)} 倍、弱い所 <b>${num(1 - S.a, 2)} 倍</b>${eg(Q)}`,
    say: (S) => (S.a < 0.05 ? 'パスが 1 つなら、どの周波数も同じ強さ。落ち込みはできないよ。' : S.t > 1.2 ? '時間差が大きいと、くしの歯みたいに細かく落ち込む。広い帯域を使う通信ほど困るんだ。' : S.a > 0.97 ? '強さが同じなので、逆向きに重なる周波数では完全に消えてしまうよ。' : '遅れた波が弱いと、落ち込みは浅くなる。でも、落ち込む間隔は変わらないよ。'),
  };
}

// ---- ドップラーシフト（搬送波 2 GHz ＝ 波長 0.15 m）
export const doppHz = (v, a = 0) => (v / 3.6 / 0.15) * Math.cos(a * deg);
export function fdFig(Q) {
  const X = (a) => 40 + (290 * a) / 180;
  return {
    own: '最初の値に戻す', s: { v: Q.v, a: Q.a ?? 0 }, ...still, sliders: () => [range('v', '車の速さ', 4.5, 126, 0.5), range('a', '波が来る向き', 0, 180, 5)], fmt: (k, v) => (k === 'v' ? `${n0(v, 1)} km/h` : `${num(v, 0)}°`),
    plot: (S) => { const c = Math.cos(S.a * deg), s = Math.sin(S.a * deg), P = (r) => [150 + r * c, 96 - r * s], fm = doppHz(126), Y = (f) => 162 - (34 * f) / fm; return svg(212, '走る車と、波が来る向き', `${gl(20, 108, 324, 108, 'fl-w')}<rect class="fl-f" x="132" y="88" width="36" height="14" rx="4"/><circle class="fl-f" cx="140" cy="104" r="4"/><circle class="fl-f" cx="160" cy="104" r="4"/>${pa(`M172 95H${172 + 0.5 * S.v}m-6 -5l6 5l-6 5`, 'fl-ca')}${pa(`M${P(88)}L${P(24)}`, 'fl-cb')}${[36, 52, 68, 84].map((r) => pa(`M${P(r)[0] - 9 * s} ${P(r)[1] - 9 * c}L${P(r)[0] + 9 * s} ${P(r)[1] + 9 * c}`, 'fl-cb')).join('')}
      ${gl(40, 162, 330, 162)}${pa(curve((q) => [X(180 * q), Y(doppHz(S.v, 180 * q))], 60), 'fl-ca')}${pt(X(S.a), Y(doppHz(S.v, S.a)), ' fl-b')}${[0, 90, 180].map((a) => at(X(a), 210, `${a}°`)).join('')}${at(36, 166, '0', 'end')}${at(36, 134, '＋', 'end')}${at(36, 198, '−', 'end')}`); },
    cap: () => '上：赤が届く波、青の矢印が進む向き　下：向きごとのずれ',
    fml: (S) => `最大ドップラ周波数 ＝ v／λ ＝ ${num(S.v / 3.6, 1)}／0.15 ＝ <b>${num(doppHz(S.v), 0)} Hz</b><br>${Q.tc ? `無相関になる間隔 1／(2f<sub>D</sub>) ＝ <b>${num(500 / doppHz(S.v), 0)} ms</b>` : `この向きのずれ ＝ ${num(doppHz(S.v), 0)}×cos ${num(S.a, 0)}° ＝ <b>${num(doppHz(S.v, S.a), 0)} Hz</b>`}${eg(Q)}`,
    say: (S) => (Q.tc ? 'ゆっくり走るほどドップラ周波数が小さくなって、電波の強さもゆっくり変わる。だから長く待たないと、別の状態にならないんだ。' : S.a < 3 ? '正面から来る波にはまっすぐ近づくので、ずれがいちばん大きいよ。' : S.a > 95 ? '後ろから来る波からは逃げている。だから周波数は低いほうへずれるよ。' : S.a > 85 ? '真横からの波には、近づいても離れてもいない。ずれは 0 だよ。' : '近づく速さは cos の分だけ。斜めになるほど、ずれは小さくなるんだ。'),
  };
}

// ---- 散乱波の足し算。1 周期で元に戻るように、回る回数を整数にする
const NS = [-7, -6, -4, -3, -1, 1, 2, 4, 5, 7];
const PHS = (() => { let s = 20261; const u = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; return Array.from({ length: 8 }, () => NS.map(() => PI2 * u())); })();
export const wavesAt = (t, m = 0) => NS.map((n, k) => [Math.cos(PHS[m][k] + PI2 * n * t), Math.sin(PHS[m][k] + PI2 * n * t)]);
export const gainAt = (t, m = 0) => { const [a, b] = wavesAt(t, m).reduce((s, w) => [s[0] + w[0], s[1] + w[1]], [0, 0]); return (a * a + b * b) / NS.length; }; // 平均は 1
const YD = (v, y0, k) => y0 - k * clamp(dB(Math.max(v, 1e-5)), -30, 9);
export function scatFig(Q) {
  const X = (t) => 176 + 160 * t;
  return {
    own: '最初の値に戻す', period: 14, s: { t: 0 }, ...still, buttons: () => [],
    plot: () => svg(182, 'たくさんの散乱波の足し算', `${gl(6, 92, 166, 92)}${gl(86, 12, 86, 172)}<path class="fl-ca" data-v="c"/><path class="fl-w" style="stroke-width:3.4;stroke:var(--fl-b)" data-v="r"/>${at(86, 180, '矢印の合計')}${gl(176, YD(1, 60, 3), 336, YD(1, 60, 3), 'fl-tan')}${pa(curve((q) => [X(q), YD(gainAt(q), 60, 3)], 400), 'fl-cb')}<path class="fl-now" data-v="n"/>${at(336, 24, '受信電力 [dB]', 'end', ' fl-hl')}${at(336, 180, '時間 →', 'end')}`),
    live: (S, C, el) => { let x = 86, y = 92, d = 'M86 92'; for (const [a, b] of wavesAt(S.t)) { x += 12.5 * a; y -= 12.5 * b; d += `L${x.toFixed(1)} ${y.toFixed(1)}`; } set(el, 'c', d); set(el, 'r', `M86 92L${x.toFixed(1)} ${y.toFixed(1)}`); set(el, 'n', `M${X(S.t).toFixed(1)} 30V168`); },
    cap: () => '青：1 本ずつの散乱波　赤：足し合わせた結果（点線は平均）',
    fml: () => `横の成分・縦の成分は、どちらも<b>正規分布</b>に近い<br>→ 長さ（振幅）は<b>レイリー分布</b>、向き（位相）は<b>一様分布</b>${eg(Q)}`,
    say: () => '散乱波 1 本ずつの強さは同じ。それでも向きがそろうと強くなり、ばらばらだと一気に落ち込む。これがフェージングだよ。',
  };
}

// ---- 平均より落ち込む確率と、選択合成（ユーザの数）
export const outage = (th, L = 1) => (1 - Math.exp(-(10 ** (th / 10)))) ** L;
export const bestMean = (L) => Array.from({ length: L }, (_, k) => 1 / (k + 1)).reduce((a, b) => a + b, 0);
export function divFig(Q) {
  const u = Q.user, X = (t) => 40 + 294 * t, Y = (v) => YD(v, 44, 3.4), best = (S, t) => Math.max(...Array.from({ length: S.L }, (_, m) => gainAt(t, m)));
  return {
    own: '最初の値に戻す', s: { L: Q.L, th: Q.th ?? -10 }, ...still, sliders: () => [range('L', u ? 'ユーザの数' : 'アンテナの数', 1, u ? 8 : 4, 1), range('th', '境目のレベル', -20, 0, 1)], fmt: (k, v) => (k === 'L' ? `${v} ${u ? '人' : '本'}` : `${num(v, 0)} dB`),
    plot: (S) => { const yt = Y(10 ** (S.th / 10)); return svg(172, '受信レベルの変化', `${[0, -10, -20, -30].map((d) => gl(40, 44 - 3.4 * d, 334, 44 - 3.4 * d) + at(36, 48 - 3.4 * d, num(d, 0), 'end')).join('')}${box(40, yt, 294, 146 - yt, 'fl-area')}${Array.from({ length: S.L }, (_, m) => pa(curve((q) => [X(q), Y(gainAt(q, m))], 300), S.L === 1 ? 'fl-ca' : m % 2 ? 'fl-dl fl-b' : 'fl-dl')).join('')}${S.L > 1 ? pa(curve((q) => [X(q), Y(best(S, q))], 300), 'fl-ca') : ''}${gl(40, yt, 334, yt, 'fl-now')}${at(40, 10, '平均を 0 dB とした強さ', 'start')}${at(334, 164, '時間 →', 'end')}`); },
    cap: (S) => (S.L > 1 ? `太い線：いちばん強い${u ? '人を選んだとき' : 'アンテナを選んだとき'}` : ''),
    fml: (S) => { const x = 10 ** (S.th / 10), p = outage(S.th); return `1 つが境目より落ち込む確率 ＝ 1−e<sup>−${n0(x, 3)}</sup> ＝ <b>${pc(p)}</b>${S.L > 1 ? `<br>${S.L} つとも同時に ＝ ${num(p, 3)} の ${S.L} 乗 ＝ <b>${pc(p ** S.L)}</b>` : ''}${u ? `<br>選ばれた人の平均 SNR ＝ 1 人のときの <b>${num(bestMean(S.L), 2)} 倍</b>` : ''}${eg(Q)}`; },
    say: (S) => (S.L === 1 ? '電力は指数分布。10 回に 1 回くらいは、平均の 10 分の 1 より下まで沈んでしまうよ。' : u ? '誰かはいつも山のほうにいる。人数が多いほど、太い線が上へ持ち上がるんだ。' : '片方が沈んでいるとき、もう片方はたいてい無事。だから太い線は深く落ち込みにくいよ。'),
  };
}

// ---- 選択合成・等利得合成・最大比合成
export const combine = (a, b) => ({ sc: Math.max(a, b), eg: (Math.sqrt(a) + Math.sqrt(b)) ** 2 / 2, mr: a + b });
export function combFig(Q) {
  return {
    own: '最初の値に戻す', s: { a: Q.a ?? 4, b: Q.b ?? 1 }, ...still, sliders: () => [range('a', Q.na || '1 本目の SNR', 0, 9, 0.1), range('b', Q.nb || '2 本目の SNR', 0, 9, 0.1)], fmt: (k, v) => num(v, 1),
    plot: (S) => { const c = combine(S.a, S.b); return bars([{ t: '選択', v: c.sc, s: n0(c.sc) }, { t: '等利得', v: c.eg, s: n0(c.eg) }, { t: '最大比', v: c.mr, s: n0(c.mr), c: ' fl-b' }], 18.5); },
    fml: (S) => { const c = combine(S.a, S.b); return `等利得 ＝ (√${n0(S.a)}＋√${n0(S.b)})²／2 ＝ <b>${n0(c.eg)}</b>、最大比 ＝ ${n0(S.a)}＋${n0(S.b)} ＝ <b>${n0(c.mr)}</b>${c.sc > 0 ? `<br>強いほう 1 つだけのときより、最大比は <b>${num(dB(c.mr / c.sc), 1)} dB</b> 高い` : ''}${eg(Q)}`; },
    say: (S) => (Math.abs(S.a - S.b) < 0.05 ? '同じ強さなら、等利得と最大比は同じ。どちらも 2 倍、つまり 3 dB 上がるよ。' : combine(S.a, S.b).eg < Math.max(S.a, S.b) ? '弱いほうの雑音まで同じ重みで足したせいで、等利得が選択合成に負けてしまった。差が大きいとこうなるよ。' : '最大比合成は、弱い信号の重みを小さくする。だから雑音を余計に拾わず、いつもいちばん良くなるんだ。'),
  };
}

// ---- 2 本の送信アンテナの重み。a：重みの向き
export function zfFig(Q) {
  const { A, B } = Q, k = Q.k, O = [172, B ? 122 : 150], P = ([x, y], r = 1) => [O[0] + k * r * x, O[1] - k * r * y], dotp = (h, a) => h[0] * Math.cos(a * deg) + h[1] * Math.sin(a * deg), an = (h) => Math.atan2(h[1], h[0]) / deg;
  const lim = (a, s) => { const y = s * Math.sin(a * deg); return Math.min(Q.r, y > 0.01 ? (O[1] - 6) / k / y : y < -0.01 ? (196 - O[1]) / k / -y : Q.r); }; // 絵からはみ出さない長さ
  const arrow = (h, c) => { const [x, y] = P(h), a = -an(h), q = (d) => `${(x - 9 * Math.cos((a + d) * deg)).toFixed(1)} ${(y - 9 * Math.sin((a + d) * deg)).toFixed(1)}`; return pa(`M${O}L${x} ${y}M${q(28)}L${x} ${y}L${q(-28)}`, c); };
  return {
    own: '最初の値に戻す', s: { a: Q.a ?? 0 }, ...still, sliders: () => [range('a', '重みの向き', B ? -90 : 0, 90, 1)], fmt: (_, v) => `${num(v, 0)}°`,
    buttons: () => [{ k: 'a', list: [[an(A), 'h<sub>A</sub> と同じ向き'], ...(B ? [[an(B) - 90, 'h<sub>B</sub> と直角']] : [])] }],
    plot: (S) => { const m = [Math.cos(S.a * deg), Math.sin(S.a * deg)], f = (h) => { const q = dotp(h, S.a), e = [q * m[0], q * m[1]]; return gl(...P(h), ...P(e), 'fl-now'); }; return svg(200, '伝搬路の矢印と重みの矢印', `${gl(20, O[1], 324, O[1])}${gl(172, 6, 172, 196)}${gl(...P(m, -lim(S.a, -1)), ...P(m, lim(S.a, 1)), 'fl-tan')}${f(A)}${B ? f(B) : ''}${arrow(A, 'fl-ca')}${B ? arrow(B, 'fl-cb') : ''}${arrow(m.map((v) => v * Q.w), 'fl-w')}${at(P(A)[0] + 10, P(A)[1] + (B ? 12 : 4), 'h<tspan dy="2" font-size="8">A</tspan>', 'start', ' fl-hl')}${B ? at(P(B)[0] - 8, P(B)[1] + 2, 'h<tspan dy="2" font-size="8">B</tspan>', 'end', ' fl-hl') : ''}`); },
    cap: () => '黒（白）い矢印：送信の重み　細い点線：重みの向きへ下ろした影',
    fml: (S) => `m<sub>A</sub> ＝ (${num(Math.cos(S.a * deg), 2)}, ${num(Math.sin(S.a * deg), 2)})<br>A に届く大きさ h<sub>A</sub>・m<sub>A</sub> ＝ <b>${num(dotp(A, S.a), 2)}</b>${B ? `、B への干渉 h<sub>B</sub>・m<sub>A</sub> ＝ <b>${num(dotp(B, S.a), 2)}</b>` : `（最大は ${n0(Math.hypot(...A))}）`}${eg(Q)}`,
    say: (S) => (B && Math.abs(dotp(B, S.a)) < 0.03 ? 'h<sub>B</sub> と直角なので、B の影は 0。A には少し弱くなるけれど、ちゃんと届いているよ。' : Math.abs(S.a - an(A)) < 1.5 ? `A にはいちばん強く届く向き。${B ? 'でも B にも漏れているので、干渉になってしまうよ。' : '影の長さが、矢印の長さそのものになるんだ。'}` : '届く大きさは、重みの線に下ろした影の長さ。向きがずれるほど短くなるよ。'),
  };
}

// ---- 送信電力制御と適応変調。平均 SNR 14 dB・7 段階の速さ（1 シンボルのビット数）
export const MCS = [[-Infinity, 0], [1, 2 / 3], [4, 1], [7, 4 / 3], [10, 2], [13, 8 / 3], [17, 4]];
export const rateOf = (g) => MCS.reduce((r, [t, v]) => (g >= t ? v : r), 0);
const S0 = 14, TS = Array.from({ length: 400 }, (_, k) => gainAt(k / 400)), INV = TS.reduce((a, g) => a + 1 / g, 0) / 400;
export const amcMean = TS.reduce((a, g) => a + rateOf(S0 + dB(g)), 0) / 400, tpcRate = rateOf(S0 - dB(INV));
export function amcFig(Q) {
  const X = (t) => 40 + 294 * t;
  return {
    own: '最初の値に戻す', period: 14, s: { m: Q.m || 'a', t: 0 }, ...still, tabs: () => ({ k: 'm', list: [['t', '電力を変える（TPC）'], ['a', '速さを変える（AMC）']] }),
    plot: (S) => { const T = S.m === 't', Yp = (t) => 110 - 26 * clamp(T ? Math.log10(1 / gainAt(t) / INV) + 1.6 : 1.6, 0, 3.2) / 1.6, Yr = (t) => 196 - 13 * (T ? tpcRate : rateOf(S0 + dB(gainAt(t)))), L = (y, s) => at(8, y, s, 'start', ' fl-hl'); return svg(204, '伝搬路の変化と、送信電力・速さ', `${L(12, '伝搬路の良さ')}${pa(curve((q) => [X(q), YD(gainAt(q), 26, 1)], 300), 'fl-tan')}${L(68, '送信電力')}${gl(40, 112, 334, 112)}${pa(curve((q) => [X(q), Yp(q)], 300), 'fl-cb')}${L(134, '送る速さ')}${gl(40, 197, 334, 197)}${pa(curve((q) => [X(q), Yr(q)], 600), 'fl-ca')}<path class="fl-now" data-v="n"/>`); },
    live: (S, C, el) => set(el, 'n', `M${X(S.t).toFixed(1)} 16V197`),
    fml: () => `平均の電力をそろえたときの、平均の速さ（1 シンボルあたり）<br>TPC <b>${num(tpcRate, 2)} bit</b>、AMC <b>${num(amcMean, 2)} bit</b>${eg(Q)}`,
    say: (S) => (S.m === 't' ? '落ち込んだときほど、大きな電力で押し返している。速さは一定だけれど、いちばん条件の悪いときに電力を使ってしまうんだ。' : '電力はずっと同じ。良いときは 64QAM で一気に、悪いときは QPSK でゆっくり送る。だから平均では速いよ。'),
  };
}

// ---- 閉ループの送信電力制御。1 秒に 1500 回、1 回 1 dB
export function tpclFig(Q) {
  const X = (t) => 40 + 18.4 * t, st = 1 / 1.5, T0 = 2;
  return {
    own: '最初の値に戻す', s: { d: Q.d ?? 12, k: 1 }, ...still, sliders: () => [range('d', '急な落ち込み', 2, 18, 1), range('k', '1 回の変化', 1, 3, 0.5)], fmt: (_, v) => `${n0(v, 1)} dB`,
    plot: (S) => { const n = Math.ceil(S.d / S.k - 1e-9), up = (j) => Math.min(S.d, j * S.k); let p = `M40 78H${X(T0)}`, r = `M40 118H${X(T0)}V${118 + 4 * S.d}`; for (let j = 1; j <= n; j++) { p += `H${X(T0 + j * st).toFixed(1)}V${78 - 4 * up(j)}`; r += `H${X(T0 + j * st).toFixed(1)}V${118 + 4 * (S.d - up(j))}`; } const e = X(T0 + n * st); return svg(214, '送信電力と受信レベル', `${box(X(T0), 6, e - X(T0), 186, 'fl-area')}${pa(`${p}H334`, 'fl-cb')}${pa(`${r}H334`, 'fl-ca')}${at(44, 94, '送信電力', 'start', ' fl-hl')}${at(44, 112, '受信レベル', 'start', ' fl-hl')}${gl(X(T0), 198, e, 198, 'fl-now')}${at((X(T0) + e) / 2 < 90 ? 90 : (X(T0) + e) / 2, 211, `${num(n * st, 1)} ms`, 'middle', ' fl-hl')}${at(334, 211, '時間 →', 'end')}`); },
    fml: (S) => { const n = Math.ceil(S.d / S.k - 1e-9); return `1 回 ＝ 1／1500 秒 ＝ 0.67 ms、必要な回数 ＝ ${S.d}／${n0(S.k)} → <b>${n} 回</b><br>追いつくまで ${n}×0.67 ＝ <b>${num(n * st, 1)} ms</b>${eg(Q)}`; },
    say: (S) => (S.k > 1 ? '1 回の幅を大きくすると早く追いつく。でも、ふだんは行きすぎて、細かく合わせられなくなるよ。' : '受信側の「上げて」の返事を 1 回ずつ受けて、階段のように上がる。急な落ち込みのあとは、しばらく弱いままだよ。'),
  };
}

// ---- 再送。m：'3' 回ごとに誤り率が違う・'n' いつも同じ誤り率で n 回まで再送
export const harq = (p) => { let q = 1; const go = p.map((x) => { const a = q; q *= x; return a; }); return { go, left: q, avg: go.reduce((a, b) => a + b, 0) }; };
export function harqFig(Q) {
  const n = Q.m === 'n', P = (S) => (n ? Array(S.n + 1).fill(S.p) : [S.p0, S.p1, S.p2]);
  return {
    own: '最初の値に戻す', s: n ? { p: Q.p, n: Q.n } : { p0: 0.4, p1: 0.1, p2: 0.02 }, ...still,
    sliders: () => (n ? [range('p', '1 回の誤り率', 0.02, 0.6, 0.01), range('n', '再送の上限', 0, 5, 1)] : [range('p0', '初回の誤り率', 0, 0.8, 0.02), range('p1', '再送 1 回目', 0, 0.8, 0.02), range('p2', '再送 2 回目', 0, 0.8, 0.02)]), fmt: (k, v) => (k === 'n' ? `${v} 回` : num(v, 2)),
    plot: (S) => { const h = harq(P(S)); return bars([...h.go.map((v, k) => ({ t: `${k + 1} 回目`, v, s: v < 0.001 ? n0(v, 6) : n0(v, 4) })), { t: '残る誤り', v: h.left, s: n0(h.left, 7), c: ' fl-b' }], 1.3); },
    cap: () => '棒の長さ：その回の送信が必要になる確率',
    fml: (S) => { const h = harq(P(S)); return `残る誤り率 ＝ 全部掛ける ＝ <b>${n0(h.left, 7)}</b><br>平均の送信回数 ＝ ${h.go.map((v) => n0(v, 4)).join('＋')} ＝ <b>${num(h.avg, 2)} 回</b>${Q.pw ? `<br>平均の電力 ＝ ${Q.pw}×${num(h.avg, 2)} ＝ <b>${num(Q.pw * h.avg, 1)} 倍</b>` : ''}${eg(Q)}`; },
    say: (S) => (n && S.n === 0 ? '再送なしだと、1 回の誤り率がそのまま残ってしまうよ。' : '次の送信が必要になるのは、それまで全部失敗したときだけ。だから棒はどんどん短くなって、平均の回数はそれほど増えないんだ。'),
  };
}

// ---- 2 人へのチャネルの割り当て。平均の速さは 1：4
export function sched(m, n = 240) { // 時刻ごとに選んだ人と、2 人のスループット（Mbps）
  const r = [[], []], pick = [], th = [0, 0];
  for (let k = 0; k < n; k++) { const t = k / n, a = 40 * Math.log2(1 + gainAt(t, 2) * 3) / RM[0], b = 10 * Math.log2(1 + gainAt(t, 3) * 3) / RM[1], w = m === 'r' ? Math.floor(k / 12) % 2 : m === 'm' ? (a >= b ? 0 : 1) : a / 40 >= b / 10 ? 0 : 1; r[0].push(a); r[1].push(b); pick.push(w); th[w] += [a, b][w] / n; }
  return { r, pick, th };
}
const RM = [2, 3].map((m) => Array.from({ length: 240 }, (_, k) => Math.log2(1 + gainAt(k / 240, m) * 3)).reduce((a, b) => a + b, 0) / 240);
export function schedFig(Q) {
  const X = (k) => 34 + (300 * k) / 240, Y = (v) => 122 - 1.15 * v;
  return {
    own: '最初の値に戻す', s: { m: Q.m || 'p' }, ...still, tabs: () => ({ k: 'm', list: [['r', '順番に回す'], ['m', 'いまの速さが最大'], ['p', 'いま ÷ 平均が最大']] }),
    plot: (S) => { const d = sched(S.m); let b = ''; for (let k = 0, j = 0; k <= 240; k++) if (k === 240 || d.pick[k] !== d.pick[j]) { b += `<rect class="${d.pick[j] ? 'fl-bar fl-b' : 'fl-bar'}" x="${X(j).toFixed(1)}" y="128" width="${(X(k) - X(j)).toFixed(1)}" height="12"/>`; j = k; } return svg(156, '2 人の速さと割り当て', `${gl(34, 122, 334, 122)}${pa(curve((q) => [X(239 * q), Y(d.r[0][Math.round(239 * q)])], 239), 'fl-ca')}${pa(curve((q) => [X(239 * q), Y(d.r[1][Math.round(239 * q)])], 239), 'fl-cb')}${at(34, 12, '青：近い人（平均 40 Mbps）　赤：遠い人（平均 10 Mbps）', 'start')}${b}${at(34, 153, '帯の色：割り当てられた人', 'start')}`) + bars([{ t: '近い人', v: d.th[0], s: `${num(d.th[0], 1)} Mbps` }, { t: '遠い人', v: d.th[1], s: `${num(d.th[1], 1)} Mbps`, c: ' fl-b' }], 60); },
    fml: (S) => { const d = sched(S.m), n = d.pick.filter((x) => x).length / 240; return `遠い人に回った時間 <b>${num(100 * n, 0)} %</b>、合計 <b>${num(d.th[0] + d.th[1], 1)} Mbps</b>${eg(Q)}`; },
    say: (S) => (S.m === 'r' ? '時間は公平。でも、その人の電波が悪いときにも割り当ててしまうので、もったいないよ。' : S.m === 'm' ? '合計は最大。でも、遠い人にはほとんど順番が来ない。効率と公平さが両立しないんだ。' : 'それぞれが「その人なりの山」にいるときに割り当てている。遠い人にもちゃんと回って、しかも順番に回すより速いよ。'),
  };
}
// 時間の割り当て。x：ユーザ 1 の時間の割合
export function shareFig(Q) {
  const [a, b] = Q.r;
  return {
    own: '最初の値に戻す', s: { x: 0.5 }, ...still, sliders: () => [range('x', 'ユーザ 1 の時間', 0, 1, 0.05)], fmt: (_, v) => `${num(100 * v, 0)} %`,
    plot: (S) => bars([{ t: 'ユーザ 1', v: a * S.x, s: `${n0(a * S.x, 1)} Mbps` }, { t: 'ユーザ 2', v: b * (1 - S.x), s: `${n0(b * (1 - S.x), 1)} Mbps`, c: ' fl-b' }, { t: '合計', v: a * S.x + b * (1 - S.x), s: `${n0(a * S.x + b * (1 - S.x), 1)} Mbps`, c: ' fl-c' }], 84),
    fml: (S) => `ユーザ 1：${a}×${n0(S.x)} ＝ <b>${n0(a * S.x, 1)}</b>、ユーザ 2：${b}×${n0(1 - S.x)} ＝ <b>${n0(b * (1 - S.x), 1)}</b><br>等しくなるのは、時間の比が速さの逆の ${b}：${a} のとき${eg(Q)}`,
    say: (S) => (Math.abs(a * S.x - b * (1 - S.x)) < 0.6 ? 'ぴったりそろった。遅い人に 3 倍の時間をあげたので、合計は下がっているよ。' : a * S.x > b * (1 - S.x) ? '速い人のほうが多い。そろえるには、遅い人の時間を増やそう。' : '今度は遅い人のほうが多くなった。時間をあげすぎだよ。'),
  };
}

// ---- 距離と減衰（2 乗・4 乗）
export function plFig(Q) {
  const X = (r) => 40 + 88 * Math.log2(r), Y = (d) => 16 + 3.6 * d, L = (n, r) => 10 * n * Math.log10(r);
  return {
    own: '最初の値に戻す', s: { r: 2 }, ...still, sliders: () => [range('r', '距離', 1, 10, 0.1)], fmt: (_, v) => `${num(v, 1)} 倍`,
    plot: (S) => svg(190, '距離と受信電力', `${[0, 10, 20, 30, 40].map((d) => gl(40, Y(d), 332, Y(d)) + at(36, Y(d) + 4, num(-d, 0), 'end')).join('')}${pa(`M40 ${Y(0)}L${X(10)} ${Y(20)}`, 'fl-tan')}${pa(`M40 ${Y(0)}L${X(10)} ${Y(40)}`, 'fl-ca')}${gl(X(S.r), 12, X(S.r), 164, 'fl-now')}${pt(X(S.r), Y(L(4, S.r)), ' fl-b')}${pt(X(S.r), Y(L(2, S.r)))}${[1, 2, 4, 8].map((r) => at(X(r), 178, `${r} 倍`)).join('')}`),
    cap: () => '青：4 乗で減る（陸上）　点線：2 乗で減る（自由空間）　縦は dB',
    fml: (S) => `4 乗：10log ${n0(S.r, 1)}⁴ ＝ <b>${num(L(4, S.r), 1)} dB</b> 下がる<br>2 乗：10log ${n0(S.r, 1)}² ＝ <b>${num(L(2, S.r), 1)} dB</b> 下がる${eg(Q)}`,
    say: () => '距離が 2 倍になるたびに、4 乗なら 12 dB、2 乗なら 6 dB ずつ下がる。陸上では地面の反射などのせいで、減り方が急なんだ。',
  };
}
