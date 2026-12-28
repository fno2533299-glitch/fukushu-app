// 1.64.0 安定度の画面：線の詳細（等面積法の図）・脱調する線の一覧
// 方針：選ぶ前に「こうすると得」は書かない。限界の時間と、切れるまでの時間を並べるだけ
import * as Gm from './grid.js';
import { info } from './help.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const sec = (v) => (v >= 1.5 ? '1.5 秒より長い' : v > 0 && v < 0.01 ? '0.01 秒より短い' : `${v.toFixed(2)} 秒`);
const deg = (r) => Math.round((r * 180) / Math.PI);

// 等面積法の図：事故の前・事故の間・切れたあとの出力の曲線と、加速・減速の面積
export function stabSvg(r) {
  const W = 320, H = 170, L = 26, R = 308, T = 26, B = 142;
  const P = (k, d) => k.C + k.A * Math.sin(d) + k.D * Math.cos(d);
  const top = Math.max(r.pre.C + r.pre.R, r.Pm) * 1.08, low = Math.min(0, r.Pm, ...[0, 1, 2, 3].map((d) => P(r.flt, d)));
  const d0 = Math.min(0, r.d0), d1 = Math.PI;
  const X = (d) => L + ((d - d0) / (d1 - d0)) * (R - L), Y = (p) => B - ((Math.min(top, p) - low) / (top - low)) * (B - T);
  const seg = (f, a, b, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const d = a + ((b - a) * i) / n; return `${X(d).toFixed(1)},${Y(f(d)).toFixed(1)}`; });
  const curve = (k, c) => `<polyline class="${c}" points="${seg((d) => Math.max(low, P(k, d)), d0, d1, 60).join(' ')}"/>`;
  const area = (k, a, b, p, c) => (b - a > 1e-3 ? `<polygon class="${c}" points="${[...seg((d) => P(k, d), a, b, 24), `${X(b).toFixed(1)},${Y(p).toFixed(1)}`, `${X(a).toFixed(1)},${Y(p).toFixed(1)}`].join(' ')}"/>` : '');
  const dc = Math.min(r.dc, d1), end = r.none || r.split ? dc : Math.min(r.ok ? r.dm ?? r.du : r.du, d1);
  const t = (x, y, s, c = '', a = 'start') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${c}" text-anchor="${a}">${s}</text>`;
  return `<svg class="gstab" viewBox="0 0 ${W} ${H}" role="img" aria-label="等面積法の図">
    ${area(r.flt, r.d0, dc, r.Pm, 'acc')}${r.none || r.split ? '' : area(r.post, dc, end, r.Pa, 'dec')}
    <line class="ax" x1="${L}" y1="${B}" x2="${R}" y2="${B}"/><line class="ax" x1="${L}" y1="${T - 12}" x2="${L}" y2="${B}"/>
    ${curve(r.pre, 'c0')}${curve(r.flt, 'c1')}${r.split ? '' : curve(r.post, 'c2')}
    <line class="pm" x1="${L}" y1="${Y(r.Pm).toFixed(1)}" x2="${R}" y2="${Y(r.Pm).toFixed(1)}"/>
    <line class="cut" x1="${X(dc).toFixed(1)}" y1="${T - 4}" x2="${X(dc).toFixed(1)}" y2="${B}"/>
    ${t(X(dc) + 3, T + 2, `切れる ${deg(dc)}°`)}${t(R, Y(r.Pm) - 3, '入力', 'tpm', 'end')}
    ${t(X(r.d0), B + 11, `${deg(r.d0)}°`, '', 'middle')}${t(R, B + 11, '180°', '', 'end')}${t(L - 4, T - 6, '出力', '', 'middle')}${t((L + R) / 2 + 30, B + 11, '相差角 δ', '', 'middle')}
    <g class="lg"><line class="c0" x1="30" y1="163" x2="46" y2="163"/>${t(49, 166, '事故の前')}<line class="c1" x1="104" y1="163" x2="120" y2="163"/>${t(123, 166, '事故の間')}<line class="c2" x1="178" y1="163" x2="194" y2="163"/>${t(197, 166, '切れたあと')}</g></svg>`;
}

