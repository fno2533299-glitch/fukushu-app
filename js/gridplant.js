// 1.35.0 発電所を見る（火力）：町を見るの形の横長の景色（外観／中を見る）・T-s 線図・効率の鎖・燃料の量・部品の説明
// 見本：試作/発電所を見る_試作_v2.html（本番の絵は町を見るの家・記念の建物と同じくらい描き込む）。
// 入口（町を見る・地点の詳細・地点のメニュー）から動的 import('./gridplant.js') で開く。計算は変えない（見せるだけ）
// 効率の鎖・燃料の量は griddata.js の PLANT_VIEW・plantChain・plantFuelTph、蒸気の値は gridplantts.js（生成物。手で直さない）
import * as Gm from './grid.js';
import { PLANT_TS, SAT_LIQ, SAT_VAP } from './gridplantts.js';
import { info } from './help.js';
import { seePlant } from './gridsnd.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const num = (x) => Math.round(x).toLocaleString('ja-JP');
const yenTxt = (v) => (v >= 1e8 ? `${(v / 1e8).toFixed(2).replace(/\.?0+$/, '')} 億円` : v >= 1e4 ? `${num(v / 1e4)} 万円` : `${num(v)} 円`);
const mpa = (P) => (P >= 1 ? `${P} MPa` : `${Math.round(P * 1000)} kPa`);
const nightOf = (t) => {
  const h = ((t % 24) + 24) % 24;
  return h >= 18 || h <= 5 ? 1 : h === 17 || h === 6 ? 0.5 : 0;
};

// ---- 単元（発変電工学 U05・U06・U07、発電機・調速機は U01 も、主変圧器は U12。電験 電力の火力・機械の同期機） ----
const UN = {
  g1: 'generation-U01', g5: 'generation-U05', g6: 'generation-U06', g7: 'generation-U07', g12: 'generation-U12',
  d3: 'denken3-denryoku-U02', d2: 'denken2-denryoku-U02', k3: 'denken3-kikai-U03', k2: 'denken2-kikai-U03', k4: 'denken3-kikai-U04',
  dc1: 'denken3-kikai-U01', dcr: 'denken3-riron-U03',
};
export const PLANT_UNITS = [UN.g5, UN.g6, UN.g7, UN.d3, UN.d2];
const unitsOf = (...u) => [...new Set([...u, UN.d3, UN.d2])];

// ---- 景色の形（x は種類で同じ。高さだけ変える）。bt：ボイラ建屋の上・st：煙突の上・tb：タービン建屋の壁の上 ----
const LAYOUT = {
  acCoal: { bt: 112, st: 70, tb: 172 },
  bigCoal: { bt: 34, st: 12, tb: 150 },
  oilFire: { bt: 26, st: 8, tb: 146 },
  lngFire: { bt: 20, st: 4, tb: 140 },
};
// 部品の真ん中の x（区間や部品を押したとき、そこまで横に動かす）
const POS = {
  ship: 76, train: 80, tanker: 76, lngship: 76, coalyard: 236, oiltank: 231, lngtank: 225, vap: 306, mill: 338,
  furnace: 388, drum: 388, once: 388, sh: 372, rh: 407, eco: 479, aph: 479, boilerB: 400, esp: 541, stack: 591,
  hpt: 658, lpt: 712, gen: 778, exc: 813, gov: 640, cond: 718, pump: 640, fwh: 590, turbineB: 718, tr: 847, tower: 918, sea: 76, river: 480,
  kikan: 185, dcboiler: 185, engine: 320, dcgen: 435, dcline: 545, engineB: 365,
};
const PT_NAME = { A: '復水（給水ポンプの入口）', B: '給水（ボイラの入口）', C: '主蒸気（タービンの入口）', R1: '高圧タービンの出口', R2: '再熱した蒸気', D: 'タービンの出口（復水器へ）' };
const PT_LAB = { A: 'A', B: 'B', C: 'C', R1: 'R₁', R2: 'R₂', D: 'D' };

// ---- T-s の区間の意味と、対応する部品（試作 v2 の SEG・PART_SEG） ----
export const SEG = {
  pump: { t: 'A→B 給水ポンプでボイラの圧力まで押す（水はほとんど縮まないので、線は点のように短い）', part: 'pump' },
  fwh: { t: 'A→B 給水ポンプで押し、給水加熱器で温める（タービンから抜いた蒸気の熱。液体のまま）', part: 'fwh' },
  eco: { t: 'B→ 節炭器と火炉で沸点まで温める（まだ液体）', part: 'eco' },
  furnace: { t: '火炉の水管で沸騰。温度は一定のまま、水が蒸気に変わる（横にまっすぐ）', part: 'furnace' },
  sh: { t: '→C 過熱器で過熱蒸気にする（気体）', part: 'sh' },
  once: { t: 'B→C 貫流ボイラで温める。臨界より上なので沸騰せず、液体から気体へ連続して変わる', part: 'once' },
  hpt: { t: 'C→R₁ 高圧タービンで膨らんで仕事をする（ほぼ縦＝断熱。85% なので少し右へ）', part: 'hpt' },
  rh: { t: 'R₁→R₂ 再熱器で温め直す', part: 'rh' },
  lpt: { t: '→D タービンで膨らんで仕事をする（ほぼ縦＝断熱。85% なので少し右へ）', part: 'lpt' },
  cond: { t: 'D→A 復水器で冷やして水に戻す。温度は一定のまま、蒸気が水に変わる', part: 'cond' },
};
const PART_SEG = { pump: 'fwh', fwh: 'fwh', eco: 'eco', furnace: 'furnace', drum: 'furnace', sh: 'sh', once: 'once', hpt: 'hpt', rh: 'rh', lpt: 'lpt', cond: 'cond' };
// その方式で部品に対応する区間（なければ null）
export function segOfPart(cycKey, part) {
  const ts = PLANT_TS[cycKey];
  if (!ts) return null;
  const has = (k) => ts.segs.some((s) => s.k === k);
  if (part === 'pump') return has('pump') ? 'pump' : has('fwh') ? 'fwh' : null;
  if ((part === 'furnace' || part === 'drum') && !has('furnace')) return has('once') ? 'once' : null;
  const k = PART_SEG[part];
  return k && has(k) ? k : null;
}
export function partOfSeg(cycKey, seg) {
  const p = SEG[seg]?.part || null;
  if (p === 'fwh' && !(Object.keys(PLANT_TS[cycKey]?.bleed || {}).length)) return 'pump';
  return p;
}

// ---- いまの値（計算は今のまま。plantEff・fuelPrice・plantStatus） ----
export function plantViewState(g, lc, p) {
  const t = g.t;
  const D = Gm.PLANTS[p.type];
  const V = Gm.PLANT_VIEW[p.type];
  const cyc = Gm.plantCyc(p); // 1.36.0 改造した方式（なければ建てたとき）
  const ts = cyc ? PLANT_TS[cyc] : null;
  const chain = Gm.plantChain(p);
  const status = Gm.plantStatus(g, lc, p);
  const out = Math.max(0, g.last?.plants?.[p.id] || 0);
  const running = Gm.plantReady(p, t) && out > 1e-6;
  const load = p.kw > 0 ? Math.min(1, out / p.kw) : 0;
  const eff = Gm.plantEff(p, lc, g);
  const lo = Gm.plantLo(p);
  const hi = Gm.plantTop(p);
  const perf = hi > lo ? Math.max(0, Math.min(1, (eff - lo) / (hi - lo))) : 1;
  const fuel = Gm.plantFuel(p);
  const min = Gm.plantMin(p);
  const cost = Gm.fuelPrice(g, t, p.site, fuel) / eff;
  const node = Gm.nodeOf(g, p.site);
  const coast = fuel !== 'coal' || (node?.tags || []).includes('coast');
  const k = min < 1 ? Math.max(0, Math.min(1, (load - min) / (1 - min))) : 1;
  return {
    p, t, type: p.type, D, V, cyc, ts, chain, status, out, running, load, eff, lo, hi, perf, fuel, min, cost, coast,
    h2: !!p.h2,
    low: !!p.low,
    fresh: p.modLast && t - p.modLast.t < 72 ? p.modLast.key : null, // 改造したばかりの部品を光らせる
    siteName: node?.name || p.site,
    era: g.era || 1,
    hz: p.hz || g.hz || 50,
    night: nightOf(t),
    tph: Gm.plantFuelTph(p, out, eff),
    tphRated: Gm.plantFuelTph(p, p.kw, eff),
    flow: running ? 2 - k : 0, // 流れ 1 周の秒数（定格 1 秒・最低出力 2 秒）
    flame: running ? 0.6 + 0.4 * load : 0,
    gov: D.ac ? Gm.plantGov(p) : null,
    start: Gm.startInfo(g, lc, p), startWhy: Gm.startWhy(g),
    haul: Gm.fuelHaul(g, p.site, fuel),
    fuelPlan: g.fuelPlan === 'spot' ? 'スポット' : '契約',
    unitPrice: Gm.fuelPrice(g, t, null, fuel),
  };
}

// ============================ 景色 ============================
const R = (x, y, w, h, f, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${f.startsWith('.') ? `class="${f.slice(1)}"` : `fill="${f}"`} ${e}/>`;
const lb = (x, y, t, anchor = 'middle', cls = 'gp-lb') => `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${t}</text>`;
const hit = (k, body, box, sel, extra = '') => `<g class="gp-hit${sel === k ? ' sel' : ''}${extra}" data-k="${k}">${body}<rect class="gp-hl" x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" rx="3"/></g>`;
const pipe = (d, col, flowCol, w = 3.4) => `<path class="gp-pipe" stroke="${col}" stroke-width="${w}" d="${d}"/><path class="gp-flow" stroke="${flowCol}" d="${d}"/>`;
// 窓の並び（夜は動いていれば灯る）
function wins(x0, y0, nx, ny, dx, dy, w, h) {
  let s = '';
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) s += `<rect class="gp-win" x="${x0 + i * dx}" y="${y0 + j * dy}" width="${w}" height="${h}" rx=".8"/>`;
  return s;
}
const SKY = { 0: ['#8ec5ea', '#e4f1f8'], 0.5: ['#e9946a', '#f6d7ae'], 1: ['#0f1a33', '#2c3c60'] };
function skyDefs(W, night) {
  const [a, b] = SKY[night];
  return `<defs>
    <linearGradient id="gpsky" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
    <linearGradient id="gpsea" x2="0" y2="1"><stop offset="0" stop-color="${night ? '#1d3b57' : '#4f97c4'}"/><stop offset="1" stop-color="${night ? '#10263b' : '#2d6f9a'}"/></linearGradient>
    <linearGradient id="gpwa" x2="1"><stop offset="0" stop-color="#ece6d9"/><stop offset=".75" stop-color="#ddd4c1"/><stop offset="1" stop-color="#c9bfa9"/></linearGradient>
    <linearGradient id="gpwb" x2="1"><stop offset="0" stop-color="#e3eaee"/><stop offset=".8" stop-color="#cdd6dd"/><stop offset="1" stop-color="#b8c3cc"/></linearGradient>
    <linearGradient id="gpstk" x2="1"><stop offset="0" stop-color="#f1ede4"/><stop offset=".6" stop-color="#ddd6c8"/><stop offset="1" stop-color="#bdb5a5"/></linearGradient>
    <linearGradient id="gptank" x2="1"><stop offset="0" stop-color="#f4f3ef"/><stop offset=".7" stop-color="#dcdad2"/><stop offset="1" stop-color="#b9b6ab"/></linearGradient>
    <linearGradient id="gpbrick" x2="1"><stop offset="0" stop-color="#a5533a"/><stop offset="1" stop-color="#83402c"/></linearGradient>
    <radialGradient id="gpglow"><stop offset="0" stop-color="#ffd36b" stop-opacity=".55"/><stop offset="1" stop-color="#ffd36b" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${W}" height="300" fill="url(#gpsky)"/>
  ${night >= 1
    ? `<circle cx="${W - 70}" cy="38" r="12" fill="#f4f0d8"/><circle cx="${W - 64}" cy="34" r="11" fill="${SKY[1][0]}"/>${Array.from({ length: 22 }, (_, i) => `<circle cx="${(i * 137 + 19) % W}" cy="${(i * 53 + 11) % 110 + 6}" r="${i % 3 ? 0.7 : 1.2}" fill="#fff" opacity=".7"/>`).join('')}`
    : `<circle cx="${W - 70}" cy="40" r="16" fill="${night ? '#ffd2a0' : '#fff4c4'}" opacity=".9"/>
       <g class="gp-cloud" fill="#fff" opacity="${night ? 0.45 : 0.8}"><ellipse cx="${W * 0.18}" cy="44" rx="26" ry="8"/><ellipse cx="${W * 0.18 + 18}" cy="38" rx="16" ry="9"/><ellipse cx="${W * 0.66}" cy="62" rx="30" ry="7"/><ellipse cx="${W * 0.66 - 14}" cy="56" rx="14" ry="8"/></g>`}
  <path d="M0 214 Q${W * 0.12} 190 ${W * 0.25} 206 T${W * 0.54} 200 T${W} 210 V250 H0Z" fill="${night ? '#22314a' : '#a9c39a'}" opacity=".6"/>
  <path d="M0 226 Q${W * 0.3} 214 ${W * 0.5} 224 T${W} 222 V250 H0Z" fill="${night ? '#1c2a40' : '#93b083'}" opacity=".5"/>`;
}
const waves = (W, y0, y1, n = 30) => `<g class="gp-wave" pointer-events="none">${Array.from({ length: n }, (_, i) => `<path d="M${(i * 37) % W} ${y0 + ((i * 7) % (y1 - y0))} q6 -3 12 0" stroke="#d6ecf8" stroke-width="1" fill="none" opacity=".6"/>`).join('')}</g>`;

