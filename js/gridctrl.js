// 動く系統の計算（1.15.0）：給電指令所（段 1〜3）・保安通信の回線（電力線搬送・マイクロ波）・つながり・AFC
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 仕様：Code依頼_1.15.0_給電指令所と保安通信.md、設計図 1.11.4〜1.11.8。数値のうち「ゲームの値」は史実ではない

import { buildPrice, closedWhy, distKm, fmtYen, LINES, lineKv, MAINT_RATE, nodeOf, nodeOpen, optOn, PLANTS, rnd, roundYen, yenValue } from './griddata.js';
import { evOn, lineCircuits } from './gridnet.js';
import { addReport, fmtKw, INCIDENTS, note, raise } from './gridevents.js';
import { canSpend, gateCheck, perfNow, spend, spendBase } from './gridbuild.js';
import { finishTechRecord, researchSlotsFree, slotFullWhy, syncCtrlTechStage, techCheck, techOf } from './gridtech.js';

// ---- 給電指令所（G.ctrl）。系統に 1 か所、稼働している変圧器のある町に建てる。費用はコイン（ゲームの値：表の値 20,000 → 40,000 コイン）、工期 240 h ----
export const CTRL = { name: '給電指令所', short: '指令所', era: 3, cost: 20000, build: 240, gates: ['ctrl'] };
// 段（改造）。費用は円（収益の使い道）＝ spendBase × k（研究開発の rdCost に合わせたゲームの値）、日数。段 4・5 はこの先の版（画面では名前と時代だけ）
export const CTRL_STAGES = [
  { n: 0, name: '指令所（建物だけ）', what: '回線をたどった先に、まだ何も効かない（段 1 から効く）' },
  { n: 1, name: '給電所（電話・電力線搬送）', era: 3, gates: ['ctrl'], k: 14, days: 7, what: 'つながった発電所・線・変圧器の故障の停止時間 −20%（知らせが早く届く）' },
  { n: 2, name: '遠方監視制御', era: 5, gates: ['tele'], k: 28, days: 14, what: 'つながった水力（流れ込み・調整池式・ダム・揚水）の保守費 −30%（無人で動かせる）' },
  { n: 3, name: 'AFC（自動周波数調整）', era: 5, gates: ['afc'], master: true, k: 56, days: 21, what: 'つながった調整池式・ダムが、需要の読み違いで出た周波数のずれを受け持って 0 に戻す' },
  { n: 4, name: '経済運用計算機', era: 6, gates: ['econ'], k: 112, days: 28, what: 'つながった火力を等増分燃料費で配分できる（給電の切り替え）' },
  { n: 5, name: '総合自動給電', era: 6, gates: ['cdt'], master: true, k: 224, days: 35, what: 'マイクロ波でつながった設備を、計算機がオンラインで動かす（起動停止が起動費を見る・γ の自動・全域停電の復旧が早い）' },
  { n: 6, name: 'VQC（電圧・無効電力の自動制御）', era: 6, gates: ['vqc'], k: 448, days: 42, what: 'マイクロ波でつながった変電所のコンデンサ・リアクトルの入り切りと、負荷時タップの目標を、計算機が毎時決める' },
];
export const CTRL_MAX = 6; // この版で上げられる段
export const VQC_HIST = '1967 年、三菱電機の AQC（系統電圧・無効電力制御装置）を関西電力 南大阪変電所に納めた。発電機の電圧調整器・静止調相機・負荷時タップを動かして、系統の電圧と無効電力を保った。給電指令所の計算機で VQC を動かしたと確かめられる最初は 1974 年の東北電力 青森給電指令所（現代）（S53）';
export const CTRL_DUR_K = 0.8; // 段 1：つながった設備の故障の停止時間
export const CTRL_HYDRO_MAINT_K = 0.7; // 段 2：つながった水力の保守費
export const HYDRO_TYPES = ['ror', 'pond', 'dam', 'pumped'];
export const AFC_TYPES = ['pond', 'dam']; // AFC を受け持つ（史実の松尾川・平岡はどちらも水力）。1.83.0 可変速に改造した揚水は、くみ上げている間だけ受け持つ（gridvs.js）
export const AFC_WHY = 'ガバナは周波数のずれを小さくするだけで、ずれは残る（定常偏差）。AFC が指令所から出力を上げ下げして 0 に戻す';
export const AFC_UNITS = ['power-system-U02', 'control-1-U07'];
export const CTRL_UNITS = ['power-system-U01', 'power-system-U02'];

