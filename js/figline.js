// 1.65.0 解説の動く図：単相3線式・力率改善・配電線の電圧・フェランチ現象
// 交流なので、点の向きは「ある瞬間の向き」、太さと速さは大きさ（実効値）を表す
import { ln, tx, dot, resV, resH, coilH, coilV, capV, gnd, num, note, range, bars } from './figflow.js';

// 単相3線式。i1・i2：100 V の負荷の電流、i3：200 V の負荷の電流、r・rn：電圧線・中性線の抵抗
// 返り値の n は中性線の電流（負荷から電源への向きが正）。切れたときは、負荷を 100 V で i1・i2 が流れる抵抗と見なす
export function wire3({ E = 100, r, rn, i1, i2, i3 = 0, mode = 'n' }) {
  if (mode === 'cut') {
    const R1 = 100 / i1, R2 = 100 / i2, i = (2 * E) / (R1 + R2 + 2 * r);
    return { a: i, b: i, n: 0, m: 0, i1: i, i2: i, va: i * R1, vb: i * R2, loss: 2 * i * i * r };
  }
  const bal = mode === 'bal', a = bal ? (i1 + i2) / 2 : i1 + i3, b = bal ? a : i2 + i3, n = a - b;
  return { a, b, n, m: bal ? (i1 - i2) / 2 : 0, i1, i2, va: E - a * r - n * rn, vb: E - b * r + n * rn, loss: a * a * r + b * b * r + n * n * rn };
}
export function wire3Fig(Q) {
  const A = (x) => (Math.abs(x) < 0.05 ? '0 A' : `${num(Math.abs(x), 1)} A`), T = 38, M = 106, B = 174, xl = 214, xb = 292;
  const calc = (S) => {
    const c = wire3({ ...Q, ...S });
    return { ...c, ref: 100, i: { a: c.a, b: c.b, n: c.n, p: c.i1, q: c.i2, w: Q.i3 || 0, m: 2 * c.m, u: c.m, l: c.m } };
  };
  return {
    h: 206, aria: '単相3線式の配電線。3 本の線の電流が点で流れる', own: '最初の値に戻す', s: { mode: Q.mode || 'n', i1: Q.i1, i2: Q.i2 },
    tabs: () => (Q.i3 ? null : { k: 'mode', list: [['n', 'そのまま'], ['bal', 'バランサあり'], ['cut', '中性線が<br>切れたら']] }),
    sliders: () => [range('i1', '負荷 1', Q.i3 ? 0 : 5, 100, 1), range('i2', '負荷 2', Q.i3 ? 0 : 5, 100, 1)],
    fmt: (k, v) => `${num(v, 0)} A`,
    paths: (S) => ({
      a: [`M30 ${M}V${T}H${xl}`], b: [`M${xl} ${B}H30V${M}`, ' fl-b'], n: [`M${xl} ${M}H30`, ' fl-c'], p: [`M${xl} ${T}V${M}`], q: [`M${xl} ${M}V${B}`, ' fl-b'],
      ...(Q.i3 ? { w: [`M${xl} ${T}H${xb}V${B}H${xl}`] } : {}),
      ...(S.mode === 'bal' ? { m: [`M${xl} ${M}H${xb}`, ' fl-c'], u: [`M${xb} ${M}V${T}H${xl}`, ' fl-c'], l: [`M${xb} ${M}V${B}H${xl}`, ' fl-c'] } : {}),
    }),
    svg: (S) => `${ln(`M30 ${T + 10}V${T}H${xl}V${T + 20}M${xl} ${T + 48}V${M}${S.mode === 'cut' ? `M30 ${M}H138M154 ${M}H${xl}` : `H30`}M30 ${T + 58}V${M + 10}M30 ${B - 10}V${B}H${xl}V${M + 48}M${xl} ${M + 20}V${M}`)}${coilV(30, T + 10)}${coilV(30, M + 10)}${resH(94, T)}${resH(94, M)}${resH(94, B)}${resV(xl, T + 20)}${resV(xl, M + 20)}${dot(30, M)}${dot(xl, M)}
      ${S.mode === 'cut' ? '<path class="fl-x" d="M139 99L153 113M153 99L139 113"/>' : ''}
      ${S.mode === 'bal' ? `${ln(`M${xl} ${T}H${xb}V${T + 10}M${xb} ${T + 58}V${M + 10}M${xb} ${B - 10}V${B}H${xl}M${xl} ${M}H${xb}`)}${coilV(xb, T + 10)}${coilV(xb, M + 10)}${dot(xb, M)}${dot(xl, T)}${dot(xl, B)}${tx(340, 22, 'バランサ', 'end')}${tx(xb + 12, 76, '', 'start', 'fl-l', 'bu')}${tx(xb + 12, 144, '', 'start', 'fl-l', 'bu')}` : ''}
      ${Q.i3 ? `${ln(`M${xl} ${T}H${xb}V92M${xb} 120V${B}H${xl}`)}${resV(xb, 92)}${dot(xl, T)}${dot(xl, B)}${tx(xb + 10, 110, `${Q.i3} A`)}${tx(xb, 22, '負荷 3（200 V）', 'middle')}` : ''}
      ${tx(44, T + 38, `${Q.E || 100} V`)}${tx(44, M + 40, `${Q.E || 100} V`)}${tx(108, T - 12, '', 'middle', 'fl-l', 'a')}${tx(108, M - 12, '', 'middle', 'fl-l', 'n')}${tx(108, B + 22, '', 'middle', 'fl-l', 'b')}
      ${tx(xl - 12, T + 38, '', 'end', 'fl-l', 'p')}${tx(xl - 12, M + 38, '', 'end', 'fl-l', 'q')}${tx(60, M + 18, '中性線', 'start', 'fl-l2')}`,
    calc,
    texts: (S, C) => ({ a: A(C.a), b: A(C.b), n: S.mode === 'cut' ? '0 A' : Math.abs(C.n) < 0.05 ? '0 A' : `${C.n > 0 ? '← ' : ''}${A(C.n)}${C.n < 0 ? ' →' : ''}`, p: A(C.i1), q: A(C.i2), bu: A(C.m) }),
    fml: (S, C) => {
      const eg = Q.eg ? note(Q.eg) : '';
      if (S.mode === 'cut') return `200 V に 2 つの負荷が直列 → 電流は同じ <b>${A(C.a)}</b><br>電圧は抵抗の比で分かれて <b>${num(C.va, 0)} V</b> と <b>${num(C.vb, 0)} V</b>${note('負荷は、100 V のとき上の電流が流れる抵抗として計算')}${eg}`;
      const E = Q.E || 100, sg = C.n >= 0 ? '−' : '＋', sh = C.n >= 0 ? '＋' : '−', n = num(Math.abs(C.n), 1);
      const v = `上の電圧 ＝ ${E} − ${num(Q.r, 2)}×${num(C.a, 1)} ${sg} ${num(Q.rn, 2)}×${n} ＝ <b>${num(C.va, 1)} V</b><br>下の電圧 ＝ ${E} − ${num(Q.r, 2)}×${num(C.b, 1)} ${sh} ${num(Q.rn, 2)}×${n} ＝ <b>${num(C.vb, 1)} V</b>`;
      if (Q.i3) return `${v}<br>一次電流 ＝ ${E}×(${num(C.a, 0)}＋${num(C.b, 0)})／6 600 ＝ <b>${num((E * (C.a + C.b)) / 6600, 2)} A</b>`;
      const c0 = wire3({ ...Q, ...S, mode: 'n' });
      return S.mode === 'bal' ? `バランサの電流 ＝ 差の半分 ＝ <b>${A(C.m)}</b>、電圧線はどちらも <b>${A(C.a)}</b><br>線路の損失 ＝ <b>${num(C.loss, 0)} W</b>（つなぐ前 ${num(c0.loss, 0)} W から ${num(c0.loss - C.loss, 0)} W 減る）${eg}` : `中性線の電流 ＝ 差 ＝ <b>${A(C.n)}</b><br>線路の損失 ＝ ${num(Q.r, 2)}×(${num(C.a, 0)}²＋${num(C.b, 0)}²)＋${num(Q.rn, 2)}×${num(Math.abs(C.n), 0)}² ＝ <b>${num(C.loss, 0)} W</b>${eg}`;
    },
    cap: () => '点の向きは、ある瞬間の電流の向き',
    say: (S, C) => {
      if (S.mode === 'cut') { const h = Math.max(C.va, C.vb); return h > 110 ? '電流の少ない側（抵抗の大きい側）に電圧が集まる。100 V 用の機器には高すぎて、焼けてしまうことがあるんだ。' : '左右がつり合っていれば、切れても 100 V ずつのまま。つり合いがくずれると危ないんだ。'; }
      if (S.mode === 'bal') return Math.abs(C.m) < 0.05 ? 'もともとつり合っているから、バランサの出番はないよ。' : 'バランサが差を半分ずつ分け直すから、中性線は 0 になる。電線の損も減るんだ。';
      return Math.abs(C.n) < 0.05 ? '上と下が同じだと、中性線の電流は打ち消し合って 0 になるよ。' : C.n > 0 ? '上の負荷のほうが大きいから、余った分が中性線を通って電源へ帰るんだ。' : '下の負荷のほうが大きいから、足りない分を中性線が電源から運んでくるんだ。';
    },
    plot: (S, C) => bars([{ t: '上の電圧', v: C.va, s: `${num(C.va, 1)} V` }, { t: '下の電圧', v: C.vb, s: `${num(C.vb, 1)} V`, c: ' fl-b' }], 200, [Q.E || 100, `${Q.E || 100} V`]),
  };
}

