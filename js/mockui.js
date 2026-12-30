// 模試の画面（1.80.0）：始める前の説明・問題・一覧・結果・見直し。計算は mock.js
import * as M from './mock.js';

let X = null; // app.js から受け取る部品
let timer = null;
let last = 0;
let savedAt = 0;
let reviewBack = null;

export function init(deps) {
  X = deps;
  document.addEventListener('visibilitychange', () => {
    if (!running()) return;
    if (document.hidden) save();
    else last = Date.now();
  });
}

export const running = () => timer != null;
const label = (x) => `${x.problem}${x.sub ? ` ${x.sub}` : ''}`;
const partOf = (x) => (x.sub ? 'B問題' : 'A問題');
const save = () => ((savedAt = Date.now()), X.db.putKV('mock', X.S.mock));
const qOf = (id) => X.S.data.questions.find((q) => q.questionId === id);
const mins = (ms) => Math.round(ms / 60000);

// ---- 入口 ----

// 途中の模試（ホームの上に出す）
export function homeBand() {
  const m = X.S.mock;
  if (!m) return '';
  return `<button class="mapcard mockband" data-mockgo><span class="spread"><b>${X.esc(m.subject)}の模試のつづき</b><span class="go">つづける ›</span></span>
    <span class="small">${X.esc(m.examName)} ・ ${m.items.filter(M.answered).length} / ${m.items.length}問 ・ 残り ${M.clockText(M.remainMs(m))}</span></button>`;
}
export const bindHome = () => X.on('[data-mockgo]', 'click', resume);

