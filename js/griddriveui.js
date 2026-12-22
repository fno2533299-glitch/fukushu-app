// 1.34.0 製紙工場の相談の画面（抄紙機の区画の駆動。ベクトル制御）。工場・電鉄・照明の相談（gridmach.js ほか）の形を流用する
// 上の帯：ロールの絵と値 3 つ（速さ・トルク・磁束）。動く図：三相 → α-β → γ-δ の座標変換（i_γ1・i_δ1 が直流の棒になる）と、紙を通したときの速さ
// 下の帯：ふだん・紙を通す・温まる（温まるは間接形のときだけ）。動きを減らす設定では止まった絵だけ
import * as Gm from './grid.js';
import { info } from './help.js';
import { attachOverlay, bindConsultBadge, closeMotorSheet, consultChecksHtml, driveModelsTableHtml, isActiveSheet, syncConsultBadge } from './gridmach.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtYen = (v) => `${Math.round(v).toLocaleString('ja-JP')} 円`;
const man = (v) => `${(v / 10000).toLocaleString('ja-JP')} 万円`;
const pct = (v, n = 1) => `${(v * 100).toFixed(n)}%`;
const C_G = '#3a7bd5'; // i_γ1（磁束分）
const C_D = '#d9822b'; // i_δ1（トルク分）
const C_F = '#2f9e6a'; // 磁束 φ₂
const T0 = 0.4; // ふだんのトルク（pu。ゲームの絵）
const HINTS = {
  pg: '速さの検出：直流は速度発電機、誘導電動機はパルス発電機 PG で回転の速さを測り、指令との差を PI 制御でなくす（＋30 万円）。なしだと、負荷が増えた分だけ速さが下がったままになる',
};

