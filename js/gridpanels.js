// 動く系統の画面（1.14.5 で gridui.js から分けた）：前回からの結果・運転・使用制限・需給・一覧・ミッション・収益の使い道・経営のパネル・史実モードと自由モード
// 共有の状態（2つ以上のファイルが書き換える変数）は gridstate.js の U

import * as Gm from './grid.js';
import * as Dv from './griddev.js';
import * as Mn from './gridmenu.js';
import * as Art from './gridart.js';
import * as Rc from './gridrec.js';
import * as J from './gridjapan.js';
import * as Ms from './gridmission.js';
import { U } from './gridstate.js';
import {
  A, albumSheet, bindVersion, detailOpen, DEV, devMode, drawPanel, eraName, G, gridState, kw, learningNow, learningReal, live, onGrid,
  overlay, pct, pic, PIC, picSrc, rec, save, screen, seen, setPanel, store, timeLabel, tutOn, versionHtml, yen, yenShort,
} from './gridui.js';
import {
  act, band, bindChips, chipsHtml, drainAlerts, focusOn, mapAnimOn, miniOn, netsHtml, nowSheet, setMapAnim, setMini, setTerrain, terrainOn,
} from './gridfx.js';
import { drawDetail, goUnit, haulShort, lineCircuitStatus, openSel, plantState, plantWhy, sheet, stateOf, unitButtons } from './gridsel.js';
import { bindOutlook, outlookHtml, removeDialog, sourcesSheet } from './griddetail.js';
import { incidentScreen, openConsultForTownFromGrid, openConsultFromGrid, openMotorFromGrid, startTutorial, tutEv } from './gridquiz.js';
import * as Eu from './grideconui.js';
import { openFreqOverlay } from './gridfreqfx.js';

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
      <p class="small">売電 ${yen(s.rev)} − 燃料 ${yen(s.fuel)} − 保守 ${yen(s.maint)} − 修理 ${yen(s.repair)}${s.loan ? ` − 返済 ${yen(s.loan)}` : ''}</p>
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
  if (!incs.length && !evs.length) return '';
  return `<ul class="gnotes gwait">${incs.join('')}${evs.join('')}</ul>${incs.length ? '<button class="btn primary" data-golist2>一覧で対処を選ぶ</button>' : ''}`;
}

