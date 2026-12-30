// 動く系統の計算（1.15.2）：火力の部分負荷の効率・経済負荷配分（指令所の段 4）・水火力協調（γ）・増分燃料費
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 仕様：Code依頼_1.15.1_経済負荷配分と水火力協調.md。数値のうち「ゲームの値」は史実ではない

import { ugFailRate } from './gridug.js';
import { ccPart, isCc, unitKwOf } from './gridcc.js';
import {
  cableCutRate, DAM_HOURS, dailyMaint, FCS, FUELS, govFuelK, LOADS, nodeOf, plantFuel, plantMin, POND_HOURS, repairCost, YEAR_DAYS,
} from './griddata.js';
import {
  capNow, commitNet, netIronKw, roughPickIds, hydroRegions, flowDayK, flowDroughtK, contractPrice, convAvgEff, dispatch, evOn, flowFactor, fuelObj, fuelPrice, lineCircuits, lineHazard, loadKw, loadKwC, loadKwCtx, networks,
  P, plantEff, plantReady, RESTRICT, RESTRICT_TYPES,
} from './gridnet.js';
import {
  addReport, arcBackRate, convFailBase, fcFailBase, hvdcFailRate, HZCONV, plantFailRate, subFailRate,
} from './gridevents.js';
import { bustleAll, bustleRateK, econSummary, perfNow } from './gridbuild.js';
import { busFailRate, busSites } from './gridbus.js';
import { bessAt, bessFirm, bessPlan, isInv } from './gridbess.js';
import { isKeep, isVre, vreNetKw } from './gridvre.js';
import { AFC_TYPES, ctrlLinked, ctrlLinked5, ctrlReach, ctrlStage } from './gridctrl.js';

// 部分負荷の燃料費（ゲームの値）：F(x) = 定格の燃料費 × (a + b x + c x^2)、x = 出力 / 定格、出力 0 で 0
// a + b + c = 1、最低出力 x = 0.3 で効率が定格の 85%（試作/検算_系統_経済負荷配分_v1.py）
export const PART = { a: 0.106, b: 0.794, c: 0.1 };
export const PART_WHY = '火力は出力を絞ると、ボイラや補機の損失の割合が増えて効率が下がる';
export const MARGINAL_WHY = '受けるかどうかは平均ではなく、その需要のために追加で動く発電機の燃料費（増分）で決める';
export const ED_UNITS = ['power-system-U05'];
export const HYDRO_TH_UNITS = ['power-system-U06'];
export const START_K = 0.25; // ゲームの値：交流火力の起動費＝定格燃料費/h × (start × 0.25)
export const START_WHY = '火力はボイラやタービンを少しずつ温めてから動かすので、起動のたびに燃料がかかる。止めてすぐは温度の差が大きく、動かせない';
// 1.51.0 毎日の起動停止を研究したあとの文
export const startWhy = (G) => (G?.tech?.dss ? `${START_WHY.split('。')[0]}。大型・重油・LNG は、止めて 10 時間までは温かいので、短い時間と半分の燃料で動かせる` : START_WHY);
export const UC_UNITS = ['power-system-U06'];

// 起動費（円）：交流火力（P(p).ac && P(p).coal && start > 0）だけ。直流火力・水力・揚水は 0
// 1.51.0 毎日の起動停止（DSS）の機は、止めてからの長さで 0.5〜1 倍（cool＝冷え具合を渡すと、その値で計算する）
export function plantStartCost(G, lc, p, t = G.t, cool = null) {
  const D = P(p);
  if (!D?.ac || !D?.coal || !(D.start > 0)) return 0;
  const full = plantFuelCost(G, lc, p, p.kw, t) * D.start * START_K;
  return dssOn(G, p) ? full * (0.5 + 0.5 * (cool ?? (p.on ? 0 : coolOf(G, p, t)))) : full;
}

// 1.51.0 毎日の起動停止（DSS）：研究すると、大型・重油・LNG の火力は、止めて 10 時間までは温かく、48 時間で冷えきる（ゲームの値）
export const DSS_TYPES = ['bigCoal', 'oilFire', 'lngFire'];
export const DSS_WARM_H = 10, DSS_COLD_H = 48;
// 1.69.0 コンバインドサイクルは、はじめから毎日の起動停止ができる（薄いボイラと小さな蒸気タービンなので、早く温まる）
export const dssOn = (G, p) => p?.type === 'ccFire' || (DSS_TYPES.includes(p?.type) && !!G?.tech?.dss);
// 止めてからの時間 → 冷え具合（0＝温かい、1＝冷えている）
export const coolAt = (h) => Math.max(0, Math.min(1, (h - DSS_WARM_H) / (DSS_COLD_H - DSS_WARM_H)));
export const coolOf = (G, p, t = G.t) => (!dssOn(G, p) || p.offAt == null ? 1 : coolAt(t - p.offAt));
const hotStart = (s) => Math.ceil(s / 3);
const startAtCool = (s, cool) => Math.ceil(hotStart(s) + (s - hotStart(s)) * cool);
// 起動にかかる時間。運転中の DSS の機は「いま止めたら」の値
export function startH(G, p, t = G.t) {
  const s = P(p)?.start || 0;
  return dssOn(G, p) ? startAtCool(s, p.on ? 0 : coolOf(G, p, t)) : s;
}
// off に止めた DSS の機を tReady に動かすとき、起動を始める時刻の冷え具合
function planCool(p, off, tReady) {
  if (off == null) return 1;
  const s = P(p)?.start || 0;
  for (let x = tReady - hotStart(s); x > Math.max(off, tReady - s); x--) if (x + startAtCool(s, coolAt(x - off)) <= tReady) return coolAt(x - off);
  return coolAt(Math.max(off, tReady - s) - off);
}
// 画面に出す起動の時間と費用
export function startInfo(G, lc, p, t = G.t) {
  const s = P(p)?.start || 0, dss = dssOn(G, p);
  return {
    dss, h: dss ? [hotStart(s), s] : [s, s],
    cost: dss ? [plantStartCost(G, lc, p, t, 0), plantStartCost(G, lc, p, t, 1)] : [plantStartCost(G, lc, p, t), plantStartCost(G, lc, p, t)],
    off: dss && !p.on && p.onAt == null && p.offAt != null ? t - p.offAt : null, nowH: startH(G, p, t), now: plantStartCost(G, lc, p, t),
  };
}

// 1.26.0 最小停止 0 の火力：直流の石炭火力・石炭火力（汽力）だけ。止めてから起動時間 × 1 で動かせる（毎日止める運転〔DSS〕は 1970 年代後半からで、大型火力は連続運転だった）
export const MIN_DOWN0_TYPES = ['dcCoal', 'acCoal'];
export const minDownH = (G, p) => (MIN_DOWN0_TYPES.includes(p?.type) || dssOn(G, p) ? 0 : P(p)?.start || 0);

// 最小停止時間の残り（時間）：火力で、通常停止 p.offAt から最小停止（＝起動時間。1.26.0 から dcCoal・acCoal は 0）以内なら残りを返す
export function minDownLeft(G, p, t) {
  const D = P(p);
  if (!D?.coal || !(D.start > 0) || p.offAt == null || !(minDownH(G, p) > 0)) return 0;
  return t < p.offAt + D.start ? p.offAt + D.start - t : 0;
}

export const econKOf = (G, lc) => 1 - 0.05 * (lc ? perfNow(G, lc, 'econ') : 0);
export const partOf = (p) => (isCc(p) ? ccPart(p) : PART); // 1.69.0 コンバインドサイクルは軸の数で変わる
export const partFactor = (x, K = PART) => (x <= 1e-12 ? 0 : K.a + K.b * x + K.c * x * x);

// 定格の燃料費単価（円/kWh。研究開発・経済の性能による econK 込み）
export function ratedUnitCost(G, lc, p, t = G.t) {
  if (!P(p)?.coal) return 0;
  return (fuelPrice(G, t, p.site, plantFuel(p), p) / plantEff(p, lc, G)) * econKOf(G, lc) * govFuelK(p);
}

// 1 時間あたりの燃料費（円/h）。出力 0 で 0
export function plantFuelCost(G, lc, p, outKw, t = G.t) {
  if (!P(p)?.coal || !(outKw > 1e-12) || !(p.kw > 0)) return 0;
  const x = outKw / p.kw;
  return p.kw * ratedUnitCost(G, lc, p, t) * partFactor(x, partOf(p));
}

// 部分負荷の効率：定格効率 × x / (a + b x + c x^2)
export function partEff(p, lc, G, x) {
  const e0 = plantEff(p, lc, G);
  if (!(x > 1e-12)) return 0;
  return (e0 * x) / partFactor(x, partOf(p));
}

// 増分燃料費（円/kWh）＝ 定格の燃料費 ÷ kw × (b + 2 c x)
export function incCost(G, lc, p, x, t = G.t) {
  const K = partOf(p);
  return ratedUnitCost(G, lc, p, t) * (K.b + 2 * K.c * x);
}

// 等増分燃料費 λ に対する出力比 x を最低出力〜上限（cap/kw）で挟んで返す
export function xAtLambda(G, lc, p, lam, t = G.t, capKw = p.kw) {
  if (!(p.kw > 0)) return 0;
  const maxX = Math.min(1, capKw / p.kw);
  const minX = Math.min(plantMin(p), maxX);
  const base = ratedUnitCost(G, lc, p, t);
  if (!(base > 1e-12)) return maxX;
  const K = partOf(p);
  const raw = (lam / base - K.b) / (2 * K.c);
  return Math.max(minX, Math.min(maxX, raw));
}

// 経済負荷配分の対象となる火力（指令所とつながった交流火力、原子力は除く）
export const isEdThermal = (p) => !!P(p)?.ac && !!P(p)?.coal && p.type !== 'nuclear';
export const edEnabled = (G, t = G.t) => ctrlStage(G, t) >= 4 && G.ctrl?.dispatch === 'econ';
export const hydroCoEnabled = (G, lc, t = G.t) => edEnabled(G, t) && !!G.ctrl?.hydroCo && !!lc?.gate?.hydroTh && G.ctrl?.gamma != null;
export const gammaAutoEnabled = (G, lc, t = G.t) => ctrlStage(G, t) >= 5 && hydroCoEnabled(G, lc, t) && (G.ctrl?.gammaAuto ?? true);
export const effectiveGamma = (G, lc, t = G.t) => (gammaAutoEnabled(G, lc, t) && G.ctrl?.gammaAutoVal != null ? G.ctrl.gammaAutoVal : G.ctrl?.gamma);

