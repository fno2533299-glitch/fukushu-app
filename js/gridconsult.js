// 動く系統の計算（1.18.0）：工場の相談（ポンプ用誘導電動機の設計）と型番・納品効果・期限管理
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う

import { newEconDay, nodeOf, rnd, YEAR_DAYS } from './griddata.js';
import { addReport, note } from './gridevents.js';
import { netHz } from './gridbuild.js';
import { loadKw } from './gridnet.js';
import { hotKw } from './gridhot.js';

// ---- 定数（ゲームの値。正本は 試作/ポンプの相談_試作_v4.html MODEL-BEGIN〜MODEL-END） ----
export const MACH_BASE = { Vl: 200, f0: 50, r1: 0.3, r2: 0.3, x50: 1.2, g0: 0.0075, b50: 0.03 };
export const MACH_SIZES = {
  s37: { kw: 3.7, k: 0.75 },
  s55: { kw: 5.5, k: 1 },
  s75: { kw: 7.5, k: 1.4 },
};
export const MACH_COND = {
  cu: { name: '銅', r2k: 1, cost: 1 },
  al: { name: 'アルミ', r2k: 1.6, cost: 0.85 },
};
export const MACH_START = {
  dol: { name: '直入れ', cost: 0 },
  yd: { name: 'Y-Δ 始動', cost: 20000 },
  inv: { name: 'インバータ', cost: 150000 },
};
export const MACH_POLES = [2, 4, 6];

export const MACH_MAX_ASKS = 2; // 同時に持つ相談の上限
export const MACH_ASK_HOURS = 14 * 24; // 相談の期限（14 日）
export const MACH_MAX_MODELS = 20; // 型番の保存上限（系統ごと）
export const MACH_REP_GAIN = 0.2; // 納めたときの町の信用 +0.2（上限 1）
export const MACH_SPREAD_DAYS = 672; // 1.28.0 評判で同じ町の工場の入れ替えを 1 年（672 日）以内に早める
export const MACH_APP_K = 1.1; // 申し込みの届きやすさ ×1.1（町ごとに 3 件まで）
export const MACH_APP_CAP = 3;
export const MACH_INV_KW_K = 0.8; // インバータ納品で工場の契約電力 ×0.8
export const MACH_E5_ERA = 6; // 高度成長（E5 = era 6）から Y-Δ・インバータ・アルミ・55 A 条件が開く
export const MACH_MIN_ERA = 3; // 大正（E3 = era 3）から工場が登場する
export const MACH_LIFE_YEARS = 5; // ゲームでの電動機寿命（年）。実際は 15 年（日本電機工業会 産 5216 p.4）
export const machLifeHours = () => MACH_LIFE_YEARS * YEAR_DAYS * 24;
export const MACH_EVAL_YEARS = 15; // 自動選定で比べる電気代の年数（15 年）
export const MACH_STD_DESIGN = { P: 4, start: 'dol', cond: 'cu', size: 's55' };

export const MACH_TRIGGERS = {
  app: '新しい工場の接続',
  motor: '始動時の電灯ちらつき',
  factoryPf: '力率の改善',
};

// ポンプと系統の条件（50 Hz / 60 Hz）
export function pumpReq(fNet = 50) {
  const f = fNet === 60 ? 60 : 50;
  return {
    fNet: f,
    nr: f === 60 ? 1728 : 1440,
    Tr: f === 60 ? 23.2 : 28,
    flowTol: 0.05,
    startMax: 55,
    dayH: 12,
    nightH: 12,
    rate: 18,
    throttle: 0.7,
  };
}

// 時代に応じた選択肢と条件（E3〜E4b は直入れ・銅のみで 55 A 条件なし、E5〜 はすべて開放）
export function machEraOpts(era = 6) {
  const e5 = (era || 1) >= MACH_E5_ERA;
  return {
    e5,
    poles: MACH_POLES,
    sizes: Object.keys(MACH_SIZES),
    conds: e5 ? ['cu', 'al'] : ['cu'],
    starts: e5 ? ['dol', 'yd', 'inv'] : ['dol'],
    checkStart: e5,
  };
}

export function normalizeMachDesign(d = {}, era = 6) {
  const opts = machEraOpts(era);
  const P = MACH_POLES.includes(Number(d.P)) ? Number(d.P) : 4;
  const size = MACH_SIZES[d.size] ? d.size : 's55';
  const cond = opts.conds.includes(d.cond) ? d.cond : 'cu';
  const start = opts.starts.includes(d.start) ? d.start : 'dol';
  return { P, size, cond, start };
}

export function machModelId(d) {
  const st = { dol: 'D', yd: 'Y', inv: 'V' }[d.start] || 'D';
  const cd = d.cond === 'al' ? 'A' : 'C';
  return `IM-${d.P}${st}${cd}${MACH_SIZES[d.size].kw}`;
}

export function machParams(d) {
  const k = MACH_SIZES[d.size].k;
  const c = MACH_COND[d.cond];
  return {
    r1: MACH_BASE.r1 / k,
    r2: (MACH_BASE.r2 * c.r2k) / k,
    x50: MACH_BASE.x50 / k,
    g0: MACH_BASE.g0 * k,
    b50: MACH_BASE.b50 * k,
  };
}

