// 1.78.0 解説の動く図：アンテナ（電波が離れるようす・近傍界と遠方界・放射の向き・半波長の電流・放射抵抗・受信の整合・大きさと放射抵抗・放物面・2 つの波源・対数周期）
import { ln, tx, dot, resV, resH, sb, num, note, range, bars } from './figflow.js';
import { PI2, curve, at, gl, pa, pt, box, svg, n0, clamp, cx } from './figplot.js';

const eg = (Q) => (Q.eg ? note(Q.eg) : '');
const still = { calc: () => ({ i: {}, ref: 1 }), paths: () => ({}) };
const Z0 = 377, deg = Math.PI / 180;
const s2 = (a, b) => `${a}<tspan dy="2" font-size="8">${b}</tspan><tspan dy="-2">\u200b</tspan>`;
// 大きい数・小さい数を 10 の何乗で書く
export const sci = (x, d = 1) => { if (!x) return '0'; const e = Math.floor(Math.log10(Math.abs(x)) + 1e-9); return e >= -2 && e <= 3 ? num(x, Math.max(0, d - e)) : `${num(x / 10 ** e, d)}×10<sup>${num(e, 0)}</sup>`; };
export const len = (m) => (m >= 999.5 ? `${n0(m / 1000)} km` : m >= 0.9995 ? `${n0(m)} m` : m >= 0.00995 ? `${n0(m * 100)} cm` : `${n0(m * 1000)} mm`);
export const freq = (f) => (f >= 1e9 ? `${n0(f / 1e9, 1)} GHz` : `${num(f / 1e6, f < 1e7 ? 1 : 0)} MHz`);
const src = (x, y) => `<circle class="fl-w fl-box" cx="${x}" cy="${y}" r="11"/><path class="fl-w" d="M${x - 6} ${y}q3 -7 6 0t6 0"/>`;

// ---- 微小な電流から離れていく電気力線。sin²θ・f(x) が一定の線が、そのまま電気力線になる（x ＝ k₀r）
export const fieldF = (x, w) => Math.cos(w - x) / x - Math.sin(w - x);
export function fieldPath(w, L, k, xm) { // k：1 rad あたりの長さ（図の座標）
  const P = [], N = 260, X = (j) => 0.5 + (xm * j) / N, ok = (x) => fieldF(x, w) / L >= 1;
  let run = null;
  const edge = (a, b) => { for (let j = 0; j < 14; j++) { const m = (a + b) / 2; if (ok(m) === ok(a)) a = m; else b = m; } return (a + b) / 2; };
  const put = (x) => { const s = Math.sqrt(Math.min(1, Math.max(0, L / fieldF(x, w)))), c = Math.sqrt(1 - s * s); run.p.push([k * x * s, k * x * c]); };
  for (let j = 0; j <= N; j++) {
    const o = ok(X(j));
    if (o && !run) { run = { p: [], z: j > 0 }; if (j) run.p.push([k * edge(X(j - 1), X(j)), 0]); }
    if (o) put(X(j));
    if (run && (!o || j === N)) { if (!o) run.p.push([k * edge(X(j - 1), X(j)), 0]); P.push(run); run = null; }
  }
  const f = (a) => a.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
  return P.flatMap(({ p, z }) => [1, -1].map((m) => { const u = p.map(([x, y]) => [172 + m * x, 96 - y]), d = p.map(([x, y]) => [172 + m * x, 96 + y]).reverse(); return `M${f(u.concat(d))}${z ? 'Z' : ''}`; })).join('');
}
export function emitFig(Q) {
  return {
    own: '最初の値に戻す', period: 6, s: { z: 1.5, t: 0.1 }, ...still, sliders: () => [range('z', '見る範囲', 0.6, 2.5, 0.1)], fmt: (k, v) => `${num(v, 1)} 波長`,
    plot: (S) => `${svg(192, '微小な電流から離れていく電気力線', `<path class="fl-ca" data-v="p"/><path class="fl-cb" data-v="n"/><path class="fl-w" d="M172 88V104"/><circle data-v="a" cx="172" cy="87" r="4"/><circle data-v="b" cx="172" cy="105" r="4"/>${gl(172, 186, 172 + 164 / S.z, 186, 'fl-now')}${at(172 + 82 / S.z, 181, '1 波長', 'middle', ' fl-hl')}`)}`,
    live: (S, C, el) => {
      const w = PI2 * S.t, k = 164 / S.z / PI2, xm = PI2 * S.z * 1.25, q = Math.cos(w), $ = (v) => el.querySelector(`[data-v="${v}"]`);
      for (const [v, m] of [['p', 1], ['n', -1]]) $(v)?.setAttribute('d', [0.2, 0.5, 0.85].map((L) => fieldPath(w, m * L, k, xm)).join(''));
      $('a')?.setAttribute('class', q > 0 ? 'fl-pt' : 'fl-pt fl-b'); $('b')?.setAttribute('class', q > 0 ? 'fl-pt fl-b' : 'fl-pt');
    },
    cap: () => '青と赤は、電気力線の向きが逆。真ん中の丸は端にたまった電荷',
    fml: () => `電荷が 1 往復する間に、電気力線は外へ <b>1 波長</b>分だけ進む${eg(Q)}`,
    say: (S) => (S.z < 1.1 ? '電荷の符号が入れかわるところを見てみよう。根もとがなくなった線が、閉じて輪になるよ。' : '遠くへ行くほど、輪の外側は「進む向きに直角」に並んでいく。だから遠方では E<sub>θ</sub> だけが残るんだ。'),
  };
}

