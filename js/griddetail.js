// 動く系統の画面（1.14.5 で gridui.js から分けた）：町の次の24時間の需給・地点の詳細・FC・分割地点・両サイクル・周波数をそろえる工事・史実の表示・線の詳細・直流送電の詳細
// 共有の状態（2つ以上のファイルが書き換える変数）は gridstate.js の U

import * as Gm from './grid.js';
import * as Mn from './gridmenu.js';
import * as J from './gridjapan.js';
import * as Sea from './gridsea.js';
import { U } from './gridstate.js';
import {
  A, balance, coinText, detailOpen, drawPanel, eraName, G, kw, learningNow, linePic, pct, pic, PIC, save, screen, seen, setPanel, syncSheet,
  yen, yenShort,
} from './gridui.js';
import { act, band, collectAlerts, focusOn } from './gridfx.js';
import { drawMap, hoursText, openTownView, optIcon, optKey } from './gridmap.js';
import {
  circuitDialog, costRowHtml, drawDetail, drawMenu, enterBuild, goUnit, hazardText, hvdcOptDialog, lineFlowText, openSel, optDialog, pay,
  plantState, plantWhy, sheet, stateOf, subOptDialog, subVarDialog, typeStatus, unitButtons, up500Dialog, upDialog, rewireDialog, cbDialog, busDialog, whyHtml, yenPayHtml,
} from './gridsel.js';
import { goApp, kwh, perfUnitsOf } from './gridpanels.js';
import { bindSpend, bustleLine, decorRowHtml, investRow } from './gridmanage.js';
import { openPlantFromGrid, T } from './gridquiz.js';
import * as Cu from './gridctrlui.js';
import * as Eu from './grideconui.js';
import { info } from './help.js';
import { bessDetailHtml, bessWorkHtml } from './gridbessui.js';
import { syncInertia } from './gridinertiaui.js';
import { nightTownLine } from './gridnightui.js';
import { ugFailText, ugLine } from './gridugui.js';
import { cbSec } from './gridcbui.js';
import { busSec } from './gridbusui.js';
import { stabSec } from './gridstabui.js';
import { wireChoices, wireLine } from './gridwireui.js';
import { roofTownHtml, vreDetailHtml } from './gridvreui.js';
import { geoLineHtml } from './gridgeoui.js'; // 1.72.0
import { bioLineHtml } from './gridbioui.js'; // 1.85.0

const govDraft = new Map();
const VAR_UNITS = ['transmission-1-U07', 'power-system-U07', 'power-system-U08', 'power-system-U09', 'power-system-U10', 'power-system-U11', 'denken2-denryoku-U05', 'machinery-1-U08'];

// 1.7.4 町に、どこから届いているか（直流・交流・届いていない）
// ---- 1.8.1 町の次の24時間の需給（申し込みのカード・町の詳細）----
// 計算（Gm.townOutlook）はカードが見えたときに。ゲームの時刻と設備が変わるまで覚えておく（fcCache）。
// 2 時間おき（12 回）：1 時間おきは CPU 4 倍遅くで 1 枚 98〜134 ms（関東の系統。ツール/測る_需給の見込み.mjs）、2 時間おきは 35〜39 ms
const fcCache = new Map();
const FC_STEP = 2;
const fcKey = (g, lc, town, ids) =>
  `${Gm.modeOf(g)}|${g.islandNo}|${g.t}|${g.nextId}|${g.plants.length},${g.lines.length},${g.subs.length},${(g.convs || []).length},${(g.fcs || []).length},${(g.hvdcs || []).length},${g.loads.length}|${g.plants.map((p) => `${p.idle ? 1 : 0}${p.dualHz ? p.hz : ''}`).join('')}|${JSON.stringify(g.fcCtrl || {})}|${JSON.stringify(g.hvdcCtrl || {})}|${g.reserve}|${Gm.gridDmax(g, lc)}|${g.era}|${town}|${ids.join(',')}`;
function outlookOf(g, lc, town, ids) {
  const k = fcKey(g, lc, town, ids);
  let o = fcCache.get(k);
  if (!o) {
    o = Gm.townOutlook(g, lc, town, ids, FC_STEP);
    if (fcCache.size > 60) fcCache.clear();
    fcCache.set(k, o);
  }
  return o;
}
// 棒グラフ（SVG）：棒＝その時刻の需要（受けている分＋申し込みの分。申し込みの分は斜線）。届く分は緑、余裕が小さい（使用率 90% 超・予備力の目標より小さい）は黄、
// 届かない分は赤（上に「足りない」の文字）。いちばん左がいま（下に印）
function outlookSvg(o) {
  const hs = o.hours, n = hs.length;
  const W = 240, H = 64, top = 11, bot = 13, ch = H - top - bot;
  const max = Math.max(1e-6, ...hs.map((x) => x.base + x.add));
  const bw = W / n;
  const f = (v) => v.toFixed(1);
  const yv = (v) => top + ch - (v / max) * ch;
  let s = `<defs><pattern id="gfch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.7" height="4" fill="var(--card)" opacity=".8"/></pattern></defs>`;
  // 1.15.4 昼と夜：棒の後ろに暗い帯（夜＝1・夕と明け＝0.5）。上の端に月（夜の始まり）・太陽（昼の始まり）の印
  const h0 = hs[0].h, step = o.step || FC_STEP;
  const runs = Mn.outlookNight(h0, step, n, W);
  let marks = '';
  for (const r of runs) {
    if (r.lv > 0) s += `<rect x="${f(r.x0)}" y="0" width="${f(r.x1 - r.x0)}" height="${top + ch}" class="gfn" opacity="${r.lv}"/>`;
    if (r.lv === 1) marks += `<g class="gfmoon" transform="translate(${f(Math.min(W - 5, r.x0 + 5))},5)"><path d="M1.6,-3.2 A3.4,3.4 0 1,0 1.6,3.2 A2.6,2.6 0 1,1 1.6,-3.2Z"/></g>`;
    if (r.lv === 0 && r.x0 > 0) marks += `<g class="gfsun" transform="translate(${f(Math.min(W - 5, r.x0 + 5))},5)"><circle r="1.8"/><path d="M0,-3.6V-2.8M0,3.6V2.8M-3.6,0H-2.8M3.6,0H2.8M-2.5,-2.5L-2,-2M2.5,2.5L2,2M-2.5,2.5L-2,2M2.5,-2.5L2,-2"/></g>`;
  }
  s += `<line x1="0" y1="${top + ch + 0.5}" x2="${W}" y2="${top + ch + 0.5}" stroke="var(--line)"/>`;
  // 目盛り：0・6・12・18 時（棒の時刻と一致しなくても、その時刻の位置に）
  for (const t of Mn.outlookTicks(h0, step, n, W)) {
    s += `<line x1="${f(t.x)}" y1="${top + ch + 0.5}" x2="${f(t.x)}" y2="${top + ch + 3.5}" class="gftick"/>`;
    if (t.label) s += `<text x="${f(Math.min(W - 7, t.x))}" y="${H - 2}" class="gfh">${t.h}時</text>`;
  }
  hs.forEach((x, i) => {
    const x0 = i * bw + bw * 0.12, w = bw * 0.76;
    const tot = x.base + x.add, got = tot - x.short;
    if (got > 1e-9) s += `<rect x="${f(x0)}" y="${f(yv(got))}" width="${f(w)}" height="${f(Math.max(0.6, (got / max) * ch))}" class="gfb ${x.st === 'warn' ? 'warn' : 'ok'}"/>`;
    if (x.short > 0) s += `<rect x="${f(x0)}" y="${f(yv(tot))}" width="${f(w)}" height="${f(Math.max(0.6, (x.short / max) * ch))}" class="gfb ng"/>`;
    if (x.add > 0) s += `<rect x="${f(x0)}" y="${f(yv(tot))}" width="${f(w)}" height="${f(Math.max(0.6, (x.add / max) * ch))}" fill="url(#gfch)"/>`;
    if (x.st === 'ng' && (i === 0 || hs[i - 1].st !== 'ng')) s += `<text x="${f(Math.min(W - 16, Math.max(16, x0 + w / 2)))}" y="${f(Math.max(8, yv(tot) - 2.5))}" class="gfng">足りない</text>`;
    if (i === 0) s += `<text x="${f(Math.max(8, x0 + w / 2))}" y="${H - 2}" class="gfh now">いま</text>`;
  });
  return s + marks;
}
export function whyActionsOf(g, town, why, { includeMap = true, includeLine = false } = {}) {
  const out = [];
  const list = whyList(why);
  const subWhy = list.find((w) => w.k === 'noSub');
  if (subWhy) {
    const subTown = subWhy.town || town;
    out.push({
      attr: `data-fixsub="${subTown}"`,
      label: subTown === town ? 'この町に変電所を建てる' : `${Gm.nodeOf(g, subTown)?.name || ''}に変電所を建てる`,
    });
  }
  if (list.some((w) => w.k === 'noConv' || w.k === 'convCap')) {
    out.push({ attr: `data-fixconv="${town}"`, label: 'この町に変換所を建てる' });
  }
  if (!out.length && (includeMap || includeLine) && list.some((w) => w.k === 'noLine' || w.k === 'noAcGen' || w.k === 'noDcGen')) {
    out.push(includeMap ? { attr: `data-fixmap="${town}"`, label: 'この町を地図で見る' } : { attr: `data-fixline="${town}"`, label: 'この町に線を引く' });
  }
  return out;
}
export function whyActionBtnsHtml(acts, cls = 'btn small gactbtn') {
  return acts.map((a) => `<button class="${cls}" type="button" ${a.attr}>${A.esc(a.label)}</button>`).join('');
}
export function openConvBuild(town) {
  const ck = typeStatus(learningNow(), 'conv', 'mercury').ok ? 'mercury' : 'rotary';
  enterBuild('conv', ck, town, true);
}
function capPendingDialog(appId) {
  const g = G();
  const ap = g.apps.find((x) => x.id === appId);
  if (!ap) return;
  const cost = Math.round(Gm.CAP_COST(ap.kw) * (g.buffs.capDiscount ? 0.7 : 1)) * Gm.COIN_K;
  sheet(
    `<h2>進相コンデンサ</h2>
    <p class="small">工場の力率を 0.75 から 0.95 に直す。同じ電力でも線を流れる電流が減り、損失と使用率が下がる。</p>
    <p class="gquote">目安：<b>${A.num(cost)} コイン</b>（残高 ${coinText(balance())}）</p>
    <p class="small">この申し込みを受けてから、町の詳細または建設から付けられます。</p>`,
  );
}
// app：申し込みのカード（「受けても足りる」）か、町の詳細か
function outlookBody(g, o, app) {
  const sum = Gm.outlookText(g, o, app);
  const has = o.hours.some((x) => x.add > 0);
  const label = `次の24時間の需給：${sum.text}。暗い帯は夜（夜は 18〜5 時）`;
  const acts = app && sum.ng && sum.why ? whyActionsOf(g, o.town, sum.why, { includeMap: true }) : [];
  if (app) {
    const appId = o.apps?.[0];
    const ap = appId ? g.apps.find((x) => x.id === appId) : null;
    if (ap?.type === 'factory' && !Gm.gateCheck(learningNow(), ['pf'], true) && !g.loads.some((l) => l.town === ap.town && Gm.loadHasGoodPf(l))) {
      acts.push({ attr: `data-fixcap="${ap.town}:${ap.id}"`, label: 'この町に進相コンデンサ' });
    }
  }
  return `<svg class="gfchart" viewBox="0 0 240 64" role="img" aria-label="${A.esc(label)}">${outlookSvg(o)}</svg>
    <p class="small gfkey"><span><i class="ok"></i>届く</span><span><i class="warn"></i>余裕が小さい</span><span><i class="ng"></i>足りない</span><span><i class="night"></i>暗い帯＝夜（18〜5時）</span>${has ? `<span><i class="hatch"></i>${app ? 'この申し込み' : '保留中の申し込み（受けた場合）'}</span>` : ''}</p>
    <div class="gfcrow"><p class="small gfsum${sum.ng ? ' bad' : sum.warn ? ' warn' : ''}">${A.esc(sum.text)}</p>${acts.length ? `<div class="gfcact">${whyActionBtnsHtml(acts)}</div>` : ''}</div>`;
}
// 計算済みならすぐ描き、まだなら「計算中」を置いて、見えたときに計算する（bindOutlook）
export function outlookHtml(g, lc, town, ids, app) {
  const o = fcCache.get(fcKey(g, lc, town, ids));
  return `<div class="gfc" data-fc="${town}|${ids.join(',')}"${app ? ' data-fcapp="1"' : ''}>${o ? outlookBody(g, o, app) : '<p class="small note">次の24時間の需給を計算中…</p>'}</div>`;
}
export function bindOutlook(root) {
  if (!root.dataset.fcActBound) {
    root.dataset.fcActBound = '1';
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-fixsub],[data-fixconv],[data-fixmap],[data-fixcap]');
      if (!btn) return;
      if (btn.dataset.fixsub) return enterBuild('sub', 'tr', btn.dataset.fixsub, true);
      if (btn.dataset.fixconv) return openConvBuild(btn.dataset.fixconv);
      if (btn.dataset.fixmap) return focusOn('node', btn.dataset.fixmap, false);
      if (btn.dataset.fixcap) {
        const [town, appId] = btn.dataset.fixcap.split(':');
        const ld = Mn.capLoads(G(), town)[0];
        if (ld) capDialog(ld.id);
        else capPendingDialog(appId);
      }
    });
  }
  const els = [...root.querySelectorAll('[data-fc]')].filter((el) => el.querySelector('.note'));
  if (!els.length) return;
  const run = (el) => {
    if (!el.isConnected || !el.querySelector('.note')) return;
    const [town, ids] = el.dataset.fc.split('|');
    const g = G(), lc = learningNow();
    const o = outlookOf(g, lc, town, ids ? ids.split(',') : []);
    el.innerHTML = outlookBody(g, o, !!el.dataset.fcapp);
  };
  if (typeof IntersectionObserver === 'undefined') return els.forEach((el) => setTimeout(() => run(el), 0));
  // 見えたものから順に（1枚ずつ、間に描画をはさむ）
  const obs = new IntersectionObserver(
    (es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        obs.unobserve(e.target);
        setTimeout(() => run(e.target), 0);
      }
    },
    { root, rootMargin: '80px' },
  );
  els.forEach((el) => obs.observe(el));
}
// 1.8.1 町への供給の内訳：町の発電所の出力と、線で送られてくる量（ほかの町へ送っているときは、その分）。損失は省いたおおよそ
export function townSupplyText(g, id, st) {
  const got = st.d * st.r;
  const own = g.plants.filter((p) => p.site === id).reduce((a, p) => a + (g.last?.plants[p.id] || 0), 0);
  if (!(got > 0.05) && !(own > 0.05)) return '';
  if (own >= got) return `この町への供給：町の発電所 ${kw(own)}${own - got > 0.05 ? `（うち ${kw(own - got)} をほかの町へ）` : ''}`;
  return `この町への供給：${own > 0.05 ? `町の発電所 ${kw(own)} ＋ ` : ''}線で送られてくる ${kw(got - own)}`;
}
function townSrcText(st) {
  const miss = st.d * (1 - st.r);
  const parts = [st.dc > 0.05 ? `直流から ${kw(st.dc)}` : '', st.ac > 0.05 ? `交流から ${kw(st.ac)}` : '', miss > 0.05 ? `<b class="gneg">届いていない ${kw(miss)}</b>` : ''].filter(Boolean);
  return parts.join(' ・ ');
}

const dChip = (k, v, cls = '') => `<span class="gschip${cls ? ` ${cls}` : ''}">${k} <b>${v}</b></span>`;
const dSec = (key, label, summary, body) =>
  `<details class="gdsec" data-dsec="${key}"${detailOpen.has(key) ? ' open' : ''}><summary>${label}${summary ? `<span class="v">${summary}</span>` : ''}</summary><div class="in">${body}</div></details>`;
const whyList = (w) => {
  const out = [];
  for (let cur = w; cur; cur = cur.also) out.push(cur);
  return out;
};

