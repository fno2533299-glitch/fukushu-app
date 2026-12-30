// 動く系統の計算（1.14.5 で grid.js から分けた）：建設・両サイクル・申し込み・収益の使い道・収支のまとめ・経営再建
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う

import { stabTick } from './gridstab.js';
import { CC_AXES, CC_CLASSES, ccUnits, unitKwOf } from './gridcc.js';
import { isOw, OW_FOUNDS, OW_TURBS, owArea, owCostK, owCount, owSite, owSpec, owUsed } from './gridow.js'; // 1.82.0
import { BIO_RMAX, bioAreaOf, bioRivals, bioSpec } from './gridbio.js'; // 1.85.0
import { GEO_MODES, geoCostK, geoFlow, geoSpec, geoUsed } from './gridgeo.js';
import { busLineBase, busTick } from './gridbus.js';
import { cbAfterUp, cbDefault, cbLine, cbTick, clrSync } from './gridcb.js';
import { ugAll, ugCheck, ugTowns, UG_BUSTLE } from './gridug.js';
import * as J from './gridjapan.js';
import { straitSea, seaDist, hopOf } from './gridsea.js';
import {
  BLUEPRINTS, buildPrice, CABLE_C, cableCapFactor, cableLc, CAP_COST, closedWhy, coinOf, CONV_SIZES, convCost, CONVS, dailyMaint, DEBT_INTEREST, DEBT_RATE, defaultTurbine, distKm,
  dmaxOf, FC_HISTORY_SITES, FC_MAX, FC_SIZES, fcCost, FCS, GATE_NAMES, GEN_VSETS, GOV_DROOPS, govFixWhy, gridDmax, gridTables, HVDC, HVDC_CABLE_K, HVDC_HISTORY, HVDC_MAX, HVDC_SIZES,
  hvdcConvCost, hvdcLoss, isHokuhon, isHydroType, isJapan, LINE_C, LINE_OPTS, lineKv, LINES, loadMix, LOADS, MAX_CIRCUITS, MAX_ERA, modeOf, newEconDay, newGrid, nodeOf, nodeOpen,
  OPT_K, optCostK, optOn, peakHour, PERF, plantEra, plantFuel, plantGov, PLANTS, REACTORS, removeBack, RETRO_K, roundYen, routeInfo, rxFits, seasonOf, SHUNT_MODES, SHUNT_SIZES, shuntMvar, startId, SUB_K, SUB_OPTS, SUB_SIZES, SUB_TAP_DOWN_H, SUB_TAPS, SUB_VAR_OPTS, subCost, subSizeEra,
  cabKm, REWIRE_K, UG_K, WIRE_KV, WIRES, wireAt, wireCost, wireLineOk, wireList, wireName,
  SYNC_COND_COST_K, SYNC_COND_SIZES, TERRAINS, townActive, TR, turbineAllowed, YEAR_DAYS,
  fmtYen,
} from './griddata.js';
import {
  assignSplitSides, capNow, evOn, fuelPrice, isSplitSite, lineCircuits, lineDownUntil, lineVEnd, loadKw, networks, nodeIdOf, P, plantEff, plantReady, plantVNode, sideOfVNode,
  solve, townForecast, townVNode, townWhy, whyText,
} from './gridnet.js';
import { addReport, fmtKw, lineName, markTramHist, nearestLitTown, note, targetOf } from './gridevents.js';
import { ctrlDurK } from './gridctrl.js';
import { step } from './gridstep.js';
import { initFactoryMachLife, installOnNewFactory, loadHasGoodPf, maybeAskOnFactory } from './gridconsult.js';
import { applyTramTrain, initTramLife, maybeAskOnTram, pickTrainForTown, trainOpen, tramVolt } from './gridtrain.js';
import { applyLampLight, initLampLife, lightOpen, lightTowns, maybeAskOnLamp, pickLightForTown } from './gridlight.js';
import { maybeAskDriveOnFactory } from './griddrive.js';
import { maybeAskCellOnFactory } from './gridcell.js';
import { applyHot, hotRate, maybeAskHotOnFactory } from './gridhot.js';
import { maybeAskLiftOnShop } from './gridlift.js';
import { nightDayKwh, nightYen } from './gridnight.js';
import { finishTechRecord, rdDoingList, researchSlotsFree, slotFullWhy, techCheck, techDone, techOf } from './gridtech.js';
import { defaultOpenTurbine, turbOpenState } from './gridmod.js';
import { kvMixCheck } from './gridloop.js';
import { VF } from './gridincv.js';
import { BESS_KINDS, bessCostK, bessFirm, isInv } from './gridbess.js';
import { isVre } from './gridvre.js';

