// 動く系統の画面（1.14.5 で gridui.js から分けた）：前回からの結果・一覧・ミッション・答え合わせカード
// 運転パネルは gridrun.js、需給パネルは gridsupply.js、経営パネルは gridmanage.js へ分離。共有の状態（2つ以上のファイルが書き換える変数）は gridstate.js の U

import * as Gm from './grid.js';
import * as Mn from './gridmenu.js';
import * as J from './gridjapan.js';
import * as Ms from './gridmission.js';
import { U } from './gridstate.js';
import {
  A, detailOpen, DEV, drawPanel, eraName, G, gridState, kw, learningNow, live, onGrid,
  pct, pic, PIC, picSrc, save, seen, setPanel, timeLabel, tutOn, yen, yenShort,
} from './gridui.js';
import { act, band, drainAlerts, focusOn } from './gridfx.js';
import { goUnit, haulShort, lineFlowText, openSel, plantState, plantWhy, stateOf, unitButtons } from './gridsel.js';
import { bindOutlook, outlookHtml, removeDialog, sourcesSheet } from './griddetail.js';
import { incidentScreen, openConsultForTownFromGrid, openConsultFromGrid, openMotorFromGrid, tutEv } from './gridquiz.js';
import * as Eu from './grideconui.js';
import { cbOverHtml } from './gridcbui.js';
import { stabOverHtml } from './gridstabui.js';
import { openFreqOverlay } from './gridfreqfx.js';
import { chime } from './gridsnd.js';
import { howto } from './help.js';

let listTab = 'list'; // 1.8.0 一覧のパネルのタブ：list（一覧）／mission（ミッション。史実モードだけ）
// ---- 前回からの結果（開いたとき） ----
export function summaryPanel() {
  const s = U.summary;
  if (!s) return { title: '前回からの結果', html: '<p class="note">ありません</p>' };
  const days = s.hours / 24;
  const span = days >= 1 ? `ゲームの ${Math.round(days)}日` : `${s.hours}時間`;
  const bad = [s.blackH ? `全域停電 ${s.blackH}時間` : '', s.shedH ? `負荷遮断 ${s.shedH}時間` : '', s.badH ? `周波数・電圧の乱れ ${s.badH}時間` : ''].filter(Boolean);
  return {
    title: `前回からの結果（${span}）`,
    html: `<div class="gsum">
      <p class="spread"><span>利益</span><b class="${s.profit < 0 ? 'gneg' : ''}">${s.profit >= 0 ? '+' : ''}${yen(s.profit)}</b></p>
      <p class="small">売電 ${yen(s.rev)}${s.surplus ? ` ＋ 余った電気 ${yen(s.surplus)}` : ''} − 燃料 ${yen(s.fuel)} − 保守 ${yen(s.maint)} − 修理 ${yen(s.repair)}${s.loan ? ` − 返済 ${yen(s.loan)}` : ''}</p>
      <p class="small">届かなかった電力量 ${Math.round(s.unserved).toLocaleString('ja-JP')} kWh${bad.length ? ` ・ ${bad.join(' ・ ')}` : s.unserved < 1 ? ' ・ 停電なし' : ''}${s.apps ? ` ・ 新しい申し込み ${s.apps}件` : ''}</p>
      ${s.notes.length ? `<ul class="gnotes">${s.notes.map((n) => `<li>${A.esc(n)}</li>`).join('')}</ul>` : ''}
      ${waitingHtml(G())}
    </div>`,
    bind: ({ onAll }) => onAll('[data-golist2]', 'click', () => setPanel('list')),
  };
}
// 1.5.3：閉じていた間に起きた事故・続いている出来事は、演出ではなく前回からの結果に入れる
function waitingHtml(g) {
  const incs = g.incidents.map((i) => `<li class="gng">事故：${A.esc(Gm.INCIDENTS[i.key].title)}（対処待ち。あと ${Math.max(0, i.deadline - g.t)}時間）</li>`);
  const evs = g.events.filter((e) => e.until > g.t).map((e) => `<li>出来事：${A.esc(Gm.EVENTS[e.key].name)}（${A.esc(Gm.EVENTS[e.key].text)}。あと${Mn.hoursText(e.until - g.t)}）</li>`);
  for (const e of (g.townEv || []).filter((x) => Gm.townEvEnd(x) > g.t)) evs.push(`<li>出来事：${A.esc(Gm.nodeOf(g, e.town)?.name || '')}で${A.esc(Gm.TOWN_EVENTS[e.key].name)}（${A.esc(Gm.TOWN_EVENTS[e.key].fx)}）</li>`); // 1.31.0
  if (!incs.length && !evs.length) return '';
  return `<ul class="gnotes gwait">${incs.join('')}${evs.join('')}</ul>${incs.length ? '<button class="btn primary" data-golist2>一覧で対処を選ぶ</button>' : ''}`;
}