// ---- 地点の詳細（下シート）：1行説明・札・いまやること・行動ボタン・畳める見出し ----
export function nodePanel(g, lc, id) {
  const t = g.t;
  const n = Gm.nodeOf(g, id);
  const plants = g.plants.filter((p) => p.site === id);
  const subs = g.subs.filter((x) => x.town === id);
  const convs = (g.convs || []).filter((x) => x.town === id);
  const fcs = (g.fcs || []).filter((x) => x.site === id);
  const hvdcs = (g.hvdcs || []).filter((h) => h.a === id || h.b === id);
  const labs = (g.labs || []).filter((l) => l.site === id);
  const loads = g.loads.filter((l) => l.town === id);
  const st = g.last?.towns[id];
  const why = g.last?.why?.[id];
  const wList = whyList(why);
  const subWhy = wList.find((w) => w.k === 'noSub');
  const convWhy = wList.find((w) => w.k === 'noConv' || w.k === 'convCap');
  const incs = g.incidents.filter((i) => i.town === id || plants.some((p) => p.id === i.plant) || subs.some((x) => x.id === i.sub) || convs.some((x) => x.id === i.conv) || fcs.some((x) => x.id === i.fc) || hvdcs.some((h) => h.id === i.hvdc));
  const start = Gm.startId(g);
  const dist = start === id ? (Gm.isJapan(g) ? '始めた町' : '中央の町') : `${A.esc(Gm.nodeOf(g, start).name)}から ${Gm.distKm(g, start, id) < 0.5 ? '0' : Gm.distKm(g, start, id).toFixed(1)} km`;
  const where = Gm.isJapan(g) ? `${A.esc(n.pref)}${n.place ? ` ${A.esc(n.place)}` : ''}${n.river ? `・${A.esc(n.river)}` : ''} ・ ` : '';
  const placeKind = n.town ? '町' : n.fc ? '変換所（FC・直流送電の地点）' : n.npp ? `原子力の地点（上限 ${kw(n.maxKw)}）` : n.pumped ? `揚水の地点（上限 ${kw(n.maxKw)}）` : n.geo ? '地熱の地点（地下に熱い蒸気と熱水）' : n.ow ? `洋上風力の地点（水深 ${Gm.owSite(n.id).dText}・岸まで約 ${Gm.owSite(n.id).L} km）` : n.hydro ? `水力の地点（使える水 ${kw(n.hydro)}${n.dam ? '・ダムを作れる' : n.pond ? '・調整池を作れる' : ''}）` : n.coal && Gm.isJapan(g) ? '炭田' : '石炭火力の用地';
  let h = `<div class="gssub">${where}${placeKind} ・ ${dist} ・ 危険：${hazardText(n.tags)}</div>`;
  if (n.coal && Gm.isJapan(g)) h += `<p class="small">炭田：石炭火力の燃料が安い（運び代がほとんどかからない・燃料費 ×${Gm.FUEL_HAUL.coal.toFixed(2)}）</p>`;
  const tramHint = Gm.tramHintText(g, id);
  if (tramHint) h += `<p class="small gtramhint">${A.esc(tramHint)}</p>`;
  if (!Gm.nodeOpen(g, n)) h += `<p class="warn small">まだ開いていない地点です（${eraName(Gm.openEra(g, n))}から）。</p>`;

  // 札（町／発電所の地点／FC 地点）
  const chips = [];
  if (n.town) {
    const total = loads.reduce((x, l) => x + l.kw, 0);
    chips.push(dChip('需要', kw(st ? st.d : total)));
    if (st && st.d > 1e-6) chips.push(dChip('届', kw(st.d * st.r), st.r < 0.99 ? 'ng' : 'ok'));
    else chips.push(dChip('電気', total > 0 ? 'いま需要なし' : 'まだない'));
    chips.push(dChip('変電所', subs.length ? `${subs.reduce((a, x) => a + x.mva, 0)} MVA` : 'なし', !subs.length && subWhy ? 'ng' : subs.length ? 'ok' : ''));
    chips.push(dChip('電鉄の変換所', convs.length ? kw(convs.reduce((a, x) => a + x.kw, 0)) : 'なし', convWhy ? 'ng' : convs.length ? 'ok' : ''));
    if (plants.length) {
      const outSum = plants.reduce((a, p) => a + (g.last?.plants[p.id] || 0), 0);
      const capSum = plants.reduce((a, p) => a + p.kw, 0);
      chips.push(dChip('発電', `${kw(outSum)}／${kw(capSum)}`));
    }
  } else if (plants.length) {
    const outSum = plants.reduce((a, p) => a + (g.last?.plants[p.id] || 0), 0);
    const capSum = plants.reduce((a, p) => a + p.kw, 0);
    chips.push(dChip('出力', `${kw(outSum)}／${kw(capSum)}`));
    const p0 = plants[0];
    const pDown = plants.some((p) => p.downUntil > t);
    const pOn = plants.some((p) => p.readyAt <= t && !p.idle && p.downUntil <= t && p.on);
    const pWork = plants.every((p) => p.readyAt > t);
    const stLabel = pDown ? '止まっている' : pWork ? '工事中' : pOn ? '運転中' : plants.every((p) => p.idle) ? '休止' : '待機';
    chips.push(dChip('状態', stLabel, pDown ? 'ng' : pOn ? 'ok' : ''));
    const coalP = plants.find((p) => Gm.PLANTS[p.type].coal);
    if (coalP) {
      const fk = Gm.plantFuel(coalP);
      const cost = Gm.fuelPrice(g, t, coalP.site, fk, coalP) / Gm.plantEff(coalP, lc, g);
      chips.push(dChip('燃料費', `${cost.toFixed(1)} 円/kWh`));
    }
  } else if (fcs.length || n.fc) {
    const capSum = fcs.reduce((a, x) => a + x.kw, 0);
    const fl = g.last?.fcs?.[id];
    chips.push(dChip('FC', fcs.length ? kw(capSum) : 'なし'));
    if (fcs.length) chips.push(dChip('状態', fl?.totalKw > 0.5 ? `送電 ${kw(fl.totalKw)}` : fl?.status === 'oneSide' || fl?.status === 'blackout' || fl?.status === 'down' ? '停止・未接続' : '待機', fl?.totalKw > 0.5 ? 'ok' : ''));
  }
  if (chips.length) h += `<div class="gchips-d">${chips.join('')}</div>`;
  if (n.town) h += townVoltHtml(g, lc, id); // 1.40.0 交流潮流：町の電圧（見るだけ）

  // いまやること（ある時だけ）
  if (incs.length) {
    h += `<div class="gsalert"><p>事故の対処待ちがあります（${incs.length}件）</p><button class="btn primary small" data-golist>一覧へ</button></div>`;
  }
  if (why) {
    const acts = whyActionsOf(g, id, why, { includeMap: false });
    h += `<div class="gsalert${why.k === 'dim' ? ' warn' : ''}"><p>${why.k === 'dim' ? '' : '届いていない原因：'}${A.esc(Gm.whyText(g, why))}</p>${whyActionBtnsHtml(acts, 'btn primary small')}</div>`;
  }

  // 行動ボタン
  const canBuildHere = Mn.buildChoices(g, lc, id).length > 0;
  if (n.town) {
    h += `<div class="gsrow2"><button class="btn" data-opentown="${id}">町を見る</button>${canBuildHere ? `<button class="btn" data-buildhere="${id}">この町に建てる</button>` : ''}</div>`;
  } else if (canBuildHere) {
    h += `<div class="gsrow2"><button class="btn" data-buildhere="${id}">この地点に建てる</button></div>`;
  }

  // 畳める見出し：設備
  const ecNode = Gm.econSummary(g, '7d');
  const plantRows = plants.length ? plants.map((p) => {
    const D = Gm.PLANTS[p.type];
    const ps = ecNode.plants?.[p.id];
    const fuelLine = Eu.plantDetailEconHtml(g, lc, p);
    const wasteLine = ps && ps.waste > 0.5 ? `<p class="small gneg">${D.ac ? '最低出力の余り（周波数を上げた分）' : '最低出力で捨てた分'} ${kwh(ps.waste)}/日</p>` : '';
    if (Gm.isInv(p.type)) { // 1.54.0 調速機・電圧・改造はない
      return `<div class="gnodeplant"><p class="spread grow"><span>${Gm.bessKind(p)?.name || D.short} ${kw(p.kw)}${p.proto ? '（試作）' : ''} ・ ${plantState(g, p)}${plantWhy(g, p) ? `<small class="gpw">${A.esc(plantWhy(g, p))}</small>` : ''}</span><span class="gpbtns">${Gm.plantViewable(p) ? `<button class="btn small" data-plantview="${p.id}">見る</button>` : ''}<button class="btn small" data-rm="plant:${p.id}">撤去</button></span></p>${p.type === 'bess' ? bessDetailHtml(g, p) : vreDetailHtml(g, p, ps)}</div>`;
    }
    const inspLine = p.type === 'nuclear'
      ? `<p class="small">定期検査の時期（年1回・${Gm.nucInspDays(p)}日停止${Mn.realText(Gm.nucInspDays(p) * 24)}）：<span class="gseg">${Gm.SEASONS.map((sn, si) => `<button class="btn small ${(p.inspectSeason ?? 0) === si ? 'on' : ''}" data-insp="${p.id}:${si}" ${Gm.nucInspecting(p, t) ? 'disabled' : ''}>${sn}</button>`).join('')}</span></p>`
      : '';
    let govLine = '';
    if (D.ac && lc.gate.freq) {
      const fUnits = (lc.tables || Gm.gridTables(null)).gate.freq || Gm.GATES.freq;
      const gKey = `gov-${p.id}`;
      const gOpen = detailOpen.has(gKey) ? ' open' : '';
      if (Gm.govFixWhy(p.type)) {
        govLine = `<details class="gopts ggov" data-dsec="${gKey}"${gOpen}><summary>調速機：負荷制限（固定）　詳しく</summary><div class="in"><p class="small">${A.esc(Gm.govFixWhy(p.type))}（ガバナに加わらない・故障率 ×0.9）。</p>${unitButtons(fUnits)}</div></details>`;
      } else {
        const cur = Gm.plantGov(p);
        const draft = govDraft.get(p.id) || { mode: cur.mode, droop: cur.droop };
        const changed = draft.mode !== cur.mode || (draft.mode === 'free' && draft.droop !== cur.droop);
        const isLim = draft.mode === 'limit';
        const pv = Gm.govPreview(g, lc, { plantId: p.id, gov: draft });
        const curLabel = cur.mode === 'limit' ? '負荷制限' : `ガバナフリー・${Math.round(cur.droop * 100)}%`;
        const effLine = isLim
          ? `ガバナに加わらない。${D.coal ? '燃料費 −2% ・ ' : ''}故障率 ×0.9`
          : '調定率が小さいほど同じ周波数のずれで多く出力を変える（故障率 3% ×1.1・4% ×1.05・5% ×1）';
        govLine = `<details class="gopts ggov" data-dsec="${gKey}"${gOpen}><summary>調速機：${curLabel}　詳しく</summary><div class="in">
          <div class="gseg">${[['free', 'ガバナフリー'], ['limit', '負荷制限']].map(([m, lb]) => `<button class="btn small ${draft.mode === m ? 'on' : ''}" data-govm="${p.id}:${m}">${lb}</button>`).join('')}</div>
          <p class="small">速度調定率</p>
          <div class="gseg">${Gm.GOV_DROOPS.map((d) => `<button class="btn small ${draft.droop === d ? 'on' : ''}" data-govd="${p.id}:${d}" ${isLim ? 'disabled' : ''}>${Math.round(d * 100)}%</button>`).join('')}</div>
          <p class="small">${effLine}</p>
          <p class="small ggovcmp">網の系統定数 K：${kw(pv.kBefore)}/Hz → 選ぶと <b>${kw(pv.kAfter)}/Hz</b><br>いちばん大きい 1 台が外れたときの周波数の落ち込み：${Gm.govDropTxt(pv.dropBefore, pv.f0)} → <b class="${pv.dropAfter > Gm.FREQ.shed1 ? 'gneg' : ''}">${Gm.govDropTxt(pv.dropAfter, pv.f0)}</b>（負荷遮断の 1 段目は 0.8 Hz）</p>
          <p><button class="btn small${changed ? ' primary' : ''}" data-govapply="${p.id}" ${changed ? '' : 'disabled'}>${changed ? 'この設定にする（費用なし・次の 1 時間から）' : 'いまの設定'}</button></p>
          ${unitButtons(fUnits)}
        </div></details>`;
      }
    }
    let dualLine = '';
    if (p.dualHz) {
      dualLine = `<div class="gdualbox"><p class="small"><b>両サイクル運転（手動切替）</b>：切り替えると 1 時間出力 0 になる。</p>
        <div class="gseg">${[50, 60].map((hz) => `<button class="btn small ${p.hz === hz ? 'on' : ''}" data-swdual="${p.id}:${hz}" ${p.hz === hz ? 'disabled' : ''}>${hz} Hz へ出す</button>`).join('')}</div>
        <p class="small">${A.esc(Gm.DUAL_HZ_NOTE)}</p></div>`;
    } else if (p.dualHzAt > t) {
      dualLine = `<p class="small gconv">両サイクル工事中（あと${Mn.hoursText(p.dualHzAt - t)}）</p>`;
    } else if (p.readyAt <= t && Gm.dualHzAllowed(g, p)) {
      const qd = Gm.quoteDualHz(g, lc, p.id);
      dualLine = `<p><button class="btn small" data-dualhz="${p.id}">両サイクルにする${qd.ok ? `（${A.num(qd.cost)} コイン）` : ''}</button></p>`;
    }
    // 1.41.0 発電所の送り出し電圧・調相運転・電圧のために止めない（g.acRules が true の系統だけ）
    let voltLine = '';
    if (g.acRules && D.ac) {
      const vSet = p.vSet ?? 1;
      const pvKey = `pvolt-${p.id}`;
      const tags = [p.noStop ? '止めない' : '', p.condMode ? '調相運転' : ''].filter(Boolean).join('・');
      const vBtns = Gm.GEN_VSETS.map((v) => `<button class="btn small ${Math.abs(vSet - v) < 1e-6 ? 'on' : ''}" data-pvset="${p.id}:${v}">${v.toFixed(3)} pu</button>`).join('');
      const noStopBtns = `<div class="gseg"><button class="btn small ${!p.noStop ? 'on' : ''}" data-pnostop="${p.id}:0">自動にまかせる</button><button class="btn small ${p.noStop ? 'on' : ''}" data-pnostop="${p.id}:1">電圧のために止めない</button></div>`;
      const hydroRow = Gm.isHydroType(p.type)
        ? `<p class="small">止まっているときの調相運転（大正〜・無効電力 定格 ×0.5・損失 1%）</p>
           <div class="gseg"><button class="btn small ${!p.condMode ? 'on' : ''}" data-pcond="${p.id}:0">しない</button><button class="btn small ${p.condMode ? 'on' : ''}" data-pcond="${p.id}:1">調相運転する</button></div>`
        : '';
      voltLine = `<details class="gopts ggov" data-dsec="${pvKey}"${detailOpen.has(pvKey) ? ' open' : ''}><summary>電圧と運転：${vSet.toFixed(3)} pu${tags ? `・${tags}` : ''}　詳しく</summary><div class="in">
        <p class="small">送り出し電圧（無料・すぐ効く）</p><div class="gseg">${vBtns}</div>
        <p class="small">軽負荷のときも給電の自動・起動停止計画で止めず、最低出力で回す（明治〜）</p>${noStopBtns}
        ${hydroRow}
        ${unitButtons(VAR_UNITS)}
      </div></details>`;
    }
    // 1.27.0 今日の川の水（流れ込み・調整池・ダム）
    let flowLine = '';
    if (['ror', 'pond', 'dam'].includes(p.type)) {
      const fk = Gm.flowFactor(g, t, p);
      const reg = Gm.flowRegionOf(g, p.site);
      flowLine = `<p class="small">今日の川の水 ${Math.round(fk * 100)}%（${Gm.flowState(fk)}・${Gm.FLOW_REGION_NAME[reg]}${g.flow?.[reg]?.rain ? '・雨' : ''}）${p.type === 'ror' && fk > 1 ? '。流れ込み式は定格までしか出せない' : ''}</p>`;
    }
    if (Gm.isGeo(p) && p.readyAt <= t) flowLine = geoLineHtml(g, p); // 1.72.0
    if (Gm.isBio(p)) flowLine = bioLineHtml(g, p); // 1.85.0
    const turbTag = Gm.isHydroType(p.type) && p.turb && Gm.TURBINES[p.turb] ? (() => {
      const parts = [
        Gm.TURBINES[p.turb].short,
        p.type !== 'pumped' && Gm.turbOff(p.turb, Gm.hydroHeadOf(g, p)) !== 0 ? '落差に合わない' : '',
        p.turbWork && p.turbWork.until > t ? `水車の取り替え中 ${p.turbWork.n + 1}/${p.turbWork.units} 台` : '',
      ].filter(Boolean);
      return `（${parts.join('・')}）`;
    })() : Gm.rxOf(p) ? `（${Gm.rxOf(p).short}）` : Gm.isCc(p) ? `（${Gm.ccClass(p).name}・${Gm.CC_AXES[Gm.ccMulti(p) ? 'multi' : 'single'].short}）` : Gm.isGeo(p) ? `（${Gm.GEO_MODES[p.gm]?.name || ''}）` : Gm.isBio(p) ? `（${Gm.BIO_FUELS[p.bf]?.short || ''}）` : '';
    return `<div class="gnodeplant"><p class="spread grow"><span>${D.short} ${kw(p.kw)}${turbTag}${p.proto ? '（試作）' : ''}${Gm.plantModTag(p) ? `（${A.esc(Gm.plantModTag(p))}）` : ''} ・ ${plantState(g, p)}${plantWhy(g, p) ? `<small class="gpw">${A.esc(plantWhy(g, p))}</small>` : ''}</span><span class="gpbtns">${Gm.plantViewable(p) ? `<button class="btn small" data-plantview="${p.id}">見る</button>` : ''}<button class="btn small" data-rm="plant:${p.id}">撤去</button></span></p>${flowLine}${Cu.plantCtrlLine(g, p)}${fuelLine}${govLine}${voltLine}${inspLine}${dualLine}${wasteLine}</div>`;
  }).join('') : '<p class="small">なし</p>';
  const subProtUnits = [...new Set([...((lc.tables || Gm.gridTables(null)).gate.prot || Gm.GATES.prot), ...((lc.tables || Gm.gridTables(null)).gate.tr || Gm.GATES.tr)])];
  const subDayV = g.acRules && subs.length ? g.acDayV?.[id] : null;
  const subChg = g.acRules && subs.length ? Gm.subLineChargeMvar(g, id, t) : null;
  const subAcHead = g.acRules && subs.length
    ? `<p class="small">この地点の電圧：昼 ${subDayV?.day != null ? `<b>${subDayV.day.toFixed(3)} pu</b>` : '—'} ／ 夜 ${subDayV?.night != null ? `<b>${subDayV.night.toFixed(3)} pu</b>` : '—'}${subChg?.count ? ` ・ つながる線の充電容量 合計 <b>${subChg.totalMvar.toFixed(1)} Mvar</b>` : ''}</p>`
    : '';
  const subRows = n.town
    ? `<h3>変電所</h3>${subAcHead}${subs.length ? subs.map((x) => {
        const vvNow = Gm.vvOn(x, t);
        const stTxt = x.downUntil > t && x.downWhy ? `${x.downWhy}で停止（あと ${Math.max(1, x.downUntil - t)}時間）` : stateOf(x, t) || `${vvNow ? `V 結線で応急運転（${Gm.fmtMva(Gm.subMva(x, t))} MVA・修理まであと ${Mn.hoursText(x.vv.until - t)}） ・ ` : ''}使用率 ${pct(g.last?.subs[id] || 0)}`;
        const vq = x.trBrk > t && !x.vv ? Gm.vvCheck(g, x) : null; // 1.68.0 故障のあいだだけ出す
        const vvHtml = vvNow ? `<p class="small">残りの 2 台で動かしている${info('vv')}。使用率が 120% を超えると故障しやすい。</p>` : vq ? (vq.ok ? `<p><button class="btn small" data-vv="${x.id}">残りの 2 台を V 結線にする</button>${info('vv')}</p>` : `<p class="small">V 結線${info('vv')}：${A.esc(vq.why)}</p>`) : '';
        const ri = Gm.subRelayInfo(x, t);
        const pendTxt = ri.pending.length ? `（${ri.pending.map((p) => `${p.name} 工事中 あと${Mn.hoursText(p.until - t)}`).join('・')}）` : '';
        const addBtn = Gm.subOptChoices(g, lc, x.id).length ? `<button class="btn small" data-subopt="${x.id}">対策を足す</button>` : '';
        const rDescs = [
          ri.diff ? `<li>${optIcon('diff')}<b>比率差動リレー（${ri.genName}）</b>：${A.esc(Gm.SUB_OPTS.diff.desc)}</li>` : '',
          ri.buchholz ? `<li>${optIcon('buchholz')}<b>ブッフホルツ継電器</b>：${A.esc(Gm.SUB_OPTS.buchholz.desc)}</li>` : '',
          ri.staticRelay ? `<li>${optIcon('staticRelay')}<b>静止形リレー</b>：${A.esc(Gm.SUB_OPTS.staticRelay.desc)}</li>` : '',
        ].filter(Boolean).join('');
        const avg = Gm.subAvgOutage(g, lc, x, { diff: ri.diff, buchholz: ri.buchholz, staticRelay: ri.staticRelay });
        const relKey = `subrel-${x.id}`;
        const relBody = `${rDescs ? `<ul class="gnotes">${rDescs}</ul>` : '<p class="small">過電流リレーのみ：大きな電流が流れたときに切る基本の保護。内部の小さな故障は止めにくい。</p>'}<p class="small">故障 1 回あたりの止まる時間：平均 <b>${avg.avgHours.toFixed(1)} 時間</b>（修理費 平均 ${Math.round(avg.avgCostMul * 100)}%）</p>${unitButtons(subProtUnits)}`;
        let acSubExtra = '';
        if (g.acRules) {
          const tap = x.tap ?? 1;
          const tapKey = `subtap-${x.id}`;
          const ti = Gm.SUB_TAPS.findIndex((v) => Math.abs(tap - v) < 1e-6);
          const hasOltc = Gm.optOn(x, 'oltc', t);
          const vqcOn = Gm.ctrlStage(g, t) >= 6 && !(x.readyAt > t) && !(x.downUntil > t) && Gm.ctrlLinked5(g, 'sub', x);
          const wId = Gm.tapWatchTown(g, id);
          const wName = A.esc(Gm.nodeOf(g, wId)?.name || wId);
          let tapHtml = '';
          if (hasOltc) {
            const stepNo = ti >= 0 ? ti - 2 : 0;
            const stepTxt = stepNo > 0 ? `+${stepNo}` : `${stepNo}`;
            const curTarget = x.tapTarget ?? 1;
            const userTarget = x.tapTargetUser != null ? x.tapTargetUser : curTarget;
            const dayNow = Math.floor(t / 24);
            const mv = x.tapMoves?.day === dayNow ? x.tapMoves : { up: 0, down: 0 };
            const mvSum = (mv.up || 0) + (mv.down || 0);
            const limitNote = mvSum >= Gm.OLTC_DAY_LIMIT ? `。きょうは上限の ${Gm.OLTC_DAY_LIMIT} 段に達したので止めている（あすの 0 時から動く）` : '';
            const tgtBtns = Gm.SUB_TAPS.map((tv) => `<button class="btn small ${Math.abs(userTarget - tv) < 1e-6 ? 'on' : ''}" data-oltc="${x.id}:${tv}">${tv.toFixed(3)}</button>`).join('');
            const vqcTapNote = vqcOn
              ? `<p class="small"><b>VQC（指令所の段 6）が決めている</b>：いま目標 ${curTarget.toFixed(3)} pu。あなたの設定（${userTarget.toFixed(3)} pu）は段 6 が届かなくなったら戻る</p>`
              : '';
            tapHtml = `<details class="gsubrel" data-dsec="${tapKey}"${detailOpen.has(tapKey) ? ' open' : ''}><summary>送り出し電圧（負荷時タップ）：いま ${stepTxt} 段（${tap.toFixed(3)} pu）・目標 ${curTarget.toFixed(3)} pu</summary><div class="in">${vqcTapNote}<div class="gseg gsizes">${tgtBtns}</div><p class="small">負荷をかけたまま 1 段 2.5% ずつ切り換える（戦後復興〜）。見る町（${wName}）の電圧が目標から ±0.02 pu 外れると、1 時間に 1 段ずつ戻す（1 段で約 0.025 pu 動く見込み）。低い kV の線の送り出し電圧を変える。</p><p class="small">きょう動いた段数 <b>${mvSum}</b>（上げ ${mv.up || 0}・下げ ${mv.down || 0}）${limitNote}</p>${unitButtons(['transmission-1-U07', 'power-system-U08'])}</div></details>`;
          } else {
            // 1.41.1 タップは「−・いまの値・＋」の 1 段。押す前に止まる需要（いまの需要を測った値）を出し、押したら確かめる
            const tapDn = ti > 0 ? Gm.SUB_TAPS[ti - 1] : null, tapUp = ti >= 0 && ti < Gm.SUB_TAPS.length - 1 ? Gm.SUB_TAPS[ti + 1] : null;
            const tapBtns = `<button class="btn small" ${tapDn != null ? `data-subtap="${x.id}:${tapDn}"` : 'disabled'} aria-label="タップを下げる">−</button><span class="gtapv"><b>${tap.toFixed(3)} pu</b></span><button class="btn small" ${tapUp != null ? `data-subtap="${x.id}:${tapUp}"` : 'disabled'} aria-label="タップを上げる">＋</button>`;
            const demNow = g.last?.towns?.[id]?.d || 0;
            const oltcHint = Gm.techDone(g, 'sub_oltc', lc) && !x.opts?.oltc ? '<p class="small">負荷時タップ切換器を付けると止めずに変えられる（改造）</p>' : '';
            tapHtml = `<details class="gsubrel" data-dsec="${tapKey}"${detailOpen.has(tapKey) ? ' open' : ''}><summary>送り出し電圧（タップ）：${tap.toFixed(3)} pu</summary><div class="in"><div class="gseg gtapseg">${tapBtns}</div><p class="small">1 段 2.5%（${Gm.SUB_TAPS[0].toFixed(3)}〜${Gm.SUB_TAPS.at(-1).toFixed(3)} pu）。1 段変えると、見る町（${wName}）の電圧は約 0.025 pu 動く見込み。無電圧タップ（明治〜）：変えるとこの変電所が ${Gm.SUB_TAP_DOWN_H} 時間止まり、<b>この町の需要 ${kw(demNow)}（いま）が ${Gm.SUB_TAP_DOWN_H} 時間止まる</b>。低い kV の線の送り出し電圧を変える。</p>${oltcHint}${unitButtons(['transmission-1-U07'])}</div></details>`;
          }
          const vd = x.varDev || {};
          const mvarStr = (mv) => (mv >= 1 ? `${Math.round(mv * 10) / 10} Mvar` : `${Math.round(mv * 1000)} kvar`);
          const vNames = [
            vd.sync ? `同期調相機 ${vd.sync.mvar} Mvar` : '',
            vd.cap ? `コンデンサ ${mvarStr(Gm.shuntMvar(x, vd.cap))}（${Gm.SHUNT_MODES[vd.cap.mode] || '常に'}）` : '',
            vd.re ? `分路リアクトル ${mvarStr(Gm.shuntMvar(x, vd.re))}（${Gm.SHUNT_MODES[vd.re.mode] || '常に'}）` : '',
          ].filter(Boolean);
          const varRows = [];
          if (vd.sync) varRows.push(`<p class="small"><b>同期調相機</b>：${vd.sync.mvar} Mvar（${vd.sync.readyAt > t ? `工事中 あと${Mn.hoursText(vd.sync.readyAt - t)}` : '1.000 pu を保つ'}）</p>${syncInertia(g, vd.sync.mvar)}`);
          for (const kind of ['cap', 're']) {
            const it = vd[kind];
            if (!it) continue;
            const O = Gm.SUB_VAR_OPTS[kind];
            const isOn = it.auto != null ? it.auto : Gm.shuntActiveAt(it.mode || 'always', t);
            const vqcHoldNote = kind === 're' && vqcOn && x.vqcHold && x.vqcHold.t === t - 1
              ? `<p class="small">網の ${A.esc(Gm.nodeOf(g, x.vqcHold.town)?.name || x.vqcHold.town)} が ${x.vqcHold.v.toFixed(2)} pu なので、リアクトルは切らない</p>`
              : '';
            const vqcShuntNote = vqcOn && !(it.readyAt > t)
              ? `<p class="small"><b>VQC（指令所の段 6）が決めている</b>：いま ${isOn ? '入' : '切'}。あなたの設定（${Gm.SHUNT_MODES[it.mode || 'always'] || '常に'}）は段 6 が届かなくなったら戻る</p>${vqcHoldNote}`
              : '';
            const mBtns = Object.entries(Gm.SHUNT_MODES).map(([mk, ml]) => `<button class="btn small ${(it.mode || 'always') === mk ? 'on' : ''}" data-varmode="${x.id}:${kind}:${mk}">${ml}</button>`).join('');
            varRows.push(`<div class="gsideitem"><p class="small"><b>${O.name}</b>：${mvarStr(Gm.shuntMvar(x, it))}（${it.readyAt > t ? `工事中 あと${Mn.hoursText(it.readyAt - t)}` : isOn ? '投入中' : '待機中'}）</p>${vqcShuntNote}<div class="gseg">${mBtns}</div></div>`);
          }
          const varKey = `subvar-${x.id}`;
          const varBody = `${varRows.length ? varRows.join('') : '<p class="small">調相設備はまだ付いていません（大正から同期調相機、戦後復興からコンデンサ、275 kV の線と一緒に分路リアクトル）。</p>'}${unitButtons(VAR_UNITS)}`;
          const varHtml = `<div class="spread grow gsubrow"><details class="gsubrel" data-dsec="${varKey}"${detailOpen.has(varKey) ? ' open' : ''}><summary>調相設備：${vNames.length ? A.esc(vNames.join('・')) : 'なし'}</summary><div class="in">${varBody}</div></details><button class="btn small" data-subvar="${x.id}">調相を足す</button></div>`;
          acSubExtra = `${tapHtml}${varHtml}`;
        }
        return `<div class="gnodesub"><p class="spread grow"><span>変圧器 ${x.mva} MVA ・ ${stTxt}</span><button class="btn small" data-rm="sub:${x.id}">撤去</button></p><div class="spread grow gsubrow"><details class="gsubrel" data-dsec="${relKey}"${detailOpen.has(relKey) ? ' open' : ''}><summary>保護：${A.esc(ri.label)}${A.esc(pendTxt)}</summary><div class="in">${relBody}</div></details>${addBtn}</div>${vvHtml}${acSubExtra}</div>`;
      }).join('') : '<p class="small">なし（11 kV 以上の送電線をつなぐには変電所が要る）</p>'}
       <h3>電鉄用の変換所</h3>${convs.length ? convs.map((x) => `<p class="spread grow"><span>${Gm.CONVS[x.type].short} ${kw(x.kw)}${x.proto ? '（試作）' : ''} ・ ${stateOf(x, t) || `使用率 ${pct(g.last?.convs?.[id] || 0)}`}</span><button class="btn small" data-rm="conv:${x.id}">撤去</button></p>`).join('') : loads.some((l) => l.type === 'tram') ? '<p class="small warn">なし（電鉄を動かすには交流の変圧器と電鉄用の変換所が要る）</p>' : '<p class="small">なし（電鉄の直流 600 V に変換する設備）</p>'}`
    : '';
  const fcRows = fcs.length || n.fc ? fcSectionHtml(g, lc, id, fcs) : '';
  const hvdcRows = hvdcs.length
    ? `<h3>直流送電</h3>${hvdcs.map((x) => {
        const fl = g.last?.hvdcs?.[x.id];
        const nA = A.esc(Gm.nodeOf(g, x.a)?.name || x.a), nB = A.esc(Gm.nodeOf(g, x.b)?.name || x.b);
        const stTxt = x.downUntil > t && x.downWhy ? `${x.downWhy}で停止（あと ${Math.max(1, x.downUntil - t)}時間）` : stateOf(x, t) || (fl?.totalKw > 0.5 ? `${fl.dir === 'b2a' ? `${nB}→${nA}` : `${nA}→${nB}`} ${kw(fl.totalKw)}` : fl?.status === 'sameNet' ? '同じ網' : fl?.status === 'blackout' ? '片側停電' : '待機');
        return `<p class="spread grow"><button class="link" data-gohvdc="${x.id}">${A.esc(Gm.hvdcName(g, x))} ${kw(x.kw)}</button><small>${stTxt}</small><button class="btn small" data-rm="hvdc:${x.id}">撤去</button></p>`;
      }).join('')}`
    : '';
  const splitRows = Gm.isSplitSite(g, id) ? splitLinesHtml(g, id) : '';
  const hzRows = hzConvHtml(g, lc, id);
  const labRows = labs.length ? `<h3>研究所</h3>${labs.map((l) => `<p class="small"><b>${Gm.labName(g.era)}</b>（${l.readyAt > t ? `工事中・あと ${Mn.hoursText(l.readyAt - t)}` : '稼働中・研究の枠 +1'}）</p>`).join('')}` : '';
  const facilSum = [plants.length ? `発電所 ${plants.length}` : '', subs.length ? `変電所 ${subs.length}` : '', convs.length ? `変換所 ${convs.length}` : '', fcs.length ? `FC ${fcs.length}` : '', hvdcs.length ? `直流 ${hvdcs.length}` : '', labs.length ? `研究所 ${labs.length}` : ''].filter(Boolean).join('・') || 'なし';
  h += dSec('facil', '設備', facilSum, `<h3>発電所</h3>${plantRows}${subRows}${fcRows}${hvdcRows}${labRows}${Cu.nodeCtrlRows(g, id)}${splitRows}${hzRows}`);
  const busS = busSec(g, id); // 1.77.0
  if (busS) h += dSec('bus', `母線${info('bus')}`, busS.sum, `${busS.body}${unitButtons(Gm.BUS_UNITS)}`);

  // 畳める見出し：需要・投資・記念の建物（町のみ）
  if (n.town) {
    const rep = g.rep[id] ?? 1;
    const total = loads.reduce((x, l) => x + l.kw, 0);
    const pend = g.apps.filter((a) => a.town === id);
    const held = pend.filter((a) => a.held).map((a) => a.id);
    for (const l of loads) if (PIC[`load_${l.type}`]) seen(PIC[`load_${l.type}`]);
    const demBody = `<p class="small"><b>需要の合計 ${kw(total)}</b>（受けている分）${st ? ` ・ いま ${kw(st.d)}` : ''}</p>
      ${st && st.d > 1e-6 ? `<p class="small">${townSupplyText(g, id, st)}</p>` : ''}
      ${loads.length || held.length ? outlookHtml(g, lc, id, held, false) : ''}
      ${pend.length ? `<p><button class="btn small" data-goapp="${pend[0].id}">この町の申し込み（${pend.length}件）を見る</button></p>` : ''}
      ${loads.length ? loads.map((l) => {
        const pfOk = Gm.loadHasGoodPf(l);
        const mTag = l.mach?.modelId ? `・${l.mach.modelId}` : '';
        const infoTxt = Gm.LOADS[l.type].pfFixed
          ? `（力率 ${pfOk ? Gm.LOADS[l.type].pfFixed : Gm.LOADS[l.type].pf}${l.mach && !l.mach.auto && l.mach.start === 'inv' ? '・インバータ' : ''}${mTag}）`
          : l.type === 'tram'
            ? `（${Gm.tramVolt(g)}・変換所が要る）`
            : '';
        return `<p class="spread grow gloadrow"><span>${pic(`load_${l.type}`, 'mini gloadpic')}<span>${Gm.LOADS[l.type].name} ${kw(l.kw)}${infoTxt}</span></span>${Gm.LOADS[l.type].pfFixed && !pfOk ? `<button class="btn small" data-cap="${l.id}">進相コンデンサ</button>` : ''}</p>`;
      }).join('') : '<p class="small">まだありません</p>'}
      ${st ? `<p class="small">届いている割合 ${pct(st.r)} ・ 町の信用 ${pct(rep)}${rep < 1 ? '（停電があると下がり、1か月で戻る）' : ''}</p>` : ''}
      ${st && st.d > 1e-6 && st.dc != null ? `<p class="small">${townSrcText(st)}</p>` : ''}`;
    h += dSec('demand', '需要', `${kw(total)}${pend.length ? `・申込 ${pend.length}` : ''}`, demBody + nightTownLine(g, id) + roofTownHtml(g, id) + cellTownHtml(g, id) + hotTownHtml(g, id) + drTownHtml(g, id, loads));
    if (Gm.townActive(g, n) && Gm.nodeOpen(g, n)) {
      h += bustleLine(g, id); // 1.31.0 賑わいの段
      h += dSec('invest', '町への投資', `${Gm.investLevel(g, id)}／${Gm.INVEST_MAX}段`, investRow(g, id));
      h += dSec('decor', '記念の建物', `${Gm.decorsOf(g, id).length}／${Gm.DECOR_MAX}`, decorRowHtml(g, id));
    }
  }

  // 畳める見出し：史実と出典
  if (Gm.isJapan(g)) {
    const hLabel = n.campus || n.id === 'tk-kanda' ? '史実（大学）と出典' : '史実と出典';
    const hSum = n.game ? '架空の地点' : refTag(n.conf);
    h += dSec('hist', hLabel, hSum, historyInnerHtml(n));
  }

  // 畳める見出し：撤去（ある時だけ）
  const rmList = Mn.removables(g, id);
  if (rmList.length) {
    h += dSec('rm', '撤去', `${rmList.length}件`, rmList.map((r) => `<p class="spread grow"><span>${A.esc(r.name)}</span><button class="btn small" data-rm="${r.kind}:${r.id}">撤去</button></p>`).join(''));
  }

  return {
    title: `${A.esc(n.name)}${!Gm.townActive(g, n) || !Gm.nodeOpen(g, n) ? ` <span class="tag">${eraName(Gm.isJapan(g) ? Gm.openEra(g, n) : n.era)}から</span>` : ''}`,
    html: h,
    bind: ({ $, onAll }) => {
      onAll('[data-plantview]', 'click', (e) => openPlantFromGrid(e.currentTarget.dataset.plantview)); // 1.35.0 発電所を見る
      onAll('[data-opentown]', 'click', (e) => {
        const tid = e.currentTarget.dataset.opentown;
        setPanel(null);
        openTownView(tid);
      });
      onAll('[data-buildhere]', 'click', () => {
        U.sel = { kind: 'node', id, branch: 'build', detail: false, anim: 'branch' };
        syncSheet();
        drawMenu();
      });
      onAll('[data-fixsub]', 'click', (e) => enterBuild('sub', 'tr', e.currentTarget.dataset.fixsub, true));
      onAll('[data-fixconv]', 'click', (e) => openConvBuild(e.currentTarget.dataset.fixconv));
      onAll('[data-sources]', 'click', sourcesSheet);
      onAll('[data-golist]', 'click', () => setPanel('list'));
      onAll('[data-goapp]', 'click', (e) => goApp(e.currentTarget.dataset.goapp));
      bindSpend(onAll);
      onAll('[data-cap]', 'click', (e) => capDialog(e.currentTarget.dataset.cap));
      onAll('[data-drset]', 'click', async (e) => {
        const r = Gm.setDrContract(G(), id, e.currentTarget.dataset.drset === 'on');
        if (!r.ok) return A.toast(r.why);
        await save();
        drawDetail(true);
        band(r.on ? '需給調整契約を結んだ' : '需給調整契約をやめた');
      });
      onAll('[data-surset]', 'click', async (e) => {
        const want = e.currentTarget.dataset.surset === 'on';
        if (want === !Gm.surplusOf(G(), id)?.off) return;
        const r = Gm.setSurplusContract(G(), id, want);
        if (!r.ok) return A.toast(r.why);
        await save();
        drawDetail(true);
        band(r.on ? '余った電気の契約を結んだ' : '余った電気の契約をやめた');
      });
      onAll('[data-rm]', 'click', (e) => removeDialog(...e.currentTarget.dataset.rm.split(':')));
      onAll('[data-gohvdc]', 'click', (e) => (setPanel(null), openSel('hvdc', e.currentTarget.dataset.gohvdc, true)));
      Cu.bindCtrlLinks(onAll); // 1.15.0 指令所・マイクロ波の詳細へ
      onAll('[data-hzconv]', 'click', () => hzConvDialog(id));
      onAll('[data-busswap]', 'click', () => busDialog(id)); // 1.77.0
      onAll('[data-bwork]', 'click', (e) => bessWorkDialog(...e.currentTarget.dataset.bwork.split(':'))); // 1.76.0
      onAll('[data-dualhz]', 'click', (e) => dualHzDialog(e.currentTarget.dataset.dualhz));
      onAll('[data-swdual]', 'click', async (e) => {
        const [pid, hz] = e.currentTarget.dataset.swdual.split(':');
        const r = Gm.switchDualHz(G(), pid, Number(hz));
        if (!r.ok) return A.toast(r.why);
        await save();
        drawMap();
        if (U.sel?.detail) drawDetail(true);
        else if (U.panel) drawPanel(true);
        band(`両サイクル発電所を ${r.side} Hz 側へ切り替えた（1時間出力 0）`);
      });
      onAll('[data-lineside]', 'click', async (e) => {
        const [lid, side] = e.currentTarget.dataset.lineside.split(':');
        const r = Gm.setLineSide(G(), lid, id, Number(side));
        if (!r.ok) return A.toast(r.why);
        await save();
        drawMap();
        if (U.sel?.detail) drawDetail(true);
        else if (U.panel) drawPanel(true);
        band(`線の接続を ${side} Hz 側にした`);
      });
      onAll('[data-townside]', 'click', async (e) => {
        const side = Number(e.currentTarget.dataset.townside);
        if (!G().townSide) G().townSide = {};
        G().townSide[id] = side;
        await save();
        drawMap();
        if (U.sel?.detail) drawDetail(true);
        else if (U.panel) drawPanel(true);
        band(`${n.name}の町の接続を ${side} Hz 側にした`);
      });
      onAll('[data-fcdir]', 'click', async (e) => {
        const dir = e.currentTarget.dataset.fcdir;
        const cur = G().fcCtrl?.[id] || { dir: '50to60', kw: 0 };
        Gm.setFcPlan(G(), id, { dir, kw: cur.kw || 0 });
        await save();
        if (U.sel?.detail) drawDetail(true);
        else if (U.panel) drawPanel(true);
      });
      onAll('[data-fcmw]', 'input', (e) => {
        const lbl = $('[data-fcmwv]');
        if (lbl) lbl.textContent = `${e.target.value} MW`;
      });
      onAll('[data-fcmw]', 'change', async (e) => {
        const mw = Number(e.target.value);
        const cur = G().fcCtrl?.[id] || { dir: '50to60', kw: 0 };
        Gm.setFcPlan(G(), id, { dir: cur.dir || '50to60', kw: mw * 1000 });
        await save();
        if (U.sel?.detail) drawDetail(true);
        else if (U.panel) drawPanel(true);
        band(`FC の計画送電を ${mw ? `${cur.dir === '60to50' ? '60→50' : '50→60'} Hz ${mw} MW` : '0 MW'} にした`);
      });
      onAll('[data-fczero]', 'click', async () => {
        const cur = G().fcCtrl?.[id] || { dir: '50to60', kw: 0 };
        Gm.setFcPlan(G(), id, { dir: cur.dir || '50to60', kw: 0 });
        await save();
        if (U.sel?.detail) drawDetail(true);
        else if (U.panel) drawPanel(true);
        band('FC の計画送電を 0 MW にした');
      });
      onAll('[data-insp]', 'click', (e) => {
        const [pid, si] = e.currentTarget.dataset.insp.split(':');
        const r = Gm.setInspectSeason(g, pid, Number(si));
        if (r.ok) {
          save();
          if (U.sel?.detail) drawDetail(true);
          else if (U.panel) drawPanel(true);
          A.toast(`定期検査の時期を${Gm.SEASONS[r.season]}にした`);
        } else A.toast(r.why);
      });
      onAll('[data-govm]', 'click', (e) => {
        const [pid, mode] = e.currentTarget.dataset.govm.split(':');
        const p = G().plants.find((x) => x.id === pid);
        const cur = govDraft.get(pid) || Gm.plantGov(p);
        govDraft.set(pid, { mode, droop: cur.droop });
        detailOpen.add(`gov-${pid}`);
        drawDetail(true);
      });
      onAll('[data-govd]', 'click', (e) => {
        const [pid, d] = e.currentTarget.dataset.govd.split(':');
        const p = G().plants.find((x) => x.id === pid);
        const cur = govDraft.get(pid) || Gm.plantGov(p);
        govDraft.set(pid, { mode: cur.mode, droop: Number(d) });
        detailOpen.add(`gov-${pid}`);
        drawDetail(true);
      });
      onAll('[data-govapply]', 'click', async (e) => {
        const pid = e.currentTarget.dataset.govapply;
        const p = G().plants.find((x) => x.id === pid);
        const draft = govDraft.get(pid);
        if (!p || !draft) return;
        const r = Gm.setPlantGov(G(), learningNow(), pid, draft);
        if (!r.ok) return A.toast(r.why);
        govDraft.delete(pid);
        await save();
        drawDetail(true);
        act('plantGov', { plant: p, gov: r.gov });
      });
      onAll('[data-subopt]', 'click', (e) => subOptDialog(e.currentTarget.dataset.subopt));
      onAll('[data-subvar]', 'click', (e) => subVarDialog(e.currentTarget.dataset.subvar));
      onAll('[data-pvset]', 'click', async (e) => {
        const [pid, vs] = e.currentTarget.dataset.pvset.split(':');
        const r = Gm.setPlantVSet(G(), learningNow(), pid, Number(vs));
        if (!r.ok) return A.toast(r.why);
        await save();
        drawDetail(true);
        band(`発電所の送り出し電圧を ${r.vSet.toFixed(3)} pu にした`);
      });
      onAll('[data-pnostop]', 'click', async (e) => {
        const [pid, flg] = e.currentTarget.dataset.pnostop.split(':');
        const r = Gm.setPlantNoStop(G(), learningNow(), pid, flg === '1');
        if (!r.ok) return A.toast(r.why);
        await save();
        drawDetail(true);
        band(r.noStop ? '電圧のために止めない指定にした' : '電圧のために止めない指定を外した');
      });
      onAll('[data-pcond]', 'click', async (e) => {
        const [pid, flg] = e.currentTarget.dataset.pcond.split(':');
        const r = Gm.setPlantCondMode(G(), learningNow(), pid, flg === '1');
        if (!r.ok) return A.toast(r.why);
        await save();
        drawDetail(true);
        band(r.condMode ? '止まっているときの調相運転を入にした' : '調相運転を切にした');
      });
      onAll('[data-vv]', 'click', (e) => vvDialog(e.currentTarget.dataset.vv));
      onAll('[data-subtap]', 'click', (e) => {
        const [sid, tap] = e.currentTarget.dataset.subtap.split(':');
        subTapDialog(sid, Number(tap));
      });
      onAll('[data-oltc]', 'click', async (e) => {
        const [sid, tv] = e.currentTarget.dataset.oltc.split(':');
        const r = Gm.setSubTapTarget(G(), learningNow(), sid, Number(tv));
        if (!r.ok) return A.toast(r.why);
        await save();
        drawDetail(true);
        band(`負荷時タップの目標を ${r.target.toFixed(3)} pu にした`);
      });
      onAll('[data-varmode]', 'click', async (e) => {
        const [sid, kind, mode] = e.currentTarget.dataset.varmode.split(':');
        const r = Gm.setSubVarMode(G(), learningNow(), sid, kind, mode);
        if (!r.ok) return A.toast(r.why);
        await save();
        drawDetail(true);
        band(`${Gm.SUB_VAR_OPTS[kind].short}の運転時間を「${Gm.SHUNT_MODES[mode]}」にした`);
      });
    },
  };
}
// ---- 1.13.0 地点の詳細：周波数変換所（FC）の節（一覧・今の送電・つまみ・応援統計・単元） ----
function fcSectionHtml(g, lc, id, fcs) {
  const t = g.t;
  const rows = fcs
    .map((x) => {
      const D = Gm.FCS[x.type];
      const st = x.downUntil > t && x.downWhy ? `${x.downWhy}で停止（あと ${Math.max(1, x.downUntil - t)}時間）` : stateOf(x, t) || `運転可（効率 ${(Gm.fcEff(x) * 100).toFixed(1)}%）`;
      return `<p class="spread grow"><span>${D.short} ${kw(x.kw)}${x.proto ? '（試作）' : ''} ・ ${st}</span><button class="btn small" data-rm="fc:${x.id}">撤去</button></p>`;
    })
    .join('');
  if (!fcs.length) return `<h3>周波数変換所（FC）</h3><p class="small">なし（50 Hz と 60 Hz の網をつなぐ変換所を建てられる場所）</p>`;
  const ready = fcs.filter((x) => x.readyAt <= t);
  const capKw = ready.reduce((a, x) => a + x.kw, 0);
  const capMw = Math.round(capKw / 1000);
  const activeKw = ready.filter((x) => x.downUntil <= t).reduce((a, x) => a + x.kw, 0);
  const fl = g.last?.fcs?.[id];
  let status = '';
  if (!ready.length) {
    status = '<p class="small">工事中（完成すると 50 Hz 側と 60 Hz 側の間で送電できる）</p>';
  } else if (fl?.status === 'oneSide') {
    status = '<p class="warn small">両側の網の線が要る（50 Hz 側と 60 Hz 側の交流の線をつなぐと動く）</p>';
  } else if (fl?.status === 'sameHz') {
    status = '<p class="small">両側が同じ周波数。FC は要らない</p>';
  } else if (fl?.status === 'blackout') {
    status = '<p class="warn small">片側の網が全域停電のため送れない（他励式の変換器は交流側の電圧が要る）</p>';
  } else if (fl?.status === 'down') {
    status = '<p class="warn small">修理中のため送れない</p>';
  } else if (fl?.totalKw > 0.5) {
    const dirTxt = fl.dir === '50to60' ? '50 Hz → 60 Hz' : '60 Hz → 50 Hz';
    const parts = [fl.planKw > 0.5 ? `計画 ${kw(fl.planKw)}` : '', fl.helpKw > 0.5 ? `応援 ${kw(fl.helpKw)}` : ''].filter(Boolean).join(' ＋ ');
    status = `<p class="small">いまの送電：<b>${dirTxt} ${kw(fl.totalKw)}</b>（${parts}） ・ 変換の損失 ${kw(fl.loss)}（効率 ${(fl.eff * 100).toFixed(1)}%）</p>`;
  } else {
    status = `<p class="small">待機中（使える容量 ${kw(activeKw)}）。どちらかの網が足りなくなると自動で応援する。</p>`;
  }
  const ctrl = g.fcCtrl?.[id] || { dir: '50to60', kw: 0 };
  const dir = ctrl.dir === '60to50' ? '60to50' : '50to60';
  const planMw = Math.min(capMw, Math.max(0, Math.round(((ctrl.kw || 0) / 1000) / 10) * 10));
  const stat = g.fcStat?.[id];
  const statHtml = stat && (stat.todayCount || stat.yearCount)
    ? `<p class="small">自動応援の記録：今日 ${stat.todayCount || 0}回（${kwh(stat.todayKwh || 0)}） ／ 今年 ${stat.yearCount || 0}回（${kwh(stat.yearKwh || 0)}）</p>`
    : '';
  const knob = ready.length
    ? `<div class="gfcbox">
        <p class="small"><b>計画送電（つまみ）</b>：自動応援はいつでも動く。ここで指定した分は毎日流す。</p>
        <div class="gseg">${[['50to60', '50 Hz → 60 Hz'], ['60to50', '60 Hz → 50 Hz']].map(([k, lb]) => `<button class="btn small ${dir === k ? 'on' : ''}" data-fcdir="${k}">${lb}</button>`).join('')}</div>
        <label class="row gfcslider"><input type="range" min="0" max="${capMw}" step="10" value="${planMw}" data-fcmw><b data-fcmwv>${planMw} MW</b>${planMw > 0 ? '<button class="btn small" type="button" data-fczero>0 に戻す</button>' : ''}</label>
      </div>`
    : '';
  const units = [...new Set([...((lc.tables || Gm.gridTables(null)).gate.fc || []), ...perfUnitsOf(lc, 'fc')])];
  return `<h3>周波数変換所（FC）</h3>${rows}${status}${knob}${statHtml}${unitButtons(units)}`;
}
// ---- 1.13.0 分割地点（FC・両サイクル）につながる線の 50 Hz 側 / 60 Hz 側 ----
function splitLinesHtml(g, id) {
  const acLines = g.lines.filter((l) => !Gm.LINES[l.kind].dc && (l.a === id || l.b === id));
  const n = Gm.nodeOf(g, id);
  const rows = acLines
    .map((l) => {
      const other = Gm.nodeOf(g, l.a === id ? l.b : l.a)?.name || '';
      const side = Gm.lineSideAt(l, id);
      const btns = [50, 60].map((hz) => `<button class="btn small ${side === hz ? 'on' : ''}" data-lineside="${l.id}:${hz}">${hz} Hz 側</button>`).join('');
      return `<div class="gsideitem"><p class="small"><b>${A.esc(other)}への線</b>（${Gm.lineShort(l)}）${side ? '' : ' <b class="gneg">未選択</b>'}</p><div class="gseg">${btns}</div></div>`;
    })
    .join('');
  const townRow = n?.town
    ? `<div class="gsideitem"><p class="small"><b>この町の需要・変圧器</b>（いま ${(g.townSide?.[id] || 50)} Hz 側）</p><div class="gseg">${[50, 60].map((hz) => `<button class="btn small ${(g.townSide?.[id] || 50) === hz ? 'on' : ''}" data-townside="${hz}">${hz} Hz 側</button>`).join('')}</div></div>`
    : '';
  if (!rows && !townRow) return '';
  return `<h3>50 Hz 側・60 Hz 側の振り分け</h3><p class="small">この地点は 50 Hz 側と 60 Hz 側に分かれています。それぞれの線をどちらの網につなぐか選べます。</p>${rows}${townRow}`;
}
// ---- 1.13.0 両サイクル発電所の追加工事ダイアログ ----
// 1.76.0 蓄電池の工事（電池の取り替え・タンクの追加）
function bessWorkDialog(plantId, k) {
  const g = G(), lc = learningNow(), q = Gm.quoteBessWork(g, lc, plantId, k);
  if (!q.ok) return A.toast(q.why);
  sheet(
    `${bessWorkHtml(q)}${costRowHtml(q, g, lc)}
    <p class="small">残高 ${coinText(balance())}${q.yen > 0 ? ` ・ 収益 ${yenShort(g.yen)}` : ''}</p>${yenPayHtml(q, g, lc, '工事を始める')}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-bgo]', 'click', (e) => pay(q, `${Gm.BESS_WORK_NAME[k]}（${Gm.nodeOf(g, q.plant.site).name}）`, () => Gm.startBessWork(G(), learningNow(), plantId, k), null, 'bessWork', e.currentTarget.dataset.bgo));
    },
  );
}
function dualHzDialog(plantId) {
  const g = G(), lc = learningNow();
  const p = g.plants.find((x) => x.id === plantId);
  if (!p) return;
  const q = Gm.quoteDualHz(g, lc, plantId);
  sheet(
    `<h2>両サイクル発電所にする</h2>
    <p>${A.esc(Gm.nodeOf(g, p.site).name)}の${Gm.PLANTS[p.type].short} ${kw(p.kw)}に追加工事をして、50 Hz と 60 Hz のどちらにも出せるようにする。</p>
    <p class="small">${A.esc(Gm.DUAL_HZ_NOTE)}</p>
    ${q.ok
      ? `${costRowHtml(q, g, lc)}
         <p class="small">残高 ${coinText(balance())}${q.yen > 0 ? ` ・ 収益 ${yenShort(g.yen)}` : ''}${q.proto ? ' ・ 試作：次の時代の工事を先取り。費用3倍' : ''}</p>
         <p class="small">完成後は、この地点から 50 Hz の線と 60 Hz の線の両方を引ける（発電所は手動で選んだ片方だけへ送る。切り替えると 1 時間出力 0）。</p>
         ${yenPayHtml(q, g, lc, '工事を始める')}`
      : whyHtml(q)}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-bgo]', 'click', (e) => pay(q, `両サイクル工事（${Gm.nodeOf(g, p.site).name}）`, () => Gm.startDualHz(G(), learningNow(), plantId), null, 'dualHz', e.currentTarget.dataset.bgo));
    },
  );
}
// ---- 1.10.0 周波数をそろえる工事：地点の詳細（その地点の交流の網に、周波数の決まった交流の発電機があるとき） ----
function hzConvHtml(g, lc, id) {
  const T = Gm.hzConvTarget(g, id);
  if (!T.from || !T.plants.length) return '';
  const w = T.plants.map((p) => Gm.hzWorkOf(g, p.id)).find(Boolean);
  const head = `<h3>周波数</h3><p class="small">この地点の交流の網：<b>${T.from} Hz</b>（交流の発電機 ${T.plants.length}台${T.nodes.size > 1 ? `・地点 ${T.nodes.size}` : ''}）</p>`;
  if (w) return `${head}<p class="small gconv">周波数をそろえる工事中：${w.from} Hz → ${w.to} Hz（あと${Mn.hoursText(w.until - g.t)}）。工事の間、発電機の出力は 8 割まで</p>`;
  const q = Gm.quoteHzConv(g, lc, id);
  if (q.era) return head;
  return `${head}<button class="btn gwide" data-hzconv>周波数をそろえる工事（${T.from} Hz → ${T.to} Hz）<small>${q.ok ? `${A.num(q.cost)} コイン${q.yen > 0 ? `＋${yenShort(q.yen)}` : ''} ・ ${q.days}日${Mn.realText(q.days * 24)}${q.proto ? ' ・ 試作' : ''}` : A.esc(q.why)}</small></button>`;
}
// 1.81.0 需給・運転のパネルからも同じ確認の画面を開く。short＝需給の「網ごと」の行に付ける小さなボタン
export function hzNetBtn(g, lc, x, short = false) {
  if (x.work) return `<small class="gconv">周波数をそろえる工事中：${x.work.from} Hz → ${x.work.to} Hz ・ あと${Mn.hoursText(x.work.until - g.t)}</small>`;
  const q = Gm.quoteHzConv(g, lc, x.id);
  if (q.era) return '';
  if (short) return `<button class="btn small ghznet" type="button" data-hznet="${x.id}">${x.hz} Hz → ${x.to} Hz に変える工事</button>`;
  return `<button class="btn gwide" type="button" data-hznet="${x.id}">周波数をそろえる工事（${x.hz} Hz → ${x.to} Hz）<small>${q.ok ? `${A.num(q.cost)} コイン${q.yen > 0 ? `＋${yenShort(q.yen)}` : ''} ・ ${q.days}日${Mn.realText(q.days * 24)}${q.proto ? ' ・ 試作' : ''}` : A.esc(q.why)}</small></button>`;
}
export const bindHzNet = (onAll) => onAll('[data-hznet]', 'click', (e) => hzConvDialog(e.currentTarget.dataset.hznet));
function hzConvDialog(id) {
  const g = G(), lc = learningNow();
  const q = Gm.quoteHzConv(g, lc, id);
  const T = Gm.hzConvTarget(g, id);
  const to = q.to || T.to;
  sheet(
    `<h2>周波数をそろえる工事</h2>
    <p>${A.esc(Gm.nodeOf(g, id).name)}の交流の網（線でつながった範囲）の発電機を、<b>${T.from} Hz → ${to} Hz</b> に改造する。発電機の回転の速さ（極数）を変え、変圧器や需要家の機器も取り替える。</p>
    ${q.ok ? `<p class="small">変える発電機 ${q.plants.length}台 ・ 網の変電所 ${q.subs}か所</p>
    ${costRowHtml(q, g, lc)}
    <p class="small">残高 ${coinText(balance())}${q.yen > 0 ? ` ・ 収益 ${yenShort(g.yen)}` : ''} ・ 工期 ${q.days}日${Mn.realText(q.days * 24)}（20日 ＋ 発電機 1台につき 5日）${q.proto ? ' ・ 試作：次の時代の工事を先取り。費用3倍' : ''}</p>
    <p class="small">費用＝網の交流の発電機の建設費の合計 × 0.3 ＋ 網の変電所の建設費の合計 × 0.1。工事の間、その発電機の<b>出力の上限は 8 割</b>（順に止めて改造するため）。変えるのは今この網にある発電機だけ（工事中に建てた発電所は元の周波数のまま）。</p>
    <p class="gwarnhz">周波数の違う網と交流の線でつなぐと脱調する。工事が終われば、${to} Hz の網とつなげる（切れていた線は「入れ直す」）。</p>
    <p class="small">史実：九州では 50 Hz と 60 Hz が混ざっていたため、60 Hz にそろえる工事を第1期（1949〜1951）・第2期（1954〜1960）に行った（S17）。</p>
    ${yenPayHtml(q, g, lc, '工事を始める')}` : whyHtml(q)}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-bgo]', 'click', (e) => pay(q, `周波数をそろえる工事（${q.from} Hz → ${q.to} Hz）`, () => Gm.startHzConv(g, lc, id), null, 'hzConv', e.currentTarget.dataset.bgo));
    },
  );
}

// ---- 1.6.0 史実の表示：地点の史実の年と1行・出典・確かめたかどうか・位置はおおよそ。ゲームの値は「ゲーム」と分ける ----
// 'ok'＝出典で確かめた／'ref'＝参考（確かめきれていない）／''＝ゲームの地点
export const confOf = (c) => (/^確認済み/.test(c || '') ? 'ok' : c === 'ゲームの地点' ? '' : 'ref');
const refTag = (c) => (confOf(c) === 'ref' ? '参考' : '');
// 水力の諸元の印：「出力は確かめた。水量は未確認」→「水量は参考」。全部確かめたものは何も付けない
export const hydroRef = (c) => (c || '').split('。').filter((x) => /未確認/.test(x)).map((x) => x.replace('未確認', '参考')).join('。');
function historyInnerHtml(n) {
  const rows = [];
  if (n.game) rows.push('<p class="small">架空の地点（川の名前は実在）</p>');
  else if (n.fact) rows.push(`<p class="small">${n.year && !n.fact.startsWith(String(n.year)) ? `${n.year}年 ` : ''}${A.esc(n.fact)}</p>`);
  else if (n.year) rows.push(`<p class="small">${n.hydro ? `運転開始 ${n.year}年` : `${n.year}年`}</p>`);
  for (const f of J.nodeFacts(n.id)) rows.push(`<p class="small">${A.esc(f.text)}（出典 ${A.esc(f.src)}）</p>`); // 1.15.0
  if (n.hydro) rows.push(`<p class="small">使える水の上限 ${kw(n.hydro)}：${n.limitBy === 'ゲーム' ? 'ゲーム用に決めた値' : '今の最大出力（運転開始のころとは違う）'}</p>`);
  if (n.hH || n.hQ || n.hTurb || n.hUnits || n.hRpm) {
    const hParts = [];
    if (n.hH > 0) {
      const hLbl = n.hHKind === '最大' ? '最大有効落差' : n.hHKind === '基準' ? '基準有効落差' : n.hHKind === '建設時' ? '有効落差（建設時）' : '有効落差';
      hParts.push(`${hLbl} ${n.hH} m`);
    }
    if (n.hQ > 0) hParts.push(`最大使用水量 ${n.hQ} m³/s`);
    if (n.hTurb) hParts.push(`${Gm.TURBINES[n.hTurb]?.name || n.hTurb}${n.hUnits > 0 ? ` ${n.hUnits} 台` : ''}`);
    else if (n.hUnits > 0) hParts.push(`${n.hUnits} 台`);
    if (n.hRpm) hParts.push(`回転数 ${n.hRpm} rpm`);
    const meta = [n.hSrc ? `出典 ${n.hSrc}` : '', hydroRef(n.hConf)].filter(Boolean).join('・');
    rows.push(`<p class="small">${A.esc(hParts.join('・'))}${meta ? `（${A.esc(meta)}）` : ''}</p>`);
  }
  if (n.hStart) rows.push(`<p class="small">${A.esc(n.hStart)}</p>`);
  if (n.gone) rows.push('<p class="small">今は廃止</p>');
  const conf = refTag(n.conf);
  rows.push(`<p class="small gsrc">${n.src ? `出典 ${A.esc(n.src)}${conf ? `（${conf}）` : ''} ・ ` : ''}位置はおおよそ ${info('values')} <button class="link" data-sources>出典の一覧</button></p>`);
  return rows.join('');
}
function historyHtml(n) {
  return `<h3>${n.campus || n.id === 'tk-kanda' ? '史実（大学）' : '史実'}</h3>${historyInnerHtml(n)}`;
}
export function sourcesSheet() {
  sheet(
    `<h2>出典の一覧</h2>
    <p class="small">「参考」は、出典で確かめきれていない年や値です。発電所の大きさ・費用・需要などは、ゲーム用に決めた値です。</p>
    <ul class="gsources">${J.SOURCES.map(([k, name, url]) => `<li><b>${k}</b> ${A.esc(name)}${url ? `<br><small>${A.esc(url)}</small>` : ''}</li>`).join('')}</ul>
    <p class="small">地図：海岸線・川・湖は「地球地図日本」（国土地理院、第2.2版ベクタ・1:100万）を加工して作成（国土地理院コンテンツ利用規約）。ダム湖は今のものなので描いていません。県境は Natural Earth（1:10m。パブリックドメイン）で、今のもの（明治の細かな違いは描き分けていません）。主な島だけを描いています。標高の塗り分け：NOAA ETOPO 2022（米国政府のデータ）。地形・景色（田畑・林・市街地）は見た目だけで、建てられる場所や費用には使っていません。市街地の広がりは、その町に届いている需要から決めた絵です。地点の位置はおおよそです。</p>
    <p class="small"><small>出典：国土地理院ウェブサイト（https://www.gsi.go.jp/kankyochiri/gm_jpn.html）</small></p>`,
  );
}

