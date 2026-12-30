// 動く系統の計算（1.14.5 で grid.js から分けた）：設備の状態・需要・使用制限・分割地点・系統の形（潮流）・いま何が起きているか
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う

import {
  wireR, convEff, convsAt, DAM_HOURS, DISC_MAX, fcEff, fcsAt, fuelHaul, FUELS, gauss, HAZARD, HVDC, hvdcLoss, hvdcMaxRecv, hvdcName, HYDRO_COND_LOSS_RATE, hydroTurbK, isHydroType, LINE_OPTS, lineCap, lineCapAt, LINES,
  lineKv, lineLmh, LOADS, LOADS_PF_AC, nodeOf, nodesOf, nucInspDays, optOn, plantFuel, plantGov, plantLo, plantMin, plantTop, PLANTS, POND_HOURS, PUMPED_EFF, PUMPED_HOURS, SEASON_DAYS, seasonOf, shuntActiveAt, shuntMvar, SYNC_COND_LOSS_RATE, tanOf, TR, subLossK, subMva,
} from './griddata.js';
import { addReport, fmtKw, HZCONV, lineName, RESTRICT_UNITS, townEvK } from './gridevents.js';
import { perfNow } from './gridbuild.js';
import { applyAfc, ctrlLinked, ctrlLinked5, ctrlReach, ctrlStage } from './gridctrl.js';
import { coolAt, applyEconDispatch, edEnabled, incCost, isEdThermal, dssOn, minDownH, minDownLeft, plantFuelCost, plantStartCost, ratedUnitCost, startH, ucTariff } from './gridecon.js';
import { geoSteam } from './gridgeo.js'; // 1.72.0
import { bioCapK, bioPrice, isBio } from './gridbio.js'; // 1.85.0
import { ccDown, airTemp, ccDownK, ccRunUnits, ccTempK, ccTripN, ccUnits } from './gridcc.js';
import { drAbleKw, drOn } from './gridconsult.js';
import { loadHasGoodPf } from './gridconsult.js';
import { tramLoadFactor, tramVolt } from './gridtrain.js';
import { lampLoadFactor } from './gridlight.js';
import { SURPLUS_HYDRO } from './gridcell.js';
import { hotKw } from './gridhot.js';
import { nightKw } from './gridnight.js';
import { acFlow } from './gridac.js';
import { BESS_DROOP, bessAt, bessPlan, bessRun, bessShadow, bessUsable, isInv, storeMax } from './gridbess.js';
import { inertiaBase, inertiaShort, plantH, spinKw, ROCOF_MAX, rocofN1, rocofOf, sumM } from './gridinertia.js';
import { isVs, vsNightKw, vsRegulate } from './gridvs.js'; // 1.83.0
import { isKeep as isKeepVre, isVre, owNow, roofList, vreKw, vreNetKw, vrePlan } from './gridvre.js';

// ---- 設備の状態 ----
export const P = (p) => PLANTS[p.type];
// 1.12.0 原子力の定期検査：選んだ季節（初期値 0＝春）の最初の 84 日間停止（修理費なし。1.52.0 日数は炉型ごと）
export function nucInspecting(p, t) {
  if (p?.type !== 'nuclear' || p.readyAt > t) return false;
  const s = p.inspectSeason ?? 0;
  if (seasonOf(t) !== s) return false;
  const dayInSeason = Math.floor((t % (24 * SEASON_DAYS)) / 24);
  return dayInSeason < nucInspDays(p);
}
export function nucInspectUntil(p, t) {
  if (!nucInspecting(p, t)) return 0;
  const seasonStart = Math.floor(t / (24 * SEASON_DAYS)) * 24 * SEASON_DAYS;
  return seasonStart + 24 * nucInspDays(p);
}
export function setInspectSeason(G, plantId, season) {
  const p = G.plants.find((x) => x.id === plantId);
  if (!p || p.type !== 'nuclear') return { ok: false, why: '原子力発電所ではない' };
  const s = Number(season);
  if (!(s >= 0 && s <= 3 && Number.isInteger(s))) return { ok: false, why: '季節を選ぶ' };
  if (nucInspecting(p, G.t)) return { ok: false, why: '定期検査の途中は時期を変えられない' };
  p.inspectSeason = s;
  return { ok: true, plant: p, season: s };
}
// 1.36.0 火力の改造の工事中（p.modAt まで）・1.48.0 1 台の水車の取り替え工事中も止まっている扱い
export const plantReady = (p, t) => p.readyAt <= t && p.downUntil <= t && !p.idle && !nucInspecting(p, t) && !(p.switchUntil > t) && !(p.modAt > t) && !(p.turbWork && p.turbWork.units <= 1 && p.turbWork.until > t);
// 1.24.0 運転・一覧共通の発電所状態バッジ（全力／調整運転／最低出力／停止系）
export function plantStatus(G, lc, p) {
  const t = G.t;
  if (nucInspecting(p, t)) return { cls: 'insp', label: '定期検査', bar: null };
  if (p.readyAt > t) return { cls: 'build', label: '工事中', bar: null };
  if (p.modAt > t) return { cls: 'build', label: '改造中', bar: null }; // 1.36.0
  if (p.turbWork && p.turbWork.units <= 1 && p.turbWork.until > t) return { cls: 'build', label: '取り替え中', bar: null }; // 1.48.0
  if (p.downUntil > t) return { cls: 'down', label: '故障', bar: null };
  if (p.hold > t) return { cls: 'down', label: '復旧待ち', bar: null };
  if (p.idle) return { cls: 'idle', label: '休止', bar: null };
  if (p.switchUntil > t) return { cls: 'wait', label: '切替中', bar: null };
  if (isVre(p.type)) { // 1.54.0
    const out = G.last?.plants?.[p.id] || 0, bar = Math.max(0, Math.min(100, (out / Math.max(p.kw, 1)) * 100));
    if ((G.last?.curtail?.[p.id] || 0) > 1e-6) return { cls: 'min', label: '抑制中', bar };
    if (p.type === 'owind' && !(out > 1e-6) && owNow(G, p, Math.max(0, t - 1)).storm) return { cls: 'wait', label: '強風で停止', bar }; // 1.82.0
    return out > 1e-6 ? { cls: 'run', label: '発電中', bar } : { cls: 'wait', label: p.type === 'pv' ? '日射待ち' : '風待ち', bar };
  }
  if (p.type === 'bess') { // 1.56.0
    const out = G.last?.plants?.[p.id] || 0, inn = G.last?.batIn?.[p.id] || 0, bar = Math.max(0, Math.min(100, ((p.store || 0) / storeMax(p)) * 100)); // 棒は残り
    return inn > 0.05 ? { cls: 'pump', label: '充電中', bar } : out > 0.05 ? { cls: 'run', label: '放電中', bar } : { cls: 'wait', label: '待機', bar };
  }
  if ((G.last?.pumpBy?.[p.id] || 0) > 0.05) return { cls: 'pump', label: 'くみ上げ', bar: null };
  if (p.on) {
    const out = G.last?.plants?.[p.id] || 0;
    const cap = Math.max(0, capNow(G, p, t, false, lc));
    const minKw = plantMin(p) * p.kw;
    const bar = Math.max(0, Math.min(100, (out / Math.max(p.kw, 1)) * 100));
    if (out > 1e-6 && (cap > 1e-6 ? out >= cap * 0.98 - 1e-9 : out >= p.kw * 0.98 - 1e-9)) {
      return { cls: 'full', label: '全力', bar };
    }
    if (out <= minKw + 1e-6) return { cls: 'min', label: '最低出力', bar };
    return { cls: 'run', label: '調整運転', bar };
  }
  if (p.onAt != null) return { cls: 'start', label: '起動中', bar: null };
  return { cls: 'wait', label: '待機', bar: null };
}
// 1.8.2：性能は perfNow（学習で決まる性能 ×（1 ＋ 研究開発の段 × 0.04）。1 を超えない）。G がなければ学習の分だけ
// 1.36.0 上限は効率の鎖（改造で伸びる。改造していなければ eff[1] のまま）
export function plantEff(p, lc, G = null) {
  const lo = plantLo(p);
  const hi = plantTop(p);
  return p.proto ? lo : lo + (hi - lo) * perfNow(G, lc, P(p).perf);
}
export function pumpedEff(p, lc = null, G = null) {
  if (!lc) return 0.7;
  const [lo, hi] = PUMPED_EFF;
  return p?.proto ? lo : lo + (hi - lo) * perfNow(G, lc, 'pumped');
}
// ---- 1.27.0 川の流量の日ごとの揺れ（ゲームの値）：地域（地点の tags に snow があれば雪国、なければ太平洋側）ごとに R を持ち、
// 毎日 0 時に R ← R × 0.6 ＋（雨なら 0.25〜0.75）。その日の倍率＝季節の基本 ×（0.7 ＋ R）× 渇水 ----
export const FLOW_REGIONS = ['pac', 'snow'];
export const FLOW_REGION_NAME = { pac: '太平洋側', snow: '雪国' };
export const FLOW_BASE = { pac: [1.0, 1.1, 1.0, 0.6], snow: [1.3, 0.9, 1.0, 0.7] }; // 春・夏（梅雨・台風）・秋・冬
export const FLOW_RAIN = { pac: [0.3, 0.4, 0.3, 0.15], snow: [0.3, 0.35, 0.3, 0.3] }; // 雨の確率
export const FLOW_R0 = 0.3;
export const FLOW_WHY = '雨の日は川の水が増え、晴れが続くと減る。雪国は春に雪解けで増える。流れ込み式はたくわえられないので、その日の水しか使えない';
export const FLOW_STATE_WHY = 'ここでは倍率 1.3 以上を豊水、0.9〜1.3 を平水、0.6〜0.9 を低水、0.6 未満を渇水とした（ゲームの区切り。本来の流況は、1 年のうち 95・185・275・355 日はそれを下回らない流量で決める）';
export const flowRegionOf = (G, site) => (nodeOf(G, site)?.tags || []).includes('snow') ? 'snow' : 'pac';
export const flowR = (G, reg) => (G?.flow?.[reg]?.R ?? FLOW_R0);
// 渇水の出来事を除いたその日の倍率
export const flowDayK = (G, reg, t, R = flowR(G, reg)) => FLOW_BASE[reg][seasonOf(t)] * (0.7 + R);
export function flowDroughtK(G, t) {
  const drought = evOn(G, 'drought', t);
  return drought ? (drought.eased ? 0.55 : 0.4) : 1;
}
export function flowFactor(G, t, p = null) {
  const reg = p?.site ? flowRegionOf(G, p.site) : 'pac';
  return flowDayK(G, reg, t) * flowDroughtK(G, t);
}
// 流況の言葉（ゲームの区切り）
export const flowState = (k) => (k >= 1.3 ? '豊水' : k >= 0.9 ? '平水' : k >= 0.6 ? '低水' : '渇水');
// 種と日と地域から決まる 0〜1（読み込み直しても同じ）
export function flowHash(G, day, salt) {
  let h = ((G?.seed ?? 1) ^ Math.imul(day + 7, 2246822519) ^ Math.imul(salt, 3266489917)) | 0;
  h = (h + 0x6d2b79f5) | 0;
  let x = Math.imul(h ^ (h >>> 15), 1 | h);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}
// その日が雨か（種・日・地域・季節で決まるので、先の日も分かる。1.54.0 太陽光の天気も同じ雨を使う）
export const rainOf = (G, reg, day) => flowHash(G, day, 11 + FLOW_REGIONS.indexOf(reg) * 2) < FLOW_RAIN[reg][seasonOf(day * 24)];
// 1 日に 1 回（0 時）：地域ごとに雨を決めて R を更新し、直近 14 日の倍率を記録する
export function flowDaily(G, t = G.t) {
  const day = Math.floor(t / 24);
  G.flow ||= {};
  if (G.flow.day === day) return;
  const dk = flowDroughtK(G, t);
  const rec = { d: day };
  FLOW_REGIONS.forEach((reg, i) => {
    const prev = G.flow[reg] || { R: FLOW_R0, rain: false };
    const rain = rainOf(G, reg, day);
    const R = prev.R * 0.6 + (rain ? 0.25 + 0.5 * flowHash(G, day, 12 + i * 2) : 0);
    G.flow[reg] = { R: Math.round(R * 1e4) / 1e4, rain };
    rec[reg] = Math.round(flowDayK(G, reg, t) * dk * 1000) / 1000;
  });
  G.flow.day = day;
  G.flow.hist = [...(G.flow.hist || []), rec].slice(-14);
}
// 今ある水力（流れ込み・調整池・ダム）の地域
export function hydroRegions(G) {
  const set = new Set();
  for (const p of G.plants || []) if (['ror', 'pond', 'dam'].includes(p.type)) set.add(flowRegionOf(G, p.site));
  return FLOW_REGIONS.filter((r) => set.has(r));
}
// この1時間に出せる最大（水力は流量しだい。調整池式は池の水まで。揚水は池の水×往復効率）。1.10.0 周波数をそろえる工事の間は 8 割まで
// 1.69.0 この 1 時間に外れた軸の分だけ、見込みの出力と上限を減らす（残りの軸は動き続ける）
function ccAxisCut(u, out, t, info = null) {
  const n = ccTripN(u.p, t);
  if (!n) return;
  const run = Math.max(1, ccRunUnits(u.p, (out.get(u.p.id) || 0) / u.p.kw)), lost = ((out.get(u.p.id) || 0) * Math.min(n, run)) / run;
  out.set(u.p.id, (out.get(u.p.id) || 0) - lost);
  u.cap = Math.max(0, u.cap - (u.p.kw * n) / ccUnits(u.p));
  u.min = Math.min(u.min, u.cap);
  info?.push({ id: u.p.id, site: u.p.site, type: u.p.type, kw: u.p.kw / ccUnits(u.p), out: lost, axis: true });
}
export function capNow(G, p, t, forCommit = false, lc = null) {
  return capRaw(G, p, t, forCommit, lc) * (p.convUntil > t ? HZCONV.capK : 1);
}
function capRaw(G, p, t, forCommit, lc = null) {
  if (isVre(p.type)) return vreKw(G, p, t); // 1.54.0 日射・風で決まる（屋根 roof は PLANTS にない）
  if (p.type === 'ccFire') return p.kw * ccAirK(G, t) * ccDownK(p, t); // 1.69.0 気温と、止まっている軸
  if (isBio(p)) return p.kw * bioCapK(p); // 1.85.0 湿った木では、定格まで出せない
  if (!P(p).ac || P(p).coal) return p.kw;
  if (p.type === 'bess') return Math.min(p.kw, bessUsable(p)); // 1.56.0
  if (p.type === 'geo') return p.kw * geoSteam(p); // 1.72.0 井戸の蒸気の残り
  if (p.type === 'pumped') {
    const eff = pumpedEff(p, lc, G);
    return Math.min(p.kw, (p.store || 0) * eff);
  }
  const f = flowFactor(G, t, p);
  const k = hydroTurbK(G, p);
  const wk = p.turbWork && p.turbWork.until > t ? Math.max(0, (p.turbWork.units - 1) / p.turbWork.units) : 1;
  const capMax = p.kw * k * wk;
  if (p.type === 'ror') return capMax * Math.min(1, f);
  if (p.type === 'dam') {
    const inflow = p.kw * k * f * 0.4;
    return Math.min(capMax, (forCommit ? p.store / 10 : p.store) + inflow);
  }
  const inflow = p.kw * k * f * (POND_HOURS / 24);
  return Math.min(capMax, (forCommit ? p.store / 2 : p.store) + inflow);
}
// 1.69.0 その時刻の気温と、コンバインドサイクルの出力の上限に掛かる割合
export const airNow = (G, t = G.t) => airTemp(seasonOf(t), ((t % 24) + 24) % 24, { heat: !!evOn(G, 'heat', t), cold: !!evOn(G, 'cold', t) });
export const ccAirK = (G, t = G.t) => ccTempK(airNow(G, t));
export const evOn = (G, key, t = G.t) => G.events.find((e) => e.key === key && e.until > t) || null;
export function fuelObj(G, fuel = 'coal') {
  const fk = fuel || 'coal';
  const F = FUELS[fk] || FUELS.coal;
  if (fk === 'wood') return { base: F.base, contract: F.base, spot: F.base }; // 1.85.0 買い方（長期契約・スポット）は関係ない
  if (G?.fuel?.[fk] && typeof G.fuel[fk] === 'object') return G.fuel[fk];
  if (fk === 'coal' && typeof G?.fuel?.contract === 'number') return G.fuel;
  return { base: F.base, contract: F.base, spot: F.base * 0.85 };
}
export function contractPrice(G, t = G.t, fuel = 'coal') {
  const fk = fuel || 'coal';
  const f = fuelObj(G, fk);
  if (fk === 'oil' && G?.events && evOn(G, 'oilShock', t)) {
    return f.contract + Math.max(0, f.base - f.contract) / 2;
  }
  return f.contract;
}
// p：燃料の値段が発電所ごとに違うもの（1.85.0 バイオマス）だけに使う
export function fuelPrice(G, t = G.t, siteId = null, fuel = 'coal', p = null) {
  const fk = fuel || 'coal';
  if (fk === 'wood') return bioPrice(G, p);
  const f = fuelObj(G, fk);
  const unit = G.fuelPlan === 'spot' ? f.spot : contractPrice(G, t, fk);
  return unit * (siteId ? fuelHaul(G, siteId, fk).k : 1); // 円/kWh（熱）
}
// 1.14.1 回線ごとの停止（cDown: [{ id, until, cause }]）と旧 c1Until をまとめて数える
export function downCircuits(l, t) {
  if (!l) return [];
  const list = (l.cDown || [])
    .map((x) => (typeof x === 'number' ? { id: null, until: x, cause: 'anchor' } : x))
    .filter((x) => x && x.until > t);
  if (l.c1Until > t) list.push({ id: null, until: l.c1Until, cause: l.downCause || 'other' });
  return list.sort((a, b) => a.until - b.until);
}
export function lineCircuits(l, t) {
  if (l.downUntil > t) return 0;
  return Math.max(0, l.n - (l.upAt > t ? 1 : 0) - downCircuits(l, t).length);
}
export function lineDownUntil(l, t) {
  if (l.downUntil > t) return l.downUntil;
  if (lineCircuits(l, t) > 0) return 0;
  const times = downCircuits(l, t).map((d) => d.until);
  if (l.upAt > t) times.push(l.upAt);
  return times.length ? Math.min(...times) : 0;
}
const subsAt0 = (G, town, t) => G.subs.filter((s) => s.town === town && s.readyAt <= t && s.downUntil <= t);
// explainStep の間だけ：町ごとの変電所（同じ t）と、地点ごとの線（G.lines の順）を1回だけ作って使い回す
let EX_MEMO = null;
// solve の間も同じ：変電所は solve の中では変わらないので、時刻ごと・町ごとに1回だけ求める（返す配列は書きかえない）
let SV_MEMO = null;
const subsAt = (G, town, t) => {
  let mm;
  if (EX_MEMO && EX_MEMO.G === G && EX_MEMO.t === t) mm = EX_MEMO.subs;
  else if (SV_MEMO && SV_MEMO.G === G) mm = SV_MEMO.byT.get(t) || SV_MEMO.byT.set(t, new Map()).get(t);
  else return subsAt0(G, town, t);
  let m = mm.get(town);
  if (!m) mm.set(town, (m = subsAt0(G, town, t)));
  return m;
};
const linesAt = (G, n) => {
  if (!EX_MEMO || EX_MEMO.G !== G) return G.lines.filter((l) => l.a === n || l.b === n);
  if (!EX_MEMO.at) { const at = (EX_MEMO.at = new Map()); for (const l of G.lines) { (at.get(l.a) || at.set(l.a, []).get(l.a)).push(l); if (l.b !== l.a) (at.get(l.b) || at.set(l.b, []).get(l.b)).push(l); } }
  return EX_MEMO.at.get(n) || [];
};
// 1.42.0 網の変圧器の鉄損（kW。需要によらずいつもかかる）。最低出力の余りを見るときは、需要の見込みに足す（G.lossRatio は割合で 0.5 までなので、大きい変圧器の鉄損を見落とす）
export function netIronKw(G, net, t) {
  if (net.dc) return 0;
  let kw = 0;
  for (const n of net.nodes) for (const s of subsAt(G, n, t)) kw += TR.iron * subMva(s, t) * 1000 * subLossK(s, t);
  return kw;
}
export function lineActive(G, l, t) {
  if (l.hzTrip || l.readyAt > t || lineCircuits(l, t) <= 0) return false; // 1.8.0 周波数違いで切れている線は網に入れない
  if (!LINES[l.kind].hv) return true;
  // 送電線（11 kV 以上）は、町の側に動いている変電所がないとつながらない
  return [l.a, l.b].every((id) => !nodeOf(G, id).town || subsAt(G, id, t).length > 0);
}
export function lineHazard(G, l, t, lc, maint = G.maint) {
  const K = LINES[l.kind];
  const m = { thunder: 1, coast: 1, snow: 1 };
  for (const h of l.hazards) {
    if (h === 'anchor' || !HAZARD[h]) continue;
    if (h === 'snow' && seasonOf(t) !== 3) continue;
    let k = HAZARD[h].k;
    for (const [o, d] of Object.entries(LINE_OPTS)) if (d.hazard === h && optOn(l, o, t)) k = 1 + (k - 1) * d.k;
    m[h] = 1 + (k - 1) * (l.fix?.[h] ?? 1) * (h === 'coast' && l.saltUntil > t ? 0.5 : 1);
  }
  if (evOn(G, 'typhoon', t) && l.hazards.includes('coast')) m.coast *= 3;
  if (evOn(G, 'snowstorm', t) && l.hazards.includes('snow')) m.snow *= 3;
  const liveN = l.upAt > t ? Math.max(0, l.n - 1) : l.n;
  let base = (0.01 * (l.ugKm > 0 ? Math.max(0, l.km - l.ugKm) : l.km)) / 100 * liveN * (1 - 0.5 * perfNow(G, lc, l.cableKm > 0 ? 'cable' : K.perf)) * (l.proto ? 3 : 1) * (maint === 'defer' ? 2.5 : 1);
  if (evOn(G, 'typhoon', t)) base *= 5;
  if (l.overH > 0) base *= 3;
  return { perDay: base * m.thunder * m.coast * m.snow, m };
}

