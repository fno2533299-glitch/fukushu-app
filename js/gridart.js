// 動く系統の地図の絵（1.5.3）：町の家並みと、発電所・変電所の種類のアイコン（SVG）。画面に依存しない（テストできるように分けた）
// 地点の種類ごとの部品にしてあるので、1.6.0（日本列島）では地点の座標を差し替えるだけで使える
// 色は CSS の変数（--ghouse など。ライト・ダーク）、動き（煙・水・水車・点滅・灯りの脈打ち）は CSS のクラス（gsync を付けたものは描き直しても位相をそろえる）
import * as Gm from './grid.js';

const f1 = (v) => (Math.round(v * 10) / 10).toString();

// ---- 町 ----
// 家並みの段（需要が大きいほど家が増える）：受けている需要の合計で決める
export const TOWN_TIERS = [50, 500]; // kW：50 未満＝1段（家2軒）、500 未満＝2段（3軒）、それ以上＝3段（4軒とビル）
export function townTier(kw) {
  return kw < TOWN_TIERS[0] ? 1 : kw < TOWN_TIERS[1] ? 2 : 3;
}
// 町の見た目：tier（家並みの段）・state（none＝需要なし／off＝いまは使っていない／lit＝灯っている／part＝一部だけ／dark＝停電）・
// lit（灯っている窓の割合）・open（その時代の町か）
export function townLook(g, n) {
  const loads = g.loads.filter((l) => l.town === n.id);
  const kw = loads.reduce((a, l) => a + l.kw, 0);
  const tier = townTier(kw);
  const open = Gm.townActive(g, n);
  if (!loads.length) return { tier, state: 'none', lit: 0, open, kw };
  const st = g.last?.towns[n.id];
  if (!st || st.d <= 0) return { tier, state: 'off', lit: 0, open, kw };
  if (st.r >= 0.999) return { tier, state: 'lit', lit: 1, open, kw };
  if (st.r <= 0.001) return { tier, state: 'dark', lit: 0, open, kw };
  return { tier, state: 'part', lit: st.r, open, kw };
}
// 家の形（地点の中心からの位置。下端は y+9）。flat：屋根の平らなビル（窓は2段）
const HOUSES = {
  1: [{ x: -13, w: 12, h: 8 }, { x: 1, w: 12, h: 10 }],
  2: [{ x: -16, w: 10, h: 8 }, { x: -5, w: 10, h: 11 }, { x: 6, w: 10, h: 8 }],
  3: [{ x: -19, w: 9, h: 7 }, { x: -9, w: 8, h: 15, flat: true }, { x: 0, w: 9, h: 9 }, { x: 10, w: 9, h: 7 }],
};
// 窓の数（一部だけ灯るときに、何個を光らせるかの元）
export const windowCount = (tier) => HOUSES[tier].reduce((a, h) => a + (h.flat ? 4 : 2), 0);
// 灯す窓の数：一部だけ届いているときは、少なくとも1つ灯し、少なくとも1つ消す
export function litWindows(look) {
  const n = windowCount(look.tier);
  if (look.state === 'lit') return n;
  if (look.state !== 'part') return 0;
  return Math.min(n - 1, Math.max(1, Math.round(look.lit * n)));
}
export function townSvg(x, y, look) {
  const base = y + 9;
  const lit = litWindows(look);
  let k = 0;
  let houses = '', wins = '';
  for (const h of HOUSES[look.tier]) {
    const X = x + h.x, top = base - h.h;
    const roof = h.flat ? '' : `M${f1(X - 1)},${f1(top)} L${f1(X + h.w / 2)},${f1(top - h.w * 0.45)} L${f1(X + h.w + 1)},${f1(top)}Z`;
    houses += `<rect x="${f1(X)}" y="${f1(top)}" width="${h.w}" height="${h.h}" class="gwall"/>${roof ? `<path d="${roof}" class="groof"/>` : ''}`;
    const rows = h.flat ? [top + 3, top + 8.5] : [top + Math.max(2, h.h * 0.32)];
    for (const wy of rows)
      for (const wx of [X + h.w * 0.22, X + h.w * 0.78 - 2.6]) {
        wins += `<rect x="${f1(wx)}" y="${f1(wy)}" width="2.6" height="2.6" class="${k < lit ? 'gwin on' : 'gwin'}"/>`;
        k++;
      }
  }
  const glow = look.state === 'lit' || look.state === 'part' ? `<circle cx="${x}" cy="${y}" r="25" class="gtglow gsync" fill="url(#gtownglow)" style="opacity:${f1(0.35 + 0.65 * look.lit)}"/>` : '';
  const cls = ['gtown', `t-${look.state}`, look.open ? '' : 'gfuture'].filter(Boolean).join(' ');
  return `${glow}<g class="${cls}">${houses}${wins}</g>`;
}
// 灯りの輪（放射状のグラデーション）。地図の svg の先頭に1回だけ入れる
export const MAP_DEFS = `<defs><radialGradient id="gtownglow"><stop offset="0" stop-color="var(--gglow)" stop-opacity=".95"/><stop offset=".55" stop-color="var(--gglow)" stop-opacity=".35"/><stop offset="1" stop-color="var(--gglow)" stop-opacity="0"/></radialGradient></defs>`;

