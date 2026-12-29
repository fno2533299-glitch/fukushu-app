// 1.65.0 解説の動く図：ソース接地の大信号・リニアレギュレータ（シリーズ／LDO）・R-2R ラダー
// MOS は講義の書き方（飽和 I ＝ K(V_GS−V_T)²、非飽和 I ＝ K{2(V_GS−V_T)V_DS−V_DS²}。チャネル長変調なし）
import { ln, tx, dot, resV, resH, batV, gnd, num, note, range, bars } from './figflow.js';

const F = { K: 1e-4, RL: 50e3, VDD: 3 };
// ソース接地の動作点。zone：off 遮断・sat 飽和・tri 非飽和
export function csOp(vgs, vt = 0.5, { K, RL, VDD } = F) {
  const x = vgs - vt, a = RL * K;
  if (x <= 0) return { id: 0, vds: VDD, zone: 'off' };
  const v = VDD - a * x * x;
  if (v >= x) return { id: K * x * x, vds: v, zone: 'sat' };
  const b = 1 + 2 * a * x, vds = (b - Math.sqrt(b * b - 4 * a * VDD)) / (2 * a);
  return { id: (VDD - vds) / RL, vds, zone: 'tri' };
}
// 飽和領域でいられる V_GS の幅（V_T からどこまで上げられるか）
export const csWidth = ({ K, RL, VDD } = F) => (-1 + Math.sqrt(1 + 4 * K * RL * VDD)) / (2 * K * RL);
const ZN = { off: '遮断', sat: '飽和', tri: '非飽和' };

