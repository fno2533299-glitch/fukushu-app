// 1.63.0 短絡電流と遮断器：66 kV 以上の交流の線の両端に遮断器がある（l.cb。両端とも同じ種類）。線の事故のとき、その端の短絡電流が
// 切れる電流を超えていたら切れない。上流の遮断器が代わりに切るので、その町につながる線が全部止まる（後備保護）
// 出典：ガス遮断器の 50・63 kA は日立評論 1980 年 3 月の図 1。10・25 kA とリアクタンスはゲームの値。内容決め 試作/短絡電流と遮断器_内容決め.md
import { buildPrice, cabKm, lineCap, lineKv, LINES, nodeOf, PLANTS, WIRE_KV } from './griddata.js';
import { buildHours, eraStatus, gateCheck, lineUnitKm } from './gridbuild.js';
import { isInv } from './gridbess.js';
import { lineVEnd, lineXohm, plantVNode, townVNode } from './gridnet.js';
import { techCheck } from './gridtech.js';
import { srcMhOf } from './gridstab.js';
import { busNeighbor, busStop } from './gridbus.js';

export const CB_TYPES = {
  oil: { name: '油遮断器', ka: 10, era: 2, costK: 0.6 },
  air: { name: '空気遮断器', ka: 25, era: 5, costK: 1 },
  gas: { name: 'ガス遮断器', ka: 50, era: 6, tech: true, costK: 1.2 },
  gas63: { name: 'ガス遮断器（大容量）', ka: 63, era: 6, tech: true, costK: 1.5 },
};
export const CB_LIST = Object.keys(CB_TYPES);
export const CB_KM = 6; // 取り替えの費用：線 6 km 分 × costK（回線の数だけ）
// 本人に確かめる値（内容決め 4 章の 2）
export const CB_BACKUP_H = 6; // 後備保護で切れた線
export const CB_BROKEN_H = 72; // 切れなかった遮断器の線
export const XG = 0.35; // 発電機の初期過渡リアクタンス＋昇圧用変圧器（自己容量基準）
export const XT = 0.12; // 町の中の、電圧の違う線をつなぐ変圧器（下の線の容量の合計を基準）
export const INV_K = 1.2; // 太陽光・風力・蓄電池が出せる電流（定格の倍率）
export const CLR_PU = 0.1; // 限流リアクトル：1 回線の容量を基準に 10%
export const CB_UNITS = ['transmission-1-U08', 'denken3-denryoku-U05', 'denken2-hoki-U08'];
// 1.63.0 事故の問題：遮断器で切れなかった（qEra：その問題を出す時代）。正解で遮断器の修理が半分、誤答で 1.5 倍
export const CB_INCIDENT = { q: ['Q57', 'Q58', 'Q59'], qEra: { Q58: 5, Q59: 5 }, title: '遮断器で切れなかった', units: CB_UNITS };
export const CB_OK_K = 0.5;
export const CB_NG_K = 1.5;
export const CB_WHY = '短絡電流は、短絡容量 ÷（√3 × 電圧）。発電所や線が増えるほど %Z が小さくなり、電流は大きくなる。遮断器の切れる電流を超えると、上流の遮断器が代わりに切るので、止まる範囲が広がる';
const PF = 0.85, SB = 100; // MVA

export const cbLine = (l) => !!l && !LINES[l.kind].dc && lineKv(l) >= WIRE_KV;
// 限流リアクトルの分のインダクタンス [mH]（50 Hz で定格の 10%）
export const clrMhOf = (l) => ((CLR_PU * lineKv(l) ** 2) / ((l.runKv === 275 ? LINES.ac275.cap : LINES[l.kind].cap) / 1000) / (2 * Math.PI * 50)) * 1000;
export function clrSync(l, t) {
  if (!l.opts?.clr || l.optAt?.clr > t) return;
  l.clrMh = Math.round(clrMhOf(l) * 1000) / 1000;
}

