// 動く系統の画面（1.5.0。1.5.1 で配置を変えた）：上の帯・地図・下のボタン5つ（建設・運転・需給・一覧・経営）とせり上がるパネル、
// 地図の上で建てる建設モード、電気の流れ（黄色い点線）、事故の問題、経営再建、新しい島、開発者モード
// 1.5.2：地図は動かさない（パネル・カードは地図に重ねる）、地点のメニュー（SAO 風）、したことの表示、チュートリアル
// 計算は grid.js。ここは表示と操作、保存（kv「grid」。開発者モードでは kv「gridDev」）、学習通貨の支出（ガチャと同じ台帳）
// 1.14.5：まとまりごとのファイルに分けた（gridfx・gridmap・gridsel・griddetail・gridpanels・gridquiz）。共有の状態は gridstate.js の U
import * as Gm from './grid.js';
import * as L from './logic.js';
import * as Dv from './griddev.js';
import * as Mn from './gridmenu.js';
import { GRID_IMAGES } from './gridimg.js';
import * as Rc from './gridrec.js';
import * as J from './gridjapan.js';
import { U } from './gridstate.js';
import {
  act, AL, announceDone, band, bindChips, checkWave, chipsHtml, collectAlerts, drainAlerts, drainFreshLit, leaveGrid, markSeen, miniHtml,
  miniOn, nowSheet, revenueFx, showYearSummary, still, syncWaveBaseline, triggerWave,
} from './gridfx.js';
import { bindMap, closeTownView, drawMap, mapHtml, panIfHidden, panTimer, renderTownView, showTownViewDom, syncMidBox } from './gridmap.js';
import {
  buildPanel, closeSel, detailAt, drawDetail, drawMenu, exitBuild, goRd, goUnit, renderBuildBarInto, renderBuildCardInto, renderDetailInto, sheet,
} from './gridsel.js';
import { bindOutlook, hvdcPanel, linePanel, nodePanel, sourcesSheet } from './griddetail.js';
import { drainMissions, listPanel, summaryPanel } from './gridpanels.js';
import { managePanel, rebuildDialog } from './gridmanage.js';
import { runPanel } from './gridrun.js';
import { supplyPanel } from './gridsupply.js';
import { incidentEffectLine, offerTutorial, startTutorial, tutWords, openConsultForTownFromGrid, openMotorFromGrid, tutEv, tutFollow, tutPlace } from './gridquiz.js';
import { closeResultView, gridRecordTab, openResultView, openSnapshotResult, showResultViewDom } from './gridresult.js';
import { ambOf, chime, cue, gridHum, initSnd, seenPlant, setAmb, sndOn } from './gridsnd.js';
export { closeResultView, gridRecordTab, openResultView, openSnapshotResult, startTutorial }; // startTutorial：設定の画面から（1.74.0）

export let A = null; // app.js から渡される部品（S・db・show・on・esc・toast など）
// チュートリアル（1.5.2）：練習の島（kv「gridTutorial」）で動かす。DEV と同じ仕組み（tut: true）
export const tutOn = () => DEV.on && DEV.tut;
export const devMode = () => DEV.on && !DEV.tut;
// 1.5.3 デモ：問題データなしで試す別の系統（kv「gridDemo」）。開発者モードと同じ操作ができる（demo: true）
export const demoOn = () => DEV.on && DEV.demo;
// 1.14.2 共通の下シート：'detail' | 'bcard' | 'bbar' | 'panel' | null
export let sheetMode = null;
export let sheetFull = false;
let sheetTargetKey = '';
export const detailOpen = new Set(); // 詳細シートで開いた見出し（セッション中だけ覚える）
// 開発者モード（1.5.1）：本番とは別の系統（kv「gridDev」）。入っているかどうかは保存しない（開き直すと本番に戻る）
// 1.5.2：チュートリアルの練習の島も同じ仕組みで動かす（tut: true、key: 'gridTutorial'）
export const DEV = { on: false, tut: false, demo: false, key: Dv.DEV_KEY, state: null, taps: 0, tapAt: 0, savedAt: 0, running: false };
export let store = null;

export function init(api) {
  A = api;
  store = Dv.makeStore(A.db, A.S, DEV);
  setInterval(tick, 15000);
  setInterval(devTick, 1000);
  initSnd(api); // 1.71.0 効果音
  setInterval(soundTick, 1000);
  // 画面の大きさが変わったら、メニューと下シートの高さを直す
  window.addEventListener('resize', () => {
    if (!onGrid()) return;
    if (syncMidBox()) drawMap();
    drawMenu();
    syncSheetSize();
  });
}

export const G = () => store.grid();
export const yen = Gm.fmtYen;
export const pct = (v) => `${Math.round(v * 100)}%`;
export const kw = Gm.fmtKw;
// 上の帯の短い金額（1万円以上は「万円」、1億円以上は「億円」）
export function yenShort(v) {
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a < 1e4) return `${s}${Math.round(a).toLocaleString('ja-JP')}円`;
  if (a < 1e8) return `${s}${(a / 1e4).toFixed(a < 1e5 ? 1 : 0)}万円`;
  if (a >= 1e12) return `${s}${(a / 1e12).toFixed(a < 1e13 ? 2 : 1)}兆円`;
  return `${s}${(a / 1e8).toFixed(a < 1e9 ? 1 : 0)}億円`;
}

// 学習の状況（記録が変わったときだけ計算し直す）。本番の系統の分
export function learningReal() {
  const { S } = A;
  const key = `${S.logs.length}|${S.data?.importedAt}|${S.data?.questions.length}|${S.gridMode}|${Object.keys(S.gridRec?.firsts || {}).length}|${S.quota?.chests?.length || 0}|${Object.keys(S.collection?.awakened || {}).length}|${S.gacha?.length || 0}|${S.roadSince || ''}`;
  // 1.8.0：性能の上乗せの最大値は両モードで共通（2つの系統の大きいほう）
  if (!U.lcCache || U.lcCache.key !== key) U.lcCache = { key, lc: Gm.learning(S.logs, S.data, Gm.maxPerf(S.grid?.perfMax, S.gridOther?.perfMax), A.achOpts?.()) };
  return U.lcCache.lc;
}
// 開発者モード・デモの学習の状況の元（デモは問題データを使わない）
const learningBase = () => (DEV.demo ? Dv.demoBase() : learningReal());
// いま出している系統の学習の状況（開発者モードでは差し替える）
export function learningNow() {
  if (!DEV.on) return learningReal();
  return DEV.tut ? Mn.tutorialLearning(A.S.data ? learningReal() : Dv.demoBase()) : Dv.devLearning(learningBase(), DEV.state.opts);
}

// 現実の時刻まで本番の系統を進めて保存する（開発者モードの間も、本番の系統は現実の時刻で回る）。戻り値：進めた刻みの数
export async function sync(now = Date.now()) {
  const { S } = A;
  if (!S.data) return 0;
  let fresh = false;
  if (!S.grid) {
    S.grid = Gm.newJapan((now % 2147483647) | 0, now); // 1.6.0：新しく始める人は日本列島の東京（日本橋）から（1.25.0：明治から）
    fresh = true;
  }
  const era = S.grid.era;
  const steps = Gm.catchUp(S.grid, learningReal(), now);
  if (steps > 0 || fresh || S.grid.era !== era) await A.db.putKV(Dv.gridKey(S.gridMode), S.grid); // 1.8.0：いまのモードの系統だけ進める（もう一方は止めておく）
  await recordNow();
  return steps;
}
// 1.8.0 バックアップに入れる系統（史実 grid・自由 gridFree・いまのモード gridMode）。1.8.2 系統の記録 gridRecord も
export const backupGrids = () => ({ ...Dv.backupGrids(A.S), ...(A.S.gridRec ? { gridRecord: A.S.gridRec } : {}) });

