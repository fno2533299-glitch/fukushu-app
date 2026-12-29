// 1.70.0 ビルのエレベーターの相談の画面。湯の相談（gridhotui.js）の形を流用する
// 上の絵：かごとおもり、電気の流れ（電動機になる・発電機になる）。下の絵：dq 座標の電流、または磁束と電圧のベクトル図
import * as Gm from './grid.js';
import { info } from './help.js';
import { attachOverlay, bindConsultBadge, closeMotorSheet, consultChecksHtml, isActiveSheet, liftModelsTableHtml, syncConsultBadge } from './gridmach.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (v, n = 0) => v.toLocaleString('ja-JP', { minimumFractionDigits: n, maximumFractionDigits: n });
const fmtYen = (v) => `${num(Math.round(v))} 円`;
const man = (v) => `${num(Math.round(v / 1e4))} 万円`;
// L_d などを添え字にする（HTML／SVG）
const sub = (s) => s.replace(/([Liv])_([dq])/g, '$1<sub>$2</sub>');
const subT = (s) => s.replace(/([Liv])_([dq])/g, '$1<tspan dy="2.5" font-size="8">$2</tspan><tspan dy="-2.5">​</tspan>');
const EL = '#f2c230', HOT = '#ff7a55', MAG = '#ff8a70', REL = '#6fc3ff', CUR = '#ffd84d', VOL = '#8ee08e';
const T = (x, y, s, a = 'middle', c = 'cemut', col = '') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${a}" class="${c}"${col ? ` style="fill:${col}"` : ''}>${subT(s)}</text>`;
function arrow(x1, y1, x2, y2, w, col, tau = null) {
  const L = Math.hypot(x2 - x1, y2 - y1);
  if (L < 1.5) return '';
  const ux = (x2 - x1) / L, uy = (y2 - y1) / L, hd = Math.min(L * 0.6, 7 + w * 0.5), hw = w / 2 + 3.5;
  const bx = x2 - ux * hd, by = y2 - uy * hd, f = (v) => v.toFixed(1);
  return `<path d="M${f(x1)} ${f(y1)}L${f(bx + ux)} ${f(by + uy)}" stroke="${col}" stroke-width="${f(w)}"/><path d="M${f(x2)} ${f(y2)}L${f(bx - uy * hw)} ${f(by + ux * hw)}L${f(bx + uy * hw)} ${f(by - ux * hw)}z" fill="${col}"/>${tau == null ? '' : `<path d="M${f(x1)} ${f(y1)}L${f(bx)} ${f(by)}" stroke="#fff" stroke-opacity=".75" stroke-width="1.6" stroke-dasharray="4 6" stroke-dashoffset="${f(-((tau * 22) % 10))}"/>`}`;
}
// かごとおもり・電気の流れ（340 × 212）。n＝乗っている人数（15 人で満員）、dir＝1 上り・−1 下り
export function liftRideSvg(E, n, dir, tau = 0) {
  const x = n / 15, r = Gm.liftRide(E.d, x, dir), C = Gm.LIFT_CW[E.d.cw];
  let s = '<rect width="340" height="212" fill="#262b36"/><rect x="18" y="6" width="112" height="184" fill="#1b1f28" stroke="#5a6272"/>';
  const p = (tau % 6) / 5, q = Math.min(1, p), pos = dir > 0 ? q : 1 - q; // 0＝下、1＝上
  const yc = 152 - 82 * pos, yw = C.kg ? 70 + 82 * pos : 0;
  const a = (dir > 0 ? 1 : -1) * q * 14, spin = (cx, cy, rr, k) => `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="#5a6675" stroke="#c9cfdb" stroke-width="1.6"/>${[0, 1, 2].map((i) => `<path d="M${cx} ${cy}l${((rr - 2) * Math.cos(a * k + i * 2.094)).toFixed(1)} ${((rr - 2) * Math.sin(a * k + i * 2.094)).toFixed(1)}" stroke="#dfe4ea" stroke-width="1.6"/>`).join('')}`;
  const rope = (x1, y1, x2, y2) => `<path d="M${x1} ${y1}L${x2} ${y2.toFixed(1)}" stroke="#c9cfdb" stroke-width="1.6"/>`;
  s += rope(47, 8, 47, yc - 8) + rope(65, 28, 65, yc - 8) + spin(56, +(yc - 8).toFixed(1), 9, 0.6);
  s += `<rect x="34" y="${(yc + 1).toFixed(1)}" width="44" height="36" rx="3" fill="#dfe6ec" stroke="#8b95a5"/><path d="M56 ${(yc + 3).toFixed(1)}v32" stroke="#8b95a5"/>`;
  s += Array.from({ length: n }, (_, i) => `<circle cx="${39 + (i % 5) * 8.5}" cy="${(yc + 31 - Math.floor(i / 5) * 10).toFixed(1)}" r="3.1" fill="#4a7bd0"/>`).join('');
  if (C.kg) {
    const hw = C.kg > Gm.LIFT_CAGE ? 34 : 25;
    s += rope(91, 28, 91, yw - 8) + rope(109, 8, 109, yw - 8) + spin(100, +(yw - 8).toFixed(1), 9, -0.6);
    s += `<rect x="90" y="${(yw + 1).toFixed(1)}" width="20" height="${hw}" fill="#8a7a62" stroke="#c9b48c"/><path d="M90 ${(yw + 1 + hw / 2).toFixed(1)}h20" stroke="#c9b48c"/>`;
  }
  s += spin(78, 28, 13, 1) + T(56, 203, `${num(Gm.LIFT_CAGE + Gm.LIFT_M * x)} kg`) + T(103, 203, C.kg ? `${num(C.kg)} kg` : 'なし');
  // 電気の流れ
  const box = (bx, by, w, t, col = '#3a4250') => `<rect x="${bx}" y="${by}" width="${w}" height="30" rx="5" fill="${col}" stroke="#8b95a5"/><text x="${bx + w / 2}" y="${by + 19}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${t}</text>`;
  const w = (v) => Math.max(2, Math.min(16, 2 + Math.abs(v) * 0.55));
  const mot = r.pm + r.loss >= 0, el = Math.abs(r.pm + r.loss), kw = (v) => `${num(Math.abs(v), 1)} kW`;
  s += box(148, 13, 84, mot ? '電動機' : '発電機になる', mot ? '#3a4250' : '#2f6b46') + box(148, 88, 84, 'インバータ') + box(148, 163, 84, '電源');
  s += mot ? arrow(190, 86, 190, 45, w(el), EL, tau) : arrow(190, 45, 190, 86, w(el), EL, tau);
  s += T(204, 69, kw(el), 'start', 'cemut', '#fff');
  if (mot) s += arrow(190, 161, 190, 120, w(r.kw), EL, tau) + T(204, 144, `電源から ${kw(r.kw)}`, 'start', 'cemut', '#fff');
  else if (E.d.brake === 'gen') s += arrow(190, 120, 190, 161, w(r.kw), VOL, tau) + T(204, 144, `電源へ返す ${kw(r.kw)}`, 'start', 'cemut', '#fff');
  else s += T(204, 144, '電源から 0 kW', 'start', 'cemut', '#fff') + arrow(234, 103, 266, 103, w(r.heat), HOT, tau);
  if (E.d.brake === 'res') s += `<path d="M268 103h4l3 -7 6 14 6 -14 6 14 6 -14 3 7h4" fill="none" stroke="${!mot ? HOT : '#8b95a5'}" stroke-width="2.6"/>${T(287, 124, !mot ? `熱 ${kw(r.heat)}` : '抵抗')}`;
  s += T(240, 24, `重さの差 ${r.dm > 0 ? '＋' : r.dm < 0 ? '−' : ''}${num(Math.abs(r.dm))} kg`, 'start') + T(240, 38, `仕事率 ${r.load < -1e-9 ? '−' : ''}${kw(r.load)}`, 'start');
  return s;
}
// dq 座標の電流（340 × 216）。黄＝電流、白い曲線＝要るトルクを出せる組、橙の円＝電流の上限、緑の曲線＝電圧の上限
export function liftDqSvg(E) {
  const { c, q } = E, k = E.d.cap / Gm.LIFT_REF, OX = 218, OY = 190, sc = 1.95 / k;
  const P = (id, iq) => [OX + id * sc, OY - iq * sc], f = (v) => v.toFixed(1);
  let s = '<rect width="340" height="216" fill="#262b36"/><clipPath id="gliftclip"><rect x="8" y="8" width="324" height="184"/></clipPath>';
  s += `<path d="M10 ${OY}H326M${OX} 206V12" stroke="#7d8799"/>` + T(326, OY + 14, 'i_d', 'end') + T(OX + 6, 20, 'i_q', 'start');
  const line = (pts, col, dash = '') => `<path d="${pts.map(([a, b], i) => `${i ? 'L' : 'M'}${f(a)} ${f(b)}`).join('')}" fill="none" stroke="${col}" stroke-width="1.8"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  const lim = [], tq = [], vt = [];
  for (let b = -20; b <= 90; b += 2) lim.push(P(-c.imax * Math.sin((b * Math.PI) / 180), c.imax * Math.cos((b * Math.PI) / 180)));
  for (let iq = 10; iq <= 95; iq += 1) { // i_q から i_d：T ＝ p·i_q{ψ ＋ (L_d − L_q)·i_d}
    const Iq = iq * k, dl = c.ld - c.lq;
    if (Math.abs(dl) > 1e-9) tq.push(P((E.T / Gm.LIFT_P / Iq - c.psi) / dl, Iq));
  }
  if (!tq.length) tq.push(P(-110 * k, E.T / Gm.LIFT_P / c.psi), P(50 * k, E.T / Gm.LIFT_P / c.psi));
  for (let id = -108; id <= 55; id += 3) { // 電圧の上限：その i_d で V ＝ 上限になる i_q
    const V = (iq) => Math.hypot(c.r * id * k - Gm.LIFT_W * c.lq * iq, c.r * iq + Gm.LIFT_W * (c.psi + c.ld * id * k));
    if (V(0) > Gm.LIFT_VMAX) continue;
    let lo = 0, hi = 400 * k;
    for (let i = 0; i < 30; i++) V((lo + hi) / 2) > Gm.LIFT_VMAX ? (hi = (lo + hi) / 2) : (lo = (lo + hi) / 2);
    vt.push(P(id * k, lo));
  }
  s += `<g clip-path="url(#gliftclip)">${line(lim, '#ff9d4d', '5 3')}${line(vt, VOL, '2 3')}${line(tq, '#fff')}</g>`;
  const [px, py] = P(q.id, q.iq);
  s += `<path d="M${f(px)} ${f(py)}V${OY}M${f(px)} ${f(py)}H${OX}" stroke="#98a3b3" stroke-dasharray="3 3"/>` + arrow(OX, OY, px, py, 3, CUR);
  if (E.d.beta > 2) {
    const b = (E.d.beta * Math.PI) / 180;
    s += `<path d="M${OX} ${OY - 40}A40 40 0 0 0 ${f(OX - 40 * Math.sin(b))} ${f(OY - 40 * Math.cos(b))}" fill="none" stroke="#fff" stroke-width="1.4"/>` + T(OX - 52 * Math.sin(b / 2) - 2, OY - 50 * Math.cos(b / 2), 'β', 'middle', 'cemut', '#fff');
  }
  s += T(q.id < -4 ? px : OX - 4, OY + 14, `${num(q.id, 0)} A`, 'middle', 'cemut', CUR) + T(OX + 5, py + 15, `${num(q.iq, 0)} A`, 'start', 'cemut', CUR);
  s += T(12, 20, `I ＝ ${num(q.I, 1)} A`, 'start', 'cemut', CUR) + T(326, 150, '白：同じトルク', 'end', 'cemut', '#fff') + T(326, 164, '橙：電流の上限', 'end', 'cemut', '#ff9d4d') + T(326, 178, '緑：電圧の上限', 'end', 'cemut', VOL);
  return s;
}
// 磁束と電圧のベクトル図（340 × 216）
export function liftVecSvg(E) {
  const { c, q } = E, OX = 178, OY = 190, sf = 150, sv = 0.72, f = (v) => v.toFixed(1);
  let s = '<rect width="340" height="216" fill="#262b36"/>';
  s += `<path d="M10 ${OY}H326M${OX} 206V12" stroke="#7d8799"/>` + T(326, OY + 14, 'd 軸', 'end') + T(OX + 6, 20, 'q 軸', 'start');
  const F = (d, y) => [OX + d * sf, OY - y * sf], V = (d, y) => [OX + d * sv, OY - y * sv];
  const [mx, my] = F(c.psi, 0), [ax, ay] = F(q.fd, 0), [fx, fy] = F(q.fd, q.fq);
  const e = [-Gm.LIFT_W * q.fq, Gm.LIFT_W * q.fd], [ex, ey] = V(...e), [vx, vy] = V(q.vd, q.vq);
  s += arrow(OX, OY + 3, mx, my + 3, 2.4, MAG) + arrow(mx, my - 3, ax, ay - 3, 2.4, CUR) + arrow(ax, ay, fx, fy, 2.4, CUR) + arrow(OX, OY, fx, fy, 3.2, REL);
  s += arrow(OX, OY, ex, ey, 2.2, '#b7e8b7') + arrow(ex, ey, vx, vy, 1.2, '#ff9d4d') + arrow(OX, OY, vx, vy, 3.2, VOL);
  s += T(mx, OY + 16, 'ψ', 'middle', 'cemut', MAG) + (q.id < -3 ? T(ax - 5, OY - 9, 'L_d i_d', 'end', 'cemut', CUR) : '') + T(ax + 5, (ay + fy) / 2, 'L_q i_q', 'start', 'cemut', CUR) + T(fx + 4, fy - 4, `磁束 ${num(Math.hypot(q.fd, q.fq), 2)} Wb`, 'middle', 'cemut', REL);
  s += T(Math.max(12, vx - 40), vy - 8, `電圧 ${num(q.V)} V`, 'start', 'cemut', VOL) + T(12, 206, '橙：抵抗の電圧 r i', 'start', 'cemut', '#ff9d4d') + T(12, 20, '電圧は磁束より 90° 進む', 'start');
  return s;
}
// トルクの内訳の帯（340 × 34）
export function liftTorqueSvg(E) {
  const { q } = E, X0 = 6, W = 328, a = (W * q.mag) / q.T;
  return `<rect x="${X0}" y="4" width="${a.toFixed(1)}" height="14" fill="${MAG}"/><rect x="${(X0 + a).toFixed(1)}" y="4" width="${(W - a).toFixed(1)}" height="14" fill="${REL}"/><text x="${X0}" y="31" class="mut">磁石のトルク ${num(q.mag)} N·m</text><text x="${X0 + W}" y="31" text-anchor="end" class="mut">リラクタンストルク ${num(q.rel)} N·m</text>`;
}

// askId がないときは、試すだけ（納めない・残さない）
export function openLiftConsultSheet({ grid, askId = null, unitButtonsHtml = '', onGoUnit = null, onSave = null, onDeliver = null, onAuto = null, onClose = null } = {}) {
  const ask = askId ? (grid?.mach?.asks || []).find((a) => a.id === askId) : null;
  if (askId && !ask) return;
  closeMotorSheet();
  const townName = ask ? Gm.nodeOf(grid, ask.town)?.name || ask.town : '';
  let D = Gm.normalizeLiftDesign(Gm.LIFT_STD_DESIGN);
  const S = { E: Gm.evaluateLift(D), tau: 0, last: 0, n: 3, dir: 1, view: 'i' };
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) S.tau = 2.5;
  const ov = document.createElement('div');
  ov.className = 'goverlay gmach gconsult gcellc gliftc';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', ask ? `${townName}のビルの相談` : 'エレベーターの設計を試す');
  ov.innerHTML = `<div class="gm-wrap">
    <header class="gm-head">
      <button class="back gm-back" type="button" data-gmclose>‹ 戻る</button>
      <div class="gm-title"><b>${ask ? `相談：${esc(townName)}のビルから（エレベーター）` : 'エレベーターの設計を試す'}${info('lift')}</b><small>おもり・電動機・電流の進み角を決める</small></div>
    </header>
    <div class="gm-top gce-top">
      <div class="gm-topr">
        <div class="gm-vals" data-ce="vals" aria-live="polite"></div>
        <div class="gc-topacts"><button type="button" class="gc-badge" data-ce="badge"></button></div>
      </div>
    </div>
    <div class="gm-body gc-body">
      <section class="gc-card gc-ask">
        ${ask ? `<p class="spread gc-askhead"><b>${esc(townName)}のビルから</b><small class="gc-nowrap">${esc(Gm.LIFT_TRIGGERS[ask.trigger] || Gm.LIFT_TRIGGERS.app)} ・ あと ${Math.max(1, Math.ceil((ask.until - grid.t) / 24))} 日</small></p>` : ''}
        <p class="small gc-lead">${num(Gm.LIFT_M)} kg（15 人）乗れて、毎分 105 m で動くエレベーターを付けたい</p>
        <ul class="gc-req">
          <li>かご ${num(Gm.LIFT_CAGE)} kg、速さ ${Gm.LIFT_V} m/s。綱車は半径 ${Gm.LIFT_R} m で、2 本がけのロープを毎分 ${num(Gm.LIFT_RPM)} 回転で動かす</li>
          <li>電源は三相 200 V。受電設備の空きは ${Gm.LIFT_KVA} kW</li>
          <li>1 日に ${num(Gm.LIFT_TRIPS)} 回動き、たいていは 0〜6 人しか乗っていない</li>
        </ul>
        ${ask ? '<p class="gm-note gc-reward" data-ce="reward"></p>' : '<p class="gm-note">設計を試すだけの画面。納めるのは、現代になって町のビルから相談が届いてから。</p>'}
      </section>
      <section class="gc-card"><div data-ce="design"></div></section>
      <section class="gm-pane">
        <p class="gm-lbl">動かして見る（黄＝電気の流れ）</p>
        <svg class="gm-svg" data-ce="sec" viewBox="0 0 340 212" role="img" aria-label="かごとおもりと電気の流れ"></svg>
        <label class="gc-row"><span class="gc-lbl" data-ce="nlbl"></span><input type="range" min="0" max="15" step="1" value="${S.n}" data-ce="n" aria-label="乗っている人数"></label>
        <div class="gm-seg gc-seg" data-ce="dir"><button type="button" data-dir="1">上り</button><button type="button" data-dir="-1">下り</button></div>
      </section>
      <section class="gm-pane" data-ce="dqpane">
        <p class="gm-lbl">満員で上がるときの電動機の中（磁石の向きが d 軸）</p>
        <div class="gm-seg gc-seg" data-ce="view"><button type="button" data-view="i">電流</button><button type="button" data-view="v">磁束と電圧</button></div>
        <svg class="gm-svg" data-ce="dq" viewBox="0 0 340 216" role="img" aria-label="dq 座標のベクトル図"></svg>
        <svg class="gm-svg" data-ce="tq" viewBox="0 0 340 36" role="img" aria-label="トルクの内訳"></svg>
      </section>
      <section class="gc-card"><div data-ce="result"></div></section>
      <h3 class="gc-h">エレベーターの型番</h3>
      <div data-ce="models"></div>
      ${unitButtonsHtml ? `<div class="gm-units">${unitButtonsHtml}</div>` : ''}
      <p class="gm-note">1998 年に、三菱電機が永久磁石式の歯車なしの巻上機を昇降路の中に置いた、機械室のいらないエレベーターを発売した。2002 年には、運転で生まれる電気を電池にためて使い、消費電力を 20% 以上減らす仕組みも出した（三菱電機技報 1998・2002）。</p>
    </div>
    <div class="gc-toast" data-ce="toast" hidden role="status"></div>
  </div>`;
  const state = attachOverlay(ov, onClose);
  const $ = (n) => ov.querySelector(`[data-ce="${n}"]`);
  let toastTimer = 0;
  const toast = (msg) => {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 2200);
  };
  const seg = (key, label, opts) => `<div class="gc-row"><span class="gc-lbl">${label}</span><div class="gc-segbox"><div class="gm-seg gc-seg" data-cekey="${key}">${opts.map(([v, t]) => `<button type="button" data-cev="${v}" class="${String(D[key]) === String(v) ? 'on' : ''}">${esc(t)}</button>`).join('')}</div></div></div>`;
  const betaTxt = () => `電流の進み角 β：<b>${D.beta}°</b>${D.beta === 0 ? sub('（i_d ＝ 0 制御）') : ''}`;

  function drawDesign() {
    const hint = (o) => `<p class="gc-hint"><b>${esc(o.name)}：</b>${sub(esc(o.text))}</p>`;
    $('design').innerHTML = `${seg('cw', 'つり合いおもり', Object.entries(Gm.LIFT_CW).map(([k, v]) => [k, v.name]))}${hint(Gm.LIFT_CW[D.cw])}
      ${seg('motor', '電動機', Object.entries(Gm.LIFT_MOTOR).map(([k, v]) => [k, v.short]))}${hint(Gm.LIFT_MOTOR[D.motor])}
      ${seg('cap', '電動機の出力 kW', Gm.LIFT_CAPS.map((v) => [v, String(v)]))}
      ${D.motor === 'im' ? '' : `<label class="gc-row"><span class="gc-lbl" data-ce="blbl">${betaTxt()}</span><input type="range" min="0" max="${Gm.LIFT_BETA_MAX}" step="1" value="${D.beta}" data-ce="beta" aria-label="電流の進み角 β"></label>
      <p class="gc-hint">${sub('β：電流を q 軸から i_d の負の向きへ傾ける角。i_d ＝ −I sinβ、i_q ＝ I cosβ')}</p>`}
      ${seg('brake', '発電機になったときの電気', Object.entries(Gm.LIFT_BRAKE).map(([k, v]) => [k, v.name]))}${hint(Gm.LIFT_BRAKE[D.brake])}
      <p class="gc-hint"><b>考えどころ：</b>${sub(esc(Gm.LIFT_THINK))}</p>`;
    $('design').querySelectorAll('[data-cekey] button').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.closest('[data-cekey]').dataset.cekey;
        D = Gm.normalizeLiftDesign({ ...D, [k]: b.dataset.cev });
        reEval();
      }),
    );
    $('beta')?.addEventListener('input', (e) => {
      D = Gm.normalizeLiftDesign({ ...D, beta: e.target.value });
      $('blbl').innerHTML = betaTxt();
      S.E = Gm.evaluateLift(D);
      drawResult();
      drawDq();
      draw();
    });
  }
  function drawResult() {
    const E = S.E, q = E.q;
    syncConsultBadge($('badge'), E);
    $('vals').innerHTML = `<p><span>要る出力</span><b>${num(E.need, 1)} kW</b></p><p><span>${q ? '電流' : '電気'}</span><b>${q ? `${num(q.I, 1)} A` : `${num(E.day, 1)} kWh/日`}</b></p><p><span>15 年</span><b>${man(E.cost15)}</b></p>`;
    $('result').innerHTML = `<p class="gc-verdict ${E.pass ? 'ok' : 'ng'}">${E.pass ? '条件をすべて満たした' : '満たしていない条件がある'}</p>
      ${consultChecksHtml(E.checks)}
      <p class="gc-kv gc-formula">P ＝ ${esc(E.formula)}</p>
      <p class="gc-kv">T ＝ P ÷ ω ＝ ${num(E.need * 1000)} ÷ ${Gm.LIFT_WM} ＝ <b>${num(E.T)} N·m</b></p>
      ${q ? `<p class="gc-kv">${sub('T ＝ p{ψ i_q ＋ (L_d − L_q) i_d i_q}')} ＝ ${num(q.mag)} ＋ ${num(q.rel)} ＝ <b>${num(q.T)} N·m</b></p>
      <p class="gc-kv">p ＝ ${Gm.LIFT_P}、ψ ＝ ${E.c.psi} Wb、L<sub>d</sub> ＝ ${num(E.c.ld * 1000, 1)} mH、L<sub>q</sub> ＝ ${num(E.c.lq * 1000, 1)} mH、r ＝ ${num(E.c.r, 3)} Ω</p>
      <p class="gc-kv">銅損 r I² ＝ ${num(E.c.r, 3)} × ${num(q.I, 1)}² ＝ <b>${num(q.cu / 1000, 2)} kW</b></p>` : ''}
      <p class="gc-kv">1 日の電気：使う ${num(E.used, 1)} ＋ 制御盤と灯り ${num(E.idle, 1)}${E.back > 0.05 ? ` − 返す ${num(E.back, 1)}` : ''} ＝ <b>${num(E.day, 1)} kWh</b>${E.heat > 0.05 ? `（熱にして捨てる ${num(E.heat, 1)} kWh）` : ''}</p>
      <p class="gc-kv gc-kvrow"><span>設備費 <b>${man(E.cost)}</b></span><span class="gc-nowrap">電気代 <b>${num(E.yenYear / 1e4, 1)} 万円</b>／年</span></p>
      <p class="gc-kv">15 年の費用（設備費＋電気代）<b>${man(E.cost15)}</b></p>
      ${ask ? `<div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-cesave>型番として残す</button>
        <button type="button" class="btn primary" data-cedeliver ${E.pass ? '' : 'disabled'}>この設計で納める</button>
      </div>
      <div class="gm-row2 gc-acts">
        <button type="button" class="btn" data-ceauto>おまかせ（標準の歯車つき）</button>
        <button type="button" class="btn" data-ceclose>あとで</button>
      </div>` : ''}`;
    ov.querySelectorAll('[data-chk]').forEach((b) => b.addEventListener('click', () => $(['amp', 'volt'].includes(b.dataset.chk) ? 'dqpane' : 'design')?.scrollIntoView({ behavior: 'smooth', block: 'start' })));
    if (!ask) return;
    $('reward').innerHTML = `<b>見返り</b>：相談料 ${fmtYen(Gm.liftFee(E))}（設備費と同じ）・町の信用`;
    ov.querySelector('[data-cesave]').onclick = async () => {
      const res = onSave ? await onSave(D) : Gm.saveLiftModel(grid, D);
      if (!res?.ok) return toast(res?.why || '保存できなかった');
      toast(`${res.model.id} を型番として残した`);
      drawModels();
    };
    ov.querySelector('[data-cedeliver]').onclick = async () => {
      if (!E.pass || !onDeliver) return;
      const res = await onDeliver(askId, D);
      if (!res?.ok) return toast(res?.why || '納められなかった');
      closeMotorSheet();
    };
    ov.querySelector('[data-ceauto]').onclick = async () => {
      if (onAuto) await onAuto(askId);
      closeMotorSheet();
    };
    ov.querySelector('[data-ceclose]').onclick = closeMotorSheet;
  }
  function drawModels() {
    $('models').innerHTML = liftModelsTableHtml(grid, { interactive: true });
    $('models').querySelectorAll('[data-elload]').forEach((row) =>
      row.addEventListener('click', () => {
        const m = (grid?.mach?.models || []).find((x) => x.id === row.dataset.elload);
        if (!m?.d) return;
        D = Gm.normalizeLiftDesign(m.d);
        reEval();
        toast(`${m.id} を呼び出した`);
      }),
    );
  }
  function drawDq() {
    $('dqpane').hidden = !S.E.q;
    if (!S.E.q) return;
    $('dq').innerHTML = S.view === 'i' ? liftDqSvg(S.E) : liftVecSvg(S.E);
    $('tq').innerHTML = liftTorqueSvg(S.E);
    $('view').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.view === S.view));
  }
  function draw() {
    $('sec').innerHTML = liftRideSvg(S.E, S.n, S.dir, S.tau);
    $('nlbl').textContent = `乗っている人：${S.n} 人（${num((Gm.LIFT_M * S.n) / 15)} kg）`;
    $('dir').querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.dir) === S.dir));
  }
  function reEval() {
    S.E = Gm.evaluateLift(D);
    drawDesign();
    drawResult();
    drawDq();
    draw();
  }
  function frame(ts) {
    if (!isActiveSheet(state) || !ov.isConnected) return;
    if (!document.hidden) {
      S.tau += S.last ? Math.min(0.1, (ts - S.last) / 1000) : 0;
      S.last = ts;
      draw();
    }
    state.raf = requestAnimationFrame(frame);
  }
  $('n').addEventListener('input', (e) => ((S.n = Number(e.target.value)), draw()));
  $('dir').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => ((S.dir = Number(b.dataset.dir)), still || (S.tau = 0), draw())));
  $('view').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => ((S.view = b.dataset.view), drawDq())));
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
