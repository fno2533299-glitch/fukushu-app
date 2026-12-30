// 1.71.0 解説の動く図：電力の安定（相差角・ノーズカーブ）と波（パルスの反射・ドップラー効果）
import { num, note, range } from './figflow.js';
import { PI2, curve, at, gl, pa, pt, box, svg, move, n0 } from './figplot.js';
const eg = (Q) => (Q.eg ? note(Q.eg) : '');
const still = { calc: () => ({ i: {}, ref: 1 }), paths: () => ({}) };

// ---- 送電電力と相差角（電圧は 1.0 pu）
export function pangFig(Q) {
  return {
    own: '最初の値に戻す', s: { P: Q.P ?? 1, x: Q.x ?? 0.5 }, ...still, sliders: () => [range('P', '送る電力', 0, 2, 0.05), range('x', 'リアクタンス X', 0.3, 1, 0.05)], fmt: (k, v) => `${num(v, 2)} pu`,
    plot: (S) => {
      const m = 1 / S.x, X = (d) => 34 + (298 * d) / 180, Y = (p) => 150 - (130 * p) / 3.4, d = S.P <= m ? (Math.asin(S.P / m) * 180) / Math.PI : null;
      return svg(186, '相差角と送電電力', `${box(X(0), 16, X(90) - X(0), 134)}${gl(34, 150, 332, 150)}${gl(34, 12, 34, 150)}${pa(curve((u) => [X(180 * u), Y(m * Math.sin(Math.PI * u))], 90), 'fl-ca')}${gl(34, Y(S.P), 332, Y(S.P), 'fl-tan')}${d === null ? '' : `${d < 89.5 ? pt(X(180 - d), Y(S.P), ' fl-b') : ''}${pt(X(d), Y(S.P))}`}${[0, 30, 60, 90, 120, 150, 180].map((v) => at(X(v), 164, `${v}°`)).join('')}${at(30, 20, 'P', 'end')}${at(X(45), 28, '安定', 'middle', ' fl-hl')}${at(X(135), 28, '不安定', 'middle', ' fl-hl')}${at(332, 182, '相差角 δ', 'end')}`);
    },
    fml: (S) => { const m = 1 / S.x, k = S.P / m; if (k > 1 + 1e-9) return `最大 ＝ 1／X ＝ <b>${num(m, 2)} pu</b> → ${num(S.P, 2)} pu は<b>送れない</b>${eg(Q)}`; const d = (Math.asin(Math.min(1, k)) * 180) / Math.PI; return `P ＝ ${num(m, 2)} sinδ → δ ＝ <b>${num(d, 0)}°</b>（もう 1 つの交点は ${num(180 - d, 0)}°）<br>同期化力 ＝ ${num(m, 2)} cosδ ＝ <b>${num(m * Math.cos((d * Math.PI) / 180), 2)}</b> pu／rad${eg(Q)}`; },
    say: (S) => { const k = S.P * S.x; return k > 1 + 1e-9 ? '点線が山のてっぺんをこえた。交わる所がないので、角度が開き続けて、同期が外れてしまうよ。' : k > 0.9 ? '山のてっぺんに近い。傾きがほとんどなく、元へ戻す力が弱くなっているよ。' : '青の点では、角度が開くと送る電力も増えてブレーキがかかり、元に戻る。オレンジの点では逆に減るので、どんどん開いてしまうんだ。'; },
  };
}