// ---- 運転のパネルは gridrun.js（1.24.0）へ分離 ----
export const kwh = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)} GWh` : v >= 1e3 ? `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)} MWh` : `${Math.round(v)} kWh`);

// 1.10.2 5.2：発電所の性能の単元と、石炭火力の燃料費・効率の1行（運び代倍率込み）
export function perfUnitsOf(lc, key) {
  return (lc.tables || Gm.gridTables(null)).perf[key] || Gm.PERF[key] || [];
}
function perfUnitLabel(lc, key) {
  const units = perfUnitsOf(lc, key);
  if (!DEV.demo && A.S.data) {
    const names = [...new Set(units.map((u) => A.shortName(A.unitName(u))).filter(Boolean))];
    if (names.length) return names.slice(0, 2).join('・');
  }
  return Gm.GATE_NAMES[key] || key;
}
export function plantFuelText(g, lc, p) {
  const D = Gm.PLANTS[p.type];
  if (!D.coal) return '燃料なし';
  const fk = Gm.plantFuel(p);
  const fName = Gm.FUELS[fk]?.name || '石炭';
  const eff = Gm.plantEff(p, lc, g);
  const cost = Gm.fuelPrice(g, g.t, p.site, fk, p) / eff;
  const haul = Gm.isJapan(g) && Gm.FUELS[fk]?.haul ? `・運び代 ${haulShort(g, p.site)}` : '';
  return `燃料費（${fName}） ${cost.toFixed(1)} 円/kWh（効率 ${(eff * 100).toFixed(1)}%${haul}。${A.esc(perfUnitLabel(lc, D.perf))}の定着で最大 ${(Gm.plantTop(p) * 100).toFixed(1).replace(/\.0$/, '')}%）`;
}
// 1.12.1 運転・収支パネルに料金（売値）を並べて、燃料費（円/kWh）と比べられるようにする
export function tariffLineHtml(g) {
  const list = Object.entries(Gm.LOADS)
    .filter(([k, D]) => D.era <= g.era || g.loads.some((l) => l.type === k))
    .map(([, D]) => `${D.name} ${D.rate}`)
    .join('・');
  return `<p class="small">料金（売値）：${list} 円/kWh${Gm.evOn(g, 'priceWar') ? '（値下げ競争中は 2 割引き）' : ''}</p>`;
}

// 1.8.1 町の詳細から、その町の申し込みのカードへ
export function goApp(appId) {
  listTab = 'list';
  const a = G()?.apps?.find((x) => x.id === appId);
  if (a) {
    detailOpen.add('list-init');
    detailOpen.add(`list-${Gm.inferAppKind(G(), a)}`);
  }
  setPanel('list');
  const el = document.querySelector(`[data-sbody] [data-appcard="${appId}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'start' });
  el.classList.add('gflash');
  setTimeout(() => el.classList.remove('gflash'), 1600);
}

const APP_KINDS = [
  { key: 'grow', name: '町の伸び', note: 'もう電気が届いている町の需要が少しずつ増える。同じ町なら 1 件にまとまる' },
  { key: 'new', name: '新しい町', note: 'まだ線が届いていない町から。受けるには線と変圧器が要る。近い町ほど届きやすい' },
  { key: 'big', name: '大口', note: '工場・電鉄などの大きな需要。発電所や変換所から建てることが多い' },
];
const APP_SHORT = { lamp: '電灯', home: '住宅', shop: '動力', factory: '工場', tram: '電鉄', cool: '冷房' };
const ST_KEY = [
  ['full', '全力'], ['run', '調整運転'], ['min', '最低出力'], ['start', '起動中'], ['wait', '待機'],
  ['idle', '休止'], ['down', '故障'], ['build', '工事中'], ['insp', '定期検査'], ['pump', 'くみ上げ'],
];
const listSec = (key, label, v, body, { vcls = '', count = null } = {}) =>
  `<details class="gdsec" data-dsec="${key}"${detailOpen.has(key) ? ' open' : ''}><summary>${label}${count != null ? ` <span class="cnt">${count}</span>` : ''}<span class="v${vcls ? ` ${vcls}` : ''}">${v}</span></summary><div class="in">${body}</div></details>`;

function plantStatusBadge(g, lc, p) {
  return Gm.plantStatus(g, lc, p);
}

function utilBadge(util, build, down) {
  if (build) return { cls: 'build', label: '工事中', bar: false, over: false };
  if (down) return { cls: 'down', label: '故障', bar: false, over: false };
  if (util > 1) return { cls: 'down', label: '過負荷', bar: true, over: true };
  if (util >= 0.7) return { cls: 'warn', label: '混み気味', bar: true, over: false };
  if (util > 0.005) return { cls: 'run', label: '送電中', bar: true, over: false };
  return { cls: 'wait', label: '流れなし', bar: true, over: false };
}

