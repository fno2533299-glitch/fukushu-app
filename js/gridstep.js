// 動く系統の計算（1.14.5 で grid.js から分けた）：1刻み（ゲームの1時間）進める
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う

import { vvTick } from './gridvv.js';
import { unitKwOf } from './gridcc.js';
import * as J from './gridjapan.js';
import {
  AC_GRACE_H, AC_NET_CUT_H, AC_VCUT_HOLD_H, AC_VCUT_RESTORE_V, acGraceLeft, CONVS, DEBT_RATE, ERAS, FCS, GATES, HOUR_MS, hvdcName, hydroHeadOf, isJapan, lineCapAt, lineKv, LOADS, MAX_CATCHUP, MONTH_DAYS, newAcc, newEconDay, nodeOf, nodesOf,
  nucInspDays, OLTC_DAY_LIMIT, openEra, optOn, plantFuel, plantMin, PLANTS, PUMPED_HOURS, rnd, seasonOf, SEASONS, shuntActiveAt, shuntMvar, SUB_INRUSH_RATE, SUB_TAPS, TURBINES, YEAR_DAYS, yearOf,
} from './griddata.js';
import {
  DROOP, evOn, explainStep, FREQ, fuelPrice, lineCircuits, lineVEnd, lineVEndS, loadKw, nodeIdOf, nucInspecting, P, plantEff, plantReady, pondMax, pondRaw, pumpedEff, RESTRICT_TYPES,
  restrictOn, solve, spillNow, splitSites, subVarActive, townVNode, townVNodeS,
} from './gridnet.js';
import {
  addReport, daily, failures, fmtKw, hzCheck, hzConvHour, INCIDENTS, incWhy, lineName, litPathLines, migrateApps121, missionHour, missionsOn,
  newMissions, note, oosDisturb, raise,
} from './gridevents.js';
import { bustleAll, bustleRateK, deficitAdvice, econEstimate, finishDualHz, finishUpgradeLines, INVEST_REP, investK, perfNow, rebuildWhy, researchHour, tapWatchTown } from './gridbuild.js';
import { ctrlFinish, ctrlHour, ctrlLinked5, ctrlReach, ctrlStage } from './gridctrl.js';
import { dssOn, evalOrderHourFuel, plantFuelCost, recordEconStep, runChgStep } from './gridecon.js';
import { DR_DISC, drAbleKw, drOn, expireMachAsks, recordDrHour } from './gridconsult.js';
import { surplusHour } from './gridcell.js';
import { hotKw, hotRate } from './gridhot.js';
import { growNight, nightKw, nightYen } from './gridnight.js';
import { trackConvCap } from './gridtrain.js';
import { labName, tryAdvanceEra } from './gridtech.js';
import { vsGenK } from './gridvs.js'; // 1.83.0
import { bessWorkHour, finishPlantMods, finishTurbSwaps, geoHour } from './gridmod.js';
import { freqBad, netCutHours, VF, voltIncidents } from './gridincv.js';
import { kvMixCheck, shiftText, spsHour, trackTrips } from './gridloop.js';
import { acFlow, acVarBalance } from './gridac.js';
import { bessHour, bessSum, isInv } from './gridbess.js';
import { INERTIA_UNITS, rocofTxt } from './gridinertia.js';
import { curtailHour, isVre, isWind, roofK } from './gridvre.js';

// ---- 1刻み（ゲームの1時間）進める ----
// 1.42.0 最低出力の余りで周波数が上がったお知らせ（網ごとに 1 日 1 回。同じ日にもっと上がったら書き換える）
function freqUpReport(G, r, t, demOf) {
  const towns = r.net.nodes.filter((n) => nodeOf(G, n)?.town);
  const nk = [...r.net.nodes].sort()[0] || 'net';
  const day = Math.floor(t / 24);
  const big = towns.sort((a, b) => demOf(b) - demOf(a) || (a < b ? -1 : a > b ? 1 : 0))[0];
  const netName = big ? `${nodeOf(G, big).name}などの網` : 'この網';
  const inc = { net: nk, ...(big ? { town: big } : {}), what: `${netName}で、最低出力の余りのため周波数が ＋${r.x.toFixed(2)} Hz になった。` }; // 1.62.0 事故の問題に渡す
  const prev = G.freqUpRep?.[nk];
  if (prev?.d === day && prev.x >= r.x - 1e-9) return inc;
  const hh = ((t % 24) + 24) % 24;
  const f0 = r.hz || G.hz || 50;
  const what = `${hh} 時、${netName}で周波数が ＋${r.x.toFixed(2)} Hz（${(f0 + r.x).toFixed(2)} Hz）になった。最低出力で回っている発電機の余り ${fmtKw(r.waste || 0)} を、系統定数 K ${fmtKw(r.K || 0)}/Hz で受けた（Δf = ΔP ÷ K）。${FREQ.ok} Hz を超えた時間は品質の低下（料金 ×0.95）。`;
  const old = prev?.d === day ? (G.reports || []).find((x) => x.freqUpNet === nk && Math.floor(x.t / 24) === day) : null;
  if (old) Object.assign(old, { what, t });
  else addReport(G, { title: '最低出力の余りで周波数が上がった', what, why: '最低出力の余り', freqUpNet: nk, units: INCIDENTS.freqUp.units });
  const keep = {};
  for (const [k, v] of Object.entries(G.freqUpRep || {})) if (v.d >= day - 1) keep[k] = v;
  keep[nk] = { d: day, x: r.x };
  G.freqUpRep = keep;
  return inc;
}

// 1.43.0 負荷時タップ切換器（OLTC）の毎時 1 段調整と、指令所 段 6（VQC）の毎時自動制御（交流潮流を解く直前に呼ぶ）
// 1.44.0 VQC：網のいちばん高い町が 1.05 超ならリアクトルを切らない・崩壊中の制御／OLTC：1 日 12 段上限
function vqcOltcHour(G, lc, t, reach, stg6, sol) {
  const day = Math.floor(t / 24);
  const h = ((t % 24) + 24) % 24;
  const isDay = h >= 8 && h < 20;
  const prevTowns = G.acLast?.t === t - 1 ? G.acLast.towns : null;
  const prevNets = G.acLast?.t === t - 1 ? G.acLast.nets : null;
  // 1.44.0 今の網ごと：前の 1 時間のいちばん高い町（1.05 超ならリアクトルを切らない）と前の網の崩壊状態
  const townNet = new Map();
  if (prevTowns && sol?.results) {
    for (const r of sol.results) {
      if (r.net.dc || !r.net.edges.length) continue;
      const nk = r.net.nodes.slice().sort()[0] || r.net.plants[0]?.id || 'net';
      const prevNet = prevNets?.[nk] || null;
      let netMax = null;
      for (const n of r.net.nodes) {
        if (!nodeOf(G, n)?.town) continue;
        const pt = prevTowns[n];
        if (pt && pt.v != null && (!pt.collapse || pt.why === 'high')) {
          if (!netMax || pt.v > netMax.v) netMax = { town: n, v: pt.v };
        }
      }
      const info = { netMax, prevNet };
      for (const n of r.net.nodes) if (nodeOf(G, n)?.town) townNet.set(n, info);
    }
  }
  if (G.ctrl && G.ctrl.vqcDay !== day) {
    G.ctrl.vqcDay = day;
    G.ctrl.vqcMoves = 0;
  }
  const waitH = stg6 && perfNow(G, lc, 'vqc') >= 0.5 ? 1 : 2;
  for (const s of G.subs || []) {
    if (s.vqcHold) delete s.vqcHold;
    const ready = !(s.readyAt > t) && !(s.downUntil > t);
    const vqcOn = stg6 && ready && ctrlLinked5(G, 'sub', s, reach);
    const vd = s.varDev;
    if (vqcOn) {
      const tv = prevTowns?.[s.town];
      const ni = townNet.get(s.town);
      const isLowCol = !!(tv?.collapse ? tv.why === 'low' : ni?.prevNet?.collapse && ni.prevNet.why === 'low');
      const isHighCol = !!(tv?.collapse ? tv.why === 'high' : ni?.prevNet?.collapse && ni.prevNet.why === 'high');
      const vHigh = isHighCol || (tv && !tv.collapse && tv.v != null && tv.v > 1.03);
      const vLow = !vHigh && (isLowCol || (tv && !tv.collapse && tv.v != null && tv.v < 0.97));
      if (vd && (vHigh || vLow)) {
        const cap = vd.cap && !(vd.cap.readyAt > t) && shuntMvar(s, vd.cap) > 0 ? vd.cap : null;
        const re = vd.re && !(vd.re.readyAt > t) && shuntMvar(s, vd.re) > 0 ? vd.re : null;
        const isOn = (it) => (it.auto != null ? it.auto : shuntActiveAt(it.mode || 'always', t));
        const canSw = (it) => !(it.autoUntil > t);
        let switched = false;
        if (vHigh) {
          if (cap && isOn(cap) && canSw(cap)) (cap.auto = false), (cap.autoUntil = t + waitH), (switched = true);
          else if (re && !isOn(re) && canSw(re)) (re.auto = true), (re.autoUntil = t + waitH), (switched = true);
        } else if (vLow) {
          if (re && isOn(re) && !isLowCol && ni?.netMax && ni.netMax.v > 1.05) {
            s.vqcHold = { t, town: ni.netMax.town, v: ni.netMax.v };
          } else if (re && isOn(re) && canSw(re)) (re.auto = false), (re.autoUntil = t + waitH), (switched = true);
          else if (cap && !isOn(cap) && canSw(cap)) (cap.auto = true), (cap.autoUntil = t + waitH), (switched = true);
        }
        if (switched && G.ctrl) G.ctrl.vqcMoves = (G.ctrl.vqcMoves || 0) + 1;
      }
      if (optOn(s, 'oltc', t)) {
        if (s.tapTargetUser == null) s.tapTargetUser = s.tapTarget ?? 1;
        s.tapTarget = isDay ? 1.01 : 0.99;
      }
    } else {
      if (vd?.cap && vd.cap.auto != null) (delete vd.cap.auto), delete vd.cap.autoUntil;
      if (vd?.re && vd.re.auto != null) (delete vd.re.auto), delete vd.re.autoUntil;
      if (s.tapTargetUser != null) {
        s.tapTarget = s.tapTargetUser;
        delete s.tapTargetUser;
      }
    }
    if (ready && optOn(s, 'oltc', t)) {
      if (s.tapMoves?.day !== day) s.tapMoves = { day, up: 0, down: 0 };
      const moved = (s.tapMoves.up || 0) + (s.tapMoves.down || 0);
      const w = tapWatchTown(G, s.town);
      const tv = prevTowns?.[w];
      if (moved < OLTC_DAY_LIMIT && tv && !tv.collapse && tv.v != null) {
        const target = s.tapTarget ?? 1;
        const cur = s.tap ?? 1;
        let idx = SUB_TAPS.findIndex((x) => Math.abs(x - cur) < 1e-6);
        if (idx < 0) idx = 2;
        if (tv.v < target - 0.02 && idx < SUB_TAPS.length - 1) {
          s.tap = SUB_TAPS[idx + 1];
          s.tapMoves.up++;
        } else if (tv.v > target + 0.02 && idx > 0) {
          s.tap = SUB_TAPS[idx - 1];
          s.tapMoves.down++;
        }
      }
    }
  }
}

