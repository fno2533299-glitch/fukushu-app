// 動く系統の画面（1.20.0）：需要と電源・周波数の拡大、事故の瞬間（秒単位の再現）
// Node のテストからシミュレーション関数を直接 import できるよう、grid.js のみを import する
import * as Gm from './grid.js';
import { hTop, vreBands, vreLegend } from './gridvreui.js';
import { cue, humHz, setHum, stopHum } from './gridsnd.js';

const H_INERTIA = 4; // 単位慣性定数 H（秒。全発電機一律のゲームの値）
const VRE_TRIP_AT = 0.2; // 秒。下がる速さを測って、インバータが止まるまで（ゲームの値）
const DT = 0.01;
const T0 = -5;
const T1 = 65;

// 1.20.0 事故の瞬間（秒単位の再現）：記録 1 件（または仮記録）から 0.01 秒きざみで模擬する
// 落ち着く値はゲームの freqDrop / freqOutcome と同じ式で決まり、段の有無・全域停電は記録に一致させる
export function simulateFreqEvent(rec) {
  const f0 = rec?.f0 || 50;
  const L0 = Math.max(rec?.load || 0, 1);
  const dP = Math.max(0, rec?.dP || 0);
  const units = Array.isArray(rec?.units) ? rec.units : [];
  const S = Math.max(1, units.reduce((a, [kw]) => a + (kw || 0), 0) || rec?.lostKw || L0);
  const M = rec?.m > 0 ? (2 * rec.m) / f0 : (2 * H_INERTIA * S) / f0; // 1.57.0 太陽光・風力のある網は、種類ごとの H と同期調相機などを数えた慣性
  const lateKw = Math.max(0, Math.min(rec?.vreTrip || 0, dP)); // 1.57.0 少し遅れて止まる太陽光・風力
  const lostAt = (t) => (t < VRE_TRIP_AT ? dP - lateKw : dP);
  const wantS1 = (rec?.shed || 0) >= 0.09;
  const wantS2 = (rec?.shed || 0) >= 0.29;
  const wantBlack = !!rec?.black;

  const govAt = (y) => (y <= 0 ? 0 : units.reduce((a, [kw, head, droop, limit]) => (limit ? a : a + Math.min(head || 0, ((kw || 0) * y) / ((droop > 0 ? droop : Gm.DROOP) * f0))), 0));
  const respAt = (y, aCur) => govAt(y) + Gm.KL * aCur * Math.max(0, y);

  let y = 0;
  let shedFrac = 0;
  let s1At = null;
  let s2At = null;
  let blackAt = null;
  let minF = 0;
  let minT = 0;
  const pts = [];

  const nStart = Math.round(T0 / DT);
  const nEnd = Math.round(T1 / DT);
  for (let i = nStart; i <= nEnd; i++) {
    const t = Math.round(i * DT * 100) / 100;
    let pushed = false;
    if (t < 0) {
      if (i % 5 === 0) pts.push([t, 0, L0, L0, 0]);
      continue;
    }
    if (wantS1 && s1At == null && (y >= Gm.FREQ.shed1 || t >= 30)) {
      s1At = t;
      shedFrac = 0.1;
      pushed = true;
    }
    if (wantS2 && s1At != null && s2At == null && (y >= Gm.FREQ.shed2 || t >= Math.max(30, s1At + 0.5))) {
      s2At = t;
      shedFrac = 0.3;
      pushed = true;
    }
    if (wantBlack && blackAt == null && (!wantS2 || s2At != null) && (y >= Gm.FREQ.black || t >= Math.max(30, (s2At ?? s1At ?? 0) + 0.5))) {
      blackAt = t;
      const aCur = L0 * (1 - shedFrac);
      const pl = Math.max(0, aCur * (1 - Gm.KL * y));
      pts.push([t, -y, Math.max(0, L0 - lostAt(t) + govAt(y)), pl, L0 * shedFrac]);
      if (-y < minF) {
        minF = -y;
        minT = t;
      }
      break;
    }

    const aCur = L0 * (1 - shedFrac);
    const dPCur = lostAt(t) - L0 * shedFrac;
    if (i > 0) {
      const dy = ((dPCur - respAt(y, aCur)) / M) * DT;
      y = Math.max(0, y + dy);
    }

    const afcStart = Math.max(15, (s2At ?? s1At ?? 0) + 2);
    let yDisp = y;
    const plBase = Math.max(0, aCur * (1 - Gm.KL * y));
    const pmBase = dPCur <= 0 && y <= 1e-5 ? plBase : Math.max(0, L0 - lostAt(t) + govAt(y));
    let plDisp = plBase;
    let pmDisp = pmBase;
    if (rec?.afc && !wantBlack && t >= afcStart) {
      const p = Math.min(1, (t - afcStart) / 30);
      const ease = p * p * (3 - 2 * p);
      const yTarget = Math.max(0, rec.xEnd ?? y);
      yDisp = y + (yTarget - y) * ease;
      plDisp = Math.max(0, aCur * (1 - Gm.KL * yDisp));
      const pmAtDisp = dPCur <= 0 && yDisp <= 1e-5 ? plDisp : Math.max(0, L0 - dP + govAt(yDisp));
      pmDisp = pmAtDisp + Math.max(0, plDisp - pmAtDisp) * ease;
    }

    if (-yDisp < minF) {
      minF = -yDisp;
      minT = t;
    }
    if (pushed || i === 0 || i % 5 === 0 || (lateKw > 0 && t <= 1)) {
      pts.push([t, -yDisp, pmDisp, plDisp, L0 * shedFrac]);
    }
  }

  const afcStart = Math.max(15, (s2At ?? s1At ?? 0) + 2);
  const lastPt = pts[pts.length - 1] || [0, 0, L0, L0, 0];
  return {
    pts,
    stages: [
      ...(s1At != null ? [{ th: -Gm.FREQ.shed1, fr: 0.1, at: s1At, kw: L0 * 0.1 }] : []),
      ...(s2At != null ? [{ th: -Gm.FREQ.shed2, fr: 0.2, at: s2At, kw: L0 * 0.2 }] : []),
    ],
    s1At,
    s2At,
    shedCount: s2At != null ? 2 : s1At != null ? 1 : 0,
    shedFrac,
    black: wantBlack,
    blackAt,
    minF,
    minT,
    settleY: y,
    finalY: -lastPt[1],
    afcStart,
    T0,
    T1,
    f0,
    L0,
    dP,
    vreAt: lateKw > 0 || rec?.vreLost > 0 ? VRE_TRIP_AT : null,
    lost0: dP - lateKw,
    rec,
  };
}

