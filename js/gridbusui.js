// 1.77.0 変電所の母線方式の画面：地点の詳細の見出し・方式を選ぶシート・結線の図・線を建てる前の 1 行
// 方針：選ぶ前に「こうすると得」は書かない。止まる範囲・遮断器の数・費用を並べるだけ
import * as Gm from './grid.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const BUS_DESC = {
  single: '全部の線を 1 本の母線につなぐ。機器も場所も少なくて済む。母線の事故や点検のときは、全部の線が止まる。小さな変電所に向く。',
  double: '母線を 2 本（甲・乙）にして、線を半分ずつつなぐ。事故で止まるのは半分で、残った母線につなぎ替えて戻す。2 本をつなぐ遮断器をブスタイ（母線連絡）という。',
  quad: '二重母線の甲と乙を、さらに左右に分ける。母線は 4 つになり、事故で止まるのは 4 分の 1。回線が多い大きな変電所に向く。',
  half: '2 本の母線の間に遮断器を 3 台並べ、その間から線を 2 本出す（2 回線で 3 台＝1 回線に 1.5 台）。どの線も両方の母線につながるので、片方が止まっても線は止まらない。',
};
const stopN = (k, n) => { const s = Gm.BUS_KINDS[k].split; return s ? Math.ceil(n / s) : 0; };
export const busStopText = (k, n) => {
  const c = stopN(k, n);
  return k === 'single' ? `${n} 回線（全部）` : c ? `${c} 回線` : 'なし';
};

