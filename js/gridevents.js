// 動く系統の計算（1.14.5 で grid.js から分けた）：報告書・事故・出来事・1日に1回・故障・周波数の違う網・そろえる工事・ミッション
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う

import { STAB_INCIDENT, STAB_NG_K, STAB_OK_K, STAB_UNITS, STAB_WHY, OOS_H, SHED_H, stabAfter, stabBefore, stabGraceLeft } from './gridstab.js';
import { ccMulti, ccUnits, isCc, unitKwOf } from './gridcc.js';
import { techDone } from './gridtech.js';
import { cbMiss, CB_BACKUP_H, CB_BROKEN_H, CB_INCIDENT, CB_NG_K, CB_OK_K, CB_UNITS, CB_WHY } from './gridcb.js';
import { busHour } from './gridbus.js';
import { ugAll, UG_DAYS, ugFailRate, ugShare, UG_UNITS, UG_WHY } from './gridug.js';
import * as L from './logic.js';
import * as J from './gridjapan.js';
import * as Ms from './gridmission.js';
import {
  buildPrice, CABLE_CUT_DAYS, CABLE_CUT_OK_DAYS, cableCutRate, cableRepairCost, convCapAt, CONVS, dailyMaint, distKm, FCS, FUELS, GATES, govFailK, gridDmax, HVDC, hvdcName, hydroCavK, isHydroType,
  initFuel, isHokuhon, isJapan, LINE_OPTS, lineKv, LINES, lineShort, loadMix, LOADS, modeOf, MONTH_DAYS, newEconDay, newYear, nodeOf, nodeOpen,
  nodesOf, optOn, pickWeighted, plantEra, PLANTS, recordRepair, repairCost, rnd, SEASON_DAYS, seasonOf, startId, SUB_OPTS, subRelayInfo, subSizeEra, townActive, YEAR_DAYS, yearOf,
  fmtYen, subMva,
} from './griddata.js';
import {
  evOn, fuelObj, hoursShort, lineActive, lineCircuits, lineHazard, lineVEnd, lineVEndS, loadKw, nodeIdOf, P, plantReady, plantVNode, plantVNodeS, RESTRICT,
  RESTRICT_ERA, restrictOn, splitSites, withSubsMemo, townForecast, townVNode, townVNodeS, flowDaily, FLOW_REGION_NAME, flowState,
} from './gridnet.js';
import { acComponent, bustleAll, checkDeficit, eraStatus, gateCheck, hzList, INVEST_APP, investK, isChushi, isKanmon, netHz, payBonds, perfNow } from './gridbuild.js';
import { BADCODE, BADCODE_WHY, CARRIER_WHY, carrierLost, ctrlDurK, ctrlLinked5, ctrlReach, ctrlStage, FADING_WHY, lostNames, REACH, reachOf } from './gridctrl.js';
import { runChgDaily, updateAutoGamma } from './gridecon.js';
import { drDayLog, factoryFlickerProb, machAppK, replaceExpiredMachs } from './gridconsult.js';
import { replaceExpiredTrains } from './gridtrain.js';
import { replaceExpiredLights } from './gridlight.js';
import { replaceExpiredDrives } from './griddrive.js';
import { kvMixResolve } from './gridloop.js';
import { overFailK, resolveVolt, VF_INCIDENTS, VF_WHY } from './gridincv.js';
import { isInv } from './gridbess.js';
import { isVre } from './gridvre.js';

// ---- 報告書・事故 ----
export function addReport(G, r) {
  G.reports.unshift({ t: G.t, ...r });
  if (G.reports.length > 30) G.reports.length = 30;
}
export const note = (G, text) => {
  if (G.acc.notes.length < 12 && !G.acc.notes.includes(text)) G.acc.notes.push(text);
};
// きっかけごとの問題（原稿の「- 事故：」の行に対応）。units：報告書から「この単元を解く」で開く単元
export const INCIDENTS = {
  dcDrop: { q: ['Q01'], title: '町の電灯が暗い', units: ['denken3-riron-U03'] },
  parallelIn: { q: ['Q02', 'Q05'], title: '新しい発電機の並列投入', units: ['circuit-b-U13', 'power-system-U03'] },
  salt: { q: ['Q03'], title: '海沿いの送電線で閃絡', units: ['denken3-denryoku-U10', 'denken3-denryoku-U06'] },
  gallop: { q: ['Q04'], title: '雪の送電線で相間短絡', units: ['denken3-denryoku-U06'] },
  genTrip: { q: ['Q06'], title: '発電機が止まった', units: ['power-system-U03', 'power-system-U02'] },
  genShort: { q: ['Q07'], title: '発電機が止まり、予備力が足りない', units: ['power-system-U03', 'power-system-U04'] },
  reserve: { q: ['Q08'], title: '予備力の目標が小さい', units: ['power-system-U02', 'power-system-U12'] },
  trLoss: { q: ['Q09'], title: '変圧器の損失の報告', units: ['denken3-denryoku-U05'] },
  trParallel: { q: ['Q10'], title: '変圧器の並行運転で循環電流', units: ['denken3-denryoku-U05', 'circuit-b-U14'] },
  trShare: { q: ['Q11'], title: '並行運転の片方が過負荷', units: ['denken3-denryoku-U05'] },
  lineOver: { q: ['Q12'], title: '送電線の過負荷', units: ['denken3-denryoku-U06', 'power-system-U07'] },
  factoryPf: { q: ['Q13'], title: '力率の悪い工場の申し込み', units: ['circuit-b-U11'] },
  motor: { q: ['Q14'], title: '工場のモータで電灯がちらつく', units: ['circuit-b-U11'] },
  lightning: { q: ['Q15'], title: '雷で送電線が切れた', units: ['denken3-denryoku-U09', 'denken3-denryoku-U06'] },
  backFlash: { q: ['Q16'], title: '架空地線があるのに雷事故', units: ['denken3-denryoku-U06', 'denken3-denryoku-U10'] },
  arc: { q: ['Q17'], title: '地絡のアークが消えない', units: ['denken3-denryoku-U09'] },
  drought: { q: ['Q18'], title: '渇水', units: ['denken3-denryoku-U01', 'power-system-U05'] },
  outOfStep: { q: ['Q19', 'Q20'], title: '周波数の違う網をつないだ（脱調）', units: ['denken3-denryoku-U08', 'denken2-denryoku-U08', 'circuit-b-U13'] }, // 1.8.0
  catenary: { q: ['Q21', 'Q22', 'Q23'], title: '電鉄の架線で短絡と火災', units: ['denken3-denryoku-U09', 'denken3-kikai-U01', 'denken3-kikai-U05'] }, // 1.10.4
  arcBack: { q: ['Q24', 'Q25', 'Q26'], title: '水銀整流器の逆弧', units: ['denken3-kikai-U05', 'denken2-kikai-U05', 'transmission-1-U11'] }, // 1.13.0
  commFail: { q: ['Q27', 'Q28', 'Q29'], title: '転流失敗', units: ['transmission-1-U11', 'transmission-1-U12', 'denken2-kikai-U05'] }, // 1.14.0
  cableCut: { q: ['Q30', 'Q31', 'Q32'], title: '海底ケーブルの損傷', units: ['transmission-1-U03', 'denken2-denryoku-U07', 'denken3-denryoku-U07'] }, // 1.14.1
  carrierDown: { q: ['Q33', 'Q34', 'Q35'], title: '搬送の途絶', units: ['telecom-1-U01', 'telecom-1-U05'] }, // 1.15.0
  fading: { q: ['Q36', 'Q37', 'Q38'], title: 'フェージング', units: ['rikugi1-a-U03', 'telecom-1-U04'] }, // 1.15.0
  badCode: { q: ['Q39', 'Q40', 'Q41'], title: '指令の符号の誤り', units: ['telecom-1-U08', 'telecom-1-U09'] }, // 1.15.3
  kvMix: { q: ['Q42', 'Q43', 'Q44'], title: '電圧の違う線の接続', units: ['transmission-1-U01', 'transmission-1-U08', 'denken3-denryoku-U05'] }, // 1.37.0
  // 1.62.0 電圧と周波数（voltHigh・voltCollapse・tapReverse・freqUp）は gridincv.js の VF_INCIDENTS。最上位では読めない（循環 import）ので、下の get で足す
  get voltHigh() { return VF_INCIDENTS.voltHigh; },
  get voltCollapse() { return VF_INCIDENTS.voltCollapse; },
  get tapReverse() { return VF_INCIDENTS.tapReverse; },
  get freqUp() { return VF_INCIDENTS.freqUp; },
  get cbFail() { return CB_INCIDENT; }, // 1.63.0
  get swing() { return STAB_INCIDENT; }, // 1.64.0
};
// 1.8.0 脱調・1.13.0 逆弧・1.14.0 転流失敗・1.14.1 海底ケーブル損傷の事故報告書の「なぜ」（対処したとき・標準の被害で片づいたとき）
export const incWhy = (key) => (key === 'outOfStep' ? { why: OOS_WHY } : key === 'arcBack' ? { why: ARCBACK_WHY } : key === 'commFail' ? { why: COMMFAIL_WHY } : key === 'cableCut' ? { why: CABLE_CUT_WHY } : key === 'carrierDown' ? { why: CARRIER_WHY } : key === 'fading' ? { why: FADING_WHY } : key === 'badCode' ? { why: BADCODE_WHY } : key === 'swing' ? { why: STAB_WHY } : key === 'cbFail' ? { why: CB_WHY } : VF_WHY[key] ? { why: VF_WHY[key] } : {});
export const OOS_WHY = '周波数が違うと、両側の電圧の位相のずれが回り続ける（50 Hz と 60 Hz なら毎秒 10 回転）。ずれが 180° に近づくたびに大きな電流が流れ、同期を保てない';
export const ARCBACK_WHY = '水銀整流器の逆弧（逆方向の放電）。重い負荷・温度・真空の悪化で起こりやすい。サイリスタの変換器では起きない';
export const COMMFAIL_WHY = '交流の側の電圧が落ちて、サイリスタ（水銀整流器）の電流が次の相へ移れなかった（転流失敗）。他励式の変換器は交流の電圧で転流する。逆弧は水銀整流器だけ、転流失敗はサイリスタでも起きる';
export const CABLE_CUT_WHY = '海底ケーブルが船の錨や漁具に引っかけられて傷ついた。海の底の修理は、場所を探してケーブル船で引き揚げるので長くかかる';
export const MAX_INCIDENTS = 3;
// 1.70.1 公開版の問題データの分（自作）。INCIDENTS の q と同じように、問題データにあれば候補に入る（ないデータでは何も変わらない）
export const PUBLIC_Q = {
  carrierDown: ['Q63', 'Q64'], kvMix: ['Q65', 'Q66'], voltHigh: ['Q67', 'Q68'], voltCollapse: ['Q69', 'Q70'],
  tapReverse: ['Q71', 'Q72'], freqUp: ['Q73', 'Q74'], cbFail: ['Q75', 'Q76'], swing: ['Q77', 'Q78'],
};
export const incidentQOf = (key) => [...INCIDENTS[key].q, ...(PUBLIC_Q[key] || [])];
const qid = (q) => `${L.GRID_SUBJECT}-${q}`;
// 事故を対処待ちに入れる。問題データに問題がなければ入れない（標準の被害のまま）
export function raise(G, lc, key, info = {}) {
  const D = INCIDENTS[key];
  const qs = incidentQOf(key).filter((q) => (D.qEra?.[q] || 1) <= (G.era || 1)).map(qid).filter((id) => lc.incidentQs.has(id));
  if (!qs.length || (G.cool[key] || 0) > G.t) return null;
  G.cool[key] = G.t + (info.cool ?? 24);
  const inc = { id: `I${G.nextId++}`, key, qid: qs[Math.floor(rnd(G) * qs.length)], at: G.t, deadline: G.t + 24, ...info };
  G.incidents.push(inc);
  while (G.incidents.length > MAX_INCIDENTS) {
    const old = G.incidents.shift(); // 古いものは標準の被害で片づける
    addReport(G, {
      title: INCIDENTS[old.key].title,
      what: `${old.what || ''}対処しないまま、標準の被害で片づいた。`,
      ...incWhy(old.key),
      units: INCIDENTS[old.key].units,
      ...(old.key === 'motor' && old.town ? { motorTown: old.town } : {}),
      ...((old.key === 'motor' || old.key === 'factoryPf') && old.town ? { consultTown: old.town } : {}),
    });
  }
  return inc;
}
export const targetOf = (G, inc) => (inc.plant ? G.plants.find((p) => p.id === inc.plant) : inc.line ? G.lines.find((l) => l.id === inc.line) : inc.sub ? G.subs.find((s) => s.id === inc.sub) : inc.conv ? (G.convs || []).find((c) => c.id === inc.conv) : inc.fc ? (G.fcs || []).find((f) => f.id === inc.fc) : inc.hvdc ? (G.hvdcs || []).find((h) => h.id === inc.hvdc) : inc.link ? (G.links || []).find((k) => k.id === inc.link) : null);
const repHit = (G, towns, d) => {
  for (const n of towns) G.rep[n] = Math.max(0.2, (G.rep[n] ?? 1) - d);
};
const allTowns = (G) => nodesOf(G).filter((n) => n.town).map((n) => n.id);
// 止まっている設備の「標準の被害」（inc.dur 時間・inc.cost 円）を k 倍に直す
function scaleOutage(G, inc, kDur, kCost = kDur) {
  const x = targetOf(G, inc);
  if (x && inc.dur != null) {
    const until = inc.at + Math.round(inc.dur * kDur);
    if (inc.circuit) x.c1Until = until;
    else x.downUntil = until;
  }
  if (inc.cost) recordRepair(G, inc.cost * (kCost - 1));
}
// 事故の問題に答えた結果を反映する。correct：true／false。戻り値：結果の文
export function resolveIncident(G, id, correct) {
  const i = G.incidents.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const inc = G.incidents.splice(i, 1)[0];
  const x = targetOf(G, inc);
  const month = 24 * MONTH_DAYS;
  let text;
  const ok = (a, b) => (text = correct ? a : b);
  switch (inc.key) {
    case 'dcDrop':
      if (correct) G.buffs.dcDiscount = true;
      else repHit(G, [inc.town], 0.2);
      ok('電圧の下がる理由がわかったので、次の直流の設備の建設費が 20% 安くなる。', '電灯の苦情が続き、この町からの申し込みが減った。');
      break;
    case 'parallelIn':
      if (!correct && x) {
        x.downUntil = G.t + 72;
        x.on = false;
        x.offAt = null;
        recordRepair(G, repairCost(x));
      }
      ok('問題なく並列できた。', '投入の衝撃で発電機が傷んだ（修理に3日）。');
      break;
    case 'salt':
      scaleOutage(G, inc, correct ? 0.5 : 1.5);
      if (correct && x) x.saltUntil = G.t + month;
      ok('がいしを洗って閃絡が止まった。この送電線の塩害は、30日間 半分になる。', '原因を取り違え、送電線が止まる時間が延びた。');
      break;
    case 'gallop':
      scaleOutage(G, inc, correct ? 0.5 : 1.5);
      if (correct && x) x.fix = { ...(x.fix || {}), snow: 0.5 };
      ok('相間スペーサを付けて送電を再開した。この送電線のギャロッピングは、これから半分になる。', '同じ事故がくり返し、修理が長引いた。');
      break;
    case 'genTrip':
      scaleOutage(G, inc, correct ? 0.5 : 1.5);
      ok('周波数の下がり幅を見積もって落ち着いて対処し、修理が半分で済んだ。', '回復が遅れ、修理が長引いた。');
      break;
    case 'genShort':
      scaleOutage(G, inc, correct ? 0.5 : 1.5);
      repHit(G, allTowns(G), correct ? -0.1 : 0.1);
      ok('一部の負荷遮断で全体を守った。停電の影響が半分で済んだ。', '対処が遅れ、停電が広がった。町の信用が下がった。');
      break;
    case 'reserve':
      if (correct) G.buffs.shieldUntil = G.t + month;
      ok('予備力の考え方を見直した。これから30日のうち、次の故障1回は被害なしで済む。', '見直しはできなかった（被害はなし）。');
      break;
    case 'trLoss':
      if (correct && x) x.lossK = (x.lossK || 1) * 0.9;
      ok('負荷率を見直して、この変電所の損失が 10% 減った。', '損失はそのまま（被害はなし）。');
      break;
    case 'trParallel':
      if (!correct && x) {
        x.downUntil = G.t + 120;
        recordRepair(G, repairCost(x));
      }
      ok('変圧比をそろえて、並行運転を始められた。', '循環電流で変圧器が1台焼けた（修理に5日）。');
      break;
    case 'trShare':
      if (x) (x.failK = correct ? 0.7 : 3), (x.failUntil = G.t + 24 * (correct ? 30 : 10));
      ok('負荷の偏りを直した。この変電所の故障は、30日間 起きにくくなる。', '過負荷のままで、10日間 故障しやすくなった。');
      break;
    case 'lineOver':
      if (x && correct) (x.graceUntil = G.t + 48), (x.overH = 0);
      if (x && !correct) (x.downUntil = G.t + 12), (x.overH = 0);
      ok('流れを振り替えて、過負荷をしのいだ（2日間は切れない）。', '保護で送電線が切れ、その先が停電した（半日）。');
      break;
    case 'factoryPf':
      if (correct) G.buffs.capDiscount = true;
      ok('必要な容量を見積もれたので、次の進相コンデンサの費用が 30% 安くなる。', '見積もりを誤った（被害はなし）。');
      break;
    case 'motor':
      if (!correct) repHit(G, [inc.town], 0.2);
      ok('始動の方法を直してもらい、ちらつきが止まった。', 'ちらつきが続き、この町からの申し込みが減った。');
      break;
    case 'lightning':
      scaleOutage(G, inc, correct ? 0 : 1.5, correct ? 0.5 : 1.5);
      ok('再閉路ですぐに送電が戻った。', '点検が終わるまで停電が続いた。');
      break;
    case 'backFlash':
      scaleOutage(G, inc, correct ? 0.5 : 1);
      if (correct && x) x.fix = { ...(x.fix || {}), thunder: 0.5 };
      ok('塔脚の接地抵抗を下げた。この送電線の雷事故は、これから半分になる。', '対策は見送り（標準の被害）。');
      break;
    case 'arc':
      scaleOutage(G, inc, correct ? 0 : 1.5, correct ? 0.5 : 1.5);
      ok('アークが消えて、送電を続けられた。', '事故が広がり、送電線が止まる時間が延びた。');
      break;
    case 'outOfStep':
      // 標準の被害（答えずに1日）＝いちばん大きい交流の発電機の修理 1 日。正解＝その被害もなし（線は切れたまま）、誤答＝入れ直して修理 2 日
      scaleOutage(G, inc, correct ? 0 : 2);
      ok('周波数が違うままでは入れ直さず、線は切ったままにした。ほかに被害はない。', '線を入れ直してしまい、また脱調した。いちばん大きい発電機が衝撃で傷んだ（修理 2 日）。線は切れたまま。');
      break;
    case 'drought': {
      const e = evOn(G, 'drought');
      if (correct && e) e.eased = true;
      if (!correct) repHit(G, allTowns(G), 0.1);
      ok('火力を前もって動かし、需要家にも協力してもらった（渇水の間、需要 −10%・水力の落ち込みも小さい）。', '手当てが遅れ、ピークの時間に負荷遮断が出た。町の信用が下がった。');
      break;
    }
    case 'catenary':
      // 1.10.4 桜木町事故（1951年）：正解＝高速度遮断器ですぐ給電を止め被害を小さく（半日）、誤答＝給電が続いて車両が燃え3日停止
      if (inc.town) (G.tramDown ||= {})[inc.town] = inc.at + (correct ? 12 : 72);
      if (!correct && inc.town) repHit(G, [inc.town], 0.15);
      ok('高速度遮断器ですぐ給電を止め、被害を小さく抑えた。この町の電鉄は半日止まる。', '給電を止められず車両が燃え、大きな被害が出た。この町の電鉄は 3 日止まり、町の信用が下がった。');
      break;
    case 'arcBack':
      // 1.13.0 水銀整流器の逆弧：標準 12 時間（電鉄用は 6 時間）。正解で半分、誤答で 1.5 倍
      scaleOutage(G, inc, correct ? 0.5 : 1.5);
      ok('格子に負の電圧をかけて電流を止め、高速度で遮断した。修理が半分で済んだ。', '保護が遅れて過電流が続き、修理が長引いた。');
      break;
    case 'commFail':
      // 1.14.0 転流失敗：正解でその日の転流失敗の停止を 0 に（制御で早く立ち直る）、誤答で 6 時間停止
      if (correct) {
        G.buffs.commFailOkUntil = G.t + 24;
        if (x && x.downWhy === '転流失敗') {
          x.downUntil = Math.min(x.downUntil || 0, G.t);
          delete x.downWhy;
        }
      } else if (x) {
        x.downUntil = Math.max(x.downUntil || 0, inc.at + 6);
        x.downWhy = '転流失敗';
      }
      ok('交流の電圧低下を検知して点弧角を素早く制御し、その日の転流失敗による停止をなくした。', '回復の制御が遅れ、変換器が 6 時間止まった。');
      break;
    case 'cableCut':
      // 1.14.1 海底ケーブルの損傷：標準 30 日、正解 20 日、誤答 30 日＋修理費 1.5 倍
      if (correct && x) {
        const until = inc.at + 24 * CABLE_CUT_OK_DAYS;
        if (inc.line) {
          const item = (x.cDown || []).find((d) => d.id === inc.cDownId) || [...(x.cDown || [])].reverse().find((d) => d.cause === 'anchor');
          if (item) item.until = until;
        } else if (inc.hvdc) {
          x.downUntil = until;
        }
      } else if (!correct && inc.cost) {
        recordRepair(G, inc.cost * 0.5);
      }
      ok('修理の船を早く手配でき、止まる日数が 20 日に縮んだ。', '手配が遅れて 30 日止まり、修理費が 1.5 倍かかった。');
      break;
    case 'carrierDown':
      // 1.15.0 搬送の途絶：正解でその線の停止時間を半分に（別の道で連絡がつき、復旧が早い）、誤答は被害なし（今のまま）
      if (correct) scaleOutage(G, inc, 0.5, 1);
      ok('別の道（電話・ほかの回線）で連絡がつき、復旧が早まった。この線の停止が半分になった。', '連絡の道を探すのに手間取り、ふだんどおりの時間で復旧した（被害は増えない）。');
      break;
    case 'fading':
      // 1.15.0 フェージング：正解でその回の停止を 0 に＋スペースダイバーシティ（以後の起きやすさ半分）、誤答は 12 時間停止
      if (correct && x) {
        x.downUntil = Math.min(x.downUntil || 0, G.t);
        delete x.downWhy;
        x.divers = true;
      }
      ok('高さの違う 2 つのアンテナで受けるようにした（スペースダイバーシティ）。回線はすぐ戻り、これからのフェージングは半分になる。', '原因がつかめず、回線が 12 時間止まった。');
      break;
    case 'kvMix':
      // 1.37.0 電圧の違う線の接続：正解で被害なし、誤答でその線と同じ町の電圧の違う線を 48 時間止める＋修理費
      text = kvMixResolve(G, inc, correct);
      break;
    case 'badCode': {
      // 1.15.3 符号の誤り：正解で被害なし、誤答で 1 台が定格まで上がって保護で外れ 2 時間停止・周波数 +0.5 Hz 乱れ
      const reach = ctrlReach(G, G.t);
      const tgt = x || G.plants.filter((p) => PLANTS[p.type].ac && PLANTS[p.type].coal && p.type !== 'nuclear' && plantReady(p, G.t) && ctrlLinked5(G, 'plant', p, reach)).sort((a, b) => b.kw - a.kw)[0];
      if (!correct && tgt) {
        tgt.on = false;
        tgt.onAt = null;
        tgt.offAt = null;
        tgt.hold = Math.max(tgt.hold || 0, G.t + BADCODE.holdHours);
        (G._badCodeX ||= []).push({ site: tgt.site, vnode: plantVNode(G, tgt), x: BADCODE.freqX });
      }
      ok('誤りを見つけて、その指令を捨てた（被害なし）。', '誤った指令が届いて出力が定格まで跳ね上がり、保護で外れて 2 時間止まった。その網の周波数が +0.5 Hz 乱れた。');
      break;
    }
    case 'voltHigh':
    case 'voltCollapse':
    case 'tapReverse':
    case 'freqUp':
      text = resolveVolt(G, inc, correct); // 1.62.0
      break;
    case 'cbFail':
      // 1.63.0 遮断器で切れなかった：ほかの線の後備保護の停止は変わらない。この線の修理だけが縮む・延びる
      scaleOutage(G, inc, correct ? CB_OK_K : CB_NG_K, 1);
      ok(`短絡電流の大きさを見積もれたので、合う部品をすぐ手配できた。この線が止まるのは ${(CB_BROKEN_H * CB_OK_K) / 24} 日で済む。`, `短絡電流を見誤って、部品の手配をやり直した。この線が止まるのは ${(CB_BROKEN_H * CB_NG_K) / 24} 日に延びる。`);
      break;
    case 'swing': {
      // 1.64.0 線の事故で脱調：発電機が止まる時間だけが縮む・延びる
      const h = Math.round((inc.dur || OOS_H) * (correct ? STAB_OK_K : STAB_NG_K));
      for (const p of G.plants) if (inc.plants?.includes(p.id) && p.downWhy === '脱調') p.downUntil = inc.at + h;
      ok(`加速の具合を見積もれたので、点検がすぐ終わった。発電機は ${h}時間で並列できる。`, `加速の見積もりを誤って、軸の点検をやり直した。発電機が戻るまで ${h}時間かかる。`);
      break;
    }
    default:
      text = '';
  }
  G.yr.incTotal = (G.yr.incTotal || 0) + 1;
  if (correct) G.yr.incOk = (G.yr.incOk || 0) + 1;
  addReport(G, {
    title: INCIDENTS[inc.key].title,
    what: `${inc.what || ''}${correct ? '【正しく対処】' : '【対処を誤った】'}${text}`,
    ...incWhy(inc.key),
    units: INCIDENTS[inc.key].units,
    ok: correct,
    ...(inc.key === 'motor' && inc.town ? { motorTown: inc.town } : {}),
    ...((inc.key === 'motor' || inc.key === 'factoryPf') && inc.town ? { consultTown: inc.town } : {}),
  });
  return text;
}