// ---- 保安通信の回線 ----
// 電力線搬送は線の後付け対策（griddata.js の LINE_OPTS.carrier）。マイクロ波は地点と地点（G.links）
// 費用（ゲームの値。円の側の表の値）：端局 2 か所で 30,000 ＋ 1 km あたり 300 ＋ 中継所 1 つ 15,000。工期 360 h ＋ 1 km あたり 1 h
export const MICRO = { name: 'マイクロ波の回線', short: 'マイクロ波', era: 5, maxKm: 300, relayKm: 50, term: 30000, perKm: 300, relay: 15000, build: 360, perKmH: 1, gates: ['micro'], longKm: 100 };
// フェージング：1日あたり 0.2%（ゲームの値）×（1 − 0.5 × 性能 micro）、台風の間 5 倍、スペースダイバーシティで半分。起きると 12 時間止まる
export const FADE = { rate: 0.002, hours: 12, typhoonK: 5, diversK: 0.5 };
export const CARRIER_WHY = '電力線搬送は送電線そのものに信号を乗せるので、線が止まると通信も止まる。だから大事な回線は、送電線と別の道（マイクロ波など）でも結ぶ';
export const FADING_WHY = '大気の層の具合で電波の曲がり方が変わったり、地面や水面で反射した電波と打ち消し合ったりして、受ける強さが大きく落ちる（フェージング）。大雨でも電波は弱まる（降雨減衰）。打ち消し合いには、高さの違う 2 つのアンテナで受ける（スペースダイバーシティ）と効く';
// 符号の誤り（1.15.3 段 5）：1 日あたり 0.5%（ゲームの値）×（1 − 0.5 × 性能 cdt）。誤答で 2 時間停止、+0.5 Hz 乱れ
export const BADCODE = { rate: 0.005, holdHours: 2, freqX: 0.5 };
export const BADCODE_WHY = '指令は符号（0 と 1）で送るので、雑音で 1 ビットでも変わると別の指令になる。パリティで誤りを見つけ、同じ指令を 2 回送って照らし合わせる（2 連送照合）。1968年の関西電力の CDT は、2 回目の極性を反転して送り、見逃しを 10⁻¹⁰ 以下にした（S51）';
export const badCodeRate = (G, lc) => BADCODE.rate * (1 - 0.5 * (lc ? perfNow(G, lc, 'cdt') : 0));

const subOk = (G, town, t) => G.subs.some((s) => s.town === town && s.readyAt <= t && s.downUntil <= t);
export const ctrlReady = (G, t = G.t) => !!G?.ctrl && G.ctrl.readyAt <= t;
export const ctrlStage = (G, t = G.t) => (ctrlReady(G, t) ? G.ctrl.stage || 0 : 0);
export const ctrlName = (G) => (G?.ctrl ? `${nodeOf(G, G.ctrl.site)?.name || G.ctrl.site}の給電指令所` : CTRL.name);