// 力率改善。p・pf：前からの負荷（kW・遅れ力率）、add：増やす負荷（unit が kW か kVA）、qc：コンデンサ（kvar）
export function pfix({ p, pf, add = 0, addPf = 1, unit = 'kW', qc = 0 }) {
  const tan = (c) => Math.sqrt(1 - c * c) / c, pa = unit === 'kVA' ? add * addPf : add;
  const P = p + pa, Q = p * tan(pf) + pa * tan(addPf), q = Q - qc;
  return { P, Q, q, s: Math.hypot(P, q), s0: Math.hypot(P, Q), pf: P / Math.hypot(P, q) };
}
export function pfixFig(Q) {
  const k = (x, d = 0) => num(x, d), u = Q.unit === 'kVA' ? 'kV·A' : 'kW';
  const calc = (S) => { const c = pfix({ ...Q, ...S }); return { ...c, ref: Q.cap, i: { p: c.P, qs: c.q, ql: c.Q, qc: S.qc } }; };
  const over = (C) => C.s > Q.cap * 1.0005;
  return {
    h: 178, aria: '変圧器・負荷・コンデンサのつながり。有効分と無効分が点で流れる', own: '最初の値に戻す', s: { add: Q.add, qc: Q.qc },
    sliders: () => [range('add', '増やす負荷', 0, Q.addMax, 1), range('qc', 'コンデンサ', 0, Q.qcMax, 1)],
    fmt: (n, v) => (n === 'qc' ? `${k(v, v % 1 ? 1 : 0)} kvar` : `${k(v, v % 1 ? 1 : 0)} ${u}`),
    paths: () => ({ p: ['M20 50H300'], qs: ['M20 82H204', ' fl-b'], ql: ['M204 82H300', ' fl-b'], qc: ['M204 142V82', ' fl-b'] }),
    svg: () => `<rect class="fl-w fl-box" x="296" y="34" width="42" height="64" rx="4"/>${tx(317, 70, '負荷', 'middle')}<circle class="fl-w fl-none" cx="96" cy="66" r="29"/><circle class="fl-w fl-none" cx="122" cy="66" r="29"/>${tx(109, 28, `変圧器 ${k(Q.cap)} kV·A`, 'middle')}
      ${ln('M204 82V130M204 136V150')}${capV(204, 130)}${gnd(204, 150)}${tx(222, 140, 'コンデンサ')}${tx(222, 156, '', 'start', 'fl-l', 'qc')}
      ${tx(238, 44, '', 'middle', 'fl-l', 'p')}${tx(246, 104, '', 'middle', 'fl-l', 'ql')}${tx(44, 108, '', 'middle', 'fl-l', 'qs')}${tx(2, 34, '電源', 'start', 'fl-l2')}`,
    calc,
    texts: (S, C) => ({ p: `${k(C.P)} kW`, ql: `${k(C.Q)} kvar`, qs: `${k(C.q)} kvar`, qc: `${k(S.qc)} kvar` }),
    cap: () => '青：有効電力　オレンジ：無効電力（遅れ）',
    fml: (S, C) => `変圧器の皮相電力 ＝ √(${k(C.P)}²＋(${k(C.Q)}−${k(S.qc)})²) ＝ <b>${k(C.s)} kV·A</b>（容量 ${k(Q.cap)}）<br>力率 ＝ ${k(C.P)}／${k(C.s)} ＝ <b>${C.q < -0.5 ? '進み ' : ''}${num(C.pf, 2)}</b>${Q.eg ? note(Q.eg) : ''}`,
    say: (S, C) => (C.q < -0.5 ? 'コンデンサを入れすぎると、今度は進みになって無効電力が逆に流れる。また変圧器の負担が増えるよ。'
      : over(C) ? '変圧器の容量をこえている（過負荷）。コンデンサで無効電力を肩代わりしてあげよう。'
        : S.qc === 0 ? '無効電力も全部、変圧器が運んでいる状態だよ。' : 'コンデンサが負荷のすぐそばで無効電力を出すから、変圧器が運ぶ分が減る。空いた分だけ負荷を増やせるんだ。'),
    plot: (S, C) => {
      const mx = pfix({ ...Q, add: Q.addMax, qc: 0 }), z = Math.min(262 / Math.max(Q.cap, mx.P), 112 / mx.Q), X = (p) => 44 + p * z, y0 = 128, Y = (q) => y0 - q * z, r = Q.cap * z, pt = (a) => `${(44 + r * Math.cos(a)).toFixed(1)} ${(y0 - r * Math.sin(a)).toFixed(1)}`, top = Math.asin(Math.min(1, 118 / r)), bt = -Math.asin(Math.min(1, 52 / r));
      return `<svg viewBox="0 0 344 198" role="img" aria-label="電力の三角形と変圧器の容量の円"><path class="fl-area" d="M44 ${(y0 + Math.min(52, r)).toFixed(1)}L${pt(bt)}A${r} ${r} 0 0 0 ${pt(top)}L44 ${Math.max(10, y0 - r * Math.sin(top))}Z"/><path class="fl-tan" d="M${pt(bt)}A${r} ${r} 0 0 0 ${pt(top)}"/><line class="fl-gr" x1="44" x2="330" y1="${y0}" y2="${y0}"/><line class="fl-gr" x1="44" x2="44" y1="8" y2="${y0}"/>
        <path class="fl-gr2" d="M44 ${y0}L${X(C.P)} ${Y(C.Q)}"/><path class="fl-ca" d="M44 ${y0}H${X(C.P)}"/><path class="fl-cb" d="M${X(C.P)} ${y0}V${Y(C.q)}"/><path class="fl-now" d="M${X(C.P)} ${Y(C.q)}V${Y(C.Q)}"/><path class="fl-vec${over(C) ? ' fl-b' : ''}" d="M44 ${y0}L${X(C.P)} ${Y(C.q)}"/><circle class="fl-pt${over(C) ? ' fl-b' : ''}" cx="${X(C.P)}" cy="${Y(C.q)}" r="5"/>
        <text class="fl-ax" x="${X(C.P / 2)}" y="${y0 + (C.q < 0 ? -6 : 16)}" text-anchor="middle">有効電力 ${k(C.P)} kW</text><text class="fl-ax" x="38" y="20" text-anchor="end">無効</text><text class="fl-ax" x="38" y="33" text-anchor="end">電力</text><text class="fl-ax fl-hl" x="338" y="194" text-anchor="end">点線の円の内側なら、変圧器に収まる</text></svg>`;
    },
  };
}

