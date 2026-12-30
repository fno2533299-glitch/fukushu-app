// 動く系統の画面（1.20.0）：需給のパネル（札・畳める見出し・供給力と予備力の棒・給電の得・メリットオーダー・開発者モード）
// 拡大・事故の瞬間（再現）は gridfreqfx.js。共有の状態は gridstate.js の U

import * as Gm from './grid.js';
import * as Dv from './griddev.js';
import * as Mn from './gridmenu.js';
import {
  A, detailOpen, DEV, devMode, drawPanel, G, gridState, kw, pct, pic, save, timeLabel, yen, yenShort,
} from './gridui.js';
import { focusOn, netsHtml, nowSheet } from './gridfx.js';
import { bindHzNet, hzNetBtn } from './griddetail.js';
import { goUnit, plantState, unitButtons } from './gridsel.js';
import { kwh, perfUnitsOf, plantFuelText, tariffLineHtml } from './gridpanels.js';
import { buildWhatIfRec, fqLogTitle, openFreqOverlay } from './gridfreqfx.js';
import { info } from './help.js';
import { bessSupply } from './gridbessui.js';
import { inertiaSupply } from './gridinertiaui.js';
import { nightBind, nightSupply } from './gridnightui.js';
import { hTop, vreBands, vreLegend, vreSupply } from './gridvreui.js';
import { hydroGeoName } from './gridgeoui.js'; // 1.72.0

let econTab = '7d'; // 収支のまとめのタブ：7d（直近7日の1日あたり）／1d（昨日）
let moNet = null; // メリットオーダー図で選んでいる網のキー

const chip = (k, v, cls = '') => `<span class="gschip${cls ? ` ${cls}` : ''}">${k} <b>${v}</b></span>`;
const sec = (key, label, v, body, vcls = '') =>
  `<details class="gdsec" data-dsec="${key}"${detailOpen.has(key) ? ' open' : ''}><summary>${label}<span class="v${vcls ? ` ${vcls}` : ''}">${v}</span></summary><div class="in">${body}</div></details>`;
const subSec = (key, label, v, body, cls = '') =>
  `<details class="gsub${cls ? ` ${cls}` : ''}" data-dsec="${key}"${detailOpen.has(key) ? ' open' : ''}><summary>${label}<span class="v">${v}</span></summary>${body}</details>`;

export function unitsToggle(key, units) {
  if (DEV.demo || !A.S.data) return '';
  const list = [...new Set(units)].filter(Boolean);
  const btns = unitButtons(list);
  if (!btns || !btns.includes('data-unitgo')) return '';
  const n = (btns.match(/data-unitgo=/g) || []).length;
  return subSec(key, 'この話の問題', `${n}単元`, btns, 'gq');
}

