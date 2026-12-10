// 1.29.0 電鉄の相談の画面（新しい電車の制御装置）。工場の相談（gridmach.js）の形を流用する
// 上の帯：チョッパのデューティ D と平均電圧 V＝D×E の波形・電流のリップル（抵抗制御はノッチで抵抗が減る段の図）。値は電圧・電流・速度
// 下の帯：起動・惰行・ブレーキ（回生）・ラッシュ／昼
import * as Gm from './grid.js';
import { attachOverlay, bindConsultBadge, closeMotorSheet, consultChecksHtml, isActiveSheet, syncConsultBadge, trainModelsTableHtml } from './gridmach.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtYen = (v) => `${Math.round(v).toLocaleString('ja-JP')} 円`;
const pct = (v) => `${Math.round(v * 100)}%`;

const HINTS = {
  ctrl: {
    res: '抵抗制御：直列の抵抗で電流を抑え、ノッチを進めるたびに抵抗を減らす。加速の間は抵抗で熱にして捨てる（力行 ×1.00）。1895 年〜',
    fch: '界磁チョッパ：界磁の電流だけをチョッパで加減し、回生ブレーキが使える。起動の抵抗は残る（力行 ×0.97）。1971 年 京王帝都 3100形〜',
    ach: '電機子チョッパ：電動機の電流そのものをチョッパで刻み、平均電圧 V＝D×E を変える。抵抗で捨てる分がない（力行 ×0.85）。1970 年 阪神 7000形・1971 年 営団 6000系〜',
  },
  regen: '回生ブレーキ：ブレーキのとき電動機を発電機にして、架線へ電力を返す。返した電力は近くを走る電車が使う。使う電車がいないと返せない（回生失効）。ラッシュは 90%、昼・宵は 50%、ほかは 30% 受け取られる（ゲームの値）',
  fq: '刻む周波数を上げると電流の波打ちが小さくなる（ΔI＝E÷4fL）が、素子の切り替えの損失が増える（力行 +2%・装置 +150 万円）',
  fl: 'フィルタリアクトル L を大きくすると波打ちが小さくなるが、重く高い（+100 万円）',
};