// 周波数の選択（1.6.0：系統ごと）。まだ周波数のない網に、交流の発電機を初めて建てるとき。建てるとその網の周波数になる
export function hzDialog(after) {
  sheet(
    `<h2>周波数を選ぶ</h2>
    <p>交流の発電機を、どこから買うか。建てると<b>この網（線でつながった範囲）の周波数</b>になり、あとから変えられません。周波数の違う網と交流の線でつなぐと、脱調して保護装置で切れます（電気は送れません）。</p>
    <div class="gbtns2">
      <button class="btn big" data-hz="50">ドイツ製<small>50 Hz</small></button>
      <button class="btn big" data-hz="60">アメリカ製<small>60 Hz</small></button>
    </div>
    <p class="small">史実：1895年、東京の浅草の火力がドイツ製の 50 Hz、1897年、大阪の幸町がアメリカ製の 60 Hz の発電機を入れたことが、今の東西の周波数の違いの始まり（S1・S2）。どちらを選んでも性能は同じで、違いが効くのは網どうしをつなぐとき。</p>`,
    ({ onAll, close }) =>
      onAll('[data-hz]', 'click', async (e) => {
        if (U.B?.kind === 'plant') U.B.hz = Number(e.currentTarget.dataset.hz);
        close();
        after();
      }),
  );
}

