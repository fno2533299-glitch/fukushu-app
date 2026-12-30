// 設定の画面（1.74.0）：項目の一覧と、描き方・押したときの動き。値はすべて S.settings（kv「settings」）
// 項目の形：{ id, kind, label, note?, get(st), set(st, v), show?(st), after?(st, v), … }。note・opts は、文字列・一覧そのものか (st) => … のどちらでもよい
//   switch（入／切）・seg（選ぶボタン。opts = { 値: 名前 }）・num（min・max・step・unit）・range（min・max・step・unit）・text・btns（押すと after(st, 値)）・link（押すと act(go)）
// 音の項目は sound.js の SOUND_ITEMS（音の仕組みの側で足す）。系統の「経営」→「そのほか」も、同じ項目を同じ部品で出す
import { QUOTA_MIN, QUOTA_MAX } from './logic.js';
import { SOUND_ITEMS } from './sound.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const val = (x, st) => (typeof x === 'function' ? x(st) : x);

export const SCHEMES = { auto: '自動', light: '明るい', dark: '暗い' };
export const TEXT_SIZES = { normal: '標準', large: '大きめ', xlarge: '特大' };
export const THEMES = { simple: 'シンプル', fx: '演出あり' };

const onOff = (id, label, note) => ({ id, kind: 'switch', label, note, get: (st) => st[id] !== false, set: (st, v) => (st[id] = v) });
const count = (id, label, min, max, note, unit = '問') => ({ id, kind: 'num', label, note, min, max, unit, get: (st) => st[id], set: (st, v) => (st[id] = v) });

// 系統の表示（経営の「そのほか」と同じ 3 つ）
export const GRID_ITEMS = [
  onOff('gridMini', '小さなグラフ', '直近24時間の需要と、電源の出力'),
  onOff('gridTerrain', '地形と景色', '山地・平野の色分け、県境、田畑や市街地'),
  onOff('gridMapAnim', '地図の動き', '工場の煙・運搬船・電車など'),
];

// env：画面の側から渡すもの { target, plan, data, has, version }（文字列と、問題データがあるか）と、choose(選んだあとの動き)
export function settingGroups(env, on = {}) {
  return [
    {
      id: 'study',
      name: '学習',
      items: [
        ...(env.has ? [{ id: 'target', kind: 'link', label: '出題対象', note: env.target, go: 'target' }] : []),
        count('dailyQuota', '毎日の問題数', QUOTA_MIN, QUOTA_MAX, '達成すると、宝箱が届く'),
        count('quickSize', 'さっと出題', 1, 20, 'ホームの1問目と、マップの単元から解くとき'),
        { ...count('questionsPerSet', '1セット', 1, 50, env.plan), below: true },
        count('sessionMinutes', '時間の目安', 1, 60, 'この時間がたつと、お知らせが出る', '分'),
        {
          id: 'intervals',
          kind: 'text',
          label: '再出題の間隔（日）',
          note: '正解するたびに、次の間隔へ進む',
          get: (st) => st.intervals.join(','),
          set: (st, v) => {
            const a = String(v).split(/[,、\s]+/).filter(Boolean).map(Number);
            if (!a.length || !a.every((n) => Number.isInteger(n) && n > 0)) return '「1,3,7,14,30」のように正の整数をカンマで区切ってください';
            st.intervals = a;
          },
        },
        onOff('autoSummary', '初めての単元はまとめから', '切ると、すぐに問題を出す'),
        onOff('memoLamp', 'メモのランプ', '問題の画面の下に出る、2進数などのメモ'),
      ],
    },
    {
      id: 'look',
      name: '見た目',
      items: [
        { id: 'scheme', kind: 'seg', label: '画面の明るさ', note: '自動：端末の設定に合わせる', opts: SCHEMES, get: (st) => (SCHEMES[st.scheme] ? st.scheme : 'auto'), set: (st, v) => (st.scheme = v), after: on.look },
        { id: 'textSize', kind: 'seg', label: '文字の大きさ', note: '動く系統の画面は、いつも標準', opts: TEXT_SIZES, get: (st) => (TEXT_SIZES[st.textSize] ? st.textSize : 'normal'), set: (st, v) => (st.textSize = v), after: on.look },
        {
          id: 'theme',
          kind: 'seg',
          label: 'テーマ',
          note: (st) => (st.theme === 'fx' ? '正解すると光り、短い音が鳴る。結果の画面も少し派手に' : '出題中の演出なし'),
          opts: THEMES,
          get: (st) => (st.theme === 'fx' ? 'fx' : 'simple'),
          set: (st, v) => (st.theme = v),
          after: on.theme,
        },
      ],
    },
    { id: 'sound', name: '音', items: SOUND_ITEMS },
    {
      id: 'grid',
      name: '動く系統',
      nav: '系統',
      items: [
        ...GRID_ITEMS,
        ...(env.has ? [{ id: 'tutorial', kind: 'link', label: 'チュートリアル', note: '練習の東京で、動かし方をひととおり（5分ほど）', go: 'tutorial' }] : []),
        { id: 'demo', kind: 'link', label: 'デモ', note: 'コイン無制限・早送りつき。記録には残らない', go: 'demo' },
      ],
    },
    { id: 'data', name: 'データ', items: [{ id: 'data', kind: 'link', label: 'データ管理', note: env.data, go: 'data' }] },
    {
      id: 'app',
      name: 'アプリ',
      items: [
        { id: 'guide', kind: 'link', label: '使い方', go: 'guide' },
        { id: 'howto', kind: 'link', label: '操作のしかた', note: '動く系統の押す所を、画面の絵で', go: 'howto' },
        { id: 'changelog', kind: 'link', label: '更新履歴', note: `いまの版 ${env.version || ''}`, go: 'changelog' },
        { id: 'a2hs', kind: 'link', label: 'ホーム画面に追加する方法', go: 'a2hs' },
        { id: 'about', kind: 'link', label: 'このアプリについて', go: 'about' },
        { id: 'reset', kind: 'link', label: '設定を初めの値に戻す', note: '出題対象と学習の記録は、そのまま', go: 'reset' },
      ],
    },
  ];
}

