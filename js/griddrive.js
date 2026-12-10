// 動く系統の計算（1.34.0）：工場のベクトル制御（製紙工場の抄紙機の区画の駆動の相談）と型番・納品効果・寿命
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 数値はゲームの値。検算 試作/検算/検算_工場のベクトル制御_v1.mjs（全 7 通り。detune・dip はそのまま移した）。内容決め 試作/工場のベクトル制御_内容決め.md
// 史実：電気学会「でんきの礎」第 9 回（1979 年 東芝が製紙プラント 500 kW・安川電機が製鉄プラントにすべり周波数形ベクトル制御を適用）、
//       日立評論 1966 年 10 月「圧延設備におけるサイリスタ応用」（サイリスタレオナードの力率は 6 相で 80% 前後）

import { LOADS, newEconDay, nodeOf, rnd, YEAR_DAYS } from './griddata.js';
import { addReport, note } from './gridevents.js';
import { askKind, ensureMach, MACH_ASK_HOURS, MACH_EVAL_YEARS, MACH_MAX_ASKS, MACH_MAX_MODELS, MACH_REP_GAIN, machUsageCounts } from './gridconsult.js';
import { techDone } from './gridtech.js';

export const DRIVE_ERA = 6; // 高度成長（era 6）から相談が来る
export const DRIVE_TECH = 'vector'; // 研究「ベクトル制御（誘導電動機）」の後にベクトル制御が選べる
export const DRIVE_P = {
  TM: 2.0, // 機械の時定数 J·ω_r/T_r [s]（抄紙機の区画＋ロール）
  dT: 0.5, // 紙を通したときの負荷の急な増え 0.5 pu
  KpMax: 25, // 速度の制御の比例ゲインの上限（ロールと歯車のねじれ）
  r2hot: 1.3, // 温まった二次抵抗（20→100 ℃ くらい。1.3 倍）
  idq: 2.5, // 定格でのトルク分電流 ÷ 磁束分電流 i_δ1/i_γ1
};
export const DRIVE_DIP_MAX = 0.02; // 落ち込みの条件 2%
export const DRIVE_ACC = 0.001; // 速さの精度 ±0.1%
export const DRIVE_TENSION = 0.05; // 張力（トルク）の誤差 ±5%
export const DRIVE_TERR_OK = 0.02; // 直流・補償あり・直接形の残りの誤差 2%
export const DRIVE_SYS = {
  dc: {
    name: '直流電動機＋サイリスタレオナード', short: '直流', code: 'DC', cost: 8000000, upkeep: 300000, pf: 0.8, tauT: 0.02, droop: 0.03, torque: true, sensor: '速度発電機',
    text: '直流：界磁と電機子電流でトルクを分けて決められ、速さもトルクも細かく制御できる。整流子とブラシの手入れで年に何度か止める。サイリスタの変換器は力率が 80% 前後で、電流がひずむ',
  },
  vf: {
    name: '誘導電動機＋V/f インバータ', short: 'V/f', code: 'VF', cost: 5000000, upkeep: 50000, pf: 0.95, tauT: 0.3, droop: 0.02, torque: false, sensor: 'パルス発電機 PG',
    text: 'V/f：電圧と周波数の比を一定にして回すだけなので簡単で安い。トルクは二次回路の遅れのあとでしか出ず、速い変化についていけない',
  },
  vec: {
    name: '誘導電動機＋ベクトル制御', short: 'ベクトル', code: 'VC', cost: 9000000, upkeep: 50000, pf: 0.95, tauT: 0.01, droop: 0.02, torque: true, sensor: 'パルス発電機 PG',
    text: 'ベクトル制御：電流を磁束分 i_γ1 とトルク分 i_δ1 に分けて別々に決め、誘導電動機を直流電動機のように使う。1979 年に日本で製紙・製鉄の工場で初めて動いた',
  },
};
export const DRIVE_SENSOR_COST = 300000; // 速度発電機・パルス発電機 PG
export const DRIVE_PHASE = {
  ind: { name: '間接形（すべり周波数から計算）', short: '間接形', code: 'I', cost: 0, upkeep: 0, text: '間接形：すべり周波数 ω_st* = r₂M/L₂ · i_δ1*/φ₂* を計算し、回転の速さ ω_m に足して積分した角度を磁束の向きにする。センサは要らないが、二次抵抗 r₂ を使う' },
  indc: { name: '間接形＋二次抵抗の温度補償', short: '間接形＋補償', code: 'IC', cost: 200000, upkeep: 0, text: '温度補償：電動機の温度から二次抵抗 r₂ の増え方を見込んで、すべり周波数の計算に使う r₂ を直す（＋20 万円）' },
  dir: { name: '直接形（ホール素子で磁束を測る）', short: '直接形', code: 'D', cost: 800000, upkeep: 100000, text: '直接形：ギャップの磁束をホール素子で測って位相を決める。電気定数に左右されないが、電動機の中にセンサが要る（1971 年にドイツで発表、実用は難しかった）。＋80 万円・センサの保守 ＋10 万円/年' },
};
export const DRIVE_STD_DESIGN = { sys: 'dc', pg: true, phase: null }; // おまかせ（直流・速度発電機）
export const DRIVE_TRIGGERS = { app: '新しい工場の接続', tech: 'ベクトル制御の研究', life: '駆動の入れ替え' };
export const DRIVE_ASK_P = 0.3; // 工場の申し込み（ポンプの相談が来なかったとき）・入れ替えのときに相談が届く割合
export const DRIVE_UNITS = ['machinery-2-U03', 'machinery-2-U05', 'machinery-2-U07', 'machinery-2-U08', 'denken3-kikai-U06', 'denken2-kikai-U06'];
export const DRIVE_MOTOR = { p: 2, M: 0.2, L2: 0.25, r2: 0.5, r2hot: 0.65, phi2: 0.4, idelta: 10 }; // 電気機器学2 Q42 と同じ電動機
export const DRIVE_WHY = '史実：1979 年に東芝が製紙プラント（500 kW）、安川電機が製鉄プラントにすべり周波数形ベクトル制御を適用して初めて動いた（電気学会「でんきの礎」第 9 回）。サイリスタレオナードの力率は 6 相で 80% 前後（日立評論 1966）。条件・費用・トルクの遅れはゲームの値';
export const DRIVE_NO_SENSORLESS = '間接形は回転の速さ ω_m に ω_st* を足して位相を作るので、速さの検出が要る。速さのセンサなしのベクトル制御は 1980 年代から';

