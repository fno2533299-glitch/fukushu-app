// 1.49.1 解説に付ける動く図の一覧（どの問題に、どの図を、どの見せ方で出すか）。app.js はこの表だけを先に読む
// 差動対（figlive.js）……mode：'d' 差をつける・'c' 両方を同じだけ動かす／vd・vc：最初の入力（mV）／i0：テール電流（mA）／tan：V_i＝0 の接線
// 1.65.0 で足した図（単位は V・A・Ω・s・H・F が基本。値は問題文のもの。問題文にない値を図のために置いたときは eg に書いて、画面にも出す）
//   chop・inv：figchop.js／wire3・pf・feeder・fer：figline.js／cs・reg・r2r：figmos.js
const LC = 'L ＝ 1 µH・C ＝ 10 µF・負荷 1.5 Ω は図のための例';
const buckIc = { fig: 'chop', E: 5, d: 0.6, T: 1e-6, L: 1e-6, C: 10e-6, R: 1.5, sync: true, eg: LC };
const boost2 = { fig: 'chop', mode: 'boost', E: 100, d: 0.5, T: 1e-4, L: 1e-3, C: 1, R: 20, dr: [0.1, 0.8], eg: '電源 100 V・負荷 20 Ω・L ＝ 1 mH・10 kHz は図のための例' };
const leg3 = { fig: 'chop', bridge: true, E: 200, T: 2e-3, L: 50e-3, load: 'i', I: 10, d: 0.75, tabs: [['buck', '電動機として<br>動かす'], ['regen', '回生ブレーキ']], at: { buck: { d: 0.75 }, regen: { d: 0.2 } }, eg: '電流 10 A・L ＝ 50 mH は図のための例' };
const bal3 = { fig: 'wire3', E: 100, r: 0.15, rn: 0.2, i1: 75, i2: 50 };
const xfmr = { fig: 'pf', p: 500, pf: 0.9, unit: 'kW', addPf: 0.8, add: 200, addMax: 300, cap: 750, qcMax: 450 };
const w80 = { ...bal3, i1: 80, i2: 20, mode: 'cut', eg: '負荷 80 A・20 A と電線の抵抗 0.15 Ω・0.20 Ω は図のための例' };
const csEg = 'K ＝ 100 µS/V・R<sub>L</sub> ＝ 50 kΩ・V<sub>T</sub> ＝ 0.50 V・V<sub>DD</sub> ＝ 3.0 V は図のための例';
const line2 = { fig: 'feeder', V: 6600, sec: [{ R: 0.6, X: 0.6 }, { R: 0.6, X: 0.6 }], loads: [{ I: 200, pf: 0.8 }, { I: 100, pf: 0.6 }], ref: 260, yr: [5700, 6650], start: { ib: 100, pf: 0.6 } };
const pi66 = { fig: 'fer', vs: 66, x: 200, b: 0.8 };
const pi66eg = { ...pi66, eg: '送電端 66 kV・X ＝ 200 Ω・B ＝ 0.8 mS は図のための例' };
const pairEg = 'テール電流 1 mA は図のための例';
const inv300 = { fig: 'inv', E: 300, v: 1 };