// 手前の水（海沿いは左の港と手前の海、内陸は手前の川）
function waterSvg(vs, W, sel) {
  if (vs.coast) {
    return hit('sea', `${R(0, 246, 154, 54, 'url(#gpsea)')}${R(150, 280, W - 150, 20, 'url(#gpsea)')}`, [0, 246, 154, 54], sel) + waves(W, 262, 298) +
      `${R(146, 238, 10, 44, '#8f8878')}${R(150, 276, W - 150, 4, '#8f8878')}`;
  }
  return hit('river', `${R(0, 274, W, 26, 'url(#gpsea)')}<path d="M0 274 Q${W / 3} 270 ${W / 2} 274 T${W} 273" stroke="#7d9a6a" stroke-width="3" fill="none"/>`, [0, 270, W, 30], sel) + waves(W, 280, 298, 24);
}
function groundSvg(vs, W) {
  const x0 = vs.coast ? 150 : 0;
  let s = R(x0, 248, W - x0, vs.coast ? 30 : 26, '#bdb39b') + R(x0, 248, W - x0, 3, '#a39880');
  // 塀と道
  s += R(x0, 266, W - x0, 2, '#9c917a');
  for (let x = x0 + 6; x < W; x += 14) s += `<path d="M${x} 262v6" stroke="#8a806a" stroke-width="1"/>`;
  return s;
}

// ---- 燃料の受け入れ（左） ----
function fuelAreaSvg(vs, L, sel) {
  const coal = vs.fuel === 'coal';
  let s = '';
  if (coal && vs.coast) {
    // 石炭船と揚炭機（アンローダ）
    s += hit('ship', `<g class="gp-bob"><path d="M12 246 L140 246 L133 263 L22 263Z" fill="#2f3442"/><path d="M14 255 H138" stroke="#7a2f26" stroke-width="3"/>${R(18, 239, 118, 8, '#3d4150')}
      ${[30, 56, 82].map((x) => `${R(x, 233, 20, 6, '#24262c')}<path d="M${x} 233h20" stroke="#556" stroke-width="1"/>`).join('')}
      ${R(108, 216, 26, 23, '#eeeae2')}${R(112, 221, 18, 4, '.gp-win')}${R(112, 228, 18, 4, '.gp-win')}${R(116, 206, 7, 10, '#c0392b')}<path d="M24 239 V222 M24 224 l14 8" stroke="#555" stroke-width="1.2"/></g>
      <path d="M150 248 V156 M174 248 V156 M150 156 H174 M150 186 L174 214 M174 186 L150 214 M150 214 L174 240" stroke="#d1862b" stroke-width="3" fill="none"/>
      <path d="M86 154 H200" stroke="#d1862b" stroke-width="5"/>${R(150, 140, 30, 14, '#e0a050')}${R(154, 144, 8, 5, '.gp-win')}
      <g class="gp-grab"><path d="M104 156 V188" stroke="#444" stroke-width="1"/><path d="M98 188 h12 l-2 8 h-8z" fill="#444"/></g>${R(100, 151, 10, 6, '#555')}`,
    [8, 136, 196, 128], sel);
  } else if (coal) {
    // 内陸：貨車で石炭が届く
    s += `<path d="M0 252 H170" stroke="#6a5c48" stroke-width="2"/><path d="M0 255 H170" stroke="#6a5c48" stroke-width="1"/>${Array.from({ length: 12 }, (_, i) => `<path d="M${4 + i * 14} 251v5" stroke="#5a4c3a" stroke-width="2"/>`).join('')}`;
    s += hit('train', `${[0, 1, 2].map((i) => {
      const x = 46 + i * 40;
      return `<path d="M${x} 230 h34 l-4 16 h-26z" fill="#4a4036"/><path d="M${x + 2} 230 q15 -9 30 0" fill="#1d1b1a"/><circle cx="${x + 8}" cy="248" r="3" fill="#222"/><circle cx="${x + 26}" cy="248" r="3" fill="#222"/>`;
    }).join('')}
      ${R(4, 224, 38, 22, vs.era >= 5 ? '#3c6e5a' : '#2b2b2b', 'rx="3"')}${R(8, 216, 10, 9, vs.era >= 5 ? '#3c6e5a' : '#2b2b2b')}${R(26, 228, 10, 7, '.gp-win')}<circle cx="12" cy="248" r="3.4" fill="#222"/><circle cx="34" cy="248" r="3.4" fill="#222"/>
      ${R(150, 212, 24, 36, '#8d8370')}<path d="M146 212 L162 202 L178 212Z" fill="#6f6758"/>`, [0, 198, 180, 60], sel);
  }
  if (coal) {
    // 貯炭場（積み付け機つき）とコンベヤ
    s += hit('coalyard', `<path d="M178 250 L210 214 L240 250Z" fill="#2b2826"/><path d="M210 214 L240 250 H224Z" fill="#46403a"/><path d="M232 250 L264 208 L298 250Z" fill="#2b2826"/><path d="M264 208 L298 250 H280Z" fill="#46403a"/>
      <path d="M186 246 H296" stroke="#6b6152" stroke-width="2"/><path d="M226 246 V214 L268 196" stroke="#c9a24a" stroke-width="2.6" fill="none"/><path d="M220 246 h12 l-2 -6 h-8z" fill="#c9a24a"/>`, [174, 192, 128, 60], sel, vs.fresh === 'toCoal' ? ' gp-new' : '') + lb(238, 262, '貯炭場');
    const ey = Math.min(200, L.bt + 70);
    s += `<path d="M294 246 L336 ${ey}" stroke="#a8a090" stroke-width="9"/><path d="M294 246 L336 ${ey}" stroke="#7d7566" stroke-width="1" stroke-dasharray="3 3"/><path class="gp-belt" d="M294 246 L336 ${ey}" stroke="#3a342c" stroke-width="2"/>
      ${[0.25, 0.5, 0.75].map((f) => `<path d="M${294 + 42 * f} ${246 + (ey - 246) * f} v${(1 - f) * 6 + 2}" stroke="#7d7566" stroke-width="2"/>`).join('')}`;
  } else if (vs.fuel === 'oil') {
    s += hit('tanker', `<g class="gp-bob"><path d="M8 246 L144 246 L136 263 L18 263Z" fill="#7a2f26"/><path d="M10 255 H142" stroke="#3a1a16" stroke-width="2"/>${R(14, 238, 106, 8, '#4f5560')}<path d="M18 236 H114" stroke="#c9b26a" stroke-width="2"/>${[30, 60, 90].map((x) => `<path d="M${x} 236 v-5 h6 v5" stroke="#c9b26a" stroke-width="1.4" fill="none"/>`).join('')}
      ${R(116, 214, 24, 24, '#eeeae2')}${R(120, 219, 16, 4, '.gp-win')}${R(120, 226, 16, 4, '.gp-win')}${R(124, 204, 6, 10, '#222')}</g>
      <path d="M150 248 V214 L138 222 M150 214 L160 206" stroke="#6b6f78" stroke-width="2.6" fill="none"/>`, [6, 200, 160, 66], sel);
    s += hit('oiltank', `${R(170, 244, 122, 6, '#a59f90')}${[176, 236].map((x) => `${R(x, 214, 50, 32, 'url(#gptank)', 'stroke="#9a978e"')}<ellipse cx="${x + 25}" cy="214" rx="25" ry="5" fill="#d2cfc6" stroke="#9a978e"/><path d="M${x} 228 h50" stroke="#c0392b" stroke-width="2"/><path d="M${x + 4} 244 L${x + 40} 216" stroke="#8a877e" stroke-width="1"/>`).join('')}`, [168, 204, 128, 48], sel, vs.fresh === 'toOil' ? ' gp-new' : '') + lb(231, 262, '重油タンク');
    s += pipe('M156 242 H172 M286 236 H322 V218', '#6b4f2a', '#e6c48a', 3);
  } else {
    // LNG：球形タンクの LNG 船・丸屋根の LNG タンク・気化器
    s += hit('lngship', `<g class="gp-bob"><path d="M6 246 L146 246 L138 263 L16 263Z" fill="#2f4a6a"/><path d="M8 256 H144" stroke="#7a2f26" stroke-width="3"/>${R(12, 240, 112, 6, '#d8d6cf')}
      ${[28, 54, 80].map((x) => `<path d="M${x - 11} 240 A11 11 0 0 1 ${x + 11} 240Z" fill="#e9e6de" stroke="#9a978e"/><path d="M${x - 11} 240 h22" stroke="#c9733a" stroke-width="1.4"/>`).join('')}
      ${R(110, 214, 30, 26, '#f1efe8')}${R(114, 219, 22, 4, '.gp-win')}${R(114, 226, 22, 4, '.gp-win')}${R(126, 204, 6, 10, '#2f4a6a')}</g>
      <path d="M150 248 V212 L140 220 M150 212 L162 204" stroke="#6b6f78" stroke-width="2.6" fill="none"/>`, [4, 196, 162, 70], sel);
    s += hit('lngtank', `${[166, 228].map((x) => `${R(x, 210, 54, 38, 'url(#gptank)', 'stroke="#9a978e"')}<path d="M${x} 210 Q${x + 27} 190 ${x + 54} 210Z" fill="#e8e6df" stroke="#9a978e"/><path d="M${x} 222 h54" stroke="#3d8fd1" stroke-width="1.6"/><path d="M${x + 48} 248 V200" stroke="#9a978e" stroke-width="1"/>`).join('')}`, [164, 190, 120, 60], sel) + lb(225, 262, 'LNG タンク');
    s += hit('vap', `${R(290, 214, 30, 34, '#b8c4cc', 'stroke="#6f7b86"')}${[0, 1, 2, 3].map((i) => `<path class="gp-drip" d="M${294 + i * 7} 220 V244" stroke="#6fb6e0" stroke-width="1.4"/>`).join('')}`, [288, 210, 34, 40], sel) + lb(306, 208, '気化器');
    s += pipe('M156 242 H168 M282 238 H292 M320 230 H324 V218', '#9aa7b2', '#eef6ff', 3);
    s += pipe('M152 270 H300 V248', '#3aa3a0', '#d9fffd', 2.4);
  }
  return s;
}