// ---- ノーズカーブ。送電端 1.0 pu、受電端の負荷 P＋jP tanφ から、コンデンサなど Qc を引く
export function noseV(P, x, tan, qc = 0) { // 高め解・低め解（なければ null）
  const q = P * tan - qc, b = 1 / 2 - q * x, D = b * b - x * x * (P * P + q * q);
  if (D < 0) return null;
  return [Math.sqrt(b + Math.sqrt(D)), Math.sqrt(Math.max(0, b - Math.sqrt(D)))];
}
export function noseP(x, tan, qc = 0) { let a = 0, b = 6; for (let k = 0; k < 50; k++) { const m = (a + b) / 2; if (noseV(m, x, tan, qc)) a = m; else b = m; } return a; }
export function noseFig(Q) {
  const tan = 0.2, X = (p) => 36 + (296 * p) / 2.2, Y = (v) => 156 - 112 * v;
  const crv = (x, qc) => { const m = noseP(x, tan, qc), f = (k) => curve((u) => { const p = m * (1 - u * u), v = noseV(p * 0.999999, x, tan, qc); return v ? [X(p), Y(v[k])] : [NaN, NaN]; }, 80); return [m, f(0), f(1)]; };
  return {
    own: '最初の値に戻す', s: { P: 0.6, qc: 0, x: 0.5 }, ...still, sliders: () => [range('P', '負荷の電力 P', 0, 2, 0.05), range('qc', 'SVC の無効電力', 0, 0.6, 0.05), range('x', '線路の X', 0.25, 0.6, 0.05)], fmt: (k, v) => `${num(v, 2)} pu`,
    plot: (S) => {
      const [m, a, b] = crv(S.x, S.qc), v = noseV(S.P, S.x, tan, S.qc), [m0, a0, b0] = crv(0.5, 0), ch = S.qc > 0 || Math.abs(S.x - 0.5) > 1e-9, vn = noseV(m * 0.99999, S.x, tan, S.qc);
      return svg(192, 'ノーズカーブ', `${gl(36, 156, 336, 156)}${gl(36, 8, 36, 156)}${ch ? pa(a0, 'fl-tan') + pa(b0, 'fl-tan') : ''}${pa(a, 'fl-ca')}${pa(b, 'fl-cb')}${gl(X(S.P), 8, X(S.P), 156, 'fl-now')}${v ? pt(X(S.P), Y(v[1]), ' fl-b') + pt(X(S.P), Y(v[0])) : ''}<circle class="fl-f" cx="${X(m).toFixed(1)}" cy="${Y(vn[0]).toFixed(1)}" r="3"/>${[0, 0.5, 1, 1.5, 2].map((p) => at(X(p), 170, n0(p))).join('')}${at(32, Y(1) + 4, '1', 'end')}${at(32, Y(0) + 4, '0', 'end')}${at(42, 14, '受電端の電圧', 'start')}${at(336, 188, '受電端の電力 P [pu]', 'end')}`);
    },
    fml: (S) => { const v = noseV(S.P, S.x, tan, S.qc), m = noseP(S.x, tan, S.qc); return `送れる限界（先端）＝ <b>${num(m, 2)} pu</b><br>${v ? `高め解 <b>${num(v[0], 2)} pu</b>、低め解 <b>${num(v[1], 2)} pu</b>、余裕 ${num(m - S.P, 2)} pu` : '<b>この電力を送れる電圧がない</b>'}${eg(Q)}`; },
    say: (S) => { const m = noseP(S.x, tan, S.qc); return S.P > m ? '先端をこえた。電圧がどこまで下がっても電力が足りず、電圧崩壊になってしまうよ。' : S.qc > 0.01 ? '近くで無効電力を補うと、曲線の先端が右へ伸びる。同じ電力でも、余裕が増えたね。' : S.x < 0.49 ? '回線を増やして X を小さくしても、先端は右へ伸びるよ。' : S.P > m * 0.9 ? '先端のすぐ手前。少し負荷が増えるだけで、電圧が急に落ちるあぶない所だよ。' : '青が高め解、オレンジが低め解。ふだんは上の青い点で運転しているよ。P を増やして先端に近づけてみよう。'; },
  };
}

// ---- パルスの反射：x ＝ 0 が自由端、20 m が固定端、4 m/s。形は問題の図Ⅰ（t ＝ 0）
const PS = [[0, 0], [1, 3], [2, 0], [3, -1], [4, -5], [5, 0]];
export function pulse0(x) { if (x <= 0 || x >= 5) return 0; const k = Math.floor(x), [a, b] = [PS[k][1], PS[k + 1][1]]; return a + (b - a) * (x - k); }
export function pulseY(x, t) { // 鏡像の重ね合わせ。1 往復（40 m）ごとに符号が変わる
  let y = 0;
  for (let n = 0; n < 6; n++) { const s = n % 2 ? -1 : 1, d = 4 * t - 40 * n; y += s * pulse0(x - d) - s * pulse0(40 - x - d); }
  return y;
}
export function pulseFig(Q) {
  const X = (x) => 24 + 14.8 * x, Y = (y) => 74 - 10.5 * y;
  return {
    own: '最初に戻す', s: { x: 0 }, ...still, sliders: () => [range('x', '時間 t', 0, 20, 0.05)], fmt: (k, v) => `${num(v, 2)} 秒`,
    buttons: () => [{ k: 'x', list: [[4.5, '固定端に<br>着いたころ'], [10, '1 往復した'], [14.5, '答えの時刻']] }],
    plot: (S) => svg(156, '両端で反射しながら進むパルス', `${gl(24, 74, 320, 74)}${pa(curve((u) => [X(20 * u), Y(pulseY(20 * u, S.x))], 400), 'fl-ca')}<circle class="fl-zr" cx="24" cy="${Y(pulseY(0.001, S.x)).toFixed(1)}" r="5"/><circle class="fl-f" cx="320" cy="74" r="5"/>${[0, 5, 10, 15, 20].map((x) => at(X(x), 138, x)).join('')}${at(16, 152, '自由端', 'start')}${at(338, 152, '固定端 [m]', 'end')}`),
    fml: (S) => { const d = 4 * S.x, n = Math.floor(d / 40 + 1e-9); return `先頭が 5 m から進んだ距離 ＝ 4 × ${num(S.x, 2)} ＝ <b>${num(d, 1)} m</b><br>${n ? `1 往復 40 m を ${n} 回して、残り ${num(d - 40 * n, 1)} m（${n % 2 ? '<b>裏返っている</b>' : 'もとの向きに戻った'}）` : 'まだ 1 往復していない'}${eg(Q)}`; },
    say: (S) => (Math.abs(S.x - 14.5) < 0.03 ? '1 往復（40 m）で裏返って、さらに 18 m。固定端で折り返しているところが、図Ⅱの形になるよ。' : '固定端では上下が裏返って戻り、自由端ではそのままの向きで戻る。だから 1 往復で裏返り、2 往復でもとに戻るんだ。'),
  };
}

