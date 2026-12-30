// 1.79.0 解説の動く図：ネットワークと待ち行列（待ち行列・混みぐあい・装置の増やし方・M/G/1・指数分布・ポアソン分布・2 状態のマルコフ過程・TCP・ARQ・最短経路・サブネット・CSMA）
import { num, note, range, bars } from './figflow.js';
import { curve, at, gl, pa, pt, box, svg, stem, n0, clamp } from './figplot.js';

const eg = (Q) => (Q.eg ? note(Q.eg) : '');
const still = { calc: () => ({ i: {}, ref: 1 }), paths: () => ({}) };
const $v = (el, k) => el.querySelector(`[data-v="${k}"]`);

// ---- 待ち行列 M/M/S/K。a ＝ λ/μ（呼量）。K がなければ制限なし
export function mmsk(a, S, K = Infinity) {
  const pi = [1], top = K === Infinity ? 600 : K;
  for (let n = 1; n <= top; n++) pi.push((pi[n - 1] * a) / Math.min(n, S));
  const s = pi.reduce((x, y) => x + y, 0), p = pi.map((x) => x / s), N = p.reduce((x, y, n) => x + n * y, 0), Nq = p.reduce((x, y, n) => x + Math.max(0, n - S) * y, 0), B = K === Infinity ? 0 : p[K], in_ = a * (1 - B);
  return { p, N, Nq, B, D: N / in_, W: Nq / in_, stable: K !== Infinity || a < S };  // D・W は平均処理時間が 1
}
export function mqFig(Q) {
  const loss = Q.t === 'loss', inf = Q.S === Infinity, name = loss || Q.call ? ['呼', '回線'] : ['ジョブ', 'サーバ'];
  const st = (S) => { const s = inf ? 40 : S.S ?? Q.S; return { s, K: loss ? s : Q.K ?? Infinity }; }, M = (S) => { const { s, K } = st(S); return mmsk(S.a, s, K); };
  const T = (x) => (Q.mu ? `${n0(x * Q.mu, 1)} ${Q.u || 'ms'}` : `平均処理時間の ${num(x, 2)} 倍`);
  let sim = null; // 1 件ずつ到着と退去を起こす
  const boxes = (s) => { const k = Math.min(8, s), w = 22; return Array.from({ length: k }, (_, j) => [s > 3 ? 226 + 26 * (j % 4) : 252, s > 4 ? 24 + 28 * Math.floor(j / 4) : s > 3 ? 38 : 38 + (j - (k - 1) / 2) * 22, w]); };
  return {
    own: '最初の値に戻す', period: 60, s: { a: Q.a, ...(Q.ss ? { S: Q.S } : {}), t: 0 }, ...still,
    sliders: () => [range('a', loss || Q.call ? '呼量 λ／μ' : '来る量 λ／μ', Q.ar?.[0] ?? 0.1, Q.ar?.[1] ?? 0.95, 0.05), ...(Q.ss ? [range('S', `${name[1]}の数`, 1, 6, 1)] : [])], fmt: (k, v) => (k === 'S' ? `${v} ${loss ? '本' : '台'}` : `${num(v, 2)}${loss || Q.call ? ' erl' : ''}`),
    plot: (S) => {
      const { s, K } = st(S), m = M(S), X = (n) => 34 + 34 * n, Y = (p) => 184 - 74 * Math.min(1, p / Math.max(0.3, ...m.p)), nn = Math.min(8, K === Infinity ? 8 : K);
      return svg(212, '待ち行列のようすと、中にいる数の確率', `${loss || inf ? '' : box(62, 26, 146, 24, 'fl-area')}${loss || inf ? '' : at(62, 20, '待つ場所', 'start')}${boxes(s).map(([x, y, w], j) => `<rect class="fl-w fl-box" data-v="s${j}" x="${x - w / 2}" y="${(y - 9).toFixed(1)}" width="${w}" height="18" rx="4"/>`).join('')}${at(336, 10, name[1], 'end')}<g data-v="q"></g>${pa(`M8 38H${loss || inf ? 190 : 52}m-6 -4l6 4l-6 4`, 'fl-w')}${at(8, 28, '到着', 'start')}<text class="fl-ax fl-hl" data-v="now" x="8" y="80"></text>
      ${gl(20, 184, 326, 184)}${m.stable ? Array.from({ length: nn + 1 }, (_, n) => `<rect class="fl-bar" data-v="b${n}" opacity=".45" x="${X(n) - 11}" y="${Y(m.p[n]).toFixed(1)}" width="22" height="${(184 - Y(m.p[n])).toFixed(1)}"/>${at(X(n), 198, n)}${at(X(n), Y(m.p[n]) - 4, m.p[n] >= 0.0005 ? n0(m.p[n], m.p[n] < 0.01 ? 3 : 2) : '')}`).join('') : at(172, 150, '落ち着く値がない（行列が伸び続ける）', 'middle', ' fl-hl')}${at(326, 210, `中にいる${name[0]}の数`, 'end')}`);
    },
    live: (S, C, el) => {
      const { s, K } = st(S), now = performance.now() / 1000, rnd = () => { sim.r = (sim.r * 1103515245 + 12345) % 2147483648; return (sim.r + 0.5) / 2147483648; };
      if (!sim || sim.s !== s || now - sim.t > 0.5) sim = { s, n: sim?.s === s ? sim.n : Math.min(K, Math.round(Math.min(3, S.a))), t: now, r: sim?.r ?? 777, lost: -9 };
      const dt = (now - sim.t) / 1.6; sim.t = now;
      if (rnd() < S.a * dt) { if (sim.n < K && sim.n < 60) sim.n++; else if (K !== Infinity) sim.lost = now; }
      if (rnd() < Math.min(sim.n, s) * dt) sim.n--;
      const k = Math.min(sim.n, s), w = sim.n - k;
      boxes(s).forEach((_, j) => $v(el, `s${j}`)?.setAttribute('style', j < k ? 'fill:var(--fl-b)' : ''));
      for (let n = 0; n <= 8; n++) $v(el, `b${n}`)?.setAttribute('opacity', n === sim.n ? 1 : 0.45);
      const q = $v(el, 'q'), h = Array.from({ length: Math.min(9, w) }, (_, j) => `<circle class="fl-pt" cx="${198 - 15 * j}" cy="38" r="6"/>`).join(''); if (q && q.innerHTML.length !== h.length) q.innerHTML = h;
      const t = $v(el, 'now'), x = now - sim.lost < 0.7 ? `満員。いま来た${name[0]}は断られた` : `いま中に ${sim.n} 個${w ? `（待ち ${w}）` : ''}`; if (t && t.textContent !== x) t.textContent = x;
    },
    cap: () => (inf ? `${name[1]}は無限にある（図は 8 ${Q.call ? '本' : '台'}まで）。棒はその数になる確率` : '棒はその数になる確率。濃い棒が、いまの数'),
    fml: (S) => {
      const { s, K } = st(S), m = M(S), a = n0(S.a);
      if (!m.stable) return `λ／μ ＝ ${a} が${name[1]}の数 ${s} 以上 → <b>落ち着かない</b>${eg(Q)}`;
      if (loss) return `全部ふさがる確率 ＝ 呼損率 ＝ <b>${num(100 * m.B, 1)} %</b><br>ふさがっている本数の平均 ＝ ${a}×(1−${num(m.B, 3)}) ＝ <b>${num(m.N, 2)} 本</b>${eg(Q)}`;
      if (inf) return `だれもいない確率 e<sup>−${a}</sup> ＝ <b>${num(100 * m.p[0], 1)} %</b>、平均の数 ＝ λ／μ ＝ <b>${n0(m.N)}</b><br>待ち時間は 0。いる時間 ＝ 処理時間だけ${eg(Q)}`;
      if (Q.lit) return `平均の数 N ＝ <b>${n0(m.N)}</b>、到着率 λ ＝ ${n0(S.a / Q.mu)} 件/ms<br>いる時間 D ＝ N／λ ＝ <b>${n0(m.D * Q.mu, 1)} ms</b>${eg(Q)}`;
      return `空の確率 <b>${num(m.p[0], 2)}</b>、平均の数 N ＝ <b>${n0(m.N)}</b>（待ち ${n0(m.Nq)}）${Q.ge ? `<br>${Q.ge} 個以上ある確率 ＝ ρ<sup>${Q.ge}</sup> ＝ <b>${num(m.p.slice(Q.ge).reduce((x, y) => x + y, 0), 2)}</b>` : ''}${K !== Infinity ? `<br>満員（${K} 人）で断られる確率 ＝ <b>${num(100 * m.B, 1)} %</b>` : ''}<br>いる時間 D ＝ <b>${T(m.D)}</b>、うち待ち時間 <b>${T(m.W)}</b>${eg(Q)}`;
    },
    say: (S) => {
      const { s } = st(S), m = M(S);
      if (!m.stable) return `1 つ片づける間に来る数のほうが多い。${name[1]}を増やさないと、行列はどこまでも伸びるよ。`;
      if (loss) return m.B > 0.15 ? '平均では足りていても、たまたま重なると満員になる。待つ場所がないので、すぐ断られるよ。' : '本数に余裕があるほど、重なっても受け止められる。断られる確率は急に小さくなるんだ。';
      if (inf) return '来た人は、みんなすぐ処理してもらえる。人数の確率は、平均 λ／μ のポアソン分布になるよ。';
      return m.p[0] < 0.15 && s === 1 ? '空いている時間が少ないので、少し重なっただけで長い行列になる。右へ行くほど棒がなだらかに続いているよ。' : '来るのも終わるのもばらばらなので、余裕があっても、ときどき行列ができるんだ。';
    },
  };
}
// 利用率と平均ジョブ数
export function nrFig(Q) {
  const f = (r) => r / (1 - r), X = (r) => 40 + 290 * r, Y = (n) => 156 - 7 * n;
  return {
    own: '最初の値に戻す', s: { r: Q.r }, ...still, sliders: () => [range('r', '利用率 ρ', 0, 0.95, 0.01)], fmt: (_, v) => num(v, 2),
    plot: (S) => svg(186, '利用率と平均ジョブ数', `${[0, 5, 10, 15, 20].map((n) => gl(40, Y(n), 330, Y(n)) + at(36, Y(n) + 4, n, 'end')).join('')}${pa(curve((q) => [X(0.954 * q), Y(f(0.954 * q))], 160), 'fl-ca')}${gl(X(1), 12, X(1), 156, 'fl-tan')}${Q.r0 ? pt(X(Q.r0), Y(f(Q.r0)), ' fl-b') : ''}${pt(X(S.r), Y(f(S.r)))}${[0, 0.2, 0.4, 0.6, 0.8, 1].map((r) => at(X(r), 172, n0(r, 1))).join('')}${at(44, 8, '平均ジョブ数', 'start')}`),
    fml: (S) => `N ＝ ρ／(1−ρ) ＝ ${num(S.r, 2)}／${num(1 - S.r, 2)} ＝ <b>${num(f(S.r), 2)}</b>${Q.r0 ? `<br>ρ ＝ ${Q.r0} のとき（赤い点）の ${n0(f(Q.r0))} とくらべて <b>${num(f(S.r) / f(Q.r0), 2)} 倍</b>` : ''}${eg(Q)}`,
    say: (S) => (S.r > 0.85 ? 'ρ が 1 に近づくと、坂が崖みたいに急になる。1 になったら、もう落ち着く値がないよ。' : S.r < 0.5 ? 'このあたりは、少し混んでもほとんど伸びない。余裕があるからだよ。' : '分母の 1−ρ が「余裕」。余裕が半分になると、行列はだいたい倍になるんだ。'),
  };
}
// 装置の増やし方。A：列ごと 2 つ、B：2 台で 1 列、C：2 倍の速さ 1 台。時間は 1 台の平均処理時間が 1
export const cmpD = (a) => ({ A: 2 / (2 - a), B: mmsk(a, 2).D, C: 1 / (2 - a) });
export function cmpFig(Q) {
  return {
    own: '最初の値に戻す', s: { a: 1 }, ...still, sliders: () => [range('a', '来る量 λ／μ', 0.1, 1.7, 0.05)], fmt: (_, v) => num(v, 2),
    plot: (S) => { const d = cmpD(S.a); return bars([{ t: 'A 2 列', v: d.A, s: num(d.A, 2) }, { t: 'B 1 列', v: d.B, s: num(d.B, 2) }, { t: 'C 2 倍速', v: d.C, s: num(d.C, 2), c: ' fl-b' }], 7.4); },
    cap: () => '平均遅延時間（1 台で 1 件を処理する時間を 1 とする）',
    fml: (S) => `いまの装置は、1 台で平均 1 の時間で処理する<br>1 台のままなら ${S.a < 1 ? `遅延は <b>${num(1 / (1 - S.a), 2)}</b>` : '<b>行列が伸び続ける</b>'}${eg(Q)}`,
    say: (S) => (S.a < 0.4 ? 'すいていると A と B は同じくらい。待たないので、処理そのものが速い C だけが得をするよ。' : S.a > 1.4 ? '混んでくると B が C に近づく。2 台とも休まず働くので、2 倍速の 1 台とほとんど同じなんだ。' : 'A は隣の列が空いていても移れない。B は 1 個しかないと 1 台が遊ぶ。C はいつも全力なので、いちばん速いよ。'),
  };
}
// M/G/1。c：処理時間の変動係数
export const mg1 = (r, c) => 1 + (r * (1 + c * c)) / (2 * (1 - r));
export function mg1Fig(Q) {
  const X = (r) => 40 + 305 * r, Y = (d) => 158 - 9.5 * d, E = Q.E ?? 1, u = Q.E ? ' ms' : ' 倍';
  return {
    own: '最初の値に戻す', s: { r: Q.r ?? 0.8, c: Q.c ?? 0 }, ...still, sliders: () => [range('r', '利用率 ρ', 0, 0.95, 0.01), range('c', '変動係数 C<sub>b</sub>', 0, 2, 0.1)], fmt: (_, v) => num(v, 2),
    plot: (S) => svg(188, '利用率と平均遅延時間', `${[0, 5, 10, 15].map((d) => gl(40, Y(d), 332, Y(d)) + at(36, Y(d) + 4, n0(d * E), 'end')).join('')}${[[0, 'fl-tan'], [1, 'fl-tan']].map(([c, k]) => pa(curve((q) => { const y = Y(mg1(0.955 * q, c)); return [X(0.955 * q), y < 4 ? NaN : y]; }, 160), k)).join('')}${pa(curve((q) => { const y = Y(mg1(0.955 * q, S.c)); return [X(0.955 * q), y < 4 ? NaN : y]; }, 160), 'fl-ca')}${Y(mg1(S.r, S.c)) > 4 ? pt(X(S.r), Y(mg1(S.r, S.c)), ' fl-b') : ''}${[0, 0.2, 0.4, 0.6, 0.8].map((r) => at(X(r), 174, n0(r, 1))).join('')}${at(332, 186, '利用率 ρ', 'end')}`),
    cap: () => `縦：平均遅延時間（${Q.E ? 'ms' : '平均処理時間を 1 とする'}）。点線は下が一定、上が指数分布`,
    fml: (S) => `D ＝ ${Q.E ? `${E}×` : ''}{1＋${num(S.r, 2)}(1＋${n0(S.c)}²)／(2×${num(1 - S.r, 2)})} ＝ <b>${n0(E * mg1(S.r, S.c))}${u}</b><br>そのうち待ち時間 <b>${n0(E * (mg1(S.r, S.c) - 1))}${u}</b>${Q.ex ? `<br>1 つ処理する間に届く数の平均 ＝ λ×E[T] ＝ ρ ＝ <b>${num(S.r, 2)} 個</b>` : ''}${eg(Q)}`,
    say: (S) => (S.c < 0.05 ? 'いつも同じ処理時間なら、待ち時間は指数分布（M/M/1）のちょうど半分だよ。' : Math.abs(S.c - 1) < 0.05 ? 'C<sub>b</sub> ＝ 1 は指数分布と同じ。M/M/1 の線にぴったり重なったね。' : S.c > 1 ? '平均が同じでも、たまに長い仕事がまざると、後ろの人がみんな待たされる。だから線が持ち上がるんだ。' : 'ばらつきが小さいほど、同じ混みぐあいでも待ち時間は短くなるよ。'),
  };
}