// 線の詳細の見出しの中身。{ sum, body }。66 kV 未満・直流・止まっている線は null
export function stabSec(g, l, sps = false) {
  if (!Gm.cbLine(l) || !l.cb || l.hzTrip || !(Gm.lineCircuits(l, g.t) > 0)) return null;
  const r = Gm.lineStab(g, l);
  if (!r) return { sum: '発電所が 1 か所', body: '<p class="small">この網で動いている発電所は 1 か所だけなので、ほかの発電機と同期がずれることはない。</p>' };
  if (r.idle) return { sum: '加速しない', body: '<p class="small">いまの出力では、この線がショートしても加速する発電機はない。</p>' };
  const nm = (id) => esc(Gm.nodeOf(g, id).name), n = Gm.lineCircuits(l, g.t);
  const who = `${r.sites.map(nm).join('・')}（${r.plants.length} 台・${Gm.fmtKw(r.mw * 1000)}）`;
  const lim = Number.isFinite(r.cct) ? r.cct : 1.5, top = Math.max(r.sec, Math.min(lim, 1)) * 1.1;
  const bar = `<span class="gcbbar${r.ok ? '' : ' ng'}"><i style="width:${((r.sec / top) * 100).toFixed(1)}%"></i><b style="left:${((Math.min(lim, top) / top) * 100).toFixed(1)}%"></b></span>`;
  const left = Gm.stabGraceLeft(g);
  if (r.split) return { sum: '切り離される', body: `<p class="small">この線（1 回線）が切れると、${who}はほかの発電機とつながらなくなる。同期の問題ではなく、需要と供給の釣り合いで決まる。</p>` };
  const end = r.ok
    ? '<p class="small">切れるまでに限界を超えないので、揺れたあと同期を保つ。</p>'
    : `<p class="small">${r.none ? `切れたあとの ${n - 1} 回線では、いまの電気を送りきれない。` : '切れるまでに限界を超える。'}この線で事故が起きると、この発電機は<b class="gneg">脱調</b>して切り離され、${Gm.OOS_H}時間止まる</p>${sps ? '<p class="small">事故波及防止リレーがあるので、足りる分だけ先に切り離して、残りを守れることがある。</p>' : ''}`;
  return {
    sum: r.ok ? `限界 ${sec(r.cct)}` : '<b class="gneg">脱調する</b>',
    body: `<p class="small">${nm(r.town)}の側でショートしたとき（三相短絡）、いちばん加速するのは<b>${who}</b></p>
      <p class="small">切れるまで <b>${r.sec.toFixed(2)} 秒</b>（${Gm.CB_TYPES[Gm.cbKey(l, g.t)].name}） ・ 同期を保てる限界 <b class="${r.ok ? '' : 'gneg'}">${r.none ? 'なし' : sec(r.cct)}</b></p>${bar}
      ${end}${left > 0 && !r.ok ? `<p class="small">猶予のあいだは止まらない（あと ${Math.ceil(left / 24)} 日）</p>` : ''}
      ${stabSvg(r)}
      <p class="small">赤い面積でたまった勢いを、緑の面積で吸い取れれば戻る。${r.ok ? '' : '緑が足りない。'}いまの出力と流れでの値</p>`,
  };
}

// 脱調する線の一覧（運転のパネル）。なければ空
// 同じ時刻なら計算し直さない（大きい系統で重い）
let memo = {};
export function stabOverHtml(g) {
  if (memo.last !== g.last || memo.t !== g.t || memo.lines !== g.lines) memo = { last: g.last, t: g.t, lines: g.lines, list: Gm.stabOverList(g) };
  const list = memo.list;
  if (!list.length) return '';
  return `<div class="gcbover"><p class="small">事故のとき発電機が脱調する線 ${list.length} 本 ${info('stab')}</p>${list.slice(0, 8).map((x) => `<button class="btn small" data-goline="${x.line.id}">${esc(Gm.lineName(g, x.line))}<small>${x.none ? '切れたあと送りきれない' : `限界 ${sec(x.cct)}／切れるまで ${x.sec.toFixed(2)} 秒`}</small></button>`).join('')}${list.length > 8 ? `<p class="small">ほか ${list.length - 8} 本</p>` : ''}</div>`;
}
