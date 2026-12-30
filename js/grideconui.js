// 動く系統の画面（1.15.2）：経済負荷配分（増分燃料費の図・給電切り替え）・水火力協調（1日の λ の図・γ つまみ）・得の表示・申し込み増分・発電所効率詳細
// 計算は gridecon.js（grid.js から Gm.xxx で読む）。共有の状態は gridstate.js の U

import * as Gm from './grid.js';
import { A, drawPanel, kw, learningNow, save, yen } from './gridui.js';
import { act } from './gridfx.js';
import { haulShort, unitButtons } from './gridsel.js';
import { kwh, perfUnitsOf } from './gridpanels.js';
import { openUcSheet } from './griduc.js';
import { info } from './help.js';

const CHART_COLS = ['#2563eb', '#d97706', '#059669', '#dc2626', '#7c3aed', '#0891b2'];

function edUnitsForChart(g) {
  const reach = g.last?.ctrlReach ?? Gm.ctrlReach(g);
  return g.plants
    .filter((p) => Gm.isEdThermal(p) && Gm.plantReady(p, g.t) && Gm.ctrlLinked(g, 'plant', p, reach))
    .sort((a, b) => b.kw - a.kw || a.id.localeCompare(b.id))
    .slice(0, 6);
}

// 増分燃料費の図（SVG、横 出力 MW/kW・縦 円/kWh）
function incChartSvg(g, lc) {
  const ps = edUnitsForChart(g);
  if (!ps.length) return '<p class="small note">指令所とつながった稼働中の火力（原子力を除く）がありません</p>';
  const t = g.t;
  const maxKw = Math.max(...ps.map((p) => p.kw), 1);
  const useMw = maxKw >= 1000;
  const fmtX = (v) => (useMw ? `${Math.round(v / 1000)}` : `${Math.round(v)}`);
  const unitX = useMw ? 'MW' : 'kW';

  const cleanLines = ps.map((p, i) => {
    const minKw = Gm.plantMin(p) * p.kw;
    const x1 = minKw, x2 = p.kw;
    const y1 = Gm.incCost(g, lc, p, Gm.plantMin(p), t);
    const y2 = Gm.incCost(g, lc, p, 1, t);
    const out = g.last?.plants?.[p.id];
    const ox = out != null ? Math.max(minKw, Math.min(p.kw, out)) : null;
    const oy = ox != null ? Gm.incCost(g, lc, p, p.kw > 0 ? ox / p.kw : 0, t) : null;
    const col = CHART_COLS[i % CHART_COLS.length];
    return { p, x1, x2, y1, y2, ox, oy, col };
  });

  const netEd = (g.last?.nets || []).filter((n) => n.ed && n.lambda != null).sort((a, b) => (b.load || 0) - (a.load || 0))[0];
  const lam = netEd?.lambda ?? null;
  const ys = cleanLines.flatMap((l) => [l.y1, l.y2]);
  if (lam != null) ys.push(lam);
  const yMin0 = Math.min(...ys), yMax0 = Math.max(...ys);
  const padY = Math.max(0.2, (yMax0 - yMin0) * 0.15);
  const yMin = Math.max(0, Math.floor((yMin0 - padY) * 10) / 10);
  const yMax = Math.ceil((yMax0 + padY) * 10) / 10;

  const W = 320, H = 156, PL = 40, PR = 14, PT = 20, PB = 24;
  const PW = W - PL - PR, PH = H - PT - PB;
  const X = (v) => PL + (v / maxKw) * PW;
  const Y = (v) => PT + (1 - (v - yMin) / Math.max(0.05, yMax - yMin)) * PH;

  const yTicks = [yMin, (yMin + yMax) / 2, yMax];
  const gridY = yTicks
    .map((v) => `<line x1="${PL}" x2="${W - PR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--line)" stroke-width="1"/><text x="${PL - 4}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end" class="gedax">${v.toFixed(1)}</text>`)
    .join('');
  const gridX = [[0, '0', 'start'], [maxKw * 0.5, fmtX(maxKw * 0.5), 'middle'], [maxKw, `${fmtX(maxKw)} ${unitX}`, 'end']]
    .map(([v, lb, anc]) => `<text x="${X(v).toFixed(1)}" y="${H - 6}" text-anchor="${anc}" class="gedax">${lb}</text>`)
    .join('');
  const lamLine = lam != null
    ? `<line x1="${PL}" x2="${W - PR}" y1="${Y(lam).toFixed(1)}" y2="${Y(lam).toFixed(1)}" stroke="var(--ng)" stroke-width="1.4" stroke-dasharray="4 3"/>
       <text x="${W - PR}" y="${Math.max(PT + 10, Y(lam) - 3).toFixed(1)}" text-anchor="end" class="gedlam">λ=${lam.toFixed(2)}</text>`
    : '';
  const segs = cleanLines
    .map((l) => `<line x1="${X(l.x1).toFixed(1)}" y1="${Y(l.y1).toFixed(1)}" x2="${X(l.x2).toFixed(1)}" y2="${Y(l.y2).toFixed(1)}" stroke="${l.col}" stroke-width="2.2" stroke-linecap="round"/>`
      + (l.ox != null ? `<circle cx="${X(l.ox).toFixed(1)}" cy="${Y(l.oy).toFixed(1)}" r="3.6" fill="${l.col}" stroke="var(--card)" stroke-width="1.2"/>` : ''))
    .join('');
  const legend = cleanLines
    .map((l) => {
      const name = `${A.esc(Gm.nodeOf(g, l.p.site)?.name || '')} ${A.esc(Gm.PLANTS[l.p.type].short)} ${kw(l.p.kw)}`;
      const outTxt = l.ox != null ? ` ${kw(l.ox)}` : '';
      return `<span><i style="background:${l.col}"></i>${name}${outTxt}</span>`;
    })
    .join('');

  return `<svg class="gedchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="増分燃料費の図">${gridY}${gridX}
      <line x1="${PL}" x2="${PL}" y1="${PT}" y2="${H - PB}" stroke="var(--muted)" stroke-width="1"/>
      <line x1="${PL}" x2="${W - PR}" y1="${H - PB}" y2="${H - PB}" stroke="var(--muted)" stroke-width="1"/>
      <text x="${PL}" y="12" class="gedax">円/kWh</text>
      ${lamLine}${segs}
    </svg>
    <p class="small gedleg">${legend}</p>
    <p class="small">${lam != null ? `λ ＝ <b>${lam.toFixed(2)} 円/kWh</b>。` : ''}線が λ と交わる所が、その火力の出力</p>`;
}

