// 動く系統の計算（1.25.0）：時代の技術（TECHS）・研究で手に入れる・時代の進み方・研究所（LAB）
// 表に 1 行足すだけで技術を増やせる。史実の年は 試作/Gemini関係/Claude確認_技術の初出と研究所.md の出典で確かめたものだけ conf: true
// 注意：循環読み込みになるため、下の import の値はこのファイルのトップレベルでは読まず、関数の中だけで使う

import * as J from './gridjapan.js';
import { buildPrice, closedWhy, CONVS, ERAS, FCS, fmtYen, GATE_NAMES, HVDC, isJapan, LINES, MAX_ERA, nodeOf, nodeOpen, PLANTS, roundYen, SUB_OPTS, townActive, yearOf } from './griddata.js';
import { addReport, newMissions, note } from './gridevents.js';
import { canSpend, eraStatus, gateCheck, perfNow, RD_KEYS, RD_MAX, RD_STEP, spend, stdProfit } from './gridbuild.js';
import { CTRL_MAX, CTRL_STAGES, ctrlStageCost, startCtrlStage } from './gridctrl.js';
import { openedAreas } from './gridstep.js';
import { askDriveOnTech } from './griddrive.js';

export const TECHS = [
  // ---- 明治後期（era: 2） ----
  {
    id: 'ac_hv', era: 2, year: 1907, conf: true,
    name: '長距離の交流送電（22・66 kV）',
    gates: ['line'], k: 15, days: 7,
    opens: [{ line: 'ac22' }, { line: 'ac66' }],
    opensText: '交流送電 22 kV・66 kV',
    src: '日本ガイシ（55 kV 1907・66 kV 1911）',
  },
  {
    id: 'rotary', era: 2, year: null, conf: false,
    name: '電鉄用変換所（回転変流機）',
    gates: ['conv'], k: 15, days: 7,
    opens: [{ conv: 'rotary' }],
    opensText: '回転変流機（電鉄用変換所）',
    src: '未確認',
  },
  {
    id: 'sub_diff', era: 2, year: null, conf: false,
    name: '比率差動リレー',
    gates: ['prot'], k: 15, days: 7,
    opens: [{ subOpt: 'diff' }],
    opensText: '変圧器の比率差動リレー',
    src: '未確認',
  },

  // ---- 大正（era: 3） ----
  {
    id: 'pond', era: 3, year: null, conf: false,
    name: '調整池式の水力',
    gates: ['gen', 'hydro'], k: 20, days: 10,
    opens: [{ plant: 'pond' }],
    opensText: '調整池式の水力',
    src: '未確認',
  },
  {
    id: 'ac110', era: 3, year: 1914, conf: true,
    name: '110 kV 送電',
    gates: ['line'], k: 20, days: 10,
    opens: [{ line: 'ac110' }],
    opensText: '交流送電 110 kV',
    src: 'S6（猪苗代 115 kV 1914〜1915）',
  },
  {
    id: 'ac154', era: 3, year: 1923, conf: true,
    name: '154 kV 送電',
    gates: ['line'], k: 25, days: 12,
    opens: [{ line: 'ac154' }],
    opensText: '交流送電 154 kV',
    src: '渋沢社史DB（京浜電力 1923）',
  },
  {
    id: 'ctrl1', era: 3, year: 1918, conf: true,
    name: '給電指令所（段 1・電力線搬送）',
    gates: ['ctrl'], k: 14, days: 7, ctrlStage: 1,
    opens: [{ ctrl: 1 }, { lineOpt: 'carrier' }],
    opensText: '指令所 段 1「給電所」・電力線搬送',
    src: 'S44（鬼怒川線搬送実験 1918）',
  },
  {
    id: 'ror_big', era: 3, year: null, conf: false,
    name: '大きな流れ込み式水力（5〜20 MW）',
    gates: ['gen', 'hydro'], k: 18, days: 9,
    opens: [{ size: ['ror', 5000] }, { size: ['ror', 10000] }, { size: ['ror', 20000] }],
    opensText: '流れ込み式水力 5・10・20 MW',
    src: '未確認',
  },
  {
    id: 'sub_buchholz', era: 3, year: null, conf: false,
    name: 'ブッフホルツ継電器',
    gates: ['prot'], k: 15, days: 8,
    opens: [{ subOpt: 'buchholz' }],
    opensText: '変圧器のブッフホルツ継電器',
    src: '未確認',
  },

  // ---- 昭和前期（era: 4） ----
  {
    id: 'bigCoal', era: 4, year: null, conf: false,
    name: '大型の石炭火力',
    gates: ['gen', 'coal'], k: 25, days: 12,
    opens: [{ plant: 'bigCoal' }],
    opensText: '大型の石炭火力',
    src: '未確認',
  },
  {
    id: 'petersen', era: 4, year: null, conf: false,
    name: '消弧リアクトル',
    gates: ['prot'], k: 20, days: 10,
    opens: [{ lineOpt: 'petersen' }],
    opensText: '線の対策：消弧リアクトル',
    src: '未確認',
  },
  {
    id: 'mercury', era: 4, year: null, conf: false,
    name: '水銀整流器（電鉄用）',
    gates: ['conv'], k: 20, days: 10,
    opens: [{ conv: 'mercury' }],
    opensText: '水銀整流器（電鉄用変換所）',
    src: '未確認',
  },

  // ---- 戦後復興（era: 5） ----
  {
    id: 'ac275', era: 5, year: null, conf: false,
    name: '275 kV 超高圧送電',
    gates: ['line'], k: 25, days: 12,
    opens: [{ line: 'ac275' }],
    opensText: '交流送電 275 kV・分路リアクトル',
    src: '未確認',
  },
  {
    id: 'ctrl2', era: 5, year: null, conf: false,
    name: '遠方監視制御（指令所 段 2）',
    gates: ['tele'], k: 28, days: 14, ctrlStage: 2,
    opens: [{ ctrl: 2 }],
    opensText: '指令所 段 2「遠方監視制御」',
    src: '未確認',
  },
  {
    id: 'strait', era: 5, year: 1945, conf: true,
    name: '海峡を渡る送電線',
    gates: ['line'], k: 22, days: 10,
    opens: [{ strait: true }],
    opensText: '海峡を渡る交流の送電線（66 kV 以上）',
    src: 'S14（関門連絡送電線 1945）',
  },
  {
    id: 'micro', era: 5, year: 1953, conf: true,
    name: 'マイクロ波の保安通信',
    gates: ['micro'], k: 22, days: 10,
    opens: [{ micro: true }],
    opensText: 'マイクロ波の回線',
    src: 'S45（東北電力 1953）',
  },
  {
    id: 'ctrl3', era: 5, year: 1954, conf: true,
    name: 'AFC（指令所 段 3）',
    gates: ['afc'], master: true, k: 56, days: 21, ctrlStage: 3,
    opens: [{ ctrl: 3 }],
    opensText: '指令所 段 3「AFC（自動周波数調整）」',
    src: 'S46（四国電力 松尾川 1954）',
  },
  { // 1.43.0 負荷時タップ切換器（OLTC）
    id: 'sub_oltc', era: 5, year: 1954, conf: false,
    yearText: '1954 年度（需要が急に増えた年）',
    name: '負荷時タップ切換',
    gates: ['tap'], k: 25, days: 12,
    opens: [{ subOpt: 'oltc' }],
    opensText: '変電所の改造「負荷時タップ切換器」',
    src: '日立評論 1955 年 1 月号（S52）',
  },

  // ---- 高度成長（era: 6） ----
  {
    id: 'oilFire', era: 6, year: null, conf: false,
    name: '重油専焼の火力',
    gates: ['gen', 'coal'], k: 20, days: 10,
    opens: [{ plant: 'oilFire' }],
    opensText: '重油専焼の火力',
    src: '未確認',
  },
  {
    id: 'lngFire', era: 6, year: null, conf: false,
    name: 'LNG 火力',
    gates: ['gen', 'coal'], k: 25, days: 12,
    opens: [{ plant: 'lngFire' }],
    opensText: 'LNG 火力',
    src: '未確認',
  },
  {
    id: 'nuclear', era: 6, year: null, conf: false,
    name: '原子力発電所',
    gates: ['gen', 'nuclear'], k: 30, days: 14,
    opens: [{ plant: 'nuclear' }],
    opensText: '原子力発電所',
    src: '未確認',
  },
  {
    id: 'dam', era: 6, year: null, conf: false,
    name: '貯水池式の水力（ダム）',
    gates: ['gen', 'hydro'], k: 25, days: 12,
    opens: [{ plant: 'dam' }],
    opensText: '貯水池式の水力（ダム）',
    src: '未確認',
  },
  {
    id: 'pumped', era: 6, year: null, conf: false,
    name: '揚水発電所',
    gates: ['gen', 'hydro', 'pumped'], k: 25, days: 12,
    opens: [{ plant: 'pumped' }],
    opensText: '揚水発電所',
    src: '未確認',
  },
  {
    id: 'bigCoal125', era: 6, year: null, conf: false,
    name: '大型石炭火力 125 MW',
    gates: ['gen', 'coal'], k: 18, days: 9,
    opens: [{ size: ['bigCoal', 125000] }],
    opensText: '大型石炭火力 125 MW',
    src: '未確認',
  },
  {
    id: 'ac500', era: 6, year: null, conf: false,
    name: '500 kV 超高圧送電',
    gates: ['line'], k: 30, days: 14,
    opens: [{ line: 'ac500' }],
    opensText: '交流送電 500 kV',
    src: '未確認',
  },
  {
    id: 'reactor', era: 6, year: null, conf: false,
    name: '分路リアクトル',
    gates: ['reactor'], k: 18, days: 9,
    opens: [{ lineOpt: 'reactor' }],
    opensText: '線の対策：分路リアクトル',
    src: '未確認',
  },
  {
    id: 'fcMercury', era: 6, year: 1965, conf: true,
    name: '周波数変換所（水銀整流器）',
    gates: ['fc'], k: 25, days: 12,
    opens: [{ fc: 'fcMercury' }],
    opensText: '周波数変換所（水銀整流器）',
    src: 'S39・S40（佐久間 1965）',
  },
  {
    id: 'sub_big', era: 6, year: null, conf: false,
    name: '大きな変圧器（300・1000 MVA）',
    gates: ['tr'], k: 20, days: 10,
    opens: [{ subSize: 300 }, { subSize: 1000 }],
    opensText: '変圧器 300・1000 MVA',
    src: '未確認',
  },
  {
    id: 'sub_static', era: 6, year: null, conf: false,
    name: '静止形リレー',
    gates: ['prot'], k: 18, days: 9,
    opens: [{ subOpt: 'staticRelay' }],
    opensText: '変圧器の静止形リレー',
    src: '未確認',
  },
  {
    id: 'hop', era: 6, year: 1962, conf: true,
    name: '島づたいの長い径間',
    gates: ['line'], k: 20, days: 10,
    opens: [{ hop: true }],
    opensText: '島づたいの長い径間（中四幹線）',
    src: 'S19・S43（中四幹線 1962）',
  },
  {
    id: 'cable', era: 6, year: null, conf: false,
    name: '交流の海底ケーブル',
    gates: ['cable'], k: 22, days: 10,
    opens: [{ cable: true }],
    opensText: '交流の海底ケーブル（自由モード）',
    src: '未確認',
  },
  {
    id: 'ctrl4', era: 6, year: 1960, conf: true,
    name: '経済運用計算機（指令所 段 4）',
    gates: ['econ'], k: 112, days: 28, ctrlStage: 4,
    opens: [{ ctrl: 4 }],
    opensText: '指令所 段 4「経済運用計算機」',
    src: 'S47〜S49（中国電力 1960）',
  },
  {
    id: 'ctrl5', era: 6, year: 1967, conf: true,
    name: '総合自動給電（指令所 段 5）',
    gates: ['cdt'], master: true, k: 224, days: 35, ctrlStage: 5,
    opens: [{ ctrl: 5 }],
    opensText: '指令所 段 5「総合自動給電」',
    src: 'S50（東北電力 1967）',
  },
  { // 1.43.0 指令所 段 6（VQC）
    id: 'ctrl6', era: 6, year: 1967, conf: true,
    name: 'VQC（指令所 段 6）',
    gates: ['vqc'], k: 448, days: 42, ctrlStage: 6,
    opens: [{ ctrl: 6 }],
    opensText: '指令所 段 6「VQC（電圧・無効電力の自動制御）」',
    src: '三菱電機技報 Vol.41 No.5（1967）（S53）',
  },
  // 1.34.0 工場のベクトル制御（抄紙機の駆動の相談でベクトル制御が選べる）
  { id: 'vector', era: 6, year: 1979, conf: true, name: 'ベクトル制御（誘導電動機）', gates: ['vector'], k: 25, days: 12, opens: [{ drive: 'vec' }], opensText: '工場の相談でベクトル制御', src: '電気学会 でんきの礎 第9回（1979 東芝・安川）' },
  // 1.36.0 火力の改造（opt：任意。次の時代へ進む条件に入れない。過ぎた時代のものも研究するまで済みにしない）
  { id: 'regen', era: 3, year: null, conf: false, opt: true, name: '再生サイクル（給水加熱器）', gates: ['cycle'], k: 18, days: 9, opens: [{ mod: 'regen' }], opensText: '石炭火力の改造「再生（給水加熱器）」', src: '未確認' },
  { id: 'h2cool', era: 5, year: null, conf: false, opt: true, name: '発電機の水素冷却', gates: ['genCool'], k: 18, days: 9, opens: [{ mod: 'h2' }], opensText: '火力の改造「発電機の水素冷却」', src: '未確認' },
  { id: 'oilConv', era: 5, year: 1951, conf: true, opt: true, name: '重油専焼への転換', gates: ['cycle'], k: 20, days: 10, opens: [{ mod: 'toOil' }], opensText: '海沿いの石炭火力の改造「燃料の転換（石炭 → 重油）」', src: '清水火力（中部電力）1951' },
  { id: 'reheat', era: 6, year: null, yearText: '1950 年代半ば', conf: false, opt: true, name: '高温高圧・再熱', gates: ['cycle'], k: 25, days: 12, opens: [{ mod: 'reheat' }], opensText: '大型の石炭火力の改造「高温高圧＋再熱」', src: '未確認（三重火力 1955）' },
  { id: 'sc', era: 6, year: 1968, conf: true, opt: true, after: 'reheat', name: '超臨界圧', gates: ['cycle'], k: 30, days: 14, opens: [{ mod: 'sc' }], opensText: '大型の石炭火力・重油火力の改造「超臨界圧（貫流ボイラ）」', src: '姫路第二 4 号（1968、超臨界圧・初の 2 段再熱）' },
  { id: 'sps', era: 6, year: null, conf: false, opt: true, name: '事故波及防止リレー', gates: ['sps'], k: 20, days: 10, opens: [{ sps: true }], opensText: '事故波及防止リレー（送電線が切れたとき、隣の線を守るために負荷を、脱調を防ぐために発電機を、自動で切る）', src: '科博「電力系統と電力系統技術発展の系統化調査」2020（1965 年の御母衣の事故のあと、各社が対策を入れた。初めて使った年は未確認）' }, // 1.37.0
  { id: 'coalConv', era: 6, year: 1981, conf: true, opt: true, oilShock: true, name: '石炭への再転換', gates: ['cycle'], k: 22, days: 10, opens: [{ mod: 'toCoal' }], opensText: '重油の火力の改造「燃料の転換（重油 → 石炭）」', src: '西条 1・2 号（四国電力 1981〜84）' },
  { id: 'dss', era: 6, year: 1983, conf: true, opt: true, oilShock: true, name: '毎日の起動停止（DSS）', gates: ['econ'], k: 22, days: 10, opens: [{ dss: true }], opensText: '大型・重油・LNG の火力を夜に止めて朝に動かす運転', src: '相生 3 号（関西電力 1983）。日立評論 69 巻 10 号（1987-10）' },
  // 1.58.0
  { id: 'lowLoad', era: 6, year: 1987, conf: true, opt: true, oilShock: true, name: '低負荷運転（変圧運転）', gates: ['cycle'], k: 22, days: 10, opens: [{ mod: 'low' }], opensText: '大型・重油・LNG の火力の改造「低負荷運転」', src: '五井 2 号の改造工事（東京電力 1987）。日立評論 69 巻 10 号（1987-10）' },
  // 1.69.0 コンバインドサイクル
  { id: 'ccgt', era: 6, year: 1984, conf: true, opt: true, after: 'lngFire', name: 'コンバインドサイクル発電', gates: ['cc'], k: 28, days: 13, opens: [{ plant: 'ccFire' }], opensText: 'コンバインドサイクル火力（1100 ℃級のガスタービン）', src: '東新潟火力 3-1 号系列（東北電力 1984）。はじめの 1 台は国鉄 川崎発電所 1 号機（1981、141 MW）。日立評論 74 巻 11 号（1992-11）' },
  { id: 'cc13', era: 7, year: 1996, conf: true, opt: true, after: 'ccgt', name: '1300 ℃級ガスタービン', gates: ['cc'], k: 25, days: 12, opens: [{ gt: 't13' }], opensText: 'コンバインドサイクル火力の「1300 ℃級」', src: '姫路第一 6 号機・川越火力 3 号系列（1996、再熱三重圧）。日立評論 79 巻 3 号（1997-03）' },
  { id: 'cc15', era: 7, year: 2007, conf: true, opt: true, after: 'cc13', name: '1500 ℃級ガスタービン', gates: ['cc'], k: 28, days: 13, opens: [{ gt: 't15' }], opensText: 'コンバインドサイクル火力の「1500 ℃級」', src: '川崎火力 1 号系列（東京電力 2007、59%・低位発熱量基準）' },
  { id: 'cc16', era: 7, year: null, yearText: '2010 年代', conf: false, opt: true, after: 'cc15', name: '1600 ℃級ガスタービン', gates: ['cc'], k: 32, days: 14, opens: [{ gt: 't16' }], opensText: 'コンバインドサイクル火力の「1600 ℃級」', src: '三菱重工の発表（2011-05-26。実証運転で 1,600 ℃。発電所での運転開始の年は未確認）' },
  // 1.72.0 地熱発電
  { id: 'geoGen', era: 6, year: 1966, conf: true, opt: true, name: '地熱発電', gates: ['geo'], k: 22, days: 10, opens: [{ plant: 'geo' }], opensText: '地熱発電所（地熱の地点だけ）', src: '松川（1966-10）。熱水の混じる井戸から蒸気を分ける形は大岳（1967-08）。環境省の資料（2011）' },
  { id: 'dflash', era: 6, year: 1977, conf: true, opt: true, after: 'geoGen', name: 'ダブルフラッシュ', gates: ['geo'], k: 25, days: 12, opens: [{ flash: 'double' }], opensText: '地熱発電所の「ダブルフラッシュ」', src: '八丁原 1 号（九州電力 1977-06）。三菱重工のカタログ・環境省の資料（2011）' },
  // 1.60.0 送電線の電線
  { id: 'acsr', era: 3, year: 1920, conf: true, opt: true, name: '鋼心アルミより線（ACSR）', gates: ['line'], k: 15, days: 8, opens: [{ wire: 'al' }, { wire: 'alb' }], opensText: '66 kV 以上の送電線の電線「鋼心アルミより線」', src: '電線総合技術センター「電線の歴史」（1920 年、河川横断に日本で初めて採用）' },
  // 1.61.0 陸の地中ケーブル（66・110 kV は昭和前期、154・275 kV は高度成長、500 kV は現代。gridug.js の UG_ERA）
  { id: 'ofcable', era: 4, year: null, yearText: '昭和の初めから', conf: false, opt: true, name: 'OF ケーブル（地中送電）', gates: ['cable'], k: 15, days: 8, opens: [{ ug: true }], opensText: '66 kV 以上の線の「地中」', src: '日本電気技術者協会「電力ケーブルの今昔（2）」（66 kV は 1928 年に熱海。1930 年に尾久とする資料もある）' },
  { id: 'tacsr', era: 6, year: null, yearText: '1970 年ごろから', conf: false, opt: true, after: 'acsr', name: '耐熱アルミ合金の電線（TACSR）', gates: ['line'], k: 22, days: 10, opens: [{ wire: 'tal' }], opensText: '66 kV 以上の送電線の電線「鋼心耐熱アルミ合金より線」', src: '日本大百科全書「鋼心アルミ撚り線」（初めて使った年は未確認）' },
  // 1.63.0 遮断器
  { id: 'gcb', era: 6, year: null, yearText: '1970 年ごろから', conf: false, opt: true, name: 'ガス遮断器', gates: ['prot'], k: 22, days: 10, opens: [{ cb: 'gas' }], opensText: '切れる電流が 50 kA の遮断器（66 kV 以上の線）', src: '日立評論 1980 年 3 月の図 1（300 kV・50 kA は 1974 年。図からの読み取り）' },
  { id: 'gcb63', era: 6, year: null, yearText: '1970 年代の終わりから', conf: false, opt: true, after: 'gcb', name: '大容量のガス遮断器', gates: ['prot'], k: 28, days: 12, opens: [{ cb: 'gas63' }], opensText: '切れる電流が 63 kA の遮断器（66 kV 以上の線）', src: '日立評論 1980 年 3 月の図 1（550 kV・63 kA は 1977〜78 年。図からの読み取り）' },
  { id: 'varSpeed', era: 6, year: 1990, conf: true, opt: true, after: 'pumped', name: '可変速揚水（二重給電誘導機）', gates: ['pumped'], k: 28, days: 14, opens: [{ mod: 'vs' }], opensText: '揚水発電所の改造「可変速」', src: '矢木沢 2 号機（1965 年から使っていた機械の取り替えで、1990 年に世界で初めて導入。産業技術史資料データベース・JICA の調査 2012）' }, // 1.83.0
  { id: 'nightP', era: 6, year: 1964, conf: true, opt: true, name: '深夜電力', gates: ['econ'], k: 18, days: 9, opens: [{ night: true }], opensText: '夜の安い料金（住宅に電気温水器が広まる）', src: '日本電機工業会「電力の負荷平準化推進のための調査・研究報告書」（2000-03）' },
  // 1.48.0 水車の研究（opt：任意。次の時代へ進む条件に入れない。過ぎた時代のものも研究するまで済みにしない）
  { id: 'turbFrancis', era: 2, year: 1907, conf: true, opt: true, name: 'フランシス水車', gates: ['turbine'], k: 18, days: 9, opens: [{ turb: 'francis' }], opensText: '建てるとき・取り替えのときに選べる水車「フランシス水車」', src: '駒橋発電所 1907（スイス Escher Wyss 製・国立科学博物館。確かめられた早い例）' },
  { id: 'turbKaplan', era: 5, year: null, yearText: '1950 年代には大きな機械', conf: false, opt: true, name: 'カプラン水車（プロペラ水車）', gates: ['turbine'], k: 20, days: 10, opens: [{ turb: 'prop' }], opensText: '建てるとき・取り替えのときに選べる水車「プロペラ水車（カプラン）」', src: '本名発電所 30,000 kW・落差 36.1 m（日立評論 1956-02。初出は未確認）' },
  { id: 'turbDiag', era: 6, year: null, yearText: '1960 年代のはじめ', conf: false, opt: true, name: '斜流水車（デリア水車）', gates: ['turbine'], k: 22, days: 10, opens: [{ turb: 'diag' }], opensText: '建てるとき・取り替えのときに選べる水車「斜流水車」', src: '新大倉発電所（日立評論 1961 別冊 41 号。運転開始の年は未確認）' },
  // 1.54.0 現代
  { id: 'windGen', era: 7, year: 1991, conf: true, name: '風力発電', gates: ['wind'], k: 25, days: 12, opens: [{ plant: 'wind' }], opensText: '風力発電所', src: 'ATOMICA 01-05-01-05（竜飛ウィンドパーク 1991）' },
  // 1.82.0 洋上風力
  { id: 'offWind', era: 7, year: 2004, conf: true, opt: true, after: 'windGen', name: '洋上風力発電', gates: ['wind'], k: 25, days: 12, opens: [{ plant: 'owind' }], opensText: '洋上風力発電所（洋上風力の地点だけ。海底に立てる着床式）', src: '瀬棚港（2004。日本で最初の洋上の風車）。NEDO のガイドブック・川崎重工の発表' },
  { id: 'floatWind', era: 7, year: 2013, conf: true, opt: true, after: 'offWind', name: '浮体式の基礎', gates: ['wind'], k: 28, days: 14, opens: [{ ow: 'float' }], opensText: '水深 50 m より深い海の洋上風力（福島沖・五島沖）', src: '福島沖・五島の椛島沖の実証研究（2013）。NEDO のガイドブック' },
  { id: 'bigWind', era: 7, year: 2024, conf: true, opt: true, after: 'offWind', name: '大型の風車', gates: ['wind'], k: 28, days: 14, opens: [{ ow: 'big' }], opensText: '洋上風力の 9.6 MW・15 MW の風車', src: '石狩湾新港 8 MW（2024-01）、響灘 9.6 MW（2026-03）。15 MW は秋田県の沖などの計画' },
  // 1.85.0 バイオマス発電
  { id: 'bioGen', era: 7, year: 2003, conf: true, opt: true, name: 'バイオマス発電', gates: ['bio'], k: 25, days: 12, opens: [{ plant: 'bio' }], opensText: 'バイオマス火力（地元の木か、輸入ペレットを燃やす）', src: '能代（3,000 kW、2003-02）。未利用の間伐材をおもに使うものは会津若松（5,700 kW、2012-07）。農林水産省の事例集' },
  { id: 'bioReheat', era: 7, year: null, yearText: '2019 年ごろから', conf: true, opt: true, after: 'bioGen', name: '再熱式の循環流動層ボイラ', gates: ['bio'], k: 28, days: 14, opens: [{ size: ['bio', 75000] }, { size: ['bio', 112000] }], opensText: 'バイオマス火力の 7.5 万・11.2 万 kW（蒸気をもう一度温めて、効率を上げる）', src: 'JFE 技報 No.50（2022-08）' },
  { id: 'pvGrid', era: 7, year: 1992, conf: true, name: '太陽光発電とパワーコンディショナ', gates: ['pv'], k: 25, days: 12, opens: [{ plant: 'pv' }], opensText: '太陽光発電所', src: 'ATOMICA 01-05-01-05（余剰電力の買取り 1992）' },
  { id: 'dayHeat', era: 7, year: 2022, conf: false, opt: true, after: 'nightP', name: '昼に沸かす給湯機', gates: ['pv'], k: 22, days: 10, opens: [{ night: true }], opensText: '温水器の湯を、太陽光の出る昼に沸かす切り替え', src: '経済産業省の審議会資料（原文は未確認）' }, // 1.59.0
  { id: 'gfm', era: 7, year: null, yearText: '2020 年代（研究が進む）', conf: false, opt: true, after: 'bess', name: 'グリッドフォーミング', gates: ['bess'], k: 25, days: 12, opens: [{ gfm: true }], opensText: '蓄電池に慣性の働き（建ててある蓄電池にも効く）', src: '国の研究開発は 2022〜2026 年度（NEDO。原文は未確認）' }, // 1.57.0
  { id: 'bess', era: 7, year: 2015, conf: true, name: '大型の蓄電池', gates: ['bess'], k: 25, days: 12, opens: [{ plant: 'bess' }], opensText: '蓄電池（リチウムイオン・NAS・レドックスフロー）', src: '南早来変電所の蓄電池 15 MW・60 MWh（2015 年 12 月。住友電工の資料）' },
];

