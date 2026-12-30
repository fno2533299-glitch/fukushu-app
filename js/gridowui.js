// 1.82.0 洋上風力：建てるカード（風車の大きさ・間隔・基礎・海底ケーブル）と、並びの図・費用の内訳
// 計算は gridow.js・gridvre.js。選ぶ前は材料（基数・海の広さ・後流・費用の内訳）だけを出し、どれが得かは書かない
import * as Gm from './grid.js';
import { info } from './help.js';

const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
export const mwText = (kw) => `${(kw / 1000).toFixed(1).replace(/\.0$/, '')} MW`;
export const OW_COST_ROWS = [['turb', '風車', 'var(--gwind)'], ['found', '基礎', 'var(--gcoal)'], ['ship', '据え付け', 'var(--gpv)'], ['cable', '海底ケーブル', 'var(--ghydro)'], ['sub', '洋上変電所', 'var(--gnuc)'], ['etc', '調査・設計など', 'var(--muted)']];
// 水深から基礎が決まる理由
export const owFoundWhy = (id) => {
  const s = Gm.owSite(id), F = Gm.OW_FOUNDS[s.f];
  const why = s.f === 'float' ? '海底に立てると、基礎が大きくなりすぎるので、浮かべる' : s.f === 'grav' ? '浅くて海底が固いので、杭を打たずに置く' : s.f === 'jacket' ? '海底の地盤に合わせて、何本かの杭で支える' : '30 m より浅いので、太い管を打ち込んで立てる';
  return `水深 ${s.dText}。基礎は <b>${F.name}</b>（${why}）`;
};
// 上から見た並び。風は左から。後流（うすい帯）は、下流ほど広がって弱まる
export function owLayoutSvg(p, { w = 330, h = 176, dir = 0, v = null } = {}) {
  const n = Gm.owCount(p.kw, p.wt), P = Gm.owLayout(n), cols = Math.max(...P.map((q) => q[0])) + 1, rows = Math.max(...P.map((q) => q[1])) + 1;
  const a = (dir * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), T = Gm.OW_TURBS[p.wt], hub = v ?? 9;
  const Q = P.map(([x, y]) => { const u = x - (cols - 1) / 2, q = y - (rows - 1) / 2; return [u * cs + q * sn, -u * sn + q * cs]; });
  const xs = Q.map((q) => q[0]), ys = Q.map((q) => q[1]), sx = Math.max(...xs) - Math.min(...xs) + 1.4, sy = Math.max(...ys) - Math.min(...ys) + 0.9, k = Math.min((w - 46) / sx, (h - 26) / sy, 90), D = k / p.sp;
  const x0 = 38 + (w - 46) / 2 - ((Math.max(...xs) + Math.min(...xs)) / 2 + 0.25) * k, y0 = 12 + (h - 26) / 2 - ((Math.max(...ys) + Math.min(...ys)) / 2) * k;
  const X = (u) => x0 + u * k, Y = (q) => y0 + q * k, end = w - 4, g = Gm.owWakeG(n, p.sp, dir), aK = 1 - Math.sqrt(1 - Gm.owCt(p.wt, hub));
  const wake = Q.map(([u, q]) => { const L = end - X(u), r2 = D / 2 + Gm.OW_K * L; return L > 2 ? `<path d="M${X(u).toFixed(1)} ${(Y(q) - D / 2).toFixed(1)}L${end} ${(Y(q) - r2).toFixed(1)}V${(Y(q) + r2).toFixed(1)}L${X(u).toFixed(1)} ${(Y(q) + D / 2).toFixed(1)}z" class="gowwake"/>` : ''; }).join('');
  const dots = Q.map(([u, q], i) => { const d = 1 - Math.min(0.9, aK * g[i]), e = Gm.owPower1(p.wt, hub * d) / Math.max(1e-9, Gm.owPower1(p.wt, hub)); return `<path d="M${X(u).toFixed(1)} ${(Y(q) - Math.max(3, D / 2)).toFixed(1)}v${Math.max(6, D).toFixed(1)}" class="gowrot" style="opacity:${(0.35 + 0.65 * e).toFixed(2)}"/>`; }).join('');
  return `<svg class="gowmap" viewBox="0 0 ${w} ${h}" role="img" aria-label="上から見た風車の並びと後流"><rect width="${w}" height="${h}" rx="8" class="gowsea"/><g>${wake}</g>${dots}
    <path d="M6 ${h / 2 - 14}h20m-5-4l5 4l-5 4M6 ${h / 2 + 14}h20m-5-4l5 4l-5 4" class="gowwind"/><text x="5" y="${h / 2 + 3}" class="ggeot">風</text><text x="${w - 6}" y="${h - 5}" text-anchor="end" class="ggeot">${n} 基・となりまで ${km(p.sp * T.D)}</text></svg>`;
}
export function owCostBar(p) {
  const c = Gm.owCostK(p.site, p.wt, p.sp, p.kw), rows = OW_COST_ROWS.filter(([k]) => c[k] > 0);
  return `<div class="gowcost" role="img" aria-label="建設費の内訳">${rows.map(([k, , col]) => `<i style="width:${((c[k] / c.k) * 100).toFixed(1)}%;background:${col}"></i>`).join('')}</div>
    <p class="small ggeokey">建設費の内訳：${rows.map(([k, nm, col]) => `<span class="gowk"><i style="background:${col}"></i>${nm} ${pct(c[k] / c.k, 0)}</span>`).join(' ')}</p>`;
}
export const OW_SP_LINE = { 5: 'せまい海に多く並べられて、風車の間のケーブルも短い。風下の風車に届く風は弱くなる', 7: '実物の洋上風力でよくある間隔', 10: '後流が広がって弱まってから次の風車に届く。海が広くいり、ケーブルも長くなる' };
export function owBuildHtml(g, lc, site, kw, spec) {
  const s = Gm.owSite(site), p = { type: 'owind', site, kw, ...spec }, T = Gm.OW_TURBS[p.wt], n = Gm.owCount(kw, p.wt), Y = Gm.owYearOf(g, p), used = Gm.owUsed(g.plants, site), A = Gm.owUse(p), F = Gm.OW_FOUNDS[s.f];
  const btns = Object.entries(Gm.OW_TURBS).map(([k, t]) => {
    const ok = !t.tech || !Gm.techCheck(g, lc, { ow: t.tech }, false);
    return `<button type="button" class="gturbbtn ggeobtn${k === p.wt ? ' on' : ''}" data-bwt="${k}"${ok ? '' : ' disabled'}><b>${t.name}</b><small>直径 ${t.D} m・高さ ${t.hub} m</small>${ok ? '' : '<small class="gt-why">研究すると選べる</small>'}</button>`;
  }).join('');
  const sp = Gm.OW_SPACES.map((k) => `<button type="button" class="btn small ${k === p.sp ? 'on' : ''}" data-bwsp="${k}">${k} 倍（${km(k * T.D)}）</button>`).join('');
  const sub = s.L >= Gm.OW_SUB_KM ? '。遠いので、洋上の変電所で 66 kV に上げてから送る' : '';
  return `<div class="gturbpick"><p class="small">風車の大きさ${info('owind')}（建てたあとは変えられない）</p><div class="gturbgrid">${btns}</div><p class="small">${T.like}。${T.out} m/s で止める</p>
    <p class="small">風車の間隔（羽根の直径の何倍か）</p><div class="gseg gsizes">${sp}</div><p class="small">${OW_SP_LINE[p.sp]}</p>${owLayoutSvg(p)}
    <p class="small"><b>${mwText(T.kw)} × ${n} 基</b>・海 <b>${A.toFixed(0)} km²</b>（使えるのは ${s.A} km²${used > 0 ? `、いま ${used.toFixed(0)} km² を使っている` : ''}）。<span class="gownw">後流${info('wake')}</span>で減る分 <b>${pct(Y.wake)}</b></p>
    <p class="small">${owFoundWhy(site)}。${F.line}</p>
    <p class="small">岸まで約 ${s.L} km を 66 kV の海底ケーブル ${Gm.owCables(kw)} 回線で送る${sub}</p>
    <p class="small">高さ 80 m の平均の風 <b>${s.v} m/s</b>${s.vOk ? '' : '（参考）'}。設備利用率 <b>${pct(Y.cf)}</b>（1 日あたり ${Math.round((kw * Y.cf * 24) / 1000).toLocaleString('ja-JP')} MWh）</p>${owCostBar(p)}
    <p class="small">史実では ${s.kwText}</p></div>`;
}
// 地点の詳細の 1 行
export const owTag = (p) => `（${Gm.OW_TURBS[p.wt].name} × ${Gm.owCount(p.kw, p.wt)} 基・${Gm.OW_FOUNDS[Gm.owSite(p.site).f].name}）`;
export function owLineHtml(g, p) {
  const y = Gm.owYearOf(g, p);
  return `<p class="small">${owTag(p).slice(1, -1)}・間隔は直径の ${p.sp} 倍。<span class="gownw">後流${info('wake')}</span>で減る分 ${pct(y.wake)}・ケーブルなどの損失 ${pct(y.loss)}</p>`;
}
