// 動く系統の計算（1.14.5 で grid.js から分けた）：時間・時代・燃料・電源・送電・需要・学習との結びつき・乱数・島の地形・最初の状態・史実モードと自由モード
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う

import * as L from './logic.js';
import { JAPAN_NODES } from './japan.js';
import * as J from './gridjapan.js';
import { ccLo, ccMin, ccTop, isCc } from './gridcc.js';
import { bioLo, bioTop, isBio } from './gridbio.js';
import { addReport, migrateApps121 } from './gridevents.js';
import { CABLE_K, perfNow } from './gridbuild.js';
import { ctrlMaintBase } from './gridctrl.js';
import { migrateTech125 } from './gridtech.js';

// ---- 時間 ----
export const HOUR_MS = 150000; // ゲームの1時間＝現実の2.5分（1日＝1時間）
export const SEASON_DAYS = 168; // 季節＝現実の1週間
export const YEAR_DAYS = 672; // 1年＝現実の4週間
export const MONTH_DAYS = 30; // 「1か月」「30日」の効果の長さ
export const MAX_CATCHUP = 14 * 24 * 24; // 閉じていた分は現実の14日（8,064 刻み）まで
export const SEASONS = ['春', '夏', '秋', '冬'];
export const seasonOf = (t) => Math.floor(t / (24 * SEASON_DAYS)) % 4;
export const yearOf = (t) => Math.floor(t / (24 * YEAR_DAYS));

// ---- 時代（学習のレベルで進む）。1.10.0 は E4b（戦後復興）まで。E5・E6 は表だけ ----
// 1.10.0：昭和前期（E4）と高度成長の間に戦後復興（E4b）を入れ、番号を付け直した（高度成長 5 → 6、現代 6 → 7）。
// 1.9.x までは E4（4）までしか開いていなかったので、保存データの時代は 1〜4 だけ（付け直しの影響はない）
export const ERAS = [
  { n: 1, id: 'E1', name: '明治前期', year: '1887〜', level: 1 },
  { n: 2, id: 'E2', name: '明治後期', year: '1891〜', level: 3 },
  { n: 3, id: 'E3', name: '大正', year: '1912〜', level: 7 },
  { n: 4, id: 'E4', name: '昭和前期', year: '1926〜', level: 12 },
  { n: 5, id: 'E4b', name: '戦後復興', year: '1941〜', level: 16 },
  { n: 6, id: 'E5', name: '高度成長', year: '1955〜', level: 20 },
  { n: 7, id: 'E6', name: '現代', year: '1991〜', level: 30 },
];
export const MAX_ERA = 7; // 1.54.0 現代を開いた
export const PIC_ERA_MAX = 6; // 時代の絵があるところまで（現代は高度成長の絵を使う）
export function eraOf(level) {
  let n = 1;
  for (const e of ERAS) if (level >= e.level && e.n <= MAX_ERA) n = e.n;
  return n;
}

// ---- 燃料（1.11.0 種類ごとに値段を分ける。1.12.0 で lng・nuclear を追加） ----
export const FUELS = {
  coal: { name: '石炭', base: 1, haul: true },
  oil: { name: '重油', base: 0.85, haul: false },
  lng: { name: 'LNG', base: 1.2, haul: false },
  nuclear: { name: '核燃料', base: 0.1, haul: false },
};
// 1.85.0 木：値段は発電所ごと（gridbio.js の bioPrice）で、石炭・石油の値動きにつられない。毎日の値動き・スポットの記録に入れないように、数え上げには出さない
Object.defineProperty(FUELS, 'wood', { value: { name: '木', base: 2, haul: false }, enumerable: false });
export function initFuel() {
  const f = {};
  for (const [k, F] of Object.entries(FUELS)) {
    const sp = Math.round(F.base * 0.85 * 1000) / 1000;
    f[k] = { base: F.base, contract: F.base, spot: F.base * 0.85, hist: [sp] };
  }
  return f;
}

