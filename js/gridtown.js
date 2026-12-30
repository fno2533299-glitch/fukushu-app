// 1.10.3 町の画面（町を見る：案1）と電鉄の準備部品・物と単元の対応表（画面に依存しない計算と SVG 生成）
// 試作：試作/町の画面_試作_v1.html。左から右へ（入ってくる線 → 変電所 → 電柱・柱上変圧器・接地 → 建物・記念の建物）
import * as Gm from './grid.js';
import * as Mn from './gridmenu.js';
import * as Art from './gridart.js';

// ---- 1.4 物と単元の対応表（すべての単元 ID は ツール/科目定義.json にあること） ----
export const TOWN_OBJECTS = {
  line: {
    name: '送電線・配電線',
    units: ['denken3-denryoku-U06', 'denken2-denryoku-U06', 'transmission-1-U04', 'transmission-1-U05', 'power-system-U06', 'power-system-U07'],
  },
  sub: {
    name: '変電所',
    units: ['denken3-denryoku-U05', 'denken2-denryoku-U05', 'denken3-kikai-U04', 'denken2-kikai-U04', 'generation-U12'],
  },
  conv: {
    name: '電鉄用の変換所',
    pic: 'rotary',
    units: ['denken3-kikai-U05', 'denken2-kikai-U05', 'denken3-kikai-U03', 'electronic-c-U14'],
  },
  fc: {
    name: '周波数変換所（FC）',
    pic: 'fcMercury',
    units: ['transmission-1-U11', 'transmission-1-U12', 'denken3-kikai-U05', 'denken2-kikai-U05', 'power-system-U14'],
  },
  pole: {
    name: '柱上変圧器・配電線',
    units: ['denken3-denryoku-U07', 'denken2-denryoku-U07', 'denken3-kikai-U04', 'denken2-kikai-U04'],
  },
  earth: {
    name: '接地（B種接地）',
    units: ['denken3-hoki-U03', 'denken2-hoki-U03'],
  },
  lamp: {
    name: '街灯（電灯）',
    pic: 'load_lamp',
    units: ['denken3-kikai-U07', 'denken2-kikai-U07', 'generation-U01'],
  },
  home: {
    name: '住宅',
    pic: 'load_home',
    units: ['generation-U01', 'power-system-U01', 'denken3-hoki-U05'],
  },
  cool: {
    name: '冷房・家電（エアコン・テレビ）',
    pic: 'load_cool',
    units: ['generation-U01', 'power-system-U06', 'denken3-kikai-U07', 'denken2-kikai-U07'],
  },
  shop: {
    name: '商店（町の動力）',
    pic: 'load_shop',
    units: ['denken3-kikai-U02', 'denken2-kikai-U02', 'denken3-kikai-U06', 'denken2-kikai-U06'],
  },
  factory: {
    name: '工場（動力・モータ）',
    pic: 'load_factory',
    units: ['denken3-kikai-U02', 'denken2-kikai-U02', 'circuit-b-U11', 'denken3-kikai-U06', 'denken2-kikai-U06'],
  },
  hot: {
    name: '染物工場の湯',
    units: ['denken2-kikai-U07', 'denken3-kikai-U07'],
  },
  cell: {
    name: '肥料工場の電解槽',
    units: ['denken2-kikai-U08', 'denken3-kikai-U08'],
  },
  furnace: {
    name: '工場の電気炉（電熱）',
    pic: 'load_factory',
    units: ['denken3-kikai-U07', 'denken2-kikai-U07'],
  },
  tram: {
    name: '電鉄（電車）',
    pic: 'load_tram',
    units: ['denken3-kikai-U01', 'denken2-kikai-U01', 'denken3-kikai-U05'],
  },
  decor: {
    name: '記念の建物',
    units: [],
  },
  // 1.35.0 町の火力発電所（押すと「発電所を見る」）
  plant: {
    name: '火力発電所',
    units: ['generation-U05', 'generation-U06', 'generation-U07', 'denken3-denryoku-U02', 'denken2-denryoku-U02'],
  },
  // 1.15.0 給電指令所（マイクロ波のアンテナ）
  ctrl: {
    name: '給電指令所',
    pic: 'ctrl', // 1.34.1 G70
    units: ['power-system-U01', 'power-system-U02', 'telecom-1-U01', 'telecom-1-U05', 'telecom-1-U03', 'rikugi1-a-U03'],
  },
};

// 建物の最大数と種別ごとの上限（スマホで滑らかに動く上限＝合計 10）
export const MAX_BUILDINGS = 10;
const BUILDING_W = { home: 76, shop: 92, factory: 168, lamp: 26, cell: 64, hot: 62 };
const BUILDING_X0 = 248, BUILDING_X1 = 880;
const KIND_MAX = { lamp: 3, home: 3, shop: 2, factory: 2 };
// 需要量（kW）から 1 種類の建物数を決める（少しでもあれば 1、大きいほど増やす）
function countForKind(kind, kw) {
  if (!(kw > 0)) return 0;
  const max = KIND_MAX[kind] || 1;
  if (kind === 'lamp') return Math.min(max, kw >= 500 ? 3 : kw >= 60 ? 2 : 1);
  if (kind === 'home') return Math.min(max, kw >= 1000 ? 3 : kw >= 100 ? 2 : 1);
  if (kind === 'shop') return Math.min(max, kw >= 300 ? 2 : 1);
  if (kind === 'factory') return Math.min(max, kw >= 2000 ? 2 : 1);
  return 1;
}

// 受けている需要の種類ごとの量から建物一覧を決める（テスト対象）
export function townBuildings(g, townId) {
  const by = { lamp: 0, home: 0, shop: 0, factory: 0, cool: 0 };
  for (const l of g.loads || []) if (l.town === townId && l.type in by) by[l.type] += l.kw0 ?? l.kw;
  const out = [];
  for (const kind of ['home', 'shop', 'factory', 'lamp']) {
    const kw = kind === 'home' ? (by.home || by.cool) : by[kind];
    const n = countForKind(kind, kw);
    for (let i = 0; i < n; i++) {
      out.push({ id: `${kind}${i + 1}`, kind, idx: i, cut: i === 0 && kind !== 'lamp' });
    }
  }
  if (!out.length) out.push({ id: 'home0', kind: 'home', idx: 0, cut: true, empty: true });
  return out.slice(0, MAX_BUILDINGS);
}

// 届いている割合が下がったとき、暗くなる決まった順番（テスト対象）
// 工場 → 商店 → 住宅（後ろから）→ 街灯（後ろから）の優先順。同じ建物一覧なら毎回同じ
const DARK_PRIO = { factory: 0, shop: 1, home: 2, lamp: 3 };
export function darkOrder(buildings) {
  return [...buildings]
    .sort((a, b) => (DARK_PRIO[a.kind] - DARK_PRIO[b.kind]) || (b.idx - a.idx) || a.id.localeCompare(b.id))
    .map((b) => b.id);
}
export function darkSet(buildings, rate) {
  if (rate >= 0.999) return new Set();
  if (rate <= 0.001) return new Set(buildings.map((b) => b.id));
  const ord = darkOrder(buildings);
  const n = Math.min(ord.length, Math.max(1, Math.round((1 - rate) * ord.length)));
  return new Set(ord.slice(0, n));
}

// その町に入ってくる最も高い電圧の線と、完成済みの変圧器
function incomingLine(g, townId, t) {
  const ls = (g.lines || []).filter((l) => l.readyAt <= t && !l.hzTrip && (l.a === townId || l.b === townId));
  if (!ls.length) return null;
  return ls.reduce((best, l) => (Gm.LINES[l.kind].kv > Gm.LINES[best.kind].kv ? l : best), ls[0]);
}

// 町の画面の現在の状態（計算のみ。SVG の生成にも差分更新にも使う）
export function townSceneState(g, townId) {
  const t = g.t;
  const h = ((t % 24) + 24) % 24;
  const n = Gm.nodeOf(g, townId);
  const nightLvl = Mn.nightOf(t); // 1:夜, 0.5:夕・明け, 0:昼
  const era = g.era || 1;
  const loads = (g.loads || []).filter((l) => l.town === townId);
  const st = g.last?.towns?.[townId] || null;
  const black = (g.black?.[townId] || 0) > t;
  const hasLoad = loads.length > 0;
  const rate = !hasLoad ? 0 : black ? 0 : st ? st.r : 1;

  // 需要の種類ごとの今の大きさ（LOADS.shape と季節・制限を反映した loadKw の合計）
  const demandBy = {};
  let totalNow = 0;
  let totalMax = 0;
  for (const k of ['lamp', 'home', 'cool', 'shop', 'factory', 'tram']) {
    const ls = loads.filter((l) => l.type === k);
    if (!ls.length) continue;
    const maxKw = ls.reduce((a, l) => a + l.kw, 0);
    const nowKw = ls.reduce((a, l) => a + Gm.loadKw(g, l, t), 0);
    const shape = Gm.LOADS[k].shape[h];
    demandBy[k] = {
      key: k,
      name: Gm.LOADS[k].name,
      nowKw,
      maxKw,
      shape,
      cap: ls.every((l) => Gm.loadHasGoodPf(l)),
      inv: ls.some((l) => (l.mach && !l.mach.auto && l.mach.start === 'inv') || Gm.driveGoodPf(l)), // 1.34.0 抄紙機の駆動のインバータも
    };
    totalNow += nowKw;
    totalMax += maxKw;
  }
  const servedNow = st ? st.d * st.r : totalNow * rate;

  const line = incomingLine(g, townId, t);
  const lineK = line ? Gm.LINES[line.kind] : null;
  const subs = (g.subs || []).filter((s) => s.town === townId && s.readyAt <= t);
  const subMva = subs.reduce((a, s) => a + s.mva, 0);
  const convs = (g.convs || []).filter((c) => c.town === townId && c.readyAt <= t);
  const convKw = convs.reduce((a, c) => a + c.kw, 0);
  const convActiveKw = convs.filter((c) => c.downUntil <= t).reduce((a, c) => a + c.kw, 0);
  const fcs = (g.fcs || []).filter((f) => f.site === townId && f.readyAt <= t);
  const hvdcs = (g.hvdcs || []).filter((h) => (h.a === townId || h.b === townId) && h.readyAt <= t);
  // 1.15.0 給電指令所（建物ができてから）と、この町から出るマイクロ波の回線
  const ctrl = g.ctrl?.site === townId && g.ctrl.readyAt <= t ? { stage: g.ctrl.stage || 0, micro: (g.links || []).filter((k) => (k.a === townId || k.b === townId) && k.readyAt <= t).length } : null;
  const fcKw = fcs.reduce((a, f) => a + f.kw, 0) + hvdcs.reduce((a, h) => a + h.kw, 0);
  const fcActiveKw = fcs.filter((f) => f.downUntil <= t).reduce((a, f) => a + f.kw, 0) + hvdcs.filter((h) => h.downUntil <= t).reduce((a, h) => a + h.kw, 0);
  const fcFlow = g.last?.fcs?.[townId] || null;
  const hvdcFlow = hvdcs.map((h) => g.last?.hvdcs?.[h.id]).find((r) => r && r.totalKw > 0.5) || null;
  const dcOnly = (!line || lineK.dc) && !subs.length && (g.plants || []).some((p) => p.site === townId && !Gm.PLANTS[p.type].ac);

  const buildings = townBuildings(g, townId);
  const darks = darkSet(buildings, hasLoad ? rate : 0);
  const decors = Gm.decorsOf(g, townId);
  // 1.31.0 賑わいの段・町の出来事・記念の建物の灯り（停電・届く割合が半分より下で消える）
  const bustle = Gm.bustleOf(g, townId);
  const tev = Gm.townEvAt(g, townId, t);
  const tevLive = !!tev && Gm.townEvLive(tev, t);
  const decorDark = !hasLoad || black || rate < 0.5;
  const decorState = nightLvl > 0 ? (decorDark ? 'dark' : 'glow') : 'day';
  // 1.35.0 この町に建っている火力（工事中も）。景色には大きい順に 2 つまで描き、残りは「ほか ◯ 台」
  const tplants = townPlantsOf(g, townId);
  const plants = tplants.slice(0, PLANT_MAX).map((p) => ({ id: p.id, type: p.type, kw: p.kw, ...(p.bf ? { bf: p.bf } : {}), build: p.readyAt > t, run: Gm.plantReady(p, t) && (g.last?.plants?.[p.id] || 0) > 1e-6 }));
  const plantMore = Math.max(0, tplants.length - PLANT_MAX);
  const W = townSceneW(decors.length, plants.length);

  // 出来事と事故
  const weather = Gm.evOn(g, 'snowstorm', t)
    ? 'snow'
    : Gm.evOn(g, 'typhoon', t)
      ? 'storm'
      : Gm.evOn(g, 'heat', t)
        ? 'heat'
        : Gm.evOn(g, 'cold', t)
          ? 'cold'
          : townRain(g, townId, t)
            ? 'rain'
            : 'clear';
  const lineAlert = !!line && (line.downUntil > t || line.c1Until > t || (g.incidents || []).some((i) => i.line === line.id));
  const subAlert = subs.some((s) => s.downUntil > t || (g.incidents || []).some((i) => i.sub === s.id));
  const convAlert = convs.some((c) => c.downUntil > t || (g.incidents || []).some((i) => i.conv === c.id));
  const fcAlert = fcs.some((f) => f.downUntil > t || (g.incidents || []).some((i) => i.fc === f.id)) || hvdcs.some((h) => h.downUntil > t || (g.incidents || []).some((i) => i.hvdc === h.id));
  const hasTram = !!demandBy.tram;
  const tramDown = (g.tramDown?.[townId] || 0) > t;
  const tramRate = !hasTram ? 0 : black || tramDown ? 0 : st?.tramR != null ? st.tramR : convActiveKw > 0 ? Math.min(1, convActiveKw / Math.max(1e-6, demandBy.tram.nowKw || 1)) : 0;
  const tramRunning = hasTram && !tramDown && tramRate >= 0.5 && (demandBy.tram.shape || 0) > 0;
  const tramChop = hasTram && (g.loads || []).some((l) => l.town === townId && l.type === 'tram' && l.train && !l.train.auto && l.train.ctrl !== 'res'); // 1.29.0 チョッパの電車は銀の車体に帯
  const hasCool = !!demandBy.cool;
  const roofK = demandBy.home ? Gm.roofK(g) : 0; // 1.54.1 屋根の太陽光（家庭の契約に対する割合）
  const coolRunning = hasCool && !black && rate >= 0.5 && Gm.seasonOf(t) === 1 && h >= 11 && h <= 17;
  const hasAsk = (g.mach?.asks || []).some((a) => a.town === townId);
  const shopLight = Gm.townLightSrc(g, townId); // 1.32.0 蛍光灯・水銀灯の型番が入った町は、夜の店先の灯りを白・青白に
  const vecDrive = Gm.townHasVecDrive(g, townId); // 1.34.0 ベクトル制御の型番が入った工場は、制御盤の緑の灯り
  // 1.53.0 納めた町には、工場の横に電解槽の建屋（入りきらないときは 2 つ目の工場・3 つ目の家の場所を使う）
  const cell = Gm.townCell(g, townId);
  if (cell) {
    cell.run = cell.use === 'surplus' ? cell.now > 0.5 : rate >= 0.5;
    const i2 = buildings.findIndex((b) => b.kind === 'factory' && b.idx === 1);
    if (i2 >= 0) buildings.splice(i2, 1);
    if (buildings.filter((b) => b.kind !== 'lamp').length > 5) {
      const h3 = buildings.findIndex((b) => b.kind === 'home' && b.idx === 2);
      if (h3 >= 0) buildings.splice(h3, 1);
    }
    const at = buildings.findIndex((b) => b.kind === 'factory');
    buildings.splice(at >= 0 ? at + 1 : buildings.length, 0, { id: 'cell1', kind: 'cell', idx: 0 });
  }
  // 1.55.0 納めた町には、工場の横に湯の設備（入りきらない分は、2 つ目の工場・家・店の場所を使う）
  const liftD = Gm.townLiftDesign(g, townId), lift = liftD ? { id: Gm.liftModelId(liftD), d: liftD } : null; // 1.70.0 納めた町のビルにエレベーター
  const hot = Gm.townHot(g, townId);
  if (hot) {
    hot.run = hot.now > 0.5 && rate >= 0.5;
    const at = buildings.findIndex((b) => b.kind === 'factory');
    buildings.splice(at >= 0 ? at + 1 : buildings.length, 0, { id: 'hot1', kind: 'hot', idx: 0 });
    for (const [k, i] of [['factory', 1], ['home', 2], ['shop', 1], ['home', 1]]) {
      const main = buildings.filter((b) => b.kind !== 'lamp');
      if (main.reduce((a, b) => a + BUILDING_W[b.kind] + 4, -4) <= BUILDING_X1 - BUILDING_X0) break;
      const j = buildings.findIndex((b) => b.kind === k && b.idx === i);
      if (j >= 0) buildings.splice(j, 1);
    }
  }
  const crowd = crowdOf({
    stage: hasLoad ? bustle.stage : 1,
    h,
    era,
    black: hasLoad && (black || rate < 0.5),
    night: nightLvl > 0,
    rain: weather === 'rain' || weather === 'storm',
    sale: tev?.key === 'sale' && tevLive,
    matsuri: tev?.key === 'matsuri' && tevLive,
    fireworks: tev?.key === 'matsuri' && tevLive && h === 20 && !black,
  });

  // 流れの速さ（その町へ入る量に応じて 0.5〜1.8s）
  const flowKw = servedNow;
  const fs = flowKw > 0.1 ? `${Math.max(0.5, 1.7 - Math.min(1.2, Math.log10(1 + flowKw) * 0.28)).toFixed(2)}s` : '0s';

  const structKey = [
    townId,
    era,
    line ? line.kind : dcOnly ? 'dc' : 'none',
    subs.length ? subMva : 0,
    convs.length ? `${convs.map((c) => c.type).join(',')}:${convKw}` : 0,
    (fcs.length || hvdcs.length) ? `${fcs.map((f) => f.type).join(',')}+${hvdcs.length}:${fcKw}` : 0,
    hasTram ? 1 : 0,
    hasCool ? 1 : 0,
    Math.ceil(roofK * 4),
    buildings.map((b) => b.id).join(','),
    decors.map((d) => d.kind).join(','),
    plants.map((p) => `${p.id}${p.build ? 'b' : ''}`).join(',') + (plantMore ? `+${plantMore}` : ''),
    ctrl ? `c${ctrl.stage}m${ctrl.micro}` : '',
    hasAsk ? 'ask' : '',
    shopLight || '',
    vecDrive ? 'vec' : '',
    cell ? `cell${cell.use}` : '',
    lift ? `lift${lift.id}` : '',
    hot ? `hot${hot.ev.id}${Math.round((hot.level || 0) * 8)}` : '',
    `b${hasLoad ? bustle.stage : 1}`,
    tev ? tev.key : '',
  ].join('|');

  return {
    townId,
    name: n?.name || townId,
    t,
    h,
    era,
    nightLvl,
    weather,
    line,
    lineK,
    dcOnly,
    subs,
    subMva,
    convs,
    convKw,
    convActiveKw,
    fcs,
    hvdcs,
    fcKw,
    fcActiveKw,
    fcFlow,
    hvdcFlow,
    buildings,
    darks,
    decors,
    demandBy,
    totalNow,
    totalMax,
    servedNow,
    rate,
    black,
    hasLoad,
    lineAlert,
    subAlert,
    convAlert,
    fcAlert,
    fs,
    hasTram,
    tramDown,
    tramRate,
    tramRunning,
    tramChop,
    hasCool,
    roofK,
    coolRunning,
    hasAsk,
    shopLight,
    vecDrive,
    cell,
    hot,
    lift,
    ctrl,
    bustle,
    tev,
    tevLive,
    decorState,
    plants,
    plantMore,
    crowd,
    W,
    structKey,
  };
}

