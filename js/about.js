// このアプリについて（1.68.0）：何のアプリか・非公式・記録の扱い・出典・連絡先。設定から開く
// 試験の利用条件（日本無線協会・人事院）に合わせ、出典と「改題したこと」「公式のものではないこと」を書く。試験の行は、読み込んだ問題に改題があるものだけ出す（題目だけを参考にした自作は、改題と書かない。1.68.1）
import { SOURCES } from './gridjapan.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const link = (url, name = url) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`;
export const REPO = 'https://github.com/fno2533299-glitch/fukushu-app';

// 試験ごとの出典。re：問題の科目の番号
const EXAMS = [
  { re: /^rikugi/, name: '第一級陸上無線技術士', by: '公益財団法人 日本無線協会が公表している試験問題', url: 'https://www.nichimu.or.jp/kshiken/siken/index.html' },
  { re: /^kokuso/, name: '国家公務員採用総合職試験（工学）', by: '人事院ホームページの試験問題例', url: 'https://www.jinji.go.jp/' },
  { re: /^denken/, name: '電気主任技術者試験', by: '一般財団法人 電気技術者試験センターが公表している試験問題', url: 'https://www.shiken.or.jp/' },
];
export const examSources = (data) => EXAMS.filter((e) => (data?.questions || []).some((q) => q.status === '出題中' && e.re.test(q.subjectId) && /改題/.test(q.source || '')));
export const hasOwnByTopic = (data) => (data?.questions || []).some((q) => q.status === '出題中' && /題目をもとに自作/.test(q.source || ''));

export function aboutHtml(data, version = '') {
  const ex = examSources(data);
  return `<h2>このアプリについて</h2>
    <p>電気・電子・通信の勉強を、4択の復習と、町に電気を届けるゲーム（動く系統）で続けるためのアプリです。個人が作っています。無料で、広告はありません。</p>
    <h3>公式のものではありません</h3>
    <p>試験を行う団体、電力会社、メーカーとは関係がありません。問題や解説には、まちがいが残っているかもしれません。試験の申し込みや決まりは、公式の案内で確かめてください。</p>
    <p>ゲームの中の設備・費用・事故は、しくみが分かるように簡単にしたものです。実際の工事や運転の判断には使えません。</p>
    <h3>記録の扱い</h3>
    <ul>
      <li>解答の記録・設定・ゲームの続きは、この端末のブラウザの中だけに保存します。作者にも、ほかの所にも送りません</li>
      <li>ブラウザのデータやアイコンを消すと、記録も消えます。ときどき「設定」→「データ管理」の「書き出し」で控えを残してください</li>
      <li>アプリのファイルは GitHub Pages から届きます。そのときの接続の記録（IP アドレスなど）は GitHub が扱います</li>
    </ul>
    <h3>出典</h3>
    ${ex.length ? `<p>外部試験の問題は、公表されている過去の試験問題をもとに、言い換えて4択に直したものです。試験の年度と問題番号は、それぞれの問題の出典に書いています。解説は自作です。</p><ul>${ex.map((e) => `<li>${e.name}：${e.by}を加工して作成<br><small>${link(e.url)}</small></li>`).join('')}</ul>` : ''}
    ${hasOwnByTopic(data) ? '<p>出典に「題目をもとに自作」とある問題は、過去の試験でどんな題目が出たかだけを参考に、文章・数値・図を新しく作ったものです。試験の問題そのものではありません。</p>' : ''}
    <ul>
      <li>地図の海岸線・川・湖：「地球地図日本」（国土地理院）を加工して作成<br><small>${link('https://www.gsi.go.jp/kankyochiri/gm_jpn.html')}</small></li>
      <li>県境：Natural Earth　標高：NOAA ETOPO 2022</li>
      <li>数式の表示：KaTeX（MIT License）</li>
      <li>系統の絵：画像生成 AI（Gemini）で作成</li>
    </ul>
    <details class="aboutsrc"><summary>系統の史実の出典（${SOURCES.length}件）</summary><ul>${SOURCES.map(([, name, url]) => `<li>${esc(name)}${url ? `<br><small>${link(url)}</small>` : ''}</li>`).join('')}</ul></details>
    <h3>まちがいの報告・連絡</h3>
    <p>${link(`${REPO}/issues`, 'GitHub の Issues')} に書いてください（GitHub のアカウントが要ります）。書いた内容はだれでも読めるので、名前や連絡先は書かないでください。問題のまちがいは、問題の番号があると助かります。</p>
    ${version ? `<p class="small">版 ${esc(version)}</p>` : ''}`;
}
