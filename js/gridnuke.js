// 1.52.0 発電所を見る（原子力）：炉型ごとの断面の景色・T-s 線図・効率の鎖・熱とウランの量・安全のしくみ
// 絵の手本：試作/発電所を見る_原子力_試作_v1.html。入口は gridplant.js の openPlantView（動的 import）。計算は変えない（見せるだけ）
// 熱サイクルの値は griddata.js の NUC_VIEW（検算：試作/検算/原子力/検算_原子力の熱サイクル_v1.py）。ガス冷却炉は蒸気の条件の出典がないので、数字を出さない
import * as Gm from './grid.js';
import { SAT_LIQ, SAT_VAP } from './gridplantts.js';
import { info } from './help.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const num = (x) => Math.round(x).toLocaleString('ja-JP');
const nightOf = (t) => {
  const h = ((t % 24) + 24) % 24;
  return h >= 18 || h <= 5 ? 1 : h === 17 || h === 6 ? 0.5 : 0;
};

// 単元：発変電工学 U08・U09、電験3種 電力 U03、電験2種 電力 U03
const UN = { g8: 'generation-U08', g9: 'generation-U09', d3: 'denken3-denryoku-U03', d2: 'denken2-denryoku-U03' };
export const NUKE_UNITS = [UN.g8, UN.g9, UN.d3, UN.d2];

// ---- いまの値 ----
export function nukeViewState(g, lc, p) {
  const t = g.t;
  const node = Gm.nodeOf(g, p.site);
  const rx = p.rx || Gm.defaultRx(node, p.kw); // 型のない機は、地点の史実の型の絵。数値はその機の今の値
  const out = Math.max(0, g.last?.plants?.[p.id] || 0);
  const insp = Gm.nucInspecting(p, t);
  const running = !insp && Gm.plantReady(p, t) && out > 1e-6;
  const eff = Gm.plantEff(p, lc, g);
  const lo = Gm.plantLo(p), hi = Gm.plantTop(p);
  const V = Gm.NUC_VIEW[rx];
  const start = Gm.startInfo(g, lc, p);
  return {
    p, t, rx, R: Gm.REACTORS[rx], V, D: Gm.PLANTS[p.type], out, insp, running, eff, lo, hi, start,
    perf: hi > lo ? Math.max(0, Math.min(1, (eff - lo) / (hi - lo))) : 1,
    inspLeft: insp ? Math.max(1, Math.ceil((Gm.nucInspectUntil(p, t) - t) / 24)) : 0,
    label: insp ? '定期検査' : Gm.plantStatus(g, lc, p).label,
    aux: V ? 1 - hi / (V.cyc * V.gen) : null, // 所内率は上限の効率から逆算
    siteName: node?.name || p.site, era: g.era || 1, hz: p.hz || g.hz || 50, night: nightOf(t),
    cost: Gm.fuelPrice(g, t, p.site, 'nuclear') / eff,
  };
}
// 1 日の熱と燃料：kw を 24 時間（J＝W・s、U-235 は 1 個で 3.2e-11 J、石炭 25 MJ/kg）
export function nukeDay(kw, eff) {
  const heatKw = kw / eff;
  const J = heatKw * 1e3 * 86400;
  return { heatKw, u235Kg: (J / 3.2e-11) * (0.235 / 6.022e23), lossG: (J / 9e16) * 1e3, coalT: J / 25e6 / 1e3 };
}