export function machCost(d) {
  return Math.round((100000 * Math.pow(MACH_SIZES[d.size].kw / 5.5, 0.8) * MACH_COND[d.cond].cost + MACH_START[d.start].cost) / 1000) * 1000;
}

// V/f 一定（fNet まで比例、fNet 以上は定格電圧）
export const machPhaseV = (f, fNet = 50) => (MACH_BASE.Vl / Math.sqrt(3)) * Math.min(1, f / (fNet === 60 ? 60 : 50));

// L 形等価回路の1相分。kY：Y 結線のとき 1/3、通常 1
export function machMotor(m, s, f, P, kY = 1, fNet = 50) {
  const ss = Math.abs(s) < 1e-6 ? (s < 0 ? -1e-6 : 1e-6) : s;
  const V1 = machPhaseV(f, fNet);
  const x = (m.x50 * f) / MACH_BASE.f0;
  const b0 = (m.b50 * MACH_BASE.f0) / f;
  const zr = m.r1 + m.r2 / ss;
  const z2 = zr * zr + x * x;
  const i2re = (V1 * zr) / z2;
  const i2im = (-V1 * x) / z2;
  const I2 = z2 > 0 ? V1 / Math.sqrt(z2) : 0;
  const i1re = i2re + V1 * m.g0;
  const i1im = i2im - V1 * b0;
  const I1 = Math.hypot(i1re, i1im);
  const w0 = (4 * Math.PI * f) / P;
  const P2 = (3 * I2 * I2 * m.r2) / ss;
  return {
    s,
    f,
    V1,
    I1: I1 * kY,
    I2: I2 * kY,
    pf: I1 > 0 ? i1re / I1 : 0,
    P1: 3 * V1 * i1re * kY,
    P2: P2 * kY,
    P0: (1 - ss) * P2 * kY,
    Pfe: 3 * V1 * V1 * m.g0 * kY,
    Pcu1: 3 * I2 * I2 * m.r1 * kY,
    Pcu2: ss * P2 * kY,
    tau: (P2 / w0) * kY,
    n0: (120 * f) / P,
    n: ((120 * f) / P) * (1 - s),
    x,
    Rp: (m.r2 * (1 - ss)) / ss,
    r2: m.r2,
  };
}

// ポンプのトルク（thr：弁で絞る夜は 0.7）
export function pumpTau(n, thr = 1, fNet = 50) {
  const R = pumpReq(fNet);
  return R.Tr * thr * Math.pow(Math.max(0, n) / R.nr, 2);
}

export const machSlipMax = (m, f) => m.r2 / Math.hypot(m.r1, (m.x50 * f) / MACH_BASE.f0);

// 始動（s = 1）から加速し、最初にポンプとつり合うすべり
export function machEq(m, f, P, thr = 1, fNet = 50) {
  const g = (s) => machMotor(m, s, f, P, 1, fNet).tau - pumpTau(((120 * f) / P) * (1 - s), thr, fNet);
  if (g(1) <= 0) return null;
  let hi = 1;
  let lo = null;
  for (let s = 1; s > 0; s -= 0.002) {
    if (g(s) <= 0) {
      lo = s;
      break;
    }
    hi = s;
  }
  if (lo == null) lo = 1e-6;
  for (let i = 0; i < 80; i++) {
    const c = (lo + hi) / 2;
    if (g(c) > 0) hi = c;
    else lo = c;
  }
  return (lo + hi) / 2;
}

// 定格電流（4 極・系統周波数で定格出力 kW を出すときの一次電流）
export function machRatedI(m, d, fNet = 50) {
  const f = fNet === 60 ? 60 : 50;
  const want = MACH_SIZES[d.size].kw * 1000;
  let lo = 1e-5;
  let hi = machSlipMax(m, f);
  for (let i = 0; i < 80; i++) {
    const c = (lo + hi) / 2;
    if (machMotor(m, c, f, 4, 1, f).P0 < want) lo = c;
    else hi = c;
  }
  return machMotor(m, (lo + hi) / 2, f, 4, 1, f).I1;
}

export const machLineI = (d, r) => (d.start === 'inv' ? Math.max(0, r.P1) / (Math.sqrt(3) * MACH_BASE.Vl * 0.95) : r.I1);

// 始動の準定常計算：電源側の線電流と回転数の変化を返す
export function machStartRun(m, d, fNet = 50, J = 0.12, dt = 0.0005) {
  const fEnd = fNet === 60 ? 60 : 50;
  let w = 0;
  let t = 0;
  let f = d.start === 'inv' ? 3 : fEnd;
  let phase = d.start === 'yd' ? 'Y' : 'D';
  let lastW = 0;
  let steady = 0;
  let still = 0;
  const P = d.P;
  const out = [];
  while (t < 4) {
    if (d.start === 'inv') f = Math.min(fEnd, f + 40 * dt);
    const n0 = (120 * f) / P;
    const n = (w * 60) / (2 * Math.PI);
    const s = (n0 - n) / n0;
    const r = machMotor(m, s, f, P, phase === 'Y' ? 1 / 3 : 1, fEnd);
    const tl = pumpTau(n, 1, fEnd);
    const net = r.tau - (w < 1e-6 && r.tau < tl ? r.tau : tl);
    w = Math.max(0, w + (net / J) * dt);
    if (phase === 'Y') {
      const acc = (w - lastW) / dt;
      if (n >= 0.85 * n0 || (t > 0.3 && acc < 2)) phase = 'D';
    }
    lastW = w;
    const Il = d.start === 'inv' ? Math.max(0, r.P1) / (Math.sqrt(3) * MACH_BASE.Vl * 0.95) : r.I1;
    if (Math.round(t / dt) % 20 === 0) out.push({ t, n, s, f, Il, I1: r.I1, tau: r.tau, phase });
    t += dt;
    if (w < 1e-6) still += dt;
    else still = 0;
    if (still > 0.5) break;
    if (phase === 'D' && t > 0.2 && Math.abs(net) / J < 0.5 && f >= fEnd) {
      steady += dt;
      if (steady > 0.1) break;
    } else steady = 0;
  }
  return out;
}