// ---- 1.8.2 系統の記録（kv「gridRecord」）：絵のアルバムと、系統で初めて起きたこと（称号の種類 grid）----
// 本番の系統だけ（チュートリアル・デモ・開発者モードで出た絵・起きたことは数えない）。初めて作るときは、今までの系統からわかるものを取り込む
const todayStr = () => L.localDate(new Date());
export function rec() {
  const S = A.S;
  if (!S.gridRec || S.gridRec.v !== 1 || !S.gridRec.album) S.gridRec = Rc.normalizeRec(S.gridRec);
  return S.gridRec;
}
const GRID_ACH_BY_KEY = new Map(L.ACHIEVEMENTS.filter((a) => a.gridKey).map((a) => [a.gridKey, a]));
let recBusy = false;
let recAgain = false;
export async function recordNow() {
  const S = A.S;
  if (!S.grid) return;
  if (recBusy) {
    recAgain = true;
    return;
  }
  recBusy = true;
  try {
    do {
      recAgain = false;
      const r = rec();
      const hadKeys = new Set(Object.keys(r.firsts || {}));
      const imp = Rc.importPast(r, [S.grid, S.gridOther], todayStr());
      const fresh = Rc.recordGrid(r, S.grid, todayStr());
      const freshOther = S.gridOther ? Rc.recordGrid(r, S.gridOther, todayStr()) : [];
      const flushed = Rc.flushLifeYears(r, S.grid) + (S.gridOther ? Rc.flushLifeYears(r, S.gridOther) : 0);
      // 建てた設備の種類の絵（詳細の見出し・建設で出る）と、いまの時代までの時代の絵（時代の演出・上の帯）
      const t = S.grid.t;
      const ids = [...S.grid.plants.filter((p) => p.readyAt <= t).map((p) => PIC[p.type]), ...S.grid.lines.filter((l) => l.readyAt <= t).map((l) => Mn.LINE_PIC[l.kind]), ...(S.grid.subs.some((x) => x.readyAt <= t) ? ['G10'] : []), ...((S.grid.convs || []).some((x) => x.readyAt <= t) || (S.grid.fcs || []).some((x) => x.readyAt <= t) || (S.grid.hvdcs || []).some((x) => x.readyAt <= t) ? ['G42'] : []), ...Array.from({ length: Math.min(S.grid.era, Gm.MAX_ERA) }, (_, i) => PIC[`era${i + 1}`]), ...Rc.builtPics(S.grid)]; // 1.34.1 指令所・マイクロ波・研究所・海底ケーブル・記念の建物
      const pics = ids.filter((id) => Rc.seePic(r, id, todayStr())).length;
      const allFresh = [...fresh, ...freshOther];
      const newGridAch = [...new Set(allFresh.filter((k) => !hadKeys.has(k) && GRID_ACH_BY_KEY.has(k)).map((k) => GRID_ACH_BY_KEY.get(k)))];
      if (imp || allFresh.length || pics || flushed) await recSaved(newGridAch, imp);
    } while (recAgain);
  } finally {
    recBusy = false;
  }
}
// 保存して、新しく手に入った称号・実績を知らせる
async function recSaved(newGridAch = [], imp = false) {
  U.lcCache = null;
  await A.db.putKV('gridRecord', rec());
  const got = await A.syncCollection();
  for (const t of got?.titles || []) {
    if (onGrid()) band(`称号「${t.name}」を手に入れた`);
    else A.toast(`称号「${t.name}」を手に入れた`);
  }
  const started = onGrid() || !!document.querySelector('#app header');
  if (!imp && started) {
    for (const a of newGridAch) {
      await A.queueGridAch?.(a.id);
      if (onGrid()) band(`実績「${a.name}」を達成（+${A.num(a.coin)}コイン）`);
      else A.toast(`実績「${a.name}」を達成（+${A.num(a.coin)}コイン）`);
    }
  }
}
// 絵に出会った（演出・見出しで実際に出たとき）。本番の系統のときだけ
export function seen(id) {
  if (DEV.on || !id || !A.S.grid) return;
  if (Rc.seePic(rec(), id, todayStr())) recSaved();
}
// いま出している系統を保存する（開発者モードでは kv「gridDev」）
export async function save() {
  await store.save();
  if (!DEV.on && A?.S.grid) await recordNow();
}
// 音の 1 秒ごとの確かめ：うなり（1.71.0）と、町・発電所のまわりの音（1.75.0）
function soundTick() {
  const g = G(), open = onGrid();
  const pv = !!document.querySelector('.gplant');
  gridHum(g, open && !pv && !document.querySelector('.gfreqov'));
  const over = document.querySelector('.goverlay:not(.gplant), .galert, .gfreqov');
  if (!open || !sndOn() || over) return setAmb(null);
  const p = pv ? g.plants.find((x) => x.id === seenPlant()) : null;
  const tw = !pv && U.townView ? U.townSnd : null;
  setAmb(ambOf({ plant: p && { type: p.type, run: (g.last?.plants?.[p.id] || 0) > 1e-6 }, town: tw }));
  if (tw?.fireworks) cue('firework', {}, { gap: 3500 });
}
// 1.75.0 BGM に渡す場面：系統を開いているか・時代・全域停電か
export const soundScene = () => {
  const g = U.inGrid ? G() : null;
  return { grid: !!g, era: g?.era || A?.S.grid?.era || 1, dark: !!g && Object.values(g.black || {}).some((u) => u > g.t) };
};
export const onGrid = () => A.S.view === 'grid' && !!document.querySelector('.gscreen');
const idle = () => onGrid() && !document.querySelector('.modal, .goverlay, .gfreqov');

async function tick() {
  if (!A?.S.grid || document.hidden) return;
  const before = Mn.underWork(A.S.grid);
  const steps = await sync();
  if (steps > 0 && !DEV.on && onGrid()) announceDone(A.S.grid, before);
  if (steps > 0 && !DEV.on && idle()) live();
  if (steps > 0 && !DEV.on) collectAlerts();
}
export async function onVisible() {
  if (!A?.S.grid && !DEV.on) return;
  if (A.S.grid) await sync();
  if (DEV.on) DEV.state.grid.realAt = Date.now(); // 開発者の系統・デモは、開いている間だけ進む
  markSeen(); // 閉じていた間に起きたものは演出しない（前回からの結果・状態の札で）
  if (idle()) screen(undefined, !DEV.on);
}

// 学習通貨の支出は、ガチャと同じ台帳に記録する（開発者モードでは書かない）
export const spend = (coins, what) => store.spend(coins, what, { gachaId: A.uid(), at: new Date().toISOString() });
export const balance = () => store.balance(DEV.on ? 0 : A.walletNow().balance); // 開発者モード・デモでは本番のコインを見ない
export const coinText = (v) => (v === Infinity ? '∞' : A.num(v));

export function timeLabel(g = G()) {
  const day = Math.floor(g.t / 24);
  return `${Gm.yearOf(g.t) + 1}年目 ${Gm.SEASONS[Gm.seasonOf(g.t)]} ${(day % Gm.SEASON_DAYS) + 1}日 ${g.t % 24}時`;
}
const timeShort = (g) => `${Gm.yearOf(g.t) + 1}年目 ${Gm.SEASONS[Gm.seasonOf(g.t)]}${(Math.floor(g.t / 24) % Gm.SEASON_DAYS) + 1}日 ${g.t % 24}時`;
export const eraName = (n) => Gm.ERAS[n - 1].name;

