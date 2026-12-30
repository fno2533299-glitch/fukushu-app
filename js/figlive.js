// 1.49.1 解説の動く図：回路図の中を電流が点で流れる。答えたあとの解説と読み流しに出す
// 計算と画面だけ（app.js・logic.js は読み込まない）。スライダーを動かしても、描き直すのはこの図だけ
import { FIG_QUESTIONS } from './figq.js';
export { FIG_QUESTIONS };

export const FIG_VT = 26; // mV
const TAIL_R = 4.35, TAIL_RO = 100; // kΩ（下が抵抗／下が電流源の出力抵抗）
// 差動対の電流（mA）。a・b：左右のコレクタ、t：下（テール）。α₀＝1
export function diffPair({ mode = 'd', vd = 0, vc = 0, i0 = 1, tail = 'r' } = {}) {
  if (mode === 'd') {
    const a = i0 / (1 + Math.exp(-vd / FIG_VT));
    return { a, b: i0 - a, t: i0 };
  }
  const t = tail === 'r' ? (5 - 0.65 + vc / 1000) / TAIL_R : 1 + vc / 1000 / TAIL_RO; // 両方を同じだけ動かすときは 1 mA で固定
  return { a: t / 2, b: t / 2, t };
}

const KEYS = ['a', 'b', 't'];
const PATHS = { a: 'M96 30V92L86 101V111L96 120V150H172', b: 'M248 30V92L258 101V111L248 120V150H172', t: 'M172 150V212' };
const GAP = 15, SPEED = 62; // 点の間隔は一定。テール電流の全部が流れるとき毎秒 62（図の座標）＝速さが電流に比例する
const ln = (d) => `<path class="fl-w" d="${d}"/>`;
const tx = (x, y, s, a = 'start', c = 'fl-l', k = '') => `<text class="${c}" x="${x}" y="${y}" text-anchor="${a}"${k ? ` data-k="${k}"` : ''}>${s}</text>`;
const sb = (a, b) => `${a}<tspan dy="3" font-size="8.5">${b}</tspan><tspan dy="-3">\u200b</tspan>`;
const res = (x, y) => `<rect class="fl-w fl-box" x="${x - 6}" y="${y}" width="12" height="28"/>`;
const mv = (v) => `${v > 0 ? '＋' : v < 0 ? '−' : ''}${Math.abs(v)} mV`;
const sup = (s) => `<sup>${s}</sup>`;

function sayOf(S) {
  if (S.mode === 'c') {
    return S.tail === 'r'
      ? '両方を同じだけ動かすと、左右の分かれ方は半分ずつのまま。でも下が抵抗だと、全体の電流が少し変わって、雑音が出力にもれるんだ。'
      : '下が電流源だと、両方を大きく動かしても電流はほとんど変わらない。だから同相の雑音が消えるんだ。';
  }
  const x = Math.abs(S.vd);
  if (x === 0) return '差がないと、電流は半分ずつに分かれるよ。';
  if (x <= 20) return 'このあたりは、差にほぼ比例して電流が移る。まっすぐ増幅できるのはここだけなんだ。';
  if (x < 90) return '曲がり始めたよ。差を増やしても、電流の移り方がだんだん鈍くなる。';
  return 'もうほとんど片側だけ。これ以上差をつけても変わらない、頭打ちの状態だよ。';
}

