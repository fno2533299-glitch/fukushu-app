// 1.69.0 発電所を見る（コンバインドサイクル）：景色・T-s 線図（ガスと蒸気を重ねる）・熱効率・台数の切り替え
// 入口は gridplant.js の openPlantView（動的 import）。計算は変えない（見せるだけ）。値の出典は 試作/コンバインドサイクル_内容決め.md
import * as Gm from './grid.js';
import { SAT_LIQ, SAT_VAP } from './gridplantts.js';
import { info } from './help.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const num = (x) => Math.round(x).toLocaleString('ja-JP');
const UN = { g7: 'generation-U07', g5: 'generation-U05', d3: 'denken3-denryoku-U02', d2: 'denken2-denryoku-U02' };
export const CC_UNITS = [UN.g7, UN.d3, UN.d2];

// ---- いまの値 ----
export function ccViewState(g, lc, p) {
  const t = g.t, out = Math.max(0, g.last?.plants?.[p.id] || 0), x = p.kw > 0 ? out / p.kw : 0;
  const n = Gm.ccUnits(p), down = Gm.ccDown(p, t), eff = Gm.plantEff(p, lc, g), h = ((t % 24) + 24) % 24;
  return {
    p, t, C: Gm.ccClass(p), multi: Gm.ccMulti(p), n, down, out, x, eff, hi: Gm.plantTop(p), lo: Gm.plantLo(p),
    chain: Gm.ccChain(p), run: Math.min(n - down, Gm.ccRunUnits(p, x)), running: Gm.plantReady(p, t) && out > 1e-6,
    effNow: x > 1e-6 ? Gm.partEff(p, lc, g, x) : null, label: Gm.plantStatus(g, lc, p).label,
    air: Gm.airNow(g, t), cap: Gm.capNow(g, p, t, false, lc), cost: Gm.fuelPrice(g, t, p.site, 'lng') / eff,
    start: Gm.startInfo(g, lc, p), min: Gm.plantMin(p), siteName: Gm.nodeOf(g, p.site)?.name || p.site, era: g.era || 1, hz: p.hz || g.hz || 50,
    night: h >= 18 || h <= 5 ? 1 : h === 17 || h === 6 ? 0.5 : 0,
  };
}