export const driveOpen = (G) => (G?.era || 1) >= DRIVE_ERA;
export const driveVecOpen = (G, lc = null) => techDone(G, DRIVE_TECH, lc);

// ---- 計算（検算 v1 のまま） ----
// 間接形（すべり周波数形）ベクトル制御の r2 のずれ。k = r2_true / r2_est、ratio = i_δ/i_γ
export function driveDetune(k, ratio) {
  const x = ratio / k;
  const I2 = 1 + ratio * ratio;
  const T = (I2 * x) / (1 + x * x);
  const Tideal = ratio;
  const flux = Math.sqrt(I2 / (1 + x * x));
  return { T, Tideal, err: T / Tideal - 1, flux };
}
export const DRIVE_HOT = driveDetune(DRIVE_P.r2hot, DRIVE_P.idq); // 定格で温まったとき：トルク +18.7%・磁束 +24.2%
export const DRIVE_IND_ERR = Math.max(...[0.5, 1, 2.5].map((r) => Math.abs(driveDetune(DRIVE_P.r2hot, r).err))); // 補償なしの最悪 18.7%
// ω_st* = r2 M / L2 · i_δ1* / φ2*（Q42 の電動機）
export const driveWst = (r2 = DRIVE_MOTOR.r2) => ((r2 * DRIVE_MOTOR.M) / DRIVE_MOTOR.L2) * (DRIVE_MOTOR.idelta / DRIVE_MOTOR.phi2);