// 1.20.0 需給のパネル
export function supplyPanel(g, lc) {
  if (!detailOpen.has('sup-init')) {
    detailOpen.add('sup-init');
    detailOpen.add('sup-chart');
  }
  const o = Gm.overview(g, lc);
  const l = g.last;
  const hs = g.hist.slice(-72);
  const ev = g.events.filter((e) => e.until > g.t);
  const f0 = Gm.freqNow(g);
  const st = gridState(g);

  // 札：状態・需要・届・予備（交流網最小）・周波数・収支（7日）
  const stCls = st.text === '正常' ? 'ok' : st.cls === 'bad' ? 'ng' : st.cls === 'warn' ? 'warn' : '';
  const acNets = (l?.nets || []).filter((n) => !n.dc && !n.none && n.load > 1e-6);
  const srcNets = acNets.length ? acNets : (l?.nets || []).filter((n) => !n.none && n.load > 1e-6);
  const minM = srcNets.length ? Math.min(...srcNets.map((n) => n.cap / n.load - 1)) : null;
  const resText = minM == null ? '—' : minM < 0 ? '不足' : minM > 1 ? '100%超' : `${pct(minM)}${srcNets.length > 1 ? '〜' : ''}`;
  const resCls = minM == null ? '' : minM < 0 ? 'ng' : minM < 0.1 ? 'warn' : '';
  const demShort = l && l.demand > 1e-6 && l.served < l.demand - Math.max(0.05, 0.01 * l.demand);
  const delivCls = !l || !(l.demand > 1e-6) ? '' : demShort ? 'ng' : 'ok';
  const freqCls = !l ? '' : Math.abs(l.x || 0) > Gm.FREQ.shed1 ? 'ng' : Math.abs(l.x || 0) > Gm.FREQ.ok ? 'warn' : 'ok';
  const raw7 = Gm.econSummary(g, '7d');
  const has7 = raw7.days > 0 || raw7.hours > 0;
  const net7Txt = has7 ? `${raw7.net >= 0 ? '+' : '−'}${yenShort(Math.abs(raw7.net))}/日` : '—';
  const net7Cls = has7 && raw7.net < -0.5 ? 'ng' : '';

  const chips = `<div class="gschips">
    ${chip('状態', A.esc(st.text), stCls)}
    ${chip('需要', l ? kw(l.demand) : '—')}
    ${chip('届', l ? kw(l.served) : '—', delivCls)}
    ${chip('予備', resText, resCls)}
    ${f0 ? chip('周波数', `${(f0 + (l?.x || 0)).toFixed(2)} Hz`, freqCls) : ''}
    ${chip('収支', net7Txt, net7Cls)}
  </div>`;

  const subLine = l
    ? `<p class="gssub">いま：損失 ${kw(l.loss)}${l.pump > 0.5 ? ` ・ くみ上げ ${kw(l.pump)}` : ''}${l.pumpedGen > 0.5 ? ` ・ 揚水の発電 ${kw(l.pumpedGen)}` : ''} ・ 予備はいちばん少ない網の値</p>`
    : '<p class="gssub">まだ 1 時間も進んでいません</p>';
  const missCount = l?.why ? Object.values(l.why).filter((w) => w.k !== 'dim').length : 0;
  // 1.67.2 何も起きていないときも出す（入口が見つけにくかった）。名前は開く画面と同じにして、数をうしろに付ける
  const whyCount = Object.keys(l?.why || {}).length;
  const nowBtn = l
    ? `<button class="btn small" data-nowsheet>いま起きていること${missCount > 0 ? `（届いていない町 ${missCount}か所）` : whyCount ? `（電圧の低下など ${whyCount}か所）` : ''}</button>`
    : '';

  // 1. 需要と電源（72時間）
  const maxD72 = hs.length ? Math.max(...hs.map((h) => h[1])) : 0;
  const chartSum = hs.length ? `72時間の最大 ${kw(maxD72)}` : '記録なし';
  const chartBody = hs.length > 1
    ? `<div class="gscharthead"><span class="small note">直近 ${hs.length}時間</span><button class="btn small" data-zoom>拡大</button></div>${chartSvg(hs, g)}`
    : '<p class="note">まだ記録がありません</p>';

  // 2. 網ごと（いま）
  const nets = l?.nets || [];
  const shortNets = nets.filter((n) => n.none || n.got < n.load - Math.max(0.05, 0.01 * n.load));
  const totVRed = g.acRules ? nets.reduce((a, n) => a + (n.vRed || 0), 0) : 0;
  const totVWarn = g.acRules ? nets.reduce((a, n) => a + (n.vWarn || 0), 0) : 0;
  const vNetTxt = g.acRules && (totVRed > 0 || totVWarn > 0)
    ? `・電圧外れ ${[totVRed > 0 ? `赤${totVRed}` : '', totVWarn > 0 ? `黄${totVWarn}` : ''].filter(Boolean).join(' ')}`
    : '';
  const netsSum = !nets.length ? '記録なし' : shortNets.length ? `${shortNets.length}つの網で届いていない${vNetTxt}` : `${nets.length}つの網・届いている${vNetTxt}`;
  const hzList = Gm.hzNets(g); // 1.81.0 網の行から、周波数をそろえる工事を開く
  const netFoot = (n) => {
    const x = !n.dc && hzList.find((y) => y.hz === n.hz && y.nodes.has(n.main));
    return x ? hzNetBtn(g, lc, x, true) : '';
  };
  const netsBody = netsHtml(g, { noTitle: true, foot: netFoot }) || '<p class="note">まだ記録がありません</p>';

  // 3. 周波数
  const badLogs = (g.fqLog || []).filter((e) => g.t - e.t < 168 && (e.shed > 0 || e.black));
  const fMax = hs.length ? Math.max(...hs.map((h) => Math.abs(h[6]))) : 0;
  const freqSum = !f0
    ? '直流のみ'
    : badLogs.length
      ? `負荷遮断 ${badLogs.length}回`
      : !hs.length
        ? '記録なし'
        : fMax > Gm.FREQ.ok
          ? `72時間で最大 ${fMax.toFixed(2)} Hz ずれた`
          : '±0.2 Hz 以内';
  const freqClsSum = f0 && badLogs.length ? 'ng' : '';
  const freqBody = freqSectionBody(g, lc, hs, f0);

  // 4. 供給力と予備力
  const n1 = Gm.n1Summary(o);
  const sysSum = lc.gate.rel ? `余裕 ${kw(n1.margin)}・${n1.ok ? 'N-1 ◯' : 'N-1 ×'}` : `余裕 ${kw(n1.margin)}`;
  const sysCls = o.cap < o.peak || (lc.gate.rel && !n1.ok) ? 'ng' : '';
  const sysBody = sysSectionBody(g, lc, o, n1, f0);

  // 5. 収支
  const s7 = has7 ? raw7 : Gm.econEstimate(g, lc);
  const hasEcon = s7.gen > 0 || s7.rev > 0 || s7.expense > 0;
  const econSum = hasEcon ? `${s7.net >= 0 ? '+' : '−'}${yenShort(Math.abs(s7.net))}/日` : '記録なし';
  const econCls = hasEcon && s7.net < -0.5 ? 'ng' : '';
  const econUnits = [
    ...((lc.tables || Gm.gridTables(null)).perf.econ || Gm.PERF.econ || []),
    ...(Gm.UC_UNITS || []),
    ...g.plants.filter((p) => Gm.PLANTS[p.type].coal).flatMap((p) => perfUnitsOf(lc, Gm.PLANTS[p.type].perf)),
  ];
  const econBody = `${econSummaryHtml(g, lc)}${unitsToggle('sup-q-econ', econUnits)}`;

  // 1.27.0 川の水（水力があるときだけ）
  const regs = Gm.hydroRegions(g);
  const riverSec = regs.length ? sec('sup-river', '川の水', regs.map((r) => `${Gm.FLOW_REGION_NAME[r]} ${Gm.flowState(Gm.flowDayK(g, r, g.t) * Gm.flowDroughtK(g, g.t))}`).join('・'), riverHtml(g, regs)) : '';

  // 1.54.0 太陽光・風力（あるときだけ）：天気・風と、抑えた量
  const vs = vreSupply(g);
  const vreSec = vs ? sec('sup-vre', '太陽光・風力', vs.sum, vs.html) : '';
  // 1.56.0 蓄電池（あるときだけ）
  const bat = bessSupply(g);
  const batSec = bat ? sec('sup-bess', '蓄電池', bat.sum, bat.html) : '';

  // 1.57.0 慣性（太陽光・風力のある網だけ）
  const ine = inertiaSupply(g, lc);
  const ineSec = ine ? sec('sup-inertia', `慣性${info('inertia')}`, ine.sum, ine.html, ine.ng ? 'ng' : '') : '';

  // 1.59.0 深夜電力（研究のあと）
  const ngt = nightSupply(g);
  const nightSec = ngt ? sec('sup-night', '深夜電力', ngt.sum, ngt.html) : '';

  // 6. 今年の発電の割合
  const curMix = Mn.genMixOf(g.yr);
  const prevY = g.years?.length ? g.years[g.years.length - 1] : null;
  const prevMix = prevY ? Mn.genMixOf(prevY) : null;
  const mixSrc = curMix || prevMix;
  const mixSum = mixSrc
    ? mixSrc.pv + mixSrc.wind + mixSrc.roof > 1e-6 // 1.54.0 太陽光・風力があるときは、見出しは 2 つだけ（内訳は開くと出る）
      ? `火力 ${mixSrc.thermalPct}%・太陽光${mixSrc.wind > 1e-6 ? 'と風力' : ''} ${mixSrc.pvPct + mixSrc.windPct + mixSrc.roofPct}%`
      : `火力 ${mixSrc.thermalPct}%・水力 ${mixSrc.hydroPct}%${mixSrc.nuclear > 1e-6 ? `・原子力 ${mixSrc.nuclearPct}%` : ''}${mixSrc.geoPct > 0 ? `・地熱 ${mixSrc.geoPct}%` : ''}`
    : '';
  const mixSec = mixSrc ? sec('sup-mix', '今年の発電の割合', mixSum, genMixHtml(g)) : '';

  // 7. 開発者モード・デモ
  const devHours = devMode() ? Dv.moneyDay(DEV.state.money).hours : 0;
  const devSec = devMode() ? sec('sup-dev', DEV.demo ? 'デモ：収益の内訳と出力' : '開発者モード：収益の内訳と出力', `直近 ${devHours}時間`, devSupplyHtml(g, lc)) : '';

  return {
    title: '需給',
    html: `${ev.length ? `<div class="gev">${ev.map((e) => `<p class="gevrow">${pic(e.key, 'mini')}<span><b>${Gm.EVENTS[e.key].name}</b><small>${Gm.EVENTS[e.key].text}（あと ${Mn.hoursText(e.until - g.t)}）</small></span></p>`).join('')}</div>` : ''}
      ${chips}
      ${subLine}
      ${nowBtn ? `<div style="margin-bottom:8px">${nowBtn}</div>` : ''}
      ${sec('sup-chart', `需要と電源${info('chart')}`, chartSum, chartBody)}
      ${sec('sup-nets', `網ごと（いま）${info('net')}`, netsSum, netsBody, shortNets.length || totVRed > 0 ? 'ng' : '')}
      ${sec('sup-freq', `周波数${info('freq')}`, freqSum, freqBody, freqClsSum)}
      ${ineSec}
      ${sec('sup-sys', `供給力と予備力${info('reserve')}`, sysSum, sysBody, sysCls)}
      ${sec('sup-econ', '収支', econSum, econBody, econCls)}
      ${riverSec}
      ${vreSec}
      ${batSec}
      ${nightSec}
      ${mixSec}
      ${devSec}`,
    bind: ({ onAll, root }) => {
      const sb = root || document.querySelector('[data-sbody]');
      sb?.querySelectorAll('[data-dsec]').forEach((d) =>
        d.addEventListener('toggle', () => {
          if (d.open) detailOpen.add(d.dataset.dsec);
          else detailOpen.delete(d.dataset.dsec);
        }),
      );
      nightBind({ onAll, g, toast: A.toast, done: async () => { await save(); drawPanel(true); } });
      onAll('[data-nowsheet]', 'click', nowSheet);
      bindHzNet(onAll);
      onAll('[data-focus]', 'click', (e) => {
        const [kind, id] = e.currentTarget.dataset.focus.split(':');
        focusOn(kind, id);
      });
      onAll('[data-econtab]', 'click', (e) => {
        econTab = e.currentTarget.dataset.econtab;
        drawPanel(true);
      });
      onAll('[data-mnet]', 'click', (e) => {
        moNet = e.currentTarget.dataset.mnet;
        drawPanel(true);
      });
      const openOv = (tab, rec = null) =>
        openFreqOverlay(g, lc, {
          tab,
          rec,
          unitButtons,
          onUnit: goUnit,
          esc: A.esc,
          timeLabel: (t) => timeLabel({ t }),
        });
      onAll('[data-zoom]', 'click', () => openOv('zoom'));
      onAll('[data-tripidx]', 'click', (e) => {
        const rec = (g.fqLog || [])[Number(e.currentTarget.dataset.tripidx)];
        openOv('trip', rec || null);
      });
      onAll('[data-whatif]', 'click', (e) => {
        const rec = buildWhatIfRec(g, lc, e.currentTarget.dataset.whatif || null);
        if (!rec) return A.toast('いま交流で動いている発電機がありません');
        openOv('trip', rec);
      });
    },
  };
}