// ---- 指数分布と無記憶性。m：平均
export function expoFig(Q) {
  const m = Q.mean, tm = 4 * m, X = (t) => 34 + (296 * t) / tm, Y = (p) => 136 - 112 * p, f = (t) => Math.exp(-t / m), u = Q.u || '分';
  return {
    own: '最初の値に戻す', s: { t: Q.t }, ...still, sliders: () => [range('t', 'たった時間', 0, 3 * m, m / 20)], fmt: (_, v) => `${n0(v, 1)} ${u}`,
    plot: (S) => svg(168, '処理時間の分布', `${gl(34, 136, 334, 136)}${pa(`${curve((q) => { const t = S.t + q * (tm - S.t); return [X(t), Y(f(t))]; }, 80)}L${X(tm)} 136L${X(S.t).toFixed(1)} 136Z`, 'fl-area2')}${pa(curve((q) => [X(tm * q), Y(f(tm * q))], 100), 'fl-ca')}${Q.mem ? pa(curve((q) => { const t = S.t + q * (tm - S.t); return [X(t), Y(f(t - S.t))]; }, 80), 'fl-cb') : ''}${gl(X(S.t), 12, X(S.t), 136, 'fl-now')}${[0, 1, 2, 3, 4].map((k) => at(X(k * m), 150, n0(k * m), k === 4 ? 'end' : 'middle')).join('')}${at(334, 164, `時間 [${u}]`, 'end')}`),
    cap: () => (Q.mem ? '青：最初の分布　赤：「まだ終わっていない」とわかった後の分布' : '濃い所：その時間より長くかかる分'),
    fml: (S) => `処理率 μ ＝ 1／${n0(m)} ＝ <b>${n0(1 / m, 3)} 件/${u}</b>${Q.sec ? `（1 秒に ${n0(1000 / m)} 件）` : ''}<br>${n0(S.t, 1)} ${u}より長くかかる確率 ＝ e<sup>−${n0(S.t / m)}</sup> ＝ <b>${num(100 * f(S.t), 1)} %</b>${Q.mem ? `<br>そこからの残り時間の平均 ＝ <b>${n0(m)} ${u}</b>（いつも同じ）` : ''}${eg(Q)}`,
    say: () => (Q.mem ? '赤い線は、青い線をそのまま右へずらした形。どこまで待っても「始めたばかり」と同じに見えるんだ。これが無記憶性だよ。' : '短い仕事ほど多くて、長い仕事はだんだん減る。それでも、平均の 2 倍より長くかかる仕事が 7 回に 1 回くらいあるよ。'),
  };
}
// ---- ポアソン分布
export const pois = (l, k) => { let p = Math.exp(-l); for (let j = 1; j <= k; j++) p *= l / j; return p; };
export function poisFig(Q) {
  const X = (k) => 40 + 32 * k;
  return {
    own: '最初の値に戻す', s: { l: Q.l, k: Q.k }, ...still, sliders: () => [range('l', '平均の数 λt', 0.05, 6, 0.05), range('k', '見る個数', 0, 9, 1)], fmt: (k, v) => (k === 'k' ? `${v} 個` : num(v, 2)),
    plot: (S) => { const top = Math.max(...Array.from({ length: 10 }, (_, k) => pois(S.l, k))), y = (p) => 138 - (112 * p) / top; return svg(170, '到着する数の確率', `${gl(24, 138, 334, 138)}${Array.from({ length: 10 }, (_, k) => stem(X(k), 138, y(pois(S.l, k)), k === S.k ? ' fl-b' : '', 4) + at(X(k), 152, k)).join('')}${at(334, 167, '到着する数', 'end')}`); },
    fml: (S) => `P ＝ (λt)<sup>${S.k}</sup>／${S.k}! × e<sup>−${n0(S.l)}</sup> ＝ <b>${num(100 * pois(S.l, S.k), 1)} %</b><br>1 つも来ない確率 e<sup>−${n0(S.l)}</sup> ＝ <b>${num(100 * pois(S.l, 0), 1)} %</b>${eg(Q)}`,
    say: (S) => (S.l < 0.2 ? 'ごく短い時間だと、ほとんど 0 個。1 個来る確率はほぼ λΔt で、2 個以上は無視できるよ。' : '平均のまわりに山ができる。でも、ぴったり平均の数になるのは、思ったより少ないんだ。'),
  };
}
// ---- 良い・悪いの 2 状態。p：良い→悪い、q：悪い→良い
export const markP = (p, q, n, x0 = 1) => { let x = x0; for (let k = 0; k < n; k++) x = x * (1 - p) + (1 - x) * q; return x; };
export function markFig(Q) {
  const X = (n) => 40 + 24 * n, Y = (v) => 196 - 86 * v;
  return {
    own: '最初の値に戻す', s: { p: Q.p, q: Q.q, n: Q.n }, ...still, sliders: () => [range('n', '進めるステップ', 0, 12, 1), range('p', '良い→悪い', 0.05, 0.95, 0.05), range('q', '悪い→良い', 0.05, 0.95, 0.05)], fmt: (k, v) => (k === 'n' ? `${v} 回` : num(v, 2)),
    plot: (S) => { const g = markP(S.p, S.q, S.n), node = (x, t, v) => `<circle class="fl-w fl-box" cx="${x}" cy="46" r="24"/><circle class="fl-area2" cx="${x}" cy="46" r="${(24 * Math.sqrt(v)).toFixed(1)}"/>${at(x, 50, t, 'middle', ' fl-hl')}`, seq = (x0, c) => { const P = Array.from({ length: 13 }, (_, n) => [X(n), Y(markP(S.p, S.q, n, x0))]); return pa(`M${P.map((v) => v.map((z) => z.toFixed(1)).join(' ')).join('L')}`, c) + P.map(([x, y]) => `<circle class="${c === 'fl-ca' ? 'fl-sd' : 'fl-sd fl-b'}" cx="${x}" cy="${y.toFixed(1)}" r="2.4"/>`).join(''); }; return svg(228, '2 つの状態と確率の変化', `${node(112, '良い', g)}${node(232, '悪い', 1 - g)}${pa('M134 34Q172 18 210 34m-8 -6l8 6l-9 2', 'fl-w')}${pa('M210 58Q172 74 134 58m8 6l-8 -6l9 -2', 'fl-w')}${at(172, 16, num(S.p, 2))}${at(172, 82, num(S.q, 2))}${at(80, 50, num(1 - S.p, 2), 'end')}${at(264, 50, num(1 - S.q, 2), 'start')}
      ${gl(40, 196, 332, 196)}${gl(40, 110, 332, 110)}${at(36, 114, '1', 'end')}${at(36, 200, '0', 'end')}${gl(40, Y(S.q / (S.p + S.q)), 332, Y(S.q / (S.p + S.q)), 'fl-tan')}${seq(1, 'fl-ca')}${seq(0, 'fl-cb')}${gl(X(S.n), 106, X(S.n), 196, 'fl-now')}${pt(X(S.n), Y(g))}${[0, 2, 4, 6, 8, 10, 12].map((n) => at(X(n), 211, n)).join('')}${at(332, 226, 'ステップ', 'end')}`); },
    cap: () => '「良い」である確率。青：良いから始めたとき　赤：悪いから',
    fml: (S) => `${S.n} 回後に「良い」 ＝ <b>${num(markP(S.p, S.q, S.n), 3)}</b>（良いから始めたとき）<br>定常状態 ＝ ${n0(S.q)}／(${n0(S.p)}＋${n0(S.q)}) ＝ <b>${num(S.q / (S.p + S.q), 3)}</b>${eg(Q)}`,
    say: (S) => (S.n > 7 ? 'どちらから始めても、同じ高さに落ち着いた。昔の状態は、もう関係なくなったんだ。' : '次の確率は、いまの確率と矢印の数字だけで決まる。どうやって来たかは覚えていないよ。'),
  };
}