// ---- 出来事（設計 2章） ----
export const EVENTS = {
  heat: { name: '猛暑', days: 10, text: '需要が 15% 増える（冷房・家電は 40%）' },
  cold: { name: '厳冬', days: 10, text: '需要が 15% 増える' },
  typhoon: { name: '台風', days: 5, text: '送電線の事故が増える。海沿いは塩害' },
  snowstorm: { name: '大雪', days: 3, text: '雪の地域の送電線の事故が増える' },
  coalSpike: { name: '石炭価格の高騰', days: 60, text: '石炭が 1.8 倍に値上がり（長期契約は次の見直しまで据え置き）' },
  oilShock: { name: '石油危機', days: 336, text: '重油の値段が 3 倍に跳ね上がる（長期契約にも値上がりの半分がかかる。危機のあとも基準は 1.6 倍のまま）' },
  priceWar: { name: '電力戦', days: 60, text: '競争で料金が 20% 下がる' },
  drought: { name: '渇水', days: 30, text: '水力の出力が 4 割に落ちる' },
};
// ---- 1.31.0 町の出来事：賑わいの段 3 以上の町のうち 1 つで、前の日に決まる（予備力の見出し・腕試しの見込みにも入る）。答える問題はない
export const TOWN_EVENTS = {
  matsuri: { name: '夏祭り', days: 1, types: ['lamp', 'home'], h0: 18, h1: 23, k: 1.1, fx: '夜の需要 +10%' },
  sale: { name: '年末の大売り出し', days: 3, types: ['shop'], h0: 10, h1: 19, k: 1.1, fx: '町の動力 +10%' },
};
export const TOWN_EV_STAGE = 3;
export const townEvEnd = (e) => e.from + 24 * (TOWN_EVENTS[e.key]?.days || 1);
// その町で、その時刻の日にある出来事（時間の区切りは見ない）
export const townEvAt = (G, town, t = G.t) => (G?.townEv || []).find((e) => e.town === town && t >= e.from && t < townEvEnd(e)) || null;
// その町の出来事が今の時刻に効いているか（夏祭りは 18〜23 時、大売り出しは 10〜19 時）
export function townEvLive(e, t) {
  const E = e && TOWN_EVENTS[e.key];
  if (!E || t < e.from || t >= townEvEnd(e)) return false;
  const h = ((t % 24) + 24) % 24;
  return h >= E.h0 && h <= E.h1;
}
// 需要の倍率（loadKw から）
export function townEvK(G, ld, t) {
  const e = townEvAt(G, ld.town, t);
  return e && TOWN_EVENTS[e.key].types.includes(ld.type) && townEvLive(e, t) ? TOWN_EVENTS[e.key].k : 1;
}
// 夏祭りの日（夏の何日目）：年ごとに決まった日（乱数は使わない）
export const matsuriDay = (y) => 50 + ((y * 41) % 80);
export function townEvCandidates(G) {
  const out = [];
  for (const [id, b] of bustleAll(G)) {
    const n = nodeOf(G, id);
    if (b.stage >= TOWN_EV_STAGE && n?.town && G.loads.some((l) => l.town === id && l.kw > 0)) out.push(id);
  }
  return out.sort();
}
// 1 日に 1 回（0 時）：明日の出来事を決める。夏祭りは夏に 1 回、大売り出しは冬の最後の 3 日間
export function scheduleTownEvents(G, t = G.t) {
  const day = Math.floor(t / 24);
  G.townEv = (G.townEv || []).filter((e) => townEvEnd(e) > t);
  const s = seasonOf(t), ds = day % SEASON_DAYS, y = yearOf(t);
  const key = s === 1 && ds === matsuriDay(y) - 1 ? 'matsuri' : s === 3 && ds === SEASON_DAYS - 4 ? 'sale' : null;
  if (!key) return null;
  const towns = townEvCandidates(G);
  if (!towns.length) return null;
  const town = towns[y % towns.length];
  const ev = { key, town, from: (day + 1) * 24, at: t };
  G.townEv.push(ev);
  const E = TOWN_EVENTS[key];
  note(G, `明日から${nodeOf(G, town).name}で${E.name}（${E.fx}${E.days > 1 ? `・${E.days}日間` : ''}）`);
  return ev;
}

// o.y1939：史実モードの 1939 年の渇水（5章。報告書に「1939年の渇水に準じる」）。o.y1951：1.10.0 史実モードの 1951 年の渇水
export const Y1951_FACT = '1951年夏、異常渇水。1951〜1953年度は供給力が足りず、渇水・火力事故のときに法的な使用制限（電灯電力の使用時間の指定・大口の使用量の制限・最大電力の指定）';
export const RESTRICT_HINT = '使用制限（運転のパネル）で、負荷遮断を避けられる';
export const RESTRICT_UNITS = ['power-system-U06', 'power-system-U14'];
const DROUGHT_MS = ['M08', 'M12']; // 渇水の間を見張るミッション
export const Y1959_FACT = '1959年9月26日、伊勢湾台風が上陸。中部電力では高潮で火力の全号機が止まり、多くの配電線が傷んで大停電になった';
export const Y1959_HINT = '海沿いの火力だけに頼ると、高潮で一度に止まる。内陸の水力や別の地域の火力があると持ちこたえやすい';
export const Y1959_UNITS = ['power-system-U14', 'power-system-U12'];
export const Y1973_FACT = '1973年10月、第4次中東戦争（第1次石油ショック）。11月、石油緊急対策要綱で石油・電力の 10% 使用節約、1974年1月から 15%。1974年、電力使用制限と9社いっせいの料金改定、6月に電源三法';
export const OILSHOCK_HINT = '重油に頼る割合を下げると、燃料の値上がりに強くなる。使用制限で需要を減らすこともできる';
export const OILSHOCK_UNITS = ['power-system-U05', 'power-system-U15'];
function oilShareOf(y) {
  const g0 = y?.gen || {};
  const tot = (g0.coal || 0) + (g0.oil || 0) + (g0.lng || 0) + (g0.wood || 0) + (g0.nuclear || 0) + (g0.hydro || 0) + (g0.pv || 0) + (g0.wind || 0) + (g0.roof || 0) + (g0.geo || 0);
  return tot > 1e-6 ? ((g0.oil || 0) / tot) * 100 : 0;
}
export function startEvent(G, lc, key, o = {}) {
  if (evOn(G, key)) return;
  const E = EVENTS[key];
  const ev = { key, at: G.t, until: G.t + 24 * E.days, ...(o.y1939 ? { y1939: true } : {}), ...(o.y1951 ? { y1951: true } : {}), ...(o.y1959 ? { y1959: true } : {}), ...(o.y1973 ? { y1973: true } : {}) };
  // 1.8.0 ミッション M08（渇水をしのぐ）・1.10.0 M12（渇水を使用制限でしのぐ）：始まったときにどちらかが出ていれば、渇水の間の負荷遮断・全域停電（と使用制限の時間）を数える
  if (key === 'drought' && missionsOn(G) && DROUGHT_MS.some((id) => G.era >= Ms.missionOf(id).era && !G.missions?.done?.[id])) Object.assign(ev, { mWatch: true, mBad: 0, mServed: 0, mRH: 0 });
  if (key === 'oilShock') {
    G.lastOilShock = G.t;
    const preY = G.years?.length ? G.years[G.years.length - 1] : G.yr;
    if (missionsOn(G) && G.era >= 6 && !G.missions?.done?.M20) Object.assign(ev, { mWatch: true, mBad: 0, mServed: 0, preOilPct: oilShareOf(preY) });
    const oil = fuelObj(G, 'oil');
    oil.base = FUELS.oil.base * 3;
    oil.spot = oil.base * 0.85;
  }
  G.events.push(ev);
  if (key === 'oilShock') {
    note(G, `${E.name}（重油 3 倍）${o.y1973 ? '・1973年の石油危機に準じる' : ''}`);
    addReport(G, {
      title: o.y1973 ? `${E.name}（1973年の石油危機に準じる）` : E.name,
      what: `${E.text}。${E.days}日間。${OILSHOCK_HINT}。${o.y1973 ? `史実：${Y1973_FACT}（S15・S34・S38）。` : ''}`,
      units: OILSHOCK_UNITS,
    });
    return;
  }
  if (o.y1959) {
    // 1.11.0 伊勢湾台風の高潮：海沿い（coast）の地点の火力が 2 日止まる（修理費は要らない）
    let stopped = 0;
    for (const p of G.plants) {
      if (P(p).coal && p.type !== 'nuclear' && p.readyAt <= G.t && nodeOf(G, p.site)?.tags?.includes('coast')) {
        p.downUntil = Math.max(p.downUntil || 0, G.t + 48);
        p.downWhy = '高潮';
        p.on = false;
        p.onAt = null;
        p.offAt = null;
        stopped++;
      }
    }
    note(G, `${E.name}（高潮で海沿いの火力が 2 日停止）・1959年の伊勢湾台風に準じる`);
    addReport(G, {
      title: `${E.name}（1959年の伊勢湾台風に準じる）`,
      what: `${E.text}。${E.days}日間。高潮で海沿いの火力${stopped ? `（${stopped}台）` : ''}が 2 日間止まる（修理費はかからない）。史実：${Y1959_FACT}（S17）。${Y1959_HINT}。`,
      units: Y1959_UNITS,
    });
    return;
  }
  const y = o.y1939 ? '1939' : o.y1951 ? '1951' : '';
  const rHint = key === 'drought' && G.era >= RESTRICT_ERA; // 1.10.0 渇水のとき、使用制限の案内
  note(G, `${E.name}（${E.text}）${y ? `・${y}年の渇水に準じる` : ''}`);
  const tramNote1939 = o.y1939 && G.loads.some((l) => l.type === 'tram') ? '史実：1940年1月からの電力制限で、名古屋市電は約 25% の節電を迫られ、朝夕に急行運転をした（S27）。' : '';
  addReport(G, {
    title: y ? `${E.name}（${y}年の渇水に準じる）` : E.name,
    what: `${E.text}。${E.days}日間。${o.y1939 ? '史実モード：昭和前期に入ったあとの夏に、1939年の渇水に準じて決まって起きる。' : ''}${tramNote1939}${o.y1951 ? `史実モード：戦後復興に入ったあとの夏に、1951年の渇水に準じて決まって起きる。史実：${Y1951_FACT}（S17）。` : ''}${rHint ? `${RESTRICT_HINT}。` : ''}`,
    units: key === 'drought' ? [...INCIDENTS.drought.units, ...(rHint ? RESTRICT_UNITS : [])] : [],
  });
  if (key === 'coalSpike') fuelObj(G, 'coal').base = 1.8;
  if (key === 'drought' && G.plants.some((p) => isHydroType(p.type) && p.readyAt <= G.t)) raise(G, lc, 'drought', { what: '渇水で水力の出力が 4 割まで落ちた。', cool: 24 * 30 });
}