// 初めの値に戻しても残すもの：出題対象（科目・単元・レベル・段階解放）と、付けている称号
const KEEP = ['levelEnabled', 'unlockThreshold', 'subjectTarget', 'unitTarget', 'titleId'];
export const keptOnReset = (st) => Object.fromEntries(KEEP.filter((k) => k in st).map((k) => [k, st[k]]));

// 数の項目：空欄・数でないものは今の値のまま、範囲の外は端に
export function clampNum(item, raw, cur) {
  const n = Math.round(Number(raw));
  return String(raw).trim() === '' || !Number.isFinite(n) ? cur : Math.min(item.max, Math.max(item.min, n));
}

// ---- 描く ----
function rowInner(it, st) {
  if (it.show && !it.show(st)) return '';
  const id = esc(it.id), v = it.get?.(st), note = val(it.note, st), nid = `set-n-${id}`;
  const small = note ? `<small id="${nid}">${esc(note)}</small>` : '';
  const name = `<span class="setname"><b>${esc(it.label)}</b>${it.below ? '' : small}</span>`; // below：説明が長いときは、行の下に幅いっぱいで
  const lab = `aria-label="${esc(it.label)}"${note ? ` aria-describedby="${nid}"` : ''}`;
  if (it.kind === 'switch') return `<label class="setline">${name}<input type="checkbox" role="switch" class="setsw" data-set="${id}" ${v ? 'checked' : ''}></label>`;
  if (it.kind === 'link') return `<button type="button" class="setline setgo" data-setgo="${esc(it.go)}">${name}<i aria-hidden="true">›</i></button>`;
  if (it.kind === 'num')
    return `<div class="setline">${name}<span class="setnum"><button type="button" data-setstep="${id}" data-d="-1" aria-label="${esc(it.label)}を減らす" ${v <= it.min ? 'disabled' : ''}>−</button><input type="number" inputmode="numeric" min="${it.min}" max="${it.max}" data-set="${id}" value="${esc(v)}" ${lab}><em>${esc(it.unit || '')}</em><button type="button" data-setstep="${id}" data-d="1" aria-label="${esc(it.label)}を増やす" ${v >= it.max ? 'disabled' : ''}>＋</button></span></div>${it.below ? `<p class="setbelow">${small}</p>` : ''}`;
  if (it.kind === 'text') return `<div class="setline">${name}<input type="text" class="settext" autocomplete="off" data-set="${id}" value="${esc(v)}" ${lab}></div>`;
  if (it.kind === 'range')
    return `<div class="setline setcol">${name}<span class="setrange"><input type="range" min="${it.min}" max="${it.max}" step="${it.step || 1}" data-set="${id}" value="${esc(v)}" ${lab}><output>${esc(v)}${esc(it.unit || '')}</output></span></div>`;
  const opts = Object.entries(val(it.opts, st) || {});
  if (it.kind === 'btns') return `<div class="setline setcol">${name}<span class="setbtns">${opts.map(([k, n]) => `<button type="button" class="btn small" data-setbtn="${id}" data-v="${esc(k)}">${esc(n)}</button>`).join('')}</span></div>`;
  return `<div class="setline setcol">${name}<span class="setseg${opts.length > 4 ? ' many' : ''}" role="group" aria-label="${esc(it.label)}">${opts.map(([k, n]) => `<button type="button" data-setseg="${id}" data-v="${esc(k)}" aria-pressed="${k === v}">${esc(n)}</button>`).join('')}</span></div>`;
}
export const itemsHtml = (items, st) =>
  `<div class="setlist">${items
    .map((it) => {
      const h = rowInner(it, st);
      return `<div class="setrow" data-setrow="${esc(it.id)}"${h ? '' : ' hidden'}>${h}</div>`;
    })
    .join('')}</div>`;

