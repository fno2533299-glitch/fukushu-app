// 1.17.0 機器の拡大図（誘導電動機）と試験台（町を見る×電気機器 版①）
// 計算式は電気機器学1 第5・6回（L 形等価回路）、V/f は電気機器学2 第6回。
// 設計・相談・型番・3D・機器の世代の広まりは版②・③。このファイルは入口側から動的 import('./gridmach.js') で読み込む。
import * as Gm from './grid.js';
import { info } from './help.js';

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

// ---- 拡大図と試験台・工場の相談 UI ----

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const fmtRpm = (n) => {
  const v = Math.round(n);
  return v < 0 ? `−${Math.abs(v).toLocaleString('ja-JP')}` : v.toLocaleString('ja-JP');
};
const fmtYen = (v) => `${Math.round(v).toLocaleString('ja-JP')} 円`;

// ミニ図・固定子回転子 SVG・等価回路 SVG の共通描画
function miniRotorSvg(P, ang) {
  const cx = 55;
  const cy = 55;
  const pp = P / 2;
  let h = '<defs><marker id="gm-am" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--mfield)"/></marker></defs>';
  h += `<circle cx="${cx}" cy="${cy}" r="50" fill="none" stroke="var(--line)" stroke-width="8"/><circle cx="${cx}" cy="${cy}" r="32" fill="var(--mchip)" stroke="var(--mrotor)" stroke-width="2"/>`;
  for (let p = 0; p < P; p++) {
    const th = ang.e / pp + (p * Math.PI) / pp;
    const N = p % 2 === 0;
    const a = N ? 30 : 44;
    const b = N ? 44 : 30;
    h += `<line x1="${(cx + a * Math.cos(th)).toFixed(1)}" y1="${(cy + a * Math.sin(th)).toFixed(1)}" x2="${(cx + b * Math.cos(th)).toFixed(1)}" y2="${(cy + b * Math.sin(th)).toFixed(1)}" stroke="var(--mfield)" stroke-width="3" marker-end="url(#gm-am)" opacity="${N ? 1 : 0.55}"/>`;
  }
  h += `<line x1="${cx}" y1="${cy}" x2="${(cx + 26 * Math.cos(ang.rotor)).toFixed(1)}" y2="${(cy + 26 * Math.sin(ang.rotor)).toFixed(1)}" stroke="var(--mrotor)" stroke-width="4" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="4" fill="var(--mrotor)"/>`;
  return h;
}

function statorRotorSvg({ P, f, s, r, ang, cols }) {
  const cx = 170;
  const cy = 117;
  const R1 = 92;
  const R0 = 70;
  const Rr = 49;
  const pp = P / 2;
  const names = ['a', 'b', 'c'];
  let h = '<defs><marker id="gm-ar" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--mfield)"/></marker></defs>';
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
  h += `<text class="mut" x="336" y="12" text-anchor="end">すべり s = ${s.toFixed(3)}</text>`;
  h += `<text class="mut" x="336" y="25" text-anchor="end">二次の周波数 sf = ${(s * f).toFixed(2)} Hz</text>`;
  h += '<text class="mut" x="336" y="224" text-anchor="end">⊙⊗：電流の向き・濃さ：大きさ</text>';
  return h;
}

function eqCircuitParts({ r, m, s, nowSec }) {
  const dir = s < 0 ? -1 : 1;
  const dash = (I) => `stroke-dasharray="4 6" stroke-dashoffset="${((-dir * nowSec * Math.min(6, 0.3 + I / 15) * 12) % 10).toFixed(1)}"`;
  const neg = r.Rp < 0;
  const I0 = r.I0 ?? (r.V1 * Math.hypot(m.g0, (m.b50 * 50) / (r.f || 50)));
  const svg = `<line x1="22" y1="40" x2="300" y2="40" stroke="var(--text)" stroke-width="1.5"/><line x1="22" y1="150" x2="300" y2="150" stroke="var(--text)" stroke-width="1.5"/>
    <line x1="22" y1="40" x2="300" y2="40" stroke="var(--primary)" stroke-width="3" ${dash(r.I1)}/>
    <circle cx="22" cy="40" r="3" fill="var(--text)"/><circle cx="22" cy="150" r="3" fill="var(--text)"/>
    <text class="txt" x="6" y="98">V̇₁</text><text class="mut" x="2" y="112">${r.V1.toFixed(0)}V</text>
    <text class="txt" x="32" y="30">İ₁ ${r.I1.toFixed(1)}A</text>
    <line x1="72" y1="40" x2="72" y2="66" stroke="var(--text)"/><line x1="58" y1="66" x2="96" y2="66" stroke="var(--text)"/><line x1="58" y1="66" x2="58" y2="74" stroke="var(--text)"/><line x1="96" y1="66" x2="96" y2="74" stroke="var(--text)"/>
    <rect x="51" y="74" width="14" height="36" fill="var(--card)" stroke="var(--text)"/><path d="M96 74 q8 4.5 0 9 q8 4.5 0 9 q8 4.5 0 9 q8 4.5 0 9" fill="none" stroke="var(--text)"/>
    <line x1="58" y1="110" x2="58" y2="118" stroke="var(--text)"/><line x1="96" y1="110" x2="96" y2="118" stroke="var(--text)"/><line x1="58" y1="118" x2="96" y2="118" stroke="var(--text)"/><line x1="72" y1="118" x2="72" y2="150" stroke="var(--text)"/>
    <text class="txt" x="32" y="94">g₀</text><text class="txt" x="108" y="94">−jb₀</text><text class="mut" x="32" y="136">İ₀ ${I0.toFixed(1)}A</text>
    <rect x="128" y="33" width="50" height="14" fill="var(--card)"/><path d="M128 40 q6 -9 12 0 q6 -9 12 0 q6 -9 12 0 q6 -9 12 0" fill="none" stroke="var(--text)" stroke-width="1.5"/>
    <text class="txt" x="128" y="24">j(x₁+x₂′)</text><text class="mut" x="132" y="60">${r.x.toFixed(2)}Ω</text>
    <rect x="196" y="33" width="40" height="14" fill="var(--card)" stroke="var(--text)" stroke-width="1.5"/><text class="txt" x="194" y="24">r₁+r₂′</text><text class="mut" x="198" y="60">${(m.r1 + m.r2).toFixed(2)}Ω</text>
    <line x1="300" y1="40" x2="300" y2="72" stroke="var(--text)" stroke-width="1.5"/><line x1="300" y1="118" x2="300" y2="150" stroke="var(--text)" stroke-width="1.5"/>
    <rect x="293" y="72" width="14" height="46" fill="var(--card)" stroke="${neg ? 'var(--ok)' : 'var(--ng)'}" stroke-width="2"/>
    <text class="txt" x="284" y="90" text-anchor="end">R′=(1−s)/s·r₂′</text><text class="mut" x="284" y="104" text-anchor="end">${Math.abs(r.Rp) > 999 ? '∞' : r.Rp.toFixed(2)}Ω</text>
    <text class="txt" x="236" y="168">İ₂′ ${r.I2.toFixed(1)}A</text>
    <line x1="300" y1="40" x2="300" y2="150" stroke="var(--primary)" stroke-width="3" ${dash(r.I2)} opacity=".6"/>`;
  const parts =
    r.P1 > 0 && r.P0 >= 0
      ? [
          ['鉄損', r.Pfe, 'var(--muted)'],
          ['一次銅損', r.Pcu1, 'var(--idk)'],
          ['二次銅損 sP₂', r.Pcu2, 'var(--ng)'],
          ['機械出力 P₀', r.P0, 'var(--ok)'],
        ]
      : null;
  let barHtml = '';
  let legHtml = '';
  if (parts) {
    const tot = parts.reduce((a, p) => a + Math.max(0, p[1]), 0) || 1;
    barHtml = parts.map((p) => `<i style="width:${((Math.max(0, p[1]) / tot) * 100).toFixed(1)}%;background:${p[2]}"></i>`).join('');
    legHtml = `<span>入力 P₁ ${(r.P1 / 1000).toFixed(2)} kW ＝</span>` + parts.map((p) => `<span><i style="background:${p[2]}"></i>${p[0]} ${(p[1] / 1000).toFixed(2)}</span>`).join('');
  } else {
    legHtml =
      s < 0
        ? `<span>機械から入った電力 ${(-r.P0 / 1000).toFixed(2)} kW のうち、電源へ戻る ${(-r.P1 / 1000).toFixed(2)} kW（回生）</span>`
        : `<span>電源から ${(r.P1 / 1000).toFixed(2)} kW、機械からも ${(-r.P0 / 1000).toFixed(2)} kW 入り、すべて熱になる（ブレーキ）</span>`;
  }
  return { svg, barHtml, legHtml };
}

const V3_FALLBACK_MSG = '3D を表示できない（この端末では WebGL が使えない）';

function v3BoxHtml({ attr = 'data-gc', extraCls = '', withDetails = true, partsAttr = null } = {}) {
  const pAttr = partsAttr || `${attr}="v3parts"`;
  const box = `<div class="gc-v3box${extraCls ? ` ${extraCls}` : ''}" ${attr}="v3box">
    <div class="gc-v3tools">
      <button type="button" data-v3act="in" title="拡大" aria-label="3D を拡大">＋</button>
      <button type="button" data-v3act="out" title="縮小" aria-label="3D を縮小">－</button>
      <button type="button" data-v3act="exp" title="分解・組立" aria-label="分解と組立を切り替える">⇔</button>
      <button type="button" data-v3act="rst" title="組み立て直す" aria-label="組み立て直す">↺</button>
    </div>
    <div class="gc-v3new" ${attr}="v3new" hidden></div>
  </div>`;
  return withDetails ? `${box}\n  <details class="gc-det gc-v3parts"><summary>部品の名前（3D）</summary><div ${pAttr}></div></details>` : box;
}

function mount3dPanel({ box, partsEl, newEl, getDesign, getRpm, getColor, isAlive }) {
  if (!box) return null;
  let ctrl = null;
  let exploded = false;
  const showErr = () => {
    if (!isAlive() || !box.isConnected) return;
    if (!box.querySelector('.gc-no3d')) {
      const p = document.createElement('p');
      p.className = 'gc-no3d';
      p.textContent = V3_FALLBACK_MSG;
      box.prepend(p);
    }
    const det = partsEl?.closest?.('details.gc-v3parts');
    if (det) det.hidden = true;
  };
  box.querySelectorAll('[data-v3act]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!ctrl?.ok) return;
      const act = b.dataset.v3act;
      if (act === 'in') ctrl.zoom(0.8);
      else if (act === 'out') ctrl.zoom(1.25);
      else if (act === 'exp') {
        exploded = ctrl.toggleExplode();
        b.classList.toggle('on', exploded);
      } else if (act === 'rst') {
        ctrl.resetView();
        ctrl.rebuild(true);
      }
    }),
  );
  const ready = import('./gridmach3d.js')
    .then((M3) => {
      if (!isAlive() || !box.isConnected) return null;
      return M3.mountMotor3D({ box, partsEl, newEl, getDesign, getRpm, getColor });
    })
    .then((h) => {
      if (!isAlive() || !box.isConnected) {
        h?.dispose?.();
        return null;
      }
      ctrl = h;
      if (!ctrl || !ctrl.ok) showErr();
      return ctrl;
    })
    .catch(() => {
      showErr();
      return null;
    });
  return {
    ready,
    render: (now) => ctrl?.ok && ctrl.render(now),
    rebuild: (first = false) => ctrl?.ok && ctrl.rebuild(first),
    dispose: () => {
      ctrl?.dispose?.();
      ctrl = null;
    },
  };
}

