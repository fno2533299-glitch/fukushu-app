// 動く系統の画面（1.45.0）：1年のリザルト画面・記録の「系統」タブ（通算のページ）
// 計算は griddata.js（yearMetrics / JP_RELIABILITY_REF）・gridrec.js（life）
// 方針：測った結果と授業の言葉だけを出す（直し方や「こうすると得」は書かない）

import * as Gm from './grid.js';
import * as Rc from './gridrec.js';
import { U } from './gridstate.js';
import { A, bindDock, DEV, dockHtml, eraName, G, kw, onGrid, pct, rec, screen, setPanel, syncSheet } from './gridui.js';
import { focusOn } from './gridfx.js';
import { closeTownView, drawMap } from './gridmap.js';
import { drawMenu, goUnit, unitButtons } from './gridsel.js';
import { bessYearHtml } from './gridbessui.js';
import { kwh } from './gridpanels.js';

const esc = (s) => (A ? A.esc(s) : String(s ?? ''));
const yen = Gm.fmtYen;
const fmtNum = (v, d = 2) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(d));
const fmtInt = (v) => (v == null || !Number.isFinite(v) ? '—' : Math.round(v).toLocaleString('ja-JP'));

// 前年比の矢印（invert = true は少ない方が良い指標：下が緑・上が赤）
function diffBadge(cur, prev, { invert = false, fmt = (v) => v.toFixed(2), unit = '' } = {}) {
  if (cur == null || prev == null || !Number.isFinite(cur) || !Number.isFinite(prev)) return '';
  const d = cur - prev;
  if (Math.abs(d) < 1e-9) return `<span class="gresd same">前年 ${fmt(prev)}${unit} →</span>`;
  const up = d > 0;
  const good = invert ? !up : up;
  return `<span class="gresd ${good ? 'ok' : 'ng'}">前年 ${fmt(prev)}${unit} ${up ? '↑' : '↓'}</span>`;
}

// 電源の組み合わせ（横の帯と内訳の文）
function genMixHtml(gm) {
  if (!gm || !(gm.total > 0)) return '';
  const segs = [
    ['coal', '石炭', gm.coalPct, 'var(--gcoal, #6b7280)'],
    ['oil', '重油', gm.oilPct, 'var(--goil, #b45309)'],
    ['lng', 'LNG', gm.lngPct, 'var(--glng, #0891b2)'],
    ['wood', 'バイオマス', gm.woodPct || 0, 'var(--gbio, #8a6a3a)'], // 1.85.0
    ['nuclear', '原子力', gm.nuclearPct, 'var(--gnuc, #7c3aed)'],
    ['hydro', '水力', Math.max(0, (gm.hydroPct || 0) - (gm.pumpedPct || 0)), 'var(--ghydro, #2563eb)'],
    ['pumped', '揚水', gm.pumpedPct, 'var(--gpump, #60a5fa)'],
    ['geo', '地熱', gm.geoPct || 0, 'var(--ggeo, #c0476f)'], // 1.72.0
    ['wind', '風力', gm.windPct || 0, 'var(--gwind, #5aa469)'], // 1.54.0
    ['pv', '太陽光', gm.pvPct || 0, 'var(--gpv, #d9a300)'],
    ['roof', '屋根の太陽光', gm.roofPct || 0, 'var(--groof, #ead07a)'], // 1.54.1
  ].filter(([, , p]) => p > 0);
  if (!segs.length) return '';
  const bar = segs.map(([, nm, p, col]) => `<i style="width:${p}%;background:${col}" title="${nm} ${p}%"></i>`).join('');
  const txt = segs.map(([, nm, p]) => `${nm} ${p}%`).join(' ・ ');
  return `<div class="gresmix"><div class="gresmixbar">${bar}</div><p class="small muted">${txt}</p></div>`;
}