// 1 日の λ の図（SVG、横 時刻 0〜23 時・縦 円/kWh）
function lamDayChartSvg(g, gamma) {
  const hist = g.lamHist || [];
  if (!hist.length) return '<p class="small note">直近 24 時間の λ の記録がたまると、図が出ます</p>';
  const byH = new Map(hist.map((x) => [((x.t % 24) + 24) % 24, x]));
  const vals = hist.map((x) => x.lam).filter((v) => v > 0);
  if (gamma != null) vals.push(gamma);
  const yMin0 = Math.min(...vals), yMax0 = Math.max(...vals);
  const padY = Math.max(0.2, (yMax0 - yMin0) * 0.15);
  const yMin = Math.max(0, Math.floor((yMin0 - padY) * 10) / 10);
  const yMax = Math.ceil((yMax0 + padY) * 10) / 10;

  const W = 320, H = 132, PL = 40, PR = 14, PT = 18, PB = 22;
  const PW = W - PL - PR, PH = H - PT - PB;
  const X = (h) => PL + (h / 23) * PW;
  const Y = (v) => PT + (1 - (v - yMin) / Math.max(0.05, yMax - yMin)) * PH;
  const cw = PW / 24;

  const hyBands = Array.from({ length: 24 }, (_, h) => {
    const rec = byH.get(h);
    if (!rec || !(rec.hydro > 0.5)) return '';
    return `<rect x="${(X(h) - cw / 2).toFixed(1)}" y="${PT}" width="${cw.toFixed(1)}" height="${PH}" fill="var(--ghydro)" opacity=".22"/>`;
  }).join('');
  const yTicks = [yMin, (yMin + yMax) / 2, yMax];
  const gridY = yTicks
    .map((v) => `<line x1="${PL}" x2="${W - PR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--line)" stroke-width="1"/><text x="${PL - 4}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end" class="gedax">${v.toFixed(1)}</text>`)
    .join('');
  const gridX = [[0, 'start'], [6, 'middle'], [12, 'middle'], [18, 'middle'], [23, 'end']]
    .map(([h, anc]) => `<text x="${X(h).toFixed(1)}" y="${H - 5}" text-anchor="${anc}" class="gedax">${h}時</text>`)
    .join('');
  const pts = [];
  let path = '';
  for (let h = 0; h < 24; h++) {
    const rec = byH.get(h);
    if (!rec) continue;
    const pt = `${X(h).toFixed(1)},${Y(rec.lam).toFixed(1)}`;
    path += path ? ` L${pt}` : `M${pt}`;
    pts.push(pt);
  }
  const gammaLine = gamma != null
    ? `<line x1="${PL}" x2="${W - PR}" y1="${Y(gamma).toFixed(1)}" y2="${Y(gamma).toFixed(1)}" stroke="var(--primary)" stroke-width="1.6" stroke-dasharray="5 3" data-gammaline/>
       <text x="${W - PR}" y="${Math.max(PT + 10, Y(gamma) - 3).toFixed(1)}" text-anchor="end" class="gedgam" data-gammalabel>γ=${gamma.toFixed(1)}</text>`
    : '';

  return `<svg class="gedchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="1日の λ の図" data-lamchart data-ymin="${yMin}" data-ymax="${yMax}" data-pt="${PT}" data-ph="${PH}">${hyBands}${gridY}${gridX}
      <line x1="${PL}" x2="${PL}" y1="${PT}" y2="${H - PB}" stroke="var(--muted)" stroke-width="1"/>
      <line x1="${PL}" x2="${W - PR}" y1="${H - PB}" y2="${H - PB}" stroke="var(--muted)" stroke-width="1"/>
      <text x="${PL}" y="11" class="gedax">円/kWh</text>
      ${path ? `<path d="${path}" fill="none" stroke="var(--text)" stroke-width="1.8"/>` : ''}
      ${gammaLine}
    </svg>
    <p class="small gedleg"><span><i style="background:var(--text)"></i>λ（直近 24 時間）</span><span><i style="background:var(--ghydro);opacity:.5"></i>水力を使った時間</span><span><i style="background:var(--primary)"></i>γ（水の値打ち）</span></p>`;
}

