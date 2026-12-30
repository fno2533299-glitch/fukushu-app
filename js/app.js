// 画面と操作（設計図 2章の画面遷移）
import * as db from './db.js';
import * as L from './logic.js';
import * as GU from './gridui.js';
import { pickModes } from './griddev.js';
import { CHANGELOG, entryOf } from './changelog.js';
import { aboutHtml } from './about.js';
import { bindItems, itemsHtml, keptOnReset, settingGroups } from './settings.js';
import { openGuide, openHowto, info } from './help.js';
import { FIG_QUESTIONS } from './figq.js';
import * as R from './roads.js';
import { seGain, soundAllowed } from './sound.js';
import { initBgm } from './bgm.js';
import * as MK from './mockui.js';

const app = document.getElementById('app');
const banner = document.getElementById('banner');

const S = {
  data: null, // 問題データ { subjects, questions }
  settings: L.withDefaults(null),
  states: {},
  logs: [],
  sessions: [],
  reports: [],
  session: null,
  cards: null, // カードと称号のデータ { series, cards, titles }（1.4.0）
  gacha: [], // ガチャの記録
  collection: { titles: {}, awakened: {} }, // 称号を手に入れた日・カードが覚醒した日（一度入ったら消えない）
  grid: null, // 動く系統の状態（1.5.0。js/grid.js）。1.8.0：いまのモードの系統
  gridOther: null, // 1.8.0：もう一方のモードの系統（自由モードをまだ始めていなければ null）
  gridMode: 'history', // 1.8.0：いま遊んでいるモード（'history' 史実／'free' 自由）
  from: 'home', // 出題対象・データ管理を開いた元の画面（'home'／'settings'。1.74.0）
  view: null, // いま出している画面（'grid'＝系統。時間が進んだら描き直すため）
  sumRead: {}, // 1.9.0：単元のまとめを開いた記録（kv summaryRead。{ unitId: { at, revision, via, count } }）
  roadSince: null, // 1.50.0：道のコインを数え始めた時刻（kv roadSince）
  quota: null, // 1.22.0：毎日の宝箱（kv quota。{ start, chests }）
  pendingGridAch: [], // 1.30.0：系統の画面で達成した実績（次の結果画面に出す）
  mock: null, // 1.80.0：途中の模試（kv mock。js/mock.js の newMock）
  updateBand: null, // 1.10.5：新しい版を初めて開いたとき、ホームに出す帯の版（× か押すと null）
};

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const today = () => L.localDate();

// ---- 表示の部品 ----

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// 問題文などの書式：**太字**、改行、$数式$
// refs（1.10.5）：〔選択肢b〕 の置き換えに使う。{ order }＝表示中の並び（A〜D の印で出す）、{ choices }＝並びを出していない画面（選択肢の文の先頭を「」で出す）
function rich(text, refs = null) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(L.CHOICE_REF, (m, id) => crefHtml(id, refs))
    .replace(/\n/g, '<br>');
}

function crefHtml(id, refs) {
  const r = L.choiceRefLabel(id, refs);
  if (!r) return '<span class="crefq">（選択肢）</span>';
  if (r.mark) return `<span class="cref" role="img" aria-label="選択肢${r.mark}">${r.mark}</span>`;
  return `<span class="crefq">「${esc(r.head)}」</span>`;
}

function renderMath(el) {
  if (!window.renderMathInElement) return;
  window.renderMathInElement(el, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false },
    ],
    throwOnError: false,
  });
}

// 1.74.0 動く系統の画面は、文字の大きさの設定を使わない（配置が決まった大きさのため）
const markGrid = (html) => document.documentElement.classList.toggle('ingrid', html.startsWith('<div class="gscreen'));

function show(html, after) {
  hideLamp();
  S.view = null;
  markGrid(html);
  app.innerHTML = html;
  renderMath(app);
  window.scrollTo(0, 0);
  after?.();
}

// 1.38.0 メモのランプ（#app の外・body 直下に置き、問題画面・段階問題の間だけ出す）
let lampRoot = null;
let lampCur = null;
const LAMP_TAB_SVG = `<svg viewBox="0 0 46 24" width="46" height="24" aria-hidden="true">
  <circle cx="9" cy="6" r="3" fill="#4a1712"/><circle cx="23" cy="6" r="3" fill="#ff4b36"/><circle cx="37" cy="6" r="3" fill="#4a1712"/>
  <rect x="6" y="12" width="6" height="10" rx="2" fill="#15171a" stroke="#4c5057" stroke-width=".8"/><rect x="6.8" y="17.2" width="4.4" height="4" rx="1" fill="#c6cad1"/>
  <rect x="20" y="12" width="6" height="10" rx="2" fill="#15171a" stroke="#4c5057" stroke-width=".8"/><rect x="20.8" y="12.8" width="4.4" height="4" rx="1" fill="#c6cad1"/>
  <rect x="34" y="12" width="6" height="10" rx="2" fill="#15171a" stroke="#4c5057" stroke-width=".8"/><rect x="34.8" y="17.2" width="4.4" height="4" rx="1" fill="#c6cad1"/>
</svg>`;
function ensureLampRoot() {
  if (lampRoot) return lampRoot;
  lampRoot = document.createElement('div');
  lampRoot.id = 'lampRoot';
  lampRoot.className = 'lamp-root';
  lampRoot.hidden = true;
  const rows = [0, 1]
    .map((r) => `<div class="lamp-row">${Array.from({ length: 8 }, (_, c) =>
      `<button type="button" class="lamp-cell" data-lamp-r="${r}" data-lamp-c="${c}" aria-label="${r === 0 ? '上の列' : '下の列'}の左から ${c + 1} 番目" aria-pressed="false"><span class="lamp-led" aria-hidden="true"></span><span class="lamp-sw" aria-hidden="true"><span class="lamp-lever"></span></span></button>`,
    ).join('')}</div>`)
    .join('');
  lampRoot.innerHTML = `<button type="button" class="lamp-tab" data-lamp-open aria-label="メモのランプを出す">${LAMP_TAB_SVG}</button>
    <section class="lamp-panel" data-lamp-panel aria-label="メモのランプ" hidden>
      <div class="lamp-rows">${rows}</div>
      <div class="lamp-foot"><button type="button" class="lamp-close" data-lamp-close>しまう</button></div>
    </section>`;
  document.body.appendChild(lampRoot);
  lampRoot.querySelector('[data-lamp-open]').addEventListener('click', () => {
    if (!lampCur) return;
    lampCur.lampOpen = true;
    syncLamp(lampCur);
  });
  lampRoot.querySelector('[data-lamp-close]').addEventListener('click', () => {
    if (!lampCur) return;
    lampCur.lampOpen = false;
    syncLamp(lampCur);
  });
  lampRoot.querySelectorAll('.lamp-cell').forEach((btn) =>
    btn.addEventListener('click', () => {
      if (!lampCur) return;
      const r = Number(btn.dataset.lampR);
      const c = Number(btn.dataset.lampC);
      lampCur.lamps[r] ^= 1 << c;
      syncLamp(lampCur);
    }),
  );
  return lampRoot;
}
function hideLamp() {
  lampCur = null;
  if (lampRoot) lampRoot.hidden = true;
  app.style.paddingBottom = '';
}
function syncLamp(cur) {
  if (!cur || S.settings.memoLamp === false) return hideLamp();
  if (!Array.isArray(cur.lamps) || cur.lamps.length < 2) cur.lamps = [0, 0];
  lampCur = cur;
  const root = ensureLampRoot();
  const tab = root.querySelector('[data-lamp-open]');
  const panel = root.querySelector('[data-lamp-panel]');
  const open = !!cur.lampOpen;
  root.hidden = false;
  tab.hidden = open;
  panel.hidden = !open;
  root.querySelectorAll('.lamp-cell').forEach((btn) => {
    const r = Number(btn.dataset.lampR);
    const c = Number(btn.dataset.lampC);
    btn.setAttribute('aria-pressed', String(Boolean((cur.lamps[r] >> c) & 1)));
  });
  app.style.paddingBottom = open ? `${panel.offsetHeight + 24}px` : '72px';
}

function on(sel, ev, fn) {
  app.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, fn));
}

function figureHtml(q) {
  if (!q.figure) return '';
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(q.figure);
  return `<button class="figure" data-zoom><img src="${src}" alt="図"></button>`;
}

function bindFigureZoom() {
  on('[data-zoom]', 'click', (e) => {
    const img = e.currentTarget.querySelector('img');
    const ov = document.createElement('div');
    ov.className = 'zoom';
    ov.innerHTML = `<img src="${img.src}" alt="図（拡大）"><p>タップで閉じる</p>`;
    ov.addEventListener('click', () => ov.remove());
    document.body.append(ov);
  });
}

function subjectOf(id) {
  return S.data?.subjects.find((s) => s.subjectId === id);
}
function unitName(unitId) {
  for (const s of S.data?.subjects || []) {
    const u = s.units.find((u) => u.unitId === unitId);
    if (u) return u.name;
  }
  return unitId;
}

function unitSubjectId(unitId) {
  return S.data?.subjects.find((s) => s.units.some((u) => u.unitId === unitId))?.subjectId;
}
// 単元名の（…）を省いた短い名前（タイル用）
function shortName(name) {
  return name.replace(/（.*?）/g, '');
}

// 定着（濃い）と学習中（薄い）の横棒
function barHtml(g) {
  const pct = (n) => (g.total ? (n / g.total) * 100 : 0);
  return `<span class="bar"><i class="bm" style="width:${pct(g.mastered)}%"></i><i class="bl" style="width:${pct(g.learning)}%"></i></span>`;
}

// ---- テーマ（シンプル／演出あり）と効果音 ----

function applyTheme() {
  const root = document.documentElement;
  root.dataset.theme = S.settings.theme === 'fx' ? 'fx' : 'simple';
  root.dataset.text = S.settings.textSize || 'normal'; // 1.74.0 文字の大きさ（style.css）
  window.applyScheme?.(S.settings.scheme); // 1.74.0 画面の明るさ（index.html）
}
const fx = () => S.settings.theme === 'fx';

// 効果音は Web Audio で作る（ファイルを同梱しない）。iPhone のマナーモードでは鳴らさない（ambient）
let audioCtx = null;
const primeAudio = () => (fx() && soundAllowed(S.settings) ? openAudio() : null);
// 1.71.0 音の準備だけ（鳴らすかどうかは呼ぶ側が決める。系統の音は、シンプルでも選べば鳴る）
function openAudio() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state !== 'running') audioCtx.resume()?.catch(() => {});
  } catch {
    audioCtx = null;
  }
  return audioCtx;
}
function playCorrect() {
  playNotes([[880, 0], [1318.5, 0.08]]);
}
// ガチャでカードが表になったとき（演出ありのみ）。レア度が高いほど音が増える
function playReveal(rarity) {
  const notes = [[659.3, 0], [880, 0.09], [1108.7, 0.18], [1318.5, 0.27]];
  playNotes(notes.slice(0, rarity + 1));
}
// 宝箱が開いたとき（演出ありのみ）。大きな宝箱・今週の宝箱は音を多く
function playChest(chest) {
  if (chest.big) return playNotes([[523.3, 0], [659.3, 0.07], [784, 0.14], [1046.5, 0.21], [1318.5, 0.29]]);
  if (chest.kind === 'week') return playNotes([[659.3, 0], [880, 0.08], [1108.7, 0.16], [1318.5, 0.24]]);
  playNotes([[659.3, 0], [880, 0.08], [1318.5, 0.16]]);
}
// セットを終えたとき（演出ありのみ）。よかったことがあると、音を 1 つ増やす
function playFinish(good) {
  playNotes([[523.3, 0], [659.3, 0.1], [784, 0.2], ...(good ? [[1046.5, 0.32]] : [])]);
}
function playNotes(notes, ac = primeAudio()) {
  if (!ac) return;
  try {
    const vol = seGain(S.settings); // 効果音の大きさ（設定）
    if (!vol) return;
    const t = ac.currentTime + 0.02;
    notes.forEach(([f, d]) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.16 * vol), t + d + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.28);
      o.connect(g).connect(ac.destination);
      o.start(t + d);
      o.stop(t + d + 0.3);
    });
  } catch {
    /* 音が出せなくても続ける */
  }
}

function toast(msg) {
  banner.textContent = msg;
  banner.className = 'banner info';
  banner.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (banner.hidden = true), 3000);
}

function ctx(extra = {}) {
  return {
    data: S.data,
    states: S.states,
    logs: S.logs,
    settings: S.settings,
    asked: new Set(),
    today: today(),
    ...extra,
  };
}

// ---- 通貨・レベル・称号・カード（1.4.0） ----

const num = (n) => Number(n).toLocaleString('ja-JP');
const achOpts = () => ({ gridRecord: S.gridRec, quota: S.quota, cards: S.cards, collection: S.collection, gachaLog: S.gacha, roadSince: S.roadSince });
const walletNow = () => L.wallet(S.logs, S.data, S.gacha, L.coinEvents(S.logs, S.data, achOpts()));
const RARITY_STARS = { 1: '★', 2: '★★', 3: '★★★' };

async function queueGridAch(id) {
  if (!id || S.pendingGridAch.includes(id)) return;
  S.pendingGridAch = [...S.pendingGridAch, id];
  await db.putKV('pendingGridAch', S.pendingGridAch);
}

// 称号とカードの覚醒を記録から判定し、新しく手に入ったものを保存する（一度入ったら消えない）
async function syncCollection() {
  const got = { titles: [], awakened: [] };
  if (!S.cards || !S.data) return got;
  const col = S.collection;
  const prog = L.questionProgress(S.logs);
  for (const id of L.ownedCards(S.gacha).keys()) {
    const card = cardById(id);
    if (!card || col.awakened[id] || !L.canAwaken(card, S.data, prog)) continue;
    col.awakened[id] = today();
    got.awakened.push(card);
  }
  const dates = L.titleDates(S.cards.titles, { logs: S.logs, data: S.data, gachaLog: S.gacha, cards: S.cards, gridRecord: S.gridRec, quota: S.quota, collection: col, roadSince: S.roadSince });
  for (const [id, d] of dates) {
    if (col.titles[id]) continue;
    col.titles[id] = d;
    got.titles.push(S.cards.titles.find((t) => t.titleId === id));
  }
  if (got.titles.length || got.awakened.length) await db.putKV('collection', col);
  return got;
}

function cardById(id) {
  return S.cards?.cards.find((c) => c.cardId === id);
}
function titleById(id) {
  return S.cards?.titles.find((t) => t.titleId === id);
}
function equippedTitle() {
  const id = S.settings.titleId;
  return id && S.collection.titles[id] ? titleById(id) : null;
}

// ホームの上の1行：レベル・次のレベルまで・付けている称号
function levelLineHtml() {
  const w = walletNow();
  const t = equippedTitle();
  return `<button class="lvline" data-go="card">
      <span class="lvb">Lv<b>${w.level}</b></span>
      <span class="ttl">${t ? esc(t.name) : '<span class="small">称号なし</span>'}</span>
      <span class="nx">${w.tickets ? `<span class="ticket">券 ${w.tickets}</span>` : ''}次まで ${num(w.toNext)}</span>
      <span class="lvbar"><i style="width:${(w.into / w.need) * 100}%"></i></span>
    </button>`;
}

// ---- ホーム ----

// 1.9.0：初めての単元（まとめあり）は、問題の前にまとめを出す（1.74.0：設定で切れる）
const summaryFirst = (q) => S.settings.autoSummary !== false && L.needsAutoSummary(S.data, S.logs, S.sumRead, q);

// ホームの一番上に出しておく「さっと出題」の1問目。答えるとそのままセットが始まる
function quickCardHtml() {
  if (!S.preview) {
    const q = L.pickWarmup(ctx()); // 1問目は始めやすい問題（期限が来て前回正解 → 基礎）
    S.preview = q ? { q, order: L.shuffle(q.choices) } : null;
  }
  if (!S.preview) return '<section class="card"><p class="note">いま出せる問題がありません（「出題対象」を確認してください）</p></section>';
  const { q, order } = S.preview;
  // 1.9.0：1問目が初めての単元（まとめあり）なら、問題の代わりに「まとめを読む」を出す（読んでから解く）
  if (summaryFirst(q)) {
    return `<section class="card quick sumcue">
      <p class="spread small"><span>さっと${S.settings.quickSize}問 ・ 1問目</span><span class="lv lv-${q.level}">${q.level}</span></p>
      <p class="sumcuet"><span class="small">初めての単元</span><b>${esc(subjectOf(q.subjectId)?.name)}「${esc(shortName(unitName(q.unitId)))}」</b></p>
      <p class="note">解く前に、この単元のまとめ（1画面）を読もう</p>
      <button class="btn primary big wide" data-qsum>まとめを読む</button>
    </section>`;
  }
  const peek = L.summaryOfQuestion(S.data, q) ? '<button class="btn sumbtn small qpeek" data-qpeek>まとめを見る</button>' : '';
  return `<section class="card quick">
      <p class="spread small"><span>さっと${S.settings.quickSize}問 ・ 1問目</span><span class="lv lv-${q.level}">${q.level}</span></p>
      ${figureHtml(q)}
      <div class="stem">${rich(q.stem, { order })}</div>
      <div class="choices">
        ${order.map((c, i) => `<button class="choice" data-qchoice="${esc(c.choiceId)}"><span class="mark">${'ABCD'[i]}</span><span>${rich(c.text)}</span></button>`).join('')}
      </div>
      <button class="btn idk" data-qidk>わからない</button>
      ${peek}
    </section>`;
}

// 外部試験の「合格まであと何点」（行の一覧。compact はホーム用）
function examBar(r) {
  const pct = (n) => Math.min(100, (n / r.full) * 100);
  return `<span class="ebar"><i class="g" style="width:${pct(r.got)}%"></i><i class="r" style="width:${pct(r.made - r.got)}%"></i><b class="pass" style="left:${pct(r.pass)}%"></b></span>`;
}
// 1.14.4 goal の行（合格点のない試験）は「合格」ではなく「目標」と言う
function examLeft(r) {
  if (r.goal) return r.got >= r.pass ? '<b class="ok">目標に到達</b>' : `目標まで あと<b>${r.pass - r.got}</b>点`;
  return r.got >= r.pass ? '<b class="ok">合格点に到達</b>' : `合格まで あと<b>${r.pass - r.got}</b>点`;
}
// caps のある行の説明（「試験」タブだけ）：選択問題は本番と同じく 20点（20題）までで数えます
function examCapsHtml(r) {
  return (r.capList || [])
    .map((c) => `<p class="small">${esc(c.blank)}問題は本番と同じく ${c.cap}点${c.perItem ? `（${Math.floor(c.cap / c.perItem)}題）` : ''}までで数えます</p>`)
    .join('');
}

function examCardHtml() {
  const rows = L.examScores(S.data, S.logs);
  if (!rows.length) return '';
  const names = [...new Set(rows.map((r) => r.examName))];
  return `<button class="mapcard exam" data-go="exam">
      <span class="spread"><b>${esc(names.join('・'))}</b><span class="go">くわしく ›</span></span>
      ${rows
        .slice(0, 4)
        .map((r) => `<span class="erow"><span class="spread small"><span>${names.length > 1 ? esc(r.examName) + ' ' : ''}${esc(r.subject)}（${r.year}年）</span><span>${examLeft(r)}</span></span>${examBar(r)}</span>`)
        .join('')}
      ${rows.length > 4 ? `<span class="small">ほか ${rows.length - 4}件</span>` : ''}
    </button>`;
}

// 継続日数（今日まだ解いていなければ昨日まで）。途切れても責めない言い方にする
function streakHtml() {
  if (!S.logs.length) return '';
  const k = L.streakInfo(S.logs, today());
  const best = k.best > 1 ? ` ・ 最長 ${k.best}日` : '';
  return `<span class="streak">${k.current ? `継続 <b>${k.current}</b>日` : '今日解くと 1日目'}${best}</span>`;
}

// ---- 毎日の宝箱（1.22.0） ----

function syncQuotaSync() {
  const res = L.syncQuota(S.quota, S.logs, today(), S.settings);
  if (res.changed) {
    S.quota = res.quota;
    db.putKV('quota', S.quota);
  }
  return res.added;
}

async function syncQuotaNow() {
  const res = L.syncQuota(S.quota, S.logs, today(), S.settings);
  if (res.changed) {
    S.quota = res.quota;
    await db.putKV('quota', S.quota);
  }
  return res.added;
}

function chestLabel(c) {
  return c.kind === 'week' ? '今週の宝箱' : c.big ? '大きな宝箱' : '毎日の宝箱';
}