// ---- 近傍界と遠方界。x ＝ k₀r
export const eTerm = (x) => cx.abs([1 / x - 1 / x ** 3, -1 / x ** 2]);
export const ehRatio = (x) => cx.abs([1 - 1 / x ** 2, -1 / x]) / cx.abs([1, -1 / x]);
export function nearFig(Q) {
  const X = (l) => 42 + 96 * (l + 2), R = Q.m === 'eh', ax = [-2, -1, 0, 1].map((l) => gl(X(l), 12, X(l), 146) + at(X(l), 160, n0(10 ** l), l === 1 ? 'end' : 'middle')).join('') + at(330, 174, '距離 ÷ 波長', 'end');
  const Y = R ? (v) => 80 - 29 * Math.log10(v) : (v) => 64 - 14 * Math.log10(v), C = (f, c) => pa(curve((q) => { const l = -2 + 3 * q; return [X(l), Y(f(PI2 * 10 ** l))]; }, 90), c), b = 1 / PI2;
  return {
    own: '最初の値に戻す', s: { l: Q.l ?? -1.5 }, ...still, sliders: () => [range('l', '離れる距離 r', -2, 1, 0.02)], fmt: (k, v) => (Q.lam ? len(Q.lam * 10 ** v) : `${n0(10 ** v, v < -1 ? 3 : 2)}λ`),
    plot: (S) => {
      const x = PI2 * 10 ** S.l, now = gl(X(S.l), 12, X(S.l), 146, 'fl-now');
      if (R) return svg(178, '電界と磁界の比', `${ax}${[0.01, 0.1, 1, 10, 100].map((v) => at(38, Y(v) + 4, v, 'end')).join('')}${gl(42, 80, 330, 80, 'fl-tan')}${C(ehRatio, 'fl-ca')}${C((v) => 1 / ehRatio(v), 'fl-cb')}${now}${pt(X(S.l), Y(ehRatio(x)))}${pt(X(S.l), Y(1 / ehRatio(x)), ' fl-b')}${at(140, 34, '線状電流', 'start', ' fl-hl')}${at(140, 134, 'ループ電流', 'start', ' fl-hl')}`);
      return svg(178, '電界の 3 つの項', `${box(X(-2), 12, X(Math.log10(b)) - X(-2), 134, 'fl-area')}${ax}${C((v) => 1 / v ** 3, 'fl-cb')}${C((v) => 1 / v ** 2, 'fl-tan')}${C((v) => 1 / v, 'fl-ca')}${now}${pt(X(S.l), Y(1 / x))}${pt(X(S.l), Y(1 / x ** 3), ' fl-b')}${at(X(-1.95), 140, '近傍界', 'start')}${at(326, 24, '遠方界', 'end')}`);
    },
    cap: () => (R ? '縦の目盛り：電界 ÷ 磁界（377 Ω を 1 とする）' : '赤：1／(k₀r)³　点線：1／(k₀r)²　青：1／(k₀r)（目盛りは対数）'),
    fml: (S) => {
      const x = PI2 * 10 ** S.l, k = `k<sub>0</sub>r ＝ 2π×${n0(10 ** S.l, 3)} ＝ <b>${n0(x, 2)}</b>`;
      if (R) return `${k}<br>電界 ÷ 磁界：線状 <b>${sci(Z0 * ehRatio(x), 1)} Ω</b>、ループ <b>${sci(Z0 / ehRatio(x), 1)} Ω</b>${eg(Q)}`;
      return `${k}${Q.lam ? `、k<sub>0</sub>r ＝ 1 は r ＝ <b>${num(Q.lam * b, 2)} m</b>` : ''}<br>1乗の項 <b>${sci(1 / x)}</b>、3乗の項 <b>${sci(1 / x ** 3)}</b>${Q.dbl ? `<br>距離を 2 倍にすると、電界は <b>${num(eTerm(2 * x) / eTerm(x), 2)} 倍</b>、出ていく電力の密度は <b>0.25 倍</b>` : ''}${eg(Q)}`;
    },
    say: (S) => {
      const x = PI2 * 10 ** S.l;
      if (R) return x < 0.7 ? '近くでは正反対。線状電流は両端の電荷のせいで電界が、ループは小さな磁石なので磁界が強いよ。' : x < 3 ? 'ちょうど境目のあたり。ここを過ぎると、2 本の線がくっつき始めるよ。' : '離れると、どちらの波源でも 377 Ω。もう元の形は関係なくなるんだ。';
      return x < 0.7 ? '近くでは 3 乗の項がいちばん大きい。これは行ったり来たりするだけで、遠くへは出ていかない分だよ。' : x < 1.5 ? '3 本の線がここで交わる。k₀r ＝ 1 が、近傍と遠方の境目の目安だよ。' : '3 乗と 2 乗の項は先に消えて、1／r の項だけが残った。これが遠くまで届く電波なんだ。';
    },
  };
}