export const techOf = (id) => TECHS.find((t) => t.id === id) || null;
// 研究で開くものの言い方（設備は「建てられる」、相談の選択肢・水車は「選べる」）
export const techVerb = (t) => (t?.opens?.some((o) => o.drive || o.turb || o.gt || o.flash) ? '選べる' : t?.opens?.some((o) => o.ow) ? '使える' : t?.opens?.some((o) => o.mod || o.subOpt === 'oltc') ? 'できる' : t?.opens?.some((o) => o.sps || o.dss || o.gfm || o.night || o.wire || o.ug || o.cb) ? '使える' : '建てられる'); // 1.36.0 改造は「改造できる」・1.37.0 リレーは「使える」
export const techsOfEraReq = (era) => TECHS.filter((t) => t.era === era && !t.opt); // 次の時代へ進む条件（任意の研究を除く）
export const techsOfEra = (era) => TECHS.filter((t) => t.era === era);

function matchOpen(o, q) {
  if (q.plant !== undefined && o.plant === q.plant) return true;
  if (q.size && o.size && o.size[0] === q.size[0] && o.size[1] === q.size[1]) return true;
  if (q.line !== undefined && o.line === q.line) return true;
  if (q.lineOpt !== undefined && o.lineOpt === q.lineOpt) return true;
  if (q.wire !== undefined && o.wire === q.wire) return true; // 1.60.0
  if (q.ug && o.ug) return true; // 1.61.0
  if (q.cb !== undefined && o.cb === q.cb) return true; // 1.63.0
  if (q.gt !== undefined && o.gt === q.gt) return true; // 1.69.0
  if (q.flash !== undefined && o.flash === q.flash) return true; // 1.72.0
  if (q.ow !== undefined && o.ow === q.ow) return true; // 1.82.0
  if (q.conv !== undefined && o.conv === q.conv) return true;
  if (q.fc !== undefined && o.fc === q.fc) return true;
  if (q.subSize !== undefined && o.subSize === q.subSize) return true;
  if (q.subOpt !== undefined && o.subOpt === q.subOpt) return true;
  if (q.ctrl !== undefined && o.ctrl === q.ctrl) return true;
  if (q.micro && o.micro) return true;
  if (q.strait && o.strait) return true;
  if (q.hop && o.hop) return true;
  if (q.cable && o.cable) return true;
  if (q.drive !== undefined && o.drive === q.drive) return true; // 1.34.0
  if (q.mod !== undefined && o.mod === q.mod) return true; // 1.36.0
  if (q.sps && o.sps) return true; // 1.37.0
  if (q.turb !== undefined && o.turb === q.turb) return true; // 1.48.0
  return false;
}

