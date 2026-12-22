// 1.55.0 染物工場の湯の相談の画面（電熱ボイラとヒートポンプ、湯をためる槽）。肥料工場の相談（gridcellui.js）の形を流用する
// 上の絵：熱の流れ。矢印の太さは、使う電気を 1 としたときの大きさ。下の絵：1 日のうち、いつ沸かしていつ使うか
import * as Gm from './grid.js';
import { info } from './help.js';
import { attachOverlay, bindConsultBadge, closeMotorSheet, consultChecksHtml, hotModelsTableHtml, isActiveSheet, syncConsultBadge } from './gridmach.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (v, n = 0) => v.toLocaleString('ja-JP', { minimumFractionDigits: n, maximumFractionDigits: n });
const fmtYen = (v) => `${num(Math.round(v))} 円`;
const man = (v) => `${num(Math.round(v / 1e4))} 万円`;

const EL = '#f2c230', HOT = '#e8604a', COLD = '#4a9be0';
const W1 = 8; // 使う電気 1 の矢印の太さ
// 太さ w の矢印（まっすぐ）。中を白い点線が流れる
function arrow(x1, y1, x2, y2, w, col, tau) {
  const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L, hd = Math.min(14, 6 + w * 0.4), hw = w / 2 + 5;
  const bx = x2 - ux * hd, by = y2 - uy * hd;
  const f = (v) => v.toFixed(1);
  return `<path d="M${f(x1)} ${f(y1)}L${f(bx + ux)} ${f(by + uy)}" stroke="${col}" stroke-width="${f(w)}"/><path d="M${f(x2)} ${f(y2)}L${f(bx - uy * hw)} ${f(by + ux * hw)}L${f(bx + uy * hw)} ${f(by - ux * hw)}z" fill="${col}"/><path d="M${f(x1)} ${f(y1)}L${f(bx)} ${f(by)}" stroke="#fff" stroke-opacity=".7" stroke-width="1.6" stroke-dasharray="4 8" stroke-dashoffset="${f(-((tau * 22) % 12))}"/>`;
}
// 熱の流れ（340 × 196）
export function hotFlowSvg(E, tau = 0) {
  const T = (x, y, s, a = 'middle', c = 'cemut') => `<text x="${x}" y="${y}" text-anchor="${a}" class="${c}">${s}</text>`;
  const B = (x, y, s, a = 'middle') => `<text x="${x}" y="${y}" text-anchor="${a}" font-size="12" font-weight="700" fill="#fff">${s}</text>`;
  const wave = (x0, x1, y) => `<path d="M${x0} ${y}${Array.from({ length: Math.round((x1 - x0) / 12) }, (_, i) => `q6 ${(i % 2 ? 4 : -4)} 12 0`).join('')}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.5"/>`;
  let s = '<rect width="340" height="196" fill="#262b36"/>';
  if (E.d.src === 'heater') {
    const g = 0.75 + 0.25 * Math.sin(tau * 4);
    s += '<rect x="150" y="40" width="120" height="118" rx="10" fill="#dfe6ec"/><rect x="156" y="54" width="108" height="98" rx="6" fill="#e39a86"/>' + wave(158, 262, 55);
    s += `<path d="M150 124h22l6 -14 12 28 12 -28 12 28 12 -28 6 14h14" fill="none" stroke="#ff4a1c" stroke-width="12" stroke-linejoin="round" stroke-opacity="${(0.28 * g).toFixed(2)}"/><path d="M150 124h22l6 -14 12 28 12 -28 12 28 12 -28 6 14h14" fill="none" stroke="#ff3b14" stroke-width="4.5" stroke-linejoin="round"/>`;
    s += Array.from({ length: 9 }, (_, i) => { const p = (i * 0.37 + tau * 0.35) % 1; return `<circle cx="${(176 + ((i * 31) % 70) + Math.sin(p * 8 + i) * 2).toFixed(1)}" cy="${(112 - p * 52).toFixed(1)}" r="2" fill="#fff" fill-opacity="${(0.8 * (1 - p)).toFixed(2)}"/>`; }).join('');
    s += arrow(66, 124, 146, 124, W1, EL, tau) + arrow(272, 96, 316, 96, W1 * E.k, HOT, tau);
    s += B(60, 121, '電気 1', 'end') + T(60, 135, `${num(E.day)} kWh`, 'end') + B(304, 80, `熱 ${E.k}`) + T(210, 34, '電熱線（ジュール熱）') + T(170, 182, `電気 ${num(E.day)} × ${E.k} ＝ 湯の熱 ${num(E.day * E.k)} kWh/日`);
    return s;
  }
  // ヒートポンプ：左が蒸発器（外の熱をもらう）、右が凝縮器（湯に渡す）
  const L = 104, R = 226, Y0 = 52, Y1 = 142;
  const dash = `stroke-dasharray="7 7" stroke-dashoffset="${(-((tau * 26) % 14)).toFixed(1)}"`;
  s += '<rect x="214" y="70" width="58" height="78" rx="7" fill="#dfe6ec"/><rect x="218" y="80" width="50" height="64" rx="4" fill="#e39a86"/>' + wave(219, 267, 81);
  const cold = `M165 ${Y1}H${L}V122h-12v-9h24v-9h-24v-9h24v-9h-12V${Y0}H146`, hot = `M186 ${Y0}H${R + 14}V88h-12v9h24v9h-24v9h24v9h-12V${Y1}H177`;
  for (const [d, c] of [[cold, COLD], [hot, HOT]]) s += `<path d="${d}" fill="none" stroke="${c}" stroke-width="5" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.6" ${dash}/>`;
  const a = tau * 5;
  s += `<circle cx="166" cy="${Y0}" r="19" fill="#5a6675" stroke="#c9cfdb" stroke-width="2"/>${[0, 1, 2].map((i) => `<path d="M166 ${Y0}l${(13 * Math.cos(a + i * 2.094)).toFixed(1)} ${(13 * Math.sin(a + i * 2.094)).toFixed(1)}" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`).join('')}`;
  s += `<path d="M160 ${Y1 - 9}l22 18v-18l-22 18z" fill="#c9cfdb"/>`;
  s += arrow(166, 2, 166, 31, W1, EL, tau) + arrow(22, 104, 84, 104, W1 * (E.k - 1), COLD, tau) + arrow(276, 112, 322, 112, W1 * E.k, HOT, tau);
  s += B(178, 14, '電気 1', 'start') + B(50, 82, `外の熱 ${E.k - 1}`) + B(300, 80, `湯の熱 ${E.k}`);
  s += T(166, 84, '圧縮機') + T(171, 126, '膨張弁') + T(L, 162, '蒸発器') + T(243, 162, '凝縮器');
  s += T(170, 184, `電気 ${num(E.day)} ＋ 外の熱 ${num(E.day * (E.k - 1))} ＝ 湯の熱 ${num(E.day * E.k)} kWh/日`);
  return s;
}
// 1 日の流れ（340 × 128）：20 時から次の 20 時まで。黄＝沸かす電気、青い帯＝湯を使う時間、赤＝槽にたまった湯
export function hotDaySvg(E, tau = 0) {
  const X0 = 62, X1 = 332, Y0 = 18, Y1 = 98, S0 = 20;
  const x = (k) => X0 + ((X1 - X0) * k) / 24, max = 200, y = (v) => Y1 - ((Y1 - Y0) * v) / max;
  const now = (tau * 1.5) % 24, hNow = (S0 + now) % 24;
  let s = `<rect x="${x(12)}" y="${Y0}" width="${x(20) - x(12)}" height="${Y1 - Y0}" fill="#5b8def" fill-opacity=".16"/><text x="${x(16)}" y="${Y0 - 5}" text-anchor="middle" class="mut">湯を使う</text>`;
  for (let k = 0; k < 24; k++) {
    const h = (S0 + k) % 24;
    if (Gm.hotHour(E.night, h)) s += `<rect x="${(x(k) + 0.6).toFixed(1)}" y="${y(E.kw).toFixed(1)}" width="${((X1 - X0) / 24 - 1.2).toFixed(1)}" height="${(Y1 - y(E.kw)).toFixed(1)}" fill="${E.pass ? EL : '#d64545'}"/>`;
  }
  const lim = Gm.HOT_USE[E.d.tank].max, a = E.night ? 2 : 12;
  s += `<path d="M${x(a)} ${y(lim)}H${x(a + 8)}" stroke="#d64545" stroke-width="1.6" stroke-dasharray="4 3"/><text x="${E.night ? x(a + 4) : x(a) - 4}" y="${E.night ? Y0 - 5 : y(lim) + 3}" text-anchor="${E.night ? 'middle' : 'end'}" class="mut">空き ${lim} kW</text>`;
  if (E.night) s += `<path d="${Array.from({ length: 49 }, (_, i) => `${i ? 'L' : 'M'}${x(i / 2).toFixed(1)} ${(Y1 - (Y1 - Y0 - 14) * Gm.hotTankLevel((S0 + i / 2) % 24)).toFixed(1)}`).join('')}" fill="none" stroke="${HOT}" stroke-width="2.2"/>`;
  s += `<path d="M${X0} ${Y1}H${X1}" stroke="currentColor" stroke-opacity=".5"/>` + [0, 4, 8, 12, 16, 20, 24].map((k) => `<text x="${x(k)}" y="${Y1 + 13}" text-anchor="${k === 24 ? 'end' : 'middle'}" class="mut">${(S0 + k) % 24}${k === 24 ? ' 時' : ''}</text>`).join('');
  s += `<path d="M${x(now).toFixed(1)} ${Y0}V${Y1}" stroke="currentColor" stroke-opacity=".7" stroke-width="1.2"/>`;
  // 左：槽（なければ、使う間だけ湯がある釜）
  const lv = E.night ? Gm.hotTankLevel(hNow) : Gm.hotHour(false, hNow) ? 0.6 : 0;
  s += `<rect x="10" y="${Y0 + 6}" width="34" height="${Y1 - Y0 - 6}" rx="5" fill="none" stroke="currentColor" stroke-opacity=".6" stroke-width="2"/><rect x="13" y="${(Y1 - 3 - (Y1 - Y0 - 12) * lv).toFixed(1)}" width="28" height="${((Y1 - Y0 - 12) * lv).toFixed(1)}" rx="2" fill="${HOT}"/><text x="27" y="${Y1 + 13}" text-anchor="middle" class="mut">${E.night ? '槽の湯' : '釜の湯'}</text>`;
  return s;
}

