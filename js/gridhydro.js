// 1.47.0 発電所を見る（水力・揚水）：山の断面（外観／中を見る）・出力の式・水の量・水車の選び方・部品の説明
// 見本：試作/水力の発電所を見る_試作_v2.html。入口（gridplant.js）から動的 import('./gridhydro.js') で開く。計算は変えない（見せるだけ）
import * as Gm from './grid.js';
import { turbBandSvg, turbCutawayHtml, turbIconSvg } from './gridturbart.js';
import { info } from './help.js';
import { mountVs, vsHead, vsModHtml, vsPanelHtml } from './gridvsview.js'; // 1.83.0 可変速揚水

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const num = (x) => Math.round(x).toLocaleString('ja-JP');
const fmtH = (x) => (x >= 100 ? Math.round(x).toLocaleString('ja-JP') : Number(x.toFixed(1)).toLocaleString('ja-JP'));
const fmtQ = (x) => (x >= 100 ? Math.round(x).toLocaleString('ja-JP') : x >= 10 ? x.toFixed(1) : x.toFixed(2));
const nightOf = (t) => {
  const h = ((t % 24) + 24) % 24;
  return h >= 18 || h <= 5 ? 1 : h === 17 || h === 6 ? 0.5 : 0;
};

// ---- 単元（発変電工学 U01〜U04・U12、電験 電力の水力） ----
const UN = {
  g1: 'generation-U01', g2: 'generation-U02', g3: 'generation-U03', g4: 'generation-U04', g12: 'generation-U12',
  d3: 'denken3-denryoku-U01', d2: 'denken2-denryoku-U01', k3: 'denken3-kikai-U03', k2: 'denken2-kikai-U03', k4: 'denken3-kikai-U04',
};
export const HYDRO_UNITS = [UN.g1, UN.g2, UN.g3, UN.g4, UN.g12, UN.d3, UN.d2];
const unitsOf = (...u) => [...new Set([...u, UN.d3, UN.d2])];

// 水車ごとの短い説明
const TURB_DESC = {
  pelton: '高い落差で少ない水をノズルから高速で噴き出し、羽根（バケット）に当てて回す衝動水車。水は空気中を落ちるので吸出し管がない。',
  francis: '渦巻ケーシングから羽根車へ水を流し込み、圧力と速度の両方で回す反動水車。中〜高落差まで広く使われ、国内でいちばん多い。',
  diag: '水を軸に対して斜めに流す反動水車（デリア水車）。羽根の角度を変えられ、落差や水量の変化が大きい貯水池式に向く。',
  prop: '低い落差で大きな水量を軸方向に流す反動水車（羽根角を変えられるものはカプラン水車）。比速度が大きく、低い落差でも回転数を確保できる。',
  pumpt: '1 台で水車とポンプを兼ねる可逆ポンプ水車（多くはフランシス形）。発電と逆向きに回して下池から上池へ水をくみ上げる。',
};

// 部品の真ん中の x（スクロール用）
const POS = {
  river: 80, weir: 145, pondw: 175, lake: 170, upper: 165, sand: 225, tunnel: 380, tank: 515, surge: 515,
  dam: 340, spill: 350, intake: 365, penstock: 605, house: 760, valve: 696, turb: 752, nozzle: 720,
  casing: 752, draft: 752, gen: 752, exc: 752, gov: 798, tail: 880, lower: 885, tr: 955, tower: 1040,
};

// ---- いまの値（計算は今のまま。hydroSpec・flowFactor・pumpedEff・plantStatus） ----
export function hydroViewState(g, lc, p) {
  const t = g.t;
  const type = p.type;
  const D = Gm.PLANTS[type];
  const V = Gm.HYDRO_VIEW[type];
  const node = Gm.nodeOf(g, p.site);
  const hz = p.hz || g.hz || 50;
  const roundTrip = type === 'pumped' ? Gm.pumpedEff(p, lc, g) : null;
  const spec = Gm.hydroSpec(g, p, { hz, roundTrip });
  const status = Gm.plantStatus(g, lc, p);
  const ready = Gm.plantReady(p, t);
  const out = Math.max(0, g.last?.plants?.[p.id] || 0);
  const pumpKw = type === 'pumped' ? Math.max(0, g.last?.pumpBy?.[p.id] || 0) : 0;
  const running = ready && out > 1e-6;
  const pumping = type === 'pumped' && ready && pumpKw > 1e-6;
  const condActive = !!(g.acRules && p.condMode && ready && !p.on && !(pumpKw > 0.05) && !running);
  const activeKw = pumping ? pumpKw : out;
  const load = p.kw > 0 ? Math.min(1, activeKw / p.kw) : 0;
  const qNow = pumping ? spec.pump.qPumpOf(pumpKw) : running ? spec.qOf(out) : 0;
  const flowK = Gm.flowFactor(g, t, p);
  const flowReg = Gm.flowRegionOf(g, p.site);
  const flowRegName = Gm.FLOW_REGION_NAME?.[flowReg] || (flowReg === 'snow' ? '日本海・雪国' : '太平洋側');
  const flowSt = Gm.flowState(flowK);
  const rawHist = Array.isArray(g.flow?.hist) && g.flow.hist.length ? g.flow.hist : [{ d: Math.floor(t / 24), [flowReg]: flowK }];
  const flowHist = rawHist.slice(-14).map((r) => ({ d: r.d, k: r[flowReg] ?? flowK }));
  const storeH = type === 'pond' ? Gm.POND_HOURS : type === 'dam' ? Gm.DAM_HOURS : type === 'pumped' ? Gm.PUMPED_HOURS : 0;
  const storeMax = storeH * (p.kw || 0);
  const store = Math.max(0, p.store || 0);
  const storeRatio = storeMax > 0 ? Math.min(1, store / storeMax) : 0;
  const flowDur = running || pumping ? 2.1 - 1.15 * load : 0;
  const spinDur = running || pumping ? Math.max(0.35, Math.min(2.8, 60 / Math.max(20, spec.rpm))) : 0;
  const hour = ((t % 24) + 24) % 24;
  return {
    p, t, hour, type, D, V, node, spec, status, ready, out, pumpKw, running, pumping, condActive, load,
    qNow, flowK, flowReg, flowRegName, flowSt, flowHist, storeH, storeMax, store, storeRatio,
    siteName: node?.name || p.site,
    era: g.era || 1,
    hz,
    night: pumping ? 1 : nightOf(t),
    flowDur,
    spinDur,
    gov: D.ac ? Gm.plantGov(p) : null,
  };
}

