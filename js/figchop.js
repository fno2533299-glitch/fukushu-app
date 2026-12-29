// 1.65.0 解説の動く図：チョッパ・スイッチングレギュレータ（降圧・昇圧・昇降圧・回生）と三相 3 レグインバータ
// 素子は理想（順電圧・抵抗なし）、L の電流は途切れない範囲だけを動かす。電流の計算では出力電圧の脈動を無視する
import { ln, tx, dot, resV, resH, coilH, coilV, capV, batV, dio, sw, num, note, range } from './figflow.js';

// 定常状態。load：'r'（抵抗 R）・'m'（直流機 Ea・Ra）・'i'（電流 I が一定）
// 返り値：vo 出力（端子）電圧の平均、io 負荷の電流の平均、il L の電流の平均、dil L の電流の振れ幅（山から谷まで）
export function chop({ top = 'buck', E, d, T, L, load = 'r', R, Ea, Ra, I, regen = false }) {
  if (top === 'boost' || top === 'inv') {
    const vo = top === 'boost' ? E / (1 - d) : (d * E) / (1 - d), io = vo / R;
    return { vo, io, il: io / (1 - d), dil: (E * d * T) / L };
  }
  const vo = (regen ? 1 - d : d) * E;
  const io = load === 'r' ? vo / R : load === 'm' ? (regen ? Ea - vo : vo - Ea) / Ra : I;
  return { vo, io, il: io, dil: (E * d * (1 - d) * T) / L };
}
// 1 周期の中の位置 p（0〜1、オンが先）での L の電流。オンの間は増え、オフの間は減る
export const ilAt = ({ il, dil }, d, p) => (p < d ? il - dil / 2 + (dil * p) / d : il + dil / 2 - (dil * (p - d)) / (1 - d));

const si = (x, u) => {
  const a = Math.abs(x);
  if (u === 'A' && a < 0.9995) return `${num(x * 1000, 0)} mA`;
  return `${num(x, a >= 100 ? 0 : a >= 10 ? 1 : 2)} ${u}`;
};
const vt = (x) => `${num(x, Math.abs(x) < 20 && Math.abs(x % 1) > 1e-9 ? 2 : Math.abs(x) < 1000 && Math.abs(x % 1) > 0.05 ? 1 : 0)} V`;
const usec = (s) => (s >= 1e-3 ? `${num(s * 1e3, 2)} ms` : `${num(s * 1e6, s < 1e-5 ? 2 : 0)} µs`);