export function quoteCtrl(G, lc, { town }) {
  const t = G.t;
  const n = nodeOf(G, town);
  if (!n?.town) return { ok: false, why: '指令所は町に建てる' };
  if (G.ctrl) return { ok: false, why: `指令所は系統に 1 か所（もう${ctrlName(G)}がある）` };
  if ((G.era || 1) < CTRL.era) return { ok: false, why: 'まだ先の時代の設備（大正から）', era: true };
  if (!nodeOpen(G, town)) return { ok: false, why: closedWhy(G, n), closed: true };
  const gc = gateCheck(lc, CTRL.gates);
  if (gc) return gc;
  if (!subOk(G, town, t)) return { ok: false, why: `${n.name}に動いている変圧器がない（指令所は変電所のある町に建てる）` };
  const pr = buildPrice(CTRL.cost, CTRL.era, lc, null);
  return { ok: true, ...pr, base: CTRL.cost, hours: CTRL.build, proto: false };
}
export function buildCtrl(G, lc, spec) {
  const q = quoteCtrl(G, lc, spec);
  if (!q.ok) return q;
  G.ctrl = { id: `K${G.nextId++}`, site: spec.town, cost: q.base, builtAt: G.t, readyAt: G.t + q.hours, stage: 0, doing: null, done: false, dispatch: 'prio', hydroCo: false, gamma: null, gammaAuto: true, gammaAutoVal: null };
  G.yr.built = (G.yr.built || 0) + 1;
  return { ...q, ctrl: G.ctrl };
}
// 段の改造：1 つずつ・同時に 1 つ。改造の間も今の段の効果は続く
export const ctrlStageCost = (G, n) => roundYen(spendBase(G) * (CTRL_STAGES[n]?.k || 0));
export function quoteCtrlStage(G, lc) {
  const c = G.ctrl;
  if (!c) return { ok: false, why: '指令所がない' };
  if (c.readyAt > G.t) return { ok: false, why: '指令所は工事中' };
  if (c.doing) return { ok: false, why: `${CTRL_STAGES[c.doing.stage].name}に改造中（同時に 1 つ）`, doing: true };
  const n = (c.stage || 0) + 1;
  const S = CTRL_STAGES[n];
  if (!S || S.future || n > CTRL_MAX) return { ok: false, why: S ? 'この先の時代・単元で開く' : '最後の段', future: true, stage: n };
  if ((G.era || 1) < S.era) return { ok: false, why: `まだ先の時代の段（${S.era === 5 ? '戦後復興' : S.era === 6 ? '高度成長' : '大正'}から）`, era: true, stage: n };
  const gc = gateCheck(lc, S.gates, !!S.master);
  if (gc) return { ...gc, stage: n };
  if (researchSlotsFree(G) <= 0) return { ok: false, why: slotFullWhy(G), full: true, stage: n };
  const cost = ctrlStageCost(G, n);
  const cs = canSpend(G, cost);
  return cs.ok ? { ok: true, cost, days: S.days, stage: n } : { ...cs, cost, days: S.days, stage: n };
}
export function startCtrlStage(G, lc) {
  const q = quoteCtrlStage(G, lc);
  if (!q.ok) return q;
  const S = CTRL_STAGES[q.stage];
  spend(G, q.cost, `給電指令所：${S.name}`);
  G.ctrl.doing = { stage: q.stage, until: G.t + 24 * S.days, cost: q.cost };
  note(G, `指令所を「${S.name}」に改造し始めた（${S.days}日。${fmtYen(q.cost)}）`);
  return q;
}
// 建物の完成と段の完成（step の初め。研究開発と同じ所）
export function ctrlFinish(G, t, lc = null) {
  const c = G.ctrl;
  if (!c) return;
  if (!c.done && c.readyAt <= t) {
    c.done = true;
    note(G, `${ctrlName(G)}が完成した`);
    addReport(G, { title: `${ctrlName(G)}が完成した`, what: '段 0（建物だけ）。収益（円）で段 1「給電所」に改造すると、電力線搬送・マイクロ波でつながった設備に効き始める。指令所には非常用の電源があるので、町が停電しても止まらない。', units: CTRL_UNITS, ok: true });
    syncCtrlTechStage(G);
  }
  const d = c.doing;
  if (!d || t < d.until) return;
  c.stage = Math.max(c.stage || 0, d.stage);
  c.doing = null;
  if (c.stage >= 5 && c.gammaAuto === undefined) c.gammaAuto = true;
  const tid = `ctrl${c.stage}`;
  const tObj = techOf(tid);
  if (tObj) finishTechRecord(G, tObj, { report: false, lc });
  syncCtrlTechStage(G);
  const S = CTRL_STAGES[c.stage];
  note(G, `指令所が「${S.name}」になった（段 ${c.stage}）`);
  addReport(G, {
    title: `給電指令所：段 ${c.stage}「${S.name}」`,
    what: `${S.what}。${c.stage >= 5 ? '届くのはマイクロ波だけでつながった設備（電力線搬送だけの道には届かない）。' : '効くのは、指令所と回線（電力線搬送・マイクロ波）でつながった設備だけ。'}`,
    ...(c.stage === 3 ? { why: AFC_WHY } : {}),
    units: c.stage === 6 ? ['power-system-U08'] : c.stage === 5 ? ['power-system-U06', 'telecom-1-U08', 'telecom-1-U09'] : c.stage === 4 ? ['power-system-U05', 'power-system-U06'] : c.stage === 3 ? ['power-system-U02', 'control-1-U07', 'control-1-U08'] : c.stage === 2 ? ['telecom-1-U02', 'telecom-1-U11'] : ['telecom-1-U01', 'telecom-1-U05'],
    ok: true,
  });
}