// 負荷持続曲線（SVG）：y.dBins を大きい箱から積み上げ、横軸＝時間・縦軸＝需要、最大のときの供給力を赤い点線で重ねる
export function loadDurationSvg(y) {
  if (!Array.isArray(y?.dBins) || !y.dBins.length) return '';
  const totalH = y.dBins.reduce((a, b) => a + (b || 0), 0);
  if (!(totalH > 0)) return '';
  const base = y.dBase > 0 ? y.dBase : y.startAcc > 0 ? y.startAcc : y.maxD || 1;
  // 高い箱から順に累積時間を作る（箱 i の代表値＝(i + 0.5) * 2% * base、最上箱は maxD と揃える）
  const pts = [];
  let cum = 0;
  let maxVal = y.maxD || 0;
  for (let i = y.dBins.length - 1; i >= 0; i--) {
    const h = y.dBins[i] || 0;
    if (!h) continue;
    const v = i === y.dBins.length - 1 ? Math.max(base * 2, y.maxD || 0) : Math.min(y.maxD || Infinity, base * ((i + 0.5) * 0.02));
    if (v > maxVal) maxVal = v;
    pts.push({ h0: cum, h1: cum + h, v });
    cum += h;
  }
  if (!pts.length) return '';
  const cap = y.capAtMax > 0 ? y.capAtMax : null;
  const yTop = Math.max(1e-6, maxVal, cap || 0) * 1.1;
  const W = 320, H = 136, pL = 44, pR = 10, pT = 10, pB = 22;
  const pw = W - pL - pR, ph = H - pT - pB;
  const X = (h) => pL + (h / totalH) * pw;
  const Y = (v) => pT + ph - (Math.min(v, yTop) / yTop) * ph;
  const f = (v) => v.toFixed(1);
  let d = `M${f(X(0))},${f(Y(pts[0].v))}`;
  for (const pt of pts) d += ` L${f(X(pt.h0))},${f(Y(pt.v))} L${f(X(pt.h1))},${f(Y(pt.v))}`;
  const area = `${d} L${f(X(totalH))},${f(pT + ph)} L${f(pL)},${f(pT + ph)}Z`;
  const capLine = cap != null
    ? `<line x1="${pL}" x2="${W - pR}" y1="${f(Y(cap))}" y2="${f(Y(cap))}" class="grescapline"/>
       <text x="${W - pR - 2}" y="${f(Math.max(pT + 9, Y(cap) - 3))}" text-anchor="end" class="grescaplbl">最大時の供給力 ${esc(kw(cap))}</text>`
    : '';
  const days = Math.round(totalH / 24);
  return `<svg class="grescurve" viewBox="0 0 ${W} ${H}" role="img" aria-label="1年の負荷持続曲線">
    <line x1="${pL}" x2="${W - pR}" y1="${pT + ph}" y2="${pT + ph}" stroke="var(--line)" stroke-width="1"/>
    <line x1="${pL}" x2="${pL}" y1="${pT}" y2="${pT + ph}" stroke="var(--line)" stroke-width="1"/>
    <path d="${area}" class="grescarea"/>
    <path d="${d}" class="grescline"/>
    ${capLine}
    <text x="${pL - 4}" y="${pT + 7}" text-anchor="end" class="gresax">${esc(kw(yTop))}</text>
    <text x="${pL - 4}" y="${pT + ph}" text-anchor="end" class="gresax">0</text>
    <text x="${pL}" y="${H - 5}" class="gresax">0 h（最大）</text>
    <text x="${W - pR}" y="${H - 5}" text-anchor="end" class="gresax">${totalH.toLocaleString('ja-JP')} h（${days}日）</text>
  </svg>`;
}