// ---- 電源（設計 3章）。sizes：[出力 kW, 建設費（学習通貨）, 追加の条件] ----
export const PLANTS = {
  dcCoal: { name: '直流の石炭火力', short: '直流火力', era: 1, ac: false, coal: true, fuel: 'coal', eff: [0.05, 0.1], start: 4, min: 0.3, bs: true, build: 24, gates: ['dc'], perf: 'dc', at: 'town', sizes: [[25, 3000], [50, 4000], [100, 5500], [200, 8000]] },
  acCoal: { name: '石炭火力（汽力・交流）', short: '石炭火力', era: 2, ac: true, coal: true, fuel: 'coal', eff: [0.08, 0.18], start: 6, min: 0.3, bs: true, build: 72, gates: ['gen', 'coal'], perf: 'coal', at: 'coal', sizes: [[500, 15000], [1000, 18000], [2000, 24000], [5000, 40000]] },
  bigCoal: { name: '大型の石炭火力', short: '大型火力', era: 4, ac: true, coal: true, fuel: 'coal', eff: [0.15, 0.28], start: 12, min: 0.4, bs: false, build: 240, gates: ['gen', 'coal'], masteredGate: true, perf: 'coal', at: 'bigcoal', blueprint: 'bigCoal', sizes: [[20000, 80000], [40000, 125000], [75000, 200000], [125000, 300000, { era: 6 }]] },
  oilFire: { name: '重油専焼の火力', short: '重油火力', era: 6, ac: true, coal: true, fuel: 'oil', eff: [0.28, 0.36], start: 8, min: 0.3, bs: false, build: 360, gates: ['gen', 'coal'], masteredGate: true, perf: 'coal', at: 'coast', sizes: [[125000, 250000], [325000, 520000, { blueprint: 'bigOil' }], [600000, 840000, { blueprint: 'bigOil' }]] },
  lngFire: { name: 'LNG 火力', short: 'LNG 火力', era: 6, ac: true, coal: true, fuel: 'lng', eff: [0.33, 0.38], start: 6, min: 0.3, bs: false, build: 420, gates: ['gen', 'coal'], masteredGate: true, perf: 'coal', at: 'coast', sizes: [[350000, 650000], [600000, 1000000], [1000000, 1500000, { blueprint: 'bigLng' }]] },
  // 1.69.0 コンバインドサイクル：効率・最低出力・部分負荷は級と軸の組み方で変わる（gridcc.js）。eff・min は 1100 ℃級・4 軸の値
  ccFire: { name: 'コンバインドサイクル火力', short: 'コンバインド', era: 6, ac: true, coal: true, fuel: 'lng', eff: [0.368, 0.423], start: 2, min: 0.15, bs: false, build: 336, gates: ['gen', 'coal', 'cc'], masteredGate: true, perf: 'coal', at: 'coast', sizes: [[500000, 900000], [1000000, 1650000], [1500000, 2300000, { blueprint: 'bigLng' }]] },
  nuclear: { name: '原子力発電所', short: '原子力', era: 6, ac: true, coal: true, fuel: 'nuclear', eff: [0.31, 0.34], start: 72, min: 0.95, bs: false, build: 1440, gates: ['gen', 'nuclear'], masteredGate: true, perf: 'nuclear', at: 'nuclear', sizes: [[166000, 600000], [340000, 1100000], [460000, 1400000], [560000, 1650000, { blueprint: 'bigNuc' }]] },
  ror: { name: '流れ込み式の水力', short: '水力（流れ込み）', era: 2, ac: true, coal: false, start: 0, min: 0, bs: true, build: 120, gates: ['gen', 'hydro'], perf: 'hydro', at: 'hydro', sizes: [[200, 20000], [500, 27000], [1000, 38000], [2000, 60000], [5000, 80000, { era: 3 }], [10000, 105000, { era: 3 }], [20000, 150000, { era: 3 }]] },
  pond: { name: '調整池式の水力', short: '水力（調整池）', era: 3, ac: true, coal: false, start: 0, min: 0, bs: true, build: 240, gates: ['gen', 'hydro'], masteredGate: true, perf: 'hydro', at: 'pond', sizes: [[5000, 60000], [10000, 76000], [20000, 107000], [50000, 200000, { blueprint: 'pond50' }]] },
  dam: { name: '貯水池式の水力（ダム）', short: '水力（ダム）', era: 6, ac: true, coal: false, start: 0, min: 0, bs: true, build: 720, gates: ['gen', 'hydro'], masteredGate: true, perf: 'hydro', at: 'dam', sizes: [[100000, 400000], [200000, 700000], [350000, 1050000, { blueprint: 'dam350' }]] },
  pumped: { name: '揚水発電所', short: '揚水', era: 6, ac: true, coal: false, start: 0, min: 0, bs: true, build: 900, gates: ['gen', 'hydro', 'pumped'], masteredGate: true, perf: 'pumped', at: 'pumped', sizes: [[100000, 300000], [250000, 650000], [500000, 1150000], [1200000, 2400000, { blueprint: 'bigPump' }]] },
  // 1.72.0 地熱：燃料なし・天気に左右されない。出せる上限は地点の蒸気で決まり、少しずつ減る（gridgeo.js）
  geo: { name: '地熱発電所', short: '地熱', era: 6, ac: true, coal: false, start: 0, min: 0, bs: false, build: 1200, gates: ['gen', 'geo'], perf: 'geo', at: 'geo', sizes: [[10000, 90000], [20000, 165000], [30000, 235000], [50000, 370000]] },
  // 1.85.0 木質バイオマス：効率・出せる上限は大きさと木の水分、燃料の値段は集める範囲で変わる（gridbio.js）。eff は 5,000 kW・6 か月乾かした木の値
  bio: { name: 'バイオマス火力', short: 'バイオマス', era: 7, ac: true, coal: true, fuel: 'wood', eff: [0.156, 0.179], start: 8, min: 0.5, bs: false, build: 336, gates: ['gen', 'coal', 'bio'], perf: 'coal', at: 'town', sizes: [[5000, 25000], [10000, 45000], [20000, 82000], [50000, 190000], [75000, 280000], [112000, 405000]] },
  // 1.54.0 太陽光・風力（燃料も起動もいらない。出力は日射と風で決まる。計算は gridvre.js）
  pv: { name: '太陽光発電所', short: '太陽光', era: 7, ac: true, coal: false, start: 0, min: 0, bs: false, build: 168, gates: ['pv'], perf: 'pv', at: 'town', sizes: [[10000, 25000], [30000, 75000], [100000, 250000], [300000, 750000], [1000000, 2500000]] },
  // 1.56.0 蓄電池（出力の 4 時間分・往復 85%。計算は gridbess.js）
  bess: { name: '蓄電池', short: '蓄電池', era: 7, ac: true, coal: false, start: 0, min: 0, bs: false, build: 168, gates: ['bess'], perf: 'bess', at: 'town', sizes: [[10000, 25000], [30000, 75000], [100000, 250000], [300000, 750000]] },
  // 1.82.0 洋上風力：洋上風力の地点だけ。費用は地点の水深・離岸の距離と、風車の大きさ・間隔で変わる（gridow.js の owCostK を掛ける）
  owind: { name: '洋上風力発電所', short: '洋上風力', era: 7, ac: true, coal: false, start: 0, min: 0, bs: false, build: 900, gates: ['wind'], perf: 'wind', at: 'owind', sizes: [[50000, 380000], [100000, 760000], [200000, 1520000], [400000, 3040000]] },
  wind: { name: '風力発電所', short: '風力', era: 7, ac: true, coal: false, start: 0, min: 0, bs: false, build: 336, gates: ['wind'], perf: 'wind', at: 'coast', sizes: [[10000, 40000], [30000, 120000], [100000, 400000], [300000, 1200000]] },
};
// ---- 1.35.0 発電所を見る：火力の方式と効率の鎖（送電端の上限 ＝ ボイラ × 熱サイクル × 発電機 ×（1 − 所内率））----
// 熱サイクル効率は ツール/発電所/make_plant_ts.py の結果（蒸気表 IAPWS-IF97・復水器 5 kPa・タービンの内部効率 85%）。gridplantts.js の eta と同じ値（テストで確かめる）
export const CYCLE_ETA = { small: 0.271748, small_regen: 0.29033, regen: 0.35442, reheat: 0.415263, sc: 0.443631 };
// cyc：建てたときの方式（gridplantts.js のキー）・gen：発電機の効率・aux：所内率・H：燃料の発熱量 kJ/kg（ゲームの値）・W：景色の幅
// ボイラ効率は上限 eff[1] から逆算する（今の発電所の効率は変えない）。直流の石炭火力は方式を持たない（T-s 線図なし）
export const PLANT_VIEW = {
  dcCoal: { cyc: null, gen: null, aux: null, H: 25000, W: 600 },
  acCoal: { cyc: 'small', gen: 0.975, aux: 0.07, H: 25000, W: 960 },
  bigCoal: { cyc: 'regen', gen: 0.975, aux: 0.06, H: 25000, W: 960 },
  oilFire: { cyc: 'reheat', gen: 0.975, aux: 0.035, H: 41000, W: 960 },
  lngFire: { cyc: 'sc', gen: 0.975, aux: 0.035, H: 54000, W: 960 },
};
// 燃料を運ぶ船（1 隻の量 t。ゲームの値）
export const FUEL_SHIP = { coal: { name: '石炭船', t: 3000 }, oil: { name: 'タンカー', t: 20000 }, lng: { name: 'LNG 船', t: 60000 } };
// ---- 1.47.0 水力の発電所を見る：種類ごとの代表落差・水車・比速度・回転数 ----
export const HYDRO_VIEW = {
  ror: { H: 100, hLabel: '有効落差', W: 1100 },
  pond: { H: 40, hLabel: '有効落差', W: 1100 },
  dam: { H: 150, hLabel: '最大有効落差（貯水池の水位で変わる）', W: 1100 },
  pumped: { H: 300, hLabel: '落差', W: 1100 },
};
export const HYDRO_LOSS_RATE = 0.05; // 損失落差＝有効落差の 5%（総落差＝有効落差 ÷ 0.95。ゲームの値）
export const HYDRO_GEN_EFF = 0.97; // 発電機・電動機の効率（ゲームの値・見せるだけ）
export const TURBINES = {
  pelton: { name: 'ペルトン水車', short: 'ペルトン', types: ['ror', 'pond', 'dam'], eff: 0.88, lo: 200, hi: 1800, nsMax: (H) => 4300 / (H + 200) + 14, nsMin: 12, impulse: true, reaction: false },
  francis: { name: 'フランシス水車', short: 'フランシス', types: ['ror', 'pond', 'dam'], eff: 0.91, lo: 50, hi: 500, nsMax: (H) => 23000 / (H + 30) + 40, reaction: true },
  diag: { name: '斜流水車', short: '斜流', types: ['ror', 'pond', 'dam'], eff: 0.90, lo: 40, hi: 180, gameRange: true, nsMax: (H) => 16000 / (H + 20) + 50, reaction: true },
  prop: { name: 'プロペラ水車（カプラン）', short: 'プロペラ', types: ['ror', 'pond', 'dam'], eff: 0.89, lo: 3, hi: 90, nsMax: (H) => 21000 / (H + 60) + 50, reaction: true },
  pumpt: { name: 'ポンプ水車（フランシス形）', short: 'ポンプ水車', types: ['pumped'], eff: 0.90, lo: null, hi: null, nsMax: (H) => 23000 / (H + 30) + 40, reaction: false },
};
// ---- 1.48.0 水車の効き目（合う落差の範囲・効率・出力の係数・キャビテーション） ----
export function hydroHeadOf(G, p) {
  if (!p) return 0;
  if (p.H > 0) return p.H;
  const node = G && p.site ? nodeOf(G, p.site) : null;
  return node?.hH > 0 ? node.hH : HYDRO_VIEW[p.type]?.H || 0;
}
export function turbOff(turbKey, H) {
  const T = TURBINES[turbKey];
  if (!T || !(T.lo > 0) || !(T.hi > 0) || !(H > 0)) return 0;
  if (H < T.lo) return -Math.log2(T.lo / H);
  if (H > T.hi) return Math.log2(H / T.hi);
  return 0;
}
export function hydroTurbEtaOf(turbKey, H) {
  const T = TURBINES[turbKey];
  if (!T) return 0;
  return Math.max(0.5, T.eff - 0.1 * Math.abs(turbOff(turbKey, H)));
}
export function hydroTurbEta(G, p) {
  if (p === undefined && G?.type) (p = G), (G = null);
  if (!p || !HYDRO_VIEW[p.type] || p.type === 'pumped') return TURBINES[p?.turb]?.eff ?? 0;
  const node = G && p.site ? nodeOf(G, p.site) : null;
  const H = hydroHeadOf(G, p);
  const turb = p.turb && turbineAllowed(p.type, p.turb) ? p.turb : defaultTurbine(p.type, node, H);
  return hydroTurbEtaOf(turb, H);
}
export function hydroTurbK(G, p) {
  if (p === undefined && G?.type) (p = G), (G = null);
  if (!p || !HYDRO_VIEW[p.type] || p.type === 'pumped') return 1;
  const node = G && p.site ? nodeOf(G, p.site) : null;
  const H = hydroHeadOf(G, p);
  const turb = p.turb && turbineAllowed(p.type, p.turb) ? p.turb : defaultTurbine(p.type, node, H);
  const T = TURBINES[turb];
  if (!T || !(T.eff > 0)) return 1;
  return hydroTurbEtaOf(turb, H) / T.eff;
}
export function hydroCavK(G, p) {
  if (p === undefined && G?.type) (p = G), (G = null);
  if (!p || !HYDRO_VIEW[p.type] || p.type === 'pumped') return 1;
  const node = G && p.site ? nodeOf(G, p.site) : null;
  const H = hydroHeadOf(G, p);
  const turb = p.turb && turbineAllowed(p.type, p.turb) ? p.turb : defaultTurbine(p.type, node, H);
  const T = TURBINES[turb];
  if (!T?.reaction || !(T.hi > 0) || !(H > 0)) return 1;
  if (H > 2 * T.hi) return 6;
  if (H > 1.5 * T.hi) return 3;
  return 1;
}
export const turbineChoices = (type) => Object.keys(TURBINES).filter((k) => TURBINES[k].types.includes(type));
export const turbineAllowed = (type, turb) => !!TURBINES[turb]?.types?.includes(type);
export function hydroRecTurbine(type, H) {
  if (type === 'pumped') return 'pumpt';
  const h = H ?? HYDRO_VIEW[type]?.H ?? 100;
  return h >= 250 ? 'pelton' : h >= 20 ? 'francis' : 'prop';
}
export function defaultTurbine(type, node = null, H = null) {
  if (type === 'pumped') return 'pumpt';
  if (node?.hTurb && turbineAllowed(type, node.hTurb)) return node.hTurb;
  return hydroRecTurbine(type, H ?? node?.hH ?? HYDRO_VIEW[type]?.H ?? 100);
}
export const peltonNozzles = (pUnitKw) => (pUnitKw <= 5000 ? 1 : pUnitKw <= 30000 ? 2 : pUnitKw <= 100000 ? 4 : 6);
export function hydroUnits(kw, node = null) {
  if (node?.hUnits > 0) {
    const lim = node.pumped ? node.maxKw : node.hydro;
    if (lim && Math.abs(kw - lim) < 1e-6) return node.hUnits;
  }
  return kw <= 2000 ? 1 : kw >= 300000 ? 4 : 2;
}
export const specificSpeed = (rpm, pKw, H) => (H > 0 && pKw > 0 ? (rpm * Math.sqrt(pKw)) / Math.pow(H, 1.25) : 0);
export const HYDRO_MIN_POLES = 4; // 1.65.2：水車発電機の標準回転速度の表（JEC-4001）は 4 極（50 Hz 1,500・60 Hz 1,800 rpm）から
export function turbineRpm(turbKey, H, pUnitKw, hz = 50) {
  const T = TURBINES[turbKey] || TURBINES.francis;
  const nozzles = turbKey === 'pelton' ? peltonNozzles(pUnitKw) : 1;
  const pCalc = pUnitKw / nozzles;
  const nsLim = T.nsMax(H);
  let poles = 120, rpm = (120 * hz) / 120, ns = specificSpeed(rpm, pCalc, H), overPoles = true;
  for (let p = HYDRO_MIN_POLES; p <= 120; p += 2) {
    const n = (120 * hz) / p;
    const s = specificSpeed(n, pCalc, H);
    if (s <= nsLim + 1e-9) {
      poles = p;
      rpm = n;
      ns = s;
      overPoles = false;
      break;
    }
  }
  const underNs = turbKey === 'pelton' && T.nsMin != null && ns < T.nsMin;
  const warns = [];
  if (overPoles) warns.push('回転が遅すぎて、発電機の極がとても多くなる');
  if (underNs) warns.push('落差に対して水が少なすぎる');
  return { rpm, poles, ns, nsLim, nozzles, pCalc, overPoles, underNs, warn: warns.join('。') };
}
export function hydroSpec(G, p, opts = {}) {
  const type = p?.type;
  const V = HYDRO_VIEW[type];
  if (!V) return null;
  const node = G && p.site ? nodeOf(G, p.site) : null;
  const hasFactH = node?.hH > 0;
  const H = hasFactH ? node.hH : V.H;
  const hConf = hasFactH && (node.hConf === '確かめた' || /落差[^。]*確かめた/.test(node.hConf || ''));
  const hTag = !hasFactH ? '' : hConf ? '史実' : '参考';
  const hLabel = node?.hHKind === '最大' ? '最大有効落差' : node?.hHKind === '基準' ? '基準有効落差' : node?.hHKind === '建設時' ? '有効落差（建設時）' : V.hLabel;
  const hGross = H / (1 - HYDRO_LOSS_RATE);
  const hLoss = hGross - H;
  const turb = p.turb && turbineAllowed(type, p.turb) ? p.turb : defaultTurbine(type, node, H);
  const T = TURBINES[turb];
  const units = hydroUnits(p.kw || 0, node);
  const pUnit = (p.kw || 0) / units;
  const hz = p.hz || opts.hz || G?.hz || 50;
  const rpmInfo = turbineRpm(turb, H, pUnit, hz);
  const etaTRated = T.eff;
  const etaT = type === 'pumped' ? T.eff : hydroTurbEtaOf(turb, H);
  const turbK = type === 'pumped' ? 1 : etaT / etaTRated;
  const off = type === 'pumped' ? 0 : turbOff(turb, H);
  const cavK = type === 'pumped' ? 1 : hydroCavK(G, { ...p, turb, H });
  const etaG = HYDRO_GEN_EFF;
  const eta = etaT * etaG;
  const qOf = (outKw) => (outKw > 0 && H > 0 ? outKw / (9.8 * H * eta) : 0);
  const qRated = qOf(p.kw || 0);
  let histRpm = null, histRpmText = '';
  if (node?.hRpm && node?.hTurb && turb === node.hTurb) {
    histRpmText = String(node.hRpm);
    const parts = histRpmText.split('/');
    histRpm = hz === 60 && parts[1] ? Number(parts[1]) : Number(parts[0]);
  }
  let pump = null;
  if (type === 'pumped') {
    const roundTrip = opts.roundTrip ?? PUMPED_EFF[0];
    const etaM = HYDRO_GEN_EFF;
    const hPump = hGross + hLoss;
    const headRatio = H / hPump;
    const etaP = roundTrip / (etaT * etaG * etaM * headRatio);
    const qPumpOf = (inKw) => (inKw > 0 && hPump > 0 ? (inKw * etaP * etaM) / (9.8 * hPump) : 0);
    pump = { roundTrip, etaP, etaM, etaT, etaG, hPump, headRatio, qPumpOf };
  }
  return {
    type, H, hGross, hLoss, hLabel, hTag, hasFactH, hConf, turb, T, units, pUnit, hz,
    ...rpmInfo, etaT, etaTRated, turbK, turbOff: off, cavK, etaG, eta, qRated, qOf,
    histTurb: node?.hTurb || null, histQ: node?.hQ || null, histUnits: node?.hUnits || null,
    histRpm, histRpmText, recTurb: hydroRecTurbine(type, H), pump,
  };
}
// 1.52.0 原子力の炉型（建てるときに選ぶ。値はゲーム用に決めた差）。p.rx のない機は、前からの値（31〜34%・84 日）のまま
export const REACTORS = {
  bwr: { name: '沸騰水型（BWR）', short: '沸騰水型', cost: 1.0, eff: [0.315, 0.345], insp: 88 },
  pwr: { name: '加圧水型（PWR）', short: '加圧水型', cost: 1.03, eff: [0.31, 0.34], insp: 84 },
  gcr: { name: 'ガス冷却炉（GCR）', short: 'ガス冷却炉', cost: 1.0, eff: [0.26, 0.29], insp: 72, maxKw: 166000 },
};
export const rxOf = (p) => (p?.type === 'nuclear' && REACTORS[p.rx]) || null;
export const rxFits = (rx, kw) => !!REACTORS[rx] && !(kw > (REACTORS[rx].maxKw || Infinity));
// 初めに選ぶ型・型のない機の絵：地点の史実の型。入らない大きさと、記録のない地点は沸騰水型
export const defaultRx = (node, kw) => (rxFits(node?.hRx, kw) ? node.hRx : 'bwr');
// 発電所を見る（gridnuke.js）：cyc＝熱サイクルの効率、T-s の点（ts 沸騰の温度・sg 飽和蒸気・sf 飽和水・m 高圧タービンの出口）。検算_原子力の熱サイクル_v1.py
export const NUC_VIEW = {
  bwr: { cyc: 0.369, gen: 0.985, P: 6.9, ts: 286, sg: 5.815, sf: 3.122, m: 5.927 },
  pwr: { cyc: 0.362, gen: 0.985, P: 6.0, ts: 277, sg: 5.882, sf: 3.037, m: 6.057 },
  gcr: null,
};
export const plantViewable = (p) => {
  const t = typeof p === 'string' ? p : p?.type;
  return !!PLANT_VIEW[t] || !!HYDRO_VIEW[t] || t === 'nuclear' || t === 'ccFire' || t === 'geo' || t === 'owind' || t === 'bio';
};
// 1.36.0 火力の改造：方式・燃料・発電機の冷却は発電所ごとに持つ（p.cyc・p.fuel・p.h2。なければ建てたときの形）
export const FUEL_H = { coal: 25000, oil: 41000, lng: 54000 };
export const H2_GEN = 0.99; // 水素冷却の発電機の効率（空気冷却 97.5%）
export const COAL_MIN = 0.35; // 重油の火力を石炭で燃やすあいだの最低出力
export const plantFuel = (p) => (typeof p === 'object' && p?.fuel) || PLANTS[typeof p === 'string' ? p : p?.type]?.fuel || 'coal';
export const plantCyc = (p) => (typeof p === 'object' && p?.cyc) || PLANT_VIEW[typeof p === 'string' ? p : p?.type]?.cyc || null;
// 1.58.0 改造「低負荷運転」（p.low）のあとの最低出力。いま燃やしている燃料で決まる（微粉炭は、炉の温度が下がると火がつきにくい）。出典は 試作/低負荷運転_内容決め.md
export const LOW_MIN = { coal: 0.3, oil: 0.15, lng: 0.15 };
// 最低出力：建てたときの燃料が重油で、いま石炭で燃やしているときだけ 35% 以上（もとの石炭火力は今のまま）
export function plantMin(p) {
  const D = PLANTS[p?.type];
  if (!D) return 0;
  if (isCc(p)) return ccMin(p); // 1.69.0
  if (p.low) return Math.min(D.min, LOW_MIN[plantFuel(p)] ?? D.min);
  return D.fuel === 'oil' && plantFuel(p) === 'coal' ? Math.max(D.min, COAL_MIN) : D.min;
}
// 改造したか（方式・燃料・水素冷却のどれか）
export const plantModded = (p) => typeof p === 'object' && !!p && (!!(p.cyc && p.cyc !== PLANT_VIEW[p.type]?.cyc) || !!p.h2 || !!(p.fuel && p.fuel !== PLANTS[p.type]?.fuel));
export function plantChain(p) {
  const type = typeof p === 'string' ? p : p?.type;
  const V = PLANT_VIEW[type];
  if (!V?.cyc) return null;
  const boiler0 = PLANTS[type].eff[1] / (CYCLE_ETA[V.cyc] * V.gen * (1 - V.aux));
  const cycKey = plantCyc(p);
  const base = PLANTS[type].fuel;
  const fuel = plantFuel(p);
  // 石炭で燃やすあいだは、重油のときよりボイラ −2 ポイント・所内率 +2 ポイント（日立評論 1980-4）
  const d = base === 'coal' && fuel === 'oil' ? 0.02 : base === 'oil' && fuel === 'coal' ? -0.02 : 0;
  const boiler = boiler0 + d;
  const aux = V.aux - d;
  const gen = typeof p === 'object' && p?.h2 ? H2_GEN : V.gen;
  const cyc = CYCLE_ETA[cycKey];
  // 改造していない発電所は今の上限 eff[1] のまま（丸めの差も出さない）
  const top = plantModded(p) ? boiler * cyc * gen * (1 - aux) : PLANTS[type].eff[1];
  return { cycKey, boiler, cyc, gen, aux, top, fuel };
}
// 送電端の効率の上限（plantEff の hi。改造していなければ表の eff[1]。毎時の計算で何度も呼ぶので、改造なしは鎖を作らない）
export const plantTop = (p) => (isCc(p) ? ccTop(p) : isBio(p) ? bioTop(p) : plantModded(p) ? plantChain(p)?.top ?? PLANTS[p.type].eff[1] : (rxOf(p) || PLANTS[p.type]).eff[1]);
export const plantLo = (p) => (isCc(p) ? ccLo(p) : isBio(p) ? bioLo(p) : (rxOf(p) || PLANTS[p.type]).eff[0]); // 下限（1.52.0 原子力は炉型ごと）
// 1 時間に燃やす燃料 B ＝ 3600P ÷（η_発電端 × H）（t/h）。effSend：いまの送電端効率（plantEff）。η_発電端 ＝ effSend ÷（1 − 所内率）
export function plantFuelTph(p, kw, effSend) {
  const type = typeof p === 'string' ? p : p?.type;
  const V = PLANT_VIEW[type];
  if (!V || !(effSend > 0) || !(kw > 0)) return 0;
  const aux = plantChain(p)?.aux ?? (V.aux || 0);
  const etaGen = effSend / (1 - aux);
  return (3600 * kw) / (etaGen * (FUEL_H[plantFuel(p)] || V.H)) / 1000;
}
export const POND_HOURS = 6; // 池の大きさ＝出力の6時間分。1日に入る水も同じ量（流量 1.0 のとき）
export const DAM_HOURS = 480; // 1.11.0 貯水池式：池＝出力の20日分（480時間分）。1時間に入る水＝出力×流量×0.4（1日に9.6時間分）
export const PUMPED_HOURS = 8; // 1.12.0 揚水：池＝出力の8時間分（くみ上げ量 kWh）。往復効率 0.66〜0.72
export const PUMPED_EFF = [0.66, 0.72];
export const NUC_INSPECT_DAYS = 84; // 1.12.0 原子力の定期検査：1年（672日）に1回、84日停止（設備利用率の上限 87.5%）
export const nucInspDays = (p) => rxOf(p)?.insp ?? NUC_INSPECT_DAYS; // 1.52.0 炉型ごとの日数
// 1.23.0 発電所の調速機（ガバナ）の運転設定：原子力は負荷制限固定、それ以外の交流発電所はガバナフリー（調定率 3・4・5%）／負荷制限を選べる
export const GOV_DROOPS = [0.03, 0.04, 0.05];
export const GOV_MODES = { free: 'ガバナフリー', limit: '負荷制限' };
export const GOV_DEFAULT = { mode: 'free', droop: 0.05 };
export const GOV_LIMIT_FUEL_K = 0.98; // ゲームの値：負荷制限の交流火力は出力が揺れないため燃料費 −2%
export const GOV_NUC_WHY = '日本の原子力発電所は、出力を一定に保つ負荷制限運転で使う';
export const GOV_GEO_WHY = '地熱は、井戸から出る蒸気をいつも全部使うので、出力を一定に保つ負荷制限運転で使う'; // 1.72.0
export const govFixWhy = (type) => (type === 'nuclear' ? GOV_NUC_WHY : type === 'geo' ? GOV_GEO_WHY : ''); // 運転の設定を変えられない種類
export function plantGov(p) {
  if (!p || !PLANTS[p.type]?.ac) return { mode: 'free', droop: 0.05, fixed: false, dc: true };
  if (p.type === 'nuclear' || p.type === 'geo') return { mode: 'limit', droop: 0.05, fixed: true };
  if (p.type === 'bess') return { mode: 'free', droop: 0.02, fixed: true }; // 1.56.0
  const mode = p.gov?.mode === 'limit' ? 'limit' : 'free';
  const d = Number(p.gov?.droop);
  const droop = GOV_DROOPS.includes(d) ? d : 0.05;
  return { mode, droop, fixed: false };
}
export function govFailK(p) {
  if (!p || !PLANTS[p.type]?.ac) return 1;
  const g = plantGov(p);
  if (g.mode === 'limit') return 0.9;
  if (g.droop <= 0.031) return 1.1;
  if (g.droop <= 0.041) return 1.05;
  return 1;
}
export function govFuelK(p) {
  return p && PLANTS[p.type]?.ac && PLANTS[p.type]?.coal && p.type !== 'nuclear' && plantGov(p).mode === 'limit' ? GOV_LIMIT_FUEL_K : 1;
}