export const techFor = (query) => {
  if (!query) return null;
  return TECHS.find((t) => t.opens.some((o) => matchOpen(o, query))) || null;
};

// ---- 研究の枠と研究所（1.25.0：基本 1枠＋研究所 1つにつき +1、最大 4枠。1.37.2：値段は階段式・時代によらず固定） ----
// 名前・値段・工期はゲームの値（史実の年は未確認）
export const LAB = {
  name: '研究所',
  era: 2,
  max: 3,
  cost: 10000,
  build: 120,
  steps: [
    { yen: 500000, coin: 5000 },
    { yen: 10000000, coin: 10000 },
    { yen: 200000000, coin: 20000 },
  ],
};
export const labName = (era) => ((era || 1) >= 5 ? '技術研究所' : '電気試験所');
export function labPrice(G) {
  const s = LAB.steps[Math.min(LAB.steps.length - 1, (G?.labs || []).length)];
  return { cost: s.coin, yen: s.yen, disc: 0 };
}

export function quoteLab(G, lc, { site }) {
  const n = nodeOf(G, site);
  if (!n?.town) return { ok: false, why: '研究所は町に建てる' };
  if (!nodeOpen(G, site) || !townActive(G, n)) return { ok: false, why: closedWhy(G, n), closed: true };
  const st = eraStatus(G, LAB.era, 0, lc);
  if (st === 'no' || (G?.era || 1) < LAB.era) return { ok: false, era: true, why: 'まだ先の時代の設備（明治後期から）' };
  if ((G?.labs || []).length >= LAB.max) return { ok: false, max: true, why: `研究所は系統に ${LAB.max} つまで` };
  if ((G?.labs || []).some((l) => l.site === site)) return { ok: false, why: `${n.name}にはもう${labName(G?.era)}がある` };
  const pr = labPrice(G);
  return { ok: true, ...pr, base: LAB.cost, hours: LAB.build, proto: false, site };
}

