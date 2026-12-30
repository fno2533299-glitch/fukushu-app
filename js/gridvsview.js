// 1.83.0 可変速揚水（二重給電誘導機）の欄：2 つの磁界の動く図・数字・改造（「発電所を見る」の揚水から。gridhydro.js が呼ぶ）
// 計算は gridvs.js（vsField・vsPumpK）。図の磁界の向きは、巻線の電流から毎回足し合わせて出す（描いた答えを動かしているのではない）

import * as Gm from './grid.js';
import { info } from './help.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TAU = Math.PI * 2, D120 = TAU / 3;
const CX = 170, CY = 126, R_SO = 118, R_SI = 84, R_RO = 77, R_SS = 95, R_RS = 63;
const PH = ['var(--mpa)', 'var(--mpb)', 'var(--mpc)'];
const SLOW = 100; // 図は実際の 1/100 の速さ
const WIN = 0.2, STEP = 0.0005; // 波形の幅（実際の時間で 0.2 秒）
const LAG = 0.55; // 2 つの磁界の向きの差（ラジアン。くみ上げ中は回転子の磁界が引っぱられて遅れる。図の値）
const f1 = (x) => (Math.abs(x) < 0.05 ? '0.0' : `${x < 0 ? '−' : ''}${Math.abs(x).toFixed(1)}`);
const xy = (r, a) => [CX + r * Math.cos(a), CY - r * Math.sin(a)];

// 三相の巻線に流れる電流（位相 ph）が作る磁界の向き。巻線の軸は 120° ずつずれている
export function field3(ph) {
  let x = 0, y = 0;
  for (let k = 0; k < 3; k++) {
    const i = Math.cos(ph - k * D120);
    x += i * Math.cos(k * D120);
    y += i * Math.sin(k * D120);
  }
  return { a: Math.atan2(y, x), m: Math.hypot(x, y) };
}

const slots = (id, r, s) => PH.map((c, k) => [1, -1].map((sg) => {
  const [x, y] = xy(r, k * D120 + (sg * Math.PI) / 2);
  return `<g data-sl="${id}${k}${sg > 0 ? 'p' : 'm'}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="${s}" fill="var(--card)" stroke="${c}" stroke-width="1.6"/><circle class="b" r="${s}" fill="${c}"/><circle class="d" r="2.2" fill="var(--card)"/><path class="x" d="M-3.4 -3.4L3.4 3.4M-3.4 3.4L3.4 -3.4" stroke="var(--card)" stroke-width="2"/></g>`;
}).join('')).join('');
const arrow = (id, c, len, w) => `<g data-ar="${id}"><path d="M${-len} 0H${len - 9}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/><path d="M${len} 0L${len - 13} -7.5V7.5Z" fill="${c}"/></g>`;

export function vsSvg() {
  return `<svg class="gm-svg gvs-fig" viewBox="0 0 340 250" role="img" aria-label="可変速の発電電動機を軸の方向から見た断面。外側の固定子と内側の回転子に、どちらも三相の巻線がある">
    <g data-r="stator"><circle cx="${CX}" cy="${CY}" r="${(R_SO + R_SI) / 2}" fill="none" stroke="var(--mchip)" stroke-width="${R_SO - R_SI}"/><circle cx="${CX}" cy="${CY}" r="${R_SO}" fill="none" stroke="var(--line)"/><circle cx="${CX}" cy="${CY}" r="${R_SI}" fill="none" stroke="var(--line)"/><path d="M${CX} ${CY - R_SO}v7" stroke="var(--muted)" stroke-width="3"/>${slots('s', R_SS, 8.5)}</g>
    <g data-r="rotor"><circle cx="${CX}" cy="${CY}" r="${R_RO}" fill="color-mix(in srgb, var(--mrotor) 22%, var(--card))" stroke="var(--mrotor)"/><path d="M${CX + R_RO} ${CY}l-12 -6v12z" fill="var(--mrotor)"/>${slots('r', R_RS, 7.5)}</g>
    <g transform="translate(${CX} ${CY})">${arrow('s', 'var(--primary)', 48, 5)}${arrow('r', 'var(--mfield)', 38, 5)}<circle r="4" fill="var(--text)"/></g></svg>`;
}
const waveSvg = (id, h, label) => `<svg class="gm-svg" viewBox="0 0 340 ${h}" role="img" aria-label="${label}"><path d="M0 ${h / 2}H340" stroke="var(--line)"/>${PH.map((c, k) => (id === 's' && k ? '' : `<path data-w="${id}${k}" fill="none" stroke="${c}" stroke-width="1.6"/>`)).join('')}</svg>`;