function chartSvg(hs, g) {
  const W = 340, H = 150;
  const max = Math.max(1e-9, ...hs.map((h) => Math.max(h[1], hTop(h)))) * 1.1;
  const X = (i) => (i / (hs.length - 1)) * W;
  const Y = (v) => H - (v / max) * H;
  const area = (lo, hi) => `M${hs.map((h, i) => `${X(i).toFixed(1)},${Y(hi(h)).toFixed(1)}`).join(' L')} L${hs.map((h, i) => `${X(hs.length - 1 - i).toFixed(1)},${Y(lo(hs[hs.length - 1 - i])).toFixed(1)}`).join(' L')}Z`;
  const line = (f) => `M${hs.map((h, i) => `${X(i).toFixed(1)},${Y(f(h)).toFixed(1)}`).join(' L')}`;
  const days = hs.map((h, i) => (h[0] % 24 === 0 ? `<line x1="${X(i)}" x2="${X(i)}" y1="0" y2="${H}" stroke="var(--line)" stroke-width="1"/>` : '')).join('');
  return `<svg class="gchart" viewBox="0 -4 ${W} ${H + 8}" role="img" aria-label="需要と電源ごとの出力">${days}
      <path d="${area(() => 0, (h) => h[5])}" fill="var(--ghydro)" opacity=".85"/>
      <path d="${area((h) => h[5], (h) => h[5] + h[4])}" fill="var(--gcoal)" opacity=".85"/>
      <path d="${area((h) => h[5] + h[4], (h) => h[5] + h[4] + h[3])}" fill="var(--gdc)" opacity=".85"/>${vreBands(hs, area, line, 'gvhs')}
      <path d="${line((h) => h[1])}" fill="none" stroke="var(--text)" stroke-width="1.6"/>
      <path d="${line((h) => h[2])}" fill="none" stroke="var(--ok)" stroke-width="1.2" stroke-dasharray="3 3"/>
    </svg>
    <p class="legend"><span><i class="gl-hydro"></i>${hydroGeoName(g)}</span><span><i class="gl-coal"></i>火力（交流）</span>${hs.some((h) => h[3] > 0) || !hs.some((h) => h[7] != null) ? '<span><i class="gl-dc"></i>直流の火力</span>' : ''}${vreLegend(hs)}<span><i class="gl-dem"></i>需要</span><span>緑の点線＝届いた分</span><span>縦線＝0時 ・ 上端 ${kw(max)}</span></p>`;
}