// 1.26.0 起動停止計画の腕試しの入口（段 1 から）
export function ucBlockHtml(g, lc) {
  if (Gm.ctrlStage(g) < 1) return '';
  if (!lc.gate.uc) {
    return `<div class="gedbox"><h4>起動停止計画の腕試し</h4><p class="small">電力系統工学「送電損失・起動停止計画・水火力協調・燃料制約」を 1 問正解すると、明日の運転計画を組めるようになります（計算機の前は、給電所の人が手で組んでいた）。</p>${unitButtons((lc.tables || Gm.gridTables(null)).gate.uc)}</div>`;
  }
  const rival = Gm.ucRival(g) === 'cdt' ? '計算機' : '指令所の手順';
  const planNote = g.ucPlan ? `<p class="small">明日（${g.ucPlan.day + 1}日目）の運転計画を採用中（予備力 ${Math.round((g.ucPlan.res ?? g.reserve) * 100)}%）。結果は翌日の報告で答え合わせ</p>` : '';
  const bestNote = g.ucBest ? `<p class="small">最高記録：${rival}より <b>−${yen(g.ucBest.diff)}</b></p>` : '';
  return `<div class="gedbox"><div class="spread grow"><h4>起動停止計画（腕試し・任意）</h4><button class="btn small primary" data-openuc>明日の運転計画を組む</button></div><p class="small">どの火力を何時に動かすかと、予備力をいくつ見るかを決める。比べる相手は${rival}。</p>${planNote}${bestNote}</div>`;
}