const HIST = '<p class="gp-note">史実：矢木沢発電所の 2 号機（1965 年運転開始）は、1990 年の取り替えのときに、世界で初めて可変速になった。大河内発電所の 4 号機（1993 年、発電 32 万 kW）は、くみ上げの電力を 24.6 万 → 40 万 kW へ約 20 秒で変えられる。奥多々良木発電所でも、使っていた機械が可変速に改造された。</p>';

export function vsPanelHtml(unitButtons = () => '') {
  return `<p class="gp-lead">固定子と回転子の<b>両方</b>に三相の巻線がある。回転子にも低い周波数の三相交流を流し、回転子の上でも磁界を回す。</p>
    <div class="gm-seg gc-seg" data-vs="view"><button type="button" data-vv="out">外から見る</button><button type="button" data-vv="in">回転子に乗って見る</button></div>
    ${vsSvg()}
    <p class="gvs-key"><span><i style="background:var(--primary)"></i>固定子の磁界</span><span><i style="background:var(--mfield)"></i>回転子の磁界</span><span><i style="background:var(--mrotor)"></i>回転子の本体（三角が目印）</span></p>
    <label class="gvs-sl"><span data-vs="nlbl"></span><input type="range" min="-6" max="6" step="0.5" value="-6" data-vs="n" aria-label="回転子の速さ（同期速度とのずれ、%）"></label>
    <div class="gvs-bt"><button type="button" class="btn small" data-vsgo="sweep">だんだん速く</button><button type="button" class="btn small" data-vsgo="sync">同期速度</button><button type="button" class="btn small" data-vsgo="run"></button></div>
    <div class="gvs-sum" data-vs="sum"></div>
    <p class="gp-lead" data-vs="say" aria-live="polite"></p>
    <table class="gp-mt" data-vs="tbl"></table>
    <p class="gm-lbl">固定子の電流（1 相だけ）</p>${waveSvg('s', 40, '固定子の電流の波形')}
    <p class="gm-lbl">回転子の電流（3 相）</p>${waveSvg('r', 60, '回転子の電流の波形')}
    <p class="gp-note">断面は 2 極で描いた（実物はもっと極が多い）。速さは実際の 1/100、波形の横幅は 0.2 秒。丸の中の ● は手前へ、× は奥へ流れる電流で、色が濃いほど大きい。</p>
    <details class="gp-mod"><summary><h3>はじめての人へ</h3></summary>
      <p>① 三相の巻線に三相交流を流すと、磁石が回っているような磁界（回転磁界）ができる。固定子の磁界の速さは、系統の周波数で決まる。</p>
      <p>② ふつうの揚水（同期機）の回転子には直流を流す。磁界は回転子に張り付いているので、2 つの磁界をそろえるには、回転子の本体が必ず同期速度で回るしかない。ポンプの速さが変えられず、くみ上げの電力も変えられない。</p>
      <p>③ 可変速では、回転子の本体が 47 Hz 分の速さでも、巻線に 3 Hz の交流を流せば、磁界は 47 ＋ 3 ＝ 50 Hz で回る。固定子の磁界とそろうので、力を伝えられる。</p>
      <p>④ 固定子からも回転子からも電力が出入りするので「二重給電」という。誘導機と似ているが、回転子の電流を外から決められるところが違う。</p></details>
    <details class="gp-mod"><summary><h3>くみ上げの電力が変わるわけ</h3></summary>
      <p>ポンプに要る電力は、ほぼ回転の速さの 3 乗に比例する。速さが 0.94 ÷ 1.06 ＝ 0.887 倍なら、電力は 0.887³ ≒ 0.70 倍。±6% 変えるだけで、70〜100% の間で調整できる。実物は、水を押し上げる高さが決まっているので、もう少し急に変わる。</p>
      <p>周波数を合わせるための変換器は、回転子の側だけにあればよい。通る電力は全体の数 % なので、全部の電力を変換するより小さくて済む。</p>
      <p>周波数が下がったら、くみ上げを減らす。発電を増やすのと同じ効き目になる。夜は動いている火力が少ないので、ここで支えられるのが大きい。</p></details>
    ${HIST}
    <div data-vs="mod"></div>
    <div class="gm-units">${unitButtons(Gm.VS_UNITS)}</div>`;
}