// 1年のリザルト本体 HTML（系統の中の1ページ・記録タブの写しの両方で使う）
export function yearResultBodyHtml(y, { prev = null, grid = null, unitBtnFn = unitButtons, allowMapJump = false } = {}) {
  const m = Gm.yearMetrics(y);
  const pm = prev ? Gm.yearMetrics(prev) : null;
  const era = y.era || y.era0 || 1;
  const modeKey = y.mode || (grid ? Gm.modeOf(grid) : 'history');
  const modeName = Gm.MODES[modeKey]?.name || '史実モード';
  const legacy = y.outKw == null && y.fH == null && y.genKwh == null;
  const midNotice = y.v45From != null
    ? `<p class="small gresnote">この年は ${y.v45From}日目から数えています</p>`
    : legacy
      ? '<p class="small gresnote">この年は記録のない項目があります。</p>'
      : '';

  // 2.2 停電の少なさ + 参考：日本の実際
  const saifiTxt = m.saifi != null ? `${fmtNum(m.saifi, 2)}<small>回</small>` : '—';
  const saidiTxt = m.saidiMin != null ? `${fmtNum(m.saidiMin, 1)}<small>分</small>` : '—';
  const eensTxt = m.eensPct != null ? `${fmtNum(m.eensPct, 2)}<small>%</small>` : '—';
  const ref = Gm.JP_RELIABILITY_REF;
  const refTable = `<div class="gresref">
    <p class="small"><b>参考：日本の実際（1 軒あたり）</b></p>
    <ul class="small muted" style="margin:.25rem 0;padding-left:1.1rem">
      ${era === 6 ? `<li>${esc(ref.era6.outageText)}（${esc(ref.era6.outageSource)}）</li>` : ''}
      <li>${esc(ref.modern.outageText)}（${esc(ref.modern.outageSource)}）</li>
    </ul>
    <p class="small muted">実際の値は家庭の 1 軒あたりで数え、1 年の長さもゲームは ${Gm.YEAR_DAYS} 日なので、そのままは比べられない。</p>
  </div>`;

  const secOutage = `<section class="card grescard">
    <h3>停電の少なさ</h3>
    <div class="greskpis">
      <div class="greskpi"><span class="k">停電の回数</span><b class="v">${saifiTxt}</b>${diffBadge(m.saifi, pm?.saifi, { invert: true, fmt: (v) => v.toFixed(2), unit: '回' })}</div>
      <div class="greskpi"><span class="k">停電の時間</span><b class="v">${saidiTxt}</b>${diffBadge(m.saidiMin, pm?.saidiMin, { invert: true, fmt: (v) => v.toFixed(1), unit: '分' })}</div>
      <div class="greskpi"><span class="k">届かなかった量</span><b class="v">${eensTxt}</b>${diffBadge(m.eensPct, pm?.eensPct, { invert: true, fmt: (v) => v.toFixed(2), unit: '%' })}</div>
    </div>
    <p class="small muted">契約 1 kW あたり 1 年の値。回数・時間は授業の SAIFI・SAIDI、届かなかった量は EENS を、軒の代わりに契約 kW で数えた値。事故波及防止リレーで切った分も入る。</p>
    ${unitBtnFn(['power-system-U12'])}
    ${refTable}
  </section>`;

  // 2.3 停電の起き方
  const secHow = `<section class="card grescard">
    <h3>停電の起き方</h3>
    <table class="grestbl">
      <thead><tr><th>種類</th><th class="num">回数</th><th class="num">時間</th></tr></thead>
      <tbody>
        <tr><td>全域停電</td><td class="num">${y.blackN != null ? `${fmtInt(y.blackN)} 回` : '—'}</td><td class="num">${fmtInt(y.blackH || 0)} h</td></tr>
        <tr><td>負荷遮断</td><td class="num">${y.shedN != null ? `${fmtInt(y.shedN)} 回` : '—'}</td><td class="num">${fmtInt(y.shedH || 0)} h</td></tr>
        <tr><td>事故波及防止リレー</td><td class="num">${y.spsN != null ? `${fmtInt(y.spsN)} 回` : '—'}</td><td class="num">${y.spsH != null ? `${fmtInt(y.spsH)} h` : '—'}</td></tr>
        <tr><td>事故の対処</td><td class="num" colspan="2">${y.incTotal ? `${fmtInt(y.incOk || 0)}／${fmtInt(y.incTotal)} 件正解` : '事故なし'}</td></tr>
      </tbody>
    </table>
  </section>`;

  // 2.4 届けた電気
  const yoyServed = prev && prev.served > 1e-6 ? ((y.served - prev.served) / prev.served) * 100 : null;
  const secEnergy = `<section class="card grescard">
    <h3>届けた電気</h3>
    <p class="gresbig"><b>${esc(kwh(y.served || 0))}</b>${yoyServed != null ? `<span class="gresd ${yoyServed >= 0 ? 'ok' : 'ng'}">前年比 ${yoyServed >= 0 ? '+' : '−'}${Math.abs(yoyServed).toFixed(1)}%</span>` : ''}</p>
    ${y.genKwh != null ? `<table class="grestbl">
      <tbody>
        <tr><td>発電した量</td><td class="num">${esc(kwh(y.genKwh))}</td></tr>
        <tr><td>送電と変電の損失</td><td class="num">${m.lossPct != null ? `${m.lossPct.toFixed(1)}%（${esc(kwh(y.lossKwh || 0))}）` : '—'}</td></tr>
        <tr><td>余って捨てた量</td><td class="num">${esc(kwh(y.wasteKwh || 0))}</td></tr>
        ${y.surplusKwh > 0 ? `<tr><td>余った電気を売った量</td><td class="num">${esc(kwh(y.surplusKwh))}（${yen(y.surplusYen || 0)}）</td></tr><tr><td>電解槽が作った水素</td><td class="num">${fmtInt(y.surplusH2 || 0)} Nm³（アンモニア 約 ${Gm.h2ToNh3(y.surplusH2 || 0).toFixed(1)} t 分）</td></tr>` : ''}
        <tr><td>1 kWh あたりの燃料費</td><td class="num">${m.fuelPerKwh != null ? `${m.fuelPerKwh.toFixed(2)} 円` : '—'}</td></tr>
      </tbody>
    </table>` : ''}
    ${genMixHtml(y.genMix)}
    ${y.vreAble > 0 ? `<p class="small muted">太陽光・風力を抑えた量：${(y.curtail || 0) > 1 ? `${(y.curtail / 1e6).toFixed(1)} GWh（出せた分の ${((y.curtail / y.vreAble) * 100).toFixed(1)}%）` : 'なし'}</p>` : ''}
    ${bessYearHtml(y.bess)}
  </section>`;

  // 2.5 1年の需要の形（負荷持続曲線）
  let peakSeason = '';
  if (Array.isArray(y.seasonMaxD) && y.seasonMaxD.some((v) => v > 0)) {
    let bi = 0;
    for (let i = 1; i < y.seasonMaxD.length; i++) if ((y.seasonMaxD[i] || 0) > (y.seasonMaxD[bi] || 0)) bi = i;
    peakSeason = `（${Gm.SEASONS[bi] || ''}）`;
  }
  const secCurve = `<section class="card grescard">
    <h3>1 年の需要の形（負荷持続曲線）</h3>
    ${loadDurationSvg(y) || '<p class="small muted">この年は負荷持続曲線を数えていない。</p>'}
    <table class="grestbl">
      <tbody>
        <tr><td>最大の需要</td><td class="num">${esc(kw(y.maxD || 0))}${peakSeason}</td></tr>
        <tr><td>最大のときの予備率</td><td class="num">${m.reserveAtMaxPct != null ? `${m.reserveAtMaxPct.toFixed(1)}%` : '—'}</td></tr>
        <tr><td>年負荷率</td><td class="num">${m.loadFactorPct != null ? `${m.loadFactorPct.toFixed(1)}%` : '—'}</td></tr>
      </tbody>
    </table>
    <p class="small muted">需要を大きい順に並べた曲線。授業の LOLP・EENS の計算と同じ形。年負荷率＝届けた量 ÷（最大の需要 × 1 年の時間）。</p>
    ${unitBtnFn(['power-system-U13', 'power-system-U14'])}
  </section>`;

  // 2.6 周波数の安定さ
  const barRow = (label, val, target = null) => {
    const w = val != null ? Math.max(0, Math.min(100, val)) : 0;
    const cls = target != null && val != null ? (val >= target ? 'ok' : 'ng') : '';
    return `<div class="gresfrow">
      <div class="spread small"><span>${label}</span><b class="num ${cls}">${val != null ? `${val.toFixed(2)}%` : '—'}</b></div>
      <div class="gresfbar"><i class="${cls}" style="width:${w.toFixed(2)}%"></i>${target != null ? `<b class="grestarget" style="left:${target}%" title="目標 ${target}%"></b>` : ''}</div>
    </div>`;
  };
  const secFreq = y.fH != null
    ? `<section class="card grescard">
      <h3>周波数の安定さ</h3>
      ${y.fH > 0 ? `
        ${barRow('±0.1 Hz の時間滞在率', m.f01Pct, 95)}
        ${barRow('±0.2 Hz の時間滞在率', m.f02Pct, null)}
        <p class="small muted">縦線は実際の目標 95%（中西エリア）。${esc(ref.modern.freqText)}（${esc(ref.modern.freqSource)}）。</p>
        <div class="gresfboxes">
          <div class="gresfbox"><span class="k">いちばん低い・高い周波数</span><b class="v">${y.fMin != null && y.fMax != null ? `${y.fMin.toFixed(2)} 〜 ${y.fMax.toFixed(2)} Hz` : '—'}</b></div>
          <div class="gresfbox"><span class="k">1 時間ごとの変化</span><b class="v">${m.fStepAvg != null ? `平均 ${m.fStepAvg.toFixed(3)} Hz ・ 最大 ${(y.fStepMax || 0).toFixed(2)} Hz` : '—'}</b></div>
        </div>
      ` : '<p class="small muted">この年は交流の網が動いた時間がありません。</p>'}
      ${era === 6 ? `<p class="small muted">参考：${esc(ref.era6.freqText)}（${esc(ref.era6.freqSource)}）。</p>` : ''}
      ${unitBtnFn(['power-system-U03', 'power-system-U04'])}
    </section>`
    : '';

  // 2.7 電圧（acRules なしでは出さない）
  const showVolt = y.acRules !== false && y.vOverH != null;
  const secVolt = showVolt
    ? `<section class="card grescard">
      <h3>電圧</h3>
      <table class="grestbl">
        <tbody>
          <tr><td>網全体の過電圧（1.20 pu 超）</td><td class="num${y.vOverH > 0 ? ' gneg' : ''}">${fmtInt(y.vOverH)} h</td></tr>
          <tr><td>電圧崩壊</td><td class="num${y.vColH > 0 ? ' gneg' : ''}">${fmtInt(y.vColH)} h</td></tr>
        </tbody>
      </table>
      ${unitBtnFn(['power-system-U09', 'power-system-U10', 'power-system-U11'])}
    </section>`
    : '';

  // 2.8 停電がいちばん多かった町
  const townDem = (tid) => (grid ? (grid.loads || []).filter((l) => l.town === tid).reduce((a, l) => a + (l.kw || 0), 0) : 0);
  const topTowns = Object.entries(y.townOut || {})
    .filter(([, v]) => v && (v.h > 0 || v.c > 0))
    .map(([id, v]) => ({
      id,
      name: v.name || (grid ? Gm.nodeOf(grid, id)?.name : null) || id,
      c: v.c || 0,
      h: v.h || 0,
      d: townDem(id),
    }))
    .sort((a, b) => b.h - a.h || b.c - a.c || b.d - a.d)
    .slice(0, 3);
  const secTowns = y.townOut != null
    ? `<section class="card grescard">
      <h3>停電がいちばん多かった町</h3>
      ${topTowns.length
        ? `<ol class="grestowns">${topTowns.map((t) => `<li class="spread"><span>${esc(t.name)}</span><b class="num">${t.c} 回 ・ ${t.h} h</b></li>`).join('')}</ol>
           ${allowMapJump ? `<button class="btn small gwide" data-resmap="${esc(topTowns[0].id)}">地図で見る（${esc(topTowns[0].name)}） ›</button>` : ''}`
        : '<p class="small muted">停電した町はなかった。</p>'}
    </section>`
    : '';

  // 2.9 1年の結果（まとめの値のうち上で出していないもの）
  const servedPct = y.served + y.unserved > 1e-6 ? (y.served / (y.served + y.unserved)) * 100 : 100;
  const fcN = (y.fcHelpCount || 0) + (y.hvdcHelpCount || 0);
  const fcE = (y.fcHelpKwh || 0) + (y.hvdcHelpKwh || 0);
  const showFc = fcN > 0 || fcE > 0.5 || (grid && ((grid.fcs || []).length > 0 || (grid.hvdcs || []).length > 0));
  const secResult = `<section class="card grescard">
    <h3>1 年の結果</h3>
    <table class="grestbl">
      <tbody>
        <tr><td>届いた割合</td><td class="num">${servedPct.toFixed(1)}%</td></tr>
        <tr><td>1 年の利益</td><td class="num${(y.profit || 0) < 0 ? ' gneg' : ''}">${(y.profit || 0) >= 0 ? '+' : '−'}${yen(Math.abs(y.profit || 0))}</td></tr>
        <tr><td>建てた設備</td><td class="num">${fmtInt(y.built || 0)} 件</td></tr>
        <tr><td>初めて電気が届いた町</td><td class="num">${fmtInt(y.litTotal ?? (y.litTowns?.length || 0))} か所</td></tr>
        ${showFc ? `<tr><td>FC・直流の応援</td><td class="num">${fmtInt(fcN)} 回${fcE > 0.5 ? `（${esc(kwh(fcE))}）` : ''}</td></tr>` : ''}
        ${y.machReplaced > 0 ? `<tr><td>電動機の入れ替え</td><td class="num">${fmtInt(y.machReplaced)} 件</td></tr>` : ''}
      </tbody>
    </table>
  </section>`;

  return `<div class="gresheadmeta">
      <h2>${(y.idx ?? 0) + 1}年目</h2>
      <p class="small muted">${esc(eraName(era))} ・ ${esc(modeName)} ・ 契約 ${esc(kw(y.startAcc || 0))}（期首）</p>
      ${midNotice}
    </div>
    ${secOutage}
    ${secHow}
    ${secEnergy}
    ${secCurve}
    ${secFreq}
    ${secVolt}
    ${secTowns}
    ${secResult}`;
}