// 1.53.0 町の詳細：肥料工場の電解槽（余ったときだけ使う契約）
export function cellTownHtml(g, id) {
  const c = Gm.surplusOf(g, id);
  if (!c) return Gm.townCell(g, id) ? '<h3>肥料工場の電解槽</h3><p class="small">工場の契約のうちの電気で、いつも動いている。町の需要には入っている。</p>' : '';
  const on = !c.off;
  const now = on ? g.last?.surplus?.[id] || 0 : 0;
  const y = Gm.surplusYesterday(g, id);
  const n0 = (v) => Math.round(v).toLocaleString('ja-JP');
  const why = { line: '線の容量がいっぱいなので休み', short: '電気が足りないので休み', none: '電気が余っていないので休み' };
  const st = !on ? '契約をやめているので休み' : now > 0.5 ? `いま ${kw(now)}（最大 ${kw(c.kw)}）` : why[g.last?.surplusWhy?.[id]] || why.none;
  return `<h3>肥料工場の電解槽${info('surplus')}</h3>
    <p class="small"><b>${st}</b>${on && now > 0.5 && g.last?.surplusWhy?.[id] === 'line' ? '・線の容量がいっぱいなので弱めている' : ''}</p>
    ${y ? `<p class="small">きのうの水素 ${n0(y.h2)} Nm³（1 日の目標の ${Math.round((y.h2 / Gm.CELL_Q) * 100)}%・動いた時間 ${y.h} 時間）<br>きのうの売り上げ ${yen(y.yen)}（1 kWh ${Gm.SURPLUS_YEN} 円）</p>` : ''}
    <p class="small">余ったときだけ使う契約：<span class="gseg"><button class="btn small ${on ? 'on' : ''}" data-surset="on">する</button><button class="btn small ${on ? '' : 'on'}" data-surset="off">しない</button></span></p>`;
}