// 運転のパネル：「給電の優先順位」の上に出す経済負荷配分・水火力協調
export function runDispatchHtml(g, lc, { noTitle = false } = {}) {
  if (Gm.ctrlStage(g) < 4) return '';
  const mode = g.ctrl?.dispatch === 'econ' ? 'econ' : 'prio';
  const seg = `<div class="gseg gdispatchseg">${[['prio', '優先順位'], ['econ', '経済負荷配分']].map(([k, lb]) => `<button class="btn small ${mode === k ? 'on' : ''}" data-dispatch="${k}">${lb}</button>`).join('')}</div>`;
  let body = '';
  if (mode === 'econ') {
    const chart = incChartSvg(g, lc);
    let hydroBlock = '';
    if (!lc.gate.hydroTh) {
      hydroBlock = `<div class="gedbox"><h4>水火力協調（γ のつまみ）</h4><p class="small">電力系統工学「送電損失・起動停止計画・水火力協調・燃料制約」を 1 問正解すると使えます。</p>${unitButtons((lc.tables || Gm.gridTables(null)).gate.hydroTh)}</div>`;
    } else {
      const hyOn = !!g.ctrl?.hydroCo;
      const range = Gm.gammaRange(g, lc);
      const isStage5 = Gm.ctrlStage(g) >= 5;
      const autoOn = isStage5 && (g.ctrl?.gammaAuto ?? true);
      const manGamma = g.ctrl?.gamma ?? Gm.defaultGamma(g, lc);
      const gamma = autoOn && g.ctrl?.gammaAutoVal != null ? g.ctrl.gammaAutoVal : manGamma;
      const outl = hyOn ? Gm.gammaOutlook(g, lc, gamma) : null;
      const sum = Gm.edSummary(g);
      const reach = g.last?.ctrlReach ?? Gm.ctrlReach(g);
      const nonMicroHy = isStage5 && hyOn
        ? g.plants.filter((p) => Gm.AFC_TYPES.includes(p.type) && Gm.plantReady(p, g.t) && Gm.ctrlLinked(g, 'plant', p, reach) && !Gm.ctrlLinked5(g, 'plant', p, reach)).length
        : 0;
      const autoSeg = isStage5 && hyOn
        ? `<div class="spread grow"><span class="small">γ を自動で合わせる（段 5）</span><div class="gseg">${[['off', '切'], ['on', '入']].map(([k, lb]) => `<button class="btn small ${(autoOn ? 'on' : 'off') === k ? 'on' : ''}" data-gammaauto="${k}">${lb}</button>`).join('')}</div></div>`
        : '';
      hydroBlock = `<div class="gedbox">
        <div class="spread grow"><h4>水火力協調（調整池式・ダム）</h4><div class="gseg">${[['off', '切'], ['on', '入']].map(([k, lb]) => `<button class="btn small ${(hyOn ? 'on' : 'off') === k ? 'on' : ''}" data-hydroco="${k}">${lb}</button>`).join('')}</div></div>
        <p class="small">水 1 kWh の値打ちを γ とし、λ が γ より高い時間だけ水を使う（揚水・流れ込みは今のまま）。</p>
        ${hyOn ? `${autoSeg}${lamDayChartSvg(g, gamma)}
          <label class="row"><span class="small">γ（円/kWh）</span><input type="range" min="${range.min}" max="${range.max}" step="${range.step}" value="${gamma}" data-gamma ${autoOn ? 'disabled' : ''}><b data-gammav>${autoOn ? `自動 ${gamma.toFixed(1)} 円/kWh` : `${gamma.toFixed(1)} 円`}</b></label>
          ${nonMicroHy > 0 && autoOn ? `<p class="small">マイクロ波でつながっていない水力（${nonMicroHy}か所）は、手動の γ（${manGamma.toFixed(1)} 円/kWh）のまま</p>` : ''}
          <p class="small" data-gammaout>${A.esc(outl.text)}</p>
          ${sum.spillYesterday > 0.5 ? `<p class="small warn">池があふれて捨てた水（昨日）${kwh(sum.spillYesterday)}。γ が高すぎるかも（水を使う時間が短い）</p>` : ''}
          ${sum.surplusYesterday > 0.5 ? `<p class="small">うち電解槽が使った分（昨日）${kwh(sum.surplusYesterday)}</p>` : ''}
          ${unitButtons(Gm.HYDRO_TH_UNITS)}` : ''}
      </div>`;
    }
    body = `<div class="gedbox">${chart}${unitButtons(Gm.ED_UNITS)}</div>${hydroBlock}`;
  }
  const ucBlock = ucBlockHtml(g, lc);
  return `${noTitle ? '' : '<h3>給電のしかた</h3>'}${seg}${!lc.gate.econ ? `<p class="small">「経済負荷配分」を使うには、電力系統工学「燃料費特性と等増分燃料費の法則」で 1 問正解が要る。</p>${unitButtons((lc.tables || Gm.gridTables(null)).gate.econ)}` : ''}${body}${ucBlock}`;
}

