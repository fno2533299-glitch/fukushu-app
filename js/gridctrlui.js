// 動く系統の画面（1.15.0）：給電指令所と保安通信（指令所・マイクロ波の詳細、建設カード、発電所・線の詳細の 1 行、地図の回線の層）
// 計算は gridctrl.js（grid.js から Gm.xxx で読む）。共有の状態は gridstate.js の U

import * as Gm from './grid.js';
import { U } from './gridstate.js';
import { A, G, kw, learningNow, save, syncSheet, yen, yenShort } from './gridui.js';
import { act } from './gridfx.js';
import { drawMap, hoursText, linePath } from './gridmap.js';
import { drawDetail, enterBuild, lineCircuitStatus, openSel, optDialog, unitButtons, whyHtml } from './gridsel.js';
import { removeDialog } from './griddetail.js';

const building0 = (g) => !g.ctrl || g.ctrl.readyAt > g.t;
const nm = (g, id) => A.esc(Gm.nodeOf(g, id)?.name || id);
const ERA_NAME = (n) => Gm.ERAS[n - 1]?.name || '';
const dChip = (k, v, cls = '') => `<span class="gschip${cls ? ` ${cls}` : ''}">${k} <b>${v}</b></span>`;
const sec = (label, summary, body, open = false) => `<details class="gdsec"${open ? ' open' : ''}><summary>${label}${summary ? `<span class="v">${summary}</span>` : ''}</summary><div class="in">${body}</div></details>`;
const plantName = (g, p) => `${nm(g, p.site)}の${A.esc(Gm.PLANTS[p.type].short)} ${kw(p.kw)}`;
const stageUnits = (lc, S) => {
  const T = lc.tables || Gm.gridTables(null);
  return (S.gates || []).flatMap((k) => T.gate[k] || []);
};