// 1.29.0 電車の制御装置の型番の表（設備費・電気代/日は 1 編成。元が取れる日数は抵抗制御と比べる）
export function trainModelsTableHtml(grid, { interactive = false } = {}) {
  const ms = (grid?.mach?.models || []).filter((x) => x.kind === 'train');
  if (!ms.length) return '<p class="small">まだありません（設計画面の「型番として残す」で残せます。工場の型番と合わせて 20 個まで）。</p>';
  const usage = Gm.machUsageCounts(grid);
  const base = Gm.evaluateTrain(Gm.TRAIN_STD_DESIGN);
  const rows = [...ms].reverse().map((x) => {
    const ev = Gm.evaluateTrain(x.d);
    const pay = !ev.pass ? '—' : ev.id === base.id ? '基準' : ev.yenDay < base.yenDay ? `${Math.ceil((ev.cost - base.cost) / (base.yenDay - ev.yenDay))} 日` : '—';
    return `<tr class="${x.delivered ? 'adopt' : ''}"${interactive ? ` data-tcload="${esc(x.id)}"` : ''}><td>${esc(x.id)}${x.delivered ? '（納品）' : ''}</td><td>${ev.pass ? '○' : '×'}</td><td class="num">${usage.byModel[x.id] || 0} 件</td><td class="num">${fmtYen(ev.cost)}</td><td class="num">${fmtYen(ev.yenDay)}</td><td class="num">×${ev.avg.toFixed(2)}</td><td class="num">${pay}</td></tr>`;
  }).join('');
  return `<div class="gc-scroll"><table class="gc-tbl"><thead><tr><th>型番</th><th>条件</th><th>使用</th><th>設備費</th><th>電気代/日</th><th>電力</th><th>元が取れる</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="gm-note">1 編成あたり（抵抗制御で 1 日 ${Gm.TRAIN_BASE_KWH.toLocaleString('ja-JP')} kWh・${Gm.LOADS.tram.rate} 円/kWh）。寿命は工場と同じ 5 年。入れ替えでは 15 年分の総費用がいちばん安い型番を選ぶ。</p>`;
}

// 1.32.0 売り場の照明の型番の表（元が取れる年数は今の売り場＝白熱・直接・暗い・年 1 回と比べる）
export function lightModelsTableHtml(grid, { interactive = false } = {}) {
  const ms = (grid?.mach?.models || []).filter((x) => x.kind === 'light');
  if (!ms.length) return '<p class="small">まだありません（設計画面の「型番として残す」で残せます。工場・電鉄の型番と合わせて 20 個まで）。</p>';
  const usage = Gm.machUsageCounts(grid);
  const rows = [...ms].reverse().map((x) => {
    const ev = Gm.evaluateLight(x.d);
    const py = ev.pass ? Gm.lightPayYears(ev) : null;
    return `<tr class="${x.delivered ? 'adopt' : ''}"${interactive ? ` data-lcload="${esc(x.id)}"` : ''}><td>${esc(x.id)}${x.delivered ? '（納品）' : ''}</td><td>${ev.pass ? '○' : '×'}</td><td class="num">${usage.byModel[x.id] || 0} 件</td><td class="num">${ev.N} 灯</td><td class="num">${ev.kW.toFixed(2)} kW</td><td class="num">${fmtYen(ev.cost)}</td><td class="num">${fmtYen(ev.yenYear)}</td><td class="num">×${ev.k.toFixed(3)}</td><td class="num">${py == null ? '—' : `${py.toFixed(1)} 年`}</td></tr>`;
  }).join('');
  return `<div class="gc-scroll"><table class="gc-tbl"><thead><tr><th>型番</th><th>条件</th><th>使用</th><th>灯数</th><th>電力</th><th>設備費</th><th>電気代/年</th><th>町の電灯</th><th>元が取れる</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="gm-note">売り場 1 つ（${Gm.LIGHT_ROOM.X} m × ${Gm.LIGHT_ROOM.Y} m・1 日 5 時間点灯・${Gm.LOADS.lamp.rate} 円/kWh）。元が取れる年数は今の売り場（白熱・直接形・暗い・年 1 回 ${Gm.LIGHT_BASE_KW.toFixed(2)} kW）と比べる。寿命は工場と同じ 5 年。入れ替えでは 15 年分の総費用がいちばん安い ○ の型番を選ぶ。</p>`;
}

// 1.53.0 電解槽の型番の表
export function cellModelsTableHtml(grid, { interactive = false } = {}) {
  const ms = (grid?.mach?.models || []).filter((x) => x.kind === 'cell');
  if (!ms.length) return '<p class="small">まだありません（設計画面の「型番として残す」で残せます。ほかの相談の型番と合わせて 20 個まで）。</p>';
  const rows = [...ms].reverse().map((x) => {
    const ev = Gm.evaluateCell(x.d);
    return `<tr class="${x.delivered ? 'adopt' : ''}"${interactive ? ` data-ceload="${esc(x.id)}"` : ''}><td>${esc(x.id)}${x.delivered ? '（納品）' : ''}</td><td>${ev.pass ? '○' : '×'}</td><td class="num">${ev.n}</td><td class="num">${Math.round(ev.kw).toLocaleString('ja-JP')} kW</td><td class="num">${ev.w.toFixed(2)} kWh</td><td class="num">${Math.round(ev.cost / 1e4).toLocaleString('ja-JP')} 万円</td><td class="num">${fmtYen(ev.yenDay)}</td><td class="num">${Math.round(ev.cost15 / 1e4).toLocaleString('ja-JP')} 万円</td></tr>`;
  }).join('');
  return `<div class="gc-scroll"><table class="gc-tbl"><thead><tr><th>型番</th><th>条件</th><th>槽</th><th>電力</th><th>1 Nm³</th><th>設備費</th><th>電気代/日</th><th>15 年</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="gm-note">1 日 ${Gm.CELL_Q.toLocaleString('ja-JP')} Nm³ の水素を作る場合。N＝いつもの電気（18 円/kWh）、S＝余ったときだけ（5 円/kWh）。後ろの数字は電流密度の 10 倍。</p>`;
}

// 1.55.0 染物工場の湯の設備の型番の表
export function hotModelsTableHtml(grid, { interactive = false } = {}) {
  const ms = (grid?.mach?.models || []).filter((x) => x.kind === 'hot');
  if (!ms.length) return '<p class="small">まだありません（設計画面の「型番として残す」で残せます。ほかの相談の型番と合わせて 20 個まで）。</p>';
  const man = (v) => `${Math.round(v / 1e4).toLocaleString('ja-JP')} 万円`;
  const rows = [...ms].reverse().map((x) => {
    const ev = Gm.evaluateHot(x.d);
    return `<tr class="${x.delivered ? 'adopt' : ''}"${interactive ? ` data-hoload="${esc(x.id)}"` : ''}><td>${esc(x.id)}${x.delivered ? '（納品）' : ''}</td><td>${ev.pass ? '○' : '×'}</td><td class="num">${Math.round(ev.day).toLocaleString('ja-JP')} kWh</td><td class="num">${Math.round(ev.kw)} kW</td><td class="num">${man(ev.cost)}</td><td class="num">${man(ev.yenYear)}</td><td class="num">${man(ev.cost15)}</td></tr>`;
  }).join('');
  return `<div class="gc-scroll"><table class="gc-tbl"><thead><tr><th>型番</th><th>条件</th><th>電気/日</th><th>大きさ</th><th>設備費</th><th>電気代/年</th><th>15 年</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="gm-note">1 日 20 t の水を ${Gm.HOT_T0} ℃ から ${Gm.HOT_T1} ℃ にする場合。H＝電熱ボイラ、P3・P4＝ヒートポンプ（数字は COP）。D＝昼に沸かす（18 円/kWh）、N＝夜にためる（9 円/kWh）。</p>`;
}

// 1.70.0 エレベーターの型番の表
export function liftModelsTableHtml(grid, { interactive = false } = {}) {
  const ms = (grid?.mach?.models || []).filter((x) => x.kind === 'lift');
  if (!ms.length) return '<p class="small">まだありません（相談の設計画面の「型番として残す」で残せます。ほかの相談の型番と合わせて 20 個まで）。</p>';
  const man = (v) => `${Math.round(v / 1e4).toLocaleString('ja-JP')} 万円`;
  const rows = [...ms].reverse().map((x) => {
    const ev = Gm.evaluateLift(x.d);
    return `<tr class="${x.delivered ? 'adopt' : ''}"${interactive ? ` data-elload="${esc(x.id)}"` : ''}><td>${esc(x.id)}${x.delivered ? '（納品）' : ''}</td><td>${ev.pass ? '○' : '×'}</td><td class="num">${ev.need.toFixed(1)} kW</td><td class="num">${ev.q ? `${ev.q.I.toFixed(1)} A` : '−'}</td><td class="num">${ev.day.toFixed(1)} kWh</td><td class="num">${man(ev.cost)}</td><td class="num">${man(ev.cost15)}</td></tr>`;
  }).join('');
  return `<div class="gc-scroll"><table class="gc-tbl"><thead><tr><th>型番</th><th>条件</th><th>要る出力</th><th>電流</th><th>電気/日</th><th>設備費</th><th>15 年</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="gm-note">おもり N＝なし・C＝かごと同じ・H＝かご＋半分。電動機 IM＝誘導・S＝表面磁石・I＝埋込磁石と、出力 kW・進み角。R＝抵抗、G＝回生。</p>`;
}