function freqSectionBody(g, lc, hs, f0) {
  const T = lc.tables || Gm.gridTables(A.S.data);
  const fqUnits = [...(T.perf.freq || Gm.PERF.freq), ...Gm.INCIDENTS.genShort.units];
  if (!f0) {
    return `<p class="note">直流のあいだは周波数がありません。足りないときは電圧が下がり、電灯が暗くなります。</p>${unitsToggle('sup-q-freq', fqUnits)}`;
  }
  const acRun = g.plants.filter((p) => Gm.PLANTS[p.type].ac && !Gm.isVre(p.type) && Gm.plantReady(p, g.t) && !p.idle && p.downUntil <= g.t);
  const acList = acRun.length ? acRun : g.plants.filter((p) => Gm.PLANTS[p.type].ac && !Gm.isVre(p.type) && p.readyAt <= g.t);
  let govFree = 0, govLimit = 0;
  for (const p of acList) {
    if (Gm.plantGov(p).mode === 'limit') govLimit++;
    else govFree++;
  }
  const kNet = g.last?.K || 0;
  const govLine = acList.length ? `<p class="small">調速機：ガバナフリー <b>${govFree}台</b>／負荷制限 <b>${govLimit}台</b>${kNet > 0 ? ` ・ 系統定数 K <b>${kw(kNet)}/Hz</b>` : ''}</p>` : '';
  const W = 340, FH = 70, r = 2.2;
  const X = (i) => (i / Math.max(1, hs.length - 1)) * W;
  const FY = (x) => FH / 2 - (Math.max(-r, Math.min(r, x)) / r) * (FH / 2);
  const band = (a, b, col) => `<rect x="0" y="${FY(b)}" width="${W}" height="${FY(a) - FY(b)}" fill="${col}"/>`;
  const chart = hs.length > 1
    ? `<div class="gscharthead"><span class="small note">基準からのずれ（${Gm.hzList(g).length > 1 ? 'いちばん乱れている網' : `${f0} Hz`}）</span><button class="btn small" data-zoom>拡大</button></div>
       <svg class="gchart" viewBox="0 0 ${W} ${FH}" role="img" aria-label="周波数のずれ">${band(-Gm.FREQ.ok, Gm.FREQ.ok, 'var(--ok-bg)')}
         <line x1="0" x2="${W}" y1="${FY(-Gm.FREQ.shed1)}" y2="${FY(-Gm.FREQ.shed1)}" stroke="var(--idk)" stroke-dasharray="3 3"/>
         <line x1="0" x2="${W}" y1="${FY(-Gm.FREQ.black)}" y2="${FY(-Gm.FREQ.black)}" stroke="var(--ng)" stroke-dasharray="3 3"/>
         <path d="M${hs.map((h, i) => `${X(i).toFixed(1)},${FY(h[6]).toFixed(1)}`).join(' L')}" fill="none" stroke="var(--text)" stroke-width="1.4"/></svg>
       <p class="legend"><span><i class="gl-okband"></i>±0.2 Hz 以内＝正常</span><span>黄の点線＝−0.8 Hz（負荷遮断）</span><span>赤の点線＝−2.0 Hz（全域停電）</span></p>`
    : '<p class="note">まだ記録がありません</p>';
  const logs = (g.fqLog || []).slice(0, 3).map((rec, idx) => {
    const sub = rec.shed > 0 || rec.black || rec.afc
      ? `1 時間ごとの記録では ${(-rec.xEnd).toFixed(2)} Hz にしか見えないが、その瞬間はもっと下がっている`
      : `その瞬間の動きを再現で見られる（最大 ${(-rec.x0).toFixed(2)} Hz）`;
    return `<div class="gtrip"><b>${A.esc(timeLabel({ t: rec.t }))}：${A.esc(fqLogTitle(g, rec))}</b><br>${sub}<p style="margin:6px 0 0"><button class="btn small" data-tripidx="${idx}">事故の瞬間を見る（再現）</button></p></div>`;
  }).join('');
  return `${govLine}${chart}${logs}${unitsToggle('sup-q-freq', fqUnits)}`;
}

function sysSectionBody(g, lc, o, n1, f0) {
  const T = lc.tables || Gm.gridTables(null);
  const relUnits = [...(T.gate.rel || Gm.GATES.rel), ...(T.perf.rel || Gm.PERF.rel)];
  const M = Math.max(o.dmax, o.cap, o.peak + o.reserveKw, 1e-6) * 1.02;
  const P = (v) => `${Math.max(0, Math.min(100, (v / M) * 100)).toFixed(2)}%`;
  const pk = `<i class="pk" style="left:${P(o.peak)}"></i>`;
  const row = (lb, inner) => `<div class="ggrow"><span>${lb}</span><div class="ggtrack">${inner}${pk}</div></div>`;
  const capSafe = Math.max(0, o.cap - Math.min(o.biggest, o.cap));
  const verdict = lc.gate.rel
    ? `<p class="ggverdict ${n1.ok ? 'gok' : 'gneg'}">${n1.ok ? `1台止まっても ${kw(n1.surplus)} 余る` : `いちばん大きい1台が止まると ${kw(n1.shortfall)} 足りない`}</p>
       <p class="small ggcmp">N-1：いちばん大きい1台 ${kw(o.biggest)} ${n1.ok ? '≦' : '＞'} 余裕 ${kw(n1.margin)}（使える ${kw(o.cap)} − ピーク ${kw(o.peak)}）</p>`
    : '';
  const bars = `<div class="gg">
    ${row('いる量', `<i class="c-need" style="left:0;width:${P(o.peak)}"></i><i class="c-res" style="left:${P(o.peak)};width:${P(o.reserveKw)}"></i>`)}
    ${row('使える', `<i class="c-cap" style="left:0;width:${P(capSafe)}"></i><i class="c-big" style="left:${P(capSafe)};width:${P(Math.min(o.biggest, o.cap))}"></i>`)}
    ${lc.gate.rel ? row('1台止まると', `<i class="c-n1 ${n1.ok ? '' : 'ng'}" style="left:0;width:${P(n1.n1Cap)}"></i>`) : ''}
    ${row('需要の上限', `<i class="c-acc" style="left:0;width:${P(Math.min(o.accepted, o.dmax))}"></i><i class="c-res" style="left:${P(Math.min(o.accepted, o.dmax))};width:${P(Math.max(0, o.dmax - o.accepted))}"></i>`)}
  </div>
  <p class="ggkey"><span><i class="c-need"></i>ピーク ${kw(o.peak)}</span><span><i class="c-res"></i>予備の目標 ${pct(g.reserve)}</span><span><i class="c-big"></i>いちばん大きい1台 ${kw(o.biggest)}</span><span>点線＝ピーク</span></p>`;

  const K = g.last?.K || 0;
  const topOut = Math.max(0, ...g.plants.filter((p) => Gm.PLANTS[p.type].ac && !Gm.isVre(p.type)).map((p) => g.last?.plants[p.id] || 0));
  const kLine = f0 && K ? `<p class="small">系統定数 K <b>${kw(K)}/Hz</b>：Δf＝−ΔP/K。いまいちばん出力の大きい発電機（${kw(topOut)}）が止まると、余裕が足りていれば ${(topOut / K).toFixed(2)} Hz 下がる</p>` : '';
  const relGateNote = lc.gate.rel ? '' : '<p class="small">電力系統工学「信頼度指標」を1問正解すると、予備力の目安（最大の発電機1台分との比較）が出ます</p>';
  const hasAcRunning = f0 && g.plants.some((p) => Gm.PLANTS[p.type].ac && !Gm.isVre(p.type) && (g.last?.plants?.[p.id] || 0) > 0.05);
  const whatIfBtn = lc.gate.rel && hasAcRunning ? '<p style="margin:8px 0 0"><button class="btn small" data-whatif>いちばん大きい1台が止まったら（再現）</button></p>' : '';

  return `<p class="small note">すべての網の合計${Gm.VRE_TYPES.some((k) => g.plants.some((p) => p.type === k)) ? '（太陽光・風力は数えない）' : ''}。予備力の目標 ${pct(g.reserve)}（${kw(o.reserveKw)}）</p>
    ${verdict}${bars}
    <p class="small note">使える発電機 ${kw(o.cap)}。需要の上限 ${kw(o.dmax)}（契約 ${kw(o.accepted)}）はお金では増えず、レベルと定着で広がる（Lv ${lc.level}・定着 ${lc.mastered}問）</p>
    ${relGateNote}${kLine}${whatIfBtn}${unitsToggle('sup-q-sys', relUnits)}`;
}