// 改造の欄：いまの状態・見積もり・終わったあとの前後
export function vsModHtml(g, lc, p, payHtml = () => '') {
  const M = Gm.PLANT_MODS.vs, s = Gm.plantModState(g, lc, p, 'vs');
  if (p.modAt > g.t) return `<div class="gp-mod gp-work"><h3>${esc(M.name)}<span class="gp-st can">改造中 あと ${Math.max(1, Math.ceil((p.modAt - g.t) / 24))} 日</span></h3><p class="gp-note">工事のあいだ、発電もくみ上げも止まる。</p></div>`;
  if (s.st === 'done') {
    const L = p.modLast?.key === 'vs' ? p.modLast : null, v = g.last?.vsBy?.[p.id];
    const now = v && Math.abs(v.d) > 0.5 ? `<p>いま：周波数のずれ ${v.x0 > 0 ? '＋' : '−'}${Math.abs(v.x0).toFixed(3)} Hz を見て、くみ上げを ${Gm.fmtKw(Math.abs(v.d))} ${v.d > 0 ? '増やした' : '減らした'}（${v.afc ? 'AFC' : 'ガバナフリー'}）。ずれは ${v.x > 0 ? '＋' : v.x < -5e-4 ? '−' : ''}${Math.abs(v.x).toFixed(3)} Hz になった。</p>` : '';
    return `<div class="gp-modres"><h4>${esc(M.name)}に改造した${L ? `（工期 ${L.days} 日）` : ''}</h4><table class="gp-mt"><tr><th></th><th>前</th><th>後</th></tr>
      <tr><td>1 台のくみ上げの電力</td><td>100% だけ</td><td>${Math.round(Gm.VS.lo * 100)}〜100%</td></tr><tr><td>くみ上げ中の周波数の調整</td><td>できない</td><td>できる</td></tr><tr><td>水車の効率（定格／半分）</td><td>—</td><td>＋${(Gm.VS.etaFull * 100).toFixed(1)}%／＋${(Gm.VS.etaMid * 100).toFixed(1)}%</td></tr></table>${now}</div>`;
  }
  const q = s.st === 'can' ? Gm.quotePlantMod(g, lc, p.id, 'vs') : null;
  return `<div class="gp-mod"><h3>${esc(M.name)}への改造<span class="gp-st ${s.st}">${s.st === 'can' ? 'できる' : 'まだ'}</span></h3><p class="gp-note">${s.why ? esc(s.why) : '回転子を三相の巻線に替え、励磁装置と水車も替える。固定子の作りは変わらない。'}</p>
    ${q?.ok ? `<p class="gp-note">建設費の ${Math.round(q.mod.costK * 100)}%${q.proto ? '（試作：3 倍）' : ''}・工事中は、発電もくみ上げも止まる</p>${payHtml(q)}` : ''}</div>`;
}

