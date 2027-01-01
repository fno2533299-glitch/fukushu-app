// 動く系統の画面（1.14.5 で gridui.js から分けた）：町を見るの切り替え・地図・拡大したときの景色
// 共有の状態（2つ以上のファイルが書き換える変数）は gridstate.js の U

import * as Gm from './grid.js';
import * as Mn from './gridmenu.js';
import * as Art from './gridart.js';
import { JAPAN_BOUNDS, JAPAN_HZ_LINE } from './japan.js';
import { JAPAN_TERRAIN, JAPAN_PREF_LINES, JAPAN_PREFS } from './japan_terrain.js';
import * as Mg from './mapgeo.js';
import * as Mc from './mapcanvas.js';
import * as Tw from './gridtown.js';
import { U } from './gridstate.js';
import {
  A, bindDock, DEV, dockHtml, eraName, fullH, G, halfH, kw, learningNow, onGrid, pct, pic, PIC, picSrc, seen, setPanel, sheetFull, sheetMode,
  syncSheet,
} from './gridui.js';
import { mapAnimOn, markOf, marks, still, terrainOn, waveOf } from './gridfx.js';
import { buildTap, candidates, closeSel, drawMenu, goUnit, openSel, pick, sheet, unitButtons } from './gridsel.js';
import { bindOutlook, outlookHtml, townSupplyText } from './griddetail.js';
import { tutEv, tutFollow, openConsultFromGrid, openConsultListFromGrid, openMotorFromGrid, openPlantFromGrid } from './gridquiz.js';
import * as Cu from './gridctrlui.js';
import { cue } from './gridsnd.js';

export let panTimer = 0;
// ---- 1.10.3 町を見る（案1）：地図を描き直さずに隠して切り替え、SVG は差分更新 ----
export function openTownView(id) {
  const g = G();
  if (!Gm.nodeOf(g, id)?.town) return;
  U.townView = id;
  U.townNeedMapSync = false;
  U.sel = null;
  U.panel = null;
  U.B = null;
  const dock = document.querySelector('[data-dock]');
  if (dock) (dock.innerHTML = dockHtml(g)), bindDock();
  syncSheet();
  drawMenu();
  showTownViewDom(true);
}
export function closeTownView() {
  if (!U.townView) return;
  U.townView = null;
  const tv = document.querySelector('[data-townview]');
  const mid = document.querySelector('[data-mid]');
  const dock = document.querySelector('[data-dock]');
  if (tv) (tv.hidden = true), (tv.innerHTML = '');
  if (mid) mid.hidden = false;
  if (dock) dock.hidden = false;
  if (U.townNeedMapSync) {
    U.townNeedMapSync = false;
    drawMap();
    if (dock) (dock.innerHTML = dockHtml(G())), bindDock();
  }
  drawMenu();
  syncSheet();
}
export function showTownViewDom(first) {
  const mid = document.querySelector('[data-mid]');
  const tv = document.querySelector('[data-townview]');
  if (!tv) return;
  if (mid) mid.hidden = true;
  tv.hidden = false;
  renderTownView(first);
}
const LOAD_BAR_COL = { lamp: '#f5b83d', home: '#6ba8e5', cool: '#4dc2d9', shop: '#5bc28c', factory: '#d97652', tram: '#2f9e76' };
function townStatsHtml(g, st) {
  const rows = ['lamp', 'home', 'cool', 'shop', 'factory', 'tram']
    .filter((k) => st.demandBy[k])
    .map((k) => {
      const d = st.demandBy[k];
      const w = st.totalMax > 1e-6 ? Math.max(2, Math.min(100, Math.round((d.nowKw / st.totalMax) * 100))) : 0;
      const extra = k === 'tram' ? `（${Gm.tramVolt(g)}・変換所が要る）` : '';
      return `<div class="gtrow"><span class="gtlbl">${pic(`load_${k}`, 'mini gloadpic')}${A.esc(d.name)}${extra}</span><span class="gtbar"><i style="width:${w}%;background:${LOAD_BAR_COL[k]}"></i></span><b class="gtval">${kw(d.nowKw)}</b></div>`;
    })
    .join('');
  const townSt = g.last?.towns?.[st.townId];
  const sup = townSt && townSt.d > 1e-6 ? `<p class="small">${townSupplyText(g, st.townId, townSt)}</p>` : '';
  const tramHint = Gm.tramHintText(g, st.townId);
  return `<div class="gtstats">
    <p class="spread"><b>いま ${st.h}時のこの町</b><small>合計 ${kw(st.totalNow)} ・ 届いている ${kw(st.servedNow)}（${pct(st.rate)}）</small></p>
    ${rows || '<p class="small">まだ接続している需要はありません</p>'}
    ${sup}
    ${tramHint ? `<p class="small gtramhint">${A.esc(tramHint)}</p>` : ''}
  </div>`;
}
export function renderTownView(first) {
  const tv = document.querySelector('[data-townview]');
  if (!tv || !U.townView) return;
  const g = G(), lc = learningNow();
  const st = Tw.townSceneState(g, U.townView);
  U.townSnd = { weather: st.weather, season: Gm.seasonOf(g.t), h: st.h, matsuri: st.tev?.key === 'matsuri' && st.tevLive, fireworks: !!st.crowd.fireworks }; // 1.75.0 まわりの音
  if (first && st.tramRunning) cue('bell', {}, { gap: 8000 });
  const held = g.apps.filter((a) => a.town === U.townView && a.held).map((a) => a.id);
  const existingSvg = tv.querySelector('[data-townsvg]');
  if (first || !existingSvg) {
    tv.innerHTML = `<div class="gtownhead">
        <button class="btn small" data-tback>‹ 地図に戻る</button>
        <div class="gtowntitle"><b>${A.esc(st.name)}</b><small data-tmeta>${st.h}時 ・ 届いている ${pct(st.rate)}</small></div>
      </div>
      <div class="gtownscroll" data-tscroll>
        <svg class="gtownsvg" viewBox="0 0 900 380" role="img" aria-label="${A.esc(st.name)}の町の電気の流れ" data-townsvg></svg>
      </div>
      <p class="small gtownhint">横にスクロールできます。設備や建物を押すと説明と関係する単元が出ます。</p>
      <div class="gtowninfo" data-towninfo>
        <div data-tstats>${townStatsHtml(g, st)}</div>
        <div data-toutlook>${st.hasLoad || held.length ? outlookHtml(g, lc, U.townView, held, false) : ''}</div>
      </div>`;
    const svg = tv.querySelector('[data-townsvg]');
    Tw.patchTownSvg(svg, st);
    tv.querySelector('[data-tback]').onclick = closeTownView;
    svg.addEventListener('click', (e) => {
      const obj = e.target.closest('[data-k]');
      if (!obj) return;
      townObjectSheet(U.townView, obj.dataset.k, obj.dataset.did || null);
    });
    const info = tv.querySelector('[data-towninfo]');
    bindOutlook(info);
    tv.dataset.th = String(g.t);
    return;
  }
  // 差分更新：SVG の動きを止めず、数値と属性だけ変える
  const meta = tv.querySelector('[data-tmeta]');
  if (meta) meta.textContent = `${st.h}時 ・ 届いている ${pct(st.rate)}`;
  Tw.patchTownSvg(existingSvg, st);
  const stats = tv.querySelector('[data-tstats]');
  if (stats) stats.innerHTML = townStatsHtml(g, st);
  if (tv.dataset.th !== String(g.t)) {
    tv.dataset.th = String(g.t);
    const out = tv.querySelector('[data-toutlook]');
    if (out && (st.hasLoad || held.length)) {
      out.innerHTML = outlookHtml(g, lc, U.townView, held, false);
      bindOutlook(out);
    }
  }
}
// 1.31.0 記念の建物の絵（G74〜G81。絵がまだない種類は、地図の形を大きく）
function decorPicHtml(kind) {
  const src = picSrc(PIC[`decor_${kind}`]);
  if (src) seen(PIC[`decor_${kind}`]); // 1.34.1 絵のアルバム
  if (src) return `<span class="gpic wide"><img src="${src}" alt=""></span>`;
  return `<span class="gpic wide gdecbig"><svg viewBox="-12 -11 24 18.5" aria-hidden="true"><g class="gdecor d-${kind}">${Art.DECOR_SHAPE[kind] || ''}</g></svg></span>`;
}
function townObjectSheet(townId, key, sub = null) {
  const g = G();
  const info = Tw.townObjectInfo(g, townId, key, sub, learningNow());
  if (!info) return;
  if (info.pic) seen(PIC[info.pic]);
  const hasMotor = key === 'factory' && (g.loads || []).some((l) => l.town === townId && l.type === 'factory' && l.kw > 0);
  const ask = key === 'factory' ? Gm.askForTown(g, townId) : key === 'tram' ? Gm.trainAskForTown(g, townId) : key === 'shop' || key === 'lamp' ? Gm.lightAskForTown(g, townId) : null; // 1.29.0 電鉄・1.32.0 商店街の相談
  const dAsk = key === 'factory' ? Gm.driveAskForTown(g, townId) : null; // 1.34.0 製紙工場の相談（抄紙機の駆動）
  const cAsk = key === 'factory' || key === 'cell' ? Gm.cellAskForTown(g, townId) : null; // 1.53.0 肥料工場の相談（電解槽）
  const hAsk = key === 'factory' || key === 'hot' ? Gm.hotAskForTown(g, townId) : null; // 1.55.0 染物工場の相談（湯）
  const eAsk = key === 'shop' ? Gm.liftAskForTown(g, townId) : null; // 1.70.0 ビルの相談（エレベーター）
  const showModels = key === 'factory' && (g.era || 1) >= Gm.MACH_MIN_ERA;
  sheet(
    `<h2>${A.esc(info.title)}</h2>
    ${info.decorKind ? decorPicHtml(info.decorKind) : info.pic ? pic(info.pic, 'wide') : ''}
    <p>${A.esc(info.text)}</p>
    ${info.subVoltage ? `<p class="small">${A.esc(info.subVoltage)}</p>` : ''}
    ${key === 'sub' && g.acRules ? (info.subTapOpen ? '<p><button class="btn primary gwide" data-opensubdetail>変電所の詳細を開く（タップ・調相設備）</button></p>' : '<p class="small">タップの操作は単元「配電・電圧調整（送配電工学1 U07）」で 1 問正解すると開く。</p>') : ''}
    ${ask ? `<p><button class="btn primary gwide" data-openconsult="${A.esc(ask.id)}">相談を見る（あと ${Math.max(1, Math.ceil((ask.until - g.t) / 24))} 日）</button></p>` : ''}
    ${dAsk ? `<p><button class="btn ${ask ? '' : 'primary '}gwide" data-openconsult="${A.esc(dAsk.id)}">製紙工場の相談を見る（あと ${Math.max(1, Math.ceil((dAsk.until - g.t) / 24))} 日）</button></p>` : ''}
    ${cAsk ? `<p><button class="btn ${ask ? '' : 'primary '}gwide" data-openconsult="${A.esc(cAsk.id)}">肥料工場の相談を見る（あと ${Math.max(1, Math.ceil((cAsk.until - g.t) / 24))} 日）</button></p>` : ''}
    ${hAsk ? `<p><button class="btn ${ask ? '' : 'primary '}gwide" data-openconsult="${A.esc(hAsk.id)}">染物工場の相談を見る（あと ${Math.max(1, Math.ceil((hAsk.until - g.t) / 24))} 日）</button></p>` : ''}
    ${eAsk ? `<p><button class="btn ${ask ? '' : 'primary '}gwide" data-openconsult="${A.esc(eAsk.id)}">ビルの相談を見る（あと ${Math.max(1, Math.ceil((eAsk.until - g.t) / 24))} 日）</button></p>` : ''}
    ${hasMotor ? `<p><button class="btn ${ask ? '' : 'primary '}gwide" data-openmotor>電動機を動かして見る</button></p>` : ''}
    ${showModels ? '<p><button class="btn gwide" data-openmodels>型番の一覧</button></p>' : ''}
    ${info.plants ? info.plants.map((x) => `<p><button class="btn ${x.on ? 'primary ' : ''}gwide" data-openplant="${A.esc(x.id)}">発電所を見る${info.plants.length > 1 ? `（${A.esc(x.label)}）` : ''}</button></p>`).join('') : ''}
    ${key === 'cell' || key === 'hot' ? '<p><button class="btn gwide" data-opentown>町の詳細を開く</button></p>' : ''}
    ${info.units.length ? `<h3>関係する単元</h3>${unitButtons(info.units)}` : ''}`,
    ({ onAll, close }) => {
      onAll('[data-opensubdetail]', 'click', () => {
        close();
        closeTownView();
        openSel('node', townId, true);
      });
      onAll('[data-opentown]', 'click', () => {
        close();
        closeTownView();
        openSel('node', townId, true);
      });
      onAll('[data-openconsult]', 'click', (e) => {
        const id = e.currentTarget.dataset.openconsult;
        close();
        openConsultFromGrid(id);
      });
      onAll('[data-openmotor]', 'click', () => {
        close();
        openMotorFromGrid(townId, 'now');
      });
      onAll('[data-openplant]', 'click', (e) => {
        const id = e.currentTarget.dataset.openplant;
        close();
        openPlantFromGrid(id);
      });
      onAll('[data-openmodels]', 'click', () => {
        close();
        openConsultListFromGrid(true);
      });
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
    },
  );
}