// 1 度に動くのは最後に出した図だけ（前の図のアニメーションは止める）
let stopPrev = null;
// 1.65.0 差動対のほかの図：出すときに、その図のファイルと共通の部品だけを読み込む
const MORE = {
  chop: () => import('./figchop.js').then((M) => M.chopFig), inv: () => import('./figchop.js').then((M) => M.invFig),
  wire3: () => import('./figline.js').then((M) => M.wire3Fig), pf: () => import('./figline.js').then((M) => M.pfixFig), feeder: () => import('./figline.js').then((M) => M.feederFig), fer: () => import('./figline.js').then((M) => M.ferrantiFig),
  ...Object.fromEntries(Object.entries({ samp: 'sampFig', four: 'fourFig', lines: 'linesFig', rot: 'rotFig', conv: 'convFig', zp: 'zpFig', quant: 'quantFig', win: 'winFig', interp: 'interpFig', sine: 'sineFig' }).map(([k, f]) => [k, () => import('./figsig.js').then((M) => M[f])])),
  ...Object.fromEntries(Object.entries({ fb: 'fbFig', obs: 'obsFig', lyap: 'lyapFig', dp: 'dpFig', nyq: 'nyqFig' }).map(([k, f]) => [k, () => import('./figctl.js').then((M) => M[f])])),
  ...Object.fromEntries(Object.entries({ wave: 'waveFig', qw: 'qwFig', iq: 'iqFig', bell: 'bellFig', am: 'amFig', shift: 'shiftFig', dsl: 'dslFig', gi: 'giFig', echo: 'echoFig', ray: 'rayFig' }).map(([k, f]) => [k, () => import('./figrf.js').then((M) => M[f])])),
  ...Object.fromEntries(Object.entries({ rl: 'rlFig', rc: 'rcFig', vi: 'viFig', rail: 'railFig', loop: 'loopFig', hb: 'hbFig' }).map(([k, f]) => [k, () => import('./figcir.js').then((M) => M[f])])),
  ...Object.fromEntries(Object.entries({ pang: 'pangFig', nose: 'noseFig', pulse: 'pulseFig', dopp: 'doppFig' }).map(([k, f]) => [k, () => import('./figpow.js').then((M) => M[f])])),
  ...Object.fromEntries(['emit', 'near', 'pat', 'dip', 'ant', 'rx', 'rsz', 'para', 'arr', 'logp'].map((k) => [k, () => import('./figant.js').then((M) => M[`${k}Fig`])])),
  ...Object.fromEntries(['disp', 'pol', 'skin', 'snell', 'bnd', 'pw', 'h2', 'iono', 'fris'].map((k) => [k, () => import('./figwav.js').then((M) => M[`${k}Fig`])])),
  ...Object.fromEntries(['twop', 'fd', 'scat', 'div', 'comb', 'zf', 'amc', 'tpcl', 'harq', 'sched', 'share', 'pl'].map((k) => [k, () => import('./figcom.js').then((M) => M[`${k}Fig`])])),
  ...Object.fromEntries(['mq', 'nr', 'cmp', 'mg1', 'expo', 'pois', 'mark', 'cwnd', 'swin', 'seq', 'gbn', 'hs', 'dijk', 'sub', 'csma'].map((k) => [k, () => import('./fignet.js').then((M) => M[`${k}Fig`])])),
  cs: () => import('./figmos.js').then((M) => M.csFig), reg: () => import('./figmos.js').then((M) => M.regFig), r2r: () => import('./figmos.js').then((M) => M.r2rFig),
};
export async function mount(el, questionId) {
  const Q = FIG_QUESTIONS[questionId];
  if (!el || !Q) return;
  if (Q.fig === 'diffpair') return mountPair(el, Q);
  const [F, { mountFlow }] = await Promise.all([MORE[Q.fig](), import('./figflow.js')]);
  if (!el.isConnected) return;
  stopPrev?.();
  stopPrev = mountFlow(el, F(Q));
}
function mountPair(el, Q) {
  stopPrev?.();
  const reduce = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const S = { mode: Q.mode, vd: Q.vd ?? 0, vc: Q.vc ?? 0, tail: 'r', run: !reduce };
  const own = Q.vd ?? 0;
  const i0 = () => (S.mode === 'd' ? Q.i0 : 1);
  const $ = (s) => el.querySelector(s);
  const key = (k) => $(`[data-k="${k}"]`);
  let L = {}, dots = [];
  const phase = { a: 0, b: 0, t: 0 };

  el.innerHTML = `<section class="card fl-card"><div class="fl-head"><h2>動かして確かめる</h2><button type="button" data-pause>${S.run ? '流れを止める' : '流れを動かす'}</button></div>
    <div class="fl-tabs" role="group" aria-label="動かし方"><button type="button" data-m="d">差をつける</button><button type="button" data-m="c">両方を同じだけ動かす</button></div>
    <div data-part="fig"></div><div data-part="ctl"></div><div class="fl-fml" data-part="fml"></div><p class="fl-say" data-part="say"></p><div data-part="plot"></div></section>`;

  function draw() {
    const d = S.mode === 'd', r = !d && S.tail === 'r';
    $('[data-part=fig]').innerHTML = `<svg viewBox="0 0 344 236" role="img" aria-label="差動対の回路図。電流が点で流れる">
      ${ln('M76 30H268')}${tx(172, 24, '＋5 V', 'middle', 'fl-l2')}${KEYS.map((k) => `<path class="fl-flow${k === 'b' ? ' fl-b' : ''}" data-p="${k}" d="${PATHS[k]}"/>`).join('')}
      ${ln('M96 30V92L84 101M84 111L96 120V150H248V120L260 111M260 101L248 92V30M172 150V212')}${ln('M84 95V117M260 95V117M84 106H52M260 106H292')}<path class="fl-f" d="M96 120l-7.5 -1.6l3.6 -4.6zM248 120l7.5 -1.6l-3.6 -4.6z"/>
      ${res(96, 46)}${res(248, 46)}${r ? res(172, 166) : `<circle class="fl-w fl-box" cx="172" cy="180" r="12"/>${ln('M172 172V186')}<path class="fl-f" d="M168 183h8l-4 7z"/>`}
      <g data-dots></g>${tx(172, 228, '−5 V', 'middle', 'fl-l2')}
      ${tx(110, 62, sb('I', 'C1'))}${tx(110, 78, '', 'start', 'fl-l', 'ia')}${tx(234, 62, sb('I', 'C2'), 'end')}${tx(234, 78, '', 'end', 'fl-l', 'ib')}${tx(190, 178, r ? '抵抗 4.35 kΩ' : '電流源')}${tx(190, 194, '', 'start', 'fl-l', 'it')}
      ${tx(2, 98, '入力 1')}${tx(2, 124, '', 'start', 'fl-l', 'va')}${tx(342, 98, '入力 2', 'end')}${tx(342, 124, '', 'end', 'fl-l', 'vb')}</svg>`;
    el.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === S.mode));
    const presets = [[0, '差なし'], ...(own === 0 || own === 104 ? [] : [[own, `この問題<br>${own} mV`]]), [104, '4V<sub>T</sub><br>104 mV']];
    $('[data-part=ctl]').innerHTML = `<div class="fl-row"><input type="range" min="${d ? -130 : -500}" max="${d ? 130 : 500}" step="${d ? 2 : 20}" value="${d ? S.vd : S.vc}" aria-label="${d ? '入力の差' : '両方の入力'}"><b data-k="vv"></b></div>
      <div class="fl-bt">${d ? presets.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('') : `<button type="button" data-t="r" aria-pressed="${S.tail === 'r'}">下が抵抗</button><button type="button" data-t="s" aria-pressed="${S.tail === 's'}">下が電流源<br>（出力抵抗 100 kΩ）</button>`}</div>`;
    L = Object.fromEntries(KEYS.map((k) => { const e = $(`[data-p="${k}"]`); return [k, { e, len: e.getTotalLength() }]; }));
    const g = $('[data-dots]');
    g.innerHTML = KEYS.map((k) => `<circle class="fl-dot${k === 'b' ? ' fl-b' : ''}" r="2.6"/>`.repeat(Math.ceil(L[k].len / GAP))).join('');
    const cs = [...g.children];
    dots = KEYS.flatMap((k) => Array.from({ length: Math.ceil(L[k].len / GAP) }, (_, n) => ({ k, n, c: cs.shift() })));
    place();
    update();
  }
  function place() {
    for (const { k, n, c } of dots) {
      const s = n * GAP + (phase[k] % GAP);
      if (s > L[k].len) { c.setAttribute('visibility', 'hidden'); continue; }
      const q = L[k].e.getPointAtLength(s);
      c.setAttribute('visibility', 'visible');
      c.setAttribute('cx', q.x.toFixed(1));
      c.setAttribute('cy', q.y.toFixed(1));
    }
  }
  function update() {
    const i = diffPair({ ...S, i0: i0() }), d = S.mode === 'd', f = (x) => `${x.toFixed(3)} mA`;
    for (const k of KEYS) L[k].e.style.strokeWidth = `${2 + (11 * i[k]) / i0()}px`;
    key('ia').textContent = f(i.a);
    key('ib').textContent = f(i.b);
    key('it').textContent = f(i.t);
    key('va').textContent = d ? mv(S.vd / 2) : mv(S.vc);
    key('vb').textContent = d ? mv(-S.vd / 2) : mv(S.vc);
    key('vv').textContent = d ? `差 ${mv(S.vd)}` : mv(S.vc);
    el.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.v) === S.vd));
    const g = i.t - 1;
    $('[data-part=fml]').innerHTML = d
      ? `I<sub>C1</sub> ＝ I<sub>EE</sub>／(1＋e${sup('−V<sub>i</sub>／V<sub>T</sub>')}) ＝ ${i0()}／(1＋e${sup(`${S.vd > 0 ? '−' : ''}${(Math.abs(S.vd) / FIG_VT).toFixed(2)}`)}) ＝ <b>${f(i.a)}</b>${Q.tan ? `<br>V<sub>i</sub>＝0 での傾き g<sub>m</sub> ＝ I<sub>EE</sub>／4V<sub>T</sub> ＝ ${Q.i0}／0.104 ＝ <b>${+(Q.i0 / 0.104).toFixed(2)} mS</b>` : ''}${Q.eg ? `<br><span class="fl-note">${Q.eg}</span>` : ''}`
      : `下を流れる電流の変化 ＝ ${mv(S.vc)} ÷ ${S.tail === 'r' ? '4.35 kΩ' : '100 kΩ'} ＝ <b>${g < -1e-9 ? '−' : ''}${Math.abs(g).toFixed(3)} mA</b>（左右に半分ずつ）<br><span class="fl-note">V<sub>BE</sub> は 0.65 V のまま変わらないと見なす。テール電流 1 mA・4.35 kΩ・100 kΩ は図のための例</span>`;
    $('[data-part=say]').textContent = sayOf(S);
    $('[data-part=plot]').innerHTML = d ? plot(i) : '';
  }
  function plot(i) {
    const I = Q.i0, X = (v) => 36 + (300 * (v + 130)) / 260, Y = (y) => 10 + 96 * (1 - y / I);
    const path = (s) => Array.from({ length: 66 }, (_, k) => { const v = -130 + 4 * k; return `${k ? 'L' : 'M'}${X(v).toFixed(1)} ${Y(diffPair({ vd: s * v, i0: I }).a).toFixed(1)}`; }).join('');
    const gm = I / (4 * FIG_VT); // mA/mV
    return `<svg viewBox="0 0 344 128" role="img" aria-label="入力の差と電流のグラフ">${[0, I / 2, I].map((y) => `<line class="fl-gr" x1="36" x2="336" y1="${Y(y)}" y2="${Y(y)}"/><text class="fl-ax" x="30" y="${Y(y) + 3.5}" text-anchor="end">${+y.toFixed(3)}</text>`).join('')}<text class="fl-ax" x="0" y="122">mA</text>
      ${[-104, -52, 0, 52, 104].map((v) => `<text class="fl-ax" x="${X(v)}" y="122" text-anchor="middle">${v}${v === 104 ? ' mV' : ''}</text>`).join('')}
      <path class="fl-ca" d="${path(1)}"/><path class="fl-cb" d="${path(-1)}"/>${Q.tan ? `<path class="fl-tan" d="M${X(-52)} ${Y(I / 2 - 52 * gm)}L${X(52)} ${Y(I / 2 + 52 * gm)}"/>` : ''}<line class="fl-now" x1="${X(S.vd)}" x2="${X(S.vd)}" y1="10" y2="106"/>
      <circle class="fl-pt" cx="${X(S.vd)}" cy="${Y(i.a)}" r="4.5"/><circle class="fl-pt fl-b" cx="${X(S.vd)}" cy="${Y(i.b)}" r="4.5"/>${tx(322, 24, sb('I', 'C1'), 'middle')}${tx(322, 98, sb('I', 'C2'), 'middle')}</svg>`;
  }

  // 動かすのは、画面に出ていて・見えていて・止めていないときだけ。図が画面から消えたら終わる
  let raf = 0, last = 0, seen = true;
  function tick(now) {
    raf = 0;
    if (!el.isConnected) return stop();
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    const i = diffPair({ ...S, i0: i0() });
    for (const k of KEYS) phase[k] += (i[k] / i0()) * SPEED * dt;
    place();
    wake();
  }
  function wake() {
    if (!raf && S.run && seen && !document.hidden && el.isConnected) raf = requestAnimationFrame(tick);
    else if (!raf) last = 0;
  }
  const io = globalThis.IntersectionObserver ? new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; if (!el.isConnected) stop(); else wake(); }) : null;
  const onVis = () => (el.isConnected ? wake() : stop());
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    S.run = false;
    io?.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    if (stopPrev === stop) stopPrev = null;
  }
  stopPrev = stop;
  document.addEventListener('visibilitychange', onVis);

  el.addEventListener('input', (e) => {
    if (e.target.type !== 'range') return;
    S[S.mode === 'd' ? 'vd' : 'vc'] = Number(e.target.value);
    update();
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.m) { S.mode = b.dataset.m; draw(); }
    else if (b.dataset.v) { S.vd = Number(b.dataset.v); $('input[type=range]').value = S.vd; update(); }
    else if (b.dataset.t) { S.tail = b.dataset.t; draw(); }
    else if ('pause' in b.dataset) { S.run = !S.run; b.textContent = S.run ? '流れを止める' : '流れを動かす'; wake(); }
  });
  draw();
  io?.observe(el);
  wake();
}
