// 1.56.0 蓄電池の画面：建てる画面の説明、発電所の詳細、需給パネルの節とグラフの帯、1 年のリザルト
import * as Gm from './grid.js';
import { bessInertia } from './gridinertiaui.js';
import { info } from './help.js';

const kw = (v) => Gm.fmtKw(v);
const mwh = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)} GWh` : v >= 1e5 ? `${Math.round(v / 1000).toLocaleString('ja-JP')} MWh` : `${(v / 1000).toFixed(1).replace(/\.0$/, '')} MWh`);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const p0 = (x) => `${Math.round(x * 100)}%`;
const hrs = (h) => (h >= 9.95 ? `${Math.round(h)}` : h.toFixed(1).replace(/\.0$/, ''));

// ---- グラフの帯：記録 h の 11 番目＝蓄電池（正＝放電、負＝充電）、12 番目＝残りの割合 ----
const base = (h) => h[3] + h[4] + h[5] + (h[7] || 0) + (h[8] || 0);
export const hBat = (h) => Math.max(0, h[10] || 0);
const hatch = (id) => `<defs><pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="5" height="5" fill="var(--gbat)" opacity=".28"/><rect width="2" height="5" fill="var(--gbat)"/></pattern></defs>`;
// 放電＝発電の上に積む（上向き）、充電＝発電のうち電池に入った分を、上から斜線で（下向き）
export function batBands(hs, area, id) {
  if (!hs.some((h) => h[10])) return '';
  return `${hatch(id)}<path d="${area((h) => base(h) - Math.max(0, -(h[10] || 0)), base)}" fill="url(#${id})"/><path d="${area(base, (h) => base(h) + hBat(h))}" fill="var(--gbat)" opacity=".9"/>`;
}
export const batLegend = (hs) => (!hs.some((h) => h[10] != null) ? '' : `${hs.some((h) => h[10] > 0) ? '<span><i class="gl-bat"></i>蓄電池から</span>' : ''}${hs.some((h) => h[10] < 0) ? '<span><i class="gl-batin"></i>蓄電池へ</span>' : ''}`);

// ---- 充電（下）・放電（上）と、残りの線 ----
function flowSvg(hs) {
  const l = hs.filter((h) => h[10] != null).slice(-72);
  if (l.length < 3) return '';
  const W = 340, H = 112, T = 8, B = 92, M = (T + B) / 2, half = (B - T) / 2;
  const mx = Math.max(1, ...l.map((h) => Math.abs(h[10])));
  const X = (i) => (i / l.length) * W, w = W / l.length;
  const bars = l.map((h, i) => (Math.abs(h[10]) < 1e-6 ? '' : `<rect x="${X(i).toFixed(1)}" y="${(h[10] > 0 ? M - (h[10] / mx) * half : M).toFixed(1)}" width="${Math.max(0.6, w - 0.5).toFixed(2)}" height="${((Math.abs(h[10]) / mx) * half).toFixed(1)}" fill="${h[10] > 0 ? 'var(--gbat)' : 'url(#gbatf)'}"/>`)).join('');
  const st = `M${l.map((h, i) => `${(X(i) + w).toFixed(1)},${(B - (h[11] || 0) * (B - T)).toFixed(1)}`).join(' L')}`;
  const days = l.map((h, i) => (h[0] % 24 === 0 ? `<line x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="${T}" y2="${B}" stroke="var(--line)"/>` : '') + (h[0] % 24 === 12 ? `<text x="${X(i).toFixed(1)}" y="${H - 5}" text-anchor="middle">12時</text>` : '')).join('');
  return `<svg class="gchart gvday gbatday" viewBox="0 0 ${W} ${H}" role="img" aria-label="蓄電池の充電と放電、残り">${hatch('gbatf')}${days}<line x1="0" x2="${W}" y1="${M}" y2="${M}" stroke="var(--muted)" stroke-width="1"/>${bars}<path d="${st}" fill="none" stroke="var(--text)" stroke-width="1.6"/></svg>
    <p class="legend"><span><i class="gl-bat"></i>放電（上）</span><span><i class="gl-batin"></i>充電（下）</span><span><i class="gl-dem"></i>残り（下端 0%・上端 100%）</span><span>縦線＝0時 ・ 帯の端 ${kw(mx)}</span></p>`;
}

// きのうまでの 7 日の、1 日に抑えた量
const cutDay = (g) => {
  const l = (g.econDays || []).slice(-7);
  return l.length ? l.reduce((a, d) => a + (d.curtail || 0), 0) / l.length : g.econCur?.curtail || 0;
};
// 建てる画面
export function bessBuildHtml(g, size) {
  const c = cutDay(g);
  return `<div class="gvbuild"><p class="small">${kw(size)} で <b>${Gm.BESS_HOURS} 時間分</b>（${mwh(size * Gm.BESS_HOURS)}）・往復 <b>${p0(Gm.BESS_EFF)}</b>${info('bess')}</p>
    <p class="small">${c > 1 ? `いまの系統で抑えている量：1 日に <b>${mwh(c)}</b>。このうち、この電池に入るのは 1 日に ${mwh(Math.min(c, (size * Gm.BESS_HOURS) / Gm.BESS_EFF))} まで` : 'いまは余りがないので、夕方の山を削る働きだけ'}</p>
    <p class="small">周波数を支える力：<b>${kw(size / (Gm.BESS_DROOP * (g.hz || 50)))}/Hz</b>（調定率 2%。同じ大きさの火力は 5% で ${kw(size / (0.05 * (g.hz || 50)))}/Hz）</p><p class="small">${bessInertia(g)}</p></div>`;
}
// 発電所の詳細
export function bessDetailHtml(g, p) {
  if (p.readyAt > g.t) return `<p class="small">${Gm.BESS_HOURS} 時間分・往復 ${p0(Gm.BESS_EFF)}</p>`;
  const u = Gm.bessUsable(p), k = Math.min(1, u / (p.kw * Gm.BESS_HOURS));
  const b = p.bday?.d === Math.floor(Math.max(0, g.t - 1) / 24) ? p.bday : { i: 0, o: 0 };
  const gov = u >= p.kw - 1e-6 ? `周波数を支えている（調定率 2%・${kw(p.kw / (Gm.BESS_DROOP * (g.hz || 50)))}/Hz）。${bessInertia(g)}` : '残りが 1 時間分より少ないので、周波数を支える働きは休み';
  return `<div class="gbatbar" role="img" aria-label="残り ${p0(k)}"><i style="width:${(k * 100).toFixed(1)}%"></i></div>
    <p class="small">残り <b>${p0(k)}</b>（全力で ${hrs(u / p.kw)} 時間分・${mwh(u)}）${info('bess')}</p>
    <p class="small">きょう 入れた ${mwh(b.i)} ・ 出した ${mwh(b.o)}</p><p class="small">${gov}</p>`;
}
// 需給パネルの節
export function bessSupply(g) {
  const s = Gm.bessSum(g);
  if (!s) return null;
  const st = s.inn > 0.05 ? `充電 ${kw(s.inn)}` : s.out > 0.05 ? `放電 ${kw(s.out)}` : '待機';
  const y = g.yr?.bess;
  return {
    sum: `残り ${p0(s.k)}・${st}`,
    html: `<p class="spread grow"><span>蓄電池 ${s.n} か所${info('bess')}</span><b>${st}／${kw(s.kw)}</b></p><p class="small">残り ${p0(s.k)}（全力で ${hrs(s.use / s.kw)} 時間分）</p>${flowSvg(g.hist || [])}
      ${y ? `<p class="small">今年：蓄電池から <b>${mwh(y.o || 0)}</b>（入れた ${mwh(y.i || 0)}）${y.sv > 1 ? `<br>抑えずに・捨てずに済んだ量 ${mwh(y.sv)}` : ''}</p>` : ''}<p class="small note">${bessInertia(g)}</p>`,
  };
}
// 1.67.1 変圧器のある町に線でつながっていない太陽光・風力・蓄電池の数（0 kW の理由が、時間帯なのか、つながっていないのかがわかるように）
export function loneText(g, test, why) {
  const lone = (g.plants || []).filter((p) => {
    if (!test(p) || p.readyAt > g.t) return false;
    const c = Gm.acComponent(g, p.site, Gm.isSplitSite(g, p.site) ? p.hz || null : null);
    return !(g.subs || []).some((x) => x.readyAt <= g.t && c.has(x.town));
  });
  if (!lone.length) return '';
  // 1.67.3 どこなのかも出す（押すと、その地点へ地図が寄る）
  const sites = [...new Set(lone.map((p) => p.site))];
  const names = sites.slice(0, 3).map((id) => `<button class="link gnetlink" type="button" data-lone="${esc(id)}">${esc(Gm.nodeOf(g, id)?.name || '')}</button>`).join('・');
  return `<br><b class="gcaut">${lone.length} か所は町につながっていない</b>（${why}）：${names}${sites.length > 3 ? ` ほか${sites.length - 3}地点` : ''}`;
}
// 運転パネル：優先順位の一覧の下の 1 行
export function bessRunHtml(g) {
  const s = Gm.bessSum(g);
  if (!s) return '';
  return `<div class="rplant gvfirst"><div class="rpmain"><p class="spread"><b>蓄電池（自動）</b><span class="st ${s.inn > 0.05 ? 'st-pump' : s.out > 0.05 ? 'st-run' : 'st-wait'}">${s.inn > 0.05 ? '充電中' : s.out > 0.05 ? '放電中' : '待機'}</span></p><p class="small">${s.n} か所・残り ${p0(s.k)}・${s.inn > 0.05 ? `入れている <b>${kw(s.inn)}</b>` : `出している <b>${kw(s.out)}</b>`}<br>余りと夜の余力でためて、残りの需要の山を削る${loneText(g, (p) => p.type === 'bess', 'ためることも出すこともできない')}</p></div></div>`;
}
// 1 年のリザルト（b：y.bess）
export function bessYearHtml(b) {
  if (!(b?.i > 0 || b?.o > 0)) return '';
  const d = (b.st0 || 0) - (b.st1 || 0);
  return `<p class="small muted">蓄電池から ${mwh(b.o || 0)}（入れた ${mwh(b.i || 0)}）${b.sv > 1 ? `<br>抑えずに・捨てずに済んだ量：${mwh(b.sv)}` : ''}${(b.st0 || 0) > 0 ? `<br>火力の起動：${b.st1 || 0} 回（蓄電池がないときの見込み ${b.st0} 回${d > 0 ? `。${d} 回減った` : ''}）` : ''}</p>`;
}