// ---- 運転のパネル：給電の優先順位・予備力の目標・点検・燃料 ----
export function runPanel(g, lc) {
  const o = Gm.overview(g, lc);
  const order = g.priority.map((id) => g.plants.find((p) => p.id === id)).filter(Boolean);
  const plants = order
    .map((p, i) => {
      const D = Gm.PLANTS[p.type];
      const fk = D.fuel || 'coal';
      const fName = Gm.FUELS[fk]?.name || '石炭';
      const haul = Gm.isJapan(g) && Gm.FUELS[fk]?.haul ? `（運び代 ${haulShort(g, p.site)}）` : '';
      const scStr = D.ac && D.coal && D.start > 0 ? ` ・ 起動費 ${yen(Gm.plantStartCost(g, lc, p))}` : '';
      const cost = D.coal ? `${fName} 定格で ${(Gm.fuelPrice(g, g.t, p.site, fk) / Gm.plantEff(p, lc, g)).toFixed(1)} 円/kWh${haul}${scStr}` : '燃料なし';
      const tag = Eu.plantRunTagHtml(g, p);
      return `<div class="gitem gplant"><span class="gord"><button class="btn small" data-up="${p.id}" ${i === 0 || !lc.gate.econ ? 'disabled' : ''} aria-label="上へ">▲</button><b>${i + 1}</b><button class="btn small" data-down="${p.id}" ${i === order.length - 1 || !lc.gate.econ ? 'disabled' : ''} aria-label="下へ">▼</button></span>
        <span class="gpl"><b>${D.short} ${kw(p.kw)}${p.proto ? '（試作）' : ''}</b>${tag ? ` ${tag}` : ''}<small>${A.esc(Gm.nodeOf(g, p.site).name)} ・ ${plantState(g, p)} ・ ${cost}${plantWhy(g, p) ? `<br>${A.esc(plantWhy(g, p))}` : ''}</small>
        <span><button class="btn small" data-idle="${p.id}">${p.idle ? '休止をやめる' : '休止する'}</button><button class="btn small" data-rm="plant:${p.id}">撤去</button></span></span></div>`;
    })
    .join('');
  const ecRun = Gm.econSummary(g, '7d');
  const wasteByNet = new Map();
  for (const p of g.plants) {
    const w = ecRun.plants?.[p.id]?.waste || 0;
    if (w <= 0.5) continue;
    const netName = !Gm.PLANTS[p.type].ac ? '直流の網' : p.hz ? `${p.hz} Hz の網` : '交流の網';
    wasteByNet.set(netName, (wasteByNet.get(netName) || 0) + w);
  }
  const wasteLine = wasteByNet.size ? `<p class="small gneg">最低出力で捨てた分（直近7日の1日あたり）：${[...wasteByNet].map(([nm, v]) => `${nm} ${kwh(v)}/日`).join(' ・ ')}</p>` : '';
  const mNorm = Gm.dailyMaint(g, 'normal');
  const mDef = Gm.dailyMaint(g, 'defer');
  const oilShockOn = Gm.evOn(g, 'oilShock');
  return {
    title: '運転',
    html: `${oilShockOn ? `<div class="gev"><p class="gevrow">${pic('oilShock', 'mini')}<span><b>石油危機が起きている</b><small>${Gm.OILSHOCK_HINT}。</small></span></p>${unitButtons(Gm.OILSHOCK_UNITS)}</div>` : ''}
      ${Eu.runDispatchHtml(g, lc)}
      <h3>給電の優先順位</h3>
      <p class="small">番号の小さい順に使います。${lc.gate.econ ? '▲▼で並べ替え（燃料の安い順にすると得）' : '並べ替えは、電力系統工学「等増分燃料費」を1問正解すると使えます'}。直流の火力は、つないだ町の需要だけを先にまかないます。</p>
      ${tariffLineHtml(g)}
      ${!lc.gate.econ ? unitButtons((lc.tables || Gm.gridTables(null)).gate.econ) : ''}
      ${wasteLine}
      ${plants || '<p class="note">発電所がありません</p>'}
      ${restrictHtml(g)}
      <h3>予備力の目標</h3>
      <label class="row"><input type="range" min="0" max="30" step="1" value="${Math.round(g.reserve * 100)}" data-reserve><b data-rv>${pct(g.reserve)}</b></label>
      <p class="small">需要のこの割合だけ、発電機の出力に余裕を残す（多いほど安全だが、燃料費は上がる）。いまの目標 ${kw(o.reserveKw)}${lc.gate.rel ? ` ・ 最大の発電機1台分 ${kw(o.biggest)}` : ''}</p>
      <h3>点検の方針</h3>
      <label class="row"><input type="radio" name="maint" value="normal" ${g.maint !== 'defer' ? 'checked' : ''}><span>ふつうに点検する<small>ふつう：保守費 ${yen(mNorm)}/日（設備の値打ちの ${(Gm.MAINT_RATE * 100).toFixed(2)}%/日）</small></span></label>
      <label class="row"><input type="radio" name="maint" value="defer" ${g.maint === 'defer' ? 'checked' : ''}><span>点検を延ばす<small>延ばす：保守費 ${yen(mDef)}/日・故障 2.5 倍</small></span></label>
      <h3>燃料の買い方</h3>
      <label class="row"><input type="radio" name="fuel" value="contract" ${g.fuelPlan === 'contract' ? 'checked' : ''}><span>長期契約<small>値段は固定（いま ${Object.entries(Gm.FUELS).map(([k, F]) => `${F.name} ${Gm.contractPrice(g, g.t, k).toFixed(2)}`).join('・')} 円/kWh・熱）。1年ごとに見直し${oilShockOn ? '。石油危機の間は値上がりの半分がかかる' : ''}</small></span></label>
      <label class="row"><input type="radio" name="fuel" value="spot" ${g.fuelPlan === 'spot' ? 'checked' : ''}><span>スポット<small>毎日 ±30% で変わる（今日 ${Object.entries(Gm.FUELS).map(([k, F]) => `${F.name} ${Gm.fuelObj(g, k).spot.toFixed(2)}`).join('・')}）。平均は長期契約の 0.85 倍</small></span></label>
      <p class="small">燃料費（円/kWh）＝値段 ÷ 熱効率。熱効率は、火力発電の単元の定着で上がる</p>
      <p class="small">石炭の運び代（日本列島）：炭田のそば ×0.70、海沿い ×0.95 まで、内陸は遠いほど高い（最大 ×1.4）。重油はタンカーで直接（×1.0）</p>
      ${unitButtons(['power-system-U05', 'power-system-U06'])}`,
    bind: (ctx) => {
      const { $, onAll, g: gg } = ctx;
      Eu.bindRunDispatch(ctx);
      const move = async (id, d) => {
        const i = gg.priority.indexOf(id);
        if (i < 0 || i + d < 0 || i + d >= gg.priority.length) return;
        [gg.priority[i], gg.priority[i + d]] = [gg.priority[i + d], gg.priority[i]];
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
      onAll('[data-reserve]', 'input', (e) => ($('[data-rv]').textContent = `${e.target.value}%`));
      onAll('[data-reserve]', 'change', async (e) => {
        gg.reserve = Number(e.target.value) / 100;
        await save();
        drawPanel(true);
        act('reserve', { value: gg.reserve });
      });
      onAll('input[name=fuel]', 'change', async (e) => ((gg.fuelPlan = e.target.value), await save(), act('fuel', { value: gg.fuelPlan })));
      onAll('input[name=maint]', 'change', async (e) => ((gg.maint = e.target.value), await save(), act('maint', { value: gg.maint })));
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
    },
  };
}
// ---- 1.10.0 使用制限（戦後復興から）：なし／A 使用時間の指定／B 大口の使用量の制限／C 最大電力の指定。どれか1つ、いつでも変えられる ----
function restrictHtml(g) {
  if (g.era < Gm.RESTRICT_ERA) return '';
  const r = g.restrict && Gm.RESTRICT[g.restrict] ? g.restrict : '';
  const dr = Gm.evOn(g, 'drought');
  const opt = (v, name, text) => `<label class="row"><input type="radio" name="restrict" value="${v}" ${r === v ? 'checked' : ''}><span>${name}<small>${text}</small></span></label>`;
  return `<h3>使用制限</h3>
    ${dr ? `<p class="small gconv"><b>渇水の最中（あと${Mn.hoursText(dr.until - g.t)}）。${A.esc(Gm.RESTRICT_HINT)}</b></p>${unitButtons(Gm.RESTRICT_UNITS)}` : ''}
    <p class="small">供給が足りないとき、工場・町の動力・電鉄の需要に制限をかける（電灯・住宅は変えない）。電鉄は朝夕の山を外せないため、A の時間指定は効きが小さい。制限で減らした・移した需要は停電に数えない（町の信用・申し込みは下がらない）。それでも足りなければ、今までどおり負荷遮断になる。</p>
    ${opt('', 'なし（今のまま）', '制限をかけない')}
    ${Object.entries(Gm.RESTRICT).map(([k, R]) => opt(k, R.short, R.text)).join('')}
    ${g.yr.cut || g.yr.moved ? `<p class="small">今年、使用制限で減らした量 ${kwh(Math.max(0, g.yr.cut || 0))}${g.yr.moved ? ` ・ 夜へ移した量 ${kwh(g.yr.moved)}` : ''}</p>` : ''}`;
}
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
  const fk = D.fuel || 'coal';
  const fName = Gm.FUELS[fk]?.name || '石炭';
  const eff = Gm.plantEff(p, lc, g);
  const cost = Gm.fuelPrice(g, g.t, p.site, fk) / eff;
  const haul = Gm.isJapan(g) && Gm.FUELS[fk]?.haul ? `・運び代 ${haulShort(g, p.site)}` : '';
  return `燃料費（${fName}） ${cost.toFixed(1)} 円/kWh（効率 ${(eff * 100).toFixed(1)}%${haul}。${A.esc(perfUnitLabel(lc, D.perf))}の定着で最大 ${(D.eff[1] * 100).toFixed(0)}%）`;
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
  ['run', '運転中'], ['full', '全開'], ['start', '起動中'], ['wait', '待機'],
  ['idle', '休止'], ['down', '故障'], ['build', '工事中'], ['insp', '定期検査'], ['pump', 'くみ上げ'],
];
const listSec = (key, label, v, body, { vcls = '', count = null } = {}) =>
  `<details class="gdsec" data-dsec="${key}"${detailOpen.has(key) ? ' open' : ''}><summary>${label}${count != null ? ` <span class="cnt">${count}</span>` : ''}<span class="v${vcls ? ` ${vcls}` : ''}">${v}</span></summary><div class="in">${body}</div></details>`;