// ---- 建設（学習通貨。支出の記録は呼び出し側）----
// 時代：今の時代までは 'ok'、次の時代のものは 'proto'（試作：建設費3倍・故障率3倍・効率は下限）、それより先は 'no'
export function eraStatus(ctx, era, level = 0, lc = null) {
  if (era > MAX_ERA) return 'no';
  const curEra = ctx?.era || 1;
  const curLv = lc?.level ?? ctx?.level ?? 1;
  if (era <= curEra) return level && curLv < level ? 'proto' : 'ok';
  return era === curEra + 1 ? 'proto' : 'no';
}
// 1.10.1 開放条件の2段：小さな設備は1問正解（lc.gate）、大きな設備・新しい方式は1問以上定着（lc.gateM。一度定着すれば下がらない）
export function gateCheck(lc, gates, needMaster = false) {
  if (!gates?.length) return null;
  if (!needMaster) {
    const miss = gates.filter((g) => !lc.gate?.[g]);
    if (!miss.length) return null;
    return { ok: false, why: `「${miss.map((k) => GATE_NAMES[k]).join('」「')}」の単元で、まだ1問も正解していない`, gates: miss };
  }
  const miss = gates.filter((g) => !lc.gateM?.[g]);
  if (!miss.length) return null;
  const hasCorrect = miss.every((g) => lc.gate?.[g]);
  const names = `「${miss.map((k) => GATE_NAMES[k]).join('」「')}」`;
  return { ok: false, why: `${names}の単元の問題を 1 問、定着させると開く（定着：日をあけて続けて正解）${hasCorrect ? '。正解はある。あと少しで定着' : ''}`, gates: miss, needMaster: true };
}
// 1.44.0 275 kV の線を建てられるか（場所は問わない）。分路リアクトルを開く条件に使う
export function line275Open(G, lc) {
  const K = LINES.ac275;
  const st = eraStatus(G, K.era, K.level, lc);
  if (st === 'no') return { ok: false, why: '275 kV の線を建てられる時代から' };
  const gc = gateCheck(lc, K.gates, !!K.masteredGate);
  if (gc) return { ...gc, why: `275 kV の線と同じ条件：${gc.why}` };
  const proto = st === 'proto';
  const tc = techCheck(G, lc, { line: 'ac275' }, proto);
  if (tc) return tc;
  if (K.blueprint && !lc?.blueprint?.[K.blueprint]) return { ok: false, why: `275 kV の線と同じ条件：設計図「${BLUEPRINTS[K.blueprint].name}」がない`, blueprint: K.blueprint };
  return { ok: true, proto };
}
export const buildHours = (base, lc, perf, G = null) => Math.max(1, Math.round(base * (1 - 0.3 * perfNow(G, lc, perf))));
// 建てられる場所か
export function siteAllows(G, type, siteId) {
  const n = nodeOf(G, siteId);
  const at = PLANTS[type].at;
  if (at === 'town') return !!n.town;
  if (at === 'coal') return !!n.town || !!n.coal;
  if (at === 'bigcoal') return !!n.coal || (!!n.town && n.tags.includes('coast'));
  if (at === 'coast') return !!n.town && n.tags.includes('coast');
  if (at === 'nuclear') return !!n.npp;
  if (at === 'geo') return !!n.geo;
  if (at === 'owind') return !!n.ow;
  if (at === 'pumped') return !!n.pumped || (!!n.hydro && (!!n.pond || !!n.dam));
  if (at === 'hydro') return !!n.hydro;
  if (at === 'dam') return !!n.hydro && !!n.dam;
  return !!n.hydro && !!n.pond;
}
// 発電所の見積もり。{ ok, cost, hours, proto, why }
// 交流の網（線でつながった仮想節点。工事中・止まっている線も含む）。1.8.0：周波数違いで切れている線は含めない
function acVComponent(G, vstart) {
  const adj = new Map();
  for (const l of G.lines) {
    if (LINES[l.kind].dc || l.hzTrip) continue;
    const va = lineVEnd(G, l, 'a'), vb = lineVEnd(G, l, 'b');
    (adj.get(va) || adj.set(va, []).get(va)).push(vb);
    (adj.get(vb) || adj.set(vb, []).get(vb)).push(va);
  }
  const seen = new Set([vstart]);
  const stack = [vstart];
  while (stack.length) for (const m of adj.get(stack.pop()) || []) if (!seen.has(m)) seen.add(m), stack.push(m);
  return seen;
}
export function acComponent(G, id, side = null) {
  const start = isSplitSite(G, id) ? `${id}@${side === 60 ? 60 : side === 50 ? 50 : sideOfVNode(townVNode(G, id)) || 50}` : id;
  return new Set([...acVComponent(G, start)].map(nodeIdOf));
}
function netHzV(G, vstart) {
  const c = acVComponent(G, vstart);
  const hzAt = new Map();
  for (const p of G.plants) {
    if (!PLANTS[p.type].ac) continue;
    const ph = p.dualHz ? p.dualSide || p.hz : p.hz;
    if (!ph) continue;
    const vp = plantVNode(G, p);
    if (c.has(vp) && !hzAt.has(vp)) hzAt.set(vp, ph);
  }
  if (!hzAt.size) return G.hz || null;
  if (hzAt.has(vstart)) return hzAt.get(vstart);
  const adj = new Map();
  for (const l of G.lines) {
    if (LINES[l.kind].dc || l.hzTrip) continue;
    const va = lineVEnd(G, l, 'a'), vb = lineVEnd(G, l, 'b');
    (adj.get(va) || adj.set(va, []).get(va)).push(vb);
    (adj.get(vb) || adj.set(vb, []).get(vb)).push(va);
  }
  const seen = new Set([vstart]);
  let ring = [vstart];
  while (ring.length) {
    const next = [];
    for (const v of ring) for (const m of adj.get(v) || []) if (!seen.has(m)) seen.add(m), next.push(m);
    const hit = next.filter((v) => hzAt.has(v)).map((v) => hzAt.get(v)).sort();
    if (hit.length) return hit[0];
    ring = next;
  }
  return G.hz || null;
}
// その地点の交流の網の周波数（1.6.0：系統ごと。1.13.0：分割地点は side で 50/60 側を指定）
export function netHz(G, id, side = null) {
  if (!isSplitSite(G, id)) return netHzV(G, id);
  if (side === 50 || side === 60) return netHzV(G, `${id}@${side}`);
  const h50 = netHzV(G, `${id}@50`), h60 = netHzV(G, `${id}@60`);
  if (h50 && !h60) return h50;
  if (h60 && !h50) return h60;
  if (h50 && h50 === h60) return h50;
  return null;
}
export function netHzSides(G, id) {
  if (!isSplitSite(G, id)) {
    const h = netHzV(G, id);
    return { 50: h === 50 ? 50 : null, 60: h === 60 ? 60 : null };
  }
  return { 50: netHzV(G, `${id}@50`), 60: netHzV(G, `${id}@60`) };
}
// 画面に出す周波数：いちばん乱れている網（なければ古い島の周波数）。使っている周波数の一覧
export const freqNow = (G) => G.last?.hz || G.hz || null;
export const hzList = (G) => [...new Set(G.plants.filter((p) => PLANTS[p.type].ac && p.hz).map((p) => p.hz))].sort();
// 1.8.0：周波数の違う網も交流の線で結べる（禁止はしない）。つないだ瞬間に脱調して、保護装置で切れる（hzCheck）
export const HZ_WARN = 'この線は 50 Hz の網と 60 Hz の網をつなぐ。つないだ瞬間に脱調して、保護装置で切れる（電気は送れない）。FC か両サイクル発電所があれば、つないでも切れない';
// 海をこえる線は、史実の禁止ではなく、まだ開いていない技術（海峡線が開くのは戦後復興の版から）。史実モードだけ史実の年を添える
export const SEA_WHY = '海をこえる線（海峡を渡る鉄塔・海底ケーブル）の技術は、まだない（この先の時代に開く）';
export const SEA_FACT = '史実では 1945 年に関門で本州と九州がつながった';
export const seaWhy = (G) => (modeOf(G) === 'history' ? `${SEA_WHY}。${SEA_FACT}` : SEA_WHY);
// 1.10.0 海峡を渡る交流の線（戦後復興 E4b から、両モード）：島の違う2地点を交流の線（66 kV 以上）で結べる。
// ただし線の海の上の長さ（gridsea.js）が 3 km 以下のときだけ（狭い海峡を高い鉄塔で渡る）。海の上は 1 km あたり陸の 10 倍の費用、海沿いの危険（塩害）が付く。
// 史実モードは関門（下関〜小倉・八幡）だけ。E4 までは 1.8.0 の seaWhy のまま
export const STRAIT_ERA = 5, STRAIT_KV = 66, STRAIT_K = 10;
export const HOP_ERA = 6, CABLE_ERA = 6, CABLE_K = 10;
export const KANMON = ['shimonoseki', 'kokura'];
export const isKanmon = (a, b) => KANMON.includes(a) && KANMON.includes(b) && a !== b;
export const CHUSHI = ['hiroshima', 'matsuyama'];
export const isChushi = (a, b) => CHUSHI.includes(a) && CHUSHI.includes(b) && a !== b;
export const STRAIT_WIDE = '海の上の長さが 3 km を超える。この海峡は広すぎて、鉄塔では渡れない（海底ケーブルの技術はまだない）';
export const STRAIT_HISTORY = '史実モードでは、海峡を渡る線は関門（1945年）と中四幹線（1962年、E5 から）だけ';
export const CABLE_HISTORY = '史実モードでは、海底ケーブルの連系はない（海を越えた連系は関門・中四・北本だけ）';
export const CABLE_TOO_LONG = '海の上が長すぎる（150 km をこえるケーブルはこの時代にはない）';
// 1.82.0 五島は、史実でも九州と海底ケーブルでつながっている（2005 年 五島連系設備）。史実モードでも引ける
export const isGotoCable = (G, a, b) => { const i = [a, b].map((x) => nodeOf(G, x)?.island); return i.includes('五島') && i.includes('九州'); };
// 島をまたぐ見積もり：{ ok:false, why, sea:true } か { ok:true, seaKm?, hop?, cableKm? }
function straitCheck(G, lc, a, b, K) {
  const era = G?.era || 1;
  if (era < STRAIT_ERA || K.dc) return { ok: false, why: seaWhy(G), sea: true };
  if (K.kv < STRAIT_KV) return { ok: false, why: `海峡を渡る線は ${STRAIT_KV} kV 以上（高い鉄塔で渡る送電線）`, sea: true, strait: true };
  const hist = modeOf(G) === 'history' && isJapan(G);
  const sk = isJapan(G) ? straitSea(a, b) : null;
  if (sk != null) {
    if (hist && !isKanmon(a, b)) return { ok: false, why: STRAIT_HISTORY, sea: true, strait: true };
    const tc = techCheck(G, lc, { strait: true }, false);
    if (tc) return tc;
    return { ok: true, seaKm: sk };
  }
  const hop = isJapan(G) ? hopOf(a, b) : null;
  if (hop) {
    if (era < HOP_ERA) return { ok: false, why: hist ? STRAIT_HISTORY : '島づたいの長い径間（中四幹線）は高度成長（E5）から', sea: true, strait: true };
    const tc = techCheck(G, lc, { hop: true }, false);
    if (tc) return tc;
    return { ok: true, seaKm: hop.seaKm, hop };
  }
  if (era < CABLE_ERA) return { ok: false, why: hist ? STRAIT_HISTORY : STRAIT_WIDE, sea: true, strait: true };
  if (hist && !isGotoCable(G, a, b)) return { ok: false, why: CABLE_HISTORY, sea: true, cable: true };
  const ck = isJapan(G) ? seaDist(a, b) : null;
  if (ck == null) return { ok: false, why: CABLE_TOO_LONG, sea: true, cable: true };
  const gc = gateCheck(lc, ['cable'], true);
  if (gc) return { ...gc, sea: true, cable: true };
  const tc = techCheck(G, lc, { cable: true }, false);
  if (tc) return { ...tc, sea: true, cable: true };
  return { ok: true, cableKm: ck };
}
export function quotePlant(G, lc, { type, kw, site, hz = null, turb = null, rx = null, gt = null, ax = null, gm = null, gT = null, bt = null, bh = null, wt = null, sp = null, bf = null, dm = null }) {
  const D = PLANTS[type];
  const size = D.sizes.find((s) => s[0] === kw);
  if (!size) return { ok: false, why: '大きさが選べない' };
  const vre = isInv(type);
  const st = eraStatus(G, Math.max(D.era, size[2]?.era || 0), 0, lc);
  if (st === 'no') return { ok: false, why: 'まだ先の時代の設備' };
  if (!siteAllows(G, type, site)) return { ok: false, why: vre ? (type === 'owind' ? '洋上風力は、風車を建てる海のある地点だけ' : type === 'wind' ? '風が強い、海沿いの町だけ' : type === 'bess' ? '蓄電池は町に建てる' : '太陽光は町に建てる') : D.at === 'coast' ? 'タンカーで運ぶので、海沿いの町だけ' : D.at === 'dam' ? '貯水池式の水力（ダム）はダムの地点だけ' : D.at === 'nuclear' ? '原子力発電所は原子力の地点（海沿い）だけ' : D.at === 'geo' ? '地熱発電所は、地下に熱い蒸気がある地点だけ' : D.at === 'pumped' ? '揚水発電所は揚水・ダム・調整池の地点だけ' : 'この場所には建てられない' };
  if (!nodeOpen(G, site)) return { ok: false, why: closedWhy(G, nodeOf(G, site)), closed: true };
  const gc = gateCheck(lc, D.gates, !!D.masteredGate);
  if (gc) return gc;
  const proto = st === 'proto';
  const tc = techCheck(G, lc, { plant: type }, proto) || techCheck(G, lc, { size: [type, kw] }, proto);
  if (tc) return tc;
  const bp = D.blueprint || size[2]?.blueprint;
  if (bp && !lc.blueprint[bp]) return { ok: false, why: `設計図「${BLUEPRINTS[bp].name}」がない（試験レベルに正解するか、関係する外部試験で3割以上）`, blueprint: bp };
  const R = type === 'nuclear' && rx != null && rx !== '' ? REACTORS[rx] : null; // 1.52.0 炉型（渡されなければ型なし）
  if (type === 'nuclear' && rx != null && rx !== '') {
    if (!R) return { ok: false, why: '知らない炉型' };
    if (!rxFits(rx, kw)) return { ok: false, why: `${R.short}は ${R.maxKw / 10000} 万 kW まで` };
  }
  // 1.69.0 コンバインドサイクル：ガスタービンの級と、軸の組み方（渡されなければ 1100 ℃級・一軸型）
  const cc = type === 'ccFire' ? { gt: gt || 't11', ax: ax || 'single' } : null;
  if (cc) {
    const C = CC_CLASSES[cc.gt];
    if (!C || !CC_AXES[cc.ax]) return { ok: false, why: '知らないガスタービン' };
    const ct = cc.gt === 't11' ? null : techCheck(G, lc, { gt: cc.gt }, false);
    if (ct) return { ...ct, why: `「${ct.techName}」を経営のパネルで研究すると選べる` };
    if (cc.ax === 'multi' && ccUnits({ kw, gt: cc.gt }) < 2) return { ok: false, why: '多軸型は、ガスタービンが 2 台以上のときだけ' };
  }
  // 1.72.0 地熱：方式と気水分離器の温度（渡されなければ、シングルフラッシュ〔蒸気だけの地点はドライスチーム〕と史実に近い温度）
  const geo = type === 'geo' ? geoSpec(site, gm, gT) : null;
  if (geo) {
    const M = GEO_MODES[geo.gm], ct = M.tech ? techCheck(G, lc, { flash: geo.gm }, false) : null;
    if (ct) return { ...ct, why: `「${ct.techName}」を経営のパネルで研究すると選べる` };
    const F = geoFlow(site, geo.gm, geo.gT), used = geoUsed(G.plants, site);
    if (used + kw / F.kw > 1 + 1e-9) return { ok: false, why: `この地点の蒸気で出せるのは、この方式と温度で ${fmtKw(F.kw)} まで${used > 0 ? `（いま ${Math.round(used * 100)}% を使っている）` : ''}` };
  }
  // 1.82.0 洋上風力：風車の大きさと間隔（渡されなければ 4.2 MW・直径の 7 倍）。基礎は水深で決まる
  const ow = type === 'owind' ? owSpec(wt, sp) : null;
  if (ow) {
    const S = owSite(site), F = OW_FOUNDS[S.f], ct = (F.tech && techCheck(G, lc, { ow: F.tech }, false)) || (OW_TURBS[ow.wt].tech && techCheck(G, lc, { ow: OW_TURBS[ow.wt].tech }, false));
    if (ct) return { ...ct, why: `「${ct.techName}」を経営のパネルで研究すると使える` };
    const need = owArea(owCount(kw, ow.wt), ow.wt, ow.sp), used = owUsed(G.plants, site);
    if (used + need > S.A + 1e-9) return { ok: false, why: `海が足りない：この並べ方には ${need.toFixed(0)} km² いる（使えるのは ${S.A} km²${used > 0 ? `、いま ${used.toFixed(0)} km² を使っている` : ''}）` };
  }
  // 1.85.0 バイオマス：燃料（地元の木・輸入ペレット）と、丸太を乾かす期間（渡されなければ、地元の木・6 か月）
  const bio = type === 'bio' ? bioSpec(bf, dm) : null;
  if (bio?.bf === 'import' && !nodeOf(G, site).tags?.includes('coast')) return { ok: false, why: '輸入ペレットは船で届くので、海沿いの町だけ' };
  if (bio?.bf === 'local') {
    const p = { type, kw, site, ...bio }, A = bioAreaOf(G, p), riv = bioRivals(G, site);
    if (A.R > BIO_RMAX) return { ok: false, why: `木が足りない：半径 ${Math.round(A.R)} km から集めることになる（集められるのは ${BIO_RMAX} km まで${riv > 0 ? '。近くの発電所の分も入れた広さ' : ''}）` };
  }
  // 1.76.0 電池の種類と時間（渡されなければ種類なし＝前と同じ蓄電池）
  const bat = type === 'bess' && bt ? { bt, bh: Number(bh) || BESS_KINDS[bt]?.def } : null;
  if (bat && !BESS_KINDS[bt]?.hours.includes(bat.bh)) return { ok: false, why: BESS_KINDS[bt] ? `${BESS_KINDS[bt].name}は ${BESS_KINDS[bt].hours.join('・')} 時間分だけ` : '知らない電池' };
  const node = nodeOf(G, site);
  if (isHydroType(type) && turb != null && turb !== '') {
    if (!turbineAllowed(type, turb)) return { ok: false, why: 'この種類で使えない水車' };
    if (type !== 'pumped') {
      const ts = turbOpenState(G, lc, turb, false);
      if (!ts.ok) return { ok: false, ...ts };
    }
  }
  const resolvedTurb = isHydroType(type) ? (turb || defaultOpenTurbine(G, lc, type, node)) : null;
  if (node.hydro && !node.town) {
    const used = G.plants.filter((p) => p.site === site).reduce((a, p) => a + p.kw, 0);
    if (used + kw > node.hydro) return { ok: false, why: `この川で使える水は ${fmtKw(node.hydro)} まで（いま ${fmtKw(used)}）` };
  }
  if ((node.npp || node.pumped) && node.maxKw) {
    const used = G.plants.filter((p) => p.site === site).reduce((a, p) => a + p.kw, 0);
    if (used + kw > node.maxKw) return { ok: false, why: `この地点の上限は ${fmtKw(node.maxKw)} まで（いま ${fmtKw(used)}）` };
  }
  // 交流の発電機：まだ周波数のない網に初めて建てるときは、50 Hz／60 Hz を選ぶ（hz）。ある網なら、その周波数になる
  // 1.13.0 分割地点では 50/60 側を選べる（hz が指定されていればその側、未指定で両側に網があるときは選ばせる）
  // 1.54.0 太陽光・風力は周波数を持たない（パワーコンディショナが、つながった網に合わせる）
  const split = D.ac && !vre && isSplitSite(G, site);
  const netF = D.ac ? (split && (hz === 50 || hz === 60) ? netHz(G, site, hz) || hz : netHz(G, site)) : null;
  if (D.ac && !vre && !netF && hz !== 50 && hz !== 60) return { ok: false, why: '先に周波数（50 Hz／60 Hz）を決める', hz: true };
  let cost = size[1] * (proto ? 3 : 1);
  if (R) cost *= R.cost;
  if (cc) cost *= CC_CLASSES[cc.gt].cost;
  if (geo) cost *= geoCostK(site, geo.gm, geo.gT); // 井戸の分は、同じ出力に要る井戸の数で変わる
  if (bat) cost *= bessCostK(bat);
  if (ow) cost *= owCostK(site, ow.wt, ow.sp, kw).k; // 風車・基礎・据え付け・海底ケーブル
  if (!D.ac && G.buffs.dcDiscount) cost *= 0.8;
  const base = Math.round(cost);
  const pr = buildPrice(base, plantEra(type, kw), lc, D.perf);
  return { ok: true, ...pr, base, hours: buildHours(D.build, lc, D.perf, G), proto, ...(resolvedTurb ? { turb: resolvedTurb } : {}), ...(R ? { rx } : {}), ...(cc || {}), ...(geo || {}), ...(bat || {}), ...(ow || {}), ...(bio || {}), ...(D.ac && !vre ? { freq: netF || hz, newHz: !netF && !split } : {}) };
}
export function buildPlant(G, lc, spec) {
  const q = quotePlant(G, lc, spec);
  if (!q.ok) return q;
  if (!PLANTS[spec.type].ac) G.buffs.dcDiscount = false;
  const p = { id: `P${G.nextId++}`, type: spec.type, kw: spec.kw, site: spec.site, cost: q.base, proto: q.proto, builtAt: G.t, readyAt: G.t + q.hours, on: false, onAt: null, downUntil: 0, idle: false, store: 0, hold: 0, done: false, ...(q.turb ? { turb: q.turb } : {}), ...(q.rx ? { rx: q.rx } : {}), ...(q.gt ? { gt: q.gt, ax: q.ax } : {}), ...(q.gm ? { gm: q.gm, gT: q.gT, stm: 1 } : {}), ...(q.bt ? { bt: q.bt, bh: q.bh, cyc: 0 } : {}), ...(q.wt ? { wt: q.wt, sp: q.sp } : {}), ...(q.bf ? { bf: q.bf, dm: q.dm } : {}), ...(spec.type === 'nuclear' ? { inspectSeason: 0 } : {}), ...(spec.type === 'pond' || spec.type === 'dam' ? { spill: 0, store0: 0 } : {}) };
  if (q.freq) p.hz = q.freq; // 交流の発電機の周波数（網が分かれたり、つながったりしても変えない）
  if (PLANTS[spec.type].ac && spec.type !== 'nuclear' && spec.type !== 'geo' && !isInv(spec.type) && lc?.gate?.freq && spec.gov) {
    p.gov = { mode: spec.gov.mode === 'limit' ? 'limit' : 'free', droop: GOV_DROOPS.includes(Number(spec.gov.droop)) ? Number(spec.gov.droop) : 0.05 };
  }
  if (q.newHz) addReport(G, { title: `周波数を ${q.freq} Hz に決めた`, what: `${nodeOf(G, spec.site).name}の交流の網は、これから ${q.freq} Hz で動く。周波数の違う網と交流の線でつなぐと、脱調して切れる（網が分かれたり、つながったりしても、発電機の周波数は変わらない）。`, units: [] });
  G.plants.push(p);
  G.yr.built = (G.yr.built || 0) + 1;
  // 1.12.0 原子力は最先頭、揚水は末尾（夜にくみ上げ昼の山で発電）、水力は先頭、火力は末尾に入れる（あとで並べ替えられる）
  if (isInv(spec.type)) return { ...q, plant: p }; // 1.54.0 いつも先に使うので、優先順位の一覧に入れない
  if (spec.type === 'nuclear') G.priority.unshift(p.id);
  else if (spec.type === 'pumped' || PLANTS[spec.type].coal) G.priority.push(p.id);
  else G.priority.unshift(p.id);
  return { ...q, plant: p };
}
// 1.23.0 発電所の調速機（ガバナ）の運転設定（費用なし・次の 1 時間から効く）
export function setPlantGov(G, lc, plantId, gov) {
  const p = G.plants.find((x) => x.id === plantId);
  if (!p) return { ok: false, why: '発電所がない' };
  if (!PLANTS[p.type]?.ac) return { ok: false, why: '直流の発電所には調速機の設定がない' };
  if (govFixWhy(p.type)) return { ok: false, why: govFixWhy(p.type) };
  if (isVre(p.type)) return { ok: false, why: '太陽光・風力には調速機がない' };
  if (p.type === 'bess') return { ok: false, why: '蓄電池は、いつも調定率 2% で周波数を支える' };
  const gc = gateCheck(lc, ['freq'], false);
  if (gc) return gc;
  const mode = gov?.mode === 'limit' ? 'limit' : 'free';
  const d = Number(gov?.droop);
  const droop = GOV_DROOPS.includes(d) ? d : 0.05;
  p.gov = { mode, droop };
  return { ok: true, plant: p, gov: p.gov };
}
// 1.41.0 発電所の送り出し電圧・水力の調相運転・電圧のために止めない（G.acRules が true の系統だけ）
export function setPlantVSet(G, lc, plantId, vSet) {
  if (!G?.acRules) return { ok: false, why: 'この系統では使えない' };
  const p = G.plants.find((x) => x.id === plantId);
  if (!p) return { ok: false, why: '発電所がない' };
  if (!PLANTS[p.type]?.ac) return { ok: false, why: '直流の発電所には送り出し電圧の設定がない' };
  if (isInv(p.type)) return { ok: false, why: `${p.type === 'bess' ? '蓄電池' : '太陽光・風力'}は送り出し電圧を決めない（力率 1 で送る）` };
  const hit = GEN_VSETS.find((v) => Math.abs(v - Number(vSet)) < 1e-6);
  if (hit == null) return { ok: false, why: '送り出し電圧の値を選ぶ' };
  p.vSet = hit;
  return { ok: true, plant: p, vSet: hit };
}
export function setPlantCondMode(G, lc, plantId, on) {
  if (!G?.acRules) return { ok: false, why: 'この系統では使えない' };
  const p = G.plants.find((x) => x.id === plantId);
  if (!p) return { ok: false, why: '発電所がない' };
  if (!isHydroType(p.type)) return { ok: false, why: '調相運転は水力・揚水の発電所だけ使える' };
  if (on) {
    if (eraStatus(G, 3, 0, lc) !== 'ok') return { ok: false, why: '水力の調相運転は大正から' };
    const gc = gateCheck(lc, ['var'], false);
    if (gc) return gc;
  }
  p.condMode = !!on;
  return { ok: true, plant: p, condMode: p.condMode };
}
export function setPlantNoStop(G, lc, plantId, on) {
  if (!G?.acRules) return { ok: false, why: 'この系統では使えない' };
  const p = G.plants.find((x) => x.id === plantId);
  if (!p) return { ok: false, why: '発電所がない' };
  if (!PLANTS[p.type]?.ac) return { ok: false, why: '直流の発電所にはこの設定がない' };
  p.noStop = !!on;
  return { ok: true, plant: p, noStop: p.noStop };
}
// 2つの地点が、同じ種類の網ですでにつながっているか。戻り値：false（つながっていない）／'pair'（同じ2地点に交流の線がある）／
// 'loop'（11 kV 以上の線だけでつながっている＝輪にできる。1.37.0）／true（つながっている。直流 200 V・3.3 kV は枝のまま）
// 1.13.0 分割地点（FC・両サイクル）は側ごとの節点（50 側と 60 側は別節点）で考える
function connected(G, a, b, dc, { sideA = null, sideB = null, hv = false } = {}) {
  if (!dc && G.lines.some((l) => !LINES[l.kind].dc && ((l.a === a && l.b === b) || (l.a === b && l.b === a)))) return 'pair';
  const reach = (edges, from, to) => {
    const adj = new Map();
    for (const [x, y] of edges) {
      (adj.get(x) || adj.set(x, []).get(x)).push(y);
      (adj.get(y) || adj.set(y, []).get(y)).push(x);
    }
    const seen = new Set([from]);
    const stack = [from];
    while (stack.length) for (const m of adj.get(stack.pop()) || []) if (!seen.has(m)) seen.add(m), stack.push(m);
    return seen.has(to);
  };
  if (dc) return reach(G.lines.filter((l) => LINES[l.kind].dc).map((l) => [l.a, l.b]), a, b);
  const va = isSplitSite(G, a) ? (sideA ? `${a}@${sideA}` : null) : a;
  const vb = isSplitSite(G, b) ? (sideB ? `${b}@${sideB}` : null) : b;
  if (!va || !vb) return false;
  const ac = G.lines.filter((l) => !LINES[l.kind].dc);
  const ends = (l) => [lineVEnd(G, l, 'a'), lineVEnd(G, l, 'b')];
  if (!reach(ac.map(ends), va, vb)) return false;
  // 1.37.0 11 kV 以上の線は、11 kV 以上の線だけでつながっているときに輪にできる（3.3 kV の配電線をはさむ輪はできない）
  if (hv && reach(ac.filter((l) => LINES[l.kind].hv).map(ends), va, vb)) return 'loop';
  return true;
}
export const LOOP_NOTE = 'この線で輪ができる（電気は線のリアクタンスの比で分かれて流れる）';
export function quoteLine(G, lc, { a, b, kind, route = 'direct', opts = {}, run275 = false, sideA = null, sideB = null, wire = null, ug = null }) {
  const K = LINES[kind];
  if (!K || a === b) return { ok: false, why: '2つの地点を選ぶ' };
  const as275 = kind === 'ac500' && !!run275;
  const st = eraStatus(G, K.era, K.level, lc);
  if (st === 'no') return { ok: false, why: 'まだ先の時代の設備' };
  if (K.dc && !(nodeOf(G, a).town && nodeOf(G, b).town)) return { ok: false, why: '直流の配電線は、町と町の間だけ' };
  for (const id of [a, b]) if (!nodeOpen(G, id)) return { ok: false, why: closedWhy(G, nodeOf(G, id)), closed: true };
  let strait = null;
  if (nodeOf(G, a).island && nodeOf(G, a).island !== nodeOf(G, b).island) {
    strait = straitCheck(G, lc, a, b, K);
    if (!strait.ok) return strait;
  }
  // 1.13.0 分割地点（FC・両サイクル）：相手の網の周波数で接続側を自動決定（未確定の網なら null → 詳細で選ぶ）
  let sA = null, sB = null;
  if (!K.dc) {
    const spA = isSplitSite(G, a), spB = isSplitSite(G, b);
    if (spA) sA = sideA === 50 || sideA === 60 ? sideA : !spB ? netHz(G, b) : null;
    if (spB) sB = sideB === 50 || sideB === 60 ? sideB : !spA ? netHz(G, a) : null;
  }
  // 1.8.0：周波数の違う網どうしでも見積もりは ok。警告（hzDiff）を付ける
  let hzw = null;
  if (!K.dc) {
    const ha = isSplitSite(G, a) ? (sA ? netHz(G, a, sA) : null) : netHz(G, a);
    const hb = isSplitSite(G, b) ? (sB ? netHz(G, b, sB) : null) : netHz(G, b);
    if (ha && hb && ha !== hb) hzw = { hzDiff: true, warn: `${HZ_WARN}。${nodeOf(G, a).name}は ${ha} Hz、${nodeOf(G, b).name}は ${hb} Hz`, hzPair: [ha, hb] };
  }
  const gc = gateCheck(lc, K.gates, !!K.masteredGate);
  if (gc) return gc;
  const proto = st === 'proto';
  const tc = techCheck(G, lc, { line: kind }, proto);
  if (tc) return tc;
  for (const o of Object.keys(opts)) {
    if (!opts[o]) continue;
    if (LINE_OPTS[o].cableOnly && !(strait?.cableKm > 0) && !(o === 'reactor' && ug)) return { ok: false, why: `${LINE_OPTS[o].name}は海底ケーブルのある交流の線だけ` };
    if (LINE_OPTS[o].minKv && (K.dc || (as275 ? 275 : K.kv) < LINE_OPTS[o].minKv)) return { ok: false, why: `${LINE_OPTS[o].name}は ${LINE_OPTS[o].minKv} kV 以上の交流の線だけ` };
    const og = gateCheck(lc, LINE_OPTS[o].gates, !!LINE_OPTS[o].masteredGate);
    if (og) return og;
    const no = optBlocked(G, lc, o);
    if (no) return no;
  }
  const w1 = wire && wire !== 'cu' ? wire : null; // 1.60.0 電線の種類
  if (w1) {
    const kvW = as275 ? 275 : K.kv;
    if (K.dc || kvW < WIRE_KV || strait?.cableKm > 0 || !wireList(kvW).includes(w1)) return { ok: false, why: `この線では、その電線は選べない（${WIRE_KV} kV 以上の架空の線だけ）` };
    const wo = wireOpen(G, lc, w1);
    if (!wo.ok) return wo;
  }
  const bp = as275 ? 'line275' : K.blueprint;
  if (bp && !lc.blueprint[bp]) return { ok: false, why: `設計図「${BLUEPRINTS[bp].name}」がない（試験レベルに正解するか、関係する外部試験で3割以上）`, blueprint: bp };
  const link = connected(G, a, b, !!K.dc, { sideA: sA, sideB: sB, hv: !!K.hv });
  const LINKED = 'この2地点は、すでに線でつながっている（回線を増やすなら、今ある線を増設する）';
  if (link === 'loop') {
    const lg = gateCheck(lc, ['loop'], false);
    if (lg) return { ...lg, why: `${LINKED}。輪にするには「${GATE_NAMES.loop}」の単元で 1 問正解`, loopGate: true };
  } else if (link === true) {
    return { ok: false, why: K.hv ? 'この2地点は、3.3 kV の配電線をはさんでつながっている（3.3 kV の配電線をはさむ輪はできない。配電は枝のまま）' : LINKED };
  } else if (link) return { ok: false, why: LINKED };
  const r = routeInfo(G, a, b, route);
  if (strait && !r.hazards.includes('coast')) r.hazards = [...r.hazards, 'coast']; // 1.10.0 海峡を渡る線は、回り道でも海沿いの危険（塩害）が付く
  if (strait?.cableKm > 0 && !r.hazards.includes('anchor')) r.hazards = [...r.hazards, 'anchor']; // 1.14.1 海底ケーブルには錨・漁具の危険が付く
  let ugKm = 0; // 1.61.0 陸の地中ケーブル
  if (ug) {
    if (w1) return { ok: false, why: '電線の種類と地中は、いっしょに選べない' };
    const uc = ugCheck(G, lc, { a, b, kind, run275: as275, km: r.km, mode: ug, sea: !!strait });
    if (!uc.ok) return uc;
    ugKm = uc.ugKm;
    if (ugKm >= r.km) r.hazards = [];
  }
  let cost = lineUnitRaw(K, r.km, opts, { seaKm: strait?.seaKm, cableKm: strait?.cableKm, ugKm, proto });
  if (K.dc && G.buffs.dcDiscount) cost *= 0.8;
  if (w1) cost *= wireCost(w1);
  const needSub = K.hv ? [a, b].filter((id) => nodeOf(G, id).town && !G.subs.some((s) => s.town === id)) : [];
  const lineBase = Math.max(50, Math.round(cost));
  const busBase = K.dc ? 0 : busLineBase(G, lc, { a, b, kind, ...(as275 ? { runKv: 275 } : {}) }); // 1.77.0 両端の母線につなぐ分
  const base = lineBase + busBase;
  let cableInfo = {};
  if (strait?.cableKm > 0 || ugKm > 0) {
    const cKm = strait?.cableKm || ugKm;
    const hz1 = (isSplitSite(G, a) ? (sA ? netHz(G, a, sA) : null) : netHz(G, a)) || (isSplitSite(G, b) ? (sB ? netHz(G, b, sB) : null) : netHz(G, b)) || G.hz || 50;
    const kv1 = as275 ? 275 : K.kv;
    const cap1 = as275 ? LINES.ac275.cap : K.cap;
    const lcKm = cableLc(kv1, cap1, hz1);
    const fNoRe = cableCapFactor(kv1, cap1, cKm, hz1, false);
    const fWithRe = cableCapFactor(kv1, cap1, cKm, hz1, true);
    const fCur = opts.reactor ? fWithRe : fNoRe;
    cableInfo = { ...(ugKm > 0 ? { ugKm, ug } : { cableKm: strait.cableKm }), cableHz: hz1, cableLc: lcKm, cableCap: Math.round(cap1 * fCur), cableCapNoRe: Math.round(cap1 * fNoRe), cableCapWithRe: Math.round(cap1 * fWithRe), cablePct: Math.round(fCur * 100) };
  }
  const perfK = strait?.cableKm > 0 ? 'cable' : K.perf;
  const pr = buildPrice(base, K.era, lc, perfK);
  return { ok: true, ...pr, base, ...(busBase ? { busBase } : {}), km: r.km, hazards: r.hazards, hours: buildHours(12 + Math.min(228, r.km), lc, perfK, G), proto, needSub, ...(sA ? { sideA: sA } : {}), ...(sB ? { sideB: sB } : {}), ...(as275 ? { runKv: 275 } : {}), ...(w1 ? { wire: w1 } : {}), ...(strait?.seaKm != null ? { seaKm: strait.seaKm } : {}), ...(strait?.hop ? { hop: strait.hop } : {}), ...cableInfo, ...(hzw || {}), ...(link === 'loop' ? { loop: true } : {}) };
}
export function buildLine(G, lc, spec) {
  const q = quoteLine(G, lc, spec);
  if (!q.ok) return q;
  if (LINES[spec.kind].dc) G.buffs.dcDiscount = false;
  const l = { id: `W${G.nextId++}`, a: spec.a, b: spec.b, kind: spec.kind, route: spec.route || 'direct', km: q.km, hazards: q.hazards, opts: { ...(spec.opts || {}) }, n: 1, cost: q.base, unit: q.base - (q.busBase || 0), proto: q.proto, builtAt: G.t, readyAt: G.t + q.hours, downUntil: 0, c1Until: 0, cDown: [], graceUntil: 0, overH: 0, saltUntil: 0, done: false };
  if (q.sideA) l.sideA = q.sideA;
  if (q.sideB) l.sideB = q.sideB;
  if (q.runKv) (l.runKv = q.runKv), (l.builtAs275 = true); // 1.11.0 500 kV 設計・275 kV で使う
  if (q.wire) l.wire = q.wire; // 1.60.0
  if (q.ugKm > 0) (l.ug = q.ug), (l.ugKm = q.ugKm); // 1.61.0
  if (cbLine(l)) l.cb = cbDefault(G, lc); // 1.63.0 遮断器
  clrSync(l, G.t);
  if (q.seaKm != null) l.seaKm = Math.round(q.seaKm * 100) / 100; // 1.10.0 海峡を渡る線（海の上の長さ）
  if (q.hop) l.hop = true; // 1.14.0 島づたいの交流の線
  if (q.cableKm != null) l.cableKm = Math.round(q.cableKm * 10) / 10; // 1.14.0 海底ケーブルの長さ
  G.lines.push(l);
  G.yr.built = (G.yr.built || 0) + 1;
  return { ...q, line: l };
}