// 夜の運転点（インバータは回転数半分、それ以外は弁で絞って動力 7 割）
export function machNightPoint(m, d, fNet = 50) {
  const R = pumpReq(fNet);
  const fEnd = R.fNet;
  if (d.start === 'inv') {
    const target = 0.5 * R.nr;
    let lo = 5;
    let hi = fEnd;
    for (let i = 0; i < 60; i++) {
      const f = (lo + hi) / 2;
      const s = machEq(m, f, d.P, 1, fEnd);
      const n = s == null ? 0 : ((120 * f) / d.P) * (1 - s);
      if (n < target) lo = f;
      else hi = f;
    }
    const f = (lo + hi) / 2;
    const s = machEq(m, f, d.P, 1, fEnd);
    return s == null ? null : { ...machMotor(m, s, f, d.P, 1, fEnd), flow: (((120 * f) / d.P) * (1 - s)) / R.nr };
  }
  const s = machEq(m, fEnd, d.P, R.throttle, fEnd);
  return s == null ? null : { ...machMotor(m, s, fEnd, d.P, 1, fEnd), flow: 0.5 };
}

// 構成の評価（era < 6 では始動 55 A 条件を合否に入れない）
export function evaluateMach(rawD, fNet = 50, era = 6) {
  const d = normalizeMachDesign(rawD, era);
  const R = pumpReq(fNet);
  const m = machParams(d);
  const sd = machEq(m, R.fNet, d.P, 1, R.fNet);
  const day = sd == null ? null : machMotor(m, sd, R.fNet, d.P, 1, R.fNet);
  const night = machNightPoint(m, d, R.fNet);
  const run = machStartRun(m, d, R.fNet);
  const peak = run.length ? Math.max(...run.map((p) => p.Il)) : 0;
  const Ir = machRatedI(m, d, R.fNet);
  const flowDay = day ? day.n / R.nr : 0;
  const kwhDay = day && night ? (day.P1 * R.dayH + night.P1 * R.nightH) / 1000 : null;
  const cost = machCost(d);
  const okStart = peak <= R.startMax;
  const checks = [
    {
      key: 'flow',
      name: '昼の流量（全量 ±5%）',
      ok: !!day && Math.abs(flowDay - 1) <= R.flowTol,
      val: day ? `${Math.round(flowDay * 100)}%（${Math.round(day.n)} min⁻¹）` : '回り切らない',
    },
    {
      key: 'night',
      name: '夜の流量を半分に',
      ok: !!night,
      val: night ? (d.start === 'inv' ? `回転数で（${night.f.toFixed(1)} Hz）` : '弁で絞る') : '—',
    },
    ...(machEraOpts(era).checkStart
      ? [{ key: 'start', name: `始動の線電流 ${R.startMax} A 以下`, ok: okStart, val: `最大 ${peak.toFixed(0)} A` }]
      : []),
    {
      key: 'heat',
      name: '過熱しない（昼の電流 ≦ 定格電流）',
      ok: !!day && day.I1 <= Ir,
      val: day ? `${day.I1.toFixed(1)} A／定格 ${Ir.toFixed(1)} A（${Math.round((day.I1 / Ir) * 100)}%）` : '—',
    },
  ];
  return {
    id: machModelId(d),
    d,
    fNet: R.fNet,
    era,
    req: R,
    m,
    day,
    night,
    run,
    peak,
    okStart,
    Ir,
    kwhDay,
    yenDay: kwhDay == null ? null : kwhDay * R.rate,
    cost,
    checks,
    pass: checks.every((c) => c.ok),
    lineDay: day ? machLineI(d, day) : null,
  };
}

// ---- 系統データとの結びつき（G.mach） ----

export function ensureMach(G) {
  if (!G) return null;
  if (!G.mach || typeof G.mach !== 'object') G.mach = {};
  if (!Array.isArray(G.mach.asks)) G.mach.asks = [];
  if (!Array.isArray(G.mach.models)) G.mach.models = [];
  if (typeof G.mach.done !== 'number') G.mach.done = 0;
  if (!G.mach.byTown || typeof G.mach.byTown !== 'object') G.mach.byTown = {};
  if (!Array.isArray(G.mach.expired)) G.mach.expired = [];
  if (typeof G.mach.standard !== 'string') G.mach.standard = null;
  if (!G.mach.trainByTown || typeof G.mach.trainByTown !== 'object') G.mach.trainByTown = {};
  if (!G.mach.lightByTown || typeof G.mach.lightByTown !== 'object') G.mach.lightByTown = {}; // 1.32.0 照明を納めた数
  if (!G.mach.driveByTown || typeof G.mach.driveByTown !== 'object') G.mach.driveByTown = {}; // 1.34.0 抄紙機の駆動を納めた数
  return G.mach;
}