// 1.20.0 「もしも（いまの系統で計算）」：最大の交流網でいちばん大きい運転中の 1 台がいまの出力のまま止まった仮記録
// plantId：止める発電所（1.57.0 慣性の節から。なければ、いちばん大きい 1 台）
export function buildWhatIfRec(g, lc, plantId = null) {
  const l = g?.last;
  if (!l?.nets?.length) return null;
  const nets = Gm.networks(g, g.t, false);
  const pNet = plantId ? nets.find((n) => !n.dc && n.plants.some((p) => p.id === plantId)) : null;
  const acNetRec = [...l.nets].filter((n) => !n.dc && !n.none && n.load > 0 && (!pNet || pNet.nodes.includes(n.main))).sort((a, b) => b.load - a.load)[0];
  if (!acNetRec) return null;
  const acNet = nets.find((n) => n.nodes.includes(acNetRec.main) && n.plants.length);
  if (!acNet) return null;
  const running = acNet.plants
    .filter((p) => Gm.plantReady(p, g.t) && (l.plants?.[p.id] || 0) > 0.05)
    .sort((a, b) => b.kw - a.kw || (l.plants[b.id] || 0) - (l.plants[a.id] || 0));
  if (!running.length) return null;
  const top = running.find((p) => p.id === plantId) || running[0];
  const alive = running.filter((p) => p !== top);
  const lostKw = l.plants[top.id] || 0;
  const f0 = acNetRec.hz || top.hz || g.hz || 50;
  const load = Math.max(acNetRec.load || 0, lostKw, 1);
  const units = alive.map((p) => ({
    p,
    kw: p.kw,
    head: Math.max(0, Gm.capNow(g, p, g.t, false, lc) - (l.plants[p.id] || 0)),
    min: Gm.plantMin(p) * p.kw,
    out: l.plants[p.id] || 0,
  }));
  // 1.56.0 残りが 1 時間分以上ある蓄電池は、調定率 2% で支える（入れている途中なら、その分も戻せる）
  for (const p of Gm.bessList(acNet, g.t)) if (Gm.bessUsable(p) >= p.kw - 1e-6) {
    const out = l.plants[p.id] || 0;
    units.push({ p, kw: p.kw, head: Math.max(0, p.kw - out + (l.batIn?.[p.id] || 0)), min: 0, out });
  }
  // 1.57.0 太陽光・風力のある網：下がる速さが 2 Hz/s を超えるなら、太陽光・風力も止まる
  const iv = acNet.vre?.length ? Gm.inertiaNets(g, lc).find((x) => x.net.nodes.includes(acNetRec.main)) : null;
  const m = iv ? iv.M - Gm.plantH(top) * top.kw : 0;
  const rocof = iv ? Gm.rocofOf(lostKw, m, f0) : 0;
  const vreLost = iv && rocof > Gm.ROCOF_MAX && iv.vre > 1 ? iv.vre : 0;
  const pumped = vreLost ? Object.values(l.pumpBy || {}).reduce((a, b) => a + b, 0) + Object.values(l.batIn || {}).reduce((a, b) => a + b, 0) : 0;
  const vreTrip = Math.max(0, vreLost - pumped);
  const dP = lostKw + vreTrip;
  const fo = Gm.freqOutcome(units, dP, load, f0);
  let xEnd = fo.x;
  let afc = false;
  let afcKw = 0;
  if (!fo.black && Gm.ctrlStage(g) >= 3) {
    const reach = l.ctrlReach ?? Gm.ctrlReach(g);
    const afcUnits = units.filter((u) => Gm.AFC_TYPES.includes(u.p.type) && Gm.ctrlLinked(g, 'plant', u.p, reach));
    if (afcUnits.length) {
      const k = 0.5 + 0.5 * Gm.perfNow(g, lc, 'freq');
      const room = afcUnits.reduce((a, u, i) => a + Math.max(0, Gm.capNow(g, u.p, g.t, false, lc) - (u.out + (fo.up[i] || 0))) * k, 0);
      const K = Gm.systemK(units, load * (1 - fo.shed), f0);
      const need = fo.x * K;
      if (need > 1e-9 && room > 1e-9) {
        const amt = Math.min(room, need);
        xEnd = fo.x * (1 - amt / need);
        afc = true;
        afcKw = amt;
      }
    }
  }
  const mainName = Gm.nodeOf(g, acNetRec.main)?.name || acNetRec.main;
  const plantSiteName = Gm.nodeOf(g, top.site)?.name || top.site;
  return {
    t: g.t,
    main: acNetRec.main,
    f0,
    cause: 'trip',
    plantId: top.id,
    plantSite: top.site,
    plantType: top.type,
    plantKw: top.kw,
    lostKw: Math.round(lostKw * 100) / 100,
    dP: Math.round(dP * 100) / 100,
    load: Math.round(load * 100) / 100,
    units: units.map((u) => {
      const gGov = Gm.plantGov(u.p);
      return [Math.round(u.kw * 100) / 100, Math.round(u.head * 100) / 100, gGov.droop, gGov.mode === 'limit' ? 1 : 0];
    }),
    govFree: units.filter((u) => Gm.plantGov(u.p).mode !== 'limit').length,
    govLimit: units.filter((u) => Gm.plantGov(u.p).mode === 'limit').length,
    govRespKw: Math.round(fo.up.reduce((a, b) => a + b, 0) * 100) / 100,
    x0: Math.round(fo.x0 * 10000) / 10000,
    xShed: Math.round(fo.x * 10000) / 10000,
    xEnd: Math.round(xEnd * 10000) / 10000,
    shed: fo.shed,
    black: fo.black,
    afc,
    afcKw: Math.round(afcKw * 100) / 100,
    ...(iv ? { m: Math.round(m), rocof: Math.round(rocof * 100) / 100 } : {}),
    ...(vreLost ? { vreLost: Math.round(vreLost), vreTrip: Math.round(vreTrip) } : {}),
    whatIf: true,
    ...(plantId ? { picked: true } : {}),
    netLabel: `交流 ${f0} Hz（${mainName}）`,
    plantLabel: `${plantSiteName}の${Gm.PLANTS[top.type].short} ${Gm.fmtKw(top.kw)}`,
  };
}