// ---- 建屋・煙突・変圧器（外観） ----
function exteriorSvg(vs, L, sel) {
  const { bt, st, tb } = L;
  const coal = vs.fuel === 'coal';
  let s = '';
  // ボイラ建屋（左に階段室）
  s += hit('boilerB', `<g class="gp-ext">${R(316, bt + 26, 12, 224 - bt, '#d3cab6', 'stroke="#9a8f78"')}${R(326, bt, 124, 250 - bt, 'url(#gpwa)', 'stroke="#9a8f78"')}${R(450, bt + 10, 56, 240 - bt, '#d6cdb9', 'stroke="#9a8f78"')}
      ${Array.from({ length: 5 }, (_, i) => `<path d="M${326 + i * 31} ${bt} V250" stroke="#b5aa93" stroke-width="1.2"/>`).join('')}
      ${Array.from({ length: Math.floor((250 - bt) / 40) }, (_, i) => `<path d="M326 ${bt + 40 * (i + 1)} H450" stroke="#c4b9a2" stroke-width="1"/>`).join('')}
      ${Array.from({ length: Math.floor((240 - bt) / 9) }, (_, i) => `<path d="M454 ${bt + 18 + i * 9} H502" stroke="#bdb39d" stroke-width="1"/>`).join('')}
      <path d="M322 ${bt} H454 V${bt - 6} H322Z M446 ${bt + 10} H510 V${bt + 5} H446Z" fill="#8f8878"/><path d="M316 ${bt + 26} h12 v-5 h-12z" fill="#8f8878"/></g>
    <g class="gp-extwin">${wins(334, bt + 14, 6, Math.floor((226 - bt) / 20), 19, 20, 9, 11)}${wins(319, bt + 34, 1, Math.floor((210 - bt) / 22), 0, 22, 6, 9)}${R(372, 228, 22, 22, '#6a6456')}</g>`,
  [312, bt - 8, 200, 260 - bt], sel) + lb(388, bt - 10, 'ボイラ建屋', 'middle', 'gp-lb gp-exttxt');
  // 煙道・集じん器・煙突
  s += `<path class="gp-pipe" stroke="#9a9184" stroke-width="10" d="M506 214 H${coal ? 516 : 580}"/>`;
  if (coal) {
    s += hit('esp', `${R(516, 186, 50, 50, '#bdb7aa', 'stroke="#7a7468"')}${[0, 1, 2, 3].map((i) => `<path d="M${518 + i * 12} 236 l5 10 h2 l5 -10" fill="#a9a396" stroke="#7a7468" stroke-width=".8"/>`).join('')}${[0, 1, 2, 3, 4].map((i) => `<path d="M${522 + i * 9} 192 v38" stroke="#8f8878" stroke-width="1"/>`).join('')}${R(514, 180, 54, 7, '#8f8878')}`, [512, 176, 58, 74], sel, vs.fresh === 'toCoal' ? ' gp-new' : '') + lb(541, 172, '集じん器');
    s += '<path class="gp-pipe" stroke="#9a9184" stroke-width="10" d="M566 214 H582"/>';
  }
  const bands = vs.type !== 'acCoal';
  s += hit('stack', `<path d="M580 250 L585 ${st} H597 L602 250Z" fill="${bands ? 'url(#gpstk)' : 'url(#gpbrick)'}" stroke="#8f8878"/>${bands ? [st + 4, st + 22].map((y) => `<path d="M584.8 ${y} H597.2 L597.6 ${y + 10} H584.4Z" fill="#c0392b"/>`).join('') : Array.from({ length: Math.floor((244 - st) / 8) }, (_, i) => `<path d="M${585 - ((i * 8 + 6) / (250 - st)) * 4} ${st + 6 + i * 8} h${12 + ((i * 8 + 6) / (250 - st)) * 8}" stroke="#7d3a26" stroke-width=".6" opacity=".6"/>`).join('')}<circle class="gp-avl" cx="591" cy="${st - 1}" r="1.8"/>`, [576, st - 4, 30, 254 - st], sel) + lb(610, st + 18, '煙突', 'start');
  const smk = vs.fuel === 'lng' ? '#f2f4f6' : vs.fuel === 'oil' ? '#e2e0da' : '#cfccc5';
  for (let i = 0; i < 4; i++) s += `<circle class="gp-smk" cx="591" cy="${st - 2}" r="5" fill="${smk}" style="animation-delay:${i}s" pointer-events="none"/>`;
  // タービン建屋
  s += hit('turbineB', `<g class="gp-ext">${R(618, tb, 200, 250 - tb, 'url(#gpwb)', 'stroke="#8f9aa3"')}<path d="M612 ${tb} L718 ${tb - 24} L824 ${tb}Z" fill="#7d8790"/>${[650, 700, 750].map((x) => `<path d="M${x} ${tb - 15 + Math.abs(x - 718) * 0.2} h16" stroke="#cfe0ea" stroke-width="2"/>`).join('')}
      ${Array.from({ length: 7 }, (_, i) => `<path d="M${618 + i * 33} ${tb} V250" stroke="#b3bec7" stroke-width="1"/>`).join('')}</g>
    <g class="gp-extwin">${wins(626, tb + 10, 12, 1, 16, 0, 10, 12)}${wins(626, tb + 40, 12, 1, 16, 0, 10, 26)}${R(700, 226, 24, 24, '#5b6570')}<path d="M712 226 V250" stroke="#46505a"/></g>`,
  [610, tb - 28, 216, 280 - tb], sel) + lb(772, tb - 6, 'タービン建屋');
  // 主変圧器・鉄塔
  s += hit('tr', `${R(826, 232, 44, 18, '#bdb7aa')}<path d="M824 232 h48 M824 250 h48" stroke="#8a8f9c" stroke-width="1" stroke-dasharray="3 2"/>${R(832, 214, 30, 30, '#6f7a86')}${[0, 1, 2, 3, 4].map((i) => `<path d="M${833 + i * 7} 218 v22" stroke="#56606b" stroke-width="1.6"/>`).join('')}${R(836, 206, 22, 6, '#7d8894', 'rx="3"')}${[838, 847, 856].map((x) => `<path d="M${x} 214 v-14" stroke="#b9a58a" stroke-width="2.4"/><circle cx="${x}" cy="199" r="1.6" fill="#8a7a62"/>`).join('')}`, [822, 192, 52, 62], sel) + lb(847, 262, '主変圧器');
  s += hit('tower', `<path d="M904 250 L918 104 L932 250 M909 212 H927 M911 172 H925 M900 126 H936 M905 148 H931 M907 250 L923 172 M929 250 L913 172 M909 212 L925 148 M927 212 L911 148" stroke="#6f6a62" stroke-width="1.6" fill="none"/><path d="M856 199 Q884 150 902 126 M934 126 Q950 124 960 128 M934 148 Q950 146 960 150" stroke="#555" fill="none"/>`, [896, 98, 44, 154], sel) + lb(918, 96, '送電線');
  return s;
}

// ---- 中を見る（建屋を透かして、部品と流れ） ----
function interiorSvg(vs, L, sel) {
  const { bt } = L;
  const ts = vs.ts;
  const sc = vs.cyc === 'sc';
  const rh = !!ts.rh;
  const coal = vs.fuel === 'coal';
  const nh = Object.keys(ts.bleed || {}).length;
  const sw = rh ? 32 : 68;
  let n = '<g class="gp-in">';
  // 火炉（壁は水管）と炎
  n += hit('furnace', `${R(344, bt + 28, 88, 210 - bt, '#f6efe2', 'rx="3" stroke="#6f695c"')}<path d="M350 230 V${bt + 34} M426 230 V${bt + 34}" stroke="#3d8fd1" stroke-width="2.4"/>${[0, 1, 2].map((i) => `<circle cx="${352}" cy="${200 + i * 12}" r="2.4" fill="#c0392b"/>`).join('')}`, [342, bt + 26, 92, 214 - bt], sel, vs.fresh === 'low' ? ' gp-new' : '') + lb(388, Math.max(150, bt + 102), '火炉');
  n += `<g class="gp-flames" style="--fl:${vs.flame.toFixed(2)}">${[0, 1, 2].map((i) => `<path class="gp-flame" d="M${364 + i * 22} 232 q8 -34 0 -52 q16 18 10 52z" fill="${coal ? '#f08a24' : vs.fuel === 'lng' ? '#6fa8ff' : '#f5b041'}" style="animation-delay:${i * 0.15}s"/>`).join('')}</g>`;
  n += hit('sh', `${R(354, bt + 38, sw, 34, '#f3e2d8', 'rx="2" stroke="#6f695c"')}${[0, 1, 2, 3].map((i) => `<path d="M358 ${bt + 44 + i * 7} h${sw - 8}" stroke="#d9542b" stroke-width="1.6"/>`).join('')}`, [352, bt + 36, sw + 4, 38], sel) + lb(354 + sw / 2, bt + 84, '過熱器');
  if (rh) n += hit('rh', `${R(390, bt + 38, 34, 34, '#f7e8d2', 'rx="2" stroke="#6f695c"')}${[0, 1, 2, 3].map((i) => `<path d="M394 ${bt + 44 + i * 7} h26" stroke="#e67e22" stroke-width="1.6"/>`).join('')}`, [388, bt + 36, 38, 38], sel, vs.fresh === 'reheat' ? ' gp-new' : '') + lb(407, bt + 84, '再熱器');
  if (coal) n += hit('mill', `<circle cx="338" cy="226" r="11" fill="#d8d2c4" stroke="#6f695c"/><g class="gp-spin" style="transform-origin:338px 226px"><path d="M338 217 v18 M329 226 h18" stroke="#555" stroke-width="1.4"/></g>`, [325, 213, 26, 26], sel) + lb(338, 246, '微粉炭機');
  n += hit('eco', `${R(462, bt + 20, 34, 34, '#e3edf6', 'rx="2" stroke="#6f695c"')}${[0, 1, 2, 3].map((i) => `<path d="M466 ${bt + 26 + i * 7} h26" stroke="#3d8fd1" stroke-width="1.4"/>`).join('')}`, [460, bt + 18, 38, 38], sel) + lb(479, bt + 40, '節炭器');
  n += hit('aph', `${R(462, bt + 58, 34, 34, '#eeeae2', 'rx="2" stroke="#6f695c"')}<circle cx="479" cy="${bt + 75}" r="10" fill="none" stroke="#6f695c"/><g class="gp-spin" style="transform-origin:479px ${bt + 75}px"><path d="M479 ${bt + 65} v20" stroke="#6f695c"/></g>`, [460, bt + 56, 38, 38], sel) + lb(479, bt + 72, '空気') + lb(479, bt + 82, '予熱器');
  // 排ガス（灰）
  n += pipe(`M432 ${bt + 32} H462 M479 ${bt + 54} V${bt + 58} M479 ${bt + 92} V214 H506`, '#b3aa9c', '#f4efe6');
  // 主蒸気・再熱の配管（赤＝蒸気、橙＝再熱）
  const hx = rh ? 648 : 690;
  n += pipe(`M370 ${bt + 38} V${bt + 4} H${hx} V196`, '#d9542b', '#ffd2b8');
  if (rh) {
    n += pipe(`M676 206 H684 V${bt + 12} H414 V${bt + 38}`, '#e67e22', '#ffd9b0');
    n += pipe(`M402 ${bt + 38} V${bt + 22} H694 V188`, '#d9542b', '#ffd2b8');
    n += hit('hpt', '<path d="M640 196 L676 200 V214 L640 218Z" fill="#cdd5da" stroke="#5f6a74"/>', [636, 192, 44, 30], sel) + lb(658, 190, '高圧');
  }
  if (!sc) n += hit('drum', `<ellipse cx="388" cy="${bt + 14}" rx="34" ry="9" fill="#e1dccf" stroke="#6f695c"/><path d="M360 ${bt + 14} h56" stroke="#3d8fd1" stroke-width="1" stroke-dasharray="3 2"/>`, [352, bt + 4, 72, 20], sel) + lb(388, bt + 17, 'ドラム');
  else n += hit('once', `${R(346, bt + 6, 84, 16, '#e1dccf', 'rx="3" stroke="#6f695c"')}`, [344, bt + 4, 88, 20], sel, vs.fresh === 'sc' ? ' gp-new' : '') + lb(388, bt + 18, '貫流（ドラムなし）');
  n += hit('lpt', `<path d="M${rh ? 686 : 676} 198 L744 188 V226 L${rh ? 686 : 676} 216Z" fill="#cdd5da" stroke="#5f6a74"/>${[0, 1, 2].map((i) => `<path d="M${(rh ? 696 : 688) + i * 16} ${196 - i * 2} v${22 + i * 4}" stroke="#8f9aa3" stroke-width="1"/>`).join('')}`, [rh ? 682 : 672, 184, rh ? 66 : 76, 46], sel) + lb(716, 182, rh ? '低圧タービン' : 'タービン');
  n += '<path class="gp-shaft" d="M636 207 H760" stroke="#444" stroke-width="2.4"/>';
  n += hit('gen', `${R(756, 192, 44, 30, vs.h2 ? '#a9c3cf' : '#9fb0bd', 'rx="6" stroke="#4f5b66"')}<path d="M764 192 v30 M792 192 v30" stroke="#7d8e9b" stroke-width="1.2"/>`, [752, 188, 52, 38], sel, vs.fresh === 'h2' ? ' gp-new' : '') + lb(778, 210, '発電機') + (vs.h2 ? lb(778, 232, '水素冷却 H₂') : '');
  n += hit('exc', `<path d="M800 207 H806" stroke="#444" stroke-width="2.4"/>${R(806, 198, 14, 18, '#b9c4cc', 'rx="3" stroke="#4f5b66"')}`, [803, 195, 20, 24], sel) + lb(813, 190, '励磁機');
  const gx = rh ? 622 : 660;
  n += hit('gov', `${R(gx, 198, 14, 18, '#e1d6b8', 'rx="2" stroke="#7a6a4a"')}<g class="gp-spin" style="transform-origin:${gx + 7}px 207px"><circle cx="${gx + 7}" cy="202" r="2.4" fill="#7a6a4a"/><circle cx="${gx + 7}" cy="212" r="2.4" fill="#7a6a4a"/></g>`, [gx - 3, 195, 20, 24], sel) + lb(rh ? gx + 12 : gx + 7, 190, '調速機', rh ? 'end' : 'middle');
  n += pipe('M800 207 H834 V214', '#e0a800', '#fff3b0', 2.6);
  n += hit('cond', `${R(690, 230, 56, 18, '#d6ecea', 'rx="3" stroke="#3a8f8c"')}${[0, 1].map((i) => `<path d="M694 ${236 + i * 6} h48" stroke="#3aa3a0" stroke-width="1.4"/>`).join('')}`, [688, 228, 60, 22], sel) + lb(718, 264, '復水器');
  n += '<path d="M716 226 V230" stroke="#c9a39a" stroke-width="3"/>';
  // 冷却水（緑）：海か川から取って返す
  n += pipe(`M676 ${vs.coast ? 290 : 286} V240 H690 M746 240 H760 V${vs.coast ? 290 : 286}`, '#3aa3a0', '#d9fffd');
  n += hit('pump', `<circle cx="640" cy="240" r="8" fill="#d8d2c4" stroke="#6f695c"/><g class="gp-spin" style="transform-origin:640px 240px"><path d="M640 234 v12 M634 240 h12" stroke="#555"/></g>`, [630, 230, 20, 20], sel) + (nh ? '' : lb(640, 262, '給水ポンプ'));
  // 給水（青）：復水器 → ポンプ → 給水加熱器 → 節炭器 → 火炉
  n += pipe(`M690 244 H648 M632 240 H512 V${bt + 37} H496`, '#3d8fd1', '#cfe7ff');
  n += pipe(`M462 ${bt + 37} H440 V232 H432`, '#3d8fd1', '#cfe7ff');
  if (nh) {
    n += hit('fwh', Array.from({ length: nh }, (_, i) => R(604 - i * 18, 231, 14, 16, '#e3edf6', 'rx="5" stroke="#6f695c"')).join(''), [600 - (nh - 1) * 18, 228, nh * 18 + 2, 22], sel, vs.fresh === 'regen' ? ' gp-new' : '') + lb(611 - (nh - 1) * 9, 226, '給水加熱器');
    // 抽気（タービンの途中から抜いた蒸気）
    n += Array.from({ length: nh }, (_, i) => `<path d="M${(rh ? 660 : 690) + i * 12} ${rh ? 218 : 222} V${224 + i * 2} H${611 - i * 18} V231" stroke="#e8a08a" stroke-width="1.4" fill="none" stroke-dasharray="2 2"/>`).join('');
  }
  if (vs.fuel === 'oil') n += pipe(`M322 218 V226 H344`, '#6b4f2a', '#e6c48a', 2.6);
  if (vs.fuel === 'lng') n += pipe(`M324 218 V226 H344`, '#9aa7b2', '#eef6ff', 2.6);
  n += '</g>';
  return n;
}