// ---- 1.13.0 両サイクル発電所（追加工事 dualHz：50 Hz 側と 60 Hz 側を手動で切り替え。切り替えの1時間は出力 0） ----
export const DUAL_HZ = { era: 3, costK: 0.15, buildK: 0.25, sites: ['momoyama', 'sakuma'], types: ['ror', 'pond', 'dam'], gates: ['dualHz'] };
export const DUAL_HZ_NOTE = '同じ発電機で 50 Hz と 60 Hz を出すには回転数を変える（N = 120f/p）';
export function dualHzAllowed(G, p) {
  if (!p || !DUAL_HZ.types.includes(p.type)) return false;
  if (modeOf(G) === 'history' && isJapan(G)) return DUAL_HZ.sites.includes(p.site);
  return true;
}
export function quoteDualHz(G, lc, plantId) {
  const p = G.plants.find((x) => x.id === plantId);
  if (!p) return { ok: false, why: '発電所がない' };
  if (!DUAL_HZ.types.includes(p.type)) return { ok: false, why: '両サイクルにできるのは水力発電所（流れ込み・調整池・貯水池）だけ' };
  if (p.readyAt > G.t) return { ok: false, why: '発電所の建設が終わってから' };
  if (p.dualHz) return { ok: false, why: 'すでに両サイクル発電所になっている' };
  if (p.dualHzAt > G.t) return { ok: false, why: '両サイクルの追加工事の最中' };
  if (!dualHzAllowed(G, p)) return { ok: false, why: '史実モードで両サイクルにできるのは桃山と佐久間の水力だけ' };
  const st = eraStatus(G, DUAL_HZ.era, 0, lc);
  if (st === 'no') return { ok: false, why: 'まだ先の時代の工事（大正から）', era: true };
  const gc = gateCheck(lc, DUAL_HZ.gates, false);
  if (gc) return gc;
  const proto = st === 'proto';
  const base = Math.max(50, Math.round(p.cost * DUAL_HZ.costK * (proto ? 3 : 1)));
  const hours = Math.max(1, Math.round(buildHours(P(p).build, lc, P(p).perf, G) * DUAL_HZ.buildK));
  const pr = buildPrice(base, plantEra(p.type, p.kw), lc, P(p).perf);
  return { ok: true, ...pr, base, hours, proto, plant: p };
}
export function startDualHz(G, lc, plantId) {
  const q = quoteDualHz(G, lc, plantId);
  if (!q.ok) return q;
  const p = q.plant;
  p.dualHzAt = G.t + q.hours;
  p.cost += q.base;
  assignSplitSides(G, p.site);
  note(G, `${nodeOf(G, p.site).name}の${P(p).short}で両サイクルの追加工事を始めた`);
  return { ...q, readyAt: p.dualHzAt };
}
export function finishDualHz(G, t) {
  for (const p of G.plants) {
    if (!p.dualHzAt || p.dualHzAt > t) continue;
    p.dualHz = true;
    p.dualSide = p.hz || 50;
    delete p.dualHzAt;
    assignSplitSides(G, p.site);
    note(G, `${nodeOf(G, p.site).name}の${P(p).short}が両サイクル発電所になった（50/60 Hz 切替可）`);
  }
}
export function switchDualHz(G, plantId, side) {
  const p = G.plants.find((x) => x.id === plantId);
  if (!p || !p.dualHz) return { ok: false, why: '両サイクル発電所ではない' };
  if (side !== 50 && side !== 60) return { ok: false, why: '50 Hz か 60 Hz を選ぶ' };
  const cur = p.dualSide || p.hz;
  if (cur === side) return { ok: false, why: `すでに ${side} Hz 側に出している` };
  p.dualSide = side;
  p.hz = side;
  p.switchUntil = G.t + 1; // 切り替えた1時間は出力 0（史実の数分〜15分を1時間きざみで表す）
  p.on = false;
  p.onAt = null;
  note(G, `${nodeOf(G, p.site).name}の両サイクル発電所を ${side} Hz 側に切り替えた（1時間停止）`);
  return { ok: true, plant: p, side, switchUntil: p.switchUntil };
}
// 1.15.0 対策の費用（optCostK）と 1.10.0 海峡・1.14.0 海底ケーブルの倍率をまとめた 1 回線あたりの建設費（quoteLine・quoteUpLine で共用）
function lineUnitRaw(K, km, opts, { seaKm = null, cableKm = null, ugKm = 0, proto = false } = {}) {
  const optK = Object.keys(opts || {}).filter((o) => opts[o]).reduce((a, o) => a + optCostK(o), 0);
  const seaMul = cableKm != null ? (CABLE_K - 1) * cableKm : seaKm != null ? (STRAIT_K - 1) * seaKm : 0;
  return K.cost * (km * (1 + optK) + seaMul + (UG_K - 1) * ugKm) * (proto ? 3 : 1);
}
// 1.11.0 500 kV 設計（275 kV で使用中）の線を 500 kV に上げる工事：設計図 line500 が要る。費用は線の費用の 20%、工期は新設の 4 分の 1。工事の間は 275 kV のまま動く
// 1.61.0 ケーブルに合う対策か：分路リアクトルは地中にも。ぜんぶ地中の線には、架空の線の対策（架空地線・がいし・スペーサ・消弧リアクトル）は出さない
export const optFitsCable = (l, o) => (LINE_OPTS[o].cableOnly ? l.cableKm > 0 || (o === 'reactor' && l.ugKm > 0) : !(ugAll(l) && (LINE_OPTS[o].hazard || o === 'petersen')));
export const UP500_COST_K = 0.2;
export const UP500_HOURS_DIV = 4;
export function quoteUpgradeLine(G, lc, id) {
  const l = G.lines.find((x) => x.id === id);
  if (!l || l.kind !== 'ac500' || l.runKv !== 275) return { ok: false, why: '500 kV に上げられる線ではない' };
  if (l.upAt > G.t) return { ok: false, why: upBusyWhy(l) };
  if (l.up500At > G.t) return { ok: false, why: '500 kV に上げる工事の最中' };
  const tc = techCheck(G, lc, { line: 'ac500' }, false);
  if (tc) return tc;
  if (!lc.blueprint?.line500) return { ok: false, why: `設計図「${BLUEPRINTS.line500.name}」がない（試験レベルに正解するか、関係する外部試験で3割以上）`, blueprint: 'line500' };
  const base = Math.max(50, Math.round(l.cost * UP500_COST_K));
  const K = LINES.ac500;
  const discKey = l.cableKm > 0 ? 'cable' : K.perf;
  const hours = Math.max(1, Math.round(buildHours(12 + Math.min(228, l.km), lc, discKey, G) / UP500_HOURS_DIV));
  const pr = buildPrice(base, K.era, lc, discKey);
  return { ok: true, ...pr, base, hours, line: l };
}
export function startUpgradeLine(G, lc, id) {
  const q = quoteUpgradeLine(G, lc, id);
  if (!q.ok) return q;
  const readyAt = Math.max(G.t, q.line.readyAt) + q.hours;
  q.line.up500At = readyAt;
  q.line.cost += q.base;
  note(G, `${lineName(G, q.line)}を 500 kV に上げる工事を始めた`);
  return { ...q, readyAt };
}
// 1.46.0 送電線の昇圧工事（11 kV 以上の交流の送電線を、撤去せずに 1 段上の電圧へ上げる。費用は新設の 60%、工期は半分。工事中は回線が 1 つ減る）
export const UP_NEXT = { ac11: 'ac22', ac22: 'ac66', ac66: 'ac110', ac110: 'ac154', ac154: 'ac275', ac275: 'ac500' };
export const UP_COST_K = 0.6;
export const UP_HOURS_DIV = 2;
export function quoteUpLine(G, lc, id) {
  const l = G.lines.find((x) => x.id === id);
  if (!l) return { ok: false, why: '線がない' };
  if (l.kind === 'dc200') return { ok: false, why: '直流の配電線は電圧を上げられない' };
  if (l.kind === 'ac3') return { ok: false, why: '配電線は電圧を上げられない（3.3 kV の配電は今のまま）' };
  if (l.kind === 'ac500' && l.runKv === 275) return { ok: false, why: '500 kV 設計の線は 500 kV 昇圧工事から上げる' };
  const nextKind = UP_NEXT[l.kind];
  if (!nextKind) return { ok: false, why: 'これより上の電圧の線はない' };
  if (l.ugKm > 0) return { ok: false, why: '地中ケーブルの部分がある線は上げられない（ケーブルは電圧ごとに作り替えになる）' };
  if (l.cableKm > 0) return { ok: false, why: '海底ケーブルの部分がある線は上げられない（ケーブルは電圧ごとに作り替えになる）' };
  if (l.readyAt > G.t) return { ok: false, why: '線の建設が終わってから' };
  if (l.cAdd?.length) return { ok: false, why: '回線の増設が終わってから' };
  if (Object.entries(l.optAt || {}).some(([o, at]) => l.opts?.[o] && at > G.t)) return { ok: false, why: '対策の工事が終わってから' };
  if (l.upAt > G.t) return { ok: false, why: l.upWire ? upBusyWhy(l) : '昇圧工事の最中' };
  const K = LINES[nextKind];
  const st = eraStatus(G, K.era, K.level, lc);
  if (st === 'no') return { ok: false, why: 'まだ先の時代の設備' };
  const gc = gateCheck(lc, K.gates, !!K.masteredGate);
  if (gc) return gc;
  const proto = st === 'proto';
  const tc = techCheck(G, lc, { line: nextKind }, proto);
  if (tc) return tc;
  if (K.blueprint && !lc.blueprint[K.blueprint]) {
    return { ok: false, why: `設計図「${BLUEPRINTS[K.blueprint].name}」がない（試験レベルに正解するか、関係する外部試験で3割以上）`, blueprint: K.blueprint };
  }
  const rawUnit = lineUnitRaw(K, l.km, l.opts, { seaKm: l.seaKm ?? null, proto }) * (l.wire ? wireCost(wireAt(l.wire, K.kv)) : 1);
  const base = Math.max(50, Math.round(rawUnit * l.n * UP_COST_K));
  const upUnit = Math.max(50, Math.round(rawUnit));
  const pr = buildPrice(base, K.era, lc, K.perf);
  const hours = Math.max(1, Math.round(buildHours(12 + Math.min(228, l.km), lc, K.perf, G) / UP_HOURS_DIV));
  return { ok: true, ...pr, base, hours, proto, line: l, nextKind, nextKv: K.kv, upUnit };
}
export function startUpLine(G, lc, id) {
  const q = quoteUpLine(G, lc, id);
  if (!q.ok) return q;
  const l = q.line;
  const readyAt = G.t + q.hours;
  l.upKind = q.nextKind;
  l.upAt = readyAt;
  l.upUnit = q.upUnit;
  l.upProto = q.proto;
  l.cost += q.base;
  note(G, `${lineName(G, l)}を ${q.nextKv} kV に上げる工事を始めた`);
  return { ...q, readyAt };
}
export const lineUnitKm = (l) => LINES[l.kind].cost * (l.proto ? 3 : 1); // 1 km・1 回線
export function finishUpgradeLines(G, t, lc = null) {
  cbTick(G, t, lc);
  stabTick(G, t);
  busTick(G, t); // 1.77.0
  for (const l of G.lines) {
    if (l.up500At && l.up500At <= t) {
      delete l.up500At;
      delete l.runKv;
      l.upgraded500 = true;
      cbAfterUp(G, lc, l);
      note(G, `${lineName(G, l)}を 500 kV に上げた`);
    }
    if (l.upAt && l.upAt <= t) {
      if (l.upWire) { // 1.60.0 電線の張り替え
        const old = wireName(l.wire, lineKv(l));
        if (l.upWire === 'cu') delete l.wire;
        else l.wire = l.upWire;
        l.unit = l.upUnit;
        for (const k of ['upKind', 'upAt', 'upUnit', 'upProto', 'upWire']) delete l[k];
        note(G, `${lineName(G, l)}の電線を、${old}から${wireName(l.wire, lineKv(l))}に張り替えた`);
        continue;
      }
      const oldShort = LINES[l.kind].short;
      l.kind = l.upKind;
      l.unit = l.upUnit;
      l.proto = !!l.upProto;
      if (l.wire && wireAt(l.wire, LINES[l.kind].kv) === 'cu') delete l.wire; // 1.60.0 275 kV からは多導体の標準の電線になる
      delete l.upKind;
      delete l.upAt;
      delete l.upUnit;
      delete l.upProto;
      cbAfterUp(G, lc, l);
      note(G, `${nodeOf(G, l.a).name}〜${nodeOf(G, l.b).name}の${oldShort}を ${LINES[l.kind].kv} kV に上げた`);
      if (lc) kvMixCheck(G, lc, l, t);
    }
  }
}
// 1.60.0 電線の種類：時代と研究で開く。張り替え（鉄塔はそのまま。新設の 40%・工期は昇圧と同じ・工事中は回線が 1 つ減る。状態は昇圧と同じ upAt に upWire を付ける）
const upBusyWhy = (l) => (l.upWire ? '電線の張り替えが終わってから' : '昇圧工事が終わってから');
export function wireOpen(G, lc, w) {
  const W = WIRES[w];
  if (!W) return { ok: false, why: '電線を選ぶ' };
  if (w === 'cu') return { ok: true };
  if (eraStatus(G, W.era, 0, lc) !== 'ok') return { ok: false, why: 'まだ先の時代の電線' };
  return techCheck(G, lc, { wire: w }, false) || { ok: true };
}
export function quoteRewire(G, lc, id, w) {
  const l = G.lines.find((x) => x.id === id);
  if (!l) return { ok: false, why: '線がない' };
  if (!wireLineOk(l)) return { ok: false, why: `電線を張り替えられるのは ${WIRE_KV} kV 以上の架空の線だけ` };
  if (!wireList(lineKv(l)).includes(w)) return { ok: false, why: 'この電圧では選べない電線' };
  if ((l.wire || 'cu') === w) return { ok: false, why: 'いまと同じ電線' };
  if (l.readyAt > G.t) return { ok: false, why: '線の建設が終わってから' };
  if (l.cAdd?.length) return { ok: false, why: '回線の増設が終わってから' };
  if (Object.entries(l.optAt || {}).some(([o, at]) => l.opts?.[o] && at > G.t)) return { ok: false, why: '対策の工事が終わってから' };
  if (l.upAt > G.t) return { ok: false, why: upBusyWhy(l) };
  if (l.up500At > G.t) return { ok: false, why: '500 kV に上げる工事の最中' };
  const K = LINES[l.kind];
  const gc = gateCheck(lc, K.gates, !!K.masteredGate);
  if (gc) return gc;
  const wo = wireOpen(G, lc, w);
  if (!wo.ok) return wo;
  const base = Math.max(50, Math.round(lineUnitRaw(K, l.km, {}, { seaKm: l.seaKm ?? null }) * wireCost(w) * l.n * REWIRE_K));
  const pr = buildPrice(base, K.era, lc, K.perf);
  const hours = Math.max(1, Math.round(buildHours(12 + Math.min(228, l.km), lc, K.perf, G) / UP_HOURS_DIV));
  return { ok: true, ...pr, base, hours, line: l, wire: w, upUnit: Math.max(50, Math.round((l.unit * wireCost(w)) / wireCost(l.wire))) };
}
export function startRewire(G, lc, id, w) {
  const q = quoteRewire(G, lc, id, w);
  if (!q.ok) return q;
  const l = q.line, readyAt = G.t + q.hours;
  Object.assign(l, { upKind: l.kind, upAt: readyAt, upUnit: q.upUnit, upProto: !!l.proto, upWire: w });
  l.cost += q.base;
  note(G, `${lineName(G, l)}の電線を${wireName(w, lineKv(l))}に張り替える工事を始めた`);
  return { ...q, readyAt };
}
// 回線を増やす（同じルートにもう1回線）。1.10.2：工期（新しく引くときの半分）を追加。工事中は回線の数に数えず、終わってから効く
export function quoteCircuit(G, lc, id) {
  const l = G.lines.find((x) => x.id === id);
  if (!l) return { ok: false, why: '線がない' };
  if (l.upAt > G.t) return { ok: false, why: upBusyWhy(l) };
  const pending = l.cAdd?.length || 0;
  if (l.n + pending >= MAX_CIRCUITS) return { ok: false, why: `回線は ${MAX_CIRCUITS} つまで` };
  // 1.10.1：すでに建てた線はそのまま、回線の追加から開放条件が効く
  const K = LINES[l.kind];
  const gc = gateCheck(lc, K.gates, !!K.masteredGate);
  if (gc) return gc;
  const discKey = l.cableKm > 0 ? 'cable' : K.perf;
  const hours = Math.max(1, Math.round(buildHours(12 + Math.min(228, l.km), lc, discKey, G) / 2));
  const busBase = busLineBase(G, lc, l, lineUnitKm(l)), base = l.unit + busBase; // 1.77.0
  const pr = buildPrice(base, K.era, lc, discKey);
  return { ok: true, ...pr, base, ...(busBase ? { busBase } : {}), hours, line: l, nextN: l.n + pending + 1 };
}
export function addCircuit(G, lc, id) {
  const q = quoteCircuit(G, lc, id);
  if (!q.ok) return q;
  const readyAt = Math.max(G.t, q.line.readyAt) + q.hours;
  const item = { id: `C${G.nextId++}`, readyAt };
  q.line.cAdd = [...(q.line.cAdd || []), item];
  q.line.cost += q.base;
  return { ...q, readyAt, work: item };
}
// 対策の時代・設計図・技術（学習の単元は gates で見る）
function optBlocked(G, lc, o) {
  const O = LINE_OPTS[o];
  if (O.era && eraStatus(G, O.era, 0, lc) !== 'ok') return { ok: false, why: `${O.name}はまだ先の時代の設備` };
  const tc = techCheck(G, lc, { lineOpt: o }, false);
  if (tc) return tc;
  if (O.blueprint && !lc.blueprint[O.blueprint]) return { ok: false, why: `設計図「${BLUEPRINTS[O.blueprint].name}」がない`, blueprint: O.blueprint };
  return null;
}
// 1.6.1 既設の線に、後から対策を足す（費用は建設のときに足す場合の RETRO_K 倍。事故の対処の問題で付く効果 l.fix とは別に重なる）
export function optChoices(G, lc, id) {
  const l = G.lines.find((x) => x.id === id);
  if (!l || LINES[l.kind].dc) return [];
  return Object.entries(LINE_OPTS)
    .filter(([o, O]) => !l.opts[o] && (!O.era || eraStatus(G, O.era, 0, lc) === 'ok') && optFitsCable(l, o) && (!O.minKv || lineKv(l) >= O.minKv))
    .map(([o, O]) => ({ key: o, name: O.name, q: quoteLineOpt(G, lc, id, o) }));
}
export function quoteLineOpt(G, lc, id, o) {
  const l = G.lines.find((x) => x.id === id);
  const O = LINE_OPTS[o];
  if (!l || !O) return { ok: false, why: '線と対策を選ぶ' };
  if (l.upAt > G.t) return { ok: false, why: upBusyWhy(l) };
  const K = LINES[l.kind];
  if (K.dc) return { ok: false, why: '直流の配電線には付けられない' };
  if (!optFitsCable(l, o)) return { ok: false, why: O.cableOnly ? `${O.name}は${o === 'reactor' ? 'ケーブル' : '海底ケーブル'}のある交流の線だけ` : 'ぜんぶ地中の線には要らない対策' };
  if (O.minKv && lineKv(l) < O.minKv) return { ok: false, why: `${O.name}は ${O.minKv} kV 以上の交流の線だけ` };
  if (l.opts[o]) return { ok: false, why: l.optAt?.[o] > G.t ? `${O.name}は工事中` : `${O.name}はもう付いている` };
  const gc = gateCheck(lc, O.gates, !!O.masteredGate);
  if (gc) return gc;
  const no = optBlocked(G, lc, o);
  if (no) return no;
  const proto = eraStatus(G, K.era, K.level, lc) === 'proto';
  const ok = optCostK(o);
  const one = K.cost * l.km * ok * (proto ? 3 : 1); // 建設のときに足す場合の費用（1回線あたり）
  const base = Math.max(50, Math.round(one * l.n * RETRO_K));
  const discKey = l.cableKm > 0 ? 'cable' : K.perf;
  const hours = buildHours(12 + Math.min(228, l.km), lc, discKey, G);
  const pr = buildPrice(base, K.era, lc, discKey);
  return { ok: true, ...pr, base, hours, line: l, opt: o, readyAt: Math.max(l.readyAt, G.t + hours), unit: Math.round(K.cost * l.km * ok * (l.proto ? 3 : 1)) };
}
export function addLineOpt(G, lc, id, o) {
  const q = quoteLineOpt(G, lc, id, o);
  if (!q.ok) return q;
  const l = q.line;
  l.opts[o] = true;
  l.optAt = { ...(l.optAt || {}), [o]: q.readyAt };
  l.cost += q.base;
  l.unit += q.unit; // これから増やす回線にも、この対策が付く
  return q;
}
export function quoteSub(G, lc, { town, mva, opts = {} }) {
  if (!nodeOf(G, town)?.town || !SUB_SIZES.includes(mva)) return { ok: false, why: '町と容量を選ぶ' };
  if (!nodeOpen(G, town)) return { ok: false, why: closedWhy(G, nodeOf(G, town)), closed: true };
  const st = eraStatus(G, subSizeEra(mva), 0, lc);
  if (st === 'no') return { ok: false, why: 'まだ先の時代の設備' };
  const gc = gateCheck(lc, TR.gates, !!TR.masteredGate);
  if (gc) return gc;
  const proto = st === 'proto';
  const tc = techCheck(G, lc, { subSize: mva }, proto);
  if (tc) return tc;
  if (G.subs.filter((s) => s.town === town).length >= 2) return { ok: false, why: '変圧器は1つの変電所に2台まで' };
  let optK = 0;
  for (const [o, on] of Object.entries(opts || {})) {
    if (!on) continue;
    const O = SUB_OPTS[o];
    if (!O) return { ok: false, why: '保護リレーの種類が選べない' };
    if (eraStatus(G, O.era, 0, lc) !== 'ok') return { ok: false, why: `${O.name}はまだ先の時代の設備` };
    const og = gateCheck(lc, O.gates, !!O.masteredGate);
    if (og) return og;
    const otc = techCheck(G, lc, { subOpt: o }, false);
    if (otc) return otc;
    optK += O.costK;
  }
  const base = Math.round(subCost(mva) * (1 + optK) * (proto ? 3 : 1));
  const pr = buildPrice(base, subSizeEra(mva), lc, TR.perf);
  return { ok: true, ...pr, base, hours: buildHours(TR.build, lc, TR.perf, G), proto };
}
export function buildSub(G, lc, spec) {
  const q = quoteSub(G, lc, spec);
  if (!q.ok) return q;
  const opts = Object.fromEntries(Object.entries(spec.opts || {}).filter(([k, v]) => v && SUB_OPTS[k]));
  const s = { id: `S${G.nextId++}`, town: spec.town, mva: spec.mva, cost: q.base, proto: q.proto, builtAt: G.t, readyAt: G.t + q.hours, downUntil: 0, lossK: 1, failK: 1, failUntil: 0, opts, optAt: {}, done: false };
  G.subs.push(s);
  G.yr.built = (G.yr.built || 0) + 1;
  return { ...q, sub: s };
}
// 1.23.0 既設の変電所（変圧器）に後から保護リレーを足す（費用は建設のときより RETRO_K 倍・工期は変圧器と同じ・工事中も変圧器は止めない）
export function subOptChoices(G, lc, id) {
  const s = G.subs.find((x) => x.id === id);
  if (!s) return [];
  return Object.entries(SUB_OPTS)
    .filter(([o, O]) => !s.opts?.[o] && eraStatus(G, O.era, 0, lc) === 'ok')
    .map(([o, O]) => ({ key: o, name: O.name, q: quoteSubOpt(G, lc, id, o) }));
}
export function quoteSubOpt(G, lc, id, o) {
  const s = G.subs.find((x) => x.id === id);
  const O = SUB_OPTS[o];
  if (!s || !O) return { ok: false, why: '変電所と保護リレーを選ぶ' };
  if (s.opts?.[o]) return { ok: false, why: s.optAt?.[o] > G.t ? `${O.name}は工事中` : `${O.name}はもう付いている` };
  if (eraStatus(G, O.era, 0, lc) !== 'ok') return { ok: false, why: `${O.name}はまだ先の時代の設備` };
  const gc = gateCheck(lc, O.gates, !!O.masteredGate);
  if (gc) return gc;
  const otc = techCheck(G, lc, { subOpt: o }, false);
  if (otc) return otc;
  const proto = eraStatus(G, subSizeEra(s.mva), 0, lc) === 'proto';
  const one = subCost(s.mva) * O.costK * (proto ? 3 : 1);
  const base = Math.max(50, Math.round(one * RETRO_K));
  const hours = buildHours(TR.build, lc, TR.perf, G);
  const pr = buildPrice(base, subSizeEra(s.mva), lc, TR.perf);
  return { ok: true, ...pr, base, hours, sub: s, opt: o, readyAt: Math.max(s.readyAt, G.t + hours) };
}
export function addSubOpt(G, lc, id, o) {
  const q = quoteSubOpt(G, lc, id, o);
  if (!q.ok) return q;
  const s = q.sub;
  s.opts = { ...(s.opts || {}), [o]: true };
  s.optAt = { ...(s.optAt || {}), [o]: q.readyAt };
  s.cost += q.base;
  return q;
}
// 1.43.0 負荷時タップ切換器（OLTC）：目標の電圧を選ぶ（停止しない・1時間ごとに 1 段ずつ自動で追う）
export function setSubTapTarget(G, lc, subId, target) {
  if (!G?.acRules) return { ok: false, why: 'この系統では使えない' };
  const s = G.subs.find((x) => x.id === subId);
  if (!s) return { ok: false, why: '変電所がない' };
  if (s.readyAt > G.t) return { ok: false, why: '工事中の変電所は変えられない' };
  if (!optOn(s, 'oltc', G.t)) return { ok: false, why: '負荷時タップ切換器が付いていない' };
  const gc = gateCheck(lc, ['tap'], false);
  if (gc) return gc;
  const v = SUB_TAPS.find((x) => Math.abs(x - Number(target)) < 1e-6);
  if (v == null) return { ok: false, why: '目標の電圧を選ぶ' };
  const cur = s.tapTargetUser != null ? s.tapTargetUser : (s.tapTarget ?? 1);
  if (Math.abs(cur - v) < 1e-6) return { ok: false, why: 'いまの目標と同じ' };
  if (s.tapTargetUser != null) s.tapTargetUser = v;
  else s.tapTarget = v;
  return { ok: true, sub: s, target: v, oltc: true };
}
// 1.41.0 変電所のタップ切換（無電圧タップ：3時間停止。1.43.0 負荷時タップ切換器が付いているときは目標を変えるだけ）・調相設備（同期調相機・電力用コンデンサ・分路リアクトル）
export function setSubTap(G, lc, subId, tap) {
  if (!G?.acRules) return { ok: false, why: 'この系統では使えない' };
  const s = G.subs.find((x) => x.id === subId);
  if (!s) return { ok: false, why: '変電所がない' };
  if (optOn(s, 'oltc', G.t)) return setSubTapTarget(G, lc, subId, tap);
  if (s.readyAt > G.t) return { ok: false, why: '工事中の変電所は変えられない' };
  if (s.downUntil > G.t) return { ok: false, why: '停止中の変電所は変えられない' };
  const gc = gateCheck(lc, ['tap'], false);
  if (gc) return gc;
  const v = SUB_TAPS.find((x) => Math.abs(x - Number(tap)) < 1e-6);
  if (v == null) return { ok: false, why: 'タップの値を選ぶ' };
  if (Math.abs((s.tap ?? 1) - v) < 1e-6) return { ok: false, why: 'いまの設定と同じ' };
  // タップは低い kV の線の端に掛かるので、前後の電圧はその先（低い kV の線でつながる町）のうち、いちばん低い町で見る
  const watch = tapWatchTown(G, s.town);
  const vBefore = G.acLast?.towns?.[watch]?.v ?? null;
  s.tap = v;
  s.downUntil = Math.max(s.downUntil || 0, G.t + SUB_TAP_DOWN_H);
  s.downWhy = 'タップ切換';
  const townName = nodeOf(G, s.town)?.name || s.town;
  (G.acPendingRep ||= []).push({
    town: watch,
    ...(watch !== s.town ? { vName: nodeOf(G, watch)?.name || watch } : {}),
    title: `${townName}変電所のタップ切換`,
    label: `${townName}変電所のタップを ${v.toFixed(3)} pu に変更`,
    vBefore,
    at: s.downUntil + 1,
    note: '変電所の送り出し電圧を変えた分',
    units: ['transmission-1-U07'],
  });
  return { ok: true, sub: s, tap: v, downUntil: s.downUntil };
}
// タップの効きを見る町：変電所の町から低い kV の線（その町のいちばん高い kV より低い線）でたどれる町のうち、いま電圧がいちばん低い町（値がなければいちばん遠い町）。なければ変電所の町
export function tapWatchTown(G, town) {
  const live = (l) => !LINES[l.kind].dc && !(l.readyAt > G.t);
  const at = (G.lines || []).filter((l) => live(l) && (l.a === town || l.b === town));
  const maxKv = Math.max(0, ...at.map((l) => lineKv(l)));
  const low = at.filter((l) => lineKv(l) < maxKv);
  if (!low.length) return town;
  const lowKv = Math.max(...low.map((l) => lineKv(l)));
  const seen = new Set([town]);
  const order = [];
  let q = low.map((l) => (l.a === town ? l.b : l.a));
  while (q.length) {
    const next = [];
    for (const n of q) {
      if (seen.has(n)) continue;
      seen.add(n);
      if (nodeOf(G, n)?.town) order.push(n);
      for (const l of G.lines) if (live(l) && lineKv(l) <= lowKv && (l.a === n || l.b === n)) next.push(l.a === n ? l.b : l.a);
    }
    q = next;
  }
  if (!order.length) return town;
  const vs = order.map((n) => G.acLast?.towns?.[n]?.v).filter((x) => x != null);
  if (vs.length) return order.reduce((b, n) => ((G.acLast?.towns?.[n]?.v ?? Infinity) < (G.acLast?.towns?.[b]?.v ?? Infinity) ? n : b));
  return order[order.length - 1];
}
export function quoteSubVar(G, lc, subId, kind, spec = {}) {
  if (!G?.acRules) return { ok: false, why: 'この系統では使えない' };
  const s = G.subs.find((x) => x.id === subId);
  const O = SUB_VAR_OPTS[kind];
  if (!s || !O) return { ok: false, why: '変電所と調相設備を選ぶ' };
  let proto = false;
  if (O.with275) {
    const o275 = line275Open(G, lc);
    if (!o275.ok) return o275;
    proto = o275.proto;
  } else {
    if (eraStatus(G, O.era, 0, lc) !== 'ok') return { ok: false, why: `${O.name}はまだ先の時代の設備` };
    const gc = gateCheck(lc, O.gates, false);
    if (gc) return gc;
  }
  if (!O.with275 && O.tech && !techDone(G, O.tech, lc)) {
    const tDef = techOf(O.tech);
    return { ok: false, tech: O.tech, techName: tDef?.name || O.tech, why: `「${tDef?.name || O.tech}」を経営のパネルで研究すると建てられる` };
  }
  const cur = s.varDev?.[kind];
  if (cur && cur.readyAt > G.t) return { ok: false, why: `${O.name}は工事中` };
  let mvar = 0, mode = null, base = 0;
  if (kind === 'sync') {
    // 1.41.2 大きさは 2・5・10・20・50 Mvar（変圧器容量まで）。1 Mvar あたり subCost(mva) ÷ mva × 2、大きくするときは差の分だけ
    mvar = Number(spec.mvar);
    if (!SYNC_COND_SIZES.includes(mvar)) return { ok: false, why: '同期調相機の容量を選ぶ' };
    if ((cur?.mvar || 0) >= mvar) return { ok: false, why: `同期調相機（${cur.mvar} Mvar）はもう付いている` };
    if (mvar > s.mva) return { ok: false, why: `変圧器（${s.mva} MVA）より大きい同期調相機は付けられない` };
    base = Math.max(50, Math.round((subCost(s.mva) / s.mva) * SYNC_COND_COST_K * (mvar - (cur?.mvar || 0))));
  } else {
    // 1.41.1 大きさは Mvar（5・10・20・50・100）。変圧器容量を超える大きさは選べない。1 Mvar あたり subCost(mva) ÷ mva、足すときは差の分だけ
    mvar = Number(spec.mvar);
    if (!SHUNT_SIZES.includes(mvar)) return { ok: false, why: '大きさ（Mvar）を選ぶ' };
    if (mvar > s.mva) return { ok: false, why: `変圧器（${s.mva} MVA）より大きい${O.name}は付けられない` };
    mode = spec.mode && spec.mode in SHUNT_MODES ? spec.mode : (cur?.mode || 'always');
    const curMvar = shuntMvar(s, cur);
    if (curMvar >= mvar) return { ok: false, why: `${O.name}（${Math.round(curMvar * 10) / 10} Mvar）はもう付いている` };
    base = Math.max(50, Math.round((subCost(s.mva) / s.mva) * (mvar - curMvar)));
  }
  if (proto) base *= 3; // 1.44.0 275 kV の試作の時代は線と同じく 3 倍
  const hours = buildHours(TR.build, lc, O.perf, G);
  const disc = !!G.buffs?.varDisc; // 1.62.0 事故「タップを上げても電圧が戻らない」に正解したあとの 1 回
  if (disc) base = Math.round(base * VF.varDisc);
  const pr = buildPrice(base, O.era, lc, O.perf);
  return { ok: true, ...pr, base, disc, hours, sub: s, kind, mvar, mode, proto, readyAt: Math.max(s.readyAt, G.t + hours) };
}
export function addSubVar(G, lc, subId, kind, spec = {}) {
  const q = quoteSubVar(G, lc, subId, kind, spec);
  if (!q.ok) return q;
  const s = q.sub, O = SUB_VAR_OPTS[kind];
  s.varDev = { ...(s.varDev || {}) };
  if (kind === 'sync') s.varDev.sync = { mvar: q.mvar, readyAt: q.readyAt };
  else s.varDev[kind] = { mvar: q.mvar, mode: q.mode, readyAt: q.readyAt };
  s.cost += q.base;
  if (q.disc) G.buffs.varDisc = false;
  const vBefore = G.acLast?.towns?.[s.town]?.v ?? null;
  const townName = nodeOf(G, s.town)?.name || s.town;
  const mvarTxt = q.mvar >= 1 ? `${Math.round(q.mvar * 10) / 10} Mvar` : `${Math.round(q.mvar * 1000)} kvar`;
  const noteTxt = kind === 'cap'
    ? 'ΔV ≈ (PR + QX)/V の Q が減った分'
    : kind === 're'
      ? '充電電流の進み無効電力をリアクトルで打ち消した分'
      : '同期調相機が無効電力を加減して電圧を保った分';
  (G.acPendingRep ||= []).push({
    town: s.town,
    title: `${townName}変電所に${O.short}`,
    label: `${townName}変電所に${O.name} ${mvarTxt}`,
    vBefore,
    at: q.readyAt + 1,
    note: noteTxt,
    units: ['transmission-1-U07', 'power-system-U07', 'power-system-U08', 'denken2-denryoku-U05'],
  });
  return q;
}
export function setSubVarMode(G, lc, subId, kind, mode) {
  if (!G?.acRules) return { ok: false, why: 'この系統では使えない' };
  if (kind !== 'cap' && kind !== 're') return { ok: false, why: '時間帯を選べる設備ではない' };
  if (!(mode in SHUNT_MODES)) return { ok: false, why: '入れる時間を選ぶ' };
  const s = G.subs.find((x) => x.id === subId);
  if (!s?.varDev?.[kind]) return { ok: false, why: `${SUB_VAR_OPTS[kind].name}が付いていない` };
  s.varDev[kind].mode = mode;
  return { ok: true, sub: s, kind, mode };
}
export function subLineChargeMvar(G, townId, t = G.t) {
  const hz = G.plants?.find((p) => p.hz && p.site === townId)?.hz || G.plants?.find((p) => p.hz)?.hz || G.hz || 50;
  let totalMvar = 0, count = 0;
  for (const l of G.lines || []) {
    if ((l.a !== townId && l.b !== townId) || LINES[l.kind].dc || l.readyAt > t || l.hzTrip) continue;
    const n = lineCircuits(l, t);
    if (n <= 0) continue;
    const kv = lineKv(l), cab = Math.min(l.km || 0, cabKm(l));
    const re = cab > 0 && optOn(l, 'reactor', t);
    const cUf = LINE_C * Math.max(0, (l.km || 0) - cab) + (CABLE_C[kv] || 0) * cab * (re ? 0.5 : 1);
    totalMvar += 2 * Math.PI * hz * cUf * 1e-6 * n * kv * kv;
    count++;
  }
  return { totalMvar, halfMvar: totalMvar / 2, count };
}
// 故障 1 回あたりの止まる時間（平均）・修理費倍率の見込み（見積もり・詳細表示用）
export function subAvgOutage(G, lc, subOrNull, opts = {}) {
  const protK = 1 - 0.3 * perfNow(G, lc, 'prot');
  const ctrlK = subOrNull?.id ? ctrlDurK(G, 'sub', subOrNull) : 1;
  const baseHours = 48 * protK * ctrlK;
  const diff = !!opts.diff;
  const buchholz = !!opts.buchholz;
  const staticRelay = !!opts.staticRelay;
  const diffMul = diff ? (staticRelay ? SUB_OPTS.staticRelay.diffDurK : SUB_OPTS.diff.durK) : 1;
  const diffCost = diff ? (staticRelay ? SUB_OPTS.staticRelay.diffCostMul : SUB_OPTS.diff.costMul) : 1;
  const avgHours = buchholz
    ? SUB_OPTS.buchholz.earlyRate * SUB_OPTS.buchholz.earlyHours + (1 - SUB_OPTS.buchholz.earlyRate) * baseHours * diffMul
    : baseHours * diffMul;
  const avgCostMul = buchholz
    ? SUB_OPTS.buchholz.earlyRate * SUB_OPTS.buchholz.earlyCostK + (1 - SUB_OPTS.buchholz.earlyRate) * diffCost
    : diffCost;
  return { baseHours, avgHours, avgCostMul };
}
// 1.10.4 電鉄用の変換所（回転変流機・水銀整流器）：交流の変圧器がある町に2台まで
export function quoteConv(G, lc, { type, kw, town }) {
  const D = CONVS[type];
  if (!D || !nodeOf(G, town)?.town || !CONV_SIZES.includes(kw)) return { ok: false, why: '町と種類・容量を選ぶ' };
  if (!nodeOpen(G, town)) return { ok: false, why: closedWhy(G, nodeOf(G, town)), closed: true };
  const st = eraStatus(G, D.era, 0, lc);
  if (st === 'no') return { ok: false, why: 'まだ先の時代の設備' };
  const gc = gateCheck(lc, D.gates, !!D.masteredGate);
  if (gc) return gc;
  const proto = st === 'proto';
  const tc = techCheck(G, lc, { conv: type }, proto);
  if (tc) return tc;
  if (!G.subs.some((s) => s.town === town)) return { ok: false, why: '交流の変圧器がある町に建てられる（先に変圧器を置く）', needSub: true };
  if ((G.convs || []).filter((c) => c.town === town).length >= 2) return { ok: false, why: '電鉄用の変換所は1つの町に2台まで' };
  const base = convCost(type, kw) * (proto ? 3 : 1);
  const pr = buildPrice(base, D.era, lc, D.perf);
  return { ok: true, ...pr, base, hours: buildHours(D.build, lc, D.perf, G), proto };
}
export function buildConv(G, lc, spec) {
  const q = quoteConv(G, lc, spec);
  if (!q.ok) return q;
  const c = { id: `V${G.nextId++}`, type: spec.type, town: spec.town, kw: spec.kw, cost: q.base, proto: q.proto, builtAt: G.t, readyAt: G.t + q.hours, downUntil: 0, done: false };
  (G.convs ||= []).push(c);
  G.yr.built = (G.yr.built || 0) + 1;
  return { ...q, conv: c };
}
// 1.13.0 周波数変換所 FC：史実モードは佐久間・新信濃だけ。自由モードは変電所のある地点（または変換所の地点）で交流線が1本以上あるところ（片側でも予約可）
function freeConverterSiteOk(G, siteId) {
  const n = nodeOf(G, siteId);
  if (!n) return false;
  const hasSub = G.subs.some((s) => s.town === siteId) || !!n.fc;
  if (!hasSub) return false;
  return G.lines.some((l) => !LINES[l.kind].dc && (l.a === siteId || l.b === siteId)) || G.plants.some((p) => p.site === siteId && P(p).ac) || (G.fcs || []).some((f) => f.site === siteId) || !!n.fc;
}
export function fcSiteAllows(G, siteId) {
  const n = nodeOf(G, siteId);
  if (!n) return false;
  if (modeOf(G) === 'history' && isJapan(G)) return FC_HISTORY_SITES.includes(siteId);
  return freeConverterSiteOk(G, siteId);
}
// 1.14.0 直流の線と交直変換所：史実モードは北本（函館〜上北）だけ、自由モードは両端が変電所＋交流の線（fcSiteAllows の自由モード条件）。1地点2本まで
export function hvdcSiteAllows(G, siteId) {
  const n = nodeOf(G, siteId);
  if (!n) return false;
  if (modeOf(G) === 'history' && isJapan(G) && !HVDC_HISTORY.includes(siteId)) return false;
  return freeConverterSiteOk(G, siteId);
}
export function quoteHvdc(G, lc, { a, b, kw, opts = {} }) {
  const A = nodeOf(G, a), B = nodeOf(G, b);
  if (!A || !B || a === b || !HVDC_SIZES.includes(kw)) return { ok: false, why: '2つの地点と容量を選ぶ' };
  for (const id of [a, b]) if (!nodeOpen(G, id)) return { ok: false, why: closedWhy(G, nodeOf(G, id)), closed: true };
  const st = eraStatus(G, HVDC.era, 0, lc);
  if (st === 'no') return { ok: false, why: 'まだ先の時代の設備' };
  if (modeOf(G) === 'history' && isJapan(G) && !isHokuhon(a, b)) {
    return { ok: false, why: '史実モードで直流送電を建てられるのは北本連系（函館〜上北）だけ' };
  }
  for (const id of [a, b]) {
    if (!hvdcSiteAllows(G, id)) {
      const n = nodeOf(G, id);
      if (!G.subs.some((s) => s.town === id) && !n?.fc) return { ok: false, why: `${n.name}に変電所がない（先に変圧器を置く）`, needSub: true };
      return { ok: false, why: `${n.name}に交流の線を引いてから` };
    }
    if ((G.hvdcs || []).filter((h) => h.a === id || h.b === id).length >= HVDC_MAX) {
      return { ok: false, why: `${nodeOf(G, id).name}の直流送電は${HVDC_MAX}本まで` };
    }
  }
  const gc = gateCheck(lc, HVDC.gates, false);
  if (gc) return gc;
  if (!lc.blueprint?.[HVDC.blueprint]) {
    return { ok: false, why: `設計図「${BLUEPRINTS[HVDC.blueprint].name}」がない（試験レベルに正解するか、関係する外部試験で3割以上）`, blueprint: HVDC.blueprint };
  }
  const r = routeInfo(G, a, b, 'direct');
  let cableKm = 0;
  if (A.island && B.island && A.island !== B.island) {
    cableKm = isJapan(G) ? seaDist(a, b) : null;
    if (cableKm == null) return { ok: false, why: CABLE_TOO_LONG, sea: true };
  }
  for (const o of Object.keys(opts || {})) {
    if (!opts[o]) continue;
    const O = LINE_OPTS[o];
    if (!O || o !== 'bury') return { ok: false, why: '直流の線に付けられない対策' };
    if (O.cableOnly && !(cableKm > 0)) return { ok: false, why: `${O.name}は海底ケーブルのある線だけ` };
    const og = gateCheck(lc, O.gates, !!O.masteredGate);
    if (og) return og;
    const no = optBlocked(G, lc, o);
    if (no) return no;
  }
  const proto = st === 'proto';
  const nOpts = Object.values(opts || {}).filter(Boolean).length;
  const convCost = hvdcConvCost(kw);
  const landKm = Math.max(0, r.km - cableKm);
  const lineCost = HVDC.lineCost * (landKm + HVDC_CABLE_K * cableKm + r.km * OPT_K * nOpts);
  const base = Math.max(50, Math.round((convCost + lineCost) * (proto ? 3 : 1)));
  const hours = buildHours(HVDC.build + 12 + Math.min(228, r.km), lc, HVDC.perf, G);
  const loss = hvdcLoss({ km: r.km }, kw);
  const pr = buildPrice(base, HVDC.era, lc, HVDC.perf);
  return { ok: true, ...pr, base, convCost, lineCost: Math.round(lineCost), km: r.km, cableKm, hours, proto, a, b, kw, loss };
}
export function buildHvdc(G, lc, spec) {
  const q = quoteHvdc(G, lc, spec);
  if (!q.ok) return q;
  const opts = Object.fromEntries(Object.entries(spec.opts || {}).filter(([, v]) => v));
  const h = { id: `X${G.nextId++}`, a: spec.a, b: spec.b, kw: spec.kw, route: 'direct', km: q.km, cableKm: q.cableKm, opts, optAt: {}, cost: q.base, proto: q.proto, builtAt: G.t, readyAt: G.t + q.hours, downUntil: 0, done: false };
  (G.hvdcs ||= []).push(h);
  (G.hvdcCtrl ||= {})[h.id] = { dir: 'a2b', kw: 0 };
  G.yr.built = (G.yr.built || 0) + 1;
  return { ...q, hvdc: h };
}
export function hvdcOptChoices(G, lc, id) {
  const h = (G.hvdcs || []).find((x) => x.id === id);
  if (!h || !(h.cableKm > 0) || h.opts?.bury) return [];
  return [{ key: 'bury', name: LINE_OPTS.bury.name, q: quoteHvdcOpt(G, lc, id, 'bury') }];
}
export function quoteHvdcOpt(G, lc, id, o = 'bury') {
  const h = (G.hvdcs || []).find((x) => x.id === id);
  const O = LINE_OPTS[o];
  if (!h || !O || o !== 'bury') return { ok: false, why: '直流線と対策を選ぶ' };
  if (!(h.cableKm > 0)) return { ok: false, why: `${O.name}は海底ケーブルのある線だけ` };
  if (h.opts?.[o]) return { ok: false, why: h.optAt?.[o] > G.t ? `${O.name}は工事中` : `${O.name}はもう付いている` };
  const gc = gateCheck(lc, O.gates, !!O.masteredGate);
  if (gc) return gc;
  const no = optBlocked(G, lc, o);
  if (no) return no;
  const proto = eraStatus(G, HVDC.era, 0, lc) === 'proto';
  const one = HVDC.lineCost * h.km * OPT_K * (proto ? 3 : 1);
  const base = Math.max(50, Math.round(one * RETRO_K));
  const hours = buildHours(12 + Math.min(228, h.km), lc, 'cable', G);
  const pr = buildPrice(base, HVDC.era, lc, HVDC.perf);
  return { ok: true, ...pr, base, hours, hvdc: h, opt: o, readyAt: Math.max(h.readyAt, G.t + hours) };
}
export function addHvdcOpt(G, lc, id, o = 'bury') {
  const q = quoteHvdcOpt(G, lc, id, o);
  if (!q.ok) return q;
  const h = q.hvdc;
  h.opts = { ...(h.opts || {}), [o]: true };
  h.optAt = { ...(h.optAt || {}), [o]: q.readyAt };
  h.cost += q.base;
  return q;
}
export function setHvdcPlan(G, id, { dir, kw }) {
  const h = (G.hvdcs || []).find((x) => x.id === id);
  if (!h) return { ok: false, why: '直流の線がない' };
  const d = dir === 'b2a' ? 'b2a' : 'a2b';
  const v = Math.max(0, Math.min(h.kw, Math.round(Number(kw) || 0)));
  (G.hvdcCtrl ||= {})[id] = { dir: d, kw: v };
  return { ok: true, id, dir: d, kw: v };
}
export function quoteFc(G, lc, { type, kw, site }) {
  const D = FCS[type];
  if (!D || !FC_SIZES.includes(kw) || !nodeOf(G, site)) return { ok: false, why: '地点と種類・容量を選ぶ' };
  if (!nodeOpen(G, site)) return { ok: false, why: closedWhy(G, nodeOf(G, site)), closed: true };
  const st = eraStatus(G, D.era, 0, lc);
  if (st === 'no') return { ok: false, why: 'まだ先の時代の設備' };
  if (!fcSiteAllows(G, site)) {
    if (modeOf(G) === 'history' && isJapan(G)) return { ok: false, why: '史実モードで FC を建てられるのは佐久間と新信濃だけ' };
    const n = nodeOf(G, site);
    if (!G.subs.some((s) => s.town === site) && !n?.fc) return { ok: false, why: '変電所のある地点に建てられる（先に変圧器を置く）', needSub: true };
    return { ok: false, why: '交流の線を引いてから（片側だけでも予約できる）' };
  }
  const gc = gateCheck(lc, D.gates, !!D.masteredGate);
  if (gc) return gc;
  const proto = st === 'proto';
  const tc = techCheck(G, lc, { fc: type }, proto);
  if (tc) return tc;
  if ((G.fcs || []).filter((f) => f.site === site).length >= FC_MAX) return { ok: false, why: `FC は1つの地点に${FC_MAX}台まで` };
  const base = fcCost(type, kw) * (proto ? 3 : 1);
  const sides = netHzSides(G, site);
  const needBothLines = !(sides[50] && sides[60] && sides[50] !== sides[60]);
  const pr = buildPrice(base, D.era, lc, D.perf);
  return { ok: true, ...pr, base, hours: buildHours(D.build, lc, D.perf, G), proto, needBothLines };
}
export function buildFc(G, lc, spec) {
  const q = quoteFc(G, lc, spec);
  if (!q.ok) return q;
  const f = { id: `F${G.nextId++}`, type: spec.type, site: spec.site, kw: spec.kw, cost: q.base, proto: q.proto, builtAt: G.t, readyAt: G.t + q.hours, downUntil: 0, done: false };
  (G.fcs ||= []).push(f);
  (G.fcCtrl ||= {})[spec.site] ||= { dir: '50to60', kw: 0 };
  assignSplitSides(G, spec.site);
  G.yr.built = (G.yr.built || 0) + 1;
  return { ...q, fc: f };
}
export function setFcPlan(G, site, { dir, kw }) {
  const list = (G.fcs || []).filter((f) => f.site === site);
  if (!list.length) return { ok: false, why: 'FC がない' };
  const cap = list.reduce((a, f) => a + f.kw, 0);
  const d = dir === '60to50' ? '60to50' : '50to60';
  const v = Math.max(0, Math.min(cap, Math.round(Number(kw) || 0)));
  (G.fcCtrl ||= {})[site] = { dir: d, kw: v };
  return { ok: true, site, dir: d, kw: v };
}
export function quoteCap(G, lc, loadId) {
  const ld = G.loads.find((l) => l.id === loadId);
  if (!ld || !LOADS[ld.type].pfFixed || loadHasGoodPf(ld)) return { ok: false, why: '進相コンデンサを付けられる需要ではない' };
  const gc = gateCheck(lc, ['pf'], true);
  if (gc) return gc;
  const base = Math.round(CAP_COST(ld.kw) * (G.buffs.capDiscount ? 0.7 : 1));
  return { ok: true, cost: coinOf(base), yen: 0, disc: 0, discKey: null, base, load: ld };
}
export function addCap(G, lc, loadId) {
  const q = quoteCap(G, lc, loadId);
  if (!q.ok) return q;
  q.load.cap = true;
  G.buffs.capDiscount = false;
  return q;
}
// 手放す（撤去）：円の側の値打ち（建設費 × YEN_K）の 30% が収益に戻る
export function removeAsset(G, kind, id) {
  // 1.15.0 指令所（段の改造費は戻らない）
  if (kind === 'ctrl') {
    if (!G.ctrl || (id && G.ctrl.id !== id && G.ctrl.site !== id)) return 0;
    const back = removeBack(G.ctrl);
    G.ctrl = null;
    G.yen += back;
    return back;
  }
  const list = { plant: G.plants, line: G.lines, sub: G.subs, conv: G.convs || [], fc: G.fcs || [], hvdc: G.hvdcs || [], link: G.links || [], lab: G.labs || [] }[kind];
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return 0;
  const [x] = list.splice(i, 1);
  if (kind === 'plant') G.priority = G.priority.filter((p) => p !== id);
  if (kind === 'fc' && G.fcCtrl?.[x.site]) {
    const cap = (G.fcs || []).filter((f) => f.site === x.site).reduce((a, f) => a + f.kw, 0);
    if (cap <= 0) delete G.fcCtrl[x.site];
    else G.fcCtrl[x.site].kw = Math.min(G.fcCtrl[x.site].kw || 0, cap);
  }
  if (kind === 'hvdc' && G.hvdcCtrl?.[id]) delete G.hvdcCtrl[id];
  const back = removeBack(x);
  G.yen += back;
  return back;
}
export function setHz(G, hz) {
  if (!G.hz && (hz === 50 || hz === 60)) G.hz = hz;
  return G.hz;
}

