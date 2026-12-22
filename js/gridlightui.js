// 1.32.0 照明の相談の画面（商店街の売り場の照明。光束法）。工場・電鉄の相談（gridmach.js・gridtrainui.js）の形を流用する
// 上の帯：売り場の断面（天井・壁・台）に器具を並べ、直接形は下へ、半間接形は天井で反射してから台へ届く光の線。台の上に照度
// その下：掃除の回数で照度が日数で下がって掃除で戻るのこぎり形（平均が保守率 M）
import * as Gm from './grid.js';
import { info } from './help.js';
import { attachOverlay, bindConsultBadge, closeMotorSheet, consultChecksHtml, isActiveSheet, lightModelsTableHtml, syncConsultBadge } from './gridmach.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtYen = (v) => `${Math.round(v).toLocaleString('ja-JP')} 円`;
const num = (v, n = 0) => v.toLocaleString('ja-JP', { minimumFractionDigits: n, maximumFractionDigits: n });
const LIGHT_COL = { inc: '#ffc865', fl: '#f2f8ff', hg: '#b9dcff' };
const ROOM_COL = { light: { ceil: '#efe8d8', wall: '#e4dccb' }, dark: { ceil: '#6f5b49', wall: '#5e4c3d' } };

export function openLightConsultSheet({ grid, askId, unitButtonsHtml = '', onGoUnit = null, onSave = null, onDeliver = null, onAuto = null, onClose = null } = {}) {
  const ask = (grid?.mach?.asks || []).find((a) => a.id === askId);
  if (!ask) return;
  closeMotorSheet();
  const townName = Gm.nodeOf(grid, ask.town)?.name || ask.town;
  const daysLeft = Math.max(1, Math.ceil((ask.until - grid.t) / 24));
  const trig = Gm.LIGHT_TRIGGERS[ask.trigger] || Gm.LIGHT_TRIGGERS.app;
  const R = Gm.LIGHT_ROOM;
  let D = Gm.normalizeLightDesign(Gm.LIGHT_STD_DESIGN); // 初めは今の売り場（白熱・直接形・暗い・年 1 回）
  const S = { E: Gm.evaluateLight(D), lastKey: 'src', tau: 0, last: 0 };
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gconsult glight';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', `${townName}の商店街の相談`);
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head">
      <button class="back gm-back" type="button" data-gmclose>‹ 戻る</button>
      <div class="gm-title"><b>相談：${esc(townName)}の商店街から（売り場の照明）${info('values')}</b><small>光束法で灯数を決める</small></div>
    </header>
    <div class="gm-top">
      <svg class="gm-mini" data-lc="mini" viewBox="0 0 110 110" role="img" aria-label="光源"></svg>
      <div class="gm-topr">
        <div class="gm-vals" data-lc="vals" aria-live="polite"></div>
        <div class="gc-topacts"><button type="button" class="gc-badge" data-lc="badge"></button></div>
      </div>
    </div>
    <div class="gm-body gc-body">
      <section class="gc-card gc-ask">
        <p class="spread gc-askhead"><b>${esc(townName)}の商店街から</b><small class="gc-nowrap">${esc(trig)} ・ あと ${daysLeft} 日</small></p>
        <p class="small gc-lead">夜の売り場を明るくしたい。今は白熱電球・直接形で、天井と壁は暗い色</p>
        <ul class="gc-req">
          <li>売り場：間口 X = ${R.X} m・奥行 Y = ${R.Y} m（A = ${Gm.LIGHT_A} m²）、作業面（台）から器具まで H = ${R.H} m</li>
          <li>室指数 K = XY ÷ {H(X+Y)} = ${Gm.LIGHT_A} ÷ (${R.H} × ${R.X + R.Y}) = <b>${num(Gm.LIGHT_K, 1)}</b></li>
          <li>平均照度 ${R.E} lx 以上・品物の色が自然に見える・まぶしくない</li>
          <li>電力（電気代）はできるだけ少なく。器具と工事の費用は商店街が払う</li>
        </ul>
        <p class="gm-note gc-reward" data-lc="reward"></p>
      </section>
      <section class="gc-card"><div data-lc="design"></div></section>
      <section class="gm-pane">
        <p class="gm-lbl">売り場の断面（器具は間をあけて描く）</p>
        <svg class="gm-svg" data-lc="room" viewBox="0 0 340 170" role="img" aria-label="売り場の断面と光の届き方"></svg>
        <p class="gm-lbl">台の上の照度：汚れで下がり、掃除で戻る（1 年）</p>
        <svg class="gm-svg" data-lc="saw" viewBox="0 0 340 110" role="img" aria-label="照度の変化"></svg>
        <p class="gm-note" data-lc="sawNote"></p>
      </section>
      <section class="gc-card"><div data-lc="result"></div></section>
      <h3 class="gc-h">売り場の照明の型番</h3>
      <div data-lc="models"></div>
      ${unitButtonsHtml ? `<div class="gm-units">${unitButtonsHtml}</div>` : ''}
      <p class="gm-note">${esc(Gm.LIGHT_WHY)}。</p>
    </div>
    <div class="gc-toast" data-lc="toast" hidden role="status"></div>
  </div>`;

  const state = attachOverlay(ov, onClose);
  const $ = (n) => ov.querySelector(`[data-lc="${n}"]`);
  let toastTimer = 0;
  const toast = (msg) => {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 2200);
  };

  const ROWS = [
    { key: 'src', label: '光源', opts: Object.entries(Gm.LIGHT_SRC).map(([k, v]) => [k, v.name]), hint: (d) => Gm.LIGHT_SRC[d.src].text },
    { key: 'fix', label: '器具', opts: Object.entries(Gm.LIGHT_FIX).map(([k, v]) => [k, v.name]), hint: (d) => Gm.LIGHT_FIX[d.fix].text },
    { key: 'room', label: '内装（天井・壁）', opts: Object.entries(Gm.LIGHT_ROOMC).map(([k, v]) => [k, v.cost ? `${v.name}（+${num(v.cost)} 円）` : v.name]), hint: (d) => Gm.LIGHT_ROOMC[d.room].text },
    { key: 'clean', label: '掃除', opts: Object.entries(Gm.LIGHT_CLEAN).map(([k, v]) => [k, `${v.name}（M = ${v.M.toFixed(2)}）`]), hint: (d) => Gm.LIGHT_CLEAN[d.clean].text },
  ];

  function drawDesign() {
    const E = S.E;
    const row = ROWS.find((r) => r.key === S.lastKey) || ROWS[0];
    $('design').innerHTML =
      ROWS.map((c) => `<div class="gc-row"><span class="gc-lbl">${c.label}</span><div class="gc-segbox"><div class="gm-seg gc-seg" data-lckey="${c.key}">${c.opts.map(([v, t]) => `<button type="button" data-lcv="${v}" class="${D[c.key] === v ? 'on' : ''}">${esc(t)}</button>`).join('')}</div></div></div>`).join('') +
      `<p class="gc-hint"><b>${esc(row.label)}：</b>${esc(row.hint(D))}</p>
      <p class="gc-kv">照明率 U <b>${E.U.toFixed(2)}</b>（K = ${num(Gm.LIGHT_K, 1)}・${esc(Gm.LIGHT_FIX[D.fix].name)}・内装 ${esc(Gm.LIGHT_ROOMC[D.room].short)}）・保守率 M <b>${E.M.toFixed(2)}</b>・光束 F <b>${num(E.F)} lm</b>／灯</p>
      <p class="gc-kv">設備費（商店街の負担） <b>${fmtYen(E.cost)}</b></p>`;
    $('design').querySelectorAll('[data-lckey]').forEach((seg) =>
      seg.querySelectorAll('button').forEach((b) =>
        b.addEventListener('click', () => {
          const k = seg.dataset.lckey;
          S.lastKey = k;
          D = Gm.normalizeLightDesign({ ...D, [k]: b.dataset.lcv });
          reEval();
        }),
      ),
    );
  }

  function drawResult() {
    const E = S.E;
    const py = E.pass ? Gm.lightPayYears(E) : null;
    const pay = E.id === Gm.lightModelId(Gm.LIGHT_STD_DESIGN) ? '基準（今の売り場）' : py != null ? `${py.toFixed(1)} 年（今の売り場と比べて）` : '—（電気代が減らない）';
    const kTxt = E.k < 1 - 1e-9 ? `−${Math.round((1 - E.k) * 100)}%` : E.k > 1 + 1e-9 ? `+${Math.round((E.k - 1) * 100)}%` : '±0%';
    syncConsultBadge($('badge'), E);
    $('result').innerHTML = `<p class="gc-verdict ${E.pass ? 'ok' : 'ng'}">${E.pass ? '相談の条件をすべて満たした' : '満たしていない条件がある'}</p>
      ${consultChecksHtml(E.checks)}
      <p class="gc-kv gc-formula">${esc(E.formula)}</p>
      <p class="gc-kv">できた平均照度 E' = N·F·U·M ÷ A = ${E.N} × ${num(E.F)} × ${E.U.toFixed(2)} × ${E.M.toFixed(2)} ÷ ${Gm.LIGHT_A} = <b>${num(E.Eg)} lx</b></p>
      <p class="gc-kv gc-kvrow"><span>灯数 <b>${E.N} 灯</b>・電力 <b>${E.kW.toFixed(2)} kW</b>（今の売り場の ${E.r.toFixed(2)} 倍）</span><span class="gc-nowrap">設備費 <b>${fmtYen(E.cost)}</b></span></p>
      <p class="gc-kv">1 年の電力量 <b>${num(E.kWh)} kWh</b>（1 日 5 時間）・電気代 <b>${fmtYen(E.yenYear)}</b>／年（${E.rate} 円/kWh）</p>
      <p class="gc-kv">毎年の費用 <b>${fmtYen(E.run)}</b>（ランプ代 ${fmtYen(E.lampYen)}・掃除代 ${fmtYen(Gm.LIGHT_CLEAN[D.clean].cost)}）</p>
      <p class="gc-kv">元が取れる年数 <b>${pay}</b></p>
      <p class="gc-kv">納めた町の電灯の需要 <b>×${E.k.toFixed(3)}</b>（${kTxt}。1 − ${Gm.LIGHT_SHARE} × (1 − ${E.r.toFixed(3)})。電灯のうち店と街路の分 ${Math.round(Gm.LIGHT_SHARE * 100)}% に効く）</p>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-lcsave>型番として残す</button>
        <button type="button" class="btn primary" data-lcdeliver ${E.pass ? '' : 'disabled'}>この設計で納める</button>
      </div>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-lcauto>おまかせ（今の白熱電球のまま・見返りなし）</button>
        <button type="button" class="btn" data-lcclose>あとで</button>
      </div>`;
    const r = Gm.lightRewardPreview(grid, askId, E);
    $('reward').innerHTML = r ? `<b>見返り</b>：相談料 ${fmtYen(r.fee)}（設備費）・評判で 1 年以内に入れ替わる電灯 ${r.spread} か所・町の信用・町の賑わい ＋1 点（照明）` : '';
    ov.querySelector('[data-lcsave]').onclick = async () => {
      const res = onSave ? await onSave(D) : Gm.saveLightModel(grid, D);
      if (!res?.ok) return toast(res?.why || '保存できなかった');
      toast(`${res.model.id} を型番として残した`);
      drawModels();
    };
    ov.querySelector('[data-lcdeliver]').onclick = async () => {
      if (!E.pass || !onDeliver) return;
      const res = await onDeliver(askId, D);
      if (!res?.ok) return toast(res?.why || '納められなかった');
      closeMotorSheet();
    };
    ov.querySelector('[data-lcauto]').onclick = async () => {
      if (onAuto) await onAuto(askId);
      closeMotorSheet();
    };
    ov.querySelector('[data-lcclose]').onclick = closeMotorSheet;
    ov.querySelectorAll('[data-chk]').forEach((b) =>
      b.addEventListener('click', () => {
        ov.querySelector('.gm-pane')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }),
    );
  }

  function drawModels() {
    $('models').innerHTML = lightModelsTableHtml(grid, { interactive: true });
    $('models').querySelectorAll('[data-lcload]').forEach((row) =>
      row.addEventListener('click', () => {
        const m = (grid?.mach?.models || []).find((x) => x.id === row.dataset.lcload);
        if (!m?.d) return;
        D = Gm.normalizeLightDesign(m.d);
        reEval();
        toast(`${m.id} を呼び出した`);
      }),
    );
  }

  // ---- 売り場の断面 ----
  function drawRoom() {
    const E = S.E;
    const col = LIGHT_COL[D.src];
    const rc = ROOM_COL[D.room];
    const W = 340, ceilY = 18, fixY = 30, deskY = 128, floorY = 160, wl = 12, wr = W - 12;
    const shown = Math.min(E.N, 8);
    const gap = (wr - wl) / shown;
    let s = `<rect x="0" y="0" width="${W}" height="${floorY}" fill="#2a2e3a"/><rect x="0" y="0" width="${W}" height="${ceilY}" fill="${rc.ceil}"/>
      <rect x="0" y="${ceilY}" width="${wl}" height="${floorY - ceilY}" fill="${rc.wall}"/><rect x="${wr}" y="${ceilY}" width="${W - wr}" height="${floorY - ceilY}" fill="${rc.wall}"/>
      <rect x="0" y="${floorY}" width="${W}" height="10" fill="#4a4038"/>`;
    // 光の線（器具ごと）
    const semi = D.fix === 'semi';
    const op = (v) => (D.room === 'dark' ? v * 0.75 : v);
    for (let i = 0; i < shown; i++) {
      const cx = wl + gap * (i + 0.5);
      if (semi) {
        s += `<path class="glray" d="M${cx} ${fixY - 3} L${cx - 14} ${ceilY} M${cx} ${fixY - 3} L${cx + 14} ${ceilY}" stroke="${col}" stroke-opacity="${op(0.8)}" stroke-width="1.6"/>`;
        s += `<path class="glray glrefl" d="M${cx - 14} ${ceilY} L${cx - 30} ${deskY} M${cx + 14} ${ceilY} L${cx + 30} ${deskY}" stroke="${col}" stroke-opacity="${op(0.45)}" stroke-width="1.3"/>`;
        s += `<path class="glray" d="M${cx} ${fixY + 4} L${cx} ${deskY}" stroke="${col}" stroke-opacity="${op(0.35)}" stroke-width="1.1"/>`;
      } else {
        s += `<path class="glray" d="M${cx} ${fixY + 4} L${cx - 18} ${deskY} M${cx} ${fixY + 4} L${cx} ${deskY} M${cx} ${fixY + 4} L${cx + 18} ${deskY}" stroke="${col}" stroke-opacity="${op(0.7)}" stroke-width="1.5"/>`;
      }
    }
    // 器具（光源の形）
    for (let i = 0; i < shown; i++) {
      const cx = wl + gap * (i + 0.5);
      s += `<line x1="${cx}" y1="${ceilY}" x2="${cx}" y2="${fixY - 6}" stroke="#555" stroke-width="1"/>`;
      if (D.src === 'fl') s += `<rect x="${cx - 13}" y="${fixY - 4}" width="26" height="6" rx="3" fill="${col}" stroke="#8b96a8" stroke-width=".8"/>`;
      else if (D.src === 'hg') s += `<path d="M${cx - 11} ${fixY + 3} Q${cx} ${fixY - 12} ${cx + 11} ${fixY + 3}Z" fill="#7c8698"/><circle cx="${cx}" cy="${fixY + 2}" r="4" fill="${col}"/>`;
      else s += `<circle cx="${cx}" cy="${fixY}" r="4.5" fill="${col}" stroke="#a0813f" stroke-width=".8"/>`;
      if (semi) s += `<path d="M${cx - 9} ${fixY + 4} Q${cx} ${fixY + 11} ${cx + 9} ${fixY + 4}" fill="#cfc6b5" stroke="#8d8270" stroke-width=".8"/>`;
    }
    // 台と照度
    s += `<rect x="40" y="${deskY}" width="110" height="8" fill="#8a6a48"/><rect x="190" y="${deskY}" width="110" height="8" fill="#8a6a48"/>
      <rect x="48" y="${deskY + 8}" width="6" height="${floorY - deskY - 8}" fill="#6d543a"/><rect x="136" y="${deskY + 8}" width="6" height="${floorY - deskY - 8}" fill="#6d543a"/>
      <rect x="198" y="${deskY + 8}" width="6" height="${floorY - deskY - 8}" fill="#6d543a"/><rect x="286" y="${deskY + 8}" width="6" height="${floorY - deskY - 8}" fill="#6d543a"/>`;
    s += `<text x="170" y="${deskY - 6}" text-anchor="middle" class="gllux" fill="#fff">${num(E.Eg)} lx</text>`;
    s += `<text x="${W - 16}" y="${fixY + 22}" text-anchor="end" class="glmut">×${E.N} 灯${E.N > shown ? `（絵は ${shown} 灯）` : ''}</text>`;
    s += `<text x="${wl + 4}" y="${floorY - 4}" class="glmut">H = ${R.H} m</text>`;
    $('room').innerHTML = s;
    const mini = $('mini');
    if (mini) {
      const fig = D.src === 'fl' ? `<rect x="25" y="48" width="60" height="14" rx="7" fill="${col}" stroke="#8b96a8"/>` : D.src === 'hg' ? `<path d="M30 60 Q55 18 80 60Z" fill="#7c8698"/><circle cx="55" cy="58" r="10" fill="${col}"/>` : `<circle cx="55" cy="50" r="18" fill="${col}" stroke="#a0813f"/><rect x="47" y="66" width="16" height="12" fill="#9a9a9a"/>`;
      mini.innerHTML = `<circle cx="55" cy="52" r="40" fill="${col}" fill-opacity=".18"/>${fig}<text x="55" y="106" text-anchor="middle" class="mut">${esc(Gm.LIGHT_SRC[D.src].short)}</text>`;
    }
  }

  // ---- 照度ののこぎり形（掃除の間で E0 から下がり、平均が E' ＝ M × E0） ----
  const LOOP = 8; // 秒で 1 年
  function luxAt(day) {
    const E = S.E;
    const n = D.clean === 'y4' ? 4 : 1;
    const per = 365 / n;
    const x = (day % per) / per; // 掃除からの進み 0..1
    const E0 = E.Eg / E.M; // 新品・掃除直後
    const Emin = E0 * (2 * E.M - 1); // 平均が M × E0 になるよう直線で下がる（ゲームの絵）
    return E0 - (E0 - Emin) * x;
  }
  function drawSaw() {
    const E = S.E;
    const W = 340, x0 = 34, x1 = W - 6, yTop = 8, yBot = 92;
    const E0 = E.Eg / E.M;
    const maxV = Math.max(E0, R.E) * 1.08;
    const yv = (v) => yBot - (v / maxV) * (yBot - yTop);
    const xd = (d) => x0 + (d / 365) * (x1 - x0);
    let pts = '';
    for (let d = 0; d <= 365; d += 1) pts += `${d ? 'L' : 'M'}${xd(d).toFixed(1)} ${yv(luxAt(Math.min(d, 364.999))).toFixed(1)} `;
    const day = still ? 200 : (S.tau / LOOP) * 365 % 365;
    const now = luxAt(day);
    let s = `<line x1="${x0}" y1="${yBot}" x2="${x1}" y2="${yBot}" stroke="currentColor" stroke-opacity=".3"/>
      <text x="${x0}" y="104" class="mut">0 日</text><text x="${x1}" y="104" text-anchor="end" class="mut">365 日</text>
      <line x1="${x0}" y1="${yv(R.E)}" x2="${x1}" y2="${yv(R.E)}" stroke="#d64545" stroke-opacity=".5" stroke-dasharray="3 3"/>
      <text x="${x0 - 3}" y="${yv(R.E) + 3}" text-anchor="end" class="mut">${R.E}</text>
      <path d="${pts}" fill="none" stroke="${D.src === 'inc' ? '#d9822b' : '#3a7bd5'}" stroke-width="1.6"/>
      <line x1="${x0}" y1="${yv(E.Eg)}" x2="${x1}" y2="${yv(E.Eg)}" stroke="#2f9e6a" stroke-width="1.2" stroke-dasharray="6 3"/>
      <text x="${x1}" y="${yv(E.Eg) - 3}" text-anchor="end" class="mut">平均 ${num(E.Eg)} lx（新品の ${E.M.toFixed(2)} 倍）</text>
      <circle cx="${xd(day).toFixed(1)}" cy="${yv(now).toFixed(1)}" r="3.5" fill="#2f9e6a"/>`;
    $('saw').innerHTML = s;
    $('sawNote').textContent = `掃除 ${Gm.LIGHT_CLEAN[D.clean].name}：掃除のすぐあとは ${num(E0)} lx、次の掃除の前は ${num(E0 * (2 * E.M - 1))} lx まで下がる。平均が保守率 M = ${E.M.toFixed(2)} 倍になるよう灯数を多めにする`;
    $('vals').innerHTML = `<p><span>灯数</span><b>${E.N} 灯</b></p><p><span>電力</span><b>${E.kW.toFixed(1)} kW</b></p><p><span>台の照度</span><b>${num(now)} lx</b></p>`;
  }

  function reEval() {
    S.E = Gm.evaluateLight(D);
    drawDesign();
    drawResult();
    drawRoom();
    drawSaw();
  }
  function frame(ts) {
    if (!isActiveSheet(state) || !ov.isConnected) return;
    if (!document.hidden) {
      const dt = S.last ? Math.min(0.1, (ts - S.last) / 1000) : 0;
      S.last = ts;
      S.tau += dt;
      drawSaw();
    }
    state.raf = requestAnimationFrame(frame);
  }

  ov.querySelector('[data-gmclose]').onclick = closeMotorSheet;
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
