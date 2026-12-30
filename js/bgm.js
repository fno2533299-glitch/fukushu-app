// BGM（1.75.0）：曲はすべてこのアプリのために作ったもの（音の並びをここに書き、Web Audio で音にする。音のファイルは同梱しない）
// 流し方：1 曲を裏で一度だけ書き出して（OfflineAudioContext）、切れ目なく繰り返す。流している間の計算はほとんどない
// 設定の値は sound.js（bgm・bgmVol・bgmTune）。マナーモードで鳴らさず、ほかのアプリの音楽を止めない設定は app.js の openAudio（ambient）
import { bgmMode, bgmTuneOf, useSound, bgmGain } from './sound.js';

// ---- 曲：16 小節。lead は小節ごとに「|」で区切り、「音:拍」（拍を省くと 1）。r は休み。chords は小節ごと ----
export const TUNES = {
  meiji: {
    name: 'ガス灯の街', bpm: 84, beats: 3, inst: ['box', 'flute'], acc: 'waltz', accInst: 'reed',
    chords: 'G G D D C G Am D G Em C D C G D G',
    lead: 'D5 B4 G4|A4:.5 B4:.5 D5:2|A4 D5 E5|D5:3|E5 G5 E5|D5 B4 D5|E5 D5:.5 B4:.5 A4|A4:2 r|G4 B4 D5|E5:2 D5|G5 E5 D5|D5 A4:2|E5:1.5 D5:.5 E5|G5 D5 B4|A4 B4:.5 A4:.5 D4|G4:3',
  },
  taisho: {
    name: '路面電車の通り', bpm: 104, beats: 4, inst: ['clar', 'box'], acc: 'oompah', accInst: 'pluck', drums: 'brush',
    chords: 'F D7 G7 C7 F D7 G7 C7 Bb Bbm F D7 G7 C7 F C7',
    lead: 'C5:.5 A4:.5 C5 D5:.5 C5:.5 A4|F#4:.5 A4:.5 D5 C5:.5 A4:.5 F#4|G4:.5 B4:.5 D5 F5 E5:.5 D5:.5|E5:2 r C5|C5:.5 A4:.5 C5 F5:.5 E5:.5 D5|C5:.5 A4:.5 F#4 A4 C5|B4 D5:.5 B4:.5 G4 F4|E4 G4 C5:2|D5:1.5 F5:.5 D5 Bb4|Db5:1.5 F5:.5 Db5 Bb4|C5 A4 F4 A4|C5:1.5 A4:.5 F#4:2|B4:.5 D5:.5 F5 D5 B4|Bb4 G4 E4 G4|F4 A4:.5 C5:.5 F5:2|E5 C5 Bb4 G4',
  },
  showa: {
    name: '峡谷のダム', bpm: 72, beats: 4, inst: ['flute', 'reed'], acc: 'harp', accInst: 'pluck', pad: true,
    chords: 'Am Am F E7 Am Dm E7 Am F G C Am Dm Am E7 Am',
    lead: 'A4:1.5 B4:.5 C5:2|E5:2 C5 B4|A4 C5 F5:2|E5:3 r|E5:1.5 F5:.5 E5 C5|D5 F5 A5:2|B4 C5 B4 G#4|A4:4|C5:1.5 A4:.5 C5 F5|D5:1.5 B4:.5 D5 G5|E5:2 G5 E5|C5 B4 A4:2|F5:1.5 E5:.5 D5 F5|E5:1.5 C5:.5 A4:2|B4 E5 D5 B4|A4:3 r',
  },
  sengo: {
    name: '復興の朝', bpm: 96, beats: 4, inst: ['reed', 'clar'], acc: 'march', accInst: 'pluck', drums: 'march',
    chords: 'D A Bm F#m G D Em A G A F#m Bm Em A D D',
    lead: 'F#4 A4 D5:1.5 E5:.5|C#5 E5 A4:2|B4 D5 F#5:1.5 E5:.5|C#5:3 A4|B4:1.5 D5:.5 G5 F#5:.5 E5:.5|F#5:2 D5 A4|G4 B4 E5 D5|C#5:1.5 B4:.5 A4:2|D5 G5 F#5 D5|E5:1.5 F#5:.5 E5 C#5|A4 C#5 F#5:1.5 E5:.5|D5:3 r|E5 G5 F#5:.5 E5:.5 B4|C#5 E5 D5:.5 C#5:.5 A4|D5:1.5 A4:.5 F#4 A4|D5:3 r',
  },
  seicho: {
    name: '鉄塔と団地', bpm: 122, beats: 4, inst: ['flute', 'ep'], acc: 'bossa', accInst: 'ep', drums: 'bossa',
    chords: 'Cmaj7 Cmaj7 Dm7 G7 Em7 A7 Dm7 G7 Fmaj7 Fm6 Em7 A7 Dm7 G7 Cmaj7 G7',
    lead: 'E5:1.5 G5:1.5 B5|A5:.5 G5:1.5 E5:2|F5:1.5 A5:1.5 C6|B5:.5 A5:.5 F5 D5:2|G5:1.5 E5:1.5 D5|C#5:1.5 E5:1.5 G5|F5:1.5 E5:.5 D5 A4|B4:1.5 D5:.5 F5:2|A5:1.5 G5:.5 F5 E5|Ab5:1.5 G5:.5 F5 D5|G5:2 E5 D5|C#5 E5 G5 Bb5|A5:1.5 F5:1.5 D5|B4 D5 F5 E5:.5 D5:.5|E5:3 r|r:2 D5 F5',
  },
  gendai: {
    name: '夜の指令所', bpm: 76, beats: 4, inst: ['ep', 'box'], acc: 'slow', accInst: 'ep', pad: true, drums: 'lofi',
    chords: 'Abmaj7 Gm7 Cm7 Bb Abmaj7 Gm7 Fm7 Bb7 Abmaj7 Bb Gm7 Cm7 Fm7 Gm7 Abmaj7 Bb7',
    lead: 'r G5:.5 Eb5:.5 C5:2|r F5:.5 D5:.5 Bb4:2|Eb5:1.5 D5:.5 C5 G4|D5:3 r|r C5:.5 Eb5:.5 G5:2|F5:1.5 D5:.5 Bb4:2|Ab4 C5 Eb5 F5|D5:3 r|G5:1.5 Eb5:.5 C5 Eb5|F5:1.5 D5:.5 Bb4 D5|D5:1.5 F5:.5 Bb5:2|G5 Eb5 C5:2|r Ab5:.5 G5:.5 F5 C5|r G5:.5 F5:.5 D5 Bb4|C5 Eb5 G5 Eb5|F5:2 D5 r',
  },
  desk: {
    name: '机の灯り', bpm: 66, beats: 4, inst: ['ep', 'flute'], acc: 'slow', accInst: 'pluck', pad: true, quiet: true,
    chords: 'Fmaj7 Am7 Bbmaj7 C Dm7 Am7 Gm7 C Fmaj7 Am7 Bbmaj7 C Dm7 Am7 Gm7 C',
    lead: 'A4:2 C5:2|E5:3 r|D5:2 A4:2|G4:3 r|F4 A4 C5:2|E5:2 C5:2|Bb4:2 D5:2|C5:3 r|C5:2 E5:2|G5:3 r|F5:2 D5:2|E5:3 r|D5 F5 A5:2|G5:2 E5:2|F5 D5 Bb4:2|G4:3 r',
  },
};
// 時代（1〜7）ごとの曲。明治前期と明治後期は同じ
export const ERA_TUNE = ['meiji', 'meiji', 'taisho', 'showa', 'sengo', 'seicho', 'gendai'];
export const tuneForEra = (era) => ERA_TUNE[Math.max(1, Math.min(7, era || 1)) - 1];

