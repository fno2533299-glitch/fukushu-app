// 知識マップの道（1.50.0）：ほかの科目の知識を使う問題に正解すると、2つの町の間に道ができる
// 材料は問題の tags（科目名の配列）・subjectId と回答記録だけ。道そのものは保存しない（計算だけ。logic.js は import しない）

// 資格の町は試験ごとに1つ（科目や回では分けない）
export const EXAM_TOWNS = [
  { prefix: 'rikugi1-', key: 'x:rikugi1', name: '1陸技', x: 66, y: 670 },
  { prefix: 'kokuso-', key: 'x:kokuso', name: '国総 工学', x: 150, y: 674 },
  { prefix: 'denken3-', key: 'x:denken3', name: '電験3種', x: 236, y: 668 },
  { prefix: 'denken2-', key: 'x:denken2', name: '電験2種', x: 312, y: 672 },
];
export const EXAM_REGION = { id: 'exam', name: '資格', lx: 190, ly: 636, pts: [[24, 632], [150, 622], [262, 626], [352, 634], [354, 700], [280, 716], [130, 718], [26, 704]] };

export const townKey = (subjectId) => EXAM_TOWNS.find((t) => subjectId.startsWith(t.prefix))?.key || subjectId;
export function townName(data, key) {
  return EXAM_TOWNS.find((t) => t.key === key)?.name || data?.subjects?.find((s) => s.subjectId === key)?.name || key;
}
// 向きは区別しない
export const roadKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// 全部の道：道のキー → { a, b, ids, total }。ids は廃止の問題も入れる（もらったコインが減らないように）。total は出題中の数
const cache = new WeakMap();
export function roadsOf(data) {
  if (!data?.questions) return new Map();
  const hit = cache.get(data.questions);
  if (hit && hit.subjects === data.subjects && hit.n === data.questions.length) return hit.roads;
  const game = new Set((data.subjects || []).filter((s) => s.gameOnly).map((s) => s.subjectId));
  const byName = new Map((data.subjects || []).map((s) => [s.name, s.subjectId]));
  const roads = new Map();
  for (const q of data.questions) {
    if (game.has(q.subjectId)) continue;
    const from = townKey(q.subjectId);
    const seen = new Set();
    for (const t of q.tags || []) {
      const sid = byName.get(t); // 問題データにない科目名（力学 など）は飛ばす
      if (!sid || game.has(sid)) continue;
      const to = townKey(sid);
      if (to === from || seen.has(to)) continue;
      seen.add(to);
      const key = roadKey(from, to);
      if (!roads.has(key)) {
        const [a, b] = key.split('|');
        roads.set(key, { a, b, ids: [], total: 0 });
      }
      const r = roads.get(key);
      r.ids.push(q.questionId);
      if (q.status === '出題中') r.total++;
    }
  }
  cache.set(data.questions, { subjects: data.subjects, n: data.questions.length, roads });
  return roads;
}

// 見つけた道：道のキー → { a, b, found, total, foundAt }。1回でも「正解」した問題がある道だけ（誘導ありの正解も数える）
export function foundRoads(data, logs) {
  const first = new Map(); // questionId → いちばん早い正解の日時
  for (const l of logs || []) {
    if (l.result !== '正解') continue;
    const was = first.get(l.questionId);
    if (!was || l.answeredAt < was) first.set(l.questionId, l.answeredAt);
  }
  const res = new Map();
  if (!first.size) return res;
  for (const [key, r] of roadsOf(data)) {
    const at = r.ids.map((id) => first.get(id)).filter(Boolean).sort();
    if (at.length) res.set(key, { a: r.a, b: r.b, found: at.length, total: r.total, foundAt: at[0] });
  }
  return res;
}

// before にはなく after にはある道（見つけた順）
export function newRoads(data, before, after) {
  const had = foundRoads(data, before);
  return [...foundRoads(data, after)].filter(([k]) => !had.has(k)).map(([key, r]) => ({ key, ...r })).sort((x, y) => x.foundAt.localeCompare(y.foundAt));
}

// 「見つけた道 n ／ m」の m：出題中の問題がある道と、見つけた道を合わせた数
export function roadCount(data, found) {
  let m = 0;
  for (const [key, r] of roadsOf(data)) if (r.total > 0 || found.has(key)) m++;
  return m;
}