// ---- 絵（本人が Gemini で作った画像があれば使い、なければ仮の絵）。番号は 試作/系統ゲーム_画像プロンプト.md ----
export const PIC = { era1: 'G01', era2: 'G02', era3: 'G03', era4: 'G04', era5: 'G23', era6: 'G24', dcCoal: 'G05', acCoal: 'G06', bigCoal: 'G07', oilFire: 'G37', lngFire: 'G38', ccFire: 'G38', nuclear: 'G39', ror: 'G08', pond: 'G09', dam: 'G40', pumped: 'G41', sub: 'G10', rotary: 'G42', mercury: 'G42', fcMercury: 'G42', fcThyristor: 'G42', hvdc: 'G42', line: 'G11', heat: 'G12', cold: 'G13', typhoon: 'G14', snowstorm: 'G15', coalSpike: 'G16', oilShock: 'G16', priceWar: 'G17', drought: 'G18', blackout: 'G19', recover: 'G20', rebuild: 'G21', island: 'G22', load_lamp: 'G25', load_home: 'G26', load_cool: 'G43', load_shop: 'G27', load_factory: 'G28', load_tram: 'G44', M01: 'G29', M02: 'G30', M03: 'G31', M04: 'G32', M05: 'G33', M06: 'G34', M07: 'G35', M08: 'G36', M09: 'G45', M10: 'G46', M11: 'G47', M12: 'G48', M13: 'G49', M14: 'G50', M15: 'G51', M16: 'G52', M17: 'G53', M18: 'G54', M19: 'G55', M20: 'G56', M21: 'G57', M22: 'G58', M23: 'G59', M24: 'G60', M25: 'G61', M26: 'G62', M27: 'G63', M28: 'G64', M29: 'G65', M30: 'G66', M31: 'G67', M32: 'G68', M33: 'G69', ctrl: 'G70', micro: 'G71', lab: 'G72', cable: 'G73', decor_lamps: 'G74', decor_monument: 'G75', decor_clock: 'G76', decor_fountain: 'G77', decor_station: 'G78', decor_cinema: 'G79', decor_tvtower: 'G80', decor_neon: 'G81' }; // 1.31.0 記念の建物の絵（百貨店はまだ番号なし）。1.34.1 M21〜M33・指令所・マイクロ波・研究所・海底ケーブルの絵
export const PH = {
  bio: '<path d="M22 32V18h12V6h5v12h4v14z" fill="currentColor" opacity=".6"/><path d="M36 5c0-3 3-2 3-4M3 33h42" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><g fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="7" cy="28.5" r="3.8"/><circle cx="15" cy="28.5" r="3.8"/><circle cx="11" cy="21.6" r="3.8"/></g>', // 1.85.0
  geo: '<path d="M7 32V22h14v10zM25 32l2-14h11l2 14z" fill="currentColor" opacity=".6"/><path d="M4 32h40M30 15c-2-3 2-4 0-8M36 15c-2-3 2-4 0-8M13 22v-6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  pv: '<path d="M8 28l5-15h26l-5 15z" fill="currentColor" opacity=".55"/><path d="M8 28l5-15h26l-5 15zM10.5 20.5h26M16.6 28l5-15M25.3 28l5-15M21 28v5M15 33h12" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  bess: '<path d="M7 9h34v10H7zM7 23h34v10H7z" fill="currentColor" opacity=".45"/><path d="M7 9h34v10H7zM7 23h34v10H7zM12 12v4M17 12v4M22 12v4M27 12v4M12 26v4M17 26v4M22 26v4M27 26v4" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="35" cy="14" r="2.2" fill="currentColor"/><circle cx="35" cy="28" r="2.2" fill="currentColor"/>',
  wind: '<path d="M23 34l1-18 1 18z" fill="currentColor"/><path d="M24 15V3M24 15l10.4 6M24 15l-10.4 6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="24" cy="15" r="2" fill="currentColor"/>',
  coal: '<path d="M8 30V16h6v-5h5v5h6v14z M30 30V20l8 4v-4l8 4v6z" fill="currentColor"/><path d="M16 9c0-3 3-3 3-6" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  hydro: '<path d="M4 30L18 8l8 12 5-7 13 17z" fill="currentColor" opacity=".5"/><path d="M20 30c2-6 2-9 0-14M26 30c2-6 2-9 0-12" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  sub: '<rect x="12" y="12" width="24" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="20" cy="20" r="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="28" cy="20" r="5" fill="none" stroke="currentColor" stroke-width="2"/>',
  line: '<path d="M10 30L16 8h4l6 22M14 16h8M12 23h12M30 30l4-14h3l4 14" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M18 9c6 4 12 5 17 7" fill="none" stroke="currentColor" stroke-width="1"/>',
  town: '<path d="M6 30V18l7-6 7 6v12z M24 30V14h8v16z M34 30V20h8v10z" fill="currentColor"/>',
  storm: '<path d="M12 18a7 7 0 0 1 13-3 6 6 0 0 1 9 5 5 5 0 0 1-1 10H14a6 6 0 0 1-2-12z" fill="currentColor" opacity=".6"/><path d="M22 22l-4 7h5l-3 7" fill="none" stroke="currentColor" stroke-width="2"/>',
  dark: '<circle cx="24" cy="20" r="11" fill="currentColor" opacity=".25"/><path d="M19 15l10 10M29 15L19 25" stroke="currentColor" stroke-width="2.5"/>',
  light: '<circle cx="24" cy="18" r="8" fill="currentColor" opacity=".7"/><path d="M24 4v4M24 28v4M10 18h4M34 18h4M14 8l3 3M34 8l-3 3" stroke="currentColor" stroke-width="2"/>',
};
const PH_OF = { pv: 'pv', wind: 'wind', owind: 'wind', bess: 'bess', dcCoal: 'coal', acCoal: 'coal', bigCoal: 'coal', oilFire: 'coal', lngFire: 'coal', ccFire: 'coal', bio: 'bio', nuclear: 'coal', geo: 'geo', ror: 'hydro', pond: 'hydro', dam: 'hydro', pumped: 'hydro', sub: 'sub', rotary: 'sub', mercury: 'sub', fcMercury: 'sub', fcThyristor: 'sub', hvdc: 'sub', line: 'line', era1: 'town', era2: 'town', era3: 'town', era4: 'town', era5: 'town', era6: 'town', heat: 'light', cold: 'storm', typhoon: 'storm', snowstorm: 'storm', coalSpike: 'coal', oilShock: 'coal', priceWar: 'town', drought: 'hydro', blackout: 'dark', recover: 'light', rebuild: 'town', island: 'hydro', load_lamp: 'light', load_home: 'town', load_cool: 'town', load_shop: 'town', load_factory: 'coal', load_tram: 'town' };
// 上の帯の背景に、時代の絵を薄く（絵がないときは出さない）
const eraImg = (g) => {
  const src = picSrc(PIC[`era${Math.min(g.era, Gm.PIC_ERA_MAX)}`]);
  return src ? `--eraimg:url('${src}')` : '';
};
// 1.8.2 番号 → 画像（なければ代わりの絵の番号の画像）
export const picSrc = (id) => GRID_IMAGES[id] || GRID_IMAGES[Mn.PIC_FALLBACK[id]] || '';
// 1.8.2 詳細の見出しの絵：町はいまの時代の町の絵、発電所がある地点はいちばん大きい発電所の種類の絵、水力の地点・石炭の用地で発電所がないときは G08・G06。
// 線は線の階級の絵。切れている・事故中なら、その事故の絵
const LINE_DOWN_PIC = { thunder: 'I01', coast: 'I02', snow: 'I03', other: 'I06', over: 'I06', anchor: 'I06', ug: 'I06', cb: 'I06', bus: 'I06', insp: 'I06' };
export function headPic(g, kind, id) {
  let k = null;
  if (kind === 'node') {
    const n = Gm.nodeOf(g, id);
    if (!n) return null;
    const plants = g.plants.filter((p) => p.site === id);
    const fcs = (g.fcs || []).filter((f) => f.site === id);
    const hvdcs = (g.hvdcs || []).filter((h) => h.a === id || h.b === id);
    if (plants.length) k = PIC[plants.reduce((a, b) => (b.kw > a.kw ? b : a)).type];
    else if (fcs.length || hvdcs.length || n.fc) k = 'G42';
    else if (n.town) k = PIC[`era${Math.min(g.era, Gm.PIC_ERA_MAX)}`];
    else k = n.hydro ? 'G08' : 'G06';
  } else if (kind === 'hvdc') {
    const h = (g.hvdcs || []).find((x) => x.id === id);
    if (!h) return null;
    const inc = g.incidents.find((i) => i.hvdc === h.id);
    k = inc ? Mn.INC_PIC[inc.key] : 'G42';
  } else if (kind === 'ctrl' || kind === 'link') {
    // 1.15.0 指令所・マイクロ波。1.34.1 それぞれの絵（G70・G71）。フェージングの事故があればその絵
    const inc = kind === 'link' && g.incidents.find((i) => i.link === id);
    k = inc ? Mn.INC_PIC[inc.key] : kind === 'ctrl' ? PIC.ctrl : PIC.micro;
  } else {
    const l = g.lines.find((x) => x.id === id);
    if (!l) return null;
    const inc = g.incidents.find((i) => i.line === l.id);
    const down = l.readyAt <= g.t && Gm.lineCircuits(l, g.t) < l.n;
    k = inc ? Mn.INC_PIC[inc.key] : l.hzTrip ? 'I04' : down ? LINE_DOWN_PIC[l.downCause] || 'I06' : l.cableKm > 0 ? PIC.cable : Mn.LINE_PIC[l.kind]; // 1.34.1 海を越える線は海底ケーブルの絵（G73）
  }
  return k && picSrc(k) ? k : null;
}
// 1.8.2 絵を大きく見る（見出しの帯・絵のアルバム）。何の絵か・初めて出会った日
export function picViewer(id) {
  const d = rec().album[id];
  const ov = document.createElement('div');
  ov.className = 'goverlay gview';
  ov.innerHTML = `<div class="gviewin"><img src="${picSrc(id)}" alt="${A.esc(Rc.albumName(id))}"><p><b>${id}</b> ${A.esc(Rc.albumName(id))}</p>${d ? `<p class="small">初めて出会った日：${d.split('-').map(Number).join('/')}</p>` : ''}<button class="btn primary" data-close>閉じる</button></div>`;
  document.body.append(ov);
  const close = () => ov.remove();
  ov.querySelector('[data-close]').onclick = close;
  ov.addEventListener('click', (e) => e.target === ov && close());
}
// 1.8.2 絵のアルバム（G・I・L の 32 枚）：出会った絵は表示、まだの絵は影と「？」。押すと大きく見られる
export function albumSheet() {
  const r = rec();
  const n = Rc.albumCount(r);
  const cells = Rc.ALBUM.map(([id, name]) => (r.album[id] ? `<button class="galb" data-alb="${id}" aria-label="${A.esc(name)}"><img src="${picSrc(id)}" alt="" loading="lazy"><small>${id}</small></button>` : `<span class="galb no" aria-label="まだ出会っていない絵"><img src="${picSrc(id)}" alt="" loading="lazy"><b>？</b><small>${id}</small></span>`)).join('');
  sheet(
    `<h2>絵のアルバム（${n}／${Rc.ALBUM.length}）</h2>
    <p class="small">時代に入ったとき・出来事や事故が起きたとき・その種類の設備を建てたときなど、演出や詳細の見出しで出た絵が集まる（史実モード・自由モード共通。チュートリアル・デモ・開発者モードの分は数えない）。押すと大きく見られる。</p>
    <div class="galbum">${cells}</div>`,
    ({ onAll }) => onAll('[data-alb]', 'click', (e) => picViewer(e.currentTarget.dataset.alb)),
  );
}
export function pic(key, cls = '') {
  const src = GRID_IMAGES[PIC[key]];
  if (src) return `<span class="gpic ${cls}"><img src="${src}" alt=""></span>`;
  return `<span class="gpic ph ${cls}"><svg viewBox="0 0 48 36" aria-hidden="true">${PH[PH_OF[key]] || ''}</svg></span>`;
}
// 1.6.1 線の階級ごとの絵（L01〜L03・G11。L の絵がない間は G11、それもなければ仮の絵）
export function linePic(kind, cls = 'mini') {
  const id = Mn.LINE_PIC[kind];
  const src = GRID_IMAGES[id] || GRID_IMAGES[Mn.PIC_FALLBACK[id]];
  if (src) return `<span class="gpic ${cls}"><img src="${src}" alt=""></span>`;
  return `<span class="gpic ph ${cls} gline-ic"><svg viewBox="0 0 48 36" aria-hidden="true">${PH.line}</svg></span>`;
}

// ---- ホームのカード（いつも本番の系統） ----
export function homeCard() {
  const g = A.S.grid;
  if (!g) return '';
  const o = Gm.overview(g, learningReal());
  const chips = [g.rebuild ? '<span class="tag gng">経営再建</span>' : '', g.incidents.length ? `<span class="tag gng">事故の対処待ち ${g.incidents.length}件</span>` : '', g.apps.length ? `<span class="tag">申し込み ${g.apps.length}件</span>` : ''].join('');
  const bg = eraImg(g); // 1.8.2 いまの時代の絵を薄く（上の帯と同じ絵）
  return `<button class="mapcard gridcard${bg ? ' hasimg' : ''}" data-go="grid" style="${bg}">
      <span class="spread"><b>動く系統<i class="gmodetag m-${Gm.modeOf(g)}">${Gm.MODES[Gm.modeOf(g)].tag}</i></b><span class="go">開く ›</span></span>
      <span class="spread small"><span>${eraName(g.era)} ・ ${timeLabel(g)}</span><span>収益 ${yen(g.yen)}</span></span>
      <span class="small">受けている需要 ${kw(o.accepted)} ／ 上限 ${kw(o.dmax)}</span>
      ${chips ? `<span class="gchips">${chips}</span>` : ''}
    </button>`;
}

