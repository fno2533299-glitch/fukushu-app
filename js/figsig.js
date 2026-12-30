// 1.73.0 解説の動く図：信号処理（標本化・フーリエ級数・複素正弦波・たたみ込み・z 平面・量子化・窓・補間・正弦波の応答）
import { num, note, range, sb } from './figflow.js';
import { PI2, curve, at, gl, pa, pt, box, svg, stem, cross, move, n0, clamp, memo, cx } from './figplot.js';

const eg = (Q) => (Q.eg ? note(Q.eg) : '');
const FS = 'f<sub>s</sub>', FM = 'f<sub>M</sub>';

// ---- 標本化と折り返し（単位は kHz）
export const alias = (f, fs) => Math.abs(f - fs * Math.round(f / fs));
export function sampFig(Q) {
  const top = Q.top ?? 20;
  const tone = (S) => {
    const fa = alias(S.f, S.fs), X = (t) => 12 + 320 * t, Y = (v) => 40 - 28 * v, F = (f) => 16 + (312 * f) / top, same = Math.abs(fa - S.f) < 1e-9, n = Math.floor(S.fs + 1e-9);
    return svg(188, '標本化した波と周波数', `${gl(12, 40, 332, 40)}${pa(curve((u) => [X(u), Y(Math.cos(PI2 * S.f * u))], 400), 'fl-gr2')}${same ? '' : pa(curve((u) => [X(u), Y(Math.cos(PI2 * fa * u))], 240), 'fl-cb')}
      ${Array.from({ length: n + 1 }, (_, k) => pt(X(k / S.fs), Y(Math.cos((PI2 * S.f * k) / S.fs)), '', 4)).join('')}${at(12, 84, '0', 'start')}${at(332, 84, '1 ms', 'end')}
      ${box(F(0), 106, F(S.fs / 2) - F(0), 52)}${at(F(S.fs / 4), 102, '表せる範囲')}${gl(F(0), 158, F(top), 158)}${gl(F(S.fs / 2), 106, F(S.fs / 2), 158, 'fl-now')}${gl(F(S.fs), 126, F(S.fs), 158, 'fl-now')}
      ${stem(F(S.f), 158, 116)}${same ? '' : stem(F(fa), 158, 132, ' fl-b')}${at(F(S.f), 111, n0(S.f), 'middle', ' fl-hl')}${same ? '' : at(F(fa), 127, n0(fa), 'middle', ' fl-hl')}
      ${at(F(0), 172, '0')}${at(F(S.fs / 2), 172, `${n0(S.fs / 2)}`)}${at(F(S.fs), 172, n0(S.fs))}${at(340, 183, '周波数 [kHz]', 'end')}`);
  };
  const band = (S) => {
    const lo = -6, F = (f) => 8 + (328 * (f - lo)) / (top - lo), y0 = 92, h = 58, ov = S.fm - (S.fs - S.fm);
    const tri = (c) => `M${F(c - S.fm).toFixed(1)} ${y0}L${F(c).toFixed(1)} ${y0 - h}L${F(c + S.fm).toFixed(1)} ${y0}Z`;
    const cs = [];
    for (let k = -1; k * S.fs - S.fm < top; k++) if (k * S.fs + S.fm > lo) cs.push(k);
    const lens = (c) => { const m = c + S.fs / 2, hh = h * (1 - S.fs / 2 / S.fm); return `M${F(c + S.fs - S.fm).toFixed(1)} ${y0}L${F(m).toFixed(1)} ${(y0 - hh).toFixed(1)}L${F(c + S.fm).toFixed(1)} ${y0}Z`; };
    return svg(128, '標本化した信号のスペクトル', `${box(F(-S.fs / 2), 24, F(S.fs / 2) - F(-S.fs / 2), y0 - 24)}${gl(8, y0, 336, y0)}${cs.map((k) => pa(tri(k * S.fs), k ? 'fl-tri fl-b' : 'fl-tri')).join('')}${ov > 1e-9 ? cs.map((k) => pa(lens(k * S.fs), 'fl-ov')).join('') : ''}
      ${gl(F(S.fs / 2), 24, F(S.fs / 2), y0, 'fl-now')}${at(F(0), 18, 'もとの形', 'middle', ' fl-hl')}${S.fs < 17 ? at(F(S.fs), 18, 'コピー', 'middle', ' fl-hl') : ''}${at(F(0), 106, '0')}${at(F(S.fs / 2), 106, n0(S.fs / 2))}${S.fs < 19.5 ? at(F(S.fs), 106, n0(S.fs)) : ''}${at(340, 122, '周波数 [kHz]', 'end')}`);
  };
  return {
    own: '最初の値に戻す', s: { mode: Q.mode || 'tone', f: Q.f ?? 7, fs: Q.fs ?? 10, fm: Q.fm ?? 3 },
    tabs: () => ({ k: 'mode', list: [['tone', '1つの波で見る'], ['band', 'スペクトルで見る']] }),
    sliders: (S) => [S.mode === 'tone' ? range('f', '波の周波数', 0.5, top - 1, 0.5) : range('fm', `最高周波数 ${FM}`, 1, 6, 0.5), range('fs', `標本化 ${FS}`, 4, 18, 0.5)],
    fmt: (k, v) => `${num(v, 1)} kHz`,
    calc: () => ({ i: {}, ref: 1 }), paths: () => ({}),
    fml: (S) => {
      if (S.mode === 'band') { const e = S.fs - S.fm; return `コピーの下の端 ＝ ${FS}−${FM} ＝ ${n0(S.fs)}−${n0(S.fm)} ＝ <b>${n0(e)} kHz</b><br>もとの上の端 ＝ <b>${n0(S.fm)} kHz</b> → ${e > S.fm + 1e-9 ? `すき間 ${n0(e - S.fm)} kHz` : e > S.fm - 1e-9 ? 'ちょうどくっつく' : '<b>重なる</b>'}${eg(Q)}`; }
      const k = Math.round(S.f / S.fs), fa = alias(S.f, S.fs);
      return `ナイキスト周波数 ＝ ${FS}／2 ＝ <b>${n0(S.fs / 2)} kHz</b><br>${k === 0 ? `${n0(S.f)} kHz はその中 → <b>そのまま</b>` : `標本値から見える波 ＝ |${n0(S.f)}−${k > 1 ? `${k}×` : ''}${n0(S.fs)}| ＝ <b>${n0(fa)} kHz</b>`}${eg(Q)}`;
    },
    say: (S) => {
      if (S.mode === 'band') { const g = S.fs - 2 * S.fm; return g > 1e-9 ? `コピーと離れているから、${n0(S.fm)} kHz まで通して ${n0(S.fs - S.fm)} kHz から上を止めれば、もとの形だけ取り出せるよ。` : g > -1e-9 ? 'すき間がなくなった。これより遅く取ると重なってしまうよ。' : '重なった所は足し算されて、もう分けられない。だから標本化の前に、高い成分を切っておくんだ。'; }
      return Math.round(S.f / S.fs) === 0 ? '点のあいだの波は、これ1つに決まる。もとの波がそのまま戻るよ。' : '点だけ見ると、灰色の速い波もオレンジの遅い波も同じ。復元すると、遅いほうの偽物が出てくるんだ。';
    },
    plot: (S) => (S.mode === 'tone' ? tone(S) : band(S)),
  };
}