export function buildLab(G, lc, spec) {
  const q = quoteLab(G, lc, spec);
  if (!q.ok) return q;
  const lab = { id: `LB${G.nextId++}`, site: spec.site, cost: q.base, builtAt: G.t, readyAt: G.t + q.hours, done: false };
  (G.labs ||= []).push(lab);
  if (G.yr) G.yr.built = (G.yr.built || 0) + 1;
  return { ...q, lab };
}

export function rdDoingList(G) {
  const d = G?.rd?.doing;
  if (Array.isArray(d)) return d;
  if (d && typeof d === 'object' && d.key) return [{ kind: 'perf', key: d.key, until: d.until, cost: d.cost }];
  return [];
}

export const readyLabs = (G) => (G?.labs || []).filter((l) => (G?.t || 0) >= (l.readyAt || 0));
export const researchSlots = (G) => 1 + Math.min(LAB.max, readyLabs(G).length);
export const researchUsed = (G) => rdDoingList(G).length + (G?.ctrl?.doing ? 1 : 0);
export const researchSlotsFree = (G) => Math.max(0, researchSlots(G) - researchUsed(G));

export function slotFullWhy(G) {
  const names = rdDoingList(G).map((d) => (d.kind === 'tech' ? techOf(d.id)?.name : GATE_NAMES[d.key])).filter(Boolean);
  if (G?.ctrl?.doing) names.push(`指令所「${CTRL_STAGES[G.ctrl.doing.stage]?.name || ''}」`);
  const list = names.length ? `：${names.join('・')}` : '';
  return `研究の枠がいっぱい（${researchUsed(G)}／${researchSlots(G)}枠を研究中${list}）`;
}