// ---- 系統の中の「1年のリザルト」画面（地図を描き直さずに隠して表示） ----
export function openResultView(yearIdx = null) {
  const g = G();
  if (!g || DEV.on || !g.years?.length) return;
  if (U.townView) closeTownView();
  const target = yearIdx != null && g.years.some((y) => y.idx === yearIdx) ? yearIdx : g.years[g.years.length - 1].idx;
  U.resultView = { yearIdx: target };
  U.sel = null;
  U.panel = null;
  U.B = null;
  const dock = document.querySelector('[data-dock]');
  if (dock) (dock.innerHTML = dockHtml(g)), bindDock();
  syncSheet();
  drawMenu();
  showResultViewDom();
}

export function closeResultView({ toManage = false } = {}) {
  if (!U.resultView) return;
  U.resultView = null;
  const rv = document.querySelector('[data-resultview]');
  const mid = document.querySelector('[data-mid]');
  if (rv) (rv.hidden = true), (rv.innerHTML = '');
  if (mid) mid.hidden = false;
  drawMap();
  const dock = document.querySelector('[data-dock]');
  if (dock) (dock.innerHTML = dockHtml(G())), bindDock();
  drawMenu();
  if (toManage) setPanel('manage');
  else syncSheet();
}

export function showResultViewDom() {
  const rv = document.querySelector('[data-resultview]');
  const mid = document.querySelector('[data-mid]');
  const g = G();
  if (!rv || !U.resultView || !g) return;
  const ys = g.years || [];
  const pos = ys.findIndex((y) => y.idx === U.resultView.yearIdx);
  if (pos < 0) return closeResultView();
  const y = ys[pos];
  const prev = pos > 0 ? ys[pos - 1] : null;
  if (mid) mid.hidden = true;
  rv.hidden = false;
  const chips = ys.map((x) => `<button class="btn small${x.idx === y.idx ? ' primary on' : ''}" data-resyr="${x.idx}">${x.idx + 1}年目</button>`).join('');
  rv.innerHTML = `<div class="gresbar">
      <button class="btn small" data-resback>‹ 経営</button>
      <div class="greschips" role="tablist" aria-label="年の切り替え">${chips}</div>
    </div>
    <div class="gresbody">${yearResultBodyHtml(y, { prev, grid: g, unitBtnFn: unitButtons, allowMapJump: true })}</div>`;
  rv.scrollTop = 0;
  rv.querySelector('[data-resback]').onclick = () => closeResultView({ toManage: true });
  rv.querySelectorAll('[data-resyr]').forEach((b) =>
    b.addEventListener('click', (e) => {
      U.resultView.yearIdx = Number(e.currentTarget.dataset.resyr);
      showResultViewDom();
    }),
  );
  rv.querySelectorAll('[data-unitgo]').forEach((b) => b.addEventListener('click', (e) => goUnit(e.currentTarget.dataset.unitgo)));
  rv.querySelectorAll('[data-resmap]').forEach((b) =>
    b.addEventListener('click', (e) => {
      const tid = e.currentTarget.dataset.resmap;
      closeResultView({ toManage: false });
      focusOn('node', tid, false);
    }),
  );
}