// ---- 送電・配電（設計 4章）。cap：1回線で送れる量 kW、r：Ω/km、cost：学習通貨/km ----
export const LINES = {
  dc200: { name: '直流配電 200 V', short: '直流 200 V', kv: 0.2, cap: 50, r: 0.1, cost: 100, era: 1, dc: true, gates: ['dc'], perf: 'dc' },
  // 1.6.0：距離が実寸（日本列島）になったので、km あたりの建設費を下げた（史実の主な線が、その時代の大きな発電所1つ分くらい）
  ac3: { name: '交流配電 3.3 kV', short: '交流 3.3 kV', kv: 3.3, cap: 1000, r: 0.3, cost: 150, era: 2, gates: ['dist'], perf: 'dist' },
  ac11: { name: '交流送電 11 kV', short: '交流 11 kV', kv: 11, cap: 3000, r: 0.3, cost: 250, era: 2, hv: true, gates: ['line'], perf: 'line' },
  ac22: { name: '交流送電 22 kV', short: '交流 22 kV', kv: 22, cap: 6000, r: 0.2, cost: 350, era: 2, hv: true, gates: ['line'], masteredGate: true, perf: 'line' },
  ac66: { name: '交流送電 66 kV', short: '交流 66 kV', kv: 66, cap: 30000, r: 0.1, cost: 800, era: 2, level: 5, hv: true, gates: ['line'], masteredGate: true, perf: 'line' },
  // 1.6.0：大正の 110 kV（猪苗代の 115 kV を表す）。55 kV（駒橋）・77 kV（谷村）は 66 kV で表す
  ac110: { name: '交流送電 110 kV', short: '交流 110 kV', kv: 110, cap: 70000, r: 0.07, cost: 1000, era: 3, hv: true, gates: ['line'], masteredGate: true, perf: 'line' },
  ac154: { name: '交流送電 154 kV', short: '交流 154 kV', kv: 154, cap: 150000, r: 0.05, cost: 1200, era: 3, hv: true, gates: ['line'], masteredGate: true, perf: 'line', blueprint: 'line154' },
  // 1.10.0 戦後復興の 275 kV（1952年 新北陸幹線）。送れる量は 154 kV の 150 MW を電圧の2乗で伸ばした約 478 MW → 450 MW。抵抗は太い電線・多導体で 0.03 Ω/km
  ac275: { name: '交流送電 275 kV', short: '交流 275 kV', kv: 275, cap: 450000, r: 0.03, cost: 2000, era: 5, hv: true, gates: ['line'], masteredGate: true, perf: 'line', blueprint: 'line275' },
  // 1.11.0 高度成長の 500 kV（房総線など）。275 kV で使い始めて後から 500 kV に上げることもできる（l.runKv = 275）
  ac500: { name: '交流送電 500 kV', short: '交流 500 kV', kv: 500, cap: 1500000, r: 0.015, cost: 3500, era: 6, hv: true, gates: ['line'], masteredGate: true, perf: 'line', blueprint: 'line500' },
};
export const lineKv = (l) => l?.runKv || LINES[l.kind].kv;
// 1.60.0 電線の種類（66 kV 以上の架空の線。l.wire、ないときは cu＝前からの値）。r・cap・cost はその電圧の値にかける倍率
// tal の 1.6 倍だけ電線メーカーのカタログの値（原文は未確認）。ほかはゲームの値。内容決め 試作/送電線の電線_内容決め.md
export const WIRES = {
  cu: { name: '硬銅より線', short: '硬銅', era: 2, r: 1, cap: 1, cost: 1 },
  al: { name: '鋼心アルミより線', short: '鋼心アルミ', era: 3, r: 1, cap: 1, cost: 0.85 },
  alb: { name: '太い鋼心アルミより線', short: '太い鋼心アルミ', era: 3, r: 0.6, cap: 1.4, cost: 1.25 },
  tal: { name: '鋼心耐熱アルミ合金より線', short: '耐熱アルミ', era: 6, r: 1, cap: 1.6, cost: 1.1 },
};
export const WIRE_KV = 66;
export const WIRE_MULTI_KV = 275; // この電圧からは、もとの値が太い多導体（al はない）
export const REWIRE_K = 0.4; // 張り替え：新設の 40%
export const wireList = (kv) => Object.keys(WIRES).filter((w) => w !== 'al' || kv < WIRE_MULTI_KV);
export const wireAt = (w, kv) => (w === 'al' && kv >= WIRE_MULTI_KV ? 'cu' : w || 'cu'); // 電圧を上げたあとの電線
export const wireR = (w) => (WIRES[w] || WIRES.cu).r;
export const wireCost = (w) => (WIRES[w] || WIRES.cu).cost;
export const wireName = (w, kv) => (kv >= WIRE_MULTI_KV ? (w === 'alb' ? '太い多導体' : w === 'tal' ? '耐熱アルミの多導体' : '標準の多導体') : (WIRES[w] || WIRES.cu).name);
export const wireShort = (w, kv) => (kv >= WIRE_MULTI_KV ? (w === 'alb' ? '太い' : w === 'tal' ? '耐熱アルミ' : '標準') : (WIRES[w] || WIRES.cu).short);
export const wireLineOk = (l) => !!l && !LINES[l.kind].dc && lineKv(l) >= WIRE_KV && !(l.cableKm > 0) && !(l.ugKm > 0);
export const lineCap = (l) => (l?.runKv === 275 ? LINES.ac275.cap : LINES[l.kind].cap) * (l?.wire ? (WIRES[l.wire] || WIRES.cu).cap : 1);
// 1.37.0 送電線の輪：線の作用インダクタンス mH/km（架空。講義の概略 1.3。275・500 kV は多導体で小さくした〔ゲームの値〕。500 kV を 275 kV で使う線も 0.85）。海底ケーブルの部分は 0.35
export const LINE_L = { ac275: 1.0, ac500: 0.85 };
export const LINE_L0 = 1.3;
export const CABLE_L = 0.35;
// 1.61.0 ケーブルの長さ：海底（cableKm）か、陸の地中（ugKm。gridug.js）。どちらか一方だけ
export const cabKm = (l) => l?.cableKm || l?.ugKm || 0;
export const UG_K = 4; // 地中の部分の建設費（架空の倍率）
export const lineLmh = (l) => (LINE_L[l.kind] ?? LINE_L0) * Math.max(0, (l.km || 0) - cabKm(l)) + CABLE_L * cabKm(l) + (l.clrMh || 0) - (l.srcMh || 0); // 1.63.0 限流リアクトル・1.64.0 直列コンデンサ
// 1.14.0 交流の海底ケーブル：充電電流で送れる量が減る（分路リアクトルで L が L/2 に）
export const CABLE_C = { 66: 0.30, 110: 0.28, 154: 0.25, 275: 0.20, 500: 0.18 }; // µF/km（ゲームの値）
// 1.40.0 交流潮流：架空線の対地静電容量 µF/km（ゲームの値。どの電圧も同じ）
export const LINE_C = 0.009;
export function cableLc(kv, capKw, hz = 50) {
  const c = CABLE_C[kv];
  if (!c || !(kv > 0) || !(capKw > 0) || !(hz > 0)) return Infinity;
  const I = capKw / (Math.sqrt(3) * kv);
  const Ic = 2 * Math.PI * hz * (c * 1e-6) * ((kv * 1000) / Math.sqrt(3));
  return I / Ic;
}
export function cableCapFactor(kv, capKw, cableKm, hz = 50, reactor = false) {
  if (!(cableKm > 0)) return 1;
  const L = reactor ? cableKm / 2 : cableKm;
  const Lc = cableLc(kv, capKw, hz);
  if (!Number.isFinite(Lc)) return 1;
  return L >= Lc ? 0 : Math.sqrt(1 - (L / Lc) ** 2);
}
export function lineCapAt(l, hz = 50, t = Infinity) {
  const cap = lineCap(l);
  const cab = cabKm(l);
  if (!(cab > 0)) return cap;
  const hasRe = t === Infinity ? !!l.opts?.reactor : optOn(l, 'reactor', t);
  return cap * cableCapFactor(lineKv(l), cap, cab, hz || 50, hasRe);
}
export const lineShort = (l) => (l?.kind === 'ac500' && l?.runKv === 275 ? '交流 500 kV（275 kV で使用中）' : LINES[l.kind].short);
export const MAX_CIRCUITS = 4;
// 建設のときに足せる対策（費用 +20% ずつ）
export const LINE_OPTS = {
  gw: { name: '架空地線', hazard: 'thunder', k: 0.5, gates: ['insul'] },
  insul: { name: '耐塩がいし', hazard: 'coast', k: 0.7, gates: ['insul'] },
  spacer: { name: '相間スペーサ', hazard: 'snow', k: 0.5, gates: ['insul'] },
  petersen: { name: '消弧リアクトル', hazard: null, k: 0.6, era: 4, gates: ['prot'], masteredGate: true, blueprint: 'petersen' },
  reactor: { name: '分路リアクトル（両端）', hazard: null, cableOnly: true, era: 6, gates: ['reactor'], masteredGate: true },
  bury: { name: 'ケーブルの埋設と外装', hazard: 'anchor', cableOnly: true, k: 0.5, gates: ['cable'] },
  // 1.15.0 保安通信の電力線搬送：66 kV 以上の交流の線だけ。費用は線の費用の 5%（costK。ゲームの値）×回線数。線が止まると回線も止まる（gridctrl.js）
  carrier: { name: '電力線搬送', hazard: null, era: 3, minKv: 66, gates: ['comm'], costK: 0.05 },
  clr: { name: '限流リアクトル', hazard: null, era: 5, minKv: 66, gates: ['loop'], costK: 0.1 }, // 1.63.0 短絡電流を抑える（gridcb.js）
  src: { name: '直列コンデンサ', hazard: null, era: 5, minKv: 110, gates: ['stab'], costK: 0.25 }, // 1.64.0 線のリアクタンスの半分を打ち消す（gridstab.js）
};
export const optCostK = (o) => LINE_OPTS[o]?.costK ?? OPT_K;
// 1.6.1 後付けの対策：既設の線に後から足す。費用は建設のときに足す場合（線の費用の 20%・回線の数だけ）の RETRO_K 倍（後から工事するぶん割増）。
// 工期は線の建設と同じ式。工事の間も線は止めない（1回線ずつ・短い停止で済む工事とみなす）。効くのは工事が終わってから（l.optAt）
export const OPT_K = 0.2;
export const RETRO_K = 1.3;
export const optOn = (l, o, t) => !!l?.opts?.[o] && !(l?.optAt?.[o] > t);
export const HAZARD = { thunder: { name: '雷の多い地域', k: 2 }, coast: { name: '海沿い（塩害）', k: 1.5 }, snow: { name: '雪の山（冬）', k: 2 }, anchor: { name: '錨・漁具', k: 1 } };
export const SUB_SIZES = [0.1, 0.5, 1, 2, 5, 10, 30, 100, 300, 1000]; // MVA（1.11.0 で 300・1000 MVA は E5 から）
export const subSizeEra = (mva) => (mva >= 300 ? 6 : TR.era);
export const subCost = (mva) => Math.max(2000, Math.round(mva * 1000));
export const TR = { iron: 0.005, copper: 0.015, era: 2, build: 24, gates: ['tr'], perf: 'tr' };
// 1.68.0 V 結線（説明と決まりは gridvv.js）。動いているあいだの容量と、損失の割合
export const VV_H = 3; // 組み替えの時間（ゲーム用）
export const VV_KV_MAX = 77; // Δ 結線の変圧器を使う電圧の上限
export const vvOn = (s, t) => !!s.vv && s.vv.from <= t && s.vv.until > t;
export const subMva = (s, t) => (vvOn(s, t) ? s.mva / Math.sqrt(3) : s.mva);
export const subLossK = (s, t) => (s.lossK || 1) * (vvOn(s, t) ? 2 / Math.sqrt(3) : 1);
// 1.23.0 変電所（変圧器）の保護リレー（建設のとき・後付け RETRO_K 倍）。時代・費用・効きはゲームの値
export const SUB_INRUSH_RATE = 0.05;
export const SUB_OPTS = {
  diff: {
    name: '比率差動リレー',
    short: '比率差動',
    kind: 'relay',
    era: 2,
    gates: ['prot'],
    costK: 0.1,
    durK: 0.7,
    costMul: 0.7,
    desc: '変圧器の一次側と二次側の電流の差から内部の故障を早く見つけて切る（停止時間 ×0.7・修理費 ×0.7）',
  },
  buchholz: {
    name: 'ブッフホルツ継電器',
    short: 'ブッフホルツ',
    kind: 'relay',
    era: 3,
    gates: ['prot'],
    costK: 0.05,
    earlyRate: 0.3,
    earlyHours: 6,
    earlyCostK: 0.2,
    desc: '油の分解ガスから初めの小さな異常を見つける。故障の 3 割は警報で計画停止になる（停止 6 時間・修理費 ×0.2）',
  },
  staticRelay: {
    name: '静止形リレー',
    short: '静止形',
    kind: 'gen',
    era: 6,
    gates: ['prot'],
    costK: 0.1,
    diffDurK: 0.6,
    diffCostMul: 0.6,
    desc: '動きが速く正確になる。比率差動の効きが ×0.7 → ×0.6 になり、励磁突入電流の誤動作も防ぐ',
  },
  oltc: {
    name: '負荷時タップ切換器',
    short: '負荷時タップ',
    kind: 'tap',
    era: 5,
    gates: ['tap'],
    costK: 0.2,
    desc: '負荷をかけたまま、変電所を止めずにタップを 1 段ずつ切り換える。目標の電圧を選ぶと、外れたときに自分で 1 段ずつ戻す',
  },
};
export function subRelayInfo(s, t = Infinity) {
  const diff = optOn(s, 'diff', t);
  const buchholz = optOn(s, 'buchholz', t);
  const staticRelay = optOn(s, 'staticRelay', t);
  const diffMul = diff ? (staticRelay ? SUB_OPTS.staticRelay.diffDurK : SUB_OPTS.diff.durK) : 1;
  const diffCostMul = diff ? (staticRelay ? SUB_OPTS.staticRelay.diffCostMul : SUB_OPTS.diff.costMul) : 1;
  const genName = staticRelay ? '静止形' : '電磁形';
  const names = [diff ? SUB_OPTS.diff.short : '', buchholz ? SUB_OPTS.buchholz.short : ''].filter(Boolean);
  const label = names.length ? `${names.join('・')}（${genName}）` : staticRelay ? '過電流リレーのみ（静止形）' : '過電流リレーのみ';
  const pending = Object.entries(s?.optAt || {})
    .filter(([k, at]) => s?.opts?.[k] && SUB_OPTS[k] && at > t)
    .map(([k, at]) => ({ key: k, name: SUB_OPTS[k].short, until: at }));
  return { diff, buchholz, staticRelay, diffMul, diffCostMul, genName, names, label, pending };
}
// 1.41.0 発電所・変電所の電圧調整と調相設備（G.acRules が true の系統だけ効く）
export const GEN_VSETS = [1.0, 1.025, 1.05]; // 発電所の送り出し電圧（pu）
export const SUB_TAPS = [0.95, 0.975, 1.0, 1.025, 1.05, 1.075, 1.1]; // 変電所タップ（2.5% 刻み）
export const SUB_TAP_DOWN_H = 3; // 無電圧タップ切換時の停止時間（時間）
export const AC_NET_CUT_H = 2; // 1.41.1 送電の網の電圧崩壊：網の需要を止める時間（発電機は止めない）
export const AC_VCUT_HOLD_H = 3; // 1.41.1 0.90 pu 未満で止めた負荷を止めたままにする時間
export const AC_GRACE_H = 30 * 24; // 1.41.2 本番に入れた時の猶予：ゲームの 30 日（影響は効かせず、お知らせだけ）
export const acGraceLeft = (G, t = G?.t || 0) => (G?.acRules && G.acGraceUntil > t ? G.acGraceUntil - t : 0); // 猶予の残り（時間）
export const AC_VCUT_RESTORE_V = 0.92; // 1.41.1 止めた負荷を戻すとき、戻しても この電圧以上と見込める分だけ戻す
export const SYNC_COND_SIZES = [2, 5, 10, 20, 50]; // 同期調相機の容量（Mvar）。1.41.2 大正〜戦前の小さな変電所向けに 2・5 を足した。変圧器容量を超える大きさは選べない
export const SYNC_COND_COST_K = 2; // 1.41.2 1 Mvar あたり subCost(mva) ÷ mva × 2（回る機械なのでコンデンサ・リアクトルの 2 倍。ゲームの値）
export const SYNC_COND_LOSS_RATE = 0.015; // 損失＝容量の 1.5%（kW。定着で最大 20% 減）
export const SYNC_COND_LEAD_K = 0.5; // 進み側の無効電力上限＝容量 × 0.5
export const HYDRO_COND_Q_K = 0.5; // 水力の調相運転の無効電力＝定格 × 0.5
export const HYDRO_COND_LOSS_RATE = 0.01; // 水力の調相運転の損失＝定格の 1%
export const isHydroType = (type) => type === 'ror' || type === 'pond' || type === 'dam' || type === 'pumped';
// 1.41.1 電力用コンデンサ・分路リアクトルの大きさは Mvar で選ぶ（変圧器容量を超える大きさは選べない。1 Mvar あたりの値段は subCost(mva) ÷ mva）
export const SHUNT_SIZES = [5, 10, 20, 50, 100];
// 付いている大きさ（Mvar）。1.41.0 の保存（デモ）の step は mvar = 変圧器容量 × 0.1 × step に読み替える
export const shuntMvar = (s, it) => (!it ? 0 : it.mvar != null ? it.mvar : (s?.mva || 0) * 0.1 * (it.step || 0));
// 1.41.1 夜だけ＝22〜6 時（20〜22 時の電灯の山には入れない）、昼だけ＝6〜22 時
export const SHUNT_MODES = { always: '常に', day: '昼だけ（6〜22時）', night: '夜だけ（22〜6時）' };
export function shuntActiveAt(mode, t) {
  const h = ((t % 24) + 24) % 24;
  if (mode === 'day') return h >= 6 && h < 22;
  if (mode === 'night') return h < 6 || h >= 22;
  return mode === 'always';
}
export const OLTC_DAY_LIMIT = 12; // 1.44.0 負荷時タップの 1 日の切換上限（ゲームの値）
export const SUB_VAR_OPTS = {
  sync: { name: '同期調相機', short: '同期調相機', era: 3, gates: ['var'], perf: 'var', sizes: SYNC_COND_SIZES, lossRate: SYNC_COND_LOSS_RATE, leadK: SYNC_COND_LEAD_K },
  cap: { name: '電力用コンデンサ', short: '電力用コンデンサ', era: 5, gates: ['var'], perf: 'var', sizes: SHUNT_SIZES },
  // 1.44.0 分路リアクトルは 275 kV の線と同じ条件で開く（with275。時代・単元「送電線」の定着・研究「275 kV」・設計図）。学習ゲート var は要らない。値引きは調相（perf var）のまま
  re: { name: '分路リアクトル', short: '分路リアクトル', era: 5, tech: 'ac275', with275: true, gates: [], perf: 'var', sizes: SHUNT_SIZES },
};
// 1.10.4 電鉄用の変換所（交流を直流 600 V に変える。町に 2 台まで。変圧器が必要。値はゲームの値）
export const CONV_SIZES = [300, 1000, 3000]; // kW
export const CONVS = {
  rotary: { name: '回転変流機（電鉄用変換所）', short: '回転変流機', era: 2, eff: [0.9, 0.92], fail: 0.004, build: 18, gates: ['conv'], perf: 'conv', sizes: [[300, 1200], [1000, 3200], [3000, 8000]] },
  mercury: { name: '水銀整流器（電鉄用変換所）', short: '水銀整流器', era: 4, eff: [0.95, 0.97], fail: 0.0012, build: 16, gates: ['conv'], masteredGate: true, perf: 'conv', sizes: [[300, 1500], [1000, 4000], [3000, 10000]] },
};
export const convCost = (type, kw) => CONVS[type]?.sizes?.find((s) => s[0] === kw)?.[1] ?? Math.round(kw * 3);
export const convEff = (c, lc, G = null) => {
  const D = CONVS[c.type];
  if (!D) return 0.9;
  const [lo, hi] = D.eff;
  return c.proto ? lo : lo + (hi - lo) * perfNow(G, lc, D.perf);
};
export const convsAt = (G, town, t = G.t) => (G.convs || []).filter((c) => c.town === town && c.readyAt <= t && c.downUntil <= t);
export const convCapAt = (G, town, t = G.t) => convsAt(G, town, t).reduce((a, c) => a + c.kw, 0);
// 1.13.0 周波数変換所 FC（50 Hz ↔ 60 Hz。佐久間・新信濃、自由モードは変電所のある地点。同じ地点に2台まで。値はゲームの値）
export const FC_SIZES = [150000, 300000]; // kW（150 MW・300 MW）
export const FC_MAX = 2;
export const FC_HISTORY_SITES = ['sakuma', 'shinshinano'];
export const FCS = {
  fcMercury: { name: '周波数変換所（水銀整流器）', short: 'FC（水銀）', era: 6, eff: 0.97, fail: 0.0012, arcBack: true, build: 900, gates: ['fc'], perf: 'fc', sizes: [[150000, 170000], [300000, 330000]] },
  fcThyristor: { name: '周波数変換所（サイリスタ）', short: 'FC（サイリスタ）', era: 7, eff: 0.98, fail: 0.0006, arcBack: false, build: 900, gates: ['fc'], masteredGate: true, perf: 'fc', sizes: [[150000, 190000], [300000, 360000]] },
};
export const fcCost = (type, kw) => FCS[type]?.sizes?.find((s) => s[0] === kw)?.[1] ?? Math.round(kw * 1.1);
export const fcEff = (f) => FCS[f?.type]?.eff ?? 0.97;
export const fcsAt = (G, site, t = G.t) => (G.fcs || []).filter((f) => f.site === site && f.readyAt <= t && f.downUntil <= t);
export const fcCapAt = (G, site, t = G.t) => fcsAt(G, site, t).reduce((a, f) => a + f.kw, 0);
// 1.14.0 直流の線と交直変換所（北本・自由モード。両端の変換所＋直流の線を1本で建てる。値はゲームの値）
export const HVDC_SIZES = [150000, 300000, 600000]; // kW（150 MW・300 MW・600 MW）
export const HVDC_MAX = 2;
export const HVDC_ERA = 7;
export const HVDC_CABLE_K = 8;
export const HVDC_HISTORY = ['hakodate', 'kamikita'];
export const isHokuhon = (a, b) => HVDC_HISTORY.includes(a) && HVDC_HISTORY.includes(b) && a !== b;
export const HVDC = { name: '直流送電（交直変換所）', short: '直流送電', era: 7, eff: 0.98, kv: 250, r: 0.02, fail: 0.0006, build: 900, lineCost: 1500, cableK: HVDC_CABLE_K, gates: ['fc'], blueprint: 'hvdc', perf: 'hvdc', sizes: [[150000, 200000], [300000, 380000], [600000, 700000]] };
export const hvdcConvCost = (kw) => HVDC.sizes.find((s) => s[0] === kw)?.[1] ?? Math.round(kw * 1.2);
export function hvdcLoss(h, kw) {
  if (!(kw > 0)) return { convLoss: 0, lineLoss: 0, total: 0, eff: HVDC.eff * HVDC.eff };
  const convLoss = kw * (1 - HVDC.eff * HVDC.eff);
  const I = kw / HVDC.kv;
  const lineLoss = (I * I * (HVDC.r * (h?.km || 0))) / 1000;
  const total = convLoss + lineLoss;
  return { convLoss, lineLoss, total, eff: Math.max(0.5, 1 - total / kw) };
}
export function hvdcMaxRecv(h, availSend) {
  if (!(availSend > 0)) return 0;
  const b = 2 - HVDC.eff * HVDC.eff;
  const a = (HVDC.r * (h?.km || 0)) / (1000 * HVDC.kv * HVDC.kv);
  if (a <= 1e-15) return availSend / b;
  return (2 * availSend) / (b + Math.sqrt(b * b + 4 * a * availSend));
}
export const hvdcsAt = (G, site, t = G.t) => (G.hvdcs || []).filter((h) => (h.a === site || h.b === site) && h.readyAt <= t && h.downUntil <= t);
export const hvdcName = (G, h) => `直流 ${nodeOf(G, h.a)?.name || h.a}〜${nodeOf(G, h.b)?.name || h.b}`;
export const CAP_COST = (kw) => Math.max(500, Math.round(kw * 3)); // 進相コンデンサ
// 1.7.4 コインで払う建設費は、表の値（円の側の基準）の COIN_K 倍。設備の cost（表の値）は変えない。1.12.1 で 3 → 2
// 1.10.2 円の側の設備の値打ち＝表の値 × YEN_K（保守費・修理費・撤去で戻る額・経営再建で手放す額・spendBase の下限）。コインは COIN_K のまま
export const COIN_K = 2;
export const YEN_K = 200;
export const MAINT_RATE = 0.0008; // 1日あたりの保守費（円の側の値打ちに対する割合）
export const REPAIR_RATE = 0.08; // 1回あたりの修理費
export const SELL_RATE = 0.3; // 撤去・手放すで戻る割合
export const DEBT_INTEREST = 1.1; // 借入れの利息（借りたときに1回だけ）
export const DEBT_RATE = 0.2; // 借入れ返済（収入に対する割合）
export const coinOf = (base) => Math.round(base * COIN_K);
export const yenValue = (baseCost) => (baseCost || 0) * YEN_K;
// 1.16.0 建設費をコイン＋円に（設備の時代で倍率が決まり、系統の時代やレベルでは変えない。定着で最大 20% 値引き）
// 1.68.0 円の書き方：1 億円以上は「億円」「兆円」に縮める（桁が多くて読めないため）。それより小さい額は 1 円まで
export function fmtYen(v) {
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  const f = (x) => x.toLocaleString('ja-JP', { maximumFractionDigits: x < 100 ? 2 : x < 1000 ? 1 : 0 });
  if (a >= 1e12) return `${s}${f(a / 1e12)} 兆円`;
  if (a >= 1e8) return `${s}${f(a / 1e8)} 億円`;
  return `${Math.round(v).toLocaleString('ja-JP')} 円`;
}
export const roundYen = (v) => (v >= 1e5 ? Math.round(v / 1000) * 1000 : v >= 1e3 ? Math.round(v / 10) * 10 : Math.round(v));
export const COIN_ERA = { 1: 1, 2: 1 / 3, 3: 1 / 10, 4: 1 / 12, 5: 1 / 18, 6: 1 / 35, 7: 1 / 35 };
export const ERA_YEN = { 1: 0, 2: 0.05, 3: 1, 4: 4, 5: 8, 6: 32, 7: 32 };
export const DISC_MAX = 0.2;
export const SUB_K = 2; // 肩代わり：円の代わりにコインを 2 倍多く払う（合計 3 倍）
export function plantEra(type, kw) {
  const D = PLANTS[type];
  if (!D) return 1;
  const sz = D.sizes?.find((s) => s[0] === kw);
  return Math.max(D.era || 1, sz?.[2]?.era || 0);
}
export function buildPrice(base, equipEra, lc = null, discKey = null) {
  const era = Math.min(7, Math.max(1, equipEra || 1));
  const mastery = discKey ? Math.min(1, Math.max(0, lc?.perf?.[discKey] || 0)) : 0;
  const disc = DISC_MAX * mastery;
  const mul = 1 - disc;
  const cost = Math.round(base * COIN_K * (COIN_ERA[era] ?? COIN_ERA[6]) * mul);
  const yk = ERA_YEN[era] ?? ERA_YEN[6];
  const yen = yk > 0 ? roundYen(base * YEN_K * yk * mul) : 0;
  return { cost, yen, disc, discKey: discKey || null };
}
export function dailyMaint(G, maint = G.maint) {
  // 1.15.0 指令所とマイクロ波の回線を足し、指令所の段 2 でつながった水力を −30%（ctrlMaintBase）
  const assets = [...G.plants, ...G.lines, ...G.subs, ...(G.convs || []), ...(G.fcs || []), ...(G.hvdcs || []), ...(G.labs || []), ...Object.values(G.bus || {})].reduce((a, x) => a + (x.cost || 0), 0) + ctrlMaintBase(G);
  return yenValue(assets) * MAINT_RATE * (maint === 'defer' ? 0.5 : 1);
}
export const repairCost = (x) => yenValue(x?.cost || 0) * REPAIR_RATE;
// 1.14.1 海底ケーブルの損傷（cableCut）：1日あたり・ケーブル 1 km あたり 0.008 / YEAR_DAYS（埋設と外装で半分）。修理費はケーブル部分の費用に対して
export const CABLE_CUT_RATE = 0.008 / YEAR_DAYS;
export const CABLE_CUT_DAYS = 30;
export const CABLE_CUT_OK_DAYS = 20;
export function cableCutRate(dev, t = Infinity) {
  const km = dev?.cableKm || 0;
  if (!(km > 0)) return 0;
  const buried = t === Infinity ? !!dev.opts?.bury : optOn(dev, 'bury', t);
  return km * CABLE_CUT_RATE * (buried ? LINE_OPTS.bury.k : 1);
}
export function cablePartBase(dev, isHvdc = false) {
  const km = dev?.cableKm || 0;
  if (!(km > 0)) return 0;
  const perKm = isHvdc ? HVDC.lineCost * HVDC_CABLE_K : (LINES[dev.kind]?.cost || 0) * CABLE_K;
  return Math.round(perKm * km * (dev.proto ? 3 : 1));
}
export const cableRepairCost = (dev, isHvdc = false) => yenValue(cablePartBase(dev, isHvdc)) * REPAIR_RATE;
export const removeBack = (x) => yenValue(x?.cost || 0) * SELL_RATE;

