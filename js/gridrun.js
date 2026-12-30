// 動く系統の画面（1.24.0）：運転のパネル（札・畳める見出し・出力と燃料費の棒・状態の札・保安通信の札・選んだ後の結果）
// 計算は grid.js（Gm.*）。見本：試作/運転パネル_試作_v3.html

import * as Gm from './grid.js';
import * as Mn from './gridmenu.js';
import * as Eu from './grideconui.js';
import { A, detailOpen, drawPanel, kw, learningNow, pct, pic, save, yen, yenShort } from './gridui.js';
import { act, bindChips, chipsHtml, focusOn } from './gridfx.js';
import { goUnit, haulShort, openSel, plantState, plantWhy, unitButtons } from './gridsel.js';
import { bindHzNet, hzNetBtn, removeDialog } from './griddetail.js';
import { kwh, tariffLineHtml } from './gridpanels.js';
import { unitsToggle } from './gridsupply.js';
import { info } from './help.js';
import { bessRunHtml } from './gridbessui.js';
import { inertiaRunHtml } from './gridinertiaui.js';
import { vreRunHtml } from './gridvreui.js';

let fuelKind = 'coal';

const chip = (k, v, cls = '') => `<span class="gschip${cls ? ` ${cls}` : ''}">${k} <b>${v}</b></span>`;
const sec = (key, label, v, body, vcls = '') =>
  `<details class="gdsec" data-dsec="${key}"${detailOpen.has(key) ? ' open' : ''}><summary>${label}<span class="v${vcls ? ` ${vcls}` : ''}">${v}</span></summary><div class="in">${body}</div></details>`;
const expl = (key, html) =>
  `<details class="gsub" data-dsec="${key}"${detailOpen.has(key) ? ' open' : ''}><summary>説明</summary><div class="small muted">${html}</div></details>`;

function yenShortRun(v) {
  const av = Math.abs(v || 0);
  if (av >= 1e6) return `${Math.round(av / 1e4).toLocaleString('ja-JP')}万円`;
  if (av >= 1e4) return `${(av / 1e4).toFixed(1).replace(/\.0$/, '')}万円`;
  return `${Math.round(av).toLocaleString('ja-JP')} 円`;
}

function runChgDoneHtml(res) {
  if (!res) return '';
  const cls = res.ok ? 'ok' : 'ng';
  return `<div class="grun-res ${cls}"><p class="grun-verdict ${cls}">${A.esc(res.headline)}</p><p class="small">${A.esc(res.reason)}</p></div>`;
}

function runChgBox(g, kind, pendingLabel) {
  const chg = g.runChg?.[kind];
  if (!chg) return '';
  if (chg.status === 'pending') {
    const leftH = Math.max(1, (chg.targetH || 24) - (chg.hours || 0));
    const leftTxt = leftH >= 24 ? `${Math.ceil(leftH / 24)}日後` : `${leftH}時間後`;
    return `${chg.lastDone ? runChgDoneHtml(chg.lastDone) : ''}<p class="grun-pend"><span>${pendingLabel}。結果は <b>${leftTxt}</b> にここに出ます</span></p>`;
  }
  if (chg.status === 'done') return runChgDoneHtml(chg);
  return '';
}

function commBadgeInfo(g, p, reach, stage) {
  if (!(stage > 0)) return null;
  const via = Gm.linkVia(g, p.site, reach);
  if (via === 'マイクロ波' || via === '指令所の町') return { label: via, cls: 'ok', linked: true };
  if (via === '電力線搬送') return { label: '搬送', cls: 'warn', linked: true };
  return { label: '未接続', cls: 'ng', linked: false };
}

function plantReasonLine(g, p, sb, comm) {
  if (comm && !comm.linked && Gm.isEdThermal(p) && Gm.edEnabled(g)) {
    return { text: '指令所とつながっていないので、優先順位のまま動いている', warn: true };
  }
  if (sb.cls === 'full' || sb.cls === 'run') return null;
  const w = g.last?.pw?.[p.id];
  const why = (w && Gm.plantWhyText(g, p, w)) || plantWhy(g, p) || plantState(g, p);
  if (!why) return null;
  const warn = w?.k === 'noDemand' || w?.k === 'down' || w?.k === 'black';
  return { text: why, warn };
}

function reserveBarRow(label, segs, valHtml) {
  return `<div class="ggrow"><span>${label}</span><div class="ggtrack">${segs}</div></div><p class="ggval">${valHtml}</p>`;
}

