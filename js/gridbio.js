// 動く系統の計算（1.85.0）：木質バイオマス発電（木の水分と発熱量・ボイラとタービンの効率・木を集める範囲と運び代・乾かす期間・輸入ペレット）
// 値の出典と検算は 試作/バイオマス発電_内容決め.md
// 発電所 p は type 'bio'、p.bf（燃料 'local'・'import'）、p.dm（丸太を積んで乾かす期間・か月）を持つ
import { distKm, nodeOf } from './griddata.js'; // 関数の中だけで使う（griddata.js もここを読む）

export const BIO_FUELS = {
  local: { name: '地元の木', short: '地元の木' },
  import: { name: '輸入ペレット', short: '輸入ペレット' },
};
// ---- 水分と発熱量 ----
export const BIO_LHV0 = 19.0; // 乾いた木 1 kg の低位発熱量 MJ/kg（針葉樹）
export const BIO_HHV0 = 20.3; // 高位発熱量（水素 6% が燃えてできる水の分を足す）
export const BIO_EVAP = 2.447; // 水 1 kg の蒸発に要る熱 MJ/kg（25 ℃）
export const BIO_W0 = 0.55; // 切ってすぐのスギ（濡れた木の重さに対する水の割合）
export const BIO_WP = 0.1; // ペレット
export const BIO_WREF = 0.45; // ボイラの設計の水分。これより湿ると、定格まで出せない
export const BIO_MONTHS = [0, 3, 6, 12];
const U0 = BIO_W0 / (1 - BIO_W0), UE = 0.25, TAU = 9; // 乾いた木 1 kg あたりの水。外の空気とつり合う 0.25 へ、9 か月の時定数で近づく
export const bioMoist = (dm) => { const u = UE + (U0 - UE) * Math.exp(-dm / TAU); return u / (1 + u); };
// 水分 w の木 1 kg の低位発熱量 MJ/kg
export const bioLhv = (w) => BIO_LHV0 * (1 - w) - BIO_EVAP * w;
// ボイラ効率（低位発熱量）：排ガス（空気比 1.3・150 ℃）が持ち去る熱と、燃え残り・放熱の 3%
export const bioBoiler = (w) => 1 - 0.03 - ((9 * 1.08 + (w / (1 - w)) * 1.95) * 0.125) / (bioLhv(w) / (1 - w));

// ---- 大きさごとの蒸気の条件・タービン側の効率（発電機を含む）・所内率。type：ボイラの形 ----
export const BIO_UNITS = {
  5000: { P: 5.7, T: 453, turb: 0.271, aux: 0.12 },
  10000: { P: 5.7, T: 453, turb: 0.327, aux: 0.11 },
  20000: { P: 6.3, T: 483, turb: 0.365, aux: 0.1 },
  50000: { P: 10.2, T: 541, turb: 0.4, aux: 0.09 },
  75000: { P: 14.1, T: 557, rh: 540, turb: 0.45, aux: 0.08 },
  112000: { P: 17, T: 560, rh: 540, turb: 0.46, aux: 0.08 },
};
export const bioUnit = (kw) => BIO_UNITS[kw] || BIO_UNITS[5000];
export const isBio = (p) => p?.type === 'bio';
export const bioSpec = (bf, dm) => (bf === 'import' ? { bf: 'import', dm: 0 } : { bf: 'local', dm: BIO_MONTHS.includes(Number(dm)) && dm != null ? Number(dm) : 6 });
// 効率の鎖。top は送電端・高位発熱量（ほかの火力の eff と同じ基準）
const memo = new Map();
export function bioChain(p) {
  const imp = p?.bf === 'import', dm = p?.dm ?? 6, kw = p?.kw || 5000, k = `${kw}|${imp ? 'i' : dm}`;
  let r = memo.get(k);
  if (r) return r;
  const w = imp ? BIO_WP : bioMoist(dm), U = bioUnit(kw), lhv = bioLhv(w), hhv = BIO_HHV0 * (1 - w), boil = bioBoiler(w), gross = boil * U.turb;
  const heat = (x) => (bioLhv(x) / (1 - x)) * bioBoiler(x);
  r = { w, lhv, hhv, kl: lhv / hhv, boil, turb: U.turb, gross, aux: U.aux, top: (lhv / hhv) * gross * (1 - U.aux), capK: Math.min(1, heat(w) / heat(BIO_WREF)) };
  memo.set(k, r);
  return r;
}
export const BIO_LO_K = 0.87; // 定着していないときの効率 ＝ 上限 × 0.87（LNG 火力と同じ割合）
export const bioTop = (p) => bioChain(p).top;
export const bioLo = (p) => bioChain(p).top * BIO_LO_K;
export const bioCapK = (p) => bioChain(p).capK; // 湿った木では、炉に入る熱が足りない分だけ、出せる上限が下がる