// ---- 回線の状態 ----
// 電力線搬送：66 kV 以上の交流の線に付けた対策。線の全回線が止まっている間・工事中・脱調で切れている間は通らない（1 回線だけ止まっているときは通る）
export const carrierOn = (l, t) => !!l && !LINES[l.kind]?.dc && optOn(l, 'carrier', t);
export const carrierUp = (l, t) => carrierOn(l, t) && !l.hzTrip && l.readyAt <= t && lineCircuits(l, t) > 0;
export const linkUp = (k, t) => !!k && k.readyAt <= t && !(k.downUntil > t);
export const linkName = (G, k) => `マイクロ波 ${nodeOf(G, k.a)?.name || k.a}〜${nodeOf(G, k.b)?.name || k.b}`;
export const relaysOf = (km) => Math.max(0, Math.ceil(km / MICRO.relayKm) - 1);

// ---- つながり（毎時 1 回。step の初め、failures のあと） ----
// 指令所の町から、使える搬送の線とマイクロ波をたどって届く地点。戻り値 { 地点: ビット }（1＝届く、2＝電力線搬送だけで届く、4＝100 km 以上のマイクロ波を通って届く、8＝マイクロ波だけで届く）
// 2 側分割の地点は、線の両端の地点（50/60 の側によらない）でたどるので、どちらの側でも届いたら届いたとする。指令所の段が 0・工事中なら null
export const REACH = { any: 1, carrier: 2, long: 4, micro: 8 };
// preview：画面用。段 0・工事中でも道だけたどる（効果は段 1 から）
export function ctrlReach(G, t = G.t, { preview = false } = {}) {
  const c = G.ctrl;
  if (!c || (!preview && (c.readyAt > t || !((c.stage || 0) >= 1)))) return null;
  const adj = new Map();
  const add = (a, b, kind, long) => {
    (adj.get(a) || adj.set(a, []).get(a)).push([b, kind, long]);
    (adj.get(b) || adj.set(b, []).get(b)).push([a, kind, long]);
  };
  for (const l of G.lines) if (carrierUp(l, t)) add(l.a, l.b, 'c', false);
  for (const k of G.links || []) if (linkUp(k, t)) add(k.a, k.b, 'm', k.km >= MICRO.longKm);
  const out = {};
  const mark = (v, b) => (out[v] = (out[v] || 0) | b);
  // 幅優先でたどる。avoid：通らない地点、only：この種類の回線だけ
  const walk = (start, avoid = null, only = null) => {
    const seen = new Set([start]);
    const q = [start];
    while (q.length) {
      const v = q.shift();
      for (const [w, kind] of adj.get(v) || []) {
        if (w === avoid || seen.has(w) || (only && kind !== only)) continue;
        seen.add(w);
        q.push(w);
      }
    }
    return seen;
  };
  for (const v of walk(c.site)) mark(v, REACH.any);
  for (const v of walk(c.site, null, 'c')) mark(v, REACH.carrier);
  for (const v of walk(c.site, null, 'm')) mark(v, REACH.micro);
  // 100 km 以上のマイクロ波 (x, y) を通る道：指令所から y を通らずに x へ届き、y から x を通らずに届く地点（行って戻る道は数えない）
  for (const k of G.links || []) {
    if (!linkUp(k, t) || !(k.km >= MICRO.longKm)) continue;
    for (const [x, y] of [[k.a, k.b], [k.b, k.a]]) {
      if (y === c.site || !walk(c.site, y).has(x)) continue;
      for (const v of walk(y, x)) mark(v, REACH.long);
    }
  }
  return out;
}
export const reachOf = (reach, site) => (reach && reach[site]) || 0;
// 設備がつながっているか（bit で通常のつながり REACH.any と段 5 のマイクロ波のみ REACH.micro を共通処理）
function linkedBy(G, kind, x, bit, reach = G.last?.ctrlReach) {
  if (!reach || !x) return false;
  if (kind === 'plant') return !!(reachOf(reach, x.site) & bit);
  if (kind === 'sub') return !!(reachOf(reach, x.town) & bit);
  if (kind === 'line' || kind === 'link') return !!((reachOf(reach, x.a) | reachOf(reach, x.b)) & bit);
  if (kind === 'node') return !!(reachOf(reach, x) & bit);
  return false;
}
export function ctrlLinked(G, kind, x, reach = G.last?.ctrlReach) {
  return linkedBy(G, kind, x, REACH.any, reach);
}
export function ctrlLinked5(G, kind, x, reach = G.last?.ctrlReach) {
  return linkedBy(G, kind, x, REACH.micro, reach);
}
// 届いた道の文（画面）：指令所の町／電力線搬送／マイクロ波
export function linkVia(G, site, reach = G.last?.ctrlReach) {
  const b = reachOf(reach, site);
  if (!(b & REACH.any)) return null;
  if (G.ctrl && site === G.ctrl.site) return '指令所の町';
  return b & REACH.carrier ? '電力線搬送' : 'マイクロ波';
}
// 段 1：つながった発電所・線・変圧器の故障の停止時間 −20%（failures で今の prot に掛ける。つながりは前の 1 時間の分）
export const ctrlDurK = (G, kind, x) => ((G.ctrl?.stage || 0) >= 1 && ctrlLinked(G, kind, x) ? CTRL_DUR_K : 1);