// ---- 需要 ----
// raw：使用制限をかけない、ふだんの需要（1.10.0 使用制限で減らした量を数えるとき）
export function loadKw(G, ld, t, raw = false) {
  const D = LOADS[ld.type];
  const r = raw ? null : restrictOn(G);
  const shape = r && RESTRICT_TYPES.includes(ld.type) ? restrictShape(r, ld.type) : D.shape;
  const s = seasonOf(t);
  let k = shape[t % 24] * (s === 3 ? D.winter : 1) * (D.season ? D.season[s] : 1);
  if (evOn(G, 'heat', t)) k *= ld.type === 'cool' ? 1.4 : 1.15;
  if (evOn(G, 'cold', t)) k *= 1.15;
  const dr = evOn(G, 'drought', t);
  if (dr?.eased) k *= 0.9;
  if (ld.type === 'tram' && ld.train && !ld.train.auto) k *= tramLoadFactor(ld, t); // 1.29.0 チョッパ制御・回生ブレーキ
  if (ld.type === 'lamp' && ld.light && !ld.light.auto) k *= lampLoadFactor(ld); // 1.32.0 売り場の照明：1 − 0.3 × (1 − r)
  if (G.townEv?.length) k *= townEvK(G, ld, t); // 1.31.0 夏祭り・年末の大売り出し
  if (G.night && ld.type === 'home') return ld.kw * k + nightKw(G, ld, t); // 1.59.0 深夜電力の温水器
  return ld.hot ? ld.kw * k + hotKw(ld, t) : ld.kw * k; // 1.55.0 染物工場の湯
}
// 1つの時刻 t で全部の負荷に共通な部分（使用制限・季節・催し）を1回だけ求める。掛ける順は loadKw と同じ
export function loadKwCtx(G, t, raw = false) {
  return { t, r: raw ? null : restrictOn(G), s: seasonOf(t), heat: !!evOn(G, 'heat', t), cold: !!evOn(G, 'cold', t), dr: evOn(G, 'drought', t), tev: !!G.townEv?.length };
}
export function loadKwC(G, ld, t, c) {
  const D = LOADS[ld.type];
  const r = c.r;
  const shape = r && RESTRICT_TYPES.includes(ld.type) ? restrictShape(r, ld.type) : D.shape;
  const s = c.s;
  let k = shape[t % 24] * (s === 3 ? D.winter : 1) * (D.season ? D.season[s] : 1);
  if (c.heat) k *= ld.type === 'cool' ? 1.4 : 1.15;
  if (c.cold) k *= 1.15;
  const dr = c.dr;
  if (dr?.eased) k *= 0.9;
  if (ld.type === 'tram' && ld.train && !ld.train.auto) k *= tramLoadFactor(ld, t); // 1.29.0 チョッパ制御・回生ブレーキ
  if (ld.type === 'lamp' && ld.light && !ld.light.auto) k *= lampLoadFactor(ld); // 1.32.0 売り場の照明：1 − 0.3 × (1 − r)
  if (c.tev) k *= townEvK(G, ld, t); // 1.31.0 夏祭り・年末の大売り出し
  if (G.night && ld.type === 'home') return ld.kw * k + nightKw(G, ld, t); // 1.59.0 深夜電力の温水器
  return ld.hot ? ld.kw * k + hotKw(ld, t) : ld.kw * k; // 1.55.0 染物工場の湯
}
// ---- 1.10.0 使用制限（戦後復興 E4b から、両モード）。渇水などで供給が足りないとき、運転のパネルで1つ選ぶ（いつでも変えられる）。
// 効くのは工場・町の動力の需要だけ（電灯・住宅は変えない。史実の「電灯電力の使用時間の指定」は大口の側だけで表す）。
// A 使用時間の指定：昼（8〜17 時）の 3 割を夜（22〜5 時）へ移す（1日の量と料金は同じ）／B 大口の使用量の制限：どの時間も 0.7 倍／
// C 最大電力の指定：ふだんの山の 7 割で頭打ち。減らした・移した需要は停電に数えない（需要そのものが減る）。それでも足りなければ今の負荷遮断の規則
export const RESTRICT_ERA = 5;
export const RESTRICT = {
  A: { name: '使用時間の指定', short: 'A 使用時間の指定', text: '工場・町の動力の昼（8〜17 時）の 3 割を夜（22〜5 時）へ移す。電鉄は朝夕の山を外せないため昼を少し減らすだけで効きが小さい' },
  B: { name: '大口の使用量の制限', short: 'B 大口の使用量の制限', text: '工場・町の動力・電鉄の需要を、どの時間も 0.7 倍（1日の量が 3 割減る。その分の売電はない）' },
  C: { name: '最大電力の指定', short: 'C 最大電力の指定', text: '工場・町の動力・電鉄の需要を、ふだんの山の 7 割で頭打ち（量は少し減る）' },
};
export const RESTRICT_TYPES = ['factory', 'shop', 'tram'];
export const RESTRICT_K = 0.7;
const R_DAY = (h) => h >= 8 && h <= 17, R_NIGHT = (h) => h >= 22 || h <= 5;
const R_SHAPES = new Map();
export function restrictShape(r, type) {
  const key = `${r}|${type}`;
  if (R_SHAPES.has(key)) return R_SHAPES.get(key);
  const s0 = LOADS[type].shape;
  let s;
  if (r === 'A') {
    if (type === 'tram') {
      // 1.10.4 電鉄は朝夕の山を外せず深夜（運休）へも移せないため、昼（10〜15時）のみ 15% 削るだけで制限の効きが小さい
      s = s0.map((v, h) => (h >= 10 && h <= 15 ? v * 0.85 : v));
    } else {
      const moved = s0.reduce((a, v, h) => a + (R_DAY(h) ? v * (1 - RESTRICT_K) : 0), 0);
      const nN = s0.filter((_, h) => R_NIGHT(h)).length;
      s = s0.map((v, h) => (R_DAY(h) ? v * RESTRICT_K : R_NIGHT(h) ? v + moved / nN : v));
    }
  } else if (r === 'B') s = s0.map((v) => v * RESTRICT_K);
  else {
    const cap = RESTRICT_K * Math.max(...s0);
    s = s0.map((v) => Math.min(v, cap));
  }
  R_SHAPES.set(key, s);
  return s;
}
// いま効いている使用制限（時代が戦後復興より前なら効かない。開発者モードで時代を戻したとき）
export const restrictOn = (G) => (G && G.restrict && RESTRICT[G.restrict] && G.era >= RESTRICT_ERA ? G.restrict : null);
export function setRestrict(G, r) {
  if (r && !RESTRICT[r]) return { ok: false, why: '使用制限を選ぶ' };
  if (r && G.era < RESTRICT_ERA) return { ok: false, why: '使用制限は戦後復興から' };
  G.restrict = r || null;
  if (r) G.restrictUsed = true;
  if (r === 'A' && G.loads.some((l) => l.type === 'tram')) {
    addReport(G, { title: '使用制限 A と電鉄', what: '使用時間の指定（A）にした。電鉄は朝夕の山を外せず運休の深夜へも移せないため、工場や町の動力にくらべて制限の効きが小さい。', units: RESTRICT_UNITS });
  }
  return { ok: true };
}
const loadTan = (ld, acRules = false) => {
  const L = LOADS[ld.type];
  const pf = L.pfFixed && loadHasGoodPf(ld) ? L.pfFixed : acRules ? (LOADS_PF_AC[ld.type] ?? L.pf) : L.pf;
  return tanOf(pf);
};
// 1.41.0 調相運転中の水力（揚水を含む）：G.acRules が true の網で、停止中かつ「調相運転」ON かつくみ上げ中でない水力
export function hydroCondPlants(G, net, t, liveIds = null, pumpingIds = null) {
  if (!G?.acRules || !net) return [];
  return (net.plants || []).filter(
    (p) => isHydroType(p.type) && p.condMode && plantReady(p, t) && !(liveIds ? liveIds.has(p.id) : p.on) && !(pumpingIds?.has(p.id)),
  );
}
// 1.41.0 稼働中の変電所から、いま効いている調相設備（同期調相機・電力用コンデンサ・分路リアクトル）を集める
export function subVarActive(G, net, t) {
  const empty = { syncs: [], caps: [], res: [] };
  if (!G?.acRules || !net) return empty;
  const inNet = new Set(net.nodes || []);
  const syncs = [], caps = [], res = [];
  for (const s of G.subs || []) {
    if (!inNet.has(s.town) || s.readyAt > t || s.downUntil > t || !s.varDev) continue;
    const vd = s.varDev;
    if (vd.sync && !(vd.sync.readyAt > t) && vd.sync.mvar > 0) syncs.push({ sub: s, town: s.town, mvar: vd.sync.mvar });
    const capOn = vd.cap && !(vd.cap.readyAt > t) && shuntMvar(s, vd.cap) > 0 && (vd.cap.auto != null ? vd.cap.auto : shuntActiveAt(vd.cap.mode || 'always', t));
    if (capOn) caps.push({ sub: s, town: s.town, mvar: shuntMvar(s, vd.cap) });
    const reOn = vd.re && !(vd.re.readyAt > t) && shuntMvar(s, vd.re) > 0 && (vd.re.auto != null ? vd.re.auto : shuntActiveAt(vd.re.mode || 'always', t));
    if (reOn) res.push({ sub: s, town: s.town, mvar: shuntMvar(s, vd.re) });
  }
  return { syncs, caps, res };
}
// 町ごとの予測の需要（kW）
export function townForecast(G, t) {
  const m = new Map();
  const lc0 = loadKwCtx(G, t);
  for (const ld of G.loads) m.set(ld.town, (m.get(ld.town) || 0) + loadKwC(G, ld, t, lc0));
  return m;
}

// ---- 1.13.0 地点を2つの側に分けるしくみ（FC・両サイクル発電所のある地点は 50 Hz 側と 60 Hz 側の2節点） ----
export const nodeIdOf = (v) => (typeof v === 'string' && v.includes('@') ? v.split('@')[0] : v);
export const sideOfVNode = (v) => (typeof v === 'string' && v.endsWith('@50') ? 50 : typeof v === 'string' && v.endsWith('@60') ? 60 : null);
export const isSplitSite = (G, id) => (G.fcs || []).some((f) => f.site === id) || (G.plants || []).some((p) => p.site === id && (p.dualHz || p.dualHzAt > 0));
export const lineSideAt = (l, id) => (l.a === id ? l.sideA || null : l.b === id ? l.sideB || null : null);
// isSplitSite と同じ判定を、地点の集合として1回で作る（呼ぶ側の1回の計算の中で使う）
export function splitSites(G) {
  const s = new Set();
  for (const f of G.fcs || []) s.add(f.site);
  for (const p of G.plants || []) if (p.dualHz || p.dualHzAt > 0) s.add(p.site);
  return s;
}
export function lineVEndS(split, l, end) {
  const id = l[end];
  if (!split.has(id)) return id;
  const s = end === 'a' ? l.sideA : l.sideB;
  return s === 50 || s === 60 ? `${id}@${s}` : `${id}@u:${l.id}`;
}
export function lineVEnd(G, l, end) {
  const id = l[end];
  if (!isSplitSite(G, id)) return id;
  const s = end === 'a' ? l.sideA : l.sideB;
  return s === 50 || s === 60 ? `${id}@${s}` : `${id}@u:${l.id}`;
}
export const plantVNodeS = (G, split, p) => (split.has(p.site) ? plantVNode(G, p) : p.site);
export function plantVNode(G, p) {
  if (!isSplitSite(G, p.site)) return p.site;
  if (isInv(p.type)) return townVNode(G, p.site); // 1.54.0 町の側につなぐ（周波数は持たない）
  const s = p.dualHz ? p.dualSide || p.hz : p.hz;
  return s === 50 || s === 60 ? `${p.site}@${s}` : p.site;
}
export const townVNodeS = (G, split, id) => (split.has(id) ? townVNode(G, id) : id);
export function townVNode(G, id) {
  if (!isSplitSite(G, id)) return id;
  let s = G.townSide?.[id];
  if (s !== 50 && s !== 60) {
    const p = (G.plants || []).find((x) => x.site === id && P(x).ac && x.hz);
    s = p ? (p.dualHz ? p.dualSide || p.hz : p.hz) : null;
  }
  if (s !== 50 && s !== 60) {
    const l = (G.lines || []).find((x) => !LINES[x.kind].dc && !x.hzTrip && (x.a === id || x.b === id) && lineSideAt(x, id));
    if (l) s = lineSideAt(l, id);
  }
  return `${id}@${s === 60 ? 60 : 50}`;
}
// ある線を除いたときの相手側端点の周波数（分割地点になったときに既設の線の側を自動で決める）
function netHzExcluding(G, targetId, skipLineId) {
  const adj = new Map();
  for (const l of G.lines) {
    if (l.id === skipLineId || LINES[l.kind].dc || l.hzTrip) continue;
    const va = lineVEnd(G, l, 'a'), vb = lineVEnd(G, l, 'b');
    (adj.get(va) || adj.set(va, []).get(va)).push(vb);
    (adj.get(vb) || adj.set(vb, []).get(vb)).push(va);
  }
  const hzAt = new Map();
  for (const p of G.plants) {
    if (!P(p).ac) continue;
    const h = p.dualHz ? p.dualSide || p.hz : p.hz;
    if (!h) continue;
    const vp = plantVNode(G, p);
    if (!hzAt.has(vp)) hzAt.set(vp, h);
  }
  const starts = isSplitSite(G, targetId) ? [`${targetId}@50`, `${targetId}@60`] : [targetId];
  for (const st of starts) {
    if (hzAt.has(st)) return hzAt.get(st);
    const seen = new Set([st]);
    let ring = [st];
    while (ring.length) {
      const next = [];
      for (const v of ring) for (const m of adj.get(v) || []) if (!seen.has(m)) seen.add(m), next.push(m);
      const hit = next.filter((v) => hzAt.has(v)).map((v) => hzAt.get(v)).sort();
      if (hit.length) return hit[0];
      ring = next;
    }
  }
  return null;
}
export function assignSplitSides(G, siteId) {
  const fallback = (G.plants || []).find((p) => p.site === siteId && P(p).ac && p.hz)?.hz || null;
  for (const l of G.lines || []) {
    if (LINES[l.kind].dc) continue;
    if (l.a === siteId && !l.sideA) {
      const h = netHzExcluding(G, l.b, l.id) || fallback;
      if (h === 50 || h === 60) l.sideA = h;
    }
    if (l.b === siteId && !l.sideB) {
      const h = netHzExcluding(G, l.a, l.id) || fallback;
      if (h === 50 || h === 60) l.sideB = h;
    }
  }
  if (nodeOf(G, siteId)?.town && !G.townSide?.[siteId]) {
    const l = (G.lines || []).find((x) => !LINES[x.kind].dc && (x.a === siteId || x.b === siteId) && lineSideAt(x, siteId));
    const s = fallback || (l ? lineSideAt(l, siteId) : null) || 50;
    (G.townSide ||= {})[siteId] = s;
  }
}
// 地点の詳細から交流の線の接続側（50 Hz 側 / 60 Hz 側）を選ぶ・変える
export function setLineSide(G, lineId, siteId, side) {
  const l = G.lines.find((x) => x.id === lineId);
  if (!l || LINES[l.kind].dc) return { ok: false, why: '交流の線ではない' };
  if (side !== 50 && side !== 60) return { ok: false, why: '50 Hz 側か 60 Hz 側を選ぶ' };
  if (!isSplitSite(G, siteId)) return { ok: false, why: 'この地点は2つの側に分かれていない' };
  if (l.a !== siteId && l.b !== siteId) return { ok: false, why: 'この地点につながる線ではない' };
  if (l.a === siteId) l.sideA = side;
  else l.sideB = side;
  return { ok: true, line: l, side };
}

// ---- 系統の形（つながり）。dc＝直流の網（200 V）、それ以外＝交流の網 ----
export function networks(G, t, dc) {
  const edges = G.lines.filter((l) => !!LINES[l.kind].dc === dc && lineActive(G, l, t));
  const parent = new Map();
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x);
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r);
    parent.set(x, r);
    return r;
  };
  if (dc) {
    for (const n of nodesOf(G)) find(n.id);
    for (const e of edges) parent.set(find(e.a), find(e.b));
    const nets = new Map();
    for (const n of nodesOf(G)) {
      const r = find(n.id);
      if (!nets.has(r)) nets.set(r, { dc: true, nodes: [], vnodes: [], edges: [], plants: [] });
      nets.get(r).nodes.push(n.id);
      nets.get(r).vnodes.push(n.id);
    }
    for (const e of edges) nets.get(find(e.a)).edges.push(e);
    const order = new Map(G.priority.map((id, i) => [id, i]));
    for (const p of G.plants) if (!P(p).ac) nets.get(find(p.site)).plants.push(p);
    for (const net of nets.values()) net.plants.sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
    return [...nets.values()];
  }
  const allV = [];
  const regV = (v) => {
    if (!parent.has(v)) (parent.set(v, v), allV.push(v));
  };
  const split = splitSites(G);
  for (const n of nodesOf(G)) {
    if (split.has(n.id)) (regV(`${n.id}@50`), regV(`${n.id}@60`));
    else regV(n.id);
  }
  for (const e of edges) {
    const va = lineVEndS(split, e, 'a'), vb = lineVEndS(split, e, 'b');
    regV(va);
    regV(vb);
    parent.set(find(va), find(vb));
  }
  const nets = new Map(), inNet = new Map(); // inNet：網ごとの nodes の集合（includes の代わり。並びは同じ）
  for (const v of allV) {
    const r = find(v);
    if (!nets.has(r)) (nets.set(r, { dc: false, nodes: [], vnodes: [], edges: [], plants: [] }), inNet.set(r, new Set()));
    const net = nets.get(r), has = inNet.get(r);
    net.vnodes.push(v);
    const pid = nodeIdOf(v);
    const nd = nodeOf(G, pid);
    if (nd?.town) {
      if (townVNodeS(G, split, pid) === v && !has.has(pid)) (net.nodes.push(pid), has.add(pid));
    } else if (!has.has(pid)) {
      net.nodes.push(pid);
      has.add(pid);
    }
  }
  for (const e of edges) nets.get(find(lineVEndS(split, e, 'a'))).edges.push(e);
  const order = new Map(G.priority.map((id, i) => [id, i]));
  for (const p of G.plants) {
    if (!P(p).ac) continue;
    const vp = plantVNodeS(G, split, p);
    regV(vp);
    const r = find(vp);
    if (!nets.has(r)) nets.set(r, { dc: false, nodes: [p.site], vnodes: [vp], edges: [], plants: [] });
    if (isVre(p.type)) {
      (nets.get(r).vre ||= []).push(p); // 1.54.0 太陽光・風力は、起動停止と割り振りの一覧（plants）に入れず、需要から先に引く
      continue;
    }
    if (p.type === 'bess') {
      (nets.get(r).bess ||= []).push(p); // 1.56.0 蓄電池も、発電機の一覧とは別に持つ
      continue;
    }
    nets.get(r).plants.push(p);
  }
  for (const p of roofList(G, t)) (nets.get(find(townVNodeS(G, split, p.site))).vre ||= []).push(p); // 1.54.1 住宅の屋根（現代だけ）
  for (const net of nets.values()) net.plants.sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
  return [...nets.values()];
}