// ---- 木の量 ----
export const BIO_CF = 0.8; // 見込みの設備利用率（集める範囲の計算だけに使う）
export const BIO_KWH = (BIO_HHV0 * 1000) / 3.6; // 乾いた木 1 t の熱（高位）kWh
// 1 年に使う木（乾いた重さ t）。kwh を渡すと、その発電量の分
export const bioDryT = (p, kwh = p.kw * bioCapK(p) * 8760 * BIO_CF) => { const c = bioChain(p); return (kwh * 3600) / (c.gross * (c.lhv / (1 - c.w)) * 1e6); };
export const bioWetT = (p, kwh) => bioDryT(p, kwh) / (1 - bioChain(p).w);

// ---- 森：[丸太の生産量 2020 年・千 m³、面積 km²]。燃料になる木は、丸太の生産量に比例するとした ----
export const BIO_PREF = {
  北海道: [2850, 78421], 青森県: [894, 9646], 岩手県: [1355, 15275], 宮城県: [576, 7282], 秋田県: [1123, 11638], 山形県: [266, 9323], 福島県: [853, 13784],
  茨城県: [423, 6098], 栃木県: [540, 6408], 群馬県: [208, 6362], 埼玉県: [63, 3798], 千葉県: [58, 5157], 東京都: [28, 2200], 神奈川県: [11, 2416],
  新潟県: [99, 12584], 富山県: [79, 4248], 石川県: [138, 4186], 福井県: [121, 4191], 山梨県: [144, 4465], 長野県: [466, 13562], 岐阜県: [364, 10621], 静岡県: [328, 7777], 愛知県: [208, 5173],
  三重県: [274, 5774], 滋賀県: [59, 4017], 京都府: [141, 4612], 大阪府: [9, 1905], 兵庫県: [264, 8401], 奈良県: [107, 3691], 和歌山県: [166, 4725],
  鳥取県: [254, 3507], 島根県: [429, 6708], 岡山県: [339, 7115], 広島県: [295, 8479], 山口県: [228, 6113],
  徳島県: [267, 4147], 香川県: [8, 1877], 愛媛県: [523, 5676], 高知県: [497, 7103],
  福岡県: [177, 4987], 佐賀県: [113, 2441], 長崎県: [106, 4131], 熊本県: [964, 7409], 大分県: [1014, 6341], 宮崎県: [1879, 7735], 鹿児島県: [572, 9186], 沖縄県: [2, 2282],
};
const REGIONS = ['北海道', '青森県 岩手県 宮城県 秋田県 山形県 福島県', '茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県', '新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県', '三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県', '鳥取県 島根県 岡山県 広島県 山口県', '徳島県 香川県 愛媛県 高知県', '福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'].map((x) => x.split(' '));
export const BIO_LOG_ALL = 19882; // 全国の丸太の生産量 千 m³（2020）
export const BIO_DRY_ALL = 5642182; // 発電などに使われた間伐材・林地残材のチップ（全国・乾いた重さ t、2025）
export const BIO_SHARE = 0.5; // そのうち、1 か所の発電所が集められる割合（ゲームの値。残りは、ほかの発電所や製紙工場へ）
export const BIO_BEND = 1.4; // 道の曲がり（直線の距離に掛ける。ゲームの値）
export const BIO_RMAX = 100; // 集める半径の上限 km
const per = (list) => { const s = list.reduce((a, k) => [a[0] + BIO_PREF[k][0], a[1] + BIO_PREF[k][1]], [0, 0]); return ((s[0] / BIO_LOG_ALL) * BIO_DRY_ALL) / s[1]; };
// 1 km² から 1 年に集められる木（乾いた重さ t）：県の値と地方の値の平均（範囲が県をまたぐため）
export const bioDensity = (pref) => {
  const reg = REGIONS.find((r) => r.includes(pref));
  return BIO_SHARE * (reg ? (per([pref]) + per(reg)) / 2 : BIO_DRY_ALL / 378000);
};
export const bioLandK = (node) => (node?.tags?.includes('coast') ? 0.5 : 1); // 海沿いは、まわりの半分が海
// 1 年に dry t を集める半径と、道のりの平均。円の中の平均の距離は、半径の 2/3
export function bioArea(node, dry) {
  const rho = bioDensity(node?.pref), k = bioLandK(node), R = Math.sqrt(dry / (Math.PI * rho * k));
  return { rho, k, R, road: (2 / 3) * R * BIO_BEND };
}
// 近くの発電所と取り合う木：同じ町は全部、100 km はなれると 0
export function bioRivals(G, site, id = null) {
  let s = 0;
  for (const q of G.plants || []) if (isBio(q) && q.bf !== 'import' && q.id !== id) s += bioDryT(q) * (q.site === site ? 1 : Math.max(0, 1 - distKm(G, site, q.site) / 100));
  return s;
}
export const bioAreaOf = (G, p) => bioArea(nodeOf(G, p.site), bioDryT(p) + bioRivals(G, p.site, p.id));