// ---- 保守費（dailyMaint）：指令所とマイクロ波を足し、段 2 のつながった水力を −30% ----
export function ctrlMaintBase(G) {
  let base = (G.ctrl?.cost || 0) + (G.links || []).reduce((a, k) => a + (k.cost || 0), 0);
  if ((G.ctrl?.stage || 0) >= 2 && G.ctrl.readyAt <= G.t) {
    const reach = G.last?.ctrlReach;
    for (const p of G.plants) if (HYDRO_TYPES.includes(p.type) && ctrlLinked(G, 'plant', p, reach)) base -= (p.cost || 0) * (1 - CTRL_HYDRO_MAINT_K);
  }
  return base;
}
export const hydroMaintSave = (G) => {
  if (!((G.ctrl?.stage || 0) >= 2)) return 0;
  const reach = G.last?.ctrlReach;
  const base = G.plants.filter((p) => HYDRO_TYPES.includes(p.type) && ctrlLinked(G, 'plant', p, reach)).reduce((a, p) => a + (p.cost || 0), 0);
  return yenValue(base) * MAINT_RATE * (1 - CTRL_HYDRO_MAINT_K) * (G.maint === 'defer' ? 0.5 : 1);
};

// ---- マイクロ波の回線（G.links）：E5〜、どの 2 地点でも（送電線と別）。長さは 2 点の直線、300 km まで。海を越えてもよい ----
export function quoteLink(G, lc, { a, b }) {
  if (!a || !b || a === b) return { ok: false, why: '2つの地点を選ぶ' };
  if ((G.era || 1) < MICRO.era) return { ok: false, why: 'まだ先の時代の設備（戦後復興から）', era: true };
  for (const id of [a, b]) if (!nodeOpen(G, id)) return { ok: false, why: closedWhy(G, nodeOf(G, id)), closed: true };
  const gc = gateCheck(lc, MICRO.gates);
  if (gc) return gc;
  const tc = techCheck(G, lc, { micro: true }, false);
  if (tc) return tc;
  if ((G.links || []).some((k) => (k.a === a && k.b === b) || (k.a === b && k.b === a))) return { ok: false, why: 'この 2 地点は、もうマイクロ波で結んである' };
  const km = distKm(G, a, b);
  if (km > MICRO.maxKm) return { ok: false, why: `${Math.round(km)} km。マイクロ波の回線は ${MICRO.maxKm} km まで（中継所をつないで延ばすなら、途中の地点で 2 本に分ける）`, km };
  const relays = relaysOf(km);
  const base = Math.round(MICRO.term + MICRO.perKm * km + MICRO.relay * relays);
  const pr = buildPrice(base, MICRO.era, lc, 'micro');
  return { ok: true, ...pr, base, km, relays, hours: Math.round(MICRO.build + MICRO.perKmH * km), proto: false };
}
export function buildLink(G, lc, spec) {
  const q = quoteLink(G, lc, spec);
  if (!q.ok) return q;
  const k = { id: `K${G.nextId++}`, a: spec.a, b: spec.b, km: Math.round(q.km * 10) / 10, relays: q.relays, cost: q.base, proto: false, builtAt: G.t, readyAt: G.t + q.hours, downUntil: 0, divers: false, done: false };
  (G.links ||= []).push(k);
  G.yr.built = (G.yr.built || 0) + 1;
  return { ...q, link: k };
}
// フェージングの起きやすさ（1日あたり）
export function fadeRate(G, lc, k, t = G.t) {
  return FADE.rate * (1 - 0.5 * (lc ? perfNow(G, lc, 'micro') : 0)) * (evOn(G, 'typhoon', t) ? FADE.typhoonK : 1) * (k.divers ? FADE.diversK : 1);
}

