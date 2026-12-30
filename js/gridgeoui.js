// 1.72.0 地熱：建てるカード（方式・気水分離器の温度）と、蒸気の量・エネルギーの図
// 計算は gridgeo.js。選ぶ前は材料（蒸気の量・1 kg のエネルギー・戻す熱水の温度）だけを出し、どれが得かは書かない
import * as Gm from './grid.js';
import { info } from './help.js';

const num = (x) => Math.round(x).toLocaleString('ja-JP');
export const GEO_MODE_LINE = {
  dry: 'この地点の井戸からは、熱水のない蒸気だけが出る。気水分離器はいらず、そのままタービンへ送る',
  single: '井戸から出た蒸気と熱水を、気水分離器で 1 回分ける。蒸気でタービンを回し、熱水は還元井から地下へ戻す',
  double: '分けた熱水の圧力をもう一度下げて、2 回目の蒸気を取り出す。同じ井戸から多く発電できるが、設備が増え、戻す熱水は冷たくなる',
};
// 温度を変えたときの蒸気の量（青）と、蒸気 1 kg が出すエネルギー（赤）。縦は、それぞれの最大を 1 とした割合
export function geoCurveSvg(site, gm, gT) {
  const Ts = Gm.GEO_TEMPS, R = Ts.map((T) => Gm.geoFlow(site, gm, T)), st = (r) => r.steam + (r.steam2 || 0);
  const X = (T) => 30 + ((T - Ts[0]) / (Ts[Ts.length - 1] - Ts[0])) * 282, Y = (v) => 112 - v * 96;
  const line = (f, col) => { const m = Math.max(...R.map(f)); return `<path d="${R.map((r, i) => `${i ? 'L' : 'M'}${X(Ts[i]).toFixed(1)} ${Y(f(r) / m).toFixed(1)}`).join('')}" fill="none" stroke="${col}" stroke-width="2.4"/>`; };
  const now = Gm.geoFlow(site, gm, gT), ms = Math.max(...R.map(st)), mw = Math.max(...R.map((r) => r.w)), y1 = Y(st(now) / ms), y2 = Y(now.w / mw);
  return `<svg class="ggeoc" viewBox="0 0 330 140" role="img" aria-label="気水分離器の温度と、蒸気の量・1 kg あたりのエネルギー">
    <text x="2" y="9" class="ggeot">それぞれの最大を 1 とした割合</text><path d="M30 112H312M30 16V112" class="ggeoax"/>${Ts.map((T) => `<text x="${X(T)}" y="125" text-anchor="middle" class="ggeot">${T}</text>`).join('')}
    <text x="312" y="137" text-anchor="end" class="ggeot">気水分離器の温度 ℃</text>
    <path d="M${X(gT)} 14V112" class="ggeonow"/>${line(st, 'var(--ghydro)')}${line((r) => r.w, 'var(--ggeo)')}
    <circle cx="${X(gT)}" cy="${y1}" r="4" fill="var(--ghydro)"/><circle cx="${X(gT)}" cy="${y2}" r="4" fill="var(--ggeo)"/></svg>
    <p class="small ggeokey"><i style="background:var(--ghydro)"></i>蒸気の量 <b>${num(st(now))} t/h</b>　<i style="background:var(--ggeo)"></i>蒸気 1 kg のエネルギー <b>${num(now.w)} kJ</b></p>`;
}
export function geoBuildHtml(g, lc, site, kw, spec) {
  const s = Gm.geoSite(site), F = Gm.geoFlow(site, spec.gm, spec.gT), used = Gm.geoUsed(g.plants, site), p = { type: 'geo', site, kw, ...spec };
  const dry = spec.gm === 'dry';
  const modes = dry ? '' : `<div class="gturbgrid">${['single', 'double'].map((k) => {
    const M = Gm.GEO_MODES[k], ok = !M.tech || !Gm.techCheck(g, lc, { flash: k }, false);
    return `<button type="button" class="gturbbtn ggeobtn${k === spec.gm ? ' on' : ''}" data-bgm="${k}"${ok ? '' : ' disabled'}><b>${M.name}</b><small>${k === 'single' ? '蒸気を 1 回取り出す' : '蒸気を 2 回取り出す'}</small>${ok ? '' : '<small class="gt-why">研究すると選べる</small>'}</button>`;
  }).join('')}</div>`;
  const temps = dry ? '' : `<p class="small">気水分離器の温度</p><div class="gseg gsizes">${Gm.GEO_TEMPS.map((T) => `<button type="button" class="btn small ${T === spec.gT ? 'on' : ''}" data-bgeot="${T}">${T} ℃</button>`).join('')}</div>${geoCurveSvg(site, spec.gm, spec.gT)}`;
  const silica = dry ? '' : `<p class="small">地下へ戻す熱水 <b>${num(F.water)} t/h・${F.back.toFixed(0)} ℃</b>。この熱水からシリカが析出し始めるのは約 ${F.scaleT.toFixed(0)} ℃</p>`;
  return `<div class="gturbpick"><p class="small">方式${info('geo')}（建てたあとは変えられない）</p>${modes}<p class="small">${GEO_MODE_LINE[spec.gm]}</p>${temps}
    <p class="small">この地点の蒸気で出せるのは <b>${Gm.fmtKw(F.kw)}</b> まで${used > 0 ? `（いま ${Math.round(used * 100)}% を使っている）` : ''}。${Gm.fmtKw(kw)}なら生産井 <b>${Gm.geoWells(p)} 本</b></p>${silica}
    <p class="small">史実では ${Gm.GEO_MODES[s.mode].name}${dry ? '' : `・約 ${s.T} ℃`}・${s.kwText}</p></div>`;
}
// 凡例の「水力」：グラフの水力の帯には地熱も入る（hist の並びは変えない）
export const hydroGeoName = (g) => { const h = g.plants.some((p) => Gm.isHydroType(p.type)), e = g.plants.some(Gm.isGeo); return e ? (h ? '水力・地熱' : '地熱') : '水力'; };
// 地点の詳細の 1 行：蒸気の残りと補充井
export function geoLineHtml(g, p) {
  const s = Gm.geoSteam(p), d = Gm.geoDrilling(p, g.t);
  return `<p class="small">井戸の蒸気 ${(s * 100).toFixed(s > 0.995 ? 0 : 1)}%（出せる上限 ${Gm.fmtKw(p.kw * s)}）${d ? `・補充井を掘っている（あと ${Math.max(1, Math.ceil((p.drillAt - g.t) / 24))} 日）` : ''}</p>`;
}