// ダークファンタジー調の宝箱 SVG（閉／開、通常／大きな宝箱／週の宝箱）
function chestSvg(c, opened = false) {
  const p = c.big
    ? { wood: '#5b1e28', dark: '#360f16', lid: '#762936', band: '#e6b84c', trim: '#ffd978', gem: '#ff6b6b' }
    : c.kind === 'week'
      ? { wood: '#233659', dark: '#152038', lid: '#2f4978', band: '#d6deec', trim: '#f2c14e', gem: '#6bb8ff' }
      : { wood: '#5a3d28', dark: '#352214', lid: '#735035', band: '#c99b42', trim: '#e8c46a', gem: '#5cc98a' };
  const coins = opened
    ? `<ellipse cx="60" cy="48" rx="34" ry="9" fill="#3a2310"/>
       <circle cx="44" cy="44" r="7" fill="#f2c14e" stroke="#b68018" stroke-width="1.5"/>
       <circle cx="56" cy="41" r="8" fill="#ffd978" stroke="#b68018" stroke-width="1.5"/>
       <circle cx="69" cy="43" r="7.5" fill="#f2c14e" stroke="#b68018" stroke-width="1.5"/>
       <circle cx="78" cy="46" r="6" fill="#e6b84c" stroke="#b68018" stroke-width="1.5"/>
       <circle cx="51" cy="47" r="6.5" fill="#ffe49e" stroke="#b68018" stroke-width="1.2"/>
       <circle cx="64" cy="47" r="7" fill="#ffd978" stroke="#b68018" stroke-width="1.2"/>`
    : '';
  const lid = opened
    ? `<g transform="translate(0 -16) rotate(-14 22 44)">
         <path d="M18 44 Q18 22 30 22 H90 Q102 22 102 44 Z" fill="${p.lid}" stroke="${p.band}" stroke-width="3"/>
         <rect x="33" y="22" width="8" height="22" fill="${p.band}"/>
         <rect x="79" y="22" width="8" height="22" fill="${p.band}"/>
         <path d="M18 44 H102" stroke="${p.trim}" stroke-width="3"/>
       </g>`
    : `<path d="M16 48 Q16 24 30 24 H90 Q104 24 104 48 Z" fill="${p.lid}" stroke="${p.band}" stroke-width="3"/>
       <rect x="33" y="24" width="8" height="24" fill="${p.band}"/>
       <rect x="79" y="24" width="8" height="24" fill="${p.band}"/>
       <rect x="14" y="45" width="92" height="6" rx="2" fill="${p.band}"/>`;
  const lock = opened
    ? ''
    : `<rect x="52" y="42" width="16" height="17" rx="4" fill="${p.trim}" stroke="${p.dark}" stroke-width="2"/>
       <circle cx="60" cy="50" r="3.2" fill="${p.gem}"/>`;
  const stars = c.big
    ? `<path d="M60 10 L62 15 L67 17 L62 19 L60 24 L58 19 L53 17 L58 15 Z" fill="${p.trim}"/>`
    : '';
  return `<svg class="chestsvg" viewBox="0 0 120 100" aria-hidden="true">
    ${stars}
    ${coins}
    <rect x="18" y="48" width="84" height="38" rx="6" fill="${p.wood}" stroke="${p.band}" stroke-width="3"/>
    <rect x="20" y="54" width="80" height="30" rx="4" fill="${p.dark}" opacity="0.35"/>
    <rect x="33" y="48" width="8" height="38" fill="${p.band}"/>
    <rect x="79" y="48" width="8" height="38" fill="${p.band}"/>
    ${lid}
    ${lock}
  </svg>`;
}

function quotaCardHtml() {
  const st = L.quotaStatus(S.quota, S.logs, today(), S.settings);
  const pct = Math.min(100, (st.todayCount / st.target) * 100);
  const r = 8.5;
  const C = 2 * Math.PI * r;
  const dots = Array.from({ length: L.QUOTA_COIN.weekDays }, (_, i) => `<i class="qdot${i < st.weekDays ? ' on' : ''}"></i>`).join('');
  const chests = st.unopened
    .map((c) => {
      const key = L.chestKey(c);
      const sub = c.kind === 'week' ? '週5日達成' : c.date !== today() ? `${fmtDate(c.date)} の分` : '';
      return `<div class="qchest${c.big ? ' big' : ''}${c.kind === 'week' ? ' week' : ''}">
        <span class="qart">${chestSvg(c, false)}</span>
        <span class="qmeta"><b>${esc(chestLabel(c))}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
        <button class="btn primary small qopen" data-openchest="${esc(key)}">開ける</button>
      </div>`;
    })
    .join('');
  return `<section class="card qbox${st.todayDone ? ' done' : ''}">
    <div class="qrow">
      <span class="qtoday">
        <svg class="qring" viewBox="0 0 22 22" aria-hidden="true">
          <circle cx="11" cy="11" r="${r}" fill="none" stroke="var(--line)" stroke-width="2.6"/>
          <circle cx="11" cy="11" r="${r}" fill="none" stroke="${st.todayDone ? 'var(--ok)' : 'var(--primary)'}" stroke-width="2.6" stroke-dasharray="${(C * pct) / 100} ${C}" stroke-linecap="round" transform="rotate(-90 11 11)"/>
        </svg>
        <span>今日 <b>${st.todayCount}</b>／${st.target}${st.todayDone ? ' <b class="qchk">✓</b>' : ''}</span>
      </span>
      <span class="qweek">
        <span class="small">今週</span>
        <span class="qdots${st.weekDone ? ' full' : ''}" aria-label="今週 ${Math.min(st.weekDays, L.QUOTA_COIN.weekDays)}/${L.QUOTA_COIN.weekDays}日">${dots}</span>
      </span>
    </div>
    <span class="qbar"><i style="width:${pct}%"></i></span>
    ${chests ? `<div class="qchests">${chests}</div>` : ''}
  </section>`;
}

// 宝箱を開けて保存し、演出オーバーレイを出す
async function openChest(key, onAfter) {
  const res = L.openQuotaChest(S.quota, key);
  if (!res.chest) return;
  S.quota = res.quota;
  await db.putKV('quota', S.quota);
  onAfter?.(res.chest);
  revealChest(res.chest);
}

function revealChest(chest) {
  const tier = chest.big ? 'r3 big' : chest.kind === 'week' ? 'r2 week' : 'r1';
  const ov = document.createElement('div');
  ov.className = `gacha chest ${tier}`;
  const coinsHtml = fx()
    ? Array.from({ length: chest.big ? 10 : 6 }, (_, i) => `<i class="cpop" style="--i:${i}"></i>`).join('')
    : '';
  ov.innerHTML = `<div class="gstage cheststage">
      <div class="cburst">${coinsHtml}</div>
      <div class="cbox"><span class="cclosed">${chestSvg(chest, false)}</span><span class="copened">${chestSvg(chest, true)}</span></div>
    </div>
    <div class="gres">
      <p class="rs">${esc(chestLabel(chest))}</p>
      <p class="gname cgain">+${num(chest.coins)} コイン</p>
      <p class="gnote">所持コイン ${num(walletNow().balance)}</p>
      <div class="actions"><button class="btn primary" data-close>閉じる</button></div>
    </div>`;
  document.body.append(ov);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!fx() || still) {
    ov.classList.add('open', 'done');
  } else {
    const wait = chest.big ? 850 : 650;
    setTimeout(() => {
      ov.classList.add('open');
      playChest(chest);
    }, wait);
    setTimeout(() => ov.classList.add('done'), wait + 380);
  }
  ov.querySelector('[data-close]').onclick = () => ov.remove();
}

function home() {
  stopTimer();
  S.reading = null;
  if (!S.data || L.activeQuestions(S.data).length === 0) return dataScreen();
  syncQuotaSync();
  const due = L.countDue(ctx());
  const total = L.activeQuestions(S.data).length;
  const todayLogs = S.logs.filter((l) => L.localDate(new Date(l.answeredAt)) === today());
  const g = L.groupProgress(L.activeQuestions(S.data), L.questionProgress(S.logs));
  const ach = L.achievements(S.logs, S.data, achOpts());
  const ready = [...L.masteryReadyByUnit(ctx()).values()].reduce((a, b) => a + b, 0);
  show(
    `${a2hsBandHtml()}${updateBandHtml()}
    <header class="top"><h1>復習アプリ</h1>${streakHtml()}</header>
    ${MK.homeBand()}
    ${quotaCardHtml()}
    ${levelLineHtml()}
    ${quickCardHtml()}
    ${examCardHtml()}
    ${GU.homeCard()}
    <button class="mapcard" data-go="record">
      <span class="spread"><b>知識マップ</b><span class="go">記録を見る ›</span></span>
      ${barHtml(g)}
      <span class="spread small"><span>定着 ${g.mastered} ・ 学習中 ${g.learning} ／ ${g.total}問</span><span>実績 ${ach.filter((a) => a.achievedAt).length} / ${ach.length}</span></span>
      ${ready ? `<span class="small readyline"><span class="spark">✦</span> 今日解くと定着しそう ${ready}問</span>` : ''}
    </button>
    <section class="card stat">
      <div><span class="big">${due}</span><span>復習期限の問題</span></div>
      <div><span class="big">${todayLogs.length}</span><span>今日解いた問題</span></div>
      <div><span class="big">${total}</span><span>出題中の問題</span></div>
    </section>
    <nav class="menu">
      <button class="btn big" data-go="おまかせ">おまかせ<small>${S.settings.questionsPerSet}問</small></button>
      <button class="btn big" data-go="復習優先">復習優先<small>${due}問</small></button>
      <button class="btn big" data-go="select">科目・単元指定</button>
      <button class="btn big" data-go="read">読み流し<small>答えずに読むだけ・記録しない</small></button>
    </nav>
    <nav class="menu sub">
      <button class="btn" data-go="target">出題対象</button>
      <button class="btn" data-go="settings">設定</button>
    </nav>`,
    () => {
      bindFigureZoom();
      bindA2hsBand();
      bindUpdateBand();
      MK.bindHome();
      const quick =async (choiceId) => {
        const first = S.preview;
        S.preview = null;
        await startSession('さっと', null, first);
        answer(choiceId);
      };
      on('[data-qchoice]', 'click', (e) => {
        primeAudio(); // iPhone では、タップの直後でないと音を出す準備ができない
        quick(e.currentTarget.dataset.qchoice);
      });
      on('[data-qidk]', 'click', () => quick(null));
      // 1.9.0：1問目の前にまとめを読む（自動で出すのと同じ）・1問目を解きながらまとめを見る（わからない扱い）
      const quickSummary = async (via) => {
        const first = S.preview;
        S.preview = null;
        await startSession('さっと', null, first);
        if (via === 'peek') S.session.current.peeked = true;
        summaryScreen(L.summaryOfQuestion(S.data, first.q).unitId, { via, q: first.q });
      };
      on('[data-qsum]', 'click', () => quickSummary('auto'));
      on('[data-qpeek]', 'click', () => quickSummary('peek'));
      on('[data-openchest]', 'click', (e) => {
        primeAudio();
        openChest(e.currentTarget.dataset.openchest, () => home());
      });
      on('[data-go]', 'click', (e) => {
        const g = e.currentTarget.dataset.go;
        if (g === 'select') selectScreen();
        else if (g === 'target') ((S.from = 'home'), targetScreen());
        else if (g === 'settings') settingsScreen();
        else if (g === 'read') startReading();
        else if (g === 'grid') GU.screen('map', true);
        else if (g === 'record' || g === 'exam' || g === 'card') {
          S.calMonth = null;
          recordScreen(g === 'record' ? 'map' : g);
        } else if (g === '復習優先' && due === 0) toast('期限の来た問題はありません');
        else startSession(g, null);
      });
    },
  );
}

// ---- 科目・単元・レベルの選択 ----

function selectScreen() {
  const subjects = L.listedSubjects(S.data); // ゲームの中だけで出す科目（系統の事故）は出さない
  const pre = S.lastScope;
  let subjectId = pre?.subjectId || subjects[0].subjectId;
  const levelsOn = L.LEVELS.filter((lv) => S.settings.levelEnabled[lv]);

  const render = () => {
    const subj = subjectOf(subjectId);
    const counts = (unitId) =>
      L.activeQuestions(S.data).filter((q) => [q.unitId, ...(q.subUnitIds || [])].includes(unitId)).length;
    const units = [...subj.units].sort((a, b) => a.order - b.order);
    show(
      `<header class="top"><button class="back" data-back>‹ ホーム</button><h1>科目・単元指定</h1></header>
      <section class="card">
        <h2>科目</h2>
        ${subjects
          .map(
            (s) =>
              `<label class="row"><input type="radio" name="subj" value="${esc(s.subjectId)}" ${s.subjectId === subjectId ? 'checked' : ''}>${esc(s.name)}</label>`,
          )
          .join('')}
      </section>
      <section class="card">
        <h2>単元 <button class="link" data-all>すべて</button><button class="link" data-none>解除</button></h2>
        ${units
          .map((u) => {
            const n = counts(u.unitId);
            const checked = pre?.subjectId === subjectId ? pre.unitIds.includes(u.unitId) : true;
            return `<label class="row ${n ? '' : 'muted'}"><input type="checkbox" name="unit" value="${esc(u.unitId)}" ${checked && n ? 'checked' : ''} ${n ? '' : 'disabled'}>${esc(u.name)}<span class="count">${n}問</span></label>`;
          })
          .join('')}
      </section>
      <section class="card">
        <h2>レベル</h2>
        ${levelsOn
          .map(
            (lv) =>
              `<label class="row"><input type="checkbox" name="level" value="${lv}" ${!pre || pre.levels.includes(lv) ? 'checked' : ''}>${lv}</label>`,
          )
          .join('')}
        ${levelsOn.length < 3 ? '<p class="note">OFFにしたレベルは「出題対象」で戻せます</p>' : ''}
      </section>
      <div class="actions"><button class="btn primary big" data-start>開始</button></div>`,
      () => {
        on('[data-back]', 'click', home);
        on('input[name=subj]', 'change', (e) => {
          subjectId = e.target.value;
          render();
        });
        on('[data-all]', 'click', () => app.querySelectorAll('input[name=unit]:not(:disabled)').forEach((i) => (i.checked = true)));
        on('[data-none]', 'click', () => app.querySelectorAll('input[name=unit]').forEach((i) => (i.checked = false)));
        on('[data-start]', 'click', () => {
          const unitIds = [...app.querySelectorAll('input[name=unit]:checked')].map((i) => i.value);
          const levels = [...app.querySelectorAll('input[name=level]:checked')].map((i) => i.value);
          if (!unitIds.length || !levels.length) return toast('単元とレベルを1つ以上選んでください');
          const scope = { subjectId, unitIds, levels };
          if (!L.pickNext('科目・単元指定', ctx({ scope }))) return toast('この条件で出せる問題がありません');
          S.lastScope = scope;
          startSession('科目・単元指定', scope);
        });
      },
    );
  };
  render();
}

// ---- 出題対象（科目・単元・レベル・段階解放）と、設定（1.74.0）----

// 直近の正解率と、次のおまかせの組み方（1.4.1）
function planLine() {
  const { accuracy: a, tier } = L.omakaseTier(S.logs);
  const pct = a.count ? `${Math.round(a.rate * 100)}%` : '—';
  const rate = a.count >= L.RECENT_MIN ? `直近の正解率 ${pct}（${a.count}回）` : `直近の正解率 ${pct}（${a.count}回。${L.RECENT_MIN}回までは標準の組み方）`;
  return `${rate} ・ 次のおまかせ：${L.planLabel(L.slotCounts(S.settings.questionsPerSet, tier))}`;
}

// 出題対象・データ管理の「戻る」：開いた元の画面（ホームか設定）へ
const backLabel = () => (S.from === 'settings' ? '設定' : 'ホーム');
const goBack = () => (S.from === 'settings' ? settingsScreen(true) : home());