// ---- 直流の石炭火力（明治）：汽缶室・れんがの煙突・蒸気機関・直流発電機・直流の配電線 ----
function dcSceneSvg(vs, sel) {
  const W = 600;
  let s = skyDefs(W, vs.night) + waterSvg({ ...vs, coast: false }, W, sel) + groundSvg({ coast: false }, W);
  s += hit('coalyard', `<path d="M30 250 L62 222 L96 250Z" fill="#2b2826"/><path d="M62 222 L96 250 H80Z" fill="#46403a"/><path d="M98 244 h16 l-3 6 h-10z" fill="#6b4a36"/><circle cx="102" cy="250" r="2" fill="#333"/>`, [26, 216, 92, 36], sel) + lb(64, 262, '石炭');
  // 汽缶室とれんがの煙突
  s += hit('kikan', `<g class="gp-ext">${R(120, 186, 132, 64, 'url(#gpbrick)', 'stroke="#6f3424"')}${Array.from({ length: 7 }, (_, i) => `<path d="M120 ${192 + i * 8} H252" stroke="#7d3a26" stroke-width=".6" opacity=".6"/>`).join('')}<path d="M114 186 L186 162 L258 186Z" fill="#4a4f5c"/></g>
    <g class="gp-extwin">${[136, 164, 212].map((x) => `<path d="M${x} 236 V206 a7 7 0 0 1 14 0 V236Z" class="gp-win"/>`).join('')}${R(184, 222, 20, 28, '#4a3424')}</g>`, [112, 158, 148, 94], sel) + lb(186, 154, '汽缶室', 'middle', 'gp-lb gp-exttxt');
  s += hit('stack', `<path d="M226 180 L229 54 H243 L246 180Z" fill="url(#gpbrick)" stroke="#6f3424"/>${Array.from({ length: 15 }, (_, i) => `<path d="M229 ${62 + i * 8} h14" stroke="#7d3a26" stroke-width=".6" opacity=".6"/>`).join('')}${R(226, 50, 20, 6, '#6f3424')}`, [222, 46, 28, 136], sel) + lb(252, 70, '煙突', 'start');
  for (let i = 0; i < 4; i++) s += `<circle class="gp-smk" cx="236" cy="48" r="5" fill="#8d8a84" style="animation-delay:${i}s" pointer-events="none"/>`;
  // 機関室
  s += hit('engineB', `<g class="gp-ext">${R(268, 176, 200, 74, '#e4dcc8', 'stroke="#9a8f78"')}<path d="M262 176 L368 150 L474 176Z" fill="#6b4a36"/>${R(268, 176, 200, 4, '#cfc4aa')}</g>
    <g class="gp-extwin">${[284, 316, 348, 380, 412, 444].map((x) => `<path d="M${x} 230 V200 a6 6 0 0 1 12 0 V230Z" class="gp-win"/>`).join('')}</g>`, [262, 146, 212, 106], sel) + lb(368, 144, '機関室', 'middle', 'gp-lb gp-exttxt');
  // 中を見る
  let n = '<g class="gp-in">';
  n += hit('dcboiler', `${R(134, 206, 96, 26, '#d8d2c4', 'rx="13" stroke="#6f695c"')}<circle cx="146" cy="219" r="7" fill="#3a2a20" stroke="#6f695c"/><path d="M160 214 h60 M160 224 h60" stroke="#8a7a62" stroke-width="1.2"/>${R(134, 232, 96, 14, '#7a6a5a')}`, [132, 202, 100, 46], sel) + lb(182, 200, 'ボイラ');
  n += `<g class="gp-flames" style="--fl:${vs.flame.toFixed(2)}">${[0, 1].map((i) => `<path class="gp-flame" d="M${140 + i * 10} 244 q4 -14 0 -22 q8 8 5 22z" fill="#f08a24" style="animation-delay:${i * 0.15}s"/>`).join('')}</g>`;
  n += pipe('M214 206 V194 H300 V210', '#d9542b', '#ffd2b8');
  n += pipe('M318 210 V170', '#c9bfb0', '#fff', 2.4);
  n += hit('engine', `${R(286, 210, 40, 18, '#9aa4ae', 'rx="3" stroke="#4f5b66"')}<g class="gp-piston"><path d="M326 219 H346" stroke="#444" stroke-width="2.6"/></g><g class="gp-spin" style="transform-origin:360px 214px"><circle cx="360" cy="214" r="24" fill="none" stroke="#3a3f4d" stroke-width="3.4"/>${[0, 1, 2, 3].map((i) => `<path d="M360 214 L${(360 + 24 * Math.cos(i * Math.PI / 2)).toFixed(1)} ${(214 + 24 * Math.sin(i * Math.PI / 2)).toFixed(1)}" stroke="#3a3f4d" stroke-width="1.8"/>`).join('')}</g>${R(354, 238, 12, 12, '#5a5f6a')}`, [282, 188, 106, 64], sel) + lb(306, 206, '蒸気機関');
  n += '<path d="M360 190 L426 214 M360 238 L426 236" stroke="#5a4630" stroke-width="2"/>';
  n += hit('dcgen', `<g class="gp-spin" style="transform-origin:428px 225px"><circle cx="428" cy="225" r="9" fill="#c9bfa9" stroke="#5a4630"/><path d="M428 217 v16" stroke="#5a4630"/></g>${R(438, 212, 30, 28, '#6d7b88', 'rx="5" stroke="#3a4450"')}${R(442, 206, 22, 6, '#b08a3a')}`, [416, 202, 56, 42], sel) + lb(452, 200, '直流発電機');
  n += pipe('M468 222 H500 V196 H520', '#e0a800', '#fff3b0', 2.4);
  n += '</g>';
  // 直流の配電線（町へ）
  s += hit('dcline', `${[520, 580].map((x) => `${R(x - 2, 184, 4, 66, '#5a4630')}<path d="M${x - 10} 190 h20" stroke="#5a4630" stroke-width="3"/>`).join('')}<path d="M520 190 Q550 198 580 190 L600 194" stroke="#555" fill="none"/><path class="gp-flow" d="M520 190 Q550 198 580 190 L600 194" stroke="#ffd36b"/>`, [508, 178, 92, 74], sel) + lb(550, 176, '直流 200 V');
  return { svg: s + n, W };
}

// 景色の SVG（中身）と幅
export function plantSceneSvg(vs, sel = null) {
  if (!vs.ts) return dcSceneSvg(vs, sel);
  const W = vs.V.W || 960;
  const L = LAYOUT[vs.type];
  const s = skyDefs(W, vs.night) + waterSvg(vs, W, sel) + groundSvg(vs, W) + fuelAreaSvg(vs, L, sel) + exteriorSvg(vs, L, sel) + interiorSvg(vs, L, sel);
  return { svg: s, W };
}

