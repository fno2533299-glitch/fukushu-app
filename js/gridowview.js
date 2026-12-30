// 1.82.0 発電所を見る（洋上風力）：景色（高さと深さは同じ縮尺）・風と出力・並びと後流・海底ケーブルと損失
// 入口は gridplant.js の openPlantView（動的 import）。計算は gridow.js・gridvre.js（見せるだけ）。値の出典は 試作/洋上風力_内容決め.md
import * as Gm from './grid.js';
import { mwText, owCostBar, owFoundWhy, owLayoutSvg } from './gridowui.js';
import { info } from './help.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
export const OW_UNITS = ['generation-U10', 'denken3-denryoku-U04', 'denken2-denryoku-U04'];
const CABLE_UNITS = ['transmission-1-U03', 'denken3-denryoku-U07', 'denken2-denryoku-U07']; // 地中送電・地中ケーブル

// ---- いまの値 ----
export function owViewState(g, lc, p) {
  const t = g.t, t1 = Math.max(0, t - 1), h = ((t % 24) + 24) % 24, T = Gm.OW_TURBS[p.wt], s = Gm.owSite(p.site), storm = Gm.windStop(g, t1);
  const out = Math.max(0, g.last?.plants?.[p.id] || 0), v80 = Gm.windAt(g, p.site, t1), f = Gm.owNow(g, p, t1);
  return {
    p, t, T, s, out, v80, f, storm: storm || f.storm, typhoon: storm, vHub: Gm.owHubV(p.wt, v80), n: Gm.owCount(p.kw, p.wt), F: Gm.OW_FOUNDS[s.f], Y: Gm.owYearOf(g, p),
    rated: Gm.owRated(p.wt), running: Gm.plantReady(p, t) && f.out > 1e-6 && out > 1e-6, cut: g.last?.curtail?.[p.id] || 0, label: Gm.plantStatus(g, lc, p).label, far: s.L >= Gm.OW_SUB_KM,
    siteName: Gm.nodeOf(g, p.site)?.name || p.site, era: g.era || 1, night: h >= 18 || h <= 5 ? 1 : h === 17 || h === 6 ? 0.5 : 0,
  };
}
// 羽根の先の速さ：風速の 8 倍くらい（85 m/s まで）。1 回転の秒数
export const owTurn = (vs) => (Math.PI * vs.T.D) / Math.min(85, 8 * Math.max(3, vs.vHub));

