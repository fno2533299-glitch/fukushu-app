// 1.54.0 太陽光・風力の画面：建てる画面の 1 日の出力、発電所の詳細、需給パネルの天気、運転パネルの「先に使う」の行、グラフの帯
import * as Gm from './grid.js';
import { batBands, batLegend, hBat, loneText } from './gridbessui.js';
import { inertiaNote } from './gridinertiaui.js';
import { owLineHtml } from './gridowui.js'; // 1.82.0
import { info } from './help.js';

const kw = (v) => Gm.fmtKw(v);
const mwh = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)} GWh` : `${Math.round(v / 1000).toLocaleString('ja-JP')} MWh`);
const p1 = (x) => `${(x * 100).toFixed(1)}%`;
const p0 = (x) => `${Math.round(x * 100)}%`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const hasVre = (g) => (g.plants || []).some((p) => Gm.isVre(p.type));

// ---- グラフの帯：記録 h の 8 番目＝太陽光、9 番目＝風力、10 番目＝抑えた分 ----
export const hVre = (h) => (h[7] || 0) + (h[8] || 0);
const base = (h) => h[3] + h[4] + h[5];
export const hTop = (h) => base(h) + hVre(h) + Math.max(h[9] || 0, hBat(h)); // 1.56.0 蓄電池の放電も上に積む
export const vreHatch = (id) => `<defs><pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="var(--gpv)" opacity=".18"/><rect width="2" height="5" fill="var(--gpv)" opacity=".75"/></pattern></defs>`;
// area(下, 上)・line(値) は、それぞれのグラフのものを渡す
export function vreBands(hs, area, line, id, net = true) {
  const bat = batBands(hs, area, `${id}b`);
  if (!hs.some((h) => h[7] != null)) return bat;
  const w = (h) => base(h) + (h[8] || 0), v = (h) => base(h) + hVre(h);
  return `${vreHatch(id)}<path d="${area(base, w)}" fill="var(--gwind)" opacity=".85"/><path d="${area(w, v)}" fill="var(--gpv)" opacity=".85"/><path d="${area(v, (h) => v(h) + (h[9] || 0))}" fill="url(#${id})"/>${net ? `<path d="${line((h) => Math.max(0, h[1] - hVre(h)))}" fill="none" stroke="var(--gnet)" stroke-width="1.6" stroke-dasharray="5 2"/>` : ''}${bat}`;
}
export const vreLegend = (hs) => {
  if (!hs.some((h) => h[7] != null)) return batLegend(hs);
  const on = (i) => hs.some((h) => (h[i] || 0) > 0);
  return `${on(8) ? '<span><i class="gl-wind"></i>風力</span>' : ''}${on(7) ? '<span><i class="gl-pv"></i>太陽光</span>' : ''}${on(9) ? '<span><i class="gl-cut"></i>抑えた分</span>' : ''}<span><i class="gl-net"></i>残りの需要（太陽光・風力を引いた分）</span>${batLegend(hs)}`;
};

// ---- 1 日の出力の小さな線（定格に対する割合） ----
function daySvg(g, type, site, day, p = null) {
  const W = 300, H = 64, B = 50;
  const X = (h) => (h / 24) * W, Y = (v) => B - v * (B - 6);
  const v = Array.from({ length: 25 }, (_, h) => Gm.vreFactor(g, type, site, day * 24 + Math.min(h, 23), p));
  const pts = v.map((x, h) => `${X(h).toFixed(1)},${Y(x).toFixed(1)}`).join(' L');
  const col = type === 'pv' ? 'var(--gpv)' : 'var(--gwind)';
  const now = Math.floor(g.t / 24) === day ? `<line x1="${X((g.t % 24) + 0.5).toFixed(1)}" x2="${X((g.t % 24) + 0.5).toFixed(1)}" y1="4" y2="${B}" stroke="var(--primary)" stroke-width="1.2"/>` : '';
  const ticks = [0, 6, 12, 18, 24].map((h) => `<text x="${X(h).toFixed(1)}" y="${H - 3}" text-anchor="${h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}">${h}時</text>`).join('');
  return `<svg class="gchart gvday" viewBox="0 0 ${W} ${H}" role="img" aria-label="1 日の出力の割合"><line x1="0" x2="${W}" y1="${Y(1)}" y2="${Y(1)}" stroke="var(--line)" stroke-dasharray="3 3"/><text x="${W}" y="${Y(1) + 9}" text-anchor="end">定格</text><path d="M0,${B} L${pts} L${W},${B}Z" fill="${col}" opacity=".3"/><path d="M${pts}" fill="none" stroke="${col}" stroke-width="2"/><line x1="0" x2="${W}" y1="${B}" y2="${B}" stroke="var(--line)"/>${now}${ticks}</svg>`;
}
const skyNow = (g, site, day) => Gm.SKY_NAME[Gm.skyOf(g, Gm.flowRegionOf(g, site), day)];
const windRange = (g, site, day) => {
  const v = Array.from({ length: 24 }, (_, h) => Gm.windAt(g, site, day * 24 + h));
  return [Math.min(...v), Math.max(...v)];
};
const windTxt = ([a, b]) => (b - a < 0.6 ? `${((a + b) / 2).toFixed(0)} m/s` : `${a.toFixed(0)}〜${b.toFixed(0)} m/s`);

// 建てる画面
export function vreBuildHtml(g, type, site, size) {
  const day = Math.floor(g.t / 24), cf = Gm.vreCf(g, type, site);
  const head = type === 'pv'
    ? `<p class="small">1 年の平均 <b>${p1(cf)}</b>${info('pv')}（1 日あたり ${mwh(size * cf * 24)}）</p><p class="small">きょうの出力（${skyNow(g, site, day)}）</p>`
    : `<p class="small">1 年の平均 <b>${p1(cf)}</b>${info('wind')}（1 日あたり ${mwh(size * cf * 24)}）</p><p class="small">平均の風 <b>${Gm.windMean(g, site)} m/s</b>。風が半分になると、出力は 1/8</p><p class="small">きょうの出力（風 ${windTxt(windRange(g, site, day))}）</p>`;
  const many = size > 300000 ? '<p class="small">近くの発電所をまとめた数</p>' : '';
  return `<div class="gvbuild">${head}${daySvg(g, type, site, day)}${many}</div>`;
}

// 発電所の詳細
export function vreDetailHtml(g, p, ps) {
  const t = g.t, day = Math.floor(t / 24), h = t % 24, pv = p.type === 'pv';
  if (p.readyAt > t) return `<p class="small">1 年の平均 ${p1(Gm.vreCf(g, p.type, p.site, p))}</p>`;
  const now = pv
    ? `いま ${skyNow(g, p.site, day)}・日射 ${p0(Gm.sinSun(Gm.latOf(g, p.site), Gm.seasonOf(t), h) * Gm.SKY_K[Gm.skyOf(g, Gm.flowRegionOf(g, p.site), day)])}${info('pv')}`
    : `いまの風${p.type === 'owind' ? '（高さ 80 m）' : ''} ${Gm.windStop(g, t) ? '25 m/s 超（台風）' : `${Gm.windAt(g, p.site, t).toFixed(1)} m/s`}${info(p.type === 'owind' ? 'owind' : 'wind')}`;
  const cf7 = ps && p.kw > 0 ? ps.gen / (p.kw * 24) : null;
  const y = g.yr?.vre?.[p.id];
  const able = y ? y.g + y.c : 0;
  const cut = y?.c > 1 ? `<p class="small">今年、抑えた量${info('curtail')}：${mwh(y.c)}（出せた分の ${p1(y.c / able)}）</p>` : '';
  return `<p class="small">${now}</p>${p.type === 'owind' ? owLineHtml(g, p) : ''}${daySvg(g, p.type, p.site, day, p)}
    <p class="small">設備利用率 ${cf7 != null ? `直近 7 日 <b>${p1(cf7)}</b>・` : ''}1 年の平均 ${p1(Gm.vreCf(g, p.type, p.site, p))}</p>${cut}<p class="small note">${inertiaNote(g)}</p>`;
}

// 需給パネル：天気と風、抑えた量
export function vreSupply(g) {
  const roof = Gm.roofList(g), roofC = roof.reduce((a, p) => a + p.kw, 0); // 1.54.1 住宅の屋根
  const list = (g.plants || []).filter((p) => Gm.isVre(p.type) && p.readyAt <= g.t);
  if (!list.length && !roof.length) return null;
  const day = Math.floor(g.t / 24);
  const regs = [...new Set([...list.filter((p) => p.type === 'pv'), ...roof].map((p) => Gm.flowRegionOf(g, p.site)))];
  const wsites = [...new Set(list.filter((p) => Gm.isWind(p.type)).map((p) => p.site))];
  const kwOf = (f) => list.filter(f).reduce((a, p) => a + p.kw, 0);
  const row = (d) => [
    ...regs.map((r) => `${regs.length > 1 ? `${Gm.FLOW_REGION_NAME[r]} ` : ''}${Gm.SKY_NAME[Gm.skyOf(g, r, d)]}`),
    ...wsites.slice(0, 3).map((s) => `${esc(Gm.nodeOf(g, s).name)}の風 ${windTxt(windRange(g, s, d))}`),
  ].join('・');
  const able = g.yr?.vreAble || 0, cut = g.yr?.curtail || 0;
  const now = (k) => list.filter((p) => p.type === k).reduce((a, p) => a + (g.last?.plants?.[p.id] || 0), 0);
  const line = (k, nm) => (kwOf((p) => p.type === k) > 0 ? `<p class="spread grow"><span>${nm}${info(k)}</span><b>${kw(now(k))}／${kw(kwOf((p) => p.type === k))}</b></p>` : '');
  const cutNow = Object.values(g.last?.curtail || {}).reduce((a, b) => a + b, 0);
  return {
    sum: `あした ${regs.length ? Gm.SKY_NAME[Gm.skyOf(g, regs[0], day + 1)] : `風 ${windTxt(windRange(g, wsites[0], day + 1))}`}${cut > 1 ? `・今年 ${p1(cut / able)} 抑えた` : ''}`,
    html: `${line('pv', '太陽光')}${roofC > 0 ? `<p class="spread grow"><span>屋根の太陽光${info('reverse')}</span><b>${kw(Object.values(g.last?.roof || {}).reduce((a, b) => a + b, 0))}／${kw(roofC)}</b></p>` : ''}${line('wind', '風力')}${line('owind', '洋上風力')}<p class="small">きょう：${row(day)}<br>あした：<b>${row(day + 1)}</b></p>
      <p class="small">抑えた量${info('curtail')}：${cutNow > 1 ? `いま ${kw(cutNow)}・` : ''}今年 ${cut > 1 ? `${mwh(cut)}（出せた分の ${p1(cut / able)}）` : 'なし'}</p><p class="small note">${inertiaNote(g)}</p>`,
  };
}

// 運転パネル：優先順位の一覧の上に出す 1 行（並べ替えの対象ではない）
export function vreRunHtml(g) {
  const list = (g.plants || []).filter((p) => Gm.isVre(p.type) && p.readyAt <= g.t);
  const rn = Gm.roofList(g).length, rv = Object.values(g.last?.roof || {});
  if (!list.length && !rn) return '';
  const cut = Object.values(g.last?.curtail || {}).reduce((a, b) => a + b, 0);
  const part = Gm.VRE_TYPES.map((k) => {
    const l = list.filter((p) => p.type === k);
    return l.length ? `${Gm.PLANTS[k].short} ${l.length} か所 <b>${kw(l.reduce((a, p) => a + (g.last?.plants?.[p.id] || 0), 0))}</b>` : '';
  }).concat(rn ? `屋根の太陽光 ${rn} 町 <b>${kw(rv.reduce((a, b) => a + b, 0))}</b>` : '').filter(Boolean).join('・');
  const pvs = list.filter((p) => p.type === 'pv');
  const dark = pvs.length && pvs.every((p) => Gm.pvFactor(g, p.site, g.t) <= 0) ? '<br>夜なので太陽光は出ない' : '';
  return `<div class="rplant gvfirst"><div class="rpmain"><p class="spread"><b>先に使う（燃料なし）</b>${cut > 1 ? `<span class="st st-min">${kw(cut)} 抑えている</span>` : ''}</p><p class="small">${part}${dark}${loneText(g, (p) => Gm.isVre(p.type), '発電しても送れない')}</p></div></div>`;
}

// 1.54.1 町の詳細：住宅の屋根の太陽光と、配電線の先の電圧
export function roofTownHtml(g, id) {
  const r = Gm.roofInfo(g, id);
  if (!r) return '';
  const flow = !r.on ? '町の網が止まっているので休み' : r.rev > 0.5 ? `家庭が使う分 ${kw(r.use)} を引いて、<b>${kw(r.rev)} が逆に流れている</b>` : `家庭が使う分 ${kw(r.use)}（逆には流れていない）`;
  const v = Gm.ROOF_V * (1 + r.dv);
  const cut = r.vCut > 0.5 ? `<br>${Gm.ROOF_VMAX} V を超えそうなので、屋根の側で ${kw(r.vCut)} 抑えている` : r.netCut > 0.5 ? `<br>網の電気が余っているので、${kw(r.netCut)} 抑えている` : '';
  return `<h3>屋根の太陽光${info('reverse')}</h3>
    <p class="small">いま <b>${kw(r.out)}</b>／${kw(r.kw)}（家庭の契約の ${p0(r.k)}）<br>${flow}</p>
    ${r.on && r.rev > 0.5 ? `<p class="small">配電線の先の電圧 <b>${v.toFixed(1)} V</b>（+${(r.dv * 100).toFixed(1)}%）${cut}</p>` : cut ? `<p class="small">${cut.slice(4)}</p>` : ''}`;
}