// ---- 系統の画面：上の帯・地図・パネル・下のボタン ----
// p：開くパネル（'map' や null なら閉じたまま、undefined なら今のまま）。entering：外から入ったとき（前回からの結果を出す）
export async function screen(p, entering = false) {
  const { S } = A;
  if (!DEV.on) {
    if (!S.grid) await sync();
    if (!S.grid) return A.toast('問題データを読み込むと使えるようになります');
  }
  if (p !== undefined) U.panel = p === 'map' ? null : p;
  if (entering) {
    U.B = null;
    await sync();
    const g0 = G();
    if (!DEV.on && (g0.acc.hours >= 12 || g0.acc.notes.length)) {
      U.summary = Gm.takeSummary(g0);
      await save();
    }
    if (U.summary) U.panel = 'summary';
  }
  if (U.panel && U.panel !== 'summary' && !panelOk(U.panel)) U.panel = null;
  const g = G();
  sheetMode = null;
  sheetTargetKey = '';
  sheetFull = false;
  clearTimeout(panTimer);
  U.pendingPan = null;
  U.prevMidTop = null;
  A.show(
    `<div class="gscreen${U.B ? ' building' : ''}">
      <header class="gbar${eraImg(g) ? ' hasimg' : ''}" style="${eraImg(g)}"><button class="back" data-back>‹ ${DEV.demo ? '戻る' : 'ホーム'}</button><button class="ghud" data-hud aria-label="需給を開く">${hudHtml(g)}</button></header>
      ${devBand()}
      ${g.rebuild ? '<button class="btn primary gwide gwarn grebuild" data-rebuild>経営再建：手放すか、借入れを選ぶ</button>' : ''}
      <div class="gstat" data-chips>${chipsHtml(g)}</div>
      ${miniOn() ? `<button class="gmini" data-mini aria-label="需給を開く">${miniHtml(g)}</button>` : ''}
      <div class="gmid" data-mid>
        <div class="gmapbox" data-mapbox>${mapHtml(g)}</div>
        <div class="gmenu" data-menu></div>
        <section class="gbsheet" data-bsheet aria-hidden="true"><div class="gsgrab" data-grab role="button" tabindex="0" aria-label="シートの高さを変える"><i></i></div><div class="gsbody" data-sbody data-pin></div></section>
      </div>
      <div class="gtownview" data-townview hidden></div>
      <div class="gresultview" data-resultview hidden></div>
      <nav class="gdock" data-dock>${dockHtml(g)}</nav>
    </div>`,
    () => {
      S.view = 'grid';
      U.inGrid = true;
      A.on('[data-back]', 'click', () => {
        leaveGrid();
        if (DEV.demo) return exitDemo();
        U.summary = null;
        U.B = null;
        U.panel = null;
        U.sel = null;
        sheetMode = null;
        sheetFull = false;
        U.townView = null;
        U.resultView = null;
        A.home();
      });
      A.on('[data-hud]', 'click', (e) => (e.target.closest('[data-hstate]') ? nowSheet() : togglePanel('supply')));
      A.on('[data-mini]', 'click', () => togglePanel('supply'));
      bindChips();
      U.yenFx = Mn.yenFxState(g);
      A.on('[data-rebuild]', 'click', rebuildDialog);
      bindDock();
      bindDevBand();
      bindSheetGrab();
      bindMap();
      drawMap(); // 地図の箱の大きさを測ってから描き直す
      if (U.sel && !selOk()) U.sel = null;
      drawMenu();
      syncSheet(false, true);
      if (U.townView && Gm.nodeOf(g, U.townView)?.town) showTownViewDom(true);
      else U.townView = null;
      if (U.resultView && !DEV.on && g.years?.length) showResultViewDom();
      else U.resultView = null;
      syncWaveBaseline(g);
      effects(g);
      drainFreshLit(g);
      tutPlace();
      if (entering || AL.g !== G()) markSeen(); // 閉じていた間に起きたもの・切り替えた系統のものは、演出ではなく前回からの結果・状態の札で
      if (entering) offerTutorial();
      drainAlerts();
      drainMissions(); // 1.8.0 閉じていた間に達成したミッションも、開いたときに答え合わせのカード
    },
  );
}
const panelOk = (p) => ['build', 'run', 'supply', 'list', 'manage'].includes(p);
const selOk = () => (U.sel.kind === 'node' ? !!Gm.nodeOf(G(), U.sel.id) : U.sel.kind === 'hvdc' ? (G().hvdcs || []).some((h) => h.id === U.sel.id) : G().lines.some((l) => l.id === U.sel.id));

// 時間が進んだときの描き直し：帯・地図・下のボタンの数・パネル（入力中でなければ）。パネルの位置（スクロール）は残す
export function live() {
  if (!onGrid()) return;
  const g = G();
  const q = (s) => document.querySelector(s);
  q('[data-hud]').innerHTML = hudHtml(g);
  q('[data-chips]').innerHTML = chipsHtml(g);
  bindChips();
  const mini = q('[data-mini]');
  if (mini) mini.innerHTML = miniHtml(g);
  revenueFx(g);
  checkWave(g);
  drainFreshLit(g);
  if (U.resultView) {
    // 1.45.0 リザルト画面を開いている間は地図・パネル・リザルト本体の毎時差分更新をしない（過ぎた年なので）
    const bandEl = q('.gdevband [data-devops]');
    if (bandEl) bandEl.textContent = devSpeedText();
    return;
  }
  if (U.townView) {
    // 1.10.3 町を見る画面が開いている間は地図を描き直さず、町の画面だけ差分更新する
    U.townNeedMapSync = true;
    renderTownView(false);
    const bandEl = q('.gdevband [data-devops]');
    if (bandEl) bandEl.textContent = devSpeedText();
    if (!!g.rebuild !== !!q('[data-rebuild]')) screen();
    showYearSummary(g);
    drainMissions();
    return;
  }
  drawMap();
  q('[data-dock]').innerHTML = dockHtml(g);
  bindDock();
  const band = q('.gdevband [data-devops]');
  if (band) band.textContent = devSpeedText();
  const sb = q('[data-sbody]');
  const busy = sb?.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
  // パネル・詳細は入力中でなければ描き直す。早送り（1秒ごと）のときは4秒に1回まで（押した瞬間にボタンが入れ替わらないように）
  if (sheetMode === 'panel' && U.panel && U.panel !== 'summary' && U.panel !== 'build' && !busy && Date.now() - drawnAt > 4000) drawPanel(true);
  if (U.sel && !selOk()) U.sel = null;
  drawMenu();
  if (sheetMode === 'detail' && U.sel?.detail && !busy && Date.now() - detailAt > 4000) drawDetail(true);
  if (!!g.rebuild !== !!q('[data-rebuild]')) screen();
  showYearSummary(g);
  drainMissions(); // 1.8.0
}

// ---- 上の帯：日付と時代・コイン・収益・需要と届いた量・周波数・状態（375px で2行まで） ----
export function gridState(g) {
  const l = g.last;
  // 1.6.1：「まだ動いていない」は、発電所がないのか時間が止まっているのかが紛らわしかった。
  // 動いている発電所がない・まだ送っていないときは「発電なし」。まだ1時間も進んでいなくて時間が止まっている（開発者モードの停止）ときは「時間停止中」
  if (!l && DEV.on && !DEV.state.opts.speed) return { text: '時間停止中', cls: '' };
  if (!l || !g.plants.some((p) => p.readyAt <= g.t)) return { text: '発電なし', cls: l?.demand > 0 ? 'bad' : '' };
  if (Object.values(g.black).some((u) => u > g.t)) return { text: '全域停電', cls: 'bad' };
  if (l.shed) return { text: '負荷遮断', cls: 'bad' };
  if (l.demand - l.served > 0.01 * l.demand) return { text: '一部に届いていない', cls: 'bad' };
  if (Gm.freqNow(g) && Math.abs(l.x) > Gm.FREQ.ok) return { text: '周波数の乱れ', cls: 'warn' };
  return { text: '正常', cls: 'ok' };
}
// 1.8.0 上の帯の時代の横に、小さく「史実」「自由」（練習の東京では出さない）
const modeTag = (g) => (DEV.tut ? '' : `<i class="gmodetag m-${Gm.modeOf(g)}">${Gm.MODES[Gm.modeOf(g)].tag}</i>`);
function hudHtml(g) {
  const l = g.last;
  const st = gridState(g);
  // 需要と届いた量：単位がそろうときは1つにまとめる（例：需要 18.0／届 15.2 MW）
  const [dv, du] = kw(l?.demand || 0).split(' '), [sv, su] = kw(l?.served || 0).split(' ');
  const ds = du === su ? `需要 <b>${dv}</b>／届 <b>${sv}</b> ${du}` : `需要 <b>${dv}</b> ${du}／届 <b>${sv}</b> ${su}`;
  // 1.7.4：札（正常以外）を押すと「いま起きていること」（届いていない町と原因）。帯のほかの所は今までどおり需給
  const tap = st.cls === 'bad' || st.cls === 'warn';
  return `<span class="hr"><span class="hcell grow1">${eraName(g.era)}${modeTag(g)} ${timeShort(g)}</span><span class="hstate ${st.cls}"${tap ? ' data-hstate' : ''}>${st.text}${tap ? ' ›' : ''}</span></span>
    <span class="hr"><span class="hcell"><i class="hcoin" aria-label="コイン"></i><b>${coinText(balance())}</b></span><span class="hcell" data-yencell><i class="hyen" aria-hidden="true">¥</i>収益 <b class="${g.yen < 0 ? 'gneg' : ''}" data-yen>${yenShort(g.yen)}</b></span><span class="hcell grow1">${ds}</span>${Gm.freqNow(g) ? `<span class="hcell">${(Gm.freqNow(g) + (l?.x || 0)).toFixed(2)}Hz</span>` : ''}</span>`;
}

