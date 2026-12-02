// 動く系統の画面（1.15.3）：起動停止計画の腕試し（下から出るシート）
// 計算は gridecon.js（grid.js から Gm.xxx で読む）

import * as Gm from './grid.js';
import { A, drawPanel, G, kw, learningNow, save, yen } from './gridui.js';
import { act } from './gridfx.js';
import { sheet } from './gridsel.js';

function ucBarSvg(bars, shortCols) {
  const W = 320, H = 92, PL = 10, PR = 10, PT = 14, PB = 18;
  const PW = W - PL - PR, PH = H - PT - PB;
  const max = Math.max(1e-6, ...bars);
  const bw = PW / 12;
  const rects = bars.map((v, i) => {
    const x = PL + i * bw + bw * 0.14;
    const w = bw * 0.72;
    const bh = Math.max(2, (v / max) * PH);
    const y = PT + PH - bh;
    const cls = shortCols[i] ? 'gucbar short' : 'gucbar';
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" class="${cls}"/>`;
  }).join('');
  const lbls = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22].map((h, i) => {
    const x = PL + i * bw + bw * 0.5;
    return `<text x="${x.toFixed(1)}" y="${H - 4}" text-anchor="middle" class="gedax">${h}</text>`;
  }).join('');
  return `<svg class="gedchart gucsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="翌日の需要の見込み">
    <line x1="${PL}" x2="${W - PR}" y1="${PT + PH}" y2="${PT + PH}" stroke="var(--line)"/>
    <text x="${PL}" y="10" class="gedax">翌日の需要の見込み（最大 ${kw(max)}）</text>
    ${rects}${lbls}
  </svg>`;
}

export function openUcSheet() {
  const g = G(), lc = learningNow();
  if (!Gm.ucUnlocked(g, lc)) return A.toast('指令所を段 4 にし、起動停止計画の単元を 1 問正解すると開けます');
  const day = Gm.ucTargetDay(g);
  const fc = Gm.ucForecast24(g, lc, day);
  const auto = Gm.ucAutoPlan(g, lc, day);
  const targets = auto.targets;
  if (!targets.length) return A.toast('指令所とつながった稼働中の火力（原子力を除く）がありません');
  const autoEval = Gm.ucEvalPlan(g, lc, day, auto.rows);

  const cur = {};
  for (const p of targets) {
    const src = g.ucPlan?.day === day && g.ucPlan.rows?.[p.id] ? g.ucPlan.rows[p.id] : auto.rows[p.id];
    cur[p.id] = Gm.ucNormalizeRow(g, p, src, day);
  }

  const renderHtml = () => {
    const ev = Gm.ucEvalPlan(g, lc, day, cur);
    const diff = ev.totalFuel - autoEval.totalFuel;
    const diffStr = Math.abs(diff) < 1 ? '±0 円' : diff < 0 ? `−${yen(-diff)}（お得）` : `+${yen(diff)}`;
    const diffCls = diff < -1 ? 'gok' : diff > 1 ? 'gneg' : '';
    const shortLabels = ev.shortCols.map((s, c) => (s ? `${c * 2}〜${(c + 1) * 2}時` : '')).filter(Boolean);
    const rowsHtml = targets.map((p) => {
      const D = Gm.PLANTS[p.type];
      const sc = Gm.plantStartCost(g, lc, p, day * 24);
      const minKw = D.min * p.kw;
      const row = cur[p.id];
      const locks = Gm.ucCellLocks(g, p, row, day);
      const cells = row.map((v, c) => {
        const locked = locks[c];
        const cls = ['guccell', locked ? 'lock' : v ? 'on' : 'off', ev.shortCols[c] ? 'short' : ''].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-uccell="${p.id}:${c}" ${locked ? 'disabled' : ''} aria-label="${c * 2}時 ${locked ? '起動できない' : v ? '運転' : '停止'}">${c * 2}</button>`;
      }).join('');
      return `<div class="gucrow">
        <p class="spread grow"><b>${A.esc(Gm.nodeOf(g, p.site)?.name || '')} ${A.esc(D.short)} ${kw(p.kw)}</b><small>最低 ${kw(minKw)}・起動 ${D.start}h・起動費 ${yen(sc)}</small></p>
        <div class="gucgrid">${cells}</div>
      </div>`;
    }).join('');
    return `<h2>明日の運転計画（腕試し）</h2>
      <p class="small">翌日（${day + 1}日目）の 2 時間刻み 12 列。セルをタップして運転（緑）／停止（灰）を切り替えられます（斜線は最小停止・起動時間で起動不可）。</p>
      ${ucBarSvg(fc.bars, ev.shortCols)}
      ${rowsHtml}
      <div class="gedsave gucsum">
        <p class="small">あなたの計画：<b>${yen(ev.totalFuel)}</b>（運転 ${yen(ev.runFuel)}＋起動費 ${yen(ev.startCost)}）</p>
        <p class="small">自動の計画：<b>${yen(autoEval.totalFuel)}</b> ・ 差 <b class="${diffCls}">${diffStr}</b></p>
        ${shortLabels.length ? `<p class="small gneg">足りない時間帯（需要＋予備力に届かない）：${shortLabels.join('・')}</p>` : '<p class="small">すべての時間帯で需要＋予備力を満たしています</p>'}
        <p class="small note">※ 実際の需要で足りなくなる時間は自動で足します（コインは付きません）。</p>
      </div>
      <div class="gucbtns">
        <button type="button" class="btn primary" data-ucadopt>採用する</button>
        <button type="button" class="btn" data-ucreset>自動に戻す</button>
        ${g.ucPlan ? '<button type="button" class="btn" data-uccancel>採用をやめる</button>' : ''}
      </div>`;
  };

  let dlg = null;
  const rerender = () => {
    const body = dlg?.querySelector('[data-ucbody]');
    if (!body) return;
    body.innerHTML = renderHtml();
    bindBody();
  };
  const bindBody = () => {
    dlg.querySelectorAll('[data-uccell]').forEach((b) => {
      b.addEventListener('click', () => {
        const [pid, cs] = b.dataset.uccell.split(':');
        const c = Number(cs);
        const p = targets.find((x) => x.id === pid);
        if (!p) return;
        const locks = Gm.ucCellLocks(g, p, cur[pid], day);
        if (locks[c]) return;
        cur[pid][c] = cur[pid][c] ? 0 : 1;
        cur[pid] = Gm.ucNormalizeRow(g, p, cur[pid], day);
        rerender();
      });
    });
    dlg.querySelector('[data-ucreset]')?.addEventListener('click', () => {
      for (const p of targets) cur[p.id] = Gm.ucNormalizeRow(g, p, auto.rows[p.id], day);
      rerender();
    });
    dlg.querySelector('[data-ucadopt]')?.addEventListener('click', async () => {
      const r = Gm.adoptUcPlan(g, lc, day, cur);
      await save();
      dlg.remove();
      drawPanel(true);
      act('ucAdopt', { day: r.ucPlan.day, est: r.userEval.totalFuel });
    });
    dlg.querySelector('[data-uccancel]')?.addEventListener('click', async () => {
      Gm.clearUcPlan(g);
      await save();
      dlg.remove();
      drawPanel(true);
      A.toast('明日の運転計画の採用をやめた（自動のまま）');
    });
  };
  dlg = sheet(`<div data-ucbody>${renderHtml()}</div>`);
  bindBody();
}