// ---- 技術の研究済み・建設判定・見積もり・開始 ----
export function techDone(G, id, lc = null) {
  if (lc?.allTechs) return true;
  const v = G?.tech?.[id];
  if (v === false) return false;
  if (v) return true;
  const t = techOf(id);
  const era = G ? G.era || 1 : lc?.era || 1;
  if (t && t.era < era && !t.opt) return true; // 過ぎた時代に足された技術は研究済みとして扱う（1.36.0 任意の研究は除く）
  return false;
}

export function isTechDoing(G, id) {
  if (rdDoingList(G).some((d) => d.kind === 'tech' && d.id === id)) return true;
  const t = techOf(id);
  return !!(t?.ctrlStage && G?.ctrl?.doing?.stage === t.ctrlStage);
}

export function techCheck(G, lc, query, proto = false) {
  if (proto) return null; // 次の時代の試作は研究済みでなくてよい（研究済みに数えない）
  const t = techFor(query);
  if (!t || techDone(G, t.id, lc)) return null;
  return { ok: false, tech: t.id, techName: t.name, gates: t.gates, master: !!t.master, why: `「${t.name}」を経営のパネルで研究すると建てられる` };
}

export function techCost(G, lc, t) {
  if (t.ctrlStage) return ctrlStageCost(G, t.ctrlStage);
  return roundYen(Math.max(100, stdProfit(G, lc)) * t.k);
}