// ---- 下のボタン5つ ----
const DOCK = [
  ['build', '建設', '<path d="M4 20h16M6 20V9l6-4 6 4v11M10 20v-5h4v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'],
  ['run', '運転', '<circle cx="12" cy="13" r="7.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 13l4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 3v2" stroke="currentColor" stroke-width="1.8"/>'],
  ['supply', '需給', '<path d="M3 20h18M5 17l4-5 4 3 6-8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>'],
  ['list', '一覧', '<path d="M8 6h12M8 12h12M8 18h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="4" cy="6" r="1.4" fill="currentColor"/><circle cx="4" cy="12" r="1.4" fill="currentColor"/><circle cx="4" cy="18" r="1.4" fill="currentColor"/>'],
  ['manage', '経営', '<path d="M5 20V8l7-4 7 4v12M9 20v-6h6v6M3 20h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 9h4" stroke="currentColor" stroke-width="1.8"/>'],
];
export function dockHtml(g) {
  const badge = { list: g.incidents.length + g.apps.length, manage: g.rebuild ? 1 : 0 };
  const urgent = { list: g.incidents.length > 0, manage: !!g.rebuild };
  const cur = U.panel?.split(':')[0];
  return DOCK.map(([k, name, icon]) => `<button class="gdbtn${cur === k ? ' on' : ''}" data-dockp="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${name}</span>${badge[k] ? `<i class="gbadge${urgent[k] ? ' ng' : ''}">${k === 'manage' ? '!' : badge[k]}</i>` : ''}</button>`).join('');
}
export function bindDock() {
  document.querySelectorAll('[data-dockp]').forEach((el) => (el.onclick = () => togglePanel(el.dataset.dockp)));
}
// 同じボタンを押すと閉じる。建設モードの途中で別のパネルを開くと、建設モードはやめる
export function togglePanel(p) {
  if (U.townView) closeTownView();
  if (U.resultView) closeResultView();
  if (U.panel === p) return setPanel(null);
  if (p !== 'build') U.buildFor = null;
  setPanel(p);
}
// 下のボタンのパネル・地点詳細・建設カードを共通の1枚の下シートに出す。パネルを開くと地点のメニューは閉じる
export function setPanel(p) {
  if (p && U.B) {
    U.B = null;
    U.sel = null;
    document.querySelector('.gscreen')?.classList.remove('building');
  }
  if (p !== 'summary' && U.panel === 'summary') U.summary = null;
  U.panel = p;
  if (p !== 'build') U.whyOpen = null;
  if (!document.querySelector('[data-bsheet]')) return screen(p);
  document.querySelector('[data-dock]').innerHTML = dockHtml(G());
  bindDock();
  if (p) U.sel = null;
  drawMenu();
  syncSheet();
  if (p) tutEv(`panel:${p}`);
}
let drawnAt = 0;
export function drawPanel(keep = false) {
  if (sheetMode === 'panel' || U.panel) syncSheet(keep);
}

// ---- 1.14.2 共通の下シート（詳細・建設カード・場所を選ぶ帯・下のボタンのパネル） ----
function wantedSheetMode() {
  if (U.B) {
    const ready = U.B.kind === 'plant' || U.B.kind === 'fc' ? U.B.site : U.B.kind === 'line' || U.B.kind === 'hvdc' || U.B.kind === 'link' ? U.B.from && U.B.to : U.B.town;
    return ready ? 'bcard' : 'bbar';
  }
  if (U.panel) return 'panel';
  if (U.sel?.detail) return 'detail';
  return null;
}
function targetKeyOf(mode) {
  if (mode === 'detail') return `detail:${U.sel.kind}:${U.sel.id}`;
  if (mode === 'bcard') return `bcard:${U.B.kind}:${U.B.site || U.B.town || `${U.B.from}-${U.B.to}`}`;
  if (mode === 'bbar') return `bbar:${U.B.kind}:${U.B.from || ''}`;
  if (mode === 'panel') return `panel:${U.panel}`;
  return '';
}
export function fullH() {
  const mid = document.querySelector('[data-mid]');
  return Math.max(200, (mid?.clientHeight || 400) - 8);
}
export function halfH(mode) {
  const H = document.querySelector('.gscreen')?.clientHeight || window.innerHeight;
  const rate = mode === 'panel' && U.panel !== 'build' ? 0.54 : 0.46;
  return Math.min(fullH(), Math.max(180, Math.round(H * rate)));
}
function syncSheetSize() {
  const sh = document.querySelector('[data-bsheet]');
  if (!sh || !sheetMode) return;
  const auto = sheetMode === 'bbar' || sheetMode === 'bcard';
  sh.classList.toggle('auto', auto);
  sh.classList.toggle('full', !auto && sheetFull);
  sh.style.height = auto ? 'auto' : `${sheetFull ? fullH() : halfH(sheetMode)}px`;
}
export function syncSheet(keep = false, immediate = false) {
  const sh = document.querySelector('[data-bsheet]');
  const sb = document.querySelector('[data-sbody]');
  const scr = document.querySelector('.gscreen');
  if (!sh || !sb) return;
  const mode = wantedSheetMode();
  if (!mode) {
    sheetMode = null;
    sheetTargetKey = '';
    sheetFull = false;
    sh.classList.remove('open', 'full', 'auto');
    sh.removeAttribute('data-bcard');
    sh.setAttribute('aria-hidden', 'true');
    sb.removeAttribute('data-detail');
    sb.removeAttribute('data-bbar');
    scr?.classList.remove('gsheet-on');
    if (syncMidBox()) drawMap();
    return;
  }
  const prevMode = sheetMode;
  const prevKey = sheetTargetKey;
  const nextKey = targetKeyOf(mode);
  const isNewOpen = !prevMode;
  const isTargetChanged = nextKey !== prevKey;
  sheetMode = mode;
  sheetTargetKey = nextKey;
  if (mode === 'bbar' || mode === 'bcard') sheetFull = false;
  else if (!keep && isTargetChanged) sheetFull = false;
  scr?.classList.add('gsheet-on');
  if (syncMidBox()) drawMap();
  const scrollTop = keep ? sb.scrollTop : 0;
  sh.toggleAttribute('data-bcard', mode === 'bcard');
  sb.toggleAttribute('data-detail', mode === 'detail');
  sb.toggleAttribute('data-bbar', mode === 'bbar');
  if (mode === 'detail') renderDetailInto(sb);
  else if (mode === 'bcard') renderBuildCardInto(sb);
  else if (mode === 'bbar') renderBuildBarInto(sb);
  else renderPanelInto(sb);
  sb.querySelectorAll('[data-gord]').forEach((el) => el.addEventListener('click', (e) => goRd(e.currentTarget.dataset.gord)));
  syncSheetSize();
  if (isNewOpen && !immediate && !still()) void sh.offsetWidth;
  sh.classList.add('open');
  sh.setAttribute('aria-hidden', 'false');
  sb.scrollTop = scrollTop;
  if (!keep && (isNewOpen || isTargetChanged) && (mode === 'detail' || mode === 'bcard')) {
    requestAnimationFrame(() => panIfHidden());
  }
  tutFollow();
}
function renderPanelInto(sb) {
  drawnAt = Date.now();
  const g = G(), lc = learningNow();
  const [k, id] = U.panel.split(':');
  const body = { build: buildPanel, run: runPanel, supply: supplyPanel, list: listPanel, manage: managePanel, summary: summaryPanel, node: nodePanel, line: linePanel, hvdc: hvdcPanel }[k](g, lc, id);
  sb.innerHTML = `<div class="gphead"><h2>${body.title}</h2><button class="btn small" data-pclose aria-label="閉じる">閉じる</button></div>${body.html}`;
  const $ = (s) => sb.querySelector(s);
  const onAll = (s, ev, fn) => sb.querySelectorAll(s).forEach((el) => el.addEventListener(ev, fn));
  onAll('[data-pclose]', 'click', () => setPanel(null));
  onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
  body.bind?.({ $, onAll, g, lc });
  bindOutlook(sb);
}
function bindSheetGrab() {
  const g = document.querySelector('[data-grab]');
  const sh = document.querySelector('[data-bsheet]');
  if (!g || !sh) return;
  const closeNow = () => {
    if (sheetMode === 'bbar' || sheetMode === 'bcard') exitBuild();
    else if (sheetMode === 'panel') setPanel(null);
    else if (sheetMode === 'detail') closeSel();
  };
  const toggleStep = () => {
    if (sheetMode !== 'detail' && sheetMode !== 'panel') return;
    sheetFull = !sheetFull;
    syncSheetSize();
    setTimeout(() => { panIfHidden(); tutFollow(); }, still() ? 0 : 260);
  };
  let y0 = 0, h0 = 0, moved = false, dragging = false;
  g.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    dragging = true;
    y0 = e.clientY;
    h0 = sh.offsetHeight;
    moved = false;
    sh.classList.add('drag');
    try { g.setPointerCapture?.(e.pointerId); } catch {}
  });
  g.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const d = y0 - e.clientY;
    if (Math.abs(d) > 4) moved = true;
    if (!moved) return;
    if (sheetMode === 'bbar' || sheetMode === 'bcard') {
      const pull = Math.max(0, e.clientY - y0);
      sh.style.transform = pull ? `translateY(${pull}px)` : '';
    } else {
      sh.style.height = `${Math.max(80, Math.min(fullH(), h0 + d))}px`;
    }
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    sh.classList.remove('drag');
    if (sheetMode === 'bbar' || sheetMode === 'bcard') {
      const pull = e.type === 'pointercancel' ? 0 : e.clientY - y0;
      sh.style.transform = '';
      if (moved && pull > 50) closeNow();
      return;
    }
    if (!moved) return toggleStep();
    const h = sh.offsetHeight;
    const hh = halfH(sheetMode), fh = fullH();
    if (h < hh * 0.6) return closeNow();
    sheetFull = h > (hh + fh) / 2;
    syncSheetSize();
    setTimeout(() => { panIfHidden(); tutFollow(); }, still() ? 0 : 260);
  };
  g.addEventListener('pointerup', end);
  g.addEventListener('pointercancel', end);
  g.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleStep();
    }
  });
}