// ---- 1.37.0 送電線の輪：直流法（Bθ = P）----
// 線のリアクタンス（基準をそろえた値 L[mH] ÷ 回線の数 ÷ kV²。2πf と基準容量は網の中で同じなので省く。流れの分かれ方は変わらない）
export const lineXpu = (e, t) => Math.max(lineLmh(e), 1e-6) / Math.max(1, lineCircuits(e, t)) / lineKv(e) ** 2;
// 表示用：x [Ω]（n 回線で）と、基準 100 MVA の pu
export const lineXohm = (e, hz, n) => (2 * Math.PI * hz * lineLmh(e) * 1e-3) / Math.max(1, n);
export const lineXpu100 = (e, hz, n) => lineXohm(e, hz, n) / (lineKv(e) ** 2 / 100);
// 相差角 δ [°]（直流法）：P [kW] × x。lineXpu の単位をそろえると δ = P × lineXpu × 2πf × 1e-6 [rad]
export const lineDeltaDeg = (e, pKw, hz, t) => ((pKw * lineXpu(e, t) * 2 * Math.PI * hz * 1e-6) * 180) / Math.PI;
// 網の形 → 分解した行列（線の id・端の節点・動いている回線の数・runKv で決まる）。十数件まで覚えておく
const DC_CACHE = new Map();
export function dcModel(G, net, t) {
  // 端の節点（lineVEnd と同じ。分割地点の一覧は先に 1 回だけ作る）
  let vEnd = (e, end) => e[end];
  if (!net.dc && G) {
    const split = new Set([...(G.fcs || []).map((f) => f.site), ...(G.plants || []).filter((p) => p.dualHz || p.dualHzAt > 0).map((p) => p.site)]);
    vEnd = (e, end) => {
      const id = e[end];
      if (!split.has(id)) return id;
      const sd = end === 'a' ? e.sideA : e.sideB;
      return sd === 50 || sd === 60 ? `${id}@${sd}` : `${id}@u:${e.id}`;
    };
  }
  const ends = net.edges.map((e) => [vEnd(e, 'a'), vEnd(e, 'b')]);
  const key = net.edges.map((e, k) => `${e.id}:${ends[k][0]}>${ends[k][1]}:${lineCircuits(e, t)}:${e.kind}:${e.runKv || 0}:${e.km}:${e.cableKm || e.ugKm || 0}${e.clrMh ? `:${e.clrMh}` : ''}${e.srcMh ? `:s${e.srcMh}` : ''}`).join('|');
  let M = DC_CACHE.get(key);
  if (globalThis.__dc) (globalThis.__dc.calls++, M || globalThis.__dc.miss++);
  if (M) return M;
  const ix = new Map();
  for (const [a, b] of ends) for (const v of [a, b]) if (!ix.has(v)) ix.set(v, ix.size);
  const N = ix.size, m = N - 1;
  const x = Float64Array.from(net.edges, (e) => lineXpu(e, t));
  const A = Array.from({ length: m }, () => new Float64Array(m));
  ends.forEach(([va, vb], k) => {
    const i = ix.get(va), j = ix.get(vb), y = 1 / x[k];
    for (const [u, v] of [[i, j], [j, i]]) if (u) { A[u - 1][u - 1] += y; if (v) A[u - 1][v - 1] -= y; }
  });
  // LU 分解（対称・正定値なので並べ替えなし）
  for (let k = 0; k < m; k++) {
    const Ak = A[k];
    for (let i = k + 1; i < m; i++) {
      const Ai = A[i];
      const f = (Ai[k] /= Ak[k]);
      if (!f) continue;
      for (let j = k + 1; j < m; j++) Ai[j] -= f * Ak[j];
    }
  }
  // 輪の中の線か（外しても両端がつながるか）
  const loop = new Uint8Array(ends.length);
  if (ends.length >= N) {
    for (let k = 0; k < ends.length; k++) {
      const par = Array.from({ length: N }, (_, i) => i);
      const f = (q) => { while (par[q] !== q) q = par[q] = par[par[q]]; return q; };
      ends.forEach(([va, vb], j) => { if (j !== k) par[f(ix.get(va))] = f(ix.get(vb)); });
      loop[k] = f(ix.get(ends[k][0])) === f(ix.get(ends[k][1])) ? 1 : 0;
    }
  }
  // θ を解く（get：節点 → 注入〔消費が正〕。基準は最初の節点 θ = 0）
  const solveTh = (get) => {
    const y = new Float64Array(m);
    for (const [v, i] of ix) if (i) y[i - 1] = -get(v);
    for (let i = 0; i < m; i++) { const Ai = A[i]; let s = y[i]; for (let j = 0; j < i; j++) s -= Ai[j] * y[j]; y[i] = s; }
    for (let i = m - 1; i >= 0; i--) { const Ai = A[i]; let s = y[i]; for (let j = i + 1; j < m; j++) s -= Ai[j] * y[j]; y[i] = s / Ai[i]; }
    const th = new Float64Array(N);
    for (let i = 1; i < N; i++) th[i] = y[i - 1];
    return th;
  };
  // 流れ（a → b を正）
  const flowsOf = (th) => Float64Array.from(ends, ([va, vb], k) => (th[ix.get(va)] - th[ix.get(vb)]) / x[k]);
  M = { ix, ends, x, loop, N, solveTh, flowsOf, hasLoop: ends.length >= N };
  if (DC_CACHE.size >= 16) DC_CACHE.delete(DC_CACHE.keys().next().value);
  DC_CACHE.set(key, M);
  return M;
}
// 輪のある網の潮流：p は a → b を正、child は b の側の vnode（treeFlows と同じ形で返す）
function loopFlows(net, inj, G, t) {
  const M = dcModel(G, net, t);
  const fp = M.flowsOf(M.solveTh((v) => inj.get(v)?.p || 0));
  const fq = M.flowsOf(M.solveTh((v) => inj.get(v)?.q || 0));
  const flows = new Map();
  net.edges.forEach((e, k) => flows.set(e.id, { p: fp[k], q: fq[k], child: M.ends[k][1], loop: !!M.loop[k] }));
  return flows;
}
// 網の潮流：inj（vnode → { p, q }。消費が正、発電が負）から、線ごとの流れを求める。
// 木の形（線の数＝節点の数 − 1）は下流の消費を足すだけ。輪のある網は直流法（1.37.0）
function treeFlows(net, inj, G = null, t = 0) {
  if (!net.dc && net.edges.length >= (net.vnodes || net.nodes).length) {
    const t0 = globalThis.__dc ? performance.now() : 0;
    const r = loopFlows(net, inj, G, t);
    if (globalThis.__dc) globalThis.__dc.ms += performance.now() - t0;
    return r;
  }
  const vs = net.vnodes || net.nodes;
  const adj = new Map(vs.map((v) => [v, []]));
  const split = !net.dc && G ? splitSites(G) : null;
  for (const e of net.edges) {
    const va = split ? lineVEndS(split, e, 'a') : e.a;
    const vb = split ? lineVEndS(split, e, 'b') : e.b;
    if (!adj.has(va)) adj.set(va, []);
    if (!adj.has(vb)) adj.set(vb, []);
    adj.get(va).push([vb, e]);
    adj.get(vb).push([va, e]);
  }
  const flows = new Map();
  const seen = new Set();
  const walk = (n, from) => {
    seen.add(n);
    const s = { p: inj.get(n)?.p || 0, q: inj.get(n)?.q || 0 };
    for (const [m, e] of adj.get(n) || []) {
      if (e === from || seen.has(m)) continue;
      const c = walk(m, e);
      c.child = m; // 流れは親 → 子（c.p は子の側の消費の合計）
      flows.set(e.id, c);
      s.p += c.p;
      s.q += c.q;
    }
    return s;
  };
  for (const n of vs) if (!seen.has(n)) walk(n, null);
  return flows;
}
// テスト用：木の形の計算と直流法を、どちらの網でも呼べるように
export const netFlowsTree = (net, inj, G, t = 0) => treeFlows({ ...net, dc: true, edges: net.edges.map((e) => ({ ...e, a: lineVEnd(G, e, 'a'), b: lineVEnd(G, e, 'b') })) }, inj, null, t);
export const netFlowsDc = (net, inj, G, t = 0) => loopFlows(net, inj, G, t);
// 線の損失（kW）：交流は (P²+Q²)R/V²、直流は I²R（R は往復）。P・Q は kW・kvar、V は kV（1.11.0 runKv：500 kV 設計を 275 kV で使うとき）
export function lineLoss(kind, km, n, p, q = 0, runKv = null, wire = null) {
  const K = LINES[kind];
  const kv = runKv || K.kv;
  return ((p * p + q * q) * (((wire ? K.r * wireR(wire) : K.r) * km) / n)) / (kv * kv) / 1000;
}
// 発電所の構内の線（町はずれ 0.3 km）。直流だけ損失を数える（回線は 50 kW ごとに1つ）
const feederLoss = (p, out) => (P(p).ac ? 0 : lineLoss('dc200', 0.3, Math.ceil(p.kw / LINES.dc200.cap), out));

// 給電：運転中の発電機に、優先順位の順に割り振る。最低出力を先に確保し、余りは捨てる（waste）
export function dispatch(units, need) {
  const out = new Map();
  let rest = need;
  for (const u of units) {
    const m = Math.min(u.min, u.cap);
    out.set(u.p.id, m);
    rest -= m;
  }
  const waste = Math.max(0, -rest);
  for (const u of units) {
    if (rest <= 0) break;
    const add = Math.min(u.cap - out.get(u.p.id), rest);
    out.set(u.p.id, out.get(u.p.id) + add);
    rest -= add;
  }
  return { out, waste, short: Math.max(0, rest) };
}
// 1.53.0 調整池・貯水池で、この 1 時間に o kW で動かしたときにあふれる分（kWh）。gridstep.js の池の計算と同じ式
export const SURPLUS_LOSS_K = 1.03; // 余った電気を渡すときの損失の見込み
export function pondRaw(G, p, t, o) {
  return p.store + p.kw * hydroTurbK(G, p) * flowFactor(G, t, p) * (p.type === 'dam' ? 0.4 : POND_HOURS / 24) - o;
}
export const pondMax = (p) => p.kw * (p.type === 'dam' ? DAM_HOURS : POND_HOURS);
export const spillNow = (G, p, t, o) => Math.max(0, pondRaw(G, p, t, o) - pondMax(p));
// 1.42.0 最低出力の余り（waste）を、最低出力で運転している発電機に最低出力の割合で分ける（発電機 → kW）。流れの計算にはこの分を引いた出力を渡す
export function splitWaste(units, out, waste) {
  const m = new Map();
  if (!(waste > 1e-6)) return m;
  const mins = units.filter((u) => u.min > 0 && (out.get(u.p.id) || 0) <= u.min + 1e-6);
  const sumMin = mins.reduce((a, u) => a + u.min, 0);
  if (sumMin > 0) for (const u of mins) m.set(u.p.id, Math.min(out.get(u.p.id) || 0, waste * (u.min / sumMin)));
  return m;
}
const netOfWaste = (out, wMap) => (wMap.size ? new Map([...out].map(([k, v]) => [k, Math.max(0, v - (wMap.get(k) || 0))])) : out);

// 周波数の計算（設計 7章）。ガバナ（調定率・初期値 5%）は各発電機の余裕までしか効かない。負荷制限の機は加わらない。足りない分は負荷の自己制御（2%/Hz）で受ける
export const DROOP = 0.05;
export const KL = 0.02;
export function unitGov(u) {
  if (u?.p) {
    const g = plantGov(u.p);
    return { free: g.mode !== 'limit', droop: g.droop };
  }
  return { free: !(u?.limit || u?.mode === 'limit'), droop: u?.droop > 0 ? u.droop : DROOP };
}
// dP（kW。不足が正）に対する周波数の下がり幅 x（Hz）と、各発電機の増加分
export function freqDrop(units, dP, load, f0) {
  if (dP <= 0) return { x: 0, up: units.map(() => 0) };
  const kl = Math.max(KL * load, 1e-9);
  const unitResp = (u, x) => {
    const g = unitGov(u);
    return g.free && u.head > 0 ? Math.min(u.head, (u.kw * x) / (g.droop * f0)) : 0;
  };
  const resp = (x) => units.reduce((a, u) => a + unitResp(u, x), 0) + kl * x;
  let lo = 0, hi = 0.01;
  while (resp(hi) < dP && hi < 1000) hi *= 2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (resp(mid) < dP) lo = mid;
    else hi = mid;
  }
  return { x: hi, up: units.map((u) => unitResp(u, hi)) };
}
// 系統定数 K（kW/Hz）＝ガバナフリーで余裕のある発電機の K_G ＋ 負荷の K_L
export function systemK(units, load, f0) {
  return units.reduce((a, u) => {
    const g = unitGov(u);
    return g.free && u.head > 0 ? a + u.kw / (g.droop * f0) : a;
  }, 0) + KL * load;
}
export const FREQ = { ok: 0.2, quality: 0.5, shed1: 0.8, shed2: 1.2, black: 2.0, over: 1.0 };
// 不足 dP のときの結果：負荷遮断の段（0・1・2）と全域停電
export function freqOutcome(units, dP, load, f0) {
  let shed = 0;
  let r = freqDrop(units, dP, load, f0);
  const x0 = r.x; // 負荷遮断の前の下がり幅
  if (r.x > FREQ.shed1) {
    shed = 0.1; // 第1段：需要の 10% を切り離す
    r = freqDrop(units, dP - load * 0.1, load * 0.9, f0);
    if (r.x > FREQ.shed2) {
      shed = 0.3; // 第2段：さらに 20%
      r = freqDrop(units, dP - load * 0.3, load * 0.7, f0);
    }
  }
  return { x: r.x, x0, up: r.up, shed, black: r.x > FREQ.black };
}

// 1つの網の1時間分。dem：node → { f（予測）, a（実際）, q（実際の無効電力） }。o.dry：状態を変えない（見込みの計算）
// 1.13.0 FC 用オプション：fcReserveHelp（予備力目標の節減上限 kW）、fcPlanDelta（予測の送受 kW）、fcHelpOut（応援送出 kW）、fcIn/fcOut（実際の受電・送出 kW）、fcInj（vnode → p kW）、alreadyCommitted、onlineOverride
// ---- 1.26.0 段 1〜4 の大まかな自動（指令所の手順）：前日の 0 時に、翌日の見込みのピーク（需要＋予備力）に届く台数を
// 優先順位（段 4 で経済負荷配分なら定格燃料費の安い順）で選び、さらに次の 1 台を足す。選んだ火力は 1 日通して動かす ----
export function roughOrder(G, lc, t, plants) {
  if (edEnabled(G, t)) return [...plants].sort((a, b) => ratedUnitCost(G, lc, a, t) - ratedUnitCost(G, lc, b, t) || a.id.localeCompare(b.id));
  const order = new Map((G.priority || []).map((id, i) => [id, i]));
  return [...plants].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
}
// base：大まかな自動の対象でない発電所で出せる量（kW）。peak：ピークの需要＋予備力（損失込み・kW）
// low：その日の需要のいちばん少ない時間（見込み・損失込み・予備力なし。kW）。1.42.0 次の 1 台を足すとその時間に最低出力の余りが出る（増える）なら足さない
export function roughPickIds(G, lc, t, cands, base, peak, low = null) {
  const ids = [];
  let acc = base;
  const ord = roughOrder(G, lc, t, cands);
  const minOf = (p) => Math.min(plantMin(p) * p.kw, capNow(G, p, t, true, lc));
  let sumMin = 0;
  let i = 0;
  for (; i < ord.length && acc < peak - 1e-9; i++) (acc += capNow(G, ord[i], t, true, lc)), (sumMin += minOf(ord[i])), ids.push(ord[i].id);
  if (i < ord.length && !(low != null && minOf(ord[i]) > 0 && sumMin + minOf(ord[i]) > low + 1e-9)) ids.push(ord[i].id); // 余裕を多めに見る：次の 1 台
  return ids;
}
export const roughNetKey = (net) => [...net.nodes].sort()[0] || '';
export const isRoughStage = (G, t, reach) => !!reach && ctrlStage(G, t) >= 1 && ctrlStage(G, t) < 5;

