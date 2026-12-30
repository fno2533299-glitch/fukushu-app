// 模試（1.80.0）：外部試験の1回分を、本番と同じ問題数・時間で通しで解く。画面のない計算だけ（画面は mockui.js）
// 途中の模試は kv「mock」に1つだけ、終わった模試は sessions（mode：'模試'）の mock に残す
import { activeQuestions, paperKey, shuffle } from './logic.js';

// 本番の試験時間（分）。ここにある試験・科目だけ模試にする
// 電験3種 電力：90分・A問題14問（各5点）・B問題3問（(a)(b) 各5点）・満点100点・合格の基準60点
//（試験センターの「令和8年度 上期試験 受験案内」と、同じ回の問題・解答の配点。2026-12-30 確認。CBT も筆記も同じ）
const MINUTES = [{ re: /^denken3-\d{6}$/, subject: '電力', minutes: 90 }];
export const minutesOf = (examId, subject) => MINUTES.find((m) => m.subject === subject && m.re.test(examId))?.minutes || null;

export const MOCK_MODE = '模試';
export const WARN_MS = 10 * 60000; // 残り10分で1回知らせる
const noOf = (problem) => Number(String(problem || '').match(/\d+/)?.[0] || 0);
const subOf = (blank) => String(blank || '').match(/^\([a-z]\)$/)?.[0] || '';

// 模試にできる回：時間が分かっていて、満点の分まで問題がそろっているもの。Map（paperKey → paper）
export function mockPapers(data) {
  const out = new Map();
  const qs = activeQuestions(data).filter((q) => q.examItem);
  for (const ex of data?.exams || []) {
    for (const p of ex.papers || []) {
      const minutes = minutesOf(ex.examId, p.subject);
      if (!minutes) continue;
      const key = paperKey({ examId: ex.examId, ...p });
      const items = qs
        .filter((q) => paperKey(q.examItem) === key)
        .map((q) => ({ questionId: q.questionId, problem: q.examItem.problem, sub: subOf(q.examItem.blank), points: q.examItem.points }))
        .sort((a, b) => noOf(a.problem) - noOf(b.problem) || a.sub.localeCompare(b.sub));
      if (items.reduce((s, x) => s + x.points, 0) !== p.full) continue;
      out.set(key, { key, examId: ex.examId, examName: ex.name, year: p.year, subject: p.subject, full: p.full, pass: p.pass, minutes, items });
    }
  }
  return out;
}

// 新しい模試。ans：undefined＝まだ、null＝わからない、文字＝選んだ選択肢。order は選択肢の並び（途中で変えない）
export function newMock(paper, data, { id, now = new Date(), rng = Math.random }) {
  const byId = new Map(data.questions.map((q) => [q.questionId, q]));
  const { items, minutes, ...head } = paper;
  return {
    id, ...head,
    limitMs: minutes * 60000, usedMs: 0, startedAt: now.toISOString(), idx: 0, warned: false,
    items: items.map((x) => ({ ...x, order: shuffle(byId.get(x.questionId).choices.map((c) => c.choiceId), rng), seen: false, flag: false })),
  };
}

// 問題データが変わって続けられない（問題がない・選択肢が違う）と false
export function mockUsable(mock, data) {
  const byId = new Map(activeQuestions(data).map((q) => [q.questionId, q]));
  return mock.items.every((x) => {
    const ids = byId.get(x.questionId)?.choices.map((c) => c.choiceId);
    return ids && ids.length === x.order.length && ids.every((c) => x.order.includes(c));
  });
}

export const answered = (x) => x.ans !== undefined;
const isPair = (a, b) => !!a && !!b && a.problem === b.problem && a.sub === '(a)' && b.sub === '(b)';
// 改題した (b) の問題文には、(a) の答えが書いてあることが多い。(b) は (a) に答えてから開き、開いたら (a) は直せない
export const canOpen = (mock, i) => !isPair(mock.items[i - 1], mock.items[i]) || answered(mock.items[i - 1]);
export const isLocked = (mock, i) => isPair(mock.items[i], mock.items[i + 1]) && mock.items[i + 1].seen;

