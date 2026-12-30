// 動く系統の計算（1.82.0）：洋上風力（風車の大きさ・間隔・後流・基礎と水深・海底ケーブル）
// 画面や保存に依存しない。ほかのファイルを読まない（griddata.js がここを読む）。値の出典と検算は 試作/洋上風力_内容決め.md
// 発電所 p は type 'owind'、p.wt（風車 't2'・'t4'・'t10'・'t15'）、p.sp（風車の間隔。直径の何倍か）を持つ。kw は系統へ送る上限

// 風車：kw ＝ 1 基の定格、D ＝ 直径 m、hub ＝ 回転の中心の高さ m、out ＝ 止める風速 m/s
export const OW_TURBS = {
  t2: { kw: 2000, D: 80, hub: 65, out: 25, name: '2 MW', like: '福島沖の「ふくしま未来」と同じ大きさ' },
  t4: { kw: 4200, D: 117, hub: 91.5, out: 23, name: '4.2 MW', like: '秋田港・能代港と同じ大きさ' },
  t10: { kw: 9600, D: 174, hub: 113, out: 25, name: '9.6 MW', like: '響灘と同じ大きさ', tech: 'big' },
  t15: { kw: 15000, D: 236, hub: 150, out: 31, name: '15 MW', like: '秋田県の沖などで計画中の大きさ', tech: 'big' },
};
export const OW_SPACES = [5, 7, 10]; // 風車の間隔（直径の何倍か）
export const OW_CP = 0.42; // 風の持つエネルギーのうち電気になる割合（定格より弱い風のとき。上限はベッツの 16/27＝0.593）
export const OW_RHO = 1.225; // 空気の密度 kg/m³
export const OW_CUTIN = 3;
export const OW_SHEAR = 0.11; // 海の上の、高さと風速のべき指数（陸は約 1/7）
export const OW_REF_H = 80; // 地点の平均風速 v の高さ m
export const OW_K = 0.04; // 後流の広がり（洋上でよく使う値）
export const OW_AVAIL = 0.95; // 点検・故障で止まる分を引いた割合（ゲームの値）
export const OW_CABLE_KW = 100000; // 66 kV の海底ケーブル 1 回線で送る kW
export const OW_CABLE_R = 0.028; // その抵抗 Ω/km（1 線あたり）
export const OW_KV = 66;
export const OW_ARRAY_LOSS = 0.01; // 風車の間のケーブルと変圧器の損失（全出力のとき）
export const OW_SUB_KM = 10; // これより沖では、洋上の変電所で 66 kV に上げてから送る

// 地点：d ＝ 水深 m、dText ＝ 資料の水深、L ＝ 岸までの km、v ＝ 高さ 80 m の年平均風速、A ＝ 使える海の広さ km²、f ＝ 基礎、hist ＝ 史実の風車
// vOk：実測の資料がある。ほかは、年間の発電量などの資料に合うように決めた値（ゲームの値）
export const OW_SITES = {
  ishikari: { d: 17, dText: '15〜20 m（計画のとき）', L: 1.6, v: 6.9, A: 25, f: 'jacket', kwText: '8 MW × 14 基（11.2 万 kW）' },
  noshiro: { d: 15, dText: '9〜19 m（計画のとき）', L: 2, v: 7.3, A: 32, f: 'mono', kwText: '4.2 MW × 20 基（8.4 万 kW）' },
  akita: { d: 20, dText: '9〜30 m（計画のとき）', L: 2, v: 7.3, A: 50, f: 'mono', kwText: '4.2 MW × 13 基（5.46 万 kW）' },
  murakami: { d: 15, dText: 'おおむね 20 m より浅い', L: 2, v: 7, A: 90, f: 'mono', kwText: '68.4 万 kW の計画（工事中）', plan: true },
  nyuzen: { d: 11, dText: '10〜12 m', L: 0.8, v: 5.4, A: 9, f: 'mono', kwText: '3 MW 級 × 3 基（送るのは 7495 kW まで）' },
  fukushima: { d: 120, dText: '約 120 m', L: 20, v: 7.3, vOk: true, A: 120, f: 'float', kwText: '2・7・5 MW の 3 基（実証研究。いまは撤去）' },
  choshi: { d: 12, dText: '約 12 m', L: 3.1, v: 7.3, vOk: true, A: 39, f: 'grav', kwText: '2.4 MW × 1 基（実証研究）' },
  hibiki: { d: 20, dText: '8〜30 m', L: 5, v: 6.7, A: 27, f: 'jacket', kwText: '9.6 MW × 25 基（送るのは 22 万 kW まで）' },
  goto: { d: 150, dText: '約 150 m', L: 5, v: 7.4, A: 27, f: 'float', kwText: '2.1 MW × 8 基（1.68 万 kW）' },
};
export const OW_FOUNDS = {
  grav: { name: '重力式', line: '重いコンクリートの台を海底に置き、その重さで立たせる。固い海底の、浅い海向き（約 15 m まで）' },
  mono: { name: 'モノパイル', line: '太い鋼の管を 1 本、海底に深く打ち込む。造るのも据えるのも簡単で、30 m くらいまでの海で多い' },
  jacket: { name: 'ジャケット', line: '鋼の管を組んだやぐらを、何本かの杭で海底に留める。やわらかい地盤や、30〜50 m の深さでも立つ' },
  float: { name: '浮体式', line: '海底まで届かせず、浮かべた台を鎖でつなぎとめる。50 m より深い海で使う。深さが変わっても、費用はあまり変わらない', tech: 'float' },
};

