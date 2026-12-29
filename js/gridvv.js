// 1.68.0 V 結線で応急運転：変電所の変圧器が故障したとき、残りの 2 台を V 結線にして、修理が終わるまで動かす
// みなし：77 kV 以下の変圧器は、単相の変圧器 3 台を Δ-Δ につないだもの。110 kV 以上と、消弧リアクトルのある線の側は、中性点が要るので Y 結線（V 結線にできない）
// 計算（griddata.js の subMva・subLossK）：1 台の定格を P とすると、Δ は 3P、V は √3 P。
//   容量は √3/3 ＝ 57.7%。鉄損も定格での銅損も 2 台分（2/3）なので、小さくなった容量に対する損失の割合は (2/3)÷(√3/3) ＝ 2/√3 倍
import { lineKv, nodeOf, optOn, subMva, VV_H, VV_KV_MAX, vvOn } from './griddata.js';
import { addReport, note } from './gridevents.js';

// V 結線にできるか。{ ok, why }
export function vvCheck(G, s) {
  const t = G.t;
  if (!s || s.readyAt > t) return { ok: false, why: '工事中' };
  if (s.vv) return { ok: false, why: s.vv.from > t ? '組み替え中' : '使っている' };
  if (!(s.trBrk > t) || s.downUntil !== s.trBrk) return { ok: false, why: '変圧器は故障していない' };
  const ls = G.lines.filter((l) => (l.a === s.town || l.b === s.town) && l.readyAt <= t);
  const hi = ls.find((l) => lineKv(l) > VV_KV_MAX);
  if (hi) return { ok: false, why: `${lineKv(hi)} kV の側は、中性点を大地につなぐ Y 結線。Δ 結線ではないので、V 結線にできない` };
  if (ls.some((l) => optOn(l, 'petersen', t))) return { ok: false, why: '消弧リアクトルをつなぐ中性点が要る Y 結線なので、V 結線にできない' };
  if (s.trBrk - t <= VV_H) return { ok: false, why: `修理がまもなく終わる（組み替えに ${VV_H} 時間かかる）` };
  // 並列の変圧器があれば、合わせた容量で見る
  const rest = G.subs.filter((x) => x !== s && x.town === s.town && x.readyAt <= t && x.downUntil <= t).reduce((a, x) => a + subMva(x, t), 0);
  const mva = s.mva / Math.sqrt(3);
  return { ok: true, until: s.trBrk, from: t + VV_H, mva, rest, use: s.brkUse || 0, util: (s.brkUse || 0) / (mva + rest) };
}
export function startVv(G, id) {
  const s = G.subs.find((x) => x.id === id), q = vvCheck(G, s);
  if (!q.ok) return q;
  s.vv = { from: q.from, until: q.until };
  s.downUntil = q.from;
  s.downWhy = 'V 結線への組み替え';
  note(G, `${nodeOf(G, s.town).name}の変圧器を V 結線に組み替え始めた（${VV_H}時間）`);
  return { ...q, sub: s };
}
// 1 時間ごと：修理が終わったら Δ 結線に戻す
export function vvTick(G) {
  for (const s of G.subs) {
    if (s.trBrk && s.trBrk <= G.t) delete s.trBrk;
    if (!s.vv || s.vv.until > G.t) continue;
    const name = nodeOf(G, s.town).name;
    delete s.vv;
    addReport(G, { title: `${name}の変電所を Δ 結線に戻した`, what: `故障した 1 台の修理が終わり、変圧器の容量が ${fmtMva(s.mva / Math.sqrt(3))} MVA から ${s.mva} MVA に戻った。`, ok: true, units: VV_UNITS });
    note(G, `${name}の変圧器を Δ 結線に戻した`);
  }
}
export const fmtMva = (v) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
export const VV_UNITS = ['machinery-1-U03', 'denken3-kikai-U04', 'denken2-kikai-U04', 'circuit-b-U14', 'denken3-denryoku-U05'];
export { subMva, VV_H, vvOn };