// 図を動かす。base()：{ hz, poles, rpm, kw（1 台） }。返り値 { stop, pause(v), refresh() }
export function mountVs(el, base) {
  const $ = (n) => el.querySelector(`[data-vs="${n}"]`);
  const still = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const S = { k: -6, view: 'out', run: !still, seen: true, sweep: false, wt: 0, wr: 0, wc: 0, last: 0, raf: 0, hist: [], acc: 0 };
  const el2 = (q) => el.querySelector(q);
  const SL = {};
  el.querySelectorAll('[data-sl]').forEach((e) => (SL[e.dataset.sl] = { b: e.querySelector('.b'), d: e.querySelector('.d'), x: e.querySelector('.x') }));
  const G = { st: el2('[data-r=stator]'), ro: el2('[data-r=rotor]'), as: el2('[data-ar=s]'), ar: el2('[data-ar=r]') };
  const W = Object.fromEntries([...el.querySelectorAll('[data-w]')].map((e) => [e.dataset.w, e]));
  const F = () => {
    const b = base();
    return { b, ...Gm.vsField(b.hz, b.poles, b.rpm * (1 + S.k / 100)) };
  };
  const NW = Math.round(WIN / STEP);
  const seed = () => {
    const { fc } = F();
    S.hist = Array.from({ length: NW + 1 }, (_, i) => S.wc - TAU * fc * (NW - i) * STEP);
  };
  const paintSlots = (id, ph) => {
    for (let k = 0; k < 3; k++) {
      const i = Math.cos(ph - k * D120), a = Math.abs(i).toFixed(2);
      for (const [n, sg] of [['p', 1], ['m', -1]]) {
        const e = SL[id + k + n], out = i * sg > 0;
        e.b.setAttribute('opacity', a);
        e.d.setAttribute('opacity', out && a > 0.15 ? 1 : 0);
        e.x.setAttribute('opacity', !out && a > 0.15 ? 1 : 0);
      }
    }
  };
  const deg = (a) => ((-a * 180) / Math.PI).toFixed(2);
  function paint() {
    const { b } = F();
    const off = S.view === 'in' ? -S.wr : 0; // 回転子に乗って見るときは、全体を回転子の分だけ戻す
    const s = field3(S.wt), r = field3(S.wc - LAG);
    paintSlots('s', S.wt);
    paintSlots('r', S.wc - LAG);
    G.st.setAttribute('transform', `rotate(${deg(off)} ${CX} ${CY})`);
    G.ro.setAttribute('transform', `rotate(${deg(S.wr + off)} ${CX} ${CY})`);
    G.as.setAttribute('transform', `rotate(${deg(s.a + off)})`);
    G.ar.setAttribute('transform', `rotate(${deg(r.a + S.wr + off)})`);
    const px = (i) => ((340 * i) / NW).toFixed(1);
    let d = '';
    for (let i = 0; i <= NW; i++) d += `${i ? 'L' : 'M'}${px(i)} ${(20 - 15 * Math.cos(S.wt - TAU * b.hz * (NW - i) * STEP)).toFixed(1)}`;
    W.s0.setAttribute('d', d);
    for (let k = 0; k < 3; k++) {
      d = '';
      for (let i = 0; i <= NW; i += 4) d += `${i ? 'L' : 'M'}${px(i)} ${(30 - 24 * Math.cos(S.hist[i] - LAG - k * D120)).toFixed(1)}`;
      W[`r${k}`].setAttribute('d', d);
    }
  }
  function text() {
    const { b, fr, fc, ns } = F(), n = b.rpm * (1 + S.k / 100), x = Gm.vsPumpK(S.k / 100), rp = Math.abs(S.k / 100) / (1 + S.k / 100);
    const sync = Math.abs(S.k) < 0.01, hi = S.k > 0;
    $('nlbl').innerHTML = `回転子の速さ <b>${Math.round(n)} rpm</b>（同期速度 ${Math.round(ns)} rpm の ${sync ? '±0' : `${hi ? '＋' : '−'}${Math.abs(S.k).toFixed(1)}`}%）`;
    $('n').value = S.k;
    $('sum').innerHTML = `<span>本体の回転<b>${f1(fr)}</b></span><i>${fc < -0.05 ? '−' : '＋'}</i><span>回転子の交流<b>${f1(Math.abs(fc))}</b></span><i>＝</i><span>磁界<b>${b.hz} Hz</b></span>`;
    $('say').textContent = sync
      ? '回転子の周波数が 0 Hz、つまり直流になった。ふつうの同期機と同じで、磁界は回転子に張り付いている。'
      : hi
        ? '本体が速すぎるので、回転子の上では磁界を逆向きに回す。合わせると、固定子の磁界とそろう。'
        : '本体が遅いので、足りない分だけ、回転子の上で磁界を先へ回す。合わせると、固定子の磁界とそろう。';
    $('tbl').innerHTML = `<tr><td>1 台のくみ上げの電力</td><td>${Gm.fmtKw(b.kw * x)}（${Math.round(x * 100)}%）</td></tr><tr><td>そのうち、回転子の巻線を通る電力</td><td>${sync ? 'ほぼ 0' : `${Gm.fmtKw(b.kw * x * rp)}（${(rp * 100).toFixed(1)}%・${hi ? '系統から入る' : '系統へ戻る'}）`}</td></tr>`;
    el.querySelectorAll('[data-vv]').forEach((x2) => (x2.classList.toggle('on', x2.dataset.vv === S.view), x2.setAttribute('aria-pressed', x2.dataset.vv === S.view)));
    el2('[data-vsgo=run]').textContent = S.run ? '止める' : '動かす';
  }
  function advance(dt) {
    // dt：実際の時間（秒）
    const { b, fr, fc } = F();
    S.wt += TAU * b.hz * dt;
    S.wr += TAU * fr * dt;
    const w0 = S.wc;
    S.wc += TAU * fc * dt;
    S.acc += dt;
    const n = Math.floor(S.acc / STEP);
    for (let i = 1; i <= n; i++) S.hist.push(w0 + ((S.wc - w0) * i) / n);
    if (n) (S.acc -= n * STEP), S.hist.splice(0, S.hist.length - NW - 1);
  }
  function frame(now) {
    S.raf = 0;
    if (!el.isConnected || !S.run || !S.seen) return;
    const dt = Math.min(0.05, S.last ? (now - S.last) / 1000 : 0);
    S.last = now;
    if (S.sweep) {
      S.k = Math.min(6, S.k + dt * 1.2); // −6 → ＋6% を 10 秒
      if (S.k >= 6) S.sweep = false;
      text();
    }
    advance(dt / SLOW);
    paint();
    S.raf = requestAnimationFrame(frame);
  }
  const go = () => {
    S.last = 0;
    if (!S.raf && S.run && S.seen) S.raf = requestAnimationFrame(frame);
  };
  const redraw = () => (seed(), text(), paint());
  const onClick = (e) => {
    const v = e.target.closest('[data-vv]'), b = e.target.closest('[data-vsgo]');
    if (v) S.view = v.dataset.vv;
    else if (b?.dataset.vsgo === 'run') (S.run = !S.run), S.run || (S.sweep = false);
    else if (b?.dataset.vsgo === 'sync') (S.sweep = false), (S.k = 0);
    else if (b) still ? (S.k = S.k >= 6 ? -6 : Math.min(6, S.k + 3)) : ((S.k = -6), (S.sweep = true), (S.run = true));
    else return;
    if (!S.run) seed();
    text();
    paint();
    go();
  };
  const onIn = (e) => {
    if (!e.target.matches('[data-vs="n"]')) return;
    S.sweep = false;
    S.k = Number(e.target.value);
    if (!S.run) seed();
    text();
    paint();
  };
  el.addEventListener('click', onClick);
  el.addEventListener('input', onIn);
  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((es) => es.forEach((en) => ((S.seen = en.isIntersecting), go())));
    io.observe(el2('.gvs-fig'));
  }
  redraw();
  go();
  return {
    refresh: redraw,
    stop: () => {
      S.run = false;
      cancelAnimationFrame(S.raf);
      io?.disconnect();
      el.removeEventListener('click', onClick);
      el.removeEventListener('input', onIn);
    },
  };
}
export const vsHead = () => `可変速（2 つの磁界）${info('vspump')}`;