function targetScreen() {
  const st = S.settings;
  const all = L.activeQuestions(S.data);
  const correct = L.correctIdSet(S.logs);
  const unlockText = (unitId) => {
    const u = L.unitUnlockStatus(unitId, all, correct, st);
    return ['応用', '試験']
      .filter((lv) => all.some((q) => q.unitId === unitId && q.level === lv))
      .map((lv) =>
        u[lv].unlocked
          ? `<span class="tag ok">${lv} 解放</span>`
          : `<span class="tag">${lv} ${u[lv].have}/${u[lv].need}</span>`,
      )
      .join('');
  };
  show(
    `<header class="top"><button class="back" data-back>‹ ${backLabel()}</button><h1>出題対象</h1></header>
    <section class="card">
      <h2>レベル（OFFはどのモードでも出しません）</h2>
      ${L.LEVELS.map(
        (lv) =>
          `<label class="row switch"><span>${lv}</span><input type="checkbox" data-level="${lv}" ${st.levelEnabled[lv] ? 'checked' : ''}></label>`,
      ).join('')}
    </section>
    ${L.listedSubjects(S.data)
      .map(
        (s) => `<section class="card">
        <label class="row switch"><h2>${esc(s.name)}</h2><input type="checkbox" data-subject="${esc(s.subjectId)}" ${st.subjectTarget[s.subjectId] !== false ? 'checked' : ''}></label>
        ${[...s.units]
          .sort((a, b) => a.order - b.order)
          .map((u) => {
            const n = all.filter((q) => q.unitId === u.unitId).length;
            return `<label class="row switch ${n ? '' : 'muted'}"><span>${esc(u.name)}<small>${n}問 ${unlockText(u.unitId)}</small></span><input type="checkbox" data-unit="${esc(u.unitId)}" ${st.unitTarget[u.unitId] !== false ? 'checked' : ''}></label>`;
          })
          .join('')}
      </section>`,
      )
      .join('')}
    <section class="card">
      <h2>段階解放（おまかせのみ）</h2>
      <p class="note">単元ごとに、下のレベルを何問正解したら次のレベルを出すか。「応用 1/2」は、まだ解放されていない応用の 正解数/必要数</p>
      <label class="row"><span>必要な正解数</span>
        <select data-threshold>
          <option value="" ${st.unlockThreshold == null ? 'selected' : ''}>半数（切り上げ）</option>
          ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${st.unlockThreshold === n ? 'selected' : ''}>${n}問</option>`).join('')}
        </select></label>
    </section>`,
    () => {
      on('[data-back]', 'click', goBack);
      const save = () => {
        S.preview = null; // 出題対象が変わったら、ホームの1問目も選び直す
        return db.putKV('settings', S.settings);
      };
      on('[data-level]', 'change', (e) => {
        st.levelEnabled[e.target.dataset.level] = e.target.checked;
        save();
      });
      on('[data-subject]', 'change', (e) => {
        st.subjectTarget[e.target.dataset.subject] = e.target.checked;
        save();
      });
      on('[data-unit]', 'change', (e) => {
        st.unitTarget[e.target.dataset.unit] = e.target.checked;
        save();
      });
      on('[data-threshold]', 'change', (e) => {
        st.unlockThreshold = e.target.value ? Number(e.target.value) : null;
        save();
        const y = window.scrollY;
        targetScreen();
        window.scrollTo(0, y);
      });
    },
  );
}

// 設定の画面に出す、出題対象とデータの 1 行
function targetLine() {
  const st = S.settings;
  const subs = L.listedSubjects(S.data);
  const on = subs.filter((s) => st.subjectTarget[s.subjectId] !== false);
  const off = on.flatMap((s) => s.units).filter((u) => st.unitTarget[u.unitId] === false).length;
  const lv = L.LEVELS.filter((x) => st.levelEnabled[x]);
  return `${on.length === subs.length ? `全${subs.length}科目` : `${on.length}／${subs.length}科目`}${off ? `（外した単元 ${off}）` : ''} ・ ${lv.join('・') || 'レベルなし'}`;
}
function dataLine() {
  if (!S.data?.questions.length) return '問題データの読み込み・バックアップの復元';
  const open = S.reports.filter((r) => !r.resolved).length;
  return `バックアップ：${S.lastBackup ? `${fmtDate(L.localDate(new Date(S.lastBackup)))} に書き出し` : 'まだ書き出していない'}${open ? ` ・ 疑問報告 ${open}件` : ''}`;
}

// 1.74.0 設定：項目は settings.js・sound.js。keep：前に見ていた位置に戻す（中の画面から戻ったとき）
function settingsScreen(keep = false) {
  const has = !!S.data?.questions.length;
  const y = keep ? S.setY || 0 : 0;
  const groups = settingGroups(
    { has, plan: planLine, target: has ? targetLine() : '', data: dataLine(), version: window.APP_VERSION },
    { look: applyTheme, theme: () => (applyTheme(), fx() && playCorrect()) }, // 演出ありにしたら、どんな音か試しに鳴らす
  );
  const act = (go) => {
    S.setY = window.scrollY;
    S.from = 'settings';
    ({ target: targetScreen, data: dataScreen, guide: openGuide, howto: () => openHowto(), changelog: changelogSheet, about: aboutSheet, a2hs: a2hsSheet, reset: resetSettingsSheet, demo: () => GU.enterDemo(), tutorial: () => GU.startTutorial() })[go]?.();
  };
  show(
    `<header class="top"><button class="back" data-back>‹ ${has ? 'ホーム' : '戻る'}</button><h1>設定</h1></header>
    <nav class="setnav" aria-label="設定の見出し">${groups.map((g) => `<button type="button" data-setjump="${g.id}">${esc(g.nav || g.name)}</button>`).join('')}</nav>
    <div data-setroot>${groups.map((g) => `<section class="card setcard" id="set-${g.id}"><h2>${esc(g.name)}</h2>${itemsHtml(g.items, S.settings)}</section>`).join('')}</div>`,
    () => {
      on('[data-back]', 'click', home);
      on('[data-setjump]', 'click', (e) => document.getElementById(`set-${e.currentTarget.dataset.setjump}`)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
      bindItems(
        app.querySelector('[data-setroot]'),
        groups.flatMap((g) => g.items),
        { st: () => S.settings, save: saveSettings, act, say: toast },
      );
      if (y) window.scrollTo(0, y);
    },
  );
}
function saveSettings() {
  S.preview = null; // 出題の決まりが変わったら、ホームの1問目も選び直す
  return db.putKV('settings', S.settings);
}
function resetSettingsSheet() {
  const dlg = document.createElement('div');
  dlg.className = 'modal';
  dlg.innerHTML = `<div class="sheet"><h2>設定を初めの値に戻す</h2>
      <p>学習の問題数と間隔・見た目・音・系統の表示を、初めの値に戻します。</p>
      <p class="note">出題対象（科目・単元・レベル）、学習の記録、コイン、系統、称号は変わりません。</p>
      <div class="actions"><button class="btn" data-close>やめる</button><button class="btn primary" data-ok>戻す</button></div></div>`;
  document.body.append(dlg);
  dlg.querySelector('[data-close]').onclick = () => dlg.remove();
  dlg.addEventListener('click', (e) => e.target === dlg && dlg.remove());
  dlg.querySelector('[data-ok]').onclick = async () => {
    dlg.remove();
    S.settings = L.withDefaults(keptOnReset(S.settings));
    await saveSettings();
    applyTheme();
    settingsScreen(true);
    toast('設定を初めの値に戻しました');
  };
}

// ---- 記録：知識マップ・カレンダー・豆知識・実績（要件定義書 4.8、設計図 1.8） ----

const SHADE_FILL = ['var(--card)', 'var(--m1)', 'var(--m2)', 'var(--m3)', 'var(--m4)'];
const SHADE_LEGEND = `<p class="legend"><span><i class="u0"></i>未着手</span><span><i class="u1"></i>学習中</span><span><i class="u2"></i>定着 半分未満</span><span><i class="u3"></i>半分以上</span><span><i class="u4"></i>すべて定着</span></p>`;

function recordScreen(tab) {
  const tabs = [['map', 'マップ'], ...(L.examScores(S.data, S.logs).length ? [['exam', '試験']] : []), ['cal', 'カレンダー'], ['trivia', '豆知識'], ['ach', '実績'], ['title', '称号'], ['card', 'カード'], ...(S.grid ? [['grid', '系統']] : [])];
  const body = { map: mapTab, exam: examTab, cal: calendarTab, trivia: triviaTab, ach: achievementsTab, title: titleTab, card: cardTab, grid: () => GU.gridRecordTab(() => recordScreen('grid')) }[tab]();
  show(
    `<header class="top"><button class="back" data-back>‹ ホーム</button><h1>記録</h1></header>
    <nav class="tabs${tabs.length > 5 ? ' two' : ''}">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</nav>
    ${body.html}`,
    () => {
      on('[data-back]', 'click', home);
      on('[data-tab]', 'click', (e) => recordScreen(e.currentTarget.dataset.tab));
      body.bind?.();
    },
  );
}

// 辺の途中に点を足して少しずらし、海岸線らしいでこぼこにする（毎回同じ形になるよう乱数は使わない）
function roughen(pts) {
  return pts.flatMap((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1;
    const k = (((i * 7 + pts.length * 3) % 5) - 2) * 3; // -6〜+6
    return [p, [(p[0] + q[0]) / 2 + (dy / len) * k, (p[1] + q[1]) / 2 - (dx / len) * k]];
  });
}
// 輪郭の点をなめらかな閉曲線にする（Catmull-Rom → ベジェ）
function smoothPath(pts) {
  const n = pts.length, P = (i) => pts[(i + n) % n];
  let d = `M${P(0)[0]},${P(0)[1]}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return d + 'Z';
}

// 全体マップ：島（分野）・町（科目）。問題データのある科目が登録済み、それ以外は点線の町（候補科目）
// 1.50.0：sel＝選んでいる町（その町の道だけを強調する）。道と資格の島は roads.js
const roadFoundText = (r, html = true) => {
  const names = `${R.townName(S.data, r.a)} ― ${R.townName(S.data, r.b)}`;
  return `道が見つかった：${html ? esc(names) : names}`;
};
const roadIsNew = (r) => L.daysBetween(L.localDate(new Date(r.foundAt)), today()) < 7;
function townsOf(map) {
  const m = new Map(map.places.map((p) => [p.subjectId, { key: p.subjectId, name: p.name, x: p.x, y: p.y }]));
  for (const t of R.EXAM_TOWNS) m.set(t.key, { ...t, exam: true });
  return m;
}
function roadsSvg(towns, found, sel) {
  const list = [...found.values()].filter((r) => towns.has(r.a) && towns.has(r.b)).sort((x, y) => roadIsNew(x) - roadIsNew(y));
  return list
    .map((r) => {
      const a = towns.get(r.a), b = towns.get(r.b);
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      const k = Math.min(26, len * 0.12) * (dx > 0 ? 1 : -1);
      const fresh = roadIsNew(r);
      const op = sel ? (r.a === sel || r.b === sel ? 1 : 0.08) : fresh ? 1 : 0.62;
      const w = r.found >= 8 ? 4.2 : r.found >= 3 ? 2.8 : 1.6;
      return `<path d="M${a.x},${a.y} Q${((a.x + b.x) / 2 - (dy / len) * k).toFixed(1)},${((a.y + b.y) / 2 + (dx / len) * k).toFixed(1)} ${b.x},${b.y}" fill="none" stroke="var(--${fresh ? 'road-new' : 'road'})" stroke-width="${w}" stroke-linecap="round" opacity="${op}"/>`;
    })
    .join('');
}
function mapSvg(map, stats, found = new Map(), sel = null) {
  const label = (name) => (name.length <= 6 ? [name] : [name.slice(0, Math.ceil(name.length / 2)), name.slice(Math.ceil(name.length / 2))]);
  let g = '';
  const towns = townsOf(map);
  const regions = [...map.regions, R.EXAM_REGION];
  const linked = new Set([sel, ...[...found.values()].filter((r) => r.a === sel || r.b === sel).flatMap((r) => [r.a, r.b])]);
  const dim = (key) => (sel && !linked.has(key) ? 0.4 : 1);
  for (const r of regions) {
    const open = r === R.EXAM_REGION ? R.EXAM_TOWNS.some((t) => stats.has(t.key)) : map.places.some((p) => p.region === r.id && stats.has(p.subjectId));
    g += `<path d="${smoothPath(roughen(r.pts))}" fill="var(--land)" stroke="var(--coast)" stroke-width="1.2" ${open ? '' : 'stroke-dasharray="3 4" opacity="0.55"'}/>`;
  }
  g += roadsSvg(towns, found, sel);
  for (const r of regions) {
    g += `<text x="${r.lx}" y="${r.ly}" text-anchor="middle" font-size="10" font-weight="600" letter-spacing="3" fill="var(--muted)" paint-order="stroke" stroke="var(--land)" stroke-width="3" stroke-linejoin="round">${esc(r.name)}</text>`;
  }
  for (const p of map.places) {
    const st = stats.get(p.subjectId);
    const name = label(st ? st.name : p.name).map((t, i) => `<tspan x="${p.x}" dy="${i ? 10 : 0}">${esc(t)}</tspan>`).join('');
    const text = `<text y="${p.y + 25}" text-anchor="middle" font-size="8.5" font-weight="${st ? 600 : 400}" fill="var(--${st ? 'text' : 'muted'})" paint-order="stroke" stroke="var(--land)" stroke-width="4" stroke-linejoin="round">${name}</text>`;
    if (st) {
      const C = 2 * Math.PI * 13, r = st.g.total ? st.g.mastered / st.g.total : 0;
      g += `<g class="node" data-town="${esc(p.subjectId)}" opacity="${dim(p.subjectId)}">
        <circle cx="${p.x}" cy="${p.y}" r="20" fill="transparent"/>
        <circle cx="${p.x}" cy="${p.y}" r="13" fill="var(--card)" stroke="var(--line)" stroke-width="2.5"/>
        <circle cx="${p.x}" cy="${p.y}" r="13" fill="none" stroke="var(--m4)" stroke-width="2.5" stroke-dasharray="${C * r} ${C}" transform="rotate(-90 ${p.x} ${p.y})" stroke-linecap="round"/>
        <circle cx="${p.x}" cy="${p.y}" r="9" fill="${SHADE_FILL[L.shadeLevel(st.g)]}"/>${text}${st.ready ? `<text class="spark" x="${p.x - 15}" y="${p.y - 9}" font-size="12" text-anchor="middle">✦</text>` : ''}</g>`;
    } else {
      g += `<g class="node" data-cand="${esc(p.name)}" opacity="${0.6 * dim(p.subjectId)}">
        <circle cx="${p.x}" cy="${p.y}" r="18" fill="transparent"/>
        <circle cx="${p.x}" cy="${p.y}" r="10" fill="var(--land)" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="2.5 3"/>${text}</g>`;
    }
  }
  for (const t of R.EXAM_TOWNS) {
    const st = stats.get(t.key);
    const text = `<text x="${t.x}" y="${t.y + 25}" text-anchor="middle" font-size="8.5" font-weight="${st ? 600 : 400}" fill="var(--${st ? 'text' : 'muted'})" paint-order="stroke" stroke="var(--land)" stroke-width="4" stroke-linejoin="round">${esc(t.name)}</text>`;
    const sq = (attr) => `<rect x="${t.x - 11}" y="${t.y - 11}" width="22" height="22" rx="5" ${attr}/>`;
    g += st
      ? `<g class="node" data-town="${t.key}" opacity="${dim(t.key)}"><circle cx="${t.x}" cy="${t.y}" r="21" fill="transparent"/>${sq(`fill="${SHADE_FILL[L.shadeLevel(st.g)]}" stroke="var(--m4)" stroke-width="2"`)}${text}</g>`
      : `<g class="node" data-cand="${esc(t.name)}" data-exam opacity="${0.6 * dim(t.key)}"><circle cx="${t.x}" cy="${t.y}" r="21" fill="transparent"/>${sq('fill="var(--land)" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="2.5 3"')}${text}</g>`;
  }
  return `<svg class="kmap" viewBox="0 0 360 726" role="img" aria-label="知識マップ">${g}</svg>`;
}

// 地図のすぐ下のカード：選んだ町の道の一覧。選んでいなければ最近見つけた道
function roadCardHtml(found, sel) {
  const count = (n) => `<span class="small">つながった問題 ${n}</span>`;
  if (sel) {
    const mine = [...found.values()].filter((r) => r.a === sel || r.b === sel).sort((x, y) => y.found - x.found);
    const rest = [...R.roadsOf(S.data)].filter(([k, r]) => (r.a === sel || r.b === sel) && r.total > 0 && !found.has(k)).length;
    const exam = sel.startsWith('x:');
    const go = exam ? (L.examScores(S.data, S.logs).length ? '試験の記録を見る' : '') : 'この科目を見る';
    return `<p class="spread"><b>${esc(R.townName(S.data, sel))}の道</b><span class="small">もう一度押すと全体</span></p>
      ${mine.length ? `<ul class="roads">${mine.map((r) => `<li><span>${esc(R.townName(S.data, r.a === sel ? r.b : r.a))}</span>${count(r.found)}</li>`).join('')}</ul>` : '<p class="small">見つけた道はまだありません</p>'}
      ${rest ? `<p class="small">まだ見つけていない道 ${rest} 本</p>` : ''}
      ${go ? `<button class="btn wide" data-towngo>${go}</button>` : ''}`;
  }
  if (!found.size) return '<p class="small">ほかの科目とつながる問題に正解すると、町と町の間に道ができます</p>';
  const recent = [...found.values()].filter(roadIsNew).sort((x, y) => y.foundAt.localeCompare(x.foundAt)).slice(0, 5);
  return `<p class="spread"><b>最近見つけた道</b><span class="small">町を押すと、その町の道だけ</span></p>
    ${recent.length ? `<ul class="roads">${recent.map((r) => `<li><span>${esc(R.townName(S.data, r.a))} ― ${esc(R.townName(S.data, r.b))}</span>${count(r.found)}</li>`).join('')}</ul>` : '<p class="small">この 7 日に見つけた道はありません</p>'}`;
}

function mapTab() {
  const prog = L.questionProgress(S.logs);
  const active = L.activeQuestions(S.data);
  const readyUnits = L.masteryReadyByUnit(ctx());
  const stats = new Map();
  for (const s of S.data.subjects) {
    const qs = active.filter((q) => q.subjectId === s.subjectId);
    const ready = s.units.reduce((a, u) => a + (readyUnits.get(u.unitId) || 0), 0);
    if (qs.length) stats.set(s.subjectId, { name: s.name, g: L.groupProgress(qs, prog), ready });
  }
  const listed = [...stats];
  for (const t of R.EXAM_TOWNS) {
    const qs = active.filter((q) => R.townKey(q.subjectId) === t.key);
    if (qs.length) stats.set(t.key, { name: t.name, g: L.groupProgress(qs, prog) });
  }
  const all = L.groupProgress(active, prog);
  const map = S.data.map;
  const found = R.foundRoads(S.data, S.logs);
  const roadM = R.roadCount(S.data, found);
  let sel = null;
  const figs = figSeen();
  return {
    html: `<section class="card map">
      <p class="spread small maphead"><span>定着 ${all.mastered} ・ 学習中 ${all.learning} ／ ${all.total}問</span>${map && roadM ? `<span>見つけた道 ${found.size} ／ ${roadM}${info('road')}</span>` : ''}</p>
      ${map ? `<div data-kmap>${mapSvg(map, stats, found)}</div>` : ''}
      ${map ? `<p class="legend"><span>点線の町＝まだ問題がない科目</span><span>薄い島＝まだ科目がない分野</span>${[...found.values()].some(roadIsNew) ? '<span><i class="rnew"></i>7 日以内に見つけた道</span>' : ''}${readyUnits.size ? '<span><b class="spark">✦</b> 今日解くと定着しそうな問題がある</span>' : ''}</p>` : ''}
    </section>
    ${map && roadM ? `<section class="card roadcard" data-roadcard>${roadCardHtml(found, null)}</section>` : ''}
    ${figs.seen.length ? `<button class="btn sumbtn wide" data-figlist>動く図の一覧<small>答えた問題の図 ${figs.seen.length} 個</small></button>` : ''}
    <section class="card">
      <h2>科目ごと</h2>
      ${listed
        .map(([sid, st]) => `<button class="subjrow" data-subj="${esc(sid)}"><span class="spread"><b>${esc(st.name)}${st.ready ? ' <span class="spark">✦</span>' : ''}</b><span class="small">定着 ${st.g.mastered} ・ 学習中 ${st.g.learning} ／ ${st.g.total}問 ›</span></span>${barHtml(st.g)}</button>`)
        .join('')}
    </section>`,
    bind: () => {
      on('[data-subj]', 'click', (e) => subjectMapScreen(e.currentTarget.dataset.subj));
      on('[data-figlist]', 'click', figListScreen);
      const box = app.querySelector('[data-kmap]');
      const card = app.querySelector('[data-roadcard]');
      if (!box) return;
      const pick = (key) => {
        sel = key;
        box.innerHTML = mapSvg(map, stats, found, sel);
        if (card) card.innerHTML = roadCardHtml(found, sel);
      };
      // 町：選ぶ・もう一度押すと戻る。海や島を押しても戻る
      box.addEventListener('click', (e) => {
        const cand = e.target.closest('[data-cand]');
        if (cand) return toast(`${cand.dataset.cand}は、まだ問題がない${'exam' in cand.dataset ? '試験' : '科目'}です`);
        const key = e.target.closest('[data-town]')?.dataset.town || null;
        if (key && !card) return key.startsWith('x:') ? recordScreen('exam') : subjectMapScreen(key);
        if (key || sel) pick(key === sel ? null : key);
      });
      card?.addEventListener('click', (e) => {
        if (!e.target.closest('[data-towngo]')) return;
        if (sel.startsWith('x:')) recordScreen('exam');
        else subjectMapScreen(sel);
      });
    },
  };
}

// 1.67.0 動く図の一覧：答えたことのある問題の図だけ（まだの問題は、図で答えが分かるので出さない）。科目ごと・問題データの順
function figSeen() {
  const done = new Set(S.logs.map((l) => l.questionId));
  const all = L.activeQuestions(S.data).filter((q) => FIG_QUESTIONS[q.questionId]);
  return { all, seen: all.filter((q) => done.has(q.questionId)) };
}
function figListScreen() {
  const { all, seen } = figSeen();
  const bySubj = S.data.subjects.map((s) => ({ s, qs: seen.filter((q) => q.subjectId === s.subjectId) })).filter((x) => x.qs.length);
  show(
    `<header class="top"><button class="back" data-back>‹ マップ</button><h1>動く図</h1></header>
    <section class="card"><p class="spread small"><span>見られる図 ${seen.length} ／ ${all.length}</span></p>
      <p class="small">答えたことのある問題の「動かして確かめる」です。まだ解いていない問題の図は、答えが先に見えてしまうので出しません。</p></section>
    ${bySubj.map(({ s, qs }) => `<section class="card"><h2>${esc(s.name)}</h2>${qs.map((q) => `<button class="subjrow" data-figq="${esc(q.questionId)}"><span class="spread"><b>${esc(q.title)}</b><span class="small">${esc(shortName(unitName(q.unitId)))}</span></span></button>`).join('')}</section>`).join('')}`,
    () => {
      on('[data-back]', 'click', () => recordScreen('map'));
      on('[data-figq]', 'click', (e) => figViewScreen(e.currentTarget.dataset.figq));
    },
  );
}
function figViewScreen(questionId) {
  const q = S.data.questions.find((x) => x.questionId === questionId);
  if (!q) return figListScreen();
  show(
    `<header class="top"><button class="back" data-back>‹ 一覧</button><h1>動く図</h1></header>
    <p><b>${esc(q.title)}</b></p>
    <p class="note">${esc(subjectOf(q.subjectId)?.name || '')} ・ ${esc(shortName(unitName(q.unitId)))}</p>
    ${figPlaceHtml(q)}
    <details class="card figqa"><summary>問題と解説を見る</summary>
      ${figureHtml(q)}
      <div class="stem">${rich(q.stem, { order: q.choices })}</div>
      <div class="choices done">${q.choices.map((c, i) => `<div class="choice ${c.choiceId === q.correctChoiceId ? 'correct' : ''}"><span class="mark">${'ABCD'[i]}</span><span>${rich(c.text)}</span></div>`).join('')}</div>
      <h2>解説</h2><p>${rich(q.explanation, { order: q.choices })}</p>
    </details>`,
    () => {
      on('[data-back]', 'click', figListScreen);
      bindFigureZoom();
      mountFig();
    },
  );
}

// 単元のタイル。sub は上に小さく出す科目名、chips は解放したレベルの印
function tileLabel(g) {
  return g.touched ? `定着 ${g.mastered}/${g.total}` : '未着手';
}
// button：押せるタイル（科目マップの「この単元を3問」）。spark：✦ の印（今日解くと定着しそう）
function unitTile(unitId, g, { sub = '', chips = '', button = false, spark = false, label = tileLabel(g), cls = '' } = {}) {
  const tag = button ? 'button' : 'div';
  return `<${tag} class="tile u${L.shadeLevel(g)}${cls ? ' ' + cls : ''}"${button ? ` data-unit="${esc(unitId)}"` : ''}>${spark ? '<span class="spark tsp">✦</span>' : ''}${sub ? `<span class="sj">${esc(sub)}</span>` : ''}<span class="nm">${esc(shortName(unitName(unitId)))}</span><span class="ft"><span class="lb">${label}</span>${chips ? `<span class="chips">${chips}</span>` : ''}</span></${tag}>`;
}