// ---- 値段（実物の円。乾いた木 1 t あたり） ----
export const BIO_WOOD = 17000; // 山の近くの土場での木とチップ加工
export const BIO_TRUCK = [1000, 60]; // トラック：積み下ろし 円/t ＋ 円/(t・km)（濡れた重さ）
export const BIO_PELLET = 29200; // 輸入ペレット 円/t（2025 年の輸入の平均）
export const BIO_K = 0.5; // ほかの燃料の値段（石炭 ＝ 1 円/kWh）に合わせるための倍率（ゲームの値）
export function bioCost(p, road = 0) {
  if (p.bf === 'import') return { wood: BIO_PELLET / (1 - BIO_WP), truck: 0, dry: 0, all: BIO_PELLET / (1 - BIO_WP) };
  const dm = p.dm ?? 6, truck = (BIO_TRUCK[0] + BIO_TRUCK[1] * road) / (1 - bioChain(p).w);
  const dry = dm ? 800 + 200 * dm + BIO_WOOD * (1 / (1 - 0.003 * dm) - 1) : 0; // 積み替え ＋ 置き場と利息 ＋ 腐って減る分
  return { wood: BIO_WOOD, truck, dry, all: BIO_WOOD + truck + dry };
}
// 燃料の値段 円/kWh（熱・高位）。毎時の計算で何度も呼ぶので、発電所ごとに覚える
const priceMemo = new WeakMap();
export function bioPrice(G, p, t = G.t) {
  if (!p) return (BIO_K * 24000) / BIO_KWH;
  const n = G.plants?.length || 0, m = priceMemo.get(p);
  if (m && m.G === G && m.t === t && m.n === n && m.k === `${p.kw}${p.bf}${p.dm}${p.site}`) return m.v;
  const v = (BIO_K * bioCost(p, p.bf === 'import' ? 0 : bioAreaOf(G, p).road).all) / BIO_KWH;
  priceMemo.set(p, { G, t, n, k: `${p.kw}${p.bf}${p.dm}${p.site}`, v });
  return v;
}
