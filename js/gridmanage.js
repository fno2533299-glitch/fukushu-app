// 動く系統の画面（1.25.0）：経営のパネル（札・8つの畳める見出し・お金の棒・研究開発・町・型番・時代と学習・記録・モード・やり直し・そのほか）
// 計算は grid.js（Gm.*）。見本：試作/経営パネル_試作_v1.html。共有の状態は gridstate.js の U

import * as Gm from './grid.js';
import * as Dv from './griddev.js';
import * as Mn from './gridmenu.js';
import * as Art from './gridart.js';
import * as Rc from './gridrec.js';
import * as J from './gridjapan.js';
import { U } from './gridstate.js';
import {
  A, albumSheet, bindVersion, detailOpen, DEV, devMode, drawPanel, eraName, G, kw, learningNow, live, onGrid,
  overlay, pct, pic, picSrc, rec, save, screen, seen, store, versionHtml, yen, yenShort,
} from './gridui.js';
import { act, band, mapAnimOn, miniOn, setMapAnim, setMini, setTerrain, terrainOn } from './gridfx.js';
import { drawDetail, sheet, unitButtons } from './gridsel.js';
import { sourcesSheet } from './griddetail.js';
import { openConsultListFromGrid, startTutorial } from './gridquiz.js';
import { openTownView } from './gridmap.js';
import { SND_MODES, sndMode, stopHum, trySound } from './gridsnd.js';
import { kwh, perfUnitsOf } from './gridpanels.js';
import { unitsToggle } from './gridsupply.js';
import { openResultView } from './gridresult.js';
import { info } from './help.js';

let townTab = 'invest'; // 町への投資・記念の建物セクションの切り替え：invest | decor

const chip = (k, v, cls = '') => `<span class="gschip${cls ? ` ${cls}` : ''}">${k} <b>${v}</b></span>`;
const sec = (key, label, v, body, vcls = '') =>
  `<details class="gdsec" data-dsec="${key}"${detailOpen.has(key) ? ' open' : ''}><summary>${label}<span class="v${vcls ? ` ${vcls}` : ''}">${v}</span></summary><div class="in">${body}</div></details>`;
const expl = (key, html) =>
  `<details class="gsub" data-dsec="${key}"${detailOpen.has(key) ? ' open' : ''}><summary>説明</summary><div class="small muted">${html}</div></details>`;

const signedShort = (v) => (v < -0.5 ? `−${yenShort(Math.abs(v))}` : `${v >= 0.5 ? '+' : ''}${yenShort(Math.abs(v))}`);
const yenQ = (q) => (q.cost != null ? yen(q.cost) : '');

export function spendRow(name, sub, q, data, label) {
  return `<div class="gspend"><p class="spread grow"><span><b>${name}</b><small>${sub}</small></span><button class="btn small${q.ok ? ' primary' : ''}" ${data} ${q.ok ? '' : 'disabled'}>${label}${q.cost != null ? `<small>${yenQ(q)}</small>` : ''}</button></p>${q.ok || q.cost == null ? '' : `<p class="small gwhy">${A.esc(q.why)}</p>`}</div>`;
}

// 投資できる町：線か需要のある町（大きい順）と、投資した町
const spendTowns = (g) =>
  Gm.nodesOf(g)
    .filter((n) => n.town && Gm.townActive(g, n) && Gm.nodeOpen(g, n) && (Gm.investLevel(g, n.id) || Gm.decorsOf(g, n.id).length || g.loads.some((l) => l.town === n.id) || g.lines.some((l) => l.a === n.id || l.b === n.id)))
    .sort((a, b) => (b.size || 2) - (a.size || 2) || Gm.investLevel(g, b.id) - Gm.investLevel(g, a.id));

export function investRow(g, id) {
  const lv = Gm.investLevel(g, id);
  const q = lv >= Gm.INVEST_MAX ? { ok: false, why: `最高の段（${Gm.INVEST_MAX}）` } : Gm.quoteInvest(g, id);
  return spendRow(A.esc(Gm.nodeOf(g, id).name), `${lv}／${Gm.INVEST_MAX}段 ・ 申し込みの届きやすさ ×${(Gm.INVEST_APP ** lv).toFixed(2)} ・ 信用の戻り ×${(Gm.INVEST_REP ** lv).toFixed(2)}`, q, `data-invest="${id}"`, `${lv + 1}段目に投資`);
}

function investHtml(g) {
  const ts = spendTowns(g);
  return ts.length ? ts.map((n) => investRow(g, n.id)).join('') : '<p class="note">線か需要のある町が、まだありません</p>';
}

// 1.31.0 賑わいの段の 1 行（材料と結果だけ。選ぶ前のおすすめは出さない）
export function bustleLine(g, id) {
  const b = Gm.bustleOf(g, id);
  return `<p class="small gbustle">賑わい 段 ${b.stage}（${b.pts} 点：需要 ${b.dem}・停電の少なさ ${b.rep}・記念の建物 ${b.decor}・投資 ${b.inv}${b.light || Gm.lightOpen(g) ? `・照明 ${b.light}` : ''}${b.ug ? `・地中の送電線 ${b.ug}` : ''}）／料金 +${Math.round(b.rateUp * 100)}%</p>`;
}
export function decorRowHtml(g, id) {
  const ds = Gm.decorsOf(g, id);
  return `${ds.map((d) => `<p class="spread grow gdecrow"><span>${Art.decorIcon(d.kind)}${Gm.DECOR[d.kind].name}<small>ゲームの ${Gm.yearOf(d.at) + 1}年目に建てた ・ 賑わい ＋${Gm.decorPts(d.kind)} 点</small></span><button class="btn small" data-decrm="${id}:${d.id}">撤去</button></p>`).join('')}
    ${ds.length < Gm.DECOR_MAX ? `<button class="btn small" data-decor="${id}">記念の建物を建てる（${ds.length}／${Gm.DECOR_MAX}）</button>` : `<p class="small">1つの町に${Gm.DECOR_MAX}つまで</p>`}`;
}

function decorHtml(g) {
  const ts = spendTowns(g);
  const bs = Gm.bustleAll(g);
  return ts.length ? ts.map((n) => `<div class="gspend"><p><b>${A.esc(n.name)}</b> <small class="muted">賑わい 段 ${bs.get(n.id)?.stage ?? 1}</small></p>${decorRowHtml(g, n.id)}</div>`).join('') : '<p class="note">線か需要のある町が、まだありません</p>';
}

function redrawSpend() {
  if (U.panel) drawPanel(true);
  if (U.sel?.detail) drawDetail(true);
  live();
}

