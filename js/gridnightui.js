// 1.59.0 深夜電力の画面：需給のパネルの節と、町の詳細の 1 行
// 方針：選ぶ前に「こうすると得」は書かない。測った結果と授業の言葉だけを出す
import * as Gm from './grid.js';
import { info } from './help.js';

const kw = (v) => Gm.fmtKw(v);
const kwh = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)} GWh` : v >= 1000 ? `${Math.round(v / 1000).toLocaleString('ja-JP')} MWh` : `${Math.round(v)} kWh`);

// きょう 1 日（0〜24 時）の需要：温水器なし・あり
export function nightDay(g) {
  const t0 = Math.floor(g.t / 24) * 24;
  const all = [], add = [];
  for (let h = 0; h < 24; h++) {
    all.push(g.loads.reduce((a, l) => a + Gm.loadKw(g, l, t0 + h), 0));
    add.push(g.loads.reduce((a, l) => a + Gm.nightKw(g, l, t0 + h), 0));
  }
  const lf = (v) => { const m = Math.max(...v); return m > 0 ? (v.reduce((a, b) => a + b, 0) / 24 / m) * 100 : 0; };
  const base = all.map((v, h) => v - add[h]);
  return { base, all, add, lf0: lf(base), lf1: lf(all), min0: Math.min(...base), min1: Math.min(...all), max1: Math.max(...all), sum: add.reduce((a, b) => a + b, 0) };
}

function daySvg(d) {
  const W = 340, H = 118, T = 6, B = 98, m = Math.max(1e-9, d.max1) * 1.05;
  const X = (h) => (h / 24) * W, Y = (v) => B - (v / m) * (B - T);
  const step = (v) => v.map((x, h) => `${h ? 'L' : 'M'}${X(h).toFixed(1)},${Y(x).toFixed(1)} L${X(h + 1).toFixed(1)},${Y(x).toFixed(1)}`).join(' ');
  const fill = d.add.map((a, h) => (a > 0 ? `<rect x="${X(h).toFixed(1)}" y="${Y(d.all[h]).toFixed(1)}" width="${(W / 24).toFixed(1)}" height="${(Y(d.base[h]) - Y(d.all[h])).toFixed(1)}" fill="var(--gwarn)" opacity=".55"/>` : '')).join('');
  const ticks = [6, 12, 18].map((h) => `<line x1="${X(h)}" x2="${X(h)}" y1="${T}" y2="${B}" stroke="var(--line)"/><text x="${X(h)}" y="${H - 5}" text-anchor="middle">${h}時</text>`).join('');
  return `<svg class="gchart gvday" viewBox="0 0 ${W} ${H}" role="img" aria-label="きょうの需要。温水器の分は 1 日 ${kwh(d.sum)}">${ticks}${fill}<path d="${step(d.base)}" fill="none" stroke="var(--text)" stroke-width="1.6"/><line x1="0" x2="${W}" y1="${B}" y2="${B}" stroke="var(--line)"/></svg>
    <p class="legend"><span><i style="background:var(--text)"></i>いつもの需要</span><span><i style="background:var(--gwarn);opacity:.55"></i>温水器</span></p>`;
}

export function nightSupply(g) {
  if (!Gm.nightOpen(g) && !g.night) return null;
  const n = g.night, plan = n?.plan || '', homes = g.loads.filter((l) => l.type === 'home').reduce((a, l) => a + l.kw, 0);
  const btn = (key, label) => `<button class="btn small ${plan === key ? 'on' : ''}" data-nightplan="${key}">${label}</button>`;
  const day = Gm.nightDayOn(g), d = nightDay(g), k = n?.k || 0;
  const to = plan ? Gm.NIGHT_PLANS[plan].k : 0;
  const grow = !n ? '' : Math.abs(to - k) < 1e-9 ? (k > 0 ? '広まりきった' : '') : `${to > k ? '広まっている' : '減っている'}（あと ${Math.ceil(Math.abs(to - k) / Gm.nightGrow() / 24)} 日）`;
  const rows = Object.values(Gm.NIGHT_PLANS).map((p) => `<tr><td>${p.yen} 円</td><td class="num">${p.k} kW</td><td class="num">${(p.k * Gm.NIGHT_HOURS).toFixed(1)} kWh</td></tr>`).join('');
  return {
    sum: k > 0 ? `${n.yen} 円・温水器 ${kw(homes * k)}` : plan ? `${n.yen} 円` : 'なし',
    html: `<p class="spread"><b>${day ? '温水器の料金' : '夜（23〜7 時）の料金'}${info('night')}</b></p>
      <div class="gseg">${btn('', 'なし')}${Object.entries(Gm.NIGHT_PLANS).map(([key, p]) => btn(key, `${p.yen} 円`)).join('')}</div>
      <p class="small">ふつうの住宅の料金は 1 kWh ${Gm.LOADS.home.rate} 円。安いほど、電気温水器を置く家が増える</p>
      <table class="gnighttbl"><thead><tr><th>料金</th><th class="num">広まる大きさ</th><th class="num">1 日に使う量</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="small muted">大きさと量は、住宅の契約 1 kW あたり</p>
      ${Gm.dayHeatOpen(g) && n ? `<p class="spread"><b>湯を沸かす時間</b></p><div class="gseg">${[[0, '夜 23〜7 時'], [1, '昼 9〜15 時']].map(([v, lb]) => `<button class="btn small ${day === !!v ? 'on' : ''}" data-nightday="${v}">${lb}</button>`).join('')}</div>` : ''}
      ${k > 0 || plan ? `<p class="spread grow"><span>いまの温水器</span><b>${kw(homes * k)}</b></p>${grow ? `<p class="small">${grow}</p>` : ''}` : ''}
      <p class="small ginh">きょうの需要</p>${daySvg(d)}
      ${k > 0 ? `<p class="spread grow"><span>いちばん少ない需要</span><b>${kw(d.min0)} → ${kw(d.min1)}</b></p>` : `<p class="spread grow"><span>いちばん少ない需要</span><b>${kw(d.min0)}</b></p>`}
      <p class="spread grow"><span>負荷率（平均 ÷ 最大）</span><b>${k > 0 ? `${d.lf0.toFixed(1)} → ` : ''}${d.lf1.toFixed(1)}%</b></p>
      ${(g.yr?.nightKwh || 0) > 0 ? `<p class="small">今年、温水器に売った量 ${kwh(g.yr.nightKwh)}</p>` : ''}`,
  };
}
export const nightBind = ({ onAll, g, done, toast }) => {
  const run = (r) => (r.ok ? done() : toast(r.why));
  onAll('[data-nightplan]', 'click', (e) => { const v = e.currentTarget.dataset.nightplan; if (v !== (g.night?.plan || '')) run(Gm.setNight(g, v || null)); });
  onAll('[data-nightday]', 'click', (e) => { const v = e.currentTarget.dataset.nightday === '1'; if (v !== !!g.night?.day) run(Gm.setNightDay(g, v)); });
};
// 町の詳細：住宅のある町の 1 行
export function nightTownLine(g, town) {
  const c = g.loads.filter((l) => l.town === town && l.type === 'home').reduce((a, l) => a + l.kw, 0), k = g.night?.k || 0;
  return c > 0 && k > 0 ? `<p class="small">住宅の電気温水器 ${kw(c * k)}（${Gm.nightDayOn(g) ? '昼 9〜15 時' : '夜 23〜7 時'}に湯を沸かす。1 kWh ${g.night.yen} 円）${info('night')}</p>` : '';
}
