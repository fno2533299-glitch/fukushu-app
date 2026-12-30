// 動く系統の計算（1.54.0）：太陽光・風力の発電所。日射と風から出力を決め、余った分を抑える
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う
// 値はゲームの値。検算 試作/検算/再エネと蓄電池/検算_設備の値_v1.mjs。内容決め 試作/太陽光・風力と蓄電池_内容決め.md

import { nodeOf, nodesOf, PUMPED_HOURS, seasonOf, YEAR_DAYS } from './griddata.js';
import { addReport, fmtKw } from './gridevents.js';
import { isOw, owFlow, owSite } from './gridow.js'; // 1.82.0
import { evOn, flowHash, flowRegionOf, loadKw, plantReady, rainOf } from './gridnet.js';

export const VRE_TYPES = ['pv', 'wind', 'owind']; // 建てる発電所
export const isWind = (type) => type === 'wind' || type === 'owind'; // 1.82.0 洋上風力も、グラフと発電の内訳では「風力」
export const isVre = (type) => type === 'pv' || isWind(type) || type === 'roof'; // roof＝住宅の屋根（1.54.1。G.plants には入れず、網を作るときに足す）

// ---- 日射（太陽光）----
export const PV_K = 0.85; // パネルの温度・汚れ・パワーコンディショナの損失をまとめた係数
export const PV_DEC = [10, 20, -5, -20]; // 季節の赤緯（春・夏・秋・冬）°
export const SKY_K = { sun: 1, cloud: 0.4, rain: 0.15 };
export const SKY_NAME = { sun: '晴れ', cloud: 'くもり', rain: '雨' };
const RAD = Math.PI / 180;
const LAT0 = 35.7; // 緯度のない地点（標準の島）は東京と同じ
export const latOf = (G, site) => nodeOf(G, site)?.lat ?? LAT0;
// 太陽の高度の sin。時 h の 1 時間の真ん中で見る。負（夜）は 0
export function sinSun(lat, season, h) {
  const H = (h + 0.5 - 12) * 15 * RAD, d = PV_DEC[season] * RAD, f = lat * RAD;
  return Math.max(0, Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(H));
}
// その日の天気（種と日で決まる。先の日も分かる）。雨は川の流量と同じ雨
export function skyOf(G, reg, day) {
  if (rainOf(G, reg, day)) return 'rain';
  return flowHash(G, day, reg === 'snow' ? 24 : 23) < 0.6 ? 'sun' : 'cloud';
}
export const pvFactor = (G, site, t) => {
  const s = sinSun(latOf(G, site), seasonOf(t), ((t % 24) + 24) % 24);
  return s > 0 ? PV_K * s * SKY_K[skyOf(G, flowRegionOf(G, site), Math.floor(t / 24))] : 0;
};

// ---- 風（風力）----
export const WIND = { cutIn: 3, rated: 12, cutOut: 25, sea: [1.05, 0.8, 0.95, 1.2], mean: 6, meanSnow: 7 };
export const windMean = (G, site) => (nodeOf(G, site)?.ow ? owSite(site).v : flowRegionOf(G, site) === 'snow' ? WIND.meanSnow : WIND.mean);
export const windPower = (v) => (v < WIND.cutIn || v >= WIND.cutOut ? 0 : v >= WIND.rated ? 1 : (v / WIND.rated) ** 3);
const IDX = new Map(); // 地点の並び（地形ごと）→ 地点の番号
function nodeIndex(G, site) {
  const ns = nodesOf(G);
  if (!IDX.has(ns)) IDX.set(ns, new Map(ns.map((n, i) => [n.id, i])));
  return IDX.get(ns).get(site) ?? 0;
}
// その日の風速の平均（レイリー分布）。1 日の中は次の日の値へまっすぐつなぐ
export function windDay(G, site, day, season) {
  const r = Math.min(0.9999, flowHash(G, day, 40 + nodeIndex(G, site)));
  return windMean(G, site) * WIND.sea[season] * (2 / Math.sqrt(Math.PI)) * Math.sqrt(-Math.log(1 - r));
}
export function windAt(G, site, t) {
  const d = Math.floor(t / 24), f = (((t % 24) + 24) % 24) / 24, s = seasonOf(t);
  return windDay(G, site, d, s) * (1 - f) + windDay(G, site, d + 1, s) * f;
}
export const windStop = (G, t) => !!evOn(G, 'typhoon', t); // 台風の間は止める（25 m/s を超える）
export const windFactor = (G, site, t) => (windStop(G, t) ? 0 : windPower(windAt(G, site, t)));