export function bindSpend(onAll) {
  onAll('[data-rd]', 'click', async (e) => {
    const k = e.currentTarget.dataset.rd;
    const r = Gm.startResearch(G(), k);
    if (!r.ok) return A.toast(r.why || '研究できない');
    await save();
    band(`${Gm.GATE_NAMES[k]}の研究開発を始めた（${Gm.RD_DAYS}日）`);
    redrawSpend();
  });
  onAll('[data-tech]', 'click', async (e) => {
    const id = e.currentTarget.dataset.tech;
    const r = Gm.startTech(G(), learningNow(), id);
    if (!r.ok) return A.toast(r.why || '研究できない');
    await save();
    const t = Gm.techOf(id);
    band(`「${t?.name || id}」の研究を始めた（${t?.days || 7}日）`);
    redrawSpend();
  });
  onAll('[data-invest]', 'click', async (e) => {
    const id = e.currentTarget.dataset.invest;
    const r = Gm.invest(G(), id);
    if (!r.ok) return;
    await save();
    band(`${Gm.nodeOf(G(), id).name}に投資した（${Gm.investLevel(G(), id)}段）`);
    redrawSpend();
  });
  onAll('[data-decor]', 'click', (e) => decorSheet(e.currentTarget.dataset.decor));
  onAll('[data-decrm]', 'click', (e) => {
    const [id, did] = e.currentTarget.dataset.decrm.split(':');
    const d = Gm.decorsOf(G(), id).find((x) => x.id === did);
    if (!d) return;
    sheet(`<h2>${A.esc(Gm.DECOR[d.kind].name)}を撤去する</h2><p>${A.esc(Gm.nodeOf(G(), id).name)}の${A.esc(Gm.DECOR[d.kind].name)}を撤去します。払った収益は戻りません。</p><button class="btn primary gwide" data-ok>撤去する</button>`, ({ q, close }) => {
      q('[data-ok]').onclick = async () => {
        Gm.removeDecor(G(), id, did);
        await save();
        close();
        redrawSpend();
      };
    });
  });
}

function decorSheet(id) {
  const g = G();
  const n = Gm.nodeOf(g, id);
  const kinds = Object.keys(Gm.DECOR);
  const rows = kinds
    .map((k) => {
      const D = Gm.DECOR[k];
      const q = Gm.quoteDecor(g, id, k);
      const why = D.era > g.era ? `${eraName(D.era)}から` : q.ok ? '' : q.why;
      const cost = q.cost ?? Gm.decorCost(g, k);
      const icon = Rc.PIC_ID[`decor_${k}`] && picSrc(Rc.PIC_ID[`decor_${k}`]) ? pic(`decor_${k}`, 'mini') : Art.decorIcon(k); // 1.34.1 絵（G74〜G81）があれば絵
      return `<button class="gbitem${q.ok ? '' : ' locked'}" data-dk="${k}" ${q.ok ? '' : 'disabled'}>${icon}<span class="gbtx"><b>${D.name}</b><small>${eraName(D.era)} ・ 賑わい ＋${Gm.decorPts(k)} 点 ・ ${yen(cost)}${why ? ` ・ ${A.esc(why)}` : ''}</small></span></button>`;
    })
    .join('');
  const b = Gm.bustleOf(g, id);
  sheet(`<h2>${A.esc(n.name)}に記念の建物を建てる</h2><p class="small">収益で払う。町の賑わいの点になる（記念の建物は合わせて ${Gm.BUSTLE_DECOR_MAX} 点まで。いま ${b.decor} 点）。町を見るの手前の通りに並び、夜は光る。地図を拡大すると、町のまわりにも見える。</p>${bustleLine(g, id)}${rows}`, ({ onAll, close }) =>
    onAll('[data-dk]', 'click', async (e) => {
      const k = e.currentTarget.dataset.dk;
      const r = Gm.buildDecor(G(), id, k);
      if (!r.ok) return;
      await save();
      close();
      band(`${n.name}に${Gm.DECOR[k].name}が建った`);
      decorFx(id);
      redrawSpend();
    }),
  );
}

// 建てたときの短い演出：その町に寄って、建物の絵を少し弾ませる（動きを減らす設定では出さない）
function decorFx(id) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  setTimeout(() => {
    const el = document.querySelector(`[data-node="${id}"] .gdecor:last-of-type`);
    el?.classList.add('gpopd');
  }, 50);
}

// 1.6.4 この系統で再現した史実（史実と同じ区間を結んだもの）。まだ再現していないものは出さない（答えを先に見せない）
function factsHtml(g) {
  const rows = Mn.factTimeline(g);
  return `<h4>この系統で再現した史実</h4>${rows.length ? `<ul class="gnotes gfacts">${rows.map((r) => `<li><b>${r.year}年</b> ${A.esc(r.text)}<small>（ゲームの ${A.esc(r.game)}${r.conf === true ? '' : J.confTail(r.conf)}）</small></li>`).join('')}</ul>` : '<p class="small">まだありません。史実と同じ区間を線で結ぶと、ここに残ります。</p>'}`;
}

// 直近 30 日の日ごとの利益を取り出す（ご褒美が入った日を区別する）
function profitDays30(g) {
  if (Array.isArray(g.econDays) && g.econDays.length) {
    return g.econDays.slice(-30).map((d) => {
      const net = (d.rev || 0) + (d.surplus || 0) - ((d.fuel || 0) + (d.maint || 0) + (d.repair || 0) + (d.loan || 0));
      const rw = d.reward || 0;
      return { val: net + rw, reward: rw > 0.5 };
    });
  }
  return (g.profDays || []).slice(-30).map((v) => ({ val: v || 0, reward: false }));
}

function moneyChartSvg(days, avg) {
  if (days.length < 2) {
    return '<p class="note">直近 30日の記録がたまると、ここに日ごとの利益の棒が出ます</p>';
  }
  const W = 300, H = 84, padL = 34, padR = 4, padT = 8, padB = 14;
  const vals = days.map((d) => d.val);
  const mx = Math.max(1, ...vals, avg);
  const mn = Math.min(0, ...vals, avg);
  const span = Math.max(1, mx - mn);
  const plotH = H - padT - padB;
  const Y = (v) => padT + ((mx - v) / span) * plotH;
  const y0 = Y(0);
  const stepX = (W - padL - padR) / days.length;
  const bw = Math.max(2.5, Math.min(8, stepX * 0.72));
  const bars = days
    .map((d, i) => {
      const cx = padL + (i + 0.5) * stepX;
      const x = (cx - bw / 2).toFixed(1);
      const yv = Y(d.val);
      const top = Math.min(y0, yv);
      const h = Math.max(1.5, Math.abs(yv - y0));
      const fill = d.val < -0.5 ? 'var(--ng)' : d.reward ? 'var(--idk)' : 'var(--ok)';
      return `<rect x="${x}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="1.2" fill="${fill}"/>`;
    })
    .join('');
  const yAvg = Y(avg).toFixed(1);
  return `<svg class="gchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="直近${days.length}日の1日の利益">${bars}
    ${mn < 0 ? `<line x1="${padL - 2}" x2="${W - padR}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}" stroke="var(--line)" stroke-width="1"/>` : ''}
    <line x1="${padL - 2}" x2="${W - padR}" y1="${yAvg}" y2="${yAvg}" stroke="var(--text)" stroke-dasharray="3 3" stroke-width="1"/>
    <text x="0" y="${padT + 7}" font-size="8" fill="var(--muted)">${yenShort(mx)}</text>
    <text x="0" y="${(mn < 0 ? H - padB : y0).toFixed(0)}" font-size="8" fill="var(--muted)">${mn < 0 ? `−${yenShort(-mn)}` : '0'}</text>
    <text x="${padL}" y="${H - 2}" font-size="8" fill="var(--muted)">${days.length}日前</text>
    <text x="${W - padR}" y="${H - 2}" font-size="8" text-anchor="end" fill="var(--muted)">昨日</text>
  </svg>
  <div class="ggkey"><span><i style="background:var(--ok)"></i>1日の利益</span><span><i style="background:var(--idk)"></i>ご褒美の入った日</span>${mn < 0 ? '<span><i style="background:var(--ng)"></i>赤字の日</span>' : ''}<span>点線＝平均 ${signedShort(avg)}</span></div>`;
}