// 1.16.1 需給のパネル：今年（と前の年）の発電電力量の電源構成比
export function genMixHtml(g) {
  const cur = Mn.genMixOf(g.yr);
  const prevY = g.years?.length ? g.years[g.years.length - 1] : null;
  const prev = prevY ? Mn.genMixOf(prevY) : null;
  if (!cur && !prev) return '';
  const bar = (m, cls = 'gebar') => {
    const segs = m.items.filter((x) => x.v > 1e-6).map((x) => `<i class="gm-${x.key}" style="width:${((x.v / m.total) * 100).toFixed(1)}%"></i>`).join('');
    const lbl = m.items.filter((x) => x.v > 1e-6).map((x) => `${x.name} ${x.pct}%`).join('、');
    return `<div class="${cls}" role="img" aria-label="発電の割合：${lbl}">${segs}</div>`;
  };
  const sumLine = (m) => `火力 ${m.thermalPct}% ・ 水力 ${m.hydroPct}%${m.nuclear > 1e-6 ? ` ・ 原子力 ${m.nuclearPct}%` : ''}${m.geo > 1e-6 ? ` ・ 地熱 ${m.geoPct}%` : ''}${m.wind > 1e-6 ? ` ・ 風力 ${m.windPct}%` : ''}${m.pv > 1e-6 ? ` ・ 太陽光 ${m.pvPct}%` : ''}${m.roof > 1e-6 ? ` ・ 屋根の太陽光 ${m.roofPct}%` : ''}`;
  let html = '<div class="gmix">';
  if (cur) {
    const leg = cur.items.filter((x) => x.v > 1e-6).map((x) => `<span><i class="gm-${x.key}"></i>${x.name} ${x.pct}%</span>`).join('');
    html += `${bar(cur)}<p class="small gekey">${leg}</p><p class="small">${sumLine(cur)}</p>`;
  } else {
    html += '<p class="small note">今年はまだ発電の記録がありません</p>';
  }
  if (prev) {
    html += `<p class="small gmixprev">前の年（${prevY.idx + 1}年目）：${sumLine(prev)}</p>${bar(prev, 'gebar thin')}`;
  }
  return `${html}</div>`;
}