function eqRowHtml(attr, badge, titleHtml, subHtml, util = 0) {
  const barCls = badge.over ? 'ng' : util >= 0.7 ? 'full' : '';
  const barHtml = badge.bar === true
    ? `<div class="eqbar"><i${barCls ? ` class="${barCls}"` : ''} style="width:${Math.min(100, Math.max(0, util * 100)).toFixed(1)}%"></i></div>`
    : typeof badge.bar === 'number'
      ? `<div class="eqbar"><i${badge.cls === 'full' ? ' class="full"' : ''} style="width:${badge.bar.toFixed(1)}%"></i></div>`
      : '';
  return `<button class="eqrow" ${attr}><span class="st st-${badge.cls}">${badge.label}</span><span class="mid"><b>${titleHtml}</b><small>${subHtml}</small>${barHtml}</span><span class="go">›</span></button>`;
}

// ---- 一覧のパネル：事故・申し込み・発電所と線の一覧・報告書 ----
export function listPanel(g, lc) {
  const t = g.t;
  if (!detailOpen.has('list-init')) {
    detailOpen.add('list-init');
    detailOpen.add('list-grow');
    detailOpen.add('list-new');
    detailOpen.add('list-big');
    detailOpen.add('list-plants');
    detailOpen.add('list-lines');
  }
  if (g.incidents.length > 0 && !detailOpen.has('list-inc-closed')) detailOpen.add('list-inc');

  // 1.8.0 史実モード：一覧のパネルに「ミッション」のタブ
  const mOn = Gm.missionsOn(g);
  if (!mOn) listTab = 'list';
  const left = mOn ? Ms.MISSIONS.filter((m) => Gm.missionOpen(g, m) && !Gm.missionDone(g, m.id)).length : 0;
  const tabs = mOn ? `<div class="gseg gltabs">${[['list', '一覧'], ['mission', `ミッション${left ? `（${left}）` : ''}`]].map(([k, n]) => `<button class="btn small ${listTab === k ? 'on' : ''}" data-ltab="${k}">${n}</button>`).join('')}</div>` : '';
  const bindTabs = (onAll) => onAll('[data-ltab]', 'click', (e) => {
    listTab = e.currentTarget.dataset.ltab;
    drawPanel();
  });
  if (listTab === 'mission') {
    const body = missionsHtml(g);
    return {
      title: '一覧',
      html: `${tabs}${body}`,
      bind: ({ onAll }) => {
        bindTabs(onAll);
        onAll('[data-mcard]', 'click', (e) => missionCard(e.currentTarget.dataset.mcard));
        onAll('[data-sources]', 'click', sourcesSheet);
      },
    };
  }

  // 1. 事故
  const incs = g.incidents.map((i) => `<div class="gitem"><p class="spread"><b>${A.esc(Gm.INCIDENTS[i.key].title)}</b><small>あと ${Math.max(0, i.deadline - t)}時間</small></p><p class="small">${A.esc(i.what || '')}</p><button class="btn primary" data-inc="${i.id}">対処を選ぶ</button></div>`).join('');
  const incBody = `${incs || '<p class="note">いまはありません</p>'}<p class="small secnote" style="margin-top:6px">正しく対処すると被害が小さく、誤ると大きくなります。ゲームの1日（現実の1時間）答えなければ、標準の被害で片づきます。</p>${howto('inc')}`;
  const incSec = listSec('list-inc', '事故', `対処待ち ${g.incidents.length}／最大 ${Gm.MAX_INCIDENTS}件`, incBody, { vcls: g.incidents.length ? 'ng' : '' });

  // 2. 接続の申し込み
  const capBase = Gm.appCapBase(g);
  const capN = Gm.appCap(g, lc);
  const ecList = Gm.econSummary(g, '7d');
  const fuelPerKwhNow = ecList.served > 1e-6 ? `${ecList.fuelPerKwh.toFixed(1)} 円` : '—';
  const war = Gm.evOn(g, 'priceWar', t) ? 0.8 : 1;
  const assessed = g.apps.map((a) => ({ a, kind: Gm.inferAppKind(g, a), as: Gm.assessApp(g, lc, a.id) }));
  const totAppKw = g.apps.reduce((s, a) => s + a.kw, 0);
  const quickItems = assessed.filter((x) => x.as.ease === 1);
  const quickKw = quickItems.reduce((s, x) => s + x.a.kw, 0);
  const appChips = `<div class="gschips">
    <span class="gschip">申し込み <b>${g.apps.length}／${capN}件</b></span>
    <span class="gschip">合計 <b>${kw(totAppKw)}</b></span>
    <span class="gschip ok">すぐ受けられる <b>${quickItems.length}件・${kw(quickKw)}</b></span>
  </div>
  <p class="gssub">枠は時代の ${capBase}件＋定着 ${Gm.APP_CAP_STEP} 問ごとに 1 件（最大 +${Gm.APP_CAP_BONUS_MAX}）。保留しても不利にはなりません（枠がいっぱいのときは、古い保留から取り下げられます）</p>`;

  const appCardHtml = ({ a, as }) => {
    const p = as.p;
    const n = Gm.nodeOf(g, a.town);
    if (PIC[`load_${a.type}`]) seen(PIC[`load_${a.type}`]);
    const types = Array.isArray(a.types) && a.types.length ? a.types : [a.type];
    const tn = types.map((tp) => Gm.LOADS[tp]?.name || tp).join('・');
    const rate = (Gm.LOADS[a.type].rate * war).toFixed(1).replace(/\.0$/, '');
    const est = as.work.cost != null
      ? `${as.work.yen > 0 ? `約 ${yenShort(as.work.yen)} ＋ ` : ''}${A.num(as.work.cost)} コイン${as.work.hours > 0 ? `・工期 ${Mn.hoursText(as.work.hours)}` : ''}`
      : '';
    const marginStr = !p.net ? '道をつなぐと計算できる' : p.cap < p.load - 0.5 ? `不足 −${kw(p.load - p.cap)}` : `ピークの余裕 ${pct(p.margin)}`;
    const warn = [
      !p.reach ? (p.tramWhy ? Gm.whyText(g, p.tramWhy) : p.net ? '今の設備では電気が足りない（受けると停電する）' : '電気が届く道がない（線・変電所がつながっていない）') : '',
      p.reach && p.margin < g.reserve ? `供給の余裕が小さい（${pct(p.margin)}）` : '',
      p.line > 1 ? `線の使用率 ${pct(p.line)}` : '',
      p.sub > 1 ? `変圧器の使用率 ${pct(p.sub)}` : '',
      p.conv > 1 ? `変換所の使用率 ${pct(p.conv)}` : '',
    ].filter(Boolean);
    const subKey = `list-app-${a.id}`;
    return `<div class="gapp" data-appcard="${a.id}">
      <div class="gaphead">
        <span class="gapico k-${a.type}">${APP_SHORT[a.type] || '需要'}</span>
        <span class="nm"><b>${A.esc(n.name)}</b><small>${A.esc(tn)}${a.times > 1 ? ` ・ ${a.times}回分の伸びをまとめた` : ''} ・ 売値 ${rate} 円/kWh</small></span>
        <span class="kwv">${kw(a.kw)}</span>
      </div>
      <span class="ease e${as.ease}">${A.esc(as.badge)}</span>
      <div class="gapcmp">${as.cmpLines.map((ln) => `<p class="small">${A.esc(ln)}</p>`).join('')}</div>
      <p class="need"><b>受けるには：</b>${A.esc(as.work.text)}${est ? `<br><small class="note">見積もり（目安） ${A.esc(est)}</small>` : ''}</p>
      <p class="gain">受けると：売上 +${yenShort(as.revPerDay)}/日 ・ ${A.esc(marginStr)}</p>
      <details class="gsub" data-dsec="${subKey}"${detailOpen.has(subKey) ? ' open' : ''}><summary>くわしく<span class="v">24時間の見込み・燃料費</span></summary>
        <p class="small">売値 ${rate} 円/kWh（${Gm.LOADS[a.type].name}）${a.type === 'tram' ? ` ・ ${Gm.tramVolt(g)}（変換所が要る）` : ''}・いまの燃料費は売れた 1 kWh あたり ${fuelPerKwhNow}</p>
        ${Eu.appMarginalHtml(g, lc, a.id)}
        <p class="small">受けたときの見込み（${p.hour}時ごろのピーク）：供給の余裕 ${pct(p.margin)} ・ 線の使用率 最大 ${pct(p.line)}${p.sub ? ` ・ 変圧器 ${pct(p.sub)}` : ''}${p.conv ? ` ・ 変換所 ${pct(p.conv)}` : ''}${Gm.LOADS[a.type].pf < 1 ? ' ・ 力率 0.75（受けたあと、町の建設から進相コンデンサで直せる）' : ''}</p>
        ${warn.length ? `<p class="warn small">${warn.join(' ・ ')}</p>` : ''}
        ${outlookHtml(g, lc, a.town, [a.id], true)}
      </details>
      <div class="gapbtns">
        <button class="btn primary small" data-accept="${a.id}">受ける</button>
        ${as.ease > 1 ? `<button class="btn small" data-fixmap="${a.town}">地図で建てる場所を見る</button>` : ''}
        ${a.held ? '<span class="tag">保留中</span>' : `<button class="btn small" data-hold="${a.id}">保留</button>`}
      </div>
    </div>`;
  };

  const appSections = APP_KINDS.map((K) => {
    const list = assessed
      .filter((x) => x.kind === K.key)
      .sort((x, y) => x.as.sortKey - y.as.sortKey || x.a.at - y.a.at);
    const sumKw = list.reduce((s, x) => s + x.a.kw, 0);
    const quickN = list.filter((x) => x.as.ease === 1).length;
    const body = `<p class="secnote">${K.note}</p>${list.map(appCardHtml).join('') || '<p class="note">いまはありません</p>'}`;
    return listSec(`list-${K.key}`, K.name, `${kw(sumKw)}${quickN ? ` ・ すぐ ${quickN}件` : ''}`, body, { count: list.length });
  }).join('');

  const emptyAppNote = !g.apps.length
    ? `<p class="note">${Gm.overview(g, lc).accepted >= Gm.gridDmax(g, lc) - 1 ? '需要の上限に達しています。レベルと定着が増えると、また届きます' : 'いまはありません（1日に1件ほど届きます）'}</p>`
    : '';

  // 3. 発電所
  const order = [...g.plants.filter((p) => Gm.isInv(p.type)), ...g.priority.map((id) => g.plants.find((p) => p.id === id)).filter(Boolean)]; // 1.54.0 太陽光・風力は優先順位の一覧にない
  let fullCount = 0;
  const plantRows = order.map((p) => {
    const b = plantStatusBadge(g, lc, p);
    if (b.cls === 'full') fullCount++;
    const title = `${Gm.PLANTS[p.type].short} ${kw(p.kw)}${p.proto ? '（試作）' : ''}`;
    const sub = `${A.esc(Gm.nodeOf(g, p.site).name)} ・ ${A.esc(plantState(g, p))}${Gm.isJapan(g) && Gm.PLANTS[p.type].coal ? ` ・ 燃料費 ${haulShort(g, p.site)}` : ''}`;
    return eqRowHtml(`data-gonode="${p.site}"`, b, title, sub, 0);
  }).join('');
  const plantKey = `<p class="stkey">${ST_KEY.map(([k, lb]) => `<span class="st st-${k}">${lb}</span>`).join('')}</p>`;
  const plantBody = order.length ? `${plantKey}${plantRows}` : '<p class="note">ありません</p>';
  const plantSec = listSec('list-plants', '発電所', `${order.length}か所${fullCount ? ` ・ 全力 ${fullCount}` : ''}`, plantBody);

  // 4. 送電線・配電線・変電所・変換所
  let overCount = 0;
  const lineRows = g.lines.map((l) => {
    const util = g.last?.lines[l.id]?.util || 0;
    const down = l.hzTrip || l.downUntil > t || Gm.lineCircuits(l, t) <= 0;
    const b = utilBadge(util, l.readyAt > t, down);
    if (b.over) overCount++;
    const st = lineFlowText(g, l, t);
    const sub = `${l.km.toFixed(1)} km・${l.n}回線${l.cAdd?.length ? `（+${l.cAdd.length}増設工事中）` : ''} ・ ${st !== '送電中' ? st : `使用率 ${pct(util)}`}`;
    return eqRowHtml(`data-goline="${l.id}"`, b, A.esc(Gm.lineName(g, l)), A.esc(sub), util);
  }).join('');
  const subRows = g.subs.map((x) => {
    const util = g.last?.subs[x.town] || 0;
    const b = utilBadge(util, x.readyAt > t, x.downUntil > t);
    if (b.over) overCount++;
    const sub = stateOf(x, t) || `使用率 ${pct(util)}`;
    return eqRowHtml(`data-gonode="${x.town}"`, b, `${A.esc(Gm.nodeOf(g, x.town).name)}の変圧器 ${x.mva} MVA`, A.esc(sub), util);
  }).join('');
  const convRows = (g.convs || []).map((x) => {
    const util = g.last?.convs?.[x.town] || 0;
    const b = utilBadge(util, x.readyAt > t, x.downUntil > t);
    if (b.over) overCount++;
    const sub = stateOf(x, t) || `使用率 ${pct(util)}`;
    return eqRowHtml(`data-gonode="${x.town}"`, b, `${A.esc(Gm.nodeOf(g, x.town).name)}の${Gm.CONVS[x.type].short} ${kw(x.kw)}`, A.esc(sub), util);
  }).join('');
  const fcRows = (g.fcs || []).map((x) => {
    const fl = g.last?.fcs?.[x.site];
    const util = fl?.util ?? (fl?.totalKw > 0.5 && x.kw > 0 ? fl.totalKw / x.kw : 0);
    const b = utilBadge(util, x.readyAt > t, x.downUntil > t);
    if (b.over) overCount++;
    const st = x.downUntil > t && x.downWhy ? `${x.downWhy}で停止（あと ${Math.max(1, x.downUntil - t)}時間）` : stateOf(x, t) || (fl?.totalKw > 0.5 ? `${fl.dir === '50to60' ? '50→60' : '60→50'} ${kw(fl.totalKw)}` : '待機');
    return eqRowHtml(`data-gonode="${x.site}"`, b, `${A.esc(Gm.nodeOf(g, x.site).name)}の${Gm.FCS[x.type].short} ${kw(x.kw)}`, A.esc(st), util);
  }).join('');
  const hvdcRows = (g.hvdcs || []).map((x) => {
    const fl = g.last?.hvdcs?.[x.id];
    const util = fl?.util ?? (fl?.totalKw > 0.5 && x.kw > 0 ? fl.totalKw / x.kw : 0);
    const b = utilBadge(util, x.readyAt > t, x.downUntil > t);
    if (b.over) overCount++;
    const nA = Gm.nodeOf(g, x.a)?.name || x.a, nB = Gm.nodeOf(g, x.b)?.name || x.b;
    const st = x.downUntil > t && x.downWhy ? `${x.downWhy}で停止（あと ${Mn.hoursText(Math.max(1, x.downUntil - t))}）` : stateOf(x, t) || (fl?.totalKw > 0.5 ? `${fl.dir === 'b2a' ? `${nB}→${nA}` : `${nA}→${nB}`} ${kw(fl.totalKw)}` : fl?.status === 'sameNet' ? '同じ網' : fl?.status === 'blackout' ? '片側停電' : '待機');
    return eqRowHtml(`data-gohvdc="${x.id}"`, b, `${A.esc(Gm.hvdcName(g, x))} ${kw(x.kw)}`, `${x.km.toFixed(1)} km ・ ${A.esc(st)}`, util);
  }).join('');
  const eqTotal = g.lines.length + g.subs.length + (g.convs || []).length + (g.fcs || []).length + (g.hvdcs || []).length;
  const lineSec = listSec(
    'list-lines',
    '送電線・配電線・変電所・変換所',
    `${eqTotal}${overCount ? ` ・ 過負荷 ${overCount}` : ''}`,
    cbOverHtml(g) + stabOverHtml(g) + lineRows + subRows + convRows + fcRows + hvdcRows || '<p class="note">まだありません（建設から建てます）</p>',
    { vcls: overCount ? 'ng' : '' },
  );

  // 5. 報告書
  const reports = g.reports
    .slice(0, 15)
    .map((r) => {
      const canC = r.consultTown && (g.era || 1) >= Gm.MACH_MIN_ERA && g.loads.some((l) => l.town === r.consultTown && l.type === 'factory');
      const fqRec = r.fqAt != null ? (g.fqLog || []).find((e) => e.t === r.fqAt && (!r.fqMain || e.main === r.fqMain)) : null;
      const btns = `${r.motorTown ? `<button class="btn small primary" data-gomotor="${A.esc(r.motorTown)}">拡大図で見る</button>` : ''}${canC ? `<button class="btn small${r.motorTown ? '' : ' primary'}" data-goconsult="${A.esc(r.consultTown)}">この工場の相談に行く</button>` : ''}${fqRec ? `<button class="btn small" data-fqrep="${r.fqAt}:${A.esc(r.fqMain || '')}">事故の瞬間を見る（再現）</button>` : ''}`;
      return `<div class="gitem grep${r.ok === true ? ' ok' : r.ok === false ? ' ng' : ''}"><p class="spread"><b>${A.esc(r.title)}</b><small>${timeLabel({ t: r.t })}</small></p><p class="small">${A.esc(r.what)}${r.why ? `<br>なぜ：${A.esc(r.why)}` : ''}</p>${btns ? `<p class="gincbtns">${btns}</p>` : ''}${r.goSupply ? '<p><button class="btn small" data-gosupply>需給を見る</button></p>' : ''}${unitButtons(r.units || [])}</div>`;
    })
    .join('');
  const reportSec = listSec('list-reports', '報告書', `${g.reports.length}件`, reports || '<p class="note">まだありません</p>');

  return {
    title: '一覧',
    html: `${tabs}${appChips}${incSec}<h3 class="glist-h">接続の申し込み</h3>${howto('app')}${emptyAppNote}${appSections}${plantSec}${lineSec}${reportSec}`,
    bind: ({ onAll, g: gg }) => {
      bindTabs(onAll);
      const sb = document.querySelector('[data-sbody]');
      sb?.querySelectorAll('[data-dsec]').forEach((d) =>
        d.addEventListener('toggle', () => {
          const k = d.dataset.dsec;
          if (d.open) {
            detailOpen.add(k);
            if (k === 'list-inc') detailOpen.delete('list-inc-closed');
            if (d.querySelector('[data-fc] .note')) bindOutlook(sb);
          } else {
            detailOpen.delete(k);
            if (k === 'list-inc') detailOpen.add('list-inc-closed');
          }
        }),
      );
      onAll('[data-inc]', 'click', (e) => incidentScreen(e.currentTarget.dataset.inc));
      onAll('[data-accept]', 'click', async (e) => {
        const a = gg.apps.find((x) => x.id === e.currentTarget.dataset.accept);
        const as = tutOn() ? null : Gm.assessApp(gg, learningNow(), a.id); // 1.66.0 まだ届かないときは、次にすることを出す
        Gm.acceptApp(gg, a.id);
        const ask = a.type === 'factory' ? Gm.askForTown(gg, a.town) : null;
        const tf = a.type === 'tram' && Gm.isJapan(gg) ? J.tramFactOf(a.town) : null;
        if (tf && !DEV.tut && !DEV.demo) Mn.recordFact(gg, tf);
        await save();
        drawPanel(true);
        live();
        if (as?.ease > 1) act('accept', { ...a, need: as.badge }, { label: '地図で建てる場所を見る', onClick: () => focusOn('node', a.town, false) });
        else act('accept', a);
        if (ask?.at === gg.t && ask?.trigger === 'app') band(`${Gm.nodeOf(gg, a.town).name}の工場から相談が届いた`, { label: '相談を見る', onClick: () => openConsultFromGrid(ask.id) });
        const tAsk = a.type === 'tram' ? Gm.trainAskForTown(gg, a.town) : null; // 1.29.0
        if (tAsk?.at === gg.t && tAsk?.trigger === 'app') band(`${Gm.nodeOf(gg, a.town).name}の電鉄から相談が届いた（新しい電車の制御装置）`, { label: '相談を見る', onClick: () => openConsultFromGrid(tAsk.id) });
        const lAsk = a.type === 'lamp' ? Gm.lightAskForTown(gg, a.town) : null; // 1.32.0
        const dAsk = a.type === 'factory' ? Gm.driveAskForTown(gg, a.town) : null; // 1.34.0
        if (dAsk?.at === gg.t && dAsk?.trigger === 'app') band(`${Gm.nodeOf(gg, a.town).name}の製紙工場から相談が届いた（抄紙機の駆動）`, { label: '相談を見る', onClick: () => openConsultFromGrid(dAsk.id) });
        const cAsk = a.type === 'factory' ? Gm.cellAskForTown(gg, a.town) : null; // 1.53.0
        if (cAsk?.at === gg.t && cAsk?.trigger === 'app') band(`${Gm.nodeOf(gg, a.town).name}の肥料工場から相談が届いた（水の電気分解）`, { label: '相談を見る', onClick: () => openConsultFromGrid(cAsk.id) });
        const hAsk = a.type === 'factory' ? Gm.hotAskForTown(gg, a.town) : null; // 1.55.0
        if (hAsk?.at === gg.t && hAsk?.trigger === 'app') band(`${Gm.nodeOf(gg, a.town).name}の染物工場から相談が届いた（染めに使う湯）`, { label: '相談を見る', onClick: () => openConsultFromGrid(hAsk.id) });
        const eAsk = a.type === 'shop' ? Gm.liftAskForTown(gg, a.town) : null; // 1.70.0
        if (eAsk?.at === gg.t && eAsk?.trigger === 'app') band(`${Gm.nodeOf(gg, a.town).name}のビルから相談が届いた（エレベーター）`, { label: '相談を見る', onClick: () => openConsultFromGrid(eAsk.id) });
        if (lAsk?.at === gg.t && lAsk?.trigger === 'app') band(`${Gm.nodeOf(gg, a.town).name}の商店街から相談が届いた（売り場の照明）`, { label: '相談を見る', onClick: () => openConsultFromGrid(lAsk.id) });
        if (tf) band(J.factText(tf));
        tutEv('app:accept');
      });
      // 保留：申し込みは残す（いつでも受けられる）。印を付けて、下に回すだけ
      onAll('[data-hold]', 'click', async (e) => {
        const a = gg.apps.find((x) => x.id === e.currentTarget.dataset.hold);
        a.held = true;
        gg.apps = [...gg.apps.filter((x) => !x.held), ...gg.apps.filter((x) => x.held)];
        await save();
        drawPanel(true);
        act('hold', a);
      });
      onAll('[data-gonode]', 'click', (e) => (setPanel(null), openSel('node', e.currentTarget.dataset.gonode, true)));
      onAll('[data-goline]', 'click', (e) => (setPanel(null), openSel('line', e.currentTarget.dataset.goline, true)));
      onAll('[data-gohvdc]', 'click', (e) => (setPanel(null), openSel('hvdc', e.currentTarget.dataset.gohvdc, true)));
      onAll('[data-gomotor]', 'click', (e) => openMotorFromGrid(e.currentTarget.dataset.gomotor, 'start'));
      onAll('[data-goconsult]', 'click', (e) => openConsultForTownFromGrid(e.currentTarget.dataset.goconsult, 'motor'));
      onAll('[data-fqrep]', 'click', (e) => {
        const [tStr, main] = e.currentTarget.dataset.fqrep.split(':');
        const tNum = Number(tStr);
        const rec = (G().fqLog || []).find((x) => x.t === tNum && (!main || x.main === main));
        if (!rec) return A.toast('この事故の記録は古くなって消えました');
        openFreqOverlay(G(), learningNow(), {
          tab: 'trip',
          rec,
          unitButtons,
          onUnit: goUnit,
          esc: A.esc,
          timeLabel: (tt) => timeLabel({ t: tt }),
        });
      });
      onAll('[data-gosupply]', 'click', () => setPanel('supply'));
    },
  };
}