// 1.55.0 町の詳細：染物工場の湯
export function hotTownHtml(g, id) {
  const c = Gm.townHot(g, id);
  if (!c) return '';
  const st = c.now > 0.5 ? `いま ${kw(c.now)}` : c.ev.night ? 'いまは休み（夜の 22〜6 時に沸かす）' : 'いまは休み（昼の 8〜16 時に沸かす）';
  return `<h3>染物工場の湯${info('heatpump')}</h3>
    <p class="small"><b>${Gm.HOT_SRC[c.d.src].name}・${Gm.HOT_USE[c.d.tank].short}・${st}</b></p>
    ${c.ev.night ? `<p class="small">槽の湯 ${Math.round(c.level * 100)}%。この分の料金は 1 kWh ${c.ev.rate} 円</p>` : ''}`;
}

// 1.28.0 町の詳細の工場の欄：需給調整契約（高度成長から）。選ぶ前は材料だけ、選んだ後は結果を出す
function drTownHtml(g, id, loads) {
  if (!Gm.drOpen(g) || !loads.some((l) => l.type === 'factory')) return '';
  const share = Gm.drShare(g, id);
  const why = `<p class="small">${Gm.DR_WHY}。${Gm.DR_RULE}。</p>`;
  if (!(share > 0)) return `<h3>需給調整契約</h3><p class="small">この町の工場の相談で電動機を納めると結べる（1 件で工場の需要の ${Math.round(Gm.DR_STEP * 100)}%、上限 ${Math.round(Gm.DR_CAP * 100)}%）。</p>${why}`;
  const on = Gm.drOn(g, id);
  const ableNow = Gm.drAbleKw(g, id, g.t);
  const day0 = Math.floor(g.t / 24) * 24;
  let ableKwh = 0;
  for (let h = 0; h < 24; h++) ableKwh += Gm.drAbleKw(g, id, day0 + h);
  const discDay = ableKwh * Gm.LOADS.factory.rate * Gm.DR_DISC;
  const st = g.dr?.stat?.[id];
  const res = on || st
    ? `<p class="small">これまで：下げた時間 ${st?.h || 0} 時間・下げた量 ${kwh(st?.kwh || 0)}・割り引いた額 ${yen(st?.yen || 0)}</p>`
    : '';
  return `<h3>需給調整契約</h3>
    <p class="small">調整できる分：工場の需要の ${Math.round(share * 100)}%（いま ${kw(ableNow)}）・割引：その分の料金の ${Math.round(Gm.DR_DISC * 100)}%（今日の需要で 1 日 約${yen(discDay)}）</p>
    <p class="small">需給調整契約：<span class="gseg"><button class="btn small ${on ? 'on' : ''}" data-drset="on" ${on ? 'disabled' : ''}>する</button><button class="btn small ${on ? '' : 'on'}" data-drset="off" ${on ? '' : 'disabled'}>しない</button></span></p>
    ${res}${why}`;
}

