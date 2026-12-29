// 動く系統の計算（1.70.0）：町のビルのエレベーターの相談（つり合いおもり・電動機の出力・電流の進み角・回生）
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 電動機の定数・効率・値段・運転の回数はゲームの値。検算 試作/検算/エレベーター/検算_エレベーター.py。内容決め 試作/エレベーターの相談_内容決め.md
// 史実：三菱電機技報 1998 年 10 月号（機械室レス・永久磁石式ギヤレス巻上機）、2002 年 1 月号（積載 1,000 kg 以下・105 m/min 以下、回生電力をためて消費電力を 20% 以上減らす）

import { newEconDay, nodeOf, rnd } from './griddata.js';
import { addReport, note } from './gridevents.js';
import { askForTown, ensureMach, MACH_ASK_HOURS, MACH_EVAL_YEARS, MACH_MAX_ASKS, MACH_MAX_MODELS, MACH_REP_GAIN, machUsageCounts } from './gridconsult.js';

export const LIFT_ERA = 7; // 現代（era 7）から
export const LIFT_ASK_P = 0.3;
export const LIFT_G = 9.8;
export const LIFT_M = 1000; // 積載 kg（15 人）
export const LIFT_CAGE = 1200; // かご kg
export const LIFT_V = 1.75; // かごの速さ m/s（105 m/min）
export const LIFT_R = 0.2; // 綱車の半径 m
export const LIFT_WM = (2 * LIFT_V) / LIFT_R; // 2 本がけ：ロープはかごの 2 倍の速さ。綱車の角速度 rad/s
export const LIFT_RPM = (LIFT_WM * 60) / (2 * Math.PI);
export const LIFT_P = 10; // 極対数
export const LIFT_W = LIFT_P * LIFT_WM; // 電気角速度 rad/s
export const LIFT_VMAX = 200; // 三相 200 V の電源で作れる線間電圧（実効値）の上限。絶対変換なので dq の大きさ＝線間の実効値
export const LIFT_KVA = 30; // ビルの受電設備の空き kW
export const LIFT_REF = 11; // 定数を決めた大きさ kW
export const LIFT_IMAX = 75; // 11 kW の電動機・インバータの電流の上限 A（dq の大きさ）
export const LIFT_CAPS = [7.5, 11, 15, 22, 45, 55];
export const LIFT_BETA_MAX = 60;
export const LIFT_TRIPS = 800; // 1 日の運転（片道の回数）
export const LIFT_RUN = 20; // 1 回に動く高さ m
export const LIFT_LOADS = [[0, 0.3], [0.2, 0.35], [0.4, 0.2], [0.6, 0.1], [0.8, 0.05]]; // 乗っている割合と、その回数の割合
export const LIFT_IDLE = 0.15; // 制御盤・灯り kW（1 日中）
export const LIFT_YEN = 20; // 円/kWh
export const LIFT_CW = {
  none: { name: 'なし（巻胴）', short: 'おもりなし', code: 'N', kg: 0, yen: 600000, text: 'ロープを太い筒（巻胴）に巻き取って、かごをそのまま引き上げる' },
  cage: { name: 'かごと同じ', short: 'おもり＝かご', code: 'C', kg: LIFT_CAGE, yen: 240000, text: `かごと同じ ${LIFT_CAGE.toLocaleString('ja-JP')} kg のおもりを、ロープの反対側につるす` },
  half: { name: 'かご＋積載の半分', short: 'おもり＝かご＋半分', code: 'H', kg: LIFT_CAGE + LIFT_M / 2, yen: 340000, text: `かごの ${LIFT_CAGE.toLocaleString('ja-JP')} kg に、積載の半分の ${LIFT_M / 2} kg を足したおもりをつるす` },
};
export const LIFT_MOTOR = {
  im: { name: '誘導電動機＋歯車', short: '誘導＋歯車', code: 'IM', eff: 0.8, yen: 80000, room: 800000, text: '速く回る誘導電動機を、歯車で遅くして綱車を回す。歯車で損が出て、機械の効率は 80%。1 kW 8 万円と、屋上の機械室 80 万円' },
  spm: { name: '表面磁石 SPMSM', short: '表面磁石', code: 'S', eff: 0.9, yen: 150000, psi: 0.8, ld: 0.006, lq: 0.006, r: 0.27, text: '回転子の表面に磁石を貼った同期電動機で、綱車を直接回す。どの向きも磁気の通りやすさが同じ（L_d＝L_q）。機械の効率は 90%。薄いので昇降路の中に置ける。1 kW 15 万円' },
  ipm: { name: '埋込磁石 IPMSM', short: '埋込磁石', code: 'I', eff: 0.9, yen: 150000, psi: 0.8, ld: 0.005, lq: 0.012, r: 0.27, text: '回転子の鉄の中に磁石を埋めた同期電動機で、綱車を直接回す。磁石の向き（d 軸）は磁束が通りにくい（L_d＜L_q）。機械の効率は 90%。薄いので昇降路の中に置ける。1 kW 15 万円' },
};
export const LIFT_BRAKE = {
  res: { name: '抵抗で熱にする', short: '抵抗', code: 'R', yen: 0, text: '電動機が発電機になったときの電気を、抵抗器で熱にして捨てる' },
  gen: { name: '電源へ返す（回生）', short: '回生', code: 'G', yen: 500000, eff: 0.9, text: '電動機が発電機になったときの電気を、変換器で電源に返す。変換器は 50 万円、返せるのは 90%' },
};
export const LIFT_UNITS = ['machinery-2-U09', 'machinery-2-U10', 'denken3-kikai-U06', 'denken2-kikai-U06'];
export const LIFT_TRIGGERS = { app: '店を新しくつないだとき' };
export const LIFT_THINK = '重さの差だけを電動機が持ち上げる。同じトルクを出す i_d と i_q の組は 1 本の曲線になり、原点からの距離が電流の大きさになる';
export const LIFT_STD_DESIGN = { cw: 'cage', cap: 11, motor: 'im', beta: 0, brake: 'res' };
export const LIFT_AUTO_DESIGN = { cw: 'half', cap: 11, motor: 'im', beta: 0, brake: 'res' }; // おまかせ（歯車つきの標準品）

