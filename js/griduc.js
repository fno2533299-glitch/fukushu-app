// 動く系統の画面（1.15.3）：起動停止計画の腕試し（下から出るシート）
// 1.26.0：試作 v3 の「余力を上にまとめる」形。決めること・めあて、予備力の選択と見込みの外れ、縦軸と時刻のあるグラフ、
// 押したあとに出す「いまの変更」。段 1〜4 は指令所の手順、段 5 は計算機と比べる
// 計算は gridecon.js（grid.js から Gm.xxx で読む）

import * as Gm from './grid.js';
import { A, drawPanel, G, kw, learningNow, save, yen } from './gridui.js';
import { act } from './gridfx.js';
import { sheet, unitButtons } from './gridsel.js';

const COLORS = ['#5a6f8a', '#b0472c', '#e48a1c', '#8a6f4d', '#7a5bd0', '#2a8f86', '#c2577a', '#6b8f2a'];
const HATCH = 'repeating-linear-gradient(45deg, rgba(255,255,255,.55) 0 3px, transparent 3px 6px)';
const hh = (c) => `${2 * c}〜${2 * c + 2}時`;
const pct = (v) => `${Math.round(v * 100)}%`;
const man = (v) => {
  const a = Math.abs(v);
  return a >= 1e8 ? `${(a / 1e8).toFixed(a >= 1e9 ? 0 : 1)}億円` : a >= 1e4 ? `${Math.round(a / 1e4).toLocaleString('ja-JP')}万円` : `${Math.round(a).toLocaleString('ja-JP')}円`;
};
const sgn = (v, eps = 0.5) => (Math.abs(v) < eps ? '±0' : v < 0 ? `−${man(-v)}` : `+${man(v)}`);
const niceStep = (max) => {
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) || raw;
};

