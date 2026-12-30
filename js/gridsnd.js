// 動く系統の効果音（1.71.0）：発電機のうなり・遮断器・放電・雷・風・町の灯り。音は Web Audio で作り、ファイルは同梱しない
// 読み込むのは設定の値（sound.js）だけ（ほかの部品は gridui.js の init から受け取る）。マナーモードで鳴らさない設定は app.js の openAudio（ambient）
// 音の大きさは 0〜1。最後に 1 つの出口（master）でまとめ、重なっても割れないように抑える

import { seGain, sndMode, SND_MODES, useSound } from './sound.js';
export { sndMode, SND_MODES };

// うなりの高さ：聞こえるのは、鉄心の磁気のひずみや磁石の引き合いによる、周波数の 2 倍（100 Hz・120 Hz）とその倍数
// 周波数のずれは ±数 % で耳ではわかりにくいので、HUM_K 倍に広げて鳴らす（ⓘ に書く）
export const HUM_K = 3;
export const humHz = (f0, x = 0) => Math.max(5, f0 + HUM_K * Math.max(-3, Math.min(3, x || 0)));
// 倍音の強さ（番号＝周波数の何倍か）。iPhone のスピーカーは 200 Hz より下が小さいので、4・6・8 倍を多めに
const HUM_PART = [0, 0.03, 0.6, 0.02, 0.5, 0.02, 0.32, 0, 0.18, 0, 0.08];

// 事故が起きたときに重ねる音。止まった設備（downUntil・c1Until が事故の時刻より後）があれば、遮断器が切れている
const THUNDER = ['lightning', 'backFlash'];
const ARC = ['salt', 'gallop', 'arc', 'catenary', 'arcBack', 'cbFail', 'swing'];
export function incidentCues(inc, target) {
  const out = [];
  if (THUNDER.includes(inc.key)) out.push('thunder');
  else if (ARC.includes(inc.key)) out.push('arc');
  if (target && (target.downUntil > inc.at || target.c1Until > inc.at)) out.push('breaker');
  if (inc.key === 'genTrip' || inc.key === 'genShort') out.push('sag');
  return out;
}
export const eventCues = (key) => (key === 'typhoon' || key === 'snowstorm' ? ['wind'] : []);