// ---- 1日に1回（0時）：申し込み・出来事・保守費・燃料の値段・信用の回復 ----
export function daily(G, lc) {
  const t = G.t;
  const day = Math.floor(t / 24);
  flowDaily(G, t); // 1.27.0 川の流量：その日の雨と R
  // 1.10.2 日ごとの電力・収支の記録（30日分）と、赤字の知らせ（5.3）
  if (G.econCur?.h > 0) {
    G.econDays = [...(G.econDays || []), G.econCur].slice(-30);
    G.econCur = newEconDay();
    checkDeficit(G, lc);
  } else G.econCur ||= newEconDay();
  // 1.15.3 起動停止計画（腕試し）：採用した翌日が終わったら結果の報告と最高記録（コインは付けない）
  // 1.26.0 翌日の答え合わせ：見込みと実際（外れ）・選んだ予備力・燃料費（比べる相手の見込みとの差）・自動で足した回数と足せなかった量・負荷遮断と売れなかった料金
  if (G.ucPlan && day > G.ucPlan.day) {
    const u = G.ucPlan;
    const ed = G.econDays?.length ? G.econDays[G.econDays.length - 1] : {};
    const actual = ed.fuel || 0;
    const auto = u.autoFuel || 0;
    const added = u.autoAdded || 0;
    const diff = auto - actual;
    const best = diff > 0.5 && (!G.ucBest || diff > G.ucBest.diff);
    if (best) G.ucBest = { day: u.day, diff: Math.round(diff), actual: Math.round(actual), auto: Math.round(auto), t };
    const yenS = fmtYen;
    const pct = (v) => `${Math.round(v * 100)}%`;
    const e = u.e || 0, res = u.res ?? G.reserve;
    const unserved = ed.unserved || 0, shedH = ed.shedH || 0, lost = ed.lost || 0;
    const rival = u.rival === 'cdt' ? '計算機（総合自動給電）' : '指令所の手順';
    const lines = [];
    if (u.e != null) lines.push(`見込みと実際：実際の需要は見込みより ${pct(Math.abs(e))} ${e >= 0 ? '多かった' : '少なかった'}（この日の外れ幅は ±${pct(u.w || 0)}）・選んだ予備力 ${pct(res)}`);
    // 1.27.0 川の水：見込み（採用した日の前の倍率のまま）→ 実際
    const fh = (G.flow?.hist || []).find((x) => x.d === u.day);
    const fl = Object.keys(u.flowFc || {}).filter((r) => fh?.[r] != null).map((r) => `${FLOW_REGION_NAME[r]} 見込み ${pct(u.flowFc[r])} → 実際 ${pct(fh[r])}（${flowState(fh[r])}）`);
    if (fl.length) lines.push(`川の水：${fl.join('・')}`);
    lines.push(`燃料費 ${yenS(actual)}（${rival}なら ${yenS(auto)} の見込み・${diff > 0.5 ? `${yenS(diff)} 安い${best ? '・最高記録' : ''}` : diff < -0.5 ? `${yenS(-diff)} 高い` : '同じ'}）`);
    const drl = drDayLog(G, u.day); // 1.28.0 需給調整契約で下げた量
    if (drl && drl.kwh > 0.5) lines.push(`需給調整契約：工場の需要を ${drl.h} 時間・${Math.round(drl.kwh).toLocaleString('ja-JP')} kWh 下げた`);
    lines.push(`自動で足した ${added} 回${unserved > 0.5 ? `・足しても届かなかった ${Math.round(unserved).toLocaleString('ja-JP')} kWh` : ''}${shedH > 0 ? `・負荷遮断 ${shedH} 時間` : ''}${lost > 0.5 ? `・売れなかった料金 ${yenS(lost)}` : ''}`);
    let why = '';
    if (u.e != null && e > res + 1e-9) why = `実際は見込みより ${pct(e)} 多く、予備力 ${pct(res)} では足りなかった。${u.unlinked > 0 ? 'つながっていない火力は当日に足せない。' : '指令所とつながった火力を当日に足して立て直した。'}`;
    else if (u.e != null && e > 0) why = `実際は見込みより ${pct(e)} 多かったが、予備力 ${pct(res)} の中に収まった。`;
    else if (u.e != null && e < -0.005) why = `実際は見込みより ${pct(-e)} 少なく、動かした火力の余り（予備力）が多めになった。`;
    if (shedH > 0 || unserved > 0.5) why += ' 届かなかった電気は売れず、停電した町は申し込みが減る。';
    addReport(G, {
      title: '運転計画（腕試し）の答え合わせ',
      what: lines.join('。') + '。',
      ...(why ? { why: why.trim() } : {}),
      units: ['power-system-U06'],
      ok: diff > 0.5 && !(shedH > 0),
    });
    note(G, `運転計画の答え合わせ：燃料費 ${yenS(actual)}`);
    G.ucPlan = null;
  }
  updateAutoGamma(G, lc, t); // 1.15.3 段 5：今日入る水を使い切る γ を自動更新
  // 1.8.2 日ごとの利益（収益の使い道の値段の元。直近 30 日）。前の日の 0 時からの G.yr.profit の差（年の変わり目の日は数えない）
  if (G.dayMark && G.dayMark.idx === G.yr.idx) G.profDays = [...(G.profDays || []), Math.round(G.yr.profit - G.dayMark.profit)].slice(-30);
  const s = seasonOf(t);
  missionDaily(G); // 1.8.0 ミッションの判定（前の日の結果で）。終わった渇水・石油危機の判定があるので、出来事を片づける前に
  G.events = G.events.filter((e) => {
    if (e.until > t) return true;
    if (e.key === 'coalSpike') fuelObj(G, 'coal').base = FUELS.coal.base;
    if (e.key === 'oilShock') {
      G.oilPostShock = true;
      fuelObj(G, 'oil').base = FUELS.oil.base * 1.6;
    }
    return false;
  });
  // 季節の出来事・時代の出来事
  const roll = (p) => rnd(G) < p;
  if (s === 1 && roll(0.006)) startEvent(G, lc, 'heat');
  if (s === 3 && roll(0.006)) startEvent(G, lc, 'cold');
  if ((s === 1 || s === 2) && roll(0.01)) startEvent(G, lc, 'typhoon');
  if (s === 3 && roll(0.01)) startEvent(G, lc, 'snowstorm');
  if (G.era >= 3 && roll(0.003)) startEvent(G, lc, 'coalSpike');
  if (G.era >= 3 && roll(0.002)) startEvent(G, lc, 'priceWar');
  if (G.era >= 4 && roll(0.003)) startEvent(G, lc, 'drought');
  // 1.12.0 自由モードの石油危機：E5 からまれに起きる（coalSpike と同じ確率、一度起きたら 2 年は起きない）
  if (G.era >= 6 && modeOf(G) === 'free' && !(G.lastOilShock != null && t - G.lastOilShock < 2 * 24 * YEAR_DAYS) && roll(0.003)) startEvent(G, lc, 'oilShock');
  // 1.8.0 史実モード（日本列島）：E4 に入ったあとの最初の夏に、1939 年の渇水に準じた渇水を1回、決まって起こす（ほかの出来事は今の確率のまま）
  if (G.era >= 4 && s === 1 && isJapan(G) && modeOf(G) === 'history' && G.drought1939 == null && !evOn(G, 'drought')) {
    G.drought1939 = t;
    startEvent(G, lc, 'drought', { y1939: true });
  }
  // 1.10.0 史実モード：E4b に入ったあとの最初の夏に、1951 年の渇水に準じた渇水を1回。1939 年の渇水が先（同じ年の夏には2回起こさない）
  if (G.era >= 5 && s === 1 && isJapan(G) && modeOf(G) === 'history' && G.drought1951 == null && G.drought1939 != null && yearOf(t) > yearOf(G.drought1939) && !evOn(G, 'drought')) {
    G.drought1951 = t;
    startEvent(G, lc, 'drought', { y1951: true });
  }
  // 1.11.0 史実モード：E5 に入ったあとの最初の秋に、1959 年の伊勢湾台風に準じた台風を1回（高潮で海沿いの火力が 2 日止まる）
  if (G.era >= 6 && s === 2 && isJapan(G) && modeOf(G) === 'history' && G.typhoon1959 == null && !evOn(G, 'typhoon')) {
    G.typhoon1959 = t;
    startEvent(G, lc, 'typhoon', { y1959: true });
  }
  // 1.12.0 史実モード：E5 に入ってから 3 年目の秋に、1973 年の石油危機に準じた石油危機を 1 回決まって起こす
  if (G.era >= 6 && s === 2 && isJapan(G) && modeOf(G) === 'history' && G.oilShock1973 == null && !evOn(G, 'oilShock') && yearOf(t) >= (G.era6Year ?? 0) + 2) {
    G.oilShock1973 = t;
    startEvent(G, lc, 'oilShock', { y1973: true });
  }
  scheduleTownEvents(G, t); // 1.31.0 町の出来事（乱数は使わない）
  // 燃料：スポットは毎日 ±30%（平均は長期契約の 0.85 倍）。長期契約は1年ごとに見直し（1.11.0 燃料ごとに別々に動く）
  if (!G.fuel || typeof G.fuel.coal !== 'object') G.fuel = initFuel();
  for (const [k, F] of Object.entries(FUELS)) {
    const f = (G.fuel[k] ||= { base: F.base, contract: F.base, spot: F.base * 0.85, hist: [] });
    f.spot = f.base * 0.85 * (0.7 + 0.6 * rnd(G));
    f.hist = [...(Array.isArray(f.hist) ? f.hist : []), Math.round(f.spot * 1000) / 1000].slice(-30);
    if (day % YEAR_DAYS === 0) f.contract = f.base;
  }
  // 保守費：円の側の値打ち（建設費 × YEN_K）の 0.05%（点検を延ばすと半分）
  const m = dailyMaint(G);
  G.yen -= m;
  G.acc.maint += m;
  G.yr.profit -= m;
  (G.econCur ||= newEconDay()).maint += m;
  runChgDaily(G, lc);
  payBonds(G); // 1.16.0 社債の返済（ゲームの1年で均等に毎日返す）
  // 接続の申し込み：受けた需要＋保留中が D_max を下回ると届く。停電の少ない町ほど届きやすい
  let used = G.loads.reduce((a, l) => a + l.kw, 0) + G.apps.reduce((a, l) => a + l.kw, 0);
  const towns = nodesOf(G).filter((n) => n.town && townActive(G, n));
  const repAvg = towns.reduce((a, n) => a + (G.rep[n.id] ?? 1), 0) / towns.length;
  const capN = appCap(G, lc);
  const dmax = gridDmax(G, lc);
  let fits = used < dmax - 1 && G.apps.length < capN;
  // 1.6.4：枠（1.8.1 時代の枠 appCap）か D_max で入らないとき、保留した申し込みがあれば、抽選に当たったら古い保留から取り下げて新しいものを入れる（罰なし）
  // 保留していない（未対応の）申し込みは取り下げない。保留を全部外しても入らないときは取り下げない
  if (!fits && G.apps.some((a) => a.held) && roll(0.6 * repAvg)) {
    const loadKw = G.loads.reduce((a, l) => a + l.kw, 0);
    const keep = G.apps.filter((a) => !a.held);
    if (loadKw + keep.reduce((a, l) => a + l.kw, 0) < dmax - 1 && keep.length < capN) {
      const held = G.apps.filter((a) => a.held).sort((a, b) => a.at - b.at);
      while (held.length && !(used < dmax - 1 && G.apps.length < capN)) {
        const old = held.shift();
        G.apps = G.apps.filter((a) => a !== old);
        used -= old.kw;
        withdrawApp(G, old);
      }
      fits = true;
    }
  } else if (fits) fits = roll(0.6 * repAvg);
  if (fits) {
    // 1.10.4 史実モード（日本列島）：明治後期（E2）から史実の町の順に、開いていて電気が届いている町から電鉄の申し込みが1件ずつ来る
    const tramDone = (G.tramDone ||= []);
    const histTownLit = (tid) => G.litTowns?.[tid] != null || (G.last?.towns?.[tid]?.r || 0) > 0.5;
    let histIdx = -1;
    if (isJapan(G) && modeOf(G) === 'history' && G.era >= 2 && !G.apps.some((a) => a.tramHist != null)) {
      histIdx = J.TRAM_HISTORY.findIndex((x, i) => !tramDone.includes(i) && towns.some((n) => n.id === x.town) && histTownLit(x.town));
    }
    const S = appScaleKw(G, lc);
    let kind, town, type, tramHist = null;
    if (histIdx >= 0) {
      kind = 'big';
      town = J.TRAM_HISTORY[histIdx].town;
      type = 'tram';
      tramHist = histIdx;
    } else {
      // 1.21.0：町の伸び(grow 6割)・新しい町(new 3割)・大口(big 1割) の3種類に分け、出せる町がない種類が当たったらほかへ回す
      const baseMix = loadMix(G.era, lc.level);
      const nonBigMix = Object.fromEntries(Object.entries(baseMix).filter(([k]) => k !== 'factory' && k !== 'tram'));
      const hasNonBig = Object.keys(nonBigMix).length > 0;
      const canRandomTram = (n) =>
        G.era >= 2 &&
        (isJapan(G) && modeOf(G) === 'history'
          ? (tramDone.length >= J.TRAM_HISTORY.length || G.era >= 3) && (n.size || 2) >= 3
          : !isJapan(G) || (n.size || 2) >= 2);
      const bigMixFor = (n) => {
        const m = {};
        if (baseMix.factory) m.factory = baseMix.factory;
        if (canRandomTram(n)) m.tram = 1;
        return m;
      };
      const hasLoad = new Set(G.loads.map((l) => l.town));
      const hasLine = new Set();
      for (const l of G.lines) {
        hasLine.add(l.a);
        hasLine.add(l.b);
      }
      const candByKind = {
        grow: hasNonBig ? towns.filter((n) => hasLoad.has(n.id)) : [],
        new: hasNonBig ? towns.filter((n) => !hasLoad.has(n.id) && !hasLine.has(n.id)) : [],
        big: towns.filter((n) => Object.keys(bigMixFor(n)).length > 0),
      };
      // 線だけ先に引いてまだ需要がない町があれば new 候補に含める（すべて落ちるのを防ぐ）
      if (!candByKind.new.length && hasNonBig) candByKind.new = towns.filter((n) => !hasLoad.has(n.id));
      const availKinds = APP_KIND_WEIGHTS.filter(([k]) => candByKind[k].length > 0);
      if (availKinds.length) {
        kind = pickWeighted(G, availKinds);
        const candTowns = candByKind[kind];
        town = pickWeighted(G, candTowns.map((n) => [n.id, (G.rep[n.id] ?? 1) * appWeight(G, n)]));
        const tn = nodeOf(G, town);
        const tMix = kind === 'big' ? bigMixFor(tn) : nonBigMix;
        type = pickWeighted(G, Object.entries(tMix));
      }
    }
    if (town && type && kind) {
      const [lo, hi] = APP_KIND_RANGES[kind];
      const raw = S * (lo + (hi - lo) * rnd(G));
      const roundKw = (v) => (v >= 100 ? Math.round(v / 10) * 10 : Math.round(v));
      const existing = kind === 'grow' ? G.apps.find((a) => !a.held && a.kind === 'grow' && a.town === town) : null;
      let addedKw;
      if (existing) {
        const availGrow = dmax - (used - existing.kw);
        const nextRaw = Math.min(existing.kw + Math.max(1, raw), availGrow);
        const nextR = Math.min(roundKw(nextRaw), Math.floor(availGrow));
        addedKw = Math.max(1, nextR - existing.kw);
        existing.kw = Math.max(existing.kw, nextR);
        existing.times = (existing.times || 1) + 1;
        const ts = Array.isArray(existing.types) && existing.types.length ? [...existing.types] : [existing.type];
        if (!ts.includes(type)) ts.push(type);
        existing.types = ts;
        existing.at = t;
        G.acc.apps++;
      } else {
        const avail = dmax - used;
        const kw = Math.max(1, Math.min(raw, avail));
        const r = Math.min(Math.max(1, roundKw(kw)), Math.max(1, Math.floor(avail)));
        addedKw = Math.max(1, r);
        const app = { id: `A${G.nextId++}`, kind, town, type, types: [type], times: 1, kw: addedKw, at: t, ...(tramHist != null ? { tramHist } : {}) };
        G.apps.push(app);
        G.acc.apps++;
      }
      if (type === 'factory') raise(G, lc, 'factoryPf', { town, what: `${nodeOf(G, town).name}の工場（${fmtKw(addedKw)}、力率 0.75）から申し込みが来た。`, cool: 24 * 30 });
      if (type === 'cool' && !G.coolFact) {
        G.coolFact = t;
        addReport(G, {
          title: '冷房・家電の申し込みが届いた',
          what: '夏の昼の冷房とテレビなどの家電の需要が届いた。史実：ルームエアコンを持つ世帯は、1966年の 2% から 1975年に 17%、1980年に 39% へ増えた。カラーテレビは 1970年の 26% から 1975年に 90% へ（S35）。',
          units: ['generation-U01', 'power-system-U06'],
        });
      }
    }
  }
  // ときどき起きる相談ごと（故障ではない）
  const month = 24 * MONTH_DAYS;
  const acOn = G.plants.filter((p) => P(p).ac && !isInv(p.type) && p.readyAt <= t);
  if (acOn.length >= 2 && roll(0.03)) {
    const biggest = Math.max(...acOn.map((p) => unitKwOf(p)));
    const peak = Math.max(...Array.from({ length: 24 }, (_, h) => [...townForecast(G, t + h).values()].reduce((a, b) => a + b, 0)));
    if (G.reserve * peak < Math.min(biggest, peak)) raise(G, lc, 'reserve', { what: `予備力の目標（${fmtKw(G.reserve * peak)}）が、最大の発電機1台分（${fmtKw(biggest)}）より小さい。`, cool: month });
  }
  for (const sub of G.subs) {
    if (sub.readyAt > t) continue;
    const pair = G.subs.filter((x) => x.town === sub.town && x.readyAt <= t).length >= 2;
    if (roll(0.02)) raise(G, lc, pair && roll(0.5) ? 'trShare' : 'trLoss', { sub: sub.id, what: `${nodeOf(G, sub.town).name}の変電所から報告が来た。`, cool: month });
  }
  const facs = G.loads.filter((l) => l.type === 'factory' && G.loads.some((o) => o.town === l.town && o.type !== 'factory'));
  const fac = facs.length > 1 ? facs[Math.floor(rnd(G) * facs.length)] : facs[0];
  const mp = fac ? factoryFlickerProb(fac) : 0;
  if (fac && mp > 0 && roll(mp)) raise(G, lc, 'motor', { town: fac.town, loadId: fac.id, what: `${nodeOf(G, fac.town).name}で、工場のモータが回り始めるたびに電灯がちらつく。`, cool: month });
  // 1.10.4 E4b〜：電鉄の需要があり変換所が動いている町で、まれに架線の短絡と火災（桜木町事故の枠）
  if (G.era >= 5) {
    const tramTowns = [...new Set(G.loads.filter((l) => l.type === 'tram').map((l) => l.town))].filter((tid) => convCapAt(G, tid, t) > 0 && !((G.tramDown?.[tid] || 0) > t));
    if (tramTowns.length && roll(0.008)) {
      const tid = tramTowns[Math.floor(rnd(G) * tramTowns.length)];
      const inc = raise(G, lc, 'catenary', { town: tid, what: `${nodeOf(G, tid).name}の電鉄で、架線が垂れ下がり電車の集電装置と車体の間で短絡してアークが出た。`, cool: month });
      if (inc) (G.tramDown ||= {})[tid] = t + 24;
    }
  }
  // 1.19.0 寿命を迎えた工場の電動機を入れ替える
  replaceExpiredMachs(G);
  replaceExpiredTrains(G); // 1.29.0
  replaceExpiredLights(G); // 1.32.0
  replaceExpiredDrives(G); // 1.34.0
  // 年の変わり目：スコアを残す
  if (day > 0 && day % YEAR_DAYS === 0) closeYear(G);
  G.dayMark = { idx: G.yr.idx, profit: G.yr.profit };
}
// 1.6.4 保留の取り下げ：評判・収益は変えない。G.withdrawn に残し（画面の「したことの帯」で出す。新しいもの 10 件まで）、前回からの結果にも
export const withdrawText = (G, a) => `${nodeOf(G, a.town).name}の申し込み（${LOADS[a.type].name} ${fmtKw(a.kw)}）は取り下げられた（保留の枠が埋まっていたため）`;
export function markTramHist(G, idx) {
  if (idx == null) return;
  const d = (G.tramDone ||= []);
  if (!d.includes(idx)) d.push(idx);
  G.tramStep = d.length;
}
function withdrawApp(G, a) {
  markTramHist(G, a.tramHist);
  G.withdrawn = [...(G.withdrawn || []), { id: a.id, town: a.town, type: a.type, kw: a.kw, t: G.t }].slice(-10);
  note(G, withdrawText(G, a));
}
// 1.8.1 申し込みの枠（未対応＋保留の件数の上限）：明治 5件・大正 8件・昭和前期 10件・戦後復興（E4b。n 5）から 12件。
// 1.21.0 定着 50 問ごとに +1（最大 +4）。需要の上限（D_max）は変えない
export const APP_CAP = [5, 5, 8, 10, 12];
export const APP_CAP_STEP = 50;
export const APP_CAP_BONUS_MAX = 4;
export const appCapBase = (G) => APP_CAP[Math.min(Math.max(G?.era || 1, 1), APP_CAP.length) - 1];
export const appCapBonus = (lc = null) => Math.min(APP_CAP_BONUS_MAX, Math.floor(Math.max(0, lc?.mastered || 0) / APP_CAP_STEP));
export const appCap = (G, lc = null) => appCapBase(G) + appCapBonus(lc);