function subjectMapScreen(subjectId) {
  const s = subjectOf(subjectId);
  const prog = L.questionProgress(S.logs);
  const active = L.activeQuestions(S.data);
  const correct = L.correctIdSet(S.logs);
  const readyUnits = L.masteryReadyByUnit(ctx());
  const g = L.groupProgress(active.filter((q) => q.subjectId === subjectId), prog);
  const units = [...s.units].sort((a, b) => a.order - b.order);
  let withQ = 0, touched = 0, hasSum = false;
  const tiles = units
    .map((u) => {
      const inUnit = active.filter((q) => q.unitId === u.unitId);
      if (!inUnit.length) return `<div class="tile none"><span class="nm">${esc(shortName(u.name))}</span><span class="ft">問題なし</span></div>`;
      const gu = L.groupProgress(inUnit, prog);
      withQ++;
      if (gu.touched) touched++;
      const st = L.unitUnlockStatus(u.unitId, active, correct, S.settings);
      const chips = L.LEVELS.map((lv, i) =>
        inUnit.some((q) => q.level === lv) ? `<span class="chip l${i + 1} ${st[lv].unlocked ? 'on' : ''}">${lv[0]}</span>` : '',
      ).join('');
      const tile = unitTile(u.unitId, gu, { chips, button: true, spark: readyUnits.has(u.unitId) });
      // 1.9.0：まとめのある単元は、タイルの右上に「まとめ」（まだ開いていなければ点）
      if (!L.summaryFor(S.data, u.unitId)) return tile;
      hasSum = true;
      return `<div class="tilebox">${tile}<button class="tsum${S.sumRead[u.unitId] ? '' : ' unread'}" data-sum="${esc(u.unitId)}">まとめ</button></div>`;
    })
    .join('');
  show(
    `<header class="top"><button class="back" data-back>‹ マップ</button><h1>${esc(s.name)}</h1></header>
    <section class="card">
      <p class="spread small"><span>定着 ${g.mastered} ・ 学習中 ${g.learning} ／ ${g.total}問</span><span>手を付けた単元 ${touched}/${withQ}</span></p>
      ${barHtml(g)}
    </section>
    ${SHADE_LEGEND}
    <div class="tiles">${tiles}</div>
    <p class="note center">単元を押すと、その単元を${S.settings.quickSize}問${readyUnits.size ? '<br><span class="spark">✦</span> 今日解くと定着しそうな問題がある単元' : ''}<br>基・応・試：段階解放で、おまかせに出るようになったレベル（灰色はまだ）${hasSum ? '<br>まとめ：単元の要点を1画面で（点はまだ開いていないもの）' : ''}</p>`,
    () => {
      on('[data-back]', 'click', () => recordScreen('map'));
      on('[data-unit]', 'click', (e) => startUnit(subjectId, e.currentTarget.dataset.unit));
      on('[data-sum]', 'click', (e) => summaryScreen(e.currentTarget.dataset.sum, { via: 'map' }));
    },
  );
}

// 科目マップの単元タイルから「この単元を3問」
function startUnit(subjectId, unitId) {
  const scope = { subjectId, unitId };
  if (!L.pickNext('単元', ctx({ scope }))) return toast('この単元で出せる問題がありません（レベルのON/OFFを確認してください）');
  startSession('単元', scope);
}

// 外部試験：過去問を改題した問題で測った「合格まであと何点」
function examTab() {
  const rows = L.examScores(S.data, S.logs);
  const groups = [...new Set(rows.map((r) => r.examName))];
  return {
    html: `${groups
      .map(
        (name) => `<section class="card"><h2>${esc(name)}</h2>${rows
          .filter((r) => r.examName === name)
          .map(
            (r) => `<div class="erow big">
              <p class="spread"><b>${esc(r.subject)}（${r.year}年）</b><span>${examLeft(r)}</span></p>
              ${examBar(r)}
              <p class="small">取れる点 ${r.got} ／ ${r.goal ? '目標' : '合格'} ${r.pass} ／ 満点 ${r.full}</p>
              <p class="small">問題がある範囲 ${r.made}点分（${r.items}問）・ 解いた範囲 ${r.tried}点分${r.made < r.pass ? ` ・ ${r.goal ? '目標' : '合格点'}まで届くには、問題の追加が必要` : ''}</p>
              ${examCapsHtml(r)}
              ${MK.rowHtml(r.key)}
            </div>`,
          )
          .join('')}</section>`,
      )
      .join('')}
    <p class="legend"><span><i class="g"></i>取れる点</span><span><i class="r"></i>まだ取れていない点</span><span><i class="n"></i>問題がまだない範囲</span><span><i class="p"></i>${rows.some((r) => r.goal) ? '合格点・目標' : '合格点'}</span></p>
    <p class="note">その年の過去問を空欄ごとに4択にした問題で測っています。最後に解いた結果が正解の空欄の点だけを足すので、間違えたり「わからない」を押したりした空欄は、次に正解するまで数えません。小問の誘導つきで解いた回は数えず、誘導なしで解いた結果で決まります。</p>
    ${stuckHtml()}`,
    bind: () => {
      MK.bindRows();
      on('[data-stuck]', 'click', async (e) => {
        const q = S.data.questions.find((x) => x.questionId === e.currentTarget.dataset.stuck);
        if (!q || q.status !== '出題中') return toast('この問題はいま出題していません');
        // その元の問題から「この単元を◯問」（今の段階の誘導で出す）
        await startSession('単元', { subjectId: q.subjectId, unitId: q.unitId }, makeCurrent(q));
        presentCurrent();
      });
    },
  };
}

// 計算のつまずき（1.7.0）：小問の種類（値・式・代入）ごとの正解率と、間違えることの多い小問（3つまで）
function stuckHtml() {
  const st = L.stepStats(S.logs, S.data);
  if (!st.answered) return '';
  const pct = (k) => (k.answered ? `${Math.round(k.rate * 100)}%` : '—');
  return `<section class="card stuck"><h2>計算のつまずき</h2>
      <table><thead><tr><th>小問の種類</th><th>正解率</th><th>答えた数</th></tr></thead><tbody>
        ${st.kinds.map((k) => `<tr><td>${esc(k.kind)}</td><td>${pct(k)}</td><td>${k.answered}</td></tr>`).join('')}
      </tbody></table>
      <p class="small">値：途中の値・単位の換算／式：どの式を使うか／代入：数値を入れた式</p>
      ${
        st.hard.length
          ? `<p class="small"><b>間違えることの多い小問</b>（押すとその問題から解く）</p>${st.hard
              .map((h) => `<button class="row stuckrow" data-stuck="${esc(h.questionId)}"><span><b>${esc(h.title)}</b>（${esc(h.kind)}）<small>${esc(h.qTitle)}</small></span><span class="count">${h.answered}回中 ${h.missed}回</span></button>`)
              .join('')}`
          : '<p class="small">間違えた小問はまだありません</p>'
      }
    </section>`;
}

function calendarTab() {
  const counts = L.dailyCounts(S.logs);
  const now = new Date();
  const first = S.logs.length ? new Date(S.logs[0].answeredAt) : now;
  const months = [];
  for (let d = new Date(first.getFullYear(), first.getMonth(), 1); d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    months.push([d.getFullYear(), d.getMonth() + 1]);
  }
  const idx = Math.min(Math.max(S.calMonth ?? months.length - 1, 0), months.length - 1);
  const [y, m] = months[idx];
  const days = new Date(y, m, 0).getDate();
  const lv = (n) => (!n ? '' : n <= 10 ? 'u1' : n <= 20 ? 'u2' : n <= 30 ? 'u3' : 'u4');
  const cells = Array.from({ length: new Date(y, m - 1, 1).getDay() }, () => '<span></span>');
  let nDays = 0, nQ = 0;
  for (let d = 1; d <= days; d++) {
    const key = L.localDate(new Date(y, m - 1, d));
    const c = counts.get(key) || 0;
    if (c) (nDays++, (nQ += c));
    cells.push(`<span class="d ${lv(c)} ${key === today() ? 'today' : ''}">${d}</span>`);
  }
  return {
    html: `<section class="card">
      <div class="calhead"><button data-cal="-1" ${idx === 0 ? 'disabled' : ''} aria-label="前の月">‹</button><b>${y}年${m}月</b><button data-cal="1" ${idx === months.length - 1 ? 'disabled' : ''} aria-label="次の月">›</button></div>
      <div class="cal">${'日月火水木金土'.split('').map((w) => `<span class="wd">${w}</span>`).join('')}${cells.join('')}</div>
      <p class="legend right"><span>少</span><span><i class="u1"></i><i class="u2"></i><i class="u3"></i><i class="u4"></i></span><span>多</span></p>
    </section>
    <section class="card stat">
      <div><span class="big">${nDays}</span><span>解いた日</span></div>
      <div><span class="big">${nQ}</span><span>解いた問題</span></div>
    </section>`,
    bind: () =>
      on('[data-cal]', 'click', (e) => {
        S.calMonth = idx + Number(e.currentTarget.dataset.cal);
        recordScreen('cal');
      }),
  };
}

function triviaTab() {
  const answered = new Set(S.logs.map((l) => l.questionId));
  const active = L.activeQuestions(S.data).filter((q) => q.trivia);
  const order = new Map(S.data.subjects.flatMap((s) => s.units.map((u) => [u.unitId, u.order])));
  const seenAll = active.filter((q) => answered.has(q.questionId)).length;
  const groups = S.data.subjects
    .map((s) => {
      const qs = active.filter((q) => q.subjectId === s.subjectId);
      const seen = qs.filter((q) => answered.has(q.questionId)).sort((a, b) => order.get(a.unitId) - order.get(b.unitId));
      if (!qs.length) return '';
      return `<details class="card tvgroup" ${seen.length ? '' : 'data-empty'}>
        <summary class="spread"><b>${esc(s.name)}</b><span class="small">${seen.length} / ${qs.length}</span></summary>
        ${seen.map((q) => `<div class="tv"><p class="h">${esc(shortName(unitName(q.unitId)))} ・ ${esc(q.title)}</p><p class="b">${rich(q.trivia, { choices: q.choices })}</p></div>`).join('') || '<p class="note">この科目の問題を解くと、ここに集まります</p>'}
      </details>`;
    })
    .join('');
  return { html: `<p class="note center">集めた豆知識 ${seenAll} / ${active.length}（問題を解くと、その問題の豆知識がここに集まります）</p>${groups}` };
}

function achievementsTab() {
  const list = L.achievements(S.logs, S.data, achOpts());
  const fmt = (d) => d.split('-').map(Number).join('/');
  const detail = (a) => {
    const p = a.progress;
    if (!p) return esc(a.desc);
    if (a.id === 'gap30') return `いちばん長くあけて正解：${p.have}日`;
    if (a.id === 'unit-mastered') return `いちばん近い単元：${esc(subjectOf(unitSubjectId(p.unitId))?.name)}「${esc(shortName(unitName(p.unitId)))}」 ${p.have}/${p.need}`;
    if (a.id === 'subject-touched') return `いちばん近い科目：${esc(subjectOf(p.subjectId)?.name)} ${p.have}/${p.need}単元`;
    if (a.id === 'subject-all') return `いちばん近い科目：${esc(subjectOf(p.subjectId)?.name)} ${p.have}/${p.need}問`;
    if (a.id === 'day-3subjects') return `いちばん多い日：${p.have} / ${p.need}科目`;
    if (a.id === 'subjects-5' || a.id === 'all-touched') return `${p.have} / ${p.need}科目`;
    return `${p.have} / ${p.need}`;
  };
  const achRow = (a) => `<div class="ach ${a.achievedAt ? '' : 'yet'}">
    <span class="ic">${esc(a.icon)}</span>
    <span><b>${esc(a.name)}</b><small>${a.achievedAt ? `${esc(a.desc)} ・ ${fmt(a.achievedAt)}` : detail(a)}</small>${a.progress ? `<span class="bar"><i class="bm" style="width:${Math.min(100, (a.progress.have / a.progress.need) * 100)}%"></i></span>` : ''}</span>
  </div>`;
  const seriesRow = (key, items) => {
    const done = items.filter((a) => a.achievedAt);
    const last = done[done.length - 1] || null;
    const next = items.find((a) => !a.achievedAt) || null;
    const head = last || items[0];
    const bar = next?.progress ? `<span class="bar"><i class="bm" style="width:${Math.min(100, (next.progress.have / next.progress.need) * 100)}%"></i></span>` : '';
    const sub = last
      ? next
        ? `${esc(last.desc)} ・ 次は ${esc(next.name)}（${next.progress.have} / ${next.progress.need}）`
        : `すべて達成（${done.length} / ${items.length}） ・ ${fmt(last.achievedAt)}`
      : `次は ${esc(next.name)}（${next.progress ? `${next.progress.have} / ${next.progress.need}` : esc(next.desc)}）`;
    return `<details class="achseries">
      <summary class="ach ${last ? '' : 'yet'}">
        <span class="ic">${esc(head.icon)}</span>
        <span><b>${esc(last ? last.name : `${L.ACH_SERIES[key] || key}（まだ）`)}</b><small>${sub}</small>${bar}</span>
        <span class="achchev">${done.length}/${items.length} ▾</span>
      </summary>
      <div class="achseries-body">${items.map(achRow).join('')}</div>
    </details>`;
  };
  const renderItems = (catId, items) => {
    if (catId !== 'count') return items.map(achRow).join('');
    const seenSeries = new Set();
    const out = [];
    for (const a of items) {
      if (!a.series) {
        out.push(achRow(a));
        continue;
      }
      if (seenSeries.has(a.series)) continue;
      seenSeries.add(a.series);
      out.push(seriesRow(a.series, items.filter((x) => x.series === a.series)));
    }
    return out.join('');
  };
  const groups = L.ACH_CATEGORIES.map((c) => {
    const items = list.filter((a) => a.cat === c.id);
    if (!items.length) return '';
    const done = items.filter((a) => a.achievedAt).length;
    return `<details class="card achgroup"${done < items.length ? ' open' : ''}>
      <summary class="spread"><b>${esc(c.name)}</b><span class="small">達成 ${done} / ${items.length} <span class="achchev">▾</span></span></summary>
      <div class="achlist">${renderItems(c.id, items)}</div>
    </details>`;
  }).join('');
  return {
    html: `<p class="note center">達成 ${list.filter((a) => a.achievedAt).length} / ${list.length}</p>${groups}`,
  };
}

// ---- 称号（1.4.0）：持っている称号だけを出す。持っていない称号・隠し称号の条件は出さない ----

function fmtDate(d) {
  return d.split('-').map(Number).join('/');
}
const NO_CARD_DATA = '<p class="note">「カードと称号.json」を「設定」→「データ管理」→「問題データを読み込む」で読み込むと、使えるようになります。</p>';

function titleTab() {
  if (!S.cards) return { html: `<section class="card">${NO_CARD_DATA}</section>` };
  const cur = equippedTitle();
  const got = Object.entries(S.collection.titles)
    .map(([id, d]) => ({ t: titleById(id), d }))
    .filter((x) => x.t)
    .sort((a, b) => b.d.localeCompare(a.d));
  return {
    html: `<section class="card">
      <h2>付けている称号</h2>
      <p class="spread"><b class="curtitle">${cur ? esc(cur.name) : '<span class="small">なし</span>'}</b>${cur ? '<button class="btn small" data-equip="">外す</button>' : ''}</p>
    </section>
    <p class="note center">手に入れた称号 ${got.length}${got.length ? ' ・ 押すとホームに付けられます' : ''}</p>
    ${
      got.length
        ? `<section class="card">${got
            .map(
              ({ t, d }) => `<button class="titlerow${cur?.titleId === t.titleId ? ' on' : ''}" data-equip="${esc(t.titleId)}">
                <span class="spread"><b>${esc(t.name)}</b><small>${fmtDate(d)}</small></span>
                <span class="desc">${rich(t.description)}</span>
              </button>`,
            )
            .join('')}</section>`
        : '<section class="card"><p class="note">まだ称号はありません。解いているうちに、思わぬところで手に入ります。</p></section>'
    }`,
    bind: () =>
      on('[data-equip]', 'click', async (e) => {
        S.settings.titleId = e.currentTarget.dataset.equip || null;
        await db.putKV('settings', S.settings);
        recordScreen('title');
      }),
  };
}

// ---- カード（1.4.0）：ガチャ・図鑑・覚醒。持っていないカードの枚数・中身は出さない ----

// カードの絵柄（枠・名前・レア度はアプリが描く。画像がないときはレア度の色の仮の絵柄）
function cardFace(c, awakened = false) {
  const art = c.image ? `<img src="${c.image}" alt="" loading="lazy">` : '<span class="ph">◆</span>';
  return `<span class="cf r${c.rarity}${awakened ? ' awake' : ''}"><span class="art">${art}</span><span class="cn">${esc(c.name)}</span><span class="rs">${RARITY_STARS[c.rarity] || ''}</span></span>`;
}

function subjectLabel(id) {
  return subjectOf(id)?.name || S.data?.map?.places?.find((p) => p.subjectId === id)?.name || id;
}

function cardTab() {
  const w = walletNow();
  if (!S.cards) {
    return { html: `<section class="card wallet"><p class="spread"><span>コイン <b>${num(w.balance)}</b></span><span>ガチャ券 <b>${w.tickets}</b>枚</span></p>${NO_CARD_DATA}</section>` };
  }
  const owned = L.ownedCards(S.gacha);
  const pool = L.gachaPool(S.cards, owned);
  const enough = w.balance >= L.COIN.gacha;
  const gacha = !pool.length
    ? '<p class="soldout">入荷待ち</p><p class="note center">新しいカードが届くと、また引けるようになります</p>'
    : `<div class="gbtns">
        ${w.tickets ? `<button class="btn primary big" data-draw="ticket">券で引く<small>残り ${w.tickets}枚</small></button>` : ''}
        <button class="btn ${w.tickets ? '' : 'primary big'}" data-draw="coin" ${enough ? '' : 'disabled'}>コインで引く<small>${num(L.COIN.gacha)}</small></button>
      </div>
      ${!enough && !w.tickets ? `<p class="note center">あと ${num(L.COIN.gacha - w.balance)} コインで引けます（レベルが上がると券が1枚もらえます）</p>` : ''}`;
  const groups = S.cards.series
    .map((s) => {
      const mine = S.cards.cards.filter((c) => c.seriesId === s.seriesId && owned.has(c.cardId)).sort((a, b) => a.cardId.localeCompare(b.cardId));
      if (!mine.length) return '';
      const members = S.cards.cards.filter((c) => c.seriesId === s.seriesId && !c.retired);
      const complete = members.length && members.every((c) => owned.has(c.cardId));
      return `<section class="card"><h2>${esc(s.name)}${complete ? ' <span class="tag ok">コンプリート</span>' : ''}</h2>
        <div class="cgrid">${mine.map((c) => `<button class="cthumb" data-card="${esc(c.cardId)}">${cardFace(c, !!S.collection.awakened[c.cardId])}</button>`).join('')}</div></section>`;
    })
    .join('');
  return {
    html: `<section class="card wallet">
        <p class="spread"><span>コイン <b>${num(w.balance)}</b></span><span>ガチャ券 <b>${w.tickets}</b>枚</span></p>
        <p class="small">Lv ${w.level} ・ 次のレベルまで ${num(w.toNext)}（正解 100・定着 1,000・外部試験の初正解 配点×100・実績・新しい道 1,000）</p>
        ${gacha}
      </section>
      <p class="note center">所持 ${owned.size}枚</p>
      ${groups || '<p class="note center">まだカードがありません。ガチャを引くと、ここに並びます</p>'}`,
    bind: () => {
      on('[data-draw]', 'click', (e) => {
        primeAudio();
        drawGacha(e.currentTarget.dataset.draw);
      });
      on('[data-card]', 'click', (e) => cardDetail(e.currentTarget.dataset.card));
    },
  };
}