// その町の周波数（50 or 60）
export function townMachHz(G, townId) {
  const h = netHz(G, townId);
  if (h === 50 || h === 60) return h;
  const nh = nodeOf(G, townId)?.hz;
  return (G?.hz || nh) === 60 ? 60 : 50;
}

// 1.29.0 相談の種類：'motor'（工場の電動機）・'train'（電鉄の電車の制御装置）。古い相談は kind なし＝motor
export const askKind = (a) => (a?.kind === 'train' ? 'train' : a?.kind === 'light' ? 'light' : a?.kind === 'drive' ? 'drive' : a?.kind === 'cell' ? 'cell' : a?.kind === 'hot' ? 'hot' : a?.kind === 'lift' ? 'lift' : 'motor'); // 1.70.0 'lift'（ビルのエレベーター）・ // 1.55.0 'hot'（染物工場の湯）・ // 1.53.0 'cell'（肥料工場の電解槽）・ // 1.32.0 'light'（商店街の売り場の照明）・1.34.0 'drive'（製紙工場の抄紙機の駆動）
export function askForTown(G, townId, kind = 'motor') {
  return (G?.mach?.asks || []).find((a) => a.town === townId && askKind(a) === kind) || null;
}

// その町の申し込みの届きやすさ倍率（納めた数で 3 件まで ×1.1）
export function machAppK(G, townId) {
  const n = Math.min(MACH_APP_CAP, (G?.mach?.byTown?.[townId] || 0) + (G?.mach?.trainByTown?.[townId] || 0) + (G?.mach?.lightByTown?.[townId] || 0) + (G?.mach?.driveByTown?.[townId] || 0) + (G?.mach?.cellByTown?.[townId] || 0) + (G?.mach?.hotByTown?.[townId] || 0) + (G?.mach?.liftByTown?.[townId] || 0)); // 1.70.0 エレベーターも・ // 1.55.0 湯も・ // 1.53.0 電解槽も・ // 1.29.0 電鉄・1.32.0 照明・1.34.0 抄紙機の駆動に納めた数も
  return Math.pow(MACH_APP_K, n);
}

// インバータ納品済みなら進相コンデンサと同等に力率 0.95 を効かせる（1.34.0 抄紙機の駆動の V/f・ベクトル制御も）
export function loadHasGoodPf(ld) {
  return !!(ld && (ld.cap || (ld.mach && !ld.mach.auto && ld.mach.start === 'inv') || (ld.drive && !ld.drive.auto && (ld.drive.sys === 'vf' || ld.drive.sys === 'vec'))));
}

// モータちらつき事故の発生率（通常 0.02、Y-Δ 納品 1/3、インバータ納品 0）
export function factoryFlickerProb(ld) {
  if (!ld?.mach || ld.mach.auto) return 0.02;
  if (ld.mach.start === 'inv') return 0;
  if (ld.mach.start === 'yd') return 0.02 / 3;
  return 0.02;
}

// 工場の相談を追加（大正 E3〜、同時 2 件まで、同じ町は 1 件まで）
export function addMachAsk(G, townId, { trigger = 'app', loadId = null } = {}) {
  if (!G || (G.era || 1) < MACH_MIN_ERA || !townId) return null;
  const m = ensureMach(G);
  const cur = m.asks.find((a) => a.town === townId && askKind(a) === 'motor');
  if (cur) return cur;
  if (m.asks.length >= MACH_MAX_ASKS) return null;
  const ask = {
    id: `M${G.nextId++}`,
    town: townId,
    loadId: loadId || null,
    trigger: MACH_TRIGGERS[trigger] ? trigger : 'app',
    at: G.t,
    until: G.t + MACH_ASK_HOURS,
  };
  m.asks.push(ask);
  return ask;
}

// 工場の接続を受けたとき 50% で相談を発生させる
export function maybeAskOnFactory(G, ld) {
  if (!G || !ld || ld.type !== 'factory' || (G.era || 1) < MACH_MIN_ERA) return null;
  const m = ensureMach(G);
  if (m.asks.length >= MACH_MAX_ASKS || askForTown(G, ld.town)) return null;
  if (rnd(G) >= 0.5) return null;
  return addMachAsk(G, ld.town, { trigger: 'app', loadId: ld.id });
}

// 14 日すぎた相談をペナルティなしで終了する
export function expireMachAsks(G) {
  const m = ensureMach(G);
  if (!m || !m.asks.length) return [];
  const keep = [];
  const gone = [];
  for (const a of m.asks) {
    if (a.until <= G.t) gone.push(a);
    else keep.push(a);
  }
  if (!gone.length) return [];
  m.asks = keep;
  for (const a of gone) {
    m.expired.push({ id: a.id, town: a.town, t: G.t });
    note(G, `${nodeOf(G, a.town)?.name || a.town}の相談は、ほかへ回った`);
  }
  if (m.expired.length > 10) m.expired = m.expired.slice(-10);
  return gone;
}

