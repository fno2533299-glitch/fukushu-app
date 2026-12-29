// 1.8.2 系統の記録（kv「gridRecord」）：絵のアルバム（出会った絵と初めて出会った日）と、系統で初めて起きたこと（称号の種類 grid の元）。
// 史実モード・自由モード・新しい島をまたいで残る（一度入ったら消えない）。コインの財布と同じく1つだけ。バックアップに入れる。
// チュートリアル・デモ・開発者モードで起きたことは数えない（gridui.js が本番の系統のときだけ書く）
import * as Gm from './grid.js';

// 絵のアルバム：G01〜G81・I01〜I07・L01〜L03 の 91 枚（何の絵か）。番号は 試作/系統ゲーム_画像プロンプト.md
export const ALBUM = [
  ['G01', '明治前期の町（1887〜）'],
  ['G02', '明治後期の町（1891〜）'],
  ['G03', '大正の町（1912〜）'],
  ['G04', '昭和前期の町（1926〜）'],
  ['G05', '直流の石炭火力'],
  ['G06', '石炭火力（汽力・交流）'],
  ['G07', '大型の石炭火力'],
  ['G08', '流れ込み式の水力'],
  ['G09', '調整池式の水力'],
  ['G10', '変電所・変圧器'],
  ['G11', '送電線（大きな鉄塔）'],
  ['G12', '出来事：猛暑'],
  ['G13', '出来事：厳冬'],
  ['G14', '出来事：台風'],
  ['G15', '出来事：大雪'],
  ['G16', '出来事：石炭の値段の高騰'],
  ['G17', '出来事：電力戦'],
  ['G18', '出来事：渇水'],
  ['G19', '全域停電'],
  ['G20', '全域停電からの復旧'],
  ['G21', '経営再建'],
  ['G22', '新しい島・別の地方から'],
  ['G23', '戦後復興の町（1941〜）'], // 1.10.0
  ['G24', '高度成長の町（1955〜）'], // 1.10.3
  ['G25', '需要：電灯'],
  ['G26', '需要：住宅'],
  ['G27', '需要：町の動力'],
  ['G28', '需要：工場（動力）'],
  ['G29', 'ミッション M01：町に電気を灯す'],
  ['G30', 'ミッション M02：直流の届く範囲'],
  ['G31', 'ミッション M03：周波数を決める'],
  ['G32', 'ミッション M04：遠くの水力から町へ'],
  ['G33', 'ミッション M05：66 kV の長距離送電'],
  ['G34', 'ミッション M06：110 kV で東京へ'],
  ['G35', 'ミッション M07：154 kV の送電幹線'],
  ['G36', 'ミッション M08：渇水をしのぐ'],
  ['G37', '重油専焼火力'], // 1.13.0 G37〜G56
  ['G38', 'LNG 火力'],
  ['G39', '原子力'],
  ['G40', '貯水池式ダム'],
  ['G41', '揚水発電'],
  ['G42', '変換所（回転変流機・水銀整流器・FC）'],
  ['G43', '需要：冷房・家電'],
  ['G44', '需要：電鉄'],
  ['G45', 'ミッション M09：275 kV 超高圧送電'],
  ['G46', 'ミッション M10：関門海峡を越える'],
  ['G47', 'ミッション M11：周波数をそろえる'],
  ['G48', 'ミッション M12：渇水を使用制限でしのぐ'],
  ['G49', 'ミッション M13：大きなダム'],
  ['G50', 'ミッション M14：重油専焼の大型火力'],
  ['G51', 'ミッション M15：火主水従'],
  ['G52', 'ミッション M16：500 kV へ上げる'],
  ['G53', 'ミッション M17：夏の山'],
  ['G54', 'ミッション M18：揚水で山を受ける'],
  ['G55', 'ミッション M19：原子力の火をともす'],
  ['G56', 'ミッション M20：石油危機を越える'],
  ['G57', 'ミッション M21：両サイクルで融通する'], // 1.34.1 G57〜G81
  ['G58', 'ミッション M22：佐久間で東西をつなぐ'],
  ['G59', 'ミッション M23：応援で停電を防ぐ'],
  ['G60', 'ミッション M24：二点で東西をつなぐ'],
  ['G61', 'ミッション M25：島づたいに四国へ'],
  ['G62', 'ミッション M26：中四幹線を2回線に'],
  ['G63', 'ミッション M27：津軽海峡を直流で'],
  ['G64', 'ミッション M28：北海道から九州まで'],
  ['G65', 'ミッション M29：電力線で話す'],
  ['G66', 'ミッション M30：マイクロ波で結ぶ'],
  ['G67', 'ミッション M31：AFC で周波数を守る'],
  ['G68', 'ミッション M32：計算機で給電する'],
  ['G69', 'ミッション M33：総合自動給電'],
  ['G70', '給電指令所'],
  ['G71', 'マイクロ波の回線（中継所）'],
  ['G72', '研究所'],
  ['G73', '海底ケーブル'],
  ['G74', '記念の建物：電灯の並ぶ通り'],
  ['G75', '記念の建物：記念碑'],
  ['G76', '記念の建物：時計塔'],
  ['G77', '記念の建物：公園の噴水'],
  ['G78', '記念の建物：駅舎'],
  ['G79', '記念の建物：電気館'],
  ['G80', '記念の建物：テレビ塔'],
  ['G81', '記念の建物：ネオンの繁華街'],
  ['I01', '事故：落雷（逆フラッシオーバ・地絡のアーク）'],
  ['I02', '事故：塩害（海沿いの送電線の閃絡）'],
  ['I03', '事故：着雪とギャロッピング'],
  ['I04', '事故：発電機の故障・並列投入・脱調'],
  ['I05', '事故：変圧器（損失・循環電流・過負荷）'],
  ['I06', '事故：過負荷と予備力の不足'],
  ['I07', '事故：電圧の低下（暗い・ちらつく・力率の悪い工場）'],
  ['L01', '線：直流配電 200 V・交流配電 3.3 kV（町の電柱）'],
  ['L02', '線：交流送電 11 kV・22 kV（木柱の送電線）'],
  ['L03', '線：交流送電 66 kV・110 kV（中くらいの鉄塔）'],
];
export const ALBUM_IDS = ALBUM.map((a) => a[0]);
export const albumName = (id) => ALBUM.find((a) => a[0] === id)?.[1] || id;
// 画面の絵のキー → 番号（gridui.js の PIC と同じ）
export const PIC_ID = { era1: 'G01', era2: 'G02', era3: 'G03', era4: 'G04', era5: 'G23', era6: 'G24', dcCoal: 'G05', acCoal: 'G06', bigCoal: 'G07', oilFire: 'G37', lngFire: 'G38', ccFire: 'G38', nuclear: 'G39', ror: 'G08', pond: 'G09', dam: 'G40', pumped: 'G41', sub: 'G10', rotary: 'G42', mercury: 'G42', fcMercury: 'G42', fcThyristor: 'G42', line: 'G11', heat: 'G12', cold: 'G13', typhoon: 'G14', snowstorm: 'G15', coalSpike: 'G16', oilShock: 'G16', priceWar: 'G17', drought: 'G18', blackout: 'G19', recover: 'G20', rebuild: 'G21', island: 'G22', load_lamp: 'G25', load_home: 'G26', load_cool: 'G43', load_shop: 'G27', load_factory: 'G28', load_tram: 'G44', M01: 'G29', M02: 'G30', M03: 'G31', M04: 'G32', M05: 'G33', M06: 'G34', M07: 'G35', M08: 'G36', M09: 'G45', M10: 'G46', M11: 'G47', M12: 'G48', M13: 'G49', M14: 'G50', M15: 'G51', M16: 'G52', M17: 'G53', M18: 'G54', M19: 'G55', M20: 'G56', M21: 'G57', M22: 'G58', M23: 'G59', M24: 'G60', M25: 'G61', M26: 'G62', M27: 'G63', M28: 'G64', M29: 'G65', M30: 'G66', M31: 'G67', M32: 'G68', M33: 'G69', ctrl: 'G70', micro: 'G71', lab: 'G72', cable: 'G73', decor_lamps: 'G74', decor_monument: 'G75', decor_clock: 'G76', decor_fountain: 'G77', decor_station: 'G78', decor_cinema: 'G79', decor_tvtower: 'G80', decor_neon: 'G81' };
export const LOAD_PIC = { lamp: 'G25', home: 'G26', cool: 'G43', shop: 'G27', factory: 'G28', tram: 'G44' };
export const MISSION_PIC = { M01: 'G29', M02: 'G30', M03: 'G31', M04: 'G32', M05: 'G33', M06: 'G34', M07: 'G35', M08: 'G36', M09: 'G45', M10: 'G46', M11: 'G47', M12: 'G48', M13: 'G49', M14: 'G50', M15: 'G51', M16: 'G52', M17: 'G53', M18: 'G54', M19: 'G55', M20: 'G56', M21: 'G57', M22: 'G58', M23: 'G59', M24: 'G60', M25: 'G61', M26: 'G62', M27: 'G63', M28: 'G64', M29: 'G65', M30: 'G66', M31: 'G67', M32: 'G68', M33: 'G69' };
// 線の種類 → 番号（gridmenu.js の LINE_PIC と同じ）。事故 → 番号（INC_PIC と同じ）
const LINE_ID = { dc200: 'L01', ac3: 'L01', ac11: 'L02', ac22: 'L02', ac66: 'L03', ac110: 'L03', ac154: 'G11', ac275: 'G11', ac500: 'G11' };
const INC_ID = { lightning: 'I01', backFlash: 'I01', arc: 'I01', catenary: 'I01', salt: 'I02', gallop: 'I03', genTrip: 'I04', genShort: 'I04', parallelIn: 'I04', outOfStep: 'I04', trLoss: 'I05', trParallel: 'I05', trShare: 'I05', lineOver: 'I06', reserve: 'I06', cableCut: 'G73', dcDrop: 'I07', motor: 'I07', factoryPf: 'I07', drought: 'G18', arcBack: 'G42', commFail: 'G42', kvMix: 'I05', freqUp: 'I04', cbFail: 'I06', swing: 'I04', voltHigh: 'I07', voltCollapse: 'I07', tapReverse: 'I05' };