export function openDriveConsultSheet({ grid, askId, vecOpen = false, unitButtonsHtml = '', onGoUnit = null, onSave = null, onDeliver = null, onAuto = null, onClose = null } = {}) {
  const ask = (grid?.mach?.asks || []).find((a) => a.id === askId);
  if (!ask) return;
  closeMotorSheet();
  const townName = Gm.nodeOf(grid, ask.town)?.name || ask.town;
  const daysLeft = Math.max(1, Math.ceil((ask.until - grid.t) / 24));
  const trig = Gm.DRIVE_TRIGGERS[ask.trigger] || Gm.DRIVE_TRIGGERS.app;
  const Mo = Gm.DRIVE_MOTOR;
  let D = Gm.normalizeDriveDesign(Gm.DRIVE_STD_DESIGN); // 初めは今の駆動（直流・速度発電機）
  const S = { E: Gm.evaluateDrive(D), run: Gm.driveDipRun(D), mode: 'normal', lastKey: 'sys', tau: 0, last: 0, roll: 0 };
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gconsult gdrive';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', `${townName}の製紙工場の相談`);
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head">
      <button class="back gm-back" type="button" data-gmclose>‹ 戻る</button>
      <div class="gm-title"><b>相談：${esc(townName)}の製紙工場から（抄紙機の区画の駆動）${info('values')}</b><small>直流か交流か、方式を選ぶ</small></div>
    </header>
    <div class="gm-top">
      <svg class="gm-mini" data-dc="mini" viewBox="0 0 110 96" role="img" aria-label="紙を送るロール"></svg>
      <div class="gm-topr">
        <div class="gm-vals" data-dc="vals" aria-live="polite"></div>
        <div class="gc-topacts"><button type="button" class="gc-badge" data-dc="badge"></button></div>
      </div>
    </div>
    <div class="gm-body gc-body">
      <section class="gc-card gc-ask">
        <p class="spread gc-askhead"><b>${esc(townName)}の製紙工場から</b><small class="gc-nowrap">${esc(trig)} ・ あと ${daysLeft} 日</small></p>
        <p class="small gc-lead">紙を引っぱって送るロールの電動機（100 kW 級）。区画どうしの速さがずれたり、引っぱる力が狂うと紙が切れる</p>
        <ul class="gc-req">
          <li>速さの精度 ±${(Gm.DRIVE_ACC * 100).toFixed(1)}%（負荷が変わっても元の速さに戻る）</li>
          <li>紙を通したとき（負荷が急に ${Gm.DRIVE_P.dT} pu 増える）の速さの落ち込み ${(Gm.DRIVE_DIP_MAX * 100).toFixed(0)}% 以内</li>
          <li>張力（トルク）が指令の ±${(Gm.DRIVE_TENSION * 100).toFixed(0)}% 以内（軽い〜重い負荷、電動機が温まっても）</li>
          <li>設備と保守の費用は工場が払う。電力はどの方式も同じ</li>
        </ul>
        <p class="gm-note gc-reward" data-dc="reward"></p>
      </section>
      <section class="gc-card"><div data-dc="design"></div></section>
      <section class="gm-pane">
        <p class="gm-lbl" data-dc="figLbl"></p>
        <svg class="gm-svg" data-dc="fig" viewBox="0 0 340 150" role="img" aria-label="三相から回転座標への座標変換"></svg>
        <p class="gm-note gd-cap" data-dc="figCap"></p>
        <p class="gm-lbl">紙を通したときの速さ（6 秒。動く図は 1/4 の速さ）</p>
        <svg class="gm-svg" data-dc="speed" viewBox="0 0 340 96" role="img" aria-label="紙を通したときの速さの変化"></svg>
        <p class="gm-note" data-dc="figNote"></p>
      </section>
      <section class="gc-card"><div data-dc="result"></div></section>
      <h3 class="gc-h">抄紙機の駆動の型番</h3>
      <div data-dc="models"></div>
      ${unitButtonsHtml ? `<div class="gm-units">${unitButtonsHtml}</div>` : ''}
      <p class="gm-note">電動機の値（電気機器学2 Q42 と同じ）：p = ${Mo.p}、M = ${Mo.M.toFixed(2)} H、L₂ = ${Mo.L2.toFixed(2)} H、r₂ = ${Mo.r2.toFixed(2)} Ω。φ₂* = ${Mo.phi2.toFixed(2)} Wb、i_δ1* = ${Mo.idelta} A で ω_st* = ${Gm.driveWst().toFixed(0)} rad/s、温まって r₂ = ${Mo.r2hot.toFixed(2)} Ω なら正しくは ${Gm.driveWst(Mo.r2hot).toFixed(0)} rad/s。</p>
      <p class="gm-note">${esc(Gm.DRIVE_WHY)}。</p>
    </div>
    <div class="gc-toast" data-dc="toast" hidden role="status"></div>
    <nav class="gm-barbot" aria-label="運転">
      <div class="gm-seg">
        <button type="button" data-dcmode="normal" class="on">ふだん</button>
        <button type="button" data-dcmode="paper">紙を通す</button>
        <button type="button" data-dcmode="hot">温まる</button>
      </div>
    </nav>
  </div>`;

  const state = attachOverlay(ov, onClose);
  const $ = (n) => ov.querySelector(`[data-dc="${n}"]`);
  let toastTimer = 0;
  const toast = (msg) => {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 2200);
  };
  const hotOk = () => D.sys === 'vec' && (D.phase === 'ind' || D.phase === 'indc');

  function drawDesign() {
    const vec = D.sys === 'vec';
    const rows = [
      { key: 'sys', label: '方式', opts: Object.entries(Gm.DRIVE_SYS).map(([k, v]) => [k, v.name, k === 'vec' && !vecOpen]) },
      { key: 'pg', label: '速さの検出', opts: [['0', 'なし', vec], ['1', `あり（${Gm.DRIVE_SYS[D.sys].sensor}・＋30 万円）`, false]] },
      ...(vec ? [{ key: 'phase', label: '磁束の位相の求め方', opts: Object.entries(Gm.DRIVE_PHASE).map(([k, v]) => [k, `${v.name}${v.cost ? `・＋${v.cost / 10000} 万円` : ''}`, false]) }] : []),
    ];
    const cur = (k) => (k === 'pg' ? (D.pg ? '1' : '0') : D[k]);
    const hint = S.lastKey === 'sys' ? Gm.DRIVE_SYS[D.sys].text : S.lastKey === 'phase' && D.phase ? Gm.DRIVE_PHASE[D.phase].text : HINTS[S.lastKey] || Gm.DRIVE_SYS[D.sys].text;
    const locks = [];
    if (!vecOpen) locks.push('ベクトル制御は研究で開く（ベクトル制御・1979）');
    if (vec) locks.push(`速さの検出「なし」は選べない：${Gm.DRIVE_NO_SENSORLESS}`);
    else locks.push('磁束の位相の求め方はベクトル制御のときだけ選べる');
    const wst = D.phase === 'ind' || D.phase === 'indc'
      ? `<p class="gc-kv gd-eq">ω_st* = r₂M/L₂ · i_δ1*/φ₂* ＝ ${Mo.r2.toFixed(2)}×${Mo.M.toFixed(2)}/${Mo.L2.toFixed(2)} × ${Mo.idelta}/${Mo.phi2.toFixed(2)} ＝ ${Gm.driveWst().toFixed(0)} rad/s。温まって r₂ が変わると、この計算がずれる${D.phase === 'indc' ? '（補償で r₂ を直す）' : ''}</p>`
      : '';
    $('design').innerHTML =
      rows
        .map((c) => `<div class="gc-row"><span class="gc-lbl">${c.label}</span><div class="gc-segbox"><div class="gm-seg gc-seg" data-dckey="${c.key}">${c.opts.map(([v, t, off]) => `<button type="button" data-dcv="${v}" class="${String(cur(c.key)) === v ? 'on' : ''}"${off ? ' disabled aria-disabled="true"' : ''}>${esc(t)}</button>`).join('')}</div></div></div>`)
        .join('') +
      locks.map((t) => `<p class="small gc-lock">${esc(t)}</p>`).join('') +
      `<p class="gc-hint"><b>${esc(rows.find((r) => r.key === S.lastKey)?.label || '方式')}：</b>${esc(hint)}</p>${wst}<p class="gc-kv">設備費（工場の負担） <b>${fmtYen(S.E.cost)}</b>・保守 <b>${fmtYen(S.E.upkeep)}/年</b></p>`;
    $('design').querySelectorAll('[data-dckey]').forEach((seg) =>
      seg.querySelectorAll('button').forEach((b) =>
        b.addEventListener('click', () => {
          if (b.disabled) return;
          const k = seg.dataset.dckey;
          S.lastKey = k;
          D = Gm.normalizeDriveDesign({ ...D, [k]: k === 'pg' ? b.dataset.dcv === '1' : b.dataset.dcv, ...(k === 'sys' && b.dataset.dcv === 'vec' && !D.phase ? { phase: 'ind' } : {}) });
          reEval();
        }),
      ),
    );
  }

  function drawResult() {
    const E = S.E;
    const py = E.pass ? Gm.drivePayYears(E) : null;
    const base = Gm.evaluateDrive(Gm.DRIVE_STD_DESIGN);
    const vecLocked = E.d.sys === 'vec' && !vecOpen;
    const pay = E.id === base.id ? '基準（おまかせ：直流・速度発電機）' : py != null ? `${py.toFixed(1)} 年（(${man(E.cost)}−${man(base.cost)})÷(${man(base.upkeep)}−${man(E.upkeep)})）` : '—';
    syncConsultBadge($('badge'), E);
    $('result').innerHTML = `<p class="gc-verdict ${E.pass ? 'ok' : 'ng'}">${E.pass ? '相談の条件をすべて満たした' : '満たしていない条件がある'}</p>
      ${consultChecksHtml(E.checks)}
      <p class="gc-kv gc-kvrow"><span>設備費 <b>${fmtYen(E.cost)}</b></span><span class="gc-nowrap">保守 <b>${fmtYen(E.upkeep)}/年</b></span><span class="gc-nowrap">力率 <b>${E.pf.toFixed(2)}</b></span></p>
      <p class="gc-kv">元が取れる年数 <b>${pay}</b></p>
      <p class="small">電力（kW）はどれも同じ（一定の速さで紙を送るので、ポンプの 3 乗則の省エネはない）。${E.inverter ? 'インバータなので、納めた工場の力率は 0.95 になる。' : 'サイリスタの変換器は力率 0.80 前後で電流がひずむ（納めても工場の力率は今のまま）。'}</p>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-dcsave>型番として残す</button>
        <button type="button" class="btn primary" data-dcdeliver ${E.pass && !vecLocked ? '' : 'disabled'}>この設計で納める</button>
      </div>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-dcauto>おまかせ（直流・速度発電機・見返りなし）</button>
        <button type="button" class="btn" data-dcclose>あとで</button>
      </div>`;
    const r = Gm.driveRewardPreview(grid, askId, E);
    $('reward').innerHTML = r ? `<b>見返り</b>：相談料 ${fmtYen(r.fee)}（設備費）・町の信用・需給調整契約の件数に数える${r.pfUp ? '・工場の力率 0.95' : ''}` : '';
    ov.querySelector('[data-dcsave]').onclick = async () => {
      const res = onSave ? await onSave(D) : Gm.saveDriveModel(grid, D);
      if (!res?.ok) return toast(res?.why || '保存できなかった');
      toast(`${res.model.id} を型番として残した`);
      drawModels();
    };
    ov.querySelector('[data-dcdeliver]').onclick = async () => {
      if (!E.pass || !onDeliver) return;
      const res = await onDeliver(askId, D);
      if (!res?.ok) return toast(res?.why || '納められなかった');
      closeMotorSheet();
    };
    ov.querySelector('[data-dcauto]').onclick = async () => {
      if (onAuto) await onAuto(askId);
      closeMotorSheet();
    };
    ov.querySelector('[data-dcclose]').onclick = closeMotorSheet;
    ov.querySelectorAll('[data-chk]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.chk;
        const next = k === 'tension' ? (hotOk() ? 'hot' : null) : 'paper';
        if (next) {
          S.mode = next;
          S.tau = 0;
          syncModeBtns();
          drawFig();
        }
        ov.querySelector('.gm-pane')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }),
    );
  }

  function drawModels() {
    $('models').innerHTML = driveModelsTableHtml(grid, { interactive: true });
    $('models').querySelectorAll('[data-dcload]').forEach((row) =>
      row.addEventListener('click', () => {
        const m = (grid?.mach?.models || []).find((x) => x.id === row.dataset.dcload);
        if (!m?.d) return;
        if (m.d.sys === 'vec' && !vecOpen) return toast('ベクトル制御は研究で開く');
        D = Gm.normalizeDriveDesign(m.d);
        reEval();
        toast(`${m.id} を呼び出した`);
      }),
    );
  }

  function syncModeBtns() {
    if (S.mode === 'hot' && !hotOk()) S.mode = 'normal';
    ov.querySelectorAll('[data-dcmode]').forEach((b) => {
      b.classList.toggle('on', b.dataset.dcmode === S.mode);
      if (b.dataset.dcmode === 'hot') {
        b.disabled = !hotOk();
        b.setAttribute('aria-disabled', String(!hotOk()));
      }
    });
  }

  function reEval() {
    S.E = Gm.evaluateDrive(D);
    S.run = Gm.driveDipRun(D);
    syncModeBtns();
    drawDesign();
    drawResult();
    drawFig();
  }

  // ---- 動く図 ----
  // いまの状態：速さ w・トルク T（pu）・磁束（指令との比）・指令の電流（γ・δ）と実際の磁束の向きのずれ（ラジアン）
  function phase() {
    const tr = S.run.trace;
    let w = 1, T = T0, flux = 1, err = 0, tSim = null, iq = T0, mix = 0;
    if (S.mode === 'paper') {
      tSim = still ? 0.9 : ((S.tau * 0.25) % 6);
      const k = Math.min(tr.length - 1, Math.max(0, Math.round(tSim / 0.01)));
      const p = tr[k];
      w = p[1];
      T = T0 + p[2];
      iq = T;
    } else if (S.mode === 'hot') {
      const h = still ? 1 : Math.min(1, S.tau / 5); // 5 秒で温まる（絵）
      const rated = 1; // 重い負荷（定格）で温まる
      iq = rated;
      if (D.phase === 'ind') {
        const k = 1 + (Gm.DRIVE_P.r2hot - 1) * h;
        const d = Gm.driveDetune(k, Gm.DRIVE_P.idq);
        T = rated * (1 + d.err);
        flux = d.flux;
        err = Math.atan(Gm.DRIVE_P.idq) - Math.atan(Gm.DRIVE_P.idq / k);
      } else {
        const bump = Math.sin(Math.PI * h) * 0.25; // 補償が追いつくまで少しだけずれて戻る（絵）
        const k = 1 + (Gm.DRIVE_P.r2hot - 1) * bump;
        const d = Gm.driveDetune(k, Gm.DRIVE_P.idq);
        T = rated * (1 + d.err);
        flux = d.flux;
        err = Math.atan(Gm.DRIVE_P.idq) - Math.atan(Gm.DRIVE_P.idq / k);
      }
      mix = err;
    }
    return { w, T, flux, err, tSim, iq, mix };
  }
  function polar(cx, cy, r, a) {
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  }
  function arrow(x1, y1, x2, y2, color, w = 2, dash = '') {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const h = 6;
    const p1 = [x2 - h * Math.cos(a - 0.4), y2 - h * Math.sin(a - 0.4)];
    const p2 = [x2 - h * Math.cos(a + 0.4), y2 - h * Math.sin(a + 0.4)];
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/><path d="M${x2.toFixed(1)} ${y2.toFixed(1)} L${p1[0].toFixed(1)} ${p1[1].toFixed(1)} L${p2[0].toFixed(1)} ${p2[1].toFixed(1)}Z" fill="${color}"/>`;
  }
  function bars(x0, labels, vals, colors, mixes = [0, 0]) {
    // 右の棒：長さ＝値（回っても変わらない＝直流）。mixes は、ほかの成分が混ざった分（色を混ぜて描く）
    const base = 132, H = 100, scale = H / 3.2;
    let s = '';
    labels.forEach((lb, i) => {
      const x = x0 + 14 + i * 46;
      const v = Math.max(0, vals[i]);
      const h = Math.min(H, v * scale);
      s += `<rect x="${x}" y="${(base - h).toFixed(1)}" width="22" height="${h.toFixed(1)}" fill="${colors[i]}" fill-opacity=".85" rx="2"/>`;
      const mh = Math.min(h, Math.abs(mixes[i]) * scale);
      if (mh > 0.5) s += `<rect x="${x}" y="${(base - h).toFixed(1)}" width="22" height="${mh.toFixed(1)}" fill="${colors[1 - i]}" fill-opacity=".9" rx="2"/>`;
      s += `<text x="${x + 11}" y="${base + 11}" text-anchor="middle" class="mut">${lb}</text>`;
    });
    return s;
  }
  function drawFig() {
    const svg = $('fig');
    if (!svg) return;
    const p = phase();
    const W = 340;
    const dc = D.sys === 'dc';
    const vf = D.sys === 'vf';
    let s = '';
    // パネルの区切り
    s += `<line x1="112" y1="14" x2="112" y2="146" stroke="currentColor" stroke-opacity=".12"/><line x1="228" y1="14" x2="228" y2="146" stroke="currentColor" stroke-opacity=".12"/>`;
    const ig = 1; // 磁束分（指令。pu）
    const id = p.iq * Gm.DRIVE_P.idq; // トルク分（定格のトルクで i_δ/i_γ = 2.5）
    const Iamp = Math.hypot(ig, id);
    const th = S.roll * 2.2; // 電気角（絵の速さ）
    if (dc) {
      // 直流機：界磁と電機子はもともと分かれている（回らない）
      s += `<text x="4" y="11" class="mut">直流機</text>`;
      s += `<text x="56" y="54" text-anchor="middle" class="mut">電流は初めから</text><text x="56" y="68" text-anchor="middle" class="mut">2 本に分かれている</text>`;
      s += `<text x="56" y="92" text-anchor="middle" class="mut">（整流子が電機子の</text><text x="56" y="106" text-anchor="middle" class="mut">電流の向きを固定）</text>`;
      s += `<text x="116" y="11" class="mut">界磁と電機子の向き</text>`;
      const cx = 170, cy = 80;
      s += `<circle cx="${cx}" cy="${cy}" r="48" fill="none" stroke="currentColor" stroke-opacity=".2"/>`;
      s += arrow(cx, cy, cx + 44, cy, C_F, 2.5) + `<text x="${cx + 26}" y="${cy + 13}" class="mut">φ（界磁）</text>`;
      s += arrow(cx, cy, cx, cy - 20 - 22 * Math.min(1.5, p.T), C_D, 2.5) + `<text x="${cx + 4}" y="${cy - 40}" class="mut">I_a</text>`;
      s += `<text x="232" y="11" class="mut">I_f と I_a</text>`;
      s += bars(232, ['I_f', 'I_a'], [ig * 1.0, id / 1.6], [C_G, C_D]);
    } else {
      // 左：三相電流（流れる）
      s += `<text x="4" y="11" class="mut">三相 i_u・i_v・i_w</text>`;
      const y0 = 80, A = 18 * Math.min(1.8, Iamp / 2.2);
      const cols = ['#d64545', '#2f9e6a', '#3a7bd5'];
      const ph0 = Math.atan2(id, ig);
      for (let k = 0; k < 3; k++) {
        let d = '';
        for (let x = 0; x <= 100; x += 3) {
          const a = th - (100 - x) * 0.09 + ph0 - (k * 2 * Math.PI) / 3;
          d += `${x === 0 ? 'M' : 'L'}${(6 + x).toFixed(1)} ${(y0 - A * Math.cos(a)).toFixed(1)} `;
        }
        s += `<path d="${d}" fill="none" stroke="${cols[k]}" stroke-width="1.4"/>`;
      }
      s += `<line x1="6" y1="${y0}" x2="106" y2="${y0}" stroke="currentColor" stroke-opacity=".2"/>`;
      s += `<text x="56" y="140" text-anchor="middle" class="mut">交流（回る）</text>`;
      // まん中：α-β 平面。電流のベクトル・γ-δ 軸・磁束 φ₂
      const cx = 170, cy = 80, R = 48;
      s += `<text x="116" y="11" class="mut">α-β 平面</text>`;
      s += `<line x1="${cx - R - 4}" y1="${cy}" x2="${cx + R + 4}" y2="${cy}" stroke="currentColor" stroke-opacity=".25"/><line x1="${cx}" y1="${cy - R - 4}" x2="${cx}" y2="${cy + R + 4}" stroke="currentColor" stroke-opacity=".25"/>`;
      s += `<text x="${cx + R + 2}" y="${cy - 3}" class="mut">α</text><text x="${cx + 3}" y="${cy - R}" class="mut">β</text>`;
      const thG = th; // γ 軸（制御が「磁束の向き」と思っている向き）
      const thF = th + p.err; // 実際の磁束の向き
      if (!vf) {
        const [gx, gy] = polar(cx, cy, R, thG);
        const [dx, dy] = polar(cx, cy, R, thG + Math.PI / 2);
        s += `<line x1="${cx}" y1="${cy}" x2="${gx.toFixed(1)}" y2="${gy.toFixed(1)}" stroke="${C_G}" stroke-width="1" stroke-dasharray="4 3"/><text x="${gx.toFixed(1)}" y="${gy.toFixed(1)}" class="mut">γ</text>`;
        s += `<line x1="${cx}" y1="${cy}" x2="${dx.toFixed(1)}" y2="${dy.toFixed(1)}" stroke="${C_D}" stroke-width="1" stroke-dasharray="4 3"/><text x="${dx.toFixed(1)}" y="${dy.toFixed(1)}" class="mut">δ</text>`;
      }
      const [fx, fy] = polar(cx, cy, 30 * p.flux, thF);
      s += arrow(cx, cy, fx, fy, C_F, 2.5);
      const ang = thG + Math.atan2(id, ig);
      const [ix, iy] = polar(cx, cy, Math.min(R, 14 * Iamp), ang);
      s += arrow(cx, cy, ix, iy, '#c0392b', 2);
      s += `<text x="${cx - R}" y="140" class="mut">→ 電流 i₁　→ 磁束 φ₂</text>`;
      // 右：γ-δ（回転座標）の棒
      s += `<text x="232" y="11" class="mut">${vf ? '磁束分・トルク分（結果）' : '回転座標 γ-δ'}</text>`;
      const rel = Math.atan2(id, ig) - p.err; // 実際の磁束から見た電流の向き
      const gTrue = Iamp * Math.cos(rel);
      const dTrue = Iamp * Math.sin(rel);
      s += bars(232, ['i_γ1', 'i_δ1'], [gTrue, dTrue], [C_G, C_D], p.mix ? [Math.abs(gTrue - ig), Math.abs(dTrue - id)] : [0, 0]);
    }
    svg.innerHTML = s;
    $('figLbl').textContent = dc ? '直流機：界磁 I_f と電機子 I_a（もともと分かれている）' : vf ? 'V/f：三相 → α-β（電流を分けて決めてはいない）' : 'ベクトル制御：三相 → α-β → 磁束にそろえた γ-δ';
    $('figCap').textContent = dc
      ? '直流機はもともと界磁とトルクの電流が分かれている。誘導電動機でも座標変換で同じ形にするのがベクトル制御（電気機器学2 U03・U05）'
      : '三相 → 二相 → 回転座標（電気機器学2 U05）。γ-δ 軸が電流と一緒に回るので、i_γ1・i_δ1 は回っても長さが変わらない（直流の棒）';
    drawSpeed(p);
    let note = '';
    if (S.mode === 'paper') note = D.sys === 'vf' ? 'V/f：トルクが二次回路の遅れのあとでしか出ず、i_δ1 の棒がゆっくり伸びる。速さが大きく下がって揺れる' : D.pg ? `${dc ? '直流は電機子電流' : 'ベクトル制御は i_δ1'} の棒がすぐ伸び、速さは少し下がってすぐ戻る` : '速さの検出がないので、負荷が増えた分だけ速さが下がったまま戻らない';
    else if (S.mode === 'hot') note = D.phase === 'ind' ? `温まって r₂ が ${Gm.DRIVE_P.r2hot} 倍：計算したすべり周波数が小さすぎ、γ 軸が磁束から ${((p.err * 180) / Math.PI).toFixed(1)}° ずれる。磁束 +${pct(p.flux - 1)}・トルク +${pct(p.T - 1)}（棒の色が混ざる）` : '補償で r₂ を直すので、γ 軸は磁束にそろったまま（少しずれても戻る）';
    else note = dc ? 'ふだん：界磁で磁束、電機子電流でトルクを決める' : vf ? 'ふだん：電圧と周波数の比を一定にして回す。電流の磁束分・トルク分は結果として決まる' : 'ふだん：i_γ1 で磁束、i_δ1 でトルクを別々に決める';
    $('figNote').textContent = note;
    $('vals').innerHTML = `<p><span>速さ</span><b>${(p.w * 100).toFixed(1)}%</b></p><p><span>トルク</span><b>${p.T.toFixed(2)} pu</b></p><p><span>磁束</span><b>${Math.round(p.flux * 100)}%</b></p>`;
    const mini = $('mini');
    if (mini) {
      const a = S.roll;
      const spokes = [0, 1, 2].map((k) => {
        const [x, y] = polar(55, 52, 30, a + (k * 2 * Math.PI) / 3);
        return `<line x1="55" y1="52" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-opacity=".5" stroke-width="2"/>`;
      }).join('');
      mini.innerHTML = `<line x1="0" y1="${(18).toFixed(0)}" x2="110" y2="18" stroke="#c9b48a" stroke-width="3"/><circle cx="55" cy="52" r="34" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="5"/>${spokes}`;
    }
  }
  function drawSpeed(p) {
    const svg = $('speed');
    if (!svg) return;
    const tr = S.run.trace;
    const x0 = 34, x1 = 334, yT = 8, yB = 80;
    const lo = 0.85, hi = 1.01;
    const X = (t) => x0 + (t / 6) * (x1 - x0);
    const Y = (w) => yB - ((Math.max(lo, Math.min(hi, w)) - lo) / (hi - lo)) * (yB - yT);
    let s = `<line x1="${x0}" y1="${yB}" x2="${x1}" y2="${yB}" stroke="currentColor" stroke-opacity=".25"/>`;
    for (const v of [1, 0.98, 0.9]) s += `<text x="${x0 - 3}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end" class="mut">${Math.round(v * 100)}%</text>`;
    s += `<line x1="${x0}" y1="${Y(1).toFixed(1)}" x2="${x1}" y2="${Y(1).toFixed(1)}" stroke="currentColor" stroke-opacity=".2"/>`;
    s += `<line x1="${x0}" y1="${Y(0.98).toFixed(1)}" x2="${x1}" y2="${Y(0.98).toFixed(1)}" stroke="#d64545" stroke-opacity=".6" stroke-dasharray="4 3"/><text x="${x1}" y="${(Y(0.98) + 10).toFixed(1)}" text-anchor="end" class="mut">落ち込み 2%</text>`;
    s += `<line x1="${X(0.5).toFixed(1)}" y1="${yT}" x2="${X(0.5).toFixed(1)}" y2="${yB}" stroke="currentColor" stroke-opacity=".25" stroke-dasharray="2 3"/><text x="${(X(0.5) + 3).toFixed(1)}" y="${yB + 12}" class="mut">紙を通す</text>`;
    let d = '';
    for (let i = 0; i < tr.length; i += 2) d += `${i ? 'L' : 'M'}${X(tr[i][0]).toFixed(1)} ${Y(tr[i][1]).toFixed(1)} `;
    s += `<path d="${d}" fill="none" stroke="${S.E.checks[1].ok ? '#2f9e6a' : '#d64545'}" stroke-width="1.6"/>`;
    s += `<text x="${x1}" y="${yB + 12}" text-anchor="end" class="mut">6 秒</text>`;
    if (p.tSim != null) s += `<circle cx="${X(p.tSim).toFixed(1)}" cy="${Y(p.w).toFixed(1)}" r="3.5" fill="${C_D}"/>`;
    svg.innerHTML = s;
  }
  function frame(ts) {
    if (!isActiveSheet(state) || !ov.isConnected) return;
    if (!document.hidden) {
      const dt = S.last ? Math.min(0.1, (ts - S.last) / 1000) : 0;
      S.last = ts;
      S.tau += dt;
      S.roll += dt * 1.6 * phase().w;
      drawFig();
    }
    state.raf = requestAnimationFrame(frame);
  }

  ov.querySelector('[data-gmclose]').onclick = closeMotorSheet;
  ov.querySelectorAll('[data-dcmode]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.disabled) return;
      S.mode = b.dataset.dcmode;
      S.tau = 0;
      syncModeBtns();
      drawFig();
    }),
  );
  ov.querySelectorAll('[data-unitgo]').forEach((b) =>
    b.addEventListener('click', () => {
      const uid = b.dataset.unitgo;
      closeMotorSheet();
      onGoUnit?.(uid);
    }),
  );
  bindConsultBadge($('badge'), ov);
  reEval();
  drawModels();
  if (!still) state.raf = requestAnimationFrame(frame);
  return state;
}