// ---- TCP の輻輳ウインドウ。th：しきい値、hi：輻輳を検出する大きさ
export function cwndSeq(th, hi, n = 13) { const o = []; let w = 1, t = th; for (let k = 0; k < n; k++) { o.push(w); if (w >= hi) { t = Math.max(2, Math.floor(w / 2)); w = 1; } else w = w < t ? Math.min(2 * w, t) : w + 1; } return o; }
export function cwndFig(Q) {
  const X = (k) => 38 + 24 * k, Y = (w) => 152 - 8 * w;
  return {
    own: '最初の値に戻す', s: { th: 8, hi: 12 }, ...still, sliders: () => [range('th', 'しきい値', 2, 12, 1), range('hi', '輻輳が起きる所', 6, 16, 1)], fmt: (_, v) => `${v} 個`,
    plot: (S) => { const q = cwndSeq(S.th, S.hi); return svg(184, '輻輳ウインドウの変化', `${[0, 4, 8, 12, 16].map((w) => gl(38, Y(w), 332, Y(w)) + at(34, Y(w) + 4, w, 'end')).join('')}${gl(38, Y(S.th), 332, Y(S.th), 'fl-tan')}${pa(`M${q.map((w, k) => `${X(k)} ${Y(w)}`).join('L')}`, 'fl-ca')}${q.map((w, k) => pt(X(k), Y(w), w >= S.hi ? ' fl-b' : '', 4)).join('')}${at(332, 170, '時間（往復の回数）', 'end')}${at(38, 170, '点線：しきい値', 'start')}`); },
    fml: (S) => { const q = cwndSeq(S.th, S.hi), j = q.findIndex((w) => w >= S.hi); return `${q.slice(0, j + 1).join(' → ')} → <b>1</b><br>次のしきい値は、検出したときの半分の <b>${Math.max(2, Math.floor(q[j] / 2))}</b>${eg(Q)}`; },
    say: () => 'しきい値までは倍々で一気に、その先は 1 ずつそろそろと増やす。混雑を見つけたら（赤い点）、すぐ 1 まで下げてやり直すよ。',
  };
}
// 送れる数（RecWin と CongWin の小さいほう）
export function swinFig(Q) {
  return {
    own: '最初の値に戻す', s: { r: 8, c: 5, u: 3 }, ...still, sliders: () => [range('r', 'RecWin', 1, 10, 1), range('c', 'CongWin', 1, 10, 1), range('u', 'ACK 待ちの数', 0, 10, 1)], fmt: (_, v) => `${v} 個`, fix: (S) => { S.u = Math.min(S.u, S.r, S.c); },
    plot: (S) => { const w = Math.min(S.r, S.c), X = (k) => 14 + 32 * k; return svg(104, '続けて送れるデータ', `${Array.from({ length: 10 }, (_, k) => `<rect class="${k < S.u ? 'fl-bar fl-b' : k < w ? 'fl-bar' : 'fl-w fl-box'}" x="${X(k)}" y="34" width="26" height="24" rx="4"/>`).join('')}${gl(X(0) - 4, 26, X(S.r) - 3, 26, 'fl-now')}${at(X(0), 18, `RecWin ${S.r}`, 'start')}${gl(X(0) - 4, 66, X(S.c) - 3, 66, 'fl-now')}${at(X(0), 80, `CongWin ${S.c}`, 'start')}${at(X(0), 100, '赤：ACK 待ち　青：まだ送れる　白抜き：送れない', 'start')}`); },
    fml: (S) => `min(${S.r}, ${S.c})−${S.u} ＝ ${Math.min(S.r, S.c)}−${S.u} ＝ あと <b>${Math.min(S.r, S.c) - S.u} 個</b>${eg(Q)}`,
    say: (S) => (S.c < S.r ? 'いま効いているのは CongWin。受け取る側に余裕があっても、途中の混雑に合わせて控えめに送るよ。' : S.c > S.r ? '今度は RecWin が効いている。受け取る側があふれない量までしか送れないよ。' : '2 つが同じ。どちらか一方でも小さくなれば、そちらに合わせることになるよ。'),
  };
}
// ACK を待たずに W 個まで送る。時間は ms、1 個 1000 バイト
export function seqFig(Q) {
  const X = (t) => 30 + 2 * t;
  return {
    own: '最初の値に戻す', s: { w: Q.w ?? 5, r: Q.r ?? 50 }, ...still, sliders: () => [range('w', '続けて送る数', 1, 8, 1), range('r', '往復の遅延', 20, 100, 5)], fmt: (k, v) => (k === 'w' ? `${v} 個` : `${v} ms`),
    plot: (S) => { let d = '', a = ''; for (let t = 0; t < 150; t += S.r) for (let j = 0; j < S.w; j++) { const x = X(t) + 3 * j; d += `M${x} 34L${x + S.r} 118`; a += `M${x + S.r} 118L${x + 2 * S.r} 34`; } return svg(156, '送信側と受信側のやりとり', `<g clip-path="inset(0 0 0 0)">${pa(a, 'fl-dl fl-b')}${pa(d, 'fl-ca2')}</g>${gl(30, 34, 334, 34, 'fl-w')}${gl(30, 118, 334, 118, 'fl-w')}${at(30, 26, '送信側', 'start', ' fl-hl')}${at(30, 134, '受信側', 'start', ' fl-hl')}${gl(X(0), 142, X(S.r), 142, 'fl-now')}${at(X(S.r / 2) < 60 ? 60 : X(S.r / 2), 154, `${S.r} ms`, 'middle', ' fl-hl')}${at(334, 134, '時間 →', 'end')}`); },
    cap: () => '青：データ　赤：ACK（データを送り出す時間は 0 とする）',
    fml: (S) => `${S.w} 個 × 1000 バイト × 8 ＝ ${num(8000 * S.w, 0)} ビットを ${S.r} ms ごと<br>→ <b>${num((8 * S.w * 1000) / S.r, 0)} kbps</b>${eg(Q)}`,
    say: (S) => (S.w === 1 ? '1 個ずつだと、返事を待つ時間がほとんど。線がすかすかだよ（Stop-And-Wait）。' : '返事が来るまでのすき間に、続けて送りこむ。個数を増やした分だけ、そのまま速くなるんだ。'),
  };
}
// 失われたとき。k：失われた番号
export const resend = (m, k) => (m === 'g' ? Array.from({ length: 6 - k }, (_, j) => k + j) : [k]);
export function gbnFig(Q) {
  return {
    own: '最初の値に戻す', s: { m: 'g', k: Q.k ?? 2 }, ...still, tabs: () => ({ k: 'm', list: [['g', 'Go-Back-N'], ['s', '選択再送']] }), sliders: () => [range('k', '失われる番号', 2, 4, 1)], fmt: (_, v) => `${v} 番`,
    plot: (S) => { const X = (j) => 26 + 22 * j, r = resend(S.m, S.k), box1 = (x, n, bad, keep = true) => `<rect class="fl-w fl-box" x="${x - 8}" y="22" width="16" height="16" rx="3"/>${at(x, 34, n, 'middle', ' fl-hl')}${pa(bad ? `M${x} 40L${x + 12} 74m-5 -5l10 10m0 -10l-10 10` : `M${x} 40L${x + 26} 116`, bad ? 'fl-x' : 'fl-ca')}${bad ? '' : `<rect class="${keep ? 'fl-bar' : 'fl-w fl-box'}" x="${x + 18}" y="118" width="16" height="16" rx="3"/>${at(x + 26, 130, n, 'middle', ' fl-hl')}`}`; return svg(156, '再送のようす', `${at(8, 14, '送信側', 'start')}${[1, 2, 3, 4, 5].map((n, j) => box1(X(j), n, n === S.k, S.m === 's' || n < S.k)).join('')}${gl(168, 18, 168, 140, 'fl-tan')}${at(172, 14, 'タイマが切れる', 'start')}${r.map((n, j) => box1(188 + 22 * j, n, false)).join('')}${at(8, 152, '受信側（白抜きは、届いても捨てる）', 'start')}`); },
    fml: (S) => `${S.k} 番が失われた → 送り直すのは <b>${resend(S.m, S.k).join('・')}</b>（${resend(S.m, S.k).length} 個）${eg(Q)}`,
    say: (S) => (S.m === 'g' ? '抜けた番号から先は、届いていても受け取ってもらえない。だから、そこまで戻って全部送り直すよ。' : '届いた分は取っておいて、抜けた 1 個だけ送り直す。むだは少ないけれど、受信側に覚えておく場所がいるんだ。'),
  };
}
// 3 方向ハンドシェーク
export function hsFig(Q) {
  const M = [['SYN', 'つないでいい？', 1], ['SYNACK', 'いいよ。こちらからもいい？', 0], ['ACK', 'いいよ', 1]];
  return {
    own: '最初の値に戻す', s: { n: 3 }, ...still, sliders: () => [range('n', 'やりとりの回数', 0, 3, 1)], fmt: (_, v) => `${v} 回`,
    plot: (S) => svg(178, '3 方向ハンドシェーク', `${gl(50, 26, 50, 172, 'fl-w')}${gl(294, 26, 294, 172, 'fl-w')}${at(50, 16, 'クライアント', 'middle', ' fl-hl')}${at(294, 16, 'サーバ', 'middle', ' fl-hl')}${M.slice(0, S.n).map(([t, , r], k) => { const y = 34 + 46 * k; return `${pa(r ? `M52 ${y}L290 ${y + 34}m-9 -6l9 6l-10 3` : `M292 ${y}L54 ${y + 34}m9 -6l-9 6l10 3`, r ? 'fl-ca' : 'fl-cb')}${at(172, y + 10, t, 'middle', ' fl-hl')}`; }).join('')}`),
    fml: (S) => `相手に届くとわかった向き：${['まだなし', 'まだなし（返事待ち）', '<b>クライアント → サーバ</b>', '<b>両方向</b>'][S.n]}${eg(Q)}`,
    say: (S) => (S.n ? `「${M[S.n - 1][1]}」（${M[S.n - 1][0]}）。${S.n === 3 ? 'これで両方が相手の返事をもらえた。3 回いる理由だよ。' : S.n === 2 ? 'サーバのほうは、まだ自分の声が届いたかわからないよ。' : 'まだ返事がないので、届いたかどうかわからないよ。'}` : 'ここから始めよう。スライダーを 1 つずつ進めてみてね。'),
  };
}