// ---- 微小線状アンテナの放射の向き。電力は sin²θ に比例
export const patP = (a) => Math.sin(a * deg) ** 2;
export function patFig(Q) {
  const R = 82, O = [172, 92], P = (a, r) => [O[0] + R * r * Math.sin(a * deg), O[1] - R * r * Math.cos(a * deg)];
  return {
    own: '最初の値に戻す', s: { m: Q.m || 'E', a: Q.a ?? 30 }, ...still, tabs: () => ({ k: 'm', list: [['E', 'E面（棒を横から）'], ['H', 'H面（棒の先から）']] }),
    sliders: (S) => [range('a', S.m === 'E' ? '軸からの角度 θ' : '見る向き', 0, S.m === 'E' ? 180 : 355, S.m === 'E' ? 1 : 5)], fmt: (k, v) => `${num(v, 0)}°`, fix: (S) => { if (S.m === 'E') S.a = Math.min(S.a, 180); },
    plot: (S) => {
      const E = S.m === 'E', f = (a) => (E ? patP(a) : 1), [x, y] = P(S.a, f(S.a)), [u, v] = P(S.a, 1.08), w = (a, b) => `M${O}L${P(a, 1.05)}A${R * 1.05} ${R * 1.05} 0 0 1 ${P(b, 1.05)}Z`;
      return svg(186, '放射の強さと向き', `${E && Q.hp ? pa(w(45, 135), 'fl-band') + pa(w(225, 315), 'fl-band') : ''}${gl(172, 4, 172, 180)}${gl(66, 92, 278, 92)}${Q.iso ? `<circle class="fl-tan" cx="172" cy="92" r="${(R * 2) / 3}"/>` : ''}${pa(`${curve((q) => P(360 * q, f(360 * q)), 180)}Z`, 'fl-tri')}${gl(172, 92, u, v, 'fl-now')}${E ? '<path class="fl-w" style="stroke-width:4" d="M172 84V100"/>' : dot(172, 92)}${pt(x, y, ' fl-b')}${E ? at(178, 12, 'z（電流の向き）', 'start') : ''}${E && Q.hp ? at(264, 40, '45°', 'start') + at(264, 152, '135°', 'start') : ''}`);
    },
    cap: () => (Q.iso ? '青：電力の強さ　点線：同じ電力を全方向へ均等に出したとき' : '真ん中からの長さが、その向きへ出る電力の強さ'),
    fml: (S) => (S.m === 'H' ? '棒の先から見ると、どの向きも sinθ ＝ 1 → 電力は<b>どこでも同じ</b>' : `電界 sin ${num(S.a, 0)}° ＝ <b>${num(Math.sin(S.a * deg), 2)} 倍</b>、電力 sin² ＝ <b>${num(patP(S.a), 2)} 倍</b>${Q.hp ? '<br>電力が半分になるのは 45° と 135° → 半値幅 <b>90°</b>' : ''}${Q.iso ? '<br>平均は最大の 2／3 → 指向性利得 1 ÷ (2／3) ＝ <b>1.5</b>' : ''}`) + eg(Q),
    say: (S) => (S.m === 'H' ? '棒を先から見れば、どっちから見ても同じ。だから H面は円になるよ。' : S.a < 8 || S.a > 172 ? '電流の軸の方向には、まったく電波が出ない。ドーナツの穴だよ。' : Math.abs(S.a - 90) < 6 ? '真横がいちばん強い。全体で出す電力は変わらず、ここへ集まっているんだ。' : Math.abs(S.a - 45) < 1 || Math.abs(S.a - 135) < 1 ? 'ちょうど電力が半分。電界で見ると 0.71 倍の所だよ。' : '真横から離れるほど弱くなる。電力は sin の 2 乗なので、電界より急に減るよ。'),
  };
}

