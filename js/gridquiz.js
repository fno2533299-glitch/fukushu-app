// 動く系統の画面（1.14.5 で gridui.js から分けた）：事故の問題・チュートリアル
// 共有の状態（2つ以上のファイルが書き換える変数）は gridstate.js の U

import * as Gm from './grid.js';
import * as L from './logic.js';
import * as Dv from './griddev.js';
import * as Mn from './gridmenu.js';
import { U } from './gridstate.js';
import { A, bindDevBand, demoNoQuestion, detailOpen, DEV, devBand, drawPanel, enterDemo, G, learningNow, live, onGrid, save, screen, setPanel, store, sync, tutOn, yenShort } from './gridui.js';
import { act, announceDone, band } from './gridfx.js';
import { costRowHtml, goUnit, openSel, pay, sheet, unitButtons, yenPayHtml } from './gridsel.js';
import { closeTownView } from './gridmap.js';

export async function openMotorFromGrid(townId, startMode = 'now') {
  const M = await import('./gridmach.js');
  M.openMotorSheet({
    grid: G(),
    townId,
    startMode,
    unitButtonsHtml: unitButtons(M.SHEET_UNITS),
    onGoUnit: goUnit,
    onOpenConsult: (askId) => openConsultFromGrid(askId),
  });
}

// 1.35.0 発電所を見る（火力）。町を見る・地点の詳細・地点のメニューから
export async function openPlantFromGrid(plantId) {
  const M = await import('./gridplant.js');
  M.openPlantView({
    getGrid: G,
    getLc: learningNow,
    plantId,
    unitButtons,
    onGoUnit: goUnit,
    // 調速機の「設定を変える」：地点の詳細の設備の欄で、その発電所の調速機を開く（1.23.0）
    onGov: (p) => {
      if (!p) return;
      if (U.townView) closeTownView();
      detailOpen.add('facil');
      detailOpen.add(`gov-${p.id}`);
      openSel('node', p.site, true);
      requestAnimationFrame(() => {
        document.querySelector(`[data-dsec="gov-${p.id}"]`)?.scrollIntoView({ block: 'center' });
      });
    },
    // 1.36.0 改造：費用の行と払うボタン（建設と同じ。円が足りなければ社債・肩代わり）
    payHtml: (q) => `${costRowHtml(q, G(), learningNow())}${yenPayHtml(q, G(), learningNow(), '改造する')}`,
    onPayMod: (id, key, mode) => {
      const g = G(), lc = learningNow();
      const q = Gm.quotePlantMod(g, lc, id, key);
      if (!q.ok) return A.toast(q.why);
      const what = `${Gm.nodeOf(g, q.plant.site).name}の${Gm.PLANTS[q.plant.type].short}の改造（${q.mod.name}）`;
      return pay(q, what, () => Gm.startPlantMod(G(), learningNow(), id, key), null, 'plantMod', mode);
    },
    // 1.72.0 地熱の補充井
    payWellHtml: (q) => `${costRowHtml(q, G(), learningNow())}${yenPayHtml(q, G(), learningNow(), '補充井を掘る')}`,
    onPayWell: (id, mode) => {
      const g = G(), lc = learningNow();
      const q = Gm.quoteGeoWell(g, lc, id);
      if (!q.ok) return A.toast(q.why);
      return pay(q, `${Gm.nodeOf(g, q.plant.site).name}の補充井`, () => Gm.startGeoWell(G(), learningNow(), id), null, 'geoWell', mode);
    },
    // 1.48.0 水車の取り替え：費用の行と払うボタン
    paySwapHtml: (q) => `${costRowHtml(q, G(), learningNow())}${yenPayHtml(q, G(), learningNow(), '取り替え工事を始める')}`,
    onPayTurbSwap: (id, to, mode) => {
      const g = G(), lc = learningNow();
      const q = Gm.quoteTurbSwap(g, lc, id, to);
      if (!q.ok) return A.toast(q.why);
      const what = `${Gm.nodeOf(g, q.plant.site).name}の水車の取り替え（${q.turb.name}）`;
      return pay(q, what, () => Gm.startTurbSwap(G(), learningNow(), id, to), null, 'turbSwap', mode);
    },
  });
}

async function refreshConsultUi(msg) {
  await save();
  if (onGrid()) {
    live();
    if (U.panel === 'list') drawPanel(true);
    if (msg) band(msg);
  } else if (msg) {
    A.toast(msg);
  }
}