export function openItem(mock, i) {
  if (!mock.items[i] || !canOpen(mock, i)) return false;
  mock.idx = i;
  mock.items[i].seen = true;
  return true;
}
// 同じものをもう一度選ぶと、答えを消す
export function setAnswer(mock, i, ans) {
  const x = mock.items[i];
  if (isLocked(mock, i)) return false;
  if (x.ans === ans) delete x.ans;
  else x.ans = ans;
  return true;
}

export const remainMs = (mock) => Math.max(0, mock.limitMs - mock.usedMs);
export const isTimeUp = (mock) => mock.usedMs >= mock.limitMs;
export function clockText(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// 採点。result：正解・不正解・わからない・無回答
export function gradeMock(mock, data) {
  const byId = new Map(data.questions.map((q) => [q.questionId, q]));
  const items = mock.items.map((x) => {
    const right = byId.get(x.questionId)?.correctChoiceId;
    const result = !answered(x) ? '無回答' : x.ans === null ? 'わからない' : x.ans === right ? '正解' : '不正解';
    return { questionId: x.questionId, problem: x.problem, sub: x.sub, points: x.points, order: x.order, choiceId: x.ans ?? null, result };
  });
  return {
    key: mock.key, examName: mock.examName, year: mock.year, subject: mock.subject, full: mock.full, pass: mock.pass,
    limitMs: mock.limitMs, usedMs: Math.min(mock.usedMs, mock.limitMs), timeUp: isTimeUp(mock), score: scoreOf(items), items,
  };
}
export const scoreOf = (items) => items.reduce((s, x) => s + (x.result === '正解' ? x.points : 0), 0);

// 単元ごとの点（弱い順）。weak：取れた割合が合格点の割合より低い
export function unitScores(items, data, passRate) {
  const byId = new Map(data.questions.map((q) => [q.questionId, q]));
  const m = new Map();
  for (const x of items) {
    const q = byId.get(x.questionId);
    if (!q) continue;
    if (!m.has(q.unitId)) m.set(q.unitId, { unitId: q.unitId, got: 0, full: 0 });
    const u = m.get(q.unitId);
    u.full += x.points;
    if (x.result === '正解') u.got += x.points;
  }
  return [...m.values()]
    .map((u) => ({ ...u, rate: u.got / u.full, weak: u.got / u.full < passRate }))
    .sort((a, b) => a.rate - b.rate || b.full - b.got - (a.full - a.got) || a.unitId.localeCompare(b.unitId));
}

// 終わった模試（新しい順）
export const mockHistory = (sessions, key = null) =>
  sessions.filter((s) => s.mode === MOCK_MODE && s.mock && (!key || s.mock.key === key)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
// 同じ科目の模試の、回ごとの最新だけを合わせた問題（1回では1単元1〜5問しかないので、合わせて見る）
export function latestItems(sessions, mock) {
  const seen = new Set();
  const out = [];
  let n = 0;
  for (const s of mockHistory(sessions)) {
    if (s.mock.subject !== mock.subject || s.mock.key.split('-')[0] !== mock.key.split('-')[0] || seen.has(s.mock.key)) continue;
    seen.add(s.mock.key);
    out.push(...s.mock.items);
    n++;
  }
  return { n, items: out };
}

// 同じ単元の、補強の科目の単元（「電験3種 電力」→「電験3種 電力 補強」）。なければ null
export function plusUnitId(data, unitId) {
  const s = data.subjects.find((x) => x.units.some((u) => u.unitId === unitId));
  const plus = s && data.subjects.find((x) => x.name === `${s.name} 補強`);
  const name = s?.units.find((u) => u.unitId === unitId).name;
  const u = plus?.units.find((x) => x.name === name);
  return u && activeQuestions(data).some((q) => q.unitId === u.unitId) ? u.unitId : null;
}