export function bindRunDispatch({ $, onAll, g: gg }) {
  onAll('[data-dispatch]', 'click', async (e) => {
    const r = Gm.setDispatchMode(gg, learningNow(), e.currentTarget.dataset.dispatch);
    if (!r.ok) return A.toast(r.why);
    await save();
    drawPanel(true);
    act('dispatch', { value: r.mode });
  });
  onAll('[data-hydroco]', 'click', async (e) => {
    const on = e.currentTarget.dataset.hydroco === 'on';
    const r = Gm.setHydroCo(gg, learningNow(), on);
    if (!r.ok) return A.toast(r.why);
    await save();
    drawPanel(true);
    act('hydroCo', { value: r.on, gamma: r.gamma });
  });
  onAll('[data-gammaauto]', 'click', async (e) => {
    const on = e.currentTarget.dataset.gammaauto === 'on';
    const r = Gm.setGammaAuto(gg, learningNow(), on);
    if (!r.ok) return A.toast(r.why);
    await save();
    drawPanel(true);
    act('gammaAuto', { value: r.auto, gamma: r.gamma });
  });
  onAll('[data-gamma]', 'input', (e) => {
    const v = Number(e.target.value);
    const lbl = $('[data-gammav]');
    if (lbl) lbl.textContent = `${v.toFixed(1)} 円`;
    const out = $('[data-gammaout]');
    if (out) out.textContent = Gm.gammaOutlook(gg, learningNow(), v).text;
    const svg = $('[data-lamchart]');
    if (svg) {
      const yMin = Number(svg.dataset.ymin), yMax = Number(svg.dataset.ymax);
      const PT = Number(svg.dataset.pt), PH = Number(svg.dataset.ph);
      const y = PT + (1 - (v - yMin) / Math.max(0.05, yMax - yMin)) * PH;
      const line = svg.querySelector('[data-gammaline]');
      const gTxt = svg.querySelector('[data-gammalabel]');
      if (line) (line.setAttribute('y1', y.toFixed(1)), line.setAttribute('y2', y.toFixed(1)));
      if (gTxt) (gTxt.setAttribute('y', Math.max(PT + 9, y - 3).toFixed(1)), (gTxt.textContent = `γ=${v.toFixed(1)}`));
    }
  });
  onAll('[data-gamma]', 'change', async (e) => {
    const r = Gm.setGamma(gg, learningNow(), e.target.value);
    if (!r.ok) return A.toast(r.why);
    await save();
    drawPanel(true);
    act('gamma', { value: r.gamma });
  });
  onAll('[data-openuc]', 'click', () => openUcSheet());
}