// ---- 音の名前・和音 ----
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const acc = (s) => (s === '#' ? 1 : s === 'b' ? -1 : 0);
export function midiOf(n) {
  const m = /^([A-G])([#b]?)(\d)$/.exec(n);
  if (!m) throw new Error(`音の名前：${n}`);
  return 12 * (+m[3] + 1) + PC[m[1]] + acc(m[2]);
}
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], m6: [0, 3, 7, 9] };
export function chordOf(s) {
  const m = /^([A-G])([#b]?)(m7|maj7|m6|m|7|)$/.exec(s);
  if (!m) throw new Error(`和音：${s}`);
  const root = (PC[m[1]] + acc(m[2]) + 12) % 12;
  return { root, pcs: QUAL[m[3]].map((i) => (root + i) % 12) };
}
export const parseLead = (s) => s.split('|').map((bar) => bar.trim().split(/\s+/).map((t) => {
  const [n, d] = t.split(':');
  return { m: n === 'r' ? null : midiOf(n), d: d ? +d : 1 };
}));
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
// 和音を、真ん中の高さの近くに並べる（前の和音から大きく飛ばない）
const voice = (pcs, center) => pcs.map((pc) => { const b = center - 6; return b + ((pc - (b % 12) + 12) % 12); }).sort((a, b) => a - b);
const bassOf = (root) => 36 + ((root - 4 + 12) % 12) + 4; // E2〜D#3

// ---- 曲を音の列にする：[時刻（拍）, 長さ（拍）, 音, 楽器, 強さ, 左右]。2 回分（2 回目は、前半は伴奏だけ、後半は別の楽器） ----
export function notesOf(T) {
  const chords = T.chords.split(' ').map(chordOf), lead = parseLead(T.lead), N = chords.length, B = T.beats;
  const out = [], drums = [];
  const put = (at, d, m, inst, v, pan = 0) => out.push({ at, d, m, inst, v, pan });
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) {
    const t0 = (pass * N + i) * B, c = chords[i], v = voice(c.pcs, 60), bs = bassOf(c.root), fifth = bs + (c.pcs.includes((c.root + 7) % 12) ? 7 : 6);
    const A = T.accInst, thin = pass === 1 && i < N / 2;
    if (T.pad) v.forEach((m, k) => put(t0, B, m, 'pad', 0.16, (k - 1) * 0.3));
    if (T.acc === 'waltz') {
      put(t0, 1.6, bs, 'bass', 0.5);
      for (const b of [1, 2]) v.forEach((m) => put(t0 + b, 0.7, m, A, 0.05, -0.25));
    } else if (T.acc === 'oompah') {
      put(t0, 0.8, bs, 'bass', 0.55);
      put(t0 + 2, 0.8, fifth, 'bass', 0.48);
      for (const b of [1, 3]) v.forEach((m) => put(t0 + b, 0.45, m, A, 0.2, -0.25));
    } else if (T.acc === 'harp') {
      put(t0, 3.6, bs, 'bass', 0.42);
      const arp = [...v, v[0] + 12, v[1] + 12, v[0] + 12, v[v.length - 1], v[1], v[0]];
      for (let k = 0; k < 8; k++) put(t0 + k * 0.5, 1, arp[k % arp.length], A, 0.24, k % 2 ? 0.35 : -0.35);
    } else if (T.acc === 'march') {
      put(t0, 0.8, bs, 'bass', 0.5);
      put(t0 + 2, 0.8, fifth, 'bass', 0.45);
      for (const b of [0.5, 1.5, 2.5, 3.5]) v.forEach((m) => put(t0 + b, 0.35, m, A, 0.15, 0.25));
    } else if (T.acc === 'bossa') {
      for (const [b, m, s] of [[0, bs, 0.5], [1.5, fifth, 0.4], [2, fifth, 0.46], [3.5, bs, 0.36]]) put(t0 + b, 0.7, m, 'bass', s);
      for (const b of i % 2 ? [0, 1, 2.5] : [0, 1.5, 3]) v.forEach((m) => put(t0 + b, 0.6, m, A, 0.13, -0.2));
    } else {
      put(t0, 2.6, bs, 'bass', T.quiet ? 0.34 : 0.46);
      if (!T.quiet) put(t0 + 2.5, 1.2, bs, 'bass', 0.34);
      v.forEach((m, k) => put(t0 + (T.quiet ? k * 0.5 : k * 0.04), 2.4, m, A, T.quiet ? 0.17 : 0.14, (k - 1.5) * 0.25));
    }
    const D = (b, k, s) => drums.push({ at: t0 + b, k, v: s });
    if (T.drums === 'brush') for (const [b, s] of [[0, 0.1], [1, 0.22], [1.67, 0.08], [2, 0.1], [3, 0.22], [3.67, 0.08]]) D(b, 'brush', s);
    if (T.drums === 'march') for (const [b, k, s] of [[0, 'kick', 0.4], [1, 'brush', 0.24], [2, 'kick', 0.34], [3, 'brush', 0.24], [3.5, 'brush', 0.12]]) D(b, k, s);
    if (T.drums === 'bossa') {
      for (let k = 0; k < 8; k++) D(k * 0.5, 'shaker', k % 2 ? 0.1 : 0.06);
      for (const b of i % 2 ? [1, 2.5] : [0, 1.5, 3]) D(b, 'rim', 0.16);
    }
    if (T.drums === 'lofi' && !thin) for (const [b, k, s] of [[0, 'kick', 0.5], [1, 'snare', 0.16], [2.5, 'kick', 0.4], [3, 'snare', 0.16], [0.5, 'shaker', 0.05], [1.5, 'shaker', 0.05], [2, 'shaker', 0.05], [3.5, 'shaker', 0.05]]) D(b, k, s);
    // 旋律
    if (thin) {
      const top = v[v.length - 1] + (v[v.length - 1] < 64 ? 12 : 0); // 2 回目の前半は、和音のいちばん上の音を長く
      put(t0, B * 0.95, top, T.inst[1], 0.16, 0.2);
    } else {
      let t = t0;
      for (const n of lead[i]) {
        if (n.m != null) put(t, n.d, n.m, T.inst[pass], T.quiet ? 0.32 : 0.4, 0.12);
        t += n.d;
      }
    }
  }
  return { notes: out, drums, beats: 2 * N * B, sec: (2 * N * B * 60) / T.bpm };
}

// ---- 楽器 ----
const TAIL = 2.5; // 終わりの響き（秒）。頭に重ねて、切れ目をなくす
function env(ac, t, pts) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t);
  for (const [s, v] of pts) g.gain.linearRampToValueAtTime(v, t + s);
  return g;
}
const INST = {
  // オルゴール：倍音が早く消える
  box: (ac, to, t, d, f, v) => { for (const [k, a, s] of [[1, 1, 1.6], [2, 0.3, 0.7], [4.02, 0.14, 0.25]]) osc(ac, to, t, 'sine', f * k, v * a * 0.8, 0.004, s); },
  pluck: (ac, to, t, d, f, v) => osc(ac, lp(ac, to, t, Math.min(5000, f * 7), f * 1.6, 0.4), t, 'triangle', f, v * 1.2, 0.004, 0.75),
  ep: (ac, to, t, d, f, v) => { osc(ac, to, t, 'sine', f, v * 1.1, 0.006, Math.max(1.1, d * 1.6)); osc(ac, to, t, 'sine', f * 2, v * 0.24, 0.004, 0.6); osc(ac, to, t, 'sine', f * 7, v * 0.05, 0.002, 0.12); },
  bass: (ac, to, t, d, f, v) => { osc(ac, to, t, 'sine', f, v * 0.6, 0.012, Math.max(0.4, d)); osc(ac, to, t, 'triangle', f * 2, v * 0.3, 0.008, Math.max(0.3, d * 0.7)); },
  reed: (ac, to, t, d, f, v) => held(ac, lp(ac, to, t, 1900), t, d, f, v * 0.8, 'sawtooth', [-5, 6], 0.05, 0.1),
  clar: (ac, to, t, d, f, v) => held(ac, lp(ac, to, t, 1700), t, d, f, v * 0.42, 'square', [0], 0.03, 0.07),
  flute: (ac, to, t, d, f, v) => { held(ac, to, t, d, f, v * 0.85, 'sine', [0], 0.05, 0.12, 5); held(ac, to, t, d, f * 2, v * 0.14, 'sine', [0], 0.04, 0.1, 5); },
  pad: (ac, to, t, d, f, v) => held(ac, lp(ac, to, t, 900), t, d, f, v * 0.45, 'triangle', [-7, 7], 0.5, 0.9),
};
function osc(ac, to, t, type, f, v, a, d) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.value = f;
  g.gain.setValueAtTime(0.00001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, v), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  o.connect(g).connect(to);
  o.start(t);
  o.stop(t + a + d + 0.02);
}
function lp(ac, to, t, f, f2 = f, s = 0) {
  const b = ac.createBiquadFilter();
  b.type = 'lowpass';
  b.Q.value = 0.4;
  b.frequency.setValueAtTime(f, t);
  if (s) b.frequency.exponentialRampToValueAtTime(f2, t + s);
  b.connect(to);
  return b;
}
function held(ac, to, t, d, f, v, type, cents, a, r, vib = 0) {
  const len = Math.max(a + 0.02, d * 0.94);
  const g = env(ac, t, [[a, v], [len, v * 0.75], [len + r, 0]]);
  g.connect(to);
  for (const c of cents) {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = c;
    if (vib && d > 0.6) {
      const l = ac.createOscillator(), lg = ac.createGain();
      l.frequency.value = vib;
      lg.gain.setValueAtTime(0, t + 0.25);
      lg.gain.linearRampToValueAtTime(9, t + 0.6);
      l.connect(lg).connect(o.detune);
      l.start(t);
      l.stop(t + len + r);
    }
    o.connect(g);
    o.start(t);
    o.stop(t + len + r + 0.02);
  }
}
let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function noiseBuf(ac, sec, shape = () => 1, ch = 1) {
  const n = Math.round(sec * ac.sampleRate), b = ac.createBuffer(ch, n, ac.sampleRate);
  for (let c = 0; c < ch; c++) { const x = b.getChannelData(c); for (let i = 0; i < n; i++) x[i] = (rnd() * 2 - 1) * shape(i / n); }
  return b;
}
const DRUM = { brush: [3500, 0.6, 0.13], shaker: [6500, 1, 0.05], rim: [1900, 4, 0.03], snare: [2200, 0.5, 0.16] };
function drum(ac, to, nb, t, k, v) {
  if (k === 'kick') {
    const o = ac.createOscillator(), g = env(ac, t, [[0.004, v], [0.22, 0]]);
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    o.connect(g).connect(to);
    o.start(t);
    o.stop(t + 0.25);
    return;
  }
  const [f, q, d] = DRUM[k], s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = env(ac, t, [[0.003, v], [d, 0]]);
  s.buffer = nb;
  b.type = 'bandpass';
  b.frequency.value = f;
  b.Q.value = q;
  s.connect(b).connect(g).connect(to);
  s.start(t, rnd() * 0.5);
  s.stop(t + d + 0.02);
}