// ---- 需要（設計 5章） ----
const H24 = (f) => Array.from({ length: 24 }, (_, h) => f(h));
export const LOADS = {
  lamp: { name: '電灯', rate: 30, era: 1, pf: 1, winter: 1.15, shape: H24((h) => (h >= 18 && h <= 22 ? 1 : h === 17 || h === 23 ? 0.6 : h <= 4 ? 0.15 : h === 5 ? 0.1 : 0)) },
  home: { name: '住宅', rate: 25, era: 2, pf: 1, winter: 1.15, shape: H24((h) => (h >= 18 && h <= 21 ? 1 : h === 6 || h === 7 ? 0.7 : h === 17 || h === 22 ? 0.6 : h >= 8 && h <= 16 ? 0.3 : 0.15)) },
  shop: { name: '町の動力', rate: 22, era: 2, pf: 1, winter: 1, shape: H24((h) => (h >= 10 && h <= 15 ? 1 : h === 9 || h === 16 ? 0.7 : h === 8 || h === 17 ? 0.4 : 0.1)) },
  factory: { name: '工場（動力）', rate: 18, era: 3, pf: 0.75, pfFixed: 0.95, winter: 1, shape: H24((h) => (h >= 8 && h <= 16 ? 1 : h === 7 || h === 17 ? 0.5 : 0.15)) },
  tram: { name: '電鉄', rate: 20, era: 2, pf: 1, winter: 1, shape: H24((h) => ((h >= 6 && h <= 8) || (h >= 16 && h <= 19) ? 1 : (h >= 9 && h <= 15) || (h >= 20 && h <= 22) ? 0.6 : h === 5 ? 0.3 : h === 23 ? 0.2 : 0)) }, // 1.10.4 朝夕の山は名古屋市電の急行運転（6:30〜8:30・16〜20時、S27）に合わせたゲームの値
  cool: { name: '冷房・家電', rate: 25, era: 6, pf: 1, winter: 1, season: [0.35, 1, 0.45, 0.25], shape: H24((h) => (h >= 13 && h <= 16 ? 1 : h === 11 || h === 12 || h === 17 ? 0.8 : h === 9 || h === 10 || (h >= 18 && h <= 21) ? 0.55 : h === 7 || h === 8 || h === 22 || h === 23 ? 0.35 : 0.2)) }, // 1.12.0 昼の冷房と夜のテレビなど
};
// 1.41.0 電圧の決まり（G.acRules）のときだけ使う需要の力率（ゲームの値。factory は進相コンデンサ・インバータで LOADS.factory.pfFixed = 0.95）
export const LOADS_PF_AC = { lamp: 1, home: 0.95, shop: 0.85, factory: 0.75, tram: 0.9, cool: 0.85 };
const LOAD_MIX = { 1: { lamp: 1 }, 2: { lamp: 4, home: 3, shop: 3 }, 3: { lamp: 2, home: 3, shop: 2, factory: 3 }, 4: { lamp: 2, home: 3, shop: 2, factory: 3 } };
LOAD_MIX[5] = LOAD_MIX[4]; // 1.10.0 戦後復興は昭和前期と同じ
LOAD_MIX[6] = LOAD_MIX[5]; // 1.12.0 高度成長：cool の重みはレベルで増やす（Lv20=1、+0.5/Lv、Lv26以降=4）
export const coolMixWeight = (level = 20) => Math.min(4, Math.max(1, 1 + (Math.max(20, level) - 20) * 0.5));
export function loadMix(era, level = 20) {
  const e = Math.min(Math.max(era || 1, 1), 6);
  const base = LOAD_MIX[e];
  return e >= 6 ? { ...base, cool: coolMixWeight(level) } : base;
}
export const peakHour = (type) => LOADS[type].shape.indexOf(Math.max(...LOADS[type].shape));
export const tanOf = (pf) => Math.sqrt(1 / (pf * pf) - 1);