// ---- 指令所の詳細（共通の下シート。U.sel = { kind: 'ctrl', id: 町 }） ----
export function ctrlPanel(g, lc) {
  const c = g.ctrl;
  if (!c) return { title: '給電指令所', html: '<p class="note">指令所はありません（建設のパネル、または変電所のある町の「建設」から）</p>' };
  const t = g.t;
  const stage = c.stage || 0;
  const reach = stage >= 1 && !building0(g) ? g.last?.ctrlReach : Gm.ctrlReach(g, t, { preview: true }); // 段 0・工事中は道だけ見せる
  const building = c.readyAt > t;
  const S = Gm.CTRL_STAGES;
  const q = Gm.quoteCtrlStage(g, lc);
  // 段の表
  const rows = S.map((s, n) => {
    if (n === 0) return '';
    const done = stage >= n;
    const doing = c.doing?.stage === n;
    const isNext = n === stage + 1;
    let right = '';
    if (done) right = n === stage ? '<b>いまの段</b>' : '済み';
    else if (doing) right = `改造中（あと ${hoursText(Math.max(1, c.doing.until - t))}）`;
    else if (s.future) right = `この先の時代・単元で開く（${ERA_NAME(s.era)}〜）`;
    else if (isNext && q.ok) right = `${yen(q.cost)} ・ ${s.days}日`;
    else if (isNext) right = `${A.esc(q.why || '')}${q.cost ? `（${yen(q.cost)} ・ ${s.days}日）` : ''}`;
    else right = `${ERA_NAME(s.era)}〜`;
    const units = isNext && !q.ok && q.gates ? unitButtons(stageUnits(lc, s)) : '';
    const hist = n === 4 && Gm.modeOf(g) === 'history'
      ? '<small class="gfact">史実：1960〜1962年</small>'
      : n === 5 && Gm.modeOf(g) === 'history'
        ? '<small class="gfact">史実：1967年12月末、東北電力の総合自動給電装置が運用に入った。AFC（昭和38・39・41年）と経済負荷配分（ELD、昭和40年）をオンラインで一体にした（S50）</small>'
        : n === 6 && Gm.modeOf(g) === 'history'
          ? `<small class="gfact">史実：${A.esc(Gm.VQC_HIST)}</small>`
          : '';
    const vqcStat = n === 6 && done
      ? `<small>届いている変電所 ${g.subs.filter((x) => x.readyAt <= t && x.downUntil <= t && Gm.ctrlLinked5(g, 'sub', x, reach)).length} か所・きょうの自動操作 ${c.vqcDay === Math.floor(t / 24) ? c.vqcMoves || 0 : 0} 回</small>`
      : '';
    return `<div class="row${n === stage ? ' now' : ''}"><span><b>段 ${n}「${A.esc(s.name)}」</b>${s.what ? `<small>${A.esc(s.what)}</small>` : ''}${vqcStat}${hist}${units}</span><small>${right}</small></div>`;
  }).join('');
  const stageBtn = !building && !c.doing && q.ok ? `<button class="btn primary gwide" data-ctrlstage>段 ${q.stage}「${A.esc(S[q.stage].name)}」に改造する（${yen(q.cost)}・${S[q.stage].days}日）</button>` : '';
  // つながった発電所
  const ps = g.plants;
  const linked = ps.filter((p) => Gm.ctrlLinked(g, 'plant', p, reach));
  const plantRows = ps.length
    ? ps.map((p) => {
        const via = Gm.linkVia(g, p.site, reach);
        if (via) {
          const m5 = Gm.ctrlLinked5(g, 'plant', p, reach);
          const s5Txt = stage >= 5 || c.doing?.stage === 5
            ? `・${m5 ? '段 5：マイクロ波でつながっている' : '電力線搬送だけ（段 5 は届かない）'}`
            : '';
          const addM = !m5 && (stage >= 5 || c.doing?.stage === 5) && (g.era || 1) >= Gm.MICRO.era
            ? `<p class="gunits"><button class="btn small" data-addmicro="${p.site}">マイクロ波を建てる（指令所から）</button></p>`
            : '';
          return `<div class="gnodeplant"><p class="spread grow"><span>${plantName(g, p)}</span><small>${stage >= 1 ? 'つながっている' : '回線あり（段 1 から効く）'}（${via}${s5Txt}）</small></p>${addM}</div>`;
        }
        const btns = noReachButtons(g, lc, p);
        return `<div class="gnodeplant"><p class="spread grow"><span>${plantName(g, p)}</span><small class="gneg">回線がない</small></p>${btns}</div>`;
      }).join('')
    : '<p class="small">発電所はまだない</p>';
  // AFC
  let afcBody = '';
  if (stage >= 3 || q.stage === 3) {
    const afcPs = g.plants.filter((p) => Gm.AFC_TYPES.includes(p.type) || Gm.isVs(p));
    const room = (g.last?.nets || []).reduce((a, n) => a + (n.afc?.room || 0), 0);
    const now = (g.last?.nets || []).reduce((a, n) => a + (n.afc?.kw || 0), 0);
    afcBody = `<p class="small">AFC を受け持つのは、指令所とつながった調整池式・ダムと、くみ上げている間の可変速揚水（ふつうの揚水・流れ込みは受け持たない）。受け持てる量は、周波数の単元の定着で増える（余裕 ×（0.5 ＋ 0.5 × 定着））。負荷遮断・全域停電は、瞬時の落ち込みなのでガバナの領分（AFC は遅い制御）。</p>
      ${afcPs.length ? afcPs.map((p) => `<p class="spread grow"><span>${plantName(g, p)}</span><small>${Gm.ctrlLinked(g, 'plant', p, reach) && stage >= 3 ? 'AFC を受け持つ' : Gm.ctrlLinked(g, 'plant', p, reach) ? '段 3 から受け持つ' : '<span class="gneg">受け持てない（回線がない）</span>'}</small></p>`).join('') : '<p class="small">受け持てる発電所がまだない</p>'}
      ${stage >= 3 ? `<p class="small">いま：余裕 ${kw(room)}${now > 0.5 ? ` ・ 周波数を戻した量 ${kw(now)}` : ''}</p>` : ''}
      <p class="small">${A.esc(Gm.AFC_WHY)}。</p>${unitButtons(Gm.AFC_UNITS)}`;
  }
  // マイクロ波の回線
  const links = g.links || [];
  const linkRows = links.length
    ? links.map((k) => `<p class="spread grow"><button class="link" data-golink="${k.id}">${A.esc(Gm.linkName(g, k))}</button><small>${Math.round(k.km)} km ・ ${linkState(g, k)}</small></p>`).join('')
    : `<p class="small">まだない${(g.era || 1) >= Gm.MICRO.era ? '（地点のメニューの「線を引く」→「マイクロ波」から）' : `（${ERA_NAME(Gm.MICRO.era)}から）`}</p>`;
  const carriers = g.lines.filter((l) => Gm.carrierOn(l, Infinity));
  const status = building ? `工事中（あと ${hoursText(c.readyAt - t)}）` : c.doing ? `段 ${stage}（段 ${c.doing.stage} に改造中・あと ${hoursText(Math.max(1, c.doing.until - t))}）` : `段 ${stage}`;
  const chips = [dChip('状態', status), dChip('つながった発電所', `${linked.length}／${ps.length}`), dChip('電力線搬送', `${carriers.length} 本`), dChip('マイクロ波', `${links.length} 本`)];
  return {
    title: `${nm(g, c.site)}の給電指令所`,
    html: `<div class="gchips-d">${chips.join('')}</div>
      <p class="small">指令所の効果が届くのは、<b>指令所と回線（電力線搬送・マイクロ波）でつながった</b>発電所・変電所・線だけ。電力線搬送は安いが、線が止まると回線も止まる。マイクロ波は高いが、線の事故では切れない。指令所には非常用の電源があり、町が停電しても止まらない。</p>
      ${building ? '' : '<button class="btn primary gwide" data-goboard>系統盤を見る</button><p class="small">自分の系統を、日本列島の形に並べた盤で見る。線の流れと使用率、町の電圧、停電がひと目でわかる。</p>'}
      ${building ? '' : `<div class="gctrlrows">${rows}</div>${stageBtn}`}
      ${sec('つながった発電所', `${linked.length}／${ps.length}`, plantRows, true)}
      ${afcBody ? sec('AFC（自動周波数調整）', stage >= 3 ? '段 3' : '次の段', afcBody) : ''}
      ${sec('マイクロ波の回線', `${links.length} 本`, linkRows)}
      ${sec('指令所を撤去', '', `<p class="small">建物の費用の 30% が収益に戻る（段の改造費は戻らない）。</p><button class="btn small" data-rmctrl>撤去する</button>`)}`,
    bind: ({ onAll }) => {
      onAll('[data-goboard]', 'click', async () => (await import('./gridboardui.js')).openBoard({ getGrid: G, lineStatus: lineCircuitStatus, onGo: (kind, id) => openSel(kind, id, true) }));
      onAll('[data-ctrlstage]', 'click', async () => {
        const r = Gm.startCtrlStage(G(), learningNow());
        if (!r.ok) return A.toast(r.why);
        await save();
        act('ctrlStage', { stage: r.stage, days: r.days, cost: r.cost });
        drawDetail(true);
      });
      bindReachButtons(onAll);
      onAll('[data-golink]', 'click', (e) => openSel('link', e.currentTarget.dataset.golink, true));
      onAll('[data-rmctrl]', 'click', () => removeDialog('ctrl', G().ctrl?.id));
    },
  };
}
// 届いていない発電所：近くの線に搬送を付けるボタン／マイクロ波を建てるボタン
function noReachButtons(g, lc, p) {
  if (!g.ctrl) return '';
  const btns = [];
  const t = g.t;
  const near = g.lines.filter((l) => (l.a === p.site || l.b === p.site) && Gm.lineKvOk(l) && !l.opts?.carrier);
  for (const l of near.slice(0, 2)) {
    const qo = Gm.quoteLineOpt(g, lc, l.id, 'carrier');
    btns.push(`<button class="btn small" data-addcarrier="${l.id}">${A.esc(Gm.lineName(g, l))}に電力線搬送を付ける${qo.ok ? `（${A.num(qo.cost)} コイン${qo.yen > 0 ? `＋${yenShort(qo.yen)}` : ''}）` : ''}</button>`);
  }
  const withC = g.lines.filter((l) => (l.a === p.site || l.b === p.site) && Gm.carrierOn(l, Infinity) && !Gm.carrierUp(l, t));
  const why = withC.length ? `<p class="small">電力線搬送の付いた線（${withC.map((l) => A.esc(Gm.lineName(g, l))).join('・')}）が止まっている・工事中。</p>` : near.length || g.lines.some((l) => l.a === p.site || l.b === p.site) ? '' : '<p class="small">この発電所につながる線がない。</p>';
  if ((g.era || 1) >= Gm.MICRO.era) btns.push(`<button class="btn small" data-addmicro="${p.site}">マイクロ波を建てる（指令所から）</button>`);
  if (!near.length && !btns.length) return `${why}<p class="small">66 kV 以上の交流の線に電力線搬送を付けられる（線の「対策を足す」）。</p>`;
  return `${why}<p class="gunits">${btns.join('')}</p>`;
}
export function bindReachButtons(onAll) {
  onAll('[data-addcarrier]', 'click', (e) => optDialog(e.currentTarget.dataset.addcarrier));
  onAll('[data-addmicro]', 'click', (e) => {
    const g = G();
    const to = e.currentTarget.dataset.addmicro;
    if (!g.ctrl) return;
    enterBuild('link', 'micro', g.ctrl.site, true);
    if (U.B?.kind === 'link' && U.B.from && Gm.quoteLink(g, learningNow(), { a: U.B.from, b: to }).ok) {
      U.B.to = to;
      drawMap();
      syncSheet();
    }
  });
}
export function linkState(g, k) {
  const t = g.t;
  if (k.readyAt > t) return `工事中（あと ${hoursText(k.readyAt - t)}）`;
  if (k.downUntil > t) return `<span class="gneg">${A.esc(k.downWhy || '停止')}で停止（あと ${Math.max(1, k.downUntil - t)}時間）</span>`;
  return `使用中${k.divers ? '・スペースダイバーシティ' : ''}`;
}

