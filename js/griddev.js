// 動く系統の開発者モード（1.5.1）。画面に依存しない部分（テストできるように分けた）
// 本番とは別の系統（kv「gridDev」）で動かし、本番の kv「grid」・回答記録・コイン（gachaLog）・称号などには一切書かない
import * as Gm from './grid.js';
import { GRID_SUBJECT } from './logic.js';
import { DEMO_QUESTIONS } from './demoq.js';

export const DEV_KEY = 'gridDev';
// 1.5.3 デモ：問題データなしで動く系統を試す（Gemini のリモートブラウザでのレビュー用）。開発者モードと同じ仕組みで、kv「gridDemo」に保存する
export const DEMO_KEY = 'gridDemo';
// URL に ?demo（?demo=1、?x=1&demo など）が付いていれば、デモから始める
export const wantsDemo = (search) => new URLSearchParams(search || '').has('demo');
// デモの学習の状況の元：何も学習していない状態に、事故の問題の一覧だけ入れる（問題データがなくても事故が起きるように）
export const DEMO_QIDS = [...new Set(Object.values(Gm.INCIDENTS).flatMap((D) => {
  const ids = D.q.map((q) => `${GRID_SUBJECT}-${q}`);
  const has = ids.filter((id) => DEMO_QUESTIONS.some((q) => q.questionId === id));
  return has.length ? has : ids;
}))];
// 1.67.0 デモに入れた問題。問題を入れた事故は、その問題だけを出す（ほかの事故は標準の被害で片づける）
export const demoQuestion = (id) => DEMO_QUESTIONS.find((q) => q.questionId === id) || null;
export const demoBase = () => Gm.blankLearning({ incidentQs: new Set(DEMO_QIDS) });
// デモの事故の問題がないとき：その事故だけを標準の被害で片づける（期限が来たときと同じ扱い）
export function settleIncident(G, id) {
  const i = G.incidents.findIndex((x) => x.id === id);
  if (i < 0) return false;
  const [inc] = G.incidents.splice(i, 1);
  Gm.addReport(G, {
    title: Gm.INCIDENTS[inc.key].title,
    what: `${inc.what || ''}標準の被害で片づいた（デモ）。`,
    ...Gm.incWhy(inc.key),
    units: Gm.INCIDENTS[inc.key].units,
    ...(inc.key === 'motor' && inc.town ? { motorTown: inc.town } : {}),
    ...((inc.key === 'motor' || inc.key === 'factoryPf') && inc.town ? { consultTown: inc.town } : {}),
  });
  return true;
}
export const SPEEDS = [0, 1, 10, 100]; // 一時停止・×1・×10・×100
export const JUMPS = { day: 24, week: 24 * 7, year: 24 * Gm.YEAR_DAYS }; // 1年＝16,128 刻み

export function defaultOpts() {
  return {
    coins: 'unlimited', // unlimited：建てても減らない／limited：開発者モードだけの残高（devCoins）から引く
    devCoins: 0,
    ignoreGates: true, // 学習の条件（gate・設計図）をすべて開く
    ignoreTechs: true, // 1.25.0 技術の研究を無視（すべて研究済みとして扱う）
    perf: null, // 性能の単元の定着の割合（0〜1）。null＝本番の記録のまま
    level: null, // レベル（null＝本番の記録のまま）
    era: null, // 時代 1〜6（null＝レベルから。1.11.0 で高度成長 6 まで）
    mastered: null, // 定着の問題数（null＝本番の記録のまま）
    speed: 1,
  };
}
// 1.6.0：開発者モード・デモも、新しく始めるときは日本列島の東京から
export function newDevState(nowMs, terrain = 'japan', start = null, { demo = false } = {}) {
  const grid = freshGrid(nowMs, terrain, undefined, start);
  if (demo) grid.acRules = true;
  return { v: 1, grid, opts: defaultOpts(), money: [] };
}
// terrain：'japan'（start＝始める町）か、古い島の地形（standard・mountain・coast）
export function freshGrid(nowMs, terrain = 'japan', seed = (nowMs % 2147483647) | 0, start = null) {
  return Gm.newGrid(seed, nowMs, { terrain, start });
}
// kv から読んだ値を整える（古い形・壊れた形でも動くように）
export function normalize(state, nowMs, { demo = false } = {}) {
  if (!state || !state.grid) return newDevState(nowMs, 'japan', null, { demo });
  const grid = Gm.upgrade(state.grid);
  if (demo) grid.acRules = true;
  // 1.41.1 調相設備（コンデンサ・リアクトル）の段 step を Mvar に読み替える（mvar = 変圧器容量 × 0.1 × step）
  for (const s of grid.subs || []) {
    for (const k of ['cap', 're']) {
      const it = s.varDev?.[k];
      if (it && it.mvar == null && it.step != null) (it.mvar = (s.mva || 0) * 0.1 * it.step), delete it.step;
    }
  }
  return { v: 1, grid, opts: { ...defaultOpts(), ...(state.opts || {}) }, money: Array.isArray(state.money) ? state.money : [] };
}