function fuelChartSvg(spotHist, contractVal) {
  const vals = spotHist.length ? spotHist : [contractVal];
  const lo = Math.min(...vals, contractVal) * 0.9;
  const hi = Math.max(...vals, contractVal) * 1.05;
  const span = Math.max(0.05, hi - lo);
  const W = 300, H = 90;
  const X = (i) => (vals.length <= 1 ? W / 2 : 26 + (i / (vals.length - 1)) * (W - 32));
  const Y = (v) => 8 + (1 - (v - lo) / span) * (H - 22);
  const path = vals.length > 1
    ? `<path d="${vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('')}" fill="none" stroke="var(--gwarn)" stroke-width="1.8"/>`
    : `<circle cx="${X(0).toFixed(1)}" cy="${Y(vals[0]).toFixed(1)}" r="3" fill="var(--gwarn)"/>`;
  return `<svg class="gchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="直近30日の燃料の値段">
    <line x1="26" x2="${W - 6}" y1="${Y(contractVal).toFixed(1)}" y2="${Y(contractVal).toFixed(1)}" stroke="var(--primary)" stroke-width="2"/>
    ${path}
    <text x="2" y="${(Y(hi) + 8).toFixed(1)}" font-size="8" fill="var(--muted)">${hi.toFixed(2)}</text>
    <text x="2" y="${Y(lo).toFixed(1)}" font-size="8" fill="var(--muted)">${lo.toFixed(2)}</text>
    <text x="26" y="${H - 2}" font-size="8" fill="var(--muted)">${vals.length > 1 ? `${vals.length}日前` : '今日'}</text>
    <text x="${W - 30}" y="${H - 2}" font-size="8" fill="var(--muted)">${vals.length > 1 ? '今日' : ''}</text>
  </svg>`;
}

// 1.81.0 使用制限の見込み（選ぶ前に、減る量を数字で出す）
const signed = (v, f) => (Math.abs(v) < 0.5 ? '±0' : `${v > 0 ? '＋' : '−'}${f(Math.abs(v))}`);
function restrictEstLine(E, r) {
  const o = E.opts[r], b = E.base;
  const dp = b.peak > 0 ? Math.round((o.peak / b.peak - 1) * 100) : 0;
  return `<small class="grest">山 <b>${kw(o.peak)}</b>（${dp === 0 ? '±0' : `${dp > 0 ? '＋' : '−'}${Math.abs(dp)}`}%・${o.hour}時）<br>1日で 使用量 ${signed(o.kwh, kwh)} ・ 売電 ${signed(o.yen, yenShort)}</small>`;
}
function restrictHtml(g) {
  if (g.era < Gm.RESTRICT_ERA) {
    return '<p class="small">供給が足りないとき、工場・町の動力・電鉄に制限をかける（戦後復興から使える）。</p>';
  }
  const r = g.restrict && Gm.RESTRICT[g.restrict] ? g.restrict : '';
  const dr = Gm.evOn(g, 'drought');
  const E = Gm.restrictEstimate(g);
  const est = E.base.lim > 0 || Object.values(E.opts).some((o) => Math.abs(o.kwh) > 1e-6);
  const opt = (v, name, text) => `<label class="row"><input type="radio" name="restrict" value="${v}" ${r === v ? 'checked' : ''}><span>${name}<small>${text}</small>${v && est ? restrictEstLine(E, v) : ''}</span></label>`;
  return `${dr ? `<p class="small gconv"><b>渇水の最中（あと${Mn.hoursText(dr.until - g.t)}）。${A.esc(Gm.RESTRICT_HINT)}</b></p>${unitButtons(Gm.RESTRICT_UNITS)}` : ''}
    ${E.base.peak > 0 ? `<p class="small">制限なしの、これから 1 日の需要：山 <b>${kw(E.base.peak)}</b>（${E.base.hour}時）・使用量 ${kwh(E.base.kwh)}。${est ? `山のうち、制限がかかる需要は ${kw(E.base.lim)}` : '工場・町の動力・電鉄の需要がないので、制限をかけても変わらない'}</p>` : ''}
    ${opt('', 'なし', '制限をかけない')}
    ${Object.entries(Gm.RESTRICT).map(([k, R]) => opt(k, R.short, R.text)).join('')}
    ${g.yr.cut || g.yr.moved ? `<p class="small">今年、使用制限で減らした量 ${kwh(Math.max(0, g.yr.cut || 0))}${g.yr.moved ? ` ・ 夜へ移した量 ${kwh(g.yr.moved)}` : ''}</p>` : ''}
    ${expl('run-exp-restrict', '供給が足りないとき、工場・町の動力・電鉄の需要に制限をかけます（電灯・住宅は変えません）。電鉄は朝夕の山を外せないため、A の時間指定は効きが小さい。制限で減らした・移した需要は停電に数えません（町の信用・申し込みは下がらない）。それでも足りなければ、今までどおり負荷遮断になります。<br>各行の「山・使用量・売電」は、これから 24 時間の見込みです。制限なしのときとくらべた値で、電気が足りている場合の計算です。')}
    ${unitsToggle('run-q-restrict', Gm.RESTRICT_UNITS)}`;
}

