// 動く系統の画面のうち、画面に依存しない部分（1.5.2。テストできるように分けた）
// 地点のメニュー（SAO 風）の項目と位置の計算、したことの表示の文、工事の完成の見つけ方、チュートリアルの手順と練習の島
// 地点・手順はデータなので、1.6.0（日本列島）では中身を差し替えるだけでよい
import * as Gm from './grid.js';
import * as J from './gridjapan.js';
import * as Ms from './gridmission.js';

const eraName = (n) => Gm.ERAS[Math.min(n, Gm.ERAS.length) - 1].name;

// 種類ごとの「建てられるか」（場所によらない条件：時代・学習の単元・設計図）。kind：plant・line・sub・conv・fc・hvdc
export function typeStatus(lc, kind, key, g = null) {
  // 1.15.0 給電指令所・マイクロ波：時代は系統の時代（G.era）で見る。試作はない
  if (kind === 'ctrl' || kind === 'link') {
    const D = kind === 'ctrl' ? Gm.CTRL : Gm.MICRO;
    if ((g?.era ?? lc.era) < D.era) return { ok: false, era: true, why: `まだ先の時代の設備（${eraName(D.era)}から）` };
    const gc = Gm.gateCheck(lc, D.gates);
    if (gc) return gc;
    if (kind === 'link') {
      const tc = Gm.techCheck(g, lc, { micro: true }, false);
      if (tc) return tc;
    }
    if (kind === 'ctrl' && g?.ctrl) return { ok: false, why: `指令所は系統に 1 か所（もう${Gm.ctrlName(g)}がある）`, one: true };
    return { ok: true, proto: false };
  }
  if (kind === 'lab') {
    if ((g?.era ?? lc.era) < Gm.LAB.era) return { ok: false, era: true, why: `まだ先の時代の設備（${eraName(Gm.LAB.era)}から）` };
    if ((g?.labs || []).length >= Gm.LAB.max) return { ok: false, max: true, why: `研究所は系統に ${Gm.LAB.max} つまで` };
    return { ok: true, proto: false };
  }
  const D = kind === 'plant' ? Gm.PLANTS[key] : kind === 'line' ? Gm.LINES[key] : kind === 'conv' ? Gm.CONVS[key] : kind === 'fc' ? Gm.FCS[key] : kind === 'hvdc' ? Gm.HVDC : Gm.TR;
  const level = kind === 'line' ? D.level || 0 : 0;
  const st = Gm.eraStatus(g || lc, D.era, level, lc);
  if (st === 'no') return { ok: false, era: true, why: `まだ先の時代の設備（${eraName(D.era)}${level ? `・Lv${level}` : ''}から）` };
  const gc = Gm.gateCheck(lc, D.gates || [], !!D.masteredGate);
  if (gc) return gc;
  const proto = st === 'proto';
  const query = kind === 'plant' ? { plant: key } : kind === 'line' ? { line: key } : kind === 'conv' ? { conv: key } : kind === 'fc' ? { fc: key } : null;
  const tc = query ? Gm.techCheck(g, lc, query, proto) : null;
  if (tc) return tc;
  if (D.blueprint && !lc.blueprint[D.blueprint]) {
    if (kind === 'line' && key === 'ac500' && lc.blueprint?.line275) return { ok: true, proto: st === 'proto', run275Only: true };
    return { ok: false, why: `設計図「${Gm.BLUEPRINTS[D.blueprint].name}」がない（試験レベルに正解するか、関係する外部試験で満点の3割以上）`, blueprint: D.blueprint };
  }
  return { ok: true, proto: st === 'proto' };
}

// ---- 地点のメニューの項目 ----
// メニューに出す短い名前（丸いボタンの横の文字）
export const SHORT = { pv: '太陽光', wind: '風力', owind: '洋上風力', bess: '蓄電池', dcCoal: '直流の火力', acCoal: '石炭火力', bigCoal: '大型火力', oilFire: '重油火力', lngFire: 'LNG 火力', ccFire: 'コンバインド', bio: 'バイオマス', nuclear: '原子力', geo: '地熱', ror: '水力 流れ込み', pond: '水力 調整池', dam: '水力 ダム', pumped: '揚水', tr: '変圧器', lab: '研究所', rotary: '回転変流機', mercury: '水銀整流器', fcMercury: 'FC（水銀）', fcThyristor: 'FC（サイリスタ）' };
// その地点で建てられる種類（時代が先すぎるものは出さない。学習の条件を満たさないものは灰色 ok: false）
export function buildChoices(g, lc, id) {
  const n = Gm.nodeOf(g, id);
  const out = [];
  for (const [k, D] of Object.entries(Gm.PLANTS)) {
    if (!Gm.siteAllows(g, k, id)) continue;
    const st = typeStatus(lc, 'plant', k, g);
    if (st.era) continue;
    out.push({ kind: 'plant', key: k, name: SHORT[k] || D.short, st });
  }
  if (Gm.fcSiteAllows(g, id)) {
    for (const [k, D] of Object.entries(Gm.FCS)) {
      const fst = typeStatus(lc, 'fc', k, g);
      if (fst.era) continue;
      out.push({ kind: 'fc', key: k, name: SHORT[k] || D.short, st: fst });
    }
  }
  if (n.town) {
    const st = typeStatus(lc, 'sub', 'tr', g);
    if (!st.era) out.push({ kind: 'sub', key: 'tr', name: SHORT.tr, st });
    // 1.10.4 電鉄用の変換所（回転変流機・水銀整流器）：変圧器がある町で、時代が先すぎないもの
    for (const [k, D] of Object.entries(Gm.CONVS)) {
      const cst = typeStatus(lc, 'conv', k, g);
      if (cst.era) continue;
      out.push({ kind: 'conv', key: k, name: SHORT[k] || D.short, st: cst });
    }
    // 1.6.1：力率の悪い工場の需要（まだ進相コンデンサがない）がある町は、変圧器の並びに「進相コンデンサ」も（押すと今のシート）
    const caps = capLoads(g, id);
    const cst = Gm.gateCheck(lc, ['pf'], true) || { ok: true };
    for (const ld of caps) out.push({ kind: 'cap', key: ld.id, name: '進相コンデンサ', tag: caps.length > 1 ? `工場 ${Gm.fmtKw(ld.kw)}` : '', st: cst });
    // 1.15.0 給電指令所（系統に 1 か所。動いている変圧器のある町）
    const kst = typeStatus(lc, 'ctrl', 'ctrl', g);
    if (!kst.era && !g.ctrl) out.push({ kind: 'ctrl', key: 'ctrl', name: '給電指令所', st: kst.ok ? (Gm.quoteCtrl(g, lc, { town: id }).ok ? kst : { ok: false, why: Gm.quoteCtrl(g, lc, { town: id }).why }) : kst });
    // 1.25.0 研究所（系統に 3 つまで。明治後期から）
    const lst = typeStatus(lc, 'lab', 'lab', g);
    if (!lst.era) out.push({ kind: 'lab', key: 'lab', name: Gm.labName(g?.era || 1), st: lst.ok ? (Gm.quoteLab(g, lc, { site: id }).ok ? lst : { ok: false, why: Gm.quoteLab(g, lc, { site: id }).why }) : lst });
  }
  return out;
}
// 進相コンデンサを付けられる需要（力率の悪い工場で、まだ付けていないもの）
export const capLoads = (g, id) => g.loads.filter((l) => l.town === id && Gm.LOADS[l.type].pfFixed && !l.cap);
// その地点から引ける線の種類（直流は町と町の間だけ）
export function lineChoices(g, lc, id) {
  const n = Gm.nodeOf(g, id);
  const out = [];
  for (const [k, K] of Object.entries(Gm.LINES)) {
    if (K.dc && !n.town) continue;
    const st = typeStatus(lc, 'line', k, g);
    if (st.era) continue;
    out.push({ kind: 'line', key: k, name: K.short, st });
  }
  const hst = typeStatus(lc, 'hvdc', 'hvdc', g);
  if (!hst.era) out.push({ kind: 'hvdc', key: 'hvdc', name: Gm.HVDC.short, st: hst });
  // 1.15.0 マイクロ波の回線（送電線と別。どの 2 地点でも）
  const kst = typeStatus(lc, 'link', 'micro', g);
  if (!kst.era) out.push({ kind: 'link', key: 'micro', name: 'マイクロ波', st: kst });
  return out;
}
// その地点で撤去できる設備（発電所・変圧器・電鉄用の変換所・FC・直流送電）
export function removables(g, id) {
  return [
    ...g.plants.filter((p) => p.site === id).map((p) => ({ kind: 'plant', id: p.id, name: `${Gm.PLANTS[p.type].short} ${Gm.fmtKw(p.kw)}` })),
    ...g.subs.filter((s) => s.town === id).map((s) => ({ kind: 'sub', id: s.id, name: `変圧器 ${s.mva} MVA` })),
    ...(g.convs || []).filter((c) => c.town === id).map((c) => ({ kind: 'conv', id: c.id, name: `${Gm.CONVS[c.type].short} ${Gm.fmtKw(c.kw)}` })),
    ...(g.fcs || []).filter((f) => f.site === id).map((f) => ({ kind: 'fc', id: f.id, name: `${Gm.FCS[f.type].short} ${Gm.fmtKw(f.kw)}` })),
    ...(g.hvdcs || []).filter((h) => h.a === id || h.b === id).map((h) => ({ kind: 'hvdc', id: h.id, name: `${Gm.hvdcName(g, h)} ${Gm.fmtKw(h.kw)}` })),
    ...(g.ctrl?.site === id ? [{ kind: 'ctrl', id: g.ctrl.id, name: '給電指令所' }] : []),
    ...(g.labs || []).filter((l) => l.site === id).map((l) => ({ kind: 'lab', id: l.id, name: Gm.labName(g?.era || 1) })),
    ...(g.links || []).filter((k) => k.a === id || k.b === id).map((k) => ({ kind: 'link', id: k.id, name: `${Gm.linkName(g, k)}` })),
  ];
}
export function incidentsAt(g, id) {
  const plants = new Set(g.plants.filter((p) => p.site === id).map((p) => p.id));
  const subs = new Set(g.subs.filter((s) => s.town === id).map((s) => s.id));
  const convs = new Set((g.convs || []).filter((c) => c.town === id).map((c) => c.id));
  const fcs = new Set((g.fcs || []).filter((f) => f.site === id).map((f) => f.id));
  const hvdcs = new Set((g.hvdcs || []).filter((h) => h.a === id || h.b === id).map((h) => h.id));
  const links = new Set((g.links || []).filter((k) => k.a === id || k.b === id).map((k) => k.id));
  return g.incidents.filter((i) => i.town === id || plants.has(i.plant) || subs.has(i.sub) || convs.has(i.conv) || fcs.has(i.fc) || hvdcs.has(i.hvdc) || links.has(i.link));
}
// 地点を押したときのメニュー：建設・線を引く・町を見る（町だけ）・詳細・撤去・事故（あるものだけ）
export function nodeMenu(g, lc, id) {
  const items = [];
  if (buildChoices(g, lc, id).length) items.push({ k: 'build', label: '建設', branch: true });
  if (lineChoices(g, lc, id).length) items.push({ k: 'line', label: '線を引く', branch: true });
  if (Gm.nodeOf(g, id)?.town) items.push({ k: 'town', label: '町を見る' });
  if ((g.plants || []).some((p) => p.site === id && Gm.plantViewable(p))) items.push({ k: 'plant', label: '発電所を\n見る' }); // 1.35.0（火力があるとき）
  if (g.ctrl?.site === id) items.push({ k: 'ctrl', label: '指令所' }); // 1.15.0
  items.push({ k: 'detail', label: '詳細' });
  const rm = removables(g, id);
  if (rm.length) items.push({ k: 'rm', label: '撤去', branch: rm.length > 1 });
  if (incidentsAt(g, id).length) items.push({ k: 'inc', label: '事故', alert: true });
  return items;
}
// 線を押したときのメニュー（線の中ほど）：回線の増設・対策を足す（1.6.1。まだ付けていない対策がある交流の線）・詳細・撤去
export function lineMenu(g, lc, id) {
  return [
    { k: 'circ', label: '回線の増設' },
    ...(g && Gm.optChoices(g, lc, id).length ? [{ k: 'opt', label: '対策を足す' }] : []),
    { k: 'detail', label: '詳細' },
    { k: 'rm', label: '撤去' },
  ];
}
// 直流の線を押したときのメニュー：対策を足す（海底ケーブルのみ）・詳細・撤去・事故（あれば）
export function hvdcMenu(g, lc, id) {
  const items = [
    ...(g && Gm.hvdcOptChoices(g, lc, id).length ? [{ k: 'opt', label: '対策を足す' }] : []),
    { k: 'detail', label: '詳細' },
    { k: 'rm', label: '撤去' },
  ];
  if (g?.incidents?.some((i) => i.hvdc === id)) items.push({ k: 'inc', label: '事故', alert: true });
  return items;
}
// 枝分かれの中身
export function branchItems(g, lc, sel, k) {
  if (k === 'build') return buildChoices(g, lc, sel.id).map((c) => ({ ...c, b: `${c.kind}:${c.key}`, ok: c.st.ok }));
  if (k === 'line') return lineChoices(g, lc, sel.id).map((c) => ({ ...c, b: `${c.kind}:${c.key}`, ok: c.st.ok }));
  if (k === 'rm') return removables(g, sel.id).map((r) => ({ ...r, b: `rm:${r.kind}:${r.id}`, ok: true }));
  return [];
}