// 1.82.0 洋上風力：高さ 80 m の風から、後流・海底ケーブルの損失まで（台風の間は全部止める）
export const owNow = (G, p, t) => owFlow(p, windStop(G, t) ? 40 : windAt(G, p.site, t));
// 出力の割合（定格に対する割合）と、この 1 時間に出せる kW。洋上風力は、風車と間隔のある p を渡す
export const vreFactor = (G, type, site, t, p = null) => (type === 'pv' ? pvFactor(G, site, t) : type === 'wind' ? windFactor(G, site, t) : type === 'owind' && p ? owNow(G, p, t).out / p.kw : 0);
export const vreKw = (G, p, t) => (p.type === 'roof' ? roofKw(G, p, t).out : isOw(p) ? owNow(G, p, t).out : p.kw * vreFactor(G, p.type, p.site, t));
// 網の太陽光・風力がその時刻に出せる kW の合計（見込みにも使う。天気は種で決まるので当たる）
export function vreNetKw(G, net, t) {
  if (!net.vre?.length) return 0;
  let s = 0;
  for (const p of net.vre) if (plantReady(p, t) && !(p.hold > t)) s += vreKw(G, p, t);
  return s;
}
// 1 年の平均の出力の割合（設備利用率）：季節ごとに、天気・風の平均を種と日から数える。建てる画面用（台風は入れない）
const CF = new Map();
export function vreCf(G, type, site, p = null) {
  if (type === 'owind') return p ? owYearOf(G, p).cf : 0;
  const key = `${G.seed}|${G.terrain}|${type}|${site}`;
  if (CF.has(key)) return CF.get(key);
  let s = 0;
  const H = 24 * YEAR_DAYS;
  for (let t = 0; t < H; t++) s += type === 'pv' ? pvFactor(G, site, t) : windPower(windAt(G, site, t));
  if (CF.size > 200) CF.clear();
  CF.set(key, s / H);
  return s / H;
}

// 1.82.0 洋上風力の 1 年：設備利用率 cf・後流で減る割合 wake・ケーブルなどの損失 loss・送る上限で切る割合 cut（台風は入れない）
export function owYearOf(G, p) {
  const key = `${G.seed}|${G.terrain}|ow|${p.site}|${p.wt}|${p.sp}|${p.kw}`;
  if (CF.has(key)) return CF.get(key);
  const H = 24 * YEAR_DAYS, a = { free: 0, wake: 0, on: 0, cut: 0, loss: 0, out: 0 };
  for (let t = 0; t < H; t++) { const f = owFlow(p, windAt(G, p.site, t)); for (const k in a) a[k] += f[k]; }
  if (CF.size > 200) CF.clear();
  const r = { cf: a.out / H / p.kw, wake: 1 - a.wake / Math.max(1e-9, a.free), loss: a.loss / Math.max(1e-9, a.out + a.loss), cut: a.cut / Math.max(1e-9, a.on), out: a.out / H };
  CF.set(key, r);
  return r;
}