// ============================ 上の帯 ============================
function tsSvg(vs, seg) {
  const ts = vs.ts;
  const W = 340, Hh = 206, x0 = 26, y0 = 188, xR = W - 6;
  const sx = (s) => x0 + (s / 9.2) * (W - x0 - 6);
  const ty = (t) => y0 - (t / 620) * (y0 - 8);
  const P = (a) => a.map(([s, t], i) => `${i ? 'L' : 'M'}${sx(s).toFixed(1)},${ty(t).toFixed(1)}`).join('');
  const Lp = (a) => a.map(([s, t]) => `L${sx(s).toFixed(1)},${ty(t).toFixed(1)}`).join('');
  const lastL = SAT_LIQ[SAT_LIQ.length - 1];
  let g = `<svg class="gp-ts" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="T-s 線図">`;
  g += `<path d="M${x0},${y0}${Lp(SAT_LIQ)}L${sx(lastL[0]).toFixed(1)},${ty(620)}L${x0},${ty(620)}Z" fill="rgba(61,143,209,.14)"/>`;
  g += `<path d="${P(SAT_LIQ)}${Lp(SAT_VAP)}Z" fill="rgba(140,132,120,.17)"/>`;
  g += `<path d="M${sx(SAT_VAP[0][0]).toFixed(1)},${ty(620)}${Lp(SAT_VAP)}L${xR},${y0}L${xR},${ty(620)}Z" fill="rgba(217,84,43,.1)"/>`;
  for (const t of [0, 200, 400, 600]) g += `<line x1="${x0}" x2="${xR}" y1="${ty(t)}" y2="${ty(t)}" class="gp-grid"/><text x="${x0 - 3}" y="${ty(t) + 3}" text-anchor="end" class="gp-ax">${t}</text>`;
  for (const s of [0, 2, 4, 6, 8]) g += `<text x="${sx(s)}" y="${y0 + 11}" text-anchor="middle" class="gp-ax">${s}</text>`;
  g += `<text x="2" y="9" class="gp-ax">温度 T ℃</text><text x="${xR}" y="${y0 + 11}" text-anchor="end" class="gp-ax">エントロピー s kJ/(kg·K)</text>`;
  g += `<path d="${P(SAT_LIQ)}${Lp(SAT_VAP)}" fill="none" class="gp-dome"/>`;
  g += `<text x="${sx(0.5)}" y="${ty(250)}" class="gp-rg gp-rg-l">液体（水）</text><text x="${sx(3.6)}" y="${ty(95)}" class="gp-rg gp-rg-w">湿り蒸気</text><text x="${sx(3.6)}" y="${ty(95) + 10}" class="gp-rg gp-rg-w gp-rgs">（水と蒸気がまざる）</text>`;
  g += `<text x="${xR - 2}" y="${ty(270)}" text-anchor="end" class="gp-rg gp-rg-v">過熱蒸気</text><text x="${xR - 2}" y="${ty(270) + 11}" text-anchor="end" class="gp-rg gp-rg-v">（気体）</text>`;
  g += `<text x="${sx(2.6)}" y="${ty(560)}" text-anchor="middle" class="gp-rg gp-rgs">374℃・22.1 MPa より上は沸騰しない</text><text x="${sx(4.4)}" y="${ty(388)}" text-anchor="middle" class="gp-rg gp-rgs">臨界点 374℃</text>`;
  const all = ts.segs.flatMap((x) => x.pts);
  g += `<path id="gpcyc" d="${P(all)}Z" fill="rgba(242,183,5,.18)" stroke="none"/>`;
  for (const x of ts.segs) {
    const pts = x.pts.length > 1 ? x.pts : [x.pts[0], x.pts[0]];
    g += `<path class="gp-seg${seg === x.k ? ' on' : ''}" data-seg="${x.k}" d="${P(pts)}"/><path class="gp-segh" data-seg="${x.k}" d="${P(pts)}"/>`;
  }
  for (const [k, p] of Object.entries(ts.pts)) {
    const dx = k === 'A' ? -9 : k === 'B' ? -10 : 4;
    g += `<circle cx="${sx(p.s)}" cy="${ty(p.T)}" r="2.4" class="gp-ptc"/><text x="${sx(p.s) + dx}" y="${ty(p.T) - 3}" class="gp-ptl">${PT_LAB[k]}</text>`;
  }
  g += `<circle r="3.5" class="gp-dot"><animateMotion dur="${vs.running ? Math.max(5, vs.flow * 6).toFixed(1) : 7}s" repeatCount="indefinite"><mpath href="#gpcyc"/></animateMotion></circle></svg>`;
  return g;
}
export const TS_HINT = '線を押すと、その区間で発電所の何が起きているかが出ます。縦は温度、熱を入れると右へ・出すと左へ進み、囲んだ面積（黄）が 1 kg あたりの仕事。';
function tsTabHtml(vs, seg) {
  const ts = vs.ts;
  return `${tsSvg(vs, seg)}<div class="gp-seginfo" data-gp="seginfo">${esc(seg ? SEG[seg].t : TS_HINT)}</div>
    <p class="gp-note">いま：${esc(ts.name)} ・ 理想 ${pct(ts.etaIdeal)}（タービン 85% で ${pct(ts.eta)}）・ 出口の乾き度 ${ts.x.toFixed(3)}</p>`;
}
const perfLine = (vs) => `いまは${vs.p.proto ? '試作なので下限のまま' : `火力の定着で、下限 ${pct(vs.lo)} から上限へ ${Math.round(vs.perf * 100)}% 近づいて`} <b>${pct(vs.eff)}</b>（定着と研究開発の上乗せ込み）。`;
export function chainTabHtml(vs) {
  const c = vs.chain;
  if (!c) {
    return `<p class="gp-note">直流の石炭火力は、蒸気機関で直流発電機を回す。石炭の熱のうち電気になるのは 1 割ほど（送電端の上限 ${pct(vs.hi, 0)}）。</p><p class="gp-big">${perfLine(vs)}</p>`;
  }
  const row = (nm, v) => `<div class="gp-crow"><span>${nm}</span><span class="gp-cbar"><i style="width:${(v * 100).toFixed(1)}%"></i></span><b>${pct(v)}</b></div>`;
  return `<p class="gp-note">送電端の熱効率 ＝ ボイラ × 熱サイクル × 発電機 ×（1 − 所内率）</p>
    ${row('ボイラ', c.boiler)}${row('熱サイクル', c.cyc)}${row('発電機', c.gen)}${row('1 − 所内率', 1 - c.aux)}
    <p class="gp-big">${pct(c.boiler)} × ${pct(c.cyc)} × ${pct(c.gen)} × ${pct(1 - c.aux, 1)} ＝ <b>${pct(c.top)}</b>（この方式の上限）</p>
    <p class="gp-note">${perfLine(vs)}</p>
    <p class="gp-note">熱サイクルは T-s 線図の方式（${esc(vs.ts.name)}・タービン 85%）。ボイラ効率は建てたときの上限から逆算した値。${vs.fuel !== vs.D.fuel ? `燃料を${Gm.FUELS[vs.fuel].name}に替えたので、ボイラ・所内率は${vs.fuel === 'coal' ? '重油のときよりボイラ −2 ポイント・所内率 +2 ポイント' : '石炭のときよりボイラ +2 ポイント・所内率 −2 ポイント'}（石炭は補機の動力が多い）。` : ''}${vs.h2 ? '発電機は水素冷却（97.5% → 99%）。' : ''}</p>`;
}
export function fuelTabHtml(vs) {
  const fName = Gm.FUELS[vs.fuel]?.name || '石炭';
  const ship = Gm.FUEL_SHIP[vs.fuel] || Gm.FUEL_SHIP.coal;
  const aux = vs.chain?.aux ?? (vs.V.aux || 0);
  const H = Gm.FUEL_H[vs.fuel] || vs.V.H;
  const etaG = vs.eff / (1 - aux);
  const use = vs.out > 1e-6;
  const P = use ? vs.out : vs.p.kw;
  const B = use ? vs.tph : vs.tphRated;
  const day = B * 24;
  const shipN = day / ship.t;
  return `<p class="gp-big">1 時間に燃やす${fName}の量 <i>B</i> ＝ 3600<i>P</i> ÷（<i>η</i> × <i>H</i>）</p>
    <p class="gp-big">＝ 3600 × ${num(P)} kW ÷（${pct(etaG)} × ${num(H)} kJ/kg）＝ <b>${B.toFixed(1)} t/h</b>${use ? '' : '（止まっているので定格なら）'}</p>
    <p class="gp-note"><i>η</i> は発電端の熱効率（送電端 ${pct(vs.eff)} ÷（1 − 所内率 ${pct(aux, 1)}））${vs.ts ? '' : '（直流は所内率を出さない）'}、<i>H</i> は${fName}の発熱量。1 日で約 ${num(day)} t、${ship.name}（${num(ship.t)} t）なら ${shipN >= 0.1 ? shipN.toFixed(1) : shipN.toFixed(2)} 隻分。燃料費 ${vs.cost.toFixed(2)} 円/kWh（燃料の値段 ÷ 送電端の効率）。</p>`;
}

