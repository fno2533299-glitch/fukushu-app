// 1.62.0 電圧と周波数の事故の問題：過電圧（voltHigh）・電圧崩壊（voltCollapse）・タップで戻せない（tapReverse）・周波数の上昇（freqUp）
// 起こす条件・間隔・答えたあとの被害の数字は、この表（VF）だけで決める（ゲームの値。変えるときはここと、原稿の「事故」の行）
// 答えの効き目は G.incFix に期限つきで持つ：over[町]・col[網の鍵]・freq[網の鍵] = { until, ok }。期限が切れたら無いのと同じ
import { AC_NET_CUT_H, nodeOf, optOn } from './griddata.js';
import { tapWatchTown } from './gridbuild.js';
import { raise } from './gridevents.js';

export const VF = {
  cool: 168, // 同じ種類の事故を次に出すまで（時間）
  overH: 24, // 過電圧：正解で故障の増加（×3）を受けない時間、誤答で増加が続く時間
  colH: 24, // 電圧崩壊：答えの効き目が続く時間
  colOk: 1, // 正解のとき、網の需要が止まる時間（ふだんは AC_NET_CUT_H＝2）
  colNg: 3,
  tapV: 0.95, // タップを上げても町の電圧がこれを下回る
  varDisc: 0.8, // 正解のとき、次の調相設備の費用
  freqOkH: 24, // 周波数の上昇：正解で料金の低下を受けない時間
  freqNgH: 6, // 誤答で料金の低下が続く時間
};
const UNITS_HI = ['power-system-U07', 'power-system-U08', 'transmission-1-U07', 'denken2-denryoku-U05'];
// qEra：その問題を出す時代（問題文の設備が使える時代から）。書かない問題はいつでも
export const VF_INCIDENTS = {
  voltHigh: { q: ['Q45', 'Q46', 'Q47'], qEra: { Q45: 5, Q46: 5 }, title: '町の電圧が上がりすぎた', units: UNITS_HI },
  voltCollapse: { q: ['Q48', 'Q49', 'Q50'], qEra: { Q50: 5 }, title: '網の電圧が崩れた', units: ['power-system-U09', 'power-system-U10', 'power-system-U07', 'transmission-1-U07', 'denken2-denryoku-U05'] },
  tapReverse: { q: ['Q51', 'Q52', 'Q53'], qEra: { Q53: 5 }, title: 'タップを上げても電圧が戻らない', units: ['power-system-U10', 'power-system-U08', 'transmission-1-U07'] },
  freqUp: { q: ['Q54', 'Q55', 'Q56'], qEra: { Q55: 6 }, title: '最低出力の余りで周波数が上がった', units: ['power-system-U03', 'power-system-U06'] },
};
export const VF_WHY = {
  voltHigh: '進みの無効電力（送電線の充電容量・入れたままのコンデンサ）が余ると、電圧が上がる',
  voltCollapse: '送れる限界を超えると、無効電力が足りなくなり、電圧を保てない',
  tapReverse: 'タップは変圧器の比を変えるだけで、無効電力は作れない',
  freqUp: '最低出力の余り',
};
const live = (G, kind, key, t = G.t) => {
  const x = G.incFix?.[kind]?.[key];
  return x && x.until > t ? x : null;
};
const put = (G, kind, key, x) => {
  const m = ((G.incFix ||= {})[kind] ||= {});
  for (const k of Object.keys(m)) if (!(m[k].until > G.t)) delete m[k];
  if (key != null) m[key] = x;
};
// 変電所の故障の倍率（過電圧の間 3。正解のあとは 1、誤答のあとは電圧が戻っても 3）
export const overFailK = (G, town) => {
  const x = live(G, 'over', town);
  return x ? (x.ok ? 1 : 3) : G.vOver?.[town] ? 3 : 1;
};
export const netCutHours = (G, nk, t = G.t) => {
  const x = live(G, 'col', nk, t);
  return x ? (x.ok ? VF.colOk : VF.colNg) : AC_NET_CUT_H;
};
// 周波数による料金の低下（×0.95）：正解のあとは最低出力の余りの分を受けない、誤答のあとは戻っても続く
export const freqBad = (G, nk, r, bad, t = G.t) => {
  const x = live(G, 'freq', nk, t);
  if (!x || !(r.load > 0)) return bad;
  return x.ok ? bad && !(r.x > 0 && r.xWaste > 1e-9) : true;
};
// 1 時間の電圧の計算のあと：いちばん電圧の高い町と、自動のタップを上げても低いままの町
export function voltIncidents(G, lc, t, acLast) {
  let hi = null;
  for (const n of Object.keys(G.vOver || {})) {
    const v = acLast.towns[n]?.v;
    if (v > 1.10 && (!hi || v > hi.v)) hi = { n, v };
  }
  if (hi) raise(G, lc, 'voltHigh', { town: hi.n, cool: VF.cool, what: `${nodeOf(G, hi.n).name}の電圧が ${hi.v.toFixed(3)} pu まで上がった。` });
  for (const s of G.subs || []) {
    if (s.readyAt > t || s.downUntil > t || !optOn(s, 'oltc', t) || !((s.tap ?? 1) > 1)) continue;
    const w = tapWatchTown(G, s.town), x = acLast.towns[w];
    if (!x || x.collapse || x.noDem || !(x.v < VF.tapV)) continue;
    raise(G, lc, 'tapReverse', { town: s.town, cool: VF.cool, what: `${nodeOf(G, s.town).name}変電所の負荷時タップは ${(s.tap ?? 1).toFixed(3)} pu まで上がったのに、${nodeOf(G, w).name}の電圧は ${x.v.toFixed(3)} pu のまま。` });
    break;
  }
}
// 答えを反映して、結果の文を返す
export function resolveVolt(G, inc, ok) {
  if (inc.key === 'voltHigh') {
    put(G, 'over', inc.town, { until: G.t + VF.overH, ok });
    return ok ? `余った無効電力の分を見直した。この町の変電所は、これから ${VF.overH} 時間、過電圧で故障しやすくならない。` : `電圧の高い状態が機器を傷めた。この町の変電所は、これから ${VF.overH} 時間、故障が 3 倍起きやすい。`;
  }
  if (inc.key === 'voltCollapse') {
    put(G, 'col', inc.net, { until: G.t + VF.colH, ok });
    return ok ? `復旧の手順を整えた。これから ${VF.colH} 時間、この網で電圧崩壊が起きても、需要が止まるのは ${VF.colOk} 時間で済む（ふだんは ${AC_NET_CUT_H} 時間）。` : `原因を取り違えて、復旧の手順が決まらない。これから ${VF.colH} 時間、この網で電圧崩壊が起きると、需要が ${VF.colNg} 時間止まる（ふだんは ${AC_NET_CUT_H} 時間）。`;
  }
  if (inc.key === 'tapReverse') {
    if (ok) (G.buffs ||= {}).varDisc = true;
    return ok ? `足りないのは無効電力だとわかった。次に変電所へ付ける調相設備の費用が ${Math.round((1 - VF.varDisc) * 100)}% 安くなる。` : '原因はわからないまま（被害は増えない）。';
  }
  put(G, 'freq', inc.net, { until: G.t + (ok ? VF.freqOkH : VF.freqNgH), ok });
  return ok ? `余りの受け止め方を見直した。これから ${VF.freqOkH} 時間、この網は、最低出力の余りで周波数が上がっても料金が下がらない。` : `周波数の乱れが長引く。これから ${VF.freqNgH} 時間、この網の料金が 5% 下がる。`;
}