// ---- メニューの位置（画面からはみ出さない） ----
// 押す場所は 44pt 以上（丸いボタン 48px）。文字はボタンの外側に置く
// 1.15.4：間を詰めるのは 4px まで（くっつくと押し間違えやすい）。1 列に入らないときは列を増やす（layout）
export const MENU = { btn: 48, gap: 8, minGap: 4, labelW: 84, minLabelW: 52, off: 30, margin: 8, colGap: 12 };
export const colWidth = (m = MENU, lw = m.labelW) => m.btn + 6 + lw;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// 1 列に入るボタンの数（地図の高さから。間は詰めても minGap まで）
export const perColumn = (h, m = MENU) => Math.max(1, Math.floor((h - 2 * m.margin + m.minGap) / (m.btn + m.minGap)));
// 縦に並べる：yStart から下に count 個（はみ出すときは上へずらし、それでも入らなければ間を詰める）
function stackFrom(yStart, count, h, m) {
  if (count <= 0) return [];
  const avail = h - 2 * m.margin;
  let gap = m.gap;
  if (count > 1 && count * m.btn + (count - 1) * gap > avail) gap = Math.max(m.minGap, (avail - count * m.btn) / (count - 1));
  const H = count * m.btn + (count - 1) * gap;
  const y0 = H > avail ? m.margin : clamp(yStart, m.margin, h - m.margin - H);
  return Array.from({ length: count }, (_, i) => y0 + i * (m.btn + gap));
}
// 縦に並べる：中心 cy のまわりに n 個。画面の上下からはみ出す分はずらし、それでも入らなければ間を詰める
function stack(cy, n, h, m) {
  const avail = h - 2 * m.margin;
  let gap = m.gap;
  if (n > 1 && n * m.btn + (n - 1) * gap > avail) gap = Math.max(m.minGap, (avail - n * m.btn) / (n - 1));
  const H = n * m.btn + (n - 1) * gap;
  return stackFrom(cy - H / 2, n, h, m);
}
// side：'r'（列の左に丸、右に文字）／'l'（列の右に丸、左に文字）
const itemAt = (x, y, W, side, m) => ({ x, y, w: W, h: m.btn, side, cx: side === 'r' ? x + m.btn / 2 : x + W - m.btn / 2, cy: y + m.btn / 2 });
// 1.15.4 count 個を並べる。1 列に入らなければ rows 行 × cols 列（列ごとに上から下、1 列目 → 2 列目）。0 番は 1 列目の一番上。
// x1：1 列目の x（文字の幅が全幅のとき）。2 列目からは 1 列目の外側（地点から遠い側）へ colGap をあけて。画面に入らなければ地点をはさんだ反対側へ。
// 並べ方は順に試す：① 文字の幅はそのまま、外側 → 反対側 ② 1 列目と同じ側に、文字の幅を minLabelW まで狭めて
// ③ 1 列目のそばにまとめて（地点に重なることがある）。どれも、列が横に入らないときは文字の幅（lw）を狭める（丸いボタンは 48px のまま）
function layout({ count, y, center, x1, side, ax, box, m }) {
  const cols = Math.max(1, Math.ceil(count / perColumn(box.h, m)));
  const rows = Math.ceil(count / cols);
  const ys = center ? stack(y, rows, box.h, m) : stackFrom(y, rows, box.h, m);
  const lo = m.margin, gapW = (cols - 1) * m.colGap;
  const lwMax = Math.min(m.labelW, Math.floor((box.w - 2 * m.margin - gapW) / cols - m.btn - 6));
  const opp = side === 'r' ? 'l' : 'r';
  // 1 列目：丸の位置は変えない（左に出す列は、丸の右端をそろえる）
  const firstX = (W) => clamp(side === 'r' ? x1 : x1 + colWidth(m) - W, lo, box.w - m.margin - W);
  const ok = (xs, W) => {
    const s = [...xs].sort((a, b) => a - b);
    return xs.every((x) => x >= lo - 1e-9 && x + W <= box.w - m.margin + 1e-9) && s.every((x, i) => !i || x - s[i - 1] >= W + 4);
  };
  const tries = [
    () => {
      const W = colWidth(m, lwMax), step = W + m.colGap, c1 = firstX(W);
      const xs = [c1], sides = [side];
      for (let k = 1, j = 0; xs.length < cols; ) {
        const xo = side === 'r' ? c1 + k * step : c1 - k * step;
        if (j === 0 && xo >= lo - 1e-9 && xo + W <= box.w - m.margin + 1e-9) xs.push(xo), sides.push(side), k++;
        else xs.push(opp === 'l' ? ax - m.off - W - j * step : ax + m.off + j * step), sides.push(opp), j++;
      }
      return { lw: lwMax, xs, sides };
    },
    () => {
      const c0 = firstX(colWidth(m, lwMax));
      const room = side === 'r' ? box.w - m.margin - c0 : c0 + colWidth(m, lwMax) - lo;
      const lw = Math.min(lwMax, Math.floor((room - gapW) / cols - m.btn - 6));
      if (lw < m.minLabelW) return null;
      const W = colWidth(m, lw), step = W + m.colGap, c1 = firstX(W);
      const xs = Array.from({ length: cols }, (_, k) => (side === 'r' ? c1 + k * step : c1 - k * step));
      return { lw, xs, sides: xs.map(() => side) };
    },
    () => {
      const W = colWidth(m, lwMax), step = W + m.colGap, T = cols * W + gapW, c1 = firstX(W);
      const s = clamp(side === 'r' ? c1 : c1 + W - T, lo, box.w - m.margin - T);
      const xs = Array.from({ length: cols }, (_, k) => (side === 'r' ? s + k * step : s + (cols - 1 - k) * step));
      return { lw: lwMax, xs, sides: xs.map(() => side) };
    },
  ];
  let P = null;
  for (const t of tries) {
    const p = t();
    if (p && ok(p.xs, colWidth(m, p.lw))) {
      P = p;
      break;
    }
  }
  if (!P) P = tries[2]();
  const W = colWidth(m, P.lw);
  const items = Array.from({ length: count }, (_, i) => itemAt(P.xs[Math.floor(i / rows)], ys[i % rows], W, P.sides[Math.floor(i / rows)], m));
  return { x: P.xs[0], w: W, lw: P.lw, cols, side, items };
}
// 地点（anchor：メニューの層の中の座標）の横にメニューを出す。右に入らなければ左（画面の右寄りの地点）
export function placeMenu(anchor, n, box, m = MENU) {
  const W = colWidth(m);
  const roomR = box.w - m.margin - (anchor.x + m.off);
  const roomL = anchor.x - m.off - m.margin;
  const side = roomR >= W || roomR >= roomL ? 'r' : 'l';
  const x0 = clamp(side === 'r' ? anchor.x + m.off : anchor.x - m.off - W, m.margin, box.w - m.margin - W);
  return { anchor, ...layout({ count: n, y: anchor.y, center: true, x1: x0, side, ax: anchor.x, box, m }) };
}
// 枝分かれ：押した項目を一番上に残し、枝（n 個）をその真下に同じ列で並べる（下からはみ出すときは列ごと上へずらす）。
// 1.15.4：1 列に入らなければ 2 列・3 列に（layout）
export function placeBranch(menu, i, n, box, m = MENU) {
  const p = menu.items[i];
  const side = p.side || menu.side;
  const x1 = side === 'r' ? p.x : p.x + p.w - colWidth(m);
  const L = layout({ count: 1 + n, y: p.y, center: false, x1, side, ax: menu.anchor ? menu.anchor.x : p.cx, box, m });
  return { from: L.items[0], x: L.x, w: L.w, lw: L.lw, cols: L.cols, side: L.side, items: L.items.slice(1) };
}
// 下から出るシートに選んだ地点が隠れる・端に近いときだけ、見えている部分の真ん中へ平行移動する px 量を返す
export function panDeltaForSheet(pt, box, sheetH, margin = 36) {
  if (!pt || !box || !sheetH) return { dx: 0, dy: 0 };
  const visH = box.h - sheetH;
  if (visH < 72) return { dx: 0, dy: 0 };
  const padY = Math.min(margin, visH * 0.22);
  const padX = Math.min(margin, box.w * 0.2);
  const inY = pt.y >= padY && pt.y <= visH - padY;
  const inX = pt.x >= padX && pt.x <= box.w - padX;
  if (inX && inY) return { dx: 0, dy: 0 };
  return {
    dx: inX ? 0 : Math.round(box.w / 2 - pt.x),
    dy: inY ? 0 : Math.round(visH / 2 - pt.y),
  };
}