export function quoteTech(G, lc, id) {
  const t = techOf(id);
  if (!t) return { ok: false, why: '技術が見つからない' };
  if (t.era > (G?.era || 1)) return { ok: false, why: 'まだ先の時代の技術', era: true };
  if (techDone(G, id, lc)) return { ok: false, why: '研究済み', done: true };
  if (isTechDoing(G, id)) return { ok: false, why: 'いま研究している', doing: true };
  if (t.ctrlStage > 1) {
    const prevId = `ctrl${t.ctrlStage - 1}`;
    if (!techDone(G, prevId, lc) && (G?.ctrl?.stage || 0) < t.ctrlStage - 1) {
      return { ok: false, why: `先に「${techOf(prevId)?.name || `段 ${t.ctrlStage - 1}`}」を研究する`, tech: prevId };
    }
  }
  // 1.36.0 研究の順（超臨界圧は再熱のあと）・石油危機のあとに研究できるもの
  if (t.after && !techDone(G, t.after, lc)) return { ok: false, why: `先に「${techOf(t.after)?.name || t.after}」を研究する`, tech: t.after };
  if (t.oilShock && G?.lastOilShock == null) return { ok: false, why: '石油危機のあとに研究できる', shock: true };
  const gc = gateCheck(lc, t.gates, !!t.master);
  if (gc) return gc;
  if (researchSlotsFree(G) <= 0) return { ok: false, why: slotFullWhy(G), full: true };
  const cost = techCost(G, lc, t);
  const cs = canSpend(G, cost);
  return cs.ok ? { ok: true, cost, days: t.days, tech: t } : { ...cs, cost, days: t.days, tech: t };
}