// γ つまみの範囲（対象の火力の増分燃料費の最小〜最大、0.1 円/kWh 刻み）
export function gammaRange(G, lc, t = G.t) {
  const reach = ctrlReach(G, t);
  let ps = G.plants.filter((p) => isEdThermal(p) && plantReady(p, t) && ctrlLinked(G, 'plant', p, reach));
  if (!ps.length) ps = G.plants.filter((p) => isEdThermal(p) && ctrlLinked(G, 'plant', p, reach));
  if (!ps.length) ps = G.plants.filter((p) => isEdThermal(p));
  if (!ps.length) return { min: 1.0, max: 10.0, step: 0.1 };
  const lo = Math.min(...ps.map((p) => incCost(G, lc, p, plantMin(p), t)));
  const hi = Math.max(...ps.map((p) => incCost(G, lc, p, 1, t)));
  const min = Math.floor(lo * 10) / 10;
  let max = Math.ceil(hi * 10) / 10;
  if (max <= min) max = Math.round((min + 1) * 10) / 10;
  return { min, max, step: 0.1 };
}

export function defaultGamma(G, lc, t = G.t) {
  const r = gammaRange(G, lc, t);
  const hist = (G.lamHist || []).filter((x) => x && x.lam > 0);
  const v = hist.length ? hist.reduce((a, x) => a + x.lam, 0) / hist.length : (r.min + r.max) / 2;
  return Math.max(r.min, Math.min(r.max, Math.round(v * 10) / 10));
}

export function setDispatchMode(G, lc, mode) {
  if (ctrlStage(G) < 4) return { ok: false, why: '指令所を段 4 にする必要がある' };
  if (mode === 'econ' && !lc?.gate?.econ) return { ok: false, why: '単元「燃料費特性と等増分燃料費の法則」で 1 問正解が要る', gates: ['econ'] };
  G.ctrl.dispatch = mode === 'econ' ? 'econ' : 'prio';
  return { ok: true, mode: G.ctrl.dispatch };
}

export function setHydroCo(G, lc, on) {
  if (!edEnabled(G)) return { ok: false, why: '給電を経済負荷配分にする必要がある' };
  if (on && !lc?.gate?.hydroTh) return { ok: false, why: '水火力協調の単元で 1 問正解が要る', gates: ['hydroTh'] };
  const prev = !!G.ctrl.hydroCo;
  G.ctrl.hydroCo = !!on;
  if (G.ctrl.hydroCo && !prev) {
    for (const p of G.plants) {
      if (AFC_TYPES.includes(p.type)) p.store0 = p.store || 0;
    }
    if (G.ctrl.gamma == null) G.ctrl.gamma = defaultGamma(G, lc);
    if (ctrlStage(G) >= 5 && G.ctrl.gammaAuto === undefined) G.ctrl.gammaAuto = true;
    if (gammaAutoEnabled(G, lc)) updateAutoGamma(G, lc, G.t);
  }
  return { ok: true, on: G.ctrl.hydroCo, gamma: G.ctrl.gamma };
}

export function setGamma(G, lc, val) {
  if (!G.ctrl) return { ok: false, why: '指令所がない' };
  if (gammaAutoEnabled(G, lc)) return { ok: false, why: 'γ を自動で合わせているため動かせない（切にすると手動で動かせる）' };
  const r = gammaRange(G, lc);
  const v = Math.max(r.min, Math.min(r.max, Math.round(Number(val) * 10) / 10));
  if (!Number.isFinite(v)) return { ok: false, why: '数値が不正' };
  G.ctrl.gamma = v;
  return { ok: true, gamma: v };
}

export function setGammaAuto(G, lc, on) {
  if (ctrlStage(G) < 5) return { ok: false, why: '指令所を段 5 にする必要がある' };
  if (!hydroCoEnabled(G, lc)) return { ok: false, why: '水火力協調を入れる必要がある' };
  if (on) {
    G.ctrl.gammaAuto = true;
    updateAutoGamma(G, lc, G.t);
  } else {
    if (G.ctrl.gammaAutoVal != null) G.ctrl.gamma = G.ctrl.gammaAutoVal;
    G.ctrl.gammaAuto = false;
  }
  return { ok: true, auto: G.ctrl.gammaAuto, gamma: effectiveGamma(G, lc) };
}

// 毎日 0 時（段 5・水火力協調 入・γ 自動）：マイクロ波でつながった調整池式・ダムの「今日入る水＋（今の池−半分）」をちょうど使い切る γ を二分法で求める
export function updateAutoGamma(G, lc, t = G.t) {
  if (ctrlStage(G, t) < 5 || !hydroCoEnabled(G, lc, t) || !(G.ctrl?.gammaAuto ?? true)) return null;
  const reach = ctrlReach(G, t);
  const microHy = G.plants.filter((p) => AFC_TYPES.includes(p.type) && plantReady(p, t) && ctrlLinked5(G, 'plant', p, reach));
  if (!microHy.length) return null;
  let targetKwh = 0;
  for (const p of microHy) {
    let inflow24 = 0;
    for (let k = 0; k < 24; k++) inflow24 += hydroInflow(G, p, t + k);
    targetKwh += inflow24 + ((p.store || 0) - hydroMaxStore(p) / 2);
  }
  targetKwh = Math.max(0, targetKwh);
  const hist = (G.lamHist || []).filter((x) => x && x.lam > 0).slice(-24).sort((a, b) => b.lam - a.lam);
  const r = gammaRange(G, lc, t);
  if (!hist.length) {
    const v = G.ctrl.gamma ?? defaultGamma(G, lc, t);
    G.ctrl.gammaAutoVal = v;
    return v;
  }
  const thList = G.plants.filter((p) => isEdThermal(p) && plantReady(p, t) && ctrlLinked(G, 'plant', p, reach));
  const H_cap = microHy.reduce((a, p) => a + p.kw, 0);
  const allHyCap = G.plants.filter((p) => AFC_TYPES.includes(p.type) && plantReady(p, t) && ctrlLinked(G, 'plant', p, reach)).reduce((a, p) => a + p.kw, 0);
  const share = allHyCap > 1e-6 ? H_cap / allHyCap : 1;
  const TAt = (gam) => thList.reduce((a, p) => a + Math.max(plantMin(p) * p.kw, Math.min(p.kw, xAtLambda(G, lc, p, gam, t, p.kw) * p.kw)), 0);
  const useAt = (gam) => {
    const tg = TAt(gam);
    let sum = 0;
    for (const rec of hist) {
      if (!(rec.lam > gam)) break; // 降順なので打ち切り可
      const S_rec = (rec.th || 0) + (rec.hydro || 0);
      const h = S_rec > 1e-6 ? Math.min(H_cap, Math.max(0, S_rec - tg) * share) : H_cap;
      sum += h;
    }
    return sum;
  };
  let lo = r.min, hi = r.max;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) * 0.5;
    if (useAt(mid) > targetKwh) lo = mid;
    else hi = mid;
  }
  const gam = Math.max(r.min, Math.min(r.max, Math.round(((lo + hi) * 0.5) * 10) / 10));
  G.ctrl.gammaAutoVal = gam;
  return gam;
}

// 対象火力 thUnits で合計 targetKw を等増分燃料費 λ（二分法）で配分する
function solveLambda(G, lc, t, thUnits, targetKw) {
  const bounds = thUnits.map((u) => {
    const min = Math.min(u.min, u.cap);
    const max = u.cap;
    return { u, min, max };
  });
  const outsAt = (lam) => {
    const m = new Map();
    let sum = 0;
    for (const { u, min, max } of bounds) {
      const v = Math.max(min, Math.min(max, xAtLambda(G, lc, u.p, lam, t, u.cap) * u.kw));
      m.set(u.p.id, v);
      sum += v;
    }
    return { m, sum };
  };
  const lo0 = Math.min(...bounds.map(({ u, min }) => incCost(G, lc, u.p, u.kw > 0 ? min / u.kw : 0, t)));
  const hi0 = Math.max(...bounds.map(({ u, max }) => incCost(G, lc, u.p, u.kw > 0 ? max / u.kw : 1, t)));
  const atLo = outsAt(lo0);
  if (atLo.sum >= targetKw - 1e-9) return { lam: lo0, outs: atLo.m };
  const atHi = outsAt(hi0);
  if (atHi.sum <= targetKw + 1e-9) return { lam: hi0, outs: atHi.m };
  let lo = lo0, hi = hi0;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) * 0.5;
    if (outsAt(mid).sum < targetKw) lo = mid;
    else hi = mid;
  }
  return { lam: (lo + hi) * 0.5, outs: outsAt((lo + hi) * 0.5).m };
}

// runNet の予定給電（dispatch）のあとで呼ぶ：対象の合計 S を変えずに等増分燃料費（＋水火力協調）で分け直す
export function applyEconDispatch(G, lc, t, net, units, plan, reach) {
  if (net.dc || !edEnabled(G, t) || !reach) return null;
  const edTh = units.filter((u) => isEdThermal(u.p) && ctrlLinked(G, 'plant', u.p, reach));
  const hyOn = hydroCoEnabled(G, lc, t);
  const edHy = hyOn ? units.filter((u) => AFC_TYPES.includes(u.p.type) && ctrlLinked(G, 'plant', u.p, reach)) : [];
  if (!edTh.length || (!edHy.length && edTh.length <= 1)) return null;

  const prioThOut = new Map(edTh.map((u) => [u.p.id, plan.out.get(u.p.id) || 0]));
  const prioHyOut = new Map(edHy.map((u) => [u.p.id, plan.out.get(u.p.id) || 0]));
  const S_th0 = edTh.reduce((a, u) => a + prioThOut.get(u.p.id), 0);
  const S_hy0 = edHy.reduce((a, u) => a + prioHyOut.get(u.p.id), 0);
  const S = S_th0 + S_hy0;
  const T_min = edTh.reduce((a, u) => a + Math.min(u.min, u.cap), 0);
  const T_max = edTh.reduce((a, u) => a + u.cap, 0);

  let S_th = S_th0;
  let H = 0;
  const H_cap = edHy.reduce((a, u) => a + u.cap, 0);
  if (edHy.length > 0) {
    const autoOn = gammaAutoEnabled(G, lc, t) && G.ctrl.gammaAutoVal != null;
    const hyGroups = new Map();
    for (const u of edHy) {
      const gVal = autoOn && ctrlLinked5(G, 'plant', u.p, reach) ? G.ctrl.gammaAutoVal : G.ctrl.gamma;
      if (!hyGroups.has(gVal)) hyGroups.set(gVal, []);
      hyGroups.get(gVal).push(u);
    }
    const T_at = (gam) => edTh.reduce((a, u) => {
      const min = Math.min(u.min, u.cap);
      return a + Math.max(min, Math.min(u.cap, xAtLambda(G, lc, u.p, gam, t, u.cap) * u.kw));
    }, 0);
    // 低い方の γ から順に、λ > γ の分の水力を割り当てる
    for (const [gam, grp] of [...hyGroups.entries()].sort((a, b) => a[0] - b[0])) {
      const tg = T_at(gam);
      const grpCap = grp.reduce((a, u) => a + u.cap, 0);
      const needMore = Math.max(0, S - tg - H);
      const take = Math.min(grpCap, needMore);
      H += take;
      for (const u of grp) plan.out.set(u.p.id, grpCap > 1e-12 ? take * (u.cap / grpCap) : 0);
    }
    // 火力が全機上限を切るときは γ に関わらず水力を足す
    S_th = Math.max(T_min, Math.min(T_max, S - H));
    const needExtra = Math.max(0, Math.min(H_cap, S - S_th) - H);
    if (needExtra > 1e-9 && H_cap - H > 1e-9) {
      const remCap = H_cap - H;
      for (const u of edHy) {
        const cur = plan.out.get(u.p.id) || 0;
        const head = Math.max(0, u.cap - cur);
        plan.out.set(u.p.id, cur + needExtra * (head / remCap));
      }
      H += needExtra;
    } else if (S - S_th < H - 1e-9 && H > 1e-9) {
      const k = Math.max(0, S - S_th) / H;
      for (const u of edHy) plan.out.set(u.p.id, (plan.out.get(u.p.id) || 0) * k);
      H *= k;
    }
  }

  const { lam, outs } = solveLambda(G, lc, t, edTh, S_th);
  for (const u of edTh) plan.out.set(u.p.id, outs.get(u.p.id));

  // 同じ火力合計 S_th に対する優先順位配分と比べた燃料費の得（2.3）
  const prioSame = edHy.length > 0 ? dispatch(edTh, S_th).out : prioThOut;
  const prioFuelSame = edTh.reduce((a, u) => a + plantFuelCost(G, lc, u.p, prioSame.get(u.p.id) || 0, t), 0);
  const edFuel = edTh.reduce((a, u) => a + plantFuelCost(G, lc, u.p, outs.get(u.p.id) || 0, t), 0);
  const edSave = Math.max(0, prioFuelSame - edFuel);

  return {
    lambda: lam,
    kw: S_th,
    n: edTh.length,
    hydroCo: edHy.length > 0,
    hydroKw: H,
    hydroN: edHy.length,
    hydroCap: H_cap,
    edSave,
    edFuel,
    prioFuelSame,
    S,
    T_min,
    T_max,
    edTh,
    edHy,
    prioThOut,
    prioHyOut,
  };
}

