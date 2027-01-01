// 系統盤（1.87.0）の計算：地点をタイルに置き、線をタイルの上に通す。画面は gridboardui.js、下絵（町の場所・海岸線）は boardgeo.js
// 町の場所は決まっているので、線や発電所を足しても並びは変わらない。線は建てた順に通すので、前からある線もなるべく動かない
import * as Gm from './grid.js';
import { BOARD, BOARD_AT, BOARD_IN, BOARD_SPOT, BOARD_TOKYO } from './boardgeo.js';

const W = BOARD.w, H = BOARD.h, N = W * H, TK = BOARD_TOKYO;
export const BW = 4, SW = 2, TAGW = 5; // 町の母線・ほかの地点の母線・札の幅（タイル）
const IN = new Set(BOARD_IN);
export const inTokyo = (id) => IN.has(id);
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];

// 盤に出す地点：線・発電所・変電所などがある所
export function boardNodes(g) {
  const s = new Set();
  for (const l of g.lines) s.add(l.a), s.add(l.b);
  for (const h of g.hvdcs || []) s.add(h.a), s.add(h.b);
  for (const k of ['plants', 'fcs']) for (const p of g[k] || []) s.add(p.site);
  for (const k of ['subs', 'convs']) for (const p of g[k] || []) s.add(p.town);
  return [...s].filter((id) => BOARD_AT[id] || BOARD_SPOT[id]);
}
const inPanel = (x, y, m = 0) => x >= TK.x - m && y >= TK.y - m && x < TK.x + TK.w + m && y < TK.y + TK.h + m;