// ============================ 景色（900 × 300） ============================
const W = 900;
const R = (x, y, w, h, f, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${e}/>`;
const L = (x, y, t, s = 11) => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" fill="#fff" stroke="#223" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${t}</text>`;
const P = (d, c, w = 6) => `<path class="gp-pipe" d="${d}" stroke="${c}" stroke-width="${w}"/><path class="gp-flow" d="${d}" stroke="#fff" opacity=".8"/>`;
const EDGE = 'stroke="#55606a" stroke-width="2"';
const COL = { st: '#e0563f', wt: '#3f8fd6', gas: '#f08a2c', air: '#7fc4e8' };
const SKY = { 0: ['#8ec5ea', '#e4f1f8'], 0.5: ['#e9946a', '#f6d7ae'], 1: ['#0f1a33', '#2c3c60'] };
export function ccSceneSvg(vs, sel = null) {
  const n = vs.night >= 1, m = vs.multi, [a, b] = SKY[vs.night];
  const pt = (k, s, x, y, w, h) => `<g class="gp-hit${sel === k ? ' sel' : ''}" data-k="${k}">${s}<rect class="gp-hl" x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/></g>`;
  let s = `<defs><linearGradient id="gcsky" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="gcstl" x2="0" y2="1"><stop offset="0" stop-color="#8d98a3"/><stop offset=".4" stop-color="#e3e9ee"/><stop offset="1" stop-color="#77828d"/></linearGradient></defs>`;
  s += R(0, 0, W, 300, 'url(#gcsky)');
  if (n) s += [[330, 22], [398, 46], [610, 30], [700, 60], [868, 48], [18, 30]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1" fill="#fff" opacity=".8"/>`).join('');
  s += `<path d="M0 205Q90 150 190 190T420 165T660 185T900 150V300H0z" fill="${n ? '#24382f' : '#9dbb8c'}"/>` + R(0, 236, W, 64, n ? '#4b463d' : '#a89b84') + R(0, 236, W, 4, n ? '#625b4e' : '#c6bba6');
  // 建屋
  s += R(286, 84, 404, 154, '#d9d6cd', 'stroke="#8f8b80"') + R(286, 76, 404, 12, '#7d97a8') + R(296, 96, 384, 142, '#eef1f3');
  s += L(640, 70, 'タービン建屋');
  // 煙突と排熱回収ボイラ
  s += pt('stack', `<path d="M36 238L42 40H66L72 238z" fill="#ece7dc" stroke="#8f8878"/>${R(41, 46, 26, 12, '#c0392b')}${R(40, 72, 28, 12, '#c0392b')}`, 34, 36, 40, 202);
  s += pt('hrsg', `${R(96, 122, 152, 114, 'url(#gcstl)', EDGE)}<path d="M248 122L282 160V204L248 236z" fill="url(#gcstl)" ${EDGE}/><path d="M96 150H70V200H96z" fill="url(#gcstl)" ${EDGE}/>${[[226, COL.st], [196, COL.st], [166, '#b98ad0'], [136, COL.wt], [112, COL.wt]].map(([x, c]) => `<path d="M${x} 130V228M${x - 7} 130V228" stroke="${c}" stroke-width="4" fill="none"/>`).join('')}${[118, 158, 198].map((x) => `<ellipse cx="${x}" cy="114" rx="15" ry="8" fill="#cfd8df" ${EDGE}/>`).join('')}`, 68, 104, 216, 134);
  s += '<path class="gp-flow" d="M286 182H262M238 182H84V120" stroke="#f08a2c" stroke-width="3" fill="none"/>';
  s += L(172, 252, '排熱回収ボイラ') + L(54, 252, '煙突');
  // ガスタービン（右から空気、左へ排ガス）
  s += pt('intake', `${R(404, 104, 58, 34, '#cfe3ee', EDGE)}${[412, 422, 432, 442, 452].map((x) => `<path d="M${x} 108V134" stroke="#7d97a8" stroke-width="2"/>`).join('')}<path d="M420 138V164M446 138V164" stroke="#7d97a8" stroke-width="2"/>${P('M433 138V160', COL.air, 8)}`, 402, 100, 62, 40);
  s += R(292, 179, 250, 6, '#5b6670');
  s += pt('gt', `<path d="M288 150L340 166V198L288 214z" fill="url(#gcstl)" ${EDGE}/>${[300, 312, 324].map((x) => `<path d="M${x} ${156 + (x - 300) / 3.4}V${208 - (x - 300) / 3.4}" stroke="${COL.gas}" stroke-width="3"/>`).join('')}`, 284, 146, 58, 72);
  s += pt('comb', `${R(342, 152, 42, 60, '#f3d9b8', `rx="8" ${EDGE}`)}<g class="gp-flames"><path class="gp-flame" d="M352 200q8-30 0-42q16 14 10 42z" fill="#6fa8ff"/><path class="gp-flame" d="M366 200q8-30 0-42q16 14 10 42z" fill="#6fa8ff" style="animation-delay:.2s"/></g>`, 340, 148, 46, 68);
  s += P('M363 232V212', '#9aa7b2', 5);
  s += pt('comp', `<path d="M386 166L450 150V214L386 198z" fill="url(#gcstl)" ${EDGE}/>${[398, 410, 422, 434].map((x) => `<path d="M${x} ${163 - (x - 398) / 4}V${201 + (x - 398) / 4}" stroke="${COL.air}" stroke-width="3"/>`).join('')}`, 384, 146, 70, 72);
  s += L(312, 228, 'ガスタービン', 10) + L(364, 144, '燃焼器', 10) + L(424, 228, '空気圧縮機', 10) + L(480, 124, '空気', 10);
  // 蒸気タービン・発電機。多軸型は、ガスタービンにも発電機が付き、蒸気タービンは別の軸
  const gen = (x, k, w = 44) => pt(k, `${R(x, 160, w, 44, '#4d7f6a', 'rx="6" stroke="#2f5445" stroke-width="2"')}${R(x + 6, 166, w - 12, 5, '#7fb39c')}${R(x + 6, 176, w - 12, 5, '#7fb39c')}`, x - 4, 156, w + 8, 52);
  if (m) s += R(538, 172, 14, 20, '#eef1f3') + gen(474, 'gen1', 40) + L(494, 154, '発電機', 10);
  s += R(552, 179, 80, 6, '#5b6670');
  s += P('M198 106V92H262V60H270V92H574V156', COL.st) + P('M574 262H90V218H106', COL.wt, 5);
  s += pt('st', `<path d="M548 172L602 152V212L548 192z" fill="url(#gcstl)" ${EDGE}/>`, 544, 148, 62, 68) + L(574, 148, '蒸気タービン', 10);
  s += pt('cond', `${R(548, 214, 60, 24, '#c9d6df', EDGE)}<path d="M604 220H716V262H760" fill="none" stroke="#4f97c4" stroke-width="6"/><path d="M604 232H704V276H760" fill="none" stroke="#7fc0dd" stroke-width="6"/>`, 544, 212, 68, 28) + L(578, 252, '復水器');
  s += gen(630, 'gen') + L(652, 154, '発電機', 10);
  // 主変圧器・送電線・海（ほかの発電所と同じ形）
  s += '<path d="M674 176H726V196" fill="none" stroke="#8a5a2b" stroke-width="4"/>' + pt('tr', R(712, 198, 42, 40, '#6f7d88', 'rx="3" stroke="#46525c"') + [716, 724, 732, 740, 748].map((x) => R(x, 204, 3, 28, '#94a2ad')).join('') + [720, 733, 746].map((x) => R(x, 184, 4, 15, '#a4552f')).join(''), 708, 180, 50, 60) + L(733, 176, '主変圧器');
  s += `<g stroke="${n ? '#8b98a3' : '#5d6871'}" stroke-width="2.4" fill="none" pointer-events="none"><path d="M786 238L800 90L814 238M789 206L811 180M811 206L789 180M792 176L808 150M808 176L792 150M780 118H820M776 142H824"/></g>`;
  s += pt('sea', '<path d="M756 252H900V300H748z" fill="#3b86b8"/><path class="gp-wave" d="M770 266q8-5 16 0t16 0 16 0 16 0 16 0 16 0 16 0" fill="none" stroke="#cfe8f5" stroke-width="1.6"/>' + L(838, 288, '海水'), 750, 252, 148, 46);
  s += L(430, 60, `${m ? 'ガスタービン' : '同じ軸'} ${vs.n} 台のうち ${vs.running ? vs.run : 0} 台が運転中${vs.down ? `（故障 ${vs.down}）` : ''}`, 12);
  return s;
}
const POS = { stack: 54, hrsg: 172, gt: 314, comb: 363, comp: 418, intake: 433, gen1: 494, st: 574, cond: 578, gen: 652, tr: 733, sea: 838 };

// ============================ 部品の説明 ============================
export function ccPartInfo(vs, k) {
  const { C, chain: c, multi: m } = vs, unit = vs.p.kw / vs.n;
  const gtKw = (unit * c.gt) / c.all, T = {
    intake: { t: '空気の取り入れ口', d: `空気の量（重さ）で出力が決まる。暑い日は空気が軽くなるので、同じ大きさの機械でも出力が下がる。`, v: [['いまの気温', `${vs.air.toFixed(0)} ℃`], ['出せる上限', `定格の ${pct(Gm.ccTempK(vs.air), 0)}`]] },
    comp: { t: '空気圧縮機', d: '吸った空気を押し縮めて、燃焼器へ送る。ガスタービンが作る力の半分くらいは、ここで使う。' },
    comb: { t: '燃焼器', d: '圧縮した空気に LNG（天然ガス）を吹き込んで燃やす。温度が高いと NOx（窒素酸化物）が増えるので、燃料と空気を先に混ぜて、熱い所を作らない。' },
    gt: { t: 'ガスタービン', d: '燃えたガスが膨らむ力で回る。入口のガスが熱いほど、熱効率が上がる。羽根は、中に空気を通して冷やす。', v: [['入口の温度', `${C.name}`], ['排ガスの温度', `約 ${C.T4} ℃`], ['熱効率', pct(c.gt)]] },
    hrsg: { t: '排熱回収ボイラ', d: 'ガスタービンの熱い排ガスで蒸気を作る。火は焚かない。圧力の違う蒸気を 2〜3 段で作って、排ガスの熱を残さず使う。', v: [['入口のガス', `約 ${C.T4} ℃`], ['煙突へ', '約 100 ℃']], u: [UN.g7, UN.g5, UN.d3] },
    stack: { t: '煙突', d: '熱を使い終わったガスを出す。灰や硫黄がほとんど出ないので、煙は見えにくい。' },
    st: { t: '蒸気タービン', d: m ? `${vs.n} 台の排熱回収ボイラの蒸気を、1 台の大きな蒸気タービンに集める。大きいので効率が高いが、これが止まると全部止まる。` : 'ガスタービンと同じ軸につながっている。台数を減らしても、残りの軸は全力のまま動ける。', v: [['蒸気側の熱効率', pct(c.st)]] },
    cond: { t: '復水器', d: '蒸気を海水で冷やして水に戻す。蒸気で作る電気は全体の 3 分の 1 くらいなので、海へ出る熱も、同じ出力の汽力発電より少ない。' },
    gen1: { t: '発電機（ガスタービン）', d: '多軸型では、ガスタービン 1 台ごとに発電機が付く。', v: [['1 台の出力', Gm.fmtKw(gtKw)]] },
    gen: m ? { t: '発電機（蒸気タービン）', d: '蒸気タービンだけの発電機。', v: [['出力', Gm.fmtKw((unit - gtKw) * vs.n)]] } : { t: '発電機', d: 'ガスタービンと蒸気タービンの力を、1 台の発電機で電気に変える。', v: [['1 軸の出力', Gm.fmtKw(unit)], ['うちガスタービン', Gm.fmtKw(gtKw)]] },
    tr: { t: '主変圧器', d: '発電機の電圧を、送電線の電圧まで上げる。' },
    sea: { t: '冷却水の海', d: '復水器を冷やす水。LNG も船で届くので、海沿いに建てる。' },
  };
  return T[k] ? { v: [], u: CC_UNITS, ...T[k] } : null;
}

// ============================ 上の帯 ============================
// ガス 1 kg あたりの T-s 線図。蒸気は、排ガスの熱で作れる量（約 0.16 kg）を掛けて、同じ横軸に重ねる
const CPA = 1.005, CPG = 1.13, RG = 0.287, RATIO = { t11: 12, t13: 15, t15: 20, t16: 23 };
const STEAM = { h: 3470, h0: 138, ts: 311, sf: 3.36, sg: 5.614, s: 6.72, T: 538, x: 33 }; // 10 MPa・538 ℃、復水器 33 ℃
export function ccTsPoints(p) {
  const C = Gm.ccClass(p), r = RATIO[p.gt] || 12, K = 273.15, T1 = 15 + K;
  const T2 = T1 + (T1 * (Math.pow(r, 0.2857) - 1)) / 0.88, T3 = C.T3 + K, T4 = C.T4 + K, T5 = 100 + K;
  const s2 = CPA * Math.log(T2 / T1) - RG * Math.log(r), s3 = s2 + CPG * Math.log(T3 / T2);
  const s4 = Math.max(s3 + 0.02, s3 + CPG * Math.log(T4 / T3) + RG * Math.log(r)), s5 = s4 - CPG * Math.log(T4 / T5);
  return { T1, T2, T3, T4, T5, s2, s3, s4, s5, m: (CPG * (T4 - T5)) / (STEAM.h - STEAM.h0) };
}
export function ccTsHtml(vs) {
  const q = ccTsPoints(vs.p), K = 273.15, X = (s) => 34 + (s / 1.75) * 300, Y = (t) => 186 - (t / 1700) * 176;
  const iso = (sa, Ta, sb, Tb) => Array.from({ length: 13 }, (_, i) => { const f = i / 12; return `${X(sa + (sb - sa) * f).toFixed(1)} ${Y(Ta * Math.pow(Tb / Ta, f) - K).toFixed(1)}`; });
  const xs = (s) => q.s5 + (s - 0.476) * q.m, pl = (a) => a.map((p, i) => `${i ? 'L' : 'M'}${p}`).join('');
  let s = [0, 500, 1000, 1500].map((t) => `<path d="M34 ${Y(t)}H334" class="gp-grid"/><text x="31" y="${Y(t) + 3}" text-anchor="end" class="gp-ax">${t}</text>`).join('');
  s += '<text x="2" y="8" class="gp-ax">温度 T ℃</text><text x="334" y="200" text-anchor="end" class="gp-ax">エントロピー s →</text>';
  const g = [`${X(0)} ${Y(15)}`, ...iso(q.s2, q.T2, q.s3, q.T3), ...iso(q.s4, q.T4, q.s5, q.T5), ...iso(q.s5, q.T5, 0, q.T1)];
  s += `<path d="${pl(g)}Z" class="gp-seg" style="fill:rgba(240,138,44,.2);stroke:#e07b1a" stroke-linejoin="round"/>`;
  const liq = SAT_LIQ.filter((p) => p[1] >= 33 && p[1] <= STEAM.ts).map((p) => `${X(xs(p[0])).toFixed(1)} ${Y(p[1]).toFixed(1)}`);
  s += `<path d="${pl([...liq, `${X(xs(STEAM.sf))} ${Y(STEAM.ts)}`, `${X(xs(STEAM.sg))} ${Y(STEAM.ts)}`, `${X(xs(STEAM.s))} ${Y(STEAM.T)}`, `${X(xs(7.05))} ${Y(33)}`])}Z" class="gp-seg" style="fill:rgba(63,143,214,.28);stroke:#3f8fd6" stroke-linejoin="round"/>`;
  const lab = (sx, t, txt, an = 'start', dx = 4, dy = 0) => `<text x="${X(sx) + dx}" y="${Y(t) + dy}" text-anchor="${an}" class="gp-ptl">${txt}</text>`;
  s += lab(q.s2, q.T2 - K, '圧縮', 'start', 4, 16) + lab((q.s2 + q.s3) / 2, 900, '燃焼', 'end', -6, 0) + lab(q.s3, q.T3 - K, `入口 ${vs.C.T3} ℃`, 'end', -8, 4) + lab(q.s4, q.T4 - K, `排ガス 約 ${vs.C.T4} ℃`, 'end', -4, -6) + lab(xs(4), 170, '蒸気', 'middle', 0, 3);
  return `<svg class="gp-ts" viewBox="0 0 340 204" role="img" aria-label="T-s 線図">${s}</svg><p class="gp-note">橙＝ガスタービン（ブレイトンサイクル）、青＝蒸気（ランキンサイクル）。ガスタービンが捨てる約 ${vs.C.T4} ℃ の熱で蒸気を作るので、同じ燃料から 2 回仕事を取り出せる。囲んだ面積が仕事にあたる。</p>`;
}
export function ccEffHtml(vs) {
  const c = vs.chain, row = (nm, v, col = '') => `<div class="gp-crow"><span>${nm}</span><span class="gp-cbar"><i style="width:${(v * 100).toFixed(1)}%${col ? `;background:${col}` : ''}"></i></span><b>${pct(v)}</b></div>`;
  const st = (1 - c.gt) * c.st;
  return `<p class="gp-note">燃料の熱を 100% とすると</p>${row('ガスタービン', c.gt, '#e07b1a')}${row('蒸気タービン', st, '#3f8fd6')}${row('煙突と海へ', 1 - c.all, '#9aa3ab')}
    <p class="gp-big">η ＝ η<sub>GT</sub> ＋（1 − η<sub>GT</sub>）× η<sub>ST</sub> ＝ ${c.gt.toFixed(3)} ＋ ${(1 - c.gt).toFixed(3)} × ${c.st.toFixed(3)} ＝ <b>${pct(c.all)}</b></p>
    <p class="gp-note">これは低位発熱量（LHV）で、発電機の出口の値${vs.multi ? '。多軸型は、蒸気タービンが大きいので一軸型より 1.5%（割合で）高い' : ''}。ほかの火力と同じ、高位発熱量（HHV）で送電端の値にすると、${pct(c.all)} × ${c.lhv} ×（1 − 所内率 ${pct(c.aux, 0)}）＝ <b>${pct(vs.hi)}</b>。</p>
    <p class="gp-note">いまは${vs.p.proto ? '試作なので下限のまま' : '火力の単元の定着で'} <b>${pct(vs.eff)}</b>（${pct(vs.lo)}〜${pct(vs.hi)}）。</p>`;
}
// 台数の切り替え：出力ごとの効率（実線＝いちばん少ない台数で動かす階段、点線＝燃料費の計算に使う、ならした線）
export function ccUnitHtml(vs) {
  const p = vs.p, X = (x) => 36 + x * 296, base = vs.eff, eAt = (x) => (base * x) / Gm.ccStepFuel(p, x), eS = (x) => (base * x) / Gm.partFactor(x, Gm.partOf(p));
  const e0 = Math.min(base * 0.84, eAt(vs.min), eS(vs.min)) * 0.97, e1 = base * 1.03, Y = (e) => 150 - ((e - e0) / (e1 - e0)) * 136, u = Gm.CC_UNIT_MIN;
  let s = [0.7, 0.8, 0.9, 1].filter((k) => base * k > e0).map((k) => `<path d="M36 ${Y(base * k)}H332" class="gp-grid"/><text x="33" y="${Y(base * k) + 3}" text-anchor="end" class="gp-ax">${(base * k * 100).toFixed(0)}%</text>`).join('');
  s += [0, 0.25, 0.5, 0.75, 1].map((x) => `<text x="${X(x)}" y="164" text-anchor="${x === 1 ? 'end' : 'middle'}" class="gp-ax">${x * 100}%</text>`).join('') + '<text x="332" y="178" text-anchor="end" class="gp-ax">発電所の出力</text><text x="2" y="8" class="gp-ax">送電端の効率</text>';
  const line = (f, a, b, k = 24) => Array.from({ length: k + 1 }, (_, i) => { const x = a + ((b - a) * i) / k; return `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(Math.max(e0, f(x))).toFixed(1)}`; }).join('');
  for (let n = 1; n <= vs.n; n++) {
    const a = Math.max((n - 1) / vs.n + 1e-5, (u * n) / vs.n), b = n / vs.n;
    if (b > a) s += `<path d="${line(eAt, a, b, 10)}" fill="none" stroke="var(--primary)" stroke-width="2.2"/>${vs.n <= 6 ? `<text x="${X((a + b) / 2)}" y="${Y(e0) - 3}" text-anchor="middle" class="gp-ax">${n} 台</text>` : ''}`;
  }
  s += `<path d="${line(eS, vs.min, 1, 40)}" fill="none" stroke="var(--text)" stroke-opacity=".55" stroke-width="1.4" stroke-dasharray="4 3"/>`;
  if (vs.running) s += `<circle cx="${X(Math.min(1, vs.x))}" cy="${Y(Math.max(e0, vs.effNow))}" r="4.5" fill="#e0563f" stroke="#fff" stroke-width="1.5"/>`;
  const per = vs.running && vs.run ? vs.out / vs.run : 0;
  return `<svg class="gp-ts" viewBox="0 0 340 182" role="img" aria-label="出力と効率の図">${s}</svg>
    <p class="gp-note">${vs.running ? `いまは ${vs.n} 台のうち <b>${vs.run} 台</b>で、1 台あたり ${Gm.fmtKw(per)}（1 台の定格の ${pct(per / (p.kw / vs.n), 0)}）。` : ''}1 台を絞ると効率が大きく下がる（60% の出力で 0.89 倍）。${vs.n > 1 ? `だから、台数を減らして、残りを全力に近づける。${vs.multi ? '多軸型は、蒸気タービンが 1 台のままなので、台数を減らすと蒸気側の効率が少し下がる。' : '一軸型は、1 台でも 3 台でも、全力なら同じ効率になる。'}` : 'この発電所は 1 台だけなので、60% より下げられない。'}${vs.n === 2 ? '2 台とも動かすと 60% より下げられないので、50〜60% の間は、実際には続けて出しにくい。' : ''}</p>
    <p class="gp-note">最低出力は ${pct(vs.min, 0)}（1 台だけを 60% まで絞った所）。点線は、燃料費の計算に使う、階段をならした線。</p>`;
}
export function ccRunHtml(vs) {
  const man = (v) => (v >= 1e8 ? `${(v / 1e8).toFixed(2)} 億円` : `${num(v / 1e4)} 万円`), k = Gm.ccTempK(vs.air);
  return `<p><b>起動</b>：止めて 10 時間までなら ${vs.start.h[0]} 時間、冷えていると ${vs.start.h[1]} 時間。起動費 ${man(vs.start.cost[0])}〜${man(vs.start.cost[1])}。分厚い大きなボイラがないので早く温まる。1996 年の川越火力 3 号系列は、8 時間止めたあと 58 分で全力まで上がった。</p>
    <p><b>気温</b>：いま ${vs.air.toFixed(0)} ℃。出せる上限は ${Gm.fmtKw(vs.p.kw * k)}（定格の ${pct(k, 0)}）。15 ℃ より 1 ℃ 暑いと 0.45% 下がる。冷房で需要が増える日に、出力が下がる。</p>
    <p><b>故障</b>：外れるのは 1 台（${Gm.fmtKw(vs.p.kw / vs.n)}）だけ${vs.multi ? `。ただし、1 台しかない蒸気タービンが故障すると全部止まる` : ''}。${vs.down ? `いまは ${vs.down} 台が故障で止まっている。` : ''}</p>`;
}

// ============================ 画面 ============================
let active = null;
export function closeCcView() {
  if (!active) return;
  const a = active;
  active = null;
  clearInterval(a.timer);
  a.io?.disconnect();
  document.removeEventListener('keydown', a.onKey);
  a.ov.remove();
  a.onClose?.();
}
export function openCcView({ getGrid, getLc, plantId, unitButtons = () => '', onGoUnit = null, onClose = null, onSwitchPlant = null } = {}) {
  closeCcView();
  const find = (id) => (getGrid().plants || []).find((x) => x.id === id);
  if (!Gm.isCc(find(plantId))) return false;
  const S = { id: plantId, tab: 'ts', sel: null, key: '' };
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gplant gccv';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', '発電所を見る');
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head"><button class="back gm-back" type="button" data-gpclose>‹ 戻る</button><div class="gm-title"><b>発電所を見る${info('cc')}</b><small data-gp="sub"></small></div></header>
    <div class="gm-body gp-body" data-gp="body">
      <div class="gp-chips" data-gp="chips"></div>
      <div class="gp-pick" data-gp="pick"></div>
      <div class="gp-band"><div class="gm-tabs" role="tablist" data-gp="tabs"></div><div class="gm-pane gp-pane" data-gp="pane"></div></div>
      <div class="gp-scene" data-gp="scene"><svg class="gp-sc" data-gp="svg" viewBox="0 0 ${W} 300" style="width:${W}px" role="img" aria-label="コンバインドサイクル発電所の景色"></svg></div>
      <p class="gp-hint" data-gp="hint"></p>
      <details class="gp-sec" open><summary>数字で見る運転 <small>起動・気温・故障</small></summary><div data-gp="run"></div></details>
      <div class="gm-units" data-gp="units"></div>
    </div>
    <div class="gp-sheet" data-gp="sheet" aria-live="polite"></div>
  </div>`;
  document.body.append(ov);
  const $ = (n) => ov.querySelector(`[data-gp="${n}"]`);
  let vs = null;
  const calc = () => ((vs = find(S.id) ? ccViewState(getGrid(), getLc(), find(S.id)) : null), vs);
  function renderHead() {
    $('sub').textContent = `${vs.siteName}の${vs.C.name}・${Gm.CC_AXES[vs.multi ? 'multi' : 'single'].name} ${Gm.fmtKw(vs.p.kw)} ・ ${Gm.ERAS[vs.era - 1]?.name || ''}`;
    const chip = (a, b) => `<span class="gp-chip">${a} <b>${b}</b></span>`;
    $('chips').innerHTML = [
      vs.running ? '' : `<span class="gp-chip gp-stopc">${esc(vs.label)}</span>`,
      chip('出力', `${Gm.fmtKw(vs.out)}／${Gm.fmtKw(vs.p.kw)}`),
      chip('台数', `${vs.running ? vs.run : 0}／${vs.n}${vs.down ? `（故障 ${vs.down}）` : ''}`),
      chip('送電端', `${pct(vs.effNow ?? vs.eff)}・上限 ${pct(vs.hi)}`),
      chip('気温', `${vs.air.toFixed(0)} ℃`),
      chip('燃料費', `${vs.cost.toFixed(2)} 円/kWh`),
    ].join('');
    const list = (getGrid().plants || []).filter((x) => x.site === vs.p.site && Gm.plantViewable(x)).sort((a, b) => b.kw - a.kw);
    $('pick').innerHTML = list.length > 1 ? list.map((x, i) => `<button type="button" class="btn small${x.id === S.id ? ' on' : ''}" data-gppick="${x.id}">#${i + 1} ${esc(Gm.rxOf(x)?.short || Gm.PLANTS[x.type].short)} ${Gm.fmtKw(x.kw)}</button>`).join('') : '';
    $('pick').hidden = list.length < 2;
  }
  const TABS = [['ts', 'T-s 線図', ccTsHtml], ['eff', '熱効率', ccEffHtml], ['unit', '台数と効率', ccUnitHtml]];
  function renderBand() {
    $('tabs').innerHTML = TABS.map(([k, n]) => `<button type="button" role="tab" data-gptab="${k}" class="${S.tab === k ? 'on' : ''}" aria-selected="${S.tab === k}">${n}</button>`).join('');
    $('pane').innerHTML = TABS.find(([k]) => k === S.tab)[2](vs);
  }
  function renderRun() {
    $('run').innerHTML = ccRunHtml(vs);
    $('units').innerHTML = unitButtons(CC_UNITS);
  }
  const sceneKey = () => `${S.id}|${vs.night}|${vs.running ? vs.run : 0}|${vs.down}`;
  function sceneClass() {
    $('svg').setAttribute('class', ['gp-sc', 'gp-inside', vs.running ? 'gp-run' : 'gp-stop', vs.night >= 1 ? 'gp-lit' : ''].filter(Boolean).join(' '));
    $('hint').textContent = `横に動かせます。部品を押すと説明。橙＝熱いガス・赤＝蒸気・青＝水。${vs.running ? '' : `いまは${vs.label}なので、流れは止まっている。`}`;
  }
  function renderScene() {
    $('svg').innerHTML = ccSceneSvg(vs, S.sel);
    S.key = sceneKey();
    sceneClass();
  }
  const markSel = () => $('svg').querySelectorAll('.gp-hit').forEach((el) => el.classList.toggle('sel', el.dataset.k === S.sel));
  function closeSheet() {
    $('sheet').classList.remove('on');
    S.sel = null;
    markSel();
  }
  function openPart(k) {
    const x = ccPartInfo(vs, k);
    if (!x) return;
    if (S.sel === k && $('sheet').classList.contains('on')) return closeSheet();
    S.sel = k;
    markSel();
    $('sheet').innerHTML = `<h3>${esc(x.t)}<button type="button" class="gp-x" data-gpx aria-label="閉じる">×</button></h3><p>${esc(x.d)}</p>
      ${x.v.length ? `<dl>${x.v.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}${unitButtons(x.u)}`;
    $('sheet').classList.add('on');
  }
  function renderAll(first) {
    if (!calc()) return closeCcView();
    renderHead();
    renderBand();
    renderScene();
    renderRun();
    if (first) requestAnimationFrame(() => { const sc = $('scene'); if (sc) sc.scrollLeft = Math.max(0, POS.gt - sc.clientWidth / 2); });
  }
  function tick() {
    if (!active || active.ov !== ov || !ov.isConnected) return;
    if (!calc()) return closeCcView();
    renderHead();
    if (S.tab !== 'ts') renderBand();
    renderRun();
    if (sceneKey() !== S.key) renderScene();
    else sceneClass();
  }
  ov.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-gpclose]')) return closeCcView();
    if (t.closest('[data-gpx]')) return closeSheet();
    const ug = t.closest('[data-unitgo]');
    if (ug) {
      closeCcView();
      return onGoUnit?.(ug.dataset.unitgo);
    }
    const pk = t.closest('[data-gppick]');
    if (pk) {
      const np = find(pk.dataset.gppick);
      if (!np) return;
      if (!Gm.isCc(np)) {
        closeCcView();
        return onSwitchPlant?.(np.id);
      }
      Object.assign(S, { id: np.id, sel: null });
      $('sheet').classList.remove('on');
      return renderAll(true);
    }
    const tb = t.closest('[data-gptab]');
    if (tb) {
      S.tab = tb.dataset.gptab;
      return renderBand();
    }
    const h = t.closest('.gp-hit');
    if (h) return openPart(h.dataset.k);
  });
  const onKey = (e) => {
    if (e.key === 'Escape') closeCcView();
  };
  document.addEventListener('keydown', onKey);
  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((es) => es.forEach((en) => $('svg')?.classList.toggle('gp-paused', !en.isIntersecting)));
    io.observe($('scene'));
  }
  active = { ov, onClose, onKey, io, timer: setInterval(tick, 3000) };
  renderAll(true);
  return true;
}