export function runPanel(g, lc) {
  if (!detailOpen.has('run-init')) {
    detailOpen.add('run-init');
    detailOpen.add('run-plants');
    detailOpen.add('run-reserve');
  }

  const T = lc.tables || Gm.gridTables(null);
  const resv = Gm.reserveSummary(g, lc);
  const order = g.priority.map((id) => g.plants.find((p) => p.id === id)).filter(Boolean);
  const stage = Gm.ctrlStage(g);
  const reach = g.last?.ctrlReach ?? Gm.ctrlReach(g);
  const econ = Gm.edEnabled(g);
  const ecRun = Gm.econSummary(g, '7d');

  // 料金（直近7日の売電 1 kWh あたり、なければ契約中・開放済み需要の平均料金）
  const war = Gm.evOn(g, 'priceWar', g.t) ? 0.8 : 1;
  const activeLoads = Object.entries(Gm.LOADS).filter(([k, D]) => D.era <= g.era || g.loads.some((l) => l.type === k));
  const avgTariff = ecRun.served > 1e-6
    ? ecRun.revPerKwh
    : activeLoads.length
      ? activeLoads.reduce((a, [, D]) => a + D.rate * war, 0) / activeLoads.length
      : 20 * war;

  const thermalPlants = order.filter((p) => Gm.PLANTS[p.type].coal);
  const fCosts = thermalPlants.map((p) => Gm.ratedUnitCost(g, lc, p, g.t));
  const fMin = fCosts.length ? Math.min(...fCosts) : 0;
  const fMax = fCosts.length ? Math.max(...fCosts) : 0;

  // 気になる発電所（需要がない・故障・復旧待ち／指令所ありで未接続の交流火力）
  const stoppedWarn = [];
  const unlinkedWarn = [];
  for (const p of order) {
    const w = g.last?.pw?.[p.id];
    const name = Gm.nodeOf(g, p.site)?.name || p.site;
    if (w?.k === 'noDemand' || w?.k === 'down' || w?.k === 'black') stoppedWarn.push(name);
    else if (stage > 0 && Gm.plantReady(p, g.t) && Gm.isEdThermal(p) && !Gm.linkVia(g, p.site, reach)) unlinkedWarn.push(name);
  }
  const concernNames = [...new Set([...stoppedWarn, ...unlinkedWarn])];

  // 札
  const runningCount = order.filter((p) => p.on && (g.last?.plants?.[p.id] || 0) > 1e-6).length;
  const fuelRangeTxt = !thermalPlants.length ? '—' : Math.abs(fMax - fMin) < 0.05 ? fMin.toFixed(1) : `${fMin.toFixed(1)}〜${fMax.toFixed(1)}`;
  const resvStateTxt = resv.short > 0.5 ? `（ピークで <b>${kw(resv.short)}</b> 不足）` : !resv.n1Ok ? '（1台止まると不足）' : '（足りる）';
  const chips = [
    chip('発電所', `${runningCount}／${order.length} 運転`),
    `<span class="gschip ${!thermalPlants.length ? '' : fMax > avgTariff + 0.05 ? 'ng' : 'ok'}">燃料費 <b>${fuelRangeTxt}</b> ／ 料金 <b>${avgTariff.toFixed(1)}</b> 円/kWh</span>`,
    `<span class="gschip ${resv.short > 0.5 || !resv.n1Ok ? 'ng' : 'ok'}">予備力 目標 <b>${Math.round(g.reserve * 100)}%</b>${resvStateTxt}</span>`,
  ];
  if (ecRun.waste > 0.5) chips.push(chip('最低出力で捨てた分', `${kwh(ecRun.waste)}/日`, 'warn'));
  if (concernNames.length) chips.push(chip('気になる発電所', A.esc(concernNames.join('・')), 'ng'));

  // 1. 発電所と給電の順
  const scaleMax = Math.max(avgTariff * 1.4, fMax * 1.2, 1);
  const netNameByPlant = new Map();
  if (resv.nets.length > 1) {
    for (const ns of resv.nets) {
      for (const p of ns.net.plants) netNameByPlant.set(p.id, ns.name);
    }
  }
  const netEd = (g.last?.nets || []).filter((n) => n.ed && n.lambda != null).sort((a, b) => (b.load || 0) - (a.load || 0))[0];
  const lamNow = netEd?.lambda ?? null;

  const plantRows = order.map((p, i) => {
    const D = Gm.PLANTS[p.type];
    const sb = Gm.plantStatus(g, lc, p);
    const out = g.last?.plants?.[p.id] || 0;
    const outPct = p.kw > 0 ? Math.min(100, (out / p.kw) * 100) : 0;
    const minPct = (Gm.plantMin(p) || 0) * 100;
    const fCost = D.coal ? Gm.ratedUnitCost(g, lc, p, g.t) : 0;
    const fuelPct = (fCost / scaleMax) * 100;
    const tarPct = (avgTariff / scaleMax) * 100;
    const comm = commBadgeInfo(g, p, reach, stage);
    const edTag = econ && Gm.isEdThermal(p) && comm?.linked ? '<span class="gschip ok">λ で配分</span>' : '';
    const netName = netNameByPlant.get(p.id);
    const reason = plantReasonLine(g, p, sb, comm);
    const siteName = Gm.nodeOf(g, p.site)?.name || p.site;
    const fk = Gm.plantFuel(p);
    const haul = Gm.isJapan(g) && Gm.FUELS[fk]?.haul ? `・運び代 ${haulShort(g, p.site)}` : '';
    const scStr = D.ac && D.coal && D.start > 0 ? ((si) => `・起動費 ${si.dss ? `${yen(si.cost[0])}〜${yen(si.cost[1])}` : yen(si.now)}`)(Gm.startInfo(g, lc, p)) : '';
    const gov = Gm.plantGov(p);
    const govText = `調速機 ${Gm.GOV_MODES[gov.mode]}${gov.mode === 'free' ? ` ${Math.round(gov.droop * 100)}%` : ''}`;
    const govStr = gov.dc ? '' : p.type !== 'nuclear' && lc.gate.freq ? `・<button type="button" class="link grun-gov" data-rungov="${p.id}">${A.esc(govText)}</button>` : `・${A.esc(govText)}`;
    const warnRow = reason?.warn;
    return `<div class="rplant${warnRow ? ' warnrow' : ''}">
      <div class="rpord"><button class="btn small" data-up="${p.id}" ${i === 0 || !lc.gate.econ ? 'disabled' : ''} aria-label="上へ">▲</button><b>${i + 1}</b><button class="btn small" data-down="${p.id}" ${i === order.length - 1 || !lc.gate.econ ? 'disabled' : ''} aria-label="下へ">▼</button></div>
      <div class="rpmain">
        <p class="spread"><b>${A.esc(siteName)} ${A.esc(D.short)} ${kw(p.kw)}${p.proto ? '（試作）' : ''}${Gm.plantModTag(p) ? `<small class="gmodtag">${A.esc(Gm.plantModTag(p))}</small>` : ''}</b><span class="st st-${sb.cls}">${sb.label}</span></p>
        ${netName ? `<small class="netname">${A.esc(netName)}</small>` : ''}
        ${comm || edTag ? `<p class="rtags">${comm ? `<span class="gschip ${comm.cls}">${comm.label}</span>` : ''}${edTag}</p>` : ''}
        <div class="mrow"><span>出力</span><div class="eqbar"><i class="${sb.cls === 'full' ? 'full' : ''}" style="width:${outPct.toFixed(1)}%"></i>${minPct > 0 ? `<em style="left:${minPct.toFixed(1)}%"></em>` : ''}</div><span>${kw(out)}</span></div>
        <div class="mrow"><span>燃料費</span><div class="fbar"><i class="${!D.coal ? 'zero' : fCost <= avgTariff ? 'ok' : 'ng'}" style="width:${(!D.coal ? 2 : Math.max(1.5, fuelPct)).toFixed(1)}%"></i><em style="left:${Math.min(100, tarPct).toFixed(1)}%"></em></div><span>${!D.coal ? '0（水）' : `${fCost.toFixed(1)} 円`}</span></div>
        ${reason ? `<p class="why${reason.warn ? ' gneg' : ''}">${A.esc(reason.text)}</p>` : ''}
        <details class="gsub" data-dsec="run-p-${p.id}"${detailOpen.has(`run-p-${p.id}`) ? ' open' : ''}>
          <summary>操作・詳細</summary>
          <p class="small muted">${A.esc(plantState(g, p))}${haul}${scStr}${govStr}</p>
          <div class="gseg"><button class="btn small" data-idle="${p.id}">${p.idle ? '休止をやめる' : '休止する'}</button><button class="btn small" data-rm="plant:${p.id}">撤去</button></div>
        </details>
      </div>
    </div>`;
  }).join('');

  const wasteByNet = new Map();
  for (const p of g.plants) {
    const w = ecRun.plants?.[p.id]?.waste || 0;
    if (w <= 0.5) continue;
    const netName = !Gm.PLANTS[p.type].ac ? '直流の網' : p.hz ? `${p.hz} Hz の網` : '交流の網';
    wasteByNet.set(netName, (wasteByNet.get(netName) || 0) + w);
  }
  const wasteLine = wasteByNet.size
    ? `<p class="small gneg">最低出力で捨てた分（直近7日の1日あたり）：${[...wasteByNet].map(([nm, v]) => `${nm} ${kwh(v)}/日`).join(' ・ ')}</p>`
    : '';
  const legend = `<div class="ggkey"><span><i style="background:var(--ok)"></i>燃料費≦料金</span><span><i style="background:var(--ng)"></i>燃料費＞料金</span><span><i style="border-left:2px solid var(--text);height:12px;width:0"></i>料金 ${avgTariff.toFixed(1)} 円${info('tariff')}</span>${econ && lamNow != null ? `<span>λ（いま）${lamNow.toFixed(1)} 円</span>` : ''}</div>`;
  const orderGateNote = !lc.gate.econ ? `<p class="small">並べ替えは、電力系統工学「等増分燃料費」を1問正解すると使えます</p>${unitButtons(T.gate.econ)}` : '';
  const commExplain = stage > 0 ? '<br><b>マイクロ波</b>：段5 の総合自動給電まで入る<br><b>搬送</b>：AFC・経済負荷配分・起動停止計画まで（段5 の自動には入らない）<br><b>未接続</b>：指令所の指令が届かない。優先順位のまま動く' : '';
  const prioNote = econ
    ? 'いまは経済負荷配分。指令所とつながった発電所は λ（増分燃料費）で出力が決まり、並び順は未接続の発電所と、指令所が止まったときに使います。'
    : '番号の小さい順に使います。直流の火力は、つないだ町の需要だけを先にまかないます。';
  const plantUnits = ['power-system-U05', 'power-system-U06', ...(Gm.ED_UNITS || []), ...(Gm.HYDRO_TH_UNITS || []), ...(stage > 0 ? (T.gate.comm || Gm.GATES.comm || []) : [])];
  const plantsSum = stoppedWarn.length ? `${stoppedWarn[0]}が動いていない` : unlinkedWarn.length ? `${unlinkedWarn[0]}が未接続` : `${order.length}台`;
  const plantsBody = `${runChgBox(g, 'order', '並び順を変えた')}${orderGateNote}${legend}${wasteLine}${vreRunHtml(g)}${bessRunHtml(g)}${plantRows || '<p class="note">発電所がありません</p>'}${expl('run-exp-plants', `${prioNote}<br>出力の棒の縦線は最低出力。${tariffLineHtml(g)}${commExplain}`)}${unitsToggle('run-q-plants', plantUnits)}`;

  // 2. 予備力の目標
  const maxV = Math.max(resv.need, resv.cap, resv.peak, 1e-6) * 1.08;
  const wp = (v) => `${Math.max(0, Math.min(100, (v / maxV) * 100)).toFixed(1)}%`;
  const gg = `<div class="gg">
    ${reserveBarRow('いる量', `<i class="c-need" style="left:0;width:${wp(resv.peak)}"></i><i class="c-res" style="left:${wp(resv.peak)};width:${wp(resv.peak * g.reserve)}"></i>`, `ピーク ${kw(resv.peak)} ＋ ${Math.round(g.reserve * 100)}% ＝ <b>${kw(resv.need)}</b>`)}
    ${reserveBarRow('出せる量', `<i class="c-cap" style="left:0;width:${wp(Math.max(0, resv.cap - resv.biggest))}"></i><i class="c-big" style="left:${wp(Math.max(0, resv.cap - resv.biggest))};width:${wp(resv.biggest)}"></i>`, `<b>${kw(resv.cap)}</b>（縞＝最大の1台 ${kw(resv.biggest)}）`)}
    ${reserveBarRow('1台止まると', `<i class="c-n1 ${resv.n1Ok ? '' : 'ng'}" style="left:0;width:${wp(resv.n1Cap)}"></i><i class="pk" style="left:${wp(resv.peak)}"></i>`, `${kw(resv.n1Cap)}（点線＝ピーク）`)}
  </div>`;
  let rv = resv.short > 0.5
    ? `<p class="grun-verdict ng">${kw(resv.need)} − ${kw(resv.cap)} ＝ ${kw(resv.short)} 不足${resv.peak > resv.cap + 0.5 ? `（0% でもピークに ${kw(resv.peak - resv.cap)} 届かない）` : ''}</p>`
    : `<p class="grun-verdict ok">✓ ${kw(resv.cap)} ≧ ${kw(resv.need)}（余り ${kw(-resv.short)}）</p>`;
  rv += !resv.n1Ok
    ? `<p class="grun-verdict ng">1台止まると ${kw(resv.n1Cap)} ＜ ピーク ${kw(resv.peak)}（N−1 ✕）</p>`
    : `<p class="grun-verdict ok">✓ 1台止まっても ${kw(resv.n1Cap)} ≧ ピーク（N−1）</p>`;
  if (resv.otherPlants.length) {
    rv += `<p class="small gneg">${resv.otherPlants.map((p) => `${A.esc(Gm.nodeOf(g, p.site)?.name || p.site)} ${kw(p.kw)}`).join('・')}は別の網なので数えていない</p>`;
  }
  const slider = `<label class="rslider"><span>目標</span><input type="range" min="0" max="30" step="1" value="${Math.round(g.reserve * 100)}" data-reserve><b data-rv>${pct(g.reserve)}</b></label>`;
  const resvSum = resv.short > 0.5 ? `${pct(g.reserve)}・${kw(resv.short)} 不足` : !resv.n1Ok ? `${pct(g.reserve)}・N−1 不足` : `${pct(g.reserve)}・足りる`;
  const resvUnits = [...(T.gate.rel || Gm.GATES.rel), ...(T.perf.rel || Gm.PERF.rel)];
  // 1.28.0 需給調整契約の 1 行（高度成長から・契約した町があるとき）
  const drTowns = Gm.drOpen(g) ? Gm.drContractTowns(g) : [];
  const drLine = drTowns.length
    ? `<p class="small">需給調整契約：${drTowns.length} 町・調整できる ${kw(drTowns.reduce((a, n) => a + Gm.drAbleKw(g, n, g.t), 0))}（予備力が足りない時間に工場の需要を下げる。負荷遮断より先）</p>`
    : '';
  const resvBody = `${resv.mainNet ? `<p class="small muted">対象：${A.esc(resv.mainNet.name)}（ピークは直近72時間）</p>` : ''}${drLine}${slider}${runChgBox(g, 'reserve', '予備力の目標を変えた')}${rv}${gg}${inertiaRunHtml(g)}${expl('run-exp-reserve', '予備力＝ピークより多めに動かしておく分。目標を上げると余裕が増える一方、火力を最低出力で余分に動かす分が増えることがあります。N−1＝いちばん大きい1台が止まってもピークに届くこと。')}${unitsToggle('run-q-reserve', resvUnits)}`;

  // 3. 点検の方針
  const mm = Gm.maintMaterialSummary(g, lc);
  const maintBtns = `<div class="gseg">${[['normal', 'ふつうに点検'], ['defer', '点検を延ばす']].map(([k, lb]) => `<button class="btn small ${(g.maint === 'defer' ? 'defer' : 'normal') === k ? 'on' : ''}" data-maint="${k}">${lb}</button>`).join('')}</div>`;
  const maintMat = `<div class="grun-mat"><span></span><b>ふつう</b><b>延ばす</b>
    <span class="hd">保守費</span><span>${yenShortRun(mm.normal)}/日</span><span>${yenShortRun(mm.defer)}/日</span>
    <span class="hd">故障の目安</span><span>年 ${mm.failYearNormal.toFixed(1)} 回</span><span>年 ${mm.failYearDefer.toFixed(1)} 回</span>
    <span class="hd">1回の損の目安</span><span style="grid-column: span 2">${yenShortRun(mm.perFail)}（修理と停電）</span></div>`;
  const maintBody = `${maintBtns}${maintMat}${runChgBox(g, 'maint', '点検の方針を変えた')}${expl('run-exp-maint', `保守費は設備の値打ちの ${(Gm.MAINT_RATE * 100).toFixed(2)}%/日（延ばすと半分）。故障率は延ばすと 2.5 倍になり、故障すると修理費のほかに停電で売れない電気と町の信用の低下が出ます。`)}${unitsToggle('run-q-maint', ['denken3-denryoku-U03'])}`;

  // 4. 燃料の買い方
  const usedFuels = [...new Set(g.plants.filter((p) => Gm.PLANTS[p.type].coal).map((p) => Gm.plantFuel(p)).filter((k) => k !== 'wood'))]; // 1.85.0 木は、買い方で値段が変わらない
  const fuelChoices = usedFuels.length ? usedFuels : ['coal'];
  if (!fuelChoices.includes(fuelKind)) fuelKind = fuelChoices[0];
  const fObj = Gm.fuelObj(g, fuelKind);
  const cPrice = Gm.contractPrice(g, g.t, fuelKind);
  const spotHist = Array.isArray(fObj.hist) && fObj.hist.length ? fObj.hist : [fObj.spot];
  const avgSpot = spotHist.reduce((a, b) => a + b, 0) / spotHist.length;
  const maxSpot = Math.max(...spotHist);
  const fuelBtns = `<div class="gseg">${[['contract', '長期契約'], ['spot', 'スポット']].map(([k, lb]) => `<button class="btn small ${(g.fuelPlan === 'spot' ? 'spot' : 'contract') === k ? 'on' : ''}" data-fuel="${k}">${lb}</button>`).join('')}</div>`;
  const fuelTabs = fuelChoices.length > 1
    ? `<div class="gseg">${fuelChoices.map((fk) => `<button class="btn small ${fuelKind === fk ? 'on' : ''}" data-fuelkind="${fk}">${Gm.FUELS[fk]?.name || fk}</button>`).join('')}</div>`
    : '';
  const fuelMat = `<p class="small">${spotHist.length}日平均 スポット ${avgSpot.toFixed(2)} ・ 長期契約 ${cPrice.toFixed(2)} ・ スポットの最高 ${maxSpot.toFixed(2)}（円/kWh・熱）</p>`;
  const fuelLegend = `<div class="ggkey"><span><i style="background:var(--primary)"></i>長期契約</span><span><i style="background:var(--gwarn)"></i>スポット</span><span>円/kWh（熱）</span></div>${spotHist.length <= 1 ? '<p class="small muted">1日進むごとにスポットの履歴が 30 日分たまります。</p>' : ''}`;
  const oilShockOn = Gm.evOn(g, 'oilShock');
  const fuelExplain = `長期契約は1年固定、スポットは毎日 ±30% で変わり平均は契約の 0.85 倍。${oilShockOn ? '石油危機の間は長期契約にも値上がりの半分がかかります。' : ''}燃料費（円/kWh）＝ 値段 ÷ 熱効率。熱効率は火力発電の単元の定着で上がります。<br>石炭の運び代（日本列島）：炭田のそば ×0.70、海沿い ×0.95 まで、内陸は遠いほど高い（最大 ×1.4）。重油はタンカーで直接（×1.0）。`;
  const fuelNames = fuelChoices.map((k) => Gm.FUELS[k]?.name || k).join('・');
  const fuelBody = `${fuelBtns}${fuelTabs}${fuelMat}${fuelChartSvg(spotHist, cPrice)}${fuelLegend}${runChgBox(g, 'fuel', '燃料の買い方を変えた')}${expl('run-exp-fuel', fuelExplain)}${unitsToggle('run-q-fuel', ['power-system-U05', 'power-system-U06'])}`;

  // 5. 給電指令所
  let ctrlSum = 'まだない', ctrlBody = '';
  if (stage >= 4) {
    ctrlSum = `段${stage}・${g.ctrl?.dispatch === 'econ' ? '経済負荷配分' : '優先順位'}`;
    ctrlBody = Eu.runDispatchHtml(g, lc, { noTitle: true });
  } else if (stage >= 1) {
    ctrlSum = `段${stage}（経済負荷配分は段4から）`;
    ctrlBody = `${Eu.ucBlockHtml(g, lc)}<p class="small">指令所の段 4 に改造すると、優先順位／経済負荷配分の切り替えと水火力協調が使えるようになります。</p>`;
  } else if (g.ctrl) {
    ctrlSum = '工事中';
    ctrlBody = '<p class="small">給電指令所を建設中です。完成すると保安通信で故障停止の短縮などが使えます。</p>';
  } else {
    ctrlBody = '<p class="small">変圧器のある町に建てると、経済負荷配分・AFC・起動停止計画が使えるようになります（大正から）。建てるのは建設のパネルから。</p>';
  }

  // 6. 使用制限
  const r = g.restrict && Gm.RESTRICT[g.restrict] ? g.restrict : '';
  const dr = Gm.evOn(g, 'drought');
  const restSum = g.era < Gm.RESTRICT_ERA ? '戦後復興から' : r ? Gm.RESTRICT[r].short : 'なし';
  const restCls = g.era >= Gm.RESTRICT_ERA && dr && !r ? 'ng' : '';
  const restBody = restrictHtml(g);

  // 7. 網の周波数（1.81.0。周波数をそろえる工事ができる時代から）
  const hzRows = Gm.hzNets(g).map((x) => ({ x, btn: hzNetBtn(g, lc, x) })).filter((y) => y.btn);
  const hzSum = [...new Set(hzRows.map(({ x }) => x.hz))].sort().map((h) => `${h} Hz`).join('・');
  const hzBody = hzRows.map(({ x, btn }) => `<div class="gnetrow"><b>${x.hz} Hz の網</b>：${A.esc(Gm.nodeOf(g, x.id)?.name || '')}<small>交流の発電機 ${x.plants.length}台${x.nodes.size > 1 ? ` ・ 地点 ${x.nodes.size}` : ''}</small>${btn}</div>`).join('');

  return {
    title: '運転',
    html: `<div class="grun">
      ${oilShockOn ? `<div class="gev"><p class="gevrow">${pic('oilShock', 'mini')}<span><b>石油危機が起きている</b><small>${Gm.OILSHOCK_HINT}。</small></span></p>${unitButtons(Gm.OILSHOCK_UNITS)}</div>` : ''}
      <div class="gschips">${chips.join('')}</div>
      ${sec('run-plants', `発電所と給電の順${info('order')}`, plantsSum, plantsBody, concernNames.length ? 'ng' : '')}
      ${sec('run-reserve', `予備力の目標${info('reserve')}`, resvSum, resvBody, resv.short > 0.5 || !resv.n1Ok ? 'ng' : '')}
      ${sec('run-maint', '点検の方針', g.maint === 'defer' ? '延ばす' : 'ふつう', maintBody)}
      ${sec('run-fuel', `燃料の買い方（${fuelNames}）`, g.fuelPlan === 'spot' ? 'スポット' : '長期契約', fuelBody)}
      ${sec('run-ctrl', '給電指令所', ctrlSum, ctrlBody)}
      ${sec('run-restrict', `使用制限${info('restrict')}`, restSum, restBody, restCls)}
      ${hzRows.length ? sec('run-hz', '網の周波数', hzSum, hzBody) : ''}
    </div>`,
    bind: (ctx) => {
      const { $, onAll, g: gg } = ctx;
      const sb = document.querySelector('[data-sbody]');
      sb?.querySelectorAll('[data-dsec]').forEach((d) =>
        d.addEventListener('toggle', () => {
          if (d.open) detailOpen.add(d.dataset.dsec);
          else detailOpen.delete(d.dataset.dsec);
        }),
      );
      Eu.bindRunDispatch(ctx);
      bindHzNet(onAll);
      const move = async (id, d) => {
        const i = gg.priority.indexOf(id);
        if (i < 0 || i + d < 0 || i + d >= gg.priority.length) return;
        const from = [...gg.priority];
        [gg.priority[i], gg.priority[i + d]] = [gg.priority[i + d], gg.priority[i]];
        Gm.recordRunChange(gg, learningNow(), 'order', from, [...gg.priority]);
        await save();
        drawPanel(true);
        act('priority', { first: gg.plants.find((p) => p.id === gg.priority[0]) });
      };
      onAll('[data-up]', 'click', (e) => move(e.currentTarget.dataset.up, -1));
      onAll('[data-down]', 'click', (e) => move(e.currentTarget.dataset.down, 1));
      onAll('[data-idle]', 'click', async (e) => {
        const p = gg.plants.find((x) => x.id === e.currentTarget.dataset.idle);
        p.idle = !p.idle;
        await save();
        drawPanel(true);
        act('idle', p);
      });
      onAll('[data-rm]', 'click', (e) => removeDialog(...e.currentTarget.dataset.rm.split(':')));
      onAll('[data-reserve]', 'input', (e) => {
        const el = $('[data-rv]');
        if (el) el.textContent = `${e.target.value}%`;
      });
      onAll('[data-reserve]', 'change', async (e) => {
        const prev = gg.reserve;
        const next = Number(e.target.value) / 100;
        gg.reserve = next;
        Gm.recordRunChange(gg, learningNow(), 'reserve', prev, next);
        await save();
        drawPanel(true);
        act('reserve', { value: gg.reserve });
      });
      onAll('[data-inertia]', 'click', async (e) => {
        const on = e.currentTarget.dataset.inertia === '1';
        if (!!gg.inertiaRun === on) return;
        gg.inertiaRun = on;
        await save();
        drawPanel(true);
      });
      onAll('[data-maint]', 'click', async (e) => {
        const next = e.currentTarget.dataset.maint;
        const prev = gg.maint === 'defer' ? 'defer' : 'normal';
        if (prev !== next) {
          gg.maint = next;
          Gm.recordRunChange(gg, learningNow(), 'maint', prev, next);
          await save();
          drawPanel(true);
          act('maint', { value: gg.maint });
        }
      });
      onAll('[data-fuel]', 'click', async (e) => {
        const next = e.currentTarget.dataset.fuel;
        const prev = gg.fuelPlan === 'spot' ? 'spot' : 'contract';
        if (prev !== next) {
          gg.fuelPlan = next;
          Gm.recordRunChange(gg, learningNow(), 'fuel', prev, next);
          await save();
          drawPanel(true);
          act('fuel', { value: gg.fuelPlan });
        }
      });
      onAll('[data-fuelkind]', 'click', (e) => {
        fuelKind = e.currentTarget.dataset.fuelkind;
        drawPanel(true);
      });
      onAll('input[name=restrict]', 'change', async (e) => {
        const r = Gm.setRestrict(gg, e.target.value || null);
        if (!r.ok) return A.toast(r.why);
        await save();
        drawPanel(true);
        const ch = document.querySelector('[data-chips]');
        if (ch) (ch.innerHTML = chipsHtml(gg)), bindChips();
        act('restrict', { value: gg.restrict });
      });
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-lone]', 'click', (e) => focusOn('node', e.currentTarget.dataset.lone, false));
      onAll('[data-rungov]', 'click', (e) => {
        const p = gg.plants.find((x) => x.id === e.currentTarget.dataset.rungov);
        if (!p) return;
        detailOpen.add('facil');
        detailOpen.add(`gov-${p.id}`);
        openSel('node', p.site, true);
        requestAnimationFrame(() => {
          document.querySelector(`[data-dsec="gov-${p.id}"]`)?.scrollIntoView({ block: 'center' });
        });
      });
    },
  };
}
