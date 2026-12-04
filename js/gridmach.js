// 1.17.0 機器の拡大図（誘導電動機）と試験台（町を見る×電気機器 版①）
// 計算式は電気機器学1 第5・6回（L 形等価回路）、V/f は電気機器学2 第6回。
// 設計・相談・型番・3D・機器の世代の広まりは版②・③。このファイルは入口側から動的 import('./gridmach.js') で読み込む。
import * as Gm from './grid.js';

export const MOTOR_BASE = {
  Vl: 200,
  f0: 50,
  P: 4,
  ratedKw: 5.5,
  r1: 0.3,
  r2: 0.3,
  x50: 1.2,
  g0: 0.0075,
  b50: 0.03,
  J: 0.12,
  tauBase: 28,
};

export const MOTOR_EXPLAIN_UNITS = [
  'denken3-kikai-U02',
  'denken2-kikai-U02',
  'machinery-2-U04',
  'machinery-2-U06',
  'machinery-2-U07',
  'machinery-2-U08',
];

export const SHEET_UNITS = [
  'denken3-kikai-U02',
  'denken2-kikai-U02',
  'machinery-2-U04',
  'machinery-2-U06',
];

// 1 相の電圧（Y 換算）。50 Hz・60 Hz とも線間 200 V のまま、f0 未満では V/f 一定
export function phaseV(f, Vl = MOTOR_BASE.Vl, f0 = MOTOR_BASE.f0) {
  return (Vl / Math.sqrt(3)) * Math.min(1, f / f0);
}

// 誘導機の L 形等価回路（電気機器学1 第5・6回）
export function motor(m = MOTOR_BASE, s = 0.04, f = 50, P = m.P || 4) {
  const f0 = m.f0 ?? MOTOR_BASE.f0;
  const Vl = m.Vl ?? MOTOR_BASE.Vl;
  const ss = Math.abs(s) < 1e-6 ? (s < 0 ? -1e-6 : 1e-6) : s;
  const V1 = phaseV(f, Vl, f0);
  const x = m.x50 * (f / f0);
  const b0 = m.b50 * (f0 / f);
  const zr = m.r1 + m.r2 / ss;
  const z2 = zr * zr + x * x;
  const i2re = z2 > 0 ? (V1 * zr) / z2 : 0;
  const i2im = z2 > 0 ? (-V1 * x) / z2 : 0;
  const I2 = z2 > 0 ? V1 / Math.sqrt(z2) : 0;
  const i0re = V1 * m.g0;
  const i0im = -V1 * b0;
  const I0 = Math.hypot(i0re, i0im);
  const i1re = i2re + i0re;
  const i1im = i2im + i0im;
  const I1 = Math.hypot(i1re, i1im);
  const w0 = (4 * Math.PI * f) / P;
  const P2 = 3 * I2 * I2 * (m.r2 / ss);
  const n0 = (120 * f) / P;
  return {
    s,
    f,
    V1,
    I0,
    I1,
    I2,
    pf: I1 > 0 ? i1re / I1 : 0,
    P1: 3 * V1 * i1re,
    P2,
    P0: (1 - ss) * P2,
    Pfe: 3 * V1 * V1 * m.g0,
    Pcu1: 3 * I2 * I2 * m.r1,
    Pcu2: ss * P2,
    tau: P2 / w0,
    n0,
    n: n0 * (1 - s),
    x,
    b0,
    Rp: (m.r2 * (1 - ss)) / ss,
    r2: m.r2,
  };
}

// 最大トルクのすべり・最大トルク（電気機器学1 第6回）
export function slipMax(m = MOTOR_BASE, f = 50) {
  const f0 = m.f0 ?? MOTOR_BASE.f0;
  return m.r2 / Math.hypot(m.r1, m.x50 * (f / f0));
}

export function tauMax(m = MOTOR_BASE, f = 50, P = m.P || 4) {
  const f0 = m.f0 ?? MOTOR_BASE.f0;
  const Vl = m.Vl ?? MOTOR_BASE.Vl;
  const V1 = phaseV(f, Vl, f0);
  const x = m.x50 * (f / f0);
  const w0 = (4 * Math.PI * f) / P;
  return ((3 / w0) * V1 * V1) / (2 * (m.r1 + Math.hypot(m.r1, x)));
}

// 止まった状態（s = 1）から加速して最初につり合う点（一定トルク tauL）。回り切らなければ null
export function eq(m = MOTOR_BASE, f = 50, P = m.P || 4, tauL = MOTOR_BASE.tauBase) {
  const g = (s) => motor(m, s, f, P).tau - tauL;
  if (g(1) <= 0) return null;
  let hi = 1;
  let lo = null;
  for (let s = 1; s > 0; s -= 0.002) {
    if (g(s) <= 0) {
      lo = s;
      break;
    }
    hi = s;
  }
  if (lo == null) lo = 1e-6;
  for (let i = 0; i < 80; i++) {
    const c = (lo + hi) / 2;
    if (g(c) > 0) hi = c;
    else lo = c;
  }
  return (lo + hi) / 2;
}

// 安定領域 (0, s_m] でのつり合い点（定常運転状態の取得用）
export function eqStable(m = MOTOR_BASE, f = 50, P = m.P || 4, tauL = MOTOR_BASE.tauBase) {
  const g = (s) => motor(m, s, f, P).tau - tauL;
  let lo = 1e-6;
  let hi = Math.min(1, slipMax(m, f));
  if (g(hi) <= 0) return null;
  for (let i = 0; i < 80; i++) {
    const c = (lo + hi) / 2;
    if (g(c) > 0) hi = c;
    else lo = c;
  }
  return (lo + hi) / 2;
}

