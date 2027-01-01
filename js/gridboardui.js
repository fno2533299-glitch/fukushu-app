// 系統盤の画面（1.87.0）：給電指令所から開く。自分の系統を、日本列島の形に並べた盤で見る。値は gridboard.js（見せるだけで、系統は変えない）
// 陸と海・線・町は SVG、流れの矢印は上に重ねた canvas（見えている所だけ描く）
import * as Gm from './grid.js';
import * as Bd from './gridboard.js';
import { BOARD, BOARD_AT, BOARD_LAND, BOARD_LAND_IN, BOARD_TOKYO } from './boardgeo.js';
import { utilTier, voltCls } from './gridmenu.js';
import { info } from './help.js';

const T = 13, TK = BOARD_TOKYO, FAR = 0.8, NEAR = 0.85, thick = (k) => clamp(0.85 / k, 1, 3.2); // タイルの大きさ（等倍のとき）・これより縮めたら文字を出さない
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pct = (u) => `${Math.round(u * 100)}%`;
const shortName = (g, id) => (Gm.nodeOf(g, id)?.name || id).replace(/（.*/, '');
const lineTitle = (g, l) => `${shortName(g, l.a)} ― ${shortName(g, l.b)}`;
// 直流送電は計画どおりの 100% が普通なので、100% を超えるまでは混んだ線に数えない（地図と同じ）
const tierOf = (l) => { const t = utilTier(l.util); return l.hv && t < 3 ? 0 : t; };
// 母線の色：電圧なし off・計算していない nov
const busCls = (s) => (s.dead ? 'off' : s.bad ? (s.bad === 'high' ? 'hi2' : 'lo2') : s.v != null ? voltCls(s.v) : 'nov');
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// 陸のタイル（行ごとの 空き,陸,空き,…）→ path
export function landPath(s, x0 = 0, y0 = 0) {
  const h = T / 2;
  let d = '';
  s.split(';').forEach((row, y) => { let x = 0; if (row) row.split(',').forEach((n, i) => { const v = parseInt(n, 36); if (i % 2) d += `M${x0 * T + x * h} ${y0 * T + y * h}h${v * h}v${h + 0.3}h-${v * h}z`; x += v; }); });
  return d;
}
let landD = null;
const land = () => (landD ||= [landPath(BOARD_LAND), landPath(BOARD_LAND_IN, TK.x, TK.y)]);