// 紙を通したとき（負荷 +0.5 pu の段）の速さ。T_M dω/dt = T_m − T_L、T_m は T* に一次遅れ τ で追いつく（ゲインずれ g）。
// 速度の PI は対称最適（Kp = T_M/(2τ)・Ti = 4τ、Kp は上限つき）。速度の検出なしは垂下（droop だけ下がると 1 pu のトルク）
export function driveDip(tau, g = 1, sensor = true, droop = 0, { trace = false } = {}) {
  const P = DRIVE_P;
  const Kp = Math.min(P.KpMax, P.TM / (2 * tau));
  const Ti = 4 * Math.max(tau, P.TM / (2 * P.KpMax));
  const dt = 1e-4;
  let w = 1, Tm = 0, I = 0, wmin = 1, wEnd = 1, i = 0;
  const tr = trace ? [] : null;
  for (let t = 0; t < 6; t += dt, i++) {
    const TL = t >= 0.5 ? P.dT : 0;
    let Tref;
    if (sensor) {
      const e = 1 - w;
      I += e * dt;
      Tref = Kp * e + (Kp / Ti) * I;
    } else Tref = (1 - w) / droop;
    Tm += (g * Tref - Tm) / tau * dt;
    w += ((Tm - TL) / P.TM) * dt;
    if (w < wmin) wmin = w;
    wEnd = w;
    if (tr && i % 100 === 0) tr.push([t, w, Tm, TL]);
  }
  return { dip: 1 - wmin, steady: 1 - wEnd, Kp, trace: tr };
}
const DIP_CACHE = new Map();
function dipOf(key) {
  if (DIP_CACHE.has(key)) return DIP_CACHE.get(key);
  const S = DRIVE_SYS;
  const r = {
    'dc+PG': () => driveDip(S.dc.tauT, 1, true, 0, { trace: true }),
    dc: () => driveDip(S.dc.tauT, 1, false, S.dc.droop, { trace: true }),
    'vf+PG': () => driveDip(S.vf.tauT, 1, true, 0, { trace: true }),
    vf: () => driveDip(S.vf.tauT, 1, false, S.vf.droop, { trace: true }),
    vec: () => driveDip(S.vec.tauT, 1, true, 0, { trace: true }),
    'vec+hot': () => driveDip(S.vec.tauT, 1 + DRIVE_HOT.err, true, 0, { trace: true }),
  }[key]();
  DIP_CACHE.set(key, r);
  return r;
}
const dipKey = (d) => (d.sys === 'vec' ? (d.phase === 'ind' ? 'vec+hot' : 'vec') : `${d.sys}${d.pg ? '+PG' : ''}`);
export const driveDipRun = (raw) => dipOf(dipKey(normalizeDriveDesign(raw)));

export function normalizeDriveDesign(raw = {}) {
  const sys = DRIVE_SYS[raw?.sys] ? raw.sys : 'dc';
  const vec = sys === 'vec';
  return { sys, pg: vec ? true : !!raw?.pg, phase: vec ? (DRIVE_PHASE[raw?.phase] ? raw.phase : 'ind') : null };
}
export function driveModelId(raw) {
  const d = normalizeDriveDesign(raw);
  return `DR-${DRIVE_SYS[d.sys].code}-${d.pg ? 'P' : 'N'}${d.phase ? `-${DRIVE_PHASE[d.phase].code}` : ''}`;
}
export const driveDesignName = (raw) => {
  const d = normalizeDriveDesign(raw);
  const S = DRIVE_SYS[d.sys];
  return `${S.name}・速さの検出${d.pg ? `あり（${S.sensor}）` : 'なし'}${d.phase ? `・${DRIVE_PHASE[d.phase].name}` : ''}`;
};
export function driveCost(raw) {
  const d = normalizeDriveDesign(raw);
  return DRIVE_SYS[d.sys].cost + (d.pg ? DRIVE_SENSOR_COST : 0) + (d.phase ? DRIVE_PHASE[d.phase].cost : 0);
}
export function driveUpkeep(raw) {
  const d = normalizeDriveDesign(raw);
  return DRIVE_SYS[d.sys].upkeep + (d.phase ? DRIVE_PHASE[d.phase].upkeep : 0);
}
// 張力（トルク）の誤差（V/f は null＝トルクを指令で決められない）
export function driveTorqueErr(raw) {
  const d = normalizeDriveDesign(raw);
  if (d.sys === 'vf') return null;
  if (d.sys === 'vec' && d.phase === 'ind') return DRIVE_IND_ERR;
  return DRIVE_TERR_OK;
}
const p2 = (v) => `${(v * 100).toFixed(2)}%`;
const p1 = (v) => `${(v * 100).toFixed(1)}%`;