// 1.21.0 申し込みの大きさの基準 S ＝ max(受けた需要, D_max × 2%)、3種類の幅と割合
export const APP_KIND_RANGES = { grow: [0.02, 0.08], new: [0.05, 0.15], big: [0.15, 0.35] };
export const APP_KIND_WEIGHTS = [['grow', 0.6], ['new', 0.3], ['big', 0.1]];
export const appScaleKw = (G, lc) => Math.max((G?.loads || []).reduce((a, l) => a + l.kw, 0), (lc?.dmax || 0) * 0.02);

// 電気が届いている町（受けた需要がある町。なければ開始町）
export function litTownIds(G) {
  const ids = [...new Set((G?.loads || []).map((l) => l.town))];
  return ids.length ? ids : [startId(G)];
}
export function nearestLitTown(G, townId, { sameIslandFirst = false } = {}) {
  const cand = litTownIds(G).filter((id) => id !== townId && nodeOf(G, id));
  if (!cand.length) return null;
  const isl = nodeOf(G, townId)?.island;
  const same = sameIslandFirst && isl ? cand.filter((id) => nodeOf(G, id)?.island === isl) : [];
  const list = same.length ? same : cand;
  let best = null;
  for (const id of list) {
    const km = distKm(G, townId, id);
    if (!best || km < best.km) best = { town: id, name: nodeOf(G, id)?.name || id, km };
  }
  return best;
}
export function inferAppKind(G, app) {
  if (app?.kind === 'grow' || app?.kind === 'new' || app?.kind === 'big') return app.kind;
  if (app?.type === 'factory' || app?.type === 'tram' || app?.tramHist != null) return 'big';
  if (!(G?.loads || []).some((l) => l.town === app?.town)) return 'new';
  return 'grow';
}
// 1.21.0 移行：古い申し込みに kind を付け、新しい上限（S × 35%、史実電鉄除く）を超える待機分を罰なしで取り下げる
export function migrateApps121(G, lc = null) {
  if (!G || !Array.isArray(G.apps)) return { removed: 0, maxKw: 0 };
  for (const a of G.apps) if (!a.kind) a.kind = inferAppKind(G, a);
  if (!lc || G.appRule121) return { removed: 0, maxKw: 0 };
  G.appRule121 = true;
  const maxKw = appScaleKw(G, lc) * 0.35;
  const kept = [];
  let removed = 0;
  for (const a of G.apps) {
    if (a.tramHist == null && a.kw > maxKw + 1e-9) removed++;
    else kept.push(a);
  }
  if (removed > 0) {
    G.apps = kept;
    addReport(G, { title: '申し込みの大きさの決まりが変わった', what: `申し込みの大きさの決まりが変わり、${removed}件を取り下げた。`, units: [] });
  }
  return { removed, maxKw };
}

// 申し込みの届きやすさ。古い島：中央の町が2倍。日本列島（1.6.0）：町の大きさ（大・中・小）で 3:2:1、
// 1.21.0：線も需要もない町は電気が届いている町からの距離 d で max(0.1, min(1, 20 / d))
export function appWeight(G, n) {
  const mk = machAppK(G, n.id);
  if (!isJapan(G)) return (n.id === 'T1' ? 2 : 1) * investK(G, n.id, INVEST_APP) * mk;
  const reached = n.id === startId(G) || G.loads.some((l) => l.town === n.id) || G.lines.some((l) => l.a === n.id || l.b === n.id);
  let nearK = 1;
  if (!reached) {
    const near = nearestLitTown(G, n.id);
    const d = near ? near.km : Infinity;
    nearK = Math.max(0.1, Math.min(1, 20 / d));
  }
  return (n.size || 1) * nearK * investK(G, n.id, INVEST_APP) * mk;
}
// 1.10.3 1年のまとめ（年の変わり目のスナップショットと次の1年のねらい）
export function buildYearSummary(G, y, prevY = null) {
  const accNow = G.loads.reduce((a, l) => a + l.kw, 0);
  const prevAcc = y.startAcc ?? prevY?.accepted ?? 0;
  const totalD = (y.served || 0) + (y.unserved || 0);
  const servedPct = totalD > 1e-6 ? y.served / totalD : 1;
  const prevTot = prevY ? (prevY.served || 0) + (prevY.unserved || 0) : 0;
  const prevServedPct = prevY ? (prevTot > 1e-6 ? prevY.served / prevTot : 1) : null;
  let goal = '需要の伸びに合わせて、次の時代の電源や高圧送電線を計画してみよう。';
  if ((y.blackH || 0) > 0 || (y.shedH || 0) > 0) goal = '予備力の目標と最大の発電機1台分を見比べて、停電や負荷遮断を減らしてみよう。';
  else if ((y.unserved || 0) > 10) goal = '届いていない町の原因を確かめて、送電線や電源を補ってみよう。';
  else if ((y.profit || 0) < 0) goal = '需給の「収支のまとめ」で燃料費・損失・捨てた分を見直して、黒字を目指そう。';
  else if ((G.apps || []).length >= 3) goal = '保留や未対応の申し込みから、余裕のある町の需要を受けてみよう。';
  // 1.11.0 / 1.12.0 1年の電源の組み合わせ（石炭・重油・LNG・原子力・水力・うち揚水）
  const yg = y.gen || {};
  const yCoal = yg.coal || 0, yOil = yg.oil || 0, yLng = yg.lng || 0, yNuc = yg.nuclear || 0, yHydro = yg.hydro || 0, yPump = yg.pumped || 0;
  const yWood = yg.wood || 0; // 1.85.0 バイオマスも火力に数える
  const yThermal = yCoal + yOil + yLng + yWood;
  const yPv = yg.pv || 0, yWind = yg.wind || 0, yRoof = yg.roof || 0, yGeo = yg.geo || 0; // 1.54.0・1.54.1・1.72.0
  const yGenTot = yThermal + yNuc + yHydro + yPv + yWind + yRoof + yGeo;
  const pctOf = (v) => (yGenTot > 1e-6 ? Math.round((v / yGenTot) * 100) : 0);
  const genMix = yGenTot > 1e-6
    ? {
        thermalPct: pctOf(yThermal),
        hydroPct: pctOf(yHydro),
        coalPct: pctOf(yCoal),
        oilPct: pctOf(yOil),
        lngPct: pctOf(yLng),
        nuclearPct: pctOf(yNuc),
        pumpedPct: pctOf(yPump),
        coal: Math.round(yCoal),
        oil: Math.round(yOil),
        lng: Math.round(yLng),
        nuclear: Math.round(yNuc),
        hydro: Math.round(yHydro),
        pumped: Math.round(yPump),
        ...(yPv + yWind > 0 ? { pv: Math.round(yPv), wind: Math.round(yWind), pvPct: pctOf(yPv), windPct: pctOf(yWind) } : {}),
        ...(yWood > 0 ? { wood: Math.round(yWood), woodPct: pctOf(yWood) } : {}),
        ...(yGeo > 0 ? { geo: Math.round(yGeo), geoPct: pctOf(yGeo) } : {}),
        ...(yRoof > 0 ? { roof: Math.round(yRoof), roofPct: pctOf(yRoof) } : {}),
      }
    : null;
  return {
    yearNo: y.idx + 1,
    era: G.era,
    maxDemand: Math.round(y.maxD || 0),
    prevMaxDemand: prevY ? Math.round(prevY.maxD || 0) : null,
    accepted: Math.round(accNow),
    prevAccepted: Math.round(prevAcc),
    servedPct,
    prevServedPct,
    unserved: Math.round(y.unserved || 0),
    blackH: y.blackH || 0,
    shedH: y.shedH || 0,
    profit: Math.round(y.profit || 0),
    prevProfit: prevY ? Math.round(prevY.profit || 0) : null,
    built: y.built || 0,
    incTotal: y.incTotal || 0,
    incOk: y.incOk || 0,
    litTowns: y.litNew || 0,
    genMix,
    fcHelpCount: y.fcHelpCount || 0,
    fcHelpKwh: Math.round(y.fcHelpKwh || 0),
    hvdcHelpCount: y.hvdcHelpCount || 0,
    hvdcHelpKwh: Math.round(y.hvdcHelpKwh || 0),
    ...(y.surplusKwh > 0 ? { surplusKwh: y.surplusKwh, surplusYen: y.surplusYen || 0, surplusH2: y.surplusH2 || 0 } : {}), // 1.53.0
    ...(y.vreAble > 0 ? { curtail: Math.round(y.curtail || 0), vreAble: Math.round(y.vreAble) } : {}), // 1.54.0
    ...(y.bess ? { bess: Object.fromEntries(Object.entries(y.bess).map(([k, v]) => [k, Math.round(v)])) } : {}), // 1.56.0
    machReplaced: y.machReplaced || 0,
    machByModel: y.machByModel ? { ...y.machByModel } : {},
    goal,
  };
}
function closeYear(G) {
  const prevY = G.years[G.years.length - 1] || null;
  const accepted = G.loads.reduce((a, l) => a + l.kw, 0);
  const era0 = G.yr.era0;
  const y = {
    ...G.yr,
    okRate: G.yr.hours ? G.yr.okH / G.yr.hours : 1,
    accepted,
    era: G.era,
    sameEra: era0 != null && era0 === G.era,
    mode: modeOf(G),
    acRules: !!G.acRules,
    litTotal: Object.keys(G.litTowns || {}).length,
  };
  G.yearSummary = buildYearSummary(G, y, prevY);
  G.years.push(y);
  if (G.years.length > 6) G.years.shift();
  G._closedYears = [...(G._closedYears || []), y].slice(-6);
  if (!G.best || y.profit > G.best.profit) G.best = y;
  note(G, `${y.idx + 1}年目の決算：利益 ${fmtYen(y.profit)}`);
  G.yr = newYear(y.idx + 1, accepted, G.era);
  G._yrPrev = null;
  // 1.11.0 M15（火主水従）・1.12.0 M17（夏の山）・M20（石油危機を越える）：年の変わり目の決算で即判定
  if (missionsOn(G)) {
    G.missions ||= { done: {} };
    for (const mid of ['M15', 'M17', 'M20']) {
      const m = Ms.missionOf(mid);
      if (m && missionOpen(G, m) && !missionDone(G, mid)) {
        const r = missionCheck(G, m, null);
        if (r) achieveMission(G, m, r);
      }
    }
  }
}
// 1.10.3 初めて電気が届いた町へ至る送電線の経路（BFS。演出で光を走らせる線 ID の配列）
export function litPathLines(G, townId, t = G.t) {
  const readyPlants = new Set(G.plants.filter((p) => plantReady(p, t)).map((p) => p.site));
  if (readyPlants.has(townId)) return [];
  const adj = new Map();
  for (const l of G.lines) {
    if (!lineActive(G, l, t)) continue;
    (adj.get(l.a) || adj.set(l.a, []).get(l.a)).push([l.b, l.id]);
    (adj.get(l.b) || adj.set(l.b, []).get(l.b)).push([l.a, l.id]);
  }
  const prev = new Map([[townId, null]]);
  const q = [townId];
  let hit = null;
  while (q.length && !hit) {
    const u = q.shift();
    for (const [v, lid] of adj.get(u) || []) {
      if (prev.has(v)) continue;
      prev.set(v, [u, lid]);
      if (readyPlants.has(v)) { hit = v; break; }
      q.push(v);
    }
  }
  if (!hit) return [];
  const lines = [];
  let cur = hit;
  while (cur !== townId) {
    const [next, lid] = prev.get(cur);
    lines.push(lid);
    cur = next;
  }
  return lines;
}
// 1.10.3 事故・復旧の波及順：起点（事故の地点・発電所など）から送電線のホップ距離順に町を並べる
export function townWaveOrder(G, originIds = [], t = G.t) {
  const starts = originIds.filter(Boolean);
  if (!starts.length) {
    const p = G.plants.find((x) => x.readyAt <= t);
    if (p) starts.push(p.site);
    else starts.push(startId(G));
  }
  const adj = new Map();
  for (const l of G.lines) {
    if (l.readyAt > t) continue;
    (adj.get(l.a) || adj.set(l.a, []).get(l.a)).push(l.b);
    (adj.get(l.b) || adj.set(l.b, []).get(l.b)).push(l.a);
  }
  const dist = new Map();
  const q = [];
  for (const s of starts) if (!dist.has(s)) dist.set(s, 0), q.push(s);
  while (q.length) {
    const u = q.shift();
    const d = dist.get(u);
    for (const v of adj.get(u) || []) if (!dist.has(v)) dist.set(v, d + 1), q.push(v);
  }
  const towns = [...new Set(G.loads.map((l) => l.town))];
  return towns.map((id) => ({ id, hop: dist.has(id) ? dist.get(id) : 99 })).sort((a, b) => a.hop - b.hop);
}

export function fmtKw(kw) {
  if (kw >= 1000) return `${(kw / 1000).toFixed(kw >= 10000 ? 0 : 1).replace(/\.0$/, '')} MW`;
  return `${kw >= 100 ? Math.round(kw) : Math.round(kw * 10) / 10} kW`;
}