export function openUcSheet() {
  const g = G(), lc = learningNow();
  if (!Gm.ucUnlocked(g, lc)) return A.toast('指令所を段 1（給電所）にし、起動停止計画の単元を 1 問正解すると開けます');
  const day = Gm.ucTargetDay(g);
  const auto = Gm.ucAutoPlan(g, lc, day);
  const targets = auto.targets;
  if (!targets.length) return A.toast('指令所とつながった稼働中の火力（原子力を除く）がありません');
  const rival = Gm.ucRival(g);
  const rivalName = Gm.UC_RIVAL_NAME[rival];
  const W = Gm.ucErrW(g);
  const color = new Map(targets.map((p, i) => [p.id, COLORS[i % COLORS.length]]));
  const baseName = (p) => `${Gm.nodeOf(g, p.site)?.name || ''} ${Gm.PLANTS[p.type].short}`;
  const dupNo = new Map();
  for (const p of targets) {
    const same = targets.filter((x) => baseName(x) === baseName(p));
    if (same.length > 1) dupNo.set(p.id, same.indexOf(p) + 1);
  }
  const nameOf = (p) => `${baseName(p)}${dupNo.has(p.id) ? ` ${dupNo.get(p.id)}号` : ''}`;

  let res = g.ucPlan?.day === day && g.ucPlan.res != null ? g.ucPlan.res : Gm.ucResDefault(g);
  const cur = {};
  for (const p of targets) {
    const src = g.ucPlan?.day === day && g.ucPlan.rows?.[p.id] ? g.ucPlan.rows[p.id] : auto.rows[p.id];
    cur[p.id] = Gm.ucNormalizeRow(g, p, src, day);
  }
  let autoEv = Gm.ucEvalPlan(g, lc, day, auto.rows, null, { res });
  let lastChange = null, info = null, sel = null;

  const chartHtml = (ev) => {
    const top = Math.max(1, ...ev.capCols, ...ev.reqCols) * 1.08;
    const step = niceStep(top);
    const ticks = [];
    for (let v = 0; v <= top; v += step) ticks.push(v);
    const y = (v) => `${((v / top) * 100).toFixed(2)}%`;
    let yax = '<div class="gucyax"><span class="gucytitle">kW</span>';
    for (const v of ticks) yax += `<span style="bottom:${y(v)}">${kw(v).replace(/\s/g, '')}</span>`;
    yax += '</div>';
    let plot = '<div class="gucplot">';
    for (const v of ticks.slice(1)) plot += `<div class="gucgl" style="bottom:${y(v)}"></div>`;
    plot += '<div class="gucbars">';
    for (let c = 0; c < 12; c++) {
      const thOut = targets.reduce((a, p) => a + (ev.outBy[c][p.id] || 0), 0);
      const baseOut = Math.max(0, Math.min(ev.baseCols[c], ev.outCols[c] - thOut));
      let segs = baseOut > 0 ? `<div class="gucseg" style="height:${y(baseOut)};background:var(--gucbase)"></div>` : '';
      const on = targets.filter((p) => ev.eff[p.id][c] === 1);
      const hatch = (p) => (ev.added[p.id][c] ? `${HATCH}, ` : '');
      for (const p of on) {
        const o = ev.outBy[c][p.id] || 0;
        if (o > 0) segs += `<div class="gucseg" style="height:${y(o)};background:${hatch(p)}${color.get(p.id)}"></div>`;
      }
      const baseSpare = Math.max(0, ev.baseCols[c] - baseOut);
      if (baseSpare > 0) segs += `<div class="gucseg spare" style="height:${y(baseSpare)};background:color-mix(in srgb, var(--gucbase) 45%, transparent)"></div>`;
      for (const p of on) {
        const sp = Math.max(0, ev.capCols[c] > 0 ? p.kw - (ev.outBy[c][p.id] || 0) : 0);
        if (sp > 0) segs += `<div class="gucseg spare" style="height:${y(sp)};background:${hatch(p)}${color.get(p.id)}40;border-top:1px solid ${color.get(p.id)}80"></div>`;
      }
      if (ev.unservedKw[c] > 0) segs += `<div class="gucseg miss" style="height:${y(ev.unservedKw[c])}"></div>`;
      plot += `<div class="gucb ${sel?.c === c ? 'cur' : ''}">${segs}<div class="gucreq" style="bottom:${y(ev.reqCols[c])}"></div><div class="gucdem" style="bottom:${y(ev.demCols[c])}"></div></div>`;
    }
    plot += '</div></div>';
    return `<div class="guccols gucchart">${yax}${plot}</div>`;
  };
  const xax = () => `<div class="guccols gucxax"><span class="lab">時刻</span>${Array.from({ length: 12 }, (_, c) => `<span>${2 * c}</span>`).join('')}</div>`;

  const changeHtml = () => {
    if (!lastChange) return '<p class="note">マスを押すと、その変更で何がいくら変わったかをここに出します。</p>';
    const { p, c, to, before: b, after: a } = lastChange;
    const row = (lab, d) => `<div class="gucdrow"><span>${lab}</span><span class="${d > 0.5 ? 'gneg' : d < -0.5 ? 'gok' : ''}">${sgn(d)}</span></div>`;
    let h = `<h4>いまの変更：${A.esc(nameOf(p))}の ${hh(c)} を${to ? '運転' : '停止'}に</h4>`;
    h += row('燃料費（計画した火力）', a.runFuel - b.runFuel);
    h += row('起動費', a.startCost - b.startCost);
    h += row('足りない時間に自動で足す分', a.addFuel + a.addStart - (b.addFuel + b.addStart));
    if (Math.abs(a.nextStart - b.nextStart) > 0.5) h += row('翌朝また動かす起動費', a.nextStart - b.nextStart);
    if (Math.abs(a.lost - b.lost) > 0.5) h += row('届かない電気（売れなかった分）', a.lost - b.lost);
    h += `<div class="gucdrow sum"><span>この変更で</span><span class="${a.total - b.total > 0.5 ? 'gneg' : a.total - b.total < -0.5 ? 'gok' : ''}">${sgn(a.total - b.total)}</span></div>`;
    const sNew = a.shortCols.map((v, k) => (v && !b.shortCols[k] ? k : -1)).filter((k) => k >= 0);
    if (sNew.length) h += `<p class="note">予備力が足りなくなった時間：${sNew.map(hh).join('・')}。止めた火力から自動で足します（斜線）。</p>`;
    if (!to) {
      const w = Gm.ucCellLockWhy(g, p, cur[p.id], day).map((x, k) => (x?.k === 'stop' && x.at === 2 * c ? k : -1)).filter((k) => k >= 0);
      if (w.length) h += `<p class="note">止めたので、${2 * w[0]}〜${2 * w[w.length - 1] + 2}時は起動できません（${Gm.minDownH(g, p) > 0 ? `最小停止 ${Gm.minDownH(g, p)} 時間＋` : ''}起動 ${Gm.startInfo(g, lc, p).h[0]} 時間）。</p>`;
    }
    return h;
  };

  const hasV = Gm.ucForecast24(g, lc, day).hasVre; // 1.54.0
  const renderHtml = () => {
    const ev = Gm.ucEvalPlan(g, lc, day, cur, null, { res });
    const diff = ev.total - autoEv.total;
    const shortCols = ev.shortCols.map((v, c) => (v ? c : -1)).filter((c) => c >= 0);
    const missCols = ev.unservedKw.map((v, c) => (v > 0 ? c : -1)).filter((c) => c >= 0);
    const chips = `<div class="gucchips">
      <div class="gucchip"><small>あなた</small><b>${man(ev.total)}</b></div>
      <div class="gucchip"><small>${rival === 'cdt' ? '計算機' : '指令所の手順'}</small><b>${man(autoEv.total)}</b></div>
      <div class="gucchip ${diff < -0.5 ? 'ok' : diff > 0.5 ? 'ng' : ''}"><small>差</small><b>${sgn(diff)}</b></div>
      <div class="gucchip ${shortCols.length ? 'ng' : 'ok'}"><small>予備力 ${pct(res)}</small><b>${shortCols.length ? `${shortCols.length * 2}時間 不足` : '足りる'}</b></div>
    </div>`;
    let judge = Math.abs(diff) < 0.5 ? `${rivalName}と同じ費用です。` : `${rival === 'cdt' ? '計算機' : '指令所の手順'}より <b class="${diff < 0 ? 'gok' : 'gneg'}">${man(Math.abs(diff))} ${diff < 0 ? '安い' : '高い'}</b>（あなた ${yen(ev.total)} − ${yen(autoEv.total)}）。`;
    if (ev.addFuel + ev.addStart > 0.5) judge += `<br>うち、予備力が足りない ${shortCols.map(hh).join('・')} に自動で足す火力の分 <span class="gneg">+${man(ev.addFuel + ev.addStart)}</span> を含みます。`;
    if (missCols.length) judge += `<br><span class="gneg">${missCols.map(hh).join('・')} は足しても需要に届きません（最大 ${kw(Math.max(...ev.unservedKw))}）。届かない ${Math.round(ev.lostKwh).toLocaleString('ja-JP')} kWh は売れないので −${man(ev.lost)} を費用に入れています。</span>`;
    if (ev.nextStart > 0.5) judge += `<br>24 時に止めた火力を翌朝また動かす起動費 +${man(ev.nextStart)} を含みます。`;

    const legend = `<div class="gucleg"><span><i style="border-top:2.5px solid var(--text)"></i>${hasV ? '残りの需要（太陽光・風力を引いた分）' : '需要'}</span><span><i style="border-top:2px dashed var(--ng)"></i>需要＋予備力</span><span><i class="sq" style="background:var(--gucbase)"></i>水力など</span>${targets.map((p) => `<span><i class="sq" style="background:${color.get(p.id)}"></i>${A.esc(nameOf(p))}</span>`).join('')}<span><i class="sq" style="background:#999;background-image:${HATCH}"></i>自動で足す分</span><span><i class="sq" style="background:var(--ng-bg);outline:1px solid var(--ng)"></i>届かない</span></div>`;

    const rowsHtml = targets.map((p) => {
      const D = Gm.PLANTS[p.type];
      const md = Gm.minDownH(g, p), si = Gm.startInfo(g, lc, p, day * 24);
      const why = Gm.ucCellLockWhy(g, p, cur[p.id], day);
      let r = `<div class="guccols gucrow2"><button type="button" class="guclab" data-ucinfo="${p.id}"><span class="dot" style="background:${color.get(p.id)}"></span>${A.esc(nameOf(p))} ${kw(p.kw)}<small>${si.dss ? `起動 ${si.h[0]}〜${si.h[1]}h` : `起動 ${D.start}h・最小停止 ${md}h`}</small></button>`;
      for (let c = 0; c < 12; c++) {
        const on = cur[p.id][c] === 1, add = ev.added[p.id][c], lock = !!why[c];
        const cls = ['guccell2', lock ? 'lock' : '', add ? 'add' : '', sel?.id === p.id && sel.c === c ? 'sel' : ''].filter(Boolean).join(' ');
        const bg = on || add ? `background:${color.get(p.id)};${add ? 'opacity:.55' : ''}` : '';
        r += `<button type="button" class="${cls}" style="${bg}" data-uccell="${p.id}:${c}" aria-label="${A.esc(nameOf(p))} ${hh(c)} ${lock ? '起動できない' : on ? '運転' : '停止'}"></button>`;
      }
      if (info?.id === p.id) r += `<div class="gucinfo">${info.html}</div>`;
      return `${r}</div>`;
    }).join('');

    const resSeg = `<div class="gseg gucres">${Gm.UC_RES_CHOICES.map((v) => `<button type="button" class="btn small ${Math.abs(v - res) < 1e-9 ? 'on' : ''}" data-ucres="${v}">${pct(v)}</button>`).join('')}</div>`;
    const mo = [...targets].sort((a, b) => Gm.ratedUnitCost(g, lc, a, day * 24) - Gm.ratedUnitCost(g, lc, b, day * 24));
    const moMax = Math.max(1e-9, ...mo.map((p) => Gm.ratedUnitCost(g, lc, p, day * 24)));
    const moHtml = mo.map((p) => { const u = Gm.ratedUnitCost(g, lc, p, day * 24); return `<span>${A.esc(nameOf(p))}</span><div class="b" style="width:${(u / moMax) * 100}%;background:${color.get(p.id)}"></div><span>${u.toFixed(2)} 円/kWh</span>`; }).join('');
    const rivalHow = rival === 'cdt'
      ? '計算機（総合自動給電）は、安い火力から順に需要＋予備力に届くまで動かし、止めてまた動かす起動費と、最低出力で回し続ける燃料費を比べて止めるかどうかを決めます。'
      : '計算機の前の指令所は、前日の 0 時に、翌日の見込みのピーク（需要＋予備力）に届く台数を優先順位の順に選び、余裕を見てさらに 1 台足します。選んだ火力は夜も止めずに 1 日通して動かし、止めるか続けるかの損得は比べません。';

    return `<h2>明日の運転計画（腕試し）</h2>
      <div class="gucgoal"><b>決めること</b>：明日（${day + 1}日目）、どの火力を何時に動かすかと、予備力をいくつ見るか。<br><b>めあて</b>：燃料費を安く、でも足りなくならないように。比べる相手は<b>${A.esc(rivalName)}</b>。<br><span class="muted">足りない時間は、本番と同じく自動で火力を足します（その分も数えます）。足しても届かない電気は、売れなかった分として数えます。</span></div>
      <h3>その日の予備力</h3>
      ${resSeg}
      <p class="small">この時代と指令所の段では、実際の需要は見込みから <b>±${pct(W)}</b> ずれる。ずれは明日になるまで分からない。当日に足せるのは、指令所とつながった火力だけ。</p>
      ${chips}
      <p class="small gucjudge">${judge}</p>
      <h3>明日の需要の見込みと、出せる量</h3>
      <p class="small muted">棒の高さ＝運転中の発電所が全力で出せる量。濃い部分が出力（上が需要の線にそろう）、薄い部分が余力。<b>棒の上が赤い点線に届けば足りています。</b></p>
      ${chartHtml(ev)}${xax()}${legend}
      <h3>火力ごとの運転（マス＝2 時間）</h3>
      <p class="small muted">色のマス＝運転、灰色＝停止、斜線＝起動できない（押すと理由）。名前を押すと性能、マスを押すと運転／停止が切り替わります。</p>
      ${xax()}${rowsHtml}
      <div class="gucchange">${changeHtml()}</div>
      <details class="gfold"><summary>比べる相手はどう組んでいるか</summary><div class="gfbody"><p class="small">${rivalHow}</p><div class="gucmo">${moHtml}</div><p class="note">棒＝全出力のときの燃料費（円/kWh）。出力を下げると 1 kWh あたりは少し高くなります。</p></div></details>
      <details class="gfold"><summary>言葉</summary><div class="gfbody"><dl class="gucwords">
        <dt>予備力</dt><dd>発電所が止まったり需要が見込みより増えたりしても足りるように、需要より多めに動かしておく分。前日の計画では需要の 8% がひとつの目安。</dd>
        <dt>需要の見込みの外れ</dt><dd>天気などで、実際の需要は見込みからずれる。気象の情報や計算機が育つほど外れは小さくなる。</dd>
        <dt>最低出力</dt><dd>火力は止めずに絞れるのはここまで。需要が少なくても、動かしている火力はこの分を出します。</dd>
        <dt>起動時間・最小停止時間</dt><dd>ボイラを冷まして温め直すのに時間がかかるので、止めたら「最小停止＋起動」の間は動かせません（斜線）。小さな石炭火力は最小停止がない。</dd>
        <dt>起動費</dt><dd>止まっている火力を動かすたびにかかる燃料（ボイラを温める分）。</dd>
      </dl></div></details>
      <details class="gfold"><summary>この話の問題</summary><div class="gfbody">${unitButtons(Gm.UC_UNITS)}</div></details>
      <div class="gucbtns">
        <button type="button" class="btn primary" data-ucadopt>採用する</button>
        <button type="button" class="btn" data-ucreset>${rival === 'cdt' ? '計算機' : '指令所の手順'}に戻す</button>
        ${g.ucPlan ? '<button type="button" class="btn" data-uccancel>採用をやめる</button>' : ''}
      </div>`;
  };

  let dlg = null;
  const rerender = () => {
    const body = dlg?.querySelector('[data-ucbody]');
    if (!body) return;
    const st = dlg.querySelector('.sheet')?.scrollTop;
    body.innerHTML = renderHtml();
    if (st != null) dlg.querySelector('.sheet').scrollTop = st;
    bindBody();
  };
  const bindBody = () => {
    dlg.querySelectorAll('[data-uccell]').forEach((b) => {
      b.addEventListener('click', () => {
        const [pid, cs] = b.dataset.uccell.split(':');
        const c = Number(cs);
        const p = targets.find((x) => x.id === pid);
        if (!p) return;
        sel = { id: pid, c };
        const why = Gm.ucCellLockWhy(g, p, cur[pid], day)[c];
        if (why) {
          info = { id: pid, lock: true, html: `${hh(c)} は起動できない：${Gm.ucLockText(why)}。` };
          return rerender();
        }
        const before = Gm.ucEvalPlan(g, lc, day, cur, null, { res });
        const next = cur[pid].slice();
        next[c] = next[c] ? 0 : 1;
        cur[pid] = Gm.ucNormalizeRow(g, p, next, day);
        const after = Gm.ucEvalPlan(g, lc, day, cur, null, { res });
        lastChange = { p, c, to: cur[pid][c], before, after };
        if (info?.lock) info = null;
        rerender();
      });
    });
    dlg.querySelectorAll('[data-ucinfo]').forEach((b) => {
      b.addEventListener('click', () => {
        const p = targets.find((x) => x.id === b.dataset.ucinfo);
        if (!p) return;
        const D = Gm.PLANTS[p.type];
        const t0 = day * 24;
        info = info?.id === p.id && !info.lock ? null : {
          id: p.id,
          html: `最低出力 ${kw(Gm.plantMin(p) * p.kw)}・${((si) => (si.dss ? `起動 ${si.h[0]}〜${si.h[1]} 時間・起動費 ${man(si.cost[0])}〜${man(si.cost[1])}（止めていた長さで変わる）` : `起動 ${D.start} 時間・最小停止 ${Gm.minDownH(g, p)} 時間・起動費 ${man(si.now)}`))(Gm.startInfo(g, lc, p, t0))}。<br>全出力で 1 時間動かすと燃料 ${man(Gm.plantFuelCost(g, lc, p, p.kw, t0))}、最低出力なら ${man(Gm.plantFuelCost(g, lc, p, Gm.plantMin(p) * p.kw, t0))}。`,
        };
        rerender();
      });
    });
    dlg.querySelectorAll('[data-ucres]').forEach((b) => {
      b.addEventListener('click', () => {
        res = Number(b.dataset.ucres);
        autoEv = Gm.ucEvalPlan(g, lc, day, auto.rows, null, { res });
        lastChange = null;
        rerender();
      });
    });
    dlg.querySelector('[data-ucreset]')?.addEventListener('click', () => {
      for (const p of targets) cur[p.id] = Gm.ucNormalizeRow(g, p, auto.rows[p.id], day);
      lastChange = null;
      info = null;
      sel = null;
      rerender();
    });
    dlg.querySelector('[data-ucadopt]')?.addEventListener('click', async () => {
      const r = Gm.adoptUcPlan(g, lc, day, cur, res);
      await save();
      dlg.remove();
      drawPanel(true);
      act('ucAdopt', { day: r.ucPlan.day, est: r.userEval.totalFuel, res });
    });
    dlg.querySelector('[data-uccancel]')?.addEventListener('click', async () => {
      Gm.clearUcPlan(g);
      await save();
      dlg.remove();
      drawPanel(true);
      A.toast(`明日の運転計画の採用をやめた（${rival === 'cdt' ? '計算機' : '指令所の手順'}のまま）`);
    });
  };
  dlg = sheet(`<div data-ucbody>${renderHtml()}</div>`);
  bindBody();
}
