// 動く系統の計算（1.25.0）：時代の技術（TECHS）・研究で手に入れる・時代の進み方・研究所（LAB）
// 表に 1 行足すだけで技術を増やせる。史実の年は 試作/Gemini関係/Claude確認_技術の初出と研究所.md の出典で確かめたものだけ conf: true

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
    name: '大型の石炭火力（高圧ボイラ）',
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
    opensText: '交流送電 275 kV',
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
];

export const techOf = (id) => TECHS.find((t) => t.id === id) || null;
export const techsOfEra = (era) => TECHS.filter((t) => t.era === era);

function matchOpen(o, q) {
  if (q.plant !== undefined && o.plant === q.plant) return true;
  if (q.size && o.size && o.size[0] === q.size[0] && o.size[1] === q.size[1]) return true;
  if (q.line !== undefined && o.line === q.line) return true;
  if (q.lineOpt !== undefined && o.lineOpt === q.lineOpt) return true;
  if (q.conv !== undefined && o.conv === q.conv) return true;
  if (q.fc !== undefined && o.fc === q.fc) return true;
  if (q.subSize !== undefined && o.subSize === q.subSize) return true;
  if (q.subOpt !== undefined && o.subOpt === q.subOpt) return true;
  if (q.ctrl !== undefined && o.ctrl === q.ctrl) return true;
  if (q.micro && o.micro) return true;
  if (q.strait && o.strait) return true;
  if (q.hop && o.hop) return true;
  if (q.cable && o.cable) return true;
  return false;
}

export const techFor = (query) => {
  if (!query) return null;
  return TECHS.find((t) => t.opens.some((o) => matchOpen(o, query))) || null;
};