// ---- マイクロ波の回線の詳細（U.sel = { kind: 'link', id }） ----
export function linkPanel(g, lc, id) {
  const k = (g.links || []).find((x) => x.id === id);
  if (!k) return { title: 'マイクロ波の回線', html: '<p class="note">ありません</p>' };
  const perYear = Gm.fadeRate(g, lc, k) * Gm.YEAR_DAYS;
  const hist = (k.a === 'sendai' && k.b === 'aizu') || (k.a === 'aizu' && k.b === 'sendai');
  const reach = g.last?.ctrlReach;
  const linkedNow = Gm.ctrlLinked(g, 'link', k, reach);
  return {
    title: A.esc(Gm.linkName(g, k)),
    html: `<div class="gchips-d">${dChip('長さ', `${k.km.toFixed(1)} km`)}${dChip('無人中継所', `${k.relays}か所`)}${dChip('状態', linkState(g, k))}</div>
      <p class="small">2 点を電波で直接結ぶ保安通信の回線。<b>送電線の事故・脱調・全域停電では止まらない</b>。止まるのはフェージングのときだけ（1 年に ${perYear.toFixed(1)} 回ほど${k.divers ? '・スペースダイバーシティで半分' : ''}・台風の間 ${Gm.FADE.typhoonK} 倍。止まると ${Gm.FADE.hours} 時間）。無人中継所は ${Gm.MICRO.relayKm} km ごと（費用に含め、地図には描かない）。</p>
      <p class="small">指令所：${linkedNow ? 'つながっている' : g.ctrl ? 'つながっていない（両端のどちらかが指令所から届くと、回線として使える）' : 'まだない'}</p>
      ${hist ? '<p class="small gfact">史実：1953年3月、東北電力が仙台〜会津若松でマイクロ波の保安通信を実用化（2 GHz 帯・144 km・23回線。羽山・霊山・五万堂山の無人中継所は国内初）（出典 S45）</p>' : ''}
      ${unitButtons(Gm.INCIDENTS.fading.units)}
      ${sec('撤去', '', '<button class="btn small" data-rmlink>この回線を撤去</button>')}`,
    bind: ({ onAll }) => {
      onAll('[data-rmlink]', 'click', () => removeDialog('link', id));
    },
  };
}

