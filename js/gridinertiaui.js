// 1.57.0 慣性の画面：需給パネルの節、運転パネルの切り替え、発電所・調相機の説明の 1 行
import * as Gm from './grid.js';
import { info } from './help.js';

const kw = (v) => Gm.fmtKw(v);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// 慣性の量（kW·s）。1 万 kW の電力を何秒出せるか、と同じ数え方
const mws = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)} GW·s` : `${Math.round(v / 1000).toLocaleString('ja-JP')} MW·s`);
export const hzs = (r) => (Number.isFinite(r) ? (r >= 9.9 ? '9.9 Hz/s 以上' : `${Gm.rocofTxt(r)} Hz/s`) : '支えがない');
const ORDER = ['th', 'nuc', 'hy', 'sync', 'gfm'];

// 直近 72 時間：1 台落ちたときに下がる速さ。2 Hz/s を超える時間を赤で
function rocofSvg(hs) {
  const l = hs.filter((h) => h[12] != null).slice(-72);
  if (l.length < 3) return '';
  const W = 340, H = 104, T = 8, B = 84, mx = Math.min(6, Math.max(3, ...l.map((h) => h[12]))), lim = Gm.ROCOF_MAX;
  const X = (i) => (i / l.length) * W, w = W / l.length, Y = (v) => B - (Math.min(v, mx) / mx) * (B - T);
  const bars = l.map((h, i) => `<rect x="${X(i).toFixed(1)}" y="${Y(h[12]).toFixed(1)}" width="${Math.max(0.6, w - 0.5).toFixed(2)}" height="${(B - Y(h[12])).toFixed(1)}" fill="${h[12] > lim && (h[7] || 0) + (h[8] || 0) > 1 ? 'var(--ng)' : 'var(--muted)'}" opacity="${h[12] > lim ? 0.9 : 0.55}"/>`).join('');
  const days = l.map((h, i) => (h[0] % 24 === 0 ? `<line x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="${T}" y2="${B}" stroke="var(--line)"/>` : '') + (h[0] % 24 === 12 ? `<text x="${X(i).toFixed(1)}" y="${H - 5}" text-anchor="middle">12時</text>` : '')).join('');
  const n = l.filter((h) => h[12] > lim && (h[7] || 0) + (h[8] || 0) > 1).length;
  return `<p class="small ginh">1 台落ちたときに下がる速さ（直近 ${l.length} 時間）</p><svg class="gchart gvday" viewBox="0 0 ${W} ${H}" role="img" aria-label="1 台落ちたときに周波数の下がる速さ。2 Hz/s を超えた時間 ${n} 時間">${days}${bars}<line x1="0" x2="${W}" y1="${Y(lim)}" y2="${Y(lim)}" stroke="var(--ng)" stroke-dasharray="4 3"/></svg>
    <p class="legend"><span>赤の点線＝2 Hz/s</span><span><i style="background:var(--ng)"></i>太陽光・風力も止まる</span><span>上端 ${mx.toFixed(0)} Hz/s</span></p><p class="small">太陽光・風力も止まる時間：<b class="${n ? 'gneg' : ''}">${n} 時間</b>／${l.length} 時間</p>`;
}

// 需給パネルの節
export function inertiaSupply(g, lc) {
  const nets = Gm.inertiaNets(g, lc);
  if (!nets.length) return null;
  const x = nets.reduce((a, b) => (b.over && !a.over ? b : a)); // 超えている網を先に。なければいちばん大きい網
  const seg = ORDER.filter((k) => x.part[k] > 0);
  const top = x.top ? `${esc(Gm.nodeOf(g, x.top.p.site)?.name || '')}の${Gm.PLANTS[x.top.p.type].short}（${kw(x.top.out)}）` : '';
  const bar = `<div class="gebar gin" role="img" aria-label="慣性の内訳：${seg.map((k) => `${Gm.INERTIA_NAMES[k]} ${Math.round((x.part[k] / x.M) * 100)}%`).join('、')}">${seg.map((k) => `<i class="gin-${k}" style="width:${((x.part[k] / x.M) * 100).toFixed(1)}%"></i>`).join('')}</div>
    <p class="small gekey">${seg.map((k) => `<span><i class="gin-${k}"></i>${Gm.INERTIA_NAMES[k]} ${mws(x.part[k])}</span>`).join('')}</p>`;
  const tail = !x.top ? ''
    : x.over
      ? `<p class="ggverdict gneg">2 Hz/s を超えるので、太陽光・風力の ${kw(x.vre)} も一緒に止まる</p><p class="small">2 Hz/s に収めるのに足りない慣性：<b>${mws(x.lack)}</b>（同期調相機なら ${Math.ceil(x.lack / (Gm.INERTIA_H.sync * 1000))} Mvar 分）</p>`
      : x.r > Gm.ROCOF_MAX
        ? '<p class="small">2 Hz/s を超えるが、いまは太陽光・風力がほとんど出ていない</p>'
        : '<p class="ggverdict gok">2 Hz/s 以内：太陽光・風力は動き続ける</p>';
  return {
    sum: x.top ? `1 台落ちると ${hzs(x.r)}` : '—',
    ng: x.over,
    html: `${nets.length > 1 ? `<p class="small muted">${esc(x.name)}の網</p>` : ''}<p class="spread grow"><span>回っている重りの合計${info('inertia')}</span><b>${mws(x.M)}</b></p>${bar}
      <p class="small">太陽光・風力 ${kw(x.vre)} は、重りを持たないので 0</p>
      ${x.top ? `<p class="small">いま、${top}が落ちると、周波数は 1 秒に <b>${hzs(x.r).replace(' Hz/s', ' Hz')}</b> の速さで下がりはじめる</p>` : ''}${tail}${rocofSvg(g.hist || [])}
      <p style="margin:8px 0 0"><button class="btn small" data-whatif="${x.top?.p.id || ''}">1 台落ちたら（再現）</button></p>`,
  };
}

// 運転パネル：予備力の目標の下の切り替え
export function inertiaRunHtml(g) {
  if (!(g.era >= 7)) return '';
  const nets = Gm.inertiaNets(g), on = !!g.inertiaRun;
  if (!nets.length && !on) return '';
  const w = nets.reduce((a, b) => (a && a.r >= b.r ? a : b), null);
  return `<div class="ginrun"><p class="spread"><b>慣性を確保する運転${info('inertia')}</b></p>
    <div class="gseg">${[[0, 'しない'], [1, 'する']].map(([k, lb]) => `<button class="btn small ${on === !!k ? 'on' : ''}" data-inertia="${k}">${lb}</button>`).join('')}</div>
    <p class="small">する：太陽光・風力の出ている時間に、1 台落ちても 2 Hz/s を超えない台数の発電機を回す。その分の燃料がかかり、抑える太陽光・風力も増える</p>${w?.top ? `<p class="small">いま：${w.live} 台が運転・1 台落ちると <b class="${w.over ? 'gneg' : ''}">${hzs(w.r)}</b></p>` : ''}</div>`;
}

// 太陽光・風力・蓄電池の詳細の 1 行
export function inertiaNote(g) {
  const x = Gm.inertiaNets(g)[0];
  return `回る重りを持たないので、慣性は 0${info('inertia')}${x?.top ? `。いまの網は、1 台落ちると ${hzs(x.r)} で下がる` : ''}`;
}
export const bessInertia = (g) => (Gm.gfmOn(g)
  ? `グリッドフォーミング：周波数が動いた瞬間に力を出し、慣性の働きをする（H ${Gm.INERTIA_H.gfm} 秒分）${info('inertia')}`
  : `重りを持たないので、慣性は 0。出力は、とても速く変えられる${info('inertia')}`);
// 同期調相機を選ぶ画面・詳細（現代だけ）
export const syncInertia = (g, mvar = 0) => (g.era >= 7 ? `<p class="small">慣性：${mvar ? `<b>${mws(mvar * 1000 * Gm.INERTIA_H.sync)}</b>（` : '1 Mvar あたり '}${mvar ? '' : `<b>${Gm.INERTIA_H.sync} MW·s</b>（`}重りを付けて H ${Gm.INERTIA_H.sync} 秒）${info('inertia')}</p>` : '');