export function openTrainConsultSheet({ grid, askId, unitButtonsHtml = '', onGoUnit = null, onSave = null, onDeliver = null, onAuto = null, onClose = null } = {}) {
  const ask = (grid?.mach?.asks || []).find((a) => a.id === askId);
  if (!ask) return;
  closeMotorSheet();
  const townName = Gm.nodeOf(grid, ask.town)?.name || ask.town;
  const daysLeft = Math.max(1, Math.ceil((ask.until - grid.t) / 24));
  const trig = Gm.TRAIN_TRIGGERS[ask.trigger] || Gm.TRAIN_TRIGGERS.app;
  let D = Gm.normalizeTrainDesign(Gm.TRAIN_STD_DESIGN); // 初めは今の電車（抵抗制御）
  const S = { E: Gm.evaluateTrain(D), mode: 'run', rush: true, lastKey: 'ctrl', tau: 0, last: 0 };

  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gconsult gtrain';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', `${townName}の電鉄の相談`);
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head">
      <button class="back gm-back" type="button" data-gmclose>‹ 戻る</button>
      <div class="gm-title"><b>相談：${esc(townName)}の電鉄から（新しい電車の制御装置）</b><small>架線 直流 ${Gm.TRAIN_E.toLocaleString('ja-JP')} V（郊外電車・地下鉄。ゲームの値）</small></div>
    </header>
    <div class="gm-top">
      <svg class="gm-mini" data-tc="mini" viewBox="0 0 110 110" role="img" aria-label="電車の速度"></svg>
      <div class="gm-topr">
        <div class="gm-vals" data-tc="vals" aria-live="polite"></div>
        <div class="gc-topacts"><button type="button" class="gc-badge" data-tc="badge"></button></div>
      </div>
    </div>
    <div class="gm-body gc-body">
      <section class="gc-card gc-ask">
        <p class="spread gc-askhead"><b>${esc(townName)}の電鉄から</b><small class="gc-nowrap">${esc(trig)} ・ あと ${daysLeft} 日</small></p>
        <p class="small gc-lead">新しい電車（1 編成）の制御装置を選ぶ</p>
        <ul class="gc-req">
          <li>加速度 ${Gm.TRAIN_ACCEL.toFixed(1)} km/h/s 以上・最高速度 ${Gm.TRAIN_VMAX} km/h</li>
          <li>線路の信号回路を誤らせないよう、電流の波打ち ΔI ${Gm.TRAIN_RIPPLE_MAX} A 以下（ゲームの値）</li>
          <li>電力（電気代）はできるだけ少なく。装置の費用は電鉄会社が払う</li>
        </ul>
        <p class="gm-note gc-reward" data-tc="reward"></p>
      </section>
      <section class="gc-card"><div data-tc="design"></div></section>
      <section class="gm-pane">
        <p class="gm-lbl" data-tc="waveLbl"></p>
        <svg class="gm-svg" data-tc="wave" viewBox="0 0 340 170" role="img" aria-label="制御の波形"></svg>
        <p class="gm-note" data-tc="waveNote"></p>
      </section>
      <section class="gc-card"><div data-tc="result"></div></section>
      <h3 class="gc-h">電車の制御装置の型番</h3>
      <div data-tc="models"></div>
      ${unitButtonsHtml ? `<div class="gm-units">${unitButtonsHtml}</div>` : ''}
      <p class="gm-note">${esc(Gm.TRAIN_WHY)}。電力の倍率・費用・波打ちの上限はゲームの値（三菱電機技報 1973 に「抵抗車に比べ約 47% 節減」の記載があるが条件は未確認。ゲームは控えめに 1 日平均 ×0.71）。</p>
    </div>
    <div class="gc-toast" data-tc="toast" hidden role="status"></div>
    <nav class="gm-barbot" aria-label="運転">
      <div class="gm-seg">
        <button type="button" data-tcmode="run" class="on">起動</button>
        <button type="button" data-tcmode="coast">惰行</button>
        <button type="button" data-tcmode="brake">ブレーキ</button>
        <button type="button" data-tcrush>ラッシュ</button>
      </div>
    </nav>
  </div>`;

  const state = attachOverlay(ov, onClose);
  const $ = (n) => ov.querySelector(`[data-tc="${n}"]`);
  let toastTimer = 0;
  const toast = (msg) => {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 2200);
  };

  function drawDesign() {
    const chop = Gm.TRAIN_CTRL[D.ctrl].chop;
    const rows = [
      { key: 'ctrl', label: '制御方式', opts: Object.entries(Gm.TRAIN_CTRL).map(([k, v]) => [k, v.name]) },
      ...(chop
        ? [
            { key: 'regen', label: '回生ブレーキ', opts: [['0', 'なし'], ['1', 'あり']] },
            { key: 'fq', label: 'チョッパの周波数', opts: Object.entries(Gm.TRAIN_FQ).map(([k, v]) => [k, `${v.name}（${v.hz} Hz）`]) },
            { key: 'fl', label: 'フィルタリアクトル', opts: Object.entries(Gm.TRAIN_FL).map(([k, v]) => [k, `${v.name}（${v.mh} mH）`]) },
          ]
        : []),
    ];
    const cur = (k) => (k === 'regen' ? (D.regen ? '1' : '0') : D[k]);
    const hint = S.lastKey === 'ctrl' ? HINTS.ctrl[D.ctrl] : HINTS[S.lastKey] || HINTS.ctrl[D.ctrl];
    $('design').innerHTML =
      rows
        .map((c) => `<div class="gc-row"><span class="gc-lbl">${c.label}</span><div class="gc-segbox"><div class="gm-seg gc-seg" data-tckey="${c.key}">${c.opts.map(([v, t]) => `<button type="button" data-tcv="${v}" class="${String(cur(c.key)) === v ? 'on' : ''}">${t}</button>`).join('')}</div></div></div>`)
        .join('') +
      (chop ? '' : '<p class="small gc-lock">回生ブレーキ・周波数・フィルタはチョッパのときだけ選べる</p>') +
      `<p class="gc-hint"><b>${esc(rows.find((r) => r.key === S.lastKey)?.label || '制御方式')}：</b>${esc(hint)}</p><p class="gc-kv">設備費（電鉄会社の負担・ゲームの値） <b>${fmtYen(S.E.cost)}</b></p>`;
    $('design').querySelectorAll('[data-tckey]').forEach((seg) =>
      seg.querySelectorAll('button').forEach((b) =>
        b.addEventListener('click', () => {
          const k = seg.dataset.tckey;
          S.lastKey = k;
          D = Gm.normalizeTrainDesign({ ...D, [k]: k === 'regen' ? b.dataset.tcv === '1' : b.dataset.tcv });
          reEval();
        }),
      ),
    );
  }

  function drawResult() {
    const E = S.E;
    const base = Gm.evaluateTrain(Gm.TRAIN_STD_DESIGN);
    const save = base.yenDay - E.yenDay;
    const pay = E.id === base.id ? '基準（抵抗制御）' : save > 0 ? `${Math.ceil((E.cost - base.cost) / save).toLocaleString('ja-JP')} 日（抵抗制御と比べて）` : '—';
    syncConsultBadge($('badge'), E);
    $('result').innerHTML = `<p class="gc-verdict ${E.pass ? 'ok' : 'ng'}">${E.pass ? '相談の条件をすべて満たした' : '満たしていない条件がある'}</p>
      ${consultChecksHtml(E.checks)}
      <p class="gc-kv">電力の倍率：1 日平均 <b>×${E.avg.toFixed(2)}</b>（ラッシュ ×${E.rush.toFixed(2)}・昼 ×${E.mid.toFixed(2)}。力行 ×${E.run.toFixed(2)}${E.regen ? `・回生で返せる量 ${pct(E.regen)} × 受け取り率` : ''}）</p>
      <p class="gc-kv gc-kvrow"><span>1 日の電力 <b>${Math.round(E.kwhDay).toLocaleString('ja-JP')} kWh</b>・電気代 <b>${fmtYen(E.yenDay)}</b>（${E.rate} 円/kWh）</span><span class="gc-nowrap">設備費 <b>${fmtYen(E.cost)}</b></span></p>
      <p class="gc-kv">元が取れる日数 <b>${pay}</b></p>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-tcsave>型番として残す</button>
        <button type="button" class="btn primary" data-tcdeliver ${E.pass ? '' : 'disabled'}>この設計で納める</button>
      </div>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-tcauto>おまかせ（抵抗制御・見返りなし）</button>
        <button type="button" class="btn" data-tcclose>あとで</button>
      </div>`;
    const r = Gm.trainRewardPreview(grid, askId, E);
    $('reward').innerHTML = r ? `<b>見返り</b>：相談料 ${fmtYen(r.fee)}（制御装置の値段）・評判で 1 年以内に入れ替わる電鉄 ${r.spread} か所・町の信用` : '';
    ov.querySelector('[data-tcsave]').onclick = async () => {
      const res = onSave ? await onSave(D) : Gm.saveTrainModel(grid, D);
      if (!res?.ok) return toast(res?.why || '保存できなかった');
      toast(`${res.model.id} を型番として残した`);
      drawModels();
    };
    ov.querySelector('[data-tcdeliver]').onclick = async () => {
      if (!E.pass || !onDeliver) return;
      const res = await onDeliver(askId, D);
      if (!res?.ok) return toast(res?.why || '納められなかった');
      closeMotorSheet();
    };
    ov.querySelector('[data-tcauto]').onclick = async () => {
      if (onAuto) await onAuto(askId);
      closeMotorSheet();
    };
    ov.querySelector('[data-tcclose]').onclick = closeMotorSheet;
    ov.querySelectorAll('[data-chk]').forEach((b) =>
      b.addEventListener('click', () => {
        S.mode = 'run';
        S.tau = 0;
        ov.querySelectorAll('[data-tcmode]').forEach((x) => x.classList.toggle('on', x.dataset.tcmode === 'run'));
        drawWave(true);
        ov.querySelector('.gm-pane')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }),
    );
  }

  function drawModels() {
    $('models').innerHTML = trainModelsTableHtml(grid, { interactive: true });
    $('models').querySelectorAll('[data-tcload]').forEach((row) =>
      row.addEventListener('click', () => {
        const m = (grid?.mach?.models || []).find((x) => x.id === row.dataset.tcload);
        if (!m?.d) return;
        D = Gm.normalizeTrainDesign(m.d);
        reEval();
        toast(`${m.id} を呼び出した`);
      }),
    );
  }

  function reEval() {
    S.E = Gm.evaluateTrain(D);
    drawDesign();
    drawResult();
    drawWave(true);
  }

  // ---- 動く図 ----
  const LOOP = { run: 8, coast: 6, brake: 7 }; // 秒
  function phase() {
    const T = LOOP[S.mode];
    const x = (S.tau % T) / T; // 0..1
    const chop = Gm.TRAIN_CTRL[D.ctrl].chop;
    let v, I, Vm, Dd = 0, notch = 0;
    if (S.mode === 'run') {
      v = 60 * x; // km/h（ゲームの絵）
      notch = Math.min(5, Math.floor(x * 6));
      if (chop && D.ctrl === 'ach') {
        Dd = Math.min(1, 0.08 + 0.92 * x);
        Vm = Dd * Gm.TRAIN_E;
        I = 400;
      } else {
        Vm = Gm.TRAIN_E * (0.2 + 0.16 * notch); // 抵抗の両端で落とした残り
        I = 450 - 150 * ((x * 6) % 1); // ノッチごとののこぎり波
        Dd = chop ? Math.min(1, 0.5 + 0.5 * x) : 0; // 界磁チョッパは界磁の D
      }
    } else if (S.mode === 'coast') {
      v = 60 - 6 * x;
      I = 0;
      Vm = 0;
    } else {
      v = 60 * (1 - x);
      if (D.regen) {
        Dd = Math.max(0.05, v / 60);
        Vm = Dd * Gm.TRAIN_E;
        I = -350 * (S.rush ? 1 : 0.6); // 電流の向きが逆（架線へ返す）
      } else {
        I = 350; // 発電ブレーキ：抵抗で熱に
        Vm = 0;
      }
    }
    return { v, I, Vm, Dd, notch, x, chop };
  }
  function drawWave(force = false) {
    const svg = $('wave');
    if (!svg) return;
    const p = phase();
    const W = 340, top = 14, h1 = 64, y0 = top + h1; // 電圧の段
    const iTop = 96, iH = 60, iMid = iTop + iH / 2; // 電流の段
    let s = '';
    s += `<text x="4" y="11" class="mut">電圧（V）</text><text x="4" y="${iTop - 3}" class="mut">電流（A）</text>`;
    s += `<line x1="30" y1="${y0}" x2="${W - 4}" y2="${y0}" stroke="currentColor" stroke-opacity=".3"/>`;
    s += `<line x1="30" y1="${iMid}" x2="${W - 4}" y2="${iMid}" stroke="currentColor" stroke-opacity=".2"/>`;
    const E = Gm.TRAIN_E;
    const yv = (V) => y0 - (V / E) * h1;
    if (p.chop && D.ctrl === 'ach' && p.Dd > 0) {
      const per = Gm.TRAIN_FQ[D.fq].hz === 600 ? 12 : 6; // 画面の周期の数（絵）
      const pw = (W - 34) / per;
      let d = `M30 ${y0}`;
      for (let k = 0; k < per; k++) {
        const x0 = 30 + k * pw, x1 = x0 + pw * p.Dd;
        d += ` L${x0.toFixed(1)} ${yv(E).toFixed(1)} L${x1.toFixed(1)} ${yv(E).toFixed(1)} L${x1.toFixed(1)} ${y0} L${(x0 + pw).toFixed(1)} ${y0}`;
      }
      s += `<path d="${d}" fill="none" stroke="var(--ghydro, #3a7bd5)" stroke-width="1.5"/>`;
      s += `<line x1="30" y1="${yv(p.Vm)}" x2="${W - 4}" y2="${yv(p.Vm)}" stroke="#d9822b" stroke-width="2" stroke-dasharray="5 3"/>`;
      s += `<text x="${W - 6}" y="${yv(p.Vm) - 3}" text-anchor="end" class="mut">平均 V＝D×E＝${p.Dd.toFixed(2)}×${E}＝${Math.round(p.Vm)} V</text>`;
      // 電流のリップル（三角波。振幅は ΔI に比例）
      const amp = Math.min(iH / 2 - 2, (S.E.ripple / 260) * (iH / 2));
      const ic = iMid - (p.I / 500) * (iH / 2);
      let di = `M30 ${(ic + amp / 2).toFixed(1)}`;
      for (let k = 0; k < per; k++) {
        const x0 = 30 + k * pw, x1 = x0 + pw * p.Dd;
        di += ` L${x1.toFixed(1)} ${(ic - amp / 2).toFixed(1)} L${(x0 + pw).toFixed(1)} ${(ic + amp / 2).toFixed(1)}`;
      }
      s += `<path d="${di}" fill="none" stroke="${S.E.ripple > Gm.TRAIN_RIPPLE_MAX ? '#d64545' : '#2f9e6a'}" stroke-width="1.5"/>`;
      s += `<text x="${W - 6}" y="${iTop + iH - 2}" text-anchor="end" class="mut">波打ち ΔI ${Math.round(S.E.ripple)} A（${Gm.TRAIN_RIPPLE_MAX} A 以下）</text>`;
    } else if (S.mode === 'run') {
      // 抵抗制御（界磁チョッパの起動も）：ノッチごとに抵抗が減る段
      const steps = 6, sw = (W - 34) / steps;
      for (let k = 0; k < steps; k++) {
        const Vk = E * (0.2 + 0.16 * k);
        const on = k <= p.notch;
        s += `<rect x="${(30 + k * sw).toFixed(1)}" y="${yv(Vk).toFixed(1)}" width="${(sw - 2).toFixed(1)}" height="${(y0 - yv(Vk)).toFixed(1)}" fill="${on ? '#d9822b' : 'currentColor'}" fill-opacity="${on ? 0.55 : 0.12}"/>`;
      }
      s += `<text x="${W - 6}" y="${top + 8}" text-anchor="end" class="mut">ノッチ ${p.notch + 1}：電動機の電圧 ${Math.round(p.Vm)} V（残り ${Math.round(E - p.Vm)} V は抵抗で熱に）</text>`;
      const ic = iMid - (p.I / 500) * (iH / 2);
      s += `<circle cx="${(30 + p.x * (W - 34)).toFixed(1)}" cy="${ic.toFixed(1)}" r="3" fill="#d9822b"/>`;
      s += `<text x="${W - 6}" y="${iTop + iH - 2}" text-anchor="end" class="mut">ノッチを進めるたびに電流が跳ね上がり、下がる</text>`;
    } else if (S.mode === 'coast') {
      s += `<text x="${W / 2}" y="${top + 36}" text-anchor="middle" class="mut">惰行：電流を切って、惰性で走る（電力 0）</text>`;
    } else if (D.regen) {
      s += `<line x1="30" y1="${yv(p.Vm)}" x2="${W - 4}" y2="${yv(p.Vm)}" stroke="#d9822b" stroke-width="2" stroke-dasharray="5 3"/>`;
      s += `<text x="${W - 6}" y="${yv(p.Vm) - 3}" text-anchor="end" class="mut">電動機が発電機に（誘起電圧 ${Math.round(p.Vm)} V を ${E} V へ昇圧して返す）</text>`;
      const ic = iMid - (p.I / 500) * (iH / 2);
      s += `<line x1="30" y1="${ic}" x2="${W - 4}" y2="${ic}" stroke="#2f9e6a" stroke-width="2"/>`;
      s += `<text x="${W - 6}" y="${ic + 12}" text-anchor="end" class="mut">電流の向きが逆：架線へ返す（受け取り率 ${pct(S.rush ? 0.9 : 0.5)}・${S.rush ? 'ラッシュ' : '昼'}）</text>`;
    } else {
      s += `<text x="${W / 2}" y="${top + 36}" text-anchor="middle" class="mut">回生なし：発電した電力を抵抗で熱にして捨てる（発電ブレーキ）</text>`;
    }
    svg.innerHTML = s;
    const lbl = S.mode === 'run' ? (D.ctrl === 'ach' ? 'チョッパのデューティ D と平均電圧' : 'ノッチと抵抗') : S.mode === 'coast' ? '惰行' : D.regen ? '回生ブレーキ' : 'ブレーキ';
    $('waveLbl').textContent = lbl;
    $('waveNote').textContent = D.ctrl === 'fch' && S.mode === 'run' ? '界磁チョッパは起動を抵抗で行い、速度が上がってから界磁を弱めて加速する。チョッパで刻むのは界磁の小さな電流だけ（波打ちは界磁側）' : '';
    $('vals').innerHTML = `<p><span>電圧</span><b>${Math.round(p.Vm)} V</b></p><p><span>電流</span><b>${Math.round(p.I)} A</b></p><p><span>速度</span><b>${Math.round(p.v)} km/h</b></p>`;
    const mini = $('mini');
    if (mini) {
      const a = (-210 + (p.v / Gm.TRAIN_VMAX) * 240) * (Math.PI / 180);
      mini.innerHTML = `<circle cx="55" cy="58" r="44" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="6"/>
        <line x1="55" y1="58" x2="${(55 + 36 * Math.cos(a)).toFixed(1)}" y2="${(58 + 36 * Math.sin(a)).toFixed(1)}" stroke="#d9822b" stroke-width="3" stroke-linecap="round"/>
        <text x="55" y="92" text-anchor="middle" class="mut">${Math.round(p.v)} km/h</text>`;
    }
    void force;
  }
  function frame(ts) {
    if (!isActiveSheet(state) || !ov.isConnected) return;
    if (!document.hidden) {
      const dt = S.last ? Math.min(0.1, (ts - S.last) / 1000) : 0;
      S.last = ts;
      S.tau += dt;
      drawWave();
    }
    state.raf = requestAnimationFrame(frame);
  }

  ov.querySelector('[data-gmclose]').onclick = closeMotorSheet;
  ov.querySelectorAll('[data-tcmode]').forEach((b) =>
    b.addEventListener('click', () => {
      S.mode = b.dataset.tcmode;
      S.tau = 0;
      ov.querySelectorAll('[data-tcmode]').forEach((x) => x.classList.toggle('on', x === b));
      drawWave(true);
    }),
  );
  const rushBtn = ov.querySelector('[data-tcrush]');
  rushBtn.onclick = () => {
    S.rush = !S.rush;
    rushBtn.textContent = S.rush ? 'ラッシュ' : '昼';
    drawWave(true);
  };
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
  state.raf = requestAnimationFrame(frame);
  return state;
}
