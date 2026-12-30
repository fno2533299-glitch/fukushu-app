// 1.72.0 発電所を見る（地熱）：景色・T-s 線図・気水分離器の温度と出力・蒸気の減りと補充井
// 入口は gridplant.js の openPlantView（動的 import）。計算は gridgeo.js・gridmod.js（見せるだけ）。値の出典は 試作/地熱発電_内容決め.md
import * as Gm from './grid.js';
import { SAT_LIQ, SAT_VAP } from './gridplantts.js';
import { info } from './help.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const num = (x) => Math.round(x).toLocaleString('ja-JP');
export const GEO_UNITS = ['generation-U10', 'denken3-denryoku-U04', 'denken2-denryoku-U04'];
const UN5 = 'generation-U05';

// ---- いまの値 ----
export function geoViewState(g, lc, p) {
  const t = g.t, out = Math.max(0, g.last?.plants?.[p.id] || 0), h = ((t % 24) + 24) % 24, F = Gm.geoFlow(p.site, p.gm, p.gT);
  const used = Gm.geoUsed(g.plants, p.site), use = Gm.geoUse(p), stm = Gm.geoSteam(p);
  return {
    p, t, out, F, used, use, stm, x: p.kw > 0 ? out / p.kw : 0, s: Gm.geoSite(p.site), M: Gm.GEO_MODES[p.gm], dry: p.gm === 'dry', dbl: p.gm === 'double',
    wells: Gm.geoWells(p), decay: Gm.geoDecay(p, used), cap: p.kw * stm, drilling: Gm.geoDrilling(p, t),
    running: Gm.plantReady(p, t) && out > 1e-6, label: Gm.plantStatus(g, lc, p).label, siteName: Gm.nodeOf(g, p.site)?.name || p.site, era: g.era || 1,
    night: h >= 18 || h <= 5 ? 1 : h === 17 || h === 6 ? 0.5 : 0,
  };
}
// この発電所の分の流量（地点の流体 × 使う割合 × 蒸気の残り）t/h
const mine = (vs, v) => v * vs.use * vs.stm;