export function evaluateDrive(raw) {
  const d = normalizeDriveDesign(raw);
  const S = DRIVE_SYS[d.sys];
  const run = driveDipRun(d);
  const tErr = driveTorqueErr(d);
  const sag = DRIVE_P.dT * S.droop; // 検出なしで下がったまま（0.5 × R_a または 0.5 × すべり）
  const c1 = d.pg;
  const c2 = d.pg && run.dip <= DRIVE_DIP_MAX;
  const c3 = tErr != null && Math.abs(tErr) <= DRIVE_TENSION;
  const checks = [
    {
      key: 'acc',
      name: `速さの精度 ±${(DRIVE_ACC * 100).toFixed(1)}%`,
      ok: c1,
      val: c1 ? `速さを測って元の速さに戻す（6 秒後のずれ ${p2(Math.max(0, run.steady))}）` : `下がったまま ${p1(sag)}（${d.sys === 'dc' ? `0.5 × R_a ${S.droop}` : `0.5 × すべり ${S.droop}`}）`,
    },
    {
      key: 'dip',
      name: `紙を通したときの落ち込み ${(DRIVE_DIP_MAX * 100).toFixed(0)}% 以内`,
      ok: c2,
      val: d.pg ? `落ち込み ${p2(run.dip)}${run.dip > DRIVE_DIP_MAX ? (d.sys === 'vf' ? '（トルクが遅れて出る）' : '') : ''}` : `落ち込み ${p2(run.dip)}（戻らない）`,
    },
    {
      key: 'tension',
      name: `張力（トルク）が指令の ±${(DRIVE_TENSION * 100).toFixed(0)}% 以内`,
      ok: c3,
      val: tErr == null ? 'トルクを指令で決められない' : d.sys === 'vec' && d.phase === 'ind' ? `${p1(tErr)}（温まって r₂ が ${DRIVE_P.r2hot} 倍 → すべり周波数が小さすぎ、磁束とトルクの分け方がずれる）` : `${p1(tErr)}`,
    },
  ];
  return {
    id: driveModelId(d),
    d,
    kind: 'drive',
    dip: run.dip,
    steady: run.steady,
    tErr,
    cost: driveCost(d),
    upkeep: driveUpkeep(d),
    pf: S.pf,
    inverter: d.sys !== 'dc',
    checks,
    pass: checks.every((c) => c.ok),
  };
}
// 元が取れる年数（おまかせ＝直流・速度発電機と比べ、設備費の差 ÷ 保守費の差。差が 0 以下なら null）
export function drivePayYears(ev) {
  const base = evaluateDrive(DRIVE_STD_DESIGN);
  if (!ev || ev.id === base.id) return null;
  const dc = ev.cost - base.cost;
  const du = base.upkeep - ev.upkeep;
  if (!(du > 0) || !(dc > 0)) return null;
  return dc / du;
}
// 15 年分の総費用（設備費＋保守費。電力はどれも同じ）
export const driveCost15 = (ev) => ev.cost + ev.upkeep * MACH_EVAL_YEARS;

// ---- 工場の load と結びつける（ld.drive。寿命は ld.drive.at・ld.drive.next に持つ。ポンプの ld.mach・ld.machAt とは別） ----
function driveLifeRand(G, ld, salt = 0) {
  let h = ((G?.rng || 1) ^ ((G?.t || 0) * 2654435761) ^ (salt * 1597334677)) | 0;
  const s = `${ld?.id || ''}:${ld?.town || ''}:dr`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 2246822519) | 0;
  h = (h + 0x6d2b79f5) | 0;
  let x = Math.imul(h ^ (h >>> 15), 1 | h);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}
