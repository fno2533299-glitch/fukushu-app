// 動く系統の画面（1.14.5 で gridui.js から分けた）：事故・出来事の演出・状態の札・小さなグラフ・いま起きていること・収益の演出・したことの表示・1.10.3 の演出
// 共有の状態（2つ以上のファイルが書き換える変数）は gridstate.js の U

import * as Gm from './grid.js';
import * as Mn from './gridmenu.js';
import { GRID_IMAGES } from './gridimg.js';
import * as Mc from './mapcanvas.js';
import { U } from './gridstate.js';
import {
  A, balance, demoOn, DEV, G, kw, learningNow, onGrid, pct, PH, pic, PIC, picSrc, recordNow, save, seen, setPanel, timeLabel, togglePanel,
  tutOn, yen, yenShort,
} from './gridui.js';
import { afterMove, at, bboxOf, drawMap, fitView, VIEW } from './gridmap.js';
import { enterBuild, goUnit, openSel, sheet, unitButtons } from './gridsel.js';
import { AC_FIX_HINT, confOf, openConvBuild, whyActionBtnsHtml, whyActionsOf } from './griddetail.js';
import { drainMissions, kwh } from './gridpanels.js';
import { unitsToggle } from './gridsupply.js';
import { incidentScreen, openConsultListFromGrid } from './gridquiz.js';
import { openResultView } from './gridresult.js';
import { hTop, vreBands } from './gridvreui.js';
import { hydroGeoName } from './gridgeoui.js'; // 1.72.0
import { actCue, chime, cue, cues, eventCues, incidentCues, stopHum } from './gridsnd.js';

// ---- 1.5.3 事故・出来事が起きたときの演出：暗くする → 絵が下から中央へ → 赤い太字「◯◯発生」→ ボタン ----
// 開いている間に起きたものだけ（閉じていた間の分は前回からの結果と状態の札）。続けて起きたら順に、3つ目からはまとめる。
// チュートリアル・事故の問題の途中には出さず、系統の画面に戻ってから出す。テーマがシンプルでも出し、演出ありでは揺れと音を足す
export const AL = { g: null, seen: null, queue: [], busy: false };
export function markSeen() {
  AL.g = G();
  AL.seen = AL.g ? Mn.alertSeen(AL.g) : null;
}
export function leaveGrid() {
  U.inGrid = false;
  stopHum(0.2);
  U.townView = null;
  U.resultView = null;
  AL.queue = [];
  document.querySelector('.gmach')?.dispatchEvent(new CustomEvent('gmach:close'));
  document.querySelector('.gfreqov')?.dispatchEvent(new CustomEvent('gfreqov:close'));
  // 1.7.3：地図の canvas のメモリを手放す。別の画面に入れ替わってから（保存を待つ間に地図が消えて見えないように）
  const cv = U.liveCv;
  U.liveCv = null;
  let n = 0;
  const gone = () => (!cv || cv === U.liveCv ? null : !cv.isConnected ? Mc.release(cv) : ++n < 20 && setTimeout(gone, 250));
  gone();
}
// 時間が進んだあとに呼ぶ：新しく起きたものを待ち行列へ（別の系統に切り替わった・系統を開いていない・チュートリアルの間は印だけ）
export function collectAlerts() {
  const g = G();
  if (!g) return;
  if (AL.g !== g || !AL.seen) return markSeen();
  const fresh = Mn.newAlerts(g, AL.seen);
  markSeen();
  if (!fresh.length || !U.inGrid || tutOn()) return;
  AL.queue.push(...fresh);
  drainAlerts();
}
const alertIdle = () => onGrid() && !tutOn() && !DEV.running && !document.querySelector('.modal, .goverlay, .galert, .gtut, .gfreqov');
export async function drainAlerts() {
  if (AL.busy || !AL.queue.length || !alertIdle()) return;
  AL.busy = true;
  try {
    const g = G();
    const live = AL.queue.splice(0).filter((a) => a.kind !== 'inc' || g.incidents.some((i) => i.id === a.id)); // もう片づいた事故は出さない
    const { each, rest } = Mn.planAlerts(live);
    for (let k = 0; k < each.length; k++) {
      const a = each[k];
      const r = await showAlert(a);
      if (r === 'go') {
        AL.queue.unshift(...each.slice(k + 1), ...rest); // 残りは系統の画面に戻ってから
        AL.busy = false;
        return incidentScreen(a.id);
      }
      if (r === 'list') setPanel('list');
    }
    if (rest.length) {
      const r = await showAlert({ kind: 'rest', head: `ほかにも ${rest.length}件`, text: rest.map((a) => a.head).join('・'), pic: null });
      if (r === 'list') setPanel('list');
    }
  } finally {
    AL.busy = false;
    if (AL.queue.length) setTimeout(drainAlerts, 0); // 出している間に起きたもの
    else setTimeout(drainMissions, 0); // 1.8.0 演出のあとに、達成したミッションの答え合わせ
  }
}
function alertPic(id) {
  const src = id && (GRID_IMAGES[id] || GRID_IMAGES[Mn.PIC_FALLBACK[id]]);
  if (src) seen(GRID_IMAGES[id] ? id : Mn.PIC_FALLBACK[id]);
  return src ? `<img src="${src}" alt="">` : `<svg viewBox="0 0 48 36" aria-hidden="true">${PH.storm}</svg>`;
}
// 1.71.0 起きたことの音（雷・放電・遮断器・うなりの低下・風）。このあと赤い太字で警告の音が鳴る
function alertSound(a) {
  if (a.kind === 'ev') return cues(eventCues(a.key));
  const g = G();
  const inc = a.kind === 'inc' && g.incidents.find((i) => i.id === a.id);
  if (inc) cues(incidentCues(inc, Gm.targetOf(g, inc)).filter((k) => k !== 'sag' || Gm.freqNow(g)), { f0: Gm.freqNow(g) || 50 });
}
// 1枚の演出。戻り値（Promise）：押したボタン（go・list・close）
function showAlert(a) {
  return new Promise((resolve) => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ov = document.createElement('div');
    ov.className = `galert k-${a.kind}${A.fx() ? ' fx' : ''}${still ? ' still' : ''}`;
    ov.setAttribute('role', 'alertdialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', a.head);
    const btns = a.kind === 'inc' ? '<button class="btn primary" data-al="go">対処を選ぶ</button><button class="btn" data-al="list">あとで（一覧へ）</button>' : a.kind === 'rest' ? '<button class="btn primary" data-al="list">一覧へ</button><button class="btn" data-al="close">閉じる</button>' : '<button class="btn primary" data-al="close">閉じる</button>';
    const note = a.kind === 'inc' ? '<p class="galnote">ゲームの1日（現実の1時間）のうちに対処を選ぶ。選ばなければ標準の被害で片づく</p>' : '';
    // 1.6.1：報告の形の事故（「変圧器の損失報告」など）は、上に小さく「事故発生」を足して「◯◯発生」とそろえる
    const kicker = a.kind === 'inc' && Mn.isReport(a.key) ? '<small class="galkick">事故発生</small>' : '';
    ov.innerHTML = `<div class="galbox"><div class="galpic${a.pic ? '' : ' ph'}">${alertPic(a.pic)}<p class="galhead">${kicker}${A.esc(a.head)}</p></div><p class="galtext">${A.esc(a.text)}</p>${note}<div class="galbtns">${btns}</div><p class="galskip" aria-hidden="true">画面を押すと演出をとばします</p></div>`;
    document.body.append(ov);
    alertSound(a);
    const timers = [];
    const head = () => {
      if (ov.classList.contains('p2')) return;
      ov.classList.add('p2');
      chime([[740, 0], [554.4, 0.13], [740, 0.26]]); // 短い警告の音
    };
    const all = () => {
      timers.forEach(clearTimeout);
      ov.classList.add('p1');
      head();
      ov.classList.add('p3');
      ov.querySelector('[data-al]')?.focus({ preventScroll: true });
    };
    if (still) all();
    else {
      void ov.offsetWidth;
      ov.classList.add('p1'); // 暗くする・絵が下から中央へ（0.5 秒）
      timers.push(setTimeout(head, 560)); // 赤い太字
      timers.push(setTimeout(all, 1560)); // ボタン
    }
    ov.addEventListener('click', (e) => {
      const b = e.target.closest('[data-al]');
      if (b && ov.classList.contains('p3')) {
        ov.remove();
        return resolve(b.dataset.al);
      }
      if (!ov.classList.contains('p3')) all(); // 画面を押すと、演出をとばしてボタンまで
    });
  });
}