// ---- 発電所・線・地点の詳細に足す行 ----
export function plantCtrlLine(g, p) {
  if (!g.ctrl) return '';
  const stage = Gm.ctrlStage(g);
  const via = Gm.linkVia(g, p.site);
  let s = stage < 1 ? '指令所：まだ効いていない（段 1「給電所」から）' : via ? `指令所：つながっている（${via}${stage >= 5 && !Gm.ctrlLinked5(g, 'plant', p) ? '・段 5 は届かない' : ''}）` : '指令所：つながっていない（回線がない）';
  const role = Gm.afcRole(g, p);
  if (role === 'on') s += ` ・ AFC を受け持つ（${p.type === 'pumped' ? 'くみ上げている間だけ' : '指令所とつながっている'}）`;
  else if (role === 'off') s += ' ・ AFC は受け持てない（回線がない）';
  return `<p class="small gctrlline">${s}${stage >= 1 && !via ? ' <button class="link" data-goctrl>指令所を見る</button>' : ''}</p>`;
}
export function lineCtrlLine(g, l) {
  if (Gm.LINES[l.kind].dc) return '';
  const t = g.t;
  const parts = [];
  if (Gm.carrierOn(l, Infinity)) parts.push(l.optAt?.carrier > t ? `電力線搬送：工事中（あと ${hoursText(l.optAt.carrier - t)}）` : Gm.carrierUp(l, t) ? '電力線搬送：通じている（線が全回線止まると、通信も止まる）' : '<span class="gneg">電力線搬送：線が止まっているので通じない</span>');
  else if (Gm.lineKvOk(l) && (g.era || 1) >= Gm.LINE_OPTS.carrier.era) parts.push('電力線搬送：なし（「対策を足す」で付けられる）');
  if (g.ctrl) parts.push(Gm.ctrlStage(g) < 1 ? '指令所：まだ効いていない（段 1 から）' : Gm.ctrlLinked(g, 'line', l) ? '指令所：つながっている' : '指令所：つながっていない');
  return parts.length ? `<p class="small gctrlline">${parts.join(' ・ ')}</p>` : '';
}
export function nodeCtrlRows(g, id) {
  const t = g.t;
  let h = '';
  if (g.ctrl?.site === id) {
    const c = g.ctrl;
    h += `<h3>給電指令所</h3><p class="spread grow"><button class="link" data-goctrl>給電指令所（段 ${c.stage || 0}）</button><small>${c.readyAt > t ? `工事中（あと ${hoursText(c.readyAt - t)}）` : c.doing ? `段 ${c.doing.stage} に改造中` : '指令所の詳細へ'}</small></p>`;
  }
  const ks = (g.links || []).filter((k) => k.a === id || k.b === id);
  if (ks.length) h += `<h3>マイクロ波の回線</h3>${ks.map((k) => `<p class="spread grow"><button class="link" data-golink="${k.id}">${A.esc(Gm.linkName(g, k))}</button><small>${linkState(g, k)}</small></p>`).join('')}`;
  return h;
}
export function bindCtrlLinks(onAll) {
  onAll('[data-goctrl]', 'click', () => G().ctrl && openSel('ctrl', G().ctrl.site, true));
  onAll('[data-golink]', 'click', (e) => openSel('link', e.currentTarget.dataset.golink, true));
}