export const isOw = (p) => p?.type === 'owind';
export const owSite = (id) => OW_SITES[String(id).replace(/-ow$/, '')] || OW_SITES.choshi; // 地点の id は「choshi-ow」の形
export const owSpec = (wt = null, sp = null) => ({ wt: OW_TURBS[wt] ? wt : 't4', sp: OW_SPACES.includes(Number(sp)) ? Number(sp) : 7 });
export const owCount = (kw, wt) => Math.ceil(kw / OW_TURBS[wt].kw - 1e-9); // 送る上限に届くだけの基数
export const owArea = (n, wt, sp) => (n * (sp * OW_TURBS[wt].D) ** 2) / 1e6; // 海の広さ km²（1 基あたり 間隔 × 間隔）
export const owUse = (p) => owArea(owCount(p.kw, p.wt), p.wt, p.sp);
export const owUsed = (plants, site) => plants.reduce((a, p) => a + (isOw(p) && p.site === site ? owUse(p) : 0), 0);

// 風車 1 基：ハブの高さの風速 v のときの出力 kW
export const owHubV = (wt, v80) => v80 * (OW_TURBS[wt].hub / OW_REF_H) ** OW_SHEAR;
const area = (T) => (Math.PI * T.D * T.D) / 4;
export const owRated = (wt) => { const T = OW_TURBS[wt]; return Math.cbrt((T.kw * 1000) / (0.5 * OW_RHO * area(T) * OW_CP)); }; // 定格に届く風速
export function owPower1(wt, v) {
  const T = OW_TURBS[wt];
  return v < OW_CUTIN || v >= T.out ? 0 : Math.min(T.kw, (0.5 * OW_RHO * area(T) * OW_CP * v ** 3) / 1000);
}
// 推力係数：定格までは一定、そのあとは羽根の角度を変えて風を逃がすので小さくなる
export const owCt = (wt, v) => { const r = owRated(wt); return v < OW_CUTIN ? 0 : v <= r ? 0.8 : Math.max(0.06, 0.8 * (r / v) ** 3); };