// ---- 最短経路（ダイクストラ）
const ND = { A: [32, 76], B: [110, 28], C: [150, 122], D: [232, 34], E: [306, 102] };
export const edges = (ac = 5) => [['A', 'B', 2], ['A', 'C', ac], ['B', 'C', 2], ['B', 'D', 6], ['C', 'D', 1], ['C', 'E', 5], ['D', 'E', 2]];
export function dijkstra(step, ac = 5) {
  const d = { A: 0, B: Infinity, C: Infinity, D: Infinity, E: Infinity }, from = {}, done = [];
  for (let k = 0; k < step; k++) { const u = Object.keys(d).filter((x) => !done.includes(x)).sort((a, b) => d[a] - d[b])[0]; done.push(u); for (const [a, b, w] of edges(ac)) for (const [x, y] of [[a, b], [b, a]]) if (x === u && !done.includes(y) && d[u] + w < d[y]) { d[y] = d[u] + w; from[y] = u; } }
  return { d, from, done };
}
export function dijkFig(Q) {
  const path = (r, x) => (r.from[x] ? `${path(r, r.from[x])}→${x}` : x);
  return {
    own: '最初の値に戻す', s: { k: Q.k ?? 5, ac: 5 }, ...still, sliders: () => [range('k', '確定した数', 1, 5, 1), range('ac', 'A–C のコスト', 1, 9, 1)], fmt: (k, v) => (k === 'k' ? `${v} 個` : v),
    plot: (S) => { const r = dijkstra(S.k, S.ac); return svg(166, 'ダイクストラのアルゴリズム', `${edges(S.ac).map(([a, b, w]) => { const on = (r.from[a] === b && r.done.includes(a)) || (r.from[b] === a && r.done.includes(b)), [x, y] = ND[a], [u, v] = ND[b]; return `${gl(x, y, u, v, on ? 'fl-vec' : 'fl-gr2')}${at((x + u) / 2, (y + v) / 2 + 4, w, 'middle', ' fl-hl')}`; }).join('')}${Object.entries(ND).map(([k, [x, y]]) => `<circle class="fl-w fl-box" cx="${x}" cy="${y}" r="13"${r.done.includes(k) ? ' style="stroke:var(--primary);stroke-width:3.4"' : ''}/>${at(x, y + 4, k, 'middle', ' fl-hl')}${at(x, y > 90 ? y + 27 : y - 17, r.d[k] === Infinity ? '∞' : r.d[k], 'middle', ' fl-hl')}`).join('')}`); },
    cap: () => '丸の外の数字：A からの、いまわかっている最短のコスト',
    fml: (S) => { const r = dijkstra(S.k, S.ac); return `確定した順：<b>${r.done.join(' → ')}</b>${S.k === 5 ? `<br>E まで：${path(r, 'E')}、コスト <b>${r.d.E}</b>` : ''}${eg(Q)}`; },
    say: (S) => { const r = dijkstra(S.k, S.ac), u = r.done.at(-1); return S.k === 5 ? '全部確定した。太い線が、A から見た最短の道すじの木だよ。' : `${u} が確定。ここを通ると近くなる点だけ、数字を書き直したよ。次は、まだの中でいちばん小さい点だね。`; },
  };
}