export function chopFig(Q) {
  const regenOf = (S) => S.mode === 'regen';
  const topOf = (S) => (S.mode === 'boost' || S.mode === 'inv' || S.mode === 'buck' ? S.mode : 'buck');
  const par = (S) => ({ load: 'r', ...Q, ...(Q.at?.[S.mode] || {}), top: topOf(S), regen: regenOf(S), d: S.d, L: S.L ?? Q.L });
  const pos = (S) => (S.hold === 'on' ? S.d / 2 : S.hold === 'off' ? (1 + S.d) / 2 : S.t);
  const bridge = !!Q.bridge, cap = !!Q.C, sync = Q.sync;
  const dr = (S) => Q.at?.[S.mode]?.dr || Q.dr || [0.1, 0.9];
  const swn = (S) => (bridge ? (regenOf(S) ? ['Q₂', 'D₁'] : ['Q₁', 'D₂']) : sync ? ['SW1', 'SW2'] : ['S', 'D']);

  function calc(S) {
    const o = par(S), c = chop(o), p = pos(S), on = p < S.d, i = ilAt(c, S.d, p), t = topOf(S);
    const r = { ...c, on, i0: i, p, o };
    if (t === 'buck') {
      const s = regenOf(S) ? -i : i;
      // 回生では、オン＝下の Q₂（L にためる）、オフ＝上の D₁ で電源へ返す
      r.i = regenOf(S) ? { q1: 0, d1: on ? 0 : s, q2: on ? s : 0, d2: 0, l: s } : { q1: on ? s : 0, d1: 0, q2: 0, d2: on ? 0 : s, l: s };
      if (cap) Object.assign(r.i, { c: i - c.io, r: c.io });
      r.ref = Q.ref ?? (o.load === 'i' ? c.io * 1.15 : Math.max(...dr(S).map((d) => { const x = chop({ ...o, d }); return x.il + x.dil / 2; })));
    } else {
      r.i = { l: i, s: on ? i : 0, d: on ? 0 : i, d2: on ? 0 : i, c: (on ? 0 : i) - c.io, r: c.io };
      r.ref = c.il + c.dil / 2;
    }
    return r;
  }
  function paths(S) {
    const t = topOf(S);
    if (t === 'boost') return { l: ['M150 170H30V40H150'], s: ['M150 40V170'], d: ['M150 40H246'], d2: ['M246 170H150'], c: ['M246 40V170', ' fl-c'], r: ['M246 40H312V170H246', ' fl-b'] };
    if (t === 'inv') return { s: ['M150 170H30V40H150'], l: ['M150 40V170'], d: ['M150 170H246'], d2: ['M246 40H150'], c: ['M246 170V40', ' fl-c'], r: ['M246 170H312V40H246', ' fl-b'] };
    const b = 'M150 170H30V40';
    return {
      q1: [`${b}H150`], d1: [`${b}H62V16H120V40H150`, ' fl-b'], q2: ['M150 170V40', ' fl-b'], d2: [bridge ? 'M150 170V136H182V74H150V40' : 'M150 170V40', ' fl-b'],
      ...(cap ? { l: ['M150 40H246'], l2: ['M246 170H150'], c: ['M246 40V170', ' fl-c'], r: ['M246 40H312V170H246'] } : { l: ['M150 40H312V170H150'] }),
    };
  }
  function svg(S) {
    const t = topOf(S), o = par(S), E = `${num(o.E, 0)} V`, n = swn(S);
    const src = ln('M30 101V40M30 108V170') + batV(30, 101) + tx(46, 109, E);
    if (t === 'boost') {
      return `${src}${ln('M30 40H64M112 40H188M200 40H312V88M312 116V170H30M150 40V92M150 116V170M246 40V100M246 106V170')}${coilH(64, 40)}${sw('s', 150, 92, true)}${dio(194, 40)}${capV(246, 100)}${resV(312, 88)}${dot(150, 40)}${dot(150, 170)}${dot(246, 40)}${dot(246, 170)}
        ${tx(88, 24, 'L', 'middle')}${tx(168, 108, 'S')}${tx(194, 24, 'D', 'middle')}${tx(262, 92, 'C')}${tx(302, 80, 'R', 'end')}${tx(88, 60, '', 'middle', 'fl-l', 'il')}${tx(303, 134, '', 'end', 'fl-l', 'io')}${tx(302, 60, '', 'end', 'fl-l2', 'vo')}`;
    }
    if (t === 'inv') {
      return `${src}${ln('M30 40H78M102 40H188M200 40H312V88M312 116V170H30M150 40V80M150 128V170M246 40V100M246 106V170')}${sw('s', 78, 40)}${coilV(150, 80)}${dio(194, 40, 'l')}${capV(246, 100)}${resV(312, 88)}${dot(150, 40)}${dot(150, 170)}${dot(246, 40)}${dot(246, 170)}
        ${tx(90, 60, 'S', 'middle')}${tx(166, 98, 'L')}${tx(194, 24, 'D', 'middle')}${tx(262, 92, 'C')}${tx(302, 80, 'R', 'end')}${tx(166, 116, '', 'start', 'fl-l', 'il')}${tx(303, 134, '', 'end', 'fl-l', 'io')}${tx(302, 60, '', 'end', 'fl-l2', 'vo')}`;
    }
    const lx = cap ? 172 : 206;
    const load = o.load === 'r' ? `${ln('M312 40V88M312 116V170')}${resV(312, 88)}${tx(302, 106, cap ? 'Z<tspan dy="3" font-size="8.5">L</tspan>' : 'R', 'end')}` : `${ln('M312 40V87M312 117V170')}<circle class="fl-w fl-box" cx="312" cy="102" r="15"/>${tx(312, 106, 'M', 'middle', 'fl-l')}${tx(290, 106, '直流機', 'end')}`;
    return `${src}${ln(`M30 40H80M104 40H${lx}M${lx + 48} 40H312M312 170H30`)}${coilH(lx, 40)}${sw('q1', 80, 40)}${tx(lx + 24, 24, 'L', 'middle')}${load}
      ${bridge ? `${ln('M62 40V16H85M97 16H120V40')}${dio(91, 16, 'l')}${ln('M150 40V92M150 116V170M150 74H182V99M182 111V136H150')}${sw('q2', 150, 92, true)}${dio(182, 105, 'u')}${dot(62, 40)}${dot(120, 40)}${dot(150, 74)}${dot(150, 136)}${tx(92, 58, 'Q₁', 'middle')}${tx(104, 12, 'D₁')}${tx(130, 108, 'Q₂', 'end')}${tx(192, 109, 'D₂')}`
        : sync ? `${ln('M150 40V92M150 116V170')}${sw('q2', 150, 92, true)}${tx(92, 58, 'SW1', 'middle')}${tx(168, 108, 'SW2')}`
          : `${ln('M150 40V99M150 111V170')}${dio(150, 105, 'u')}${tx(92, 58, 'S', 'middle')}${tx(164, 109, 'D')}`}
      ${cap ? `${ln('M246 40V100M246 106V170')}${capV(246, 100)}${dot(246, 40)}${dot(246, 170)}${tx(262, 96, 'C')}` : ''}${dot(150, 40)}${dot(150, 170)}
      ${tx(lx + 24, 60, '', 'middle', 'fl-l', 'il')}${cap ? tx(303, 134, '', 'end', 'fl-l', 'io') : ''}${tx(302, 80, '', 'end', 'fl-l2', 'vo')}`;
  }
  function sws(S, C) {
    if (topOf(S) !== 'buck') return { s: C.on };
    return regenOf(S) ? { q1: false, q2: C.on } : { q1: C.on, q2: sync ? !C.on : false };
  }
  function capText(S, C) {
    const t = topOf(S), n = swn(S);
    if (regenOf(S)) return C.on ? 'Q₂ オン：直流機→L→Q₂ と回って、L にたまる' : 'Q₂ オフ：L の電流が D₁ から電源へ帰る';
    if (t === 'boost') return C.on ? 'S オン：電源は L にためるだけ。負荷は C が担当' : 'S オフ：電源と L が一緒に、負荷へ流す';
    if (t === 'inv') return C.on ? 'S オン：電源は L にためるだけ。負荷は C が担当' : 'S オフ：L にたまった分が負荷へ流れる';
    return C.on ? `${n[0]} オン：電源→L→負荷。L の電流が増えていく` : `${n[0]} オフ：L が ${n[1]} を通して流し続ける`;
  }
  // 横軸は 2 周期。上：スイッチの次の点の電圧（昇圧・昇降圧は L の電圧）、下：L の電流
  const X = (p) => 40 + 146 * p;
  function plot(S, C) {
    if (Q.dv && S.L === undefined) return dvPlot(S);
    const t = topOf(S), rg = regenOf(S), E = C.o.E, d = S.d, hi = t === 'buck' ? E : E, lo = t === 'buck' ? 0 : t === 'boost' ? E - C.vo : -C.vo;
    const a = rg ? 0 : hi, b = rg ? hi : lo, y0 = 20, H = 44, span = Math.max(hi, 0) - Math.min(lo, 0), Y = (v) => y0 + H * (1 - (v - Math.min(lo, 0)) / span);
    const top = C.il + C.dil / 2, YI = (i) => 142 - (44 * i) / (top * 1.1);
    const seg = (q) => `L${X(q)} ${Y(a)}L${X(q + d)} ${Y(a)}L${X(q + d)} ${Y(b)}L${X(q + 1)} ${Y(b)}`;
    const mean = t === 'buck' ? C.vo : 0;
    return `<svg viewBox="0 0 344 164" role="img" aria-label="電圧と電流の波形">${[0, 1].map((q) => `<rect class="fl-band" x="${X(q)}" y="16" width="${146 * d}" height="128"/>`).join('')}
      ${[Y(0), 142].map((y) => `<line class="fl-gr" x1="40" x2="332" y1="${y}" y2="${y}"/>`).join('')}
      <text class="fl-ax" x="34" y="${Y(hi) + 6}" text-anchor="end">${num(hi, 0)}</text>${Math.abs(Y(hi) - Y(0)) < 12 ? '' : `<text class="fl-ax" x="34" y="${Y(0) + 3}" text-anchor="end">0</text>`}${Y(lo) - Y(0) > 12 ? `<text class="fl-ax" x="34" y="${Y(lo) + 3}" text-anchor="end">${num(lo, 0)}</text>` : ''}
      <path class="fl-ca" d="M${X(0)} ${Y(a)}${seg(0)}${seg(1)}"/>${`<line class="fl-tan" x1="40" x2="332" y1="${Y(mean)}" y2="${Y(mean)}"/>`}
      <text class="fl-ax fl-hl" x="330" y="${Y(mean) + (mean > hi * 0.75 ? 12 : -4)}" text-anchor="end">${t === 'buck' ? `平均 ${vt(mean)}` : '平均 0'}</text>
      <text class="fl-ax" x="0" y="10">${t === 'buck' ? `${bridge ? '中点' : sync ? 'SW2' : 'D'} の電圧 [V]` : 'L の電圧 [V]'}</text><text class="fl-ax" x="0" y="86">L の電流</text><text class="fl-ax" x="34" y="146" text-anchor="end">0</text>
      <path class="fl-cb" d="M${X(0)} ${YI(top - C.dil)}${[0, 1].map((q) => `L${X(q + d)} ${YI(top)}L${X(q + 1)} ${YI(top - C.dil)}`).join('')}"/>
      ${t === 'buck' ? '' : `<line class="fl-tan" x1="40" x2="332" y1="${YI(C.io)}" y2="${YI(C.io)}"/><text class="fl-ax fl-hl" x="330" y="${YI(C.io) + (YI(C.io) > 126 ? -4 : 12)}" text-anchor="end">負荷の電流</text>`}
      <text class="fl-ax" x="${X(d / 2)}" y="158" text-anchor="middle">オン</text><text class="fl-ax" x="${X((1 + d) / 2)}" y="158" text-anchor="middle">オフ</text><text class="fl-ax" x="${X(1 + d / 2)}" y="158" text-anchor="middle">オン</text><text class="fl-ax" x="${X(1 + (1 + d) / 2)}" y="158" text-anchor="middle">オフ</text>
      <line class="fl-now" data-now x1="0" x2="0" y1="14" y2="144"/><circle class="fl-pt fl-b" data-pt r="4.5"/></svg>`;
  }
  const dvAt = (d, L) => (d * (1 - d) * Q.T ** 2 * Q.E) / (8 * L * Q.C);
  function dvPlot(S) {
    const m = dvAt(0.5, Q.L), x = (d) => 40 + 290 * d, y = (v) => 100 - (84 * v) / m;
    return `<svg viewBox="0 0 344 120" role="img" aria-label="デューティ比と出力電圧の変動"><line class="fl-gr" x1="40" x2="330" y1="100" y2="100"/><path class="fl-ca" d="${Array.from({ length: 41 }, (_, k) => `${k ? 'L' : 'M'}${x(k / 40).toFixed(1)} ${y(dvAt(k / 40, Q.L)).toFixed(1)}`).join('')}"/><line class="fl-now" x1="${x(S.d)}" x2="${x(S.d)}" y1="10" y2="100"/><circle class="fl-pt" cx="${x(S.d)}" cy="${y(dvAt(S.d, Q.L))}" r="4.5"/>${[0, 0.25, 0.5, 0.75, 1].map((d) => `<text class="fl-ax" x="${x(d)}" y="115" text-anchor="middle">${d}</text>`).join('')}<text class="fl-ax" x="0" y="20">ΔV</text><text class="fl-ax" x="0" y="115">D</text></svg>`;
  }
  function live(S, C, el) {
    const n = el.querySelector('[data-now]');
    if (!n) return;
    const top = C.il + C.dil / 2, x = X(C.p);
    n.setAttribute('x1', x);
    n.setAttribute('x2', x);
    const c = el.querySelector('[data-pt]');
    c.setAttribute('cx', x);
    c.setAttribute('cy', 142 - (44 * C.i0) / (top * 1.1));
  }
  function fml(S, C) {
    const t = topOf(S), o = C.o, d = num(S.d, 3).replace(/0$/, ''), eg = Q.eg ? note(Q.eg) : '';
    const D = cap || t !== 'buck' ? 'D' : 'd';
    if (t === 'boost') return `V<sub>o</sub> ＝ V<sub>i</sub>／(1−D) ＝ ${num(o.E, 0)}／${num(1 - S.d, 2)} ＝ <b>${vt(C.vo)}</b><br>負荷の電流 ＝ (1−D) × L の電流 ＝ ${num(1 - S.d, 2)} × ${si(C.il, 'A')} ＝ <b>${si(C.io, 'A')}</b>${eg}`;
    if (t === 'inv') return `V<sub>o</sub> の大きさ ＝ D／(1−D) × V<sub>i</sub> ＝ ${num(S.d, 2)}／${num(1 - S.d, 2)} × ${num(o.E, 0)} ＝ <b>${vt(C.vo)}</b>（向きは入力と逆）<br>負荷の電流 ＝ (1−D) × L の電流 ＝ <b>${si(C.io, 'A')}</b>${eg}`;
    if (regenOf(S)) return `端子電圧の平均 ＝ (1−d)E ＝ ${num(1 - S.d, 3).replace(/0$/, '')} × ${num(o.E, 0)} ＝ <b>${vt(C.vo)}</b>${o.load === 'm' ? `<br>電流 ＝ (E<sub>a</sub>−V<sub>a</sub>)／R<sub>a</sub> ＝ (${o.Ea}−${num(C.vo, 0)})／${num(o.Ra, 2)} ＝ <b>${si(C.io, 'A')}</b>` : `<br>Q₂ がオンの時間 ＝ ${d} × ${usec(o.T)} ＝ <b>${usec(S.d * o.T)}</b>`}${eg}`;
    const a = `${cap ? 'V<sub>out</sub>' : '電圧の平均'} ＝ ${D}${cap ? 'V<sub>m</sub>' : 'E'} ＝ ${d} × ${num(o.E, 0)} ＝ <b>${vt(C.vo)}</b>`;
    if (Q.dv) {
      const L = S.L ?? Q.L;
      return `${a}<br>${S.L === undefined ? `ΔV<sub>out</sub> ＝ D(1−D)T²V<sub>m</sub>／(8LC) ＝ <b>${num(dvAt(S.d, L) * 1000, 1)} mV</b>` : `リプル率 ＝ (1−D)T²／(8LC) ＝ <b>${num((100 * (1 - S.d) * Q.T ** 2) / (8 * L * Q.C), 2)} %</b>`}${eg}`;
    }
    if (o.load === 'm') return `${a}<br>電流 ＝ (V<sub>o</sub>−E<sub>a</sub>)／R<sub>a</sub> ＝ (${num(C.vo, 0)}−${o.Ea})／${num(o.Ra, 2)} ＝ <b>${si(C.io, 'A')}</b>${eg}`;
    if (o.load === 'i') return `${a}<br>Q₁ がオンの時間 ＝ ${d} × ${usec(o.T)} ＝ <b>${usec(S.d * o.T)}</b>${eg}`;
    if (cap) return `${a}<br>オンの時間 ＝ DT ＝ <b>${usec(S.d * o.T)}</b>、オフの時間 ＝ <b>${usec((1 - S.d) * o.T)}</b>${eg}`;
    return `${a}<br>電流の平均 ＝ ${num(C.vo, 0)}／${o.R} ＝ <b>${si(C.io, 'A')}</b>${eg}`;
  }
  function say(S) {
    const t = topOf(S);
    if (t === 'boost') return S.d >= 0.7 ? 'オンを長くすると電圧はぐんと上がる。でもそのぶん、電源から大きな電流をもらっているんだ。タダでは上がらないよ。' : 'オフの間は、電源の電圧に L の電圧が上乗せされる。だから電源より高い電圧が出るんだ。';
    if (t === 'inv') return S.d < 0.5 ? 'オンが半分より短いと、出力の大きさは電源より小さい。降圧として働いているよ。' : S.d > 0.5 ? 'オンが半分より長いと、出力の大きさは電源より大きい。昇圧として働いているよ。' : 'ちょうど半分だと、出力の大きさは電源と同じになるんだ。';
    if (regenOf(S)) return 'Q₂ のオンを短くするほど、直流機から見た電圧は上がる。電源より低い電圧からでも、L のおかげで電源へ返せるんだ。';
    if (Q.dv && S.L !== undefined) return S.L < Q.L * 0.999 ? 'L が小さいと電流の上下が激しくなって、出力の電圧も揺れやすくなるよ。' : 'L を大きくすると電流の山と谷がなだらかになって、リプルが減るんだ。';
    if (Q.dv) return S.d === 0.5 ? 'ここが山のてっぺん。オンとオフが同じ長さのとき、揺れがいちばん大きいんだ。' : '山のてっぺんは真ん中。D をどちらへずらしても、揺れは小さくなるよ。';
    return 'オンで増えた分とオフで減った分が同じだから、L の電流は毎回もとに戻る。出てくる電圧は、点線の平均になるんだ。';
  }
  const rng = (S) => { const [a, b] = dr(S), k = cap || topOf(S) !== 'buck' ? 'D' : 'd'; return [range('d', `オンの割合 ${k}`, a, b, Q.step || 0.01), ...(S.L !== undefined ? [range('L', 'L', 0.3e-6, 2e-6, 0.05e-6)] : [])]; };
  return {
    h: 184, aria: 'スイッチを入れたり切ったりする直流の変換回路。電流が点で流れる', period: 4, own: '最初の値に戻す',
    s: { hold: 'auto', t: Q.d / 2, mode: Q.mode || 'buck', d: Q.d, ...(Q.slideL ? { L: Q.L } : {}) },
    clock: (S) => S.hold === 'auto',
    tabs: () => (Q.tabs ? { k: 'mode', list: Q.tabs } : null),
    onSet: (S, k) => { if (k === 'mode') S.d = Q.at?.[S.mode]?.d ?? Q.d; if (k === 'hold' && S.hold === 'auto') S.t = S.d / 2; },
    buttons: () => [{ k: 'hold', list: [['auto', '自動で<br>切り替え'], ['on', 'オンの間'], ['off', 'オフの間']] }],
    sliders: rng,
    fmt: (k, v) => (k === 'L' ? `${num(v * 1e6, 2)} µH` : num(v, Q.step && Q.step < 0.01 ? 3 : 2)),
    paths: (S) => { const p = paths(S); if (p.l2) p.l2 = [p.l2[0]]; return p; },
    svg, sws, fml, say, plot, live, cap: capText,
    calc: (S) => { const c = calc(S); if (cap) c.i.l2 = c.i.l; return c; },
    texts: (S, C) => ({ il: si(C.i0, 'A'), io: si(C.io, 'A'), vo: vt(C.vo) }),
  };
}