export function step(G, lc) {
  const t = G.t;
  if (G.night) growNight(G); // 1.59.0 温水器が広まる
  if ((G.era || 1) >= 7 && G.era7At == null) G.era7At = t; // 1.54.1 開発者モード・デモで現代から始めたとき
  if (t % 24 === 0) daily(G, lc);
  expireMachAsks(G); // 1.18.0 14日過ぎた工場の相談を終了する
  researchHour(G, lc); // 1.8.2 研究開発の完成・1.25.0 技術の研究の完成
  ctrlFinish(G, t, lc); // 1.15.0 給電指令所の建物と段の完成
  hzConvHour(G); // 1.10.0 周波数をそろえる工事の完成（hzCheck より前に）
  // 運転開始（建設が終わった）：交流の発電機は並列投入、変圧器の2台目は並行運転
  for (const p of G.plants) {
    if (p.done || p.readyAt > t) continue;
    p.done = true;
    note(G, `${nodeOf(G, p.site).name}の${P(p).short}（${fmtKw(p.kw)}）が運転を始めた`);
    if (P(p).ac && !isInv(p.type)) raise(G, lc, 'parallelIn', { plant: p.id, what: `${nodeOf(G, p.site).name}の${P(p).short}（${fmtKw(p.kw)}）を、系統に並列投入する。`, cool: 1 });
  }
  // 1.12.0 原子力の定期検査：選んだ季節の最初の 84 日間停止（修理費なし）
  for (const p of G.plants) {
    if (p.type !== 'nuclear' || p.readyAt > t) continue;
    if (nucInspecting(p, t) && p.inspectYr !== yearOf(t)) {
      p.inspectYr = yearOf(t);
      p.on = false;
      p.onAt = null;
      p.offAt = null;
      const sn = SEASONS[p.inspectSeason ?? 0];
      note(G, `${nodeOf(G, p.site).name}の原子力が定期検査に入った（${nucInspDays(p)}日間）`);
      addReport(G, {
        title: '原子力発電所の定期検査',
        what: `${nodeOf(G, p.site).name}の原子力発電所（${fmtKw(p.kw)}）が${sn}の定期検査に入った（${nucInspDays(p)}日間停止、修理費はかからない）。検査の時期は発電所の詳細から変えられる。`,
        units: ['generation-U09', 'denken3-denryoku-U03'],
      });
    }
  }
  vvTick(G);
  for (const s of G.subs) {
    let energized = false;
    if (!s.done && s.readyAt <= t) {
      s.done = true;
      energized = true;
      if (G.subs.filter((x) => x.town === s.town && x.done).length >= 2) raise(G, lc, 'trParallel', { sub: s.id, what: `${nodeOf(G, s.town).name}の変電所で、2台目の変圧器の並行運転を始める。`, cool: 1 });
    } else if (s.done && s.reEnergize && s.downUntil <= t) {
      s.reEnergize = false;
      energized = true;
    }
    // 1.23.0 電磁形の比率差動リレーだけは、電圧をかけた時にまれ（5%）に励磁突入電流で誤って切れる（1時間・静止形で防げる）
    if (energized && optOn(s, 'diff', t) && !optOn(s, 'staticRelay', t) && rnd(G) < SUB_INRUSH_RATE) {
      s.downUntil = Math.max(s.downUntil || 0, t + 1);
      s.downWhy = '励磁突入電流';
      const name = `${nodeOf(G, s.town).name}の変電所`;
      addReport(G, {
        title: `${name}の変圧器が誤って切れた（励磁突入電流）`,
        what: `${name}の変圧器（${s.mva} MVA）に電圧をかけた時、電磁形の比率差動リレーが励磁突入電流を内部の故障と取り違えて切ってしまった（1時間停止・修理費なし）。第 2 高調波で見分ける抑制（静止形で付く）があれば防げる。`,
        why: '励磁突入電流の誤動作',
        units: [...new Set([...GATES.prot, ...GATES.tr])],
      });
      note(G, `${name}の変圧器が励磁突入電流で誤って切れた（1時間停止）`);
    }
  }
  for (const c of G.convs || []) if (!c.done && c.readyAt <= t) (c.done = true), note(G, `${nodeOf(G, c.town).name}の${CONVS[c.type].short}（${fmtKw(c.kw)}）が使えるようになった`);
  for (const f of G.fcs || []) if (!f.done && f.readyAt <= t) (f.done = true), note(G, `${nodeOf(G, f.site).name}の${FCS[f.type].short}（${fmtKw(f.kw)}）が使えるようになった`);
  for (const h of G.hvdcs || []) if (!h.done && h.readyAt <= t) (h.done = true), note(G, `${hvdcName(G, h)}（${fmtKw(h.kw)}）が開通した`);
  for (const lb of G.labs || []) if (!lb.done && lb.readyAt <= t) (lb.done = true), note(G, `${nodeOf(G, lb.site).name}の${labName(G.era)}が完成した（研究の枠 +1）`);
  for (const l of G.lines) {
    if (l.done || l.readyAt > t) continue;
    l.done = true;
    note(G, `${lineName(G, l)}が開通した`);
    kvMixCheck(G, lc, l, t); // 1.37.0 変電所のない町で電圧の違う線が出会った
  }
  finishCircuits(G, t);
  finishUpgradeLines(G, t, lc);
  finishDualHz(G, t);
  finishPlantMods(G, lc, t); // 1.36.0 火力の改造の完成
  finishTurbSwaps(G, lc, t); // 1.48.0 水車の取り替え工事の完成
  geoHour(G, lc, t); // 1.72.0 地熱：井戸の蒸気の減りと、補充井の完成
  bessWorkHour(G, t); // 1.76.0 蓄電池：NAS の保温と、電池の取り替え・タンクの完成

  hzCheck(G, lc, t); // 1.8.0 電気が入る交流の線が、周波数の違う網どうしを結ぶ形なら、脱調して切れる
  const failsBefore = G.acc.fails || 0, repairBefore = G.acc.repair || 0;
  const trip = failures(G, lc, G.last);
  const dFails = (G.acc.fails || 0) - failsBefore, dRepair = (G.acc.repair || 0) - repairBefore;
  ctrlHour(G, lc, t); // 1.15.0 マイクロ波の開通・フェージング
  const reach = ctrlReach(G, t); // 1.15.0 指令所から回線でたどって届く地点（この 1 時間の AFC・ミッション。故障の停止時間と保守費は前の 1 時間の分）
  // 1.37.0 この時間に切れた線（流れの移りの報告）と、事故波及防止リレー（研究したあと）
  const tripped = trackTrips(G, t);
  const tS = globalThis.__dc ? performance.now() : 0;
  spsHour(G, lc, t, { trip, ctrlReach: reach }, tripped);
  if (globalThis.__dc) (globalThis.__dc.sps = (globalThis.__dc.sps || 0) + performance.now() - tS), tripped.length && (globalThis.__dc.trips = (globalThis.__dc.trips || 0) + 1);
  const sol = solve(G, lc, t, { trip, ctrlReach: reach, count: true });
  let orderNowDry = 0, orderPrevDry = 0;
  if (G.runChg?.order?.status === 'pending') {
    orderNowDry = evalOrderHourFuel(G, lc, t, sol, G.priority, reach);
    orderPrevDry = evalOrderHourFuel(G, lc, t, sol, G.runChg.order.from, reach);
  }
  oosDisturb(G, sol);
  const tripNet = new Map();
  for (const r of sol.results) for (const id of r.tripped) tripNet.set(id, r);
  for (const p of G.plants) {
    if (!trip.has(p.id)) continue;
    p.on = false;
    p.onAt = null;
    p.offAt = null;
    p.downUntil = t + p._fail.dur;
    delete p.downWhy;
    if (p._fail.oos) { // 1.64.0 脱調・電源制限（報告は swingReport で出した）
      p.downWhy = p._fail.oos;
      delete p._fail;
      continue;
    }
    const nm = nodeOf(G, p.site).name;
    if (p._fail.cav) {
      const T = TURBINES[p.turb] || TURBINES.francis;
      const H = hydroHeadOf(G, p);
      addReport(G, {
        title: `${nm}の水力でキャビテーション`,
        what: `${nm}（${T.name}・有効落差 ${Math.round(H * 10) / 10} m）のランナが削れて止まった。修理に ${p._fail.dur} 時間。この落差は${T.name}に合う範囲（${T.lo}〜${T.hi} m）より高く、ランナの出口の圧力が下がりすぎて水が沸き、泡がつぶれて金属を削った（壊食）`,
        why: '比速度の大きい水車ほど、落差が高いほどキャビテーションが起きやすい。合う水車に取り替えるか、ランナを低く据えて（吸出し高さを小さくして）防ぐ',
        units: ['generation-U04', 'denken3-denryoku-U01'],
      });
      note(G, `${nm}の水力がキャビテーションで止まった`);
      delete p._fail;
      continue;
    }
    // 発電機の故障の事故（予備力が足りたかどうかで問題が変わる）
    const r = tripNet.get(p.id);
    const short = !!r && (r.shed > 0 || r.black);
    const what = `${nm}の${P(p).short}（${fmtKw(p.kw)}）が故障で止まった。${short ? '予備力が足りず、周波数が大きく下がった。' : ''}`;
    const inc = P(p).ac && raise(G, lc, short ? 'genShort' : 'genTrip', { plant: p.id, dur: p._fail.dur, cost: p._fail.cost, what, cool: 6 });
    if (!inc) addReport(G, { title: `${P(p).short}の故障`, what: `${what}修理に ${p._fail.dur}時間。`, why: '設備の故障', units: P(p).ac ? INCIDENTS.genTrip.units : INCIDENTS.dcDrop.units });
    note(G, `${nm}の${P(p).short}が故障`);
    delete p._fail;
  }

  // お金と記録
  const quality = new Map();
  let fuel = 0, opFuel = 0, loss = 0, lineLossSum = 0, subLossSum = 0, wasteSum = 0, worst = 0, anyShed = false, anyBlack = false, anyBad = false, hzLoad = -1;
  const surUse = new Map(); // 1.53.0 余った電気の契約で渡した kW（町ごと）
  let surLoss = 0, surSpill = 0;
  const fuelEntries = [];
  let afcNet = false, afcBad = false; // 1.15.0 M31：AFC の網があったか・その網で品質の低下があったか
  const last = { t, plants: {}, lines: {}, subs: {}, convs: {}, fcs: {}, hvdcs: {}, towns: {}, x: 0, hz: 0, demand: 0, served: 0, loss: 0, cap: 0, K: 0, pump: 0, pumpedGen: 0, pumpBy: {} };
  const gen = { dc: 0, coal: 0, hydro: 0, vre: 0 };
  let vreAbleSum = 0, curtailSum = 0; // 1.54.0
  let batIn = 0, batOut = 0; // 1.56.0
  const ec = (G.econCur ||= newEconDay());
  const netVStat = new Map();
  const tAc = globalThis.__dc && G.acRules ? performance.now() : 0; // 1.41.1 決まりの重さを測る（測る_本州275.mjs）
  if (G.acRules) {
    const stg6 = ctrlStage(G, t) >= 6;
    const hasOltc = (G.subs || []).some((s) => optOn(s, 'oltc', t) || s.tapTargetUser != null || s.varDev?.cap?.auto != null || s.varDev?.re?.auto != null || s.vqcHold);
    if (stg6 || hasOltc) vqcOltcHour(G, lc, t, reach, stg6, sol);
    const nextVCut = {};
    for (const [n, vc] of Object.entries(G.vCut || {})) if (vc && vc.until > t + 1) nextVCut[n] = vc;
    const nextVOver = {};
    const nextOverNet = {}; // 1.44.0 この 1 時間に「異常な過電圧」だった網（網の鍵）。次の 1 時間は戻る値（AC_HIGH_RULE.back）で決める
    const acLast = { t, nets: {}, towns: {}, lines: {} };
    const dayIdx = Math.floor(t / 24);
    const isDay = ((t % 24) + 24) % 24 >= 8 && ((t % 24) + 24) % 24 < 20;
    const canAcReport = (nk) => {
      if (G.acRepDay?.[nk] === dayIdx) return false;
      (G.acRepDay ||= {})[nk] = dayIdx;
      return true;
    };
    // 1.41.2 猶予（本番に入れた時からゲームの 30 日）：影響（品質の低下・一部停止・崩壊の停電・故障 ×3）は効かせず、
    // 影響が出るはずだった網ごとに 1 日 1 回「猶予が終わると起きること」を出す（その日いちばん重いもの。測った事実だけ）
    const graceH = acGraceLeft(G, t);
    const grace = graceH > 0;
    const graceHit = new Map(); // nk → { sev, txt, units, r }
    const graceNote = (nk, sev, txt, units) => {
      const cur = graceHit.get(nk);
      if (!cur || sev > cur.sev) graceHit.set(nk, { sev, txt, units });
    };
    const netNameOf = (r) => {
      const bigTown = r.net.nodes.filter((n) => nodeOf(G, n)?.town).sort((a, b) => demA(b) - demA(a) || (a < b ? -1 : a > b ? 1 : 0))[0];
      return bigTown ? `${nodeOf(G, bigTown).name}などの網` : 'この網';
    };
    const tName = (n) => nodeOf(G, n)?.name || n;
    const UNITS_V = ['transmission-1-U07', 'power-system-U07', 'power-system-U08'];
    const zeroTownAc = (n) => {
      const sv = sol.src.get(n);
      if (sv) sv.ac = 0;
      const dcGot = sv?.dc || 0;
      const d = sol.dem.get(n);
      const genA = d?.genA ?? d?.a ?? 0;
      if (sol.genServed) sol.genServed.set(n, genA > 1e-9 ? Math.min(1, dcGot / genA) : 0);
      if (sol.tramServed?.has(n)) sol.tramServed.set(n, 0);
      if (sol.served && d) sol.served.set(n, d.a > 1e-9 ? Math.min(1, dcGot / d.a) : 0);
      sol.dr?.delete(n);
    };
    const splitS = splitSites(G); // 地点を分けるかどうかは、この網ごとの計算の間は変わらない
    const branch33Towns = (r, ac) => {
      if (!ac.lowNode) return null;
      const hvNodes = new Set();
      for (const e of r.net.edges) {
        if (lineKv(e) > 3.3 + 1e-6) (hvNodes.add(lineVEndS(splitS, e, 'a')), hvNodes.add(lineVEndS(splitS, e, 'b')));
      }
      if (hvNodes.has(ac.lowNode)) return null;
      const seen = new Set([ac.lowNode]);
      const q = [ac.lowNode];
      while (q.length) {
        const cur = q.shift();
        for (const e of r.net.edges) {
          if (lineKv(e) > 3.3 + 1e-6) continue;
          const va = lineVEndS(splitS, e, 'a'), vb = lineVEndS(splitS, e, 'b');
          const nxt = va === cur ? vb : vb === cur ? va : null;
          if (!nxt || seen.has(nxt) || hvNodes.has(nxt) || nxt === ac.slack) continue;
          seen.add(nxt);
          q.push(nxt);
        }
      }
      const out = [];
      for (const v of seen) {
        const id = nodeIdOf(v);
        if (nodeOf(G, id)?.town && !out.includes(id)) out.push(id);
      }
      return out.length ? out : null;
    };
    const demA = (n) => sol.dem.get(n)?.a || 0;
    const netCutAt = (n) => (G.vCut?.[n]?.net && G.vCut[n].until > t ? G.vCut[n] : null);
    for (const r of sol.results) {
      if (r.net.dc || r.black || !r.net.edges.length) continue;
      // 1.41.1 電圧崩壊で網の需要を止めている間（2 時間）は解かない（需要のある町が全部止まっているとき）
      const demTowns = r.net.nodes.filter((n) => nodeOf(G, n)?.town && demA(n) > 1e-9);
      if (demTowns.length && demTowns.every((n) => netCutAt(n))) {
        const nk0 = r.net.nodes.slice().sort()[0] || r.net.plants[0]?.id || 'net';
        acLast.nets[nk0] = { ok: false, collapse: true, why: 'low', netCut: true };
        let red = 0;
        for (const n of demTowns) {
          const kv = Math.max(0, ...r.net.edges.filter((e) => e.a === n || e.b === n).map((e) => lineKv(e)));
          if (kv > 0) acLast.towns[n] = { v: null, kv, collapse: true, why: 'low', pen: 'collapseLow', netCut: true };
          red++;
        }
        for (const e of r.net.edges) acLast.lines[e.id] = { netKey: nk0, collapse: true, why: 'low', kv: lineKv(e), f: null };
        netVStat.set(r, { warn: 0, red });
        continue;
      }
      if (!r.inj) continue;
      const pumpingIds = new Set([...(r.pump || [])].filter(([, v]) => v > 1e-6).map(([k]) => k));
      const nk = r.net.nodes.slice().sort()[0] || r.net.plants[0]?.id || 'net';
      const ac = acFlow(G, r.net, t, r.inj, r.genInj, { waste: r.plantWaste, pumping: pumpingIds, warm: true, wasOver: !!G.acOverNet?.[nk] });
      if (ac.none) continue;
      if (ac.over?.net) nextOverNet[nk] = true;
      acLast.nets[nk] = { ok: ac.ok, collapse: ac.collapse, why: ac.why, lowNode: ac.lowNode, highNode: ac.highNode, slack: ac.slack, hz: ac.hz, it: ac.it, ...(ac.over ? { over: ac.over } : {}) };
      let vWarn = 0, vRed = 0;
      const kvAt = new Map(); // 1.41.1 町 → つながるいちばん高い kV（町ごとに線を全部見ない）
      for (const e of r.net.edges) {
        const kv = lineKv(e);
        for (const n of [e.a, e.b]) if (!(kvAt.get(n) >= kv)) kvAt.set(n, kv);
      }
      const townKv = (n) => kvAt.get(n) || 0;
      const vnodeSet = new Set(r.net.vnodes);
      // 1.44.0 高い側（AC_HIGH_RULE.net）で崩壊扱いにした時間も、解けた答えはあるので交流の損失を数える
      if (ac.ok || ac.over?.net) {
        let oldEdgeLoss = 0, newEdgeLoss = 0;
        for (const e of r.net.edges) {
          const f = r.flows.get(e.id), al = ac.lines.get(e.id);
          if (f && al) {
            oldEdgeLoss += f.loss || 0;
            const el = Math.max(0, al.loss);
            newEdgeLoss += el;
            f.loss = el;
            if (ac.ok) {
              const S = Math.max(Math.hypot(al.pa, al.qa), Math.hypot(al.pb, al.qb));
              const cap1 = lineCapAt(e, ac.hz || 50, t), nC = lineCircuits(e, t);
              f.util = cap1 * nC > 1e-9 ? S / (cap1 * nC) : S > 1e-6 ? 99 : 0;
            }
          }
          const vaId = lineVEndS(splitS, e, 'a'), vbId = lineVEndS(splitS, e, 'b');
          acLast.lines[e.id] = { netKey: nk, collapse: false, why: null, kv: lineKv(e), va: ac.V.get(vaId), vb: ac.V.get(vbId), ta: ac.th.get(vaId), tb: ac.th.get(vbId), f: al || null };
          // 1.41.2 受電端円線図の昼・夜の点（acDayV と同じ形。両端の有効・無効電力 kW・kvar）
          if (al && ac.ok) ((G.acDayPQ ||= {})[e.id] ||= {})[isDay ? 'day' : 'night'] = { pa: Math.round(al.pa * 10) / 10, qa: Math.round(al.qa * 10) / 10, pb: Math.round(al.pb * 10) / 10, qb: Math.round(al.qb * 10) / 10 };
        }
        let deltaLoss = newEdgeLoss - oldEdgeLoss;
        if (r.surplusLine && oldEdgeLoss > 1e-9) r.surplusLoss += r.surplusLine * (newEdgeLoss / oldEdgeLoss - 1); // 1.53.0
        r.lineLoss = Math.max(0, (r.lineLoss ?? r.loss) + deltaLoss);
        r.loss = Math.max(0, r.loss + deltaLoss);
        const slackGens = (r.genInj || []).filter((g) => g.on !== false && g.v === ac.slack).sort((a, b) => b.kw - a.kw || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
        if (slackGens.length) {
          const sid = slackGens[0].id;
          // 1.41.2 損失が減った分は slack の発電機が下げる。ただし最低出力より下げられない分は捨てた分に数える（原子力 95% など）
          const sp = r.net.plants.find((x) => x.id === sid);
          const cur = r.out.get(sid) || 0;
          const mn = sp ? plantMin(sp) * sp.kw : 0;
          // 1.42.0 損失が増えた分は、まずこの発電機の最低出力の余りから出す（余りが減り、周波数の上がりも減る）
          const wS = r.plantWaste?.get(sid) || 0;
          if (deltaLoss > 0 && wS > 0) {
            const take = Math.min(deltaLoss, wS);
            r.plantWaste.set(sid, wS - take);
            r.waste = Math.max(0, (r.waste || 0) - take);
            if (r.K > 0 && r.xWaste > 0 && !r.over) {
              const dx = Math.min(r.xWaste, take / r.K);
              r.xWaste -= dx;
              r.x = (r.x || 0) - dx;
              r.xAfterShed = r.x;
            }
            deltaLoss -= take;
          }
          const nv = cur + deltaLoss;
          if (deltaLoss < 0 && nv < mn - 1e-9) {
            const keep = Math.max(cur, 0) >= mn ? mn : Math.max(cur, 0);
            const extra = Math.max(0, keep - Math.max(0, nv));
            r.out.set(sid, keep);
            if (extra > 0) {
              r.waste = (r.waste || 0) + extra;
              (r.plantWaste ||= new Map()).set(sid, (r.plantWaste.get(sid) || 0) + extra);
              // 1.42.0 下げられない分も最低出力の余り：周波数が上がる（Δf = 余り ÷ K。ここでは外れる判定はせず、1.0 Hz でとどめる）
              if (r.K > 0 && !r.black) {
                const dx = extra / r.K;
                r.xWaste = (r.xWaste || 0) + dx;
                r.x = Math.min(FREQ.over, (r.x || 0) + dx);
                r.xAfterShed = r.x;
              }
            }
          } else r.out.set(sid, Math.max(0, nv));
        }
      }
      if (ac.ok) {
        for (const n of r.net.nodes) {
          if (!nodeOf(G, n)?.town) continue;
          const kv = townKv(n);
          if (!(kv > 0)) continue;
          const vn = townVNodeS(G, splitS, n);
          const v = ac.V.get(vnodeSet.has(vn) ? vn : n);
          if (v == null) continue;
          ((G.acDayV ||= {})[n] ||= {})[isDay ? 'day' : 'night'] = v;
          let pen = 'ok', cutRatio = null;
          // 1.41.1 需要が 0 の町には料金の影響（品質の低下）を付けず、黄・赤の数にも数えない（1.10 を超えたときの変電所の故障 ×3 は残す）
          const noDem = !(demA(n) > 1e-9);
          // この 1 時間に止めていた割合（0.90 未満で止めた分。枝・網の崩壊の停電は別）
          const pc = G.vCut?.[n];
          const c0 = pc && !pc.branch && !pc.net && pc.until > t ? Math.min(1, Math.max(0, pc.ratio || 0)) : 0;
          if (v < 0.90) {
            pen = 'low';
            // 止めていない分のうち (0.90 − V) ÷ 0.10 をさらに止める。止めた負荷は 3 時間止めたまま
            const cr = Math.min(1, (0.90 - v) / 0.10);
            cutRatio = 1 - (1 - c0) * (1 - cr);
            if (!noDem) {
              vRed++;
              if (grace) graceNote(nk, 2, `${tName(n)}の電圧 ${v.toFixed(3)} pu（0.90 未満）で、需要の ${Math.round(cutRatio * 100)}% が ${AC_VCUT_HOLD_H} 時間止まる`, UNITS_V);
              else {
                quality.set(n, 0.95);
                anyBad = true;
                if (!nextVCut[n]?.branch && !nextVCut[n]?.net) nextVCut[n] = { until: t + 1 + AC_VCUT_HOLD_H, ratio: Math.max(cutRatio, nextVCut[n]?.ratio || 0) };
              }
            }
          } else {
            if (v > 1.10) {
              pen = 'high';
              // 1.41.2 需要 0 の町も 1.10 超は赤に数える（変電所の故障 ×3 は効くので）
              vRed++;
              if (grace) graceNote(nk, 1, `${tName(n)}の電圧 ${v.toFixed(3)} pu（1.10 超）で、変電所の故障が 3 倍起きやすくなる${noDem ? '' : '・品質の低下（料金 ×0.95）'}`, UNITS_V);
              else {
                nextVOver[n] = true;
                if (!noDem) (quality.set(n, 0.95), (anyBad = true));
              }
            } else if (v < 0.95 || v > 1.05) {
              pen = 'warn';
              if (!noDem) {
                vWarn++;
                if (grace) graceNote(nk, 0, `${tName(n)}の電圧 ${v.toFixed(3)} pu（0.95〜1.05 の外）で、品質の低下（料金 ×0.95）`, UNITS_V);
                else (quality.set(n, 0.95), (anyBad = true));
              }
            }
            // 1.41.1 止めた負荷を戻すとき（3 時間の最後の 1 時間）：戻しても 0.92 pu 以上と見込める分だけ戻す
            // 見込み：止めていない分 (1 − c0) で 1 − V 下がった → 下がり方は負荷に比例（ゲームの値）。全部止めていたら半分戻す
            if (c0 > 0 && pc.until <= t + 1 && !noDem) {
              let keep = 1;
              if (c0 >= 0.999) keep = 0.5;
              else if (v < 1) keep = Math.min(1, (1 - AC_VCUT_RESTORE_V) / ((1 - v) / (1 - c0)));
              const rest = Math.min(c0, Math.max(0, 1 - keep));
              if (rest > 1e-3 && !nextVCut[n]) nextVCut[n] = { until: t + 1 + AC_VCUT_HOLD_H, ratio: rest };
            }
          }
          acLast.towns[n] = { v, kv, collapse: false, why: null, it: ac.it, pen, ...(cutRatio != null ? { cutRatio } : {}), ...(noDem ? { noDem: true } : {}) };
        }
      } else {
        const vals = [...ac.V.values()];
        const maxV = vals.length ? Math.max(...vals) : 1, minV = vals.length ? Math.min(...vals) : 1;
        const isHigh = ac.why === 'high' || (ac.why === 'it' && maxV > 1.1 && minV >= 0.9);
        for (const e of r.net.edges) acLast.lines[e.id] = { netKey: nk, collapse: true, why: isHigh ? 'high' : 'low', kv: lineKv(e), f: null };
        if (isHigh) {
          for (const n of r.net.nodes) {
            if (!nodeOf(G, n)?.town) continue;
            const kv = townKv(n);
            if (!(kv > 0)) continue;
            const noDem = !(demA(n) > 1e-9);
            vRed++; // 1.41.2 需要 0 の町も赤（変電所の故障 ×3 は効く）
            if (!grace) {
              nextVOver[n] = true;
              if (!noDem) (quality.set(n, 0.95), (anyBad = true));
            }
            acLast.towns[n] = { v: ac.V.get(townVNodeS(G, splitS, n)), kv, collapse: true, why: 'high', pen: 'collapseHigh', ...(noDem ? { noDem: true } : {}), ...(ac.over ? { over: ac.over } : {}) };
          }
          const hiV = ac.over?.v ?? maxV;
          const hiId = nodeIdOf(ac.over?.node || ac.highNode || '');
          const hiNm = hiId ? tName(hiId) : '';
          const overTxt = ac.over?.net || hiNm ? `網の電圧が ${hiV.toFixed(2)} pu${hiNm ? `（${hiNm}）` : ''}まで上がった。` : '';
          if (grace) graceNote(nk, 4, `異常な過電圧（${overTxt}軽い負荷の長い線の充電電流で、網の電圧が保てなかった）で、網全体の品質の低下（料金 ×0.95）と変電所の故障が 3 倍起きやすくなる`, ['transmission-1-U07', 'power-system-U07', 'power-system-U08', 'denken2-denryoku-U05']);
          else if (canAcReport(nk)) {
            addReport(G, {
              title: '異常な過電圧',
              what: `異常な過電圧：${overTxt}軽い負荷の長い線の充電電流により、網の電圧が保てなくなった。${subVarActive(G, r.net, t).caps.length ? 'この網では電力用コンデンサも入っている。' : ''}網全体の品質が低下し、変電所の故障が起きやすくなっている。`,
              why: '異常な過電圧',
              units: ['transmission-1-U07', 'power-system-U07', 'power-system-U08', 'denken2-denryoku-U05'],
            });
            note(G, '異常な過電圧で網の電圧が保てなくなった');
          }
        } else {
          const br = branch33Towns(r, ac);
          if (br) {
            for (const n of br) {
              if (!grace) {
                nextVCut[n] = { until: t + 2, ratio: 1, branch: true };
                r.served.set(n, 0);
                zeroTownAc(n);
              }
              vRed++;
              const kv = townKv(n);
              if (kv > 0) acLast.towns[n] = { v: ac.V.get(townVNodeS(G, splitS, n)), kv, collapse: true, why: 'low', pen: 'collapseLow', branch: true, ...(grace ? { grace: true } : {}) };
            }
            for (const n of r.net.nodes) {
              if (!nodeOf(G, n)?.town || br.includes(n)) continue;
              const kv = townKv(n);
              if (!(kv > 0)) continue;
              const v = ac.V.get(townVNodeS(G, splitS, n));
              acLast.towns[n] = { v, kv, collapse: false, why: null, it: ac.it, pen: v != null && (v < 0.95 || v > 1.05) ? 'warn' : 'ok' };
            }
            if (grace) {
              const nm = nodeOf(G, nodeIdOf(ac.lowNode))?.name || ac.lowNode;
              graceNote(nk, 3, `${nm}の 3.3 kV の枝で電圧崩壊（電圧が保てなかった）が起き、この枝の町（${br.map(tName).join('・')}）が 2 時間停電する`, ['transmission-1-U07', 'power-system-U09', 'power-system-U10', 'power-system-U11']);
            } else if (canAcReport(nk)) {
              const nm = nodeOf(G, nodeIdOf(ac.lowNode))?.name || ac.lowNode;
              addReport(G, {
                title: '3.3 kV 配電の枝で電圧崩壊',
                what: `${nm}の 3.3 kV の枝で電圧が保てなくなり、この枝の町が 2 時間停電した。`,
                why: '配電の電圧崩壊',
                units: ['transmission-1-U07', 'power-system-U09', 'power-system-U10', 'power-system-U11'],
              });
              note(G, `${nm}の 3.3 kV の枝で電圧崩壊が起きた`);
            }
          } else if (grace) {
            // 1.41.2 猶予の間：需要は止めない（線の流れは直流法のまま）。色・数とお知らせだけ
            for (const n of r.net.nodes) {
              if (!nodeOf(G, n)?.town) continue;
              const kv = townKv(n);
              if (demA(n) > 1e-9) vRed++;
              if (kv > 0) acLast.towns[n] = { v: ac.V.get(townVNodeS(G, splitS, n)), kv, collapse: true, why: 'low', pen: 'collapseLow', grace: true };
            }
            const bal = acVarBalance(G, r.net, t, r.genInj, { pumping: pumpingIds });
            const mv = (x) => `${x >= 10 ? Math.round(x) : Math.round(x * 10) / 10} Mvar`;
            graceNote(nk, 5, `電圧崩壊（無効電力が足りず、網の電圧が保てなかった）が起き、網の需要が ${AC_NET_CUT_H} 時間止まる。崩れた時刻の無効電力（測った値）：線の充電容量 ${mv(bal.charge)}・入っている分路リアクトル ${mv(bal.re)}・電力用コンデンサ ${mv(bal.cap)}・同期調相機 ${mv(bal.sync)}・発電機（${bal.gens} 台）の無効電力 遅れ ${mv(bal.genQmax)} まで／進み ${mv(bal.genQmin)} まで`, ['power-system-U09', 'power-system-U10', 'power-system-U11', 'transmission-1-U07', 'denken2-denryoku-U05']);
          } else {
            // 1.41.1 送電の網の電圧崩壊：網の需要を 2 時間止める（停電に数える・信用も停電と同じ）。発電機は止めない（ブラックスタートは要らない）
            // 2 時間後に戻して解き直し、また崩れたらまた 2 時間
            r.vCollapse = true;
            const cutH = netCutHours(G, nk, t); // 1.62.0 ふだん 2 時間。事故の問題の答えで変わる
            // 需要を止めたので線には流れない（過負荷で切れない）
            for (const e of r.net.edges) {
              const f = r.flows.get(e.id);
              if (f) (r.lineLoss = Math.max(0, (r.lineLoss ?? r.loss) - (f.loss || 0))), (r.loss = Math.max(0, r.loss - (f.loss || 0))), (f.util = 0), (f.loss = 0), (f.p = 0);
            }
            for (const n of r.net.nodes) {
              r.served.set(n, 0);
              if (!nodeOf(G, n)?.town) continue;
              nextVCut[n] = { until: t + cutH, ratio: 1, net: true };
              zeroTownAc(n);
              const kv = townKv(n);
              if (demA(n) > 1e-9) vRed++;
              if (kv > 0) acLast.towns[n] = { v: ac.V.get(townVNodeS(G, splitS, n)), kv, collapse: true, why: 'low', pen: 'collapseLow', netCut: true };
            }
            // 報告：網ごとに 1 日 1 回。同じ網で 1 日に 2 回目からは「また電圧崩壊」にまとめる
            const day = (G.acColDay ||= {});
            const cnt = day[nk]?.d === dayIdx ? day[nk].n + 1 : 1;
            day[nk] = { d: dayIdx, n: cnt };
            const bigTown = r.net.nodes.filter((n) => nodeOf(G, n)?.town).sort((a, b) => demA(b) - demA(a))[0];
            const netName = bigTown ? `${nodeOf(G, bigTown).name}などの網` : 'この網';
            if (cnt === 1) {
              const bal = acVarBalance(G, r.net, t, r.genInj, { pumping: pumpingIds });
              const mv = (x) => `${x >= 10 ? Math.round(x) : Math.round(x * 10) / 10} Mvar`;
              const balTxt = `崩れた時刻の無効電力（測った値）：線の充電容量 ${mv(bal.charge)}・入っている分路リアクトル ${mv(bal.re)}・電力用コンデンサ ${mv(bal.cap)}・同期調相機 ${mv(bal.sync)}・発電機（${bal.gens} 台）の無効電力 遅れ ${mv(bal.genQmax)} まで／進み ${mv(bal.genQmin)} まで。`;
              addReport(G, {
                title: '電圧崩壊',
                what: `電圧崩壊：無効電力が足りず、${netName}の電圧が保てなかった（1987 年 7 月の首都圏と同じ現象）。網の需要が ${cutH} 時間止まる（発電機は止めない）。${balTxt}`,
                why: '電圧崩壊',
                net: nk,
                units: ['power-system-U09', 'power-system-U10', 'power-system-U11', 'transmission-1-U07', 'denken2-denryoku-U05'],
              });
              note(G, '電圧崩壊で網の需要が止まった');
              raise(G, lc, 'voltCollapse', { net: nk, ...(bigTown ? { town: bigTown } : {}), cool: VF.cool, what: `${netName}の電圧が保てなくなり、網の需要が ${cutH} 時間止まった。` });
            } else {
              const again = (G.reports || []).find((x) => x.title === 'また電圧崩壊' && x.net === nk && Math.floor(x.t / 24) === dayIdx);
              const what = `${netName}で今日 ${cnt} 回目の電圧崩壊。戻すとまた崩れている。網の需要がまた ${cutH} 時間止まる。`;
              if (again) (again.what = what), (again.t = t);
              else addReport(G, { title: 'また電圧崩壊', what, why: '電圧崩壊', net: nk, units: ['power-system-U09', 'power-system-U10', 'power-system-U11', 'transmission-1-U07'] });
            }
          }
        }
      }
      netVStat.set(r, { warn: vWarn, red: vRed });
      if (graceHit.has(nk)) graceHit.get(nk).r = r;
    }
    // 1.41.2 猶予のお知らせ：網ごとに 1 日 1 回。同じ日にもっと重いことが起きたら書き換える
    if (grace && graceHit.size) {
      const gd = (G.acGraceRep ||= {});
      for (const [nk, h] of graceHit) {
        const prev = gd[nk];
        if (prev?.d === dayIdx && prev.sev >= h.sev) continue;
        const days = Math.ceil(graceH / 24);
        const hh = ((t % 24) + 24) % 24;
        const what = `猶予が終わると、${h.r ? netNameOf(h.r) : 'この網'}では、${h.txt}（今日いちばん重いもの・${hh} 時の測った値）。電圧の決まりの猶予：あと ${days} 日。`;
        const old = prev?.d === dayIdx ? (G.reports || []).find((x) => x.graceNet === nk && Math.floor(x.t / 24) === dayIdx) : null;
        if (old) Object.assign(old, { what, t, units: h.units });
        else addReport(G, { title: '電圧の決まりの猶予：お知らせ', what, why: '電圧の決まりの猶予', graceNet: nk, units: h.units });
        gd[nk] = { d: dayIdx, sev: h.sev };
      }
    }
    if (!grace && G.acGraceRep) delete G.acGraceRep;
    G.acLast = acLast;
    G.vCut = nextVCut;
    G.vOver = nextVOver;
    if (!grace) voltIncidents(G, lc, t, acLast);
    if (Object.keys(nextOverNet).length) G.acOverNet = nextOverNet;
    else delete G.acOverNet;
    if (G.acPendingRep?.length) {
      const restRep = [];
      for (const item of G.acPendingRep) {
        if (item.at > t) { restRep.push(item); continue; }
        const tv = acLast.towns[item.town];
        if (tv && !tv.collapse && tv.v != null) {
          const vTxt = item.vBefore != null ? `${item.vBefore.toFixed(3)} → ${tv.v.toFixed(3)} pu` : `${tv.v.toFixed(3)} pu`;
          addReport(G, {
            title: item.title || `${item.label}の効果`,
            what: `${item.label}：${item.vName ? `${item.vName}の` : '町の'}電圧 ${vTxt}${item.note ? `（${item.note}）` : ''}`,
            units: item.units || ['transmission-1-U07', 'power-system-U07'],
            ok: true,
          });
        } else if (t - item.at < 48) {
          restRep.push(item);
        }
      }
      G.acPendingRep = restRep;
    }
  }
  if (tAc) globalThis.__dc.ac = (globalThis.__dc.ac || 0) + performance.now() - tAc;
  for (const r of sol.results) {
    const net = r.net;
    const bad = !net.dc && Math.abs(r.x) > FREQ.ok;
    const fnk = [...net.nodes].sort()[0] || 'net';
    const badQ = net.dc ? bad : freqBad(G, fnk, r, bad, t); // 1.62.0 事故の問題の答え
    for (const n of net.nodes) if (badQ) quality.set(n, 0.95);
    // 1.42.0 最低出力の余りで周波数が上がった：網ごとに 1 日 1 回。同じ日にもっと上がったら書き換える（測った事実だけ。直し方は書かない）
    if (bad && r.x > 0 && r.xWaste > 1e-9 && r.load > 0 && !r.over) {
      const fi = freqUpReport(G, r, t, (n) => sol.dem.get(n)?.a || 0);
      raise(G, lc, 'freqUp', { ...fi, cool: VF.cool });
    }
    if (badQ && r.load > 0) anyBad = true;
    if (r.afc && r.load > 0) (afcNet = true), bad && (afcBad = true);
    if (r.shed > 0) anyShed = true;
    if (r.black) anyBlack = true;
    // 上の帯の周波数：いちばん乱れている網（同じなら需要の大きい網）。網ごとに 50 Hz／60 Hz が違うことがある（1.6.0）
    if (!net.dc && net.plants.length) {
      const ax = Math.abs(r.x), aw = Math.abs(worst);
      if (ax > aw + 1e-12 || (ax >= aw - 1e-12 && r.load > hzLoad)) (worst = r.x), (last.hz = r.hz), (hzLoad = r.load);
    }
    if (!net.dc && r.K) last.K = Math.max(last.K, r.K);
    for (const st of r.started || []) {
      fuel += st.cost;
      fuelEntries.push({ fk: plantFuel(st.p), pf: st.cost });
      ec.startCost = (ec.startCost || 0) + st.cost;
      ec.starts = (ec.starts || 0) + 1;
      if (dssOn(G, st.p)) ec.dssCost = (ec.dssCost || 0) + st.cost;
      const ep = (ec.plants[st.p.id] ||= { gen: 0, fuel: 0, waste: 0, startCost: 0, starts: 0 });
      ep.fuel += st.cost;
      ep.startCost = (ep.startCost || 0) + st.cost;
      ep.starts = (ep.starts || 0) + 1;
    }
    if (r.dssOff > 0) ec.dssOff = (ec.dssOff || 0) + r.dssOff;
    for (const u of r.ucSaved || []) {
      ec.ucSave = (ec.ucSave || 0) + u.save;
      ec.ucKept = (ec.ucKept || 0) + 1;
    }
    for (const p of net.plants) {
      const o = r.out.get(p.id) || 0;
      last.plants[p.id] = o;
      const pf = plantFuelCost(G, lc, p, o, t); // 1.15.2 部分負荷の効率（捨てた分も燃料は使う。直流火力・原子力も同じ式）
      fuel += pf;
      opFuel += pf;
      if (pf > 0) fuelEntries.push({ fk: plantFuel(p), pf });
      const pw = r.plantWaste?.get(p.id) || 0;
      if (o > 0 || pf > 0 || pw > 0) {
        const ep = (ec.plants[p.id] ||= { gen: 0, fuel: 0, waste: 0 });
        ep.gen += o;
        ep.fuel += pf;
        ep.waste += pw;
      }
      gen[!P(p).ac ? 'dc' : P(p).coal ? 'coal' : 'hydro'] += o;
      if (p.dualHz && o > 1e-6) {
        const sd = p.dualSide || p.hz;
        if (sd === 50 || sd === 60) {
          const dh = ((G.yr.dualH ||= {})[p.id] ||= { 50: 0, 60: 0 });
          dh[sd] = (dh[sd] || 0) + 1;
        }
      }
      const yg = (G.yr.gen ||= { coal: 0, oil: 0, lng: 0, nuclear: 0, hydro: 0, pumped: 0 });
      if (P(p).coal) {
        const fk = plantFuel(p);
        yg[fk] = (yg[fk] || 0) + o;
      } else if (p.type === 'geo') yg.geo = (yg.geo || 0) + o; // 1.72.0
      else {
        yg.hydro = (yg.hydro || 0) + o;
        if (p.type === 'pumped') yg.pumped = (yg.pumped || 0) + o;
      }
      if (p.type === 'pond' || p.type === 'dam') {
        const maxS = pondMax(p), raw = pondRaw(G, p, t, o);
        const sp = spillNow(G, p, t, o);
        if (sp > 0) (p.spill = (p.spill || 0) + sp), (ec.spill = (ec.spill || 0) + sp);
        p.store = Math.max(0, Math.min(maxS, raw));
      }
      else if (p.type === 'pumped') {
        const pumpIn = r.pump?.get(p.id) || 0;
        const eff = pumpedEff(p, lc, G);
        if (o > 0) {
          p.store = Math.max(0, (p.store || 0) - o / (eff * vsGenK(G, p, o))); // 1.83.0 可変速は、水車の効率がよい
          last.pumpedGen += o;
          ec.pumpedGen = (ec.pumpedGen || 0) + o;
        }
        if (pumpIn > 0) {
          p.store = Math.min(p.kw * PUMPED_HOURS, (p.store || 0) + pumpIn);
          last.pump += pumpIn;
          last.pumpBy[p.id] = pumpIn;
          const vd = r.vs?.by.get(p.id);
          if (vd) (last.vsBy ||= {})[p.id] = { ...vd, x0: r.vs.x0, x: r.vs.x }; // 1.83.0
          ec.pump = (ec.pump || 0) + pumpIn;
        }
      }
    }
    // 1.54.0 太陽光・風力：送った分と、抑えた分
    if (r.vre) {
      const yg = (G.yr.gen ||= {});
      for (const p of net.vre) {
        if (!r.vre.has(p.id)) continue;
        const o = r.vre.get(p.id), c = r.curtail.get(p.id) || 0;
        if (p.type === 'roof') { // 1.54.1 住宅の屋根：発電所の一覧には出さず、町ごとに持つ
          (last.roof ||= {})[p.site] = o;
          if (c > 1e-6) (last.curtail ||= {})[p.id] = c;
          yg.roof = (yg.roof || 0) + o;
          gen.vre += o;
          curtailSum += c;
          continue;
        }
        last.plants[p.id] = o;
        if (c > 1e-6) (last.curtail ||= {})[p.id] = c;
        const ep = (ec.plants[p.id] ||= { gen: 0, fuel: 0, waste: 0 });
        ep.gen += o;
        if (c > 0) ep.cut = (ep.cut || 0) + c;
        const yk = isWind(p.type) ? 'wind' : p.type; // 1.82.0 洋上風力も風力に
        yg[yk] = (yg[yk] || 0) + o;
        gen.vre += o;
        curtailSum += c;
        const yv = ((G.yr.vre ||= {})[p.id] ||= { g: 0, c: 0 });
        yv.g += o;
        yv.c += c;
      }
      vreAbleSum += r.vreAble;
      curtailHour(G, r, t);
    }
    // 1.56.0 蓄電池：入れた分・出した分・残り
    if (r.bat) {
      const b = bessHour(G, r, t, last);
      batIn += b.inn;
      batOut += b.out;
      for (const [id, v] of r.bat) if (v > 0) (ec.plants[id] ||= { gen: 0, fuel: 0, waste: 0 }).gen += v;
    }
    loss += r.loss;
    lineLossSum += r.lineLoss ?? r.loss;
    subLossSum += r.subLoss ?? 0;
    wasteSum += r.waste || 0;
    // 1.53.0 余った電気の契約：電圧崩壊で止まった町には渡さない
    if (r.surplusUse) {
      for (const [n, kw] of r.surplusUse) if (!r.vCollapse && !(G.vCut?.[n]?.until > t) && !(G.acLast?.t === t && G.acLast.towns[n]?.collapse && !G.acLast.towns[n].grace)) surUse.set(n, kw);
      for (const [n, k] of r.surplusWhy) (last.surplusWhy ||= {})[n] = k;
      surLoss += r.surplusLoss || 0;
      surSpill += (r.surplusSrc?.ror || 0) + (r.surplusSrc?.spill || 0);
    }
    last.cap += r.cap;
    for (const e of net.edges) {
      const f = r.flows.get(e.id);
      if (!f) continue;
      // 向き（1.5.1）：treeFlows の流れは親 → 子。f.p が正なら子の側へ、負なら子の側から流れ出す。to＝電気が流れ込む側の地点
      // 1.37.0 輪の網（直流法）でも child は b の側なので、向きはこのままで正しい。n：動いている回線の数（切れた線を見つける）・loop：輪の中の線
      const childId = nodeIdOf(f.child);
      last.lines[e.id] = { util: f.util, loss: f.loss, p: Math.abs(f.p), to: f.p >= 0 ? childId : childId === e.a ? e.b : e.a, n: e.hzTrip ? 0 : lineCircuits(e, t), ...(f.loop ? { loop: true } : {}) };
      // 送れる量の 120% を超えると温度が上がる。2時間続くと保護で切れる
      if (f.util > 1.2) {
        const shift = net.dc ? '' : shiftText(G, net, e, t); // 1.37.0 同じ網で 2 時間以内に線が切れていたら
        if (!e.overH && e.graceUntil <= t) raise(G, lc, 'lineOver', { line: e.id, what: `${lineName(G, e)}の使用率が ${Math.round(f.util * 100)}% になった。${shift}`, cool: 48 });
        e.overH = (e.overH || 0) + 1;
        if (e.overH >= 2 && !((e.graceUntil || 0) > t)) {
          e.downUntil = t + 12;
          e.downCause = 'over';
          e.overH = 0;
          addReport(G, { title: `${lineName(G, e)}が過負荷で切れた`, what: `${shift}送れる量の 120% を超えたまま2時間たち、保護装置が働いた。半日止まる。`, why: '過負荷', units: INCIDENTS.lineOver.units });
          note(G, `${lineName(G, e)}が過負荷で切れた`);
        }
      } else e.overH = 0;
      // 直流の配電線の末端で電圧が大きく下がった
      if (net.dc && f.p > 0 && f.loss / f.p > 0.1) raise(G, lc, 'dcDrop', { town: nodeOf(G, e.b).town ? e.b : e.a, line: e.id, what: `${lineName(G, e)}の末端で、電圧が 1 割以上 下がっている。`, cool: 24 * 30 });
    }
    if (r.subs) for (const [n, s] of r.subs) last.subs[n] = s.util;
    const isNewBlack = !!(r.black && !r.noGen && r.bs !== undefined);
    const isShed = (r.shed || 0) > 0;
    const trippedFail = (r.trippedInfo || []).filter((tr) => trip.has(tr.id));
    let fqMain = null;
    if (!net.dc && !r.vCollapse && (isNewBlack || isShed || trippedFail.length) && r.load > 0) {
      const towns = net.nodes.filter((n) => (sol.dem.get(n)?.a || 0) > 1e-6);
      fqMain = towns.sort((a, b) => sol.dem.get(b).a - sol.dem.get(a).a)[0] || net.plants[0]?.site || null;
      const topTrip = trippedFail.length ? [...trippedFail].sort((a, b) => b.out - a.out || b.kw - a.kw)[0] : null;
      (G.fqLog ||= []).unshift({
        t,
        main: fqMain,
        f0: r.hz || G.hz || 50,
        cause: trippedFail.length ? 'trip' : 'short',
        plantId: topTrip?.id || null,
        plantSite: topTrip?.site || null,
        plantType: topTrip?.type || null,
        plantKw: topTrip?.kw || 0,
        lostKw: trippedFail.length ? Math.round(trippedFail.reduce((a, x) => a + x.out, 0) * 100) / 100 : 0,
        dP: Math.round((r.dP || 0) * 100) / 100,
        load: Math.round((r.freqLoad ?? r.load ?? 0) * 100) / 100,
        units: (r.aliveUnits || []).map(([k, h, d, lim]) => [Math.round(k * 100) / 100, Math.round(h * 100) / 100, d || DROOP, lim ? 1 : 0]),
        govFree: r.govFree || 0,
        govLimit: r.govLimit || 0,
        govRespKw: Math.round((r.govRespKw ?? r.govHead ?? 0) * 100) / 100,
        x0: Math.round((r.x0 || 0) * 10000) / 10000,
        xShed: Math.round(Math.max(0, -(r.xAfterShed ?? r.x ?? 0)) * 10000) / 10000,
        xEnd: Math.round(Math.max(0, -(r.x ?? 0)) * 10000) / 10000,
        shed: r.shed || 0,
        black: isNewBlack,
        ...(r.M > 0 ? { m: Math.round(r.M), rocof: Math.round(r.rocof * 100) / 100 } : {}), // 1.57.0 残った発電機の慣性（kW·s）と、下がる速さ
        ...(r.vreLost > 0 ? { vreLost: Math.round(r.vreLost), vreTrip: Math.round(r.vreTrip) } : {}),
        afc: !!(r.afc && r.afc.kw > 0.5),
        afcKw: Math.round((r.afc?.kw || 0) * 100) / 100,
        ...(r.vs ? { vsKw: Math.round(-r.vs.kw * 100) / 100 } : {}), // 1.83.0 可変速揚水がくみ上げを減らした分
      });
    }
    const freqNumReason = () => {
      const dP = r.dP || 0;
      const headSum = (r.aliveUnits || []).reduce((a, [, h, , lim]) => a + (lim ? 0 : h), 0);
      const resGoal = (r.load || 0) * G.reserve;
      const biggestNet = Math.max(0, ...net.plants.filter((p) => p.readyAt <= t && !p.idle && (p.downUntil <= t || trip.has(p.id))).map((p) => unitKwOf(p)));
      const limTxt = (r.govLimit || 0) > 0 ? `負荷制限の発電所が ${r.govLimit} 台あり、ガバナで応えられたのは ${fmtKw(r.govRespKw ?? r.govHead ?? 0)} だけだった。` : '';
      return `足りなかった ${fmtKw(dP)} のうち、回っていた発電機の余裕は ${fmtKw(headSum)} だけ（予備力の目標 ${Math.round(G.reserve * 100)}%＝${fmtKw(resGoal)}、いちばん大きい1台 ${fmtKw(biggestNet)}）。${limTxt}`;
    };
    const vreTxt = r.vreLost > 0 ? `周波数の下がる速さが ${rocofTxt(r.rocof)} Hz/s（2 Hz/s を超えた）で、太陽光・風力の ${fmtKw(r.vreLost)} も一緒に止まった。` : ''; // 1.57.0
    if (vreTxt) G.yr.vreTripN = (G.yr.vreTripN || 0) + 1;
    if (vreTxt && !isNewBlack && !isShed) {
      const tr = r.trippedInfo.reduce((a, b) => (b.out > a.out ? b : a));
      addReport(G, { title: '太陽光・風力も一緒に止まった', what: `${nodeOf(G, tr.site).name}の${PLANTS[tr.type].short}（${fmtKw(tr.out)}）が止まった。${vreTxt}残りの発電機で支えきった。`, why: '慣性の不足', units: INERTIA_UNITS, ...(fqMain ? { fqAt: t, fqMain } : {}) });
    }
    if (isNewBlack && !r.vCollapse) {
      const recMsg = r.bsFast
        ? '総合自動給電で復旧の手順を早めた（6 → 3 時間）。'
        : r.bs
          ? 'ブラックスタートできる電源から、6時間で復旧する。'
          : 'ブラックスタートできる電源がなく、復旧に3日かかる。';
      addReport(G, { title: '全域停電', what: `周波数が ${FREQ.black} Hz を超えて下がり、発電機が保護で外れた。${vreTxt}${freqNumReason()}${recMsg}`, why: vreTxt ? '慣性の不足' : '予備力の不足', units: vreTxt ? INERTIA_UNITS : INCIDENTS.genShort.units, ...(fqMain ? { fqAt: t, fqMain } : {}) });
      note(G, '全域停電が起きた');
      G.blackoutFx = true;
    } else if (isShed) {
      const dualHelp = !net.dc && r.hz
        ? G.plants.filter((p) => p.dualHz && plantReady(p, t) && (p.dualSide || p.hz) !== r.hz && (net.vnodes || []).includes(`${p.site}@${r.hz}`))
        : [];
      const dualTip = dualHelp.length
        ? ` もう片方の側に出している両サイクル発電所（${dualHelp.map((p) => nodeOf(G, p.site).name).join('・')}）がある。切り替えれば助けられる。`
        : '';
      addReport(G, { title: `負荷遮断（第${r.shed > 0.1 ? 2 : 1}段）`, what: `周波数が ${r.x0.toFixed(2)} Hz 下がりそうになり、需要の ${Math.round(r.shed * 100)}% を切り離した。${vreTxt}${freqNumReason()}${dualTip}`, why: vreTxt ? '慣性の不足' : '予備力の不足', units: vreTxt ? INERTIA_UNITS : INCIDENTS.genShort.units, ...(fqMain ? { fqAt: t, fqMain } : {}) });
    }
    if (r.over) {
      const op = r.overPlant ? G.plants.find((p) => p.id === r.overPlant) : null;
      const opName = op ? `${nodeOf(G, op.site).name}の${P(op).short}（${fmtKw(op.kw)}）` : '発電機が1台';
      if (r.overWhy === 'waste') addReport(G, { title: '周波数の上がりすぎ', what: `最低出力の余り ${fmtKw(r.waste || 0)} で周波数が ${FREQ.over} Hz を超えて上がり（系統定数 K ${fmtKw(r.K || 0)}/Hz）、周波数上昇リレーで${opName}が外れた。`, why: '最低出力の余り', units: INCIDENTS.freqUp.units });
      else addReport(G, { title: '周波数の上がりすぎ', what: `需要が急に減り、${opName}${op ? 'が' : ''} 保護で外れた。`, why: '需要の急減', units: INCIDENTS.genTrip.units });
    }
    if (r.fcSaved && r.fcHelpers?.length) {
      const dayNow = Math.floor(t / 24);
      const topH = r.fcHelpers.reduce((a, b) => (b.kw > a.kw ? b : a), r.fcHelpers[0]);
      const sumH = r.fcHelpers.reduce((a, b) => a + b.kw, 0);
      if (r.tripped?.length) G.fcSaveTripCount = (G.fcSaveTripCount || 0) + 1;
      if (G.fcSaveReportDay !== dayNow) {
        G.fcSaveReportDay = dayNow;
        const label = topH.kind === 'hvdc' ? topH.name : `${nodeOf(G, topH.site)?.name || topH.site}の FC`;
        addReport(G, {
          title: topH.kind === 'hvdc' ? '直流送電の応援で停電を防いだ' : 'FC の応援で停電を防いだ',
          what: `${label}が ${fmtKw(sumH)} を応援し、停電を防いだ。`,
          units: ['power-system-U14', 'transmission-1-U12'],
          ok: true,
        });
        note(G, `${label}が ${fmtKw(sumH)} を応援し停電を防いだ`);
      }
    }
  }
  for (const n of sol.dim) (anyBad = true), quality.set(n, 0.95);
  if (sol.convs) for (const [n, u] of sol.convs) last.convs[n] = u;
  if (sol.convLoss > 0) (loss += sol.convLoss), (subLossSum += sol.convLoss);
  if (sol.fcs) {
    const dayNow = Math.floor(t / 24);
    const yrNow = yearOf(t);
    for (const [site, fr] of sol.fcs) {
      last.fcs[site] = fr;
      const st = ((G.fcStat ||= {})[site] ||= { dayIdx: dayNow, todayCount: 0, todayKwh: 0, yearIdx: yrNow, yearCount: 0, yearKwh: 0, activePrev: false });
      if (st.dayIdx !== dayNow) (st.dayIdx = dayNow), (st.todayCount = 0), (st.todayKwh = 0);
      if (st.yearIdx !== yrNow) (st.yearIdx = yrNow), (st.yearCount = 0), (st.yearKwh = 0);
      if (fr.helpKw > 1e-3) {
        if (!st.activePrev) {
          st.todayCount++;
          st.yearCount++;
          G.yr.fcHelpCount = (G.yr.fcHelpCount || 0) + 1;
        }
        st.todayKwh += fr.helpKw;
        st.yearKwh += fr.helpKw;
        G.yr.fcHelpKwh = (G.yr.fcHelpKwh || 0) + fr.helpKw;
        st.activePrev = true;
      } else {
        st.activePrev = false;
      }
    }
  }
  if (sol.fcLoss > 0) (loss += sol.fcLoss), (subLossSum += sol.fcLoss);
  if (sol.hvdcs) {
    const dayNow = Math.floor(t / 24);
    const yrNow = yearOf(t);
    for (const [id, hr] of sol.hvdcs) {
      last.hvdcs[id] = hr;
      const st = ((G.hvdcStat ||= {})[id] ||= { dayIdx: dayNow, todayCount: 0, todayKwh: 0, yearIdx: yrNow, yearCount: 0, yearKwh: 0, activePrev: false });
      if (st.dayIdx !== dayNow) (st.dayIdx = dayNow), (st.todayCount = 0), (st.todayKwh = 0);
      if (st.yearIdx !== yrNow) (st.yearIdx = yrNow), (st.yearCount = 0), (st.yearKwh = 0);
      if (hr.helpKw > 1e-3) {
        if (!st.activePrev) {
          st.todayCount++;
          st.yearCount++;
          G.yr.hvdcHelpCount = (G.yr.hvdcHelpCount || 0) + 1;
        }
        st.todayKwh += hr.helpKw;
        st.yearKwh += hr.helpKw;
        G.yr.hvdcHelpKwh = (G.yr.hvdcHelpKwh || 0) + hr.helpKw;
        st.activePrev = true;
      } else {
        st.activePrev = false;
      }
      if (hr.convLoss > 0) subLossSum += hr.convLoss;
      if (hr.lineLoss > 0) lineLossSum += hr.lineLoss;
    }
  }
  if (sol.hvdcLoss > 0) loss += sol.hvdcLoss;
  recordEconStep(G, lc, t, sol, ec);
  let rev = 0, demand = 0, served = 0, lostRev = 0;
  const drDisc = new Map();
  const war = evOn(G, 'priceWar', t) ? 0.8 : 1;
  const bustle = bustleAll(G); // 1.31.0 賑わいの段で売電の単価が上がる（段 2〜5 で ×1.01〜1.04。電鉄も含む）
  const loadsByTown = new Map();
  for (const ld of G.loads) (loadsByTown.get(ld.town) || loadsByTown.set(ld.town, []).get(ld.town)).push(ld);
  for (const [n, d] of sol.dem) {
    const ratio = Math.min(1, sol.served.get(n) || 0);
    const gr = Math.min(1, sol.genServed?.get(n) || 0);
    const tr = Math.min(1, sol.tramServed?.get(n) || 0);
    const drKw = sol.dr?.get(n) || 0; // 1.28.0 需給調整契約で下げた分（停電に数えない・売電なし）
    demand += d.a - drKw;
    served += (d.a - drKw) * ratio;
    const sv = sol.src.get(n);
    // 1.7.4 dc・ac：直流・交流から届いた kW（直流の電圧の低下で済んだ分は直流に数える）。1.10.4 tramD・tramR：電鉄分
    last.towns[n] = { d: d.a, r: ratio, dc: Math.max(0, d.a * ratio - Math.min(d.a * ratio, sv?.ac || 0)), ac: Math.min(d.a * ratio, sv?.ac || 0), ...(d.tramA > 1e-6 ? { tramD: d.tramA, tramR: tr } : {}) };
    // 1.10.3 初めて電気が届いた町を記録（同じ町は 1 回だけ。t=0 でも未記録扱いにならないよう == null で判定）
    if (ratio > 1e-6 && d.a > 1e-6 && G.litTowns?.[n] == null) {
      (G.litTowns ||= {})[n] = t;
      G.yr.litNew = (G.yr.litNew || 0) + 1;
      G.freshLit = [...(G.freshLit || []), { town: n, t, path: litPathLines(G, n, t) }].slice(-20);
    }
    // 停電のあった町は申し込みが減る（1か月で回復）
    if (ratio < 0.95) G.rep[n] = Math.max(0.2, (G.rep[n] ?? 1) - 0.02);
    const loadsN = loadsByTown.get(n) || [];
    const fg = loadsN.filter((ld) => ld.type !== 'tram').reduce((a, ld) => a + loadKw(G, ld, t), 0);
    const ft = loadsN.filter((ld) => ld.type === 'tram').reduce((a, ld) => a + loadKw(G, ld, t), 0);
    const kg = fg > 0 ? (d.genA ?? d.a) / fg : 0;
    const kt = ft > 0 ? (d.tramA || 0) / ft : 0;
    const qn = (quality.get(n) || 1) * bustleRateK(bustle.get(n));
    for (const ld of loadsN) {
      const got = ld.type === 'tram' ? loadKw(G, ld, t) * kt * tr : loadKw(G, ld, t) * kg * gr;
      rev += got * LOADS[ld.type].rate * war * qn;
      const full = ld.type === 'tram' ? loadKw(G, ld, t) * kt : loadKw(G, ld, t) * kg;
      if (ld.hot) rev -= hotKw(ld, t) * kg * gr * (LOADS.factory.rate - hotRate(ld)) * war * qn; // 1.55.0 夜にためる湯の分は 1 kWh 9 円
      if (G.night && ld.type === 'home') {
        const nk = nightKw(G, ld, t) * kg * gr;
        if (nk > 0) (rev -= nk * (LOADS.home.rate - nightYen(G)) * war * qn), (G.yr.nightKwh = (G.yr.nightKwh || 0) + nk); // 1.59.0 温水器の分は夜の料金
      }
      lostRev += Math.max(0, full - got) * LOADS[ld.type].rate * war * qn; // 1.26.0 届かなかった分の料金
    }
    if (drKw > 0) rev -= drKw * gr * LOADS.factory.rate * war * qn;
    if (drOn(G, n)) {
      const disc = drAbleKw(G, n, t) * LOADS.factory.rate * war * DR_DISC; // 調整できる分の料金 −5%（ふだんから）
      rev -= disc;
      drDisc.set(n, disc);
    }
  }
  if (sol.dr?.size || drDisc.size) recordDrHour(G, t, sol.dr, drDisc);
  if (sol.tramWhy?.size) trackConvCap(G, t, sol.tramWhy); // 1.29.0 変換所の容量不足が続いた町に電鉄の相談
  for (const n of Object.keys(G.rep)) G.rep[n] = Math.min(1, G.rep[n] + investK(G, n, INVEST_REP) / (24 * MONTH_DAYS)); // 1.8.2 町への投資で速く戻る
  // 1.10.0 使用制限で減らした量（kWh。ふだんの需要との差の合計。A は昼に減らして夜に足すので1日でほぼ 0）と移した量（A の昼に減らした分）
  if (restrictOn(G)) {
    let cut = 0, moved = 0;
    for (const ld of G.loads) {
      if (!RESTRICT_TYPES.includes(ld.type)) continue;
      const d = loadKw(G, ld, t, true) - loadKw(G, ld, t);
      cut += d;
      if (d > 0) moved += d;
    }
    G.yr.cut = (G.yr.cut || 0) + cut;
    if (restrictOn(G) === 'A') G.yr.moved = (G.yr.moved || 0) + moved;
    G.acc.cut = (G.acc.cut || 0) + cut;
  }
  let loan = 0;
  // 1.10.2 借入れの返済：残り（G.debt）が 0 になるまで収入の 20%。古い保存データの loanUntil もそのまま終える
  if ((G.debt || 0) > 0) {
    loan = Math.min(G.debt, rev * DEBT_RATE);
    G.debt = Math.max(0, G.debt - loan);
    if (G.debt < 0.5) G.debt = 0;
  } else if (G.loanUntil > t) loan = rev * DEBT_RATE;
  G.yen += rev - loan - fuel;
  // 1.53.0 余った電気の売り上げ：需要・料金の倍率・返済の割合とは別に数える
  if (G.surplus?.towns) {
    const su = surplusHour(G, surUse, t);
    if (su.kwh > 0) {
      last.surplus = Object.fromEntries(surUse);
      G.yen += su.yen;
      ec.surplus = (ec.surplus || 0) + su.yen;
      ec.surplusKwh = (ec.surplusKwh || 0) + su.kwh;
      ec.surplusSpill = (ec.surplusSpill || 0) + surSpill;
      G.acc.surplus = (G.acc.surplus || 0) + su.yen;
      G.yr.profit += su.yen;
      G.yr.surplusKwh = (G.yr.surplusKwh || 0) + su.kwh;
      G.yr.surplusYen = (G.yr.surplusYen || 0) + su.yen;
      G.yr.surplusH2 = (G.yr.surplusH2 || 0) + su.h2;
    }
  }
  // 1.10.2 日ごとの電力・収支に積む
  ec.h++;
  ec.gen += gen.dc + gen.coal + gen.hydro + gen.vre + batOut;
  if (batIn > 0) ec.batIn = (ec.batIn || 0) + batIn;
  if (batOut > 0) ec.batOut = (ec.batOut || 0) + batOut;
  if (vreAbleSum > 0) {
    ec.vre = (ec.vre || 0) + gen.vre;
    ec.vreAble = (ec.vreAble || 0) + vreAbleSum;
    ec.curtail = (ec.curtail || 0) + curtailSum;
    G.yr.vreAble = (G.yr.vreAble || 0) + vreAbleSum;
    G.yr.curtail = (G.yr.curtail || 0) + curtailSum;
  }
  ec.served += served;
  ec.lineLoss += lineLossSum;
  ec.subLoss += subLossSum;
  ec.waste += wasteSum;
  ec.rev += rev;
  ec.fuel += fuel;
  ec.loan += loan;
  ec.unserved = (ec.unserved || 0) + Math.max(0, demand - served);
  ec.lost = (ec.lost || 0) + lostRev;
  if (anyShed) ec.shedH = (ec.shedH || 0) + 1;
  G.negHours = G.yen < 0 ? G.negHours + 1 : 0;
  if (G.negHours >= 72 && !G.rebuild) {
    G.rebuild = true; // 経営再建（設計 10章）
    const adv = deficitAdvice(G, lc, econEstimate(G, lc));
    addReport(G, {
      title: '経営再建',
      what: `収益の残高がマイナスのまま3日たった。設備を手放すか、借入れを選ぶ。${adv.text ? ` ${adv.text}。` : ''}`,
      why: rebuildWhy(G, lc),
      units: [...new Set(['power-system-U05', ...adv.units])],
      goSupply: true,
    });
    note(G, '経営再建が必要になった');
  }
  const unserved = demand - served;
  const a = G.acc;
  a.hours++;
  a.rev += rev;
  a.fuel += fuel;
  a.loan += loan;
  a.unserved += unserved;
  if (anyShed) a.shedH++;
  if (anyBlack) a.blackH++;
  if (anyBad) a.badH++;
  const y = G.yr;
  if (!Array.isArray(y.dBins)) {
    if ((y.hours || 0) > 0 && y.v45From == null) y.v45From = Math.floor((t % (24 * YEAR_DAYS)) / 24) + 1;
    y.dBins = new Array(101).fill(0);
    if (y.outKw == null) y.outKw = 0;
    if (y.outKwH == null) y.outKwH = 0;
    if (!y.townOut) y.townOut = {};
    if (y.blackN == null) y.blackN = 0;
    if (y.shedN == null) y.shedN = 0;
    if (y.spsN == null) y.spsN = 0;
    if (y.spsH == null) y.spsH = 0;
    if (y.fH == null) y.fH = 0;
    if (y.f01 == null) y.f01 = 0;
    if (y.f02 == null) y.f02 = 0;
    if (y.fStepSum == null) y.fStepSum = 0;
    if (y.fStepN == null) y.fStepN = 0;
    if (y.fStepMax == null) y.fStepMax = 0;
    if (y.vOverH == null) y.vOverH = 0;
    if (y.vColH == null) y.vColH = 0;
    if (y.genKwh == null) y.genKwh = 0;
    if (y.lossKwh == null) y.lossKwh = 0;
    if (y.wasteKwh == null) y.wasteKwh = 0;
    if (y.fuel == null) y.fuel = 0;
    if (y.capAtMax == null) y.capAtMax = 0;
  }
  const prevYr = G._yrPrev && G._yrPrev.t === t - 1 ? G._yrPrev : null;
  y.hours++;
  y.profit += rev - loan - fuel;
  y.unserved += unserved;
  // 1.37.0 事故波及防止リレーで切った負荷（停電とは別に数える。売れない）
  if (sol.spsCut?.size) {
    const c = [...sol.spsCut.values()].reduce((x, v) => x + v, 0);
    y.spsCut = (y.spsCut || 0) + c;
    a.spsCut = (a.spsCut || 0) + c;
    ec.spsCut = (ec.spsCut || 0) + c;
    last.spsCut = c;
  }
  y.served += served;
  if (demand > (y.maxD || 0)) {
    y.maxD = demand;
    y.capAtMax = last.cap;
  }
  const sn = seasonOf(t);
  y.seasonMaxD ||= [0, 0, 0, 0];
  y.seasonMaxD[sn] = Math.max(y.seasonMaxD[sn] || 0, demand);
  if (sn === 1 && (anyBlack || anyShed)) y.summerBadH = (y.summerBadH || 0) + 1;
  if (anyBlack) y.blackH = (y.blackH || 0) + 1;
  if (anyShed) y.shedH = (y.shedH || 0) + 1;
  if (!anyBad && !anyShed && !anyBlack) y.okH++;
  // 1.45.0 1年のリザルト用集計（系統の動きには一切触らない）
  const curTownOut = {};
  const spsCut = sol.spsCut?.size ? sol.spsCut : null;
  for (const [n, d] of sol.dem) {
    const drKw = sol.dr?.get(n) || 0;
    const ratio = Math.min(1, sol.served.get(n) || 0);
    const spsKw = spsCut ? spsCut.get(n) || 0 : 0;
    const outAtN = (d.a - drKw > 1e-9 && ratio < 1 - 1e-9 ? (d.a - drKw) * (1 - ratio) : 0) + spsKw;
    if (outAtN > 1e-6) {
      curTownOut[n] = 1;
      y.outKwH = (y.outKwH || 0) + outAtN;
      const to = ((y.townOut ||= {})[n] ||= { c: 0, h: 0 });
      to.h++;
      if (!prevYr?.townOut?.[n]) {
        y.outKw = (y.outKw || 0) + outAtN;
        to.c++;
      }
    }
  }
  if (spsCut) {
    for (const [n, spsKw] of spsCut) {
      if (sol.dem.has(n) || !(spsKw > 1e-6)) continue;
      curTownOut[n] = 1;
      y.outKwH = (y.outKwH || 0) + spsKw;
      const to = ((y.townOut ||= {})[n] ||= { c: 0, h: 0 });
      to.h++;
      if (!prevYr?.townOut?.[n]) {
        y.outKw = (y.outKw || 0) + spsKw;
        to.c++;
      }
    }
  }
  const curBlack = {}, curShed = {}, curSps = {};
  const netKeyOf = (r) => {
    let mn = null;
    for (const id of r.net.nodes) if (mn === null || id < mn) mn = id;
    return mn || r.net.plants[0]?.id || 'net';
  };
  if (anyBlack || anyShed) {
    for (const r of sol.results) {
      if (!r.black && !((r.shed || 0) > 0)) continue;
      const nk = netKeyOf(r);
      if (r.black) {
        curBlack[nk] = 1;
        if (!prevYr?.black?.[nk]) y.blackN = (y.blackN || 0) + 1;
      }
      if ((r.shed || 0) > 0) {
        curShed[nk] = 1;
        if (!prevYr?.shed?.[nk]) y.shedN = (y.shedN || 0) + 1;
      }
    }
  }
  if (spsCut) {
    y.spsH = (y.spsH || 0) + 1;
    const townNetKey = new Map();
    for (const r of sol.results) {
      if (r.net.dc) continue;
      const nk = netKeyOf(r);
      for (const n of r.net.nodes) townNetKey.set(n, nk);
    }
    for (const [n, kw] of spsCut) {
      if (!(kw > 1e-6)) continue;
      const nk = townNetKey.get(n) || n;
      curSps[nk] = 1;
    }
    for (const nk of Object.keys(curSps)) if (!prevYr?.sps?.[nk]) y.spsN = (y.spsN || 0) + 1;
  }
  if (hzLoad >= 0) {
    y.fH = (y.fH || 0) + 1;
    const aw = Math.abs(worst);
    if (aw <= 0.1 + 1e-9) y.f01 = (y.f01 || 0) + 1;
    if (aw <= 0.2 + 1e-9) y.f02 = (y.f02 || 0) + 1;
    const fActual = last.hz + worst;
    y.fMin = y.fMin == null ? fActual : Math.min(y.fMin, fActual);
    y.fMax = y.fMax == null ? fActual : Math.max(y.fMax, fActual);
    if (prevYr && prevYr.hz === last.hz && prevYr.worst != null) {
      const ds = Math.abs(worst - prevYr.worst);
      y.fStepSum = (y.fStepSum || 0) + ds;
      y.fStepN = (y.fStepN || 0) + 1;
      y.fStepMax = Math.max(y.fStepMax || 0, ds);
    }
  }
  if (G.acRules && G.acLast?.t === t) {
    let anyVOver = false, anyVCol = false;
    for (const an of Object.values(G.acLast.nets || {})) {
      if (an?.over?.net || (an?.collapse && an.why === 'high')) anyVOver = true;
      if (an?.collapse && an.why === 'low') anyVCol = true;
    }
    if (anyVOver) y.vOverH = (y.vOverH || 0) + 1;
    if (anyVCol) y.vColH = (y.vColH || 0) + 1;
  }
  y.genKwh = (y.genKwh || 0) + gen.dc + gen.coal + gen.hydro + gen.vre;
  y.lossKwh = (y.lossKwh || 0) + lineLossSum + subLossSum;
  y.wasteKwh = (y.wasteKwh || 0) + wasteSum;
  y.fuel = (y.fuel || 0) + fuel;
  if (!(y.dBase > 0)) y.dBase = y.startAcc > 0 ? y.startAcc : demand > 0 ? demand : 0;
  const bi = y.dBase > 0 ? Math.min(100, Math.max(0, Math.floor((demand / y.dBase) * 50))) : 0;
  y.dBins[bi] = (y.dBins[bi] || 0) + 1;
  G._yrPrev = {
    t,
    townOut: curTownOut,
    black: curBlack,
    shed: curShed,
    sps: curSps,
    hz: hzLoad >= 0 ? last.hz : null,
    worst: hzLoad >= 0 ? worst : null,
  };
  Object.assign(last, { x: worst, demand, served, loss, rev, fuel, shed: anyShed, black: anyBlack, ctrlReach: reach, ...(afcNet ? { afcNet, afcBad } : {}) }, explainStep(G, sol, t));
  if (G.acRules && netVStat.size) {
    for (const xn of last.nets || []) {
      if (xn.dc || xn.none) continue;
      const hit = sol.results.find((r) => !r.net.dc && r.net.nodes.includes(xn.main));
      const st = hit ? netVStat.get(hit) : null;
      if (st) (xn.vWarn = st.warn), (xn.vRed = st.red);
    }
  }
  G.last = last;
  if (missionsOn(G)) missionHour(G, last, anyShed || anyBlack);
  if (demand > 0) G.lossRatio = Math.min(0.5, 0.8 * G.lossRatio + 0.2 * ((loss - surLoss) / Math.max(served, 1e-9)));
  const roofSum = last.roof ? Object.values(last.roof).reduce((a, b) => a + b, 0) : 0; // 1.54.1 屋根は太陽光に足す
  const hasVre = (roofK(G, t) > 0 && G.loads.some((l) => l.type === 'home')) || G.plants.some((p) => isVre(p.type) && p.readyAt <= t); // 1.54.0 8 番目＝太陽光、9 番目＝風力、10 番目＝抑えた分
  const bat = bessSum(G, t); // 1.56.0 11 番目＝蓄電池（正＝放電、負＝充電）、12 番目＝残りの割合
  const vreOf = (k) => Math.round(G.plants.reduce((a, p) => a + ((k === 'wind' ? isWind(p.type) : p.type === k) ? last.plants[p.id] || 0 : 0), k === 'pv' ? roofSum : 0) * 10) / 10;
  const rc = hasVre ? Math.min(9.9, Math.max(0, ...sol.results.map((r) => r.rocofN1 || 0))) : 0; // 1.57.0 13 番目＝1 台落ちたときに下がる速さ（Hz/s）
  G.hist.push([t, Math.round(demand * 10) / 10, Math.round(served * 10) / 10, Math.round(gen.dc * 10) / 10, Math.round(gen.coal * 10) / 10, Math.round(gen.hydro * 10) / 10, Math.round(worst * 100) / 100, ...(hasVre ? [vreOf('pv'), vreOf('wind'), Math.round(curtailSum * 10) / 10] : bat ? [null, null, null] : []), ...(bat ? [Math.round((batOut - batIn) * 10) / 10, Math.round(bat.k * 1000) / 1000] : hasVre ? [null, null] : []), ...(hasVre ? [Math.round(rc * 100) / 100] : [])]);
  if (G.hist.length > 168) G.hist.shift();
  if (G.fqLog?.length) G.fqLog = G.fqLog.filter((e) => t - e.t < 168).slice(0, 20);
  G.t = t + 1;
  const avgTariff = served > 1e-6 ? rev / served : 20;
  const anyDown = dFails > 0 || G.plants.some((p) => p.downUntil > t);
  if (dFails > 0) {
    const outageYen = (anyShed || anyBlack) && unserved > 0 ? unserved * avgTariff : 0;
    G.failLog = [...(G.failLog || []), { t, repair: dRepair, outageYen }].slice(-10);
  }
  if (G.runChg) {
    runChgStep(G, lc, t, sol, { opFuel, orderNowDry, orderPrevDry, fuel, wasteSum, anyShed, anyBlack, dFails, dRepair, anyDown, unserved, avgTariff, fuelEntries });
  }
  finishCircuits(G, G.t);
  finishUpgradeLines(G, G.t, lc);
  finishDualHz(G, G.t);
  finishPlantMods(G, lc, G.t);
  finishTurbSwaps(G, lc, G.t);
}
// 1.10.2 回線の増設の完成（工事の間は l.n に数えず、終わってから増やす）
function finishCircuits(G, t) {
  for (const l of G.lines) {
    if (!l.cAdd?.length) continue;
    const doneN = l.cAdd.filter((x) => (x.readyAt ?? x) <= t).length;
    if (!doneN) continue;
    l.cAdd = l.cAdd.filter((x) => (x.readyAt ?? x) > t);
    if (!l.cAdd.length) delete l.cAdd;
    l.n += doneN;
    note(G, `${lineName(G, l)}の回線の増設が終わった（${l.n}回線）`);
  }
}

// 現実の時刻まで進める（閉じていた分は開いたときに計算。上限は現実の14日）。戻り値：進めた刻みの数
// 学習の状況を系統に映す：性能の上乗せの最大値と、時代が進んだこと
export function applyLearning(G, lc) {
  if (!G.appRule121) migrateApps121(G, lc);
  // 性能の上乗せは、これまでの最大値を残す（下がらない）
  for (const k of Object.keys(lc.perf)) {
    if (k === 'var' && !G.acRules) continue;
    G.perfMax[k] = Math.max(G.perfMax[k] || 0, lc.perf[k]);
  }
  tryAdvanceEra(G, lc);
}
// 時代 from → to で新しく開いたエリア（日本列島。エリアの町か水力の地点のどれかが開いたら）
export function openedAreas(G, from, to) {
  if (!isJapan(G)) return [];
  const out = [];
  for (const area of J.AREAS) {
    const ns = nodesOf(G).filter((n) => n.area === area);
    const was = ns.some((n) => openEra(G, n) <= from), now = ns.some((n) => openEra(G, n) <= to);
    if (now && !was) out.push(area);
  }
  return out;
}
// 開いている間に期限（ゲームの1日）が来た事故を、標準の被害で片づける
export function expireIncidents(G) {
  for (const inc of [...G.incidents]) {
    if (inc.deadline > G.t) continue;
    G.incidents.splice(G.incidents.indexOf(inc), 1);
    addReport(G, {
      title: INCIDENTS[inc.key].title,
      what: `${inc.what || ''}ゲームの1日のあいだ対処せず、標準の被害で片づいた。`,
      ...incWhy(inc.key),
      units: INCIDENTS[inc.key].units,
      ...(inc.key === 'motor' && inc.town ? { motorTown: inc.town } : {}),
    });
  }
}
export function catchUp(G, lc, nowMs) {
  applyLearning(G, lc);
  let steps = Math.floor((nowMs - G.realAt) / HOUR_MS);
  if (steps <= 0) return 0;
  if (steps > MAX_CATCHUP) {
    G.realAt += (steps - MAX_CATCHUP) * HOUR_MS;
    steps = MAX_CATCHUP;
  }
  for (let i = 0; i < steps; i++) step(G, lc);
  G.realAt += steps * HOUR_MS;
  if (steps > 1) {
    // 閉じている間に溜まった事故は、開いてからゲームの1日のあいだ待つ
    for (const inc of G.incidents) inc.deadline = Math.max(inc.deadline, G.t + 24);
  } else expireIncidents(G);
  return steps;
}
// 開いたときのまとめを取り出して、積み上げを空にする
export function takeSummary(G) {
  const a = G.acc;
  G.acc = newAcc();
  return { ...a, profit: a.rev + (a.surplus || 0) - a.fuel - a.maint - a.repair - a.loan };
}