export function capDialog(loadId) {
  const g = G(), lc = learningNow();
  const q = Gm.quoteCap(g, lc, loadId);
  sheet(
    `<h2>進相コンデンサ</h2>
    <p class="small">工場の力率を 0.75 から 0.95 に直す。同じ電力でも線を流れる電流が減り、損失と使用率が下がる。</p>
    ${q.ok ? `<p class="gquote"><b>${A.num(q.cost)} コイン</b>（残高 ${coinText(balance())}）</p><button class="btn primary gwide" data-build>付ける</button>` : whyHtml(q)}`,
    ({ onAll }) => {
      onAll('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      onAll('[data-build]', 'click', () => pay(q, '進相コンデンサ', () => Gm.addCap(g, lc, loadId), null, 'cap'));
    },
  );
}

// 1.41.1 タップを変える前の確かめ（撤去と同じ形）：この変電所の町の需要（いまの値）が止まる時間
export function subTapDialog(sid, tap) {
  const g = G();
  const s = g.subs.find((x) => x.id === sid);
  if (!s) return;
  const nm = A.esc(Gm.nodeOf(g, s.town)?.name || s.town);
  const dem = g.last?.towns?.[s.town]?.d || 0;
  sheet(
    `<h2>タップを変える</h2>
    <p>${nm}変電所のタップを ${(s.tap ?? 1).toFixed(3)} → <b>${tap.toFixed(3)} pu</b> にしますか。無電圧タップなので、この変電所が ${Gm.SUB_TAP_DOWN_H} 時間止まり、<b>${nm}の需要 ${kw(dem)}（いま）が ${Gm.SUB_TAP_DOWN_H} 時間止まります</b>。</p>
    <button class="btn gwide gwarn" data-ok>変える（${Gm.SUB_TAP_DOWN_H}時間止まる）</button>`,
    ({ onAll, close }) =>
      onAll('[data-ok]', 'click', async () => {
        const r = Gm.setSubTap(G(), learningNow(), sid, tap);
        if (!r.ok) return A.toast(r.why);
        await save();
        close();
        drawMap();
        drawDetail(true);
        band(`変電所のタップを ${r.tap.toFixed(3)} pu に変えた（${Gm.SUB_TAP_DOWN_H}時間停止）`);
      }),
  );
}
// 1.68.0 V 結線で応急運転：Δ と V の図・容量・損失を見せて選ぶ
export function vvSvg() {
  const coil = (x1, y1, x2, y2, cls) => { const n = 5, dx = (x2 - x1) / (n + 2), dy = (y2 - y1) / (n + 2), r = (Math.hypot(dx, dy) / 2).toFixed(1); let d = `M${x1} ${y1} l${dx.toFixed(1)} ${dy.toFixed(1)}`; for (let i = 0; i < n; i++) d += ` a${r} ${r} 0 0 1 ${dx.toFixed(1)} ${dy.toFixed(1)}`; return `<path d="${d} L${x2} ${y2}" class="${cls}"/>`; };
  const tri = (ox, v) => `${coil(ox + 10, 86, ox + 50, 18, 'cw')}${coil(ox + 50, 18, ox + 90, 86, 'cw')}${v ? `<line x1="${ox + 10}" y1="86" x2="${ox + 90}" y2="86" class="cx"/><text x="${ox + 50}" y="101" text-anchor="middle" class="ng">故障した 1 台</text>` : coil(ox + 90, 86, ox + 10, 86, 'cw')}${[[10, 86], [50, 18], [90, 86]].map(([x, y]) => `<circle cx="${ox + x}" cy="${y}" r="3" class="nd"/>`).join('')}`;
  return `<svg class="gvv" viewBox="0 0 300 128" role="img" aria-label="Δ 結線と V 結線">${tri(20, false)}<text x="150" y="58" text-anchor="middle" class="big">→</text>${tri(180, true)}<text x="70" y="122" text-anchor="middle" class="big">Δ 結線 100%</text><text x="230" y="122" text-anchor="middle" class="big">V 結線 57.7%</text></svg>`;
}
function vvDialog(sid) {
  const g = G(), s = g.subs.find((x) => x.id === sid), q = Gm.vvCheck(g, s);
  if (!q.ok) return A.toast(q.why);
  const m = Gm.fmtMva;
  sheet(
    `<h2>V 結線で応急運転${info('vv')}</h2>${vvSvg()}
    <p>${A.esc(Gm.nodeOf(g, s.town).name)}の変圧器（${s.mva} MVA）は、あと ${Mn.hoursText(q.until - g.t)} 修理にかかる。残りの 2 台をつなぎ替えると、${Gm.VV_H} 時間後から動かせる。</p>
    <p>容量：${s.mva} × √3/3 ＝ <b>${m(q.mva)} MVA</b>${q.rest > 0 ? `（並列の変圧器と合わせて ${m(q.mva + q.rest)} MVA）` : ''}<br>故障の前に通っていた電気：<b>${m(q.use)} MVA</b>（V 結線では使用率 <b class="${q.util > 1.2 ? 'gneg' : ''}">${pct(q.util)}</b>）</p>
    <p class="small">使えるのは、2 台の定格の合計の 86.6% まで。同じ電気を送ると、銅損は Δ 結線の 2 倍、鉄損は 2/3 になる。</p>
    <button class="btn primary gwide" data-ok>V 結線にする（${Gm.VV_H}時間）</button>${unitButtons(Gm.VV_UNITS)}`,
    ({ onAll, close }) =>
      onAll('[data-ok]', 'click', async () => {
        const r = Gm.startVv(G(), sid);
        if (!r.ok) return A.toast(r.why);
        await save();
        close();
        drawMap();
        drawDetail(true);
        band(`${Gm.nodeOf(G(), s.town).name}の変圧器を V 結線に組み替え始めた（${Gm.VV_H}時間）`);
      }),
  );
}
export function removeDialog(kind, id) {
  const g = G();
  const x = kind === 'ctrl' ? g.ctrl : { plant: g.plants, line: g.lines, sub: g.subs, conv: g.convs || [], fc: g.fcs || [], hvdc: g.hvdcs || [], link: g.links || [] }[kind].find((v) => v.id === id);
  if (!x) return;
  const name = kind === 'ctrl' || kind === 'link' ? Cu.ctrlRemoveName(g, kind, x) : kind === 'plant' ? `${Gm.PLANTS[x.type].short} ${kw(x.kw)}` : kind === 'line' ? Gm.lineName(g, x) : kind === 'hvdc' ? `${Gm.hvdcName(g, x)} ${kw(x.kw)}` : kind === 'conv' ? `${Gm.CONVS[x.type].short} ${kw(x.kw)}` : kind === 'fc' ? `${Gm.FCS[x.type].short} ${kw(x.kw)}` : `変圧器 ${x.mva} MVA`;
  sheet(
    `<h2>撤去する</h2>
    <p>${A.esc(name)} を手放しますか。建設費の 30%（${yen(Gm.removeBack(x))}）が<b>収益</b>に戻ります（コインは戻りません）。</p>
    <button class="btn gwide gwarn" data-ok>撤去する</button>`,
    ({ onAll, close }) =>
      onAll('[data-ok]', 'click', async () => {
        const back = Gm.removeAsset(g, kind, id);
        await save();
        close();
        if (U.sel?.id === id || U.sel?.kind === 'ctrl' || U.sel?.kind === 'link' || (U.sel && kind !== 'line' && kind !== 'hvdc' && !Mn.removables(G(), U.sel.id).length)) U.sel = null;
        screen();
        act('remove', { name, back });
      }),
  );
}

// ---- 線の詳細（下シート）：1行説明・札・いまやること・行動ボタン・畳める見出し ----
export function linePanel(g, lc, id) {
  const t = g.t;
  const l = g.lines.find((x) => x.id === id);
  const K = Gm.LINES[l.kind];
  const f = g.last?.lines[id];
  const hz = Gm.lineHazard(g, l, t, lc);
  const qc = Gm.quoteCircuit(g, lc, id);
  const optNames = Object.keys(l.opts).filter((k) => l.opts[k]).map((k) => `${optIcon(k)}${Gm.LINE_OPTS[k].name}${l.optAt?.[k] > t ? `（工事中 あと${Mn.hoursText(l.optAt[k] - t)}）` : ''}`);
  const optOnKeys = Object.keys(Gm.LINE_OPTS).filter((o) => Gm.optOn(l, o, t)); // 1.6.5 地図の印の説明
  const canOpt = Gm.optChoices(g, lc, id).length > 0;
  const fact = Gm.isJapan(g) ? J.lineFact(l.a, l.b) : null;
  const hop = l.seaKm != null ? Sea.hopOf(l.a, l.b) : null;
  const dir = f?.p > 0 && f.to ? ` ・ 向き：${A.esc(Gm.nodeOf(g, f.to === l.a ? l.b : l.a).name)} → ${A.esc(Gm.nodeOf(g, f.to).name)}` : '';
  const cAdd = l.cAdd?.length ? `（+${l.cAdd.length}回線 増設工事中 あと${Mn.hoursText(Math.max(1, Math.min(...l.cAdd.map((c) => c.readyAt)) - t))}）` : '';
  const up500Work = l.up500At > t ? `（500 kV に上げる工事中 あと${Mn.hoursText(l.up500At - t)}・工事中は 275 kV のまま動く）` : '';
  const upNextK = l.upAt > t && l.upKind ? Gm.LINES[l.upKind] : null;
  const upWork = l.upAt > t && l.upWire ? `（電線の張り替え中 あと${Mn.hoursText(l.upAt - t)}・${l.n > 1 ? '1 回線止めている' : '止めている'}）` : upNextK ? `（${upNextK.kv} kV に上げる工事中 あと${Mn.hoursText(l.upAt - t)}・${l.n > 1 ? '1 回線止めている' : '止めている'}）` : '';
  const canWire = Gm.wireLineOk(l) && wireChoices(g, lc, Gm.lineKv(l), l.wire || 'cu').length > 1; // 1.60.0
  const canUp500 = l.kind === 'ac500' && l.runKv === 275 && !(l.up500At > t);
  const qu = canUp500 ? Gm.quoteUpgradeLine(g, lc, id) : null;
  const nextKind = Gm.UP_NEXT[l.kind];
  const qUp = nextKind ? Gm.quoteUpLine(g, lc, id) : null;
  const hzNet = Gm.netHz(g, l.a) || Gm.netHz(g, l.b) || g.hz || 50;
  const cap1 = Gm.cabKm(l) > 0 ? Gm.lineCapAt(l, hzNet, t) : Gm.lineCap(l);
  const rated = Gm.lineCap(l);
  const kvLine = l.runKv || K.kv;
  const cableDetail = l.cableKm > 0
    ? (() => {
        const lcKm = Gm.cableLc(kvLine, rated, hzNet);
        const capNo = Math.round(rated * Gm.cableCapFactor(kvLine, rated, l.cableKm, hzNet, false));
        const capRe = Math.round(rated * Gm.cableCapFactor(kvLine, rated, l.cableKm, hzNet, true));
        const reState = Gm.optOn(l, 'reactor', t)
          ? `分路リアクトル稼働中（L を半分 → ${kw(capRe)}）`
          : l.opts.reactor && l.optAt?.reactor > t
            ? `分路リアクトル工事中（あと${Mn.hoursText(l.optAt.reactor - t)}・完成後 ${kw(capRe)}）`
            : `分路リアクトルなし（付けると ${kw(capRe)}）`;
        const cUnits = [...new Set([...((lc.tables || Gm.gridTables(null)).gate.cable || []), ...((lc.tables || Gm.gridTables(null)).gate.reactor || []), ...perfUnitsOf(lc, 'cable')])];
        return `<p class="small gstrait">海底ケーブル ${l.cableKm.toFixed(1)} km（${hzNet} Hz・Lc ${lcKm.toFixed(0)} km）：定格 1回線 ${kw(rated)} → 充電電流で <b>${kw(cap1)}</b>（${Math.round((cap1 / rated) * 100)}%、素のケーブル ${kw(capNo)}） ・ ${reState}</p>${unitButtons(cUnits)}`;
      })()
    : '';
  const liveC = Gm.lineCircuits(l, t);
  const capNowTotal = cap1 * liveC;
  const capNormalTotal = cap1 * l.n;
  const cutPerYear = l.cableKm > 0 ? Gm.cableCutRate(l, t) * Gm.YEAR_DAYS : 0;
  const stTxt = lineFlowText(g, l, t);
  const chips = [
    dChip('電圧', K.dc ? '直流 200 V' : `${kvLine} kV`),
    dChip('長さ', `${l.km.toFixed(1)} km`),
    f && !l.hzTrip && liveC > 0
      ? dChip('使用率', pct(f.util), f.util > 1 ? 'ng' : f.util > 0.9 ? 'warn' : '')
      : dChip('状態', stTxt, l.hzTrip || liveC <= 0 ? 'ng' : ''),
  ];
  if (f && !l.hzTrip && liveC > 0) chips.push(dChip('損失', kw(f.loss)));
  let alertHtml = '';
  if (l.hzTrip) {
    alertHtml += `<div class="gsalert"><p><b>切れている（周波数違い）</b>：${l.hzPair ? `${A.esc(l.hzPair[0])}側は ${l.hzPair[1]} Hz、${A.esc(l.hzPair[2])}側は ${l.hzPair[3]} Hz の網。` : ''}周波数が違うと同期を保てず保護装置が線を切る（電気は送れない）。入れ直しても、周波数が違うままならすぐにまた切れる。</p><button class="btn primary small" data-reclose>入れ直す</button></div>`;
  } else if (liveC < l.n) {
    alertHtml += `<div class="gsalert${liveC <= 0 ? '' : ' warn'}"><p>${A.esc(stTxt)} ・ 送れる量 ${kw(capNowTotal)}（通常 ${kw(capNormalTotal)}）</p></div>`;
  } else if (f && f.util > 1) {
    alertHtml += `<div class="gsalert"><p>使用率 ${pct(f.util)}（過負荷：120% を2時間超えると保護装置で切れる。回線を増やすか別の道を作る）</p></div>`;
  }
  const actBtns = [
    canUp500 ? `<button class="btn" data-up500>500 kV に上げる<small>${qu.ok ? `${A.num(qu.cost)} コイン${qu.yen > 0 ? `＋${yenShort(qu.yen)}` : ''}・${qu.hours}時間` : A.esc(qu.why)}</small></button>` : '',
    nextKind ? `<button class="btn" data-upline>${Gm.LINES[nextKind].kv} kV に上げる<small>${qUp.ok ? `${A.num(qUp.cost)} コイン${qUp.yen > 0 ? `＋${yenShort(qUp.yen)}` : ''}・${qUp.hours}時間` : A.esc(qUp.why)}</small></button>` : '',
    `<button class="btn" data-circ>回線の増設<small>${qc.ok ? `${A.num(qc.cost)} コイン${qc.yen > 0 ? `＋${yenShort(qc.yen)}` : ''}・${qc.hours}時間` : A.esc(qc.why)}</small></button>`,
    canWire ? '<button class="btn" data-rewire>電線を張り替える<small>鉄塔はそのまま</small></button>' : '',
    canOpt ? '<button class="btn" data-addopts>対策を足す<small>後から（費用は割増）</small></button>' : '',
  ].filter(Boolean);
  const statBody = `<p class="small">状態：${stTxt} ・ 送れる量 <b>${kw(capNowTotal)}</b>${liveC < l.n ? `（通常 ${kw(capNormalTotal)}）` : ''}${f && !l.hzTrip && liveC > 0 ? ` ・ 流れ ${kw(f.p)} ・ 使用率 <b class="${f.util > 1 ? 'gneg' : f.util > 0.9 ? 'gcaut' : ''}">${pct(f.util)}</b>${f.util > 0.9 && f.util <= 1 ? '（90% 超で注意）' : ''} ・ 損失 ${kw(f.loss)}${dir}` : ''}</p>
    ${wireLine(l)}
    ${ugLine(g, lc, l, hzNet, t)}
    ${cableDetail}
    ${!K.dc && (Gm.isSplitSite(g, l.a) || Gm.isSplitSite(g, l.b)) ? `<p class="small">接続する側：${[l.a, l.b].filter((nid) => Gm.isSplitSite(g, nid)).map((nid) => `${A.esc(Gm.nodeOf(g, nid).name)}は ${Gm.lineSideAt(l, nid) ? `${Gm.lineSideAt(l, nid)} Hz 側` : '未選択'}`).join('・')}（地点の詳細で変えられる）</p>` : ''}
    <p class="small">危険：${hazardText(l.hazards)} ・ 対策：${optNames.length ? optNames.join('・') : 'なし'} ・ 故障の目安 1日あたり ${(hz.perDay * 100).toFixed(2)}%${l.cableKm > 0 ? ` ・ ケーブル損傷 1年に ${cutPerYear.toFixed(1)}回ほど` : ''}${ugFailText(g, lc, l, t)}</p>
    ${optOnKeys.length ? `<p class="small">地図の印：${optOnKeys.map(optKey).join(' ／ ')}</p>` : ''}
    <p class="small">送れる量を超えて 120% までは温度が上がるだけ（故障しやすくなる）。120% を2時間超えると保護装置で切れる。</p>`;
  const cbS = cbSec(g, l); // 1.63.0
  const stS = stabSec(g, l, Gm.techDone(g, 'sps', lc)); // 1.64.0
  const loopBody = !K.dc && f && !l.hzTrip && liveC > 0 ? loopSecHtml(g, lc, l, f, hzNet, liveC, cap1) : '';
  return {
    title: A.esc(Gm.lineName(g, l)),
    html: `<div class="gssub glinehead">${linePic(l.kind)}<span>${Gm.lineShort(l)} ・ ${l.km.toFixed(1)} km（${l.route === 'detour' ? '回り道' : 'まっすぐ'}）・ ${l.n}回線${cAdd}${up500Work}${upWork}${l.proto ? ' ・ 試作' : ''}</span></div>
      ${hop ? '<p class="small gstrait">島づたいの長い径間で四国へ渡る（最長径間 2,357 m。鉄塔の高さで船の通り道を空けた。1962年10月）</p>' : l.seaKm != null ? `<p class="small gstrait">海峡を渡る線（海の上 ${l.seaKm.toFixed(1)} km。高い鉄塔）</p>` : ''}
      <div class="gchips-d">${chips.join('')}</div>
      ${alertHtml}
      ${Cu.lineCtrlLine(g, l)}
      <div class="gsrow2">${actBtns.join('')}</div>
      ${dSec('lstat', `状態と設備${info('util')}`, stTxt, statBody)}
      ${loopBody ? dSec('lloop', `流れの分かれ方と相差角${info('angle')}`, f.loop ? '輪の中の線' : '枝の線', loopBody) : !K.dc ? `<p class="small">${stTxt === '流れなし' ? '電気が流れていないため計算なし（発電所と、変圧器のある町の両方につながると流れる）' : '送電していないため計算なし（送電を再開すると出る）'}</p>` : ''}
      ${loopBody ? acLineSecHtml(g, lc, l, f, hzNet, liveC) : ''}
      ${cbS ? dSec('lcb', `短絡電流と遮断器${info('cb')}`, cbS.sum, cbS.body) : ''}
      ${stS ? dSec('lstab', `安定度${info('stab')}`, stS.sum, `${stS.body}${unitButtons(Gm.STAB_UNITS)}`) : ''}
      ${fact ? dSec('hist', '史実と出典', J.confText(fact.conf), `<p class="small gfact">${A.esc(fact.text)}（出典 ${A.esc(fact.src)}${J.confTail(fact.conf)}） <button class="link" data-sources>出典の一覧</button></p>`) : ''}
      ${dSec('rm', '撤去', '', '<button class="btn small" data-rm>この線を撤去</button>')}`,
    bind: ({ $, onAll }) => {
      onAll('[data-circ]', 'click', () => circuitDialog(id));
      onAll('[data-up500]', 'click', () => up500Dialog(id));
      onAll('[data-upline]', 'click', () => upDialog(id));
      onAll('[data-rewire]', 'click', () => rewireDialog(id));
      onAll('[data-cbswap]', 'click', () => cbDialog(id));
      onAll('[data-reclose]', 'click', async () => {
        const g2 = G();
        const r = Gm.recloseLine(g2, learningNow(), id);
        if (!r.ok) return A.toast(r.why);
        await save();
        await screen();
        act('reclose', { line: g2.lines.find((x) => x.id === id), again: r.again, live: r.live });
        collectAlerts();
      });
      onAll('[data-addopts]', 'click', () => optDialog(id));
      onAll('[data-sources]', 'click', sourcesSheet);
      onAll('[data-rm]', 'click', () => removeDialog('line', id));
      const moreEl = $('[data-dsec="lacv-more"]');
      if (moreEl) {
        moreEl.addEventListener('toggle', () => {
          if (!moreEl.open) return;
          const box = $('[data-pvbox]');
          if (!box || box.dataset.loaded) return;
          const g2 = G(), l2 = g2.lines.find((x) => x.id === id);
          if (!l2) return;
          box.innerHTML = pvSecHtml(g2, learningNow(), l2);
          box.dataset.loaded = '1';
          box.querySelectorAll('[data-unitgo]').forEach((b) => b.addEventListener('click', () => goUnit(b.dataset.unitgo)));
        });
      }
      Cu.bindCtrlLinks(onAll);
    },
  };
}

// ---- 1.37.0 線の詳細：形・リアクタンス・この線が切れたら（N-1）・相差角 δ と電力相差角曲線 ----
function loopSecHtml(g, lc, l, f, hz, n, cap1) {
  const t = g.t;
  const kv = Gm.lineKv(l);
  const xo = Gm.lineXohm(l, hz, n);
  const xp = Gm.lineXpu100(l, hz, n);
  const cc = Gm.lineCutCheck(g, lc, l.id);
  const wl = cc?.worst ? g.lines.find((x) => x.id === cc.worst.id) : null;
  const bad = (cc?.worst && cc.worst.util > 1.2) || (cc?.short || 0) > 1;
  const cutTxt = !cc ? '—' : `${wl ? `${A.esc(Gm.lineName(g, wl))}が ${pct(cc.worst.util)}（今 ${pct(cc.worst.now)}）` : 'ほかに線がない'}${cc.short > 1 ? `・停電 ${kw(cc.short)}` : ''}`;
  const P = Math.abs(f.p || 0); // kW
  const pmax = ((kv * kv) / xo) * 1000; // kW（両端 1 pu）
  const dDc = Gm.lineDeltaDeg(l, P, hz, t);
  const dSin = P < pmax ? (Math.asin(P / pmax) * 180) / Math.PI : 90;
  const capT = cap1 * n;
  const X = (d) => 20 + (d / 180) * 270, Y = (p) => 86 - (p / pmax) * 74;
  let path = '';
  for (let d = 0; d <= 180; d += 5) path += `${d ? 'L' : 'M'}${X(d).toFixed(1)} ${Y(pmax * Math.sin((d * Math.PI) / 180)).toFixed(1)}`;
  const capY = Math.max(8, Y(Math.min(capT, pmax)));
  const svg = `<svg class="gpdelta" viewBox="0 0 300 96" role="img" aria-label="電力相差角曲線"><line x1="20" y1="86" x2="292" y2="86" class="ax"/><line x1="${X(90)}" y1="10" x2="${X(90)}" y2="86" class="ax dash"/><path d="${path}" class="cv"/><line x1="20" y1="${capY.toFixed(1)}" x2="292" y2="${capY.toFixed(1)}" class="cap"/><text x="${capY > 60 ? 62 : 24}" y="${(capY - 3).toFixed(1)}" class="capt">送れる量 ${kw(capT)}</text><circle cx="${X(Math.min(90, dDc)).toFixed(1)}" cy="${Y(Math.min(P, pmax)).toFixed(1)}" r="4.5" class="pt"/><text x="${X(90) + 3}" y="28">90°</text><text x="288" y="82" text-anchor="end">δ</text></svg>`;
  return `<p class="small">形：<b>${f.loop ? '輪の中の線（切れても先へ届く）' : '枝の線（切れると先が切り離される）'}</b></p>
    <p class="small">リアクタンス：<b>${xo.toFixed(1)} Ω</b>（${n} 回線で）・${xp < 0.01 ? Number(xp.toPrecision(2)) : xp.toFixed(3)} pu（基準 100 MVA・${hz} Hz）</p>
    <p class="small">この線が切れたら：<b class="${bad ? 'gneg' : ''}">${cutTxt}</b></p>
    <p class="small">相差角 δ：<b>${dDc.toFixed(1)}°</b>（直流法）・${dSin.toFixed(1)}°（sin δ で）</p>
    ${svg}
    <p class="small">電力相差角曲線 P = V²/X · sin δ（両端 1 pu）。この線の最大は ${kw(pmax)}。直流法は sin δ ≈ δ とみなす。90° を超えると安定に送れない。輪の中では、電気は線のリアクタンスの比で分かれて流れる。</p>
    ${unitButtons(['transmission-1-U06', 'transmission-1-U09'])}`;
}

// ---- 1.40.0 交流潮流（高速分離法）：町の電圧・線の電圧と無効電力（見るだけ。遊びの決まりは変わらない）----
const vClass = (v) => (!(v >= 0.9 && v <= 1.1) ? 'gneg' : !(v >= 0.95 && v <= 1.05) ? 'gcaut' : '');
const kvText = (kv) => (kv >= 10 ? kv.toFixed(1) : kv.toFixed(2));
const kwS = (v) => `${v < -0.05 ? '−' : ''}${kw(Math.abs(v))}`;
const acCollapseText = (why, rules = false) => (why === 'high'
  ? rules
    ? '電圧が保てない（進みの無効電力〔軽い負荷の長い線の充電電流・電力用コンデンサ〕が余って、電圧が上がりすぎる）'
    : '電圧が保てない（軽い負荷の長い線の充電電流で、受け端の電圧が上がりすぎる）'
  : '電圧が保てない（送る量に対して線が長すぎる・電圧が低すぎる）');
// 1.41.2 電圧が黄・赤のときの直し方の一言（どれが効くかは書かない）
export const AC_FIX_HINT = '電圧を直す手：発電所の詳細の送り出し電圧・変電所のタップ・調相設備';
const fixHint = () => `<p class="small gvfix">${AC_FIX_HINT}</p>`;
// 1.41.2 猶予の間は「電圧の影響」が効かない（あと ◯ 日）
const graceWrap = (g, html) => {
  const left = Gm.acGraceLeft(g);
  return left > 0 && html ? html.replace('電圧の影響：', `電圧の影響（猶予の間は効かない・あと ${Math.ceil(left / 24)} 日）：`) : html;
};
// 1.41.1 pu の一言（畳める説明）
const puHelp = () => '<details class="gpuhelp"><summary>pu とは</summary><p class="small">pu：基準の電圧に対する比。1.000 がちょうど（0.95〜1.05 なら品質はそのまま）。</p></details>';
const overNetLine = (g, over) => {
  if (!over?.net) return '';
  const nid = Gm.nodeIdOf(over.node || '');
  const nm = A.esc(Gm.nodeOf(g, nid)?.name || nid || '—');
  return `<p class="small gneg">網全体の過電圧：いちばん高い町 ${nm} ${over.v.toFixed(2)} pu（${Gm.AC_HIGH_RULE.net.toFixed(2)} pu を超えると網全体）</p>`;
};
function townVoltHtml(g, lc, id) {
  const tv = Gm.acTownView(g, lc, id);
  if (!tv) return '';
  const noDem = !!tv.noDem;
  if (tv.collapse) {
    const overLine = tv.why === 'high' ? overNetLine(g, tv.over) : '';
    const penLine = g.acRules
      ? tv.why === 'high'
        ? `<p class="small gneg">電圧の影響：${noDem ? '需要がないので料金への影響はない' : '品質の低下（料金 ×0.95）'}・変電所の故障が起きやすい（×3）</p>`
        : tv.branch
          ? '<p class="small gneg">電圧の影響：3.3 kV の枝が 2 時間停電</p>'
          : `<p class="small gneg">電圧の影響：網の需要が ${Gm.AC_NET_CUT_H} 時間止まる（電圧崩壊。発電機は止めない）${g.vCut?.[id]?.net && g.vCut[id].until > g.t ? `・あと ${Mn.hoursText(g.vCut[id].until - g.t)}` : ''}</p>`
      : '';
    return `<p class="small gtownv">電圧：<b class="gneg">${acCollapseText(tv.why, !!g.acRules)}</b></p>${overLine}${graceWrap(g, penLine)}${g.acRules ? fixHint() : ''}`;
  }
  let penLine = '';
  if (g.acRules) {
    const cutNow = g.vCut?.[id]?.until > g.t && !g.vCut[id].branch && !g.vCut[id].net ? g.vCut[id] : null;
    const cutTxt = cutNow ? `・低い電圧で負荷の ${Math.round((cutNow.ratio || 0) * 100)}% を止めている（あと ${Mn.hoursText(cutNow.until - g.t)}）` : '';
    if (noDem && (tv.v < 0.95 || tv.v > 1.05)) {
      penLine = `<p class="small gcaut">電圧の影響：需要がないので料金への影響はない${tv.v > 1.1 ? '・変電所の故障が起きやすい（×3）' : ''}</p>`;
    } else if (tv.pen === 'low' || tv.v < 0.9) {
      const cutPct = Math.round((tv.cutRatio ?? Math.min(1, (0.9 - tv.v) / 0.1)) * 100);
      penLine = `<p class="small gneg">電圧の影響：品質の低下（料金 ×0.95）・低い電圧で負荷の ${cutPct}% を ${Gm.AC_VCUT_HOLD_H} 時間止める</p>`;
    } else if (tv.pen === 'high' || tv.v > 1.1) {
      penLine = `<p class="small gneg">電圧の影響：品質の低下（料金 ×0.95）・変電所の故障が起きやすい（×3）${cutTxt}</p>`;
    } else if (tv.pen === 'warn' || tv.v < 0.95 || tv.v > 1.05) {
      penLine = `<p class="small gcaut">電圧の影響：品質の低下（料金 ×0.95）${cutTxt}</p>`;
    } else if (cutNow) {
      penLine = `<p class="small gneg">電圧の影響：低い電圧で負荷の ${Math.round((cutNow.ratio || 0) * 100)}% を止めている（あと ${Mn.hoursText(cutNow.until - g.t)}。戻しても ${Gm.AC_VCUT_RESTORE_V.toFixed(2)} pu 以上と見込める分だけ戻す）</p>`;
    }
  }
  const off = g.acRules && vClass(tv.v) !== '';
  return `<p class="small gtownv">電圧：<b class="${vClass(tv.v)}">${tv.v.toFixed(3)} pu</b>（${kvText(tv.kv)} kV の線で ${kvText(tv.v * tv.kv)} kV）</p>${puHelp()}${graceWrap(g, penLine)}${off ? fixHint() : ''}`;
}
// 1.41.1 無効電力・充電容量：0.1 Mvar 未満は kvar で
const varTxt = (q) => {
  const a = Math.abs(q), sg = q < -0.05 ? '−' : '';
  return a < 100 ? `${sg}${a < 10 ? a.toFixed(1) : Math.round(a)} kvar` : `${sg}${(a / 1000).toFixed(a < 10000 ? 2 : 1)} Mvar`;
};
// 1.41.2 線の矢印の図（横長 1 枚）：両端の丸（色は町の電圧と同じ・中に pu）、太い矢印 P（向きと MW）、細い矢印 Q（両端に 1 本ずつ）、線の下に充電容量
const vFill = (v) => (vClass(v) === 'gneg' ? 'ng' : vClass(v) === 'gcaut' ? 'caut' : 'ok');
export function acArrowSvg({ nmA, nmB, va, vb, x }) {
  const W = 320, xa = 42, xb = W - 42, y = 46;
  const aSend = x.pa >= 0;
  const p = Math.abs(aSend ? x.pa : x.pb);
  const pTxt = kw(p);
  // P：送り端 → 受け端
  const x1 = aSend ? xa + 30 : xb - 30, x2 = aSend ? xb - 34 : xa + 34;
  const head = (xe, dir, yy, sz, cls) => `<path d="M${xe} ${yy} l${-dir * sz} ${-sz * 0.6} l0 ${sz * 1.2} z" class="${cls}"/>`;
  const dirP = aSend ? 1 : -1;
  // Q：端 a は qa（a から線へ入る向きが正）、端 b は qb（線から b へ出る向きが正）
  const qArrow = (xc, q, yy) => {
    if (Math.abs(q) < 0.05) return `<text x="${xc}" y="${yy + 3}" text-anchor="middle" class="qt">Q 0</text>`;
    const dir = q > 0 ? 1 : -1;
    const xs = xc - dir * 20, xe = xc + dir * 20;
    return `<line x1="${xs}" y1="${yy}" x2="${xe - dir * 5}" y2="${yy}" class="qa"/>${head(xe, dir, yy, 5, 'qh')}<text x="${xc}" y="${yy + 12}" text-anchor="middle" class="qt">${varTxt(Math.abs(q))}</text>`;
  };
  const end = (xc, v, nm) => `<circle cx="${xc}" cy="${y}" r="24" class="vend ${vFill(v)}"/><text x="${xc}" y="${y + 4}" text-anchor="middle" class="vt">${v.toFixed(3)}</text><text x="${xc}" y="${y - 30}" text-anchor="middle" class="nm">${nm}</text>`;
  return `<svg class="gacarrow" viewBox="0 0 ${W} 112" role="img" aria-label="線の有効電力と無効電力の向き">
    <line x1="${xa + 24}" y1="${y}" x2="${xb - 24}" y2="${y}" class="ln"/>
    <line x1="${x1}" y1="${y}" x2="${x2 - dirP * 8}" y2="${y}" class="pa"/>${head(x2, dirP, y, 9, 'ph')}
    <text x="${W / 2}" y="${y - 9}" text-anchor="middle" class="pt">P ${pTxt}</text>
    ${qArrow(xa + 54, x.qa, y + 22)}${qArrow(xb - 54, x.qb, y + 22)}
    ${end(xa, va, nmA)}${end(xb, vb, nmB)}
    <text x="${W / 2}" y="${y + 58}" text-anchor="middle" class="ct">充電容量 ${varTxt(x.charge)}</text>
  </svg>`;
}
// 1.41.2 受電端円線図（pu・基準 100 MVA）：Vs は今の値で固定し、Vr = 0.95・1.00・1.05 の 3 つの円。点は いま・直近の昼・夜
export function recvCircleSvg({ pi, vs, pts }) {
  const VRS = [0.95, 1, 1.05];
  const cs = VRS.map((vr) => ({ vr, ...Gm.recvCircle(pi, vs, vr) }));
  const W = 300, H = 210, L0 = 34, R0 = W - 8, T0 = 8, B0 = H - 26;
  // 点のまわり（原点も入れる）
  const xsP = [0, ...pts.map((p) => p.p)], ysP = [0, ...pts.map((p) => p.q)];
  const span = Math.max(0.02, ...xsP.map(Math.abs), ...ysP.map(Math.abs));
  const R = Math.max(...cs.map((c) => c.R));
  // 円がそれほど大きくなければ円の全体、大きすぎるときは点のまわりを拡大（全体は小さな図で添える）
  const whole = R <= 6 * span;
  const box = (xs, ys) => {
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const s = Math.max((x1 - x0) / (R0 - L0), (y1 - y0) / (B0 - T0)) * 1.1 || 1;
    return { s, mx: (x0 + x1) / 2, my: (y0 + y1) / 2 };
  };
  const bx = whole
    ? box([...cs.map((c) => c.cx - c.R), ...cs.map((c) => c.cx + c.R), ...xsP], [...cs.map((c) => c.cy - c.R), ...cs.map((c) => c.cy + c.R), ...ysP])
    : box(xsP.flatMap((v) => [v - span * 0.6, v + span * 0.6]), ysP.flatMap((v) => [v - span * 0.6, v + span * 0.6]));
  const X = (p) => (L0 + R0) / 2 + (p - bx.mx) / bx.s, Y = (q) => (T0 + B0) / 2 - (q - bx.my) / bx.s;
  const f = (v) => v.toFixed(1);
  const circ = cs.map((c, i) => `<circle cx="${f(X(c.cx))}" cy="${f(Y(c.cy))}" r="${f(c.R / bx.s)}" class="cc c${i}"/>`).join('');
  const mark = (p) => (p.k === 'now'
    ? `<circle cx="${f(X(p.p))}" cy="${f(Y(p.q))}" r="4.5" class="pnow"/>`
    : p.k === 'day'
      ? `<rect x="${f(X(p.p) - 3.5)}" y="${f(Y(p.q) - 3.5)}" width="7" height="7" class="pday"/>`
      : `<path d="M${f(X(p.p))} ${f(Y(p.q) - 4.5)} l4 7 l-8 0 z" class="pnight"/>`);
  const tick = (v) => (Math.abs(v) >= 10 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(1) : v.toFixed(Math.abs(v) >= 0.1 ? 2 : 3));
  const main = `<svg class="gcircle" viewBox="0 0 ${W} ${H + 3}" role="img" aria-label="受電端円線図">
    <defs><clipPath id="gccl"><rect x="${L0}" y="${T0}" width="${R0 - L0}" height="${B0 - T0}"/></clipPath></defs>
    <rect x="${L0}" y="${T0}" width="${R0 - L0}" height="${B0 - T0}" class="fr"/>
    <g clip-path="url(#gccl)">
      <line x1="${L0}" y1="${f(Y(0))}" x2="${R0}" y2="${f(Y(0))}" class="ax"/><line x1="${f(X(0))}" y1="${T0}" x2="${f(X(0))}" y2="${B0}" class="ax"/>
      ${circ}${[...pts].reverse().map(mark).join('')}
    </g>
    <text x="${R0}" y="${H - 14}" text-anchor="end">P（有効）→</text><text x="${L0 - 2}" y="${T0 + 8}" text-anchor="end">Q↑</text>
    <text x="${L0}" y="${H - 14}">${tick(bx.mx - ((R0 - L0) / 2) * bx.s)}</text><text x="${(L0 + R0) / 2}" y="${H - 14}" text-anchor="middle">${tick(bx.mx)}</text>
    <text x="${L0 - 2}" y="${B0}" text-anchor="end">${tick(bx.my - ((B0 - T0) / 2) * bx.s)}</text><text x="${L0 - 2}" y="${(T0 + B0) / 2 + 3}" text-anchor="end">${tick(bx.my)}</text>
    <g class="lg"><line x1="40" y1="${H - 4}" x2="52" y2="${H - 4}" class="cc c0"/><text x="55" y="${H - 1}">Vr 0.95</text><line x1="100" y1="${H - 4}" x2="112" y2="${H - 4}" class="cc c1"/><text x="115" y="${H - 1}">1.00</text><line x1="140" y1="${H - 4}" x2="152" y2="${H - 4}" class="cc c2"/><text x="155" y="${H - 1}">1.05</text>
    <circle cx="190" cy="${H - 4}" r="3.5" class="pnow"/><text x="196" y="${H - 1}">いま</text><rect x="222" y="${H - 7.5}" width="7" height="7" class="pday"/><text x="232" y="${H - 1}">昼</text><path d="M252 ${H - 8.5} l4 7 l-8 0 z" class="pnight"/><text x="259" y="${H - 1}">夜</text></g>
  </svg>`;
  if (whole) return main;
  // 全体の小さな図（円と点の位置）
  const sb = box([...cs.map((c) => c.cx - c.R), ...cs.map((c) => c.cx + c.R), 0], [...cs.map((c) => c.cy - c.R), ...cs.map((c) => c.cy + c.R), 0]);
  const w2 = 120, h2 = 84, sc = Math.max(sb.s * (R0 - L0) / (w2 - 8), sb.s * (B0 - T0) / (h2 - 8));
  const X2 = (p) => w2 / 2 + (p - sb.mx) / sc, Y2 = (q) => h2 / 2 - (q - sb.my) / sc;
  const mini = `<svg class="gcircle mini" viewBox="0 0 ${w2} ${h2}" role="img" aria-label="受電端円線図の全体">
    <rect x="0.5" y="0.5" width="${w2 - 1}" height="${h2 - 1}" class="fr"/>
    <line x1="0" y1="${f(Y2(0))}" x2="${w2}" y2="${f(Y2(0))}" class="ax"/><line x1="${f(X2(0))}" y1="0" x2="${f(X2(0))}" y2="${h2}" class="ax"/>
    ${cs.map((c, i) => `<circle cx="${f(X2(c.cx))}" cy="${f(Y2(c.cy))}" r="${f(c.R / sc)}" class="cc c${i}"/>`).join('')}
    <circle cx="${f(X2(pts[0]?.p || 0))}" cy="${f(Y2(pts[0]?.q || 0))}" r="2.5" class="pnow"/>
  </svg>`;
  return `${main}<p class="small">円が大きいので、運転点のまわりを拡大した。全体：</p>${mini}`;
}
// 1.44.0 線の詳細の P-V 曲線（SVG。今の網＝実線、1 回線が切れたとき＝点線、0.95/0.90 pu の横線、運転点とノーズ）
function pvCurveSvg(pv, pvCut) {
  const W = 320, H = 180, L0 = 40, R0 = 306, T0 = 12, B0 = 148;
  const allPts = [...(pv.pts || []), ...(pvCut?.ok ? pvCut.pts : [])];
  const maxP = Math.max(1, pv.pCr, pv.pNow, pvCut?.ok ? pvCut.pCr : 0) * 1.08;
  let minV = 0.85, maxV = 1.08;
  for (const p of allPts) { if (p.v < minV) minV = p.v; if (p.v > maxV) maxV = p.v; }
  if (pv.vNow != null) { if (pv.vNow < minV) minV = pv.vNow; if (pv.vNow > maxV) maxV = pv.vNow; }
  minV = Math.max(0.4, Math.floor((minV - 0.04) * 20) / 20);
  maxV = Math.min(1.6, Math.ceil((maxV + 0.04) * 20) / 20);
  const X = (p) => L0 + (p / maxP) * (R0 - L0);
  const Y = (v) => B0 - ((v - minV) / (maxV - minV)) * (B0 - T0);
  const fmt = (v) => v.toFixed(1);
  const pathOf = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${fmt(X(p.p))} ${fmt(Y(p.v))}`).join(' ');
  const refLine = (v, cls) => (v >= minV && v <= maxV ? `<line x1="${L0}" y1="${fmt(Y(v))}" x2="${R0}" y2="${fmt(Y(v))}" class="${cls}"/><text x="${L0 - 2}" y="${fmt(Y(v) + 3)}" text-anchor="end">${v.toFixed(2)}</text>` : '');
  const qDots = (pv.qHits || []).slice(0, 3).map((q) => `<circle cx="${fmt(X(q.p))}" cy="${fmt(Y(q.v))}" r="2.8" class="pqhit"/>`).join('');
  const pTick = (p) => (p >= 100 ? `${Math.round(p)}` : p >= 10 ? p.toFixed(0) : p.toFixed(1));
  return `<svg class="gcircle gpv" viewBox="0 0 ${W} ${H}" role="img" aria-label="P-V 曲線">
    <defs><clipPath id="gpvcl"><rect x="${L0}" y="${T0}" width="${R0 - L0}" height="${B0 - T0}"/></clipPath></defs>
    <rect x="${L0}" y="${T0}" width="${R0 - L0}" height="${B0 - T0}" class="fr"/>
    ${refLine(0.95, 'pvref')}${refLine(0.90, 'pvref pvred')}
    <g clip-path="url(#gpvcl)">
      ${pvCut?.ok && pvCut.pts.length > 1 ? `<path d="${pathOf(pvCut.pts)}" class="pvcut"/>` : ''}
      ${pv.pts.length > 1 ? `<path d="${pathOf(pv.pts)}" class="pvnow"/>` : ''}
      ${qDots}
      <circle cx="${fmt(X(pv.pCr))}" cy="${fmt(Y(pv.vCr))}" r="3.2" class="pvnose"/>
      ${pvCut?.ok ? `<circle cx="${fmt(X(pvCut.pCr))}" cy="${fmt(Y(pvCut.vCr))}" r="3" class="pvnose cut"/>` : ''}
      <circle cx="${fmt(X(pv.pNow))}" cy="${fmt(Y(pv.vNow))}" r="3.8" class="pnow"/>
    </g>
    <text x="${R0}" y="${H - 16}" text-anchor="end">負荷 P（MW）→</text>
    <text x="${L0 - 2}" y="${T0 + 7}" text-anchor="end">V↑</text>
    <text x="${L0}" y="${H - 16}">0</text>
    <text x="${fmt((L0 + R0) / 2)}" y="${H - 16}" text-anchor="middle">${pTick(maxP / 2)}</text>
    <text x="${L0 - 2}" y="${B0}" text-anchor="end">${minV.toFixed(2)}</text>
    <text x="${L0 - 2}" y="${T0 + 16}" text-anchor="end">${maxV.toFixed(2)}</text>
    <g class="lg">
      <line x1="40" y1="${H - 4}" x2="54" y2="${H - 4}" class="pvnow"/><text x="57" y="${H - 1}">いまの網</text>
      <line x1="104" y1="${H - 4}" x2="118" y2="${H - 4}" class="pvcut"/><text x="121" y="${H - 1}">1回線切れ</text>
      <circle cx="174" cy="${H - 4}" r="3.5" class="pnow"/><text x="180" y="${H - 1}">いま</text>
      <circle cx="208" cy="${H - 4}" r="3" class="pvnose"/><text x="214" y="${H - 1}">ノーズ</text>
    </g>
  </svg>`;
}
function pvSecHtml(g, lc, l) {
  const pvUnits = ['power-system-U09', 'power-system-U10', 'power-system-U11'];
  const pv = Gm.acPvCurve(g, lc, l.id, { cut: false });
  if (!pv.ok) {
    const msg = pv.reason === 'collapse' ? 'いまこの網は電圧が保てないので、曲線は出せない' : pv.reason === 'slack' ? '受け端が基準の発電所の地点なので、曲線は出せない' : 'この線では P-V 曲線を出せない';
    return `<p class="small"><b>P-V 曲線</b></p><p class="small gneg">${msg}</p>${unitButtons(pvUnits)}`;
  }
  const pvCut = Gm.acPvCurve(g, lc, l.id, { cut: true });
  const recvName = A.esc(Gm.nodeOf(g, pv.recvId)?.name || pv.recvId);
  const mwTxt = (x) => (Math.abs(x) >= 100 ? `${Math.round(x)} MW` : `${(Math.round(x * 10) / 10).toFixed(1)} MW`);
  const pctM = pv.pCr > 1e-6 ? Math.round((pv.margin / pv.pCr) * 100) : 0;
  let cutLine = '';
  if (pvCut.ok) {
    if (pv.pNow > pvCut.pCr) cutLine = `<p class="small gneg">1 回線が切れると今の需要に届かない（電圧崩壊）（臨界 ${mwTxt(pvCut.pCr)}）</p>`;
    else cutLine = `<p class="small">1 回線が切れたら：あと <b>${mwTxt(pvCut.margin)}</b>（臨界 ${mwTxt(pvCut.pCr)}）</p>`;
  } else if (pvCut.reason === 'island') {
    cutLine = '<p class="small">この線しかないので、切れたら受け端は網から切れる（曲線なし）</p>';
  }
  const qHitNote = pv.qHits?.length
    ? `<p class="small">${pv.qHits.slice(0, 3).map((q) => `${A.esc(Gm.nodeOf(g, q.nodeId)?.name || q.nodeId)} の発電機が無効電力の上限に達した（${mwTxt(q.p)}）`).join('／')}</p>`
    : '';
  return `<p class="small"><b>P-V 曲線（受け端 ${recvName}）</b></p>
    ${pvCurveSvg(pv, pvCut)}
    <p class="small">ノーズまでの余裕：あと <b>${mwTxt(pv.margin)}</b>（今 ${mwTxt(pv.pNow)} → 臨界 ${mwTxt(pv.pCr)}、${pctM}%）</p>
    ${cutLine}
    ${qHitNote}
    <p class="small">受け端の町の負荷だけを増やしていくと、電圧はだんだん下がり、ある所（ノーズ）より先は解がなくなる。これが電圧崩壊（1987 年 7 月の首都圏と同じ現象）。1 回線が切れると線のリアクタンスが増え、ノーズは左下へ縮む。コンデンサを入れるとノーズは右上へ広がる。</p>
    ${unitButtons(pvUnits)}`;
}
function acLineSecHtml(g, lc, l, f, hz, n) {
  const av = Gm.acLineView(g, lc, l.id);
  const units = ['transmission-1-U06', 'transmission-1-U07', 'power-system-U07', 'power-system-U09'];
  if (!av) return '';
  const modeTxt = g.acRules ? '電圧の決まり・線の損失の置き換えが効いている。' : 'この系統は見るだけ（遊びの決まりは変わらない）。';
  if (av.collapse) {
    const overLine = av.why === 'high' ? overNetLine(g, av.over || av.ac?.over) : '';
    return dSec('lacv', `電圧と無効電力${info('volt')}`, '保てない', `<p class="small gneg">この網は${acCollapseText(av.why, !!g.acRules)}</p>${overLine}<p class="small">P-V 曲線：いまこの網は電圧が保てないので、曲線は出せない</p><p class="small">${modeTxt}</p>${unitButtons(units)}`);
  }
  const x = av.f;
  if (!x) return '';
  const nmA = A.esc(Gm.nodeOf(g, l.a).name), nmB = A.esc(Gm.nodeOf(g, l.b).name);
  const aSend = x.pa >= 0; // 有効電力の入る側が送り端
  const vs = aSend ? av.va : av.vb, vr = aSend ? av.vb : av.va;
  const ps = aSend ? x.pa : -x.pb, qs = aSend ? x.qa : -x.qb, pr = aSend ? x.pb : -x.pa, qr = aSend ? x.qb : -x.qa;
  const eps = ((vs - vr) / vr) * 100;
  const dAc = Math.abs(((av.ta - av.tb) * 180) / Math.PI);
  const dDc = Gm.lineDeltaDeg(l, Math.abs(f.p || 0), hz, g.t);
  const vTxt = (nm, v) => `${nm} <b class="${vClass(v)}">${v.toFixed(3)} pu</b>（${kvText(v * av.kv)} kV）`;
  // 1.41.2 受電端円線図（π 形の線。回線の数・リアクトルの分も入れる。Vs は今の値で固定）
  const pi = Gm.acLinePu(l, hz, n, g.t);
  const toRecv = (y) => (aSend ? { p: y.pb / Gm.AC_SB, q: y.qb / Gm.AC_SB } : { p: -y.pa / Gm.AC_SB, q: -y.qa / Gm.AC_SB });
  const dpq = g.acDayPQ?.[l.id] || {};
  const pts = [{ k: 'now', ...toRecv(x) }, ...(dpq.day ? [{ k: 'day', ...toRecv(dpq.day) }] : []), ...(dpq.night ? [{ k: 'night', ...toRecv(dpq.night) }] : [])];
  const abcd = Gm.lineAbcd(pi);
  const cplx = (z) => `${z[0].toFixed(4)} ${z[1] < 0 ? '−' : '+'} j${Math.abs(z[1]).toFixed(4)}`;
  const circleHtml = `<p class="small"><b>受電端円線図</b>（受け端 ${aSend ? nmB : nmA}。基準 100 MVA の pu）</p>
    ${recvCircleSvg({ pi, vs, pts })}
    <p class="small">π 形の線：A = 1 + ZY/2 = ${cplx(abcd.A)}、B = Z = ${cplx(abcd.B)}（${n} 回線）。送り端の電圧 Vs = ${vs.toFixed(3)} pu で固定し、受け端の電圧 Vr = 0.95・1.00・1.05 の円を描いた。受け端の電力 Pr + jQr は、中心 −(A*/B*)Vr²・半径 VsVr/|B| の円の上にある。</p>`;
  const pvOpen = detailOpen.has('lacv-more');
  const pvBoxHtml = `<div data-pvbox="${l.id}"${pvOpen ? ' data-loaded="1"' : ''}>${pvOpen ? pvSecHtml(g, lc, l) : '<p class="small muted">開くと P-V 曲線を計算する</p>'}</div>`;
  // 1.41.1 上には 両端の電圧・電圧降下率・有効電力と無効電力・充電容量 だけ。式・相差角・解き方は「くわしく」に畳む
  const more = `<details class="gpuhelp" data-dsec="lacv-more"${pvOpen ? ' open' : ''}><summary>くわしく</summary>
    ${circleHtml}
    ${pvBoxHtml}
    <p class="small">電圧降下率 ε =（送り端 − 受け端）÷ 受け端（送り端 ${aSend ? nmA : nmB}）。電圧の降下はおよそ (RP + XQ) ÷ V。無効電力を遠くへ送ると電圧が下がる。</p>
    <p class="small">線の損失：${kw(x.loss)}（交流で解いた値）・今の損失の表示 ${kw(f.loss || 0)}</p>
    <p class="small">相差角 δ：${dAc.toFixed(2)}°（交流で解いた値）・${dDc.toFixed(2)}°（直流法）</p>
    <p class="small">網ごとに交流の潮流を高速分離法で解いた（${av.ac.it} 回で収束）。${modeTxt}</p>
  </details>`;
  const body = `${acArrowSvg({ nmA, nmB, va: av.va, vb: av.vb, x })}
    <p class="small">両端の電圧：${vTxt(nmA, av.va)}・${vTxt(nmB, av.vb)}</p>${puHelp()}
    <p class="small">電圧降下率：<b>${eps.toFixed(2)}%</b></p>
    <p class="small">送り端：有効 ${kwS(ps)}・無効 ${varTxt(qs)} ／ 受け端：有効 ${kwS(pr)}・無効 ${varTxt(qr)}</p>
    <p class="small">充電容量：${varTxt(x.charge)}（線の対地静電容量が出す無効電力。長い線・ケーブルほど大きい）</p>
    ${more}
    ${unitButtons(units)}`;
  return dSec('lacv', `電圧と無効電力${info('volt')}`, `${Math.min(av.va, av.vb).toFixed(3)} pu`, body);
}

// ---- 1.14.0 直流送電の詳細（下シート）：送る量と向き・つまみ・損失の内訳・畳める見出し ----
export function hvdcPanel(g, lc, id) {
  const t = g.t;
  const h = (g.hvdcs || []).find((x) => x.id === id);
  if (!h) return { title: '直流送電', html: '<p class="note">ありません</p>' };
  const nameA = Gm.nodeOf(g, h.a)?.name || h.a;
  const nameB = Gm.nodeOf(g, h.b)?.name || h.b;
  const fl = g.last?.hvdcs?.[id];
  const ready = h.readyAt <= t;
  const capMw = Math.round(h.kw / 1000);
  const fullLoss = Gm.hvdcLoss(h, h.kw);
  let status = '';
  let alertHtml = '';
  if (!ready) {
    status = `<p class="small">工事中（あと ${hoursText(h.readyAt - t)}）</p>`;
  } else if (h.downUntil > t) {
    alertHtml = `<div class="gsalert"><p>${A.esc(h.downWhy || '修理')}で停止（あと ${Mn.hoursText(Math.max(1, h.downUntil - t))}）</p></div>`;
  } else if (fl?.status === 'oneSide') {
    alertHtml = '<div class="gsalert warn"><p>両側の交流の網がつながっていない（両端に変電所と交流の線・発電機が要る）</p></div>';
  } else if (fl?.status === 'sameNet') {
    status = '<p class="small">両端が同じ網。直流の線は要らない（交流の線で足りる）</p>';
  } else if (fl?.status === 'blackout') {
    alertHtml = '<div class="gsalert warn"><p>片側の網が全域停電のため送れない（他励式の変換器は交流側の電圧が要る）</p></div>';
  } else if (fl?.totalKw > 0.5) {
    const dirTxt = fl.dir === 'b2a' ? `${A.esc(nameB)} → ${A.esc(nameA)}` : `${A.esc(nameA)} → ${A.esc(nameB)}`;
    const parts = [fl.planKw > 0.5 ? `計画 ${kw(fl.planKw)}` : '', fl.helpKw > 0.5 ? `応援 ${kw(fl.helpKw)}` : ''].filter(Boolean).join(' ＋ ');
    status = `<p class="small">いまの送電：<b>${dirTxt} ${kw(fl.totalKw)}</b>（${parts}）</p>
      <p class="small">損失の内訳：合計 <b>${kw(fl.loss)}</b>（変換所 2 か所 ${kw(fl.convLoss)} ＋ 直流線 ${kw(fl.lineLoss)} ・ 効率 ${(fl.eff * 100).toFixed(1)}%）</p>`;
  } else {
    status = `<p class="small">待機中（使える容量 ${kw(h.kw)}）。別の網どうしで、どちらかが足りなくなると自動で応援する。</p>`;
  }
  const chips = [
    dChip('容量', kw(h.kw)),
    dChip('長さ', `${h.km.toFixed(1)} km`),
    !ready ? dChip('状態', '工事中') : h.downUntil > t ? dChip('状態', '停止中', 'ng') : fl?.totalKw > 0.5 ? dChip('送電', kw(fl.totalKw), 'ok') : dChip('状態', fl?.status === 'oneSide' || fl?.status === 'blackout' ? '未接続・停止' : '待機'),
  ];
  if (ready && !(h.downUntil > t) && fl?.totalKw > 0.5) chips.push(dChip('損失', kw(fl.loss)));
  const ctrl = g.hvdcCtrl?.[id] || { dir: 'a2b', kw: 0 };
  const dir = ctrl.dir === 'b2a' ? 'b2a' : 'a2b';
  const planMw = Math.min(capMw, Math.max(0, Math.round(((ctrl.kw || 0) / 1000) / 10) * 10));
  const stat = g.hvdcStat?.[id];
  const statHtml = stat && (stat.todayCount || stat.yearCount)
    ? `<p class="small">自動応援の記録：今日 ${stat.todayCount || 0}回（${kwh(stat.todayKwh || 0)}） ／ 今年 ${stat.yearCount || 0}回（${kwh(stat.yearKwh || 0)}）</p>`
    : '';
  const knob = ready
    ? `<div class="gfcbox">
        <p class="small"><b>計画送電（つまみ）</b>：自動応援はいつでも動く。ここで指定した分は毎日流す。</p>
        <div class="gseg">${[['a2b', `${A.esc(nameA)} → ${A.esc(nameB)}`], ['b2a', `${A.esc(nameB)} → ${A.esc(nameA)}`]].map(([k, lb]) => `<button class="btn small ${dir === k ? 'on' : ''}" data-hdir="${k}">${lb}</button>`).join('')}</div>
        <label class="row gfcslider"><input type="range" min="0" max="${capMw}" step="10" value="${planMw}" data-hmw><b data-hmwv>${planMw} MW</b>${planMw > 0 ? '<button class="btn small" type="button" data-hzero>0 に戻す</button>' : ''}</label>
      </div>`
    : '';
  const canOpt = Gm.hvdcOptChoices(g, lc, id).length > 0;
  const cableOptHtml = h.cableKm > 0
    ? (() => {
        const optTxt = h.opts?.bury ? `${optIcon('bury')}${Gm.LINE_OPTS.bury.name}${h.optAt?.bury > t ? `（工事中 あと${Mn.hoursText(h.optAt.bury - t)}）` : ''}` : 'なし';
        const cutYr = Gm.cableCutRate(h, t) * Gm.YEAR_DAYS;
        return `<p class="small">危険：${hazardText(['anchor'])} ・ 対策：${optTxt} ・ ケーブル損傷 1年に ${cutYr.toFixed(1)}回ほど</p>${Gm.optOn(h, 'bury', t) ? `<p class="small">地図の印：${optKey('bury')}</p>` : ''}`;
      })()
    : '';
  const units = [...new Set([...(Gm.BLUEPRINTS.hvdc?.units || []), ...((lc.tables || Gm.gridTables(null)).blueprint?.hvdc || []), ...perfUnitsOf(lc, 'hvdc')])];
  const facilBody = `<p class="small">両端の交直変換所（サイリスタ・逆弧なし）と直流 250 kV の線。ケーブルの長さで送れる量は減らない。満負荷の損失目安：変換所 2 か所 ${kw(fullLoss.convLoss)} ＋ 直流線 ${kw(fullLoss.lineLoss)}（効率 ${(fullLoss.eff * 100).toFixed(1)}%）</p>
    ${status}${cableOptHtml}${statHtml}${unitButtons(units)}`;
  return {
    title: A.esc(Gm.hvdcName(g, h)),
    html: `<div class="gssub glinehead">${pic('hvdc', 'mini')}<span>${Gm.HVDC.name} ${kw(h.kw)} ・ ${h.km.toFixed(1)} km${h.cableKm > 0 ? `（うち海の上 ${h.cableKm.toFixed(1)} km）` : ''}${h.proto ? ' ・ 試作' : ''}</span></div>
      <div class="gchips-d">${chips.join('')}</div>
      ${alertHtml}
      ${canOpt ? '<div class="gsrow2"><button class="btn" data-haddopt>対策を足す<small>後から（費用は割増）</small></button></div>' : ''}
      ${knob}
      ${dSec('facil', '設備と損失', `${kw(h.kw)}`, facilBody)}
      ${Gm.isHokuhon(h.a, h.b) ? dSec('hist', '史実と出典', '', '<p class="small gfact">史実の線路は約 167 km（うちケーブル約 43 km）。1979年12月に直流 15万 kW で運転開始（出典 S11・S28・S43） <button class="link" data-sources>出典の一覧</button></p>') : ''}
      ${dSec('rm', '撤去', '', '<button class="btn small" data-rm>直流送電を撤去</button>')}`,
    bind: ({ $, onAll }) => {
      onAll('[data-sources]', 'click', sourcesSheet);
      onAll('[data-haddopt]', 'click', () => hvdcOptDialog(id));
      onAll('[data-hdir]', 'click', async (e) => {
        const d = e.currentTarget.dataset.hdir;
        const cur = G().hvdcCtrl?.[id] || { dir: 'a2b', kw: 0 };
        Gm.setHvdcPlan(G(), id, { dir: d, kw: cur.kw || 0 });
        await save();
        if (U.sel?.detail) drawDetail(true);
        else if (U.panel) drawPanel(true);
      });
      onAll('[data-hmw]', 'input', (e) => {
        const lbl = $('[data-hmwv]');
        if (lbl) lbl.textContent = `${e.target.value} MW`;
      });
      onAll('[data-hmw]', 'change', async (e) => {
        const mw = Number(e.target.value);
        const cur = G().hvdcCtrl?.[id] || { dir: 'a2b', kw: 0 };
        Gm.setHvdcPlan(G(), id, { dir: cur.dir || 'a2b', kw: mw * 1000 });
        await save();
        if (U.sel?.detail) drawDetail(true);
        else if (U.panel) drawPanel(true);
        band(`直流送電の計画送電を ${mw ? `${mw} MW` : '0 MW'} にした`);
      });
      onAll('[data-hzero]', 'click', async () => {
        const cur = G().hvdcCtrl?.[id] || { dir: 'a2b', kw: 0 };
        Gm.setHvdcPlan(G(), id, { dir: cur.dir || 'a2b', kw: 0 });
        await save();
        if (U.sel?.detail) drawDetail(true);
        else if (U.panel) drawPanel(true);
        band('直流送電の計画送電を 0 MW にした');
      });
      onAll('[data-rm]', 'click', () => removeDialog('hvdc', id));
    },
  };
}