// 地点と線を置く → { node: Map(id → {x,y,w,town}), tags: [{key,x,y,w,to}], path: Map(線 id → [[x,y]…] の並び), tokyo }
export function boardLayout(g) {
  const ids = boardNodes(g), node = new Map(), tags = [], path = new Map();
  const lines = [...g.lines.map((l) => ({ id: l.id, a: l.a, b: l.b })), ...(g.hvdcs || []).map((h) => ({ id: h.id, a: h.a, b: h.b }))];
  const gen = new Set((g.plants || []).map((p) => p.site));
  const busy = new Uint8Array(N); // 1：名札など（線を通せない）・2：ほかの地点を置けない
  const rect = (x0, y0, w, h, v) => { for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) busy[y * W + x] |= v; };
  const clear = (x0, y0, w, h) => { if (x0 < 0 || y0 < 0 || x0 + w > W || y0 + h > H) return false; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (busy[y * W + x]) return false; return true; };
  const tokyo = ids.some((id) => IN.has(id));
  for (const [id, [x, y]] of Object.entries(BOARD_AT)) if (!IN.has(id)) rect(x - 1, y - 2, BW + 3, 6, 2); // まだ何もない町の場所も空けておく
  rect(TK.tag[0] - 1, TK.tag[1] - 1, TAGW + 2, 4, 2);
  rect(TK.x - 1, TK.y - 1, TK.w + 2, TK.h + 2, 2);
  const put = (id, x, y, town) => {
    const w = town ? BW : SW;
    node.set(id, { x, y, w, town });
    rect(x + (town ? 1 : 0), y + 1, 4, town ? 2 : 1, 1);
    if (town && gen.has(id)) rect(x, y - 1, 1, 1, 1);
  };
  for (const id of ids) if (BOARD_AT[id]) put(id, ...BOARD_AT[id], true);
  for (const id of ids) {
    if (BOARD_AT[id]) continue;
    const [sx, sy] = BOARD_SPOT[id];
    let best = null;
    for (let r = 0; r <= 40 && !(best && r * r > best[0]); r++) for (let y = sy - r; y <= sy + r; y++) for (let x = sx - r; x <= sx + r; x += Math.abs(y - sy) === r ? 1 : Math.max(1, 2 * r)) { const e = (x - sx) ** 2 + (y - sy) ** 2; if ((!best || e < best[0]) && clear(x - 1, y - 1, 6, 4)) best = [e, x, y]; }
    const [, x, y] = best || [0, sx, sy];
    put(id, x, y, false);
    rect(x - 1, y - 1, 6, 4, 2);
  }
  // 東京周辺の拡大図と外をつなぐ線：本州の側は「東京周辺」の札へ、拡大図の側はふちの「〇〇へ」の札へ
  const block = { x: TK.tag[0], y: TK.tag[1], w: TAGW, h: 2, blk: true }, outTag = new Map();
  const c0 = [TK.x + TK.w / 2, TK.y + TK.h / 2], edge = [];
  for (let y = TK.y; y <= TK.y + TK.h - 2; y += 3) edge.push([TK.x, y], [TK.x + TK.w - TAGW, y]);
  for (let x = TK.x + 7; x <= TK.x + TK.w - 2 * TAGW - 2; x += 7) edge.push([x, TK.y], [x, TK.y + TK.h - 2]);
  const tagOf = (to) => {
    if (outTag.has(to)) return outTag.get(to);
    const n = Gm.nodeOf(g, to), an = Math.atan2(n.y - 1147, n.x - 1056);
    let best = null;
    edge.forEach((e, i) => { if (!e) return; const d = Math.atan2((e[1] - c0[1]) / TK.h, (e[0] + 2 - c0[0]) / TK.w) - an, v = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); if (!best || v < best[0]) best = [v, i]; });
    if (!best) return null;
    const [x, y] = edge[best[1]], t = { x, y, w: BW, to };
    edge[best[1]] = null;
    rect(x, y + 1, TAGW, 1, 1); rect(x + BW, y, 1, 1, 1);
    outTag.set(to, t); tags.push(t);
    return t;
  };
  // ---- 線を通す（タイル × 向きの最短路。曲がり・交差は遠回りより高い。ほかの線と重なるのは最後の手） ----
  const M = N * 4, dist = new Float32Array(M), mark = new Int32Array(M), prev = new Int32Array(M), used = new Uint8Array(N), busAt = new Map(), port = new Set();
  let stamp = 0, loose = 0, cross = 0;
  const tiles = (n) => { const o = []; for (let y = n.y; y < n.y + (n.h || 1); y++) for (let x = n.x; x < n.x + n.w; x++) o.push(y * W + x); return o; };
  const own = (n) => { for (const t of tiles(n)) busAt.set(t, n); };
  for (const n of node.values()) own(n);
  if (tokyo) own(block);
  const route = (A, B, soft) => {
    stamp++;
    const Q = [], bx = B.x + B.w / 2, by = B.y + (B.h || 1) / 2;
    const push = (s, d, p) => { if (mark[s] === stamp && d >= dist[s]) return; mark[s] = stamp; dist[s] = d; prev[s] = p; const t = s >> 2, x = t % W, y = (t / W) | 0; const k = Math.round((d + Math.max(0, Math.abs(x - bx) - B.w / 2) + Math.max(0, Math.abs(y - by) - (B.h || 1) / 2)) * 2); (Q[k] ||= []).push(s, d); };
    for (const t of tiles(A)) for (let d = 0; d < 4; d++) { const x = (t % W) + DX[d], y = ((t / W) | 0) + DY[d]; if (x < 0 || y < 0 || x >= W || y >= H || busAt.get(y * W + x) === A || (!soft && port.has(t * 4 + d))) continue; push(t * 4 + d, 0, -2); }
    for (let k = 0; k < Q.length; k++) for (let q = 0; Q[k] && q < Q[k].length; q += 2) {
      const s = Q[k][q], d0 = Q[k][q + 1];
      if (d0 > dist[s]) continue;
      const t = s >> 2, d = s & 3;
      if (busAt.get(t) === B) { const o = []; for (let v = s; v >= 0; v = prev[v]) o.push(v); return o.reverse(); }
      const nx = (t % W) + DX[d], ny = ((t / W) | 0) + DY[d];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const u = ny * W + nx, bn = busAt.get(u);
      if (busy[u] & 1) continue;
      if (bn) { if (bn !== B || (!soft && port.has(u * 4 + ((d + 2) & 3)))) continue; push(u * 4 + d, d0 + 1, s); continue; }
      if (inPanel(nx, ny) !== !!(A.pan)) { if (inPanel(nx, ny, 1) !== !!A.pan) continue; }
      const f = used[u], same = d % 2 ? f & 2 : f & 1, cr = d % 2 ? f & 1 : f & 2, turn = f & 4;
      if ((same || turn) && !soft) continue;
      const c = d0 + 1 + (cr ? 6 : 0) + (same || turn ? 30 : 0);
      push(u * 4 + d, c, s);
      if (!f || soft) push(u * 4 + ((d + 1) & 3), c + 2, s), push(u * 4 + ((d + 3) & 3), c + 2, s);
    }
    return null;
  };
  const draw = (id, A, B) => {
    if (!A || !B || A === B) return;
    let P = route(A, B, false);
    if (!P) (P = route(A, B, true)), P && loose++;
    if (!P) return;
    port.add(P[0]);
    port.add((P.at(-1) >> 2) * 4 + (((P.at(-1) & 3) + 2) & 3));
    for (let k = 1; k < P.length - 1; k++) { const di = P[k - 1] & 3, o = P[k] & 3, t = P[k] >> 2; if (used[t]) cross++; used[t] |= di !== o ? 7 : o % 2 ? 2 : 1; }
    if (!path.has(id)) path.set(id, []);
    path.get(id).push({ q: P.map((s) => [(s >> 2) % W, ((s >> 2) / W) | 0]), a: A, b: B });
  };
  for (const n of node.values()) n.pan = inPanel(n.x, n.y);
  for (const l of lines) {
    const A = node.get(l.a), B = node.get(l.b);
    if (!A || !B) continue;
    const ia = IN.has(l.a), ib = IN.has(l.b);
    if (ia === ib) { draw(l.id, A, B); continue; }
    const t = tagOf(ia ? l.b : l.a);
    if (t) { t.pan = true; own(t); }
    draw(l.id, ia ? block : A, ia ? B : block);
    draw(l.id, ia ? A : t, ia ? t : B);
  }
  return { node, tags, path, block: tokyo ? block : null, loose, cross };
}
// 線や地点が変わったときだけ置き直す
let memo = { key: '', v: null };
export const boardKey = (g) => `${g.lines.map((l) => l.id).join()}|${(g.hvdcs || []).map((h) => h.id).join()}|${boardNodes(g).join()}|${[...new Set((g.plants || []).map((p) => p.site))].join()}`;
export function boardOf(g) {
  const key = boardKey(g);
  if (memo.key !== key) memo = { key, v: boardLayout(g) };
  return memo.v;
}