const all = (o, v) => Object.fromEntries(Object.keys(o).map((k) => [k, v]));
// 学習の状況の差し替え：blankLearning を元に、選んだレベル・時代・定着数・性能と、gate・設計図を入れる
// real：本番の記録から計算した学習の状況（事故の問題の一覧 incidentQs はここから受け取る）
export function devLearning(real, opts) {
  const level = Math.max(1, Math.round(opts.level ?? real.level));
  const mastered = Math.max(0, Math.round(opts.mastered ?? real.mastered));
  const era = Math.min(Gm.MAX_ERA, Math.max(1, opts.era ?? Gm.eraOf(level)));
  return Gm.blankLearning({
    level,
    era,
    devEra: opts.era != null ? era : null,
    mastered,
    dmax: Gm.dmaxOf(level, mastered, era), // 1.10.0 時代の倍率（ERA_K）も
    gate: opts.ignoreGates ? all(Gm.GATES, true) : { ...real.gate },
    gateM: opts.ignoreGates ? all(Gm.GATES, true) : { ...(real.gateM || all(Gm.GATES, false)) },
    blueprint: opts.ignoreGates ? all(Gm.BLUEPRINTS, true) : { ...real.blueprint },
    perf: opts.perf != null ? all(Gm.PERF, Math.min(1, Math.max(0, opts.perf))) : { ...real.perf },
    allTechs: opts.ignoreTechs ?? true,
    incidentQs: real.incidentQs,
    ...(real.tables ? { tables: real.tables } : {}),
  });
}