// ---- 円の上を回る音源のドップラー効果。円の半径 1、観測者は (2, 0)、k ＝ v／V
export function doppF(th, k) { const c = Math.cos(th), s = Math.sin(th), d = Math.hypot(2 - c, s), u = (-s * (2 - c) + c * -s) / d; return 1 / (1 - k * u); }
export function doppFig(Q) {
  const C = [70, 78], R = 48, A = (S) => PI2 * S.t, X = (u) => 212 + 122 * u, th0 = Math.PI / 3;
  return {
    own: '最初の値に戻す', period: 8, s: { k: 0.2, t: 0 }, ...still, sliders: () => [range('k', '速さ v／V', 0.05, 0.5, 0.05)], fmt: (k, v) => num(v, 2),
    plot: (S) => { const hi = 1 / (1 - S.k), Y = (f) => 78 - (56 * (f - 1)) / (hi - 1); return svg(182, '回る音源と、聞こえる振動数', `<circle class="fl-gr2" cx="${C[0]}" cy="${C[1]}" r="${R}"/>${[1, -1].map((q) => gl(C[0] + R * Math.cos(th0), C[1] - q * R * Math.sin(th0), C[0] + 2 * R, C[1], 'fl-tan')).join('')}<path class="fl-dl" data-v="r"/>${pt(C[0] + 2 * R, C[1], ' fl-b', 5)}${pt(0, 0, '', 5.5, 'p')}${at(C[0] + 2 * R + 8, C[1] + 18, 'P')}${at(C[0], 150, '点線：接線')}
      ${gl(212, 78, 334, 78)}${pa(curve((u) => [X(u), Y(doppF(PI2 * u, S.k))], 120), 'fl-ca')}${pt(0, 0, ' fl-b', 4.5, 'q')}${at(208, 82, 'f<tspan dy="2" font-size="8">0</tspan>', 'end')}${at(212, 14, '聞こえる振動数', 'start')}${at(334, 158, '1 周', 'end')}${at(8, 178, '（音が届くまでの時間は、グラフでは省いている）', 'start')}`); },
    live: (S, c, el) => { const a = A(S), x = C[0] + R * Math.cos(a), y = C[1] - R * Math.sin(a), hi = 1 / (1 - S.k); move(el, 'p', x, y); move(el, 'q', X(S.t), 78 - (56 * (doppF(a, S.k) - 1)) / (hi - 1)); el.querySelector('[data-v="r"]')?.setAttribute('d', `M${x.toFixed(1)} ${y.toFixed(1)}L${C[0] + 2 * R} ${C[1]}`); },
    fml: (S) => `最大 f<sub>0</sub>／(1−v／V) ＝ <b>${num(1 / (1 - S.k), 3)}f<sub>0</sub></b>、最小 f<sub>0</sub>／(1＋v／V) ＝ <b>${num(1 / (1 + S.k), 3)}f<sub>0</sub></b><br>接点は ±60°、その間は 1 周の <b>3 分の 1</b>${eg(Q)}`,
    say: () => '音源がまっすぐ P へ向かってくるのは、P から引いた接線の接点だけ。下の接点で最大、上の接点で最小になるよ。',
  };
}
