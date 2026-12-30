// アプリの音の設定（1.74.0）：値の決まり・音量・設定画面に並べる項目。画面は settings.js が SOUND_ITEMS を上から並べる
// 値は S.settings に入れる：sound（false＝アプリの音をすべて止める）・seVol（効果音 0〜100）・gridSound（系統の音 off/se/all）・
// bgm（off/grid/all）・bgmVol（0〜100）・bgmTune（auto か曲の名前）
// ほかのファイルは読み込まない。鳴らす部品は、使う側（app.js・gridsnd.js）が useSound で渡す

export const SND_MODES = { off: '鳴らさない', se: '効果音', all: '効果音とうなり' };
// 系統の音の鳴らし方。選んでいなければテーマに合わせる（演出あり＝効果音、シンプル＝鳴らさない）
export function sndMode(st) {
  if (!st || st.sound === false) return 'off';
  return SND_MODES[st.gridSound] ? st.gridSound : st.theme === 'fx' ? 'se' : 'off';
}
export const soundAllowed = (st) => !!st && st.sound !== false;

// 音量：0〜100 の値を、耳で均等に感じるように 2 乗で効かせる
const vol = (v, def) => {
  const n = v == null || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : def;
};
export const SE_VOL = 100;
export const seVol = (st) => vol(st?.seVol, SE_VOL);
export const volGain = (v) => (v / 100) ** 2;
export const seGain = (st) => volGain(seVol(st));

// BGM：はじめは流さない（通学中に急に鳴らないように。ほかのアプリで音楽を聞いている人もいる）
export const BGM_MODES = { off: '流さない', grid: '系統だけ', all: 'アプリ全体' };
export const bgmMode = (st) => (!soundAllowed(st) || !BGM_MODES[st.bgm] ? 'off' : st.bgm);
export const BGM_VOL = 60;
export const bgmVol = (st) => vol(st?.bgmVol, BGM_VOL);
export const bgmGain = (st) => volGain(bgmVol(st));
// 曲の名前（bgm.js の TUNES と同じ並び。テストで確かめる）
export const BGM_TUNES = { auto: '時代に合わせる', meiji: 'ガス灯の街（明治）', taisho: '路面電車の通り（大正）', showa: '峡谷のダム（昭和前期）', sengo: '復興の朝（戦後復興）', seicho: '鉄塔と団地（高度成長）', gendai: '夜の指令所（現代）', desk: '机の灯り（勉強用）' };
export const bgmTuneOf = (st) => (BGM_TUNES[st?.bgmTune] ? st.bgmTune : 'auto');

// 使う側の部品：trySound(名前)・stopHum(秒)・stopSe()・applyVol()・beep()・bgmSync()・bgmPreview()
const U = {};
export const useSound = (parts) => Object.assign(U, parts);

// 試しに聞ける音（値＝gridsnd.js の CUES の名前）
export const SND_TRY = { breaker: '遮断器', thunder: '雷', sag: '周波数の低下', spinDown: '全域停電', lights: '町の灯り', build: '工事', bell: '電車の鐘', firework: '花火' };

export const SOUND_ITEMS = [
  {
    id: 'sound', kind: 'switch', label: '音を鳴らす', note: '外すと、アプリの音がすべて止まる。iPhone のマナーモードでは、入れていても鳴らない',
    get: (st) => st.sound !== false,
    set: (st, v) => (st.sound = !!v),
    after: (st) => (st.sound === false ? U.stopSe?.() : U.beep?.(), U.bgmSync?.()),
  },
  {
    id: 'seVol', kind: 'range', label: '効果音の大きさ', min: 0, max: 100, step: 5, show: soundAllowed,
    get: seVol,
    set: (st, v) => (st.seVol = vol(v, SE_VOL)),
    after: (st) => (U.applyVol?.(), U.beep?.()),
  },
  {
    id: 'gridSound', kind: 'seg', label: '系統の音', opts: SND_MODES, show: soundAllowed, note: '「うなり」は、系統の画面を開いている間、いまの周波数の高さで鳴り続ける',
    get: sndMode,
    set: (st, v) => SND_MODES[v] && (st.gridSound = v),
    after: (st, v) => (v === 'off' ? U.stopHum?.(0.2) : v === 'se' ? U.trySound?.('breaker') : null),
  },
  {
    id: 'soundTry', kind: 'btns', label: '試しに聞く', opts: SND_TRY, show: (st) => sndMode(st) !== 'off',
    get: () => null,
    set: () => {},
    after: (st, v) => U.trySound?.(v),
  },
  {
    id: 'bgm', kind: 'seg', label: 'BGM', opts: BGM_MODES, show: soundAllowed, note: '「アプリ全体」では、問題を解くときも静かな曲が流れる。ほかのアプリで流している音楽は止まらない',
    get: bgmMode,
    set: (st, v) => BGM_MODES[v] && (st.bgm = v),
    after: (st, v) => (v === 'off' ? U.bgmSync?.() : U.bgmPreview?.()),
  },
  {
    id: 'bgmVol', kind: 'range', label: 'BGM の大きさ', min: 0, max: 100, step: 5, show: (st) => bgmMode(st) !== 'off',
    get: bgmVol,
    set: (st, v) => (st.bgmVol = vol(v, BGM_VOL)),
    after: () => U.bgmPreview?.(),
  },
  {
    id: 'bgmTune', kind: 'seg', label: '曲', opts: BGM_TUNES, show: (st) => bgmMode(st) !== 'off', note: '「時代に合わせる」では、系統の時代が進むと曲も変わる。ほかを選ぶと、いつもその曲',
    get: bgmTuneOf,
    set: (st, v) => BGM_TUNES[v] && (st.bgmTune = v),
    after: () => U.bgmPreview?.(),
  },
];