// ---- 発電所・変電所のアイコン ----
// 種類 → 絵の形。石炭火力（直流・交流・大型）は建物と煙突、流れ込み式は水車小屋、調整池式はダム、変電所は鉄の骨組みと変圧器
export const ICON_OF = { pv: 'pv', wind: 'wind', owind: 'owind', bess: 'bess', dcCoal: 'coal', acCoal: 'coal', bigCoal: 'bigcoal', oilFire: 'bigcoal', lngFire: 'bigcoal', ccFire: 'bigcoal', bio: 'bio', nuclear: 'nuclear', geo: 'geo', ror: 'wheel', pond: 'dam', dam: 'dam', pumped: 'dam', sub: 'sub', lab: 'lab', rotary: 'conv', mercury: 'conv', fcMercury: 'fc', fcThyristor: 'fc', hvdc: 'fc' };
const ORDER = ['dcCoal', 'acCoal', 'bigCoal', 'oilFire', 'lngFire', 'ccFire', 'bio', 'nuclear', 'geo', 'ror', 'pond', 'dam', 'pumped', 'pv', 'wind', 'owind', 'bess', 'sub', 'lab', 'rotary', 'mercury', 'fcMercury', 'fcThyristor', 'hvdc'];
// 大きさの段（1〜3）：その種類の大きさの一覧のどのあたりか（同じ種類が複数あれば合計の出力で）
export function sizeTier(type, kw) {
  if (type === 'lab') return 2;
  const list = type === 'sub' ? Gm.SUB_SIZES.map((m) => m * 1000) : type === 'rotary' || type === 'mercury' ? Gm.CONV_SIZES : type === 'fcMercury' || type === 'fcThyristor' ? Gm.FC_SIZES : type === 'hvdc' ? Gm.HVDC_SIZES : Gm.PLANTS[type].sizes.map((z) => z[0]);
  let r = 0;
  for (let i = 0; i < list.length; i++) if (kw >= list[i] - 1e-9) r = i;
  return 1 + Math.min(2, Math.floor((3 * r) / list.length));
}
// その地点の設備を種類ごとにまとめる。state：work（すべて工事中＝足場）／down（故障・修理中＝赤く点滅）／run（動いている）／stop（止まっている・休止＝灰色）
// building：工事中のものが混じっている（三角コーンは別に出す）
export function assetGroups(g, nodeId) {
  const t = g.t;
  const by = new Map();
  for (const p of g.plants.filter((x) => x.site === nodeId)) {
    if (!by.has(p.type)) by.set(p.type, []);
    by.get(p.type).push({ x: p, kw: p.kw });
  }
  for (const s of g.subs.filter((x) => x.town === nodeId)) {
    if (!by.has('sub')) by.set('sub', []);
    by.get('sub').push({ x: s, kw: s.mva * 1000 });
  }
  for (const c of (g.convs || []).filter((x) => x.town === nodeId)) {
    if (!by.has(c.type)) by.set(c.type, []);
    by.get(c.type).push({ x: c, kw: c.kw });
  }
  for (const f of (g.fcs || []).filter((x) => x.site === nodeId)) {
    if (!by.has(f.type)) by.set(f.type, []);
    by.get(f.type).push({ x: f, kw: f.kw });
  }
  for (const h of (g.hvdcs || []).filter((x) => x.a === nodeId || x.b === nodeId)) {
    if (!by.has('hvdc')) by.set('hvdc', []);
    by.get('hvdc').push({ x: h, kw: h.kw });
  }
  for (const lb of (g.labs || []).filter((x) => x.site === nodeId)) {
    if (!by.has('lab')) by.set('lab', []);
    by.get('lab').push({ x: lb, kw: 1 });
  }
  const out = [];
  for (const type of ORDER) {
    const items = by.get(type);
    if (!items) continue;
    const built = items.filter((i) => i.x.readyAt <= t);
    const kw = items.reduce((a, i) => a + i.kw, 0);
    let state;
    if (!built.length) state = 'work';
    else if (built.some((i) => i.x.downUntil > t)) state = 'down';
    else if (type === 'fcMercury' || type === 'fcThyristor') {
      const r = g.last?.fcs?.[nodeId]?.status;
      state = r === 'oneSide' || r === 'sameHz' || r === 'blackout' ? 'stop' : 'run';
    }
    else if (type === 'hvdc') {
      const anyStop = built.every((i) => {
        const r = g.last?.hvdcs?.[i.x.id]?.status;
        return r === 'oneSide' || r === 'sameNet' || r === 'blackout';
      });
      state = anyStop ? 'stop' : 'run';
    }
    else if (type === 'sub' || type === 'lab' || type === 'rotary' || type === 'mercury') state = 'run';
    else state = built.some((i) => !i.x.idle && (g.last?.plants[i.x.id] || 0) > 0) ? 'run' : 'stop';
    if (type === 'bess' && state !== 'work' && state !== 'down') state = built.some((i) => (g.last?.batIn?.[i.x.id] || 0) > 0.05) ? 'chg' : state; // 1.56.0 充電中は灯りの色を変える
    const subOpts = type === 'sub' ? Object.keys(Gm.SUB_OPTS).filter((k) => built.some((i) => Gm.optOn(i.x, k, t))) : undefined;
    out.push({ type, icon: ICON_OF[type], count: items.length, kw, tier: sizeTier(type, kw), state, building: built.length < items.length, ids: items.map((i) => i.x.id), ...(subOpts?.length ? { subOpts } : {}) });
  }
  return out;
}
// アイコンを置く場所（地点の中心からのずれ）。左上 → 右上 → 左 → 右 → 左下 → 右下
export const SLOTS = [[-27, -15], [27, -15], [-31, 7], [31, 7], [-25, 26], [25, 26]];
// 1.6.0：アイコンを出す向きを地点ごとに決める（いちばん近い地点と反対の側から並べる。近い地点どうしは反対の向きになる）
// 戻り値：-1＝左から（右に近い地点がある）／1＝右から
const SIDE = new WeakMap();
export function iconSide(nodes, id) {
  if (!SIDE.has(nodes)) {
    const m = new Map();
    for (const n of nodes) {
      let best = null, bd = Infinity;
      for (const o of nodes) {
        if (o === n) continue;
        const d = Math.hypot(o.x - n.x, o.y - n.y);
        if (d < bd) (bd = d), (best = o);
      }
      m.set(n.id, best && best.x > n.x ? -1 : 1);
    }
    SIDE.set(nodes, m);
  }
  return SIDE.get(nodes).get(id) ?? -1;
}
// 向きに合わせたアイコンの置き場所（side＝-1 なら今までどおり左から、1 なら左右を入れ替えて右から）
export const slotsFor = (side) => (side === 1 ? SLOTS.map(([x, y]) => [-x, y]) : SLOTS);
export const ICON_SCALE = { 1: 0.72, 2: 0.9, 3: 1.1 };
// 絵の形（-10〜10 の箱。下端は y=8）
const SHAPE = {
  coal: '<path class="gi-b" d="M-8 8V0l4-3v3l4-3v3h2V-6h3.5V8z"/><path class="gi-w" d="M-6 3h2M-2 3h2"/><g class="gsmoke gsync"><path d="M3.8-7c-1.6-2 1.6-3 0-5.4"/></g>',
  bigcoal: '<path class="gi-b" d="M-9 8V-1l4-3v3l4-3v3h1V-7h3V0h1.4V-7h3V8z"/><path class="gi-w" d="M-7 3h2M-3 3h2"/><g class="gsmoke gsync"><path d="M1.5-8c-1.6-2 1.6-3 0-5.4"/><path d="M5.9-8c-1.6-2 1.6-3 0-5.4"/></g>',
  nuclear: '<path class="gi-b" d="M-8.5 8V0a5.5 5.5 0 0 1 11 0V8z"/><rect class="gi-b" x="2.5" y="1" width="6" height="7" rx="1"/><circle class="gi-w" cx="-3" cy="2" r="2"/>',
  // 1.85.0 バイオマス＝丸太の山と、煙突の付いた建屋
  bio: '<path class="gi-b" d="M-1.4 8V-2.4H4.4V-7H7.4V-2.4H9.4V8z"/><path class="gi-w" d="M1 1.6h2M5 1.6h2"/><circle class="gi-b" cx="-8" cy="6" r="2.1"/><circle class="gi-b" cx="-3.8" cy="6" r="2.1"/><circle class="gi-b" cx="-5.9" cy="2.3" r="2.1"/><g class="gsmoke gsync"><path d="M5.9-8c-1.6-2 1.6-3 0-5.4"/></g>',
  // 1.82.0 洋上風力＝波の上の風車（羽根は、発電しているときに回る）
  owind: '<path class="gi-b" d="M-1.1 5L-.5-3.4H.5L1.1 5z"/><path class="gi-w" d="M0-4V-10.4M0-4L5.6-.8M0-4L-5.6-.8"/><path class="gi-w" d="M-9.4 6.4c1.6-1.6 3-1.6 4.7 0s3 1.6 4.7 0s3-1.6 4.7 0s3 1.6 4.7 0M-6 9.2c1.4-1.2 2.6-1.2 4 0s2.6 1.2 4 0s2.6-1.2 4 0"/>',
  // 1.72.0 地熱＝平たい建屋と、湯気の上がる冷却塔
  geo: '<path class="gi-b" d="M-9.4 8V1.6H-1V8zM.6 8L1.6-1.4H8.4L9.4 8z"/><path class="gi-w" d="M-7.4 4.4h1.8M-4.4 4.4h1.8"/><g class="gsmoke gsync"><path d="M3.4-3c-1.6-2 1.6-3 0-5.4"/><path d="M6.8-3c-1.6-2 1.6-3 0-5.4"/></g>',
  wheel: '<path class="gi-b" d="M-9 8V-1l5-4 5 4V8z"/><g class="gwheel gsync"><circle cx="4.5" cy="2.5" r="4.6" class="gi-r"/><path class="gi-s" d="M4.5-2.1v9.2M-.1 2.5h9.2M1.2-.8l6.6 6.6M7.8-.8L1.2 5.8"/></g><path class="gwater gsync" d="M-9.5 9.4q1.6-1.6 3.2 0t3.2 0 3.2 0 3.2 0 3.2 0 3.2 0"/>',
  dam: '<path class="gi-lake" d="M-10-4h7V8h-7z"/><path class="gi-b" d="M-3-8h3.4L7 8H-3z"/><path class="gspray gsync" d="M7.4 3.6q2 1.6 2.4 4.4M5.6 1q3 1.2 4.2 2.6"/>',
  // 1.54.0 太陽光＝傾けたパネルの列、風力＝3 枚羽根の風車（発電しているときだけ回る。見えない円で回転の中心をそろえる）
  pv: '<path class="gi-b" d="M-9.4 0L-7-6.6H9.4L7 0z"/><path class="gi-c" d="M-8.2-3.3H8.2M-4.1 0L-1.7-6.6M1.4 0L3.8-6.6"/><path class="gi-b" d="M-9.4 8.6L-7 2H9.4L7 8.6z"/><path class="gi-c" d="M-8.2 5.3H8.2M-4.1 8.6L-1.7 2M1.4 8.6L3.8 2"/>',
  // 1.56.0 蓄電池＝コンテナの列。右上の灯りは、放電・充電・待機で色が変わる
  bess: '<rect class="gi-b" x="-9.4" y="-7" width="18.8" height="6.6" rx="1"/><rect class="gi-b" x="-9.4" y="1.4" width="18.8" height="6.6" rx="1"/><path class="gi-c" d="M-6.6-5.2v3M-3.8-5.2v3M-1-5.2v3M1.8-5.2v3M-6.6 3.2v3M-3.8 3.2v3M-1 3.2v3M1.8 3.2v3"/><circle class="gi-led" cx="6" cy="-3.7" r="1.9"/><circle class="gi-led" cx="6" cy="4.7" r="1.9"/>',
  wind: '<path class="gi-b" d="M-1.1 9L-.5-2h1L1.1 9z"/><g class="gwheel gsync"><circle cx="0" cy="-2" r="7.4" fill="none"/><path class="gi-s" style="stroke-width:2;stroke-linecap:round" d="M0-2V-9.2M0-2L6.2 1.6M0-2L-6.2 1.6"/></g><circle class="gi-b" cx="0" cy="-2" r="1.6"/>',
  sub: '<path class="gi-f" d="M-8 8V-7M8 8V-7M-9.5-7h19M-8-3h16M-8-3l3.4-4M8-3L4.6-7M-5-7v-2.6M0-7v-2.6M5-7v-2.6"/><rect class="gi-b" x="-4.8" y="0" width="9.6" height="8" rx="1.2"/><circle class="gi-c" cx="-1.7" cy="4" r="2"/><circle class="gi-c" cx="1.7" cy="4" r="2"/>',
  conv: '<rect class="gi-b" x="-7.5" y="-5" width="15" height="12.5" rx="2"/><path class="gi-c" d="M-5.2-1c1-2 2-2 3 0s2 2 3 0M-5.2 3.5h10.4M-5.2 5.4h4M1.2 5.4h4"/>',
  fc: '<rect class="gi-b" x="-8" y="-5.5" width="16" height="13" rx="2"/><path class="gi-c" d="M-5.2-1.2h10.4M3-3.4l2.4 2.2L3 1M5.2 3.4H-5.2M-3 1.2l-2.4 2.2L-3 5.6"/>',
  lab: '<rect class="gi-b" x="-7" y="-2" width="14" height="10" rx="1"/><path class="gi-w" d="M-4.5 1.5h2.5M2 1.5h2.5M-4.5 5h2.5M2 5h2.5"/><path class="gi-f" d="M0-2V-9M-3-6l3-3 3 3"/>',
};
// 足場（工事中）
const SCAFFOLD = '<path class="gi-sc" d="M-8 9V-8M0 9V-8M8 9V-8M-8-5h16M-8 1h16M-8 7h16M-8-5l8 6M0 1l8 6"/>';
export function assetIcon(grp, x, y, slot, side = -1) {
  const S = slotsFor(side);
  const [dx, dy] = S[slot % S.length];
  const cx = x + dx, cy = y + dy;
  const s = ICON_SCALE[grp.tier];
  const r = 11.5;
  const len = Math.hypot(dx, dy) || 1;
  // 地点と短い線でつなぐ（地点の絵とアイコンの丸の間だけ）
  const conn = `<line class="gi-link" x1="${f1(x + (dx / len) * 13)}" y1="${f1(y + (dy / len) * 13)}" x2="${f1(cx - (dx / len) * r * s)}" y2="${f1(cy - (dy / len) * r * s)}"/>`;
  const body = grp.state === 'work' ? `<g opacity=".35">${SHAPE[grp.icon]}</g>${SCAFFOLD}` : SHAPE[grp.icon];
  const count = grp.count > 1 ? `<g class="gi-n"><rect x="5" y="5.5" width="13" height="9" rx="4.5"/><text x="11.5" y="12.4">×${grp.count}</text></g>` : '';
  const rel = grp.subOpts?.length ? `<g class="gsubmark" transform="translate(7.5,-7.5)"><circle r="3.4"/><path d="M-1.5,0.1 L-0.3,1.3 L1.8,-1.3"/></g>` : '';
  return `${conn}<g class="gasset k-${grp.icon} s-${grp.state}" data-asset="${grp.type}" transform="translate(${f1(cx)},${f1(cy)}) scale(${s})"><circle r="${r}" class="gi-bg${grp.state === 'down' ? ' gblink gsync' : ''}"/>${body}${count}${rel}</g>`;
}
// 地点のアイコンをまとめて（町はアイコンが家並みの左右に、用地は菱形の左右に並ぶ）
export function assetsSvg(g, n, x, y, side = -1) {
  return assetGroups(g, n.id).map((grp, i) => assetIcon(grp, x, y, i, side)).join('');
}

