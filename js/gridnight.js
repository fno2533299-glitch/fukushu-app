// 動く系統の計算（1.59.0）：深夜電力（夜の料金を安くして、住宅の電気温水器で夜の需要を増やす）
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 広まる大きさ・料金・広まる速さはゲームの値。測定 試作/検算/深夜電力/測る_深夜電力.mjs。内容決め 試作/深夜電力_内容決め.md

import { LOADS, YEAR_DAYS } from './griddata.js';

export const NIGHT_ERA = 6; // 高度成長から
export const DAYHEAT_ERA = 7; // 昼に沸かすのは現代から
// yen＝夜の料金（円/kWh）、k＝住宅の契約 1 kW あたり、広まりきったときの温水器の大きさ kW
export const NIGHT_PLANS = {
  y12: { yen: 12, k: 0.15 },
  y9: { yen: 9, k: 0.25 },
  y6: { yen: 6, k: 0.5 },
};
export const nightGrow = () => 0.5 / (24 * YEAR_DAYS); // 1 時間に増える（減る）大きさ：ゲームの 1 年で 0.5 kW
export const NIGHT_HOURS = 8; // 23〜7 時
export const DAYHEAT_HOURS = 6; // 9〜15 時（1 日の量は夜と同じ）
export const NIGHT_UNITS = ['power-system-U05', 'denken3-denryoku-U03'];

const hourOf = (t) => ((t % 24) + 24) % 24;
export const nightHour = (day, t) => { const h = hourOf(t); return day ? h >= 9 && h < 15 : h >= 23 || h < 7; };
export const nightOpen = (G) => (G?.era || 1) >= NIGHT_ERA && !!G?.tech?.nightP;
export const dayHeatOpen = (G) => (G?.era || 1) >= DAYHEAT_ERA && !!G?.tech?.dayHeat;
export const nightDayOn = (G) => !!G?.night?.day && dayHeatOpen(G);
export const nightYen = (G) => G?.night?.yen ?? LOADS.home.rate;

// 需要に足す kW（gridnet.js の loadKw・loadKwC から）。季節・使用制限では変わらない
export function nightKw(G, ld, t) {
  const k = G?.night?.k;
  if (!k || ld.type !== 'home') return 0;
  const day = nightDayOn(G);
  return nightHour(day, t) ? ld.kw * k * (day ? NIGHT_HOURS / DAYHEAT_HOURS : 1) : 0;
}
// 契約 1 kW の住宅が 1 日に温水器で使う量（kWh）
export const nightDayKwh = (G) => (G?.night?.k || 0) * NIGHT_HOURS;

export function setNight(G, plan) {
  if (plan && !NIGHT_PLANS[plan]) return { ok: false, why: '料金が選べない' };
  if (plan && !nightOpen(G)) return { ok: false, why: '研究「深夜電力」のあと' };
  if (!plan && !G.night) return { ok: true };
  const n = (G.night ||= { plan: null, yen: LOADS.home.rate, k: 0, day: false });
  n.plan = plan || null;
  if (plan) n.yen = NIGHT_PLANS[plan].yen; // やめても、残っている温水器の料金は前のまま
  return { ok: true };
}
export function setNightDay(G, day) {
  if (!G.night) return { ok: false, why: '夜の料金を選んでから' };
  if (day && !dayHeatOpen(G)) return { ok: false, why: '研究「昼に沸かす給湯機」のあと' };
  G.night.day = !!day;
  return { ok: true };
}
// 1 時間ぶん広まる・減る（gridstep.js の step から）
export function growNight(G) {
  const n = G.night;
  if (!n) return;
  const to = n.plan ? NIGHT_PLANS[n.plan].k : 0;
  n.k = to > n.k ? Math.min(to, n.k + nightGrow()) : Math.max(to, n.k - nightGrow());
}