export function commitNet(G, lc, t, net, fc, o = {}) {
  const ready = net.plants.filter((p) => plantReady(p, t) && p.hold <= t);
  const orderedReady = [...ready.filter((p) => p.type === 'nuclear'), ...ready.filter((p) => p.type !== 'nuclear')];
  const ucPlanEarly = !net.dc && !o.assume && !o.noUcPlan && G.ucPlan?.rows ? G.ucPlan : null;
  const ucResDay = !!ucPlanEarly && Math.floor(t / 24) === ucPlanEarly.day && ucPlanEarly.res != null;
  const baseRes = ucResDay ? ucPlanEarly.res : G.reserve; // 1.26.0 採用した日は腕試しで選んだ予備力
  const reserve = net.dc ? Math.min(baseRes, 0.1) : baseRes;
  const planDelta = o.fcPlanDelta || 0;
  const helpRes = o.fcReserveHelp || 0;
  // 1.54.0 太陽光・風力のある網：fc は太陽光・風力を引いた残りの需要。予備力は需要の全体に対して持つ（昼に残りの需要が 0 に近くても、同期機を残す）
  const vreM = new Map(); // 1.56.0 同じ時刻を何度も聞くので覚えておく
  const vreK = !net.dc && net.vre?.length ? (k) => (vreM.has(k) ? vreM.get(k) : (vreM.set(k, vreNetKw(G, net, t + k)), vreM.get(k))) : null;
  const needBare = (k) => Math.max(0, fc(net, t + k) + planDelta) * (1 + G.lossRatio);
  const need = (k) => {
    const bare = needBare(k);
    const resPart = (vreK ? Math.max(bare, (fc(net, t + k) + planDelta) * (1 + G.lossRatio) + vreK(k)) : bare) * reserve;
    const cut = Math.min(resPart * 0.5, helpRes);
    return bare + resPart - cut;
  };
  const reserveCut = Math.min(needBare(0) * reserve * 0.5, helpRes);
  const committed = [];
  // 1.57.0 慣性を確保する運転：太陽光・風力の出ている時間に、1 台落ちても下がる速さが 2 Hz/s を超えない台数を回す
  const inOn = !!G.inertiaRun && !!vreK && !o.assume;
  const inF0 = inOn ? net.plants.find((p) => p.hz)?.hz || G.hz || 50 : 0;
  const inShort = (k, skip = null) => inertiaShort(G, net, t, committed.filter((c) => c.at <= t + k && c.p !== skip).map((c) => ({ p: c.p, cap: c.cap, min: plantMin(c.p) * c.p.kw })), needBare(k), vreK(k), inF0);
  const dssWasOn = o.dry || o.assume ? [] : ready.filter((p) => p.on && dssOn(G, p)); // 1.51.0 この時間に止めた台数を数える
  const stage5 = ctrlStage(G, t) >= 5 && !!o.ctrlReach;
  const dssAny = !net.dc && ready.some((p) => dssOn(G, p)); // 1.51.0 毎日の起動停止の機があるときは、指令所の段に関係なく、止めるか回すかを費用で比べる
  const track = stage5 || dssAny;
  const need24 = track ? Array.from({ length: 25 }, (_, k) => need(k)) : null;
  const acc24 = track ? new Float64Array(25) : null;
  const addCommitted = (pObj, cap, at) => {
    committed.push({ p: pObj, cap, at });
    if (acc24) {
      const k0 = Math.max(0, at - t);
      for (let k = k0; k <= 24; k++) acc24[k] += cap;
    }
  };
  const accAt = (k) => (acc24 && k <= 24 ? acc24[k] : committed.reduce((a, c) => a + (c.at <= t + k ? c.cap : 0), 0));
  const histLam = track ? (G.lamHist || []).filter((x) => x && x.lam > 0).slice(-1)[0]?.lam ?? null : null;
  const ucPlan = !net.dc && !o.assume && !o.noUcPlan && G.ucPlan?.rows ? G.ucPlan : null;
  const dayNow = Math.floor(t / 24);
  const ucActiveDay = !!ucPlan && dayNow === ucPlan.day;
  const ucPreDay = !!ucPlan && dayNow === ucPlan.day - 1;
  const online = [];
  const commit = new Map();
  const started = [];
  const ucSaved = [];
  const ucPlannedOff = [];
  // 1.26.0 段 1〜4 の大まかな自動（指令所とつながった火力）
  const roughOn = !net.dc && !o.assume && !stage5 && isRoughStage(G, t, o.ctrlReach);
  const isRough = (p) => roughOn && isEdThermal(p) && ctrlLinked(G, 'plant', p, o.ctrlReach);
  const roughOff = [];
  const roughSets = new Map();
  const roughSetOf = (day) => {
    if (roughSets.has(day)) return roughSets.get(day);
    const key = roughNetKey(net) + (o.shadow ? '|蓄' : ''); // 1.56.0 蓄電池なしの見込みは別に覚える
    const cached = G.ucRough?.[day]?.[key];
    let ids = cached;
    if (!ids) {
      const cands = ready.filter((p) => isRough(p));
      const base = ready.filter((p) => !isRough(p)).reduce((a, p) => a + capNow(G, p, t, true, lc), 0);
      let peak = 0, low = Infinity;
      for (let h = 0; h < 24; h++) (peak = Math.max(peak, need(day * 24 + h - t))), (low = Math.min(low, needBare(day * 24 + h - t)));
      ids = roughPickIds(G, lc, t, cands, base, peak, low + netIronKw(G, net, t));
      if (!o.dry) {
        G.ucRough ||= {};
        for (const d of Object.keys(G.ucRough)) if (Number(d) < dayNow) delete G.ucRough[d];
        (G.ucRough[day] ||= {})[key] = ids;
      }
    }
    const set = new Set(ids);
    roughSets.set(day, set);
    return set;
  };
  // 1.26.0 採用した日：つながっていない火力は見込み（外れなし）でしか動かない
  const errK = ucActiveDay && o.ucErrK > 0 ? o.ucErrK : 1;
  // 1.51.0 止めたばかりで温かい DSS の機が間に合うなら、その分を数えに入れて、起動の遅い冷えた機を先に起動しない（朝に入れ替わって起動費が二重にかかるのを防ぐ）
  const noHot = () => 0;
  const hotCap = (p, start) => {
    if (!dssAny || o.assume || p.on || p.onAt != null) return noHot;
    const q = orderedReady
      .filter((x) => x !== p && !x.on && x.onAt == null && x.offAt != null && dssOn(G, x) && startH(G, x, t) < start && !committed.some((c) => c.p === x))
      .map((x) => [startH(G, x, t), capNow(G, x, t, true, lc)]);
    return q.length ? (k) => q.reduce((a, [k0, cap]) => a + (k >= k0 ? cap : 0), 0) : noHot;
  };
  // 1.42.0 最低出力の余りを見る：運転を決めた火力の最低出力（k 時間後）と、それで出る余り・周波数の上がり
  const f0n = net.dc ? 0 : net.plants.find((p) => p.hz)?.hz || G.hz || 50;
  const minOfC = (pp) => (P(pp).coal ? Math.min(plantMin(pp) * pp.kw, capNow(G, pp, t, true, lc)) : 0);
  const kGovOf = (pp) => {
    const g = plantGov(pp);
    return P(pp).ac && g.mode !== 'limit' ? pp.kw / (g.droop * (f0n || 50)) : 0;
  };
  const ucWasteCost = (pp, minKw, kHit, lam) => {
    if (net.dc || !(minKw > 0)) return 0;
    const tariff = ucTariff(G);
    let cost = 0;
    const iron = netIronKw(G, net, t);
    for (let k = 0; k <= kHit; k++) {
      const nb = needBare(k) + iron;
      let sMin = 0, kG = 0;
      for (const c of committed) if (c.at <= t + k) (sMin += minOfC(c.p)), (kG += kGovOf(c.p));
      const wWithout = Math.max(0, sMin - nb), wWith = Math.max(0, sMin + minKw - nb);
      cost += Math.min(minKw, wWith - wWithout) * lam;
      const xWith = wWith / Math.max(kG + kGovOf(pp) + KL * nb, 1e-9), xWithout = wWithout / Math.max(kG + KL * nb, 1e-9);
      if (xWith > FREQ.ok && !(xWithout > FREQ.ok)) cost += nb * tariff * 0.05;
    }
    return cost;
  };
  // 1.41.1 電圧崩壊で網の需要を止めている間（2 時間）は、回っている発電機を止めない（戻したときにすぐ送れるように）
  const vNetCut = !!G.acRules && !net.dc && net.nodes.some((n) => G.vCut?.[n]?.net && G.vCut[n].until > t);
  for (const p of orderedReady) {
    const D = dssOn(G, p) ? { ...P(p), start: startH(G, p, t) } : P(p);
    const cap = capNow(G, p, t, true, lc);
    let want = false, keep = false, wantShort = false, keepShort = false, ucKeep = false, rough = false;
    const row = ucPlan && (ucActiveDay || ucPreDay) ? ucPlan.rows[p.id] : null;
    if (G.acRules && (p.noStop || (vNetCut && p.on))) {
      want = true;
      keep = true;
    } else if (!(row && ucActiveDay) && isRough(p) && !p._wsOff) {
      rough = true;
      const next0 = (dayNow + 1) * 24;
      const selToday = roughSetOf(dayNow).has(p.id);
      const useTomorrow = !(row && ucPreDay);
      const selTomorrow = useTomorrow && roughSetOf(dayNow + 1).has(p.id) && t + D.start + minDownH(G, p) >= next0;
      const busy = !!p.on || p.onAt != null;
      if (selToday || (selTomorrow && (busy || t + D.start >= next0))) (want = true), (keep = true);
      if (row && ucPreDay && D.start > 0) {
        const tf = t + D.start;
        if (Math.floor(tf / 24) === ucPlan.day && row[Math.floor((tf % 24) / 2)]) (want = true), (keep = true);
        if (!p.on && p.onAt != null && Math.floor(p.onAt / 24) === ucPlan.day && row[Math.floor((p.onAt % 24) / 2)]) keep = true;
      }
      if (!keep) roughOff.push({ p, D, cap, wasOn: !!p.on, wasStarting: p.onAt != null, prevOnAt: p.onAt });
    } else if (row && ucActiveDay) {
      const col = Math.floor((t % 24) / 2);
      const planOn = !!row[col];
      keep = planOn;
      want = planOn;
      if (!planOn && D.start > 0) {
        const tf = t + D.start;
        if (!p.on && Math.floor(tf / 24) === ucPlan.day && row[Math.floor((tf % 24) / 2)]) (want = true), (keep = true);
        if (!p.on && p.onAt != null && Math.floor(p.onAt / 24) === ucPlan.day && row[Math.floor((p.onAt % 24) / 2)]) keep = true;
      }
      if (!planOn) ucPlannedOff.push({ p, D, cap, wasOn: !!p.on, wasStarting: p.onAt != null, prevOnAt: p.onAt });
    } else {
      const kU = errK !== 1 && !ctrlLinked(G, 'plant', p, o.ctrlReach) ? errK : 1; // つながっていない火力は見込みで決める
      const hot = ucActiveDay ? noHot : hotCap(p, D.start);
      for (let k = 0; k <= D.start + 4; k++) {
        if (need(k) / kU <= accAt(k) + hot(k) + 1e-9) continue;
        keep = true;
        const bare = needBare(k) / kU > accAt(k) + 1e-9;
        if (bare) keepShort = true;
        if (k >= D.start && k <= D.start + 1) {
          want = true;
          if (bare) wantShort = true;
        }
      }
      if (row && ucPreDay && D.start > 0) {
        const tf = t + D.start;
        if (Math.floor(tf / 24) === ucPlan.day && row[Math.floor((tf % 24) / 2)]) {
          want = true;
          keep = true;
        }
        if (!p.on && p.onAt != null && Math.floor(p.onAt / 24) === ucPlan.day && row[Math.floor((p.onAt % 24) / 2)]) keep = true;
      }
      const wasOn = !!p.on, wasStarting = p.onAt != null;
      if (wasOn && !keep && !o.assume && track && isEdThermal(p) && ((!ucActiveDay && dssOn(G, p)) || (stage5 && ctrlLinked5(G, 'plant', p, o.ctrlReach)))) {
        let kHit = -1;
        for (let k = 0; k <= 24; k++) {
          if (need24[k] > acc24[k] + 1e-9) {
            kHit = k;
            break;
          }
        }
        if (kHit >= 0) {
          const minKw = plantMin(p) * p.kw;
          let lamUse = histLam;
          if (lamUse == null) {
            const margC = [...committed].reverse().find((c) => isEdThermal(c.p));
            lamUse = margC ? incCost(G, lc, margC.p, 0.5, t) : incCost(G, lc, p, plantMin(p), t);
          }
          let keepExtra = (kHit + 1) * Math.max(0, plantFuelCost(G, lc, p, minKw, t) - minKw * lamUse);
          // 1.42.0 回し続ける時間のうち最低出力の余りになる分は売れない（λ で差し引かない）。その余りで 0.2 Hz を超える時間は品質の低下（料金 ×0.95）も費用に入れる
          keepExtra += ucWasteCost(p, minKw, kHit, lamUse);
          const sc = plantStartCost(G, lc, p, t);
          if (keepExtra < sc) {
            keep = true;
            ucKeep = true;
            if (!o.dry && !p._ucKept && stage5) {
              ucSaved.push({ p, save: sc - keepExtra });
              p._ucKept = true;
            }
          }
        }
      }
    }
    if (inOn && !(row && ucActiveDay) && !(keep && want)) {
      for (let k = 0; k <= D.start + 4 && !(keep && want); k++) {
        if (!inShort(k)) continue;
        keep = true;
        if (k >= D.start && k <= D.start + 1) want = true;
      }
    }
    const wasOn = !!p.on, wasStarting = p.onAt != null;
    if (!ucKeep && !o.dry && p._ucKept) p._ucKept = false;
    const md = !wasOn && !wasStarting ? minDownLeft(G, p, t) : 0;
    commit.set(p.id, { want, keep, wantShort, keepShort, minDown: md, ucKeep, ...(rough ? { rough: true } : {}) });
    let on = p.on, onAt = p.onAt, offAt = p.offAt ?? null;
    if (o.assume) on = true;
    else if (on && !keep) (on = false), (offAt = t);
    else if (!on && onAt == null && want) {
      if (!(md > 0)) {
        if (D.start === 0) on = true;
        else onAt = t + D.start;
      }
    } else if (!on && onAt != null && !keep) onAt = null;
    if (!on && onAt != null && onAt <= t) (on = true), (onAt = null);
    if (!o.assume && !wasOn && !wasStarting && (on || onAt != null)) {
      const sc = plantStartCost(G, lc, p, t);
      if (sc > 0) started.push({ p, cost: sc });
    }
    if (!o.dry) (p.on = on), (p.onAt = on ? null : onAt), (p.offAt = on ? null : offAt);
    if (on || onAt != null) addCommitted(p, cap, on ? t : onAt);
    if (on) online.push(p);
  }
  // 腕試し採用日：実際の需要で足りなくなる時間は、計画で停止にしていた火力も今の決め方で足す（既に運転・起動中のものを優先して維持）
  // 1.26.0 段 1〜4 の大まかな自動で選ばなかった火力も、実際の需要で足りなくなる時間は同じ決め方で足す
  const addList = [...(ucActiveDay ? ucPlannedOff.map((x) => ({ ...x, uc: true })) : []), ...roughOff];
  if (addList.length && !o.assume) {
    let addedHere = false;
    const offOrdered = [...addList].sort((a, b) => (Number(b.wasOn) - Number(a.wasOn)) || (Number(b.wasStarting) - Number(a.wasStarting)));
    for (const { p, D: D0, cap, wasOn, wasStarting, prevOnAt, uc } of offOrdered) {
      if (p.on || p.onAt != null) continue;
      const dss = dssOn(G, p);
      const D = dss ? { ...D0, start: startH(G, p, t) } : D0;
      const hot = ucActiveDay || wasOn || wasStarting ? noHot : hotCap(p, D.start);
      let needMore = false, wantMore = false, bareMore = false, wantBare = false;
      for (let k = 0; k <= D.start + 4; k++) {
        if (need(k) <= accAt(k) + hot(k) + 1e-9) continue;
        needMore = true;
        const bare = needBare(k) > accAt(k) + 1e-9;
        if (bare) bareMore = true;
        if (k >= D.start && k <= D.start + 1) {
          wantMore = true;
          if (bare) wantBare = true;
        }
      }
      if (!needMore) continue;
      if (wasOn || (wasStarting && prevOnAt != null)) {
        const onNow = wasOn || prevOnAt <= t;
        const onAtNew = onNow ? null : prevOnAt;
        if (!o.dry) (p.on = onNow), (p.onAt = onAtNew), (p.offAt = null);
        addCommitted(p, cap, onNow ? t : onAtNew);
        if (onNow) online.push(p);
        commit.set(p.id, { want: wantMore, keep: true, wantShort: wantBare, keepShort: bareMore, minDown: 0, ucKeep: false });
        continue;
      }
      if (!uc && !wantMore) continue; // 大まかな自動：起動は間に合う時刻に（今の自動と同じ決め方）
      const md = minDownLeft(G, p, t);
      if (md > 0) {
        if (!uc) commit.set(p.id, { ...commit.get(p.id), want: true, wantShort: wantBare, minDown: md });
        continue;
      }
      const onNow = D.start === 0;
      const onAtNew = onNow ? null : t + D.start;
      const sc = plantStartCost(G, lc, p, t);
      if (!o.dry) (p.on = onNow), (p.onAt = onAtNew), (p.offAt = dss ? p.offAt : null);
      if (sc > 0) started.push({ p, cost: sc });
      addCommitted(p, cap, onNow ? t : onAtNew);
      if (onNow) online.push(p);
      commit.set(p.id, { want: wantMore, keep: true, wantShort: wantBare, keepShort: bareMore, minDown: 0, ucKeep: false });
      if (uc) addedHere = true;
    }
    if (addedHere && !o.dry && !o.shadow) ucPlan.autoAdded = (ucPlan.autoAdded || 0) + 1;
  }
  // 1.42.0 最低出力の余りが出る時間に止める（段 0〜5。腕試しの計画の日は除く）：運転を続ける火力の最低出力の和が見込みの需要（損失込み・予備力なし）より大きいとき、
  // 最小停止 0 の火力（石炭火力〔汽力〕・直流火力）を最低出力の大きい順に、抜いても起動時間までの需要＋予備力に届くなら止める。止めた機は要る時刻に今の決め方で起動される
  if (!net.dc && !o.assume && !ucActiveDay) {
    let sumMin = online.reduce((a, pp) => a + minOfC(pp), 0);
    const iron = netIronKw(G, net, t);
    const nb0 = needBare(0) + iron;
    if (sumMin > nb0 + 1e-6) {
      const ordIdx = new Map(orderedReady.map((pp, i) => [pp.id, i]));
      const cands = online
        .filter((pp) => P(pp).coal && P(pp).ac && minDownH(G, pp) === 0 && minOfC(pp) > 0 && !commit.get(pp.id)?.ucKeep && !(G.acRules && (pp.noStop || vNetCut)) && !o.trip?.has(pp.id))
        .sort((a, b) => minOfC(b) - minOfC(a) || (ordIdx.get(b.id) ?? 0) - (ordIdx.get(a.id) ?? 0));
      for (const pp of cands) {
        if (!(sumMin > nb0 + 1e-6)) break;
        const ci = committed.findIndex((c) => c.p === pp);
        if (ci < 0) continue;
        const cap = committed[ci].cap;
        let ok = true;
        for (let k = 0; k <= startH(G, pp, t); k++) if (need(k) + iron > accAt(k) - cap + 1e-9) (ok = false);
        if (ok && inOn) for (let k = 0; k <= startH(G, pp, t) && ok; k++) if (inShort(k, pp)) ok = false; // 1.57.0
        if (!ok) continue;
        // 1.51.0 DSS の機は、減る無駄（売れない最低出力の燃料と、0.2 Hz を超える時間の値引き）が、また動かす起動費に届くときだけ止める
        if (dssOn(G, pp)) {
          const mk = minOfC(pp), mkFuel = plantFuelCost(G, lc, pp, mk, t);
          let save = 0;
          for (let k = 0; k <= 10; k++) {
            const nb = needBare(k) + iron;
            let sMin = 0, kG = 0;
            for (const c of committed) if (c.at <= t + k) (sMin += minOfC(c.p)), (kG += kGovOf(c.p));
            const w = sMin - nb;
            if (!(w > 0)) break;
            save += (Math.min(mk, w) / mk) * mkFuel;
            if (w / Math.max(kG + KL * nb, 1e-9) > FREQ.ok) save += nb * ucTariff(G) * 0.05;
          }
          if (save < plantStartCost(G, lc, pp, t)) continue;
        }
        committed.splice(ci, 1);
        if (acc24) for (let k = 0; k <= 24; k++) acc24[k] -= cap;
        online.splice(online.indexOf(pp), 1);
        commit.set(pp.id, { ...(commit.get(pp.id) || {}), want: false, keep: false, wasteOff: true });
        if (!o.dry) (pp.on = false), (pp.onAt = null), (pp.offAt = t), (pp._wsOff = true);
        sumMin -= minOfC(pp);
      }
    }
    // 1.58.0 低負荷運転に改造した DSS の機は、余りがなくても、止めておける時間に最低出力で回す損（最低出力の燃料 − ほかの機で作る燃料）が起動費を超えるなら止める
    // （改造すると余りが消えて、効率の低い 15% で昼じゅう回り続けるため。改造した機がなければ何もしない。慣性を確保する運転の間は、台数を保つほうが安いので使わない）
    if (acc24 && !inOn && online.length > 1 && online.some((pp) => pp.low && dssOn(G, pp))) {
      // 給電の順のうしろの機から見る。動かし直すかどうかは、順が前の機だけを数えて決めるので（上の keep・want）、止めておける時間も同じ数え方にする（止めてすぐ動かし直すのを防ぐ）
      const ordIdx = new Map(orderedReady.map((pp, i) => [pp.id, i]));
      const cands = online
        .filter((pp) => pp.low && dssOn(G, pp) && isEdThermal(pp) && !commit.get(pp.id)?.ucKeep && !(G.acRules && (pp.noStop || vNetCut)) && !o.trip?.has(pp.id))
        .sort((a, b) => (ordIdx.get(b.id) ?? 0) - (ordIdx.get(a.id) ?? 0));
      for (const pp of cands) {
        const ci = committed.findIndex((c) => c.p === pp);
        const others = online.filter((x) => x !== pp && isEdThermal(x));
        if (ci < 0 || !others.length) continue;
        const cap = committed[ci].cap, h1 = startH(G, pp, t), before = committed.filter((c) => (ordIdx.get(c.p.id) ?? 0) < ordIdx.get(pp.id));
        let off = 0; // 止めておける時間
        while (off <= 24 && need24[off] + iron <= before.reduce((a, c) => a + (c.at <= t + off ? c.cap : 0), 0) + 1e-9) off++;
        if (off <= h1) continue;
        const mk = minOfC(pp), lam = Math.max(...others.map((x) => incCost(G, lc, x, 0.5, t)));
        if (off * (plantFuelCost(G, lc, pp, mk, t) - mk * lam) < plantStartCost(G, lc, pp, t, coolAt(off))) continue;
        committed.splice(ci, 1);
        for (let k = 0; k <= 24; k++) acc24[k] -= cap;
        online.splice(online.indexOf(pp), 1);
        commit.set(pp.id, { ...(commit.get(pp.id) || {}), want: false, keep: false, lowOff: true });
        if (!o.dry) (pp.on = false), (pp.onAt = null), (pp.offAt = t), (pp._wsOff = 2);
      }
    }
  }
  for (const p of net.plants) if (!o.dry && p._wsOff && (p.on || p.onAt != null)) delete p._wsOff;
  for (const p of net.plants) if (!o.dry && !ready.includes(p) && !(p.hold > t)) (p.on = false), (p.onAt = null), (p.offAt = null), (p._ucKept = false);
  const readyCap = ready.reduce((s, p) => s + capNow(G, p, t, false, lc), 0);
  return { ready, orderedReady, online, commit, readyCap, reserveCut, started, ucSaved, dssOff: dssWasOn.filter((p) => !p.on).length };
}