// ---- 1.54.1 住宅の屋根の太陽光。町ごと ＝ 家庭の契約 × min(1, 0.15 × 現代に入ってからの年数)。保存するのは G.era7At だけ ----
export const ROOF_YEAR = 0.15;
export const ROOF_FEEDER = 3000; // 配電線 1 本が受け持つ家庭の契約 kW
export const ROOF_R = 2.2; // Ω。線と変圧器を合わせて 6.6 kV 側に直した値
export const ROOF_DV = (ROOF_FEEDER * 1000 * ROOF_R) / 6600 ** 2; // 契約と同じ電力が逆に流れたときの電圧の上がり（15.2%）
export const ROOF_V = 101; // V。配電線の根元
export const ROOF_VMAX = 107; // V。これを超えないように屋根の側で抑える
export const ROOF_REV = (ROOF_VMAX / ROOF_V - 1) / ROOF_DV; // 逆に流せる上限（契約の 39.2%）
export const roofK = (G, t = G.t) => ((G.era || 1) >= 7 && G.era7At != null ? Math.min(1, Math.max(0, (ROOF_YEAR * (t - G.era7At)) / (24 * YEAR_DAYS))) : 0);
// 屋根のある町の一覧（網に足す形。id は roof:町）
export function roofList(G, t = G.t) {
  const k = roofK(G, t);
  if (!(k > 0)) return [];
  const by = new Map();
  for (const l of G.loads || []) if (l.type === 'home' && l.kw > 0) by.has(l.town) ? by.get(l.town).push(l) : by.set(l.town, [l]);
  return [...by].map(([town, homes]) => {
    const c = homes.reduce((a, l) => a + l.kw, 0);
    return { id: `roof:${town}`, type: 'roof', site: town, kw: c * k, c, homes, readyAt: 0, downUntil: 0, hold: 0 };
  });
}
// raw＝日射どおり、out＝配電線の電圧で抑えたあと。use＝家庭がいま使う分（抑えるかどうかに要るときだけ数える）
export function roofKw(G, p, t, full = false) {
  const raw = p.kw * pvFactor(G, p.site, t);
  if (!full && raw <= ROOF_REV * p.c) return { raw, out: raw };
  const use = p.homes.reduce((a, l) => a + loadKw(G, l, t), 0);
  return { raw, use, out: Math.min(raw, use + ROOF_REV * p.c) };
}
// 町の詳細用：いまの出力・家庭の使う分・逆潮流・配電線の先の電圧
export function roofInfo(G, town) {
  const p = roofList(G).find((x) => x.site === town);
  if (!p) return null;
  const t = Math.max(0, G.t - 1), x = roofKw(G, p, t, true);
  const on = (G.last?.towns?.[town]?.r || 0) > 0; // 町に電気が来ている（止まった網では、屋根の側も止まる）
  const out = G.last?.roof?.[town] || 0;
  const rev = out - x.use;
  return { kw: p.kw, k: roofK(G), c: p.c, on, raw: x.raw, use: x.use, out, vCut: on ? x.raw - x.out : 0, netCut: on ? Math.max(0, x.out - out) : 0, rev, dv: (rev / p.c) * ROOF_DV, feeders: Math.max(1, Math.ceil(p.c / ROOF_FEEDER)) };
}

// ---- 余ったときの順番（runNet から）：火力・調整池・貯水池を最低まで → 揚水でくみ上げる →（電解槽）→ 太陽光・風力を抑える → 流れ込み式・原子力を下げる ----
export const isKeep = (type) => type === 'ror' || type === 'geo' || type === 'nuclear'; // 太陽光・風力より後に下げる
export function vrePlan(G, net, t, units, ready, capOf) {
  const list = net.vre.filter((p) => plantReady(p, t) && !(p.hold > t)).map((p) => ({ p, cap: capOf(p) }));
  const V = list.reduce((a, x) => a + x.cap, 0);
  if (!(V > 1e-9)) return null;
  // 太陽光・風力より先には下げない分：火力などの最低出力と、流れ込み式・原子力の出せる分
  const floor = units.reduce((a, u) => a + (isKeep(u.p.type) ? u.cap : Math.min(u.min, u.cap)), 0);
  const pumpers = ready.filter((p) => p.type === 'pumped' && (p.store || 0) < p.kw * PUMPED_HOURS - 1e-6);
  const S = { list, V, floor, use: V, cut: 0, X: 0, pump: new Map(), over: false, bat: null };
  // 余り e kW を揚水（空きの分）に回し、残りは抑える。受けきれない分を返す
  S.absorb = (e, out = null) => {
    let left = e;
    if (S.bat && !(S.bat.use > 1e-6)) { // 1.56.0 蓄電池は揚水より先に（効率がよい）
      for (const x of S.bat.list) {
        const g = Math.min(left, S.bat.room(x));
        if (g > 1e-9) S.bat.chg.set(x.p.id, (S.bat.chg.get(x.p.id) || 0) + g), (S.bat.chgSur += g), (S.X += g), (left -= g);
      }
    }
    for (const p of pumpers) {
      if (left <= 1e-9) break;
      if (out && (out.get(p.id) || 0) > 1e-6) continue; // 発電している揚水はくみ上げない
      const had = S.pump.get(p.id) || 0;
      const g = Math.min(left, Math.min(p.kw, p.kw * PUMPED_HOURS - (p.store || 0)) - had);
      if (g > 1e-9) S.pump.set(p.id, had + g), (S.X += g), (left -= g);
    }
    const c = Math.min(left, S.use);
    S.use -= c;
    S.cut += c;
    return left - c;
  };
  // 抑えていた分を戻す（足りないとき・電解槽に渡すとき）。戻した kW を返す
  S.release = (e) => {
    const g = Math.min(Math.max(0, e), S.cut);
    S.cut -= g;
    S.use += g;
    return g;
  };
  // 1.57.0 全部止まる（下がる速さが 2 Hz/s を超えたとき）。余りで動いていたくみ上げ・充電も一緒に外す。減った kW を返す
  S.trip = () => {
    const lost = S.use - S.X;
    S.use = 0;
    S.cut = 0;
    S.X = 0;
    S.pump.clear();
    if (S.bat) S.bat.chg.clear(), (S.bat.chgSur = 0);
    return lost;
  };
  // 必要な電気 need（損失込み）に対して、発電機（同期機）に割り振る量を返す
  S.plan = (need) => {
    S.use = V;
    S.cut = 0;
    S.X = 0;
    S.pump.clear();
    if (S.bat) S.bat.off();
    const e = Math.max(0, V + floor - need);
    S.over = e > 1e-6;
    if (S.over) S.absorb(e);
    return Math.max(0, need + S.X - S.use);
  };
  // 余っているときの割り振りの順：原子力・流れ込み式を先に満たし、ほかは最低出力のまま
  S.order = (us) => (S.over ? [...us.filter((u) => u.p.type === 'nuclear'), ...us.filter((u) => u.p.type !== 'nuclear' && isKeep(u.p.type)), ...us.filter((u) => !isKeep(u.p.type))] : us);
  // 発電所ごとの出力（同じ割合で抑える。1.54.1 屋根は、大きな発電所を全部抑えたあと）
  const V2 = list.reduce((a, x) => a + (x.p.type === 'roof' ? x.cap : 0), 0), V1 = V - V2;
  S.out = (use = S.use) => {
    if (!(V2 > 0)) return new Map(list.map((x) => [x.p.id, x.cap * (use / V)]));
    const c = Math.max(0, V - use), c1 = Math.min(c, V1), k1 = V1 > 0 ? 1 - c1 / V1 : 0, k2 = Math.max(0, 1 - (c - c1) / V2);
    return new Map(list.map((x) => [x.p.id, x.cap * (x.p.type === 'roof' ? k2 : k1)]));
  };
  return S;
}