function plantStatusBadge(g, lc, p) {
  const t = g.t;
  if (Gm.nucInspecting(p, t)) return { cls: 'insp', label: '定期検査', bar: null };
  if (p.readyAt > t) return { cls: 'build', label: '工事中', bar: null };
  if (p.downUntil > t) return { cls: 'down', label: '故障', bar: null };
  if (p.hold > t) return { cls: 'down', label: '復旧待ち', bar: null };
  if (p.idle) return { cls: 'idle', label: '休止', bar: null };
  if (p.switchUntil > t) return { cls: 'wait', label: '切替中', bar: null };
  if ((g.last?.pumpBy?.[p.id] || 0) > 0.05) return { cls: 'pump', label: 'くみ上げ', bar: null };
  if (p.on) {
    const out = g.last?.plants?.[p.id] || 0;
    const cap = Math.max(0, Gm.capNow(g, p, t, false, lc));
    const full = cap > 1e-6 ? out >= cap * 0.98 : out >= p.kw * 0.98;
    const bar = Math.max(0, Math.min(100, (out / Math.max(p.kw, 1)) * 100));
    return { cls: full ? 'full' : 'run', label: full ? '全開' : '運転中', bar };
  }
  if (p.onAt != null) return { cls: 'start', label: '起動中', bar: null };
  return { cls: 'wait', label: '待機', bar: null };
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
  const incBody = `${incs || '<p class="note">いまはありません</p>'}<p class="small secnote" style="margin-top:6px">正しく対処すると被害が小さく、誤ると大きくなります。ゲームの1日（現実の1時間）答えなければ、標準の被害で片づきます。</p>`;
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
  <p class="gssub">枠は時代の ${capBase}件＋定着 ${Gm.APP_CAP_STEP} 問ごとに 1 件（最大 +${Gm.APP_CAP_BONUS_MAX}）。保留に罰はありません（枠がいっぱいのときは、古い保留から取り下げられます）</p>`;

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
        <p class="small">売値 ${rate} 円/kWh（${Gm.LOADS[a.type].name}）${a.type === 'tram' ? ' ・ 直流 600 V（変換所が要る）' : ''}・いまの燃料費は売れた 1 kWh あたり ${fuelPerKwhNow}</p>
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
    ? `<p class="note">${Gm.overview(g, lc).accepted >= lc.dmax - 1 ? '需要の上限に達しています。レベルと定着が増えると、また届きます' : 'いまはありません（1日に1件ほど届きます）'}</p>`
    : '';

  // 3. 発電所
  const order = g.priority.map((id) => g.plants.find((p) => p.id === id)).filter(Boolean);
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
  const plantSec = listSec('list-plants', '発電所', `${order.length}か所${fullCount ? ` ・ 全開 ${fullCount}` : ''}`, plantBody);

  // 4. 送電線・配電線・変電所・変換所
  let overCount = 0;
  const lineRows = g.lines.map((l) => {
    const util = g.last?.lines[l.id]?.util || 0;
    const down = l.hzTrip || l.downUntil > t || Gm.lineCircuits(l, t) <= 0;
    const b = utilBadge(util, l.readyAt > t, down);
    if (b.over) overCount++;
    const st = lineCircuitStatus(l, t);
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
    lineRows + subRows + convRows + fcRows + hvdcRows || '<p class="note">まだありません（建設から建てます）</p>',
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
    html: `${tabs}${appChips}${incSec}<h3 class="glist-h">接続の申し込み</h3>${emptyAppNote}${appSections}${plantSec}${lineSec}${reportSec}`,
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
        Gm.acceptApp(gg, a.id);
        const ask = a.type === 'factory' ? Gm.askForTown(gg, a.town) : null;
        const tf = a.type === 'tram' && Gm.isJapan(gg) ? J.tramFactOf(a.town) : null;
        if (tf && !DEV.tut && !DEV.demo) Mn.recordFact(gg, tf);
        await save();
        drawPanel(true);
        live();
        act('accept', a);
        if (ask?.at === gg.t && ask?.trigger === 'app') band(`${Gm.nodeOf(gg, a.town).name}の工場から相談が届いた`, { label: '相談を見る', onClick: () => openConsultFromGrid(ask.id) });
        if (tf) band(`史実：${tf.text}（${J.confText(tf.conf)}）`);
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
    <p class="small">出典 ${A.esc(a.src)}（${J.confText(a.conf)}）${a.physics ? ' ・ 物理の説明つき' : ''} <button class="link" data-sources>出典の一覧</button></p>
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
  if (A.fx() && d) A.playNotes([[659.3, 0], [784, 0.1], [1046.5, 0.2]]);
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

// 1.6.4 この系統で再現した史実（史実と同じ区間を結んだもの）。まだ再現していないものは出さない（答えを先に見せない）
function factsHtml(g) {
  const rows = Mn.factTimeline(g);
  return `<h3>この系統で再現した史実</h3>${rows.length ? `<ul class="gnotes gfacts">${rows.map((r) => `<li><b>${r.year}年</b> ${A.esc(r.text)}<small>（ゲームの ${A.esc(r.game)}${r.conf === true ? '' : `・史実は${J.confText(r.conf)}`}）</small></li>`).join('')}</ul>` : '<p class="small">まだありません。史実と同じ区間を線で結ぶと、ここに残ります。</p>'}
    <p class="small"><button class="link" data-sources>出典の一覧</button></p>`;
}
// ---- 1.8.2 収益（円）の使い道：研究開発・町への投資・記念の建物（経営のパネルの節。町の詳細にも投資と記念の建物）----
let spendTab = 'rd';
const yenQ = (q) => (q.cost != null ? yen(q.cost) : '');
function spendRow(name, sub, q, data, label) {
  return `<div class="gspend"><p class="spread grow"><span><b>${name}</b><small>${sub}</small></span><button class="btn small${q.ok ? ' primary' : ''}" ${data} ${q.ok ? '' : 'disabled'}>${label}${q.cost != null ? `<small>${yenQ(q)}</small>` : ''}</button></p>${q.ok || q.cost == null ? '' : `<p class="small gwhy">${A.esc(q.why)}</p>`}</div>`;
}
function rdHtml(g, lc) {
  const d = g.rd?.doing;
  const rows = Gm.rdKeys(g)
    .map((k) => {
      const lv = Gm.rdLevel(g, k);
      const q = Gm.quoteResearch(g, k);
      const units = lc.tables?.perf?.[k] || Gm.PERF[k] || [];
      const zero = !(lc.perf[k] > 0);
      const sub = `${A.esc(Gm.RD_KEYS[k].what)} ・ ${lv}／${Gm.RD_MAX}段 ・ 性能 ${pct(lc.perf[k] || 0)}${lv ? ` → ${pct(Gm.perfNow(g, lc, k))}` : ''}${zero ? '<br><span class="gneg">学習の定着が 0 なので、研究しても上がらない</span>' : ''}`;
      const btn = lv >= Gm.RD_MAX ? { ok: false, why: `最高の段（${Gm.RD_MAX}）` } : q;
      return `${spendRow(Gm.GATE_NAMES[k], sub, btn, `data-rd="${k}"`, d?.key === k ? '研究中' : `${lv + 1}段目を研究`)}<details class="gunitsd"><summary>この項目の単元を解く</summary>${unitButtons(units)}</details>`;
    })
    .join('');
  return `<p class="small">実際の性能＝学習で決まる性能 ×（1 ＋ 0.04 × 段）（1 を超えない）。<b>定着した単元が多いほど、研究が効く</b>（上限は学習で決まる）。1段にゲームの ${Gm.RD_DAYS} 日、同時に1つ。次の段は前の段の2倍の費用。</p>
    ${d ? `<p class="small gdoing">研究中：${Gm.GATE_NAMES[d.key]}（あと ${Math.max(1, Math.ceil((d.until - g.t) / 24))}日）</p>` : ''}${rows}`;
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
  return `<p class="small">1段ごとに、その町の接続の申し込みの届きやすさ ×${Gm.INVEST_APP}、停電で下がった町の信用が戻る速さ ×${Gm.INVEST_REP}（3段まで）。<b>需要の上限（D_max）は変わらない</b>（どの町から申し込みが来やすいかを選べるだけ）。遠い町の申し込みばかり来るときの手当てにも。</p>
    ${ts.length ? ts.map((n) => investRow(g, n.id)).join('') : '<p class="note">線か需要のある町が、まだありません</p>'}`;
}
export function decorRowHtml(g, id) {
  const ds = Gm.decorsOf(g, id);
  return `${ds.map((d) => `<p class="spread grow gdecrow"><span>${Art.decorIcon(d.kind)}${Gm.DECOR[d.kind].name}<small>ゲームの ${Gm.yearOf(d.at) + 1}年目に建てた</small></span><button class="btn small" data-decrm="${id}:${d.id}">撤去</button></p>`).join('')}
    ${ds.length < Gm.DECOR_MAX ? `<button class="btn small" data-decor="${id}">記念の建物を建てる（${ds.length}／${Gm.DECOR_MAX}）</button>` : `<p class="small">1つの町に${Gm.DECOR_MAX}つまで</p>`}`;
}
function decorHtml(g) {
  const ts = spendTowns(g);
  return `<p class="small">町に記念の建物を建てる（見た目だけ。性能・需要は変わらない）。地図を拡大すると、町のまわりに見える。時代に合うものが建てられる。撤去もできる（収益は戻らない）。</p>
    ${ts.length ? ts.map((n) => `<div class="gspend"><p><b>${A.esc(n.name)}</b></p>${decorRowHtml(g, n.id)}</div>`).join('') : '<p class="note">線か需要のある町が、まだありません</p>'}`;
}
function spendHtml(g, lc) {
  const tabs = [['rd', '研究開発'], ['invest', '町への投資'], ['decor', '記念の建物']];
  const body = spendTab === 'invest' ? investHtml(g) : spendTab === 'decor' ? decorHtml(g) : rdHtml(g, lc);
  return `<h3>収益の使い道</h3>
    <p class="small">収益（円）だけで払う（コインでは払えない）。値段は系統の規模に合わせて、直近 30 日の1日の利益の平均（いま ${yen(Gm.spendBase(g))}）から決まる。収益がマイナス・経営再建中は使えず、払ったあと収益が 0 を下回る額も使えない。</p>
    <div class="gseg gspendtabs">${tabs.map(([k, n]) => `<button class="btn small ${spendTab === k ? 'on' : ''}" data-spendtab="${k}">${n}</button>`).join('')}</div>
    ${body}`;
}
function redrawSpend() {
  if (U.panel) drawPanel(true);
  if (U.sel?.detail) drawDetail(true);
  live();
}
export function bindSpend(onAll) {
  onAll('[data-spendtab]', 'click', (e) => {
    spendTab = e.currentTarget.dataset.spendtab;
    drawPanel(true);
  });
  onAll('[data-rd]', 'click', async (e) => {
    const k = e.currentTarget.dataset.rd;
    const r = Gm.startResearch(G(), k);
    if (!r.ok) return;
    await save();
    band(`${Gm.GATE_NAMES[k]}の研究開発を始めた（${Gm.RD_DAYS}日）`);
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
      return `<button class="gbitem${q.ok ? '' : ' locked'}" data-dk="${k}" ${q.ok ? '' : 'disabled'}>${Art.decorIcon(k)}<span class="gbtx"><b>${D.name}</b><small>${eraName(D.era)}${q.cost != null ? ` ・ ${yen(q.cost)}` : ''}${why ? ` ・ ${A.esc(why)}` : ''}</small></span></button>`;
    })
    .join('');
  sheet(`<h2>${A.esc(n.name)}に記念の建物を建てる</h2><p class="small">見た目だけ（性能・需要は変わらない）。収益で払う。地図を拡大すると、町のまわりに見える。</p>${rows}`, ({ onAll, close }) =>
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
// ---- 経営のパネル：収益の推移・時代と学習・記録・新しい島・経営再建・そのほか・バージョン番号（開発者モードの入口） ----
export function managePanel(g, lc) {
  const gates = Object.keys(Gm.GATES)
    .map((k) => {
      const where = Mn.GATE_WHERE[k];
      return `<div class="ggaterow"><p class="spread grow"><span>${lc.gateM?.[k] ? '<span class="tag ok">定着あり</span>' : lc.gate[k] ? '<span class="tag ok">1問正解</span>' : '<span class="tag">まだ</span>'}${Gm.GATE_NAMES[k]}</span><small>性能 ${pct(lc.perf[k] || 0)}${Gm.rdLevel(g, k) ? `（研究 ${Gm.rdLevel(g, k)}段で ${pct(Gm.perfNow(g, lc, k))}）` : ''}</small></p>${where ? `<p class="small gwhere">使う場所：${A.esc(where)}</p>` : ''}</div>`;
    })
    .join('');
  const bps = Object.entries(Gm.BLUEPRINTS).map(([k, b]) => `<span class="tag ${lc.blueprint[k] ? 'ok' : ''}">${b.name}${lc.blueprint[k] ? '' : '（まだ）'}</span>`).join('');
  const yr = g.yr;
  const yrow = (y, label) => `<p class="spread grow"><span>${label}</span><small>利益 ${yen(y.profit)} ・ 停電 ${Math.round(y.unserved).toLocaleString('ja-JP')} kWh ・ 周波数が正常 ${y.hours ? pct(y.okH / y.hours) : '—'}${y.cut > 0.5 || y.moved > 0.5 ? ` ・ 使用制限で減らした量 ${Math.round(Math.max(0, y.cut || 0)).toLocaleString('ja-JP')} kWh${y.moved > 0.5 ? `（夜へ移した量 ${Math.round(y.moved).toLocaleString('ja-JP')} kWh）` : ''}` : ''}</small></p>`;
  const eras = Gm.ERAS.map((e) => `<span class="tag ${e.n <= g.era ? 'ok' : ''}">${e.name} Lv${e.level}${e.n > Gm.MAX_ERA ? '（これから）' : ''}</span>`).join('');
  // 収益の推移：今年と過去の年の利益（棒）
  const ys = [...g.years.slice(-5), { ...yr, now: true }];
  const maxP = Math.max(1, ...ys.map((y) => Math.abs(y.profit)));
  const bars = ys.map((y) => `<span class="gyb${y.profit < 0 ? ' neg' : ''}${y.now ? ' now' : ''}"><i style="height:${Math.max(2, Math.round((Math.abs(y.profit) / maxP) * 56))}px"></i><small>${y.idx + 1}年目${y.now ? '（途中）' : ''}</small></span>`).join('');
  const bLim = Gm.bondLimit(g, lc);
  const bLeft = Gm.bondLeft(g);
  const bDay = Gm.bondPerDay(g);
  const bDays = Gm.bondDaysLeft(g);
  return {
    title: '経営',
    html: `<p class="spread grow"><span>収益の残高</span><b class="${g.yen < 0 ? 'gneg' : ''}">${yen(g.yen)}</b></p>
      ${g.debt > 0.5 ? `<p class="small">借入れの残り <b>${yen(g.debt)}</b>（収入の ${Math.round(Gm.DEBT_RATE * 100)}% を返済中）</p>` : ''}
      ${g.loanUntil > g.t ? `<p class="small">借入れの返済中（あと ${Math.ceil((g.loanUntil - g.t) / 24)}日。収入の 20%）</p>` : ''}
      ${bLeft > 0.5 ? `<p class="small">社債：残り <b>${yen(bLeft)}</b> ・ 1日の返済 ${yen(bDay)} ・ 上限 ${yen(bLim)} ・ あと ${bDays}日で返し終わる</p>` : `<p class="small">社債：なし（上限 ${yen(bLim)}）</p>`}
      ${g.rebuild ? '<button class="btn primary gwide gwarn" data-rebuild2>経営再建：手放すか、借入れを選ぶ</button>' : ''}
      ${modeHtml(g)}
      <h3>収益の推移（年ごとの利益）</h3>
      <div class="gyears">${bars}</div>
      ${yrow(yr, `${yr.idx + 1}年目（途中）`)}
      ${[...g.years].reverse().map((y) => yrow(y, `${y.idx + 1}年目`)).join('')}
      ${g.best ? `<p class="small">この島の最高の年間利益：${yen(g.best.profit)}</p>` : ''}
      ${spendHtml(g, lc)}
      ${DEV.on ? '' : `<h3>絵のアルバム</h3><button class="btn gwide" data-album>絵のアルバム（${Rc.albumCount(rec())}／${Rc.ALBUM.length}）</button>`}
      <h3>時代と学習</h3>
      <p class="gtags">${eras}</p>
      <p class="small">時代はレベルで進む（いま Lv ${lc.level}）。次の時代の設備は「試作」として先取りできる（建設費3倍・故障率3倍）</p>
      ${gates}
      <p class="small">関係する単元で1問正解すると小さな設備が、1問以上定着（日をあけて続けて正解）すると大きな設備・新しい方式が開く（一度定着すれば、忘れても閉じない）。性能＝その単元の定着の割合（これまでの最大値。下がらない）。熱効率・故障の少なさ・工期に効く</p>
      <h3>設計図</h3><p class="gtags">${bps}</p>
      <p class="small">その単元の試験レベルに正解するか、関係する外部試験で満点の3割以上</p>
      ${Gm.isJapan(g) && !DEV.tut && !DEV.demo ? factsHtml(g) : ''}
      <h3>${Gm.isJapan(g) ? '始めた町' : '島'}</h3>
      <p class="small">島 ${g.islandNo}（${A.esc(Gm.placeName(g))}）${Gm.hzList(g).length ? ` ・ 周波数 ${Gm.hzList(g).join(' Hz と ')} Hz${Gm.hzList(g).length > 1 ? '（網ごと）' : ''}` : g.hz ? ` ・ 周波数 ${g.hz} Hz` : ' ・ 周波数はまだ決めていない'} ・ ${Math.floor(g.t / 24)}日目</p>
      ${(g.past || []).length ? `<p class="small">前の系統：${g.past.map((p) => `${p.islandNo}（${p.terrain === 'japan' ? `日本列島・${A.esc(J.startOf(p.start)?.label || '')}から` : Gm.TERRAINS[p.terrain]?.name || ''}）${Math.floor(p.hours / 24)}日・最高の年間利益 ${p.best ? yen(p.best.profit) : '—'}`).join(' ／ ')}</p>` : ''}
      <p class="small">いつでも、日本列島の別の地方（始める町）から、明治の小さな発電所でやり直せます。時代（レベル）・設計図・性能の上乗せは引き継ぎ、今の記録は残ります。今の設備と収益はなくなり、使ったコインは戻りません。</p>
      <button class="btn" data-newisland>別の地方から始める</button>
      <h3>そのほか</h3>
      <label class="row"><input type="checkbox" data-minion ${miniOn() ? 'checked' : ''}><span>小さなグラフを出す<small>上の帯の下に、直近24時間の需要と電源の出力・予備力の残り（押すと需給）</small></span></label>
      <label class="row"><input type="checkbox" data-terrainon ${terrainOn() ? 'checked' : ''}><span>地形と景色を出す<small>日本列島の地図に、山地・平野の塗り分けと県境、拡大したときの田畑・林・市街地（見た目だけ。建てられる場所や費用は変わらない）。川・湖・海岸線は外しても出ます</small></span></label>
      <label class="row"><input type="checkbox" data-mapanimon ${mapAnimOn() ? 'checked' : ''}><span>地図の動きを出す<small>拡大した地図（幅 60 km 以下）に、工場の歯車と煙・商店の看板・海沿い石炭火力の運搬船・電鉄の電車を描く（地図を動かしている間は止まります）</small></span></label>
      ${DEV.tut || DEV.demo ? '' : '<button class="btn gwide" data-tutagain>チュートリアルをもう一度</button>'}
      <p class="small">テーマ（シンプル／演出あり）は、ホームの「出題対象の設定」で変えられます。事故・出来事が起きたときの演出と収益の演出は、どちらのテーマでも出ます。演出ありでは、揺れ・光・音が少し強くなります（建設・時代が進んだとき・全域停電からの復旧にも音と光）。</p>
      ${versionHtml()}`,
    bind: ({ onAll }) => {
      onAll('[data-rebuild2]', 'click', rebuildDialog);
      onAll('[data-newisland]', 'click', islandDialog);
      onAll('[data-gmode]', 'click', (e) => switchMode(e.currentTarget.dataset.gmode));
      onAll('[data-album]', 'click', albumSheet);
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
      bindVersion(onAll);
    },
  };
}

// ---- 1.8.0 史実モードと自由モード：経営のパネルで切り替える。時代・学習で開くもの・コインの財布は共通 ----
function modeHtml(g) {
  if (DEV.tut || DEV.demo) return '';
  const m = Gm.modeOf(g);
  const btn = (k) => `<button class="btn small ${m === k ? 'on' : ''}" data-gmode="${k}">${Gm.MODES[k].name}</button>`;
  const other = DEV.on ? true : !!A.S.gridOther;
  return `<h3>モード</h3>
    <div class="gseg gmodeseg">${btn('history')}${btn('free')}</div>
    <p class="small">${m === 'history' ? '史実モード：日本の電気の歴史をたどるミッションがある（一覧の「ミッション」）。' : '自由モード：ミッションはなく、開いた設備をどこに・どうつないでもよい。'}時代・学習で開く設備・コインの財布は両方で共通。${DEV.on ? '開発者の系統のモードを切り替える（系統はそのまま）。' : other ? '切り替えると、今の系統を保存してから、もう一方の系統を開く（開いていない側は進まない）。' : '自由モードは、まだ始めていない（史実モードの系統はそのまま残る）。'}</p>`;
}
async function switchMode(mode) {
  const { S } = A;
  if (DEV.running) return A.toast('早送りの途中です');
  if (DEV.on) {
    // 開発者モード：開発者の系統のモードだけを変える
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
  await Dv.saveModes(A.db, A.S);
  await screen(null, true);
}
// 自由モードを新しく始める：確認の文のあと、始める町を選ぶ（「別の地方から始める」と同じ画面）
function freeStartDialog() {
  sheet(
    `<h2>自由モードを始める</h2>
    ${pic('island', 'wide')}
    <p>自由モードを新しく始める。史実モードの系統はそのまま残る（いつでも経営のパネルから戻れる）。</p>
    <p class="small">時代（レベル）・学習で開いた設備・設計図・性能の上乗せ・コインの財布は共通。ミッションはない。建てられるのは、今までどおり学習で開いたものだけ。始める町を選ぶ：</p>
    ${startButtons('data-fstart')}`,
    ({ onAll, close }) =>
      onAll('[data-fstart]', 'click', async (e) => {
        const { S } = A;
        const now = Date.now();
        const start = e.currentTarget.dataset.fstart; // await の前に読む（await のあとは currentTarget が null）
        await save();
        Dv.swapMode(S, 'free', () => Gm.newJapan((now % 2147483647) | 0, now, start, { mode: 'free', perfMax: Gm.maxPerf(S.grid?.perfMax) }));
        S.grid.era = learningReal().era; // 今のレベルの時代から（「時代が進んだ」は出さない）
        close();
        await openMode();
        band(`自由モードを始めた（日本列島の${J.startOf(start)?.label || ''}から）`);
      }),
  );
}

// 1.6.0：始める町を選ぶボタン（史実の1行と「確かめた／未確認」。未確認の町は「年は未確認」とだけ出す）
function startButtons(attr) {
  return J.START_TOWNS.map((s) => `<button class="btn gwide gstartbtn" ${attr}="${s.id}"><b>${A.esc(s.label)}</b><small>${s.conf ? `${A.esc(s.fact)}（${A.esc(s.src)}・確かめた）` : '年は未確認（史実の調べが出典で確かめられていない）'}</small></button>`).join('');
}
// 別の地方から始める（1.6.0。今の「新しい島」の代わり）：日本列島の始める町を選ぶ。時代・設計図・性能の上乗せは引き継ぐ
function islandDialog() {
  sheet(
    `<h2>別の地方から始める</h2>
    ${pic('island', 'wide')}
    <p class="small">日本列島の、始める町を選びます。明治の小さな発電所から、時代とともに建てられる範囲が広がります。時代（レベル）・設計図・性能の上乗せは引き継ぎます。</p>
    <p class="warn small">いまの${Gm.isJapan(G()) ? '系統' : '島'}の設備と収益はなくなります（記録は残ります。使ったコインは戻りません）。</p>
    ${!DEV.on && A.S.gridOther ? `<p class="small">やり直すのは${Gm.MODES[Gm.modeOf(G())].name}の系統だけです（もう一方のモードの系統は変わりません）。</p>` : ''}
    ${startButtons('data-start')}`,
    ({ onAll, close }) =>
      onAll('[data-start]', 'click', async (e) => {
        const now = Date.now();
        store.setGrid(Gm.newIsland(G(), 'japan', now, (now % 2147483647) | 0, e.currentTarget.dataset.start));
        U.lcCache = null;
        G().era = learningNow().era;
        U.summary = null;
        U.B = null;
        U.sel = null;
        U.townView = null;
        await save();
        close();
        screen(null);
        act('island', { terrain: 'japan', start: G().start });
        overlay('island', '別の地方から始めた', `${Gm.placeName(G())}。明治の小さな発電所から、もう一度。時代・設計図・性能の上乗せは引き継いだ。`, [392, 523.3, 659.3]);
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
  ];
  const forecastHtml =
    fc.summary.rev > 0 || fc.summary.expense > 0
      ? `<p class="small">いまの1日の収支（${fc.summary.estimated ? '1日の見込み' : '直近7日'}）：${fmtSigned(fc.curNet)} → 返済中は ${fmtSigned(fc.repayNet)}</p>
        ${fc.cantFinish ? `<p class="warn small"><b>今のままでは返し終わらず、約 ${fc.againDays}日でまた経営再建になる</b></p>` : fc.payDays ? `<p class="small">返し終える見込み：約 <b>${fc.payDays}日</b></p>` : ''}`
      : '';
  sheet(
    `<h2>経営再建</h2>
    ${pic('rebuild', 'wide')}
    <p>収益の残高がマイナスのまま3日たちました（いま <b class="gneg">${yen(g.yen)}</b>）。どちらかを選びます。時代・設計図・性能の上乗せは残ります。</p>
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