// 需要の上限 D_max（kW）：学習で決まる。お金では増えない
export function dmaxKw(level, mastered) {
  return 30 * Math.pow(1.4, level - 1) * (1 + mastered / 100);
}
// 1.10.0 / 1.10.2 / 1.11.0 需要の時代の倍率：D_max × ERA_K[時代]。明治 1、大正 10、昭和前期 12、戦後復興 24、高度成長 24
export const ERA_K = { 1: 1, 2: 1, 3: 10, 4: 12, 5: 24, 6: 24, 7: 24 };
export const eraK = (era) => ERA_K[era] ?? 1;
export const dmaxOf = (level, mastered, era = eraOf(level)) => dmaxKw(level, mastered) * eraK(era);
// 1.25.0 系統ごとの時代で計算する需要の上限 D_max（古いテストの固定 dmax 指定も壊さない）
export function gridDmax(G, lc) {
  if (!lc) return dmaxOf(1, 0, G?.era || 1);
  const std = dmaxOf(lc.level, lc.mastered, lc.era);
  const kwOnly = dmaxKw(lc.level, lc.mastered);
  if (lc.dmax != null && Math.abs(lc.dmax - std) > 1e-6 && Math.abs(lc.dmax - kwOnly) > 1e-6) return lc.dmax;
  return dmaxOf(lc.level, lc.mastered, G?.era || lc.era || 1);
}

