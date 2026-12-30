// 1.65.0 解説の動く図の共通の部品：回路記号・電流の点の流れ・スライダーとボタン・時間の進み
// 図ごとの中身（計算と絵）は figchop.js・figline.js・figmos.js・figsig.js・figctl.js など（グラフの部品は figplot.js）。差動対（1.49.1）だけは figlive.js にある
export const ln = (d, c = '') => `<path class="fl-w${c}" d="${d}"/>`;
export const tx = (x, y, s, a = 'start', c = 'fl-l', k = '') => `<text class="${c}" x="${x}" y="${y}" text-anchor="${a}"${k ? ` data-k="${k}"` : ''}>${s}</text>`;
export const sb = (a, b) => `${a}<tspan dy="3" font-size="8.5">${b}</tspan><tspan dy="-3">\u200b</tspan>`;
export const dot = (x, y) => `<circle class="fl-f" cx="${x}" cy="${y}" r="2.6"/>`;
// 抵抗（箱）：縦は (x, y) が上の端、横は (x, y) が左の端
export const resV = (x, y, h = 28) => `<rect class="fl-w fl-box" x="${x - 6}" y="${y}" width="12" height="${h}"/>`;
export const resH = (x, y, w = 28) => `<rect class="fl-w fl-box" x="${x}" y="${y - 6}" width="${w}" height="12"/>`;
export const coilH = (x, y, w = 48, n = 4) => ln(`M${x} ${y}${`a${w / n / 2} ${w / n / 2} 0 0 1 ${w / n} 0`.repeat(n)}`);
export const coilV = (x, y, h = 48, n = 4) => ln(`M${x} ${y}${`a${h / n / 2} ${h / n / 2} 0 0 1 0 ${h / n}`.repeat(n)}`);
// コンデンサ（縦の線の途中。板の間は 6）・電池（上が＋）・接地
export const capV = (x, y) => ln(`M${x - 11} ${y}H${x + 11}M${x - 11} ${y + 6}H${x + 11}`);
export const batV = (x, y) => ln(`M${x - 12} ${y}H${x + 12}`) + `<path class="fl-w" style="stroke-width:3.4" d="M${x - 6} ${y + 7}H${x + 6}"/>`;
export const gnd = (x, y) => ln(`M${x - 8} ${y}H${x + 8}M${x - 5} ${y + 4}H${x + 5}M${x - 2} ${y + 8}H${x + 2}`);
// ダイオード（(x, y) が中心。dir：電流の向き）
export function dio(x, y, dir = 'r') {
  const r = { r: 0, d: 90, l: 180, u: 270 }[dir];
  return `<g transform="translate(${x} ${y}) rotate(${r})"><path class="fl-w fl-box" d="M-6 -7V7L6 0zM6 -7V7"/></g>`;
}
// スイッチ：閉じた絵と開いた絵を両方置いて、setSw で切り替える。長さ 24（v：縦は上から、h：横は左から）
export const sw = (k, x, y, v = false) => `<g transform="translate(${x} ${y})${v ? ' rotate(90)' : ''}"><path class="fl-w fl-on" data-sw1="${k}" d="M0 0H24"/><path class="fl-w" data-sw0="${k}" d="M0 0L21 -11"/><circle class="fl-f" r="2.4"/><circle class="fl-f" cx="24" r="2.4"/></g>`;

const GAP = 15, SPEED = 62; // 点の間隔は一定。i / ref ＝ 1 のとき毎秒 62（図の座標）＝速さが電流に比例する
export const num = (x, d = 1) => {
  const s = Math.abs(x).toFixed(d), [a, b] = s.split('.');
  return `${x < 0 && Number(s) !== 0 ? '−' : ''}${a.replace(/\B(?=(\d{3})+$)/g, ' ')}${b ? `.${b}` : ''}`;
};
export const note = (s) => `<br><span class="fl-note">${s}</span>`;
export const range = (k, label, min, max, step) => ({ k, label, min, max, step });