// ---- いまの値 ----
// 線：st は build（工事中）・work（工事で止めた）・down（止まっている）・dead（両端に電圧がない）・on。p は kW、to は流れる先の地点
export function boardLines(g) {
  const t = g.t, o = [];
  for (const l of g.lines) {
    const K = Gm.LINES[l.kind], f = g.last?.lines?.[l.id];
    const off = l.hzTrip || Gm.lineCircuits(l, t) <= 0, work = off && !l.hzTrip && !(l.downUntil > t) && l.upAt > t && !Gm.downCircuits(l, t).length; // work：昇圧・張り替えの工事で止めた線
    const st = l.readyAt > t ? 'build' : work ? 'work' : off ? 'down' : f && f.p > 1e-3 ? 'on' : 'dead';
    o.push({ id: l.id, kind: 'line', a: l.a, b: l.b, dc: !!K.dc, st, hzTrip: !!l.hzTrip, p: st === 'on' ? f.p : 0, util: st === 'on' ? f.util : 0, to: f?.to || l.b, left: Math.max(0, l.readyAt - t) });
  }
  for (const h of g.hvdcs || []) {
    const f = g.last?.hvdcs?.[h.id], st = h.readyAt > t ? 'build' : h.downUntil > t ? 'down' : f && f.totalKw > 0.5 ? 'on' : 'dead';
    o.push({ id: h.id, kind: 'hvdc', a: h.a, b: h.b, dc: true, hv: true, st, p: st === 'on' ? f.totalKw : 0, util: st === 'on' ? f.util || 0 : 0, to: f?.dir === 'b2a' ? h.a : h.b, left: Math.max(0, h.readyAt - t) });
  }
  return o;
}
// 町：v は電圧（pu。直流や計算していない町は null）、need・got は kW、out は停電、short は一部しか届いていない、bad は電圧が保てない（high／low）、relay は事故波及防止リレーで切った、dead は母線に電圧がない
export function boardTown(g, id) {
  const T = g.last?.towns?.[id], ac = g.acLast && g.acLast.t === g.last?.t ? g.acLast.towns : null, V = ac?.[id];
  const relay = (g.sps || []).some((x) => x.town === id && x.until > g.t);
  const need = T?.d || 0, got = need * (T?.r || 0), black = (g.black?.[id] || 0) > g.t;
  const cut = T ? need > 0 && got < need * 0.01 : relay, dead = black || !!(V?.collapse && V.why !== 'high' && cut) || !!(ac && !V && T && cut); // 計算した網に入っていない停電の町は、母線にも電圧がない
  const bad = !dead && V?.collapse ? (V.why === 'high' ? 'high' : 'low') : null; // 電圧が保てていない（電気はまだ届いている）
  return { v: V && !V.collapse ? V.v ?? null : null, V, need, got, relay, dead, bad, out: dead || cut, short: !dead && !cut && need > 1e-6 && got < need * 0.99 };
}
// 地方の差引：地方をまたぐ線と直流送電の合計（kW。＋は送る側）
const PREFS = [['北海道', '北海道'], ['東北', '青森岩手宮城秋田山形福島'], ['関東', '茨城栃木群馬埼玉千葉東京神奈川'], ['中部', '新潟富山石川福井山梨長野岐阜静岡愛知'], ['近畿', '三重滋賀京都大阪兵庫奈良和歌山'], ['中国', '鳥取島根岡山広島山口'], ['四国', '徳島香川愛媛高知'], ['九州', '福岡佐賀長崎熊本大分宮崎鹿児島沖縄']];
export const regionOfNode = (g, id) => { const p = (Gm.nodeOf(g, id)?.pref || '').replace(/[都府県]$/, ''); return PREFS.find(([, s]) => p && s.includes(p))?.[0] || ''; };
export function boardRegions(g, L = boardLines(g)) {
  const R = new Map(), add = (k, v) => k && R.set(k, (R.get(k) || 0) + v);
  for (const id of boardNodes(g)) add(regionOfNode(g, id), 0);
  for (const l of L) { if (l.st !== 'on') continue; const fr = l.to === l.a ? l.b : l.a, x = regionOfNode(g, fr), y = regionOfNode(g, l.to); if (x !== y) add(x, l.p), add(y, -l.p); }
  return PREFS.map(([k]) => k).filter((k) => R.has(k)).map((k) => [k, R.get(k)]);
}