export function syncCtrlTechStage(G) {
  const c = G?.ctrl;
  if (!c || (c.readyAt || 0) > (G?.t || 0)) return false;
  let changed = false;
  while ((c.stage || 0) < CTRL_MAX && G?.tech?.[`ctrl${(c.stage || 0) + 1}`]) {
    c.stage = (c.stage || 0) + 1;
    changed = true;
    if (c.stage >= 5 && c.gammaAuto === undefined) c.gammaAuto = true;
  }
  return changed;
}

export function startTech(G, lc, id) {
  const q = quoteTech(G, lc, id);
  if (!q.ok) return q;
  const t = q.tech;
  // 指令所があり、工事が終わっていて次の段にちょうど当たる場合は指令所の段の改造として始める（二重に払わせない）
  if (t.ctrlStage && G.ctrl && (G.ctrl.readyAt || 0) <= G.t && (G.ctrl.stage || 0) === t.ctrlStage - 1 && !G.ctrl.doing) {
    return startCtrlStage(G, lc);
  }
  spend(G, q.cost, `技術の研究：${t.name}`);
  const cur = rdDoingList(G);
  G.rd = { lv: { ...(G.rd?.lv || {}) }, done: G.rd?.done || 0, last: { ...(G.rd?.last || {}) }, lastTech: { ...(G.rd?.lastTech || {}) }, doing: [...cur, { kind: 'tech', id: t.id, until: G.t + 24 * t.days, cost: q.cost }] };
  note(G, `「${t.name}」の研究を始めた（${t.days}日。${fmtYen(q.cost)}）`);
  return q;
}

export function finishTechRecord(G, t, { report = true, lc = null } = {}) {
  (G.tech ||= {})[t.id] = { t: G.t };
  ((G.rd ||= {}).lastTech ||= {})[t.id] = { t: G.t, name: t.name, opensText: t.opensText, year: t.year, conf: t.conf };
  syncCtrlTechStage(G);
  if (report) {
    const yr = t.conf && t.year ? `史実 ${t.year}年` : t.yearText ? `史実 ${t.yearText}（参考）` : '';
    note(G, `「${t.name}」の研究が終わった（${t.opensText}が使える）`);
    addReport(G, { title: `技術の研究：${t.name}`, what: `${t.opensText}が${techVerb(t)}ようになった${yr ? `（${yr}）` : ''}。`, units: [], ok: true });
  }
  if (t.id === 'vector') askDriveOnTech(G); // 1.34.0 研究を終えた日に抄紙機の駆動の相談を 1 件
  if (lc) tryAdvanceEra(G, lc);
}

// ---- 1.25.0 時代の進み方（レベル＋その時代の技術をすべて研究） ----
export function eraReqTechs(G, era = G?.era || 1) {
  if (era <= 1) return []; // 明治前期 → 明治後期はレベルだけ
  if (Array.isArray(G?.eraTechs?.[era])) return G.eraTechs[era];
  return techsOfEraReq(era).map((t) => t.id);
}

export function eraProgress(G, lc) {
  const era = G?.era || 1;
  const isLast = era >= MAX_ERA;
  const nextEra = isLast ? null : era + 1;
  const E = nextEra ? ERAS[nextEra - 1] : null;
  const level = lc?.level || 1;
  const needLevel = E ? E.level : ERAS[MAX_ERA - 1].level;
  const levelOk = isLast ? false : level >= needLevel;
  const reqIds = isLast ? [] : eraReqTechs(G, era);
  const doneIds = reqIds.filter((id) => techDone(G, id, lc));
  const remainIds = reqIds.filter((id) => !techDone(G, id, lc));
  const techOk = remainIds.length === 0;
  const canAdvance = !isLast && levelOk && techOk;
  return { era, nextEra, nextName: E?.name || null, level, needLevel, levelOk, reqIds, doneIds, remainIds, techOk, canAdvance, isLast };
}