export const emptyLife = () => ({
  years: 0,
  served: 0,
  blackN: 0,
  shedN: 0,
  incOk: 0,
  incTotal: 0,
  litTowns: 0,
  litIds: [],
  best: { outage: null, freq: null, profit: null },
  eraBest: {},
});
export function normalizeLife(l) {
  if (!l || typeof l !== 'object') return emptyLife();
  const litIds = Array.isArray(l.litIds) ? [...new Set(l.litIds)] : [];
  return {
    years: l.years || 0,
    served: l.served || 0,
    blackN: l.blackN || 0,
    shedN: l.shedN || 0,
    incOk: l.incOk || 0,
    incTotal: l.incTotal || 0,
    litTowns: Math.max(l.litTowns || 0, litIds.length),
    litIds,
    best: {
      outage: l.best?.outage ? { ...l.best.outage } : null,
      freq: l.best?.freq ? { ...l.best.freq } : null,
      profit: l.best?.profit ? { ...l.best.profit } : null,
    },
    eraBest: l.eraBest && typeof l.eraBest === 'object' ? { ...l.eraBest } : {},
  };
}
export function cloneYearSnapshot(y) {
  if (!y || typeof y !== 'object') return null;
  const townOut = {};
  for (const [k, v] of Object.entries(y.townOut || {})) townOut[k] = { c: v?.c || 0, h: v?.h || 0 };
  return {
    idx: y.idx || 0,
    era: y.era || y.era0 || 1,
    era0: y.era0 ?? null,
    sameEra: !!y.sameEra,
    mode: y.mode === 'free' ? 'free' : 'history',
    acRules: !!y.acRules,
    v45From: y.v45From ?? null,
    hours: y.hours || 0,
    profit: y.profit || 0,
    served: y.served || 0,
    unserved: y.unserved || 0,
    okH: y.okH || 0,
    okRate: y.okRate ?? (y.hours ? (y.okH || 0) / y.hours : 1),
    startAcc: y.startAcc || 0,
    accepted: y.accepted ?? y.startAcc ?? 0,
    maxD: y.maxD || 0,
    capAtMax: y.capAtMax ?? 0,
    seasonMaxD: Array.isArray(y.seasonMaxD) ? [...y.seasonMaxD] : [0, 0, 0, 0],
    blackH: y.blackH || 0,
    shedH: y.shedH || 0,
    blackN: y.blackN || 0,
    shedN: y.shedN || 0,
    spsN: y.spsN || 0,
    spsH: y.spsH || 0,
    spsCut: y.spsCut || 0,
    outKw: y.outKw || 0,
    outKwH: y.outKwH || 0,
    townOut,
    fH: y.fH || 0,
    f01: y.f01 || 0,
    f02: y.f02 || 0,
    fMin: y.fMin ?? null,
    fMax: y.fMax ?? null,
    fStepSum: y.fStepSum || 0,
    fStepN: y.fStepN || 0,
    fStepMax: y.fStepMax || 0,
    vOverH: y.vOverH || 0,
    vColH: y.vColH || 0,
    genKwh: y.genKwh || 0,
    lossKwh: y.lossKwh || 0,
    wasteKwh: y.wasteKwh || 0,
    ...(y.bess?.o > 0 ? { bess: y.bess } : {}), // 1.56.0
    ...(y.surplusKwh > 0 ? { surplusKwh: y.surplusKwh, surplusYen: y.surplusYen || 0, surplusH2: y.surplusH2 || 0 } : {}),
    fuel: y.fuel ?? 0,
    dBase: y.dBase || 0,
    dBins: Array.isArray(y.dBins) ? [...y.dBins] : null,
    gen: y.gen ? { ...y.gen } : null,
    built: y.built || 0,
    incTotal: y.incTotal || 0,
    incOk: y.incOk || 0,
    litNew: y.litNew || 0,
  };
}
// 1.45.0 決算済みの 1 年分を通算（rec.life）に積む。本番の系統だけ呼ぶ（チュートリアル・デモ・開発者モードは除く）
export function recordLifeYear(rec, y, { date = '', mode = null, era = null, litIds = null, litTowns = null } = {}) {
  if (!rec || !y) return false;
  const life = (rec.life = normalizeLife(rec.life));
  life.years += 1;
  life.served += y.served || 0;
  life.blackN += y.blackN || 0;
  life.shedN += y.shedN || 0;
  life.incOk += y.incOk || 0;
  life.incTotal += y.incTotal || 0;
  if (Array.isArray(litIds) && litIds.length) {
    const s = new Set(life.litIds || []);
    for (const id of litIds) s.add(id);
    life.litIds = [...s];
    life.litTowns = Math.max(life.litTowns || 0, life.litIds.length);
  }
  const litN = litTowns ?? y.litTotal ?? 0;
  if (litN > (life.litTowns || 0)) life.litTowns = litN;
  // 1.45.0 の途中の年（v45From あり）はベストと時代別ベストには入れない
  if (y.v45From != null) return true;
  const m = Gm.yearMetrics(y);
  if (!m) return true;
  const yMode = mode || (y.mode === 'free' ? 'free' : 'history');
  const yEra = era || y.era || y.era0 || 1;
  const yearNo = (y.idx || 0) + 1;
  const snap = () => cloneYearSnapshot({ ...y, mode: yMode, era: yEra });
  // 停電の少なさ（分が小さいほど上。同率なら回数が小さいほう）
  if (m.saidiMin != null && m.saifi != null) {
    const cur = life.best.outage;
    const better = !cur || m.saidiMin < cur.saidiMin - 1e-9 || (Math.abs(m.saidiMin - cur.saidiMin) <= 1e-9 && m.saifi < cur.saifi - 1e-9);
    if (better) life.best.outage = { yearNo, mode: yMode, era: yEra, saidiMin: m.saidiMin, saifi: m.saifi, date, y: snap() };
  }
  // 周波数の良さ（±0.1 Hz 以内の割合が大きいほど上）
  if (m.f01Pct != null && m.fH > 0) {
    const cur = life.best.freq;
    if (!cur || m.f01Pct > cur.f01Pct + 1e-9) life.best.freq = { yearNo, mode: yMode, era: yEra, f01Pct: m.f01Pct, date, y: snap() };
  }
  // 利益の多さ
  {
    const cur = life.best.profit;
    const prof = y.profit || 0;
    if (!cur || prof > (cur.profit ?? -Infinity) + 1e-9) life.best.profit = { yearNo, mode: yMode, era: yEra, profit: prof, date, y: snap() };
  }
  // 時代ごとの停電ベスト（1 年丸ごとその時代だった年だけ）
  const sameEra = y.sameEra === true || (y.era0 != null && y.era0 === yEra);
  if (sameEra && m.saidiMin != null && m.saifi != null) {
    const ek = String(yEra);
    const cur = life.eraBest[ek];
    const better = !cur || m.saidiMin < cur.saidiMin - 1e-9 || (Math.abs(m.saidiMin - cur.saidiMin) <= 1e-9 && m.saifi < cur.saifi - 1e-9);
    if (better) life.eraBest[ek] = { era: yEra, yearNo, mode: yMode, saifi: m.saifi, saidiMin: m.saidiMin, date };
  }
  return true;
}
// 系統 G に溜まっている決算済み年（G._closedYears）を通算に反映して空にする（本番のみ）
export function flushLifeYears(rec, G, date = '') {
  if (!rec || !G || !Array.isArray(G._closedYears) || !G._closedYears.length) return 0;
  const list = G._closedYears.splice(0);
  if (G.tut || G.demo || G.dev) return 0;
  const litIds = Object.keys(G.litTowns || {});
  let n = 0;
  for (const y of list) if (recordLifeYear(rec, y, { date, mode: Gm.modeOf(G), era: y.era || G.era, litIds, litTowns: litIds.length })) n++;
  return n;
}