// ---- 1 時間ごと（step の failures のあと）：回線の開通・フェージング ----
export function ctrlHour(G, lc, t) {
  for (const k of G.links || []) {
    if (!k.done && k.readyAt <= t) (k.done = true), note(G, `${linkName(G, k)}（${Math.round(k.km)} km）が開通した`);
    if (k.readyAt > t || k.downUntil > t) continue;
    if (rnd(G) >= fadeRate(G, lc, k, t) / 24) continue;
    k.downUntil = t + FADE.hours;
    k.downWhy = 'フェージング';
    const name = linkName(G, k);
    const what = `${name}で受ける電波が弱まり、回線が止まった（フェージング）。`;
    const inc = raise(G, lc, 'fading', { link: k.id, dur: FADE.hours, cost: 0, what, cool: 6 });
    if (!inc) addReport(G, { title: `${name}のフェージング`, what: `${what}${FADE.hours}時間止まる。`, why: FADING_WHY, units: INCIDENTS.fading.units });
    note(G, `${name}でフェージング（${FADE.hours}時間停止）`);
  }
  // 1.15.3 段 5：マイクロ波でつながった火力があるとき、まれに「指令の符号の誤り」
  if (ctrlStage(G, t) >= 5) {
    const reach = ctrlReach(G, t);
    const big = G.plants
      .filter((p) => PLANTS[p.type].ac && PLANTS[p.type].coal && p.type !== 'nuclear' && p.readyAt <= t && p.downUntil <= t && !p.idle && !(p.hold > t) && ctrlLinked5(G, 'plant', p, reach))
      .sort((a, b) => b.kw - a.kw)[0];
    if (big && rnd(G) < badCodeRate(G, lc) / 24) {
      const name = `${nodeOf(G, big.site).name}の${PLANTS[big.type].short}（${fmtKw(big.kw)}）`;
      const what = `${name}へ送った総合自動給電の指令に、符号の誤りが紛れ込んだ。`;
      const inc = raise(G, lc, 'badCode', { plant: big.id, what, cool: 24 });
      if (!inc) addReport(G, { title: '指令の符号の誤り', what: `${what}（問題データがまだないため報告書のみ）`, why: BADCODE_WHY, units: INCIDENTS.badCode.units });
      note(G, `${name}で指令の符号の誤り`);
    }
  }
}

// ---- 搬送の途絶（failures の線の故障で、今の事故の key が null のとき） ----
// その線が全回線止まり、そのせいで指令所から届かなくなった発電所が 1 つ以上あるとき。戻り値：届かなくなった発電所（なければ []）
export function carrierLost(G, l, t) {
  if (!carrierOn(l, t) || lineCircuits(l, t) > 0) return [];
  const prev = G.last?.ctrlReach;
  if (!prev) return [];
  const now = ctrlReach(G, t);
  return G.plants.filter((p) => p.readyAt <= t && (reachOf(prev, p.site) & REACH.any) && !(reachOf(now, p.site) & REACH.any));
}
export const lostNames = (G, ps) => [...new Set(ps.map((p) => nodeOf(G, p.site)?.name || p.site))].slice(0, 3).join('・');

