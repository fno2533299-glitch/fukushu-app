// 動く系統の計算（1.72.0）：地熱発電（気水分離器の温度・シングル／ダブルフラッシュ・蒸気の減り・補充井）
// 画面や保存に依存しない。ほかのファイルを読まない（griddata.js がここを読む）。値の出典と検算は 試作/地熱発電_内容決め.md
// 発電所 p は type 'geo'、p.gm（方式 'dry'・'single'・'double'）、p.gT（気水分離器の温度 ℃）、p.stm（蒸気の残り。1 ＝ 建てたとき）、p.drillAt（補充井の完成）を持つ

// 飽和蒸気の表：[温度 ℃, 圧力 MPa, 飽和水 hf, 飽和蒸気 hg（kJ/kg）, sf, sg（kJ/(kg·K)）]。試作/検算/地熱/飽和の表_作る.mjs の出力
export const GEO_SAT = [
  [30, 0.0042, 126.1, 2555.5, 0.4378, 8.4514], [40, 0.0074, 167.5, 2574.1, 0.5719, 8.257], [50, 0.0124, 209.2, 2591.7, 0.7032, 8.0757],
  [60, 0.0199, 251.3, 2609, 0.8312, 7.9083], [70, 0.0312, 293.2, 2626.4, 0.9551, 7.7545], [80, 0.0474, 335.1, 2642.9, 1.0756, 7.6105],
  [90, 0.0702, 377, 2659.6, 1.1925, 7.4781], [100, 0.1014, 419.2, 2675.5, 1.3071, 7.3538], [110, 0.1434, 461.4, 2691.1, 1.4184, 7.2379],
  [120, 0.1987, 503.8, 2706.2, 1.5275, 7.1294], [130, 0.2703, 546.5, 2720.4, 1.6348, 7.027], [140, 0.3615, 589.1, 2733.4, 1.7389, 6.929],
  [150, 0.4762, 632.2, 2745.9, 1.8417, 6.8367], [160, 0.6182, 675.7, 2757.4, 1.943, 6.7488], [170, 0.7922, 719.3, 2767.9, 2.0418, 6.6648],
  [180, 1.0028, 763.5, 2777.1, 2.1401, 6.5837], [190, 1.2552, 807.6, 2785.3, 2.2357, 6.5058], [200, 1.5549, 852.3, 2792.3, 2.3304, 6.4307],
  [210, 1.9077, 897.8, 2797.4, 2.4248, 6.3565], [220, 2.3196, 943.9, 2801.1, 2.5182, 6.2843], [230, 2.7971, 990.4, 2803, 2.6105, 6.213],
  [240, 3.347, 1037.7, 2803, 2.7022, 6.1424], [250, 3.9762, 1085.9, 2800.9, 2.7937, 6.072], [260, 4.6923, 1134.9, 2796.2, 2.8847, 6.0009],
];
export function geoSat(T) {
  const i = Math.max(0, Math.min(GEO_SAT.length - 2, Math.floor((T - 30) / 10))), a = GEO_SAT[i], b = GEO_SAT[i + 1], f = (T - a[0]) / 10;
  const m = (k) => a[k] + (b[k] - a[k]) * f;
  return { T, P: a[1] * Math.pow(b[1] / a[1], f), hf: m(2), hg: m(3), sf: m(4), sg: m(5) };
}