// ============================ 部品の説明 ============================
export function partInfo(vs, k) {
  const ts = vs.ts, c = vs.chain, p = ts?.pts || {};
  const V = (pt) => `${mpa(pt.P)}・${Math.round(pt.T)}℃・h ${num(pt.h)} kJ/kg`;
  const day = `約 ${num((vs.out > 1e-6 ? vs.tph : vs.tphRated) * 24)} t${vs.out > 1e-6 ? '' : '（定格なら）'}`;
  const rh = !!ts?.rh;
  const rpm = Math.round((120 * vs.hz) / 2);
  const g = vs.gov;
  const govTxt = !g ? '' : g.mode === 'limit' ? '負荷制限（ガバナに加わらない）' : `ガバナフリー・調定率 ${Math.round(g.droop * 100)}%`;
  const T = {
    boilerB: { t: 'ボイラ建屋', d: '中に火炉・ドラム・過熱器などがある、発電所でいちばん背の高い建物。うしろに排ガスの熱を拾う節炭器と空気予熱器が並ぶ。', u: [UN.g6], go: true },
    turbineB: { t: 'タービン建屋', d: 'タービン・発電機・復水器・給水ポンプが一本の流れで並ぶ、細長い建物。タービンは床の上、復水器はその下にある。', u: [UN.g7], go: true },
    ship: { t: '石炭船と揚炭機', d: '石炭は船で岸壁に着き、クレーン（揚炭機）でつかんで降ろす。大きな火力が海沿いにあるのはこのため。', v: [['1 日に使う石炭', day]], u: [UN.g6] },
    train: { t: '石炭の貨車', d: '海から遠い発電所には、炭田から貨車で石炭が届く。運ぶ距離のぶん燃料が高くつく（運び代）。', v: [['1 日に使う石炭', day], ['運び代', `×${vs.haul.k.toFixed(2)}${vs.haul.reason ? `（${vs.haul.reason}）` : ''}`]], u: [UN.g6] },
    tanker: { t: 'タンカー', d: '重油はタンカーで岸壁に着き、パイプでタンクへ送り込む。石炭よりずっと扱いやすい。', v: [['1 日に使う重油', day]], u: [UN.g6] },
    lngship: { t: 'LNG 船', d: '−162℃ の液体の LNG を、球形のタンクに積んで運ぶ船。冷たさを保つため、タンクは厚い断熱材で包んである。', v: [['1 日に使う LNG', day]], u: [UN.g6] },
    coalyard: { t: vs.ts ? '貯炭場' : '石炭', d: vs.ts ? '届いた石炭を積んでおく場所。ベルトコンベヤでボイラ建屋へ運ぶ。重油よりかさばるので、広い敷地がいる。' : '町の中の小さな発電所。石炭を手押し車で汽缶室へ運ぶ。', v: [['1 日に使う量', day]], u: [UN.g6] },
    oiltank: { t: '重油タンク', d: 'タンカーで届いた重油をためる。灰がほとんど出ないので、集じん器や貯炭場が要らない。', v: [['1 日に使う量', day]], u: [UN.g6] },
    lngtank: { t: 'LNG タンク', d: 'メタンを −162℃ で液にすると体積が 1/580 になる。だから液のまま船で運び、丸屋根の断熱タンクにためる。', v: [['1 日に使う量', day]], u: [UN.g6] },
    vap: { t: '気化器', d: '−162℃ の液体の LNG を海水で温めて気体に戻す。上から流した海水が、パネルの中の LNG を温める。', u: [UN.g6] },
    furnace: { t: '火炉', d: '燃料を燃やす大きな箱。壁がぜんぶ水管になっていて、炎の熱で水管の中の水が沸騰する。', v: c ? [['ボイラ効率', pct(c.boiler)]] : [], u: [UN.g6, UN.g5] },
    drum: { t: 'ドラム', d: '水管で温めた水と蒸気を分ける大きな筒。蒸気は過熱器へ、水はまた水管へ戻る。', v: ts ? [['圧力', `${ts.P} MPa`]] : [], u: [UN.g6] },
    once: { t: '貫流ボイラ', d: '臨界圧より上だと水と蒸気の区別がなくなる（沸騰しない）。だから分けるドラムが要らず、給水が一本道で蒸気になる。', v: ts ? [['圧力', `${ts.P} MPa（臨界 22.1 MPa より上）`]] : [], u: [UN.g5, UN.g6] },
    sh: { t: '過熱器', d: '飽和蒸気をさらに熱して過熱蒸気にする。温度が高いほど効率が上がるけど、管の鋼がもつ温度までしか上げられない。', v: p.C ? [['主蒸気（C）', V(p.C)]] : [], u: [UN.g6] },
    rh: { t: '再熱器', d: '高圧タービンで仕事をして冷めた蒸気を、もう一度温め直す。おかげで出口の蒸気が湿りにくく、羽根が水滴で削れにくい。', v: p.R1 ? [['入る（R₁）', V(p.R1)], ['出る（R₂）', V(p.R2)]] : [], u: [UN.g6] },
    mill: { t: '微粉炭機', d: '石炭を粉のように細かく砕いて、空気と一緒に火炉へ吹き込む。細かいほどよく燃える。', v: [['1 時間に砕く量', `${(vs.out > 1e-6 ? vs.tph : vs.tphRated).toFixed(1)} t`]], u: [UN.g6] },
    eco: { t: '節炭器', d: '煙突へ逃げる排ガスの熱で、ボイラに入る給水を温める。捨てる熱を少しでも拾う工夫。', v: p.B ? [['給水（B）', V(p.B)]] : [], u: [UN.g6] },
    aph: { t: '空気予熱器', d: '排ガスの熱で、燃やすための空気を温める。冷たい空気を入れるより燃料が少なくて済む。', u: [UN.g6] },
    esp: { t: '電気集じん器', d: '排ガスの灰の粒に電気を帯びさせ、電極に吸い寄せて取る。石炭は灰が多いので欠かせない。', u: [UN.g6] },
    stack: { t: '煙突', d: vs.ts ? '排ガスを高いところから出して、地面の近くの濃さを下げる。' : 'れんがの煙突。高いほど空気をよく吸い込み（通風）、けむりも高いところから出せる。', u: [UN.g6] },
    hpt: { t: '高圧タービン', d: '高い圧力の蒸気がノズルから噴き出して羽根車を回す。入口と出口のエンタルピーの差が仕事になる。', v: p.R1 ? [['入口（C）', V(p.C)], ['出口（R₁）', V(p.R1)]] : [], u: [UN.g7] },
    lpt: { t: rh ? '低圧タービン' : '蒸気タービン', d: '蒸気が膨らみながら羽根車を回す。理想（断熱）より仕事が少し減る分を内部効率（85%）で表す。', v: p.D ? [['出口（D）', V(p.D)], ['出口の乾き度', ts.x.toFixed(3)]] : [], u: [UN.g7, UN.g6] },
    gen: { t: 'タービン発電機', d: `タービンと同じ軸で回る円筒形 2 極の同期発電機。50 Hz なら 3,000 rpm（N = 120f/p）。この発電所は ${vs.hz} Hz なので ${num(rpm)} rpm。${vs.h2 ? '中は水素で冷やしていて、空気より風損が小さい。' : '今は空気で冷やしている。'}`, v: [['発電機の効率', c ? pct(c.gen) : '—'], ['いまの出力', Gm.fmtKw(vs.out)]], u: [UN.g7, UN.g1, UN.k3, UN.k2] },
    exc: { t: '励磁機', d: '回転子（界磁）に直流を流して磁石にする。電流を増やすと電圧と無効電力が増える。大きな発電機は交流励磁（ブラシレス）やサイリスタ励磁。', u: [UN.g7, UN.k3, UN.k2] },
    gov: { t: '調速機（ガバナ）', d: 'タービンに入る蒸気の量を加減して、回転の速さ（周波数）を保つ。周波数が下がると蒸気を増やして出力を上げる。', v: g ? [['いまの設定', govTxt], ['調定率の意味', g.mode === 'limit' ? '負荷制限では周波数が変わっても出力を変えない' : `周波数が ${Math.round(g.droop * 100)}% 下がると、出力が 0 → 定格まで上がる傾き`]] : [], u: [UN.g1, UN.g7], gov: true },
    cond: { t: '復水器', d: `タービンを出た蒸気を${vs.coast ? '海水' : '川の水'}で冷やして水に戻す。中はほぼ真空。ここの温度が低いほど、捨てる熱が減って効率が上がる。`, v: p.A ? [['圧力・温度', `5 kPa・${Math.round(p.A.T)}℃`]] : [], u: [UN.g6, UN.g5] },
    pump: { t: '給水ポンプ', d: '水に戻った復水をボイラの圧力まで押し上げる。水はほとんど縮まないので、蒸気を圧縮するよりずっと小さな仕事で済む。', v: p.A ? [['入口（A）', V(p.A)], ['出口（B）', `${mpa(p.B.P)}`]] : [], u: [UN.g6] },
    fwh: { t: '給水加熱器', d: 'タービンの途中から蒸気を少し抜き出し（抽気）、給水を温める。ボイラで足す熱が減るので効率が上がる。これが再生サイクル。', v: ts ? [['抽気', Object.entries(ts.bleed).map(([pp, y]) => `${pp} MPa で ${pct(y)}`).join('、')], ['給水の温度', `${Math.round(p.B.T)}℃`]] : [], u: [UN.g6] },
    tr: { t: '主変圧器', d: '発電機の電圧（十数 kV）を送電の電圧まで上げて、系統へ送り出す。', v: [['送り出す電力', c ? `${Gm.fmtKw(vs.out * (1 - c.aux))}（出力 ×（1 − 所内率 ${pct(c.aux, 1)}））` : Gm.fmtKw(vs.out)]], u: [UN.g12, UN.k4] },
    tower: { t: '送電線', d: 'ここから先が地図の送電線。', u: [] },
    sea: { t: '海（冷却水）', d: '復水器を冷やす水を海からとり、少し温まった水を海へ返す。燃料を船で受け取るのと冷却水のために、大きな火力の多くは海沿いにある。', u: [UN.g6] },
    river: { t: '川（冷却水）', d: vs.ts ? '復水器を冷やす水を川からとり、少し温まった水を川へ返す。内陸の発電所は、燃料を貨車で受け取る。' : 'ボイラの水を川からくむ。蒸気機関の使い終わった蒸気は外へ捨てる（復水器なし）。', u: [UN.g6] },
    // 直流の石炭火力
    kikan: { t: '汽缶室', d: 'ボイラ（汽缶）を置いた部屋。石炭を手でくべて火をたき、水を沸かして蒸気をつくる。', u: [UN.g5], go: true },
    engineB: { t: '機関室', d: '蒸気機関と直流発電機を置いた部屋。はずみ車からベルトで発電機を回す。', u: [UN.dc1], go: true },
    dcboiler: { t: 'ボイラ（炉筒煙管ボイラ）', d: '横向きの筒の中を炎と煙の管が通り、まわりの水を沸かす。低い圧力の蒸気しか作れない。', u: [UN.g5] },
    engine: { t: '蒸気機関', d: 'ピストンが蒸気に押されて行ったり来たりし、クランクで回転に変える。はずみ車で回転をなめらかにする。使い終わった蒸気は外へ捨てる。', u: [UN.g5] },
    dcgen: { t: '直流発電機', d: 'ベルトで回す直流発電機。整流子とブラシで直流を取り出す。電圧は 200 V ほどなので、遠くへは送れない。', v: [['いまの出力', Gm.fmtKw(vs.out)]], u: [UN.dc1, UN.dcr] },
    dcline: { t: '直流の配電線', d: '直流 200 V の配電線。電圧が低くて損失が大きいので、町の中にしか届かない。', u: [UN.dcr] },
  };
  const x = T[k];
  if (!x) return null;
  return { k, t: x.t, d: x.d, v: x.v || [], u: x.u.length ? unitsOf(...x.u) : [], go: !!x.go, gov: !!x.gov };
}