// 運転のパネルの優先順位リスト行に付ける札
export function plantRunTagHtml(g, p) {
  if (!Gm.edEnabled(g) || !Gm.isEdThermal(p)) return '';
  return Gm.ctrlLinked(g, 'plant', p)
    ? '<span class="tag ok">λ で配分</span>'
    : '<span class="tag">指令所とつながっていない（優先順位の順）</span>';
}

// 収支のまとめ（需給のパネル）：段 4 以上なら経済負荷配分・水火力協調の得を出す
export function econSaveHtml(g) {
  if (Gm.ctrlStage(g) < 4) return '';
  const s = Gm.edSummary(g);
  const fmtSave = (v) => (v >= 0.5 ? yen(v) : v <= -0.5 ? `−${yen(-v)}` : '0 円');
  let html = `<div class="gedsave"><p class="small">経済負荷配分の得：昨日 <b>${fmtSave(s.yesterdayEd)}</b> ・ 1年で <b>${fmtSave(s.yearEd)}</b><small>（直近 7 日の 1 日あたり × 365・いまの運転が続いた場合）</small></p>`;
  if (s.hasHydroData) {
    const peakTxt = s.peakCutKw >= 500 ? `−${(s.peakCutKw / 1000).toFixed(1)} MW` : s.peakCutKw >= 1 ? `−${Math.round(s.peakCutKw)} kW` : '0 MW';
    html += `<p class="small">水火力協調の得：昨日 <b>${fmtSave(s.yesterdayHydro)}</b> ・ 1年で <b>${fmtSave(s.yearHydro)}</b> ・ ピークの火力 <b>${peakTxt}</b><small>（見込み・水を優先順位の順に使った場合と比べて。いまの運転が続いた場合）</small></p>`;
  }
  if (Gm.ctrlStage(g) >= 5) {
    html += `<p class="small">総合自動給電の得：昨日 <b>${s.yesterdayUc >= 0.5 ? `−${yen(s.yesterdayUc)}` : '0 円'}</b><small>（起動費より安く最低出力で回して節約した見込み）</small></p>`;
  }
  html += '</div>';
  return html;
}

// 申し込みのカード（4.3）：増分の燃料費
export function appMarginalHtml(g, lc, appId) {
  if (!lc?.gate?.econ) return '';
  const mc = Gm.appMarginalCost(g, lc, appId);
  if (!mc) return '';
  let line = '';
  if (mc.kind === 'short') {
    line = '受けると増える燃料費：<b class="gneg">足りない（発電所を足す必要がある）</b>';
  } else if (mc.kind === 'hydro' || mc.kind === 'geo') {
    line = `受けると増える燃料費：<b>燃料費は増えない（${mc.kind === 'geo' ? '地熱' : '水力'}）</b>（ピークの ${mc.hour}時。売値 ${mc.rate} 円/kWh）`;
  } else {
    line = `受けると増える燃料費：約 <b>${mc.cost.toFixed(1)} 円/kWh</b>（ピークの ${mc.hour}時。売値 ${mc.rate} 円/kWh） <small>※送電の損失は別</small>`;
  }
  return `<p class="small gappmc">${line}</p><p class="small gappmwhy">${A.esc(Gm.MARGINAL_WHY)}</p>`;
}