// ---- 学習との結びつき（設計 6章） ----
// GATES：建設できる＝どれかの単元で1問正解。PERF：性能の単元（科目ごとの定着の割合の平均の最大。これまでの最大値）
// 1.7.4：ここに書くのは 1.7.3 までの分だけ。あとから足す科目の単元は、科目定義.json の単元の grid に書く（gridTables）
export const GATES = {
  dc: ['denken3-riron-U03', 'circuit-b-U09'],
  gen: ['circuit-b-U01', 'circuit-b-U02', 'circuit-b-U03', 'denken3-riron-U05'],
  tr: ['circuit-b-U14', 'denken3-denryoku-U05'],
  coal: ['denken3-denryoku-U02', 'denken2-denryoku-U02'],
  hydro: ['denken3-denryoku-U01', 'denken2-denryoku-U01'],
  line: ['denken3-denryoku-U06', 'denken2-denryoku-U06'],
  dist: ['denken3-denryoku-U07'],
  freq: ['power-system-U02', 'power-system-U03'],
  econ: ['power-system-U05'],
  prot: ['denken3-denryoku-U09'],
  insul: ['denken3-denryoku-U10', 'denken3-denryoku-U06'],
  pf: ['circuit-b-U11'],
  rel: ['power-system-U12'],
  hzConv: ['circuit-b-U13', 'power-system-U03'], // 1.10.0 周波数をそろえる工事（三相の回転磁界＝モータの回転は周波数で決まる／周波数と系統定数）
  conv: ['denken3-kikai-U05', 'denken2-kikai-U05', 'denken3-kikai-U03', 'electronic-c-U14'], // 1.10.4 電鉄用の変換所（パワエレ・同期機・整流）
  nuclear: ['generation-U08', 'generation-U09', 'denken3-denryoku-U03', 'denken2-denryoku-U03'], // 1.12.0 原子力
  pumped: ['generation-U04', 'denken3-denryoku-U04', 'denken2-denryoku-U04'], // 1.12.0 揚水発電
  dualHz: ['generation-U01', 'denken3-kikai-U03', 'denken2-kikai-U03'], // 1.13.0 両サイクル発電所
  fc: ['transmission-1-U11', 'transmission-1-U12', 'denken3-kikai-U05', 'denken2-kikai-U05'], // 1.13.0 周波数変換所 FC
  cable: ['transmission-1-U03', 'transmission-1-U04', 'denken2-denryoku-U07', 'denken3-denryoku-U07'], // 1.14.0 交流の海底ケーブル
  reactor: ['transmission-1-U07', 'denken2-denryoku-U05', 'power-system-U07'], // 1.14.0 分路リアクトル
  // 1.15.0 給電指令所と保安通信（afc は 1 問定着で開く）
  ctrl: ['power-system-U01', 'power-system-U02'],
  comm: ['telecom-1-U01', 'telecom-1-U05', 'rikugi1-a-U01'],
  tele: ['telecom-1-U02', 'telecom-1-U11', 'digital-U01'],
  afc: ['power-system-U02', 'power-system-U04', 'control-1-U07', 'control-1-U08'],
  micro: ['telecom-1-U03', 'telecom-1-U04', 'rikugi1-a-U03'],
  hydroTh: ['power-system-U06'], // 1.15.2 水火力協調
  cdt: ['telecom-1-U08', 'telecom-1-U09'], // 1.15.3 総合自動給電（1問定着）
  uc: ['power-system-U06'], // 1.15.3 起動停止計画の腕試し（1問正解）
  vector: ['machinery-2-U05', 'machinery-2-U07', 'machinery-2-U08'], // 1.34.0 研究「ベクトル制御」（1問正解）
  cycle: ['generation-U05', 'generation-U06'], // 1.36.0 火力の改造の研究（再生・再熱・超臨界圧・燃料の転換。1問正解）
  genCool: ['generation-U07'], // 1.36.0 研究「発電機の水素冷却」（1問正解）
  loop: ['transmission-1-U08', 'power-system-U04', 'denken2-denryoku-U08'], // 1.37.0 送電線の輪（1問正解）
  stab: ['transmission-1-U09', 'transmission-1-U10'], // 1.64.0 直列コンデンサ（1問正解）
  sps: ['power-system-U14'], // 1.37.0 研究「事故波及防止リレー」（1問正解）
  var: ['transmission-1-U07', 'power-system-U07', 'power-system-U08', 'denken2-denryoku-U05', 'machinery-1-U08'], // 1.41.0 調相（電力用コンデンサ・分路リアクトル・同期調相機）
  tap: ['transmission-1-U07'], // 1.41.0 タップ（変電所の送り出し電圧）
  vqc: ['power-system-U08'], // 1.43.0 指令所 段 6（VQC：電圧・無効電力制御）
  turbine: ['generation-U03', 'generation-U04'], // 1.48.0 水車の研究
  pv: ['generation-U10', 'denken3-denryoku-U04', 'denken2-denryoku-U04', 'denken3-kikai-U05'], // 1.54.0 太陽光とパワーコンディショナ
  wind: ['generation-U10', 'denken3-denryoku-U04', 'denken2-denryoku-U04'], // 1.54.0 風力
  bess: ['generation-U11', 'denken3-denryoku-U04', 'denken2-denryoku-U04', 'denken3-kikai-U08'], // 1.56.0 蓄電池
  cc: ['generation-U07', 'denken3-denryoku-U02', 'denken2-denryoku-U02'], // 1.69.0 コンバインドサイクル
  geo: ['generation-U10', 'denken3-denryoku-U04', 'denken2-denryoku-U04'], // 1.72.0 地熱
  bio: ['generation-U10', 'denken3-denryoku-U04', 'denken2-denryoku-U04'], // 1.85.0 バイオマス
};
export const PERF = {
  dc: ['denken3-riron-U03'],
  gen: ['circuit-b-U13', 'power-system-U03'],
  tr: ['denken3-denryoku-U05', 'denken2-denryoku-U05'],
  coal: ['denken3-denryoku-U02', 'denken2-denryoku-U02'],
  hydro: ['denken3-denryoku-U01', 'denken2-denryoku-U01'],
  line: ['denken3-denryoku-U06', 'power-system-U07'],
  dist: ['denken3-denryoku-U07'],
  freq: ['power-system-U02', 'power-system-U03', 'power-system-U04', 'control-1-U08'],
  econ: ['power-system-U05', 'power-system-U06'],
  prot: ['denken3-denryoku-U09', 'denken2-denryoku-U09'],
  insul: ['denken3-denryoku-U10'],
  pf: ['circuit-b-U11', 'denken3-riron-U04'],
  rel: ['power-system-U12', 'power-system-U13', 'power-system-U14'],
  conv: ['denken3-kikai-U05', 'denken2-kikai-U05', 'electronic-c-U14'], // 1.10.4 電鉄用の変換所
  nuclear: ['generation-U08', 'generation-U09', 'denken3-denryoku-U03', 'denken2-denryoku-U03'], // 1.12.0 原子力
  pumped: ['generation-U04', 'denken3-denryoku-U04', 'denken2-denryoku-U04'], // 1.12.0 揚水発電
  fc: ['transmission-1-U11', 'transmission-1-U12', 'power-system-U14'], // 1.13.0 周波数変換所 FC
  cable: ['transmission-1-U03', 'transmission-1-U04', 'transmission-1-U05'], // 1.14.0 海底ケーブル
  hvdc: ['transmission-1-U11', 'transmission-1-U12'], // 1.14.0 直流送電
  micro: ['telecom-1-U03', 'telecom-1-U04', 'telecom-1-U05', 'rikugi1-a-U01', 'rikugi1-a-U03'], // 1.15.0 マイクロ波（フェージングの起きにくさ）
  cdt: ['telecom-1-U08', 'telecom-1-U09'], // 1.15.3 符号の誤りの起きにくさ
  var: ['transmission-1-U07', 'power-system-U07', 'power-system-U08', 'denken2-denryoku-U05', 'machinery-1-U08'], // 1.41.0 調相（同期調相機の損失・コンデンサとリアクトルの値段）
  vqc: ['power-system-U08'], // 1.43.0 VQC の待ち時間（2時間 → 1時間）
  pv: ['generation-U10', 'denken3-denryoku-U04', 'denken2-denryoku-U04', 'denken3-kikai-U05'], // 1.54.0 建設費の値引きと工期
  wind: ['generation-U10', 'denken3-denryoku-U04', 'denken2-denryoku-U04'],
  bess: ['generation-U11', 'denken3-denryoku-U04', 'denken2-denryoku-U04', 'denken3-kikai-U08'],
  geo: ['generation-U10', 'denken3-denryoku-U04', 'denken2-denryoku-U04'], // 1.72.0 建設費の値引きと工期
};
export const GATE_NAMES = { bio: 'バイオマス発電', geo: '地熱発電', cc: 'コンバインドサイクル発電', stab: '安定度', pv: '太陽光発電', wind: '風力発電', bess: '電力貯蔵（蓄電池）', dc: '直流の配電・発電所', gen: '交流発電機（三相）', tr: '変圧器・変電所', coal: '火力（石炭・重油・LNG）', hydro: '水力', nuclear: '原子力', pumped: '揚水発電', line: '送電線', dist: '配電（3.3 kV）', freq: '周波数・ガバナ・予備力', econ: '給電の優先順位', prot: '保護', insul: 'がいし・架空地線・相間スペーサ', pf: '進相コンデンサ', rel: '信頼度', hzConv: '周波数をそろえる工事', conv: '電鉄用の変換所', dualHz: '両サイクル（50/60 Hz）', fc: '周波数変換所', cable: '海底ケーブル', reactor: '分路リアクトル', hvdc: '直流送電（交直変換所）', ctrl: '給電指令所', comm: '電力線搬送', tele: '遠方監視制御', afc: 'AFC（自動周波数調整）', micro: 'マイクロ波の回線', hydroTh: '水火力協調', cdt: '総合自動給電', uc: '起動停止計画', vector: 'ベクトル制御', cycle: '熱サイクル', genCool: '発電機の冷却', loop: '送電線の輪（単位法・ループ潮流）', sps: '事故波及と信頼度制御', var: '調相', tap: 'タップ（電圧調整）', vqc: 'VQC（電圧・無効電力制御）', turbine: '水車' };
// 設計図（大型・特殊）：その単元の試験レベルに正解、または関係する外部試験の科目で取れる点が満点の3割以上
export const BLUEPRINTS = {
  bigCoal: { name: '大型の石炭火力', units: ['denken2-denryoku-U02'] },
  bigOil: { name: '大型の重油火力（32.5万 kW 以上）', units: ['denken2-denryoku-U02'] }, // 1.11.0
  bigLng: { name: '大型の LNG 火力（100万 kW）', units: ['denken2-denryoku-U02'] }, // 1.12.0
  bigNuc: { name: '大型の原子力（56万 kW）', units: ['denken2-denryoku-U03'] }, // 1.12.0
  pond50: { name: '調整池式 50 MW', units: ['denken2-denryoku-U01'] },
  dam350: { name: '大きなダム（35万 kW）', units: ['denken2-denryoku-U01'] }, // 1.11.0
  bigPump: { name: '大型の揚水（120万 kW）', units: ['denken2-denryoku-U04'] }, // 1.12.0
  line154: { name: '送電線 154 kV', units: ['denken2-denryoku-U06'] },
  petersen: { name: '消弧リアクトル', units: ['denken2-denryoku-U09'] },
  line275: { name: '送電線 275 kV（超高圧）', units: ['denken2-denryoku-U06'] }, // 1.10.0
  line500: { name: '送電線 500 kV（超高圧）', units: ['denken2-denryoku-U06'] }, // 1.11.0
  hvdc: { name: '直流送電（交直変換所）', units: ['transmission-1-U11', 'transmission-1-U12', 'denken2-denryoku-U06'] }, // 1.14.0
};

// 1.7.4 単元と施設の対応表：上の表（GATES・PERF・BLUEPRINTS。古い問題データでも今までどおり動くように残す）に、
// 問題データの単元の grid（科目定義.json の単元に書き、md2json で書き出す）を足す。
// 単元の grid の形：{ gate: ['coal', 'hydro'], perf: ['coal'], blueprint: ['bigCoal'] }（キーは GATES・PERF・BLUEPRINTS のキー。知らないキーは無視）
// 戻り値：{ gate: { キー: [単元] }, perf: {…}, blueprint: {…} }。設計図の「外部試験の点で開く」は上の表の単元の科目だけ（今のまま）
const TABLES = new WeakMap();
const NO_DATA = {};
export function gridTables(data) {
  const key = data || NO_DATA;
  if (TABLES.has(key)) return TABLES.get(key);
  const T = {
    gate: Object.fromEntries(Object.entries(GATES).map(([k, v]) => [k, [...v]])),
    perf: Object.fromEntries(Object.entries(PERF).map(([k, v]) => [k, [...v]])),
    blueprint: Object.fromEntries(Object.entries(BLUEPRINTS).map(([k, b]) => [k, [...b.units]])),
  };
  for (const s of data?.subjects || []) {
    for (const u of s.units || []) {
      for (const [kind, keys] of Object.entries(u.grid || {})) {
        const tab = T[kind];
        if (!tab || !Array.isArray(keys)) continue;
        for (const k of keys) if (tab[k] && !tab[k].includes(u.unitId)) tab[k].push(u.unitId);
      }
    }
  }
  TABLES.set(key, T);
  return T;
}
export const subjectOfUnit = (u) => u.replace(/-U\d+$/, '');
// 性能（1.7.4）：単元ごとの定着の割合（これまでの最大値）を、科目ごとに平均し、そのうちいちばん高い値。
// 問題のない単元は 0。どれか1つの科目で定着させれば上がり、新しい科目の単元を足しても伸びにくくならない
export function perfOf(units, best) {
  const by = new Map();
  for (const u of units) {
    const s = subjectOfUnit(u);
    if (!by.has(s)) by.set(s, []);
    by.get(s).push(best.get(u) || 0);
  }
  let p = 0;
  for (const v of by.values()) p = Math.max(p, v.reduce((a, b) => a + b, 0) / v.length);
  return p;
}

// 学習の状況（レベル・時代・需要の上限・建設できるか・性能・設計図）。saved：性能の「これまでの最大値」（保存してある分）
export function learning(logs, data, saved = {}, achOpts = null) {
  const T = gridTables(data);
  const active = L.activeQuestions(data);
  const unitsOf = (q) => [q.unitId, ...(q.subUnitIds || [])];
  const correct = L.correctIdSet(logs);
  const unitCorrect = new Set();
  const examCorrect = new Set();
  const unitTotal = new Map();
  const qUnit = new Map();
  const qUnits = new Map();
  for (const q of active) {
    unitTotal.set(q.unitId, (unitTotal.get(q.unitId) || 0) + 1);
    qUnit.set(q.questionId, q.unitId);
    qUnits.set(q.questionId, unitsOf(q));
    if (!correct.has(q.questionId)) continue;
    for (const u of unitsOf(q)) {
      unitCorrect.add(u);
      if (q.level === '試験') examCorrect.add(u);
    }
  }
  // 性能：単元ごとの定着の割合の、これまでの最大値（記録を古い順にたどる）
  // 1.10.1 gateM：これまでに一度でも、関係する単元のどれかで定着した問題があれば開く（忘れて定着が外れても閉じない）
  const cur = new Map();
  const best = new Map();
  const unitMastered = new Set();
  let mastered = 0;
  const prog = L.questionProgress(logs, (l, p) => {
    const u = qUnit.get(l.questionId);
    if (!u) return;
    if (!cur.has(u)) cur.set(u, new Set());
    const set = cur.get(u);
    if (p.mastered) {
      set.add(l.questionId);
      for (const xu of qUnits.get(l.questionId) || []) unitMastered.add(xu);
    } else set.delete(l.questionId);
    best.set(u, Math.max(best.get(u) || 0, set.size / unitTotal.get(u)));
  });
  for (const q of active) if (prog.get(q.questionId)?.mastered) mastered++;
  const perf = {};
  for (const [k, units] of Object.entries(T.perf)) perf[k] = Math.max(saved[k] || 0, perfOf(units, best));
  const gate = {};
  const gateM = {};
  for (const [k, units] of Object.entries(T.gate)) {
    gate[k] = units.some((u) => unitCorrect.has(u));
    gateM[k] = units.some((u) => unitMastered.has(u));
  }
  // 設計図：外部試験の点（その単元の科目の問題が属する年度・科目のどれかで3割以上）
  const scores = new Map(L.examScores(data, logs).map((r) => [r.key, r]));
  const blueprint = {};
  for (const [k, b] of Object.entries(BLUEPRINTS)) {
    const subjects = new Set(b.units.map((u) => u.replace(/-U\d+$/, '')));
    const papers = new Set(active.filter((q) => q.examItem && subjects.has(q.subjectId)).map((q) => L.paperKey(q.examItem)));
    blueprint[k] = T.blueprint[k].some((u) => examCorrect.has(u)) || [...papers].some((key) => scores.get(key) && scores.get(key).got >= 0.3 * scores.get(key).full);
  }
  const level = L.levelInfo(L.coinTotals(L.coinEvents(logs, data, achOpts)).xp).level;
  const incidentQs = new Set(L.gameQuestions(data).map((q) => q.questionId));
  return { level, era: eraOf(level), mastered, dmax: dmaxOf(level, mastered), gate, gateM, perf, blueprint, incidentQs, tables: T };
}
// テストや仮の表示用：何も学習していない状態
export function blankLearning(over = {}) {
  const f = (o, v) => Object.fromEntries(Object.keys(o).map((k) => [k, v]));
  return { level: 1, era: 1, mastered: 0, dmax: dmaxKw(1, 0), gate: f(GATES, false), gateM: f(GATES, false), perf: f(PERF, 0), blueprint: f(BLUEPRINTS, false), incidentQs: new Set(), tables: gridTables(null), ...over };
}

