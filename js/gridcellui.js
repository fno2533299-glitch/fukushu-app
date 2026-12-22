// 1.53.0 電解槽の相談の画面（肥料工場。水の電気分解で水素）。工場・商店街の相談（gridmach.js・gridlightui.js）の形を流用する
// 上の絵：電解槽 1 つの断面。陰極から水素、陽極から酸素の泡（水素は酸素の 2 倍）。電流密度を上げると泡が増え、熱が上限を超えると赤くなる
// 下の絵：建屋を上から見た図（槽 400 で満杯）
import * as Gm from './grid.js';
import { info } from './help.js';
import { attachOverlay, bindConsultBadge, cellModelsTableHtml, closeMotorSheet, consultChecksHtml, isActiveSheet, syncConsultBadge } from './gridmach.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (v, n = 0) => v.toLocaleString('ja-JP', { minimumFractionDigits: n, maximumFractionDigits: n });
const fmtYen = (v) => `${num(Math.round(v))} 円`;
const man = (v) => `${num(Math.round(v / 1e4))} 万円`;

// 槽の断面（340 × 170）。tau＝秒。泡は水素が酸素の 2 倍
export function cellSectionSvg(E, tau = 0) {
  const hot = E.heat > Gm.CELL_MAX_HEAT + 1e-9;
  const water = hot ? '#d9826a' : '#6fb4e0';
  const nO = Math.round(2 + E.d.j * 3), nH = nO * 2;
  let s = `<rect x="0" y="0" width="340" height="178" fill="#262b36"/><rect x="60" y="26" width="220" height="130" rx="6" fill="#8d97a3"/><rect x="68" y="34" width="204" height="114" rx="3" fill="#dfe6ec"/><rect x="68" y="52" width="204" height="96" fill="${water}"/>`;
  s += '<rect x="166" y="34" width="8" height="114" fill="#b9a27c"/><path d="M166 40h8M166 52h8M166 64h8M166 76h8M166 88h8M166 100h8M166 112h8M166 124h8M166 136h8" stroke="#8c7650" stroke-width="1"/>'; // 隔膜
  s += '<rect x="112" y="20" width="10" height="118" rx="2" fill="#4a5564"/><rect x="218" y="20" width="10" height="118" rx="2" fill="#4a5564"/>';
  const bub = (x0, dir, n, col, seed) => Array.from({ length: n }, (_, i) => {
    const sp = 0.32 + ((i * 37 + seed) % 11) / 40;
    const ph = (((i * 0.618 + seed * 0.13) % 1) + tau * sp) % 1;
    const y = 134 - ph * 80;
    const x = x0 + dir * (5 + ((i * 29 + seed) % 23)) + Math.sin(ph * 9 + i) * 2;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.8 + ((i * 13) % 5) / 3).toFixed(1)}" fill="${col}" fill-opacity=".9"/>`;
  }).join('');
  s += bub(122, 1, Math.ceil(nH / 2), '#fff', 3) + bub(112, -1, Math.floor(nH / 2), '#fff', 7) + bub(228, 1, Math.ceil(nO / 2), '#ffe08a', 5) + bub(218, -1, Math.floor(nO / 2), '#ffe08a', 2);
  s += '<path d="M117 20V8H30V60" fill="none" stroke="#5b8def" stroke-width="2.5"/><path d="M223 20V8H310V60" fill="none" stroke="#e0563f" stroke-width="2.5"/><path d="M22 60H38M26 66H34" stroke="#c9cfdb" stroke-width="2.4"/><path d="M302 60H318M306 66H314" stroke="#c9cfdb" stroke-width="2.4"/>';
  s += `<text x="30" y="82" text-anchor="middle" class="cemut">−</text><text x="310" y="82" text-anchor="middle" class="cemut">＋</text>
    <text x="92" y="47" text-anchor="middle" font-size="10.5" font-weight="700" fill="#24405c">水素 2</text><text x="248" y="47" text-anchor="middle" font-size="10.5" font-weight="700" fill="#6b4c00">酸素 1</text>
    <text x="30" y="112" text-anchor="middle" class="cemut">陰極</text><text x="310" y="112" text-anchor="middle" class="cemut">陽極</text>
    <text x="170" y="170" text-anchor="middle" class="cemut">${E.I} kA・${E.E.toFixed(2)} V・熱 ${E.heat.toFixed(2)} kW${hot ? '（熱すぎる）' : ''}</text>`;
  return s;
}
// 建屋を上から見た図：40 列 × 10 行＝400。入らない槽は下に赤で
export function cellFloorSvg(E) {
  const max = Gm.CELL_MAX_N, inN = Math.min(E.n, max), over = E.n - inN;
  const cell = (i, y0, c) => `<rect x="${10 + (i % 40) * 8}" y="${y0 + Math.floor(i / 40) * 8}" width="6.4" height="6.4" rx="1" fill="${c}"/>`;
  const rows = over ? Math.ceil(over / 40) : 0;
  const H = 96 + (over ? rows * 8 + 14 : 0);
  let s = `<rect x="5" y="5" width="328" height="86" rx="4" fill="none" stroke="currentColor" stroke-opacity=".6" stroke-width="2"/>`;
  s += `<path d="M10 ${10}h320v78h-320z" fill="currentColor" fill-opacity=".05"/>`;
  for (let i = 0; i < inN; i++) s += cell(i, 9, '#5b8def');
  if (over) {
    s += `<text x="10" y="104" class="mut">入らない ${over} 槽</text>`;
    for (let i = 0; i < over; i++) s += cell(i, 108, '#d64545');
  }
  return { svg: s, H };
}