// 工場ごとの使用型番数・標準品数・次の入れ替え時刻を集計する
export function machUsageCounts(G, townId = null) {
  const byModel = {};
  let autoCount = 0;
  let total = 0;
  let nextAt = null;
  for (const ld of G?.loads || []) {
    if (ld.type === 'tram' && ld.train && !ld.train.auto && ld.train.modelId && (!townId || ld.town === townId)) byModel[ld.train.modelId] = (byModel[ld.train.modelId] || 0) + 1; // 1.29.0
    if (ld.type === 'lamp' && ld.light && !ld.light.auto && ld.light.modelId && (!townId || ld.town === townId)) byModel[ld.light.modelId] = (byModel[ld.light.modelId] || 0) + 1; // 1.32.0
    if (ld.type === 'factory' && ld.drive && !ld.drive.auto && ld.drive.modelId && (!townId || ld.town === townId)) byModel[ld.drive.modelId] = (byModel[ld.drive.modelId] || 0) + 1; // 1.34.0
    if (ld.type !== 'factory') continue;
    if (townId && ld.town !== townId) continue;
    total += 1;
    if (ld.mach && !ld.mach.auto && ld.mach.modelId) {
      byModel[ld.mach.modelId] = (byModel[ld.mach.modelId] || 0) + 1;
    } else {
      autoCount += 1;
    }
    if (ld.machNext != null && (nextAt == null || ld.machNext < nextAt)) nextAt = ld.machNext;
  }
  return { byModel, autoCount, total, nextAt };
}

export function isMachAllowedInEra(d, era = 6) {
  if (!d || (era || 1) < MACH_MIN_ERA) return false;
  const opts = machEraOpts(era);
  return opts.poles.includes(Number(d.P)) && !!MACH_SIZES[d.size] && opts.starts.includes(d.start) && opts.conds.includes(d.cond);
}

// 1 つの型番がその時代・その町の周波数で使えるか、および 15 年分の総費用を評価する
export function evalModelForTown(model, fNet = 50, era = 6) {
  if (!model?.d) return { ok: false, reason: 'cond', ev: null, cost15y: Infinity };
  if (!isMachAllowedInEra(model.d, era)) return { ok: false, reason: 'era', ev: null, cost15y: Infinity };
  const ev = evaluateMach(model.d, fNet, era);
  if (!ev.pass || ev.yenDay == null) return { ok: false, reason: 'cond', ev, cost15y: Infinity };
  return { ok: true, reason: '', ev, cost15y: ev.cost + ev.yenDay * 365 * MACH_EVAL_YEARS };
}

// 入れ替え・相談なしの新しい工場で入れる型番を選ぶ（標準 → 15 年費用最小 → 標準品）
export function pickMachForTown(G, townId) {
  const m = ensureMach(G);
  const fNet = townMachHz(G, townId);
  const era = G?.era || 1;
  if (m?.standard) {
    const std = m.models.find((x) => x.id === m.standard);
    if (std) {
      const r = evalModelForTown(std, fNet, era);
      if (r.ok) return { kind: 'standard', model: std, d: std.d, fNet, ev: r.ev, auto: false };
    }
  }
  let best = null;
  for (const mod of m?.models || []) {
    if (mod.kind) continue; // 1.29.0 電車・1.32.0 照明・1.34.0 抄紙機の駆動の型番はポンプに入れない
    const r = evalModelForTown(mod, fNet, era);
    if (!r.ok) continue;
    if (!best || r.cost15y < best.cost15y) best = { kind: 'autoModel', model: mod, d: mod.d, fNet, ev: r.ev, cost15y: r.cost15y, auto: false };
  }
  if (best) return best;
  return { kind: 'default', model: null, d: { ...MACH_STD_DESIGN }, fNet, ev: null, auto: true };
}

export function standardModelWhy(G, townId = null) {
  const m = ensureMach(G);
  if (!m?.standard) return '';
  const std = m.models.find((x) => x.id === m.standard);
  if (!std) return '';
  const era = G?.era || 1;
  if (townId) {
    const fNet = townMachHz(G, townId);
    const r = evalModelForTown(std, fNet, era);
    if (r.ok) return '';
    return r.reason === 'era'
      ? `標準 ${std.id} はいまの時代では選べない構成 → 自動で選ぶ`
      : `標準 ${std.id} はこの町（${fNet} Hz）では条件を満たさない → 自動で選ぶ`;
  }
  if (!isMachAllowedInEra(std.d, era)) return `標準 ${std.id} はいまの時代では選べない構成 → 自動で選ぶ`;
  const fRef = std.fNet || 50;
  if (!evalModelForTown(std, fRef, era).ok) return `標準 ${std.id} は条件を満たさない → 自動で選ぶ`;
  return '';
}

export function setStandardModel(G, modelId) {
  const m = ensureMach(G);
  if (!modelId || m.standard === modelId) {
    m.standard = null;
    return { ok: true, standard: null };
  }
  if (!m.models.some((x) => x.id === modelId && !x.kind)) return { ok: false, why: 'その型番は見つからない' };
  m.standard = modelId;
  return { ok: true, standard: modelId };
}