// ---- 短絡容量：発電機を「XG の先の電圧源」とみなした節点アドミタンス行列の逆行列の対角 ----
// t を渡すと、その時刻に動ける設備だけ。渡さないと工事中のものも入れる（建てる前・遮断器選びの目安）
const CACHE = new Map();
export const cbClearCache = () => CACHE.clear();
export function faultModel(G, { t = Infinity, lines = G.lines, plants = G.plants } = {}) {
  const ls = lines.filter((l) => !LINES[l.kind].dc && !l.hzTrip && l.readyAt <= t);
  const ps = plants.filter((p) => PLANTS[p.type].ac && p.readyAt <= t);
  const sy = (G.subs || []).filter((s) => s.varDev?.sync && s.varDev.sync.readyAt <= t);
  const key = `${G.hz || 50}|${ls.map((l) => `${lineVEnd(G, l, 'a')}>${lineVEnd(G, l, 'b')}:${l.kind}:${l.runKv || 0}:${l.km}:${cabKm(l)}:${l.n}:${l.clrMh || 0}`).join('|')}#${ps.map((p) => `${plantVNode(G, p)}:${p.type}:${p.kw}:${p.hz || 0}`).join('|')}#${sy.map((s) => `${s.town}:${s.varDev.sync.mvar}`).join('|')}`;
  const hit = CACHE.get(key);
  if (hit) return hit;
  const ix = new Map(), at = (v) => (ix.has(v) || ix.set(v, ix.size), ix.get(v));
  const es = ls.map((l) => [at(lineVEnd(G, l, 'a')), at(lineVEnd(G, l, 'b')), l]);
  const src = [];
  const inv = new Map();
  for (const p of ps) {
    const v = plantVNode(G, p), mva = p.kw / 1000 / PF;
    if (isInv(p.type)) inv.set(v, (inv.get(v) || 0) + mva * INV_K);
    else src.push({ i: at(v), b: mva / SB / XG, id: p.id, type: p.type, site: p.site, hz: p.dualHz ? p.dualSide || p.hz : p.hz });
  }
  for (const s of sy) src.push({ i: at(townVNode(G, s.town)), b: s.varDev.sync.mvar / SB / XG, id: s.id, type: 'sync', site: s.town });
  // 島ごとに分けて解く
  const N = ix.size, par = Array.from({ length: N }, (_, i) => i);
  const find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  for (const [a, b] of es) par[find(a)] = find(b);
  const names = [...ix.keys()], groups = new Map();
  for (let i = 0; i < N; i++) (groups.get(find(i)) || groups.set(find(i), []).get(find(i))).push(i);
  const nodes = new Map();
  for (const ids of groups.values()) {
    const gs = src.filter((s) => find(s.i) === find(ids[0]));
    if (!gs.length) continue;
    const f0 = gs.find((s) => s.hz)?.hz || G.hz || 50;
    const loc = new Map(ids.map((v, k) => [v, k])), n = ids.length, m = 2 * n;
    const A = Array.from({ length: n }, (_, k) => { const r = new Float64Array(m); r[n + k] = 1; return r; });
    for (const [a, b, l] of es) {
      if (!loc.has(a) || a === b) continue;
      const y = (lineKv(l) ** 2 / SB) / Math.max(lineXohm(l.srcMh ? { ...l, srcMh: 0 } : l, f0, l.n), 1e-9), i = loc.get(a), j = loc.get(b);
      A[i][i] += y; A[j][j] += y; A[i][j] -= y; A[j][i] -= y;
    }
    for (const s of gs) A[loc.get(s.i)][loc.get(s.i)] += s.b;
    // 対称・正定値なので、並べ替えなしの掃き出し
    for (let k = 0; k < n; k++) {
      const Ak = A[k], d = 1 / Ak[k];
      for (let j = k; j < m; j++) Ak[j] *= d;
      for (let i = 0; i < n; i++) {
        const Ai = A[i], f = Ai[k];
        if (i === k || !f) continue;
        for (let j = k; j < m; j++) Ai[j] -= f * Ak[j];
      }
    }
    let invS = 0;
    for (const v of ids) invS += inv.get(names[v]) || 0;
    for (const v of ids) {
      const k = loc.get(v), z = A[k][n + k];
      // どの発電機から来るか：I = Z(発電機, k) ÷ Z(k, k) × b
      const from = gs.map((s) => ({ id: s.id, type: s.type, site: s.site, mva: (A[loc.get(s.i)][n + k] / z) * s.b * SB }));
      nodes.set(names[v], { z, mva: SB / z + invS, inv: invS, from });
    }
  }
  const M = { nodes };
  if (CACHE.size > 16) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, M);
  return M;
}
export const kaOf = (mva, kv) => mva / (Math.sqrt(3) * kv);
// 線の片方の端の短絡電流。町にもっと高い電圧の線があれば、間の変圧器の %Z を足す
export function lineFault(G, l, end, opt = {}) {
  const v = lineVEnd(G, l, end), nd = (opt.model || faultModel(G, opt)).nodes.get(v);
  const kv = lineKv(l), t = opt.t ?? Infinity;
  if (!nd) return { town: l[end], mva: 0, ka: 0, z: 0, zt: 0, from: [] };
  let top = kv, below = 0;
  for (const x of opt.lines || G.lines) {
    if (LINES[x.kind].dc || x.readyAt > t) continue;
    if (lineVEnd(G, x, 'a') !== v && lineVEnd(G, x, 'b') !== v) continue;
    top = Math.max(top, lineKv(x));
    if (lineKv(x) <= kv) below += (lineCap(x) / 1000) * x.n;
  }
  const zt = top > kv ? (XT * SB) / Math.max(below, 1) : 0; // 100 MVA 基準の pu
  const mva = SB / (SB / nd.mva + zt);
  return { town: l[end], mva, ka: kaOf(mva, kv), z: SB / mva, zt, from: nd.from.map((f) => ({ ...f, mva: (f.mva * mva) / nd.mva })).sort((a, b) => b.mva - a.mva) };
}
// 遮断器（取り替えの工事が終わっていれば新しいもの）。l.cb がない線は「足りている」とみなす（古い保存データ・小さな試験）
export const cbKey = (l, t = Infinity) => (l.cbNext && l.cbAt <= t ? l.cbNext : l.cb);
export function cbKa(l, t = Infinity) {
  const c = CB_TYPES[cbKey(l, t)];
  return c ? Math.max(c.ka, l.cbKa || 0) : Infinity;
}
export function cbState(G, l, opt = {}) {
  const ka = cbKa(l, opt.t ?? G.t), ends = ['a', 'b'].map((e) => lineFault(G, l, e, opt));
  return { ka, ends, max: Math.max(...ends.map((x) => x.ka)), over: ends.some((x) => x.ka > ka) };
}
export function cbOverList(G, opt = {}) {
  const ls = G.lines.filter((l) => cbLine(l) && l.cb && l.readyAt <= (opt.t ?? Infinity));
  if (!ls.length) return [];
  const o = { ...opt, model: faultModel(G, opt) };
  return ls.map((l) => ({ line: l, ...cbState(G, l, o) })).filter((x) => x.over);
}