// ---- 申し込み ----
// 受けたときの見込み：その需要のピークの時刻で、使える発電機がすべて動いているとして解く
export function previewApp(G, lc, appId) {
  const app = G.apps.find((a) => a.id === appId);
  if (!app) return null;
  const day = Math.floor(G.t / 24) * 24;
  const t = day + peakHour(app.type) + (day + peakHour(app.type) < G.t ? 24 : 0);
  const sol0 = solve(G, lc, t, { dry: true, assume: true, noNoise: true });
  const C = structuredClone(G);
  C.loads.push({ id: 'preview', town: app.town, type: app.type, kw: app.kw, cap: false });
  const sol = solve(C, lc, t, { dry: true, assume: true, noNoise: true });
  const rsAll = sol.results.filter((r) => r.net?.nodes.includes(app.town));
  const rs = app.type === 'tram' ? rsAll.filter((r) => !r.net?.dc) : rsAll;
  const net = app.type === 'tram' ? rs.length > 0 : rsAll.length > 0;
  const scan = net ? rs : sol.results;
  let line = 0, lineId = null, sub = 0, subTown = null, cap = 0, load = 0;
  for (const r of scan) {
    for (const [lid, f] of r.flows) if ((f.util || 0) > line) (line = f.util), (lineId = lid);
    for (const [tn, s] of r.subs || new Map()) if (s.util > sub) (sub = s.util), (subTown = tn);
    cap += r.cap;
    load += r.load;
  }
  let beforeLine = 0, beforeSub = 0;
  for (const r of sol0.results) {
    if (lineId && r.flows.has(lineId)) beforeLine = r.flows.get(lineId).util || 0;
    if (subTown && r.subs?.has(subTown)) beforeSub = r.subs.get(subTown).util || 0;
  }
  const reach = (sol.served.get(app.town) || 0) > 0.999;
  // 1.6.4 net：町が発電機のある網（交流・直流）に入っているか。届かないときの文を、道がないのか・設備が足りないのかで分ける
  const conv = sol.convs?.get(app.town) || 0;
  const beforeConv = sol0.convs?.get(app.town) || 0;
  const tramWhy = sol.tramWhy?.get(app.town) || null;
  const hasHvLineNoSub = G.lines.some((l) => !LINES[l.kind].dc && LINES[l.kind].hv && (l.a === app.town || l.b === app.town)) && !G.subs.some((s) => s.town === app.town);
  const from = !net ? nearestLitTown(G, app.town, { sameIslandFirst: true }) : null;
  let fromCap = 0, fromLoad = 0;
  if (from) {
    for (const r of sol0.results.filter((x) => x.net?.nodes.includes(from.town))) {
      fromCap += r.cap;
      fromLoad += r.load;
    }
  }
  const addPeakKw = loadKw(G, { town: app.town, type: app.type, kw: app.kw, cap: false }, t);
  return {
    reach, net, served: sol.served.get(app.town) || 0, line, lineId, beforeLine, sub, subTown, beforeSub,
    conv, beforeConv, tramWhy, cap, load, margin: load > 0 ? cap / load - 1 : 0, hour: t % 24,
    hasHvLineNoSub, from, fromCap, fromLoad, addPeakKw,
  };
}

