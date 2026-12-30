// 1.56.0 蓄電池の画面：建てる画面の説明、発電所の詳細、需給パネルの節とグラフの帯、1 年のリザルト
// 1.76.0 電池の種類（リチウムイオン・NAS・レドックスフロー）を選ぶカードとしくみの図、電池の取り替え・タンクの追加
import * as Gm from './grid.js';
import { bessInertia } from './gridinertiaui.js';
import { info } from './help.js';

const kw = (v) => Gm.fmtKw(v);
const mwh = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)} GWh` : v >= 1e5 ? `${Math.round(v / 1000).toLocaleString('ja-JP')} MWh` : `${(v / 1000).toFixed(1).replace(/\.0$/, '')} MWh`);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const p0 = (x) => `${Math.round(x * 100)}%`;
const hrs = (h) => (h >= 9.95 ? `${Math.round(h)}` : h.toFixed(1).replace(/\.0$/, ''));

// ---- グラフの帯：記録 h の 11 番目＝蓄電池（正＝放電、負＝充電）、12 番目＝残りの割合 ----
const base = (h) => h[3] + h[4] + h[5] + (h[7] || 0) + (h[8] || 0);
export const hBat = (h) => Math.max(0, h[10] || 0);
const hatch = (id) => `<defs><pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="5" height="5" fill="var(--gbat)" opacity=".28"/><rect width="2" height="5" fill="var(--gbat)"/></pattern></defs>`;
// 放電＝発電の上に積む（上向き）、充電＝発電のうち電池に入った分を、上から斜線で（下向き）
export function batBands(hs, area, id) {
  if (!hs.some((h) => h[10])) return '';
  return `${hatch(id)}<path d="${area((h) => base(h) - Math.max(0, -(h[10] || 0)), base)}" fill="url(#${id})"/><path d="${area(base, (h) => base(h) + hBat(h))}" fill="var(--gbat)" opacity=".9"/>`;
}
export const batLegend = (hs) => (!hs.some((h) => h[10] != null) ? '' : `${hs.some((h) => h[10] > 0) ? '<span><i class="gl-bat"></i>蓄電池から</span>' : ''}${hs.some((h) => h[10] < 0) ? '<span><i class="gl-batin"></i>蓄電池へ</span>' : ''}`);

// ---- 充電（下）・放電（上）と、残りの線 ----
function flowSvg(hs) {
  const l = hs.filter((h) => h[10] != null).slice(-72);
  if (l.length < 3) return '';
  const W = 340, H = 112, T = 8, B = 92, M = (T + B) / 2, half = (B - T) / 2;
  const mx = Math.max(1, ...l.map((h) => Math.abs(h[10])));
  const X = (i) => (i / l.length) * W, w = W / l.length;
  const bars = l.map((h, i) => (Math.abs(h[10]) < 1e-6 ? '' : `<rect x="${X(i).toFixed(1)}" y="${(h[10] > 0 ? M - (h[10] / mx) * half : M).toFixed(1)}" width="${Math.max(0.6, w - 0.5).toFixed(2)}" height="${((Math.abs(h[10]) / mx) * half).toFixed(1)}" fill="${h[10] > 0 ? 'var(--gbat)' : 'url(#gbatf)'}"/>`)).join('');
  const st = `M${l.map((h, i) => `${(X(i) + w).toFixed(1)},${(B - (h[11] || 0) * (B - T)).toFixed(1)}`).join(' L')}`;
  const days = l.map((h, i) => (h[0] % 24 === 0 ? `<line x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="${T}" y2="${B}" stroke="var(--line)"/>` : '') + (h[0] % 24 === 12 ? `<text x="${X(i).toFixed(1)}" y="${H - 5}" text-anchor="middle">12時</text>` : '')).join('');
  return `<svg class="gchart gvday gbatday" viewBox="0 0 ${W} ${H}" role="img" aria-label="蓄電池の充電と放電、残り">${hatch('gbatf')}${days}<line x1="0" x2="${W}" y1="${M}" y2="${M}" stroke="var(--muted)" stroke-width="1"/>${bars}<path d="${st}" fill="none" stroke="var(--text)" stroke-width="1.6"/></svg>
    <p class="legend"><span><i class="gl-bat"></i>放電（上）</span><span><i class="gl-batin"></i>充電（下）</span><span><i class="gl-dem"></i>残り（下端 0%・上端 100%）</span><span>縦線＝0時 ・ 帯の端 ${kw(mx)}</span></p>`;
}

// きのうまでの 7 日の、1 日に抑えた量
const cutDay = (g) => {
  const l = (g.econDays || []).slice(-7);
  return l.length ? l.reduce((a, d) => a + (d.curtail || 0), 0) / l.length : g.econCur?.curtail || 0;
};
// ---- 1.76.0 電池の種類：1 行の説明・史実・しくみの図 ----
export const BESS_LINE = {
  li: 'リチウムイオンが、正極と負極の間を行き来して充電と放電をする。電池の中の損失が少なく、小さな場所に多くためられる。くり返し使うと、容量が少しずつ減る',
  nas: '負極にナトリウム、正極に硫黄を使い、間をセラミックス（ベータアルミナ）で仕切る。どちらも溶けた状態で使うので、止まっている間も約 300 ℃ に保つ。その保温にも電気を使う',
  rf: 'バナジウムを溶かした液をポンプで回し、セルの中でイオンの価数を変えて充電と放電をする。常温で動く。出力はセル、ためる量はタンクの大きさで決まるので、建てたあとでもタンクを足せる',
};
const BESS_FACT = { li: '東北電力の南相馬変電所（4 万 kW・4 万 kWh）', nas: '九州電力の豊前蓄電池変電所（5 万 kW・30 万 kWh、2016 年）', rf: '北海道電力の南早来変電所（1.5 万 kW・6 万 kWh、2015 年）' };
const T = (x, y, s, a = 'middle') => `<text x="${x}" y="${y}" text-anchor="${a}" class="ggeot">${s}</text>`;
const PIC = {
  li: () => `<rect x="60" y="22" width="52" height="74" rx="4" class="gbk-a"/><rect x="218" y="22" width="52" height="74" rx="4" class="gbk-b"/><path d="M165 18V100" class="gbk-sep"/>${[34, 50, 66, 82].map((y, i) => `<circle cx="${130 + ((i * 23) % 70)}" cy="${y}" r="6" class="gbk-ion"/>`).join('')}
    <path d="M124 108H206M200 104l6 4-6 4" class="gbk-ar"/>${T(86, 62, '負極')}${T(244, 62, '正極')}${T(86, 14, '炭素')}${T(244, 14, 'リチウムの酸化物')}${T(165, 12, 'セパレータ')}${T(165, 124, '放電：リチウムイオンが正極へ')}`,
  nas: () => `<rect x="82" y="16" width="166" height="88" rx="8" class="gbk-hot"/><rect x="98" y="26" width="134" height="70" rx="5" class="gbk-b"/><rect x="136" y="26" width="58" height="62" rx="5" class="gbk-sep2"/><rect x="142" y="26" width="46" height="56" rx="4" class="gbk-a"/>
    ${T(165, 58, 'Na')}${T(117, 58, 'S')}${T(213, 58, 'S')}${T(4, 40, '断熱容器', 'start')}${T(4, 53, '約 300 ℃', 'start')}<path d="M54 44H82" class="gbk-ld"/>${T(326, 40, 'ベータ', 'end')}${T(326, 53, 'アルミナ', 'end')}<path d="M284 44L193 66" class="gbk-ld"/>${T(165, 124, '放電：ナトリウムイオンがベータアルミナを通って硫黄へ')}`,
  rf: () => `<rect x="14" y="34" width="70" height="62" rx="6" class="gbk-a"/><rect x="246" y="34" width="70" height="62" rx="6" class="gbk-b"/><rect x="136" y="26" width="58" height="60" rx="3" class="gbk-cell"/><path d="M165 26V86" class="gbk-sep"/>
    <path d="M49 34V18H146V26M84 88H146V86M281 34V18H184V26M246 88H184V86" class="gbk-pipe"/><circle cx="110" cy="88" r="7" class="gbk-pump"/><circle cx="220" cy="88" r="7" class="gbk-pump"/>
    ${T(49, 62, '負極液')}${T(49, 76, 'V²⁺/V³⁺')}${T(281, 62, '正極液')}${T(281, 76, 'V⁴⁺/V⁵⁺')}${T(165, 99, 'セル')}${T(110, 108, 'ポンプ')}${T(220, 108, 'ポンプ')}${T(165, 124, 'タンクを大きくすると、ためる量だけが増える')}`,
};
export const bessPic = (bt) => `<svg class="gbkpic" viewBox="0 0 330 130" role="img" aria-label="${Gm.BESS_KINDS[bt].name}のしくみ">${PIC[bt]()}</svg>`;
const fadeText = (K) => `1,000 回ぶん出し入れすると、容量が約 ${(K.fade * 1e5).toFixed(K.fade * 1e5 < 2 ? 1 : 0)}% 減る`;
function kindHtml(g, size, spec) {
  const K = Gm.BESS_KINDS[spec.bt], day = Gm.bessDayEff(spec.bt, spec.bh);
  const btns = Object.entries(Gm.BESS_KINDS).map(([k, X]) => `<button type="button" class="gturbbtn gbkbtn${k === spec.bt ? ' on' : ''}" data-bbt="${k}"><b>${X.short}</b><small>${X.hours.join('・')} 時間分</small></button>`).join('');
  const hours = K.hours.length > 1 ? `<div class="gseg gsizes">${K.hours.map((h) => `<button type="button" class="btn small ${h === spec.bh ? 'on' : ''}" data-bbh="${h}">${h} 時間分</button>`).join('')}</div>` : '';
  return `<p class="small">電池の種類${info('bess')}（建てたあとは変えられない）</p><div class="gturbgrid grxgrid">${btns}</div><p class="small">${BESS_LINE[spec.bt]}</p>${bessPic(spec.bt)}${hours}
    <p class="small">${kw(size)} で <b>${spec.bh} 時間分</b>（${mwh(size * spec.bh)}）・往復 <b>${p0(day)}</b>${K.heat ? `（毎日 1 回使いきるとき。保温に 1 日 ${mwh(24 * K.heat * size)}。あまり使わないと、保温の割合が増えて効率が下がる）` : ''}</p>
    <p class="small">${fadeText(K)}${K.cell ? '。減ったら、電池を取り替えられる' : `。タンクを足すと、${K.max} 時間分まで伸ばせる`}</p><p class="small">史実の例：${BESS_FACT[spec.bt]}</p>`;
}
// 建てる画面（spec＝{ bt, bh }）
export function bessBuildHtml(g, size, spec = null) {
  const c = cutDay(g), eff = spec ? Gm.bessDayEff(spec.bt, spec.bh) : Gm.BESS_EFF, hrs0 = spec ? spec.bh : Gm.BESS_HOURS;
  return `<div class="gvbuild">${spec ? kindHtml(g, size, spec) : `<p class="small">${kw(size)} で <b>${Gm.BESS_HOURS} 時間分</b>（${mwh(size * Gm.BESS_HOURS)}）・往復 <b>${p0(Gm.BESS_EFF)}</b>${info('bess')}</p>`}
    <p class="small">${c > 1 ? `いまの系統で抑えている量：1 日に <b>${mwh(c)}</b>。このうち、この電池に入るのは 1 日に ${mwh(Math.min(c, (size * hrs0) / eff))} まで` : 'いまは余りがないので、夕方の山を削る働きだけ'}</p>
    <p class="small">周波数を支える力：<b>${kw(size / (Gm.BESS_DROOP * (g.hz || 50)))}/Hz</b>（調定率 2%。同じ大きさの火力は 5% で ${kw(size / (0.05 * (g.hz || 50)))}/Hz）</p><p class="small">${bessInertia(g)}</p></div>`;
}
// 発電所の詳細
export function bessDetailHtml(g, p) {
  const K = Gm.bessKind(p), day = K ? Gm.bessDayEff(p.bt, p.bh) : Gm.BESS_EFF;
  if (p.readyAt > g.t) return `<p class="small">${K ? p.bh : Gm.BESS_HOURS} 時間分・往復 ${p0(day)}</p>`;
  const u = Gm.bessUsable(p), k = Math.min(1, u / (p.kw * Gm.bessHours(p)));
  const b = p.bday?.d === Math.floor(Math.max(0, g.t - 1) / 24) ? p.bday : { i: 0, o: 0 };
  const gov = u >= p.kw - 1e-6 ? `周波数を支えている（調定率 2%・${kw(p.kw / (Gm.BESS_DROOP * (g.hz || 50)))}/Hz）。${bessInertia(g)}` : '残りが 1 時間分より少ないので、周波数を支える働きは休み';
  return `<div class="gbatbar" role="img" aria-label="残り ${p0(k)}"><i style="width:${(k * 100).toFixed(1)}%"></i></div>
    <p class="small">残り <b>${p0(k)}</b>（全力で ${hrs(u / p.kw)} 時間分・${mwh(u)}）${info('bess')}</p>
    <p class="small">きょう 入れた ${mwh(b.i)} ・ 出した ${mwh(b.o)}</p><p class="small">${gov}</p>${K ? kindDetail(g, p, K) : ''}`;
}
// 種類のある蓄電池：容量の残り・保温・工事
const WORK_BTN = { cell: '電池を取り替える', tank: 'タンクを足す' };
function kindDetail(g, p, K) {
  const cap = Gm.bessCapK(p);
  const line = `満タンで ${hrs(Gm.bessHours(p))} 時間分。これまでに ${Math.floor(p.cyc || 0).toLocaleString('ja-JP')} 回ぶん使い、容量は建てたときの <b>${(cap * 100).toFixed(cap > 0.9995 ? 0 : 1)}%</b>`;
  const work = p.bwk ? `<p class="small">${Gm.BESS_WORK_NAME[p.bwk.k]}の途中（あと ${Math.max(1, Math.ceil((p.bwk.at - g.t) / 24))} 日）。充電と放電は続ける</p>`
    : K.cell && cap <= 0.97 ? `<p><button class="btn small" data-bwork="${p.id}:cell">${WORK_BTN.cell}</button></p>` : K.tank && p.bh + K.tank <= K.max ? `<p><button class="btn small" data-bwork="${p.id}:tank">${WORK_BTN.tank}</button></p>` : '';
  return `<p class="small">${line}</p>${K.heat ? `<p class="small">約 300 ℃ に保つために、1 日 ${mwh(24 * K.heat * p.kw)} を使っている</p>` : ''}${work}`;
}
// 工事の画面の文（払う所は griddetail.js）
export function bessWorkHtml(q) {
  const p = q.plant, K = Gm.bessKind(p);
  return `<h2>${WORK_BTN[q.k]}</h2><p>${q.k === 'cell'
    ? `減った容量が元に戻る：満タンで ${hrs(p.bh * q.from)} 時間分 → <b>${p.bh} 時間分</b>。変換装置や建物は、そのまま使う。`
    : `電解液とタンクを ${K.tank} 時間分足す：${q.from} 時間分 → <b>${q.to} 時間分</b>（${mwh(p.kw * q.to)}）。セルは変えないので、出力は ${kw(p.kw)} のまま。`}</p><p class="small">工事の間も、充電と放電は続ける。</p>`;
}
// 需給パネルの節
export function bessSupply(g) {
  const s = Gm.bessSum(g);
  if (!s) return null;
  const st = s.inn > 0.05 ? `充電 ${kw(s.inn)}` : s.out > 0.05 ? `放電 ${kw(s.out)}` : '待機';
  const y = g.yr?.bess;
  return {
    sum: `残り ${p0(s.k)}・${st}`,
    html: `<p class="spread grow"><span>蓄電池 ${s.n} か所${info('bess')}</span><b>${st}／${kw(s.kw)}</b></p><p class="small">残り ${p0(s.k)}（全力で ${hrs(s.use / s.kw)} 時間分）</p>${flowSvg(g.hist || [])}
      ${y ? `<p class="small">今年：蓄電池から <b>${mwh(y.o || 0)}</b>（入れた ${mwh(y.i || 0)}）${y.sv > 1 ? `<br>抑えずに・捨てずに済んだ量 ${mwh(y.sv)}` : ''}</p>` : ''}<p class="small note">${bessInertia(g)}</p>`,
  };
}
// 1.67.1 変圧器のある町に線でつながっていない太陽光・風力・蓄電池の数（0 kW の理由が、時間帯なのか、つながっていないのかがわかるように）
export function loneText(g, test, why) {
  const lone = (g.plants || []).filter((p) => {
    if (!test(p) || p.readyAt > g.t) return false;
    const c = Gm.acComponent(g, p.site, Gm.isSplitSite(g, p.site) ? p.hz || null : null);
    return !(g.subs || []).some((x) => x.readyAt <= g.t && c.has(x.town));
  });
  if (!lone.length) return '';
  // 1.67.3 どこなのかも出す（押すと、その地点へ地図が寄る）
  const sites = [...new Set(lone.map((p) => p.site))];
  const names = sites.slice(0, 3).map((id) => `<button class="link gnetlink" type="button" data-lone="${esc(id)}">${esc(Gm.nodeOf(g, id)?.name || '')}</button>`).join('・');
  return `<br><b class="gcaut">${lone.length} か所は町につながっていない</b>（${why}）：${names}${sites.length > 3 ? ` ほか${sites.length - 3}地点` : ''}`;
}
// 運転パネル：優先順位の一覧の下の 1 行
export function bessRunHtml(g) {
  const s = Gm.bessSum(g);
  if (!s) return '';
  return `<div class="rplant gvfirst"><div class="rpmain"><p class="spread"><b>蓄電池（自動）</b><span class="st ${s.inn > 0.05 ? 'st-pump' : s.out > 0.05 ? 'st-run' : 'st-wait'}">${s.inn > 0.05 ? '充電中' : s.out > 0.05 ? '放電中' : '待機'}</span></p><p class="small">${s.n} か所・残り ${p0(s.k)}・${s.inn > 0.05 ? `入れている <b>${kw(s.inn)}</b>` : `出している <b>${kw(s.out)}</b>`}<br>余りと夜の余力でためて、残りの需要の山を削る${loneText(g, (p) => p.type === 'bess', 'ためることも出すこともできない')}</p></div></div>`;
}
// 1 年のリザルト（b：y.bess）
export function bessYearHtml(b) {
  if (!(b?.i > 0 || b?.o > 0)) return '';
  const d = (b.st0 || 0) - (b.st1 || 0);
  return `<p class="small muted">蓄電池から ${mwh(b.o || 0)}（入れた ${mwh(b.i || 0)}）${b.sv > 1 ? `<br>抑えずに・捨てずに済んだ量：${mwh(b.sv)}` : ''}${(b.st0 || 0) > 0 ? `<br>火力の起動：${b.st1 || 0} 回（蓄電池がないときの見込み ${b.st0} 回${d > 0 ? `。${d} 回減った` : ''}）` : ''}</p>`;
}
