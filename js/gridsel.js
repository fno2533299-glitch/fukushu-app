// 動く系統の画面（1.14.5 で gridui.js から分けた）：地点のメニュー（SAO）・建設のパネル・建設モード・モーダルのシート
// 共有の状態（2つ以上のファイルが書き換える変数）は gridstate.js の U

import * as Gm from './grid.js';
import * as L from './logic.js';
import * as Mn from './gridmenu.js';
import * as J from './gridjapan.js';
import { U } from './gridstate.js';
import {
  A, balance, bindDock, coinText, detailOpen, DEV, dockHtml, drawPanel, G, headPic, kw, learningNow, linePic, live, onGrid, pct, pic, picSrc,
  picViewer, save, screen, seen, setPanel, sheetMode, spend, syncSheet, tutOn, yenShort,
} from './gridui.js';
import { act, band, coinFloat, drainAlerts, leaveGrid, mark } from './gridfx.js';
import { afterMove, at, bboxOf, drawMap, fitView, hazIcon, linePath, openTownView, optIcon, VIEW } from './gridmap.js';
import { bindOutlook, capDialog, hvdcPanel, hzDialog, linePanel, nodePanel, removeDialog } from './griddetail.js';
import { incidentScreen, openPlantFromGrid, T, tutEv } from './gridquiz.js';
import * as Cu from './gridctrlui.js';
import { turbIconSvg } from './gridturbart.js';
import { rxIconSvg } from './gridnuke.js';
import { howto, info } from './help.js';
import { bessBuildHtml } from './gridbessui.js';
import { syncInertia } from './gridinertiaui.js';
import { geoBuildHtml } from './gridgeoui.js'; // 1.72.0
import { vreBuildHtml } from './gridvreui.js';
import { owBuildHtml } from './gridowui.js'; // 1.82.0
import { bioBuildHtml } from './gridbioui.js'; // 1.85.0
import { ugBuildHtml } from './gridugui.js';
import { cbPreviewHtml, cbSwapBody } from './gridcbui.js';
import { busLineNote, busSwapBody } from './gridbusui.js';
import { rewireBody, wireBuildHtml, wireChoices } from './gridwireui.js';
import { chime } from './gridsnd.js';

let buildPerfOpen = false; // 建設カードの「性能を見る」の開閉
// ---- 1.5.2 地点のメニュー（SAO 風）：地点の横に丸いボタンを縦に並べ、「建設」「線を引く」「撤去」はさらに横へ枝分かれ ----
// 位置の計算は gridmenu.js（画面からはみ出さない）。地図は動かないので、地点の位置は地図の座標から1回で求まる
const SVGI = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const MI_ICON = {
  build: '<path d="M4 20h16M6 20V9l6-4 6 4v11M10 20v-5h4v5"/>',
  line: '<circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="5.5" r="2.5"/><path d="M7.5 16.5l9-9" stroke-dasharray="2.6 2.4"/>',
  town: '<path d="M3 20h18M5 20V11l4-3 4 3v9M13 20V7h6v13M7.5 14h2M7.5 17h2M15.5 11h2M15.5 15h2"/>',
  detail: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v6M12 7.2v.6"/>',
  rm: '<path d="M5 7h14M9.5 7V5h5v2M7 7l1 13h8l1-13M10.5 10.5v6M13.5 10.5v6"/>',
  inc: '<path d="M12 3.5l9 16H3z"/><path d="M12 10v4.5M12 17v.6"/>',
  ctrl: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M12 9V4M9 4h6M8 13h3M13 13h3M8 16h8"/>', // 1.15.0 給電指令所
  plant: '<path d="M3 20h18M5 20V10h6v10M11 20v-6h7v6M15 14V4h2.5v10"/><path d="M16 3c0-1.4 1.6-1.4 1.6-2.4"/>', // 1.35.0 発電所を見る
  circ: '<path d="M3 8h12M3 13h12M3 18h7"/><path d="M18 13v8M14 17h8"/>',
  opt: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M12 9v6M9 12h6"/>',
};
const TYPE_ICON = {
  coal: '<path d="M4 20V11l5 3v-3l5 3V7h3v13z"/><path d="M15 5c0-2 2-2 2-3.5"/>',
  hydro: '<path d="M3 17c2 0 2-1.5 4.5-1.5S10 17 12 17s2-1.5 4.5-1.5S19 17 21 17M3 21c2 0 2-1.5 4.5-1.5S10 21 12 21s2-1.5 4.5-1.5S19 21 21 21"/><path d="M12 3c-2.5 4-4 5.8-4 7.8a4 4 0 0 0 8 0C16 8.8 14.5 7 12 3z"/>',
  geo: '<path d="M3 20h18M4 20v-6h7v6M13 20l1.5-8h4l1.5 8"/><path d="M15 9c-1.6-2 1.6-2.6 0-5M18.6 9c-1.6-2 1.6-2.6 0-5M7.5 14v-4"/>', // 1.72.0
  owind: '<path d="M12 17V9M12 9V2.5M12 9l5.6 3.2M12 9l-5.6 3.2"/><path d="M3 19c1.5-1.4 3-1.4 4.5 0s3 1.4 4.5 0 3-1.4 4.5 0 3 1.4 4.5 0"/>', // 1.82.0
  bio: '<path d="M11 20V11h5V4h2.5v7H21v9z"/><circle cx="4.3" cy="18" r="2.1"/><circle cx="8.4" cy="18" r="2.1"/><circle cx="6.3" cy="14.4" r="2.1"/>', // 1.85.0
  sub: '<rect x="3" y="7" width="18" height="11" rx="2"/><circle cx="9.5" cy="12.5" r="3"/><circle cx="14.5" cy="12.5" r="3"/>',
  conv: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M6 11c1.2-2.2 2.4-2.2 3.6 0s2.4 2.2 3.6 0M6 15h12"/>',
  fc: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h10M14 7.5L17 10l-3 2.5M17 14H7M10 11.5L7 14l3 2.5"/>',
  line: '<path d="M8 21l3-17h2l3 17M9.6 10h4.8M8.8 15h6.4M4 6.5c4 1.8 12 1.8 16 0"/>',
  cap: '<path d="M3 12h7M14 12h7M10 5v14M14 5v14"/>',
  micro: '<path d="M12 21V11M8 21h8M7 9a5 5 0 0 1 10 0M4.5 6.5a8.5 8.5 0 0 1 15 0"/><circle cx="12" cy="10" r="1.5"/>', // 1.15.0 マイクロ波
  lab: '<rect x="5" y="10" width="14" height="10" rx="1"/><path d="M12 10V3M9 6l3-3 3 3M9 14h2M13 14h2"/>',
};
const typeIcon = (c) => (c.b.startsWith('rm:') ? MI_ICON.rm : c.kind === 'line' ? TYPE_ICON.line : c.kind === 'link' ? TYPE_ICON.micro : c.kind === 'ctrl' ? TYPE_ICON.sub : c.kind === 'lab' ? TYPE_ICON.lab : c.kind === 'hvdc' ? TYPE_ICON.fc : c.kind === 'sub' ? TYPE_ICON.sub : c.kind === 'conv' ? TYPE_ICON.conv : c.kind === 'fc' ? TYPE_ICON.fc : c.kind === 'cap' ? TYPE_ICON.cap : c.key === 'geo' ? TYPE_ICON.geo : c.key === 'owind' ? TYPE_ICON.owind : c.key === 'bio' ? TYPE_ICON.bio : Gm.PLANTS[c.key].coal ? TYPE_ICON.coal : TYPE_ICON.hydro);
// 地図の座標 → メニューの層（.gmid）の中の座標。地図は動かないので getScreenCTM を1回見るだけ
function toBox(x, y) {
  const svg = document.querySelector('[data-top]');
  const mid = document.querySelector('[data-mid]');
  const m = svg?.getScreenCTM();
  if (!m || !mid) return { x, y };
  const r = mid.getBoundingClientRect();
  return { x: m.a * x + m.c * y + m.e - r.left, y: m.b * x + m.d * y + m.f - r.top };
}
const nodeBox = (n) => {
  const p = at(n);
  return toBox(p.x, p.y);
};
// メニューの起点：地点の中心、線なら線の中ほど（線の名前のあたり）
function selAnchor() {
  const g = G();
  if (U.sel.kind === 'node') return nodeBox(Gm.nodeOf(g, U.sel.id));
  if (U.sel.kind === 'hvdc') {
    const h = (g.hvdcs || []).find((x) => x.id === U.sel.id);
    const P = linePath(at(Gm.nodeOf(g, h.a)), at(Gm.nodeOf(g, h.b)), 'direct', true);
    return toBox(P.lx, P.ly);
  }
  const l = g.lines.find((x) => x.id === U.sel.id);
  const P = linePath(at(Gm.nodeOf(g, l.a)), at(Gm.nodeOf(g, l.b)), l.route, Gm.LINES[l.kind].dc);
  return toBox(P.lx, P.ly);
}
export function openSel(kind, id, detail = false) {
  if (U.B) return;
  if (U.panel) {
    U.panel = null;
    const dock = document.querySelector('[data-dock]');
    if (dock) (dock.innerHTML = dockHtml(G())), bindDock();
  }
  U.sel = { kind, id, branch: null, detail, anim: 'menu' };
  drawMap();
  drawMenu();
  syncSheet();
  chime([[987.8, 0]]);
  tutEv(`menu:${id}`);
}
export function closeSel() {
  U.sel = null;
  drawMap();
  drawMenu();
  syncSheet();
}
const boxSize = () => {
  const mid = document.querySelector('[data-mid]');
  return { w: mid?.clientWidth || 360, h: mid?.clientHeight || 400 };
};
function miBtn(col, i, attr, icon, label, o = {}) {
  const it = col.items[i];
  // 1.15.4：列が多いときは項目ごとに向き（地点をはさんだ反対側の列）と文字の幅（--lw）が変わる
  const cls = ['gmi', it.side || col.side, o.sub && 'sub', o.on && 'on', o.locked && 'locked', o.alert && 'alert', col.lw < Mn.MENU.labelW && 'nar'].filter(Boolean).join(' ');
  return `<button class="${cls}" ${attr} style="left:${Math.round(it.x)}px;top:${Math.round(it.y)}px;width:${it.w}px;--i:${i}${col.lw < Mn.MENU.labelW ? `;--lw:${col.lw}px` : ''}"><span class="gmc">${SVGI(icon)}</span><span class="gml">${A.esc(label).replace(/\n/g, '<br>')}${o.tag ? `<small>${A.esc(o.tag)}</small>` : ''}</span></button>`;
}
export function drawMenu() {
  const el = document.querySelector('[data-menu]');
  if (!el) return;
  // 重ねるのは1枚だけ：詳細・建設・パネルが開いている間は SAO メニューを畳む
  if (!U.sel || U.sel.detail || U.B || U.panel) {
    el.className = 'gmenu';
    el.innerHTML = '';
    return;
  }
  const g = G(), lc = learningNow();
  const box = boxSize();
  const items = U.sel.kind === 'node' ? Mn.nodeMenu(g, lc, U.sel.id) : U.sel.kind === 'hvdc' ? Mn.hvdcMenu(g, lc, U.sel.id) : Mn.lineMenu(g, lc, U.sel.id);
  const a = selAnchor();
  const M = Mn.placeMenu(a, items.length, box);
  const bi = U.sel.branch ? items.findIndex((it) => it.k === U.sel.branch) : -1;
  if (bi < 0) U.sel.branch = null;
  let lines = '';
  let html = '';
  if (bi < 0) {
    lines = M.items.map((it) => `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${it.cx.toFixed(1)}" y2="${it.cy.toFixed(1)}"/>`).join('');
    html = items.map((it, i) => miBtn(M, i, `data-mi="${it.k}"`, MI_ICON[it.k], it.label, { alert: it.alert })).join('');
  } else {
    // 枝分かれ：押した項目を一番上に残し、枝をその真下に同じ列で並べる。ほかの項目は隠す
    const parent = items[bi];
    const sub = Mn.branchItems(g, lc, U.sel, U.sel.branch);
    const Bp = Mn.placeBranch(M, bi, sub.length, box);
    lines = `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${Bp.from.cx.toFixed(1)}" y2="${Bp.from.cy.toFixed(1)}"/>`
      + Bp.items.map((it) => `<line class="b" x1="${Bp.from.cx.toFixed(1)}" y1="${Bp.from.cy.toFixed(1)}" x2="${it.cx.toFixed(1)}" y2="${it.cy.toFixed(1)}"/>`).join('');
    html = miBtn({ side: Bp.side, lw: Bp.lw, items: [Bp.from] }, 0, `data-mi="${parent.k}"`, MI_ICON[parent.k], `‹ ${parent.label}`, { on: true, alert: parent.alert })
      + sub.map((c, i) => miBtn(Bp, i, `data-mb="${c.b}"`, typeIcon(c), c.kind === 'cap' ? '進相\nコンデンサ' : c.name, { sub: true, locked: !c.ok, tag: c.tag || (c.ok && c.st?.proto ? '試作' : '') })).join('');
  }
  el.className = `gmenu${U.sel.anim === 'menu' ? ' enter' : U.sel.anim === 'branch' ? ' benter' : ''}`;
  el.innerHTML = `<svg class="gmlines" width="${box.w}" height="${box.h}" aria-hidden="true">${lines}<circle cx="${a.x.toFixed(1)}" cy="${a.y.toFixed(1)}" r="3.5"/></svg>${html}`;
  U.sel.anim = null;
  el.querySelectorAll('[data-mi]').forEach((b) => (b.onclick = () => menuAct(b.dataset.mi)));
  el.querySelectorAll('[data-mb]').forEach((b) => (b.onclick = () => branchAct(b.dataset.mb)));
}
function menuAct(k) {
  const g = G(), lc = learningNow();
  if (k === 'town' && U.sel?.kind === 'node') return openTownView(U.sel.id);
  if (k === 'ctrl' && U.sel?.kind === 'node') return openSel('ctrl', U.sel.id, true); // 1.15.0
  if (k === 'plant' && U.sel?.kind === 'node') {
    // 1.35.0 その地点の火力のうち大きいもの（発電所を見るの中で台を切り替えられる）
    const p = (g.plants || []).filter((x) => x.site === U.sel.id && Gm.plantViewable(x)).sort((a, b) => b.kw - a.kw)[0];
    return p ? openPlantFromGrid(p.id) : undefined;
  }
  if (k === 'detail') {
    U.sel.detail = !U.sel.detail;
    U.sel.branch = null;
    drawMenu();
    return syncSheet();
  }
  if (U.sel.kind === 'node') {
    if (k === 'build' || k === 'line' || k === 'rm') {
      if (k === 'rm') {
        const r = Mn.removables(g, U.sel.id);
        if (r.length === 1) return removeDialog(r[0].kind, r[0].id);
      }
      U.sel.branch = U.sel.branch === k ? null : k;
      U.sel.anim = 'branch';
      if (U.sel.branch) U.sel.detail = false;
      drawMenu();
      syncSheet();
      if (U.sel.branch) tutEv(`branch:${k}`);
      return;
    }
    if (k === 'inc') {
      const i = Mn.incidentsAt(g, U.sel.id)[0];
      if (!i) return;
      U.sel = null;
      return incidentScreen(i.id);
    }
  } else if (U.sel.kind === 'hvdc') {
    if (k === 'opt') return hvdcOptDialog(U.sel.id);
    if (k === 'rm') return removeDialog('hvdc', U.sel.id);
    if (k === 'inc') {
      const i = g.incidents.find((x) => x.hvdc === U.sel.id);
      if (!i) return;
      U.sel = null;
      return incidentScreen(i.id);
    }
  } else {
    if (k === 'circ') return circuitDialog(U.sel.id);
    if (k === 'opt') return optDialog(U.sel.id);
    if (k === 'rm') return removeDialog('line', U.sel.id);
  }
}
function branchAct(b) {
  const [kind, key, id] = b.split(':');
  if (kind === 'rm') return removeDialog(key, id);
  if (kind === 'cap') return capDialog(key); // 1.6.1：建設の枝から進相コンデンサ（まだ付けられないときも、シートに理由と単元）
  const st = typeStatus(learningNow(), kind, key, G());
  if (!st.ok) return whySheet(kind, key, st);
  enterBuild(kind, key, U.sel.id);
}
// まだ建てられない種類：理由と「この単元を解く」
function whySheet(kind, key, st) {
  const name = kind === 'plant' ? Gm.PLANTS[key].name : kind === 'line' ? Gm.LINES[key].name : kind === 'conv' ? Gm.CONVS[key].name : kind === 'fc' ? Gm.FCS[key].name : kind === 'hvdc' ? Gm.HVDC.name : kind === 'ctrl' ? Gm.CTRL.name : kind === 'link' ? Gm.MICRO.name : kind === 'lab' ? Gm.labName(G()?.era || 1) : '変圧器（変電所）';
  sheet(`<h2>${A.esc(name)}は、まだ建てられません</h2>${whyHtml(st)}`, ({ onAll }) => onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo)));
}
// 回線の増設：費用を見せてから（押してすぐコインを使わない）
export function circuitDialog(id) {
  const g = G(), lc = learningNow();
  const l = g.lines.find((x) => x.id === id);
  if (!l) return;
  const qc = Gm.quoteCircuit(g, lc, id);
  const adding = l.cAdd?.length ? `・増設工事中 +${l.cAdd.length}` : '';
  sheet(
    `<h2>回線を増やす</h2>
    <p class="small">${A.esc(Gm.lineName(g, l))}（いま ${l.n}回線${adding}）に、同じルートでもう1回線。送れる量が増え、1回線が止まっても残りで送れる。</p>
    ${qc.ok ? `${costRowHtml(qc, g, lc)}<p class="small">残高 ${coinText(balance())}${qc.yen > 0 ? ` ・ 収益 ${yenShort(g.yen)}` : ''}（工事の間も今の回線は動く）</p>${cbPreviewHtml(g, { line: { ...l, n: qc.nextN } })}${Gm.cbLine(l) ? busLineNote(g, qc, l.a, l.b) : ''}${yenPayHtml(qc, g, lc, '増設する')}` : whyHtml(qc)}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-bgo]', 'click', (e) => pay(qc, `${Gm.LINES[l.kind].short}の回線の増設`, () => Gm.addCircuit(G(), learningNow(), id), null, 'circuit', e.currentTarget.dataset.bgo));
    },
  );
}
// 1.11.0 500 kV 設計（275 kV で使用中）の線を 500 kV に上げる工事
export function up500Dialog(id) {
  const g = G(), lc = learningNow();
  const l = g.lines.find((x) => x.id === id);
  if (!l) return;
  const qu = Gm.quoteUpgradeLine(g, lc, id);
  sheet(
    `<h2>500 kV に上げる</h2>
    <p class="small">${A.esc(Gm.lineName(g, l))}を 500 kV に上げる。工事の間も 275 kV のまま動き、終わると送れる量が 1回線 ${kw(Gm.LINES.ac500.cap)} になり、損失もさらに小さくなる。</p>
    ${qu.ok ? `${costRowHtml(qu, g, lc)}<p class="small">残高 ${coinText(balance())}${qu.yen > 0 ? ` ・ 収益 ${yenShort(g.yen)}` : ''}（新設の ${Gm.UP500_HOURS_DIV} 分の 1）</p>${yenPayHtml(qu, g, lc, '工事を始める')}` : whyHtml(qu)}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-bgo]', 'click', (e) => pay(qu, `${Gm.lineName(g, l)}の 500 kV 昇圧`, () => Gm.startUpgradeLine(G(), learningNow(), id), null, 'up500', e.currentTarget.dataset.bgo));
    },
  );
}
// 1.46.0 送電線の昇圧工事（11 kV 以上の交流送電線を 1 つ上の電圧へ上げる）
export function upDialog(id) {
  const g = G(), lc = learningNow();
  const l = g.lines.find((x) => x.id === id);
  if (!l) return;
  const nextKind = Gm.UP_NEXT[l.kind];
  if (!nextKind) return;
  const toK = Gm.LINES[nextKind];
  const qu = Gm.quoteUpLine(g, lc, id);
  const curCap1 = Gm.lineCap(l);
  const workDesc = l.n > 1
    ? `工事は 1 回線ずつで、工事の間は動く回線が 1 つ減り、送れる量が ${kw(curCap1 * l.n)} → ${kw(curCap1 * (l.n - 1))} になる。`
    : `工事の間${qu.ok ? `（${qu.hours}時間）` : ''}は線が止まる。`;
  sheet(
    `<h2>${toK.kv} kV に上げる</h2>
    <p class="small">${A.esc(Gm.lineName(g, l))}を ${toK.kv} kV に上げる。撤去しないので、網はつながったまま。${workDesc}終わると 1 回線 ${kw(toK.cap)} になり、損失も小さくなる。変電所はそのまま。</p>
    ${qu.ok ? `${costRowHtml(qu, g, lc)}<p class="small">残高 ${coinText(balance())}${qu.yen > 0 ? ` ・ 収益 ${yenShort(g.yen)}` : ''}${qu.proto ? ' ・ 試作：次の時代の工事を先取り。費用3倍' : ''}（新しく引く費用の 60%・工期は新設の半分）</p>${yenPayHtml(qu, g, lc, '工事を始める')}` : whyHtml(qu)}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-bgo]', 'click', (e) => pay(qu, `${Gm.lineName(g, l)}の ${toK.kv} kV 昇圧`, () => Gm.startUpLine(G(), learningNow(), id), null, 'up', e.currentTarget.dataset.bgo));
    },
  );
}
// 1.60.0 電線の張り替え（鉄塔はそのまま）
export function rewireDialog(id, sel = null) {
  const g = G(), lc = learningNow();
  const l = g.lines.find((x) => x.id === id);
  if (!l) return;
  const kv = Gm.lineKv(l), cur = l.wire || 'cu';
  const w = sel || wireChoices(g, lc, kv, cur).find((x) => x !== cur);
  if (!w) return;
  const qu = Gm.quoteRewire(g, lc, id, w);
  const c1 = Gm.lineCap(l);
  const work = l.n > 1 ? `工事の間は回線が 1 つ減り、送れる量が ${kw(c1 * l.n)} → ${kw(c1 * (l.n - 1))} になる。` : `工事の間${qu.ok ? `（${qu.hours}時間）` : ''}は線が止まる。`;
  sheet(
    `<h2>電線を張り替える</h2>
    <p class="small">${A.esc(Gm.lineName(g, l))}。鉄塔はそのままで、電線だけを替える。${work}</p>
    ${rewireBody(g, lc, l, w)}
    ${qu.ok ? `${costRowHtml(qu, g, lc)}<p class="small">残高 ${coinText(balance())}${qu.yen > 0 ? ` ・ 収益 ${yenShort(g.yen)}` : ''}（新しく引く費用の ${Math.round(Gm.REWIRE_K * 100)}%・${qu.hours}時間）</p>${yenPayHtml(qu, g, lc, '工事を始める')}` : whyHtml(qu)}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-wire]', 'click', (e) => rewireDialog(id, e.currentTarget.dataset.wire));
      onAll('[data-bgo]', 'click', (e) => pay(qu, `${Gm.lineName(g, l)}の電線の張り替え`, () => Gm.startRewire(G(), learningNow(), id, w), null, 'rewire', e.currentTarget.dataset.bgo));
    },
  );
}
// 1.63.0 遮断器の取り替え
export function cbDialog(id, sel = null) {
  const g = G(), lc = learningNow();
  const l = g.lines.find((x) => x.id === id);
  if (!l) return;
  const list = Gm.cbUps(g, lc, l);
  const k = sel || list[list.length - 1];
  const q = k ? Gm.quoteCb(g, lc, id, k) : null;
  sheet(
    `<h2>遮断器を取り替える</h2>
    <p class="small">${A.esc(Gm.lineName(g, l))}（${l.n}回線）の両端。1 回線ずつ取り替えるので、工事の間も線は止まらない。</p>
    ${list.length ? `<div class="gseg gwires">${list.map((x) => `<button class="btn small ${x === k ? 'on' : ''}" data-cb="${x}">${Gm.CB_TYPES[x].name}</button>`).join('')}</div>` : ''}
    ${cbSwapBody(g, lc, l, k)}
    ${!q ? '<p class="small">これより大きな電流を切れる遮断器は、いまはない</p>' : q.ok ? `${costRowHtml(q, g, lc)}<p class="small">残高 ${coinText(balance())}${q.yen > 0 ? ` ・ 収益 ${yenShort(g.yen)}` : ''}</p>${yenPayHtml(q, g, lc, '工事を始める')}` : whyHtml(q)}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-cb]', 'click', (e) => cbDialog(id, e.currentTarget.dataset.cb));
      onAll('[data-bgo]', 'click', (e) => pay(q, `${Gm.lineName(g, l)}の遮断器の取り替え`, () => Gm.startCb(G(), learningNow(), id, k), null, 'cb', e.currentTarget.dataset.bgo));
    },
  );
}
// 1.77.0 母線の方式を変える
export function busDialog(id, sel = null) {
  const g = G(), lc = learningNow(), b = Gm.busOf(g, id);
  if (!b) return;
  const list = Gm.busChoices(g, lc), k = sel || b.k, q = k === b.k ? null : Gm.quoteBus(g, lc, id, k);
  sheet(
    `<h2>母線の方式</h2>
    <p class="small">${A.esc(Gm.nodeOf(g, id).name)}の変電所。となりに新しい母線を作ってからつなぎ替えるので、工事の間も線は止まらない。</p>
    <div class="gseg gwires">${list.map((x) => `<button class="btn small ${x === k ? 'on' : ''}" data-bus="${x}">${Gm.BUS_KINDS[x].short || Gm.BUS_KINDS[x].name}</button>`).join('')}</div>
    ${busSwapBody(g, lc, id, k)}
    ${!q ? '<p class="small">いまの方式</p>' : q.ok ? `${costRowHtml(q, g, lc)}<p class="small">残高 ${coinText(balance())}${q.yen > 0 ? ` ・ 収益 ${yenShort(g.yen)}` : ''}</p>${yenPayHtml(q, g, lc, '工事を始める')}` : whyHtml(q)}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-bus]', 'click', (e) => busDialog(id, e.currentTarget.dataset.bus));
      onAll('[data-bgo]', 'click', (e) => pay(q, `${Gm.nodeOf(g, id).name}の母線の工事`, () => Gm.startBus(G(), learningNow(), id, k), null, 'bus', e.currentTarget.dataset.bgo));
    },
  );
}
const optDesc = (key, O) =>
  key === 'clr'
    ? '線のリアクタンスを増やして、短絡電流を抑える（1 回線の容量を基準に 10%。線の電圧は下がりやすくなる）'
  : key === 'src'
    ? '線のリアクタンスの半分を打ち消し、相差角を小さくする。ショートのときは短絡して守るので、短絡電流は変わらない'
  : key === 'reactor'
    ? '充電電流を打ち消し、海底ケーブルで送れる量を増やす（L を半分に）'
    : key === 'bury'
      ? '海底ケーブルの錨や漁具による損傷を半分に減らす'
      : key === 'carrier'
        ? '保安通信の回線。給電指令所の効果を、この線の先へ届ける（線が全回線止まると通信も止まる）'
        : O.hazard
          ? `${Gm.HAZARD[O.hazard].name}の事故を減らす`
          : '地絡の事故で止まる時間が短くなる';