export function hydroInflow(G, p, t) {
  const f = flowFactor(G, t, p);
  return p.type === 'dam' ? p.kw * f * 0.4 : p.kw * f * (POND_HOURS / 24);
}

// 1.20.0 メリットオーダー図のデータ（網ごとの運転できる発電所を 1 kWh あたりの燃料費の安い順に並べる）
export function meritOrderNets(G, lc, econPlants = null) {
  const t = G.t;
  const prioIdx = new Map((G.priority || []).map((id, i) => [id, i]));
  const acNets = networks(G, t, false);
  const dcNets = networks(G, t, true);
  const fc24 = Array.from({ length: 24 }, (_, h) => {
    const m = new Map();
    for (const ld of G.loads) m.set(ld.town, (m.get(ld.town) || 0) + loadKw(G, ld, t + h));
    return m;
  });
  const out = [];
  for (const net of [...acNets, ...dcNets]) {
    const ready = net.plants.filter((p) => plantReady(p, t));
    if (!ready.length) continue;
    const f0 = net.dc ? 0 : net.plants.find((p) => p.hz)?.hz || G.hz || 50;
    const netRec = (G.last?.nets || []).find((n) => !!n.dc === !!net.dc && (!net.dc ? n.hz === f0 : true) && net.nodes.includes(n.main));
    const towns = net.nodes.filter((id) => nodeOf(G, id)?.town);
    // 1.54.0 太陽光・風力のある網は、先に使う分を引いた残りの需要で見る
    const vreOut = (net.vre || []).reduce((a, p) => a + ((p.type === 'roof' ? G.last?.roof?.[p.site] : G.last?.plants?.[p.id]) || 0), 0);
    const demand = Math.max(0, (netRec ? netRec.load : towns.reduce((a, id) => a + (G.last?.towns?.[id]?.d || 0), 0)) - vreOut);
    const mainId = netRec?.main || [...towns].sort((a, b) => (G.last?.towns?.[b]?.d || 0) - (G.last?.towns?.[a]?.d || 0))[0] || ready[0].site;
    const mainName = nodeOf(G, mainId)?.name || mainId;
    const label = net.dc ? `直流（${mainName}）` : `交流 ${f0} Hz（${mainName}）`;
    const key = net.dc ? `dc:${mainId}` : `ac:${f0}:${mainId}`;
    let peak = 0;
    for (const [h, fm] of fc24.entries()) {
      let s = 0;
      for (const id of net.nodes) s += fm.get(id) || 0;
      if (net.vre?.length) s -= vreNetKw(G, net, t + h);
      if (s > peak) peak = s;
    }
    const items = ready.map((p) => {
      const D = P(p);
      const kwNow = capNow(G, p, t, false, lc);
      const fk = plantFuel(p);
      const cost = D.coal ? fuelPrice(G, t, p.site, fk, p) / plantEff(p, lc, G) : 0;
      const colorKey = !D.ac ? 'dc' : p.type === 'geo' ? 'geo' : !D.coal ? 'hydro' : fk;
      const name = nodeOf(G, p.site)?.name || p.site;
      const waste = (econPlants?.[p.id]?.waste || 0) > 0.5;
      return { id: p.id, name, short: D.short, type: p.type, kw: kwNow, full: p.kw, cost, colorKey, waste, prio: prioIdx.get(p.id) ?? 1e9 };
    });
    const list = [...items].sort((a, b) => a.cost - b.cost || a.prio - b.prio);
    const byPrio = [...items].sort((a, b) => a.prio - b.prio);
    let prioDiff = false;
    if (!edEnabled(G, t) && byPrio.length >= 2) {
      for (let i = 0; i < byPrio.length && !prioDiff; i++) {
        for (let j = i + 1; j < byPrio.length; j++) {
          if (byPrio[i].cost > byPrio[j].cost + 0.05) {
            prioDiff = true;
            break;
          }
        }
      }
    }
    const totalKw = list.reduce((a, x) => a + x.kw, 0);
    out.push({ key, label, dc: !!net.dc, hz: f0, demand, peak, totalKw, list, prioDiff });
  }
  return out;
}
export function hydroMaxStore(p) {
  return p.kw * (p.type === 'dam' ? DAM_HOURS : POND_HOURS);
}

// 毎時（step の最後側）：経済負荷配分の得・影の池（水火力協調の得とピーク火力差）・lamHist を記録する
export function recordEconStep(G, lc, t, sol, ec) {
  let hourEdSave = 0, hourHydroSave = 0, hourTh = 0, hourTh0 = 0, hasHydroCo = false;
  const handledHy = new Set();
  let bestLamNet = null;
  for (const r of sol.results) {
    if (!r.ed) continue;
    hourEdSave += r.ed.edSave || 0;
    if (!bestLamNet || r.load > bestLamNet.load || (r.load === bestLamNet.load && r.ed.kw > bestLamNet.ed.kw)) bestLamNet = r;
    if (r.ed.hydroCo && r.ed.edHy.length) {
      hasHydroCo = true;
      let h0 = 0;
      for (const u of r.ed.edHy) {
        const p = u.p;
        handledHy.add(p.id);
        const inflow = hydroInflow(G, p, t);
        const maxS = hydroMaxStore(p);
        if (p.store0 == null) p.store0 = p.store || 0;
        const cap0 = Math.min(p.kw, p.store0 + inflow) * (p.convUntil > t ? HZCONV.capK : 1);
        const hp0 = Math.min(r.ed.prioHyOut.get(p.id) || 0, cap0);
        p.store0 = Math.max(0, Math.min(maxS, p.store0 + inflow - hp0));
        h0 += hp0;
      }
      const thNeed0 = Math.max(r.ed.T_min, r.ed.S - h0);
      const shadowOut = dispatch(r.ed.edTh, thNeed0).out;
      const shadowFuel = r.ed.edTh.reduce((a, u) => a + plantFuelCost(G, lc, u.p, shadowOut.get(u.p.id) || 0, t), 0);
      hourHydroSave += shadowFuel - r.ed.edFuel - (r.ed.edSave || 0);
      hourTh += r.ed.kw;
      hourTh0 += thNeed0;
    }
  }
  const hyCoOn = hydroCoEnabled(G, lc, t);
  for (const p of G.plants) {
    if (!AFC_TYPES.includes(p.type) || handledHy.has(p.id)) continue;
    if (!hyCoOn) {
      if (p.store0 != null) p.store0 = p.store || 0;
      continue;
    }
    if (p.readyAt > t) continue;
    const inflow = hydroInflow(G, p, t);
    const maxS = hydroMaxStore(p);
    if (p.store0 == null) p.store0 = p.store || 0;
    const realOut = sol.results.find((r) => r.out?.has(p.id))?.out.get(p.id) || 0;
    p.store0 = Math.max(0, Math.min(maxS, p.store0 + inflow - realOut));
  }
  if (hourEdSave) ec.edSave = (ec.edSave || 0) + hourEdSave;
  if (hourHydroSave) ec.hydroSave = (ec.hydroSave || 0) + hourHydroSave;
  if (hasHydroCo) {
    ec.thMax = Math.max(ec.thMax || 0, hourTh);
    ec.thMax0 = Math.max(ec.thMax0 || 0, hourTh0);
  }
  if (bestLamNet) {
    G.lamHist = [
      ...(G.lamHist || []),
      {
        t,
        lam: Math.round(bestLamNet.lambda * 1000) / 1000,
        hydro: Math.round((bestLamNet.ed.hydroKw || 0) * 10) / 10,
        th: Math.round((bestLamNet.ed.kw || 0) * 10) / 10,
      },
    ].slice(-24);
  }
}