function meritOrderHtml(g, lc, econPlants) {
  const nets = Gm.meritOrderNets(g, lc, econPlants);
  if (!nets.length) return '<p class="note">運転できる発電所がありません</p>';
  const cur = nets.find((n) => n.key === moNet) || nets[0];
  moNet = cur.key;
  const tabs = nets.length > 1
    ? `<div class="gseg">${nets.map((n) => `<button class="btn small ${n.key === cur.key ? 'on' : ''}" data-mnet="${A.esc(n.key)}">${A.esc(n.label)}</button>`).join('')}</div>`
    : '';
  const W = 340, H = 176, top = 24, base = H - 32;
  const xMax = Math.max(cur.totalKw, cur.peak, cur.demand, 1) * 1.05;
  const cmax = Math.max(...cur.list.map((x) => x.cost), 1) * 1.18;
  const X = (v) => (v / xMax) * W;
  const Yh = (c) => Math.max(4, (c / cmax) * (base - top));
  const cols = { hydro: 'var(--ghydro)', coal: 'var(--gcoal)', oil: 'var(--goil)', lng: 'var(--glng)', wood: 'var(--gbio)', nuclear: 'var(--gnuc)', geo: 'var(--ggeo)', dc: 'var(--gdc)' };
  let x0 = 0;
  let lastLblX = -999, lastWasteX = -999;
  let blocks = '';
  for (const p of cur.list) {
    const x1 = x0 + p.kw;
    const run = Math.max(0, Math.min(p.kw, cur.demand - x0));
    const col = cols[p.colorKey] || 'var(--gcoal)';
    const h = Yh(p.cost);
    const y = base - h;
    const bx = X(x0), bw = Math.max(1, X(x1) - bx - 1);
    blocks += `<rect x="${(bx + 0.5).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${col}" opacity=".3"/>`;
    if (run > 0) {
      const rw = Math.max(1, X(x0 + run) - bx - (run < p.kw ? 0 : 1));
      blocks += `<rect x="${(bx + 0.5).toFixed(1)}" y="${y.toFixed(1)}" width="${rw.toFixed(1)}" height="${h.toFixed(1)}" fill="${col}" opacity=".9"/>`;
    }
    const cx = (X(x0) + X(x1)) / 2;
    if (bw >= 20 && cx - lastLblX >= 32) {
      lastLblX = cx;
      const nm = p.name.length > 4 ? `${p.name.slice(0, 4)}…` : p.name;
      blocks += `<text x="${cx.toFixed(1)}" y="${base + 11}" text-anchor="middle">${A.esc(nm)}</text><text class="mut" x="${cx.toFixed(1)}" y="${base + 22}" text-anchor="middle">${p.cost > 0 ? `${p.cost.toFixed(1)}円` : '燃料なし'}</text>`;
    }
    if (p.waste && cx - lastWasteX >= 62) { // 隣と重なるときは、左の 1 つにまとめる
      lastWasteX = cx;
      blocks += `<text x="${cx.toFixed(1)}" y="${Math.max(10, y - 3).toFixed(1)}" text-anchor="middle" style="fill:var(--ng)">捨てた分あり</text>`;
    }
    x0 = x1;
  }
  const dl = (v, lb, dash) => {
    const px = X(v);
    const right = dash ? W - px >= 38 : px < 40;
    const yTxt = dash ? top - 13 : top - 4;
    return `<line x1="${px.toFixed(1)}" x2="${px.toFixed(1)}" y1="${top - 16}" y2="${base}" stroke="var(--text)" stroke-width="1.5" ${dash ? 'stroke-dasharray="3 3" opacity=".6"' : ''}/><text x="${(right ? px + 3 : px - 3).toFixed(1)}" y="${yTxt}" text-anchor="${right ? 'start' : 'end'}">${lb}</text>`;
  };
  return `${tabs}
    <svg class="gchart gmo" viewBox="0 0 ${W} ${H}" role="img" aria-label="燃料費の安い順の発電所">${blocks}<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--line)"/>${dl(cur.demand, 'いま', false)}${dl(cur.peak, 'ピーク', true)}</svg>
    <p class="small">実線＝いまの需要 ${kw(cur.demand)} ・ 点線＝24時間のピーク ${kw(cur.peak)}</p>
    <p class="small note">左から燃料費の安い順。棒の幅＝出力、高さ＝燃料費（円/kWh）。いまの需要の線より左が動いている分で、右の薄い部分は止めているか余らせている分</p>
    ${cur.prioDiff ? '<p class="small gconv">運転の優先順位が燃料費の安い順と違う（運転のパネルで並べ替えると燃料費が下がる）</p>' : ''}`;
}