// ---- 半波長ダイポールと、地板の上の 1/4 波長モノポール。電流は中央で最大、端で 0
export function dipFig(Q) {
  const X = [32, 67, 102, 137, 166, 178, 207, 242, 277, 312], V = [16, 36, 56, 76, 96, 116, 136], iz = (z) => Math.cos(Math.PI * z), W = 280, Y = (i) => 60 - 44 * i;
  const seg = (S) => (S.m === 'half' ? [0, 1, 2, 3, 5, 6, 7, 8].map((j) => [`s${j}`, `M${X[j]} 50H${X[j + 1]}`, iz(((X[j] + X[j + 1]) / 2 - 172) / W)]) : [0, 1, 2, 3, 4, 5].map((j) => [`v${j}`, `M172 ${V[j + 1]}V${V[j]}`, iz(((V[j] + V[j + 1]) / 2 - 76) / 120), j > 2]));
  const f = (S) => 1e6 * 10 ** S.lf;
  return {
    h: 150, aria: 'アンテナの上を流れる電流', own: '最初の値に戻す', period: 3, s: { m: Q.m || 'half', lf: Math.log10(Q.f ?? 150), t: 0 },
    tabs: () => ({ k: 'm', list: [['half', '1／2 波長ダイポール'], ['mono', '1／4 波長＋地板']] }),
    sliders: (S) => (S.m === 'half' ? [range('lf', '周波数', 1.5, 3.7, 0.01)] : []), fmt: (k, v) => freq(1e6 * 10 ** v),
    paths: (S) => ({ ...Object.fromEntries(seg(S).map(([k, d, , im]) => [k, [d, im ? ' fl-b' : '']])), ...(S.m === 'half' ? { fa: ['M166 50V96'], fb: ['M178 96V50'] } : { fa: ['M150 104V76H172'] }) }),
    svg: (S) => (S.m === 'half' ? `${ln('M32 50H166V88M312 50H178V88')}${src(172, 98)}${gl(32, 32, 312, 32)}${ln('M32 27V37M312 27V37')}${tx(172, 24, '1／2 波長', 'middle')}${tx(172, 126, '給電点', 'middle')}`
      : `${pa('M40 76H304', 'fl-w')}${pa(Array.from({ length: 22 }, (_, k) => `M${50 + 12 * k} 76l-7 8`).join(''), 'fl-gr2')}${ln('M172 76V16')}${pa('M172 76V136', 'fl-tan')}${src(150, 110)}${ln('M150 99V84')}${tx(184, 34, '1／4 波長の棒')}${tx(184, 126, '鏡像（ほんとうはない）')}${tx(298, 68, '地板', 'end')}`),
    calc: (S) => { const c = Math.cos(PI2 * S.t); return { c, i: { ...Object.fromEntries(seg(S).map(([k, , a]) => [k, a * c])), fa: c, fb: c }, ref: 1 }; },
    plot: (S) => (S.m === 'mono' ? bars([{ t: 'ダイポール', v: 73, s: '73 Ω（上下に出る）' }, { t: 'モノポール', v: 36.5, s: '36.5 Ω（上だけ）', c: ' fl-b' }], 110)
      : svg(120, '電流の分布と実効長', `${gl(20, 60, 324, 60)}${box(172 - W / Math.PI, 16, (2 * W) / Math.PI, 44)}${pa(curve((q) => [32 + W * q, Y(iz(q - 0.5))], 60), 'fl-tan')}${pa(curve((q) => [32 + W * q, Y(-iz(q - 0.5))], 60), 'fl-tan')}<path class="fl-ca" data-v="i"/>${at(172, 116, '四角の横幅 ＝ 実効長（面積は山と同じ）', 'middle', ' fl-hl')}`)),
    live: (S, C, el) => el.querySelector('[data-v="i"]')?.setAttribute('d', curve((q) => [32 + W * q, Y(C.c * iz(q - 0.5))], 60)),
    fml: (S) => {
      const l = 3e8 / f(S);
      if (S.m === 'mono') return `同じ電流で、出ていく電力は半分 → 放射抵抗 ＝ 73／2 ＝ <b>36.5 Ω</b>${eg(Q)}`;
      return `波長 <b>${len(l)}</b> → 長さ λ／2 ＝ <b>${len(l / 2)}</b>、実効長 λ／π ＝ <b>${len(l / Math.PI)}</b>（64 %）${Q.E ? `<br>誘起電圧 ＝ ${num(Q.E, 1)} mV/m × ${num(l / Math.PI, 2)} m ＝ <b>${num((Q.E * l) / Math.PI, 1)} mV</b>` : ''}${Q.ra ? '<br>放射抵抗は、周波数によらず <b>約 73 Ω</b>' : ''}${eg(Q)}`;
    },
    say: (S) => (S.m === 'mono' ? '地板に映った鏡像にも、同じ向きの電流が流れているのと同じ。上半分だけ見れば、半波長ダイポールそのものだよ。' : '電流は真ん中がいちばん太くて、端では 0。端はあまり電波を出していないので、実効長は実際の長さより短いんだ。'),
  };
}