// ---- 故障（設計 8章）。確率はゲームの1日あたり → 1時間あたりに直して判定 ----
export function plantFailRate(G, p, t, lc, maint = G.maint) {
  if (isInv(p.type)) return 0; // 1.54.0 1 台ずつは小さく台数が多いので、発電機の事故は入れない
  const age = Math.max(0, (t - p.builtAt) / (24 * YEAR_DAYS));
  const perf = P(p).ac ? (perfNow(G, lc, P(p).perf) + perfNow(G, lc, 'gen')) / 2 : perfNow(G, lc, 'dc');
  return (isCc(p) ? ccUnits(p) : 1) * 0.005 * (1 + 0.1 * age) * (maint === 'defer' ? 2.5 : 1) * (p.proto ? 3 : 1) * (1 - 0.5 * perf) * govFailK(p) * hydroCavK(G, p);
}
export function subFailRate(G, s, t, lc, util = 0, maint = G.maint) {
  const age = Math.max(0, (t - s.builtAt) / (24 * YEAR_DAYS));
  const ovK = G?.acRules ? overFailK(G, s.town) : 1; // 1.62.0 事故の問題の答えも効く
  return 0.002 * (1 + 0.1 * age) * (util > 1.2 ? 3 : 1) * ovK * (s.failUntil > t ? s.failK : 1) * (1 - 0.5 * perfNow(G, lc, 'tr')) * (maint === 'defer' ? 2.5 : 1);
}
export function convFailBase(G, c, t, lc, util = 0, maint = G.maint) {
  const D = CONVS[c.type];
  const age = Math.max(0, (t - c.builtAt) / (24 * YEAR_DAYS));
  return D.fail * (1 + 0.1 * age) * (util > 1.2 ? 3 : 1) * (c.proto ? 3 : 1) * (1 - 0.5 * perfNow(G, lc, 'conv')) * (maint === 'defer' ? 2.5 : 1);
}
export function fcFailBase(G, f, t, lc, maint = G.maint) {
  const D = FCS[f.type];
  const age = Math.max(0, (t - f.builtAt) / (24 * YEAR_DAYS));
  return D.fail * (1 + 0.1 * age) * (f.proto ? 3 : 1) * (1 - 0.5 * perfNow(G, lc, 'fc')) * (maint === 'defer' ? 2.5 : 1);
}
export function hvdcFailRate(G, h, t, lc, maint = G.maint) {
  const age = Math.max(0, (t - h.builtAt) / (24 * YEAR_DAYS));
  return HVDC.fail * (1 + 0.1 * age) * (h.proto ? 3 : 1) * (1 - 0.5 * perfNow(G, lc, HVDC.perf)) * (maint === 'defer' ? 2.5 : 1);
}
// 1.23.0 変電所（変圧器）の故障結果（保護リレーによる停止時間・修理費・ブッフホルツ早期発見）
export function subFailOutcome(s, t, { rawHours, baseCost, protK = 1, ctrlK = 1, earlyRoll = 1 }) {
  const info = subRelayInfo(s, t);
  const baseDur = Math.round(rawHours * protK * ctrlK);
  if (info.buchholz && earlyRoll < SUB_OPTS.buchholz.earlyRate) {
    return {
      early: true,
      dur: SUB_OPTS.buchholz.earlyHours,
      cost: baseCost * SUB_OPTS.buchholz.earlyCostK,
      baseDur,
      baseCost,
      info,
    };
  }
  const dur = Math.round(rawHours * info.diffMul * protK * ctrlK);
  const cost = baseCost * info.diffCostMul;
  return { early: false, dur, cost, baseDur, baseCost, info };
}
// 1.63.0 遮断器で切れなかったとき：町につながる線がまとめて止まる・修理費は線の修理と同じだけ足す
function cbMissReport(G, lc, l, t, name, what = '') {
  const m = cbMiss(G, l, t);
  if (!m) return null;
  const cost = repairCost(l);
  recordRepair(G, cost);
  const top = m.bad.reduce((a, b) => (b.ka > a.ka ? b : a));
  const text = `${what}${m.towns.join('と')}の短絡電流は ${top.ka.toFixed(1)} kA で、遮断器の切れる電流 ${m.ka} kA を超えていた。${m.hit.length ? `上流の遮断器が切り、${m.part ? '同じ母線の' : 'つながる'}線 ${m.hit.length} 本が ${CB_BACKUP_H}時間止まる。` : ''}この線は遮断器の修理で ${CB_BROKEN_H / 24}日止まる。`;
  const inc = raise(G, lc, 'cbFail', { line: l.id, dur: l.downUntil - t, cost, what: text, cool: 6 });
  if (!inc) addReport(G, { title: `${name}の事故を遮断器で切れなかった`, what: text, why: CB_WHY, units: CB_UNITS });
  note(G, `${name}の事故を遮断器で切れなかった（線 ${m.hit.length + 1} 本が停止）`);
  return m;
}
// 1.64.0 線の事故で発電機が脱調したか。S：線を止める前の網（stabBefore）。脱調した発電機は trip に入れる（周波数の計算はこのあとの solve）
function swingReport(G, lc, S, l, t, name, miss, trip) {
  const r = stabAfter(G, S, l, t, { miss: !!miss, sps: techDone(G, 'sps', lc) });
  if (!r) return null;
  const ps = r.off.filter((p) => !trip.has(p.id));
  if (!ps.length) return null;
  const at = [...new Set(ps.map((p) => nodeOf(G, p.site).name))], mw = ps.reduce((a, p) => a + (G.last?.plants?.[p.id] || 0), 0);
  const limit = r.none ? '切れたあとの線では、いまの電気を送りきれなかった' : `切れるまで ${r.sec.toFixed(2)} 秒かかり、保てる限界の ${r.cct.toFixed(2)} 秒を超えた`;
  const head = `${name}の事故で、${[...new Set(r.plants.map((p) => nodeOf(G, p.site).name))].join('・')}の発電機が加速した。${limit}。`;
  const left = stabGraceLeft(G, t);
  if (left > 0) {
    addReport(G, { title: '脱調の決まりの猶予：お知らせ', what: `${head}猶予のあいだなので止まらない。あと ${Math.ceil(left / 24)} 日で、${at.join('・')}の ${ps.length} 台（${fmtKw(mw)}）が止まるようになる。`, why: STAB_WHY, units: STAB_UNITS });
    return null;
  }
  const dur = r.shed ? SHED_H : OOS_H;
  for (const p of ps) (trip.add(p.id), (p._fail = { dur, cost: 0, oos: r.shed ? '電源制限' : '脱調' }));
  G.acc.fails++;
  const what = r.shed
    ? `${head}事故波及防止リレーが、${at.join('・')}の ${ps.length} 台（${fmtKw(mw)}）をすぐ切り離し、残りの ${r.plants.length - ps.length} 台は同期を保った。切った発電機は ${dur}時間止まる。`
    : `${head}${at.join('・')}の ${ps.length} 台（${fmtKw(mw)}）が脱調して切り離され、${dur}時間止まる。`;
  const inc = !r.shed && !miss && raise(G, lc, 'swing', { line: l.id, plants: ps.map((p) => p.id), dur, cost: 0, what, cool: 6 });
  if (!inc) addReport(G, { title: r.shed ? '事故波及防止リレーが発電機を切った' : '線の事故で発電機が脱調した', what, why: STAB_WHY, units: STAB_UNITS });
  note(G, r.shed ? `${name}の事故で、事故波及防止リレーが発電機 ${ps.length} 台を切った` : `${name}の事故で、発電機 ${ps.length} 台が脱調して止まった`);
  return { ...r, inc };
}
export function failures(G, lc, prev) {
  const t = G.t;
  const trip = new Set();
  const shielded = () => {
    if ((G.buffs.shieldUntil || 0) > t) {
      G.buffs.shieldUntil = 0;
      note(G, '予備力の見直しのおかげで、故障1回を被害なしでしのいだ');
      return true;
    }
    return false;
  };
  const prot = 1 - 0.3 * perfNow(G, lc, 'prot'); // 保護の単元の定着で、止まる時間が短くなる
  for (const p of G.plants) {
    if (!p.on || p.downUntil > t) continue;
    if (rnd(G) >= plantFailRate(G, p, t, lc) / 24) continue;
    if (shielded()) continue;
    const cavK = hydroCavK(G, p);
    const cav = cavK > 1 && rnd(G) < (cavK - 1) / cavK;
    let dur = Math.round((24 + 48 * rnd(G)) * prot * ctrlDurK(G, 'plant', p)); // 1.15.0 指令所の段 1：つながった設備は −20%
    let cost = repairCost(p);
    if (cav) {
      dur = Math.round(dur * 1.5);
      cost = cost * 1.5;
    }
    // 1.69.0 コンバインドサイクル：外れるのは 1 軸だけ。多軸型は、1 台しかない蒸気タービンの故障（台数 ＋ 1 回に 1 回）なら全部止まる
    if (isCc(p)) {
      const n = ccUnits(p);
      p.axDown = (p.axDown || []).filter((x) => x.until > t);
      if (n - p.axDown.length > 1 && !(ccMulti(p) && rnd(G) < 1 / (n + 1))) {
        cost /= n;
        recordRepair(G, cost);
        G.acc.fails++;
        p.axDown.push({ at: t, until: t + dur });
        const nm = nodeOf(G, p.site).name;
        note(G, `${nm}のコンバインドサイクル：${ccMulti(p) ? 'ガスタービン' : '軸'} 1 台が故障（残りの ${n - p.axDown.length} 台は運転・${dur}時間停止）`);
        addReport(G, { title: `${nm}のコンバインドサイクルで 1 台だけ故障`, what: `${nm}（${fmtKw(p.kw)}・${n} 台）で、${ccMulti(p) ? 'ガスタービン' : 'ガスタービンと蒸気タービンの軸'} 1 台（${fmtKw(p.kw / n)}）が故障した。残りの ${n - p.axDown.length} 台は動き続ける。直るまで ${dur} 時間。`, why: '台数を分けてあると、1 台の故障や点検が、ほかの台に広がらない', units: ['generation-U07', 'denken3-denryoku-U02'], ok: true });
        continue;
      }
      delete p.axDown;
    }
    recordRepair(G, cost);
    G.acc.fails++;
    trip.add(p.id);
    p._fail = { dur, cost, ...(cav ? { cav: true } : {}) };
  }
  for (const l of G.lines) {
    if (l.cDown?.length) l.cDown = l.cDown.filter((x) => (x?.until ?? x) > t);
    if (l.hzTrip || l.readyAt > t || lineCircuits(l, t) <= 0) continue;
    // 1.14.1 海底ケーブルの損傷（交流のケーブル部分。鉄塔の海峡線は対象外）：1回線だけ 30 日止まる
    if (l.cableKm > 0) {
      const cutRate = cableCutRate(l, t);
      if (cutRate > 0 && rnd(G) < cutRate / 24) {
        if (shielded()) continue;
        const dur = 24 * CABLE_CUT_DAYS;
        const cost = cableRepairCost(l, false);
        const cDownId = `D${G.nextId++}`, stab = stabBefore(G, l, t);
        (l.cDown ||= []).push({ id: cDownId, until: t + dur, cause: 'anchor' });
        l.downCause = 'anchor';
        recordRepair(G, cost);
        G.acc.fails++;
        const rem = lineCircuits(l, t);
        const name = lineName(G, l);
        const what = `${name}の海底ケーブルが船の錨や漁具で傷つき、${rem > 0 ? `1回線が止まった（残りの${rem}回線で送電中）` : '止まった（全回線停止）'}。`;
        const inc = raise(G, lc, 'cableCut', { line: l.id, cDownId, dur, cost, what, cool: 6 });
        if (!inc) addReport(G, { title: `${name}の海底ケーブル損傷`, what: `${what}修理に ${CABLE_CUT_DAYS}日。`, why: CABLE_CUT_WHY, units: INCIDENTS.cableCut.units });
        note(G, `${name}の海底ケーブルが損傷（${CABLE_CUT_DAYS}日停止）`);
        swingReport(G, lc, stab, l, t, name, cbMissReport(G, lc, l, t, name), trip);
        continue;
      }
    }
    // 1.61.0 地中ケーブルの故障：1 回線だけ 10 日止まる（天気によらない）
    if (l.ugKm > 0 && rnd(G) < ugFailRate(G, l, t, lc) / 24) {
      if (shielded()) continue;
      const stab = stabBefore(G, l, t);
      (l.cDown ||= []).push({ id: `D${G.nextId++}`, until: t + 24 * UG_DAYS, cause: 'ug' });
      l.downCause = 'ug';
      recordRepair(G, repairCost(l) * ugShare(l));
      G.acc.fails++;
      const rem = lineCircuits(l, t), name = lineName(G, l);
      addReport(G, { title: `${name}の地中ケーブルが故障`, what: `${name}の地中の部分が故障し、${rem > 0 ? `1 回線が止まった（残りの ${rem} 回線で送電中）` : '止まった（全回線停止）'}。直るまで ${UG_DAYS} 日。`, why: UG_WHY, units: UG_UNITS });
      note(G, `${name}の地中ケーブルが故障（${UG_DAYS}日停止）`);
      swingReport(G, lc, stab, l, t, name, cbMissReport(G, lc, l, t, name), trip);
      continue;
    }
    if (l.ugKm > 0 && ugAll(l)) continue; // 架空の部分がない
    const hz = lineHazard(G, l, t, lc);
    if (rnd(G) >= hz.perDay / 24) continue;
    if (shielded()) continue;
    const cause = pickWeighted(G, [['other', 1], ['thunder', hz.m.thunder - 1], ['coast', hz.m.coast - 1], ['snow', hz.m.snow - 1]]);
    const dur = Math.round((12 + 36 * rnd(G)) * prot * (optOn(l, 'petersen', t) && cause === 'other' ? LINE_OPTS.petersen.k : 1) * ctrlDurK(G, 'line', l));
    const cost = repairCost(l);
    const stab = stabBefore(G, l, t); // 1.64.0 線を止める前の網
    const circuit = lineCircuits(l, t) >= 2; // 2回線以上あれば、止まるのは1回線
    const useC1 = circuit || (l.upAt > t && l.n >= 2 && !(l.c1Until > t));
    if (useC1) l.c1Until = t + dur;
    else l.downUntil = t + dur;
    l.downCause = cause; // 1.8.2 詳細の見出しの絵（雷・塩害・雪・そのほか）
    recordRepair(G, cost);
    G.acc.fails++;
    const name = lineName(G, l);
    const why = { other: '設備の故障', thunder: '雷', coast: '塩害（がいしの汚れ）', snow: '着雪・ギャロッピング' }[cause];
    const info = { line: l.id, dur, cost, circuit: useC1, what: `${name}が${why}で止まった（${circuit ? '1回線' : '全回線'}）。` };
    // 1.67.3 閃絡・再閉路・相間短絡の問題は交流の架空線の話。直流 200 V の配電線の故障は、報告書だけにする
    const key = LINES[l.kind].dc ? null : cause === 'thunder' ? (optOn(l, 'gw', t) ? 'backFlash' : 'lightning') : cause === 'coast' ? 'salt' : cause === 'snow' ? 'gallop' : G.era >= 4 && l.km >= 50 && !optOn(l, 'petersen', t) ? 'arc' : null;
    // 1.15.0 搬送の途絶：今の事故（key）がないときだけ。電力線搬送の付いた線が全回線止まり、指令所から届かなくなった発電所があるとき
    const miss = cbMissReport(G, lc, l, t, name, info.what); // 1.63.0 切れなかったら、事故の問題ではなくこの報告を出す
    const swing = swingReport(G, lc, stab, l, t, name, miss, trip); // 1.64.0
    const lost = key || miss || swing?.inc ? [] : carrierLost(G, l, t);
    if (miss) {
      // 報告は cbMissReport で出した
    } else if (swing?.inc) {
      // 事故の問題は脱調の方だけ出す。線の修理は報告書で
      addReport(G, { title: `${name}の故障`, what: `${info.what}修理に ${dur}時間。`, why, units: INCIDENTS[key || 'lightning'].units });
    } else if (lost.length) {
      const cWhat = `${info.what}この線の電力線搬送も途切れ、${lostNames(G, lost)}へ指令所から連絡がつかない。`;
      const cinc = raise(G, lc, 'carrierDown', { ...info, what: cWhat, cool: 6 });
      if (!cinc) addReport(G, { title: `${name}の故障（搬送の途絶）`, what: `${cWhat}修理に ${dur}時間。`, why: CARRIER_WHY, units: INCIDENTS.carrierDown.units });
    } else {
      const inc = key && raise(G, lc, key, { ...info, cool: 6 });
      if (!inc) addReport(G, { title: `${name}の故障`, what: `${info.what}修理に ${dur}時間。`, why, units: INCIDENTS[key || 'lightning'].units });
    }
    note(G, `${name}が${why}で止まった`);
    // 1.14.0 転流失敗：交流の線が故障したとき、その地点につながる他励式の変換器（FC・直流送電）も 1 時間止まる
    if (!LINES[l.kind].dc) {
      const ends = new Set([l.a, l.b]);
      const devs = [
        ...(G.fcs || []).filter((f) => ends.has(f.site) && f.readyAt <= t && f.downUntil <= t).map((f) => ({ dev: f, isHvdc: false, dName: `${nodeOf(G, f.site).name}の${FCS[f.type].short}` })),
        ...(G.hvdcs || []).filter((h) => (ends.has(h.a) || ends.has(h.b)) && h.readyAt <= t && h.downUntil <= t).map((h) => ({ dev: h, isHvdc: true, dName: hvdcName(G, h) })),
      ];
      for (const { dev, isHvdc, dName } of devs) {
        if ((G.buffs.commFailOkUntil || 0) > t) {
          addReport(G, { title: `${dName}の転流失敗（すぐ復帰）`, what: `${name}の故障で電圧が下がったが、制御で早く立ち直り、停止なしで済んだ。`, why: COMMFAIL_WHY, units: INCIDENTS.commFail.units, ok: true });
          continue;
        }
        dev.downUntil = Math.max(dev.downUntil || 0, t + 1);
        dev.downWhy = '転流失敗';
        const cWhat = `${name}の故障で交流の電圧が落ち、${dName}で転流失敗が起きた。`;
        const cinc = raise(G, lc, 'commFail', { ...(isHvdc ? { hvdc: dev.id } : { fc: dev.id }), dur: 1, cost: 0, what: cWhat, cool: 6 });
        if (!cinc) addReport(G, { title: `${dName}の転流失敗`, what: `${cWhat}1時間送れない。`, why: COMMFAIL_WHY, units: INCIDENTS.commFail.units });
        note(G, `${dName}で転流失敗（1時間停止）`);
      }
    }
  }
  busHour(G, lc, t, { trip, prot, shielded }); // 1.77.0 母線の事故と点検
  for (const s of G.subs) {
    if (s.readyAt > t || s.downUntil > t) continue;
    const util = prev?.subs?.[s.town] || 0;
    const rate = subFailRate(G, s, t, lc, util);
    if (rnd(G) >= rate / 24) continue;
    if (shielded()) continue;
    const rawHours = 24 + 48 * rnd(G);
    const earlyRoll = optOn(s, 'buchholz', t) ? rnd(G) : 1;
    const ctrlK = ctrlDurK(G, 'sub', s);
    const out = subFailOutcome(s, t, { rawHours, baseCost: repairCost(s), protK: prot, ctrlK, earlyRoll });
    const { dur, cost, baseDur, info } = out;
    s.downUntil = t + dur;
    s.trBrk = s.downUntil; // 1.68.0 変圧器の故障（V 結線にできる）
    s.brkUse = util * G.subs.filter((x) => x.town === s.town && x.readyAt <= t && (x === s || x.downUntil <= t)).reduce((a, x) => a + subMva(x, t), 0); // 直前に通っていた電気（MVA）
    delete s.vv;
    s.reEnergize = true;
    delete s.downWhy;
    recordRepair(G, cost);
    G.acc.fails++;
    const name = `${nodeOf(G, s.town).name}の変電所`;
    const repUnits = [...new Set([...INCIDENTS.trLoss.units, ...GATES.prot])];
    const overTxt = util > 1.2 ? '定格の 120% を超えて使っていた。' : '';
    if (out.early) {
      addReport(G, {
        title: `${name}の変圧器を計画停止（ブッフホルツ警報）`,
        what: `${name}の変圧器（${s.mva} MVA）でブッフホルツ継電器がガスを検知し、大きな故障になる前に計画的に止めた。修理 ${dur}時間（付けていなければ ${baseDur}時間）・修理費 2 割。${overTxt}`,
        why: util > 1.2 ? '過負荷による異常の早期発見' : 'ブッフホルツ継電器による早期発見',
        ok: true,
        units: repUnits,
      });
      note(G, `${name}の変圧器をブッフホルツ警報で計画停止（${dur}時間）`);
    } else if (info.diff) {
      const relName = info.staticRelay ? '静止形の比率差動リレー' : '比率差動リレー';
      const costPct = Math.round(info.diffCostMul * 10);
      addReport(G, {
        title: `${name}の変圧器が故障`,
        what: `${name}の変圧器（${s.mva} MVA）が止まった。${relName}で早く切れたので、修理 ${dur}時間（付けていなければ ${baseDur}時間）・修理費 ${costPct} 割。${overTxt}`,
        why: util > 1.2 ? '過負荷' : '設備の故障',
        units: repUnits,
      });
      note(G, `${name}の変圧器が故障`);
    } else {
      const buchNote = info.buchholz ? 'ブッフホルツの警報より先に故障が進んだ。' : '';
      addReport(G, {
        title: `${name}の変圧器が故障`,
        what: `${name}の変圧器（${s.mva} MVA）が止まった。修理に ${dur}時間。${buchNote}${overTxt}`,
        why: util > 1.2 ? '過負荷' : '設備の故障',
        units: repUnits,
      });
      note(G, `${name}の変圧器が故障`);
    }
  }
  for (const c of G.convs || []) {
    if (c.readyAt > t || c.downUntil > t) continue;
    const D = CONVS[c.type];
    const util = prev?.convs?.[c.town] || 0;
    const base = convFailBase(G, c, t, lc, util);
    const ab = arcBackRate(G, c, 'conv', util, t, lc);
    if (ab > 0 && rnd(G) < ab / 24) {
      if (shielded()) continue;
      const dur = 6; // 電鉄用の水銀整流器の逆弧：標準 6 時間
      const cost = repairCost(c);
      c.downUntil = t + dur;
      recordRepair(G, cost);
      G.acc.fails++;
      const name = `${nodeOf(G, c.town).name}の${D.short}`;
      const what = `${name}（${fmtKw(c.kw)}）で逆弧が起き、保護で止まった。`;
      const inc = raise(G, lc, 'arcBack', { conv: c.id, town: c.town, dur, cost, what, cool: 6 });
      if (!inc) addReport(G, { title: `${name}の逆弧`, what: `${what}修理に ${dur}時間。`, why: ARCBACK_WHY, units: INCIDENTS.arcBack.units });
      note(G, `${name}で逆弧`);
      continue;
    }
    const normRate = c.type === 'mercury' ? base * 0.5 : base;
    if (rnd(G) >= normRate / 24) continue;
    if (shielded()) continue;
    const dur = Math.round((24 + 48 * rnd(G)) * prot);
    const cost = repairCost(c);
    c.downUntil = t + dur;
    recordRepair(G, cost);
    G.acc.fails++;
    const name = `${nodeOf(G, c.town).name}の${D.short}`;
    addReport(G, { title: `${name}が故障`, what: `${name}（${fmtKw(c.kw)}）が止まった。修理に ${dur}時間。`, why: '設備の故障', units: GATES.conv });
    note(G, `${name}が故障`);
  }
  for (const f of G.fcs || []) {
    if (f.readyAt > t || f.downUntil > t) continue;
    const D = FCS[f.type];
    const util = prev?.fcs?.[f.site]?.util || 0;
    const base = fcFailBase(G, f, t, lc);
    const ab = arcBackRate(G, f, 'fc', util, t, lc);
    if (ab > 0 && rnd(G) < ab / 24) {
      if (shielded()) continue;
      const dur = 12; // FC の水銀整流器の逆弧：標準 12 時間
      const cost = repairCost(f);
      f.downUntil = t + dur;
      recordRepair(G, cost);
      G.acc.fails++;
      const name = `${nodeOf(G, f.site).name}の${D.short}`;
      const what = `${name}（${fmtKw(f.kw)}）で逆弧が起き、保護で止まった。`;
      const inc = raise(G, lc, 'arcBack', { fc: f.id, dur, cost, what, cool: 6 });
      if (!inc) addReport(G, { title: `${name}の逆弧`, what: `${what}修理に ${dur}時間。`, why: ARCBACK_WHY, units: INCIDENTS.arcBack.units });
      note(G, `${name}で逆弧`);
      continue;
    }
    const normRate = D.arcBack ? base * 0.5 : base;
    if (rnd(G) >= normRate / 24) continue;
    if (shielded()) continue;
    const dur = Math.round((24 + 48 * rnd(G)) * prot);
    const cost = repairCost(f);
    f.downUntil = t + dur;
    recordRepair(G, cost);
    G.acc.fails++;
    const name = `${nodeOf(G, f.site).name}の${D.short}`;
    addReport(G, { title: `${name}が故障`, what: `${name}（${fmtKw(f.kw)}）が止まった。修理に ${dur}時間。`, why: '設備の故障', units: GATES.fc });
    note(G, `${name}が故障`);
  }
  for (const h of G.hvdcs || []) {
    if (h.readyAt > t || h.downUntil > t) continue;
    // 1.14.1 海底ケーブルの損傷（直流のケーブル部分）：その直流線が 30 日止まる
    if (h.cableKm > 0) {
      const cutRate = cableCutRate(h, t);
      if (cutRate > 0 && rnd(G) < cutRate / 24) {
        if (shielded()) continue;
        const dur = 24 * CABLE_CUT_DAYS;
        const cost = cableRepairCost(h, true);
        h.downUntil = t + dur;
        h.downWhy = '海底ケーブル損傷';
        recordRepair(G, cost);
        G.acc.fails++;
        const name = hvdcName(G, h);
        const what = `${name}の海底ケーブルが船の錨や漁具で傷つき、止まった。`;
        const inc = raise(G, lc, 'cableCut', { hvdc: h.id, dur, cost, what, cool: 6 });
        if (!inc) addReport(G, { title: `${name}の海底ケーブル損傷`, what: `${what}修理に ${CABLE_CUT_DAYS}日。`, why: CABLE_CUT_WHY, units: INCIDENTS.cableCut.units });
        note(G, `${name}の海底ケーブルが損傷（${CABLE_CUT_DAYS}日停止）`);
        continue;
      }
    }
    const rate = hvdcFailRate(G, h, t, lc);
    if (rnd(G) >= rate / 24) continue;
    if (shielded()) continue;
    const dur = Math.round((24 + 48 * rnd(G)) * prot);
    const cost = repairCost(h);
    h.downUntil = t + dur;
    delete h.downWhy;
    recordRepair(G, cost);
    G.acc.fails++;
    const name = hvdcName(G, h);
    addReport(G, { title: `${name}が故障`, what: `${name}（${fmtKw(h.kw)}）が止まった。修理に ${dur}時間。`, why: '設備の故障', units: INCIDENTS.commFail.units });
    note(G, `${name}が故障`);
  }
  return trip;
}
// 1.13.0 水銀整流器の逆弧の起きやすさ（1日あたり）：水銀の FC と電鉄用の水銀整流器だけ。重い負荷（容量の 90% 以上）で 2 倍
export function arcBackRate(G, dev, kind, util, t = G.t, lc = null, maint = G.maint) {
  if (kind === 'fc') {
    const D = FCS[dev?.type];
    if (!D?.arcBack) return 0;
    const age = Math.max(0, (t - (dev.builtAt || 0)) / (24 * YEAR_DAYS));
    const base = D.fail * (1 + 0.1 * age) * (dev.proto ? 3 : 1) * (1 - 0.5 * (lc ? perfNow(G, lc, 'fc') : 0)) * (maint === 'defer' ? 2.5 : 1);
    return base * 0.5 * (util >= 0.9 ? 2 : 1);
  }
  if (kind === 'conv') {
    if (dev?.type !== 'mercury') return 0;
    const D = CONVS.mercury;
    const age = Math.max(0, (t - (dev.builtAt || 0)) / (24 * YEAR_DAYS));
    const base = D.fail * (1 + 0.1 * age) * (util > 1.2 ? 3 : 1) * (dev.proto ? 3 : 1) * (1 - 0.5 * (lc ? perfNow(G, lc, 'conv') : 0)) * (maint === 'defer' ? 2.5 : 1);
    return base * 0.5 * (util >= 0.9 ? 2 : 1);
  }
  return 0;
}
export function lineName(G, l) {
  return `${nodeOf(G, l.a).name}〜${nodeOf(G, l.b).name}の${lineShort(l)}`;
}

