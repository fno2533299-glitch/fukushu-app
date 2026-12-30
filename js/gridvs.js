// 動く系統の計算（1.83.0）：可変速揚水（二重給電誘導機）。揚水発電所の改造（gridmod.js の vs）で p.vs が付く
// 画面や保存に依存しない。外からは grid.js（入口）を通して使う。値と出典は 試作/可変速揚水_内容決め.md

import { hydroUnits, nodeOf } from './griddata.js';
import { ctrlStage, REACH, reachOf } from './gridctrl.js';
import { perfNow } from './gridbuild.js';

// lo：くみ上げの入力を下げられる所（定格の何割）・span：回転子の速さの幅（同期速度の ±6%。3 乗で 70〜100% になる）
// etaFull・etaMid：発電のときの水車の効率の伸び（定格・半分の出力）・droop：くみ上げ中のガバナフリーの調定率（ゲームの値。ほかの発電機と同じ 5%）
export const VS = { lo: 0.7, span: 0.06, etaFull: 0.005, etaMid: 0.025, droop: 0.05 };
export const isVs = (p) => p?.type === 'pumped' && !!p.vs;
export const VS_UNITS = ['generation-U04', 'machinery-2-U04', 'machinery-1-U04', 'machinery-1-U05', 'denken3-kikai-U02', 'denken2-kikai-U02', 'power-system-U02'];

// ---- 2 つの磁界（画面の図と検算）。hz：系統の周波数・poles：極数・n：回転子の速さ（rpm）----
export function vsField(hz, poles, n) {
  const ns = (120 * hz) / poles;
  const fr = (n * poles) / 120; // 回転子が回ることで進む分（Hz）
  const fc = hz - fr; // 回転子の巻線に流す三相交流（Hz）。負なら、回転と逆向きに磁界を回す
  return { ns, fr, fc, sum: fr + fc, s: (ns - n) / ns };
}
// くみ上げの電力（定格に対する割合）：速さの 3 乗。いちばん速いとき（＋6%）が定格
export const vsPumpK = (k) => ((1 + k) / (1 + VS.span)) ** 3;
export const vsSpeedOf = (x) => (1 + VS.span) * Math.cbrt(x) - 1; // 逆に、電力の割合 → 速さのずれ

// ---- くみ上げ ----
// got kW でくみ上げている間に、下げられる量・上げられる量（kW）と、回っている台数
// 1 時間の平均が got。台数 m で割って全部が 70〜100% に入れば、全部を調整に使える。入らなければ、m − 1 台を定格で回し、残りは時間の一部だけ回す
export function vsRoom(p, got, units) {
  const k = p.kw / units;
  if (!(got > 1e-6)) return { m: 0, down: 0, up: 0 };
  const m = Math.min(units, Math.max(1, Math.ceil(got / k - 1e-9)));
  const a = got - VS.lo * m * k, b = (1 - VS.lo) * (m - 1) * k;
  return { m, down: Math.max(0, a, b), up: a >= 0 ? Math.max(0, m * k - got) : 0 }; // 下げるときと上げるときで、幅の広い回し方を選ぶ
}
const unitsAt = (G, p) => hydroUnits(p.kw || 0, p.site ? nodeOf(G, p.site) : null);
export const vsRoomOf = (G, p, got) => vsRoom(p, got, unitsAt(G, p));

// 夜のくみ上げ：火力などの余力 avail（予備力 rsv を除いた分）に、可変速で下げられる分だけ、予備力の取り分からも足せる
export function vsNightKw(G, p, got, room, avail, rsv) {
  const base = Math.min(room, avail);
  if (!(room > avail)) return base;
  return Math.min(room, avail + Math.min(rsv, vsRoomOf(G, p, got + base).down));
}