// ---- 種類・取り替え ----
export function cbOpen(G, lc, k) {
  const C = CB_TYPES[k];
  if (!C) return { ok: false, why: '遮断器を選ぶ' };
  if (eraStatus(G, C.era, 0, lc) !== 'ok') return { ok: false, why: 'まだ先の時代の遮断器' };
  return (C.tech && techCheck(G, lc, { cb: k }, false)) || { ok: true };
}
// 取り替えで選べるもの：いま使えるもののうち、いまより大きいもの
export const cbUps = (G, lc, l) => CB_LIST.filter((k) => CB_TYPES[k].ka > cbKa(l, G.t) && cbOpen(G, lc, k).ok);
// 新しい線に付く遮断器：いま使えるもののうち、いちばん大きいもの
export const cbDefault = (G, lc) => [...CB_LIST].reverse().find((k) => cbOpen(G, lc, k).ok) || 'oil';
export function quoteCb(G, lc, id, k) {
  const l = G.lines.find((x) => x.id === id);
  if (!cbLine(l)) return { ok: false, why: `遮断器を取り替えられるのは ${WIRE_KV} kV 以上の交流の線だけ` };
  if (l.readyAt > G.t) return { ok: false, why: '線の建設が終わってから' };
  if (l.upAt > G.t || l.up500At > G.t) return { ok: false, why: 'いまの工事が終わってから' };
  if (l.cbNext && l.cbAt > G.t) return { ok: false, why: '遮断器の取り替えの最中' };
  if (cbKey(l, G.t) === k) return { ok: false, why: 'いまと同じ遮断器' };
  const o = cbOpen(G, lc, k);
  if (!o.ok) return o;
  const K = LINES[l.kind], gc = gateCheck(lc, K.gates, !!K.masteredGate);
  if (gc) return gc;
  const base = Math.max(50, Math.round(lineUnitKm(l) * CB_KM * CB_TYPES[k].costK * l.n));
  return { ok: true, ...buildPrice(base, K.era, lc, 'prot'), base, hours: buildHours(48, lc, 'prot', G), line: l, cb: k };
}
export function startCb(G, lc, id, k) {
  const q = quoteCb(G, lc, id, k);
  if (!q.ok) return q;
  const l = q.line;
  l.cbNext = k;
  l.cbAt = G.t + q.hours;
  l.cost += q.base;
  return { ...q, readyAt: l.cbAt };
}
// 毎時：取り替えの終わり・限流リアクトルの完成・古い保存データの受け入れ
export function cbTick(G, t, lc = null) {
  if (!G.cbRule163) cbMigrate(G);
  for (const l of G.lines) {
    if (l.opts?.clr && !l.clrMh) clrSync(l, t);
    if (l.opts?.src && !l.srcMh && !(l.optAt?.src > t)) l.srcMh = srcMhOf(l); // 1.64.0
    if (l.cbNext && l.cbAt <= t) {
      l.cb = l.cbNext;
      delete l.cbNext; delete l.cbAt; delete l.cbKa;
    }
  }
}
// 電圧を上げたあと：遮断器はその電圧の、いまふつうのものになる
export function cbAfterUp(G, lc, l) {
  if (l.opts?.clr && l.clrMh) l.clrMh = Math.round(clrMhOf(l) * 1000) / 1000;
  if (l.srcMh) l.srcMh = srcMhOf(l);
  if (!cbLine(l)) return;
  const k = lc ? cbDefault(G, lc) : 'oil', cur = CB_TYPES[cbKey(l)];
  if (!cur || CB_TYPES[k].ka > cur.ka) (l.cb = k), delete l.cbKa;
  delete l.cbNext; delete l.cbAt;
}
// 本人に確かめる（内容決め 4 章の 3）：いまある線には、足りる遮断器が付いていることにする
export function cbMigrate(G) {
  const o = { model: G.lines.some((l) => !l.cb && cbLine(l)) ? faultModel(G) : null };
  for (const l of G.lines) {
    if (l.cb || !cbLine(l)) continue;
    const need = Math.max(...['a', 'b'].map((e) => lineFault(G, l, e, o).ka)), era = G.era || 1;
    const usable = CB_LIST.filter((k) => CB_TYPES[k].era <= era);
    l.cb = usable.find((k) => CB_TYPES[k].ka >= need) || usable[usable.length - 1] || 'oil';
    if (CB_TYPES[l.cb].ka < need) l.cbKa = Math.ceil(need);
  }
  G.cbRule163 = true;
}