// ---- 1.8.0 周波数の違う網と脱調（禁止はしない。結果は物理で返す） ----
// 交流の線に電気が入るとき（完成・修理のあと・変電所ができたとき・入れ直し）、その線が「交流の発電機のある網どうしで周波数の違うもの」を
// 結ぶ形になったら、その線は保護装置で切れる（l.hzTrip。網の計算から外す。撤去・入れ直しはできる）。
// 判定の順：前から電気が入っていた線（l.inAt の古い順）を先に、新しく入る線をあとに。発電機は完成したものだけを数える
// （工事中の発電機が完成して網が2つの周波数になったときは、あとからつながる側の線が切れる）。
// 事故 outOfStep は同じ線で 24 時間に1回まで。切れた刻みは、両側の網の周波数の乱れ（±0.5 Hz。品質の低下と同じ扱い。負荷遮断はしない）
export const OOS_X = 0.5;
export function hzCheck(G, lc, t) {
  const live = withSubsMemo(G, () => G.lines.filter((l) => !LINES[l.kind].dc && !l.hzTrip && lineActive(G, l, t)));
  const liveS = new Set(live);
  for (const l of G.lines) if (l.inAt != null && !liveS.has(l)) delete l.inAt;
  if (!live.length) return [];
  const up = new Map(), hz = new Map();
  const split = splitSites(G);
  const find = (x) => {
    if (!up.has(x)) up.set(x, x);
    let r = x;
    while (up.get(r) !== r) r = up.get(r);
    while (up.get(x) !== r) {
      const n = up.get(x);
      up.set(x, r);
      x = n;
    }
    return r;
  };
  for (const p of G.plants) {
    if (!PLANTS[p.type].ac || p.readyAt > t) continue;
    const ph = p.dualHz ? p.dualSide || p.hz : p.hz;
    if (!ph) continue;
    const vp = plantVNodeS(G, split, p);
    if (!hz.has(find(vp))) hz.set(find(vp), ph);
  }
  live.sort((a, b) => (a.inAt ?? Infinity) - (b.inAt ?? Infinity) || 0);
  const out = [];
  for (const l of live) {
    const va = lineVEndS(split, l, 'a'), vb = lineVEndS(split, l, 'b');
    const ra = find(va), rb = find(vb);
    if (ra === rb) continue;
    const ha = hz.get(ra), hb = hz.get(rb);
    if (ha && hb && ha !== hb) {
      // つながっていた両側の地点（このときの網。あとの線でつながる分は含めない）
      const side = new Set([...up.keys()].filter((v) => find(v) === ra || find(v) === rb));
      out.push({ l, va, vb, ha, hb, side });
      continue;
    }
    up.set(ra, rb);
    if (!hb && ha) hz.set(rb, ha);
    if (l.inAt == null) l.inAt = t;
  }
  for (const x of out) tripHz(G, lc, t, x);
  return out;
}
function tripHz(G, lc, t, { l, va, vb, ha, hb, side }) {
  l.hzTrip = true;
  l.hzAt = t;
  l.hzPair = [nodeOf(G, l.a).name, ha, nodeOf(G, l.b).name, hb];
  delete l.inAt;
  (G._oos ||= []).push({ a: l.a, b: l.b, va: va || l.a, vb: vb || l.b, ha, hb }); // この刻みの周波数の乱れ（oosDisturb）
  const name = lineName(G, l);
  note(G, `${name}が脱調で切れた（${ha} Hz と ${hb} Hz の網をつないだ）`);
  if (l.oosAt != null && t - l.oosAt < 24) return; // 同じ線の事故は 24 時間に1回まで
  l.oosAt = t;
  const what = `${name}に電気が入り、${ha} Hz の網と ${hb} Hz の網がつながった。脱調して、保護装置が線を切った。`;
  // 標準の被害（答えずに1日）：つながっていた両側で、いちばん大きい交流の発電機の修理 1 日
  const big = G.plants.filter((p) => PLANTS[p.type].ac && !isInv(p.type) && plantReady(p, t) && (side.has(plantVNode(G, p)) || side.has(p.site))).sort((a, b) => b.kw - a.kw)[0];
  const inc = raise(G, lc, 'outOfStep', { line: l.id, what, cool: 1 });
  if (inc && big) {
    const cost = repairCost(big);
    Object.assign(inc, { plant: big.id, dur: 24, cost, what: `${what}${nodeOf(G, big.site).name}の${P(big).short}（${fmtKw(big.kw)}）が脱調の衝撃を受け、点検で止まっている。` });
    big.downUntil = t + 24;
    big.on = false;
    big.onAt = null;
    big.offAt = null;
    recordRepair(G, cost);
  }
  if (!inc) addReport(G, { title: `${name}が脱調で切れた`, what: `${what}線は切れたまま（線の詳細から入れ直せる）。`, why: OOS_WHY, units: INCIDENTS.outOfStep.units });
}
// 切れた刻み：両側の網（50 Hz・60 Hz）の周波数の乱れ。高い周波数の網は下がり、低い網は上がる向き
export function oosDisturb(G, sol) {
  const list = G._oos;
  if (list?.length) {
    delete G._oos;
    for (const r of sol.results) {
      if (r.net.dc || !r.net.plants.length) continue;
      const vs = r.net.vnodes || r.net.nodes;
      const hit = list.find((o) => vs.includes(o.va) || vs.includes(o.vb));
      if (!hit) continue;
      const sign = r.hz === Math.max(hit.ha, hit.hb) ? -1 : 1;
      r.x = sign * Math.max(Math.abs(r.x || 0), OOS_X);
      r.oos = true;
    }
  }
  const bcList = G._badCodeX;
  if (bcList?.length) {
    delete G._badCodeX;
    for (const r of sol.results) {
      if (r.net.dc) continue;
      const vs = r.net.vnodes || r.net.nodes;
      const hit = bcList.find((b) => vs.includes(b.vnode) || r.net.nodes.includes(b.site));
      if (!hit) continue;
      if (Math.abs(hit.x) >= Math.abs(r.x || 0)) r.x = hit.x;
    }
  }
}
// 線の詳細の「入れ直す」：周波数が違うままなら、すぐにまた切れる（事故は同じ線で 24 時間に1回まで）。そろっていれば入る
export function recloseLine(G, lc, id) {
  const l = G.lines.find((x) => x.id === id);
  if (!l || !l.hzTrip) return { ok: false, why: '切れている線ではない' };
  delete l.hzTrip;
  delete l.hzAt;
  delete l.hzPair;
  const out = hzCheck(G, lc, G.t);
  const again = out.some((x) => x.l === l);
  return { ok: true, again, live: !again && lineActive(G, l, G.t) };
}

// ---- 1.10.0 周波数をそろえる工事（九州の 60 Hz 統一 第1期 1949〜1951・第2期 1954〜1960 に準じる。S17） ----
// 交流の網（線でつながった範囲。acComponent）の交流の発電機の周波数を、もう一方（50 Hz ↔ 60 Hz）に変える。戦後復興（E4b）から、昭和前期では試作（費用 3 倍）。
// 費用（円の側の基準。コインは COIN_K 倍）＝網の交流の発電機の建設費の合計 × 0.3 ＋ 網の変電所の建設費の合計 × 0.1（発電機の改造と、変圧器・需要家の機器の取り替え）。
// 工期＝ゲームの 20 日 ＋ 発電機 1 台につき 5 日。工事の間、その発電機の出力の上限は 8 割（順に止めて改造する）。
// 変えるのは工事を始めた時点の網の発電機だけ（工事中に網が分かれた・ほかの網とつながった・発電所を建てた、などは見ない。建てた発電所は元の周波数のまま）。
// 終わったら、周波数違いで切れていた線は 1.8.0 の決まりどおり「入れ直す」で入れられる（自動では入れない）
export const HZCONV = { era: 5, plantK: 0.3, subK: 0.1, days: 20, perPlant: 5, capK: 0.8, gates: ['hzConv'], masteredGate: true, perf: 'freq' };
export const otherHz = (hz) => (hz === 50 ? 60 : hz === 60 ? 50 : null);
export const hzWorkOf = (G, plantId) => (G.hzWork || []).find((w) => w.plants.includes(plantId) && w.until > G.t) || null;
// その地点の交流の網で、変える発電機と、数える変電所
export function hzConvTarget(G, id) {
  const nodes = acComponent(G, id);
  const from = netHz(G, id);
  const plants = from ? G.plants.filter((p) => PLANTS[p.type].ac && p.hz === from && nodes.has(p.site)) : [];
  const subs = G.subs.filter((x) => nodes.has(x.town));
  return { nodes, from, to: otherHz(from), plants, subs };
}
// 1.81.0 周波数の決まった発電機のある交流の網の一覧（需給・運転のパネルから工事を開くとき）。id＝その網を指す地点（需要のいちばん大きい町、なければ発電所の地点）
export function hzNets(G) {
  const out = [], seen = new Set();
  const kwAt = new Map();
  for (const l of G.loads || []) kwAt.set(l.town, (kwAt.get(l.town) || 0) + l.kw);
  for (const p of G.plants) {
    if (!PLANTS[p.type].ac || !p.hz || seen.has(p.id)) continue;
    const T = hzConvTarget(G, p.site);
    if (!T.plants.includes(p)) continue; // 両サイクル・分割地点の反対側など、この地点からは指せない発電機
    for (const x of T.plants) seen.add(x.id);
    const big = [...T.nodes].filter((n) => kwAt.has(n)).sort((a, b) => kwAt.get(b) - kwAt.get(a))
      .find((n) => { const X = hzConvTarget(G, n); return X.from === T.from && X.plants.length === T.plants.length; });
    const kw = [...T.nodes].reduce((a, n) => a + (kwAt.get(n) || 0), 0);
    out.push({ id: big || p.site, hz: T.from, to: T.to, nodes: T.nodes, plants: T.plants, kw, work: T.plants.map((x) => hzWorkOf(G, x.id)).find(Boolean) || null });
  }
  return out.sort((a, b) => b.kw - a.kw);
}
export function quoteHzConv(G, lc, id) {
  const st = eraStatus(G, HZCONV.era, 0, lc);
  if (st === 'no') return { ok: false, why: 'まだ先の時代の工事（戦後復興から。昭和前期は試作）', era: true };
  const T = hzConvTarget(G, id);
  if (!T.from || !T.plants.length) return { ok: false, why: 'この地点の交流の網に、周波数の決まった交流の発電機がない' };
  if (T.plants.some((p) => hzWorkOf(G, p.id))) return { ok: false, why: 'この網は、周波数をそろえる工事の最中', busy: true };
  const gc = gateCheck(lc, HZCONV.gates, !!HZCONV.masteredGate);
  if (gc) return { ...gc, from: T.from, to: T.to };
  const proto = st === 'proto';
  const base = Math.max(50, Math.round((T.plants.reduce((a, p) => a + p.cost, 0) * HZCONV.plantK + T.subs.reduce((a, x) => a + x.cost, 0) * HZCONV.subK) * (proto ? 3 : 1)));
  const equipEra = Math.max(2, ...T.plants.map((p) => plantEra(p.type, p.kw)), ...T.subs.map((s) => subSizeEra(s.mva)));
  const pr = buildPrice(base, equipEra, lc, HZCONV.perf);
  const days = HZCONV.days + HZCONV.perPlant * T.plants.length;
  return { ok: true, ...pr, base, days, hours: days * 24, proto, from: T.from, to: T.to, plants: T.plants.map((p) => p.id), subs: T.subs.length, node: id, capK: HZCONV.capK };
}
export function startHzConv(G, lc, id) {
  const q = quoteHzConv(G, lc, id);
  if (!q.ok) return q;
  const w = { id: `H${G.nextId++}`, node: id, from: q.from, to: q.to, plants: q.plants, at: G.t, until: G.t + q.hours, cost: q.base, proto: q.proto };
  G.hzWork = [...(G.hzWork || []), w];
  for (const p of G.plants) if (q.plants.includes(p.id)) p.convUntil = w.until;
  note(G, `${nodeOf(G, id).name}の網で、周波数をそろえる工事（${q.from} Hz → ${q.to} Hz）を始めた`);
  addReport(G, { title: `周波数をそろえる工事を始めた（${q.from} Hz → ${q.to} Hz）`, what: `${nodeOf(G, id).name}の網の交流の発電機 ${q.plants.length}台を ${q.to} Hz に改造する。工期 ${q.days}日。工事の間、その発電機の出力は 8 割まで（順に止めて改造するため）。`, units: HZCONV_UNITS });
  return { ...q, work: w };
}
export const HZCONV_UNITS = ['circuit-b-U13', 'power-system-U03'];
// 工事の完成（step の最初）
export function hzConvHour(G) {
  const t = G.t;
  const done = (G.hzWork || []).filter((w) => w.until <= t);
  if (!done.length) return;
  G.hzWork = G.hzWork.filter((w) => w.until > t);
  for (const w of done) {
    let n = 0;
    for (const p of G.plants) {
      if (!w.plants.includes(p.id)) continue;
      p.hz = w.to;
      delete p.convUntil;
      n++;
    }
    G.hzConvDone = (G.hzConvDone || 0) + 1;
    G.hzConvLast = { node: w.node, from: w.from, to: w.to, n, t };
    const name = nodeOf(G, w.node)?.name || '';
    note(G, `${name}の網を ${w.to} Hz にそろえた`);
    const tripped = G.lines.some((l) => l.hzTrip);
    addReport(G, { title: `${name}の網を ${w.to} Hz にそろえた`, what: `周波数をそろえる工事が終わった（${w.from} Hz → ${w.to} Hz、発電機 ${n}台）。発電機の出力の上限も元に戻った。${w.to} Hz の網と交流の線でつなげる。${tripped ? '周波数違いで切れていた線は、線の詳細の「入れ直す」で入れ直せる（周波数がそろっていれば入る）。' : ''}`, units: HZCONV_UNITS, ok: true });
  }
}