export function normalizeLiftDesign(raw = {}) {
  const motor = LIFT_MOTOR[raw?.motor] ? raw.motor : LIFT_STD_DESIGN.motor;
  const b = Math.round(Number(raw?.beta));
  return {
    cw: LIFT_CW[raw?.cw] ? raw.cw : LIFT_STD_DESIGN.cw,
    cap: LIFT_CAPS.includes(Number(raw?.cap)) ? Number(raw.cap) : LIFT_STD_DESIGN.cap,
    motor,
    beta: motor === 'im' || !Number.isFinite(b) ? 0 : Math.max(0, Math.min(LIFT_BETA_MAX, b)),
    brake: LIFT_BRAKE[raw?.brake] ? raw.brake : LIFT_STD_DESIGN.brake,
  };
}
export function liftModelId(raw) {
  const d = normalizeLiftDesign(raw);
  return `EL-${LIFT_CW[d.cw].code}${LIFT_MOTOR[d.motor].code}${d.cap}${d.motor === 'im' ? '' : `-${d.beta}`}-${LIFT_BRAKE[d.brake].code}`;
}
export const liftDesignName = (raw) => {
  const d = normalizeLiftDesign(raw);
  return `${LIFT_CW[d.cw].short}・${LIFT_MOTOR[d.motor].short} ${d.cap} kW・${LIFT_BRAKE[d.brake].short}`;
};

// ---- 永久磁石同期電動機（T ＝ p{ψ·i_q ＋ (L_d − L_q)·i_d·i_q}、i_d ＝ −I sinβ、i_q ＝ I cosβ） ----
// 大きさ cap の電動機の定数：同じ電圧で電流を cap に比例させる（L と r は反比例）
export function liftConst(motor, cap) {
  const M = LIFT_MOTOR[motor], k = cap / LIFT_REF;
  return M.psi ? { psi: M.psi, ld: M.ld / k, lq: M.lq / k, r: M.r / k, imax: LIFT_IMAX * k } : null;
}
export function liftTorque(c, I, beta) {
  const b = (beta * Math.PI) / 180;
  const mag = LIFT_P * c.psi * I * Math.cos(b), rel = LIFT_P * 0.5 * (c.lq - c.ld) * I * I * Math.sin(2 * b);
  return { mag, rel, T: mag + rel };
}
// トルク T を進み角 beta で出すときの電流の大きさ（2 次方程式の正の解）
export function liftCurrent(c, T, beta) {
  const b = (beta * Math.PI) / 180, y = Math.abs(T) / LIFT_P;
  const a = 0.5 * (c.lq - c.ld) * Math.sin(2 * b), h = c.psi * Math.cos(b);
  return a < 1e-9 ? y / h : (-h + Math.sqrt(h * h + 4 * a * y)) / (2 * a);
}
export function liftDq(c, T, beta) {
  const I = liftCurrent(c, T, beta), b = (beta * Math.PI) / 180;
  const id = -I * Math.sin(b), iq = I * Math.cos(b);
  const fd = c.psi + c.ld * id, fq = c.lq * iq; // 磁束鎖交数
  const vd = c.r * id - LIFT_W * fq, vq = c.r * iq + LIFT_W * fd;
  return { I, id, iq, fd, fq, vd, vq, V: Math.hypot(vd, vq), cu: c.r * I * I, ...liftTorque(c, I, beta) };
}
// 同じトルクをいちばん小さい電流で出す角（MTPA）
export function liftMtpa(c, T) {
  let lo = 0, hi = 60;
  for (let i = 0; i < 60; i++) {
    const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3;
    if (liftCurrent(c, T, a) < liftCurrent(c, T, b)) hi = b;
    else lo = a;
  }
  const beta = (lo + hi) / 2;
  return { beta: beta < 0.01 ? 0 : beta, I: liftCurrent(c, T, beta) };
}