// γ を動かしたときの 24 時間の見込みを軽く数える（runNet を回さず、直近 24 時間の λ・出力履歴と今の池から見積もる）
export function gammaOutlook(G, lc, gamma = G.ctrl?.gamma) {
  const t0 = G.t;
  const reach = ctrlReach(G, t0);
  const hyList = G.plants.filter((p) => AFC_TYPES.includes(p.type) && plantReady(p, t0) && ctrlLinked(G, 'plant', p, reach));
  const thList = G.plants.filter((p) => isEdThermal(p) && plantReady(p, t0) && ctrlLinked(G, 'plant', p, reach));
  const hist = G.lamHist || [];
  if (!hyList.length || !thList.length || !hist.length || gamma == null) {
    return { useHours: [], emptyAt: null, spillAt: null, text: '水を使う時間：記録がたまると見込みを出します（あと数時間）' };
  }
  const T_gamma = thList.reduce((a, p) => a + Math.max(plantMin(p) * p.kw, Math.min(p.kw, xAtLambda(G, lc, p, gamma, t0, p.kw) * p.kw)), 0);
  const byHour = new Map(hist.map((x) => [((x.t % 24) + 24) % 24, x]));
  const stores = hyList.map((p) => p.store || 0);
  const maxStores = hyList.map((p) => hydroMaxStore(p));
  const capSum = hyList.reduce((a, p) => a + p.kw, 0);
  const useHours = [];
  let emptyAt = null, spillAt = null;
  for (let k = 0; k < 24; k++) {
    const h = (((t0 + k) % 24) + 24) % 24;
    const rec = byHour.get(h);
    const S_h = rec ? (rec.th || 0) + (rec.hydro || 0) : 0;
    const want = rec ? Math.min(capSum, Math.max(0, S_h - T_gamma)) : 0;
    let avail = 0;
    const inflows = hyList.map((p) => hydroInflow(G, p, t0 + k));
    for (let i = 0; i < hyList.length; i++) avail += Math.min(hyList[i].kw, stores[i] + inflows[i]);
    const give = Math.min(want, avail);
    if (give > 1) useHours.push(h);
    for (let i = 0; i < hyList.length; i++) {
      const share = avail > 1e-6 ? give * (Math.min(hyList[i].kw, stores[i] + inflows[i]) / avail) : 0;
      const raw = stores[i] + inflows[i] - share;
      if (raw > maxStores[i] + 1e-3 && spillAt == null) spillAt = h;
      stores[i] = Math.max(0, Math.min(maxStores[i], raw));
      if (stores[i] <= 1e-3 && emptyAt == null && want > give + 1) emptyAt = h;
    }
  }
  // 連続する時間帯の目安を 1〜2 本にまとめる
  let spanText = 'なし';
  if (useHours.length === 24) spanText = '一日中（24時間）';
  else if (useHours.length) {
    const runs = [];
    for (const h of useHours) {
      const last = runs[runs.length - 1];
      if (last && (last.to + 1) % 24 === h) last.to = h;
      else runs.push({ from: h, to: h });
    }
    spanText = `${runs.slice(0, 2).map((r) => `${r.from}時〜${(r.to + 1) % 24}時`).join('・')}${runs.length > 2 ? 'など' : ''}（約 ${useHours.length} 時間）`;
  }
  const poolText = emptyAt != null ? `池が空になる見込み ${emptyAt}時` : spillAt != null ? `あふれる見込み ${spillAt}時` : 'あふれる見込み なし';
  return { useHours, emptyAt, spillAt, text: `水を使う時間：${spanText}・${poolText}` };
}

// 申し込みカードの増分燃料費（4.3）：損失なし、次の 24 時間でその町の網の予測需要最大の時刻に申し込みを足したときの限界発電機
export function appMarginalCost(G, lc, appId) {
  const app = G.apps.find((a) => a.id === appId);
  if (!app) return null;
  const rate = LOADS[app.type].rate;
  const temp = { id: `preview-mc-${app.id}`, town: app.town, type: app.type, kw: app.kw, cap: false };
  G.loads.push(temp);
  try {
    const acNet = networks(G, G.t, false).find((n) => n.nodes.includes(app.town) && n.plants.some((p) => plantReady(p, G.t)));
    const dcNet = !acNet && app.type !== 'tram' ? networks(G, G.t, true).find((n) => n.nodes.includes(app.town) && n.plants.some((p) => plantReady(p, G.t))) : null;
    const net = acNet || dcNet;
    if (!net) return { kind: 'short', cost: null, hour: G.t % 24, rate };
    const nodeSet = new Set(net.nodes);
    let tPeak = G.t, D_peak = -1;
    for (let k = 0; k < 24; k++) {
      const tk = G.t + k;
      let d = 0;
      for (const ld of G.loads) {
        if (!nodeSet.has(ld.town)) continue;
        if (net.dc && ld.type === 'tram') continue;
        d += loadKw(G, ld, tk);
      }
      if (net.vre?.length) d -= vreNetKw(G, net, tk); // 1.54.0 太陽光・風力を引いた残りの需要で見る
      if (d > D_peak) (D_peak = d), (tPeak = tk);
    }
    const hour = tPeak % 24;
    const readyRaw = net.plants.filter((p) => plantReady(p, tPeak) && p.hold <= tPeak);
    const ready = [...readyRaw.filter((p) => p.type === 'nuclear'), ...readyRaw.filter((p) => p.type !== 'nuclear')];
    const units = ready.map((p) => ({ p, kw: p.kw, cap: capNow(G, p, tPeak, false, lc), min: plantMin(p) * p.kw }));
    const capSum = units.reduce((a, u) => a + u.cap, 0);
    if (!units.length || capSum < D_peak - 1e-6) return { kind: 'short', cost: null, hour, rate };

    const reach = ctrlReach(G, tPeak);
    const plan1 = dispatch(units, D_peak);
    const ed1 = applyEconDispatch(G, lc, tPeak, net, units, plan1, reach);
    const eps = Math.max(1e-3, Math.min(1, D_peak * 0.001));
    const plan0 = dispatch(units, Math.max(0, D_peak - eps));
    const ed0 = applyEconDispatch(G, lc, tPeak, net, units, plan0, reach);

    const diffs = units.filter((u) => (plan1.out.get(u.p.id) || 0) - (plan0.out.get(u.p.id) || 0) > 1e-6);
    if (ed1) {
      if (ed1.hydroCo && ed1.hydroKw > 1e-6 && ed1.hydroKw < ed1.hydroCap - 1e-6 && ed1.hydroKw - (ed0?.hydroKw || 0) > 1e-6) {
        return { kind: 'gamma', cost: effectiveGamma(G, lc, tPeak) ?? G.ctrl.gamma, hour, rate };
      }
      if (ed1.kw - (ed0?.kw || 0) > 1e-6) {
        return { kind: 'lambda', cost: ed1.lambda, hour, rate };
      }
    }
    const marg = diffs.length ? diffs[diffs.length - 1] : units.filter((u) => P(u.p).coal).slice(-1)[0] || units[units.length - 1];
    if (!marg) return { kind: 'short', cost: null, hour, rate };
    if (!P(marg.p).coal) return { kind: marg.p.type === 'geo' ? 'geo' : 'hydro', cost: 0, hour, rate, plantId: marg.p.id };
    const outKw = plan1.out.get(marg.p.id) || 0;
    const x = marg.kw > 0 ? outKw / marg.kw : 0;
    return { kind: 'thermal', cost: incCost(G, lc, marg.p, x, tPeak), hour, rate, plantId: marg.p.id };
  } finally {
    G.loads.pop();
  }
}

// 収支のまとめに出す経済負荷配分・水火力協調の得（1 年は直近 7 日の 1 日あたり × 365）
export function edSummary(G) {
  const days = G?.econDays || [];
  const yest = days.length ? days[days.length - 1] : G?.econCur?.h > 0 ? G.econCur : null;
  const list7 = days.length ? days.slice(-7) : G?.econCur?.h > 0 ? [G.econCur] : [];
  const n7 = list7.length;
  const avgEd = n7 ? list7.reduce((a, d) => a + (d.edSave || 0), 0) / n7 : 0;
  const avgHy = n7 ? list7.reduce((a, d) => a + (d.hydroSave || 0), 0) / n7 : 0;
  const yEd = yest?.edSave || 0;
  const yHy = yest?.hydroSave || 0;
  const peakSrc = yest && (yest.thMax0 > 0 || yest.thMax > 0) ? yest : [...days].reverse().find((d) => d.thMax0 > 0 || d.thMax > 0) || null;
  const peakCutKw = peakSrc ? Math.max(0, (peakSrc.thMax0 || 0) - (peakSrc.thMax || 0)) : 0;
  return {
    yesterdayEd: yEd,
    yearEd: avgEd * 365,
    yesterdayHydro: yHy,
    yearHydro: avgHy * 365,
    yesterdayUc: yest?.ucSave || 0,
    peakCutKw,
    spillYesterday: yest?.spill || 0,
    surplusYesterday: yest?.surplusSpill || 0, // 1.53.0
    hasHydroData: yHy !== 0 || avgHy !== 0 || peakCutKw > 0.5 || !!G?.ctrl?.hydroCo,
  };
}

// ---- 1.15.3 起動停止計画の腕試し（2 時間刻み 12 列 × 指令所接続火力） ----
export const ucTargetDay = (G) => Math.floor((G?.t || 0) / 24) + 1;
// 1.26.0 段 1（給電所）から開く。段 1〜4 の比べる相手は指令所の手順（大まかな自動）、段 5 は計算機（総合自動給電）
export const ucUnlocked = (G, lc, t = G.t) => ctrlStage(G, t) >= 1 && !!lc?.gate?.uc;
export const ucRival = (G, t = G.t) => (ctrlStage(G, t) >= 5 ? 'cdt' : 'rough');
export const UC_RIVAL_NAME = { rough: '指令所の手順（ピークの台数＋1 台を 1 日通す）', cdt: '計算機（総合自動給電）' };

// 1.26.0 見込みの外れ幅 W：時代（明治前期〜大正 15%・昭和前期〜戦後復興 10%・高度成長〜 6%）− 指令所の段 2・段 4 で各 2 ポイント（下限 2%）。ゲームの値
export function ucErrW(G, t = G.t) {
  const era = G?.era || 1;
  let w = era <= 3 ? 0.15 : era <= 5 ? 0.1 : 0.06;
  const st = ctrlStage(G, t);
  if (st >= 2) w -= 0.02;
  if (st >= 4) w -= 0.02;
  return Math.max(0.02, Math.round(w * 100) / 100);
}
// e は −W〜＋W。セーブの種と日から作る（読み込み直しても同じ）
export function ucErrE(G, day, w) {
  let h = ((G?.seed ?? 1) ^ Math.imul(day + 1, 2654435761) ^ 0x2c1b3c6d) | 0;
  h = (h + 0x6d2b79f5) | 0;
  let x = Math.imul(h ^ (h >>> 15), 1 | h);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  const u = ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  return Math.round(w * (2 * u - 1) * 1000) / 1000;
}
// その日の予備力の選択肢（8% は前日の運転予備力の基準。OCCTO の整理）
export const UC_RES_CHOICES = [0.05, 0.08, 0.1, 0.15];
export const ucResDefault = (G) => UC_RES_CHOICES.reduce((b, v) => (Math.abs(v - (G?.reserve ?? 0.1)) < Math.abs(b - (G?.reserve ?? 0.1)) - 1e-9 ? v : b), UC_RES_CHOICES[0]);
// 届かない電気の料金（円/kWh）：直近の日の売上 ÷ 届けた量（なければ住宅の料金）
export function ucTariff(G) {
  const ds = (G?.econDays || []).slice(-7);
  const rev = ds.reduce((a, d) => a + (d.rev || 0), 0), sv = ds.reduce((a, d) => a + (d.served || 0), 0);
  return sv > 1 ? rev / sv : LOADS.home.rate;
}