// 地点の地熱流体：m ＝ 蒸気と熱水の量 t/h、h ＝ 1 kg のエネルギー kJ/kg、Tc ＝ 復水器 ℃、mode・T ＝ 史実の方式と気水分離器の温度、
// unit ＝ 生産井 1 本あたりの出力 kW、kwText ＝ 史実の出力。m・h・T・Tc は JST LCS「地熱発電（Vol.1）」（2015-03）の表 2
// est：流体の資料がないので、史実の出力に合うように決めた（ゲームの値）
export const GEO_SITES = {
  matsukawa: { m: 191, h: 2745.9, Tc: 48, mode: 'dry', T: 150, unit: 2100, kwText: '2.35 万 kW', est: true },
  kakkonda: { m: 2619, h: 1245, Tc: 48.8, mode: 'single', T: 149, unit: 3300, kwText: '5 万 kW ＋ 3 万 kW' },
  hatchobaru: { m: 3175, h: 1100, Tc: 45, mode: 'double', T: 160, unit: 6100, kwText: '5.5 万 kW × 2', est: true },
  onikobe: { m: 727, h: 1020, Tc: 40.5, mode: 'single', T: 149, unit: 1700, kwText: '1.5 万 kW' },
  mori: { m: 1585, h: 1050, Tc: 45, mode: 'double', T: 160, unit: 5000, kwText: '5 万 kW', est: true },
  uenotai: { m: 305, h: 2346, Tc: 48.8, mode: 'single', T: 167, unit: 2400, kwText: '2.88 万 kW' },
  sumikawa: { m: 1170, h: 1416, Tc: 43.5, mode: 'single', T: 158, unit: 5600, kwText: '5 万 kW' },
  yanaizu: { m: 533, h: 2614, Tc: 48.1, mode: 'single', T: 167, unit: 3250, kwText: '6.5 万 kW' },
  yamagawa: { m: 678, h: 1424, Tc: 49.4, mode: 'single', T: 187, unit: 4300, kwText: '3 万 kW' },
  ogiri: { m: 1105, h: 1100, Tc: 45.3, mode: 'single', T: 137, unit: 2500, kwText: '3 万 kW' },
  takigami: { m: 1323, h: 958, Tc: 45, mode: 'single', T: 129, unit: 4600, kwText: '2.75 万 kW' },
};
export const GEO_MODES = {
  dry: { name: 'ドライスチーム', short: '蒸気だけ' },
  single: { name: 'シングルフラッシュ', short: 'シングル' },
  double: { name: 'ダブルフラッシュ', short: 'ダブル', tech: 'dflash' },
};
export const GEO_TEMPS = [120, 130, 140, 150, 160, 170, 180, 190];
export const GEO_ETA = 0.85; // 乾いた蒸気のタービンの内部効率。湿ると下がる（バウマンの法則：平均の乾き度を掛ける）
export const GEO_GEN = 0.98; // 発電機
export const GEO_RES_T = 240; // 地下の熱水の温度（流体の h がこれより低い地点は、h に合う温度）
export const GEO_WELL_K = 0.6; // 建設費のうち井戸と蒸気の配管（JST LCS の内訳から。葛根田で約 0.67・山川で約 0.6）
export const GEO_DF_K = 1.13; // ダブルフラッシュの設備は約 1.13 倍（同じ資料）
export const GEO_DECAY = 0.04; // 井戸の蒸気は 1 年に約 4% 減る（地点の蒸気を全部使うとき）
export const GEO_SCALE_K = 0.0006; // 戻す熱水が、シリカの析出する温度より 1 ℃ 低いごとに、1 年の減りが 0.06% 増える（ゲームの値）
export const GEO_FLOOR = 0.3;

export const isGeo = (p) => p?.type === 'geo';
export const geoSite = (id) => GEO_SITES[String(id).replace(/-geo$/, '')] || GEO_SITES.onikobe; // 地点の id は「matsukawa-geo」の形
// 方式と温度を、その地点で使える形にそろえる（渡されなければ史実の方式と、いちばん近い温度）
export function geoSpec(site, gm = null, gT = null) {
  const s = geoSite(site);
  if (s.mode === 'dry') return { gm: 'dry', gT: s.T };
  const T = GEO_TEMPS.includes(Number(gT)) ? Number(gT) : GEO_TEMPS.reduce((a, b) => (Math.abs(b - s.T) < Math.abs(a - s.T) ? b : a));
  return { gm: gm === 'double' ? 'double' : 'single', gT: T };
}