// 周波数のずれを、くみ上げの電力の上げ下げで受ける（runNet で、くみ上げが決まったあとに呼ぶ）
// 指令所の段 3 とつながっていれば AFC（ずれを 0 に戻す）、なければガバナフリー（ずれを小さくする）
// pre：ガバナが動く前の出力。ずれが減った分だけ、ほかの発電機の上げ下げを戻す
export function vsRegulate(G, lc, t, net, res, out, pre, reach = null) {
  const x = res.x || 0, K = res.K || 0;
  const need = Math.abs(x) * K;
  if (!(need > 1e-6) || res.shed > 0) return;
  const low = x < 0;
  const list = net.plants.filter((p) => isVs(p) && (res.pump.get(p.id) || 0) > 1e-6).map((p) => {
    const got = res.pump.get(p.id), r = vsRoomOf(G, p, got);
    const pool = Math.max(0, p.kw * 8 - (p.store || 0) - got); // 上池の空き（8 時間分。griddata.js の PUMPED_HOURS）
    return { p, got, room: low ? r.down : Math.min(r.up, pool), run: r.m * (p.kw / unitsAt(G, p)) };
  }).filter((v) => v.room > 1e-6);
  if (!list.length) return;
  const afcOn = !!reach && ctrlStage(G, t) >= 3;
  for (const v of list) v.afc = afcOn && !!(reachOf(reach, v.p.site) & REACH.any);
  const kA = 0.5 + 0.5 * perfNow(G, lc, 'freq');
  const f0 = res.hz || G.hz || 50;
  // ガバナフリー：系統定数 K に、くみ上げ中の分を足す
  const gov = list.filter((v) => !v.afc), afc = list.filter((v) => v.afc);
  const Kv = gov.reduce((a, v) => a + v.run / (VS.droop * f0), 0);
  const take = (vs, amt) => {
    const sum = vs.reduce((a, v) => a + v.room, 0), y = Math.min(amt, sum);
    if (sum > 1e-9) for (const v of vs) v.d = (y * v.room) / sum;
    return y;
  };
  let got = 0;
  if (Kv > 0) {
    got += take(gov, (need * Kv) / (K + Kv));
    if (low && res.aliveUnits) for (const v of gov) res.aliveUnits.push([v.run, v.room, VS.droop, 0]);
  }
  if (afc.length) {
    for (const v of afc) v.room *= kA;
    const a = take(afc, need - got);
    got += a;
    res.afc ||= { plants: [], room: 0, kw: 0, x0: x };
    res.afc.room += afc.reduce((s, v) => s + v.room, 0);
    res.afc.kw += a;
    for (const v of afc) res.afc.plants.push(v.p.id);
  }
  if (!(got > 1e-9)) return;
  const frac = got / need;
  for (const v of list) res.pump.set(v.p.id, v.got + (low ? -v.d : v.d));
  res.pumpTotal += low ? -got : got;
  // ほかの発電機：下がったときに上げた分・上がったときに下げた分を、ずれが戻った割合だけ元へ
  if (low) {
    for (const [id, o] of out) {
      const up = o - (pre.get(id) ?? o);
      if (up > 0) out.set(id, o - up * frac);
    }
  } else {
    const cuts = [...out].map(([id, o]) => [id, Math.max(0, (pre.get(id) ?? o) - o)]).filter(([, c]) => c > 0);
    const sum = cuts.reduce((a, [, c]) => a + c, 0);
    if (sum > 1e-9) for (const [id, c] of cuts) out.set(id, out.get(id) + Math.min(c, (got * c) / sum));
  }
  res.x = x * (1 - frac);
  res.xAfterShed = res.x;
  if (res.afc) res.afc.x = res.x;
  res.vs = { x0: x, x: res.x, kw: low ? -got : got, by: new Map(list.map((v) => [v.p.id, { d: low ? -v.d : v.d, afc: v.afc }])) };
}

// ---- 発電 ----
// 出力 o のときの水車の効率の伸び（1 台あたりの出力が半分以下で 2.5%、定格で 0.5%。その間は直線）
export function vsGenK(G, p, o) {
  if (!isVs(p) || !(o > 0)) return 1;
  const k = p.kw / unitsAt(G, p);
  const f = Math.min(1, o / (Math.max(1, Math.ceil(o / k - 1e-9)) * k));
  return 1 + VS.etaFull + (VS.etaMid - VS.etaFull) * Math.min(1, 2 * (1 - f));
}