// spec：s（最初の状態）・paths(S)（電流の道 { 名前: [d, 色] }）・svg(S)（絵）・calc(S)（i：名前ごとの電流、ref：太さと速さの基準）
//       h：回路の絵の高さ（なければ絵は出さず、plot を上に置くだけの図になる）
//       key（変わったら式や文も書き直す）・tabs・buttons・sliders・texts・sws・fml・say・plot・live・period（1 周の秒数。S.t が 0〜1 で進む）・clock(S)（時間を進めるか）
// 返り値は止める関数
export function mountFlow(el, spec) {
  const reduce = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const S = { t: 0, ...spec.s };
  const [STOP, MOVE] = spec.h ? ['流れを止める', '流れを動かす'] : ['動きを止める', '動かす'];
  let run = !reduce, raf = 0, last = 0, seen = true, P = {}, dots = [];
  const phase = {};
  const $ = (s) => el.querySelector(s);
  const put = (k, v) => el.querySelectorAll(`[data-k="${k}"]`).forEach((e) => { if (e.innerHTML !== v) e.innerHTML = v; });
  const val = (r) => spec.fmt?.(r.k, S[r.k], S) ?? String(S[r.k]);

  el.innerHTML = `<section class="card fl-card"><div class="fl-head"><h2>動かして確かめる</h2>${spec.h || spec.period ? `<button type="button" data-pause>${run ? STOP : MOVE}</button>` : ''}</div>
    <div data-part="tabs"></div>${spec.h ? '<div data-part="fig"></div>' : '<div data-part="plot"></div>'}<p class="fl-cap" data-part="cap"></p><div data-part="ctl"></div><div class="fl-fml" data-part="fml"></div><p class="fl-say" data-part="say"></p>${spec.h ? '<div data-part="plot"></div>' : ''}</section>`;

  const btns = (list, k) => list.map(([v, t]) => `<button type="button" data-s="${k}" data-v="${v}" aria-pressed="${String(S[k]) === String(v)}">${t}</button>`).join('');
  function draw() {
    spec.fix?.(S);
    const tabs = spec.tabs?.(S), paths = spec.paths(S);
    $('[data-part=tabs]').innerHTML = tabs ? `<div class="fl-tabs" role="group" aria-label="見せ方" style="grid-template-columns:repeat(${tabs.list.length},1fr)">${btns(tabs.list, tabs.k)}</div>` : '';
    // h がない図は、回路の絵がなくて plot だけ（波形・スペクトル・複素平面）
    if (spec.h) $('[data-part=fig]').innerHTML = `<svg viewBox="0 0 344 ${spec.h}" role="img" aria-label="${spec.aria}">${Object.entries(paths).map(([k, [d, c = '']]) => `<path class="fl-flow${c}" data-p="${k}" d="${d}"/>`).join('')}${spec.svg(S)}<g data-dots></g><g data-over>${spec.over?.(S) || ''}</g></svg>`;
    const bs = spec.buttons?.(S) || [];
    $('[data-part=ctl]').innerHTML = `${(spec.sliders?.(S) || []).map((r) => `<label class="fl-row"><span class="fl-sl">${r.label}</span><input type="range" data-r="${r.k}" min="${r.min}" max="${r.max}" step="${r.step}" value="${S[r.k]}"><b data-k="v-${r.k}">${val(r)}</b></label>`).join('')}<div class="fl-bt">${bs.map((b) => btns(b.list, b.k)).join('')}${spec.own ? `<button type="button" data-own>${spec.own}</button>` : ''}</div>`;
    P = {};
    dots = [];
    let h = '';
    for (const [k, [, c = '']] of Object.entries(paths)) {
      const e = $(`[data-p="${k}"]`), len = e.getTotalLength(), n = Math.ceil(len / GAP);
      P[k] = { e, len };
      phase[k] ??= 0;
      for (let j = 0; j < n; j++) dots.push({ k, j });
      h += `<circle class="fl-dot${c}" r="2.6"/>`.repeat(n);
    }
    const g = $('[data-dots]');
    if (g) g.innerHTML = h;
    dots.forEach((o, i) => (o.c = g.children[i]));
    update();
  }
  let C = null;
  const rate = (k) => { const x = (C.i[k] || 0) / C.ref; return Math.abs(x) < 1e-6 ? 0 : Math.max(-1.6, Math.min(1.6, x)); };
  function flow() {
    C = spec.calc(S);
    for (const k in P) {
      const x = Math.abs(rate(k)), w = x ? `${(2 + 11 * Math.min(1.25, x)).toFixed(1)}px` : '0';
      if (P[k].w !== w) { P[k].e.style.strokeWidth = P[k].w = w; P[k].e.style.visibility = x ? 'visible' : 'hidden'; }
    }
    for (const [k, on] of Object.entries(spec.sws?.(S, C) || {})) {
      $(`[data-sw1="${k}"]`)?.setAttribute('visibility', on ? 'visible' : 'hidden');
      $(`[data-sw0="${k}"]`)?.setAttribute('visibility', on ? 'hidden' : 'visible');
    }
    for (const [k, v] of Object.entries(spec.texts?.(S, C) || {})) put(k, v);
    const cap = spec.cap?.(S, C) || '';
    if ($('[data-part=cap]').textContent !== cap) $('[data-part=cap]').textContent = cap;
    place();
  }
  function place() {
    for (const { k, j, c } of dots) {
      const s = j * GAP + ((phase[k] % GAP) + GAP) % GAP;
      if (!rate(k) || s > P[k].len) { c.setAttribute('visibility', 'hidden'); continue; }
      const q = P[k].e.getPointAtLength(s);
      c.setAttribute('visibility', 'visible');
      c.setAttribute('cx', q.x.toFixed(1));
      c.setAttribute('cy', q.y.toFixed(1));
    }
  }
  let key;
  function update() {
    flow();
    key = spec.key?.(S, C);
    for (const r of spec.sliders?.(S) || []) put(`v-${r.k}`, val(r));
    $('[data-part=fml]').innerHTML = spec.fml(S, C);
    $('[data-part=say]').innerHTML = spec.say(S, C).replace(/V_(GS|DS|T)/g, 'V<sub>$1</sub>');
    $('[data-part=plot]').innerHTML = spec.plot?.(S, C) || '';
    spec.live?.(S, C, el);
  }

  // 動かすのは、画面に出ていて・見えていて・止めていないときだけ。図が画面から消えたら終わる
  function tick(now) {
    raf = 0;
    if (!el.isConnected) return stop();
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    for (const k in P) phase[k] += rate(k) * SPEED * dt;
    if (spec.period && (spec.clock?.(S) ?? true)) {
      S.t = (S.t + dt / spec.period) % 1;
      flow();
      if (spec.key?.(S, C) !== key) update();
      else spec.live?.(S, C, el);
    } else place();
    wake();
  }
  function wake() {
    if (!raf && run && seen && !document.hidden && el.isConnected) raf = requestAnimationFrame(tick);
    else if (!raf) last = 0;
  }
  const io = globalThis.IntersectionObserver ? new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; if (!el.isConnected) stop(); else wake(); }) : null;
  const onVis = () => (el.isConnected ? wake() : stop());
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    run = false;
    io?.disconnect();
    document.removeEventListener('visibilitychange', onVis);
  }
  document.addEventListener('visibilitychange', onVis);
  el.addEventListener('input', (e) => {
    const k = e.target.dataset?.r;
    if (!k) return;
    S[k] = Number(e.target.value);
    spec.fix?.(S);
    update();
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('pause' in b.dataset) { run = !run; b.textContent = run ? STOP : MOVE; wake(); return; }
    if ('own' in b.dataset) Object.assign(S, spec.s);
    else if (b.dataset.s) {
      const v = b.dataset.v, k = b.dataset.s;
      S[k] = v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v;
      spec.onSet?.(S, k);
    } else return;
    draw();
  });
  draw();
  io?.observe(el);
  wake();
  return stop;
}