// 直入れ始動（準定常）。4 秒まで積分し、電源側の線電流と回転数の変化を返す
export function startRun(m = MOTOR_BASE, f = 50, P = m.P || 4, tauL = MOTOR_BASE.tauBase, J = m.J ?? 0.12, dt = 0.0005) {
  let w = 0;
  let t = 0;
  let steady = 0;
  let still = 0;
  const out = [];
  const steps = Math.round(4 / dt);
  for (let step = 0; step < steps; step++) {
    t = step * dt;
    const n0 = (120 * f) / P;
    const n = (w * 60) / (2 * Math.PI);
    const s = (n0 - n) / n0;
    const r = motor(m, s, f, P);
    const net = r.tau - (w < 1e-6 && r.tau < tauL ? r.tau : tauL);
    w = Math.max(0, w + (net / J) * dt);
    if (step % 20 === 0) out.push({ t, n, s, f, Il: r.I1, I1: r.I1, tau: r.tau });
    if (w < 1e-6) still += dt;
    else still = 0;
    if (still > 0.5) {
      out.push({ t: t + dt, n, s, f, Il: r.I1, I1: r.I1, tau: r.tau, stall: true });
      break;
    }
    if (t > 0.2 && Math.abs(net) / J < 0.5) {
      steady += dt;
      if (steady > 0.1) break;
    } else steady = 0;
  }
  return out;
}

// 電灯のちらつき目安：直入れの始動電流（s = 1）で 8% 電圧降下。3% 超でちらつく
export function flickerDip(Il, m = MOTOR_BASE, f = 50, P = m.P || 4) {
  const Ist = motor(m, 1, f, P).I1;
  return Ist > 0 ? (0.08 * Il) / Ist : 0;
}

export function sampleMotorContext() {
  return {
    sample: true,
    townId: null,
    townName: null,
    f: MOTOR_BASE.f0,
    h: null,
    factoryKw: null,
    unitsCount: 1,
    loadFactor: 0.8,
    tauL: MOTOR_BASE.tauBase * 0.8,
  };
}

export function townMotorContext(g, townId) {
  if (!g || !townId) return sampleMotorContext();
  const factoryKw = (g.loads || [])
    .filter((l) => l.town === townId && l.type === 'factory')
    .reduce((a, l) => a + (l.kw || 0), 0);
  if (!(factoryKw > 0)) return sampleMotorContext();
  const node = Gm.nodeOf(g, townId);
  const hz = Gm.netHz(g, townId) || g.hz || (node?.hz === 60 ? 60 : 50);
  const f = hz === 60 ? 60 : 50;
  const h = ((g.t % 24) + 24) % 24;
  const loadFactor = Gm.loadKw(g, { type: 'factory', kw: 1 }, g.t);
  return {
    sample: false,
    townId,
    townName: node?.name || townId,
    f,
    h,
    factoryKw,
    unitsCount: Math.max(1, Math.round(factoryKw / MOTOR_BASE.ratedKw)),
    loadFactor,
    tauL: MOTOR_BASE.tauBase * loadFactor,
  };
}

export function pickFactoryTown(g) {
  if (!g?.loads?.length) return null;
  const byTown = new Map();
  for (const l of g.loads) {
    if (l.type === 'factory' && l.kw > 0) byTown.set(l.town, (byTown.get(l.town) || 0) + l.kw);
  }
  let best = null;
  let bestKw = 0;
  for (const [tid, kw] of byTown) {
    if (kw > bestKw) {
      best = tid;
      bestKw = kw;
    }
  }
  return best;
}

// ---- 拡大図と試験台のシート UI ----

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let activeSheet = null;

export function closeMotorSheet() {
  if (!activeSheet) return;
  const st = activeSheet;
  activeSheet = null;
  if (st.raf) cancelAnimationFrame(st.raf);
  document.removeEventListener('visibilitychange', st.onVis);
  document.removeEventListener('keydown', st.onKey);
  st.ov.remove();
  st.onClose?.();
}