// 三相の配電線。sec：区間ごとの { R, X }（Ω）、loads：区間の終わりの { I, pf }（A・遅れ力率）、pv：最後の点の発電（A・力率 1）、qa：最後の点のコンデンサの電流（A）
// 近似式 ΔV ＝ √3(R·I有効 ＋ X·I無効)
export function feeder({ V, sec, loads, pv = 0, qa = 0 }) {
  const ip = loads.map((l) => l.I * l.pf), iq = loads.map((l) => l.I * Math.sqrt(1 - l.pf ** 2)), n = sec.length;
  ip[n - 1] -= pv;
  iq[n - 1] -= qa;
  const out = [];
  let v = V;
  for (let k = 0; k < n; k++) {
    const p = ip.slice(k).reduce((a, b) => a + b, 0), q = iq.slice(k).reduce((a, b) => a + b, 0), dv = Math.sqrt(3) * (sec[k].R * p + sec[k].X * q);
    v -= dv;
    out.push({ p, q, dv, v });
  }
  return { out, ip, iq };
}
export function feederFig(Q) {
  const n = Q.sec.length, X = n === 2 ? [34, 172, 302] : [34, 280], nm = n === 2 ? ['S', 'A', 'B'] : ['送電端', '受電端'], r3 = Math.sqrt(3);
  const loadsOf = (S) => Q.loads.map((l, k) => (k === n - 1 ? { I: S.ib ?? l.I, pf: S.pf ?? l.pf } : l));
  const qaOf = (S) => (S.qc ? S.qc / (r3 * Q.V / 1000) : 0);
  const calc = (S) => {
    const c = feeder({ V: Q.V, sec: Q.sec, loads: loadsOf(S), pv: S.pv || 0, qa: qaOf(S) }), i = {};
    c.out.forEach((o, k) => { i[`p${k}`] = o.p; i[`q${k}`] = o.q; });
    c.ip.forEach((x, k) => { i[`lp${k}`] = x; i[`lq${k}`] = c.iq[k]; });
    return { ...c, i, ref: Q.ref };
  };
  const V = (v) => (Q.kv ? `${num(v / 1000, 2)} kV` : `${num(v, 0)} V`);
  const SL = { ib: ['B の電流', 0, 200, 5], pf: ['B の力率', 0.5, 1, 0.05], pv: ['太陽光の発電', 0, 200, 5], qc: ['コンデンサ', 0, 1500, 50] };
  const show = (x) => (Math.abs(x) < 0.05 ? '0' : num(x, 0));
  return {
    h: 128, aria: '配電線の電流の有効分と無効分。点で流れる', own: '最初の値に戻す', s: { ...Q.start },
    sliders: () => Object.keys(Q.start).map((k) => range(k, ...(k === 'pf' && n < 2 ? ['負荷の力率', ...SL.pf.slice(1)] : SL[k]))),
    fmt: (k, v) => (k === 'pf' ? num(v, 2) : k === 'qc' ? `${num(v, 0)} kvar` : `${num(v, 0)} A`),
    paths: () => Object.fromEntries(Q.sec.flatMap((_, k) => [[`p${k}`, [`M${X[k]} 36H${X[k + 1]}`]], [`q${k}`, [`M${X[k]} 60H${X[k + 1]}`, ' fl-b']], [`lp${k}`, [`M${X[k + 1]} 36V108`]], [`lq${k}`, [`M${X[k + 1]} 60H${X[k + 1] + 14}V108`, ' fl-b']]])),
    svg: () => `${ln(`M${X[0]} 26V70`)}${X.slice(1).map((x) => ln(`M${x} 26V44`)).join('')}${X.map((x, k) => tx(x, 18, nm[k], 'middle')).join('')}
      ${Q.sec.map((_, k) => `${tx((X[k] + X[k + 1]) / 2 - 4, 30, '', 'middle', 'fl-l', `p${k}`)}${tx((X[k] + X[k + 1]) / 2 - 4, 80, '', 'middle', 'fl-l', `q${k}`)}`).join('')}
      ${X.slice(1).map((x, k) => tx(x + 7, 124, Q.names?.[k] || '負荷', 'middle', 'fl-l2')).join('')}`,
    calc,
    texts: (S, C) => Object.fromEntries(C.out.flatMap((o, k) => [[`p${k}`, `${o.p < -0.05 ? '← ' : ''}${show(Math.abs(o.p))} A`], [`q${k}`, `${o.q < -0.05 ? '← ' : ''}${show(Math.abs(o.q))} A`]])),
    cap: () => '青：有効分　オレンジ：無効分（遅れ）',
    fml: (S, C) => {
      const nn = ['S–A', 'A–B'];
      if (Q.kv) return `電圧降下 ＝ (${Q.sec[0].R}×2 000＋${Q.sec[0].X}×(1 500−${num(S.qc, 0)}))／22 ＝ <b>${num(C.out[0].dv, 0)} V</b><br>受電端の電圧 ＝ <b>${V(C.out[0].v)}</b>${S.qc ? `（コンデンサなしより <b>${num(Q.sec[0].X * S.qc * 1000 / Q.V, 0)} V</b> 高い）` : ''}`;
      return `${C.out.map((o, k) => `${n > 1 ? `${nn[k]} の` : ''}電圧降下 ＝ √3×(${num(Q.sec[k].R, Q.sec[k].R % 1 ? 1 : 0)}×${num(o.p, 0)}＋${num(Q.sec[k].X, Q.sec[k].X % 1 ? 1 : 0)}×${num(o.q, 0)}) ＝ <b>${num(o.dv, 0)} V</b>`).join('<br>').replace(/×(−[\d ]+)/g, '×($1)')}<br>${nm[n]}${n > 1 ? ' ' : ''}の電圧 ＝ <b>${V(C.out[n - 1].v)}</b>${Q.eg ? note(Q.eg) : ''}`;
    },
    say: (S, C) => {
      const o = C.out[n - 1];
      if (S.pv !== undefined) return o.v > Q.V ? 'B の電圧が、変電所より高くなった。電流が逆向きだと、線路では電圧が「上がって」いくんだ。' : C.out.some((x) => x.p < -0.05) ? '余った電気が逆向きに流れ始めた。その区間では、進むほど電圧が上がっているよ。' : '発電が少ないうちは、ふだんと同じ。変電所から離れるほど電圧が下がるよ。';
      if (S.qc !== undefined) return o.q < -0.05 ? '入れすぎると無効分が逆向きになって、受電端の電圧がさらに上がっていくよ。' : 'コンデンサが無効分を出すほど、線路を通る無効分が減る。X の大きい線路では、これが電圧によく効くんだ。';
      return S.pf >= 0.95 ? '力率がいいと無効分がほとんどない。同じ電流でも、電圧の下がり方が小さくなるよ。' : n < 2 ? '同じ電流でも、力率が悪いと無効分が増える。無効分はリアクタンスで電圧を下げるので、降下が大きくなるよ。' : 'S–A 間には、A と B の両方の電流が流れる。だから手前の区間のほうが、電圧が大きく下がるんだ。';
    },
    plot: (S, C) => {
      const vs = [Q.V, ...C.out.map((o) => o.v)], [lo, hi] = Q.yr, Y = (v) => 14 + 74 * (1 - (v - lo) / (hi - lo));
      return `<svg viewBox="0 0 344 116" role="img" aria-label="場所ごとの電圧"><line class="fl-gr" x1="${X[0]}" x2="${X[n]}" y1="${Y(Q.V)}" y2="${Y(Q.V)}"/><path class="fl-ca" d="M${vs.map((v, k) => `${X[k]} ${Y(v).toFixed(1)}`).join('L')}"/>${vs.map((v, k) => `<circle class="fl-pt" cx="${X[k]}" cy="${Y(v).toFixed(1)}" r="4.5"/><text class="fl-ax fl-hl" x="${k ? X[k] : 8}" y="${(Y(v) + (Y(v) > 74 || (k && v > vs[k - 1]) ? -9 : 18)).toFixed(1)}" text-anchor="${k ? 'middle' : 'start'}">${V(v)}</text>`).join('')}${X.map((x, k) => `<text class="fl-ax" x="${x}" y="112" text-anchor="middle">${nm[k]}</text>`).join('')}</svg>`;
    },
  };
}

