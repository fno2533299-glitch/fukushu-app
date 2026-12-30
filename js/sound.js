// アプリの音の設定（1.74.0）：値の決まり・音量・設定画面に並べる項目。画面は settings.js が SOUND_ITEMS を上から並べる
// 値は S.settings に入れる：sound（false＝アプリの音をすべて止める）・seVol（効果音 0〜100）・gridSound（系統の音 off/se/all）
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

// 使う側の部品：trySound(名前)・stopHum(秒)・stopSe()・applyVol()・beep()
const U = {};
export const useSound = (parts) => Object.assign(U, parts);

// 試しに聞ける音（値＝gridsnd.js の CUES の名前）
export const SND_TRY = { breaker: '遮断器', thunder: '雷', sag: '周波数の低下', spinDown: '全域停電', lights: '町の灯り' };

export const SOUND_ITEMS = [
  {
    id: 'sound', kind: 'switch', label: '音を鳴らす', note: '外すと、アプリの音がすべて止まる。iPhone のマナーモードでは、入れていても鳴らない',
    get: (st) => st.sound !== false,
    set: (st, v) => (st.sound = !!v),
    after: (st) => (st.sound === false ? U.stopSe?.() : U.beep?.()),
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
];