// ---- 地点名の改行（1.6.0。Gemini の UIレビュー 7番）----
// 6 文字までは1行。長い名前は、切れ目の候補（「の」の後ろ、「・」「（」の前）のうち真ん中に近いところで2行に。候補がなければ1行のまま
export function splitName(name, max = 6) {
  const s = String(name || '');
  if (s.length <= max) return [s];
  const cuts = [];
  for (let i = 1; i < s.length; i++) {
    if (s[i - 1] === 'の' || s[i] === '・' || s[i] === '（') cuts.push(i);
  }
  if (!cuts.length) return [s];
  const mid = s.length / 2;
  const i = cuts.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
  return [s.slice(0, i), s.slice(i)];
}

// ---- したことの表示の文 ----
export function realText(h) {
  if (!(h >= 168)) return '';
  const realH = (h * Gm.HOUR_MS) / 3600000;
  const rh = Math.round(realH);
  if (rh < 24) return `（現実の約 ${rh}時間）`;
  const halfDays = Math.round((realH / 24) * 2);
  const days = Math.floor(halfDays / 2);
  return halfDays % 2 ? `（現実の約 ${days}日半）` : `（現実の約 ${days}日）`;
}
export function hoursText(h) {
  h = Math.max(0, Math.round(h));
  const base = h < 24 ? `${h}時間` : h % 24 === 0 ? `${h / 24}日` : `${Math.floor(h / 24)}日と${h % 24}時間`;
  return base + realText(h);
}
const yenText = Gm.fmtYen;
const pctText = (v) => `${Math.round(v * 100)}%`;
const nodeName = (g, id) => Gm.nodeOf(g, id)?.name || id;
const plantText = (p) => `${SHORT[p.type] || Gm.PLANTS[p.type].short}（${Gm.fmtKw(p.kw)}）`;
const FUEL = { contract: '長期契約', spot: 'スポット' };
const MAINT = { normal: 'ふつうに点検する', defer: '点検を延ばす' };
// kind ごとの文。x：対象（発電所・線・変圧器・需要・申し込みなど）
export function actText(g, kind, x = {}) {
  switch (kind) {
    case 'buildPlant':
      return `${nodeName(g, x.site)}に${plantText(x)}の建設を始めた（完成まであと${hoursText(x.readyAt - g.t)}）`;
    case 'buildLine':
      return `${nodeName(g, x.a)}〜${nodeName(g, x.b)}に${Gm.LINES[x.kind].short}（${x.km.toFixed(1)} km）の線の建設を始めた（開通まであと${hoursText(x.readyAt - g.t)}）`;
    case 'buildSub':
      return `${nodeName(g, x.town)}に変圧器（${x.mva} MVA）の設置を始めた（完成まであと${hoursText(x.readyAt - g.t)}）`;
    case 'buildConv':
      return `${nodeName(g, x.town)}に${Gm.CONVS[x.type].short}（${Gm.fmtKw(x.kw)}）の設置を始めた（完成まであと${hoursText(x.readyAt - g.t)}）`;
    case 'buildFc':
      return `${nodeName(g, x.site)}に${Gm.FCS[x.type].short}（${Gm.fmtKw(x.kw)}）の建設を始めた（完成まであと${hoursText(x.readyAt - g.t)}）`;
    case 'buildHvdc':
      return `${Gm.hvdcName(g, x)}（${Gm.fmtKw(x.kw)}）の建設を始めた（開通まであと${hoursText(x.readyAt - g.t)}）`;
    case 'dualHz':
      return `${nodeName(g, x.plant.site)}の${plantText(x.plant)}で両サイクルの追加工事を始めた（完成まであと${hoursText(x.hours)}）`;
    case 'buildCtrl': // 1.15.0 給電指令所・マイクロ波・段の改造
      return `${nodeName(g, x.site)}に給電指令所の建設を始めた（完成まであと${hoursText(x.readyAt - g.t)}）`;
    case 'buildLab':
      return `${nodeName(g, x.site)}に${Gm.labName(g.era)}の建設を始めた（完成まであと${hoursText(x.readyAt - g.t)}）`;
    case 'buildLink':
      return `${Gm.linkName(g, x)}（${Math.round(x.km)} km・無人中継所 ${x.relays}か所）の建設を始めた（開通まであと${hoursText(x.readyAt - g.t)}）`;
    case 'ctrlStage':
      return `指令所を段 ${x.stage}「${Gm.CTRL_STAGES[x.stage].name}」に改造し始めた（${x.days}日・${yenText(x.cost)}）`;
    case 'doneCtrl':
      return `${nodeName(g, x.site)}の給電指令所が完成した`;
    case 'doneLab':
      return `${nodeName(g, x.site)}の${Gm.labName(g.era)}が完成した（研究の枠 +1）`;
    case 'doneLink':
      return `${Gm.linkName(g, x)}が開通した`;
    case 'doneCtrlStage':
      return `指令所が段 ${x.stage}「${Gm.CTRL_STAGES[x.stage].name}」になった`;
    case 'doneTech':
      return `「${x.name}」の研究が終わった（${x.opensText}が使えるようになった）`;
    case 'donePlant':
      return `${nodeName(g, x.site)}の${plantText(x)}が完成した`;
    case 'doneLine':
      return `${Gm.lineName(g, x)}が開通した`;
    case 'doneSub':
      return `${nodeName(g, x.town)}の変圧器（${x.mva} MVA）が使えるようになった`;
    case 'doneConv':
      return `${nodeName(g, x.town)}の${Gm.CONVS[x.type].short}（${Gm.fmtKw(x.kw)}）が使えるようになった`;
    case 'doneFc':
      return `${nodeName(g, x.site)}の${Gm.FCS[x.type].short}（${Gm.fmtKw(x.kw)}）が使えるようになった`;
    case 'doneHvdc':
      return `${Gm.hvdcName(g, x)}（${Gm.fmtKw(x.kw)}）が開通した`;
    case 'doneDualHz':
      return `${nodeName(g, x.site)}の${plantText(x)}が両サイクル発電所になった`;
    case 'remove':
      return `${x.name}を撤去した（収益に ${yenText(x.back)} 戻った）`;
    case 'circuit':
      return x.hours != null
        ? `${Gm.lineName(g, x.line || x)}の回線の増設を始めた（完成まであと${hoursText(x.hours)}）`
        : `${Gm.lineName(g, x.line || x)}の回線を増やした（${(x.line || x).n}回線）`;
    case 'doneCircuit':
      return `${Gm.lineName(g, x)}の回線の増設が終わった（${x.n}回線）`;
    case 'up500':
      return `${Gm.lineName(g, x.line || x)}を 500 kV に上げる工事を始めた（完了まであと${hoursText(x.hours)}）`;
    case 'up':
      return `${Gm.lineName(g, x.line || x)}を ${Gm.LINES[x.to || x.line?.upKind]?.kv || ''} kV に上げる工事を始めた（完了まであと${hoursText(x.hours)}）`;
    case 'rewire':
      return `${Gm.lineName(g, x.line)}の電線を${Gm.wireName(x.wire, Gm.lineKv(x.line))}に張り替える工事を始めた（完了まであと${hoursText(x.hours)}）`;
    case 'cb':
      return `${Gm.lineName(g, x.line)}の遮断器を${Gm.CB_TYPES[x.cb].name}に取り替える工事を始めた（完了まであと${hoursText(x.hours)}）`;
    case 'bus':
      return `${nodeName(g, x.node)}の母線を${Gm.BUS_KINDS[x.bus].name}にする工事を始めた（完了まであと${hoursText(x.hours)}）`;
    case 'doneBus':
      return `${nodeName(g, x.id)}の母線が${Gm.BUS_KINDS[x.k].name}になった`;
    case 'doneCb':
      return `${Gm.lineName(g, x)}の遮断器を${Gm.CB_TYPES[x.cb]?.name || '新しいもの'}に取り替えた`;
    case 'doneRewire':
      return `${Gm.lineName(g, x)}の電線の張り替えが終わった`;
    case 'doneUp':
      return `${Gm.lineName(g, x)}の昇圧工事が終わった`;
    case 'reclose':
      return x.again ? `${Gm.lineName(g, x.line)}を入れ直した。周波数が違うままなので、また脱調して切れた` : `${Gm.lineName(g, x.line)}を入れ直した${x.live ? '（電気が入った）' : '（工事中・変電所なしなどで、まだ電気は入らない）'}`;
    case 'cap':
      return `${nodeName(g, x.town)}の工場に進相コンデンサを付けた（力率 0.95）`;
    case 'hzConv': // 1.10.0 周波数をそろえる工事
      return `${nodeName(g, x.node)}の網で、周波数をそろえる工事（${x.from} Hz → ${x.to} Hz）を始めた（終わるまであと${hoursText(x.hours)}。出力は 8 割まで）`;
    case 'doneHz':
      return `${nodeName(g, x.node)}の網を ${x.to} Hz にそろえた（周波数をそろえる工事が終わった）`;
    case 'restrict': // 1.10.0 使用制限
      return x.value ? `使用制限を「${Gm.RESTRICT[x.value].short}」にした` : '使用制限をやめた';
    case 'lineOpt':
      return `${Gm.lineName(g, x.line)}に${Gm.LINE_OPTS[x.opt].name}を付ける工事を始めた（効くのは工事が終わってから。あと${hoursText(x.readyAt - g.t)}）`;
    case 'doneOpt':
      return `${Gm.lineName(g, x.line)}の${Gm.LINE_OPTS[x.opt].name}の工事が終わった`;
    case 'subOpt':
      return `${nodeName(g, x.sub.town)}の変圧器に${Gm.SUB_OPTS[x.opt].name}を付ける工事を始めた（効くのは工事が終わってから。あと${hoursText(x.readyAt - g.t)}）`;
    case 'doneSubOpt':
      return `${nodeName(g, x.sub.town)}の変圧器の${Gm.SUB_OPTS[x.opt].name}の工事が終わった`;
    case 'subVar':
      return `${nodeName(g, x.sub.town)}の変電所に${Gm.SUB_VAR_OPTS[x.kind].name}を付ける工事を始めた（あと${hoursText(x.readyAt - g.t)}）`;
    case 'plantGov':
      return `${nodeName(g, x.plant.site)}の${plantText(x.plant)}の調速機を「${x.gov.mode === 'limit' ? '負荷制限' : `ガバナフリー（調定率 ${Math.round(x.gov.droop * 100)}%）`}」にした（次の 1 時間から効く）`;
    case 'hvdcOpt':
      return `${Gm.hvdcName(g, x.hvdc)}に${Gm.LINE_OPTS[x.opt].name}を付ける工事を始めた（効くのは工事が終わってから。あと${hoursText(x.readyAt - g.t)}）`;
    case 'doneHvdcOpt':
      return `${Gm.hvdcName(g, x.hvdc)}の${Gm.LINE_OPTS[x.opt].name}の工事が終わった`;
    case 'incident':
      return `事故「${x.title}」：${x.settled ? '標準の被害で片づけた' : x.correct ? '正しく対処した' : '対処を誤った'}${x.text ? `。${x.text}` : ''}`;
    case 'accept':
      return `${nodeName(g, x.town)}の${Gm.LOADS[x.type].name}（${Gm.fmtKw(x.kw)}）の申し込みを受けた${x.need ? `。まだ届かない：${x.need}` : ''}`;
    case 'hold':
      return `${nodeName(g, x.town)}の${Gm.LOADS[x.type].name}（${Gm.fmtKw(x.kw)}）の申し込みを保留した（いつでも受けられる）`;
    case 'reserve':
      return `予備力の目標を ${pctText(x.value)} にした`;
    case 'fuel':
      return `燃料の買い方を「${FUEL[x.value]}」にした`;
    case 'maint':
      return `点検の方針を「${MAINT[x.value]}」にした`;
    case 'priority':
      return `給電の優先順位を変えた（1番目：${x.first ? `${nodeName(g, x.first.site)}の${plantText(x.first)}` : 'なし'}）`;
    case 'dispatch':
      return x.value === 'econ' ? '給電を「経済負荷配分」に切り替えた' : '給電を「優先順位」に切り替えた';
    case 'hydroCo':
      return x.value ? `水火力協調を入れた（γ ＝ ${Number(x.gamma ?? 0).toFixed(1)} 円/kWh）` : '水火力協調を切った';
    case 'gamma':
      return `水火力協調の γ を ${Number(x.value ?? 0).toFixed(1)} 円/kWh にした`;
    case 'gammaAuto':
      return x.value ? `γ の自動を入れた（${Number(x.gamma ?? 0).toFixed(1)} 円/kWh）` : `γ の自動を切った（${Number(x.gamma ?? 0).toFixed(1)} 円/kWh）`;
    case 'ucAdopt':
      return `明日（${(x.day ?? 0) + 1}日目）の運転計画を採用した${x.res != null ? `（予備力 ${Math.round(x.res * 100)}%）` : ''}`;
    case 'idle':
      return `${nodeName(g, x.site)}の${plantText(x)}を${x.idle ? '休止した' : '動かせるようにした'}`;
    case 'hz':
      return `周波数を ${x.value} Hz に決めた`;
    case 'loan':
      return x?.debt ? `経営再建：借入れをした（残り ${yenText(x.debt)}。返し終えるまで収入の 20% を返済）` : '経営再建：借入れをした（返し終えるまで収入の 20% を返済）';
    case 'sell':
      return `経営再建：設備を${x.count}件手放した（収益に ${yenText(x.back)} 戻った）`;
    case 'island':
      if (x.terrain === 'japan') return `別の地方から始めた（日本列島の${J.startOf(x.start)?.label || nodeName(g, x.start)}から、明治から）`;
      return `新しい島（${Gm.TERRAINS[x.terrain].name}）で、明治から始めた`;
    default:
      return '';
  }
}