// ============================ 景色（900 × 300。縦は 1 m ＝ 0.6） ============================
const W = 900, SEA = 172, K = 0.6;
const R = (x, y, w, h, f, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${e}/>`;
const L = (x, y, t, s = 11) => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" fill="#fff" stroke="#223" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${t}</text>`;
const P = (d, c, w = 4) => `<path class="gp-pipe" d="${d}" stroke="${c}" stroke-width="${w}"/><path class="gp-flow" d="${d}" stroke="#fff" opacity=".8"/>`;
const SKY = { 0: ['#8ec5ea', '#e4f1f8'], 0.5: ['#e9946a', '#f6d7ae'], 1: ['#0f1a33', '#2c3c60'] };
const XS = [120, 310, 500], CAB = '#f0b429';
export function owSceneSvg(vs, sel = null) {
  const n = vs.night >= 1, [a, b] = SKY[vs.night], { T, s: S } = vs, bed = SEA + Math.max(9, S.d * K), hubY = SEA - T.hub * K, r = (T.D / 2) * K, steel = n ? '#aeb9c4' : '#f4f6f8', ed = n ? '#5f6b77' : '#8b97a3', fc = '#d9a514';
  const pt = (k, x, bx) => `<g class="gp-hit${sel === k ? ' sel' : ''}" data-k="${k}">${x}<rect class="gp-hl" x="${bx[0].toFixed(1)}" y="${bx[1].toFixed(1)}" width="${bx[2].toFixed(1)}" height="${bx[3].toFixed(1)}" rx="5"/></g>`;
  let s = `<defs><linearGradient id="owsky" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="owsea" x2="0" y2="1"><stop offset="0" stop-color="${n ? '#1d4567' : '#4f9fcf'}"/><stop offset="1" stop-color="${n ? '#0d2338' : '#1f5f8f'}"/></linearGradient></defs>`;
  s += R(0, 0, W, 300, 'url(#owsky)');
  if (n) s += [[30, 22], [215, 34], [408, 18], [610, 26], [700, 52], [868, 28]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1" fill="#fff" opacity=".8"/>`).join('');
  s += R(0, SEA, 780, 128, 'url(#owsea)');
  const soil = n ? '#4b4032' : '#a88f68', land = n ? '#2f4433' : '#86a96f';
  s += `<path d="M0 ${bed}H600Q690 ${bed} 730 ${SEA - 2}L760 160H900V300H0z" fill="${soil}"/><path d="M724 ${SEA}L760 158H900V168H764z" fill="${land}"/>`;
  s += `<path class="gp-wave" d="M0 ${SEA}${Array.from({ length: 26 }, (_, i) => `q7 ${i % 2 ? 3 : -3} 14 0t14 0`).join('')}" fill="none" stroke="#fff" stroke-width="1.6" opacity=".55"/>`;
  // 風
  s += pt('wind', `<g stroke="${n ? '#b9cbe0' : '#fff'}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".9"><path d="M8 40h34m-7-5l7 5l-7 5"/><path d="M8 74h26m-7-5l7 5l-7 5"/><path d="M8 108h18m-6-4l6 4l-6 4"/></g>`, [2, 26, 46, 94]) + L(26, 132, '風', 10);
  // 風車の間のケーブルと、岸へ送るケーブル
  const cy = bed + 7, x1 = vs.far ? 610 : XS[2];
  s += pt('array', P(`M${XS[0]} ${cy}H${x1}`, CAB, 3.4), [XS[0] + 30, cy - 7, XS[2] - XS[0] - 60, 14]);
  s += pt('cable', P(`M${x1} ${cy}Q690 ${cy} 742 ${SEA + 6}L772 168H800`, '#e0563f', 5), [vs.far ? 632 : 560, Math.min(cy, SEA) - 2, vs.far ? 128 : 200, Math.abs(cy - SEA) + 22]);
  // 基礎
  XS.forEach((x, i) => {
    const mid = i === 1;
    let f = '';
    const w = Math.max(3.4, T.D * 0.026);
    if (S.f === 'float') {
      f = `<path d="M${x - 26} ${SEA + 4}V${SEA + 22}M${x + 26} ${SEA + 4}V${SEA + 22}M${x} ${SEA - 2}V${SEA + 22}M${x - 30} ${SEA + 20}H${x + 30}" stroke="${fc}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M${x - 30} ${SEA + 22}Q${x - 44} ${bed - 14} ${x - 78} ${bed}M${x + 30} ${SEA + 22}Q${x + 44} ${bed - 14} ${x + 78} ${bed}" stroke="${n ? '#8794a1' : '#38434d'}" stroke-width="1.8" stroke-dasharray="4 2" fill="none"/>${R(x - 82, bed - 3, 9, 6, '#4a545e')}${R(x + 73, bed - 3, 9, 6, '#4a545e')}<path d="M${x} ${SEA + 24}Q${x + 16} ${bed - 30} ${x + 4} ${bed + 7}" stroke="${CAB}" stroke-width="2.4" fill="none"/>`;
    } else if (S.f === 'jacket') {
      const h = bed - SEA + 12;
      f = `<path d="M${x - 9} ${SEA - 12}L${x - 16} ${bed}V${bed + 24}M${x + 9} ${SEA - 12}L${x + 16} ${bed}V${bed + 24}M${x - 9} ${SEA - 12}H${x + 9}M${x - 10} ${SEA - 8}L${x + 15} ${SEA - 12 + h * 0.9}M${x + 10} ${SEA - 8}L${x - 15} ${SEA - 12 + h * 0.9}" stroke="${fc}" stroke-width="3" fill="none"/>`;
    } else if (S.f === 'grav') {
      f = `<path d="M${x - w} ${SEA - 10}H${x + w}L${x + w + 3} ${bed - 5}H${x + 22}V${bed + 2}H${x - 22}V${bed - 5}H${x - w - 3}z" fill="#c9cdd0" stroke="#7d858c" stroke-width="1.4"/>`;
    } else f = R(x - w, SEA - 10, w * 2, bed - SEA + 40, fc, 'stroke="#8d6a08" stroke-width="1"');
    s += mid ? pt('found', f, [x - (S.f === 'float' ? 84 : 26), SEA - 12, S.f === 'float' ? 168 : 52, Math.min(296, S.f === 'float' ? bed + 6 : bed + 32) - SEA + 12]) : f;
  });
  // 塔・ナセル・羽根
  const turn = owTurn(vs).toFixed(2), bl = `M0 0C${(r * 0.05).toFixed(1)} ${(-r * 0.2).toFixed(1)} ${(r * 0.06).toFixed(1)} ${(-r * 0.3).toFixed(1)} 0 ${(-r).toFixed(1)}C${(-r * 0.045).toFixed(1)} ${(-r * 0.4).toFixed(1)} ${(-r * 0.04).toFixed(1)} ${(-r * 0.2).toFixed(1)} 0 0z`;
  XS.forEach((x, i) => {
    const mid = i === 1, w0 = Math.max(2.6, T.D * 0.018), tw = `<path d="M${x - w0} ${SEA - 9}L${(x - w0 * 0.55).toFixed(1)} ${hubY}H${(x + w0 * 0.55).toFixed(1)}L${x + w0} ${SEA - 9}z" fill="${steel}" stroke="${ed}" stroke-width="1"/>`;
    const na = `<rect x="${(x - w0 * 1.3).toFixed(1)}" y="${(hubY - w0 * 1.1).toFixed(1)}" width="${(w0 * 2.6).toFixed(1)}" height="${(w0 * 2.2).toFixed(1)}" rx="2" fill="${steel}" stroke="${ed}"/>`;
    const ro = `<g transform="translate(${x} ${hubY.toFixed(1)}) rotate(${i * 37})"><g class="gow-rot" style="animation-duration:${turn}s">${[0, 120, 240].map((d) => `<path d="${bl}" transform="rotate(${d})" fill="${steel}" stroke="${ed}" stroke-width=".8"/>`).join('')}</g><circle r="${(w0 * 0.9).toFixed(1)}" fill="${ed}"/></g>`;
    s += mid ? pt('tower', tw, [x - 9, hubY + 12, 18, SEA - 12 - hubY - 12]) + pt('blade', ro, [x - r, hubY - r, r * 2, r * 0.72]) + pt('nac', na, [x - 11, hubY - 11, 22, 22]) : tw + ro + na;
  });
  if (vs.far) {
    s += pt('sub', `<path d="M590 ${SEA - 2}V${SEA + 18}M630 ${SEA - 2}V${SEA + 18}M586 ${SEA + 17}H634" stroke="${fc}" stroke-width="7" stroke-linecap="round"/>${R(582, SEA - 38, 56, 34, '#6f7d88', 'rx="3" stroke="#46525c"')}${[590, 602, 614, 626].map((x) => R(x, SEA - 32, 4, 22, '#94a2ad')).join('')}<path d="M586 ${SEA + 20}Q576 ${bed - 12} 556 ${bed}M634 ${SEA + 20}Q644 ${bed - 12} 660 ${bed - 1}" stroke="${n ? '#8794a1' : '#38434d'}" stroke-width="1.8" stroke-dasharray="4 2" fill="none"/><path d="M610 ${SEA + 20}V${cy}" stroke="#e0563f" stroke-width="3"/>`, [578, SEA - 42, 64, 66]) + L(610, SEA - 46, '洋上変電所', 10);
  }
  s += pt('land', R(800, 128, 44, 34, '#6f7d88', 'rx="3" stroke="#46525c"') + [806, 815, 824, 833].map((x) => R(x, 134, 4, 22, '#94a2ad')).join('') + [808, 820, 832].map((x) => R(x, 114, 4, 15, '#a4552f')).join(''), [796, 110, 52, 56]) + L(820, 182, '陸の変電所', 10);
  s += `<g stroke="${n ? '#8b98a3' : '#5d6871'}" stroke-width="2.2" fill="none" pointer-events="none"><path d="M862 160L874 46L886 160M865 134L882 112M882 134L866 112M856 66H892M853 86H895"/></g><path d="M842 118Q858 96 874 86" stroke="#8a5a2b" stroke-width="2" fill="none"/>`;
  s += `<g pointer-events="none" stroke="#fff" stroke-width="1.2"><path d="M${XS[1] + 34} ${SEA + 1}V${bed}m-3 0h6"/></g>` + L(XS[1] + 34 + 30, Math.max(SEA + 16, (SEA + bed) / 2 + 4), `約 ${S.d} m`, 10) + L(XS[0], Math.min(292, bed + 30), vs.F.name, 11);
  return s;
}

// ============================ 部品の説明 ============================
export function owPartInfo(vs, k) {
  const { T, p, s: S, F } = vs, turn = owTurn(vs), T0 = {
    wind: { t: '海の上の風', d: '陸と違って山や建物がないので、風が強くて乱れが少ない。海面の近くほど波との摩擦で弱く、高いほど強い（高さの 0.11 乗に比例。陸では約 1/7 乗）。', v: [['高さ 80 m', `${vs.v80.toFixed(1)} m/s`], [`ハブの高さ ${T.hub} m`, `${vs.vHub.toFixed(1)} m/s`], ['1 年の平均（80 m）', `${S.v} m/s`]] },
    blade: { t: '羽根（ブレード）', d: '飛行機の翼と同じ揚力で回る。取り出せる電力は、羽根が回る円の面積と、風速の 3 乗に比例する。定格より強い風では、羽根の角度（ピッチ）を変えて力を逃がす。', v: [['直径', `${T.D} m`], ['受ける面積', `${Math.round((Math.PI * T.D * T.D) / 4).toLocaleString('ja-JP')} m²`], ['1 回転', vs.running ? `約 ${turn.toFixed(1)} 秒` : '止まっている']] },
    nac: { t: 'ナセル', d: '発電機や、風の向きへ首を振る装置（ヨー）が入った箱。塩分をふくむ空気が入らないように、中の気圧を少し高くするなど、塩害への備えがいる。', v: [['1 基の定格', mwText(T.kw)], ['定格に届く風', `約 ${vs.rated.toFixed(1)} m/s`], ['止める風', `${T.out} m/s`]] },
    tower: { t: 'タワー', d: '海の上なら、道路の幅やトンネルを気にせず、大きな部品を船で運べる。だから、陸よりずっと大きな風車を建てられる。', v: [['ハブの高さ', `${T.hub} m`], ['羽根の先のいちばん高い所', `${Math.round(T.hub + T.D / 2)} m`]] },
    found: { t: `基礎（${F.name}）`, d: `${F.line}。`, v: [['水深', S.dText], ['基礎の数', `${vs.n} 基分`]] },
    array: { t: '風車をつなぐケーブル', d: '風車を数基ずつ数珠つなぎにして、発電した電気を集める。間隔を広げるほど、このケーブルが長くなる。', v: [['となりの風車まで', `${((p.sp * T.D) / 1000).toFixed(2)} km（直径の ${p.sp} 倍）`]], u: CABLE_UNITS },
    sub: { t: '洋上変電所', d: '集めた電気の電圧を、海の上で 66 kV に上げる。電圧を上げると電流が減り、同じケーブルでも損失が小さくなる。福島沖の実証では、22 kV を 66 kV に上げる変電所を、世界で初めて海に浮かべた。', u: CABLE_UNITS },
    cable: { t: '岸へ送る海底ケーブル', d: '鉄線のよろいを巻いたケーブルを、船のいかりや漁の網に引っかからないように、海底に埋める。絶縁に架橋ポリエチレンを使う CV ケーブルが多い。', v: [['長さ', `約 ${S.L} km`], ['電圧・回線', `${Gm.OW_KV} kV・${Gm.owCables(p.kw)} 回線`], ['全出力のときの電流', `1 回線 ${Math.round(Gm.owCableAmp(p.kw))} A`]], u: CABLE_UNITS },
    land: { t: '陸の変電所', d: '海底ケーブルの電気を受けて、送電線の電圧に合わせる。ケーブルは大きなコンデンサのように働くので、分路リアクトルで無効電力を打ち消すこともある。', v: [['送る上限', Gm.fmtKw(p.kw)]], u: CABLE_UNITS },
  };
  return T0[k] ? { v: [], u: OW_UNITS, ...T0[k] } : null;
}

// ============================ 上の帯 ============================
export function owCurveHtml(vs) {
  const { T, p, s: S } = vs, X = (v) => 34 + (v / 34) * 296, Y = (k) => 150 - k * 128, vm = Gm.owHubV(p.wt, S.v);
  const c = Array.from({ length: 137 }, (_, i) => i * 0.25).map((v) => [v, Gm.owPower1(p.wt, v) / T.kw]), q = (v) => ((Math.PI * v) / (2 * vm * vm)) * Math.exp((-Math.PI * v * v) / (4 * vm * vm)), qm = Math.max(...c.map(([v]) => q(v)));
  const path = (a) => a.map(([x, y], i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join(''), hv = Math.min(34, vs.typhoon ? 34 : vs.vHub);
  let s = [0, 0.5, 1].map((k) => `<path d="M34 ${Y(k)}H330" class="gp-grid"/><text x="31" y="${Y(k) + 3}" text-anchor="end" class="gp-ax">${k * 100}%</text>`).join('') + [0, 5, 10, 15, 20, 25, 30].map((v) => `<text x="${X(v)}" y="162" text-anchor="middle" class="gp-ax">${v}</text>`).join('');
  s += `<text x="330" y="174" text-anchor="end" class="gp-ax">ハブの高さの風 m/s</text><text x="2" y="10" class="gp-ax">1 基の出力（定格に対する割合）</text>`;
  s += `<path d="${path(c.map(([v]) => [v, (q(v) / qm) * 0.62]))}L${X(34)} ${Y(0)}H${X(0)}z" fill="var(--ghydro)" opacity=".22"/><path d="${path(c)}" fill="none" stroke="var(--gwind)" stroke-width="2.6" stroke-linejoin="round"/>`;
  s += `<path d="M${X(vs.rated)} ${Y(1)}V${Y(0)}" class="ggeonow"/><text x="${X(vs.rated) + 3}" y="${Y(1) - 8}" class="gp-ptl">定格 ${vs.rated.toFixed(1)}</text><text x="${X(T.out)}" y="${Y(1) - 8}" text-anchor="middle" class="gp-ptl">停止 ${T.out}</text>`;
  s += `<circle cx="${X(hv).toFixed(1)}" cy="${Y(vs.typhoon ? 0 : Gm.owPower1(p.wt, vs.vHub) / T.kw).toFixed(1)}" r="4.6" fill="#f2b705" stroke="#fff" stroke-width="1.5"/>`;
  const one = Gm.owPower1(p.wt, vs.vHub), A = (Math.PI * T.D * T.D) / 4;
  const head = `<svg class="gp-ts" viewBox="0 0 340 178" role="img" aria-label="風速と出力">${s}</svg><p class="gp-note">緑の線＝風車の出力、青い山＝この海の 1 年の風の出やすさ、黄色の丸＝いま。</p>`;
  if (vs.typhoon) return `${head}<p class="gp-big">台風の風が、止める風速 ${T.out} m/s を超えている。出力は <b>0</b></p>
    <p class="gp-note">風のエネルギーは風速の 3 乗で増えるので、回し続けると羽根や塔が折れるおそれがある。羽根を風と平行にして、風を逃がして待つ。</p>`;
  return `${head}
    <p class="gp-big">P ＝ ½ρAv³ × C<sub>p</sub> ＝ ½ × ${Gm.OW_RHO} × ${Math.round(A).toLocaleString('ja-JP')} × ${vs.vHub.toFixed(1)}³ × ${Gm.OW_CP} ＝ <b>${mwText((0.5 * Gm.OW_RHO * A * Gm.OW_CP * vs.vHub ** 3) / 1000)}</b>${one >= T.kw ? `（定格 ${mwText(T.kw)} を超えるので、羽根の角度を変えて ${mwText(T.kw)} に抑える）` : one <= 0 ? `（${vs.vHub < Gm.OW_CUTIN ? '3 m/s より弱いので回さない' : '強すぎるので止める'}）` : ''}</p>
    <p class="gp-note">C<sub>p</sub> は、風のエネルギーのうち取り出せる割合。どんな風車でも 16/27 ＝ 59.3%（ベッツの限界）を超えない。風を全部止めると、うしろに空気がたまって、次の風が通れなくなるから。</p>
    <p class="gp-note">高さ 80 m の ${vs.v80.toFixed(1)} m/s は、ハブの高さ ${T.hub} m では (${T.hub}/80)<sup>0.11</sup> 倍の ${vs.vHub.toFixed(1)} m/s。</p>`;
}
export const OW_DIR_BTN = [0, 15, 30, 45];
export function owWakeHtml(vs, dir = 0) {
  const { p, T, n } = vs, v = Math.min(vs.rated * 0.9, Math.max(6, vs.vHub)), a = 1 - Math.sqrt(1 - Gm.owCt(p.wt, v)), P1 = Gm.owPower1(p.wt, v), g = Gm.owWakeG(n, p.sp, dir), lost = 1 - g.reduce((s, x) => s + Gm.owPower1(p.wt, v * (1 - Math.min(0.9, a * x))), 0) / (n * P1), x = p.sp * T.D, d1 = Gm.owDeficit(p.wt, v, x);
  const rows = Gm.OW_SPACES.map((k) => { const y = 1 - Gm.owPowerN(n, p.wt, k, v) / P1; return `<div class="gow-bar"><span>${k === p.sp ? '<b>' : ''}${k} 倍・${Gm.owArea(n, p.wt, k).toFixed(0)} km²${k === p.sp ? '</b>' : ''}</span><span><i class="lost" style="width:${Math.min(100, y * 250).toFixed(1)}%"></i></span><b>−${pct(y)}</b></div>`; }).join('');
  return `<div class="gseg gsizes">${OW_DIR_BTN.map((d) => `<button type="button" class="btn small ${d === dir ? 'on' : ''}" data-owdir="${d}">風向き ${d}°</button>`).join('')}</div>${owLayoutSvg(p, { dir, v })}
    <p class="gp-note">上から見た並び。灰色の帯が後流、線のうすい風車ほど出力が小さい。風 ${v.toFixed(1)} m/s・この風向きでは、全体で <b>${pct(lost)}</b> 減る。</p>
    <p class="gp-big">後流の風の減り ＝ (1 − √(1 − C<sub>T</sub>)) × (D ／ (D ＋ 2kx))²</p>
    <p class="gp-note">となりの風車（x ＝ ${(x / 1000).toFixed(2)} km）には、風が ${pct(d1)} 弱まって届く。出力は 3 乗なので、${pct(1 - (1 - d1) ** 3)} 減る。k ＝ ${Gm.OW_K} は後流の広がり方（ジェンセンのモデル。C<sub>T</sub> は、風車が風を押し返す強さ）。</p>
    <p class="gp-note">同じ風で、風向きを平均したとき、間隔ごとの減り方（太字がこの発電所）：</p>${rows}
    <p class="gp-note">この海の 1 年の風では、後流で <b>${pct(vs.Y.wake)}</b> 減っている。</p>`;
}
export function owCableHtml(vs) {
  const { p, s: S, T, n, f } = vs, now = f.free > 1, all = n * T.kw, m = Math.max(1, now ? f.free : 1), row = (nm, v, lost) => `<div class="gow-bar"><span>${nm}</span><span><i${lost ? ' class="lost"' : ''} style="width:${Math.min(100, (v / m) * 100).toFixed(1)}%"></i></span><b>${lost ? '−' : ''}${Gm.fmtKw(v)}</b></div>`;
  const chain = now ? `${row('風車だけなら', f.free)}${row('後流', f.free - f.wake, true)}${row('点検・故障', f.wake - f.on, true)}${f.cut > 1 ? row('送る上限で抑える', f.cut, true) : ''}${row('ケーブルなど', f.loss, true)}${row('岸に届く', f.out)}` : `<p class="gp-note">いまは${vs.typhoon || vs.storm ? '風が強すぎて止めている' : '風が弱くて回っていない'}ので、流れる電気はない。</p>`;
  const l66 = Gm.owCableLoss(p.kw, S.L), l22 = Gm.owCableLoss(p.kw, S.L, 22);
  return `${chain}<p class="gp-big">ケーブルの損失 ＝ 3I²R（I は電流、R は 1 線の抵抗）</p>
    <p class="gp-note">全出力のとき、66 kV なら 1 回線 ${Math.round(Gm.owCableAmp(p.kw))} A で、岸までの損失は <b>${pct(l66, 2)}</b>。同じケーブルを 22 kV で使うと、電流が 3 倍、損失は 9 倍の ${pct(l22)} になる計算。だから、遠い海では電圧を上げてから送る。</p>
    <p class="gp-note">風車の合計は ${mwText(all)}、送る上限は ${mwText(p.kw)}。${all > p.kw * 1.001 ? '全部の風車が全力で回る時間は短いので、少しだけ小さいケーブルで足りる。響灘（24 万 → 22 万 kW）や入善も、上限のほうが小さい。' : ''}</p>${owCostBar(p)}`;
}
export function owRunHtml(vs) {
  const { p } = vs;
  return `<p><b>出力</b>：いま ${Gm.fmtKw(vs.out)}（上限の ${pct(vs.out / p.kw, 0)}）${vs.cut > 1 ? `。電気が余っているので ${Gm.fmtKw(vs.cut)} 抑えている` : ''}。設備利用率は 1 年の平均で ${pct(vs.Y.cf)}。</p>
    <p><b>燃料</b>：いらない。費用は、ほとんどが建設費。海の上は波の高い日に船で近づけないので、点検や修理にも時間がかかる。</p>
    <p><b>周波数</b>：発電機は半導体の変換器（コンバータ・インバータ）を通して網につながるので、慣性はない。</p>
    <p><b>台風</b>：風が強すぎると、羽根を風と平行にして止める。広い範囲の風車が一度に止まるので、ほかの発電所の備えがいる。</p>
    <p>${owFoundWhy(p.site)}。</p>`;
}

// ============================ 画面 ============================
let active = null;
export function closeOwView() {
  if (!active) return;
  const a = active;
  active = null;
  clearInterval(a.timer);
  a.io?.disconnect();
  document.removeEventListener('keydown', a.onKey);
  a.ov.remove();
  a.onClose?.();
}
export function openOwView({ getGrid, getLc, plantId, unitButtons = () => '', onGoUnit = null, onClose = null, onSwitchPlant = null } = {}) {
  closeOwView();
  const find = (id) => (getGrid().plants || []).find((x) => x.id === id);
  if (!Gm.isOw(find(plantId))) return false;
  const S = { id: plantId, tab: 'curve', sel: null, key: '', band: '', dir: 0 };
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gplant gowv';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', '発電所を見る');
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head"><button class="back gm-back" type="button" data-gpclose>‹ 戻る</button><div class="gm-title"><b>発電所を見る${info('owind')}</b><small data-gp="sub"></small></div></header>
    <div class="gm-body gp-body" data-gp="body">
      <div class="gp-chips" data-gp="chips"></div>
      <div class="gp-pick" data-gp="pick"></div>
      <div class="gp-band"><div class="gm-tabs" role="tablist" data-gp="tabs"></div><div class="gm-pane gp-pane" data-gp="pane"></div></div>
      <div class="gp-scene" data-gp="scene"><svg class="gp-sc" data-gp="svg" viewBox="0 0 ${W} 300" style="width:${W}px" role="img" aria-label="洋上風力発電所の景色"></svg></div>
      <p class="gp-hint" data-gp="hint"></p>
      <details class="gp-sec" open><summary>数字で見る運転 <small>出力・燃料・周波数</small></summary><div data-gp="run"></div></details>
      <div class="gm-units" data-gp="units"></div>
    </div>
    <div class="gp-sheet" data-gp="sheet" aria-live="polite"></div>
  </div>`;
  document.body.append(ov);
  const $ = (n) => ov.querySelector(`[data-gp="${n}"]`);
  let vs = null;
  const calc = () => ((vs = find(S.id) ? owViewState(getGrid(), getLc(), find(S.id)) : null), vs);
  function renderHead() {
    $('sub').textContent = `${vs.siteName}の洋上風力（${vs.F.name}） ${Gm.fmtKw(vs.p.kw)} ・ ${Gm.ERAS[vs.era - 1]?.name || ''}`;
    const chip = (a, b) => `<span class="gp-chip">${a} <b>${b}</b></span>`;
    $('chips').innerHTML = [
      vs.running ? '' : `<span class="gp-chip gp-stopc">${esc(vs.label)}</span>`,
      chip('出力', `${Gm.fmtKw(vs.out)}／${Gm.fmtKw(vs.p.kw)}`),
      chip('風', vs.typhoon ? '25 m/s 超（台風）' : `${vs.vHub.toFixed(1)} m/s`),
      chip('風車', `${mwText(vs.T.kw)} × ${vs.n} 基`),
      chip('水深', `約 ${vs.s.d} m`),
      chip('燃料費', '0 円/kWh'),
    ].join('');
    const list = (getGrid().plants || []).filter((x) => x.site === vs.p.site && Gm.plantViewable(x)).sort((a, b) => b.kw - a.kw);
    $('pick').innerHTML = list.length > 1 ? list.map((x, i) => `<button type="button" class="btn small${x.id === S.id ? ' on' : ''}" data-gppick="${x.id}">#${i + 1} ${esc(Gm.PLANTS[x.type].short)} ${Gm.fmtKw(x.kw)}</button>`).join('') : '';
    $('pick').hidden = list.length < 2;
  }
  const TABS = [['curve', '風と出力', () => owCurveHtml(vs)], ['wake', '並びと後流', () => owWakeHtml(vs, S.dir)], ['cable', '海底ケーブル', () => owCableHtml(vs)]];
  function renderBand(force = true) {
    $('tabs').innerHTML = TABS.map(([k, n]) => `<button type="button" role="tab" data-gptab="${k}" class="${S.tab === k ? 'on' : ''}" aria-selected="${S.tab === k}">${n}</button>`).join('');
    const h = TABS.find(([k]) => k === S.tab)[2]();
    if (force || h !== S.band) $('pane').innerHTML = S.band = h;
  }
  function renderRun() {
    $('run').innerHTML = owRunHtml(vs);
    $('units').innerHTML = unitButtons(OW_UNITS);
  }
  const sceneKey = () => `${S.id}|${vs.night}|${vs.running}|${vs.running ? Math.round(owTurn(vs) * 2) : 0}`;
  function sceneClass() {
    $('svg').setAttribute('class', ['gp-sc', 'gp-inside', vs.running ? 'gp-run' : 'gp-stop', vs.night >= 1 ? 'gp-lit' : ''].filter(Boolean).join(' '));
    $('hint').textContent = `横に動かせます。部品を押すと説明。高さと水深は同じ縮尺${vs.running ? '、羽根は実物と同じくらいの速さ' : ''}（横の間隔は縮めた）。${vs.running ? '' : `いまは${vs.label}なので、羽根は止まっている。`}`;
  }
  function renderScene() {
    $('svg').innerHTML = owSceneSvg(vs, S.sel);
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
    const x = owPartInfo(vs, k);
    if (!x) return;
    if (S.sel === k && $('sheet').classList.contains('on')) return closeSheet();
    S.sel = k;
    markSel();
    $('sheet').innerHTML = `<h3>${esc(x.t)}<button type="button" class="gp-x" data-gpx aria-label="閉じる">×</button></h3><p>${esc(x.d)}</p>
      ${x.v.length ? `<dl>${x.v.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}${unitButtons(x.u)}`;
    $('sheet').classList.add('on');
  }
  function renderAll() {
    if (!calc()) return closeOwView();
    renderHead();
    renderBand();
    renderScene();
    renderRun();
  }
  function tick() {
    if (!active || active.ov !== ov || !ov.isConnected) return;
    if (!calc()) return closeOwView();
    renderHead();
    renderBand(false);
    renderRun();
    if (sceneKey() !== S.key) renderScene();
    else sceneClass();
  }
  ov.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-gpclose]')) return closeOwView();
    if (t.closest('[data-gpx]')) return closeSheet();
    const ug = t.closest('[data-unitgo]');
    if (ug) {
      closeOwView();
      return onGoUnit?.(ug.dataset.unitgo);
    }
    const pk = t.closest('[data-gppick]');
    if (pk) {
      const np = find(pk.dataset.gppick);
      if (!np) return;
      if (!Gm.isOw(np)) {
        closeOwView();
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
    const dr = t.closest('[data-owdir]');
    if (dr) {
      S.dir = Number(dr.dataset.owdir);
      return renderBand();
    }
    const h = t.closest('.gp-hit');
    if (h) return openPart(h.dataset.k);
  });
  const onKey = (e) => {
    if (e.key === 'Escape') closeOwView();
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