function bestSubQuote(G, lc, town, needKw) {
  const sizes = SUB_SIZES.filter((m) => m * 1000 >= needKw);
  for (const mva of sizes) {
    const q = quoteSub(G, lc, { town, mva });
    if (q.ok) return { mva, q };
  }
  for (const mva of [...SUB_SIZES].reverse()) {
    const q = quoteSub(G, lc, { town, mva });
    if (q.ok) return { mva, q };
  }
  return null;
}

function bestConvQuote(G, lc, town, needKw, assumeSub = false) {
  const gProxy = assumeSub && !G.subs.some((s) => s.town === town) ? { ...G, subs: [...G.subs, { town }] } : G;
  const types = eraStatus(G, CONVS.mercury.era, 0, lc) === 'ok' && !gateCheck(lc, CONVS.mercury.gates, true) ? ['mercury', 'rotary'] : ['rotary', 'mercury'];
  const sizes = CONV_SIZES.filter((k) => k >= needKw);
  for (const type of types) {
    for (const kw of sizes) {
      const q = quoteConv(gProxy, lc, { type, kw, town });
      if (q.ok) return { type, kw, q };
    }
  }
  for (const type of types) {
    for (const kw of [...CONV_SIZES].reverse()) {
      const q = quoteConv(gProxy, lc, { type, kw, town });
      if (q.ok) return { type, kw, q };
    }
  }
  return null;
}