// 1刻みずつ進める（開いている間と同じ扱い：期限の来た事故は標準の被害で片づく）。money：1日の収益の内訳の記録（直近24刻み）
export function advance(G, lc, n, money = null) {
  if (lc.devEra != null && lc.devEra !== G.era) {
    G.era = lc.devEra;
    (G.eraTechs ||= {})[G.era] = Gm.techsOfEraReq(G.era).map((t) => t.id);
  } else if (lc.era < G.era) {
    G.era = lc.era; // 開発者モードでは時代を戻せる
  }
  Gm.applyLearning(G, lc);
  if (lc.allTechs && G.era >= 6 && !G.tech?.dss) (G.tech ||= {}).dss = { t: G.t, migrated: true }; // 1.51.0 「研究を無視」のときは毎日の起動停止も使える
  if (lc.allTechs && G.era >= 6 && !G.tech?.nightP) (G.tech ||= {}).nightP = { t: G.t, migrated: true }; // 1.59.0 深夜電力も
  for (const [w, e] of [['acsr', 3], ['ofcable', 4], ['tacsr', 6], ['gcb', 6], ['gcb63', 6]]) if (lc.allTechs && G.era >= e && !G.tech?.[w]) (G.tech ||= {})[w] = { t: G.t, migrated: true }; // 1.60.0 電線も
  if (lc.allTechs && G.era >= 7 && !G.tech?.dayHeat) (G.tech ||= {}).dayHeat = { t: G.t, migrated: true };
  if (lc.allTechs && G.era >= 7 && !G.tech?.gfm) (G.tech ||= {}).gfm = { t: G.t, migrated: true }; // 1.57.0 グリッドフォーミングも
  for (let i = 0; i < n; i++) {
    const a = G.acc;
    const b = { rev: a.rev + (a.surplus || 0), fuel: a.fuel, maint: a.maint, repair: a.repair, loan: a.loan };
    const t = G.t;
    Gm.step(G, lc);
    Gm.expireIncidents(G);
    if (money) {
      const c = G.acc; // takeSummary で空になっていても、差を取れば1刻み分になる
      money.push({ t, rev: c.rev + (c.surplus || 0) - b.rev, fuel: c.fuel - b.fuel, maint: c.maint - b.maint, repair: c.repair - b.repair, loan: c.loan - b.loan });
      if (money.length > 24) money.splice(0, money.length - 24);
    }
  }
  return n;
}
// 長く進める（1年など）：区切りごとに一息ついて、進み具合を知らせる。cancel() が true を返したら止める
export async function run(G, lc, n, { chunk = 400, onProgress, money, cancel } = {}) {
  let done = 0;
  while (done < n) {
    if (cancel?.()) break;
    const k = Math.min(chunk, n - done);
    advance(G, lc, k, money);
    done += k;
    onProgress?.(done, n);
    await new Promise((r) => setTimeout(r, 0));
  }
  return done;
}
// 現実の時刻に合わせて進める刻みの数（速さ ×1 で本番と同じ。一時停止なら進めない）
export function dueSteps(G, nowMs, speed) {
  if (!(speed > 0)) {
    G.realAt = nowMs;
    return 0;
  }
  const per = Gm.HOUR_MS / speed;
  let n = Math.floor((nowMs - G.realAt) / per);
  if (n <= 0) return 0;
  if (n > Gm.MAX_CATCHUP) {
    n = Gm.MAX_CATCHUP;
    G.realAt = nowMs;
  } else G.realAt += n * per;
  return n;
}

// 1日の収益の内訳（直近24刻み）
export function moneyDay(money) {
  const s = { hours: money.length, rev: 0, fuel: 0, maint: 0, repair: 0, loan: 0 };
  for (const m of money) for (const k of ['rev', 'fuel', 'maint', 'repair', 'loan']) s[k] += m[k];
  s.profit = s.rev - s.fuel - s.maint - s.repair - s.loan;
  return s;
}

// ---- 1.15.4 収益（円）と借入れ（デモ・開発者モードの操作だけ。渡された系統だけを変える）----
export function setYen(G, v) {
  const y = Math.round(Number(v));
  if (!Number.isFinite(y)) return false;
  G.yen = y;
  return true;
}
// 借入れと経営再建を解く：借入れの残り・返す期限・経営再建・赤字の時間を 0 に。収益がマイナスなら 0 に
export function clearDebt(G) {
  G.debt = 0;
  G.loanUntil = 0;
  G.bond = { items: [], left: 0 };
  G.rebuild = false;
  G.negHours = 0;
  if (!(G.yen >= 0)) G.yen = 0;
}
export const yenState = (G) => ({ yen: G.yen || 0, debt: G.debt || 0, rebuild: !!G.rebuild, loan: (G.loanUntil || 0) > G.t });