// 1.6.1 既設の線に後から対策を足す：まだ付けていない対策（解放済みは押せる、まだのものは灰色で理由）。費用は建設のときの 1.3 倍
// どの対策が正解かは目立たせない（並びは LINE_OPTS の順のまま。この線の危険は事実として書く）
export function optDialog(id) {
  const g = G(), lc = learningNow();
  const l = g.lines.find((x) => x.id === id);
  if (!l) return;
  const list = Gm.optChoices(g, lc, id);
  const optPriceBtn = (key, q) => `<button class="btn small" data-addopt="${key}">${A.num(q.cost)} コイン${q.yen > 0 ? `＋${yenShort(q.yen)}` : ''}</button>`;
  const rows = list
    .map(({ key, name, q }) => {
      const O = Gm.LINE_OPTS[key];
      const what = optDesc(key, O);
      return `<div class="gitem gopt"><p class="spread grow"><span><b>${optIcon(key)}${A.esc(name)}</b><small>${what}</small></span>${q.ok ? optPriceBtn(key, q) : ''}</p>${q.ok ? '' : whyHtml(q)}</div>`;
    })
    .join('');
  const hours = list.find((x) => x.q.ok)?.q.hours;
  sheet(
    `<h2>対策を足す</h2>
    <p class="small">${A.esc(Gm.lineName(g, l))}（${l.n}回線）・ この線の危険：${hazardText(l.hazards)}</p>
    ${rows || '<p class="small">足せる対策はありません</p>'}
    <p class="small">後から工事するぶん、建設のときに足す費用の ${Gm.RETRO_K} 倍（回線の数だけ）。${hours ? `工期 ゲームの ${hours}時間。` : ''}工事の間も線は止めず、効くのは工事が終わってから。残高 ${coinText(balance())} ・ 収益 ${yenShort(g.yen)}</p>`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-addopt]', 'click', (e) => {
        const o = e.currentTarget.dataset.addopt;
        const g2 = G(), lc2 = learningNow();
        const q = Gm.quoteLineOpt(g2, lc2, id, o);
        if (!q.ok) return A.toast(q.why);
        const what = `${Gm.LINE_OPTS[o].name}（後から）`;
        const run = () => Gm.addLineOpt(G(), learningNow(), id, o);
        if (q.yen > 0 && !Gm.canSpend(g2, q.yen).ok) return yenPaySheet(q, what, run, 'opt');
        pay(q, what, run, null, 'opt');
      });
    },
  );
}
export function hvdcOptDialog(id) {
  const g = G(), lc = learningNow();
  const h = (g.hvdcs || []).find((x) => x.id === id);
  if (!h) return;
  const list = Gm.hvdcOptChoices(g, lc, id);
  const rows = list
    .map(({ key, name, q }) => {
      const O = Gm.LINE_OPTS[key];
      const what = optDesc(key, O);
      return `<div class="gitem gopt"><p class="spread grow"><span><b>${optIcon(key)}${A.esc(name)}</b><small>${what}</small></span>${q.ok ? `<button class="btn small" data-addopt="${key}">${A.num(q.cost)} コイン${q.yen > 0 ? `＋${yenShort(q.yen)}` : ''}</button>` : ''}</p>${q.ok ? '' : whyHtml(q)}</div>`;
    })
    .join('');
  const hours = list.find((x) => x.q.ok)?.q.hours;
  sheet(
    `<h2>対策を足す</h2>
    <p class="small">${A.esc(Gm.hvdcName(g, h))}（海の上 ${h.cableKm.toFixed(1)} km）・ この線の危険：${hazardText(['anchor'])}</p>
    ${rows || '<p class="small">足せる対策はありません</p>'}
    <p class="small">後から工事するぶん、建設のときに足す費用の ${Gm.RETRO_K} 倍。${hours ? `工期 ゲームの ${hours}時間。` : ''}工事の間も線は止めず、効くのは工事が終わってから。残高 ${coinText(balance())} ・ 収益 ${yenShort(g.yen)}</p>`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-addopt]', 'click', (e) => {
        const o = e.currentTarget.dataset.addopt;
        const g2 = G(), lc2 = learningNow();
        const q = Gm.quoteHvdcOpt(g2, lc2, id, o);
        if (!q.ok) return A.toast(q.why);
        const what = `${Gm.LINE_OPTS[o].name}（後から）`;
        const run = () => Gm.addHvdcOpt(G(), learningNow(), id, o);
        if (q.yen > 0 && !Gm.canSpend(g2, q.yen).ok) return yenPaySheet(q, what, run, 'hvdcOpt');
        pay(q, what, run, null, 'hvdcOpt');
      });
    },
  );
}
// 1.23.0 既設の変電所（変圧器）に後から保護リレーを足す（費用は建設のときより RETRO_K 倍・工期は変圧器と同じ・工事中も止めない）
export function subOptDialog(id) {
  const g = G(), lc = learningNow();
  const s = g.subs.find((x) => x.id === id);
  if (!s) return;
  const list = Gm.subOptChoices(g, lc, id);
  const curInfo = Gm.subRelayInfo(s, g.t);
  const curAvg = Gm.subAvgOutage(g, lc, s, { diff: curInfo.diff, buchholz: curInfo.buchholz, staticRelay: curInfo.staticRelay });
  const rows = list
    .map(({ key, name, q }) => {
      const O = Gm.SUB_OPTS[key];
      const nextAvg = O.kind === 'tap' ? null : Gm.subAvgOutage(g, lc, s, { diff: curInfo.diff || key === 'diff', buchholz: curInfo.buchholz || key === 'buchholz', staticRelay: curInfo.staticRelay || key === 'staticRelay' });
      const avgTxt = nextAvg ? `<small>故障 1 回あたりの止まる時間：平均 ${curAvg.avgHours.toFixed(1)} → ${nextAvg.avgHours.toFixed(1)} 時間</small>` : '';
      return `<div class="gitem gopt"><p class="spread grow"><span><b>${optIcon(key)}${A.esc(name)}</b><small>${A.esc(O.desc)}</small>${avgTxt}</span>${q.ok ? `<button class="btn small" data-addsubopt="${key}">${A.num(q.cost)} コイン${q.yen > 0 ? `＋${yenShort(q.yen)}` : ''}</button>` : ''}</p>${q.ok ? '' : whyHtml(q)}</div>`;
    })
    .join('');
  const hours = list.find((x) => x.q.ok)?.q.hours;
  sheet(
    `<h2>変電所の改造・保護リレーを足す</h2>
    <p class="small">${A.esc(Gm.nodeOf(g, s.town).name)}の変圧器（${s.mva} MVA）・いまの保護：${A.esc(curInfo.label)}</p>
    ${rows || '<p class="small">足せる改造・保護リレーはありません</p>'}
    <p class="small">後から工事するぶん、建設のときに足す費用の ${Gm.RETRO_K} 倍。${hours ? `工期 ゲームの ${hours}時間。` : ''}工事の間も変圧器は止めず、効くのは工事が終わってから。残高 ${coinText(balance())} ・ 収益 ${yenShort(g.yen)}</p>`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-addsubopt]', 'click', (e) => {
        const o = e.currentTarget.dataset.addsubopt;
        const g2 = G(), lc2 = learningNow();
        const q = Gm.quoteSubOpt(g2, lc2, id, o);
        if (!q.ok) return A.toast(q.why);
        const what = `${Gm.SUB_OPTS[o].name}（後から）`;
        const run = () => Gm.addSubOpt(G(), learningNow(), id, o);
        if (q.yen > 0 && !Gm.canSpend(g2, q.yen).ok) return yenPaySheet(q, what, run, 'subOpt');
        pay(q, what, run, null, 'subOpt');
      });
    },
  );
}
// 1.41.0 変電所の調相設備（同期調相機・電力用コンデンサ・分路リアクトル）を足すダイアログ（g.acRules が true の系統だけ）
export function subVarDialog(id) {
  const g = G(), lc = learningNow();
  const s = g.subs.find((x) => x.id === id);
  if (!s || !g.acRules) return;
  const pickMode = { cap: s.varDev?.cap?.mode || 'always', re: s.varDev?.re?.mode || 'night' };
  const chg = Gm.subLineChargeMvar(g, s.town, g.t);
  const sc = Gm.acTownScMva(g, lc, s.town);
  const scLine = sc?.pv
    ? '<p class="small">発電機（または同期調相機）が電圧を保っている町（無効電力が上限に当たっていない限り、電圧はほとんど動かない）。</p>'
    : sc && sc.mva > 0
      ? `<p class="small">この町の短絡容量：約 <b>${Math.round(sc.mva)} MVA</b>${sc.v != null ? ` ・ いまの電圧 <b>${sc.v.toFixed(3)} pu</b>` : ''}</p>`
      : '';
  // 1.41.1 ボタンに大きさ（Mvar）と工期を書く
  const priceBtn = (attr, q, label) => `<button class="btn small" ${attr}>${label}<small>${A.num(q.cost)} コイン${q.yen > 0 ? `＋${yenShort(q.yen)}` : ''}・工期 ${Mn.hoursText(q.hours)}</small></button>`;
  const mvarTxt = (v) => (v >= 1 ? `${Math.round(v * 10) / 10} Mvar` : `${Math.round(v * 1000)} kvar`);
  const estLines = (kind, sizes, curMv) => {
    if (!sc || sc.pv || !(sc.mva > 0) || sc.v == null) return '';
    const cand = sizes.filter((mv) => mv > curMv && mv <= s.mva);
    if (!cand.length) return '';
    const scInt = Math.round(sc.mva);
    const items = cand.map((mv) => {
      if (kind === 'sync') {
        const dq = sc.v < 1 ? mv : sc.v > 1 ? -mv * Gm.SYNC_COND_LEAD_K : 0;
        const vEst = sc.v < 1 ? Math.min(1, sc.v + mv / sc.mva) : sc.v > 1 ? Math.max(1, sc.v - (mv * Gm.SYNC_COND_LEAD_K) / sc.mva) : 1;
        return `<li><b>${mv} Mvar</b>：いま ${sc.v.toFixed(3)} pu → 約 ${vEst.toFixed(3)} pu（1.000 pu に向かう向き。ΔV ≈ ${dq >= 0 ? '+' : '−'}${Math.abs(dq).toFixed(1)} Mvar ÷ ${scInt} MVA）</li>`;
      }
      const dq = (kind === 'cap' ? 1 : -1) * (mv - curMv);
      const vEst = sc.v + dq / sc.mva;
      return `<li><b>${mv} Mvar</b>：いま ${sc.v.toFixed(3)} pu → 約 ${vEst.toFixed(3)} pu（ΔV ≈ ΔQ ÷ 短絡容量 ＝ ${dq >= 0 ? '+' : '−'}${Math.abs(dq)} Mvar ÷ ${scInt} MVA）</li>`;
    }).join('');
    return `<p class="small">入れたあとの見込み：</p><ul class="gnotes">${items}</ul>`;
  };

  const syncCur = s.varDev?.sync;
  const syncQuotes = Gm.SYNC_COND_SIZES.map((mvar) => ({ mvar, q: Gm.quoteSubVar(g, lc, id, 'sync', { mvar }) }));
  // 1.41.2 2・5・10・20・50 Mvar（変圧器容量まで）・1 Mvar あたりの値段
  const syncFirstFail = syncQuotes.find((x) => !x.q.ok && (syncCur?.mvar || 0) < x.mvar && x.mvar <= s.mva)?.q;
  const syncBig = Gm.SYNC_COND_SIZES.some((mv) => mv > s.mva);
  const syncHtml = `<div class="gitem gopt">
    <p><b>同期調相機</b><small>大正〜・その変電所の電圧を 1.000 pu に保つ（遅れ容量まで／進み ×0.5・損失 1.5%、定着で低減）。2〜50 Mvar から選ぶ。</small></p>
    ${syncCur ? `<p class="small">いま：${syncCur.mvar} Mvar${syncCur.readyAt > g.t ? `（工事中・あと${Mn.hoursText(syncCur.readyAt - g.t)}）` : '（運転中）'}</p>` : ''}
    <div class="gseg gvarsz">${syncQuotes.map(({ mvar, q }) => (syncCur?.mvar || 0) >= mvar ? `<span class="tag ok">${mvar} Mvar（済）</span>` : q.ok ? priceBtn(`data-addsubvar="sync:${mvar}"`, q, `${mvar} Mvar`) : mvar > s.mva ? '' : `<button class="btn small" disabled>${mvar} Mvar</button>`).join('')}</div>
    ${estLines('sync', Gm.SYNC_COND_SIZES, syncCur?.mvar || 0)}${syncInertia(g)}
    ${syncBig ? `<p class="small">変圧器（${s.mva} MVA）より大きい大きさは選べない。大きくするときは差の分だけ払う。</p>` : ''}
    ${syncFirstFail ? whyHtml(syncFirstFail) : ''}
  </div>`;

  const shuntBlock = (kind, desc) => {
    const O = Gm.SUB_VAR_OPTS[kind];
    const cur = s.varDev?.[kind];
    const curMv = Gm.shuntMvar(s, cur);
    const qs = Gm.SHUNT_SIZES.map((mvar) => ({ mvar, q: Gm.quoteSubVar(g, lc, id, kind, { mvar, mode: pickMode[kind] }) }));
    const firstFail = qs.find((x) => !x.q.ok && curMv < x.mvar && x.mvar <= s.mva)?.q;
    const modeRow = `<div class="gseg">${Object.entries(Gm.SHUNT_MODES).map(([mk, ml]) => `<button type="button" class="btn small ${pickMode[kind] === mk ? 'on' : ''}" data-varmodepick="${kind}:${mk}">${ml}</button>`).join('')}</div>`;
    const big = Gm.SHUNT_SIZES.some((mv) => mv > s.mva);
    return `<div class="gitem gopt">
      <p><b>${O.name}</b><small>${desc}</small></p>
      ${cur ? `<p class="small">いま：${mvarTxt(curMv)}（${Gm.SHUNT_MODES[cur.mode] || '常に'}）${cur.readyAt > g.t ? `（工事中・あと${Mn.hoursText(cur.readyAt - g.t)}）` : ''}</p>` : ''}
      ${modeRow}
      <div class="gseg gvarsz">${qs.map(({ mvar, q }) => (curMv >= mvar ? `<span class="tag ok">${mvar} Mvar（済）</span>` : q.ok ? priceBtn(`data-addsubvar="${kind}:${mvar}"`, q, `${mvar} Mvar`) : mvar > s.mva ? '' : `<button class="btn small" disabled>${mvar} Mvar</button>`)).join('')}</div>
      ${estLines(kind, Gm.SHUNT_SIZES, curMv)}
      ${big ? `<p class="small">変圧器（${s.mva} MVA）より大きい大きさは選べない。足すときは差の分だけ払う。</p>` : ''}
      ${firstFail ? whyHtml(firstFail) : ''}
    </div>`;
  };
  const capHtml = shuntBlock('cap', '戦後復興〜・電圧が下がりやすい昼に進み無効電力を補う（Q ∝ V²）。5〜100 Mvar から選ぶ。');
  const reHtml = shuntBlock('re', '275 kV の線を建てられるときから（線と同じ条件。試作の時代は 3 倍）・軽負荷の夜に充電電流を打ち消して電圧の上昇を抑える（Q ∝ V²）。目安はつながる線の充電容量の半分〜7 割ほど（夜の軽い時間ほど多く要る）。');
  const varUnits = ['transmission-1-U07', 'power-system-U07', 'power-system-U08', 'power-system-U09', 'power-system-U10', 'power-system-U11', 'denken2-denryoku-U05', 'machinery-1-U08'];

  sheet(
    `<h2>調相設備を足す</h2>
    <p class="small">${A.esc(Gm.nodeOf(g, s.town).name)}の変圧器（${s.mva} MVA）${chg.count ? ` ・ つながる線の充電容量 合計 <b>${chg.totalMvar.toFixed(1)} Mvar</b>` : ''}</p>
    ${scLine}
    ${syncHtml}${capHtml}${reHtml}
    <p class="small">残高 ${coinText(balance())} ・ 収益 ${yenShort(g.yen)}</p>
    ${unitButtons(varUnits)}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-varmodepick]', 'click', (e) => {
        const [kind, mk] = e.currentTarget.dataset.varmodepick.split(':');
        pickMode[kind] = mk;
        document.querySelectorAll(`[data-varmodepick^="${kind}:"]`).forEach((b) => b.classList.toggle('on', b.dataset.varmodepick === `${kind}:${mk}`));
      });
      onAll('[data-addsubvar]', 'click', (e) => {
        const [kind, val] = e.currentTarget.dataset.addsubvar.split(':');
        const spec = kind === 'sync' ? { mvar: Number(val) } : { mvar: Number(val), mode: pickMode[kind] };
        const g2 = G(), lc2 = learningNow();
        const q = Gm.quoteSubVar(g2, lc2, id, kind, spec);
        if (!q.ok) return A.toast(q.why);
        const what = `${Gm.SUB_VAR_OPTS[kind].name}（${mvarTxt(q.mvar)}）`;
        const run = () => Gm.addSubVar(G(), learningNow(), id, kind, spec);
        if (q.yen > 0 && !Gm.canSpend(g2, q.yen).ok) return yenPaySheet(q, what, run, 'subVar');
        pay(q, what, run, null, 'subVar');
      });
    },
  );
}
// 詳細：共通の下シート（半分／ほぼ全体）に出す
export let detailAt = 0;
export function drawDetail(keep = false) {
  if (sheetMode === 'detail' || U.sel?.detail) syncSheet(keep);
}
export function renderDetailInto(sb) {
  detailAt = Date.now();
  const g = G(), lc = learningNow();
  const body = (U.sel.kind === 'node' ? nodePanel : U.sel.kind === 'hvdc' ? hvdcPanel : U.sel.kind === 'ctrl' ? Cu.ctrlPanel : U.sel.kind === 'link' ? Cu.linkPanel : linePanel)(g, lc, U.sel.id);
  const hp = headPic(g, U.sel.kind, U.sel.id);
  sb.innerHTML = `${hp ? `<button class="gdband" data-gdband="${hp}" aria-label="絵を大きく見る"><img src="${picSrc(hp)}" alt=""></button>` : ''}<div class="gshead"><h2>${body.title}</h2><button class="btn small" data-dclose>閉じる</button></div>${body.html}`;
  if (hp) seen(hp);
  const $ = (q) => sb.querySelector(q);
  const onAll = (q, ev, fn) => sb.querySelectorAll(q).forEach((x) => x.addEventListener(ev, fn));
  onAll('[data-gdband]', 'click', (e) => picViewer(e.currentTarget.dataset.gdband));
  onAll('[data-dclose]', 'click', closeSel);
  onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
  sb.querySelectorAll('[data-dsec]').forEach((d) =>
    d.addEventListener('toggle', () => {
      if (d.open) {
        detailOpen.add(d.dataset.dsec);
        bindOutlook(d);
      } else detailOpen.delete(d.dataset.dsec);
    }),
  );
  body.bind?.({ $, onAll, g, lc });
  bindOutlook(sb);
}

// ---- 建設のパネル：発電所の種類・線の種類（電圧の階級ごと）・変圧器。まだ建てられない種類は灰色 ----
// 種類ごとの「建てられるか」（場所によらない条件：時代・学習の単元・設計図）。1.5.2 から gridmenu.js
export const typeStatus = Mn.typeStatus;
export function buildPanel(g, lc) {
  const from = U.buildFor?.site || U.buildFor?.from;
  // 1.66.0 まだ先の時代の設備は、区分ごとに 1 行に畳む（later に集めて、sect が後ろに付ける）
  let later = [];
  const item = (kind, key, name, sub, picHtml) => {
    const s = typeStatus(lc, kind, key, g);
    const id = `${kind}:${key}`;
    const here = U.buildFor?.site && ((kind === 'plant' && !Gm.siteAllows(g, key, U.buildFor.site)) || (kind === 'fc' && !Gm.fcSiteAllows(g, U.buildFor.site)));
    const html = `<button class="gbitem${s.ok && !here ? '' : ' locked'}${s.era ? ' later' : ''}" data-bitem="${id}">${picHtml}<span class="gbtx"><b>${name}${s.ok && s.proto ? ' <span class="tag">試作</span>' : ''}</b><small>${here ? 'この場所には建てられない' : s.ok ? sub : A.esc(s.why)}</small></span><span class="go">${s.ok && !here ? '›' : ''}</span></button>
      ${U.whyOpen === id && !s.ok ? `<div class="gwhy">${whyHtml(s)}</div>` : ''}`;
    if (!s.era) return html;
    later.push(html);
    return '';
  };
  const sect = (key, html) => {
    const n = later.length;
    const box = n ? `<details class="gsub" data-dsec="build-later-${key}"${detailOpen.has(`build-later-${key}`) ? ' open' : ''}><summary>この先の時代の設備<span class="v">${n} 種類</span></summary>${later.join('')}</details>` : '';
    later = [];
    return html + box;
  };
  const priceStr = (pr, suffix = '') => (pr.yen > 0 ? `${A.num(pr.cost)} コイン${suffix}＋${yenShort(pr.yen)}${suffix}` : `${A.num(pr.cost)} コイン${suffix}`);
  const range = (D) => {
    const ok = D.sizes.filter((z) => Gm.eraStatus(g, Math.max(D.era, z[2]?.era || 0), 0, lc) !== 'no');
    if (!ok.length) return '';
    const pr = Gm.buildPrice(ok[0][1], Gm.plantEra(Object.keys(Gm.PLANTS).find((k) => Gm.PLANTS[k] === D), ok[0][0]), lc, D.perf);
    return `${kw(ok[0][0])}〜${kw(ok[ok.length - 1][0])} ・ ${priceStr(pr)}〜`;
  };
  const plants = sect('plant', Object.entries(Gm.PLANTS).map(([k, D]) => item('plant', k, D.name, range(D), pic(k, 'mini'))).join(''));
  const lines = sect('line', Object.entries(Gm.LINES).map(([k, K]) => {
    const pr = Gm.buildPrice(K.cost, K.era, lc, K.perf);
    return item('line', k, K.name, `1回線で ${kw(K.cap)} まで ・ ${priceStr(pr, '/km')}`, linePic(k));
  }).join('')
    + item('hvdc', 'hvdc', Gm.HVDC.name, `150・300・600 MW ・ 変換所 2 か所＋直流の線 ・ ${priceStr(Gm.buildPrice(Gm.hvdcConvCost(Gm.HVDC_SIZES[0]) + Gm.HVDC.lineCost * 50, Gm.HVDC.era, lc, Gm.HVDC.perf))}〜${Gm.modeOf(g) === 'history' ? ' ・ 史実モードは北本（函館〜上北）' : ''}`, pic('hvdc', 'mini')));
  const maxSub = Gm.SUB_SIZES.filter((m) => Gm.eraStatus(g, Gm.subSizeEra(m), 0, lc) !== 'no').slice(-1)[0] || 100;
  const subPr = Gm.buildPrice(Gm.subCost(Gm.SUB_SIZES[0]), Gm.subSizeEra(Gm.SUB_SIZES[0]), lc, Gm.TR.perf);
  const subs = sect('sub', item('sub', 'tr', '変圧器（変電所）', `0.1〜${maxSub} MVA ・ ${priceStr(subPr)}〜 ・ 1つの町に2台まで`, pic('sub', 'mini')));
  const convs = sect('conv', Object.entries(Gm.CONVS)
    .map(([k, D]) => {
      const pr = Gm.buildPrice(Gm.convCost(k, Gm.CONV_SIZES[0]), D.era, lc, D.perf);
      return item('conv', k, D.name, `300 kW〜3 MW ・ 効率 ${Math.round(D.eff[0] * 100)}〜${Math.round(D.eff[1] * 100)}% ・ ${priceStr(pr)}〜 ・ 変圧器のある町に2台まで`, pic(k, 'mini'));
    })
    .join(''));
  const fcs = sect('fc', Object.entries(Gm.FCS)
    .map(([k, D]) => {
      const pr = Gm.buildPrice(Gm.fcCost(k, Gm.FC_SIZES[0]), D.era, lc, D.perf);
      return item('fc', k, D.name, `150・300 MW ・ 効率 ${Math.round(D.eff * 100)}% ・ ${priceStr(pr)}〜${Gm.modeOf(g) === 'history' ? ' ・ 史実モードは佐久間・新信濃' : ''}`, pic(k, 'mini'));
    })
    .join(''));
  // 1.15.0 給電指令所と保安通信（マイクロ波）。電力線搬送は線の対策（線の「対策を足す」）
  const ctrlPr = Gm.buildPrice(Gm.CTRL.cost, Gm.CTRL.era, lc, null);
  const microPr = Gm.buildPrice(Gm.MICRO.term, Gm.MICRO.era, lc, 'micro');
  const labPr = Gm.labPrice(g);
  const ctrls = sect('ctrl', item('ctrl', 'ctrl', Gm.CTRL.name, `系統に 1 か所 ・ 動いている変圧器のある町 ・ ${priceStr(ctrlPr)}${g.ctrl ? ` ・ いま${A.esc(Gm.ctrlName(g))}` : ''}`, pic('ctrl', 'mini'))
    + item('link', 'micro', Gm.MICRO.name, `どの 2 地点でも（${Gm.MICRO.maxKm} km まで）・ ${priceStr(microPr)}＋距離 ・ 線の事故では切れない`, pic('micro', 'mini')));
  const labsHtml = sect('lab', item('lab', 'lab', Gm.labName(g.era), `同時に研究できる枠 +1（いま ${(g.labs || []).length}／${Gm.LAB.max}つ・最大4枠） ・ ${(g.labs || []).length >= Gm.LAB.max ? '上限' : priceStr(labPr)}`, pic('lab', 'mini')));
  const head = U.buildFor?.site ? `<p class="small">${A.esc(Gm.nodeOf(g, U.buildFor.site).name)}に建てる種類を選ぶ</p>` : U.buildFor?.from ? `<p class="small">${A.esc(Gm.nodeOf(g, U.buildFor.from).name)}から引く線の種類を選ぶ</p>` : '<p class="small">種類を選ぶと、地図の上で場所を選べます。灰色の種類は、押すと理由がわかります。まだ先の時代の設備は、区分ごとに畳んであります。</p>';
  return {
    title: '建設',
    html: `${head}${howto(U.buildFor?.from ? 'line' : 'build')}
      ${U.buildFor?.from ? '' : `<h3>発電所</h3>${plants}`}
      ${U.buildFor?.site ? '' : `<h3>線（電圧の階級）</h3>${lines}`}
      ${U.buildFor || from ? '' : `<h3>変圧器</h3>${subs}<h3>電鉄用の変換所</h3>${convs}`}
      ${U.buildFor?.from ? '' : `<h3>周波数変換所（FC）</h3>${fcs}`}
      ${U.buildFor ? '' : `<h3>給電指令所と保安通信</h3>${ctrls}<p class="small">電力線搬送は、66 kV 以上の交流の線の「対策を足す」で付ける。</p>`}
      ${U.buildFor?.from ? '' : `<h3>研究所</h3>${labsHtml}`}`,
    bind: ({ onAll }) => {
      onAll('[data-dsec]', 'toggle', (e) => (e.currentTarget.open ? detailOpen.add(e.currentTarget.dataset.dsec) : detailOpen.delete(e.currentTarget.dataset.dsec)));
      onAll('[data-bitem]', 'click', (e) => {
        const [kind, key] = e.currentTarget.dataset.bitem.split(':');
        const s = typeStatus(learningNow(), kind, key, G());
        if (!s.ok) {
          U.whyOpen = U.whyOpen === `${kind}:${key}` ? null : `${kind}:${key}`;
          return drawPanel(true);
        }
        if (U.buildFor?.site && kind === 'plant' && !Gm.siteAllows(G(), key, U.buildFor.site)) return A.toast('この場所には建てられない種類です');
        if (U.buildFor?.site && kind === 'fc' && !Gm.fcSiteAllows(G(), U.buildFor.site)) return A.toast('この場所には FC を建てられません');
        enterBuild(kind, key, U.buildFor?.site || U.buildFor?.from || null);
      });
    },
  };
}
// 建設できない理由に「この単元を解く」を付ける
export function whyHtml(q) {
  const T = learningNow().tables || Gm.gridTables(null); // 1.7.4：問題データの単元の対応も含めた表
  const units = (q.gates || []).flatMap((k) => T.gate[k]).concat(q.blueprint ? T.blueprint[q.blueprint] : []);
  const rdBtn = q.tech ? `<p class="gunits"><button class="btn small primary" data-gord="${A.esc(q.tech)}">経営のパネル（研究開発）を開く</button></p>` : '';
  return `<p class="warn small">${A.esc(q.why)}</p>${rdBtn}${unitButtons(units)}`;
}
export function goRd(techId = null) {
  document.querySelector('.modal.gsheet')?.remove();
  U.B = null;
  U.sel = null;
  U.summary = null;
  detailOpen.add('mng-init');
  detailOpen.add('mng-rd');
  U.openSec['mng-rd'] = true;
  if (techId) U.focusTech = techId;
  setPanel('manage');
}
export function unitButtons(units) {
  if (DEV.demo || !A.S.data) return ''; // デモには問題データがないので「この単元を解く」は出さない
  const has = new Set(L.activeQuestions(A.S.data).map((x) => x.unitId));
  const list = [...new Set(units)].filter((u) => has.has(u));
  if (!list.length) return units.length ? '<p class="small">（関係する単元の問題が、まだ問題データにありません）</p>' : '';
  return `<p class="gunits">${list.map((u) => `<button class="btn small" data-unitgo="${u}">${A.esc(A.subjectOf(A.unitSubjectId(u))?.name || '')}「${A.esc(A.shortName(A.unitName(u)))}」を解く</button>`).join('')}</p>`;
}
export function goUnit(unitId) {
  leaveGrid();
  document.querySelector('.modal.gsheet')?.remove();
  U.summary = null;
  U.B = null;
  U.panel = null;
  A.startUnit(A.unitSubjectId(unitId), unitId);
}

// ---- 建設モード：地図の上で場所を選ぶ。建てられる地点は光らせ、建てられない地点は薄くする ----
export function enterBuild(kind, key, preset = null, forcePreset = false) {
  const g = G(), lc = learningNow();
  if (kind === 'plant') U.B = { kind, type: key, site: null, size: null, gov: { mode: 'free', droop: 0.05 } };
  else if (kind === 'line') U.B = { kind, lk: key, from: null, to: null, route: 'direct', opts: {} };
  else if (kind === 'hvdc') U.B = { kind: 'hvdc', from: null, to: null, kw: Gm.HVDC_SIZES[0], opts: {} };
  else if (kind === 'conv') U.B = { kind: 'conv', type: key, town: null, kw: Gm.CONV_SIZES[0] };
  else if (kind === 'fc') U.B = { kind: 'fc', type: key, site: null, kw: Gm.FC_SIZES[0] };
  else if (kind === 'ctrl') U.B = { kind: 'ctrl', town: null }; // 1.15.0
  else if (kind === 'lab') U.B = { kind: 'lab', site: null }; // 1.25.0 研究所
  else if (kind === 'link') U.B = { kind: 'link', from: null, to: null };
  else U.B = { kind: 'sub', town: null, mva: Gm.SUB_SIZES[0], opts: {} };
  U.buildFor = null;
  U.panel = null;
  U.sel = null;
  buildPerfOpen = false;
  const c = candidates(g, lc);
  if (preset && (c.get(preset) || forcePreset)) pick(preset);
  else if (preset) A.toast(whyNot(g, lc, preset));
  if (tutOn() && U.B.kind === 'plant' && U.B.type === 'dcCoal' && U.B.site) U.B.size = 50; // チュートリアル：京橋・銀座にも送れる大きさ
  if (onGrid()) {
    document.querySelector('.gscreen')?.classList.add('building');
    document.querySelector('[data-dock]').innerHTML = dockHtml(g);
    bindDock();
    drawMap();
    drawMenu();
    syncSheet();
  } else screen();
  tutEv(`bmode:${kind}`);
}
export function exitBuild() {
  U.B = null;
  if (onGrid()) {
    document.querySelector('.gscreen')?.classList.remove('building');
    drawMap();
    drawMenu();
    syncSheet();
  } else screen();
}
// 地点 → 'can'（選べる）／'sel'（選んでいる）。どれにもならない地点は薄くする
export function candidates(g, lc) {
  const m = new Map();
  const nodes = Gm.nodesOf(g).filter((n) => Gm.openEra(g, n) <= Gm.MAX_ERA);
  if (U.B.kind === 'plant') {
    const D = Gm.PLANTS[U.B.type];
    for (const n of nodes) {
      if (!Gm.siteAllows(g, U.B.type, n.id)) continue;
      const any = D.sizes.some((z) => {
        const q = Gm.quotePlant(g, lc, { type: U.B.type, kw: z[0], site: n.id });
        return q.ok || q.hz;
      });
      if (any) m.set(n.id, 'can');
    }
    if (U.B.site) m.set(U.B.site, 'sel');
  } else if (U.B.kind === 'line') {
    const r275 = U.B.lk === 'ac500' && (U.B.run275 ?? (!lc.blueprint?.line500 && !!lc.blueprint?.line275));
    const ok = (a, b) => Gm.quoteLine(g, lc, { a, b, kind: U.B.lk, run275: r275 }).ok;
    if (!U.B.from) {
      for (const n of nodes) if (nodes.some((o) => o.id !== n.id && ok(n.id, o.id))) m.set(n.id, 'can');
    } else {
      m.hz = new Set(); // 1.6.4：周波数が違う地点（札「周波数違い」）。1.8.0：引けるが、つなぐと脱調して切れる（警告）
      for (const n of nodes) {
        if (n.id === U.B.from) continue;
        const q = Gm.quoteLine(g, lc, { a: U.B.from, b: n.id, kind: U.B.lk, run275: r275 });
        if (q.ok) m.set(n.id, 'can');
        if (q.hzDiff) m.hz.add(n.id);
      }
      m.set(U.B.from, 'sel');
      if (U.B.to) m.set(U.B.to, 'sel');
    }
  } else if (U.B.kind === 'hvdc') {
    const ok = (a, b) => Gm.quoteHvdc(g, lc, { a, b, kw: U.B.kw }).ok;
    if (!U.B.from) {
      for (const n of nodes) if (nodes.some((o) => o.id !== n.id && ok(n.id, o.id))) m.set(n.id, 'can');
    } else {
      for (const n of nodes) if (n.id !== U.B.from && ok(U.B.from, n.id)) m.set(n.id, 'can');
      m.set(U.B.from, 'sel');
      if (U.B.to) m.set(U.B.to, 'sel');
    }
  } else if (U.B.kind === 'conv') {
    for (const n of nodes) if (n.town && Gm.quoteConv(g, lc, { type: U.B.type, kw: Gm.CONV_SIZES[0], town: n.id }).ok) m.set(n.id, 'can');
    if (U.B.town) m.set(U.B.town, 'sel');
  } else if (U.B.kind === 'fc') {
    for (const n of nodes) if (Gm.fcSiteAllows(g, n.id) && Gm.quoteFc(g, lc, { type: U.B.type, kw: Gm.FC_SIZES[0], site: n.id }).ok) m.set(n.id, 'can');
    if (U.B.site) m.set(U.B.site, 'sel');
  } else if (U.B.kind === 'ctrl') {
    for (const n of nodes) if (n.town && Gm.quoteCtrl(g, lc, { town: n.id }).ok) m.set(n.id, 'can');
    if (U.B.town) m.set(U.B.town, 'sel');
  } else if (U.B.kind === 'lab') {
    for (const n of nodes) if (n.town && Gm.quoteLab(g, lc, { site: n.id }).ok) m.set(n.id, 'can');
    if (U.B.site) m.set(U.B.site, 'sel');
  } else if (U.B.kind === 'link') {
    // 始点：開いている地点ならどこでも（相手は 300 km 以内のどこか）。終点：見積もりが通る地点
    if (!U.B.from) {
      if (typeStatus(lc, 'link', 'micro', g).ok) for (const n of nodes) if (Gm.nodeOpen(g, n)) m.set(n.id, 'can');
    } else {
      for (const n of nodes) if (n.id !== U.B.from && Gm.quoteLink(g, lc, { a: U.B.from, b: n.id }).ok) m.set(n.id, 'can');
      m.set(U.B.from, 'sel');
      if (U.B.to) m.set(U.B.to, 'sel');
    }
  } else {
    for (const n of nodes) if (n.town && Gm.quoteSub(g, lc, { town: n.id, mva: Gm.SUB_SIZES[0] }).ok) m.set(n.id, 'can');
    if (U.B.town) m.set(U.B.town, 'sel');
  }
  return m;
}
// 選んだ地点を建設の状態に入れる
export function pick(id) {
  const g = G(), lc = learningNow();
  if (U.B.kind === 'plant') {
    U.B.site = id;
    const D = Gm.PLANTS[U.B.type];
    const sizes = D.sizes.filter((z) => Gm.eraStatus(g, Math.max(D.era, z[2]?.era || 0), 0, lc) !== 'no');
    const fit = sizes.find((z) => Gm.quotePlant(g, lc, { type: U.B.type, kw: z[0], site: id }).ok) || sizes[0];
    if (!U.B.size || !sizes.some((z) => z[0] === U.B.size)) U.B.size = fit[0];
    if (U.B.type === 'geo') U.B.gT = null; // 1.72.0 地点を変えたら、温度はその地点の史実に近い値から
    U.B.rxPick = false; // 1.52.0 地点を変えたら、炉型はその地点の史実の型から
    if (Gm.isHydroType(U.B.type)) U.B.turb = Gm.defaultOpenTurbine(g, lc, U.B.type, Gm.nodeOf(g, id));
  } else if (U.B.kind === 'line' || U.B.kind === 'hvdc' || U.B.kind === 'link') {
    if (!U.B.from) U.B.from = id;
    else U.B.to = id;
  } else if (U.B.kind === 'fc' || U.B.kind === 'lab') U.B.site = id;
  else U.B.town = id;
}
export function buildTap(id) {
  const g = G(), lc = learningNow();
  const c = candidates(g, lc).get(id);
  if ((U.B.kind === 'line' || U.B.kind === 'hvdc' || U.B.kind === 'link') && U.B.from && id === U.B.from) {
    U.B.from = null; // 始点を押し直すと、始点から選び直す
    U.B.to = null;
  } else if (c === 'can') pick(id);
  else if (c === 'sel') return;
  else return A.toast(whyNot(g, lc, id));
  refreshBuild();
  if ((U.B.kind === 'line' || U.B.kind === 'hvdc') && U.B.to) tutEv('line:to');
}
// 光っていない地点を押したときの理由
function whyNot(g, lc, id) {
  return Mn.buildWhyNot(g, lc, U.B, id);
}
// 建設モードの描き直し（地図・下シート）
function refreshBuild() {
  if (!onGrid()) return;
  drawMap();
  syncSheet();
}
function buildBarHtml(g) {
  if (!U.B) return '';
  const lc = learningNow();
  const name = U.B.kind === 'plant' ? Gm.PLANTS[U.B.type].name : U.B.kind === 'line' ? Gm.LINES[U.B.lk].name : U.B.kind === 'hvdc' ? Gm.HVDC.name : U.B.kind === 'conv' ? Gm.CONVS[U.B.type].name : U.B.kind === 'fc' ? Gm.FCS[U.B.type].name : U.B.kind === 'ctrl' ? Gm.CTRL.name : U.B.kind === 'lab' ? Gm.labName(g.era) : U.B.kind === 'link' ? Gm.MICRO.name : '変圧器';
  const linePair = U.B.kind === 'line' || U.B.kind === 'hvdc' || U.B.kind === 'link';
  const what = U.B.kind === 'plant' ? `${name}：建てる場所を押す` : U.B.kind === 'sub' ? '変圧器：置く町を押す' : U.B.kind === 'ctrl' ? `${name}：建てる町を押す（動いている変圧器のある町）` : U.B.kind === 'lab' ? `${name}：建てる町を押す（同時研究の枠 +1）` : U.B.kind === 'conv' ? `${name}：置く町を押す（変圧器がある町）` : U.B.kind === 'fc' ? `${name}：建てる場所を押す${Gm.modeOf(g) === 'history' ? '（佐久間・新信濃）' : ''}` : !U.B.from ? `${name}：始点を押す${U.B.kind === 'hvdc' && Gm.modeOf(g) === 'history' ? '（函館・上北）' : ''}` : `${name}：終点を押す（始点 ${Gm.nodeOf(g, U.B.from).name}）`;
  // 1.6.0：候補の数と、画面の外にある数（拡大していると見えない候補があるので）
  const cand = [...candidates(g, lc)].filter(([, v]) => v === 'can').map(([id]) => Gm.nodeOf(g, id));
  const off = cand.filter((n) => {
    const p = at(n);
    return p.x < 0 || p.y < 0 || p.x > VIEW.W || p.y > VIEW.H;
  }).length;
  const visIds = Gm.nodesOf(g)
    .filter((n) => {
      const p = at(n);
      return p.x >= 0 && p.y >= 0 && p.x <= VIEW.W && p.y <= VIEW.H;
    })
    .map((n) => n.id);
  const info = Mn.buildBarInfo(g, lc, U.B, cand.length, visIds);
  const cnt = cand.length
    ? `光っている地点 ${cand.length} か所${off ? `（画面の外 ${off}）` : ''}${off ? ' <button class="link" data-bfit>候補をすべて見る</button>' : ''}`
    : A.esc(info.zeroWhy);
  const hint = linePair && U.B.from ? '始点を押すと選び直し ・ ' : '';
  return `<div class="gspick"><div class="tx"><b>${A.esc(what)}</b>${info.note ? `<div class="small">${A.esc(info.note)}</div>` : ''}<div class="small">${hint}${cnt}</div></div><button class="btn small" data-bquit>やめる</button></div>`;
}
function bindBuildBar(root = document) {
  root.querySelector('[data-bquit]')?.addEventListener('click', exitBuild);
  root.querySelector('[data-bfit]')?.addEventListener('click', () => {
    const g = G();
    const ids = [...candidates(g, learningNow()).keys()];
    if (!ids.length) return;
    fitView(g, bboxOf(ids.map((id) => Gm.nodeOf(g, id))), 0.12, Gm.isJapan(g) ? 8 : 90);
    afterMove();
  });
}
export function renderBuildBarInto(sb) {
  sb.innerHTML = buildBarHtml(G());
  bindBuildBar(sb);
}
export function costRowHtml(q, g = G(), lc = learningNow()) {
  const price = q.yen > 0 ? `${A.num(q.cost)} コイン ＋ ${yenShort(q.yen)}` : `${A.num(q.cost)} コイン`;
  const pctDisc = q.disc > 0.004 && q.discKey ? Math.round(q.disc * 100) : 0;
  let discHtml = '';
  if (pctDisc > 0) {
    const T = lc?.tables || Gm.gridTables(null);
    const units = T.perf?.[q.discKey] || Gm.PERF[q.discKey] || [];
    discHtml = `<div class="gsdisc small">定着で −${pctDisc}%（${A.esc(Gm.GATE_NAMES[q.discKey] || q.discKey)}の単元）</div>${unitButtons(units)}`;
  }
  return `<div class="gscost"><b>${price}</b> ・ 工期 ${q.hours != null ? `ゲームの ${q.hours}時間${Mn.realText(q.hours)}` : 'すぐ'}</div>${discHtml}`;
}
export function yenPayHtml(q, g = G(), lc = learningNow(), btnLabel = '建設する') {
  if (!(q.yen > 0) || Gm.canSpend(g, q.yen).ok) return `<button class="btn primary gwide" data-bgo="yen">${btnLabel}</button>`;
  const yb = Gm.canBuildYen(g, lc, q.yen, q.cost);
  const bal = balance();
  const subCoinOk = bal >= yb.subTotal;
  const bondBtn = yb.bondOk ? `<button class="btn primary gwide" data-bgo="bond">社債で借りて建てる<small>（上限まであと ${yenShort(yb.bondAvail)}）</small></button>` : '';
  const subBtn = subCoinOk ? `<button class="btn gwide" data-bgo="sub">コインで肩代わり<small>（＋${A.num(yb.subExtra)} コイン）</small></button>` : '';
  let note = '';
  if (!yb.bondOk && !subCoinOk) {
    note = `<p class="warn small">${yb.blocked ? '' : `${A.esc(yb.bondWhy)}。`}コインで肩代わりするには合計 ${A.num(yb.subTotal)} コイン必要（あと ${A.num(yb.subTotal - bal)} コイン）</p>`;
  } else if (!yb.bondOk && !yb.blocked) {
    note = `<p class="small">${A.esc(yb.bondWhy)}</p>`;
  }
  return `<div class="gyenpay"><p class="small gneg">${yb.blocked ? A.esc(yb.why) : `円があと <b>${yenShort(yb.short)}</b> 足りない`}</p>${bondBtn}${subBtn}${note}</div>`;
}
function yenPaySheet(q, what, doBuild, kind) {
  const g = G(), lc = learningNow();
  sheet(
    `<h2>${A.esc(what)}</h2>
    ${costRowHtml(q, g, lc)}
    <p class="small">残高 ${coinText(balance())} ・ 収益 ${yenShort(g.yen)}</p>
    ${yenPayHtml(q, g, lc, '工事を始める')}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-bgo]', 'click', (e) => pay(q, what, doBuild, null, kind, e.currentTarget.dataset.bgo));
    },
  );
}
export const hazardText = (hs, short = false) => (hs.length ? hs.map((h) => `${hazIcon(h)}${short ? HAZ_SHORT[h] : Gm.HAZARD[h].name}`).join('・') : 'なし'); // 1.6.5：地図の対策の印と同じ絵を添える
const HAZ_SHORT = { thunder: '雷', coast: '塩害', snow: '雪', anchor: '錨・漁具' };
// 1.10.1 石炭の運び代（燃料費の倍率。日本列島だけ）
const haulText = (g, siteId) => {
  if (!Gm.isJapan(g)) return '';
  const h = Gm.fuelHaul(g, siteId);
  return `燃料費 ×${h.k.toFixed(2)}${h.reason ? `（${h.reason}）` : ''}`;
};
export const haulShort = (g, siteId) => (Gm.isJapan(g) ? `×${Gm.fuelHaul(g, siteId).k.toFixed(2)}` : '');
// 下シートに出す建設カード（見出し・大きさ・値段と工期・注意・性能を畳む・「建設する」）
function drawBuildCard() {
  if (sheetMode === 'bcard' || U.B) syncSheet(true);
}
// 1.52.0 炉型の 1 行の説明
const RX_LINE = {
  bwr: '炉で作った蒸気を、そのままタービンへ送る。タービン側も検査に手間がかかる',
  pwr: '炉の熱を蒸気発生器で別の水へ渡す。装置が増えるが、タービン側はきれい',
  gcr: '黒鉛の中の天然ウランを、炭酸ガスで冷やす。大きくしにくい',
};
// 1.69.0 コンバインドサイクル：ガスタービンの級と軸の組み方
const ccOpen = (g, lc, k) => !!Gm.CC_CLASSES[k] && (k === 't11' || !Gm.techCheck(g, lc, { gt: k }, false));
const AX_LINE = {
  single: 'ガスタービン・蒸気タービン・発電機を 1 本の軸につなぎ、同じものを何台も並べる。1 台ずつ止められるので、出力を下げるときは台数を減らす',
  multi: '何台ものガスタービンの蒸気を、1 台の大きな蒸気タービンに集める。全力のときの効率は割合で 1.5% 高い。台数を減らすと蒸気側の効率が下がり、蒸気タービンが故障すると全部止まる',
};
function ccBuildHtml(g, lc, p) {
  const btns = Object.entries(Gm.CC_CLASSES).map(([k, C]) => {
    const ok = ccOpen(g, lc, k);
    return `<button type="button" class="gturbbtn${k === p.gt ? ' on' : ''}" data-bgt="${k}"${ok ? '' : ' disabled'}><b>${C.name}</b><small>1 台 ${kw(C.unit)}</small><small>建設費 ×${C.cost.toFixed(2)}</small>${ok ? '' : `<small class="gt-why">研究すると選べる</small>`}</button>`;
  }).join('');
  const n = Gm.ccUnits(p), air = Gm.airNow(g);
  const ax = Object.entries(Gm.CC_AXES).map(([k, X]) => `<button type="button" class="btn small ${k === p.ax ? 'on' : ''}" data-bax="${k}"${k === 'multi' && n < 2 ? ' disabled' : ''}>${X.name}</button>`).join('');
  return `<div class="gturbpick"><p class="small">ガスタービンの入口の温度${info('cc')}（建てたあとは変えられない）</p><div class="gturbgrid gccgrid">${btns}</div>
    <p class="small">軸の組み方</p><div class="gseg">${ax}</div><p class="small">${AX_LINE[p.ax]}${n < 2 ? '。多軸型は、ガスタービンが 2 台以上のときだけ' : ''}</p>
    <p class="small"><b>${kw(Gm.ccClass(p).unit)} × ${n} 台</b>。いまの気温 ${air.toFixed(0)} ℃ で出せるのは ${kw(p.kw * Gm.ccTempK(air))}（暑いほど下がる）</p></div>`;
}
export function renderBuildCardInto(sb) {
  const g = G(), lc = learningNow();
  let title = '', ctrl = '', price = '', notes = '', optsHtml = '', perf = '';
  let q = null, what = '', doBuild = null;
  const protoWarn = (qq) => (qq?.ok && qq.proto ? '<div class="gswarn">試作：次の時代の設備を先取り。建設費3倍・故障率3倍・効率は下限から</div>' : '');
  const perfSec = (inner) => (inner ? `<details class="gdsec gsperf"${buildPerfOpen ? ' open' : ''}><summary>性能を見る</summary><div class="in">${inner}</div></details>` : '');
  if (U.B.kind === 'plant') {
    const D = Gm.PLANTS[U.B.type];
    const sizes = D.sizes.filter((z) => Gm.eraStatus(g, Math.max(D.era, z[2]?.era || 0), 0, lc) !== 'no');
    U.B.gov ||= { mode: 'free', droop: 0.05 };
    const isHydro = Gm.isHydroType(U.B.type);
    if (isHydro && (!Gm.turbineAllowed(U.B.type, U.B.turb) || !Gm.turbOpenState(g, lc, U.B.turb).ok)) U.B.turb = Gm.defaultOpenTurbine(g, lc, U.B.type, Gm.nodeOf(g, U.B.site));
    // 1.52.0 炉型：自分で選ぶまでは、地点の史実の型（入らない大きさなら沸騰水型）
    const isNuc = U.B.type === 'nuclear', nucNode = isNuc ? Gm.nodeOf(g, U.B.site) : null;
    if (isNuc && !(U.B.rxPick && Gm.rxFits(U.B.rx, U.B.size))) U.B.rx = Gm.defaultRx(nucNode, U.B.size);
    // 1.69.0 コンバインドサイクル：自分で選ぶまでは、研究したいちばん新しい級・一軸型
    const isCC = U.B.type === 'ccFire';
    if (isCC) {
      if (!U.B.gtPick || !ccOpen(g, lc, U.B.gt)) U.B.gt = Object.keys(Gm.CC_CLASSES).filter((k) => ccOpen(g, lc, k)).pop() || 't11';
      U.B.ax ||= 'single';
    }
    // 1.72.0 地熱：自分で選ぶまでは、シングルフラッシュと史実に近い温度
    const isGeo = U.B.type === 'geo';
    if (isGeo && U.B.gm === 'double' && Gm.techCheck(g, lc, { flash: 'double' }, false)) U.B.gm = 'single';
    // 1.82.0 洋上風力：自分で選ぶまでは、4.2 MW・直径の 7 倍
    const isOw = U.B.type === 'owind';
    if (isOw && Gm.OW_TURBS[U.B.wt]?.tech && Gm.techCheck(g, lc, { ow: Gm.OW_TURBS[U.B.wt].tech }, false)) U.B.wt = 't4';
    // 1.85.0 バイオマス：自分で選ぶまでは、地元の木・6 か月。海のない町では、輸入ペレットを選べない
    const isBio = U.B.type === 'bio';
    if (isBio && U.B.bf === 'import' && !(Gm.nodeOf(g, U.B.site).tags || []).includes('coast')) U.B.bf = 'local';
    const ccSpec = isBio ? Gm.bioSpec(U.B.bf, U.B.dm) : isOw ? Gm.owSpec(U.B.wt, U.B.sp) : isGeo ? Gm.geoSpec(U.B.site, U.B.gm, U.B.gT) : isCC ? { gt: U.B.gt, ax: Gm.ccMulti({ kw: U.B.size, gt: U.B.gt, ax: U.B.ax }) ? 'multi' : 'single' } : U.B.type === 'bess' ? Gm.bessSpec(U.B.bt, U.B.bh) : {}; // 1.76.0 電池の種類と時間
    q = Gm.quotePlant(g, lc, { type: U.B.type, kw: U.B.size, site: U.B.site, hz: U.B.hz, turb: U.B.turb, rx: U.B.rx, ...ccSpec });
    const asP = { type: U.B.type, proto: q.proto, ...(isNuc ? { rx: U.B.rx } : {}), ...(isCC || isBio ? { kw: U.B.size, ...ccSpec } : {}) };
    const pct1 = (x) => (x * 100).toFixed(1).replace(/\.0$/, '');
    const isV = Gm.isInv(U.B.type), isBat = U.B.type === 'bess'; // 1.54.0・1.56.0
    const eff = isBat
      ? '余った電気をためて、足りない時間に出す。燃料も起動もいらない'
      : isV
      ? '燃料も起動もいらない。いつも先に使う'
      : D.coal
      ? `熱効率 ${pct1(Gm.plantLo(asP))}〜${pct1(Gm.plantTop(asP))}%（いま ${(Gm.plantEff(asP, lc, g) * 100).toFixed(1)}%）・起動 ${Gm.dssOn(g, { type: U.B.type }) ? `${Math.ceil(D.start / 3)}〜${D.start}` : D.start}時間・最低出力 ${pct(isCC ? Gm.plantMin(asP) : D.min)}${U.B.type === 'nuclear' ? `・定期検査 1年に1回 ${Gm.nucInspDays(asP)}日停止${Mn.realText(Gm.nucInspDays(asP) * 24)}（修理費なし）` : ''}`
      : isGeo
        ? '燃料なし。天気にも季節にも左右されず、昼も夜も同じ出力で動く。井戸の蒸気は、使ううちに少しずつ減る'
      : U.B.type === 'ror'
        ? '燃料なし。出力は川の流量しだい（春 1.3・夏 1.0・秋 0.9・冬 0.6）'
        : U.B.type === 'dam'
          ? '燃料なし。大きなダムに 20 日分の水をためて使う（池＝出力の 480 時間分）'
          : U.B.type === 'pumped'
            ? `池＝出力の ${Gm.PUMPED_HOURS} 時間分・往復効率 ${(Gm.pumpedEff({ proto: q.proto }, lc, g) * 100).toFixed(0)}%（66〜72%）。夜や余剰でくみ上げ昼に出す（流量に左右されない）`
            : '燃料なし。1日分の水をためて、時間をずらして使う（池＝出力の6時間分）';
    const fk = D.fuel || 'coal';
    const haul = isBio ? '' : D.coal ? (Gm.FUELS[fk]?.haul ? haulText(g, U.B.site) : `${Gm.FUELS[fk]?.name || ''}：運び代 ×1.0${D.at === 'coast' ? '（海沿い・タンカーで直接）' : ''}`) : '';
    title = `${A.esc(Gm.nodeOf(g, U.B.site).name)}に<br>${isBat ? Gm.BESS_KINDS[ccSpec.bt].name : D.name}`;
    let turbCtrl = '';
    if (isHydro) {
      const sp = Gm.hydroSpec(g, { type: U.B.type, kw: U.B.size, site: U.B.site, hz: q.freq || U.B.hz || g.hz || 50, turb: U.B.turb });
      let picker = '';
      if (U.B.type === 'pumped') {
        picker = '<p class="small">水車：<b>ポンプ水車（フランシス形）</b></p>';
      } else {
        const choices = Gm.turbineChoices(U.B.type);
        const fits = choices.filter((tk) => Gm.turbOff(tk, sp.H) === 0);
        const fitLine = fits.length
          ? `この地点の有効落差 ${sp.H} m${sp.hTag ? `（${sp.hTag}）` : ''}。合う水車：${fits.map((tk) => Gm.TURBINES[tk].short).join('・')}`
          : `この地点の有効落差 ${sp.H} m${sp.hTag ? `（${sp.hTag}）` : ''}。合う水車なし（いちばん近いのは ${Gm.TURBINES[sp.recTurb]?.short || ''}）`;
        const btns = choices.map((tk) => {
          const T = Gm.TURBINES[tk];
          const st = Gm.turbOpenState(g, lc, tk);
          const on = tk === U.B.turb && st.ok;
          const rng = `合う落差 ${T.lo}〜${T.hi} m${tk === 'diag' ? '（目安）' : ''}`;
          return `<button type="button" class="gturbbtn${on ? ' on' : ''}" data-bturb="${tk}"${st.ok ? '' : ' disabled'}>${turbIconSvg(tk)}<b>${T.short}</b><small>${rng}</small>${st.ok ? '' : `<small class="gt-why">${A.esc(st.why)}</small>`}</button>`;
        }).join('');
        picker = `<p class="small">${A.esc(fitLine)}</p><div class="gturbgrid">${btns}</div>`;
      }
      const rpmLine = `${sp.hLabel} ${sp.H} m${sp.hTag ? `（${sp.hTag}）` : ''}・1 台 ${kw(sp.pUnit)}（${sp.units}台） → 回転数 <b>${Math.round(sp.rpm)} rpm</b>（${sp.poles} 極）・比速度 <b>${sp.ns.toFixed(1)}</b>（この水車の上限 ${sp.nsLim.toFixed(1)}）${sp.histRpmText ? `・史実では ${A.esc(sp.histRpmText)} rpm` : ''}`;
      const basisLine = sp.histTurb ? `史実では ${Gm.TURBINES[sp.histTurb]?.name || sp.histTurb}` : '落差からの目安（史実の記録なし）';
      const nextNote = U.B.type !== 'pumped' ? '<p class="small">落差に合わない水車は効率が下がる。高すぎる落差ではキャビテーションで故障しやすい</p>' : '';
      turbCtrl = `<div class="gturbpick">${picker}<p class="small">${rpmLine}</p>${sp.warn ? `<p class="small warn">${A.esc(sp.warn)}</p>` : ''}<p class="small">${A.esc(basisLine)}</p>${nextNote}</div>`;
    }
    if (isNuc) {
      const btns = Object.entries(Gm.REACTORS).map(([k, R]) => {
        const ok = Gm.rxFits(k, U.B.size);
        return `<button type="button" class="gturbbtn${k === U.B.rx ? ' on' : ''}" data-brx="${k}"${ok ? '' : ' disabled'}>${rxIconSvg(k)}<b>${R.short}</b><small>建設費 ×${R.cost.toFixed(2)}</small><small>定検 ${R.insp} 日</small>${ok ? '' : `<small class="gt-why">${R.maxKw / 10000} 万 kW まで</small>`}</button>`;
      }).join('');
      turbCtrl = `<div class="gturbpick"><p class="small">炉型${info('reactor')}（建てたあとは変えられない）</p><div class="gturbgrid grxgrid">${btns}</div><p class="small">${RX_LINE[U.B.rx]}</p>${nucNode?.hRx ? `<p class="small">史実では ${Gm.REACTORS[nucNode.hRx].short}（${nucNode.year} 年）</p>` : ''}</div>`;
    }
    if (isCC) turbCtrl = ccBuildHtml(g, lc, asP);
    if (isBio) turbCtrl = bioBuildHtml(g, lc, U.B.site, U.B.size, ccSpec);
    if (isGeo) turbCtrl = geoBuildHtml(g, lc, U.B.site, U.B.size, ccSpec);
    if (isBat) turbCtrl = bessBuildHtml(g, U.B.size, ccSpec);
    else if (isOw) turbCtrl = owBuildHtml(g, lc, U.B.site, U.B.size, ccSpec);
    else if (isV) turbCtrl = vreBuildHtml(g, U.B.type, U.B.site, U.B.size);
    ctrl = `<div class="gseg gsizes">${sizes.map((z) => `<button class="btn small ${z[0] === U.B.size ? 'on' : ''}" data-bsize="${z[0]}">${kw(z[0])}</button>`).join('')}</div>${turbCtrl}`;
    if (q.hz === true) {
      price = '<p class="small">この網には、まだ交流の発電機がありません。先に周波数を決めます（この網の周波数になります）。</p><button class="btn primary gwide" data-hz>周波数を選ぶ</button>';
    } else {
      const freqLine = q.freq ? `<p class="small">周波数 <b>${q.freq} Hz</b>（${q.newHz ? 'この網で初めて決める。あとから変えられない' : 'つながっている網の周波数'}）${q.newHz ? ' <button class="btn small" data-hz>選び直す</button>' : ''}</p>` : '';
      price = `${freqLine}${q.ok ? costRowHtml(q) : whyHtml(q)}`;
    }
    const minOver = Gm.minOverDmax(U.B.type, U.B.size, Gm.gridDmax(g, lc), isCC ? Gm.plantMin(asP) : undefined);
    const dualHint = Gm.modeOf(g) === 'history' && Gm.isJapan(g) && Gm.DUAL_HZ.sites.includes(U.B.site) && Gm.DUAL_HZ.types.includes(U.B.type) && Gm.eraStatus(g, Gm.DUAL_HZ.era, 0, lc) !== 'no' && !Gm.gateCheck(lc, Gm.DUAL_HZ.gates, false)
      ? '<p class="small">建てたあと、発電所の詳細から両サイクルにできる</p>'
      : '';
    if (D.ac && !isV && lc.gate.freq && q.hz !== true) {
      const fUnits = (lc.tables || Gm.gridTables(null)).gate.freq || Gm.GATES.freq;
      const pv = Gm.govPreview(g, lc, { ...ccSpec, site: U.B.site, type: U.B.type, kw: U.B.size, hz: q.freq || U.B.hz || 50, gov: Gm.govFixWhy(U.B.type) ? { mode: 'limit', droop: 0.05 } : U.B.gov });
      const kCmp = `網の系統定数 K：${kw(pv.kBefore)}/Hz → 選ぶと <b>${kw(pv.kAfter)}/Hz</b>`;
      const dCmp = `いちばん大きい 1 台が外れたときの周波数の落ち込み：${Gm.govDropTxt(pv.dropBefore, pv.f0)} → <b class="${pv.dropAfter > Gm.FREQ.shed1 ? 'gneg' : ''}">${Gm.govDropTxt(pv.dropAfter, pv.f0)}</b>（負荷遮断の 1 段目は 0.8 Hz）`;
      if (Gm.govFixWhy(U.B.type)) {
        optsHtml = `<details class="gopts ggov"${U.B._optOpen ? ' open' : ''}><summary>詳しく（調速機：負荷制限に固定）</summary><div class="in">
          <p class="small">${A.esc(Gm.govFixWhy(U.B.type))}（ガバナに加わらない・故障率 ×0.9）。</p>
          <p class="small">${kCmp}<br>${dCmp}</p>
          ${unitButtons(fUnits)}
        </div></details>`;
      } else {
        const isLim = U.B.gov.mode === 'limit';
        const govLabel = isLim ? '負荷制限' : `ガバナフリー・${Math.round(U.B.gov.droop * 100)}%`;
        const effLine = isLim
          ? `ガバナに加わらない。${D.coal ? '燃料費 −2% ・ ' : ''}故障率 ×0.9`
          : `調定率が小さいほど同じ周波数のずれで多く出力を変える（故障率 3% ×1.1・4% ×1.05・5% ×1）`;
        optsHtml = `<details class="gopts ggov"${U.B._optOpen ? ' open' : ''}><summary>詳しく（調速機：${govLabel}）</summary><div class="in">
          <p class="small">運転（費用なし・建てたあとも詳細から変えられる）</p>
          <div class="gseg">${[['free', 'ガバナフリー'], ['limit', '負荷制限']].map(([m, lb]) => `<button class="btn small ${U.B.gov.mode === m ? 'on' : ''}" data-bgovm="${m}">${lb}</button>`).join('')}</div>
          <p class="small">速度調定率</p>
          <div class="gseg">${Gm.GOV_DROOPS.map((d) => `<button class="btn small ${U.B.gov.droop === d ? 'on' : ''}" data-bgovd="${d}" ${isLim ? 'disabled' : ''}>${Math.round(d * 100)}%</button>`).join('')}</div>
          <p class="small">${effLine}</p>
          <p class="small ggovcmp">${kCmp}<br>${dCmp}</p>
          ${unitButtons(fUnits)}
        </div></details>`;
      }
    }
    let riverLine = '';
    if (['ror', 'pond', 'dam'].includes(U.B.type)) {
      const reg = Gm.flowRegionOf(g, U.B.site);
      const fk = Gm.flowDayK(g, reg, g.t) * Gm.flowDroughtK(g, g.t);
      riverLine = `<p class="small">今日の川の水（${A.esc(Gm.FLOW_REGION_NAME[reg])}）：<b>${Math.round(fk * 100)}%</b>（${A.esc(Gm.flowState(fk))}${g.flow?.[reg]?.rain ? '・雨' : ''}）</p>`;
    }
    notes = `${riverLine}${protoWarn(q)}${minOver ? `<div class="gswarn">最低出力 ${kw(minOver.minKw)} が、いまの需要の上限 ${kw(minOver.dmax)} を上回る。需要が増えるまでは、出した電気の一部を捨てることになる（保守費はかかる）</div>` : ''}${dualHint}`;
    const cbPre = D.ac && q.ok ? cbPreviewHtml(g, { plant: { id: 'new', type: U.B.type, kw: U.B.size, site: U.B.site, hz: q.freq || U.B.hz || g.hz || 50, readyAt: 0 } }) : ''; // 1.63.0
    notes += cbPre;
    perf = `<p class="small">${eff} ・ ${D.bs ? 'ブラックスタートできる' : 'ブラックスタートできない'}</p>${haul ? `<p class="small">${A.esc(haul)}</p>` : ''}`;
    what = `${D.short} ${kw(U.B.size)}`;
    doBuild = () => Gm.buildPlant(g, lc, { type: U.B.type, kw: U.B.size, site: U.B.site, hz: U.B.hz, gov: U.B.gov, turb: U.B.turb, rx: U.B.rx, ...ccSpec });
  } else if (U.B.kind === 'line') {
    const K = Gm.LINES[U.B.lk];
    if (U.B.lk === 'ac500' && U.B.run275 == null) U.B.run275 = !lc.blueprint?.line500 && !!lc.blueprint?.line275;
    const run275 = U.B.lk === 'ac500' && !!U.B.run275;
    const kvW = run275 ? 275 : K.kv;
    if (U.B.wire && !(kvW >= Gm.WIRE_KV && Gm.wireList(kvW).includes(U.B.wire))) U.B.wire = null; // 1.60.0
    // 1.61.0 地中：この線で選べる形だけ残す（海をこえる線は建設の見積もりで分かる）
    const kmU = Gm.routeInfo(g, U.B.from, U.B.to, U.B.route).km;
    const qSea = Gm.quoteLine(g, lc, { a: U.B.from, b: U.B.to, kind: U.B.lk, route: U.B.route, opts: {}, run275 });
    const ugM = Gm.ugModes(g, lc, { a: U.B.from, b: U.B.to, kind: U.B.lk, run275, km: kmU, sea: !!qSea.sea || qSea.seaKm != null || qSea.cableKm > 0 });
    if (U.B.ug && !ugM.includes(U.B.ug)) U.B.ug = U.B.ug === 'town' && ugM.includes('all') ? 'all' : null;
    if (U.B.ug) U.B.wire = null;
    if (!U.B.ug && !(qSea.cableKm > 0)) delete U.B.opts.reactor;
    if (U.B.ug === 'all') for (const o of Object.keys(U.B.opts)) if (Gm.LINE_OPTS[o]?.hazard || o === 'petersen') delete U.B.opts[o];
    q = Gm.quoteLine(g, lc, { a: U.B.from, b: U.B.to, kind: U.B.lk, route: U.B.route, opts: U.B.opts, run275, wire: U.B.wire, ug: U.B.ug });
    for (const k of Object.keys(U.B.opts)) {
      if (U.B.opts[k] && Gm.LINE_OPTS[k]?.cableOnly && !q.ok) {
        const q0 = Gm.quoteLine(g, lc, { a: U.B.from, b: U.B.to, kind: U.B.lk, route: U.B.route, opts: { ...U.B.opts, [k]: false }, run275 });
        if (!(q0.cableKm > 0) && !U.B.ug) {
          delete U.B.opts[k];
          q = q0;
        }
      }
    }
    const r = { direct: Gm.routeInfo(g, U.B.from, U.B.to, 'direct'), detour: Gm.routeInfo(g, U.B.from, U.B.to, 'detour') };
    if (q.seaKm != null || q.cableKm > 0) for (const k of ['direct', 'detour']) if (!r[k].hazards.includes('coast')) r[k].hazards = [...r[k].hazards, 'coast'];
    if (q.cableKm > 0) for (const k of ['direct', 'detour']) if (!r[k].hazards.includes('anchor')) r[k].hazards = [...r[k].hazards, 'anchor'];
    const capNow = Gm.lineCap({ kind: U.B.lk, runKv: run275 ? 275 : null, wire: U.B.wire });
    const lossFull = Gm.lineLoss(U.B.lk, r[U.B.route].km, 1, capNow, 0, run275 ? 275 : null, U.B.wire) / capNow;
    const wireHtml = wireBuildHtml(g, lc, { kind: U.B.lk, runKv: run275 ? 275 : null, km: r[U.B.route].km, wire: U.B.wire || 'cu', cableKm: q.cableKm || q.ugKm || 0, open: !!U.B.wireOpen })
      + ugBuildHtml(g, lc, { a: U.B.from, b: U.B.to, kind: U.B.lk, run275, km: kmU, modes: ugM, sel: U.B.ug, hz: q.cableHz || g.hz || 50, hazards: r[U.B.route].hazards, reactor: !!U.B.opts.reactor, open: !!U.B.ugOpen });
    const opts = K.dc ? '' : Object.entries(Gm.LINE_OPTS).filter(([k0, O]) => (!O.era || Gm.eraStatus(g, O.era, 0, lc) === 'ok') && (O.cableOnly ? q.cableKm > 0 || (k0 === 'reactor' && U.B.ug) : !(U.B.ug === 'all' && (O.hazard || k0 === 'petersen'))) && (!O.minKv || (run275 ? 275 : K.kv) >= O.minKv)).map(([k, O]) => `<label class="row"><input type="checkbox" data-bopt="${k}" ${U.B.opts[k] ? 'checked' : ''}><span>${optIcon(k)}${O.name}<small>${optDesc(k, O)}（費用 +${Math.round(Gm.optCostK(k) * 100)}%）</small></span></label>`).join('');
    const mode500 = U.B.lk === 'ac500'
      ? `<div class="gseg">${[[false, '500 kV で使う'], [true, '500 kV 設計・275 kV で使う']].map(([v, lb]) => `<button class="btn small ${run275 === v ? 'on' : ''}" data-brun275="${v ? '1' : '0'}">${lb}</button>`).join('')}</div>${run275 ? `<p class="small">500 kV の設計図がなくても建てられる。あとで線の費用の ${Math.round(Gm.UP500_COST_K * 10)} 割・工期 ${Gm.UP500_HOURS_DIV} 分の 1 で 500 kV に上げられる（工事の間も 275 kV で動く）</p>` : ''}`
      : '';
    const cutYr = q.cableKm > 0 ? Gm.cableCutRate({ cableKm: q.cableKm, opts: U.B.opts }) * Gm.YEAR_DAYS : 0;
    const cableNote = q.ok && q.cableKm > 0
      ? `<p class="small gstrait">海底ケーブル <b>${q.cableKm.toFixed(1)} km</b>（海の上は 1 km あたり陸の ${Gm.CABLE_K} 倍の費用）。充電電流で、送れる量は <b>${kw(q.cableCapNoRe)}</b>（定格の ${Math.round((q.cableCapNoRe / capNow) * 100)}%・${q.cableHz} Hz・Lc ${q.cableLc.toFixed(0)} km）。分路リアクトルを付けると <b>${kw(q.cableCapWithRe)}</b>（${Math.round((q.cableCapWithRe / capNow) * 100)}%）。${U.B.opts.reactor ? 'いま分路リアクトルを付けている。' : ''}</p>
        <p class="small">海底ケーブルは錨や漁具で傷つくことがある（1 年に ${cutYr.toFixed(1)} 回ほど${U.B.opts.bury ? '・埋設と外装で半分' : ''}）。止まると ${Gm.CABLE_CUT_DAYS} 日。2 回線にしておくと片方で送れる。</p>`
      : '';
    const straitNote = q.ok && q.hop
      ? `<p class="small gstrait">島づたいの長い径間で四国へ渡る（最長径間 ${Math.round(q.hop.spanKm * 1000).toLocaleString('ja-JP')} m。海の上は目安 ${q.seaKm.toFixed(1)} km で陸の ${Gm.STRAIT_K} 倍の費用）・海沿いの危険（塩害）が付く</p>`
      : q.ok && q.seaKm != null
        ? `<p class="small gstrait">海峡を渡る線：海の上 <b>${q.seaKm.toFixed(1)} km</b>（高い鉄塔で渡る。海の上は 1 km あたり陸の ${Gm.STRAIT_K} 倍の費用）・海沿いの危険（塩害）が付く。周波数が違えば、つないだ瞬間に脱調して切れる</p>`
        : '';
    title = `${A.esc(Gm.nodeOf(g, U.B.from).name)} 〜 ${A.esc(Gm.nodeOf(g, U.B.to).name)}<br><small>${run275 ? '交流 500 kV（275 kV で使用中）' : K.name}</small>`;
    ctrl = `${mode500}<div class="gseg groute">${['direct', 'detour'].map((k) => `<button class="btn small ${U.B.route === k ? 'on' : ''}" data-broute="${k}">${k === 'direct' ? 'まっすぐ' : '回り道'}<small>${r[k].km.toFixed(1)} km ・ 危険：${hazardText(r[k].hazards)}</small></button>`).join('')}</div>`;
    price = q.ok ? costRowHtml(q) : whyHtml(q);
    notes = `${protoWarn(q)}${q.ok && q.hzDiff ? `<p class="gwarnhz">${A.esc(q.warn)}</p>` : ''}${q.ok && q.loop ? `<p class="small gloopnote">${A.esc(Gm.LOOP_NOTE)}</p>` : ''}${q.ok && q.needSub.length ? `<div class="gswarn">建設はできますが、${q.needSub.map((x) => Gm.nodeOf(g, x).name).join('・')}に変電所（建設 → 変圧器）を建てるまで電気は流れません。</div>` : ''}`;
    optsHtml = wireHtml + (opts ? `<details class="gopts"><summary>対策（${Object.values(U.B.opts).filter(Boolean).length}）${r[U.B.route].hazards.length ? `<span class="ghaz">この区間：${hazardText(r[U.B.route].hazards, true)}</span>` : ''}</summary>${opts}</details>` : '');
    perf = `<p class="small">1回線で送れる量 ${kw(capNow)} ・ いっぱいに流すと損失 ${(lossFull * 100).toFixed(1)}%${lossFull > 0.1 ? '（<b class="gneg">大きい</b>）' : ''}${run275 ? '（太い電線なのでふつうの 275 kV より損失が小さい。あとから 500 kV に上げられる）' : ''}</p>${straitNote}${cableNote}`;
    if (q.ok && !K.dc) {
      const nl = { id: 'new', a: U.B.from, b: U.B.to, kind: U.B.lk, km: q.km, n: 1, opts: { ...U.B.opts }, readyAt: 0, cb: Gm.cbDefault(g, lc), ...(run275 ? { runKv: 275 } : {}), ...(q.ugKm > 0 ? { ugKm: q.ugKm } : q.cableKm > 0 ? { cableKm: q.cableKm } : {}), ...(q.sideA ? { sideA: q.sideA } : {}), ...(q.sideB ? { sideB: q.sideB } : {}) };
      Gm.clrSync(nl, 0);
      notes += cbPreviewHtml(g, { line: nl }); // 1.63.0
      if (Gm.cbLine(nl)) notes += busLineNote(g, q, U.B.from, U.B.to); // 1.77.0
    }
    what = `${run275 ? '交流 500 kV（275 kV で使用）' : K.short}（${(q.km || 0).toFixed(1)} km）`;
    doBuild = () => Gm.buildLine(g, lc, { a: U.B.from, b: U.B.to, kind: U.B.lk, route: U.B.route, opts: { ...U.B.opts }, run275, wire: U.B.wire, ug: U.B.ug });
  } else if (U.B.kind === 'hvdc') {
    U.B.opts ||= {};
    q = Gm.quoteHvdc(g, lc, { a: U.B.from, b: U.B.to, kw: U.B.kw, opts: U.B.opts });
    const qBase = U.B.opts.bury && !q.ok ? Gm.quoteHvdc(g, lc, { a: U.B.from, b: U.B.to, kw: U.B.kw, opts: {} }) : q;
    if (U.B.opts.bury && !q.ok && !(qBase.cableKm > 0)) {
      delete U.B.opts.bury;
      q = qBase;
    }
    const cableKm = q.cableKm ?? qBase.cableKm ?? 0;
    const buryOpt = cableKm > 0
      ? `<details class="gopts"><summary>対策（${U.B.opts.bury ? 1 : 0}）<span class="ghaz">この区間：${hazardText(['anchor'], true)}</span></summary><label class="row"><input type="checkbox" data-bopt="bury" ${U.B.opts.bury ? 'checked' : ''}><span>${optIcon('bury')}${Gm.LINE_OPTS.bury.name}<small>${optDesc('bury', Gm.LINE_OPTS.bury)}（線の費用 +20%）</small></span></label></details>`
      : '';
    const cutYr = cableKm > 0 ? Gm.cableCutRate({ cableKm, opts: U.B.opts }) * Gm.YEAR_DAYS : 0;
    title = `${A.esc(Gm.nodeOf(g, U.B.from).name)} 〜 ${A.esc(Gm.nodeOf(g, U.B.to).name)}<br><small>${Gm.HVDC.name}</small>`;
    ctrl = `<div class="gseg gsizes">${Gm.HVDC_SIZES.map((v) => `<button class="btn small ${v === U.B.kw ? 'on' : ''}" data-bhkw="${v}">${kw(v)}</button>`).join('')}</div>`;
    price = q.ok ? costRowHtml(q) : whyHtml(q);
    notes = protoWarn(q);
    optsHtml = buryOpt;
    perf = qBase.ok
      ? `<p class="small">直線 ${qBase.km.toFixed(1)} km${cableKm > 0 ? `（うち海の上 ${cableKm.toFixed(1)} km。海の線は陸の ${Gm.HVDC_CABLE_K} 倍）` : ''}。両端の交直変換所（サイリスタ・逆弧なし）と直流 250 kV の線。<b>ケーブルが長くても送れる量は減らない</b>。</p>
        <p class="small">満負荷の損失目安：変換所 2 か所 ${kw(qBase.loss.convLoss)} ＋ 直流線 ${kw(qBase.loss.lineLoss)}（効率 ${(qBase.loss.eff * 100).toFixed(1)}%）。周波数が違っても同じでも別の網なら送れる。</p>
        ${cableKm > 0 ? `<p class="small">海底ケーブルは錨や漁具で傷つくことがある（1 年に ${cutYr.toFixed(1)} 回ほど${U.B.opts.bury ? '・埋設と外装で半分' : ''}）。止まると ${Gm.CABLE_CUT_DAYS} 日。2 本建てておくと片方で送れる。</p>` : ''}
        ${Gm.isHokuhon(U.B.from, U.B.to) ? '<p class="small gfact">史実の線路は約 167 km（うちケーブル約 43 km）。</p>' : ''}`
      : '';
    what = `${Gm.HVDC.short} ${kw(U.B.kw)}（${(qBase.km || 0).toFixed(1)} km）`;
    doBuild = () => Gm.buildHvdc(g, lc, { a: U.B.from, b: U.B.to, kw: U.B.kw, opts: { ...(U.B.opts || {}) } });
  } else if (U.B.kind === 'conv') {
    const D = Gm.CONVS[U.B.type];
    q = Gm.quoteConv(g, lc, { type: U.B.type, kw: U.B.kw, town: U.B.town });
    const effNow = (Gm.convEff({ type: U.B.type, proto: q.proto }, lc, g) * 100).toFixed(1);
    title = `${A.esc(Gm.nodeOf(g, U.B.town).name)}に<br>${D.name}`;
    ctrl = `<div class="gseg gsizes">${Gm.CONV_SIZES.map((v) => `<button class="btn small ${v === U.B.kw ? 'on' : ''}" data-bckw="${v}">${kw(v)}</button>`).join('')}</div>`;
    price = q.ok ? costRowHtml(q) : whyHtml(q);
    notes = protoWarn(q);
    perf = `<p class="small">交流を電鉄用の${Gm.tramVolt(g)}に変える。効率 ${(D.eff[0] * 100).toFixed(0)}〜${(D.eff[1] * 100).toFixed(0)}%（いま ${effNow}%）。電鉄の需要は変換所の容量までしか届かず、変換の損失が交流側に足される。${U.B.type === 'mercury' ? '回転部分がなく保守が楽だが、まれに逆弧が起きる。' : '回る機械なので故障がある。'}</p>`;
    what = `${D.short} ${kw(U.B.kw)}`;
    doBuild = () => Gm.buildConv(g, lc, { type: U.B.type, kw: U.B.kw, town: U.B.town });
  } else if (U.B.kind === 'fc') {
    const D = Gm.FCS[U.B.type];
    q = Gm.quoteFc(g, lc, { type: U.B.type, kw: U.B.kw, site: U.B.site });
    const effNow = (Gm.fcEff({ type: U.B.type, proto: q.proto }) * 100).toFixed(1);
    title = `${A.esc(Gm.nodeOf(g, U.B.site).name)}に<br>${D.name}`;
    ctrl = `<div class="gseg gsizes">${Gm.FC_SIZES.map((v) => `<button class="btn small ${v === U.B.kw ? 'on' : ''}" data-bfckw="${v}">${kw(v)}</button>`).join('')}</div>`;
    price = q.ok ? costRowHtml(q) : whyHtml(q);
    notes = `${protoWarn(q)}${q.ok && q.needBothLines ? '<div class="gswarn">建設はできますが、50 Hz 側と 60 Hz 側の両方の網の線をつなぐまで電気は送れません。</div>' : ''}`;
    perf = `<p class="small">50 Hz と 60 Hz の網を直流でつなぐ（AC→DC→AC）。効率 ${(D.eff * 100).toFixed(0)}%（いま ${effNow}%）。困った網への自動応援と、つまみでの計画送電ができ、予備力の目標も減る。${D.arcBack ? '水銀整流器のため、重負荷で逆弧が起きることがある。' : 'サイリスタバルブのため逆弧が起きず、効率も高い。'}</p>`;
    what = `${D.short} ${kw(U.B.kw)}`;
    doBuild = () => Gm.buildFc(g, lc, { type: U.B.type, kw: U.B.kw, site: U.B.site });
  } else if (U.B.kind === 'ctrl' || U.B.kind === 'link') {
    // 1.15.0 給電指令所・マイクロ波の回線（gridctrlui.js）
    ({ q, title, price, notes, perf, what, doBuild } = (U.B.kind === 'ctrl' ? Cu.ctrlBuildCard : Cu.linkBuildCard)(g, lc, { costRowHtml }));
  } else if (U.B.kind === 'lab') {
    q = Gm.quoteLab(g, lc, { site: U.B.site });
    title = `${A.esc(Gm.nodeOf(g, U.B.site).name)}に<br>${Gm.labName(g.era)}`;
    price = q.ok ? costRowHtml(q) : whyHtml(q);
    perf = `<p class="small">同時に研究できる枠が 1 つ増える（いまの研究枠：${Gm.researchSlots(g)}枠・研究所 ${(g.labs || []).length}／${Gm.LAB.max}）。完成すると技術の研究・性能の上乗せ・指令所の段を並行して進められる。</p>`;
    what = `${Gm.labName(g.era)}（${Gm.nodeOf(g, U.B.site).name}）`;
    doBuild = () => Gm.buildLab(g, lc, { site: U.B.site });
  } else {
    U.B.opts ||= {};
    const subSizes = Gm.SUB_SIZES.filter((m) => Gm.eraStatus(g, Gm.subSizeEra(m), 0, lc) !== 'no');
    if (!subSizes.includes(U.B.mva)) U.B.mva = subSizes[0];
    const availRelays = Object.entries(Gm.SUB_OPTS).filter(([, O]) => O.kind !== 'tap' && Gm.eraStatus(g, O.era, 0, lc) === 'ok');
    for (const [k] of Object.entries(U.B.opts)) {
      if (U.B.opts[k] && (!Gm.SUB_OPTS[k] || Gm.SUB_OPTS[k].kind === 'tap' || Gm.eraStatus(g, Gm.SUB_OPTS[k].era, 0, lc) !== 'ok' || !lc.gate.prot)) delete U.B.opts[k];
    }
    q = Gm.quoteSub(g, lc, { town: U.B.town, mva: U.B.mva, opts: U.B.opts });
    title = `${A.esc(Gm.nodeOf(g, U.B.town).name)}に<br>変圧器（変電所）`;
    ctrl = `<div class="gseg gsizes">${subSizes.map((m) => `<button class="btn small ${m === U.B.mva ? 'on' : ''}" data-bmva="${m}">${m} MVA</button>`).join('')}</div>`;
    price = q.ok ? costRowHtml(q) : whyHtml(q);
    notes = protoWarn(q);
    if (availRelays.length) {
      const protUnits = [...new Set([...((lc.tables || Gm.gridTables(null)).gate.prot || Gm.GATES.prot), ...((lc.tables || Gm.gridTables(null)).gate.tr || Gm.GATES.tr)])];
      const info = Gm.subRelayInfo({ opts: U.B.opts });
      if (!lc.gate.prot) {
        optsHtml = `<details class="gopts gsubopts"${U.B._optOpen ? ' open' : ''}><summary>詳しく（保護リレー：過電流リレーのみ）</summary><div class="in">
          <p class="small">単元「保護継電方式」で 1 問正解すると、比率差動・ブッフホルツなどの保護リレーを選べます。</p>
          ${unitButtons(protUnits)}
        </div></details>`;
      } else {
        const relayChecks = availRelays
          .filter(([, O]) => O.kind === 'relay')
          .map(([k, O]) => `<label class="row"><input type="checkbox" data-bopt="${k}" ${U.B.opts[k] ? 'checked' : ''}><span>${optIcon(k)}${O.name}<small>${A.esc(O.desc)}（費用 +${Math.round(O.costK * 100)}%）</small></span></label>`)
          .join('');
        const hasStatic = Gm.eraStatus(g, Gm.SUB_OPTS.staticRelay.era, 0, lc) === 'ok';
        const genHtml = hasStatic
          ? `<p class="small">リレーの世代</p><div class="gseg">
              <button class="btn small ${!U.B.opts.staticRelay ? 'on' : ''}" data-bsubgen="em">電磁形（初期値）</button>
              <button class="btn small ${U.B.opts.staticRelay ? 'on' : ''}" data-bsubgen="static">静止形（+10%）</button>
            </div><p class="small">${A.esc(Gm.SUB_OPTS.staticRelay.desc)}</p>`
          : '';
        const avg = Gm.subAvgOutage(g, lc, null, U.B.opts);
        const inrushNote = U.B.opts.diff && !U.B.opts.staticRelay
          ? '<p class="small">※ 電磁形の比率差動は、電圧をかけた時にまれ（5%）に励磁突入電流で誤って切れる（1時間・静止形で防げる）</p>'
          : '';
        optsHtml = `<details class="gopts gsubopts"${U.B._optOpen ? ' open' : ''}><summary>詳しく（保護：${A.esc(info.label)}）</summary><div class="in">
          ${relayChecks}${genHtml}
          <p class="small ggovcmp">故障 1 回あたりの止まる時間：平均 ${avg.baseHours.toFixed(1)} → <b>${avg.avgHours.toFixed(1)} 時間</b>（修理費 平均 ${Math.round(avg.avgCostMul * 100)}%）</p>
          ${inrushNote}${unitButtons(protUnits)}
        </div></details>`;
      }
    }
    perf = '<p class="small">鉄損は容量の 0.5%（いつも）、銅損は全負荷で 1.5%（負荷率の2乗）。効率がいちばん高いのは負荷率 58% のあたり。120% を超えると故障しやすい。</p>';
    what = `変圧器 ${U.B.mva} MVA`;
    doBuild = () => Gm.buildSub(g, lc, { town: U.B.town, mva: U.B.mva, opts: { ...U.B.opts } });
  }
  sb.innerHTML = `<div class="gshead"><h2>${title}</h2><button class="btn small" data-bquit>やめる</button></div>${ctrl}${price}${notes}${optsHtml}${perfSec(perf)}${q.ok ? yenPayHtml(q, g, lc, '建設する') : ''}`;
  const on = (s, ev, fn) => sb.querySelectorAll(s).forEach((x) => x.addEventListener(ev, fn));
  on('[data-bquit]', 'click', exitBuild);
  on('[data-bsize]', 'click', (e) => ((U.B.size = Number(e.currentTarget.dataset.bsize)), syncSheet(true)));
  on('[data-brx]', 'click', (e) => ((U.B.rx = e.currentTarget.dataset.brx), (U.B.rxPick = true), syncSheet(true)));
  on('[data-bgt]', 'click', (e) => ((U.B.gt = e.currentTarget.dataset.bgt), (U.B.gtPick = true), syncSheet(true))); // 1.69.0
  on('[data-bgm]', 'click', (e) => ((U.B.gm = e.currentTarget.dataset.bgm), syncSheet(true))); // 1.72.0
  on('[data-bbf]', 'click', (e) => ((U.B.bf = e.currentTarget.dataset.bbf), syncSheet(true))); // 1.85.0
  on('[data-bdm]', 'click', (e) => ((U.B.dm = Number(e.currentTarget.dataset.bdm)), syncSheet(true)));
  on('[data-bwt]', 'click', (e) => ((U.B.wt = e.currentTarget.dataset.bwt), syncSheet(true))); // 1.82.0
  on('[data-bwsp]', 'click', (e) => ((U.B.sp = Number(e.currentTarget.dataset.bwsp)), syncSheet(true)));
  on('[data-bbt]', 'click', (e) => ((U.B.bt = e.currentTarget.dataset.bbt), (U.B.bh = null), syncSheet(true))); // 1.76.0
  on('[data-bbh]', 'click', (e) => ((U.B.bh = Number(e.currentTarget.dataset.bbh)), syncSheet(true)));
  on('[data-bgeot]', 'click', (e) => ((U.B.gT = Number(e.currentTarget.dataset.bgeot)), syncSheet(true)));
  on('[data-bax]', 'click', (e) => ((U.B.ax = e.currentTarget.dataset.bax), syncSheet(true)));
  on('[data-bturb]', 'click', (e) => ((U.B.turb = e.currentTarget.dataset.bturb), syncSheet(true)));
  on('[data-bmva]', 'click', (e) => ((U.B.mva = Number(e.currentTarget.dataset.bmva)), syncSheet(true)));
  on('[data-bckw]', 'click', (e) => ((U.B.kw = Number(e.currentTarget.dataset.bckw)), syncSheet(true)));
  on('[data-bfckw]', 'click', (e) => ((U.B.kw = Number(e.currentTarget.dataset.bfckw)), syncSheet(true)));
  on('[data-bhkw]', 'click', (e) => ((U.B.kw = Number(e.currentTarget.dataset.bhkw)), syncSheet(true)));
  on('[data-broute]', 'click', (e) => ((U.B.route = e.currentTarget.dataset.broute), refreshBuild()));
  on('.gugopts', 'toggle', (e) => (U.B.ugOpen = e.currentTarget.open)); // 1.61.0
  on('[data-ug]', 'click', (e) => ((U.B.ug = e.currentTarget.dataset.ug === 'none' ? null : e.currentTarget.dataset.ug), (U.B.ugOpen = true), syncSheet(true)));
  on('.gwireopts', 'toggle', (e) => (U.B.wireOpen = e.currentTarget.open)); // 1.60.0
  on('[data-wire]', 'click', (e) => ((U.B.wire = e.currentTarget.dataset.wire === 'cu' ? null : e.currentTarget.dataset.wire), (U.B.wireOpen = true), syncSheet(true)));
  on('[data-brun275]', 'click', (e) => ((U.B.run275 = e.currentTarget.dataset.brun275 === '1'), syncSheet(true)));
  on('[data-bopt]', 'change', (e) => {
    U.B.opts[e.target.dataset.bopt] = e.target.checked;
    U.B._optOpen = true;
    syncSheet(true);
    sb.querySelector('.gopts')?.setAttribute('open', '');
  });
  on('[data-bgovm]', 'click', (e) => {
    U.B.gov = { ...(U.B.gov || { mode: 'free', droop: 0.05 }), mode: e.currentTarget.dataset.bgovm };
    U.B._optOpen = true;
    syncSheet(true);
  });
  on('[data-bgovd]', 'click', (e) => {
    U.B.gov = { ...(U.B.gov || { mode: 'free', droop: 0.05 }), droop: Number(e.currentTarget.dataset.bgovd) };
    U.B._optOpen = true;
    syncSheet(true);
  });
  on('[data-bsubgen]', 'click', (e) => {
    U.B.opts ||= {};
    U.B.opts.staticRelay = e.currentTarget.dataset.bsubgen === 'static';
    U.B._optOpen = true;
    syncSheet(true);
  });
  sb.querySelector('.gopts')?.addEventListener('toggle', (e) => (U.B._optOpen = e.currentTarget.open));
  sb.querySelector('.gsperf')?.addEventListener('toggle', (e) => (buildPerfOpen = e.currentTarget.open));
  on('[data-hz]', 'click', () => hzDialog(drawBuildCard));
  on('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
  on('[data-bgo]', 'click', (e) => pay(q, what, doBuild, () => (U.B = null), U.B.kind, e.currentTarget.dataset.bgo));
}

// 建設の確認：コインと円が足りるかを見て、建て、台帳に書く（payMode: 'yen' | 'bond' | 'sub'）
export async function pay(q, what, doBuild, after, kind = null, payMode = 'yen') {
  const g = G(), lc = learningNow();
  const isSub = payMode === 'sub' && (q.yen || 0) > 0;
  const needCoin = isSub ? q.cost * (1 + Gm.SUB_K) : q.cost;
  if (balance() < needCoin) return A.toast(`コインが足りません（あと ${A.num(needCoin - balance())}）`);
  if ((q.yen || 0) > 0 && !isSub) {
    const yb = Gm.canBuildYen(g, lc, q.yen, q.cost);
    if (payMode === 'yen' && !yb.ok) return A.toast(yb.why);
    if (payMode === 'bond' && !yb.bondOk) return A.toast(yb.bondWhy);
  }
  const r = doBuild();
  if (!r.ok) return A.toast(r.why);
  const yp = Gm.payBuildYen(G(), learningNow(), r.yen || 0, what, payMode);
  if (!yp.ok) return A.toast(yp.why);
  await spend(needCoin, what);
  if (kind === 'plant') act('buildPlant', r.plant), mark(r.plant.site, 'work');
  else if (kind === 'line') {
    act('buildLine', r.line);
    mark(r.line.id, 'work');
    // 1.6.0：史実と同じ2地点を結んだら、史実の1行を出す（答え合わせ）
    const fact = Gm.isJapan(G()) && J.lineFact(r.line.a, r.line.b);
    if (fact) band(J.factText(fact));
    if (fact && !DEV.tut && !DEV.demo) Mn.recordFact(G(), fact); // 1.6.4 再現した史実の年表に残す（チュートリアル・デモでは残さない）
  }
  else if (kind === 'sub') act('buildSub', r.sub), mark(r.sub.town, 'work');
  else if (kind === 'conv') act('buildConv', r.conv), mark(r.conv.town, 'work');
  else if (kind === 'fc') act('buildFc', r.fc), mark(r.fc.site, 'work');
  else if (kind === 'hvdc') act('buildHvdc', r.hvdc), mark(r.hvdc.id, 'work');
  else if (kind === 'ctrl') act('buildCtrl', r.ctrl), mark(r.ctrl.site, 'work'); // 1.15.0
  else if (kind === 'lab') act('buildLab', r.lab), mark(r.lab.site, 'work'); // 1.25.0 研究所
  else if (kind === 'link') act('buildLink', r.link), mark(r.link.a, 'work');
  else if (kind === 'dualHz') act('dualHz', r), mark(r.plant.site, 'work');
  else if (kind === 'plantMod') band(`${what}を始めた（${A.num(needCoin)} コイン${yp.yenSpent > 0 ? `＋${yenShort(yp.yenSpent)}` : ''}。工事中は止まる）`, null, 'build'), mark(r.plant.site, 'work'); // 1.36.0
  else if (kind === 'turbSwap') band(`${what}を始めた（${A.num(needCoin)} コイン${yp.yenSpent > 0 ? `＋${yenShort(yp.yenSpent)}` : ''}。${r.units <= 1 ? '工事中は止まる' : `1 台ずつ替え、残りの ${r.units - 1} 台で発電を続ける`}）`), mark(r.plant.site, 'work'); // 1.48.0
  else if (kind === 'circuit') act('circuit', r), mark(r.line.id, 'work');
  else if (kind === 'cap') act('cap', r.load);
  else if (kind === 'opt') act('lineOpt', r), mark(r.line.id, 'work');
  else if (kind === 'subOpt') act('subOpt', r), mark(r.sub.town, 'work');
  else if (kind === 'hvdcOpt') act('hvdcOpt', r), mark(r.hvdc.id, 'work');
  else if (kind === 'up500') act('up500', r), mark(r.line.id, 'work');
  else if (kind === 'up') act('up', r), mark(r.line.id, 'work');
  else if (kind === 'rewire') act('rewire', r), mark(r.line.id, 'work'); // 1.60.0
  else if (kind === 'cb') act('cb', r), mark(r.line.id, 'work'); // 1.63.0
  else if (kind === 'bus') act('bus', r), mark(r.node, 'work'); // 1.77.0
  else if (kind === 'hzConv') act('hzConv', r), mark(r.node, 'work'); // 1.10.0
  else band(`${what}（${A.num(needCoin)} コイン${yp.yenSpent > 0 ? `＋${yenShort(yp.yenSpent)}` : ''}）`);
  if (isSub && (r.yen || 0) > 0) band(`コインで肩代わりして建てた（＋${A.num(needCoin - r.cost)} コイン）`);
  else if (payMode === 'bond' && yp.borrowed > 0) band(`社債で ${yenShort(yp.borrowed)} 借りて建てた`);
  chime([[440, 0], [554.4, 0.08], [659.3, 0.16]]);
  after?.();
  await save();
  document.querySelector('.modal.gsheet')?.remove();
  await screen();
  coinFloat(needCoin, yp.yenSpent);
  if (kind) tutEv(`built:${kind}`);
}

// ---- モーダルのシート（確認・選択が要るもの：周波数・撤去・進相コンデンサ・新しい島・経営再建・開発者モード） ----
export function sheet(html, bind) {
  document.querySelector('.modal.gsheet')?.remove();
  const dlg = document.createElement('div');
  dlg.className = 'modal gsheet';
  dlg.innerHTML = `<div class="sheet">${html}<div class="actions"><button class="btn" data-close>閉じる</button></div></div>`;
  document.body.append(dlg);
  const close = () => {
    dlg.remove();
    setTimeout(drainAlerts, 0); // シートの間に起きたことの演出を、閉じてから出す
  };
  dlg.querySelector('[data-close]').onclick = close;
  dlg.addEventListener('click', (e) => e.target === dlg && close());
  const q = (sel) => dlg.querySelector(sel);
  const onAll = (sel, ev, fn) => dlg.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, fn));
  bind?.({ dlg, q, onAll, close });
  onAll('[data-gord]', 'click', (e) => goRd(e.currentTarget.dataset.gord));
  return dlg;
}
export const stateOf = (x, t) => (x.readyAt > t ? `工事中（あと ${Mn.hoursText(x.readyAt - t)}）` : x.downUntil > t ? `修理中（あと ${Mn.hoursText(x.downUntil - t)}）` : null);
export function lineCircuitStatus(l, t) {
  if (l.readyAt > t) return `工事中（あと ${Mn.hoursText(l.readyAt - t)}）`;
  if (l.hzTrip) return '切れている（周波数違い）';
  if (l.downUntil > t) return `修理中（あと ${Mn.hoursText(l.downUntil - t)}）`;
  const ds = Gm.downCircuits(l, t);
  if (l.upAt > t && l.upKind) {
    const upW = l.upWire ? '電線の張り替え' : '昇圧工事';
    const toKv = l.upWire ? Gm.wireShort(l.upWire, Gm.lineKv(l)) : `${Gm.LINES[l.upKind]?.kv || ''} kV`;
    const upLeft = Mn.hoursText(l.upAt - t);
    if (l.n <= 1) return `${upW}で止めている（${toKv} へ・あと ${upLeft}）`;
    const base = `${upW}で 1 回線止めている（${toKv} へ・あと ${upLeft}）`;
    if (!ds.length) return base;
    const live = Gm.lineCircuits(l, t);
    return `${base}・${ds.length}回線が修理中${live <= 0 ? '（すべて停止）' : ''}（あと ${Mn.hoursText(ds[0].until - t)}）`;
  }
  if (!ds.length) return '送電中';
  if (l.n <= 1) return `修理中（あと ${Mn.hoursText(ds[0].until - t)}）`;
  const live = Gm.lineCircuits(l, t);
  if (live <= 0) return `${l.n}回線のうち ${ds.length}回線が修理中（すべて停止・あと ${Mn.hoursText(ds[0].until - t)}）`;
  if (ds.length === 1) return `${l.n}回線のうち 1回線が修理中（あと ${Mn.hoursText(ds[0].until - t)}）`;
  return `${l.n}回線のうち ${ds.length}回線が修理中（${ds.map((d) => `あと ${Mn.hoursText(d.until - t)}`).join('・')}）`;
}
// 1.67.1 線は無事でも、電気が流れていないとき（発電所か町につながっていない・需要がない）は「流れなし」。一覧の札と同じ言葉
export function lineFlowText(g, l, t = g.t) {
  const st = lineCircuitStatus(l, t);
  return st === '送電中' && !((g.last?.lines?.[l.id]?.p || 0) > 1e-3) ? '流れなし' : st;
}
export function plantState(g, p) {
  const t = g.t;
  const out = g.last?.plants[p.id] || 0;
  const pumpIn = g.last?.pumpBy?.[p.id] || 0;
  const conv = p.convUntil > t ? `・周波数の工事中（出力 8 割まで・あと${Mn.hoursText(p.convUntil - t)}）` : ''; // 1.10.0
  const dual = p.dualHzAt > t ? `・両サイクル工事中（あと${Mn.hoursText(p.dualHzAt - t)}）` : p.dualHz ? `・両サイクル（${p.hz} Hz 側）` : '';
  const insp = Gm.nucInspecting(p, t) ? `定期検査中（あと ${Mn.hoursText(Gm.nucInspectUntil(p, t) - t)}・修理費なし）` : null;
  const mod = p.modAt > t ? `${Gm.PLANT_MODS[p.modKey]?.short || ''}の改造中（あと ${Mn.hoursText(p.modAt - t)}・止まっている）` : null; // 1.36.0
  const sw = p.switchUntil > t ? `周波数切替中（あと ${Math.max(1, p.switchUntil - t)}時間・出力 0）` : null;
  const st = insp || mod || sw || (p.downUntil > t && p.downWhy ? `${p.downWhy}で停止（あと ${Math.max(1, p.downUntil - t)}時間）` : stateOf(p, t));
  const pumpedNote = p.type === 'pumped' && p.readyAt <= t ? `・池 ${Math.round(((p.store || 0) / (p.kw * Gm.PUMPED_HOURS)) * 100)}%` : p.type === 'bess' && p.readyAt <= t ? `・残り ${Math.round(((p.store || 0) / Gm.storeMax(p)) * 100)}%` : '';
  return (st || (p.idle ? '休止' : p.hold > t ? '停電からの復旧待ち' : pumpIn > 0 ? `くみ上げ中 ${kw(pumpIn)}` : p.type === 'bess' ? ((s) => `${s.label}${s.cls === 'wait' ? '' : ` ${kw(g.last?.batIn?.[p.id] || out)}`}`)(Gm.plantStatus(g, null, p)) : Gm.isVre(p.type) ? `${Gm.plantStatus(g, null, p).label} ${kw(out)}／${kw(p.kw)}` : p.on ? `運転中 ${kw(out)}／${kw(p.kw)}` : p.onAt != null ? `起動中（あと ${Math.max(1, p.onAt - t)}時間）` : '待機')) + pumpedNote + conv + dual;
}
// 1.7.4 発電所が全開でない理由・待機や起動の理由（直近の1時間の判断。grid.js plantWhyText）
export function plantWhy(g, p) {
  const w = g.last?.pw?.[p.id];
  if (!w || p.readyAt > g.t || p.downUntil > g.t || p.modAt > g.t) return '';
  return Gm.plantWhyText(g, p, w);
}
