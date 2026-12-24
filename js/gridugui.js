// 1.61.0 地中ケーブルの画面：線を引くカードの「地中」と、線の詳細の 1 行
// 方針：選ぶ前に「こうすると得」は書かない。建設費・送れる量・故障の目安を並べるだけ
import * as Gm from './grid.js';
import { info } from './help.js';

const kw = (v) => Gm.fmtKw(v);
const NAME = { none: 'なし（架空）', town: '町の側だけ', all: 'ぜんぶ' };

// 選べる形がないとき（研究の前・66 kV 未満・海をこえる線）は何も出さない
export function ugBuildHtml(g, lc, { a, b, kind, run275, km, modes, sel = null, hz = 50, hazards = [], reactor = false, open = false }) {
  if (!modes.length) return '';
  const K = Gm.LINES[kind], kv = run275 ? 275 : K.kv, cap = Gm.lineCap({ kind, runKv: run275 ? 275 : null });
  const cur = sel || 'none';
  const rows = ['none', ...modes].map((m) => {
    const ugKm = m === 'none' ? 0 : Gm.ugKmOf(g, a, b, km, m);
    const l = { id: 'new', kind, km, ugKm, n: 1, hazards: ugKm >= km ? [] : hazards, opts: {}, optAt: {}, readyAt: 0 };
    const yr = (Gm.lineHazard(g, l, g.t, lc).perDay + Gm.ugFailRate(g, l, g.t, lc)) * Gm.YEAR_DAYS;
    return `<tr${m === cur ? ' class="on"' : ''}><td>${NAME[m]}</td><td class="num">${ugKm > 0 ? `${ugKm.toFixed(1)} km` : '—'}</td><td class="num">${Math.round(((km + (Gm.UG_K - 1) * ugKm) / km) * 100)}%</td><td class="num">${kw(cap * Gm.cableCapFactor(kv, cap, ugKm, hz, reactor))}</td><td class="num">${yr.toFixed(1)} 回</td></tr>`;
  }).join('');
  return `<details class="gopts gugopts"${open ? ' open' : ''}><summary>地中：${NAME[cur]}</summary><div class="gseg gwires">${['none', ...modes].map((m) => `<button class="btn small ${m === cur ? 'on' : ''}" data-ug="${m}">${NAME[m]}</button>`).join('')}</div>
    <table class="gwiretbl"><tr><th>地中</th><th class="num">長さ</th><th class="num">建設費</th><th class="num">送れる量<small>1 回線</small></th><th class="num">故障<small>1 年・1 回線</small></th></tr>${rows}</table>
    <p class="small">${info('ug')} 直るまで：地中 ${Gm.UG_DAYS} 日、架空 0.5〜2 日。故障は、いまの季節と天気での目安</p></details>`;
}

// 線の詳細の行（地中の部分のある線だけ）
export function ugLine(g, lc, l, hz, t) {
  if (!(l.ugKm > 0)) return '';
  const cap = Gm.lineCap(l), kv = Gm.lineKv(l), now = Gm.lineCapAt(l, hz, t);
  const re = Gm.optOn(l, 'reactor', t) ? '分路リアクトル稼働中' : l.opts?.reactor ? '分路リアクトル工事中' : `分路リアクトルなし（付けると ${kw(cap * Gm.cableCapFactor(kv, cap, l.ugKm, hz, true))}）`;
  return `<p class="small">地中ケーブル <b>${l.ugKm.toFixed(1)} km</b>${Gm.ugAll(l) ? '（ぜんぶ）' : `／${l.km.toFixed(1)} km`}：定格 1 回線 ${kw(cap)} → 充電電流で <b>${kw(now)}</b>（${Math.round((now / cap) * 100)}%） ・ ${re} ${info('ug')}</p>`;
}
export const ugFailText = (g, lc, l, t) => (l.ugKm > 0 ? ` ・ 地中の故障 1年に ${(Gm.ugFailRate(g, l, t, lc) * Gm.YEAR_DAYS).toFixed(1)}回ほど（直るまで ${Gm.UG_DAYS} 日）` : '');
