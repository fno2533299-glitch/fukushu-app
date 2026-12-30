// 1.77.0 変電所の母線方式：66 kV 以上の交流の線が 3 回線以上集まる地点に、母線がある（G.bus[地点] = { k, … }）
// 母線の事故・遮断器の不動作（gridcb.js の cbMiss）・点検で止まる範囲が、方式で変わる
// 出典：電験1種 電力・管理 平成19年 問2、電験2種 電力・管理 平成30年 問2 の解説、パワーアカデミーの用語集（止まる範囲・遮断器の数・向く変電所）。率・時間・費用はゲームの値。内容決め 試作/母線方式_内容決め.md
import { buildPrice, LINES, nodeOf, PLANTS, recordRepair, repairCost, rnd, YEAR_DAYS } from './griddata.js';
import { buildHours, eraStatus, gateCheck, lineUnitKm, perfNow } from './gridbuild.js';
import { cbDefault, cbKey, cbLine, CB_KM, CB_TYPES } from './gridcb.js';
import { addReport, note } from './gridevents.js';
import { lineCircuits } from './gridnet.js';

// split：母線がいくつに分かれているか（事故で止まるのは 1 つ分）。one：片方の母線の修理中の分かれ方
// per・fix：費用（遮断器の値段の何倍か。1 回線あたり・変電所で 1 回）。brk：遮断器の数
export const BUS_KINDS = {
  single: { name: '単母線', split: 1, one: 1, per: 0, fix: 0, min: 0, era: 1, brk: (n) => n },
  double: { name: '二重母線', split: 2, one: 1, per: 0.5, fix: 1, min: 3, era: 1, brk: (n) => n + 1 },
  quad: { name: '二重母線（4 ブスタイ）', short: '4 ブスタイ', split: 4, one: 2, per: 0.5, fix: 4, min: 4, era: 6, brk: (n) => n + 4 },
  half: { name: '1.5 遮断器', split: 0, one: 1, per: 1, fix: 0, min: 3, era: 6, brk: (n) => Math.ceil(n * 1.5) },
};
export const BUS_LIST = Object.keys(BUS_KINDS);
export const BUS_MIN = 3; // 回線
export const BUS_FAIL = 0.00005; // 1 日・1 回線あたり
export const BUS_SWITCH_H = 2; // 残った母線へつなぎ替えるまで
export const BUS_FIX_H = 72; // 事故のあった母線の修理
export const BUS_INSP_H = 4; // 単母線の点検（年 1 回、夜 1 時から）
export const BUS_WORK_H = 96;
export const BUS_PLANT_KW = 10000; // これ以上の発電機は、母線に直接つながっているとみなす
export const BUS_UNITS = ['generation-U12', 'generation-U13', 'denken3-denryoku-U05'];
export const BUS_WHY = '母線は、変電所の中で全部の線がつながる太い導体。1 本だけだと、そこが止まったときに全部の線が止まる。2 本以上に分けると、止まる範囲をしぼれる';

// ---- 地点と回線 ----
const ends = (l) => [l.a, l.b];
export function busCircuits(G, id, t = G.t) {
  const out = [];
  for (const l of G.lines) if (l.readyAt <= t && (l.a === id || l.b === id) && cbLine(l)) for (let k = 0; k < l.n; k++) out.push(l);
  return out;
}
// 母線のある地点 → 回線の数
export function busSites(G, t = G.t) {
  const n = new Map();
  for (const l of G.lines) if (l.readyAt <= t && cbLine(l)) for (const id of ends(l)) n.set(id, (n.get(id) || 0) + l.n);
  for (const [id, c] of n) if (c < BUS_MIN) n.delete(id);
  return n;
}
export const busOf = (G, id) => G.bus?.[id] || null;
export const busKind = (G, id) => BUS_KINDS[busOf(G, id)?.k] || BUS_KINDS.single;
// いまの分かれ方（0＝母線が 1 本止まっても回線は止まらない）
export function busSplit(G, id, t = G.t) {
  const K = busKind(G, id);
  return busOf(G, id)?.brk > t ? K.one : K.split;
}
// 回線の並びを母線に割り当てる：1 本目から順番に。2 回線の線は、別々の母線につながる
function linesOn(list, test) {
  const m = new Map();
  list.forEach((l, i) => test(i) && m.set(l, (m.get(l) || 0) + 1));
  return m;
}
export function busStop(l, c, until, cause) {
  if (c >= l.n) l.downUntil = Math.max(l.downUntil || 0, until);
  else for (let i = 0; i < c; i++) (l.cDown ||= []).push({ id: null, until, cause });
  l.downCause = cause;
}
// 遮断器で切れなかったとき、線 l といっしょに止まる回線（線 → 回線の数）。母線が分かれていなければ null（つながる線が全部）
export function busNeighbor(G, id, l, t) {
  if (!busOf(G, id)) return null;
  const list = busCircuits(G, id, t), i = list.indexOf(l);
  if (list.length < BUS_MIN || i < 0) return null;
  const s = busSplit(G, id, t);
  if (s === 1) return null;
  // 1.5 遮断器：線と線の間の遮断器を分け合う、となりの 1 回線だけ
  const m = s || Math.ceil(list.length / 2), on = linesOn(list, (j) => j % m === i % m);
  on.delete(l);
  return on;
}