// ---- 事故・出来事をすぐ起こす ----
// 事故の対象（発電所・線・変電所・町）を選ぶ。故障の事故は、本当に止めて標準の被害を入れる（ふだんの故障と同じ形）
const LINE_KEYS = { salt: 'coast', gallop: 'snow', lightning: 'thunder', backFlash: 'thunder', arc: null, lineOver: null };
const PLANT_KEYS = ['parallelIn', 'genTrip', 'genShort'];
const SUB_KEYS = ['trLoss', 'trParallel', 'trShare'];
const TOWN_KEYS = ['dcDrop', 'factoryPf', 'motor', 'catenary'];
// tag：事故の文に添える呼び名（開発者モード／デモ）
// 1.10.2 デモ・開発者モードで事故をすぐ起こしたときの修理費も、直近24刻みの収益内訳（money）に載せる
export function addMoneyRepair(money, t, cost) {
  if (!money || !cost) return;
  if (money.length && money[money.length - 1].t === t) money[money.length - 1].repair += cost;
  else {
    money.push({ t, rev: 0, fuel: 0, maint: 0, repair: cost, loan: 0 });
    if (money.length > 24) money.splice(0, money.length - 24);
  }
}
export function triggerIncident(G, lc, key, tag = '開発者モード', money = null) {
  if (!Gm.INCIDENTS[key]) return { ok: false, why: '事故の種類がない' };
  if (key === 'drought') {
    const e = Gm.evOn(G, 'drought');
    if (!e) {
      G.cool.drought = 0;
      Gm.startEvent(G, lc, 'drought'); // 水力があれば、渇水の事故も一緒に起きる
    }
    if (!G.incidents.some((i) => i.key === 'drought')) {
      G.cool.drought = 0;
      Gm.raise(G, lc, 'drought', { what: '渇水で水力の出力が 4 割まで落ちた。', cool: 1 });
    }
    return done(G, key);
  }
  const t = G.t;
  const info = { cool: 1 };
  if (key in LINE_KEYS) {
    const hz = LINE_KEYS[key];
    const lines = G.lines.filter((l) => l.readyAt <= t && Gm.lineCircuits(l, t) > 0);
    // 1.67.3 過負荷のほか（雷・塩害・雪・地絡のアーク）は、交流で、空中を通る所のある線だけ
    const fit = key === 'lineOver' ? lines : lines.filter((x) => !Gm.LINES[x.kind].dc && !Gm.ugAll(x));
    if (lines.length && !fit.length) return { ok: false, why: `「${Gm.INCIDENTS[key].title}」は、交流の架空線（3.3 kV 以上）で起きる事故。交流の線を引くと起こせる` };
    const l = fit.find((x) => hz && x.hazards.includes(hz)) || fit[0];
    if (l) {
      info.line = l.id;
      const name = Gm.lineName(G, l);
      if (key === 'lineOver') info.what = `${name}の使用率が 120% を超えた（${tag}）。`;
      else {
        const dur = 24;
        const cost = Gm.repairCost(l);
        const circuit = Gm.lineCircuits(l, t) >= 2;
        if (circuit) l.c1Until = t + dur;
        else l.downUntil = t + dur;
        Gm.recordRepair(G, cost);
        addMoneyRepair(money, t, cost);
        Object.assign(info, { dur, cost, circuit, what: `${name}が止まった（${tag}。${circuit ? '1回線' : '全回線'}）。` });
      }
    }
  } else if (PLANT_KEYS.includes(key)) {
    const p = G.plants.find((x) => Gm.PLANTS[x.type].ac && x.readyAt <= t && x.downUntil <= t) || G.plants.find((x) => x.readyAt <= t);
    if (p) {
      info.plant = p.id;
      const name = `${Gm.nodeOf(G, p.site).name}の${Gm.PLANTS[p.type].short}（${Gm.fmtKw(p.kw)}）`;
      if (key === 'parallelIn') info.what = `${name}を、系統に並列投入する（${tag}）。`;
      else {
        const dur = 48;
        const cost = Gm.repairCost(p);
        p.on = false;
        p.onAt = null;
        p.downUntil = t + dur;
        Gm.recordRepair(G, cost);
        addMoneyRepair(money, t, cost);
        Object.assign(info, { dur, cost, what: `${name}が故障で止まった（${tag}）。` });
      }
    }
  } else if (SUB_KEYS.includes(key)) {
    const s = G.subs[0];
    if (s) Object.assign(info, { sub: s.id, what: `${Gm.nodeOf(G, s.town).name}の変電所から報告が来た（${tag}）。` });
  } else if (key === 'arcBack') {
    const f = (G.fcs || []).find((x) => x.type === 'fcMercury' && x.readyAt <= t && x.downUntil <= t);
    const c = !f ? (G.convs || []).find((x) => x.type === 'mercury' && x.readyAt <= t && x.downUntil <= t) : null;
    if (f) {
      const dur = 12;
      const cost = Gm.repairCost(f);
      f.downUntil = t + dur;
      Gm.recordRepair(G, cost);
      addMoneyRepair(money, t, cost);
      Object.assign(info, { fc: f.id, dur, cost, what: `${Gm.nodeOf(G, f.site).name}の${Gm.FCS[f.type].short}（${Gm.fmtKw(f.kw)}）で逆弧が起き、保護で止まった（${tag}）。` });
    } else if (c) {
      const dur = 6;
      const cost = Gm.repairCost(c);
      c.downUntil = t + dur;
      Gm.recordRepair(G, cost);
      addMoneyRepair(money, t, cost);
      Object.assign(info, { conv: c.id, town: c.town, dur, cost, what: `${Gm.nodeOf(G, c.town).name}の${Gm.CONVS[c.type].short}（${Gm.fmtKw(c.kw)}）で逆弧が起き、保護で止まった（${tag}）。` });
    } else {
      info.what = `水銀整流器で逆弧が起き、保護で止まった（${tag}）。`;
    }
  } else if (key === 'commFail') {
    const f = (G.fcs || []).find((x) => x.readyAt <= t && x.downUntil <= t);
    const h = !f ? (G.hvdcs || []).find((x) => x.readyAt <= t && x.downUntil <= t) : null;
    if (f) {
      f.downUntil = t + 1;
      f.downWhy = '転流失敗';
      Object.assign(info, { fc: f.id, dur: 1, cost: 0, what: `交流の電圧低下で、${Gm.nodeOf(G, f.site).name}の${Gm.FCS[f.type].short}で転流失敗が起きた（${tag}）。` });
    } else if (h) {
      h.downUntil = t + 1;
      h.downWhy = '転流失敗';
      Object.assign(info, { hvdc: h.id, dur: 1, cost: 0, what: `交流の電圧低下で、${Gm.hvdcName(G, h)}で転流失敗が起きた（${tag}）。` });
    } else {
      info.what = `交流の電圧低下で他励式の変換器が転流失敗した（${tag}）。`;
    }
  } else if (key === 'cableCut') {
    const l = G.lines.find((x) => x.cableKm > 0 && !x.hzTrip && x.readyAt <= t && Gm.lineCircuits(x, t) > 0);
    const h = !l ? (G.hvdcs || []).find((x) => x.cableKm > 0 && x.readyAt <= t && x.downUntil <= t) : null;
    const dur = 24 * Gm.CABLE_CUT_DAYS;
    if (l) {
      const cost = Gm.cableRepairCost(l, false);
      const cDownId = `D${G.nextId++}`;
      (l.cDown ||= []).push({ id: cDownId, until: t + dur, cause: 'anchor' });
      l.downCause = 'anchor';
      Gm.recordRepair(G, cost);
      addMoneyRepair(money, t, cost);
      const rem = Gm.lineCircuits(l, t);
      Object.assign(info, { line: l.id, cDownId, dur, cost, what: `${Gm.lineName(G, l)}の海底ケーブルが船の錨や漁具で傷つき、${rem > 0 ? `1回線が止まった（${tag}・残りの${rem}回線で送電中）` : `止まった（${tag}）`}。` });
    } else if (h) {
      const cost = Gm.cableRepairCost(h, true);
      h.downUntil = t + dur;
      h.downWhy = '海底ケーブル損傷';
      Gm.recordRepair(G, cost);
      addMoneyRepair(money, t, cost);
      Object.assign(info, { hvdc: h.id, dur, cost, what: `${Gm.hvdcName(G, h)}の海底ケーブルが船の錨や漁具で傷つき、止まった（${tag}）。` });
    } else {
      info.what = `海底ケーブルが船の錨や漁具で傷つき、止まった（${tag}）。`;
    }
  } else if (key === 'carrierDown') {
    // 1.15.0 搬送の途絶：電力線搬送の付いた線（なければ動いている線）を全回線止める
    const ls = G.lines.filter((x) => x.readyAt <= t && !x.hzTrip && Gm.lineCircuits(x, t) > 0 && !Gm.LINES[x.kind].dc);
    const l = ls.find((x) => Gm.carrierOn(x, t)) || ls[0];
    if (l) {
      const dur = 24;
      const cost = Gm.repairCost(l);
      l.downUntil = t + dur;
      Gm.recordRepair(G, cost);
      addMoneyRepair(money, t, cost);
      Object.assign(info, { line: l.id, dur, cost, circuit: false, what: `${Gm.lineName(G, l)}が止まり、電力線搬送も途切れた（${tag}）。` });
    } else info.what = `送電線が止まり、電力線搬送も途切れた（${tag}）。`;
  } else if (key === 'fading') {
    // 1.15.0 フェージング：マイクロ波の回線を 12 時間止める
    const k = (G.links || []).find((x) => x.readyAt <= t && !(x.downUntil > t));
    if (k) {
      k.downUntil = t + Gm.FADE.hours;
      k.downWhy = 'フェージング';
      Object.assign(info, { link: k.id, dur: Gm.FADE.hours, cost: 0, what: `${Gm.linkName(G, k)}で受ける電波が弱まり、回線が止まった（${tag}）。` });
    } else info.what = `マイクロ波の回線で受ける電波が弱まり、止まった（${tag}）。`;
  } else if (key === 'badCode') {
    // 1.15.3 符号の誤り：段 5 のマイクロ波でつながった最大の火力（なければ交流火力）
    const reach = Gm.ctrlReach(G, t);
    const ps = G.plants.filter((x) => Gm.PLANTS[x.type].ac && Gm.PLANTS[x.type].coal && x.type !== 'nuclear' && x.readyAt <= t).sort((a, b) => b.kw - a.kw);
    const p = ps.find((x) => Gm.ctrlLinked5(G, 'plant', x, reach)) || ps[0];
    if (p) {
      Object.assign(info, { plant: p.id, what: `${Gm.nodeOf(G, p.site).name}の${Gm.PLANTS[p.type].short}（${Gm.fmtKw(p.kw)}）へ送った総合自動給電の指令に、符号の誤りが紛れ込んだ（${tag}）。` });
    } else info.what = `総合自動給電の指令に、符号の誤りが紛れ込んだ（${tag}）。`;
  } else if (key === 'cbFail') {
    // 1.63.0 遮断器で切れなかった：66 kV 以上の線（なければ問題だけ）
    const l = G.lines.find((x) => Gm.cbLine(x) && !x.hzTrip && x.readyAt <= t && Gm.lineCircuits(x, t) > 0);
    if (l) {
      const cost = Gm.repairCost(l);
      l.downUntil = t + Gm.CB_BROKEN_H;
      l.downCause = 'cb';
      Gm.recordRepair(G, cost);
      addMoneyRepair(money, t, cost);
      Object.assign(info, { line: l.id, dur: Gm.CB_BROKEN_H, cost, what: `${Gm.lineName(G, l)}の事故を遮断器で切れなかった（${tag}）。` });
    }
  } else if (key === 'swing') {
    // 1.64.0 線の事故で脱調：出力のいちばん大きい発電所の発電機が全部止まる
    const l = G.lines.find((x) => Gm.cbLine(x) && !x.hzTrip && x.readyAt <= t && Gm.lineCircuits(x, t) > 0);
    const top = G.plants.filter((p) => Gm.plantH(p) && p.readyAt <= t && !(p.downUntil > t)).sort((a, b) => (G.last?.plants?.[b.id] || 0) - (G.last?.plants?.[a.id] || 0))[0];
    if (top) {
      const ps = G.plants.filter((p) => p.site === top.site && Gm.plantH(p) && p.readyAt <= t && !(p.downUntil > t));
      for (const p of ps) Object.assign(p, { on: false, onAt: null, offAt: null, downUntil: t + Gm.OOS_H, downWhy: '脱調' });
      Object.assign(info, { ...(l ? { line: l.id } : {}), plants: ps.map((p) => p.id), dur: Gm.OOS_H, cost: 0, what: `${l ? `${Gm.lineName(G, l)}の事故で、` : ''}${Gm.nodeOf(G, top.site).name}の ${ps.length} 台が脱調した（${tag}）。` });
    }
  } else if (key in Gm.VF_INCIDENTS) {
    // 1.62.0 電圧と周波数：需要のいちばん大きい町と、その町のある網
    const town = [...new Set(G.loads.map((l) => l.town))].sort((a, b) => (G.last?.towns?.[b]?.demand || 0) - (G.last?.towns?.[a]?.demand || 0))[0] || Gm.startId(G) || 'T1';
    const seen = new Set([town]);
    for (const n of seen) for (const l of G.lines) if (l.a === n || l.b === n) seen.add(l.a === n ? l.b : l.a);
    Object.assign(info, { town, net: [...seen].sort()[0], what: `${Gm.nodeOf(G, town).name}の網で起きた（${tag}）。` });
  } else if (TOWN_KEYS.includes(key)) {
    const tramTown = key === 'catenary' ? G.loads.find((l) => l.type === 'tram')?.town : null;
    const town = tramTown || G.loads[0]?.town || Gm.startId(G) || 'T1';
    if (key === 'catenary') {
      (G.tramDown ||= {})[town] = t + 24;
      Object.assign(info, { town, what: `${Gm.nodeOf(G, town).name}の電鉄で、架線が垂れ下がり電車の集電装置と車体の間で短絡してアークが出た（${tag}）。` });
    } else Object.assign(info, { town, what: `${Gm.nodeOf(G, town).name}で起きた（${tag}）。` });
  }
  info.what ||= `${tag}で起こした。`;
  G.cool[key] = 0;
  const inc = Gm.raise(G, lc, key, info);
  if (!inc) return { ok: false, why: '事故の問題（系統の事故.json）が読み込まれていない' };
  return { ok: true, inc };
}
const done = (G, key) => ({ ok: true, inc: G.incidents.find((i) => i.key === key) || null });
export function triggerEvent(G, lc, key) {
  if (!Gm.EVENTS[key]) return { ok: false, why: '出来事の種類がない' };
  const e = Gm.evOn(G, key);
  if (e) return { ok: false, why: `${Gm.EVENTS[key].name}は、もう起きている` };
  Gm.startEvent(G, lc, key);
  return { ok: true };
}