// 記録 1 件の短い題名
export function fqLogTitle(g, rec) {
  if (!rec) return '';
  const mainName = Gm.nodeOf(g, rec.main)?.name || '';
  const netTxt = mainName ? `${mainName}の網` : `交流 ${rec.f0} Hz`;
  const kindTxt = rec.black ? '全域停電' : rec.shed > 0 ? `負荷遮断（第${rec.shed > 0.15 ? 2 : 1}段）` : '周波数の低下';
  if (rec.cause === 'trip' && rec.plantSite && rec.plantType) {
    const pName = `${Gm.nodeOf(g, rec.plantSite)?.name || ''}の${Gm.PLANTS[rec.plantType]?.short || '発電所'}`;
    return `${pName}が止まり、${kindTxt}`;
  }
  return `${netTxt}で需要に追いつかず、${kindTxt}`;
}

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 1.20.0 全画面シート：需要と電源・周波数の拡大 / 事故の瞬間（再現）
export function openFreqOverlay(g, lc, opts = {}) {
  document.querySelector('.gfreqov')?.dispatchEvent(new CustomEvent('gfreqov:close'));

  const esc = opts.esc || escHtml;
  const kw = Gm.fmtKw;
  const unitButtons = opts.unitButtons || (() => '');
  const timeLabel = opts.timeLabel || ((t) => `${Math.floor(t / 24) + 1}日目 ${t % 24}時`);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  let ovTab = opts.tab === 'trip' ? 'trip' : 'zoom';
  let curRec = opts.rec || (g.fqLog && g.fqLog[0]) || buildWhatIfRec(g, lc);
  let sim = curRec ? simulateFreqEvent(curRec) : null;
  let tSpan = sim?.vreAt != null ? 1 : 10; // 1.57.0 太陽光・風力も止まるときは、1 秒のうちに決まる
  let playT = reduced ? T1 : -1;
  let playing = ovTab === 'trip' && !!sim && !reduced;
  let speed = sim?.vreAt != null ? 0.1 : 0.25;
  let zRange = 72;
  let zSel = null;
  let raf = null;
  let lastTs = null;

  const ov = document.createElement('div');
  ov.className = 'gfreqov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="govin">
    <div class="ovhead"><h2 data-ovtitle>拡大</h2><button class="x" data-ovclose aria-label="閉じる">✕</button></div>
    <div class="gseg"><button class="btn small" data-ovtab="trip">事故の瞬間（再現）</button><button class="btn small" data-ovtab="zoom">需要と電源を拡大</button></div>
    <div data-ovbody></div>
  </div>`;
  document.body.append(ov);

  const $ = (s) => ov.querySelector(s);
  const stopPlay = () => {
    playing = false;
    stopHum(0.4, 'replay');
    lastTs = null;
    if (raf != null) {
      cancelAnimationFrame(raf);
      raf = null;
    }
  };
  // 1.71.0 再生中の音：うなりは周波数に合わせて上下し、発電機や需要が切れた瞬間に遮断器の音
  const soundAt = (t0, t1) => {
    const passed = (x) => x != null && x > t0 && x <= t1;
    if ((passed(0) && sim.rec.cause === 'trip') || passed(sim.vreAt) || passed(sim.s1At) || passed(sim.s2At)) cue('breaker', {}, { gap: 120 });
    if (sim.black && sim.blackAt != null && t1 >= sim.blackAt) {
      if (passed(sim.blackAt)) {
        stopHum(0.1);
        cue('breaker', {}, { gap: 120 });
        cue('spinDown', { f0: humHz(sim.f0, -Gm.FREQ.black) }, { gap: 0 });
      }
      return;
    }
    const p = sim.pts.reduce((a, x) => (x[0] <= t1 ? x : a), sim.pts[0]);
    setHum('replay', humHz(sim.f0, p[1]), 0.18, 0.05);
  };
  const close = () => {
    stopPlay();
    ov.remove();
    opts.onClose?.();
  };
  ov.addEventListener('gfreqov:close', close);

  const fqUnits = [...new Set([...Gm.PERF.freq, ...Gm.INCIDENTS.genShort.units])];
  const fqUnitsHtml = unitButtons(fqUnits);

  const phasesOf = (s) => {
    const r = s.rec;
    const netName = r.netLabel || `${Gm.nodeOf(g, r.main)?.name || ''}の網（${s.f0} Hz）`;
    const pName = r.plantLabel || (r.plantSite && r.plantType ? `${Gm.nodeOf(g, r.plantSite)?.name || ''}の${Gm.PLANTS[r.plantType]?.short || '発電所'} ${kw(r.plantKw || 0)}` : '発電機');
    const list = [
      [-99, '平常', `${netName}は ${s.f0} Hz で回っている。需要と発電がちょうど釣り合っている。`],
      [
        0,
        r.cause === 'trip' ? `${pName}が止まった` : '需要に発電が追いつかない',
        r.cause === 'trip'
          ? `発電が ${kw(s.lost0)} 急に減った。足りない分は、回っている発電機の回転のエネルギー（慣性）から出るので、回転が遅くなり、周波数が下がる。${r.rocof ? `はじめの速さは 1 秒に ${Gm.rocofTxt(r.rocof)} Hz。` : ''}`
          : `供給が ${kw(s.dP)} 足りない。回っている発電機の慣性から補われ、周波数が下がっていく。`,
      ],
    ];
    if (s.vreAt != null) list.push([s.vreAt, '太陽光・風力も止まった', `下がる速さが 2 Hz/s を超え、インバータが運転を続けられなかった。${kw(r.vreLost)} が一度に止まり、不足は ${kw(s.dP)} になった。`]); // 1.57.0
    if (s.s1At != null) {
      list.push([s.s1At, '負荷遮断 1段目（−0.8 Hz）', `周波数リレー（UFR）が、需要の 10%（${kw(s.L0 * 0.1)}）を切った。電気が止まる町が出る代わりに、網全体が止まるのを防ぐ。`]);
    }
    if (s.s2At != null) {
      list.push([s.s2At, '負荷遮断 2段目（−1.2 Hz）', `1段目では足りず、さらに需要の 20%（${kw(s.L0 * 0.2)}）を切った。残った発電機の余裕だけでは追いつかない。`]);
    }
    if (s.black && s.blackAt != null) {
      list.push([s.blackAt, '全域停電（−2.0 Hz）', '周波数が −2.0 Hz を超えて下がり、発電機が保護装置で外れて全域停電になった。']);
    } else {
      const settleAt = Math.max(2.5, (s.s2At ?? s.s1At ?? 0) + 1.5);
      if (r.afc) {
        list.push([settleAt, `ガバナだけでは ${s.f0} Hz に戻りきらない`, `調速機（ガバナ）と負荷の自己制御で ${(s.f0 - s.settleY).toFixed(2)} Hz あたりでいったん釣り合う（定常偏差）。`]);
        list.push([s.afcStart, `AFC で ${s.f0} Hz へ戻す`, `AFC（自動周波数制御。指令所の段 3）が、${r.vsKw > 0.5 ? `つながった水力の出力と、可変速揚水のくみ上げで ${kw(r.afcKw || 0)} 分を受けて、周波数を戻す（くみ上げを ${kw(r.vsKw)} 減らした）` : `つながった調整池式・ダムの出力を ${kw(r.afcKw || 0)} 上げて周波数を戻す`}。`]);
      } else {
        list.push([settleAt, 'ガバナと負荷の自己制御で落ち着いた', `${r.vsKw > 0.5 ? `可変速揚水も、くみ上げを ${kw(r.vsKw)} 減らして支えた。` : ''}AFC（指令所の段 3）がないので、運転員が手で出力を上げるまで（数分〜）このずれ（${(s.f0 - s.settleY).toFixed(2)} Hz）が続く。`]);
      }
    }
    return list;
  };

  const curPhase = (s, t) => {
    const list = phasesOf(s);
    let p = list[0];
    for (const ph of list) if (ph[0] != null && t >= ph[0]) p = ph;
    return p;
  };

  const tripReadoutHtml = (t) => {
    const p = sim.pts.reduce((a, x) => (x[0] <= t ? x : a), sim.pts[0]);
    const ph = curPhase(sim, t);
    const dead = sim.black && sim.blackAt != null && t >= sim.blackAt;
    return `<div class="readout"><span class="hz ${p[1] < -Gm.FREQ.shed1 ? 'gneg' : ''}">${dead ? '停止（全域停電）' : `${(sim.f0 + p[1]).toFixed(2)} Hz`}</span><span class="sec">${t < 0 ? `起きる ${(-t).toFixed(1)} 秒前` : `起きてから ${t.toFixed(1)} 秒`}</span></div>
      <div class="phase"><b>${esc(ph[1])}</b>${esc(ph[2])}</div>`;
  };

  const tripChartsHtml = (t) => {
    const W = 340, FH = 180, PH = 120;
    const pts = sim.pts;
    const spanT0 = tSpan === 1 ? -0.1 : tSpan === 10 ? -1 : T0;
    const spanT1 = tSpan === 1 ? 1 : tSpan === 10 ? 10 : T1;
    const X = (x) => ((x - spanT0) / (spanT1 - spanT0)) * W;
    const r = 2.2;
    const FY = (x) => 8 + (FH - 16) * ((0.15 - Math.max(-r, Math.min(0.15, x))) / (0.15 + r));
    const shown = pts.filter((p) => p[0] <= t && p[0] >= spanT0 && p[0] <= spanT1);
    const fPath = shown.length > 1 ? `M${shown.map((p) => `${X(p[0]).toFixed(1)},${FY(p[1]).toFixed(1)}`).join(' L')}` : '';

    const pVals = pts.flatMap((p) => [p[2], p[3]]);
    const pMax = Math.max(sim.L0 * 1.08, ...pVals, 1);
    const pMin = Math.max(0, Math.min(sim.L0 * 0.65, ...pVals) * 0.92);
    const pSpan = Math.max(1e-6, pMax - pMin);
    const PY = (v) => 6 + (PH - 12) * ((pMax - v) / pSpan);

    const pmPath = shown.length > 1 ? `M${shown.map((p) => `${X(p[0]).toFixed(1)},${PY(p[2]).toFixed(1)}`).join(' L')}` : '';
    const plPath = shown.length > 1 ? `M${shown.map((p) => `${X(p[0]).toFixed(1)},${PY(p[3]).toFixed(1)}`).join(' L')}` : '';
    const shedArea = shown.length > 1
      ? `M${shown.map((p) => `${X(p[0]).toFixed(1)},${PY(sim.L0).toFixed(1)}`).join(' L')} L${[...shown].reverse().map((p) => `${X(p[0]).toFixed(1)},${PY(sim.L0 - p[4]).toFixed(1)}`).join(' L')}Z`
      : '';

    const tks = tSpan === 1 ? [0, 0.2, 0.4, 0.6, 0.8] : tSpan === 10 ? [0, 2, 4, 6, 8, 10] : [0, 10, 20, 30, 40, 50, 60];
    const ticks = tks.map((s) => `<line x1="${X(s)}" x2="${X(s)}" y1="0" y2="${FH}" stroke="var(--line)"/><text x="${X(s) + 2}" y="${FH - 2}" class="mut">${s}秒</text>`).join('');
    const hl = (v, col, lb) => `<line x1="0" x2="${W}" y1="${FY(v)}" y2="${FY(v)}" stroke="${col}" stroke-dasharray="3 3"/><text x="${W - 2}" y="${FY(v) - 2}" text-anchor="end" style="fill:${col}">${lb}</text>`;
    const tc = Math.min(spanT1, Math.max(spanT0, t));
    const vreMark = sim.vreAt != null && t >= sim.vreAt && tSpan === 1 ? `<line x1="${X(sim.vreAt)}" x2="${X(sim.vreAt)}" y1="0" y2="${FH}" stroke="var(--gpv)" stroke-dasharray="4 3"/><text x="${X(sim.vreAt) + 4}" y="26" style="fill:var(--gpv)">太陽光・風力も止まる</text>` : '';
    const head = `<line x1="${X(tc)}" x2="${X(tc)}" y1="0" y2="${FH}" stroke="var(--primary)" stroke-width="1.2"/>`;
    const blackMark = sim.black && sim.blackAt != null && t >= sim.blackAt && sim.blackAt >= spanT0 && sim.blackAt <= spanT1
      ? `<circle cx="${X(sim.blackAt).toFixed(1)}" cy="${FY(-Gm.FREQ.black).toFixed(1)}" r="4" fill="var(--ng)"/><text x="${(X(sim.blackAt) + (X(sim.blackAt) < 90 ? 6 : -4)).toFixed(1)}" y="${(FY(-Gm.FREQ.black) - 6).toFixed(1)}" text-anchor="${X(sim.blackAt) < 90 ? 'start' : 'end'}" style="fill:var(--ng)">保護で外れた</text>`
      : '';

    return `<h3>周波数（基準 ${sim.f0} Hz からのずれ）</h3>
      <svg class="gchart gmo" viewBox="0 0 ${W} ${FH}" role="img" aria-label="周波数の秒ごとの動き">
        <rect x="0" y="${FY(Gm.FREQ.ok)}" width="${W}" height="${FY(-Gm.FREQ.ok) - FY(Gm.FREQ.ok)}" fill="var(--ok-bg)"/>${ticks}
        ${hl(-Gm.FREQ.shed1, 'var(--idk)', '−0.8 Hz 1段目')}
        ${hl(-Gm.FREQ.shed2, 'var(--gwarn)', '−1.2 Hz 2段目')}
        ${hl(-Gm.FREQ.black, 'var(--ng)', '−2.0 Hz 全域停電')}
        <path d="${fPath}" fill="none" stroke="var(--text)" stroke-width="1.8"/>${vreMark}${blackMark}${head}
      </svg>
      <h3>電力（需要と発電）</h3>
      <svg class="gchart gmo" viewBox="0 0 ${W} ${PH}" role="img" aria-label="発電と需要の秒ごとの動き">
        ${tks.map((s) => `<line x1="${X(s)}" x2="${X(s)}" y1="0" y2="${PH}" stroke="var(--line)"/>`).join('')}
        <path d="${shedArea}" fill="var(--ng)" opacity=".18"/>
        <path d="${plPath}" fill="none" stroke="var(--text)" stroke-width="1.6"/>
        <path d="${pmPath}" fill="none" stroke="var(--ok)" stroke-width="1.6"/>
        <line x1="${X(tc)}" x2="${X(tc)}" y1="0" y2="${PH}" stroke="var(--primary)" stroke-width="1.2"/>
      </svg>
      <p class="legend"><span><i class="gl-dem"></i>需要（切った分を除く）</span><span><i style="background:var(--ok)"></i>発電（残った発電機）</span><span><i style="background:var(--ng);opacity:.3"></i>負荷遮断で切った分</span></p>`;
  };

  const tripTimelineHtml = (t) => {
    const r = sim.rec;
    const rows = [
      [0, r.cause === 'trip' ? `発電機が止まった（不足 ${kw(sim.lost0)}）` : `需要に発電が追いつかない（不足 ${kw(sim.dP)}）`],
      ...(sim.vreAt != null ? [[sim.vreAt, `太陽光・風力も止まった（−${kw(r.vreLost)}。下がる速さ ${Gm.rocofTxt(r.rocof)} Hz/s）`]] : []),
      ...(sim.s1At != null ? [[sim.s1At, `負荷遮断 1段目（−${kw(sim.L0 * 0.1)}）`]] : []),
      ...(sim.s2At != null ? [[sim.s2At, `負荷遮断 2段目（−${kw(sim.L0 * 0.2)}）`]] : []),
      ...(sim.black && sim.blackAt != null
        ? [[sim.blackAt, '−2.0 Hz を超え、発電機が保護で外れた（全域停電）']]
        : [
            [sim.minT, `いちばん下がった：${(sim.f0 + sim.minF).toFixed(2)} Hz`],
            ...(!r.afc ? [[Math.max(4, (sim.s2At ?? sim.s1At ?? 0) + 1.5), `落ち着いた（${(sim.f0 - sim.settleY).toFixed(2)} Hz。AFC なし）`]] : []),
            ...(r.afc ? [[sim.afcStart, `AFC が ${sim.f0} Hz へ戻しはじめる`]] : []),
          ]),
    ];
    return `<ul class="gtl">${rows.map(([tt, txt]) => `<li class="${t >= tt ? 'on' : ''}"><span class="tt">${tt.toFixed(tt < 10 ? 2 : 0)} 秒</span><span>${esc(txt)}</span></li>`).join('')}</ul>`;
  };

  const renderTrip = () => {
    if (!sim) {
      return '<p class="small note">まだ交流の発電記録がないため、事故の瞬間を再現できません（交流の発電所が動くと試せます）。</p>';
    }
    const r = sim.rec;
    const notice = r.whatIf
      ? `<p class="small gswarn"><b>もしも（いまの系統で計算）</b>：${esc(r.netLabel || '')}で${r.picked ? '、' : 'いちばん大きい '}${esc(r.plantLabel || '')} が、いまの出力のまま止まったときの再現</p>`
      : r.cause === 'short'
        ? `<p class="small gswarn">この 1 時間の不足 ${kw(sim.dP)} が、まとめて急に起きたとして再現（本当は需要がゆっくり増える）</p>`
        : `<p class="small note">${esc(fqLogTitle(g, r))}（${esc(timeLabel(r.t))}）</p>`;
    const govLimitNote = r.govLimit > 0 && (r.shed > 0 || r.black || r.whatIf)
      ? `<p class="small gswarn">負荷制限の発電所が ${r.govLimit} 台あり、ガバナで応えられたのは ${kw(r.govRespKw ?? 0)} だけだった。</p>`
      : '';
    return `${notice}${govLimitNote}
      <div data-tripread>${tripReadoutHtml(playT)}</div>
      <div class="ctrl"><button class="btn small" data-play>${playing ? '❚❚ 止める' : '▶ 再生'}</button>
        ${[[0.1, '0.1倍'], [0.25, '0.25倍'], [1, '1倍']].map(([v, lb]) => `<button class="btn small ${speed === v ? 'on' : ''}" data-spd="${v}">${lb}</button>`).join('')}
      </div>
      <div class="ctrl"><span class="small">グラフの範囲</span>${[...(sim.vreAt != null ? [[1, '1秒']] : []), [10, sim.vreAt != null ? '10秒' : '最初の10秒'], [60, '60秒']].map(([v, lb]) => `<button class="btn small ${tSpan === v ? 'on' : ''}" data-span="${v}">${lb}</button>`).join('')}
        <input type="range" data-scrub min="${T0}" max="${T1}" step="0.05" value="${playT}" aria-label="時刻">
      </div>
      <div data-tripcharts>${tripChartsHtml(playT)}</div>
      <div data-triptl>${tripTimelineHtml(playT)}</div>
      <p class="small note">再現：ゲームの計算は 1 時間ごとなので、秒ごとの記録はない。ここは、足りなかった電力（${kw(sim.dP)}）、回っていた発電機の大きさ（慣性）、ガバナと負荷の自己制御、周波数リレーの設定から、秒単位の動きを計算し直したもの。数字は目安。</p>
      ${fqUnitsHtml}`;
  };

  const renderZoom = () => {
    const allHist = g.hist || [];
    const hs = allHist.slice(-zRange);
    const tabs = `<div class="gseg">${[[6, '6時間'], [24, '24時間'], [72, '72時間'], [168, '7日']].map(([v, lb]) => `<button class="btn small ${zRange === v ? 'on' : ''}" data-range="${v}">${lb}</button>`).join('')}</div>`;
    if (!hs.length) return `${tabs}<p class="note">まだ 1 時間ごとの記録がありません。</p>`;
    const W = 340, H = 220, FH = 110;
    const max = Math.max(1e-9, ...hs.map((h) => Math.max(h[1], hTop(h)))) * 1.1;
    const X = (i) => (hs.length <= 1 ? W / 2 : (i / (hs.length - 1)) * W);
    const Y = (v) => H - (v / max) * H;
    const area = (lo, hi) => (hs.length === 1
      ? `M0,${Y(hi(hs[0])).toFixed(1)} L${W},${Y(hi(hs[0])).toFixed(1)} L${W},${Y(lo(hs[0])).toFixed(1)} L0,${Y(lo(hs[0])).toFixed(1)}Z`
      : `M${hs.map((h, i) => `${X(i).toFixed(1)},${Y(hi(h)).toFixed(1)}`).join(' L')} L${hs.map((h, i) => `${X(hs.length - 1 - i).toFixed(1)},${Y(lo(hs[hs.length - 1 - i])).toFixed(1)}`).join(' L')}Z`);
    // 1.33.1 縦の目盛り（Yf）を受け取る。周波数の線は FY で描く（電力の Y のままだと枠の外に出て見えなかった）
    const line = (f, Yf = Y) => (hs.length === 1 ? `M0,${Yf(f(hs[0])).toFixed(1)} L${W},${Yf(f(hs[0])).toFixed(1)}` : `M${hs.map((h, i) => `${X(i).toFixed(1)},${Yf(f(h)).toFixed(1)}`).join(' L')}`);
    const stepMark = zRange > 72 ? 24 : zRange > 24 ? 6 : zRange > 6 ? 3 : 1;
    const marks = hs.map((h, i) => {
      const hr = h[0] % 24;
      if (hr % stepMark !== 0) return '';
      const lb = zRange > 72 ? `${Math.floor(h[0] / 24) + 1}日` : `${hr}時`;
      return `<line x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="0" y2="${H}" stroke="var(--line)" stroke-width="${hr === 0 ? 1.3 : 0.8}" opacity="${hr === 0 ? 1 : 0.55}"/><text x="${Math.min(W - 22, X(i) + 2).toFixed(1)}" y="10" class="mut">${lb}</text>`;
    }).join('');
    const sel = zSel != null && zSel < hs.length ? zSel : null;
    const cur = sel != null ? `<line x1="${X(sel).toFixed(1)}" x2="${X(sel).toFixed(1)}" y1="0" y2="${H}" stroke="var(--primary)" stroke-width="1.4"/>` : '';
    const curF = sel != null ? `<line x1="${X(sel).toFixed(1)}" x2="${X(sel).toFixed(1)}" y1="0" y2="${FH}" stroke="var(--primary)" stroke-width="1.4"/>` : '';

    const logByT = new Map();
    for (let li = 0; li < (g.fqLog || []).length; li++) {
      const e = g.fqLog[li];
      if (!logByT.has(e.t)) logByT.set(e.t, { rec: e, idx: li });
    }
    const f0 = Gm.freqNow(g);
    let rd = 'グラフを指でなぞると、その時間の値が出ます';
    if (sel != null) {
      const h = hs[sel];
      const hit = logByT.get(h[0]);
      const hzTxt = f0 ? ` ・ 周波数 ${(f0 + h[6]).toFixed(2)} Hz` : '';
      const hitHtml = hit ? `<br><b class="gneg">この時間に ${esc(fqLogTitle(g, hit.rec))}</b> <button class="link" data-zrec="${hit.idx}">事故の瞬間を見る</button>` : '';
      rd = `<b>${esc(timeLabel(h[0]))}</b>　需要 ${kw(h[1])} ・ 届 ${kw(h[2])}<br>水力 ${kw(h[5])} ・ 火力 ${kw(h[4])}${h[7] != null ? `<br>${h[8] > 0 ? `風力 ${kw(h[8])} ・ ` : ''}太陽光 ${kw(h[7])}${h[9] > 0 ? ` ・ 抑えた分 ${kw(h[9])}` : ''}${h[3] > 0 ? ` ・ 直流 ${kw(h[3])}` : ''}` : ` ・ 直流 ${kw(h[3])}`}${hzTxt}${hitHtml}`;
    }

    const r = 1.0;
    const FY = (x) => FH / 2 - (Math.max(-r, Math.min(r, x)) / r) * (FH / 2 - 4);
    const freqDots = hs.map((h, i) => (logByT.has(h[0]) ? `<circle cx="${X(i).toFixed(1)}" cy="${FY(h[6]).toFixed(1)}" r="3.6" fill="var(--ng)" stroke="var(--card)" stroke-width="1"/>` : '')).join('');
    const freqHtml = f0
      ? `<h3>周波数（±1 Hz の範囲）</h3>
        <svg class="gchart gmo" viewBox="0 0 ${W} ${FH}" data-zsvg>
          <rect x="0" y="${FY(Gm.FREQ.ok)}" width="${W}" height="${FY(-Gm.FREQ.ok) - FY(Gm.FREQ.ok)}" fill="var(--ok-bg)"/>
          <line x1="0" x2="${W}" y1="${FY(-Gm.FREQ.shed1)}" y2="${FY(-Gm.FREQ.shed1)}" stroke="var(--idk)" stroke-dasharray="3 3"/>
          <path d="${line((h) => h[6], FY)}" fill="none" stroke="var(--text)" stroke-width="1.6"/>${freqDots}${curF}
        </svg>`
      : '<p class="small note">直流のあいだは周波数がありません。</p>';

    return `${tabs}
      <div class="gzread">${rd}</div>
      <div style="touch-action:pan-y">
        <h3>需要と電源（上端 ${kw(max)}）</h3>
        <svg class="gchart gmo" viewBox="0 0 ${W} ${H}" data-zsvg>${marks}
          <path d="${area(() => 0, (h) => h[5])}" fill="var(--ghydro)" opacity=".85"/>
          <path d="${area((h) => h[5], (h) => h[5] + h[4])}" fill="var(--gcoal)" opacity=".85"/>
          <path d="${area((h) => h[5] + h[4], (h) => h[5] + h[4] + h[3])}" fill="var(--gdc)" opacity=".85"/>${vreBands(hs, area, line, 'gvhz')}
          <path d="${line((h) => h[1])}" fill="none" stroke="var(--text)" stroke-width="1.8"/>
          <path d="${line((h) => h[2])}" fill="none" stroke="var(--ok)" stroke-width="1.4" stroke-dasharray="3 3"/>${cur}
        </svg>
        <p class="legend"><span><i class="gl-hydro"></i>水力</span><span><i class="gl-coal"></i>火力（交流）</span>${hs.some((h) => h[3] > 0) || !hs.some((h) => h[7] != null) ? '<span><i class="gl-dc"></i>直流の火力</span>' : ''}${vreLegend(hs)}<span><i class="gl-dem"></i>需要</span><span>緑の点線＝届いた分</span></p>
        ${freqHtml}
      </div>
      <p class="small note">ゲームの記録は 1 時間ごと。1 時間の中の速い動きは「事故の瞬間（再現）」で見る。</p>`;
  };

  const updTrip = () => {
    if (!sim) return;
    const a = $('[data-tripread]'), b = $('[data-tripcharts]'), c = $('[data-triptl]'), sc = $('[data-scrub]');
    if (!a) return;
    a.innerHTML = tripReadoutHtml(playT);
    b.innerHTML = tripChartsHtml(playT);
    c.innerHTML = tripTimelineHtml(playT);
    if (sc && document.activeElement !== sc) sc.value = playT;
  };

  const drawOv = () => {
    $('[data-ovtitle]').textContent = ovTab === 'trip' ? '事故の瞬間（再現）' : '需要と電源・周波数の拡大';
    ov.querySelectorAll('[data-ovtab]').forEach((b) => b.classList.toggle('on', b.dataset.ovtab === ovTab));
    $('[data-ovbody]').innerHTML = ovTab === 'trip' ? renderTrip() : renderZoom();
  };

  const loop = (ts) => {
    if (!playing || !sim || !ov.isConnected) {
      lastTs = null;
      return;
    }
    if (lastTs != null) {
      const from = playT;
      playT = Math.min(T1, playT + ((ts - lastTs) / 1000) * speed);
      soundAt(from, playT);
    }
    lastTs = ts;
    updTrip();
    if (playT >= T1) {
      stopPlay();
      drawOv();
      return;
    }
    raf = requestAnimationFrame(loop);
  };

  const zPick = (ev) => {
    const svg = ev.target.closest('[data-zsvg]');
    if (!svg) return;
    const rc = svg.getBoundingClientRect();
    const n = Math.min(zRange, (g.hist || []).length);
    if (!n || !(rc.width > 0)) return;
    const cx = ev.touches ? ev.touches[0].clientX : ev.clientX;
    const x = Math.max(0, Math.min(1, (cx - rc.left) / rc.width));
    zSel = Math.round(x * (n - 1));
    drawOv();
  };

  ov.addEventListener('pointerdown', zPick);
  ov.addEventListener('pointermove', (ev) => {
    if (ev.buttons || ev.pointerType === 'touch') zPick(ev);
  });
  ov.addEventListener('input', (ev) => {
    if (ev.target.dataset.scrub !== undefined && sim) {
      playT = Number(ev.target.value);
      stopPlay();
      updTrip();
      const pb = $('[data-play]');
      if (pb) pb.textContent = '▶ 再生';
    }
  });
  ov.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.ovclose !== undefined) return close();
    if (b.dataset.ovtab) {
      stopPlay();
      ovTab = b.dataset.ovtab;
      if (ovTab === 'trip' && sim) playT = T1;
      return drawOv();
    }
    if (b.dataset.play !== undefined && sim) {
      if (playT >= T1 - 0.01) playT = -1;
      if (playing) stopPlay();
      else {
        playing = true;
        raf = requestAnimationFrame(loop);
      }
      return drawOv();
    }
    if (b.dataset.spd) {
      speed = Number(b.dataset.spd);
      ov.querySelectorAll('[data-spd]').forEach((x) => x.classList.toggle('on', x === b));
      return;
    }
    if (b.dataset.span) {
      tSpan = Number(b.dataset.span);
      return drawOv();
    }
    if (b.dataset.range) {
      zRange = Number(b.dataset.range);
      zSel = null;
      return drawOv();
    }
    if (b.dataset.zrec !== undefined) {
      const rec = (g.fqLog || [])[Number(b.dataset.zrec)];
      if (!rec) return;
      curRec = rec;
      sim = simulateFreqEvent(curRec);
      tSpan = sim.vreAt != null ? 1 : 10;
      ovTab = 'trip';
      playT = reduced ? T1 : -1;
      stopPlay();
      if (!reduced) {
        playing = true;
        raf = requestAnimationFrame(loop);
      }
      return drawOv();
    }
    if (b.dataset.unitgo) {
      const u = b.dataset.unitgo;
      close();
      opts.onUnit?.(u);
    }
  });

  drawOv();
  if (playing && sim) raf = requestAnimationFrame(loop);
  return { close };
}