// 1. 経営パネル本体
export function managePanel(g, lc) {
  if (!detailOpen.has('mng-init')) {
    detailOpen.add('mng-init');
    detailOpen.add('mng-money');
    detailOpen.add('mng-rd');
  }
  for (const [k, on] of Object.entries(U.openSec || {})) {
    if (on) detailOpen.add(k);
  }

  const bLim = Gm.bondLimit(g, lc);
  const bLeft = Gm.bondLeft(g);
  const bAvail = Math.max(0, bLim - bLeft);
  const bDay = Gm.bondPerDay(g);
  const bDays = Gm.bondDaysLeft(g);

  const days30 = profitDays30(g);
  const avg30 = days30.length ? days30.reduce((a, d) => a + d.val, 0) / days30.length : null;
  const avgChipVal = avg30 == null ? '—' : signedShort(avg30);

  const usedSlots = Gm.researchUsed(g);
  const totalSlots = Gm.researchSlots(g);
  const ep = Gm.eraProgress(g, lc);
  const nextChipVal = ep.isLast
    ? '最後の時代'
    : ep.canAdvance
      ? '次の時代へ進める'
      : `Lv ${ep.level}／${ep.needLevel}・技術 ${ep.doneIds.length}／${ep.reqIds.length}`;
  const nextChipCls = ep.canAdvance ? 'ok' : '';

  const chips = `<div class="gschips">
    ${chip('残高', g.yen < 0 ? `−${yenShort(-g.yen)}` : yenShort(g.yen), g.yen < 0 ? 'ng' : '')}
    ${chip('1日の利益', avgChipVal, avg30 == null ? '' : avg30 < -0.5 ? 'ng' : 'ok')}
    ${chip('社債', bLeft > 0.5 ? yenShort(bLeft) : 'なし')}
    ${chip('研究', `研究中 ${usedSlots}／枠 ${totalSlots}`)}
    ${chip('次の時代まで', nextChipVal, nextChipCls)}
  </div>`;

  // ---- 1. お金 ----
  const yr = g.yr;
  const yrowInner = (y, label, clickable) => `<span>${label}</span><small>利益 ${yen(y.profit)} ・ 停電 ${kwh(y.unserved)} ・ 周波数が正常 ${y.hours ? pct(y.okH / y.hours) : '—'}${y.cut > 0.5 || y.moved > 0.5 ? ` ・ 使用制限 ${kwh(Math.max(0, y.cut || 0))}${y.moved > 0.5 ? `（夜へ ${kwh(y.moved)}）` : ''}` : ''}${clickable ? ' ›' : ''}</small>`;
  const yrow = (y, label, clickable = false) => (clickable ? `<button type="button" class="spread grow gyresbtn" data-yres="${y.idx}">${yrowInner(y, label, true)}</button>` : `<p class="spread grow">${yrowInner(y, label, false)}</p>`);
  const exBorrow = 1000000;
  const exRepay = Math.round(exBorrow * Gm.DEBT_INTEREST);
  const exPerDay = Math.round(exRepay / Gm.YEAR_DAYS);
  const moneyBody = `${moneyChartSvg(days30, avg30 ?? 0)}
    ${yrow(yr, `${yr.idx + 1}年目（途中）`, false)}
    ${[...g.years].reverse().map((y) => yrow(y, `${y.idx + 1}年目`, !DEV.on)).join('')}
    ${g.best ? `<p class="small muted">この系統の最高の年間利益：${yen(g.best.profit)}</p>` : ''}
    ${g.debt > 0.5 ? `<p class="small gneg">借入れの残り <b>${yen(g.debt)}</b>（収入の ${Math.round(Gm.DEBT_RATE * 100)}% を返済中）</p>` : ''}
    ${g.loanUntil > g.t ? `<p class="small gneg">借入れの返済中（あと ${Math.ceil((g.loanUntil - g.t) / 24)}日。収入の 20%）</p>` : ''}
    <h4>社債（借りて建てる）</h4>
    <p class="small">いま：${bLeft > 0.5 ? `残り <b>${yen(bLeft)}</b> ・ 1日の返済 ${yen(bDay)} ・ あと ${bDays}日` : '借りていない'}。建設のときに円が足りなければ借りられる。</p>
    <div class="mat">
      <span class="hd">借りられる上限</span><span style="grid-column: span 2"><b>${yen(bLim)}</b>（残り枠 ${yen(bAvail)}）</span>
      <span class="hd">返す額</span><span style="grid-column: span 2">借りた額の ${Gm.DEBT_INTEREST} 倍（利息は借りたときに 1 回だけ）</span>
      <span class="hd">返し方</span><span style="grid-column: span 2">1年（ゲームの ${Gm.YEAR_DAYS} 日）で、毎日同じ額</span>
      <span class="hd">例</span><span style="grid-column: span 2">100万円 → 110万円を毎日 ${yen(exPerDay)}</span>
    </div>
    ${expl('mng-exp-money', '社債の上限は、その時代のふつうの系統の利益の 120 日分。社債を返している間も、研究開発・町への投資は使える（経営再建の借入れを返している間は使えない）。払えるのは収益（円）だけで、コインでは払えない（収益をコインに換える仕組みはない）。')}
    ${unitsToggle('mng-q-money', ['power-system-U05', 'power-system-U06', 'generation-U01'])}`;
  const moneySum = `残高 ${g.yen < 0 ? `−${yenShort(-g.yen)}` : yenShort(g.yen)}`;

  // ---- 2. 研究開発 ----
  const T = lc.tables || Gm.gridTables(null);
  const readyLabCount = Gm.readyLabs(g).length;
  const buildingLabCount = Math.max(0, (g.labs || []).length - readyLabCount);
  const doingList = Gm.rdDoingList(g);
  const activeLines = [
    ...doingList.map((d) => {
      const daysL = Math.max(1, Math.ceil(((d.until || g.t) - g.t) / 24));
      if (d.kind === 'tech') {
        const t = Gm.techOf(d.id);
        return `研究中：${A.esc(t?.name || d.id)}（あと ${daysL}日）`;
      }
      return `研究中：性能「${Gm.GATE_NAMES[d.key] || d.key}」（あと ${daysL}日）`;
    }),
    ...(g.ctrl?.doing ? [`研究中：指令所 段 ${g.ctrl.doing.stage}「${Gm.CTRL_STAGES[g.ctrl.doing.stage]?.name || ''}」（あと ${Math.max(1, Math.ceil(((g.ctrl.doing.until || g.t) - g.t) / 24))}日）`] : []),
  ];
  const slotsBox = `<div class="mng-slots">
    <p class="small">研究の枠：<b>${totalSlots}枠</b>（基本 1 ＋ ${Gm.labName(g.era)} ${readyLabCount}／${Gm.LAB.max}${buildingLabCount ? ` ・ 工事中 ${buildingLabCount}` : ''}）</p>
    ${activeLines.length ? activeLines.map((x) => `<p class="small gdoing">${x}</p>`).join('') : '<p class="small muted">いま研究中のものはありません</p>'}
    ${readyLabCount + buildingLabCount < Gm.LAB.max && g.era >= Gm.LAB.era ? `<p class="small muted">町に${Gm.labName(g.era)}を建てると、同時に研究できる枠が増える（最大 ${1 + Gm.LAB.max}枠。建設のパネルから）。</p>` : ''}
  </div>`;

  const reqSet = new Set(Gm.eraReqTechs(g, g.era));
  // 1.36.0 任意の研究（火力の改造）は、過ぎた時代のものも研究するまで並べる
  const optPast = Gm.TECHS.filter((t) => t.opt && t.era < g.era && !Gm.techDone(g, t.id, lc)).map((t) => t.id);
  const curTechIds = [...new Set([...optPast, ...Gm.techsOfEra(g.era).map((t) => t.id), ...reqSet])];
  const curTechObjs = curTechIds.map((id) => Gm.techOf(id)).filter(Boolean);
  const techRowsHtml = curTechObjs.length
    ? curTechObjs
        .map((t) => {
          const done = Gm.techDone(g, t.id, lc);
          const doing = Gm.isTechDoing(g, t.id);
          const q = done ? null : Gm.quoteTech(g, lc, t.id);
          const cost = q?.cost != null ? q.cost : Gm.techCost(g, lc, t);
          const yrTag = t.conf && t.year ? `史実 ${t.year}年` : t.yearText ? `${t.yearText}・参考` : ''; // 年のないものは何も出さない
          const stTag = done
            ? '<span class="mtag ok">研究済み</span>'
            : doing
              ? '<span class="mtag warn">研究中</span>'
              : q?.ok
                ? '<span class="mtag pri">研究できる</span>'
                : q?.gates
                  ? '<span class="mtag">単元に正解が要る</span>'
                  : '<span class="mtag">条件待ち</span>';
          const lt = g.rd?.lastTech?.[t.id];
          const units = t.gates.flatMap((k) => T.gate[k] || Gm.GATES[k] || []);
          return `<div class="rdrow${done ? ' is-done' : ''}" data-techrow="${t.id}">
            <p class="spread"><b>${A.esc(t.name)}</b><span class="mtags">${t.opt ? '<span class="mtag mut">任意</span>' : ''}${yrTag ? `<span class="mtag mut">${yrTag}</span>` : ''}${stTag}</span></p>
            <p class="small muted">開く：${A.esc(t.opensText)}${reqSet.has(t.id) ? ' ・ 次の時代への条件' : t.opt ? ' ・ 任意（次の時代への条件には入らない）' : ''}</p>
            ${!done ? `<p class="small">${yen(cost)} ・ ${t.days}日${t.master ? ' ・ 定着が要る' : ''}</p>` : ''}
            ${lt ? `<div class="res ok"><p class="small"><b>完了</b>：${A.esc(lt.opensText || t.opensText)}が${Gm.techVerb(t)}ようになった</p></div>` : ''}
            ${!done && !doing ? `<div class="rdbtns"><button class="btn small${q.ok ? ' primary' : ''}" data-tech="${t.id}" ${q.ok ? '' : 'disabled'}>研究を始める<small>${yen(cost)}・${t.days}日</small></button></div>` : ''}
            ${!done && !doing && !q.ok && q.why ? `<p class="small gwhy">${A.esc(q.why)}</p>` : ''}
            ${!done && !doing && !DEV.demo && q.gates ? unitButtons(units) : ''}
          </div>`;
        })
        .join('')
    : '<p class="small muted">明治前期には研究する技術がありません（レベル 3 で明治後期へ進みます）。</p>';

  const nextTechs = g.era < Gm.MAX_ERA ? Gm.techsOfEra(g.era + 1) : [];
  const nextTechHtml = nextTechs.length
    ? `<div class="mng-nexttech"><p class="small muted"><b>次の時代（${eraName(g.era + 1)}）から：</b>${nextTechs.map((t) => `${A.esc(t.name)}${t.opt ? '（任意）' : ''}`).join(' ／ ')}</p></div>`
    : '';

  const perfRowsHtml = Gm.rdKeys(g)
    .map((k) => {
      const lv = Gm.rdLevel(g, k);
      const baseP = lc.perf[k] || 0;
      const nowP = Gm.perfNow(g, lc, k);
      const nextP = Math.min(1, baseP * (1 + Gm.RD_STEP * (lv + 1)));
      const q = Gm.quoteResearch(g, k);
      const busy = doingList.some((d) => (!d.kind || d.kind === 'perf') && d.key === k);
      const dots = Array.from({ length: Gm.RD_MAX }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      const zero = !(baseP > 0);
      const units = perfUnitsOf(lc, k);
      const rLast = g.rd?.last?.[k];
      const nextLine = lv >= Gm.RD_MAX
        ? `${A.esc(Gm.RD_KEYS[k].what)} ・ 最高の段（${Gm.RD_MAX}）`
        : zero
          ? `${A.esc(Gm.RD_KEYS[k].what)} ・ <span class="gneg">定着が 0 なので上がらない</span>`
          : `${A.esc(Gm.RD_KEYS[k].what)} ・ 次の段：${pct(nowP)} → ${pct(nextP)} ・ ${yen(q.cost)} ・ ${Gm.RD_DAYS}日`;
      const btn = lv >= Gm.RD_MAX ? { ok: false, why: '' } : busy ? { ok: false, why: '' } : q;
      const resLine = rLast
        ? `<div class="res ok"><p class="small"><b>${rLast.lv}段目の結果</b>：性能 ${rLast.beforePct != null && rLast.afterPct != null ? `${rLast.beforePct}% → ${rLast.afterPct}%` : `${pct(nowP)}`}${rLast.beforeFuel != null && rLast.afterFuel != null ? `・燃料費 ${rLast.beforeFuel.toFixed(2)} → ${rLast.afterFuel.toFixed(2)} 円/kWh` : ''}</p></div>`
        : '';
      return `<div class="rdrow">
        <p class="spread"><b>${Gm.GATE_NAMES[k]}</b><span class="dots" aria-label="${lv}／${Gm.RD_MAX}段">${dots}</span></p>
        <div class="mrow"><span>性能</span><div class="pbar"><i style="width:${(baseP * 100).toFixed(2)}%"></i><i class="rd" style="width:${Math.max(0, (nowP - baseP) * 100).toFixed(2)}%"></i></div><span>${pct(nowP)}</span></div>
        <p class="small muted">${nextLine}</p>
        ${resLine}
        <div class="rdbtns">
          <button class="btn small${btn.ok ? ' primary' : ''}" data-rd="${k}" ${btn.ok ? '' : 'disabled'}>${busy ? '研究中' : lv >= Gm.RD_MAX ? `最高（${Gm.RD_MAX}段）` : `${lv + 1}段目を研究${q.cost != null ? `<small>${yen(q.cost)}</small>` : ''}`}</button>
        </div>
        ${!busy && lv < Gm.RD_MAX && !q.ok && q.why ? `<p class="small gwhy">${A.esc(q.why)}</p>` : ''}
        ${!DEV.demo && units.length ? `<details class="gunitsd"><summary>この項目の単元を解く</summary>${unitButtons(units)}</details>` : ''}
      </div>`;
    })
    .join('');

  const rdUnits = [...new Set([...curTechObjs.flatMap((t) => t.gates.flatMap((gk) => T.gate[gk] || Gm.GATES[gk] || [])), ...Gm.GATES.coal, ...Gm.GATES.line])];
  const rdBody = `${slotsBox}
    <h4>この時代の技術</h4>
    ${techRowsHtml}
    ${nextTechHtml}
    <h4>性能の上乗せ</h4>
    <div class="ggkey"><span><i style="background:var(--primary)"></i>学習で決まる性能</span><span><i style="background:var(--primary);opacity:.45"></i>研究の上乗せ</span></div>
    ${perfRowsHtml}
    ${expl('mng-exp-rd', `実際の性能＝学習で決まる性能 ×（1 ＋ 0.04 × 段）（1 を超えない）。研究の上乗せは学習で決まる性能に掛けるため、定着した単元が多いほど伸び幅が大きい。技術の研究・性能の上乗せ（1段 ${Gm.RD_DAYS}日）・指令所の段の改造は同じ研究枠を使い、直近 30日の平均利益（いま ${yen(Gm.spendBase(g))}）を元にした収益（円）だけで払う。`)}
    ${unitsToggle('mng-q-rd', rdUnits)}`;

  // ---- 3. 町への投資・記念の建物 ----
  const townsList = spendTowns(g);
  const invSum = townsList.reduce((a, n) => a + (Gm.investLevel(g, n.id) > 0 ? 1 : 0), 0);
  const decSum = townsList.reduce((a, n) => a + Gm.decorsOf(g, n.id).length, 0);
  const townBody = `<div class="gseg"><button class="btn small ${townTab === 'invest' ? 'on' : ''}" data-towntab="invest">町への投資</button><button class="btn small ${townTab === 'decor' ? 'on' : ''}" data-towntab="decor">記念の建物</button></div>
    ${townTab === 'invest' ? investHtml(g) : decorHtml(g)}
    ${expl('mng-exp-town', townTab === 'invest' ? `1段ごとに、その町の接続の申し込みの届きやすさ ×${Gm.INVEST_APP}、停電で下がった町の信用が戻る速さ ×${Gm.INVEST_REP}（${Gm.INVEST_MAX}段まで）。需要の上限（D_max）は変わらない。` : `町に記念の建物を建てる（見た目だけ。性能・需要は変わらない）。地図を拡大すると町のまわりに見える。1つの町に${Gm.DECOR_MAX}つまで、撤去もできる（収益は戻らない）。`)}
    ${unitsToggle('mng-q-town', T.gate.dist || Gm.GATES.dist)}`;

  // ---- 4. 電気機器（型番） ----
  const modelsCount = (g.mach?.models || []).length;
  const asksCount = (g.mach?.asks || []).length;
  const factoryLoads = (g.loads || []).filter((l) => l.type === 'factory' && l.kw > 0);
  const customRunning = factoryLoads.filter((l) => l.mach && !l.mach.auto && l.mach.modelId).length;
  const firstFacTown = factoryLoads[0]?.town || (g.loads || [])[0]?.town || Gm.startId(g);
  const machBody = `<div class="mat">
      <span class="hd">自分の型番</span><span style="grid-column: span 2"><b>${modelsCount}／${Gm.MACH_MAX_MODELS}</b></span>
      <span class="hd">町で動いている工場</span><span style="grid-column: span 2">${factoryLoads.length} か所（自作の型番 ${customRunning} か所）</span>
      <span class="hd">相談の待ち</span><span style="grid-column: span 2">${asksCount}／${Gm.MACH_MAX_ASKS} 件</span>
    </div>
    <div class="rdbtns">
      <button class="btn small" data-machmodels>型番の一覧</button>
      <button class="btn small" data-machtown="${A.esc(firstFacTown)}">機器を見る（町を見る）</button>
      ${asksCount ? `<button class="btn small primary" data-machasks>相談を見る（${asksCount}件）</button>` : ''}
    </div>
    ${expl('mng-exp-mach', '工場の相談に応えて誘導電動機を設計すると、自分の型番として残ります。町の工場の機器は寿命で入れ替わるときに、基準に合う型番へと置き換わります。')}
    ${unitsToggle('mng-q-mach', ['denken3-kikai-U02', 'denken2-kikai-U02', 'machinery-2-U04', 'machinery-2-U06'])}`;

  // ---- 5. 時代と学習 ----
  const eras = Gm.ERAS.map((e) => `<span class="era ${e.n < g.era ? 'past' : e.n === g.era ? 'now' : ''}">${e.name} Lv${e.level}${e.n > Gm.MAX_ERA ? '（これから）' : ''}</span>`).join('');
  const nextCondHtml = ep.isLast
    ? '<p class="small">いまは最後の時代です。</p>'
    : `<p class="small"><b>次の時代（${eraName(ep.nextEra)}）までの条件</b>：レベル <b>Lv ${ep.level}／${ep.needLevel}</b>${ep.levelOk ? '（達成）' : ''} ・ この時代の技術 <b>${ep.doneIds.length}／${ep.reqIds.length}</b>${ep.techOk ? '（達成）' : ''}</p>${ep.remainIds.length ? `<p class="small muted">残りの技術：${ep.remainIds.map((id) => A.esc(Gm.techOf(id)?.name || id)).join(' ／ ')}</p>` : ''}`;
  const gateKeys = Object.keys(Gm.GATES).filter((k) => g.acRules || (k !== 'var' && k !== 'tap'));
  const gateCells = gateKeys
    .map((k) => {
      const st = lc.gateM?.[k] ? 'm' : lc.gate[k] ? '1' : '0';
      const stTxt = st === 'm' ? '定着' : st === '1' ? '1問' : 'まだ';
      const nowP = Gm.perfNow(g, lc, k);
      return `<div class="gc ${st}"><span>${Gm.GATE_NAMES[k]}</span><small>${stTxt}・${pct(nowP)}</small></div>`;
    })
    .join('');
  const gateDetails = gateKeys
    .map((k) => {
      const where = Mn.GATE_WHERE[k];
      return `<div class="ggaterow"><p class="spread grow"><span>${lc.gateM?.[k] ? '<span class="tag ok">定着あり</span>' : lc.gate[k] ? '<span class="tag ok">1問正解</span>' : '<span class="tag">まだ</span>'}${Gm.GATE_NAMES[k]}</span><small>性能 ${pct(lc.perf[k] || 0)}${Gm.rdLevel(g, k) ? `（研究 ${Gm.rdLevel(g, k)}段で ${pct(Gm.perfNow(g, lc, k))}）` : ''}</small></p>${where ? `<p class="small gwhere">使う場所：${A.esc(where)}</p>` : ''}</div>`;
    })
    .join('');
  const bps = Object.entries(Gm.BLUEPRINTS).map(([k, b]) => `<span class="tag ${lc.blueprint[k] ? 'ok' : ''}">${b.name}${lc.blueprint[k] ? '' : '（まだ）'}</span>`).join('');
  const eraBody = `<div class="eras">${eras}</div>
    ${nextCondHtml}
    <h4>開いたもの（学習）</h4>
    <div class="gates">${gateCells}</div>
    <div class="ggkey"><span><i style="background:var(--ok)"></i>定着（大きな設備）</span><span><i style="background:var(--idk)"></i>1問正解（小さな設備）</span><span><i style="background:var(--line)"></i>まだ</span><span>％＝性能</span></div>
    <details class="gsub"><summary>使う場所と一覧</summary>${gateDetails}</details>
    <h4>設計図</h4>
    <p class="gtags">${bps}</p>
    ${expl('mng-exp-era', '時代は「学習のレベル」と「この時代の技術の研究」の両方を満たすと 1 つずつ進みます（明治前期→明治後期はレベルだけ）。次の時代の設備は「試作」として先取りできます（建設費3倍・故障率3倍、技術の研究前でも試作だけは可能）。関係する単元で1問正解すると小さな設備が、定着（日をあけて続けて正解）すると大きな設備・新しい方式が開きます（一度定着すれば忘れても閉じない）。設計図はその単元の試験レベルまたは関係外部試験で満点の3割以上。')}
    ${unitsToggle('mng-q-era', ['circuit-b-U01', 'denken3-denryoku-U06', 'power-system-U01', 'power-system-U02'])}`;

  // ---- 6. 記録 ----
  const factCount = Gm.isJapan(g) && !DEV.tut && !DEV.demo ? Mn.factTimeline(g).length : 0;
  const albCount = Rc.albumCount(rec());
  const recSum = `${Gm.isJapan(g) && !DEV.tut && !DEV.demo ? `史実 ${factCount}` : `島 ${g.islandNo}`}${DEV.on ? '' : `・絵 ${albCount}`}`;
  const recBody = `<p class="small">系統 ${g.islandNo}（${A.esc(Gm.placeName(g))}）${Gm.hzList(g).length ? ` ・ 周波数 ${Gm.hzList(g).join(' Hz と ')} Hz${Gm.hzList(g).length > 1 ? '（網ごと）' : ''}` : g.hz ? ` ・ 周波数 ${g.hz} Hz` : ' ・ 周波数はまだ決めていない'} ・ ${Math.floor(g.t / 24)}日目</p>
    ${(g.past || []).length ? `<p class="small muted">前の系統：${g.past.map((p) => `${p.islandNo}（${p.terrain === 'japan' ? `日本列島・${A.esc(J.startOf(p.start)?.label || '')}から` : Gm.TERRAINS[p.terrain]?.name || ''}）${Math.floor(p.hours / 24)}日・最高の年間利益 ${p.best ? yen(p.best.profit) : '—'}`).join(' ／ ')}</p>` : ''}
    ${Gm.isJapan(g) && !DEV.tut && !DEV.demo ? factsHtml(g) : ''}
    <div class="rdbtns">
      ${DEV.on ? '' : `<button class="btn small" data-album>絵のアルバム（${albCount}／${Rc.ALBUM.length}）</button>`}
      <button class="btn small" data-sources>出典の一覧</button>
    </div>
    ${expl('mng-exp-rec', '日本列島で史実と同じ区間を線で結ぶと「再現した史実」に残ります。「参考」と付いた年は、出典で確かめきれていないものです。')}
    ${unitsToggle('mng-q-rec', ['power-system-U01', 'generation-U01', 'transmission-1-U01'])}`;

  // ---- 7. モード・やり直し ----
  const modeBody = `${modeHtml(g)}
    <h4>別の地方からやり直す</h4>
    <p class="small">いつでも、日本列島の別の地方（始める町）から、明治前期の小さな発電所でやり直せます。時代も明治前期からになり、技術の研究・性能の上乗せ・研究所・指令所はリセットされます。学習のレベル・定着・設計図・コインの財布・今の記録は残ります。今の設備と収益はなくなり、使ったコインは戻りません。</p>
    <button class="btn gwide" data-newisland>別の地方から始める</button>
    ${expl('mng-exp-mode', '史実モードには日本の電気の歴史をたどるミッションがあり、自由モードではミッションなしで好きな地点を結べます。学習のレベル・定着・設計図・コインの財布は両モードで共通です。')}
    ${unitsToggle('mng-q-mode', ['power-system-U01', 'power-system-U02'])}`;

  // ---- 8. そのほか ----
  const etcBody = `<label class="row"><input type="checkbox" data-minion ${miniOn() ? 'checked' : ''}><span>小さなグラフを出す<small>上の帯の下に、直近24時間の需要と電源の出力・予備力の残り（押すと需給）</small></span></label>
    <label class="row"><input type="checkbox" data-terrainon ${terrainOn() ? 'checked' : ''}><span>地形と景色を出す<small>日本列島の地図に、山地・平野の塗り分けと県境、拡大したときの田畑・林・市街地（見た目だけ。建てられる場所や費用は変わらない）。川・湖・海岸線は外しても出ます</small></span></label>
    <label class="row"><input type="checkbox" data-mapanimon ${mapAnimOn() ? 'checked' : ''}><span>地図の動きを出す<small>拡大した地図（幅 60 km 以下）に、工場の歯車と煙・商店の看板・海沿い石炭火力の運搬船・電鉄の電車を描く（地図を動かしている間は止まります）</small></span></label>
    <h4>系統の音 ${info('sound')}</h4>
    <div class="gseg">${Object.entries(SND_MODES).map(([k, name]) => `<button class="btn small ${sndMode(A.S.settings) === k ? 'on' : ''}" data-snd="${k}">${name}</button>`).join('')}</div>
    ${sndMode(A.S.settings) === 'off' ? '' : `<p class="small">試しに聞く：</p><div class="gseg">${SND_TRY.map(([k, name]) => `<button class="btn small" data-sndtry="${k}">${name}</button>`).join('')}</div>`}
    ${DEV.tut ? '' : '<button class="btn gwide" data-tutagain>チュートリアルをもう一度</button>'}
    <p class="small">テーマ（シンプル／演出あり）は、ホームの「出題対象の設定」で変えられます。事故・出来事が起きたときの演出と収益の演出は、どちらのテーマでも出ます。演出ありでは、揺れと光が少し強くなります。</p>
    ${versionHtml()}
    ${expl('mng-exp-etc', '地図の表示オプションやチュートリアルの再実行、アプリのバージョン確認を行えます。')}
    ${unitsToggle('mng-q-etc', ['circuit-b-U01', 'denken3-riron-U01'])}`;

  const html = `
    ${g.rebuild ? '<button class="btn primary gwide gwarn" data-rebuild2>経営再建：手放すか、借入れを選ぶ</button>' : ''}
    ${chips}
    ${sec('mng-money', `お金${info('values')}`, moneySum, moneyBody, g.yen < 0 ? 'ng' : '')}
    ${sec('mng-rd', `研究開発${info('research')}`, `研究中 ${usedSlots}／${totalSlots}`, rdBody)}
    ${sec('mng-town', '町への投資・記念の建物', `投資 ${invSum}町・建物 ${decSum}`, townBody)}
    ${sec('mng-mach', '電気機器（型番）', `型番 ${modelsCount}／${Gm.MACH_MAX_MODELS}`, machBody)}
    ${sec('mng-era', `時代と学習${info('era')}`, `${eraName(g.era)}・Lv ${lc.level}`, eraBody)}
    ${sec('mng-rec', '記録', recSum, recBody)}
    ${sec('mng-mode', 'モード・やり直し', Gm.MODES[Gm.modeOf(g)].name, modeBody)}
    ${sec('mng-etc', 'そのほか', '表示・チュートリアル・版', etcBody)}`;

  if (U.focusTech) {
    const tid = U.focusTech;
    U.focusTech = null;
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-sbody] [data-techrow="${tid}"]`);
      if (el) {
        el.scrollIntoView({ block: 'center' });
        el.classList.add('gflash');
        setTimeout(() => el.classList.remove('gflash'), 1600);
      }
    });
  }

  return {
    title: '経営',
    html,
    bind: ({ onAll }) => {
      const sb = document.querySelector('[data-sbody]');
      sb?.querySelectorAll('[data-dsec]').forEach((d) =>
        d.addEventListener('toggle', () => {
          const k = d.dataset.dsec;
          if (d.open) detailOpen.add(k);
          else detailOpen.delete(k);
          if (k.startsWith('mng-')) U.openSec[k] = d.open;
        }),
      );
      onAll('[data-yres]', 'click', (e) => openResultView(Number(e.currentTarget.dataset.yres)));
      onAll('[data-rebuild2]', 'click', rebuildDialog);
      onAll('[data-newisland]', 'click', islandDialog);
      onAll('[data-gmode]', 'click', (e) => switchMode(e.currentTarget.dataset.gmode));
      onAll('[data-towntab]', 'click', (e) => {
        townTab = e.currentTarget.dataset.towntab;
        drawPanel(true);
      });
      onAll('[data-machmodels]', 'click', () => openConsultListFromGrid(true));
      onAll('[data-machasks]', 'click', () => openConsultListFromGrid(false));
      onAll('[data-machtown]', 'click', (e) => openTownView(e.currentTarget.dataset.machtown));
      onAll('[data-album]', 'click', albumSheet);
      onAll('[data-sources]', 'click', sourcesSheet);
      bindSpend(onAll);
      onAll('[data-tutagain]', 'click', startTutorial);
      onAll('[data-minion]', 'change', async (e) => {
        await setMini(e.target.checked);
        screen();
      });
      onAll('[data-terrainon]', 'change', async (e) => {
        await setTerrain(e.target.checked);
        screen();
      });
      onAll('[data-mapanimon]', 'change', async (e) => {
        await setMapAnim(e.target.checked);
        screen();
      });
      onAll('[data-snd]', 'click', async (e) => {
        const st = A.S.settings;
        st.gridSound = e.currentTarget.dataset.snd;
        if (st.gridSound !== 'off') st.sound = true; // アプリの「音を鳴らす」を外していたら、入れ直す
        else stopHum(0.2);
        await A.db.putKV('settings', st);
        drawPanel(true);
        if (st.gridSound === 'se') trySound('breaker');
      });
      onAll('[data-sndtry]', 'click', (e) => trySound(e.currentTarget.dataset.sndtry, { f0: Gm.freqNow(G()) || 50 }));
      bindVersion(onAll);
    },
  };
}

// 1.71.0 試しに聞ける音
const SND_TRY = [['breaker', '遮断器'], ['thunder', '雷'], ['sag', '周波数の低下'], ['spinDown', '全域停電'], ['lights', '町の灯り']];

// ---- 1.8.0 史実モードと自由モード：経営のパネルで切り替える。時代・技術・研究所・指令所は系統ごと、学習とコインは共通 ----
function modeHtml(g) {
  if (DEV.tut || DEV.demo) return '';
  const m = Gm.modeOf(g);
  const btn = (k) => `<button class="btn small ${m === k ? 'on' : ''}" data-gmode="${k}">${Gm.MODES[k].name}</button>`;
  const other = DEV.on ? true : !!A.S.gridOther;
  return `<div class="gseg gmodeseg">${btn('history')}${btn('free')}</div>
    <p class="small">${m === 'history' ? '史実モード：日本の電気の歴史をたどるミッションがある（一覧の「ミッション」）。' : '自由モード：ミッションはなく、開いた設備をどこに・どうつないでもよい。'}学習のレベル・定着・設計図・コインの財布は両方で共通。時代・技術の研究・性能の上乗せ・研究所・指令所は系統ごと。${DEV.on ? '開発者の系統のモードを切り替える（系統はそのまま）。' : other ? '切り替えると、今の系統を保存してから、もう一方の系統を開く（開いていない側は進まない）。' : '自由モードは、まだ始めていない（史実モードの系統はそのまま残る）。'}</p>`;
}

async function switchMode(mode) {
  const { S } = A;
  if (DEV.running) return A.toast('早送りの途中です');
  if (DEV.on) {
    if (Gm.modeOf(G()) === mode) return;
    G().mode = mode;
    await save();
    await screen();
    return band(`開発者の系統を${Gm.MODES[mode].name}にした`);
  }
  if ((S.gridMode || 'history') === mode) return;
  if (mode === 'free' && !S.gridOther) return freeStartDialog();
  await save();
  Dv.swapMode(S, mode);
  await openMode();
  band(`${Gm.MODES[mode].name}に切り替えた`);
}

// 切り替えたあと：保存して、開いた系統を前に閉じたときから進める（閉じていた分の計算。上限は現実の14日）
async function openMode() {
  U.lcCache = null;
  U.summary = null;
  U.B = null;
  U.sel = null;
  U.panel = null;
  U.townView = null;
  U.resultView = null;
  await Dv.saveModes(A.db, A.S);
  await screen(null, true);
}

// 自由モードを新しく始める：確認の文のあと、始める町を選ぶ（「別の地方から始める」と同じ画面）
function freeStartDialog() {
  sheet(
    `<h2>自由モードを始める</h2>
    ${pic('island', 'wide')}
    <p>自由モードを新しく始める。史実モードの系統はそのまま残る（いつでも経営のパネルから戻れる）。</p>
    <p class="small">学習のレベル・定着・設計図・コインの財布は共通。時代（明治前期から）・技術の研究・性能の上乗せ・研究所・指令所は系統ごと。ミッションはない。建てられるのは、今までどおり学習と研究で開いたものだけ。始める町を選ぶ：</p>
    ${startButtons('data-fstart')}`,
    ({ onAll, close }) =>
      onAll('[data-fstart]', 'click', async (e) => {
        const { S } = A;
        const now = Date.now();
        const start = e.currentTarget.dataset.fstart; // await の前に読む（await のあとは currentTarget が null）
        await save();
        Dv.swapMode(S, 'free', () => Gm.newJapan((now % 2147483647) | 0, now, start, { mode: 'free', perfMax: Gm.maxPerf(S.grid?.perfMax) }));
        close();
        await openMode();
        band(`自由モードを始めた（日本列島の${J.startOf(start)?.label || ''}から）`);
      }),
  );
}

// 1.6.0：始める町を選ぶボタン（史実の1行と「確かめた／未確認」。未確認の町は「年は未確認」とだけ出す）
function startButtons(attr) {
  return J.START_TOWNS.map((s) => `<button class="btn gwide gstartbtn" ${attr}="${s.id}"><b>${A.esc(s.label)}</b><small>${s.conf ? `${A.esc(s.fact)}（${A.esc(s.src)}）` : '開業の年は載せていません（出典で確かめきれていないため）'}</small></button>`).join('');
}

// 別の地方から始める（1.6.0）：日本列島の始める町を選ぶ。時代・技術・研究所・指令所は明治前期からリセット、学習・コインは残る
function islandDialog() {
  sheet(
    `<h2>別の地方から始める</h2>
    ${pic('island', 'wide')}
    <p class="small">日本列島の、始める町を選びます。明治前期の小さな発電所から、時代とともに建てられる範囲が広がります。時代も明治前期からになり、技術の研究・性能の上乗せ・研究所・指令所はリセットされます。学習のレベル・定着・設計図・コインの財布・記録は残ります。</p>
    <p class="warn small">いまの${Gm.isJapan(G()) ? '系統' : '島'}の設備と収益はなくなります（記録は残ります。使ったコインは戻りません）。</p>
    ${!DEV.on && A.S.gridOther ? `<p class="small">やり直すのは${Gm.MODES[Gm.modeOf(G())].name}の系統だけです（もう一方のモードの系統は変わりません）。</p>` : ''}
    ${startButtons('data-start')}`,
    ({ onAll, close }) =>
      onAll('[data-start]', 'click', async (e) => {
        const now = Date.now();
        store.setGrid(Gm.newIsland(G(), 'japan', now, (now % 2147483647) | 0, e.currentTarget.dataset.start));
        U.lcCache = null;
        U.summary = null;
        U.B = null;
        U.sel = null;
        U.townView = null;
        U.resultView = null;
        await save();
        close();
        screen(null);
        act('island', { terrain: 'japan', start: G().start });
        overlay('island', '別の地方から始めた', `${Gm.placeName(G())}。明治前期の小さな発電所から、もう一度。学習のレベル・定着・設計図・コインの財布は残した。`, [392, 523.3, 659.3]);
      }),
  );
}

// 経営再建：手放す設備を選ぶ（建設費の 30% が収益に戻る）か、借入れ
export function rebuildDialog() {
  const g = G(), lc = learningNow();
  seen('G21');
  const fc = Gm.loanForecast(g, lc);
  const fmtSigned = (v) => (v < -0.5 ? `<b class="gneg">−${yen(-v)}（赤字）</b>` : `<b>${v >= 0.5 ? '+' : ''}${yen(v)}</b>`);
  const items = [
    ...g.plants.map((p) => {
      const ps = fc.summary.plants?.[p.id];
      const info = ps ? ` ・ 直近7日の1日あたり：燃料費 ${yen(ps.fuel)}・売れた量 ${kwh(ps.sold)}` : '';
      return ['plant', p.id, `${Gm.PLANTS[p.type].short} ${kw(p.kw)}（${Gm.nodeOf(g, p.site).name}）`, Gm.removeBack(p), info];
    }),
    ...g.lines.map((l) => ['line', l.id, Gm.lineName(g, l), Gm.removeBack(l), '']),
    ...g.subs.map((x) => ['sub', x.id, `${Gm.nodeOf(g, x.town).name}の変圧器 ${x.mva} MVA`, Gm.removeBack(x), '']),
    ...(g.convs || []).map((x) => ['conv', x.id, `${Gm.nodeOf(g, x.town).name}の${Gm.CONVS[x.type].short} ${kw(x.kw)}`, Gm.removeBack(x), '']),
    ...(g.fcs || []).map((x) => ['fc', x.id, `${Gm.nodeOf(g, x.site).name}の${Gm.FCS[x.type].short} ${kw(x.kw)}`, Gm.removeBack(x), '']),
    ...(g.hvdcs || []).map((x) => ['hvdc', x.id, `${Gm.hvdcName(g, x)} ${kw(x.kw)}`, Gm.removeBack(x), '']),
    ...(g.labs || []).map((x) => ['lab', x.id, `${Gm.nodeOf(g, x.site).name}の${Gm.labName(g.era)}`, Gm.removeBack(x), '']),
  ];
  const forecastHtml =
    fc.summary.rev > 0 || fc.summary.expense > 0
      ? `<p class="small">いまの1日の収支（${fc.summary.estimated ? '1日の見込み' : '直近7日'}）：${fmtSigned(fc.curNet)} → 返済中は ${fmtSigned(fc.repayNet)}</p>
        ${fc.cantFinish ? `<p class="warn small"><b>今のままでは返し終わらず、約 ${fc.againDays}日でまた経営再建になる</b></p>` : fc.payDays ? `<p class="small">返し終える見込み：約 <b>${fc.payDays}日</b></p>` : ''}`
      : '';
  sheet(
    `<h2>経営再建</h2>
    ${pic('rebuild', 'wide')}
    <p>収益の残高がマイナスのまま3日たちました（いま <b class="gneg">${yen(g.yen)}</b>）。どちらかを選びます。時代・設計図・研究・これまでの記録は残ります。</p>
    <h3>借入れ</h3>
    <p class="small">いまのマイナス（${yen(fc.borrow)}）を借りて残高を 0 に戻す。借入れの残りに <b>${yen(fc.added)}</b>（×${Gm.DEBT_INTEREST}）を足し（合計 ${yen(fc.totalDebt)}）、残りが 0 になるまで収入の ${Math.round(Gm.DEBT_RATE * 100)}% を返済する（返済中は収益の使い道を使えない）。</p>
    ${forecastHtml}
    <button class="btn primary gwide" data-loan>借入れをする</button>
    <h3>設備を手放す</h3>
    <p class="small">選んだ設備の値打ちの 30% が収益に戻る。残高が 0 以上になれば再建は終わり。</p>
    ${items.map(([k, id, name, back, info]) => `<label class="row"><input type="checkbox" data-sell="${k}:${id}"><span>${A.esc(name)}<small>+${yen(back)}${A.esc(info)}</small></span></label>`).join('')}
    <button class="btn gwide" data-sellgo>選んだ設備を手放す</button>`,
    ({ dlg, onAll, close }) => {
      onAll('[data-loan]', 'click', async () => {
        const r = Gm.rebuildLoan(g);
        Gm.addReport(g, { title: '借入れをした', what: `残高を 0 に戻した。借入れの残り ${yen(r.debt)}（収入の ${Math.round(Gm.DEBT_RATE * 100)}% を残りが 0 になるまで返済）。`, units: [] });
        await save();
        close();
        screen();
        act('loan', r);
      });
      onAll('[data-sellgo]', 'click', async () => {
        const sel = [...dlg.querySelectorAll('[data-sell]:checked')].map((x) => x.dataset.sell.split(':'));
        if (!sel.length) return A.toast('手放す設備を選んでください');
        const back = Gm.rebuildSell(g, sel);
        Gm.addReport(g, { title: '設備を手放した', what: `${sel.length}件を手放し、${yen(back)} が収益に戻った。`, units: [] });
        await save();
        close();
        screen();
        act('sell', { count: sel.length, back });
        if (g.rebuild) A.toast('まだ残高がマイナスです');
      });
    },
  );
}
