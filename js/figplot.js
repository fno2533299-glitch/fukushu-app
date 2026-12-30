// 1.73.0 解説の動く図：グラフを描くときの共通の部品（波形・スペクトル・複素平面の図で使う）
import { num } from './figflow.js';
export const PI2 = 2 * Math.PI;
export const f1 = (x) => (Math.round(x * 10) / 10).toString();
// f(0〜1) → [x, y] を n 個の線分でつなぐ。y が有限でない所は切る
export function curve(f, n = 120) {
  let d = '', pen = false;
  for (let k = 0; k <= n; k++) {
    const [x, y] = f(k / n);
    if (!Number.isFinite(x) || !Number.isFinite(y)) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    pen = true;
  }
  return d;
}
export const at = (x, y, s, a = 'middle', c = '') => `<text class="fl-ax${c}" x="${f1(x)}" y="${f1(y)}" text-anchor="${a}">${s}</text>`;
export const gl = (x1, y1, x2, y2, c = 'fl-gr') => `<line class="${c}" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}"/>`;
export const pa = (d, c) => `<path class="${c}" d="${d}"/>`;
export const pt = (x, y, c = '', r = 4.5, k = '') => `<circle class="fl-pt${c}"${k ? ` data-m="${k}"` : ''} cx="${f1(x)}" cy="${f1(y)}" r="${r}"/>`;
export const box = (x, y, w, h, c = 'fl-band') => `<rect class="${c}" x="${f1(x)}" y="${f1(y)}" width="${f1(Math.max(0, w))}" height="${f1(Math.max(0, h))}"/>`;
export const svg = (h, label, s) => `<svg viewBox="0 0 344 ${h}" role="img" aria-label="${label}">${s}</svg>`;
// 棒（線スペクトル・離散の信号）。y0：0 の高さ
export const stem = (x, y0, y, c = '', r = 2.6) => `<path class="fl-st${c}" d="M${f1(x)} ${f1(y0)}V${f1(y)}"/><circle class="fl-sd${c}" cx="${f1(x)}" cy="${f1(y)}" r="${r}"/>`;
export const cross = (x, y, c = '') => `<path class="fl-px${c}" d="M${f1(x - 4.5)} ${f1(y - 4.5)}l9 9m0 -9l-9 9"/>`;
// 印（pt の k）を動かす
export function move(el, k, x, y) {
  const c = el.querySelector(`[data-m="${k}"]`);
  if (!c) return;
  c.setAttribute('cx', x.toFixed(1));
  c.setAttribute('cy', y.toFixed(1));
}
// 小数の後ろの 0 を落とす
export const n0 = (x, d = 2) => { const s = num(x, d); return s.includes('.') ? s.replace(/\.?0+$/, '') : s; };
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// 同じ値なら計算し直さない（1 つ分だけ覚える）
export function memo(f) {
  let k = null, v;
  return (...a) => { const j = JSON.stringify(a); if (j !== k) { v = f(...a); k = j; } return v; };
}
// 複素数 [実部, 虚部]
export const cx = {
  mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
  div: (a, b) => { const m = b[0] ** 2 + b[1] ** 2; return [(a[0] * b[0] + a[1] * b[1]) / m, (a[1] * b[0] - a[0] * b[1]) / m]; },
  abs: (a) => Math.hypot(a[0], a[1]), arg: (a) => Math.atan2(a[1], a[0]),
};