// ============================ 景色（900 × 300） ============================
const W = 900;
const R = (x, y, w, h, f, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${e}/>`;
const L = (x, y, t, s = 11) => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" fill="#fff" stroke="#223" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${t}</text>`;
const P = (d, c, w = 6) => `<path class="gp-pipe" d="${d}" stroke="${c}" stroke-width="${w}"/><path class="gp-flow" d="${d}" stroke="#fff" opacity=".8"/>`;
const EDGE = 'stroke="#55606a" stroke-width="2"';
const COL = { st: '#e0563f', wt: '#3f8fd6', hot: '#f08a2c', cold: '#5b7fd0' };
const SKY = { 0: ['#8ec5ea', '#e4f1f8'], 0.5: ['#e9946a', '#f6d7ae'], 1: ['#0f1a33', '#2c3c60'] };
const fuelRods = (x, y, n, h, step = 7) => Array.from({ length: n }, (_, i) => R(x + i * step, y, 4, h, i % 2 ? '#f6b73c' : '#e8792b')).join('');

// 5 重の壁：光らせる形（景色の中）と名前
export const WALLS = [
  { k: 'pellet', t: '燃料ペレット', d: 'ウランを焼き固めた小さな粒。核分裂でできた物質の大半は、粒の中にとどまる。' },
  { k: 'clad', t: '被覆管', d: 'ペレットを縦に並べて入れる、ジルコニウム合金の細い管。気体になった物質もここで止める。' },
  { k: 'vessel', t: '圧力容器', d: '炉心と水を入れる、厚い鋼の入れ物。' },
  { k: 'cont', t: '格納容器', d: '圧力容器ごと包む、気密の大きな入れ物。蒸気や水が漏れても、外へ出さない。' },
  { k: 'bldg', t: '建屋', d: 'いちばん外側の、厚いコンクリートの建物。' },
];
const SHAPE = {
  bwr: {
    vessel: 'M126 100Q126 78 150 78T174 100V184Q174 202 150 202T126 184z',
    cont: 'M150 62c26 0 36 20 36 46 0 22 34 40 34 72 0 26-24 42-70 42s-70-16-70-42c0-32 34-50 34-72 0-26 10-46 36-46z',
    bldg: 'M40 34H260V238H40z', rod: [134, 138, 5, 38],
  },
  pwr: {
    vessel: 'M86 124Q86 104 106 104T126 124V186Q126 204 106 204T86 186z',
    cont: 'M62 238V96Q62 40 150 40T238 96V238z',
    bldg: 'M50 238V92Q50 26 150 26T250 92V238z', rod: [93, 144, 4, 38],
  },
};
function wallSvg(rx, k) {
  const S = SHAPE[rx];
  if (!S || !k) return '';
  const glow = (d) => `<path d="${d}" fill="rgba(255,176,32,.16)" stroke="#ffb020" stroke-width="5" stroke-linejoin="round"/>`;
  if (S[k]) return `<g class="gn-wall" pointer-events="none">${glow(S[k])}</g>`;
  const [x, y, n, h] = S.rod;
  const cx = x + (n * 7 - 3) / 2;
  // 燃料棒は小さいので、空の所に拡大図を出す
  let s = `<rect x="${x - 4}" y="${y - 4}" width="${n * 7 + 5}" height="${h + 8}" rx="3" fill="none" stroke="#ffb020" stroke-width="3"/><path d="M${cx + n * 3.5 + 3} ${y - 2}L272 62" stroke="#ffb020" stroke-width="2" fill="none"/>`;
  s += '<rect x="272" y="6" width="132" height="62" rx="8" fill="#fff" stroke="#ffb020" stroke-width="3"/><text x="338" y="20" font-size="10" text-anchor="middle" fill="#333">燃料棒の拡大</text>';
  const on = k === 'pellet';
  s += `<rect x="282" y="29" width="112" height="22" rx="5" fill="#dfe6eb" stroke="${on ? '#7d8893' : '#ffb020'}" stroke-width="${on ? 2 : 4}"/>`;
  for (let i = 0; i < 6; i++) s += `<rect x="${288 + i * 17}" y="33" width="15" height="14" rx="2" fill="${i % 2 ? '#f6b73c' : '#e8792b'}" stroke="${on ? '#b3261e' : '#9a5a1a'}" stroke-width="${on ? 2 : 0.6}"/>`;
  return `<g class="gn-wall" pointer-events="none">${s}<text x="338" y="63" font-size="9.5" text-anchor="middle" fill="#333">${on ? '粒＝ペレット' : '外の管＝被覆管'}</text></g>`;
}

export function nukeSceneSvg(vs, sel = null, wall = null) {
  const bw = vs.rx === 'bwr', gas = vs.rx === 'gcr', n = vs.night >= 1;
  const { st, wt, hot, cold } = COL;
  const pt = (k, b, x, y, w, h) => `<g class="gp-hit${sel === k ? ' sel' : ''}" data-k="${k}">${b}<rect class="gp-hl" x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/></g>`;
  const [a, b] = SKY[vs.night];
  let s = `<defs><linearGradient id="gnsky" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="gncon" x2="1"><stop offset="0" stop-color="#d9d6cd"/><stop offset=".5" stop-color="#f1efe8"/><stop offset="1" stop-color="#bdb9ad"/></linearGradient><linearGradient id="gnstl" x2="1"><stop offset="0" stop-color="#7d8893"/><stop offset=".45" stop-color="#cfd6dc"/><stop offset="1" stop-color="#69747f"/></linearGradient><linearGradient id="gnsea" x2="0" y2="1"><stop offset="0" stop-color="${n ? '#1d3b57' : '#4f97c4'}"/><stop offset="1" stop-color="${n ? '#10263b' : '#2d6f9a'}"/></linearGradient></defs>`;
  s += R(0, 0, W, 300, 'url(#gnsky)');
  if (n) s += [[330, 22], [398, 46], [610, 30], [700, 60], [752, 26], [868, 48], [18, 30]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1" fill="#fff" opacity=".8"/>`).join('');
  s += `<path d="M0 205Q90 150 190 190T420 165T660 185T900 150V300H0z" fill="${n ? '#24382f' : '#9dbb8c'}"/><path d="M330 215Q470 175 620 205T900 190V300H330z" fill="${n ? '#1d3027' : '#7fa572'}"/>`;
  s += R(0, 236, W, 64, n ? '#4b463d' : '#a89b84') + R(0, 236, W, 4, n ? '#625b4e' : '#c6bba6');
  // 建屋と格納容器
  if (bw) {
    s += pt('bldg', R(40, 34, 220, 204, 'url(#gncon)', 'stroke="#8f8b80"') + R(40, 34, 220, 16, '#b9c7d1') + R(50, 58, 200, 180, '#eef1f3'), 40, 34, 220, 204);
    s += pt('cv', `<path d="${SHAPE.bwr.cont}" fill="#dfe4e8" stroke="#8b96a0" stroke-width="3"/><ellipse cx="72" cy="222" rx="17" ry="11" fill="#6fb0df" stroke="#8b96a0" stroke-width="3"/><ellipse cx="228" cy="222" rx="17" ry="11" fill="#6fb0df" stroke="#8b96a0" stroke-width="3"/>`, 52, 60, 196, 176);
    s += L(150, 28, '原子炉建屋') + L(72, 206, '圧力抑制室', 9);
  } else if (gas) {
    s += pt('bldg', R(40, 40, 220, 198, 'url(#gncon)', 'stroke="#8f8b80"') + R(52, 54, 196, 184, '#eef1f3', 'stroke="#9aa3ab"'), 40, 40, 220, 198) + L(150, 32, '原子炉建屋');
  } else {
    s += pt('bldg', `<path d="${SHAPE.pwr.bldg}" fill="url(#gncon)" stroke="#8f8b80"/>`, 48, 24, 204, 216);
    s += pt('cv', `<path d="${SHAPE.pwr.cont}" fill="#eef1f3" stroke="#9aa3ab" stroke-width="2"/>`, 62, 40, 176, 198) + L(150, 20, '原子炉建屋と格納容器');
  }
  // 原子炉のまわり
  if (bw) {
    s += P('M176 104H282V78H470V150', st) + P('M560 262H300V146H172', wt, 5);
    s += pt('rcp', P('M130 178H108V206H140V190', wt, 4) + '<circle cx="108" cy="194" r="9" fill="#51616e" stroke="#fff"/>', 94, 176, 38, 34);
    s += pt('core', `<path d="${SHAPE.bwr.vessel}" fill="url(#gnstl)" ${EDGE}/><path d="M131 104Q131 84 150 84T169 104V120H131z" fill="#f6d9d3"/>${R(131, 120, 38, 64, '#8cc4ec')}${fuelRods(134, 138, 5, 38)}${[136, 146, 157, 163].map((x, i) => `<circle class="gp-flames" cx="${x}" cy="${126 + (i % 2) * 5}" r="2.4" fill="#fff"/>`).join('')}`, 122, 74, 56, 130);
    s += pt('rod', [137, 147, 157, 164].map((x) => R(x, 176, 2.6, 46, '#39434c')).join(''), 132, 203, 38, 22) + '<text x="150" y="116" font-size="9" text-anchor="middle" fill="#8a3324" pointer-events="none">蒸気</text>';
  } else {
    s += pt('rcp', P(gas ? 'M92 118H70V206H108V198' : 'M196 196V214H126V190', cold, 5) + `<circle cx="${gas ? 70 : 176}" cy="${gas ? 170 : 214}" r="9" fill="#51616e" stroke="#fff"/>`, gas ? 58 : 162, gas ? 158 : 202, 26, 24);
    s += P(gas ? 'M120 98V80H206V96' : 'M128 134H170V152H186', hot, 5) + P('M206 90V66H282V78H470V150', st) + P('M560 262H300V140H222', wt, 5);
    if (gas) s += P('M206 196V210H110V198', cold, 5);
    s += pt('core', gas ? `<circle cx="120" cy="146" r="50" fill="url(#gnstl)" ${EDGE}/>${R(90, 118, 60, 56, '#4a4f55')}${fuelRods(95, 122, 8, 48)}` : `<path d="${SHAPE.pwr.vessel}" fill="url(#gnstl)" ${EDGE}/>${R(91, 126, 30, 62, '#8cc4ec')}${fuelRods(93, 144, 4, 38)}`, gas ? 68 : 82, gas ? 94 : 100, gas ? 104 : 48, 106);
    s += pt('rod', (gas ? [98, 118, 138] : [96, 104, 112]).map((x) => R(x, 78, 2.6, gas ? 56 : 74, '#39434c')).join(''), gas ? 98 : 90, 72, gas ? 44 : 30, 28);
    s += pt('sg', `<path d="M186 104Q186 86 206 86T226 104V136L220 146V190Q220 202 206 202T192 190V146L186 136z" fill="url(#gnstl)" ${EDGE}/>${R(196, 146, 20, 44, '#8cc4ec')}<path d="M199 192V156Q206 144 213 156V192" fill="none" stroke="${hot}" stroke-width="3"/>`, 182, 82, 48, 122);
    if (!gas) s += pt('prz', `<path d="M150 134V122" stroke="${hot}" stroke-width="4"/>${R(142, 84, 17, 40, 'url(#gnstl)', 'rx="8" stroke="#55606a"')}${R(145, 104, 11, 16, '#8cc4ec')}`, 138, 80, 25, 46) + L(151, 76, '加圧器', 10);
  }
  s += L(bw ? 150 : gas ? 120 : 106, bw ? 234 : 226, '原子炉') + (bw ? '' : L(gas ? 212 : 214, gas ? 224 : 228, gas ? '熱交換器' : '蒸気発生器'));
  // タービン建屋
  s += R(318, 96, 372, 142, 'url(#gncon)', 'stroke="#8f8b80"') + R(318, 88, 372, 12, '#7d97a8') + R(328, 108, 352, 130, '#eef1f3');
  for (let i = 0; i < 11; i++) s += `<rect class="gp-win" x="${336 + i * 32}" y="112" width="18" height="10"/>`;
  s += L(560, 82, 'タービン建屋') + P('M470 78V146', st);
  if (gas) {
    s += pt('hpt', `<path d="M494 160L560 136V200L494 176z" fill="url(#gnstl)" ${EDGE}/><path d="M560 136L608 158V178L560 200z" fill="url(#gnstl)" ${EDGE}/>`, 490, 134, 122, 70) + P('M470 146V168H494', st, 4);
  } else {
    s += pt('hpt', `<path d="M430 158L462 146V190L430 178z" fill="url(#gnstl)" ${EDGE}/><path d="M462 146L494 158V178L462 190z" fill="url(#gnstl)" ${EDGE}/>`, 426, 142, 72, 52);
    s += pt('sep', P('M436 158V136H512', st, 4) + R(500, 126, 44, 18, 'url(#gnstl)', `rx="9" ${EDGE}`) + P('M544 135H566V152', st, 4), 498, 122, 50, 26);
    s += pt('lpt', `<path d="M512 160L560 134V202L512 176z" fill="url(#gnstl)" ${EDGE}/><path d="M560 134L608 160V176L560 202z" fill="url(#gnstl)" ${EDGE}/>`, 508, 148, 104, 56) + R(494, 165, 18, 6, '#5b6670');
  }
  s += R(608, 165, 16, 6, '#5b6670');
  s += pt('gen', R(624, 146, 52, 44, '#4d7f6a', 'rx="6" stroke="#2f5445" stroke-width="2"') + R(630, 152, 40, 5, '#7fb39c') + R(630, 162, 40, 5, '#7fb39c'), 620, 142, 60, 52);
  s += pt('cond', `${R(524, 206, 74, 32, '#c9d6df', EDGE)}${P('M526 222H596', wt, 4)}<path d="M596 214H716V262H760" fill="none" stroke="#4f97c4" stroke-width="7"/><path d="M596 230H704V276H760" fill="none" stroke="#7fc0dd" stroke-width="7"/>`, 520, 202, 82, 40);
  s += P('M560 238V262H300', wt, 5);
  s += (gas ? L(552, 130, 'タービン') : L(462, 206, '高圧') + L(618, 140, '低圧') + L(522, 158, '湿分分離', 9)) + L(650, 206, '発電機') + L(561, 252, '復水器');
  // 主変圧器・送電線・海
  s += '<path d="M676 168H726V196" fill="none" stroke="#8a5a2b" stroke-width="4"/>' + pt('tr', R(712, 198, 42, 40, '#6f7d88', 'rx="3" stroke="#46525c"') + [716, 724, 732, 740, 748].map((x) => R(x, 204, 3, 28, '#94a2ad')).join('') + [720, 733, 746].map((x) => R(x, 184, 4, 15, '#a4552f')).join(''), 708, 180, 50, 60) + L(733, 176, '主変圧器');
  s += `<g stroke="${n ? '#8b98a3' : '#5d6871'}" stroke-width="2.4" fill="none" pointer-events="none"><path d="M786 238L800 90L814 238M789 206L811 180M811 206L789 180M792 176L808 150M808 176L792 150M780 118H820M776 142H824"/></g><path d="M722 184Q750 150 776 142M824 142Q864 156 900 150M820 118Q864 134 900 126M735 184Q760 130 780 118" fill="none" stroke="${n ? '#8b98a3' : '#39434c'}" stroke-width="1.4" pointer-events="none"/>`;
  s += pt('sea', '<path d="M756 252H900V300H748z" fill="url(#gnsea)"/><path class="gp-wave" d="M770 266q8-5 16 0t16 0 16 0 16 0 16 0 16 0 16 0" fill="none" stroke="#cfe8f5" stroke-width="1.6"/>' + L(838, 288, '海水'), 750, 252, 148, 46);
  return s + wallSvg(vs.rx, wall);
}

// ============================ 部品の説明 ============================
export function nukePartInfo(vs, k) {
  const { rx, V } = vs;
  const bw = rx === 'bwr', gas = rx === 'gcr';
  const rpm = Math.round((120 * vs.hz) / 4);
  const d = V && vs.running ? nukeDay(vs.out, vs.eff) : null;
  const heat = d ? [['炉でつくる熱', `${num(d.heatKw / 1000)} MW`]] : [];
  const T = {
    core: {
      bwr: { t: '原子炉（圧力容器）', d: '核分裂の熱で、水をそのまま沸騰させる。約 7 MPa・286 ℃ の蒸気が、上からタービンへ行く。', v: heat },
      pwr: { t: '原子炉（圧力容器）', d: '核分裂の熱で、水を約 325 ℃ にする。約 15 MPa で押さえているので、沸騰しない。水は熱を運び、中性子を遅くする役もする。', v: heat },
      gcr: { t: '原子炉', d: '天然ウランの燃料を黒鉛の中に並べ、炭酸ガスで熱を運ぶ。黒鉛が中性子を遅くする。' },
    },
    rod: {
      bwr: { t: '制御棒（下から）', d: '中性子を吸って出力を下げる。上には蒸気の水を切る装置があるので、下から入れる。ふだんの出力は、水の流量を変えて調整する。' },
      pwr: { t: '制御棒（上から）', d: '中性子を吸って出力を下げる。電源が切れると、自分の重さで落ちて止まる。長い期間の調整は、水に溶かしたほう素の濃さでする。' },
      gcr: { t: '制御棒（上から）', d: '中性子を吸って出力を下げる。' },
    },
    sg: {
      pwr: { t: '蒸気発生器', d: '原子炉を通った水（一次系）の熱だけを、細い管ごしに別の水（二次系）へ渡して蒸気にする。タービンへ行く水は、原子炉を通らない。' },
      gcr: { t: '熱交換器', d: '炭酸ガスの熱で水を沸かし、蒸気にする。' },
    },
    prz: { pwr: { t: '加圧器', d: '一次系の圧力を約 15 MPa に保つ。電気ヒータで温めて上げ、水を吹いて下げる。' } },
    rcp: {
      bwr: { t: '再循環ポンプ', d: '炉の中の水を回す。流量を増やすと泡（ボイド）が減り、中性子がよく遅くなって出力が上がる。' },
      pwr: { t: '一次冷却材ポンプ', d: '一次系の水を、原子炉と蒸気発生器の間で回す。' },
      gcr: { t: 'ガス循環機', d: '炭酸ガスを、原子炉と熱交換器の間で回す。' },
    },
    cv: {
      bwr: { t: '原子炉格納容器', d: '圧力容器を包む入れ物。下の輪の形の圧力抑制室に水があり、漏れた蒸気を冷やして圧力を下げる。', u: [UN.g9, UN.d3, UN.d2] },
      pwr: { t: '原子炉格納容器', d: '圧力容器・蒸気発生器・加圧器をまとめて包む、大きな入れ物。中が広いので、漏れた蒸気の圧力が上がりにくい。', u: [UN.g9, UN.d3, UN.d2] },
    },
    bldg: { t: '原子炉建屋', d: gas ? '原子炉を厚いコンクリートで囲む建物。' : '格納容器を囲む、厚いコンクリートの建物。5 重の壁のいちばん外側。', u: [UN.g9, UN.d3, UN.d2] },
    hpt: gas
      ? { t: 'タービン', d: '熱交換器で作った蒸気で回す。' }
      : { t: '高圧タービン', d: '乾いた飽和蒸気が入る。火力のように過熱していないので、膨らむとすぐに湿る。', v: [['入口の蒸気', `${V.P.toFixed(1)} MPa（ゲージ圧）・約 ${V.ts} ℃`]] },
    sep: gas ? null : { t: '湿分分離器', d: '高圧タービンを出た蒸気の水滴（約 14%）を取り除く。取らないと、低圧タービンの出口で 4 分の 1 が水になり、羽根を傷める。' },
    lpt: gas ? null : { t: '低圧タービン', d: '蒸気の圧力が低くて量が多いので、羽根が長い。回る速さは火力の半分。', v: [['回転数', `${num(rpm)} rpm（${vs.hz} Hz）`]] },
    gen: gas
      ? { t: '発電機', d: 'タービンの力を電気に変える。', v: [['いまの出力', Gm.fmtKw(vs.out)]] }
      : { t: '発電機（4 極）', d: '火力の半分の速さで回るので、極を 2 倍の 4 極にして 50・60 Hz を作る。', v: [['いまの出力', Gm.fmtKw(vs.out)], ['回転数', `120 × ${vs.hz} ÷ 4 ＝ ${num(rpm)} rpm`]] },
    cond: { t: '復水器', d: gas ? '蒸気を海水で冷やして水に戻す。' : '蒸気を海水で冷やして水に戻す。原子炉の熱の約 3 分の 2 は、ここから海へ出る。', v: d ? [['海へ出る熱', `${num((d.heatKw - vs.out) / 1000)} MW`]] : [] },
    sea: { t: '冷却水の海', d: '復水器を冷やす水をたくさん使うので、日本の原子力発電所は海沿いにある。' },
    tr: { t: '主変圧器', d: '発電機の電圧を、送電線の電圧まで上げる。' },
  };
  const x = T[k] && ('t' in T[k] ? T[k] : T[k][rx]);
  return x ? { v: [], u: NUKE_UNITS, ...x } : null;
}

// ============================ 上の帯 ============================
export function nukeTsHtml(vs) {
  const c = vs.V;
  if (!c) return '';
  const X = (s) => 30 + (s / 9.2) * 304, Y = (t) => 178 - (t / 400) * 168;
  const pl = (a, m = 'M') => a.map((p, i) => `${i ? 'L' : m}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('');
  const liq = SAT_LIQ.filter((p) => p[1] >= 33 && p[1] <= c.ts);
  const vap = [...SAT_VAP].sort((a, b) => b[1] - a[1]);
  let s = `<path d="${pl(SAT_LIQ)}${pl(vap, 'L')}" fill="rgba(140,132,120,.17)" class="gp-dome"/>`;
  s += [0, 100, 200, 300].map((t) => `<path d="M30 ${Y(t)}H334" class="gp-grid"/><text x="27" y="${Y(t) + 3}" text-anchor="end" class="gp-ax">${t}</text>`).join('');
  s += [0, 2, 4, 6, 8].map((x) => `<text x="${X(x)}" y="190" text-anchor="middle" class="gp-ax">${x}</text>`).join('');
  s += '<text x="2" y="8" class="gp-ax">温度 T ℃</text><text x="334" y="200" text-anchor="end" class="gp-ax">エントロピー s kJ/(kg·K)</text>';
  s += `<path d="${pl(liq)}L${X(c.sf)} ${Y(c.ts)}L${X(c.sg)} ${Y(c.ts)}L${X(c.m)} ${Y(180)}L${X(6.585)} ${Y(180)}L${X(7.0)} ${Y(33)}L${X(0.476)} ${Y(33)}Z" class="gp-seg" style="fill:rgba(242,183,5,.18)" stroke-linejoin="round"/>`;
  s += `<text x="${X(4.45)}" y="${Y(c.ts) - 5}" text-anchor="middle" class="gp-ptl">炉${vs.rx === 'pwr' ? 'の熱' : ''}で沸騰 約 ${c.ts} ℃</text><text x="${X(6.7)}" y="${Y(180) + 3}" class="gp-ptl">湿分分離</text><text x="${X(3.6)}" y="${Y(33) - 5}" text-anchor="middle" class="gp-ptl">復水器 33 ℃</text>`;
  return `<svg class="gp-ts" viewBox="0 0 340 204" role="img" aria-label="T-s 線図">${s}</svg><p class="gp-note">蒸気は ${c.P.toFixed(1)} MPa（ゲージ圧）・約 ${c.ts} ℃ の飽和蒸気。火力は 540 ℃ 前後まで過熱するが、原子炉の蒸気は飽和のまま。上の温度が低いので、熱効率は 3 分の 1 ほどにとどまる。</p>`;
}
export function nukeEffHtml(vs) {
  const c = vs.V;
  const now = `いまは${vs.p.proto ? '試作なので下限のまま' : `原子力の定着で、下限 ${pct(vs.lo)} から上限へ ${Math.round(vs.perf * 100)}% 近づいて`} <b>${pct(vs.eff)}</b>（定着と研究開発の上乗せ込み）。`;
  if (!c) return `<p class="gp-big">送電端の熱効率：下限 ${pct(vs.lo)}・上限 <b>${pct(vs.hi)}</b></p><p class="gp-note">${now}</p>`;
  const row = (nm, v) => `<div class="gp-crow"><span>${nm}</span><span class="gp-cbar"><i style="width:${(v * 100).toFixed(1)}%"></i></span><b>${pct(v)}</b></div>`;
  return `<p class="gp-note">送電端の熱効率 ＝ 熱サイクル × 発電機 ×（1 − 所内率）。燃やさないので、煙突へ逃げる熱（ボイラ効率）がない。</p>
    ${row('熱サイクル', c.cyc)}${row('発電機', c.gen)}${row('1 − 所内率', 1 - vs.aux)}
    <p class="gp-big">${pct(c.cyc)} × ${pct(c.gen)} × ${pct(1 - vs.aux)} ＝ <b>${pct(vs.hi)}</b>（この発電所の上限）</p>
    <p class="gp-note">${now}所内率 ${pct(vs.aux)} は、上限の効率から逆算した値。</p>`;
}
export function nukeHeatHtml(vs) {
  const use = vs.running;
  const kw = use ? vs.out : vs.p.kw;
  const row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
  const head = `<p class="gp-note">${use ? 'いまの出力' : '定格'}（${Gm.fmtKw(kw)}・熱効率 ${pct(vs.eff)}）で 1 日動かすと</p>`;
  if (!vs.V) return `${head}<table class="gp-mt"><tbody>${row('1 日の発電量', `${num((kw * 24) / 1000)} MWh`)}${row('燃料費', `${vs.cost.toFixed(2)} 円/kWh`)}</tbody></table>`;
  const d = nukeDay(kw, vs.eff);
  return `${head}<table class="gp-mt"><tbody>${row('原子炉の熱', `${num(d.heatKw / 1000)} MW`)}${row('海へ出る熱', `${num((d.heatKw - kw) / 1000)} MW`)}${row('核分裂するウラン 235', `${d.u235Kg.toFixed(2)} kg`)}${row('減る重さ（E＝mc²）', `${d.lossG.toFixed(2)} g`)}${row('同じ熱を石炭で作ると', `約 ${num(d.coalT / 10) === '0' ? num(d.coalT) : (Math.round(d.coalT / 10) * 10).toLocaleString('ja-JP')} t`)}</tbody></table><p class="gp-note">燃料費 ${vs.cost.toFixed(2)} 円/kWh。ウラン 235 が 1 kg 核分裂すると、石炭 約 3,300 t 分の熱が出る。</p>`;
}

// ============================ 安全のしくみ ============================
const SAFE3 = [
  ['止める', { bwr: '制御棒を一気に入れて、核分裂の連鎖を止める。だめなときは、ほう酸水を入れて中性子を吸わせる。', pwr: '制御棒を一気に落として、核分裂の連鎖を止める。ほう酸水を入れて中性子を吸わせることもできる。', gcr: '制御棒を一気に入れて、核分裂の連鎖を止める。' }],
  ['冷やす', { bwr: '止めたあとも、核分裂でできた物質から熱（崩壊熱）が出つづける。だから、止めてからも水を送り続ける。', gcr: '止めたあとも、核分裂でできた物質から熱（崩壊熱）が出つづける。だから、止めてからも冷やし続ける。' }],
  ['閉じ込める', { bwr: '放射性物質を、5 重の壁で外へ出さない。', gcr: '放射性物質を、原子炉と建屋で外へ出さない。' }],
];
export function nukeSafetyHtml(vs, wall = null) {
  const w = WALLS.find((x) => x.k === wall);
  const walls = vs.rx === 'gcr' ? '' : `<p><b>5 重の壁</b>（押すと、景色の中で光る）</p><div class="gn-walls">${WALLS.map((x, i) => `<button type="button" class="btn small${x.k === wall ? ' on' : ''}" data-wall="${x.k}" aria-pressed="${x.k === wall}">${i + 1} ${x.t}</button>`).join('')}</div><p class="gn-walld" aria-live="polite">${w ? `<b>${w.t}</b>：${w.d}` : '内側から順に 5 つ。1 つが壊れても、次の壁で止める。'}</p>`;
  return `${walls}${SAFE3.map(([t, d]) => `<p><b>${t}</b>：${d[vs.rx] || d.bwr}</p>`).join('')}`;
}

// ============================ 画面 ============================
const POS = { core: 120, rod: 120, cv: 150, bldg: 150, sg: 206, prz: 150, rcp: 130, hpt: 470, sep: 522, lpt: 560, gen: 650, cond: 561, tr: 733, sea: 838 };
let active = null;
export function closeNukeView() {
  if (!active) return;
  const a = active;
  active = null;
  clearInterval(a.timer);
  a.io?.disconnect();
  document.removeEventListener('keydown', a.onKey);
  a.ov.remove();
  a.onClose?.();
}
export function openNukeView({ getGrid, getLc, plantId, unitButtons = () => '', onGoUnit = null, onClose = null, onSwitchPlant = null } = {}) {
  closeNukeView();
  const p0 = (getGrid().plants || []).find((x) => x.id === plantId);
  if (p0?.type !== 'nuclear') return false;
  const S = { id: plantId, tab: 'ts', sel: null, wall: null, key: '' };
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gplant gnuke';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', '発電所を見る');
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head"><button class="back gm-back" type="button" data-gpclose>‹ 戻る</button><div class="gm-title"><b>発電所を見る${info('reactor')}</b><small data-gp="sub"></small></div></header>
    <div class="gm-body gp-body" data-gp="body">
      <div class="gp-chips" data-gp="chips"></div>
      <div class="gp-pick" data-gp="pick"></div>
      <div class="gp-band"><div class="gm-tabs" role="tablist" data-gp="tabs"></div><div class="gm-pane gp-pane" data-gp="pane"></div></div>
      <div class="gp-scene" data-gp="scene"><svg class="gp-sc" data-gp="svg" viewBox="0 0 ${W} 300" style="width:${W}px" role="img" aria-label="原子力発電所の断面"></svg></div>
      <p class="gp-hint" data-gp="hint"></p>
      <details class="gp-sec" data-gp="safesec"><summary>安全のしくみ <small>止める・冷やす・閉じ込める</small></summary><div data-gp="safe"></div></details>
      <details class="gp-sec" data-gp="runsec"><summary>数字で見る運転 <small>起動・最低出力・定期検査</small></summary><div data-gp="run"></div></details>
      <div class="gm-units" data-gp="units"></div>
    </div>
    <div class="gp-sheet" data-gp="sheet" aria-live="polite"></div>
  </div>`;
  document.body.append(ov);
  const $ = (n) => ov.querySelector(`[data-gp="${n}"]`);
  let vs = null;
  const calc = () => {
    const p = (getGrid().plants || []).find((x) => x.id === S.id);
    return (vs = p ? nukeViewState(getGrid(), getLc(), p) : null);
  };
  function renderHead() {
    $('sub').textContent = `${vs.siteName}の${vs.R.short} ${Gm.fmtKw(vs.p.kw)} ・ ${Gm.ERAS[(vs.era || 1) - 1]?.name || ''}`;
    const chip = (a, b) => `<span class="gp-chip">${a} <b>${b}</b></span>`;
    $('chips').innerHTML = [
      vs.running ? '' : `<span class="gp-chip gp-stopc">${vs.insp ? `定期検査（あと ${vs.inspLeft} 日）` : esc(vs.label)}</span>`,
      chip('出力', `${Gm.fmtKw(vs.out)}／${Gm.fmtKw(vs.p.kw)}`),
      chip('送電端', `${pct(vs.eff)}・上限 ${pct(vs.hi)}`),
      chip('燃料費', `${vs.cost.toFixed(2)} 円/kWh`),
    ].join('');
    const list = (getGrid().plants || []).filter((x) => x.site === vs.p.site && Gm.plantViewable(x)).sort((a, b) => b.kw - a.kw);
    $('pick').innerHTML = list.length > 1 ? list.map((x, i) => `<button type="button" class="btn small${x.id === S.id ? ' on' : ''}" data-gppick="${x.id}">#${i + 1} ${esc(Gm.rxOf(x)?.short || Gm.PLANTS[x.type].short)} ${Gm.fmtKw(x.kw)}</button>`).join('') : '';
    $('pick').hidden = list.length < 2;
  }
  function renderBand() {
    const tabs = [...(vs.V ? [['ts', 'T-s 線図']] : []), ['eff', '熱効率'], ['heat', vs.V ? '熱とウラン' : '発電量']];
    if (!tabs.some(([k]) => k === S.tab)) S.tab = tabs[0][0];
    $('tabs').innerHTML = tabs.map(([k, n]) => `<button type="button" role="tab" data-gptab="${k}" class="${S.tab === k ? 'on' : ''}" aria-selected="${S.tab === k}">${n}</button>`).join('');
    $('pane').classList.toggle('gn-low', !vs.V);
    $('pane').innerHTML = S.tab === 'ts' ? nukeTsHtml(vs) : S.tab === 'eff' ? nukeEffHtml(vs) : nukeHeatHtml(vs);
  }
  function renderRun() {
    $('run').innerHTML = nukeRunHtml(vs);
    $('units').innerHTML = unitButtons(NUKE_UNITS);
  }
  const renderSafe = () => ($('safe').innerHTML = nukeSafetyHtml(vs, S.wall));
  const sceneKey = () => `${S.id}|${vs.rx}|${vs.night}|${S.wall || ''}`;
  function sceneClass() {
    const svg = $('svg');
    svg.setAttribute('class', ['gp-sc', 'gp-inside', vs.running ? 'gp-run' : 'gp-stop', vs.night >= 1 ? 'gp-lit' : ''].filter(Boolean).join(' '));
    $('hint').textContent = `横に動かせます。部品を押すと説明。赤＝蒸気・青＝水${vs.rx === 'pwr' ? '・橙＝炉を通る水' : vs.rx === 'gcr' ? '・橙＝炭酸ガス' : ''}。${vs.running ? '' : vs.insp ? `いまは定期検査（あと ${vs.inspLeft} 日）なので、流れは止まっている。` : `いまは${vs.label}なので、流れは止まっている。`}`;
  }
  function renderScene() {
    $('svg').innerHTML = nukeSceneSvg(vs, S.sel, S.wall);
    S.key = sceneKey();
    sceneClass();
  }
  const markSel = () => $('svg').querySelectorAll('.gp-hit').forEach((el) => el.classList.toggle('sel', el.dataset.k === S.sel));
  function scrollTo(k, smooth = true) {
    const sc = $('scene');
    if (POS[k] != null) sc.scrollTo({ left: Math.max(0, POS[k] - sc.clientWidth / 2), behavior: smooth ? 'smooth' : 'auto' });
  }
  function closeSheet() {
    $('sheet').classList.remove('on');
    S.sel = null;
    markSel();
  }
  function openPart(k) {
    const x = nukePartInfo(vs, k);
    if (!x) return;
    if (S.sel === k && $('sheet').classList.contains('on')) return closeSheet();
    S.sel = k;
    markSel();
    $('sheet').innerHTML = `<h3>${esc(x.t)}<button type="button" class="gp-x" data-gpx aria-label="閉じる">×</button></h3><p>${esc(x.d)}</p>
      ${x.v.length ? `<dl>${x.v.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}${unitButtons(x.u)}`;
    $('sheet').classList.add('on');
  }
  function renderAll(first) {
    if (!calc()) return closeNukeView();
    renderHead();
    renderBand();
    renderScene();
    renderSafe();
    renderRun();
    if (first) requestAnimationFrame(() => scrollTo('core', false));
  }
  function tick() {
    if (!active || active.ov !== ov || !ov.isConnected) return;
    if (!calc()) return closeNukeView();
    renderHead();
    if (S.tab !== 'ts') renderBand();
    renderRun();
    if (sceneKey() !== S.key) renderScene();
    else sceneClass();
  }
  ov.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-gpclose]')) return closeNukeView();
    if (t.closest('[data-gpx]')) return closeSheet();
    const ug = t.closest('[data-unitgo]');
    if (ug) {
      closeNukeView();
      return onGoUnit?.(ug.dataset.unitgo);
    }
    const pk = t.closest('[data-gppick]');
    if (pk) {
      const np = (getGrid().plants || []).find((x) => x.id === pk.dataset.gppick);
      if (!np) return;
      if (np.type !== 'nuclear') {
        closeNukeView();
        return onSwitchPlant?.(np.id);
      }
      Object.assign(S, { id: np.id, sel: null, wall: null });
      $('sheet').classList.remove('on');
      return renderAll(true);
    }
    const tb = t.closest('[data-gptab]');
    if (tb) {
      S.tab = tb.dataset.gptab;
      return renderBand();
    }
    const wb = t.closest('[data-wall]');
    if (wb) {
      S.wall = S.wall === wb.dataset.wall ? null : wb.dataset.wall;
      if (S.sel) closeSheet();
      renderScene();
      renderSafe();
      if (S.wall) $('scene').scrollTo({ left: S.wall === 'pellet' || S.wall === 'clad' ? 60 : 0, behavior: 'smooth' });
      ov.querySelector(`[data-wall="${wb.dataset.wall}"]`)?.focus({ preventScroll: true });
      return;
    }
    const h = t.closest('.gp-hit');
    if (h) return openPart(h.dataset.k);
  });
  const onKey = (e) => {
    if (e.key === 'Escape') closeNukeView();
  };
  document.addEventListener('keydown', onKey);
  // 動きは景色が見えている間だけ
  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((es) => es.forEach((en) => $('svg')?.classList.toggle('gp-paused', !en.isIntersecting)));
    io.observe($('scene'));
  }
  active = { ov, onClose, onKey, io, timer: setInterval(tick, 3000) };
  renderAll(true);
  return true;
}
export function nukeRunHtml(vs) {
  const days = Gm.nucInspDays(vs.p);
  const man = (v) => (v >= 1e8 ? `${(v / 1e8).toFixed(2)} 億円` : `${num(v / 1e4)} 万円`);
  return `<p><b>起動</b>：${vs.D.start} 時間・起動費 ${man(vs.start.now)}。温度と出力をゆっくり上げるので、火力より長くかかる。</p>
    <p><b>最低出力</b>：定格の ${Math.round(vs.D.min * 100)}%。${esc(Gm.GOV_NUC_WHY)}。昼も夜も同じ出力で動かし、需要の増減はほかの発電所が受け持つ。</p>
    <p><b>定期検査</b>：1 年（672 日）に 1 回、${days} 日止める${vs.insp ? `（いま検査中・あと ${vs.inspLeft} 日）` : ''}。1 年のうち動けるのは、長くて ${pct(1 - days / 672)}。</p>`;
}
// 建てる画面の小さな絵（52×46）
export function rxIconSvg(rx) {
  const f = (x, y, n, h) => Array.from({ length: n }, (_, i) => R(x + i * 4, y, 2.4, h, i % 2 ? '#f6b73c' : '#e8792b')).join('');
  const box = '<rect x="2" y="3" width="48" height="40" rx="6" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5"/>';
  const b = {
    bwr: `<path d="M17 14Q17 7 25 7T33 14V34Q33 40 25 40T17 34z" fill="#9fc9ea" stroke="#55606a" stroke-width="1.6"/><path d="M18 14Q18 8 25 8T32 14V18H18z" fill="#f6d9d3"/>${f(20, 21, 3, 12)}<path d="M33 13H49" stroke="#e0563f" stroke-width="3"/><path d="M33 26H49" stroke="#3f8fd6" stroke-width="3"/>`,
    pwr: `<path d="M8 18Q8 12 14 12T20 18V34Q20 39 14 39T8 34z" fill="#9fc9ea" stroke="#55606a" stroke-width="1.6"/>${f(10.5, 22, 2, 11)}<path d="M20 19H30M20 32H30" stroke="#f08a2c" stroke-width="3"/><path d="M30 14Q30 9 35 9T40 14V34Q40 39 35 39T30 34z" fill="#cfd6dc" stroke="#55606a" stroke-width="1.6"/><path d="M33 34V21Q35 17 37 21V34" fill="none" stroke="#f08a2c" stroke-width="2"/><path d="M40 14H49" stroke="#e0563f" stroke-width="3"/><path d="M40 29H49" stroke="#3f8fd6" stroke-width="3"/>`,
    gcr: `<circle cx="18" cy="24" r="13" fill="#cfd6dc" stroke="#55606a" stroke-width="1.6"/>${R(10, 16, 16, 16, '#4a4f55')}${f(11.6, 17, 4, 14)}<path d="M29 18H36M29 31H36" stroke="#f08a2c" stroke-width="3"/><rect x="36" y="11" width="8" height="27" rx="3" fill="#cfd6dc" stroke="#55606a" stroke-width="1.6"/><path d="M44 15H50" stroke="#e0563f" stroke-width="3"/>`,
  }[rx];
  return `<svg class="gt-ico" viewBox="0 0 52 46" aria-hidden="true">${box}${b || ''}</svg>`;
}