// ---- 工事の完成を見つける（開いている間に完成したら帯で知らせる） ----
// 工事中の設備の id の集まり
export function underWork(g) {
  const s = new Set();
  for (const x of [...g.plants, ...g.lines, ...g.subs, ...(g.convs || []), ...(g.fcs || []), ...(g.hvdcs || []), ...(g.labs || [])]) if (x.readyAt > g.t) s.add(x.id);
  for (const p of g.plants) if (p.dualHzAt > g.t) s.add(`dual:${p.id}`);
  for (const l of g.lines) {
    for (const [o, at] of Object.entries(l.optAt || {})) if (at > g.t) s.add(`${l.id}#${o}`); // 1.6.1 後付けの対策の工事
    for (const c of l.cAdd || []) if ((c.readyAt ?? c) > g.t) s.add(`circ:${l.id}:${c.id ?? c}`); // 1.10.2 回線の増設の工事
    if (l.upAt > g.t) s.add(`${l.upWire ? 'wire' : 'up'}:${l.id}`); // 1.46.0 昇圧工事
    if (l.cbAt > g.t) s.add(`cb:${l.id}`); // 1.63.0
  }
  for (const [id, b] of Object.entries(g.bus || {})) if (b.at > g.t) s.add(`bus:${id}`); // 1.77.0
  for (const x of g.subs) for (const [o, at] of Object.entries(x.optAt || {})) if (at > g.t) s.add(`sub:${x.id}#${o}`); // 1.23.0 変電所の後付け保護リレー
  for (const h of g.hvdcs || []) for (const [o, at] of Object.entries(h.optAt || {})) if (at > g.t) s.add(`${h.id}#${o}`);
  for (const a of g.apps) if (a.held) s.add(`app:${a.id}`); // 1.6.4 保留の申し込み（取り下げられたら帯で知らせる）
  for (const w of g.hzWork || []) s.add(`hz:${w.id}`); // 1.10.0 周波数をそろえる工事
  for (const k of g.links || []) if (k.readyAt > g.t) s.add(k.id); // 1.15.0 マイクロ波の回線
  if (g.ctrl?.readyAt > g.t) s.add(g.ctrl.id); // 1.15.0 給電指令所の建物
  if (g.ctrl?.doing) s.add(`ctrlst:${g.ctrl.doing.stage}`); // 1.15.0 指令所の段の改造
  for (const d of Gm.rdDoingList(g)) if (d.kind === 'tech') s.add(`tech:${d.id}`); // 1.25.0 技術の研究
  for (const a of g.mach?.asks || []) s.add(`ask:${a.id}`); // 1.18.0 工場の相談（期限切れで帯に出す）
  return s;
}
// 前に工事中だったもののうち、完成したもの。[{ kind: 'plant'|'line'|'sub'|'conv'|'fc'|'dualHz'|'opt'|'hvdcOpt'|'circ', x }]
export function finished(g, before) {
  const out = [];
  const add = (kind, list) => list.forEach((x) => before.has(x.id) && x.readyAt <= g.t && out.push({ kind, x }));
  add('plant', g.plants);
  add('line', g.lines);
  add('sub', g.subs);
  add('conv', g.convs || []);
  add('fc', g.fcs || []);
  add('hvdc', g.hvdcs || []);
  for (const p of g.plants) if (before.has(`dual:${p.id}`) && p.dualHz) out.push({ kind: 'dualHz', x: p });
  for (const l of g.lines) {
    for (const [o, at] of Object.entries(l.optAt || {})) if (before.has(`${l.id}#${o}`) && at <= g.t) out.push({ kind: 'opt', x: { line: l, opt: o } });
    const left = new Set((l.cAdd || []).map((c) => `circ:${l.id}:${c.id ?? c}`));
    for (const k of before) if (k.startsWith(`circ:${l.id}:`) && !left.has(k)) out.push({ kind: 'circ', x: l });
    if (before.has(`up:${l.id}`) && !(l.upAt > g.t)) out.push({ kind: 'up', x: l });
    if (before.has(`wire:${l.id}`) && !(l.upAt > g.t)) out.push({ kind: 'rewire', x: l }); // 1.60.0
    if (before.has(`cb:${l.id}`) && !(l.cbAt > g.t)) out.push({ kind: 'cb', x: l }); // 1.63.0
  }
  for (const [id, b] of Object.entries(g.bus || {})) if (before.has(`bus:${id}`) && !(b.at > g.t)) out.push({ kind: 'bus', x: { id, k: b.k } }); // 1.77.0
  for (const x of g.subs) for (const [o, at] of Object.entries(x.optAt || {})) if (before.has(`sub:${x.id}#${o}`) && at <= g.t) out.push({ kind: 'subOpt', x: { sub: x, opt: o } });
  for (const h of g.hvdcs || []) for (const [o, at] of Object.entries(h.optAt || {})) if (before.has(`${h.id}#${o}`) && at <= g.t) out.push({ kind: 'hvdcOpt', x: { hvdc: h, opt: o } });
  for (const w of g.withdrawn || []) if (before.has(`app:${w.id}`) && !g.apps.some((a) => a.id === w.id)) out.push({ kind: 'withdraw', x: w }); // 1.6.4
  // 1.10.0 周波数をそろえる工事：終わった工事（hzWork から消えたもの）。中身は最後に終わった工事（g.hzConvLast）
  for (const k of before) if (k.startsWith('hz:') && !(g.hzWork || []).some((w) => `hz:${w.id}` === k) && g.hzConvLast) out.push({ kind: 'hz', x: g.hzConvLast });
  add('link', g.links || []); // 1.15.0
  add('lab', g.labs || []); // 1.25.0
  if (g.ctrl && before.has(g.ctrl.id) && g.ctrl.readyAt <= g.t) out.push({ kind: 'ctrl', x: g.ctrl });
  for (const k of before) if (k.startsWith('ctrlst:') && g.ctrl && (g.ctrl.stage || 0) >= Number(k.slice(7))) out.push({ kind: 'ctrlStage', x: { stage: Number(k.slice(7)) } });
  for (const k of before) if (k.startsWith('tech:') && g.tech?.[k.slice(5)]) { const t = Gm.techOf(k.slice(5)); if (t) out.push({ kind: 'doneTech', x: t }); }
  for (const ex of g.mach?.expired || []) if (before.has(`ask:${ex.id}`) && !(g.mach?.asks || []).some((a) => a.id === ex.id)) out.push({ kind: 'askExpired', x: ex });
  return out;
}
export const doneText = (g, f) => (f.kind === 'withdraw' ? Gm.withdrawText(g, f.x) : f.kind === 'askExpired' ? `${nodeName(g, f.x.town)}の相談は、ほかへ回った` : actText(g, { plant: 'donePlant', line: 'doneLine', sub: 'doneSub', conv: 'doneConv', fc: 'doneFc', hvdc: 'doneHvdc', dualHz: 'doneDualHz', opt: 'doneOpt', subOpt: 'doneSubOpt', hvdcOpt: 'doneHvdcOpt', circ: 'doneCircuit', up: 'doneUp', rewire: 'doneRewire', cb: 'doneCb', bus: 'doneBus', hz: 'doneHz', ctrl: 'doneCtrl', link: 'doneLink', ctrlStage: 'doneCtrlStage', lab: 'doneLab', doneTech: 'doneTech' }[f.kind], f.x));