export function ucTargetPlants(G, lc, t = G.t) {
  const reach = ctrlReach(G, t);
  if (!reach) return [];
  return G.plants
    .filter((p) => isEdThermal(p) && plantReady(p, t) && ctrlLinked(G, 'plant', p, reach))
    .sort((a, b) => ratedUnitCost(G, lc, a, t) - ratedUnitCost(G, lc, b, t) || a.id.localeCompare(b.id));
}

// 翌日の交流網ごとの予測需要（kW。直流分と電鉄変換所効率を考慮）と 12 列の棒用データ
function ucForecastCtx(G, lc, day) {
  const t0 = day * 24;
  const reach = ctrlReach(G, G.t);
  const acNets = networks(G, G.t, false).filter((n) => n.plants.length);
  const dcNets = networks(G, G.t, true).filter((n) => n.plants.length);
  const dcOf = new Map();
  for (const dn of dcNets) for (const nid of dn.nodes) dcOf.set(nid, dn);
  const acCan = new Set();
  for (const an of acNets) if (an.plants.some((p) => plantReady(p, G.t))) for (const nid of an.nodes) acCan.add(nid);

  const splitCache = new Map();
  const splitAt = (tt) => {
    if (!splitCache.has(tt)) {
      const gen = new Map(), tram = new Map();
      for (const ld of G.loads) {
        const v = loadKw(G, ld, tt);
        if (ld.type === 'tram') tram.set(ld.town, (tram.get(ld.town) || 0) + v);
        else gen.set(ld.town, (gen.get(ld.town) || 0) + v);
      }
      splitCache.set(tt, { gen, tram });
    }
    return splitCache.get(tt);
  };
  const dcShareCache = new Map();
  const dcShareAt = (dn, tt) => {
    if (!dn) return null;
    const key = `${dn.nodes[0]}|${tt}`;
    if (!dcShareCache.has(key)) {
      const cap = dn.plants.filter((p) => plantReady(p, tt)).reduce((s, p) => s + p.kw, 0) * 0.95;
      const sp = splitAt(tt).gen;
      const m = new Map();
      let left = cap;
      for (const grp of [dn.nodes.filter((n) => (sp.get(n) || 0) > 0 && !acCan.has(n)), dn.nodes.filter((n) => (sp.get(n) || 0) > 0 && acCan.has(n))]) {
        const sum = grp.reduce((a, n) => a + (sp.get(n) || 0), 0);
        const k = sum > 0 ? Math.min(1, left / sum) : 0;
        for (const n of grp) m.set(n, k);
        left -= sum * k;
      }
      dcShareCache.set(key, m);
    }
    return dcShareCache.get(key);
  };
  const netIdx = new Map(acNets.map((n, i) => [n, i]));
  const fcDemand0 = (net, tt) => {
    const sp = splitAt(tt);
    let x = 0;
    for (const nid of net.nodes) {
      const vg = sp.gen.get(nid) || 0;
      if (vg) x += vg * (1 - (dcShareAt(dcOf.get(nid), tt)?.get(nid) || 0));
      const vt = sp.tram.get(nid) || 0;
      if (vt && !((G.tramDown?.[nid] || 0) > tt)) {
        const { cap, eff } = convAvgEff(G, nid, tt, lc);
        if (cap > 0) x += Math.min(vt, cap) / eff;
      }
    }
    if (net.vre?.length) x -= vreNetKw(G, net, tt) / (1 + G.lossRatio); // 1.54.0 太陽光・風力を引いた残りの需要（負もある）
    return x;
  };
  // 1.56.0 蓄電池の放電の見通しを引く（solve と同じ）
  const bps = new Map();
  const fcDemand = (net, tt) => {
    if (!net.bess?.length || !net.plants.length) return fcDemand0(net, tt);
    if (!bps.has(net)) {
      const lk = 1 + G.lossRatio;
      const floor = net.plants.reduce((a, p) => a + (!plantReady(p, G.t) || p.hold > G.t ? 0 : isKeep(p.type) ? (p.type === 'nuclear' && !p.on ? 0 : capNow(G, p, G.t, false, lc)) : p.on ? Math.min(plantMin(p) * p.kw, capNow(G, p, G.t, false, lc)) : 0), 0);
      bps.set(net, bessPlan(net, G.t, (k) => fcDemand0(net, G.t + k) * lk, floor));
    }
    return fcDemand0(net, tt) - bessAt(bps.get(net), tt - G.t) / (1 + G.lossRatio);
  };
  // 1.54.0 予備力は、太陽光・風力を引く前の需要に対して持つ（commitNet と同じ）
  const needRes = (net, tt, R) => {
    const x = fcDemand(net, tt);
    if (!net.vre?.length) return x * (1 + G.lossRatio) * (1 + R);
    return Math.max(0, x) * (1 + G.lossRatio) + Math.max(Math.max(0, x) * (1 + G.lossRatio), x * (1 + G.lossRatio) + vreNetKw(G, net, tt)) * R;
  };
  const hasVre = acNets.some((n) => n.vre?.length);
  const hourDem = Array.from({ length: 24 }, (_, h) => acNets.map((n) => (n.vre?.length ? Math.max(0, fcDemand(n, t0 + h)) : fcDemand(n, t0 + h))));
  const bars = Array.from({ length: 12 }, (_, c) => {
    const s0 = hourDem[2 * c].reduce((a, b) => a + b, 0);
    const s1 = hourDem[2 * c + 1].reduce((a, b) => a + b, 0);
    return Math.max(s0, s1);
  });
  return { t0, reach, acNets, netIdx, fcDemand, needRes, hasVre, hourDem, bars };
}

export function ucForecast24(G, lc, day = ucTargetDay(G)) {
  const ctx = ucForecastCtx(G, lc, day);
  return { day, hasVre: ctx.hasVre, bars: ctx.bars, hours: ctx.hourDem.map((arr) => arr.reduce((a, b) => a + b, 0)) };
}

// セルの「起動できない」判定（最小停止時間・起動時間が間に合わない）。1.26.0 最小停止は minDownH（石炭火力・直流は 0）
export function ucCellLockWhy(G, p, row, day = ucTargetDay(G)) {
  const t0 = day * 24;
  const dss = dssOn(G, p);
  const start = dss ? hotStart(P(p).start) : P(p)?.start || 0; // 計画の中で止めた機は、まだ温かい
  const start0 = startH(G, p, G.t);
  const md = minDownH(G, p);
  const readyBy = p.on ? G.t : p.onAt != null ? p.onAt : Math.max(G.t, p.offAt != null ? p.offAt + md : G.t) + start0;
  const stops = [];
  if (p.on && row[0] === 0) stops.push(t0);
  for (let c = 1; c < 12; c++) {
    if (row[c - 1] === 1 && row[c] === 0) stops.push(t0 + c * 2);
  }
  return Array.from({ length: 12 }, (_, c) => {
    const tCol = t0 + c * 2;
    if (tCol < readyBy) return { k: 'ready', until: readyBy - t0, start: start0, md };
    const ts = stops.find((x) => tCol > x && tCol < x + md + start);
    return ts != null ? { k: 'stop', at: ts - t0, until: Math.min(24, ts - t0 + md + start), start, md } : null;
  });
}
export const ucCellLocks = (G, p, row, day = ucTargetDay(G)) => ucCellLockWhy(G, p, row, day).map(Boolean);
export function ucLockText(w) {
  if (!w) return '';
  const mdTxt = w.md > 0 ? `最小停止 ${w.md} 時間＋起動 ${w.start} 時間` : `起動 ${w.start} 時間`;
  if (w.k === 'stop') return `${w.at}時に止めたので、${mdTxt}がたつ ${w.until}時までは動かせない`;
  return `いまから${w.md > 0 ? '最小停止と' : ''}起動に時間がかかるので、${Math.min(24, w.until)}時までは動かせない（${mdTxt}）`;
}

export function ucNormalizeRow(G, p, row, day = ucTargetDay(G)) {
  const r = G?.acRules && p?.noStop ? Array(12).fill(1) : row.map((v) => (v ? 1 : 0));
  for (let pass = 0; pass < 12; pass++) {
    const locks = ucCellLocks(G, p, r, day);
    let changed = false;
    for (let c = 0; c < 12; c++) {
      if (locks[c] && r[c]) (r[c] = 0), (changed = true);
    }
    if (!changed) break;
  }
  return r;
}

// 自動の計画：同じ見込みの需要で commitNet（段 5 なら 2.3 も）を 24 時間ぶん回して 2 時間刻みに丸める（G は変えない）
export function ucAutoPlan(G, lc, day = ucTargetDay(G), ctx = null) {
  ctx ||= ucForecastCtx(G, lc, day);
  const targets = ucTargetPlants(G, lc, G.t);
  const simPlants = G.plants.map((p) => ({ ...p }));
  const simMap = new Map(simPlants.map((p) => [p.id, p]));
  const simG = { ...G, ucPlan: null, plants: simPlants, ucRough: JSON.parse(JSON.stringify(G.ucRough || {})) };
  const simNets = ctx.acNets.map((net) => ({ ...net, plants: net.plants.map((p) => simMap.get(p.id)).filter(Boolean) }));
  const onHours = new Map(targets.map((p) => [p.id, new Uint8Array(24)]));
  for (let tt = G.t; tt < ctx.t0 + 24; tt++) {
    for (const sNet of simNets) {
      commitNet(simG, lc, tt, sNet, ctx.fcDemand, { dry: false, noUcPlan: true, ctrlReach: ctx.reach });
    }
    const h = tt - ctx.t0;
    if (h >= 0 && h < 24) {
      for (const p of targets) if (simMap.get(p.id)?.on) onHours.get(p.id)[h] = 1;
    }
  }
  const rows = {};
  for (const p of targets) {
    const hr = onHours.get(p.id);
    const raw = Array.from({ length: 12 }, (_, c) => (hr[2 * c] || hr[2 * c + 1] ? 1 : 0));
    rows[p.id] = ucNormalizeRow(G, p, raw, day);
  }
  return { day, rows, targets };
}