async function drawGacha(paid) {
  const w = walletNow();
  if (paid === 'ticket' ? w.tickets < 1 : w.balance < L.COIN.gacha) return toast(paid === 'ticket' ? 'ガチャ券がありません' : 'コインが足りません');
  const card = L.drawCard(S.cards, L.ownedCards(S.gacha), L.recentMasteredSubjects(S.logs, S.data, today()));
  if (!card) {
    toast('入荷待ちです');
    return recordScreen('card');
  }
  const hadAch = new Set(L.achievements(S.logs, S.data, achOpts()).filter((a) => a.achievedAt).map((a) => a.id));
  // 先に保存してから演出を出す（途中でアプリを閉じても、引いたカードは残る）
  S.gacha.push({ gachaId: uid(), at: new Date().toISOString(), cardId: card.cardId, paid, coins: paid === 'coin' ? L.COIN.gacha : 0 });
  await db.putKV('gachaLog', S.gacha);
  const got = await syncCollection();
  const newAch = L.achievements(S.logs, S.data, achOpts()).filter((a) => a.achievedAt && !hadAch.has(a.id));
  recordScreen('card');
  revealCard(card, got, newAch);
}

// 引いたときの演出：カードが裏返り、レア度で光り方が変わる（1〜2秒。演出ありでは少し派手に）
function revealCard(card, got, newAch = []) {
  const awakened = !!S.collection.awakened[card.cardId];
  const ov = document.createElement('div');
  ov.className = `gacha r${card.rarity}`;
  ov.innerHTML = `<div class="gstage"><div class="flip"><div class="gback"><span>？</span></div><div class="gfront">${cardFace(card, awakened)}</div></div></div>
    <div class="gres">
      <p class="rs">${RARITY_STARS[card.rarity] || ''}</p>
      <p class="gname">${esc(card.name)}</p>
      ${awakened ? '<p class="gnote">はじめから覚醒している！</p>' : ''}
      ${newAch.map((a) => `<p class="gnote">実績「${esc(a.name)}」を達成（+${num(a.coin)}コイン）</p>`).join('')}
      ${got.titles.map((t) => `<p class="gnote">称号「${esc(t.name)}」を手に入れた</p>`).join('')}
      <div class="actions"><button class="btn" data-close>閉じる</button><button class="btn primary" data-view>カードを見る</button></div>
    </div>`;
  document.body.append(ov);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = still ? 0 : fx() ? 1100 : 500;
  setTimeout(() => {
    ov.classList.add('open');
    if (fx()) playReveal(card.rarity);
  }, wait);
  setTimeout(() => ov.classList.add('done'), still ? 0 : wait + 700);
  ov.querySelector('[data-close]').onclick = () => ov.remove();
  ov.querySelector('[data-view]').onclick = () => {
    ov.remove();
    cardDetail(card.cardId);
  };
}

// 図鑑のカードを大きく表示：名前・説明文・つながる科目と単元・手に入れた日。覚醒したら続きの説明文も
function cardDetail(id) {
  const c = cardById(id);
  if (!c) return;
  const aw = S.collection.awakened[id];
  const g = L.cardGroup(c, S.data, L.questionProgress(S.logs));
  const links = (c.unitIds || []).length
    ? c.unitIds.map((u) => `${esc(subjectLabel(unitSubjectId(u)))}「${esc(shortName(unitName(u)))}」`)
    : (c.subjectIds || []).map((s) => esc(subjectLabel(s)));
  const awakenNote = aw
    ? ''
    : g.total
      ? `<p class="note">つながる${(c.unitIds || []).length ? '単元' : '科目'}の定着が半分以上になると覚醒し、続きが読めます（いま 定着 ${g.mastered} ／ ${g.total}問）</p>`
      : '<p class="note">つながる科目の問題が増えると、覚醒できるようになります</p>';
  const dlg = document.createElement('div');
  dlg.className = 'modal cardview';
  dlg.innerHTML = `<div class="sheet">
      <div class="cbig">${cardFace(c, !!aw)}</div>
      <p class="spread"><b class="gname">${esc(c.name)}</b><span class="rs r${c.rarity}">${RARITY_STARS[c.rarity] || ''}</span></p>
      <p class="story">${rich(c.story)}</p>
      ${aw ? `<p class="story awake">${rich(c.awakenedStory)}</p>` : ''}
      ${awakenNote}
      ${links.length ? `<p class="small">つながり：${links.join('・')}</p>` : ''}
      <p class="small">手に入れた日 ${fmtDate(L.ownedCards(S.gacha).get(id) || today())}${aw ? ` ・ 覚醒した日 ${fmtDate(aw)}` : ''}</p>
      <div class="actions"><button class="btn primary" data-close>閉じる</button></div>
    </div>`;
  document.body.append(dlg);
  renderMath(dlg);
  dlg.querySelector('[data-close]').onclick = () => dlg.remove();
  dlg.addEventListener('click', (e) => e.target === dlg && dlg.remove());
}

// ---- セッション・出題・解説 ----

let timerId = null;
function stopTimer() {
  clearInterval(timerId);
  timerId = null;
}
function checkTimer() {
  const ss = S.session;
  if (!ss) return;
  const clock = app.querySelector('.clock');
  if (clock) clock.textContent = elapsed();
  if (ss.timeNotified || isShort(ss.mode)) return;
  if (Date.now() - ss.startMs >= S.settings.sessionMinutes * 60000) {
    ss.timeNotified = true;
    banner.className = 'banner time';
    banner.innerHTML = `${S.settings.sessionMinutes}分たったよ。キリのいいところで終わろう <button aria-label="閉じる">×</button>`;
    banner.hidden = false;
    banner.querySelector('button').onclick = () => (banner.hidden = true);
  }
}

// さっと出題と「この単元を3問」は短いセット（7分の通知なし、結果画面は「もう3問」「終わる」）
const isShort = (mode) => mode === 'さっと' || mode === '単元';

// first：ホームに出しておいた1問目（さっと出題）。あれば、その問題から始める
async function startSession(mode, scope, first = null) {
  const now = new Date();
  const rec = { sessionId: uid(), mode, scope: scope || null, startedAt: now.toISOString(), endedAt: null };
  const size = isShort(mode) ? S.settings.quickSize : S.settings.questionsPerSet;
  S.session = { ...rec, rec, size, startMs: now.getTime(), asked: [], results: [], timeNotified: false };
  // おまかせは「新しい問題・復習・挑戦」の枠で組む（1.4.1）。枠は直近の正解率で、セットの始めに決める
  if (mode === 'おまかせ') S.session.plan = L.omakasePlan(size, S.logs).slots;
  banner.hidden = true;
  S.sessions.push(rec);
  await db.put('sessions', rec);
  stopTimer();
  timerId = setInterval(checkTimer, 1000);
  // 1.9.0：さっと出題で、出したときに未回答の基礎だった問題の数（セットの 2/3 を新しい問題にする）
  S.session.newCount = 0;
  if (first) {
    if (L.isNewBasic(first.q, S.states)) S.session.newCount++;
    S.session.asked.push(first.q.questionId);
    S.session.current = { lamps: [0, 0], lampOpen: false, ...first };
    return;
  }
  nextQuestion();
}

function sessionCtx() {
  const ss = S.session;
  const quickNeedNew = ss.mode === 'さっと' ? L.quickNeedNew(ss.size, ss.asked.length, ss.newCount) : 0;
  return ctx({ asked: new Set(ss.asked), scope: ss.scope, slot: ss.plan?.[ss.asked.length] || null, quickNeedNew });
}

function nextQuestion() {
  const ss = S.session;
  if (ss.asked.length >= ss.size) return endSession();
  const q = L.pickNext(ss.mode, sessionCtx());
  if (!q) return endSession(ss.asked.length === 0 ? '出せる問題がありません' : '');
  if (L.isNewBasic(q, S.states)) ss.newCount++;
  ss.asked.push(q.questionId);
  ss.current = makeCurrent(q);
  presentCurrent();
}

// 1.9.0：問題を出す直前に、初めての単元ならまとめを先に出す（単元ごとに1回だけ）。読み流し・系統の事故では出さない
function presentCurrent() {
  const { q } = S.session.current;
  if (summaryFirst(q)) return summaryScreen(q.unitId, { via: 'auto', q });
  questionScreen();
}

// ---- 段階問題（小問。1.7.0：設計図 1.12） ----
// 出す問題の今の段階（回答記録から計算）で、誘導あり・誘導少なめなら小問の列を付ける
function makeCurrent(q, order = L.shuffle(q.choices)) {
  const level = L.assistLevel(q, S.logs);
  const steps = L.stepsFor(q, level);
  if (!steps.length) return { q, order, lamps: [0, 0], lampOpen: false };
  return { q, order, level, assist: L.ASSIST_OF_LEVEL[level], steps, stepAnswers: [], stepOrder: L.shuffle(steps[0].choices), stepDone: false, stemOpen: true, lamps: [0, 0], lampOpen: false };
}

const CIRCLED = '①②③④⑤⑥';
const RESULT_CLS = { 正解: 'ok', 不正解: 'ng', わからない: 'idk' };

// 答えた小問の積み上げ：1行ずつ「① 見出し：正解の選択肢の文」、間違えた小問には印。押すと解説
// n：積み上げる数（正誤を見ている小問は、まだ積まない）
function stackHtml(cur, n = cur.stepAnswers.length) {
  if (!n) return '';
  return `<ol class="stack">${cur.stepAnswers
    .slice(0, n)
    .map((a, i) => {
      const s = cur.steps[i];
      const right = s.choices.find((c) => c.choiceId === s.correctChoiceId);
      const miss = a.result !== '正解';
      return `<li class="${miss ? 'miss' : ''}"><details><summary><span class="no">${CIRCLED[i]}</span><span class="tx"><b>${esc(s.title)}</b>：${rich(right.text)}</span>${miss ? `<span class="x" aria-label="${esc(a.result)}">${a.result === 'わからない' ? '？' : '✗'}</span>` : ''}</summary><p class="small">${rich(s.explanation, { choices: s.choices })}</p></details></li>`;
    })
    .join('')}</ol>`;
}

// 画面を描き直すが、スクロールの位置は残す（小問の正誤を出すとき）。to：描いたあとに見せる要素
function showStep(html, after, to = null) {
  const y = window.scrollY;
  hideLamp();
  S.view = null;
  markGrid(html);
  app.innerHTML = html;
  renderMath(app);
  window.scrollTo(0, to === 'top' ? 0 : y);
  after?.();
  const el = to && to !== 'top' ? app.querySelector(to) : null;
  if (el) {
    // 積み上げた小問がなるべく見えるように、要素の下の端を画面の下に合わせる（入りきらなければ上の端を）
    const r = el.getBoundingClientRect();
    if (r.height + 16 < window.innerHeight) {
      if (r.bottom > window.innerHeight - 8) window.scrollBy(0, r.bottom - window.innerHeight + 16);
    } else window.scrollBy(0, r.top - 8);
  }
}

function assistScreen(to = 'top') {
  const ss = S.session;
  const cur = ss.current;
  const { q, steps, stepAnswers } = cur;
  const i = stepAnswers.length - (cur.stepDone ? 1 : 0); // いま見ている小問
  const inStep = i < steps.length;
  const s = steps[i];
  const hideTags = ss.mode === 'おまかせ' || ss.mode === 'さっと';
  const where = inStep ? `小問 ${i + 1}/${steps.length}` : '元の問題';
  let body;
  if (inStep && !cur.stepDone) {
    body = `<section class="card step cur">
        <p class="steph"><span class="no">${CIRCLED[i]}</span><b>${esc(s.title)}</b><span class="kind">${esc(s.kind)}</span></p>
        <div class="stem">${rich(s.stem, { order: cur.stepOrder })}</div>
        <div class="choices">
          ${cur.stepOrder.map((c, k) => `<button class="choice" data-schoice="${esc(c.choiceId)}"><span class="mark">${'ABCD'[k]}</span><span class="ct">${rich(c.text)}</span></button>`).join('')}
        </div>
        <button class="btn idk" data-sidk>わからない</button>
      </section>`;
  } else if (inStep) {
    const a = stepAnswers[i];
    body = `<section class="card step cur">
        <p class="steph"><span class="no">${CIRCLED[i]}</span><b>${esc(s.title)}</b><span class="kind">${esc(s.kind)}</span></p>
        <div class="stem">${rich(s.stem, { order: cur.stepOrder })}</div>
        <div class="choices done">
          ${cur.stepOrder
            .map((c, k) => {
              const cls = c.choiceId === s.correctChoiceId ? 'correct' : c.choiceId === a.selectedChoiceId ? 'wrong' : '';
              return `<div class="choice ${cls}"><span class="mark">${'ABCD'[k]}</span><span class="ct">${rich(c.text)}</span></div>`;
            })
            .join('')}
        </div>
        <p class="stepres ${RESULT_CLS[a.result]}">${{ 正解: '○ 正解', 不正解: '× 不正解（正解は緑）', わからない: 'わからない（正解は緑）' }[a.result]}</p>
        <p class="stepexp">${rich(s.explanation, { order: cur.stepOrder })}</p>
        <div class="actions"><button class="btn small" data-sreport>疑問がある</button><button class="btn primary big" data-snext>${i + 1 < steps.length ? '次の小問へ' : '元の問題へ'}</button></div>
      </section>`;
  } else {
    body = `<section class="card step cur main">
        <p class="steph"><b>元の問題</b><span class="kind">4択</span></p>
        <p class="small">上の問題文${q.figure ? 'と図' : ''}の答えを選ぼう</p>
        <div class="choices">
          ${cur.order.map((c, k) => `<button class="choice" data-choice="${esc(c.choiceId)}"><span class="mark">${'ABCD'[k]}</span><span class="ct">${rich(c.text)}</span></button>`).join('')}
        </div>
        <button class="btn idk" data-idk>わからない</button>
      </section>`;
  }
  showStep(
    `<header class="quizbar"><span>${ss.asked.length} / ${ss.size}</span><span class="lv lv-${q.level}">${q.level}</span><span class="clock">${elapsed()}</span><button class="btn small" data-end>終了</button></header>
    <p class="assistbar"><span class="as ${cur.assist}">${L.ASSIST_LABEL[cur.assist]}</span><span>${where}</span></p>
    <details class="orig"${cur.stemOpen ? ' open' : ''}><summary>元の問題${q.figure ? 'と図' : ''}</summary>${metaHtml(q, hideTags)}${figureHtml(q)}<div class="stem">${rich(q.stem, { order: cur.order })}</div></details>
    ${stackHtml(cur, i)}
    ${body}
    ${peekHtml(cur)}`,
    () => {
      bindFigureZoom();
      bindPeek(cur);
      syncLamp(cur);
      app.querySelector('details.orig').addEventListener('toggle', (e) => (cur.stemOpen = e.currentTarget.open));
      on('[data-schoice]', 'click', (e) => {
        primeAudio();
        stepAnswer(e.currentTarget.dataset.schoice);
      });
      on('[data-sidk]', 'click', () => stepAnswer(null));
      on('[data-snext]', 'click', () => {
        cur.stepDone = false;
        const next = cur.steps[cur.stepAnswers.length];
        if (next) cur.stepOrder = L.shuffle(next.choices);
        assistScreen('.step.cur');
      });
      on('[data-sreport]', 'click', () => reportDialog(q, s));
      on('[data-choice]', 'click', (e) => {
        primeAudio();
        answer(e.currentTarget.dataset.choice);
      });
      on('[data-idk]', 'click', () => answer(null));
      on('[data-end]', 'click', () => {
        ss.asked.pop(); // 答えていない問題は出題しなかった扱い（途中の小問も残さない）
        endSession();
      });
    },
    to,
  );
}

// 小問に答えた：その場で正誤と解説を出し、間違えても正解を見せてそのまま続ける（記録は元の問題に答えたときに1件）
function stepAnswer(choiceId) {
  const cur = S.session.current;
  const s = cur.steps[cur.stepAnswers.length];
  const result = choiceId == null ? 'わからない' : choiceId === s.correctChoiceId ? '正解' : '不正解';
  cur.stepAnswers.push({ stepId: s.stepId, result, selectedChoiceId: choiceId });
  cur.stepDone = true;
  if (result === '正解') playCorrect();
  assistScreen('.step.cur');
}

const ASSIST_NAME = { 2: '誘導あり', 1: '誘導少なめ', 0: '誘導なし' };
// 解説画面の1行：今回の誘導と、次の段階
function assistLineHtml(cur, result) {
  const { q } = cur;
  if (!q.steps || cur.nextLevel == null) return '';
  const now = cur.assist ? cur.level : 0;
  if (!cur.assist && result === '正解') return '<p class="assistline ok">誘導なしで正解！</p>';
  const okN = (cur.stepAnswers || []).filter((a) => a.result === '正解').length;
  const was = cur.assist ? `今回：${ASSIST_NAME[now]}（小問 ${cur.steps.length}つ中 ${okN}つ正解）` : '今回：誘導なし';
  const next = cur.nextLevel === now ? `次も${ASSIST_NAME[now]}で出ます` : `次は${ASSIST_NAME[cur.nextLevel]}で出ます`;
  return `<p class="assistline${cur.nextLevel < now ? ' up' : ''}">${esc(was)}<br><b>${esc(next)}</b></p>`;
}

function metaHtml(q, hideTags) {
  if (hideTags) return '';
  return `<p class="meta">${esc(subjectOf(q.subjectId)?.name)} ／ ${esc(unitName(q.unitId))}</p>`;
}