export function csFig(Q) {
  const w = csWidth(), vin = (S, t) => S.vb + S.a * Math.sin(2 * Math.PI * t), at = (S) => csOp(vin(S, S.t), S.vt);
  const calc = (S) => {
    const o = at(S), a = S.vb - S.a < S.vt - 0.005 ? 'off' : '', b = S.vb + S.a > S.vt + w + 0.005 ? 'tri' : '';
    return { ...o, vgs: vin(S, S.t), lo: a, hi: b, ref: F.VDD / F.RL, i: { d: o.id } };
  };
  const X = (v) => 30 + (124 * v) / 1.6, Y = (v) => 112 - (98 * v) / 3, XT = (t) => 196 + 136 * t;
  return {
    h: 186, aria: 'ソース接地増幅回路。ドレイン電流が点で流れる', period: 3.2, own: '最初の値に戻す', s: { vb: Q.vb, a: Q.a, vt: Q.vt ?? 0.5 },
    clock: (S) => S.a > 0,
    sliders: () => [range('vb', 'バイアス', 0, 1.6, 0.01), range('a', '入力の振幅', 0, 1, 0.01)],
    buttons: () => (Q.vts ? [{ k: 'vt', list: [[0.5, 'V<sub>T</sub> 0.50 V'], [0.3, 'V<sub>T</sub> 0.30 V']] }] : []),
    fmt: (k, v) => `${num(v, 2)} V`,
    paths: () => ({ d: ['M176 18V104H166V128H176V172'] }),
    svg: () => `${ln('M160 18H192M176 18V34M176 62V104H166M166 128H176V166M166 100V132M160 104V128M160 116H70V126M70 150V166')}${resV(176, 34)}${gnd(176, 166)}${gnd(70, 166)}<circle class="fl-w fl-box" cx="70" cy="138" r="12"/>${ln('M63 138q3.5 -7 7 0t7 0')}${ln('M176 84H214')}<circle class="fl-w fl-box" cx="217" cy="84" r="3"/>
      ${tx(200, 22, '＋3 V', 'start', 'fl-l2')}${tx(190, 52, 'R<tspan dy="3" font-size="8.5">L</tspan><tspan dy="-3"> 50 kΩ</tspan>')}${tx(164, 52, '', 'end', 'fl-l', 'id')}${tx(226, 82, '出力（V<tspan dy="3" font-size="8.5">DS</tspan><tspan dy="-3">）</tspan>')}${tx(226, 98, '', 'start', 'fl-l', 'vds')}${tx(56, 134, '入力', 'end')}${tx(56, 150, '', 'end', 'fl-l', 'vgs')}${tx(190, 122, '', 'start', 'fl-l', 'zone')}`,
    calc,
    texts: (S, C) => ({ id: `${num(C.id * 1e6, 1)} µA`, vds: `${num(C.vds, 2)} V`, vgs: `${num(C.vgs, 2)} V`, zone: `${ZN[C.zone]}領域` }),
    fml: (S) => `飽和領域でいられる V<sub>GS</sub>：${num(S.vt, 2)} V 〜 ${num(S.vt, 2)}＋${num(w, 2)} ＝ <b>${num(S.vt + w, 2)} V</b><br>${S.a > 0 ? `今の V<sub>GS</sub>：${num(S.vb - S.a, 2)} V 〜 ${num(S.vb + S.a, 2)} V（${num(S.vb, 2)}±${num(S.a, 2)}）` : (() => { const o = csOp(S.vb, S.vt); return `V<sub>DS</sub> ＝ <b>${num(o.vds, 2)} V</b>、V<sub>GS</sub>−V<sub>T</sub> ＝ <b>${num(S.vb - S.vt, 2)} V</b> → <b>${ZN[o.zone]}領域</b>`; })()}${note(Q.eg || 'K ＝ 100 µS/V、V<sub>DD</sub> ＝ 3.0 V')}`,
    say: (S, C) => {
      if (S.a === 0) return { off: 'V_GS が V_T に届いていないから、電流が流れない。出力は電源の 3 V に張り付くよ。', sat: 'V_DS が V_GS−V_T より大きいから飽和領域。電流は V_GS だけで決まるよ。', tri: 'V_DS が V_GS−V_T より小さくなって、非飽和領域に入った。V_GS を上げても電流はあまり増えないんだ。' }[C.zone];
      const l = C.lo === 'off', h = C.hi === 'tri';
      if (l && h) return '上も下もつぶれている。この振幅は、飽和領域の幅に収まりきらないよ。';
      if (l) return '入力が下がったとき遮断に入って、出力の上側が 3 V でつぶれている。バイアスが低すぎるんだ。';
      if (h) return '入力が上がったとき非飽和に入って、出力の下側がつぶれている。バイアスが高すぎるんだ。';
      return 'ずっと飽和領域の中。バイアスを真ん中に置くほど、上下に大きく振れるよ。';
    },
    plot: (S) => {
      const pa = (f, n) => Array.from({ length: n + 1 }, (_, k) => { const [x, y] = f(k / n); return `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('');
      const cv = (u) => { const v = u * 1.6; return [X(v), Y(csOp(v, S.vt).vds)]; }, lo = Math.max(0, S.vb - S.a), hi = Math.min(1.6, S.vb + S.a), md = Y(csOp(S.vb, S.vt).vds);
      return `<svg viewBox="0 0 344 144" role="img" aria-label="入力と出力の関係、出力の波形"><rect class="fl-band" x="${X(S.vt)}" y="12" width="${X(S.vt + w) - X(S.vt)}" height="100"/><text class="fl-ax fl-hl" x="${X(S.vt + w / 2)}" y="107" text-anchor="middle">飽和</text>${[0, 1.5, 3].map((v) => `<line class="fl-gr" x1="30" x2="154" y1="${Y(v)}" y2="${Y(v)}"/><line class="fl-gr" x1="196" x2="332" y1="${Y(v)}" y2="${Y(v)}"/><text class="fl-ax" x="25" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
        <path class="fl-gr2" d="${pa(cv, 64)}"/>${S.a > 0 && hi > lo ? `<path class="fl-cb" d="${pa((u) => { const v = lo + u * (hi - lo); return [X(v), Y(csOp(v, S.vt).vds)]; }, 32)}"/>` : ''}<path class="fl-ca" d="${pa((t) => [XT(t), Y(csOp(vin(S, t), S.vt).vds)], 72)}"/><line class="fl-tan" x1="${X(Math.min(1.6, S.vb))}" x2="332" y1="${md}" y2="${md}"/>
        ${[0, 0.5, 1, 1.5].map((v) => `<text class="fl-ax" x="${X(v)}" y="126" text-anchor="middle">${v}</text>`).join('')}<text class="fl-ax" x="92" y="141" text-anchor="middle">V${'<tspan dy="2" font-size="8">GS</tspan><tspan dy="-2">'} [V]</tspan></text><text class="fl-ax" x="264" y="126" text-anchor="middle">時間 →</text><text class="fl-ax" x="264" y="141" text-anchor="middle">出力の波形</text><circle class="fl-pt fl-b" data-p1 r="4.5"/><circle class="fl-pt" data-p2 r="4.5"/></svg>`;
    },
    live: (S, C, el) => {
      const a = el.querySelector('[data-p1]'), b = el.querySelector('[data-p2]'), y = Y(C.vds);
      a.setAttribute('cx', X(Math.max(0, Math.min(1.6, C.vgs))));
      a.setAttribute('cy', y);
      b.setAttribute('cx', XT(S.t));
      b.setAttribute('cy', y);
    },
  };
}

// リニアレギュレータ。type n：シリーズ（nMOS、ソースが出力側）・p：LDO（pMOS、ソースが入力側）。R1・R2 の電流は無視
// vo は実際に出る電圧。n は V_G ≤ V_m、p は V_G ≥ 0 で頭打ち。sat：飽和領域か
export function linReg({ type, vm, vo, vt, K, R }) {
  const i = vo / R, x = Math.sqrt(i / K);
  if (type === 'n') {
    const vg = vo + vt + x, lo = vo + vt, hi = vm;
    if (vg <= vm) return { vg, lo, hi, vo, i, sat: vm - vo >= x, ok: true };
    const b = vm - vt, u = (-1 + Math.sqrt(1 + 4 * R * K * b)) / (2 * R * K); // V_G ＝ V_m のまま、出力が下がる
    return { vg: vm, lo, hi, vo: b - u, i: (b - u) / R, sat: true, ok: false, need: vg };
  }
  const lo = vo - vt, hi = vm - vt, ds = vm - vo;
  if (x <= ds) return { vg: hi - x, lo, hi, vo, i, sat: true, ok: true };
  const u = (i / K + ds * ds) / (2 * ds); // 非飽和：I ＝ K(2u·V_DS − V_DS²)
  return { vg: hi - u, lo, hi, vo, i, sat: false, ok: hi - u >= 0 };
}
export function regFig(Q) {
  const mA = (i) => `${num(i * 1000, i < 0.00995 ? 2 : 1)} mA`, om = (r) => (r >= 1000 ? `${num(r / 1000, 1)} kΩ` : `${num(r, 0)} Ω`);
  const calc = (S) => { const c = linReg({ ...Q, type: S.type, R: S.R }); return { ...c, pm: (Q.vm - c.vo) * c.i, pl: c.vo * c.i, ref: Q.vo / Q.Rr[0], i0: c.i, i: { a: c.i } }; };
  return {
    h: 182, aria: '安定化電源の回路。負荷の電流が点で流れる', own: '最初の値に戻す', s: { type: Q.type, R: Q.R },
    tabs: () => (Q.both ? { k: 'type', list: [['n', 'シリーズ<br>（n チャネル）'], ['p', 'LDO<br>（p チャネル）']] } : null),
    sliders: () => [range('R', '負荷の抵抗', ...Q.Rr)],
    fmt: (k, v) => om(v),
    paths: () => ({ a: ['M30 170V40H132V28H160V40H300V170H30'] }),
    svg: (S) => `${ln('M30 100V40H132V28M160 28V40H300V88M300 116V170H30V107M126 28H166M130 22H162M146 22V8H72V64M146 40')}${batV(30, 100)}${resV(300, 88)}<path class="fl-w fl-box" d="M52 92H92L72 64z"/>${ln('M82 92V104H236V40M62 92V108')}${dot(236, 40)}${S.type === 'p' ? '<circle class="fl-w fl-box" cx="146" cy="18.5" r="3"/>' : ''}
      ${tx(44, 128, `入力 ${num(Q.vm, 1)} V`)}${tx(64, 122, '', 'middle')}${tx(176, 24, S.type === 'p' ? 'pMOS' : 'nMOS')}${tx(152, 60, '', 'middle', 'fl-l', 'ds')}${tx(152, 76, '', 'middle', 'fl-l', 'pm')}${tx(100, 94, '見張り役', 'start', 'fl-l2')}${tx(290, 106, '', 'end', 'fl-l', 'r')}${tx(338, 32, '', 'end', 'fl-l', 'vo')}${tx(170, 160, '', 'middle', 'fl-l', 'i')}${tx(66, 22, '', 'end', 'fl-l', 'vg')}`,
    calc,
    texts: (S, C) => ({ ds: `差 ${num(Q.vm - C.vo, 2)} V`, pm: `熱 ${num(C.pm * 1000, C.pm < 0.01 ? 2 : 1)} mW`, r: om(S.R), vo: `出力 ${num(C.vo, 2)} V`, i: mA(C.i0), vg: `V<tspan dy="3" font-size="8.5">G</tspan><tspan dy="-3"> ${num(C.vg, 2)} V</tspan>` }),
    fml: (S, C) => `${S.type === 'n'
      ? `V<sub>G</sub> ＝ √(I／K)＋V<sub>out</sub>＋V<sub>T</sub> ＝ ${num(Math.sqrt(Q.vo / S.R / Q.K), 2)}＋${num(Q.vo, 1)}＋${num(Q.vt, 2)} ＝ <b>${num(C.need ?? C.vg, 2)} V</b>${C.ok ? '' : `（でも ${num(Q.vm, 1)} V までしか上げられない）`}`
      : C.sat ? `V<sub>G</sub> ＝ V<sub>m</sub>−|V<sub>Tp</sub>|−√(I／K) ＝ ${num(Q.vm, 1)}−${num(Q.vt, 2)}−${num(Math.sqrt(C.i0 / Q.K), 2)} ＝ <b>${num(C.vg, 2)} V</b>` : `√(I／K) ＝ ${num(Math.sqrt(C.i0 / Q.K), 2)} V が、入出力の差 ${num(Q.vm - Q.vo, 1)} V をこえた → <b>非飽和領域</b>`}<br>効率 ＝ V<sub>out</sub>／V<sub>m</sub> ＝ ${num(C.vo, 2)}／${num(Q.vm, 1)} ＝ <b>${num(C.vo / Q.vm, 2)}</b>${Q.eg ? note(Q.eg) : ''}`,
    say: (S, C) => (!C.ok ? (C.lo >= C.hi ? 'ゲートを電源いっぱいまで上げても足りない。シリーズは、入力と出力の差がしきい電圧より大きくないと働けないんだ。' : 'ゲートが電源の電圧で頭打ち。これ以上電流を流せないから、出力が目標より下がってしまったよ。')
      : !C.sat ? '負荷が重すぎて、MOS が飽和領域から外れた。出力はまだ保てているけど、余裕がない状態だよ。'
        : S.type === 'p' ? '負荷が重くなると、見張り役がゲートを下げて MOS をもっと開く。だから出力は変わらないんだ。' : '負荷が重くなると、見張り役がゲートを上げて MOS をもっと開く。だから出力は変わらないんだ。'),
    plot: (S, C) => {
      const m = Math.ceil(Q.vm), X = (v) => 40 + (280 * v) / m, w = C.hi - C.lo, tk = Array.from({ length: m + 1 }, (_, k) => k);
      return `<svg viewBox="0 0 344 66" role="img" aria-label="ゲート電圧の範囲"><text class="fl-ax fl-hl" x="${X(Math.max(0.9, (C.lo + C.hi) / 2)).toFixed(1)}" y="12" text-anchor="middle">${w > 0 ? '飽和領域で働く V_G の範囲' : '働ける範囲がない'}</text>${w > 0 ? `<rect class="fl-band" x="${X(C.lo)}" y="18" width="${X(C.hi) - X(C.lo)}" height="24"/>` : ''}<line class="fl-gr" x1="40" x2="320" y1="42" y2="42"/>${tk.map((v) => `<text class="fl-ax" x="${X(v)}" y="58" text-anchor="middle">${v}${v === m ? ' V' : ''}</text>`).join('')}<circle class="fl-pt${C.ok && C.sat ? '' : ' fl-b'}" cx="${X(Math.max(0, C.vg))}" cy="30" r="6"/><text class="fl-ax" x="34" y="34" text-anchor="end">V_G</text></svg>`.replace(/V_G/g, 'V<tspan dy="2" font-size="8">G</tspan><tspan dy="-2">\u200b</tspan>')
        + bars([{ t: '負荷へ', v: C.pl, s: `${num(C.pl * 1000, C.pl < 0.01 ? 2 : 0)} mW` }, { t: 'MOS の熱', v: C.pm, s: `${num(C.pm * 1000, C.pm < 0.01 ? 2 : 0)} mW`, c: ' fl-b' }], C.pl + C.pm);
    },
  };
}

// R-2R ラダー。i0 を左から流し込む。bits：上の桁から 1 / 0。1 の枝は出力へ、0 の枝は接地へ
export function ladder(i0, bits) {
  const br = bits.map((_, k) => i0 / 2 ** (k + 1));
  return { br, rest: i0 / 2 ** bits.length, out: br.reduce((a, x, k) => a + (bits[k] ? x : 0), 0) };
}
export function r2rFig(Q) {
  const n = 4, X = [62, 128, 194, 260], bit = (S) => [S.b0, S.b1, S.b2, S.b3], uA = (x) => `${num(x, x % 1 ? 1 : 0)}`;
  const calc = (S) => {
    const c = ladder(1000, bit(S)), i = { in: 1000, e: c.rest };
    c.br.forEach((x, k) => { i[`h${k}`] = c.rest * 2 ** (n - k - 1); i[`b${k}`] = x; i[`o${k}`] = bit(S)[k] ? x : 0; i[`g${k}`] = bit(S)[k] ? 0 : x; });
    for (let k = 0; k < n; k++) i[`r${k}`] = c.br.reduce((a, x, j) => a + (j >= k && bit(S)[j] ? x : 0), 0);
    return { ...c, i, ref: 1000 };
  };
  return {
    h: 206, aria: 'R-2R ラダー。電流が節ごとに半分に分かれて、点で流れる', own: '全部 1 に', s: { b0: 1, b1: 1, b2: 1, b3: 1 },
    buttons: (S) => bit(S).map((b, k) => ({ k: `b${k}`, list: [[b ? 0 : 1, `${['いちばん上', '2 番目', '3 番目', 'いちばん下'][k]}<br><b>${b}</b>`]] })),
    paths: () => ({
      in: [`M8 36H${X[0]}`], e: ['M260 36H318V118', ' fl-c'],
      ...Object.fromEntries(X.flatMap((x, k) => [[`h${k}`, [`M${x} 36H${X[k + 1] ?? x + 0.1}`]], [`b${k}`, [`M${x} 36V126`]], [`o${k}`, [`M${x} 126L${x - 12} 146V180`]], [`g${k}`, [`M${x} 126L${x + 12} 146V152`, ' fl-c']], [`r${k}`, [`M${x - 12} 180H${k ? X[k - 1] - 12 : 8}`]]])),
    }),
    svg: (S) => `${ln(`M8 36H${X[0]}M${X[0]} 36H318V62M318 90V118M8 180H${X[3] - 12}`)}${resV(318, 62)}${gnd(318, 118)}${X.map((x, k) => `${ln(`M${x} 36V62M${x} 90V126M${x - 12} 148V180M${x} 126L${x + (bit(S)[k] ? -12 : 12)} 146`)}${resV(x, 62)}${gnd(x + 12, 150)}<circle class="fl-f" cx="${x}" cy="126" r="2.4"/><circle class="fl-f" cx="${x - 12}" cy="148" r="2.4"/><circle class="fl-f" cx="${x + 12}" cy="148" r="2.4"/>${dot(x, 36)}${k < 3 ? resH(x + 19, 36) + tx(x + 33, 24, 'R', 'middle', 'fl-l2') : ''}${tx(x + 10, 80, '', 'start', 'fl-l', `b${k}`)}${tx(x - 6, 112, '2R', 'end', 'fl-l2')}`).join('')}${tx(4, 22, '1 000 µA')}${tx(4, 198, '', 'start', 'fl-l', 'out')}${tx(312, 80, '', 'end', 'fl-l', 'e')}${tx(326, 80, '2R', 'start', 'fl-l2')}`,
    calc,
    texts: (S, C) => ({ ...Object.fromEntries(C.br.map((x, k) => [`b${k}`, uA(x)])), out: `出力へ ${uA(C.out)} µA`, e: '' }),
    fml: (S, C) => `枝の電流 ＝ 500、250、125、<b>62.5 µA</b>（いちばん下の桁）<br>出力 ＝ ${C.br.filter((_, k) => bit(S)[k]).map(uA).join('＋') || '0'} ＝ <b>${uA(C.out)} µA</b>`,
    cap: () => '緑：接地へ捨てる電流　単位は µA',
    say: (S) => (bit(S).every((b) => b) ? '節に来るたび、電流が半分ずつに分かれていく。どの節から右を見ても、抵抗が 2R に見えるからなんだ。' : 'スイッチを切り替えても、枝の電流は変わらない。行き先が、出力か接地かに変わるだけなんだ。'),
  };
}