// 1.34.0 抄紙機の駆動の型番の表（元が取れる年数は おまかせ＝直流・速度発電機と比べる）
export function driveModelsTableHtml(grid, { interactive = false } = {}) {
  const ms = (grid?.mach?.models || []).filter((x) => x.kind === 'drive');
  if (!ms.length) return '<p class="small">まだありません（設計画面の「型番として残す」で残せます。工場・電鉄・照明の型番と合わせて 20 個まで）。</p>';
  const usage = Gm.machUsageCounts(grid);
  const rows = [...ms].reverse().map((x) => {
    const ev = Gm.evaluateDrive(x.d);
    const py = ev.pass ? Gm.drivePayYears(ev) : null;
    const base = ev.id === Gm.driveModelId(Gm.DRIVE_STD_DESIGN);
    return `<tr class="${x.delivered ? 'adopt' : ''}"${interactive ? ` data-dcload="${esc(x.id)}"` : ''}><td>${esc(x.id)}${x.delivered ? '（納品）' : ''}</td><td>${ev.pass ? '○' : '×'}</td><td class="num">${usage.byModel[x.id] || 0} 件</td><td class="num">${fmtYen(ev.cost)}</td><td class="num">${fmtYen(ev.upkeep)}</td><td class="num">${ev.pf.toFixed(2)}</td><td class="num">${base ? '基準' : py == null ? '—' : `${py.toFixed(1)} 年`}</td></tr>`;
  }).join('');
  return `<div class="gc-scroll"><table class="gc-tbl"><thead><tr><th>型番</th><th>条件</th><th>使用</th><th>設備費</th><th>保守/年</th><th>力率</th><th>元が取れる</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="gm-note">抄紙機の区画 1 つ（100 kW 級）。電力はどれも同じ。元が取れる年数は おまかせ（直流・速度発電機 ${fmtYen(Gm.driveCost(Gm.DRIVE_STD_DESIGN))}・保守 ${fmtYen(Gm.driveUpkeep(Gm.DRIVE_STD_DESIGN))}/年）と比べる。寿命は工場と同じ 5 年。入れ替えでは 15 年分の総費用（設備費＋保守費）がいちばん安い ○ の型番を選ぶ（ベクトル制御は研究の後）。</p>`;
}

function renderModelsTableHtml(grid, { fNet = 50, townId = null, reverse = false, interactiveLoad = false, showStandardCol = true } = {}) {
  const raw = (grid?.mach?.models || []).filter((x) => !x.kind); // 1.29.0 電車・1.32.0 照明・1.34.0 抄紙機の駆動の型番は別の表
  const models = reverse ? [...raw].reverse() : [...raw];
  const usage = Gm.machUsageCounts(grid);
  const stdId = grid?.mach?.standard || null;
  const stdWhy = Gm.standardModelWhy(grid, townId);
  if (!models.length) {
    return `${stdWhy ? `<p class="gc-warn">${esc(stdWhy)}</p>` : ''}<p class="small">まだありません（設計画面の「型番として残す」で 20 個まで残せます）。</p>`;
  }
  const passSame = models.filter((x) => x.pass && (x.fNet || 50) === fNet);
  const passAll = passSame.length ? passSame : models.filter((x) => x.pass);
  const base = passAll.length ? passAll.reduce((a, x) => (x.cost < a.cost ? x : a), passAll[0]) : null;
  const rows = models
    .map((x) => {
      let pay = '—';
      if (x.pass && base && x.id !== base.id && x.yenDay != null && base.yenDay != null && x.yenDay < base.yenDay) {
        pay = `${Math.ceil((x.cost - base.cost) / (base.yenDay - x.yenDay))} 日`;
      } else if (x === base) pay = '基準';
      const used = usage.byModel[x.id] || 0;
      const isStd = stdId === x.id;
      return `<tr class="${x.delivered || isStd ? 'adopt' : ''}"${interactiveLoad ? ` data-gcload="${esc(x.id)}"` : ''}><td>${esc(x.id)}${x.delivered ? '（納品）' : ''}${x.fNet && x.fNet !== fNet ? ` <small>${x.fNet}Hz</small>` : ''}</td><td>${x.pass ? '○' : '×'}</td><td class="num">${used} 件</td><td class="num">${fmtYen(x.cost)}</td><td class="num">${x.yenDay == null ? '—' : fmtYen(x.yenDay)}</td><td class="num">${pay}</td>${showStandardCol ? `<td><button type="button" class="btn small gc-stdbtn${isStd ? ' on' : ''}" data-gcstd="${esc(x.id)}" aria-pressed="${isStd}">${isStd ? '標準中' : '標準にする'}</button></td>` : ''}</tr>`;
    })
    .join('');
  return `${stdWhy ? `<p class="gc-warn">${esc(stdWhy)}</p>` : ''}
    <div class="gc-scroll"><table class="gc-tbl"><thead><tr><th>型番</th><th>条件</th><th>使用</th><th>設備費</th><th>電気代/日</th><th>元が取れる</th>${showStandardCol ? '<th>標準</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="gm-note gc-lifenote">寿命の目安：実際は 15 年（日本電機工業会）。ゲームでは 5 年（4〜6 年で入れ替え）。自動では 15 年分の総費用が一番安い型番を選びます。</p>`;
}

function townFactories(g, townId) {
  return (g?.loads || []).filter((l) => l.town === townId && l.type === 'factory' && l.kw > 0);
}

function motorSpecForFactory(ld, fNet, h, tauLBase = MOTOR_BASE.tauBase) {
  if (ld?.mach && !ld.mach.auto) {
    const d = { P: ld.mach.P || 4, start: ld.mach.start || 'dol', cond: ld.mach.cond || 'cu', size: ld.mach.size || 's55' };
    const m = Gm.machParams(d);
    const isDay = h == null ? true : 8 <= h && h <= 19;
    if (d.start === 'inv') {
      const dayS = Gm.machEq(m, fNet, d.P, 1, fNet);
      const nightPt = !isDay ? Gm.machNightPoint(m, d, fNet) : null;
      const eqS = isDay ? dayS : nightPt?.s ?? dayS;
      const eqF = isDay ? fNet : nightPt?.f ?? fNet;
      const R = Gm.pumpReq(fNet);
      const nEst = eqS == null ? R.nr : ((120 * eqF) / d.P) * (1 - eqS);
      return {
        custom: true,
        ld,
        modelId: ld.mach.modelId || Gm.machModelId(d),
        d,
        m,
        P: d.P,
        isDay,
        eqS,
        eqF,
        thr: 1,
        tauL: Gm.pumpTau(nEst, 1, fNet),
        pumpLoad: true,
      };
    }
    const eqS = eq(m, fNet, d.P, tauLBase) ?? eqStable(m, fNet, d.P, tauLBase);
    return {
      custom: true,
      ld,
      modelId: ld.mach.modelId || Gm.machModelId(d),
      d,
      m,
      P: d.P,
      isDay,
      eqS,
      eqF: fNet,
      thr: 1,
      tauL: tauLBase,
      pumpLoad: false,
    };
  }
  const d = { P: 4, start: 'dol', cond: 'cu', size: 's55' };
  const m = MOTOR_BASE;
  return { custom: false, ld: ld || null, modelId: '標準品', d, m, P: m.P, isDay: true, eqS: null, eqF: fNet, thr: 1, tauL: tauLBase, pumpLoad: false };
}

let activeSheet = null;
export const isActiveSheet = (st) => activeSheet === st;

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