function elapsed() {
  const s = Math.floor((Date.now() - S.session.startMs) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function questionScreen() {
  const ss = S.session;
  if (ss.current.assist) return assistScreen();
  const { q, order } = ss.current;
  const hideTags = ss.mode === 'おまかせ' || ss.mode === 'さっと'; // 単元から始めたときは出す
  show(
    `<header class="quizbar"><span>${ss.asked.length} / ${ss.size}</span><span class="lv lv-${q.level}">${q.level}</span><span class="clock">${elapsed()}</span><button class="btn small" data-end>終了</button></header>
    ${metaHtml(q, hideTags)}
    ${figureHtml(q)}
    <div class="stem">${rich(q.stem, { order })}</div>
    <div class="choices">
      ${order.map((c, i) => `<button class="choice" data-choice="${esc(c.choiceId)}"><span class="mark">${'ABCD'[i]}</span><span>${rich(c.text)}</span></button>`).join('')}
    </div>
    <button class="btn idk" data-idk>わからない</button>
    ${peekHtml(ss.current)}`,
    () => {
      bindFigureZoom();
      bindPeek(ss.current);
      syncLamp(ss.current);
      on('[data-choice]', 'click', (e) => {
        primeAudio();
        answer(e.currentTarget.dataset.choice);
      });
      on('[data-idk]', 'click', () => answer(null));
      on('[data-end]', 'click', () => {
        ss.asked.pop(); // 答えていない問題は出題しなかった扱い
        endSession();
      });
    },
  );
}

// 1.17.0 誘導電動機の拡大図（解説画面からの入口）
const MOTOR_EXPLAIN_UNITS = [
  'denken3-kikai-U02',
  'denken2-kikai-U02',
  'machinery-2-U04',
  'machinery-2-U06',
  'machinery-2-U07',
  'machinery-2-U08',
];
function isMotorQuestion(q) {
  const units = [q?.unitId, ...(q?.subUnitIds || [])];
  return units.some((u) => MOTOR_EXPLAIN_UNITS.includes(u));
}
// 1.49.1 解説の動く図：対象の問題だけ置き場所を出し、画面を出したあとに図の部品を読み込む
const figPlaceHtml = (q) => (FIG_QUESTIONS[q?.questionId] ? `<div data-fig="${esc(q.questionId)}"></div>` : '');
async function mountFig() {
  const el = app.querySelector('[data-fig]');
  if (!el) return;
  const F = await import('./figlive.js');
  if (el.isConnected) F.mount(el, el.dataset.fig);
}
function motorExplainBtnHtml(q) {
  return isMotorQuestion(q)
    ? '<button class="btn sumbtn wide" data-openmotor>電動機を動かして見る<small>誘導電動機の拡大図・試験台</small></button>'
    : '';
}
function motorUnitButtonsHtml(units) {
  const has = new Set(L.activeQuestions(S.data).map((x) => x.unitId));
  const list = [...new Set(units)].filter((u) => has.has(u));
  if (!list.length) return '';
  return `<p class="gunits">${list.map((u) => `<button class="btn small" data-unitgo="${esc(u)}">${esc(subjectOf(unitSubjectId(u))?.name || '')}「${esc(shortName(unitName(u)))}」を解く</button>`).join('')}</p>`;
}
function bindMotorExplain() {
  on('[data-openmotor]', 'click', async () => {
    const M = await import('./gridmach.js');
    const tid = M.pickFactoryTown(S.grid);
    M.openMotorSheet({
      grid: S.grid,
      townId: tid,
      startMode: 'now',
      unitButtonsHtml: motorUnitButtonsHtml(M.SHEET_UNITS),
      onGoUnit: (u) => startUnit(unitSubjectId(u), u),
    });
  });
}

// 1.9.0：出題中に「まとめを見る」。開いた問題は、答えたあと「わからない」と同じ扱いで記録する（cur.peeked）
function peekHtml(cur) {
  if (!L.summaryOfQuestion(S.data, cur.q)) return '';
  return cur.peeked
    ? '<div class="peekbox"><button class="btn sumbtn" data-peek>まとめをもう一度見る</button><p class="note">まとめを見たので、この問題は答えたあと「わからない」と同じ記録になります</p></div>'
    : '<div class="peekbox"><button class="btn sumbtn" data-peek>まとめを見る</button><p class="note">見てから答えると「わからない」と同じ記録になります（減るものはありません）</p></div>';
}
function bindPeek(cur) {
  on('[data-peek]', 'click', () => {
    const s = L.summaryOfQuestion(S.data, cur.q);
    cur.peeked = true;
    summaryScreen(s.unitId, { via: 'peek', q: cur.q });
  });
}

async function answer(choiceId) {
  const ss = S.session;
  const { q } = ss.current;
  const picked = choiceId == null ? 'わからない' : choiceId === q.correctChoiceId ? '正解' : '不正解';
  // 1.9.0：出題中にまとめを開いた問題は「わからない」と同じ扱い（選んだ選択肢と正誤は peekResult に残し、解説画面に出す）
  const peeked = !!ss.current.peeked;
  const result = peeked ? 'わからない' : picked;
  const now = new Date();
  const log = {
    logId: uid(),
    questionId: q.questionId,
    sessionId: ss.sessionId,
    questionRevision: q.revision,
    answeredAt: now.toISOString(),
    result,
    selectedChoiceId: choiceId,
  };
  // 段階問題（1.7.0）：誘導つきなら、誘導の種類と小問の結果。result は元の問題の4択の結果
  const cur = ss.current;
  if (cur.assist) {
    log.assist = cur.assist;
    log.steps = cur.stepAnswers.map((a) => ({ ...a }));
  }
  if (peeked) {
    log.peek = true;
    log.peekResult = picked;
  }
  // 復習の間隔は誘導つきでも元の問題の正誤で進める（思い出す練習にはなっているため）
  const state = L.nextReviewState(S.states[q.questionId], q.questionId, result, now, S.settings.intervals);
  if (result === '正解') playCorrect(); // 演出ありのときだけ鳴る。不正解・わからないでは鳴らさない
  // 解説画面に出す単元のタイル：この回答の前と後の定着の状況
  const inU = L.activeQuestions(S.data).filter((x) => x.unitId === q.unitId);
  const tileBefore = L.groupProgress(inU, L.questionProgress(S.logs));
  const logsBefore = S.logs.slice();
  S.logs.push(log);
  S.states[q.questionId] = state;
  ss.current.newRoads = result === '正解' ? R.newRoads(S.data, logsBefore, S.logs) : [];
  ss.results.push({ q, result, assist: cur.assist || null, peek: peeked });
  ss.current.choiceId = choiceId;
  ss.current.result = result;
  ss.current.picked = picked;
  if (q.steps) ss.current.nextLevel = L.assistLevel(q, S.logs);
  ss.current.tile = inU.length ? { before: tileBefore, after: L.groupProgress(inU, L.questionProgress(S.logs)) } : null;
  answerScreen();
  await db.saveAnswer(log, state);
}

function answerScreen() {
  const ss = S.session;
  const cur = ss.current;
  const { q, order, choiceId, result, tile } = cur;
  const cls = { 正解: 'ok', 不正解: 'ng', わからない: 'idk' }[result];
  const label = cur.peeked ? 'まとめを見て答えた' : { 正解: '正解！', 不正解: '不正解', わからない: 'わからない' }[result];
  const peekLine = cur.peeked
    ? `<p class="assistline">選んだ答え：<b class="${RESULT_CLS[cur.picked]}">${{ 正解: '○ 正解', 不正解: '× 不正解', わからない: '選ばなかった' }[cur.picked]}</b><br>記録は「わからない」と同じ（次は早めにまた出ます）</p>`
    : '';
  const sum = result !== '正解' ? L.summaryOfQuestion(S.data, q) : null;
  const last = ss.asked.length >= ss.size;
  const ex = L.examItemInfo(S.data, q);
  let gain = '';
  if (ex && result === '正解' && !cur.assist) {
    // 誘導つきの正解は「合格まであと何点」に数えない（1.7.0）
    const r = L.examScores(S.data, S.logs).find((x) => x.key === ex.key);
    if (r) gain = `<p class="egain">${esc(r.subject)}（${r.year}年）の ${ex.points}点を確保 ・ ${examLeft(r)}</p>`;
  }
  show(
    `<header class="quizbar"><span>${ss.asked.length} / ${ss.size}</span><span class="lv lv-${q.level}">${q.level}</span><span class="clock">${elapsed()}</span><button class="btn small" data-end>終了</button></header>
    <div class="verdict ${cls}">${label}</div>
    ${peekLine}
    ${assistLineHtml(cur, result)}
    ${gain}
    <div class="choices done">
      ${order
        .map((c, i) => {
          const k = c.choiceId === q.correctChoiceId ? `correct${result === '正解' ? ' flash' : ''}` : c.choiceId === choiceId ? 'wrong' : '';
          return `<div class="choice ${k}"><span class="mark">${'ABCD'[i]}</span><span>${rich(c.text)}</span></div>`;
        })
        .join('')}
    </div>
    ${cur.assist ? `<section class="card"><h2>今回の小問</h2>${stackHtml(cur)}</section>` : ''}
    <section class="card expl"><h2>解説</h2><p>${rich(q.explanation, { order })}</p></section>
    ${figPlaceHtml(q)}
    ${sum ? `<button class="btn sumbtn wide" data-sum>まとめを見る<small>${esc(shortName(unitName(sum.unitId)))}</small></button>` : ''}
    ${motorExplainBtnHtml(q)}
    ${q.trivia ? `<section class="card trivia"><h2>豆知識</h2><p>${rich(q.trivia, { order })}</p></section>` : ''}
    <details class="stem-again"><summary>問題文${q.figure ? 'と図' : ''}を見る</summary>${figureHtml(q)}<div class="stem">${rich(q.stem, { order })}</div></details>
    ${(cur.newRoads || []).map((r) => `<p class="roadline">${roadFoundText(r)}</p>`).join('')}
    ${tile ? `<div class="unitnow">${unitTile(q.unitId, tile.before, { sub: subjectOf(q.subjectId)?.name, label: unitNowLabel(tile.before), cls: 'mini' })}</div>` : ''}
    <section class="info">
      <p><b>${esc(q.title)}</b></p>
      <p>${esc(subjectOf(q.subjectId)?.name)} ／ ${esc(unitName(q.unitId))}${(q.subUnitIds || []).map((u) => '・' + esc(unitName(u))).join('')}</p>
      <p>${esc(q.kind)}${(q.tags || []).length ? ' ／ 関連：' + q.tags.map(esc).join('・') : ''}${q.examRelevant ? ' ／ <span class="tag ok">試験で出題</span>' : ''}</p>
      ${ex ? `<p><span class="tag exam">${esc(ex.examName)} ${ex.year}年 ${esc(ex.subject)} ${esc(ex.problem || '')} ${esc(ex.blank || '')} ・ ${ex.points}点</span></p>` : ''}
      <p class="src">出典（${esc(q.sourceKind)}）：${esc(q.source)}</p>
      <p class="src">${esc(q.questionId)} 第${q.revision}版</p>
    </section>
    <div class="actions sticky">
      <button class="btn" data-report>疑問がある</button>
      <button class="btn primary big" data-next>${last ? '結果へ' : '次へ'}</button>
    </div>`,
    () => {
      bindFigureZoom();
      // 色の段階が変わったら、前の色から後の色へ（結果画面の「マップの変化」と同じ）
      const el = app.querySelector('.unitnow .tile');
      if (el && tile) {
        setTimeout(() => {
          const changed = L.shadeLevel(tile.before) !== L.shadeLevel(tile.after);
          el.className = `tile mini u${L.shadeLevel(tile.after)}${changed ? ' glow' : ''}`;
          el.querySelector('.lb').textContent = unitNowLabel(tile.after);
        }, 400);
      }
      on('[data-next]', 'click', nextQuestion);
      on('[data-end]', 'click', () => endSession());
      on('[data-report]', 'click', () => reportDialog(q));
      on('[data-sum]', 'click', () => summaryScreen(sum.unitId, { via: 'link', q }));
      bindMotorExplain();
      mountFig();
    },
  );
}

function unitNowLabel(g) {
  return `定着 ${g.mastered} ／ 全 ${g.total}問`;
}

// ---- 単元のまとめ（1.9.0：要件定義書 4.12、設計図 1.13） ----
// via：'auto'（初めての単元の問題の前に自動で）・'peek'（出題中）・'link'（解説画面から）・'map'（科目マップの単元タイルから）

// 1行の書式：問題文と同じ（**太字**・$数式$）に、［［…］］の空欄（タップで中身を出す）
function summaryLineHtml(text) {
  return rich(text).replace(L.SUMMARY_BLANK, (_, inner) => `<button class="blank" data-blank aria-label="空欄（タップで答え）"><span class="bt">${inner}</span></button>`);
}

// 1.9.1：まとめの1項目（文の行・表・図）。hl：色を付ける問題（解説から開いたとき）
function summaryItemHtml(l, hl) {
  const on = (ids) => (ids || []).some((id) => hl.has(id));
  if (l.table) {
    const t = l.table;
    return `<li class="blk"><div class="sumtable">${t.caption ? `<p class="cap">${summaryLineHtml(t.caption)}</p>` : ''}<table>
      <thead><tr>${t.head.map((c) => `<th>${summaryLineHtml(c)}</th>`).join('')}</tr></thead>
      <tbody>${t.rows.map((r) => `<tr class="${on(r.questionIds) ? 'hl' : ''}">${r.cells.map((c) => `<td>${summaryLineHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div></li>`;
  }
  if (l.fig) return `<li class="blk${on(l.questionIds) ? ' hl' : ''}"><div class="sumfig">${l.fig}</div>${l.caption ? `<p class="cap">${summaryLineHtml(l.caption)}</p>` : ''}</li>`;
  return `<li class="${on(l.questionIds) ? 'hl' : ''}">${summaryLineHtml(l.text)}</li>`;
}

// 図の中の文字のうち［［…］］のものを空欄にする（後ろに四角を敷き、押すと文字が出る）。描いたあとで大きさを測る
function bindSvgBlanks() {
  const NS = 'http://www.w3.org/2000/svg';
  app.querySelectorAll('.sumfig svg text').forEach((t) => {
    const m = t.textContent.match(/^\s*［［(.+)］］\s*$/);
    if (!m) return;
    t.textContent = m[1];
    const b = t.getBBox();
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'svgblank');
    const r = document.createElementNS(NS, 'rect');
    for (const [k, v] of Object.entries({ x: b.x - 3, y: b.y - 2, width: b.width + 6, height: b.height + 4, rx: 3 })) r.setAttribute(k, v);
    t.parentNode.insertBefore(g, t);
    g.append(r, t);
    g.addEventListener('click', () => g.classList.toggle('open'));
  });
}

async function markSummaryRead(s, via) {
  const old = S.sumRead[s.unitId];
  S.sumRead[s.unitId] = { at: old?.at || new Date().toISOString(), revision: s.revision, via: old?.via || via, count: (old?.count || 0) + 1 };
  await db.putKV('summaryRead', S.sumRead);
}

// via 'mock'（1.80.0）：模試の結果から。onBack で戻る
function summaryScreen(unitId, { via, q = null, onBack = null } = {}) {
  const s = L.summaryFor(S.data, unitId);
  if (!s) return toast('この単元のまとめはまだありません');
  const ss = S.session;
  const inSet = via === 'auto' || via === 'peek' || via === 'link';
  const hl = via === 'link' && q ? new Set([q.questionId]) : new Set();
  const blanks = L.summaryBlankCount(s);
  const back = { auto: null, peek: '‹ 問題に戻る', link: '‹ 解説に戻る', map: '‹ マップ', mock: '‹ 結果' }[via];
  const top = inSet
    ? `<header class="quizbar"><span>${ss.asked.length} / ${ss.size}</span><span class="sumtag">まとめ</span>${back ? `<button class="btn small" data-sback>${back.slice(2)}</button>` : ''}<button class="btn small endbtn" data-end>終了</button></header>`
    : `<header class="top"><button class="back" data-sback>${back}</button><h1>まとめ</h1></header>`;
  const lead = {
    auto: '<p class="sumlead">初めての単元です。まず要点を読んでから解こう</p>',
    peek: '<p class="sumlead">この問題は、答えたあと「わからない」と同じ記録になります</p>',
    link: q && s.lines.some((l) => (l.questionIds || []).includes(q.questionId)) ? '<p class="sumlead">今の問題に関係するところに色を付けています</p>' : '',
    map: '',
    mock: '',
  }[via];
  const bottom = {
    auto: '<button class="btn primary big" data-sgo>読めた → 解く</button>',
    peek: '<button class="btn primary big" data-sback>問題に戻る</button>',
    link: '<button class="btn primary big" data-sback>解説に戻る</button>',
    map: `<button class="btn" data-sback>マップに戻る</button><button class="btn primary big" data-sunit>この単元を${S.settings.quickSize}問</button>`,
    mock: `<button class="btn" data-sback>結果に戻る</button><button class="btn primary big" data-sunit>この単元を${S.settings.quickSize}問</button>`,
  }[via];
  show(
    `${top}
    ${lead}
    <section class="card summary">
      <p class="sumhead"><span class="small">${esc(subjectOf(s.subjectId)?.name)}</span><b>${esc(shortName(unitName(unitId)))}</b></p>
      ${s.figure ? figureHtml(s) : ''}
      <ul class="sumlines">${s.lines.map((l) => summaryItemHtml(l, hl)).join('')}</ul>
      ${blanks ? `<p class="sumblank"><span class="small">空欄 ${blanks}つ ・ タップで答え</span><button class="btn small" data-sopen>全部ひらく</button></p>` : ''}
      <p class="src">出典：${esc(s.source)} ・ 第${s.revision}版</p>
    </section>
    <div class="actions">${bottom}</div>`,
    () => {
      bindFigureZoom();
      bindSvgBlanks();
      on('[data-blank]', 'click', (e) => e.currentTarget.classList.toggle('open'));
      on('[data-sopen]', 'click', (e) => {
        const all = app.querySelectorAll('.blank, .svgblank');
        const open = [...all].some((b) => !b.classList.contains('open'));
        all.forEach((b) => b.classList.toggle('open', open));
        e.currentTarget.textContent = open ? '全部とじる' : '全部ひらく';
      });
      on('[data-sback]', 'click', () => {
        if (onBack) onBack();
        else if (via === 'link') answerScreen();
        else if (via === 'peek') questionScreen();
        else subjectMapScreen(s.subjectId);
      });
      on('[data-sgo]', 'click', questionScreen);
      on('[data-sunit]', 'click', () => startUnit(s.subjectId, unitId));
      on('[data-end]', 'click', () => {
        // 答えていない問題は出題しなかった扱い（出題前・出題中）。解説から開いたときは答えたあと
        if (via !== 'link') ss.asked.pop();
        endSession();
      });
    },
  );
  markSummaryRead(s, via);
}

// step：小問を見ているときの小問（1.7.0。報告に stepId を付ける）
function reportDialog(q, step = null) {
  const dlg = document.createElement('div');
  dlg.className = 'modal';
  dlg.innerHTML = `<div class="sheet">
      <h2>${step ? 'この小問' : 'この問題'}に疑問がある</h2>
      <p class="note">${esc(q.questionId)}（第${q.revision}版）${esc(q.title)}${step ? ` ・ 小問 ${esc(step.stepId)}「${esc(step.title)}」` : ''}</p>
      <textarea rows="5" placeholder="どこが気になったか（任意）"></textarea>
      <div class="actions"><button class="btn" data-cancel>取り消し</button><button class="btn primary" data-save>保存</button></div>
    </div>`;
  document.body.append(dlg);
  dlg.querySelector('textarea').focus();
  dlg.querySelector('[data-cancel]').onclick = () => dlg.remove();
  dlg.querySelector('[data-save]').onclick = async () => {
    const rep = {
      reportId: uid(),
      questionId: q.questionId,
      questionRevision: q.revision,
      createdAt: new Date().toISOString(),
      memo: dlg.querySelector('textarea').value.trim(),
      resolved: false,
    };
    if (step) rep.stepId = step.stepId;
    S.reports.push(rep);
    await db.put('issueReports', rep);
    dlg.remove();
    toast('疑問を記録しました');
  };
}

// 模試の採点（1.80.0）：答えた問題（わからないを含む）を、誘導なしの回答として記録し、結果画面へ。答えなかった問題は記録しない
async function finishMock(mock, graded) {
  const now = new Date();
  const rec = { sessionId: mock.id, mode: '模試', scope: { examId: mock.examId, year: mock.year, subject: mock.subject }, startedAt: mock.startedAt, endedAt: now.toISOString(), mock: graded };
  const results = [];
  const logs = [];
  const states = [];
  for (const x of graded.items) {
    const q = S.data.questions.find((y) => y.questionId === x.questionId);
    if (!q || x.result === '無回答') continue;
    logs.push({ logId: uid(), questionId: q.questionId, sessionId: rec.sessionId, questionRevision: q.revision, answeredAt: now.toISOString(), result: x.result, selectedChoiceId: x.choiceId });
    states.push(L.nextReviewState(S.states[q.questionId], q.questionId, x.result, now, S.settings.intervals));
    results.push({ q, result: x.result, assist: null, peek: false });
  }
  await db.saveMock(rec, logs, states); // 回答・復習状態・結果を書いて、途中の模試を消す（まとめて1回）
  S.mock = null;
  S.logs.push(...logs);
  states.forEach((st) => (S.states[st.questionId] = st));
  S.sessions.push(rec);
  S.session = { ...rec, rec, size: graded.items.length, startMs: now.getTime(), asked: [], results, timeNotified: true };
  await endSession();
}

async function endSession(message = '') {
  const ss = S.session;
  stopTimer();
  ss.ended = true;
  ss.rec.endedAt = new Date().toISOString();
  await db.put('sessions', ss.rec);
  const n = (r) => ss.results.filter((x) => x.result === r).length;

  const quotaBefore = S.quota ? { ...S.quota, chests: (S.quota.chests || []).map((c) => ({ ...c })) } : null;
  const colBefore = { titles: { ...S.collection.titles }, awakened: { ...S.collection.awakened } };
  // 通貨・レベル・称号・覚醒・毎日の宝箱（1.4.0・1.22.0）
  const addedChests = await syncQuotaNow();
  const got = await syncCollection();
  // マップの変化と「今回のよかったこと」（設計図 1.8）
  const afterOpts = achOpts();
  const beforeOpts = { ...afterOpts, quota: quotaBefore, collection: colBefore };
  const sum = L.sessionSummary(S.logs.filter((l) => l.sessionId !== ss.sessionId), S.logs, S.data, S.settings, afterOpts, beforeOpts);
  const unitLabel = (u) => `${subjectOf(unitSubjectId(u))?.name}「${shortName(unitName(u))}」`;
  const goods = [];
  if (sum.recovered) goods.push(['k1', '✓', `前に間違えた${sum.recovered}問に正解した`]);
  sum.mastered.slice(0, 3).forEach((q) => goods.push(['k2', '定', `「${q.title}」が定着した（7日以上あけて正解）`]));
  if (sum.mastered.length > 3) goods.push(['k2', '定', `ほかに${sum.mastered.length - 3}問が定着した`]);
  sum.unlocks.forEach((u) => goods.push(['k3', u.level[0], `${unitLabel(u.unitId)}で${u.level}レベルが出るようになった`]));
  sum.newRoads.slice(0, 3).forEach((r) => goods.push(['k3', '道', roadFoundText(r, false)]));
  if (sum.newRoads.length > 3) goods.push(['k3', '道', `ほかに ${sum.newRoads.length - 3} 本`]);
  sum.examGains.forEach((r) =>
    goods.push(['k4', '点', `${r.examName} ${r.subject}（${r.year}年）で +${r.gain}点 → ${r.got >= r.pass ? (r.goal ? '目標に到達！' : '合格点に到達！') : `${r.goal ? '目標' : '合格'}まであと${r.pass - r.got}点`}`]),
  );
  // 継続日数の節目（3・7・14・30・100・365日）は1行にまとめる（実績と重ねて出さない）
  if (sum.streakMilestone) goods.push(['k6', '続', `${sum.streakMilestone}日続けて解いた！`, 'milestone']);
  sum.newAchievements
    .filter((a) => !(sum.streakMilestone && a.id.startsWith('streak-')))
    .forEach((a) => goods.push(['k5', '★', `実績「${a.name}」を達成`]));
  const pendingGrid = (S.pendingGridAch || []).filter((id) => !sum.newAchievements.some((a) => a.id === id));
  if (S.pendingGridAch?.length) {
    S.pendingGridAch = [];
    await db.putKV('pendingGridAch', []);
  }
  for (const id of pendingGrid) {
    const a = L.ACHIEVEMENTS.find((x) => x.id === id);
    if (a) goods.push(['k5', '★', `実績「${a.name}」を達成（動く系統）`]);
  }
  ss.newChests = addedChests.map((c) => L.chestKey(c));
  ss.openedChests = [];
  const changes = sum.changes.slice(0, 4);
  const short = isShort(ss.mode);
  const k = L.streakInfo(S.logs, today());
  const modeLabel = ss.mode === 'さっと' ? `さっと${ss.size}問` : ss.mode === '単元' ? `「${shortName(unitName(ss.scope.unitId))}」を${ss.size}問` : ss.mode;

  const renderResult = (animate = true) => {
    const chestCoins = ss.openedChests.reduce((a, x) => a + x.coins, 0);
    const c = sum.coins;
    const rows = [...goods];
    const totalShown = c.total + chestCoins;
    if (totalShown) {
      const parts = [['correct', '正解'], ['mastered', '定着'], ['exam', '外部試験'], ['achievement', '実績'], ['road', '道']]
        .filter(([key]) => c[key])
        .map(([key, nm]) => `${nm} ${num(c[key])}`);
      if (chestCoins) parts.push(`宝箱 +${num(chestCoins)}`);
      rows.push(['k7', '貨', `コイン +${num(totalShown)}（${parts.join('・')}）`]);
    }
    if (sum.level.after > sum.level.before) {
      rows.push(['k8', 'Lv', `レベルアップ！ Lv${sum.level.before} → Lv${sum.level.after}（ガチャ券 +${sum.level.after - sum.level.before}枚）`, 'milestone levelup']);
    }
    got.titles.forEach((t) => rows.push(['k9', '称', `称号「${t.name}」を手に入れた`]));
    got.awakened.forEach((card) => rows.push(['k9', '覚', `カード「${card.name}」が覚醒した`, 'milestone']));
    // このセットで届いた宝箱（まだ開けていないもの）は、その場で開けられるように出す
    for (const key of ss.newChests) {
      const ch = S.quota?.chests?.find((x) => L.chestKey(x) === key && !x.openedAt);
      if (!ch) continue;
      const msg = ch.kind === 'week' ? '今週の宝箱が届いた！' : ch.big ? '大きな宝箱が届いた！' : '今日の宝箱が届いた';
      rows.push(['k7', '箱', msg, `chestrow${animate ? '' : ' go'}`, key]);
    }

    if (animate && ss.results.length) playFinish(goods.length > 0);
    show(
      `<header class="top"><h1>${ss.mock ? '模試の結果' : 'セッション結果'}</h1></header>
      ${message ? `<p class="note center">${esc(message)}</p>` : ''}
      ${ss.mock ? MK.scoreHtml(ss.rec) : `<section class="card stat">
        <div><span class="big ok">${n('正解')}</span><span>正解</span></div>
        <div><span class="big ng">${n('不正解')}</span><span>不正解</span></div>
        <div><span class="big idk">${n('わからない')}</span><span>わからない</span></div>
      </section>
      <p class="note center">${esc(modeLabel)} ／ ${elapsed()}</p>`}
      ${k.current ? `<p class="streakline${sum.streakMilestone ? ' hit' : ''}">継続 <b>${k.current}</b>日目${k.best > k.current ? ` ・ 最長 ${k.best}日` : ''}</p>` : ''}
      ${
        changes.length
          ? `<section class="card"><h2>マップの変化</h2><div class="tiles">${changes
              .map((ch) => unitTile(ch.unitId, animate ? ch.before : ch.after, { sub: subjectOf(unitSubjectId(ch.unitId))?.name }))
              .join('')}</div></section>`
          : ''
      }
      ${
        rows.length
          ? `<section class="card"><h2>今回のよかったこと</h2><ul class="good">${rows
              .map(
                ([mkCls, mk, text, cls = '', ckey = '']) =>
                  `<li class="${cls}${animate ? '' : ' go'}"><span class="mk ${mkCls}">${esc(mk)}</span><span class="gtxt">${esc(text)}</span>${ckey ? `<button class="btn primary small" data-reschest="${esc(ckey)}">開ける</button>` : ''}</li>`,
              )
              .join('')}</ul></section>`
          : ''
      }
      ${ss.mock ? MK.itemsHtml(ss.rec) : `<ul class="resultlist">
        ${ss.results.map((x) => `<li><span class="dot ${{ 正解: 'ok', 不正解: 'ng', わからない: 'idk' }[x.result]}"></span><span class="lv lv-${x.q.level}">${x.q.level}</span>${esc(x.q.title)}${x.assist ? `<span class="tag">${L.ASSIST_LABEL[x.assist]}</span>` : ''}${x.peek ? '<span class="tag">まとめを見た</span>' : ''}</li>`).join('')}
      </ul>`}
      <div class="actions">
        <button class="btn" data-home>${short ? '終わる' : 'ホームへ'}</button>
        <button class="btn primary big" data-again>${ss.mock ? '試験の記録へ' : short ? `もう${ss.size}問` : 'もう1セット'}</button>
      </div>`,
      () => {
        if (animate) {
          const tiles = app.querySelectorAll('.tiles .tile');
          setTimeout(() => {
            changes.forEach((ch, i) => {
              tiles[i].className = `tile u${L.shadeLevel(ch.after)} glow`;
              tiles[i].querySelector('.lb').textContent = tileLabel(ch.after);
            });
          }, 500);
          app.querySelectorAll('.good li').forEach((li, i) => setTimeout(() => li.classList.add('go'), 700 + i * 300));
        }
        if (ss.mock) MK.bindResult(ss.rec);
        on('[data-reschest]', 'click', (e) => {
          primeAudio();
          openChest(e.currentTarget.dataset.reschest, (ch) => {
            ss.openedChests.push(ch);
            renderResult(false);
          });
        });
        on('[data-home]', 'click', () => {
          S.session = null;
          banner.hidden = true;
          if (ss.mode === '単元') subjectMapScreen(ss.scope.subjectId); // マップから始めたら、マップに戻る
          else home();
        });
        on('[data-again]', 'click', () => {
          if (ss.mock) {
            S.session = null;
            return recordScreen('exam');
          }
          if (ss.mode === '復習優先' && L.countDue(ctx()) === 0) return toast('期限の来た問題はありません');
          if (ss.mode === 'さっと' && !L.pickNext('さっと', ctx())) return toast('いま出せる問題がありません');
          if (ss.mode === '単元' && !L.pickNext('単元', ctx({ scope: ss.scope }))) return toast('この単元で出せる問題がありません');
          startSession(ss.mode, ss.scope);
        });
      },
    );
  };
  renderResult(true);
}

// 読み流しの「解き方の見本」：段階問題のある問題は、誘導ありの小問を正解つきで全部見せる（1.7.0）
function modelHtml(q) {
  const steps = q.steps?.guided || [];
  if (!steps.length) return '';
  return `<section class="card model"><h2>解き方の見本（誘導あり）</h2>${steps
    .map((s, i) => {
      const right = s.choices.find((c) => c.choiceId === s.correctChoiceId);
      return `<div class="mstep"><p class="steph"><span class="no">${CIRCLED[i]}</span><b>${esc(s.title)}</b><span class="kind">${esc(s.kind)}</span></p>
        <div class="stem">${rich(s.stem, { choices: s.choices })}</div>
        <p class="mans">→ ${rich(right.text)}</p>
        <p class="small">${rich(s.explanation, { choices: s.choices })}</p></div>`;
    })
    .join('')}</section>`;
}

// 解説・動く図・豆知識・出典（模試の見直し）
function explainHtml(q, order) {
  return `<section class="card expl"><h2>解説</h2><p>${rich(q.explanation, { order })}</p></section>
    ${figPlaceHtml(q)}
    ${modelHtml(q)}
    ${q.trivia ? `<section class="card trivia"><h2>豆知識</h2><p>${rich(q.trivia, { order })}</p></section>` : ''}
    <section class="info"><p><b>${esc(q.title)}</b></p><p>${esc(subjectOf(q.subjectId)?.name)} ／ ${esc(unitName(q.unitId))}</p>
      <p class="src">出典（${esc(q.sourceKind)}）：${esc(q.source)}</p><p class="src">${esc(q.questionId)} 第${q.revision}版</p></section>`;
}

// ---- 読み流し：答えずに問題と解説を読むだけ。何も記録しない（ANSWER_LOG・復習状態・定着・実績に影響しない） ----

function startReading() {
  stopTimer();
  banner.hidden = true;
  S.session = null;
  S.reading = { asked: [] };
  nextReading();
}

function nextReading() {
  const r = S.reading;
  // おまかせと同じ選び方（出題対象・段階解放・重み）。同じ問題は出さない
  const q = L.pickNext('おまかせ', ctx({ asked: new Set(r.asked) }));
  if (!q) {
    toast(r.asked.length ? '読み流せる問題がなくなりました' : 'いま出せる問題がありません');
    return home();
  }
  r.asked.push(q.questionId);
  r.q = q;
  r.order = L.shuffle(q.choices);
  readScreen();
}

function readScreen() {
  const { q, order, asked } = S.reading;
  const ex = L.examItemInfo(S.data, q);
  show(
    `<header class="quizbar"><span>読み流し ・ ${asked.length}問目</span><span class="lv lv-${q.level}">${q.level}</span><button class="btn small endbtn" data-end>終了</button></header>
    ${metaHtml(q, false)}
    ${figureHtml(q)}
    <div class="stem">${rich(q.stem, { order })}</div>
    <div class="choices done">
      ${order.map((c, i) => `<div class="choice ${c.choiceId === q.correctChoiceId ? 'correct' : ''}"><span class="mark">${'ABCD'[i]}</span><span>${rich(c.text)}</span></div>`).join('')}
    </div>
    ${modelHtml(q)}
    <section class="card expl"><h2>解説</h2><p>${rich(q.explanation, { order })}</p></section>
    ${figPlaceHtml(q)}
    ${motorExplainBtnHtml(q)}
    ${q.trivia ? `<section class="card trivia"><h2>豆知識</h2><p>${rich(q.trivia, { order })}</p></section>` : ''}
    <section class="info">
      <p><b>${esc(q.title)}</b></p>
      <p>${esc(q.kind)}${(q.tags || []).length ? ' ／ 関連：' + q.tags.map(esc).join('・') : ''}${q.examRelevant ? ' ／ <span class="tag ok">試験で出題</span>' : ''}</p>
      ${ex ? `<p><span class="tag exam">${esc(ex.examName)} ${ex.year}年 ${esc(ex.subject)} ${esc(ex.problem || '')} ${esc(ex.blank || '')} ・ ${ex.points}点</span></p>` : ''}
      <p class="src">出典（${esc(q.sourceKind)}）：${esc(q.source)}</p>
      <p class="src">${esc(q.questionId)} 第${q.revision}版 ・ 読み流しは記録しません</p>
    </section>
    <div class="actions sticky">
      <button class="btn" data-report>疑問がある</button>
      <button class="btn primary big" data-next>次へ</button>
    </div>`,
    () => {
      bindFigureZoom();
      on('[data-next]', 'click', nextReading);
      on('[data-end]', 'click', home);
      on('[data-report]', 'click', () => reportDialog(q));
      bindMotorExplain();
      mountFig();
    },
  );
}

// ---- 更新履歴（1.10.5）----

// 新しい版を初めて開いたか。見た版は kv seenVersion に覚える（開いた時点で覚え、帯はこの起動の間だけ出す）
// 初めてアプリを入れたとき（覚えた版がなく、問題データも記録もない）は出さない
async function checkUpdated() {
  const v = window.APP_VERSION;
  if (!v) return;
  const seen = await db.getKV('seenVersion');
  if (seen === v) return;
  const used = seen != null || !!S.data || S.logs.length > 0;
  S.updateBand = used && entryOf(v) ? v : null;
  await db.putKV('seenVersion', v);
}

// 1.49.0 はじめて開いたときだけ「使い方」を出す（記録のある人には出さない。あとから設定の「使い方」で見られる）
async function firstGuide() {
  if (await db.getKV('guideSeen')) return;
  await db.putKV('guideSeen', true);
  if (!S.logs.length) openGuide();
}

function updateBandHtml() {
  const e = S.updateBand && entryOf(S.updateBand);
  if (!e) return '';
  return `<div class="updband"><button class="ubody" data-updopen><b>${esc(e.v)} に更新しました</b>：${esc(e.items[0] || '')} <span class="go">›</span></button><button class="ux" data-updclose aria-label="閉じる">×</button></div>`;
}

function bindUpdateBand() {
  const close = () => {
    S.updateBand = null;
    app.querySelector('.updband')?.remove();
  };
  on('[data-updopen]', 'click', () => {
    close();
    changelogSheet();
  });
  on('[data-updclose]', 'click', close);
}

// 一覧のシート（版・日付・項目。新しい版が上）
function changelogSheet() {
  const now = window.APP_VERSION;
  const dlg = document.createElement('div');
  dlg.className = 'modal changelog';
  dlg.innerHTML = `<div class="sheet">
      <h2>更新履歴</h2>
      <ol class="clog">${CHANGELOG.map(
        (e) => `<li${e.v === now ? ' class="now"' : ''}><p class="cv"><b>${esc(e.v)}</b>${e.date ? ` <span class="small">${esc(fmtDate(e.date))}</span>` : ''}${e.v === now ? ' <span class="tag ok">いまの版</span>' : ''}</p><ul>${e.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></li>`,
      ).join('')}</ol>
      <div class="actions"><button class="btn primary" data-close>閉じる</button></div>
    </div>`;
  document.body.append(dlg);
  dlg.querySelector('[data-close]').onclick = () => dlg.remove();
  dlg.addEventListener('click', (e) => e.target === dlg && dlg.remove());
}

// このアプリについて（1.68.0）
function aboutSheet() {
  const dlg = document.createElement('div');
  dlg.className = 'modal changelog about';
  dlg.innerHTML = `<div class="sheet">${aboutHtml(S.data, window.APP_VERSION)}<div class="actions"><button class="btn primary" data-close>閉じる</button></div></div>`;
  document.body.append(dlg);
  dlg.querySelector('[data-close]').onclick = () => dlg.remove();
  dlg.addEventListener('click', (e) => e.target === dlg && dlg.remove());
}

// ---- ホーム画面に追加の案内（1.15.1）----
// iPhone・iPad の Safari のタブで開いているとき（アイコンから開いていないとき）だけ、ホームとデータ管理のいちばん上に帯を出す
// Safari のタブとアイコンでは保存場所が別なので、× で閉じてもこの起動の間だけ（次に開いたらまた出す）。?demo で開いたときは出さない
const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const wantsA2hs = () => isIOS && !isStandalone() && !S.a2hsClosed && !GU.wantsDemo(location.search);

function a2hsBandHtml() {
  if (!wantsA2hs()) return '';
  return `<div class="updband a2hsband"><button class="ubody" data-a2hsopen><b>ホーム画面に追加して使ってください</b>（Safari のままだと記録が別になります） <span class="go">›</span></button><button class="ux" data-a2hsclose aria-label="閉じる">×</button></div>`;
}

function bindA2hsBand() {
  on('[data-a2hsopen]', 'click', a2hsSheet);
  on('[data-a2hsclose]', 'click', () => {
    S.a2hsClosed = true;
    app.querySelector('.a2hsband')?.remove();
  });
}

// 手順のシート（帯と、設定の「ホーム画面に追加する方法」から。iOS の版でボタンの位置が変わるので、位置は幅を持たせて書く）
function a2hsSheet() {
  const dlg = document.createElement('div');
  dlg.className = 'modal a2hs';
  dlg.innerHTML = `<div class="sheet">
      <h2>ホーム画面に追加する方法</h2>
      <p class="note">iPhone・iPad の Safari で開いているとき</p>
      <ol class="a2hssteps">
        <li>画面の下（または上）の<b>共有ボタン</b>（四角から上向きの矢印）を押す。見当たらないときは、アドレスバーの横の「…」から「共有」</li>
        <li>一覧を下へ送って「<b>ホーム画面に追加</b>」を押す（「Web アプリとして開く」が出たらオンのまま）</li>
        <li>右上の「<b>追加</b>」を押す</li>
        <li>ホーム画面にできた「<b>復習</b>」のアイコンから開く。これからはいつもアイコンから開く</li>
      </ol>
      <p class="note">Safari のタブとアイコンでは、問題データと記録が別々に保存されます。問題データの読み込みは、アイコンから開いてから。</p>
      <p class="note">Google ドライブのファイルを選ぶには、iPhone の「ファイル」アプリで「ドライブ」をオンにしておく。</p>
      <div class="actions"><button class="btn primary" data-close>閉じる</button></div>
    </div>`;
  document.body.append(dlg);
  dlg.querySelector('[data-close]').onclick = () => dlg.remove();
  dlg.addEventListener('click', (e) => e.target === dlg && dlg.remove());
}

// ---- データ管理 ----

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function saveFile(name, text, type = 'application/json') {
  const file = new File([text], name, { type });
  if (isIOS && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function pickFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; // iOS では accept を付けると .json が選べないことがあるため付けない
    input.onchange = async () => {
      const f = input.files[0];
      resolve(f ? await f.text() : null);
    };
    input.click();
  });
}

function pickFiles() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; // iOS では accept を付けると .json が選べないことがあるため付けない
    input.multiple = true;
    input.onchange = async () => {
      const out = [];
      for (const f of [...(input.files || [])]) out.push({ name: f.name, text: await f.text() });
      resolve(out);
    };
    input.click();
  });
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function dataScreen() {
  const has = !!S.data && S.data.questions.length > 0;
  const open = S.reports.filter((r) => !r.resolved);
  const qById = new Map((S.data?.questions || []).map((q) => [q.questionId, q]));
  // 1.5.3：問題データがなくても、動く系統を試せる（デモ。記録には残らない）。URL に ?demo を付けて開いても入れる
  const demoCard = `<section class="card"><h2>動く系統のデモ</h2><p class="note">問題データがなくても、動く系統（発電所と送電線で町に電気を届けるゲーム）を試せます。コイン無制限・早送りつきで、学習の記録・コイン・系統には残りません。</p><button class="btn" data-demo>動く系統を試す（デモ）</button></section>`;
  show(
    `${a2hsBandHtml()}
    <header class="top">${has ? `<button class="back" data-back>‹ ${backLabel()}</button>` : ''}<h1>データ管理</h1></header>
    ${has ? '' : `<section class="card welcome"><h2>はじめに</h2><p>問題データ（.json）を読み込むと使えるようになります。iPhoneでは「ファイル」アプリ（Google Drive など）から選べます。</p><p>複数のファイルを一度に選べます（「ファイル」で右上の「選択」）。</p></section>`}
    <section class="card">
      <h2>問題データ</h2>
      ${
        has
          ? S.data.subjects
              .map((s) => {
                const qs = S.data.questions.filter((q) => q.subjectId === s.subjectId);
                const c = (st) => qs.filter((q) => q.status === st).length;
                const sm = (S.data.summaries || []).filter((x) => x.subjectId === s.subjectId).length;
                return `<p>${esc(s.name)}：出題中 ${c('出題中')}問${c('保留') ? `・保留 ${c('保留')}` : ''}${c('廃止') ? `・廃止 ${c('廃止')}` : ''}${sm ? `・まとめ ${sm}単元` : ''}</p>`;
              })
              .join('') + `<p class="note">読み込み日時：${esc(new Date(S.data.importedAt).toLocaleString('ja-JP'))}</p>`
          : '<p class="note">まだありません</p>'
      }
      <p class="note">カードと称号のデータ：${S.cards ? `読み込み済み（${esc(new Date(S.cards.importedAt).toLocaleString('ja-JP'))}）` : 'まだありません（「カードと称号.json」も同じボタンで読み込めます）'}</p>
      <p class="note">複数のファイルを一度に選べます（「ファイル」で右上の「選択」）。</p>
      <button class="btn primary" data-import>問題データを読み込む</button>
    </section>
    ${has ? '' : demoCard}
    <section class="card">
      <h2>バックアップ</h2>
      <p class="note">問題データ・学習履歴・設定を1つのファイルに書き出します。最終書き出し：${esc(S.lastBackup ? new Date(S.lastBackup).toLocaleString('ja-JP') : 'なし')}</p>
      <button class="btn" data-backup ${has ? '' : 'disabled'}>書き出し</button>
      <button class="btn" data-restore>復元</button>
    </section>
    <section class="card">
      <h2>疑問報告（未対応 ${open.length}件）</h2>
      ${
        S.reports.length
          ? `<ul class="reports">${[...S.reports]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .map((r) => {
                const q = qById.get(r.questionId);
                return `<li class="${r.resolved ? 'resolved' : ''}"><label><input type="checkbox" data-resolve="${esc(r.reportId)}" ${r.resolved ? 'checked' : ''}> 対応済み</label>
                <b>${esc(r.questionId)}</b> 第${r.questionRevision}版 ${esc(q?.title || '')}<br><small>${esc(new Date(r.createdAt).toLocaleString('ja-JP'))}</small>${r.memo ? `<p>${esc(r.memo)}</p>` : ''}</li>`;
              })
              .join('')}</ul>
             <button class="btn" data-export-reports>未対応の報告を書き出す</button>`
          : '<p class="note">まだありません</p>'
      }
    </section>
    <p class="note center">記録 ${S.logs.length}件 ／ 復習状態 ${Object.keys(S.states).length}問 ／ 版 ${esc(window.APP_VERSION || '')}</p>
    ${has ? '' : '<p class="center"><button class="btn small" data-settings>設定</button> <button class="btn small" data-guide>使い方</button> <button class="btn small" data-changelog>更新履歴</button> <button class="btn small" data-about>このアプリについて</button> <button class="btn small" data-a2hs>ホーム画面に追加する方法</button></p>'}`,
    () => {
      bindA2hsBand();
      on('[data-a2hs]', 'click', a2hsSheet);
      on('[data-guide]', 'click', openGuide);
      on('[data-settings]', 'click', () => settingsScreen());
      on('[data-back]', 'click', goBack);
      on('[data-import]', 'click', importFlow);
      on('[data-backup]', 'click', exportBackup);
      on('[data-restore]', 'click', restoreFlow);
      on('[data-demo]', 'click', () => GU.enterDemo());
      on('[data-resolve]', 'change', async (e) => {
        const r = S.reports.find((x) => x.reportId === e.target.dataset.resolve);
        r.resolved = e.target.checked;
        await db.put('issueReports', r);
        dataScreen();
      });
      on('[data-export-reports]', 'click', exportReports);
      on('[data-changelog]', 'click', changelogSheet);
      on('[data-about]', 'click', aboutSheet);
    },
  );
}

function skippedHtml(skipped) {
  if (!skipped?.length) return '';
  return `<div class="imp-skip"><p class="warn">読み込めなかったため外したファイル（${skipped.length}件）</p><ul>${skipped
    .map((x) => `<li><b>${esc(x.name)}</b>：${x.errors.slice(0, 3).map(esc).join('／')}${x.errors.length > 3 ? `（ほか ${x.errors.length - 3}件）` : ''}</li>`)
    .join('')}</ul></div>`;
}

async function importFlow() {
  const files = await pickFiles();
  if (!files.length) return;
  if (files.length === 1) {
    let json;
    try {
      json = JSON.parse(files[0].text);
    } catch {
      return toast('JSONとして読めないファイルです');
    }
    if (json?.format === 'fukushu-cards') return importCards(json);
    const errors = L.validateQuestionFile(json);
    if (errors.length) {
      return show(
        `<header class="top"><h1>読み込めません</h1></header>
        <section class="card"><ul>${errors.slice(0, 20).map((e) => `<li>${esc(e)}</li>`).join('')}</ul></section>
        <div class="actions"><button class="btn primary" data-ok>戻る</button></div>`,
        () => on('[data-ok]', 'click', dataScreen),
      );
    }
    const { data, summary } = L.mergeQuestionData(S.data, json);
    const list = (ids) => (ids.length ? `<p class="note">${ids.map(esc).join('、')}</p>` : '');
    return show(
      `<header class="top"><h1>取り込み内容の確認</h1></header>
      <section class="card">
        <p>科目：${json.subjects.map((s) => esc(s.name)).join('、')}</p>
        <p>新規 <b>${summary.added.length}</b>問</p>${summary.added.length > 12 ? '' : list(summary.added)}
        <p>更新 <b>${summary.updated.length}</b>問</p>${list(summary.updated)}
        <p>廃止 <b>${summary.retired.length}</b>問</p>${list(summary.retired)}
        <p>変更なし ${summary.unchanged}問</p>
        ${(() => {
          const m = summary.summaries;
          const n = (json.summaries || []).length;
          if (!n && !m.removed.length) return '';
          return `<p>単元のまとめ ${n}単元（新規 ${m.added.length}・更新 ${m.updated.length}${m.removed.length ? `・なくなる ${m.removed.length}` : ''}）</p>`;
        })()}
        <p class="note">学習履歴と設定は変わりません。</p>
      </section>
      <div class="actions"><button class="btn" data-cancel>取り消し</button><button class="btn primary big" data-ok>確定</button></div>`,
      () => {
        on('[data-cancel]', 'click', dataScreen);
        on('[data-ok]', 'click', async () => {
          data.importedAt = new Date().toISOString();
          S.data = data;
          S.preview = null;
          await db.putKV('questionData', data);
          navigator.storage?.persist?.();
          await GU.sync(); // 1.18.1：初めて問題データを入れたときも、すぐ系統を作る（開き直さなくてもホームに出す）
          toast('問題データを読み込みました');
          dataScreen();
        });
      },
    );
  }

  const qFiles = [];
  const cardsFiles = [];
  const skipped = [];
  for (const f of files) {
    let json;
    try {
      json = JSON.parse(f.text);
    } catch {
      skipped.push({ name: f.name, errors: ['JSONとして読めないファイルです'] });
      continue;
    }
    if (json?.format === 'fukushu-cards') {
      const errors = L.validateCardFile(json);
      if (errors.length) skipped.push({ name: f.name, errors });
      else cardsFiles.push({ name: f.name, json });
      continue;
    }
    const errors = L.validateQuestionFile(json);
    if (errors.length) skipped.push({ name: f.name, errors });
    else qFiles.push({ name: f.name, json });
  }

  if (!qFiles.length && !cardsFiles.length) {
    const items = skipped.flatMap((x) => x.errors.slice(0, 5).map((e) => `<li><b>${esc(x.name)}</b>：${esc(e)}</li>`)).slice(0, 20);
    return show(
      `<header class="top"><h1>読み込めません</h1></header>
      <section class="card"><ul>${items.join('')}</ul></section>
      <div class="actions"><button class="btn primary" data-ok>戻る</button></div>`,
      () => on('[data-ok]', 'click', dataScreen),
    );
  }
  if (!qFiles.length) return importCards(cardsFiles[0].json, { skipped, rest: cardsFiles.slice(1) });

  let cur = S.data;
  const results = [];
  for (const f of qFiles) {
    const res = L.mergeQuestionData(cur, f.json);
    cur = res.data;
    results.push({ name: f.name, json: f.json, summary: res.summary });
  }
  const totals = { added: 0, updated: 0, retired: 0, unchanged: 0, sumUnits: 0 };
  const rowsHtml = results
    .map((r) => {
      const s = r.summary;
      const m = s.summaries;
      const sumN = (r.json.summaries || []).length;
      totals.added += s.added.length;
      totals.updated += s.updated.length;
      totals.retired += s.retired.length;
      totals.unchanged += s.unchanged;
      totals.sumUnits += sumN;
      const subj = r.json.subjects.map((x) => esc(x.name)).join('、') || esc(r.name);
      const sumTxt = sumN || m.removed.length ? `・まとめ ${sumN}単元` : '';
      const head = `${subj}：新規 ${s.added.length}・更新 ${s.updated.length}・廃止 ${s.retired.length}・変更なし ${s.unchanged}${sumTxt}`;
      const details = [
        s.added.length ? `<p class="note">新規：${s.added.map(esc).join('、')}</p>` : '',
        s.updated.length ? `<p class="note">更新：${s.updated.map(esc).join('、')}</p>` : '',
        s.retired.length ? `<p class="note">廃止：${s.retired.map(esc).join('、')}</p>` : '',
        m.added.length || m.updated.length || m.removed.length
          ? `<p class="note">まとめ：新規 ${m.added.length}・更新 ${m.updated.length}${m.removed.length ? `・なくなる ${m.removed.length}` : ''}</p>`
          : '',
      ].filter(Boolean);
      return details.length ? `<details class="imp-row"><summary>${head}</summary><div class="imp-ids">${details.join('')}</div></details>` : `<p class="imp-row">${head}</p>`;
    })
    .join('');

  show(
    `<header class="top"><h1>取り込み内容の確認</h1></header>
    <section class="card">
      ${rowsHtml}
      <p class="imp-total">合計（${results.length}ファイル）：新規 <b>${totals.added}</b>・更新 <b>${totals.updated}</b>・廃止 <b>${totals.retired}</b>・変更なし ${totals.unchanged}${totals.sumUnits ? `・まとめ ${totals.sumUnits}単元` : ''}</p>
      ${cardsFiles.length ? '<p class="note">カードと称号のファイルも選ばれています。確定のあとに確認画面へ進みます。</p>' : ''}
      ${skippedHtml(skipped)}
      <p class="note">学習履歴と設定は変わりません。</p>
    </section>
    <div class="actions"><button class="btn" data-cancel>取り消し</button><button class="btn primary big" data-ok>確定</button></div>`,
    () => {
      on('[data-cancel]', 'click', dataScreen);
      on('[data-ok]', 'click', async () => {
        cur.importedAt = new Date().toISOString();
        S.data = cur;
        S.preview = null;
        await db.putKV('questionData', cur);
        navigator.storage?.persist?.();
        await GU.sync(); // 1.18.1：同上
        toast(`問題データ ${results.length}件を読み込みました`);
        if (cardsFiles.length) return importCards(cardsFiles[0].json, { rest: cardsFiles.slice(1) });
        dataScreen();
      });
    },
  );
}

// カードと称号のデータ（format: fukushu-cards）。中身（枚数・名前）は確認画面にも出さない
function importCards(json, opts = {}) {
  const errors = L.validateCardFile(json);
  if (errors.length) {
    return show(
      `<header class="top"><h1>読み込めません</h1></header>
      <section class="card"><ul>${errors.slice(0, 20).map((e) => `<li>${esc(e)}</li>`).join('')}</ul></section>
      <div class="actions"><button class="btn primary" data-ok>戻る</button></div>`,
      () => on('[data-ok]', 'click', dataScreen),
    );
  }
  const nextOrDone = () => {
    if (opts.rest?.length) return importCards(opts.rest[0].json, { rest: opts.rest.slice(1) });
    dataScreen();
  };
  show(
    `<header class="top"><h1>取り込み内容の確認</h1></header>
    <section class="card">
      <p>カードと称号のデータです。</p>
      <p class="note">中身は、ガチャで引いたり条件を満たしたりするまで見えません。持っているカードと称号、ガチャの記録はそのまま残ります。新しいカードがあれば、ガチャに入荷します。</p>
      ${skippedHtml(opts.skipped)}
    </section>
    <div class="actions"><button class="btn" data-cancel>取り消し</button><button class="btn primary big" data-ok>確定</button></div>`,
    () => {
      on('[data-cancel]', 'click', nextOrDone);
      on('[data-ok]', 'click', async () => {
        const { data } = L.mergeCardData(S.cards, json, new Set(L.ownedCards(S.gacha).keys()));
        data.importedAt = new Date().toISOString();
        S.cards = data;
        await db.putKV('cardData', data);
        navigator.storage?.persist?.();
        const got = await syncCollection();
        toast(got.titles.length ? `読み込みました。これまでの記録で称号を${got.titles.length}個 手に入れた` : 'カードと称号のデータを読み込みました');
        nextOrDone();
      });
    },
  );
}

async function exportBackup() {
  const backup = {
    format: 'fukushu-backup',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    questionData: S.data,
    settings: S.settings,
    reviewStates: Object.values(S.states),
    answerLogs: S.logs,
    sessions: S.sessions,
    issueReports: S.reports,
    // 1.4.0：カードと称号のデータ・ガチャの記録・覚醒した日と称号を手に入れた日
    cardData: S.cards,
    gachaLog: S.gacha,
    collection: S.collection,
    // 1.5.0：動く系統の状態（学習通貨の支出は gachaLog に入っている）。1.8.0：史実モード grid・自由モード gridFree・いまのモード gridMode
    ...GU.backupGrids(),
    // 1.9.0：単元のまとめを開いた記録
    summaryRead: S.sumRead,
    // 1.22.0：毎日の宝箱
    quota: S.quota,
    // 1.50.0：道のコインを数え始めた時刻
    roadSince: S.roadSince,
    // 1.80.0：途中の模試（終わった模試は sessions に入っている）
    mock: S.mock,
  };
  await saveFile(`復習アプリ_バックアップ_${stamp()}.json`, JSON.stringify(backup));
  S.lastBackup = backup.exportedAt;
  await db.putKV('lastBackup', S.lastBackup);
  dataScreen();
}

const isDateText = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s));
async function restoreFlow() {
  const text = await pickFile();
  if (text == null) return;
  let b;
  try {
    b = JSON.parse(text);
  } catch {
    return toast('JSONとして読めないファイルです');
  }
  if (b?.format !== 'fukushu-backup') return toast('バックアップのファイルではありません');
  show(
    `<header class="top"><h1>バックアップから復元</h1></header>
    <section class="card">
      <p>書き出し日時：${esc(new Date(b.exportedAt).toLocaleString('ja-JP'))}</p>
      <p>問題 ${b.questionData?.questions?.length ?? 0}問 ／ 記録 ${b.answerLogs.length}件 ／ 疑問報告 ${b.issueReports.length}件</p>
      <p class="warn">今この端末にあるデータは、すべてこのバックアップの内容に置き換わります。</p>
    </section>
    <div class="actions"><button class="btn" data-cancel>取り消し</button><button class="btn primary big" data-ok>復元する</button></div>`,
    () => {
      on('[data-cancel]', 'click', dataScreen);
      on('[data-ok]', 'click', async () => {
        await db.replaceAll(b, S.cards, await db.getKV('gridDev'), await db.getKV('gridDemo'));
        await db.putKV('seenVersion', window.APP_VERSION); // 1.10.5：復元で kv が消えるので、見た版を書き直す（復元のあとに帯を出さない） // 古いバックアップ（カードのデータなし）なら、今のカードのデータを残す。開発者モード・デモの系統も残す
        await db.putKV('roadSince', isDateText(b.roadSince) ? b.roadSince : new Date().toISOString()); // 1.50.0：古いバックアップなら復元した時刻から（過去の道にコインを付けない）
        await load();
        await syncCollection();
        await GU.sync();
        toast('復元しました');
        dataScreen();
      });
    },
  );
}