// 1.71.0 で足した図：信号処理（figsig.js）
//   samp 標本化（kHz）・four フーリエ級数・lines 線スペクトル・rot 複素正弦波・conv たたみ込み・zp z 平面・quant 量子化・win 窓・interp 補間・sine 正弦波の応答
const sampEg = { fig: 'samp', mode: 'band', eg: '標本化 10 kHz・最高 3 kHz・波 7 kHz は図のための例' };
const lines5 = { fig: 'lines', m: 5 };
const res9 = { fig: 'zp', k: 'res', r: 0.9, phi: 60, w: 60 };
const x5 = [1, 3, 2, -1, 0.5, 2];
// 1.71.0 制御（figctl.js）：fb 極と応答（kind：k ゲイン・c 速度のゲイン・mk ばねとダンパ・pole 極・r 最適レギュレータの重み）・obs オブザーバ・lyap リアプノフ・dp 動的計画法・nyq ナイキスト
const x01 = '最初の状態（位置 1・速度 0）は図のための例';
const obs8 = { fig: 'obs', p1: 8, p2: 10, eg: '対象 x″ ＝ u と、推定の出だし 0 は図のための例' };
const lqEx = { fig: 'fb', kind: 'r', a0: 0, a1: 0, q1: 4, q2: 0, re: -7, im: 5, eg: `対象 x″ ＝ u・評価関数 4x²＋ru² と、${x01}` };
// 1.71.0 無線（figrf.js）：wave 定在波・qw 1/4 波長整合・iq 信号点・bell 判定の分布・am 振幅変調・shift 変調とスペクトル・dsl 二重積分・gi OFDM・echo 回り込み・ray 電波通路
const wv = { fig: 'wave', g: 0.5, eg: 'Γ ＝ 0.50・Z<sub>0</sub> ＝ 50 Ω は図のための例' };
const dsl = { fig: 'dsl', eg: '入力 1.20 V・E<sub>r</sub> ＝ 1 V・N<sub>1</sub> ＝ 1000 は図のための例' };
const gi = { fig: 'gi', m: 'co', D: 135, eg: '有効 3.2 μs・GI 0.8 μs は図のための例' };
const ray = { fig: 'ray' };
const qw = { fig: 'qw', z0: 50, r: 200, eg: 'Z<sub>0</sub> ＝ 50 Ω・負荷 200 Ω は図のための例' };
const lqOsc = { fig: 'fb', kind: 'r', a0: 1, a1: 0, q1: 0, q2: 1, re: -7, im: 3, T: 14, eg: x01 };

