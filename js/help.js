// 言葉の説明と使い方（1.49.0）：ⓘ を押すと、いまの画面の上に小さく出す。画面のシートは閉じない
// 用語は「電気を学んでいる人が、このアプリでの意味を確かめる」ためのもの。1 語 1〜3 行
export const GLOSS = {
  values: {
    t: '数値について',
    d: ['発電所の大きさ・費用・需要などは、実際の傾向をもとにゲーム用に決めた値です。', '史実には出典の番号を付けています。「参考」とあるものは、出典で確かめきれていない年や値です。'],
  },
  // 学習
  mastery: { t: '定着', d: ['日をあけて解いても正解できた状態。間隔をあけて正解するほど、次に出るまでの日数がのびます。'] },
  idk: { t: 'わからない', d: ['迷ったら押してかまいません。解説を読んだあと、近いうちにもう一度出ます。'] },
  coin: { t: 'コイン', d: ['問題を解くともらえます。動く系統の建設と、カードのガチャに使います。'] },
  road: { t: '道', d: ['ほかの科目の知識を使う問題に正解すると、2 つの町の間に道ができます。太い道は、何度もつながった道です。', '濃い色は 7 日以内に見つけた道です。'] },
  // 動く系統
  reserve: { t: '供給力と予備力', d: ['供給力は、いま出せる電力の合計。予備力は、供給力から需要を引いた余裕です。', 'いちばん大きい発電機が 1 台止まっても足りる量が目安です。'] },
  freq: { t: '周波数', d: ['発電が需要より多いと上がり、少ないと下がります。ずれは Δf ＝ ΔP ÷ K（K は系統定数）。', '±0.2 Hz を超えると品質が下がり、大きく下がると負荷遮断が働きます。'] },
  chart: { t: '需要と電源', d: ['需要は町で使われる電力。安い電源から順に出力を上げて、需要に合わせます。'] },
  net: { t: '網（あみ）', d: ['交流の線でつながった範囲。同じ網の中は周波数が同じで、電力を分け合えます。'] },
  order: { t: '給電の順', d: ['どの発電所から先に使うかの順番です。1 kWh あたりの燃料費が安い順にすると、費用が下がります。'] },
  volt: { t: '電圧と無効電力', d: ['電圧は基準を 1 とした pu で表します。0.95〜1.05 pu が目安です。', '無効電力が足りないと電圧が下がり、余ると上がります。コンデンサは無効電力を送り出し、リアクトルは吸い込みます。'] },
  util: { t: '使用率', d: ['いま流れている電力 ÷ 送れる量。100% を超えると過負荷で、120% を 2 時間超えると保護装置が線を切ります。'] },
  angle: { t: '相差角', d: ['線の両端の電圧の位相の差。送る電力は P ＝ VsVr sinδ ÷ X で、δ が大きいほど余裕が少なくなります。'] },
  research: { t: '研究開発', d: ['新しい設備を開く研究と、性能を上げる研究があります。費用は収益（円）で払います。'] },
  dss: { t: '毎日の起動停止（DSS）', d: ['夜に火力を止めて、朝また動かす運転。止めて 10 時間までは温かく、短い時間と半分の燃料で動かせます。2 日ほどで冷えきります。'] },
  surplus: { t: '余ったときだけ使う契約', d: ['電気が余っている間だけ、安く売る契約。足りなくなると先に止まり、停電には数えない。', '料金と電解槽の値は、ゲーム用に決めた値です。'] },
  pv: { t: '太陽光発電', d: ['日射に合わせて発電します。夜は 0、くもりは晴れの 4 割、雨は 1.5 割。1 年の平均は定格の 12〜13% ほどです。', 'パワーコンディショナが、直流を網の交流に合わせて変えます。網に回っている発電機がないと送れません。', '建設費と天気の割合は、ゲーム用に決めた値です。'] },
  wind: { t: '風力発電', d: ['取り出せる電力は風速の 3 乗に比例。風が半分になると 1/8 です。3 m/s から回り、12 m/s で定格、25 m/s を超えると止めます。', '建設費と風速は、ゲーム用に決めた値です。'] },
  curtail: { t: '出力制御（抑えた量）', d: ['電気が余ると周波数が上がるので、出力を下げます。順番は、火力を最低まで → 揚水でくみ上げる → 太陽光・風力を抑える → 流れ込み式の水力と原子力。', '抑えた分は売れません。'] },
  reactor: { t: '炉型', d: ['沸騰水型は、炉で作った蒸気をそのままタービンへ送る。加圧水型は、炉の水を沸騰させず、蒸気発生器で別の水を蒸気にする。', '費用や定検の日数の差は、ゲーム用に決めた値です。'] },
  era: { t: '時代と学習', d: ['学習のレベルと、いまの時代の技術の研究がそろうと、次の時代へ進みます。'] },
  restrict: { t: '使用制限', d: ['供給力が足りないときに、町の電気の使用をおさえてもらうことです。需要は減りますが、売電の収益も減ります。'] },
};

// はじめて開いたときの使い方（データ管理からも見られる）
export const GUIDE = [
  ['問題を解く', 'ホームのいちばん上の問題に、そのまま答えて始められます。迷ったら「わからない」で大丈夫です。'],
  ['忘れたころにまた出る', '間違えた問題は早めに、正解した問題は日をあけて出ます。日をあけて正解できると「定着」です。'],
  ['動く系統', '解いてもらったコインで発電所と送電線を建て、町に電気を届けます。解いた単元に合わせて、建てられる設備が増えます。'],
  ['言葉に迷ったら', 'ⓘ を押すと、その場で短い説明が出ます。'],
];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// 見出しなどに付ける ⓘ。key は GLOSS の名前
export const info = (key) => (GLOSS[key] ? `<button type="button" class="ginfo" data-gloss="${key}" aria-label="${esc(GLOSS[key].t)}の説明">i</button>` : '');

function popup(title, bodyHtml, label) {
  document.querySelector('.helppop')?.remove();
  const back = document.activeElement;
  const el = document.createElement('div');
  el.className = 'helppop';
  el.innerHTML = `<div class="helpbox" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${bodyHtml}<button type="button" class="btn primary" data-helpclose>${label}</button></div>`;
  const onKey = (e) => e.key === 'Escape' && close();
  const close = () => {
    el.remove();
    document.removeEventListener('keydown', onKey);
    back?.focus?.();
  };
  el.addEventListener('click', (e) => (e.target === el || e.target.closest('[data-helpclose]')) && close());
  document.addEventListener('keydown', onKey);
  document.body.append(el);
  el.querySelector('[data-helpclose]').focus();
  return el;
}
export function openGloss(key) {
  const g = GLOSS[key];
  return g ? popup(g.t, g.d.map((x) => `<p>${esc(x)}</p>`).join(''), '閉じる') : null;
}
export function openGuide() {
  return popup('使い方', `<dl>${GUIDE.map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join('')}</dl>`, 'わかった');
}

// ⓘ は畳める見出し（summary）の中にも置くので、押しても開閉しないように、先に受け取る
if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest?.('[data-gloss]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      openGloss(b.dataset.gloss);
    },
    true,
  );
}