// ---- 建設カード（建設モードの下シート） ----
export function ctrlBuildCard(g, lc, { costRowHtml }) {
  const q = Gm.quoteCtrl(g, lc, { town: U.B.town });
  return {
    q,
    title: `${nm(g, U.B.town)}に<br>給電指令所`,
    price: q.ok ? costRowHtml(q) : whyHtml(q),
    notes: '',
    perf: `<p class="small">系統に 1 か所。完成すると段 0（建物だけ）。収益（円）で段を上げると、<b>回線（電力線搬送・マイクロ波）でつながった設備にだけ</b>効く。</p>
      <p class="small">段 1「給電所」：故障の停止時間 −20% ・ 段 2「遠方監視制御」（戦後復興〜）：水力の保守費 −30% ・ 段 3「AFC」（戦後復興〜）：調整池式・ダムが周波数のずれを 0 に戻す ・ 段 4「経済運用計算機」（高度成長〜）：等増分燃料費で配分・水火力協調 ・ 段 5「総合自動給電」（高度成長〜）：マイクロ波でつながった設備に、起動費を見る起動停止・γ の自動・停電の復旧短縮。</p>
      <p class="small">指令所には非常用の電源があるので、町が停電しても止まらない。保守費は 1 日に建設費の 0.08%（ほかの設備と同じ）。</p>`,
    what: '給電指令所',
    doBuild: () => Gm.buildCtrl(g, lc, { town: U.B.town }),
  };
}
export function linkBuildCard(g, lc, { costRowHtml }) {
  const q = Gm.quoteLink(g, lc, { a: U.B.from, b: U.B.to });
  const km = q.km ?? Gm.distKm(g, U.B.from, U.B.to);
  const relays = Gm.relaysOf(km);
  const perYear = Gm.fadeRate(g, lc, { divers: false }) * Gm.YEAR_DAYS;
  const hist = [U.B.from, U.B.to].sort().join('|') === 'aizu|sendai';
  return {
    q,
    title: `${nm(g, U.B.from)} 〜 ${nm(g, U.B.to)}<br><small>マイクロ波の回線</small>`,
    price: q.ok ? costRowHtml(q) : whyHtml(q),
    notes: g.ctrl ? '' : '<div class="gswarn">まだ給電指令所がない。指令所から回線でたどって届く地点だけに、指令所の効果が届く。</div>',
    perf: `<p class="small">直線 ${km.toFixed(1)} km（${Gm.MICRO.maxKm} km まで。海を越えてもよい）・ 無人中継所 ${relays}か所（${Gm.MICRO.relayKm} km ごと。費用に含める）。端局 2 か所＋距離＋中継所の費用に時代の倍率を掛けてコインと円を計算（定着で最大 20% 値引き）。</p>
      <p class="small">送電線と別の道なので、<b>線の事故・脱調・全域停電では止まらない</b>。止まるのはフェージング（1 年に ${perYear.toFixed(1)} 回ほど・台風の間 ${Gm.FADE.typhoonK} 倍・止まると ${Gm.FADE.hours} 時間）。</p>
      ${hist ? '<p class="small gfact">史実の道：1953年3月、仙台〜会津若松 144 km（無人中継所 3 か所）（S45）。</p>' : ''}`,
    what: `マイクロ波 ${Math.round(km)} km`,
    doBuild: () => Gm.buildLink(g, lc, { a: U.B.from, b: U.B.to }),
  };
}