async function exportReports() {
  const qById = new Map(S.data.questions.map((q) => [q.questionId, q]));
  const lines = ['# 疑問報告', '', `書き出し：${new Date().toLocaleString('ja-JP')}`, ''];
  for (const r of S.reports.filter((x) => !x.resolved).sort((a, b) => a.questionId.localeCompare(b.questionId))) {
    const q = qById.get(r.questionId);
    lines.push(`## ${r.questionId}（報告時 第${r.questionRevision}版${q && q.revision !== r.questionRevision ? `、現在 第${q.revision}版` : ''}）${q?.title || ''}`);
    lines.push(`- 日時：${new Date(r.createdAt).toLocaleString('ja-JP')}`);
    lines.push(`- メモ：${r.memo || '（なし）'}`);
    if (q) lines.push(`- 問題文：${q.stem.replace(/\n/g, ' ')}`);
    if (r.stepId) {
      const st = [...(q?.steps?.guided || []), ...(q?.steps?.light || [])].find((x) => x.stepId === r.stepId);
      lines.push(`- 小問：${r.stepId}${st ? `「${st.title}」（${st.kind}）${st.stem.replace(/\n/g, ' ')}` : '（今の問題データにない小問）'}`);
    }
    lines.push('');
  }
  await saveFile(`疑問報告_${stamp()}.md`, lines.join('\n'), 'text/markdown');
}