// ---- 1.8.2 記念の建物と景色（見た目だけ）：町のまわりに小さな絵。形は -9〜9 の箱（下端は y=6）----
export const DECOR_SHAPE = {
  lamps: '<path class="gd-road" d="M-8.5 6.2H8.5"/><path class="gd-post" d="M-6 6V-3.2M0 6V-3.2M6 6V-3.2"/><circle class="gd-lamp" cx="-6" cy="-4.2" r="1.7"/><circle class="gd-lamp" cx="0" cy="-4.2" r="1.7"/><circle class="gd-lamp" cx="6" cy="-4.2" r="1.7"/>',
  monument: '<path class="gd-stone" d="M-1.9 4.6L-1.2-6.2L0-8.4L1.2-6.2L1.9 4.6Z"/><rect class="gd-stone2" x="-4.6" y="4.4" width="9.2" height="2.2" rx=".6"/>',
  clock: '<rect class="gd-wall" x="-3.2" y="-5.4" width="6.4" height="11.6"/><path class="gd-roof" d="M-4.2-5.4L0-9.6L4.2-5.4Z"/><circle class="gd-face" cx="0" cy="-1.8" r="2.1"/><path class="gd-hand" d="M0-1.8V-3.2M0-1.8H1.2"/>',
  fountain: '<ellipse class="gd-pool" cx="0" cy="4.6" rx="7.4" ry="2.2"/><path class="gd-jet" d="M0 4V-4.6M0-4.6C-2.2-4.6-3.6-2-4.2 1.6M0-4.6C2.2-4.6 3.6-2 4.2 1.6"/>',
  station: '<rect class="gd-wall" x="-8" y="-1.6" width="16" height="7.8"/><path class="gd-roof" d="M-9.2-1.6L0-6.8L9.2-1.6Z"/><rect class="gd-door" x="-1.6" y="1.8" width="3.2" height="4.4"/><path class="gd-win" d="M-6 1.2h2.4M3.6 1.2h2.4"/>',
  cinema: '<rect class="gd-wall" x="-7" y="-3.4" width="14" height="9.6"/><rect class="gd-sign" x="-6.2" y="-7.6" width="12.4" height="3.6" rx=".8"/><path class="gd-signl" d="M-4.4-5.8h8.8"/><rect class="gd-door" x="-2" y="1.6" width="4" height="4.6"/>',
  // 1.31.0 百貨店（窓の並ぶ 4 階建てと屋上の旗）・テレビ塔（鉄塔と展望台・航空灯）・ネオンの繁華街（縦長の看板 2 枚）
  depart: '<rect class="gd-wall" x="-6.6" y="-6" width="13.2" height="12.2"/><rect class="gd-roof" x="-7.2" y="-7.2" width="14.4" height="1.4"/><path class="gd-hand" d="M4.6-7.2V-9.6"/><path class="gd-sign" d="M4.6-9.6h2.4v1.2h-2.4z"/><path class="gd-win" d="M-4.6-3.6h9.2M-4.6-.6h9.2M-4.6 2.4h3M1.6 2.4h3"/><rect class="gd-door" x="-1.4" y="2.6" width="2.8" height="3.6"/>',
  tvtower: '<path class="gd-tower" d="M-5 6.2L-.9-7.4H.9L5 6.2M-3.2 0H3.2M-4.2 3.4H4.2M-3.2 0L4.2 3.4M3.2 0L-4.2 3.4"/><rect class="gd-deck" x="-2.8" y="-4.6" width="5.6" height="2" rx=".5"/><path class="gd-hand" d="M0-7.4V-9.4"/><circle class="gd-red" cx="0" cy="-9.4" r=".9"/>',
  neon: '<rect class="gd-wall" x="-7.6" y="-1" width="15.2" height="7.2"/><rect class="gd-neon1" x="-6.4" y="-8.6" width="3.6" height="8.6" rx=".6"/><rect class="gd-neon2" x="2.6" y="-7.4" width="3.6" height="7.4" rx=".6"/><path class="gd-signl" d="M-4.6-7v5.4M4.4-6v4.4"/><path class="gd-win" d="M-6 2.6h3M-1.4 2.6h3M3.2 2.6h3"/>',
};
export function decorSvg(kind, x, y, scale = 1) {
  return `<g class="gdecor d-${kind}" transform="translate(${f1(x)},${f1(y)}) scale(${scale})"><circle r="9.5" class="gd-bg"/>${DECOR_SHAPE[kind] || ''}</g>`;
}
// 画面の文字の前に添える小さな絵（HTML）
export const decorIcon = (kind) => `<svg class="gdeci" viewBox="-10.5 -10.5 21 21" aria-hidden="true">${decorSvg(kind, 0, 0)}</svg>`;