// 横棒（電圧や電力の大きさ比べ）：rows ＝ [{ t: 名前, v: 値, s: 値の文字, c: 色 }]、mark ＝ [値, 名前]
export function bars(rows, max, mark = null) {
  const X = (v) => 74 + (194 * Math.max(0, v)) / max, h = rows.length * 26 + (mark ? 20 : 4);
  const mk = mark ? `<line class="fl-now" x1="${X(mark[0])}" x2="${X(mark[0])}" y1="0" y2="${h - 16}"/><text class="fl-ax" x="${X(mark[0])}" y="${h - 4}" text-anchor="middle">${mark[1]}</text>` : '';
  const bar = (r, i) => `<rect class="fl-bar${r.c || ''}" x="74" y="${i * 26 + 5}" width="${Math.max(0, X(Math.min(r.v, max * 1.02)) - 74).toFixed(1)}" height="16" rx="3"/>`;
  const txt = (r, i) => `<text class="fl-ax" x="68" y="${i * 26 + 17}" text-anchor="end">${r.t}</text><text class="fl-bv" x="${(X(Math.min(r.v, max)) + 6).toFixed(1)}" y="${i * 26 + 17}">${r.s}</text>`;
  return `<svg viewBox="0 0 344 ${h}" role="img" aria-label="大きさくらべ">${rows.map(bar).join('')}${mk}${rows.map(txt).join('')}</svg>`;
}