// ---- 音の部品：ac（AudioContext・OfflineAudioContext）の時刻 t から、out へ鳴らす。戻り値は長さ（秒） ----
const noiseOf = new WeakMap();
function noise(ac) {
  let b = noiseOf.get(ac);
  if (!b) {
    b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseOf.set(ac, b);
  }
  return b;
}
// 立ち上がり a 秒・そのあと d 秒で消える音量。lin：まっすぐ上下（風のように、ゆっくり変わる音）
function env(ac, t, peak, a, d, lin = false) {
  const g = ac.createGain();
  if (lin) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.linearRampToValueAtTime(0, t + a + d);
    return g;
  }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  return g;
}
function hiss(ac, out, t, { type = 'bandpass', f, f2 = f, q = 0.8, peak, a = 0.002, d, lin = false }) {
  const s = ac.createBufferSource();
  s.buffer = noise(ac);
  s.loop = true;
  const bf = ac.createBiquadFilter();
  bf.type = type;
  bf.Q.value = q;
  bf.frequency.setValueAtTime(f, t);
  if (f2 !== f) bf.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  s.connect(bf).connect(env(ac, t, peak, a, d, lin)).connect(out);
  s.start(t, Math.random());
  s.stop(t + a + d + 0.02);
  return s;
}
function tone(ac, out, t, { f, f2 = f, peak, a = 0.002, d, type = 'sine' }) {
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2 !== f) o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  o.connect(env(ac, t, peak, a, d)).connect(out);
  o.start(t);
  o.stop(t + a + d + 0.02);
}
// うなりの音源。少しだけ高い弱い音を重ねて、ゆっくりした揺れを付ける（同じ強さだと、打ち消し合って途中で消える）
const waveOf = new WeakMap();
const HUM_PAIR = [[0, 1], [5, 0.3]]; // [セント, 強さ]
function humOscs(ac, to) {
  let w = waveOf.get(ac);
  if (!w) waveOf.set(ac, (w = ac.createPeriodicWave(new Float32Array(HUM_PART.length), new Float32Array(HUM_PART))));
  return HUM_PAIR.map(([cents, k]) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.setPeriodicWave(w);
    o.detune.value = cents;
    g.gain.value = k;
    o.connect(g).connect(to);
    return o;
  });
}
// うなりを時刻ごとの高さ [[秒, Hz], …] で動かして、終わりに消す
function humRun(ac, out, t, pts, peak, fade = 0.5) {
  const end = pts[pts.length - 1][0];
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.12);
  g.gain.setValueAtTime(peak, t + Math.max(0.12, end - fade));
  g.gain.exponentialRampToValueAtTime(0.0001, t + end);
  g.connect(out);
  for (const o of humOscs(ac, g)) {
    o.frequency.setValueAtTime(Math.max(5, pts[0][1]), t);
    for (const [s, f] of pts.slice(1)) o.frequency.exponentialRampToValueAtTime(Math.max(5, f), t + s);
    o.start(t);
    o.stop(t + end + 0.02);
  }
  return end;
}
export const CUES = {
  // 遮断器が切れる：接点が離れる音 → 鉄の響き → 消弧の空気やガスが抜ける音
  breaker(ac, out, t) {
    hiss(ac, out, t, { f: 2600, peak: 4.5, d: 0.09 });
    tone(ac, out, t, { f: 260, f2: 110, peak: 1.6, d: 0.25 });
    for (const [f, p, d] of [[430, 0.6, 0.34], [1130, 0.4, 0.28], [1790, 0.24, 0.2]]) tone(ac, out, t, { f, peak: p, d });
    hiss(ac, out, t + 0.02, { f: 1900, f2: 650, q: 0.6, peak: 2.6, a: 0.03, d: 0.8 });
    return 0.8;
  },
  // 遮断器を入れる（工事が終わって線がつながった）：短く 2 つ
  close(ac, out, t) {
    hiss(ac, out, t, { f: 1700, peak: 1, d: 0.04 });
    hiss(ac, out, t + 0.07, { f: 2300, peak: 1.6, d: 0.06 });
    tone(ac, out, t + 0.07, { f: 300, f2: 150, peak: 0.6, d: 0.16 });
    return 0.25;
  },
  // 放電（がいしの表面・線と線の間）：1 秒に 100 回強くなる、ジジッという音
  arc(ac, out, t) {
    const g = ac.createGain(), am = ac.createGain(), lfo = ac.createOscillator();
    g.gain.value = 0.5;
    am.gain.value = 0.5;
    lfo.type = 'square';
    lfo.frequency.value = 100;
    lfo.connect(am).connect(g.gain);
    g.connect(out);
    lfo.start(t);
    lfo.stop(t + 0.7);
    hiss(ac, g, t, { f: 3000, q: 0.7, peak: 2.4, a: 0.01, d: 0.35 });
    hiss(ac, g, t + 0.2, { f: 2400, q: 0.7, peak: 1.8, a: 0.01, d: 0.45 });
    return 0.65;
  },
  // 雷：近くに落ちた高い音 → 低く長い音
  thunder(ac, out, t) {
    for (const [d, p] of [[0, 1], [0.06, 0.6], [0.13, 0.8]]) hiss(ac, out, t + d, { type: 'highpass', f: 900, peak: p * 1.1, d: 0.22 });
    for (const [d, p, len] of [[0.08, 3.4, 1.5], [0.6, 2.2, 1.6], [1.2, 1.4, 2]]) hiss(ac, out, t + d, { type: 'lowpass', f: 900, f2: 160, q: 0.5, peak: p, a: 0.05, d: len });
    return 3.3;
  },
  // 風（台風・大雪）
  wind(ac, out, t) {
    hiss(ac, out, t, { f: 420, f2: 900, q: 2.2, peak: 1.8, a: 1, d: 1.3, lin: true });
    hiss(ac, out, t + 1.2, { f: 850, f2: 360, q: 2.2, peak: 2, a: 0.9, d: 1.4, lin: true });
    return 3.5;
  },
  // 町に灯りがともる：delays（秒）ごとに 1 つ。だんだん高く
  lights(ac, out, t, { delays = [0, 0.16, 0.32, 0.48, 0.64] } = {}) {
    const N = [523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5];
    const ds = delays.slice(0, N.length);
    ds.forEach((d, i) => {
      hiss(ac, out, t + d, { f: 3200, peak: 0.12, d: 0.012 }); // スイッチ
      tone(ac, out, t + d + 0.015, { f: N[i], peak: 0.26, a: 0.012, d: 0.6 });
      tone(ac, out, t + d + 0.015, { f: N[i] * 2, peak: 0.07, a: 0.012, d: 0.3 });
    });
    return (ds[ds.length - 1] || 0) + 0.7;
  },
  // 工事が始まる：金づちで 3 回
  build(ac, out, t) {
    [[0, 1], [0.17, 0.8], [0.34, 1.15]].forEach(([d, k]) => {
      hiss(ac, out, t + d, { f: 2400, q: 1.2, peak: 1.1, d: 0.04 });
      tone(ac, out, t + d, { f: 1480 * k, peak: 0.26, d: 0.2 });
      tone(ac, out, t + d, { f: 2310 * k, peak: 0.12, d: 0.14 });
      tone(ac, out, t + d, { f: 330, f2: 190, peak: 0.4, d: 0.09 });
    });
    return 0.6;
  },
  // 申し込みを受けた・お金が動いた
  coin(ac, out, t) {
    for (const [d, f] of [[0, 2093], [0.07, 2637]]) {
      tone(ac, out, t + d, { f, peak: 0.24, d: 0.4 });
      tone(ac, out, t + d, { f: f * 2.4, peak: 0.07, d: 0.18 });
    }
    return 0.5;
  },
  // 運転のしかたを変えた：レバーを倒す
  lever(ac, out, t) {
    hiss(ac, out, t, { f: 1300, q: 1.5, peak: 0.7, d: 0.03 });
    hiss(ac, out, t + 0.09, { f: 1900, q: 1.5, peak: 1.3, d: 0.05 });
    tone(ac, out, t + 0.09, { f: 520, f2: 340, peak: 0.3, d: 0.09 });
    return 0.2;
  },
  // 路面電車の鐘：チンチン
  bell(ac, out, t) {
    for (const d of [0, 0.24]) for (const [f, p, s] of [[1760, 0.3, 0.7], [4410, 0.12, 0.35], [2650, 0.1, 0.5]]) tone(ac, out, t + d, { f, peak: p, d: s });
    return 1;
  },
  // 花火：上がる音 → 開く音
  firework(ac, out, t) {
    tone(ac, out, t, { f: 700, f2: 1500, peak: 0.07, a: 0.1, d: 0.7 });
    hiss(ac, out, t + 0.95, { type: 'lowpass', f: 700, f2: 120, q: 0.5, peak: 2.6, a: 0.004, d: 0.9 });
    for (let i = 0; i < 9; i++) hiss(ac, out, t + 1.15 + i * 0.075 + (i % 3) * 0.02, { type: 'highpass', f: 3500, peak: 0.35 - i * 0.03, d: 0.05 });
    return 2.2;
  },
  // 発電機が回りはじめて、決まった周波数で落ち着く
  spinUp: (ac, out, t, { f0 = 50 } = {}) => humRun(ac, out, t, [[0, f0 * 0.25], [1.3, f0], [2.1, f0]], 0.2),
  // 全域停電：回転が落ちて止まる
  spinDown: (ac, out, t, { f0 = 50 } = {}) => humRun(ac, out, t, [[0, f0], [0.3, f0 * 0.94], [2.4, f0 * 0.16]], 0.26, 1.2),
  // 発電機が 1 台抜けて、うなりが低くなり、少し戻る
  sag: (ac, out, t, { f0 = 50, x = -0.7 } = {}) => humRun(ac, out, t, [[0, f0], [0.35, f0], [1.3, humHz(f0, x)], [2, humHz(f0, x * 0.6)], [2.6, humHz(f0, x * 0.6)]], 0.2),
};