// ---- 1.10.3 地図の使い手側の動き（案2）：幅 60 km 以下・画面の中の町だけ ----
// 工場（動力）＝小さな工場＋回る歯車＋稼働中の煙、町の動力＝商店の看板の明滅、海沿い石炭火力＝運搬船。届いていなければ暗く停止
export function mapTownMotionSvg(g, n, x, y, t = g.t) {
  const h = ((t % 24) + 24) % 24;
  const st = g.last?.towns?.[n.id];
  const lit = !!st && st.d > 1e-6 && st.r > 0.01;
  const night = h >= 17 || h < 6;
  const loads = (g.loads || []).filter((l) => l.town === n.id);
  let s = '';
  // 工場（動力）：町の右下（アイコンや名前と重なりにくい位置）
  if (loads.some((l) => l.type === 'factory')) {
    const f = Gm.LOADS.factory.shape[h] || 0;
    const run = lit && f >= 0.4;
    const fx = f1(x + 22), fy = f1(y + 18);
    s += `<g class="gmm gmm-fac${run ? ' run' : ' dark'}" transform="translate(${fx},${fy})">`
      + `<rect x="-8" y="-2" width="12" height="8" rx=".8" class="gmm-b"/>`
      + `<path d="M-8,-2 L-4,-6 V-2 L0,-6 V-2 L4,-6 V-2Z" class="gmm-r"/>`
      + `<rect x="4" y="-9" width="3" height="15" class="gmm-ch"/>`
      + `<g transform="translate(-2,2)"><g class="gmm-gear gsync"><circle r="2.8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="1.7 1.3"/></g></g>`
      + (run ? `<circle cx="5.5" cy="-11" r="2.2" class="gmm-sm gsync"/>` : '')
      + `</g>`;
  }
  // 町の動力（商店）：町の左下（看板がゆっくり明滅）
  if (loads.some((l) => l.type === 'shop')) {
    const f = Gm.LOADS.shop.shape[h] || 0;
    const run = lit && (f >= 0.4 || night);
    const sx = f1(x - 22), sy = f1(y + 18);
    s += `<g class="gmm gmm-shop${run ? ' run' : ' dark'}" transform="translate(${sx},${sy})">`
      + `<rect x="-6.5" y="-3" width="13" height="9" rx=".8" class="gmm-b"/>`
      + `<rect x="-5.5" y="-6.2" width="11" height="3.2" rx=".8" class="gmm-sign gsync"/>`
      + `<rect x="-4" y="0" width="3" height="3" class="gmm-w"/><rect x="1" y="0" width="3" height="3" class="gmm-w"/>`
      + `</g>`;
  }
  // 海沿いの完成済み石炭火力：石炭運搬船が沖と発電所の間を行き来する
  if (n.tags?.includes('coast')) {
    const coals = (g.plants || []).filter((p) => p.site === n.id && p.readyAt <= t && Gm.PLANTS[p.type].coal);
    if (coals.length) {
      const active = coals.some((p) => !p.idle && p.downUntil <= t && (g.last?.plants?.[p.id] || 0) > 0);
      const bx = f1(x + 28), by = f1(y + 28);
      s += `<g class="gmm gmm-ship${active ? ' run' : ' dark'}" transform="translate(${bx},${by})">`
        + `<g class="gmm-boat gsync"><path d="M-7,1 L-5,4.2 H5 L7,1 Z" class="gmm-hull"/><rect x="-3" y="-2" width="5" height="3" class="gmm-cab"/><path d="M-5.5,1 L-3.5,-1 L-1.5,1Z" class="gmm-coal"/></g>`
        + `</g>`;
    }
  }
  // 1.10.4 電鉄（路面電車）：町の上に短い線路と小さな電車（届いていなければ暗く停止）
  if (loads.some((l) => l.type === 'tram')) {
    const f = Gm.LOADS.tram.shape[h] || 0;
    const tramOk = st?.tramR != null ? st.tramR > 0.01 : lit && Gm.convCapAt(g, n.id, t) > 0;
    const run = tramOk && f > 0 && !((g.tramDown?.[n.id] || 0) > t);
    s += mapTramSvg({ x: x - 16, y: y - 22 }, { x: x + 16, y: y - 22 }, run);
  }
  return s;
}

// 1.10.4 電鉄（地図用）：短い線路と小さな電車（running が真なら往復、偽なら暗く停止）
export function mapTramSvg(a, b, running = false) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 6) return '';
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  return `<g class="gmm gmm-tram${running ? ' run' : ' dark'}">`
    + `<line x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}" class="gmm-rail"/>`
    + `<g transform="translate(${f1(mx)},${f1(my)}) rotate(${f1(ang)})">`
    + `<g class="gmm-car gsync"><rect x="-5" y="-2.2" width="10" height="4.4" rx="1.2" class="gmm-tbody"/>${running ? '<circle cx="0" cy="-2.6" r="1.1" class="gmm-tspark"/>' : ''}</g>`
    + `</g></g>`;
}