// ---- 記録の「系統」タブ（通算のページ）と写しからのリザルト表示 ----
function recordUnitButtons(units) {
  if (!A?.S?.data) return '';
  const has = new Set(A.S.data.questions.filter((q) => q.status === '出題中').map((q) => q.unitId));
  const list = [...new Set(units)].filter((u) => has.has(u));
  if (!list.length) return '';
  return `<p class="gunits">${list.map((u) => `<button class="btn small" data-unitgo="${esc(u)}">${esc(A.subjectOf(A.unitSubjectId(u))?.name || '')}「${esc(A.shortName(A.unitName(u)))}」を解く</button>`).join('')}</p>`;
}

export function openSnapshotResult(snap, onBack) {
  if (!snap) return;
  A.show(
    `<header class="top"><button class="back" data-snapback>‹ 系統の記録</button><h1>1 年のリザルト</h1></header>
    <div class="gresbody gressnap">${yearResultBodyHtml(snap, { prev: null, grid: null, unitBtnFn: recordUnitButtons, allowMapJump: false })}</div>`,
    () => {
      A.on('[data-snapback]', 'click', () => onBack?.());
      A.on('[data-unitgo]', 'click', (e) => {
        const u = e.currentTarget.dataset.unitgo;
        A.startUnit(A.unitSubjectId(u), u);
      });
    },
  );
}

