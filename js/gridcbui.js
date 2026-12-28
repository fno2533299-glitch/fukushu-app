// 1.63.0 短絡電流と遮断器の画面：線の詳細・取り替えのシート・建てる前の 1 行・足りない線の一覧
// 方針：選ぶ前に「こうすると得」は書かない。短絡電流と切れる電流の数字を並べるだけ
import * as Gm from './grid.js';
import { info } from './help.js';

const ka = (v) => `${v.toFixed(1)} kA`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const nm = (g, id) => esc(Gm.nodeOf(g, id).name);
const bar = (v, lim) => {
  const top = Math.max(v, lim) * 1.08;
  return `<span class="gcbbar${v > lim ? ' ng' : ''}"><i style="width:${((v / top) * 100).toFixed(1)}%"></i><b style="left:${((lim / top) * 100).toFixed(1)}%"></b></span>`;
};
const srcName = (f, g) => `${nm(g, f.site)}の${f.type === 'sync' ? '同期調相機' : Gm.PLANTS[f.type].short || Gm.PLANTS[f.type].name}`;

// 線の詳細の見出しの中身。{ sum, body }。66 kV 未満と直流は null
export function cbSec(g, l) {
  if (!Gm.cbLine(l) || !l.cb) return null;
  const s = Gm.cbState(g, l, { t: g.t }), C = Gm.CB_TYPES[Gm.cbKey(l, g.t)], kv = Gm.lineKv(l);
  const rows = s.ends.map((e) => `<div class="gcbend"><p class="small"><b>${nm(g, e.town)}</b>の側：短絡電流 <b class="${e.ka > s.ka ? 'gneg' : ''}">${ka(e.ka)}</b></p>${bar(e.ka, s.ka)}</div>`).join('');
  const top = s.ends[0].ka >= s.ends[1].ka ? s.ends[0] : s.ends[1];
  // 同じ地点の同じ種類の発電機はまとめる
  const by = new Map();
  for (const f of top.from) { const k = srcName(f, g), o = by.get(k) || { n: 0, mva: 0 }; (o.n++, (o.mva += f.mva)); by.set(k, o); }
  const src = [...by].sort((a, b) => b[1].mva - a[1].mva);
  const list = src.slice(0, 4).map(([k, o]) => `${k}${o.n > 1 ? ` ${o.n} 台` : ''} ${ka(Gm.kaOf(o.mva, kv))}`).join('、');
  const pz = (top.z * 100).toPrecision(4);
  const calc = top.mva > 0
    ? `<p class="small">${nm(g, top.town)}の側の計算（100 MVA 基準）：%Z ＝ <b>${pz}%</b>${top.zt ? `（うち、高い電圧との間の変圧器 ${(top.zt * 100).toFixed(1)}%）` : ''} → 短絡容量 100 MVA × 100 ÷ ${pz} ＝ ${Math.round(top.mva).toLocaleString('ja-JP')} MVA → ÷（√3 × ${kv} kV）＝ ${ka(top.ka)}</p><p class="small">電流のもと：${list}${src.length > 4 ? ` ほか ${src.length - 4} か所` : ''}</p>`
    : '<p class="small">発電機につながっていない</p>';
  const work = l.cbNext && l.cbAt > g.t ? `<p class="small">${Gm.CB_TYPES[l.cbNext].name}に取り替えの工事中（あと ${Math.ceil(l.cbAt - g.t)}時間）</p>` : '';
  return {
    sum: s.over ? `<b class="gneg">足りない</b>` : `${ka(s.max)}／${s.ka} kA`,
    body: `<p class="small">遮断器：<b>${C.name}</b>（切れる電流 ${s.ka} kA）</p>${rows}${s.over ? `<p class="small">この線で事故が起きると切れず、${s.ends.filter((e) => e.ka > s.ka).map((e) => nm(g, e.town)).join('と')}につながる線が ${Gm.CB_BACKUP_H}時間、この線は ${Gm.CB_BROKEN_H / 24}日止まる</p>` : ''}${calc}${work}<button class="btn small" data-cbswap>遮断器を取り替える</button>`,
  };
}

// 取り替えのシートの中身
export function cbSwapBody(g, lc, l, sel) {
  const cur = Gm.cbKey(l, g.t), s = Gm.cbState(g, l, { t: g.t });
  const rows = [cur, ...Gm.cbUps(g, lc, l)].map((k) => {
    const C = Gm.CB_TYPES[k], q = k === cur ? null : Gm.quoteCb(g, lc, l.id, k);
    return `<tr${k === sel ? ' class="on"' : ''}><td>${C.name}</td><td class="num">${k === cur ? s.ka : C.ka} kA</td><td class="num">${Gm.CB_SEC[k].toFixed(2)} 秒</td><td class="num gnw">${k === cur ? 'いま' : q.ok ? `${q.cost.toLocaleString('ja-JP')} コイン` : '—'}</td></tr>`;
  }).join('');
  return `<p class="small">${s.ends.map((e) => `${nm(g, e.town)}の側の短絡電流 <b>${ka(e.ka)}</b>`).join(' ・ ')}</p>
    <table class="gwiretbl"><tr><th>遮断器</th><th class="num">切れる<br>電流</th><th class="num">切れる<br>まで</th><th class="num">費用</th></tr>${rows}</table>`;
}

// 建てる前：いちばん大きく変わる所と、足りなくなる遮断器の数。小さいうちは出さない
export function cbPreviewHtml(g, add) {
  const list = Gm.cbPreview(g, add);
  if (!list?.length) return '';
  const near = list.filter((x) => x.to > x.ka * 0.5 && x.to > x.from + 0.05);
  if (!near.length) return '';
  const top = near.reduce((a, b) => (b.to / b.ka > a.to / a.ka ? b : a));
  const over = near.filter((x) => x.over);
  return `<p class="small gcbpre">短絡電流：${nm(g, top.town)}（${top.kv} kV）で ${top.from > 0 ? `${ka(top.from)} → ` : ''}<b class="${top.over ? 'gneg' : ''}">${ka(top.to)}</b>（遮断器 ${top.ka} kA）${over.length ? ` ・ 切れる電流を超える遮断器 ${over.length} か所` : ''} ${info('cb')}</p>`;
}

// 足りない線の一覧（運転のパネル）。なければ空
export function cbOverHtml(g) {
  const list = Gm.cbOverList(g, { t: g.t });
  if (!list.length) return '';
  return `<div class="gcbover"><p class="small">遮断器の切れる電流を超えている線 ${list.length} 本 ${info('cb')}</p>${list.slice(0, 8).map((x) => `<button class="btn small" data-goline="${x.line.id}">${esc(Gm.lineName(g, x.line))}<small>${ka(x.max)}／${x.ka} kA</small></button>`).join('')}${list.length > 8 ? `<p class="small">ほか ${list.length - 8} 本</p>` : ''}</div>`;
}
