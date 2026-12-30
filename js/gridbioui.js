// 1.85.0 木質バイオマス：建てるカード（燃料・乾かす期間）と、水分の曲線・木を集める範囲・燃料費の内訳の図
// 計算は gridbio.js。選ぶ前は材料（水分・使う木の量・範囲・費用の内訳）だけを出し、どれが得かは書かない
import * as Gm from './grid.js';
import { info } from './help.js';

const pct = (x, d = 0) => `${(x * 100).toFixed(d)}%`;
const num = (x) => Math.round(x).toLocaleString('ja-JP');
export const manT = (t) => (t >= 99500 ? `${num(t / 10000)} 万 t` : `${(t / 10000).toFixed(1)} 万 t`);
export const monthText = (dm) => (dm ? `${dm} か月` : '乾かさない');
export const BIO_FUEL_LINE = {
  local: 'まわりの山で切った間伐材や、使われずに残った木を集めて燃やす。集める範囲が広いほど、トラックの運び代がかかる',
  import: '木を粉にして固めた粒を、海外から船で運ぶ。工場で乾かしてあるので、水分は 10% くらいしかない。量は集めやすいが、燃料そのものの値段が高い',
};
export const BIO_DRY_LINE = {
  0: '切ってすぐの木は、重さの半分より多くが水。燃えた熱の一部が、その水を蒸発させるのに使われる',
  3: '丸太のまま積んで、風と日ざしで乾かす。水はまだ多めに残る',
  6: '半年ほど積んでおく。置き場と、積みかえの手間がかかる',
  12: 'よく乾いて軽くなる。広い置き場が長くいるうえ、少し腐って減る',
};
export const BIO_REAL = {
  5000: '史実では、会津若松の 5,700 kW（2012 年）が近い。年に約 6 万 t の木を使う',
  10000: '史実では、岡山県の真庭の 1 万 kW（2015 年）が近い',
  50000: '史実では、苫小牧の 5 万 kW（2026 年）が近い',
  75000: '史実では、室蘭（2020 年）と八代（2024 年）の約 7.5 万 kW が近い',
  112000: '史実では、福島県のいわきの 11.2 万 kW（2022 年）が近い。年に約 44 万 t のペレットを使う',
};
// 積んだ期間と水分。破線は、ボイラの設計の水分
export function bioDrySvg(dm) {
  const X = (m) => 34 + (m / 12) * 282, Y = (w) => 112 - (w / 0.6) * 96, w = Gm.bioMoist(dm), wr = Gm.BIO_WREF;
  const pts = Array.from({ length: 25 }, (_, i) => `${i ? 'L' : 'M'}${X(i / 2).toFixed(1)} ${Y(Gm.bioMoist(i / 2)).toFixed(1)}`).join('');
  return `<svg class="ggeoc" viewBox="0 0 330 140" role="img" aria-label="積んでおく期間と、木の水分">
    <text x="2" y="9" class="ggeot">木の水分（重さのうちの水）</text><path d="M34 112H316M34 16V112" class="ggeoax"/>${[0.2, 0.4, 0.6].map((v) => `<text x="31" y="${Y(v) + 3}" text-anchor="end" class="ggeot">${v * 100}%</text>`).join('')}
    ${Gm.BIO_MONTHS.map((m) => `<text x="${X(m)}" y="125" text-anchor="middle" class="ggeot">${m}</text>`).join('')}<text x="316" y="137" text-anchor="end" class="ggeot">積んでおく期間（か月）</text>
    <path d="M34 ${Y(wr)}H316" class="ggeonow"/><text x="314" y="${Y(wr) - 4}" text-anchor="end" class="ggeot">これより湿ると、出せる上限が下がる</text>
    <path d="${pts}" fill="none" stroke="var(--gbio)" stroke-width="2.4"/><circle cx="${X(dm)}" cy="${Y(w)}" r="4.5" fill="var(--gbio)"/></svg>`;
}
// 木を集める範囲（円）。海沿いは半分が海。ものさしは 50 km
export function bioAreaSvg(g, p) {
  const n = Gm.nodeOf(g, p.site), A = Gm.bioAreaOf(g, p), sea = A.k < 1, k = 62 / Gm.BIO_RMAX, cx = 165, cy = 72, r = Math.min(66, A.R * k);
  const trees = Array.from({ length: 60 }, (_, i) => { const a = i * 2.39996, q = 8 + 60 * Math.sqrt(i / 60); return [cx + q * Math.cos(a), cy + q * Math.sin(a)]; }).filter(([x]) => !sea || x < cx - 6);
  const inR = ([x, y]) => Math.hypot(x - cx, y - cy) <= r;
  return `<svg class="gowmap" viewBox="0 0 330 146" role="img" aria-label="木を集める範囲：半径 ${Math.round(A.R)} km"><rect width="330" height="146" rx="8" class="gbioland"/>${sea ? '<path d="M165 0H322a8 8 0 0 1 8 8V138a8 8 0 0 1-8 8H165z" class="gowsea"/><text x="322" y="16" text-anchor="end" class="ggeot">海</text>' : ''}
    <path d="${sea ? `M${cx} ${cy - r}A${r} ${r} 0 0 0 ${cx} ${cy + r}z` : `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`}" class="gbioarea"/>
    ${trees.map((q) => `<path d="M${q[0].toFixed(1)} ${(q[1] - 4).toFixed(1)}l3.4 7h-6.8z" class="gbiotree${inR(q) ? ' on' : ''}"/>`).join('')}
    <circle cx="${cx}" cy="${cy}" r="4" fill="var(--text)"/><text x="${cx + 7}" y="${cy + 4}" class="ggeot gbiolab">${n?.name || ''}</text>
    <path d="M10 134h${(50 * k).toFixed(1)}m0-4v8m${(-50 * k).toFixed(1)}-8v8" stroke="var(--text)" stroke-width="1.4" fill="none"/><text x="${14 + 50 * k}" y="138" class="ggeot">50 km</text></svg>`;
}
export const BIO_COST_ROWS = [['wood', '木', 'var(--gbio)'], ['truck', '運び代', 'var(--ghydro)'], ['dry', '乾かす費用', 'var(--gpv)']];
export function bioCostBar(p, road) {
  const c = Gm.bioCost(p, road), rows = BIO_COST_ROWS.filter(([k]) => c[k] > 0).map(([k, nm, col]) => [k, p.bf === 'import' ? 'ペレット（船の運び代も入る）' : nm, col]);
  return `<div class="gowcost" role="img" aria-label="燃料費の内訳">${rows.map(([k, , col]) => `<i style="width:${((c[k] / c.all) * 100).toFixed(1)}%;background:${col}"></i>`).join('')}</div>
    <p class="small ggeokey">燃料費の内訳：${rows.map(([k, nm, col]) => `<span class="gowk"><i style="background:${col}"></i>${nm} ${pct(c[k] / c.all)}</span>`).join(' ')}</p>`;
}
// 年に使う量と、1 日のトラック（20 t 積み）
export const bioUseText = (p) => { const wet = Gm.bioWetT(p); return p.bf === 'import' ? `年に約 <b>${manT(wet)}</b> のペレット` : `年に約 <b>${manT(wet)}</b> の木（20 t 積みのトラックで 1 日に約 ${num(wet / 330 / 20)} 台）`; };
export function bioAreaText(g, p) {
  const A = Gm.bioAreaOf(g, p), riv = Gm.bioRivals(g, p.site, p.id);
  return `集める範囲は半径 <b>${Math.round(A.R)} km</b>、道のりの平均は <b>${Math.round(A.road)} km</b>${A.k < 1 ? '（海の側からは集められない）' : ''}${riv > 0 ? '。近くのバイオマス火力と、木を分け合う' : ''}`;
}
export function bioBuildHtml(g, lc, site, kw, spec) {
  const p = { type: 'bio', site, kw, ...spec }, c = Gm.bioChain(p), imp = p.bf === 'import', coast = (Gm.nodeOf(g, site).tags || []).includes('coast');
  const btns = ['local', 'import'].map((k) => {
    const ok = k === 'local' || coast;
    return `<button type="button" class="gturbbtn ggeobtn${k === p.bf ? ' on' : ''}" data-bbf="${k}"${ok ? '' : ' disabled'}><b>${Gm.BIO_FUELS[k].name}</b><small>${k === 'local' ? 'まわりの山から集める' : '船で運ぶ、乾いた粒'}</small>${ok ? '' : '<small class="gt-why">海沿いの町だけ</small>'}</button>`;
  }).join('');
  const dry = imp ? '' : `<p class="small">丸太を積んで乾かす期間</p><div class="gseg gsizes">${Gm.BIO_MONTHS.map((m) => `<button type="button" class="btn small ${m === p.dm ? 'on' : ''}" data-bdm="${m}">${monthText(m)}</button>`).join('')}</div><p class="small">${BIO_DRY_LINE[p.dm]}</p>${bioDrySvg(p.dm)}`;
  const area = imp ? '' : `${bioAreaSvg(g, p)}<p class="small">${bioAreaText(g, p)}</p>`;
  const road = imp ? 0 : Gm.bioAreaOf(g, p).road, cost = Gm.bioPrice(g, p) / Gm.plantEff({ ...p, proto: false }, lc, g);
  return `<div class="gturbpick"><p class="small">燃料${info('bio')}（建てたあとは変えられない）</p><div class="gturbgrid">${btns}</div><p class="small">${BIO_FUEL_LINE[p.bf]}</p>${dry}
    <p class="small">水分 <b>${pct(c.w)}</b>・1 kg の発熱量 <b>${c.lhv.toFixed(1)} MJ</b>${c.capK < 0.9995 ? `・出せる上限 <b>${Gm.fmtKw(kw * c.capK)}</b>` : ''}</p>
    <p class="small">${bioUseText(p)}</p>${area}${bioCostBar(p, road)}<p class="small">燃料費 <b>${cost.toFixed(1)} 円/kWh</b></p>${BIO_REAL[kw] && imp === kw >= 50000 ? `<p class="small">${BIO_REAL[kw]}</p>` : ''}</div>`;
}
// 地点の詳細の 1 行
export function bioLineHtml(g, p) {
  const c = Gm.bioChain(p);
  return `<p class="small">${p.bf === 'import' ? '輸入ペレット' : p.dm ? `${p.dm} か月乾かした木` : '乾かさない木'}・水分 ${pct(c.w)}${p.bf === 'import' ? '' : `・半径 ${Math.round(Gm.bioAreaOf(g, p).R)} km から集める`}${info('bio')}</p>`;
}