// ---- 鳴らす ----
let P = null; // { S, openAudio, playNotes }
let out = null; // { ac, node }
const lastAt = {};
let humQuietUntil = 0; // 効果音のうなり（回りはじめ・停止・低下）が鳴っている間は、鳴り続けるうなりを休む
const mode = () => sndMode(P?.S.settings);
export const sndOn = () => mode() !== 'off';
const hidden = () => typeof document !== 'undefined' && document.hidden;
export function initSnd(api) {
  P = api;
  // iPhone では、画面を押したときでないと音の準備ができない。演出の音は時間がたってから鳴るので、先に準備しておく
  document.addEventListener('click', () => sndOn() && P.openAudio(), true);
  document.addEventListener('visibilitychange', () => hidden() && (stopHum(0.05), stopAmb(0.05)));
  useSound({
    trySound, stopHum, stopSe: () => (stopHum(0.1), stopAmb(0.1)),
    applyVol: () => out && ready(), // 鳴っているうなりの大きさも、すぐ変える
    beep: () => P.playNotes([[880, 0], [1318.5, 0.08]], P.openAudio()), // 音量を変えたとき、どのテーマでも鳴らす
  });
}
export function master(ac, dest = ac.destination) {
  const g = ac.createGain(), c = ac.createDynamicsCompressor();
  g.gain.value = 0.5;
  c.threshold.value = -14;
  c.ratio.value = 6;
  c.attack.value = 0.002;
  g.connect(c).connect(dest);
  return g;
}
// 準備ができていない（まだ画面を押していない・着信などで止められた）ときは鳴らさない。たまって後から一度に鳴るのを防ぐ
function ready() {
  if (!sndOn() || hidden()) return null;
  const ac = P.openAudio();
  if (!ac || ac.state !== 'running') return null;
  if (out?.ac !== ac) out = { ac, node: master(ac) };
  const v = 0.5 * seGain(P.S.settings);
  if (out.v !== v) out.node.gain.value = out.v = v; // 効果音の大きさ（設定）
  return out;
}
const HUM_CUES = ['spinUp', 'spinDown', 'sag'];
// 効果音を 1 つ。同じ音は gap ミリ秒あける（早送りで続けて起きても、うるさくしない）
export function cue(name, opt = {}, { delay = 0, gap = 1500 } = {}) {
  const now = Date.now();
  if (now - (lastAt[name] || 0) < gap) return false;
  try {
    const o = ready();
    if (!o) return false;
    lastAt[name] = now;
    const len = CUES[name](o.ac, o.node, o.ac.currentTime + 0.02 + delay, opt);
    if (HUM_CUES.includes(name)) {
      humQuietUntil = now + (delay + len) * 1000;
      stopHum(0.15, 'grid');
    }
    return true;
  } catch {
    return false; // 音が出せなくても続ける
  }
}
// いくつかの音を、少しずつずらして
export function cues(names, opt = {}) {
  let d = 0;
  for (const n of names) {
    cue(n, opt, { delay: d });
    d += n === 'thunder' ? 0.3 : n === 'arc' ? 0.35 : 0.2;
  }
}
// 設定の画面で、試しに聞く。押した直後は音の準備が終わっていないことがあるので、待ってから鳴らす
export async function trySound(name, opt = {}) {
  if (!sndOn()) return false;
  try {
    const ac = P.openAudio();
    if (ac && ac.state !== 'running') await Promise.race([ac.resume(), new Promise((r) => setTimeout(r, 800))]);
  } catch {
    return false;
  }
  return cue(name, opt, { gap: 300 });
}
// 今までの短い音（建設・警告・時代が進んだときなど）
export function chime(notes) {
  const o = ready();
  if (o) P.playNotes(notes, o.ac);
}