// 1.10.2 / 1.20.0：収支のまとめ（差し引き＋棒＋3 つの小さなトグル）
export function econSummaryHtml(g, lc) {
  const raw = Gm.econSummary(g, econTab);
  const s = raw.days > 0 || raw.hours > 0 ? raw : Gm.econEstimate(g, lc);
  const tabs = `<div class="gseg gecontabs">${[['7d', '直近 7日の1日あたり'], ['1d', '昨日']].map(([k, lb]) => `<button class="btn small ${econTab === k ? 'on' : ''}" data-econtab="${k}">${lb}</button>`).join('')}</div>`;
  const span = s.estimated ? '記録がまだないため、いまの系統の1日の見込み' : s.partial ? `今日のこれまで（${s.hours}時間分）` : econTab === '1d' ? '昨日の1日分' : `直近 ${s.days}日の1日あたり`;
  if (!(s.gen > 0 || s.rev > 0 || s.expense > 0)) {
    return `<div class="gecon">${tabs}<p class="note">まだ記録がありません</p></div>`;
  }
  const hasPump = g.plants.some((p) => p.type === 'pumped') || (s.pump || 0) > 0.5 || (s.pumpedGen || 0) > 0.5;
  const gTot = Math.max(s.gen, s.served + s.lineLoss + s.subLoss + s.waste + (hasPump ? s.pump : 0) + (s.batIn || 0) + s.surplusKwh + s.other, 1e-6);
  const pw = (v) => `${Math.max(0, (v / gTot) * 100).toFixed(1)}%`;
  const pPct = (v) => `${Math.round((v / gTot) * 100)}%`;
  const pItems = [
    ['gs-sold', '売れた', s.served],
    ['gs-loss', '送電の損失', s.lineLoss],
    ['gs-subloss', '変圧器の損失', s.subLoss],
    ['gs-waste', '捨てた分', s.waste],
    ...(hasPump ? [['gs-pump', '揚水のくみ上げ', s.pump]] : []),
    ...(s.batIn > 0.5 ? [['gs-bat', '蓄電池へ', s.batIn]] : []),
    ...(s.surplusKwh > 0.5 ? [['gs-sur', '電解槽', s.surplusKwh]] : []),
    ['gs-oth', 'そのほか', s.other],
  ];
  const pAria = `発電 ${kwh(s.gen)}：${pItems.map(([, lb, v]) => `${lb} ${pPct(v)}`).join('、')}`;
  const pBar = `<div class="gebar" role="img" aria-label="${pAria}">${pItems.map(([cls, , v]) => `<i class="${cls}" style="width:${pw(v)}"></i>`).join('')}</div>
    <p class="small gekey">${pItems.map(([cls, lb, v]) => `<span><i class="${cls}"></i>${lb} ${kwh(v)}（${pPct(v)}）</span>`).join('')}</p>
    ${s.waste > 0.5 ? '<p class="small">捨てた分：最低出力より下げられない分（燃料は燃やしている）。交流の網では周波数を上げる</p>' : ''}
    ${s.pump > 0.5 ? `<p class="small">揚水で戻した ${kwh(s.pumpedGen)} ・ 往復 ${Math.round((s.pumpedGen / s.pump) * 100)}%</p>` : ''}
    ${s.batOut > 0.5 ? `<p class="small">蓄電池から ${kwh(s.batOut)}（発電の量に足している）</p>` : ''}`;

  const mMax = Math.max(s.rev + s.surplus, s.expense, 1);
  const mw = (v) => `${Math.max(0, (v / mMax) * 100).toFixed(1)}%`;
  const netCls = s.net < -0.5 ? 'gneg' : '';
  const netText = s.net < -0.5 ? `−${yen(-s.net)}（赤字）` : `${s.net >= 0.5 ? '+' : ''}${yen(s.net)}`;
  const mBars = `<div class="gebar2">
    <div class="gebarrow"><span class="geblab">収入</span><div class="gebar"><i class="gs-rev" style="width:${mw(s.rev)}"></i>${s.surplus > 0 ? `<i class="gs-sur" style="width:${mw(s.surplus)}"></i>` : ''}</div><b class="gebval">${yenShort(s.rev + s.surplus)}</b></div>
    <div class="gebarrow"><span class="geblab">支出</span><div class="gebar"><i class="gs-fuel" style="width:${mw(s.fuel)}"></i><i class="gs-maint" style="width:${mw(s.maint)}"></i><i class="gs-rep" style="width:${mw(s.repair)}"></i><i class="gs-loan" style="width:${mw(s.loan)}"></i></div><b class="gebval">${yenShort(s.expense)}</b></div>
  </div>
  <p class="small gekey"><span><i class="gs-rev"></i>売電 ${yen(s.rev)}</span>${s.surplus > 0 ? `<span><i class="gs-sur"></i>余った電気 ${yen(s.surplus)}</span>` : ''}<span><i class="gs-fuel"></i>燃料 ${yen(s.fuel)}</span><span><i class="gs-maint"></i>保守 ${yen(s.maint)}</span><span><i class="gs-rep"></i>修理 ${yen(s.repair)}</span><span><i class="gs-loan"></i>返済 ${yen(s.loan)}</span></p>
  ${s.reward > 0.5 ? `<p class="small">ミッションのご褒美（棒には含めない）：+${yen(s.reward)}/日</p>` : ''}`;

  const surLine = s.surplusKwh > 0.5 ? `<p class="small">余った水から電解槽が使った分${info('surplus')}：${kwh(s.surplusSpill)}/日${s.surplusKwh * 1.03 - s.surplusSpill > 0.5 ? `（ほかに最低出力の余りから ${kwh(s.surplusKwh * 1.03 - s.surplusSpill)}/日）` : ''}</p>` : '';
  const perKwh = `${surLine}<p class="small geunit">売れた 1 kWh あたり：売電 <b>${s.revPerKwh.toFixed(1)} 円</b>・燃料費 <b>${s.fuelPerKwh.toFixed(1)} 円</b>（損失と捨てた分を含む）</p>${tariffLineHtml(g)}`;
  const hasAcTh = g.plants.some((p) => Gm.PLANTS[p.type].ac && Gm.PLANTS[p.type].coal);
  const startsTxt = s.starts >= 1 ? (econTab === '1d' || s.partial ? Math.round(s.starts) : s.starts.toFixed(1).replace(/\.0$/, '')) : s.starts > 0 ? s.starts.toFixed(1) : '0';

  let saveSub = '';
  const stage = Gm.ctrlStage(g);
  if (stage >= 4) {
    const ed = Gm.edSummary(g);
    const fmtSave = (v) => (v >= 0.5 ? yen(v) : v <= -0.5 ? `−${yen(-v)}` : '0 円');
    const yTot = ed.yesterdayEd + ed.yesterdayHydro + (stage >= 5 ? ed.yesterdayUc : 0);
    const yrTot = ed.yearEd + ed.yearHydro;
    const sm = Math.max(Math.abs(ed.yesterdayEd), Math.abs(ed.yesterdayHydro), stage >= 5 ? Math.abs(ed.yesterdayUc) : 0, 1);
    const peakTxt = ed.peakCutKw >= 500 ? `−${(ed.peakCutKw / 1000).toFixed(1)} MW` : ed.peakCutKw >= 1 ? `−${Math.round(ed.peakCutKw)} kW` : '0 MW';
    const body = `<p class="gbignum">${fmtSave(yTot)}<small>昨日 ・ 1年で ${fmtSave(yrTot)} の見込み</small></p>
      <div class="gsbar"><span>経済負荷配分</span><div class="t"><i style="width:${Math.max(0, (ed.yesterdayEd / sm) * 100).toFixed(1)}%"></i></div><b>${fmtSave(ed.yesterdayEd)}</b></div>
      ${ed.hasHydroData ? `<div class="gsbar"><span>水火力協調</span><div class="t"><i class="h" style="width:${Math.max(0, (ed.yesterdayHydro / sm) * 100).toFixed(1)}%"></i></div><b>${fmtSave(ed.yesterdayHydro)}</b></div>` : ''}
      ${stage >= 5 ? `<div class="gsbar"><span>総合自動給電</span><div class="t"><i style="width:${Math.max(0, (ed.yesterdayUc / sm) * 100).toFixed(1)}%"></i></div><b>${ed.yesterdayUc >= 0.5 ? yen(ed.yesterdayUc) : '0 円'}</b></div>` : ''}
      ${ed.yesterdayEd < 0.5 ? '<p class="small note">昨日は同じ網で火力が 2 機以上同時に動いた時間がなかったので 0 円。2 機以上動くと、増分燃料費（λ）をそろえて節約します。</p>' : ''}
      <p class="small note">${ed.hasHydroData ? `ピークの火力 ${peakTxt} ・ ` : ''}起動費 ${yen(s.startCost)}（${startsTxt}回）</p>
      <p class="small note">${A.esc(Gm.startWhy(g))}</p>`;
    saveSub = subSec('sup-e-save', '給電で得した分', `昨日 ${fmtSave(yTot)}`, body);
  }
  const startFallback = stage < 4 && (s.startCost > 0.5 || hasAcTh)
    ? `<p class="small">起動費 <b>${yen(s.startCost)}</b>（${startsTxt}回）<br><small>${A.esc(Gm.startWhy(g))}</small></p>`
    : '';

  const nOff = s.dssOff >= 1 ? s.dssOff.toFixed(1).replace(/\.0$/, '') : s.dssOff.toFixed(1);
  const dssRow = s.dssOff > 0 ? `<p class="small">毎日の起動停止${info('dss')}：${nOff} 台止めた・起動費 ${yen(s.dssCost)}</p>` : '';

  const pRows = g.plants
    .map((p) => {
      const D = Gm.PLANTS[p.type];
      const ps = s.plants?.[p.id];
      const wasteStr = ps && ps.waste > 0.5 ? `<span class="gneg">${D.ac ? '最低出力の余り（周波数を上げた分）' : '最低出力で捨てた分'} ${kwh(ps.waste)}/日</span>` : '';
      const genStr = ps && ps.gen > 0.5 ? `発電 ${kwh(ps.gen)}/日` : '発電 0 kWh/日';
      return `<div class="geplant"><p class="spread grow"><b>${D.short} ${kw(p.kw)}（${A.esc(Gm.nodeOf(g, p.site).name)}）</b><small>${genStr}</small></p>
        <p class="small">${D.coal ? plantFuelText(g, lc, p) : '燃料なし'}${wasteStr ? `<br>${wasteStr}` : ''}</p>
        ${D.coal ? unitButtons(perfUnitsOf(lc, D.perf)) : ''}</div>`;
    })
    .join('');
  const hasWaste = g.plants.some((p) => (s.plants?.[p.id]?.waste || 0) > 0.5);
  const plantsBody = `${meritOrderHtml(g, lc, s.plants)}${pRows ? subSec('sup-e-plist', '数字で見る', `${g.plants.length}か所`, pRows) : ''}`;

  return `<div class="gecon">
    ${tabs}
    <p class="small note">${span}</p>
    <p class="spread grow"><span>差し引き（1日あたり）</span><b class="${netCls}">${netText}</b></p>
    ${mBars}
    ${startFallback}
    ${dssRow}
    ${subSec('sup-e-power', '電力の行き先', `発電 ${kwh(s.gen)}・売れた ${pPct(s.served)}`, pBar + perKwh)}
    ${saveSub}
    ${g.plants.length ? subSec('sup-e-plants', '発電所ごとの燃料費', `安い順に並べた図${hasWaste ? '・捨てた分あり' : ''}`, plantsBody) : ''}
  </div>`;
}