// ---- 出力を抑えた日のお知らせ（1 日 1 件。同じ日は書き換え、前の日の分は置き換える）----
export const CURTAIL_FACT = '史実：2018年10月13日、九州本土で太陽光・風力の出力を抑えた。昼の需要 850 万 kW に対し、太陽光 615 万・原子力 401 万 kW。揚水などに 226 万、関門の線に 196 万を回しても余り、43 万 kW を抑えた（どれも計画の値）';
export const CURTAIL_UNITS = ['generation-U10', 'denken3-denryoku-U04', 'power-system-U05'];
export function curtailHour(G, r, t) {
  const cut = { pv: 0, wind: 0 };
  for (const p of r.net.vre) cut[isWind(p.type) ? 'wind' : 'pv'] += r.curtail.get(p.id) || 0; // 屋根も太陽光に
  const sum = cut.pv + cut.wind;
  if (!(sum > 1)) return;
  const d = Math.floor(t / 24);
  let c = G.curDay;
  if (c?.d !== d) c = G.curDay = { d, h: t, at: 0, pv: 0, wind: 0, sum: 0, kwh: 0, pump: 0, n: 0, bat: 0 };
  if (c.h !== t) c.n++;
  else if (!c.n) c.n = 1;
  c.h = t;
  c.kwh += sum;
  c.pump = Math.max(c.pump, r.pumpTotal || 0);
  c.bat = Math.max(c.bat || 0, r.batIn || 0); // 1.56.0
  if (sum > c.sum) (c.sum = sum), (c.pv = cut.pv), (c.wind = cut.wind), (c.at = t % 24);
  const who = [c.pv > 1 ? `太陽光を ${fmtKw(c.pv)}` : '', c.wind > 1 ? `風力を ${fmtKw(c.wind)}` : ''].filter(Boolean).join('、');
  const what = `${c.at} 時に、${who} 抑えた（きょうの合計 ${Math.round(c.kwh / 1000).toLocaleString('ja-JP')} MWh）。火力を最低まで下げ${c.bat > 1 ? '、蓄電池にもため' : ''}${c.pump > 1 ? '、揚水もくみ上げた' : 'た'}が、まだ余ったため。`;
  const old = (G.reports || []).find((x) => x.curDay != null);
  if (old && old.curDay === d) return void Object.assign(old, { what: old.fact ? `${what}${CURTAIL_FACT}` : what, t });
  if (old && !old.fact) G.reports = G.reports.filter((x) => x !== old);
  const fact = !G.curFact;
  G.curFact = true;
  addReport(G, { title: '電気が余り、出力を抑えた', what: fact ? `${what}${CURTAIL_FACT}` : what, why: '太陽光・風力の余り', curDay: d, ...(fact ? { fact } : {}), units: CURTAIL_UNITS, ok: true });
}