// ---- 鳴り続けるうなり。持ち主は 1 つ：事故の瞬間の再現（replay）が使っている間は、系統（grid）のほうは鳴らさない ----
let H = null; // { ac, g, os, who, vol, f }
export function stopHum(fade = 0.4, who = null) {
  if (!H || (who && H.who !== who)) return;
  const { ac, g, os } = H;
  H = null;
  try {
    const t = ac.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, fade / 3);
    os.forEach((o) => o.stop(t + fade + 0.1));
  } catch {
    /* もう止まっている */
  }
}
export function setHum(who, f, vol, glide = 0.25) {
  if (H && H.who === 'replay' && who !== 'replay') return;
  const o = ready();
  if (!o || !(f > 0) || !(vol > 0)) return stopHum(0.4, who);
  try {
    if (H && (H.ac !== o.ac || H.who !== who)) stopHum(0.2);
    const t = o.ac.currentTime;
    if (!H) {
      const g = o.ac.createGain();
      g.gain.setValueAtTime(0, t);
      g.connect(o.node);
      const os = humOscs(o.ac, g);
      os.forEach((x) => {
        x.frequency.setValueAtTime(f, t);
        x.start(t);
      });
      H = { ac: o.ac, g, os, who };
    }
    if (H.vol !== vol) H.g.gain.setTargetAtTime((H.vol = vol), t, 0.25);
    if (Math.abs(f - (H.f ?? 0)) > 0.01) H.os.forEach((x) => x.frequency.setTargetAtTime((H.f = f), t, glide));
  } catch {
    H = null;
  }
}
// 1 秒ごとに呼ぶ：系統の画面を開いていて、交流の網が動いている間だけ鳴らす
export const HUM_VOL = 0.09;
export function gridHum(g, open) {
  const f0 = g?.last?.hz || g?.hz;
  const on = open && mode() === 'all' && !hidden() && Date.now() > humQuietUntil && f0 && g.last?.served > 0 && !Object.values(g.black || {}).some((u) => u > g.t);
  if (on) setHum('grid', humHz(f0, g.last.x), HUM_VOL, 0.4);
  else stopHum(0.5, 'grid');
}
export const humState = () => (H ? { who: H.who, f: H.f, vol: H.vol } : null);