// ---- 送信アンテナの等価回路。放射抵抗と損失の抵抗に同じ電流が流れる
export const antPow = ({ I, Ra, Rl }) => ({ pr: (Ra * I * I) / 2, pl: (Rl * I * I) / 2, eta: Ra / (Ra + Rl) });
export function antFig(Q) {
  const ra = (S) => 10 ** S.lr, r = (x) => `${x < 0.1 ? num(x, 3) : x < 10 ? num(x, 2) : num(x, 0)} Ω`, W = (p) => (p >= 1 ? `${num(p, 2)} W` : `${sci(p * 1000)} mW`);
  return {
    h: 132, aria: '送信アンテナの等価回路', own: '最初の値に戻す', period: 2.4, s: { lr: Math.log10(Q.ra ?? 73), rl: Q.rl ?? 1, t: 0 },
    buttons: () => [{ k: 'lr', list: [[Math.log10(0.08), '微小な線状'], [Math.log10(73), '1／2 波長']] }], sliders: () => [range('lr', '放射抵抗 R<sub>a</sub>', -2, 2.4, 0.02), range('rl', '損失の抵抗', 0, 5, 0.1)], fmt: (k, v) => (k === 'lr' ? r(10 ** v) : `${num(v, 1)} Ω`),
    paths: () => ({ a: ['M60 112V24H284V112H60'] }), calc: (S) => ({ i: { a: Math.cos(PI2 * S.t) }, ref: 1 }),
    svg: () => `${ln('M60 57V24H140M168 24H284V54M284 82V112H60V79')}${src(60, 68)}${resH(140, 24)}${resV(284, 54)}${tx(154, 46, '損失（熱になる）', 'middle')}${tx(270, 64, sb('R', 'a'), 'end')}${tx(270, 82, '電波で出る分', 'end')}${tx(80, 72, `${n0(Q.I ?? 0.2)} A（最大値）`)}`,
    plot: (S) => { const p = antPow({ I: Q.I ?? 0.2, Ra: ra(S), Rl: S.rl }), m = p.pr + p.pl; return bars([{ t: '電波', v: p.pr / m, s: `${num((100 * p.pr) / m, 1)} %` }, { t: '熱', v: p.pl / m, s: `${num((100 * p.pl) / m, 1)} %`, c: ' fl-b' }], 1.25); },
    fml: (S) => { const I = Q.I ?? 0.2, p = antPow({ I, Ra: ra(S), Rl: S.rl }); return `放射電力 ＝ ½R<sub>a</sub>I<sub>0</sub>² ＝ ½×${r(ra(S)).replace(' Ω', '')}×${n0(I)}² ＝ <b>${W(p.pr)}</b><br>放射効率 ＝ R<sub>a</sub>／(R<sub>a</sub>＋損失) ＝ <b>${num(100 * p.eta, 1)} %</b>${eg(Q)}`; },
    say: (S) => (S.rl < 0.05 ? '損失が 0 なら、入れた電力は全部電波になる。R<sub>a</sub> は熱を出さない「見かけの抵抗」だよ。' : ra(S) < S.rl ? '損失のほうが大きいので、電力の大半が熱になっている。小さなアンテナが送信に向かない理由だよ。' : '同じ電流が両方を通るので、電力は抵抗の比で分かれる。R<sub>a</sub> が大きいほど、電波になる割合が増えるんだ。'),
  };
}