// ---- 1.5.3 状態の札：続いている出来事・待っている事故・負荷遮断や全域停電を、上の帯のすぐ下に（ゲームの状態異常のように） ----
// 小さなアイコン＋名前＋「あと2日」。事故は赤、出来事は黄、悪い状態ほど目立つ色（並べ方と色は gridmenu.js の statusChips）。多いときは横にスクロール
const CHIP_ICON = {
  I01: '<path d="M13 2L5 13h5l-2 9 9-12h-5z"/>',
  I02: '<path d="M3 15c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 3 2M3 20c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 3 2"/><path d="M12 3l-1.5 3.5h3L12 10" />',
  I03: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2"/>',
  I04: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  I05: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="9.5" cy="12" r="3"/><circle cx="14.5" cy="12" r="3"/>',
  I06: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l5-6"/><path d="M4 21h16"/>',
  I07: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  G42: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M13 8l-3 4h4l-3 4"/>',
  G18: '<path d="M12 3c-3 5-5 7.2-5 9.8a5 5 0 0 0 10 0C17 10.2 15 8 12 3z"/><path d="M4 20L20 4"/>',
  heat: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  cold: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2"/>',
  typhoon: '<path d="M12 12m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M14.5 12c0-5-4-8-9-7M9.5 12c0 5 4 8 9 7"/>',
  snowstorm: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/>',
  coalSpike: '<path d="M4 20l5-6 4 3 7-9"/><path d="M15 8h5v5"/>',
  priceWar: '<path d="M6 4l6 8 6-8M12 12v8M7 13h10M7 17h10"/>',
  black: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/><path d="M3 3l18 18"/>',
  shed: '<circle cx="6" cy="7" r="3"/><circle cx="6" cy="17" r="3"/><path d="M8.6 8.5L20 18M8.6 15.5L20 6"/>',
  restrict: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l-4-5"/><path d="M15 5h4M17 3v4"/>', // 1.10.0 使用制限
  hzwork: '<path d="M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0"/><path d="M19 4l3 3-3 3"/>', // 1.10.0 周波数をそろえる工事
  debt: '<path d="M6 4l6 8 6-8M12 12v8M7 13h10M7 17h10"/>', // 1.10.2 借入れ返済中
  townev: '<path d="M12 2v3M8 5h8"/><path d="M7 9a5 5 0 0 1 10 0v6a5 5 0 0 1-10 0z"/><path d="M7 12h10M12 20v2"/>', // 1.31.0 夏祭り・大売り出し
  mach: '<path d="M4 5h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4 4v-4H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M8 10h8M8 13h5"/>', // 1.18.0 工場の相談
};
function chipIcon(c) {
  const k = c.kind === 'inc' ? Mn.INC_PIC[c.key] : c.kind === 'ev' ? c.key : c.kind;
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${CHIP_ICON[k] || CHIP_ICON.I06}</svg>`;
}
export function chipsHtml(g) {
  return Mn.statusChips(g)
    .map((c, i) => `<button class="gchip ${c.cls}" data-chip="${i}">${chipIcon(c)}<b>${A.esc(c.name)}</b>${c.left ? `<small>${A.esc(c.left)}</small>` : ''}</button>`)
    .join('');
}
export function bindChips() {
  const el = document.querySelector('[data-chips]');
  if (!el) return;
  el.classList.toggle('on', !!el.children.length);
  el.querySelectorAll('[data-chip]').forEach((b) => (b.onclick = () => chipTap(Mn.statusChips(G())[Number(b.dataset.chip)])));
}
// 押すと：事故は「対処を選ぶ」、出来事は詳しく、停電・負荷遮断は需給
function chipTap(c) {
  if (!c) return;
  if (c.kind === 'inc') return incidentScreen(c.id);
  if (c.kind === 'restrict') return togglePanel('run'); // 1.10.0 使用制限は運転のパネル
  if (c.kind === 'hzwork') return openSel('node', c.node, true); // 1.10.0 周波数をそろえる工事：その地点の詳細
  if (c.kind === 'debt') return togglePanel('manage'); // 1.10.2 借入れの返済中は経営のパネル
  if (c.kind === 'mach') return openConsultListFromGrid(); // 1.18.0 工場の相談一覧
  if (c.kind === 'townev') return openSel('node', c.node, true); // 1.31.0 町の出来事：その町の詳細
  if (c.kind === 'acGrace') return acGraceSheet(); // 1.41.2 電圧の決まりの猶予
  if (c.kind !== 'ev') return togglePanel('supply');
  const e = Gm.evOn(G(), c.key);
  if (!e) return;
  const E = Gm.EVENTS[c.key];
  const rHint = c.key === 'drought' && G().era >= Gm.RESTRICT_ERA; // 1.10.0 渇水のとき、使用制限の案内
  sheet(
    `<h2>${A.esc(E.name)}（${A.esc(c.left)}）</h2>${pic(c.key, 'wide')}<p>${A.esc(E.text)}。${E.days}日続く。</p>${rHint ? `<p class="small"><b>${A.esc(Gm.RESTRICT_HINT)}</b>${Gm.restrictOn(G()) ? `（いま ${A.esc(Gm.RESTRICT[Gm.restrictOn(G())].short)}）` : ''}</p><button class="btn gwide" data-gorun>運転のパネル（使用制限）</button>${unitButtons(Gm.RESTRICT_UNITS)}` : ''}<p class="small">出来事は時間がたつと終わります。需給のパネルで、需要と電源の動きを見られます。</p>`,
    ({ onAll, close }) => {
      onAll('[data-gorun]', 'click', () => (close(), setPanel('run')));
      onAll('[data-unitgo]', 'click', (e2) => goUnit(e2.currentTarget.dataset.unitgo));
    },
  );
}

// 1.41.2 電圧の決まりの猶予：何が効いて、何が効かないか（測った事実だけ。直し方の推しは書かない）
function acGraceSheet() {
  const g = G();
  const left = Gm.acGraceLeft(g);
  sheet(
    `<h2>電圧の決まりの猶予（あと ${Math.ceil(left / 24)} 日）</h2>
    <p class="small">交流の網には、電圧と無効電力の決まりがあります。はじめのゲームの ${Gm.AC_GRACE_H / 24} 日は猶予で、電圧が外れたときの影響は効かない。</p>
    <p class="small"><b>いまも出るもの</b>：町と線の電圧（色）・需給のパネルの電圧外れの数（黄・赤）・発電所の送り出し電圧・変電所のタップ・調相設備の操作</p>
    <p class="small"><b>猶予が終わると効くもの</b>：0.95〜1.05 pu の外で品質の低下（料金 ×0.95）・0.90 pu 未満で需要の一部を ${Gm.AC_VCUT_HOLD_H} 時間止める・電圧崩壊で網の需要を ${Gm.AC_NET_CUT_H} 時間止める（3.3 kV の枝はその枝だけ）・1.10 pu 超で変電所の故障が 3 倍起きやすい</p>
    <p class="small">猶予の間は、影響が出るはずだった網ごとに 1 日 1 回「電圧の決まりの猶予：お知らせ」を出す（その日いちばん重いもの）。</p>
    <button class="btn gwide" data-gosupply>需給のパネル（網ごと）</button>
    ${unitButtons(['transmission-1-U07', 'power-system-U07', 'power-system-U08', 'power-system-U09'])}`,
    ({ onAll, close }) => {
      onAll('[data-gosupply]', 'click', () => (close(), setPanel('supply')));
      onAll('[data-unitgo]', 'click', (e2) => goUnit(e2.currentTarget.dataset.unitgo));
    },
  );
}

// ---- 1.5.3 小さなグラフ：上の帯の下（札の下）に高さ 40px。直近24時間の需要（線）・届いた量（緑の点線）・電源ごとの出力（積み上げ）、
// いまの時刻の印、予備力の残り。押すと需給。経営のパネルでオン・オフ（初期値はオン。開発者モード・デモではその系統の設定に）
export const miniOn = () => (DEV.on ? DEV.state.opts.mini !== false : A.S.settings.gridMini !== false);
// 1.6.2 地形（山地・平野の塗り分け・川・県境）を出すか。経営のパネルでオン・オフ（初期値はオン。開発者モード・デモ・チュートリアルはその系統の設定）
export const terrainOn = () => (DEV.on ? DEV.state.opts.terrain !== false : A.S.settings.gridTerrain !== false);
// 1.10.3 地図の使い手側の動き（工場・商店・石炭船）を出すか。経営のパネルでオン・オフ（初期値はオン）
export const mapAnimOn = () => (DEV.on ? DEV.state.opts.mapAnim !== false : A.S.settings.gridMapAnim !== false);
export async function setMapAnim(on) {
  if (DEV.on) {
    DEV.state.opts.mapAnim = on;
    return save();
  }
  A.S.settings.gridMapAnim = on;
  return A.db.putKV('settings', A.S.settings);
}
export async function setTerrain(on) {
  if (DEV.on) {
    DEV.state.opts.terrain = on;
    return save();
  }
  A.S.settings.gridTerrain = on;
  return A.db.putKV('settings', A.S.settings);
}
export async function setMini(on) {
  if (DEV.on) {
    DEV.state.opts.mini = on;
    return save();
  }
  A.S.settings.gridMini = on;
  return A.db.putKV('settings', A.S.settings);
}
export function miniHtml(g) {
  const hs = g.hist.slice(-24);
  const l = g.last;
  const W = 230, H = 40;
  if (hs.length < 2 || !l) return '<span class="gmempty">需要と電源の小さなグラフ（1時間ごとに記録がたまると出ます）</span>';
  const o = Gm.overview(g, learningNow());
  // 縦の目盛りは需要と出力に合わせる（使える発電機の合計の点線は、入るときだけ）
  const top = Math.max(1e-9, ...hs.map((h) => Math.max(h[1], hTop(h))));
  const max = (o.cap > top && o.cap < top * 1.6 ? o.cap : top) * 1.12;
  const X = (i) => W - (hs.length - 1 - i) * (W / 23);
  const Y = (v) => H - 1 - (v / max) * (H - 3);
  const P = (v) => v.toFixed(1);
  const area = (lo, hi) => `M${hs.map((h, i) => `${P(X(i))},${P(Y(hi(h)))}`).join(' L')} L${hs.map((h, i) => `${P(X(hs.length - 1 - i))},${P(Y(lo(hs[hs.length - 1 - i])))}`).join(' L')}Z`;
  const line = (f) => `M${hs.map((h, i) => `${P(X(i))},${P(Y(f(h)))}`).join(' L')}`;
  const days = hs.map((h, i) => (h[0] % 24 === 0 ? `<line x1="${P(X(i))}" x2="${P(X(i))}" y1="0" y2="${H}" class="gmday"/>` : '')).join('');
  // 1.15.4 昼と夜：記録の時刻ごとの暗さ（nightOf）の帯を後ろに（需給の見込みのグラフと同じ色）
  const half = W / 46;
  const night = hs.map((h, i) => {
    const lv = Mn.nightOf(h[0]);
    return lv > 0 ? `<rect x="${P(Math.max(0, X(i) - half))}" y="0" width="${P(Math.min(W, X(i) + half) - Math.max(0, X(i) - half))}" height="${H}" class="gmnight" opacity="${lv}"/>` : '';
  }).join('');
  const last = hs[hs.length - 1];
  // 1.7.4：予備は網ごと。届いていない網があればそれを先に（「予備 100%超」と「一部に届いていない」が同時に出て矛盾して見えないように）。網が2つ以上なら最も少ない網
  const nr = netReserve(g);
  const margin = nr ? nr.margin : l.demand > 1e-6 ? o.cap / l.demand - 1 : null;
  const rcls = nr?.miss ? 'bad' : margin == null ? '' : margin < 0 ? 'bad' : margin < g.reserve ? 'warn' : 'ok';
  const rtext = nr?.miss ? `届かない<br>${kw(nr.miss)}` : margin == null ? '予備 —' : `予備 ${nr?.many ? '最小' : ''}${margin < 0 ? '不足' : margin > 1 ? '100%超' : pct(margin)}`;
  // 1.6.1 色見本（1行）：需要・届いた量と、いま建っている電源の種類だけ（色は需給のパネルと同じ）
  const has = (f) => g.plants.some((p) => f(Gm.PLANTS[p.type]));
  const key = ['<span><i class="gk-dem"></i>需要</span>', '<span><i class="gk-sv"></i>届いた量</span>', g.plants.some((p) => Gm.isHydroType(p.type) || Gm.isGeo(p)) ? `<span><i class="gk-hy"></i>${hydroGeoName(g)}</span>` : '', g.plants.some((p) => p.type === 'pv') || Gm.roofK(g) > 0 ? '<span><i class="gk-pv"></i>太陽光</span>' : '', g.plants.some((p) => Gm.isWind(p.type)) ? '<span><i class="gk-wind"></i>風力</span>' : '', g.plants.some((p) => p.type === 'bess') ? '<span><i class="gk-bat"></i>蓄電池</span>' : '', has((D) => D.coal && D.ac) ? '<span><i class="gk-co"></i>火力</span>' : '', has((D) => !D.ac) ? '<span><i class="gk-dc"></i>直流火力</span>' : ''].join('');
  return `<span class="gmplot"><svg class="gmsvg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${night}${days}
      ${o.cap <= max ? `<line x1="0" x2="${W}" y1="${P(Y(o.cap))}" y2="${P(Y(o.cap))}" class="gmcap"/>` : ''}
      <path d="${area(() => 0, (h) => h[5])}" class="gmhy"/>
      <path d="${area((h) => h[5], (h) => h[5] + h[4])}" class="gmco"/>
      <path d="${area((h) => h[5] + h[4], (h) => h[5] + h[4] + h[3])}" class="gmdc"/>${vreBands(hs, area, line, 'gvhm', false)}
      <path d="${line((h) => h[2])}" class="gmsv"/>
      <path d="${line((h) => h[1])}" class="gmdem"/>
      <line x1="${W - 0.8}" x2="${W - 0.8}" y1="0" y2="${H}" class="gmnow"/>
      <circle cx="${W - 1.5}" cy="${P(Y(last[1]))}" r="2.2" class="gmdot"/>
    </svg><span class="gmkey">${key}</span></span><span class="gmlab"><b>${g.t % 24}時</b><small class="${rcls}">${rtext}</small></span>`;
}

// 1.7.4 網ごとの予備（g.last.nets）：miss＝届いていない量（kW）。なければ、需要のある網のうち予備のいちばん少ない網
function netReserve(g) {
  const l = g.last;
  if (!l?.nets) return null;
  const miss = l.demand - l.served;
  if (miss > 0.01 * l.demand && miss > 0.05) return { miss };
  const ns = l.nets.filter((n) => !n.none && n.load > 1e-6);
  if (!ns.length) return null;
  const m = ns.map((n) => ({ ...n, margin: n.cap / n.load - 1 })).sort((a, b) => a.margin - b.margin)[0];
  return { margin: m.margin, main: m.main, many: ns.length > 1 };
}
// 網ごとの一覧（需給のパネル・いま起きていること）
export function netsHtml(g, { inNow = false, noTitle = false, foot = null } = {}) {
  const ns = g.last?.nets || [];
  if (!ns.length) return '';
  const name = (n) => A.esc(Gm.nodeOf(g, n.main)?.name || '');
  const netWhyHtml = (n) => {
    const missIds = (n.miss || []).filter((id) => g.last?.why?.[id] && g.last.why[id].k !== 'dim');
    if (!missIds.length) return '';
    const topId = missIds[0];
    const topName = A.esc(Gm.nodeOf(g, topId)?.name || '');
    const topWhyText = Gm.whyText(g, g.last.why[topId]);
    const other = n.otherWhy != null ? n.otherWhy : missIds.slice(1).filter((id) => Gm.whyText(g, g.last.why[id]) !== topWhyText).length;
    const more = other > 0 ? (inNow ? ` ・ ほか${other}か所` : ` ・ <button class="link gnetlink" type="button" data-nowsheet>ほか${other}か所（いま起きていることで見る）</button>`) : '';
    return `<small class="gnetwhy"><button class="link gnetlink" type="button" data-focus="node:${topId}">${topName}</button>：${A.esc(topWhyText)}${more}</small>`;
  };
  const rows = [...ns]
    .sort((a, b) => (b.none ? 1 : 0) - (a.none ? 1 : 0) || (a.got < a.load - 0.05 ? -1 : 0) - (b.got < b.load - 0.05 ? -1 : 0) || b.load - a.load)
    .map((n) => {
      if (n.none) return `<div class="gnetrow"><b class="gneg">発電所につながっていない町 ${n.towns}か所</b>（${name(n)}${n.towns > 1 ? 'など' : ''}）<small>需要 ${kw(n.load)} ・ 届いていない</small>${netWhyHtml(n)}</div>`;
      const m = n.load > 1e-6 ? n.cap / n.load - 1 : null;
      const short = n.got < n.load - Math.max(0.05, 0.01 * n.load);
      const mt = m == null ? '需要なし' : m < 0 ? '<b class="gneg">予備 不足</b>' : m > 1 ? '予備 100%超' : `予備 ${pct(m)}`;
      const fcParts = [];
      const fcLabel = (g.hvdcs || []).length ? 'FC・直流' : 'FC';
      if (n.fcFlows) {
        if (n.fcFlows.inHelp > 0.5) fcParts.push(`${fcLabel} から ＋${kw(n.fcFlows.inHelp)}（応援）`);
        if (n.fcFlows.inPlan > 0.5) fcParts.push(`${fcLabel} から ＋${kw(n.fcFlows.inPlan)}（計画）`);
        if (n.fcFlows.outHelp > 0.5) fcParts.push(`${fcLabel} へ −${kw(n.fcFlows.outHelp)}（応援）`);
        if (n.fcFlows.outPlan > 0.5) fcParts.push(`${fcLabel} へ −${kw(n.fcFlows.outPlan)}（計画）`);
      }
      if (n.reserveCut > 0.5) fcParts.push(`予備力目標 −${kw(n.reserveCut)}（${fcLabel}）`);
      if (n.afc?.kw > 0.5) fcParts.push(A.esc(Gm.afcText(n.afc, n.hz))); // 1.15.0 AFC（指令所の段 3）
      if (n.xWaste > 0) fcParts.push(`<span class="${n.xWaste > Gm.FREQ.ok ? 'gneg' : ''}">最低出力の余り ${kw(n.waste)} → ＋${n.xWaste.toFixed(2)} Hz（K ${kw(n.K)}/Hz）</span>`); // 1.42.0
      const vInner = `電圧外れ ${[n.vRed > 0 ? `<b class="gneg">赤 ${n.vRed}</b>` : '', n.vWarn > 0 ? `<b class="gcaut">黄 ${n.vWarn}</b>` : ''].filter(Boolean).join('・')}`;
      const vTxt = g.acRules && !n.dc && ((n.vWarn || 0) > 0 || (n.vRed || 0) > 0)
        ? ` ・ ${inNow ? vInner : `<button class="link gnetlink" type="button" data-nowsheet>${vInner}</button>`}`
        : '';
      return `<div class="gnetrow"><b>${n.dc ? '直流' : `交流 ${n.hz} Hz`}の網</b>：${name(n)}${n.towns > 1 ? ` ほか${n.towns - 1}か所` : ''}<small>需要 ${kw(n.load)} ・ 届 ${short ? `<b class="gneg">${kw(n.got)}</b>` : kw(n.got)} ・ 使える発電機 ${kw(n.cap)} ・ ${mt}${vTxt}${fcParts.length ? `<br>${fcParts.join(' ・ ')}` : ''}</small>${short ? netWhyHtml(n) : ''}${foot?.(n) || ''}</div>`;
    })
    .join('');
  const t = g.t;
  const links = [
    ...Object.entries(g.last?.fcs || {}).map(([site, fl]) => {
      const sName = A.esc(Gm.nodeOf(g, site)?.name || site);
      const txt = fl.status !== 'ok' ? (fl.status === 'build' ? '工事中' : fl.status === 'down' ? '修理中' : fl.status === 'blackout' ? '片側が全域停電' : fl.status === 'sameHz' ? '同じ周波数' : '両側の線が必要')
        : fl.totalKw > 0.5 ? `${fl.dir === '50to60' ? '50→60 Hz' : '60→50 Hz'} ${kw(fl.totalKw)}（損失 ${kw(fl.loss)}）` : '待機中';
      return `<p class="gnetrow"><b>FC（${sName}）</b><small>${txt}</small></p>`;
    }),
    ...(g.hvdcs || []).map((h) => {
      const fl = g.last?.hvdcs?.[h.id];
      const nA = A.esc(Gm.nodeOf(g, h.a)?.name || h.a), nB = A.esc(Gm.nodeOf(g, h.b)?.name || h.b);
      const txt = h.readyAt > t ? '工事中' : h.downUntil > t ? '修理中' : !fl ? '待機中'
        : fl.status !== 'ok' ? (fl.status === 'blackout' ? '片側が全域停電' : fl.status === 'sameNet' ? '両端が同じ網' : '両側の交流の網が必要')
        : fl.totalKw > 0.5 ? `${fl.dir === 'b2a' ? `${nB}→${nA}` : `${nA}→${nB}`} ${kw(fl.totalKw)}（損失 ${kw(fl.loss)}）` : `待機中（${kw(h.kw)}）`;
      return `<p class="gnetrow"><b>直流 ${nA}〜${nB}</b><small>${txt}</small></p>`;
    }),
  ].join('');
  return `${noTitle ? '' : '<h3>網ごと（いま）</h3>'}<p class="small">直流の網と交流の網は別々に動きます（直流の発電所は直流の線にだけ、交流の発電所は交流の線にだけ送れる）。</p>${rows}${links ? `<h4>連系（FC・直流送電）</h4>${links}` : ''}`;
}
// ---- 1.7.4 いま起きていること：届いていない町と原因（1行ずつ）・電圧の低下・使用率 100% 超の線・網ごとの予備。行を押すとその場所へ地図が寄る ----
export function nowSheet() {
  const g = G(), l = g.last;
  if (!l) return A.toast('まだ1時間も進んでいません');
  const rows = Object.entries(l.why || {})
    .map(([n, w]) => ({ n, w, st: l.towns[n], miss: (l.towns[n]?.d || 0) * (1 - (l.towns[n]?.r ?? 1)) }))
    .sort((a, b) => b.miss - a.miss);
  const bad = rows.filter((r) => r.w.k !== 'dim');
  const dim = rows.filter((r) => r.w.k === 'dim');
  const over = g.lines.filter((x) => (l.lines[x.id]?.util || 0) > 1).sort((a, b) => l.lines[b.id].util - l.lines[a.id].util);
  const trips = g.lines.filter((x) => x.hzTrip); // 1.8.0
  // 1.41.2 電圧が外れている町（黄・赤。需給のパネルの数と同じ数え方：需要 0 の町は 1.10 超だけ赤）
  const vOff = !g.acRules || g.acLast?.t !== l.t ? [] : Object.entries(g.acLast.towns || {})
    .map(([n, tv]) => {
      const red = tv.collapse ? !tv.noDem || tv.why === 'high' : tv.v != null && (tv.v > 1.1 || (!tv.noDem && tv.v < 0.9));
      const warn = !red && !tv.noDem && tv.v != null && (tv.v < 0.95 || tv.v > 1.05);
      return { n, v: tv.v, red, warn, col: !!tv.collapse };
    })
    .filter((x) => x.red || x.warn)
    .sort((a, b) => b.red - a.red || Math.abs(1 - (b.v ?? 0)) - Math.abs(1 - (a.v ?? 0)));
  const vOffSet = new Set(vOff.map((x) => x.n));
  const dnStr = (id) => {
    const dv = g.acDayV?.[id];
    return dv && (dv.day != null || dv.night != null) ? `（昼 ${dv.day != null ? dv.day.toFixed(2) : '—'}・夜 ${dv.night != null ? dv.night.toFixed(2) : '—'}）` : '';
  };
  // 1.43.0 いまは範囲内でも、昼（12 時）か夜（3 時）に 0.95〜1.05 pu を外れる町
  const vDayNightOff = !g.acRules ? [] : Object.entries(g.acDayV || {})
    .filter(([n, dv]) => !vOffSet.has(n) && dv && ((dv.day != null && (dv.day < 0.95 || dv.day > 1.05)) || (dv.night != null && (dv.night < 0.95 || dv.night > 1.05))))
    .map(([n, dv]) => {
      const cur = g.acLast?.t === l.t ? g.acLast.towns?.[n]?.v : null;
      const dOff = dv.day != null && (dv.day < 0.95 || dv.day > 1.05);
      const nOff = dv.night != null && (dv.night < 0.95 || dv.night > 1.05);
      const worst = Math.max(dv.day != null ? Math.abs(1 - dv.day) : 0, dv.night != null ? Math.abs(1 - dv.night) : 0);
      return { n, cur, dv, dOff, nOff, worst };
    })
    .sort((a, b) => b.worst - a.worst);
  const row = (focus, head, sub, text) => `<button class="gwhyrow" data-focus="${focus}"><span class="spread"><b>${head}</b><small>${sub}</small></span><small>${text}</small></button>`;
  // 1.67.0 原因ごとに、最初の行の下へ「この話の問題」（同じ原因の行には繰り返さない）
  const tabs = learningNow().tables || Gm.gridTables(null);
  const askedWhy = new Set();
  const unitsOf = (w) => {
    if (askedWhy.has(w.k)) return '';
    askedWhy.add(w.k);
    return unitsToggle(`now-q-${w.k}`, Mn.whyUnits(w, tabs));
  };
  const badRow = (r) => {
    const acts = whyActionsOf(g, r.n, r.w, { includeMap: false, includeLine: true });
    const btn = row(`node:${r.n}`, name(r.n), `届いていない ${kw(r.miss)}（${pct(1 - r.st.r)}）`, A.esc(Gm.whyText(g, r.w)));
    return acts.length ? `<div class="gwhyitem">${btn}<div class="gfcact">${whyActionBtnsHtml(acts)}</div></div>${unitsOf(r.w)}` : btn + unitsOf(r.w);
  };
  const name = (id) => A.esc(Gm.nodeOf(g, id)?.name || '');
  const MAX = 30;
  sheet(
    `<h2>いま起きていること</h2>
    <p class="small">${timeLabel(g)} の1時間。行を押すと、その場所へ地図が寄ります。</p>
    ${bad.length ? `<h3>届いていない町（${bad.length}）</h3>${bad.slice(0, MAX).map(badRow).join('')}${bad.length > MAX ? `<p class="small">ほか ${bad.length - MAX}か所</p>` : ''}` : '<p>いまは、需要のある町すべてに届いています。</p>'}
    ${dim.length ? `<h3>電圧の低下（${dim.length}）</h3>${dim.slice(0, MAX).map((r) => row(`node:${r.n}`, name(r.n), '届いている', A.esc(Gm.whyText(g, r.w)))).join('')}${unitsOf({ k: 'dim' })}` : ''}
    ${vOff.length ? `<h3>電圧が外れている町（${vOff.length}）</h3><p class="small gvfix">${A.esc(AC_FIX_HINT)}</p>${vOff.slice(0, MAX).map((x) => row(`node:${x.n}`, name(x.n), x.v != null && !x.col ? `いま ${x.v.toFixed(2)} pu${dnStr(x.n)}` : `保てない${dnStr(x.n)}`, x.col || x.v == null ? '赤（電圧が保てない）' : x.red ? (x.v > 1.1 ? '赤（1.10 超）' : x.v < 0.9 ? '赤（0.90 未満）' : '赤（電圧が保てない）') : '黄（0.95〜1.05 の外）')).join('')}${vOff.length > MAX ? `<p class="small">ほか ${vOff.length - MAX}か所</p>` : ''}${unitsOf({ k: 'volt' })}` : ''}
    ${vDayNightOff.length ? `<h3>昼か夜に外れる町（${vDayNightOff.length}）</h3>${vDayNightOff.slice(0, MAX).map((x) => row(`node:${x.n}`, name(x.n), `${x.cur != null ? `いま ${x.cur.toFixed(2)} pu` : 'いま 範囲内'}${dnStr(x.n)}`, `${[x.dOff ? '昼に外れる' : '', x.nOff ? '夜に外れる' : ''].filter(Boolean).join('・')}（0.95〜1.05 pu の外）`)).join('')}${vDayNightOff.length > MAX ? `<p class="small">ほか ${vDayNightOff.length - MAX}か所</p>` : ''}` : ''}
    ${trips.length ? `<h3>周波数違いで切れている線（${trips.length}）</h3>${trips.slice(0, MAX).map((x) => row(`line:${x.id}`, A.esc(Gm.lineName(g, x)), '切れている', `${x.hzPair ? `${A.esc(x.hzPair[0])} ${x.hzPair[1]} Hz と ${A.esc(x.hzPair[2])} ${x.hzPair[3]} Hz。` : ''}つないだ瞬間に脱調して、保護装置で切れた`)).join('')}${unitsOf({ k: 'lineHz' })}` : ''}
    ${over.length ? `<h3>使用率が 100% を超えている線（${over.length}）</h3>${over.slice(0, MAX).map((x) => row(`line:${x.id}`, A.esc(Gm.lineName(g, x)), `使用率 ${pct(l.lines[x.id].util)}`, '120% を2時間超えると保護装置で切れる。回線を増やすか、別の道を作る')).join('')}${unitsOf({ k: 'lineOver' })}` : ''}
    ${(l.nets || []).filter((n) => n.afc?.kw > 0.5).map((n) => `<h3>AFC（給電指令所）</h3><p class="small">AFC で周波数を ${(n.hz || 50).toFixed(1)} Hz に${Math.abs(n.afc.x || 0) < 0.005 ? '戻している' : 'できるだけ戻している（余裕が足りず、一部だけ）'}（${A.esc(Gm.nodeOf(g, n.main)?.name || '')}の網・${kw(n.afc.kw)}）。${A.esc(Gm.AFC_WHY)}</p>`).join('')}
    ${netsHtml(g, { inNow: true })}`,
    ({ onAll, close }) => {
      onAll('[data-focus]', 'click', (e) => {
        const [kind, id] = e.currentTarget.dataset.focus.split(':');
        close();
        focusOn(kind, id);
      });
      onAll('[data-fixsub]', 'click', (e) => {
        const tid = e.currentTarget.dataset.fixsub;
        close();
        enterBuild('sub', 'tr', tid, true);
      });
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-fixconv]', 'click', (e) => {
        const tid = e.currentTarget.dataset.fixconv;
        close();
        openConvBuild(tid);
      });
      // 1.67.3 つながっていない町：地図を寄せて、地点のメニューの「線を引く」を開く
      onAll('[data-fixline]', 'click', (e) => {
        const tid = e.currentTarget.dataset.fixline;
        close();
        focusOn('node', tid, false);
        document.querySelector('.gmenu [data-mi="line"]')?.click();
      });
    },
  );
}
// その地点・線へ地図を寄せ、詳しいカード（detail=false なら地点メニュー）を開く（今より引いて見ているときは、まわりが分かるくらいまで拡大）
export function focusOn(kind, id, detail = true) {
  const g = G();
  const l = kind === 'line' ? g.lines.find((x) => x.id === id) : kind === 'hvdc' ? (g.hvdcs || []).find((x) => x.id === id) : null;
  const pts = kind === 'node' ? [Gm.nodeOf(g, id)] : l ? [Gm.nodeOf(g, l.a), Gm.nodeOf(g, l.b)] : [];
  if (!pts.length || pts.some((n) => !n)) return;
  if (U.B) U.B = null;
  if (U.panel) setPanel(null);
  fitView(g, bboxOf(pts), 0.3, Math.min(VIEW.w, Gm.isJapan(g) ? 24 : 200));
  afterMove();
  openSel(kind, id, detail);
}

// ---- 1.5.3 / 1.10.1 収益が増えたとき：上の帯の数字は毎回演出なしで更新し、演出（数え上げ・+◯円・町の ¥）は画面全体で 7 秒に 1 回まで ----
// 収益（円）と学習のコインは別物なので、色と印を分ける（収益は緑の「¥」、コインは金色の丸）。¥ は1回の演出で1つだけ（前回と違う町）
let yenSound = 0;
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function revenueFx(g) {
  if (U.yenFx.sys !== g) return (U.yenFx = Mn.yenFxState(g)); // 系統が切り替わった
  if (document.hidden || !onGrid()) return;
  const visTowns = Gm.nodesOf(g)
    .filter((n) => {
      const st = g.last?.towns[n.id];
      if (!n.town || !st || !(st.d > 0) || !(st.r > 0) || !g.loads.some((x) => x.town === n.id)) return false;
      const p = at(n);
      return p.x >= 0 && p.y >= 0 && p.x <= VIEW.W && p.y <= VIEW.H;
    })
    .map((n) => n.id);
  const plan = Mn.planRevenueFx(U.yenFx, g, Date.now(), visTowns);
  if (!plan) return;
  const b = document.querySelector('.ghud [data-yen]');
  const cell = document.querySelector('.ghud [data-yencell]');
  if (!b || !cell) return;
  // 数え上げ（前の演出のときの値から）
  if (!still()) {
    const t0 = performance.now(), d = 700;
    const stepFx = (now) => {
      const k = Math.min(1, (now - t0) / d);
      if (!b.isConnected || U.yenFx.fxYen !== plan.to) return;
      b.textContent = yenShort(plan.from + plan.delta * (1 - (1 - k) ** 3));
      if (k < 1) requestAnimationFrame(stepFx);
    };
    b.textContent = yenShort(plan.from);
    requestAnimationFrame(stepFx);
  }
  // 緑の「+◯円」（前の演出からの増えた分をまとめて）
  const r = cell.getBoundingClientRect();
  const f = document.createElement('span');
  f.className = `gyenfx${A.fx() ? ' fx' : ''}`;
  f.textContent = `+${yenShort(plan.delta)}`;
  f.style.left = `${Math.round(r.left + r.width / 2)}px`;
  f.style.top = `${Math.round(r.bottom - 4)}px`;
  document.body.append(f);
  setTimeout(() => f.remove(), 1500);
  if (!still() && plan.town) flyYen(g, plan.town, r);
}
function flyYen(g, townId, to) {
  const svg = document.querySelector('[data-top]');
  const m = svg?.getScreenCTM();
  if (!m || document.querySelector('.galert')) return;
  const n = Gm.nodeOf(g, townId);
  if (!n) return;
  const p = at(n);
  if (p.x < 0 || p.y < 0 || p.x > VIEW.W || p.y > VIEW.H) return; // 画面の外の町からは飛ばさない
  const x = m.a * p.x + m.c * p.y + m.e, y = m.b * p.x + m.d * p.y + m.f - 14;
  const el = document.createElement('span');
  el.className = `gyencoin${A.fx() ? ' fx' : ''}`;
  el.textContent = '¥';
  el.style.left = `${Math.round(x)}px`;
  el.style.top = `${Math.round(y)}px`;
  document.body.append(el);
  const dx = to.left + 8 - x, dy = to.top + to.height / 2 - y;
  const a = el.animate(
    [
      { transform: 'translate(-50%, -50%) scale(.3)', opacity: 0 },
      { transform: 'translate(-50%, calc(-50% - 12px)) scale(1.1)', opacity: 1, offset: 0.22 },
      { transform: 'translate(-50%, calc(-50% - 12px)) scale(1)', opacity: 1, offset: 0.38 },
      { transform: `translate(calc(-50% + ${dx.toFixed(0)}px), calc(-50% + ${dy.toFixed(0)}px)) scale(.55)`, opacity: 0.9, offset: 0.95 },
      { transform: `translate(calc(-50% + ${dx.toFixed(0)}px), calc(-50% + ${dy.toFixed(0)}px)) scale(.4)`, opacity: 0 },
    ],
    { duration: 1300, easing: 'ease-in-out', fill: 'both' },
  );
  a.onfinish = () => {
    el.remove();
    if (Date.now() - yenSound > 10000) {
      yenSound = Date.now();
      chime([[1568, 0]]);
    }
  };
}

// ---- 1.5.2 したことの表示：上の帯のすぐ下（中央）に短い帯を2〜3秒。続けて起きたら順に出す ----
// テーマがシンプルでも出す（何をしたかの情報なので）。演出ありでは光と短い音を足す
const ACTQ = [];
let actBusy = false;
let bandTimer = 0;
export function act(kind, x, action = null) {
  const text = Mn.actText(G(), kind, x);
  if (text) band(text, action, actCue(kind));
}
// snd：そのことに合う音（1.75.0）。なければ短い 2 音
export function band(text, action = null, snd = null) {
  ACTQ.push({ text, action, snd });
  if (ACTQ.length > 6) ACTQ.splice(0, ACTQ.length - 6);
  if (!actBusy) nextBand();
}
function bandTop() {
  const els = ['.gscreen .gbar', '.gscreen .gdevband', '.gscreen .grebuild', '.gscreen .gstat', '.gscreen .gmini', 'header.top', '.gdevband'].map((q) => document.querySelector(q)).filter(Boolean);
  return els.length ? Math.max(...els.map((e) => e.getBoundingClientRect().bottom)) + 6 : 8;
}
function nextBand() {
  const item = ACTQ.shift();
  if (!item) return (actBusy = false);
  const { text, action } = item;
  actBusy = true;
  clearTimeout(bandTimer);
  let el = document.querySelector('.gact');
  if (!el) {
    el = document.createElement('div');
    el.className = 'gact';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.append(el);
  }
  el.style.top = `${Math.round(bandTop())}px`;
  el.classList.toggle('hasact', !!action);
  if (action) {
    el.innerHTML = `<span class="gacttx">${A.esc(text)}</span><button type="button" class="btn small" data-bandact>${A.esc(action.label)}</button>`;
    el.querySelector('[data-bandact]').onclick = () => {
      clearTimeout(bandTimer);
      el.classList.remove('show');
      setTimeout(nextBand, 240);
      action.onClick?.();
    };
  } else {
    el.textContent = text;
  }
  el.classList.toggle('fx', !!A.fx());
  void el.offsetWidth; // 出すたびに動きをやり直す
  el.classList.add('show');
  if (item.snd) cue(item.snd, {}, { gap: 400 });
  else chime([[784, 0], [1046.5, 0.07]]);
  const baseMs = Math.min(3200, 2000 + text.length * 25);
  const ms = action ? Math.max(6000, baseMs) : baseMs;
  bandTimer = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(nextBand, 240);
  }, ms);
}
// コイン・円を使ったら、上の帯のコイン・収益の横に「−12,000」「−36万円」を浮かせて消す
export function coinFloat(coins, yenSpent = 0) {
  const c = document.querySelector('.ghud .hcoin');
  if (c && coins > 0 && balance() !== Infinity) {
    const r = (c.parentElement || c).getBoundingClientRect(); // 残高の数字の右に出す
    const el = document.createElement('span');
    el.className = 'gcoinfx';
    el.textContent = `−${A.num(Math.round(coins))}`;
    el.style.left = `${Math.round(r.right + 2)}px`;
    el.style.top = `${Math.round(r.top - 2)}px`;
    document.body.append(el);
    setTimeout(() => el.remove(), 1500);
  }
  const yc = document.querySelector('.ghud [data-yencell]');
  if (yc && yenSpent > 0) {
    const r = yc.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = 'gcoinfx';
    el.textContent = `−${yenShort(yenSpent)}`;
    el.style.left = `${Math.round(r.left + r.width / 2)}px`;
    el.style.top = `${Math.round(r.bottom)}px`;
    document.body.append(el);
    setTimeout(() => el.remove(), 1500);
  }
}
// 地図の上の印（工事の印がぽんと出る・完成した施設が弾む・開通した線が一度光る・1.10.3 豪華演出）。id → { kind, until }
export const marks = new Map();
const MARK_MS = { work: 1400, done: 1600, glow: 1800, doneplant: 2200, doneline: 2200, donesub: 1900, firstline: 2500, firsttown: 2700 };
export function mark(id, kind) {
  marks.set(id, { kind, until: Date.now() + MARK_MS[kind] });
}
export const markOf = (id) => {
  const m = marks.get(id);
  return m && m.until > Date.now() ? m.kind : null;
};
// 開いている間に完成したものを、帯と地図の印で知らせる（閉じている間の分は、開いたときのまとめに出る）
export function announceDone(g, before) {
  const done = Mn.finished(g, before);
  const rich = !tutOn() && !demoOn() && !still();
  for (const f of done) {
    band(Mn.doneText(g, f));
    if (f.kind === 'withdraw' || f.kind === 'askExpired') continue; // 1.6.4 保留の取り下げ・1.18.0 相談期限切れ：帯だけ
    if (f.kind === 'line' || f.kind === 'hvdc' || f.kind === 'circ') mark(f.x.id, rich ? 'doneline' : 'glow');
    else if (f.kind === 'opt') mark(f.x.line.id, rich ? 'doneline' : 'glow');
    else if (f.kind === 'hvdcOpt') mark(f.x.hvdc.id, rich ? 'doneline' : 'glow');
    else if (f.kind === 'plant' || f.kind === 'dualHz') mark(f.x.site, rich ? 'doneplant' : 'done');
    else if (f.kind === 'fc') mark(f.x.site, rich ? 'donesub' : 'done');
    else if (f.kind === 'sub' || f.kind === 'conv') mark(f.x.town, rich ? 'donesub' : 'done');
    else if (f.kind === 'ctrl') mark(f.x.site, rich ? 'donesub' : 'done'); // 1.15.0
    else if (f.kind === 'link') mark(f.x.a, 'done');
    else if (f.kind === 'ctrlStage') g.ctrl && mark(g.ctrl.site, 'done');
    else mark(f.x.node, 'done');
  }
  if (done.some((f) => f.kind === 'plant' && Gm.PLANTS[f.x.type]?.ac && f.x.hz)) cue('spinUp', { f0: done.find((f) => f.kind === 'plant' && f.x.hz).x.hz }, { delay: 0.3 });
  else if (done.some((f) => ['line', 'circ', 'hvdc', 'link', 'fc', 'sub'].includes(f.kind))) cue('close', {}, { delay: 0.3 });
  if (done.length && onGrid() && !U.townView) drawMap();
  return done.length;
}

// ---- 1.10.3 演出（初めて電気が届いた・1年のまとめ・事故と復旧の波及） ----
export function drainFreshLit(g) {
  if (!g?.freshLit?.length) return;
  const items = g.freshLit.splice(0);
  if (demoOn()) return; // デモでは出さない（チュートリアルでは出してよい）
  let changed = false;
  for (const it of items) {
    const townId = typeof it === 'string' ? it : it?.town;
    const n = townId && Gm.nodeOf(g, townId);
    if (!n) continue;
    changed = true;
    const path = typeof it === 'object' && it?.path?.length ? it.path : Gm.litPathLines(g, townId, g.t);
    for (const lid of path) mark(lid, 'firstline');
    mark(townId, 'firsttown');
    const yr = Gm.isJapan(g) && n.year && !n.campus && confOf(n.conf) === 'ok' ? `（史実 ${n.year}年）` : '';
    band(`${n.name}に初めて電気が届いた${yr}`);
  }
  if (changed) {
    cue('lights', { delays: items.length > 1 ? undefined : [0, 0.14, 0.28, 0.42] });
    if (onGrid() && !U.townView) drawMap();
    if (!DEV.on) recordNow();
    save();
  }
}

// 事故と復旧の波及演出（全域停電・負荷遮断の発生と復旧を距離順に波及させる）
const WAVE = { g: null, black: false, shed: false, marks: new Map(), until: 0 };
const isBlackNow = (g) => !!g && Object.values(g.black || {}).some((u) => u > g.t);
const isShedNow = (g) => !!g?.last?.shed;
export function syncWaveBaseline(g) {
  WAVE.g = g;
  WAVE.black = isBlackNow(g);
  WAVE.shed = isShedNow(g);
}
export function triggerWave(g, kind) {
  if (!g || tutOn() || demoOn()) return;
  let origins = [];
  if (kind === 'dark') {
    for (const i of g.incidents || []) {
      if (i.town) origins.push(i.town);
      const p = i.plant && g.plants.find((x) => x.id === i.plant);
      if (p) origins.push(p.site);
      const l = i.line && g.lines.find((x) => x.id === i.line);
      if (l) origins.push(l.a, l.b);
      const s = i.sub && g.subs.find((x) => x.id === i.sub);
      if (s) origins.push(s.town);
      const h = i.hvdc && (g.hvdcs || []).find((x) => x.id === i.hvdc);
      if (h) origins.push(h.a, h.b);
    }
  }
  if (!origins.length) origins = (g.plants || []).filter((p) => p.readyAt <= g.t).map((p) => p.site);
  if (!origins.length) origins = [Gm.startId(g)];
  const order = Gm.townWaveOrder(g, origins, g.t);
  WAVE.marks = new Map();
  const stepMs = still() ? 0 : 120;
  for (const o of order) WAVE.marks.set(o.id, { kind, delay: Math.min(1200, o.hop * stepMs) });
  WAVE.until = Date.now() + 2600;
  waveSound(g, kind, [...new Set(order.map((o) => Math.min(1.2, (o.hop * stepMs) / 1000)))]);
  if (U.townView) {
    const svg = document.querySelector('[data-townsvg]');
    if (svg) {
      svg.classList.remove('twave-dark', 'twave-lit');
      void svg.offsetWidth;
      svg.classList.add(kind === 'dark' ? 'twave-dark' : 'twave-lit');
      setTimeout(() => svg.classList.remove('twave-dark', 'twave-lit'), 1800);
    }
  } else if (onGrid()) {
    drawMap();
  }
}
// 消えるとき：遮断器が切れる音。全域停電なら、うなりが落ちて止まる。つくとき：灯りが広がる順に
function waveSound(g, kind, delays) {
  if (kind === 'lit') return cue('lights', { delays: delays.length > 1 ? delays : undefined });
  cue('breaker');
  if (isBlackNow(g)) cue('spinDown', { f0: Gm.freqNow(g) || 50 }, { delay: 0.25 });
}
export function checkWave(g) {
  if (WAVE.g !== g) return syncWaveBaseline(g);
  const b = isBlackNow(g), sh = isShedNow(g);
  const prevBad = WAVE.black || WAVE.shed;
  const nowBad = b || sh;
  WAVE.black = b;
  WAVE.shed = sh;
  if (!prevBad && nowBad) triggerWave(g, 'dark');
  else if (prevBad && !nowBad) triggerWave(g, 'lit');
}
export const waveOf = (id) => (WAVE.until > Date.now() ? WAVE.marks.get(id) || null : null);

// 1年のまとめ（年の変わり目のあと、次に系統を開いたときに1回。時代の絵背景・カウントアップ・前年比矢印・次の1年のねらい）
export function showYearSummary(g) {
  if (!g?.yearSummary || tutOn() || demoOn() || DEV.running) return;
  if (!onGrid() || document.querySelector('.modal, .goverlay, .galert, .gtut, .gmcard')) return;
  const ys = g.yearSummary;
  const src = picSrc(PIC[`era${Math.min(g.era, Gm.PIC_ERA_MAX)}`]);
  const arr = (d, invert = false) => {
    if (d == null) return '';
    if (Math.abs(d) < 1e-6) return '<span class="gyarr same">→</span>';
    const up = d > 0;
    const good = invert ? !up : up;
    return `<span class="gyarr ${good ? 'up' : 'dn'}">${up ? '↑' : '↓'}</span>`;
  };
  const diff = (cur, prev) => (prev == null ? null : cur - prev);
  const accGain = (ys.accepted || 0) - (ys.prevAccepted || 0);
  const items = [
    { label: '最大の需要', val: ys.maxDemand || 0, fmt: (v) => kw(v), arrow: arr(diff(ys.maxDemand, ys.prevMaxDemand)) },
    { label: '受けた需要の増え方', val: accGain, fmt: (v) => `${v >= 0 ? '+' : '−'}${kw(Math.abs(v))}`, arrow: '' },
    { label: '届いた割合', val: (ys.servedPct ?? 1) * 100, fmt: (v) => `${v.toFixed(1)}%`, sub: ys.blackH || ys.shedH ? `全域停電 ${ys.blackH}h・負荷遮断 ${ys.shedH}h` : '停電なし', arrow: arr(diff(ys.servedPct, ys.prevServedPct)) },
    { label: '1年の利益', val: ys.profit || 0, fmt: (v) => `${v >= 0 ? '+' : '−'}${yen(Math.abs(v))}`, arrow: arr(diff(ys.profit, ys.prevProfit)) },
    { label: '建てた設備', val: ys.built || 0, fmt: (v) => `${Math.round(v)} 件`, arrow: '' },
    { label: '事故の対処', val: ys.incOk || 0, fmt: (v) => (ys.incTotal ? `${Math.round(v)}／${ys.incTotal} 件正解` : '事故なし'), arrow: '' },
    { label: '初めて電気が届いた町', val: ys.litTowns || 0, fmt: (v) => `${Math.round(v)} か所`, arrow: '' },
    ...(ys.genMix
      ? [
          {
            label: '電源の組み合わせ',
            val: ys.genMix.thermalPct,
            fmt: () => {
              const gm = ys.genMix;
              const parts = [];
              const th = [];
              if (gm.coal > 0) th.push(`石炭 ${gm.coalPct}%`);
              if (gm.oil > 0) th.push(`重油 ${gm.oilPct}%`);
              if (gm.lng > 0) th.push(`LNG ${gm.lngPct}%`);
              if (gm.wood > 0) th.push(`バイオマス ${gm.woodPct}%`); // 1.85.0
              if (gm.thermalPct > 0 || th.length) parts.push(`火力 ${gm.thermalPct}%${th.length > 1 || gm.lng > 0 || gm.wood > 0 ? `（${th.join('・')}）` : ''}`);
              if (gm.nuclear > 0) parts.push(`原子力 ${gm.nuclearPct}%`);
              if (gm.hydro > 0 || !parts.length) parts.push(`水力 ${gm.hydroPct}%${gm.pumped > 0 ? `（うち揚水 ${gm.pumpedPct}%）` : ''}`);
              if (gm.geo > 0) parts.push(`地熱 ${gm.geoPct}%`);
              if (gm.wind > 0) parts.push(`風力 ${gm.windPct}%`);
              if (gm.pv > 0) parts.push(`太陽光 ${gm.pvPct}%`);
              if (gm.roof > 0) parts.push(`屋根の太陽光 ${gm.roofPct}%`);
              return parts.join('・');
            },
            arrow: '',
          },
        ]
      : []),
    ...(ys.fcHelpCount > 0 || ys.hvdcHelpCount > 0 || (g.fcs || []).length > 0 || (g.hvdcs || []).length > 0
      ? [{
          label: (g.fcs || []).length && (g.hvdcs || []).length ? 'FC・直流の応援' : (g.hvdcs || []).length ? '直流の応援' : 'FC の応援',
          val: (ys.fcHelpCount || 0) + (ys.hvdcHelpCount || 0),
          fmt: (v) => `${Math.round(v)} 回`,
          sub: (ys.fcHelpKwh || 0) + (ys.hvdcHelpKwh || 0) > 0.5 ? kwh((ys.fcHelpKwh || 0) + (ys.hvdcHelpKwh || 0)) : '応援なし',
          arrow: '',
        }]
      : []),
    ...(ys.surplusKwh > 0 ? [{ label: '余った電気の売り上げ', val: ys.surplusYen, fmt: (v) => yen(v), sub: `水素 ${Math.round(ys.surplusH2).toLocaleString('ja-JP')} Nm³（アンモニア 約 ${Gm.h2ToNh3(ys.surplusH2).toFixed(1)} t 分）`, arrow: '' }] : []),
    ...(ys.machReplaced > 0
      ? [{
          label: '電動機の入れ替え',
          val: ys.machReplaced,
          fmt: (v) => `${Math.round(v)} 件`,
          sub: Object.entries(ys.machByModel || {}).map(([k, n]) => `${k} ×${n}`).join('・'),
          arrow: '',
        }]
      : []),
  ];
  const ov = document.createElement('div');
  ov.className = `goverlay gyrsum${src ? ' hasimg' : ''}${A.fx() ? ' fx' : ''}`;
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="gyrbox" style="${src ? `--eraimg:url('${src}')` : ''}">
    <p class="gyrkick">1年のまとめ</p>
    <h2>${ys.yearNo}年目のふり返り</h2>
    <div class="gyrgrid">${items
      .map((it, i) => `<div class="gyrcell"><small>${it.label}</small><b data-yv="${i}">${it.fmt(0)}</b>${it.arrow}${it.sub ? `<span class="gyrsub">${A.esc(it.sub)}</span>` : ''}</div>`)
      .join('')}</div>
    <p class="gyraim"><b>次の1年のねらい：</b>${A.esc(ys.goal || '')}</p>
    <p class="small gyrsnote" data-yskip>画面を押すと演出をとばします</p>
    ${!DEV.on && g.years?.length ? '<button class="btn gwide" data-yresult>リザルトを見る</button>' : ''}
    <button class="btn primary gwide" data-yclose>閉じる</button>
  </div>`;
  document.body.append(ov);
  chime([[523.3, 0], [659.3, 0.1], [784, 0.2], [1046.5, 0.34]]);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    items.forEach((it, i) => {
      const b = ov.querySelector(`[data-yv="${i}"]`);
      if (b) b.textContent = it.fmt(it.val);
    });
    const sk = ov.querySelector('[data-yskip]');
    if (sk) sk.hidden = true;
  };
  if (still() || !A.fx()) finish();
  else {
    const t0 = performance.now(), dur = 1100;
    const step = (now) => {
      if (done || !ov.isConnected) return;
      const k = Math.min(1, (now - t0) / dur);
      const e = 1 - (1 - k) ** 3;
      items.forEach((it, i) => {
        const b = ov.querySelector(`[data-yv="${i}"]`);
        if (b) b.textContent = it.fmt(it.val * e);
      });
      if (k < 1) requestAnimationFrame(step);
      else finish();
    };
    requestAnimationFrame(step);
  }
  const close = (openRes = false) => {
    done = true;
    ov.remove();
    delete g.yearSummary;
    save();
    if (openRes) return openResultView(ys.yearNo - 1);
    drainAlerts();
    drainMissions();
  };
  ov.addEventListener('click', (e) => {
    if (e.target.closest('[data-yresult]')) return close(true);
    if (e.target.closest('[data-yclose]')) return close(false);
    if (!done) finish();
  });
}