// ---- フーリエ級数。w：pulse（高さ A・幅の割合 d・中心 s）、sq（±1 の方形波。s ＝ 0 で偶、1／4 で奇）、tri（±1 の三角波。偶）
export function fcoef(w, k, { A = 1, d = 0.5, s = 0 } = {}) { // c_k
  let m, c0;
  if (w === 'tri') { m = k % 2 ? 4 / (k * k * Math.PI ** 2) : 0; c0 = 0; } else {
    const a = w === 'sq' ? 2 : A, q = w === 'sq' ? 0.5 : d;
    m = k ? (a * Math.sin(Math.PI * k * q)) / (Math.PI * k) : 0;
    c0 = w === 'sq' ? 0 : a * q;
  }
  if (!k) return [c0, 0];
  if (Math.abs(m) < 1e-12) m = 0;
  return [m * Math.cos(PI2 * k * s), -m * Math.sin(PI2 * k * s)];
}
export function fwave(w, t, { A = 1, d = 0.5, s = 0 } = {}) {
  const u = t - s - Math.round(t - s);
  if (w === 'tri') return 1 - 4 * Math.abs(u);
  if (w === 'sq') return Math.abs(u) < 0.25 ? 1 : -1;
  return Math.abs(u) < d / 2 ? A : 0;
}
export const fsum = (w, t, n, o) => { let y = fcoef(w, 0, o)[0]; for (let k = 1; k <= n; k++) { const [a, b] = fcoef(w, k, o); y += 2 * (a * Math.cos(PI2 * k * t) - b * Math.sin(PI2 * k * t)); } return y; };
export function fourFig(Q) {
  const K = Q.K ?? 21, par = (S) => ({ A: Q.A ?? 1, d: S.d, s: S.s });
  const lo = Q.w === 'pulse' ? 0 : -1, hi = Q.w === 'pulse' ? Q.A ?? 1 : 1, pad = (hi - lo) * 0.14;
  const total = (S) => (Q.w === 'tri' ? 1 / 3 : Q.w === 'sq' ? 1 : (Q.A ?? 1) ** 2 * S.d);
  const pw = (S) => { let p = fcoef(Q.w, 0, par(S))[0] ** 2; for (let k = 1; k <= S.n; k++) p += 2 * cx.abs(fcoef(Q.w, k, par(S))) ** 2; return p; };
  const ab = (S, k) => { const c = fcoef(Q.w, k, par(S)); return [2 * c[0], -2 * c[1]]; };
  const z = (x) => (Math.abs(x) < 1e-9 ? '0' : num(x, 3));
  return {
    own: '最初の値に戻す', s: { n: Q.n ?? 3, d: Q.d ?? 0.5, s: Q.s ?? 0 },
    sliders: () => [range('n', '足す数', 0, K, 1), ...(Q.duty ? [range('d', '幅の割合', 0.1, 0.9, 0.05)] : []), ...(Q.shift ? [range('s', '横にずらす', 0, 0.25, 0.0125)] : [])],
    fmt: (k, v) => (k === 'n' ? `${v} 次まで` : k === 'd' ? num(v, 2) : `${n0(v, 3)} 周期`),
    calc: () => ({ i: {}, ref: 1 }), paths: () => ({}),
    plot: (S) => {
      const o = par(S), X = (t) => 28 + 152 * (t + 0.5), Y = (v) => 92 - (80 * (v - lo + pad)) / (hi - lo + 2 * pad), B = (k) => 34 + (296 * k) / K;
      const top = Q.ab ? Math.max(...Array.from({ length: K }, (_, k) => Math.max(...ab(S, k + 1).map(Math.abs)))) : Math.max(...Array.from({ length: K + 1 }, (_, k) => cx.abs(fcoef(Q.w, k, o))));
      const y0 = Q.ab ? 156 : 186, H = Q.ab ? 36 : 62, Z = (v) => y0 - (H * v) / top;
      const env = Q.w === 'pulse' && !Q.ab ? pa(curve((u) => { const k = u * K, q = Math.PI * k * S.d; return [B(k), Z((Q.A ?? 1) * S.d * (q < 1e-6 ? 1 : Math.abs(Math.sin(q) / q)))]; }, 160), 'fl-tan') : '';
      const bars = Array.from({ length: K + 1 }, (_, k) => {
        const c = k <= S.n ? '' : ' fl-off';
        if (!Q.ab) return stem(B(k), y0, Z(cx.abs(fcoef(Q.w, k, o))), c);
        if (!k) return '';
        const [a, b] = ab(S, k);
        return (Math.abs(a) > 1e-9 ? stem(B(k) - 2, y0, Z(a), c) : '') + (Math.abs(b) > 1e-9 ? stem(B(k) + 2, y0, Z(b), ` fl-b${c}`) : '');
      }).join('');
      return svg(218, 'フーリエ級数の途中までの和とスペクトル', `${gl(28, Y(0), 332, Y(0))}${at(23, Y(hi) + 4, n0(hi), 'end')}${at(23, Y(0) + 4, '0', 'end')}${pa(curve((u) => [X(2 * u - 0.5), Y(fwave(Q.w, 2 * u - 0.5, o))], 608), 'fl-gr2')}${pa(curve((u) => [X(2 * u - 0.5), Y(fsum(Q.w, 2 * u - 0.5, S.n, o))], 400), 'fl-ca')}${at(X(0), 106, 't ＝ 0')}${at(X(1), 106, 'T')}
        ${gl(28, y0, 336, y0)}${env}${bars}${[0, 1, 3, 5, 10, 15, 20].filter((k) => k <= K && (!Q.ab || k)).map((k) => at(B(k), 204, k)).join('')}${at(340, 216, `次数 k（${Q.ab ? '青 a<tspan dy="2" font-size="8">k</tspan><tspan dy="-2">・オレンジ b</tspan><tspan dy="2" font-size="8">k</tspan>' : '棒の高さ |c<tspan dy="2" font-size="8">k</tspan><tspan dy="-2">|</tspan>'}${Q.ab ? '<tspan dy="-2">）</tspan>' : '）'}`, 'end')}`);
    },
    fml: (S) => {
      const c = [0, 1, 2, 3].map((k) => fcoef(Q.w, k, par(S)));
      if (Q.ab) return `a<sub>1</sub> ＝ <b>${z(ab(S, 1)[0])}</b>　b<sub>1</sub> ＝ <b>${z(ab(S, 1)[1])}</b><br>a<sub>3</sub> ＝ <b>${z(ab(S, 3)[0])}</b>　b<sub>3</sub> ＝ <b>${z(ab(S, 3)[1])}</b>${eg(Q)}`;
      if (Q.pw) return `もとの波の平均パワー ＝ <b>${num(total(S), 3)}</b><br>${S.n} 次までの Σ|c<sub>k</sub>|² ＝ <b>${num(pw(S), 3)}</b>${eg(Q)}`;
      if (Q.w === 'tri') return `係数 ＝ 8／(k²π²)（奇数の k だけ）<br>1次 <b>${num(8 / Math.PI ** 2, 3)}</b>、3次 <b>${num(8 / 9 / Math.PI ** 2, 3)}</b>、5次 <b>${num(8 / 25 / Math.PI ** 2, 3)}</b>${eg(Q)}`;
      return `直流分 c<sub>0</sub> ＝ ${n0(Q.A ?? 1)} × ${num(S.d, 2)} ＝ <b>${num(c[0][0], 2)}</b><br>|c<sub>1</sub>| ＝ <b>${num(cx.abs(c[1]), 3)}</b>、|c<sub>2</sub>| ＝ <b>${z(cx.abs(c[2]))}</b>（基本波の振幅は 2 倍の ${num(2 * cx.abs(c[1]), 3)}）${eg(Q)}`;
    },
    say: (S) => {
      if (Q.ab) return S.s < 1e-9 ? '左右対称（偶信号）だから、cos の係数 a<sub>k</sub> だけが残るよ。' : S.s > 0.2499 ? '原点で点対称（奇信号）になった。今度は sin の係数 b<sub>k</sub> だけが残るんだ。' : 'どちらの対称でもないと、cos と sin の両方が要る。ずらしても、2つを合わせた大きさは変わらないよ。';
      if (Q.pw) return '足す数を増やすほど、棒の2乗の和がもとの波のパワーに近づく。時間で測っても、周波数で測っても同じなんだ。';
      if (Q.w === 'tri') return S.n >= 5 ? 'もう、もとの三角波とほとんど見分けがつかない。1／k² で速く減るからだよ。' : '1次だけでも形が近い。角のとがりは、高い次数を足すほど出てくるよ。';
      return S.n >= 9 ? '平らな所はよく合ってきた。でも段差のすぐ横のはみ出しは、いくら足しても消えないんだ。' : '足す数を増やすと、段差がだんだん急になる。急な変化には、高い周波数が要るんだね。';
    },
  };
}
// 幅を固定して周期 T だけ変える（横軸は 1／幅 を 1 とする）
export function linesFig(Q) {
  return {
    own: '最初の値に戻す', s: { m: Q.m ?? 5 },
    sliders: () => [range('m', '周期 T', 2, 20, 1)], fmt: (k, v) => `幅の ${v} 倍`,
    calc: () => ({ i: {}, ref: 1 }), paths: () => ({}),
    plot: (S) => {
      const X = (t) => 172 + 15.5 * t, F = (f) => 24 + 126 * f, y0 = 160, sc = (q) => (q < 1e-6 ? 1 : Math.abs(Math.sin(Math.PI * q) / (Math.PI * q)));
      let d = `M${X(-10.2)} 52`;
      for (let c = -Math.floor(10 / S.m) * S.m; c <= 10; c += S.m) d += `H${X(c - 0.5).toFixed(1)}V20H${X(c + 0.5).toFixed(1)}V52`;
      return svg(190, 'パルス列と線スペクトル', `${pa(`${d}H${X(10.2)}`, 'fl-ca')}${S.m <= 10 ? `${gl(X(0), 62, X(S.m), 62, 'fl-now')}${at(X(S.m / 2), 76, 'T')}` : at(X(0), 76, 'となりのパルスは枠の外')}${gl(24, y0, 336, y0)}${pa(curve((u) => [F(u * 2.45), y0 - 62 * sc(u * 2.45)], 150), 'fl-tan')}
        ${Array.from({ length: Math.floor(2.45 * S.m) + 1 }, (_, k) => stem(F(k / S.m), y0, y0 - 62 * sc(k / S.m), '', S.m > 12 ? 1.8 : 2.6)).join('')}${at(F(0), 174, '0')}${at(F(1), 174, '1／幅')}${at(F(2), 174, '2／幅')}${at(340, 188, '周波数', 'end')}`);
    },
    fml: (S) => `線の間隔 ＝ 1／T ＝ (1／幅) ÷ <b>${S.m}</b><br>最初の 0 ＝ 1／幅 ＝ 基本周波数の <b>${S.m} 倍</b>${eg(Q)}`,
    say: (S) => (S.m >= 14 ? '線がぎっしり並んで、点線とほとんど同じになった。T を無限に延ばした先が、フーリエ変換の連続スペクトルだよ。' : S.m <= 3 ? 'T を短くすると線の間隔が広がる。点線の形は、パルスの幅だけで決まるから動かないよ。' : '点線（包絡線）はパルスの幅で決まり、線の間隔は周期 T で決まる。別々の役割なんだ。'),
  };
}