// ---- 1.8.0 史実モードと自由モード：本番の系統は2つ（kv「grid」＝史実、kv「gridFree」＝自由）。いま遊んでいるほうは kv「gridMode」 ----
// アプリの状態：S.grid＝いまのモードの系統、S.gridOther＝もう一方（自由モードをまだ始めていなければ null）、S.gridMode
export const MODE_KEY = 'gridMode';
export const FREE_KEY = 'gridFree';
export const gridKey = (mode) => (mode === 'free' ? FREE_KEY : 'grid');
// 読み込んだ kv から、いまのモードと2つの系統を決める。mode がない・自由モードの系統がないときは史実モード
export function pickModes({ grid = null, gridFree = null, gridMode = null } = {}, upgrade = Gm.upgrade) {
  const hist = upgrade(grid || null);
  const free = upgrade(gridFree || null);
  if (hist) hist.mode = 'history';
  if (free) free.mode = 'free';
  const mode = gridMode === 'free' && free ? 'free' : 'history';
  return mode === 'free' ? { mode, grid: free, other: hist } : { mode, grid: hist, other: free };
}
// 性能の上乗せの最大値を2つの系統でそろえる（大きいほう）
export function sharePerf(a, b) {
  if (!a || !b) return;
  const m = Gm.maxPerf(a.perfMax, b.perfMax);
  a.perfMax = { ...m };
  b.perfMax = { ...m };
}
// 切り替え：いまの系統を S.gridOther に回し、もう一方を S.grid に。もう一方がなければ make() で作る（make がなければ null）
export function swapMode(S, mode, make = null) {
  mode = mode === 'free' ? 'free' : 'history';
  if ((S.gridMode || 'history') === mode) return false;
  let next = S.gridOther;
  if (!next) {
    if (!make) return null;
    next = make();
    next.mode = mode;
  }
  sharePerf(S.grid, next);
  S.gridOther = S.grid;
  S.grid = next;
  S.gridMode = mode;
  return true;
}
// 両方の系統とモードを保存する（切り替えたとき）
export async function saveModes(db, S) {
  const mode = S.gridMode || 'history';
  if (S.grid) await db.putKV(gridKey(mode), S.grid);
  if (S.gridOther) await db.putKV(gridKey(mode === 'free' ? 'history' : 'free'), S.gridOther);
  await db.putKV(MODE_KEY, mode);
}
// バックアップに入れる分：史実の系統（grid）・自由の系統（gridFree）・いまのモード（gridMode）
export function backupGrids(S) {
  const free = S.gridMode === 'free';
  return { grid: (free ? S.gridOther : S.grid) || null, gridFree: (free ? S.grid : S.gridOther) || null, gridMode: S.gridMode || 'history' };
}