function runNet(G, lc, t, net, dem, fc, o) {
  let splitM = null; const split = () => splitM || (splitM = splitSites(G)); // この runNet の中だけ使う
  const res = { out: new Map(), served: new Map(), flows: new Map(), loss: 0, waste: 0, x: 0, over: false, shed: 0, black: false, noGen: false, tripped: [], cap: 0, load: 0, f: 0, commit: new Map(), readyCap: 0, reserveCut: 0, fcIn: o.fcIn || 0, fcOut: o.fcOut || 0, fcSaved: false };
  // 1.6.0：周波数は網ごと（発電機の周波数。古い島は島の周波数）
  const f0 = net.dc ? 0 : net.plants.find((p) => p.hz)?.hz || G.hz || 50;
  res.hz = net.dc ? 0 : f0;
  const towns = net.nodes.filter((n) => dem.has(n));
  let A = towns.reduce((s, n) => s + dem.get(n).a, 0);
  const F = towns.reduce((s, n) => s + dem.get(n).f, 0);
  res.load = A;
  res.f = F;
  const blackout = !net.dc && (towns.some((n) => (G.black[n] || 0) > t) || net.plants.some((p) => p.hold > t));
  const cm = o.alreadyCommitted ? o.committed : commitNet(G, lc, t, net, fc, o);
  const ready = cm.ready;
  const online = o.onlineOverride || cm.online;
  // 1.54.0 太陽光・風力：同期の発電機が動いている網だけ（パワーコンディショナは網の電圧に合わせて動く）
  let vre = null, vreOut = null;
  let bs = null, batOut = null; // 1.56.0 蓄電池も同じ
  res.commit = cm.commit;
  res.readyCap = cm.readyCap; // 1.7.4 網ごとの予備力（使える発電機の合計）
  res.reserveCut = cm.reserveCut || 0;
  res.started = cm.started || [];
  res.ucSaved = cm.ucSaved || [];
  res.dssOff = cm.dssOff || 0;
  const reserve = net.dc ? Math.min(G.reserve, 0.1) : G.reserve;
  const fcOut = o.fcOut || 0;
  const fcIn = o.fcIn || 0;
  const calcVarLoss = (liveSet, pumpSet) => {
    const map = new Map();
    let sum = 0;
    if (net.dc || !G.acRules) return { map, sum };
    const kSync = SYNC_COND_LOSS_RATE * (1 - DISC_MAX * perfNow(G, lc, 'var'));
    for (const sc of subVarActive(G, net, t).syncs) {
      const kw = sc.mvar * 1000 * kSync;
      if (kw > 0) {
        const vn = townVNodeS(G, split(), sc.town);
        map.set(vn, (map.get(vn) || 0) + kw);
        sum += kw;
      }
    }
    for (const p of hydroCondPlants(G, net, t, liveSet, pumpSet)) {
      const kw = p.kw * HYDRO_COND_LOSS_RATE;
      if (kw > 0) {
        const vn = plantVNodeS(G, split(), p);
        map.set(vn, (map.get(vn) || 0) + kw);
        sum += kw;
      }
    }
    return { map, sum };
  };
  const onlineIds0 = new Set(online.filter((p) => !o.trip?.has(p.id)).map((p) => p.id));
  const vl0 = calcVarLoss(onlineIds0, null);
  if (A <= 0 && F <= 0 && !(fcOut > 1e-6) && !(fcIn > 1e-6) && !(vl0.sum > 1e-6)) return res;
  if (blackout) {
    res.black = true;
    for (const n of towns) res.served.set(n, 0);
    return res;
  }

  // 予定の給電（予測の需要＋損失の見込み）。損失は一度流れを解いて見積もる
  const mk = (p) => ({ p, kw: p.kw, cap: capNow(G, p, t, false, lc), min: plantMin(p) * p.kw, head: 0 });
  const units = online.map(mk);
  res.cap = units.reduce((s, u) => s + u.cap, 0);
  if (net.vre?.length && !net.dc) {
    if (units.some((u) => !o.trip?.has(u.p.id))) vre = vrePlan(G, net, t, units, ready, (p) => capNow(G, p, t, false, lc));
    else res.vreOff = true;
    if (vre) (res.cap += vre.V), (res.readyCap += vre.V);
  }
  let floorB = 0;
  if (net.bess && !net.dc && units.some((u) => !o.trip?.has(u.p.id))) {
    bs = bessRun(net, t);
    if (bs) (res.cap += bs.able), (res.readyCap += bs.able), (res.bess = bs);
    floorB = units.reduce((a, u) => a + (isKeepVre(u.p.type) ? u.cap : Math.min(u.min, u.cap)), 0);
  }
  // 1.28.0 需給調整契約：運転中（この時間に止まったものを除く）の発電機の余力が、需要 × 予備力の目標に届かない時間は、契約した町の工場の需要を調整できる分だけ下げる（負荷遮断より先）
  res.dr = new Map();
  res.drKw = 0;
  const drAble = !net.dc && !o.noDr && A > 0
    ? towns.filter((n) => drOn(G, n)).map((n) => {
        const d = dem.get(n);
        return [n, Math.max(0, Math.min(drAbleKw(G, n, t), d.genRemA ?? d.a, d.a))];
      }).filter(([, v]) => v > 1e-6)
    : [];
  const drSumAble = drAble.reduce((s, [, v]) => s + v, 0);
  // 調整できる分のうち use kW を、町ごとに調整できる分の割合で分けて下げる
  const drUse = (use) => {
    if (!(use > 1e-6) || !(drSumAble > 0)) return 0;
    for (const [n, v] of drAble) res.dr.set(n, (res.dr.get(n) || 0) + (v / drSumAble) * use);
    res.drKw += use;
    A = Math.max(0, A - use);
    return use;
  };
  if (drAble.length) {
    const capAlive = units.reduce((s, u) => s + (o.trip?.has(u.p.id) ? 0 : u.cap), 0) + (vre ? vre.V : 0) + (bs ? bs.able : 0);
    const k = (1 + (G.lossRatio || 0)) * (1 + reserve);
    const short = A * k - capAlive; // 予備力の目標まで足りない kW（損失込み）
    if (short > 1e-6) drUse(Math.min(drSumAble, short / k)); // 足りない分だけ（調整できる分まで）
  }
  const drK = (n) => {
    const v = res.dr.get(n);
    if (!v) return 1;
    const a = dem.get(n).a;
    return a > 1e-9 ? Math.max(0, 1 - v / a) : 1;
  };
  // 町（vnode）に出入りする 11 kV 以上の線（変電所の出入りに使う。1.37.0 毎回たどらないよう先に作る。線の順はそのまま）
  let hvAt = null;
  const hvLinesAt = (vn) => {
    if (!hvAt) {
      hvAt = new Map();
      for (const e of net.edges) {
        if (!LINES[e.kind].hv) continue;
        const va = lineVEndS(split(), e, 'a'), vb = lineVEndS(split(), e, 'b');
        for (const v of va === vb ? [va] : [va, vb]) (hvAt.get(v) || hvAt.set(v, []).get(v)).push(e);
      }
    }
    return hvAt.get(vn) || [];
  };
  const flowsFor = (out, served, pumpMap = null, varMap = null, surMap = null) => {
    const inj = new Map();
    const add = (n, p, q) => {
      const v = inj.get(n) || { p: 0, q: 0 };
      v.p += p;
      v.q += q;
      inj.set(n, v);
    };
    let Q = 0, Pg = 0;
    const tKey = (n) => (net.dc ? n : townVNodeS(G, split(), n));
    const pKey = (p) => (net.dc ? p.site : plantVNodeS(G, split(), p));
    for (const n of towns) {
      const d = dem.get(n), r = served(n);
      add(tKey(n), d.a * r, d.q * r);
      Q += d.q * r;
    }
    if (varMap) {
      for (const [vn, kw] of varMap) if (kw > 0) add(vn, kw, 0);
    }
    if (o.fcInj) {
      for (const [vn, p] of o.fcInj) if (Math.abs(p) > 1e-9) add(vn, p, 0);
    }
    if (surMap) for (const [n, kw] of surMap) if (kw > 0) add(tKey(n), kw, 0); // 1.53.0 余った電気の契約（電解槽）
    if (pumpMap) {
      for (const p of ready) {
        const pw = pumpMap.get(p.id) || 0;
        if (pw > 0) add(pKey(p), pw, 0);
      }
      if (bs) for (const x of bs.list) if (pumpMap.get(x.p.id) > 0) add(pKey(x.p), pumpMap.get(x.p.id), 0); // 1.56.0 蓄電池の充電
    }
    if (vreOut) for (const x of vre.list) if (vreOut.get(x.p.id) > 1e-9) add(pKey(x.p), -vreOut.get(x.p.id), 0); // 1.54.0 力率 1 で町から送り出す
    if (batOut) for (const x of bs.list) if (batOut.get(x.p.id) > 1e-9) add(pKey(x.p), -batOut.get(x.p.id), 0); // 1.56.0 蓄電池の放電
    for (const u of units) Pg += out.get(u.p.id) || 0;
    let fl = 0;
    const gens = []; // 1.40.0 交流潮流：発電機ごとに inj へ足した分（交流潮流では発電機の無効電力を解き直すので、ここで分けて覚える）
    for (const u of units) {
      const g = out.get(u.p.id) || 0;
      fl += feederLoss(u.p, g);
      const gq = Pg > 0 ? (-Q * g) / Pg : 0;
      add(pKey(u.p), -g + feederLoss(u.p, g), gq);
      gens.push({ id: u.p.id, v: pKey(u.p), kw: u.p.kw, p: g, q: gq, on: !o.trip?.has(u.p.id) });
    }
    const flows = treeFlows(net, inj, G, t);
    let lLoss = fl;
    for (const e of net.edges) {
      const f = flows.get(e.id) || { p: 0, q: 0 };
      const n = lineCircuits(e, t);
      f.loss = lineLoss(e.kind, e.km, n, f.p, net.dc ? 0 : f.q, e.runKv, e.wire);
      const cap1 = net.dc ? lineCap(e) : lineCapAt(e, f0 || 50, t);
      const S = Math.hypot(f.p, net.dc ? 0 : f.q);
      f.util = cap1 * n > 1e-9 ? S / (cap1 * n) : S > 1e-6 ? 99 : 0;
      lLoss += f.loss;
    }
    // 変電所：鉄損はいつも、銅損は負荷率の2乗。町に出入りする送電線（11 kV 以上）の流れの合計が変圧器を通る
    const subs = new Map();
    let subLoss = 0;
    if (!net.dc) {
      for (const n of towns) {
        const ss = subsAt(G, n, t);
        if (!ss.length) continue;
        const vn = tKey(n);
        let sp = 0, sq = 0;
        for (const e of hvLinesAt(vn)) {
          const f = flows.get(e.id);
          const sign = f.child === vn ? 1 : -1; // この町に入ってくる向きを正にする
          sp += sign * f.p;
          sq += sign * f.q;
        }
        const capK = ss.reduce((a, s) => a + subMva(s, t), 0) * 1000;
        const S = Math.hypot(sp, sq);
        const lossK = ss.reduce((a, s) => a + subLossK(s, t) * subMva(s, t), 0) / (capK / 1000);
        const l = (TR.iron * capK + TR.copper * capK * (S / capK) ** 2) * lossK;
        subLoss += l;
        subs.set(n, { util: S / capK, loss: l });
      }
    }
    return { flows, loss: lLoss + subLoss, lineLoss: lLoss, subLoss, subs, inj, gens };
  };
  const F_eff = Math.max(0, F + (o.fcPlanDelta || 0) + (o.fcHelpOut || 0) + vl0.sum);
  const A_eff = Math.max(0, A + fcOut - fcIn + vl0.sum);
  // 1.54.0 太陽光・風力を引いた残りを、同期の発電機に割り振る（揚水にくみ上げる分は足す）
  // 1.56.0 蓄電池：余っているときは太陽光・風力の余りを先にため（揚水より前）、そうでなければ見通しどおりに出す
  if (bs && vre) vre.bat = bs;
  const planAll = (need) => {
    const f = vre ? vre.plan(need) : need;
    if (vre) vreOut = vre.out();
    if (!bs) return f;
    const g = bs.plan(f, floorB, !!vre?.over);
    batOut = new Map([...bs.net()].map(([k, v]) => [k, Math.max(0, v)]));
    return g;
  };
  const chgNow = () => (!vre && !bs ? null : !bs ? (vre.X > 0 ? vre.pump : null) : new Map([...(vre?.pump || []), ...bs.chg]));
  const F1 = planAll(F_eff);
  let plan = dispatch(vre ? vre.order(units) : units, F1);
  applyEconDispatch(G, lc, t, net, units, plan, o.ctrlReach);
  const scale = F_eff > 0 ? A_eff / F_eff : 1;
  const scaleG = vre || bs ? (F1 > 1e-6 ? Math.max(0, F1 + A_eff - F_eff) / F1 : 1) : scale;
  const all1 = () => 1;
  // 1.42.0 損失の見積もりも、最低出力の余り（plan.waste）を引いた出力で流す（余りは線に乗らない）
  const planW = net.dc ? new Map() : splitWaste(units, plan.out, plan.waste);
  const est = flowsFor(new Map([...plan.out].map(([k, v]) => [k, (v - (planW.get(k) || 0)) * scaleG])), res.drKw > 0 ? drK : all1, chgNow(), vl0.map).loss;
  const F2 = F_eff + est / Math.max(scale * scale, 1e-9);
  const F3 = planAll(F2);
  plan = dispatch(vre ? vre.order(units) : units, F3);
  const ed = applyEconDispatch(G, lc, t, net, units, plan, o.ctrlReach);
  if (ed) (res.lambda = ed.lambda), (res.ed = ed);

  // 実際：この時間に止まった発電機（o.trip）を外し、実際の需要との差をガバナが受ける
  const alive = units.filter((u) => !o.trip?.has(u.p.id));
  const govFree = alive.filter((u) => unitGov(u).free).length;
  const govLimit = alive.length - govFree;
  res.govFree = govFree;
  res.govLimit = govLimit;
  const toAliveTuple = (u, head) => {
    const g = unitGov(u);
    return [u.kw, head, g.droop, g.free ? 0 : 1];
  };
  res.tripped = units.filter((u) => o.trip?.has(u.p.id)).map((u) => u.p.id);
  res.trippedInfo = units.filter((u) => o.trip?.has(u.p.id)).map((u) => ({ id: u.p.id, site: u.p.site, type: u.p.type, kw: u.kw, out: plan.out.get(u.p.id) || 0 }));
  for (const u of alive) ccAxisCut(u, plan.out, t, res.trippedInfo); // 1.69.0 1 軸だけ外れたコンバインドサイクル
  const sumOut = alive.reduce((s, u) => s + plan.out.get(u.p.id), 0);
  let R = A + fcOut - fcIn + vl0.sum + est + (vre ? vre.X - vre.use : 0) - (bs ? bs.use : 0);
  let dP = R - sumOut; // 不足が正。最低出力のせいで余っている分（plan.waste）は、もともと捨てる予定
  const out = new Map(alive.map((u) => [u.p.id, plan.out.get(u.p.id)]));
  // 1.54.0 見込みとの差：足りなければ抑えていた分を先に戻す。余れば、火力などを最低まで下げたあとの残りを、揚水 → 抑える の順で受ける
  if (bs && dP < 0) (bs.cut = Math.min(bs.use, -dP)), (bs.use -= bs.cut), (dP += bs.cut); // 1.56.0 見込みより余れば、蓄電池の放電から減らす
  // 1.57.0 慣性：発電機が落ちた直後に周波数の下がる速さが 2 Hz/s を超えると、太陽光・風力のインバータも運転を続けられずに止まる
  if (vre && res.trippedInfo.length && alive.length) {
    const ids = new Set(alive.map((u) => u.p.id)), pumps = new Set([...vre.pump].filter(([, v]) => v > 1e-6).map(([k]) => k));
    const M = sumM(inertiaBase(G, net, t, ids, pumps)) + alive.reduce((a, u) => a + plantH(u.p) * spinKw(u.p, plan.out.get(u.p.id) || 0), 0);
    const lost = res.trippedInfo.reduce((a, x) => a + x.out, 0);
    res.M = M;
    res.rocof = rocofOf(lost, M, f0);
    if (res.rocof > ROCOF_MAX && vre.use > 1e-6) {
      res.vreLost = vre.use; // 止まった太陽光・風力（kW）
      res.vreTrip = vre.trip(); // くみ上げ・充電も外れるので、足りなくなるのは差し引きの分
      dP += res.vreTrip;
    }
  }
  if (vre && !res.vreLost) {
    if (dP > 0) dP -= vre.release(dP);
    else if (dP < 0) {
      const room = alive.reduce((a, u) => a + (isKeepVre(u.p.type) ? 0 : out.get(u.p.id) - Math.min(u.min, u.cap)), 0);
      const e = -dP - room;
      if (e > 1e-9) dP += e - vre.absorb(e, out);
    }
  }
  if (vre || bs) R = sumOut + dP;
  const govPre = net.dc || !net.plants.some(isVs) ? null : new Map(out); // 1.83.0 ガバナが動く前の出力
  let ratio = 1;
  if (!alive.length) {
    if (!net.dc) {
      res.dP = Math.max(0, dP);
      res.freqLoad = Math.max(A, A_eff);
      res.aliveUnits = [];
      res.xAfterShed = 0;
    }
    if (fcIn > 1e-6 && A > 0) {
      ratio = Math.min(1, fcIn / Math.max(A + est, 1e-9));
      res.noGen = ratio < 0.999;
    } else {
      // 動いている発電機がない（起動を待っている・つながっていない）：全域停電ではなく、ただ届かない
      res.noGen = true;
      ratio = 0;
    }
  } else if (net.dc) {
    // 直流：周波数はない。足りない分は電圧の低下（電灯が暗くなる）で表す
    const capSum = alive.reduce((s, u) => s + u.cap, 0);
    const short = Math.max(0, R - capSum);
    const give = dispatch(alive, Math.min(R, capSum));
    for (const u of alive) out.set(u.p.id, give.out.get(u.p.id));
    res.waste = give.waste;
    res.dim = A > 0 ? short / A : 0;
    ratio = Math.max(0, 1 - res.dim); // 足りない分は交流の網が受け持つ。どこからも来なければ、電圧の低下になる（solve）
  } else if (dP > 0) {
    for (const u of alive) u.head = Math.max(0, u.cap - out.get(u.p.id));
    let freqLoad = Math.max(A, A_eff);
    // 1.56.0 残りが 1 時間分以上ある蓄電池は、待機中でも調速機と同じ働きをする（調定率 2%）
    const bg = bs ? bs.govUnits() : [];
    let aliveG = bg.length ? [...alive, ...bg] : alive;
    let fo = freqOutcome(aliveG, dP, freqLoad, f0);
    const K0 = systemK(aliveG, A, f0);
    // 負荷遮断になりそうなら、先に蓄電池の残りを全部使う
    if (bs && fo.shed > 0 && bs.left() > 1e-6) {
      const g = bs.force(dP);
      R -= g;
      dP -= g;
      res.batForce = g;
      aliveG = alive;
      fo = dP > 1e-9 ? freqOutcome(alive, dP, freqLoad, f0) : { x: 0, x0: 0, up: alive.map(() => 0), shed: 0, black: false };
    }
    // 1.28.0 需給調整契約：負荷遮断になりそうなら、先に調整できる分の残りを下げる
    if (fo.shed > 0 && drSumAble - res.drKw > 1e-6) {
      const extra = drUse(Math.min(drSumAble - res.drKw, dP));
      R -= extra;
      dP -= extra;
      freqLoad = Math.max(A, A_eff - extra);
      if (dP > 0) fo = freqOutcome(aliveG, dP, freqLoad, f0);
      else fo = { x: 0, x0: 0, up: aliveG.map(() => 0), shed: 0, black: false };
    }
    res.x = -fo.x;
    res.x0 = fo.x0;
    res.shed = fo.shed;
    res.K = K0;
    res.dP = dP;
    res.freqLoad = freqLoad;
    res.aliveUnits = aliveG.map((u) => toAliveTuple(u, u.head));
    res.govHead = aliveG.reduce((a, u) => a + (unitGov(u).free ? u.head : 0), 0);
    res.govRespKw = fo.up.reduce((a, v) => a + v, 0);
    res.xAfterShed = -fo.x;
    if (fo.black) {
      res.black = true;
      ratio = 0;
      if (!o.dry) {
        // 発電機が保護で外れる → 全域停電。ブラックスタートできる電源があれば 6 時間（段 5＋マイクロ波接続なら 3 時間）、なければ 3 日で復旧
        const bs = net.plants.some((p) => P(p).bs && plantReady(p, t));
        const bsFast = bs && ctrlStage(G, t) >= 5 && net.plants.some((p) => P(p).bs && plantReady(p, t) && ctrlLinked5(G, 'plant', p, o.ctrlReach));
        const until = t + (bsFast ? 3 : bs ? 6 : 72);
        for (const p of net.plants) (p.on = false), (p.onAt = until), (p.hold = until), (p.offAt = null);
        for (const n of towns) G.black[n] = until;
        res.bs = bs;
        res.bsFast = bsFast;
      }
    } else {
      ratio = 1 - fo.shed;
      alive.forEach((u, i) => out.set(u.p.id, out.get(u.p.id) + fo.up[i]));
      // 1.15.0 AFC（指令所の段 3）：負荷遮断の判定（x0）のあと、残ったずれをつながった調整池式・ダムで戻す
      const xb = res.x;
      applyAfc(G, lc, t, net, res, alive, out, { ups: fo.up, reach: o.ctrlReach });
      if (aliveG !== alive) for (let i = alive.length; i < aliveG.length; i++) bs.addUp(aliveG[i].x, fo.up[i] * (res.afc?.kw > 0 && xb ? res.x / xb : 1)); // AFC で戻った分だけ、蓄電池も元に戻る
    }
  } else {
    // 余り：出力を下げる（優先順位の低い順。1.12.0 原子力はいちばん最後に下げる）。下げきれない分は蒸気を逃がす・水を流す
    let sur = -dP;
    const room = alive.reduce((s, u) => s + (out.get(u.p.id) - Math.min(u.min, u.cap)), 0);
    const K = alive.reduce((a, u) => {
      const g = unitGov(u);
      return g.free ? a + u.kw / (g.droop * f0) : a;
    }, 0) + KL * A;
    const kB = bs ? bs.list.reduce((a, x) => a + (x.gov ? x.kw / (BESS_DROOP * f0) : 0), 0) : 0; // 1.56.0 上がる側で働くのは、放電を減らせるときだけ
    res.x = (Math.min(sur, room) + (bs?.cut || 0)) / Math.max(K + (bs?.cut > 0 ? kB : 0), 1e-9);
    res.K = K + kB;
    res.Kbat = kB;
    res.dP = 0;
    res.freqLoad = Math.max(A, A_eff);
    res.aliveUnits = alive.map((u) => toAliveTuple(u, Math.max(0, u.cap - (out.get(u.p.id) || 0))));
    res.govHead = alive.reduce((a, u) => a + (unitGov(u).free ? Math.max(0, u.cap - (out.get(u.p.id) || 0)) : 0), 0);
    res.govRespKw = 0;
    res.xAfterShed = res.x;
    const downOrder = [...alive.filter((u) => u.p.type !== 'nuclear' && !(vre && isKeepVre(u.p.type))).reverse(), ...(vre ? alive.filter((u) => u.p.type !== 'nuclear' && isKeepVre(u.p.type)).reverse() : []), ...alive.filter((u) => u.p.type === 'nuclear').reverse()];
    const cut = new Map();
    for (const u of downOrder) {
      const d = Math.min(sur, out.get(u.p.id) - Math.min(u.min, u.cap));
      out.set(u.p.id, out.get(u.p.id) - d);
      if (d > 0) cut.set(u.p.id, d);
      sur -= d;
    }
    // 1.42.0 下げきれない分は最低出力の余り。直流の網は捨てるだけ。交流の網は、揚水のくみ上げが吸ったあとの残りで周波数が上がる（下の Δf = 余り ÷ K）
    res.waste = Math.max(0, sur);
    applyAfc(G, lc, t, net, res, alive, out, { cut, reach: o.ctrlReach }); // 1.15.0 AFC（上がる側）
  }
  // 1.12.0 揚水のくみ上げ：発電していない揚水に、①余剰（捨てる分）を最優先でくみ上げ、②夜（22〜6時）は系統の余力（予備力を除いた分）でくみ上げる。売電はしない
  res.pump = new Map();
  res.pumpTotal = 0;
  if (!net.dc && !res.black && alive.length) {
    const pumpers = ready.filter((p) => p.type === 'pumped' && (out.get(p.id) || 0) <= 1e-6 && (p.store || 0) < p.kw * PUMPED_HOURS - 1e-6);
    // 1.56.0 蓄電池：余りを先に。夜の余力でためるのは、あすの昼に余る見込みの分を空けた残りまで
    const bats = bs && !(bs.use > 1e-6) ? bs.list.filter((x) => bs.room(x) > 1e-6) : [];
    if (pumpers.length || bats.length) {
      const h = ((t % 24) + 24) % 24;
      const isNight = h >= 22 || h <= 6;
      const suppliers = alive.filter((u) => u.p.type !== 'pumped');
      let nightAvail = 0, rsvLeft = 0; // rsvLeft：予備力に取っておく分（1.83.0 可変速揚水が下げられる分だけ、くみ上げに回せる）
      if (isNight && res.shed === 0) {
        const headSum = suppliers.reduce((a, u) => a + Math.max(0, u.cap - (out.get(u.p.id) || 0)), 0);
        nightAvail = Math.max(0, headSum - A * reserve);
        rsvLeft = headSum - nightAvail;
      }
      let nightRoom = bats.length && net.bp ? Math.max(0, net.bp.C - net.bp.S - net.bp.sur) : 0;
      for (const x of bats) {
        const w = Math.min(bs.room(x), res.waste);
        if (w > 1e-9) (res.waste -= w), bs.chg.set(x.p.id, (bs.chg.get(x.p.id) || 0) + w), (bs.chgSur += w);
        let want = isNight && !(bs.planned > 1e-6) ? Math.min(bs.room(x), nightAvail, nightRoom) : 0;
        if (!(want > 1e-6)) continue;
        nightRoom -= want;
        nightAvail -= want;
        bs.chg.set(x.p.id, (bs.chg.get(x.p.id) || 0) + want);
        for (const u of suppliers) {
          if (want <= 1e-6) break;
          const add = Math.min(Math.max(0, u.cap - (out.get(u.p.id) || 0)), want);
          if (add > 0) out.set(u.p.id, (out.get(u.p.id) || 0) + add), (want -= add);
        }
      }
      for (const p of pumpers) {
        let got = vre?.pump.get(p.id) || 0; // 1.54.0 太陽光・風力の余りでくみ上げる分（もう割り振りに入っている）
        let room = Math.min(p.kw, p.kw * PUMPED_HOURS - (p.store || 0)) - got;
        if (res.waste > 1e-6 && room > 1e-6) {
          const wTake = Math.min(room, res.waste);
          res.waste -= wTake;
          room -= wTake;
          got += wTake;
        }
        if (isNight && nightAvail > 1e-6 && room > 1e-6) {
          let want = isVs(p) ? vsNightKw(G, p, got, room, nightAvail, rsvLeft) : Math.min(room, nightAvail);
          if (want > nightAvail) (rsvLeft -= want - nightAvail), (nightAvail = want);
          for (const u of suppliers) {
            if (want <= 1e-6) break;
            const head = Math.max(0, u.cap - (out.get(u.p.id) || 0));
            const add = Math.min(head, want);
            if (add > 0) {
              out.set(u.p.id, (out.get(u.p.id) || 0) + add);
              want -= add;
              nightAvail -= add;
              got += add;
            }
          }
        }
        if (got > 1e-6) {
          res.pump.set(p.id, got);
          res.pumpTotal += got;
        }
      }
    }
  }
  if (govPre && res.pumpTotal > 1e-6 && net.plants.some(isVs)) vsRegulate(G, lc, t, net, res, out, govPre, o.ctrlReach); // 1.83.0 くみ上げ中の可変速揚水が周波数のずれを受ける
  // 1.56.0 蓄電池の差し引き（同じ時間に充電と放電の両方はしない）。充電は揚水のくみ上げと同じ所に入れて流す
  if (bs) {
    if (res.black || !alive.length) bs.off();
    res.bat = bs.net();
    batOut = new Map([...res.bat].map(([k, v]) => [k, Math.max(0, v)]));
    res.batIn = 0;
    for (const [id, v] of res.bat) if (v < -1e-6) res.pump.set(id, -v), (res.batIn -= v);
    // 蓄電池がなければ捨てていた分（揚水が受けられた分は除く）
    const pRoom = ready.reduce((a, p) => a + (p.type === 'pumped' && !((out.get(p.id) || 0) > 1e-6) ? Math.max(0, Math.min(p.kw, p.kw * PUMPED_HOURS - (p.store || 0)) - (res.pump.get(p.id) || 0)) : 0), 0);
    res.batSaved = Math.max(0, Math.min(res.batIn, bs.chgSur) - pRoom);
  }
  // 1.53.0 余った電気の契約：燃料をたかずに余っている分（最低出力の余り・流れ込みの使っていない水・池からあふれる水）だけを、契約した町の電解槽に渡す
  // 需要・届いた割合・停電には入れない。負荷遮断・全停電の時間は 0。この分で線が容量を超えるなら、その町の分を半分、それでも超えるなら 0
  let surNoLoss = null;
  if (G.surplus?.towns && !net.dc && !res.black && alive.length) {
    const vn = net.vnodes || net.nodes;
    const cs = Object.entries(G.surplus.towns).filter(([n, c]) => !c.off && c.kw > 0 && vn.includes(townVNodeS(G, split(), n)));
    if (cs.length) {
      res.surplusUse = new Map();
      res.surplusWhy = new Map();
      const stop = res.shed > 0 || ratio < 0.999;
      const hy = stop ? [] : alive.filter((u) => SURPLUS_HYDRO.includes(u.p.type)).map((u) => {
        const o1 = out.get(u.p.id) || 0;
        const head = Math.max(0, u.cap - o1);
        return { id: u.p.id, ror: u.p.type === 'ror', kw: u.p.type === 'ror' ? head : Math.min(head, spillNow(G, u.p, t, o1)) };
      });
      const w0 = stop ? 0 : res.waste;
      const rorSum = hy.reduce((a, x) => a + (x.ror ? x.kw : 0), 0);
      const splSum = hy.reduce((a, x) => a + (x.ror ? 0 : x.kw), 0);
      const vCut = vre && !stop ? vre.cut : 0; // 1.54.0 太陽光・風力の抑えるはずだった分
      const k = Math.min(1, (w0 + rorSum + vCut + splSum) / SURPLUS_LOSS_K / cs.reduce((a, [, c]) => a + c.kw, 0));
      if (k > 1e-6) {
        // 使う kW の合計から、使ったあとの出力と余りを作る（使う順：最低出力の余り → 流れ込み → あふれる水）
        const at = (use) => {
          let g = use * SURPLUS_LOSS_K;
          const w = Math.min(g, w0);
          g -= w;
          const r = Math.min(g, rorSum);
          g -= r;
          const v = Math.min(g, vCut);
          g -= v;
          const s = Math.min(g, splSum);
          const o2 = new Map(out);
          for (const x of hy) if (x.kw > 0) o2.set(x.id, (o2.get(x.id) || 0) + (x.ror ? (r * x.kw) / rorSum : (s * x.kw) / splSum));
          return { out: o2, waste: w0 - w, src: { waste: w, ror: r, spill: s, ...(vre ? { vre: v } : {}) } };
        };
        const vlS = calcVarLoss(new Set(alive.map((u) => u.p.id)), new Set([...res.pump].filter(([, v]) => v > 1e-6).map(([id]) => id)));
        const vUse0 = vre?.use || 0;
        const flow = (a, m) => {
          if (vre) vreOut = vre.out(vUse0 + (a.src.vre || 0));
          return flowsFor(netOfWaste(a.out, splitWaste(alive, a.out, a.waste)), (n) => ratio * drK(n), res.pump, vlS.map, m);
        };
        let cur = at(0), base = flow(cur, null), sum = 0;
        surNoLoss = base;
        // 交流潮流でも見る：渡したために、電圧が 0.95 pu を下回る・解けない（電圧崩壊）・線の容量を超えるなら渡さない
        const acOf = (fl) => {
          const ac = acFlow(G, net, t, fl.inj, fl.gens, { pumping: new Set([...res.pump].filter(([, v]) => v > 1e-6).map(([id]) => id)) });
          if (ac.none) return { v: 1, u: 0 };
          if (!ac.ok) return { v: 0, u: 99 };
          let u = 0;
          for (const e of net.edges) {
            const al = ac.lines.get(e.id), c1 = lineCapAt(e, ac.hz || 50, t) * lineCircuits(e, t);
            if (al && c1 > 1e-9) u = Math.max(u, Math.max(Math.hypot(al.pa, al.qa), Math.hypot(al.pb, al.qb)) / c1);
          }
          return { v: Math.min(...ac.V.values()), u };
        };
        let ac0 = null;
        const acBad = (fl) => {
          const a = acOf(fl);
          if (a.v >= 0.95 && a.u <= 1) return false;
          ac0 ||= acOf(surNoLoss);
          return a.v === 0 || (a.v < 0.95 && a.v < ac0.v - 1e-6) || (a.u > 1 && a.u > ac0.u + 1e-6);
        };
        for (const [n, c] of cs) {
          for (const f of [1, 0.5]) {
            const use = c.kw * k * f;
            const m = new Map(res.surplusUse).set(n, use);
            const a = at(sum + use);
            const fl = flow(a, m);
            if ([...fl.flows].some(([id, x]) => x.util > 1 && x.util > (base.flows.get(id)?.util || 0) + 1e-9) || acBad(fl)) {
              res.surplusWhy.set(n, 'line');
              continue;
            }
            res.surplusUse.set(n, use);
            (cur = a), (base = fl), (sum += use);
            break;
          }
        }
        for (const [id, v] of cur.out) out.set(id, v);
        res.waste = cur.waste;
        if (vre) vre.release(cur.src.vre || 0);
        res.surplusSrc = cur.src;
      }
      for (const [n] of cs) if (!res.surplusUse.has(n) && !res.surplusWhy.has(n)) res.surplusWhy.set(n, stop ? 'short' : 'none');
    }
  }
  // 1.42.0 最低出力の余りで周波数が上がる：Δf = ＋余り ÷ K（K は余りの枝の系統定数。最低出力の発電機もガバナが蒸気を絞って受ける。原子力などの負荷制限は入らない）
  if (!net.dc && !res.black && alive.length && res.waste > 1e-6 && res.K > 0) {
    const xw = res.waste / Math.max(1e-9, res.K - (res.Kbat || 0)); // 1.56.0 ここで余っているなら、蓄電池は受けられない
    res.xWaste = xw;
    res.x = (res.x || 0) + xw;
    res.xAfterShed = res.x;
    if (res.x > FREQ.over) {
      // 周波数上昇リレー：余りの分が大きいときは、最低出力で運転している火力のうち最低出力のいちばん大きい 1 台。需要の急減のときは今まで通り最後の 1 台
      const atMin = alive.filter((u) => P(u.p).coal && u.min > 0 && (out.get(u.p.id) || 0) <= Math.min(u.min, u.cap) + 1e-6);
      const byWaste = xw >= res.x - xw && atMin.length;
      const tgt = byWaste ? [...atMin].sort((a, b) => Math.min(b.min, b.cap) - Math.min(a.min, a.cap) || (a.p.id < b.p.id ? -1 : 1))[0] : alive[alive.length - 1];
      res.over = true;
      res.overWhy = byWaste ? 'waste' : 'drop';
      res.overPlant = tgt.p.id;
      res.x = FREQ.over;
      res.xAfterShed = res.x;
      if (!o.dry) (tgt.p.on = false), (tgt.p.onAt = null), (tgt.p.offAt = null);
      res.tripped.push(tgt.p.id);
    }
  }
  // 1.57.0 いま 1 台落ちたら、周波数がどれだけ速く下がるか（記録とグラフ用）
  if (net.vre?.length && !net.dc && !res.black && alive.length) {
    const pumps = new Set([...res.pump].filter(([, v]) => v > 1e-6).map(([k]) => k));
    res.rocofN1 = rocofN1(alive.map((u) => ({ p: u.p, out: Math.max(0, out.get(u.p.id) || 0) })), sumM(inertiaBase(G, net, t, new Set(alive.map((u) => u.p.id)), pumps)), f0).r;
  }
  for (const n of towns) res.served.set(n, ratio);
  const pumpIds = new Set([...res.pump].filter(([, v]) => v > 1e-6).map(([k]) => k));
  const vlFin = calcVarLoss(new Set(alive.map((u) => u.p.id)), pumpIds);
  // 1.10.2 最低出力で捨てた分を、最低出力で運転している発電機に按分（5.2 の発電所ごとの表示）。1.42.0 流れの計算の前に決め、流れには引いた出力を渡す
  res.plantWaste = splitWaste(alive, out, res.waste);
  // 1.54.0 太陽光・風力の出力と抑えた量（発電所 → kW）。全域停電では 0
  if (vre) {
    vreOut = vre.out(res.black ? 0 : vre.use);
    res.vre = vreOut;
    res.vreAble = res.black ? 0 : vre.V;
    res.curtail = new Map(vre.list.map((x) => [x.p.id, res.black || !(vre.cut > 1e-9) ? 0 : x.cap - vreOut.get(x.p.id)]));
  }
  const fin = flowsFor(net.dc ? out : netOfWaste(out, res.plantWaste), (n) => res.served.get(n) * drK(n), res.pump, vlFin.map, res.surplusUse);
  if (surNoLoss) (res.surplusLoss = fin.loss - surNoLoss.loss), (res.surplusLine = fin.lineLoss - surNoLoss.lineLoss); // 損失の見込み（G.lossRatio）には入れない
  res.flows = fin.flows;
  res.subs = fin.subs;
  res.varLoss = vlFin.sum;
  res.loss = fin.loss + vlFin.sum;
  res.lineLoss = fin.lineLoss;
  res.subLoss = fin.subLoss + vlFin.sum;
  res.inj = fin.inj; // 1.40.0 交流潮流（町と線の詳細の電圧）に使う：節点の注入と、発電機ごとの分
  res.genInj = fin.gens;
  res.out = out;
  return res;
}