// ---- 押したとき ----
// root：itemsHtml を入れた要素。st：() => いまの設定。save：保存。act：link を押したとき。say：短いお知らせ
export function bindItems(root, items, { st, save, act = () => {}, say = () => {} }) {
  const by = new Map(items.map((it) => [it.id, it]));
  const rows = [...root.querySelectorAll('[data-setrow]')].filter((el) => by.has(el.dataset.setrow));
  // 変わった行だけ描き直す（ほかの行の入力・フォーカスを消さない）。skip：つまみの動きを残す行
  const redraw = (skip = null) => {
    for (const el of rows) {
      const id = el.dataset.setrow;
      if (id === skip) continue;
      const h = rowInner(by.get(id), st());
      const tmp = document.createElement('div');
      tmp.innerHTML = h;
      el.querySelectorAll('input').forEach((x) => x.type === 'checkbox' && x.toggleAttribute('checked', x.checked));
      if (tmp.innerHTML === el.innerHTML) continue;
      const f = el.contains(document.activeElement) ? document.activeElement.dataset : null;
      el.innerHTML = h;
      el.hidden = !h;
      if (!f) continue;
      const key = Object.entries(f).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join('');
      if (key) el.querySelector(key)?.focus({ preventScroll: true });
    }
  };
  // 保存を待たずに after を呼ぶ：iPhone では、押した直後でないと音の準備ができない
  const put = (it, v, skip) => {
    const err = it.set(st(), v);
    if (typeof err === 'string' && it.kind === 'text') say(err);
    save();
    redraw(skip);
    it.after?.(st(), it.get(st()));
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !root.contains(b)) return;
    const d = b.dataset;
    if (d.setgo) return act(d.setgo);
    if (by.has(d.setseg)) return put(by.get(d.setseg), d.v);
    if (by.has(d.setbtn)) return by.get(d.setbtn).after?.(st(), d.v);
    if (by.has(d.setstep)) {
      const it = by.get(d.setstep), cur = it.get(st());
      put(it, clampNum(it, cur + Number(d.d) * (it.step || 1), cur));
    }
  });
  root.addEventListener('change', (e) => {
    const it = by.get(e.target.dataset?.set);
    if (!it) return;
    if (it.kind === 'switch') return put(it, e.target.checked, it.id);
    if (it.kind === 'range') return put(it, Number(e.target.value), it.id);
    const cur = it.get(st());
    put(it, it.kind === 'num' ? clampNum(it, e.target.value, cur) : e.target.value);
    const box = root.querySelector(`[data-set="${CSS.escape(it.id)}"]`);
    if (box) box.value = it.get(st()); // 使えない値を入れたときは、今の値に戻す
  });
  root.addEventListener('input', (e) => {
    const it = by.get(e.target.dataset?.set);
    if (it?.kind === 'range') e.target.parentNode.querySelector('output').textContent = `${e.target.value}${it.unit || ''}`;
  });
  return redraw;
}