// ---- 書き出し ----
const LEVEL = 0.075; // 大きさ（2 乗平均）を曲どうしでそろえる
export const BGM_RATE = 24000;
// 8 つに分けて書き出し、重ねてつなぐ（1 度に全部だと、部品の数が多くて遅い。画面の動きも止めない）。
// 終わりの響きは次の区切りへ、最後の分は頭へ重ねるので、長さぴったりで切れ目なく繰り返せる
export async function renderTune(id, rate = BGM_RATE) {
  const T = TUNES[id], N = notesOf(T), k = 60 / T.bpm, PARTS = 8;
  const len = Math.round(N.sec * rate), step = N.beats / PARTS;
  const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const chs = [new Float32Array(len), new Float32Array(len)];
  seed = 7;
  for (let part = 0; part < PARTS; part++) {
    const from = part * step;
    const mine = (x) => x.at >= from - 1e-6 && x.at < from + step - 1e-6;
    const ac = new OAC(2, Math.ceil((step * k + TAIL + 4 * k) * rate), rate);
    build(ac, T, N.notes.filter(mine), N.drums.filter(mine), from, k);
    const r = await ac.startRendering();
    const at = Math.round(from * k * rate);
    for (const c of [0, 1]) {
      const x = r.getChannelData(c), y = chs[c];
      for (let i = 0; i < x.length; i++) y[(at + i) % len] += x[i];
    }
  }
  let sum = 0, peak = 0;
  for (const y of chs) for (let i = 0; i < len; i++) { const a = Math.abs(y[i]); sum += a * a; if (a > peak) peak = a; }
  const g = Math.min(LEVEL / Math.sqrt(sum / (2 * len) || 1), 0.7 / (peak || 1));
  for (const y of chs) for (let i = 0; i < len; i++) y[i] *= g;
  const out = new OAC(2, 1, rate).createBuffer(2, len, rate);
  chs.forEach((y, c) => out.getChannelData(c).set(y));
  return out;
}
function build(ac, T, notes, drums, from, k) {
  const dry = ac.createGain(), wet = ac.createGain(), rv = ac.createConvolver();
  rv.buffer = noiseBuf(ac, 1.8, (x) => (1 - x) ** 3, 2);
  wet.gain.value = T.pad ? 0.32 : 0.2;
  dry.connect(ac.destination);
  dry.connect(rv).connect(wet).connect(ac.destination);
  const pans = new Map();
  const panTo = (p) => {
    const key = Math.round(p * 10) / 10;
    if (!key || !ac.createStereoPanner) return dry;
    if (!pans.has(key)) {
      const x = ac.createStereoPanner();
      x.pan.value = Math.max(-0.8, Math.min(0.8, key));
      x.connect(dry);
      pans.set(key, x);
    }
    return pans.get(key);
  };
  for (const n of notes) INST[n.inst](ac, panTo(n.pan), (n.at - from) * k + rnd() * 0.008, n.d * k, hz(n.m), n.v);
  const nb = noiseBuf(ac, 1);
  for (const d of drums) drum(ac, dry, nb, (d.at - from) * k, d.k, d.v);
}