// 発電所の詳細（4.4・1章）：部分負荷の効率・50% 未満の理由・λ/γ 対象行
export function plantDetailEconHtml(g, lc, p) {
  const D = Gm.PLANTS[p.type];
  const out = g.last?.plants?.[p.id] || 0;
  const x = p.kw > 0 ? out / p.kw : 0;
  let html = '';
  if (D.coal) {
    const fk = Gm.plantFuel(p);
    const fName = Gm.FUELS[fk]?.name || '石炭';
    const eff0 = Gm.plantEff(p, lc, g);
    const effNow = x > 1e-6 ? Gm.partEff(p, lc, g, x) : null;
    const cost = Gm.fuelPrice(g, g.t, p.site, fk, p) / eff0;
    const haul = Gm.isJapan(g) && Gm.FUELS[fk]?.haul ? `・運び代 ${haulShort(g, p.site)}` : '';
    const effLine = effNow != null
      ? `効率 定格 ${(eff0 * 100).toFixed(1)}%・いま ${(effNow * 100).toFixed(1)}%（出力 ${Math.round(x * 100)}%）`
      : `効率 定格 ${(eff0 * 100).toFixed(1)}%（出力 0%）`;
    html += `<p class="small">${effLine} ・ 燃料費（${fName}）定格で ${cost.toFixed(1)} 円/kWh${haul}（定着で最大 ${(Gm.plantTop(p) * 100).toFixed(1).replace(/\.0$/, '')}%）</p>`;
    if (D.start > 0) {
      const si = Gm.startInfo(g, lc, p);
      html += si.dss
        ? `<p class="small">起動 ${si.h[0]}〜${si.h[1]} 時間（止めていた長さで変わる）${info('dss')}・起動費 ${yen(si.cost[0])}〜${yen(si.cost[1])}</p>${si.off != null ? `<p class="small">止めて ${si.off} 時間。いま起動すると ${si.nowH} 時間・${yen(si.now)}</p>` : ''}`
        : `<p class="small">起動 ${D.start}時間${D.ac ? `・起動費 ${yen(si.now)}` : ''}・止めたら ${D.start}時間は起動できない</p>`;
    }
    if (Gm.isCc(p)) { // 1.69.0
      const n = Gm.ccUnits(p), dn = Gm.ccDown(p, g.t), air = Gm.airNow(g);
      html += `<p class="small">${out > 1e-6 ? `${n} 台のうち ${Math.min(n - dn, Gm.ccRunUnits(p, x))} 台で運転` : `${n} 台`}${dn ? ` ・ <b class="gneg">${dn} 台が故障で停止</b>` : ''} ・ 気温 ${air.toFixed(0)} ℃ で出せる上限 ${Gm.fmtKw(Gm.capNow(g, p, g.t, false, lc))}${info('cc')}</p>`;
    }
    if (out > 1e-6 && x < 0.5 && !Gm.isCc(p)) {
      html += `<p class="small gconv">${A.esc(Gm.PART_WHY)}</p>${unitButtons(Gm.ED_UNITS)}`;
    }
    html += unitButtons(perfUnitsOf(lc, D.perf));
  }
  if (Gm.edEnabled(g) && Gm.isEdThermal(p) && Gm.ctrlLinked(g, 'plant', p)) {
    const inc = Gm.incCost(g, lc, p, Math.max(Gm.plantMin(p), x), g.t);
    html += `<p class="small gctrlline">λ で配分（増分燃料費 ${inc.toFixed(1)} 円/kWh）</p>`;
  } else if (Gm.hydroCoEnabled(g, lc) && Gm.AFC_TYPES.includes(p.type) && Gm.ctrlLinked(g, 'plant', p)) {
    const auto = Gm.gammaAutoEnabled(g, lc) && Gm.ctrlLinked5(g, 'plant', p);
    const gam = auto && g.ctrl.gammaAutoVal != null ? g.ctrl.gammaAutoVal : g.ctrl.gamma;
    html += `<p class="small gctrlline">γ ＝ ${auto ? '自動 ' : ''}${gam.toFixed(1)} 円/kWh より λ が高い時間だけ水を使う</p>`;
  }
  return html;
}