// 建設メニューに入口のない学習項目（「使う場所」の案内）
export const GATE_WHERE = {
  freq: '発電所の建設・詳細の「詳しく」で調速機の運転（ガバナフリー／負荷制限・調定率）を選べる ／ 性能に自動で効く（需要の読み違いと AFC の余裕）',
  econ: '運転のパネル → 優先順位の並べ替え ／ 指令所の詳細 → 段 4',
  prot: '変電所の建設・詳細で保護リレー（比率差動・ブッフホルツ・静止形）／ 線の対策（消弧リアクトル）／ 故障の停止時間にも効く',
  insul: '線の建設の「対策」・線の詳細 →「対策を足す」',
  pf: '工場のある町の詳細 → 需要の行「進相コンデンサ」（町のメニュー「建設」にも）',
  rel: '運転・需給のパネルに予備力の目安（最大の発電機1台分との比較）が出る',
  hzConv: '運転のパネル →「網の周波数」 ／ 地点の詳細 →「周波数をそろえる工事」',
  dualHz: '水力の発電所の詳細 →「両サイクルにする」（史実モードは桃山・佐久間）',
  cable: '交流の送電線で海を渡るとき（自由モード・E5〜） ／ 線の「対策」（埋設と外装）',
  reactor: '海底ケーブルのある交流線の「対策」・線の詳細 →「対策を足す」',
  comm: '66 kV 以上の交流線の「対策」・線の詳細 →「対策を足す」',
  tele: '給電指令所の詳細 → 段 2「遠方監視制御」に改造',
  afc: '給電指令所の詳細 → 段 3「AFC」に改造',
  hydroTh: '運転のパネル → 水火力協調（指令所の段 4・経済負荷配分のとき）',
  cdt: '給電指令所の詳細 → 段 5「総合自動給電」に改造',
  uc: '運転のパネル →「明日の運転計画を組む」（指令所の段 4 以上）',
  var: '変電所の詳細 →「調相設備」（同期調相機・電力用コンデンサ。分路リアクトルは 275 kV の線と同じ条件で開く）／ 水力発電所の詳細 →「調相運転」',
  tap: '変電所の詳細 →「送り出し電圧（タップ）」',
};

// 建設モード：光っていない地点の理由と、建設モードの上の帯の案内
export function buildWhyNot(g, lc, B, id) {
  const n = Gm.nodeOf(g, id);
  if (!n || !B) return 'ここには建てられません';
  if (B.kind === 'plant') {
    if (!Gm.siteAllows(g, B.type, id)) return Gm.PLANTS[B.type].at === 'coast' ? '重油はタンカーで運ぶので、海沿いだけ' : `${n.name}には${Gm.PLANTS[B.type].short}を建てられません`;
    return Gm.quotePlant(g, lc, { type: B.type, kw: Gm.PLANTS[B.type].sizes[0][0], site: id }).why || 'ここには建てられません';
  }
  if (B.kind === 'line') {
    if (!B.from) return `${n.name}から引ける相手がありません`;
    return Gm.quoteLine(g, lc, { a: B.from, b: id, kind: B.lk }).why || 'ここには引けません';
  }
  if (B.kind === 'hvdc') {
    if (!B.from) {
      if (Gm.modeOf(g) === 'history' && Gm.isJapan(g) && !Gm.HVDC_HISTORY.includes(id)) return '史実モードで直流送電を建てられるのは北本連系（函館〜上北）だけ';
      if (!Gm.nodeOpen(g, n)) return Gm.closedWhy(g, n);
      if (!Gm.hvdcSiteAllows(g, id)) return !g.subs.some((s) => s.town === id) && !n.fc ? `${n.name}に変電所がない（先に変圧器を置く）` : `${n.name}に交流の線を引いてから`;
      return `${n.name}から引ける相手がありません`;
    }
    return Gm.quoteHvdc(g, lc, { a: B.from, b: id, kw: B.kw }).why || 'ここには引けません';
  }
  if (B.kind === 'conv') {
    if (!n.town) return '電鉄用の変換所は町に置きます';
    return Gm.quoteConv(g, lc, { type: B.type, kw: Gm.CONV_SIZES[0], town: id }).why || 'ここには置けません';
  }
  if (B.kind === 'fc') {
    return Gm.quoteFc(g, lc, { type: B.type, kw: Gm.FC_SIZES[0], site: id }).why || 'ここには建てられません';
  }
  if (B.kind === 'ctrl') return Gm.quoteCtrl(g, lc, { town: id }).why || 'ここには建てられません';
  if (B.kind === 'lab') return Gm.quoteLab(g, lc, { site: id }).why || 'ここには建てられません';
  if (B.kind === 'link') {
    if (!B.from) return typeStatus(lc, 'link', 'micro', g).why || `${n.name}から結べる相手がありません`;
    return Gm.quoteLink(g, lc, { a: B.from, b: id }).why || 'こことは結べません';
  }
  if (!n.town) return '変圧器は町に置きます';
  return Gm.quoteSub(g, lc, { town: id, mva: Gm.SUB_SIZES[0] }).why || 'ここには置けません';
}

export function buildBarInfo(g, lc, B, candCount, visibleIds = []) {
  const note = B?.kind === 'hvdc' && !B.from ? '両端の町に変電所（変圧器）と交流の線が要る' : '';
  if (candCount > 0) return { note, zeroWhy: '' };
  const fit = (n) => {
    if (!n) return false;
    if (B.kind === 'plant') return Gm.siteAllows(g, B.type, n.id);
    if (B.kind === 'sub' || B.kind === 'conv' || B.kind === 'ctrl' || B.kind === 'lab') return !!n.town;
    if (B.kind === 'fc' || B.kind === 'hvdc') return !!(n.town || n.fc);
    if (B.kind === 'line') return Gm.LINES[B.lk]?.dc ? !!n.town : true;
    return true;
  };
  let probeIds;
  const histJapan = Gm.modeOf(g) === 'history' && Gm.isJapan(g);
  if (histJapan && B.kind === 'hvdc') {
    const base = Gm.HVDC_HISTORY.filter((id) => id !== B.from);
    probeIds = [...base.filter((id) => !Gm.hvdcSiteAllows(g, id)), ...base.filter((id) => Gm.hvdcSiteAllows(g, id))];
  } else if (histJapan && B.kind === 'fc') {
    probeIds = [...Gm.FC_HISTORY_SITES];
  } else {
    const vis = visibleIds.map((id) => Gm.nodeOf(g, id)).filter((n) => n && n.id !== B.from);
    const allOpen = Gm.nodesOf(g).filter((n) => n.id !== B.from && Gm.nodeOpen(g, n));
    const all = Gm.nodesOf(g).filter((n) => n.id !== B.from);
    probeIds = [...new Set([...vis.filter(fit), ...vis, ...allOpen.filter(fit), ...all.filter(fit), ...all].map((n) => n.id))];
  }
  let why = '';
  for (const id of probeIds) {
    why = buildWhyNot(g, lc, B, id);
    if (why) break;
  }
  return { note, zeroWhy: why ? `建てられる地点がない：${why}` : '建てられる地点がない' };
}