// 1 回の運転：乗っている割合 x、向き dir（1＝上り・−1＝下り）。kW は＋が電源からもらう、−が電源へ返す
export function liftRide(raw, x, dir) {
  const d = normalizeLiftDesign(raw), M = LIFT_MOTOR[d.motor];
  const dm = LIFT_CAGE + LIFT_M * x - LIFT_CW[d.cw].kg; // かごの側が重い分 kg
  const load = (LIFT_G * dm * LIFT_V * dir) / 1000; // かごを動かす仕事率 kW
  const pm = load >= 0 ? load / M.eff : load * M.eff; // 電動機の軸 kW
  const c = liftConst(d.motor, d.cap);
  const cu = c ? liftDq(c, (pm * 1000) / LIFT_WM, d.beta).cu / 1000 : 0.05 * d.cap + 0.07 * d.cap * (pm / d.cap) ** 2;
  const loss = cu + 0.02 * d.cap; // 銅損（誘導電動機は磁束を作る電流の分も）＋鉄損など
  const el = pm + loss; // 電動機の端子 kW
  const back = el < 0 ? -el : 0;
  return { dm, load, pm, cu, loss, back, kw: el >= 0 ? el : d.brake === 'gen' ? el * LIFT_BRAKE.gen.eff : 0, heat: el < 0 && d.brake === 'res' ? back : 0 };
}
export function evaluateLift(raw) {
  const d = normalizeLiftDesign(raw);
  const C = LIFT_CW[d.cw], M = LIFT_MOTOR[d.motor], B = LIFT_BRAKE[d.brake];
  const dm = LIFT_CAGE + LIFT_M - C.kg;
  const need = (LIFT_G * dm * LIFT_V) / 1000 / M.eff; // 電験3種 機械「電動機応用」の式
  const T = (need * 1000) / LIFT_WM;
  const c = liftConst(d.motor, d.cap);
  const q = c ? liftDq(c, T, d.beta) : null;
  const top = liftRide(d, 1, 1).kw;
  const h = LIFT_RUN / LIFT_V / 3600; // 1 回の時間 h
  let used = 0, back = 0, heat = 0;
  for (const [x, w] of LIFT_LOADS) for (const dir of [1, -1]) {
    const r = liftRide(d, x, dir), n = (LIFT_TRIPS * w * h) / 2;
    if (r.kw > 0) used += r.kw * n;
    else back -= r.kw * n;
    heat += r.heat * n;
  }
  const idle = LIFT_IDLE * 24, day = used + idle - back;
  const cost = Math.round(C.yen + d.cap * M.yen + (M.room || 0) + B.yen);
  const yenYear = day * LIFT_YEN * 365;
  const f = (v, n = 1) => v.toLocaleString('ja-JP', { minimumFractionDigits: n, maximumFractionDigits: n });
  const checks = [
    { key: 'cap', name: `満員で上がれる（要る出力 ≦ ${d.cap} kW）`, ok: need <= d.cap + 1e-9, val: `${f(need)} kW` },
    { key: 'kva', name: `受電設備の空き ${LIFT_KVA} kW に入る`, ok: top <= LIFT_KVA + 1e-9, val: `${f(top)} kW` },
  ];
  if (q) {
    checks.push({ key: 'amp', name: `電流が上限 ${f(c.imax, 0)} A 以下`, ok: q.I <= c.imax + 1e-9, val: `${f(q.I)} A` });
    checks.push({ key: 'volt', name: `電圧が上限 ${LIFT_VMAX} V 以下`, ok: q.V <= LIFT_VMAX + 1e-9, val: `${f(q.V, 0)} V` });
  }
  return {
    id: liftModelId(d), d, kind: 'lift', dm, need, T, c, q, top, used, back, heat, idle, day, cost, yenYear, checks,
    pass: checks.every((x) => x.ok),
    cost15: cost + yenYear * MACH_EVAL_YEARS,
    formula: `9.8 × ${dm.toLocaleString('ja-JP')} kg × ${LIFT_V} m/s ÷ (1,000 × ${M.eff}) ＝ ${f(need)} kW`,
  };
}
export const liftFee = (ev) => Math.round(ev?.cost || 0); // 相談料＝設備費
export const townLiftDesign = (G, town) => G?.mach?.liftD?.[town] || null;