export function gridRecordTab(onReload) {
  const S = A.S;
  const r = rec();
  const life = Rc.normalizeLife(r.life);
  const grids = [];
  if (S.grid) grids.push(S.grid);
  if (S.gridOther) grids.push(S.gridOther);
  const byMode = new Map(grids.map((g) => [Gm.modeOf(g), g]));
  const modeRows = ['history', 'free']
    .filter((k) => byMode.has(k))
    .map((k) => {
      const g = byMode.get(k);
      return `<p class="spread"><b>${esc(Gm.MODES[k].name)}</b><span class="small">${Gm.yearOf(g.t) + 1}年目 ・ ${esc(eraName(g.era || 1))}</span></p>`;
    })
    .join('');

  const bestDef = [
    ['outage', '停電がいちばん少ない年', (b) => `${b.saidiMin.toFixed(1)} 分（${b.saifi.toFixed(2)} 回）`],
    ['freq', '周波数がいちばん安定した年', (b) => `±0.1 Hz ${b.f01Pct.toFixed(2)}%`],
    ['profit', '1 年の利益がいちばん大きい年', (b) => `${b.profit >= 0 ? '+' : '−'}${yen(Math.abs(b.profit))}`],
  ];
  const bestRows = bestDef
    .map(([k, title, fmtVal]) => {
      const b = life.best[k];
      if (!b) return `<div class="gresbest empty"><span class="small muted">${title}</span><span class="small muted">まだ記録なし</span></div>`;
      const meta = `${Gm.MODES[b.mode]?.name || '史実モード'} ・ ${b.yearNo}年目 ・ ${eraName(b.era || 1)}`;
      return `<div class="gresbest">
        <div class="spread"><b>${title}</b><b class="num">${esc(fmtVal(b))}</b></div>
        <p class="small muted">${esc(meta)}</p>
        ${b.y ? `<button class="btn small" data-openbest="${k}">その年のリザルトを開く ›</button>` : ''}
      </div>`;
    })
    .join('');

  const alb = Rc.albumCount(r);
  const ref = Gm.JP_RELIABILITY_REF;
  const eraRefTxt = (e) => {
    if (e === 6) return ref.era6.outageShort;
    if (e > 6) return ref.modern.outageShort;
    return '統計なし';
  };
  const eraEntries = Object.entries(life.eraBest || {})
    .map(([k, v]) => [Number(k), v])
    .filter(([e, v]) => e >= 1 && e <= Gm.MAX_ERA && v && Number.isFinite(v.saifi))
    .sort((a, b) => a[0] - b[0]);

  return {
    html: `<section class="card grescard">
        <h3>これまでの系統</h3>
        ${modeRows || '<p class="small muted">まだ系統を始めていません。</p>'}
        <button class="btn primary gwide" data-opengrid>系統を開く</button>
      </section>
      <section class="card grescard">
        <h3>いちばん良かった年</h3>
        ${bestRows}
      </section>
      <section class="card grescard">
        <h3>通算</h3>
        <table class="grestbl">
          <tbody>
            <tr><td>遊んだ年数</td><td class="num">${fmtInt(life.years)} 年</td></tr>
            <tr><td>届けた電力量</td><td class="num">${esc(kwh(life.served || 0))}</td></tr>
            <tr><td>全域停電</td><td class="num">${fmtInt(life.blackN || 0)} 回</td></tr>
            <tr><td>負荷遮断</td><td class="num">${fmtInt(life.shedN || 0)} 回</td></tr>
            <tr><td>事故の対処</td><td class="num">${life.incTotal ? `${fmtInt(life.incOk || 0)}／${fmtInt(life.incTotal)} 件正解` : '0 件'}</td></tr>
            <tr><td>初めて電気が届いた町</td><td class="num">${fmtInt(life.litTowns || 0)} か所</td></tr>
            <tr><td>絵のアルバム</td><td class="num">${alb}／${Rc.ALBUM.length}</td></tr>
          </tbody>
        </table>
      </section>
      <section class="card grescard">
        <h3>時代ごとの停電の少なさ</h3>
        ${eraEntries.length
          ? `<table class="grestbl">
              <thead><tr><th>時代</th><th class="num">自分の最高</th><th class="num">日本の実際（参考）</th></tr></thead>
              <tbody>
                ${eraEntries.map(([e, v]) => `<tr><td>${esc(eraName(e))}</td><td class="num">${v.saifi.toFixed(2)}回・${v.saidiMin.toFixed(1)}分</td><td class="num small">${esc(eraRefTxt(e))}</td></tr>`).join('')}
              </tbody>
            </table>`
          : '<p class="small muted">1 年まるごと数えた年が終わると、時代ごとに並びます。</p>'}
      </section>
      <p class="note center">通算は 1.45.0 から数えています。</p>`,
    bind: () => {
      A.on('[data-opengrid]', 'click', () => screen('map', true));
      A.on('[data-openbest]', 'click', (e) => {
        const b = life.best[e.currentTarget.dataset.openbest];
        if (b?.y) openSnapshotResult(b.y, onReload);
      });
    },
  };
}
