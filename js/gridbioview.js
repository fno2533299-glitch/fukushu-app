// 1.85.0 発電所を見る（木質バイオマス）：景色・熱のゆくえ・木の水分・木を集める範囲
// 入口は gridplant.js の openPlantView（動的 import）。計算は gridbio.js（見せるだけ）。値の出典は 試作/バイオマス発電_内容決め.md
import * as Gm from './grid.js';
import { info } from './help.js';
import { BIO_FUEL_LINE, bioAreaSvg, bioAreaText, bioCostBar, bioDrySvg, bioUseText, monthText } from './gridbioui.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
export const BIO_UNITS_Q = ['denken3-denryoku-U04', 'denken2-denryoku-U04', 'generation-U10'];
const UQ = { steam: 'generation-U05', fire: 'denken3-denryoku-U02' };

// ---- いまの値 ----
export function bioViewState(g, lc, p) {
  const t = g.t, out = Math.max(0, g.last?.plants?.[p.id] || 0), x = p.kw > 0 ? out / p.kw : 0, h = ((t % 24) + 24) % 24, c = Gm.bioChain(p), eff = Gm.plantEff(p, lc, g), effNow = x > 1e-6 ? Gm.partEff(p, lc, g, x) : null;
  return {
    p, t, out, x, c, U: Gm.bioUnit(p.kw), imp: p.bf === 'import', eff, effNow, hi: Gm.plantTop(p), lo: Gm.plantLo(p), cap: Gm.capNow(g, p, t, false, lc), cost: Gm.bioPrice(g, p) / eff,
    tph: effNow ? out / effNow / (Gm.BIO_KWH * (1 - c.w)) : 0, start: Gm.startInfo(g, lc, p),
    running: Gm.plantReady(p, t) && out > 1e-6, label: Gm.plantStatus(g, lc, p).label, siteName: Gm.nodeOf(g, p.site)?.name || p.site, era: g.era || 1,
    night: h >= 18 || h <= 5 ? 1 : h === 17 || h === 6 ? 0.5 : 0,
  };
}