export async function openConsultListFromGrid(focusModels = false) {
  const M = await import('./gridmach.js');
  M.openConsultListSheet({
    grid: G(),
    focusModels,
    onOpenConsult: (askId) => openConsultFromGrid(askId),
    onSetStandard: async (modelId) => {
      const g = G();
      const r = Gm.setStandardModel(g, modelId);
      if (r.ok) {
        await save();
        live();
      }
      return r;
    },
  });
}

export async function openConsultFromGrid(askId) {
  if (askId === 'try-lift') return openLiftConsultFromGrid(null); // 1.70.0 設計を試すだけ
  const g = G();
  const kind = (g?.mach?.asks || []).find((a) => a.id === askId)?.kind;
  if (kind === 'train') return openTrainConsultFromGrid(askId); // 1.29.0
  if (kind === 'light') return openLightConsultFromGrid(askId); // 1.32.0
  if (kind === 'drive') return openDriveConsultFromGrid(askId); // 1.34.0
  if (kind === 'cell') return openCellConsultFromGrid(askId); // 1.53.0
  if (kind === 'hot') return openHotConsultFromGrid(askId); // 1.55.0
  if (kind === 'lift') return openLiftConsultFromGrid(askId); // 1.70.0
  const M = await import('./gridmach.js');
  M.openConsultSheet({
    grid: g,
    askId,
    unitButtonsHtml: unitButtons(M.SHEET_UNITS),
    onGoUnit: goUnit,
    onSave: async (d, fNet, era) => {
      const r = Gm.saveMachModel(g, d, fNet, era);
      if (r.ok) await save();
      return r;
    },
    onDeliver: async (id, d) => {
      const r = Gm.deliverMach(g, id, d);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の工場に ${r.id} を納めた（相談料 +${yenShort(r.fee)}）`);
      return r;
    },
    onAuto: async (id) => {
      const r = Gm.deliverMachAuto(g, id);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の工場はおまかせ（標準品・見返りなし）で済ませた`);
      return r;
    },
    onSetStandard: async (modelId) => {
      const r = Gm.setStandardModel(g, modelId);
      if (r.ok) {
        await save();
        live();
      }
      return r;
    },
  });
}

// 1.29.0 電鉄の相談（新しい電車の制御装置）
export async function openTrainConsultFromGrid(askId) {
  const T = await import('./gridtrainui.js');
  const g = G();
  T.openTrainConsultSheet({
    grid: g,
    askId,
    unitButtonsHtml: unitButtons(Gm.TRAIN_UNITS),
    onGoUnit: goUnit,
    onSave: async (d) => {
      const r = Gm.saveTrainModel(g, d);
      if (r.ok) await save();
      return r;
    },
    onDeliver: async (id, d) => {
      const r = Gm.deliverTrain(g, id, d);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の電鉄に ${r.id} を納めた（相談料 +${yenShort(r.fee)}・電力 −${r.cut}%）`);
      return r;
    },
    onAuto: async (id) => {
      const r = Gm.deliverTrainAuto(g, id);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の電鉄はおまかせ（抵抗制御・見返りなし）で済ませた`);
      return r;
    },
  });
}

// 1.32.0 照明の相談（商店街の売り場の照明。光束法）
export async function openLightConsultFromGrid(askId) {
  const T = await import('./gridlightui.js');
  const g = G();
  T.openLightConsultSheet({
    grid: g,
    askId,
    unitButtonsHtml: unitButtons(Gm.LIGHT_UNITS),
    onGoUnit: goUnit,
    onSave: async (d) => {
      const r = Gm.saveLightModel(g, d);
      if (r.ok) await save();
      return r;
    },
    onDeliver: async (id, d) => {
      const r = Gm.deliverLight(g, id, d);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の商店街に ${r.id} を納めた（相談料 +${yenShort(r.fee)}・電灯 ${r.cut >= 0 ? '−' : '+'}${Math.abs(r.cut)}%）`);
      return r;
    },
    onAuto: async (id) => {
      const r = Gm.deliverLightAuto(g, id);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の商店街はおまかせ（今の白熱電球のまま・見返りなし）で済ませた`);
      return r;
    },
  });
}