// ---- 相談 ----
export const liftAskForTown = (G, townId) => askForTown(G, townId, 'lift');
export function addLiftAsk(G, townId, { trigger = 'app', loadId = null } = {}) {
  if (!G || (G.era || 1) < LIFT_ERA || !townId) return null;
  if (!(G.loads || []).some((l) => l.town === townId && l.type === 'shop')) return null;
  const m = ensureMach(G);
  const cur = liftAskForTown(G, townId);
  if (cur) return cur;
  if (m.asks.length >= MACH_MAX_ASKS || m.liftByTown?.[townId] > 0) return null; // 1 つの町に 1 回だけ
  const ask = { id: `M${G.nextId++}`, kind: 'lift', town: townId, loadId: loadId || null, trigger, at: G.t, until: G.t + MACH_ASK_HOURS };
  m.asks.push(ask);
  return ask;
}
// 町の動力の申し込みを受けたとき 30%
export function maybeAskLiftOnShop(G, ld) {
  if (!G || !ld || ld.type !== 'shop' || (G.era || 1) < LIFT_ERA) return null;
  const m = ensureMach(G);
  if (m.asks.length >= MACH_MAX_ASKS || m.liftByTown?.[ld.town] > 0 || liftAskForTown(G, ld.town)) return null;
  if (rnd(G) >= LIFT_ASK_P) return null;
  return addLiftAsk(G, ld.town, { trigger: 'app', loadId: ld.id });
}
export function saveLiftModel(G, rawD, { delivered = false } = {}) {
  const m = ensureMach(G);
  const ev = evaluateLift(rawD);
  const item = { id: ev.id, kind: 'lift', d: ev.d, pass: ev.pass, cost: ev.cost, delivered: !!delivered, savedAt: G.t };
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
// 納めた後に出す、進み角の答え合わせ
export function liftBetaResult(ev) {
  if (!ev?.q) return '';
  const o = liftMtpa(ev.c, ev.T);
  const up = (ev.q.cu / (ev.c.r * o.I * o.I) - 1) * 100;
  return `同じトルクをいちばん小さい電流で出す進み角（MTPA）は ${Math.round(o.beta)}°、選んだのは ${ev.d.beta}°（銅損の差 ${up < 0.5 ? '1% 未満' : `＋${Math.round(up)}%`}）`;
}
export function deliverLift(G, askId, rawD) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const ask = m.asks[idx];
  if (ask.kind !== 'lift') return { ok: false, why: 'この相談はエレベーターの相談ではない' };
  const ev = evaluateLift(rawD);
  if (!ev.pass) return { ok: false, why: '相談の条件をすべて満たす必要がある' };
  const sv = saveLiftModel(G, ev.d, { delivered: true });
  if (!sv.ok) return sv;
  m.asks.splice(idx, 1);
  m.done += 1;
  (m.liftByTown ||= {})[ask.town] = (m.liftByTown[ask.town] || 0) + 1;
  (m.liftD ||= {})[ask.town] = { ...ev.d };
  const fee = liftFee(ev);
  G.yen = (G.yen || 0) + fee;
  (G.econCur ||= newEconDay()).reward += fee;
  const rep0 = G.rep[ask.town] ?? 1;
  G.rep[ask.town] = Math.min(1, rep0 + MACH_REP_GAIN);
  const repUp = G.rep[ask.town] > rep0 + 1e-9;
  const tname = nodeOf(G, ask.town)?.name || ask.town;
  const feeTxt = `相談料 +${fee.toLocaleString('ja-JP')} 円`;
  const beta = liftBetaResult(ev);
  note(G, `${tname}のビルにエレベーター ${ev.id} を納めた（${feeTxt}）`);
  addReport(G, {
    title: `${tname}のビルにエレベーターを納めた`,
    what: `型番 ${ev.id}（${liftDesignName(ev.d)}）を納めた。${feeTxt}（設備費と同じ）${repUp ? '／町の信用が上がった' : ''}。電気は 1 日 ${ev.day.toFixed(1)} kWh${ev.back > 0.05 ? `（電源へ返した ${ev.back.toFixed(1)} kWh を引いた値）` : ''}。${beta ? `${beta}。` : ''}`,
    units: LIFT_UNITS,
    ok: true,
  });
  return { ok: true, id: ev.id, fee, town: ask.town, ev, repUp, eff: beta || '歯車つきの誘導電動機で動く' };
}
// おまかせ：歯車つきの標準品。見返りなし
export function deliverLiftAuto(G, askId) {
  const m = ensureMach(G);
  const idx = m.asks.findIndex((a) => a.id === askId);
  if (idx < 0) return { ok: false, why: 'この相談はもう終わっている' };
  const [ask] = m.asks.splice(idx, 1);
  note(G, `${nodeOf(G, ask.town)?.name || ask.town}のビルは、歯車つきの標準のエレベーターにした（見返りなし）`);
  return { ok: true, town: ask.town, auto: true };
}