// ---- まわりの音（1.74.0）：「町を見る」の雨・風・虫・祭り、「発電所を見る」の水・蒸気・風車など。8 秒分を一度だけ書き出して繰り返す ----
// town：{ weather, season, h, matsuri, fireworks }、plant：{ type, run }。発電所を開いているときは発電所の音
export function ambOf({ town = null, plant = null } = {}) {
  if (plant) {
    if (!plant.run) return null;
    if (['ror', 'pond', 'dam', 'pumped'].includes(plant.type)) return 'water';
    return plant.type === 'geo' ? 'steam' : plant.type === 'nuclear' ? 'pumps' : 'boiler';
  }
  if (!town) return null;
  if (town.weather === 'storm') return 'storm';
  if (town.weather === 'rain') return 'rain';
  if (town.weather === 'snow') return 'snow';
  if (town.matsuri && town.h >= 16) return 'taiko';
  if (town.season === 1 && town.h >= 6 && town.h < 18) return 'cicada';
  if (town.season === 2 && (town.h >= 18 || town.h < 5)) return 'cricket';
  return null;
}
let plantSeen = null; // いま「発電所を見る」で開いている発電所
export const seePlant = (id) => (plantSeen = id);
export const seenPlant = () => plantSeen;
const AMB_SEC = 8, AMB_TAIL = 1, AMB_RATE = 24000;
// 鳴り続ける雑音：速さの違うゆっくりした波で強さを変える（繰り返しがつながるように、8 秒でちょうど n 回）
function bed(ac, out, { type = 'bandpass', f, q = 0.6, v, n = 3, depth = 0.25 }) {
  const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain();
  s.buffer = noise(ac);
  s.loop = true;
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  g.gain.value = v;
  l.frequency.value = n / AMB_SEC;
  lg.gain.value = v * depth;
  l.connect(lg).connect(g.gain);
  s.connect(b).connect(g).connect(out);
  l.start(0);
  s.start(0, 0);
}
function drone(ac, out, f, v, type = 'sine') {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.value = Math.round(f * AMB_SEC) / AMB_SEC; // 8 秒でちょうど割り切れる高さ
  g.gain.value = v;
  o.connect(g).connect(out);
  o.start(0);
}
export const AMBS = {
  rain(ac, out) {
    bed(ac, out, { type: 'highpass', f: 1800, v: 0.1, n: 2, depth: 0.2 });
    bed(ac, out, { f: 700, v: 0.12, n: 3 });
    for (let i = 0; i < 60; i++) tone(ac, out, (i * 0.618 * AMB_SEC) % AMB_SEC, { f: 1400 + ((i * 377) % 1700), f2: 900, peak: 0.02 + (i % 4) * 0.008, d: 0.05 });
  },
  storm(ac, out) {
    AMBS.rain(ac, out);
    bed(ac, out, { f: 420, q: 1.6, v: 0.5, n: 1, depth: 0.7 });
    bed(ac, out, { f: 800, q: 2.5, v: 0.22, n: 2, depth: 0.8 });
  },
  snow: (ac, out) => bed(ac, out, { f: 480, q: 1.8, v: 0.28, n: 1, depth: 0.7 }),
  // セミ：高い音が、ミーンと強くなって弱くなる
  cicada(ac, out) {
    bed(ac, out, { f: 4600, q: 9, v: 0.16, n: 4, depth: 0.75 });
    bed(ac, out, { f: 5700, q: 12, v: 0.12, n: 8, depth: 0.5 });
  },
  // 秋の虫：リーンリーン
  cricket(ac, out) {
    for (let k = 0; k < 5; k++) for (let i = 0; i < 13; i++) tone(ac, out, k * 1.6 + i * 0.075, { f: 4180, peak: 0.06 * Math.sin((Math.PI * (i + 1)) / 14), a: 0.012, d: 0.06 });
    for (let k = 0; k < 4; k++) for (let i = 0; i < 8; i++) tone(ac, out, 0.9 + k * 2 + i * 0.05, { f: 5150, peak: 0.022, a: 0.008, d: 0.035 });
  },
  // 祭りの太鼓：4 拍 × 4
  taiko(ac, out) {
    const don = (t, v) => (tone(ac, out, t, { f: 150, f2: 70, peak: v, d: 0.45 }), hiss(ac, out, t, { f: 500, peak: v, d: 0.05 }));
    const ka = (t) => hiss(ac, out, t, { f: 1700, q: 3, peak: 0.6, d: 0.035 });
    for (let b = 0; b < 4; b++) {
      const t = b * 2;
      don(t, 0.8), don(t + 0.5, 0.6), don(t + 0.75, 0.45), don(t + 1, 0.8), ka(t + 1.5), ka(t + (b % 2 ? 1.625 : 1.75));
      if (b % 2) ka(t + 1.75);
    }
  },
  // 水力：水車と放水
  water(ac, out) {
    bed(ac, out, { type: 'lowpass', f: 600, v: 0.32, n: 3, depth: 0.15 });
    bed(ac, out, { f: 1500, q: 0.5, v: 0.12, n: 5, depth: 0.3 });
    drone(ac, out, 200, 0.02), drone(ac, out, 100, 0.03);
  },
  // 火力：送風機とボイラ
  boiler(ac, out) {
    bed(ac, out, { type: 'lowpass', f: 420, v: 0.4, n: 2, depth: 0.12 });
    bed(ac, out, { f: 1100, q: 0.7, v: 0.06, n: 5, depth: 0.2 });
    drone(ac, out, 200, 0.03), drone(ac, out, 300, 0.012), drone(ac, out, 100, 0.04);
  },
  // 原子力：ポンプと蒸気タービン
  pumps(ac, out) {
    bed(ac, out, { type: 'lowpass', f: 300, v: 0.35, n: 1, depth: 0.08 });
    drone(ac, out, 200, 0.045), drone(ac, out, 100, 0.05), drone(ac, out, 400, 0.012), drone(ac, out, 150, 0.03);
  },
  // 地熱：噴き出す蒸気
  steam(ac, out) {
    bed(ac, out, { type: 'highpass', f: 2600, v: 0.07, n: 3, depth: 0.25 });
    bed(ac, out, { f: 900, q: 0.5, v: 0.16, n: 2, depth: 0.2 });
    drone(ac, out, 100, 0.03);
  },
};
export async function renderAmb(name) {
  const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const ac = new OAC(1, (AMB_SEC + AMB_TAIL) * AMB_RATE, AMB_RATE);
  AMBS[name](ac, ac.destination);
  const x = (await ac.startRendering()).getChannelData(0);
  const n = AMB_SEC * AMB_RATE, m = AMB_TAIL * AMB_RATE;
  const b = new OAC(1, 1, AMB_RATE).createBuffer(1, n, AMB_RATE), y = b.getChannelData(0);
  y.set(x.subarray(0, n));
  // 終わりの 1 秒を、頭の 1 秒へなめらかに混ぜる（雑音は強さが変わらないように、2 乗の和を 1 に）
  for (let i = 0; i < m; i++) { const k = i / m; y[i] = y[i] * Math.sqrt(k) + x[n + i] * Math.sqrt(1 - k); }
  return b;
}
const ambBuf = new Map();
let W = null; // { name, ac, src, g }
let ambMaking = false;
export const AMB_VOL = 0.55;
export function stopAmb(fade = 0.6) {
  if (!W) return;
  const { ac, src, g } = W;
  W = null;
  try {
    g.gain.cancelScheduledValues(ac.currentTime);
    g.gain.setTargetAtTime(0, ac.currentTime, fade / 4);
    src.stop(ac.currentTime + fade + 0.1);
  } catch {
    /* もう止まっている */
  }
}
// 1 秒ごとに呼ぶ
export async function setAmb(name) {
  if (!name || !AMBS[name]) return stopAmb();
  const o = ready();
  if (!o) return stopAmb();
  if (W?.name === name && W.ac === o.ac) return;
  if (!ambBuf.has(name)) {
    if (ambMaking) return;
    ambMaking = true;
    try {
      ambBuf.set(name, await renderAmb(name));
    } catch {
      ambBuf.set(name, null);
    } finally {
      ambMaking = false;
    }
    return; // 次の 1 秒で、まだ同じ場面なら鳴らす
  }
  const b = ambBuf.get(name);
  stopAmb();
  if (!b) return;
  const src = o.ac.createBufferSource(), g = o.ac.createGain(), t = o.ac.currentTime;
  src.buffer = b;
  src.loop = true;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(AMB_VOL, t + 0.8);
  src.connect(g).connect(o.node);
  src.start();
  W = { name, ac: o.ac, src, g };
}
export const ambState = () => W?.name || null;

// したこと（gridfx.js の act）ごとの音。ない種類は今までの短い音
export function actCue(kind) {
  if (/^(build|circuit$|lineOpt$|subOpt$|hvdcOpt$|up$|up500$|rewire$|cb$|hzConv$|dualHz$|ctrlStage$|plantMod$)/.test(kind)) return 'build';
  if (/^(accept|sell|loan)$/.test(kind)) return 'coin';
  if (/^(plantGov|idle|priority|dispatch|hydroCo|gammaAuto|restrict)$/.test(kind)) return 'lever';
  return kind === 'reclose' ? 'close' : null;
}