// 1.53.0 肥料工場の相談（水の電気分解の電解槽）
export async function openCellConsultFromGrid(askId) {
  const T = await import('./gridcellui.js');
  const g = G();
  T.openCellConsultSheet({
    grid: g,
    askId,
    unitButtonsHtml: unitButtons(Gm.CELL_UNITS),
    onGoUnit: goUnit,
    onSave: async (d) => {
      const r = Gm.saveCellModel(g, d);
      if (r.ok) await save();
      return r;
    },
    onDeliver: async (id, d) => {
      const r = Gm.deliverCell(g, id, d);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の肥料工場に ${r.id} を納めた（相談料 +${yenShort(r.fee)}${r.surplus ? '・余った電気の契約' : ''}）`);
      return r;
    },
    onAuto: async (id) => {
      const r = Gm.deliverCellAuto(g, id);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の肥料工場はおまかせ（見返りなし）で済ませた`);
      return r;
    },
  });
}

// 1.55.0 染物工場の相談（湯。電熱ボイラとヒートポンプ）
export async function openHotConsultFromGrid(askId) {
  const T = await import('./gridhotui.js');
  const g = G();
  T.openHotConsultSheet({
    grid: g,
    askId,
    unitButtonsHtml: unitButtons(Gm.HOT_UNITS),
    onGoUnit: goUnit,
    onSave: async (d) => {
      const r = Gm.saveHotModel(g, d);
      if (r.ok) await save();
      return r;
    },
    onDeliver: async (id, d) => {
      const r = Gm.deliverHot(g, id, d);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の染物工場に ${r.id} を納めた（相談料 +${yenShort(r.fee)}）。${r.eff}`);
      return r;
    },
    onAuto: async (id) => {
      const r = Gm.deliverHotAuto(g, id);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の染物工場は、今の油のボイラを使い続ける（見返りなし）`);
      return r;
    },
  });
}

// 1.70.0 ビルの相談（エレベーター）。askId がないときは試すだけ
export async function openLiftConsultFromGrid(askId) {
  const T = await import('./gridliftui.js');
  const g = G();
  T.openLiftConsultSheet({
    grid: g,
    askId,
    unitButtonsHtml: unitButtons(Gm.LIFT_UNITS),
    onGoUnit: goUnit,
    onSave: async (d) => {
      const r = Gm.saveLiftModel(g, d);
      if (r.ok) await save();
      return r;
    },
    onDeliver: async (id, d) => {
      const r = Gm.deliverLift(g, id, d);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}のビルに ${r.id} を納めた（相談料 +${yenShort(r.fee)}）。${r.eff}`);
      return r;
    },
    onAuto: async (id) => {
      const r = Gm.deliverLiftAuto(g, id);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}のビルは、歯車つきの標準のエレベーターにした（見返りなし）`);
      return r;
    },
  });
}