export const emptyRec = () => ({ v: 1, album: {}, firsts: {}, imported: false, life: emptyLife() });
export function normalizeRec(r) {
  if (!r || typeof r !== 'object') return emptyRec();
  return { v: 1, album: { ...(r.album || {}) }, firsts: { ...(r.firsts || {}) }, imported: !!r.imported, life: normalizeLife(r.life) };
}
// 絵に出会った（初めてなら日付を残す）。戻り値：新しく出会ったか
export function seePic(rec, id, date) {
  if (!id || !ALBUM_IDS.includes(id) || rec.album[id]) return false;
  rec.album[id] = date;
  return true;
}
export const albumCount = (rec) => ALBUM_IDS.filter((id) => rec.album[id]).length;

// ---- 系統で初めて起きたこと（節目）。いまの系統で成り立っているものの一覧（キー）----
// era:n 時代 n に到達・acc:kW 受けた需要の合計がその値以上・noBlackYear 停電なしで1年（年の決算で届かなかった量が 0）・
// line:種類 その線が開通（ac500 は 500 kV 運転）・plant:種類 その発電所が運転開始・conv/fc/hvdc/cable/reactor 変換と連系・
// ctrl:n 指令所の段が n 以上・micro マイクロ波が開通・ed 経済負荷配分・hydroCo 水火力協調・ucWin 腕試しで勝つ・restrict 使用制限・
// mach:n 工場か電鉄（照明も）に n 回納めた・light:1 照明の相談で初めて納めた・vector:1 ベクトル制御を初めて納めた・machSpread:5 型番が入っている工場と電鉄が 5 か所以上・tech:n 研究を n 個終えた・
// gov 調速機の設定を変えた・relay 変圧器の保護リレーを付けた・mission:n 史実モードのミッションを n 個達成・rd:1 研究開発が1段終わった・
// rd:max どれかの項目が最高の段・invest:max どれかの町への投資が最高の段・decor:n 記念の建物を n 個建てた（この系統で）・
// hz2 50 Hz と 60 Hz の網を1つの系統に持った・island:n n 個目の系統（新しい島・別の地方）・firstLit:n 初めて電気が届いた町の数
export const ACC_MILES = [1000, 10000, 100000, 1000000];
export function milestones(G) {
  if (!G) return [];
  const t = G.t;
  const out = [];
  for (let n = 2; n <= G.era; n++) out.push(`era:${n}`);
  const acc = G.loads.reduce((a, l) => a + l.kw, 0);
  for (const v of ACC_MILES) if (acc >= v) out.push(`acc:${v}`);
  if ((G.years || []).some((y) => y.hours >= 24 * Gm.YEAR_DAYS * 0.99 && (y.unserved || 0) < 0.5)) out.push('noBlackYear');
  for (const k of ['ac66', 'ac110', 'ac154']) if (G.lines.some((l) => l.kind === k && l.readyAt <= t)) out.push(`line:${k}`);
  if ((G.lines || []).some((l) => (l.kind === 'ac275' || l.runKv === 275) && l.readyAt <= t)) out.push('line:ac275');
  if ((G.lines || []).some((l) => l.kind === 'ac500' && l.readyAt <= t && (l.runKv || 500) >= 500)) out.push('line:ac500');
  for (const k of ['pond', 'bigCoal', 'oilFire', 'lngFire', 'nuclear', 'dam', 'pumped']) if (G.plants.some((p) => p.type === k && p.readyAt <= t)) out.push(`plant:${k}`);
  if ((G.convs || []).some((c) => c.readyAt <= t)) out.push('conv');
  if ((G.fcs || []).some((f) => f.readyAt <= t)) out.push('fc');
  if ((G.hvdcs || []).some((h) => h.readyAt <= t)) out.push('hvdc');
  if ((G.lines || []).some((l) => (l.cableKm || 0) > 0 && l.readyAt <= t) || (G.hvdcs || []).some((h) => (h.cableKm || 0) > 0 && h.readyAt <= t)) out.push('cable');
  if ((G.lines || []).some((l) => l.readyAt <= t && Gm.optOn(l, 'reactor', t))) out.push('reactor');
  const cStage = Gm.ctrlStage(G, t);
  for (let n = 1; n <= Math.min(cStage, Gm.CTRL_MAX); n++) out.push(`ctrl:${n}`);
  if ((G.links || []).some((k) => k.readyAt <= t)) out.push('micro');
  if (G.ctrl?.dispatch === 'econ' || (G.edDays || 0) > 0) out.push('ed');
  if (G.ctrl?.hydroCo) out.push('hydroCo');
  if (G.ucBest && (G.ucBest.diff || 0) > 0) out.push('ucWin');
  if (G.restrictUsed || G.restrict) out.push('restrict');
  const machDone = G.mach?.done || 0;
  for (const n of [1, 10]) if (machDone >= n) out.push(`mach:${n}`);
  if (Object.values(G.mach?.lightByTown || {}).some((v) => v > 0)) out.push('light:1'); // 1.32.0 照明の相談で初めて納めた
  if ((G.mach?.models || []).some((x) => x.kind === 'drive' && x.delivered && x.d?.sys === 'vec')) out.push('vector:1'); // 1.34.0 ベクトル制御を初めて納めた
  if ((G.loads || []).filter((ld) => (ld.type === 'factory' && ld.mach && !ld.mach.auto && ld.mach.modelId) || (ld.type === 'tram' && ld.train && !ld.train.auto && ld.train.modelId)).length >= 5) out.push('machSpread:5');
  const techDone = Object.values(G.tech || {}).filter((v) => v && !v.migrated).length;
  for (const n of [1, 10]) if (techDone >= n) out.push(`tech:${n}`);
  if ((G.plants || []).some((p) => p.readyAt <= t && p.type !== 'nuclear' && Gm.PLANTS[p.type]?.ac && p.gov && (p.gov.mode === 'limit' || Math.abs((p.gov.droop ?? 0.05) - 0.05) > 1e-6))) out.push('gov');
  if ((G.subs || []).some((s) => s.readyAt <= t && Object.keys(Gm.SUB_OPTS).some((k) => Gm.optOn(s, k, t)))) out.push('relay');
  const ms = Object.keys(G.missions?.done || {}).length;
  for (const n of [1, 4, 8]) if (ms >= n) out.push(`mission:${n}`);
  if ((G.rd?.done || 0) >= 1) out.push('rd:1');
  if (Object.values(G.rd?.lv || {}).some((v) => v >= Gm.RD_MAX)) out.push('rd:max');
  if (Object.values(G.invest || {}).some((v) => v >= Gm.INVEST_MAX)) out.push('invest:max');
  for (const n of [1, 9]) if ((G.decorBuilt || 0) >= n) out.push(`decor:${n}`);
  if (Gm.hzList(G).length >= 2) out.push('hz2');
  for (const n of [2, 3]) if ((G.islandNo || 1) >= n) out.push(`island:${n}`);
  // 1.10.3 初めて電気が届いた町の数（称号 grid にも使えるように）
  const litN = Object.keys(G.litTowns || {}).length;
  for (const n of [1, 5, 10]) if (litN >= n) out.push(`firstLit:${n}`);
  return out;
}
// いまの系統の節目を記録に足す。戻り値：新しく足したキー
export function recordGrid(rec, G, date) {
  const fresh = [];
  for (const k of milestones(G)) if (!rec.firsts[k]) (rec.firsts[k] = date), fresh.push(k);
  return fresh;
}
// 1.34.1 建てた設備の絵（G70〜G81）：給電指令所・マイクロ波の回線・研究所・海を越える線・記念の建物（百貨店は絵なし）
export function builtPics(G) {
  if (!G) return [];
  const t = G.t;
  const ready = (x) => x && x.readyAt <= t;
  const s = new Set();
  if (ready(G.ctrl)) s.add(PIC_ID.ctrl);
  if ((G.links || []).some(ready)) s.add(PIC_ID.micro);
  if ((G.labs || []).some(ready)) s.add(PIC_ID.lab);
  if ([...(G.lines || []), ...(G.hvdcs || [])].some((l) => ready(l) && l.cableKm > 0)) s.add(PIC_ID.cable);
  for (const ds of Object.values(G.decor || {})) for (const d of ds || []) if (PIC_ID[`decor_${d.kind}`]) s.add(PIC_ID[`decor_${d.kind}`]);
  return [...s];
}
// その系統で、今までに出ているはずの絵（初めて記録を作るとき。わかる範囲で）
export function picsOf(G) {
  if (!G) return [];
  const t = G.t;
  const s = new Set();
  for (let n = 1; n <= Math.min(G.era, Gm.PIC_ERA_MAX); n++) s.add(PIC_ID[`era${n}`]); // 1.13.0 高度成長（G24）まで
  for (const p of G.plants) if (p.readyAt <= t) s.add(PIC_ID[p.type]);
  if (G.subs.some((x) => x.readyAt <= t)) s.add('G10');
  if ((G.convs || []).some((x) => x.readyAt <= t) || (G.fcs || []).some((x) => x.readyAt <= t)) s.add('G42');
  for (const l of G.lines) if (l.readyAt <= t) s.add(LINE_ID[l.kind]);
  for (const e of G.events || []) if (PIC_ID[e.key]) s.add(PIC_ID[e.key]);
  const titles = new Map(Object.entries(Gm.INCIDENTS).map(([k, D]) => [D.title, k]));
  for (const r of G.reports || []) {
    const k = titles.get(r.title);
    if (k && INC_ID[k]) s.add(INC_ID[k]);
    if (/全域停電/.test(r.title || '')) s.add('G19');
  }
  for (const i of G.incidents || []) if (INC_ID[i.key]) s.add(INC_ID[i.key]);
  if ((G.acc?.blackH || 0) > 0 || Object.keys(G.black || {}).length) s.add('G19');
  if (G.loanUntil > 0 || (G.debt || 0) > 0) s.add('G21');
  if ((G.islandNo || 1) > 1 || (G.past || []).length) s.add('G22');
  for (const ld of G.loads || []) if (LOAD_PIC[ld.type]) s.add(LOAD_PIC[ld.type]); // 1.10.3 G25〜G28
  for (const id of Object.keys(G.missions?.done || {})) if (MISSION_PIC[id]) s.add(MISSION_PIC[id]); // 1.10.3 G29〜G36
  for (const id of builtPics(G)) s.add(id); // 1.34.1 G70〜G81
  return [...s].filter(Boolean);
}
// 初めて記録を作るとき：今までの系統（史実・自由。前の島の記録 past の需要の最大）から、わかるものを取り込む
export function importPast(rec, grids, date) {
  if (rec.imported) return false;
  for (const G of grids.filter(Boolean)) {
    recordGrid(rec, G, date);
    for (const id of picsOf(G)) seePic(rec, id, date);
    for (const p of G.past || []) {
      for (const v of ACC_MILES) if ((p.peak || 0) >= v && !rec.firsts[`acc:${v}`]) rec.firsts[`acc:${v}`] = date;
      if ((p.years || []).some((y) => y.hours >= 24 * Gm.YEAR_DAYS * 0.99 && (y.unserved || 0) < 0.5) && !rec.firsts.noBlackYear) rec.firsts.noBlackYear = date;
    }
  }
  rec.imported = true;
  return true;
}