// ---- 警報：止まった線・停電・混んだ線・電圧。押すとその場所へ動く ----
export function boardAlerts(g, L, towns) {
  const al = [], more = (n, u) => (n > 1 ? ` ほか ${n - 1} ${u}` : '');
  for (const l of L) if (l.st === 'down') al.push({ c: 'off', n: `${lineTitle(g, l)} が停止${l.hzTrip ? '（周波数が違う）' : ''}`, v: '切', k: `l:${l.id}` });
  const off = towns.filter((x) => x.out);
  if (off.length) al.push({ c: 'off', n: `${shortName(g, off[0].id)}${more(off.length, '町')}が停電`, v: `${off.length} 町`, k: `n:${off[0].id}` });
  const sh = towns.filter((x) => x.short).sort((a, b) => a.got / a.need - b.got / b.need);
  if (sh.length) al.push({ c: 'ng', n: `${shortName(g, sh[0].id)}${more(sh.length, '町')}に一部しか届いていない`, v: pct(sh[0].got / sh[0].need), k: `n:${sh[0].id}` });
  for (const [b, c, n] of [['low', 'lo2', '低くなりすぎ'], ['high', 'hi2', '高くなりすぎ']]) { const x = towns.filter((y) => y.bad === b); if (x.length) al.push({ c, n: `${shortName(g, x[0].id)}${more(x.length, '町')}の電圧が${n}て、保てない`, v: `${x.length} 町`, k: `n:${x[0].id}` }); }
  for (const l of L.filter((x) => tierOf(x) > 1).sort((a, b) => b.util - a.util)) al.push({ c: `u${utilTier(l.util)}`, n: lineTitle(g, l), v: pct(l.util), k: `l:${l.id}` });
  const live = towns.filter((x) => x.v != null && !x.dead && !x.V?.noDem);
  const low = live.filter((x) => x.v < 0.95).sort((a, b) => a.v - b.v), hi = live.filter((x) => x.v > 1.05).sort((a, b) => b.v - a.v);
  if (low.length) al.push({ c: voltCls(low[0].v), n: `${shortName(g, low[0].id)}${more(low.length, '町')}の電圧が低い`, v: `${low[0].v.toFixed(2)} pu`, k: `n:${low[0].id}` });
  if (hi.length) al.push({ c: voltCls(hi[0].v), n: `${shortName(g, hi[0].id)}${more(hi.length, '町')}の電圧が高い`, v: `${hi[0].v.toFixed(2)} pu`, k: `n:${hi[0].id}` });
  for (const l of L) if (l.st === 'work') al.push({ c: 'nov', n: `${lineTitle(g, l)} を工事で止めている`, v: '工事', k: `l:${l.id}` });
  return al;
}
// ---- 盤の SVG と、流れ（canvas 用） ----
export function boardSvg(g, { sel = null, flash = null } = {}) {
  const B = Bd.boardOf(g), L = Bd.boardLines(g), towns = [...B.node].filter(([, n]) => n.town).map(([id]) => ({ id, ...Bd.boardTown(g, id) }));
  const W = BOARD.w * T, H = BOARD.h * T, o = [], up = [], tags = [], flow = [], c = (v) => v * T + T / 2;
  const [lm, li] = land(), used = B.node, pgen = new Set((g.plants || []).filter((p) => p.readyAt <= g.t).map((p) => p.site));
  o.push(`<defs><pattern id="gbt" width="${T}" height="${T}" patternUnits="userSpaceOnUse"><path d="M${T} 0V${T}H0" class="gb-seam"/></pattern></defs><rect width="${W}" height="${H}" class="gb-sea"/><path d="${lm}" class="gb-land"/>`);
  for (const [id, [x, y]] of Object.entries(BOARD_AT)) if (!used.has(id) && !Bd.inTokyo(id)) o.push(`<circle cx="${(x + 2) * T}" cy="${c(y)}" r="3" class="gb-none"/>`);
  if (B.block) o.push(`<rect x="${TK.x * T}" y="${TK.y * T}" width="${TK.w * T}" height="${TK.h * T}" class="gb-sea"/><path d="${li}" class="gb-land"/>`);
  o.push(`<rect width="${W}" height="${H}" fill="url(#gbt)"/>`);
  if (B.block) up.push(`<rect x="${TK.x * T}" y="${TK.y * T}" width="${TK.w * T}" height="${TK.h * T}" class="gb-frame"/><text x="${(TK.x + TK.w / 2) * T}" y="${TK.y * T - 8}" class="gb-cap">東京周辺</text>`);
  const busy = [...used.values()].map((n) => [n.x * T, n.y * T - T, 5 * T, (n.town ? 4 : 3) * T]);
  const order = L.slice().sort((a, b) => a.util - b.util);
  for (const l of order) for (const [pi, { q: raw, a, b }] of (B.path.get(l.id) || []).entries()) {
    const q = raw.map(([x, y]) => [c(x), c(y)]), d = `M${q.map((z) => z.join(' ')).join('L')}`, t = tierOf(l), on = l.st === 'on';
    const w = on ? 4 + 7 * Math.sqrt(Math.min(1, l.p / 150000)) : l.st === 'dead' ? 4 : 3, key = `l:${l.id}`;
    const cls = on ? (l.dc && t < 1 ? (l.hv ? 'hv' : 'dc') : `u${t}`) : l.st === 'work' ? 'build' : l.st;
    o.push(`<g class="gb-l ${cls}${flash?.has(l.id) ? ' gb-flash' : ''}">${sel === key ? `<path d="${d}" class="gb-selw" style="--w:${(w + 12).toFixed(1)}"/>` : ''}<path d="${d}" class="gb-case" style="--w:${(w + 3).toFixed(1)}"/><path d="${d}" class="gb-w" style="--w:${w.toFixed(1)}"/>`);
    for (const [e, f, n] of [[1, 0, a], [q.length - 2, q.length - 1, b]]) if (!n.blk && !n.to && l.st !== 'build') { const x = (q[e][0] + q[f][0]) / 2, y = (q[e][1] + q[f][1]) / 2; o.push(`<rect x="${x - 4}" y="${y - 4}" width="8" height="8" class="gb-cb"/>`); }
    o.push(`<path d="${d}" class="gb-hit" data-gbk="${esc(key)}"/></g>`);
    let hide = null;
    if ((on && t) || l.st === 'down' || l.st === 'build' || l.st === 'work') {
      let m = null;
      for (let k = 1; k < q.length - 1; k++) { const [x, y] = q[k]; let e = Math.abs(k - (q.length - 1) / 2) * 0.3; for (const [u, v, w2, h2] of busy) { const ox = Math.min(x + 18, u + w2) - Math.max(x - 18, u), oy = Math.min(y + 10, v + h2) - Math.max(y - 10, v); if (ox > 0 && oy > 0) e += 5 + (ox * oy) / 20; } if (!m || e < m[0]) m = [e, x, y, k]; }
      if (m) { hide = m[3] * T; busy.push([m[1] - 17, m[2] - 9, 34, 18]); tags.push(`<g class="gb-tag ${cls}" data-gbk="${esc(key)}"><rect x="${m[1] - 17}" y="${m[2] - 9}" width="34" height="18" rx="2"/><text x="${m[1]}" y="${m[2] + 4.5}">${on ? pct(l.util) : l.st === 'down' ? '停止' : '工事'}</text></g>`); }
    }
    if (on) {
      // 流れる先の側の端：拡大図をまたぐ線は、札（外側）か町かで決まる
      const ends = [l.a, l.b], toB = B.path.get(l.id).length > 1 ? toEnd(l, pi, a, b) : l.to === ends[1], xs = q.map((z) => z[0]), ys = q.map((z) => z[1]);
      flow.push({ q: toB ? q : q.slice().reverse(), n: (q.length - 1) * T, z: 2.2 + 3.6 * Math.sqrt(Math.min(1, l.p / 150000)), v: 8 + 75 * Math.min(1.2, l.util), hide: hide == null ? null : toB ? hide : (q.length - 1) * T - hide, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
    }
  }
  const names = []; // 縮めたときに出す名前（大きい町から、重ならない分だけ。size()）
  if (B.block) { const q = { x: (B.block.x + 2.5) * T, y: (B.block.y + 1) * T, n: 4, r: 99 }; names.push(q); up.push(`<text x="${q.x}" y="${q.y}" class="gb-far c" data-gbk="tokyo">東京周辺</text>`); }
  for (const [id, n] of used) {
    const x = n.x * T, y = n.y * T, nm = shortName(g, id), key = `n:${id}`, bw = n.w * T - 2, s = n.town ? towns.find((v) => v.id === id) : null;
    const cls = s ? busCls(s) : 'site', gen = pgen.has(id), fc = (g.fcs || []).some((f) => f.site === id && f.readyAt <= g.t);
    const gy = n.town ? y - 7 : y + 6.5, gx = x + 7;
    up.push(`<g class="gb-n" data-gbk="${esc(key)}"><rect x="${x}" y="${y - 2}" width="${5 * T}" height="${(n.town ? 3 : 2) * T}" fill="transparent"/><rect x="${x + 1}" y="${y + 1.5}" width="${bw}" height="10" class="gb-bus v-${cls}"/>${sel === key ? `<rect x="${x - 1}" y="${y - 1}" width="${bw + 4}" height="15" class="gb-seln"/>` : ''}${gen ? `<circle cx="${gx}" cy="${gy}" r="7.5" class="gb-gen"/><path d="M${gx - 4} ${gy}q2 -4 4 0t4 0" class="gb-sin"/>` : fc ? `<rect x="${gx - 7}" y="${gy - 7}" width="18" height="14" rx="2" class="gb-gen"/><text x="${gx + 2}" y="${gy + 4}" class="gb-fc">FC</text>` : ''}`);
    const nx = n.town ? x + T + 1 : x + 1, fit = nm.length > 4 ? ` textLength="${4 * T}" lengthAdjust="spacingAndGlyphs"` : '';
    up.push(`<text x="${nx}" y="${y + T + 11.5}" class="gb-name${n.town ? '' : ' s'}"${fit}>${esc(nm)}</text>`);
    if (s) up.push(`<text x="${nx}" y="${y + 2 * T + 10.5}" class="gb-pu${s.out || s.short || s.bad ? ' out' : ''}">${s.out ? '停電' : s.short ? `届 ${pct(s.got / s.need)}` : s.bad ? '保てない' : s.v != null ? s.v.toFixed(2) : ''}</text>`);
    if (n.town) { names.push({ x: gen ? x + 17 : x + 2 * T, y: y - 4, n: nm.length, gen, r: (Gm.nodeOf(g, id)?.size || 0) + (s.out || s.short || s.bad ? 9 : 0) }); up.push(`<text x="${gen ? x + 17 : x + 2 * T}" y="${y - 4}" class="gb-far${gen ? ' g' : ''}${s.out || s.short || s.bad ? ' out' : ''}">${esc(nm)}</text>`); }
    up.push('</g>');
  }
  for (const t of B.tags) up.push(`<g class="gb-to" data-gbk="n:${esc(t.to)}"><rect x="${t.x * T + 1}" y="${t.y * T - 4}" width="${5 * T - 2}" height="21" rx="3"/><text x="${t.x * T + 2.5 * T}" y="${t.y * T + 11}"${shortName(g, t.to).length > 3 ? ` textLength="${4.6 * T}" lengthAdjust="spacingAndGlyphs"` : ''}>${esc(shortName(g, t.to))}へ</text></g>`);
  if (B.block) up.push(`<g class="gb-to" data-gbk="tokyo"><rect x="${B.block.x * T}" y="${B.block.y * T - 4}" width="${5 * T}" height="34" rx="3"/><text x="${(B.block.x + 2.5) * T}" y="${B.block.y * T + 11}">東京周辺</text><text x="${(B.block.x + 2.5) * T}" y="${B.block.y * T + 24}" class="s">拡大図へ</text></g>`);
  return { svg: o.join('') + up.join('') + tags.join(''), W, H, flow, names, L, towns, B };
}
// 拡大図をまたぐ線の、path の b の側へ流れるか（1 本目は本州の側、2 本目は拡大図の側）
function toEnd(l, pi, a, b) {
  const outId = Bd.inTokyo(l.a) ? l.b : l.a, toOut = l.to === outId; // 外の町へ流れる
  if (pi === 0) return b.blk ? !toOut : toOut; // 本州の側：外の町 ― 札
  return b.to ? toOut : !toOut; // 拡大図の側：中の町 ― 「〇〇へ」
}
// 流れ：3 つ 1 組の矢印。大きさ＝流れる量、速さ＝使用率
export function paintFlow(c, flow, now, { k, x0, y0, w, h, dpr, far, col }) {
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  c.setTransform(dpr * k, 0, 0, dpr * k, -x0 * dpr, -y0 * dpr);
  c.fillStyle = col;
  const X0 = x0 / k, Y0 = y0 / k, X1 = (x0 + w) / k, Y1 = (y0 + h) / k, s = thick(k), gap = 42 * Math.min(2, s);
  for (const f of flow) {
    if (f.box[2] < X0 - 9 || f.box[0] > X1 + 9 || f.box[3] < Y0 - 9 || f.box[1] > Y1 + 9) continue;
    const z = Math.min(f.z * s, 8), o = ((now / 1000) * f.v * s) % gap;
    for (let s0 = o; s0 < f.n + gap; s0 += gap) for (let j = 0; j < 3; j++) {
      const at = s0 - j * (z + 2.4);
      if (at < 11 || at > f.n - 11 || (!far && f.hide != null && Math.abs(at - f.hide) < 20)) continue;
      const i = Math.floor(at / T), r = at / T - i, A = f.q[i], B = f.q[i + 1], dx = (B[0] - A[0]) / T, dy = (B[1] - A[1]) / T, x = A[0] + dx * T * r, y = A[1] + dy * T * r;
      c.globalAlpha = [1, 0.7, 0.4][j];
      c.beginPath();
      c.moveTo(x + dx * z * 0.8, y + dy * z * 0.8);
      c.lineTo(x - dx * z * 0.5 - dy * z * 0.75, y - dy * z * 0.5 + dx * z * 0.75);
      c.lineTo(x - dx * z * 0.5 + dy * z * 0.75, y - dy * z * 0.5 - dx * z * 0.75);
      c.fill();
    }
  }
}
const Z = { u: [[0, 0.5, '--gu0'], [0.5, 0.8, '--gu1'], [0.8, 1, '--gu2'], [1, 1.2, '--gu3'], [1.2, 1.3, '--gu4']], v: [[0.8, 0.9, '--gvlo2'], [0.9, 0.95, '--gvlo1'], [0.95, 1.05, '--gvok'], [1.05, 1.1, '--gvhi1'], [1.1, 1.2, '--gvhi2']] };
export function gaugeHtml(v, lo, hi, zones, label, val) {
  const a = (x) => Math.PI * (1 - clamp((x - lo) / (hi - lo), 0, 1)), P = (x, r) => `${(50 + r * Math.cos(a(x))).toFixed(1)} ${(48 - r * Math.sin(a(x))).toFixed(1)}`;
  return `<div class="gb-m"><svg viewBox="0 0 100 52" aria-hidden="true">${zones.map(([p, q, c]) => `<path d="M${P(p, 40)}A40 40 0 0 1 ${P(q, 40)}" fill="none" stroke="var(${c})" stroke-width="7"/>`).join('')}${v == null ? '' : `<path d="M50 48L${P(v, 36)}" class="gb-nd"/>`}<circle cx="50" cy="48" r="4" class="gb-hub"/></svg><b>${val}</b><small>${label}</small></div>`;
}
export function metersHtml(L, towns) {
  const u = Math.max(0, ...L.filter((l) => !l.hv || l.util > 1).map((l) => l.util)), vs = towns.filter((x) => x.v != null && !x.dead && !x.V?.noDem).map((x) => x.v), bad = towns.find((x) => x.bad)?.bad;
  const v = bad ? (bad === 'high' ? 1.2 : 0.8) : vs.length ? vs.reduce((a, x) => (Math.abs(x - 1) > Math.abs(a - 1) ? x : a)) : null;
  const need = towns.reduce((a, x) => a + x.need, 0), got = towns.reduce((a, x) => a + x.got, 0);
  return `${gaugeHtml(u, 0, 1.3, Z.u, '最も混む線', pct(u))}${gaugeHtml(v, 0.8, 1.2, Z.v, '最も外れた電圧', bad ? '保てない' : v == null ? '—' : `${v.toFixed(2)} pu`)}<div class="gb-m n"><small>ほしい電力</small><b>${Gm.fmtKw(need)}</b><small>届いた電力</small><b>${Gm.fmtKw(got)}</b></div>`;
}
export function regionsHtml(R) {
  if (R.length < 2) return '<p class="small">まだ 1 つの地方の中だけなので、差引はありません。</p>';
  const mx = Math.max(1, ...R.map(([, v]) => Math.abs(v)));
  return R.map(([k, v]) => `<div class="gb-r"><span>${k}</span><u><i style="${v >= 0 ? 'left:50%' : 'right:50%'};width:${((Math.abs(v) / mx) * 48).toFixed(1)}%"></i></u><b>${Math.abs(v) < 0.5 ? 'やりとりなし' : `${v > 0 ? '送る' : '受ける'} ${Gm.fmtKw(Math.abs(v))}`}</b></div>`).join('');
}
export function pickHtml(g, key, st) {
  const [kd, id] = [key[0], key.slice(2)];
  if (kd === 'l') {
    const l = st.L.find((x) => x.id === id);
    if (!l) return null;
    const nm = l.kind === 'hvdc' ? '直流送電' : Gm.lineShort(g.lines.find((x) => x.id === id));
    const s = l.st === 'on' ? `${esc(shortName(g, l.to === l.a ? l.b : l.a))} から ${esc(shortName(g, l.to))} へ <b>${Gm.fmtKw(l.p)}</b>、使用率 <b>${pct(l.util)}</b>。` : l.st === 'build' ? '工事中。' : l.st === 'work' ? '' : l.st === 'down' ? (l.hzTrip ? '周波数の違う網をつないだので、切れている。' : '止まっている。両端の遮断器が切れている。') : '電気は流れていない。';
    const ln = l.kind === 'line' ? g.lines.find((x) => x.id === id) : null, cs = ln && !l.hzTrip && st.lineStatus ? st.lineStatus(ln, g.t) : '送電中', more = cs === '送電中' ? '' : `${esc(cs)}。`; // 2 回線のうち 1 回線の停止・工事の残り時間など
    return { t: `${esc(lineTitle(g, l))}<small>${esc(nm)}</small>`, h: `<p>${l.st === 'build' && more ? '' : s}${more}</p>`, go: [l.kind, id] };
  }
  const s = st.towns.find((x) => x.id === id), nm = esc(Gm.nodeOf(g, id)?.name || id);
  const gens = (g.plants || []).filter((p) => p.site === id && p.readyAt <= g.t), out = gens.reduce((a, p) => a + (g.last?.plants?.[p.id] || 0), 0);
  const gt = gens.length ? `発電所の出力 <b>${Gm.fmtKw(out)}</b>。` : '';
  if (!s) return { t: nm, h: `<p>${gt || '送電線がつながっている地点。'}</p>`, go: ['node', id] };
  const w0 = !s.relay && (s.out || s.short) && g.last?.why?.[id] ? Gm.whyText(g, g.last.why[id]) : '', tail = w0 ? `${esc(w0)}。` : ''; // 届かない理由（町の詳細と同じ文）
  const why = s.dead ? '停電。母線に電圧がない。' : s.relay ? `${s.out ? '停電。' : ''}事故波及防止リレーが、ほかの線を守るために需要を切った。` : s.out ? '停電。母線に電圧はあるが、町に届いていない。' : s.bad ? `電圧が${s.bad === 'high' ? '高くなりすぎ' : '低くなりすぎ'}て、保てていない。` : s.short ? '一部しか届いていない。' : '';
  return { t: nm, h: `<p>${why}${tail}${s.v != null ? `母線の電圧 <b>${s.v.toFixed(3)} pu</b>。` : ''}${s.need > 0 ? `ほしい電力 <b>${Gm.fmtKw(s.need)}</b>、届いた電力 <b>${Gm.fmtKw(s.got)}</b>。` : ''}${gt}</p>`, go: ['node', id] };
}

// ============================ 画面 ============================
let active = null;
export function closeBoard() {
  if (!active) return;
  const a = active;
  active = null;
  clearInterval(a.timer);
  cancelAnimationFrame(a.raf);
  document.removeEventListener('keydown', a.onKey, true);
  a.ro.disconnect();
  a.ov.remove();
}
export function openBoard({ getGrid, onGo = null, lineStatus = null } = {}) {
  closeBoard();
  const S = { sel: null, k: 1, t: -1, key: '', all: false, regs: false, down: null, flash: null };
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gboard';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', '系統盤');
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head"><button class="back gm-back" type="button" data-gbclose>‹ 戻る</button><div class="gm-title"><b>系統盤${info('board')}</b><small data-gb="sub"></small></div></header>
    <div class="gb-top" data-gb="top"></div><div class="gb-al" data-gb="al"></div>
    <div class="gb-box"><div class="gb-sc" data-gb="sc" tabindex="0" aria-label="系統盤の図。上下左右に動かせます"><div class="gb-in" data-gb="in"><svg data-gb="svg" role="img" aria-label="日本列島の形に並べた、町の母線と送電線"></svg><canvas data-gb="cv" aria-hidden="true"></canvas></div></div>
      <div class="gb-zoom"><button type="button" data-gbz="in" aria-label="拡大">＋</button><button type="button" data-gbz="out" aria-label="縮小">−</button><button type="button" data-gbz="all">全体</button></div></div>
    <div class="gb-chips" data-gb="chips"></div><div class="gb-sheet" data-gb="sheet" aria-live="polite" hidden></div></div>`;
  document.body.append(ov);
  const $ = (n) => ov.querySelector(`[data-gb="${n}"]`), sc = $('sc'), box = $('in'), cv = $('cv'), cx = cv.getContext('2d');
  let touch = 0, st = null, C = { x: 0, y: 0, w: 0, h: 0 };
  const M = 90, dpr = () => Math.min(2, devicePixelRatio || 1);
  const kmin = () => Math.min(0.5, sc.clientWidth / st.W, sc.clientHeight / st.H);
  // 矢印の canvas は、見えている所のまわりだけ。はみ出しそうになったら置き直す（中身といっしょに動くので、ずれない）
  function placeCv(force) {
    const bw = st.W * S.k, bh = st.H * S.k, w = Math.min(bw, sc.clientWidth + 2 * M), h = Math.min(bh, sc.clientHeight + 2 * M), x = sc.scrollLeft, y = sc.scrollTop;
    if (!force && x >= C.x && y >= C.y && x + sc.clientWidth <= C.x + C.w + 1 && y + sc.clientHeight <= C.y + C.h + 1) return;
    C = { x: clamp(x - M, 0, Math.max(0, bw - w)), y: clamp(y - M, 0, Math.max(0, bh - h)), w, h };
    const d = dpr();
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) (cv.width = Math.round(w * d)), (cv.height = Math.round(h * d));
    cv.style.cssText = `left:${C.x}px;top:${C.y}px;width:${w}px;height:${h}px`;
    paint(calm() ? 400 : performance.now());
  }
  const paint = (now) => paintFlow(cx, st.flow, now, { k: S.k, x0: C.x, y0: C.y, w: C.w, h: C.h, dpr: dpr(), far: S.k < FAR, col: S.col });
  function size() {
    box.style.width = `${st.W * S.k}px`;
    box.style.height = `${st.H * S.k}px`;
    box.style.setProperty('--k', S.k);
    box.style.setProperty('--s', thick(S.k));
    box.classList.toggle('far', S.k < FAR);
    if (S.k >= FAR) return;
    const f = 12 / S.k, put = [], el = $('svg').querySelectorAll('.gb-far');
    st.names.map((q, i) => ({ ...q, x: q.gen ? q.x + (q.n * f) / 2 : q.x, i })).sort((a, b) => b.r - a.r).forEach((q) => {
      const w = (q.n * f) / 2 + f * 0.2, ok = !put.some((o) => Math.abs(o.x - q.x) < o.w + w && Math.abs(o.y - q.y) < f * 1.25);
      if (ok) put.push({ x: q.x, y: q.y, w });
      el[q.i].style.display = ok ? '' : 'none';
    });
  }
  // 盤の点（px、等倍）を画面の真ん中に
  function view(x, y, k = S.k) {
    S.k = clamp(k, kmin(), 1.6);
    size();
    sc.scrollLeft = x * S.k - sc.clientWidth / 2;
    sc.scrollTop = y * S.k - sc.clientHeight / 2;
    placeCv(true);
  }
  const center = () => [(sc.scrollLeft + sc.clientWidth / 2) / S.k, (sc.scrollTop + sc.clientHeight / 2) / S.k];
  function fit(ids, kmax = 1, k0 = 0) {
    const ns = ids.map((id) => st.B.node.get(id)).filter(Boolean);
    if (!ns.length) return view(st.W * 0.55, st.H * 0.45, 0);
    const x0 = Math.min(...ns.map((n) => n.x)) - 2, y0 = Math.min(...ns.map((n) => n.y)) - 3, x1 = Math.max(...ns.map((n) => n.x)) + 7, y1 = Math.max(...ns.map((n) => n.y)) + 5;
    view(((x0 + x1) / 2) * T, ((y0 + y1) / 2) * T, clamp(Math.min(sc.clientWidth / ((x1 - x0) * T), sc.clientHeight / ((y1 - y0) * T)), k0, kmax));
  }
  const fitTokyo = () => view((TK.x + TK.w / 2) * T, (TK.y + TK.h / 2) * T, NEAR);
  const outIds = () => [...st.B.node.keys()].filter((id) => !Bd.inTokyo(id));
  function fitAll() {
    if (!outIds().length) return fitTokyo();
    fit(outIds(), 1);
    if (st.B.block && S.k < 0.25) view(st.W / 2, st.H / 2, 0); // 全国のときは、東京周辺の拡大図も入れる
  }
  function go(key, scroll = true, tapY = 0) {
    S.sel = key;
    S.regs = false;
    render();
    if (!scroll) {
      const over = tapY - (sc.getBoundingClientRect().bottom - 50); // 下の説明に隠れるときだけ、上へ送る
      if (over > 0) sc.scrollTop += over;
      return placeCv(true);
    }
    const p = key[0] === 'l' ? st.B.path.get(key.slice(2))?.at(-1)?.q : null, n = key[0] === 'n' ? st.B.node.get(key.slice(2)) : null;
    const at = p ? p[p.length >> 1] : n ? [n.x + 2, n.y + 1] : null;
    if (at) view(at[0] * T, at[1] * T, Math.max(S.k, 0.9));
  }
  function render() {
    const g = getGrid();
    st = { ...boardSvg(g, { sel: S.sel, flash: S.flash }), lineStatus };
    $('svg').setAttribute('viewBox', `0 0 ${st.W} ${st.H}`);
    $('svg').innerHTML = st.svg;
    $('sub').textContent = `${shortName(g, g.ctrl?.site)}の給電指令所 ・ ${Math.floor(((g.t % 24) + 24) % 24)}時`;
    $('top').innerHTML = metersHtml(st.L, st.towns);
    const top = ov.querySelector('.gb-als')?.scrollTop || 0, al = boardAlerts(g, st.L, st.towns), show = S.all ? al : al.slice(0, 1);
    $('al').innerHTML = al.length
      ? `<div class="gb-als${S.all ? ' all' : ''}">${show.map((x) => `<button type="button" data-gbgo="${esc(x.k)}"><i class="v-${x.c}"></i><span>${esc(x.n)}</span><b>${x.v}</b></button>`).join('')}</div>${al.length > 1 ? `<button type="button" class="gb-more" data-gball aria-expanded="${S.all}">${S.all ? 'たたむ' : `ほか ${al.length - 1} 件`}</button>` : ''}`
      : '<p class="gb-ok"><i class="v-ok"></i>警報なし</p>';
    if (S.all && top) ov.querySelector('.gb-als').scrollTop = top;
    const R = Bd.boardRegions(g, st.L), inT = [...st.B.node.keys()].some((id) => Bd.inTokyo(id));
    $('chips').innerHTML = `<button type="button" data-gbreg aria-pressed="${S.regs}">地方の差引</button>${R.length > 1 ? R.map(([k]) => `<button type="button" data-gbfit="${k}">${k}</button>`).join('') : ''}${inT ? '<button type="button" data-gbfit="tokyo">東京周辺</button>' : ''}`;
    const sh = $('sheet'), p = S.sel ? pickHtml(g, S.sel, st) : null;
    sh.hidden = !p && !S.regs;
    if (p) sh.innerHTML = `<h3>${p.t}<button type="button" class="gp-x" data-gbx aria-label="閉じる">×</button></h3>${p.h}<button type="button" class="btn small" data-gbdetail>地図でくわしく見る</button>`;
    else if (S.regs) sh.innerHTML = `<h3>地方の差引<button type="button" class="gp-x" data-gbx aria-label="閉じる">×</button></h3>${regionsHtml(R)}`;
    S.go = p?.go;
    size();
  }
  // 系統の時間が進むか、建てたときだけ描き直す。新しく止まった線は点滅させる
  function tick() {
    if (!active || active.ov !== ov || !ov.isConnected || touch) return; // 指が触れている間に描き直すと、指を離したことが伝わらない
    const g = getGrid();
    if (!g) return closeBoard();
    const down = new Set(Bd.boardLines(g).filter((l) => l.st === 'down').map((l) => l.id)), key = `${g.t}|${Bd.boardKey(g)}|${[...down].join()}`;
    if (key === S.key) return;
    S.flash = S.down ? new Set([...down].filter((id) => !S.down.has(id))) : null;
    Object.assign(S, { key, down });
    render();
    S.flash = null;
    if (calm()) paint(400);
  }
  ov.addEventListener('click', (e) => {
    const q = (s) => e.target.closest(s);
    let b;
    if (q('[data-gbclose]')) return closeBoard();
    if (q('[data-gbx]')) return (S.sel = null), (S.regs = false), render();
    if (q('[data-gbdetail]')) { const go2 = S.go; closeBoard(); return go2 && onGo?.(...go2); }
    if (q('[data-gball]')) return (S.all = !S.all), render();
    if ((b = q('[data-gbgo]'))) return (S.all = false), go(b.dataset.gbgo);
    if (q('[data-gbreg]')) return (S.regs = !S.regs), (S.sel = null), render();
    if ((b = q('[data-gbfit]'))) { const r = b.dataset.gbfit; return r === 'tokyo' ? fitTokyo() : fit(outIds().filter((id) => Bd.regionOfNode(getGrid(), id) === r), 1, NEAR); }
    if ((b = q('[data-gbz]'))) { const z = b.dataset.gbz; if (z === 'all') return fitAll(); return view(...center(), S.k * (z === 'in' ? 1.5 : 1 / 1.5)); }
    if ((b = q('[data-gbk]'))) { const k = b.dataset.gbk; if (k === 'tokyo') return fitTokyo(); return S.sel === k ? ((S.sel = null), render()) : go(k, !!b.closest('.gb-to'), e.clientY); }
  });
  // 2 本の指で拡大・縮小（動かしている間は絵を伸び縮みさせ、離したときに描き直す）
  let pin = null;
  for (const e of ['touchstart', 'touchend', 'touchcancel']) sc.addEventListener(e, (x) => { touch = x.touches.length; }, { passive: true });
  const two = (e) => { const [a, b] = e.touches, r = sc.getBoundingClientRect(); return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top }; };
  sc.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { const p = two(e); pin = { ...p, r: 1, bx: (sc.scrollLeft + p.x) / S.k, by: (sc.scrollTop + p.y) / S.k, ex: p.x, ey: p.y }; } }, { passive: true });
  sc.addEventListener('touchmove', (e) => {
    if (!pin || e.touches.length !== 2) return;
    e.preventDefault();
    const p = two(e);
    pin.r = clamp(p.d / pin.d, kmin() / S.k, 1.6 / S.k);
    (pin.ex = p.x), (pin.ey = p.y);
    box.style.transformOrigin = `${pin.bx * S.k}px ${pin.by * S.k}px`;
    box.style.transform = `translate(${p.x - pin.x}px,${p.y - pin.y}px) scale(${pin.r})`;
  }, { passive: false });
  const endPin = (e) => {
    if (!pin || e.touches.length > 1) return;
    const p = pin;
    pin = null;
    box.style.transform = '';
    const k = S.k * p.r;
    view(p.bx + (sc.clientWidth / 2 - p.ex) / k, p.by + (sc.clientHeight / 2 - p.ey) / k, k);
  };
  sc.addEventListener('touchend', endPin);
  sc.addEventListener('touchcancel', endPin);
  sc.addEventListener('scroll', () => placeCv(false), { passive: true });
  const onKey = (e) => e.key === 'Escape' && !document.querySelector('.helppop') && closeBoard(), ro = new ResizeObserver(() => st && placeCv(true)); // 説明を開け閉めしたとき・向きを変えたとき
  document.addEventListener('keydown', onKey, true);
  S.col = getComputedStyle(ov).getPropertyValue('--gbarrow').trim() || '#fff';
  active = { ov, onKey, ro, timer: setInterval(tick, 1000), raf: 0 };
  tick();
  fitAll();
  ro.observe(sc);
  ov.querySelector('[data-gbclose]').focus({ preventScroll: true });
  let last = 0;
  const loop = (now) => {
    if (!active || active.ov !== ov) return;
    active.raf = requestAnimationFrame(loop);
    if (now - last < 30 || calm() || document.hidden || pin) return;
    last = now;
    paint(now);
  };
  active.raf = requestAnimationFrame(loop);
  return true;
}