// ---- 起動 ----

async function load() {
  const all = await db.loadAll();
  S.data = all.questionData;
  S.settings = L.withDefaults(all.settings);
  S.states = all.reviewStates;
  S.logs = all.answerLogs.sort((a, b) => a.answeredAt.localeCompare(b.answeredAt));
  S.sessions = all.sessions;
  S.reports = all.issueReports;
  S.lastBackup = all.lastBackup;
  S.cards = all.cardData;
  S.gacha = [...all.gachaLog].sort((a, b) => a.at.localeCompare(b.at));
  S.collection = { titles: { ...(all.collection?.titles || {}) }, awakened: { ...(all.collection?.awakened || {}) } };
  // 1.6.0：古い記録の島の周波数を、交流の発電機に配る（upgrade）。1.8.0：S.grid＝いまのモードの系統、S.gridOther＝もう一方
  const md = pickModes(all);
  S.grid = md.grid;
  S.gridOther = md.other;
  S.gridMode = md.mode;
  S.gridRec = all.gridRecord || null; // 1.8.2 系統の記録（gridui.js が整える）
  S.mock = all.mock || null; // 1.80.0 途中の模試
  S.sumRead = all.summaryRead || {}; // 1.9.0 単元のまとめを開いた記録
  S.quota = L.restoreQuota(all.quota, today()); // 1.22.0 毎日の宝箱（なければ今日から開始）
  const pga = await db.getKV('pendingGridAch');
  S.pendingGridAch = Array.isArray(pga) ? pga : [];
  if (!all.quota?.start) await db.putKV('quota', S.quota);
  const rs = await db.getKV('roadSince');
  S.roadSince = isDateText(rs) ? rs : new Date().toISOString();
  if (S.roadSince !== rs) await db.putKV('roadSince', S.roadSince);
  S.preview = null;
  await checkUpdated();
  applyTheme();
}

// しばらく閉じていたあとに開いたら、ホーム（さっと出題の1問目）から始める。解いている途中なら、そのまま続ける
const REOPEN_HOME_MS = 10 * 60000;
let hiddenAt = null;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    return;
  }
  checkTimer();
  GU.onVisible(); // 閉じていた分だけ系統を進める
  const away = hiddenAt != null && Date.now() - hiddenAt >= REOPEN_HOME_MS;
  hiddenAt = null;
  if (away && S.data && (!S.session || S.session.ended) && !S.reading && !MK.running() && S.view !== 'grid' && !document.querySelector('.modal, .zoom, .gacha, .goverlay')) {
    S.session = null;
    banner.hidden = true;
    home();
  }
});

GU.init({
  S, db, show, on, esc, rich, toast, num, uid, fx, playNotes, openAudio, figureHtml, bindFigureZoom, reportDialog,
  subjectOf, unitName, unitSubjectId, shortName, startUnit, syncCollection, achOpts, queueGridAch,
  walletNow: () => walletNow(),
  home: () => home(),
});
MK.init({
  S, db, show, on, esc, rich, toast, uid, figureHtml, bindFigureZoom, reportDialog, unitName, unitSubjectId, shortName, startUnit,
  home, recordScreen, summaryScreen, finishMock, explainHtml, bindExplain: mountFig,
});
initBgm({ S, openAudio, scene: GU.soundScene });

try {
  await load();
  await syncCollection(); // これまでの記録で手に入る称号・覚醒（さかのぼって効く）
  await syncQuotaNow(); // 1.22.0 今日のノルマに達していれば宝箱を届ける
  await GU.sync(); // 閉じていた分だけ系統を進める（1.5.0）
  if (GU.wantsDemo(location.search)) await GU.enterDemo(); // 1.5.3：URL に ?demo（Gemini のリモートブラウザでのレビュー用）
  else {
    home();
    await firstGuide();
  }
} catch (e) {
  app.innerHTML = `<p class="warn">データを読み込めませんでした：${esc(e.message)}</p>`;
}

window.addEventListener('pageshow', (e) => e.persisted && GU.demoReturn(location.search));

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js');
}

window.__app = { S, L, db, load, home, syncCollection, GU }; // 動作確認用