// ---- 1.31.0 人と乗り物（賑わいの段で数が決まる。動くものは 1 画面 12 個まで。「動きを減らす」の設定では CSS で止まる）----
export const CROWD_MAX = 12;
const PEOPLE_N = [0, 0, 2, 4, 6, 8]; // 段 → 人
const VEH_N = [0, 0, 1, 2, 3, 4]; // 段 → 乗り物
export const FIREWORKS_N = 3;
// 時代の乗り物（明治＝人力車、大正＝自転車、昭和前期＝乗合バス、戦後復興＝オート三輪、高度成長＝自家用車とトラック）
export function vehKindsOf(era) {
  if (era <= 2) return ['rickshaw'];
  if (era === 3) return ['bike'];
  if (era === 4) return ['bus'];
  if (era === 5) return ['trike'];
  return ['car', 'truck'];
}
// 時刻の流れ（電鉄の需要の形とそろえる）：6〜9 時は右（駅・工場の側）へ、10〜15 時は商店のまわり、16〜19 時は左（家の側）へ、22〜5 時は 1〜2 人だけ
export function crowdMode(h) {
  if (h >= 22 || h <= 5) return 'late';
  if (h >= 6 && h <= 9) return 'right';
  if (h >= 10 && h <= 15) return 'shop';
  if (h >= 16 && h <= 19) return 'left';
  return 'eve';
}
export function crowdOf({ stage = 1, h = 12, era = 1, black = false, night = false, rain = false, sale = false, matsuri = false, fireworks = false } = {}) {
  const mode = crowdMode(h);
  let people = PEOPLE_N[stage] || 0;
  let veh = VEH_N[stage] || 0;
  if (mode === 'late' && !matsuri) {
    people = people ? (stage >= 3 ? 2 : 1) : 0;
    veh = Math.min(veh, 1);
  }
  if (sale || matsuri) people += 2; // 大売り出し・夏祭りは人が増える
  const fw = fireworks ? FIREWORKS_N : 0;
  veh = Math.min(veh, CROWD_MAX - fw);
  people = Math.max(0, Math.min(people, CROWD_MAX - fw - veh));
  const kinds = vehKindsOf(era);
  const vehs = Array.from({ length: veh }, (_, i) => kinds[i % kinds.length]);
  const stop = !!black; // 停電：人は止まり、乗り物は灯りなしでゆっくり
  const head = !!night && !black;
  const key = [mode, people, vehs.join(','), stop ? 's' : '', head ? 'h' : '', rain ? 'r' : '', fw, sale ? 'sale' : '', matsuri ? 'mat' : ''].join('|');
  return { mode, people, vehs, fireworks: fw, stop, head, umbrella: !!rain, key, total: people + veh + fw };
}
const PED_COLORS = ['#c0504d', '#4f81bd', '#9bbb59', '#8064a2', '#f79646', '#4bacc6', '#d4a017', '#7f6a5a', '#c06090', '#5a8f6a'];
function personSvg(i, umbrella) {
  const c = PED_COLORS[i % PED_COLORS.length];
  return `<circle cy="-16" r="3.3" fill="#f1d3b3"/><path d="M-3.2 -12.5 H3.2 V-4 H-3.2Z" fill="${c}"/><path d="M-1.6 -4 L-2.4 0 M1.6 -4 L2.4 0" stroke="#3a3328" stroke-width="1.6" stroke-linecap="round"/>${umbrella ? `<path d="M-8 -21 Q0 -30 8 -21Z" fill="${PED_COLORS[(i + 3) % PED_COLORS.length]}"/><path d="M0 -21 V-12" stroke="#3a3328" stroke-width="1"/>` : ''}`;
}
// 乗り物の形（右向き・車輪の下が y=0）。前照灯（thead）は夜だけ出す
const headL = (x, y) => `<path class="thead" d="M${x} ${y} l46 -9 v18 Z" fill="#ffeaa0" opacity=".42"/><circle class="theadb" cx="${x}" cy="${y}" r="2.2"/>`;
const VEH_SHAPE = {
  rickshaw: `<circle cx="-4" cy="-10" r="10" fill="none" stroke="#3a2c20" stroke-width="2"/><path d="M-4 -10 V-20 M-14 -22 H4 V-12 H-14Z" stroke="#3a2c20" stroke-width="1.6" fill="#7a2e24"/><path d="M4 -14 L26 -10" stroke="#3a2c20" stroke-width="1.8"/><circle cx="29" cy="-24" r="3.2" fill="#f1d3b3"/><path d="M26 -20 H32 V-11 H26Z" fill="#2c3e66"/><path d="M27.5 -11 L26 0 M30.5 -11 L33 0" stroke="#3a3328" stroke-width="1.6"/>${headL(34, -16)}`,
  bike: `<circle cx="-10" cy="-6" r="6" fill="none" stroke="#2a2f3a" stroke-width="1.6"/><circle cx="10" cy="-6" r="6" fill="none" stroke="#2a2f3a" stroke-width="1.6"/><path d="M-10 -6 L-2 -16 H8 L10 -6 M-2 -16 L0 -6" stroke="#8a2f2f" stroke-width="1.6" fill="none"/><circle cx="-1" cy="-30" r="3.2" fill="#f1d3b3"/><path d="M-4 -26 H2 V-17 H-4Z" fill="#4f6a8f"/>${headL(14, -14)}`,
  bus: `<rect x="-32" y="-30" width="64" height="25" rx="5" fill="#d9a441"/><rect x="-32" y="-14" width="64" height="5" fill="#8f5f1f"/>${[-26, -14, -2, 10].map((x) => `<rect x="${x}" y="-26" width="9" height="8" rx="1" class="tvwin"/>`).join('')}<rect x="22" y="-26" width="7" height="12" rx="1" class="tvwin"/><circle cx="-18" cy="-5" r="5" fill="#222"/><circle cx="18" cy="-5" r="5" fill="#222"/>${headL(32, -11)}`,
  trike: `<rect x="-26" y="-20" width="30" height="12" fill="#6d7f5b"/><path d="M4 -8 V-24 H16 L22 -14 V-8Z" fill="#4f8a4f"/><rect x="8" y="-21" width="7" height="6" class="tvwin"/><circle cx="-16" cy="-5" r="5" fill="#222"/><circle cx="16" cy="-5" r="5" fill="#222"/>${headL(22, -11)}`,
  car: `<path d="M-22 -6 V-14 Q-20 -16 -12 -16 L-6 -24 H8 L14 -16 Q22 -16 22 -12 V-6Z" fill="#3c6fb0"/><path d="M-4 -22 H6 L10 -16 H-8Z" class="tvwin"/><circle cx="-12" cy="-5" r="4.5" fill="#222"/><circle cx="12" cy="-5" r="4.5" fill="#222"/>${headL(22, -11)}`,
  truck: `<rect x="-30" y="-30" width="38" height="24" fill="#d8d8d0" stroke="#8a8a80" stroke-width="1"/><path d="M8 -6 V-24 H20 L27 -15 V-6Z" fill="#c0504d"/><rect x="12" y="-22" width="8" height="6" class="tvwin"/><circle cx="-18" cy="-5" r="5" fill="#222"/><circle cx="16" cy="-5" r="5" fill="#222"/>${headL(27, -11)}`,
};
// 人の並べ方（モードごとに出発の位置と動き方を変える。位置は建物の並びの上）
function pedPlace(mode, i, n, shopXs, W) {
  const spread = (a, b) => a + ((b - a) * (i + 0.5)) / Math.max(1, n);
  if (mode === 'right') return { x: Math.round(spread(240, 560)), cls: 'tpr', dur: 18 + (i % 3) * 4 };
  if (mode === 'left') return { x: Math.round(spread(560, Math.min(W, 900) - 20)), cls: 'tpl', dur: 18 + (i % 3) * 4 };
  if (mode === 'shop' && shopXs.length) return { x: Math.round(shopXs[i % shopXs.length] + ((i * 23) % 50) - 25), cls: 'tps', dur: 5 + (i % 4) };
  if (mode === 'late') return { x: Math.round(spread(300, 820)), cls: 'tps', dur: 12 + i * 3 };
  return { x: Math.round(spread(260, 860)), cls: 'tps', dur: 7 + (i % 4) * 2 };
}
export function crowdSvg(st, placed = layoutBuildings(st.buildings)) {
  const c = st.crowd;
  if (!c) return '';
  const shopXs = placed.filter((b) => b.kind === 'shop').map((b) => b.x + b.w / 2);
  let s = '';
  for (let i = 0; i < c.people; i++) {
    const p = pedPlace(c.mode, i, c.people, shopXs, st.W || 900);
    const y = 322 + (i % 2) * 6;
    s += `<g transform="translate(${p.x} ${y})"><g class="tped ${p.cls}" style="animation-duration:${p.dur}s;animation-delay:-${((i * 2.7) % p.dur).toFixed(1)}s">${personSvg(i, c.umbrella)}</g></g>`;
  }
  c.vehs.forEach((k, j) => {
    const right = j % 2 === 0;
    const dur = (20 + (j % 3) * 4) * (c.stop ? 2.5 : 1);
    const x0 = right ? -90 : (st.W || 900) + 90;
    s += `<g transform="translate(${x0} 352)"><g class="tveh ${right ? 'tvr' : 'tvl'}" style="animation-duration:${dur}s;animation-delay:-${((j * 7.3) % dur).toFixed(1)}s"><g transform="scale(${right ? 1 : -1} 1)">${VEH_SHAPE[k] || ''}</g></g></g>`;
  });
  if (c.fireworks) {
    s += [180, 430, 680].map((x, i) => `<g transform="translate(${x + i * 40} ${70 + (i % 2) * 30})"><g class="tfw" style="animation-delay:-${(i * 0.9).toFixed(1)}s">${Array.from({ length: 12 }, (_, a) => `<path d="M0 0 L${(Math.cos((a * Math.PI) / 6) * 26).toFixed(1)} ${(Math.sin((a * Math.PI) / 6) * 26).toFixed(1)}" stroke="${['#ffd36b', '#ff7b9c', '#8fe3ff'][i]}" stroke-width="2" stroke-linecap="round"/>`).join('')}</g></g>`).join('');
  }
  return s;
}
const crowdCls = (c) => `tcrowd${c?.stop ? ' tcstop' : ''}${c?.head ? ' tchead' : ''}`;