// 1.34.0 製紙工場の相談（抄紙機の区画の駆動。ベクトル制御）
export async function openDriveConsultFromGrid(askId) {
  const T = await import('./griddriveui.js');
  const g = G();
  T.openDriveConsultSheet({
    grid: g,
    askId,
    vecOpen: Gm.driveVecOpen(g, learningNow()),
    unitButtonsHtml: unitButtons(Gm.DRIVE_UNITS),
    onGoUnit: goUnit,
    onSave: async (d) => {
      const r = Gm.saveDriveModel(g, d);
      if (r.ok) await save();
      return r;
    },
    onDeliver: async (id, d) => {
      const r = Gm.deliverDrive(g, id, d);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の製紙工場に ${r.id} を納めた（相談料 +${yenShort(r.fee)}・${r.ev.inverter ? `力率 ${r.pf0.toFixed(2)}→${r.pf1.toFixed(2)}` : '力率は今のまま'}）`);
      return r;
    },
    onAuto: async (id) => {
      const r = Gm.deliverDriveAuto(g, id);
      if (!r.ok) return r;
      await refreshConsultUi(`${Gm.nodeOf(g, r.town)?.name || r.town}の製紙工場はおまかせ（直流・速度発電機・見返りなし）で済ませた`);
      return r;
    },
  });
}

export async function openConsultForTownFromGrid(townId, trigger = 'motor') {
  const g = G();
  if (!g || !townId || (g.era || 1) < Gm.MACH_MIN_ERA) return;
  const existing = Gm.askForTown(g, townId);
  if (existing) return openConsultFromGrid(existing.id);
  const ask = Gm.addMachAsk(g, townId, { trigger });
  if (!ask) {
    A.toast('同時に受けられる相談は 2 件までです');
    return openConsultListFromGrid();
  }
  await save();
  if (onGrid()) live();
  return openConsultFromGrid(ask.id);
}

let gridSession = null; // 事故の問題の回答をまとめるセッション（mode「系統」）
// ---- 事故の問題：選択肢4つ。「わからない」は出さない。回答は回答記録（mode「系統」のセッション）に入れる。開発者モードでは残さない ----
export function incidentScreen(id) {
  U.sel = null;
  U.B = null;
  const { S } = A;
  const g = G();
  const inc = g.incidents.find((x) => x.id === id);
  const q = inc && (S.data?.questions.find((x) => x.questionId === inc.qid) || (DEV.demo || DEV.tut ? Dv.demoQuestion(inc.qid) : null)); // 1.67.0 問題データがなくても、デモに入れた問題は出す
  if (inc && !q && DEV.demo) return demoNoQuestion(inc);
  if (!q) return screen('list');
  const order = L.shuffle(q.choices);
  A.show(
    `<header class="top"><button class="back" data-back>‹ 系統</button><h1>事故の対処</h1></header>
    ${devBand()}
    <section class="card gincident"><p class="spread"><b>${A.esc(Gm.INCIDENTS[inc.key].title)}</b><span class="lv lv-${q.level}">${q.level}</span></p><p class="small">${A.esc(inc.what || '')}</p></section>
    ${A.figureHtml(q)}
    <div class="stem">${A.rich(q.stem, { order })}</div>
    <div class="choices">
      ${order.map((c, i) => `<button class="choice" data-choice="${A.esc(c.choiceId)}"><span class="mark">${'ABCD'[i]}</span><span>${A.rich(c.text)}</span></button>`).join('')}
    </div>
    <p class="note center">正しく対処すると被害が小さく、誤ると大きくなります（「わからない」はありません）</p>`,
    () => {
      A.bindFigureZoom();
      bindDevBand();
      A.on('[data-back]', 'click', () => screen('list'));
      A.on('[data-choice]', 'click', (e) => {
        A.primeAudio();
        answerIncident(inc, q, order, e.currentTarget.dataset.choice);
      });
    },
  );
  tutEv('inc:open');
}

export function incidentEffectLine(repairYen, hours) {
  const cost = Math.round(repairYen || 0);
  const h = Math.max(0, Math.round(hours || 0));
  return [cost > 0 ? `修理費 −${yenShort(cost)}` : '', h > 0 ? `修理 あと ${h} 時間` : ''].filter(Boolean).join('・');
}

async function answerIncident(inc, q, order, choiceId) {
  const { S } = A;
  const g = G();
  const now = new Date();
  const correct = choiceId === q.correctChoiceId;
  const result = correct ? '正解' : '不正解';
  // 開発者モードでは回答記録・復習状態・セッションに残さない（正誤だけをゲームに反映する）
  let rec = null;
  if (!DEV.on) {
    if (!gridSession) {
      gridSession = { sessionId: A.uid(), mode: '系統', scope: null, startedAt: now.toISOString(), endedAt: null };
      S.sessions.push(gridSession);
    }
    gridSession.endedAt = now.toISOString();
    const log = { logId: A.uid(), questionId: q.questionId, sessionId: gridSession.sessionId, questionRevision: q.revision, answeredAt: now.toISOString(), result, selectedChoiceId: choiceId };
    rec = { log, state: L.nextReviewState(S.states[q.questionId], q.questionId, result, now, S.settings.intervals), session: gridSession };
  }
  const hadInc50 = !DEV.on && correct ? !!L.achievements(S.logs, S.data, A.achOpts?.()).find((a) => a.id === 'grid-inc-50')?.achievedAt : true;
  const saved = rec ? store.answer(rec) : null;
  const repair0 = g.acc.repair;
  const text = Gm.resolveIncident(g, inc.id, correct);
  const repairDiff = (inc.cost || 0) + (g.acc.repair - repair0);
  const fxLine = incidentEffectLine(repairDiff, Gm.incidentDownHours(g, inc));
  if (correct && A.fx()) A.playNotes([[880, 0], [1318.5, 0.08]]);
  const canConsult = (inc.key === 'motor' || inc.key === 'factoryPf') && inc.town && (g.era || 1) >= Gm.MACH_MIN_ERA && g.loads.some((l) => l.town === inc.town && l.type === 'factory');
  const motorBtn = inc.key === 'motor' && inc.town ? '<button class="btn small primary" data-gomotor>拡大図で見る</button>' : '';
  const consultBtn = canConsult ? `<button class="btn small${inc.key === 'factoryPf' ? ' primary' : ''}" data-goconsult>この工場の相談に行く</button>` : '';
  const extraBtns = motorBtn || consultBtn ? `<p class="gincbtns">${motorBtn}${consultBtn}</p>` : '';
  const motorAct = inc.key === 'motor' && inc.town ? { label: '拡大図で見る', onClick: () => openMotorFromGrid(inc.town, 'start') } : canConsult ? { label: '工場の相談へ', onClick: () => openConsultForTownFromGrid(inc.town, inc.key) } : null;
  A.show(
    `<header class="top"><h1>事故の対処</h1></header>
    ${devBand()}
    <div class="verdict ${correct ? 'ok' : 'ng'}">${correct ? '正しく対処した' : '対処を誤った'}</div>
    <section class="card geffect"><p>${A.esc(text || '')}</p>${fxLine ? `<p class="small">${A.esc(fxLine)}</p>` : ''}${DEV.on ? `<p class="small">${DEV.tut ? '練習の東京' : DEV.demo ? 'デモ' : '開発者モード'}：回答記録には残りません</p>` : correct ? '<p class="small">コイン +100（同じ問題は1日1回まで）</p>' : ''}${extraBtns}</section>
    <div class="choices done">
      ${order.map((c, i) => `<div class="choice ${c.choiceId === q.correctChoiceId ? `correct${correct ? ' flash' : ''}` : c.choiceId === choiceId ? 'wrong' : ''}"><span class="mark">${'ABCD'[i]}</span><span>${A.rich(c.text)}</span></div>`).join('')}
    </div>
    <section class="card expl"><h2>解説</h2><p>${A.rich(q.explanation, { order })}</p></section>
    ${q.trivia ? `<section class="card trivia"><h2>豆知識</h2><p>${A.rich(q.trivia, { order })}</p></section>` : ''}
    <section class="info"><p><b>${A.esc(q.title)}</b></p><p class="src">${A.esc(q.questionId)} 第${q.revision}版 ・ 系統の事故（おまかせ・さっと出題には出ません）</p></section>
    ${unitButtons(Gm.INCIDENTS[inc.key].units)}
    <div class="actions sticky">${S.data ? '<button class="btn" data-report>疑問がある</button>' : ''}<button class="btn primary big" data-next>${g.incidents.length ? '次の事故へ' : '系統に戻る'}</button></div>`,
    () => {
      bindDevBand();
      A.on('[data-report]', 'click', () => A.reportDialog(q));
      A.on('[data-gomotor]', 'click', () => openMotorFromGrid(inc.town, 'start'));
      A.on('[data-goconsult]', 'click', () => openConsultForTownFromGrid(inc.town, inc.key));
      A.on('[data-unitgo]', 'click', (e) => goUnit(e.currentTarget.dataset.unitgo));
      A.on('[data-next]', 'click', async () => {
        await screen(g.incidents.length ? 'list' : null);
        act('incident', { title: Gm.INCIDENTS[inc.key].title, correct, text: fxLine }, motorAct);
        tutEv('inc:back');
      });
    },
  );
  tutEv('inc:answer');
  await saved;
  await save();
  if (rec) {
    await A.syncCollection();
    if (!hadInc50) {
      const inc50 = L.achievements(S.logs, S.data, A.achOpts?.()).find((a) => a.id === 'grid-inc-50');
      if (inc50?.achievedAt) {
        await A.queueGridAch?.(inc50.id);
        A.toast(`実績「${inc50.name}」を達成（+${A.num(inc50.coin)}コイン）`);
      }
    }
  }
}

// ---- 1.5.2 チュートリアル：案内の文字だけ。押す場所だけを明るくし（スポットライト）、近くに吹き出し ----
// 手順は gridmenu.js の TUTORIAL（対象・文・進む条件の配列）。練習の島は本番とは別の系統（kv「gridTutorial」）で、
// 本番の kv「grid」・回答記録・コイン（gachaLog）・称号などには書かない（書き込みはすべて makeStore を通る）。終わったら消す
export const T = { i: 0, hasInc: false, offered: false, fromDemo: false, until: 0, raf: 0, scrolled: -1 };
export async function offerTutorial() {
  if (DEV.on || T.offered) return;
  T.offered = true;
  A.db.delKV(Mn.TUT_KEY); // 途中で閉じたときの練習の島が残っていれば消す
  if (await A.db.getKV(Mn.TUT_SEEN)) return;
  await A.db.putKV(Mn.TUT_SEEN, new Date().toISOString());
  if (Mn.isFreshGrid(A.S.grid)) return startTutorial(); // 動く系統を初めて開いたとき
  // すでに本番の系統がある人には1回だけ聞く
  sheet(
    `<h2>チュートリアル</h2>
    <p>動く系統の動かし方を、練習の東京でひととおり試せます（5分ほど）。本番の系統・コイン・記録は変わりません。</p>
    <div class="gbtns2"><button class="btn" data-later>あとで</button><button class="btn primary" data-tutgo>チュートリアルを見る</button></div>
    <p class="small">あとからでも、経営のパネルの「チュートリアルをもう一度」で見られます。</p>`,
    ({ onAll, close }) => {
      onAll('[data-later]', 'click', close);
      onAll('[data-tutgo]', 'click', () => (close(), startTutorial()));
    },
  );
}
export async function startTutorial() {
  if (DEV.running) return;
  T.fromDemo = DEV.on && DEV.demo; // 1.66.0 デモから始めたときは、終わったらデモに戻る
  if (DEV.on && !DEV.tut) {
    await save(); // 開発者モード・デモからは、その系統を保存してから
    DEV.on = false;
    DEV.demo = false;
  }
  document.querySelector('.modal.gsheet')?.remove();
  DEV.state = Mn.tutorialState(Date.now());
  DEV.key = Mn.TUT_KEY;
  DEV.tut = true;
  DEV.on = true;
  U.summary = null;
  U.B = null;
  U.sel = null;
  U.panel = null;
  U.townView = null;
  Gm.applyLearning(G(), learningNow());
  delete G().eraUp;
  delete G().eraUpFrom;
  T.hasInc = false;
  await save();
  await A.db.putKV(Mn.TUT_SEEN, new Date().toISOString());
  await screen(null);
  tutGo(0);
}
async function endTutorial() {
  if (!DEV.tut) return;
  DEV.on = false;
  DEV.tut = false;
  DEV.key = Dv.DEV_KEY;
  DEV.state = DEV.devState || null;
  document.querySelector('.gtut')?.remove();
  document.querySelector('.modal.gsheet')?.remove();
  await A.db.delKV(Mn.TUT_KEY);
  U.summary = null;
  U.B = null;
  U.sel = null;
  U.panel = null;
  if (T.fromDemo) {
    T.fromDemo = false;
    await enterDemo({ ask: false });
    return band('チュートリアルを終えて、デモの系統に戻った');
  }
  await sync();
  await screen(null);
  band('チュートリアルを終えて、本番の系統に戻った');
}
// 手順の前後にすること（練習の島の時間をとばす・申し込み・事故）
async function tutAction(name) {
  if (name === 'finish') return endTutorial();
  const g = G(), lc = learningNow();
  if ((name === 'toEvening' || name === 'closePanel') && U.panel) setPanel(null);
  if (name === 'closePanel') return;
  const before = Mn.underWork(g);
  const r = Mn.tutorialAction(g, lc, name, (n) => Dv.advance(g, lc, n, DEV.state.money));
  if (name === 'raiseInc') T.hasInc = r.ok;
  await save();
  if (onGrid()) {
    if (name === 'spawnApp' || name === 'raiseInc') live();
    else await screen();
    announceDone(g, before);
  }
}
async function tutGo(i) {
  if (!tutOn()) return;
  T.i = i;
  T.scrolled = -1;
  const st = Mn.TUTORIAL[i];
  if (!st) return endTutorial();
  if (st.need === 'incident' && st.before !== 'raiseInc' && !T.hasInc) return tutGo(i + 1);
  if (st.before) await tutAction(st.before);
  if (st.need === 'incident' && !T.hasInc) return tutGo(i + 1);
  DEV.state.step = i;
  tutDraw();
}
// 画面から知らせる出来事（menu:tk-nihonbashi・branch:build・bmode:plant・built:plant・line:to・panel:list・app:accept・inc:open など）
export function tutEv(name) {
  if (!tutOn()) return;
  const st = Mn.TUTORIAL[T.i];
  if (st?.on === name) setTimeout(() => tutGo(T.i + 1), 60);
}
// デモから始めたチュートリアルでは、戻る先の言葉を「デモ」にする
export const tutWords = (s) => (T.fromDemo ? Mn.tutDemoText(s) : s);
function tutDraw() {
  const st = Mn.TUTORIAL[T.i];
  let el = document.querySelector('.gtut');
  if (!el) {
    el = document.createElement('div');
    el.className = 'gtut';
    document.body.append(el);
  }
  const nextLabel = st.next ? (typeof st.next === 'string' ? st.next : '次へ') : '';
  el.innerHTML = `<div class="gtsh" data-sh="t"></div><div class="gtsh" data-sh="b"></div><div class="gtsh" data-sh="l"></div><div class="gtsh" data-sh="r"></div><div class="gtring" hidden></div>
    <div class="gtbub" role="dialog" aria-live="polite"><p>${A.esc(tutWords(st.text))}</p>
      <div class="gtbtns"><button class="btn small" data-tskip>${st.after === 'finish' ? '' : st.stop || 'とばす'}</button><span class="gtno">${T.i + 1} / ${Mn.TUTORIAL.length}</span>${nextLabel ? `<button class="btn primary small" data-tnext>${A.esc(tutWords(nextLabel))}</button>` : '<span class="gtwait" data-twait hidden></span>'}</div></div>`;
  el.querySelector('[data-tskip]').onclick = () => (st.after === 'finish' ? null : st.stop ? endTutorial() : tutSkipDialog());
  if (st.after === 'finish') el.querySelector('[data-tskip]').hidden = true;
  const nx = el.querySelector('[data-tnext]');
  if (nx)
    nx.onclick = async () => {
      nx.disabled = true;
      if (st.after) await tutAction(st.after);
      if (st.after !== 'finish') tutGo(T.i + 1);
    };
  T.until = Date.now() + 1200;
  tutPlace();
}
function tutSkipDialog() {
  const el = document.querySelector('.gtbub');
  if (!el || el.querySelector('[data-tquit]')) return;
  const box = document.createElement('div');
  box.className = 'gtq';
  box.innerHTML = `<p class="small">チュートリアルをやめて、${T.fromDemo ? 'デモ' : '本番'}の系統に戻りますか。</p><div class="gtbtns"><button class="btn small" data-tstay>続ける</button><button class="btn small primary" data-tquit>やめる</button></div>`;
  el.append(box);
  box.querySelector('[data-tstay]').onclick = () => box.remove();
  box.querySelector('[data-tquit]').onclick = endTutorial;
}
// 1.6.4：地図は画面のまわりまで描くので、地図の中の対象は、画面の地図の枠（.gmid）に入っているものを選び、枠で切った範囲を照らす
function mapClip(el, r) {
  const mid = el.closest('[data-mid]');
  if (!mid || !el.closest('[data-mapwrap]')) return r;
  const m = mid.getBoundingClientRect();
  const x0 = Math.max(r.left, m.left), y0 = Math.max(r.top, m.top), x1 = Math.min(r.right, m.right), y1 = Math.min(r.bottom, m.bottom);
  if (x1 - x0 < 1 || y1 - y0 < 1) return null;
  return { left: x0, top: y0, right: x1, bottom: y1, width: x1 - x0, height: y1 - y0 };
}
function tutTarget(q) {
  const els = [...document.querySelectorAll(q)];
  return els.find((e) => mapClip(e, e.getBoundingClientRect())) || els[0] || null;
}
// スポットライトの位置：対象のまわりだけ穴をあけ、ほかは暗くして押せなくする。吹き出しは対象の上か下
export function tutPlace() {
  const el = document.querySelector('.gtut');
  if (!el || !tutOn()) return;
  const st = Mn.TUTORIAL[T.i];
  if (!st) return;
  const W = window.innerWidth, H = window.innerHeight;
  let tgt = st.target ? tutTarget(st.target) : null;
  if (tgt && T.scrolled !== T.i) {
    T.scrolled = T.i;
    if (tgt.closest('.gsbody, .gbsheet') || !tgt.closest('.gscreen')) tgt.scrollIntoView?.({ block: 'nearest' });
  }
  let r = tgt ? mapClip(tgt, tgt.getBoundingClientRect()) : null;
  if (r && (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W)) r = null;
  const R = Math.round;
  const sh = (k, x, y, w, h) => Object.assign(el.querySelector(`[data-sh="${k}"]`).style, { left: `${R(x)}px`, top: `${R(y)}px`, width: `${Math.max(0, R(x + w) - R(x))}px`, height: `${Math.max(0, R(y + h) - R(y))}px` });
  const ring = el.querySelector('.gtring');
  const bub = el.querySelector('.gtbub');
  const wait = el.querySelector('[data-twait]');
  if (!r) {
    // 対象がない（説明だけ・まだ出ていない）：全体を暗くして、吹き出しを真ん中に
    sh('t', 0, 0, W, H);
    sh('b', 0, 0, 0, 0);
    sh('l', 0, 0, 0, 0);
    sh('r', 0, 0, 0, 0);
    ring.hidden = true;
    bub.style.left = `${Math.round((W - bub.offsetWidth) / 2)}px`;
    bub.style.top = `${Math.round((H - bub.offsetHeight) / 2)}px`;
    bub.style.bottom = 'auto';
    // 押す場所が見つからないまま 1.5 秒たったら、「次へ」で進めるようにする（止まらないように）
    if (st.target && wait && !el.querySelector('[data-tnext]')) {
      clearTimeout(T.lost);
      T.lost = setTimeout(() => {
        const e = tutTarget(st.target);
        if (Mn.TUTORIAL[T.i] !== st || (e && mapClip(e, e.getBoundingClientRect()))) return; // 1.6.4：地図のまわり（画面の外）にあるだけなら、見つからない扱い
        wait.outerHTML = '<button class="btn primary small" data-tnext>次へ</button>';
        el.querySelector('[data-tnext]').onclick = () => tutGo(T.i + 1);
      }, 1500);
    }
  } else {
    const pad = 6;
    const x0 = Math.max(0, r.left - pad), y0 = Math.max(0, r.top - pad), x1 = Math.min(W, r.right + pad), y1 = Math.min(H, r.bottom + pad);
    sh('t', 0, 0, W, y0);
    sh('b', 0, y1, W, H - y1);
    sh('l', 0, y0, x0, y1 - y0);
    sh('r', x1, y0, W - x1, y1 - y0);
    ring.hidden = false;
    Object.assign(ring.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
    const bw = bub.offsetWidth, bh = bub.offsetHeight;
    const cx = (x0 + x1) / 2;
    const left = Math.min(Math.max(12, cx - bw / 2), W - 12 - bw);
    bub.style.left = `${Math.round(left)}px`;
    // 吹き出しの縦の位置：対象のすぐ上か下。地点のメニューに重なるなら、画面の上か下の端へ（ほかのボタンを隠さない）
    const avoid = [[x0, y0, x1, y1], ...[...document.querySelectorAll('.gmenu .gmi')].map((b) => {
      const q = b.getBoundingClientRect();
      return [q.left, q.top, q.right, q.bottom];
    })];
    const hits = (t) => avoid.some(([a, b, c, d]) => left < c && left + bw > a && t < d && t + bh > b);
    const ok = (t) => t >= 8 && t + bh <= H - 8;
    const near = (y0 + y1) / 2 > H / 2 ? [y0 - 12 - bh, y1 + 12] : [y1 + 12, y0 - 12 - bh];
    const far = (y0 + y1) / 2 > H / 2 ? [64, H - bh - 72] : [H - bh - 72, 64];
    const top = [...near, ...far].find((t) => ok(t) && !hits(t)) ?? near.find(ok) ?? H - bh - 8;
    bub.style.top = `${Math.round(Math.min(Math.max(8, top), H - bh - 8))}px`;
    bub.style.bottom = 'auto';
  }
}
// 画面が変わったら（描き直し・パネルのせり上がり）、しばらく位置を追いかける
export function tutFollow() {
  if (!tutOn()) return;
  T.until = Math.max(T.until, Date.now() + 500);
  if (T.raf) return;
  const loop = () => {
    tutPlace();
    T.raf = Date.now() < T.until && tutOn() ? requestAnimationFrame(loop) : 0;
  };
  T.raf = requestAnimationFrame(loop);
}
new MutationObserver(() => tutOn() && tutFollow()).observe(document.body, { childList: true, subtree: true });
window.addEventListener('resize', () => tutOn() && tutFollow());