// ---- 書き込み先（本番／開発者モード）。画面からの書き込みはすべてここを通す ----
// db：putKV・saveAnswer・put を持つもの。S：アプリの状態（S.grid・S.gacha・S.logs など）。dev：{ on, state, key }
// key：別の系統を保存する kv の名前（開発者モード「gridDev」、1.5.2 のチュートリアルの練習の島「gridTutorial」）
export function makeStore(db, S, dev) {
  const key = () => dev.key || DEV_KEY;
  return {
    grid: () => (dev.on ? dev.state.grid : S.grid),
    setGrid: (g) => (dev.on ? (dev.state.grid = g) : (S.grid = g)),
    // 1.8.0：本番は、いまのモードの系統（史実 kv「grid」／自由 kv「gridFree」）。性能の最大値はもう一方とそろえる
    save: () => {
      if (dev.on) return db.putKV(key(), dev.state);
      if (S.grid && S.gridOther) S.grid.perfMax = Gm.maxPerf(S.grid.perfMax, S.gridOther.perfMax);
      return db.putKV(gridKey(S.gridMode), S.grid);
    },
    // コインの残高。開発者モードでは本番のコインを使わない
    balance: (real) => (!dev.on ? real : dev.state.opts.coins === 'unlimited' ? Infinity : dev.state.opts.devCoins),
    async spend(coins, what, entry) {
      if (dev.on) {
        if (dev.state.opts.coins !== 'unlimited') dev.state.opts.devCoins = Math.max(0, dev.state.opts.devCoins - coins);
        return db.putKV(key(), dev.state);
      }
      // 1.8.0 財布は1つ（両モード共通）。台帳の行に mode（どちらのモードで建てたか）
      S.gacha.push({ ...entry, kind: 'grid', cardId: null, paid: 'coin', coins, what, mode: Gm.modeOf(S.grid) });
      return db.putKV('gachaLog', S.gacha);
    },
    // 事故の問題の回答：開発者モードでは回答記録・復習状態・セッションに残さない（正誤だけをゲームに反映する）
    async answer({ log, state, session }) {
      if (dev.on) return false;
      S.logs.push(log);
      S.states[log.questionId] = state;
      await db.saveAnswer(log, state);
      await db.put('sessions', session);
      return true;
    },
  };
}