// 1年の発電電力量の電源構成比（揚水は貯めて戻すだけなので数えない）
export function genMixOf(y) {
  const g0 = y?.gen || {};
  const items = [
    { key: 'hydro', name: '水力', v: g0.hydro || 0 },
    { key: 'coal', name: '石炭', v: g0.coal || 0 },
    { key: 'oil', name: '重油', v: g0.oil || 0 },
    { key: 'lng', name: 'LNG', v: g0.lng || 0 },
    { key: 'wood', name: 'バイオマス', v: g0.wood || 0 }, // 1.85.0
    { key: 'nuclear', name: '原子力', v: g0.nuclear || 0 },
    { key: 'geo', name: '地熱', v: g0.geo || 0 }, // 1.72.0
    { key: 'wind', name: '風力', v: g0.wind || 0 }, // 1.54.0
    { key: 'pv', name: '太陽光', v: g0.pv || 0 },
    { key: 'roof', name: '屋根の太陽光', v: g0.roof || 0 }, // 1.54.1
  ];
  const total = items.reduce((a, x) => a + x.v, 0);
  if (!(total > 1e-6)) return null;
  for (const x of items) x.pct = Math.round((x.v / total) * 100);
  const thermal = (g0.coal || 0) + (g0.oil || 0) + (g0.lng || 0) + (g0.wood || 0);
  const hydro = g0.hydro || 0;
  const nuclear = g0.nuclear || 0;
  return {
    total,
    items,
    thermal,
    thermalPct: Math.round((thermal / total) * 100),
    hydro,
    hydroPct: Math.round((hydro / total) * 100),
    nuclear,
    nuclearPct: Math.round((nuclear / total) * 100),
    geo: g0.geo || 0,
    geoPct: Math.round(((g0.geo || 0) / total) * 100),
    pv: g0.pv || 0,
    pvPct: Math.round(((g0.pv || 0) / total) * 100),
    wind: g0.wind || 0,
    windPct: Math.round(((g0.wind || 0) / total) * 100),
    roof: g0.roof || 0,
    roofPct: Math.round(((g0.roof || 0) / total) * 100),
  };
}

// ---- 1.6.4 再現した史実の年表 ----
// 史実と同じ区間を結んだとき、系統の保存データ（g.facts：[{ id, t, era }]）に残す。同じ史実は1回だけ。古い保存データは空から
// 戻り値：新しく残したら true。チュートリアル・デモの系統では呼ばない（gridui.js）
export function recordFact(g, fact) {
  if (!fact?.id) return false;
  g.facts ||= [];
  if (g.facts.some((f) => f.id === fact.id)) return false;
  g.facts.push({ id: fact.id, t: g.t, era: g.era });
  return true;
}
// 年表の行：史実の年の順。[{ year, text, game }]（game：ゲームの中の年と時代）。知らない id（史実の一覧から外したもの）は出さない
// 1.8.0：達成したミッション（g.missions.done。年は達成したときの答え合わせの年。年のない物理のミッションは出さない）も入る
export function factTimeline(g) {
  const ms = Object.entries(g.missions?.done || {}).filter(([, d]) => d.year).map(([id, d]) => ({ id, t: d.t, era: d.era, year: d.year, mission: true }));
  return [...(g.facts || []), ...ms]
    .map((f) => ({ f, d: f.mission ? Ms.missionFact(f.id) : J.LINE_FACTS.find((x) => x.id === f.id) || J.TRAM_HISTORY.find((x) => x.id === f.id) }))
    .filter((x) => x.d)
    .map((x) => ({ ...x, year: x.f.year || x.d.year || 0 }))
    .sort((a, b) => a.year - b.year || a.f.t - b.f.t)
    .map(({ f, d, year }) => ({ year, text: d.short, game: `${Gm.yearOf(f.t) + 1}年目・${Gm.ERAS[(f.era || 1) - 1]?.name || ''}`, conf: d.conf, mission: !!f.mission }));
}
// 1.6.4 昼と夜：地図の暗さ（0〜1）。18〜5時は夜、17時・6時は中間。見た目だけ（需要の形は変えない）
export function nightOf(hour) {
  const h = ((hour % 24) + 24) % 24;
  return h >= 18 || h <= 5 ? 1 : h === 17 || h === 6 ? 0.5 : 0;
}
// 1.15.4 需給の見込みのグラフ（棒 n 本・step 時間おき・幅 W。棒 i の中心が時刻 h0 + i·step）の時刻の目盛りと昼夜の帯
// 目盛り：0・6・12・18 時の位置（棒の時刻と一致しなくても）。「いま」から棒 1 本分以内は文字を省く（label: false）
export function outlookTicks(h0, step, n, W) {
  const bw = W / n;
  return [0, 6, 12, 18]
    .map((h) => {
      const off = (((h - h0) % 24) + 24) % 24;
      return { h, off, x: (off / step + 0.5) * bw, label: off > step };
    })
    .filter((t) => t.x <= W + 1e-9)
    .sort((a, b) => a.off - b.off);
}
// 帯：1 時間ごとの暗さ（nightOf）を、同じ暗さの続く区間にまとめる。h はその区間の始まりの時刻
export function outlookNight(h0, step, n, W) {
  const bw = W / n, X = (o) => Math.max(0, Math.min(W, (o / step + 0.5) * bw));
  const span = n * step;
  const runs = [];
  for (let k = 0; k < span; k++) {
    const lv = nightOf(h0 + k);
    const x0 = k === 0 ? 0 : X(k - 0.5), x1 = k === span - 1 ? W : X(k + 0.5);
    const r = runs[runs.length - 1];
    if (r && r.lv === lv) r.x1 = x1;
    else runs.push({ lv, x0, x1, h: (h0 + k) % 24 });
  }
  return runs;
}
// 1.67.0 届いていない原因 → 関係する単元（いま起きていること）。待てば直るもの（工事中・起動中・修理中）と休止には出さない
export function whyUnits(w, tables) {
  const gate = (...ks) => ks.flatMap((k) => tables?.gate?.[k] || Gm.GATES[k] || []);
  const inc = (k) => Gm.INCIDENTS[k].units;
  const of = (k) => {
    switch (k) {
      case 'shed': case 'black': case 'blackP': return inc('genShort');
      case 'short': return inc('reserve');
      case 'dcShort': case 'noDcGen': return gate('dc');
      case 'dim': return inc('dcDrop');
      case 'noLine': return gate('line', 'dist');
      case 'noAcGen': return gate('gen');
      case 'noSub': return gate('tr');
      case 'noConv': case 'convCap': return gate('conv');
      case 'lineDown': return gate('prot');
      case 'lineHz': return inc('outOfStep');
      case 'lineOver': return inc('lineOver');
      case 'tramDown': return inc('catenary');
      case 'vCut': return inc('voltCollapse');
      case 'volt': return gate('var', 'tap');
      default: return [];
    }
  };
  return [...new Set([...of(w?.k), ...(w?.also ? of(w.also.k) : [])])];
}
// 1.86.0 使用率の色の段：50% まで青・80% まで緑・100% までオレンジ・120% まで赤・120% 超は赤紫（2回線なら 50% を超えると、1回線切れたときに残りが定格を超える）
export const utilTier = (u) => (u > 1.2 ? 4 : u > 1 ? 3 : u > 0.8 ? 2 : u > 0.5 ? 1 : 0);
// 1.86.0 電圧（pu）の色の段：−2 は 0.90 未満（赤）・−1 は 0.95 未満（オレンジ）・0 は 0.95〜1.05（緑）・1 は 1.10 まで（水色）・2 は 1.10 超（紺）
export const voltTier = (v) => (!(v >= 0.9) ? -2 : v < 0.95 ? -1 : v <= 1.05 ? 0 : v <= 1.1 ? 1 : 2);
export const voltCls = (v) => ['lo2', 'lo1', 'ok', 'hi1', 'hi2'][voltTier(v) + 2];
export const VOLT_NAMES = { lo2: '赤（0.90 未満）', lo1: 'オレンジ（0.90〜0.95）', ok: '緑（0.95〜1.05）', hi1: '水色（1.05〜1.10）', hi2: '紺（1.10 超）' };
// 町の電圧の色（保てないときも）。需要 0 の町は、罰のある高すぎる側だけ（ほかの外れは色を付けない）
export function townVoltCls(tv) {
  if (!tv) return '';
  const c = tv.collapse ? (tv.why === 'high' ? 'hi2' : 'lo2') : tv.v == null ? '' : voltCls(tv.v);
  return tv.noDem && c !== 'ok' && c !== 'hi2' ? '' : c;
}

// ---- チュートリアル（案内の文字だけ。押す場所だけを明るくする） ----
// 練習の島は本番とは別の系統（kv「gridTutorial」）。コインは練習用、学習は「直流の配電だけ1問正解」の扱い（灰色の種類を見せるため）
// 1.6.0：練習の島を「練習の東京」に（日本列島の東京。日本橋（茅場町）から京橋・銀座へ）
export const TUT_KEY = 'gridTutorial';
export const TUT_SEEN = 'gridTutorialSeen';
export const TUT_COINS = 40000; // 1.12.1：建設費（コイン）を2倍にしたので、練習のコインも2倍
export const TUT_HOME = J.TOKYO; // 日本橋（茅場町）
export const TUT_NEXT = 'tk-kyobashi'; // 京橋・銀座（線を引く先）
export function tutorialGrid(nowMs) {
  const g = Gm.newJapan(20261115, nowMs);
  // 最初の発電所はなし（自分で建てて町を灯す）
  g.plants = [];
  g.priority = [];
  g.noMissions = true; // 1.8.0：練習の東京は史実モード。ミッションは出さない
  return g;
}
export function tutorialState(nowMs) {
  return { v: 1, grid: tutorialGrid(nowMs), opts: { coins: 'limited', devCoins: TUT_COINS, speed: 0 }, money: [], step: 0 };
}
export function tutorialLearning(real) {
  return Gm.blankLearning({ gate: { ...Object.fromEntries(Object.keys(Gm.GATES).map((k) => [k, false])), dc: true }, incidentQs: real?.incidentQs || new Set() });
}
// 本番の系統が、まだ始めたばかりか（チュートリアルをすぐ出す人）
export function isFreshGrid(g) {
  return !!g && g.islandNo === 1 && !g.lines.length && !g.subs.length && g.plants.every((p) => p.id === 'P1') && g.loads.length <= 1 && g.t < 24 * 3;
}