// ---- 線の事故：切れなかったとき ----
// 線 l の故障のあとに呼ぶ。切れれば null。切れなければ、止めた線と町を返す
export function cbMiss(G, l, t) {
  if (!cbLine(l) || !l.cb) return null;
  const s = cbState(G, l, { t }), bad = s.ends.filter((x) => x.ka > s.ka);
  if (!bad.length) return null;
  const over = ['a', 'b'].filter((e) => s.ends[e === 'a' ? 0 : 1].ka > s.ka);
  // 1.77.0 母線が分かれている地点は、同じ母線の回線だけ止まる
  const parts = over.map((e) => busNeighbor(G, l[e], l, t)), ends = over.filter((e, i) => !parts[i]).map((e) => lineVEnd(G, l, e));
  const all = G.lines.filter((x) => x !== l && !LINES[x.kind].dc && x.readyAt <= t && ends.some((v) => lineVEnd(G, x, 'a') === v || lineVEnd(G, x, 'b') === v));
  for (const x of all) busStop(x, x.n, t + CB_BACKUP_H, 'cb');
  const some = new Map();
  for (const m of parts) if (m) for (const [x, c] of m) if (!all.includes(x)) some.set(x, Math.min(x.n, (some.get(x) || 0) + c));
  for (const [x, c] of some) busStop(x, c, t + CB_BACKUP_H, 'cb');
  const hit = [...all, ...some.keys()];
  l.downUntil = Math.max(l.downUntil || 0, t + CB_BROKEN_H);
  l.downCause = 'cb';
  return { ka: s.ka, bad, hit, part: parts.some(Boolean), towns: bad.map((x) => nodeOf(G, x.town).name) };
}

// ---- 建てる前：この設備ができたら、どこの短絡電流がどう変わるか ----
export function cbPreview(G, add) {
  const lines = [...G.lines.filter((l) => l.id !== add.line?.id), ...(add.line ? [add.line] : [])], plants = add.plant ? [...G.plants, add.plant] : G.plants;
  const watch = lines.filter(cbLine);
  if (!watch.length) return null;
  const o1 = { lines, plants, model: faultModel(G, { lines, plants }) }, o0 = { model: faultModel(G) }, out = [];
  for (const l of watch) for (const e of ['a', 'b']) {
    const old = G.lines.find((x) => x.id === l.id);
    const a1 = lineFault(G, l, e, o1), a0 = old ? lineFault(G, old, e, o0) : { ka: 0 }, ka = cbKa(l);
    out.push({ line: l, town: a1.town, kv: lineKv(l), from: a0.ka, to: a1.ka, ka, over: a1.ka > ka, was: a0.ka > ka });
  }
  return out;
}