// ---- サブネット。最後の 8 ビットの区切り
export const subnet = (h, p) => { const n = 2 ** (32 - p), a = Math.floor(h / n) * n; return { n, a, b: a + n - 1 }; };
export function subFig(Q) {
  const X = (h) => 14 + (316 * h) / 256;
  return {
    own: '最初の値に戻す', s: { h: Q.h, p: Q.p ?? 26 }, ...still, sliders: () => [range('p', 'ネットワーク部', 24, 30, 1), range('h', '最後の数', 0, 255, 1)], fmt: (k, v) => (k === 'p' ? `${v} ビット` : v),
    plot: (S) => { const r = subnet(S.h, S.p), m = S.p - 24; return svg(146, 'アドレスの区切り', `${Array.from({ length: 8 }, (_, k) => `<rect class="${k < m ? 'fl-bar' : 'fl-w fl-box'}" x="${70 + 26 * k}" y="20" width="22" height="22" rx="3"/>${at(81 + 26 * k, 35, (S.h >> (7 - k)) & 1, 'middle', ' fl-hl')}`).join('')}${at(70, 12, '最後の数を 2 進数で（青：ネットワーク部）', 'start')}${box(X(r.a), 74, X(r.b + 1) - X(r.a), 26, 'fl-area2')}${Array.from({ length: 2 ** m + 1 }, (_, k) => gl(X(k * r.n), 74, X(k * r.n), 100, S.p > 28 ? 'fl-gr' : 'fl-gr2')).join('')}${gl(14, 100, 330, 100, 'fl-w')}${gl(14, 74, 330, 74, 'fl-w')}${pt(X(S.h), 87, ' fl-b')}${at(14, 114, '0', 'start')}${at(330, 114, '255', 'end')}${at(clamp(X((r.a + r.b) / 2), 60, 284), 134, `${r.a} 〜 ${r.b}`, 'middle', ' fl-hl')}`); },
    fml: (S) => { const r = subnet(S.h, S.p); return `${r.n} 個ずつの区切り（ホスト部 ${32 - S.p} ビット）<br>ネットワーク <b>${Q.net}${r.a}</b>、ブロードキャスト <b>${Q.net}${r.b}</b>${eg(Q)}`; },
    say: () => 'ホスト部を全部 0 にすると区切りの先頭（ネットワークのアドレス）、全部 1 にすると最後（ブロードキャスト）になるよ。',
  };
}