// 時代が進んだとき・全域停電からの復旧・1年のまとめ（演出ありでは少し派手に）
function effects(g) {
  if (g.eraUp) {
    const E = Gm.ERAS[g.eraUp - 1];
    // 1.6.0：開いたエリアと、その時代の史実（確かめたものだけ。自分の選び方と比べられるように）
    const opened = Gm.openedAreas(g, g.eraUpFrom ?? g.eraUp - 1, g.eraUp);
    const ms = Gm.newMissions(g, g.eraUpFrom ?? g.eraUp - 1, g.eraUp); // 1.8.0 新しく出たミッション（史実モード）
    const fromEra = g.eraUpFrom ?? g.eraUp - 1;
    const tramEra = fromEra < 2 && g.eraUp >= 2 ? Gm.eraTramHint(g) : '';
    const lines = Gm.isJapan(g) ? [...(opened.length ? [`${opened.join('・')}が開いた（建てられる範囲が広がった）`] : []), ...(tramEra ? [tramEra] : []), ...(J.ERA_FACTS[g.eraUp] || []).map((f) => `史実：${f}`), ...ms.map((m) => `新しいミッション：${m.name}（一覧の「ミッション」）`)] : [];
    overlay(`era${Math.min(g.eraUp, Gm.PIC_ERA_MAX)}`, `時代が進んだ：${E.name}`, `新しい設備と需要が登場する。${g.eraUp === 2 && !Gm.hzList(g).length && !g.hz ? '交流の発電機を、まだ周波数のない網に初めて建てるとき、周波数（50 Hz／60 Hz）を選ぶ。' : ''}`, [523.3, 659.3, 784, 1046.5], lines);
    document.querySelector('.goverlay.gbig .gbigcap small')?.replaceChildren(E.year.replace('〜', '年〜'));
    delete g.eraUp;
    delete g.eraUpFrom;
    save();
  } else if (g.blackoutFx && !Object.values(g.black).some((u) => u > g.t)) {
    overlay('recover', '全域停電から復旧した', '町に明かりが戻った。予備力の目標と、最大の発電機1台分を見比べてみよう。', [392, 523.3, 659.3], [], () => triggerWave(g, 'lit'));
    delete g.blackoutFx;
    save();
  } else {
    showYearSummary(g);
  }
}
// lines：本文の下に出す短い行（1.6.0：開いたエリア・その時代の史実）
// 1.8.2：絵を画面いっぱいに大きく。絵の上に名前と年、少しずつ寄っていく動き（演出あり。動きを減らす設定・シンプルでは止めた絵）。そのあと文と行
export function overlay(picKey, title, text, notes, lines = [], onClose = null) {
  const ov = document.createElement('div');
  const src = picSrc(PIC[picKey]);
  ov.className = `goverlay${src ? ' gbig' : ''}`;
  const body = `<h2>${A.esc(title)}</h2><p>${A.esc(text)}</p>${lines.length ? `<ul class="govlines">${lines.map((v) => `<li>${A.esc(v)}</li>`).join('')}</ul>` : ''}<button class="btn primary" data-close>閉じる</button>`;
  ov.innerHTML = src
    ? `<div class="gbigpic"><img src="${src}" alt=""><div class="gbigcap"><small></small><b>${A.esc(title.replace(/^.*：/, ''))}</b></div></div><div class="gov">${body}</div>`
    : `<div class="gov">${pic(picKey, 'wide')}${body}</div>`;
  document.body.append(ov);
  seen(PIC[picKey]);
  chime(notes.map((f, i) => [f, i * 0.12]));
  ov.querySelector('[data-close]').onclick = () => {
    ov.remove();
    onClose?.();
    showYearSummary(G());
    drainAlerts();
  };
}