// ---- 1.8.0 史実モードのミッション：一覧のタブ・答え合わせのカード ----
function missionsHtml(g) {
  const open = Ms.MISSIONS.filter((m) => Gm.missionOpen(g, m));
  const todo = open.filter((m) => !Gm.missionDone(g, m.id));
  const done = open.filter((m) => Gm.missionDone(g, m.id));
  const later = Ms.MISSIONS.filter((m) => !Gm.missionOpen(g, m));
  const row = (m) => `<div class="gitem gmission"><p class="spread gmheadrow"><span class="gappname">${PIC[m.id] ? pic(m.id, 'mini gmpic') : ''}<b>${A.esc(m.name)}</b></span><small>${eraName(m.era)}${m.level ? `（Lv${m.level}）` : ''}</small></p>
    <p class="small">${A.esc(m.goal)}</p>
    <p class="small gmprog">進み具合：${A.esc(Gm.missionProgress(g, m))}</p>
    <p class="small gmhint">ヒント：${A.esc(m.hint)}</p>
    ${unitButtons(m.units)}</div>`;
  const drow = (m) => `<button class="gitem grow2 gmdone" data-mcard="${m.id}"><span class="gappname">${PIC[m.id] ? pic(m.id, 'mini gmpic') : ''}<span><b>✓ ${A.esc(m.name)}</b><small>${A.esc(doneWhen(g, m.id))} ・ 答え合わせを見る</small></span></span><span class="go">›</span></button>`;
  return `<p class="small">史実モードのミッション：日本の電気の歴史の大事なところを、自分の系統でたどる。時代が進む条件ではない（いつでも続きができる）。判定はゲームの1日（0時）に、前の日の結果で。達成すると答え合わせ（史実）と、ご褒美の収益（直近 7 日の売電の平均の 5 日分）。</p>
    <h3>ミッション（${todo.length}）</h3>${todo.map(row).join('') || '<p class="note">いま出ているミッションは、すべて達成した</p>'}
    ${later.length ? `<p class="small">これからの時代に出るミッション：${later.length}</p>` : ''}
    ${done.length ? `<h3>達成した（${done.length}）</h3>${done.map(drow).join('')}` : ''}
    <p class="small"><button class="link" data-sources>出典の一覧</button></p>`;
}
const doneWhen = (g, id) => {
  const d = g.missions?.done?.[id];
  return d ? `ゲームの ${Gm.yearOf(d.t) + 1}年目・${eraName(d.era || 1)}に達成` : '';
};
// 答え合わせのカード（地図に重ねる半透明のカード）：史実の年・内容・出典・確かめたかどうか・物理の説明
function missionCard(id) {
  const g = G(), m = Ms.missionOf(id);
  const mid = document.querySelector('[data-mid]');
  if (!m || !mid) return;
  const a = Ms.answerOf(m, g);
  const d = g.missions?.done?.[id];
  mid.querySelector('.gmcard')?.remove();
  const el = document.createElement('div');
  el.className = 'gmcard';
  el.setAttribute('role', 'dialog');
  const mpic = PIC[m.id] && picSrc(PIC[m.id]) ? `<div class="gmcardpic">${pic(m.id, 'wide')}</div>` : '';
  if (PIC[m.id]) seen(PIC[m.id]);
  el.innerHTML = `<div class="gmcardin">
    ${mpic}
    <p class="gmhead">${d ? 'ミッション達成 ・ 答え合わせ' : '答え合わせ'}</p>
    <h2>${A.esc(m.name)}</h2>
    ${a.year ? `<p class="gmyear">史実 ${a.year}年</p>` : a.physics ? '<p class="gmyear">物理</p>' : ''}
    <p>${A.esc(a.text)}</p>
    ${a.extra ? `<p class="gmextra">${A.esc(a.extra)}</p>` : ''}
    <p class="small">出典 ${A.esc(a.src)}${J.confTail(a.conf)}${a.physics ? ' ・ 物理の説明つき' : ''} <button class="link" data-sources>出典の一覧</button></p>
    ${d ? `<p class="small">${A.esc(doneWhen(g, id))}${d.reward ? ` ・ ご褒美 収益 +${yen(d.reward)}` : ''}</p>` : ''}
    ${unitButtons(m.units)}
    <button class="btn primary gwide" data-mclose>閉じる</button></div>`;
  mid.append(el);
  el.querySelector('[data-mclose]').onclick = () => {
    el.remove();
    drainMissions();
    drainAlerts();
  };
  el.querySelector('[data-sources]').onclick = sourcesSheet;
  el.querySelectorAll('[data-unitgo]').forEach((b) => (b.onclick = () => goUnit(b.dataset.unitgo)));
  if (d) chime([[659.3, 0], [784, 0.1], [1046.5, 0.2]]);
}
// 新しく達成したミッション：したことの帯「ミッション達成：◯◯」と答え合わせのカード（1つずつ。演出・ほかのカードがあれば待つ）
export function drainMissions() {
  const g = G();
  const fresh = g?.missions?.fresh;
  if (!fresh?.length || !onGrid() || tutOn() || DEV.running || document.querySelector('.modal, .goverlay, .galert, .gtut, .gmcard')) return;
  const id = fresh.shift();
  if (!fresh.length) delete g.missions.fresh;
  const m = Ms.missionOf(id);
  if (m) {
    band(`ミッション達成：${m.name}`);
    missionCard(id);
  }
  save();
  if (U.panel?.startsWith('list')) drawPanel(true);
}