// 1.37.0 事故波及防止リレーで切っている負荷（町 → kW）。G.sps：[{ town, kw, at, until, line, n0, guard }]
export function spsCutAt(G, t) {
  const m = new Map();
  for (const x of G.sps || []) if (x.at <= t && x.until > t) m.set(x.town, (m.get(x.town) || 0) + x.kw);
  return m;
}
// 1時間分を解く（直流の網 → 残りを交流の網）。o.dry：状態を変えない。o.assume：使える発電機はすべて運転中とみなす
// 1.10.4 電鉄（tram）：交流の網から電鉄用の変換所（G.convs）を通してのみ届く。変換所の容量までしか届かず、損失（電鉄 kW ÷ 効率 − 電鉄 kW）を交流側の需要に足す
export function convAvgEff(G, town, t, lc) {
  const cs = convsAt(G, town, t);
  if (!cs.length) return { cap: 0, eff: 0.9 };
  const cap = cs.reduce((a, c) => a + c.kw, 0);
  const w = cs.reduce((a, c) => a + c.kw * convEff(c, lc, G), 0);
  return { cap, eff: cap > 0 ? w / cap : 0.9 };
}
// 1.26.0 腕試しを採用した日だけ、実際の需要＝見込み ×（1 ＋ e）。e は日の初めに 1 つ（採用したときに種から決めて計画に持つ）
export function ucErrK(G, t) {
  const u = G.ucPlan;
  return u && u.e != null && Math.floor(t / 24) === u.day ? 1 + u.e : 1;
}
// 変電所が変わらない短い計算の間だけ、subsAt を使い回す（solve と同じしくみ）
export function withSubsMemo(G, fn) {
  if (SV_MEMO) return fn();
  SV_MEMO = { G, byT: new Map() };
  try { return fn(); } finally { SV_MEMO = null; }
}
export function solve(G, lc, t, o = {}) {
  if (SV_MEMO) return solve0(G, lc, t, o);
  SV_MEMO = { G, byT: new Map() };
  try { return solve0(G, lc, t, o); } finally { SV_MEMO = null; }
}
function solve0(G, lc, t, o = {}) {
  const reach = o.ctrlReach !== undefined ? o.ctrlReach : ctrlReach(G, t);
  if (o.ctrlReach === undefined) o = { ...o, ctrlReach: reach };
  const errK = o.assume ? 1 : ucErrK(G, t);
  if (errK !== 1) o = { ...o, ucErrK: errK };
  const errDay = Math.floor(t / 24);
  const fcCache = new Map();
  const fcTownSplit = (tt) => {
    if (!fcCache.has(tt)) {
      const gen = new Map(), tram = new Map();
      const k = errK !== 1 && Math.floor(tt / 24) === errDay ? errK : 1;
      const lc0 = loadKwCtx(G, tt);
      for (const ld of G.loads) {
        const v = loadKwC(G, ld, tt, lc0) * k;
        if (ld.type === 'tram') tram.set(ld.town, (tram.get(ld.town) || 0) + v);
        else gen.set(ld.town, (gen.get(ld.town) || 0) + v);
      }
      // 1.37.0 事故波及防止リレーで切った負荷（一般の需要から引く。売れない・停電には数えない）
      const cut = new Map(), cutKw = new Map();
      for (const [n, kw] of spsCutAt(G, tt)) {
        const v = gen.get(n) || 0;
        const c = Math.min(v, kw * k);
        if (c > 0) (gen.set(n, v - c), cut.set(n, c / v), cutKw.set(n, c));
      }
      fcCache.set(tt, { gen, tram, cut, cutKw });
    }
    return fcCache.get(tt);
  };
  const sigma = o.noNoise ? 0 : 0.03 * (1 - 0.5 * perfNow(G, lc, 'freq'));
  const dem = new Map(); // 町全体の需要（表示・合計用）
  const demGen = new Map(); // 一般需要（直流・交流どちらでも届く）
  const tramInfo = new Map(); // 電鉄需要と変換所 { f, a, cap, eff, ok, acA, acF, why }
  const f0 = fcTownSplit(t);
  const loadsByTown = new Map();
  for (const ld of G.loads) (loadsByTown.get(ld.town) || loadsByTown.set(ld.town, []).get(ld.town)).push(ld);
  for (const n of nodesOf(G)) {
    if (!n.town) continue;
    const fg = f0.gen.get(n.id) || 0;
    const ft = f0.tram.get(n.id) || 0;
    if (!(fg > 0 || ft > 0)) continue;
    const noise = 1 + sigma * (sigma ? gauss(G) : 0);
    const ag = Math.max(0, fg * noise);
    const at = Math.max(0, ft * noise);
    if (!(fg + ft > 0 || ag + at > 0)) continue;
    const qg = (loadsByTown.get(n.id) || []).filter((ld) => ld.type !== 'tram').reduce((s, ld) => s + loadKw(G, ld, t) * loadTan(ld, !!G.acRules), 0) * (fg > 0 ? ag / fg : 0) * (1 - (f0.cut.get(n.id) || 0));
    dem.set(n.id, { f: fg + ft, a: ag + at, q: qg, genA: ag, tramA: at });
    if (fg > 0 || ag > 0) demGen.set(n.id, { f: fg, a: ag, q: qg });
    if (ft > 0 || at > 0) {
      const down = (G.tramDown?.[n.id] || 0) > t;
      const { cap, eff } = convAvgEff(G, n.id, t, lc);
      const ok = down ? 0 : Math.min(at, cap);
      const okF = down ? 0 : Math.min(ft, cap);
      const why = down ? { k: 'tramDown', h: G.tramDown[n.id] - t } : cap <= 1e-6 ? { k: 'noConv' } : at > cap + 1e-6 ? { k: 'convCap', need: at - cap } : null;
      tramInfo.set(n.id, { f: ft, a: at, cap, eff, ok, acA: ok > 0 ? ok / eff : 0, acF: okF > 0 ? okF / eff : 0, why });
    }
  }
  const dcNets = networks(G, t, true);
  const acNets = networks(G, t, false);
  const sumTownsDc = (net, tt) => net.nodes.reduce((s, n) => s + (fcTownSplit(tt).gen.get(n) || 0), 0);
  // 直流の発電所は、つないだ町の一般需要だけをまかなう（電鉄には送れない）。交流の網は、一般の残り＋電鉄（変換所の損失込み）を受け持つ
  const dcCap = (net, tt) => net.plants.filter((p) => plantReady(p, tt)).reduce((s, p) => s + p.kw, 0);
  const dcOf = new Map();
  for (const net of dcNets) for (const n of net.nodes) dcOf.set(n, net);
  const acOf = new Map();
  for (const net of acNets) for (const n of net.nodes) acOf.set(n, net);
  const acCan = (n) => !!acOf.get(n)?.plants.some((p) => plantReady(p, t));
  // 直流の電気は、交流が来ていない町に先に回す。戻り値：町 → 直流でまかなえる一般需要の割合
  const share = (net, total, val) => {
    const m = new Map();
    let left = total;
    for (const group of [net.nodes.filter((n) => val(n) > 0 && !acCan(n)), net.nodes.filter((n) => val(n) > 0 && acCan(n))]) {
      const sum = group.reduce((x, n) => x + val(n), 0);
      const k = sum > 0 ? Math.min(1, left / sum) : 0;
      for (const n of group) m.set(n, k);
      left -= sum * k;
    }
    return m;
  };
  const fcShare = new Map();
  const NONE = new Map();
  const dcShareAt = (d, tt) => {
    if (!d.plants.length) return NONE;
    const key = `${d.nodes[0]}|${tt}`;
    if (!fcShare.has(key)) fcShare.set(key, share(d, dcCap(d, t) * 0.95, (n) => fcTownSplit(tt).gen.get(n) || 0));
    return fcShare.get(key);
  };
  // 町の数 × 呼ぶ回数で重くなるので、同じ網・同じ時刻の値は覚えておく（1 回の solve の中だけ）
  const acFcMemo = new Map();
  const acFc = (net, tt) => {
    let mm = acFcMemo.get(net);
    if (!mm) acFcMemo.set(net, (mm = new Map()));
    if (!mm.has(tt)) mm.set(tt, acFcRaw(net, tt));
    return mm.get(tt);
  };
  const acFcRaw = (net, tt) => {
    const sp = fcTownSplit(tt);
    let x = 0;
    for (const n of net.nodes) {
      const vg = sp.gen.get(n) || 0;
      if (vg) x += vg * (1 - (dcShareAt(dcOf.get(n), tt).get(n) || 0));
      const vt = sp.tram.get(n) || 0;
      if (vt && !((G.tramDown?.[n] || 0) > tt)) {
        const { cap, eff } = convAvgEff(G, n, tt, lc);
        if (cap > 0) x += Math.min(vt, cap) / eff;
      }
    }
    if (net.vre?.length) x -= vreNetKw(G, net, tt) / (1 + G.lossRatio); // 1.54.0 太陽光・風力を引いた残りの需要（負もある）
    return x;
  };
  // 1.56.0 蓄電池：放電の見通しを網ごとに作り、起動・停止には放電したあとの需要を渡す
  const acFcBase = acFc;
  let acFcB = acFc;
  if (acNets.some((n) => n.bess?.length)) {
    const lk = 1 + G.lossRatio;
    // 見通しは 24 時間分を毎時作るので、需要を種類ごとにまとめて軽くする。まとめられないとき（直流の発電所・電鉄・切った負荷）は、町ごとの計算をそのまま使う
    const plain = !dcNets.some((d) => d.plants.length) && !f0.tram.size && !f0.cut.size;
    const outlook = (net) => {
      const towns = new Set(net.nodes), one = [], own = [], all = [];
      const kinds = new Map();
      for (const ld of G.loads) {
        if (!towns.has(ld.town)) continue;
        all.push(ld);
        if (ld.light || ld.hot) one.push(ld);
        else kinds.set(ld.type, (kinds.get(ld.type) || 0) + ld.kw);
      }
      for (const [type, kw] of kinds) own.push({ type, kw });
      own.push(...one);
      return (tt) => {
        const c = loadKwCtx(G, tt), k = errK !== 1 && Math.floor(tt / 24) === errDay ? errK : 1;
        let x = 0;
        for (const ld of c.tev ? all : own) x += loadKwC(G, ld, tt, c); // 町の催しの日は、町ごとにちがう
        return x * k - (net.vre?.length ? vreNetKw(G, net, tt) / lk : 0);
      };
    };
    for (const net of acNets) {
      if (!net.bess?.length || !net.plants.length) continue;
      const floor = net.plants.reduce((a, p) => a + (!plantReady(p, t) || p.hold > t ? 0 : isKeepVre(p.type) ? (p.type === 'nuclear' && !p.on ? 0 : capNow(G, p, t, false, lc)) : p.on ? Math.min(plantMin(p) * p.kw, capNow(G, p, t, false, lc)) : 0), 0);
      const look = plain ? outlook(net) : (tt) => acFcBase(net, tt);
      net.bp = bessPlan(net, t, (k) => look(t + k) * lk, floor);
    }
    acFcB = (net, tt) => acFcBase(net, tt) - (net.bp ? bessAt(net.bp, tt - t) / lk : 0);
  }
  const startsNo = (net, oo) => (o.count && net.bp ? bessShadow(G, lc, t, net, acFcBase, oo) : 0);
  const results = [];
  const genServed = new Map(); // 町 → 一般需要に届いた割合
  const tramServed = new Map(); // 町 → 電鉄需要に届いた割合
  const served = new Map(); // 町 → 全体の届いた割合
  const rest = new Map();
  const src = new Map(); // 1.7.4 町 → { dc, ac }（直流・交流から届いた kW）
  const srcAdd = (n, k, v) => {
    const x = src.get(n) || { dc: 0, ac: 0 };
    x[k] += v;
    src.set(n, x);
  };
  for (const net of dcNets) {
    if (!net.plants.length) continue;
    const r = runNet(G, lc, t, net, demGen, sumTownsDc, o);
    r.net = net;
    results.push(r);
    const got = [...r.served].reduce((x, [n, ratio]) => x + (demGen.get(n)?.a || 0) * ratio, 0);
    r.served = share(net, got, (n) => demGen.get(n)?.a || 0);
    for (const [n, ratio] of r.served) genServed.set(n, ratio), srcAdd(n, 'dc', (demGen.get(n)?.a || 0) * ratio);
  }
  for (const [n, d] of dem) {
    const dg = demGen.get(n);
    const k = dg ? 1 - (genServed.get(n) || 0) : 0;
    const fk = dg ? 1 - (dcShareAt(dcOf.get(n), t).get(n) || 0) : 0;
    const ti = tramInfo.get(n);
    const vc = G.acRules && G.vCut?.[n]?.until > t ? Math.min(1, Math.max(0, G.vCut[n].ratio || 0)) : 0;
    const keepK = 1 - vc;
    const acNeedA = ((dg ? dg.a * k : 0) + (ti ? ti.acA : 0)) * keepK;
    const acNeedF = ((dg ? dg.f * fk : 0) + (ti ? ti.acF : 0)) * keepK;
    const tramQ = G.acRules && ti && ti.acA > 0 ? ti.acA * tanOf(LOADS_PF_AC.tram) : 0;
    const qNeed = ((dg ? dg.q * k : 0) + tramQ) * keepK;
    if (acNeedA > 1e-9 || acNeedF > 1e-9) rest.set(n, { f: acNeedF, a: acNeedA, q: qNeed, genRemA: (dg ? dg.a * k : 0) * keepK, tramAcA: (ti ? ti.acA : 0) * keepK, keepK });
  }
  const convs = new Map(); // 町 → 変換所の使用率
  const tramWhy = new Map(); // 町 → 電鉄が届いていない原因
  let convLoss = 0;
  let fcLoss = 0;
  let hvdcLossSum = 0;
  const fcRes = new Map(); // site → { cap, eff, status, dir, planKw, helpKw, totalKw, loss, hz50, hz60, util }
  const hvdcRes = new Map(); // id → { id, a, b, cap, km, cableKm, eff, status, dir, planKw, helpKw, totalKw, loss, convLoss, lineLoss, hzA, hzB, vA, vB, util }
  const fcSites = [...new Set((G.fcs || []).map((f) => f.site))];
  const hvdcsAll = G.hvdcs || [];
  const acResults = [];
  if (!fcSites.length && !hvdcsAll.length) {
    for (const net of acNets) {
      if (!net.plants.length) continue;
      const s0 = startsNo(net, o);
      const r = runNet(G, lc, t, net, rest, acFcB, o);
      r.net = net;
      if (net.bp) r.startsNo = s0;
      acResults.push(r);
    }
  } else {
    const vToNet = new Map();
    for (const net of acNets) for (const v of net.vnodes || net.nodes) vToNet.set(v, net);
    const netFreqOf = (net) => (net?.plants?.length ? net.plants.find((p) => p.hz)?.hz || G.hz || 50 : null);
    const isNetBlack = (net) => !!net && (net.nodes.some((n) => (G.black[n] || 0) > t) || net.plants.some((p) => p.hold > t));
    // 1.54.0 太陽光・風力のある網は、残りの需要で見る（同期の発電機が動いている網だけ）
    const vreCut = (net) => (net.vre?.length && net.plants.some((p) => p.on) ? vreNetKw(G, net, t) / (1 + G.lossRatio) : 0) + (net.bp && net.plants.some((p) => p.on) ? bessAt(net.bp, 0) / (1 + G.lossRatio) : 0);
    const netGrossA = (net) => net.nodes.reduce((s, n) => s + (rest.get(n)?.a || 0), 0);
    const netLoadA = (net) => netGrossA(net) - vreCut(net);
    const netLoadF = (net) => net.nodes.reduce((s, n) => s + (rest.get(n)?.f || 0), 0) - vreCut(net);
    const netReadyCap = (net) => net.plants.filter((p) => plantReady(p, t) && p.hold <= t).reduce((s, p) => s + capNow(G, p, t, false, lc), 0);
    const hvdcEndVNode = (siteId) => {
      if (!isSplitSite(G, siteId)) return siteId;
      if (nodeOf(G, siteId)?.town) {
        const tv = townVNode(G, siteId);
        if (vToNet.get(tv)?.plants?.length) return tv;
      }
      const v50 = `${siteId}@50`, v60 = `${siteId}@60`;
      if (vToNet.get(v50)?.plants?.length) return v50;
      if (vToNet.get(v60)?.plants?.length) return v60;
      return nodeOf(G, siteId)?.town ? townVNode(G, siteId) : v50;
    };

    // 1) 各 FC・直流送電の状態を判定
    const links = [];
    for (const site of fcSites) {
      const allSite = (G.fcs || []).filter((f) => f.site === site);
      const act = fcsAt(G, site, t);
      const cap = act.reduce((a, f) => a + f.kw, 0);
      const eff = cap > 0 ? act.reduce((a, f) => a + f.kw * fcEff(f), 0) / cap : 0.97;
      const n50 = vToNet.get(`${site}@50`) || null;
      const n60 = vToNet.get(`${site}@60`) || null;
      const hz50 = netFreqOf(n50), hz60 = netFreqOf(n60);
      let status = 'ok';
      if (cap <= 0) status = allSite.some((f) => f.readyAt <= t) ? 'down' : 'build';
      else if (!n50 || !n60 || !hz50 || !hz60 || n50 === n60) status = 'oneSide';
      else if (hz50 === hz60) status = 'sameHz';
      else if (isNetBlack(n50) || isNetBlack(n60)) status = 'blackout';
      const rec = { site, cap, eff, status, dir: null, planKw: 0, helpKw: 0, totalKw: 0, loss: 0, hz50, hz60, util: 0 };
      fcRes.set(site, rec);
      if (status === 'ok') {
        const net50 = hz50 === 50 ? n50 : n60;
        const net60 = hz50 === 50 ? n60 : n50;
        const v50 = hz50 === 50 ? `${site}@50` : `${site}@60`;
        const v60 = hz50 === 50 ? `${site}@60` : `${site}@50`;
        const ctrl = G.fcCtrl?.[site] || { dir: '50to60', kw: 0 };
        links.push({
          kind: 'fc', id: site, rec,
          netA: net50, netB: net60, vA: v50, vB: v60,
          dirAB: '50to60', dirBA: '60to50',
          cap,
          planDir: ctrl.dir === '60to50' ? '60to50' : '50to60',
          planWant: Math.min(cap, Math.max(0, ctrl.kw || 0)),
          lossOf: (kw) => kw * (1 - rec.eff),
          maxRecv: (avail) => Math.min(cap, avail / (2 - rec.eff)),
          lossRate: 1 - rec.eff,
          name: `${nodeOf(G, site)?.name || site}の FC`,
        });
      }
    }
    for (const h of hvdcsAll) {
      const vA = hvdcEndVNode(h.a), vB = hvdcEndVNode(h.b);
      const netA = vToNet.get(vA) || null, netB = vToNet.get(vB) || null;
      const hzA = netFreqOf(netA), hzB = netFreqOf(netB);
      let status = 'ok';
      if (h.readyAt > t) status = 'build';
      else if (h.downUntil > t) status = 'down';
      else if (!netA || !netB || !hzA || !hzB) status = 'oneSide';
      else if (netA === netB) status = 'sameNet';
      else if (isNetBlack(netA) || isNetBlack(netB)) status = 'blackout';
      const rec = { id: h.id, a: h.a, b: h.b, cap: h.kw, km: h.km, cableKm: h.cableKm || 0, eff: HVDC.eff * HVDC.eff, status, dir: null, planKw: 0, helpKw: 0, totalKw: 0, loss: 0, convLoss: 0, lineLoss: 0, hzA, hzB, vA, vB, util: 0 };
      hvdcRes.set(h.id, rec);
      if (status === 'ok') {
        const ctrl = G.hvdcCtrl?.[h.id] || { dir: 'a2b', kw: 0 };
        links.push({
          kind: 'hvdc', id: h.id, h, rec,
          netA, netB, vA, vB,
          dirAB: 'a2b', dirBA: 'b2a',
          cap: h.kw,
          planDir: ctrl.dir === 'b2a' ? 'b2a' : 'a2b',
          planWant: Math.min(h.kw, Math.max(0, ctrl.kw || 0)),
          lossOf: (kw) => hvdcLoss(h, kw).total,
          maxRecv: (avail) => Math.min(h.kw, hvdcMaxRecv(h, avail)),
          lossRate: hvdcLoss(h, h.kw).total / h.kw,
          name: hvdcName(G, h),
        });
      }
    }

    // 2) 予備力の目標節減（相手の網の余りと FC・直流の残り容量の小さいほう、合算で最大目標の半分まで）
    const resHelpByNet = new Map();
    const pairRem = new Map();
    const baseSurplusOf = (net) => Math.max(0, netReadyCap(net) - netLoadA(net) * (1 + G.lossRatio));
    for (const lk of links) {
      const remForB = lk.planDir === lk.dirAB ? Math.max(0, lk.cap - lk.planWant) : lk.cap;
      const remForA = lk.planDir === lk.dirBA ? Math.max(0, lk.cap - lk.planWant) : lk.cap;
      const addPair = (recv, send, rem) => {
        if (!pairRem.has(recv)) pairRem.set(recv, new Map());
        const m = pairRem.get(recv);
        m.set(send, (m.get(send) || 0) + rem);
      };
      addPair(lk.netB, lk.netA, remForB);
      addPair(lk.netA, lk.netB, remForA);
    }
    for (const [recv, byOther] of pairRem) {
      let sum = 0;
      for (const [send, rem] of byOther) sum += Math.min(rem, baseSurplusOf(send));
      resHelpByNet.set(recv, sum);
    }

    // 3) 計画送電の仮予測を足して、各網の起動・停止（commitNet）を確定
    const planPredDelta = new Map();
    for (const lk of links) {
      if (!(lk.planWant > 1e-6)) continue;
      const sendNet = lk.planDir === lk.dirAB ? lk.netA : lk.netB;
      const recvNet = lk.planDir === lk.dirAB ? lk.netB : lk.netA;
      const actP = Math.min(lk.planWant, lk.maxRecv(baseSurplusOf(sendNet)));
      planPredDelta.set(sendNet, (planPredDelta.get(sendNet) || 0) + actP + lk.lossOf(actP));
      planPredDelta.set(recvNet, (planPredDelta.get(recvNet) || 0) - actP);
    }
    const netState = new Map();
    for (const net of acNets) {
      if (!net.plants.length) continue;
      const oc = { ...o, fcReserveHelp: resHelpByNet.get(net) || 0, fcPlanDelta: planPredDelta.get(net) || 0 };
      const s0 = startsNo(net, oc);
      const cm = commitNet(G, lc, t, net, acFcB, oc);
      const A = netLoadA(net);
      const F = netLoadF(net);
      const gross = netGrossA(net);
      const estApprox = gross * G.lossRatio;
      const readyAlive = cm.ready.filter((p) => !o.trip?.has(p.id));
      const readyAliveCap = readyAlive.reduce((s, p) => s + capNow(G, p, t, false, lc), 0);
      const onlineAlive = cm.online.filter((p) => !o.trip?.has(p.id));
      const onlineAliveCap = onlineAlive.reduce((s, p) => s + capNow(G, p, t, false, lc), 0);
      netState.set(net, {
        cm, s0, A, F, gross, estApprox, readyAlive, readyAliveCap, onlineAlive, onlineAliveCap,
        blackout: isNetBlack(net),
        hz: netFreqOf(net),
        planIn: 0, planOut: 0, helpIn: 0, helpOut: 0,
        fcInj: new Map(), extraOnline: new Set(), wouldBad: false, fcHelpers: [],
      });
    }

    // 4) つまみ（計画送電）の確定：送る側が足りなくなるときは減らす
    for (const lk of links) {
      if (!(lk.planWant > 1e-6)) continue;
      const sendNet = lk.planDir === lk.dirAB ? lk.netA : lk.netB;
      const recvNet = lk.planDir === lk.dirAB ? lk.netB : lk.netA;
      const ss = netState.get(sendNet), rs = netState.get(recvNet);
      if (!ss || !rs || ss.blackout || rs.blackout) continue;
      const avail = Math.max(0, ss.onlineAliveCap - (ss.A + ss.estApprox + ss.planOut));
      const sendKw = Math.min(lk.planWant, lk.maxRecv(avail));
      if (sendKw > 1e-6) {
        lk.rec.planKw = sendKw;
        lk.rec.dir = lk.planDir;
        ss.planOut += sendKw + lk.lossOf(sendKw);
        rs.planIn += sendKw;
      }
    }

    // 5) 自動の応援：負荷遮断・全域停電が起きそうな網へ、相手網の余りから損失の小さい設備を先に応援
    const needHelpOf = (net, ns) => {
      if (ns.blackout || !(ns.A > 1e-6)) return 0;
      const mk = (p) => ({ p, kw: p.kw, cap: capNow(G, p, t, false, lc), min: plantMin(p) * p.kw, head: 0 });
      const units = ns.cm.online.map(mk);
      const F_eff = Math.max(0, ns.F + ns.planOut - ns.planIn);
      const plan = dispatch(units, F_eff + ns.estApprox);
      const alive = units.filter((u) => !o.trip?.has(u.p.id));
      for (const u of alive) ccAxisCut(u, plan.out, t);
      if (!alive.length) return ns.A + ns.estApprox - ns.planIn;
      const sumOut = alive.reduce((s, u) => s + plan.out.get(u.p.id), 0);
      const R = ns.A + ns.planOut - ns.planIn + ns.estApprox;
      let vreGone = 0; // 1.57.0 下がる速さが 2 Hz/s を超えるなら、太陽光・風力も止まる分まで応援を頼む
      if (net.vre?.length && units.length > alive.length) {
        const M = sumM(inertiaBase(G, net, t, new Set(alive.map((u) => u.p.id)))) + alive.reduce((a, u) => a + plantH(u.p) * spinKw(u.p, plan.out.get(u.p.id) || 0), 0);
        const lost = units.reduce((a, u) => a + (o.trip.has(u.p.id) ? plan.out.get(u.p.id) || 0 : 0), 0);
        if (rocofOf(lost, M, ns.hz || 50) > ROCOF_MAX) vreGone = vreNetKw(G, net, t);
      }
      const dP = R + vreGone - sumOut - (net.bess ? Math.max(0, (bessRun(net, t)?.able || 0) - bessAt(net.bp, 0)) : 0); // 1.56.0 応援より先に、蓄電池の残りを使う
      if (dP <= 1e-6) return 0;
      for (const u of alive) u.head = Math.max(0, u.cap - plan.out.get(u.p.id));
      const fo = freqOutcome(alive, dP, ns.gross, ns.hz || 50);
      if (!(fo.shed > 0 || fo.black)) return 0;
      const f0 = ns.hz || 50;
      const maxOkDp = alive.reduce((a, u) => {
        const g = unitGov(u);
        return g.free && u.head > 0 ? a + Math.min(u.head, (u.kw * FREQ.shed1) / (g.droop * f0)) : a;
      }, 0) + KL * ns.gross * FREQ.shed1;
      const needByFreq = Math.max(0, dP - maxOkDp * 0.95);
      const needByCap = Math.max(0, R - ns.onlineAliveCap);
      return Math.max(needByFreq, needByCap, 1e-3);
    };
    const senderSurplusOf = (ns) => Math.max(0, ns.readyAliveCap - (ns.A + ns.estApprox + ns.planOut + ns.helpOut - ns.planIn));
    const helpLinks = [...links].sort((x, y) => x.lossRate - y.lossRate);
    for (const [net, ns] of netState) {
      let need = needHelpOf(net, ns);
      if (!(need > 1e-6)) continue;
      ns.wouldBad = true;
      for (const lk of helpLinks) {
        if (!(need > 1e-6)) break;
        const isA = lk.netA === net, isB = lk.netB === net;
        if (!isA && !isB) continue;
        const otherNet = isA ? lk.netB : lk.netA;
        const os = netState.get(otherNet);
        if (!os || os.blackout) continue;
        const helpDir = isA ? lk.dirBA : lk.dirAB;
        const usedSame = lk.rec.dir === helpDir ? lk.rec.planKw + lk.rec.helpKw : 0;
        const usedOpp = lk.rec.dir && lk.rec.dir !== helpDir ? lk.rec.planKw + lk.rec.helpKw : 0;
        if (usedOpp > 1e-6) continue; // 逆向きに送っているなら先に計画側で減っているはず
        const remCap = Math.max(0, lk.cap - usedSame);
        const oSur = senderSurplusOf(os);
        const maxAdd = usedSame > 0 ? Math.max(0, lk.maxRecv(oSur + usedSame + lk.lossOf(usedSame)) - usedSame) : lk.maxRecv(oSur);
        const h = Math.min(need, remCap, maxAdd);
        if (!(h > 1e-6)) continue;
        const prevSend = usedSame > 0 ? usedSame + lk.lossOf(usedSame) : 0;
        const nextTotal = usedSame + h;
        const nextSend = nextTotal + lk.lossOf(nextTotal);
        lk.rec.helpKw += h;
        lk.rec.dir = helpDir;
        os.helpOut += nextSend - prevSend;
        ns.helpIn += h;
        ns.fcHelpers.push({ kind: lk.kind, site: lk.kind === 'fc' ? lk.id : null, id: lk.id, name: lk.name, kw: h });
        need -= h;
        // 相手網のオンライン容量だけでは応援分を出せない場合、待機中の ready 発電機も応援に動員する
        if (os.onlineAliveCap < os.A + os.estApprox + os.planOut + os.helpOut - os.planIn) {
          for (const p of os.readyAlive) if (!os.cm.online.includes(p)) os.extraOnline.add(p);
        }
      }
    }

    // 6) FC・直流送電の注入確定と最終 runNet
    for (const lk of links) {
      const rec = lk.rec;
      rec.totalKw = rec.planKw + rec.helpKw;
      if (lk.kind === 'hvdc') {
        const lv = hvdcLoss(lk.h, rec.totalKw);
        rec.convLoss = lv.convLoss;
        rec.lineLoss = lv.lineLoss;
        rec.loss = lv.total;
        rec.eff = lv.eff;
      } else {
        rec.loss = lk.lossOf(rec.totalKw);
      }
      rec.util = rec.cap > 0 ? rec.totalKw / rec.cap : 0;
      if (rec.totalKw > 1e-6) {
        if (lk.kind === 'hvdc') hvdcLossSum += rec.loss;
        else fcLoss += rec.loss;
        const sendNet = rec.dir === lk.dirAB ? lk.netA : lk.netB;
        const recvNet = rec.dir === lk.dirAB ? lk.netB : lk.netA;
        const sendV = rec.dir === lk.dirAB ? lk.vA : lk.vB;
        const recvV = rec.dir === lk.dirAB ? lk.vB : lk.vA;
        const ss = netState.get(sendNet), rs = netState.get(recvNet);
        if (ss) ss.fcInj.set(sendV, (ss.fcInj.get(sendV) || 0) + rec.totalKw + rec.loss);
        if (rs) rs.fcInj.set(recvV, (rs.fcInj.get(recvV) || 0) - rec.totalKw);
      }
    }
    for (const net of acNets) {
      if (!net.plants.length) continue;
      const ns = netState.get(net);
      const onlineOverride = ns.extraOnline.size ? [...ns.cm.online, ...ns.extraOnline] : ns.cm.online;
      const r = runNet(G, lc, t, net, rest, acFcB, {
        ...o,
        alreadyCommitted: true,
        committed: ns.cm,
        onlineOverride,
        fcPlanDelta: ns.planOut - ns.planIn,
        fcHelpOut: ns.helpOut,
        fcIn: ns.planIn + ns.helpIn,
        fcOut: ns.planOut + ns.helpOut,
        fcInj: ns.fcInj,
      });
      r.net = net;
      if (net.bp) r.startsNo = ns.s0;
      r.fcSaved = ns.wouldBad && ns.helpIn > 1e-3 && r.shed === 0 && !r.black && !r.noGen;
      r.fcHelpers = ns.fcHelpers;
      r.fcFlows = { inPlan: ns.planIn, inHelp: ns.helpIn, outPlan: ns.planOut, outHelp: ns.helpOut };
      acResults.push(r);
    }
  }
  for (const r of acResults) {
    results.push(r);
    for (const [n, ratio] of r.served) {
      const rn = rest.get(n);
      if (!rn) continue;
      const dg = demGen.get(n);
      if (dg && dg.a > 0 && rn.genRemA > 0) {
        genServed.set(n, (genServed.get(n) || 0) + (rn.genRemA * ratio) / dg.a);
        srcAdd(n, 'ac', rn.genRemA * ratio);
      }
      const ti = tramInfo.get(n);
      if (ti && ti.a > 0 && ti.ok > 0) {
        const kk = rn.keepK ?? 1;
        const deliv = ti.ok * kk * ratio;
        tramServed.set(n, deliv / ti.a);
        srcAdd(n, 'ac', deliv);
        convLoss += ti.acA * kk * ratio - deliv;
        if (ti.cap > 0) convs.set(n, deliv / ti.cap);
      }
    }
  }
  for (const [n, ti] of tramInfo) {
    if (ti.why) tramWhy.set(n, ti.why);
    if (!convs.has(n) && ti.cap > 0) convs.set(n, 0);
  }
  // 直流だけの町で少し足りないとき（一般需要のみ）：1 割までは電圧の低下（電灯が暗くなる）で済む
  const dim = new Set();
  for (const [n, d] of dem) {
    const dg = demGen.get(n);
    let gr = dg ? Math.min(1, genServed.get(n) || 0) : 1;
    if (dg && dcOf.get(n)?.plants.length && gr < 1 - 1e-9 && gr >= 0.9) {
      if (gr < 0.97) dim.add(n);
      gr = 1;
      genServed.set(n, 1);
    }
    const ti = tramInfo.get(n);
    const tr = ti ? Math.min(1, tramServed.get(n) || 0) : 1;
    const totGot = (dg ? dg.a * gr : 0) + (ti ? ti.a * tr : 0);
    served.set(n, d.a > 0 ? Math.min(1, totGot / d.a) : 1);
  }
  const dr = new Map(); // 1.28.0 町 → 需給調整契約で下げた kW
  for (const r of acResults) for (const [n, v] of r.dr || []) dr.set(n, (dr.get(n) || 0) + v);
  for (const net of acNets) if (net.bp) net.bp.next = null; // 1.56.0 次の日の見通しを作る関数は、この時間の計算の値をすべて抱えている。残すと片付かず、1.6 倍ほど遅くなる
  return { dem, served, genServed, tramServed, results, dim, src, convs, convLoss, tramWhy, fcs: fcRes, fcLoss, hvdcs: hvdcRes, hvdcLoss: hvdcLossSum, dr, spsCut: f0.cutKw };
}