// 開発者モード：数値を確かめやすいように、1日の収益の内訳と発電所ごとの出力・効率
export function devSupplyHtml(g, lc) {
  const d = Dv.moneyDay(DEV.state.money);
  const rows = g.plants.map((p) => {
    const D = Gm.PLANTS[p.type];
    const out = g.last?.plants[p.id] || 0;
    return `<p class="spread grow"><span>${D.short} ${kw(p.kw)}（${A.esc(Gm.nodeOf(g, p.site).name)}）<small> ${plantState(g, p)}</small></span><small>出力 ${kw(out)}（${pct(p.kw ? out / p.kw : 0)}）${D.coal ? ` ・ 効率 ${(Gm.plantEff(p, lc, g) * 100).toFixed(1)}%` : ''}</small></p>`;
  }).join('');
  return `<div class="gdevbox">
    <p class="spread grow"><span>料金（売電）</span><b>${yen(d.rev)}</b></p>
    <p class="spread grow"><span>燃料費</span><b>−${yen(d.fuel)}</b></p>
    <p class="spread grow"><span>保守費</span><b>−${yen(d.maint)}</b></p>
    <p class="spread grow"><span>修理費</span><b>−${yen(d.repair)}</b></p>
    <p class="spread grow"><span>返済</span><b>−${yen(d.loan)}</b></p>
    <p class="spread grow"><span>利益</span><b class="${d.profit < 0 ? 'gneg' : ''}">${yen(d.profit)}</b></p>
    <h3>発電所ごとの出力・効率</h3>${rows || '<p class="note">発電所がありません</p>'}</div>`;
}

// 1.27.0 川の水：直近 14 日の流量の倍率（地域ごと、1＝平水の線）
const RIVER_COLOR = { pac: 'var(--ghydro)', snow: '#7a5bd0' };
function riverHtml(g, regs) {
  const hist = (g.flow?.hist || []).slice(-14);
  const todayK = (r) => Gm.flowDayK(g, r, g.t) * Gm.flowDroughtK(g, g.t);
  const now = regs.map((r) => `<p class="small"><span class="gdot" style="background:${RIVER_COLOR[r]}"></span>${Gm.FLOW_REGION_NAME[r]}：今日 <b>${Math.round(todayK(r) * 100)}%</b>（${Gm.flowState(todayK(r))}${g.flow?.[r]?.rain ? '・雨' : ''}）</p>`).join('');
  let chart = '<p class="small muted">1日進むごとに、直近 14 日の川の水がたまります。</p>';
  if (hist.length >= 2) {
    const W = 320, H = 110, PL = 34, PR = 8, PT = 10, PB = 18;
    const PW = W - PL - PR, PH = H - PT - PB;
    const yMax = Math.max(1.6, ...hist.flatMap((h) => regs.map((r) => h[r] || 0))) * 1.05;
    const X = (i) => PL + (hist.length === 1 ? 0 : (i / (hist.length - 1)) * PW);
    const Y = (v) => PT + PH - (v / yMax) * PH;
    const ticks = [0, 0.5, 1, 1.5].filter((v) => v <= yMax);
    const grid = ticks.map((v) => `<line x1="${PL}" x2="${W - PR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--line)" ${v === 1 ? 'stroke-dasharray="4 3" stroke-width="1.4"' : ''}/><text x="${PL - 4}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end" class="gedax">${Math.round(v * 100)}%</text>`).join('');
    const lines = regs.map((r) => `<path d="${hist.map((h, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(h[r] || 0).toFixed(1)}`).join(' ')}" fill="none" stroke="${RIVER_COLOR[r]}" stroke-width="2"/>`).join('');
    const xl = `<text x="${PL}" y="${H - 4}" class="gedax">${hist.length}日前</text><text x="${W - PR}" y="${H - 4}" text-anchor="end" class="gedax">今日</text>`;
    chart = `<svg class="gedchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="直近 14 日の川の水">${grid}${lines}${xl}</svg>
      <p class="small gedleg">${regs.map((r) => `<span><i style="background:${RIVER_COLOR[r]}"></i>${Gm.FLOW_REGION_NAME[r]}</span>`).join('')}<span>点線＝100%（平水）</span></p>`;
  }
  return `${now}${chart}${subSec('sup-river-exp', '説明', '', `<p class="small">${Gm.FLOW_WHY}。</p><p class="small">${Gm.FLOW_STATE_WHY}。</p>`)}`;
}