export function openCellConsultSheet({ grid, askId, unitButtonsHtml = '', onGoUnit = null, onSave = null, onDeliver = null, onAuto = null, onClose = null } = {}) {
  const ask = (grid?.mach?.asks || []).find((a) => a.id === askId);
  if (!ask) return;
  closeMotorSheet();
  const townName = Gm.nodeOf(grid, ask.town)?.name || ask.town;
  const daysLeft = Math.max(1, Math.ceil((ask.until - grid.t) / 24));
  let D = Gm.normalizeCellDesign(Gm.CELL_STD_DESIGN);
  const S = { E: Gm.evaluateCell(D), tau: 0, last: 0 };
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gconsult gcellc';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', `${townName}の肥料工場の相談`);
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head">
      <button class="back gm-back" type="button" data-gmclose>‹ 戻る</button>
      <div class="gm-title"><b>相談：${esc(townName)}の肥料工場から（水の電気分解）${info('surplus')}</b><small>電流密度と、使う電気を決める</small></div>
    </header>
    <div class="gm-top gce-top">
      <div class="gm-topr">
        <div class="gm-vals" data-ce="vals" aria-live="polite"></div>
        <div class="gc-topacts"><button type="button" class="gc-badge" data-ce="badge"></button></div>
      </div>
    </div>
    <div class="gm-body gc-body">
      <section class="gc-card gc-ask">
        <p class="spread gc-askhead"><b>${esc(townName)}の肥料工場から</b><small class="gc-nowrap">${esc(Gm.CELL_TRIGGERS[ask.trigger] || Gm.CELL_TRIGGERS.app)} ・ あと ${daysLeft} 日</small></p>
        <p class="small gc-lead">水を電気で分けて、肥料のもとになる水素を 1 日 ${num(Gm.CELL_Q)} Nm³ 作りたい</p>
        <ul class="gc-req">
          <li>槽 1 つの電極は ${Gm.CELL_AREA} m²。電流 I ＝ 電流密度 j × ${Gm.CELL_AREA} m²</li>
          <li>水素 1 Nm³ に ${Gm.CELL_K} kA·h（2F ÷ 22.4 L）。電流効率は ${Math.round(Gm.CELL_ETA * 100)}%</li>
          <li>槽は建屋に ${Gm.CELL_MAX_N} まで。槽 1 つの熱は ${Gm.CELL_MAX_HEAT} kW まで</li>
        </ul>
        <p class="gm-note gc-reward" data-ce="reward"></p>
      </section>
      <section class="gc-card"><div data-ce="design"></div></section>
      <section class="gm-pane">
        <p class="gm-lbl">電解槽 1 つの断面（白＝水素、黄＝酸素の泡）</p>
        <svg class="gm-svg" data-ce="sec" viewBox="0 0 340 178" role="img" aria-label="電解槽の断面"></svg>
        <p class="gm-lbl">建屋を上から見た図（1 マス＝1 槽）</p>
        <svg class="gm-svg" data-ce="floor" viewBox="0 0 340 96" role="img" aria-label="建屋に並べた槽"></svg>
      </section>
      <section class="gc-card"><div data-ce="result"></div></section>
      <h3 class="gc-h">電解槽の型番</h3>
      <div data-ce="models"></div>
      ${unitButtonsHtml ? `<div class="gm-units">${unitButtonsHtml}</div>` : ''}
      ${Gm.CELL_FACTS.map((x) => `<p class="gm-note">${esc(x)}。</p>`).join('')}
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
    $('design').innerHTML = `${seg('j', '電流密度 j（kA/m²）', Gm.CELL_J.map((j) => [j, String(j)]))}
      ${seg('use', '使う電気', Object.entries(Gm.CELL_USE).map(([k, v]) => [k, v.name]))}
      <p class="gc-hint"><b>${esc(Gm.CELL_USE[D.use].name)}：</b>${esc(Gm.CELL_USE[D.use].text)}</p>
      ${D.use === 'surplus' ? `<p class="gc-hint">${esc(Gm.CELL_WINTER)}</p>` : ''}
      <p class="gc-hint"><b>考えどころ：</b>${esc(Gm.CELL_THINK)}</p>`;
    $('design').querySelectorAll('[data-cekey] button').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.closest('[data-cekey]').dataset.cekey;
        D = Gm.normalizeCellDesign({ ...D, [k]: k === 'j' ? Number(b.dataset.cev) : b.dataset.cev });
        reEval();
      }),
    );
  }
  function drawResult() {
    const E = S.E;
    syncConsultBadge($('badge'), E);
    $('vals').innerHTML = `<p><span>槽</span><b>${num(E.n)}</b></p><p><span>電力</span><b>${num(E.kw)} kW</b></p><p><span>1 Nm³</span><b>${E.w.toFixed(2)} kWh</b></p>`;
    $('result').innerHTML = `<p class="gc-verdict ${E.pass ? 'ok' : 'ng'}">${E.pass ? '相談の条件をすべて満たした' : '満たしていない条件がある'}</p>
      ${consultChecksHtml(E.checks)}
      <p class="gc-kv gc-formula">${esc(E.formulaE)}</p>
      <p class="gc-kv gc-formula">${esc(E.formulaW)}</p>
      <p class="gc-kv">槽の数 <b>${esc(E.formulaN)}</b></p>
      <p class="gc-kv">電力 <b>${esc(E.formulaP)}</b></p>
      <p class="gc-kv">槽 1 つの熱 （${E.E.toFixed(2)} − ${Gm.CELL_E_TN}）× ${E.I} kA ＝ <b>${E.heat.toFixed(2)} kW</b></p>
      <p class="gc-kv gc-kvrow"><span>設備費 <b>${man(E.cost)}</b></span><span class="gc-nowrap">電気代 <b>${fmtYen(E.yenDay)}</b>／日</span></p>
      <p class="gc-kv">15 年の費用（設備費＋電気代）<b>${man(E.cost15)}</b>${E.d.use === 'surplus' ? '<br><small>1 日 8 時間、毎日余っている前提</small>' : ''}</p>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-cesave>型番として残す</button>
        <button type="button" class="btn primary" data-cedeliver ${E.pass ? '' : 'disabled'}>この設計で納める</button>
      </div>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-ceauto>おまかせ（見返りなし）</button>
        <button type="button" class="btn" data-ceclose>あとで</button>
      </div>`;
    $('reward').innerHTML = `<b>見返り</b>：相談料 ${fmtYen(Gm.cellFee(E))}（設備費の 1%）・町の信用${D.use === 'surplus' ? `・電気が余っている間だけ、最大 ${num(E.kw)} kW を 1 kWh ${Gm.SURPLUS_YEN} 円で売れる` : ''}`;
    ov.querySelector('[data-cesave]').onclick = async () => {
      const res = onSave ? await onSave(D) : Gm.saveCellModel(grid, D);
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
    $('models').innerHTML = cellModelsTableHtml(grid, { interactive: true });
    $('models').querySelectorAll('[data-ceload]').forEach((row) =>
      row.addEventListener('click', () => {
        const m = (grid?.mach?.models || []).find((x) => x.id === row.dataset.ceload);
        if (!m?.d) return;
        D = Gm.normalizeCellDesign(m.d);
        reEval();
        toast(`${m.id} を呼び出した`);
      }),
    );
  }
  function reEval() {
    S.E = Gm.evaluateCell(D);
    drawDesign();
    drawResult();
    $('sec').innerHTML = cellSectionSvg(S.E, S.tau);
    const f = cellFloorSvg(S.E);
    $('floor').setAttribute('viewBox', `0 0 340 ${f.H}`);
    $('floor').innerHTML = f.svg;
  }
  function frame(ts) {
    if (!isActiveSheet(state) || !ov.isConnected) return;
    if (!document.hidden) {
      S.tau += S.last ? Math.min(0.1, (ts - S.last) / 1000) : 0;
      S.last = ts;
      $('sec').innerHTML = cellSectionSvg(S.E, S.tau);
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