// ---- 地図：回線の層（ふだんは描かない。指令所・回線・搬送付きの線の詳細を開いている間と、回線の建設モードの間だけ） ----
export function commShown(g) {
  if (U.B) return U.B.kind === 'link' || U.B.kind === 'ctrl';
  if (!U.sel) return false;
  if (U.sel.kind === 'ctrl' || U.sel.kind === 'link') return true;
  if (U.sel.kind === 'line' && U.sel.detail) return Gm.carrierOn(g.lines.find((l) => l.id === U.sel.id), Infinity);
  return false;
}
export function commSvg(g, P) {
  if (!commShown(g)) return '';
  const t = g.t;
  let s = '';
  for (const l of g.lines) {
    if (!Gm.carrierOn(l, Infinity)) continue;
    const a = P.get(l.a), b = P.get(l.b);
    if (!a || !b) continue;
    const L2 = linePath(a, b, l.route, false);
    s += `<path d="${L2.d}" class="gcommbg"/><path d="${L2.d}" class="gcarrier${Gm.carrierUp(l, t) ? '' : ' down'}"/>`;
  }
  for (const k of g.links || []) {
    const a = P.get(k.a), b = P.get(k.b);
    if (!a || !b) continue;
    const down = k.readyAt <= t && k.downUntil > t;
    const d = `M${a.x.toFixed(1)},${a.y.toFixed(1)} L${b.x.toFixed(1)},${b.y.toFixed(1)}`;
    s += `<path d="${d}" class="gcommbg"/><path d="${d}" class="gmicro${down ? ' down' : ''}"${k.readyAt > t ? ' opacity=".5"' : ''}/>`;
  }
  if (g.ctrl) {
    const c = P.get(g.ctrl.site);
    if (c) s += `<circle cx="${c.x.toFixed(1)}" cy="${(c.y - 13).toFixed(1)}" r="4" class="gctrlmk"/>`;
    {
      const reach = Gm.ctrlStage(g) >= 1 ? g.last?.ctrlReach : Gm.ctrlReach(g, t, { preview: true });
      const sites = new Set(g.plants.filter((p) => p.readyAt <= t && !Gm.ctrlLinked(g, 'plant', p, reach)).map((p) => p.site));
      for (const id of sites) {
        const p = P.get(id);
        if (!p) continue;
        const x = p.x + 9, y = p.y - 9;
        s += `<path d="M${(x - 3).toFixed(1)},${(y - 3).toFixed(1)} L${(x + 3).toFixed(1)},${(y + 3).toFixed(1)} M${(x + 3).toFixed(1)},${(y - 3).toFixed(1)} L${(x - 3).toFixed(1)},${(y + 3).toFixed(1)}" class="gnoreach"/>`;
      }
    }
  }
  return s ? `<g class="gcomm" aria-hidden="true">${s}</g>` : '';
}
// 撤去のシートの名前
export const ctrlRemoveName = (g, kind, x) => (kind === 'ctrl' ? `${Gm.nodeOf(g, x.site)?.name || ''}の給電指令所` : Gm.linkName(g, x));