// 結線の図：赤＝事故の母線と、いっしょに止まる線。四角＝遮断器。描くのは 8 回線まで
export function busSvg(k, count) {
  const n = Math.min(8, Math.max(3, count)), W = 340;
  let s = '', label = '';
  const br = (x, y, ng = false) => `<rect class="gbus-cb${ng ? ' ng' : ''}" x="${x - 5}" y="${y - 5}" width="10" height="10"/>`;
  const ln = (x1, y1, x2, y2, ng = false, cls = 'gbus-l') => `<line class="${cls}${ng ? ' ng' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  const tx = (x, y, t, a = 'start') => `<text class="gbus-t" x="${x}" y="${y}" text-anchor="${a}">${t}</text>`;
  if (k === 'half') {
    const m = Math.ceil(n / 2), ys = [48, 80, 112];
    s += ln(44, 20, 326, 20, true, 'gbus-b') + ln(44, 140, 326, 140, false, 'gbus-b');
    label = tx(4, 24, '甲母線') + tx(4, 144, '乙母線');
    for (let i = 0; i < m; i++) {
      const x = 44 + (282 * (i + 0.35)) / m, two = i * 2 + 1 < n;
      s += ln(x, 20, x, 48, true) + ln(x, 48, x, 140) + ys.map((y, j) => br(x, y, j === 0)).join('');
      s += ln(x, 64, x + 34, 64) + tx(x + 37, 68, `${i * 2 + 1}`);
      if (two) s += ln(x, 96, x + 34, 96) + tx(x + 37, 100, `${i * 2 + 2}`);
    }
  } else {
    const two = k !== 'single', quad = k === 'quad', yA = two ? 68 : 80, yB = 92, X0 = 48, X1 = 318, mid = 183;
    if (!two) s += ln(X0, yA, X1, yA, true, 'gbus-b');
    else if (!quad) s += ln(X0, yA, X1, yA, true, 'gbus-b') + ln(X0, yB, X1, yB, false, 'gbus-b') + ln(X1 - 6, yA, X1 - 6, yB) + br(X1 - 6, 80);
    else {
      s += ln(X0, yA, mid - 12, yA, true, 'gbus-b') + ln(mid + 12, yA, X1, yA, false, 'gbus-b') + ln(X0, yB, mid - 12, yB, false, 'gbus-b') + ln(mid + 12, yB, X1, yB, false, 'gbus-b');
      s += ln(mid - 12, yA, mid + 12, yA) + br(mid, yA) + ln(mid - 12, yB, mid + 12, yB) + br(mid, yB);
      s += ln(X0 + 6, yA, X0 + 6, yB) + br(X0 + 6, 80) + ln(X1 - 6, yA, X1 - 6, yB) + br(X1 - 6, 80);
    }
    label = two ? tx(4, yA + 4, '甲母線') + tx(4, yB + 4, '乙母線') : tx(4, yA + 4, '母線');
    // 回線 i の母線：0 甲・1 乙（4 つのときは 2・3 が右の甲・乙）
    const split = quad ? 4 : two ? 2 : 1, at = [0, 0, 0, 0], per = Math.ceil(n / (quad ? 4 : 2));
    for (let i = 0; i < n; i++) {
      const sec = i % split, up = two ? sec % 2 === 0 : i % 2 === 0, side = quad ? (sec >= 2 ? 1 : 0) : 0, slot = two ? sec : i % 2;
      const j = at[slot]++, L = quad ? (side ? mid + 20 : X0 + 20) : X0 + 14, R = quad ? (side ? X1 - 20 : mid - 20) : X1 - (two ? 26 : 14);
      const x = L + ((R - L) * (j + (up ? 0.35 : 0.65))) / per, ng = sec === 0, y = up ? yA : two ? yB : yA;
      const y1 = up ? 26 : 134, yc = up ? 46 : 114;
      s += ln(x, y, x, y1, ng) + br(x, yc, ng) + tx(x, up ? 20 : 148, `${i + 1}`, 'middle');
    }
  }
  return `<svg class="gbuspic" viewBox="0 0 ${W} 156" role="img" aria-label="${Gm.BUS_KINDS[k].name}の結線">${s}${label}</svg><p class="small gbusleg"><i></i>母線の 1 つで事故が起きたとき、止まる所 ・ □ 遮断器${count > 8 ? ` ・ 図は 8 回線分（ここは ${count} 回線）` : ''}</p>`;
}

const daysText = (h) => (h >= 48 ? `${Math.round(h / 24)}日` : `${Math.ceil(h)}時間`);
// 地点の詳細の見出しの中身。{ sum, body }。母線がなければ null
export function busSec(g, id) {
  const b = Gm.busOf(g, id), n = b ? Gm.busCircuits(g, id).length : 0;
  if (!b || n < Gm.BUS_MIN) return null;
  const K = Gm.BUS_KINDS[b.k], t = g.t;
  const st = b.next ? `<p class="small">${Gm.BUS_KINDS[b.next].name}にする工事中（あと ${daysText(b.at - t)}。線は止めない）</p>` : '';
  const fix = b.brk > t ? `<p class="small gcaut">母線の 1 つを修理中（あと ${daysText(b.brk - t)}）。この間にもう一度事故が起きると、止まる範囲が広がる</p>` : '';
  const insp = b.k !== 'single' ? '母線を 1 つずつ止めるので、線は止まらない'
    : b.inspTo > t ? `点検中（あと ${b.inspTo - t}時間、つながる線が全部止まる）`
      : g.maint === 'defer' ? '点検は先送り中（母線の事故は 2.5 倍起きやすい）' : `年 1 回の点検で、夜に ${Gm.BUS_INSP_H}時間、つながる線が全部止まる${b.insp > t ? `（次は ${daysText(b.insp - t)}後）` : ''}`;
  return {
    sum: b.next ? '工事中' : b.brk > t ? '修理中' : K.short || K.name,
    body: `<p class="small"><b>${K.name}</b> ・ 66 kV 以上の線 ${n} 回線 ・ 遮断器 ${K.brk(n)} 組</p>${busSvg(b.k, n)}
      <p class="small">母線の事故で止まる回線：<b>${busStopText(b.k, n)}</b> ・ 点検：${insp}</p>${fix}${st}
      ${b.next ? '' : '<button class="btn small" data-busswap>母線の方式を変える</button>'}`,
  };
}

// 方式を選ぶシートの中身。sel：見ている方式
export function busSwapBody(g, lc, id, sel) {
  const n = Gm.busCircuits(g, id).length, cur = Gm.busOf(g, id).k;
  const rows = Gm.busChoices(g, lc).map((k) => {
    const K = Gm.BUS_KINDS[k], q = k === cur ? null : Gm.quoteBus(g, lc, id, k);
    return `<tr${k === sel ? ' class="on"' : ''}><td>${K.short || K.name}</td><td class="num">${busStopText(k, n)}</td><td class="num">${K.brk(n)} 組</td><td class="num gnw">${k === cur ? 'いま' : q.ok ? `${q.cost.toLocaleString('ja-JP')} コイン` : '—'}</td></tr>`;
  }).join('');
  return `${busSvg(sel, n)}<p class="small"><b>${Gm.BUS_KINDS[sel].name}</b>：${BUS_DESC[sel]}</p>
    <table class="gwiretbl"><tr><th>方式</th><th class="num">事故で<br>止まる回線</th><th class="num">遮断器</th><th class="num">費用</th></tr>${rows}</table>
    <p class="small">止まる時間：単母線は半日ほど、二重母線は ${Gm.BUS_SWITCH_H}時間。単母線だけ、年 1 回の点検でも止まる。</p>`;
}

// 線・回線を足すとき：母線の分の費用と、新しく母線ができる地点
export function busLineNote(g, q, a, b, add = 1) {
  if (!q?.ok) return '';
  const nm = (id) => esc(Gm.nodeOf(g, id).name), out = [];
  if (q.busBase) out.push(`費用のうち ${Math.round((q.busBase / q.base) * 100)}% は、${[a, b].filter((id) => Gm.BUS_KINDS[Gm.busOf(g, id)?.next || Gm.busOf(g, id)?.k]?.per).map(nm).join('と')}の母線につなぐ分`);
  for (const id of [a, b]) if (!Gm.busOf(g, id) && Gm.busCircuits(g, id, Infinity).length + add >= Gm.BUS_MIN) out.push(`${nm(id)}は 66 kV 以上の線が ${Gm.BUS_MIN} 回線以上になり、母線ができる（初めは単母線）`);
  return out.length ? `<p class="small gbusnote">${out.join('。')}</p>` : '';
}