// ---- 複素正弦波の回転
export function rotFig(Q) {
  const X = 172, Y0 = 72, R = 52, th = (S) => PI2 * S.t, T = (u) => 150 + 96 * u;
  return {
    period: 5, own: '最初に戻す', s: { m: Q.m || 'p', t: 0.1 },
    tabs: () => ({ k: 'm', list: [['p', 'ω＞0'], ['n', 'ω＜0'], ['c', '2つの平均']] }),
    calc: () => ({ i: {}, ref: 1 }), paths: () => ({}),
    plot: (S) => svg(262, '複素平面の上を回る点と、その実部', `<circle class="fl-gr2" cx="${X}" cy="${Y0}" r="${R}"/>${gl(X - 78, Y0, X + 78, Y0)}${gl(X, 8, X, 136)}${at(X + 82, Y0 + 4, '実軸', 'start')}${at(X + 5, 14, '虚軸', 'start')}
      ${S.m !== 'n' ? '<path class="fl-vec" data-v="a"/>' : ''}${S.m !== 'p' ? '<path class="fl-vec fl-b" data-v="b"/>' : ''}${gl(X, T(0), X, T(1.05))}${at(X + 6, 256, '時間 ↓', 'start')}${pa(curve((u) => [X + R * Math.cos(PI2 * u), T(u)], 80), 'fl-gr2')}<line class="fl-now" data-v="l"/>${pt(0, 0, S.m === 'n' ? ' fl-b' : '', 5, 'a')}${S.m === 'c' ? pt(0, 0, ' fl-b', 5, 'b') + pt(0, 0, '', 5, 'c') : ''}${pt(0, 0, '', 5, 'w')}${at(8, 200, '実部の波', 'start')}`),
    live: (S, C, el) => {
      const a = th(S), c = R * Math.cos(a), s = R * Math.sin(a), $ = (k) => el.querySelector(`[data-v="${k}"]`), sg = S.m === 'n' ? 1 : -1;
      $('a')?.setAttribute('d', `M${X} ${Y0}L${(X + c).toFixed(1)} ${(Y0 - s).toFixed(1)}`);
      $('b')?.setAttribute('d', `M${X} ${Y0}L${(X + c).toFixed(1)} ${(Y0 + s).toFixed(1)}`);
      move(el, 'a', X + c, Y0 + sg * s); move(el, 'b', X + c, Y0 + s); move(el, 'c', X + c, Y0); move(el, 'w', X + c, T(S.t));
      const l = $('l');
      l?.setAttribute('x1', X + c); l?.setAttribute('x2', X + c); l?.setAttribute('y1', Y0 + (S.m === 'c' ? 0 : sg * s)); l?.setAttribute('y2', T(S.t));
    },
    fml: (S) => (S.m === 'c' ? '(e<sup>jωt</sup>＋e<sup>−jωt</sup>)／2 ＝ <b>cos ωt</b>（虚部は打ち消し合う）' : `e<sup>jωt</sup> ＝ cos ωt＋j sin ωt、偏角 ＝ ωt → <b>${S.m === 'p' ? '反時計回り' : '時計回り'}</b>`),
    say: (S) => (S.m === 'c' ? '上下が逆の2本を平均すると、いつも実軸の上。だから実数の cos になるんだ。' : S.m === 'p' ? '時間がたつと角度が増えるので、反時計回り。影を実軸に落とすと cos の波になるよ。' : 'ω が負だと角度が減っていくので、時計回り。それでも実軸の影は同じ cos になるんだ。'),
  };
}