// ---- 受信アンテナの等価回路と整合
export const rxPow = (V, Ra, Ri) => (V * V * Ri) / (Ra + Ri) ** 2 / 2;
export function rxFig(Q) {
  const { V, Ra } = Q, pm = rxPow(V, Ra, Ra), X = (r) => 40 + 0.96 * r, Y = (p) => 104 - (84 * p) / pm;
  return {
    h: 132, aria: '受信アンテナの等価回路', own: '最初の値に戻す', period: 2.4, s: { r: Q.r ?? Ra, t: 0 }, sliders: () => [range('r', '受信機 R<sub>in</sub>', 5, 300, 1)], fmt: (k, v) => `${num(v, 0)} Ω`,
    paths: () => ({ a: ['M60 112V24H284V112H60'] }), calc: (S) => ({ v: (V * S.r) / (Ra + S.r), i: { a: ((2 * Ra) / (Ra + S.r)) * Math.cos(PI2 * S.t) }, ref: 1.4 }),
    svg: () => `${ln('M60 57V24H140M168 24H284V54M284 82V112H60V79')}${src(60, 68)}${resH(140, 24)}${resV(284, 54)}${tx(154, 46, `${sb('R', 'a')} ＝ ${Ra} Ω`, 'middle')}${tx(80, 72, `${sb('V', '0')} ＝ ${num(V * 1000, 1)} mV`)}${tx(270, 64, sb('R', 'in'), 'end')}${tx(270, 82, '', 'end', 'fl-l', 'v')}`,
    texts: (S, C) => ({ v: `${num(C.v * 1000, 2)} mV` }),
    plot: (S) => svg(136, '受信機の抵抗と、受け取る電力', `${gl(40, 104, 336, 104)}${gl(X(Ra), 14, X(Ra), 104, 'fl-tan')}${pa(curve((q) => [X(300 * q), Y(rxPow(V, Ra, 300 * q))], 120), 'fl-ca')}${pt(X(S.r), Y(rxPow(V, Ra, S.r)), ' fl-b')}${at(X(Ra), 118, `${Ra} Ω`, 'middle', ' fl-hl')}${at(336, 118, '300 Ω', 'end')}${at(40, 132, '受信機に入る電力', 'start')}`),
    fml: (S, C) => `受信機の電圧 ＝ V<sub>0</sub>R<sub>in</sub>／(R<sub>a</sub>＋R<sub>in</sub>) ＝ <b>${num(C.v * 1000, 2)} mV</b><br>電力 ＝ ½×電圧²／R<sub>in</sub> ＝ <b>${num(rxPow(V, Ra, S.r) * 1e9, 1)} nW</b>${eg(Q)}`,
    say: (S) => (Math.abs(S.r - Ra) < 4 ? 'ここが整合。電圧は半分ずつで、受け取れる電力がいちばん大きくなるよ。' : S.r < Ra ? '電流は増えたのに、受信機の電圧が小さすぎて、電力は減ってしまったよ。' : '電圧は増えたのに、電流が減ったので、やっぱり電力は減ってしまうんだ。'),
  };
}

// ---- 大きさと放射抵抗（線状は 2 乗、ループは 4 乗）。l：長さ（ループは周の長さ）÷ 波長
export const rLine = (l) => ((PI2 / 3) * Z0) * l * l;
export const rLoop = (c) => (Math.PI / 6) * Z0 * c ** 4;
export function rszFig(Q) {
  const X = (g) => 50 + 140 * (g + 3), Y = (r) => 36 - 11 * Math.log10(r);
  return {
    own: '最初の値に戻す', s: { g: Math.log10(Q.l ?? 0.02) }, ...still, sliders: () => [range('g', '大きさ', -3, -1, 0.01)], fmt: (k, v) => `${n0(10 ** v, 4)}λ`,
    plot: (S) => svg(174, 'アンテナの大きさと放射抵抗', `${[-3, -2, -1].map((g) => gl(X(g), 12, X(g), 146) + at(X(g), 160, `${n0(10 ** g, 3)}λ`, g === -1 ? 'end' : 'middle')).join('')}${[1, 1e-3, 1e-6, 1e-9].map((r) => gl(50, Y(r), 330, Y(r)) + at(46, Y(r) + 4, { 1: '1 Ω', 0.001: '1 mΩ', 0.000001: '1 μΩ', 1e-9: '1 nΩ' }[r], 'end')).join('')}${pa(`M${X(-3)} ${Y(rLine(1e-3))}L${X(-1)} ${Y(rLine(0.1))}`, 'fl-ca')}${pa(`M${X(-3)} ${Y(rLoop(1e-3))}L${X(-1)} ${Y(rLoop(0.1))}`, 'fl-cb')}${gl(X(S.g), 12, X(S.g), 146, 'fl-now')}${pt(X(S.g), Y(rLine(10 ** S.g)))}${pt(X(S.g), Y(rLoop(10 ** S.g)), ' fl-b')}`),
    cap: () => '青：微小線状（長さ）　赤：微小ループ（周の長さ）。目盛りは対数',
    fml: (S) => { const l = 10 ** S.g; return `線状 ＝ (2π／3)(${n0(l, 4)})²×377 ＝ <b>${sci(rLine(l))} Ω</b><br>ループ ＝ (π／6)(${n0(l, 4)})⁴×377 ＝ <b>${sci(rLoop(l))} Ω</b><br>大きさを 2 倍にすると、線状は <b>2² ＝ 4 倍</b>、ループは <b>2⁴ ＝ 16 倍</b>${eg(Q)}`; },
    say: (S) => (S.g < -2.3 ? 'ここまで小さいと、ループはほとんど電波を出せない。受信専用に使うのはこのためだよ。' : S.g > -1.3 ? 'だいぶ大きくなったけれど、線状でも数 Ω。1／2 波長にすると、一気に 73 Ω になるよ。' : '線の傾きを見てみよう。ループのほうが 2 倍急なので、小さくしたときの減り方も激しいんだ。'),
  };
}