// ---- 地図 ----
// 1.6.0：地図の座標（日本列島は 1 単位＝1 km、古い島は 360×400）を画面の px に直して描く。文字とアイコンは、拡大しても画面の上の大きさが変わらない
// 海岸線は下の層（data-base）に1回だけ描き、拡大・移動では transform だけを変える。線・地点は上の層（data-top）に毎回描く
// 動かしている間は描き直さず、CSS の transform で動かし（data-mapwrap）、指を離したら VIEW を変えて描き直す
const MAP_W = 360, MAP_H = 400;
const ISLAND = 'M38,78 C70,22 170,6 252,36 C312,58 348,150 338,244 C332,322 300,372 232,386 C150,398 62,366 34,296 C8,226 10,128 38,78Z';
// VIEW：画面の左上の地図の座標（x・y）と、画面の幅に入る地図の幅（w）。W・H：地図の箱の大きさ（px）。key：どの系統の地図か
export const VIEW = { x: 0, y: 0, w: MAP_W, W: 360, H: 400, key: null, base: null };
const scaleK = () => VIEW.W / VIEW.w;
// 1.6.4：地図の層は画面より上下左右に MAP_PAD（画面の幅・高さの割合）ずつ大きく描く。指で動かしている間（CSS の transform だけ）も、まわりが空にならないように
const MAP_PAD = 0.4;
const mapVB = () => `${(-VIEW.W * MAP_PAD).toFixed(1)} ${(-VIEW.H * MAP_PAD).toFixed(1)} ${(VIEW.W * (1 + 2 * MAP_PAD)).toFixed(1)} ${(VIEW.H * (1 + 2 * MAP_PAD)).toFixed(1)}`;
const viewH = () => (VIEW.w * VIEW.H) / VIEW.W;
export const at = (n) => ({ x: (n.x - VIEW.x) * scaleK(), y: (n.y - VIEW.y) * scaleK() });
// 線の太さ（電圧で）。1.10.0：275 kV は 154 kV の次の太さ
const lineWidth = (K) => (K.dc ? 2 : K.kv >= 500 ? 5.6 : K.kv >= 275 ? 4.6 : K.kv >= 66 ? 3.6 : K.kv >= 11 ? 2.8 : 2);
const utilColor = (u) => `var(--gu${Mn.utilTier(u)})`; // 1.86.0：50・80・100・120% で色が変わる
// 地図の範囲と拡大の限度（幅 4 km〜列島全体。古い島は 90〜島全体）
function mapBounds(g) {
  if (Gm.isJapan(g)) {
    const [x0, y0, x1, y1] = JAPAN_BOUNDS;
    return { x0, y0, x1, y1, minW: 4 };
  }
  return { x0: 0, y0: 0, x1: MAP_W, y1: MAP_H, minW: 90 };
}
// v：{ x, y, w }（省くと VIEW）。1.6.4：指で動かしている途中の形（clampTf）にも使う
function clampView(g, v = VIEW) {
  const b = mapBounds(g);
  const maxW = Math.max(b.x1 - b.x0, ((b.y1 - b.y0) * VIEW.W) / VIEW.H) * 1.06;
  v.w = Math.max(b.minW, Math.min(maxW, v.w));
  const h = (v.w * VIEW.H) / VIEW.W;
  const cx = Math.max(b.x0, Math.min(b.x1, v.x + v.w / 2)), cy = Math.max(b.y0, Math.min(b.y1, v.y + h / 2));
  v.x = cx - v.w / 2;
  v.y = cy - h / 2;
  return v;
}
// 長方形 [x0, y0, x1, y1] が入るように（pad：まわりの余白の割合、minW：いちばん狭い幅）
export function fitView(g, [x0, y0, x1, y1], pad = 0.15, minW = 0) {
  const w = Math.max(minW, (x1 - x0) * (1 + 2 * pad), (((y1 - y0) * (1 + 2 * pad)) * VIEW.W) / VIEW.H);
  VIEW.w = w;
  VIEW.x = (x0 + x1) / 2 - w / 2;
  VIEW.y = (y0 + y1) / 2 - viewH() / 2;
  clampView(g);
}
export const bboxOf = (ns) => [Math.min(...ns.map((n) => n.x)), Math.min(...ns.map((n) => n.y)), Math.max(...ns.map((n) => n.x)), Math.max(...ns.map((n) => n.y))];
// 全体（列島全体・島全体）
function viewAll(g) {
  const b = mapBounds(g);
  fitView(g, [b.x0, b.y0, b.x1, b.y1], 0.02);
}
// 始めた町のまわり（東京は区が入るくらい）
function viewStart(g) {
  if (!Gm.isJapan(g)) return viewAll(g);
  const s = Gm.nodeOf(g, Gm.startId(g));
  // 東京は区が入るくらい。ほかの町は、まわりの（まだ開いていない）町や海岸も見える 60 km ほど
  const tokyo = s.area === '東京市内';
  const ns = tokyo ? Gm.nodesOf(g).filter((n) => n.area === '東京市内') : [s];
  fitView(g, bboxOf(ns), 0.2, tokyo ? 16 : 60);
}
// 開いたとき：開いている地点が入るように
function viewHome(g) {
  if (!Gm.isJapan(g)) return viewAll(g);
  const open = Gm.nodesOf(g).filter((n) => Gm.nodeOpen(g, n));
  if (open.length <= 1) return viewStart(g);
  fitView(g, bboxOf(open), 0.12, 12);
}
const viewKeyOf = (g) => `${DEV.on ? DEV.key : 'grid'}|${g.islandNo}|${g.terrain}|${g.start || ''}`;
// 地図の箱の大きさを測り、系統が変わっていれば最初の見え方にする
function ensureView(g) {
  const mb = document.querySelector('[data-mapbox]');
  if (mb?.clientWidth) {
    VIEW.W = mb.clientWidth;
    VIEW.H = mb.clientHeight || VIEW.H;
    U.prevMidTop = mb.getBoundingClientRect().top;
  }
  const key = viewKeyOf(g);
  if (VIEW.key !== key) {
    VIEW.key = key;
    VIEW.base = null;
    viewHome(g);
  } else clampView(g);
}
// 24時間グラフの折りたたみなどで .gmid の大きさが変わったとき、上の変化ぶんだけ VIEW.y を補正して地図が跳ねないようにする
export function syncMidBox() {
  const mb = document.querySelector('[data-mapbox]');
  if (!mb || !mb.clientWidth) return false;
  const top = mb.getBoundingClientRect().top;
  const dTop = U.prevMidTop != null ? top - U.prevMidTop : 0;
  U.prevMidTop = top;
  if (mb.clientWidth === VIEW.W && mb.clientHeight === VIEW.H) return false;
  const prevW = VIEW.W, prevH = VIEW.H;
  VIEW.W = mb.clientWidth;
  VIEW.H = mb.clientHeight;
  if (prevW === VIEW.W && dTop !== 0) VIEW.y += dTop / scaleK();
  else {
    const cx = VIEW.x + VIEW.w / 2, cy = VIEW.y + (VIEW.w * prevH) / prevW / 2;
    VIEW.x = cx - VIEW.w / 2;
    VIEW.y = cy - viewH() / 2;
  }
  clampView(G());
  return true;
}
// 線の形（2次ベジェ）。回り道はふくらませ、直流は少しずらす（同じ2地点の交流と重ならないように）
export function linePath(a, b, route, dc) {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const bend = route === 'detour' ? Math.min(26, len * 0.18) : dc ? -Math.min(8, len * 0.1) : 0;
  const cx = mx + (dy / len) * bend, cy = my - (dx / len) * bend;
  const f = (v) => v.toFixed(1);
  return { d: `M${f(a.x)},${f(a.y)} Q${f(cx)},${f(cy)} ${f(b.x)},${f(b.y)}`, back: `M${f(b.x)},${f(b.y)} Q${f(cx)},${f(cy)} ${f(a.x)},${f(a.y)}`, lx: (mx + cx) / 2, ly: (my + cy) / 2, len };
}
export const hoursText = (h) => (h >= 48 ? `${Math.ceil(h / 24)}日` : `${h}時間`);
// 下の層（海岸線など）の transform：地図の座標 → 画面の px
const baseTf = () => `matrix(${scaleK()} 0 0 ${scaleK()} ${(-VIEW.x * scaleK()).toFixed(2)} ${(-VIEW.y * scaleK()).toFixed(2)})`;
// 1.7.3 日本列島の下の層と景色の層は 1 枚の canvas（mapcanvas.js）。描くものをここで決める
// 1.6.3 水系（地球地図日本）：海岸線は引いて見たときは簡単な形、拡大すると細かい形。川は本流からの長さの段ごとに、拡大すると支流まで。湖（拡大すると幅の広い川の面も）
// 拡大したとき（細かい海岸線）は、画面のまわりの区域だけを切り出して描く（区域を出たら作り直す。baseKeyOf）
// 1.6.2 地形：陸の色 →（1.6.3 拡大したときは田畑の模様）→ 丘陵・山地・高い山の面を重ねて塗る（海岸線の形で切り抜く）→ 湖 → 海岸線 → 県境 → 川 → 周波数の境目
// → 景色（市街地の広がり・林・岩・家）。線・地点は上の層（SVG）
function japanSpec(g, scene) {
  const lv = Mg.coastLevel(VIEW.w);
  const reg = Mg.regionOf(VIEW.x, VIEW.y, VIEW.w, viewH());
  const ter = terrainOn();
  const sl = ter ? Mg.sceneLevel(VIEW.w) : 0;
  return {
    terrain: ter,
    coast: Mg.coastPath(lv, reg),
    lakes: [Mg.lakePath(reg), reg ? Mg.riverAreaPath(reg) : ''],
    rivers: Array.from({ length: Mg.riverCount(VIEW.w) }, (_, i) => Mg.riverPath(i, reg)),
    pref: ter ? Mg.prefPath(JAPAN_PREF_LINES, reg) : '',
    ter: ter ? [JAPAN_TERRAIN.hill, JAPAN_TERRAIN.mount, JAPAN_TERRAIN.high] : null,
    hz: g.era >= 2 ? HZ_D : '',
    fieldKm: sl ? Mg.FIELD_KM[sl] : 0,
    scene,
  };
}
const HZ_D = `M${JAPAN_HZ_LINE.map((p) => p.join(',')).join(' L')}`;
// 色：CSS 変数を読み替えたもの。テーマ（シンプル／演出あり）・ライト／ダークが変わったら読み直す（鍵 colorKey）
const darkMQ = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
// 1.74.0：設定で「明るい／暗い」を選んでいれば、端末の設定より優先（index.html の applyScheme）
const colorKey = () => `${document.documentElement.dataset.theme || ''}|${document.documentElement.dataset.scheme || (darkMQ?.matches ? 'dark' : 'light')}`;
let colorCache = { key: null, colors: null };
const colorsNow = (parent) => {
  const ck = colorKey();
  if (colorCache.key !== ck) colorCache = { key: ck, colors: Mc.readColors(parent) };
  return colorCache;
};
// 端末の設定でライト／ダークが変わったら、地図を描き直す（SVG のときは CSS 変数で自然に変わっていた）
darkMQ?.addEventListener?.('change', () => onGrid() && drawMap());
const mkCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
// canvas に描く。同じ見え方・同じ景色・同じ色なら描き直さない（時間が進んだときの描き直しなど）
function paintBase(g, cv) {
  if (U.liveCv && U.liveCv !== cv) Mc.release(U.liveCv);
  U.liveCv = cv;
  const scene = sceneData(g);
  const dpr = Mc.dprOf(window.devicePixelRatio);
  const { key: ck, colors } = colorsNow(cv.parentNode);
  const key = `${baseKeyOf(g)}|${VIEW.x.toFixed(4)},${VIEW.y.toFixed(4)},${VIEW.w.toFixed(5)},${VIEW.W}x${VIEW.H}@${dpr}|${scene ? scene.key : ''}|${ck}`;
  if (cv.dataset.k === key) return false;
  cv.dataset.k = key;
  Mc.paint(cv, { W: VIEW.W, H: VIEW.H, pad: MAP_PAD, dpr, view: { x: VIEW.x, y: VIEW.y, k: scaleK() }, colors, ck, ...japanSpec(g, scene) }, mkCanvas);
  return true;
}
const CANVAS_HTML = '<canvas class="gmap gbase" data-base data-cv aria-hidden="true"></canvas>';
// 古い島（日本列島より前）は SVG のまま
function baseInner(g) {
  // 古い島：地形（雪の地域（北西）・山・川・海岸）
  let s = `<path d="${ISLAND}" fill="var(--land)" stroke="var(--coast)" stroke-width="1.5"/>`;
  s += '<path d="M40,84 C60,46 110,26 150,22 C150,60 120,110 70,140 C40,140 26,116 40,84Z" fill="var(--gsnow)" opacity=".7"/>';
  s += [[150, 60], [176, 46], [205, 62], [232, 52], [262, 70], [118, 86], [278, 104], [196, 96]].map(([x, y]) => `<path d="M${x - 11},${y + 9} L${x},${y - 9} L${x + 11},${y + 9}Z" fill="var(--gmount)"/>`).join('');
  s += '<path d="M130,44 C150,90 190,120 210,180 C218,214 196,238 186,262 C196,300 208,320 214,338 C218,356 224,370 228,386" fill="none" stroke="var(--griver)" stroke-width="3" stroke-linecap="round" opacity=".8"/><path d="M246,96 C236,130 222,156 210,180" fill="none" stroke="var(--griver)" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>';
  s += '<text x="74" y="72" class="gland">雪の地域</text><text x="222" y="78" class="gland">山</text><text x="302" y="312" class="gland">海岸</text><text x="118" y="236" class="gland">平野</text>';
  return s;
}
// 1.6.3 田畑の模様（1枚の幅 t km）：4つの区画に、細い田を縦・横の向きを変えて並べる（淡い緑〜黄土）。すき間（あぜ）は陸の色。少し傾ける（1.7.3 から mapcanvas.js の fieldTile）
// 下の層を描き直すかどうかの鍵：系統・周波数の境目・地形のオン・オフ・（1.6.3）海岸線の細かさ・川の段の数・景色の段・切り出す区域
const baseKeyOf = (g) => {
  const jp = Gm.isJapan(g);
  return `${VIEW.key}|${jp && g.era >= 2 ? 'hz' : ''}|${jp && terrainOn() ? `ter${Mg.sceneLevel(VIEW.w)}` : ''}|${jp ? `${Mg.coastLevel(VIEW.w)}${Mg.riverCount(VIEW.w)}|${Mg.regionOf(VIEW.x, VIEW.y, VIEW.w, viewH())?.key || ''}` : ''}`;
};
function baseSvg(g) {
  VIEW.base = baseKeyOf(g);
  return `<svg class="gmap gbase" data-base viewBox="${mapVB()}" aria-hidden="true"><g data-basetf transform="${baseTf()}">${baseInner(g)}</g></svg>`;
}
// 1.6.4 昼と夜：夕方〜夜は海と陸（下の層・景色の層）に暗い幕を重ねる（上の層の町の灯り・線・地点は暗くしない）。
// 暗さは時刻（gridmenu.js の nightOf）× 最大の濃さ（CSS の --gnight-a）。変わるときは CSS の transition で少しずつ
const nightLevel = (g) => Mn.nightOf(g.t).toFixed(2);
// 1.6.3 地球地図日本の出典：日本列島の地図を出している間は右上にいつも小さく出す（凡例・全体・始めた町のボタンと重ならない所）
const ATTR_HTML = '<div class="gattr" aria-hidden="true">地球地図日本（国土地理院）を加工</div>';
// 1.7.3：日本列島の下の層と景色の層は 1 枚の canvas（中身は drawMap で描く）。古い島は SVG
export function mapHtml(g) {
  ensureView(g);
  const jp = Gm.isJapan(g);
  return `<div class="gmapwrap" data-mapwrap>${jp ? CANVAS_HTML : baseSvg(g)}<div class="gnight" data-night style="opacity:${nightLevel(g)}" aria-hidden="true"></div><svg class="gmap gtop" data-top viewBox="${mapVB()}" role="img" aria-label="${jp ? '日本列島の地図' : '島の地図'}">${topInner(g)}</svg></div>
    <div class="gzoombtns" data-zoombtns><button class="btn small" data-zoom="all">全体</button><button class="btn small" data-zoom="start">始めた町</button></div>${jp && terrainOn() ? terrainKeyHtml(g) : ''}${jp ? ATTR_HTML : ''}`;
}
// ---- 1.6.3 拡大したときの景色（画面の幅 60 km 以下）：林・岩と雪・市街地（家の小さな印と淡い広がり）。田畑は下の層の模様 ----
// 画面に見えている範囲だけを描き、印は 200 まで（mapgeo.js）。指を離したあとの描き直しで作る（同じ画面・同じ町の大きさなら前のものを使う）
// 市街地の広がりは、その町に届いている需要（なければ時代と町の大きさの基本）で決める。見た目だけで、需要や申し込みの計算には使わない
// 1.7.3：印の形は mapcanvas.js の SYM（1.6.3 の SVG の symbol と同じ形）。canvas に描く
// 指で動かしている間（途中の描き直し）は印を決め直さず、前に決めた印を今の見え方で描く（1.7.1 と同じく、指を離したときに決め直す）
let sceneCache = { key: null, blobs: [], marks: [] };
function sceneData(g) {
  if (!Gm.isJapan(g) || !terrainOn() || !Mg.sceneLevel(VIEW.w)) return null;
  if (GS.pts.size && sceneCache.key) return sceneCache;
  const k = scaleK();
  const px = VIEW.w * MAP_PAD, py = viewH() * MAP_PAD; // 1.6.4：画面のまわり（MAP_PAD）まで
  const view = { x0: VIEW.x - px, y0: VIEW.y - py, x1: VIEW.x + VIEW.w + px, y1: VIEW.y + viewH() + py };
  const cx = VIEW.x + VIEW.w / 2, cy = VIEW.y + viewH() / 2;
  const nodes = Gm.nodesOf(g).filter((n) => Gm.openEra(g, n) <= Gm.MAX_ERA);
  const towns = nodes
    .filter((n) => n.town)
    .map((n) => ({ id: n.id, x: n.x, y: n.y, r: Mg.sprawlKm(Art.townLook(g, n).kw, g.era, n.size) }))
    .filter((t) => t.x + t.r * 2 > view.x0 && t.x - t.r * 2 < view.x1 && t.y + t.r * 2 > view.y0 && t.y - t.r * 2 < view.y1)
    .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy)); // 1.6.4：家の印の上限は、画面の真ん中に近い町から使う
  const key = `${VIEW.x.toFixed(3)},${VIEW.y.toFixed(3)},${VIEW.w.toFixed(4)},${VIEW.W}x${VIEW.H}|${towns.map((t) => `${t.id}:${t.r.toFixed(3)}`).join(',')}`;
  if (sceneCache.key === key) return sceneCache;
  const avoid = nodes.filter((n) => n.x > view.x0 - 5 && n.x < view.x1 + 5 && n.y > view.y0 - 5 && n.y < view.y1 + 5);
  const marks = Mg.sceneMarks({ view, k, towns, avoid, max: Mg.SCENE_MAX * 2 }); // 1.6.4：描く範囲が広がったぶん上限も
  sceneCache = { key, blobs: towns.flatMap(Mg.sprawlBlobs), marks }; // 印・広がりは地図の座標
  return sceneCache;
}
// 1.6.2 地形の凡例：地図の左下の小さなボタン。押すと色見本が開く（開いたかどうかは画面を開いている間だけ覚える）
let keyOpen = false;
function terrainKeyHtml(g) {
  const sw = (cls, name) => `<span><i class="${cls}"></i>${name}</span>`;
  const coalKey = '<span><svg class="gtercoal" viewBox="-10 -7 20 14" aria-hidden="true"><path d="M-8.5,6 L-4,-2 L0,-5.5 L4,-1.5 L8.5,6Z" class="gcoalbody"/></svg>炭田</span>';
  const fcKeySvg = '<span><svg class="gterfc" viewBox="-10 -8 20 16" aria-hidden="true"><rect x="-8" y="-6.5" width="16" height="13" rx="2.5" class="gfcbody"/><path d="M-4.5-1.5h9M2.5-3.5l2 2-2 2M4.5 2H-4.5M-2.5 0l-2 2 2 2" class="gfcar"/></svg>変換所（FC）</span>';
  return `<div class="gterkey${keyOpen ? ' open' : ''}" data-terkey><button class="btn small" data-terkeybtn aria-expanded="${keyOpen}">凡例</button>${keyOpen ? `<div class="gterbox">${sw('k0', '平野')}${sw('k1', '丘陵 100 m〜')}${sw('k2', '山地 500 m〜')}${sw('k3', '高い山 1,500 m〜')}${sw('kl', '湖')}${sw('kr', '川')}${sw('kp', '県境')}${coalKey}${fcKeySvg}<small>拡大すると</small>${sw('kf', '田畑')}${sw('kt', '林')}${sw('ku', '市街地')}<small>線の使用率</small>${sw('ku0', '〜50%')}${sw('ku1', '50〜80%')}${sw('ku2', '80〜100%')}${sw('ku3', '100% 超')}${sw('ku4', '120% 超')}${sw('kht', '切れている（周波数違い）')}${g.acRules ? `<small>町の電圧（pu）</small>${Object.entries({ lo2: '0.90 未満', lo1: '0.90〜0.95', ok: '0.95〜1.05', hi1: '1.05〜1.10', hi2: '1.10 超' }).map(([k, name]) => sw(`kv ${k}`, name)).join('')}` : ''}<small>線の太さ（電圧）・海</small>${sw('kw1', '配電 3.3 kV・直流')}${sw('kw2', '11〜22 kV')}${sw('kw3', '66〜154 kV')}${sw('kw4', '275 kV')}${sw('kw5', '500 kV')}${sw('kcable', '海底ケーブル')}${sw('khvdc', '直流送電')}<small>網の周波数</small>${sw('kh50', '50 Hz')}${sw('kh60', '60 Hz')}${sw('kcomm', '保安通信（電力線搬送・マイクロ波。指令所・回線の詳細と、回線を建てる間だけ）')}<small>線の対策の印</small>${Object.keys(OPT_HAZ).map((o) => `<span>${optKey(o)}</span>`).join('')}</div>` : ''}</div>`;
}
// 表示の細かさ（1.6.0）：縮めたときは「大」の町の名前だけ。中・小の町・水力の地点は拡大すると出す。東京の区は町の中まで拡大したときだけ
// （それより縮めたときは、いちばん目立つ区に「東京」とだけ出す）。建設モードで光る地点・選んだ地点はいつも出す
const NAME_W = { 3: Infinity, 2: 1000, 1: 320, hydro: 220, coal: 500, fc: 500, ward: 40 };
const DOT_GAP = 28; // 画面の上でこれより近い地点は、目立つ方だけを絵で描き、ほかは小さな点にする
function topInner(g) {
  const nodes = Gm.nodesOf(g).filter((n) => Gm.openEra(g, n) <= Gm.MAX_ERA);
  const japan = Gm.isJapan(g);
  const t = g.t;
  const cand = U.B ? candidates(g, learningNow()) : null;
  const selId = U.sel?.kind === 'node' ? U.sel.id : null;
  const selLine = U.sel?.kind === 'line' ? U.sel.id : null;
  const selHvdc = U.sel?.kind === 'hvdc' ? U.sel.id : null;
  const P = new Map(nodes.map((n) => [n.id, at(n)]));
  const W = VIEW.W, H = VIEW.H;
  // 1.6.4：画面のまわり（MAP_PAD）まで描く。inView：画面の中（名前の重なりは、画面の中の地点を先に決める）
  const PX = W * MAP_PAD, PY = H * MAP_PAD;
  const onScreen = (p, m = 40) => p.x > -PX - m && p.x < W + PX + m && p.y > -PY - m && p.y < H + PY + m;
  const inView = (p) => p.x > -20 && p.x < W + 20 && p.y > -20 && p.y < H + 20;
  let s = Art.MAP_DEFS;
  // 今の 50 Hz と 60 Hz の境目（参考）の文字
  if (japan && g.era >= 2) {
    const mid = at({ x: JAPAN_HZ_LINE[3][0], y: JAPAN_HZ_LINE[3][1] });
    if (onScreen(mid, 0)) s += `<text x="${(mid.x + 6).toFixed(1)}" y="${(mid.y - 6).toFixed(1)}" class="ghzlabel">今の境目（参考）</text>`;
  }
  // 線（下の色は使用率・直流・止まっている）
  const hzN = hzOfNodes(g); // 1.6.4 周波数の色
  let flows = '';
  const lineLabs = [];
  let lineDots = '';
  let hvdcPills = '';
  for (const l of g.lines) {
    const a = P.get(l.a), b = P.get(l.b);
    if (!a || !b) continue;
    if (Math.max(a.x, b.x) < -PX - 40 || Math.min(a.x, b.x) > W + PX + 40 || Math.max(a.y, b.y) < -PY - 40 || Math.min(a.y, b.y) > H + PY + 40) continue;
    const K = Gm.LINES[l.kind];
    const L2 = linePath(a, b, l.route, K.dc);
    const building = l.readyAt > t;
    const hzT = !building && !!l.hzTrip; // 1.8.0 周波数違いで切れている：赤い点線（黄色い点線は流さない）
    const down = !building && (hzT || Gm.lineCircuits(l, t) <= 0);
    const fl = hzT ? null : g.last?.lines[l.id];
    const u = fl?.util || 0;
    const flowing = !building && !down && !!fl && fl.p > 1e-3;
    // 1.7.4：直流の線も、使用率が 50% を超えたら使用率の色（1.86.0）
    const col = building ? 'var(--muted)' : down ? 'var(--ng)' : K.dc && Mn.utilTier(u) === 0 ? 'var(--gdc)' : utilColor(u);
    const wdt = lineWidth(K);
    const cableDbl = l.cableKm > 0 && !building && !hzT && !down;
    const cAdd = !building && l.cAdd?.length ? l.cAdd : null; // 1.10.2 回線の増設工事中（今の回線は動く）
    const cAddLeft = cAdd ? Math.max(1, Math.min(...cAdd.map((c) => c.readyAt)) - t) : 0;
    const upWork = !building && l.upAt > t;
    // 1.7.4：拡大して線の名前が出るときは、いま送っている量も
    const shortL = Gm.lineShort(l);
    const label = building ? `${shortL} 工事 あと${hoursText(l.readyAt - t)}` : upWork && l.upWire ? `${shortL} 張り替え あと${hoursText(l.upAt - t)}` : upWork ? `${shortL} 昇圧工事 あと${hoursText(l.upAt - t)}` : hzT ? `${shortL} 切れている（周波数違い）` : `${shortL}${l.n > 1 ? `×${l.n}` : ''}${flowing ? ` ${kw(fl.p)}${u > 0.5 ? ` ${Math.round(u * 100)}%` : ''}` : ''}${cAdd ? ` +${cAdd.length}回線工事 あと${hoursText(cAddLeft)}` : ''}${l.up500At > t ? ` 500kV昇圧 あと${hoursText(l.up500At - t)}` : ''}`;
    const mk = markOf(l.id);
    // 1.8.1：名前を出すか・どこに置くかは、地点の名前を決めたあと（placeLineLabels）。ここでは候補に入れるだけ
    if (L2.len > 70 || selLine === l.id || cAdd || upWork) lineLabs.push({ l, K, L2, a, b, label, building, cAdd: !!cAdd, upWork, hzT, flowing, mk, sel: selLine === l.id });
    else if (!building) lineDots += optMarks(l, L2.lx, L2.ly, t, true);
    const hz = !K.dc && !hzT && hzN.line(l);
    const lineFx = mk === 'doneline' ? `<path d="${L2.d}" class="gdoneline" pathLength="100" fill="none" stroke-width="${wdt + 5}" stroke-linecap="round"/>` : mk === 'firstline' ? `<path d="${L2.d}" class="gfirstline" pathLength="100" fill="none" stroke-width="${wdt + 6}" stroke-linecap="round"/>` : mk === 'glow' ? `<path d="${L2.d}" class="gglow" fill="none" stroke-width="${wdt + 6}" stroke-linecap="round"/>` : '';
    const ugDbl = l.ugKm > 0 && !building && !hzT && !down; // 1.61.0 地中の部分のある線：内側に土の色の点線
    const basePath = ugDbl
      ? `<path d="${L2.d}" fill="none" stroke="${col}" stroke-width="${(wdt + 2).toFixed(1)}" stroke-linecap="round"/><path d="${L2.d}" fill="none" stroke="var(--card)" stroke-width="${Math.max(1, wdt - 1.6).toFixed(1)}" stroke-dasharray="3 5"/>`
      : cableDbl
      ? `<path d="${L2.d}" fill="none" stroke="${col}" stroke-width="${(wdt + 2.4).toFixed(1)}" stroke-linecap="round"/><path d="${L2.d}" fill="none" stroke="var(--sea)" stroke-width="${Math.max(1.2, wdt - 1.4).toFixed(1)}" stroke-linecap="round"/>`
      : `<path d="${L2.d}" fill="none" stroke="${col}" stroke-width="${wdt}" stroke-linecap="round" ${building ? 'stroke-dasharray="2 5"' : hzT ? 'stroke-dasharray="1.5 4.5" class="ghztrip"' : down ? 'stroke-dasharray="7 5"' : ''}/>`;
    s += `<g class="gline${selLine === l.id ? ' sel' : ''}${U.B ? ' gdim' : ''}" data-line="${l.id}"><path d="${L2.d}" fill="none" stroke="transparent" stroke-width="22"/>${hz ? `<path d="${L2.d}" class="ghzhalo h${hz}" stroke-width="${wdt + 5}"/>` : ''}${selLine === l.id ? `<path d="${L2.d}" fill="none" stroke="var(--primary)" stroke-width="${wdt + 5}" stroke-linecap="round" opacity=".3"/>` : ''}${lineFx}${basePath}${flowing ? flowArrow(L2, a, b, fl.to !== l.a, wdt, u) : ''}</g>`;
    flows += flowPath(g, l, a, b, L2, mk === 'glow' || mk === 'doneline' || mk === 'firstline');
  }
  // 1.14.0 直流送電線（紫の太線＋送電ピル・流れ矢印）
  for (const h of g.hvdcs || []) {
    const a = P.get(h.a), b = P.get(h.b);
    if (!a || !b) continue;
    if (Math.max(a.x, b.x) < -PX - 40 || Math.min(a.x, b.x) > W + PX + 40 || Math.max(a.y, b.y) < -PY - 40 || Math.min(a.y, b.y) > H + PY + 40) continue;
    const L2 = linePath(a, b, 'direct', true);
    const building = h.readyAt > t;
    const down = !building && h.downUntil > t;
    const fl = !building && !down ? g.last?.hvdcs?.[h.id] : null;
    const u = fl?.util || 0;
    const flowing = !!fl && fl.totalKw > 0.5;
    const col = building ? 'var(--muted)' : down ? 'var(--ng)' : Mn.utilTier(u) >= 3 ? utilColor(u) : 'var(--ghvdc)';
    const wdt = 4.4;
    const mk = markOf(h.id);
    const lineFx = mk === 'doneline' ? `<path d="${L2.d}" class="gdoneline" pathLength="100" fill="none" stroke-width="${wdt + 5}" stroke-linecap="round"/>` : mk === 'glow' ? `<path d="${L2.d}" class="gglow" fill="none" stroke-width="${wdt + 6}" stroke-linecap="round"/>` : '';
    s += `<g class="gline ghvdc${selHvdc === h.id ? ' sel' : ''}${U.B ? ' gdim' : ''}" data-hvdc="${h.id}"><path d="${L2.d}" fill="none" stroke="transparent" stroke-width="22"/>${selHvdc === h.id ? `<path d="${L2.d}" fill="none" stroke="var(--primary)" stroke-width="${wdt + 5}" stroke-linecap="round" opacity=".3"/>` : ''}${lineFx}<path d="${L2.d}" fill="none" stroke="${col}" stroke-width="${wdt}" stroke-linecap="round" ${building ? 'stroke-dasharray="2 5"' : down ? 'stroke-dasharray="7 5"' : ''}/>${flowing ? flowArrow(L2, a, b, fl.dir !== 'b2a', wdt, u) : ''}</g>`;
    const hasBury = !building && Gm.optOn(h, 'bury', t);
    if (flowing) {
      const tier = u < 0.3 ? 1 : u < 0.8 ? 2 : 3;
      const sec = FLOW_SEC[tier];
      const dFlow = fl.dir === 'b2a' ? L2.back : L2.d;
      const wt = mk === 'glow' || mk === 'doneline' ? ' gwait' : '';
      flows += `<path d="${dFlow}" class="gflowe s${tier}${wt}" stroke-width="${wdt + 2.4}" data-sec="${sec}"/><path d="${dFlow}" class="gflow s${tier}${wt}" stroke-width="${wdt + 0.8}" data-sec="${sec}"/>`;
      if (L2.len > 40 || selHvdc === h.id) {
        const fromN = A.esc(Gm.nodeOf(g, fl.dir === 'b2a' ? h.b : h.a)?.name || '');
        const toN = A.esc(Gm.nodeOf(g, fl.dir === 'b2a' ? h.a : h.b)?.name || '');
        const htxt = `${fromN}→${toN} ${kw(fl.totalKw)}`;
        const fw = Math.max(58, textW7(htxt) + 10);
        const py = L2.ly - 12;
        hvdcPills += `<g class="gline ghvdc${selHvdc === h.id ? ' sel' : ''}" data-hvdc="${h.id}"><g class="gfcflow${fl.helpKw > 0.5 ? ' help' : ''}"><rect x="${(L2.lx - fw / 2).toFixed(1)}" y="${(py - 9).toFixed(1)}" width="${fw.toFixed(1)}" height="12" rx="6"/><text x="${L2.lx.toFixed(1)}" y="${py.toFixed(1)}">${htxt}</text></g></g>`;
        if (hasBury) hvdcPills += `<g class="gline ghvdc" data-hvdc="${h.id}">${optMarks(h, L2.lx + fw / 2 + 8, py - 3, t, false, true)}</g>`;
      } else if (hasBury) {
        lineDots += optMarks(h, L2.lx, L2.ly, t, true);
      }
    } else if (building && (L2.len > 60 || selHvdc === h.id)) {
      const htxt = `直流 工事 あと${hoursText(h.readyAt - t)}`;
      const tw = textW7(htxt);
      hvdcPills += `<g class="gline ghvdc" data-hvdc="${h.id}"><text x="${L2.lx.toFixed(1)}" y="${(L2.ly - 6).toFixed(1)}" class="glabel gwork">${htxt}</text>${cone(L2.lx - tw / 2 - 8, L2.ly - 9, mk === 'work')}</g>`;
    } else if (hasBury) {
      if (L2.len > 40 || selHvdc === h.id) hvdcPills += `<g class="gline ghvdc" data-hvdc="${h.id}">${optMarks(h, L2.lx, L2.ly - 10, t, false)}</g>`;
      else lineDots += optMarks(h, L2.lx, L2.ly, t, true);
    }
    if (g.incidents.some((i) => i.hvdc === h.id)) {
      hvdcPills += `<g class="gline ghvdc" data-hvdc="${h.id}"><circle cx="${(L2.lx + 10).toFixed(1)}" cy="${(L2.ly + 8).toFixed(1)}" r="6" fill="var(--ng)"/><text x="${(L2.lx + 10).toFixed(1)}" y="${(L2.ly + 11).toFixed(1)}" class="gbang">!</text></g>`;
    }
  }
  s += `<g class="gflows${U.B ? ' gdim' : ''}" aria-hidden="true">${flows}</g>`;
  // 建設モードの仮の線（点線）
  if ((U.B?.kind === 'line' || U.B?.kind === 'hvdc' || U.B?.kind === 'link') && U.B.from && U.B.to) {
    const L2 = linePath(P.get(U.B.from), P.get(U.B.to), U.B.kind === 'line' ? U.B.route : 'direct', U.B.kind !== 'line' || Gm.LINES[U.B.lk].dc);
    s += `<path d="${L2.d}" class="gtemp" fill="none"/>`;
  }
  s += Cu.commSvg(g, P); // 1.15.0 保安通信の回線（詳細と建設の間だけ）
  // 地点：目立つ順に置き、近すぎるものは点にする。文字は重ならないものだけ
  const has = (n) => g.plants.some((p) => p.site === n.id) || g.subs.some((v) => v.town === n.id) || (g.convs || []).some((v) => v.town === n.id) || (g.fcs || []).some((v) => v.site === n.id) || (g.hvdcs || []).some((h) => h.a === n.id || h.b === n.id) || g.loads.some((l) => l.town === n.id);
  const start = Gm.startId(g);
  const prio = (n) => (selId === n.id ? 4000 : 0) + (cand?.get(n.id) ? 2000 : 0) + (has(n) ? 600 : 0) + (n.id === start ? 300 : 0) + (Gm.nodeOpen(g, n) ? 100 : 0) + (n.town ? (n.size || 2) * 30 : 10);
  const prio2 = (n) => prio(n) + (inView(P.get(n.id)) ? 10000 : 0);
  const vis = nodes.filter((n) => onScreen(P.get(n.id))).sort((a, b) => prio2(b) - prio2(a));
  const placed = [], labels = [];
  const iconBoxes = []; // 1.8.1 町・用地の横の発電所・変電所のアイコン（線の名前を重ねない）
  const animOk = mapAnimOn() && (!japan || Mg.sceneLevel(VIEW.w) > 0); // 1.10.3 案2：幅 60 km 以下・画面の中の町だけ
  let motions = '', motionCnt = 0;
  let wardNamed = false;
  const out = [];
  for (const n of vis) {
    const { x, y } = P.get(n.id);
    const c = cand?.get(n.id);
    const force = selId === n.id || !!c;
    const near = placed.some((q) => Math.hypot(q.x - x, q.y - y) < DOT_GAP);
    const full = force || !near;
    if (full) {
      placed.push({ x, y });
      if (animOk && motionCnt < 14 && inView({ x, y })) {
        const ms = Art.mapTownMotionSvg(g, n, x, y, t);
        if (ms) (motions += ms), motionCnt++;
      }
      const ng = Art.assetGroups(g, n.id).length;
      if (ng) {
        const S = Art.slotsFor(Art.iconSide(nodes, n.id));
        for (let i = 0; i < ng; i++) {
          const [dx, dy] = S[i % S.length];
          iconBoxes.push({ x0: x + dx - 12, y0: y + dy - 12, x1: x + dx + 12, y1: y + dy + 12 });
        }
      }
    }
    const open = Gm.nodeOpen(g, n);
    // 名前
    let name = null;
    if (full) {
      const ward = japan && n.area === '東京市内';
      const limit = !japan ? Infinity : ward ? NAME_W.ward : n.town ? NAME_W[n.size || 2] : n.fc ? (has(n) ? NAME_W.fc * 2 : NAME_W.fc) : n.coal ? (has(n) ? NAME_W.coal * 2 : NAME_W.coal) : has(n) ? NAME_W.hydro * 3 : NAME_W.hydro;
      if (VIEW.w <= limit || force) name = n.name; // 候補・選んだ地点は、縮めていても名前を出してみる（重なれば出さない）
      else if (ward && !wardNamed) name = '東京';
      if (name === '東京') wardNamed = true;
    }
    let lines = name ? Mn.splitName(name) : [];
    let pos = 'b';
    if (lines.length) {
      // 名前の置き場所：下 → 上 → 右 → 左。どれもほかの名前と重なるなら出さない（選んだ地点・候補は下に出す）
      const w = Math.max(...lines.map((v) => v.length)) * 9.4 + 4, h = lines.length * 10.5;
      const rects = { b: [x - w / 2, y + 14], t: [x - w / 2, y - 26 - h], r: [x + 13, y - h / 2], l: [x - 13 - w, y - h / 2] };
      const hit = ([x0, y0]) => labels.some((q) => x0 < q.x1 && x0 + w > q.x0 && y0 < q.y1 && y0 + h > q.y0);
      // 選んだ地点の名前はいつも下に。建設モードの候補は、絵はいつも出すが、名前は重ならないときだけ
      const must = selId === n.id || c === 'sel';
      pos = must ? 'b' : ['b', 't', 'r', 'l'].find((k) => !hit(rects[k])) || null;
      if (!pos) lines = [];
      else labels.push({ x0: rects[pos][0], y0: rects[pos][1], x1: rects[pos][0] + w, y1: rects[pos][1] + h });
    }
    out.push(nodeSvg(g, n, x, y, { full, c, selId, lines, open, pos, hz: hzN.node(n.id), hzNo: !!cand?.hz?.has(n.id) }));
  }
  // 1.6.2 県名：引いて見たとき（幅 300 km 以上）だけ、県の真ん中あたりに小さく薄く。地点の名前・絵と重なるときは省く
  if (japan && terrainOn() && VIEW.w >= 300) {
    for (const p of JAPAN_PREFS) {
      const q = at(p);
      if (!onScreen(q, -10)) continue;
      const w = p.name.length * 8 + 4, h = 10;
      const x0 = q.x - w / 2, y0 = q.y - h / 2;
      if (labels.some((r) => x0 < r.x1 && x0 + w > r.x0 && y0 < r.y1 && y0 + h > r.y0)) continue;
      if (placed.some((r) => r.x > x0 - 10 && r.x < x0 + w + 10 && r.y > y0 - 10 && r.y < y0 + h + 10)) continue;
      labels.push({ x0, y0, x1: x0 + w, y1: y0 + h });
      s += `<text x="${q.x.toFixed(1)}" y="${(q.y + 3.5).toFixed(1)}" class="gpref">${A.esc(p.name)}</text>`;
    }
  }
  // 1.8.1 線の名前：地点の名前・絵とぶつからない位置に（placeLineLabels）。地点より下に描く
  s += `<g class="${U.B ? 'gdim' : ''}">${lineDots}${placeLineLabels(lineLabs, labels, placed, iconBoxes, inView, t)}${hvdcPills}</g>`;
  // 目立つものを上に重ねる（描く順は逆）
  s += out.reverse().join('');
  if (motions) s += `<g class="gmotions${U.B ? ' gdim' : ''}" aria-hidden="true">${motions}</g>`;
  return s;
}
// 1.8.1 線の名前の置き方：選んでいる線 → 画面の中の線 → 電圧の高い線 → 長い線 の順に、
// 線の中点、線に沿って 35%・65%・25%・75% の点（それぞれ線の上側・下側）の候補から、すでに決めた名前（地点・線）の箱と地点の絵に
// ぶつからない最初の位置に置く。どこにも置けなければ名前は出さず、対策の印は小さな点で。選んでいる線はいつも出す（置けなければ中点）。
// 名前の箱は、右に並べる対策の印・左に置く工事の三角コーンの幅も含める。labels：地点の名前の箱（線の名前の箱も足していく）
const LAB_T = [0.5, 0.35, 0.65, 0.25, 0.75];
function lineLabelSpots(L2, a, b) {
  // linePath と同じ2次ベジェの上の点（t は線の長さの割合の近似）
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const cx = 2 * L2.lx - mx, cy = 2 * L2.ly - my; // lx = (mx + cx) / 2
  const out = [];
  for (const u of LAB_T) {
    const v = 1 - u;
    const x = v * v * a.x + 2 * v * u * cx + u * u * b.x, y = v * v * a.y + 2 * v * u * cy + u * u * b.y;
    out.push({ x, y, side: 'up' }, { x, y, side: 'down' });
  }
  return out;
}
function placeLineLabels(labs, labels, placed, iconBoxes, inView, t) {
  if (!labs.length) return '';
  const icon = [...placed.map((q) => ({ x0: q.x - 12, y0: q.y - 12, x1: q.x + 12, y1: q.y + 12 })), ...iconBoxes];
  const kv = (o) => (o.K.dc ? 0 : o.K.kv);
  labs.sort((p, q) => (q.sel - p.sel) || (inView({ x: q.L2.lx, y: q.L2.ly }) - inView({ x: p.L2.lx, y: p.L2.ly })) || kv(q) - kv(p) || q.L2.len - p.L2.len);
  const hit = (r) => labels.some((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0) || icon.some((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0);
  let s = '';
  for (const o of labs) {
    const { l, L2, label, building, cAdd, upWork } = o;
    const work = building || cAdd || upWork;
    const nOpt = building ? 0 : Object.keys(Gm.LINE_OPTS).filter((k) => Gm.optOn(l, k, t)).length;
    const tw = textW7(label);
    const left = work ? 16 : 0, right = nOpt ? nOpt * 12 + 3 : 0;
    // 名前の文字の基準線（y）と、そこからの箱
    const boxOf = (x, y) => ({ x0: x - tw / 2 - left - 1, y0: y - 8, x1: x + tw / 2 + right + 1, y1: y + 3 });
    const spots = lineLabelSpots(L2, o.a, o.b).map((p) => {
      const up = p.side === 'up';
      const y = up ? p.y - (o.flowing ? 9 : 4) : p.y + (o.flowing ? 14 : 10);
      return { x: p.x, y };
    });
    let pick = spots.find((p) => !hit(boxOf(p.x, p.y)));
    if (!pick && o.sel) pick = spots[0];
    if (!pick) {
      if (!building) s += optMarks(l, L2.lx, L2.ly, t, true);
      continue;
    }
    const { x, y } = pick;
    labels.push(boxOf(x, y));
    const cls = building || upWork ? ' gwork' : o.hzT ? ' gtrip' : '';
    s += `<g class="gline glab${o.sel ? ' sel' : ''}" data-line="${l.id}"><text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="glabel${cls}">${label}</text>${work ? cone(x - tw / 2 - 8, y - 3, o.mk === 'work') : ''}${building ? '' : optMarks(l, x + tw / 2 + 9, y - 2.5, t, false, true)}</g>`;
  }
  return s;
}
// 1.6.4 50 Hz 網と 60 Hz 網の色分け（日本列島・交流の時代）：交流の線でつながった仮想節点の集まりごとに、その中の交流の発電機の周波数。
// 1.13.0 分割地点（FC・両サイクル）では 50/60 側を別々に塗る（見た目だけ。つなげるかどうかは grid.js の netHz）
function hzOfNodes(g) {
  const vMap = new Map();
  if (!Gm.isJapan(g) || g.era < 2) return { line: () => null, node: () => null };
  const up = new Map();
  const find = (x) => {
    while (up.has(x) && up.get(x) !== x) x = up.get(x);
    return x;
  };
  const join = (a, b) => {
    for (const v of [a, b]) if (!up.has(v)) up.set(v, v);
    const ra = find(a), rb = find(b);
    if (ra !== rb) up.set(ra, rb);
  };
  for (const l of g.lines) if (!Gm.LINES[l.kind].dc && !l.hzTrip) join(Gm.lineVEnd(g, l, 'a'), Gm.lineVEnd(g, l, 'b')); // 1.8.0 周波数違いで切れている線は網に入れない
  const acPlants = g.plants.filter((p) => Gm.PLANTS[p.type].ac && p.hz);
  for (const p of acPlants) {
    const vn = Gm.plantVNode(g, p);
    if (!up.has(vn)) up.set(vn, vn);
  }
  const hzRoot = new Map();
  for (const p of acPlants) {
    const vn = Gm.plantVNode(g, p);
    if (!hzRoot.has(find(vn))) hzRoot.set(find(vn), p.hz);
  }
  for (const v of up.keys()) {
    const hz = hzRoot.get(find(v));
    if (hz) vMap.set(v, hz);
  }
  return {
    line: (l) => vMap.get(Gm.lineVEnd(g, l, 'a')) || vMap.get(Gm.lineVEnd(g, l, 'b')) || null,
    node: (id) => {
      if (!Gm.isSplitSite(g, id)) return vMap.get(id) || null;
      const h50 = vMap.get(`${id}@50`), h60 = vMap.get(`${id}@60`);
      return h50 && h60 ? null : h50 || h60 || null;
    },
  };
}
// 1.6.5 危険の絵（中心 0・おおよそ ±5）：雷＝稲妻、塩害＝波、雪＝雪の結晶、地絡＝接地の記号 ⏚。地図の対策の印と、危険・対策の文字の前に添える
const HAZ_ICON = {
  thunder: '<path d="M1.2,-5 L-3.2,0.8 H-0.3 L-1.4,5 L3.2,-1 H0.3Z"/>',
  coast: '<path d="M-4.6,-1.6 C-3.4,-3.2 -2.2,-3.2 -1.1,-1.6 S1.2,0 2.3,-1.6 S4.4,-3.2 5,-2.2 M-4.6,2.4 C-3.4,0.8 -2.2,0.8 -1.1,2.4 S1.2,4 2.3,2.4 S4.4,0.8 5,1.8"/>',
  snow: '<path d="M0,-4.8 V4.8 M-4.2,-2.4 L4.2,2.4 M-4.2,2.4 L4.2,-2.4 M-1.3,-3.9 L0,-2.6 L1.3,-3.9 M-1.3,3.9 L0,2.6 L1.3,3.9"/>',
  ground: '<path d="M0,-4.8 V-0.6 M-4.2,-0.6 H4.2 M-2.7,1.7 H2.7 M-1.2,4 H1.2"/>',
  reactor: '<path d="M-4.2,-1.6 H3.6 M1.8,-3.5 L3.8,-1.6 L1.8,0.3 M4.2,1.8 H-3.6 M-1.8,-0.1 L-3.8,1.8 L-1.8,3.7"/>',
  anchor: '<circle cx="0" cy="-3.6" r="1.2"/><path d="M0,-2.4 V4.5 M-2.4,-0.8 H2.4 M-4.2,1.6 C-3.8,3.9 -1.8,4.6 0,4.6 C1.8,4.6 3.8,3.9 4.2,1.6 M-4.8,2.2 L-4.2,1.4 L-3.2,2.2 M4.8,2.2 L4.2,1.4 L3.2,2.2"/>',
  phone: '<path d="M-4.6,-2.6 C-4.6,-4.4 -3.4,-4.8 -2.4,-4.6 L-1.2,-2.4 C-1,-2 -1.2,-1.6 -1.6,-1.3 L-2.2,-0.9 C-1.5,0.7 -0.4,1.9 1.1,2.5 L1.6,1.9 C1.9,1.5 2.3,1.4 2.7,1.6 L4.7,2.8 C4.9,3.8 4.4,4.8 2.7,4.8 C-1.3,4.6 -4.6,1.4 -4.6,-2.6Z"/>', // 1.15.0 電力線搬送（保安通信）
  diff: '<path d="M-4.8,0 H-1.5 M-2.8,-1.8 L-1,0 L-2.8,1.8 M4.8,0 H1.5 M2.8,-1.8 L1,0 L2.8,1.8"/>', // 1.23.0 比率差動
  buchholz: '<circle cx="-1.8" cy="1.8" r="1.5"/><circle cx="1.8" cy="-0.4" r="1.3"/><circle cx="-0.4" cy="-3.2" r="1.1"/>', // 1.23.0 ブッフホルツ
  staticRelay: '<rect x="-3.4" y="-3.4" width="6.8" height="6.8" rx="1.1"/><path d="M-1.8,0.4 L-0.4,-1.8 L0.6,1.4 L1.8,-0.6"/>', // 1.23.0 静止形
  short: '<path d="M-4.8,0 H-3.4 C-3.4,-2.6 -1.2,-2.6 -1.2,0 C-1.2,-2.6 1.2,-2.6 1.2,0 C1.2,-2.6 3.4,-2.6 3.4,0 H4.8"/>', // 1.63.0 限流リアクトル（コイル）
  series: '<path d="M-4.8,0 H-1.1 M-1.1,-3.6 V3.6 M1.1,-3.6 V3.6 M1.1,0 H4.8"/>', // 1.64.0 直列コンデンサ
  oltc: '<path d="M-3.5,-2.5 H3.5 M-3.5,2.5 H3.5 M0,-4.5 V4.5 M-1.8,-2.8 L0,-4.6 L1.8,-2.8 M-1.8,2.8 L0,4.6 L1.8,2.8"/>', // 1.43.0 負荷時タップ切換器
};
const HAZ_WORD = { thunder: '雷', coast: '塩害', snow: '雪', ground: '地絡', reactor: '充電電流', anchor: '錨・漁具', phone: '保安通信', diff: '内部故障', buchholz: 'ガス検知', staticRelay: '静止形', oltc: '負荷時タップ', short: '短絡電流', series: '安定度' };
// 1.6.5 送電線の対策の印：その対策で防ぐ危険の絵に、右下の小さな ✓（緑）。架空地線＝雷・耐塩がいし＝塩害・相間スペーサ＝雪・消弧リアクトル＝地絡・分路リアクトル＝充電電流・埋設＝錨
const OPT_HAZ = { gw: 'thunder', insul: 'coast', spacer: 'snow', petersen: 'ground', reactor: 'reactor', bury: 'anchor', carrier: 'phone', clr: 'short', src: 'series' };
const SUB_OPT_HAZ = { diff: 'diff', buchholz: 'buchholz', staticRelay: 'staticRelay', oltc: 'oltc' };
const CHECK = '<path class="gchkb" d="M1.2,3.4 L2.7,4.9 L5.6,1.6"/><path class="gchk" d="M1.2,3.4 L2.7,4.9 L5.6,1.6"/>';
const optGlyph = (o) => {
  const h = OPT_HAZ[o] || SUB_OPT_HAZ[o];
  return `<g class="gh-${h}" transform="translate(-1.1,-1.1) scale(.78)">${HAZ_ICON[h]}</g>${CHECK}`;
};
// 文字の前に添える小さな絵（HTML）
export const hazIcon = (h) => (HAZ_ICON[h] ? `<svg class="ghazi" viewBox="-6 -6 12 12" aria-hidden="true"><g class="gh-${h}">${HAZ_ICON[h]}</g></svg>` : '');
export const optIcon = (o) => `<svg class="ghazi" viewBox="-6.5 -6.5 13 13" aria-hidden="true">${optGlyph(o)}</svg>`;
export const optKey = (o) => (o === 'carrier' ? `${optIcon(o)}＝${HAZ_WORD.phone}（${Gm.LINE_OPTS[o].name}）` : Gm.SUB_OPTS[o] ? `${optIcon(o)}＝${Gm.SUB_OPTS[o].name}` : `${optIcon(o)}＝${HAZ_WORD[OPT_HAZ[o]]}の対策（${Gm.LINE_OPTS[o].name}）`);
// 7px の文字の幅（おおよそ。半角 4px・全角 7px）
const textW7 = (str) => [...str].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 4 : 7), 0);
// x・y：left なら左端の印の中心（線の名前の右に並べる）、そうでなければ真ん中
function optMarks(l, x, y, t, dot, left = false) {
  const os = Object.keys(Gm.LINE_OPTS).filter((o) => Gm.optOn(l, o, t));
  if (!os.length) return '';
  if (dot) return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.4" class="goptdot"/>`; // 名前の出ない縮尺では点だけ
  const x0 = left ? x : x - ((os.length - 1) * 12) / 2;
  return os.map((o, i) => `<g class="gopt o-${o}" transform="translate(${(x0 + i * 12).toFixed(1)},${y.toFixed(1)})"><circle r="6.2" class="goptbg"/>${optGlyph(o)}</g>`).join('');
}
// 1.8.2 記念の建物：拡大したとき（日本列島は景色を描く幅 60 km 以下。古い島はいつも）、町のまわりの空いたアイコンの場所に小さな絵。見た目だけ
function decorsSvg(g, n, x, y) {
  const ds = Gm.decorsOf(g, n.id);
  if (!ds.length || (Gm.isJapan(g) && !Mg.sceneLevel(VIEW.w))) return '';
  // 町の絵の上（名前は下、発電所・変電所のアイコンは左右なので、上の真ん中を空けてある）
  const POS = [[0, -31], [-19, -29], [19, -29]];
  return ds.map((d, i) => Art.decorSvg(d.kind, x + POS[i][0], y + POS[i][1], 0.85)).join('');
}
// 1.6.4 発電所の稼働の光：引いて見たとき（点になる地点・幅 150 km 以上）も、動いている発電所に出力に応じた光彩。
// 止まっている・休止・待機は光らない。渇水で出力が落ちている水力は薄いオレンジ
function plantGlow(g, n, x, y, plants) {
  const ready = plants.filter((p) => p.readyAt <= g.t);
  const out = ready.reduce((a, p) => a + (g.last?.plants[p.id] || 0), 0);
  const cap = ready.reduce((a, p) => a + p.kw, 0);
  if (!(out > 0.5) || !cap) return '';
  const k = Math.min(1, out / cap);
  const dry = Gm.evOn(g, 'drought') && ready.some((p) => Gm.isHydroType(p.type) && (g.last?.plants[p.id] || 0) > 0);
  const r = Math.min(15, 6 + 2.2 * Math.log10(1 + out));
  const c = (rr) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rr.toFixed(1)}"/>`;
  return `<g class="gglowp${dry ? ' dry' : ''}" style="opacity:${(0.4 + 0.6 * k).toFixed(2)}">${c(r)}${c(r * 0.55)}</g>`;
}
// 1.7.4 届いていない町の赤い枠：全部届いていなければ一周、一部だけなら届いていない割合の弧（最低 1/4。上から時計回り）
function missRing(g, id, x, y, r) {
  const tw = g.last?.towns[id];
  if (!tw || !(tw.d > 1e-6) || tw.r >= 0.99) return '';
  const C = 2 * Math.PI * r;
  const k = tw.r <= 0.01 ? 1 : Math.max(0.25, 1 - tw.r);
  const dash = k >= 1 ? '' : ` stroke-dasharray="${(C * k).toFixed(1)} ${C.toFixed(1)}"`;
  return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" class="gmiss${r < 10 ? ' sm' : ''}" transform="rotate(-90 ${x.toFixed(1)} ${y.toFixed(1)})"${dash}/>`;
}
// 1.86.0 町の電圧の色の輪（g.acRules のみ。色の段は gridmenu.js の voltTier。範囲の中は細い緑。需要 0 の町は、範囲の中と高すぎる側だけ）
function volRing(g, id, x, y, r) {
  if (!g.acRules || g.acLast?.t !== g.last?.t) return '';
  const tv = g.acLast?.towns?.[id];
  if (!tv) return '';
  const c = Mn.townVoltCls(tv);
  if (!c) return '';
  return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" class="gvring ${c}${r < 10 ? ' sm' : ''}"/>`;
}
// 地点1つの絵。full：絵で描く／点で描く。c：建設モードの候補（'can'・'sel'）。lines：名前（1〜2行）。open：開いている地点か
function nodeSvg(g, n, x, y, { full, c, selId, lines, open, pos = 'b', hz = null, hzNo = false }) {
  const t = g.t;
  const mode = !U.B ? (selId === n.id ? ' sel' : '') : c === 'sel' ? ' sel' : c ? ' gcan' : hzNo && full ? ' ghzno' : ' gdim'; // 1.6.4 周波数違い：絵は薄く、札は読めるように
  const kind = n.town ? 'gtownn' : n.fc ? 'gsite gfcn' : n.coal ? 'gsite gcoaln' : n.geo ? 'gsite ggeon' : n.ow ? 'gsite gowin' : n.game ? 'gsite ggame' : 'gsite';
  const cls = `gnode ${kind}${mode}${open ? '' : ' gclosed'}${full ? '' : ' gdot'}`;
  const plants = g.plants.filter((p) => p.site === n.id);
  const subs = g.subs.filter((v) => v.town === n.id);
  const convs = (g.convs || []).filter((v) => v.town === n.id);
  const fcs = (g.fcs || []).filter((v) => v.site === n.id);
  const hvdcs = (g.hvdcs || []).filter((h) => h.a === n.id || h.b === n.id);
  const inc = g.incidents.some((i) => i.town === n.id || plants.some((p) => p.id === i.plant) || subs.some((v) => v.id === i.sub) || convs.some((v) => v.id === i.conv) || fcs.some((v) => v.id === i.fc) || hvdcs.some((h) => h.id === i.hvdc));
  const f = (v) => v.toFixed(1);
  // 1.6.4：稼働の光（点の地点はいつも。絵の地点は引いて見たときだけ）・周波数の色（網に入っている地点にほのかな円）
  const glow = plants.length && (!full || (Gm.isJapan(g) && VIEW.w >= 150)) ? plantGlow(g, n, x, y, plants) : '';
  const miss = n.town ? missRing(g, n.id, x, y, full ? 19 : 6.8) : '';
  const vring = n.town ? volRing(g, n.id, x, y, full ? 16 : 5.4) : '';
  const tint = hz ? `<circle cx="${f(x)}" cy="${f(y)}" r="${full ? 13 : 7}" class="ghztint h${hz}"/>` : '';
  if (!full) {
    // 点：町は灯り具合の色、変換所は小さな四角、炭田は小さな黒い山、水力の用地は小さな菱形
    const look = n.town ? Art.townLook(g, n) : null;
    const dot = n.town
      ? `<circle cx="${f(x)}" cy="${f(y)}" r="3.6" class="gdotc t-${look.state}"/>`
      : n.fc
        ? `<rect x="${f(x - 3.4)}" y="${f(y - 3.4)}" width="6.8" height="6.8" rx="1.2" class="gdotc f${fcs.length || hvdcs.length ? ' has' : ''}"/>`
        : n.coal
          ? `<path d="M${f(x - 4.4)},${f(y + 3.2)} L${f(x)},${f(y - 3.6)} L${f(x + 4.4)},${f(y + 3.2)}Z" class="gdotc c${plants.length ? ' has' : ''}"/>`
          : `<path d="M${f(x)},${f(y - 3.6)} L${f(x + 3.6)},${f(y)} L${f(x)},${f(y + 3.6)} L${f(x - 3.6)},${f(y)}Z" class="gdotc s${plants.length ? ' has' : ''}"/>`;
    return `<g class="${cls}" data-node="${n.id}"><circle cx="${f(x)}" cy="${f(y)}" r="9" fill="transparent"/>${glow}${tint}${vring}${miss}${dot}${inc ? `<circle cx="${f(x + 4)}" cy="${f(y - 4)}" r="3" fill="var(--ng)"/>` : ''}</g>`;
  }
  // 1.5.3：町は家並み（灯ると窓が光り、まわりに光の輪）、1.10.1 炭田は小さな黒い石炭の山、1.13.0 変換所は四角と双方向矢印、水力の用地は菱形。発電所・変電所・FC は種類のアイコンを横に出し、短い線でつなぐ（gridart.js）
  let body = n.town
    ? Art.townSvg(x, y, Art.townLook(g, n))
    : n.fc
      ? `<g class="gfcnode${fcs.length || hvdcs.length ? ' has' : ''}" transform="translate(${f(x)},${f(y)})"><rect x="-9" y="-8" width="18" height="16" rx="3" class="gfcbody"/><path d="M-5-2h10M2.8-4.2L5-2 2.8.2M5 2.5H-5M-2.8.3L-5 2.5-2.8 4.7" class="gfcar"/></g>`
      : n.coal
        ? `<g class="gcoal${plants.length ? ' has' : ''}" transform="translate(${f(x)},${f(y)})"><path d="M-9.5,6.5 L-4.5,-2.5 L0,-6.5 L4.5,-2 L9.5,6.5Z" class="gcoalbody"/><path d="M-4.5,-2.5 L-1,1.2 L3.5,-2" class="gcoalhi"/></g>`
        : `<path d="M${f(x)},${f(y - 9)} L${f(x + 9)},${f(y)} L${f(x)},${f(y + 9)} L${f(x - 9)},${f(y)}Z" class="gsitebody${plants.length ? ' has' : ''}"/>`;
  body += Art.assetsSvg(g, n, x, y, Art.iconSide(Gm.nodesOf(g), n.id));
  if (n.town && full) body += decorsSvg(g, n, x, y);
  // 工事中の発電所・変圧器・変換所・FC・両サイクル：残りの時間を小さく添える
  const work = [...plants, ...subs, ...convs, ...fcs].filter((v) => v.readyAt > t).map((v) => v.readyAt - t).concat(plants.filter((p) => p.dualHzAt > t).map((p) => p.dualHzAt - t));
  if (work.length) body += `<text x="${f(x)}" y="${f(y - 25)}" class="glabel gwork">工事 あと${hoursText(Math.min(...work))}</text>${cone(x + 14, y + 13, markOf(n.id) === 'work')}`;
  // 1.13.0 FC 送電中の向き矢印と MW（地点の上）
  const fcFl = fcs.some((v) => v.readyAt <= t) ? g.last?.fcs?.[n.id] : null;
  if (fcFl && fcFl.totalKw > 0.5) {
    const ftxt = `${fcFl.dir === '50to60' ? '50→60' : '60→50'} ${kw(fcFl.totalKw)}`;
    const fw = Math.max(54, textW7(ftxt) + 10);
    const fy = work.length ? y - 39 : y - 26;
    body += `<g class="gfcflow${fcFl.helpKw > 0.5 ? ' help' : ''}"><rect x="${f(x - fw / 2)}" y="${f(fy - 9)}" width="${f(fw)}" height="12" rx="6"/><text x="${f(x)}" y="${f(fy)}">${ftxt}</text></g>`;
  }
  const mk = markOf(n.id);
  if (mk === 'done') body = `<g class="gbounce">${body}</g>`;
  else if (mk === 'doneplant') body = `<g class="gdoneplant" style="transform-origin:${f(x)}px ${f(y)}px">${body}<circle cx="${f(x)}" cy="${f(y)}" r="22" class="gdoneburst"/></g>`;
  else if (mk === 'donesub') body = `<g class="gdonesub">${body}<circle cx="${f(x)}" cy="${f(y)}" r="18" class="gdonesubring"/></g>`;
  else if (mk === 'firsttown') body = `<g class="gfirsttown" style="transform-origin:${f(x)}px ${f(y)}px">${body}<circle cx="${f(x)}" cy="${f(y)}" r="26" class="gfirstburst"/></g>`;
  const wv = n.town ? waveOf(n.id) : null;
  if (wv) body = `<g class="gwave-${wv.kind}" style="--wdelay:${wv.delay}ms">${body}</g>`;
  const ring = !U.B ? (selId === n.id ? `<circle cx="${f(x)}" cy="${f(y)}" r="17" class="gselring"/>` : '') : c === 'sel' ? `<circle cx="${f(x)}" cy="${f(y)}" r="17" class="gselring"/>` : c ? `<circle cx="${f(x)}" cy="${f(y)}" r="16" class="gpulse"/><circle cx="${f(x)}" cy="${f(y)}" r="16" class="gring"/>` : '';
  // 名前（pos：b＝下・t＝上・r＝右・l＝左）
  const nh = lines.length * 10.5;
  const [tx, ty, anc] = { b: [x, y + 23, ''], t: [x, y - 17 - nh, ''], r: [x + 13, y + 3.5 - (nh - 10.5) / 2, ' start'], l: [x - 13, y + 3.5 - (nh - 10.5) / 2, ' end'] }[pos] || [x, y + 23, ''];
  const name = lines.length ? `<text y="${f(ty)}" class="gname${anc ? ` a${anc.trim()}` : ''}">${lines.map((v, i) => `<tspan x="${f(tx)}" dy="${i ? 10.5 : 0}">${A.esc(v)}</tspan>`).join('')}</text>` : '';
  // 1.6.4 建設モード：周波数が違うためにつなげない地点に短い札（押すと理由。buildTap → whyNot）
  const hzTag = hzNo ? `<g class="ghztag"><rect x="${f(x - 27)}" y="${f(y - 36)}" width="54" height="13" rx="6.5"/><text x="${f(x)}" y="${f(y - 26.5)}">周波数違い</text></g>` : '';
  return `<g class="${cls}" data-node="${n.id}"><circle cx="${f(x)}" cy="${f(y)}" r="23" fill="transparent"/>${glow}${tint}${vring}${ring}${miss}${body}
      ${name}${hzTag}
      ${inc ? `<circle cx="${f(x + 12)}" cy="${f(y + 8)}" r="6" fill="var(--ng)"/><text x="${f(x + 12)}" y="${f(y + 11)}" class="gbang">!</text>` : ''}</g>`;
}
// 1.7.4 流れの向きの矢印（線の中ほど。縮小しても出す）。色は使用率（50% までは文字の色、そこから上は線と同じ色）。
// 黄色い点線（送電の演出）と見分けがつくよう、塗りの三角に地図の色の縁
function flowArrow(P, a, b, toB, w, u) {
  if (P.len < 22) return '';
  let dx = b.x - a.x, dy = b.y - a.y;
  if (!toB) (dx = -dx), (dy = -dy);
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const s = 3.2 + w * 0.9;
  const x = P.lx - ux * s * 0.2, y = P.ly - uy * s * 0.2;
  const f = (v) => v.toFixed(1);
  const col = Mn.utilTier(u) === 0 ? 'var(--text)' : utilColor(u);
  return `<path d="M${f(x + ux * s)},${f(y + uy * s)} L${f(x - ux * s * 0.7 + uy * s * 0.75)},${f(y - uy * s * 0.7 - ux * s * 0.75)} L${f(x - ux * s * 0.7 - uy * s * 0.75)},${f(y - uy * s * 0.7 + ux * s * 0.75)}Z" class="garrow" fill="${col}"/>`;
}
// 電気の流れ（黄色い点線）：流れている線にだけ重ね、流れる向き（last.lines の to）に動かす。速さは使用率で3段階
// 描き直しても動きが途切れないよう、描いたあとに syncFlows で動きの起点を文書の時計の0にそろえる（同じ段なら位相が同じになる）
const FLOW_SEC = [0, 2.4, 1.4, 0.8];
// 工事の印（三角コーン）。pop：建設を始めた直後（ぽんと出る）
const cone = (x, y, pop) => `<g class="gcone${pop ? ' gpop' : ''}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><path d="M-5.5,5 L0,-7 L5.5,5Z" fill="#e8812c" stroke="#7a3d0b" stroke-width=".8"/><path d="M-3.2,0 h6.4" stroke="#fff" stroke-width="1.6"/><rect x="-7" y="4.2" width="14" height="2.6" rx="1" fill="#7a3d0b"/></g>`;
function flowPath(g, l, a, b, P, wait = false) {
  const f = g.last?.lines[l.id];
  if (!f || !(f.p > 1e-3) || l.readyAt > g.t || Gm.lineCircuits(l, g.t) <= 0) return '';
  const tier = f.util < 0.3 ? 1 : f.util < 0.8 ? 2 : 3;
  const sec = FLOW_SEC[tier];
  const K = Gm.LINES[l.kind];
  const w = lineWidth(K) + 0.8; // 下の線より少し太く。暗い縁（gflowe）を下に敷いて、明るい地図でも見えるように
  const d = f.to === l.a ? P.back : P.d;
  const wt = wait ? ' gwait' : ''; // 開通した線：一度光ってから流れ始める
  return `<path d="${d}" class="gflowe s${tier}${wt}" stroke-width="${w + 1.6}" data-sec="${sec}"/><path d="${d}" class="gflow s${tier}${wt}" stroke-width="${w}" data-sec="${sec}"/>`;
}
function syncFlows() {
  for (const el of document.querySelectorAll('.gmap [data-sec]')) {
    const a = el.getAnimations?.()[0];
    if (a && 'startTime' in a) a.startTime = 0;
    else el.style.animationDelay = `${(-((Date.now() / 1000) % Number(el.dataset.sec))).toFixed(3)}s`; // 古いブラウザ：現在時刻から決める
  }
  // 1.5.3：町の灯り・煙・水・水車・点滅も、描き直しで動きがやり直しにならないよう位相をそろえる
  for (const el of document.querySelectorAll('.gmap .gsync')) for (const a of el.getAnimations?.() || []) if ('startTime' in a) a.startTime = 0;
}
// 描き直し：上の層は毎回、下の層は系統・時代が変わったときだけ（拡大・移動は transform だけ）
export function drawMap() {
  const wrap = document.querySelector('[data-mapwrap]');
  if (!wrap) return;
  const g = G();
  ensureView(g);
  // 1.7.3 日本列島：下の層と景色の層は 1 枚の canvas に描く（見え方・景色・色が変わったときだけ。paintBase）。古い島は SVG
  const jp = Gm.isJapan(g);
  let base = wrap.querySelector('[data-base]');
  if (jp !== ('cv' in base.dataset)) {
    if (!jp) Mc.release(base);
    base.outerHTML = jp ? CANVAS_HTML : baseSvg(g);
    base = wrap.querySelector('[data-base]');
  }
  if (jp) paintBase(g, base);
  else {
    if (VIEW.base !== baseKeyOf(g)) (base.outerHTML = baseSvg(g)), (base = wrap.querySelector('[data-base]'));
    base.setAttribute('viewBox', mapVB());
    base.querySelector('[data-basetf]').setAttribute('transform', baseTf());
  }
  const top = wrap.querySelector('[data-top]');
  top.setAttribute('viewBox', mapVB());
  top.innerHTML = topInner(g);
  const night = wrap.querySelector('[data-night]');
  if (night) night.style.opacity = nightLevel(g);
  syncFlows();
}
// 選んだ地点がシートの下に隠れる／端に近いときだけ、見えている部分の真ん中へ平行移動（閉じても戻さない）
function targetPointForSheet(g) {
  if (sheetMode === 'detail' && U.sel) {
    if (U.sel.kind === 'node') {
      const n = Gm.nodeOf(g, U.sel.id);
      return n ? at(n) : null;
    }
    if (U.sel.kind === 'hvdc') {
      const h = (g.hvdcs || []).find((x) => x.id === U.sel.id);
      if (!h) return null;
      const P = linePath(at(Gm.nodeOf(g, h.a)), at(Gm.nodeOf(g, h.b)), 'direct', true);
      return { x: P.lx, y: P.ly };
    }
    if (U.sel.kind === 'ctrl') return g.ctrl ? at(Gm.nodeOf(g, g.ctrl.site)) : null; // 1.15.0
    if (U.sel.kind === 'link') {
      const k = (g.links || []).find((x) => x.id === U.sel.id);
      if (!k) return null;
      const pa = at(Gm.nodeOf(g, k.a)), pb = at(Gm.nodeOf(g, k.b));
      return { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
    }
    const l = g.lines.find((x) => x.id === U.sel.id);
    if (!l) return null;
    const P = linePath(at(Gm.nodeOf(g, l.a)), at(Gm.nodeOf(g, l.b)), l.route, Gm.LINES[l.kind].dc);
    return { x: P.lx, y: P.ly };
  }
  if (sheetMode === 'bcard' && U.B) {
    if (U.B.kind === 'plant' || U.B.kind === 'fc') return U.B.site ? at(Gm.nodeOf(g, U.B.site)) : null;
    if (U.B.kind === 'sub' || U.B.kind === 'conv' || U.B.kind === 'ctrl') return U.B.town ? at(Gm.nodeOf(g, U.B.town)) : null;
    if (U.B.from && U.B.to) {
      const pa = at(Gm.nodeOf(g, U.B.from)), pb = at(Gm.nodeOf(g, U.B.to));
      return { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
    }
  }
  return null;
}
function cancelPendingPan() {
  if (!U.pendingPan) return;
  clearTimeout(panTimer);
  const { wrap, v } = U.pendingPan;
  U.pendingPan = null;
  if (wrap?.isConnected) {
    wrap.style.transition = '';
    wrap.style.transform = '';
  }
  VIEW.x = v.x;
  VIEW.y = v.y;
  drawMap();
}
export function panIfHidden() {
  if (!onGrid() || !sheetMode) return;
  const g = G();
  const pt = targetPointForSheet(g);
  const sh = document.querySelector('[data-bsheet]');
  const wrap = document.querySelector('[data-mapwrap]');
  if (!pt || !sh || !wrap) return;
  const sheetH = sheetMode === 'detail' || sheetMode === 'panel' ? (sheetFull ? fullH() : halfH(sheetMode)) : sh.offsetHeight;
  const { dx, dy } = Mn.panDeltaForSheet(pt, { w: VIEW.W, h: VIEW.H }, sheetH);
  if (!dx && !dy) return;
  const k = scaleK();
  const v = clampView(g, { x: VIEW.x - dx / k, y: VIEW.y - dy / k, w: VIEW.w });
  const rdx = (VIEW.x - v.x) * k, rdy = (VIEW.y - v.y) * k;
  if (Math.hypot(rdx, rdy) < 2) return;
  if (U.pendingPan) cancelPendingPan();
  if (still() || Math.abs(rdx) > VIEW.W * 0.35 || Math.abs(rdy) > VIEW.H * 0.35) {
    VIEW.x = v.x;
    VIEW.y = v.y;
    drawMap();
    tutFollow();
    return;
  }
  U.pendingPan = { wrap, v };
  wrap.style.transition = 'transform .25s ease';
  void wrap.offsetWidth;
  wrap.style.transform = `translate(${rdx.toFixed(1)}px,${rdy.toFixed(1)}px)`;
  panTimer = setTimeout(() => {
    cancelPendingPan();
    tutFollow();
  }, 260);
}
// 地図が動いたあと：地図・メニュー・下シートを描き直す
export function afterMove() {
  drawMap();
  drawMenu();
  syncSheet(true);
  tutFollow();
}

// 地図を押す・動かす（1.6.0）：1本指で移動、2本指で拡大・縮小、空いたところを2回押すと拡大（PC はホイールでも）。
// 押すのと動かすのは 8px 動いたかどうかで分ける。押したときは、押した場所（pointerdown）の地点・線を覚えて、離したときに動かす
// 1.7.2：地図は指が触れた最初の move から指について動かす（8px を超えた瞬間にまとめて跳ばない）。
// 8px を超えずに離したら「押した」として、ついてきた分を元に戻してから押したときの処理をする
const MOVE_PX = 8;
const GS = { pts: new Map(), start: null, moved: false, pinch: null, lastTap: null, tf: null, dirty: false, lastFill: 0, raf: 0, hid: false, rect: null };
let mapRO = null;
export function bindMap() {
  const mid = document.querySelector('[data-mid]');
  const box = document.querySelector('[data-mapbox]');
  const wrap = () => document.querySelector('[data-mapwrap]');
  GS.rect = null; // 画面を作り直したら、測り直し・隠したメニューの印もやり直し
  GS.hid = false;
  // 1.7.2：地図の枠の位置は、最初の指が触れたときに1回だけ測って使い回す（move のたびに配置の計算をさせない）
  const rel = (e, fresh = false) => {
    if (fresh || !GS.rect) GS.rect = box.getBoundingClientRect();
    return { x: e.clientX - GS.rect.left, y: e.clientY - GS.rect.top };
  };
  // 1.7.2：動かしている間はメニュー・線のメニューを隠す（祖先クラスは変えない）。1.10.3：使い手側の動き層だけ止める
  const hideMenu = (h) => {
    if (GS.hid === h) return;
    GS.hid = h;
    const m = document.querySelector('[data-menu]');
    if (m) m.style.visibility = h ? 'hidden' : '';
    const gm = document.querySelector('[data-top] .gmotions');
    if (gm) gm.classList.toggle('paused', h);
  };
  // 1.6.4：動かしている途中の形も、地図の範囲と拡大の限度に収める（離したとき・途中の描き直しで、地図が跳ね戻らないように）
  // 画面の点 p' ＝ s・p ＋ t のとき、新しい見え方は x' ＝ x − t／(s・k)、w' ＝ w／s
  const clampTf = (tx, ty, s) => {
    const k0 = scaleK();
    const v = clampView(G(), { x: VIEW.x - tx / s / k0, y: VIEW.y - ty / s / k0, w: VIEW.w / s });
    const s2 = VIEW.w / v.w;
    return [s2 * k0 * (VIEW.x - v.x), s2 * k0 * (VIEW.y - v.y), s2];
  };
  const setTf = (tx0, ty0, s0) => {
    const [tx, ty, s] = clampTf(tx0, ty0, s0);
    GS.tf = { tx, ty, s };
    const w = wrap();
    if (w) w.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
  };
  // 動かした分を VIEW に移して描き直す（画面の点 p' ＝ s・p ＋ t）
  const apply = (tf) => {
    const k0 = scaleK();
    VIEW.x += -tf.tx / tf.s / k0;
    VIEW.y += -tf.ty / tf.s / k0;
    VIEW.w /= tf.s;
    clampView(G());
  };
  const commit = () => {
    const tf = GS.tf;
    GS.tf = null;
    if (GS.raf) cancelAnimationFrame(GS.raf), (GS.raf = 0);
    const w = wrap();
    if (w) w.style.transform = '';
    hideMenu(false);
    const dirty = GS.dirty;
    GS.dirty = false;
    if (!tf && !dirty) return;
    if (tf) apply(tf);
    afterMove();
  };
  // 1.6.4 動かしている途中の描き直し：まわりに描いておいた分（MAP_PAD）を使い切りそうなとき・大きく拡大したときだけ、
  // 指を離す前に地図を描き直す（メニュー・カードは離したときに）。続けて描き直すのは 0.2 秒に1回まで
  const needFill = (tf) => {
    const W = VIEW.W, H = VIEW.H, m = 0.35 * MAP_PAD;
    const x0 = -tf.tx / tf.s, x1 = (W - tf.tx) / tf.s, y0 = -tf.ty / tf.s, y1 = (H - tf.ty) / tf.s;
    return tf.s > 1.7 || x0 < -W * (MAP_PAD - m) || x1 > W * (1 + MAP_PAD - m) || y0 < -H * (MAP_PAD - m) || y1 > H * (1 + MAP_PAD - m);
  };
  const fill = () => {
    GS.raf = 0;
    const tf = GS.tf;
    if (!tf || !GS.pts.size) return;
    GS.lastFill = Date.now();
    GS.tf = null;
    apply(tf);
    const w = wrap();
    if (w) w.style.transform = '';
    drawMap();
    GS.dirty = true;
    // 指の今の位置を、新しい起点にする
    const one = { tx: 0, ty: 0, s: 1 };
    if (GS.pinch && GS.pts.size >= 2) {
      const [a, b] = [...GS.pts.values()];
      GS.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, base: one };
    } else if (GS.start) {
      const q = GS.pts.get(GS.start.id);
      if (q) GS.start = { ...GS.start, x: q.x, y: q.y, base: one };
    }
  };
  const maybeFill = () => {
    if (GS.raf || !GS.tf || !needFill(GS.tf) || Date.now() - GS.lastFill < 200) return;
    GS.raf = requestAnimationFrame(fill);
  };
  box.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    cancelPendingPan();
    const p = rel(e, GS.pts.size === 0);
    GS.pts.set(e.pointerId, p);
    if (GS.pts.size === 1) {
      const el = e.target.closest('[data-node],[data-line],[data-hvdc]');
      GS.start = { ...p, id: e.pointerId, node: el?.dataset.node || null, line: el?.dataset.line || null, hvdc: el?.dataset.hvdc || null, at: Date.now(), base: { tx: 0, ty: 0, s: 1 } };
      GS.moved = false;
      GS.pinch = null;
    } else if (GS.pts.size === 2) {
      const [a, b] = [...GS.pts.values()];
      GS.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, base: GS.tf || { tx: 0, ty: 0, s: 1 } };
      GS.moved = true;
    }
    box.setPointerCapture?.(e.pointerId);
  });
  box.addEventListener('pointermove', (e) => {
    if (!GS.pts.has(e.pointerId)) return;
    const p = rel(e);
    GS.pts.set(e.pointerId, p);
    if (GS.pinch && GS.pts.size >= 2) {
      const [a, b] = [...GS.pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const P0 = GS.pinch.base, k = d / GS.pinch.d;
      // 指の真ん中の点が、指の下に残るように
      const s = P0.s * k;
      setTf(m.x - k * (GS.pinch.m.x - P0.tx), m.y - k * (GS.pinch.m.y - P0.ty), s);
      hideMenu(true);
      maybeFill();
      return;
    }
    const st = GS.start;
    if (!st || st.id !== e.pointerId || GS.pts.size !== 1) return;
    const dx = p.x - st.x, dy = p.y - st.y;
    // 一度でも 8px を超えたら「動かした」（戻ってきても押したにはしない）
    if (!GS.moved && Math.hypot(dx, dy) > MOVE_PX) GS.moved = true, hideMenu(true);
    setTf(st.base.tx + dx, st.base.ty + dy, st.base.s);
    if (GS.moved) maybeFill();
  });
  const end = (e) => {
    if (!GS.pts.has(e.pointerId)) return;
    GS.pts.delete(e.pointerId);
    if (GS.pts.size > 0) {
      // 2本指の片方を離した：残りの指で続けて動かせるように、いまの形を起点にする
      if (GS.pinch) {
        GS.pinch = null;
        const [q] = [...GS.pts.values()];
        GS.start = { x: q.x, y: q.y, id: [...GS.pts.keys()][0], node: null, line: null, base: GS.tf || { tx: 0, ty: 0, s: 1 } };
      }
      return;
    }
    const st = GS.start;
    GS.start = null;
    if (GS.moved) {
      GS.moved = false;
      GS.pinch = null;
      if (GS.tf && GS.tf.s === 1 && !GS.tf.tx && !GS.tf.ty) GS.tf = null;
      return commit();
    }
    // 1.7.2 押した（8px を超えなかった）：指についてきた分を元に戻す（VIEW は変えない）
    if (GS.tf) {
      GS.tf = null;
      const w = wrap();
      if (w) w.style.transform = '';
    }
    hideMenu(false);
    if (!st || e.type === 'pointercancel') return;
    // 押した：空いたところを2回続けて押すと拡大
    const p = rel(e);
    const now = Date.now();
    if (!st.node && !st.line && !st.hvdc) {
      const lt = GS.lastTap;
      if (lt && now - lt.at < 320 && Math.hypot(p.x - lt.x, p.y - lt.y) < 30) {
        GS.lastTap = null;
        return zoomAt(p.x, p.y, 2);
      }
      GS.lastTap = { ...p, at: now };
    } else GS.lastTap = null;
    mapTap(st.node, st.line, st.hvdc);
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  box.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = rel(e, true);
    zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0018));
  }, { passive: false });
  mid.addEventListener('contextmenu', (e) => e.target.closest('[data-mapbox]') && e.preventDefault());
  // 隅のボタン：全体・始めた町
  box.querySelectorAll('[data-zoom]').forEach((b) => {
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('pointerup', (e) => e.stopPropagation());
    b.onclick = () => {
      if (b.dataset.zoom === 'all') viewAll(G());
      else viewStart(G());
      afterMove();
      tutEv(`zoom:${b.dataset.zoom}`);
    };
  });
  // 1.6.2 地形の凡例（押すと開く・閉じる）
  const bindKey = () => {
    const k = box.querySelector('[data-terkey]');
    if (!k) return;
    k.addEventListener('pointerdown', (e) => e.stopPropagation());
    k.addEventListener('pointerup', (e) => e.stopPropagation());
    k.querySelector('[data-terkeybtn]').onclick = () => {
      keyOpen = !keyOpen;
      k.outerHTML = terrainKeyHtml(G());
      bindKey();
    };
  };
  bindKey();
  // 画面の大きさが変わったら、真ん中と縮尺を残して描き直す（24時間グラフの折りたたみによる高さ変化は上端の差だけずらす）
  mapRO?.disconnect();
  if (window.ResizeObserver) {
    mapRO = new ResizeObserver(() => {
      if (!box.isConnected || !box.clientWidth) return;
      if (syncMidBox()) afterMove();
    });
    mapRO.observe(box);
  }
}
// 画面の点 (px, py) を中心に s 倍
function zoomAt(px, py, s) {
  const g = G();
  const k0 = scaleK();
  const mx = VIEW.x + px / k0, my = VIEW.y + py / k0;
  VIEW.w /= s;
  clampView(g);
  const k1 = scaleK();
  VIEW.x = mx - px / k1;
  VIEW.y = my - py / k1;
  clampView(g);
  afterMove();
  tutEv('zoom');
}
// 地点・線を押すとメニュー。同じものをもう一度押す（詳細シート中ならメニューに戻し、メニュー中なら閉じる）・空いたところを押すと全部閉じる
// 1.6.0：まだ開いていない地点は「◯◯から」と出す
function mapTap(node, line, hvdc) {
  if (U.B) return node ? buildTap(node) : null;
  if (U.panel) {
    setPanel(null);
    if (!node && !line && !hvdc) return;
  }
  if (node && !Gm.nodeOpen(G(), node)) {
    const n = Gm.nodeOf(G(), node);
    return A.toast(`${n.name}：${eraName(Gm.openEra(G(), n))}から（まだ開いていない）`);
  }
  const tapSel = (kind, id) => {
    if (U.sel?.kind === kind && U.sel.id === id) {
      if (U.sel.detail) {
        U.sel.detail = false;
        U.sel.branch = null;
        U.sel.anim = 'menu';
        syncSheet();
        drawMenu();
        return;
      }
      return closeSel();
    }
    openSel(kind, id);
  };
  if (node) return tapSel('node', node);
  if (line) return tapSel('line', line);
  if (hvdc) return tapSel('hvdc', hvdc);
  if (U.sel) closeSel();
}