export const FIG_QUESTIONS = {
  'ic-a-Q18': { fig: 'diffpair', mode: 'd', vd: 104, i0: 1, eg: pairEg },
  'ic-a-Q33': { fig: 'diffpair', mode: 'd', vd: 52, i0: 1 },
  'ic-a-Q34': { fig: 'diffpair', mode: 'd', vd: 0, i0: 0.52, tan: true },
  'ic-a-Q20': { fig: 'diffpair', mode: 'c', vd: 52, vc: 500, i0: 1, eg: pairEg },
  'ic-a-Q39': { fig: 'diffpair', mode: 'c', vd: 52, vc: 500, i0: 1, eg: pairEg },
  'ic-a-Q59': { fig: 'r2r' },

  // 降圧・昇圧・昇降圧・回生
  'denken3-kikai-Q54': { fig: 'chop', E: 400, d: 0.6, T: 1e-4, L: 1e-3, R: 10 },
  'denken3-kikai-Q61': leg3,
  'denken3-kikai-Q62': { ...leg3, mode: 'regen', d: 0.2 },
  'denken3-kikai-Q83': { fig: 'chop', E: 100, d: 0.5, T: 1e-4, L: 1e-3, R: 5, eg: '100 V・5 Ω・1 mH・10 kHz は図のための例' },
  'denken3-kikai-Q84': { fig: 'chop', E: 100, d: 0.5, T: 1e-4, L: 1e-3, R: 2, eg: 'L ＝ 1 mH・10 kHz は図のための例' },
  'machinery-2-Q50': { fig: 'chop', E: 240, d: 0.625, T: 2e-4, L: 2e-3, load: 'm', Ea: 132, Ra: 0.4, dr: [0.57, 0.75], step: 0.005, eg: 'L ＝ 2 mH は図のための例' },
  'machinery-2-Q52': { fig: 'chop', bridge: true, mode: 'regen', E: 400, d: 0.6, T: 2e-4, L: 5e-3, load: 'm', Ea: 170, Ra: 0.5, dr: [0.585, 0.65], step: 0.005, eg: 'L ＝ 5 mH・5 kHz は図のための例' },
  'electronic-c-Q106': buckIc,
  'electronic-c-Q109': { ...buckIc, L: 0.5e-6, dv: true, slideL: true, eg: '負荷 1.5 Ω は図のための例' },
  'electronic-c-Q110': { ...buckIc, d: 0.5, dv: true, eg: `${LC}（V<sub>m</sub> 5 V、T 1 µs）` },
  'electronic-c-Q112': { ...buckIc, eg: `V<sub>m</sub> 5 V・T 1 µs・D 0.60・${LC}` },
  'electronic-c-Q107': { fig: 'chop', mode: 'boost', E: 3, d: 0.75, T: 1e-6, L: 1e-6, C: 1, R: 12, dr: [0.1, 0.8], eg: 'L ＝ 1 µH・1 MHz・負荷 12 Ω は図のための例' },
  'electronic-c-Q108': { fig: 'chop', mode: 'inv', E: 12, d: 1 / 3, T: 1e-6, L: 10e-6, C: 1, R: 6, dr: [0.1, 0.8], eg: 'L ＝ 10 µH・1 MHz・負荷 6 Ω は図のための例' },
  'machinery-2-Q31': { fig: 'chop', mode: 'inv', E: 120, d: 0.6, T: 1e-4, L: 2e-3, C: 1, R: 18, dr: [0.1, 0.8], tabs: [['inv', '昇降圧チョッパ'], ['boost', '昇圧チョッパ']], eg: '負荷 18 Ω・L ＝ 2 mH・10 kHz は図のための例' },
  'denken2-kikai-Q101': boost2,
  'denken2-kikai-Q103': boost2,
  'denken2-kikai-Q104': boost2,
  'denken2-kikai-Q105': boost2,

  // 三相インバータ
  'machinery-2-Q32': inv300,
  'machinery-2-Q33': { ...inv300, v: 'auto', plot: 'rms' },
  'machinery-2-Q68': { ...inv300, v: 'auto', plot: 'hex', eg: '電源 300 V は図のための例' },

  // 単相3線式
  'denken3-denryoku-Q13': { fig: 'wire3', E: 105, r: 0.06, rn: 0.06, i1: 55, i2: 60, i3: 45 },
  'denken3-denryoku-Q19': { ...bal3, mode: 'bal' },
  'denken3-denryoku-Q20': { ...bal3, mode: 'bal' },
  'denken3-denryoku-Q51': w80,
  'denken2-denryoku-Q66': { ...bal3, i1: 50, i2: 50, eg: '負荷 50 A と電線の抵抗 0.15 Ω・0.20 Ω は図のための例' },
  'denken2-denryoku-Q69': w80,
  'denken2-denryoku-Q70': w80,

  // 力率改善・配電線の電圧・フェランチ現象
  'denken3-denryoku-Q33': { fig: 'pf', p: 120, pf: 0.6, unit: 'kVA', addPf: 0.6, add: 200 / 3, addMax: 100, cap: 200, qcMax: 200, qc: 280 / 3 },
  'denken3-denryoku-Q59': { ...xfmr, qc: 0 },
  'denken3-denryoku-Q60': { ...xfmr, qc: 123, eg: '700 kW を、前からの 500 kW（力率 0.9）と増やす 200 kW（力率 0.8）に分けたのは図のための例' },
  'denken3-denryoku-Q39': line2,
  'denken3-denryoku-Q40': line2,
  'power-system-Q01': { fig: 'feeder', V: 6600, sec: [{ R: 0.6, X: 0.3 }, { R: 0.6, X: 0.3 }], loads: [{ I: 60, pf: 0.9 }, { I: 60, pf: 0.9 }], ref: 160, yr: [6350, 6850], start: { pv: 160 }, names: ['住宅', '住宅＋太陽光'], eg: '数字はどれも図のための例。太陽光は力率 1 で計算' },
  'power-system-Q59': { fig: 'feeder', V: 22000, kv: true, sec: [{ R: 4, X: 11 }], loads: [{ I: 2000 / (Math.sqrt(3) * 22 * 0.8), pf: 0.8 }], ref: 60, yr: [20600, 22200], start: { qc: 1000 }, names: ['負荷＋コンデンサ'] },
  'denken3-denryoku-Q79': { ...pi66, start: { len: 1, p: 0 } },
  'denken3-denryoku-Q80': { ...pi66, start: { len: 1, p: 0 } },
  'denken2-denryoku-Q93': { ...pi66eg, start: { len: 1, p: 0 } },
  'denken2-denryoku-Q95': { ...pi66eg, start: { len: 1, rc: 0 } },
  'transmission-1-Q25': { ...pi66eg, start: { len: 1, rc: 0 } },

  // ソース接地の大信号・リニアレギュレータ
  'electronic-c-Q16': { fig: 'cs', vb: 0.84, a: 0, eg: csEg },
  'electronic-c-Q28': { fig: 'cs', vb: 0, a: 1, eg: csEg },
  'electronic-c-Q29': { fig: 'cs', vb: 1.18, a: 0, eg: csEg },
  'electronic-c-Q30': { fig: 'cs', vb: 1.1, a: 0.3, eg: csEg },
  'electronic-c-Q31': { fig: 'cs', vb: 0.84, a: 0.34 },
  'electronic-c-Q32': { fig: 'cs', vb: 0.64, a: 0.34, vt: 0.3, vts: true },
  'electronic-c-Q33': { fig: 'cs', vb: 1.05, a: 0.1 },
  'electronic-c-Q97': { fig: 'reg', type: 'n', vm: 5, vo: 3, vt: 0.5, K: 5e-3, R: 300, Rr: [150, 900, 10] },
  'electronic-c-Q99': { fig: 'reg', type: 'p', vm: 5, vo: 3, vt: 0.5, K: 10e-3, R: 300, Rr: [60, 600, 5], eg: '数字は図のための例' },
  'electronic-c-Q100': { fig: 'reg', type: 'p', vm: 5, vo: 3, vt: 0.5, K: 10e-3, R: 300, Rr: [60, 600, 5] },
  'electronic-c-Q101': { fig: 'reg', type: 'n', both: true, vm: 5, vo: 3, vt: 0.5, K: 10e-3, R: 300, Rr: [150, 900, 10], eg: '負荷 300 Ω・K ＝ 10 mS/V・V<sub>T</sub> ＝ 0.50 V は図のための例' },
  'electronic-c-Q102': { fig: 'reg', type: 'p', vm: 5, vo: 3, vt: 0.5, K: 5e-3, R: 150, Rr: [75, 600, 5] },
  'electronic-c-Q103': { fig: 'reg', type: 'n', both: true, vm: 5.2, vo: 5, vt: 0.5, K: 25e-3, R: 5000, Rr: [2500, 20000, 500], eg: 'K ＝ 25 mS/V・負荷 5 kΩ は図のための例' },

  // 信号処理論1
  'signal-1-Q05': { fig: 'rot' },
  'signal-1-Q14': sampEg,
  'signal-1-Q15': sampEg,
  'signal-1-Q16': { ...sampEg, fm: 6, eg: '標本化 10 kHz・最高 6 kHz・波 7 kHz は図のための例' },
  'signal-1-Q53': { ...sampEg, fm: 6, eg: '標本化 10 kHz（f<sub>O</sub> ＝ 5 kHz）・最高 6 kHz・波 7 kHz は図のための例' },
  'signal-1-Q38': { fig: 'samp', f: 7, fs: 10, eg: 'スペクトルの側の最高 3 kHz は図のための例' },
  'signal-1-Q89': { fig: 'samp', f: 3, fs: 8, eg: 'スペクトルの側の最高 3 kHz は図のための例' },
  'signal-1-Q90': { fig: 'samp', mode: 'band', fm: 3, fs: 10, eg: '1つの波の 7 kHz は図のための例' },
  'signal-1-Q03': { fig: 'four', w: 'sq', ab: true, shift: true, n: 5, eg: '±1 の方形波は図のための例' },
  'signal-1-Q07': { fig: 'four', w: 'sq', pw: true, n: 1, eg: '±1 の方形波は図のための例' },
  'signal-1-Q30': { fig: 'four', w: 'pulse', A: 2, d: 0.5, duty: true, n: 1 },
  'signal-1-Q31': { fig: 'four', w: 'tri', n: 1 },
  'signal-1-Q32': { fig: 'four', w: 'pulse', d: 0.25, s: 0.125, n: 1 },
  'signal-1-Q81': { fig: 'four', w: 'sq', s: 0.25, ab: true, shift: true, n: 1 },
  'signal-1-Q08': { ...lines5, m: 3 },
  'signal-1-Q52': lines5,
  'signal-1-Q36': { fig: 'conv', c: 'ramp', t: 0.5 },
  'signal-1-Q45': { fig: 'zp', k: 'one', a: 0.5, w: 0 },
  'signal-1-Q55': { fig: 'zp', k: 'ma', M: 3, w: 120 },
  'signal-1-Q57': { fig: 'zp', k: 'one', a: 0.8, eg: 'a ＝ 0.8 は図のための例' },
  'signal-1-Q62': { ...res9, eg: '極の位置は図のための例' },
  'signal-1-Q64': { fig: 'zp', k: 'res', r: 0.71, phi: 45, w: 45 },
  'signal-1-Q65': { fig: 'zp', k: 'res', r: 0.7, phi: 45, w: 45, eg: '極 0.70・45° は図のための例' },
  'signal-1-Q67': { fig: 'zp', k: 'pz', a: 0.8, w: 0 },
  'signal-1-Q69': { fig: 'zp', k: 'ma', M: 3, w: 30 },
  'signal-1-Q70': { fig: 'zp', k: 'ma', M: 5, w: 72, fs: 1000 },
  'signal-1-Q73': { fig: 'zp', k: 'h121', w: 90 },
  'signal-1-Q77': { ...res9, fs: 6000 },
  'signal-1-Q78': { ...res9, r: 0.8, eg: 'φ ＝ 60° は図のための例' },
  'signal-1-Q93': { fig: 'zp', k: 'diff', w: 90 },
  'signal-1-Q19': { fig: 'quant', io: 'rise' },
  'signal-1-Q20': { fig: 'quant', N: 3, eg: '振幅 1 V の正弦波は図のための例' },
  'signal-1-Q42': { fig: 'quant', N: 8, fs: 153.6 },
  'signal-1-Q54': { fig: 'quant', N: 8, rate: 8, eg: '振幅 1 V の正弦波は図のための例' },
  'signal-1-Q26': { fig: 'win', spec: true, eg: '25 点は図のための例' },
  'signal-1-Q74': { fig: 'win', eg: '残す長さは図のための例' },
  'signal-1-Q75': { fig: 'win', eg: '遮断 π／4・残す長さは図のための例' },
  'signal-1-Q17': { fig: 'interp', x: x5, t: 1.5, eg: '標本値は図のための例' },
  'signal-1-Q18': { fig: 'interp', x: x5, m: 's', t: 1.5, eg: '標本値は図のための例' },
  'signal-1-Q91': { fig: 'interp', x: [2, 6, 4], s0: true, m: '1', t: 1.25 },
  'signal-1-Q37': { fig: 'sine', o: 1, wn: 1000, w: 1000, u: 'rad/s' },
  'signal-1-Q85': { fig: 'shift', eg: '三角の形は図のための例' },
  'signal-1-Q87': { fig: 'sine', o: 1, wn: 2, w: 2, A: 3 },

  // 制御工学Ⅱ
  'control-2-Q05': { fig: 'fb', kind: 'mk', s: { k: 4, mu: 1 }, eg: `m ＝ 1・k ＝ 4・μ ＝ 1 と、${x01}` },
  'control-2-Q22': { fig: 'fb', kind: 'pole', s: { a: -0.6, b: 2 }, eg: `極の位置と、${x01}` },
  'control-2-Q50': { fig: 'fb', kind: 'mk', s: { k: 4, mu: 0 }, T: 8, eg: x01 },
  'control-2-Q26': { fig: 'fb', kind: 'pole', s: { a: -4, b: 0.8 }, pick: [['ア', -4, 0.8], ['イ', -3.6, 2.5], ['ウ', -0.8, 0.4], ['エ', 0.5, 0.8]], eg: `目盛りの値と、${x01}` },
  'control-2-Q25': { fig: 'fb', kind: 'k', a0: -2, a1: 1, s: { k1: 0, k2: 0 }, eg: `対象 x″＋x′−2x ＝ u と、${x01}` },
  'control-2-Q53': { fig: 'fb', kind: 'k', a0: 0, a1: 0, s: { k1: 6, k2: 5 }, eg: x01 },
  'control-2-Q54': { fig: 'fb', kind: 'k', a0: 4, a1: 3, s: { k1: 4, k2: 1 }, eg: x01 },
  'control-2-Q80': { fig: 'fb', kind: 'c', a0: 4, a1: 0.4, s: { k2: 0 }, T: 10, eg: x01 },
  'control-2-Q115': { fig: 'fb', kind: 'k', a0: 2, a1: -3, s: { k1: 2, k2: 7 }, r2: [0, 10, 0.5], eg: x01 },
  'control-2-Q35': lqEx,
  'control-2-Q36': lqEx,
  'control-2-Q74': { ...lqEx, eg: x01 },
  'control-2-Q76': lqOsc,
  'control-2-Q27': obs8,
  'control-2-Q28': obs8,
  'control-2-Q30': obs8,
  'control-2-Q57': obs8,
  'control-2-Q55': { ...obs8, p1: 4, p2: 5, eg: 'フィードバックの極 −2±j2 と、推定の出だし 0 は図のための例' },
  'control-2-Q23': { fig: 'lyap', sys: 'pen', eg: 'g／L ＝ 1 と、最初の角度は図のための例' },
  'control-2-Q24': { fig: 'lyap', sys: 'sp', eg: 'x<sub>1</sub>′ ＝ −x<sub>1</sub>＋x<sub>2</sub>、x<sub>2</sub>′ ＝ −x<sub>1</sub>−x<sub>2</sub> は図のための例' },
  'control-2-Q51': { fig: 'lyap', sys: 'sp', eg: '最初の状態は図のための例' },
  'control-2-Q99': { fig: 'lyap', sys: 'pen', eg: 'g／L ＝ 1 と、最初の角度は図のための例' },
  'control-2-Q100': { fig: 'lyap', sys: 'cub', eg: '最初の状態は図のための例' },
  'control-2-Q60': { fig: 'dp' },
  'control-2-Q33': { fig: 'dp', eg: '道と費用は図のための例' },

  // 1陸技
  'rikugi1-b-Q41': { ...wv, l: 0.1 },
  'rikugi1-b-Q42': wv,
  'rikugi1-b-Q43': wv,
  'rikugi1-b-Q44': wv,
  'rikugi1-b-Q45': wv,
  'rikugi1-b-Q51': { fig: 'wave', v: 90, z0: 50, g: 1 / 9, gs: 1 / 36, l: 0.5 },
  'rikugi1-b-Q53': qw,
  'rikugi1-b-Q81': ray,
  'rikugi1-b-Q82': ray,
  'rikugi1-b-Q84': ray,
  'rikugi1-b-Q85': { fig: 'ray' },
  'rikugi1-a-Q04': { fig: 'iq', M: 16, eg: '雑音の点は図のための例' },
  'rikugi1-a-Q47': { fig: 'iq', M: 64, eg: '雑音の点は図のための例' },
  'rikugi1-a-Q61': { fig: 'iq', M: 16, n: 0.4, eg: '雑音の点は図のための例' },
  'rikugi1-a-Q42': { fig: 'am', m: 0.5, eg: 'm ＝ 50 % は図のための例' },
  'rikugi1-a-Q43': { fig: 'am', m: 0.5, eg: 'm ＝ 50 % は図のための例' },
  'rikugi1-a-Q44': { fig: 'am', m: 0.5 },
  'rikugi1-a-Q45': { fig: 'am', m: 1 },
  'rikugi1-a-Q63': { fig: 'am', m: 0.5, db: true },
  'rikugi1-a-Q86': dsl,
  'rikugi1-a-Q87': dsl,
  'rikugi1-a-Q88': dsl,
  'rikugi1-a-Q89': dsl,
  'rikugi1-a-Q90': { fig: 'dsl', noise: true, eg: '入力 1.20 V・雑音の振幅 0.6 V・E<sub>r</sub> ＝ 1 V は図のための例' },
  'rikugi1-kiso-Q20': dsl,
  'rikugi1-a-Q27': gi,
  'rikugi1-a-Q28': { ...gi, D: 180 },
  'rikugi1-a-Q29': { ...gi, D: 180 },
  'rikugi1-a-Q46': { fig: 'echo', eg: 'r ＝ 0.50・t<sub>d</sub> ＝ 2 μs・θ ＝ 0 は図のための例' },
  'rikugi1-a-Q14': { fig: 'zp', k: 'ma', M: 3, w: 120 },
  'rikugi1-a-Q15': lines5,
  'rikugi1-a-Q17': { ...sampEg, fm: 6, eg: '標本化 10 kHz（f<sub>O</sub> ＝ 5 kHz）・最高 6 kHz・波 7 kHz は図のための例' },
};