// ============================ 景色（900 × 300） ============================
const W = 900;
const R = (x, y, w, h, f, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${e}/>`;
const L = (x, y, t, s = 11) => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" fill="#fff" stroke="#223" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${t}</text>`;
const P = (d, c, w = 6) => `<path class="gp-pipe" d="${d}" stroke="${c}" stroke-width="${w}"/><path class="gp-flow" d="${d}" stroke="#fff" opacity=".8"/>`;
const EDGE = 'stroke="#55606a" stroke-width="2"';
const COL = { mix: '#c0476f', st: '#e0563f', wt: '#3f8fd6', hot: '#e08a3c' };
const SKY = { 0: ['#8ec5ea', '#e4f1f8'], 0.5: ['#e9946a', '#f6d7ae'], 1: ['#0f1a33', '#2c3c60'] };
export function geoSceneSvg(vs, sel = null) {
  const n = vs.night >= 1, [a, b] = SKY[vs.night], GY = 176;
  const pt = (k, s, x, y, w, h) => `<g class="gp-hit${sel === k ? ' sel' : ''}" data-k="${k}">${s}<rect class="gp-hl" x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/></g>`;
  let s = `<defs><linearGradient id="gesky" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="gestl" x2="0" y2="1"><stop offset="0" stop-color="#8d98a3"/><stop offset=".4" stop-color="#e3e9ee"/><stop offset="1" stop-color="#77828d"/></linearGradient><linearGradient id="gegnd" x2="0" y2="1"><stop offset="0" stop-color="${n ? '#5a5146' : '#a08c70'}"/><stop offset="1" stop-color="${n ? '#5a3a34' : '#a8604a'}"/></linearGradient></defs>`;
  s += R(0, 0, W, 300, 'url(#gesky)');
  if (n) s += [[330, 22], [398, 46], [610, 20], [700, 40], [868, 28], [18, 30]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1" fill="#fff" opacity=".8"/>`).join('');
  s += `<path d="M0 150L70 84L130 118L210 46L300 122L390 88L520 140L660 100L780 138L900 96V200H0z" fill="${n ? '#22352e' : '#8fae83'}"/>` + R(0, GY, W, 124, 'url(#gegnd)') + R(0, GY, W, 4, n ? '#4c5a40' : '#7d9a62');
  // 地下の貯留層（帽岩の下の熱い蒸気と熱水）
  s += `<path d="M0 238Q200 222 420 236T900 230V244Q640 250 420 248T0 250z" fill="${n ? '#4a423b' : '#7f705c'}"/>`;
  s += pt('res', `<path d="M0 252Q220 246 420 252T900 246V300H0z" fill="${vs.dry ? '#d98a8f' : '#cf5a4a'}" opacity=".85"/>${[40, 120, 230, 330, 430, 540, 650, 860].map((x, i) => `<circle cx="${x}" cy="${268 + (i % 3) * 9}" r="${2 + (i % 2)}" fill="#fff" opacity=".45"/>`).join('')}`, 2, 250, 896, 48) + L(330, 288, `地下の貯留層（${vs.dry ? '蒸気' : '蒸気と熱水'}）`);
  // 生産井
  s += pt('well', `${[44, 72].map((x) => `${P(`M${x} 270V${GY - 14}`, COL.mix, 5)}${R(x - 6, GY - 18, 12, 18, '#6f7d88', EDGE)}<path d="M${x - 9} ${GY - 10}H${x + 9}" stroke="#c0392b" stroke-width="3"/>`).join('')}`, 32, 150, 52, 116) + L(58, 118, '生産井');
  if (vs.dry) s += P(`M44 ${GY - 20}V126H72V${GY - 20}M72 126H380V120`, COL.st);
  else {
    s += P(`M44 ${GY - 20}V128H72V${GY - 20}M72 128H128`, COL.mix);
    // 気水分離器
    s += pt('sep', `<rect x="128" y="92" width="38" height="84" rx="17" fill="url(#gestl)" ${EDGE}/>${R(130, 146, 34, 22, COL.hot, 'opacity=".75"')}`, 124, 88, 46, 90) + L(147, 192, '気水分離器', 10);
    s += P('M147 92V72H392V118', COL.st);
    if (vs.dbl) {
      s += P('M166 160H214', COL.hot, 5) + pt('flash', `<rect x="214" y="110" width="50" height="66" rx="17" fill="url(#gestl)" ${EDGE}/>${R(217, 148, 44, 20, COL.hot, 'opacity=".6"')}`, 210, 106, 58, 72) + L(239, 192, 'フラッシャー', 10);
      s += P('M239 110V96H424V112', '#f0a08f', 5) + P('M264 160H290V270', COL.hot, 5);
    } else s += P(`M166 160H290V270`, COL.hot, 5);
    s += pt('inj', `${R(283, GY - 18, 14, 18, '#6f7d88', EDGE)}<path d="M290 ${GY + 4}V270" stroke="${COL.hot}" stroke-width="7" opacity=".35"/>`, 278, 154, 24, 112) + L(290, 216, '還元井');
  }
  // 建屋：タービン・発電機・復水器
  s += R(352, 82, 210, 96, '#d9d6cd', 'stroke="#8f8b80"') + R(348, 74, 218, 10, '#7d97a8') + R(360, 90, 194, 86, '#eef1f3') + L(500, 68, 'タービン建屋');
  s += P(vs.dry ? 'M352 120H384' : 'M392 74V118', COL.st);
  s += R(384, 121, 150, 5, '#5b6670');
  s += pt('st', `<path d="M382 114L442 98V150L382 134z" fill="url(#gestl)" ${EDGE}/>${[396, 410, 424].map((x) => `<path d="M${x} ${111 - (x - 382) / 5}V${137 + (x - 382) / 5}" stroke="${COL.st}" stroke-width="3"/>`).join('')}`, 378, 94, 68, 60) + L(396, 166, '蒸気タービン', 10);
  s += pt('gen', `${R(470, 104, 56, 40, '#4d7f6a', 'rx="6" stroke="#2f5445" stroke-width="2"')}${R(476, 110, 44, 5, '#7fb39c')}${R(476, 120, 44, 5, '#7fb39c')}`, 466, 100, 64, 48) + L(498, 160, '発電機', 10);
  s += P('M438 148V190H576V166', '#b98ad0', 5) + pt('cond', `<rect x="572" y="112" width="44" height="64" rx="8" fill="#c9d6df" ${EDGE}/>${[128, 142, 156].map((y) => `<path d="M580 ${y}h28" stroke="${COL.wt}" stroke-width="3" stroke-dasharray="3 3"/>`).join('')}`, 568, 108, 52, 72) + L(594, 104, '復水器');
  // 冷却塔（湯気）
  s += P('M616 164H672', COL.hot, 5) + P('M672 136H616', COL.wt, 5);
  s += pt('tower', `<path d="M672 176L680 112H758L766 176z" fill="#b7a68c" stroke="#7c6e58" stroke-width="2"/>${[700, 738].map((x) => R(x - 14, 100, 28, 13, '#8f8068', 'stroke="#6b5f4b"')).join('')}${vs.running ? [700, 738].map((x) => `<g fill="#fff" opacity="${n ? 0.35 : 0.8}"><circle cx="${x}" cy="88" r="10"/><circle cx="${x + 8}" cy="70" r="14"/><circle cx="${x + 20}" cy="48" r="17"/></g>`).join('') : ''}`, 668, 98, 102, 80) + L(719, 192, '冷却塔');
  s += '<path d="M526 124H545V62H800V120" fill="none" stroke="#8a5a2b" stroke-width="3"/>' + pt('tr', R(782, 136, 40, 40, '#6f7d88', 'rx="3" stroke="#46525c"') + [787, 795, 803, 811].map((x) => R(x, 142, 3, 28, '#94a2ad')).join('') + [788, 800, 812].map((x) => R(x, 122, 4, 15, '#a4552f')).join(''), 778, 118, 48, 60) + L(802, 192, '主変圧器');
  s += `<g stroke="${n ? '#8b98a3' : '#5d6871'}" stroke-width="2.4" fill="none" pointer-events="none"><path d="M846 176L860 34L874 176M849 146L871 118M871 146L849 118M852 114L868 88M868 114L852 88M840 58H880M836 82H884"/></g>`;
  return s;
}

// ============================ 部品の説明 ============================
export function geoPartInfo(vs, k) {
  const { F, p } = vs, T = {
    res: { t: '地下の貯留層', d: `マグマの熱で温まった${vs.dry ? '蒸気' : '蒸気と熱水'}が、水を通しにくい岩（帽岩）の下にたまっている。雨水が長い時間をかけてしみこんで補われるが、取り出すほうが速いと、圧力が下がって蒸気が減る。`, v: [['流体 1 kg のエネルギー', `${num(F.h)} kJ`]] },
    well: { t: '生産井', d: '深さ 1〜3 km くらいの井戸。燃料を燃やすボイラの代わりで、ここから蒸気が自分の圧力で噴き出す。', v: [['本数', `${vs.wells} 本${p.wellsAdd ? `（掘り足した補充井 ${p.wellsAdd} 本）` : ''}`], ['いまの蒸気', pct(vs.stm)]] },
    sep: { t: '気水分離器', d: '井戸から出た蒸気と熱水を、ぐるぐる回して分ける。熱水がタービンに入ると羽根を傷めるので、蒸気だけを送る。', v: [['温度・圧力', `${F.T1} ℃・${F.P1.toFixed(2)} MPa`], ['蒸気', `${num(mine(vs, F.steam))} t/h`], ['熱水', `${num(mine(vs, F.m - F.steam))} t/h`]] },
    flash: { t: 'フラッシャー', d: '分けた熱水の圧力を下げて、もう一度沸騰させる（減圧沸騰）。出てきた低圧の蒸気を、タービンの途中から入れる。', v: vs.dbl ? [['温度・圧力', `${F.T2.toFixed(0)} ℃・${F.P2.toFixed(2)} MPa`], ['2 回目の蒸気', `${num(mine(vs, F.steam2))} t/h`]] : [] },
    inj: { t: '還元井', d: '残った熱水を地下へ戻す井戸。川に流さず、貯留層の圧力も保つ。熱水が冷えすぎると、溶けていたシリカが析出して井戸や配管が詰まる。', v: vs.dry ? [] : [['戻す熱水', `${num(mine(vs, F.water))} t/h・${F.back.toFixed(0)} ℃`], ['シリカが析出し始める', `約 ${F.scaleT.toFixed(0)} ℃`]] },
    st: { t: '蒸気タービン', d: '火力の蒸気は 500 ℃ を超えるが、地熱は 200 ℃ より低い飽和蒸気。膨張するとすぐ湿るので、水滴の分だけ効率が下がる（乾き度が 1% 下がると、約 1%）。', v: [['入口', `${F.T1} ℃（飽和蒸気）`], ['出口の乾き度', pct(F.xo, 0)], ['蒸気 1 kg の仕事', `${num(F.w)} kJ`]], u: [UN5, ...GEO_UNITS] },
    gen: { t: '発電機', d: 'タービンの力を電気に変える。昼も夜も同じ出力で動かす。', v: [['いまの出力', Gm.fmtKw(vs.out)]] },
    cond: { t: '復水器', d: '蒸気に冷たい水を直接かけて、水に戻す（直接接触式）。出口の圧力が大気圧よりずっと低くなり、同じ蒸気から多くの仕事を取り出せる。', v: [['温度・圧力', `${F.Tc} ℃・${(Gm.geoSat(F.Tc).P * 1000).toFixed(1)} kPa`]] },
    tower: { t: '冷却塔', d: '山の中には海がないので、温まった水を空気で冷やして使い回す。水はもとの蒸気からできるので、外から足さなくてよい。白く見えるのは湯気。' },
    tr: { t: '主変圧器', d: '発電機の電圧を、送電線の電圧まで上げる。地熱の地点は山の中なので、町まで長い送電線がいる。' },
  };
  return T[k] ? { v: [], u: GEO_UNITS, ...T[k] } : null;
}

// ============================ 上の帯 ============================
export function geoTsHtml(vs) {
  const { F } = vs, X = (s) => 34 + (s / 9) * 300, Y = (t) => 186 - (t / 385) * 176, sat = Gm.geoSat;
  const pl = (a) => a.map(([s, t], i) => `${i ? 'L' : 'M'}${X(s).toFixed(1)} ${Y(t).toFixed(1)}`).join('');
  const mix = (T, h) => { const q = sat(T), x = Math.max(0, Math.min(1, (h - q.hf) / (q.hg - q.hf))); return q.sf + x * (q.sg - q.sf); };
  const isoH = (T0, T1, h) => Array.from({ length: 11 }, (_, i) => { const T = T0 + ((T1 - T0) * i) / 10; return [mix(T, h), T]; });
  let s = [0, 100, 200, 300].map((t) => `<path d="M34 ${Y(t)}H334" class="gp-grid"/><text x="31" y="${Y(t) + 3}" text-anchor="end" class="gp-ax">${t}</text>`).join('');
  s += '<text x="2" y="8" class="gp-ax">温度 T ℃</text><text x="334" y="200" text-anchor="end" class="gp-ax">エントロピー s →</text>';
  s += `<path d="${pl([...[...SAT_LIQ].sort((a, b) => a[1] - b[1]), ...[...SAT_VAP].sort((a, b) => b[1] - a[1])])}" fill="rgba(140,132,120,.17)" class="gp-dome"/>`;
  const ln = (a, c, e = '') => `<path d="${pl(a)}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round" ${e}/>`, dot = (a, c) => `<circle cx="${X(a[0]).toFixed(1)}" cy="${Y(a[1]).toFixed(1)}" r="3.4" fill="${c}"/>`;
  const lab = (a, t, an = 'start', dx = 5, dy = 0) => `<text x="${X(a[0]) + dx}" y="${Y(a[1]) + dy}" text-anchor="${an}" class="gp-ptl">${t}</text>`;
  const q1 = sat(F.T1), qc = sat(F.Tc), g1 = [q1.sg, F.T1], l1 = [q1.sf, F.T1], out = [qc.sf + F.xo * (qc.sg - qc.sf), F.Tc];
  if (!vs.dry) {
    const T0 = Gm.geoResT(vs.s), a = isoH(T0, F.T1, F.h), f1 = a[a.length - 1];
    s += ln(a, COL.mix) + ln([l1, g1], 'var(--muted)', 'stroke-dasharray="4 3"') + dot(a[0], COL.mix) + dot(f1, COL.mix) + dot(l1, COL.hot) + lab(a[0], '貯留層', 'start', 6, -4) + lab(l1, '熱水', 'end', -6, 4);
  }
  if (vs.dbl) {
    const q2 = sat(F.T2), a = isoH(F.T1, F.T2, q1.hf), g2 = [q2.sg, F.T2], m = [q2.sf + F.xm * (q2.sg - q2.sf), F.T2], x = [q2.sf + F.xa * (q2.sg - q2.sf), F.T2];
    s += ln(a, COL.hot) + ln([[q2.sf, F.T2], g2], 'var(--muted)', 'stroke-dasharray="4 3"') + ln([g1, x], COL.st) + ln([x, m, out], COL.st) + ln([g2, m], '#f0a08f') + dot(g2, '#f0a08f') + lab(g2, '2 回目の蒸気', 'end', 0, -6);
  } else s += ln([g1, out], COL.st);
  s += ln([out, [qc.sf, F.Tc]], COL.wt) + dot(g1, COL.st) + dot(out, COL.st) + lab(g1, `蒸気 ${F.T1} ℃`, 'end', 30, -7) + lab([(out[0] + qc.sf) / 2, F.Tc], `復水器 ${F.Tc} ℃`, 'middle', 0, 13);
  const txt = vs.dry ? '井戸の蒸気がそのままタービンに入り、膨張して（赤）、復水器で水に戻る（青）。' : `貯留層の熱水が、圧力の下がった所で沸騰して蒸気と熱水になる（紫）。気水分離器で分け、蒸気だけがタービンで膨張する（赤）。${vs.dbl ? '熱水はもう一度圧力を下げて（橙）、2 回目の蒸気を取り出す。' : ''}`;
  return `<svg class="gp-ts" viewBox="0 0 340 204" role="img" aria-label="T-s 線図">${s}</svg><p class="gp-note">${txt}灰色の中は、蒸気と水が混ざっている所。</p>
    <p class="gp-note">地下から出た熱のうち、電気になるのは <b>${pct(F.eta)}</b>。蒸気の温度が低いので、火力（約 40%）よりずっと小さい。そのかわり、燃料はいらない。</p>`;
}
export function geoTempHtml(vs) {
  const { p, F, s: S } = vs, dec = `<p class="gp-note">史実の${esc(vs.siteName)}は、${Gm.GEO_MODES[S.mode].name}${vs.dry ? '' : `・約 ${S.T} ℃`}。</p>`;
  if (vs.dry) return `<p class="gp-big">出力 ＝ 蒸気の量 × 1 kg の仕事 ＝ ${num(F.steam)} t/h ÷ 3600 × ${num(F.w)} kJ × 0.98 ＝ <b>${Gm.fmtKw(F.kw)}</b></p><p class="gp-note">この地点の井戸からは蒸気だけが出るので、気水分離器の温度を選ぶところがない。熱水もほとんど出ないので、シリカの心配も小さい。</p>${dec}`;
  const Ts = Gm.GEO_TEMPS, K = ['single', 'double'], v = Object.fromEntries(K.map((k) => [k, Ts.map((T) => Gm.geoFlow(p.site, k, T).kw)])), mx = Math.max(...v.double, ...v.single) * 1.08;
  const X = (T) => 44 + ((T - Ts[0]) / (Ts[Ts.length - 1] - Ts[0])) * 280, Y = (k) => 150 - (k / mx) * 134, step = mx > 60000 ? 30000 : mx > 30000 ? 10000 : 5000;
  let s = '';
  for (let k = 0; k <= mx; k += step) s += `<path d="M44 ${Y(k)}H324" class="gp-grid"/><text x="41" y="${Y(k) + 3}" text-anchor="end" class="gp-ax">${k / 10000}万</text>`;
  s += Ts.map((T) => `<text x="${X(T)}" y="164" text-anchor="middle" class="gp-ax">${T}</text>`).join('') + '<text x="324" y="178" text-anchor="end" class="gp-ax">気水分離器の温度 ℃</text><text x="2" y="8" class="gp-ax">地点の全部の蒸気で出せる kW</text>';
  for (const k of K) s += `<path d="${v[k].map((y, i) => `${i ? 'L' : 'M'}${X(Ts[i])} ${Y(y).toFixed(1)}`).join('')}" fill="none" stroke="${k === 'single' ? COL.wt : COL.st}" stroke-width="${k === p.gm ? 2.8 : 1.4}"${k === p.gm ? '' : ' stroke-dasharray="4 3"'}/>`;
  s += `<circle cx="${X(F.T1)}" cy="${Y(F.kw)}" r="4.5" fill="${vs.dbl ? COL.st : COL.wt}" stroke="#fff" stroke-width="1.5"/>`;
  return `<svg class="gp-ts" viewBox="0 0 340 182" role="img" aria-label="気水分離器の温度と出力">${s}</svg><p class="gp-note">青＝シングルフラッシュ、赤＝ダブルフラッシュ。丸が、この発電所。</p>
    <p class="gp-big">出力 ＝ 蒸気の量 × 1 kg の仕事</p>
    <p class="gp-note">温度を下げると、熱水から出る蒸気は増えるが、1 kg の仕事は減る。上げると逆になる。だから、途中に山ができる。いまは ${F.T1} ℃ で、蒸気 ${num(F.steam + (F.steam2 || 0))} t/h × ${num(F.w)} kJ。</p>
    <p class="gp-note">戻す熱水は ${F.back.toFixed(0)} ℃。シリカは約 ${F.scaleT.toFixed(0)} ℃ から析出する${F.over > 0.5 ? `ので、${F.over.toFixed(0)} ℃ 下回っている。その分、井戸が詰まって蒸気の減りが速い` : 'ので、析出しにくい'}。</p>${dec}`;
}
export function geoWellHtml(vs, q, payHtml = null) {
  const { p, stm, decay: d, wells: n } = vs, row = (nm, v, col) => `<div class="gp-crow"><span>${nm}</span><span class="gp-cbar"><i style="width:${(v * 100).toFixed(1)}%;background:${col}"></i></span><b>${pct(v)}</b></div>`;
  // このまま掘らないとき（10 年先まで）
  const X = (y) => 36 + y * 29.6, Y = (v) => 120 - v * 106, pts = Array.from({ length: 11 }, (_, y) => `${y ? 'L' : 'M'}${X(y).toFixed(1)} ${Y(Math.max(Gm.GEO_FLOOR, stm * Math.pow(1 - d.all, y))).toFixed(1)}`).join('');
  const g = `<svg class="gp-ts" viewBox="0 0 340 148" role="img" aria-label="井戸を掘り足さないときの蒸気">${[0, 0.5, 1].map((v) => `<path d="M36 ${Y(v)}H332" class="gp-grid"/><text x="33" y="${Y(v) + 3}" text-anchor="end" class="gp-ax">${v * 100}%</text>`).join('')}${[0, 5, 10].map((y) => `<text x="${X(y)}" y="133" text-anchor="${y === 10 ? 'end' : 'middle'}" class="gp-ax">${y ? `${y} 年後` : 'いま'}</text>`).join('')}<path d="${pts}" fill="none" stroke="${COL.mix}" stroke-width="2.4"/><text x="36" y="146" class="gp-ax">補充井を掘らないとき</text></svg>`;
  let act = '';
  if (vs.drilling) act = `<div class="gp-swapbox"><div class="gp-swaphead"><b>補充井を掘っている</b><small>あと ${Math.max(1, Math.ceil(p.drillAt - vs.t))} 時間</small></div><p class="gp-note">掘っている間も、ほかの井戸で発電を続ける。</p></div>`;
  else if (q?.ok) act = `<div class="gp-swapbox"><div class="gp-swaphead"><b>補充井を 1 本掘る</b><small>約 ${Math.round(q.hours / 24)} 日</small></div><p class="gp-note">生産井 ${n} 本のうちの 1 本分で、蒸気が ${pct(q.gain)} 戻る（出せる上限 ${Gm.fmtKw(p.kw * stm)} → ${Gm.fmtKw(p.kw * (stm + q.gain))}）。</p>${payHtml ? payHtml(q) : ''}</div>`;
  else if (q?.why) act = `<p class="gp-note">補充井：${esc(q.why)}</p>`;
  return `${row('井戸の蒸気', stm, COL.mix)}<p class="gp-note">出せる上限は <b>${Gm.fmtKw(vs.cap)}</b>（定格 ${Gm.fmtKw(p.kw)}）。いまの減り方は 1 年に約 <b>${pct(d.all)}</b>：圧力の低下 ${pct(d.well)}${vs.dry ? '' : ` ＋ シリカの析出 ${pct(d.scale)}`}。この地点の蒸気の ${pct(Math.min(1, vs.used), 0)} を使っていて、多く使うほど速く減る。</p>${act}${g}
    <p class="gp-note">史実の例：福島の柳津西山は 1995 年に 6.5 万 kW で始まったが、蒸気が減り、2017 年に 3 万 kW になった。実物の地熱発電所も、2〜3 年に 1 本くらい補充井を掘って出力を保っている。</p>`;
}
export function geoRunHtml(vs) {
  return `<p><b>燃料</b>：いらない。CO₂ もほとんど出ない。費用は、建設費と、井戸を掘り足す費用。</p>
    <p><b>出力</b>：天気にも時刻にも左右されない。いま ${Gm.fmtKw(vs.out)}（上限の ${pct(vs.cap > 0 ? vs.out / vs.cap : 0, 0)}）。井戸を急に絞ると傷むので、需要に合わせた上げ下げには使わず、いつも同じ出力で動かす。</p>
    <p><b>周波数</b>：回転する発電機なので、慣性はある。周波数の調整は、ほかの発電所にまかせる。</p>
    <p><b>バイナリー発電</b>：蒸気にならない 100 ℃ 前後の熱水でも、沸点の低い液体（ペンタンなど）を沸かしてタービンを回せる。八丁原では 2006 年に 2,000 kW が加わった。</p>`;
}

// ============================ 画面 ============================
let active = null;
export function closeGeoView() {
  if (!active) return;
  const a = active;
  active = null;
  clearInterval(a.timer);
  a.io?.disconnect();
  document.removeEventListener('keydown', a.onKey);
  a.ov.remove();
  a.onClose?.();
}
export function openGeoView({ getGrid, getLc, plantId, unitButtons = () => '', onGoUnit = null, onClose = null, onSwitchPlant = null, payWellHtml = null, onPayWell = null } = {}) {
  closeGeoView();
  const find = (id) => (getGrid().plants || []).find((x) => x.id === id);
  if (!Gm.isGeo(find(plantId))) return false;
  const S = { id: plantId, tab: 'ts', sel: null, key: '', band: '' };
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gplant ggeov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', '発電所を見る');
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head"><button class="back gm-back" type="button" data-gpclose>‹ 戻る</button><div class="gm-title"><b>発電所を見る${info('geo')}</b><small data-gp="sub"></small></div></header>
    <div class="gm-body gp-body" data-gp="body">
      <div class="gp-chips" data-gp="chips"></div>
      <div class="gp-pick" data-gp="pick"></div>
      <div class="gp-band"><div class="gm-tabs" role="tablist" data-gp="tabs"></div><div class="gm-pane gp-pane" data-gp="pane"></div></div>
      <div class="gp-scene" data-gp="scene"><svg class="gp-sc" data-gp="svg" viewBox="0 0 ${W} 300" style="width:${W}px" role="img" aria-label="地熱発電所の景色"></svg></div>
      <p class="gp-hint" data-gp="hint"></p>
      <details class="gp-sec" open><summary>数字で見る運転 <small>燃料・出力・周波数</small></summary><div data-gp="run"></div></details>
      <div class="gm-units" data-gp="units"></div>
    </div>
    <div class="gp-sheet" data-gp="sheet" aria-live="polite"></div>
  </div>`;
  document.body.append(ov);
  const $ = (n) => ov.querySelector(`[data-gp="${n}"]`);
  let vs = null;
  const calc = () => ((vs = find(S.id) ? geoViewState(getGrid(), getLc(), find(S.id)) : null), vs);
  const wellHtml = () => geoWellHtml(vs, Gm.quoteGeoWell(getGrid(), getLc(), S.id), payWellHtml);
  function renderHead() {
    $('sub').textContent = `${vs.siteName}の${vs.M.name} ${Gm.fmtKw(vs.p.kw)} ・ ${Gm.ERAS[vs.era - 1]?.name || ''}`;
    const chip = (a, b) => `<span class="gp-chip">${a} <b>${b}</b></span>`;
    $('chips').innerHTML = [
      vs.running ? '' : `<span class="gp-chip gp-stopc">${esc(vs.label)}</span>`,
      chip('出力', `${Gm.fmtKw(vs.out)}／${Gm.fmtKw(vs.p.kw)}`),
      chip('蒸気', pct(vs.stm, vs.stm > 0.995 ? 0 : 1)),
      chip('生産井', `${vs.wells} 本${vs.drilling ? '（掘削中）' : ''}`),
      vs.dry ? '' : chip('気水分離器', `${vs.F.T1} ℃`),
      chip('燃料費', '0 円/kWh'),
    ].join('');
    const list = (getGrid().plants || []).filter((x) => x.site === vs.p.site && Gm.plantViewable(x)).sort((a, b) => b.kw - a.kw);
    $('pick').innerHTML = list.length > 1 ? list.map((x, i) => `<button type="button" class="btn small${x.id === S.id ? ' on' : ''}" data-gppick="${x.id}">#${i + 1} ${esc(Gm.PLANTS[x.type].short)} ${Gm.fmtKw(x.kw)}</button>`).join('') : '';
    $('pick').hidden = list.length < 2;
  }
  const TABS = [['ts', 'T-s 線図', () => geoTsHtml(vs)], ['temp', '温度と出力', () => geoTempHtml(vs)], ['well', '蒸気と補充井', wellHtml]];
  function renderBand(force = true) {
    $('tabs').innerHTML = TABS.map(([k, n]) => `<button type="button" role="tab" data-gptab="${k}" class="${S.tab === k ? 'on' : ''}" aria-selected="${S.tab === k}">${n}</button>`).join('');
    const h = TABS.find(([k]) => k === S.tab)[2]();
    if (force || h !== S.band) $('pane').innerHTML = S.band = h;
  }
  function renderRun() {
    $('run').innerHTML = geoRunHtml(vs);
    $('units').innerHTML = unitButtons(GEO_UNITS);
  }
  const sceneKey = () => `${S.id}|${vs.night}|${vs.running}`;
  function sceneClass() {
    $('svg').setAttribute('class', ['gp-sc', 'gp-inside', vs.running ? 'gp-run' : 'gp-stop', vs.night >= 1 ? 'gp-lit' : ''].filter(Boolean).join(' '));
    $('hint').textContent = `横に動かせます。部品を押すと説明。${vs.dry ? '' : '紫＝蒸気と熱水・橙＝熱水・'}赤＝蒸気・青＝冷たい水。${vs.running ? '' : `いまは${vs.label}なので、流れは止まっている。`}`;
  }
  function renderScene() {
    $('svg').innerHTML = geoSceneSvg(vs, S.sel);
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
    const x = geoPartInfo(vs, k);
    if (!x) return;
    if (S.sel === k && $('sheet').classList.contains('on')) return closeSheet();
    S.sel = k;
    markSel();
    $('sheet').innerHTML = `<h3>${esc(x.t)}<button type="button" class="gp-x" data-gpx aria-label="閉じる">×</button></h3><p>${esc(x.d)}</p>
      ${x.v.length ? `<dl>${x.v.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}${unitButtons(x.u)}`;
    $('sheet').classList.add('on');
  }
  function renderAll() {
    if (!calc()) return closeGeoView();
    renderHead();
    renderBand();
    renderScene();
    renderRun();
  }
  function tick() {
    if (!active || active.ov !== ov || !ov.isConnected) return;
    if (!calc()) return closeGeoView();
    renderHead();
    if (S.tab === 'well') renderBand(false);
    renderRun();
    if (sceneKey() !== S.key) renderScene();
    else sceneClass();
  }
  ov.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-gpclose]')) return closeGeoView();
    if (t.closest('[data-gpx]')) return closeSheet();
    const ug = t.closest('[data-unitgo]');
    if (ug) {
      closeGeoView();
      return onGoUnit?.(ug.dataset.unitgo);
    }
    const pk = t.closest('[data-gppick]');
    if (pk) {
      const np = find(pk.dataset.gppick);
      if (!np) return;
      if (!Gm.isGeo(np)) {
        closeGeoView();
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
    const go = t.closest('[data-gp="pane"] [data-bgo]');
    if (go && onPayWell) return Promise.resolve(onPayWell(S.id, go.dataset.bgo)).then(() => active?.ov === ov && ov.isConnected && renderAll());
    const h = t.closest('.gp-hit');
    if (h) return openPart(h.dataset.k);
  });
  const onKey = (e) => {
    if (e.key === 'Escape') closeGeoView();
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