// 手順：target＝明るくする場所（CSS のセレクタ。なければ画面の真ん中に吹き出しだけ）、text＝吹き出しの文、
// on＝この出来事で次へ（画面から tutEvent で知らせる）、next＝「次へ」のボタン（文字を変えるときは文字列）、
// stop＝ここで終えられる手順のボタンの文字（「とばす」の代わりに出し、確かめずに終わる。1.67.4）、
// before／after＝手順の前後にすること（練習の島の時間をとばす・申し込みを出す・事故を起こす など）、need＝この条件がなければとばす
export const TUTORIAL = [
  { id: 'intro', text: '練習の東京で、動く系統の動かし方をひととおり試します。本番の系統・コイン・記録は変わりません。', next: '始める' },
  { id: 'hud', target: '[data-hud]', text: '上の帯：時代と日付・状態、コイン（建設に使う）・収益（円）・需要と届いた量・周波数。押すと需給のくわしい画面が開きます。', next: true },
  { id: 'town', target: `[data-node="${TUT_HOME}"]`, text: '日本橋（茅場町）には電灯の需要がありますが、発電所がありません。町を押してみましょう。', on: `menu:${TUT_HOME}` },
  { id: 'build', target: '[data-mi="build"]', text: '地点の横にメニューが出ました。「建設」を押します。', on: 'branch:build' },
  { id: 'dc', target: '[data-mb="plant:dcCoal"]', text: 'この地点に建てられる種類が並びます。「直流の火力」を押します。', on: 'bmode:plant' },
  { id: 'size', target: '[data-bcard]', text: '大きさで費用と工期が変わります。あとで京橋・銀座にも送るので 50 kW にして「建設する」。', on: 'built:plant' },
  { id: 'work', target: `[data-node="${TUT_HOME}"]`, text: 'コインが減り、町に工事の印が出ました。本番では完成を待ちます。ここでは時間をとばします。', next: 'とばす（完成まで）', after: 'skipWork' },
  { id: 'lit', target: `[data-node="${TUT_HOME}"]`, before: 'toEvening', text: '完成して夜になり、町が灯りました（黄色）。足りないと暗い色になります。上の収益が少し減ったのは、燃料代と保守費がかかったからです。ここまでが基本です。続けると、線・申し込み・事故の対処も試せます。', next: '続ける', stop: 'ここで終える' },
  { id: 'line1', target: `[data-node="${TUT_HOME}"]`, text: '次は京橋・銀座へ線を引きます。もう一度、日本橋を押します。', on: `menu:${TUT_HOME}` },
  { id: 'line2', target: '[data-mi="line"]', text: '「線を引く」を押します。', on: 'branch:line' },
  { id: 'line3', target: '[data-mb="line:dc200"]', text: '明治の電灯は直流 200 V で配りました。押します（ほかの種類は、まだ灰色）。直流の発電所の電気は直流の線でしか送れず、交流の線（3.3 kV など）には送れません。', on: 'bmode:line' },
  { id: 'line4', target: `[data-node="${TUT_NEXT}"]`, text: '光っている地点が終点に選べます。京橋・銀座を押します。', on: 'line:to' },
  { id: 'line5', target: '[data-bcard]', text: '距離・危険・損失を見て「建設する」。直流は遠くへ送るほど損失が大きくなります。', on: 'built:line' },
  { id: 'line6', target: '[data-line]', text: '線の工事が始まりました（点線）。時間をとばします。', next: 'とばす（開通まで）', after: 'skipWork' },
  { id: 'app1', target: '[data-dockp="list"]', before: 'spawnApp', text: '京橋・銀座から接続の申し込みが届きました。「一覧」を押します。', on: 'panel:list' },
  { id: 'app2', target: '[data-accept]', text: '受けたときの見込み（供給の余裕・線の使用率）を見て「受ける」。保留しても不利にはなりません。', on: 'app:accept' },
  { id: 'flow', target: '[data-line]', before: 'toEvening', text: '京橋・銀座にも電気が届きました。黄色い点線は電気の流れる向きで、線が混むほど速く流れます。', next: true },
  { id: 'inc1', target: '[data-dockp="list"]', before: 'raiseInc', need: 'incident', text: '事故が起きました（赤い印）。「一覧」を押します。', on: 'panel:list' },
  { id: 'inc2', target: '[data-inc]', need: 'incident', text: '「対処を選ぶ」を押します。', on: 'inc:open' },
  { id: 'inc3', target: '.choices', need: 'incident', text: '4つから対処を選びます。正しいと被害が小さく、誤ると大きくなります（練習なので回答記録には残りません）。', on: 'inc:answer' },
  { id: 'inc4', target: '[data-next]', need: 'incident', text: '解説を読んだら、系統に戻ります。', on: 'inc:back' },
  { id: 'run', target: '[data-dockp="run"]', text: '運転：給電の優先順位・予備力の目標・点検・燃料の買い方を決めます。発電所の詳細では調速機の運転（ガバナフリー／負荷制限）も選べます。毎時の出力の配分は自動です。', next: true },
  { id: 'supply', target: '[data-dockp="supply"]', text: '需給：需要と発電のグラフ、周波数、需要の上限（レベルと定着で広がる）。', next: true },
  { id: 'manage', target: '[data-dockp="manage"]', text: '経営：収益の推移、時代と学習、別の地方から始める。このチュートリアルも、ここからもう一度見られます。', next: true },
  { id: 'gate1', target: '[data-dockp="build"]', text: '最後に「建設」を押します。', on: 'panel:build' },
  { id: 'gate2', target: '.gbitem.locked:not(.later)', text: '灰色の種類は、関係する単元を解く（大きな設備は1問定着）と建てられます。押すと理由と「この単元を解く」が出ます（練習の東京では、直流のほかは解いていない扱い）。', next: true },
  { id: 'zoom', target: '[data-zoom="all"]', before: 'closePanel', text: '地図は2本指で拡大・縮小、1本指で動かせます。2本指で縮めると列島全体が見えます（「全体」「始めた町」のボタンでも）。時代が進むと、建てられる範囲が広がります。', next: true },
  { id: 'end', text: '練習はここまでです。本番の系統に戻ります。電気が届くと収益が入り、解くほど建てられる設備と需要が広がります。操作に迷ったら、経営のパネルの「操作のしかた」で絵を見られます。', next: '本番の系統へ', after: 'finish' },
];

// 1.66.0 デモから始めたとき：戻る先の「本番」を「デモ」に読み替える
export const tutDemoText = (s) => s.replace('本番の系統・コイン・記録', 'デモの系統').replace('本番の系統', 'デモの系統');

// 手順の前後にすること（練習の島の系統だけを動かす。規則は変えず、時間をとばすだけ）。
// 戻り値：{ ok, inc }。advance(n)：n 刻み進める関数（画面側で Dv.advance を渡す）
export function tutorialAction(g, lc, name, advance) {
  if (name === 'skipWork') {
    // 工事が終わるまで進める（最大 14 日）
    let k = 0;
    while (underWork(g).size && k < 24 * 14) advance(1), k++;
    return { ok: true, steps: k };
  }
  if (name === 'toEvening') {
    // 次の 19 時（電灯の多い時間）まで進める
    let k = 0;
    do advance(1), k++;
    while (g.t % 24 !== 19 && k < 48);
    return { ok: true, steps: k };
  }
  if (name === 'spawnApp') {
    // 京橋・銀座から電灯の申し込み（10 kW）
    // 一覧のいちばん上に出す（1.6.0：区が多く、ほかの区からの申し込みが先に届いていることがあるので）
    const app = { id: `A${g.nextId++}`, kind: 'new', town: TUT_NEXT, type: 'lamp', types: ['lamp'], times: 1, kw: 10, at: g.t };
    g.apps.unshift(app);
    return { ok: true, app };
  }
  if (name === 'raiseInc') {
    g.cool.dcDrop = 0;
    const inc = Gm.raise(g, lc, 'dcDrop', { town: TUT_NEXT, what: '京橋・銀座から「電灯が暗い」という苦情が来た。', cool: 1 });
    return { ok: !!inc, inc };
  }
  return { ok: true };
}