// ---- CSMA。d：伝搬の遅れ、b：B が送り始める時刻（A は 0）。パケットの長さは 40
export function csmaFig(Q) {
  const T = (t) => 32 + 1.5 * t, L = 40;
  return {
    own: '最初の値に戻す', s: { d: 20, b: 10 }, ...still, sliders: () => [range('d', '伝搬の遅れ', 0, 40, 2), range('b', 'B が送りたい時刻', 2, 60, 2)], fmt: (_, v) => num(v, 0),
    plot: (S) => { const busy = S.b >= S.d && S.b < S.d + L, go = !busy, hit = S.b < S.d, sl = (x0, x1, t) => `M${x0} ${T(t)}L${x1} ${T(t + S.d)}L${x1} ${T(t + S.d + L)}L${x0} ${T(t + L)}Z`; return svg(222, 'A と B の送信', `${pa(sl(60, 284, 0), 'fl-tri')}${go ? pa(sl(284, 60, S.b), 'fl-tri fl-b') : ''}${gl(60, 24, 60, 216, 'fl-w')}${gl(284, 24, 284, 216, 'fl-w')}${at(60, 14, 'A', 'middle', ' fl-hl')}${at(284, 14, 'B', 'middle', ' fl-hl')}${pt(284, T(S.b), ' fl-b')}${at(292, T(S.b) + 4, busy ? '待つ' : '送信', 'start', ' fl-hl')}${at(52, T(0) + 4, '送信', 'end', ' fl-hl')}${hit ? at(172, T((S.b + S.d + L) / 2) + 4, '衝突', 'middle', ' fl-hl') : ''}${at(8, 212, '時間 ↓', 'start')}`); },
    fml: (S) => `A の信号が B に届くのは ${S.d} の時刻。B が確かめるのは ${S.b} の時刻<br>→ ${S.b < S.d ? '<b>まだ届いていない</b>ので、空いていると思って送り、衝突' : S.b < S.d + L ? '<b>聞こえる</b>ので、待つ' : '<b>もう通りすぎた</b>ので、送ってよい'}${eg(Q)}`,
    say: (S) => (S.d === 0 ? '遅れが 0 なら、送り始めた瞬間に全員に聞こえる。衝突は、まったく同時のときしか起きないよ。' : S.b < S.d ? 'B は先に耳をすませたのに、ぶつかった。遅れが大きいほど、このすき間が長くなるんだ。' : S.b < S.d + L ? '今度は A の信号が聞こえたので、B は送らずに待てた。これが CSMA の効き目だよ。' : 'A の送信が終わった後なので、ぶつからずに送れるよ。'),
  };
}