export function openMotorSheet({ grid = null, townId = null, startMode = 'now', unitButtonsHtml = '', onGoUnit = null, onClose = null } = {}) {
  closeMotorSheet();
  const ctx = townId ? townMotorContext(grid, townId) : sampleMotorContext();
  const m = MOTOR_BASE;
  const P = m.P;
  const f = ctx.f;
  const eqS = eq(m, f, P, ctx.tauL) ?? eqStable(m, f, P, ctx.tauL);

  const S = {
    mode: startMode === 'start' ? 'start' : startMode === 'bench' ? 'bench' : 'now',
    tab: 'anim',
    s: eqS ?? 1,
    benchS: eqS ?? 0.04,
    more: false,
    sim: null,
    trace: [],
    simI: null,
    flash: null,
    flashT: 0,
    prev: null,
    stall: false,
    lastAnimDraw: 0,
    lastValsHtml: '',
  };
  const ang = { e: 0, rotor: 0 };

  const title = ctx.sample ? '誘導電動機（見本）' : `誘導電動機（${ctx.townName}の工場）`;
  const lead = ctx.sample
    ? `見本の電動機（三相 ${m.Vl} V・${f} Hz・${P} 極・定格 ${m.ratedKw} kW・負荷 ${Math.round(ctx.loadFactor * 100)}%）`
    : `この町の工場の需要 ${Gm.fmtKw(ctx.factoryKw)} ＝ この電動機 約 ${ctx.unitsCount.toLocaleString('ja-JP')} 台分（三相 ${m.Vl} V・${f} Hz・${P} 極）`;

  const ov = document.createElement('div');
  ov.className = 'goverlay gmach';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', title);
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head">
      <button class="back gm-back" type="button" data-gmclose>‹ 戻る</button>
      <div class="gm-title"><b>${esc(title)}</b><small>${esc(lead)}</small></div>
    </header>
    <div class="gm-top">
      <svg class="gm-mini" data-gm="mini" viewBox="0 0 110 110" role="img" aria-label="回転磁界と回転子（小さく）"></svg>
      <div class="gm-topr">
        <div class="gm-vals" data-gm="vals" aria-live="polite"></div>
        <button class="link gm-more" type="button" data-gm="more" aria-expanded="false">くわしく</button>
      </div>
    </div>
    <div class="gm-body">
      <div class="gm-tabs" role="tablist">
        <button type="button" role="tab" data-gmtab="anim" class="on" aria-selected="true">動き</button>
        <button type="button" role="tab" data-gmtab="eq" aria-selected="false">等価回路</button>
        <button type="button" role="tab" data-gmtab="curve" aria-selected="false">特性</button>
      </div>
      <section class="gm-pane" data-gmpane="anim">
        <svg class="gm-svg" data-gm="animSvg" viewBox="0 0 340 228" role="img" aria-label="三相巻線と回転磁界、かご形回転子"></svg>
        <div class="gm-lamp" data-gm="lamp"></div>
        <p class="gm-lbl">始動の線電流（時間）</p>
        <svg class="gm-svg" data-gm="iSvg" viewBox="0 0 340 70" role="img" aria-label="始動の線電流の時間変化"></svg>
      </section>
      <section class="gm-pane" data-gmpane="eq" hidden>
        <svg class="gm-svg" data-gm="eqSvg" viewBox="0 0 340 176" role="img" aria-label="誘導機の L 形等価回路（1 相分）"></svg>
        <div class="gm-bar" data-gm="pBar"></div>
        <div class="gm-leg" data-gm="pLeg"></div>
        <p class="gm-note" data-gm="eqNote"></p>
      </section>
      <section class="gm-pane" data-gmpane="curve" hidden>
        <svg class="gm-svg" data-gm="cSvg" viewBox="0 0 340 206" role="img" aria-label="トルクと回転数の特性"></svg>
        <div class="gm-leg" data-gm="cLeg"></div>
        <p class="gm-note" data-gm="cNote"></p>
      </section>
      ${unitButtonsHtml ? `<div class="gm-units">${unitButtonsHtml}</div>` : ''}
    </div>
    <nav class="gm-barbot" aria-label="運転">
      <div class="gm-bench" data-gm="benchRow" hidden>
        <div class="gm-slab"><span>動力計ですべり s を決める</span><b data-gm="benchVal"></b></div>
        <input type="range" data-gm="benchS" min="-0.6" max="1.5" step="0.005" value="${S.benchS.toFixed(3)}" aria-label="すべり s">
        <div class="gm-row2">
          <button type="button" class="btn small" data-gm="benchEq">つり合う点へ</button>
          <button type="button" class="btn small" data-gm="benchStop">止める（s = 1）</button>
        </div>
      </div>
      <div class="gm-seg">
        <button type="button" data-gmmode="start">始動</button>
        <button type="button" data-gmmode="now" class="on">いま</button>
        <button type="button" data-gmmode="bench">試験台</button>
      </div>
    </nav>
  </div>`;
  document.body.append(ov);

  const $ = (name) => ov.querySelector(`[data-gm="${name}"]`);
  const css = (name) => getComputedStyle(ov).getPropertyValue(name).trim();
  const cur = () => motor(m, S.s, f, P);
  const fmtRpm = (n) => {
    const v = Math.round(n);
    return v < 0 ? `−${Math.abs(v).toLocaleString('ja-JP')}` : v.toLocaleString('ja-JP');
  };

  function markFlash() {
    const r = cur();
    const now = { n: r.n, I: S.simI ?? r.I1, tau: r.tau };
    if (S.prev) {
      const rel = (k) => Math.abs(now[k] - S.prev[k]) / Math.max(1, Math.abs(S.prev[k]));
      S.flash = ['n', 'I', 'tau'].reduce((a, k) => (rel(k) > rel(a) ? k : a), 'n');
      S.flashT = performance.now();
    }
    S.prev = now;
  }

  function modeLabel() {
    if (S.mode === 'bench') {
      const reg = S.s < 0 ? '発電機' : S.s > 1 ? '制動機' : '電動機';
      return `試験台：動力計で回転数を決める（${reg}）`;
    }
    if (S.mode === 'start') {
      if (S.sim) return '始動中（直入れ・1/8 の速さ）';
      return S.stall ? '始動できず停止（トルク不足）' : '始動のあと（定常）';
    }
    const loadPct = Math.round(ctx.loadFactor * 100);
    return ctx.sample ? `いま（見本・負荷 ${loadPct}%）` : `いま（${ctx.h} 時・工場の負荷 ${loadPct}%）`;
  }

  function drawTop(drawSvg) {
    if (S.mode === 'bench') {
      $('benchVal').textContent = `s = ${S.s.toFixed(3)}（${fmtRpm(cur().n)} min⁻¹）`;
    }
    const r = cur();
    const I = S.simI ?? r.I1;
    const fl = (k) => (S.flash === k && performance.now() - S.flashT < 1600 ? ' flash' : '');
    const effStr = r.P1 > 0 && r.P0 > 0 ? `${((r.P0 / r.P1) * 100).toFixed(1)}` : '—';
    const effUnit = r.P1 > 0 && r.P0 > 0 ? '%' : '';
    const vHtml = `<p class="gm-st">${esc(modeLabel())}</p>
      <div class="gm-v${fl('n')}"><span>回転数</span><b>${fmtRpm(r.n)}</b><i>min⁻¹</i></div>
      <div class="gm-v${fl('I')}"><span>線の電流</span><b>${I.toFixed(1)}</b><i>A</i></div>
      <div class="gm-v${fl('tau')}"><span>トルク</span><b>${r.tau.toFixed(1)}</b><i>N·m</i></div>
      ${
        S.more
          ? `<div class="gm-v sm"><span>すべり</span><b>${S.s.toFixed(3)}</b></div>
             <div class="gm-v sm"><span>力率</span><b>${(r.pf * 100).toFixed(0)}</b><i>%</i></div>
             <div class="gm-v sm"><span>効率</span><b>${effStr}</b><i>${effUnit}</i></div>
             <div class="gm-v sm wide"><span>入力 P₁ → 機械出力 P₀</span><b>${(r.P1 / 1000).toFixed(2)} → ${(r.P0 / 1000).toFixed(2)}</b><i>kW</i></div>`
          : ''
      }`;
    if (vHtml !== S.lastValsHtml) {
      $('vals').innerHTML = vHtml;
      S.lastValsHtml = vHtml;
    }
    const moreBtn = $('more');
    moreBtn.textContent = S.more ? '閉じる' : 'くわしく';
    moreBtn.setAttribute('aria-expanded', String(S.more));

    if (!drawSvg) return;
    const cx = 55;
    const cy = 55;
    const pp = P / 2;
    let h = `<defs><marker id="gm-am" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--mfield)"/></marker></defs>`;
    h += `<circle cx="${cx}" cy="${cy}" r="50" fill="none" stroke="var(--line)" stroke-width="8"/><circle cx="${cx}" cy="${cy}" r="32" fill="var(--mchip)" stroke="var(--mrotor)" stroke-width="2"/>`;
    for (let p = 0; p < P; p++) {
      const th = ang.e / pp + (p * Math.PI) / pp;
      const N = p % 2 === 0;
      const a = N ? 30 : 44;
      const b = N ? 44 : 30;
      h += `<line x1="${(cx + a * Math.cos(th)).toFixed(1)}" y1="${(cy + a * Math.sin(th)).toFixed(1)}" x2="${(cx + b * Math.cos(th)).toFixed(1)}" y2="${(cy + b * Math.sin(th)).toFixed(1)}" stroke="var(--mfield)" stroke-width="3" marker-end="url(#gm-am)" opacity="${N ? 1 : 0.55}"/>`;
    }
    h += `<line x1="${cx}" y1="${cy}" x2="${(cx + 26 * Math.cos(ang.rotor)).toFixed(1)}" y2="${(cy + 26 * Math.sin(ang.rotor)).toFixed(1)}" stroke="var(--mrotor)" stroke-width="4" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="4" fill="var(--mrotor)"/>`;
    $('mini').innerHTML = h;
  }

  function drawAnim() {
    const r = cur();
    const Il = S.simI ?? r.I1;
    const cx = 170;
    const cy = 117;
    const R1 = 92;
    const R0 = 70;
    const Rr = 49;
    const pp = P / 2;
    const cols = [css('--mpa'), css('--mpb'), css('--mpc')];
    const names = ['a', 'b', 'c'];

    let h = `<defs><marker id="gm-ar" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--mfield)"/></marker></defs>`;
    h += `<circle cx="${cx}" cy="${cy}" r="${R1}" fill="none" stroke="var(--line)" stroke-width="16"/>`;

    for (let p = 0; p < pp; p++) {
      for (let ph = 0; ph < 3; ph++) {
        const i = Math.cos(ang.e - (ph * 2 * Math.PI) / 3);
        for (const sg of [1, -1]) {
          const th = (ph * 2 * Math.PI) / 3 / pp + (p * 2 * Math.PI) / pp + (sg < 0 ? Math.PI / pp : 0) - Math.PI / 2;
          const x = cx + R1 * Math.cos(th);
          const y = cy + R1 * Math.sin(th);
          const v = i * sg;
          h += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7.5" fill="${cols[ph]}" fill-opacity="${(0.15 + 0.85 * Math.abs(v)).toFixed(2)}" stroke="${cols[ph]}"/>`;
          if (v > 0.2) {
            h += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2" fill="var(--card)"/>`;
          } else if (v < -0.2) {
            h += `<path d="M${(x - 2.8).toFixed(1)} ${(y - 2.8).toFixed(1)}L${(x + 2.8).toFixed(1)} ${(y + 2.8).toFixed(1)}M${(x + 2.8).toFixed(1)} ${(y - 2.8).toFixed(1)}L${(x - 2.8).toFixed(1)} ${(y + 2.8).toFixed(1)}" stroke="var(--card)" stroke-width="1.5"/>`;
          }
          if (p === 0 && sg > 0) {
            h += `<text class="txt" x="${(cx + (R1 + 15) * Math.cos(th)).toFixed(1)}" y="${(cy + (R1 + 15) * Math.sin(th) + 4).toFixed(1)}" text-anchor="middle" style="fill:${cols[ph]};font-weight:700">${names[ph]}</text>`;
          }
        }
      }
    }

    h += `<circle cx="${cx}" cy="${cy}" r="${Rr + 8}" fill="var(--mchip)" stroke="var(--mrotor)" stroke-width="2"/>`;
    const I2n = Math.min(1, r.I2 / 90);
    for (let i = 0; i < 16; i++) {
      const th = ang.rotor + (i * Math.PI) / 8;
      const iv = Math.cos(pp * (th - ang.e / pp) + Math.PI / 2) * I2n;
      h += `<rect x="${(cx + Rr * Math.cos(th) - 3).toFixed(1)}" y="${(cy + Rr * Math.sin(th) - 3).toFixed(1)}" width="6" height="6" rx="1" fill="var(--mrotor)" fill-opacity="${(0.25 + 0.75 * Math.abs(iv)).toFixed(2)}"/>`;
    }
    h += `<line x1="${cx}" y1="${cy}" x2="${(cx + (Rr - 14) * Math.cos(ang.rotor)).toFixed(1)}" y2="${(cy + (Rr - 14) * Math.sin(ang.rotor)).toFixed(1)}" stroke="var(--mrotor)" stroke-width="4" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="5" fill="var(--mrotor)"/>`;

    for (let p = 0; p < P; p++) {
      const th = ang.e / pp + (p * Math.PI) / pp;
      const N = p % 2 === 0;
      const a = N ? R0 - 26 : R0 - 4;
      const b = N ? R0 - 4 : R0 - 26;
      h += `<line x1="${(cx + a * Math.cos(th)).toFixed(1)}" y1="${(cy + a * Math.sin(th)).toFixed(1)}" x2="${(cx + b * Math.cos(th)).toFixed(1)}" y2="${(cy + b * Math.sin(th)).toFixed(1)}" stroke="var(--mfield)" stroke-width="3" marker-end="url(#gm-ar)" opacity="${N ? 1 : 0.55}"/>`;
      h += `<text class="txt" x="${(cx + (R0 + 5) * Math.cos(th)).toFixed(1)}" y="${(cy + (R0 + 5) * Math.sin(th) + 3.5).toFixed(1)}" text-anchor="middle" style="fill:var(--mfield);font-weight:700">${N ? 'N' : 'S'}</text>`;
    }

    h += `<text class="mut" x="4" y="12">磁界 ${Math.round(r.n0).toLocaleString('ja-JP')} min⁻¹</text>`;
    h += `<text class="mut" x="4" y="25">回転子 ${fmtRpm(r.n)} min⁻¹</text>`;
    h += `<text class="mut" x="336" y="12" text-anchor="end">すべり s = ${S.s.toFixed(3)}</text>`;
    h += `<text class="mut" x="336" y="25" text-anchor="end">二次の周波数 sf = ${(S.s * f).toFixed(2)} Hz</text>`;
    h += `<text class="mut" x="336" y="224" text-anchor="end">⊙⊗：電流の向き・濃さ：大きさ</text>`;
    $('animSvg').innerHTML = h;

    // 同じ町の電灯のちらつき（ゲームの目安）
    const dip = flickerDip(Il, m, f, P);
    const bright = Math.max(0, (1 - dip) ** 2);
    const flicker = dip > 0.03;
    const bulbFill = bright > 0.9 ? 'var(--mlampon)' : 'var(--mlampoff)';
    const townLbl = ctx.sample ? '町の電灯' : '同じ町の電灯';
    $('lamp').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="10" r="6.5" fill="${bulbFill}" opacity="${(0.35 + 0.65 * bright).toFixed(2)}" stroke="var(--muted)" stroke-width="1.2"/><path d="M9.5 16.5h5M10 19.5h4" stroke="var(--muted)" stroke-width="1.5" stroke-linecap="round"/></svg><span class="${flicker ? 'warn' : ''}">${flicker ? `${townLbl}がちらつく（電圧 −${(dip * 100).toFixed(1)}%・ゲームの目安）` : `${townLbl}：ふつう（電圧 −${(dip * 100).toFixed(1)}%・ゲームの目安）`}</span>`;

    // 始動の線電流（時間）
    const W = 340;
    const L = 34;
    const B = 54;
    const tr = S.trace;
    const Ist = motor(m, 1, f, P).I1;
    const I3pct = (0.03 / 0.08) * Ist;
    const Imax = Math.max(80, Ist * 1.1, ...tr.map((p) => p.Il));
    const tMax = Math.max(1, tr.length ? tr[tr.length - 1].t : 0);
    const Y = (v) => B - (v / Imax) * (B - 6);
    let g = `<line x1="${L}" y1="${B}" x2="${W - 6}" y2="${B}" stroke="var(--line)"/><line x1="${L}" y1="6" x2="${L}" y2="${B}" stroke="var(--line)"/>`;
    g += `<line x1="${L}" y1="${Y(I3pct).toFixed(1)}" x2="${W - 6}" y2="${Y(I3pct).toFixed(1)}" stroke="var(--idk)" stroke-dasharray="3 3"/><text class="mut" x="${W - 6}" y="${(Y(I3pct) - 3).toFixed(1)}" text-anchor="end" style="fill:var(--idk)">ちらつき目安 ${I3pct.toFixed(0)} A</text>`;
    g += `<text class="mut" x="${L - 4}" y="12" text-anchor="end">${Math.round(Imax)}A</text><text class="mut" x="${L - 4}" y="${B}" text-anchor="end">0</text><text class="mut" x="${W - 6}" y="67" text-anchor="end">${tMax.toFixed(1)} 秒（実際の時間）</text>`;
    if (tr.length > 1) {
      g += `<polyline points="${tr.map((p) => `${(L + (p.t / tMax) * (W - 6 - L)).toFixed(1)},${Y(p.Il).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--primary)" stroke-width="2"/>`;
      const pk = Math.max(...tr.map((p) => p.Il));
      g += `<text class="txt" x="${L + 6}" y="18">最大 ${pk.toFixed(0)} A</text>`;
    } else {
      g += `<text class="mut" x="${L + 8}" y="35">下の「始動」で記録</text>`;
    }
    $('iSvg').innerHTML = g;
  }

  function drawEq() {
    const r = cur();
    const t = performance.now() / 1000;
    const dir = S.s < 0 ? -1 : 1;
    const dash = (I) => `stroke-dasharray="4 6" stroke-dashoffset="${((-dir * t * Math.min(6, 0.3 + I / 15) * 12) % 10).toFixed(1)}"`;
    const neg = r.Rp < 0;
    const h = `<line x1="22" y1="40" x2="300" y2="40" stroke="var(--text)" stroke-width="1.5"/><line x1="22" y1="150" x2="300" y2="150" stroke="var(--text)" stroke-width="1.5"/>
      <line x1="22" y1="40" x2="300" y2="40" stroke="var(--primary)" stroke-width="3" ${dash(r.I1)}/>
      <circle cx="22" cy="40" r="3" fill="var(--text)"/><circle cx="22" cy="150" r="3" fill="var(--text)"/>
      <text class="txt" x="6" y="98">V̇₁</text><text class="mut" x="2" y="112">${r.V1.toFixed(0)}V</text>
      <text class="txt" x="32" y="30">İ₁ ${r.I1.toFixed(1)}A</text>
      <line x1="72" y1="40" x2="72" y2="66" stroke="var(--text)"/><line x1="58" y1="66" x2="96" y2="66" stroke="var(--text)"/><line x1="58" y1="66" x2="58" y2="74" stroke="var(--text)"/><line x1="96" y1="66" x2="96" y2="74" stroke="var(--text)"/>
      <rect x="51" y="74" width="14" height="36" fill="var(--card)" stroke="var(--text)"/><path d="M96 74 q8 4.5 0 9 q8 4.5 0 9 q8 4.5 0 9 q8 4.5 0 9" fill="none" stroke="var(--text)"/>
      <line x1="58" y1="110" x2="58" y2="118" stroke="var(--text)"/><line x1="96" y1="110" x2="96" y2="118" stroke="var(--text)"/><line x1="58" y1="118" x2="96" y2="118" stroke="var(--text)"/><line x1="72" y1="118" x2="72" y2="150" stroke="var(--text)"/>
      <text class="txt" x="32" y="94">g₀</text><text class="txt" x="108" y="94">−jb₀</text><text class="mut" x="32" y="136">İ₀ ${r.I0.toFixed(1)}A</text>
      <rect x="128" y="33" width="50" height="14" fill="var(--card)"/><path d="M128 40 q6 -9 12 0 q6 -9 12 0 q6 -9 12 0 q6 -9 12 0" fill="none" stroke="var(--text)" stroke-width="1.5"/>
      <text class="txt" x="128" y="24">j(x₁+x₂′)</text><text class="mut" x="132" y="60">${r.x.toFixed(2)}Ω</text>
      <rect x="196" y="33" width="40" height="14" fill="var(--card)" stroke="var(--text)" stroke-width="1.5"/><text class="txt" x="194" y="24">r₁+r₂′</text><text class="mut" x="198" y="60">${(m.r1 + m.r2).toFixed(2)}Ω</text>
      <line x1="300" y1="40" x2="300" y2="72" stroke="var(--text)" stroke-width="1.5"/><line x1="300" y1="118" x2="300" y2="150" stroke="var(--text)" stroke-width="1.5"/>
      <rect x="293" y="72" width="14" height="46" fill="var(--card)" stroke="${neg ? 'var(--ok)' : 'var(--ng)'}" stroke-width="2"/>
      <text class="txt" x="284" y="90" text-anchor="end">R′=(1−s)/s·r₂′</text><text class="mut" x="284" y="104" text-anchor="end">${Math.abs(r.Rp) > 999 ? '∞' : r.Rp.toFixed(2)}Ω</text>
      <text class="txt" x="236" y="168">İ₂′ ${r.I2.toFixed(1)}A</text>
      <line x1="300" y1="40" x2="300" y2="150" stroke="var(--primary)" stroke-width="3" ${dash(r.I2)} opacity=".6"/>`;
    $('eqSvg').innerHTML = h;

    const parts =
      r.P1 > 0 && r.P0 >= 0
        ? [
            ['鉄損', r.Pfe, 'var(--muted)'],
            ['一次銅損', r.Pcu1, 'var(--idk)'],
            ['二次銅損 sP₂', r.Pcu2, 'var(--ng)'],
            ['機械出力 P₀', r.P0, 'var(--ok)'],
          ]
        : null;
    if (parts) {
      const tot = parts.reduce((a, p) => a + Math.max(0, p[1]), 0) || 1;
      $('pBar').innerHTML = parts.map((p) => `<i style="width:${((Math.max(0, p[1]) / tot) * 100).toFixed(1)}%;background:${p[2]}"></i>`).join('');
      $('pLeg').innerHTML =
        `<span>入力 P₁ ${(r.P1 / 1000).toFixed(2)} kW ＝</span>` +
        parts.map((p) => `<span><i style="background:${p[2]}"></i>${p[0]} ${(p[1] / 1000).toFixed(2)}</span>`).join('');
    } else {
      $('pBar').innerHTML = '';
      $('pLeg').innerHTML =
        S.s < 0
          ? `<span>機械から入った電力 ${(-r.P0 / 1000).toFixed(2)} kW のうち、電源へ戻る ${(-r.P1 / 1000).toFixed(2)} kW（回生）</span>`
          : `<span>電源から ${(r.P1 / 1000).toFixed(2)} kW、機械からも ${(-r.P0 / 1000).toFixed(2)} kW 入り、すべて熱になる（ブレーキ）</span>`;
    }

    $('eqNote').textContent =
      S.s < 0
        ? 's < 0（発電機）：回転子が磁界より速いと R′ = (1−s)/s·r₂′ が負になり、機械入力が電気として電源へ戻る。'
        : S.s > 1
          ? 's > 1（制動機）：逆向きに回すと R′ が負になり、電源と機械の両方から電力が入って内部で熱になる。'
          : f === 60
            ? '60 Hz の網：電圧は 200 V のまま、リアクタンス x₁+x₂′ は周波数に比例して 1.44 Ω（b₀ は反比例で 0.025 S）。'
            : '50 Hz の網：二次入力 P₂ = 3I₂′²(r₂′/s) が二次銅損 sP₂ と機械出力 (1−s)P₂ に分かれる。';
  }

  function drawCurve() {
    const L = 36;
    const R = 334;
    const T = 10;
    const B = 176;
    const n0 = (120 * f) / P;
    const bench = S.mode === 'bench';
    const nMin = bench ? -0.55 * n0 : 0;
    const nMax = bench ? 1.62 * n0 : n0 * 1.04;
    const X = (n) => L + ((n - nMin) / (nMax - nMin)) * (R - L);

    const pts = [];
    const steps = 160;
    for (let i = 0; i <= steps; i++) {
      const n = nMin + ((nMax - nMin) * i) / steps;
      const s = (n0 - n) / n0;
      pts.push([n, motor(m, s, f, P).tau]);
    }
    const sm = slipMax(m, f);
    const rm = motor(m, sm, f, P);
    const tMax = Math.max(50, rm.tau, ctx.tauL * 1.25, ...pts.map((p) => p[1])) * 1.1;
    const tMin = bench ? Math.min(0, ...pts.map((p) => p[1])) * 1.12 : 0;
    const Y = (v) => T + ((tMax - v) / (tMax - tMin)) * (B - T);

    let h = `<line x1="${L}" y1="${Y(0).toFixed(1)}" x2="${R}" y2="${Y(0).toFixed(1)}" stroke="var(--line)"/><line x1="${L}" y1="${T}" x2="${L}" y2="${B}" stroke="var(--line)"/>`;
    if (bench) {
      h += `<line x1="${X(0).toFixed(1)}" y1="${T}" x2="${X(0).toFixed(1)}" y2="${B}" stroke="var(--line)" stroke-dasharray="2 3"/>`;
      h += `<line x1="${X(n0).toFixed(1)}" y1="${T}" x2="${X(n0).toFixed(1)}" y2="${B}" stroke="var(--line)" stroke-dasharray="2 3"/>`;
      h += `<text class="mut" x="${((X(nMin) + X(0)) / 2).toFixed(1)}" y="${B - 4}" text-anchor="middle">制動機</text>`;
      h += `<text class="mut" x="${((X(0) + X(n0)) / 2).toFixed(1)}" y="${B - 4}" text-anchor="middle">電動機</text>`;
      h += `<text class="mut" x="${((X(n0) + X(nMax)) / 2).toFixed(1)}" y="${T + 20}" text-anchor="middle">発電機</text>`;
    }

    const ticks = bench ? [-500, 0, 500, 1000, 1500, 2000, 2500] : [0, 500, 1000, 1500, 1800];
    for (const n of ticks) {
      if (n >= nMin && n <= nMax) h += `<text class="mut" x="${X(n).toFixed(1)}" y="${B + 13}" text-anchor="middle">${n}</text>`;
    }
    h += `<text class="mut" x="${R}" y="${B + 26}" text-anchor="end">回転数 n [min⁻¹]</text>`;
    h += `<text class="mut" x="${L + 4}" y="${T + 9}">τ [N·m]　最大 ${tMax.toFixed(0)}</text>`;

    h += `<polyline points="${pts.map(([n, v]) => `${X(n).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--primary)" stroke-width="2.4"/>`;
    h += `<line x1="${X(Math.max(0, nMin)).toFixed(1)}" y1="${Y(ctx.tauL).toFixed(1)}" x2="${X(n0).toFixed(1)}" y2="${Y(ctx.tauL).toFixed(1)}" stroke="var(--muted)" stroke-width="1.6" stroke-dasharray="5 4"/>`;
    h += `<circle cx="${X(rm.n).toFixed(1)}" cy="${Y(rm.tau).toFixed(1)}" r="4" fill="var(--primary)"/>`;
    h += `<text class="mut" x="${X(rm.n).toFixed(1)}" y="${(Y(rm.tau) - 7).toFixed(1)}" text-anchor="middle" style="fill:var(--primary)">最大 ${rm.tau.toFixed(1)} N·m (s=${sm.toFixed(2)})</text>`;

    const r = cur();
    const nx = Math.max(nMin, Math.min(nMax, r.n));
    const ty = Math.max(tMin, Math.min(tMax, r.tau));
    h += `<circle cx="${X(nx).toFixed(1)}" cy="${Y(ty).toFixed(1)}" r="5.5" fill="var(--ng)" stroke="var(--card)" stroke-width="1.5"/>`;
    $('cSvg').innerHTML = h;

    $('cLeg').innerHTML = `<span><i style="background:var(--primary)"></i>電動機（最大トルク点つき）</span><span><i style="background:var(--muted)"></i>工場の負荷（${ctx.tauL.toFixed(1)} N·m）</span><span><i style="background:var(--ng)"></i>いまの点</span>`;
    $('cNote').textContent =
      S.mode === 'start' && S.sim
        ? '始動の再生は 1/8 の速さ。'
        : bench
          ? '横軸の左（n < 0）が制動機（s > 1）、右（n > n₀）が発電機（s < 0）。'
          : '電動機と負荷の線が交わるところ（s_m より右側）で安定して回る。';
  }

  function drawAll(drawAnimSvg = true) {
    drawTop(drawAnimSvg);
    if (S.tab === 'anim' && drawAnimSvg) drawAnim();
    if (S.tab === 'eq') drawEq();
    if (S.tab === 'curve') drawCurve();
  }

  function setMode(mode, quiet = false) {
    S.mode = mode;
    ov.querySelectorAll('[data-gmmode]').forEach((b) => b.classList.toggle('on', b.dataset.gmmode === mode));
    S.stall = false;
    if (mode === 'start') {
      const data = startRun(m, f, P, ctx.tauL);
      S.sim = { data, i: 0, t0: performance.now() };
      S.trace = data.length ? [data[0]] : [];
      S.s = 1;
      S.simI = data[0]?.Il ?? null;
    } else if (mode === 'now') {
      S.sim = null;
      S.simI = null;
      S.s = eqS ?? 1;
    } else {
      S.sim = null;
      S.simI = null;
      S.s = S.benchS;
    }
    $('benchRow').hidden = mode !== 'bench';
    $('benchS').value = S.s.toFixed(3);
    if (!quiet) markFlash();
    drawAll(true);
  }

  // ---- イベント配線 ----
  ov.querySelector('[data-gmclose]').onclick = closeMotorSheet;
  ov.querySelectorAll('[data-gmtab]').forEach((b) =>
    b.addEventListener('click', () => {
      S.tab = b.dataset.gmtab;
      ov.querySelectorAll('[data-gmtab]').forEach((x) => {
        const on = x === b;
        x.classList.toggle('on', on);
        x.setAttribute('aria-selected', String(on));
      });
      ['anim', 'eq', 'curve'].forEach((t) => (ov.querySelector(`[data-gmpane="${t}"]`).hidden = t !== S.tab));
      drawAll(true);
    }),
  );
  ov.querySelectorAll('[data-gmmode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.gmmode)));
  $('more').onclick = () => {
    S.more = !S.more;
    drawTop(false);
  };
  $('benchS').oninput = (e) => {
    S.benchS = +e.target.value;
    S.s = S.benchS;
    drawAll(true);
  };
  $('benchEq').onclick = () => {
    if (eqS != null) {
      S.benchS = eqS;
      S.s = eqS;
      $('benchS').value = S.s.toFixed(3);
      markFlash();
      drawAll(true);
    }
  };
  $('benchStop').onclick = () => {
    S.benchS = 1;
    S.s = 1;
    $('benchS').value = '1';
    markFlash();
    drawAll(true);
  };
  ov.querySelectorAll('[data-unitgo]').forEach((b) =>
    b.addEventListener('click', () => {
      const uid = b.dataset.unitgo;
      closeMotorSheet();
      onGoUnit?.(uid);
    }),
  );

  // ---- 毎フレーム（表示中かつタブが開いている間のみ。動きタブ・ミニ図は 30 fps） ----
  let last = performance.now();
  const state = { raf: 0, ov, onClose, onVis: null, onKey: null };
  state.onVis = () => {
    if (!document.hidden) last = performance.now();
  };
  state.onKey = (e) => {
    if (e.key === 'Escape') closeMotorSheet();
  };
  ov.addEventListener('gmach:close', closeMotorSheet);
  document.addEventListener('visibilitychange', state.onVis);
  document.addEventListener('keydown', state.onKey);
  activeSheet = state;

  function frame(now) {
    if (activeSheet !== state || !ov.isConnected) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!document.hidden) {
      const sm = S.sim;
      if (sm) {
        const ts = (now - sm.t0) / 1000 / 8;
        while (sm.i < sm.data.length - 1 && sm.data[sm.i + 1].t <= ts) {
          sm.i++;
          S.trace.push(sm.data[sm.i]);
        }
        const p = sm.data[sm.i];
        if (p) {
          S.s = p.s;
          S.simI = p.Il;
        }
        if (sm.i >= sm.data.length - 1) {
          S.sim = null;
          S.simI = null;
          S.stall = !!p?.stall;
          if (!S.stall && eqS != null) S.s = eqS;
          markFlash();
          drawAll(true);
        }
      }
      const pp = P / 2;
      const we = 2 * Math.PI * 1.2 * (f / 50);
      ang.e += we * dt;
      ang.rotor += (we / pp) * (1 - S.s) * dt;
      const animDue = now - S.lastAnimDraw >= 33;
      if (animDue) S.lastAnimDraw = now;
      drawTop(animDue);
      if (S.tab === 'anim' && animDue) drawAnim();
      else if (S.tab === 'eq') drawEq();
      else if (S.tab === 'curve' && S.sim) drawCurve();
    }
    state.raf = requestAnimationFrame(frame);
  }

  setMode(S.mode, true);
  markFlash();
  drawAll(true);
  state.raf = requestAnimationFrame(frame);
}
