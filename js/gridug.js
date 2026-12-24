// 1.61.0 地中ケーブル（陸）：66 kV 以上の交流の線の、町の側 10 km か、ぜんぶを地中にする。l.ug（'town'|'all'）・l.ugKm（地中の長さ）
// 海底ケーブル（l.cableKm）とは別に持つ。充電電流・リアクタンスの計算は同じ式（griddata.js の cabKm）
// 出典：故障の回数（架空の危険なしの 1/5）・直る日数・賑わいの点はゲームの値。建設費 4 倍は OCCTO の標準的な単価 3〜5 倍の中ほど。内容決め 試作/地中ケーブル_内容決め.md
import { LINES, lineKv, nodeOf, UG_K, WIRE_KV } from './griddata.js';
import { eraStatus, perfNow } from './gridbuild.js';
import { techCheck } from './gridtech.js';

export const UG_TOWN_KM = 10; // 町の側：町 1 つにつき 10 km
export const UG_ERA = { 66: 4, 110: 4, 154: 6, 275: 6, 500: 7 };
export const UG_FAIL_K = 0.2; // 架空の「危険なし」に対する故障の回数
export const UG_DAYS = 10;
export const UG_BUSTLE = 2;
export const UG_WHY = '地中のケーブルは、雷や台風では止まらない。そのかわり故障すると、場所を探し、掘り出して、つなぎ直すので長くかかる';
export const UG_UNITS = ['transmission-1-U03', 'denken2-denryoku-U07', 'denken3-denryoku-U07'];

const townEnds = (G, a, b) => [a, b].filter((id) => nodeOf(G, id)?.town).length;
export function ugKmOf(G, a, b, km, mode) {
  return mode === 'all' ? km : mode === 'town' ? Math.min(km, UG_TOWN_KM * townEnds(G, a, b)) : 0;
}
// 選べるか：{ ok, ugKm } か { ok:false, why }
export function ugCheck(G, lc, { a, b, kind, run275 = false, km, mode, sea = false }) {
  const K = LINES[kind], kv = run275 && kind === 'ac500' ? 275 : K?.kv;
  if (!K || K.dc || K.kv < WIRE_KV) return { ok: false, why: `地中にできるのは ${WIRE_KV} kV 以上の交流の線だけ` };
  if (sea) return { ok: false, why: '海をこえる線は、地中にする部分を選べない' };
  if (mode !== 'all' && mode !== 'town') return { ok: false, why: '地中にする部分を選ぶ' };
  if (eraStatus(G, UG_ERA[K.kv], 0, lc) !== 'ok') return { ok: false, why: `${kv} kV の地中ケーブルは、まだ先の時代の技術` };
  const tc = techCheck(G, lc, { ug: true }, false);
  if (tc) return tc;
  const ugKm = ugKmOf(G, a, b, km, mode);
  if (!(ugKm > 0)) return { ok: false, why: '町につながっていない線' };
  return { ok: true, ugKm };
}
// 選べる形（'town' は、ぜんぶと同じ長さになるときは出さない）
export function ugModes(G, lc, o) {
  return ['town', 'all'].filter((mode) => ugCheck(G, lc, { ...o, mode }).ok && !(mode === 'town' && ugKmOf(G, o.a, o.b, o.km, 'town') >= o.km));
}
export const ugAll = (l) => (l?.ugKm || 0) > 0 && l.ugKm >= (l.km || 0) - 1e-6;
// 地中の部分の故障（1 日あたり）
export function ugFailRate(G, l, t, lc, maint = G.maint) {
  if (!(l?.ugKm > 0)) return 0;
  const n = l.upAt > t ? Math.max(0, l.n - 1) : l.n;
  return ((0.01 * l.ugKm) / 100) * UG_FAIL_K * n * (1 - 0.5 * perfNow(G, lc, 'cable')) * (l.proto ? 3 : 1) * (maint === 'defer' ? 2.5 : 1) * (l.overH > 0 ? 3 : 1);
}
// 修理費：線の費用のうち、地中の部分の分
export const ugShare = (l) => (l?.ugKm > 0 ? (UG_K * l.ugKm) / (l.km + (UG_K - 1) * l.ugKm) : 0);
// 町の景観：動いている 66 kV 以上の交流の線があり、そのどれもが町の側で地中になっている町
export function ugTowns(G) {
  const m = new Map();
  if (!(G?.lines || []).some((l) => l.ugKm > 0)) return new Set();
  for (const l of G.lines) {
    if (LINES[l.kind].dc || lineKv(l) < WIRE_KV || l.readyAt > G.t) continue;
    for (const id of [l.a, l.b]) m.set(id, (m.get(id) ?? true) && l.ugKm > 0);
  }
  return new Set([...m].filter(([id, ok]) => ok && nodeOf(G, id)?.town).map(([id]) => id));
}