// ---- 後流（ジェンセンのモデル）：風下 x では、直径 D の後流が D + 2kx に広がり、風が (1 − √(1−Ct)) × (D/(D+2kx))² だけ弱い ----
export const owWakeD = (wt, x) => OW_TURBS[wt].D + 2 * OW_K * x;
export const owDeficit = (wt, v, x) => (1 - Math.sqrt(1 - owCt(wt, v))) * (OW_TURBS[wt].D / owWakeD(wt, x)) ** 2;
// 半径 R の後流と半径 r の風車の円が、中心の距離 c で重なる割合
function overlap(R, r, c) {
  if (c >= R + r) return 0;
  if (c <= R - r) return 1;
  const a = Math.acos((c * c + r * r - R * R) / (2 * c * r)), b = Math.acos((c * c + R * R - r * r) / (2 * c * R));
  return (r * r * (a - Math.sin(2 * a) / 2) + R * R * (b - Math.sin(2 * b) / 2)) / (Math.PI * r * r);
}
// 並べ方：なるべく正方形の碁盤の目。[列, 行]（単位は間隔）
export function owLayout(n) {
  const c = Math.ceil(Math.sqrt(n)), out = [];
  for (let i = 0; i < n; i++) out.push([i % c, Math.floor(i / c)]);
  return out;
}
export const OW_DIRS = 48; // 風向きの数（0〜180°。どの向きも同じだけ吹くとする）。後流は細いので、粗いと見落とす（検算：3.75° きざみで落ち着く）
// 風向き dir（度。0 ＝ 図の左から右）のとき、それぞれの風車が受ける「弱まり方の形」g（Ct によらない分。2 乗して足して平方根）
export function owWakeG(n, sp, dir) {
  const P = owLayout(n), a = (dir * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), q = P.map(([x, y]) => [(x * cs + y * sn) * sp, (-x * sn + y * cs) * sp]); // 単位は直径
  return q.map(([x, y]) => {
    let s = 0;
    for (const [u, w] of q) {
      const dx = x - u;
      if (dx < 0.5) continue;
      const R = 0.5 + OW_K * dx, o = overlap(R, 0.5, Math.abs(y - w));
      if (o > 0) s += (o * (0.5 / R) ** 2) ** 2;
    }
    return Math.sqrt(s);
  });
}
const gMemo = new Map();
// 全部の向き・全部の風車の g を、0.02 きざみの数にまとめる：[[g, 割合], …]
function owHist(n, sp) {
  const key = `${n}|${sp}`;
  let h = gMemo.get(key);
  if (h) return h;
  const m = new Map();
  for (let i = 0; i < OW_DIRS; i++) for (const g of owWakeG(n, sp, ((i + 0.5) * 180) / OW_DIRS)) { const k = Math.round(g / 0.02); m.set(k, (m.get(k) || 0) + 1); }
  h = [...m].map(([k, c]) => [k * 0.02, c / (n * OW_DIRS)]);
  gMemo.set(key, h);
  return h;
}
// ハブの高さの風速 v のとき、後流を入れた 1 基あたりの平均の出力 kW（v は 0.25 m/s きざみの表から）
const pMemo = new Map();
function wakeTab(n, wt, sp) {
  const key = `${n}|${wt}|${sp}`;
  let t = pMemo.get(key);
  if (t) return t;
  const h = owHist(n, sp), T = OW_TURBS[wt];
  t = Array.from({ length: Math.ceil(T.out / 0.25) + 1 }, (_, i) => {
    const v = i * 0.25;
    if (v < OW_CUTIN || v >= T.out) return 0;
    const a = 1 - Math.sqrt(1 - owCt(wt, v));
    return h.reduce((s, [g, w]) => s + w * owPower1(wt, v * (1 - Math.min(0.9, a * g))), 0);
  });
  if (pMemo.size > 200) pMemo.clear();
  pMemo.set(key, t);
  return t;
}
export function owPowerN(n, wt, sp, v) {
  if (v < OW_CUTIN || v >= OW_TURBS[wt].out) return 0;
  const t = wakeTab(n, wt, sp), i = v / 0.25, j = Math.floor(i);
  const a = t[j], b = t[j + 1] || a;
  return a + (b - a) * (i - j);
}
// ---- 海底ケーブル：66 kV・3 相。損失 ＝ 3 I² R ----
export const owCables = (kw) => Math.ceil(kw / OW_CABLE_KW - 1e-9);
export const owCableAmp = (kw, kv = OW_KV) => kw / owCables(kw) / (Math.sqrt(3) * kv); // 1 回線の電流 A（全出力）
export const owCableLoss = (kw, L, kv = OW_KV) => (3 * owCableAmp(kw, kv) ** 2 * OW_CABLE_R * L * owCables(kw)) / 1000 / kw; // 全出力のときの損失の割合
export const owLossK = (p) => OW_ARRAY_LOSS + owCableLoss(p.kw, owSite(p.site).L);
// 発電所 p が、高さ 80 m の風速 v80 のときに岸へ送る出力と、その途中
export function owFlow(p, v80) {
  const n = owCount(p.kw, p.wt), v = owHubV(p.wt, v80), T = OW_TURBS[p.wt];
  const free = n * owPower1(p.wt, v), wake = n * owPowerN(n, p.wt, p.sp, v), on = wake * OW_AVAIL, sent = Math.min(p.kw, on), lossK = owLossK(p) * (sent / p.kw); // 損失は電流の 2 乗 → 割合は出力に比例
  return { n, v, free, wake, on, cut: on - sent, loss: sent * lossK, out: sent * (1 - lossK), storm: v >= T.out };
}
// レイリー分布（平均 vm）で 1 年を平均する。f(v80) は出力など
export function owMean(vm, f) {
  let s = 0, w = 0;
  for (let v = 0.125; v < 40; v += 0.25) { const q = ((Math.PI * v) / (2 * vm * vm)) * Math.exp((-Math.PI * v * v) / (4 * vm * vm)); (s += q * f(v)), (w += q); }
  return s / w;
}
// 1 年の見込み：設備利用率（送る上限に対する）・後流で減る割合・ケーブルなどの損失
export function owYear(p) {
  const vm = owSite(p.site).v, m = (k) => owMean(vm, (v) => owFlow(p, v)[k]);
  const free = m('free'), wake = m('wake'), out = m('out');
  return { cf: out / p.kw, wake: 1 - wake / free, loss: m('loss') / Math.max(1e-9, out), out, free };
}

// ---- 建設費：陸に近い海の 4.2 MW・間隔 7・水深 15 m・10 万 kW を約 1 とする（内訳はゲームの値。浮体式が着床式の約 2 倍になるように決めた）----
export function owCostK(site, wt, sp, kw) {
  const s = owSite(site), T = OW_TURBS[wt], n = owCount(kw, wt), inst = (n * T.kw) / kw, big = 4200 / T.kw, u = 100000 / kw;
  const turb = 0.38 * inst;
  const found = inst * big ** 0.35 * (s.f === 'float' ? 1.25 : 0.2 * (0.7 + s.d / 50) * (s.f === 'jacket' ? 1.15 : 1));
  const ship = inst * big ** 0.5 * (s.f === 'float' ? 0.08 : 0.16);
  const cable = 0.0045 * u * (n * sp * T.D) / 1000 + 0.008 * owCables(kw) * u * (s.L + 1);
  const sub = s.L >= OW_SUB_KM ? 0.12 : 0;
  return { turb, found, ship, cable, sub, etc: 0.12, k: turb + found + ship + cable + sub + 0.12 };
}