// ---- 1.5.3 事故・出来事が起きたときの演出：見出し・絵・新しく起きたものの見つけ方 ----
// 事故の絵は7つにまとめる（I01〜I07。試作/系統ゲーム_画像プロンプト.md）。渇水は出来事の絵（G18）。絵がない間は fallback の G の絵
export const INC_PIC = { lightning: 'I01', backFlash: 'I01', arc: 'I01', catenary: 'I01', salt: 'I02', gallop: 'I03', genTrip: 'I04', genShort: 'I04', parallelIn: 'I04', trLoss: 'I05', trParallel: 'I05', trShare: 'I05', lineOver: 'I06', reserve: 'I06', cableCut: 'G73', dcDrop: 'I07', motor: 'I07', factoryPf: 'I07', drought: 'G18', outOfStep: 'I04', arcBack: 'G42', commFail: 'G42', carrierDown: 'I06', fading: 'G14', badCode: 'I04', kvMix: 'I05', freqUp: 'I04', cbFail: 'I06', swing: 'I04', voltHigh: 'I07', voltCollapse: 'I07', tapReverse: 'I05' };
export const PIC_FALLBACK = { I01: 'G11', I02: 'G11', I03: 'G15', I04: 'G06', I05: 'G10', I06: 'G11', I07: 'G01', L01: 'G11', L02: 'G11', L03: 'G11', G42: 'G10' };
// 1.6.1 線の階級ごとの絵：町の電柱（L01）・木柱の送電線（L02）・中くらいの鉄塔（L03）・大きな鉄塔（G11）。L の絵がない間は G11
export const LINE_PIC = { dc200: 'L01', ac3: 'L01', ac11: 'L02', ac22: 'L02', ac66: 'L03', ac110: 'L03', ac154: 'G11', ac275: 'G11', ac500: 'G11' };
// 報告の形の事故（見出しが「◯◯発生」でないもの）：演出で上に小さく「事故発生」を足す
export const isReport = (key) => !/発生$/.test(INC_HEAD[key] || '');
export const EV_PIC = { heat: 'G12', cold: 'G13', typhoon: 'G14', snowstorm: 'G15', coalSpike: 'G16', oilShock: 'G16', priceWar: 'G17', drought: 'G18' };
// 赤い太字の見出し（「◯◯発生」。起きたことではなく判断を求めるものは、それに合う言い方）
export const INC_HEAD = { dcDrop: '電圧低下発生', parallelIn: '並列投入の判断', salt: '塩害発生', gallop: 'ギャロッピング発生', genTrip: '発電機故障発生', genShort: '発電機故障・予備力不足', reserve: '予備力不足', trLoss: '変圧器の損失報告', trParallel: '循環電流発生', trShare: '変圧器過負荷発生', lineOver: '送電線過負荷発生', factoryPf: '低力率の申し込み', motor: '電灯のちらつき発生', lightning: '落雷事故発生', backFlash: '逆フラッシオーバ発生', arc: '地絡アーク発生', catenary: '架線短絡・火災発生', drought: '渇水発生', outOfStep: '脱調発生', arcBack: '逆弧発生', commFail: '転流失敗発生', cableCut: '海底ケーブル損傷', carrierDown: '搬送の途絶発生', fading: 'フェージング発生', badCode: '指令の符号の誤り', kvMix: '電圧の違う線の接続の判断', freqUp: '周波数上昇発生', cbFail: '遮断器で切れない事故', swing: '線の事故で脱調発生', voltHigh: '過電圧発生', voltCollapse: '電圧崩壊発生', tapReverse: 'タップでは戻らない電圧' };
export const EV_HEAD = { heat: '猛暑到来', cold: '厳冬到来', typhoon: '台風発生', snowstorm: '大雪発生', coalSpike: '石炭価格高騰', oilShock: '石油危機発生', priceWar: '電力戦勃発', drought: '渇水発生' };
const evId = (e) => `${e.key}@${e.at}`;
// いまある事故と出来事の印（これと比べて、新しく起きたものを見つける）
export function alertSeen(g) {
  return { inc: new Set(g.incidents.map((i) => i.id)), ev: new Set(g.events.filter((e) => e.until > g.t).map(evId)) };
}
// 印のあとで新しく起きたもの（起きた順）。kind：inc（事故）／ev（出来事）
export function newAlerts(g, seen) {
  const out = [];
  for (const e of g.events) {
    if (e.until <= g.t || seen?.ev.has(evId(e)) || !Gm.EVENTS[e.key]) continue;
    const E = Gm.EVENTS[e.key];
    const days = Math.max(1, Math.round((e.until - e.at) / 24));
    out.push({ kind: 'ev', key: e.key, at: e.at, head: EV_HEAD[e.key] || E.name, pic: EV_PIC[e.key], text: `${E.text}。${days}日続く（あと${hoursText(e.until - g.t)}）。` });
  }
  for (const i of g.incidents) {
    if (seen?.inc.has(i.id)) continue;
    out.push({ kind: 'inc', id: i.id, key: i.key, at: i.at, head: INC_HEAD[i.key] || Gm.INCIDENTS[i.key].title, pic: INC_PIC[i.key], text: i.what || Gm.INCIDENTS[i.key].title });
  }
  return out.sort((a, b) => a.at - b.at || (a.kind === 'ev' ? -1 : 1));
}
// 続けて起きたら順に出す。3つ目からは1枚にまとめる（rest）
export function planAlerts(list) {
  return { each: list.slice(0, 2), rest: list.slice(2) };
}

// ---- 1.5.3 上の帯の下の状態の札（ゲームの状態異常のように）：全域停電・負荷遮断・事故の対処待ち・続いている出来事 ----
// 悪い状態ほど前に、目立つ色で（cls：c-black＞c-shed＞c-inc＞c-ev）。left：残りの時間（「あと2日」）
export function leftText(h) {
  h = Math.max(0, Math.ceil(h));
  return h < 24 ? `あと${h}時間` : `あと${Math.ceil(h / 24)}日`;
}
export function statusChips(g) {
  const t = g.t;
  const out = [];
  const black = Math.max(0, ...Object.values(g.black || {}));
  if (black > t) out.push({ kind: 'black', name: '全域停電', left: `復旧まで${leftText(black - t)}`, cls: 'c-black' });
  else if (g.last?.shed) out.push({ kind: 'shed', name: '負荷遮断', left: '', cls: 'c-shed' });
  // 1.6.1：同じ出来事で札が2つ並ぶ（渇水など）ときに役割がわかるように、事故は「！◯◯ 対処 あと◯」、出来事は「◯◯ 何が変わっているか・あと◯」
  for (const i of [...g.incidents].sort((a, b) => a.deadline - b.deadline)) out.push({ kind: 'inc', id: i.id, key: i.key, name: `！${(INC_HEAD[i.key] || Gm.INCIDENTS[i.key].title).replace(/発生$/, '')}`, left: `対処 ${leftText(i.deadline - t)}`, cls: 'c-inc' });
  for (const e of g.events.filter((x) => x.until > t).sort((a, b) => a.until - b.until)) {
    const fx = evEffect(e);
    out.push({ kind: 'ev', key: e.key, name: Gm.EVENTS[e.key].name, left: `${fx ? `${fx}・` : ''}${leftText(e.until - t)}`, cls: 'c-ev' });
  }
  // 1.31.0 町の出来事（夏祭り・年末の大売り出し）：前の日に決まったものから
  for (const e of (g.townEv || []).filter((x) => Gm.townEvEnd(x) > t)) {
    const E = Gm.TOWN_EVENTS[e.key];
    if (!E) continue;
    out.push({ kind: 'townev', key: e.key, node: e.town, name: `${Gm.nodeOf(g, e.town)?.name || ''}で${E.name}`, left: `${E.fx}・${e.from > t ? 'あしたから' : leftText(Gm.townEvEnd(e) - t)}`, cls: 'c-ev' });
  }
  // 1.10.0 使用制限（出来事と同じ黄色）・周波数をそろえる工事・1.10.2 借入れ返済中
  const r = Gm.restrictOn(g);
  if (r) out.push({ kind: 'restrict', name: `使用制限 ${r}`, left: Gm.RESTRICT[r].name, cls: 'c-ev' });
  for (const w of (g.hzWork || []).filter((x) => x.until > t)) out.push({ kind: 'hzwork', node: w.node, name: '周波数の工事', left: `${w.from}→${w.to} Hz・${leftText(w.until - t)}`, cls: 'c-ev' });
  const insp = (g.plants || []).filter((p) => Gm.nucInspecting(p, t));
  if (insp.length) {
    const until = Math.min(...insp.map((p) => Gm.nucInspectUntil(p, t)));
    out.push({ kind: 'inspect', name: '原子力 定期検査中', left: `${insp.length > 1 ? `${insp.length}基・` : ''}${leftText(until - t)}`, cls: 'c-ev' });
  }
  if ((g.debt || 0) > 0) out.push({ kind: 'debt', name: '借入れ返済中', left: `残り ${yenText(g.debt)}`, cls: 'c-ev' });
  else if (g.loanUntil > t) out.push({ kind: 'debt', name: '借入れ返済中', left: leftText(g.loanUntil - t), cls: 'c-ev' });
  // 1.41.2 電圧の決まりの猶予（本番に入れた時からゲームの 30 日）
  const acGrace = Gm.acGraceLeft(g, t);
  if (acGrace > 0) out.push({ kind: 'acGrace', name: '電圧の決まりの猶予', left: `あと ${Math.ceil(acGrace / 24)} 日`, cls: 'c-ev' });
  const asks = (g.mach?.asks || []).filter((a) => a.until > t);
  if (asks.length) {
    const until = Math.min(...asks.map((a) => a.until));
    out.push({ kind: 'mach', name: `相談 ${asks.length}件`, left: leftText(until - t), cls: 'c-ev' });
  }
  return out;
}
// 続いている出来事で、何が変わっているか（札に短く）。値は grid.js の出来事の効き方に合わせる
export function evEffect(e) {
  switch (e.key) {
    case 'heat':
    case 'cold':
      return '需要+15%';
    case 'typhoon':
      return '線の事故5倍';
    case 'snowstorm':
      return '雪の線の事故3倍';
    case 'coalSpike':
      return '石炭1.8倍';
    case 'oilShock':
      return '重油3倍';
    case 'priceWar':
      return '料金2割減';
    case 'drought':
      return e.eased ? '出力5.5割' : '出力4割';
    default:
      return '';
  }
}

// ---- 1.10.1 収益が増えたときの演出の間引き（画面全体で YEN_FX_MS に1回まで） ----
// 上の帯の数字は毎回演出なしで更新し、演出（数え上げ・+◯円・町の ¥）は前の演出から YEN_FX_MS 以上たってからまとめて出す。
// ¥ は1回の演出で1つだけ。電気を届けている画面の中の町（visibleTowns）から、前回と違う町を選ぶ
export const YEN_FX_MS = 7000;
export function yenFxState(g = null) {
  return { sys: g, fxYen: g ? g.yen : null, fxAt: 0, lastTown: null };
}
export function planRevenueFx(st, g, nowMs, visibleTowns = []) {
  if (!g) return null;
  if (st.sys !== g || st.fxYen == null) {
    st.sys = g;
    st.fxYen = g.yen;
    st.fxAt = 0;
    st.lastTown = null;
    return null;
  }
  if (g.yen < st.fxYen) {
    st.fxYen = g.yen;
    return null;
  }
  const delta = g.yen - st.fxYen;
  if (!(delta >= 1)) return null;
  if (st.fxAt && nowMs - st.fxAt < YEN_FX_MS) return null;
  const from = st.fxYen;
  st.fxYen = g.yen;
  st.fxAt = nowMs;
  let town = null;
  if (visibleTowns.length === 1) town = visibleTowns[0];
  else if (visibleTowns.length > 1) {
    const i = visibleTowns.indexOf(st.lastTown);
    town = visibleTowns[(i + 1) % visibleTowns.length];
  }
  if (town) st.lastTown = town;
  return { from, to: g.yen, delta, town };
}