// 記録の「試験」タブの、回ごとの行
export function rowHtml(key) {
  const paper = M.mockPapers(X.S.data).get(key);
  if (!paper) return '';
  const cur = X.S.mock?.key === key;
  const past = M.mockHistory(X.S.sessions, key).slice(0, 3);
  return `<div class="mockrow"><button class="btn small ${cur ? 'primary' : ''}" data-mock="${X.esc(key)}">${cur ? `模試のつづき（残り ${M.clockText(M.remainMs(X.S.mock))}）` : `模試：通しで解く（${paper.items.length}問・${paper.minutes}分）`}</button>
    ${past.map((s) => `<button class="link" data-mockrec="${X.esc(s.sessionId)}">${dateText(s)} ${s.mock.score}点 ›</button>`).join('')}</div>`;
}
export function bindRows() {
  X.on('[data-mock]', 'click', (e) => {
    const key = e.currentTarget.dataset.mock;
    if (X.S.mock?.key === key) return resume();
    startSheet(M.mockPapers(X.S.data).get(key));
  });
  X.on('[data-mockrec]', 'click', (e) => pastScreen(e.currentTarget.dataset.mockrec));
}
const dateText = (s) => {
  const d = new Date(s.endedAt || s.startedAt);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

function sheet(html, handlers) {
  const dlg = document.createElement('div');
  dlg.className = 'modal';
  dlg.innerHTML = `<div class="sheet mocksheet">${html}</div>`;
  document.body.append(dlg);
  for (const [sel, fn] of Object.entries(handlers)) {
    dlg.querySelector(sel).onclick = () => {
      dlg.remove();
      fn?.();
    };
  }
}

function startSheet(paper) {
  const a = paper.items.filter((x) => !x.sub).length;
  const b = new Set(paper.items.filter((x) => x.sub).map((x) => x.problem)).size;
  sheet(
    `<h2>${X.esc(paper.subject)}の模試</h2>
    <p class="small">${X.esc(paper.examName)}</p>
    <ul>
      <li>A問題 ${a}問と B問題 ${b}問（(a)(b) つき）、${paper.minutes}分。${paper.full}点満点で、合格の基準は ${paper.pass}点</li>
      <li>採点するまで、正解と解説は出ない。小問の誘導とまとめもなし</li>
      <li>どの問題からでも解ける。B問題の (b) は、(a) に答えると開く（(b) の文に (a) の答えが出てくるので、開いたら (a) は直せない）</li>
      <li>途中でやめても、つづきから解ける。閉じている間は時間が止まる</li>
      <li>本番は電卓を使える（関数電卓はだめ）。電卓と紙を用意しよう</li>
    </ul>
    ${X.S.mock ? `<p class="warn">途中の模試（${X.esc(X.S.mock.examName)}）があります。新しく始めると、途中の分は消えます。</p>` : ''}
    <div class="actions"><button class="btn" data-no>やめておく</button><button class="btn primary big" data-ok>始める</button></div>`,
    {
      '[data-no]': null,
      '[data-ok]': async () => {
        X.S.mock = M.newMock(paper, X.S.data, { id: X.uid() });
        await save();
        run();
      },
    },
  );
}

function resume() {
  if (M.mockUsable(X.S.mock, X.S.data)) return run();
  sheet(
    `<h2>つづきから解けません</h2><p>問題データが新しくなって、途中の模試と合わなくなりました。途中の分を消して、新しく始めてください。</p>
    <div class="actions"><button class="btn" data-no>戻る</button><button class="btn primary" data-ok>途中の分を消す</button></div>`,
    { '[data-no]': null, '[data-ok]': async () => ((X.S.mock = null), await X.db.delKV('mock'), X.home()) },
  );
}

// ---- 時計 ----

function run() {
  last = Date.now();
  stop();
  timer = setInterval(tick, 1000);
  questionScreen();
}
function stop() {
  clearInterval(timer);
  timer = null;
}
function tick() {
  const m = X.S.mock;
  const now = Date.now();
  // 画面を閉じている間（iPhone では時計そのものが止まる）は数えない
  if (!document.hidden) m.usedMs += Math.min(now - last, 3000);
  last = now;
  const el = document.querySelector('[data-mclock]');
  if (el) el.textContent = `残り ${M.clockText(M.remainMs(m))}`;
  if (M.isTimeUp(m)) return finish();
  if (!m.warned && M.remainMs(m) <= M.WARN_MS) {
    m.warned = true;
    X.toast('残り10分');
  }
  if (now - savedAt > 10000) save();
}
async function pause() {
  stop();
  await save();
  X.home();
}
async function finish() {
  stop();
  document.querySelectorAll('.modal, .zoom').forEach((el) => el.remove());
  await X.finishMock(X.S.mock, M.gradeMock(X.S.mock, X.S.data));
}

const bar = (left) => `<header class="quizbar mockbar"><span>${left}</span><span class="clock" data-mclock>残り ${M.clockText(M.remainMs(X.S.mock))}</span><button class="btn small" data-mpause>中断</button></header>`;

// ---- 問題 ----

function go(i) {
  if (!M.canOpen(X.S.mock, i)) return;
  const wasOpen = X.S.mock.items[i].seen;
  const a = X.S.mock.items[i - 1];
  const open = () => {
    M.openItem(X.S.mock, i);
    save();
    questionScreen();
  };
  // (b) を初めて開くとき：(a) が直せなくなる
  if (!wasOpen && X.S.mock.items[i].sub === '(b)' && a?.problem === X.S.mock.items[i].problem) {
    return sheet(
      `<h2>(b) を開きますか？</h2><p>(b) の問題文には (a) の答えが出てくるので、開くと (a) の答えは直せなくなります。</p>
      <div class="actions"><button class="btn" data-no>まだ開かない</button><button class="btn primary" data-ok>(b) を開く</button></div>`,
      { '[data-no]': null, '[data-ok]': open },
    );
  }
  open();
}

function questionScreen() {
  const m = X.S.mock;
  const i = m.idx;
  M.openItem(m, i);
  const x = m.items[i];
  const q = qOf(x.questionId);
  const locked = M.isLocked(m, i);
  const order = x.order.map((id) => q.choices.find((c) => c.choiceId === id));
  X.show(
    `${bar(`<b>${X.esc(label(x))}</b> <span class="small">${partOf(x)} ${x.points}点</span>`)}
    ${X.figureHtml(q)}
    <div class="stem">${X.rich(q.stem, { order })}</div>
    <div class="choices">
      ${order.map((c, k) => `<button class="choice ${x.ans === c.choiceId ? 'picked' : ''}" data-mc="${X.esc(c.choiceId)}" aria-pressed="${x.ans === c.choiceId}" ${locked ? 'disabled' : ''}><span class="mark">${'ABCD'[k]}</span><span>${X.rich(c.text)}</span></button>`).join('')}
    </div>
    ${locked ? '<p class="note">(b) を開いたので、この答えは直せません</p>' : ''}
    <div class="mocksub"><button class="btn ${x.ans === null ? 'on' : ''}" data-midk aria-pressed="${x.ans === null}" ${locked ? 'disabled' : ''}>わからない</button><button class="btn ${x.flag ? 'on' : ''}" data-mflag aria-pressed="${x.flag}">あとで見直す</button></div>
    <div class="actions sticky"><button class="btn" data-mprev ${i ? '' : 'disabled'}>前へ</button><button class="btn" data-mlist>一覧</button><button class="btn primary" data-mnext>${i < m.items.length - 1 ? '次へ' : '一覧へ'}</button></div>`,
    () => {
      X.bindFigureZoom();
      const mark = () => {
        document.querySelectorAll('[data-mc]').forEach((b) => {
          b.classList.toggle('picked', b.dataset.mc === x.ans);
          b.setAttribute('aria-pressed', b.dataset.mc === x.ans);
        });
        for (const [sel, on] of [['[data-midk]', x.ans === null], ['[data-mflag]', x.flag]]) {
          const b = document.querySelector(sel);
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', on);
        }
        save();
      };
      X.on('[data-mc]', 'click', (e) => (M.setAnswer(m, i, e.currentTarget.dataset.mc), mark()));
      X.on('[data-midk]', 'click', () => (M.setAnswer(m, i, null), mark()));
      X.on('[data-mflag]', 'click', () => ((x.flag = !x.flag), mark()));
      // 前へ・次へは、まだ開かない (b)（(a) に答えていない）を飛ばす
      const step = (d) => {
        let k = i + d;
        while (m.items[k] && !M.canOpen(m, k)) k += d;
        return m.items[k] ? go(k) : listScreen();
      };
      X.on('[data-mprev]', 'click', () => step(-1));
      X.on('[data-mnext]', 'click', () => step(1));
      X.on('[data-mlist]', 'click', listScreen);
      X.on('[data-mpause]', 'click', pause);
    },
  );
}

function listScreen() {
  const m = X.S.mock;
  const blank = m.items.filter((x) => !M.answered(x)).length;
  const flags = m.items.filter((x) => x.flag).length;
  X.show(
    `${bar('<b>問題の一覧</b>')}
    <div class="mocklist">${m.items
      .map((x, i) => {
        const st = !M.canOpen(m, i) ? '(a) のあと' : !M.answered(x) ? 'まだ' : x.ans === null ? 'わからない' : '答えた';
        return `<button class="btn ${M.answered(x) ? 'done' : ''}" data-mi="${i}" ${M.canOpen(m, i) ? '' : 'disabled'}>${X.esc(label(x))}<small>${st}${x.flag ? '・見直す' : ''}</small></button>`;
      })
      .join('')}</div>
    <p class="note center">${blank ? `まだ答えていない問題 ${blank}問` : '全部答えました'}${flags ? ` ・ あとで見直す ${flags}問` : ''}</p>
    <div class="actions sticky"><button class="btn" data-mback>問題に戻る</button><button class="btn primary big" data-mend>採点する</button></div>`,
    () => {
      X.on('[data-mi]', 'click', (e) => go(Number(e.currentTarget.dataset.mi)));
      X.on('[data-mback]', 'click', questionScreen);
      X.on('[data-mpause]', 'click', pause);
      X.on('[data-mend]', 'click', () =>
        sheet(
          `<h2>採点しますか？</h2><p>${blank ? `まだ答えていない問題が ${blank}問あります（0点で数えます）。` : ''}採点すると、答えは直せません。残り時間は ${M.clockText(M.remainMs(m))} です。</p>
          <div class="actions"><button class="btn" data-no>まだ解く</button><button class="btn primary" data-ok>採点する</button></div>`,
          { '[data-no]': null, '[data-ok]': finish },
        ),
      );
    },
  );
}

// ---- 結果（endSession の結果画面と、過去の結果の両方で使う） ----

export function scoreHtml(rec) {
  const m = rec.mock;
  const sum = (part) => m.items.filter((x) => partOf(x) === part);
  const part = (p) => `${p} ${sum(p).reduce((s, x) => s + (x.result === '正解' ? x.points : 0), 0)} / ${sum(p).reduce((s, x) => s + x.points, 0)}点`;
  const pct = (n) => Math.min(100, (n / m.full) * 100);
  const blank = m.items.filter((x) => x.result === '無回答').length;
  return `<section class="card mockscore">
      <p class="small">${X.esc(m.examName)} ・ ${X.esc(m.subject)}</p>
      <p class="mockpt"><b>${m.score}</b> / ${m.full}点</p>
      <span class="ebar"><i class="g" style="width:${pct(m.score)}%"></i><b class="pass" style="left:${pct(m.pass)}%"></b></span>
      <p>${m.score >= m.pass ? `<b class="ok">合格の基準（${m.pass}点）に届いた</b>` : `合格の基準（${m.pass}点）まで あと<b>${m.pass - m.score}</b>点`}</p>
      <p class="small">${part('A問題')} ・ ${part('B問題')}</p>
      <p class="small">${m.timeUp ? '時間切れ' : `かかった時間 ${mins(m.usedMs)}分`}（${mins(m.limitMs)}分まで）${blank ? ` ・ 答えなかった問題 ${blank}問` : ''}</p>
    </section>
    ${unitsHtml(m)}`;
}

function unitsHtml(m) {
  const rate = m.pass / m.full;
  const now = M.unitScores(m.items, X.S.data, rate);
  const all = M.latestItems(X.S.sessions, m);
  const sums = new Map(M.unitScores(all.items, X.S.data, rate).map((u) => [u.unitId, u]));
  const row = (u) => {
    const t = all.n > 1 ? sums.get(u.unitId) : null;
    const plus = M.plusUnitId(X.S.data, u.unitId);
    const n = X.S.settings.quickSize;
    return `<div class="mockunit"><p class="spread"><b>${X.esc(X.shortName(X.unitName(u.unitId)))}</b><span>${u.got} / ${u.full}点</span></p>
      <span class="ebar"><i class="g" style="width:${u.rate * 100}%"></i></span>
      ${t ? `<p class="small">模試 ${all.n}回分を合わせると ${t.got} / ${t.full}点</p>` : ''}
      ${u.weak ? `<p class="mockbtns"><button class="btn small" data-mocksum="${X.esc(u.unitId)}">まとめ</button><button class="btn small" data-mockunit="${X.esc(u.unitId)}">過去問${n}問</button>${plus ? `<button class="btn small" data-mockunit="${X.esc(plus)}">補強${n}問</button>` : ''}</p>` : ''}</div>`;
  };
  const weak = now.filter((u) => u.weak);
  const rest = now.filter((u) => !u.weak);
  return `<section class="card"><h2>弱い単元</h2>${weak.length ? `<p class="small">取れた点が ${Math.round(rate * 100)}% より少ない単元（弱い順）</p>${weak.map(row).join('')}` : '<p>なし。どの単元も合格の割合に届いています</p>'}</section>
    ${rest.length ? `<section class="card"><h2>できた単元</h2>${rest.map(row).join('')}</section>` : ''}`;
}

const MARK = { 正解: ['ok', '○'], 不正解: ['ng', '×'], わからない: ['idk', '？'], 無回答: ['idk', '－'] };
export function itemsHtml(rec) {
  return `<section class="card"><h2>問題ごとの結果</h2><p class="small">押すと、解説を見られます</p><ul class="resultlist mockitems">${rec.mock.items
    .map((x, i) => `<li><button data-mockq="${i}"><b class="${MARK[x.result][0]}" aria-label="${x.result}">${MARK[x.result][1]}</b><span class="no">${X.esc(label(x))}</span><span>${X.esc(qOf(x.questionId)?.title || '（今はない問題）')}</span></button></li>`)
    .join('')}</ul></section>`;
}
export function bindResult(rec, back = () => pastScreen(rec.sessionId)) {
  X.on('[data-mockq]', 'click', (e) => ((reviewBack = back), reviewScreen(rec, Number(e.currentTarget.dataset.mockq))));
  X.on('[data-mocksum]', 'click', (e) => X.summaryScreen(e.currentTarget.dataset.mocksum, { via: 'mock', onBack: back }));
  X.on('[data-mockunit]', 'click', (e) => X.startUnit(X.unitSubjectId(e.currentTarget.dataset.mockunit), e.currentTarget.dataset.mockunit));
}

function pastScreen(sessionId) {
  const rec = X.S.sessions.find((s) => s.sessionId === sessionId);
  X.S.session = null;
  X.show(
    `<header class="top"><button class="back" data-back>‹ 試験</button><h1>模試の結果</h1></header>
    <p class="note center">${dateText(rec)} に解いた分</p>
    ${scoreHtml(rec)}${itemsHtml(rec)}`,
    () => {
      X.on('[data-back]', 'click', () => X.recordScreen('exam'));
      bindResult(rec);
    },
  );
}

function reviewScreen(rec, i) {
  const x = rec.mock.items[i];
  const q = qOf(x.questionId);
  if (!q) return X.toast('この問題は、いまの問題データにありません');
  const order = x.order.map((id) => q.choices.find((c) => c.choiceId === id)).filter(Boolean);
  const move = (d) => reviewScreen(rec, i + d);
  X.show(
    `<header class="top"><button class="back" data-back>‹ 結果</button><h1>${X.esc(label(x))}</h1></header>
    <div class="verdict ${MARK[x.result][0]}">${x.result === '正解' ? '正解！' : x.result}</div>
    ${X.figureHtml(q)}
    <div class="stem">${X.rich(q.stem, { order })}</div>
    <div class="choices done">${order
      .map((c, k) => `<div class="choice ${c.choiceId === q.correctChoiceId ? 'correct' : c.choiceId === x.choiceId ? 'wrong' : ''}"><span class="mark">${'ABCD'[k]}</span><span>${X.rich(c.text)}</span></div>`)
      .join('')}</div>
    ${X.explainHtml(q, order)}
    <div class="actions sticky"><button class="btn" data-report>疑問がある</button><button class="btn" data-mv="-1" ${i ? '' : 'disabled'}>前へ</button><button class="btn primary" data-mv="1" ${i < rec.mock.items.length - 1 ? '' : 'disabled'}>次へ</button></div>`,
    () => {
      X.bindFigureZoom();
      X.bindExplain();
      X.on('[data-back]', 'click', () => reviewBack());
      X.on('[data-report]', 'click', () => X.reportDialog(q));
      X.on('[data-mv]', 'click', (e) => move(Number(e.currentTarget.dataset.mv)));
    },
  );
}