export function openHotConsultSheet({ grid, askId, unitButtonsHtml = '', onGoUnit = null, onSave = null, onDeliver = null, onAuto = null, onClose = null } = {}) {
  const ask = (grid?.mach?.asks || []).find((a) => a.id === askId);
  if (!ask) return;
  closeMotorSheet();
  const townName = Gm.nodeOf(grid, ask.town)?.name || ask.town;
  const daysLeft = Math.max(1, Math.ceil((ask.until - grid.t) / 24));
  let D = Gm.normalizeHotDesign(Gm.HOT_STD_DESIGN);
  const S = { E: Gm.evaluateHot(D), tau: 0, last: 0 };
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gconsult gcellc ghotc';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', `${townName}の染物工場の相談`);
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head">
      <button class="back gm-back" type="button" data-gmclose>‹ 戻る</button>
      <div class="gm-title"><b>相談：${esc(townName)}の染物工場から（染めに使う湯）${info('heatpump')}</b><small>温め方と、湯をためる槽を決める</small></div>
    </header>
    <div class="gm-top gce-top">
      <div class="gm-topr">
        <div class="gm-vals" data-ce="vals" aria-live="polite"></div>
        <div class="gc-topacts"><button type="button" class="gc-badge" data-ce="badge"></button></div>
      </div>
    </div>
    <div class="gm-body gc-body">
      <section class="gc-card gc-ask">
        <p class="spread gc-askhead"><b>${esc(townName)}の染物工場から</b><small class="gc-nowrap">${esc(Gm.HOT_TRIGGERS[ask.trigger] || Gm.HOT_TRIGGERS.app)} ・ あと ${daysLeft} 日</small></p>
        <p class="small gc-lead">1 日に ${num(Gm.HOT_KG / 1000)} t の水を、${Gm.HOT_T0} ℃ から ${Gm.HOT_T1} ℃ に温めたい。いまは油のボイラを使っている</p>
        <ul class="gc-req">
          <li>要る熱：${Gm.HOT_HEAT_FORMULA}</li>
          <li>沸かすのは 1 日 ${Gm.HOT_HOURS} 時間。受電設備の空きは、昼 ${Gm.HOT_USE.no.max} kW、工場が止まる夜は ${Gm.HOT_USE.yes.max} kW</li>
        </ul>
        <p class="gm-note gc-reward" data-ce="reward"></p>
      </section>
      <section class="gc-card"><div data-ce="design"></div></section>
      <section class="gm-pane">
        <p class="gm-lbl">熱の流れ（矢印の太さは、使う電気を 1 としたときの大きさ）</p>
        <svg class="gm-svg" data-ce="sec" viewBox="0 0 340 196" role="img" aria-label="熱の流れ"></svg>
        <p class="gm-lbl">1 日の流れ（黄＝沸かす電気）</p>
        <svg class="gm-svg" data-ce="floor" viewBox="0 0 340 116" role="img" aria-label="沸かす時間と湯を使う時間"></svg>
      </section>
      <section class="gc-card"><div data-ce="result"></div></section>
      <h3 class="gc-h">湯の設備の型番</h3>
      <div data-ce="models"></div>
      ${unitButtonsHtml ? `<div class="gm-units">${unitButtonsHtml}</div>` : ''}
      <p class="gm-note">10 ℃ の外の熱を ${Gm.HOT_T1} ℃ に上げるときの COP の理論の上限は、338 ÷ 55 ＝ ${Gm.HOT_COP_MAX.toFixed(2)}。COP 4 はその ${Math.round((4 / Gm.HOT_COP_MAX) * 100)}%、COP 3 は ${Math.round((3 / Gm.HOT_COP_MAX) * 100)}%。</p>
    </div>
    <div class="gc-toast" data-ce="toast" hidden role="status"></div>
  </div>`;
  const state = attachOverlay(ov, onClose);
  const $ = (n) => ov.querySelector(`[data-ce="${n}"]`);
  let toastTimer = 0;
  const toast = (msg) => {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 2200);
  };
  const seg = (key, label, opts) => `<div class="gc-row"><span class="gc-lbl">${label}</span><div class="gc-segbox"><div class="gm-seg gc-seg" data-cekey="${key}">${opts.map(([v, t]) => `<button type="button" data-cev="${v}" class="${String(D[key]) === String(v) ? 'on' : ''}">${esc(t)}</button>`).join('')}</div></div></div>`;

  function drawDesign() {
    $('design').innerHTML = `${seg('src', '温め方', Object.entries(Gm.HOT_SRC).map(([k, v]) => [k, k === 'heater' ? v.name : `HP ${v.short}`]))}
      <p class="gc-hint"><b>${esc(Gm.HOT_SRC[D.src].name)}：</b>${esc(Gm.HOT_SRC[D.src].text)}</p>
      ${seg('tank', '湯をためる槽', Object.entries(Gm.HOT_USE).map(([k, v]) => [k, v.name]))}
      <p class="gc-hint"><b>${esc(Gm.HOT_USE[D.tank].short)}：</b>${esc(Gm.HOT_USE[D.tank].text)}</p>
      <p class="gc-hint"><b>考えどころ：</b>${esc(Gm.HOT_THINK)}</p>`;
    $('design').querySelectorAll('[data-cekey] button').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.closest('[data-cekey]').dataset.cekey;
        D = Gm.normalizeHotDesign({ ...D, [k]: b.dataset.cev });
        reEval();
      }),
    );
  }
  function drawResult() {
    const E = S.E;
    syncConsultBadge($('badge'), E);
    $('vals').innerHTML = `<p><span>電気</span><b>${num(E.day)} kWh/日</b></p><p><span>大きさ</span><b>${num(E.kw)} kW</b></p><p><span>15 年</span><b>${man(E.cost15)}</b></p>`;
    $('result').innerHTML = `<p class="gc-verdict ${E.pass ? 'ok' : 'ng'}">${E.pass ? '相談の条件をすべて満たした' : '満たしていない条件がある'}</p>
      ${consultChecksHtml(E.checks)}
      <p class="gc-kv gc-formula">${esc(E.formula)}</p>
      <p class="gc-kv">大きさ ${num(E.day)} ÷ ${Gm.HOT_HOURS} 時間 ＝ <b>${num(E.kw)} kW</b></p>
      <p class="gc-kv gc-kvrow"><span>設備費 <b>${man(E.cost)}</b></span><span class="gc-nowrap">電気代 <b>${man(E.yenYear)}</b>／年</span></p>
      <p class="gc-kv">15 年の費用（設備費＋電気代）<b>${man(E.cost15)}</b></p>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-cesave>型番として残す</button>
        <button type="button" class="btn primary" data-cedeliver ${E.pass ? '' : 'disabled'}>この設計で納める</button>
      </div>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-ceauto>おまかせ（今のボイラのまま）</button>
        <button type="button" class="btn" data-ceclose>あとで</button>
      </div>`;
    $('reward').innerHTML = `<b>見返り</b>：相談料 ${fmtYen(Gm.hotFee(E))}（設備費と同じ）・町の信用。工場の電気が${E.night ? '、夜の 22〜6 時に' : '、昼の 8〜16 時に'}少し増える`;
    ov.querySelector('[data-cesave]').onclick = async () => {
      const res = onSave ? await onSave(D) : Gm.saveHotModel(grid, D);
      if (!res?.ok) return toast(res?.why || '保存できなかった');
      toast(`${res.model.id} を型番として残した`);
      drawModels();
    };
    ov.querySelector('[data-cedeliver]').onclick = async () => {
      if (!E.pass || !onDeliver) return;
      const res = await onDeliver(askId, D);
      if (!res?.ok) return toast(res?.why || '納められなかった');
      closeMotorSheet();
    };
    ov.querySelector('[data-ceauto]').onclick = async () => {
      if (onAuto) await onAuto(askId);
      closeMotorSheet();
    };
    ov.querySelector('[data-ceclose]').onclick = closeMotorSheet;
    ov.querySelectorAll('[data-chk]').forEach((b) => b.addEventListener('click', () => ov.querySelector('.gm-pane')?.scrollIntoView({ behavior: 'smooth', block: 'start' })));
  }
  function drawModels() {
    $('models').innerHTML = hotModelsTableHtml(grid, { interactive: true });
    $('models').querySelectorAll('[data-hoload]').forEach((row) =>
      row.addEventListener('click', () => {
        const m = (grid?.mach?.models || []).find((x) => x.id === row.dataset.hoload);
        if (!m?.d) return;
        D = Gm.normalizeHotDesign(m.d);
        reEval();
        toast(`${m.id} を呼び出した`);
      }),
    );
  }
  function draw() {
    $('sec').innerHTML = hotFlowSvg(S.E, S.tau);
    $('floor').innerHTML = hotDaySvg(S.E, S.tau);
  }
  function reEval() {
    S.E = Gm.evaluateHot(D);
    drawDesign();
    drawResult();
    draw();
  }
  function frame(ts) {
    if (!isActiveSheet(state) || !ov.isConnected) return;
    if (!document.hidden) {
      S.tau += S.last ? Math.min(0.1, (ts - S.last) / 1000) : 0;
      S.last = ts;
      draw();
    }
    state.raf = requestAnimationFrame(frame);
  }
  ov.querySelector('[data-gmclose]').onclick = closeMotorSheet;
  ov.querySelectorAll('[data-unitgo]').forEach((b) =>
    b.addEventListener('click', () => {
      const uid = b.dataset.unitgo;
      closeMotorSheet();
      onGoUnit?.(uid);
    }),
  );
  bindConsultBadge($('badge'), ov);
  reEval();
  drawModels();
  if (!still) state.raf = requestAnimationFrame(frame);
  return state;
}