export function openMotorSheet({ grid = null, townId = null, startMode = 'now', unitButtonsHtml = '', onGoUnit = null, onOpenConsult = null, onClose = null } = {}) {
  closeMotorSheet();
  const ctx = townId ? townMotorContext(grid, townId) : sampleMotorContext();
  const ask = grid && townId && onOpenConsult ? Gm.askForTown(grid, townId) : null;
  const facs = townId ? townFactories(grid, townId) : [];
  const f = ctx.f;

  function makeSpec(idx) {
    const ld = facs[idx] || null;
    const sp = motorSpecForFactory(ld, f, ctx.h, ctx.tauL);
    if (!sp.custom) {
      sp.eqS = eq(sp.m, f, sp.P, ctx.tauL) ?? eqStable(sp.m, f, sp.P, ctx.tauL);
    }
    return sp;
  }

  const sp0 = makeSpec(0);
  const S = {
    facIdx: 0,
    sp: sp0,
    mode: startMode === 'start' ? 'start' : startMode === 'bench' ? 'bench' : 'now',
    tab: 'anim',
    s: sp0.eqS ?? 1,
    f: sp0.eqF ?? f,
    kY: 1,
    benchS: sp0.eqS ?? 0.04,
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
    ? `見本の電動機（三相 ${MOTOR_BASE.Vl} V・${f} Hz・${sp0.P} 極・定格 ${MOTOR_BASE.ratedKw} kW・負荷 ${Math.round(ctx.loadFactor * 100)}%）`
    : `この町の工場の需要 ${Gm.fmtKw(ctx.factoryKw)} ＝ この電動機 約 ${ctx.unitsCount.toLocaleString('ja-JP')} 台分（三相 ${MOTOR_BASE.Vl} V・${f} Hz・${sp0.P} 極）`;

  const ov = document.createElement('div');
  ov.className = 'goverlay gmach';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', title);
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head">
      <button class="back gm-back" type="button" data-gmclose>‹ 戻る</button>
      <div class="gm-title"><b>${esc(title)}</b><small data-gm="lead">${esc(lead)}</small></div>
      ${ask ? `<button class="btn small primary gm-hbtn" type="button" data-gmconsult="${esc(ask.id)}">相談</button>` : ''}
    </header>
    <div class="gm-top">
      <svg class="gm-mini" data-gm="mini" viewBox="0 0 110 110" role="img" aria-label="回転磁界と回転子（小さく）"></svg>
      <div class="gm-topr">
        <div class="gm-vals" data-gm="vals" aria-live="polite"></div>
        <button class="link gm-more" type="button" data-gm="more" aria-expanded="false">くわしく</button>
      </div>
    </div>
    <div class="gm-body">
      <div class="gm-facpick" data-gm="facPick" hidden></div>
      <div class="gm-tabs" role="tablist">
        <button type="button" role="tab" data-gmtab="anim" class="on" aria-selected="true">動き</button>
        <button type="button" role="tab" data-gmtab="eq" aria-selected="false">等価回路</button>
        <button type="button" role="tab" data-gmtab="curve" aria-selected="false">特性</button>
        <button type="button" role="tab" data-gmtab="v3" aria-selected="false">3D</button>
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
      <section class="gm-pane" data-gmpane="v3" hidden>
        ${v3BoxHtml({ attr: 'data-gm', extraCls: 'gm-v3box' })}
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
  const cur = () => (S.sp.custom ? Gm.machMotor(S.sp.m, S.s, S.f, S.sp.P, S.kY, f) : motor(S.sp.m, S.s, S.f, S.sp.P));
  const curLineI = (r) => (S.sp.custom && S.sp.d.start === 'inv' && S.mode !== 'bench' ? Gm.machLineI(S.sp.d, r) : r.I1);

  let v3 = null;
  function renderFacPick() {
    const box = $('facPick');
    if (!box) return;
    if (ctx.sample || !facs.length) {
      box.hidden = true;
      return;
    }
    const counts = [];
    const seenM = new Map();
    for (const ld of facs) {
      const lbl = ld.mach && !ld.mach.auto && ld.mach.modelId ? ld.mach.modelId : '標準品';
      if (!seenM.has(lbl)) {
        const entry = { lbl, n: 0 };
        seenM.set(lbl, entry);
        counts.push(entry);
      }
      seenM.get(lbl).n += 1;
    }
    const sum = counts.map((c) => `${c.lbl} ×${c.n}`).join('・');
    const curLd = facs[S.facIdx];
    const nextD = curLd?.machNext != null ? Math.max(1, Math.ceil((curLd.machNext - (grid?.t || 0)) / 24)) : null;
    const btns =
      facs.length >= 2
        ? `<div class="gm-facbtns">${facs
            .map((l, i) => {
              const lbl = l.mach && !l.mach.auto && l.mach.modelId ? l.mach.modelId : '標準品';
              return `<button type="button" data-gmfac="${i}" class="${i === S.facIdx ? 'on' : ''}">#${i + 1} ${esc(lbl)}（${Gm.fmtKw(l.kw)}）</button>`;
            })
            .join('')}</div>`
        : '';
    box.innerHTML = `<p class="gm-facsum">${esc(ctx.townName)}の工場 ${facs.length} 件：${esc(sum)}${nextD != null ? ` ・ 次の入れ替えまであと約 ${nextD} 日（寿命の目安 5 年）` : ''}</p>${btns}`;
    box.hidden = false;
    box.querySelectorAll('[data-gmfac]').forEach((b) =>
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.gmfac);
        if (idx === S.facIdx || !facs[idx]) return;
        S.facIdx = idx;
        S.sp = makeSpec(idx);
        S.prev = null;
        $('lead').textContent = `この町の工場の需要 ${Gm.fmtKw(ctx.factoryKw)} ＝ この電動機 約 ${ctx.unitsCount.toLocaleString('ja-JP')} 台分（三相 ${MOTOR_BASE.Vl} V・${f} Hz・${S.sp.P} 極・${S.sp.modelId}）`;
        renderFacPick();
        setMode(S.mode === 'start' ? 'now' : S.mode, true);
        v3?.rebuild(false);
      }),
    );
  }

  function ensureV3() {
    if (v3) return;
    v3 = mount3dPanel({
      box: $('v3box'),
      partsEl: $('v3parts'),
      newEl: $('v3new'),
      getDesign: () => S.sp.d,
      getRpm: () => Math.max(0, cur().n),
      getColor: css,
      isAlive: () => activeSheet === state && ov.isConnected,
    });
  }

  function markFlash() {
    const r = cur();
    const now = { n: r.n, I: S.simI ?? curLineI(r), tau: r.tau };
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
      if (S.sim) return `始動中（${S.sp.custom ? Gm.MACH_START[S.sp.d.start].name : '直入れ'}・1/8 の速さ）`;
      return S.stall ? '始動できず停止（トルク不足）' : '始動のあと（定常）';
    }
    const loadPct = Math.round(ctx.loadFactor * 100);
    if (ctx.sample) return `いま（見本・負荷 ${loadPct}%）`;
    const tag = S.sp.custom ? `・${S.sp.modelId}${S.sp.d.start === 'inv' && !S.sp.isDay ? `・夜 ${S.f.toFixed(1)} Hz` : ''}` : '';
    return `いま（${ctx.h} 時・工場の負荷 ${loadPct}%${tag}）`;
  }

  function drawTop(drawSvg) {
    if (S.mode === 'bench') {
      $('benchVal').textContent = `s = ${S.s.toFixed(3)}（${fmtRpm(cur().n)} min⁻¹）`;
    }
    const r = cur();
    const I = S.simI ?? curLineI(r);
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
    if (drawSvg) $('mini').innerHTML = miniRotorSvg(S.sp.P, ang);
  }

  function drawAnim() {
    const sp = S.sp;
    const r = cur();
    const Il = S.simI ?? curLineI(r);
    const cols = [css('--mpa'), css('--mpb'), css('--mpc')];
    $('animSvg').innerHTML = statorRotorSvg({ P: sp.P, f: S.f, s: S.s, r, ang, cols });

    // 同じ町の電灯のちらつき（ゲームの目安）
    const kFlicker = sp.d.start === 'inv' ? 0 : sp.d.start === 'yd' && S.mode === 'start' ? 1 / 3 : 1;
    const dip = flickerDip(Il, sp.m, f, sp.P) * kFlicker;
    const bright = Math.max(0, (1 - dip) ** 2);
    const flicker = dip > 0.03;
    const bulbFill = bright > 0.9 ? 'var(--mlampon)' : 'var(--mlampoff)';
    const townLbl = ctx.sample ? '町の電灯' : '同じ町の電灯';
    $('lamp').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="10" r="6.5" fill="${bulbFill}" opacity="${(0.35 + 0.65 * bright).toFixed(2)}" stroke="var(--muted)" stroke-width="1.2"/><path d="M9.5 16.5h5M10 19.5h4" stroke="var(--muted)" stroke-width="1.5" stroke-linecap="round"/></svg><span class="${flicker ? 'warn' : ''}">${flicker ? `${townLbl}がちらつく（電圧 −${(dip * 100).toFixed(1)}%・目安）` : `${townLbl}：ふつう（電圧 −${(dip * 100).toFixed(1)}%・目安）`}</span>`;

    // 始動の線電流（時間）
    const W = 340;
    const L = 34;
    const B = 54;
    const tr = S.trace;
    const Ist = sp.custom ? Gm.machMotor(sp.m, 1, f, sp.P, 1, f).I1 : motor(sp.m, 1, f, sp.P).I1;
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
    const { svg, barHtml, legHtml } = eqCircuitParts({ r, m: S.sp.m, s: S.s, nowSec: performance.now() / 1000 });
    $('eqSvg').innerHTML = svg;
    $('pBar').innerHTML = barHtml;
    $('pLeg').innerHTML = legHtml;
    $('eqNote').textContent =
      S.s < 0
        ? 's < 0（発電機）：回転子が磁界より速いと R′ = (1−s)/s·r₂′ が負になり、機械入力が電気として電源へ戻る。'
        : S.s > 1
          ? 's > 1（制動機）：逆向きに回すと R′ が負になり、電源と機械の両方から電力が入って内部で熱になる。'
          : S.kY < 1
            ? 'Y 結線の間：巻線の電圧が 1/√3 → 線電流とトルクが 1/3。'
            : S.f < f - 0.05
              ? `インバータ ${S.f.toFixed(1)} Hz：V/f 一定で回転数を下げて運転。`
              : f === 60
                ? '60 Hz の網：電圧は 200 V のまま、リアクタンス x₁+x₂′ は周波数に比例して 1.44 Ω（b₀ は反比例で 0.025 S）。'
                : '50 Hz の網：二次入力 P₂ = 3I₂′²(r₂′/s) が二次銅損 sP₂ と機械出力 (1−s)P₂ に分かれる。';
  }

  function drawCurve() {
    const sp = S.sp;
    const P = sp.P;
    const L = 36;
    const R = 334;
    const T = 10;
    const B = 176;
    const n0 = (120 * f) / P;
    const bench = S.mode === 'bench';
    const nMin = bench ? -0.55 * n0 : 0;
    const nMax = bench ? 1.62 * n0 : n0 * 1.04;
    const X = (n) => L + ((n - nMin) / (nMax - nMin)) * (R - L);
    const calcTau = (s, fq = f) => (sp.custom ? Gm.machMotor(sp.m, s, fq, P, 1, f).tau : motor(sp.m, s, fq, P).tau);

    const pts = [];
    const steps = 160;
    const fCurve = bench ? f : S.f;
    const nCurve0 = (120 * fCurve) / P;
    for (let i = 0; i <= steps; i++) {
      const n = nMin + ((nMax - nMin) * i) / steps;
      const s = (nCurve0 - n) / nCurve0;
      pts.push([n, calcTau(s, fCurve)]);
    }
    const sm = slipMax(sp.m, fCurve);
    const rmTau = calcTau(sm, fCurve);
    const rmN = nCurve0 * (1 - sm);
    const tMax = Math.max(50, rmTau, sp.tauL * 1.25, ...pts.map((p) => p[1])) * 1.1;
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

    const stepTick = nMax - nMin > 2800 ? 1000 : 500;
    for (let n = Math.ceil(nMin / stepTick) * stepTick; n <= nMax; n += stepTick) {
      if (n >= nMin && n <= nMax) h += `<text class="mut" x="${X(n).toFixed(1)}" y="${B + 13}" text-anchor="middle">${n}</text>`;
    }
    h += `<text class="mut" x="${R}" y="${B + 26}" text-anchor="end">回転数 n [min⁻¹]</text>`;
    h += `<text class="mut" x="${L + 4}" y="${T + 9}">τ [N·m]　最大 ${tMax.toFixed(0)}</text>`;

    h += `<polyline points="${pts.map(([n, v]) => `${X(n).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--primary)" stroke-width="2.4"/>`;
    if (sp.pumpLoad) {
      const pPts = [];
      for (let i = 0; i <= 80; i++) {
        const n = (n0 * i) / 80;
        const v = Gm.pumpTau(n, sp.thr, f);
        if (v <= tMax) pPts.push([n, v]);
      }
      h += `<polyline points="${pPts.map(([n, v]) => `${X(n).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--muted)" stroke-width="1.6" stroke-dasharray="5 4"/>`;
    } else {
      h += `<line x1="${X(Math.max(0, nMin)).toFixed(1)}" y1="${Y(sp.tauL).toFixed(1)}" x2="${X(n0).toFixed(1)}" y2="${Y(sp.tauL).toFixed(1)}" stroke="var(--muted)" stroke-width="1.6" stroke-dasharray="5 4"/>`;
    }
    h += `<circle cx="${X(rmN).toFixed(1)}" cy="${Y(rmTau).toFixed(1)}" r="4" fill="var(--primary)"/>`;
    h += `<text class="mut" x="${X(rmN).toFixed(1)}" y="${(Y(rmTau) - 7).toFixed(1)}" text-anchor="middle" style="fill:var(--primary)">最大 ${rmTau.toFixed(1)} N·m (s=${sm.toFixed(2)})</text>`;

    const r = cur();
    const nx = Math.max(nMin, Math.min(nMax, r.n));
    const ty = Math.max(tMin, Math.min(tMax, r.tau));
    h += `<circle cx="${X(nx).toFixed(1)}" cy="${Y(ty).toFixed(1)}" r="5.5" fill="var(--ng)" stroke="var(--card)" stroke-width="1.5"/>`;
    $('cSvg').innerHTML = h;

    $('cLeg').innerHTML = `<span><i style="background:var(--primary)"></i>電動機（最大トルク点つき）</span><span><i style="background:var(--muted)"></i>${sp.pumpLoad ? '循環ポンプの負荷' : `工場の負荷（${sp.tauL.toFixed(1)} N·m）`}</span><span><i style="background:var(--ng)"></i>いまの点</span>`;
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
    const sp = S.sp;
    S.mode = mode;
    ov.querySelectorAll('[data-gmmode]').forEach((b) => b.classList.toggle('on', b.dataset.gmmode === mode));
    S.stall = false;
    S.kY = 1;
    if (mode === 'start') {
      const data = sp.custom ? Gm.machStartRun(sp.m, sp.d, f) : startRun(sp.m, f, sp.P, sp.tauL);
      S.sim = { data, i: 0, t0: performance.now() };
      S.trace = data.length ? [data[0]] : [];
      S.s = 1;
      S.f = data[0]?.f ?? f;
      S.kY = data[0]?.phase === 'Y' ? 1 / 3 : 1;
      S.simI = data[0]?.Il ?? null;
    } else if (mode === 'now') {
      S.sim = null;
      S.simI = null;
      S.f = sp.eqF;
      S.s = sp.eqS ?? 1;
    } else {
      S.sim = null;
      S.simI = null;
      S.f = f;
      S.s = S.benchS;
    }
    $('benchRow').hidden = mode !== 'bench';
    $('benchS').value = S.s.toFixed(3);
    if (!quiet) markFlash();
    drawAll(true);
  }

  // ---- イベント配線 ----
  ov.querySelector('[data-gmclose]').onclick = closeMotorSheet;
  const cBtn = ov.querySelector('[data-gmconsult]');
  if (cBtn) cBtn.onclick = () => {
    const aid = cBtn.dataset.gmconsult;
    closeMotorSheet();
    onOpenConsult?.(aid);
  };
  ov.querySelectorAll('[data-gmtab]').forEach((b) =>
    b.addEventListener('click', () => {
      S.tab = b.dataset.gmtab;
      ov.querySelectorAll('[data-gmtab]').forEach((x) => {
        const on = x === b;
        x.classList.toggle('on', on);
        x.setAttribute('aria-selected', String(on));
      });
      ['anim', 'eq', 'curve', 'v3'].forEach((t) => (ov.querySelector(`[data-gmpane="${t}"]`).hidden = t !== S.tab));
      if (S.tab === 'v3') ensureV3();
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
    if (S.sp.eqS != null) {
      S.benchS = S.sp.eqS;
      S.s = S.sp.eqS;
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
  const state = {
    raf: 0,
    ov,
    onClose: () => {
      v3?.dispose();
      v3 = null;
      onClose?.();
    },
    onVis: null,
    onKey: null,
  };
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
      const sp = S.sp;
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
          if (p.f != null) S.f = p.f;
          S.kY = p.phase === 'Y' ? 1 / 3 : 1;
          S.simI = p.Il;
        }
        if (sm.i >= sm.data.length - 1) {
          S.sim = null;
          S.simI = null;
          S.kY = 1;
          S.stall = !!p?.stall;
          if (!S.stall && sp.eqS != null) {
            S.s = sp.eqS;
            S.f = sp.eqF;
          }
          markFlash();
          drawAll(true);
        }
      }
      const pp = sp.P / 2;
      const we = 2 * Math.PI * 1.2 * (S.f / 50);
      ang.e += we * dt;
      ang.rotor += (we / pp) * (1 - S.s) * dt;
      const animDue = now - S.lastAnimDraw >= 33;
      if (animDue) S.lastAnimDraw = now;
      drawTop(animDue);
      if (S.tab === 'anim' && animDue) drawAnim();
      else if (S.tab === 'eq') drawEq();
      else if (S.tab === 'curve' && S.sim) drawCurve();
      else if (S.tab === 'v3') v3?.render(now);
    }
    state.raf = requestAnimationFrame(frame);
  }

  renderFacPick();
  setMode(S.mode, true);
  markFlash();
  drawAll(true);
  state.raf = requestAnimationFrame(frame);
}