// ---- たたみ込み（h を裏返してずらし、重なりの面積を測る）
export const CONV = {
  ramp: { x: (t) => (t >= 0 && t <= 3 ? 1 : 0), h: (t) => (t >= 0 && t <= 1 ? 1 - t : 0), lo: -1, hi: 5, ymax: 0.6, u: '' },
  rect: { x: (t) => (t >= 0 && t <= 1 ? 1 : 0), h: (t) => (t >= 0 && t <= 1 ? 1 : 0), lo: -1, hi: 3, ymax: 1.15, u: 'T' },
};
export function conv(c, t) { // 中点の和。刻み 0.005（時刻は 0.05 刻みなので、段差と刻みの境目がそろう）
  const a = c.lo - 1, n = Math.round((c.hi - a) * 200), w = 1 / 200;
  let y = 0;
  for (let k = 0; k < n; k++) { const u = a + (k + 0.5) * w; y += c.x(u) * c.h(t - u) * w; }
  return y;
}
export function convFig(Q) {
  const c = CONV[Q.c], ny = (c.hi - c.lo) * 20, ys = Array.from({ length: ny + 1 }, (_, k) => conv(c, c.lo + k / 20)), X = (t) => 16 + (312 * (t - c.lo)) / (c.hi - c.lo), Y = (v) => 74 - 50 * v, Z = (v) => 168 - (60 * v) / c.ymax, U = (v) => (c.u && Number(n0(v)) ? `${n0(v) === '1' ? '' : n0(v)}${c.u}` : n0(v));
  const poly = (f) => curve((u) => { const t = c.lo + u * (c.hi - c.lo); return [X(t), Y(f(t))]; }, 624), ticks = Array.from({ length: c.hi - c.lo + 1 }, (_, k) => c.lo + k);
  return {
    own: '最初の値に戻す', s: { x: Q.t }, sliders: () => [range('x', '時刻 t', c.lo, c.hi - 0.5, 0.05)], fmt: (k, v) => U(v),
    calc: (S) => ({ i: {}, ref: 1, y: conv(c, S.x) }), paths: () => ({}),
    plot: (S, C) => svg(200, 'たたみ込みの重なりと出力', `${gl(16, 74, 328, 74)}<path class="fl-area2" d="M${X(c.lo)} 74${poly((t) => c.x(t) * c.h(S.x - t)).replace('M', 'L')}L${X(c.hi)} 74Z"/>${pa(poly(c.x), 'fl-ca')}${pa(poly((t) => c.h(S.x - t)), 'fl-cb')}${ticks.map((t) => at(X(t), 88, U(t))).join('')}${at(16, 12, '青：x(τ)　オレンジ：h(t−τ)', 'start')}
      ${gl(16, 168, 328, 168)}${pa(curve((u) => [X(c.lo + u * (c.hi - c.lo)), Z(ys[Math.round(u * ny)])], ny), 'fl-gr2')}${gl(X(S.x), 100, X(S.x), 168, 'fl-now')}${pt(X(S.x), Z(C.y))}${ticks.map((t) => at(X(t), 182, U(t))).join('')}${at(16, 112, '出力 y(t)', 'start')}${at(340, 197, '時刻 t', 'end')}`),
    fml: (S, C) => `y(t) ＝ 重なりの面積　→　y(${U(S.x)}) ＝ <b>${C.y > 0.0005 ? num(C.y, 3) : '0'}${c.u && C.y > 0.0005 ? ` ${c.u}` : ''}</b>${eg(Q)}`,
    say: (S) => {
      if (S.x <= 1e-9) return 'まだ重なっていないから、出力は 0。オレンジの形は、もとの h を左右に裏返したものだよ。';
      if (Q.c === 'rect') return S.x < 1 - 1e-9 ? '重なる幅がまっすぐ増えていくので、出力も直線で増えるよ。' : S.x < 1 + 1e-9 ? 'ぴったり重なった。ここが出力の最大だよ。' : S.x < 2 - 1e-9 ? '通り過ぎて、重なりが減っていく。だから出力は三角形になるんだ。' : '通り過ぎて、もう重ならない。出力は 0 に戻るよ。';
      return S.x < 1 - 1e-9 ? 'h がまだ一部しか入っていない。重なった分だけを足すんだ。' : S.x <= 3 + 1e-9 ? 'h が全部 x の中に入った。面積はずっと、三角形まるごとの 1／2 だよ。' : S.x < 4 - 1e-9 ? 'x の外へ出始めた。残っている部分だけが出力になるよ。' : '通り過ぎて、もう重ならない。出力は 0 だよ。';
    },
  };
}