const driveLifeH = () => 5 * YEAR_DAYS * 24;
export function applyFactoryDrive(G, ld, { modelId = null, d = null, auto = false } = {}) {
  if (!ld || ld.type !== 'factory') return null;
  const at = G?.t || 0;
  const next = at + Math.round(driveLifeH() * (0.8 + 0.4 * driveLifeRand(G, ld, 1)));
  if (auto || !d) ld.drive = { auto: true, ...DRIVE_STD_DESIGN, deliveredAt: at, at, next };
  else {
    const nd = normalizeDriveDesign(d);
    ld.drive = { modelId: modelId || driveModelId(nd), ...nd, deliveredAt: at, at, next };
  }
  return ld.drive;
}
// インバータ（V/f・ベクトル）を納めた工場は力率 0.95（直流・おまかせは今のまま）
export const driveGoodPf = (ld) => !!(ld?.drive && !ld.drive.auto && (ld.drive.sys === 'vf' || ld.drive.sys === 'vec'));
// 自動の型番：条件を満たす型番のうち 15 年分の総費用が最小（ベクトル制御は研究の後だけ）、なければおまかせ
export function pickDriveForTown(G) {
  const m = ensureMach(G);
  const vecOk = driveVecOpen(G);
  let best = null;
  for (const mod of m?.models || []) {
    if (mod.kind !== 'drive') continue;
    const ev = evaluateDrive(mod.d);
    if (!ev.pass || (ev.d.sys === 'vec' && !vecOk)) continue;
    const c15 = driveCost15(ev);
    if (!best || c15 < best.c15) best = { model: mod, d: ev.d, ev, c15, auto: false };
  }
  return best || { model: null, d: { ...DRIVE_STD_DESIGN }, ev: null, auto: true };
}
const factoryName = (G, town) => `${nodeOf(G, town)?.name || town}の製紙工場`;
// 毎日：寿命を過ぎた抄紙機の駆動を入れ替える（ld.drive を持つ工場だけ）。入れ替えのとき 30% で相談が届く（届いたら入れ替えは相談の期限のあとへ）
export function replaceExpiredDrives(G) {
  if (!driveOpen(G) || !G?.loads?.length) return [];
  const out = [];
  for (const ld of G.loads) {
    if (ld.type !== 'factory' || !ld.drive) continue;
    if (ld.drive.next == null) {
      ld.drive.at = ld.drive.at ?? G.t;
      ld.drive.next = G.t + Math.round(driveLifeH() * driveLifeRand(G, ld, 2));
      continue;
    }
    if (ld.drive.next > G.t) continue;
    const m = ensureMach(G);
    if (m.asks.length < MACH_MAX_ASKS && !driveAskForTown(G, ld.town) && rnd(G) < DRIVE_ASK_P) {
      const a = addDriveAsk(G, ld.town, { trigger: 'life', loadId: ld.id });
      if (a) {
        ld.drive.next = a.until + 24;
        note(G, `${factoryName(G, ld.town)}から、抄紙機の駆動の相談が届いた（駆動の入れ替え）`);
        out.push({ loadId: ld.id, town: ld.town, ask: a.id });
        continue;
      }
    }
    const pick = pickDriveForTown(G);
    applyFactoryDrive(G, ld, { modelId: pick.model?.id || null, d: pick.d, auto: pick.auto });
    const label = pick.auto ? '直流・速度発電機' : pick.model.id;
    note(G, `${factoryName(G, ld.town)}の抄紙機の駆動が入れ替わった（${label}）`);
    out.push({ loadId: ld.id, town: ld.town, label });
  }
  return out;
}

// ---- 相談 ----
export function driveAskForTown(G, townId) {
  return (G?.mach?.asks || []).find((a) => a.town === townId && askKind(a) === 'drive') || null;
}
export function addDriveAsk(G, townId, { trigger = 'app', loadId = null } = {}) {
  if (!G || !driveOpen(G) || !townId) return null;
  if (!(G.loads || []).some((l) => l.town === townId && l.type === 'factory')) return null;
  const m = ensureMach(G);
  const cur = driveAskForTown(G, townId);
  if (cur) return cur;
  if (m.asks.length >= MACH_MAX_ASKS) return null;
  const ask = { id: `M${G.nextId++}`, kind: 'drive', town: townId, loadId: loadId || null, trigger: DRIVE_TRIGGERS[trigger] ? trigger : 'app', at: G.t, until: G.t + MACH_ASK_HOURS };
  m.asks.push(ask);
  return ask;
}
// 工場の申し込みを受けたとき：ポンプの相談が来なかったら 30%
export function maybeAskDriveOnFactory(G, ld) {
  if (!G || !ld || ld.type !== 'factory' || !driveOpen(G)) return null;
  const m = ensureMach(G);
  if (m.asks.length >= MACH_MAX_ASKS || driveAskForTown(G, ld.town)) return null;
  if (rnd(G) >= DRIVE_ASK_P) return null;
  return addDriveAsk(G, ld.town, { trigger: 'app', loadId: ld.id });
}
// ベクトル制御の研究を終えた日に 1 件（工場のある町。工場の kW がいちばん大きい町。2 件の枠が空いていれば）
export function askDriveOnTech(G) {
  if (!driveOpen(G)) return null;
  const m = ensureMach(G);
  if (m.asks.length >= MACH_MAX_ASKS) return null;
  const kw = new Map();
  for (const ld of G.loads || []) if (ld.type === 'factory' && !driveAskForTown(G, ld.town)) kw.set(ld.town, (kw.get(ld.town) || 0) + (ld.kw || 0));
  if (!kw.size) return null;
  const town = [...kw.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0][0];
  const a = addDriveAsk(G, town, { trigger: 'tech' });
  if (a) note(G, `${factoryName(G, town)}から、抄紙機の駆動の相談が届いた（ベクトル制御の研究）`);
  return a;
}