// ---- 流す ----
let P = null; // { S, openAudio, scene }
let cur = null; // { id, src, g, ac }
let bus = null; // { ac, g, f }
let making = null;
let preview = 0; // 設定の画面で曲を選んだときは、しばらくどこでも流す
const bufs = new Map(); // 書き出した曲（1 曲 12〜22 MB あるので、流している曲だけ持つ）
const hidden = () => document.hidden;
export function initBgm(api) {
  P = api;
  document.addEventListener('click', () => bgmMode(P.S.settings) !== 'off' && P.openAudio(), true);
  document.addEventListener('visibilitychange', () => (hidden() ? stopBgm(0.05) : tick()));
  setInterval(tick, 1000);
  useSound({
    bgmSync: tick,
    bgmPreview: () => ((preview = Date.now() + 20000), P.openAudio(), tick()),
  });
}
// いま流す曲（null＝流さない）。scene：{ grid: 系統の画面か, era, dark: 全域停電 }
export function wantedTune(st, scene, previewing = false) {
  const m = bgmMode(st);
  if (m === 'off' || !bgmGain(st) || !(m === 'all' || scene.grid || previewing)) return null;
  const t = bgmTuneOf(st);
  return TUNES[t] ? t : scene.grid ? tuneForEra(scene.era) : m === 'all' ? 'desk' : tuneForEra(scene.era);
}
export function stopBgm(fade = 0.8) {
  if (!cur) return;
  const { ac, g, src } = cur;
  cur = null;
  try {
    const t = ac.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, fade / 4);
    src.stop(t + fade + 0.1);
  } catch {
    /* もう止まっている */
  }
}
async function tick() {
  if (!P) return;
  const sc = P.scene();
  const id = hidden() ? null : wantedTune(P.S.settings, sc, Date.now() < preview);
  if (!id) return stopBgm();
  const ac = P.openAudio();
  if (!ac || ac.state !== 'running') return;
  if (bus?.ac !== ac) {
    bus = { ac, g: ac.createGain(), f: ac.createBiquadFilter() };
    bus.f.type = 'lowpass';
    bus.f.frequency.value = 11000;
    bus.g.gain.value = 0;
    bus.f.connect(bus.g).connect(ac.destination);
  }
  // 音量。全域停電の間は、遠くで鳴っているように小さくこもらせる
  const v = bgmGain(P.S.settings) * (sc.dark ? 0.35 : 1);
  if (bus.v !== v) bus.g.gain.setTargetAtTime((bus.v = v), ac.currentTime, 0.2);
  const f = sc.dark ? 420 : 11000;
  if (bus.fv !== f) bus.f.frequency.setTargetAtTime((bus.fv = f), ac.currentTime, 0.4);
  if (cur?.id === id && cur.ac === ac) return;
  const b = bufs.get(id);
  if (!b) {
    if (making || bufs.has(id)) return;
    making = id;
    try {
      const nb = await renderTune(id);
      bufs.set(id, nb);
    } catch {
      bufs.set(id, null); // 作れない端末では、流さずに続ける
    } finally {
      making = null;
    }
    return tick();
  }
  stopBgm(1.2);
  const src = ac.createBufferSource(), g = ac.createGain();
  src.buffer = b;
  src.loop = true;
  g.gain.setValueAtTime(0, ac.currentTime);
  g.gain.linearRampToValueAtTime(1, ac.currentTime + 1.5);
  src.connect(g).connect(bus.f);
  src.start();
  cur = { id, src, g, ac };
  for (const k of [...bufs.keys()]) if (k !== id && bufs.get(k)) bufs.delete(k);
}
export const bgmState = () => ({ id: cur?.id || null, making, bufs: [...bufs.keys()], vol: bus?.v, tone: bus?.fv });