// ---- 1.7.4 いま何が起きているか：届いていない原因・発電所が全開でない理由・網ごとの予備 ----
// step で G.last に残す（why：町 → 原因、pw：発電所 → 理由、nets：網ごとのまとめ）。文は whyText・plantWhyText
// 線でつながった地点と線（工事中・止まっている線も含む。dc：直流の線だけ／交流の線だけ）
let ADJ_MEMO = null; // explainStep の間だけ使う（その間は G.lines が変わらない）
function compOf(G, id, dc) {
  let adj = ADJ_MEMO && ADJ_MEMO[+dc];
  if (!adj) {
    adj = new Map();
    for (const l of G.lines) {
      if (!!LINES[l.kind].dc !== dc) continue;
      (adj.get(l.a) || adj.set(l.a, []).get(l.a)).push(l);
      (adj.get(l.b) || adj.set(l.b, []).get(l.b)).push(l);
    }
    if (ADJ_MEMO) ADJ_MEMO[+dc] = adj;
  }
  const seen = new Set([id]);
  const lines = new Set();
  const stack = [id];
  while (stack.length) {
    for (const l of adj.get(stack.pop()) || []) {
      lines.add(l);
      for (const v of [l.a, l.b]) if (!seen.has(v)) seen.add(v), stack.push(v);
    }
  }
  return { nodes: seen, lines: [...lines] };
}
// 1.54.0 太陽光・風力の今の状態
function vreWhy(G, p, r, t) {
  if (p.downUntil > t) return { k: 'down', h: p.downUntil - t };
  if (p.idle) return { k: 'idle' };
  if (r?.black) return { k: 'black', h: Math.max(0, (G.black[p.site] || t) - t) };
  const able = vreKw(G, p, t);
  if (!(able > 1e-6)) return { k: p.type === 'pv' ? 'night' : p.type === 'owind' && owNow(G, p, t).storm ? 'storm' : 'calm' };
  if (!r?.vre) return { k: 'noSync' };
  const cut = r.curtail.get(p.id) || 0;
  return cut > 1e-6 ? { k: 'curtail', cut, able } : { k: 'vre', able };
}
// 1.56.0 蓄電池の今の状態
function bessWhy(G, p, r, t) {
  if (p.downUntil > t) return { k: 'down', h: p.downUntil - t };
  if (p.idle) return { k: 'idle' };
  if (r?.black) return { k: 'black', h: Math.max(0, (G.black[p.site] || t) - t) };
  if (!r?.bat) return { k: 'noSync' };
  const v = r.bat.get(p.id) || 0;
  if (v < -1e-6) return { k: 'batIn', sur: r.bess.chgSur > 1e-6 };
  if (v > 1e-6) return { k: 'batOut', gov: !(r.bess.planned > 1e-6), force: (r.batForce || 0) > 1e-6 };
  return bessUsable(p) > 1e-3 ? { k: 'batWait' } : { k: 'batEmpty' };
}
// 発電所1つの今の状態の理由（r：その発電所の網の結果）
function plantWhy(G, p, r, t) {
  if (p.readyAt > t) return { k: 'build', h: p.readyAt - t };
  if (isVre(p.type)) return vreWhy(G, p, r, t);
  if (p.type === 'bess') return bessWhy(G, p, r, t); // 1.56.0
  if (p.turbWork && p.turbWork.units <= 1 && p.turbWork.until > t) return { k: 'turbWork', h: p.turbWork.until - t };
  if (p.downUntil > t) return { k: 'down', h: p.downUntil - t };
  if (p.idle) return { k: 'idle' };
  if (p.switchUntil > t) return { k: 'switching', h: p.switchUntil - t };
  if (p.hold > t) return { k: 'black', h: p.hold - t };
  const c = r?.commit.get(p.id);
  const hasContract = !!r && r.net.nodes.some((n) => G.loads.some((l) => l.town === n && l.kw > 0));
  if (p.onAt != null) return { k: 'start', h: Math.max(1, p.onAt - t), res: !!c && !c.wantShort };
  if (!p.on) {
    if ((!r || (!(r.load > 1e-6) && !(r.fcOut > 1e-6))) && !hasContract) return { k: 'noDemand' };
    const shortNow = r && (r.noGen || (r.load > 0 && [...r.served.values()].some((v) => v < 0.999)));
    if (c?.minDown > 0 && (c.want || c.wantShort || shortNow)) return { k: 'minDown', h: c.minDown };
    if (!shortNow && (c?.lowOff || p._wsOff === 2)) return { k: 'lowOff', h: startH(G, p, t) }; // 1.58.0
    if (!shortNow && (c?.wasteOff || p._wsOff)) return { k: 'wasteOff', h: startH(G, p, t) }; // 1.42.0 余りの出る時間に止めた
    return { k: shortNow ? 'late' : 'enough', h: startH(G, p, t) };
  }
  const out = r?.out.get(p.id) || 0;
  const cap = capNow(G, p, t);
  if (!r || r.load <= 0) return !hasContract ? { k: 'noDemand' } : { k: 'noLoad' };
  if (p.convUntil > t && out >= cap - 1e-6) return { k: 'conv', cap }; // 1.10.0 周波数をそろえる工事の間は 8 割まで
  if (out >= cap - 1e-6 && cap >= p.kw * 0.999) return { k: 'full' };
  if (out >= cap - 1e-6) return p.type === 'ccFire' ? { k: 'cc', cap, T: airNow(G, t), dn: ccDown(p, t) } : p.type === 'geo' ? { k: 'steam', cap } : isBio(p) ? { k: 'wet', cap } : { k: 'water', cap };
  const min = Math.min(plantMin(p) * p.kw, cap);
  if (G.acRules && p.noStop && out <= min + 1e-6) return { k: 'noStop' };
  if (c?.ucKeep && out <= min + 1e-6) return { k: 'ucKeep', ...(ctrlStage(G, t) < 5 ? { dss: true } : {}) };
  if (c?.rough && c.keep && !c.keepShort && out <= min + 1e-6) return { k: 'rough' };
  if (min > 0 && out <= min + 1e-6 && r.waste > 0) return { k: 'min' };
  if (c && !c.keepShort && out <= min + 1e-6) return { k: 'reserve' };
  return { k: 'demand' };
}
// 発電機が動いていない網の原因（いちばん近いうちに戻るもの）
function netPlantsWhy(G, plants, r, t) {
  const ws = plants.map((p) => plantWhy(G, p, r, t));
  for (const k of ['start', 'late', 'build', 'down', 'black', 'idle']) {
    const hit = ws.filter((w) => w.k === k);
    if (hit.length) return { k: k === 'black' ? 'blackP' : k, h: Math.min(...hit.map((w) => w.h ?? 0)) };
  }
  return { k: 'late', h: 0 };
}
// 発電所につながった網に入っていない町の原因：線がない／つながった網に発電所がない（直流と交流の違い）／途中の線が工事中・止まっている・変電所がない
function linkWhy(G, n, t, only = null) {
  const has = linesAt(G, n);
  if (!has.length) return { k: 'noLine' };
  const out = [];
  for (const dc of [false, true]) {
    if (only != null && dc !== only) continue;
    if (!has.some((l) => !!LINES[l.kind].dc === dc)) continue;
    const c = compOf(G, n, dc);
    const gens = G.plants.filter((p) => !!P(p).ac !== dc && !isInv(p.type) && c.nodes.has(p.site));
    if (!gens.length) {
      // その網に、種類の違う発電所（直流の網なら交流の発電所）があれば、送れない理由も添える
      const other = G.plants.some((p) => !!P(p).ac === dc && c.nodes.has(p.site));
      out.push({ k: dc ? 'noDcGen' : 'noAcGen', other });
      continue;
    }
    const lack = (id) => nodeOf(G, id).town && !subsAt(G, id, t).length;
    const subLess = c.lines.find((l) => LINES[l.kind].hv && l.readyAt <= t && [l.a, l.b].some(lack));
    if (subLess) {
      out.push({ k: 'noSub', town: [subLess.a, subLess.b].find(lack) });
      continue;
    }
    const hzT = c.lines.find((l) => l.hzTrip); // 1.8.0 周波数違いで切れている線
    if (hzT) {
      out.push({ k: 'lineHz', line: hzT.id });
      continue;
    }
    const down = c.lines.find((l) => l.readyAt <= t && lineCircuits(l, t) <= 0);
    if (down) {
      out.push({ k: 'lineDown', line: down.id, h: Math.max(0, lineDownUntil(down, t) - t) });
      continue;
    }
    const work = c.lines.filter((l) => l.readyAt > t);
    if (work.length) out.push({ k: 'lineWork', line: work[0].id, h: Math.min(...work.map((l) => l.readyAt - t)) });
  }
  // 交流の網に発電所がない、より先に、直す手がかりのある原因（変電所・線）を出す
  return out.find((w) => w.k !== 'noAcGen' && w.k !== 'noDcGen') || out[0] || { k: 'noLine' };
}
// 届いていない町の原因（step の solve の結果から）。byNode：地点 → [網の結果]
export function townWhy(G, sol, byNode, n, t) {
  if ((G.black[n] || 0) > t) return { k: 'black', h: G.black[n] - t };
  if (G.acRules && G.vCut?.[n]?.until > t) return { k: 'vCut', v: G.vCut[n].ratio, branch: !!G.vCut[n].branch, net: !!G.vCut[n].net, h: G.vCut[n].until - t };
  const rs = byNode.get(n) || [];
  const ac = rs.find((r) => !r.net.dc), dc = rs.find((r) => r.net.dc);
  if (ac?.black) return { k: 'black', h: Math.max(0, (G.black[n] || t) - t) };
  if (ac?.shed > 0) return { k: 'shed', v: ac.shed };
  const d = sol.dem.get(n);
  // 1.10.4 一般需要は足りているが電鉄が届いていない原因（変換所なし・容量不足・架線事故停止）
  const tw = sol.tramWhy?.get(n);
  if (tw && (!d?.genA || (sol.genServed?.get(n) || 0) >= 0.999)) return tw;
  const left = d ? d.a * (1 - Math.min(1, sol.served.get(n) || 0)) : 0;
  if (dc && !dc.noGen && (dc.dim || 0) > 0 && !(ac && !ac.noGen)) return { k: 'dcShort', kw: left };
  const r = (ac?.noGen && ac) || (dc?.noGen && dc);
  // 交流の網に入れていない町で、交流の線があれば、その理由も添える（also。例：直流の火力は休止中で、送電線の先には変電所がない）
  const also = !ac && linesAt(G, n).some((l) => !LINES[l.kind].dc) ? linkWhy(G, n, t, false) : null;
  const w = r ? netPlantsWhy(G, r.net.plants, r, t) : !ac && !dc ? linkWhy(G, n, t) : !ac ? { k: 'dcShort', kw: left } : { k: 'short', kw: left };
  if (tw && tw.k !== w.k) w.also = tw;
  else if (also && also.k !== w.k && w.k !== 'noAcGen') w.also = also;
  return w;
}
// step のあとに G.last に残す分を作る
export function explainStep(G, sol, t) {
  ADJ_MEMO = [null, null]; EX_MEMO = { G, t, subs: new Map(), at: null };
  try { return explainStep0(G, sol, t); } finally { ADJ_MEMO = null; EX_MEMO = null; }
}
function explainStep0(G, sol, t) {
  const byNode = new Map();
  for (const r of sol.results) for (const n of r.net.nodes) (byNode.get(n) || byNode.set(n, []).get(n)).push(r);
  const why = {};
  for (const [n, d] of sol.dem) {
    if (!(d.a > 1e-6)) continue;
    const ratio = Math.min(1, sol.served.get(n) || 0);
    if (ratio < 0.999) why[n] = townWhy(G, sol, byNode, n, t);
    else if (sol.dim.has(n)) why[n] = { k: 'dim' };
  }
  const pw = {};
  for (const p of G.plants) {
    const r = (byNode.get(p.site) || []).find((x) => x.net.plants.includes(p) || x.net.vre?.includes(p) || x.net.bess?.includes(p));
    const w = plantWhy(G, p, r, t);
    if (r && (w.k === 'demand' || w.k === 'full')) w.towns = r.net.nodes.filter((n) => (sol.dem.get(n)?.a || 0) > 1e-6).sort((a, b) => sol.dem.get(b).a - sol.dem.get(a).a);
    pw[p.id] = w;
  }
  // 網ごと：需要・届いた量・使える発電機（予備）。発電所のある網と、発電所につながっていない町（まとめて1つ）
  // 1.14.3：届いていない町がある網は、未達量が多い順に上位3町 id と原因違い数（otherWhy）を残す
  const missOf = (n) => {
    const d = sol.dem.get(n)?.a || 0;
    const ratio = Math.min(1, sol.served.get(n) || 0);
    return d > 1e-6 && ratio < 0.999 ? d * (1 - ratio) : 0;
  };
  const missInfo = (list) => {
    const ms = list.filter((n) => why[n] && why[n].k !== 'dim' && missOf(n) > 0).sort((a, b) => missOf(b) - missOf(a));
    if (!ms.length) return {};
    const topTxt = whyText(G, why[ms[0]]);
    const otherWhy = ms.slice(1).filter((n) => whyText(G, why[n]) !== topTxt).length;
    return { miss: ms.slice(0, 3), ...(otherWhy ? { otherWhy } : {}) };
  };
  const nets = [];
  for (const r of sol.results) {
    const towns = r.net.nodes.filter((n) => (sol.dem.get(n)?.a || 0) > 1e-6);
    if (!towns.length && !r.readyCap) continue;
    const load = towns.reduce((s, n) => s + sol.dem.get(n).a, 0);
    const got = towns.reduce((s, n) => s + (r.net.dc ? sol.src.get(n)?.dc || 0 : sol.src.get(n)?.ac || 0), 0);
    const main = towns.sort((a, b) => sol.dem.get(b).a - sol.dem.get(a).a)[0] || r.net.plants[0]?.site;
    nets.push({ dc: !!r.net.dc, hz: r.hz || 0, main, towns: towns.length, load, got, cap: r.readyCap, plants: r.net.plants.length, ...(!r.net.dc ? { K: r.K || 0, govFree: r.govFree || 0, govLimit: r.govLimit || 0 } : {}), ...missInfo(towns), ...(r.fcFlows ? { fcFlows: r.fcFlows } : {}), ...(r.reserveCut > 1e-3 ? { reserveCut: r.reserveCut } : {}), ...(!r.net.dc && r.xWaste > 1e-6 ? { waste: r.waste || 0, xWaste: r.xWaste } : {}), ...(r.afc ? { afc: { kw: r.afc.kw, room: r.afc.room, n: r.afc.plants.length, x0: r.afc.x0, x: r.afc.x ?? r.x } } : {}), ...(r.vs ? { vs: { kw: r.vs.kw, x0: r.vs.x0, x: r.vs.x } } : {}), ...(r.ed ? { lambda: r.lambda, ed: { kw: r.ed.kw, n: r.ed.n, hydroCo: !!r.ed.hydroCo, hydroKw: r.ed.hydroKw || 0, hydroN: r.ed.hydroN || 0 } } : {}) });
  }
  const loose = [...sol.dem.keys()].filter((n) => (sol.dem.get(n).a > 1e-6) && !(byNode.get(n) || []).length);
  if (loose.length) nets.push({ none: true, main: loose[0], towns: loose.length, load: loose.reduce((s, n) => s + sol.dem.get(n).a, 0), got: 0, cap: 0, plants: 0, ...missInfo(loose) });
  return { why, pw, nets };
}
// 原因の文（1行）
export const hoursShort = (h) => (h >= 48 ? `${Math.ceil(h / 24)}日` : `${Math.max(1, Math.ceil(h))}時間`);
export function whyText(G, w) {
  if (!w) return '';
  if (w.also) return `${whyText(G, { ...w, also: null })}。また、${whyText(G, w.also)}`;
  const nm = (id) => nodeOf(G, id)?.name || '';
  const ln = (id) => {
    const l = G.lines.find((x) => x.id === id);
    return l ? lineName(G, l) : '線';
  };
  const hh = hoursShort;
  switch (w.k) {
    case 'black': return `全域停電（復旧まで あと${hh(w.h)}）`;
    case 'blackP': return `発電所が全域停電からの復旧待ち（あと${hh(w.h)}）`;
    case 'shed': return `負荷遮断：周波数が下がりすぎないよう、需要の ${Math.round(w.v * 100)}% を切り離した（発電所の出力・予備力が足りない）`;
    case 'start': return `発電所が起動中（あと${hh(w.h)}）`;
    case 'late': return `発電所が待機中（起動に${hh(w.h)}かかり、起動が終わる時刻には足りる見込みなので起動していない）`;
    case 'build': return `発電所が工事中（あと${hh(w.h)}）`;
    case 'down': return `発電所が事故・故障で止まっている（修理 あと${hh(w.h)}）`;
    case 'idle': return '発電所を休止している（運転のパネルで休止をやめる）';
    case 'dcShort': return `直流の発電所の出力が足りない（あと ${fmtKw(w.kw)}）。交流からも届いていない`;
    case 'short': return `発電所の出力が足りない（あと ${fmtKw(w.kw)}）`;
    case 'noLine': return '発電所につながっていない（線がない）';
    case 'noAcGen': return `つながった交流の網に発電所がない${w.other ? '（直流の火力は交流の線に送れない）' : ''}`;
    case 'noDcGen': return `つながった直流の網に発電所がない${w.other ? '（交流の発電所は直流の線に送れない）' : ''}`;
    case 'noSub': return `${nm(w.town)}に変電所がない（11 kV 以上の送電線は、町の側に変電所が要る）`;
    case 'lineDown': return `途中の線が止まっている：${ln(w.line)}（事故・過負荷${w.h ? `。あと${hh(w.h)}` : ''}）`;
    case 'lineWork': return `途中の線が工事中：${ln(w.line)}（あと${hh(w.h)}）`;
    case 'lineHz': return `途中の線が切れている（周波数違い）：${ln(w.line)}（50 Hz と 60 Hz の網を交流の線でつなぐと、脱調して保護装置で切れる）`;
    case 'dim': return '直流の電圧が下がっている（電灯が暗い。品質の低下で料金が少し減る）';
    case 'noConv': return `電鉄用の変換所がない（交流を${tramVolt(G)}に変える設備が要る）`;
    case 'convCap': return `電鉄用の変換所の容量が足りない（あと ${fmtKw(w.need)}）`;
    case 'tramDown': return `架線の事故で電鉄が止まっている（あと${hh(w.h)}）`;
    case 'vCut': return w.branch ? `3.3 kV の枝の電圧崩壊で停電（あと${hh(w.h)}）` : w.net ? `電圧崩壊で網の需要が止まっている（あと${hh(w.h)}）` : `低い電圧で需要の ${Math.round((w.v || 0) * 100)}% が止まっている（あと${hh(w.h)}）`;
    default: return '';
  }
}
// 発電所の出力の理由（1行）
export function plantWhyText(G, p, w) {
  if (!w) return '';
  const hh = hoursShort;
  const towns = (w.towns || []).map((id) => nodeOf(G, id)?.name).filter(Boolean);
  const to = towns.length ? `${towns.slice(0, 3).join('・')}${towns.length > 3 ? ` ほか${towns.length - 3}か所` : ''}に送っている` : '';
  switch (w.k) {
    case 'build': return `工事中（あと${hh(w.h)}）`;
    case 'turbWork': return `水車の取り替え中（あと${hh(w.h)}）`;
    case 'night': return '日が出ていないので、発電していない';
    case 'storm': return '風が強すぎるので、風車を止めている（羽根を風と平行にして、力を逃がす）'; // 1.82.0
    case 'calm': return evOn(G, 'typhoon') ? '台風で風が強すぎるので、風車を止めている' : '風が弱いので、発電していない（3 m/s から回り始める）';
    case 'noSync': return 'つながった網で、回っている発電機がない。パワーコンディショナは網の電圧に合わせて動くので、いまは送れない';
    case 'batIn': return w.sur ? '余った電気をためている' : '夜の余力でためている';
    case 'batOut': return w.force ? '足りないので、残りを出している' : w.gov ? '周波数が下がったので、すぐに出している' : '残りの需要の高い時間なので、出している';
    case 'batWait': return '待機：残りの需要がもっと高い時間に取っておく';
    case 'batEmpty': return '残りがない。電気が余る時間か、夜の余力でためる';
    case 'curtail': return `出せる ${fmtKw(w.able)} のうち ${fmtKw(w.cut)} を抑えている（火力を最低まで下げても電気が余るため）`;
    case 'vre': return `出せる ${fmtKw(w.able)} を全部送っている（燃料がいらないので、先に使う）`;
    case 'down': return `事故・故障で止まっている（修理 あと${hh(w.h)}）`;
    case 'idle': return '休止している';
    case 'switching': return `両サイクルの切り替え中（出力 0・あと${hh(w.h)}）`;
    case 'black': return `全域停電からの復旧待ち（あと${hh(w.h)}）`;
    case 'start': return `起動中：あと${hh(w.h)}${w.res ? '（予備力の目標のために起動）' : '（このままでは足りなくなるので起動）'}`;
    case 'minDown': return `止めたばかりで起動できない（あと ${Math.max(1, Math.ceil(w.h))} 時間）`;
    case 'late': return `待機：起動に${hh(w.h)}かかる。起動しても間に合う時刻には足りている見込み`;
    case 'enough': return '待機：ほかの発電所で足りている（または需要がない）';
    case 'lowOff': return '待機：最低出力で回し続けるより、止めてまた動かすほうが燃料が少ないので、給電の自動が止めた（要る時刻に間に合うよう、また起動する）';
    case 'wasteOff': return '待機：最低出力の余りが出る時間なので給電の自動が止めた（要る時刻に間に合うよう、また起動する）';
    case 'full': return `全開で運転中${to ? `（${to}）` : ''}`;
    case 'cc': return `全開で運転中：いま出せるのは ${fmtKw(w.cap)} まで（気温 ${w.T.toFixed(0)} ℃${w.dn ? `・${w.dn} 台が故障` : ''}）`; // 1.69.0
    case 'steam': return `蒸気が減っている：いま出せるのは ${fmtKw(w.cap)} まで（補充井を掘ると戻る）`; // 1.72.0
    case 'wet': return `木が湿っているので、出せるのは ${fmtKw(w.cap)} まで（燃えた熱の一部が、水を蒸発させるのに使われる）`; // 1.85.0
    case 'water': return `水が少ない：いま出せるのは ${fmtKw(w.cap)} まで`;
    case 'conv': return `周波数をそろえる工事中：出力は 8 割（${fmtKw(w.cap)}）まで（順に止めて改造している）`;
    case 'noDemand': return 'つながった町に需要がない';
    case 'noLoad': return 'いまは需要がない時間';
    case 'min': return '最低出力で運転中（需要が少なく、余りが出ている。交流の網では余りが周波数を上げる）';
    case 'noStop': return '電圧のために止めない指定で運転中';
    case 'ucKeep': return `起動費より安いので、最低出力で回している（${w.dss ? '毎日の起動停止' : '総合自動給電'}）`;
    case 'reserve': return '予備力の目標のために、最低出力で運転中';
    case 'rough': return '指令所の手順：その日のピークに要る台数＋1台は、1日通して動かす（夜も止めない）';
    case 'demand': return `つながった町の需要と損失の分だけ出している${to ? `（${to}）` : ''}`;
    default: return '';
  }
}