export function tryAdvanceEra(G, lc) {
  if (!G || !lc) return false;
  const cur = G.era || 1;
  if (cur >= MAX_ERA) return false;
  const next = cur + 1;
  const E = ERAS[next - 1];
  if (!E || (lc.level || 1) < E.level) return false;
  const req = eraReqTechs(G, cur);
  if (!req.every((id) => techDone(G, id, lc))) return false;
  G.era = next;
  (G.eraTechs ||= {})[next] = techsOfEraReq(next).map((t) => t.id);
  if (next >= 6 && G.era6Year == null) G.era6Year = yearOf(G.t);
  if (next >= 7 && G.era7At == null) G.era7At = G.t; // 1.54.0 現代に入った時刻
  G.eraUp = next;
  G.eraUpFrom = Math.min(G.eraUpFrom ?? cur, cur);
  note(G, `時代が ${E.name} に進んだ`);
  const opened = openedAreas(G, cur, next);
  if (opened.length) note(G, `${opened.join('・')}が開いた`);
  const facts = isJapan(G) ? J.ERA_FACTS[next] || [] : [];
  const ms = newMissions(G, cur, next);
  if (ms.length) note(G, `新しいミッション：${ms.map((m) => m.name).join('・')}`);
  addReport(G, {
    title: `時代が進んだ：${E.name}（${E.year}）`,
    what: `新しい設備と需要が登場する。${opened.length ? `建てられる範囲が広がった（${opened.join('・')}）。` : ''}${facts.length ? `史実：${facts.join('。')}。` : ''}${ms.length ? `新しいミッション：${ms.map((m) => m.name).join('・')}（一覧の「ミッション」）。` : ''}`,
    units: [],
  });
  return true;
}

// ---- 古いバックアップからの移行 ----
export function hasBuiltTech(G, t) {
  if (!G || !t) return false;
  return t.opens.some((o) => {
    if (o.plant) return (G.plants || []).some((p) => p.type === o.plant);
    if (o.size) return (G.plants || []).some((p) => p.type === o.size[0] && p.kw === o.size[1]);
    if (o.line) return (G.lines || []).some((l) => l.kind === o.line);
    if (o.lineOpt) return (G.lines || []).some((l) => l.opts?.[o.lineOpt]) || (G.hvdcs || []).some((h) => h.opts?.[o.lineOpt]);
    if (o.conv) return (G.convs || []).some((c) => c.type === o.conv);
    if (o.fc) return (G.fcs || []).some((f) => f.type === o.fc);
    if (o.subSize) return (G.subs || []).some((s) => s.mva === o.subSize);
    if (o.subOpt) return (G.subs || []).some((s) => s.opts?.[o.subOpt]);
    if (o.ctrl) return (G.ctrl?.stage || 0) >= o.ctrl;
    if (o.micro) return (G.links || []).length > 0;
    if (o.strait) return (G.lines || []).some((l) => !LINES[l.kind]?.dc && !l.hop && !(l.cableKm > 0) && ((l.seaKm || 0) > 0 || (G.terrain === 'japan' && ((l.a === 'shimonoseki' && l.b === 'kokura') || (l.a === 'kokura' && l.b === 'shimonoseki')))));
    if (o.hop) return (G.lines || []).some((l) => l.hop || (!LINES[l.kind]?.dc && ((l.a === 'hiroshima' && l.b === 'matsuyama') || (l.a === 'matsuyama' && l.b === 'hiroshima'))));
    if (o.cable) return (G.lines || []).some((l) => (l.cableKm || 0) > 0);
    if (o.ug) return (G.lines || []).some((l) => (l.ugKm || 0) > 0);
    if (o.cb) return (G.lines || []).some((l) => l.cb === o.cb);
    if (o.mod) return (G.plants || []).some((p) => (p.mods || []).includes(o.mod)); // 1.36.0
    if (o.drive) return (G.loads || []).some((l) => l.type === 'factory' && l.drive && !l.drive.auto && l.drive.sys === o.drive); // 1.34.0
    return false;
  });
}

export function migrateTech125(G) {
  if (!G) return G;
  if (!G.rd || typeof G.rd !== 'object') G.rd = { lv: {}, doing: [], done: 0, last: {}, lastTech: {} };
  G.rd.doing = rdDoingList(G);
  if (!G.rd.lv || typeof G.rd.lv !== 'object') G.rd.lv = {};
  if (!G.rd.last || typeof G.rd.last !== 'object') G.rd.last = {};
  if (!G.rd.lastTech || typeof G.rd.lastTech !== 'object') G.rd.lastTech = {};
  if (!Array.isArray(G.labs)) G.labs = [];
  if (!G.tech || typeof G.tech !== 'object') G.tech = {};
  if (!G.eraTechs || typeof G.eraTechs !== 'object') G.eraTechs = {};
  if (G.techRule125) return G;

  const era = G.era || 1;
  let count = 0;
  for (const t of TECHS) {
    if (t.opt) continue; // 1.36.0 任意の研究は引き継がない
    if (t.era < era || (t.era === era && hasBuiltTech(G, t))) {
      G.tech[t.id] = { t: G.t || 0, migrated: true };
      count++;
    }
  }
  if (!Array.isArray(G.eraTechs[era])) G.eraTechs[era] = techsOfEraReq(era).map((t) => t.id);
  G.techRule125 = true;
  if ((G.t || 0) > 6 || era > 1 || count > 0) {
    addReport(G, {
      title: '技術の研究のルールを引き継いだ',
      what: '1.25.0 から、時代ごとの技術を経営のパネルで研究して手に入れるようになった。今の時代より前の技術と、すでに建てた今の時代の技術は研究済みにした。',
      units: [],
    });
  }
  return G;
}