// ============================ 景色（1100 × 300） ============================
const R = (x, y, w, h, f, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${f.startsWith('.') ? `class="${f.slice(1)}"` : `fill="${f}"`} ${e}/>`;
const lb = (x, y, t, anchor = 'middle', cls = 'gp-lb') => `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${t}</text>`;
const hit = (k, body, box, sel, extra = '') => `<g class="gp-hit${sel === k ? ' sel' : ''}${extra}" data-k="${k}">${body}<rect class="gp-hl" x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" rx="3"/></g>`;
const wpipe = (d, col, flowCol, w = 8, rev = false) => `<path class="gp-pipe" stroke="${col}" stroke-width="${w}" d="${d}"/><path class="gp-flow${rev ? ' gp-rev' : ''}" stroke="${flowCol}" stroke-width="${Math.max(1.8, w * 0.34)}" d="${d}"/>`;

const SKY = { 0: ['#7ec0e8', '#e6f3fa'], 0.5: ['#e6946a', '#f7d8b0'], 1: ['#0e1a34', '#283c63'] };
function hydroDefs(W, night) {
  const [a, b] = SKY[night];
  return `<defs>
    <linearGradient id="ghsky" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
    <linearGradient id="ghwat" x2="0" y2="1"><stop offset="0" stop-color="${night ? '#1f4a70' : '#4fa3d9'}"/><stop offset="1" stop-color="${night ? '#122f4a' : '#2672a6'}"/></linearGradient>
    <linearGradient id="ghrock" x2="0" y2="1"><stop offset="0" stop-color="${night ? '#3f4954' : '#7b8768'}"/><stop offset=".25" stop-color="${night ? '#363c44' : '#857b68'}"/><stop offset="1" stop-color="${night ? '#232830' : '#5e574c'}"/></linearGradient>
    <linearGradient id="ghdam" x2="1"><stop offset="0" stop-color="#dedad0"/><stop offset=".65" stop-color="#c9c3b6"/><stop offset="1" stop-color="#b0aa9c"/></linearGradient>
    <linearGradient id="ghwall" x2="1"><stop offset="0" stop-color="#ece8df"/><stop offset=".75" stop-color="#dad4c6"/><stop offset="1" stop-color="#c4bdb0"/></linearGradient>
    <linearGradient id="ghcav" x2="0" y2="1"><stop offset="0" stop-color="#3c434d"/><stop offset="1" stop-color="#272c34"/></linearGradient>
  </defs>
  <rect width="${W}" height="300" fill="url(#ghsky)"/>
  ${night >= 1
    ? `<circle cx="${W - 76}" cy="34" r="11" fill="#f4f0d8"/><circle cx="${W - 70}" cy="30" r="10" fill="${SKY[1][0]}"/>${Array.from({ length: 24 }, (_, i) => `<circle cx="${(i * 149 + 23) % W}" cy="${(i * 47 + 9) % 105 + 6}" r="${i % 3 ? 0.7 : 1.2}" fill="#fff" opacity=".7"/>`).join('')}`
    : `<circle cx="${W - 76}" cy="36" r="15" fill="${night ? '#ffd2a0' : '#fff5c8'}" opacity=".9"/>
       <g fill="#fff" opacity="${night ? 0.42 : 0.78}"><ellipse cx="210" cy="36" rx="28" ry="8"/><ellipse cx="230" cy="30" rx="16" ry="9"/><ellipse cx="690" cy="48" rx="34" ry="8"/><ellipse cx="672" cy="42" rx="16" ry="8"/></g>`}
  <path d="M0 140 Q150 72 310 118 T650 110 T920 154 L${W} 170 V260 H0Z" fill="${night ? '#1d2d45' : '#96b593'}" opacity=".55"/>
  <path d="M0 164 Q220 110 460 144 T880 176 L${W} 188 V260 H0Z" fill="${night ? '#19263a' : '#7ea07b'}" opacity=".5"/>`;
}

const trees = (pts, night) => pts.map(([x, y, sc = 1]) => `<g transform="translate(${x},${y}) scale(${sc})" pointer-events="none"><path d="M0 0 L-5 12 H5Z M0 -6 L-4 5 H4Z" fill="${night ? '#263a32' : '#4a7548'}"/><rect x="-1" y="12" width="2" height="4" fill="#5e4934"/></g>`).join('');

// 総落差のものさし
function headRuler(x, yTop, yBot, hGross) {
  const ym = (yTop + yBot) / 2;
  return `<g class="gp-hruler" pointer-events="none">
    <line x1="${x}" y1="${yTop}" x2="${x}" y2="${yBot}" stroke="#c8372d" stroke-width="1.4" stroke-dasharray="3 2"/>
    <path d="M${x - 4} ${yTop} H${x + 4} M${x - 4} ${yBot} H${x + 4} M${x - 3} ${yTop + 4} L${x} ${yTop} L${x + 3} ${yTop + 4} M${x - 3} ${yBot - 4} L${x} ${yBot} L${x + 3} ${yBot - 4}" stroke="#c8372d" stroke-width="1.3" fill="none"/>
    <rect x="${x - 36}" y="${ym - 9}" width="72" height="17" rx="4" fill="rgba(255,255,255,.88)" stroke="#c8372d" stroke-width=".9"/>
    <text x="${x}" y="${ym + 3}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#a5281f">総落差 ${fmtH(hGross)} m</text>
  </g>`;
}

// 建屋の中の水車・発電機・励磁機・調速機・入口弁・吸出し管（全4タイプ共通の座標系：建屋中心 cx=752, yBase=246）
function powerhouseSvg(vs, sel, { cavern = false } = {}) {
  const { spec, pumping, running, type } = vs;
  const cx = 752;
  const isPelton = spec.turb === 'pelton';
  const isDiag = spec.turb === 'diag';
  const isProp = spec.turb === 'prop';
  const rev = pumping;
  const spinCls = `gp-hspin${rev ? ' gp-rev' : ''}`;
  let s = '';

  // 建屋（外観）または地下空洞（揚水）
  if (cavern) {
    s += hit('house', `<g class="gp-ext"><path d="M684 156 Q752 134 820 156 V266 H684Z" fill="url(#ghcav)" stroke="#5c6670" stroke-width="2"/><path d="M688 158 Q752 139 816 158" stroke="#8a96a3" stroke-width="1.5" fill="none" stroke-dasharray="4 3"/></g>
      <g class="gp-extwin">${[706, 734, 764, 792].map((x) => R(x, 166, 12, 8, '.gp-win', 'rx="1"')).join('')}</g>`, [680, 136, 144, 132], sel) + lb(752, 132, '地下発電所', 'middle', 'gp-lb gp-exttxt');
  } else {
    s += hit('house', `<g class="gp-ext">${R(686, 148, 132, 114, 'url(#ghwall)', 'stroke="#8f8878"')}<path d="M680 148 L752 128 L824 148Z" fill="#6f7a85"/>${[708, 740, 772].map((x) => `<path d="M${x} 148 V262" stroke="#c0b9aa" stroke-width="1"/>`).join('')}</g>
      <g class="gp-extwin">${[696, 718, 740, 762, 784, 800].map((x) => R(x, 160, 12, 18, '.gp-win', 'rx="1"')).join('')}${R(740, 232, 24, 30, '#5a646e')}</g>`, [680, 126, 144, 138], sel) + lb(752, 123, '発電所建屋', 'middle', 'gp-lb gp-exttxt');
  }

  // 中を見る
  let n = '<g class="gp-in">';
  // 建屋の枠（透けた背景）
  if (cavern) n += '<path d="M686 158 Q752 138 818 158 V264 H686Z" fill="rgba(26,32,42,.86)" stroke="#7c8794" stroke-width="1.4"/>';
  else n += `${R(688, 150, 128, 112, 'rgba(248,245,238,.92)', 'stroke="#8f8878"')}<path d="M686 150 L752 132 L818 150" fill="none" stroke="#6f7a85" stroke-width="2"/>`;
  // 天井クレーン桁・床スラブ
  n += '<path d="M692 162 H812" stroke="#9aa3ad" stroke-width="2"/><path d="M688 212 H816" stroke="#8a867c" stroke-width="3"/>';

  // 入口弁（左側）
  n += hit('valve', `<circle cx="702" cy="230" r="8" fill="#d9a14a" stroke="#6b4f1d" stroke-width="1.4"/><path d="M702 223 V237" stroke="#5a3f12" stroke-width="2"/>`, [692, 220, 20, 20], sel) + lb(702, 217, '入口弁');

  // 水車と吸出し管（建屋の下半分 y=214..262 に収め、放水路の水に隠れない）
  if (isPelton) {
    // ペルトン：ノズル＋デフレクタ＋バケット車、吸出し管なし
    n += wpipe('M710 230 H732', '#2f7db8', '#bfe6ff', 5.5, false);
    n += hit('nozzle', `<path d="M720 226 L734 229 V231 L720 234Z" fill="#c77d2b" stroke="#5a3a14"/><path d="M733 224 L739 229" stroke="#a5382a" stroke-width="1.6"/>`, [717, 222, 24, 16], sel) + lb(725, 244, 'ノズル');
    n += hit('turb', `<circle cx="${cx}" cy="232" r="15" fill="#d8dfe5" stroke="#4f5b66" stroke-width="1.4"/>
      <g class="${spinCls}" style="transform-origin:${cx}px 232px">${Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        const x1 = (cx + 12 * Math.cos(a)).toFixed(1), y1 = (232 + 12 * Math.sin(a)).toFixed(1);
        const x2 = (cx + 18 * Math.cos(a)).toFixed(1), y2 = (232 + 18 * Math.sin(a)).toFixed(1);
        return `<line x1="${cx}" y1="232" x2="${x1}" y2="${y1}" stroke="#5f6b76" stroke-width="1.4"/><circle cx="${x2}" cy="${y2}" r="2.6" fill="#4f6070"/>`;
      }).join('')}</g><circle cx="${cx}" cy="232" r="4" fill="#3a4550"/>`, [cx - 20, 213, 40, 38], sel) + lb(cx + 28, 234, 'ペルトン', 'start');
    // 空気中に落ちて放水路へ
    n += `<path class="gp-drip" d="M${cx - 6} 248 V259 M${cx} 248 V259 M${cx + 6} 248 V259" stroke="#5ab4eb" stroke-width="1.6"/>`;
  } else {
    // 反動水車（フランシス・斜流・プロペラ・ポンプ水車）：ケーシング＋ランナ＋吸出し管
    n += wpipe('M710 230 H736', '#2f7db8', '#bfe6ff', 6.5, rev);
    // 吸出し管（建屋の床下 y=242..262 で右へ曲がり放水路へ出る）
    n += hit('draft', `<path d="M${cx - 8} 240 V256 Q${cx - 8} 262 ${cx + 2} 262 H816 V251 H${cx + 10} Q${cx + 8} 251 ${cx + 8} 240Z" fill="#89b8d9" stroke="#366282" stroke-width="1.2"/>
      <path class="gp-flow${rev ? ' gp-rev' : ''}" stroke="#e2f4ff" stroke-width="2" d="M${cx} 242 V256 H814"/>`, [cx - 11, 240, 74, 24], sel) + lb(cx + 34, 260, '吸出し管');
    // 渦巻ケーシング
    n += hit('casing', `<ellipse cx="${cx}" cy="230" rx="20" ry="11" fill="#7c96ab" stroke="#3d5263" stroke-width="1.4"/>`, [cx - 22, 217, 44, 26], sel);
    // ランナ形状
    const runner = isProp
      ? `<g class="${spinCls}" style="transform-origin:${cx}px 230px"><ellipse cx="${cx - 7}" cy="230" rx="6" ry="2.6" fill="#eef4f8" stroke="#3d5263"/><ellipse cx="${cx + 7}" cy="230" rx="6" ry="2.6" fill="#eef4f8" stroke="#3d5263"/><ellipse cx="${cx}" cy="224" rx="2.6" ry="5" fill="#eef4f8" stroke="#3d5263"/><ellipse cx="${cx}" cy="236" rx="2.6" ry="5" fill="#eef4f8" stroke="#3d5263"/></g>`
      : isDiag
        ? `<g class="${spinCls}" style="transform-origin:${cx}px 230px"><path d="M${cx - 11} 223 L${cx + 11} 237 M${cx - 11} 237 L${cx + 11} 223 M${cx} 220 V240" stroke="#f0f5f8" stroke-width="2.4"/></g>`
        : `<g class="${spinCls}" style="transform-origin:${cx}px 230px"><path d="M${cx} 220 Q${cx + 9} 225 ${cx + 10} 230 Q${cx + 5} 238 ${cx} 240 Q${cx - 9} 235 ${cx - 10} 230 Q${cx - 5} 222 ${cx} 220" fill="none" stroke="#f2f7fa" stroke-width="2"/><path d="M${cx - 9} 230 H${cx + 9} M${cx} 221 V239" stroke="#d8e8f2" stroke-width="1.4"/></g>`;
    n += hit('turb', `<circle cx="${cx}" cy="230" r="12" fill="#4d708c" stroke="#2c4459"/>${runner}<circle cx="${cx}" cy="230" r="3" fill="#233442"/>`, [cx - 14, 216, 28, 28], sel) + lb(cx + 26, 232, spec.T.short, 'start');
  }

  // 主軸（水車 → 発電機 → 励磁機）
  n += `<path d="M${cx} 174 V224" stroke="#3a404a" stroke-width="3"/>`;
  // 発電機（突極形・揚水は発電電動機）
  n += hit('gen', `${R(cx - 24, 180, 48, 28, '#90a6b8', 'rx="5" stroke="#42515e" stroke-width="1.3"')}${[cx - 14, cx, cx + 14].map((x) => `<path d="M${x} 182 V206" stroke="#627788" stroke-width="1.4"/>`).join('')}`, [cx - 26, 178, 52, 32], sel) + lb(cx, 197, type === 'pumped' ? '発電電動機' : '発電機');
  // 励磁機
  n += hit('exc', `${R(cx - 12, 166, 24, 13, '#b8c4ce', 'rx="3" stroke="#4e5b66"')}`, [cx - 14, 164, 28, 17], sel) + lb(cx, 162, '励磁機');
  // 調速機（ガバナ）
  n += hit('gov', `${R(788, 188, 18, 20, '#e3d5b3', 'rx="2" stroke="#7a6842"')}<g class="${spinCls}" style="transform-origin:797px 198px"><circle cx="797" cy="193" r="2.2" fill="#7a6842"/><circle cx="797" cy="203" r="2.2" fill="#7a6842"/></g>`, [785, 185, 24, 26], sel) + lb(797, 183, '調速機');
  // 電気の線（発電機 → 主変圧器。揚水くみ上げ時は逆流）
  n += `<path class="gp-pipe" stroke="#d9a000" stroke-width="2.6" d="M${cx + 24} 194 H824 V194 H940 V222"/><path class="gp-flow${rev ? ' gp-rev' : ''}" stroke="#fff1a8" stroke-width="1.6" d="M${cx + 24} 194 H940 V222"/>`;
  // 1.48.0 水車の取り替え工事中：水車まわりに足場と帯
  const swapping = !!(vs.p.turbWork && vs.p.turbWork.until > vs.t);
  if (swapping) {
    n += `<g class="gp-scaf" pointer-events="none"><path d="M${cx - 24} 212 V254 M${cx + 24} 212 V254 M${cx - 24} 222 H${cx + 24} M${cx - 24} 244 H${cx + 24} M${cx - 24} 222 L${cx + 24} 244 M${cx + 24} 222 L${cx - 24} 244"/></g>`;
    n += '<rect x="698" y="138" width="108" height="16" rx="4" fill="#d97706"/><text x="752" y="149" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff">取り替え工事中</text>';
  } else if (pumping) {
    // 揚水くみ上げ時の逆回転・受電ラベル
    n += '<rect x="692" y="138" width="120" height="16" rx="4" fill="#d9741f"/><text x="752" y="149" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff">ポンプとして逆回転</text>';
    n += '<rect x="866" y="176" width="118" height="15" rx="4" fill="#d9741f"/><text x="925" y="186.5" text-anchor="middle" font-size="8" font-weight="700" fill="#fff">← 余った電気を受け取る</text>';
  } else if (vs.condActive) {
    n += '<rect x="696" y="138" width="112" height="16" rx="4" fill="#2f6fdf"/><text x="752" y="149" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff">調相運転（無効電力）</text>';
  } else if (!running) {
    n += '';
  }
  n += '</g>';
  return s + n;
}

// 右端の放水路・主変圧器・送電線（全4タイプ共通）
function rightSideSvg(vs, sel, { lowerPond = false } = {}) {
  const { pumping, storeRatio } = vs;
  let s = '';
  if (lowerPond) {
    const lowH = 14 + (1 - storeRatio) * 18;
    const ly = 286 - lowH;
    s += hit('lower', `<path d="M816 250 H926 L934 288 H816Z" fill="#5e574c"/><rect x="818" y="${ly.toFixed(1)}" width="112" height="${(288 - ly).toFixed(1)}" fill="url(#ghwat)"/>
      <path class="gp-wave" d="M824 ${(ly + 4).toFixed(1)} q8 -2 16 0 t16 0 t16 0 t16 0 t16 0" stroke="#d8f0ff" stroke-width="1.2" fill="none" opacity=".7"/>`, [816, 248, 120, 42], sel) + lb(874, 246, `下池 ${Math.round((1 - storeRatio) * 100)}%`);
  } else {
    s += hit('tail', `<rect x="816" y="256" width="284" height="44" fill="url(#ghwat)"/>
      <path class="gp-flow" stroke="#d9f1ff" stroke-width="1.8" d="M822 268 H1090"/>
      <path class="gp-wave" d="M830 278 q10 -2 20 0 t20 0 t20 0 t20 0 t20 0 t20 0" stroke="#d8f0ff" stroke-width="1" fill="none" opacity=".6"/>`, [816, 254, 284, 46], sel) + lb(872, 274, '放水路・川');
  }
  // 地盤（主変圧器・鉄塔の台）
  s += R(928, 226, 172, 30, '#aba492') + R(928, 226, 172, 3, '#8f8878');
  // 主変圧器
  s += hit('tr', `${R(938, 200, 34, 26, '#6f7b87', 'stroke="#49535e"')}${[942, 948, 954, 960, 966].map((x) => `<path d="M${x} 204 v18" stroke="#535f6b" stroke-width="1.4"/>`).join('')}${[945, 955, 965].map((x) => `<path d="M${x} 200 v-12" stroke="#b9a58a" stroke-width="2.2"/><circle cx="${x}" cy="187" r="1.5" fill="#7d6e58"/>`).join('')}`, [934, 182, 42, 46], sel) + lb(955, 240, '主変圧器');
  // 鉄塔・送電線
  s += hit('tower', `<path d="M1022 226 L1040 94 L1058 226 M1028 192 H1052 M1031 154 H1049 M1018 116 H1062 M1024 136 H1056 M1025 226 L1046 154 M1055 226 L1034 154" stroke="#68635a" stroke-width="1.6" fill="none"/>
    <path d="M965 187 Q994 146 1020 116 M1060 116 Q1080 114 1100 118 M1060 136 Q1080 134 1100 138" stroke="#555" fill="none"/>
    <path class="gp-flow${pumping ? ' gp-rev' : ''}" stroke="#ffd36b" stroke-width="1.6" d="M965 187 Q994 146 1020 116 M1060 116 Q1080 114 1100 118"/>`, [1014, 88, 54, 140], sel) + lb(1040, 86, '送電線');
  return s;
}

// 4タイプの断面 SVG
export function hydroSceneSvg(vs, sel = null) {
  const W = 1100;
  const { type, spec, night, storeRatio, pumping } = vs;
  let s = hydroDefs(W, night);

  if (type === 'ror') {
    // 山の断面（左高く右低い）
    s += `<path d="M0 112 L190 112 L480 116 L548 122 L678 242 L822 260 H0Z" fill="url(#ghrock)"/>`;
    s += `<path d="M0 112 L190 112 L480 116 L548 122 L678 242" fill="none" stroke="${night ? '#3d5444' : '#58824e'}" stroke-width="4"/>`;
    s += trees([[40, 98, 0.9], [280, 100, 1], [355, 102, 0.85], [430, 103, 1.05], [585, 144, 0.85], [630, 186, 0.8]], night);
    // 川・取水堰・沈砂池・導水路・水槽・水圧鉄管
    s += hit('river', `<rect x="0" y="108" width="136" height="22" fill="url(#ghwat)"/><path class="gp-flow" stroke="#d9f1ff" stroke-width="1.8" d="M8 118 H130"/>`, [0, 104, 138, 28], sel) + lb(64, 102, '上流の川');
    s += hit('weir', `<path d="M132 104 H150 L156 132 H128Z" fill="url(#ghdam)" stroke="#7a7468"/>`, [126, 100, 32, 34], sel) + lb(144, 96, '取水堰');
    s += hit('sand', `<rect x="194" y="114" width="66" height="22" rx="2" fill="url(#ghwat)" stroke="#6f7a84" stroke-width="1.5"/><path d="M204 134 h46" stroke="#b9a882" stroke-width="3"/>`, [192, 112, 70, 26], sel) + lb(227, 108, '沈砂池');
    s += hit('tunnel', wpipe('M152 122 H194 M260 124 H486', '#2e6f9e', '#bfe6ff', 9), [258, 116, 232, 18], sel) + lb(374, 112, '導水路（トンネル）');
    s += hit('tank', `<rect x="486" y="112" width="54" height="30" rx="2" fill="url(#ghwat)" stroke="#6c7680" stroke-width="2"/><rect x="484" y="108" width="58" height="5" fill="#8f8878"/>`, [482, 106, 62, 38], sel) + lb(513, 102, '水槽');
    // 水圧鉄管＋アンカーブロック
    s += hit('penstock', `${wpipe('M540 132 L680 230 H696', '#4a5d6e', '#a8dcff', 10)}${[[572, 154], [612, 182], [650, 208]].map(([x, y]) => `<rect x="${x - 6}" y="${y}" width="12" height="14" fill="#9a9486" stroke="#6f6a5e"/>`).join('')}`, [536, 126, 162, 112], sel) + lb(616, 168, '水圧鉄管');
    s += headRuler(548, 114, 256, spec.hGross);
    s += powerhouseSvg(vs, sel) + rightSideSvg(vs, sel);
  } else if (type === 'pond') {
    s += `<path d="M0 108 L100 108 L266 114 L548 122 L678 242 L822 260 H0Z" fill="url(#ghrock)"/>`;
    s += `<path d="M0 108 L100 108 M266 114 L548 122 L678 242" fill="none" stroke="${night ? '#3d5444' : '#58824e'}" stroke-width="4"/>`;
    s += trees([[32, 94, 0.9], [320, 102, 1], [410, 104, 0.9], [585, 146, 0.85], [635, 190, 0.8]], night);
    // 川＋調整池（水位は storeRatio で動く）＋堰＋圧力トンネル＋サージタンク
    const py = 132 - 18 * storeRatio;
    s += hit('river', `<rect x="0" y="108" width="96" height="22" fill="url(#ghwat)"/><path class="gp-flow" stroke="#d9f1ff" stroke-width="1.6" d="M6 118 H90"/>`, [0, 104, 98, 28], sel) + lb(46, 102, '上流の川');
    s += hit('pondw', `<path d="M96 108 H248 V142 H96Z" fill="#5b5449"/><rect x="98" y="${py.toFixed(1)}" width="148" height="${(142 - py).toFixed(1)}" fill="url(#ghwat)"/><path class="gp-wave" d="M106 ${(py + 4).toFixed(1)} q10 -2 20 0 t20 0 t20 0 t20 0 t20 0" stroke="#d9f1ff" stroke-width="1.1" fill="none" opacity=".7"/>`, [94, 106, 156, 38], sel) + lb(172, 102, `調整池 ${Math.round(storeRatio * 100)}%`);
    s += hit('weir', `<path d="M244 104 H260 L266 144 H240Z" fill="url(#ghdam)" stroke="#7a7468"/>`, [238, 100, 30, 46], sel) + lb(254, 96, '取水堰');
    s += hit('tunnel', wpipe('M262 130 H508', '#296591', '#b5e3ff', 10), [260, 122, 250, 18], sel) + lb(385, 118, '圧力トンネル');
    s += hit('surge', `<rect x="504" y="80" width="24" height="60" rx="2" fill="#d8d4ca" stroke="#6f6a5e" stroke-width="1.6"/><rect x="507" y="${(py - 8).toFixed(1)}" width="18" height="${(138 - (py - 8)).toFixed(1)}" fill="url(#ghwat)"/>`, [500, 76, 32, 66], sel) + lb(516, 74, 'サージタンク');
    s += hit('penstock', `${wpipe('M528 134 L680 230 H696', '#4a5d6e', '#a8dcff', 10)}${[[572, 160], [614, 186], [652, 210]].map(([x, y]) => `<rect x="${x - 6}" y="${y}" width="12" height="14" fill="#9a9486" stroke="#6f6a5e"/>`).join('')}`, [526, 128, 172, 110], sel) + lb(616, 168, '水圧鉄管');
    s += headRuler(556, py, 256, spec.hGross);
    s += powerhouseSvg(vs, sel) + rightSideSvg(vs, sel);
  } else if (type === 'dam') {
    // ダム式：山奥の貯水池＋大きなダム＋余水吐＋直下の水圧鉄管＋発電所
    const wy = 190 - 96 * storeRatio; // 水位が storeRatio で上下する
    s += `<path d="M0 90 L70 156 L330 220 L540 242 L686 258 H0Z" fill="url(#ghrock)"/>`;
    s += trees([[26, 86, 1], [60, 126, 0.9], [460, 218, 0.85], [520, 226, 0.9]], night);
    // 貯水池（ダム湖）
    s += hit('lake', `<path d="M0 ${wy.toFixed(1)} H336 V228 H0Z" fill="url(#ghwat)"/><path class="gp-wave" d="M24 ${(wy + 6).toFixed(1)} q12 -2 24 0 t24 0 t24 0 t24 0 t24 0 t24 0 t24 0" stroke="#dcf2ff" stroke-width="1.2" fill="none" opacity=".7"/>`, [0, Math.min(wy, 160), 336, 228 - Math.min(wy, 160)], sel) + lb(168, Math.max(82, wy - 6), `貯水池 ${Math.round(storeRatio * 100)}%`);
    // ダム本体
    s += hit('dam', `<path d="M328 84 H362 L396 238 H324Z" fill="url(#ghdam)" stroke="#7a7468" stroke-width="1.5"/>${[112, 144, 176, 208].map((y) => `<path d="M328 ${y} H${362 + ((y - 84) / 154) * 32}" stroke="#a8a294" stroke-width=".9"/>`).join('')}`, [322, 82, 78, 158], sel) + lb(358, 78, 'ダム');
    // 余水吐（満水近く > 90% で放流アニメーション）
    const spilling = storeRatio > 0.9;
    s += hit('spill', `<rect x="348" y="84" width="16" height="14" fill="#6f7a84"/>${spilling ? '<path class="gp-flow" stroke="#d8f3ff" stroke-width="5" d="M362 94 Q388 156 410 246"/>' : ''}`, [344, 82, 26, 24], sel) + (spilling ? lb(408, 134, '余水吐（放流）', 'start') : '');
    // 取水口＋水圧鉄管
    s += hit('intake', `<rect x="330" y="176" width="16" height="22" fill="#4f6070" stroke="#2f3c48"/>`, [328, 174, 22, 26], sel) + lb(318, 190, '取水口', 'end');
    s += hit('penstock', wpipe('M346 188 L430 230 H696', '#4a5d6e', '#a8dcff', 10), [344, 182, 354, 56], sel) + lb(540, 220, '水圧鉄管');
    s += headRuler(432, wy, 256, spec.hGross);
    s += powerhouseSvg(vs, sel) + rightSideSvg(vs, sel);
  } else {
    // 揚水：高い山の上池 → 地下圧力管 → 地下空洞の発電所 → 下池
    const uy = 104 - 22 * storeRatio;
    s += `<path d="M0 78 L90 78 L256 82 L500 84 L660 112 L840 162 L930 226 H0Z" fill="url(#ghrock)"/>`;
    s += `<path d="M0 78 L90 78 M256 82 L500 84 L660 112 L840 162 L930 226" fill="none" stroke="${night ? '#3d5444' : '#58824e'}" stroke-width="4"/>`;
    s += trees([[28, 64, 0.9], [310, 70, 1], [410, 70, 0.9], [560, 82, 0.85], [760, 128, 0.85]], night);
    // 上池
    s += hit('upper', `<path d="M90 76 H254 V112 H90Z" fill="#585146"/><rect x="92" y="${uy.toFixed(1)}" width="160" height="${(112 - uy).toFixed(1)}" fill="url(#ghwat)"/><path class="gp-wave" d="M102 ${(uy + 4).toFixed(1)} q10 -2 20 0 t20 0 t20 0 t20 0 t20 0" stroke="#dcf2ff" stroke-width="1.2" fill="none" opacity=".7"/>`, [88, 74, 168, 40], sel) + lb(172, 70, `上池 ${Math.round(storeRatio * 100)}%`);
    // 地下の水圧鉄管（発電時は青の下向き、くみ上げ時は橙の上向き）
    s += hit('penstock', wpipe('M254 98 H474 L680 230 H696', pumping ? '#b85c1a' : '#3a6280', pumping ? '#ffd08a' : '#a8dcff', 10, pumping), [252, 90, 446, 148], sel) + lb(458, 124, pumping ? '水圧管（くみ上げ中 ↑）' : '地下の水圧鉄管');
    s += headRuler(330, uy, 266, spec.hGross);
    s += powerhouseSvg(vs, sel, { cavern: true }) + rightSideSvg(vs, sel, { lowerPond: true });
  }

  return { svg: s, W };
}

// ============================ 上の 3 タブ ============================
export function hydroEqTabHtml(vs) {
  const { spec, out, pumpKw, running, pumping, type } = vs;
  const row = (nm, v, cls = '') => `<div class="gp-crow"><span>${nm}</span><span class="gp-cbar"><i class="${cls}" style="width:${Math.min(100, v * 100).toFixed(1)}%"></i></span><b>${pct(v)}</b></div>`;
  if (pumping && spec.pump) {
    const pm = spec.pump;
    const Q = pm.qPumpOf(pumpKw);
    return `<p class="gp-big">くみ上げの電力 <i>P</i> ＝ 9.8 <i>Q</i> <i>H</i><sub>p</sub> ÷（<i>η</i><sub>p</sub> × <i>η</i><sub>m</sub>）</p>
      <p class="gp-big">くみ上げる水量 <i>Q</i> ＝ ${num(pumpKw)} × ${pm.etaP.toFixed(2)} × ${pm.etaM.toFixed(2)} ÷（9.8 × ${fmtH(pm.hPump)}）＝ <b>${fmtQ(Q)} m³/s</b></p>
      <p class="gp-note">全揚程 <i>H</i><sub>p</sub> ＝ 総落差 ${fmtH(spec.hGross)} m ＋ 損失 ${fmtH(spec.hLoss)} m ＝ <b>${fmtH(pm.hPump)} m</b>（くみ上げ時は損失を足す）。</p>
      ${row('ポンプ', pm.etaP, 'pmp')}${row('電動機', pm.etaM, 'pmp')}${row('水車（戻り）', pm.etaT)}${row('発電機（戻り）', pm.etaG)}
      <p class="gp-note">往復効率 ＝ ポンプ × 電動機 × 水車 × 発電機 × 落差の比（${pct(pm.headRatio)}）＝ <b>${pct(pm.roundTrip)}</b>。</p>`;
  }
  const use = running;
  const P = use ? out : vs.p.kw;
  const Q = spec.qOf(P);
  return `<p class="gp-big">出力 <i>P</i> ＝ 9.8 <i>Q</i> <i>H</i> <i>η</i>（kW）</p>
    <p class="gp-big">水量 <i>Q</i> ＝ ${num(P)} ÷（9.8 × ${fmtH(spec.H)} × ${spec.eta.toFixed(3)}）＝ <b>${fmtQ(Q)} m³/s</b>${use ? '' : '（止まっているので定格なら）'}</p>
    <p class="gp-note">${esc(spec.hLabel)} <i>H</i> ＝ 総落差 ${fmtH(spec.hGross)} m − 損失落差 ${fmtH(spec.hLoss)} m ＝ <b>${fmtH(spec.H)} m</b>（${spec.hTag ? `${esc(spec.hTag)}・` : ''}損失 5% とする）。</p>
    ${row(`水車（${spec.T.short}）`, spec.etaT)}${row('発電機', spec.etaG)}
    <p class="gp-big">総合効率 <i>η</i> ＝ ${pct(spec.etaT)} × ${pct(spec.etaG)} ＝ <b>${pct(spec.eta)}</b></p>
    <p class="gp-note">火力（30% ほど）とちがい、熱のロスがないので水のエネルギーの 8〜9 割が電気になる。${spec.histQ ? `史実の最大使用水量は ${spec.histQ} m³/s。` : ''}${type === 'pumped' && spec.pump ? `揚水の往復効率は ${pct(spec.pump.roundTrip)}。` : ''}</p>`;
}

export function hydroWaterTabHtml(vs) {
  const { type, spec, flowK, flowSt, flowRegName, flowHist, storeRatio, store, storeMax, storeH, hour } = vs;
  const lvBar = (label) => `<div class="gp-hlv"><span>${label}</span><span class="gp-hlvbar"><i style="width:${(storeRatio * 100).toFixed(1)}%"></i></span><b>${Math.round(storeRatio * 100)}%</b></div>
    <p class="gp-note">残りの量：${num(store)} kWh ／ ${num(storeMax)} kWh（定格の ${storeH >= 24 ? `${Math.round(storeH / 24)} 日` : `${storeH} 時間`}分）</p>`;
  if (type === 'pumped') {
    const cells = Array.from({ length: 24 }, (_, h) => {
      const cls = h >= 22 || h < 6 ? 'pmp' : (h >= 9 && h < 12) || (h >= 13 && h < 18) ? 'gen' : '';
      return `<i class="${cls}${h === hour ? ' now' : ''}" title="${h}時">${h % 6 === 0 ? h : ''}</i>`;
    }).join('');
    const ret = Math.round((spec.pump?.roundTrip ?? 0.68) * 100);
    return `${lvBar('上池の水位')}
      <p class="gp-note">1 日の使い分け（橙＝夜のくみ上げ 22〜6 時・青＝昼の発電・枠＝いま ${hour} 時）</p>
      <div class="gp-hday">${cells}</div>
      <p class="gp-big">くみ上げに使った電気 100 → 昼に戻る電気 約 <b>${ret}</b>（往復効率 ${pct(spec.pump?.roundTrip ?? 0.68)}）</p>
      <p class="gp-note">川の水には頼らず、上池と下池の間で同じ水をくり返し使う（純揚水）。</p>`;
  }
  const bars = flowHist.map((r) => {
    const h = Math.max(8, Math.min(100, Math.round((r.k / 1.5) * 100)));
    const cls = r.k >= 1.15 ? 'hi' : r.k < 0.7 ? 'lo' : '';
    return `<i class="${cls}" style="height:${h}%" title="${Math.round(r.k * 100)}%"></i>`;
  }).join('');
  let extra = '';
  if (type === 'ror') {
    extra = `<p class="gp-note">流れ込み式は水をためられない。川の水のぶんだけ発電し、最大使用水量 ${fmtQ(spec.qRated)} m³/s まで使う。</p>`;
  } else if (type === 'pond') {
    extra = `${lvBar('調整池の水位')}<p class="gp-note">昼のピークに備えて 1 日のあいだで水をやりくりする（日負荷調整）。1 時間の流入 ＝ 出力 × 川の水 × 6 ÷ 24。</p>`;
  } else {
    extra = `${lvBar('貯水池の水位')}<p class="gp-note">雪どけや雨の季節にためて渇水に備える（季節調整）。1 時間の流入 ＝ 出力 × 川の水 × 0.4（1 日で 9.6 時間分）。</p>`;
  }
  return `<p class="gp-big">きょうの川の水：<b>${Math.round(flowK * 100)}%</b>（${esc(flowSt)}・${esc(flowRegName)}）</p>
    <div class="gp-hspark" aria-label="直近14日の川の水"><span class="gp-hspark100"></span>${bars}</div>
    <p class="gp-note">直近 ${flowHist.length} 日の川の水（点線が平水 100%）。</p>${extra}`;
}

function nsSvg(spec) {
  const W = 340, Hh = 196, x0 = 34, x1 = 330, y0 = 14, y1 = 172;
  const lx = (h) => x0 + ((Math.log10(Math.max(2, Math.min(2000, h))) - Math.log10(2)) / (Math.log10(2000) - Math.log10(2))) * (x1 - x0);
  const ly = (ns) => y1 - ((Math.log10(Math.max(5, Math.min(1500, ns))) - Math.log10(5)) / (Math.log10(1500) - Math.log10(5))) * (y1 - y0);
  const regs = []; // 水車の名前の場所（「いま」の字を重ねないため）
  const band = (hs, hiFn, loFn, fill, label, lxH, lyNs) => {
    regs.push([lx(lxH), ly(lyNs) - 9, lx(lxH) + label.length * 9, ly(lyNs) + 2]);
    const top = hs.map((h) => `${lx(h).toFixed(1)},${ly(hiFn(h)).toFixed(1)}`);
    const bot = [...hs].reverse().map((h) => `${lx(h).toFixed(1)},${ly(loFn(h)).toFixed(1)}`);
    return `<polygon points="${top.concat(bot).join(' ')}" fill="${fill}"/><text x="${lx(lxH).toFixed(1)}" y="${ly(lyNs).toFixed(1)}" class="gp-nsreg">${label}</text>`;
  };
  let g = `<svg class="gp-ns" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="落差と比速度の図">`;
  for (const h of [5, 10, 20, 50, 100, 200, 500, 1000]) {
    g += `<line x1="${lx(h).toFixed(1)}" x2="${lx(h).toFixed(1)}" y1="${y0}" y2="${y1}" class="gp-grid"/><text x="${lx(h).toFixed(1)}" y="${y1 + 11}" text-anchor="middle" class="gp-ax">${h}</text>`;
  }
  for (const s of [10, 20, 50, 100, 200, 500, 1000]) {
    g += `<line x1="${x0}" x2="${x1}" y1="${ly(s).toFixed(1)}" y2="${ly(s).toFixed(1)}" class="gp-grid"/><text x="${x0 - 4}" y="${(ly(s) + 3).toFixed(1)}" text-anchor="end" class="gp-ax">${s}</text>`;
  }
  g += `<text x="2" y="10" class="gp-ax">比速度 n_s</text><text x="${x1}" y="${Hh - 2}" text-anchor="end" class="gp-ax">有効落差 H (m)</text>`;
  // 3章の式から描いた水車の範囲
  g += band([150, 250, 400, 700, 1200, 2000], (h) => Gm.TURBINES.pelton.nsMax(h), () => 12, 'rgba(217,116,31,.22)', 'ペルトン', 520, 16);
  g += band([15, 30, 60, 120, 250, 450, 600], (h) => Gm.TURBINES.francis.nsMax(h), (h) => Math.max(45, 7000 / (h + 40) + 22), 'rgba(47,111,223,.18)', 'フランシス', 110, 110);
  g += band([15, 30, 60, 100, 160, 200], (h) => Gm.TURBINES.diag.nsMax(h), (h) => Math.max(120, 7500 / (h + 25) + 45), 'rgba(30,138,76,.18)', '斜流', 48, 220);
  g += band([2, 5, 10, 20, 40, 70], (h) => Gm.TURBINES.prop.nsMax(h), (h) => Math.max(240, 10000 / (h + 45) + 70), 'rgba(138,75,184,.18)', 'プロペラ', 3, 290);
  // フランシス上限の破線
  const fPts = [10, 20, 40, 80, 150, 300, 500, 700].map((h, i) => `${i ? 'L' : 'M'}${lx(h).toFixed(1)},${ly(Gm.TURBINES.francis.nsMax(h)).toFixed(1)}`).join('');
  g += `<path d="${fPts}" fill="none" stroke="#2f6fdf" stroke-width="1.3" stroke-dasharray="3 2"/>`;
  // この発電所の点
  const px = lx(spec.H), py = ly(spec.ns);
  g += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="6" fill="rgba(200,55,45,.22)"/><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.4" fill="#c8372d" stroke="#fff" stroke-width="1"/>`;
  // 「いま」の字：点の右上 → 左上 → 右下 → 左下 の順に、水車の名前と重ならず図の中に入る所へ（1.65.2）
  const at = [[8, -5], [-28, -5], [8, 13], [-28, 13]].map(([dx, dy]) => [px + dx, py + dy]);
  const free = ([x, y]) => x >= x0 && x + 20 <= x1 && y - 9 >= y0 && y + 2 <= y1 && regs.every((r) => x + 20 < r[0] || x > r[2] || y + 2 < r[1] || y - 9 > r[3]);
  const [nx, ny] = at.find(free) || at[px > 270 ? 1 : 0];
  g += `<text x="${nx.toFixed(1)}" y="${ny.toFixed(1)}" class="gp-nspt">いま</text></svg>`;
  return g;
}

export function hydroNsTabHtml(vs, ui = {}) {
  const { spec, type } = vs;
  const mismatch = type !== 'pumped' && spec.turbOff !== 0;
  const nozNote = spec.turb === 'pelton' && spec.nozzles > 1 ? `（${spec.nozzles} ノズルなので 1 ノズルあたり ${num(spec.pCalc)} kW）` : '';
  return `${nsSvg(spec)}
    <p class="gp-big"><i>n</i><sub>s</sub> ＝ <i>N</i> √<i>P</i> ÷ <i>H</i><sup>5/4</sup> ＝ ${Math.round(spec.rpm)} × √${num(spec.pCalc)} ÷ ${fmtH(spec.H)}<sup>5/4</sup> ＝ <b>${Math.round(spec.ns)}</b></p>
    <p class="gp-note">同期回転数 <i>N</i> ＝ 120 × ${spec.hz} Hz ÷ ${spec.poles} 極 ＝ <b>${Math.round(spec.rpm)} rpm</b>（${Gm.HYDRO_MIN_POLES} 極以上で、比速度の上限 ${Math.round(spec.nsLim)} 以内の最も速い回転数）。<i>P</i> は定格出力（${Gm.fmtKw(spec.pUnit)}${spec.units > 1 ? `・${spec.units} 台のうちの 1 台` : ''}）${nozNote}なので、いまの出力が変わっても <i>n</i><sub>s</sub> は同じ。${spec.histRpm ? `史実の回転数は ${esc(spec.histRpmText)} rpm。` : ''}</p>
    <p class="gp-note">2018 年の規格では、技術の進歩で上限が少し緩くなった（例：フランシス 33000 ÷ (H ＋ 55) ＋ 30）。</p>
    <p class="gp-note"><b>${esc(spec.T.name)}</b>：${esc(TURB_DESC[spec.turb])}</p>
    ${spec.histTurb ? `<p class="gp-note">この地点の史実の水車：${esc(Gm.TURBINES[spec.histTurb]?.name || spec.histTurb)}。</p>` : ''}
    ${mismatch ? `<p class="gp-hwarn">この落差ではふつうは ${esc(Gm.TURBINES[spec.recTurb]?.name || '')}（いまの効率 ${pct(spec.etaT)}）。</p>` : ''}
    ${spec.warn ? `<p class="gp-hwarn">注意：${esc(spec.warn)}。</p>` : ''}
    ${turbBandSvg(spec, vs.siteName)}
    <p class="gp-note">*斜流の範囲は目安。赤い帯は反動水車でキャビテーションが起きやすい範囲（上限の 1.5 倍以上）。</p>
    ${turbCutawayHtml({ turb: ui.cutTurb || spec.turb, plan: !!ui.cutPlan, only: !!ui.cutOnly, part: ui.cutPart || null, isPumped: type === 'pumped', unitButtons: ui.unitButtons || (() => '') })}`;
}

// ============================ 部品の説明 ============================
export function hydroPartInfo(vs, k) {
  const { spec, out, pumpKw, pumping, condActive, flowK, flowSt, storeRatio, store, storeMax, gov, type } = vs;
  const govTxt = !gov ? '' : gov.mode === 'limit' ? '負荷制限（ガバナに加わらない）' : `ガバナフリー・調定率 ${Math.round(gov.droop * 100)}%`;
  const qTxt = `${fmtQ(pumping ? spec.pump.qPumpOf(pumpKw) : vs.running ? spec.qOf(out) : spec.qRated)} m³/s${vs.running || pumping ? '' : '（定格）'}`;
  const T = {
    river: { t: '上流の川', d: '発電所に水を送る川。水力は燃料がいらず、川の水の量（豊水・平水・低水・渇水）で出せる電力が変わる。', v: [['きょうの川の水', `${Math.round(flowK * 100)}%（${flowSt}）`]], u: [UN.g2] },
    weir: { t: '取水堰（えんてい）', d: '川を浅くせき止めて水位を少し上げ、導水路へ水を取り込む設備。ダムのように大量の水はためない。', u: [UN.g2] },
    pondw: { t: '調整池', d: '1 日のあいだで水をためておき、昼のピークに合わせて発電する池（日負荷調整）。', v: [['水位', `${Math.round(storeRatio * 100)}%`], ['残りの量', `${num(store)}／${num(storeMax)} kWh`]], u: [UN.g2] },
    sand: { t: '沈砂池', d: '取り込んだ川の水をゆっくり流して砂や小石を沈める池。砂が水車に入ると羽根が削れてしまう。', u: [UN.g2] },
    tunnel: { t: type === 'pond' ? '圧力トンネル' : '導水路（トンネル）', d: type === 'pond' ? '調整池からサージタンクまで水を満水で運ぶ圧力水路。山の中をほぼ水平に貫く。' : '山腹に沿ってほとんど勾配をつけずに水を運び、下流の川との落差を稼ぐ水路。', u: [UN.g2] },
    tank: { t: '水槽（ヘッドタンク）', d: '導水路の終わりにあり、水圧鉄管へ水を送る。余分な水は余水路へ逃がし、ごみもスクリーンで除く。', u: [UN.g2] },
    surge: { t: 'サージタンク', d: '急に出力を落として入口弁を閉めたとき、水圧の跳ね上がり（水撃作用）を水位の上下で逃がす縦のタンク。', u: [UN.g2] },
    penstock: { t: '水圧鉄管', d: '高いところから発電所まで急な坂を一気に落とす太い鋼管。下へ行くほど高い水圧がかかるので板が厚くなる。', v: [['総落差', `${fmtH(spec.hGross)} m`], ['有効落差', `${fmtH(spec.H)} m（${spec.hTag}）`], ['水量', qTxt]], u: [UN.g2] },
    intake: { t: '取水口', d: 'ダム湖の底近くから水圧鉄管へ水を取り込む口。ごみよけのスクリーンと制水門がある。', u: [UN.g2] },
    dam: { t: 'ダム', d: '谷をせき止めて大きな貯水池をつくり、落差と水の量をまとめて確保する構造物。', v: [['有効落差', `${fmtH(spec.H)} m（${spec.hTag}）`]], u: [UN.g2] },
    spill: { t: '余水吐（洪水吐）', d: '大雨などで貯水池が満水に近づいたとき、ダムを越えないよう安全に下流へ水を逃がすゲート。', v: [['貯水池の水位', `${Math.round(storeRatio * 100)}%`]], u: [UN.g2] },
    lake: { t: '貯水池（ダム湖）', d: '雪どけや雨の季節に水をためておき、渇水の季節にも発電できるようにする大きな池（季節調整）。', v: [['水位', `${Math.round(storeRatio * 100)}%`], ['残りの量', `${num(store)}／${num(storeMax)} kWh`]], u: [UN.g2] },
    upper: { t: '上池', d: '揚水発電所の上の池。夜に余った電気で下池から水をくみ上げてため、昼のピークに落として発電する。', v: [['水位', `${Math.round(storeRatio * 100)}%`], ['残りの量', `${num(store)}／${num(storeMax)} kWh`]], u: [UN.g4] },
    lower: { t: '下池', d: '揚水発電所の下の池。発電で使った水をためておき、夜に上池へくみ上げ直す。', v: [['水位', `${Math.round((1 - storeRatio) * 100)}%`]], u: [UN.g4] },
    house: { t: type === 'pumped' ? '地下発電所' : '発電所建屋', d: type === 'pumped' ? '揚水はポンプの吸い込み水圧（キャビテーション防止）を稼ぐため、下池より低い岩盤の地下空洞に発電所を掘る。' : '水車と発電機を縦一軸（または横軸）に収めた建物。水車の下から放水路へ水を返す。', u: [UN.g2, UN.g3], go: true },
    valve: { t: '入口弁', d: '水車のすぐ手前で水を止める弁。点検時や緊急停止時に閉じる。急に閉じると水撃作用が起きるのでゆっくり操作する。', u: [UN.g2, UN.g3] },
    turb: {
      t: spec.T.name,
      d: TURB_DESC[spec.turb],
      v: [
        ['合う落差', `${spec.T.lo}〜${spec.T.hi} m${spec.turb === 'diag' ? '（目安）' : ''}`],
        ['いまの効率', pct(spec.etaT)],
        ['キャビテーション', spec.cavK > 1 ? `故障率 ×${spec.cavK}` : '起きにくい'],
        ['比速度 n_s', String(Math.round(spec.ns))],
        ['回転数', `${Math.round(spec.rpm)} rpm（${spec.poles} 極）`],
      ],
      u: [UN.g3, UN.g4],
    },
    nozzle: { t: 'ノズルとデフレクタ', d: 'ペルトン水車のノズルはニードル弁で水量を調整する。急停止のときはデフレクタで噴流をそらし、水圧鉄管の水撃作用を防ぐ。', v: [['ノズル数', `${spec.nozzles} 本`]], u: [UN.g3] },
    casing: { t: '渦巻ケーシング', d: '水車のまわりにカタツムリ状に巻いた管。案内羽根（ガイドベーン）を通して羽根車の全周から均等に水を流し込む。', u: [UN.g3] },
    draft: { t: '吸出し管（ドラフトチューブ）', d: '反動水車の出口から放水路へつながる広がった管。水車から放水面までの落差も有効に使い、出口の運動エネルギーを圧力に戻す。', u: [UN.g3] },
    gen: {
      t: type === 'pumped' ? (Gm.isVs(vs.p) ? '発電電動機（二重給電誘導機）' : '発電電動機（突極形）') : '水車発電機（突極形）',
      d: Gm.isVs(vs.p) ? `回転子も円筒形で、三相の巻線がある。巻線に低い周波数の交流を流し、同期速度（${Math.round(spec.rpm)} rpm）の前後 ${Math.round(Gm.VS.span * 100)}% で速さを変える。くわしくは、下の「可変速」の欄。` : `水車は蒸気タービンより回転が遅いため、極数の多い突極形の同期発電機を使う（N = 120f/p）。この発電所は ${vs.hz} Hz・${spec.poles} 極で ${Math.round(spec.rpm)} rpm。${condActive ? 'いまは水を抜いて空転させる調相運転中で、無効電力だけを調整している。' : ''}`,
      v: [['発電機効率', pct(spec.etaG)], ['極数・回転数', `${spec.poles} 極・${Math.round(spec.rpm)} rpm`], ['いまの出力', pumping ? `くみ上げ ${Gm.fmtKw(pumpKw)}` : Gm.fmtKw(out)]],
      u: [UN.g1, UN.g3, UN.k3, UN.k2],
    },
    exc: Gm.isVs(vs.p) ? { t: '交流の励磁装置（変換器）', d: '系統の交流を 0〜数 Hz の三相交流に変え、スリップリングを通して回転子の巻線に流す。同期速度では直流になり、超えると磁界を逆向きに回す。1990 年代はサイクロコンバータ、のちにインバータが使われた。', u: [UN.g4, UN.k3, UN.k2] } : { t: '励磁機', d: '回転子の界磁巻線に直流を流して磁極をつくる。励磁電流を変えると電圧と無効電力を調整できる。', u: [UN.g1, UN.k3, UN.k2] },
    gov: {
      t: '調速機（ガバナ）',
      d: '案内羽根やニードル弁の開度を変えて回転数（周波数）を保つ。水は重いので急に閉じると水撃作用（ウォーターハンマー）が起きるため、閉鎖速度には制限がある。',
      v: gov ? [['いまの設定', govTxt], ['調定率の意味', gov.mode === 'limit' ? '負荷制限では周波数が変わっても出力を変えない' : `周波数が ${Math.round(gov.droop * 100)}% 下がると、出力が 0 → 定格まで上がる傾き`]] : [],
      u: [UN.g1, UN.g3],
      gov: true,
    },
    tail: { t: '放水路・下流の川', d: '水車を回したあとの水を下流の川へ返す水路。ここの水面が落差の下の基準になる。', u: [UN.g2] },
    tr: { t: '主変圧器', d: '発電機の電圧を送電線の電圧まで上げて系統へ送り出す。揚水のくみ上げ時は逆に系統から電気を受け取る。', v: [['いまの電力', pumping ? `受電 ${Gm.fmtKw(pumpKw)}` : Gm.fmtKw(out)]], u: [UN.g12, UN.k4] },
    tower: { t: '送電線', d: '山奥の水力発電所から需要のある町まで電気を運ぶ送電線。', u: [] },
  };
  const x = T[k];
  if (!x) return null;
  return { k, t: x.t, d: x.d, v: x.v || [], u: x.u.length ? unitsOf(...x.u) : [], go: !!x.go, gov: !!x.gov };
}

// ============================ 画面 ============================
let active = null;
export function closeHydroView() {
  if (!active) return;
  const a = active;
  active = null;
  clearInterval(a.timer);
  a.io?.disconnect();
  document.removeEventListener('keydown', a.onKey);
  a.ov.remove();
  a.onClose?.();
}
const plantsAt = (g, site) => (g.plants || []).filter((x) => x.site === site && Gm.plantViewable(x)).sort((a, b) => b.kw - a.kw);

function turbSwapResultHtml(p) {
  const r = p?.turbLast;
  if (!r || !r.before || !r.after) return '';
  const b = r.before, a = r.after;
  const fromNm = Gm.TURBINES[r.from]?.short || r.from;
  const toNm = Gm.TURBINES[r.to]?.short || r.to;
  return `<div class="gp-modres"><h4>直近の取り替え結果（${esc(fromNm)} → ${esc(toNm)}・全 ${r.units} 台）</h4>
    <table class="gp-mt"><thead><tr><th>項目</th><th>前</th><th>後</th></tr></thead><tbody>
      <tr><td>水車の効率</td><td>${pct(b.etaT)}</td><td>${pct(a.etaT)}</td></tr>
      <tr><td>出せる上限</td><td>${Gm.fmtKw(b.capMax)}</td><td>${Gm.fmtKw(a.capMax)}</td></tr>
      <tr><td>1日の最大発電量</td><td>${b.dayMwh.toFixed(1)} MWh</td><td>${a.dayMwh.toFixed(1)} MWh</td></tr>
      <tr><td>キャビテーション故障</td><td>×${b.cavK}</td><td>×${a.cavK}</td></tr>
    </tbody></table></div>`;
}

export function openHydroView({ getGrid, getLc, plantId, unitButtons = () => '', onGoUnit = null, onGov = null, onClose = null, onSwitchPlant = null, paySwapHtml = null, onPayTurbSwap = null, payHtml = null, onPayMod = null } = {}) {
  closeHydroView();
  const g0 = getGrid();
  const p0 = (g0.plants || []).find((x) => x.id === plantId);
  if (!p0 || !Gm.HYDRO_VIEW[p0.type]) return false;
  const S = { id: plantId, tab: 'eq', view: 'in', sel: null, key: '', cutTurb: p0.turb || 'francis', cutPlan: false, cutOnly: false, cutPart: null, swPick: null, swapKey: '' };
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gplant ghydro';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', '発電所を見る');
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head"><button class="back gm-back" type="button" data-gpclose>‹ 戻る</button><div class="gm-title"><b>発電所を見る${info('values')}</b><small data-gp="sub"></small></div></header>
    <div class="gm-body gp-body" data-gp="body">
      <div class="gp-chips" data-gp="chips"></div>
      <div class="gp-pick" data-gp="pick"></div>
      <div class="gp-band"><div class="gm-tabs" role="tablist" data-gp="tabs"></div><div class="gm-pane gp-pane" data-gp="pane"></div></div>
      <div class="gp-hpump" data-gp="pbanner" hidden></div>
      <div class="gp-vtog" data-gp="vtog"><button type="button" data-v="out">外観</button><button type="button" data-v="in">中を見る</button></div>
      <div class="gp-scene" data-gp="scene"><svg class="gp-sc" data-gp="svg" viewBox="0 0 1100 300" role="img" aria-label="水力発電所の景色"></svg></div>
      <p class="gp-hint" data-gp="hint"></p>
      <details class="gp-sec" data-gp="swapsec" hidden><summary>水車の取り替え <small data-gp="swapsum"></small></summary><div data-gp="swap"></div></details>
      <details class="gp-sec" data-gp="vssec" hidden><summary><span>${vsHead()}</span> <small data-gp="vssum"></small></summary><div data-gp="vs"></div></details>
      <details class="gp-sec" data-gp="runsec"><summary>数字で見る運転 <small>起動・燃料費・水撃作用・調相運転</small></summary><div data-gp="run"></div></details>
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
    if (!p || !Gm.HYDRO_VIEW[p.type]) return null;
    vs = hydroViewState(getGrid(), getLc(), p);
    return vs;
  }
  function renderHead() {
    const eraNm = Gm.ERAS[(vs.era || 1) - 1]?.name || '';
    $('sub').textContent = `${vs.siteName}の${vs.D.name} ${Gm.fmtKw(vs.p.kw)} ・ ${eraNm}`;
    const chip = (a, b) => `<span class="gp-chip">${a} <b>${b}</b></span>`;
    const sp = vs.spec;
    $('chips').innerHTML = [
      vs.pumping
        ? `<span class="gp-chip gp-hpumpc">くみ上げ <b>${Gm.fmtKw(vs.pumpKw)}／${Gm.fmtKw(vs.p.kw)}</b></span>`
        : chip('出力', `${Gm.fmtKw(vs.out)}／${Gm.fmtKw(vs.p.kw)}`),
      `<span class="gp-chip">有効落差 <b>${fmtH(sp.H)} m</b> ${sp.hTag ? `<small class="gp-htag">${esc(sp.hTag)}</small>` : ''}</span>`,
      chip('水量', `${fmtQ(vs.running || vs.pumping ? vs.qNow : sp.qRated)} m³/s${vs.running || vs.pumping ? '' : '（定格）'}`),
      chip('水車', `${esc(sp.T.short)}×${sp.units}${vs.type !== 'pumped' && sp.turbOff !== 0 ? `（落差に合っていない・効率 ${pct(sp.etaT)}）` : ''}`),
      vs.type !== 'pumped' ? chip('川の水', `${Math.round(vs.flowK * 100)}%`) : '',
      vs.storeH > 0 ? chip(vs.type === 'pumped' ? '上池' : vs.type === 'dam' ? '貯水池' : '調整池', `${Math.round(vs.storeRatio * 100)}%`) : '',
      !vs.running && !vs.pumping ? `<span class="gp-chip gp-stopc">${esc(vs.condActive ? '調相運転' : vs.status.label)}</span>` : '',
    ].join('');
    const list = plantsAt(getGrid(), vs.p.site);
    $('pick').innerHTML = list.length > 1 ? list.map((x, i) => `<button type="button" class="btn small${x.id === S.id ? ' on' : ''}" data-gppick="${x.id}">#${i + 1} ${esc(Gm.PLANTS[x.type].short)} ${Gm.fmtKw(x.kw)}</button>`).join('') : '';
    $('pick').hidden = list.length < 2;
  }
  let cutIo = null;
  function renderBand() {
    const tabs = [['eq', '出力の式'], ['water', '水の量'], ['ns', '水車の選び方']];
    $('tabs').innerHTML = tabs.map(([k, n]) => `<button type="button" role="tab" data-gptab="${k}" class="${S.tab === k ? 'on' : ''}" aria-selected="${S.tab === k}">${n}</button>`).join('');
    $('pane').innerHTML = S.tab === 'eq'
      ? hydroEqTabHtml(vs)
      : S.tab === 'water'
        ? hydroWaterTabHtml(vs)
        : hydroNsTabHtml(vs, { cutTurb: S.cutTurb, cutPlan: S.cutPlan, cutOnly: S.cutOnly, cutPart: S.cutPart, unitButtons });
    cutIo?.disconnect();
    const cutSvg = $('pane').querySelector('.gt-cut');
    if (cutSvg && typeof IntersectionObserver !== 'undefined') {
      cutIo = new IntersectionObserver((es) => es.forEach((en) => cutSvg.classList.toggle('gp-paused', !en.isIntersecting)));
      cutIo.observe(cutSvg);
    }
    const pb = $('pbanner');
    if (vs.type === 'pumped') {
      pb.hidden = false;
      pb.className = `gp-hpump ${vs.pumping ? 'pmp' : vs.running ? 'gen' : 'idle'}`;
      pb.textContent = vs.pumping
        ? `夜：くみ上げ中（${Gm.fmtKw(vs.pumpKw)}・ポンプとして逆回転）`
        : vs.running
          ? `昼：落として発電中（${Gm.fmtKw(vs.out)}）`
          : `休み（上池 ${Math.round(vs.storeRatio * 100)}%・${vs.status.label}）`;
    } else {
      pb.hidden = true;
    }
  }
  function renderRun() {
    const sp = vs.spec;
    $('run').innerHTML = `<p><b>起動と最低出力</b>：ボイラを温める時間がないので、起動時間は 0 時間・起動費も 0 円。最低出力も 0% から細かく出力を変えられる（急な負荷の増減に強い）。</p>
      <p><b>燃料費</b>：0 円/kWh。水はタダだが、川の水の量（いま ${Math.round(vs.flowK * 100)}%）や池の残量で出せる電力が決まる。</p>
      <p><b>水撃作用（ウォーターハンマー）</b>：水は重くて縮まないため、案内羽根や入口弁を急に閉じると水圧鉄管の圧力が跳ね上がる。だから調速機はゆっくり閉じる。</p>
      <p><b>調相運転</b>：発電していないときに水車の水を抜いて空転させ、同期調相機として無効電力を出し入れできる（電圧の決まりが有効な系統で設定できる）。</p>
      ${vs.type === 'pumped' && sp.pump ? `<p><b>揚水の往復損失</b>：くみ上げと発電の往復で約 ${Math.round((1 - sp.pump.roundTrip) * 100)}% 失われる（往復効率 ${pct(sp.pump.roundTrip)}）。それでも昼のピークに高い火力を減らせれば得になる。</p>` : ''}`;
    $('units').innerHTML = unitButtons(HYDRO_UNITS);
  }
  function sceneClass() {
    const svg = $('svg');
    const moving = vs.running || vs.pumping;
    const cls = ['gp-sc', S.view === 'in' ? 'gp-inside' : 'gp-outside', moving ? 'gp-run' : 'gp-stop', vs.pumping ? 'gp-pumping' : '', vs.night >= 1 ? (moving ? 'gp-lit' : 'gp-dark') : vs.night ? 'gp-dusk' : ''];
    svg.setAttribute('class', cls.filter(Boolean).join(' '));
    svg.style.setProperty('--gpf', `${(vs.flowDur || 1.4).toFixed(2)}s`);
    svg.style.setProperty('--gprs', `${(vs.spinDur || 1.0).toFixed(2)}s`);
    ov.querySelectorAll('[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === S.view));
    $('hint').textContent = `横に動かせます。設備や部品を押すと説明。青＝水・黄＝電気${vs.pumping ? '（いまはくみ上げ中で、水も電気も逆向きに流れている）' : !vs.running ? `（いまは${vs.condActive ? '調相運転' : vs.status.label}なので流れは止まっている）` : ''}。`;
  }
  function renderSwap(force = false) {
    const sec = $('swapsec');
    if (!sec) return;
    if (!Gm.TURB_SWAP_TYPES.includes(vs.type)) {
      sec.hidden = true;
      return;
    }
    sec.hidden = false;
    const g = getGrid(), lc = getLc(), p = vs.p;
    const w = p.turbWork && p.turbWork.until > g.t ? p.turbWork : null;
    const key = `${p.id}|${p.turb || ''}|${w ? `${w.to}:${w.n}:${w.until}` : ''}|${p.turbLast?.t || 0}|${S.swPick || ''}|${g.era}|${Math.floor((g.yen || 0) / 1000)}|${g.t}`;
    if (!force && key === S.swapKey) return;
    S.swapKey = key;
    $('swapsum').textContent = w ? `工事中 ${w.n}/${w.units} 台` : `いま ${vs.spec.T.short}`;
    let html = '';
    if (w) {
      const toNm = Gm.TURBINES[w.to]?.name || w.to;
      const left = Math.max(1, w.until - g.t);
      const badges = Array.from({ length: w.units }, (_, i) => {
        const cls = i < w.n ? 'done' : i === w.n ? 'work' : 'wait';
        const lbl = i < w.n ? '済' : i === w.n ? '工事中' : '待機';
        return `<span class="gp-u ${cls}">#${i + 1} ${lbl}</span>`;
      }).join('');
      html += `<div class="gp-swapbox"><div class="gp-swaphead"><b>${esc(toNm)}へ取り替え中</b><small>あと ${left} 時間</small></div><div class="gp-units">${badges}</div><p class="gp-note">${w.units <= 1 ? '1 台なので工事中は発電が止まる。' : `1 台ずつ替えている。残りの ${w.units - 1} 台で発電を続けている。`}</p></div>`;
    }
    html += turbSwapResultHtml(p);
    const btns = Gm.TURB_ORDER.map((tk) => {
      const st = Gm.turbSwapState(g, lc, p, tk);
      if (st.st === 'hide') return '';
      const T = Gm.TURBINES[tk];
      const isNow = st.st === 'now';
      const isSel = S.swPick === tk && st.st === 'can';
      const dis = st.st !== 'can' || !!w;
      const sub = isNow ? 'いまの水車' : st.st === 'can' ? `合う落差 ${T.lo}〜${T.hi} m${tk === 'diag' ? '（目安）' : ''}` : st.why;
      return `<button type="button" class="gp-tbitem${isNow ? ' now' : ''}${isSel ? ' sel' : ''}" data-swpick="${tk}"${dis ? ' disabled' : ''}>${turbIconSvg(tk)}<b>${T.short}</b><small>${esc(sub)}</small></button>`;
    }).join('');
    html += `<div class="gp-tb">${btns}</div>`;
    if (S.swPick && !w) {
      const q = Gm.quoteTurbSwap(g, lc, p.id, S.swPick);
      if (q.ok) {
        const T = q.turb;
        html += `<div class="gp-swapbox"><div class="gp-swaphead"><b>${esc(Gm.TURBINES[q.from]?.short || q.from)} → ${esc(T.name)}</b></div>
          <p class="gp-note">この地点の有効落差：<b>${fmtH(vs.spec.H)} m</b>${vs.spec.hTag ? `（${esc(vs.spec.hTag)}）` : ''}</p>
          <p class="gp-note">合う落差：<b>${T.lo}〜${T.hi} m</b>${q.to === 'diag' ? '（目安）' : ''}</p>
          <p class="gp-note">進め方：${q.units <= 1 ? '1 台なので工事中は発電が止まる。' : `${q.units} 台を 1 台ずつ替え、残りの ${q.units - 1} 台で発電を続ける（1 台あたり ${q.per} 時間）。`}</p>
          ${paySwapHtml ? paySwapHtml(q) : ''}</div>`;
      } else {
        html += `<p class="gp-note warn">${esc(q.why)}</p>`;
      }
    }
    html += '<p class="gp-note">史実の例：京都の蹴上発電所は、明治のペルトン水車から、のちの増設・更新でフランシス水車へ切り替わった。田子倉発電所でも老朽化に合わせた水車ランナの更新が行われている。</p>';
    $('swap').innerHTML = html;
  }
  // 1.83.0 可変速：欄を開いたときに図を作る（tick では作り直さない）。改造の欄だけ、状態が変わったら書き直す
  let vsFig = null;
  function renderVs() {
    const sec = $('vssec');
    sec.hidden = vs.type !== 'pumped';
    if (sec.hidden) return stopVs();
    const g = getGrid(), lc = getLc(), p = vs.p, st = Gm.plantModState(g, lc, p, 'vs').st;
    $('vssum').textContent = p.modAt > g.t ? '改造中' : st === 'done' ? '改造した' : st === 'can' ? '改造できる' : '';
    if (!sec.open) return;
    if (!vsFig) {
      $('vs').innerHTML = vsPanelHtml(unitButtons);
      vsFig = mountVs($('vs'), () => ({ hz: vs.hz, poles: vs.spec.poles, rpm: vs.spec.rpm, kw: vs.spec.pUnit }));
    }
    const h = vsModHtml(g, lc, p, payHtml || undefined), box = $('vs').querySelector('[data-vs="mod"]');
    if (box && box._h !== h) (box._h = h), (box.innerHTML = h);
  }
  function stopVs() {
    vsFig?.stop();
    vsFig = null;
    $('vs').innerHTML = '';
  }
  $('vssec').addEventListener('toggle', () => ($('vssec').open ? vs && renderVs() : stopVs()));
  const sceneKey = () => `${S.id}|${vs.night}|${vs.pumping}|${vs.condActive}|${vs.spec.turb}|${Math.round(vs.storeRatio * 20)}|${!!(vs.p.turbWork && vs.p.turbWork.until > vs.t)}`;
  function renderScene() {
    const { svg, W } = hydroSceneSvg(vs, S.sel);
    const el = $('svg');
    el.innerHTML = svg;
    el.setAttribute('viewBox', `0 0 ${W} 300`);
    el.style.width = `${W}px`;
    S.key = sceneKey();
    sceneClass();
  }
  function markSel() {
    $('svg').querySelectorAll('.gp-hit').forEach((el) => el.classList.toggle('sel', el.dataset.k === S.sel));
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
    markSel();
  }
  function openPart(k) {
    const x = hydroPartInfo(vs, k);
    if (!x) return;
    if (S.sel === k && $('sheet').classList.contains('on')) return closeSheet();
    S.sel = k;
    markSel();
    const govBtn = x.gov && onGov ? (getLc()?.gate?.freq ? '<button type="button" class="btn small" data-gpgov>設定を変える</button>' : '<p class="gp-note">周波数の単元（電力系統工学）で 1 問正解すると、地点の詳細で設定を変えられる。</p>') : '';
    $('sheet').innerHTML = `<h3>${esc(x.t)}<button type="button" class="gp-x" data-gpx aria-label="閉じる">×</button></h3><p>${esc(x.d)}</p>
      ${x.v.length ? `<dl>${x.v.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}
      ${x.go && S.view !== 'in' ? '<button type="button" class="btn small" data-gpin>中を見る</button> ' : ''}${govBtn}
      ${unitButtons(x.u)}`;
    $('sheet').classList.add('on');
  }
  function renderAll(first) {
    if (!calc()) return closeHydroView();
    renderHead();
    renderBand();
    renderSwap(true);
    vsFig?.refresh();
    renderVs();
    renderRun();
    renderScene();
    markSel();
    if (first) requestAnimationFrame(() => scrollTo('house', false));
  }
  function tick() {
    if (!active || active.ov !== ov || !ov.isConnected) return;
    if (!calc()) return closeHydroView();
    renderHead();
    if (S.tab !== 'ns') renderBand();
    renderSwap(false);
    renderVs();
    renderRun();
    if (sceneKey() !== S.key) {
      renderScene();
      markSel();
    } else sceneClass();
  }

  ov.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-gpclose]')) return closeHydroView();
    if (t.closest('[data-gpx]')) return closeSheet();
    const ug = t.closest('[data-unitgo]');
    if (ug) {
      const u = ug.dataset.unitgo;
      closeHydroView();
      return onGoUnit?.(u);
    }
    if (t.closest('[data-gpgov]')) {
      const p = plant();
      closeHydroView();
      return onGov?.(p);
    }
    if (t.closest('[data-gpin]')) {
      S.view = 'in';
      sceneClass();
      return closeSheet();
    }
    const pk = t.closest('[data-gppick]');
    if (pk) {
      const nid = pk.dataset.gppick;
      const np = (getGrid().plants || []).find((x) => x.id === nid);
      if (np && !Gm.HYDRO_VIEW[np.type]) {
        if (onSwitchPlant) {
          closeHydroView();
          return onSwitchPlant(nid);
        }
        return;
      }
      S.id = nid;
      S.sel = null;
      S.cutTurb = np?.turb || 'francis';
      S.cutPart = null;
      S.swPick = null;
      S.swapKey = '';
      $('sheet').classList.remove('on');
      return renderAll(true);
    }
    const tb = t.closest('[data-gptab]');
    if (tb) {
      S.tab = tb.dataset.gptab;
      return renderBand();
    }
    const tct = t.closest('[data-tctab]');
    if (tct) {
      S.cutTurb = tct.dataset.tctab;
      S.cutPart = null;
      return renderBand();
    }
    const tcp = t.closest('[data-tpart]');
    if (tcp) {
      const pk2 = tcp.dataset.tpart;
      S.cutPart = S.cutPart === pk2 ? null : pk2;
      return renderBand();
    }
    const swp = t.closest('[data-swpick]');
    if (swp) {
      const k = swp.dataset.swpick;
      S.swPick = S.swPick === k ? null : k;
      return renderSwap(true);
    }
    const bgo = t.closest('[data-gp="swap"] [data-bgo]');
    if (bgo && onPayTurbSwap && S.swPick) {
      return Promise.resolve(onPayTurbSwap(S.id, S.swPick, bgo.dataset.bgo)).then(() => {
        S.swPick = null;
        S.swapKey = '';
        if (active?.ov === ov && ov.isConnected) renderAll(false);
      });
    }
    const mgo = t.closest('[data-vs="mod"] [data-bgo]');
    if (mgo && onPayMod) {
      return Promise.resolve(onPayMod(S.id, 'vs', mgo.dataset.bgo)).then(() => {
        if (active?.ov === ov && ov.isConnected) renderAll(false);
      });
    }
    const vb = t.closest('[data-v]');
    if (vb) {
      S.view = vb.dataset.v;
      return sceneClass();
    }
    const h = t.closest('.gp-hit');
    if (h) return openPart(h.dataset.k);
  });
  ov.addEventListener('change', (e) => {
    if (e.target.matches('[data-tcplan]')) {
      S.cutPlan = e.target.checked;
      return renderBand();
    }
    if (e.target.matches('[data-tconly]')) {
      S.cutOnly = e.target.checked;
      return renderBand();
    }
  });
  const onKey = (e) => {
    if (e.key === 'Escape') closeHydroView();
  };
  document.addEventListener('keydown', onKey);
  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((es) => es.forEach((en) => $('svg')?.classList.toggle('gp-paused', !en.isIntersecting)));
    io.observe($('scene'));
  }
  const cleanupIo = { disconnect: () => { io?.disconnect(); cutIo?.disconnect(); vsFig?.stop(); } };
  active = { ov, onClose, onKey, io: cleanupIo, timer: setInterval(tick, 3000) };
  renderAll(true);
  return true;
}
