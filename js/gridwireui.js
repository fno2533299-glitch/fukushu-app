// 1.60.0 電線の画面：線を引くカードの「電線」、線の詳細の 1 行、張り替えのシートの表
// 方針：選ぶ前に「こうすると得」は書かない。抵抗・送れる量・費用・損失の数字を並べるだけ
import * as Gm from './grid.js';
import { info } from './help.js';

const kw = (v) => Gm.fmtKw(v);
const r3 = (v) => String(Math.round(v * 10000) / 10000);

// 選べる電線（いま開いているもの。cur は開いていなくても出す）
export const wireChoices = (g, lc, kv, cur = 'cu') => Gm.wireList(kv).filter((w) => w === cur || Gm.wireOpen(g, lc, w).ok);
const wireBtns = (list, sel, kv) => `<div class="gseg gwires">${list.map((w) => `<button class="btn small ${w === sel ? 'on' : ''}" data-wire="${w}">${Gm.wireShort(w, kv)}</button>`).join('')}</div>`;

// 電線ごとの表。flow があれば「いまの流れでの損失」、なければ「いっぱいに流したときの損失」
function wireTable(list, sel, { kind, runKv = null, km, n = 1, flow = null }) {
  const kv = runKv || Gm.LINES[kind].kv;
  const rows = list.map((w) => {
    const l = { kind, runKv, wire: w }, cap = Gm.lineCap(l);
    const loss = flow != null ? kw(Gm.lineLoss(kind, km, n, flow.p, flow.q || 0, runKv, w)) : `${((Gm.lineLoss(kind, km, 1, cap, 0, runKv, w) / cap) * 100).toFixed(1)}%`;
    return `<tr${w === sel ? ' class="on"' : ''}><td>${Gm.wireShort(w, kv)}</td><td class="num">${r3(Gm.LINES[kind].r * Gm.wireR(w))}</td><td class="num">${kw(cap)}</td><td class="num">${Math.round(Gm.wireCost(w) * 100)}%</td><td class="num">${loss}</td></tr>`;
  }).join('');
  return `<table class="gwiretbl"><tr><th>電線</th><th class="num">抵抗<small>Ω/km</small></th><th class="num">送れる量<small>1 回線</small></th><th class="num">建設費</th><th class="num">損失<small>${flow != null ? 'いまの流れ' : 'いっぱいのとき'}</small></th></tr>${rows}</table>`;
}

// 線を引くカード：研究が終わるまでは何も出さない
export function wireBuildHtml(g, lc, { kind, runKv = null, km, wire = 'cu', cableKm = 0, open = false }) {
  const kv = runKv || Gm.LINES[kind].kv;
  if (Gm.LINES[kind].dc || kv < Gm.WIRE_KV || cableKm > 0) return '';
  const list = wireChoices(g, lc, kv);
  if (list.length < 2) return '';
  return `<details class="gopts gwireopts"${open ? ' open' : ''}><summary>電線：${Gm.wireName(wire, kv)}</summary>${wireBtns(list, wire, kv)}${wireTable(list, wire, { kind, runKv, km })}<p class="small">${info('wire')} 建設費は、${Gm.wireShort('cu', kv)}を 100% としたとき</p></details>`;
}

// 線の詳細の 1 行（66 kV 以上の架空の線だけ）
export function wireLine(l) {
  if (!Gm.wireLineOk(l)) return '';
  const kv = Gm.lineKv(l);
  return `<p class="small">電線：<b>${Gm.wireName(l.wire, kv)}</b>（${r3(Gm.LINES[l.kind].r * Gm.wireR(l.wire))} Ω/km）${info('wire')}</p>`;
}

// 張り替えのシートの中身（選んだ電線 sel）
export function rewireBody(g, lc, l, sel) {
  const kv = Gm.lineKv(l), cur = l.wire || 'cu', f = g.last?.lines?.[l.id];
  const list = wireChoices(g, lc, kv, cur);
  const flow = f && f.p > 0 ? { p: f.p, q: f.q || 0 } : null;
  const n = Math.max(1, Gm.lineCircuits(l, g.t));
  return `<p class="small">いま：${Gm.wireName(cur, kv)}・${l.n} 回線・${l.km.toFixed(1)} km</p>${wireBtns(list.filter((w) => w !== cur), sel, kv)}${wireTable(list, sel, { kind: l.kind, runKv: l.runKv || null, km: l.km, n, flow })}`;
}