// ---- 1.31.0 記念の建物：手前の通りの並び（建物の並びの右に、記念の建物の分の場所を先に取って景色を広げる）----
export const DECOR_SLOT = 112, DECOR_X0 = 906, DECOR_SC = 6;
const decorEnd = (n) => 900 + (n > 0 ? n * DECOR_SLOT + 18 : 0);
// 1.35.0 町の火力は記念の建物のさらに右（町の端）に 1 台 PLANT_SLOT ずつ場所を足す
export const PLANT_SLOT = 132, PLANT_MAX = 2;
export const townSceneW = (n, np = 0) => decorEnd(n) + (np > 0 ? np * PLANT_SLOT + 30 : 0);
export const plantPlaces = (nDecor, plants) => plants.map((p, i) => ({ ...p, x: decorEnd(nDecor) + i * PLANT_SLOT + PLANT_SLOT / 2 }));
export const townPlantsOf = (g, townId) => (g.plants || []).filter((p) => p.site === townId && Gm.plantViewable(p)).sort((a, b) => b.kw - a.kw);
// 町を見るの火力（簡単な絵）：ボイラ建屋とタービン建屋・煙突（大型・重油・LNG は高い）、直流は小さな汽缶室とれんがの煙突。中心 x・地面 y = 300
function plantTownBody(p) {
  const x = p.x;
  const w = (dx, y, n, dy = 0) => Array.from({ length: n }, (_, i) => `<rect class="tpwin" x="${x + dx + (dy ? 0 : i * 9)}" y="${y + (dy ? i * dy : 0)}" width="5" height="7" rx=".6"/>`).join('');
  if (p.type === 'dcCoal') {
    let s = `<path d="M${x - 40} 300 L${x - 28} 286 L${x - 16} 300Z" fill="#2b2826"/>`;
    s += `<rect x="${x - 14}" y="266" width="50" height="34" fill="#9a4a32"/><path d="M${x - 18} 266 L${x + 11} 252 L${x + 40} 266Z" fill="#4a4f5c"/>`;
    for (let y = 272; y < 300; y += 6) s += `<path d="M${x - 14} ${y}h50" stroke="#7d3a26" stroke-width=".6" opacity=".6"/>`;
    s += `<path d="M${x - 6} 298 V284 a4 4 0 0 1 8 0 V298Z M${x + 14} 298 V284 a4 4 0 0 1 8 0 V298Z" class="tpwin"/>`;
    s += `<path d="M${x + 22} 266 L${x + 24} 196 H${x + 32} L${x + 34} 266Z" fill="#a5533a" stroke="#6f3424" stroke-width=".8"/><rect x="${x + 22}" y="193" width="12" height="4" fill="#6f3424"/>`;
    return { s, sx: x + 28, sy: 190 };
  }
  if (p.type === 'ccFire') {
    // 1.69.0 コンバインドサイクル：LNG タンク・横に長い低い建屋・排熱回収ボイラと細い煙突を台数だけ（絵は 3 組まで）
    const n = Math.min(3, Math.max(1, Gm.ccUnits(p)));
    let s = `<rect x="${x - 60}" y="282" width="24" height="18" fill="#eeece6" stroke="#9a978e"/><path d="M${x - 60} 282 Q${x - 48} 272 ${x - 36} 282Z" fill="#e3e1da" stroke="#9a978e"/>`;
    for (let i = n - 1; i >= 0; i--) {
      const u = x - 26 + i * 27;
      s += `<path d="M${u + 1} 262 L${u + 2} 176 H${u + 8} L${u + 9} 262Z" fill="#ece7dc" stroke="#8f8878" stroke-width=".8"/><path d="M${u + 2} 179h6v6h-6z M${u + 1.8} 191h6.4v6h-6.4z" fill="#c0392b"/><rect x="${u - 3}" y="248" width="23" height="28" fill="#b4bec6" stroke="#77828d" stroke-width=".8"/><path d="M${u + 1} 252v20M${u + 6} 252v20M${u + 11} 252v20M${u + 16} 252v20" stroke="#77828d" stroke-width=".7"/>`;
    }
    s += `<rect x="${x - 32}" y="270" width="86" height="30" fill="#d9d6cd" stroke="#8f8b80" stroke-width=".8"/><rect x="${x - 34}" y="267" width="90" height="4" fill="#7d97a8"/>${w(-26, 278, 8)}`;
    return { s, sx: x - 21, sy: 172 };
  }
  if (p.type === 'bio') {
    // 1.85.0 バイオマス：丸太の山（輸入ペレットは倉庫）・ボイラ建屋・細い煙突
    const lg = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="5" fill="#d9ae73" stroke="#7a4f28" stroke-width="1.2"/>`;
    let s = p.bf === 'import' ? [0, 1].map((i) => `<path d="M${x - 62 + i * 17} 300V262q8-9 16 0V300z" fill="#e3e1da" stroke="#9a978e" stroke-width=".8"/>`).join('') : lg(x - 57, 295) + lg(x - 47, 295) + lg(x - 37, 295) + lg(x - 52, 286.4) + lg(x - 42, 286.4) + lg(x - 47, 277.8);
    s += `<rect x="${x - 28}" y="236" width="32" height="64" fill="#cfd8c8" stroke="#8c9a80" stroke-width=".8"/><rect x="${x - 30}" y="233" width="36" height="4" fill="#6f8a5c"/>${w(-23, 244, 2)}${w(-23, 260, 2)}`;
    s += `<rect x="${x + 4}" y="270" width="34" height="30" fill="#e2e6dc" stroke="#8c9a80" stroke-width=".8"/><rect x="${x + 3}" y="267" width="36" height="4" fill="#6f8a5c"/>${w(9, 279, 3)}<path d="M${x + 43} 300L${x + 44.5} 188H${x + 49.5}L${x + 51} 300z" fill="#ece7dc" stroke="#8f8878" stroke-width=".8"/>`;
    return { s, sx: x + 47, sy: 184 };
  }
  const big = p.type !== 'acCoal';
  const bh = big ? 96 : 62, top = 300 - bh;
  const stTop = { acCoal: 186, bigCoal: 136, oilFire: 128, lngFire: 122 }[p.type] || 150;
  let s = '';
  // 燃料（左）：石炭の山・重油タンク・LNG タンク
  if (p.type === 'oilFire') s += `<rect x="${x - 58}" y="280" width="20" height="20" fill="#e8e6df" stroke="#9a978e"/><ellipse cx="${x - 48}" cy="280" rx="10" ry="2.4" fill="#d2cfc6" stroke="#9a978e"/><path d="M${x - 58} 288h20" stroke="#c0392b" stroke-width="1.4"/>`;
  else if (p.type === 'lngFire') s += `<rect x="${x - 60}" y="282" width="24" height="18" fill="#eeece6" stroke="#9a978e"/><path d="M${x - 60} 282 Q${x - 48} 272 ${x - 36} 282Z" fill="#e3e1da" stroke="#9a978e"/>`;
  else s += `<path d="M${x - 62} 300 L${x - 50} 286 L${x - 36} 300Z" fill="#2b2826"/>`;
  // ボイラ建屋・タービン建屋
  s += `<rect x="${x - 34}" y="${top}" width="34" height="${bh}" fill="#ddd4c1" stroke="#9a8f78" stroke-width=".8"/><rect x="${x - 36}" y="${top - 3}" width="38" height="3" fill="#8f8878"/>`;
  s += Array.from({ length: Math.floor((bh - 14) / 14) }, (_, j) => w(-30, top + 8 + j * 14, 3)).join('');
  s += `<rect x="${x}" y="268" width="38" height="32" fill="#cdd6dd" stroke="#8f9aa3" stroke-width=".8"/><path d="M${x - 2} 268 L${x + 19} 260 L${x + 40} 268Z" fill="#7d8790"/>${w(4, 276, 4)}`;
  // 煙突（大型は紅白の帯）
  s += `<path d="M${x + 42} 300 L${x + 44} ${stTop} H${x + 50} L${x + 52} 300Z" fill="${big ? '#ece7dc' : '#a5533a'}" stroke="#8f8878" stroke-width=".8"/>`;
  if (big) s += `<path d="M${x + 44} ${stTop + 3}h6v6h-6z M${x + 43.7} ${stTop + 15}h6.6v6h-6.6z" fill="#c0392b"/>`;
  return { s, sx: x + 47, sy: stTop - 4 };
}
export function plantTownSvg(st) {
  if (!st.plants?.length) return '';
  const N = st.nightLvl > 0;
  return plantPlaces(st.decors.length, st.plants)
    .map((p, i) => {
      const D = Gm.PLANTS[p.type];
      const { s, sx, sy } = plantTownBody(p);
      const smoke = `<g class="tsmokes">${[0, 1, 2].map((j) => `<circle cx="${sx}" cy="${sy}" r="${p.type === 'dcCoal' ? 5 : 7}" fill="${p.type === 'lngFire' || p.type === 'ccFire' || p.type === 'bio' ? '#eef1f4' : '#cfd3dc'}" class="tsmoke" style="animation-delay:${(j * 1.05).toFixed(2)}s"/>`).join('')}</g>`;
      const build = p.build ? `<g stroke="#d1862b" stroke-width="1.6" fill="none"><path d="M${p.x - 44} 300 V214 M${p.x - 44} 216 H${p.x + 6} M${p.x - 44} 230 L${p.x + 4} 216"/></g><text x="${p.x}" y="248" text-anchor="middle" font-size="10" font-weight="700" fill="#ffd36b">工事中</text>` : '';
      const more = i === st.plants.length - 1 && st.plantMore ? ` ほか ${st.plantMore} 台` : '';
      return `<g data-k="plant" data-did="${p.id}" data-plant="${p.id}" class="tobj tplant${p.run ? ' trun' : ''}${N ? (p.run ? ' tplit' : ' tpdk') : ''}${p.build ? ' tpbuild' : ''}">
        <rect x="${p.x - PLANT_SLOT / 2 + 4}" y="150" width="${PLANT_SLOT - 8}" height="180" fill="transparent"/>
        ${smoke}${s}${build}
        <text x="${p.x}" y="318" text-anchor="middle" font-size="10.5" fill="#fff">${D.short} ${Gm.fmtKw(p.kw)}${p.type === 'ccFire' && more ? `<tspan x="${p.x}" dy="12">${more.trim()}</tspan>` : more}</text>
      </g>`;
    })
    .join('');
}
export const decorPlaces = (decors) => decors.map((d, i) => ({ ...d, x: DECOR_X0 + i * DECOR_SLOT + DECOR_SLOT / 2 }));
// 1.33.0 町を見るの記念の建物の絵（家・商店と同じ描き方。見本 試作/町を見る_記念の建物_試作_v1.html の案）
// 幅 112（DECOR_SLOT）の枠で、中心 x = 56・地面 y = 300 で描く。地図のアイコン（gridart.js の DECOR_SHAPE）はそのまま
// クラスは町を見るのほかの建物（.twin・.tbulb）とぶつからないよう d で始め、CSS は .tdecor の下に限る
const dr = (x, y, w, h, c, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${c.startsWith('.') ? `class="${c.slice(1)}"` : `fill="${c}"`} ${e}/>`;
const dwins = (x0, y, n, dx, w, h, c = '.dw') => Array.from({ length: n }, (_, i) => dr(x0 + i * dx, y, w, h, c, 'rx="1"')).join('');
const darch = (x, y, w, h, c = '.dw') => `<path d="M${x} ${y + h}V${y + w / 2}A${w / 2} ${w / 2} 0 0 1 ${x + w} ${y + w / 2}V${y + h}Z" class="${c.slice(1)}"/>`;
const dhalo = (cx, cy, rad) => `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="url(#tdhl)" class="dhalo"/>`;
export const DECOR_TOWN_DEFS = `<radialGradient id="tdhl"><stop offset="0" stop-color="#ffd36b" stop-opacity=".55"/><stop offset="1" stop-color="#ffd36b" stop-opacity="0"/></radialGradient>
    <radialGradient id="tdhb"><stop offset="0" stop-color="#8fe3ff" stop-opacity=".7"/><stop offset="1" stop-color="#8fe3ff" stop-opacity="0"/></radialGradient>
    <linearGradient id="tdsp" x2="0" y2="1"><stop offset="0" stop-color="#fff6c8" stop-opacity="0"/><stop offset="1" stop-color="#fff6c8" stop-opacity=".9"/></linearGradient>
    <filter id="tdglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
export const DECOR_TOWN = {
  lamps() {
    let s = dr(2, 292, 108, 8, '#b9ab8f') + Array.from({ length: 9 }, (_, i) => `<path d="M${8 + i * 12} 292v8" stroke="#9c8f74" stroke-width=".8"/>`).join('');
    s += '<ellipse cx="56" cy="296" rx="52" ry="5" fill="url(#tdhl)" class="dhalo"/>';
    for (const x of [18, 56, 94]) {
      s += dhalo(x, 232, 22) + `<path d="M${x - 4} 292h8l-1.5-6h-5z" fill="#2f3440"/><path d="M${x} 287V238" stroke="#2f3440" stroke-width="2.4"/><path d="M${x - 9} 240q9-6 18 0" stroke="#2f3440" stroke-width="1.8" fill="none"/><path d="M${x} 238v-6" stroke="#2f3440" stroke-width="1.4"/>` +
        `<circle cx="${x - 9}" cy="234" r="4.2" class="dbulb" stroke="#2f3440" stroke-width=".8"/><circle cx="${x + 9}" cy="234" r="4.2" class="dbulb" stroke="#2f3440" stroke-width=".8"/><circle cx="${x}" cy="228" r="3.4" class="dbulb" stroke="#2f3440" stroke-width=".8"/><path d="M${x} 224.6v-3" stroke="#2f3440" stroke-width="1.2"/>`;
    }
    s += '<g fill="#6b4a36"><rect x="31" y="282" width="14" height="2.4"/><rect x="31" y="277" width="14" height="2"/><rect x="32" y="284" width="1.6" height="6"/><rect x="42.4" y="284" width="1.6" height="6"/></g>';
    return s;
  },
  monument() {
    return '<polygon points="50,282 62,282 78,176 34,176" fill="url(#tdsp)" class="dspot"/>' + dr(20, 290, 72, 10, '#a59f90') + dr(28, 282, 56, 8, '#b8b2a4') + dr(36, 275, 40, 7, '#c4beb0') +
      '<path d="M47 275L49 202L56 190L63 202L65 275Z" fill="#cfc9bb" stroke="#8f8878" stroke-width="1"/><path d="M56 190L63 202L65 275L56 275Z" fill="#b3ad9f"/>' + dr(50, 222, 12, 22, '#8a7a58', 'rx="1"') + '<path d="M52.5 227h7M52.5 231h7M52.5 235h7M52.5 239h5" stroke="#e9dcc3" stroke-width="1"/>' +
      '<g stroke="#4a4f5c" stroke-width="1.6"><path d="M10 300v-12M102 300v-12"/></g><path d="M10 289q10 6 10 0M92 289q10 6 10 0" stroke="#6a6f7c" stroke-width="1" fill="none"/>' +
      dhalo(14, 282, 14) + dhalo(98, 282, 14) + '<circle cx="10" cy="286" r="3" class="dbulb"/><circle cx="102" cy="286" r="3" class="dbulb"/>';
  },
  clock() {
    let s = dr(36, 196, 40, 104, '#9a4a32');
    for (let y = 202; y < 300; y += 6) s += `<path d="M36 ${y}h40" stroke="#7d3a26" stroke-width=".6" opacity=".6"/>`;
    s += dr(33, 244, 46, 4, '#e9dcc3') + dr(33, 194, 46, 4, '#e9dcc3') + darch(44, 206, 8, 18) + darch(60, 206, 8, 18) + darch(44, 252, 8, 16) + darch(60, 252, 8, 16) + '<path d="M49 300V286a7 7 0 0 1 14 0V300Z" fill="#4a3424"/>';
    s += dr(32, 166, 48, 30, '#e9dcc3') + dhalo(56, 181, 24) + '<circle cx="56" cy="181" r="12" class="dface" stroke="#5b4630" stroke-width="1.4"/>';
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      s += `<path d="M${(56 + Math.sin(a) * 9.5).toFixed(1)} ${(181 - Math.cos(a) * 9.5).toFixed(1)}L${(56 + Math.sin(a) * 11).toFixed(1)} ${(181 - Math.cos(a) * 11).toFixed(1)}" stroke="#333" stroke-width="${i % 3 ? 0.7 : 1.4}"/>`;
    }
    s += '<path d="M56 181l-4 -5" stroke="#222" stroke-width="1.6"/><g class="dmhand"><path d="M56 181V171" stroke="#222" stroke-width="1"/></g><circle cx="56" cy="181" r="1.2" fill="#222"/>';
    s += '<path d="M28 166L56 132L84 166Z" fill="#5c9a84" stroke="#3f6f5e" stroke-width="1"/><path d="M56 132L84 166H56Z" fill="#4c8571"/><path d="M56 132v-12" stroke="#5b4630" stroke-width="1.4"/><circle cx="56" cy="119" r="2" fill="#c9a43a"/>';
    return s;
  },
  fountain() {
    let s = '';
    for (const x of [12, 100]) s += dr(x - 2, 262, 4, 38, '#6b4a36') + `<circle cx="${x}" cy="252" r="13" fill="#4f7d4a"/><circle cx="${x - 7}" cy="260" r="9" fill="#5a8a52"/><circle cx="${x + 6}" cy="258" r="10" fill="#466f42"/>`;
    s += '<ellipse cx="56" cy="292" rx="42" ry="9" fill="#a59f90"/><ellipse cx="56" cy="291" rx="38" ry="6" class="dpool"/><ellipse cx="56" cy="288" rx="36" ry="10" fill="url(#tdhb)" class="dhalo"/>';
    s += dr(52, 262, 8, 30, '#c4beb0') + '<ellipse cx="56" cy="262" rx="18" ry="4.5" fill="#b8b2a4"/><ellipse cx="56" cy="261" rx="15" ry="2.6" class="dpool"/>' + dr(54, 244, 4, 18, '#c4beb0') + '<ellipse cx="56" cy="244" rx="9" ry="2.6" fill="#b8b2a4"/>';
    s += '<path class="djet" d="M56 243V226"/><path class="djet" d="M56 228q-6-4-8 15M56 228q6-4 8 15"/><path class="djet" d="M47 245q-6 4-12 16M65 245q6 4 12 16"/><path class="djet" d="M38 262q-8 6-12 26M74 262q8 6 12 26"/>';
    s += '<g fill="#6b4a36"><rect x="24" y="286" width="10" height="2"/><rect x="78" y="286" width="10" height="2"/></g>';
    return s;
  },
  station() {
    let s = dr(6, 250, 100, 50, '#a5533a') + dr(6, 262, 100, 3, '#efe6d2') + dr(6, 250, 100, 3, '#efe6d2');
    s += '<path d="M4 250L14 240H98L108 250Z" fill="#4a4f5c"/>' + dr(38, 226, 36, 74, '#b05c42') + '<path d="M34 226L56 206L78 226Z" fill="#4a4f5c"/>' + dr(38, 236, 36, 3, '#efe6d2') + dhalo(56, 220, 16) + '<circle cx="56" cy="220" r="6.5" class="dface" stroke="#5b4630" stroke-width="1"/><path d="M56 220v-4M56 220h3" stroke="#222" stroke-width=".9"/>';
    s += darch(11, 268, 7, 14) + darch(22, 268, 7, 14) + darch(84, 268, 7, 14) + darch(95, 268, 7, 14) + darch(43, 242, 7, 13) + darch(62, 242, 7, 13);
    s += dr(48, 256, 16, 9, '#2b3a55', 'rx="1"') + '<text x="56" y="263.4" font-size="7.5" fill="#fff" text-anchor="middle" font-weight="700">駅</text>';
    s += dr(32, 274, 48, 4, '#3b3f4d') + '<path d="M36 278v22M76 278v22" stroke="#3b3f4d" stroke-width="1.6"/>' + dr(46, 280, 20, 20, '.dwd') + '<path d="M56 280v20" stroke="#4a3424" stroke-width="1"/>';
    return s;
  },
  cinema() {
    let s = '<path d="M16 300V214H30V206H48V198H64V206H82V214H96V300Z" fill="#d8c49a"/><path d="M16 300V214H30V206H48V198H56V300Z" fill="#e2d0a8"/>';
    s += dr(48, 170, 16, 30, '#7a1f2a', 'rx="2"') + '<text x="56" y="182" font-size="9" fill="#fff4c0" text-anchor="middle" font-weight="700">映</text><text x="56" y="194" font-size="9" fill="#fff4c0" text-anchor="middle" font-weight="700">画</text>';
    s += dhalo(56, 254, 40) + dr(10, 246, 92, 16, '#8b1e1e', 'rx="2"') + '<text x="56" y="258" font-size="10" fill="#fff" text-anchor="middle" font-weight="700" letter-spacing="2">電気館</text>';
    for (let i = 0; i < 15; i++) {
      const x = 13 + i * 6.1;
      s += `<circle cx="${x.toFixed(1)}" cy="244" r="1.6" class="dchase" style="animation-delay:${((i % 4) * 0.3).toFixed(1)}s"/><circle cx="${x.toFixed(1)}" cy="264" r="1.6" class="dchase" style="animation-delay:${(((i + 2) % 4) * 0.3).toFixed(1)}s"/>`;
    }
    s += dr(20, 270, 16, 22, '#3d6fa8') + dr(22, 272, 12, 10, '#f0c040') + dr(76, 270, 16, 22, '#a83d6f') + dr(78, 272, 12, 10, '#7fd0e0') + dr(44, 272, 24, 28, '.dwd') + '<path d="M56 272v28" stroke="#5b4630"/>' + dr(38, 286, 6, 14, '#6b4a36') + dwins(24, 222, 3, 8, 5, 10) + dwins(66, 222, 3, 8, 5, 10);
    return s;
  },
  depart() {
    let s = '<g class="dballoon"><path d="M88 160V142" stroke="#555" stroke-width=".6"/><circle cx="88" cy="132" r="10" fill="#d33b2c"/><path d="M84 124q4-3 8 0" stroke="#fff" stroke-width="1" fill="none" opacity=".6"/>' + dr(84, 142, 8, 18, '#fff', 'stroke="#c33" stroke-width=".8"') + '<text x="88" y="149" font-size="5.5" text-anchor="middle" fill="#c33" font-weight="700">大</text><text x="88" y="156" font-size="5.5" text-anchor="middle" fill="#c33" font-weight="700">売</text></g>';
    s += dr(12, 170, 88, 130, '#d9cdb5') + dr(9, 165, 94, 6, '#bfb196') + dr(30, 154, 30, 11, '#cfc2a6') + '<path d="M24 165V144" stroke="#555" stroke-width="1"/><path d="M24 144h10l-2 3 2 3h-10z" fill="#2f6d8f"/>' + dhalo(45, 152, 14) + dr(32, 156, 26, 6, '#8b1e1e') + dwins(34, 157, 4, 6, 3.5, 4, '.dbulb');
    for (let f = 0; f < 4; f++) s += dr(12, 177 + f * 23, 88, 1.5, '#bfb196') + dwins(17, 181 + f * 23, 7, 12, 8, 13);
    s += '<path d="M12 268h88l-4 7H16z" fill="#c33"/>' + Array.from({ length: 8 }, (_, i) => `<path d="M${17 + i * 11} 268l-1.2 7h5.5l1.2-7z" fill="#fff"/>`).join('') + dr(16, 278, 26, 20, '.dwd') + dr(70, 278, 26, 20, '.dwd') + dr(48, 280, 16, 20, '#4a3424') + '<path d="M56 280v20" stroke="#2a2018"/>';
    return s;
  },
  tvtower() {
    const leg = (a) => `<path d="M${56 + a * 36} 300C${56 + a * 30} 250 ${56 + a * 10} 200 ${56 + a * 5} 170" stroke="#c8432f" stroke-width="2.4" fill="none"/>`;
    let s = leg(-1) + leg(1);
    const lv = [[288, 34], [270, 28], [250, 22], [230, 16.5], [210, 12], [190, 8]];
    for (let i = 0; i < lv.length; i++) {
      const [y, w] = lv[i];
      s += `<path d="M${56 - w} ${y}H${56 + w}" stroke="${i % 2 ? '#eee' : '#c8432f'}" stroke-width="1.6"/>`;
      if (i < lv.length - 1) {
        const [y2, w2] = lv[i + 1];
        s += `<path d="M${56 - w} ${y}L${56 + w2} ${y2}M${56 + w} ${y}L${56 - w2} ${y2}" stroke="#c8432f" stroke-width=".9"/>`;
      }
    }
    s += dhalo(56, 180, 22) + dr(38, 174, 36, 14, '#e8e2d4', 'rx="2"') + dwins(41, 177, 6, 5.2, 3.6, 6) + '<path d="M36 174h40M36 188h40" stroke="#8a8f9c" stroke-width="1.2"/>';
    s += '<path d="M51 174L53 124H59L61 174" stroke="#c8432f" stroke-width="1.6" fill="none"/>';
    for (let y = 168; y > 124; y -= 8) s += `<path d="M52 ${y}L60 ${y - 8}M60 ${y}L52 ${y - 8}" stroke="${(y / 8) % 2 ? '#eee' : '#c8432f'}" stroke-width=".8"/>`;
    s += dr(46, 140, 20, 6, '#e8e2d4', 'rx="1.5"') + dwins(48, 141.5, 4, 4.4, 2.6, 3) + '<path d="M56 124V94" stroke="#8a8f9c" stroke-width="1.4"/><circle cx="56" cy="93" r="2" class="dred"/><circle cx="51" cy="140" r="1.4" class="dred"/><circle cx="61" cy="140" r="1.4" class="dred"/><circle cx="38" cy="174" r="1.4" class="dred"/><circle cx="74" cy="174" r="1.4" class="dred"/>';
    return s;
  },
  neon() {
    let s = dr(4, 226, 36, 74, '#5a5266') + dr(38, 206, 38, 94, '#4c5a6a') + dr(74, 234, 34, 66, '#6a5a50');
    s += dwins(9, 236, 3, 10, 6, 8) + dwins(9, 252, 3, 10, 6, 8) + dwins(43, 214, 3, 11, 6, 8) + dwins(43, 230, 3, 11, 6, 8) + dwins(79, 244, 3, 9, 5, 8);
    s += dr(6, 282, 32, 18, '.dwd') + dr(40, 282, 34, 18, '.dwd') + dr(76, 282, 30, 18, '.dwd');
    s += dr(28, 212, 12, 40, '#2a2530', 'rx="2"') + '<text x="34" y="226" font-size="9" text-anchor="middle" class="dneon dnp" stroke-width="1" font-weight="700">喫</text><text x="34" y="243" font-size="9" text-anchor="middle" class="dneon dnp" stroke-width="1" font-weight="700">茶</text>';
    s += dr(64, 192, 12, 52, '#2a2530', 'rx="2"') + '<text x="70" y="206" font-size="9" text-anchor="middle" class="dneon dnc" stroke-width="1" font-weight="700">洋</text><text x="70" y="222" font-size="9" text-anchor="middle" class="dneon dnc" stroke-width="1" font-weight="700">食</text><path d="M66 228h8M66 232h8" class="dneon dny" stroke-width="1.2"/>';
    s += dr(78, 252, 28, 14, '#2a2530', 'rx="3"') + '<path d="M82 262q4-7 8 0t8 0" class="dneon dny" stroke-width="1.4"/><circle cx="102" cy="259" r="2" class="dneon dnp" stroke-width="1.2"/>';
    s += '<path d="M8 272h26M42 270q15-8 30 0" class="dneon dnc" stroke-width="1.4"/>';
    return s;
  },
};
// 押せる範囲の上端（テレビ塔は y = 92 まで、時計塔・百貨店・電気館も高い）
const DECOR_TOP = { tvtower: 86, clock: 114, depart: 118, cinema: 164, monument: 172 };
export function decorTownSvg(st) {
  if (!st.decors.length) return '';
  const cls = st.decorState === 'glow' ? ' tglow' : st.decorState === 'dark' ? ' tdkd' : '';
  return decorPlaces(st.decors)
    .map((d) => {
      const D = Gm.DECOR[d.kind];
      const draw = DECOR_TOWN[d.kind];
      const top = DECOR_TOP[d.kind] ?? 190;
      const body = draw
        ? `<g transform="translate(${d.x - DECOR_SLOT / 2} 0)">${draw()}</g>`
        : `<circle cx="${d.x}" cy="262" r="58" fill="url(#thalo)" class="tdhalo"/><g transform="translate(${d.x} ${(302 - 6.2 * DECOR_SC).toFixed(1)}) scale(${DECOR_SC})">${Art.DECOR_SHAPE[d.kind] || ''}</g>`; // DECOR_TOWN にない種類は地図の形を 6 倍
      return `<g data-k="decor" data-did="${d.id}" data-dec="${d.kind}" class="tobj tdecor gdecor d-${d.kind}${cls}">
        <rect x="${d.x - 54}" y="${top}" width="108" height="${330 - top}" fill="transparent"/>
        ${body}
        <text x="${d.x}" y="318" text-anchor="middle" font-size="10.5" fill="#fff">${D ? D.name : ''}</text>
      </g>`;
    })
    .join('');
}

// 1.4 物を押したときの説明（ゲームの値を入れる）
// 1.32.0 売り場の照明の型番（電灯・商店の説明に 1 行）
function lightNote(g, townId) {
  const ls = (g.loads || []).filter((l) => l.town === townId && l.type === 'lamp' && l.light && !l.light.auto);
  if (!ls.length) return '';
  const ids = [...new Set(ls.map((l) => l.light.modelId))];
  const src = Gm.townLightSrc(g, townId);
  return `売り場の照明：${ids.join('・')}（${ls.length} か所${src === 'fl' ? '。夜の店先が蛍光灯の白い灯りになる' : src === 'hg' ? '。夜の店先が水銀灯の青白い灯りになる' : ''}）。`;
}
export function townObjectInfo(g, townId, key, sub = null, lc = null) {
  const st = townSceneState(g, townId);
  const base = TOWN_OBJECTS[key];
  if (!base) return null;
  const kw = Gm.fmtKw;
  let title = base.name;
  let text = '';
  switch (key) {
    case 'line':
      title = st.lineK ? `送電線・配電線（${st.lineK.short}）` : '直流配電 200 V';
      text = st.lineK
        ? `この町に入る最も高い電圧の線（${st.lineK.name}・${st.line.km.toFixed(1)} km・${st.line.n}回線）。同じ電力なら電圧が高いほど電流が小さくなり、送電損失（I²R）と電圧降下が減る。`
        : '直流 200 V の配電線で直接届けている。電圧が低いため遠くへ送るほど損失が大きくなる。';
      break;
    case 'sub': {
      title = `変電所（合計 ${st.subMva} MVA）`;
      text = `変圧器で ${st.lineK ? `${st.lineK.kv} kV` : '高圧'} を配電の 3.3 kV に下げる。鉄損（容量の 0.5% が常時）と銅損（負荷率の 2 乗）があり、負荷率 58% 前後で効率が最大になる。`;
      let subVoltage = '';
      if (g.acRules) {
        const curV = g.acLast && g.last && g.acLast.t === g.last.t ? g.acLast.towns?.[townId]?.v : null;
        const dv = g.acDayV?.[townId];
        subVoltage = `この町の電圧：いま ${curV != null ? `${curV.toFixed(2)} pu` : '—'}（昼 ${dv?.day != null ? dv.day.toFixed(2) : '—'}・夜 ${dv?.night != null ? dv.night.toFixed(2) : '—'}）`;
      }
      return { key, title, text, subVoltage, subTapOpen: !!lc?.gate?.tap, units: base.units, pic: base.pic || null };
    }
    case 'conv': {
      const names = [...new Set(st.convs.map((c) => Gm.CONVS[c.type].short))].join('・');
      title = `電鉄用の変換所（${names || '変換所'}・合計 ${kw(st.convKw)}）`;
      text = `交流の電気を、路面電車・郊外電車が使う${Gm.tramVolt(g)}に変える設備。電鉄の需要はこの容量までしか届かず、変換の損失（電鉄 kW ÷ 効率 − 電鉄 kW）が交流側に足される。回転変流機は効率 90% 前後、水銀整流器は 95% 前後で保守も楽。`;
      break;
    }
    case 'fc': {
      const names = [...new Set([...st.fcs.map((f) => Gm.FCS[f.type].short), ...(st.hvdcs.length ? ['交直変換所'] : [])])].join('・');
      const fl = st.fcFlow;
      const hfl = st.hvdcFlow;
      const nowTxt = fl?.totalKw > 0.5 ? `いま ${fl.dir === '50to60' ? '50→60 Hz' : '60→50 Hz'} へ ${kw(fl.totalKw)} を送っている。` : hfl?.totalKw > 0.5 ? `いま直流で ${kw(hfl.totalKw)} を送っている。` : '';
      title = `${st.fcs.length ? '周波数変換所' : '交直変換所'}（${names || '変換所'}・合計 ${kw(st.fcKw)}）`;
      text = `交流と直流をつなぐ変換所（AC↔DC）。周波数や網が違う相手とも脱調せず電気を融通できる。${nowTxt}`;
      break;
    }
    case 'pole':
      text = st.dcOnly
        ? '直流配電の電柱。発電所から 200 V のまま家や街灯へ配っている。'
        : '配電線の 3.3 kV を、家や商店で使う 100 V・200 V に下げる電柱の上の小さな変圧器。';
      break;
    case 'earth':
      text = '柱上変圧器の低圧側の 1 線を地面につなぐ（B種接地）。高圧と低圧の線が混触しても、家側の電圧が上がりすぎないようにする。';
      break;
    case 'lamp':
      text = `電灯の需要（いま ${kw(st.demandBy.lamp?.nowKw || 0)}／契約 ${kw(st.demandBy.lamp?.maxKw || 0)}）。夕方 18〜22 時が山で、夜の町の明るさは届いている電気の量そのもの。${lightNote(g, townId)}`;
      break;
    case 'home':
      text = `住宅の需要（いま ${kw(st.demandBy.home?.nowKw || 0)}／契約 ${kw(st.demandBy.home?.maxKw || 0)}）。朝と夕方〜夜に山がある。一軒ごとの電球や家電が町全体で大きな負荷になる。${st.roofK > 0 ? '屋根の太陽光は、家庭で使い、余った分は配電線を逆に流れる。' : ''}`;
      break;
    case 'cool':
      text = `夏の昼の冷房と、テレビなどの家電（いま ${kw(st.demandBy.cool?.nowKw || 0)}／契約 ${kw(st.demandBy.cool?.maxKw || 0)}）。夏の山を押し上げる。`;
      break;
    case 'shop':
      text = `町の動力（いま ${kw(st.demandBy.shop?.nowKw || 0)}／契約 ${kw(st.demandBy.shop?.maxKw || 0)}）。昼の 10〜15 時に小さなモータで精米機や工作機械を回し、看板の灯りは夜も使う。${lightNote(g, townId)}${st.lift ? `エレベーターは ${st.lift.id}（${Gm.liftDesignName(st.lift.d)}）。` : ''}`;
      break;
    case 'factory': {
      const f = st.demandBy.factory;
      const pf = f?.inv ? '0.95（インバータあり）' : f?.cap ? '0.95（進相コンデンサあり）' : '0.75（進相コンデンサ等で 0.95 に改善可）';
      const u = Gm.machUsageCounts(g, townId);
      const list = [...Object.entries(u.byModel).filter(([id]) => id.startsWith('IM-')).map(([id, n]) => `${id} ×${n}`), ...(u.autoCount ? [`標準品 ×${u.autoCount}`] : [])]; // 1.34.0 電動機（ポンプ）の型番だけ
      const drv = (g.loads || []).filter((l) => l.town === townId && l.type === 'factory' && l.drive);
      const drvLine = drv.length ? ` 製紙工場の抄紙機の駆動：${[...new Set(drv.map((l) => (l.drive.auto ? '直流・速度発電機（おまかせ）' : `${l.drive.modelId}（${Gm.DRIVE_SYS[l.drive.sys]?.short || ''}）`)))].join('・')}。` : '';
      const nextDays = u.nextAt != null ? Math.max(0, Math.ceil((u.nextAt - st.t) / 24)) : null;
      const machLine = list.length ? ` この町の工場の電動機：${list.join('・')}${nextDays != null ? `（次の入れ替え あと ${nextDays} 日・実際は 15 年、ゲームでは 5 年）` : '（寿命：実際は 15 年、ゲームでは 5 年）'}。` : '';
      text = `工場の動力（いま ${kw(f?.nowKw || 0)}／契約 ${kw(f?.maxKw || 0)}、力率 ${pf}）。大きな誘導電動機で軸とベルトを回す。力率が悪いと同じ電力でも線の電流が増えて損失が大きくなる。${machLine}${drvLine}`;
      break;
    }
    case 'cell': {
      const c = st.cell;
      text = `水を電気で分けて、肥料のもとになる水素を作る。${c?.use === 'surplus' ? (c.off ? 'いまは契約をやめているので休み。' : c.now > 0.5 ? `電気が余っている間だけ動く。いま ${kw(c.now)}（最大 ${kw(c.kw)}）。` : '電気が余っている間だけ動く。いまは休み。') : '工場の契約のうちの電気で、いつも動いている。'}`;
      break;
    }
    case 'hot': {
      const c = st.hot;
      text = `染めに使う湯を沸かす設備（${c ? `${Gm.HOT_SRC[c.d.src].name}・${Gm.HOT_USE[c.d.tank].short}` : ''}）。${c?.now > 0.5 ? `いま ${kw(c.now)}。` : 'いまは休み。'}${c?.level != null ? `槽の湯は ${Math.round(c.level * 100)}%。夜に沸かしてため、昼に使う。` : '使う時間に沸かす。'}${c && c.d.src !== 'heater' ? '室外機が外の熱をくみ上げ、使った電気より多くの熱を湯に運ぶ。' : ''}`;
      break;
    }
    case 'furnace':
      text = '昭和前期ごろから増えた工場の電気炉（電熱）。電気抵抗やアークの熱で金属を溶かし、大きな電力を消費する。';
      break;
    case 'tram': {
      const tr = st.demandBy.tram;
      const note = st.tramDown
        ? 'いま架線の事故で止まっている。'
        : st.convActiveKw <= 0
          ? `電鉄用の変換所（交流 → ${Gm.tramVolt(g)}）がないため走れない。`
          : tr && tr.nowKw > st.convActiveKw + 1e-6
            ? `変換所の容量（${kw(st.convActiveKw)}）が足りない。`
            : '';
      const trs = (g.loads || []).filter((l) => l.town === townId && l.type === 'tram' && l.train && !l.train.auto);
      const chopNote = trs.length ? `電車の制御装置：${[...new Set(trs.map((l) => l.train.modelId))].join('・')}（${trs.length} か所。チョッパの電車は銀の車体に赤い帯）。` : '';
      text = `電鉄の需要（いま ${kw(tr?.nowKw || 0)}／契約 ${kw(tr?.maxKw || 0)}、${Gm.tramVolt(g)}）。朝 6〜8 時と夕方 16〜19 時に山があり、深夜 0〜4 時は運休。交流を直流に変える電鉄用の変換所が要る。${chopNote}${note}`;
      break;
    }
    case 'decor': {
      // 1.31.0 押した建物 1 つの名前・建てた日・賑わいの点（と史実）
      const d = st.decors.find((x) => x.id === sub) || st.decors[0];
      const D = d && Gm.DECOR[d.kind];
      if (!D) {
        text = '収益で建てた町の飾り。町の賑わいの点になる。';
        break;
      }
      title = D.name;
      const day = Math.floor(d.at / 24) % Gm.SEASON_DAYS + 1;
      text = `ゲームの ${Gm.yearOf(d.at) + 1}年目 ${Gm.SEASONS[Gm.seasonOf(d.at)]}${day}日に建てた。賑わい ＋${Gm.decorPts(d.kind)} 点（記念の建物は町で合わせて ${Gm.BUSTLE_DECOR_MAX} 点まで。いまの町は 賑わい 段 ${st.bustle.stage}）。夕方と夜は光り、停電すると消える。${D.fact ? `史実：${D.fact}。` : ''}`;
      return { key, title, text, units: base.units, pic: null, decorKind: d.kind };
    }
    case 'plant': {
      // 1.35.0 押した発電所（なければ大きい順の最初）の短い説明と、台ごとの「発電所を見る」
      const L = lc || Gm.blankLearning();
      const list = townPlantsOf(g, townId);
      const p = list.find((x) => x.id === sub) || list[0];
      if (!p) break;
      const D = Gm.PLANTS[p.type];
      const fk = Gm.plantFuel(p);
      const eff = Gm.plantEff(p, L, g);
      const stt = Gm.plantStatus(g, L, p);
      const out = g.last?.plants?.[p.id] || 0;
      title = `${D.name} ${kw(p.kw)}`;
      text = `${p.readyAt > g.t ? '工事中' : p.modAt > g.t ? '改造中' : `${stt.label}（いま ${kw(out)}）`}。送電端の効率 いま ${(eff * 100).toFixed(1)}%（上限 ${(Gm.plantTop(p) * 100).toFixed(1).replace(/\.0$/, '')}%）、燃料は${Gm.FUELS[fk]?.name || '石炭'}で燃料費 ${(Gm.fuelPrice(g, g.t, p.site, fk, p) / eff).toFixed(1)} 円/kWh。${p.type === 'dcCoal' ? '蒸気機関で直流発電機を回す。' : 'ボイラで蒸気をつくり、タービンで発電機を回す。'}「発電所を見る」で中の流れと T-s 線図を見られる。`;
      return { key, title, text, units: base.units, pic: null, plants: list.map((x, i) => ({ id: x.id, label: `${list.length > 1 ? `#${i + 1} ` : ''}${Gm.PLANTS[x.type].short} ${kw(x.kw)}`, on: x.id === p.id })) };
    }
    case 'ctrl': {
      const S = Gm.CTRL_STAGES[st.ctrl?.stage || 0];
      title = `給電指令所（段 ${st.ctrl?.stage || 0}「${S.name}」）`;
      text = `系統の発電所・変電所に、電話（電力線搬送）やマイクロ波で指令を出す所。効くのは回線でつながった設備だけ。${st.ctrl?.micro ? `屋上のアンテナで、マイクロ波の回線 ${st.ctrl.micro} 本を結んでいる（送電線の事故では切れない）。` : '電力線搬送は送電線そのものに信号を乗せるので、線が止まると通信も止まる。'}非常用の電源があり、町が停電しても止まらない。`;
      break;
    }
  }
  return { key, title, text, units: base.units, pic: base.pic || null };
}

// ---- 空の色（時刻＋出来事） ----
// 1.27.0 その町の地域が雨の日（雪国の冬は雪のまま。降らせない）
export function townRain(g, townId, t = g.t) {
  const reg = Gm.flowRegionOf(g, townId);
  if (!g.flow?.[reg]?.rain || g.flow.day !== Math.floor(t / 24)) return false;
  return !(reg === 'snow' && Gm.seasonOf(t) === 3);
}
export function skyColors(nightLvl, weather) {
  if (weather === 'rain') return nightLvl >= 1 ? ['#10172a', '#232f48'] : nightLvl === 0.5 ? ['#3c4660', '#8a8fa3'] : ['#5f7590', '#a9b8c8'];
  if (weather === 'storm') return nightLvl >= 1 ? ['#0c1222', '#1d283f'] : ['#2d3c52', '#5b6d82'];
  if (weather === 'snow') return nightLvl >= 1 ? ['#121b33', '#2a3754'] : ['#7a94b0', '#c8d6e6'];
  if (weather === 'heat' && nightLvl < 1) return nightLvl === 0.5 ? ['#5e3552', '#f09454'] : ['#4e8fd6', '#f2d9b3'];
  if (weather === 'cold' && nightLvl < 1) return nightLvl === 0.5 ? ['#28365c', '#8ea8cf'] : ['#5688bf', '#d4e9fa'];
  if (nightLvl >= 1) return ['#0b1430', '#1b2550'];
  if (nightLvl === 0.5) return ['#3b3a6e', '#e79a6b'];
  return ['#6fa8dc', '#cfe6f5'];
}

// 1.10.4 電鉄（架線・電車・線路）。hasTram が真のときだけ描く
export function tramSvg({ running = false, night = false, chop = false, w = 900 } = {}) {
  const wins = [22, 48, 74, 100]
    .map((x) => `<rect x="${x}" y="302" width="20" height="12" rx="1.5" data-tramwin fill="${running ? '#ffd36b' : '#25304d'}"/>`)
    .join('');
  return `<g class="ttram tobj" data-k="tram">
    <path d="M0 262 H${w}" stroke="#c9cfdb" stroke-width="1"/>
    <g data-tramcar class="${running ? 'ttram-run' : ''}" style="${running ? '' : 'transform:translateX(360px)'}">
      <path d="M70 296 L92 263" stroke="#2a2f3a" stroke-width="2.5"/>
      <circle cx="92" cy="263" r="4.5" fill="#bfe3ff" class="tspark" data-tramspark style="display:${running ? '' : 'none'}"/>
      <rect x="12" y="296" width="126" height="34" rx="7" fill="${chop ? '#c9ced6' : '#2f7a5f'}"/>
      <rect x="12" y="320" width="126" height="10" fill="${chop ? '#d0453a' : '#235c48'}"/>
      ${wins}
      <circle cx="38" cy="334" r="6" fill="#222"/><circle cx="112" cy="334" r="6" fill="#222"/>
    </g>
    <path d="M0 340 H${w}" stroke="#6b5a42" stroke-width="3"/>
  </g>`;
}

// 建物の稼働判定（明暗・速度）
function buildingStatus(st, b) {
  if (b.empty || !st.hasLoad) return { lit: false, run: false, gs: '0s' };
  if (b.kind === 'cell') return { lit: !!st.cell?.run, run: !!st.cell?.run, gs: '0s' }; // 1.53.0 動いている間だけ泡と灯り
  if (b.kind === 'hot') return { lit: !!st.hot?.run, run: !!st.hot?.run, gs: '1.6s' }; // 1.55.0 沸かしている間だけファンと湯気
  const isDark = st.darks.has(b.id);
  const N = st.nightLvl > 0;
  const f = st.demandBy[b.kind]?.shape ?? 0;
  if (b.kind === 'lamp') return { lit: !isDark && f > 0, run: false, gs: '0s' };
  if (b.kind === 'home') return { lit: !isDark && (N || st.h <= 7) && f >= 0.15, run: false, gs: '0s' };
  if (b.kind === 'shop') {
    const run = !isDark && f >= 0.4;
    const lit = !isDark && (run || N);
    return { lit, run, gs: run ? (f >= 1 ? '1.3s' : '2.2s') : '0s' };
  }
  if (b.kind === 'factory') {
    const run = !isDark && f >= 0.5;
    const slow = !isDark && f > 0;
    return { lit: slow, run, gs: f >= 1 ? '1.8s' : f >= 0.5 ? '3.4s' : slow ? '7s' : '0s' };
  }
  return { lit: false, run: false, gs: '0s' };
}

// 建物の配置 X 座標を左から右に並べる（電柱 255 以降〜880 の間に収める）
export function layoutBuildings(buildings) {
  const widths = BUILDING_W;
  const main = buildings.filter((b) => b.kind !== 'lamp');
  const lamps = buildings.filter((b) => b.kind === 'lamp');
  const out = [];
  const startX = BUILDING_X0, endX = BUILDING_X1;
  const totalW = main.reduce((a, b) => a + widths[b.kind], 0);
  const gap = main.length > 1 ? Math.max(4, Math.min(18, (endX - startX - totalW) / (main.length - 1))) : 0;
  let x = startX;
  for (const b of main) {
    const w = widths[b.kind];
    if (x + w > endX) x = Math.max(startX, endX - w);
    out.push({ ...b, x: Math.round(x), w });
    x += w + gap;
  }
  // 街灯は通り沿いに等間隔
  const lampXs = lamps.length === 1 ? [540] : lamps.length === 2 ? [340, 740] : [265, 550, 845];
  lamps.forEach((b, i) => out.push({ ...b, x: lampXs[i] ?? 845, w: 26 }));
  return out;
}

// 1.54.1 屋根のパネル：割合に応じて 1〜4 枚（集合住宅は屋上に傾けて、一戸建ては右の屋根の面に）
export function roofPanels(x, flat, k) {
  const n = Math.min(4, Math.ceil(k * 4 - 1e-9));
  const one = flat
    ? (i) => `<path d="M${x + 8 + i * 16} 219.5l4-7.5h10l-4 7.5z"/>`
    : (i) => { const u = 5 + (i % 2) * 17, w = 15, r = 30 / 43, d = i < 2 ? 3 : 13; return `<path d="M${x + 38 + u} ${(222 + u * r + d).toFixed(1)}l${w} ${(w * r).toFixed(1)}v7.5l-${w} -${(w * r).toFixed(1)}z"/>`; };
  return `<g class="troofpv" fill="#24508f" stroke="#9fc0ea" stroke-width=".9">${Array.from({ length: n }, (_, i) => one(i)).join('')}</g>`;
}
const winRect = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" class="twin"/>`;

// ---- 案1 の SVG 生成 ----
export function townSvgHtml(st) {
  const W = st.W || 900;
  const [s0, s1] = skyColors(st.nightLvl, st.weather);
  const N = st.nightLvl > 0;
  const snow = st.weather === 'snow';
  const storm = st.weather === 'storm';
  const flowing = st.fs !== '0s' && st.rate > 0;
  const placed = layoutBuildings(st.buildings);

  let s = `<defs>
    <linearGradient id="tsk" x2="0" y2="1"><stop data-sk0 offset="0" stop-color="${s0}"/><stop data-sk1 offset="1" stop-color="${s1}"/></linearGradient>
    <clipPath id="tclip"><rect width="${W}" height="380"/></clipPath>
    <radialGradient id="thalo"><stop offset="0" stop-color="#ffd36b" stop-opacity=".5"/><stop offset="1" stop-color="#ffd36b" stop-opacity="0"/></radialGradient>
    ${st.decors.length ? DECOR_TOWN_DEFS : ''}
  </defs>
  <rect width="${W}" height="380" fill="url(#tsk)"/>
  <g data-stars style="display:${N && !storm ? '' : 'none'}">${Array.from({ length: 24 }, (_, i) => `<circle cx="${(i * 137 + 19) % W}" cy="${(i * 53 + 11) % 115 + 8}" r="${i % 3 ? 0.8 : 1.3}" fill="#fff" opacity=".7"/>`).join('')}</g>
  <path data-hills d="M0 212 L120 154 L230 202 L360 146 L520 206 L660 152 L780 192 L900 162${W > 900 ? ` L${W} 190` : ''} V300 H0Z" fill="${N ? '#1a2242' : '#8fb3c9'}" opacity=".8"/>
  <rect data-ground y="300" width="${W}" height="80" fill="${N ? '#2a2418' : '#7a6448'}"/>
  <rect data-road y="300" width="${W}" height="6" fill="${snow ? '#dde7f2' : N ? '#3b3322' : '#9b8462'}"/>
  <text x="${W - 10}" y="372" text-anchor="end" font-size="11" fill="#fff" opacity=".6">地面の下（接地）</text>`;

  // 1.31.0 町の出来事：夏祭りの提灯（夜は灯る）
  if (st.tev?.key === 'matsuri') {
    const xs = Array.from({ length: 12 }, (_, i) => 262 + i * ((Math.min(W, 900) - 300) / 11));
    s += `<g class="tlanterns${N && !st.black ? ' tlit' : ''}" pointer-events="none"><path d="M${xs[0]} 232 ${xs.slice(1).map((x, i) => `Q${(x + xs[i]) / 2} 244 ${x} 232`).join(' ')}" stroke="#3a2c20" stroke-width="1" fill="none"/>${xs.map((x, i) => `<ellipse cx="${(x + (xs[i + 1] ?? x + 50)) / 2}" cy="244" rx="5" ry="7" class="tlant"/>`).slice(0, 11).join('')}</g>`;
  }

  // 入ってくる線（あれば）
  const lineEndX = st.subs.length ? 150 : 252;
  const lineEndY = st.subs.length ? 180 : 196;
  if (st.line || st.dcOnly) {
    const isHv = st.lineK && st.lineK.kv >= 66;
    const label = st.lineK ? st.lineK.short : '直流 200 V';
    s += `<g data-k="line" class="tobj"><rect x="8" y="56" width="112" height="248" fill="transparent"/>
      ${isHv
        ? '<path d="M44 300 L62 68 L80 300 M49 230 H75 M54 170 H70 M57 120 H67 M44 300 L75 230 M80 300 L49 230 M49 230 L70 170 M75 230 L54 170" stroke="#9aa4bd" stroke-width="2.4" fill="none"/><path d="M38 92 H86 M42 114 H82" stroke="#9aa4bd" stroke-width="2.4"/>'
        : '<rect x="58" y="100" width="8" height="200" fill="#6b5138"/><path d="M38 112 H86 M42 132 H82" stroke="#6b5138" stroke-width="4"/>'}
      ${[isHv ? 92 : 112, isHv ? 114 : 132]
        .map(
          (y) =>
            `<path d="M0 ${y + 6} Q28 ${y + 14} 42 ${y}" stroke="#c9cfdb" stroke-width="1.3" fill="none"/>
             <path d="M84 ${y} Q116 ${y + 24} ${lineEndX} ${lineEndY + (y - 100) * 0.25}" stroke="#c9cfdb" stroke-width="1.3" fill="none"/>
             <path data-flow d="M84 ${y} Q116 ${y + 24} ${lineEndX} ${lineEndY + (y - 100) * 0.25}" stroke="#ffd36b" stroke-width="2" fill="none" class="tflow" style="--fs:${st.fs};display:${flowing ? '' : 'none'}"/>`,
        )
        .join('')}
      <text x="62" y="52" text-anchor="middle" font-size="12" fill="#fff">${label}</text>
      <g data-lalert style="display:${st.lineAlert ? '' : 'none'}"><circle cx="96" cy="78" r="11" fill="#e8452c"/><text x="96" y="83" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">!</text></g>
    </g>`;
  }

  // 変電所（あれば）。1.10.4 変換所や FC もあるときは左を少し詰めて横に並べる
  if (st.subs.length) {
    const vText = st.lineK && st.lineK.kv >= 11 ? `${st.lineK.kv}→3.3 kV` : '変圧器';
    const hasC = st.convs.length > 0 || st.fcs.length > 0 || st.hvdcs.length > 0;
    const sx = hasC ? -12 : 0;
    s += `<g data-k="sub" class="tobj" transform="translate(${sx},0)"><rect x="128" y="168" width="100" height="136" fill="transparent"/>
      <path d="M134 300 V214 M222 300 V214 M134 214 H222" stroke="#6b7793" stroke-width="2" stroke-dasharray="3 3"/>
      <rect x="146" y="232" width="32" height="56" rx="3" fill="#5c6680"/>
      <rect x="184" y="242" width="26" height="46" rx="3" fill="#56607a"/>
      ${[0, 1, 2, 3].map((i) => `<rect x="${148 + i * 7}" y="236" width="4" height="48" fill="#46506a"/>`).join('')}
      <path d="M154 232 V196 M166 232 V196 M191 242 V212 M204 242 V212" stroke="#c9cfdb" stroke-width="2"/>
      <text x="178" y="320" text-anchor="middle" font-size="11" fill="#fff">変電所 ${st.subMva} MVA</text>
      <text x="178" y="334" text-anchor="middle" font-size="10" fill="#cfd6e8">${vText}</text>
      <g data-salert style="display:${st.subAlert ? '' : 'none'}"><circle cx="216" cy="192" r="11" fill="#e8452c"/><text x="216" y="197" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">!</text></g>
    </g>`;
  }
  // 1.15.0 給電指令所（鉄塔と変電所の間の地面。変電所の建屋の色違い）とマイクロ波のアンテナ
  if (st.ctrl) {
    s += `<g data-k="ctrl" class="tobj"><rect x="82" y="222" width="44" height="80" fill="transparent"/>
      <rect x="84" y="262" width="38" height="38" rx="3" fill="#3f6b55" stroke="#9fd6b8" stroke-width="1.4"/>
      ${[0, 1].map((i) => `<rect x="${90 + i * 15}" y="269" width="10" height="9" rx="1" fill="${st.nightLvl > 0 ? '#ffe08a' : '#cfeadb'}"/>`).join('')}
      <text x="103" y="294" text-anchor="middle" font-size="8.5" font-weight="700" fill="#eafff3">給電</text>
      ${st.ctrl.micro ? '<path d="M114 262 V238" stroke="#cfd6e8" stroke-width="1.6"/><path d="M106 238 Q114 228 122 238 Z" fill="#e6ecf5" stroke="#9aa4bd" stroke-width="1"/><path d="M124 234 q4 3 0 7 M128 231 q6 6 0 13" stroke="#9fd6b8" stroke-width="1.2" fill="none"/>' : ''}
    </g>`;
  }
  // 1.10.4 電鉄用の変換所（変電所の横。交流 → 直流 600 V）
  if (st.convs.length) {
    const isMerc = st.convs.some((c) => c.type === 'mercury');
    const cName = st.convs.length === 1 ? Gm.CONVS[st.convs[0].type].short : isMerc ? '水銀整流器等' : '回転変流機';
    const cRun = !st.convAlert && st.convActiveKw > 0 && st.tramRunning;
    s += `<g data-k="conv" data-conv class="tobj${cRun ? ' trun' : ''}" style="--gs:1.6s">
      <rect x="206" y="218" width="46" height="84" fill="transparent"/>
      <path d="M196 248 H212" stroke="#c9cfdb" stroke-width="1.6"/>
      ${st.hasTram ? '<path d="M230 232 V262" stroke="#ffd36b" stroke-width="1.6" stroke-dasharray="3 2"/>' : ''}
      <rect x="210" y="232" width="38" height="68" rx="4" fill="#3f5d6b" stroke="#8fb6c8" stroke-width="1.4"/>
      ${isMerc
        ? `<ellipse cx="229" cy="258" rx="9" ry="12" fill="${cRun ? '#6ce0ff' : '#2e4a56'}" class="tconvglow"/><path d="M224 268 L229 274 L234 268" stroke="#d8f4ff" stroke-width="1.4" fill="none"/>`
        : `<g transform="translate(229 260)"><circle r="10" fill="#2f434e" stroke="#9ec4d4" stroke-width="1.4"/><g class="tgear"><path d="M0 -8 V8 M-8 0 H8 M-5.5 -5.5 L5.5 5.5 M-5.5 5.5 L5.5 -5.5" stroke="#d9ebf2" stroke-width="1.6"/></g></g>`}
      <text x="229" y="294" text-anchor="middle" font-size="8.5" font-weight="700" fill="#e6f5fa">DC600V</text>
      <text x="229" y="348" text-anchor="middle" font-size="10" fill="#bfe8f7">${cName} ${Gm.fmtKw(st.convKw)}</text>
      <g data-calert style="display:${st.convAlert ? '' : 'none'}"><circle cx="244" cy="232" r="9.5" fill="#e8452c"/><text x="244" y="236.5" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">!</text></g>
    </g>`;
  }
  // 1.13.0 周波数変換所 FC・1.14.0 交直変換所（変電所・変換所の横）
  if (st.fcs.length || st.hvdcs.length) {
    const fRun = !st.fcAlert && st.fcActiveKw > 0 && ((st.fcFlow?.totalKw || 0) > 0.5 || (st.hvdcFlow?.totalKw || 0) > 0.5);
    const fx = st.convs.length ? 42 : 0;
    const fcLabelY = st.convs.length ? 362 : 348;
    const tag = st.fcs.length ? '50⇄60' : 'AC⇄DC';
    const lbl = st.fcs.length && st.hvdcs.length ? '変換所' : st.fcs.length ? 'FC' : '直流';
    s += `<g data-k="fc" data-fc class="tobj${fRun ? ' trun' : ''}" transform="translate(${fx},0)">
      <rect x="206" y="218" width="46" height="84" fill="transparent"/>
      <path d="M196 248 H212" stroke="#c9cfdb" stroke-width="1.6"/>
      <rect x="210" y="232" width="38" height="68" rx="4" fill="#523f6b" stroke="#b698df" stroke-width="1.4"/>
      <path d="M218 256 H240 M236 252 L240 256 L236 260 M240 268 H218 M222 264 L218 268 L222 272" stroke="${fRun ? '#ffd36b' : '#d6c6ee'}" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="229" y="294" text-anchor="middle" font-size="8.5" font-weight="700" fill="#efe6fa">${tag}</text>
      <text x="229" y="${fcLabelY}" text-anchor="middle" font-size="10" fill="#d9c2f8">${lbl} ${Gm.fmtKw(st.fcKw)}</text>
      <g data-fcalert style="display:${st.fcAlert ? '' : 'none'}"><circle cx="244" cy="232" r="9.5" fill="#e8452c"/><text x="244" y="236.5" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">!</text></g>
    </g>`;
  }

  // 電柱・配電線・柱上変圧器・接地
  const poles = [255, 465, 680, 875, ...(W > 900 ? [W - 24] : [])];
  const wireStart = st.subs.length ? 'M208 212 Q232 198 255 196' : 'M255 196';
  const wireD = `${wireStart} ${poles.slice(1).map((x) => `L${x} 196`).join(' ')}`;
  s += `<path d="${wireD}" stroke="#c9cfdb" stroke-width="1.4" fill="none"/>
    <path data-flow d="${wireD}" stroke="#ffd36b" stroke-width="2" fill="none" class="tflow" style="--fs:${st.fs};display:${flowing ? '' : 'none'}"/>`;
  poles.forEach((px, i) => {
    const isTr = i === 1;
    s += `<g ${isTr ? 'data-k="pole" class="tobj"' : ''}>
      <rect x="${px - 3}" y="190" width="6" height="112" fill="#5a4630"/>
      <path d="M${px - 15} 196 H${px + 15}" stroke="#5a4630" stroke-width="3.6"/>
      ${isTr
        ? `<rect x="${px - 26}" y="186" width="58" height="72" fill="transparent"/>
           ${st.dcOnly ? '' : `<rect x="${px + 5}" y="210" width="16" height="24" rx="4" fill="#7f8aa3"/><path d="M${px + 13} 210 V197" stroke="#c9cfdb" stroke-width="1.5"/>`}
           <path d="M${px} 300 V346 M${px - 8} 346 H${px + 8}" stroke="#7fd18b" stroke-width="2" stroke-dasharray="4 3"/>
           <text x="${px + 24}" y="184" font-size="11" fill="#fff">${st.dcOnly ? '直流配電' : '柱上変圧器'}</text>`
        : ''}
    </g>`;
  });
  s += '<g data-k="earth" class="tobj"><rect x="438" y="300" width="56" height="62" fill="transparent"/></g>';

  // 建物（時代で形を少し変える：E4 以上は平屋根ビルや大きな工場）
  const modern = st.era >= 4;
  const stage = st.hasLoad ? st.bustle?.stage || 1 : 1; // 1.31.0 段 3 から看板の灯り、段 4 から店先の電飾
  const sale = st.tev?.key === 'sale'; // 1.31.0 年末の大売り出しの飾り
  for (const b of placed) {
    const bs = buildingStatus(st, b);
    const cls = `tobj tb ${bs.lit ? 'tlit' : 'tdark'}${bs.run ? ' trun' : ''}`;
    if (b.kind === 'home') {
      const flat = modern && !b.cut;
      const x = b.x;
      s += `<g data-k="home" data-bid="${b.id}" class="${cls}">
        <rect x="${x}" y="218" width="76" height="84" fill="transparent"/>
        <circle cx="${x + 38}" cy="262" r="42" fill="url(#thalo)" class="thalo"/>
        ${flat
          ? `<rect x="${x + 4}" y="224" width="68" height="78" fill="#596378"/><rect data-snowroof x="${x + 4}" y="220" width="68" height="5" fill="#e5eef8" style="display:${snow ? '' : 'none'}"/>`
          : `<path d="M${x - 5} 252 L${x + 38} 222 L${x + 81} 252Z" fill="${snow ? '#dce7f2' : '#6b4a36'}" data-roof/><rect x="${x}" y="252" width="76" height="50" fill="#8b6b4d"/>`}
        ${b.cut
          ? `<rect x="${x + 6}" y="258" width="40" height="40" class="troom"/><path d="M${x + 26} 258 V268" stroke="#999" stroke-width="1"/><circle cx="${x + 26}" cy="271" r="4" class="tbulb"/><rect x="${x + 13}" y="286" width="26" height="5" fill="#2a2018"/>${winRect(x + 52, 262, 16, 16)}`
          : flat
            ? `${winRect(x + 12, 236, 14, 14)}${winRect(x + 31, 236, 14, 14)}${winRect(x + 50, 236, 14, 14)}${winRect(x + 12, 260, 14, 14)}${winRect(x + 31, 260, 14, 14)}${winRect(x + 50, 260, 14, 14)}`
            : `${winRect(x + 10, 262, 18, 16)}${winRect(x + 48, 262, 18, 16)}`}
        ${st.roofK > 0 ? roofPanels(x, flat, st.roofK) : ''}
        ${st.hasCool
          ? `<g data-k="cool" data-cool class="tobj${st.coolRunning ? ' trun' : ''}" style="--gs:0.9s">
              <path d="M${x + 56} ${flat ? 224 : 236} V${flat ? 204 : 212} M${x + 48} ${flat ? 208 : 216} H${x + 64} M${x + 51} ${flat ? 204 : 212} V${flat ? 212 : 220} M${x + 61} ${flat ? 204 : 212} V${flat ? 212 : 220}" stroke="#cfd6e8" stroke-width="1.4" fill="none"/>
              <rect x="${x + 54}" y="283" width="20" height="17" rx="2" fill="#d7dde8" stroke="#6f7b92" stroke-width="1.2"/>
              <g transform="translate(${x + 64} 291.5)"><circle r="5.5" fill="#4f5b72"/><g class="tgear"><path d="M0 -4.5 V4.5 M-4.5 0 H4.5" stroke="#e8eef8" stroke-width="1.4"/></g></g>
            </g>`
          : ''}
      </g>`;
    } else if (b.kind === 'shop') {
      const x = b.x;
      s += `<g data-k="shop" data-bid="${b.id}" class="${cls}${st.shopLight ? ` tl-${st.shopLight}` : ''}" style="--gs:${bs.gs}">
        <rect x="${x}" y="212" width="92" height="90" fill="transparent"/>
        <rect x="${x + 2}" y="224" width="88" height="78" fill="${modern ? '#687082' : '#8a765c'}"/>
        <rect x="${x - 1}" y="216" width="94" height="9" fill="${snow ? '#dce7f2' : '#2b2433'}" data-roof/>
        <rect x="${x + 12}" y="232" width="68" height="13" rx="3" class="tsign"/>
        ${stage >= 3 ? `<circle cx="${x + 8}" cy="238" r="2.6" class="tbulb"/><circle cx="${x + 84}" cy="238" r="2.6" class="tbulb"/>` : ''}
        ${stage >= 4 ? `<g class="tgarl">${Array.from({ length: 8 }, (_, i) => `<circle cx="${x + 6 + i * 11.4}" cy="${227 + (i % 2) * 2}" r="1.9"/>`).join('')}</g>` : ''}
        ${sale ? `<g class="tsale"><path d="M${x + 4} 248 H${x + 88}" stroke="#c0392b" stroke-width="5" stroke-dasharray="7 7"/><path d="M${x + 4} 248 H${x + 88}" stroke="#fff" stroke-width="5" stroke-dasharray="7 7" stroke-dashoffset="7"/><path d="M${x + 88} 212 V196 L${x + 102} 200 L${x + 88} 204" fill="#c0392b" stroke="#5a4630" stroke-width="1"/></g>` : ''}
        ${b.cut
          ? `<rect x="${x + 8}" y="252" width="48" height="46" class="troom"/>
             <g transform="translate(${x + 32} 276)"><circle r="11" fill="#6b7793"/><g class="tgear"><path d="M0 -9 V9 M-9 0 H9 M-6 -6 L6 6 M-6 6 L6 -6" stroke="#d7dce8" stroke-width="2.2"/></g></g>
             ${winRect(x + 62, 256, 20, 18)}`
          : `${winRect(x + 12, 256, 22, 18)}${winRect(x + 56, 256, 22, 18)}`}
        ${st.lift && b.idx === 0 ? `<g class="tlift"><rect x="${x + (b.cut ? 25 : 0) + 38}" y="248" width="15" height="54" fill="#1d2530" stroke="#aeb8c4" stroke-width="1.2"/><circle cx="${x + (b.cut ? 25 : 0) + 45.5}" cy="251.5" r="2.4" fill="#c9cfdb"/>${st.lift.d.cw === 'none' ? '' : `<rect x="${x + (b.cut ? 25 : 0) + 48.6}" y="255" width="3" height="9" fill="#c9b48c" class="tliftw"/>`}<rect x="${x + (b.cut ? 25 : 0) + 40}" y="288" width="7.6" height="12" rx="1" fill="#ffe9a8" class="tliftc"/></g>` : ''}
      </g>`;
    } else if (b.kind === 'factory') {
      const x = b.x;
      const big = modern;
      s += `<g data-k="factory" data-bid="${b.id}" class="${cls}" style="--gs:${bs.gs}">
        <rect x="${x}" y="146" width="168" height="156" fill="transparent"/>
        <rect x="${x + 138}" y="154" width="16" height="96" fill="#5b4a46"/>
        ${big ? `<rect x="${x + 118}" y="164" width="14" height="86" fill="#524340"/>` : ''}
        <g class="tsmokes">${[0, 1, 2].map((i) => `<circle cx="${x + 146}" cy="150" r="8" fill="#cfd3dc" class="tsmoke" style="animation-delay:${(i * 1.05).toFixed(2)}s"/>`).join('')}</g>
        <path d="M${x + 2} 226 L${x + 34} 204 V226 L${x + 66} 204 V226 L${x + 98} 204 V226 L${x + 130} 204 V226 L${x + 164} 226 V302 H${x + 2}Z" fill="${snow ? '#c8d4e0' : '#706862'}" data-roof/>
        <rect x="${x + 10}" y="236" width="114" height="62" class="troom"/>
        <path d="M${x + 18} 246 H${x + 116}" stroke="#8a8f9c" stroke-width="2.8"/>
        ${[34, 72, 106]
          .map(
            (dx) =>
              `<g transform="translate(${x + dx} 246)"><g class="tgear"><circle r="6.5" fill="none" stroke="#c9cfdb" stroke-width="2.8" stroke-dasharray="3 2"/></g></g>
               <path d="M${x + dx - 5} 246 L${x + dx - 5} 284 M${x + dx + 5} 246 L${x + dx + 5} 284" stroke="#6d5b45" stroke-width="1.8"/>
               <rect x="${x + dx - 10}" y="282" width="20" height="12" fill="#596276"/>`,
          )
          .join('')}
        <g transform="translate(${x + 42} 290)"><rect x="-12" y="-10" width="24" height="12" rx="3" fill="#2f6d8f"/><g class="tgear"><circle cx="0" cy="-4" r="3.6" fill="none" stroke="#e8ecf6" stroke-width="1.5" stroke-dasharray="2 1.5"/></g></g>
        ${big ? `<g data-k="furnace" class="tobj"><rect x="${x + 88}" y="264" width="24" height="24" rx="4" fill="#7a3222"/><circle cx="${x + 100}" cy="276" r="5" class="tbulb"/></g>` : ''}
        ${st.vecDrive && b.idx === 0 ? `<g class="tvecpanel"><rect x="${x + 112}" y="238" width="10" height="16" rx="1.5" fill="#3d4654"/><circle cx="${x + 117}" cy="243" r="2" class="tvecled"/><circle cx="${x + 117}" cy="249" r="1.4" fill="#9aa3b2"/></g>` : ''}
        <rect x="${x + 126}" y="282" width="38" height="20" fill="#2b2b30"/>
        <g class="tboxes">${[0, 1].map((i) => `<rect x="${x + 128}" y="286" width="9" height="8" fill="#c08a4a" class="tbox" style="animation-delay:${i * 2}s"/>`).join('')}</g>
        ${st.hasAsk && b.idx === 0 ? `<g class="taskbadge"><rect x="${x + 56}" y="170" width="52" height="22" rx="11" fill="#fff8dc" stroke="#c97a00" stroke-width="1.8"/><polygon points="${x + 76},192 ${x + 86},192 ${x + 81},199" fill="#fff8dc" stroke="#c97a00" stroke-width="1.4"/><line x1="${x + 77}" y1="192" x2="${x + 85}" y2="192" stroke="#fff8dc" stroke-width="2.4"/><text x="${x + 82}" y="185" text-anchor="middle" font-size="11" font-weight="700" fill="#7a4400">相談</text></g>` : ''}
        <text x="${x + 84}" y="322" text-anchor="middle" font-size="11" fill="#fff">工場</text>
      </g>`;
    } else if (b.kind === 'hot') {
      const x = b.x, tank = st.hot.level != null, hp = st.hot.d.src !== 'heater';
      const top = tank ? 236 : 262, hh = 298 - top, wl = (hh - 6) * (tank ? st.hot.level : 0.8);
      s += `<g data-k="hot" data-bid="${b.id}" class="${cls}" style="--gs:${bs.gs}">
        <rect x="${x}" y="222" width="62" height="80" fill="transparent"/>
        <rect x="${x + 3}" y="${top}" width="27" height="${hh}" rx="5" fill="${snow ? '#dce7f2' : '#aeb8c4'}" stroke="#4c5563" stroke-width="1.2"/>
        <rect x="${x + 11}" y="${top + 3}" width="11" height="${hh - 6}" rx="2" fill="#3a4250"/><rect x="${x + 11}" y="${(top + 3 + hh - 6 - wl).toFixed(1)}" width="11" height="${wl.toFixed(1)}" rx="2" fill="#e8705a"/>
        <path d="M${x + 7} 298v4M${x + 26} 298v4" stroke="#4c5563" stroke-width="2.4"/>
        ${[0, 1].map((i) => `<path d="M${x + 12 + i * 8} ${top - 2}q-4 -5 0 -9t0 -9" fill="none" stroke="#eef1f4" stroke-width="2" stroke-linecap="round" class="thotst" style="animation-delay:${(i * 0.9).toFixed(1)}s"/>`).join('')}
        ${hp
          ? `<rect x="${x + 33}" y="272" width="28" height="27" rx="2.5" fill="#e4e8ed" stroke="#4c5563" stroke-width="1.2"/><circle cx="${x + 45}" cy="285.5" r="9.5" fill="#5f6b7a"/><g transform="translate(${x + 45} 285.5)"><g class="tgear"><circle r="8.6" fill="none"/><path d="M0 0V-8M0 0L7 4M0 0L-7 4" stroke="#dfe4ea" stroke-width="3.4" stroke-linecap="round"/></g></g><path d="M${x + 57} 276v18" stroke="#8a94a2" stroke-width="1.6"/>`
          : `<rect x="${x + 34}" y="270" width="24" height="29" rx="2" fill="#5f7386" stroke="#3d4654" stroke-width="1.2"/><path d="M${x + 38} 276h16l-16 5h16l-16 5h16l-16 5h16" fill="none" stroke-width="2" class="tbulbl"/>`}
        <path d="M${x + 30} 292h5" stroke="#c0563f" stroke-width="2.6"/>
        <text x="${x + 31}" y="322" text-anchor="middle" font-size="11" fill="#fff">湯の設備</text>
      </g>`;
    } else if (b.kind === 'cell') {
      const x = b.x;
      s += `<g data-k="cell" data-bid="${b.id}" class="${cls}" style="--gs:${bs.gs}">
        <rect x="${x}" y="222" width="64" height="80" fill="transparent"/>
        <path d="M${x + 2} 240 L${x + 32} 226 L${x + 62} 240 V302 H${x + 2}Z" fill="${snow ? '#c8d4e0' : '#5f7386'}" data-roof/>
        <rect x="${x + 6}" y="246" width="52" height="50" class="troom"/>
        ${[0, 1, 2].map((i) => `<rect x="${x + 9 + i * 16}" y="266" width="13" height="28" rx="1.5" fill="#6fb4e0" stroke="#3d4654" stroke-width="1"/><path d="M${x + 13 + i * 16} 262v30M${x + 18 + i * 16} 262v30" stroke="#3d4654" stroke-width="1.4"/><circle cx="${x + 15.5 + i * 16}" cy="288" r="1.8" fill="#fff" class="tcellb" style="animation-delay:${(i * 0.5).toFixed(1)}s"/>`).join('')}
        ${winRect(x + 10, 250, 44, 8)}
        <text x="${x + 32}" y="322" text-anchor="middle" font-size="11" fill="#fff">電解槽</text>
      </g>`;
    } else if (b.kind === 'lamp') {
      const x = b.x;
      s += `<g data-k="lamp" data-bid="${b.id}" class="${cls}">
        <rect x="${x - 12}" y="232" width="26" height="72" fill="transparent"/>
        <circle cx="${x + 6}" cy="246" r="28" fill="url(#thalo)" class="thalo"/>
        <path d="M${x} 302 V244 H${x + 8}" stroke="#3a3f4d" stroke-width="3" fill="none"/>
        <circle cx="${x + 9}" cy="246" r="4.5" class="tbulb"/>
      </g>`;
    }
  }

  // 1.31.0 記念の建物（手前の通り）と、人と乗り物（電車より奥）
  s += decorTownSvg(st);
  s += plantTownSvg(st); // 1.35.0 町の火力（記念の建物の右）
  s += `<g data-crowd data-ck="${st.crowd?.key || ''}" class="${crowdCls(st.crowd)}" clip-path="url(#tclip)" pointer-events="none">${crowdSvg(st, placed)}</g>`;

  // 1.10.4 電鉄（架線と路面電車）
  if (st.hasTram) s += tramSvg({ running: st.tramRunning, night: N, chop: st.tramChop, w: W });

  // 天気の層（大雪・台風）
  s += `<g data-snow style="display:${snow ? '' : 'none'}" pointer-events="none">${Array.from(
    { length: 22 },
    (_, i) => `<circle cx="${(i * 43 + 17) % W}" cy="${(i * 29) % 260}" r="${i % 2 ? 2 : 3}" fill="#fff" opacity=".8" class="tsnowf" style="animation-delay:-${(i * 0.37).toFixed(2)}s"/>`,
  ).join('')}</g>`;
  s += `<g data-storm style="display:${storm ? '' : 'none'}" pointer-events="none">${Array.from(
    { length: 24 },
    (_, i) => `<line x1="${(i * 41 + 11) % W}" y1="${(i * 23) % 220}" x2="${((i * 41 + 11) % W) - 12}" y2="${((i * 23) % 220) + 26}" stroke="#b8d0ec" stroke-width="1.4" opacity=".7" class="trainf" style="animation-delay:-${(i * 0.19).toFixed(2)}s"/>`,
  ).join('')}</g>`;

  s += `<g data-rain style="display:${st.weather === 'rain' ? '' : 'none'}" pointer-events="none">${Array.from(
    { length: 14 },
    (_, i) => `<line x1="${(i * 67 + 23) % W}" y1="${(i * 31) % 220}" x2="${((i * 67 + 23) % W) - 8}" y2="${((i * 31) % 220) + 20}" stroke="#c6d6ea" stroke-width="1.1" opacity=".55" class="trainl" style="animation-delay:-${(i * 0.23).toFixed(2)}s"/>`,
  ).join('')}</g>`;

  // 停電バナー
  const msg = !st.hasLoad ? '' : st.black || st.rate <= 0.001 ? '全域停電：町じゅうが止まっている' : st.rate < 0.999 ? '一部が停電：暗い建物・止まった機械がある' : '';
  s += `<text data-banner x="450" y="28" text-anchor="middle" font-size="14" font-weight="700" fill="#ff8a7a" style="display:${msg ? '' : 'none'}">${msg}</text>`;
  return s;
}

// 1.3 差分更新：構成（structKey）が同じなら SVG を作り直さず属性だけ変えて動きを途切れさせない
export function patchTownSvg(svg, st) {
  if (!svg) return false;
  if (svg.dataset.sk !== st.structKey) {
    svg.dataset.sk = st.structKey;
    svg.innerHTML = townSvgHtml(st);
    const W = st.W || 900; // 1.31.0 記念の建物の分だけ景色を広げる
    svg.setAttribute('viewBox', `0 0 ${W} 380`);
    if (svg.style) svg.style.aspectRatio = `${W} / 380`; // 高さは画面で変わるので、幅は比で決める（1.68.0。幅を px で決めると左右に絵のない帯が空く）
    svg.classList?.toggle('twide', W > 900);
    return true;
  }
  const [s0, s1] = skyColors(st.nightLvl, st.weather);
  const N = st.nightLvl > 0;
  const snow = st.weather === 'snow';
  const storm = st.weather === 'storm';
  const flowing = st.fs !== '0s' && st.rate > 0;
  svg.querySelector('[data-sk0]')?.setAttribute('stop-color', s0);
  svg.querySelector('[data-sk1]')?.setAttribute('stop-color', s1);
  const stars = svg.querySelector('[data-stars]');
  if (stars) stars.style.display = N && !storm ? '' : 'none';
  svg.querySelector('[data-hills]')?.setAttribute('fill', N ? '#1a2242' : '#8fb3c9');
  svg.querySelector('[data-ground]')?.setAttribute('fill', N ? '#2a2418' : '#7a6448');
  svg.querySelector('[data-road]')?.setAttribute('fill', snow ? '#dde7f2' : N ? '#3b3322' : '#9b8462');
  svg.querySelectorAll('[data-flow]').forEach((el) => {
    el.style.setProperty('--fs', st.fs);
    el.style.display = flowing ? '' : 'none';
  });
  const la = svg.querySelector('[data-lalert]');
  if (la) la.style.display = st.lineAlert ? '' : 'none';
  const sa = svg.querySelector('[data-salert]');
  if (sa) sa.style.display = st.subAlert ? '' : 'none';
  const ca = svg.querySelector('[data-calert]');
  if (ca) ca.style.display = st.convAlert ? '' : 'none';
  const cv = svg.querySelector('[data-conv]');
  if (cv) cv.classList.toggle('trun', !st.convAlert && st.convActiveKw > 0 && st.tramRunning);
  const fca = svg.querySelector('[data-fcalert]');
  if (fca) fca.style.display = st.fcAlert ? '' : 'none';
  const fce = svg.querySelector('[data-fc]');
  if (fce) fce.classList.toggle('trun', !st.fcAlert && st.fcActiveKw > 0 && ((st.fcFlow?.totalKw || 0) > 0.5 || (st.hvdcFlow?.totalKw || 0) > 0.5));
  svg.querySelectorAll('[data-cool]').forEach((el) => el.classList.toggle('trun', st.coolRunning));
  const tc = svg.querySelector('[data-tramcar]');
  if (tc) {
    tc.classList.toggle('ttram-run', st.tramRunning);
    tc.style.transform = st.tramRunning ? '' : 'translateX(360px)';
    const sp = svg.querySelector('[data-tramspark]');
    if (sp) sp.style.display = st.tramRunning ? '' : 'none';
    svg.querySelectorAll('[data-tramwin]').forEach((w) => w.setAttribute('fill', st.tramRunning ? '#ffd36b' : '#25304d'));
  }
  const sn = svg.querySelector('[data-snow]');
  if (sn) sn.style.display = snow ? '' : 'none';
  const sr = svg.querySelector('[data-storm]');
  if (sr) sr.style.display = storm ? '' : 'none';
  const rn = svg.querySelector('[data-rain]');
  if (rn) rn.style.display = st.weather === 'rain' ? '' : 'none';
  for (const b of st.buildings) {
    const el = svg.querySelector(`[data-bid="${b.id}"]`);
    if (!el) continue;
    const bs = buildingStatus(st, b);
    el.classList.toggle('tlit', bs.lit);
    el.classList.toggle('tdark', !bs.lit);
    el.classList.toggle('trun', bs.run);
    if (bs.gs) el.style.setProperty('--gs', bs.gs);
  }
  // 1.31.0 記念の建物の灯り・提灯・人と乗り物（数や流れが変わったときだけ描き直す）
  svg.querySelectorAll('[data-dec]').forEach((el) => {
    el.classList.toggle('tglow', st.decorState === 'glow');
    el.classList.toggle('tdkd', st.decorState === 'dark');
  });
  svg.querySelector('.tlanterns')?.classList.toggle('tlit', N && !st.black);
  // 1.35.0 町の火力：動いていれば煙、夜は動いていれば窓が灯る
  for (const p of st.plants || []) {
    const el = svg.querySelector(`[data-plant="${p.id}"]`);
    if (!el) continue;
    el.classList.toggle('trun', p.run);
    el.classList.toggle('tplit', N && p.run);
    el.classList.toggle('tpdk', N && !p.run);
  }
  const cr = svg.querySelector('[data-crowd]');
  if (cr && cr.dataset.ck !== (st.crowd?.key || '')) {
    cr.dataset.ck = st.crowd?.key || '';
    cr.setAttribute('class', crowdCls(st.crowd));
    cr.innerHTML = crowdSvg(st);
  }
  const bn = svg.querySelector('[data-banner]');
  if (bn) {
    const msg = !st.hasLoad ? '' : st.black || st.rate <= 0.001 ? '全域停電：町じゅうが止まっている' : st.rate < 0.999 ? '一部が停電：暗い建物・止まった機械がある' : '';
    bn.textContent = msg;
    bn.style.display = msg ? '' : 'none';
  }
  return false;
}