// ---- z 平面と周波数特性。H(z) ＝ B(z)／A(z)（z⁻¹ の多項式）
export function zsys(k, S) {
  const c = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  if (k === 'ma') return { b: Array(S.M).fill(1 / S.M), a: [1], z: Array.from({ length: S.M - 1 }, (_, j) => c(1, (PI2 * (j + 1)) / S.M)), p: [] };
  if (k === 'h121') return { b: [0.25, 0.5, 0.25], a: [1], z: [[-1, 0], [-1, 0]], p: [] };
  if (k === 'diff') return { b: [1, -1], a: [1], z: [[1, 0]], p: [] };
  if (k === 'one') return { b: [1], a: [1, -S.a], z: [], p: [[S.a, 0]] };
  if (k === 'pz') return { b: [1, 1], a: [1, -S.a], z: [[-1, 0]], p: [[S.a, 0]] };
  const f = (S.phi * Math.PI) / 180;
  return { b: [1], a: [1, -2 * S.r * Math.cos(f), S.r ** 2], z: [], p: [c(S.r, f), c(S.r, -f)] };
}
export function zresp({ b, a }, w) {
  const P = (q) => q.reduce((s, x, n) => [s[0] + x * Math.cos(n * w), s[1] - x * Math.sin(n * w)], [0, 0]);
  return cx.div(P(b), P(a));
}
export function impulse({ b, a }, n) {
  const h = [];
  for (let k = 0; k < n; k++) h.push((b[k] || 0) - a.slice(1).reduce((s, x, j) => s + (k - j - 1 >= 0 ? x * h[k - j - 1] : 0), 0));
  return h;
}
export function zpFig(Q) {
  const X = 84, Y = 82, R = 56, n = 24, hz = (S) => (Q.fs ? `${num((S.w / 360) * Q.fs, 0)} Hz` : `${n0(S.w / 180)}π`);
  const calc = memo((S) => {
    const y = zsys(Q.k, S), pr = Math.max(0, ...y.p.map(cx.abs)), h = impulse(y, n), m = Array.from({ length: 121 }, (_, k) => cx.abs(zresp(y, (Math.PI * k) / 120)));
    return { i: {}, ref: 1, y, pr, h, m, stable: pr < 1 - 1e-9, H: cx.abs(zresp(y, (S.w * Math.PI) / 180)) };
  });
  return {
    own: '最初の値に戻す', s: { w: Q.w ?? 60, M: Q.M, a: Q.a, r: Q.r, phi: Q.phi },
    sliders: () => [range('w', '周波数 Ω', 0, 180, 3), ...(Q.k === 'ma' ? [range('M', '平均の点数', 2, 15, 1)] : Q.k === 'one' || Q.k === 'pz' ? [range('a', '極の位置', -0.95, Q.k === 'one' ? 1.1 : 0.95, 0.05)] : Q.k === 'res' ? [range('r', '極の半径 r', 0.3, 1.06, 0.01), range('phi', '極の角度 φ', 15, 165, 5)] : [])],
    fmt: (k, v, S) => (k === 'w' ? hz(S) : k === 'M' ? `${v} 点` : k === 'phi' ? `${v}°` : num(v, 2)),
    calc, paths: () => ({}),
    plot: (S, C) => {
      const a = (S.w * Math.PI) / 180, px = X + R * Math.cos(a), py = Y - R * Math.sin(a), P = (z) => [X + R * z[0], Y - R * z[1]], F = (u) => 184 + 148 * u, top = Math.max(...C.m), G = (v) => 134 - (108 * v) / top;
      const hm = Math.max(...C.h.map(Math.abs)), neg = Math.min(...C.h) < -1e-9, hy = neg ? 206 : 228, hs = (neg ? 24 : 46) / hm, seen = [];
      return svg(250, 'z 平面の極と零点、振幅特性、インパルス応答', `${gl(X - 74, Y, X + 74, Y)}${gl(X, 8, X, 156)}<circle class="fl-gr2" cx="${X}" cy="${Y}" r="${R}"/>${C.y.p.map((z) => pa(`M${px.toFixed(1)} ${py.toFixed(1)}L${P(z).map((v) => v.toFixed(1)).join(' ')}`, 'fl-dl fl-b')).join('')}${C.y.z.length <= 2 ? C.y.z.map((z) => pa(`M${px.toFixed(1)} ${py.toFixed(1)}L${P(z).map((v) => v.toFixed(1)).join(' ')}`, 'fl-dl')).join('') : ''}
        ${C.y.z.map((z) => { const q = P(z), k = q.map(Math.round).join(); const s = seen.includes(k) ? 7.5 : 4.5; seen.push(k); return `<circle class="fl-zr" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${s}"/>`; }).join('')}${C.y.p.map((z) => cross(...P(z), ' fl-b')).join('')}${pt(px, py)}${at(4, 14, 'z 平面', 'start')}
        ${gl(184, 134, 332, 134)}${C.stable ? `${pa(curve((u) => [F(u), G(C.m[Math.round(u * 120)])], 120), 'fl-ca')}${gl(F(S.w / 180), 26, F(S.w / 180), 134, 'fl-now')}${pt(F(S.w / 180), G(C.H))}${at(180, 30, n0(top), 'end')}` : at(258, 80, '発散するので描けない', 'middle', ' fl-hl')}${at(258, 14, '振幅特性 |H(Ω)|')}${at(F(0), 148, '0')}${at(F(0.5), 148, Q.fs ? `${Q.fs / 4}` : 'π／2')}${at(F(1), 148, Q.fs ? `${Q.fs / 2} Hz` : 'π', Q.fs ? 'end' : 'middle')}
        ${gl(24, hy, 332, hy)}${C.h.map((v, k) => stem(30 + 12.8 * k, hy, hy - v * hs)).join('')}${at(4, 170, 'インパルス応答 h[n]', 'start', ' fl-hl')}${at(340, 246, 'n →', 'end')}`);
    },
    fml: (S, C) => {
      const w = hz(S), l2 = C.stable ? `Ω ＝ ${w} で |H| ＝ <b>${num(C.H, 3)}</b>` : `極の大きさ ${num(C.pr, 2)} ≧ 1 → <b>${C.pr > 1 + 1e-9 ? '不安定' : '安定ではない'}</b>`;
      const l1 = Q.k === 'ma' ? `最初に消える周波数 ＝ ${Q.fs ? `${Q.fs}／${S.M} ＝ <b>${num(Q.fs / S.M, 0)} Hz</b>` : `2π／${S.M} ＝ <b>${n0(2 / S.M)}π</b>`}` : Q.k === 'res' ? `係数：2r cosφ ＝ <b>${num(2 * S.r * Math.cos((S.phi * Math.PI) / 180), 2)}</b>、−r² ＝ <b>${num(-(S.r ** 2), 2)}</b>` : Q.k === 'one' ? `h[n] ＝ ${S.a < 0 ? `(${num(S.a, 2)})` : num(S.a, 2)}<sup>n</sup>、極は z ＝ <b>${num(S.a, 2)}</b>` : Q.k === 'pz' ? `極 z ＝ <b>${num(S.a, 2)}</b>、零点 z ＝ <b>−1</b>` : Q.k === 'h121' ? '|H(Ω)| ＝ (1＋cosΩ)／2、零点 z ＝ −1（2つ重なる）' : '|H(Ω)| ＝ 2|sin(Ω／2)|、零点 z ＝ 1';
      return `${l1}<br>${l2}${eg(Q)}`;
    },
    say: (S, C) => {
      if (!C.stable) return C.pr > 1 + 1e-9 ? '極が円の外に出た。インパルス応答がどんどん大きくなって、止まらないよ。' : '極がちょうど円の上。応答が減らずに残り続けるから、安定とは言えないんだ。';
      if (Q.k === 'ma') return '○が零点。歩く点が○の上に来ると、出力がちょうど 0 になる。点数を増やすほど、通す範囲は 0 の近くだけに狭まるよ。';
      if (Q.k === 'h121') return 'z ＝ −1 に零点が2つ。高い周波数へ歩くほど零点に近づくので、なめらかに 0 へ落ちるよ。';
      if (Q.k === 'diff') return 'z ＝ 1（直流）に零点がある。変わらない成分を消して、速い変化だけを残す高域通過だよ。';
      if (Q.k === 'res') return S.r > 0.94 ? '極が円のすぐそば。山は高く鋭く、インパルス応答は長く続くよ。' : '×が極。歩く点が×の方向に来ると、いちばん近くなって山になる。r を 1 に近づけてみよう。';
      return S.a > 0 ? '×の極は Ω ＝ 0 の側。近い低周波が大きく、遠い高周波が小さい、低域通過になるよ。' : S.a < 0 ? '極が反対側へ移ると、今度は高い周波数が大きくなる。応答は、符号を変えながら減るよ。' : '極が原点にあると、どこを歩いても距離が同じ。極の影響はなくなるんだ。';
    },
  };
}

// ---- 量子化
const lev = (x, d, t) => (t === 'rise' ? (Math.floor(x / d) + 0.5) * d : Math.round(x / d) * d);
export const quant = (x, N, fs, t = 'rise') => { const d = fs / 2 ** N; return clamp(lev(x, d, t), -fs / 2 + d / 2, fs / 2 - d / 2); };
export function quantFig(Q) {
  const V = Q.fs ?? 2, u = Q.u ?? 'V', D = (S) => V / 2 ** S.N;
  if (Q.io) {
    return {
      own: '最初の値に戻す', s: { ty: Q.io, x: 0.3 }, tabs: () => ({ k: 'ty', list: [['rise', 'ミッドライズ型'], ['tread', 'ミッドトレッド型']] }),
      sliders: () => [range('x', '入力 x', -2.9, 2.9, 0.1)], fmt: (k, v) => `${num(v, 1)}Δ`, calc: (S) => ({ i: {}, ref: 1, y: lev(S.x, 1, S.ty) }), paths: () => ({}),
      plot: (S, C) => {
        const X = (v) => 172 + 34 * v, Y = (v) => 100 - 28 * v, st = [];
        for (let k = -3; k <= 3; k++) { const [a, b, y] = S.ty === 'rise' ? [k, k + 1, k + 0.5] : [k - 0.5, k + 0.5, k]; if (a < 3 && b > -3) st.push([Math.max(-3, a), Math.min(3, b), y]); }
        return svg(204, '量子化の入出力特性', `${gl(56, 100, 296, 100)}${gl(172, 6, 172, 194)}${pa(curve((q) => [X(-3 + 6 * q), Y(-3 + 6 * q)], 2), 'fl-tan')}${pa(st.map(([a, b, y], k) => `${k ? `V${Y(y)}` : `M${X(a)} ${Y(y)}`}H${X(b)}`).join(''), 'fl-ca')}${gl(X(S.x), 100, X(S.x), Y(C.y), 'fl-now')}${pt(X(S.x), Y(C.y), ' fl-b')}${at(300, 104, '入力 x', 'start')}${at(178, 14, '出力', 'start')}${[-2, -1, 1, 2].map((k) => at(X(k), 114, `${k < 0 ? '−' : ''}${Math.abs(k) === 1 ? '' : 2}Δ`)).join('')}`);
      },
      fml: (S, C) => `入力 ${num(S.x, 1)}Δ → 出力 <b>${num(C.y, 1)}Δ</b>、誤差 ＝ <b>${num(C.y - S.x, 1)}Δ</b>（最大で Δ／2）`,
      say: (S) => (S.ty === 'rise' ? '0 のところで階段が立ち上がる。小さな入力でも ±0.5Δ が出て、0 は出せないんだ。' : '0 のまわりが平らな段になっている。小さな揺れは、0 として出てくるよ。'),
    };
  }
  return {
    own: '最初の値に戻す', s: { N: Q.N ?? 3 }, sliders: () => [range('N', 'ビット数 N', 1, 10, 1)], fmt: (k, v) => `${v} ビット`, calc: () => ({ i: {}, ref: 1 }), paths: () => ({}),
    plot: (S) => {
      const X = (t) => 16 + 316 * t, w = (t) => (V / 2) * Math.sin(PI2 * t), Y = (v) => 60 - (96 * v) / V, E = (v) => 150 - (96 * v) / V;
      return svg(188, '量子化した波と誤差', `${gl(16, 60, 332, 60)}${pa(curve((t) => [X(t), Y(w(t))], 160), 'fl-gr2')}${pa(curve((t) => [X(t), Y(quant(w(t), S.N, V))], 632), 'fl-ca')}${gl(16, 150, 332, 150)}${pa(curve((t) => [X(t), E(quant(w(t), S.N, V) - w(t))], 632), 'fl-cb')}${at(16, 118, '誤差（同じ縮尺）', 'start', ' fl-hl')}${at(332, 184, '時間 →', 'end')}`);
    },
    fml: (S) => `Δ ＝ ${n0(V)}／2<sup>${S.N}</sup> ＝ <b>${num(D(S), D(S) < 0.1 ? 4 : 2)} ${u}</b>、雑音電力 ＝ Δ²／12 ＝ <b>${D(S) < 0.1 ? `${num((D(S) ** 2 / 12) * 1e6, 1)}×10<sup>−6</sup>` : num(D(S) ** 2 / 12, D(S) ** 2 / 12 < 1 ? 4 : 1)} ${u}²</b><br>SN 比 ＝ 1.76＋6.02×${S.N} ＝ <b>${num(1.76 + 6.02 * S.N, 1)} dB</b>${Q.rate ? `<br>伝送レート ＝ ${Q.rate} kHz × ${S.N} ＝ <b>${Q.rate * S.N} kbps</b>` : ''}${eg(Q)}`,
    say: (S) => (S.N <= 2 ? '段が粗いから、誤差もはっきり見える。1 ビット増やして見比べてみよう。' : S.N >= 7 ? 'もう目では見分けがつかない。それでも 1 ビット増やすごとに、SN 比は約 6 dB ずつ良くなるよ。' : '1 ビット増やすと段の幅が半分。雑音の電力は 1／4、つまり約 6 dB 良くなるんだ。'),
  };
}

// ---- 窓。M：片側の点数（長さ 2M＋1）
export const WIN = { rect: () => 1, hann: (u) => 0.5 + 0.5 * Math.cos(Math.PI * u), hamm: (u) => 0.54 + 0.46 * Math.cos(Math.PI * u), black: (u) => 0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(PI2 * u) };
export const sincLp = (n, wc) => (n ? Math.sin(wc * n) / (Math.PI * n) : wc / Math.PI);
export const symDtft = (h, w) => h.reduce((s, x, n) => s + (n ? 2 : 1) * x * Math.cos(n * w), 0); // h[−n] ＝ h[n]。h は n ≧ 0 の側
const WN = [['rect', '矩形窓<br>（切るだけ）'], ['hann', 'ハン窓'], ['hamm', 'ハミング窓'], ['black', 'ブラックマン窓']];
export function winFig(Q) {
  const wc = Math.PI / 4, half = (S) => Array.from({ length: S.M + 1 }, (_, n) => (Q.spec ? 1 : sincLp(n, wc)) * WIN[S.w](n / (S.M + (S.w === 'rect' ? 0 : 1))));
  const SL = { rect: '約 −13', hann: '約 −31', hamm: '約 −43', black: '約 −57' }, ML = { rect: '4π', hann: '8π', hamm: '8π', black: '12π' };
  return {
    own: '最初の値に戻す', s: { M: Q.M ?? 12, w: Q.w || 'rect' }, buttons: () => [{ k: 'w', list: WN }], sliders: () => [range('M', '残す長さ', 4, 30, 1)], fmt: (k, v) => `${2 * v + 1} 点`,
    calc: () => ({ i: {}, ref: 1 }), paths: () => ({}),
    plot: (S) => {
      const h = half(S), X = (n) => 172 + 5.1 * n, F = (u) => 30 + 302 * u, m = Math.max(...h.map(Math.abs)), y0 = Q.spec ? 70 : 60, H = (v) => y0 - ((Q.spec ? 52 : 44) * v) / m, h0 = symDtft(h, 0);
      const st = Array.from({ length: 2 * S.M + 1 }, (_, k) => k - S.M).map((n) => stem(X(n), y0, H(h[Math.abs(n)]), '', 2)).join('');
      const G = Q.spec ? (w) => 104 - 1.1 * Math.max(-80, 20 * Math.log10(Math.abs(symDtft(h, w) / h0) + 1e-9)) : (w) => 176 - 62 * symDtft(h, w);
      const ax = Q.spec ? [0, -20, -40, -60].map((d) => gl(30, 104 - 1.1 * d, 332, 104 - 1.1 * d) + at(26, 108 - 1.1 * d, num(d, 0), 'end')).join('') + at(332, 100, '[dB]', 'end') : `${gl(30, 176, 332, 176)}${gl(30, 114, 332, 114)}${at(26, 180, '0', 'end')}${at(26, 118, '1', 'end')}${pa(`M30 114H${F(0.25)}V176H332`, 'fl-tan')}`;
      return svg(212, 'インパルス応答と周波数特性', `${gl(10, y0, 334, y0)}${st}${at(10, 12, Q.spec ? '窓 w[n]' : 'h[n]×窓', 'start', ' fl-hl')}${ax}${pa(curve((u) => [F(u), G(Math.PI * u)], Q.spec ? 480 : 240), 'fl-ca')}${at(F(0), 206, '0')}${at(F(0.25), 206, 'π／4')}${at(F(0.5), 206, 'π／2')}${at(F(1), 206, 'π')}`);
    },
    fml: (S) => (Q.spec ? `メインローブの幅 ≒ <b>${ML[S.w]}／N</b>（N ＝ ${2 * S.M + 1} 点）<br>サイドローブの高さ ＝ <b>${SL[S.w]} dB</b>` : `h[0] ＝ (π／4)／π ＝ <b>1／4</b>、h[4] ＝ <b>0</b><br>通過帯のいちばん高い所 ＝ <b>${num(Math.max(...Array.from({ length: 200 }, (_, k) => symDtft(half(S), (wc * k) / 200))), 3)}</b>（理想は 1）`) + eg(Q),
    say: (S) => (Q.spec
      ? { rect: '山は細いけれど、すそが高い。近くの弱い信号が、すそに埋もれやすいよ。', hann: '端をなめらかに落とすと、すそがぐっと下がる。かわりに山は太くなるんだ。', hamm: 'すぐ横のすそを特に低くした窓。山の太さはハン窓とほぼ同じだよ。', black: 'すそはいちばん低い。そのぶん山はいちばん太くて、近い周波数を見分けにくいよ。' }[S.w]
      : S.w === 'rect' ? '急に切ると、角のところが波打つ。長くすると波は細かくなるけれど、高さはほとんど減らないんだ。' : 'なめらかに小さくすると、波打ちが消えた。かわりに、通す・止めるの境目は少しゆるくなるよ。'),
  };
}

// ---- 補間
export const interp = (x, t, m) => { // m：'0'・'1'・'s'（sinc）
  const n = Math.floor(t + 1e-9);
  if (m === '0') return x[Math.min(n, x.length - 1)];
  if (m === '1') { const u = t - n; return n >= x.length - 1 ? x[x.length - 1] : x[n] + (x[n + 1] - x[n]) * u; }
  return x.reduce((s, v, k) => { const q = Math.PI * (t - k); return s + v * (Math.abs(q) < 1e-9 ? 1 : Math.sin(q) / q); }, 0);
};
export function interpFig(Q) {
  const x = Q.x, N = x.length - 1, lo = Math.min(0, ...x), hi = Math.max(...x), X = (t) => 22 + (300 * t) / N, Y = (v) => 126 - (100 * (v - lo)) / (hi - lo), nm = [['0', '0次補間'], ['1', '1次補間'], ...(Q.s0 ? [] : [['s', '理想（sinc）']])];
  return {
    own: '最初の値に戻す', s: { m: Q.m ?? '0', t2: Q.t }, tabs: () => ({ k: 'm', list: nm }), sliders: () => [range('t2', '時刻 t', 0, N, 0.05)], fmt: (k, v) => `${num(v, 2)}T`,
    onSet: (S) => { S.m = String(S.m); }, calc: (S) => ({ i: {}, ref: 1, y: interp(x, S.t2, String(S.m)) }), paths: () => ({}),
    plot: (S, C) => {
      const m = String(S.m);
      return svg(160, '標本値のあいだをつなぐ補間', `${gl(22, Y(0), 322, Y(0))}${m === 's' ? x.map((v, k) => pa(curve((u) => [X(u * N), Y(interp(x.map((q, j) => (j === k ? v : 0)), u * N, 's'))], 100), 'fl-dl')).join('') : ''}${pa(curve((u) => [X(u * N), Y(interp(x, u * N, m))], m === '0' ? 600 : 200), 'fl-ca')}${gl(X(S.t2), 20, X(S.t2), 134, 'fl-now')}${x.map((v, k) => stem(X(k), Y(0), Y(v), ' fl-off', 3.4)).join('')}${pt(X(S.t2), Y(C.y), ' fl-b')}${x.map((_, k) => at(X(k), 150, k ? `${k === 1 ? '' : k}T` : '0')).join('')}`);
    },
    fml: (S, C) => { const n = Math.min(N - 1, Math.floor(S.t2 + 1e-9)), u = S.t2 - n, m = String(S.m); return `${m === '0' ? `直前の標本値をそのまま → <b>${num(C.y, 2)}</b>` : m === '1' ? `${n0(x[n])}＋(${n0(x[n + 1])}−${x[n] < 0 ? `(${n0(x[n])})` : n0(x[n])})×${num(u, 2)} ＝ <b>${num(C.y, 2)}</b>` : `全部の標本値の sinc を足す → <b>${num(C.y, 2)}</b>`}${eg(Q)}`; },
    say: (S) => ({ 0: '次の標本が来るまで、同じ値を持ち続ける。階段の角が、余計な高い周波数になるよ。', 1: 'となりの2点を直線で結ぶ。階段よりなめらかだけど、角はまだ残っているね。', s: '薄い線が1点ずつの sinc。どれもほかの標本の所ではちょうど 0 だから、足しても標本値は崩れない。左右にずっと続くので、そのままでは作れないんだ。' }[String(S.m)]),
  };
}

// ---- 正弦波を入れ続けたときの出力（1次・2次）。H(jω) の大きさと位相
export function hjw(Q, w) {
  if (Q.o === 1) return cx.div([Q.K ?? 1, 0], [1, w / Q.wn]);
  const x = w / Q.wn;
  return cx.div([Q.K ?? 1, 0], [1 - x * x, 2 * Q.z * x]);
}
export function sineFig(Q) {
  const A = Q.A ?? 1, W = Q.wmax ?? 3 * Q.wn, U = Q.u ?? '', q = (S) => ({ ...Q, z: S.z });
  const deg = (h) => { let a = (cx.arg(h) * 180) / Math.PI; if (a > 1e-9) a -= 360; return Math.abs(a) < 1e-9 ? 0 : a; };
  return {
    own: '最初の値に戻す', s: { w: Q.w, z: Q.z }, period: 4,
    sliders: () => [range('w', '入力の ω', W / 60, W, W / 60), ...(Q.o === 2 ? [range('z', '減衰係数 ζ', 0.1, 1.2, 0.05)] : [])], fmt: (k, v) => (k === 'w' ? `${n0(v, W < 10 ? 2 : W < 300 ? 1 : 0)}` : num(v, 2)),
    calc: (S) => { const h = hjw(q(S), S.w); return { i: {}, ref: 1, g: cx.abs(h), d: deg(h) }; }, paths: () => ({}),
    plot: (S, C) => {
      const gm = Math.max(...Array.from({ length: 121 }, (_, k) => cx.abs(hjw(q(S), (W * k) / 120)))), F = (w) => 30 + (302 * w) / W, G = (v) => 200 - (58 * v) / Math.max(gm, (Q.K ?? 1) * 1.05), K = Q.K ?? 1;
      return svg(232, '入力と出力の波、ゲインの曲線', `${gl(12, 58, 332, 58)}<path class="fl-gr2" data-v="x"/><path class="fl-ca" data-v="y"/>${at(12, 126, '灰：入力　青：出力（どちらも K で割った大きさ）'.replace('（どちらも K で割った大きさ）', K === 1 ? '' : '（K で割った大きさ）'), 'start')}${gl(30, 200, 332, 200)}${gl(30, G(K), 332, G(K))}${at(26, G(K) + 4, K === 1 ? '1' : 'K', 'end')}${pa(curve((u) => [F(u * W), G(cx.abs(hjw(q(S), u * W)))], 160), 'fl-ca')}${gl(F(Q.wn), 140, F(Q.wn), 200, 'fl-now')}${pt(F(S.w), G(C.g), ' fl-b')}${at(F(Q.wn), 214, Q.o === 1 ? 'ω<tspan dy="2" font-size="8">c</tspan>' : 'ω<tspan dy="2" font-size="8">n</tspan>')}${at(30, 214, '0')}${at(340, 228, `角周波数 ω${U ? ` [${U}]` : ''}`, 'end')}${at(34, 138, 'ゲイン', 'start', ' fl-hl')}`);
    },
    live: (S, C, el) => {
      const n = 2.2 * Math.max(0.5, Math.min(2.2, S.w / Q.wn)), k = 50 / Math.max(1, C.g / (Q.K ?? 1)), f = (a, ph) => curve((u) => [12 + 320 * u, 58 - k * a * Math.cos(PI2 * (n * u - S.t) + ph)], 160);
      el.querySelector('[data-v="x"]')?.setAttribute('d', f(1, 0));
      el.querySelector('[data-v="y"]')?.setAttribute('d', f(C.g / (Q.K ?? 1), (C.d * Math.PI) / 180));
    },
    fml: (S, C) => `ω ＝ ${n0(S.w, 2)}${U ? ` ${U}` : ''} で、振幅は <b>${num(C.g, 3)} 倍</b>${A !== 1 ? `（${n0(A)} → ${num(A * C.g, 2)}）` : ''}、位相は <b>${num(C.d, 0)}°</b>${Q.o === 2 ? `<br>${S.z < Math.SQRT1_2 ? `山の高さ ＝ K／(2ζ√(1−ζ²)) ＝ <b>${num((Q.K ?? 1) / (2 * S.z * Math.sqrt(1 - S.z ** 2)), 2)}</b>` : 'ζ ≧ 1／√2 なので、<b>山はできない</b>'}` : ''}${eg(Q)}`,
    say: (S) => (Q.o === 1 ? (S.w < Q.wn * 0.5 ? 'ゆっくりした波なら、ほとんどそのまま通るよ。' : S.w > Q.wn * 1.6 ? '速い波にはついていけなくて、小さく遅れた波が出てくるよ。' : '遮断角周波数のあたり。振幅は 1／√2、位相の遅れは 45° が目印だよ。周波数は変わらないんだ。') : S.z < Math.SQRT1_2 ? 'ζ が小さいと、ω<sub>n</sub> の近くだけ大きく揺れる。これが共振だよ。ζ を小さくするほど山は高くなるんだ。' : '減衰が強くて、どの周波数でも定常ゲインより大きくならない。共振しないよ。'),
  };
}
export { sb };
