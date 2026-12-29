// 動く系統の計算（1.69.0）：コンバインドサイクル発電（ガスタービンの級・軸の組み方・台数の切り替え・気温で変わる出力）
// 画面や保存に依存しない。ほかのファイルを読まない（griddata.js がここを読む）。値の出典と検算は 試作/コンバインドサイクル_内容決め.md
// 発電所 p は type 'ccFire'、p.gt（級）、p.ax（'single' 一軸型・'multi' 多軸型）、p.axDown（止まっている軸 [{ at, until }]）を持つ

// ガスタービンの級：unit ＝ 1 軸の出力 kW、gt ＝ ガスタービンの熱効率、all ＝ 組み合わせた熱効率（どちらも低位発熱量・発電端）、T3・T4 ＝ ガスタービンの入口・排ガスの温度 ℃、cost ＝ 建設費の倍率（ゲームの値）
export const CC_CLASSES = {
  t11: { name: '1100 ℃級', T3: 1100, T4: 540, unit: 125000, gt: 0.319, all: 0.48, cost: 1.0, tech: 'ccgt' },
  t13: { name: '1300 ℃級', T3: 1300, T4: 590, unit: 250000, gt: 0.357, all: 0.551, cost: 1.05, tech: 'cc13' },
  t15: { name: '1500 ℃級', T3: 1500, T4: 610, unit: 500000, gt: 0.39, all: 0.59, cost: 1.1, tech: 'cc15' },
  t16: { name: '1600 ℃級', T3: 1600, T4: 630, unit: 500000, gt: 0.41, all: 0.61, cost: 1.15, tech: 'cc16' },
};
export const CC_AXES = { single: { name: '一軸型', short: '一軸' }, multi: { name: '多軸型', short: '多軸' } };
export const CC_LHV = 0.9; // 低位発熱量 ÷ 高位発熱量（LNG）。ほかの火力と同じ高位発熱量の効率に直す
export const CC_AUX = 0.02; // 所内率（ゲームの値。ボイラの通風機や大きな給水ポンプがないので、汽力より小さい）
export const CC_LO_K = 0.87; // 定着していないときの効率 ＝ 上限 × 0.87（LNG 火力の 33／38% と同じ割合）
export const CC_MULTI_K = 1.015; // 多軸型は、定格の効率が一軸型より約 1.5%（相対値）高い
export const CC_UNIT_MIN = 0.6; // 1 軸（ガスタービン 1 台）で絞れるのは 60% まで
export const CC_AXIS_A = 0.19; // 1 軸の部分負荷：燃料 ＝ 0.19 ＋ 0.81x（60% 出力で効率が定格の 0.888 倍。川越火力 3 号系列の図から）
export const CC_MULTI_A = 0.03; // 多軸型：蒸気タービンが 1 台なので、台数を減らすと蒸気側の効率が下がる
export const CC_C = 0.03;
export const CC_TEMP_K = 0.0045; // 気温が 1 ℃ 上がるごとに、出せる上限が 0.45% 下がる（0〜30 ℃ で約 13%）
export const CC_T0 = 15;

export const isCc = (p) => p?.type === 'ccFire';
export const ccClass = (p) => CC_CLASSES[p?.gt] || CC_CLASSES.t11;
export const ccUnits = (p) => Math.max(1, Math.round((p?.kw || 0) / ccClass(p).unit)); // 軸（ガスタービン）の数
export const ccMulti = (p) => p?.ax === 'multi' && ccUnits(p) >= 2; // 多軸型は 2 台以上のガスタービンが要る
// 組み合わせた熱効率：η ＝ η_GT ＋（1 − η_GT）× η_ST。返す top は送電端・高位発熱量（ほかの火力の eff と同じ基準）
export function ccChain(p) {
  const C = ccClass(p);
  const all = C.all * (ccMulti(p) ? CC_MULTI_K : 1);
  return { gt: C.gt, st: (all - C.gt) / (1 - C.gt), all, lhv: CC_LHV, aux: CC_AUX, top: all * CC_LHV * (1 - CC_AUX) };
}
export const ccTop = (p) => ccChain(p).top;
export const ccLo = (p) => ccTop(p) * CC_LO_K;
export const ccMin = (p) => CC_UNIT_MIN / ccUnits(p); // 1 軸だけ残して 60% まで絞った出力
// 部分負荷の燃料（定格 1 に対する量）：a ＋ bx ＋ cx²。台数を切り替える階段（ccStepFuel）をならした形
const partMemo = new Map();
export function ccPart(p) {
  const n = ccUnits(p), m = ccMulti(p), k = m ? -n : n;
  let v = partMemo.get(k);
  if (!v) {
    const a = CC_AXIS_A / n + (m ? CC_MULTI_A : 0);
    partMemo.set(k, (v = { a, b: 1 - a - CC_C, c: CC_C }));
  }
  return v;
}
// 出力 x（0〜1）のときに動かす軸の数（いちばん少ない台数）
export const ccRunUnits = (p, x) => (x > 1e-9 ? Math.min(ccUnits(p), Math.max(1, Math.ceil(ccUnits(p) * x - 1e-6))) : 0);
// n 台で x を出すときの燃料（切り替えの階段そのもの。図に使う）
export function ccStepFuel(p, x, n = ccRunUnits(p, x)) {
  if (!(x > 1e-9)) return 0;
  const N = ccUnits(p);
  return (n * CC_AXIS_A) / N + (1 - CC_AXIS_A) * x + (ccMulti(p) ? CC_MULTI_A * (1 - n / N) : 0);
}

// ---- 気温（ゲームの値）：季節の平均 ＋ 1 日の山（14 時に +4 ℃・2 時に −4 ℃）＋ 猛暑・厳冬 ----
export const AIR_T = [15, 27, 17, 6];
export function airTemp(season, hour, { heat = false, cold = false } = {}) {
  return AIR_T[season] + 4 * Math.cos(((hour - 14) / 12) * Math.PI) + (heat ? 4 : 0) - (cold ? 4 : 0);
}
export const ccTempK = (T) => Math.min(1, 1 - CC_TEMP_K * (T - CC_T0));

// ---- 軸の故障：止まった軸。at は故障した時刻（その 1 時間は、見込みに入っていなかった分として周波数に出る） ----
export const ccDown = (p, t) => (p?.axDown ? p.axDown.filter((x) => x.until > t).length : 0);
export const ccDownK = (p, t) => (p?.axDown ? Math.max(0, 1 - p.axDown.filter((x) => x.at < t && x.until > t).length / ccUnits(p)) : 1); // 上限に残る割合
export const ccTripN = (p, t) => (p?.axDown ? p.axDown.filter((x) => x.at === t).length : 0);
// いちばん大きい 1 台（N−1）：軸ごとに切り離せるので、1 軸分
export const unitKwOf = (p, cap = p.kw) => (isCc(p) ? cap / ccUnits(p) : cap);