// ============================ 1.36.0 改造 ============================
// 見本：試作 v2 の「改造」の欄。選ぶ前は材料だけ（改造したあとの蒸気の値・燃料の性質）。前後の表と取り戻せる日数は工事が終わってから
export const MOD_TEXT = {
  regen: { what: 'タービンの途中から蒸気を少し抜き出し（抽気、0.15 MPa）、ボイラに入る給水を温める（給水加熱器）。', hist: '', u: [UN.g6] },
  reheat: { what: '主蒸気を 4 MPa・400℃ → 10 MPa・538℃ に上げ、高圧タービンを出た蒸気を 2.5 MPa で 538℃ まで温め直す（再熱器）。給水加熱器は 2.5・0.4 MPa の 2 段。', hist: '高温高圧・再熱の火力は 1950 年代半ばから（中部電力 三重火力 1955。参考）', u: [UN.g6, UN.g5] },
  sc: { what: '主蒸気を水の臨界点（22.1 MPa・374℃）より上の 24.1 MPa に上げる。水と蒸気の区別がなくなるのでドラムがなくなり、貫流ボイラになる。再熱は 4 MPa で 566℃。', hist: '姫路第二 4 号（1968 年 3 月、45 万 kW）が超臨界圧で、初の 2 段再熱', u: [UN.g5, UN.g6] },
  h2: { what: '発電機の中の空気を水素に替える。水素は空気より軽く、よく熱を運ぶので、回転の風損が減る。純度 90% 以上を保ち、軸のすき間は密封油でふさぐ。', hist: '', u: [UN.g7] },
  toOil: { what: 'バーナーを重油用に替え、重油タンクを建てる。灰がほとんど出ないので、集じん器と貯炭場は使わなくなる。', hist: '清水火力（中部電力）が 1951 年に石炭ボイラを改造して、国内初の重油専焼に', u: [UN.g6] },
  toCoal: { what: '石炭用のバーナーと微粉炭機に戻し、貯炭場・集じん器・灰の処理を置き直す。補機の動力が増え、石炭は火が安定する量に下限がある。', hist: '石油危機のあと、西条 1・2 号（四国電力）が 1981〜84 年に重油から石炭へ。1979 年に石油火力の新設を原則やめる国際合意', u: [UN.g6] },
  low: { what: '出力に合わせて蒸気の圧力も下げる「変圧運転」ができるように、ボイラの水の管を斜めに巻き直し、水を回すポンプを付ける。火を小さくしても、管の水の流れが保てる。', hist: '五井 2 号（東京電力）が 1987 年に、夜に止めて朝に動かすための改造工事。給水ポンプも替えれば 15% まで下げられる、という案があった', u: [UN.g5, UN.g6] },
};
const MOD_LAB = { done: '済み', can: '改造できる', lock: 'まだ', no: 'できない' };
// 1.58.0 低負荷運転の材料：出力ごとの効率と 1 kWh の燃料費（得かどうかは書かない）
function lowMatHtml(vs) {
  const lo = Gm.plantMin({ ...vs.p, low: true });
  const rows = [...new Set([1, 0.5, vs.min, lo])].sort((a, b) => b - a).map((x) => {
    const e = (vs.eff * x) / Gm.partFactor(x);
    const tag = x === lo ? '改造したあとの最低' : x === vs.min ? 'いまの最低' : '';
    return `<tr><td>${pct(x, 0)}${tag ? `（${tag}）` : ''}</td><td>${Gm.fmtKw(x * vs.p.kw)}</td><td>${pct(e)}</td><td>${((vs.cost * vs.eff) / e).toFixed(2)} 円</td></tr>`;
  }).join('');
  return `<p class="gp-note">材料（この発電所の出力と効率）</p><table class="gp-mt"><tr><th>出力</th><th></th><th>送電端の効率</th><th>1 kWh の燃料費</th></tr>${rows}</table>
    <p class="gp-note">下げられる所は燃料で違う。重油・LNG は ${pct(Gm.LOW_MIN.oil, 0)}、石炭は ${pct(Gm.LOW_MIN.coal, 0)}。石炭の粉は、炉の温度が下がると火がつきにくい。</p>`;
}
// 方式の改造の材料：改造したあとの点の圧力・温度・h・理想の h と抽気
export function modMatHtml(g, vs, key) {
  const M = Gm.PLANT_MODS[key];
  if (M.to) {
    const ts = PLANT_TS[M.to];
    const rows = ['A', 'B', 'C', 'R1', 'R2', 'D'].filter((k) => ts.pts[k]).map((k) => {
      const q = ts.pts[k];
      return `<tr><td>${PT_LAB[k]} ${esc(PT_NAME[k])}</td><td>${mpa(q.P)}</td><td>${Math.round(q.T)}℃</td><td>${num(q.h)}</td><td>${q.hs ? num(q.hs) : '—'}</td></tr>`;
    }).join('');
    const bl = Object.entries(ts.bleed || {}).map(([pp, y]) => `${pp} MPa で ${pct(y)}`).join('、');
    return `<p class="gp-note">材料（改造したあとの蒸気。いまの値は T-s 線図の点や部品を押すと見られる）</p><table class="gp-mt"><tr><th>点</th><th>圧力</th><th>温度</th><th>h kJ/kg</th><th>理想の h</th></tr>${rows}</table>
      <p class="gp-note">「理想の h」はタービンで断熱に膨らんだときの値。タービンの内部効率は 85%。${bl ? `抽気：${bl}。` : ''}</p>`;
  }
  if (key === 'h2') return '<p class="gp-note">材料：空気と水素（0℃・1 気圧）</p><table class="gp-mt"><tr><th></th><th>密度 kg/m³</th><th>熱伝導率 W/(m·K)</th></tr><tr><td>空気</td><td>1.29</td><td>0.024</td></tr><tr><td>水素</td><td>0.090</td><td>0.17</td></tr></table>';
  if (key === 'low') return lowMatHtml(vs);
  const p = vs.p;
  const cAt = (f) => Gm.plantChain({ ...p, fuel: f });
  const C = cAt('coal'), O = cAt('oil');
  const pr = (f) => Gm.fuelPrice(g, vs.t, null, f).toFixed(2);
  return `<p class="gp-note">材料（この発電所のボイラで燃やしたとき）</p><table class="gp-mt"><tr><th></th><th>石炭</th><th>重油</th></tr>
    <tr><td>発熱量</td><td>${num(Gm.FUEL_H.coal)} kJ/kg</td><td>${num(Gm.FUEL_H.oil)} kJ/kg</td></tr>
    <tr><td>燃料の値段（いま）</td><td>${pr('coal')} 円/kWh（熱）</td><td>${pr('oil')} 円/kWh（熱）</td></tr>
    <tr><td>運び代</td><td>${Gm.FUELS.coal.haul ? `×${Gm.fuelHaul(g, p.site, 'coal').k.toFixed(2)}` : '—'}</td><td>船で直接（×1.00）</td></tr>
    <tr><td>ボイラ効率</td><td>${pct(C.boiler)}</td><td>${pct(O.boiler)}</td></tr>
    <tr><td>所内率</td><td>${pct(C.aux, 1)}</td><td>${pct(O.aux, 1)}</td></tr>
    <tr><td>最低出力</td><td>${pct(Gm.plantMin({ ...p, fuel: 'coal' }), 0)}</td><td>${pct(Gm.plantMin({ ...p, fuel: 'oil' }), 0)}</td></tr>
    <tr><td>灰・集じん器</td><td>多い・要る</td><td>ほぼない・要らない</td></tr></table>
    <p class="gp-note">重油は石油危機で値段が跳ね上がる。石炭で燃やすと補機の動力が増える（日立評論 1980-4：送電端の総合効率は約 1% 低い）。</p>`;
}
// 工事が終わったあとの前後の表
export function modResultHtml(p) {
  const r = p.modLast;
  if (!r?.before || !r?.after) return '';
  const M = Gm.PLANT_MODS[r.key];
  const b = r.before, a = r.after;
  if (r.key === 'low') {
    // 1.58.0 変わるのは最低出力だけ：いちばん絞ったときの出力と効率を並べる
    const eAt = (s) => (s.eff * s.min) / Gm.partFactor(s.min);
    const lr = (nm, f) => `<tr><td>${nm}</td><td>${f(b)}</td><td>${f(a)}</td></tr>`;
    return `<div class="gp-modres"><h4>改造が終わった：${esc(M.name)}（工期 ${r.days} 日）</h4><table class="gp-mt"><tr><th></th><th>前</th><th>後</th></tr>
      ${lr('最低出力', (s) => `${pct(s.min, 0)}（${Gm.fmtKw(s.min * p.kw)}）`)}${lr('そのときの送電端の効率', (s) => pct(eAt(s)))}${lr('定格の送電端の効率', (s) => pct(s.eff))}</table>
      <p class="gp-note">絞れる幅が広がった。絞るほど効率は下がる。</p></div>`;
  }
  const xOf = (s) => PLANT_TS[s.cyc]?.x;
  const tph = (s) => (3600 * s.kw) / ((s.eff / (1 - s.aux)) * (Gm.FUEL_H[s.fuel] || 25000)) / 1000;
  const row = (nm, x, y, f) => `<tr><td>${nm}</td><td>${f(x)}</td><td>${f(y)}</td></tr>`;
  const save = b.day - a.day;
  return `<div class="gp-modres"><h4>改造が終わった：${esc(M?.name || r.key)}（工期 ${r.days} 日）</h4><table class="gp-mt"><tr><th></th><th>前</th><th>後</th></tr>
    ${row('送電端の熱効率（いま）', b.eff, a.eff, (v) => pct(v))}${row('燃料費', b.cost, a.cost, (v) => `${v.toFixed(2)} 円/kWh`)}${row(`1 日の燃料費（${Gm.fmtKw(b.kw)}で 24 時間）`, b.day, a.day, yenTxt)}
    ${row('タービン出口の乾き度', xOf(b), xOf(a), (v) => (v == null ? '—' : v.toFixed(3)))}${row('1 時間の燃料', tph(b), tph(a), (v) => `${v.toFixed(1)} t`)}
    ${b.fuel !== a.fuel ? row('燃料', b.fuel, a.fuel, (v) => Gm.FUELS[v]?.name || v) : ''}${Math.abs(b.aux - a.aux) > 1e-9 ? row('送り出す電力', b.kw * (1 - b.aux), a.kw * (1 - a.aux), (v) => Gm.fmtKw(v)) : ''}${Math.abs(b.min - a.min) > 1e-9 ? row('最低出力', b.min, a.min, (v) => pct(v, 0)) : ''}</table>
    <p class="gp-note">${save > 0 ? `1 日 ${yenTxt(save)} 安くなった。${r.yen > 0 ? `改造の円（${yenTxt(r.yen)}）は約 ${num(r.yen / save)} 日で取り戻せる見込み。` : ''}` : save < 0 ? `1 日 ${yenTxt(-save)} 高くなった（燃料の値段の差）。` : ''}${r.key === 'reheat' ? '効率が上がったのは主に温度と圧力を上げたから。再熱そのものは出口の蒸気を乾かす役目が大きい（乾き度を見比べて）。' : ''}</p></div>`;
}
// 改造の欄（カードの並び）。payHtml(q)：費用の行と払うボタン（呼び出し側の建設と同じ形）
export function modsHtml(g, lc, vs, { payHtml = () => '', unitButtons = () => '', open = new Set() } = {}) {
  const p = vs.p;
  if (!vs.ts) return { html: '', can: 0, show: false };
  let h = '';
  if (p.modAt > g.t) {
    const M = Gm.PLANT_MODS[p.modKey];
    h += `<div class="gp-mod gp-work"><h3>${esc(M?.name || '')}<span class="gp-st can">改造中 あと ${Math.max(1, Math.ceil((p.modAt - g.t) / 24))} 日</span></h3><p class="gp-note">工事のあいだ発電所は止まる（需給・運転パネル・起動停止計画でも止まっている扱い）。</p></div>`;
  }
  h += modResultHtml(p);
  let can = 0;
  for (const key of Gm.PLANT_MOD_KEYS) {
    const s = Gm.plantModState(g, lc, p, key);
    if (s.st === 'hide') continue;
    if (s.st === 'can') can++;
    const M = Gm.PLANT_MODS[key];
    const T = MOD_TEXT[key];
    const q = s.st === 'can' ? Gm.quotePlantMod(g, lc, p.id, key) : null;
    const lab = MOD_LAB[s.st];
    h += `<details class="gp-mod" data-mod="${key}"${open.has(key) ? ' open' : ''}><summary><h3>${esc(M.name)}<span class="gp-st ${s.st}">${lab}</span></h3><p class="gp-why">${esc(s.why || T.what)}</p></summary>
      ${s.why ? `<p>${esc(T.what)}</p>` : ''}${T.hist ? `<p class="gp-note">史実：${esc(T.hist)}</p>` : ''}
      ${s.st === 'done' ? '' : modMatHtml(g, vs, key)}
      ${unitButtons(unitsOf(...T.u))}
      ${q?.ok ? `<p class="gp-note">建設費の ${Math.round(M.costK * 100)}%${q.proto ? '（試作：3 倍）' : ''}・工事中は止まる</p>${payHtml(q)}` : ''}
    </details>`;
  }
  if (p.type === 'lngFire') h += '<p class="gp-note">LNG 火力は建てたときから超臨界圧（貫流ボイラ）なので、改造は水素冷却と低負荷運転だけ。</p>';
  return { html: h, can, show: true, work: p.modAt > g.t };
}

// ============================ 画面 ============================
let active = null;
let otherCloser = null;
let openSeq = 0;
export function closePlantView() {
  openSeq++;
  if (otherCloser) {
    const c = otherCloser;
    otherCloser = null;
    c();
  }
  if (!active) return;
  const a = active;
  active = null;
  clearInterval(a.timer);
  a.io?.disconnect();
  document.removeEventListener('keydown', a.onKey);
  a.ov.remove();
  a.onClose?.();
}
const thermalAt = (g, site) => (g.plants || []).filter((x) => x.site === site && Gm.plantViewable(x)).sort((a, b) => b.kw - a.kw);