// 三相 3 レグ電圧形インバータ。中点 O が 0 V、負荷は平衡 Y の抵抗。s：上アームがオンなら 1
export const VEC = { 0: [0, 0, 0], 1: [1, 0, 0], 2: [1, 1, 0], 3: [0, 1, 0], 4: [0, 1, 1], 5: [0, 0, 1], 6: [1, 0, 1], 7: [1, 1, 1] };
export function inv3(v, E) {
  const s = VEC[v], n = s[0] + s[1] + s[2];
  return { s, vM: s.map((x) => E * (x - n / 3)), vMo: (E * n) / 3 - E / 2, uv: E * (s[0] - s[1]) };
}
export function invFig(Q) {
  const E = Q.E, X = [84, 134, 184], Y = [72, 110, 148], N = ['u', 'v', 'w'];
  const vec = (S) => (S.v === 'auto' ? Math.floor(S.t * 6) + 1 : S.v);
  const sg = (x) => `${x > 0 ? '＋' : ''}${num(x, 0)}`;
  function calc(S) {
    const v = vec(S), r = inv3(v, E), a = r.vM, i = {};
    N.forEach((n, k) => { i[n] = a[k]; i[`${n}h`] = r.s[k] ? a[k] : 0; i[`${n}l`] = r.s[k] ? 0 : -a[k]; });
    Object.assign(i, { p1: i.uh + i.vh + i.wh, p2: i.vh + i.wh, p3: i.wh, n1: i.ul + i.vl + i.wl, n2: i.vl + i.wl, n3: i.wl });
    return { ...r, v, i, ref: E };
  }
  const zero = (v) => v === 0 || v === 7;
  function wave(S) {
    const y = (v, m, o) => o - (34 * v) / m, x = (k) => 40 + 48.6 * k;
    const st = (f, m, o) => Array.from({ length: 6 }, (_, k) => { const q = y(f(inv3(k + 1, E)), m, o).toFixed(1); return `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${q}L${x(k + 1).toFixed(1)} ${q}`; }).join('');
    const v = vec(S), on = !zero(v);
    return `<svg viewBox="0 0 344 178" role="img" aria-label="線間電圧と相電圧の波形">${on ? `<rect class="fl-band" data-now x="${x(v - 1)}" y="4" width="48.6" height="154"/>` : ''}${[42, 122].map((o) => `<line class="fl-gr" x1="40" x2="332" y1="${o}" y2="${o}"/>`).join('')}
      <path class="fl-ca" d="${st((r) => r.uv, E, 42)}"/><path class="fl-cb" d="${st((r) => r.vM[0], E, 122)}"/>
      <text class="fl-ax" x="0" y="38">線間</text><text class="fl-ax" x="0" y="51">u−v</text><text class="fl-ax" x="0" y="118">相</text><text class="fl-ax" x="0" y="131">u−M</text>${[1, 2, 3, 4, 5, 6].map((k) => `<text class="fl-ax" x="${x(k - 0.5)}" y="172" text-anchor="middle">V${k}</text>`).join('')}</svg>`;
  }
  function hex(S) {
    const v = vec(S), P = (k, r) => [172 + r * Math.cos(((k - 1) * Math.PI) / 3), 84 - r * Math.sin(((k - 1) * Math.PI) / 3)].map((z) => z.toFixed(1));
    return `<svg viewBox="0 0 344 168" role="img" aria-label="電圧ベクトルの六角形"><path class="fl-gr" fill="none" d="M${[1, 2, 3, 4, 5, 6].map((k) => P(k, 62).join(' ')).join('L')}Z"/>${[1, 2, 3, 4, 5, 6].map((k) => { const [a, b] = P(k, 62), [c, d] = P(k, 76), on = k === v; return `<line class="${on ? 'fl-vec' : 'fl-gr'}" x1="172" y1="84" x2="${a}" y2="${b}"/>${on ? `<circle class="fl-pt" cx="${a}" cy="${b}" r="5"/>` : ''}<text class="fl-ax${on ? ' fl-hl' : ''}" x="${c}" y="${+d + 4}" text-anchor="${k === 1 || k === 2 || k === 6 ? 'start' : 'end'}">V${k}(${VEC[k].join('')})</text>`; }).join('')}<circle class="${zero(v) ? 'fl-pt' : 'fl-f'}" cx="172" cy="84" r="${zero(v) ? 6 : 3}"/><text class="fl-ax${zero(v) ? ' fl-hl' : ''}" x="172" y="104" text-anchor="middle">V0・V7</text></svg>`;
  }
  const fml = (S, C) => (Q.plot === 'rms'
    ? `線間電圧の実効値 ＝ √(2／3) × ${E} ＝ <b>${num(Math.sqrt(2 / 3) * E, 0)} V</b>（120° ぶんだけ ${E} V が出る）<br>相電圧の実効値 ＝ その 1／√3 ＝ <b>${num((Math.SQRT2 / 3) * E, 0)} V</b>`
    : zero(C.v) ? 'どの線の間も 0 V ＝ <b>零ベクトル</b>' : `1 本だけの相 ＝ ${E} × 2／3 ＝ <b>${num((E * 2) / 3, 0)} V</b><br>並んだ 2 本の相 ＝ ${E} × 1／3 ＝ <b>${num(E / 3, 0)} V</b><br>M の電位 ＝ <b>${sg(C.vMo)} V</b>（電源の真ん中が 0 V）`) + note(`負荷は抵抗として描いている（モーターだと電流が遅れる）${Q.eg ? `。${Q.eg}` : ''}`);
  return {
    h: 216, aria: '三相 3 レグインバータと Y 結線の負荷。電流が点で流れる', period: 9, own: '最初に戻す',
    s: { v: Q.v, t: 0.02 }, clock: (S) => S.v === 'auto',
    paths: () => ({
      p1: [`M24 110V20H${X[0]}`], p2: [`M${X[0]} 20H${X[1]}`], p3: [`M${X[1]} 20H${X[2]}`],
      n3: [`M${X[2]} 200H${X[1]}`, ' fl-b'], n2: [`M${X[1]} 200H${X[0]}`, ' fl-b'], n1: [`M${X[0]} 200H24V110`, ' fl-b'],
      ...Object.fromEntries(N.flatMap((n, k) => [[`${n}h`, [`M${X[k]} 20V${Y[k]}`]], [`${n}l`, [`M${X[k]} ${Y[k]}V200`, ' fl-b']], [n, [k === 1 ? `M${X[k]} ${Y[k]}H318` : `M${X[k]} ${Y[k]}H318V110`]]])),
    }),
    svg: () => `${ln('M24 106V20H184M24 113V200H184')}${batV(24, 106)}${tx(34, 98, `${E} V`)}${N.map((n, k) => `${ln(`M${X[k]} 20V32M${X[k]} 56V160M${X[k]} 184V200M${X[k]} ${Y[k]}H236M264 ${Y[k]}H318`)}${sw(`${n}h`, X[k], 32, true)}${sw(`${n}l`, X[k], 160, true)}${dot(X[k], Y[k])}${resH(236, Y[k])}${tx(224, Y[k] - 6, n, 'end')}${tx(272, Y[k] - 6, '', 'start', 'fl-l', `v${n}`)}`).join('')}${ln('M318 72V148')}${dot(318, 110)}${tx(338, 128, 'M', 'end')}${tx(338, 190, '', 'end', 'fl-l', 'vmo')}`,
    calc,
    sws: (S, C) => Object.fromEntries(N.flatMap((n, k) => [[`${n}h`, !!C.s[k]], [`${n}l`, !C.s[k]]])),
    texts: (S, C) => ({ vu: `${sg(C.vM[0])} V`, vv: `${sg(C.vM[1])} V`, vw: `${sg(C.vM[2])} V`, vmo: `M の電位 ${sg(C.vMo)} V` }),
    buttons: () => [{ k: 'v', list: [[1, 'V1'], [2, 'V2'], [3, 'V3'], [4, 'V4'], [5, 'V5'], [6, 'V6'], [0, 'V0'], [7, 'V7'], ['auto', '順番に']] }],
    cap: (S, C) => `V${C.v}（${C.s.join(', ')}）：${zero(C.v) ? `3相とも${C.v ? '上' : '下'}。電流は流れない` : `${N.filter((_, k) => C.s[k]).join('・')} が上、${N.filter((_, k) => !C.s[k]).join('・')} が下`}`,
    fml,
    key: (S, C) => C.v,
    say: (S, C) => (zero(C.v) ? '3本とも同じ側だと、負荷にかかる電圧がない。大きさ 0 のベクトルになるんだ。'
      : S.v === 'auto' ? '1つずつ切り替えるだけで、60° ずつ向きが変わっていく。これで回る磁界が作れるんだ。'
        : '2本が並んだ側は抵抗が半分になる。だから電圧は 2：1 に分かれて、1本だけの相に大きくかかるよ。'),
    plot: Q.plot === 'hex' ? hex : wave,
  };
}