// 計画の見積もり（runNet は回さず dispatch ＋ 1.15.1 の配分関数のみ）。1.26.0：本番と同じく、需要＋予備力に届かない時間は
// 計画で止めた火力（起動できるもの・動いている機を優先）を自動で足し、足しても届かない分は売れなかった料金（料金 × kWh）に数える。
// 24 時に止めた火力が翌日の 0〜6 時にまた動く見込み（指令所の手順で翌日も選ばれる）なら、翌朝の起動費も足す
export function ucEvalPlan(G, lc, day, rows, ctx = null, { res = null } = {}) {
  ctx ||= ucForecastCtx(G, lc, day);
  const R = res ?? G.reserve;
  const targets = ucTargetPlants(G, lc, G.t);
  const targetSet = new Set(targets.map((p) => p.id));
  const tOrder = new Map(targets.map((p, i) => [p.id, i]));
  const simStore = new Map(G.plants.map((p) => [p.id, p.store || 0]));
  const eff = {}, added = {};
  for (const p of targets) (eff[p.id] = (rows[p.id] || Array(12).fill(0)).slice()), (added[p.id] = Array(12).fill(false));
  const shortCols = Array(12).fill(false);
  const shortKw = Array(12).fill(0);
  const unservedKw = Array(12).fill(0);
  const capCols = Array(12).fill(0), outCols = Array(12).fill(0), demCols = Array(12).fill(0), reqCols = Array(12).fill(0), baseCols = Array(12).fill(0);
  const outBy = Array.from({ length: 12 }, () => ({}));
  let runFuel = 0, addFuel = 0, lostKwh = 0;
  const capOf = (p, tk) => {
    const sp = simStore.get(p.id) ?? 0;
    return !P(p).coal && (p.type === 'pond' || p.type === 'dam')
      ? Math.min(p.kw, sp + hydroInflow(G, p, tk)) * (p.convUntil > tk ? 0.8 : 1)
      : capNow(G, { ...p, store: sp }, tk, false, lc);
  };
  for (let c = 0; c < 12; c++) {
    // 列の始めに、足りなければ自動で足す（網ごと）
    for (let ni = 0; ni < ctx.acNets.length; ni++) {
      const net = ctx.acNets[ni];
      for (const h of [2 * c, 2 * c + 1]) {
        const tk = ctx.t0 + h;
        const needResH = ctx.needRes(net, tk, R);
        const onP = net.plants.filter((p) => plantReady(p, tk) && (!targetSet.has(p.id) || eff[p.id][c] === 1));
        let capSum = onP.reduce((a, p) => a + capOf(p, tk), 0);
        if (!(needResH > 1e-6) || capSum >= needResH - 1e-6) continue;
        shortCols[c] = true;
        shortKw[c] = Math.max(shortKw[c], needResH - capSum);
        const cands = net.plants.filter((p) => targetSet.has(p.id) && eff[p.id][c] !== 1 && plantReady(p, tk))
          .sort((a, b) => Number(c > 0 && eff[b.id][c - 1] === 1) - Number(c > 0 && eff[a.id][c - 1] === 1) || tOrder.get(a.id) - tOrder.get(b.id));
        for (const p of cands) {
          if (capSum >= needResH - 1e-6) break;
          if (ucCellLocks(G, p, eff[p.id], day)[c]) continue;
          eff[p.id][c] = 1;
          added[p.id][c] = true;
          capSum += capOf(p, tk);
        }
      }
    }
    for (const h of [2 * c, 2 * c + 1]) {
      const tk = ctx.t0 + h;
      let capH = 0, outH = 0, demH = 0, reqH = 0, baseH = 0;
      for (let ni = 0; ni < ctx.acNets.length; ni++) {
        const net = ctx.acNets[ni];
        const dem = ctx.hourDem[h][ni];
        const needH = dem * (1 + G.lossRatio);
        demH += needH;
        reqH += net.vre?.length ? ctx.needRes(net, tk, R) : needH * (1 + R);
        const ready = net.plants.filter((p) => plantReady(p, tk) && (!targetSet.has(p.id) || eff[p.id][c] === 1));
        const ordered = [...ready.filter((p) => p.type === 'nuclear'), ...ready.filter((p) => p.type !== 'nuclear')];
        const units = ordered.map((p) => ({ p, kw: p.kw, cap: capOf(p, tk), min: plantMin(p) * p.kw }));
        const capSum = units.reduce((a, u) => a + u.cap, 0);
        capH += capSum;
        baseH += units.filter((u) => !targetSet.has(u.p.id)).reduce((a, u) => a + u.cap, 0);
        if (needH > capSum + 1e-6) {
          const miss = needH - capSum;
          lostKwh += miss / (1 + G.lossRatio);
          unservedKw[c] = Math.max(unservedKw[c], miss);
        }
        if (!units.length) continue;
        const plan = dispatch(units, needH);
        applyEconDispatch(G, lc, tk, net, units, plan, ctx.reach);
        for (const u of units) {
          const out = plan.out.get(u.p.id) || 0;
          outH += out;
          if (targetSet.has(u.p.id)) outBy[c][u.p.id] = Math.max(outBy[c][u.p.id] || 0, out);
          if (P(u.p).coal) {
            const f = plantFuelCost(G, lc, u.p, out, tk);
            if (added[u.p.id]?.[c]) addFuel += f;
            else runFuel += f;
          } else if (u.p.type === 'pond' || u.p.type === 'dam') {
            const maxS = hydroMaxStore(u.p);
            simStore.set(u.p.id, Math.max(0, Math.min(maxS, (simStore.get(u.p.id) ?? 0) + hydroInflow(G, u.p, tk) - out)));
          }
        }
      }
      if (h === 2 * c || capH > capCols[c]) (capCols[c] = Math.max(capCols[c], capH)), (baseCols[c] = baseH);
      outCols[c] = Math.max(outCols[c], outH);
      demCols[c] = Math.max(demCols[c], demH);
      reqCols[c] = Math.max(reqCols[c], reqH);
    }
  }

  let startCost = 0, addStart = 0, nextStart = 0;
  for (const p of targets) {
    const row = eff[p.id];
    const dss = dssOn(G, p);
    let off = p.on || p.onAt != null ? null : p.offAt ?? null; // 1.51.0 DSS の機：計画の中で止めた時刻から冷え具合を数える
    for (let c = 0; c < 12; c++) {
      const prev = c === 0 ? (p.on || p.onAt != null) : row[c - 1] === 1;
      if (prev && row[c] !== 1) off = ctx.t0 + c * 2;
      if (!prev && row[c] === 1) {
        const sc = plantStartCost(G, lc, p, ctx.t0 + c * 2, dss ? planCool(p, off, ctx.t0 + c * 2) : null);
        if (added[p.id][c]) addStart += sc;
        else startCost += sc;
      }
    }
  }
  // 翌朝：指令所の手順で翌日も選ばれる火力を 24 時に止めていれば、翌朝の起動費を足す
  const nextIds = ucNextDayPick(G, lc, day, ctx, R);
  for (const p of targets) {
    if (eff[p.id][11] === 1 || !nextIds.has(p.id)) continue;
    const last = eff[p.id].lastIndexOf(1);
    const off = last >= 0 ? ctx.t0 + (last + 1) * 2 : p.on || p.onAt != null ? ctx.t0 : p.offAt;
    nextStart += plantStartCost(G, lc, p, ctx.t0 + 24, dssOn(G, p) ? (off == null ? 1 : coolAt(ctx.t0 + 24 - off)) : null);
  }
  const tariff = ucTariff(G);
  const lost = lostKwh * tariff;
  const totalFuel = runFuel + startCost + addFuel + addStart;
  return {
    runFuel, startCost, addFuel, addStart, nextStart, lost, lostKwh, tariff, res: R,
    totalFuel, total: totalFuel + nextStart + lost,
    shortCols, shortKw, unservedKw, added, eff, capCols, outCols, demCols, reqCols, baseCols, outBy,
  };
}

// 翌日の 0〜6 時に動いている見込みの火力：指令所の手順（ピークの台数＋1 台）で翌日に選ばれるもの
function ucNextDayPick(G, lc, day, ctx, R) {
  const ids = new Set();
  const t1 = (day + 1) * 24;
  for (let ni = 0; ni < ctx.acNets.length; ni++) {
    const net = ctx.acNets[ni];
    let peak = 0, low = Infinity;
    for (let h = 0; h < 24; h++) (peak = Math.max(peak, ctx.needRes(net, t1 + h, R))), (low = Math.min(low, net.vre?.length ? Math.max(0, ctx.fcDemand(net, t1 + h)) * (1 + G.lossRatio) : ctx.fcDemand(net, t1 + h) * (1 + G.lossRatio)));
    const ready = net.plants.filter((p) => plantReady(p, t1));
    const rough = (p) => isEdThermal(p) && ctrlLinked(G, 'plant', p, ctx.reach);
    const base = ready.filter((p) => !rough(p)).reduce((a, p) => a + capNow(G, p, t1, true, lc), 0);
    for (const id of roughPickIds(G, lc, t1, ready.filter(rough), base, peak, low + netIronKw(G, net, t1))) ids.add(id);
  }
  return ids;
}

export function adoptUcPlan(G, lc, day, rows, res = null) {
  const ctx = ucForecastCtx(G, lc, day);
  const R = res != null && UC_RES_CHOICES.includes(res) ? res : ucResDefault(G);
  const auto = ucAutoPlan(G, lc, day, ctx);
  const cleanRows = {};
  for (const p of auto.targets) cleanRows[p.id] = ucNormalizeRow(G, p, rows[p.id] || auto.rows[p.id], day);
  const autoEval = ucEvalPlan(G, lc, day, auto.rows, ctx, { res: R });
  const userEval = ucEvalPlan(G, lc, day, cleanRows, ctx, { res: R });
  const w = ucErrW(G);
  const e = ucErrE(G, day, w);
  const unlinked = G.plants.filter((p) => isEdThermal(p) && plantReady(p, G.t) && !ctrlLinked(G, 'plant', p, ctx.reach)).length;
  G.ucPlan = {
    day, rows: cleanRows, res: R, w, e, rival: ucRival(G), unlinked,
    autoFuel: autoEval.totalFuel, userFuelEst: userEval.totalFuel, autoTotal: autoEval.total, userTotal: userEval.total,
    flowFc: Object.fromEntries(hydroRegions(G).map((r) => [r, Math.round(flowDayK(G, r, day * 24) * flowDroughtK(G, G.t) * 1000) / 1000])), // 1.27.0 見込みは今日の川の水のまま
    peakFc: Math.max(0, ...ctx.hourDem.map((arr) => arr.reduce((a, b) => a + b, 0))), autoAdded: 0,
  };
  return { ucPlan: G.ucPlan, autoEval, userEval };
}

export function clearUcPlan(G) {
  if (G) G.ucPlan = null;
}

// ---- 1.24.0 運転パネル：予備力まとめ・故障率と損の目安・並び順 dry 比較・変更後の結果記録 ----
function fmtYenShort(v) {
  const av = Math.abs(v || 0);
  if (av >= 1e6) return `${Math.round(av / 1e4).toLocaleString('ja-JP')}万円`;
  if (av >= 1e4) return `${(av / 1e4).toFixed(1).replace(/\.0$/, '')}万円`;
  return `${Math.round(av).toLocaleString('ja-JP')} 円`;
}
function fmtKwhShort(v) {
  const av = Math.abs(v || 0);
  if (av >= 1e6) return `${(av / 1e6).toFixed(1)} GWh`;
  if (av >= 1e3) return `${(av / 1e3).toFixed(av >= 1e4 ? 0 : 1)} MWh`;
  return `${Math.round(av).toLocaleString('ja-JP')} kWh`;
}