// ---- AFC（段 3）：runNet の周波数の計算のあとに呼ぶ ----
// 網ごとに、需要の読み違いで出た周波数のずれ x を、AFC の発電所（つながった調整池式・ダム）の余裕で戻す。
// 余裕：下がる側は cap − 出力、上がる側は 出力 − 最低出力 の合計 ×（0.5 ＋ 0.5 × 性能 freq）。戻せる量＝ min(余裕, |x|×K)、戻したあとの x＝ x ×（1 − 戻せる量 ÷ (|x|×K)）。
// 負荷遮断・全域停電の判定は戻す前の x のまま（runNet で先に決まっている）。品質の判定と上の帯の周波数は、戻したあとの x
// out：発電機ごとの出力（書き換える）。ups：下がる側でガバナが上げた分（AFC の分だけ戻す）。cut：上がる側で下げた分（AFC の発電所が受け持った分を戻す）
export function applyAfc(G, lc, t, net, res, alive, out, { ups = null, cut = null, reach = null } = {}) {
  if (net.dc || !reach || ctrlStage(G, t) < 3) return;
  const us = alive.filter((u) => AFC_TYPES.includes(u.p.type) && (reachOf(reach, u.p.site) & REACH.any));
  if (!us.length) return;
  const x = res.x || 0;
  const K = res.K || 0;
  const k = 0.5 + 0.5 * perfNow(G, lc, 'freq');
  const low = x < 0;
  const rooms = us.map((u) => Math.max(0, low ? u.cap - (out.get(u.p.id) || 0) : (out.get(u.p.id) || 0) - Math.min(u.min, u.cap)) * k);
  const room = rooms.reduce((a, b) => a + b, 0);
  res.afc = { plants: us.map((u) => u.p.id), room, kw: 0, x0: x };
  const need = Math.abs(x) * K;
  if (!(need > 1e-9) || !(room > 1e-9)) return;
  const amt = Math.min(room, need);
  const frac = amt / need;
  us.forEach((u, i) => {
    const d = (amt * rooms[i]) / room;
    out.set(u.p.id, (out.get(u.p.id) || 0) + (low ? d : -d));
  });
  const afcIds = new Set(us.map((u) => u.p.id));
  if (low && ups) {
    // ガバナが上げた分は、周波数が戻った分だけ元に戻る
    alive.forEach((u, i) => {
      if (afcIds.has(u.p.id) || !(ups[i] > 0)) return;
      out.set(u.p.id, Math.max(0, (out.get(u.p.id) || 0) - ups[i] * frac));
    });
  } else if (!low && cut) {
    // 上がる側：AFC の発電所が下げた分、ほかの発電機の下げ幅を戻す（合計の出力は同じ）
    let back = amt;
    const others = [...cut].filter(([id, c]) => !afcIds.has(id) && c > 0);
    const sumCut = others.reduce((a, [, c]) => a + c, 0);
    if (sumCut > 1e-9) {
      for (const [id, c] of others) {
        const r = Math.min(c, (amt * c) / sumCut);
        out.set(id, (out.get(id) || 0) + r);
        back -= r;
      }
    }
  }
  res.x = x * (1 - frac);
  res.afc.kw = amt;
  res.afc.x = res.x;
}
export const afcText = (a, hz) => (a?.kw > 1e-3 ? `AFC ${fmtKw(a.kw)}（周波数を戻した${Math.abs(a.x || 0) < 0.005 ? `・${(hz || 50).toFixed(1)} Hz` : ''}）` : '');
// AFC を受け持てるか（画面）：つながった調整池式・ダム
export function afcRole(G, p) {
  if (!(AFC_TYPES.includes(p.type) || (p.type === 'pumped' && p.vs)) || ctrlStage(G) < 3) return null;
  return ctrlLinked(G, 'plant', p) ? 'on' : 'off';
}
export const isAfcPlant = (G, p) => afcRole(G, p) === 'on';
// 電力線搬送を付けられる線：66 kV 以上の交流の線
export const lineKvOk = (l) => !LINES[l.kind]?.dc && lineKv(l) >= 66;