// ---- 放物面。焦点距離 70、開口の線は x ＝ 250
const FP = 70, AP = 250;
export const paraLen = (y) => { const x = (y * y) / (4 * FP); return [Math.hypot(FP - x, y), AP - 30 - x]; };
export function paraFig(Q) {
  const X = (y) => 30 + (y * y) / (4 * FP), Y = (y) => 104 - y;
  return {
    own: '最初の値に戻す', s: { m: Q.m || 'n', y: Q.y ?? 60 }, ...still, tabs: () => ({ k: 'm', list: [['n', 'ふつうの形'], ['o', 'オフセット']] }),
    sliders: (S) => [range('y', '当たる場所', S.m === 'n' ? -90 : 25, 95, 1)], fmt: (k, v) => num(v, 0), fix: (S) => { if (S.m === 'o') S.y = Math.max(25, S.y); },
    plot: (S) => {
      const n = S.m === 'n', lo = n ? -95 : 22, ray = (y, c) => pa(`M${30 + FP} 104L${X(y).toFixed(1)} ${Y(y)}H${AP}`, c), ys = n ? [-80, -55, -30, 30, 55, 80] : [30, 50, 70, 90];
      return svg(208, '放物面で反射する電波', `${n ? box(30 + FP + 8, 92, 332 - FP - 38, 24, 'fl-ov') : ''}<path class="fl-w" style="stroke-width:3" d="${curve((q) => { const y = lo + q * (95 - lo); return [X(y), Y(y)]; }, 60)}"/>${ys.map((y) => ray(y, 'fl-dl')).join('')}${ray(S.y, 'fl-cb')}${gl(AP, 6, AP, 202, 'fl-tan')}${pt(X(S.y), Y(S.y), ' fl-b')}<rect class="fl-f" x="${30 + FP - 4}" y="97" width="10" height="14" rx="2"/>${at(30 + FP + 2, 132, '一次放射器（焦点）', 'start', ' fl-hl')}${at(AP + 6, 16, '開口面', 'start')}${n ? at(AP + 6, 108, '影になる', 'start', ' fl-hl') : ''}`);
    },
    fml: (S) => { const [a, b] = paraLen(S.y); return `焦点→鏡 <b>${num(a, 0)}</b> ＋ 鏡→開口面 <b>${num(b, 0)}</b> ＝ <b>${num(a + b, 0)}</b>（どこに当たっても同じ）${note(Q.eg || '長さは図の中の目盛り')}`; },
    say: (S) => (S.m === 'o' ? '鏡の上のほうだけを使うと、反射した電波は放射器にぶつからない。それでも放射器は焦点に置いたままだよ。' : Math.abs(S.y) < 13 ? 'ここに当たった波は、放射器にぶつかって影になる。オフセット形なら、これをよけられるよ。' : '当たる場所を変えても、道のりの合計は同じ。だから全部の波が同じタイミングで開口面にそろって、平面波になるんだ。'),
  };
}