export function openPlantView(opts = {}) {
  const { getGrid, getLc, plantId, unitButtons = () => '', onGoUnit = null, onGov = null, onClose = null, payHtml = null, onPayMod = null } = opts;
  closePlantView();
  const g0 = getGrid();
  const p0 = (g0.plants || []).find((x) => x.id === plantId);
  if (!p0 || !Gm.plantViewable(p0)) return false;
  seePlant(plantId); // 1.75.0 まわりの音
  if (!Gm.PLANT_VIEW[p0.type]) {
    // 水力（gridhydro.js）・原子力（gridnuke.js、1.52.0）は別の画面。同じ地点の切り替えで行き来する
    const seq = openSeq;
    const nuc = p0.type === 'nuclear', cc = p0.type === 'ccFire', geo = p0.type === 'geo', ow = p0.type === 'owind', bio = p0.type === 'bio'; // 1.85.0 バイオマス（gridbioview.js）・1.82.0 洋上風力（gridowview.js）・ 1.69.0 コンバインドサイクル（gridccview.js）・1.72.0 地熱（gridgeoview.js）
    (nuc ? import('./gridnuke.js') : cc ? import('./gridccview.js') : geo ? import('./gridgeoview.js') : ow ? import('./gridowview.js') : bio ? import('./gridbioview.js') : import('./gridhydro.js')).then((m) => {
      if (seq !== openSeq) return;
      otherCloser = nuc ? m.closeNukeView : cc ? m.closeCcView : geo ? m.closeGeoView : ow ? m.closeOwView : bio ? m.closeBioView : m.closeHydroView;
      (nuc ? m.openNukeView : cc ? m.openCcView : geo ? m.openGeoView : ow ? m.openOwView : bio ? m.openBioView : m.openHydroView)({ ...opts, onSwitchPlant: (nid) => openPlantView({ ...opts, plantId: nid }) });
    });
    return true;
  }
  const S = { id: plantId, tab: Gm.PLANT_VIEW[p0.type].cyc ? 'ts' : 'chain', view: 'in', sel: null, seg: null, key: '', modOpen: new Set(), modKey: '' };
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gplant';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', '発電所を見る');
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head"><button class="back gm-back" type="button" data-gpclose>‹ 戻る</button><div class="gm-title"><b>発電所を見る${info('values')}</b><small data-gp="sub"></small></div></header>
    <div class="gm-body gp-body" data-gp="body">
      <div class="gp-chips" data-gp="chips"></div>
      <div class="gp-pick" data-gp="pick"></div>
      <div class="gp-band"><div class="gm-tabs" role="tablist" data-gp="tabs"></div><div class="gm-pane gp-pane" data-gp="pane"></div></div>
      <div class="gp-vtog" data-gp="vtog"><button type="button" data-v="out">外観</button><button type="button" data-v="in">中を見る</button></div>
      <div class="gp-scene" data-gp="scene"><svg class="gp-sc" data-gp="svg" viewBox="0 0 960 300" role="img" aria-label="発電所の景色"></svg></div>
      <p class="gp-hint" data-gp="hint"></p>
      <details class="gp-sec" data-gp="modsec" hidden><summary>改造 <small data-gp="modsum"></small></summary><div data-gp="mods"></div></details>
      <details class="gp-sec" data-gp="runsec"><summary>数字で見る運転 <small>発電端と送電端・起動・最低出力・燃料の値段</small></summary><div data-gp="run"></div></details>
      <div class="gm-units" data-gp="units"></div>
    </div>
    <div class="gp-sheet" data-gp="sheet" aria-live="polite"></div>
  </div>`;
  document.body.append(ov);
  const $ = (n) => ov.querySelector(`[data-gp="${n}"]`);
  const plant = () => (getGrid().plants || []).find((x) => x.id === S.id);
  let vs = null;

  function calc() {
    const p = plant();
    if (!p) return null;
    vs = plantViewState(getGrid(), getLc(), p);
    return vs;
  }
  function renderHead() {
    const eraNm = Gm.ERAS[(vs.era || 1) - 1]?.name || '';
    $('sub').textContent = `${vs.siteName}の${vs.D.name} ${Gm.fmtKw(vs.p.kw)} ・ ${eraNm}`;
    const chip = (a, b) => `<span class="gp-chip">${a} <b>${b}</b></span>`;
    $('chips').innerHTML = [
      chip('出力', `${Gm.fmtKw(vs.out)}／${Gm.fmtKw(vs.p.kw)}`),
      chip('送電端', `${pct(vs.eff)}・上限 ${pct(vs.hi, vs.hi * 100 % 1 ? 1 : 0)}`),
      chip('燃料', `${vs.tph.toFixed(1)} t/h`),
      chip('燃料費', `${vs.cost.toFixed(2)} 円/kWh`),
      vs.running ? '' : `<span class="gp-chip gp-stopc">${esc(vs.status.label)}</span>`,
    ].join('');
    const list = thermalAt(getGrid(), vs.p.site);
    $('pick').innerHTML = list.length > 1 ? list.map((x, i) => `<button type="button" class="btn small${x.id === S.id ? ' on' : ''}" data-gppick="${x.id}">#${i + 1} ${esc(Gm.PLANTS[x.type].short)} ${Gm.fmtKw(x.kw)}</button>`).join('') : '';
    $('pick').hidden = list.length < 2;
  }
  function renderBand() {
    const tabs = vs.ts ? [['ts', 'T-s 線図'], ['chain', '効率の鎖'], ['fuel', '燃料の量']] : [['chain', '効率'], ['fuel', '燃料の量']];
    if (!tabs.some(([k]) => k === S.tab)) S.tab = tabs[0][0];
    $('tabs').innerHTML = tabs.map(([k, n]) => `<button type="button" role="tab" data-gptab="${k}" class="${S.tab === k ? 'on' : ''}" aria-selected="${S.tab === k}">${n}</button>`).join('');
    $('pane').innerHTML = S.tab === 'ts' ? tsTabHtml(vs, S.seg) : S.tab === 'chain' ? chainTabHtml(vs) : fuelTabHtml(vs);
  }
  function renderRun() {
    const D = vs.D, c = vs.chain;
    const fName = Gm.FUELS[vs.fuel]?.name || '石炭';
    const sendKw = c ? vs.out * (1 - c.aux) : vs.out;
    $('run').innerHTML = `<p><b>発電端と送電端</b>：${c ? `発電機の出力 ${Gm.fmtKw(vs.out)} のうち、所内（ポンプ・送風機${vs.fuel === 'coal' ? '・微粉炭機' : ''}など）で ${pct(c.aux, 1)} を使い、送り出すのは ${Gm.fmtKw(sendKw)}。効率も同じで、送電端 ＝ 発電端 ×（1 − 所内率）。需給の計算には、所内率を入れていません。` : '直流の発電所は内訳を出さない。'}</p>
      ${D.start > 0 ? `<p><b>起動</b>：${vs.start.dss ? `${vs.start.h[0]}〜${vs.start.h[1]} 時間（止めていた長さで変わる）・起動費 ${yenTxt(vs.start.cost[0])}〜${yenTxt(vs.start.cost[1])}` : `${D.start} 時間${D.ac ? `・起動費 ${yenTxt(vs.start.now)}` : ''}`}。${esc(vs.startWhy)}。</p>` : ''}
      <p><b>最低出力</b>：定格の ${Math.round(vs.min * 100)}%${vs.p.low ? '（低負荷運転に改造した）' : vs.min !== D.min ? '（石炭で燃やしているので上がった）' : ''}${info('minout')}。${esc(Gm.PART_WHY)}。</p>
      <p><b>燃料の値段</b>：${fName}・${vs.fuelPlan} ${vs.unitPrice.toFixed(2)} 円/kWh（熱）${Gm.FUELS[vs.fuel]?.haul ? `・運び代 ×${vs.haul.k.toFixed(2)}${vs.haul.reason ? `（${esc(vs.haul.reason)}）` : ''}` : '・船で直接届く'}。これを送電端の効率 ${pct(vs.eff)} で割ると、燃料費 ${vs.cost.toFixed(2)} 円/kWh。</p>`;
    $('units').innerHTML = unitButtons(vs.ts ? PLANT_UNITS : unitsOf(UN.g5, UN.dc1, UN.dcr));
  }
  // 1.36.0 改造の欄（状態が変わったときだけ描き直す。開いたカードは開いたまま）
  function renderMods(force = false) {
    const g = getGrid(), lc = getLc();
    const sig = `${S.id}|${vs.p.modAt || 0}|${vs.p.modLast?.t || ''}|${Gm.PLANT_MOD_KEYS.map((k) => Gm.plantModState(g, lc, vs.p, k).st).join(',')}|${Math.floor(g.yen / 1e4)}`;
    if (!force && sig === S.modKey) return;
    S.modKey = sig;
    const r = modsHtml(g, lc, vs, { payHtml: payHtml || (() => ''), unitButtons, open: S.modOpen });
    $('modsec').hidden = !r.show;
    $('mods').innerHTML = r.html;
    $('modsum').textContent = r.work ? '工事中' : r.can ? `改造できる ${r.can}` : '';
  }
  function sceneClass() {
    const svg = $('svg');
    const cls = ['gp-sc', S.view === 'in' ? 'gp-inside' : 'gp-outside', vs.running ? 'gp-run' : 'gp-stop', vs.night >= 1 ? (vs.running ? 'gp-lit' : 'gp-dark') : vs.night ? 'gp-dusk' : ''];
    svg.setAttribute('class', cls.filter(Boolean).join(' '));
    svg.style.setProperty('--gpf', `${(vs.flow || 1.5).toFixed(2)}s`);
    const fl = svg.querySelectorAll('.gp-flames');
    fl.forEach((el) => el.style.setProperty('--fl', vs.flame.toFixed(2)));
    ov.querySelectorAll('[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === S.view));
    $('hint').textContent = vs.ts
      ? `横に動かせます。建屋や部品を押すと説明。中を見るでは、赤＝蒸気・${vs.ts.rh ? '橙＝再熱の蒸気・' : ''}青＝水・緑＝冷却水・灰＝排ガス・黄＝電気。${vs.running ? '' : `いまは${vs.status.label}なので、流れは止まっている。`}`
      : `横に動かせます。部屋や機械を押すと説明。中を見るでは、赤＝蒸気・黄＝電気。${vs.running ? '' : `いまは${vs.status.label}なので止まっている。`}`;
  }
  function renderScene() {
    const { svg, W } = plantSceneSvg(vs, S.sel);
    const el = $('svg');
    el.innerHTML = svg;
    el.setAttribute('viewBox', `0 0 ${W} 300`);
    el.style.width = `${W}px`;
    S.key = sceneKey();
    sceneClass();
  }
  const sceneKey = () => `${S.id}|${vs.night}|${vs.cyc}|${vs.fuel}|${vs.h2}|${vs.low}|${vs.fresh || ''}`;
  function markSel() {
    $('svg').querySelectorAll('.gp-hit').forEach((el) => el.classList.toggle('sel', el.dataset.k === S.sel));
    ov.querySelectorAll('.gp-seg').forEach((el) => el.classList.toggle('on', el.dataset.seg === S.seg));
    const si = $('seginfo');
    if (si) si.textContent = S.seg ? SEG[S.seg].t : TS_HINT;
  }
  function scrollTo(k, smooth = true) {
    const sc = $('scene');
    const x = POS[k];
    if (x == null || !sc) return;
    sc.scrollTo({ left: Math.max(0, x - sc.clientWidth / 2), behavior: smooth ? 'smooth' : 'auto' });
  }
  function closeSheet() {
    $('sheet').classList.remove('on');
    S.sel = null;
    S.seg = null;
    markSel();
  }
  function openPart(k) {
    const x = partInfo(vs, k);
    if (!x) return;
    if (S.sel === k && $('sheet').classList.contains('on')) return closeSheet();
    S.sel = k;
    S.seg = vs.ts ? segOfPart(vs.cyc, k) : null;
    if (S.seg && S.tab !== 'ts') {
      S.tab = 'ts';
      renderBand();
    }
    markSel();
    const govBtn = x.gov && onGov ? (getLc()?.gate?.freq ? '<button type="button" class="btn small" data-gpgov>設定を変える</button>' : '<p class="gp-note">周波数の単元（電力系統工学）で 1 問正解すると、地点の詳細で設定を変えられる。</p>') : '';
    $('sheet').innerHTML = `<h3>${esc(x.t)}<button type="button" class="gp-x" data-gpx aria-label="閉じる">×</button></h3><p>${esc(x.d)}</p>
      ${x.v.length ? `<dl>${x.v.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}
      ${S.seg ? `<p class="gp-note">T-s 線図で光っている区間：${esc(SEG[S.seg].t)}</p>` : ''}
      ${x.go && S.view !== 'in' ? '<button type="button" class="btn small" data-gpin>中を見る</button> ' : ''}${govBtn}
      ${unitButtons(x.u)}`;
    $('sheet').classList.add('on');
  }
  function pickSeg(k) {
    if (S.seg === k) return closeSheet();
    const part = partOfSeg(vs.cyc, k);
    if (S.view !== 'in') {
      S.view = 'in';
      sceneClass();
    }
    openPart(part);
    S.seg = k;
    markSel();
    scrollTo(part);
  }
  function renderAll(first) {
    if (!calc()) return closePlantView();
    renderHead();
    renderBand();
    renderRun();
    renderMods(true);
    renderScene();
    markSel();
    if (first) requestAnimationFrame(() => scrollTo(vs.ts ? 'boilerB' : 'kikan', false));
  }
  // 時間が進んだら数字と動きだけ直す（景色は昼夜が変わったときだけ描き直す）
  function tick() {
    if (!active || active.ov !== ov || !ov.isConnected) return;
    if (!calc()) return closePlantView();
    renderHead();
    if (S.tab !== 'ts') renderBand();
    renderRun();
    renderMods();
    if (sceneKey() !== S.key) {
      renderScene();
      markSel();
    } else sceneClass();
  }

  ov.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-gpclose]')) return closePlantView();
    if (t.closest('[data-gpx]')) return closeSheet();
    const ug = t.closest('[data-unitgo]');
    if (ug) {
      const u = ug.dataset.unitgo;
      closePlantView();
      return onGoUnit?.(u);
    }
    if (t.closest('[data-gpgov]')) {
      const p = plant();
      closePlantView();
      return onGov?.(p);
    }
    if (t.closest('[data-gpin]')) {
      S.view = 'in';
      sceneClass();
      return closeSheet();
    }
    // 1.36.0 改造する（払い方は建設と同じ。data-bgo＝yen・bond・sub）
    const bg = t.closest('[data-bgo]');
    if (bg && onPayMod) {
      const key = bg.closest('[data-mod]')?.dataset.mod;
      if (key) {
        Promise.resolve(onPayMod(S.id, key, bg.dataset.bgo)).then(() => active?.ov === ov && renderAll(false));
        return;
      }
    }
    const pk = t.closest('[data-gppick]');
    if (pk) {
      const nid = pk.dataset.gppick;
      const np = (getGrid().plants || []).find((x) => x.id === nid);
      if (np && !Gm.PLANT_VIEW[np.type]) return openPlantView({ ...opts, plantId: nid });
      S.id = nid;
      seePlant(nid);
      S.sel = null;
      S.seg = null;
      $('sheet').classList.remove('on');
      return renderAll(true);
    }
    const tb = t.closest('[data-gptab]');
    if (tb) {
      S.tab = tb.dataset.gptab;
      return renderBand(), markSel();
    }
    const vb = t.closest('[data-v]');
    if (vb) {
      S.view = vb.dataset.v;
      return sceneClass();
    }
    const sg = t.closest('[data-seg]');
    if (sg) return pickSeg(sg.dataset.seg);
    const h = t.closest('.gp-hit');
    if (h) {
      // 外観で中の部品は押せない（CSS）。建屋を押すと説明と「中を見る」
      return openPart(h.dataset.k);
    }
  });
  ov.addEventListener('toggle', (e) => {
    const d = e.target.closest?.('[data-mod]');
    if (d) d.open ? S.modOpen.add(d.dataset.mod) : S.modOpen.delete(d.dataset.mod);
  }, true);
  const onKey = (e) => {
    if (e.key === 'Escape') closePlantView();
  };
  document.addEventListener('keydown', onKey);
  // 動きは景色が見えている間だけ（町を見るの決まり）
  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((es) => es.forEach((en) => $('svg')?.classList.toggle('gp-paused', !en.isIntersecting)));
    io.observe($('scene'));
  }
  active = { ov, onClose, onKey, io, timer: setInterval(tick, 3000) };
  renderAll(true);
  return true;
}