// ============================ 景色（900 × 300） ============================
const W = 900;
const R = (x, y, w, h, f, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${e}/>`;
const L = (x, y, t, s = 11) => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" fill="#fff" stroke="#223" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${t}</text>`;
const P = (d, c, w = 6) => `<path class="gp-pipe" d="${d}" stroke="${c}" stroke-width="${w}"/><path class="gp-flow" d="${d}" stroke="#fff" opacity=".8"/>`;
const EDGE = 'stroke="#55606a" stroke-width="2"';
const COL = { st: '#e0563f', wt: '#3f8fd6', gas: '#e8923c' };
const SKY = { 0: ['#8ec5ea', '#e4f1f8'], 0.5: ['#e9946a', '#f6d7ae'], 1: ['#0f1a33', '#2c3c60'] };
const logs = (x, y, cols, r = 7) => { let s = ''; for (let j = 0; j < cols; j++) for (let i = 0; i < cols - j; i++) { const cx = x + r + i * 2 * r + j * r, cy = y - r - j * r * 1.73; s += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="#d9ae73" stroke="#7a4f28" stroke-width="1.6"/><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 0.45).toFixed(1)}" fill="none" stroke="#a8753f" stroke-width="1"/>`; } return s; };
export function bioSceneSvg(vs, sel = null) {
  const n = vs.night >= 1, [a, b] = SKY[vs.night], GY = 236;
  const pt = (k, s, x, y, w, h) => `<g class="gp-hit${sel === k ? ' sel' : ''}" data-k="${k}">${s}<rect class="gp-hl" x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/></g>`;
  let s = `<defs><linearGradient id="gbsky" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="gbstl" x2="0" y2="1"><stop offset="0" stop-color="#8d98a3"/><stop offset=".4" stop-color="#e3e9ee"/><stop offset="1" stop-color="#77828d"/></linearGradient></defs>`;
  s += R(0, 0, W, 300, 'url(#gbsky)');
  if (n) s += [[330, 22], [398, 46], [610, 20], [700, 40], [868, 28], [18, 30]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1" fill="#fff" opacity=".8"/>`).join('');
  s += `<path d="M0 170L60 110L130 150L220 80L320 160L420 120L560 170L700 126L800 160L900 120V240H0z" fill="${n ? '#22382c' : '#86ab74'}"/>` + R(0, GY, W, 64, n ? '#4b463d' : '#a89b84') + R(0, GY, W, 4, n ? '#625b4e' : '#c6bba6');
  if (vs.imp) {
    s += R(0, GY + 6, 138, 58, n ? '#1d3a58' : '#5f9fc9') + pt('fuel', `<path d="M6 222H124L112 246H18z" fill="#7a3b34" ${EDGE}/>${R(14, 208, 26, 14, '#e8e6df', EDGE)}${[48, 72, 96].map((x) => R(x, 214, 20, 8, '#c9a56b', EDGE)).join('')}`, 4, 204, 122, 44) + L(64, 268, 'ペレットを運ぶ船');
    s += pt('yard', [150, 200].map((x) => `<path d="M${x} 236V136Q${x + 21} 116 ${x + 42} 136V236z" fill="url(#gbstl)" ${EDGE}/>`).join(''), 146, 118, 100, 120) + L(196, 252, 'ペレットの倉庫');
    s += `<path d="M100 212L150 132H242" fill="none" stroke="#7d8790" stroke-width="5"/>`;
  } else {
    s += pt('fuel', `<path d="M12 206H64V226H12z" fill="#e9e4d8" ${EDGE}/>${R(66, 200, 24, 26, '#3f8f6a', EDGE)}${R(74, 204, 13, 9, '#cfe8f2')}${[22, 48, 80].map((x) => `<circle cx="${x}" cy="230" r="6" fill="#333" stroke="#999" stroke-width="2"/>`).join('')}${logs(12, 207, 3, 6)}`, 8, 180, 86, 58) + L(50, 254, 'トラック', 10);
    s += pt('yard', logs(104, GY, 5, 9) + logs(188, GY, 3, 9), 102, 154, 142, 84) + L(166, 254, `丸太の山（${monthText(vs.p.dm)}）`);
  }
  // 燃料を運ぶコンベヤとチップの機械
  s += pt('chip', `${R(252, 206, 34, 30, '#c98f3f', EDGE)}<path d="M284 210L346 118" stroke="#6b7680" stroke-width="9"/><path class="gp-flow" d="M284 210L346 118" stroke="#d9ae73" stroke-width="4"/>`, 248, 112, 102, 126) + L(270, 254, vs.imp ? 'コンベヤ' : 'チップにする機械', 10);
  // 循環流動層ボイラ：火炉・サイクロン・戻り管
  s += R(336, 58, 176, 180, '#d9d6cd', 'stroke="#8f8b80"') + R(330, 50, 188, 10, '#7d97a8') + L(424, 44, 'ボイラ建屋');
  s += pt('boiler', `<path d="M350 80H400V206L390 230H360L350 206z" fill="#f6d9b0" ${EDGE}/><g class="gp-flames"><path class="gp-flame" d="M362 222q-8-36 6-62q16 28 8 62z" fill="#f08a2c"/><path class="gp-flame" d="M378 222q-6-28 4-50q12 22 6 50z" fill="#f6c044"/></g>${[[358, 120], [370, 100], [386, 112], [392, 140], [364, 146], [380, 92]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="#a8753f"/>`).join('')}`, 346, 76, 58, 158) + L(375, 74, '火炉', 10);
  s += pt('cyc', `<path d="M400 90H420M418 82H456V124L442 156H432L418 124z" fill="#dfe5ea" ${EDGE}/><path d="M437 156V214H396" fill="none" stroke="#a8753f" stroke-width="6"/><path class="gp-flow" d="M437 156V214H396" stroke="#f3d9b0" stroke-width="2"/>`, 408, 78, 52, 142) + L(438, 76, 'サイクロン', 10);
  s += pt('sh', `<path d="M456 92H496V226H466V124H456z" fill="#ece3d2" ${EDGE}/>${[136, 152, 168, 184, 200].map((y) => `<path d="M470 ${y}H492" stroke="${y > 180 ? COL.wt : COL.st}" stroke-width="4"/>`).join('')}`, 460, 88, 40, 142);
  s += `<path d="M496 214H526V222" fill="none" stroke="#9aa7b2" stroke-width="8"/>`;
  s += pt('stack', `${R(516, 188, 34, 48, '#b9c2ca', EDGE)}<path d="M556 236L561 40H577L582 236z" fill="#ece7dc" stroke="#8f8878"/>${R(560, 46, 18, 11, '#c0392b')}${R(559, 70, 20, 11, '#c0392b')}${vs.running ? `<g fill="#fff" opacity="${n ? 0.35 : 0.75}"><circle cx="572" cy="28" r="8"/><circle cx="584" cy="14" r="11"/></g>` : ''}`, 512, 36, 74, 202) + L(552, 266, '集じん機と煙突', 10);
  // タービン・発電機・復水器
  s += R(600, 118, 176, 120, '#d9d6cd', 'stroke="#8f8b80"') + R(594, 110, 188, 10, '#7d97a8') + R(608, 128, 160, 108, '#eef1f3') + L(690, 104, 'タービン建屋');
  s += P('M494 136H588V100H622V150', COL.st, 5) + R(616, 167, 144, 5, '#5b6670');
  s += pt('st', `<path d="M614 160L666 144V194L614 178z" fill="url(#gbstl)" ${EDGE}/>${[628, 642, 655].map((x) => `<path d="M${x} ${157 - (x - 614) / 3.3}V${181 + (x - 614) / 3.3}" stroke="${COL.st}" stroke-width="3"/>`).join('')}`, 610, 140, 60, 58) + L(640, 138, '蒸気タービン', 10);
  s += pt('gen', `${R(692, 148, 56, 42, '#4d7f6a', 'rx="6" stroke="#2f5445" stroke-width="2"')}${R(698, 154, 44, 5, '#7fb39c')}${R(698, 164, 44, 5, '#7fb39c')}`, 688, 144, 64, 50) + L(720, 140, '発電機', 10);
  s += pt('cond', `<rect x="620" y="202" width="52" height="30" rx="6" fill="#c9d6df" ${EDGE}/>${[210, 218, 226].map((y) => `<path d="M626 ${y}h40" stroke="${COL.wt}" stroke-width="3" stroke-dasharray="4 3"/>`).join('')}`, 616, 198, 60, 38) + L(708, 222, '復水器', 10);
  s += P('M620 222H606V246H482V204', COL.wt, 4);
  s += '<path d="M748 160H764V96H812V180" fill="none" stroke="#8a5a2b" stroke-width="3"/>' + pt('tr', R(794, 196, 40, 40, '#6f7d88', 'rx="3" stroke="#46525c"') + [799, 807, 815, 823].map((x) => R(x, 202, 3, 28, '#94a2ad')).join('') + [800, 812, 824].map((x) => R(x, 182, 4, 15, '#a4552f')).join(''), 790, 178, 48, 60) + L(814, 252, '主変圧器', 10);
  s += `<g stroke="${n ? '#8b98a3' : '#5d6871'}" stroke-width="2.4" fill="none" pointer-events="none"><path d="M850 236L864 84L878 236M853 206L875 178M875 206L853 178M856 172L872 146M872 172L856 146M844 112H884M840 136H888"/></g>`;
  return s;
}

// ============================ 部品の説明 ============================
export function bioPartInfo(vs, k) {
  const { c, U, p, imp } = vs, T = {
    fuel: imp
      ? { t: 'ペレットを運ぶ船', d: '木を細かい粉にして、熱と圧力で固めた粒を、海外から大きな船で運ぶ。同じ重さなら、湿った木の 2 倍くらいの熱が出るので、遠くからでも運びやすい。', v: [['水分', pct(c.w, 0)], ['1 kg の発熱量', `${c.lhv.toFixed(1)} MJ`]] }
      : { t: 'トラック', d: '山で切った木を運んでくる。木といっしょに水も運ぶことになるので、湿っているほど、同じ熱を運ぶのに多くのトラックがいる。', v: [['1 kg の発熱量', `${c.lhv.toFixed(1)} MJ`]] },
    yard: imp
      ? { t: 'ペレットの倉庫', d: 'ペレットは水を吸うと崩れて粉に戻ってしまう。雨の当たらない、屋根のある倉庫に入れておく。', v: [] }
      : { t: '丸太の山', d: '丸太のまま積んでおくと、風と日ざしで少しずつ乾く。すき間があるほどよく乾き、梅雨と冬は乾きが止まる。', v: [['積んでおく期間', monthText(p.dm)], ['水分', `${pct(Gm.BIO_W0, 0)} → ${pct(c.w, 0)}`]] },
    chip: imp
      ? { t: 'コンベヤ', d: 'ペレットを倉庫からボイラまで運ぶ。粉がたまると火がつくことがあるので、ほこりを吸い取りながら運ぶ。', v: [] }
      : { t: 'チップにする機械', d: '丸太を数 cm のかけら（チップ）にくだく。形がそろうと、ボイラに一定の速さで入れられ、燃え方も落ち着く。', v: [] },
    boiler: { t: '火炉（循環流動層）', d: '下から空気を吹いて、熱い砂を炉の中で舞わせる。砂がたっぷり熱を持っているので、湿った木や形のそろわない木でもすぐ火がつき、火が消えにくい。温度は 800〜900 ℃ で、石炭の微粉炭ボイラより低い。', v: [['ボイラ効率', `${pct(c.boil)}（低位発熱量で）`]], u: [UQ.fire, ...BIO_UNITS_Q] },
    cyc: { t: 'サイクロン', d: '煙をぐるぐる回して、砂と燃え残りだけを外側に集める。集めた砂は下の管から火炉へ戻り、何度も回る。これが「循環」の意味。', v: [] },
    sh: { t: '過熱器と節炭器', d: `煙の熱で、蒸気をさらに熱くし、ボイラに入る水も温める。${U.rh ? 'この大きさでは、一度タービンを通った蒸気をもう一度温める「再熱」もする。' : 'この大きさでは、再熱はしない。'}木の灰にはカリウムなどが多く、温度が高すぎると管が傷みやすい。`, v: [['蒸気の圧力', `${U.P} MPa`], ['蒸気の温度', `${U.T} ℃${U.rh ? `（再熱 ${U.rh} ℃）` : ''}`]], u: [UQ.steam, UQ.fire] },
    stack: { t: '集じん機と煙突', d: '灰を布や電気の力で取ってから、煙を出す。木の中の水も水蒸気になって、熱を持ったまま出ていく。木が燃えて出る CO₂ は、もとは木が育つときに空気から取りこんだ分。', v: [['水の蒸発に使われる熱', pct(1 - c.kl)]] },
    st: { t: '蒸気タービン', d: `小さいタービンは、羽根の先のすき間から漏れる蒸気の割合が大きく、蒸気の温度と圧力も低い。だから、木質バイオマスの発電所は、大きな火力より効率が低くなりやすい。`, v: [['入口の蒸気', `${U.P} MPa・${U.T} ℃`], ['タービンと発電機の効率', pct(U.turb)]], u: [UQ.steam] },
    gen: { t: '発電機', d: 'タービンの力を電気に変える。ふつうの火力と同じ同期発電機なので、慣性があり、電圧も支えられる。', v: [['いまの出力', Gm.fmtKw(vs.out)]] },
    cond: { t: '復水器', d: 'タービンを出た蒸気を、冷たい水で冷やして水に戻す。火力の熱のうち、いちばん多くがここで捨てられる。', v: [], u: [UQ.steam] },
    tr: { t: '主変圧器', d: '発電機の電圧を、送電線の電圧まで上げる。', v: [] },
  };
  return T[k] ? { u: BIO_UNITS_Q, ...T[k] } : null;
}

// ============================ 上の帯 ============================
// 燃やした木の熱（高位）が、どこへ行くか。合計は 100%
export function bioHeatRows(c) {
  const boil = c.kl * c.boil, gross = boil * c.turb;
  return [
    ['水の蒸発', 1 - c.kl, 'var(--ghydro)'],
    ['煙と燃え残り', c.kl - boil, 'var(--muted)'],
    ['復水器など', boil - gross, 'var(--gcoal)'],
    ['所内で使う', gross * c.aux, 'var(--gpv)'],
    ['送り出す電気', gross * (1 - c.aux), 'var(--gbio)'],
  ];
}
export function bioChainHtml(vs) {
  const { c } = vs;
  return `${bioHeatRows(c).map(([nm, v, col]) => `<div class="gp-crow"><span>${nm}</span><span class="gp-cbar"><i style="width:${(v * 100).toFixed(1)}%;background:${col}"></i></span><b>${pct(v)}</b></div>`).join('')}
    <p class="gp-note">燃やした木の熱を 100% としたときのゆくえ（高位発熱量）。「水の蒸発」は、木の中の水と、木が燃えてできる水が、水蒸気になって持ち出す熱。</p>
    <p class="gp-note">送電端の効率は、いま定格で <b>${pct(vs.eff)}</b>。関係する単元が定着すると、${pct(vs.hi)} まで上がる。</p>
    <p class="gp-note">水の蒸発を引いた「低位発熱量」で数えると、発電端の効率は ${pct(c.gross)} になる。同じ発電所でも、どちらで数えるかで値が変わる。</p>`;
}
export function bioDryHtml(vs) {
  const { c, p } = vs, w = c.w, eq = `<p class="gp-big">1 kg の発熱量 ＝ 19.0 ×（1 − 水分）− 2.45 × 水分</p><p class="gp-note">＝ 19.0 × ${(1 - w).toFixed(2)} − 2.45 × ${w.toFixed(2)} ＝ <b>${c.lhv.toFixed(1)} MJ/kg</b>。19.0 MJ は乾いた木が燃えて出す熱、2.45 MJ は水 1 kg を蒸発させる熱。</p>`;
  const tb = `<table class="gp-mt"><tr><th>燃料</th><th>水分</th><th>1 kg の発熱量</th></tr>${[['切ってすぐの木', Gm.BIO_W0], ['6 か月乾かした木', Gm.bioMoist(6)], ['12 か月乾かした木', Gm.bioMoist(12)], ['ペレット', Gm.BIO_WP]].map(([nm, v]) => `<tr><td>${nm}</td><td>${pct(v, 0)}</td><td>${Gm.bioLhv(v).toFixed(1)} MJ</td></tr>`).join('')}<tr><td>石炭</td><td>—</td><td>約 25 MJ</td></tr></table>`;
  if (vs.imp) return `${eq}${tb}<p class="gp-note">ペレットは、工場で粉にして乾かしてから固めるので、水分が少ない。</p>`;
  return `${bioDrySvg(p.dm)}${eq}<p class="gp-note">${c.capK < 0.9995 ? `水分 ${pct(w, 0)} では、炉に入る熱が足りず、出せるのは <b>${Gm.fmtKw(p.kw * c.capK)}</b> まで。` : `水分 ${pct(w, 0)} なら、定格まで出せる。`}湿った木は炉の温度も下げるので、入れる量を増やすだけでは補えない。</p>${tb}`;
}
const costBar = (p, road) => bioCostBar(p, road).replace('"small ggeokey"', '"gp-note ggeokey"');
export function bioAreaHtml(vs, g) {
  const { p } = vs;
  if (vs.imp) return `<p class="gp-note">${BIO_FUEL_LINE.import}。</p><p class="gp-note">1 年の 8 割を動かすと、${bioUseText(p)}。</p>${costBar(p, 0)}<p class="gp-note">燃料費は、いまの効率で <b>${vs.cost.toFixed(1)} 円/kWh</b>。</p>`;
  const A = Gm.bioAreaOf(g, p), P1 = { ...p, kw: 5000 }, P2 = { ...p, kw: 20000 };
  return `${bioAreaSvg(g, p)}<p class="gp-note">${bioAreaText(g, p)}。</p><p class="gp-note">1 年の 8 割を動かすと、${bioUseText(p)}。</p>${costBar(p, A.road)}
    <p class="gp-big">必要な木 ＝ 円の面積 × 1 km² で集まる木</p>
    <p class="gp-note">この町のまわりでは、1 km² から年に約 ${A.rho.toFixed(1)} t（乾いた重さ）${A.k < 1 ? '。海の側は半分とみる' : ''}。面積は半径の 2 乗なので、木が 4 倍いると、半径と運ぶ道のりは 2 倍になる。</p>
    <p class="gp-note">大きくすると効率は上がるが（5,000 kW で ${pct(Gm.bioTop(P1))}、20,000 kW で ${pct(Gm.bioTop(P2))}）、遠くから運ぶことになる。会津若松や日田など、間伐材をおもに使う実物の発電所には、5,000 kW くらいのものがある。</p>
    <p class="gp-note">燃料費は、いまの効率で <b>${vs.cost.toFixed(1)} 円/kWh</b>。</p>`;
}
export function bioRunHtml(vs) {
  const si = vs.start;
  return `<p><b>出力</b>：いま ${Gm.fmtKw(vs.out)}。天気に左右されず、需要に合わせて動かせる。下げられるのは定格の 50% まで。湿った木は、火を弱くしすぎると燃え続けられない。</p>
    ${vs.running ? `<p><b>燃やす量</b>：1 時間に約 ${vs.tph.toFixed(1)} t（水も入れた重さ）。</p>` : ''}
    <p><b>起動</b>：${Array.isArray(si.h) ? si.h[1] : Gm.PLANTS.bio.start} 時間。熱い砂をためた炉を、ゆっくり温める。</p>
    <p><b>燃料の値段</b>：石炭や石油の値上がりにはつられない。買い方（長期契約・スポット）を変えても同じ。</p>
    <p><b>CO₂</b>：木が燃えて出る CO₂ は、木が育つときに空気から取りこんだ分なので、増えたとは数えない。ただし、切ったあとに植えて育てることが前提で、運ぶ船やトラックの燃料の分は出る。</p>`;
}

// ============================ 画面 ============================
let active = null;
export function closeBioView() {
  if (!active) return;
  const a = active;
  active = null;
  clearInterval(a.timer);
  a.io?.disconnect();
  document.removeEventListener('keydown', a.onKey);
  a.ov.remove();
  a.onClose?.();
}
export function openBioView({ getGrid, getLc, plantId, unitButtons = () => '', onGoUnit = null, onClose = null, onSwitchPlant = null } = {}) {
  closeBioView();
  const find = (id) => (getGrid().plants || []).find((x) => x.id === id);
  if (!Gm.isBio(find(plantId))) return false;
  const S = { id: plantId, tab: 'chain', sel: null, key: '' };
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gplant gbiov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', '発電所を見る');
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head"><button class="back gm-back" type="button" data-gpclose>‹ 戻る</button><div class="gm-title"><b>発電所を見る${info('bio')}</b><small data-gp="sub"></small></div></header>
    <div class="gm-body gp-body" data-gp="body">
      <div class="gp-chips" data-gp="chips"></div>
      <div class="gp-pick" data-gp="pick"></div>
      <div class="gp-band"><div class="gm-tabs" role="tablist" data-gp="tabs"></div><div class="gm-pane gp-pane" data-gp="pane"></div></div>
      <div class="gp-scene" data-gp="scene"><svg class="gp-sc" data-gp="svg" viewBox="0 0 ${W} 300" style="width:${W}px" role="img" aria-label="バイオマス火力の景色"></svg></div>
      <p class="gp-hint" data-gp="hint"></p>
      <details class="gp-sec" open><summary>数字で見る運転 <small>出力・起動・燃料の値段・CO₂</small></summary><div data-gp="run"></div></details>
      <div class="gm-units" data-gp="units"></div>
    </div>
    <div class="gp-sheet" data-gp="sheet" aria-live="polite"></div>
  </div>`;
  document.body.append(ov);
  const $ = (n) => ov.querySelector(`[data-gp="${n}"]`);
  let vs = null;
  const calc = () => ((vs = find(S.id) ? bioViewState(getGrid(), getLc(), find(S.id)) : null), vs);
  function renderHead() {
    $('sub').textContent = `${vs.siteName}のバイオマス火力 ${Gm.fmtKw(vs.p.kw)} ・ ${Gm.ERAS[vs.era - 1]?.name || ''}`;
    const chip = (a, b) => `<span class="gp-chip">${a} <b>${b}</b></span>`;
    $('chips').innerHTML = [
      vs.running ? '' : `<span class="gp-chip gp-stopc">${esc(vs.label)}</span>`,
      chip('出力', `${Gm.fmtKw(vs.out)}／${Gm.fmtKw(vs.p.kw)}`),
      chip('燃料', Gm.BIO_FUELS[vs.p.bf]?.short || ''),
      chip('水分', pct(vs.c.w, 0)),
      chip('送電端', pct(vs.effNow ?? vs.eff)),
      chip('燃料費', `${vs.cost.toFixed(1)} 円/kWh`),
    ].join('');
    const list = (getGrid().plants || []).filter((x) => x.site === vs.p.site && Gm.plantViewable(x)).sort((a, b) => b.kw - a.kw);
    $('pick').innerHTML = list.length > 1 ? list.map((x, i) => `<button type="button" class="btn small${x.id === S.id ? ' on' : ''}" data-gppick="${x.id}">#${i + 1} ${esc(Gm.PLANTS[x.type].short)} ${Gm.fmtKw(x.kw)}</button>`).join('') : '';
    $('pick').hidden = list.length < 2;
  }
  const TABS = () => [['chain', '熱のゆくえ', () => bioChainHtml(vs)], ['dry', '木の水分', () => bioDryHtml(vs)], ['area', vs.imp ? '燃料の費用' : '木を集める', () => bioAreaHtml(vs, getGrid())]];
  function renderBand() {
    const T = TABS();
    $('tabs').innerHTML = T.map(([k, n]) => `<button type="button" role="tab" data-gptab="${k}" class="${S.tab === k ? 'on' : ''}" aria-selected="${S.tab === k}">${n}</button>`).join('');
    $('pane').innerHTML = T.find(([k]) => k === S.tab)[2]();
  }
  function renderRun() {
    $('run').innerHTML = bioRunHtml(vs);
    $('units').innerHTML = unitButtons(BIO_UNITS_Q);
  }
  const sceneKey = () => `${S.id}|${vs.night}|${vs.running}`;
  function sceneClass() {
    $('svg').setAttribute('class', ['gp-sc', 'gp-inside', vs.running ? 'gp-run' : 'gp-stop', vs.night >= 1 ? 'gp-lit' : ''].filter(Boolean).join(' '));
    $('hint').textContent = `横に動かせます。部品を押すと説明。赤＝蒸気・青＝水・茶＝木と砂。${vs.running ? '' : `いまは${vs.label}なので、流れは止まっている。`}`;
  }
  function renderScene() {
    $('svg').innerHTML = bioSceneSvg(vs, S.sel);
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
    const x = bioPartInfo(vs, k);
    if (!x) return;
    if (S.sel === k && $('sheet').classList.contains('on')) return closeSheet();
    S.sel = k;
    markSel();
    $('sheet').innerHTML = `<h3>${esc(x.t)}<button type="button" class="gp-x" data-gpx aria-label="閉じる">×</button></h3><p>${esc(x.d)}</p>
      ${x.v.length ? `<dl>${x.v.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}${unitButtons(x.u)}`;
    $('sheet').classList.add('on');
  }
  function renderAll() {
    if (!calc()) return closeBioView();
    renderHead();
    renderBand();
    renderScene();
    renderRun();
  }
  function tick() {
    if (!active || active.ov !== ov || !ov.isConnected) return;
    if (!calc()) return closeBioView();
    renderHead();
    renderRun();
    if (sceneKey() !== S.key) renderScene();
    else sceneClass();
  }
  ov.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-gpclose]')) return closeBioView();
    if (t.closest('[data-gpx]')) return closeSheet();
    const ug = t.closest('[data-unitgo]');
    if (ug) {
      closeBioView();
      return onGoUnit?.(ug.dataset.unitgo);
    }
    const pk = t.closest('[data-gppick]');
    if (pk) {
      const np = find(pk.dataset.gppick);
      if (!np) return;
      if (!Gm.isBio(np)) {
        closeBioView();
        return onSwitchPlant?.(np.id);
      }
      Object.assign(S, { id: np.id, sel: null });
      $('sheet').classList.remove('on');
      return renderAll();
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
    if (e.key === 'Escape') closeBioView();
  };
  document.addEventListener('keydown', onKey);
  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((es) => es.forEach((en) => $('svg')?.classList.toggle('gp-paused', !en.isIntersecting)));
    io.observe($('scene'));
  }
  active = { ov, onClose, onKey, io, timer: setInterval(tick, 3000) };
  renderAll();
  return true;
}