// ---- 1.18.0 工場の相談一覧・設計画面（版②） ----

export function attachOverlay(ov, onClose = null) {
  document.body.append(ov);
  const state = { raf: 0, ov, onClose, onVis: null, onKey: null };
  state.onKey = (e) => {
    if (e.key === 'Escape') closeMotorSheet();
  };
  ov.addEventListener('gmach:close', closeMotorSheet);
  document.addEventListener('keydown', state.onKey);
  activeSheet = state;
  return state;
}

export function openConsultListSheet({ grid, focusModels = false, onOpenConsult = null, onSetStandard = null, onClose = null } = {}) {
  closeMotorSheet();
  const asks = [...(grid?.mach?.asks || [])].sort((a, b) => a.until - b.until);
  const models = grid?.mach?.models || [];
  const fRef = grid?.hz === 60 ? 60 : 50;
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gclist';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', '工場の相談');

  const askRows = asks.length
    ? asks
        .map((a) => {
          const tname = Gm.nodeOf(grid, a.town)?.name || a.town;
          const leftD = Math.max(1, Math.ceil((a.until - grid.t) / 24));
          if (a.kind === 'drive') {
            return `<div class="gc-card gc-askrow">
            <p class="spread"><b>${esc(tname)}の製紙工場（抄紙機の駆動）</b><small>あと ${leftD} 日</small></p>
            <p class="small">${esc(Gm.DRIVE_TRIGGERS[a.trigger] || Gm.DRIVE_TRIGGERS.app)}：方式・速さの検出・磁束の位相の求め方を選ぶ</p>
            <button type="button" class="btn primary gwide" data-gcop="${esc(a.id)}">設計画面を開く</button>
          </div>`;
          }
          if (a.kind === 'cell') {
            return `<div class="gc-card gc-askrow">
            <p class="spread"><b>${esc(tname)}の肥料工場（水の電気分解）</b><small>あと ${leftD} 日</small></p>
            <p class="small">${esc(Gm.CELL_TRIGGERS[a.trigger] || Gm.CELL_TRIGGERS.app)}：電解槽の電流密度と、使う電気を選ぶ</p>
            <button type="button" class="btn primary gwide" data-gcop="${esc(a.id)}">設計画面を開く</button>
          </div>`;
          }
          if (a.kind === 'hot') {
            return `<div class="gc-card gc-askrow">
            <p class="spread"><b>${esc(tname)}の染物工場（染めに使う湯）</b><small>あと ${leftD} 日</small></p>
            <p class="small">${esc(Gm.HOT_TRIGGERS[a.trigger] || Gm.HOT_TRIGGERS.app)}：湯の温め方と、湯をためる槽を選ぶ</p>
            <button type="button" class="btn primary gwide" data-gcop="${esc(a.id)}">設計画面を開く</button>
          </div>`;
          }
          if (a.kind === 'lift') {
            return `<div class="gc-card gc-askrow">
            <p class="spread"><b>${esc(tname)}のビル（エレベーター）</b><small>あと ${leftD} 日</small></p>
            <p class="small">${esc(Gm.LIFT_TRIGGERS[a.trigger] || Gm.LIFT_TRIGGERS.app)}：おもり・電動機・電流の進み角・回生を選ぶ</p>
            <button type="button" class="btn primary gwide" data-gcop="${esc(a.id)}">設計画面を開く</button>
          </div>`;
          }
          if (a.kind === 'light') {
            return `<div class="gc-card gc-askrow">
            <p class="spread"><b>${esc(tname)}の商店街（売り場の照明）</b><small>あと ${leftD} 日</small></p>
            <p class="small">${esc(Gm.LIGHT_TRIGGERS[a.trigger] || Gm.LIGHT_TRIGGERS.app)}：光源・器具・内装・掃除を選ぶ</p>
            <button type="button" class="btn primary gwide" data-gcop="${esc(a.id)}">設計画面を開く</button>
          </div>`;
          }
          if (a.kind === 'train') {
            return `<div class="gc-card gc-askrow">
            <p class="spread"><b>${esc(tname)}の電鉄（直流 ${Gm.TRAIN_E.toLocaleString('ja-JP')} V）</b><small>あと ${leftD} 日</small></p>
            <p class="small">${esc(Gm.TRAIN_TRIGGERS[a.trigger] || Gm.TRAIN_TRIGGERS.app)}：新しい電車の制御装置を選ぶ</p>
            <button type="button" class="btn primary gwide" data-gcop="${esc(a.id)}">設計画面を開く</button>
          </div>`;
          }
          const hz = Gm.townMachHz(grid, a.town);
          const trig = Gm.MACH_TRIGGERS[a.trigger] || Gm.MACH_TRIGGERS.app;
          return `<div class="gc-card gc-askrow">
            <p class="spread"><b>${esc(tname)}の工場（${hz} Hz）</b><small>あと ${leftD} 日</small></p>
            <p class="small">${esc(trig)}：冷却水の循環ポンプの電動機を選ぶ</p>
            <button type="button" class="btn primary gwide" data-gcop="${esc(a.id)}">設計画面を開く</button>
          </div>`;
        })
        .join('')
    : '<p class="small">いま届いている工場・電鉄・商店街の相談はありません。</p>';

  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head">
      <button class="back gm-back" type="button" data-gmclose>‹ 戻る</button>
      <div class="gm-title"><b>工場・電鉄・商店街の相談と型番</b><small>同時 ${asks.length}／${Gm.MACH_MAX_ASKS}件 ・ 納品済み ${grid?.mach?.done || 0}回</small></div>
    </header>
    <div class="gm-body gc-body">
      ${asks.length ? `<p><button type="button" class="btn gwide" data-gcjumpmodels>型番の一覧（${models.length}／${Gm.MACH_MAX_MODELS}）</button></p>` : ''}
      <h3 class="gc-h">受付中の相談</h3>
      ${askRows}
      <p><button type="button" class="btn gwide" data-gcop="try-lift">エレベーターの設計を試す</button></p>
      <h3 class="gc-h" data-gc="modelsHead">残した型番（${models.length}／${Gm.MACH_MAX_MODELS}）</h3>
      <div data-gc="modelsWrap"></div>
      ${models.some((x) => x.kind === 'train') ? `<h3 class="gc-h">電車の制御装置の型番</h3>${trainModelsTableHtml(grid)}` : ''}
      ${models.some((x) => x.kind === 'light') ? `<h3 class="gc-h">売り場の照明の型番</h3>${lightModelsTableHtml(grid)}` : ''}
      ${models.some((x) => x.kind === 'drive') ? `<h3 class="gc-h">抄紙機の駆動の型番</h3>${driveModelsTableHtml(grid)}` : ''}
      ${models.some((x) => x.kind === 'cell') ? `<h3 class="gc-h">電解槽の型番</h3>${cellModelsTableHtml(grid)}` : ''}
      ${models.some((x) => x.kind === 'hot') ? `<h3 class="gc-h">湯の設備の型番</h3>${hotModelsTableHtml(grid)}` : ''}
      ${models.some((x) => x.kind === 'lift') ? `<h3 class="gc-h">エレベーターの型番</h3>${liftModelsTableHtml(grid)}` : ''}
    </div>
  </div>`;

  const state = attachOverlay(ov, onClose);
  const modelsWrap = ov.querySelector('[data-gc="modelsWrap"]');
  const modelsHead = ov.querySelector('[data-gc="modelsHead"]');
  function drawModels() {
    if (!modelsWrap || activeSheet !== state) return;
    modelsWrap.innerHTML = renderModelsTableHtml(grid, { fNet: fRef, reverse: true, interactiveLoad: false, showStandardCol: true });
    modelsWrap.querySelectorAll('[data-gcstd]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!onSetStandard) return;
        await onSetStandard(b.dataset.gcstd);
        drawModels();
      }),
    );
  }
  drawModels();
  ov.querySelector('[data-gmclose]').onclick = closeMotorSheet;
  ov.querySelector('[data-gcjumpmodels]')?.addEventListener('click', () => {
    modelsHead?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  ov.querySelectorAll('[data-gcop]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.gcop;
      closeMotorSheet();
      onOpenConsult?.(id);
    }),
  );
  if (focusModels) requestAnimationFrame(() => modelsHead?.scrollIntoView({ block: 'start' }));
}

// 1.37.2 相談 4 画面の共通部品（上の合否バッジ・× からの試し方ボタン）
export function consultChecksHtml(checks) {
  return `<ul class="gc-checks">${checks
    .map((c) =>
      c.ok
        ? `<li class="ok"><b>○</b><span>${esc(c.name)}</span><small>${esc(c.val)}</small></li>`
        : `<li class="ng has-act"><button type="button" class="gc-chkbtn" data-chk="${esc(c.key)}"><b>×</b><span>${esc(c.name)}</span><small>${esc(c.val)}</small><i aria-hidden="true">›</i></button></li>`,
    )
    .join('')}</ul>`;
}
export function bindConsultBadge(badgeEl, ov) {
  if (!badgeEl) return;
  badgeEl.onclick = () => ov.querySelector('.gc-verdict')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
export function syncConsultBadge(badgeEl, E) {
  if (!badgeEl || !E) return;
  const okN = E.checks.filter((c) => c.ok).length;
  badgeEl.textContent = `条件 ${okN}／${E.checks.length}`;
  badgeEl.className = `gc-badge ${E.pass ? 'ok' : 'ng'}`;
}

export function openConsultSheet({
  grid,
  askId,
  unitButtonsHtml = '',
  onSave = null,
  onDeliver = null,
  onAuto = null,
  onSetStandard = null,
  onGoUnit = null,
  onClose = null,
} = {}) {
  const ask = (grid?.mach?.asks || []).find((a) => a.id === askId);
  if (!ask) return;
  closeMotorSheet();

  const era = grid.era || Gm.MACH_MIN_ERA;
  const fNet = Gm.townMachHz(grid, ask.town);
  const R = Gm.pumpReq(fNet);
  const opts = Gm.machEraOpts(era);
  const townName = Gm.nodeOf(grid, ask.town)?.name || ask.town;
  const triggerLabel = Gm.MACH_TRIGGERS[ask.trigger] || Gm.MACH_TRIGGERS.app;
  const daysLeft = Math.max(1, Math.ceil((ask.until - grid.t) / 24));

  let D = Gm.normalizeMachDesign({ P: 4, start: 'dol', cond: 'cu', size: 's55' }, era);
  const S = {
    E: Gm.evaluateMach(D, fNet, era),
    mode: 'day',
    tab: 'anim',
    lastKey: opts.e5 ? 'start' : 'P',
    f: fNet,
    s: 0.04,
    kY: 1,
    thr: 1,
    benchS: 0.04,
    more: false,
    sim: null,
    trace: [],
    simI: null,
    simPhase: '',
    flash: null,
    flashT: 0,
    prev: null,
    lastAnimDraw: 0,
    lastValsHtml: '',
  };
  const ang = { e: 0, rotor: 0 };

  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gconsult';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', `${townName}の工場の相談`);

  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head">
      <button class="back gm-back" type="button" data-gmclose>‹ 戻る</button>
      <div class="gm-title"><b>${esc(townName)}の工場の相談${info('values')}</b><small>冷却水の循環ポンプ（三相 ${Gm.MACH_BASE.Vl} V・${fNet} Hz・${opts.e5 ? 'E5〜' : 'E3〜E4b'}）</small></div>
    </header>
    <div class="gm-top">
      <svg class="gm-mini" data-gm="mini" viewBox="0 0 110 110" role="img" aria-label="回転磁界と回転子（小さく）"></svg>
      <div class="gm-topr">
        <div class="gm-vals" data-gm="vals" aria-live="polite"></div>
        <div class="gc-topacts">
          <button type="button" class="gc-badge" data-gc="badge"></button>
          <button class="link gm-more" type="button" data-gm="more" aria-expanded="false">くわしく</button>
        </div>
      </div>
    </div>
    <div class="gm-body gc-body">
      <section class="gc-card gc-ask">
        <p class="spread gc-askhead"><b>${esc(townName)}の工場から</b><small class="gc-nowrap">${esc(triggerLabel)} ・ あと ${daysLeft} 日</small></p>
        <p class="small gc-lead">新しい循環ポンプ（${R.nr.toLocaleString('ja-JP')} min⁻¹ で約 4.2 kW）の電動機を選ぶ</p>
        <ul class="gc-req">
          <li>昼 12 時間：全量で送る（回転数 ${R.nr.toLocaleString('ja-JP')} min⁻¹ の ±5% 以内）</li>
          <li>夜 12 時間：流量を半分にする（弁で絞ると、夜の動力は 7 割）</li>
          ${opts.checkStart ? `<li>始動のたび電灯がちらつかないよう、線の電流 ${R.startMax} A 以下</li>` : ''}
          <li>過熱しない（昼の電流 ≦ 定格電流）。費用と電気代はできるだけ安く</li>
        </ul>
        <p class="gm-note">設備費は工場が払う（系統の収益からは引かない）。</p>
        <p class="gm-note gc-reward" data-gc="reward"></p>
      </section>

      <section class="gc-card" data-gc="designCard">
        <div class="gc-v3stick" data-gc="v3stick">
          ${v3BoxHtml({ attr: 'data-gc', withDetails: false })}
        </div>
        <details class="gc-det gc-v3parts"><summary>部品の名前（3D）</summary><div data-gc="v3parts"></div></details>
        <div data-gc="design"></div>
      </section>

      <div class="gm-tabs" role="tablist">
        <button type="button" role="tab" data-gmtab="anim" class="on" aria-selected="true">動き</button>
        <button type="button" role="tab" data-gmtab="eq" aria-selected="false">等価回路</button>
        <button type="button" role="tab" data-gmtab="curve" aria-selected="false">特性</button>
      </div>
      <section class="gm-pane" data-gmpane="anim">
        <svg class="gm-svg" data-gm="animSvg" viewBox="0 0 340 228" role="img" aria-label="三相巻線と回転磁界、かご形回転子"></svg>
        <p class="gm-lbl">始動の線電流</p>
        <svg class="gm-svg" data-gm="iSvg" viewBox="0 0 340 74" role="img" aria-label="始動の線電流の時間変化"></svg>
      </section>
      <section class="gm-pane" data-gmpane="eq" hidden>
        <svg class="gm-svg" data-gm="eqSvg" viewBox="0 0 340 176" role="img" aria-label="誘導機の L 形等価回路（1 相分）"></svg>
        <div class="gm-bar" data-gm="pBar"></div>
        <div class="gm-leg" data-gm="pLeg"></div>
        <p class="gm-note" data-gm="eqNote"></p>
      </section>
      <section class="gm-pane" data-gmpane="curve" hidden>
        <svg class="gm-svg" data-gm="cSvg" viewBox="0 0 340 206" role="img" aria-label="トルクと回転数の特性（電動機とポンプ）"></svg>
        <div class="gm-leg" data-gm="cLeg"></div>
        <p class="gm-note" data-gm="cNote"></p>
      </section>

      <section class="gc-card" data-gc="resultCard">
        <div data-gc="result"></div>
      </section>

      ${unitButtonsHtml ? `<div class="gm-units">${unitButtonsHtml}</div>` : ''}
      <p class="gm-note">前提：5.5 kW 形・銅は拡大図と同じ定数。容量 k 倍で抵抗・リアクタンス 1/k、励磁アドミタンス k 倍。弁で絞る夜の動力は 7 割。</p>
    </div>
    <div class="gc-toast" data-gc="toast" hidden role="status"></div>
    <nav class="gm-barbot" aria-label="運転">
      <div class="gm-bench" data-gm="benchRow" hidden>
        <div class="gm-slab"><span>動力計ですべり s を決める</span><b data-gm="benchVal"></b></div>
        <input type="range" data-gm="benchS" min="-0.6" max="1.5" step="0.005" value="0.040" aria-label="すべり s">
        <div class="gm-row2">
          <button type="button" class="btn small" data-gm="benchEq">つり合う点へ</button>
          <button type="button" class="btn small" data-gm="benchStop">止める（s = 1）</button>
        </div>
      </div>
      <div class="gm-seg">
        <button type="button" data-gmmode="start">始動</button>
        <button type="button" data-gmmode="day" class="on">昼</button>
        <button type="button" data-gmmode="night">夜</button>
        <button type="button" data-gmmode="bench">試験台</button>
      </div>
    </nav>
  </div>`;

  const state = attachOverlay(ov, onClose);
  const $ = (name) => ov.querySelector(`[data-gm="${name}"]`);
  const $c = (name) => ov.querySelector(`[data-gc="${name}"]`);
  const css = (name) => getComputedStyle(ov).getPropertyValue(name).trim();
  const v3 = mount3dPanel({
    box: $c('v3box'),
    partsEl: $c('v3parts'),
    newEl: $c('v3new'),
    getDesign: () => D,
    getRpm: () => Math.max(0, cur().n),
    getColor: css,
    isAlive: () => activeSheet === state && ov.isConnected,
  });

  let toastTimer = 0;
  function showToast(msg) {
    const el = $c('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (el.isConnected) el.hidden = true;
    }, 3000);
  }

  const cur = () => Gm.machMotor(S.E.m, S.s, S.f, D.P, S.kY, fNet);
  const lineI = (r) => (D.start === 'inv' && S.mode !== 'bench' ? Gm.machLineI(D, r) : r.I1);

  function markFlash() {
    const r = cur();
    const now = { n: r.n, I: S.simI ?? lineI(r), tau: r.tau };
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
      return S.sim ? `始動中${S.simPhase === 'Y' ? '（Y 結線）' : ''}` : '始動のあと';
    }
    if (S.mode === 'day') return '昼（全量）';
    return D.start === 'inv' ? `夜（${S.f.toFixed(1)} Hz）` : '夜（弁で絞る）';
  }

  function drawTop(drawSvg) {
    if (S.mode === 'bench') {
      $('benchVal').textContent = `s = ${S.s.toFixed(3)}（${fmtRpm(cur().n)} min⁻¹）`;
    }
    const r = cur();
    const I = S.simI ?? lineI(r);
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
    if (drawSvg) $('mini').innerHTML = miniRotorSvg(D.P, ang);
  }

  function drawAnim() {
    const r = cur();
    const cols = [css('--mpa'), css('--mpb'), css('--mpc')];
    $('animSvg').innerHTML = statorRotorSvg({ P: D.P, f: S.f, s: S.s, r, ang, cols });

    const W = 340;
    const L = 34;
    const B = 58;
    const tr = S.trace;
    const Imax = Math.max(65, R.startMax * 1.2, ...tr.map((p) => p.Il));
    const tMax = Math.max(1, tr.length ? tr[tr.length - 1].t : 0);
    const Y = (v) => B - (v / Imax) * (B - 6);
    let g = `<line x1="${L}" y1="${B}" x2="${W - 6}" y2="${B}" stroke="var(--line)"/><line x1="${L}" y1="6" x2="${L}" y2="${B}" stroke="var(--line)"/>`;
    const refLbl = opts.checkStart ? `条件 ${R.startMax} A` : `参考 ${R.startMax} A`;
    g += `<line x1="${L}" y1="${Y(R.startMax).toFixed(1)}" x2="${W - 6}" y2="${Y(R.startMax).toFixed(1)}" stroke="var(--ng)" stroke-dasharray="3 3"/><text class="mut" x="${W - 6}" y="${(Y(R.startMax) - 3).toFixed(1)}" text-anchor="end" style="fill:var(--ng)">${refLbl}</text>`;
    g += `<text class="mut" x="${L - 4}" y="12" text-anchor="end">${Math.round(Imax)}A</text><text class="mut" x="${L - 4}" y="${B}" text-anchor="end">0</text><text class="mut" x="${W - 6}" y="71" text-anchor="end">${tMax.toFixed(1)} 秒（実際の時間）</text>`;
    if (tr.length > 1) {
      g += `<polyline points="${tr.map((p) => `${(L + (p.t / tMax) * (W - 6 - L)).toFixed(1)},${Y(p.Il).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--primary)" stroke-width="2"/>`;
      const pk = Math.max(...tr.map((p) => p.Il));
      g += `<text class="txt" x="${L + 6}" y="18">最大 ${pk.toFixed(0)} A</text>`;
    } else {
      g += '<text class="mut" x="42" y="36">下の「始動」で記録</text>';
    }
    $('iSvg').innerHTML = g;
  }

  function drawEq() {
    const r = cur();
    const { svg, barHtml, legHtml } = eqCircuitParts({ r, m: S.E.m, s: S.s, nowSec: performance.now() / 1000 });
    $('eqSvg').innerHTML = svg;
    $('pBar').innerHTML = barHtml;
    $('pLeg').innerHTML = legHtml;
    $('eqNote').textContent =
      S.kY < 1
        ? 'Y 結線の間：巻線の電圧が 1/√3 → 線電流とトルクが 1/3'
        : D.start === 'inv' && S.f < fNet - 0.05
          ? `インバータ ${S.f.toFixed(1)} Hz：電圧も ${S.f.toFixed(1)}/${fNet} 倍（V/f 一定）、リアクタンスは周波数に比例`
          : '';
  }

  function drawCurve() {
    const m = S.E.m;
    const P = D.P;
    const L = 36;
    const Rr = 334;
    const T = 10;
    const B = 176;
    const n0 = (120 * fNet) / P;
    const bench = S.mode === 'bench';
    const nMin = bench ? -0.55 * n0 : 0;
    const nMax = bench ? Math.max(1.62 * n0, R.nr * 1.05) : Math.max(n0, R.nr * 1.05) * 1.04;
    const X = (n) => L + ((n - nMin) / (nMax - nMin)) * (Rr - L);

    const mk = (f, kY = 1) => {
      const pts = [];
      const nf = (120 * f) / P;
      const hi = bench ? Math.max(nMax, nf) : nf;
      const lo = bench ? nMin : 0;
      for (let i = 0; i <= 160; i++) {
        const n = lo + ((hi - lo) * i) / 160;
        pts.push([n, Gm.machMotor(m, (nf - n) / nf, f, P, kY, fNet).tau]);
      }
      return pts;
    };
    const curves = [{ pts: mk(fNet), main: Math.abs(S.f - fNet) < 0.05 && S.kY === 1 }];
    if (D.start === 'yd') curves.push({ pts: mk(fNet, 1 / 3), y: true, main: S.kY < 1 });
    if (D.start === 'inv' && S.f < fNet - 0.05) curves.push({ pts: mk(S.f), main: true });
    const tMax = Math.max(40, ...curves.flatMap((c) => c.pts.map((p) => p[1])), R.Tr * 1.3) * 1.08;
    const tMin = bench ? Math.min(0, ...curves.flatMap((c) => c.pts.map((p) => p[1]))) * 1.1 : 0;
    const Y = (v) => T + ((tMax - v) / (tMax - tMin)) * (B - T);

    let h = `<line x1="${L}" y1="${Y(0).toFixed(1)}" x2="${Rr}" y2="${Y(0).toFixed(1)}" stroke="var(--line)"/><line x1="${L}" y1="${T}" x2="${L}" y2="${B}" stroke="var(--line)"/>`;
    const step = nMax - nMin > 2800 ? 1000 : 500;
    for (let n = Math.ceil(nMin / step) * step; n <= nMax; n += step) {
      h += `<text class="mut" x="${X(n).toFixed(1)}" y="${B + 13}" text-anchor="middle">${n}</text>`;
    }
    h += `<text class="mut" x="${Rr}" y="${B + 26}" text-anchor="end">回転数 n [min⁻¹]</text><text class="mut" x="${L + 4}" y="${T + 9}">τ [N·m]　最大 ${tMax.toFixed(0)}</text>`;
    for (const c of curves) {
      h += `<polyline points="${c.pts.map(([n, v]) => `${X(n).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${c.y ? 'var(--idk)' : 'var(--primary)'}" stroke-width="${c.main ? 2.6 : 1.2}" opacity="${c.main ? 1 : 0.45}"/>`;
    }
    const pumpPts = (thr) => {
      const p = [];
      for (let i = 0; i <= 80; i++) {
        const n = (Math.max(n0, R.nr * 1.2) * i) / 80;
        if (n < 0 || n > nMax) continue;
        const v = Gm.pumpTau(n, thr, fNet);
        if (v <= tMax) p.push([n, v]);
      }
      return p;
    };
    h += `<polyline points="${pumpPts(1).map(([n, v]) => `${X(n).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--muted)" stroke-width="1.6" stroke-dasharray="5 4"/>`;
    if (D.start !== 'inv') {
      h += `<polyline points="${pumpPts(R.throttle).map(([n, v]) => `${X(n).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 3"/>`;
    }
    h += `<line x1="${X(R.nr).toFixed(1)}" y1="${T}" x2="${X(R.nr).toFixed(1)}" y2="${B}" stroke="var(--ok)" stroke-dasharray="2 4"/><text class="mut" x="${(X(R.nr) - 3).toFixed(1)}" y="${B - 4}" text-anchor="end" style="fill:var(--ok)">ポンプの定格 ${R.nr.toLocaleString('ja-JP')}</text>`;
    const r = cur();
    const nx = Math.max(nMin, Math.min(nMax, r.n));
    const ty = Math.max(tMin, Math.min(tMax, r.tau));
    h += `<circle cx="${X(nx).toFixed(1)}" cy="${Y(ty).toFixed(1)}" r="5.5" fill="var(--ng)" stroke="var(--card)" stroke-width="1.5"/>`;
    $('cSvg').innerHTML = h;
    $('cNote').textContent = S.mode === 'start' && S.sim ? '始動の再生は 1/8 の速さ。' : '電動機とポンプの曲線が交わるところで回る。弁で絞ると同じ回転数でもポンプのトルクが小さい（細い点線）。';
    $('cLeg').innerHTML = `<span><i style="background:var(--primary)"></i>電動機${D.start === 'inv' && S.f < fNet - 0.05 ? `（太線 ${S.f.toFixed(1)} Hz）` : ''}</span>${D.start === 'yd' ? '<span><i style="background:var(--idk)"></i>Y 結線（1/3）</span>' : ''}<span><i style="background:var(--muted)"></i>ポンプ（点線）${D.start !== 'inv' ? '・弁で絞った夜（細い点線）' : ''}</span><span><i style="background:var(--ng)"></i>いまの点</span>`;
  }

  function drawAll(drawAnimSvg = true) {
    drawTop(drawAnimSvg);
    if (S.tab === 'anim' && drawAnimSvg) drawAnim();
    if (S.tab === 'eq') drawEq();
    if (S.tab === 'curve') drawCurve();
  }

  function drawDesign() {
    const startHints = {
      dol: '安いが始動電流が大きい（定格の約 6 倍）。夜は弁で絞る',
      yd: '始動の間だけ Y 結線（線電流・トルクが 1/3）。夜は弁で絞る',
      inv: `周波数を上げながら始動（電流が小さい）。夜は回転数を下げて流量を半分に。1974 年〜（高度成長）。${Gm.INV_HARMONIC}`, // 1.29.0 高調波の 1 行
    };
    const condHints = {
      cu: '銅：r₂′ が小さい → すべりと二次銅損が小さく効率がよい。始動電流は大きめ。高い',
      al: 'アルミの抵抗率は銅の約 1.6 倍 → r₂′ が大きい：始動トルクが大きく始動電流は少し小さいが、すべりと二次銅損が増える。安い',
    };
    const choices = [
      {
        key: 'P',
        label: '極数',
        opts: Gm.MACH_POLES.map((p) => [p, `${p} 極`]),
        hint: () => `同期速度 n₀ = 120f/P = ${Math.round((120 * fNet) / D.P)} min⁻¹（${fNet} Hz）。ポンプの定格は ${R.nr.toLocaleString('ja-JP')} min⁻¹`,
      },
      {
        key: 'start',
        label: '始動と制御',
        opts: opts.starts.map((k) => [k, Gm.MACH_START[k].name]),
        note: opts.e5 ? '' : 'Y-Δ 始動・インバータは高度成長から',
        hint: () => startHints[D.start],
      },
      {
        key: 'cond',
        label: 'かごの導体',
        opts: opts.conds.map((k) => [k, Gm.MACH_COND[k].name]),
        note: opts.e5 ? '' : 'アルミのかごは高度成長から',
        hint: () => condHints[D.cond],
      },
      {
        key: 'size',
        label: '容量',
        opts: Object.entries(Gm.MACH_SIZES).map(([k, v]) => [k, `${v.kw} kW`]),
        hint: () => 'ポンプは約 4.2 kW。小さすぎると過熱、大きすぎると軽い負荷で力率・効率が下がり、始動電流も大きい',
      },
    ];
    const c0 = choices.find((c) => c.key === S.lastKey) || choices[0];
    $c('design').innerHTML =
      choices
        .map(
          (c) => `<div class="gc-row"><span class="gc-lbl">${c.label}</span>
          <div class="gc-segbox"><div class="gm-seg gc-seg" data-gckey="${c.key}">${c.opts.map(([v, t]) => `<button type="button" data-gcv="${v}" class="${String(D[c.key]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>${c.note ? `<small class="gc-lock">${c.note}</small>` : ''}</div></div>`,
        )
        .join('') +
      `<p class="gc-hint"><b>${c0.label}：</b>${esc(c0.hint())}</p><p class="gc-kv">設備費（工場負担） <b>${fmtYen(S.E.cost)}</b></p>`;

    $c('design').querySelectorAll('[data-gckey]').forEach((seg) =>
      seg.querySelectorAll('button').forEach((b) =>
        b.addEventListener('click', () => {
          const k = seg.dataset.gckey;
          S.lastKey = k;
          D = Gm.normalizeMachDesign({ ...D, [k]: k === 'P' ? Number(b.dataset.gcv) : b.dataset.gcv }, era);
          reEval();
        }),
      ),
    );
  }

  function drawResult() {
    const E = S.E;
    const more = E.day
      ? `<details class="gc-det"><summary>昼と夜の損失（くわしく）</summary>
        <p>効率（昼） <b>${((E.day.P0 / E.day.P1) * 100).toFixed(1)}%</b>　力率（昼） <b>${(E.day.pf * 100).toFixed(0)}%</b></p>
        <p>すべり（昼） <b>${E.day.s.toFixed(3)}</b>　二次銅損 sP₂ <b>${(E.day.Pcu2 / 1000).toFixed(2)} kW</b></p>
        <p>鉄損 <b>${(E.day.Pfe / 1000).toFixed(2)} kW</b>　一次銅損 <b>${(E.day.Pcu1 / 1000).toFixed(2)} kW</b></p>
        <p>夜の入力 <b>${E.night ? `${(E.night.P1 / 1000).toFixed(2)} kW` : '—'}</b>（昼 ${(E.day.P1 / 1000).toFixed(2)} kW）</p></details>`
      : '';
    const models = grid?.mach?.models || [];
    syncConsultBadge($c('badge'), E);
    $c('result').innerHTML = `<p class="gc-verdict ${E.pass ? 'ok' : 'ng'}">${E.pass ? '相談の条件をすべて満たした' : '満たしていない条件がある'}</p>
      ${consultChecksHtml(E.checks)}
      ${!opts.checkStart ? `<p class="small gc-ref">参考：始動の線電流 最大 ${E.peak.toFixed(0)} A（${R.startMax} A 以下の条件は高度成長から）</p>` : ''}
      <p class="gc-kv gc-kvrow"><span>1日の電気代 <b>${E.yenDay == null ? '—' : fmtYen(E.yenDay)}</b>（${E.kwhDay == null ? '—' : `${E.kwhDay.toFixed(1)} kWh`}・${R.rate} 円/kWh）</span><span class="gc-nowrap">設備費 <b>${fmtYen(E.cost)}</b></span></p>
      ${more}
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-gcsave>型番として残す</button>
        <button type="button" class="btn primary" data-gcdeliver ${E.pass ? '' : 'disabled'}>この設計で納める</button>
      </div>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-gcauto>おまかせ（見返りなし）</button>
        <button type="button" class="btn" data-gcclose>あとで</button>
      </div>
      ${
        models.length
          ? `<p class="gm-lbl">残した型番（${models.length}／${Gm.MACH_MAX_MODELS}・押すと呼び出す）</p>${renderModelsTableHtml(grid, { fNet, townId: ask.town, reverse: false, interactiveLoad: true, showStandardCol: true })}`
          : ''
      }`;

    ov.querySelector('[data-gcclose]').onclick = closeMotorSheet;
    ov.querySelectorAll('[data-chk]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.chk;
        const m = k === 'start' ? 'start' : k === 'night' ? 'night' : 'day';
        if (S.tab !== 'anim') ov.querySelector('[data-gmtab="anim"]')?.click();
        setMode(m);
        ov.querySelector('[data-gmpane="anim"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }),
    );
    ov.querySelector('[data-gcsave]').onclick = async () => {
      if (!onSave) return;
      const res = await onSave(D, fNet, era);
      if (!res?.ok) return showToast(res?.why || '保存できなかった');
      showToast(`${res.model.id} を型番として残した`);
      drawResult();
    };
    ov.querySelector('[data-gcdeliver]').onclick = async () => {
      if (!E.pass || !onDeliver) return;
      const res = await onDeliver(askId, D);
      if (!res?.ok) return showToast(res?.why || '納められなかった');
      closeMotorSheet();
    };
    ov.querySelector('[data-gcauto]').onclick = async () => {
      if (!onAuto) return;
      await onAuto(askId);
      closeMotorSheet();
    };
    ov.querySelectorAll('[data-gcstd]').forEach((b) =>
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!onSetStandard) return;
        const id = b.dataset.gcstd;
        const res = await onSetStandard(id);
        drawResult();
        if (res?.ok) showToast(res.standard ? `${res.standard} を標準の型番にした` : '標準の型番を外した');
      }),
    );
    ov.querySelectorAll('[data-gcload]').forEach((row) =>
      row.addEventListener('click', () => {
        const mItem = (grid?.mach?.models || []).find((x) => x.id === row.dataset.gcload);
        if (!mItem?.d) return;
        if (!opts.e5 && (mItem.d.start !== 'dol' || mItem.d.cond !== 'cu')) {
          return showToast('Y-Δ・インバータ・アルミのかごは高度成長から使えます');
        }
        D = Gm.normalizeMachDesign(mItem.d, era);
        S.lastKey = 'start';
        if (!opts.e5) S.lastKey = 'P';
        reEval();
        showToast(`${mItem.id} を呼び出した`);
      }),
    );
  }

  function setMode(mode, quiet = false) {
    S.mode = mode;
    ov.querySelectorAll('[data-gmmode]').forEach((b) => b.classList.toggle('on', b.dataset.gmmode === mode));
    const E = S.E;
    S.kY = 1;
    if (mode === 'start') {
      S.sim = { data: E.run, i: 0, t0: performance.now() };
      S.trace = E.run.length ? [E.run[0]] : [];
      S.f = E.run[0]?.f ?? fNet;
      S.s = 1;
      S.thr = 1;
      S.simI = E.run[0]?.Il ?? null;
      S.simPhase = E.run[0]?.phase ?? '';
    } else if (mode === 'day') {
      S.sim = null;
      S.simI = null;
      S.simPhase = '';
      S.f = fNet;
      S.thr = 1;
      S.s = E.day ? E.day.s : 1;
    } else if (mode === 'bench') {
      S.sim = null;
      S.simI = null;
      S.simPhase = '';
      S.f = fNet;
      S.thr = 1;
      S.s = S.benchS ?? (E.day ? E.day.s : 1);
      S.benchS = S.s;
    } else {
      S.sim = null;
      S.simI = null;
      S.simPhase = '';
      S.thr = D.start === 'inv' ? 1 : R.throttle;
      S.f = E.night ? E.night.f : fNet;
      S.s = E.night ? E.night.s : 1;
    }
    $('benchRow').hidden = mode !== 'bench';
    $('benchS').value = S.s.toFixed(3);
    if (!quiet) markFlash();
    drawAll(true);
  }

  // 1.28.0 見返り：相談料（電動機の値段）・評判で入れ替わる工場の数・需給調整契約
  function drawReward() {
    const el = ov.querySelector('[data-gc="reward"]');
    if (!el) return;
    const r = Gm.machRewardPreview(grid, askId, S.E);
    if (!r) return (el.textContent = '');
    const parts = [`相談料 ${fmtYen(r.fee)}（電動機の値段）`, `評判で 1 年以内に入れ替わる工場 ${r.spread} か所`];
    if (r.drOpen) parts.push(r.drAdd > 1e-9 ? `需給調整契約の調整できる分 +${Math.round(r.drAdd * 100)}%（工場の需要の）` : '需給調整契約の調整できる分は上限（30%）');
    el.innerHTML = `<b>見返り</b>：${parts.join('・')}`;
  }

  function reEval() {
    S.E = Gm.evaluateMach(D, fNet, era);
    drawReward();
    S.sim = null;
    S.trace = [];
    setMode(S.mode === 'start' ? 'day' : S.mode, true);
    drawDesign();
    drawResult();
    v3?.rebuild(false);
  }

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
  bindConsultBadge($c('badge'), ov);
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
    if (S.E.day) {
      S.benchS = S.E.day.s;
      S.s = S.benchS;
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

  let last = performance.now();
  state.onVis = () => {
    if (!document.hidden) last = performance.now();
  };
  document.addEventListener('visibilitychange', state.onVis);
  const prevClose = state.onClose;
  state.onClose = () => {
    clearTimeout(toastTimer);
    v3?.dispose();
    prevClose?.();
  };

  function frame(now) {
    if (activeSheet !== state || !ov.isConnected) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!document.hidden) {
      const sm = S.sim;
      if (sm && sm.data.length) {
        const ts = (now - sm.t0) / 1000 / 8;
        while (sm.i < sm.data.length - 1 && sm.data[sm.i + 1].t <= ts) {
          sm.i++;
          S.trace.push(sm.data[sm.i]);
        }
        const p = sm.data[sm.i];
        if (p) {
          S.s = p.s;
          S.f = p.f;
          S.kY = p.phase === 'Y' ? 1 / 3 : 1;
          S.simI = p.Il;
          S.simPhase = p.phase;
        }
        if (sm.i >= sm.data.length - 1) {
          S.sim = null;
          S.simI = null;
          S.simPhase = '';
          S.kY = 1;
          if (S.E.day) {
            S.s = S.E.day.s;
            S.f = fNet;
          }
          markFlash();
          drawAll(true);
        }
      }
      const pp = D.P / 2;
      const we = 2 * Math.PI * 1.2 * (S.f / 50);
      ang.e += we * dt;
      ang.rotor += (we / pp) * (1 - S.s) * dt;
      const animDue = now - S.lastAnimDraw >= 33;
      if (animDue) S.lastAnimDraw = now;
      drawTop(animDue);
      if (S.tab === 'anim' && animDue) drawAnim();
      else if (S.tab === 'eq') drawEq();
      else if (S.tab === 'curve' && S.sim) drawCurve();
      v3?.render(now);
    }
    state.raf = requestAnimationFrame(frame);
  }

  setMode('day', true);
  markFlash();
  drawDesign();
  drawResult();
  drawReward();
  drawAll(true);
  state.raf = requestAnimationFrame(frame);
}