// ---- 毎時：いまの系統の受け入れ・新しい母線・工事の完成 ----
const nextInsp = (t, days) => Math.floor(t / 24 + days) * 24 + 1;
export function busTick(G, t) {
  const old = !G.busRule177;
  if (old) G.busRule177 = true;
  G.bus ||= {};
  for (const [id] of busSites(G, t)) {
    if (G.bus[id]) continue;
    // 1.76.0 までの系統：もう 3 回線以上集まっている所は、二重母線になっていることにする
    G.bus[id] = old ? { k: 'double', cost: 0 } : { k: 'single', cost: 0, insp: nextInsp(t, YEAR_DAYS / 2) };
    if (!old) note(G, `${nodeOf(G, id).name}に ${BUS_MIN} 回線以上が集まり、母線ができた（単母線）`);
  }
  for (const [id, b] of Object.entries(G.bus)) {
    if (b.next && b.at <= t) {
      b.k = b.next;
      delete b.next; delete b.at; delete b.insp; delete b.told; delete b.brk;
      note(G, `${nodeOf(G, id).name}の母線が${BUS_KINDS[b.k].name}になった`);
    }
    if (b.brk <= t) delete b.brk;
  }
}

// ---- 事故と点検（failures から毎時） ----
// 母線だけの乱数：ほかの故障・天気・需要の並びを変えない
function busRnd(G) {
  const o = { rng: G.busRng ?? (G.rng ^ 0x5bd1e995) | 0 }, r = rnd(o);
  G.busRng = o.rng;
  return r;
}
export function busFailRate(G, id, n, lc, maint = G.maint) {
  return BUS_FAIL * n * (maint === 'defer' ? 2.5 : 1) * (1 - 0.5 * perfNow(G, lc, 'prot'));
}
const busPrice = (l) => lineUnitKm(l) * CB_KM * (CB_TYPES[cbKey(l)] || CB_TYPES.oil).costK; // 遮断器 1 組の値段
const busBig = (p, id, t) => p.site === id && PLANTS[p.type].ac && p.kw >= BUS_PLANT_KW && p.readyAt <= t;
// 母線の事故。sec：どの母線か。止まったものを返す
export function busFault(G, lc, id, t, { trip = new Set(), prot = 1, sec = null } = {}) {
  const b = busOf(G, id), K = busKind(G, id), s = busSplit(G, id, t), list = busCircuits(G, id, t), nm = nodeOf(G, id).name;
  const j = s > 1 ? sec ?? Math.floor(busRnd(G) * s) : 0;
  const dur = s === 1 ? Math.max(1, Math.round((8 + 16 * busRnd(G)) * prot)) : s ? BUS_SWITCH_H : 0;
  const hit = s ? linesOn(list, (i) => i % s === j) : new Map();
  let n = 0;
  for (const [l, c] of hit) (n += Math.min(c, lineCircuits(l, t)), busStop(l, c, t + dur, 'bus'));
  const ps = s ? G.plants.filter((p) => busBig(p, id, t)).filter((p, i) => i % s === j && p.on && !(p.downUntil > t) && !trip.has(p.id)) : [];
  for (const p of ps) (trip.add(p.id), (p._fail = { dur, cost: 0, oos: '母線の事故' }));
  const fix = K.split === 1 ? 0 : Math.max(1, Math.round(BUS_FIX_H * prot));
  if (b && fix) b.brk = t + fix;
  const cost = repairCost({ cost: busPrice(list[0]) * 2 });
  recordRepair(G, cost);
  G.acc.fails++;
  const gen = ps.length ? `と発電機 ${ps.length} 台` : '';
  const what = s === 1
    ? `${nm}の変電所の母線で短絡が起きた。${K.split === 1 ? '母線が 1 本なので' : 'もう片方の母線は修理中だったので'}、つながる ${n} 回線${gen}が全部、${dur}時間止まる。`
    : s
      ? `${nm}の変電所の母線（${K.short || K.name}）の 1 つで短絡が起きた。その母線の ${n} 回線${gen}が止まり、残りの ${Math.max(0, list.length - n)} 回線は送り続けた。止まった分は、残った母線につなぎ替えて ${dur}時間で戻る。母線の修理は ${Math.round(fix)}時間。`
      : `${nm}の変電所の母線（${K.name}）の片方で短絡が起きた。どの回線も反対側の母線につながっているので、止まった線はない。母線の修理は ${Math.round(fix)}時間。`;
  addReport(G, { title: `${nm}の変電所で母線の事故`, what, why: BUS_WHY, units: BUS_UNITS, ...(s ? {} : { ok: true }) });
  note(G, `${nm}の変電所で母線の事故（${s ? `${n} 回線が ${dur}時間停止` : '止まった線はない'}）`);
  return { split: s, n, dur, lines: [...hit.keys()], plants: ps };
}
function busInspect(G, id, b, t) {
  if (!(b.insp > 0) || b.insp < t - 24) { // 線が減っていた間に過ぎた分は、数え直す
    b.insp = nextInsp(t, YEAR_DAYS / 2);
    delete b.told;
  }
  const nm = nodeOf(G, id).name;
  if (t >= b.insp - 24 && t < b.insp && !b.told) {
    b.told = true;
    addReport(G, { title: `明日の夜、${nm}の母線を点検する`, what: `${nm}の変電所は単母線なので、年 1 回の点検の間（夜 1 時から ${BUS_INSP_H}時間）、つながる 66 kV 以上の線が全部止まる。`, why: '二重母線なら、片方ずつ止めて点検できる', units: BUS_UNITS });
  }
  if (t !== b.insp) return;
  for (const l of new Set(busCircuits(G, id, t))) if (lineCircuits(l, t) > 0) busStop(l, l.n, t + BUS_INSP_H, 'insp');
  b.inspTo = t + BUS_INSP_H;
  b.insp = nextInsp(t, YEAR_DAYS);
  delete b.told;
  note(G, `${nm}の母線の点検（${BUS_INSP_H}時間、つながる線が停止）`);
}
export function busHour(G, lc, t, { trip, prot, shielded }) {
  if (!G.bus) return;
  let busy = Object.values(G.bus).some((b) => b.inspTo > t);
  for (const [id, n] of busSites(G, t)) {
    const b = G.bus[id];
    if (!b) continue;
    if (b.k === 'single' && G.maint !== 'defer') {
      if (busy && t === b.insp) b.insp += 24; // 同じ夜に 2 か所は点検しない
      busInspect(G, id, b, t);
      if (b.inspTo > t) busy = true;
    }
    if (busRnd(G) >= busFailRate(G, id, n, lc) / 24) continue;
    if (shielded()) continue;
    busFault(G, lc, id, t, { trip, prot });
  }
}

