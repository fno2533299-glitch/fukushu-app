// 動く系統の計算（1.15.2）：火力の部分負荷の効率・経済負荷配分（指令所の段 4）・水火力協調（γ）・増分燃料費
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 仕様：Code依頼_1.15.1_経済負荷配分と水火力協調.md。数値のうち「ゲームの値」は史実ではない

import { DAM_HOURS, LOADS, nodeOf, POND_HOURS } from './griddata.js';
import { capNow, dispatch, flowFactor, fuelPrice, loadKw, networks, P, plantEff, plantReady } from './gridnet.js';
import { HZCONV } from './gridevents.js';
import { perfNow } from './gridbuild.js';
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
export const UC_UNITS = ['power-system-U06'];

// 起動費（円）：交流火力（P(p).ac && P(p).coal && start > 0）だけ。直流火力・水力・揚水は 0
export function plantStartCost(G, lc, p, t = G.t) {
  const D = P(p);
  if (!D?.ac || !D?.coal || !(D.start > 0)) return 0;
  return plantFuelCost(G, lc, p, p.kw, t) * D.start * START_K;
}

// 最小停止時間の残り（時間）：全火力（dcCoal 含む）で、通常停止 p.offAt から start 時間以内なら残りを返す
export function minDownLeft(p, t) {
  const D = P(p);
  if (!D?.coal || !(D.start > 0) || p.offAt == null) return 0;
  return t < p.offAt + D.start ? p.offAt + D.start - t : 0;
}

export const econKOf = (G, lc) => 1 - 0.05 * (lc ? perfNow(G, lc, 'econ') : 0);
export const partFactor = (x) => (x <= 1e-12 ? 0 : PART.a + PART.b * x + PART.c * x * x);

// 定格の燃料費単価（円/kWh。研究開発・経済の性能による econK 込み）
export function ratedUnitCost(G, lc, p, t = G.t) {
  if (!P(p)?.coal) return 0;
  return (fuelPrice(G, t, p.site, P(p).fuel || 'coal') / plantEff(p, lc, G)) * econKOf(G, lc);
}

// 1 時間あたりの燃料費（円/h）。出力 0 で 0
export function plantFuelCost(G, lc, p, outKw, t = G.t) {
  if (!P(p)?.coal || !(outKw > 1e-12) || !(p.kw > 0)) return 0;
  const x = outKw / p.kw;
  return p.kw * ratedUnitCost(G, lc, p, t) * partFactor(x);
}

// 部分負荷の効率：定格効率 × x / (a + b x + c x^2)
export function partEff(p, lc, G, x) {
  const e0 = plantEff(p, lc, G);
  if (!(x > 1e-12)) return 0;
  return (e0 * x) / partFactor(x);
}

// 増分燃料費（円/kWh）＝ 定格の燃料費 ÷ kw × (b + 2 c x)
export function incCost(G, lc, p, x, t = G.t) {
  return ratedUnitCost(G, lc, p, t) * (PART.b + 2 * PART.c * x);
}

// 等増分燃料費 λ に対する出力比 x を最低出力〜上限（cap/kw）で挟んで返す
export function xAtLambda(G, lc, p, lam, t = G.t, capKw = p.kw) {
  if (!(p.kw > 0)) return 0;
  const maxX = Math.min(1, capKw / p.kw);
  const minX = Math.min(P(p).min, maxX);
  const base = ratedUnitCost(G, lc, p, t);
  if (!(base > 1e-12)) return maxX;
  const raw = (lam / base - PART.b) / (2 * PART.c);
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
  const lo = Math.min(...ps.map((p) => incCost(G, lc, p, P(p).min, t)));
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
  const TAt = (gam) => thList.reduce((a, p) => a + Math.max(P(p).min * p.kw, Math.min(p.kw, xAtLambda(G, lc, p, gam, t, p.kw) * p.kw)), 0);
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
  const f = flowFactor(G, t);
  return p.type === 'dam' ? p.kw * f * 0.4 : p.kw * f * (POND_HOURS / 24);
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
  const T_gamma = thList.reduce((a, p) => a + Math.max(P(p).min * p.kw, Math.min(p.kw, xAtLambda(G, lc, p, gamma, t0, p.kw) * p.kw)), 0);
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
      if (d > D_peak) (D_peak = d), (tPeak = tk);
    }
    const hour = tPeak % 24;
    const readyRaw = net.plants.filter((p) => plantReady(p, tPeak) && p.hold <= tPeak);
    const ready = [...readyRaw.filter((p) => p.type === 'nuclear'), ...readyRaw.filter((p) => p.type !== 'nuclear')];
    const units = ready.map((p) => ({ p, kw: p.kw, cap: capNow(G, p, tPeak, false, lc), min: P(p).min * p.kw }));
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
    if (!P(marg.p).coal) return { kind: 'hydro', cost: 0, hour, rate, plantId: marg.p.id };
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
    hasHydroData: yHy !== 0 || avgHy !== 0 || peakCutKw > 0.5 || !!G?.ctrl?.hydroCo,
  };
}