// 1.81.0 使用制限の見込み：これから 24 時間の需要を、かけないときと A・B・C で比べる（選ぶ前に出す。いまかけている制限には左右されない）。
// 数えるのは、発電所のある網の町だけ。電気が足りているときの値（損失・負荷遮断・周波数の低下による収益の減りは入れない）。
// 返す値：base { peak, hour, kwh, lim }（lim＝山の時間に、制限のかかる種類が使っている kW）、opts[A|B|C] { peak, hour, kwh, yen }（kwh・yen は 1 日の変化。減れば負）
export function restrictEstimate(G, t = G.t) {
  const live = new Set();
  for (const dc of [false, true]) for (const net of networks(G, t, dc)) if (net.plants.length) for (const n of net.nodes) live.add(n);
  const loads = (G.loads || []).filter((ld) => live.has(ld.town));
  const bustle = bustleAll(G);
  const keys = Object.keys(RESTRICT);
  const base = { peak: 0, hour: t % 24, kwh: 0, lim: 0 };
  const opts = Object.fromEntries(keys.map((r) => [r, { peak: 0, hour: t % 24, kwh: 0, yen: 0 }]));
  for (let k = 0; k < 24; k++) {
    const tt = t + k;
    const c = loadKwCtx(G, tt, true);
    const war = evOn(G, 'priceWar', tt) ? 0.8 : 1;
    let sum = 0, lim = 0;
    const d = Object.fromEntries(keys.map((r) => [r, 0]));
    for (const ld of loads) {
      const raw = loadKwC(G, ld, tt, c);
      sum += raw;
      if (!RESTRICT_TYPES.includes(ld.type)) continue;
      lim += raw;
      const rate = LOADS[ld.type].rate * war * bustleRateK(bustle.get(ld.town));
      for (const r of keys) {
        const x = loadKwC(G, ld, tt, { ...c, r }) - raw;
        d[r] += x;
        opts[r].kwh += x;
        opts[r].yen += x * rate;
      }
    }
    base.kwh += sum;
    if (sum > base.peak) Object.assign(base, { peak: sum, hour: tt % 24, lim });
    for (const r of keys) if (sum + d[r] > opts[r].peak) Object.assign(opts[r], { peak: sum + d[r], hour: tt % 24 });
  }
  return { base, opts };
}
export function reserveSummary(G, lc, t = G.t) {
  const rawNets = [...networks(G, t, false), ...networks(G, t, true)];
  const withPlants = rawNets.filter((net) => net.plants.length > 0);
  const allNets = withPlants.length ? withPlants : networks(G, t, false);
  const netStats = allNets.map((net) => {
    const netLoads = (G.loads || []).filter((ld) => net.nodes.includes(ld.town));
    let peak = 0;
    for (let k = 0; k < 72; k++) {
      const tt = t - k >= 0 ? t - k : t + (k % 24);
      let sum = 0;
      for (const ld of netLoads) sum += loadKw(G, ld, tt);
      if (sum > peak) peak = sum;
    }
    const readyPlants = net.plants.filter((p) => plantReady(p, t) && p.hold <= t);
    const cap = readyPlants.reduce((a, p) => a + capNow(G, p, t, false, lc), 0)
      + (net.bess?.length ? bessFirm(net.bess.filter((p) => plantReady(p, t) && !(p.hold > t)), Array.from({ length: 24 }, (_, k) => netLoads.reduce((a, ld) => a + loadKw(G, ld, t + k), 0))) : 0); // 1.56.0 蓄電池は、山を削れる分だけ
    const biggest = Math.max(0, ...readyPlants.map((p) => unitKwOf(p, capNow(G, p, t, false, lc))));
    const hz = net.dc ? 0 : net.plants.find((p) => p.hz)?.hz || G.hz || 50;
    const townTotals = new Map();
    for (const ld of netLoads) townTotals.set(ld.town, (townTotals.get(ld.town) || 0) + ld.kw);
    const mainTown = [...townTotals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || net.plants[0]?.site;
    const baseName = mainTown ? (nodeOf(G, mainTown)?.name || mainTown) : '';
    const name = baseName ? `${baseName}の網（${net.dc ? '直流' : `${hz} Hz`}）` : net.dc ? '直流の網' : `${hz} Hz の網`;
    return { net, name, hz, dc: !!net.dc, peak, cap, biggest, towns: townTotals.size };
  });
  const acNets = netStats.filter((x) => !x.dc);
  const pool = acNets.length ? acNets : netStats;
  const mainStat = [...pool].sort((a, b) => (b.peak - a.peak) || (b.cap - a.cap))[0] || null;
  const peak = mainStat?.peak || 0;
  const cap = mainStat?.cap || 0;
  const biggest = mainStat?.biggest || 0;
  const need = peak * (1 + (G.reserve || 0));
  const short = need - cap;
  const n1Cap = Math.max(0, cap - biggest);
  const n1Diff = n1Cap - peak;
  const otherPlants = (G.plants || []).filter((p) => !isInv(p.type) && plantReady(p, t) && p.hold <= t && (!mainStat || !mainStat.net.plants.includes(p)));
  return {
    mainNet: mainStat,
    peak,
    cap,
    biggest,
    need,
    short,
    n1Cap,
    n1Diff,
    n1Ok: n1Diff >= -1e-9,
    otherPlants,
    nets: netStats,
  };
}

export function systemFailRatePerDay(G, lc, t = G.t, prev = G.last, maintMode = G.maint, { potential = false } = {}) {
  let sum = 0;
  for (const p of G.plants || []) {
    const active = potential ? p.readyAt <= t && p.downUntil <= t && !p.idle : p.on && p.downUntil <= t;
    if (active) sum += plantFailRate(G, p, t, lc, maintMode);
  }
  for (const l of G.lines || []) {
    if (l.hzTrip || l.readyAt > t || lineCircuits(l, t) <= 0) continue;
    if (l.cableKm > 0) sum += cableCutRate(l, t);
    else sum += lineHazard(G, l, t, lc, maintMode).perDay + ugFailRate(G, l, t, lc, maintMode);
  }
  if (G.bus) for (const [id, n] of busSites(G, t)) if (G.bus[id]) sum += busFailRate(G, id, n, lc, maintMode); // 1.77.0
  for (const s of G.subs || []) {
    if (s.readyAt > t || s.downUntil > t) continue;
    sum += subFailRate(G, s, t, lc, prev?.subs?.[s.town] || 0, maintMode);
  }
  for (const c of G.convs || []) {
    if (c.readyAt > t || c.downUntil > t) continue;
    const util = prev?.convs?.[c.town] || 0;
    const base = convFailBase(G, c, t, lc, util, maintMode);
    sum += c.type === 'mercury' ? arcBackRate(G, c, 'conv', util, t, lc, maintMode) + base * 0.5 : base;
  }
  for (const f of G.fcs || []) {
    if (f.readyAt > t || f.downUntil > t) continue;
    const util = prev?.fcs?.[f.site]?.util || 0;
    const base = fcFailBase(G, f, t, lc, maintMode);
    sum += FCS[f.type]?.arcBack ? arcBackRate(G, f, 'fc', util, t, lc, maintMode) + base * 0.5 : base;
  }
  for (const h of G.hvdcs || []) {
    if (h.readyAt > t || h.downUntil > t) continue;
    if (h.cableKm > 0) sum += cableCutRate(h, t);
    else sum += hvdcFailRate(G, h, t, lc, maintMode);
  }
  return sum;
}

export function maintMaterialSummary(G, lc, t = G.t) {
  const normal = dailyMaint(G, 'normal');
  const defer = dailyMaint(G, 'defer');
  const failDayNormal = systemFailRatePerDay(G, lc, t, G.last, 'normal', { potential: true });
  const failDayDefer = systemFailRatePerDay(G, lc, t, G.last, 'defer', { potential: true });
  const failYearNormal = failDayNormal * YEAR_DAYS;
  const failYearDefer = failDayDefer * YEAR_DAYS;
  let perFail = 0;
  const log = G.failLog || [];
  if (log.length) {
    perFail = log.reduce((a, x) => a + (x.repair || 0) + (x.outageYen || 0), 0) / log.length;
  } else {
    const devs = [...(G.plants || []), ...(G.lines || []), ...(G.subs || []), ...(G.convs || []), ...(G.fcs || []), ...(G.hvdcs || [])].filter((x) => x.readyAt <= t);
    const avgRep = devs.length ? devs.reduce((a, x) => a + repairCost(x), 0) / devs.length : 0;
    const s7 = econSummary(G, '7d');
    const revDay = s7.days > 0 ? s7.rev : s7.hours > 0 ? s7.rev * (24 / s7.hours) : (G.last?.rev || 0) * 24;
    perFail = avgRep + revDay * 0.3;
  }
  return { normal, defer, failDayNormal, failDayDefer, failYearNormal, failYearDefer, perFail };
}

export function evalOrderHourFuel(G, lc, t, sol, prioIds, reach = G.last?.ctrlReach ?? null) {
  const ord = new Map((prioIds || []).map((id, i) => [id, i]));
  let sum = 0;
  for (const r of sol?.results || []) {
    if (r.black || r.noGen) continue;
    const alive = (r.net?.plants || []).filter((p) => r.out?.has(p.id));
    if (!alive.length) continue;
    const sumOut = alive.reduce((a, p) => a + (r.out.get(p.id) || 0), 0);
    const sorted = [
      ...alive.filter((p) => p.type === 'nuclear'),
      ...alive.filter((p) => p.type !== 'nuclear').sort((a, b) => (ord.get(a.id) ?? 1e9) - (ord.get(b.id) ?? 1e9)),
    ];
    const units = sorted.map((p) => ({ p, kw: p.kw, cap: capNow(G, p, t, false, lc), min: plantMin(p) * p.kw }));
    const hasMin = units.some((u) => Math.min(u.min, u.cap) > 1e-9);
    if (sumOut <= 1e-9 && !hasMin) continue;
    const plan = dispatch(units, sumOut);
    if (r.ed && reach) applyEconDispatch(G, lc, t, r.net, units, plan, reach);
    for (const u of units) sum += plantFuelCost(G, lc, u.p, plan.out.get(u.p.id) || 0, t);
  }
  return sum;
}

const cloneVal = (v) => (Array.isArray(v) ? [...v] : v);
function sameRunVal(kind, a, b) {
  if (kind === 'order') return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);
  if (kind === 'reserve') return Math.abs((Number(a) || 0) - (Number(b) || 0)) <= 1e-6;
  return a === b;
}
function reserveBeforeSnap(G) {
  const lastDay = (G.econDays || []).slice(-1)[0];
  let fuel = 0, waste = 0;
  if (lastDay && lastDay.h > 0) {
    fuel = lastDay.fuel || 0;
    waste = lastDay.waste || 0;
  } else if ((G.econCur?.h || 0) > 0) {
    const k = 24 / G.econCur.h;
    fuel = (G.econCur.fuel || 0) * k;
    waste = (G.econCur.waste || 0) * k;
  }
  const shed = (G.fqLog || []).filter((e) => (G.t - e.t) < 24 && (e.shed > 0 || e.black)).length;
  return { fuel, waste, shed };
}
function makePendingChg(G, kind, from, to, lastDone = null) {
  const base = { status: 'pending', t: G.t, hours: 0, from: cloneVal(from), to: cloneVal(to), ...(lastDone ? { lastDone } : {}) };
  if (kind === 'order') return { ...base, targetH: 24, acc: { actual: 0, nowDry: 0, prevDry: 0 } };
  if (kind === 'reserve') return { ...base, targetH: 24, before: reserveBeforeSnap(G), acc: { fuel: 0, waste: 0, shed: 0 } };
  if (kind === 'maint') return { ...base, targetH: 24 * 30, acc: { maintDiff: 0, failCount: 0, failRepair: 0, failUnservedYen: 0, expPrevFails: 0 } };
  return { ...base, targetH: 24 * 30, acc: { diff: 0, actual: 0, byFuel: {} } };
}