function estimateNewTownWork(G, lc, app, from) {
  if (!from) return { text: '線と変圧器（発電所のある町から線を引く）', cost: null, yen: null, hours: null };
  const fromHasAc = G.plants.some((x) => P(x).ac && x.site === from.town) || G.lines.some((l) => !LINES[l.kind].dc && (l.a === from.town || l.b === from.town));
  const fromHasDc = G.plants.some((x) => !P(x).ac && x.site === from.town) || G.lines.some((l) => LINES[l.kind].dc && (l.a === from.town || l.b === from.town));
  const tryKinds = (kinds) => {
    const ok = [];
    for (const kind of kinds) {
      const K = LINES[kind];
      if (app.type === 'tram' && K.dc) continue;
      const q = quoteLine(G, lc, { a: from.town, b: app.town, kind, route: 'direct' });
      if (q.ok) ok.push({ kind, K, q, cap: q.cableCap ?? K.cap });
    }
    return ok;
  };
  const allKinds = Object.keys(LINES);
  let cands = [];
  if (app.type === 'tram') cands = tryKinds(allKinds.filter((k) => !LINES[k].dc));
  else if (fromHasAc && !fromHasDc) cands = tryKinds(allKinds.filter((k) => !LINES[k].dc));
  else if (fromHasDc && !fromHasAc) cands = tryKinds(allKinds.filter((k) => LINES[k].dc));
  if (!cands.length) cands = tryKinds(allKinds);
  if (!cands.length) {
    return { text: `${from.name}から線を引く（距離 約 ${from.km.toFixed(1)} km）`, cost: null, yen: null, hours: null };
  }
  const fit = cands.filter((c) => c.cap >= app.kw);
  const chosen = fit.length
    ? fit.sort((a, b) => a.q.base - b.q.base || a.K.cap - b.K.cap)[0]
    : cands.sort((a, b) => b.cap - a.cap || a.q.base - b.q.base)[0];
  const needSub = (chosen.K.hv || app.type === 'tram') && !G.subs.some((s) => s.town === app.town);
  const subEst = needSub ? bestSubQuote(G, lc, app.town, app.kw) : null;
  const convEst = app.type === 'tram' ? bestConvQuote(G, lc, app.town, app.kw, !!subEst) : null;
  const cost = chosen.q.cost + (subEst?.q.cost || 0) + (convEst?.q.cost || 0);
  const yen = (chosen.q.yen || 0) + (subEst?.q.yen || 0) + (convEst?.q.yen || 0);
  const hours = Math.max(chosen.q.hours || 0, subEst?.q.hours || 0, convEst?.q.hours || 0);
  const parts = [`${from.name}から ${chosen.K.short} 約 ${chosen.q.km.toFixed(1)} km`];
  if (subEst) parts.push(`変圧器 ${subEst.mva} MVA`);
  else if (needSub) parts.push('変圧器');
  if (convEst) parts.push(`変換所 ${fmtKw(convEst.kw)}`);
  else if (app.type === 'tram') parts.push('変換所');
  return {
    text: `${parts.join('・')}（目安）`,
    cost,
    yen,
    hours,
    lineKind: chosen.kind,
    subMva: subEst?.mva || null,
    convKw: convEst?.kw || null,
  };
}

// 1.21.0 申し込みカードの受けやすさ判定・比べた数字・要る工事の見積もり・売上
export function assessApp(G, lc, appId) {
  const app = G.apps.find((a) => a.id === appId);
  if (!app) return null;
  const p = previewApp(G, lc, appId);
  const pctTxt = (v) => `${Math.round(v * 100)}%`;
  let dayKwh = 0;
  for (let k = 0; k < 24; k++) dayKwh += loadKw(G, { town: app.town, type: app.type, kw: app.kw, cap: false }, G.t + k);
  const war = evOn(G, 'priceWar', G.t) ? 0.8 : 1;
  const nightDay = app.type === 'home' ? app.kw * nightDayKwh(G) : 0; // 1.59.0 温水器の分は夜の料金
  const revPerDay = (dayKwh * LOADS[app.type].rate - nightDay * (LOADS.home.rate - nightYen(G))) * war;

  // 道がない・または 11 kV 以上の線があるが変圧器がない
  if (!p.net) {
    if (p.hasHvLineNoSub) {
      const subEst = bestSubQuote(G, lc, app.town, app.kw);
      const shortKw = p.from ? Math.max(0, p.fromLoad + p.addPeakKw - p.fromCap) : 0;
      const alsoGen = p.from && shortKw > 0.5;
      const cmpLines = ['変電所（変圧器）がない（11 kV 以上の線をつなぐには変圧器が要る）'];
      if (alsoGen) cmpLines.push(`受けるとピーク（${p.hour}時）で ${fmtKw(shortKw)} 足りない（使える ${fmtKw(p.fromCap)} ＜ 需要 ${fmtKw(p.fromLoad + p.addPeakKw)}）`);
      const text = `${subEst ? `変圧器 ${subEst.mva} MVA` : '変圧器'}${alsoGen ? ` ＋ 足りない分 ${fmtKw(shortKw)} 以上の発電所` : ''}`;
      return {
        p, revPerDay, ease: 2, alsoGen, sortKey: 2 + (alsoGen ? 0.5 : 0),
        badge: `線・変圧器が要る${alsoGen ? '（発電所も）' : ''}`,
        cmpLines,
        work: { text, cost: subEst?.q.cost ?? null, yen: subEst?.q.yen ?? null, hours: subEst?.q.hours ?? null, subMva: subEst?.mva || null },
      };
    }
    const work = estimateNewTownWork(G, lc, app, p.from);
    const shortKw = p.from ? Math.max(0, p.fromLoad + p.addPeakKw - p.fromCap) : 0;
    const alsoGen = !!p.from && shortKw > 0.5;
    const cmpLines = [p.from ? `電気の届く道がない（いちばん近い届いている町：${p.from.name}から ${p.from.km.toFixed(1)} km）` : '電気の届く道がない'];
    if (alsoGen) {
      cmpLines.push(`受けるとピーク（${p.hour}時）で ${fmtKw(shortKw)} 足りない（使える ${fmtKw(p.fromCap)} ＜ 需要 ${fmtKw(p.fromLoad + p.addPeakKw)}）`);
      work.text = `${work.text} ＋ 足りない分 ${fmtKw(shortKw)} 以上の発電所`;
    }
    return {
      p, revPerDay, ease: 2, alsoGen, sortKey: 2 + (alsoGen ? 0.5 : 0),
      badge: `線・変圧器が要る${alsoGen ? '（発電所も）' : ''}`,
      cmpLines,
      work,
    };
  }

  // 網につながっている場合：変換所・変圧器・線・発電所を判定
  const needConv = app.type === 'tram' && (p.conv > 1 || (p.tramWhy && ['noConv', 'convCap'].includes(p.tramWhy.k)));
  const needSub = p.sub > 1 || p.tramWhy?.k === 'noSub';
  const needLine = p.line > 1;
  const genShort = Math.max(0, p.load - p.cap);
  const needGen = genShort > 0.5;

  if (needConv || needSub || needLine) {
    const cmpLines = [];
    const parts = [];
    let cost = 0, yen = 0, hours = 0, hasPrice = false;
    if (needConv) {
      cmpLines.push(p.tramWhy ? whyText(G, p.tramWhy) : `変換所の使用率 ${pctTxt(p.beforeConv)} → ${pctTxt(p.conv)}`);
      const cEst = bestConvQuote(G, lc, app.town, app.kw, false);
      parts.push(cEst ? `変換所 ${fmtKw(cEst.kw)}` : `${tramVolt(G)}の変換所`);
      if (cEst) (cost += cEst.q.cost), (yen += cEst.q.yen || 0), (hours = Math.max(hours, cEst.q.hours || 0)), (hasPrice = true);
    }
    if (needSub) {
      const sTown = p.tramWhy?.k === 'noSub' ? p.tramWhy.town || app.town : p.subTown || app.town;
      cmpLines.push(p.tramWhy?.k === 'noSub' ? whyText(G, p.tramWhy) : `変圧器の使用率 ${pctTxt(p.beforeSub)} → ${pctTxt(p.sub)}`);
      const sEst = bestSubQuote(G, lc, sTown, app.kw);
      parts.push(sEst ? `${nodeOf(G, sTown)?.name || ''}に変圧器 ${sEst.mva} MVA` : `${nodeOf(G, sTown)?.name || ''}に変圧器`);
      if (sEst) (cost += sEst.q.cost), (yen += sEst.q.yen || 0), (hours = Math.max(hours, sEst.q.hours || 0)), (hasPrice = true);
    }
    if (needLine) {
      cmpLines.push(`線の使用率 ${pctTxt(p.beforeLine)} → ${pctTxt(p.line)}`);
      const lObj = p.lineId ? G.lines.find((x) => x.id === p.lineId) : null;
      const cq = p.lineId ? quoteCircuit(G, lc, p.lineId) : null;
      parts.push(lObj ? `${lineName(G, lObj)}の回線増設` : '線の回線増設');
      if (cq?.ok) (cost += cq.cost), (yen += cq.yen || 0), (hours = Math.max(hours, cq.hours || 0)), (hasPrice = true);
    }
    if (needGen) {
      cmpLines.push(`受けるとピーク（${p.hour}時）で ${fmtKw(genShort)} 足りない（使える ${fmtKw(p.cap)} ＜ 需要 ${fmtKw(p.load)}）`);
      parts.push(`足りない分 ${fmtKw(genShort)} 以上の発電所`);
    }
    const onlyConv = needConv && !needSub && !needLine;
    return {
      p, revPerDay, ease: 2, alsoGen: needGen, sortKey: 2 + (needGen ? 0.5 : 0),
      badge: `${onlyConv ? '変換所が要る' : '線・変圧器が要る'}${needGen ? '（発電所も）' : ''}`,
      cmpLines,
      work: { text: parts.join(' ＋ '), cost: hasPrice ? cost : null, yen: hasPrice ? yen : null, hours: hasPrice ? hours : null },
    };
  }

  if (needGen || !p.reach) {
    if (needGen) {
      return {
        p, revPerDay, ease: 3, alsoGen: false, sortKey: 3,
        badge: '発電所が要る',
        cmpLines: [`受けるとピーク（${p.hour}時）で ${fmtKw(genShort)} 足りない（使える ${fmtKw(p.cap)} ＜ 需要 ${fmtKw(p.load)}）`],
        work: { text: `足りない分 ${fmtKw(genShort)} 以上の発電所`, cost: null, yen: null, hours: null },
      };
    }
    return {
      p, revPerDay, ease: 2, alsoGen: false, sortKey: 2,
      badge: '設備の確認が要る',
      cmpLines: [p.tramWhy ? whyText(G, p.tramWhy) : 'いまは電気が届かない（工事中・停止中・周波数違い）'],
      work: { text: '地図でつながり・工事の状況を確認する', cost: null, yen: null, hours: null },
    };
  }

  return {
    p, revPerDay, ease: 1, alsoGen: false, sortKey: 1,
    badge: 'すぐ受けられる',
    cmpLines: [`受けたあと：ピーク（${p.hour}時）の余裕 ${pctTxt(p.margin)}・線 最大 ${pctTxt(p.line)}`],
    work: { text: '工事なし', cost: 0, yen: 0, hours: 0 },
  };
}
// 1.8.1 町の次の24時間の需給の見込み（申し込みのカード・町の詳細のグラフ）。previewApp と同じ考え：
// 使える発電機がすべて動いているとして、申し込み（appIds）を足して dry で解く。時刻は今から step 時間おきに 24 時間分。
// 戻り値の hours：{ t, h（時）, base（受けている分の需要）, add（申し込みの分）, got（届く量）, short（届かない量）,
//   line・lineId（その町の網の線の最大の使用率とその線）, sub・subTown（変圧器）, margin（その町の網の供給の余裕）, st（'ok'|'warn'|'ng'）, why }
// 状態は変えない（申し込みは G.loads に一時的に足して、解いたら外す）
export function townOutlook(G, lc, town, appIds = [], step = 2) {
  const apps = appIds.map((id) => G.apps.find((a) => a.id === id)).filter(Boolean);
  const temp = apps.map((a) => ({ id: `preview-${a.id}`, town: a.town, type: a.type, kw: a.kw, cap: false }));
  const n0 = G.loads.length;
  G.loads.push(...temp);
  const hours = [];
  try {
    for (let k = 0; k < 24; k += step) {
      const t = G.t + k;
      const sol = solve(G, lc, t, { dry: true, assume: true, noNoise: true });
      const add = temp.filter((ld) => ld.town === town).reduce((x, ld) => x + loadKw(G, ld, t), 0);
      const d = sol.dem.get(town)?.a || 0;
      const ratio = Math.min(1, sol.served.get(town) || 0);
      const rs = sol.results.filter((r) => r.net.nodes.includes(town));
      let line = 0, lineId = null, sub = 0, subTown = null, cap = 0, load = 0;
      for (const r of rs) {
        for (const [id, f] of r.flows) if ((f.util || 0) > line) (line = f.util), (lineId = id);
        for (const [tn, x] of r.subs || new Map()) if (x.util > sub) (sub = x.util), (subTown = tn);
        cap += r.readyCap || r.cap || 0;
        load += r.load;
      }
      const conv = sol.convs?.get(town) || 0;
      const margin = load > 0 ? cap / load - 1 : 1;
      const short = d * (1 - ratio);
      const ng = short > Math.max(0.5, d * 0.001);
      const warn = !ng && d > 0 && (line > 0.9 || sub > 0.9 || conv > 0.9 || margin < G.reserve);
      let why = null;
      if (ng) {
        const byNode = new Map([[town, rs]]);
        why = townWhy(G, sol, byNode, town, t);
        // 見込みの計算の中で起きた全域停電（いま停電しているのではない）は、出力が足りないこと（その結果の全域停電）と書く
        if (why.k === 'black' && !((G.black[town] || 0) > t)) why = { k: 'short', kw: short, black: true };
        else if (why.k === 'shed') why = { k: 'short', kw: short, shed: true };
      }
      hours.push({ t, h: t % 24, base: Math.max(0, d - add), add, got: d - (ng ? short : 0), short: ng ? short : 0, line, lineId, sub, subTown, margin, st: ng ? 'ng' : warn ? 'warn' : 'ok', why });
    }
  } finally {
    G.loads.length = n0;
  }
  return { town, apps: appIds, step, hours };
}
// 見込みの1行のまとめ：足りる（いちばん苦しい時刻と、その理由）／○〜○時に最大 ○ kW 足りない（原因）
export function outlookText(G, o, withApp) {
  const hs = o.hours;
  const ng = hs.filter((x) => x.st === 'ng');
  if (ng.length) {
    const worst = ng.reduce((a, b) => (b.short > a.short ? b : a));
    // 続いている時間ごとに「18〜21時」。今から先の順（日をまたぐときは「22〜2時」）。3つ以上に分かれるときは最初の2つと「など」
    const runs = [];
    hs.forEach((x, i) => {
      if (x.st !== 'ng') return;
      if (i > 0 && hs[i - 1].st === 'ng') runs[runs.length - 1].to = x.h;
      else runs.push({ from: x.h, to: x.h });
    });
    const span = ng.length === hs.length ? '一日中' : runs.slice(0, 2).map((r) => (r.from === r.to ? `${r.from}時ごろ` : `${r.from}〜${(r.to + o.step) % 24}時`)).join('・') + (runs.length > 2 ? 'など' : '');
    return { ng: true, why: worst.why || null, text: `${span}に最大 ${fmtKw(worst.short)} 足りない${worst.why ? `（原因：${whyText(G, worst.why)}${worst.why.black ? '。網の全体が全域停電になる' : worst.why.shed ? '。負荷遮断で需要の一部を切り離すことになる' : ''}）` : ''}` };
  }
  const head = withApp ? '受けても足りる' : '次の24時間は足りる';
  const any = hs.filter((x) => x.base + x.add > 0);
  if (!any.length) return { ng: false, text: withApp ? '受けても足りる' : 'この町の需要はまだない' };
  const tight = any.filter((x) => x.margin < G.reserve);
  if (tight.length) {
    const w = tight.reduce((a, b) => (b.margin < a.margin ? b : a));
    return { ng: false, warn: true, text: `${head}（いちばん苦しいのは ${w.h}時：供給の余裕 ${Math.round(w.margin * 100)}%。予備力の目標 ${Math.round(G.reserve * 100)}% より小さい）` };
  }
  const w = any.reduce((a, b) => (Math.max(b.line, b.sub) > Math.max(a.line, a.sub) ? b : a));
  const u = Math.max(w.line, w.sub);
  if (u < 0.005) return { ng: false, text: `${head}（線・変圧器を通らない）` };
  const l = w.line >= w.sub ? G.lines.find((x) => x.id === w.lineId) : null;
  const what = l ? lineName(G, l) : `${nodeOf(G, w.subTown)?.name || ''}の変圧器`;
  return { ng: false, warn: u > 0.9, text: `${head}（いちばん苦しいのは ${w.h}時：${what}の使用率 ${Math.round(u * 100)}%）` };
}
export function acceptApp(G, appId) {
  const i = G.apps.findIndex((a) => a.id === appId);
  if (i < 0) return null;
  const [app] = G.apps.splice(i, 1);
  markTramHist(G, app.tramHist);
  const ld = { id: `L${G.nextId++}`, town: app.town, type: app.type, kw: app.kw, cap: false };
  G.loads.push(ld);
  if (app.type === 'factory') {
    applyHot(G, ld); // 1.55.0 湯の設備を納めた町は、あとから来た工場にも付く
    const ask = maybeAskOnFactory(G, ld);
    if (ask) initFactoryMachLife(G, ld, { existing: false });
    else {
      installOnNewFactory(G, ld);
      // 1.34.0 高度成長から：ポンプの相談が来なかったら 30% で製紙工場から抄紙機の駆動の相談。1.53.0 それも来なかったら、動いている水力のある網で 20% で肥料工場から電解槽の相談。1.55.0 それも来なかったら、高度成長から 20% で染物工場から湯の相談
      if (!maybeAskDriveOnFactory(G, ld) && !maybeAskCellOnFactory(G, ld)) maybeAskHotOnFactory(G, ld);
    }
  }
  // 1.29.0 電鉄（高度成長から）：50% で電車の制御装置の相談。来なければ残した型番のいちばん安いもの（なければ抵抗制御）
  if (app.type === 'tram' && trainOpen(G)) {
    const ask = maybeAskOnTram(G, ld);
    if (ask) initTramLife(G, ld, { existing: false });
    else {
      const pick = pickTrainForTown(G);
      applyTramTrain(G, ld, { modelId: pick.model?.id || null, d: pick.d, auto: pick.auto });
    }
  }
  if (app.type === 'shop') maybeAskLiftOnShop(G, ld); // 1.70.0 町の動力（現代から）：30% でビルからエレベーターの相談
  // 1.32.0 電灯（戦後復興から）：30% で商店街から売り場の照明の相談。来なければ残した型番のいちばん安いもの（なければ今の白熱電球）
  if (app.type === 'lamp' && lightOpen(G)) {
    const ask = maybeAskOnLamp(G, ld);
    if (ask) initLampLife(G, ld, { existing: false });
    else {
      const pick = pickLightForTown(G);
      applyLampLight(G, ld, { modelId: pick.model?.id || null, d: pick.d, auto: pick.auto });
    }
  }
  return ld;
}