export function saveDriveModel(G, rawD, { delivered = false } = {}) {
  const m = ensureMach(G);
  const ev = evaluateDrive(rawD);
  const item = { id: ev.id, kind: 'drive', d: ev.d, pass: ev.pass, cost: ev.cost, upkeep: ev.upkeep, pf: ev.pf, delivered: !!delivered, savedAt: G.t };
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
  const fs = (G.loads || []).filter((l) => l.town === ask.town && l.type === 'factory');
  if (!fs.length) return null;
  if (ask.loadId) {
    const hit = fs.find((l) => l.id === ask.loadId);
    if (hit) return hit;
  }
  return fs.find((l) => !l.drive || l.drive.auto) || fs[0];
}
export function driveRewardPreview(G, askId, ev) {
  const ask = (G?.mach?.asks || []).find((a) => a.id === askId);
  if (!ask) return null;
  return { fee: Math.round(ev?.cost || 0), pfUp: !!ev?.inverter, drOpen: (G?.era || 1) >= DRIVE_ERA };
}
export function deliverDrive(G, askId, rawD) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const ask = m.asks[idx];
  if (askKind(ask) !== 'drive') return { ok: false, why: 'この相談は抄紙機の駆動の相談ではない' };
  const ev = evaluateDrive(rawD);
  if (ev.d.sys === 'vec' && !driveVecOpen(G)) return { ok: false, why: '研究で開く（ベクトル制御・1979）' };
  if (!ev.pass) return { ok: false, why: '相談の条件をすべて満たす必要がある' };
  const sv = saveDriveModel(G, ev.d, { delivered: true });
  if (!sv.ok) return sv;
  m.asks.splice(idx, 1);
  m.done += 1;
  m.driveByTown[ask.town] = (m.driveByTown[ask.town] || 0) + 1;
  const fee = Math.round(ev.cost); // 相談料＝設備費（1.28.0 と同じ）
  G.yen = (G.yen || 0) + fee;
  (G.econCur ||= newEconDay()).reward += fee;
  const rep0 = G.rep[ask.town] ?? 1;
  G.rep[ask.town] = Math.min(1, rep0 + MACH_REP_GAIN);
  const repUp = G.rep[ask.town] > rep0 + 1e-9;
  const ld = findTargetFactory(G, ask);
  const pf0 = ld && (ld.cap || ld.mach?.start === 'inv' || driveGoodPf(ld)) ? LOADS.factory.pfFixed : LOADS.factory.pf;
  if (ld) applyFactoryDrive(G, ld, { modelId: ev.id, d: ev.d });
  const pf1 = ev.inverter ? LOADS.factory.pfFixed : pf0;
  const fname = factoryName(G, ask.town);
  const feeTxt = `相談料 ${fee.toLocaleString('ja-JP')} 円`;
  const pfTxt = ev.inverter ? `力率 ${pf0.toFixed(2)}→${pf1.toFixed(2)}` : '力率は今のまま';
  note(G, `${fname}に ${ev.id} を納めた（${feeTxt}・${pfTxt}）`);
  addReport(G, {
    title: `${fname}に抄紙機の駆動を納めた`,
    what: `型番 ${ev.id}（${driveDesignName(ev.d)}）を納めた。相談料 +${fee.toLocaleString('ja-JP')} 円（設備費）${repUp ? '／町の信用が上がった' : ''}／${ev.inverter ? `インバータなので工場の力率 ${pf0.toFixed(2)}→${pf1.toFixed(2)}（電力は変わらない）` : '直流機のサイリスタレオナードなので、工場の力率は今のまま（電力も変わらない）'}。需給調整契約の件数にも数える。`,
    units: DRIVE_UNITS,
    ok: true,
  });
  return { ok: true, id: ev.id, fee, town: ask.town, load: ld, ev, repUp, pf0, pf1 };
}
// おまかせ：直流・速度発電機のまま。見返りなし
export function deliverDriveAuto(G, askId) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const [ask] = m.asks.splice(idx, 1);
  const ld = findTargetFactory(G, ask);
  if (ld) applyFactoryDrive(G, ld, { auto: true });
  note(G, `${factoryName(G, ask.town)}はおまかせ（直流・速度発電機・見返りなし）で済ませた`);
  return { ok: true, town: ask.town, auto: true };
}
// 町を見る：ベクトル制御の型番が入った工場のある町（制御盤の緑の灯り）
export const townHasVecDrive = (G, townId) => (G?.loads || []).some((l) => l.town === townId && l.type === 'factory' && l.drive && !l.drive.auto && l.drive.sys === 'vec');