function machLifeRand(G, ld, salt = 0) {
  let h = ((G?.rng || 1) ^ ((G?.t || 0) * 2654435761) ^ (salt * 1597334677)) | 0;
  const s = `${ld?.id || ''}:${ld?.town || ''}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 2246822519) | 0;
  h = (h + 0x6d2b79f5) | 0;
  let t = Math.imul(h ^ (h >>> 15), 1 | h);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function nextMachLifeHours(G, ld = null) {
  return Math.round(machLifeHours() * (0.8 + 0.4 * machLifeRand(G, ld, 1)));
}

export function initFactoryMachLife(G, ld, { existing = false } = {}) {
  if (!ld || ld.type !== 'factory') return;
  const age = existing ? Math.round(machLifeHours() * machLifeRand(G, ld, 2)) : 0;
  ld.machAt = (G?.t || 0) - age;
  ld.machNext = ld.machAt + nextMachLifeHours(G, ld);
}

// 工場ロードに新しい構成を付け替える（前の構成の効き目を外し、新しい効き目を付ける）
export function applyFactoryMach(G, ld, { modelId = null, d = null, fNet = 50, auto = false, lifeExisting = false } = {}) {
  if (!ld || ld.type !== 'factory') return null;
  ld.kw0 = ld.kw0 ?? ld.kw;
  if (auto || !d) {
    ld.mach = { auto: true, ...MACH_STD_DESIGN, fNet, deliveredAt: G.t };
    ld.kw = ld.kw0;
  } else {
    const id = modelId || machModelId(d);
    ld.mach = { modelId: id, P: d.P, start: d.start, cond: d.cond, size: d.size, fNet, deliveredAt: G.t };
    ld.kw = d.start === 'inv' ? Math.max(1, Math.round(ld.kw0 * MACH_INV_KW_K)) : ld.kw0;
  }
  initFactoryMachLife(G, ld, { existing: lifeExisting });
  return ld.mach;
}

// 相談の来なかった新しい工場に、標準の型番または自動選定で電動機を入れる
export function installOnNewFactory(G, ld) {
  if (!G || !ld || ld.type !== 'factory') return null;
  const pick = pickMachForTown(G, ld.town);
  if (pick.auto) {
    return applyFactoryMach(G, ld, { fNet: pick.fNet, auto: true });
  }
  return applyFactoryMach(G, ld, { modelId: pick.model.id, d: pick.d, fNet: pick.fNet, auto: false });
}

// 毎日の処理：寿命（machNext）を過ぎた工場の電動機を入れ替える（見返りは付かない）
export function replaceExpiredMachs(G) {
  if (!G?.loads?.length) return [];
  ensureMach(G);
  const replaced = [];
  for (const ld of G.loads) {
    if (ld.type !== 'factory') continue;
    if (ld.machAt == null || ld.machNext == null) {
      initFactoryMachLife(G, ld, { existing: true });
      continue;
    }
    if (ld.machNext > G.t) continue;
    const pick = pickMachForTown(G, ld.town);
    const label = pick.auto ? '標準品' : pick.model.id;
    applyFactoryMach(G, ld, { modelId: pick.model?.id || null, d: pick.d, fNet: pick.fNet, auto: pick.auto });
    const tname = nodeOf(G, ld.town)?.name || ld.town;
    note(G, `${tname}の工場の電動機が入れ替わった（${label}）`);
    if (G.yr) {
      G.yr.machReplaced = (G.yr.machReplaced || 0) + 1;
      (G.yr.machByModel ||= {})[label] = (G.yr.machByModel[label] || 0) + 1;
    }
    replaced.push({ loadId: ld.id, town: ld.town, label, auto: pick.auto });
  }
  return replaced;
}

// 型番を残す（最大 20 個、未納品かつ使用 0・標準以外の古いものから入れ替え）
export function saveMachModel(G, rawD, fNet = 50, era = G?.era || 6, { delivered = false } = {}) {
  const m = ensureMach(G);
  const ev = evaluateMach(rawD, fNet, era);
  const item = {
    id: ev.id,
    d: ev.d,
    fNet: ev.fNet,
    era: ev.era,
    pass: ev.pass,
    cost: ev.cost,
    kwhDay: ev.kwhDay,
    yenDay: ev.yenDay,
    delivered: !!delivered,
    savedAt: G.t,
  };
  const idx = m.models.findIndex((x) => x.id === item.id);
  if (idx >= 0) {
    item.delivered = !!(m.models[idx].delivered || delivered);
    m.models[idx] = item;
    return { ok: true, model: item, updated: true };
  }
  if (m.models.length >= MACH_MAX_MODELS) {
    const usage = machUsageCounts(G);
    const rmIdx = m.models.findIndex((x) => !x.delivered && x.id !== m.standard && !(usage.byModel[x.id] > 0));
    if (rmIdx < 0) return { ok: false, why: `型番は ${MACH_MAX_MODELS} 個まで（納めた・標準・使用中の型番は消せない）` };
    m.models.splice(rmIdx, 1);
  }
  m.models.push(item);
  return { ok: true, model: item, updated: false };
}

function findTargetFactory(G, ask) {
  const facs = (G.loads || []).filter((l) => l.town === ask.town && l.type === 'factory');
  if (!facs.length) return null;
  if (ask.loadId) {
    const hit = facs.find((l) => l.id === ask.loadId);
    if (hit) return hit;
  }
  return facs.find((l) => !l.mach || l.mach.auto) || facs[0];
}

// 1.28.0 型番の前倒しの広まり：同じ町のほかの工場（標準品か、納めた型番より 15 年の電気代が高い型番）の次の入れ替えを 1 年以内に早める
export function machSpreadTargets(G, townId, ev, fNet, exceptLd = null) {
  const era = G?.era || 6;
  const mine = ev?.yenDay != null ? ev.yenDay : null;
  const out = [];
  for (const ld of G?.loads || []) {
    if (ld.type !== 'factory' || ld.town !== townId || ld === exceptLd) continue;
    if (ld.mach && !ld.mach.auto && ld.mach.modelId) {
      if (mine == null) continue;
      const cur = (G.mach?.models || []).find((x) => x.id === ld.mach.modelId);
      const r = cur ? evalModelForTown(cur, fNet, era) : null;
      const curYen = r?.ev?.yenDay ?? cur?.yenDay;
      if (curYen == null || !(curYen > mine + 1e-9)) continue;
    }
    out.push(ld);
  }
  return out;
}
export function spreadMachModel(G, townId, ev, fNet, exceptLd = null) {
  const lim = G.t + MACH_SPREAD_DAYS * 24;
  const hit = [];
  for (const ld of machSpreadTargets(G, townId, ev, fNet, exceptLd)) {
    if (ld.machNext != null && ld.machNext <= lim) continue;
    ld.machNext = G.t + Math.max(24, Math.round(MACH_SPREAD_DAYS * 24 * machLifeRand(G, ld, 3)));
    hit.push(ld);
  }
  return hit;
}

// 1.28.0 相談の画面の「見返り」：相談料・評判で入れ替わる工場の数・需給調整契約の調整できる分の増え
export function machRewardPreview(G, askId, ev) {
  const ask = (G?.mach?.asks || []).find((a) => a.id === askId);
  if (!ask) return null;
  const fNet = townMachHz(G, ask.town);
  const ld = findTargetFactory(G, ask);
  const lim = G.t + MACH_SPREAD_DAYS * 24;
  const spread = ev?.pass ? machSpreadTargets(G, ask.town, ev, fNet, ld).filter((x) => !(x.machNext != null && x.machNext <= lim)).length : 0;
  const now = drShare(G, ask.town);
  const drAdd = drOpen(G) ? Math.min(DR_CAP, now + DR_STEP) - now : 0;
  return { fee: Math.round(ev?.cost || 0), spread, drAdd, drOpen: drOpen(G) };
}

// 選んだ設計を工場に納める
export function deliverMach(G, askId, rawD) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const ask = m.asks[idx];
  if (askKind(ask) !== 'motor') return { ok: false, why: askKind(ask) === 'light' ? '商店街の相談は売り場の照明で答える' : askKind(ask) === 'drive' ? '製紙工場の相談は抄紙機の駆動で答える' : askKind(ask) === 'cell' ? '肥料工場の相談は電解槽で答える' : askKind(ask) === 'hot' ? '染物工場の相談は湯の設備で答える' : askKind(ask) === 'lift' ? 'ビルの相談はエレベーターで答える' : '電鉄の相談は電車の制御装置で答える' };
  const fNet = townMachHz(G, ask.town);
  const era = G.era || MACH_MIN_ERA;
  const ev = evaluateMach(rawD, fNet, era);
  if (!ev.pass) return { ok: false, why: '相談の条件をすべて満たす必要がある' };
  const sv = saveMachModel(G, ev.d, fNet, era, { delivered: true });
  if (!sv.ok) return sv;

  m.asks.splice(idx, 1);
  m.done += 1;
  m.byTown[ask.town] = (m.byTown[ask.town] || 0) + 1;

  const fee = Math.round(ev.cost || 0); // 1.28.0 相談料＝納めた電動機の値段
  G.yen = (G.yen || 0) + fee;
  (G.econCur ||= newEconDay()).reward += fee;
  const rep0 = G.rep[ask.town] ?? 1;
  G.rep[ask.town] = Math.min(1, rep0 + MACH_REP_GAIN);
  const repUp = G.rep[ask.town] > rep0 + 1e-9;

  const ld = findTargetFactory(G, ask);
  if (ld) applyFactoryMach(G, ld, { modelId: ev.id, d: ev.d, fNet, auto: false });
  const spread = spreadMachModel(G, ask.town, ev, fNet, ld);
  const drNow = drOpen(G) ? drShare(G, ask.town) : 0;

  const tname = nodeOf(G, ask.town)?.name || ask.town;
  const fxParts = [
    `相談料 +${fee.toLocaleString('ja-JP')} 円（電動機の値段）`,
    repUp ? '町の信用が上がった' : '',
    ev.d.start === 'inv' ? '力率 0.95・契約電力 ×0.8・ちらつきなし' : ev.d.start === 'yd' ? '始動のちらつき 1/3' : '',
    drNow > 0 ? `需給調整契約の調整できる分 ${Math.round(drNow * 100)}%` : '',
  ].filter(Boolean);
  note(G, `${tname}の工場に ${ev.id} を納めた（相談料 +${fee.toLocaleString('ja-JP')} 円）`);
  addReport(G, {
    title: `${tname}の工場に電動機を納めた`,
    what: `型番 ${ev.id}（${ev.d.P}極・${MACH_START[ev.d.start].name}・${MACH_COND[ev.d.cond].name}・${MACH_SIZES[ev.d.size].kw} kW、${fNet} Hz）を納めた。${fxParts.join('／')}。${spread.length ? `評判を聞いて、${tname}の工場 ${spread.length} か所が 1 年以内に入れ替える。` : ''}`,
    units: ['denken3-kikai-U02', 'denken2-kikai-U02', 'machinery-2-U06'],
    ok: true,
  });
  return { ok: true, id: ev.id, fee, town: ask.town, load: ld, ev, spread: spread.length, repUp };
}

// おまかせ：標準品が入り、相談料・信用・系統への効き目はなし
export function deliverMachAuto(G, askId) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const [ask] = m.asks.splice(idx, 1);
  const fNet = townMachHz(G, ask.town);
  const ld = findTargetFactory(G, ask);
  if (ld) applyFactoryMach(G, ld, { fNet, auto: true });
  const tname = nodeOf(G, ask.town)?.name || ask.town;
  note(G, `${tname}の工場はおまかせ（標準品・見返りなし）で済ませた`);
  return { ok: true, town: ask.town, auto: true };
}

// ---- 1.28.0 需給調整契約（高度成長 E5 = era 6 から）。納めた件数 1 件ごとに町の工場の需要の 10%（上限 30%）を「調整できる分」にする。
// 予備力が足りない時間に、その分だけ工場の需要を下げる（負荷遮断より先。停電に数えない・売電なし）。代わりに調整できる分の料金をふだんから 5% 割り引く
// 史実：昭和 40 年代の特約料金制度 → 1979 年に需給調整契約（随時調整契約）。出典 RIETI DP 15-J-053
export const DR_ERA = MACH_E5_ERA;
export const DR_STEP = 0.1;
export const DR_CAP = 0.3;
export const DR_DISC = 0.05;
export const DR_WHY = '需給がひっ迫したとき、電力会社の通告で大口の工場が使う量を抑え、代わりに料金を割り引く契約。昭和 40 年代の特約料金制度に始まり、1979 年に需給調整契約へ名前が変わった（出典 RIETI DP 15-J-053）';
export const DR_RULE = '運転中の発電機の余力が需要 × 予備力の目標に届かない時間に、調整できる分だけ工場の需要を下げる（負荷遮断より先に効く。下げた分は停電に数えず、売電もない）。調整できる分の料金は、ふだんから 5% 割り引く';
export const drOpen = (G) => (G?.era || 1) >= DR_ERA;
export const drShare = (G, town) => Math.min(DR_CAP, DR_STEP * ((G?.mach?.byTown?.[town] || 0) + (G?.mach?.driveByTown?.[town] || 0))); // 1.34.0 抄紙機の駆動も工場なので数える
export const drOn = (G, town) => drOpen(G) && !!G?.dr?.towns?.[town] && drShare(G, town) > 0;
export function townFactoryKw(G, town, t = G?.t || 0) {
  let s = 0;
  for (const ld of G?.loads || []) if (ld.town === town && ld.type === 'factory') s += loadKw(G, ld, t) - (ld.hot ? hotKw(ld, t) : 0); // 1.55.0 湯の分は下げられない
  return s;
}
// 調整できる kW（契約していなくても、契約したらの値）
export const drAbleKw = (G, town, t = G?.t || 0) => drShare(G, town) * townFactoryKw(G, town, t);
export function ensureDr(G) {
  if (!G) return null;
  if (!G.dr || typeof G.dr !== 'object') G.dr = {};
  if (!G.dr.towns || typeof G.dr.towns !== 'object') G.dr.towns = {};
  if (!G.dr.stat || typeof G.dr.stat !== 'object') G.dr.stat = {};
  if (!Array.isArray(G.dr.log)) G.dr.log = [];
  return G.dr;
}
export const drContractTowns = (G) => Object.keys(G?.dr?.towns || {}).filter((n) => drOn(G, n));
export function setDrContract(G, town, on) {
  if (!drOpen(G)) return { ok: false, why: '需給調整契約は高度成長から' };
  if (!(drShare(G, town) > 0)) return { ok: false, why: 'この町の工場に電動機を納めると結べる' };
  const d = ensureDr(G);
  if (on) d.towns[town] = true;
  else delete d.towns[town];
  return { ok: true, on: !!on };
}
// 1 時間ごとの記録（step から）。dr：町 → 下げた kW、disc：町 → 割り引いた円
export function recordDrHour(G, t, dr, disc) {
  const d = ensureDr(G);
  const day = Math.floor(t / 24);
  let lg = d.log[d.log.length - 1];
  if (!lg || lg.d !== day) {
    lg = { d: day, h: 0, kwh: 0, yen: 0 };
    d.log.push(lg);
    if (d.log.length > 14) d.log = d.log.slice(-14);
  }
  let any = false;
  for (const [n, kw] of dr || []) {
    if (!(kw > 1e-6)) continue;
    any = true;
    const st = (d.stat[n] ||= { h: 0, kwh: 0, yen: 0 });
    st.h += 1;
    st.kwh += kw;
    lg.kwh += kw;
  }
  if (any) lg.h += 1;
  for (const [n, y] of disc || []) {
    if (!(y > 0)) continue;
    (d.stat[n] ||= { h: 0, kwh: 0, yen: 0 }).yen += y;
    lg.yen += y;
  }
  if (G.yr) {
    if (any) G.yr.drH = (G.yr.drH || 0) + 1;
    G.yr.drKwh = (G.yr.drKwh || 0) + [...(dr || [])].reduce((a, [, v]) => a + v, 0);
  }
}
export const drDayLog = (G, day) => (G?.dr?.log || []).find((x) => x.d === day) || null;