// ---- 1.8.2 収益（円）の使い道：研究開発・町への投資・記念の建物（収益だけで払う。コインでは払えない。収益をコインに換える道はない） ----
// 値段の元（spendBase）：直近 30 日の1日の利益の平均。系統の規模に合わせて効くように。利益が小さいときは、設備の1日の保守費（建設費の 0.05%）を下限に
// 目安：研究開発の1段＝14日分、町への投資の1段＝10〜21日分（町の大きさ）、記念の建物＝21日分（ゲームの 2〜4 週間分の利益）
export function spendBase(G) {
  const d = G.profDays || [];
  const avg = d.length ? d.reduce((a, b) => a + b, 0) / d.length : 0;
  return Math.max(100, avg, dailyMaint(G, 'normal'));
}
// 払えるか：収益がマイナス・経営再建中・借入れ返済中は使えない。払ったあと収益が 0 を下回る額も使えない
export function canSpend(G, cost) {
  if (G.rebuild) return { ok: false, why: '経営再建中は使えない' };
  if ((G.debt || 0) > 0) return { ok: false, why: `借入れを返している間は使えない（残り ${fmtYen(G.debt)}）` };
  if (G.loanUntil > G.t) return { ok: false, why: `借入れを返している間は使えない（あと ${Math.ceil((G.loanUntil - G.t) / 24)}日）` };
  if (!(G.yen > 0)) return { ok: false, why: '収益がマイナス（0 以下）のときは使えない' };
  if (G.yen - cost < 0) return { ok: false, why: `収益が足りない（あと ${fmtYen(roundYen(cost - G.yen))}）` };
  return { ok: true };
}
export function spend(G, cost, what) {
  G.yen -= cost;
  G.acc.spend = (G.acc.spend || 0) + cost;
  G.spent = (G.spent || 0) + cost;
  G.spends = [...(G.spends || []), { t: G.t, what, cost: Math.round(cost) }].slice(-30);
}
// ---- 1.16.0 社債（G.bond）とコインでの肩代わり ----
export const BOND_DAYS = 120;
export const STD_MARGIN = { 1: 0.35, 2: 0.4, 3: 0.7, 4: 0.75, 5: 0.7, 6: 0.85, 7: 0.85 };
const shapeMean = (t) => LOADS[t].shape.reduce((a, b) => a + b, 0) / 24;
export function stdProfit(G, lc) {
  const era = Math.min(7, Math.max(1, G?.era || lc?.era || 1));
  const level = Math.max(1, lc?.level || 1);
  const dmax = gridDmax(G, lc);
  const mix = loadMix(era, level);
  const w = Object.values(mix).reduce((a, b) => a + b, 0) || 1;
  let revPerKw = 0;
  for (const [t, k] of Object.entries(mix)) {
    revPerKw += (k / w) * shapeMean(t) * (t === 'cool' ? 0.5 : 1) * 24 * LOADS[t].rate;
  }
  const margin = STD_MARGIN[era] ?? STD_MARGIN[6];
  return dmax * revPerKw * margin * 0.8;
}
export const bondLimit = (G, lc) => Math.round(stdProfit(G, lc) * BOND_DAYS);
export const bondLeft = (G) => (G?.bond?.items || []).reduce((a, b) => a + Math.max(0, b?.left || 0), 0);
export const bondPerDay = (G) => (G?.bond?.items || []).reduce((a, b) => a + (b?.left > 1e-6 ? b.perDay || 0 : 0), 0);
export const bondDaysLeft = (G) => (G?.bond?.items || []).reduce((m, b) => Math.max(m, b?.left > 1e-6 && b.perDay > 0 ? Math.ceil(b.left / b.perDay) : 0), 0);
export function canBuildYen(G, lc, yen, coinCost = 0) {
  const subExtra = Math.round(coinCost * SUB_K);
  const subTotal = coinCost + subExtra;
  const lim = bondLimit(G, lc);
  const left = bondLeft(G);
  const bondAvail = Math.max(0, lim - left);
  if (!(yen > 0)) return { ok: true, mode: 'free', yen: 0, short: 0, bondOk: false, bondAvail, subExtra: 0, subTotal: coinCost };
  const cs = canSpend(G, yen);
  if (cs.ok) return { ok: true, mode: 'yen', yen, short: 0, bondOk: false, bondAvail, subExtra, subTotal };
  const blocked = !!(G.rebuild || (G.debt || 0) > 0 || G.loanUntil > G.t || !(G.yen >= 0));
  const short = Math.ceil(Math.max(0, yen - Math.max(0, G.yen || 0)));
  const bondAdd = Math.round(short * DEBT_INTEREST);
  const bondOk = !blocked && short > 0 && left + bondAdd <= lim;
  const bondWhy = blocked ? cs.why : `社債の上限（${fmtYen(roundYen(lim))}）を超える（残り枠 ${fmtYen(roundYen(bondAvail))}）`;
  return { ok: false, mode: 'short', why: cs.why, blocked, yen, short, bondOk, bondWhy, bondLimit: lim, bondLeft: left, bondAvail, bondAdd, subExtra, subTotal };
}
export function issueBond(G, lc, borrow, what = '建設') {
  const amt = Math.ceil(Number(borrow) || 0);
  if (!(amt > 0)) return { ok: false, why: '借入額が正しくない' };
  if (G.rebuild || (G.debt || 0) > 0 || G.loanUntil > G.t || !(G.yen >= 0)) {
    return { ok: false, why: canSpend(G, amt).why };
  }
  const lim = bondLimit(G, lc);
  const left = bondLeft(G);
  const total = Math.round(amt * DEBT_INTEREST);
  if (left + total > lim) {
    return { ok: false, why: `社債の上限（${fmtYen(roundYen(lim))}）を超える` };
  }
  const perDay = total / YEAR_DAYS;
  G.bond = G.bond && typeof G.bond === 'object' ? G.bond : { items: [], left: 0 };
  if (!Array.isArray(G.bond.items)) G.bond.items = [];
  G.bond.items.push({ t: G.t, amount: amt, left: total, perDay, what });
  G.bond.left = bondLeft(G);
  G.yen += amt;
  return { ok: true, borrow: amt, total, perDay, left: G.bond.left };
}
export function payBuildYen(G, lc, yen, what, payMode = 'yen') {
  if (!(yen > 0) || payMode === 'sub') return { ok: true, yenSpent: 0, borrowed: 0 };
  if (payMode === 'yen') {
    const cs = canSpend(G, yen);
    if (!cs.ok) return cs;
    spend(G, yen, what);
    return { ok: true, yenSpent: yen, borrowed: 0 };
  }
  if (payMode === 'bond') {
    const cash = Math.max(0, G.yen || 0);
    if (cash >= yen) {
      spend(G, yen, what);
      return { ok: true, yenSpent: yen, borrowed: 0 };
    }
    const short = Math.ceil(yen - cash);
    const b = issueBond(G, lc, short, what);
    if (!b.ok) return b;
    spend(G, yen, what);
    return { ok: true, yenSpent: yen, borrowed: short, bond: b };
  }
  return { ok: false, why: '払い方が正しくない' };
}
export function payBonds(G) {
  const items = G?.bond?.items;
  if (!Array.isArray(items) || !items.length) {
    if (G?.bond) G.bond.left = 0;
    return 0;
  }
  let paid = 0;
  const remain = [];
  for (const b of items) {
    if (!(b?.left > 1e-6)) continue;
    const d = Math.min(b.left, b.perDay > 0 ? b.perDay : b.left);
    b.left -= d;
    paid += d;
    if (b.left > 1e-6) remain.push(b);
  }
  G.bond.items = remain;
  G.bond.left = bondLeft(G);
  if (paid > 0) {
    G.yen -= paid;
    G.acc.loan = (G.acc.loan || 0) + paid;
    G.yr.profit -= paid;
    (G.econCur ||= newEconDay()).loan += paid;
  }
  return paid;
}
// 研究開発：性能のキーごとに段 0〜5。実際の性能＝学習で決まる性能 ×（1 ＋ 0.04 × 段）（1 を超えない）。学習の定着が 0 なら上がらない
// 1段にゲームの 7 日。同時に1つ。段 n の費用は段 1 の 2^(n−1) 倍。系統ごと（史実と自由は別、新しい島では 0 から）
export const RD_STEP = 0.04, RD_MAX = 5, RD_DAYS = 7;
export const RD_KEYS = {
  dc: { era: 1, what: '直流の発電所の故障・建設の時間' },
  gen: { era: 2, what: '交流発電機の故障' },
  coal: { era: 2, what: '石炭火力の熱効率・故障・建設の時間' },
  hydro: { era: 2, what: '水力の故障・建設の時間' },
  line: { era: 2, what: '送電線の事故・建設の時間' },
  dist: { era: 2, what: '配電線（3.3 kV）の事故・建設の時間' },
  tr: { era: 2, what: '変圧器の故障・建設の時間' },
  conv: { era: 2, what: '電鉄用変換所の効率・故障・建設の時間' },
  fc: { era: 6, what: '周波数変換所の故障・建設の時間' },
  cable: { era: 6, what: '海底ケーブルの事故・建設の時間' },
  hvdc: { era: 7, what: '直流送電（交直変換所）の故障・建設の時間' },
  freq: { era: 2, what: '需要の読み違い（周波数の乱れ）' },
  econ: { era: 2, what: '燃料の値段' },
  prot: { era: 2, what: '事故で止まる時間' },
};
export const rdLevel = (G, k) => G?.rd?.lv?.[k] || 0;
export function perfNow(G, lc, k) {
  const b = lc.perf[k] || 0;
  return Math.min(1, b * (1 + RD_STEP * rdLevel(G, k)));
}
export const rdKeys = (G) => Object.keys(RD_KEYS).filter((k) => RD_KEYS[k].era <= G.era);
export const rdCost = (G, k) => roundYen(spendBase(G) * 14 * 2 ** rdLevel(G, k));
export function quoteResearch(G, k) {
  if (!RD_KEYS[k] || RD_KEYS[k].era > (G?.era || 1)) return { ok: false, why: 'まだ研究できない' };
  if (rdLevel(G, k) >= RD_MAX) return { ok: false, why: `最高の段（${RD_MAX}）` };
  const doing = rdDoingList(G);
  if (doing.some((d) => (!d.kind || d.kind === 'perf') && d.key === k)) {
    return { ok: false, why: `${GATE_NAMES[k]}を研究中`, cost: rdCost(G, k) };
  }
  const cost = rdCost(G, k); // 枠がいっぱいのときも費用は出す（1.68.0。ないと画面が「NaN 円」になった）
  if (researchSlotsFree(G) <= 0) return { ok: false, why: slotFullWhy(G), cost };
  const c = canSpend(G, cost);
  return c.ok ? { ok: true, cost, days: RD_DAYS } : { ...c, cost };
}
export function startResearch(G, k) {
  const q = quoteResearch(G, k);
  if (!q.ok) return q;
  spend(G, q.cost, `研究開発：${GATE_NAMES[k]}`);
  const cur = rdDoingList(G);
  G.rd = {
    lv: { ...(G.rd?.lv || {}) },
    done: G.rd?.done || 0,
    last: { ...(G.rd?.last || {}) },
    lastTech: { ...(G.rd?.lastTech || {}) },
    doing: [...cur, { kind: 'perf', key: k, until: G.t + 24 * RD_DAYS, cost: q.cost }],
  };
  note(G, `${GATE_NAMES[k]}の研究開発を始めた（${RD_DAYS}日。${fmtYen(q.cost)}）`);
  return q;
}
export function researchHour(G, lc = null) {
  const list = rdDoingList(G);
  if (!list.length) return;
  const keep = [];
  let changed = false;
  for (const d of list) {
    if (G.t < d.until) { keep.push(d); continue; }
    changed = true;
    if (d.kind === 'tech') {
      const t = techOf(d.id);
      if (t) finishTechRecord(G, t, { lc });
    } else {
      const k = d.key;
      const before = lc ? perfNow(G, lc, k) : null;
      const coalPlant = k === 'coal' && lc ? (G.plants || []).find((p) => PLANTS[p.type]?.coal && !p.idle) : null;
      const beforeFuel = coalPlant ? fuelPrice(G, G.t, coalPlant.site, plantFuel(coalPlant), coalPlant) / plantEff(coalPlant, lc, G) : null;
      (G.rd.lv ||= {})[k] = Math.min(RD_MAX, (G.rd.lv?.[k] || 0) + 1);
      G.rd.done = (G.rd.done || 0) + 1;
      const after = lc ? perfNow(G, lc, k) : null;
      const afterFuel = coalPlant ? fuelPrice(G, G.t, coalPlant.site, plantFuel(coalPlant), coalPlant) / plantEff(coalPlant, lc, G) : null;
      (G.rd.last ||= {})[k] = {
        t: G.t,
        lv: G.rd.lv[k],
        beforePct: before != null ? Math.round(before * 100) : null,
        afterPct: after != null ? Math.round(after * 100) : null,
        ...(beforeFuel != null && afterFuel != null ? { beforeFuel, afterFuel } : {}),
        cost: d.cost || 0,
      };
      note(G, `${GATE_NAMES[k]}の研究開発が終わった（${G.rd.lv[k]}段）`);
      addReport(G, { title: `研究開発：${GATE_NAMES[k]} ${G.rd.lv[k]}段`, what: `${RD_KEYS[k].what}に効く。実際の性能は、学習で決まる性能の ${(1 + RD_STEP * G.rd.lv[k]).toFixed(2)} 倍（1 を超えない。定着した単元が多いほど効く）。`, ok: true });
    }
  }
  if (changed) G.rd.doing = keep;
}
// 町への投資：町ごとに段 0〜3。1段ごとに、その町の申し込みの届きやすさ ×1.3、停電で下がった町の信用が戻る速さ ×1.5。需要の上限（D_max）は変わらない
export const INVEST_MAX = 3, INVEST_APP = 1.3, INVEST_REP = 1.5;
export const investLevel = (G, id) => G?.invest?.[id] || 0;
export const investK = (G, id, k) => k ** investLevel(G, id);
const INVEST_DAYS = { 1: 10, 2: 14, 3: 21 }; // 町の大きさ（小・中・大）ごとの1段の値段（日分）
export const investCost = (G, id) => roundYen(spendBase(G) * INVEST_DAYS[nodeOf(G, id)?.size || 2] * (investLevel(G, id) + 1));
export function quoteInvest(G, id) {
  const n = nodeOf(G, id);
  if (!n?.town || !townActive(G, n) || !nodeOpen(G, n)) return { ok: false, why: 'まだ開いていない町' };
  if (investLevel(G, id) >= INVEST_MAX) return { ok: false, why: `最高の段（${INVEST_MAX}）` };
  const cost = investCost(G, id);
  const c = canSpend(G, cost);
  return c.ok ? { ok: true, cost } : { ...c, cost };
}
export function invest(G, id) {
  const q = quoteInvest(G, id);
  if (!q.ok) return q;
  spend(G, q.cost, `町への投資：${nodeOf(G, id).name}`);
  G.invest = { ...(G.invest || {}), [id]: investLevel(G, id) + 1 };
  note(G, `${nodeOf(G, id).name}に投資した（${G.invest[id]}段）`);
  return q;
}
// 記念の建物と景色：見た目だけ（性能・需要は変えない）。時代に合うもの。1つの町に3つまで。撤去もできる（収益は戻らない）
export const DECOR = {
  lamps: { name: '電灯の並ぶ通り', era: 1, k: 1 },
  monument: { name: '記念碑', era: 1, k: 0.8 },
  clock: { name: '時計塔', era: 3, k: 1.2 },
  fountain: { name: '公園の噴水', era: 3, k: 1 },
  station: { name: '駅舎', era: 4, k: 1.5 },
  cinema: { name: '電気館（映画館）', era: 4, k: 1.3 },
  // 1.31.0 種類を足す（k は値段の倍率で、賑わいの点にも使う）
  depart: { name: '百貨店', era: 3, k: 1.6, fact: '1914 年（大正 3）、三越の新館に日本で初めてのエスカレーターが付いた' },
  tvtower: { name: 'テレビ塔', era: 5, k: 2.0, fact: '1954 年、名古屋テレビ塔ができた。日本で初めての集約電波鉄塔' },
  neon: { name: 'ネオンの繁華街', era: 6, k: 1.8 },
};
export const DECOR_MAX = 3;
export const decorsOf = (G, id) => G?.decor?.[id] || [];
export const decorCost = (G, kind) => roundYen(spendBase(G) * 21 * DECOR[kind].k);
export function quoteDecor(G, id, kind) {
  const n = nodeOf(G, id);
  if (!DECOR[kind] || DECOR[kind].era > G.era) return { ok: false, why: 'まだ建てられない' };
  if (!n?.town || !townActive(G, n) || !nodeOpen(G, n)) return { ok: false, why: 'まだ開いていない町' };
  if (decorsOf(G, id).length >= DECOR_MAX) return { ok: false, why: `1つの町に${DECOR_MAX}つまで` };
  if (decorsOf(G, id).some((d) => d.kind === kind)) return { ok: false, why: 'もう建っている' };
  const cost = decorCost(G, kind);
  const c = canSpend(G, cost);
  return c.ok ? { ok: true, cost } : { ...c, cost };
}
export function buildDecor(G, id, kind) {
  const q = quoteDecor(G, id, kind);
  if (!q.ok) return q;
  spend(G, q.cost, `記念の建物：${nodeOf(G, id).name}の${DECOR[kind].name}`);
  const d = { id: `D${G.nextId++}`, kind, at: G.t };
  G.decor = { ...(G.decor || {}), [id]: [...decorsOf(G, id), d] };
  G.decorBuilt = (G.decorBuilt || 0) + 1;
  note(G, `${nodeOf(G, id).name}に${DECOR[kind].name}が建った`);
  return { ...q, decor: d };
}
export function removeDecor(G, id, decorId) {
  const before = decorsOf(G, id);
  const left = before.filter((d) => d.id !== decorId);
  if (left.length === before.length) return false;
  G.decor = { ...G.decor, [id]: left };
  if (!left.length) delete G.decor[id];
  return true;
}