// π 形等価回路の 1 相分。x（Ω）・b（mS、両端の合計）は線路の長さに比例。p：負荷（MW、力率 1 の抵抗。66 kV 換算）、rc：受電端の分路リアクトルが受電端側の b/2 を打ち消す割合
export function ferranti({ vs, x, b, len = 1, p = 0, rc = 0 }) {
  const X = x * len, h = (b * len) / 2000, g = p / vs ** 2;
  const re = 1 - X * h * (1 - rc), im = X * g, vr = vs / Math.hypot(re, im); // Vs ＝ Vr{1 − X(b/2)(1−rc) ＋ jXg}
  const kA = 1000 / Math.sqrt(3), c1 = vs * kA * h, c2 = vr * kA * h, il = vr * kA * Math.hypot(h * (1 - rc), g);
  // 送電端の電流 ＝ jh·Vs ＋ (g ＋ jh(1−rc))·Vr。Vr を基準の向きにとる
  const vsr = vr * re, vsi = vr * im, isr = kA * (-h * vsi + g * vr), isi = kA * (h * vsr + h * (1 - rc) * vr);
  return { vr, c1, c2, cr: c2 * rc, ig: vr * kA * g, il, is: Math.hypot(isr, isi) };
}
export function ferrantiFig(Q) {
  const rcOn = Q.start.rc !== undefined, A = (x) => `${num(x, 1)} A`;
  const calc = (S) => { const c = ferranti({ ...Q, ...S }); return { ...c, ref: Q.ref ?? 45, i: { s: c.is, l: c.il, c1: c.c1, c2: c.c2, e: rcOn ? -c.cr : c.ig } }; };
  const SL = { len: ['線路の長さ', 0.2, 2, 0.05], p: ['負荷', 0, 15, 0.5], rc: ['リアクトル', 0, 100, 5] };
  return {
    h: 156, aria: '長い送電線の等価回路。充電電流が点で流れる', own: '最初の値に戻す', s: { ...Q.start },
    calc: (S) => calc({ ...S, rc: (S.rc || 0) / 100 }),
    sliders: () => Object.keys(Q.start).map((k) => range(k, ...SL[k])),
    fmt: (k, v) => (k === 'len' ? `${num(v, 2)} 倍` : k === 'p' ? `${num(v, 1)} MW` : `${num(v, 0)} %`),
    paths: () => ({ s: ['M12 40H74'], l: ['M74 40H236'], c1: ['M74 40V132', ' fl-c'], c2: ['M236 40V132', ' fl-c'], e: ['M236 40H286V132', ' fl-b'] }),
    svg: () => `${ln('M12 40H131M179 40H286M74 40V88M74 94V132M236 40V88M236 94V132')}${coilH(131, 40)}${capV(74, 88)}${capV(236, 88)}${gnd(74, 132)}${gnd(236, 132)}${dot(74, 40)}${dot(236, 40)}${ln('M286 40V70M286 118V132')}${rcOn ? coilV(286, 70) : ln('M286 70V80M286 108V118') + resV(286, 80)}${gnd(286, 132)}
      ${tx(155, 26, '', 'middle', 'fl-l', 'x')}${tx(155, 62, '', 'middle', 'fl-l', 'l')}${tx(88, 84, '', 'start', 'fl-l', 'c1')}${tx(222, 84, '', 'end', 'fl-l', 'c2')}${tx(297, 98, '', 'start', 'fl-l', 'e')}${tx(12, 26, '送電端')}${tx(338, 26, '受電端', 'end')}${tx(6, 62, '', 'start', 'fl-l', 'is')}`,
    texts: (S, C) => ({ x: `X ＝ ${num(Q.x * S.len, Q.x < 20 ? 2 : 0)} Ω`, l: A(C.il), c1: A(C.c1), c2: A(C.c2), e: rcOn ? A(C.cr) : S.p ? A(C.ig) : '0 A', is: A(C.is) }),
    cap: () => (rcOn ? '緑：充電電流　オレンジ：リアクトル' : '緑：充電電流　オレンジ：負荷の電流'),
    fml: (S, C) => {
      const xb = (Q.x * S.len * Q.b * S.len) / 2000, r = (S.rc || 0) / 100;
      return (S.p ? `受電端の電圧 ＝ <b>${num(C.vr, 1)} kV</b>（送電端 ${num(Q.vs, 1)} kV）` : `V<sub>r</sub> ＝ V<sub>s</sub>／(1−XB／2${r ? `×${num(1 - r, 2)}` : ''}) ＝ ${num(Q.vs, 1)}／${num(1 - xb * (1 - r), 3)} ＝ <b>${num(C.vr, 1)} kV</b>`)
        + `<br>送電端の電流 ＝ <b>${A(C.is)}</b>${S.p ? '（向きのちがう電流なので、ただの足し算にはならない）' : r ? '' : `（${num(C.c1, 1)}＋${num(C.c2, 1)}）`}${Q.eg ? note(Q.eg) : ''}`;
    },
    say: (S, C) => {
      if (S.rc) return C.vr > Q.vs + 0.05 ? 'リアクトルが、充電電流の一部をすぐそばで出してくれる。線路を通る電流が減って、上がり方が小さくなったよ。' : 'きれいに打ち消し合って、線路の電流が 0 に。電圧も送電端と同じに戻ったんだ。';
      if (S.p) return C.vr > Q.vs + 0.05 ? '負荷がつながると電圧が下がり始めた。それでもまだ、充電電流の効果が勝っているよ。' : '負荷が重くなると、ふつうの電圧降下のほうが勝つ。フェランチ現象が出るのは、負荷が軽いときだけなんだ。';
      return S.len > 1.3 ? '長くなると X も静電容量も増えるから、上がり方はどんどん急になるよ。' : S.len < 0.7 ? '短い線路だと、受電端の電圧はほとんど上がらない。長い線路ならではの現象なんだ。' : '進みの充電電流が線路の X を通ると、電圧は下がらずに上がるんだ。';
    },
    plot: (S, C) => bars([{ t: '送電端', v: Q.vs, s: `${num(Q.vs, 1)} kV` }, { t: '受電端', v: C.vr, s: `${num(C.vr, 1)} kV`, c: C.vr > Q.vs + 0.05 ? ' fl-b' : '' }], 100, [Q.vs, '送電端の電圧']),
  };
}