// ---- 乱数（種つき。同じ状態から同じ結果になる） ----
export function rnd(G) {
  const a = (G.rng = (G.rng + 0x6d2b79f5) | 0);
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const gauss = (G) => Math.sqrt(-2 * Math.log(1 - rnd(G))) * Math.cos(2 * Math.PI * rnd(G));
export function pickWeighted(G, entries) {
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let r = rnd(G) * total;
  for (const [v, w] of entries) if ((r -= w) < 0) return v;
  return entries[entries.length - 1][0];
}

// ---- 島の地形（設計 12章）。km：距離の計算用、x・y：地図の上の位置（360×400） ----
// 町：era＝申し込みが届くようになる時代。tags＝その場所の危険（coast・snow・thunder）
const STANDARD = {
  name: '標準の島',
  desc: '山と川が北に、海岸が南と東に、雪の地域が北西にある',
  nodes: [
    { id: 'T1', town: true, name: '中央の町', km: [0, 0], x: 180, y: 262, era: 1, tags: [] },
    { id: 'T2', town: true, name: '港町', km: [1.5, -3.5], x: 214, y: 338, era: 1, tags: ['coast'] },
    { id: 'T3', town: true, name: '東浜', km: [11, 2], x: 306, y: 250, era: 2, tags: ['coast'] },
    { id: 'T4', town: true, name: '山のふもとの里', km: [-6, 22], x: 122, y: 172, era: 2, tags: ['thunder'] },
    { id: 'T5', town: true, name: '西の工場町', km: [-9, -3], x: 70, y: 292, era: 3, tags: [] },
    { id: 'T6', town: true, name: '雪国の町', km: [-40, 45], x: 46, y: 112, era: 3, tags: ['snow'] },
    { id: 'H1', name: '近くの川', km: [3, 14], x: 210, y: 180, hydro: 2000, tags: ['thunder'] },
    { id: 'H2', name: '山の渓谷', km: [10, 55], x: 246, y: 96, hydro: 20000, pond: true, tags: ['thunder'] },
    { id: 'H3', name: '奥山のダム地点', km: [-25, 110], x: 130, y: 44, hydro: 50000, pond: true, tags: ['thunder', 'snow'] },
    { id: 'C1', name: '港の埋立地', km: [4, -5], x: 272, y: 346, coal: true, tags: ['coast'] },
  ],
};
const scaleKm = (nodes, f) => nodes.map((n) => ({ ...n, km: f(n) }));
export const TERRAINS = {
  standard: STANDARD,
  mountain: {
    name: '山がちな島',
    desc: '水力の地点が近いが、雷が多く、海辺の町は遠い',
    nodes: scaleKm(STANDARD.nodes, (n) => (n.hydro ? n.km.map((v) => v * 0.6) : n.tags.includes('coast') ? n.km.map((v) => v * 1.8) : n.km)).map((n) => (n.town && !n.tags.includes('thunder') && n.id !== 'T1' ? { ...n, tags: [...n.tags, 'thunder'] } : n)),
  },
  coast: {
    name: '海辺の島',
    desc: '町が海沿いに集まり（塩害）、水力の地点は遠い',
    nodes: scaleKm(STANDARD.nodes, (n) => (n.hydro ? n.km.map((v) => v * 1.5) : n.km)).map((n) => (n.town && !n.tags.includes('coast') && n.id !== 'T4' && n.id !== 'T6' ? { ...n, tags: [...n.tags, 'coast'] } : n)),
  },
};
// 1.6.0 日本列島：実在の地名と史実の地点（app/js/japan.js。ツール/日本列島/ で作る）。地点は緯度・経度を持ち、距離は大円距離
// 古い島（標準・山がち・海辺）は、古い記録を読むためだけに残す（新しく始めるのは日本列島）
TERRAINS.japan = { name: '日本列島', desc: '実在の地名と史実の地点。始めた町のまわりから、時代とともに建てられる範囲が広がる', nodes: JAPAN_NODES, map: 'japan' };
export const OLD_TERRAINS = ['standard', 'mountain', 'coast'];
export const isJapan = (G) => G.terrain === 'japan';
export const nodesOf = (G) => (TERRAINS[G.terrain] || STANDARD).nodes;
const IDX = new Map();
export const nodeOf = (G, id) => {
  const key = G.terrain in TERRAINS ? G.terrain : 'standard';
  if (!IDX.has(key)) IDX.set(key, new Map(nodesOf(G).map((n) => [n.id, n])));
  return IDX.get(key).get(id);
};
// 2点の緯度・経度から大円距離（km）
const R_EARTH = 6371;
export function greatCircleKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function distKm(G, a, b) {
  const A = nodeOf(G, a), B = nodeOf(G, b);
  if (A.lat != null && B.lat != null) return Math.max(0.3, greatCircleKm(A.lat, A.lon, B.lat, B.lon));
  return Math.max(0.3, Math.hypot(A.km[0] - B.km[0], A.km[1] - B.km[1]));
}
// 始めた町（古い島は中央の町）
export const startId = (G) => G.start || (isJapan(G) ? J.TOKYO : 'T1');
// 地点が開く時代（1.6.0。日本列島はエリアごと・水力は史実の年まで）。古い島は今までどおり、どの地点にも最初から建てられる
export function openEra(G, n) {
  if (typeof n === 'string') n = nodeOf(G, n);
  if (!n) return 99;
  if (isJapan(G)) return J.nodeOpenEra(startId(G), n);
  return 1;
}
export const nodeOpen = (G, n) => openEra(G, n) <= G.era;
// 申し込みが届く町か（日本列島は開いている町。古い島は町の era）
export function townActive(G, n) {
  if (typeof n === 'string') n = nodeOf(G, n);
  return isJapan(G) ? nodeOpen(G, n) : (n.era || 1) <= G.era;
}
export const closedWhy = (G, n) => `${n.name}は、まだ開いていない（${ERAS[openEra(G, n) - 1]?.name || '先の時代'}から）`;
// ルート：まっすぐ（両端の地域の危険をすべて受ける）／回り道（距離 1.3 倍。雷と塩害を避ける。両端が雪なら雪は残る）
export function routeInfo(G, a, b, route) {
  const A = nodeOf(G, a), B = nodeOf(G, b);
  const d = distKm(G, a, b);
  const all = [...new Set([...A.tags, ...B.tags])];
  if (route === 'detour') return { km: d * 1.3, hazards: all.filter((h) => h === 'snow' && A.tags.includes('snow') && B.tags.includes('snow')) };
  return { km: d, hazards: all };
}

// ---- 最初の状態（設計 12章） ----
// terrain：'japan'（1.6.0 から新しく始めるのはこれ。start＝始める町）。古い島（standard など）はテストと古い記録のため
// 1.8.0 mode：'history'（史実モード。今までの本番の系統）／'free'（自由モード）
export function newGrid(seed = 1, nowMs = 0, { terrain = 'standard', start = null, islandNo = 1, perfMax = {}, past = [], mode = 'history' } = {}) {
  const home = terrain === 'japan' ? start || J.TOKYO : 'T1';
  const G = {
    v: 2, mode: mode === 'free' ? 'free' : 'history', islandNo, terrain, seed, rng: seed | 0,
    ...(terrain === 'japan' ? { start: home } : {}),
    t: 6, realAt: nowMs, era: 1, hz: null,
    yen: 10000, loanUntil: 0, debt: 0, bond: { items: [], left: 0 }, negHours: 0, rebuild: false,
    reserve: 0.1, fuelPlan: 'contract', maint: 'normal',
    fuel: initFuel(),
    priority: ['P1'], nextId: 2,
    plants: [{ id: 'P1', type: 'dcCoal', kw: 25, site: home, cost: 3000, proto: false, builtAt: 0, readyAt: 0, on: false, onAt: null, offAt: null, downUntil: 0, idle: false, store: 0, hold: 0, done: true }],
    lines: [], subs: [], convs: [], fcs: [], fcCtrl: {}, townSide: {}, hvdcs: [], hvdcCtrl: {}, // 1.10.4 電鉄用の変換所、1.13.0 FC・分割地点の町の側、1.14.0 直流送電
    ctrl: null, links: [], // 1.15.0 給電指令所・マイクロ波の回線
    tech: {}, eraTechs: { 1: [] }, labs: [], techRule125: true, // 1.25.0 技術の研究・研究所
    rd: { lv: {}, doing: [], done: 0, last: {}, lastTech: {} }, // 1.25.0 研究開発（配列）
    lamHist: [], edDays: 0, // 1.15.2 直近24時間の λ 履歴・M32 判定用
    ucPlan: null, ucBest: null, cdtFiveDays: 0, // 1.15.3 起動停止計画の腕試し・M33 判定用
    mach: { asks: [], models: [], done: 0, byTown: {}, trainByTown: {}, lightByTown: {}, driveByTown: {}, expired: [], standard: null }, // 1.18.0〜1.19.0 工場の相談と型番
    dr: { towns: {}, stat: {}, log: [] }, // 1.28.0 需給調整契約
    loads: [{ id: 'L1', town: home, type: 'lamp', kw: 20, cap: false }],
    apps: [], appRule121: true, rep: {}, black: {}, tramDown: {}, tramStep: 0, tramDone: [], // 1.10.4 架線事故停止・史実の電鉄順
    events: [], incidents: [], reports: [], cool: {}, buffs: {},
    perfMax: { ...perfMax },
    hist: [], last: null, lossRatio: 0.03,
    fqLog: [], // 1.20.0 負荷遮断・全域停電・発電機故障の瞬間再現用ログ（新しい順、最大20件・168時間）
    acc: newAcc(), yr: newYear(0, 20), years: [], best: null, past,
    litTowns: {}, freshLit: [], // 1.10.3 初めて電気が届いた町
    econCur: newEconDay(), econDays: [], deficitAlerted: false, deficitAlertAt: null,
    runChg: {}, failLog: [], // 1.24.0 運転パネルの変更後結果・故障の損の目安用ログ
    haulNotice: true, // 1.10.1 新しく始める系統には移行の報告書を出さない
    eraKNotice: true, // 1.10.2 新しく始める系統には移行の報告書を出さない
    acRules: true, // 1.41.2 電圧の決まり（新しく始める系統は猶予なし）
  };
  if (G.era >= 6 && G.era6Year == null) G.era6Year = yearOf(G.t);
  return G;
}
// 日本列島で新しく始める（1.6.0）
export const newJapan = (seed, nowMs, start = J.TOKYO, o = {}) => newGrid(seed, nowMs, { ...o, terrain: 'japan', start });
// 古い記録を今の形に直す（読み込んだとき）。1.6.0：周波数は系統ごと → 島の周波数（G.hz）を交流の発電機に配る
// 古い島では G.hz を島の決まりとして残す（まだ周波数のない網に建てるときも、その周波数になる）
export function upgrade(G, lc = null) {
  if (!G) return G;
  if ((G.v || 1) < 2) {
    for (const p of G.plants || []) if (PLANTS[p.type]?.ac && p.type !== 'pv' && p.type !== 'wind' && p.type !== 'owind' && p.type !== 'bess' && !p.hz && G.hz) p.hz = G.hz;
    G.v = 2;
  }
  if (G.mode !== 'free') G.mode = 'history'; // 1.8.0：mode のない古い保存データは史実モード
  // 1.41.2 電圧の決まりを本番にも入れる。1.41.1 までの保存（acRules なし）は、開いた時からゲームの 30 日は影響を効かせない（猶予）
  if (G.acRules === undefined) {
    G.acRules = true;
    G.acGraceUntil = (G.t || 0) + AC_GRACE_H;
  }
  if (G.debt == null) G.debt = 0; // 1.10.2 借入れの残り
  // 1.16.0 社債の残り（古い保存データは空にする）
  if (!G.bond || typeof G.bond !== 'object') G.bond = { items: [], left: 0 };
  if (!Array.isArray(G.bond.items)) G.bond.items = [];
  G.bond.left = G.bond.items.reduce((a, b) => a + Math.max(0, b?.left || 0), 0);
  // 1.10.1：石炭の運び代を入れたあと、既存の日本列島の系統を最初に開いたとき報告書を1つ（すでに建てた石炭火力にも効く）
  if (G.terrain === 'japan' && !G.haulNotice) {
    G.haulNotice = true;
    addReport(G, { title: '石炭の運び代を入れた', what: '石炭の運び代を入れた：炭田のそば ×0.70、海沿い ×0.95 まで、内陸は遠いほど高い（最大 ×1.4）。すでに建てた石炭火力にも効く。', units: ['power-system-U05', 'power-system-U06'] });
  }
  // 1.10.2：すでに大正・昭和前期・戦後復興にいる系統は、最初に開いたときに D_max が上がる報告書を1つ
  if (!G.eraKNotice) {
    G.eraKNotice = true;
    if ((G.era || 1) >= 3) {
      addReport(G, { title: '時代の需要の伸びを入れた', what: '時代の需要の伸びを入れた：大正 ×10、昭和前期 ×12、戦後復興 ×24（この時代の町は、電気の使い方が大きく伸びた）。', units: [] });
    }
  }
  // 1.10.3：古い保存データで litTowns がなければ、すでに電気が届いている町を記録して誤爆を防ぐ
  if (!G.litTowns) {
    G.litTowns = {};
    for (const [nid, st] of Object.entries(G.last?.towns || {})) if (st.r > 1e-6 && st.d > 1e-6) G.litTowns[nid] = G.t;
    if (!Object.keys(G.litTowns).length) for (const l of G.loads || []) G.litTowns[l.town] = G.t;
  }
  if (!Array.isArray(G.freshLit)) G.freshLit = [];
  if (!Array.isArray(G.convs)) G.convs = []; // 1.10.4 電鉄用の変換所
  if (!Array.isArray(G.fcs)) G.fcs = []; // 1.13.0 周波数変換所 FC
  if (!G.fcCtrl || typeof G.fcCtrl !== 'object') G.fcCtrl = {};
  if (!G.townSide || typeof G.townSide !== 'object') G.townSide = {};
  if (!Array.isArray(G.hvdcs)) G.hvdcs = []; // 1.14.0 直流の線と交直変換所
  if (!G.hvdcCtrl || typeof G.hvdcCtrl !== 'object') G.hvdcCtrl = {};
  // 1.15.0 給電指令所・マイクロ波の回線（古い保存は null・空で始まる）。ミッション M29〜M31 の日数（carrierLinkDays・microLinkDays・afcStreak）はないとき 0 として読む
  if (G.ctrl === undefined || (G.ctrl && typeof G.ctrl !== 'object')) G.ctrl = null;
  if (!Array.isArray(G.links)) G.links = [];
  // 1.15.2 経済負荷配分・水火力協調 / 1.15.3 総合自動給電・起動停止計画
  if (G.ctrl) {
    if (G.ctrl.dispatch !== 'econ') G.ctrl.dispatch = 'prio';
    if (typeof G.ctrl.hydroCo !== 'boolean') G.ctrl.hydroCo = false;
    if (G.ctrl.gamma === undefined) G.ctrl.gamma = null;
    if (typeof G.ctrl.gammaAuto !== 'boolean') G.ctrl.gammaAuto = true;
    if (G.ctrl.gammaAutoVal === undefined) G.ctrl.gammaAutoVal = null;
  }
  if (!Array.isArray(G.lamHist)) G.lamHist = [];
  if (!Array.isArray(G.fqLog)) G.fqLog = [];
  if (G.edDays == null) G.edDays = 0;
  if (G.ucPlan === undefined) G.ucPlan = null;
  if (G.ucBest === undefined) G.ucBest = null;
  if (G.cdtFiveDays == null) G.cdtFiveDays = 0;
  // 1.18.0〜1.19.0 工場の相談と型番・寿命（古い保存データは空で始め、今ある工場はいっせいに入れ替わらないよう散らす）
  if (!G.mach || typeof G.mach !== 'object') G.mach = {};
  if (!Array.isArray(G.mach.asks)) G.mach.asks = [];
  if (!Array.isArray(G.mach.models)) G.mach.models = [];
  if (typeof G.mach.done !== 'number') G.mach.done = 0;
  if (!G.mach.byTown || typeof G.mach.byTown !== 'object') G.mach.byTown = {};
  if (!Array.isArray(G.mach.expired)) G.mach.expired = [];
  if (typeof G.mach.standard !== 'string') G.mach.standard = null;
  if (!G.mach.trainByTown || typeof G.mach.trainByTown !== 'object') G.mach.trainByTown = {}; // 1.29.0 電鉄に納めた数
  if (!G.mach.lightByTown || typeof G.mach.lightByTown !== 'object') G.mach.lightByTown = {}; // 1.32.0 照明を納めた数
  if (!G.mach.driveByTown || typeof G.mach.driveByTown !== 'object') G.mach.driveByTown = {}; // 1.34.0 抄紙機の駆動を納めた数
  // 1.28.0 需給調整契約（古い保存データは契約なしで始める）
  if (!G.dr || typeof G.dr !== 'object') G.dr = {};
  if (!G.dr.towns || typeof G.dr.towns !== 'object') G.dr.towns = {};
  if (!G.dr.stat || typeof G.dr.stat !== 'object') G.dr.stat = {};
  if (!Array.isArray(G.dr.log)) G.dr.log = [];
  const lifeH = 5 * YEAR_DAYS * 24;
  const lifeRnd = (ld, salt) => {
    let h = ((G.rng || 1) ^ ((G.t || 0) * 2654435761) ^ (salt * 1597334677)) | 0;
    const s = `${ld.id || ''}:${ld.town || ''}`;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 2246822519) | 0;
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (const ld of G.loads || []) {
    if (ld.type !== 'factory') continue;
    if (ld.machAt == null || ld.machNext == null) {
      ld.machAt = (G.t || 0) - Math.round(lifeH * lifeRnd(ld, 2));
      ld.machNext = ld.machAt + Math.round(lifeH * (0.8 + 0.4 * lifeRnd(ld, 1)));
    }
  }
  for (const p of G.plants || []) {
    if (p.offAt === undefined) p.offAt = null;
    if (p.type === 'pond' || p.type === 'dam') {
      if (p.spill == null) p.spill = 0;
      if (p.store0 == null) p.store0 = p.store || 0;
    }
    if (isHydroType(p.type) && !turbineAllowed(p.type, p.turb)) {
      p.turb = defaultTurbine(p.type, nodeOf(G, p.site));
    }
  }
  if (G.econCur) {
    for (const k of ['pump', 'pumpedGen', 'edSave', 'hydroSave', 'spill', 'thMax', 'thMax0', 'startCost', 'starts', 'ucSave', 'ucKept']) {
      if (G.econCur[k] == null) G.econCur[k] = 0;
    }
  }
  for (const l of G.lines || []) {
    if (!Array.isArray(l.cDown)) l.cDown = []; // 1.14.1 回線ごとの停止
    if (l.cableKm > 0 && Array.isArray(l.hazards) && !l.hazards.includes('anchor')) l.hazards.push('anchor');
  }
  for (const h of G.hvdcs || []) {
    if (!h.opts || typeof h.opts !== 'object') h.opts = {}; // 1.14.1 直流線の対策
    if (!h.optAt || typeof h.optAt !== 'object') h.optAt = {};
  }
  if (!G.tramDown) G.tramDown = {};
  if (!Array.isArray(G.tramDone)) G.tramDone = Array.from({ length: G.tramStep || 0 }, (_, i) => i);
  if (G.tramStep == null) G.tramStep = G.tramDone.length;
  // 1.11.0 燃料を種類ごとに（古い保存データの G.fuel を coal に移す。報告書は要らない）
  if (!G.fuel || typeof G.fuel.coal !== 'object') {
    const old = G.fuel;
    G.fuel = initFuel();
    if (old && typeof old.contract === 'number') {
      const sp = old.spot ?? old.contract * 0.85;
      G.fuel.coal = { base: old.base ?? FUELS.coal.base, contract: old.contract, spot: sp, hist: [Math.round(sp * 1000) / 1000] };
    }
  } else {
    for (const [k, F] of Object.entries(FUELS)) {
      if (!G.fuel[k]) {
        const sp = F.base * 0.85;
        G.fuel[k] = { base: F.base, contract: F.base, spot: sp, hist: [Math.round(sp * 1000) / 1000] };
      } else if (!Array.isArray(G.fuel[k].hist) || !G.fuel[k].hist.length) {
        const sp = G.fuel[k].spot ?? F.base * 0.85;
        G.fuel[k].hist = [Math.round(sp * 1000) / 1000];
      }
    }
  }
  if (!G.runChg || typeof G.runChg !== 'object') G.runChg = {};
  if (!Array.isArray(G.failLog)) G.failLog = [];
  if (G.era >= 6 && G.era6Year == null) G.era6Year = yearOf(G.t);
  migrateApps121(G, lc);
  migrateTech125(G);
  return G;
}
// ---- 1.8.0 史実モードと自由モード ----
export const MODES = { history: { name: '史実モード', tag: '史実' }, free: { name: '自由モード', tag: '自由' } };
export const modeOf = (G) => (G?.mode === 'free' ? 'free' : 'history');
// 性能の上乗せの「これまでの最大値」を両モードで共通にする：2つの大きいほう（下がらない）
export function maxPerf(a = {}, b = {}) {
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) out[k] = Math.max(out[k] || 0, v || 0);
  return out;
}
export const newAcc = () => ({ hours: 0, rev: 0, fuel: 0, maint: 0, repair: 0, loan: 0, unserved: 0, shedH: 0, blackH: 0, badH: 0, fails: 0, apps: 0, notes: [] });
export const newYear = (idx, startAcc = 0, era = 1) => ({
  idx,
  era0: era,
  profit: 0,
  unserved: 0,
  okH: 0,
  hours: 0,
  served: 0,
  maxD: 0,
  capAtMax: 0,
  seasonMaxD: [0, 0, 0, 0],
  summerBadH: 0,
  built: 0,
  incTotal: 0,
  incOk: 0,
  litNew: 0,
  blackH: 0,
  shedH: 0,
  blackN: 0,
  shedN: 0,
  spsN: 0,
  spsH: 0,
  outKw: 0,
  outKwH: 0,
  townOut: {},
  fH: 0,
  f01: 0,
  f02: 0,
  fMin: null,
  fMax: null,
  fStepSum: 0,
  fStepN: 0,
  fStepMax: 0,
  vOverH: 0,
  vColH: 0,
  genKwh: 0,
  lossKwh: 0,
  wasteKwh: 0,
  fuel: 0,
  dBase: startAcc > 0 ? startAcc : 0,
  dBins: new Array(101).fill(0),
  startAcc,
  gen: { coal: 0, oil: 0, lng: 0, nuclear: 0, hydro: 0, pumped: 0 }, // 1.54.0 pv・wind は発電したときに足す
  fcHelpCount: 0,
  fcHelpKwh: 0,
  hvdcHelpCount: 0,
  hvdcHelpKwh: 0,
  dualH: {},
  machReplaced: 0,
  machByModel: {},
});
// 1.45.0 1年のリザルト画面・通算表で並べる日本の実績（出典で確かめた値だけ。明治〜戦後復興は全国統計なし）
export const JP_RELIABILITY_REF = {
  era6: {
    label: '高度成長',
    outageText: '1966年度 4.85 回・701 分（全国統計の始まり）／1972年度 1.57 回・221 分（9電力計）',
    outageShort: '4.85 回・701 分（1966）→ 1.57 回・221 分（1972）',
    outageSource: '電気事業連合会『FEPC INFOBASE 2025』b-12（出典：送配電網協議会）',
    freqText: '1962年7月 北海道電力試験：AFC 平常時 50±0.1 c/s 以内、30 MW 急変時 ±0.3 c/s ほど',
    freqSource: '小林富治ほか『日立評論』第45巻第3号（1963年3月）',
  },
  modern: {
    label: '2024年度 全国',
    outageText: '2024年度 全国：0.13 回・24 分（1需要家あたり・低圧電灯口数）',
    outageShort: '0.13 回・24 分（2024年度）',
    outageSource: '電力広域的運営推進機関『電気の質に関する報告書』2024年度版',
    freqText: '±0.1 Hz 目標 95% 以上（中西エリア）。2024年度実績：東 99.35%・中西 97.99%',
    freqSource: '電力広域的運営推進機関『電気の質に関する報告書』2024年度版',
  },
};
// 1.45.0 1年の記録 y からリザルト表示用の指標を計算する（古い保存データで新項目が欠けていても壊れない）
export function yearMetrics(y) {
  if (!y) return null;
  const startAcc = y.startAcc || 0;
  const hasV45 = Array.isArray(y.dBins) || y.outKw != null;
  const saifi = hasV45 && startAcc > 0 ? (y.outKw || 0) / startAcc : null;
  const saidiMin = hasV45 && startAcc > 0 ? ((y.outKwH || 0) * 60) / startAcc : null;
  const totDem = (y.served || 0) + (y.unserved || 0);
  const eensPct = totDem > 1e-6 ? ((y.unserved || 0) / totDem) * 100 : 0;
  const fH = y.fH || 0;
  const f01Pct = fH > 0 ? ((y.f01 || 0) / fH) * 100 : null;
  const f02Pct = fH > 0 ? ((y.f02 || 0) / fH) * 100 : null;
  const fStepAvg = (y.fStepN || 0) > 0 ? (y.fStepSum || 0) / y.fStepN : null;
  const genKwh = y.genKwh || 0;
  const lossPct = genKwh > 1e-6 ? ((y.lossKwh || 0) / genKwh) * 100 : null;
  const wastePct = genKwh > 1e-6 ? ((y.wasteKwh || 0) / genKwh) * 100 : null;
  const fuelPerKwh = hasV45 && (y.served || 0) > 1e-6 && y.fuel != null ? y.fuel / y.served : null;
  const maxD = y.maxD || 0;
  const reserveAtMaxPct = maxD > 1e-6 && y.capAtMax != null && hasV45 ? ((y.capAtMax - maxD) / maxD) * 100 : null;
  const loadFactorPct = maxD > 1e-6 && (y.hours || 0) > 0 ? ((y.served || 0) / (maxD * y.hours)) * 100 : null;
  return {
    hasV45,
    isMidUpgrade: y.v45From != null,
    saifi,
    saidiMin,
    eensPct,
    fH,
    f01Pct,
    f02Pct,
    fMin: y.fMin ?? null,
    fMax: y.fMax ?? null,
    fStepAvg,
    fStepMax: (y.fStepN || 0) > 0 ? (y.fStepMax || 0) : null,
    vOverH: y.vOverH || 0,
    vColH: y.vColH || 0,
    genKwh,
    lossKwh: y.lossKwh || 0,
    wasteKwh: y.wasteKwh || 0,
    lossPct,
    wastePct,
    fuel: y.fuel ?? null,
    fuelPerKwh,
    maxD,
    capAtMax: y.capAtMax ?? null,
    reserveAtMaxPct,
    loadFactorPct,
  };
}
// 1.10.2 日ごとの電力・収支の記録（30日分）。5.1 の横棒・5.2 の発電所ごと・5.3 の赤字判定・5.4 の再建見込みに使う
export const newEconDay = () => ({ h: 0, gen: 0, served: 0, lineLoss: 0, subLoss: 0, waste: 0, pump: 0, pumpedGen: 0, rev: 0, fuel: 0, maint: 0, repair: 0, loan: 0, reward: 0, edSave: 0, hydroSave: 0, spill: 0, thMax: 0, thMax0: 0, startCost: 0, starts: 0, ucSave: 0, ucKept: 0, unserved: 0, shedH: 0, lost: 0, plants: {} }); // 1.26.0 unserved・shedH・lost（届かなかった kWh・負荷遮断の時間・売れなかった料金）
// 修理費の増減を系統の残高・まとめ・年・日次収支にまとめて反映する（delta が負なら返金）
export function recordRepair(G, delta) {
  if (!delta) return;
  G.yen -= delta;
  G.acc.repair += delta;
  G.yr.profit -= delta;
  const ec = (G.econCur ||= newEconDay());
  ec.repair += delta;
}