// ---- 1.8.0 史実モードのミッション（データと答え合わせの文は gridmission.js） ----
// 出すのは史実モードの日本列島の系統だけ（古い島・自由モード・デモ・練習の東京では出さない）。時代が進む条件にはしない
// 判定はゲームの1日（0時）に、前の日の結果（G.day：町ごとの需要・届いた量・直流から届いた量、発電所ごとの発電量、売電）で確かめる
export const missionsOn = (G) => !!G && isJapan(G) && modeOf(G) === 'history' && !G.noMissions;
export const missionOpen = (G, m) => m.era <= G.era;
export const missionDone = (G, id) => !!G?.missions?.done?.[id];
export const newMissions = (G, from, to) => (missionsOn(G) ? Ms.MISSIONS.filter((m) => m.era > from && m.era <= to) : []);
const newDay = () => ({ h: 0, rev: 0, towns: {}, plants: {}, lines: {} });
// 1刻みごとに、その日の結果を積み上げる（step の最後）
export function missionHour(G, last, bad) {
  const d = (G.day ||= newDay());
  d.h++;
  d.rev += last.rev || 0;
  for (const [n, x] of Object.entries(last.towns)) {
    const v = (d.towns[n] ||= [0, 0, 0]);
    v[0] += x.d;
    v[1] += x.d * x.r;
    v[2] += x.dc || 0;
  }
  for (const [id, o] of Object.entries(last.plants)) if (o > 0) d.plants[id] = (d.plants[id] || 0) + o;
  // 1.10.0 M10：関門の線（下関〜小倉・八幡の交流の線）に電気が流れたか
  if (!missionDone(G, 'M10')) {
    d.lines ||= {};
    for (const l of G.lines) if (isKanmon(l.a, l.b) && !LINES[l.kind].dc && (last.lines[l.id]?.p || 0) > 1e-3) d.lines[l.id] = (d.lines[l.id] || 0) + last.lines[l.id].p;
  }
  const e = G.events.find((x) => x.key === 'drought' && x.mWatch && x.until > last.t);
  if (e) {
    if (bad) e.mBad++;
    e.mServed += last.served || 0;
    if (restrictOn(G)) e.mRH = (e.mRH || 0) + 1; // 1.10.0 M12：渇水の間に使用制限を使った時間
  }
  const oe = G.events.find((x) => x.key === 'oilShock' && x.mWatch && x.until > last.t);
  if (oe) {
    if (bad) oe.mBad++;
    oe.mServed += last.served || 0;
  }
  // 1.12.0 M18（揚水で山を受ける）：夜（22〜6時）にくみ上げ、24時間以内の昼（10〜17時）に出す
  const h = ((last.t % 24) + 24) % 24;
  if ((h >= 22 || h <= 6) && (last.pump || 0) > 1e-6) G.pumpNightAt = last.t;
  if (h >= 10 && h <= 17 && (last.pumpedGen || 0) > 1e-6 && G.pumpNightAt != null && last.t - G.pumpNightAt <= 24) d.pumpedCycle = true;
  // 1.13.0 M22・M24：佐久間・新信濃の FC が 50/60 Hz を結んで動いているか
  if (last.fcs?.sakuma?.status === 'ok') d.sakumaFc = true;
  if (last.fcs?.shinshinano?.status === 'ok') d.shinshinanoFc = true;
  // 1.14.0 M25（中四幹線で本州・四国が同網）・M27（北本送電）・M28（4島すべて連系）
  const chushiL = G.lines.find((l) => isChushi(l.a, l.b) && !LINES[l.kind].dc && lineActive(G, l, last.t));
  if (chushiL && (last.lines[chushiL.id] || G.plants.some((p) => P(p).ac && plantReady(p, last.t) && acComponent(G, chushiL.a).has(p.site)))) d.chushi = true;
  if ((G.hvdcs || []).some((x) => isHokuhon(x.a, x.b) && (last.hvdcs?.[x.id]?.totalKw || 0) > 1e-3)) d.hokuhon = true;
  // 1.15.0 M29（電力線搬送だけで指令所と発電所がつながった）・M30（100 km 以上のマイクロ波を通って発電所に届く）・M31（AFC の網で品質の低下なし）
  const reach = last.ctrlReach;
  if (reach && G.ctrl) {
    const ps = G.plants.filter((p) => p.readyAt <= last.t);
    if (ps.some((p) => p.site !== G.ctrl.site && reachOf(reach, p.site) & REACH.carrier)) d.carrierLink = true;
    if (ps.some((p) => reachOf(reach, p.site) & REACH.long)) d.microLink = true;
  }
  if (last.afcNet) {
    d.afcH = (d.afcH || 0) + 1;
    if (last.afcBad) d.afcBad = true;
  }
  // 1.15.2 M32：その日のすべての時間で dispatch === 'econ' かつ対象の火力が 2 台以上
  if (G.ctrl?.dispatch !== 'econ') d.edOff = true;
  if ((last.nets || []).some((n) => n.ed && n.ed.n >= 2)) d.ed2 = true;
  // 1.15.3 M33：段 5 が完成し、ctrlLinked5 の発電所が 5 か所以上
  if (reach && ctrlStage(G, last.t) >= 5) {
    const sites5 = new Set(G.plants.filter((p) => plantReady(p, last.t) && ctrlLinked5(G, 'plant', p, reach)).map((p) => p.site));
    if (sites5.size >= (Ms.missionOf('M33')?.cond?.plants || 5)) d.cdtFive = true;
  }
  if (!missionDone(G, 'M28')) {
    const up = new Map();
    const find = (v) => {
      if (!up.has(v)) up.set(v, v);
      let r = v;
      while (up.get(r) !== r) r = up.get(r);
      while (up.get(v) !== r) { const nx = up.get(v); up.set(v, r); v = nx; }
      return r;
    };
    const join = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) up.set(ra, rb); };
    const split = splitSites(G);
    for (const l of G.lines) if (!LINES[l.kind].dc && lineActive(G, l, last.t)) join(lineVEndS(split, l, 'a'), lineVEndS(split, l, 'b'));
    for (const [site, fr] of Object.entries(last.fcs || {})) if (fr?.status === 'ok') join(`${site}@50`, `${site}@60`);
    for (const hr of Object.values(last.hvdcs || {})) if (hr?.status === 'ok' && hr.vA && hr.vB) join(hr.vA, hr.vB);
    const acPlantRoots = new Set(G.plants.filter((p) => P(p).ac && plantReady(p, last.t)).map((p) => find(plantVNodeS(G, split, p))));
    const islByRoot = new Map();
    for (const [nid, st] of Object.entries(last.towns || {})) {
      if (!(st.d > 1e-6 && st.r > 0.01)) continue;
      const nd = nodeOf(G, nid);
      if (!nd?.island) continue;
      const rt = find(townVNodeS(G, split, nid));
      if (!acPlantRoots.has(rt)) continue;
      if (!islByRoot.has(rt)) islByRoot.set(rt, new Set());
      islByRoot.get(rt).add(nd.island);
    }
    if ([...islByRoot.values()].some((s) => ['北海道', '本州', '四国', '九州'].every((k) => s.has(k)))) d.allIslands = true;
  }
}
function missionDaily(G) {
  if (!missionsOn(G)) {
    if (G.day) delete G.day;
    return;
  }
  const day = G.day?.h > 0 ? G.day : null;
  G.day = newDay();
  G.missions ||= { done: {} };
  if (day) {
    G.revDays = [...(G.revDays || []), Math.round(day.rev)].slice(-7);
    if (day.pumpedCycle) G.pumpedCycleDays = (G.pumpedCycleDays || 0) + 1;
    const nucGen = G.plants.some((p) => p.type === 'nuclear' && (day.plants?.[p.id] || 0) > 0);
    G.nucStreak = nucGen ? (G.nucStreak || 0) + 1 : 0;
    if (day.sakumaFc) G.sakumaFcDays = (G.sakumaFcDays || 0) + 1;
    if (day.sakumaFc && day.shinshinanoFc) G.twoFcDays = (G.twoFcDays || 0) + 1;
    if (day.chushi) G.chushiDays = (G.chushiDays || 0) + 1;
    if (day.hokuhon) G.hokuhonDays = (G.hokuhonDays || 0) + 1;
    if (day.allIslands) G.allIslandsDays = (G.allIslandsDays || 0) + 1;
    if (day.carrierLink) G.carrierLinkDays = (G.carrierLinkDays || 0) + 1;
    if (day.microLink) G.microLinkDays = (G.microLinkDays || 0) + 1;
    G.afcStreak = (day.afcH || 0) >= AFC_DAY_H && !day.afcBad ? (G.afcStreak || 0) + 1 : 0;
    if (!day.edOff && day.ed2) G.edDays = (G.edDays || 0) + 1;
    if (day.cdtFive) G.cdtFiveDays = (G.cdtFiveDays || 0) + 1;
  }
  // 石油危機の終了チェック（M20：危機の間に負荷遮断・全域停電なし）
  for (const oe of G.events) {
    if (oe.key !== 'oilShock' || !oe.mWatch || oe.until > G.t || oe.judged) continue;
    oe.judged = true;
    if (!oe.mBad && oe.mServed > 0) {
      G.oilShockSurvived = { at: G.t, preOilPct: oe.preOilPct ?? 0 };
    }
  }
  for (const m of Ms.MISSIONS) {
    if (!missionOpen(G, m) || G.missions.done[m.id]) continue;
    const r = missionCheck(G, m, day);
    if (r) achieveMission(G, m, r);
  }
}
// 1.15.0 M31：AFC の網があった時間がその日 12 時間以上で、その網で品質の低下（±0.2 Hz 超）が 1 時間もない日
export const AFC_DAY_H = 12;
const servedDay = (day, n, k = 0.9) => {
  const v = day?.towns[n];
  return !!v && v[0] > 1e-9 && v[1] >= k * v[0] - 1e-9;
};
// 発電所から、線をたどって町に届く道。その道のうち cond.kv 以上の線の長さの合計（直流は直流の線）。
// live：電気が入っている線だけ・前の日に発電した発電所だけ・前の日の需要の 90% 以上に届いた町だけ（達成の判定）。
// そうでなければ、今ある線（工事中を含む。周波数違いで切れている線は除く）で、いちばん長い道（進み具合）
// 1.37.0 木の形なら道は 1 つ。輪のある網では、単純な道を全部たどる（たどる回数は 2 万回まで）
export const DELIVER_WALK_MAX = 20000;
export function deliverBest(G, cond, { live = false, day = null } = {}) {
  const dc = cond.src === 'dc';
  const t = G.t;
  const adj = new Map();
  const par = new Map();
  const find = (x) => {
    if (!par.has(x)) par.set(x, x);
    while (par.get(x) !== x) x = par.get(x);
    return x;
  };
  let loop = false;
  const split = dc ? null : splitSites(G);
  for (const l of G.lines) {
    if (!!LINES[l.kind].dc !== dc || l.hzTrip || (live && !lineActive(G, l, t))) continue;
    const va = dc ? l.a : lineVEndS(split, l, 'a');
    const vb = dc ? l.b : lineVEndS(split, l, 'b');
    (adj.get(va) || adj.set(va, []).get(va)).push([vb, l]);
    (adj.get(vb) || adj.set(vb, []).get(vb)).push([va, l]);
    const ra = find(va), rb = find(vb);
    if (ra === rb) loop = true;
    else par.set(ra, rb);
  }
  const srcOk = (p) => (dc ? !PLANTS[p.type].ac : PLANTS[p.type].ac && !isInv(p.type) && (cond.src === 'dam' ? p.type === 'dam' : cond.src !== 'hydro' || isHydroType(p.type)));
  const best = { km: 0, ok: false, plant: null, town: null };
  const lineOk = (l) => dc || (lineKv(l) >= cond.kv && (!cond.upgraded || !!l.upgraded500));
  const visit = (p, w, q) => {
    const wid = nodeIdOf(w);
    if (!nodeOf(G, wid)?.town) return;
    if (!dc && townVNodeS(G, split, wid) !== w) return;
    if (live && !servedDay(day, wid)) return;
    if (q > best.km + 1e-9) Object.assign(best, { km: q, plant: p.id, town: wid });
    if (q >= cond.km - 1e-9) best.ok = true;
  };
  let walks = 0;
  for (const p of G.plants) {
    if (!srcOk(p) || (live && !((day?.plants[p.id] || 0) > 0))) continue;
    const startV = dc ? p.site : plantVNodeS(G, split, p);
    if (!loop) {
      const seen = new Set([startV]);
      const stack = [[startV, 0]];
      while (stack.length) {
        const [v, km] = stack.pop();
        for (const [w, l] of adj.get(v) || []) {
          if (seen.has(w)) continue;
          seen.add(w);
          const q = km + (lineOk(l) ? l.km : 0);
          stack.push([w, q]);
          visit(p, w, q);
        }
      }
      continue;
    }
    const onPath = new Set([startV]);
    const dfs = (v, km) => {
      for (const [w, l] of adj.get(v) || []) {
        if (onPath.has(w) || best.ok || walks >= DELIVER_WALK_MAX) continue;
        walks++;
        const q = km + (lineOk(l) ? l.km : 0);
        visit(p, w, q);
        onPath.add(w);
        dfs(w, q);
        onPath.delete(w);
      }
    };
    dfs(startV, 0);
    if (best.ok) break;
  }
  return best;
}
export function missionCheck(G, m, day) {
  const c = m.cond;
  switch (c.kind) {
    case 'dcLamp': {
      if (!day) return null;
      const towns = [...new Set(G.loads.filter((l) => l.type === 'lamp').map((l) => l.town))];
      const n = towns.find((x) => {
        const v = day.towns[x];
        return v && v[0] > 1e-9 && v[2] >= 0.9 * v[0] - 1e-9;
      });
      return n ? { info: { town: n } } : null;
    }
    case 'acPlant': {
      const p = G.plants.find((x) => PLANTS[x.type].ac && x.hz);
      return p ? { info: { hz: p.hz, site: p.site } } : null;
    }
    case 'deliver': {
      if (!day) return null;
      const b = deliverBest(G, c, { live: true, day });
      return b.ok ? { info: { plant: b.plant, town: b.town, km: Math.round(b.km) } } : null;
    }
    case 'drought': {
      // 見ていた渇水が終わったら判定する（負荷遮断・全域停電が1時間もなく、電気を届けていたら達成）。
      // 1.10.0 c.restrict（M12）：そのうえ渇水の間に使用制限を 24 時間（1 日）以上使った。判定済みはミッションごと（e.judged。1.8.0 の e.mJudged は M08 の分）
      let hit = null;
      const tk = triesKey(m);
      for (const e of G.events) {
        if (e.key !== 'drought' || !e.mWatch || e.until > G.t) continue;
        const judged = e.judged?.[m.id] || (m.id === 'M08' && e.mJudged);
        if (judged) continue;
        e.judged = { ...(e.judged || {}), [m.id]: true };
        if (m.id === 'M08') e.mJudged = true;
        const rOk = !c.restrict || (e.mRH || 0) >= 24;
        if (!e.mBad && e.mServed > 0 && rOk) hit = { info: { y1939: !!e.y1939, y1951: !!e.y1951, ...(c.restrict ? { rDays: Math.floor((e.mRH || 0) / 24) } : {}) } };
        else {
          G.missions[tk] = (G.missions[tk] || 0) + 1;
          const why = [e.mBad ? `負荷遮断・全域停電が ${e.mBad}時間あった` : '', e.mServed > 0 ? '' : '電気を届けていなかった', rOk ? '' : `使用制限を使ったのが ${e.mRH || 0}時間だった（1日＝24時間以上）`].filter(Boolean).join('。');
          addReport(G, { title: `ミッション「${m.name}」は次の渇水で`, what: `今回の渇水の間に、${why}。次の渇水で、また挑戦できる（${c.restrict ? '渇水が来たら、運転のパネルの使用制限を選ぶ' : '火力の予備を用意しておく'}）。`, units: m.units });
        }
      }
      return hit;
    }
    case 'kanmon': {
      // 1.10.0 M10：下関と小倉・八幡を交流の線で結び、前の日にその線に電気が流れていた（脱調で切れていない）
      if (!day) return null;
      const l = G.lines.find((x) => isKanmon(x.a, x.b) && !LINES[x.kind].dc && !x.hzTrip && (day.lines?.[x.id] || 0) > 0);
      return l ? { info: { line: l.id, kv: LINES[l.kind].kv } } : null;
    }
    case 'hzConv':
      // 1.10.0 M11：周波数をそろえる工事を1つ終える
      return G.hzConvDone > 0 ? { info: { ...(G.hzConvLast || {}) } } : null;
    case 'oilHalf': {
      // 1.11.0 M14：32.5万 kW 以上の重油火力を動かし、1日の発電の半分以上を出す
      if (!day) return null;
      const tot = Object.values(day.plants || {}).reduce((a, b) => a + b, 0);
      if (tot <= 1e-6) return null;
      const bigOil = G.plants.filter((p) => p.type === 'oilFire' && p.kw >= (c.minKw || 325000));
      const got = bigOil.reduce((a, p) => a + (day.plants?.[p.id] || 0), 0);
      return got >= tot * 0.5 - 1e-6 ? { info: { pct: Math.round((got / tot) * 100) } } : null;
    }
    case 'thermalLead': {
      // 1.11.0 M15：1年の記録（年の変わり目の決算）で、火力の発電電力量が水力を上回る
      const hit = (G.years || []).find((y) => {
        const g0 = y.gen || {};
        const hydro = g0.hydro || 0;
        const thermal = Object.entries(g0).filter(([k]) => k !== 'hydro' && k !== 'geo' && !isVre(k)).reduce((a, [, v]) => a + (v || 0), 0);
        return thermal > 1e-6 && thermal > hydro;
      });
      if (!hit) return null;
      const g0 = hit.gen || {};
      const hydro = g0.hydro || 0;
      const thermal = Object.entries(g0).filter(([k]) => k !== 'hydro' && k !== 'geo' && !isVre(k)).reduce((a, [, v]) => a + (v || 0), 0);
      return { info: { yearNo: hit.idx + 1, thermalPct: Math.round((thermal / (thermal + hydro)) * 100) } };
    }
    case 'summerPeak': {
      // 1.12.0 M17：1年の記録で、夏の最大需要が冬の最大需要の 1.1 倍以上で、その夏に負荷遮断・全域停電がない
      const hit = (G.years || []).find((y) => {
        const sm = y.seasonMaxD || [0, 0, 0, 0];
        return sm[3] > 1e-6 && sm[1] >= sm[3] * 1.1 - 1e-9 && !(y.summerBadH > 0);
      });
      if (!hit) return null;
      return { info: { yearNo: hit.idx + 1, summer: Math.round(hit.seasonMaxD[1]), winter: Math.round(hit.seasonMaxD[3]) } };
    }
    case 'pumpedCycle':
      // 1.12.0 M18：揚水を1つ動かし、夜にくみ上げた電気を同じ日の昼に出す日を 7 日以上
      return (G.pumpedCycleDays || 0) >= (c.days || 7) ? { info: { days: G.pumpedCycleDays } } : null;
    case 'nucStreak':
      // 1.12.0 M19：原子力を1つ動かし、30 日以上続けて出す
      return (G.nucStreak || 0) >= (c.days || 30) ? { info: { days: G.nucStreak } } : null;
    case 'oilShockClear': {
      // 1.12.0 M20：石油危機の間に負荷遮断・全域停電がなく、危機のあとの1年の記録で重油の割合が危機の前より 10 ポイント以上下がる
      const sv = G.oilShockSurvived;
      if (!sv) return null;
      const hit = (G.years || []).find((y) => {
        const yEnd = (y.idx + 1) * 24 * YEAR_DAYS;
        if (yEnd < sv.at) return false;
        const pct = oilShareOf(y);
        return pct <= sv.preOilPct - 10 + 1e-9;
      });
      if (!hit) return null;
      return { info: { preOilPct: Math.round(sv.preOilPct), afterOilPct: Math.round(oilShareOf(hit)) } };
    }
    case 'dualCycle': {
      // 1.13.0 M21：両サイクル発電所を1つ持ち、同じ1年の間に 50 Hz と 60 Hz の両方へ各 24 時間以上出す
      const need = c.hours || 24;
      for (const y of [...(G.years || []), G.yr].filter(Boolean)) {
        for (const [pid, h] of Object.entries(y.dualH || {})) {
          if ((h[50] || 0) >= need && (h[60] || 0) >= need) return { info: { plant: pid, h50: h[50], h60: h[60] } };
        }
      }
      return null;
    }
    case 'sakumaFc':
      // 1.13.0 M22：佐久間に FC を建て、50 Hz と 60 Hz の網を結んで 7 日間動かす
      return (G.sakumaFcDays || 0) >= (c.days || 7) ? { info: { days: G.sakumaFcDays } } : null;
    case 'fcSaveTrip':
      // 1.13.0 M23：発電所の故障のときに FC の自動応援が入り、負荷遮断が起きなかったことが 3 回
      return (G.fcSaveTripCount || 0) >= (c.count || 3) ? { info: { count: G.fcSaveTripCount } } : null;
    case 'twoFc':
      // 1.13.0 M24：新信濃にも FC を建て、2 か所の FC が同じ日に動く日を 7 日つくる
      return (G.twoFcDays || 0) >= (c.days || 7) ? { info: { days: G.twoFcDays } } : null;
    case 'chushi':
      // 1.14.0 M25：広島〜松山の線で本州と四国が同じ網になった日が 7 日
      return (G.chushiDays || 0) >= (c.days || 7) ? { info: { days: G.chushiDays } } : null;
    case 'chushiN2': {
      // 1.14.0 M26：広島〜松山の線が 2 回線以上
      const l = G.lines.find((x) => isChushi(x.a, x.b) && !LINES[x.kind].dc && x.readyAt <= G.t && x.n >= (c.n || 2));
      return l ? { info: { line: l.id, n: l.n } } : null;
    }
    case 'hokuhon':
      // 1.14.0 M27：函館〜上北の直流の線が送電した日が 7 日
      return (G.hokuhonDays || 0) >= (c.days || 7) ? { info: { days: G.hokuhonDays } } : null;
    case 'allIslands':
      // 1.14.0 M28：4島すべてに通電した町があり、交流線・FC・直流線でたどってすべてつながった日が 7 日
      return (G.allIslandsDays || 0) >= (c.days || 7) ? { info: { days: G.allIslandsDays } } : null;
    case 'carrierLink':
      // 1.15.0 M29：指令所（段 1 以上）と発電所 1 か所以上が、電力線搬送だけでつながった日が 1 日
      return (G.carrierLinkDays || 0) >= (c.days || 1) ? { info: { days: G.carrierLinkDays } } : null;
    case 'microLink':
      // 1.15.0 M30：長さ 100 km 以上のマイクロ波の回線で、指令所と発電所がつながった日が 7 日
      return (G.microLinkDays || 0) >= (c.days || 7) ? { info: { days: G.microLinkDays } } : null;
    case 'afcWeek':
      // 1.15.0 M31：AFC を受け持つ発電所があり、その網で品質の低下のなかった日が 7 日続く
      return (G.afcStreak || 0) >= (c.days || 7) ? { info: { days: G.afcStreak } } : null;
    case 'edDays':
      // 1.15.2 M32：経済負荷配分で、対象の火力が 2 台以上の日（その日のすべての時間で dispatch === 'econ'）が 30 日
      return (G.edDays || 0) >= (c.days || 30) ? { info: { days: G.edDays } } : null;
    case 'cdtFive':
      // 1.15.3 M33：段 5 が完成し、ctrlLinked5 の発電所が 5 か所以上の日が 1 日
      return (G.cdtFiveDays || 0) >= (c.days || 1) ? { info: { days: G.cdtFiveDays } } : null;
    default:
      return null;
  }
}
// 再挑戦の回数のキー（M08 は 1.8.0 の G.missions.tries）
const triesKey = (m) => (m.id === 'M08' ? 'tries' : `tries${m.id}`);
// ご褒美：収益（円）に「直近 7 日の売電の平均の 5 日分」（収益は学習通貨に換えられないので、学習の釣り合いは変わらない）
export function missionReward(G) {
  const d = G.revDays || [];
  return d.length ? Math.round((d.reduce((a, b) => a + b, 0) / d.length) * 5) : 0;
}
function achieveMission(G, m, r) {
  const reward = missionReward(G);
  G.yen += reward;
  (G.econCur ||= newEconDay()).reward += reward; // 1.10.2 ご褒美は収支の横棒・赤字判定には入れない（別行）
  G.missions.done[m.id] = { t: G.t, era: G.era, info: r.info || {}, reward };
  (G.missions.fresh ||= []).push(m.id); // 画面：したことの帯と答え合わせのカード（見せたら消す）
  const ans = Ms.answerOf(m, G);
  if (ans.year) G.missions.done[m.id].year = ans.year; // 再現した史実の年表に出す年（gridmenu.js の factTimeline。年のない物理のミッションは出さない）
  note(G, `ミッション達成：${m.name}`);
  addReport(G, { title: `ミッション達成：${m.name}`, what: `${m.goal}。ご褒美：収益 +${fmtYen(reward)}（直近 7 日の売電の平均の 5 日分）。答え合わせ：${ans.text}${ans.extra ? `。${ans.extra}` : ''}`, units: m.units, ok: true });
}
// 進み具合の1行（一覧のパネル）
export function missionProgress(G, m) {
  const c = m.cond;
  if (missionDone(G, m.id)) return '達成';
  switch (c.kind) {
    case 'dcLamp': {
      const n = G.plants.filter((p) => !PLANTS[p.type].ac).length;
      const k = new Set(G.loads.filter((l) => l.type === 'lamp').map((l) => l.town)).size;
      return `直流の火力 ${n} ・ 電灯の需要のある町 ${k}`;
    }
    case 'acPlant':
      return `交流の発電機 ${G.plants.filter((p) => PLANTS[p.type].ac).length ? 1 : 0} / 1`;
    case 'deliver': {
      const b = deliverBest(G, c);
      const what = c.src === 'dc' ? '直流 200 V の線' : c.upgraded ? '500 kV に上げた線' : `${c.src === 'dam' ? 'ダムから ' : c.src === 'hydro' ? '水力から ' : ''}${c.kv ? `${c.kv} kV 以上の線` : '線'}`;
      const km = b.km >= 10 ? Math.floor(b.km) : Math.floor(b.km * 10) / 10;
      return `${what} ${km} / ${c.km} km${b.km >= c.km ? '（線は足りている。町に1日の需要の 90% 以上が届けば、次の 0 時に達成）' : ''}`;
    }
    case 'drought': {
      const e = G.events.find((x) => x.key === 'drought' && x.mWatch && x.until > G.t);
      if (e) return `渇水の間：あと${Math.ceil((e.until - G.t) / 24)}日${c.restrict ? ` ・ 使用制限 ${Math.floor((e.mRH || 0) / 24)}日${restrictOn(G) ? `（いま ${RESTRICT[restrictOn(G)].short}）` : '（いまは使っていない）'}` : ''} ・ 負荷遮断と全域停電 ${e.mBad}時間`;
      if (G.missions?.[triesKey(m)]) return `前の渇水では${c.restrict ? '使用制限が足りないか、' : ''}負荷遮断・全域停電があった。次の渇水で、また挑戦できる`;
      if (c.restrict && G.drought1951 == null && G.era >= 5) return '戦後復興に入ったあとの夏に、渇水が起きる（史実モード）';
      if (!c.restrict && G.drought1939 == null && G.era >= 4) return '昭和前期に入ったあとの夏に、渇水が起きる（史実モード）';
      return '渇水が起きるのを待つ';
    }
    case 'kanmon': {
      const ls = G.lines.filter((x) => isKanmon(x.a, x.b) && !LINES[x.kind].dc);
      if (!ls.length) return '下関〜小倉・八幡の交流の線：まだない（66 kV 以上）';
      if (ls.every((x) => x.hzTrip)) return '線は切れている（周波数違い）。両側の周波数をそろえてから入れ直す';
      const work = ls.filter((x) => x.readyAt > G.t);
      if (work.length === ls.length) return `線は工事中（あと${hoursShort(Math.min(...work.map((x) => x.readyAt - G.t)))}）`;
      return '線はある。電気が流れれば、次の 0 時に達成（両端の町に変電所が要る）';
    }
    case 'hzConv': {
      const w = (G.hzWork || [])[0];
      if (w) return `工事中：${nodeOf(G, w.node)?.name || ''}の網 ${w.from} Hz → ${w.to} Hz（あと${hoursShort(w.until - G.t)}）`;
      return '周波数をそろえる工事 0 / 1';
    }
    case 'summerPeak': {
      const sm = G.yr?.seasonMaxD || [0, 0, 0, 0];
      return `今年：夏の最大 ${fmtKw(sm[1])} ・ 冬の最大 ${fmtKw(sm[3])}${G.yr?.summerBadH ? `（夏の停電・遮断 ${G.yr.summerBadH}時間）` : ''}`;
    }
    case 'pumpedCycle':
      return `夜くみ上げ→昼発電の日 ${G.pumpedCycleDays || 0} / ${c.days || 7} 日`;
    case 'nucStreak':
      return `原子力の連続運転 ${G.nucStreak || 0} / ${c.days || 30} 日`;
    case 'oilShockClear': {
      const oe = G.events.find((x) => x.key === 'oilShock' && x.mWatch && x.until > G.t);
      if (oe) return `石油危機の間：あと${Math.ceil((oe.until - G.t) / 24)}日 ・ 負荷遮断と全域停電 ${oe.mBad}時間`;
      if (G.oilShockSurvived) return `石油危機を無停電で通過（危機前の重油 ${Math.round(G.oilShockSurvived.preOilPct)}% → 10 ポイント以上下げて決算）`;
      return '石油危機（E5 の 3 年目の秋）を待つ';
    }
    case 'oilHalf': {
      const n = G.plants.filter((p) => p.type === 'oilFire' && p.kw >= (c.minKw || 325000)).length;
      return n ? `32.5万 kW 以上の重油火力 ${n} 台（1日の発電の半分以上を出せば、次の 0 時に達成）` : '32.5万 kW 以上の重油火力 0 / 1';
    }
    case 'thermalLead': {
      const g0 = G.yr?.gen || {};
      const hydro = g0.hydro || 0;
      const thermal = Object.entries(g0).filter(([k]) => k !== 'hydro' && k !== 'geo' && !isVre(k)).reduce((a, [, v]) => a + (v || 0), 0);
      const tot = hydro + thermal;
      return tot > 1e-6 ? `今年のこれまで：火力 ${Math.round((thermal / tot) * 100)}%・水力 ${Math.round((hydro / tot) * 100)}%（年の変わり目の決算で判定）` : '年の変わり目の決算で判定';
    }
    case 'dualCycle': {
      const duals = G.plants.filter((p) => p.dualHz);
      if (!duals.length) return '両サイクル発電所 0 / 1（桃山・佐久間の水力で追加工事）';
      const best = duals.reduce((a, p) => {
        const h = G.yr?.dualH?.[p.id] || { 50: 0, 60: 0 };
        const score = Math.min(h[50] || 0, h[60] || 0);
        return score > a.score ? { score, h } : a;
      }, { score: -1, h: { 50: 0, 60: 0 } });
      return `今年の両サイクル発電：50 Hz ${best.h[50] || 0}時間・60 Hz ${best.h[60] || 0}時間（各 ${c.hours || 24}時間以上）`;
    }
    case 'sakumaFc':
      if (hzList(G).length < 2) return 'この系統は周波数が1つなので、FC は要らない';
      return `佐久間 FC の運転 ${G.sakumaFcDays || 0} / ${c.days || 7} 日`;
    case 'fcSaveTrip':
      if (hzList(G).length < 2) return 'この系統は周波数が1つなので、FC は要らない';
      return `故障時の FC 応援で無停電 ${G.fcSaveTripCount || 0} / ${c.count || 3} 回`;
    case 'twoFc':
      if (hzList(G).length < 2) return 'この系統は周波数が1つなので、FC は要らない';
      return `佐久間・新信濃の FC 同時運転 ${G.twoFcDays || 0} / ${c.days || 7} 日`;
    case 'chushi':
      if (!nodeOpen(G, 'matsuyama') || !nodeOpen(G, 'hiroshima')) return '四国のエリアを開くと始められる';
      return `広島〜松山の連系 ${G.chushiDays || 0} / ${c.days || 7} 日`;
    case 'chushiN2': {
      if (!nodeOpen(G, 'matsuyama') || !nodeOpen(G, 'hiroshima')) return '四国のエリアを開くと始められる';
      const l = G.lines.find((x) => isChushi(x.a, x.b) && !LINES[x.kind].dc);
      return l ? `広島〜松山の線 ${l.n} / ${c.n || 2} 回線${l.cAdd?.length ? `（+${l.cAdd.length} 増設工事中）` : ''}` : '広島〜松山の交流の線 0 / 2 回線';
    }
    case 'hokuhon':
      if (!nodeOpen(G, 'hakodate') || !nodeOpen(G, 'kamikita')) return '北海道のエリアを開くと始められる';
      return `函館〜上北の直流送電 ${G.hokuhonDays || 0} / ${c.days || 7} 日`;
    case 'allIslands': {
      const closed = [!nodeOpen(G, 'hakodate') ? '北海道' : '', !nodeOpen(G, 'matsuyama') ? '四国' : '', !nodeOpen(G, 'kokura') ? '九州' : ''].filter(Boolean);
      if (closed.length) return `${closed.join('・')}のエリアを開くと始められる`;
      return `4 島の全国連系 ${G.allIslandsDays || 0} / ${c.days || 7} 日`;
    }
    case 'carrierLink':
      if (!G.ctrl) return '給電指令所 0 / 1（変電所のある町に建てる）';
      if (!((G.ctrl.stage || 0) >= 1)) return G.ctrl.readyAt > G.t ? '給電指令所は工事中' : '指令所を段 1「給電所」に改造する（収益で）';
      return `電力線搬送だけで発電所とつながった日 ${G.carrierLinkDays || 0} / ${c.days || 1} 日`;
    case 'microLink':
      if (!G.ctrl) return '給電指令所 0 / 1';
      if (!((G.links || []).some((k) => k.km >= 100))) return '100 km 以上のマイクロ波の回線 0 / 1';
      return `100 km 以上のマイクロ波で発電所とつながった日 ${G.microLinkDays || 0} / ${c.days || 7} 日`;
    case 'afcWeek':
      if (!((G.ctrl?.stage || 0) >= 3)) return '指令所を段 3「AFC」に改造する';
      return `AFC の網で周波数の品質を守った日 ${G.afcStreak || 0} / ${c.days || 7} 日（続けて）`;
    case 'edDays':
      if (!G.ctrl) return '給電指令所 0 / 1（変電所のある町に建てる）';
      if (!((G.ctrl.stage || 0) >= 4)) return G.ctrl.readyAt > G.t ? '給電指令所は工事中' : '指令所を段 4「経済運用計算機」に改造する';
      if (G.ctrl.dispatch !== 'econ') return '運転のパネルで給電を「経済負荷配分」に切り替える';
      return `経済負荷配分（対象の火力 2 台以上） ${G.edDays || 0} / ${c.days || 30} 日`;
    case 'cdtFive': {
      if (!G.ctrl) return '給電指令所 0 / 1（変電所のある町に建てる）';
      if (ctrlStage(G, G.t) < 5) return G.ctrl.readyAt > G.t ? '給電指令所は工事中' : '指令所を段 5「総合自動給電」に改造する';
      const reach = G.last?.ctrlReach || ctrlReach(G, G.t);
      const n = new Set(G.plants.filter((p) => plantReady(p, G.t) && ctrlLinked5(G, 'plant', p, reach)).map((p) => p.site)).size;
      return `マイクロ波でつながった発電所 ${n} / ${c.plants || 5} か所 ・ ${G.cdtFiveDays || 0} / ${c.days || 1} 日`;
    }
    default:
      return '';
  }
}