// ---- 1.31.0 賑わいの段（町ごと）：受けた需要・停電の少なさ・記念の建物・町への投資の点から段 1〜5。段 2〜5 で売電の単価 ×1.01〜1.04。
// 時間がたっただけでは下がらない（材料はどれも今の状態）
export const BUSTLE_RATE = [0, 0, 0.01, 0.02, 0.03, 0.04]; // 段 → 料金の上がり
export const BUSTLE_DECOR_MAX = 6;
// 記念の建物 1 つの点（値段の倍率 k で差を付ける）
export const decorPts = (kind) => {
  const k = DECOR[kind]?.k ?? 0;
  return k >= 1.75 ? 4 : k >= 1.25 ? 3 : k >= 1 ? 2 : k > 0 ? 1 : 0;
};
export const bustleStageOf = (pts) => (pts >= 11 ? 5 : pts >= 8 ? 4 : pts >= 5 ? 3 : pts >= 2 ? 2 : 1);
export const bustleDemPts = (ratio) => (!(ratio >= 0.5) ? 0 : ratio < 1 ? 1 : ratio < 2 ? 2 : 3);
export const bustleRepPts = (rep) => (rep >= 0.95 ? 2 : rep >= 0.8 ? 1 : 0);
// 町ごとの契約 kW（需要の大きさ）と、電気の届いている町の平均
function townKwMap(G) {
  const m = new Map();
  for (const ld of G?.loads || []) m.set(ld.town, (m.get(ld.town) || 0) + (ld.kw || 0));
  return m;
}
function litAvgKw(G, m) {
  let sum = 0, n = 0;
  for (const [town, kw] of m) {
    if (G?.litTowns?.[town] == null || !(kw > 0)) continue;
    sum += kw;
    n++;
  }
  return n ? sum / n : 0;
}
function bustleWith(G, id, kwMap, avg, lit = null, ugs = null) {
  const ratio = avg > 0 ? (kwMap.get(id) || 0) / avg : 0;
  const dem = bustleDemPts(ratio);
  const rep = bustleRepPts(G?.rep?.[id] ?? 1);
  const decor = Math.min(BUSTLE_DECOR_MAX, decorsOf(G, id).reduce((a, d) => a + decorPts(d.kind), 0));
  const inv = Math.min(INVEST_MAX, investLevel(G, id));
  const ug = (ugs || ugTowns(G)).has(id) ? UG_BUSTLE : 0; // 1.61.0 町に入る 66 kV 以上の線が、どれも町の側で地中
  const light = (lit || lightTowns(G)).has(id) ? 1 : 0; // 1.32.0 照明の相談で納めた型番がその町の電灯に入っている
  const pts = dem + rep + decor + inv + light + ug;
  const stage = bustleStageOf(pts);
  return { pts, stage, dem, rep, decor, inv, light, ug, ratio, rateUp: BUSTLE_RATE[stage] };
}
export function bustleOf(G, id) {
  const m = townKwMap(G);
  return bustleWith(G, id, m, litAvgKw(G, m));
}
// すべての町（需要のある町・記念の建物のある町）の賑わい。1 時間の計算で 1 回だけ作る
export function bustleAll(G) {
  const m = townKwMap(G);
  const avg = litAvgKw(G, m);
  const out = new Map();
  const lit = lightTowns(G), ugs = ugTowns(G);
  for (const id of new Set([...m.keys(), ...Object.keys(G?.decor || {})])) out.set(id, bustleWith(G, id, m, avg, lit, ugs));
  return out;
}
export const bustleRateK = (b) => 1 + (b?.rateUp || 0);

// ---- 1.10.2 収支のまとめ・赤字の知らせ・経営再建の見込み（5章） ----
const ECON_SUM_KEYS = ['gen', 'served', 'lineLoss', 'subLoss', 'waste', 'pump', 'pumpedGen', 'batIn', 'batOut', 'rev', 'fuel', 'maint', 'repair', 'loan', 'reward', 'edSave', 'hydroSave', 'spill', 'startCost', 'starts', 'ucSave', 'dssOff', 'dssCost', 'surplus', 'surplusKwh', 'surplusSpill'];
// 直近 7 日の1日あたり（mode '7d'）または昨日（'1d'）。記録がまだない古い保存データでも安全に返す
export function econSummary(G, mode = '7d') {
  const days = G?.econDays || [];
  let list = mode === '1d' ? days.slice(-1) : days.slice(-7);
  let partial = false;
  if (!list.length && G?.econCur?.h > 0) (list = [G.econCur]), (partial = true);
  const n = list.length;
  const out = { days: partial ? 0 : n, partial, hours: list.reduce((a, d) => a + (d.h || 0), 0), gen: 0, served: 0, lineLoss: 0, subLoss: 0, waste: 0, pump: 0, pumpedGen: 0, batIn: 0, batOut: 0, other: 0, rev: 0, fuel: 0, maint: 0, repair: 0, loan: 0, reward: 0, edSave: 0, hydroSave: 0, spill: 0, startCost: 0, starts: 0, ucSave: 0, dssOff: 0, dssCost: 0, surplus: 0, surplusKwh: 0, surplusSpill: 0, expense: 0, net: 0, revPerKwh: 0, fuelPerKwh: 0, plants: {} };
  if (!n) return out;
  for (const d of list) {
    for (const k of ECON_SUM_KEYS) out[k] += d[k] || 0;
    for (const [pid, pv] of Object.entries(d.plants || {})) {
      const t = (out.plants[pid] ||= { gen: 0, fuel: 0, waste: 0, startCost: 0, starts: 0, sold: 0 });
      t.gen += pv.gen || 0;
      t.fuel += pv.fuel || 0;
      t.waste += pv.waste || 0;
      t.startCost += pv.startCost || 0;
      t.starts += pv.starts || 0;
    }
  }
  const div = partial ? 1 : n;
  for (const k of ECON_SUM_KEYS) out[k] /= div;
  out.other = Math.max(0, out.gen - out.served - out.lineLoss - out.subLoss - out.waste - out.pump - out.batIn - out.surplusKwh);
  out.expense = out.fuel + out.maint + out.repair + out.loan;
  out.net = out.rev + out.surplus - out.expense; // ご褒美を除く。1.53.0 余った電気の売り上げは入れる
  out.revPerKwh = out.served > 1e-6 ? out.rev / out.served : 0;
  out.fuelPerKwh = out.served > 1e-6 ? out.fuel / out.served : 0;
  const soldRatio = out.gen > 1e-6 ? Math.min(1, out.served / out.gen) : 0;
  for (const t of Object.values(out.plants)) {
    t.gen /= div;
    t.fuel /= div;
    t.waste /= div;
    t.startCost /= div;
    t.starts /= div;
    t.sold = t.gen * soldRatio;
  }
  return out;
}
// 記録のない古い保存データ向け：現在の系統の写しを 24 時間回して 1 日の収支を見積もる（元の系統は変えない）
export function econEstimate(G, lc) {
  const s = econSummary(G, '7d');
  if (s.days > 0 || s.hours >= 24) return s;
  if (!lc) return s;
  const c = structuredClone(G);
  c.reports = [];
  c.hist = [];
  c.econCur = newEconDay();
  c.econDays = [];
  for (let i = 0; i < 24; i++) step(c, lc);
  // 24 時間の途中で 0 時をまたぐと econDays と econCur に分かれるので合算して 1 日分にする
  const merged = newEconDay();
  for (const d of [...c.econDays, c.econCur]) {
    if (!d?.h) continue;
    merged.h += d.h;
    for (const k of ECON_SUM_KEYS) merged[k] = (merged[k] || 0) + (d[k] || 0);
    for (const [pid, pv] of Object.entries(d.plants || {})) {
      const t = (merged.plants[pid] ||= { gen: 0, fuel: 0, waste: 0 });
      t.gen += pv.gen || 0;
      t.fuel += pv.fuel || 0;
      t.waste += pv.waste || 0;
    }
  }
  const out = econSummary({ econDays: [merged], econCur: newEconDay() }, '1d');
  out.estimated = true;
  return out;
}
// 5.3・1.12.1 赤字の知らせ：直近7日の差し引き（ご褒美を除く）がマイナスになったとき報告書。続いている間は7日ごとに1回
export const DEFICIT_ALERT_DAYS = 7;
// その網で売っている需要の加重平均料金（円/kWh。その時代の季節・値下げ競争込み）
function netAvgRate(G, net, s) {
  if (net) {
    const nodeSet = new Set(net.nodes);
    const sn = seasonOf(G.t);
    let sumW = 0, sumRateW = 0;
    for (const ld of G.loads) {
      if (!nodeSet.has(ld.town)) continue;
      if (net.dc && ld.type === 'tram') continue;
      const D = LOADS[ld.type];
      if (!D) continue;
      const sK = D.season ? D.season[sn] : sn === 3 ? D.winter : 1;
      const w = ld.kw * D.shape.reduce((a, b) => a + b, 0) * sK;
      sumW += w;
      sumRateW += w * D.rate;
      if (G.night && ld.type === 'home') (sumW += ld.kw * nightDayKwh(G)), (sumRateW += ld.kw * nightDayKwh(G) * nightYen(G)); // 1.59.0 温水器の分
      if (ld.hot) (sumW += ld.kw * ld.hot.r), (sumRateW += ld.kw * ld.hot.r * hotRate(ld)); // 1.55.0 湯の分（契約 1 kW に 1 日 1.0 kWh × r）
    }
    if (sumW > 0) {
      const war = evOn(G, 'priceWar', G.t) ? 0.8 : 1;
      return (sumRateW / sumW) * war;
    }
  }
  return s?.revPerKwh > 0 ? s.revPerKwh : null;
}
// 1.12.1 燃料費が最大の支出で、売れた 1 kWh あたりの燃料費が網の平均料金を上回る発電所があるときのアドバイス
export function deficitAdvice(G, lc = null, s = null) {
  s ||= econSummary(G, '7d');
  const top = Math.max(s.fuel || 0, s.maint || 0, s.repair || 0, s.loan || 0);
  if (!(s.fuel > 0 && s.fuel >= top - 1e-6)) return { text: '', units: [], plants: [], dc: false };
  const dcNetOf = new Map(), acNetOf = new Map();
  for (const net of networks(G, G.t, true)) for (const n of net.nodes) dcNetOf.set(n, net);
  for (const net of networks(G, G.t, false)) for (const n of net.nodes) acNetOf.set(n, net);
  const bad = [];
  for (const p of G.plants) {
    if (!P(p)?.coal) continue;
    const ps = s.plants?.[p.id];
    if (!ps || !(ps.fuel > 0 && ps.gen > 1e-6)) continue;
    const net = (P(p).ac ? acNetOf : dcNetOf).get(p.site);
    const avgRate = netAvgRate(G, net, s);
    if (!(avgRate > 0)) continue;
    const costPerKwh = ps.sold > 1e-6 ? ps.fuel / ps.sold : Infinity;
    if (costPerKwh > avgRate) bad.push(p);
  }
  if (!bad.length) return { text: '', units: [], plants: [], dc: false };
  const dc = bad.some((p) => !P(p).ac);
  const text = dc
    ? '直流の火力は、売るほど損をしているかもしれない。運転のパネルの燃料費（円/kWh）と料金を比べてみよう'
    : '売るほど損をしている発電所があるかもしれない。運転のパネルの燃料費（円/kWh）と料金を比べてみよう';
  const tab = lc?.tables || gridTables(null);
  const units = [];
  for (const p of bad) {
    const pk = P(p).perf;
    for (const u of tab.perf?.[pk] || PERF[pk] || []) if (!units.includes(u)) units.push(u);
  }
  return { text, units, plants: bad.map((p) => p.id), dc };
}
export function checkDeficit(G, lc = null) {
  const days = G.econDays || [];
  if (days.length < 7) return;
  const s = econSummary(G, '7d');
  if (s.net < -0.5) {
    if (G.deficitAlerted && G.deficitAlertAt != null && G.t - G.deficitAlertAt < DEFICIT_ALERT_DAYS * 24) return;
    G.deficitAlerted = true;
    G.deficitAlertAt = G.t;
    const parts = [['燃料費', s.fuel], ['保守費', s.maint], ['修理費', s.repair], ['借入れの返済', s.loan]].sort((a, b) => b[1] - a[1]);
    const [topName, topVal] = parts[0];
    const pct = s.rev > 1e-6 ? `（売電の ${Math.round((topVal / s.rev) * 100)}%）` : '';
    const adv = deficitAdvice(G, lc, s);
    addReport(G, {
      title: 'この7日は赤字',
      what: `この7日は赤字（1日あたり −${fmtYen(-s.net)}）。いちばん大きい支出：${topName}${pct}。${adv.text ? ` ${adv.text}。` : ''}`,
      units: adv.units,
      goSupply: true,
    });
  } else {
    G.deficitAlerted = false;
    G.deficitAlertAt = null;
  }
}
// 5.3 経営再建の報告書の「理由」を、そのときの内訳にする
export function rebuildWhy(G, lc = null) {
  const s = econEstimate(G, lc);
  if (!(s.rev > 0 || s.expense > 0)) return '燃料費・修理費が収入を上回った';
  const items = [];
  if (s.rev > 1e-6 && s.fuel > 0) items.push(`燃料費が売電の ${Math.round((s.fuel / s.rev) * 100)}%`);
  if (s.gen > 1e-6 && s.lineLoss + s.waste > 0) items.push(`損失と捨てた分が発電の ${Math.round(((s.lineLoss + s.waste) / s.gen) * 100)}%`);
  if (s.rev > 1e-6 && s.maint > 0.1 * s.rev) items.push(`保守費が売電の ${Math.round((s.maint / s.rev) * 100)}%`);
  if (s.repair > 0 && s.repair >= 0.1 * Math.max(s.rev, 1)) items.push(`修理費 ${Math.round(s.repair).toLocaleString('ja-JP')}円/日`);
  if (s.loan > 0) items.push(`返済 ${Math.round(s.loan).toLocaleString('ja-JP')}円/日`);
  return items.length ? items.join('・') : '燃料費・修理費が収入を上回った';
}
// 5.4 経営再建の画面の借入れの見込み
export function loanForecast(G, lc = null) {
  const s = econEstimate(G, lc);
  const borrow = Math.max(0, -G.yen);
  const added = Math.round(borrow * DEBT_INTEREST);
  const totalDebt = (G.debt || 0) + added;
  const baseNet = s.rev + (s.surplus || 0) - s.fuel - s.maint - s.repair; // 返済を除いた1日収支
  const repayDay = s.rev * DEBT_RATE;
  const repayNet = baseNet - repayDay - bondPerDay(G);
  const payDays = repayDay > 1e-6 ? Math.ceil(totalDebt / repayDay) : null;
  const cantFinish = totalDebt > 0 && (repayNet < -0.5 && (payDays == null || payDays > 3 || baseNet < -0.5));
  const againDays = cantFinish ? 3 : null;
  return { summary: s, borrow, added, totalDebt, curNet: s.net, baseNet, repayDay, repayNet, payDays, cantFinish, againDays };
}

// ---- 経営再建・新しい島（設計 10章） ----
// 1.10.2 借入れ：借りる額＝そのときのマイナスの額。残り（G.debt）に 1.1 倍を足し、残りが 0 になるまで収入の 20% を返す
export function rebuildLoan(G) {
  const borrow = Math.max(0, -G.yen);
  const added = Math.round(borrow * DEBT_INTEREST);
  G.yen = Math.max(G.yen, 0);
  G.debt = (G.debt || 0) + added;
  G.rebuild = false;
  G.negHours = 0;
  return { borrow, added, debt: G.debt };
}
export function rebuildSell(G, items) {
  let back = 0;
  for (const [kind, id] of items) back += removeAsset(G, kind, id);
  if (G.yen >= 0) (G.rebuild = false), (G.negHours = 0);
  return back;
}
// 新しい島：明治の小さな島からやり直す。性能の上乗せ・前の島の記録は残す（時代と設計図は学習の記録から決まる）
// 1.6.0：「別の地方から始める」＝terrain 'japan' と始める町（start）。古い島の地形も選べる（開発者モード）
export function newIsland(G, terrain, nowMs, seed = (G.seed * 31 + 7) | 0, start = null) {
  const past = [...(G.past || []), { islandNo: G.islandNo, terrain: G.terrain, start: G.start || null, hours: G.t, years: G.years, best: G.best, last: G.yr, peak: G.loads.reduce((a, l) => a + l.kw, 0) }].slice(-10);
  const g = newGrid(seed, nowMs, { terrain, start, islandNo: G.islandNo + 1, perfMax: G.perfMax, past, mode: modeOf(G) }); // 1.8.0：今のモードの系統だけをやり直す
  if (G.noMissions) g.noMissions = true; // デモ・練習の東京はミッションを出さない
  return g;
}
// 系統の名前（経営のパネル・開発者モード）：日本列島は始めた町、古い島は地形
export function placeName(G) {
  if (isJapan(G)) return `日本列島（${J.startOf(startId(G))?.label || nodeOf(G, startId(G))?.name || ''}から）`;
  return TERRAINS[G.terrain]?.name || '';
}

// 画面用：いまの需給のまとめ
export function overview(G, lc) {
  const t = G.t;
  const ready = G.plants.filter((p) => plantReady(p, t));
  const firm = ready.filter((p) => !isInv(p.type)); // 1.54.0 供給力に太陽光・風力は数えない（ピークに出せるとは限らない）
  const day = Array.from({ length: 24 }, (_, h) => [...townForecast(G, t + h).values()].reduce((a, b) => a + b, 0));
  const cap = firm.reduce((a, p) => a + capNow(G, p, t), 0) + bessFirm(ready.filter((p) => p.type === 'bess'), day); // 1.56.0 蓄電池は、山を削れる分だけ
  const peak = Math.max(...day, 0);
  const biggest = Math.max(0, ...firm.map((p) => unitKwOf(p)));
  const accepted = G.loads.reduce((a, l) => a + l.kw, 0);
  return { cap, peak, biggest, accepted, pending: G.apps.reduce((a, l) => a + l.kw, 0), dmax: gridDmax(G, lc), reserveKw: G.reserve * peak };
}

// 1.20.0 N-1 予備力の判定（cap - biggest と peak を比べる）
export function n1Summary(o) {
  const n1Cap = Math.max(0, (o.cap || 0) - (o.biggest || 0));
  const peak = o.peak || 0;
  const margin = (o.cap || 0) - peak;
  const diff = n1Cap - peak;
  const ok = diff >= -1e-9;
  return { n1Cap, margin, diff, ok, shortfall: Math.max(0, -diff), surplus: Math.max(0, diff) };
}

// 1.14.3 事故の対処直後の残り停止時間（時間）
export function incidentDownHours(G, inc) {
  if (!inc) return 0;
  if (inc.key === 'catenary') return Math.max(0, Math.round((G.tramDown?.[inc.town] || 0) - G.t));
  const x = targetOf(G, inc);
  if (!x) return 0;
  if (inc.line && !inc.plant) {
    if (x.downUntil > G.t) return Math.max(0, Math.round(x.downUntil - G.t));
    if (inc.cDownId) {
      const item = (x.cDown || []).find((d) => d.id === inc.cDownId);
      if (item && item.until > G.t) return Math.max(0, Math.round(item.until - G.t));
    }
    if (inc.circuit && x.c1Until > G.t) return Math.max(0, Math.round(x.c1Until - G.t));
    return Math.max(0, Math.round(lineDownUntil(x, G.t) - G.t));
  }
  return Math.max(0, Math.round((x.downUntil || 0) - G.t));
}
// 1.14.3 発電所の最低出力がいまの需要の上限を上回るか
export function minOverDmax(type, kw, dmax, min = PLANTS[type]?.min) {
  const D = PLANTS[type];
  if (!D || !(min > 0) || !(kw > 0) || !(dmax > 0)) return null;
  const minKw = kw * min;
  return minKw > dmax + 1e-6 ? { minKw, dmax } : null;
}
// 1.14.3 史実モード（E2〜）で電鉄の史実の町（まだ申し込みが来ていない・開いている町）への案内
export function tramHintText(G, townId) {
  if (!isJapan(G) || modeOf(G) !== 'history' || (G.era || 1) < 2) return '';
  const idx = J.TRAM_HISTORY.findIndex((x) => x.town === townId);
  if (idx < 0) return '';
  if ((G.tramDone || []).includes(idx) || (G.apps || []).some((a) => a.tramHist === idx)) return '';
  const n = nodeOf(G, townId);
  if (!n || !nodeOpen(G, n)) return '';
  const tf = J.TRAM_HISTORY[idx];
  return tf.conf === true
    ? `史実では ${tf.year}年にこの町で路面電車が開業した。電気が届くと、電鉄の申し込みが来る`
    : '史実で早くに路面電車が走った町。電気が届くと、電鉄の申し込みが来る';
}
export function eraTramHint(G) {
  if (!isJapan(G) || modeOf(G) !== 'history' || (G.era || 1) < 2) return '';
  const start = startId(G);
  const list = J.TRAM_HISTORY
    .map((x) => nodeOf(G, x.town))
    .filter((n) => n && nodeOpen(G, n))
    .sort((a, b) => distKm(G, start, a.id) - distKm(G, start, b.id))
    .slice(0, 3);
  if (!list.length) return '';
  return `電鉄の申し込みは、電気の届いている ${list.map((n) => n.name).join('・')} などから来る（史実で早くに路面電車が走った町）`;
}