// ---- 同じ位相の 2 つの波源（マイクロストリップアンテナの両端）
export const arrAmp = (d, a) => 2 * Math.abs(Math.cos(Math.PI * d * Math.sin(a * deg)));
export function arrFig(Q) {
  return {
    own: '最初の値に戻す', s: { a: 0, d: Q.d ?? 0.5 }, ...still, sliders: () => [range('a', '見る向き', -90, 90, 2), range('d', '波源の間隔', 0.1, 1, 0.05)], fmt: (k, v) => (k === 'a' ? `${num(v, 0)}°` : `${n0(v)}λ`),
    plot: (S) => {
      const D = 80 * S.d, P = (a, r) => [172 + r * Math.sin(a * deg), 146 - r * Math.cos(a * deg)], s = Math.sin(S.a * deg), c = Math.cos(S.a * deg), ray = (x) => gl(x, 146, x + 126 * s, 146 - 126 * c, 'fl-now');
      return svg(172, '2 つの波源の足し合わせ', `${gl(20, 146, 324, 146)}${pa(`${curve((q) => P(-90 + 180 * q, 62 * arrAmp(S.d, -90 + 180 * q)), 120)}`, 'fl-tri')}${ray(172 - D)}${ray(172 + D)}${gl(172, 146, 172 + 134 * s, 146 - 134 * c, 'fl-w')}${pt(172 - D, 146, ' fl-b')}${pt(172 + D, 146, ' fl-b')}${pt(...P(S.a, 62 * arrAmp(S.d, S.a)))}${at(172, 166, '波源（磁流）2 つ', 'middle', ' fl-hl')}`);
    },
    fml: (S) => { const p = S.d * Math.abs(Math.sin(S.a * deg)); return `道のりの差 ＝ ${n0(S.d)}λ×sin ${num(Math.abs(S.a), 0)}° ＝ <b>${num(p, 2)}λ</b>（位相差 ${num(360 * p, 0)}°）<br>足した大きさ ＝ 1 つ分の <b>${num(arrAmp(S.d, S.a), 2)} 倍</b>${eg(Q)}`; },
    say: (S) => (Math.abs(S.a) < 3 ? '正面では 2 つの道のりが同じ。山と山がぴったり重なって、ちょうど 2 倍になるよ。' : arrAmp(S.d, S.a) < 0.1 ? '半波長ずれたので、片方の山にもう片方の谷が重なった。ほとんど打ち消し合っているよ。' : '横を向くほど道のりに差がついて、重なりがずれていくんだ。'),
  };
}

// ---- 対数周期アンテナ。長さが半波長に近い素子にだけ大きな電流が流れる
const LP = Array.from({ length: 9 }, (_, k) => ({ L: 1.5 * 0.8 ** k, x: 312 - 280 * (1 - 0.8 ** k) / (1 - 0.8 ** 8) * 0.98 })); // 長さ [m]
export const lpAmp = (L, f) => Math.exp(-((Math.log((2 * L * f) / 3e8) / 0.2) ** 2));
export function logpFig(Q) {
  const f = (S) => 1e6 * 10 ** S.lf;
  return {
    h: 172, aria: '対数周期アンテナの素子の電流', own: '最初の値に戻す', period: 1.6, s: { lf: Math.log10(Q.f ?? 200), t: 0 }, sliders: () => [range('lf', '周波数', 2, 2.75, 0.01)], fmt: (k, v) => freq(1e6 * 10 ** v),
    paths: () => Object.fromEntries(LP.map((e, k) => [`e${k}`, [`M${e.x.toFixed(1)} ${82 + 50 * e.L}V${82 - 50 * e.L}`]])),
    svg: () => `${ln('M20 79H312M20 85H312')}${LP.map((e) => ln(`M${e.x.toFixed(1)} ${82 + 50 * e.L}V${82 - 50 * e.L}`)).join('')}${tx(14, 112, '給電')}${tx(302, 168, '長い素子', 'end')}${tx(24, 48, '短い素子')}`,
    calc: (S) => ({ i: Object.fromEntries(LP.map((e, k) => [`e${k}`, lpAmp(e.L, f(S)) * Math.cos(PI2 * S.t + k * Math.PI)])), ref: 1 }),
    fml: (S) => { const h = 1.5e8 / f(S), b = LP.reduce((a, e) => (Math.abs(Math.log(e.L / h)) < Math.abs(Math.log(a.L / h)) ? e : a)); return `半波長 ＝ <b>${len(h)}</b>、いちばん働いている素子 ＝ <b>${len(b.L)}</b><br>となりの素子との長さの比は、どこでも <b>0.80</b>${eg(Q)}`; },
    say: (S) => (S.lf < 2.15 ? '低い周波数では、右の長い素子が共振している。短い素子にはほとんど流れないよ。' : S.lf > 2.6 ? '高い周波数では、左の短い素子の出番。使える下と上の周波数は、いちばん長い素子と短い素子で決まるんだ。' : '周波数を変えると、働く場所がとなりへ移るだけ。形の比は同じなので、特性がほとんど変わらないんだ。'),
  };
}