// ---- 方式を変える工事 ----
export function busOpen(G, lc, k) {
  if (!BUS_KINDS[k]) return { ok: false, why: '母線の方式を選ぶ' };
  return eraStatus(G, BUS_KINDS[k].era, 0, lc) === 'ok' ? { ok: true } : { ok: false, why: 'まだ先の時代の方式' };
}
export const busChoices = (G, lc) => BUS_LIST.filter((k) => busOpen(G, lc, k).ok);
export function quoteBus(G, lc, id, k) {
  const b = busOf(G, id), K = BUS_KINDS[k], list = busCircuits(G, id);
  if (!b || list.length < BUS_MIN) return { ok: false, why: `66 kV 以上の線が ${BUS_MIN} 回線以上集まる変電所だけ` };
  if (b.next) return { ok: false, why: '母線の工事の最中', doing: true };
  const o = busOpen(G, lc, k);
  if (!o.ok) return o;
  if (b.k === k) return { ok: false, why: 'いまと同じ方式', same: true };
  if (k === 'single' || (k === 'double' && b.k !== 'single')) return { ok: false, why: 'いまより母線を減らす工事はしない', less: true };
  if (list.length < K.min) return { ok: false, why: `${K.min} 回線以上から` };
  if (b.brk > G.t) return { ok: false, why: '母線の修理が終わってから' };
  const top = list.reduce((x, l) => (LINES[l.kind].era > LINES[x.kind].era ? l : x)), Lk = LINES[top.kind];
  const gc = gateCheck(lc, Lk.gates, !!Lk.masteredGate);
  if (gc) return gc;
  const u = list.map(busPrice), from = b.k === 'double' && k === 'quad' ? BUS_KINDS.double : BUS_KINDS.single; // 二重母線 → 4 ブスタイは、足りない分だけ
  const base = Math.max(50, Math.round(u.reduce((a, x) => a + x, 0) * (K.per - from.per) + Math.max(...u) * (K.fix - from.fix)));
  return { ok: true, ...buildPrice(base, Lk.era, lc, 'prot'), base, hours: buildHours(BUS_WORK_H, lc, 'prot', G), node: id, bus: k };
}
export function startBus(G, lc, id, k) {
  const q = quoteBus(G, lc, id, k);
  if (!q.ok) return q;
  const b = G.bus[id];
  Object.assign(b, { next: k, at: G.t + q.hours, cost: (b.cost || 0) + q.base });
  note(G, `${nodeOf(G, id).name}の母線を${BUS_KINDS[k].name}にする工事を始めた`);
  return { ...q, readyAt: b.at };
}
// 線・回線を足すとき：両端の母線につなぐ設備の費用（単母線は 0）
export function busLineBase(G, lc, spec, unitKm = null) {
  if (!G.bus || !cbLine(spec)) return 0;
  const u = (unitKm ?? LINES[spec.kind].cost) * CB_KM * CB_TYPES[spec.cb ? cbKey(spec) : cbDefault(G, lc)].costK;
  return Math.round(ends(spec).reduce((a, id) => a + u * (BUS_KINDS[G.bus[id]?.next || G.bus[id]?.k]?.per || 0), 0));
}