// ---- 開発者モード（1.5.1）：経営のパネルのバージョン番号を5回押すと入る。本番とは別の系統（kv「gridDev」）で動かす ----
export function versionHtml() {
  return `<p class="note center">地図：地球地図日本（国土地理院。海岸線・川・湖）を加工して作成、県境は Natural Earth（1:10m）、標高は NOAA ETOPO 2022。主な島だけを描いています（沖縄・小笠原・北方の島々は描いていません）。県境は今のもの。<button class="link" data-sources>出典の一覧</button></p>
    <p class="note center"><button class="link gver" data-ver>版 ${A.esc(window.APP_VERSION || '')}</button></p>`;
}
export function bindVersion(onAll) {
  onAll('[data-sources]', 'click', sourcesSheet);
  onAll('[data-ver]', 'click', () => {
    if (DEV.tut) return;
    if (DEV.on) return devSheet();
    const now = Date.now();
    DEV.taps = now - DEV.tapAt < 1500 ? DEV.taps + 1 : 1;
    DEV.tapAt = now;
    if (DEV.taps >= 5) {
      DEV.taps = 0;
      enterDevDialog();
    } else if (DEV.taps >= 3) A.toast(`あと ${5 - DEV.taps} 回で開発者モード`);
  });
}
function enterDevDialog() {
  sheet(
    `<h2>開発者モードに入る</h2>
    <p>本番とは別の系統で、コイン無制限・学習の条件を無視・早送り・時代やレベルの選択・事故と出来事をすぐ起こす、などを試せます。</p>
    <p class="small">本番の系統・回答記録・コイン・称号・カレンダー・継続日数には一切書きません。バックアップにも入りません。抜けると本番の系統に戻り、開発者の系統は次に入ったときの続きになります。</p>
    <button class="btn primary gwide" data-devin>入る</button>`,
    ({ onAll, close }) => onAll('[data-devin]', 'click', async () => (close(), enterDev())),
  );
}
async function enterDev() {
  const now = Date.now();
  DEV.state = Dv.normalize(DEV.devState || (await A.db.getKV(Dv.DEV_KEY)), now);
  DEV.devState = DEV.state;
  DEV.state.grid.realAt = now; // 開発者の系統は、入っている間だけ進む
  DEV.on = true;
  U.summary = null;
  U.B = null;
  U.sel = null;
  U.panel = null;
  U.townView = null;
  U.resultView = null;
  Gm.applyLearning(G(), learningNow());
  delete G().eraUp;
  delete G().eraUpFrom;
  await save();
  A.toast('開発者モードに入った');
  screen(null);
}
async function exitDev() {
  if (DEV.running) return A.toast('早送りの途中です');
  await save();
  DEV.on = false;
  U.summary = null;
  U.B = null;
  U.sel = null;
  U.panel = null;
  U.townView = null;
  U.resultView = null;
  document.querySelector('.modal.gsheet')?.remove();
  await sync();
  A.toast('本番の系統に戻った');
  screen(null);
}
// ---- 1.5.3 デモ：問題データなしで試す（データ管理の「動く系統を試す（デモ）」、URL の ?demo）。kv「gridDemo」 ----
// 本番の kv「grid」・回答記録・コイン（gachaLog）などには書かない（書き込みはすべて makeStore を通る）
export const wantsDemo = Dv.wantsDemo;
// 1.66.0 続きがあれば「続きから／最初から」、始めたばかりならチュートリアルをすすめる（ask: false は出さない。チュートリアルから戻ったとき）
export async function enterDemo({ ask = true } = {}) {
  if (DEV.running) return;
  if (DEV.on) await save();
  const now = Date.now();
  DEV.state = Dv.normalize(await A.db.getKV(Dv.DEMO_KEY), now, { demo: true });
  DEV.state.grid.realAt = now; // デモの系統は、開いている間だけ進む
  Object.assign(DEV.state.grid, { mode: 'history', noMissions: true, acRules: true }); // 1.8.0：デモは史実モード（ミッションは出さない）、1.41.0：デモのみ交流潮流の決まりをお試し
  Object.assign(DEV, { on: true, tut: false, demo: true, key: Dv.DEMO_KEY });
  U.summary = null;
  U.B = null;
  U.sel = null;
  U.panel = null;
  U.townView = null;
  U.resultView = null;
  Gm.applyLearning(G(), learningNow());
  delete G().eraUp;
  delete G().eraUpFrom;
  await save();
  await screen(null);
  if (ask) demoStartSheet();
}
// 1.67.3 ほかのページから「戻る」で開いたとき（読み込み直さずに前の画面が出る）も、始め方を選べるように
export function demoReturn(search) {
  if (DEV.demo && !DEV.tut && !DEV.running && wantsDemo(search) && !document.querySelector('.modal, .goverlay')) demoStartSheet();
}
function demoStartSheet() {
  const g = G();
  const tut = '<button class="btn gwide" data-demotut>チュートリアルを見る（5分ほど）</button>';
  if (Mn.isFreshGrid(g))
    return sheet(
      `<h2>動く系統のデモ</h2>
      <p>発電所を建て、線を引いて、町に電気を届けるゲームです。はじめての人は、練習の東京で動かし方をひととおり試せます。</p>
      <div class="gbtns2"><button class="btn" data-demogo>すぐ始める</button><button class="btn primary" data-demotut>チュートリアルを見る</button></div>
      <p class="small">チュートリアルは5分ほどです。あとからでも、経営のパネルの「そのほか」で見られます。</p>`,
      bindDemoStart,
    );
  sheet(
    `<h2>デモの続き</h2>
    <p>前に開いたデモの続きがあります：<b>${A.esc(eraName(g.era || 1))} ・ ${Gm.yearOf(g.t) + 1}年目 ・ ${A.esc(Gm.placeName(g))}</b></p>
    <div class="gbtns2"><button class="btn" data-demonew>最初から</button><button class="btn primary" data-demogo>続きから</button></div>
    <p class="small">「最初から」を選ぶと、このデモの続きは消えます（本番の系統・記録は変わりません）。</p>
    ${tut}`,
    bindDemoStart,
  );
}
function bindDemoStart({ onAll, close }) {
  onAll('[data-demogo]', 'click', close);
  onAll('[data-demotut]', 'click', () => (close(), startTutorial()));
  onAll('[data-demonew]', 'click', async () => {
    close();
    await A.db.putKV(Dv.DEMO_KEY, Dv.newDevState(Date.now(), 'japan', null, { demo: true }));
    DEV.on = false; // いまの続きを保存し直さない
    DEV.demo = false;
    await enterDemo({ ask: false });
    demoStartSheet();
  });
}
async function exitDemo() {
  if (DEV.running) return A.toast('早送りの途中です');
  leaveGrid();
  await save();
  Object.assign(DEV, { on: false, demo: false, key: Dv.DEV_KEY, state: DEV.devState || null });
  U.summary = null;
  U.B = null;
  U.sel = null;
  U.panel = null;
  U.townView = null;
  U.resultView = null;
  document.querySelector('.modal.gsheet')?.remove();
  A.home();
}
// デモで「対処を選ぶ」：問題データがないので問題は出さない（標準の被害で片づける）
export function demoNoQuestion(inc) {
  const gg = G();
  const canConsult = (inc.key === 'motor' || inc.key === 'factoryPf') && inc.town && (gg.era || 1) >= Gm.MACH_MIN_ERA && gg.loads.some((l) => l.town === inc.town && l.type === 'factory');
  const motorBtn = inc.key === 'motor' && inc.town ? '<button class="btn small primary" data-gomotor>拡大図で見る</button>' : '';
  const consultBtn = canConsult ? `<button class="btn small${inc.key === 'factoryPf' ? ' primary' : ''}" data-goconsult>この工場の相談に行く</button>` : '';
  const extraBtns = motorBtn || consultBtn ? `<p class="gincbtns">${motorBtn}${consultBtn}</p>` : '';
  const motorAct = inc.key === 'motor' && inc.town ? { label: '拡大図で見る', onClick: () => openMotorFromGrid(inc.town, 'start') } : canConsult ? { label: '工場の相談へ', onClick: () => openConsultForTownFromGrid(inc.town, inc.key) } : null;
  sheet(
    `<h2>${A.esc(Gm.INCIDENTS[inc.key].title)}</h2>
    <p class="small">${A.esc(inc.what || '')}</p>
    <p>この事故の問題は、デモには入っていません。本番では、ここで4択の対処を選びます（正しいと被害が小さく、誤ると大きくなります）。</p>
    ${extraBtns}
    <button class="btn primary gwide" data-settle>標準の被害で片づける</button>
    <p class="small">閉じると、ゲームの1日たったときに標準の被害で片づきます。</p>`,
    ({ onAll, close }) => {
      onAll('[data-gomotor]', 'click', () => (close(), openMotorFromGrid(inc.town, 'start')));
      onAll('[data-goconsult]', 'click', () => (close(), openConsultForTownFromGrid(inc.town, inc.key)));
      onAll('[data-settle]', 'click', async () => {
        const g = G();
        const repair0 = g.acc.repair;
        Dv.settleIncident(g, inc.id);
        const fxLine = incidentEffectLine((inc.cost || 0) + (g.acc.repair - repair0), Gm.incidentDownHours(g, inc));
        await save();
        close();
        await screen();
        act('incident', { title: Gm.INCIDENTS[inc.key].title, settled: true, text: fxLine }, motorAct);
      });
    },
  );
}
const devSpeedText = () => `${DEV.state.opts.speed ? `×${DEV.state.opts.speed}` : '停止中'} ・ 操作`;
export function devBand() {
  if (DEV.demo)
    return `<div class="gdevband gdemoband"><span><b>デモ（記録には残りません）</b><small>問題データなしで試せます</small></span>
    <span class="gdevbtns"><button class="btn small" data-devops>${devSpeedText()}</button><button class="btn small" data-devout>抜ける</button></span></div>`;
  if (DEV.tut) return `<div class="gdevband gtutband"><span><b>チュートリアル（練習の東京）</b><small>${tutWords('本番の系統・コイン・記録は変わりません')}</small></span></div>`;
  if (!DEV.on) return '';
  return `<div class="gdevband"><span><b>開発者モード</b><small>本番の記録には影響しません</small></span>
    <span class="gdevbtns"><button class="btn small" data-devops>${devSpeedText()}</button><button class="btn small" data-devout>抜ける</button></span></div>`;
}
export function bindDevBand() {
  A.on('[data-devops]', 'click', devSheet);
  A.on('[data-devout]', 'click', () => (DEV.demo ? exitDemo() : exitDev()));
}
// 現実の時刻に合わせて開発者の系統を進める（×10・×100 は1秒ごとに見る）
async function devTick() {
  if (!DEV.on || DEV.tut || DEV.running || document.hidden || (!A?.S.data && !DEV.demo)) return;
  const g = G();
  const n = Dv.dueSteps(g, Date.now(), DEV.state.opts.speed);
  if (!n) return;
  const before = Mn.underWork(g);
  Dv.advance(g, learningNow(), n, DEV.state.money);
  if (onGrid()) announceDone(g, before);
  collectAlerts();
  if (Date.now() - DEV.savedAt > 5000) {
    DEV.savedAt = Date.now();
    save();
  }
  if (idle()) live();
  else devSheetLive();
}
const devSheetLive = () => {
  const el = document.querySelector('.modal.gsheet [data-devclock]');
  if (el) el.textContent = `${timeLabel(G())} ・ 島 ${G().islandNo}（${Gm.placeName(G())}）`;
};
function devSheet() {
  const g = G(), o = DEV.state.opts, real = learningBase(), lc = learningNow();
  const perfNow = Math.round((o.perf ?? 0) * 100);
  const ys = Dv.yenState(g); // 1.15.4
  const incs = Object.entries(Gm.INCIDENTS).map(([k, D]) => `<option value="${k}">${A.esc(D.title)}</option>`).join('');
  const evs = Object.entries(Gm.EVENTS).map(([k, E]) => `<option value="${k}">${A.esc(E.name)}（${A.esc(E.text)}）</option>`).join('');
  sheet(
    `<h2>${DEV.demo ? 'デモの操作' : '開発者モードの操作'}</h2>
    <p class="small" data-devclock>${timeLabel(g)} ・ 島 ${g.islandNo}（${A.esc(Gm.placeName(g))}）</p>
    ${DEV.demo ? '' : `<h3>モード</h3><div class="gseg">${['history', 'free'].map((k) => `<button class="btn small ${Gm.modeOf(g) === k ? 'on' : ''}" data-devmode="${k}">${Gm.MODES[k].name}</button>`).join('')}</div><p class="small">開発者の系統のモード（史実モードではミッションと 1939 年の渇水が出る）。系統はそのまま。</p>`}
    <h3>時間</h3>
    <div class="gseg">${Dv.SPEEDS.map((v) => `<button class="btn small ${o.speed === v ? 'on' : ''}" data-speed="${v}">${v ? `×${v}` : '一時停止'}</button>`).join('')}</div>
    <div class="gseg"><button class="btn small" data-jump="day">1日進める</button><button class="btn small" data-jump="week">1週間進める</button><button class="btn small" data-jump="year">1年進める</button></div>
    <div class="gprog" data-prog hidden><i></i><span></span></div>
    <h3>コイン</h3>
    <label class="row"><input type="checkbox" data-coins ${o.coins === 'unlimited' ? 'checked' : ''}><span>コイン無制限<small>建てても残高が減らない。外すと、開発者モードだけの残高から引く（本番のコインは使わない）</small></span></label>
    ${o.coins === 'unlimited' ? '' : `<label class="row"><span>開発者モードの残高</span><input type="number" min="0" step="1000" value="${Math.round(o.devCoins)}" data-devcoins class="gnum"></label>`}
    <h3>収益（円）</h3>
    <p class="small">いま：残高 ${yen(ys.yen)} ・ 借入れの残り ${ys.debt > 0 ? yen(ys.debt) : 'なし'}${ys.loan ? '（返済中）' : ''} ・ ${ys.rebuild ? '<b class="gng">経営再建中</b>' : '経営再建ではない'}</p>
    <label class="row"><span>収益の残高（円）</span><input type="number" step="10000" value="${Math.round(ys.yen)}" data-devyen class="gnum"></label>
    <div class="gseg gwrap"><button class="btn small" data-yenadd="100000">＋10万円</button><button class="btn small" data-yenadd="1000000">＋100万円</button><button class="btn small" data-yenclear ${ys.debt > 0 || ys.loan || ys.rebuild || ys.yen < 0 ? '' : 'disabled'}>借入れと経営再建を解く</button></div>
    <p class="small">${DEV.demo ? 'デモ' : '開発者'}の系統だけを変えます（本番の系統・記録・コインは変わりません）。マイナスも入れられます（赤字を試す）。</p>
    <h3>学習</h3>
    <label class="row"><input type="checkbox" data-gates ${o.ignoreGates ? 'checked' : ''}><span>学習の条件を無視<small>すべての種類が建てられる（建設の条件・設計図をすべて開く）</small></span></label>
    <label class="row"><input type="checkbox" data-devtechs ${o.ignoreTechs ? 'checked' : ''}><span>技術の研究を無視<small>時代の技術をすべて研究済みとして扱う</small></span></label>
    ${o.ignoreTechs ? '' : `<div class="gdevt"><div class="gseg gwrap"><button class="btn small" data-devtall="1">この時代を研究済みに</button><button class="btn small" data-devtall="0">未研究に戻す</button></div>${Gm.techsOfEra(g.era || 1).map((t) => `<label class="row"><input type="checkbox" data-devt="${t.id}" ${Gm.techDone(g, t.id) ? 'checked' : ''}><span>${A.esc(t.name)}</span></label>`).join('')}</div>`}
    <label class="row"><input type="checkbox" data-perfon ${o.perf != null ? 'checked' : ''}><span>性能の単元の定着の割合を選ぶ<small>外すと本番の記録の値（熱効率・故障・工期などに効く）</small></span></label>
    ${o.perf != null ? `<label class="row"><input type="range" min="0" max="100" step="5" value="${perfNow}" data-perf><b data-perfv>${perfNow}%</b></label>` : ''}
    <h3>時代とレベル</h3>
    <label class="row"><span>レベル</span><input type="number" min="1" max="60" value="${o.level ?? real.level}" data-level class="gnum"></label>
    <label class="row"><span>時代</span><select data-era><option value="">レベルから決める</option>${Gm.ERAS.filter((e) => e.n <= Gm.MAX_ERA).map((e) => `<option value="${e.n}" ${o.era === e.n ? 'selected' : ''}>${e.name}（${e.year}）</option>`).join('')}</select></label>
    <p class="small">時代を変えても、町の契約は前のままです。電灯だけの町は昼の需要が 0 なので、申し込みを受けると昼の需要も増えます。</p>
    <label class="row"><span>定着の問題数</span><input type="number" min="0" max="5000" value="${o.mastered ?? real.mastered}" data-mastered class="gnum"></label>
    <p class="small">いま：Lv ${lc.level} ・ ${eraName(g.era || 1)} ・ 定着 ${lc.mastered}問 ・ 需要の上限 ${kw(Gm.gridDmax(g, lc))}${DEV.demo ? '' : `（本番の記録は Lv ${real.level}・定着 ${real.mastered}問）`}</p>
    <button class="btn small" data-devreal>${DEV.demo ? '最初の値に戻す' : '本番の記録の値に戻す'}</button>
    <h3>事故・出来事をすぐ起こす</h3>
    <div class="grow gpick"><select data-inckey>${incs}</select><button class="btn small" data-incgo>起こす</button></div>
    <div class="grow gpick"><select data-evkey>${evs}</select><button class="btn small" data-evgo>起こす</button></div>
    <p class="small">${DEV.demo ? 'デモで問題が出るのは、電灯が暗い・並列投入・発電機の停止・送電線の過負荷・雷の5つです（ほかの事故は標準の被害で片づきます）。' : '事故の問題も解けます（回答記録には残りません。正誤だけをゲームに反映します）。'}対象の設備がなければ、対象なしで起きます。</p>
    <h3>始める町を選んでリセット</h3>
    <div class="gseg gwrap">${J.START_TOWNS.map((s) => `<button class="btn small" data-devreset="japan:${s.id}">${A.esc(s.label)}</button>`).join('')}</div>
    <div class="gseg gwrap">${Gm.OLD_TERRAINS.map((k) => `<button class="btn small" data-devreset="${k}:">${Gm.TERRAINS[k].name}（古い島）</button>`).join('')}</div>
    <p class="small">選んだ町（または古い島）で、${DEV.demo ? 'デモ' : '開発者'}の系統を最初からやり直します（本番の系統は変わりません）。地図は2本指・ホイールで拡大・移動できます。</p>`,
    ({ q: $, onAll, close }) => {
      const set = async (patch) => {
        Object.assign(o, patch);
        const l2 = learningNow();
        if (l2.devEra != null && l2.devEra !== G().era) {
          G().era = l2.devEra;
          (G().eraTechs ||= {})[G().era] = Gm.techsOfEraReq(G().era).map((t) => t.id);
        } else if (l2.era < G().era) {
          G().era = l2.era;
        } else {
          Gm.applyLearning(G(), l2);
        }
        await save();
        close();
        await screen();
        devSheet();
      };
      onAll('[data-speed]', 'click', (e) => {
        G().realAt = Date.now();
        set({ speed: Number(e.currentTarget.dataset.speed) });
      });
      onAll('[data-jump]', 'click', (e) => devJump(e.currentTarget.dataset.jump, $));
      onAll('[data-devmode]', 'click', async (e) => {
        G().mode = e.currentTarget.dataset.devmode === 'free' ? 'free' : 'history';
        await save();
        close();
        await screen();
        devSheet();
      });
      $('[data-coins]').onchange = (e) => set(e.target.checked ? { coins: 'unlimited' } : { coins: 'limited', devCoins: o.devCoins || (DEV.demo ? 300000 : A.walletNow().balance) });
      onAll('[data-devcoins]', 'change', (e) => set({ devCoins: Math.max(0, Number(e.target.value) || 0) }));
      // 1.15.4 収益（円）と借入れ：開発者・デモの系統（G()）だけを変え、その kv にだけ保存する
      const yenDone = async (msg) => {
        await save();
        close();
        await screen();
        band(msg);
        devSheet();
      };
      onAll('[data-devyen]', 'change', (e) => {
        if (!Dv.setYen(G(), e.target.value)) return A.toast('数を入れてください');
        yenDone(`収益を ${yen(G().yen)}にした`);
      });
      onAll('[data-yenadd]', 'click', (e) => {
        Dv.setYen(G(), G().yen + Number(e.currentTarget.dataset.yenadd));
        yenDone(`収益を ${yen(G().yen)}にした`);
      });
      onAll('[data-yenclear]', 'click', () => {
        Dv.clearDebt(G());
        yenDone('借入れと経営再建を解いた');
      });
      $('[data-gates]').onchange = (e) => set({ ignoreGates: e.target.checked });
      $('[data-devtechs]').onchange = (e) => set({ ignoreTechs: e.target.checked });
      onAll('[data-devt]', 'change', async (e) => {
        const id = e.currentTarget.dataset.devt;
        (G().tech ||= {})[id] = e.currentTarget.checked ? { t: G().t, dev: true } : false;
        Gm.tryAdvanceEra(G(), learningNow());
        await save();
        close();
        await screen();
        devSheet();
      });
      onAll('[data-devtall]', 'click', async (e) => {
        const on = e.currentTarget.dataset.devtall === '1';
        for (const t of Gm.techsOfEra(G().era || 1)) (G().tech ||= {})[t.id] = on ? { t: G().t, dev: true } : false;
        if (on) Gm.tryAdvanceEra(G(), learningNow());
        await save();
        close();
        await screen();
        devSheet();
      });
      $('[data-perfon]').onchange = (e) => set({ perf: e.target.checked ? o.perf ?? 0.5 : null });
      onAll('[data-perf]', 'input', (e) => ($('[data-perfv]').textContent = `${e.target.value}%`));
      onAll('[data-perf]', 'change', (e) => set({ perf: Number(e.target.value) / 100 }));
      $('[data-level]').onchange = (e) => set({ level: Math.max(1, Math.round(Number(e.target.value) || 1)) });
      $('[data-era]').onchange = (e) => set({ era: e.target.value ? Number(e.target.value) : null });
      $('[data-mastered]').onchange = (e) => set({ mastered: Math.max(0, Math.round(Number(e.target.value) || 0)) });
      onAll('[data-devreal]', 'click', () => set({ level: null, era: null, mastered: null, perf: null }));
      onAll('[data-incgo]', 'click', async () => {
        const r = Dv.triggerIncident(G(), learningNow(), $('[data-inckey]').value, DEV.demo ? 'デモ' : '開発者モード', DEV.state.money);
        await save();
        if (!r.ok) return A.toast(r.why);
        close();
        await screen();
        collectAlerts(); // 1.5.3：起きたときの演出（暗転 → 絵 → 赤い太字）から「対処を選ぶ」
      });
      onAll('[data-evgo]', 'click', async () => {
        const r = Dv.triggerEvent(G(), learningNow(), $('[data-evkey]').value);
        await save();
        if (!r.ok) return A.toast(r.why);
        close();
        await screen();
        collectAlerts();
      });
      onAll('[data-devreset]', 'click', async (e) => {
        const [terrain, start] = e.currentTarget.dataset.devreset.split(':');
        const g2 = Dv.freshGrid(Date.now(), terrain, undefined, start || null);
        if (DEV.state.opts.era != null) {
          g2.era = DEV.state.opts.era;
          (g2.eraTechs ||= {})[g2.era] = Gm.techsOfEraReq(g2.era).map((t) => t.id);
        }
        g2.mode = DEV.demo ? 'history' : Gm.modeOf(G()); // 1.8.0：開発者の系統はモードを引き継ぐ。デモは史実モード（ミッションなし）
        if (DEV.demo) (g2.noMissions = true), (g2.acRules = true);
        store.setGrid(g2);
        DEV.state.money = [];
        U.summary = null;
        U.B = null;
        U.sel = null;
        U.panel = null;
        U.townView = null;
        U.resultView = null;
        await save();
        close();
        A.toast(`${DEV.demo ? 'デモ' : '開発者'}の系統を最初から（${Gm.placeName(g2)}）`);
        screen(null);
      });
    },
  );
}
// 1日・1週間・1年進める（1年は約1.6万刻みなので、進み具合を出す）
async function devJump(kind, $) {
  if (DEV.running) return;
  DEV.running = true;
  const n = Dv.JUMPS[kind];
  const bar = $('[data-prog]');
  bar.hidden = false;
  const prog = (d) => {
    bar.querySelector('i').style.width = `${(d / n) * 100}%`;
    bar.querySelector('span').textContent = `${d.toLocaleString('ja-JP')} ／ ${n.toLocaleString('ja-JP')} 刻み`;
    devSheetLive();
  };
  prog(0);
  const before = Mn.underWork(G());
  try {
    await Dv.run(G(), learningNow(), n, { money: DEV.state.money, onProgress: prog, chunk: 300 });
    G().realAt = Date.now();
    await save();
  } finally {
    DEV.running = false;
  }
  document.querySelector('.modal.gsheet')?.remove();
  await screen();
  announceDone(G(), before);
  collectAlerts();
  if (!AL.busy && !document.querySelector('.gmcard')) devSheet(); // 起きたことの演出・ミッションの答え合わせがあれば、そちらを先に
}