// 1.10.1 石炭の運び代（燃料費の倍率。日本列島だけ。古い島は ×1.0 のまま）
// 炭田の地点：×0.70／それ以外：陸送＝min(1.4, 0.75 + 0.002×いちばん近い炭田までの km)。海沿い（coast）は min(陸送, 0.95)
export const FUEL_HAUL = { coal: 0.7, base: 0.75, perKm: 0.002, max: 1.4, coastMax: 0.95 };
const JAPAN_HAUL = (() => {
  const fields = JAPAN_NODES.filter((n) => n.coal);
  const m = new Map();
  for (const n of JAPAN_NODES) {
    if (n.coal) {
      m.set(n.id, { k: FUEL_HAUL.coal, kind: 'coal', km: 0, field: n.name, reason: '炭田のそば' });
      continue;
    }
    let bestD = Infinity, bestF = null;
    for (const f of fields) {
      const d = greatCircleKm(n.lat, n.lon, f.lat, f.lon);
      if (d < bestD) (bestD = d), (bestF = f);
    }
    const land = Math.min(FUEL_HAUL.max, FUEL_HAUL.base + FUEL_HAUL.perKm * bestD);
    const coast = n.tags.includes('coast');
    const km = Math.round(bestD);
    if (coast && land > FUEL_HAUL.coastMax) {
      m.set(n.id, { k: FUEL_HAUL.coastMax, kind: 'coast', km, field: bestF?.name || '', reason: '海沿い：船で運べる' });
    } else if (coast) {
      m.set(n.id, { k: land, kind: 'coast', km, field: bestF?.name || '', reason: `海沿い・${bestF?.name || '炭田'}から ${km} km` });
    } else {
      m.set(n.id, { k: land, kind: 'land', km, field: bestF?.name || '', reason: `内陸：${bestF?.name || '炭田'}から ${km} km${land >= FUEL_HAUL.max - 1e-9 ? '（上限）' : ''}` });
    }
  }
  return m;
})();
export function fuelHaul(G, siteId, fuel = 'coal') {
  if (!FUELS[fuel]?.haul) return { k: 1, kind: 'flat', km: 0, field: '', reason: 'タンカーで直接（海沿い）' };
  if (!isJapan(G) || !siteId) return { k: 1, kind: 'flat', km: 0, field: '', reason: '' };
  return JAPAN_HAUL.get(siteId) || { k: 1, kind: 'flat', km: 0, field: '', reason: '' };
}