// 湿り蒸気の膨張：h1・s1・x1（乾き度）から復水器 T2 まで。η ＝ 0.85 ×（入口と出口の乾き度の平均）
function expand(h1, s1, x1, T2) {
  const c = geoSat(T2), r = c.hg - c.hf, x2s = (s1 - c.sf) / (c.sg - c.sf), A = (GEO_ETA * (h1 - (c.hf + x2s * r))) / 2;
  const h2 = (h1 - A * (x1 - c.hf / r)) / (1 + A / r), x2 = (h2 - c.hf) / r;
  return { h2, x2, s2: c.sf + x2 * (c.sg - c.sf), w: h1 - h2 };
}
// ダブルフラッシュの 2 段目：分離器と復水器の温度のまん中（大気圧より下げると空気が入るので 105 ℃ まで）
export const geoT2 = (T1, Tc) => Math.max(105, (T1 + Tc) / 2);
// 坑口の圧力が高いほど、井戸から出る量は減る（貯留層の圧力の 2 乗 − 坑口の圧力の 2 乗に比例）。史実の温度のとき 1
export const geoResT = (s) => {
  const q = geoSat(GEO_RES_T);
  if (s.h >= q.hf) return GEO_RES_T;
  const i = GEO_SAT.findIndex((r) => r[2] >= s.h), a = GEO_SAT[i - 1], b = GEO_SAT[i];
  return a[0] + (10 * (s.h - a[2])) / (b[2] - a[2]);
};
export function geoFlowK(s, T) {
  const P = geoSat(geoResT(s)).P, f = (t) => 1 - (geoSat(t).P / P) ** 2;
  return f(T) / f(s.T);
}
// 地点の流体を全部使ったときの蒸気・エネルギー・出力（発電端 kW）
export function geoFlow(site, gm = null, gT = null) {
  const s = geoSite(site), d = geoSpec(site, gm, gT);
  return flowOf(s, d.gm, d.gT);
}
const flowMemo = new Map();
function flowOf(s, gm, T1) {
  const key = `${s.m}|${s.h}|${gm}|${T1}`;
  let r = flowMemo.get(key);
  if (r) return r;
  const m = s.m * geoFlowK(s, T1), q = geoSat(T1), x = Math.min(1, (s.h - q.hf) / (q.hg - q.hf)), st = m * x;
  const e1 = expand(q.hg, q.sg, 1, s.Tc);
  r = { m, h: s.h, x, T1, Tc: s.Tc, P1: q.P, steam: st, water: m - st, w: e1.w, xo: e1.x2, kw: (st / 3.6) * e1.w * GEO_GEN, back: T1 };
  if (gm === 'double') {
    const T2 = geoT2(T1, s.Tc), b = geoSat(T2), y = (q.hf - b.hf) / (b.hg - b.hf), m2 = (m - st) * y, a = expand(q.hg, q.sg, 1, T2);
    const h = (st * a.h2 + m2 * b.hg) / (st + m2), xm = (h - b.hf) / (b.hg - b.hf), e2 = expand(h, b.sf + xm * (b.sg - b.sf), xm, s.Tc);
    Object.assign(r, { T2, P2: b.P, steam2: m2, y, xa: a.x2, xm, water: m - st - m2, xo: e2.x2, kw: ((st * a.w + (st + m2) * e2.w) / 3.6) * GEO_GEN, back: T2 });
    r.w = (r.kw * 3.6) / (st + m2) / GEO_GEN;
  }
  // 熱効率：流体の持つ熱（15 ℃ の水を 0 とする）のうち電気になる割合
  r.eta = r.kw / ((m / 3.6) * (s.h - 63));
  Object.assign(r, gm === 'dry' ? { silica: 0, scaleT: 0, over: 0 } : geoSilica(s, r.back));
  flowMemo.set(key, r);
  return r;
}
// シリカ：地下で石英が溶けた量（Fournier 1977）が、蒸気が抜けて濃くなる。アモルファスシリカの溶ける量（Fournier・Rowe 1977）を超える温度まで冷やすと、配管や還元井に付く
export function geoSilica(s, back) {
  const TR = geoResT(s), c0 = Math.pow(10, 5.19 - 1309 / (TR + 273.15)), a = geoSat(TR), b = geoSat(back);
  const silica = c0 / (1 - Math.max(0, (a.hf - b.hf) / (b.hg - b.hf))), scaleT = 731 / (4.52 - Math.log10(silica)) - 273.15;
  return { silica, scaleT, over: Math.max(0, scaleT - back) };
}
// 史実の設計を 1 としたとき、同じ出力に要る井戸の割合
export const geoWellRatio = (site, gm, gT) => {
  const s = geoSite(site), d = geoSpec(site, gm, gT), a = flowOf(s, s.mode, s.T), b = flowOf(s, d.gm, d.gT);
  return a.kw / b.kw;
};
export const geoCostK = (site, gm, gT) => (1 - GEO_WELL_K) * (geoSpec(site, gm, gT).gm === 'double' ? GEO_DF_K : 1) + GEO_WELL_K * geoWellRatio(site, gm, gT);
// 地点の流体のうち、発電所 p が使う割合。合計が 1 を超えては建てられない
export const geoUse = (p) => p.kw / geoFlow(p.site, p.gm, p.gT).kw;
export const geoUsed = (plants, site) => plants.reduce((a, p) => a + (isGeo(p) && p.site === site ? geoUse(p) : 0), 0);
export const geoWells = (p) => Math.max(2, Math.round((p.kw / geoSite(p.site).unit) * geoWellRatio(p.site, p.gm, p.gT))); // 生産井の数
export const geoSteam = (p) => Math.min(1, Math.max(GEO_FLOOR, p?.stm ?? 1)); // 蒸気の残り
// 1 年に減る割合：井戸の減り（地点を使っている割合に比例。下限は 2 割）と、スケールの分
export function geoDecay(p, used = geoUse(p)) {
  const well = GEO_DECAY * Math.min(1, Math.max(0.2, used)), scale = GEO_SCALE_K * geoFlow(p.site, p.gm, p.gT).over;
  return { well, scale, all: well + scale };
}