// 1.23.0 調速機（ガバナ）の設定を変えたときの網の系統定数 K と最大 1 台脱落時の周波数落ち込み見込み
// 1.68.0 ほかに支える発電機がない網では、落ち込みが周波数そのもの（50・60 Hz）になる。数字ではなく言葉で出す
export const govDropTxt = (v, f0 = 50) => (v >= f0 * 0.5 ? '支える発電機がなく停電' : `${v.toFixed(2)} Hz`);
export function govPreview(G, lc, spec) {
  const t = G.t;
  const target = spec.plantId ? G.plants.find((x) => x.id === spec.plantId) : null;
  const acNets = networks(G, t, false).filter((n) => !n.dc);
  let net = null;
  if (target) {
    net = acNets.find((n) => n.plants.includes(target));
  } else if (spec.site) {
    const vk = isSplitSite(G, spec.site) && (spec.hz === 50 || spec.hz === 60) ? `${spec.site}@${spec.hz}` : spec.site;
    net = acNets.find((n) => n.vnodes?.includes(vk) || n.nodes.includes(spec.site));
  }
  const f0 = net?.plants?.find((x) => x.hz)?.hz || target?.hz || spec.hz || G.hz || 50;
  const basePlants = (net?.plants || []).filter((x) => P(x).ac && plantReady(x, t) && !x.idle && x.downUntil <= t && x.hold <= t);
  const toUnit = (p, govOv = undefined) => {
    const obj = govOv !== undefined ? { ...p, gov: govOv } : p;
    const cap = p.readyAt <= t ? capNow(G, p, t, false, lc) : p.kw;
    return { p: obj, kw: p.kw, cap, min: plantMin(p) * p.kw, head: cap };
  };
  let beforeUnits, afterUnits;
  if (target) {
    const hasT = basePlants.includes(target);
    const list = hasT ? basePlants : [...basePlants, target];
    beforeUnits = list.map((x) => toUnit(x));
    afterUnits = list.map((x) => (x === target ? toUnit(x, spec.gov) : toUnit(x)));
  } else {
    const newP = { id: '__new__', type: spec.type, kw: spec.kw, site: spec.site, hz: f0, readyAt: t, ...(spec.gt ? { gt: spec.gt, ax: spec.ax } : {}) };
    beforeUnits = [...basePlants.map((x) => toUnit(x)), toUnit(newP, { mode: 'free', droop: 0.05 })];
    afterUnits = [...basePlants.map((x) => toUnit(x)), toUnit(newP, spec.gov)];
  }
  const netLast = net ? G.last?.nets?.find((x) => !x.dc && net.nodes.includes(x.main)) : null;
  let load = netLast?.load || 0;
  let assumedLoad = false;
  if (!(load > 1)) {
    const townSet = new Set(net?.nodes || (spec.site ? [spec.site] : []));
    const acc = G.loads.filter((l) => townSet.has(l.town)).reduce((a, l) => a + l.kw, 0);
    load = acc > 1 ? acc * 0.7 : afterUnits.reduce((a, u) => a + u.cap, 0) * 0.5;
    assumedLoad = true;
  }
  const batU = (net?.bess ? bessRun(net, t)?.govUnits() : null) || []; // 1.56.0 いまある蓄電池も支える
  const kBat = batU.reduce((a, u) => a + u.kw / (u.droop * f0), 0);
  const kOf = (us) => us.reduce((a, u) => {
    const g = unitGov(u);
    return g.free && u.cap > 0 ? a + u.kw / (g.droop * f0) : a;
  }, 0) + KL * load + kBat;
  const dropOf = (us) => {
    if (!us.length) return { drop: 0, topKw: 0 };
    const order = [...us.filter((u) => u.p.type === 'nuclear'), ...us.filter((u) => u.p.type !== 'nuclear')];
    const pl = dispatch(order, load);
    const running = order.filter((u) => (pl.out.get(u.p.id) || 0) > 0.05);
    const cand = running.length ? running : order;
    const top = [...cand].sort((a, b) => b.kw - a.kw)[0];
    const rest = order.filter((u) => u !== top).map((u) => ({ ...u, head: Math.max(0, u.cap - (pl.out.get(u.p.id) || 0)) }));
    const dP = Math.max(pl.out.get(top.p.id) || 0, Math.min(top.cap, load * 0.3));
    const drop = freqDrop(batU.length ? [...rest, ...batU] : rest, dP, Math.max(load, dP, 1), f0).x;
    return { drop, topKw: top.kw };
  };
  const bD = dropOf(beforeUnits), aD = dropOf(afterUnits);
  return {
    f0,
    load,
    assumedLoad,
    kBefore: kOf(beforeUnits),
    kAfter: kOf(afterUnits),
    dropBefore: bD.drop,
    dropAfter: aD.drop,
    topKwBefore: bD.topKw,
    topKwAfter: aD.topKw,
  };
}