export function recordRunChange(G, lc, kind, from, to) {
  if (!G || sameRunVal(kind, from, to)) return null;
  G.runChg ||= {};
  const cur = G.runChg[kind];
  if (cur?.status === 'pending') {
    if ((cur.hours || 0) === 0) {
      if (sameRunVal(kind, cur.from, to)) {
        if (cur.lastDone) G.runChg[kind] = { status: 'done', ...cur.lastDone };
        else delete G.runChg[kind];
        return G.runChg[kind] || null;
      }
      cur.to = cloneVal(to);
      return cur;
    }
    finalizeRunChange(G, lc, kind);
  }
  const prevDone = G.runChg[kind]?.status === 'done' ? (() => {
    const { status, ...rest } = G.runChg[kind];
    return rest;
  })() : null;
  G.runChg[kind] = makePendingChg(G, kind, from, to, prevDone);
  return G.runChg[kind];
}

export function finalizeRunChange(G, lc, kind) {
  const chg = G?.runChg?.[kind];
  if (!chg || chg.status !== 'pending') return null;
  const hours = Math.max(1, chg.hours || 0);
  const days = Math.max(1, Math.round(hours / 24));
  const span = hours < 24 ? `${hours}時間` : `${days}日`;
  let headline = '', reason = '', ok = true, title = '', units = ['power-system-U05'];

  if (kind === 'order') {
    const { actual = 0, nowDry = 0, prevDry = 0 } = chg.acc || {};
    const before = Math.max(0, actual + (prevDry - nowDry));
    const after = actual;
    const diff = after - before;
    const diffStr = Math.abs(diff) < 1 ? '±0 円' : `${diff < 0 ? '−' : '+'}${fmtYenShort(diff)}`;
    headline = `並べ替えて${span}：燃料費 ${fmtYenShort(before)} → ${fmtYenShort(after)}（${diffStr}）`;
    if (Math.abs(diff) < 1) reason = '動いている発電所が最低出力か全力で、順番で出力が変わらなかった';
    else if (diff < 0) reason = '燃料費の安い発電所から先に出力を上げられた';
    else reason = '高い発電所を先に使ったので、安い発電所の出力が減った';
    ok = diff <= 1;
    title = '給電の並び順を変えた結果';
    units = ['power-system-U05', 'power-system-U06'];
  } else if (kind === 'reserve') {
    const bf = chg.before || { fuel: 0, waste: 0, shed: 0 };
    const acc = chg.acc || { fuel: 0, waste: 0, shed: 0 };
    const k = hours < 24 ? 24 / hours : 1;
    const aFuel = acc.fuel * k;
    const aWaste = acc.waste * k;
    const aShed = acc.shed;
    headline = `変えて${span}（前の日と比べて）：燃料費 ${fmtYenShort(bf.fuel)} → ${fmtYenShort(aFuel)}・最低出力で捨てた分 ${fmtKwhShort(bf.waste)} → ${fmtKwhShort(aWaste)}・負荷遮断 ${bf.shed} → ${aShed} 回`;
    if (aShed < bf.shed) reason = '予備力を増やして、負荷遮断が減った';
    else if (aShed > bf.shed) reason = '予備力を減らしたあと、負荷遮断が増えた';
    else if (aFuel <= bf.fuel + 1) reason = '負荷遮断はなく、最低出力で回す分や燃料費が減った';
    else reason = '予備力を多くした分、最低出力で回す発電所が増えて燃料費が上がった';
    ok = aShed < bf.shed || (aShed === bf.shed && aFuel <= bf.fuel + 1);
    title = '予備力の目標を変えた結果';
    units = ['power-system-U05', 'denken3-denryoku-U03'];
  } else if (kind === 'maint') {
    const acc = chg.acc || { maintDiff: 0, failCount: 0, failRepair: 0, failUnservedYen: 0, expPrevFails: 0 };
    const failLoss = (acc.failRepair || 0) + (acc.failUnservedYen || 0);
    const md = acc.maintDiff || 0;
    const mdStr = Math.abs(md) < 1 ? '±0 円' : `${md < 0 ? '−' : '+'}${fmtYenShort(md)}`;
    headline = `変えてから${span}：保守費 ${mdStr}・故障 ${acc.failCount || 0}回・${fmtYenShort(failLoss)}（前の方針なら平均 ${(acc.expPrevFails || 0).toFixed(1)}回）`;
    reason = chg.to === 'defer'
      ? '保守費は下がったが、設備の故障率はその間 2.5 倍になっていた'
      : '保守費は上がったが、故障率はふつう（延ばすときの 4 割）に抑えた';
    ok = chg.to === 'normal' ? (acc.failCount || 0) <= (acc.expPrevFails || 0) + 0.5 : (md + failLoss) <= 0;
    title = '点検の方針を変えた結果';
    units = ['denken3-denryoku-U03'];
  } else if (kind === 'fuel') {
    const acc = chg.acc || { diff: 0, actual: 0, byFuel: {} };
    const d = acc.diff || 0;
    const dStr = Math.abs(d) < 1 ? '±0 円' : `${d < 0 ? '−' : '+'}${fmtYenShort(d)}`;
    headline = `変えてから${span}：前の買い方のままより ${dStr}`;
    const entries = Object.entries(acc.byFuel || {});
    const main = entries.sort((a, b) => (b[1].heat || 0) - (a[1].heat || 0))[0]?.[1];
    if (main && main.n > 0) {
      const avgS = main.spotSum / main.n;
      const avgC = main.contractSum / main.n;
      const maxS = main.spotMax || avgS;
      reason = chg.to === 'spot'
        ? `この${span}はスポットの平均 ${avgS.toFixed(2)} が契約の ${avgC.toFixed(2)} より${avgS <= avgC ? '低かった' : '高かった'}。最高 ${maxS.toFixed(2)} の日もあった`
        : `契約の ${avgC.toFixed(2)} は、この${span}のスポットの平均 ${avgS.toFixed(2)} より${avgC <= avgS ? '低かった' : '高かった'}。値段の揺れはなかった`;
    } else {
      reason = `この${span}は火力の運転がなかった`;
    }
    ok = d <= 1;
    title = '燃料の買い方を変えた結果';
    units = ['power-system-U05'];
  }

  const done = { status: 'done', t: chg.t, doneAt: G.t, days, hours, from: chg.from, to: chg.to, ok, headline, reason };
  G.runChg[kind] = done;
  addReport(G, { title, what: `${headline}。${reason}`, ok, units });
  return done;
}

export function runChgDaily(G, lc) {
  const chg = G?.runChg?.maint;
  if (chg?.status === 'pending') {
    chg.acc.maintDiff += dailyMaint(G, G.maint) - dailyMaint(G, chg.from);
  }
}

export function runChgStep(G, lc, t, sol, ctx) {
  const chgs = G?.runChg;
  if (!chgs || typeof chgs !== 'object') return;
  for (const kind of ['order', 'reserve', 'maint', 'fuel']) {
    const chg = chgs[kind];
    if (!chg || chg.status !== 'pending') continue;
    chg.hours = (chg.hours || 0) + 1;
    if (kind === 'order') {
      chg.acc.actual += ctx.opFuel || 0;
      chg.acc.nowDry += ctx.orderNowDry || 0;
      chg.acc.prevDry += ctx.orderPrevDry || 0;
    } else if (kind === 'reserve') {
      chg.acc.fuel += ctx.fuel || 0;
      chg.acc.waste += ctx.wasteSum || 0;
      if (ctx.anyShed || ctx.anyBlack) chg.acc.shed++;
    } else if (kind === 'maint') {
      chg.acc.failCount += ctx.dFails || 0;
      chg.acc.failRepair += ctx.dRepair || 0;
      if ((ctx.anyDown || ctx.anyShed || ctx.anyBlack) && ctx.unserved > 0) {
        chg.acc.failUnservedYen += ctx.unserved * (ctx.avgTariff || 20);
      }
      chg.acc.expPrevFails += systemFailRatePerDay(G, lc, t, G.last, chg.from) / 24;
    } else if (kind === 'fuel') {
      for (const { fk, pf } of ctx.fuelEntries || []) {
        if (fk === 'wood') continue; // 1.85.0 買い方で値段が変わらない
        const fObj = fuelObj(G, fk);
        const uNow = G.fuelPlan === 'spot' ? fObj.spot : contractPrice(G, t, fk);
        const uPrev = chg.from === 'spot' ? fObj.spot : contractPrice(G, t, fk);
        const pfPrev = uNow > 1e-12 ? pf * (uPrev / uNow) : pf;
        chg.acc.diff += pf - pfPrev;
        chg.acc.actual += pf;
        const bf = (chg.acc.byFuel[fk] ||= { spotSum: 0, contractSum: 0, spotMax: 0, n: 0, heat: 0 });
        bf.heat += uNow > 1e-12 ? pf / uNow : 0;
      }
      for (const fk of Object.keys(FUELS)) {
        const fObj = fuelObj(G, fk);
        const cP = contractPrice(G, t, fk);
        const bf = (chg.acc.byFuel[fk] ||= { spotSum: 0, contractSum: 0, spotMax: 0, n: 0, heat: 0 });
        bf.spotSum += fObj.spot;
        bf.contractSum += cP;
        bf.spotMax = Math.max(bf.spotMax, fObj.spot);
        bf.n++;
      }
    }
    if (chg.hours >= chg.targetH) finalizeRunChange(G, lc, kind);
  }
}
