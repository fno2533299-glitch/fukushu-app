// 1.48.0 水車の絵（52×46 アイコン・落差と水車の帯の図・形と回るところの切り欠き断面 SVG）
// gridhydro.js・gridsel.js から読み込む。回るところは橙（.rot）、止まっているところは灰（.st）、キャビテーションは赤い点（.cav）

import * as Gm from './grid.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtH = (x) => (x >= 100 ? Math.round(x).toLocaleString('ja-JP') : Number(x.toFixed(1)).toLocaleString('ja-JP'));

// 部品の説明（切り欠き図を押したとき）
export const TURB_PARTS = {
  nozzle: { t: 'ノズルとニードル弁', d: '高い落差の水を細い噴流にして吹き出す。中の針（ニードル）を動かして水量を調節する。' },
  def: { t: 'デフレクタ（そらせ板）', d: '急に止めるとき、噴流を羽根からそらす板。水圧鉄管の水撃作用（ウォーターハンマー）を防ぐ。' },
  wheel: { t: 'ランナ（羽根車）', d: '水車の回る部分。ペルトンは空気中で回り、水は下の放水路へそのまま落ちる（吸出し管がない）。' },
  bucket: { t: 'バケット（おわん形の羽根）', d: '噴流を真ん中の仕切りで左右に分け、U ターンさせて押し返す。' },
  shaft: { t: '主軸と軸受', d: 'ランナの回転を発電機へ伝える鋼の軸。反動水車は縦軸が多く、上に発電機が乗る。' },
  pipe: { t: '水圧鉄管からの入口', d: '高いところから落ちてきた圧力のある水が、ケーシングやノズルへ入る口。' },
  spiral: { t: '渦巻ケーシング', d: 'カタツムリの殻のように先細りになった管。ランナの全周から均等に水を送り込む。' },
  gv: { t: '案内羽根（ガイドベーン）', d: 'ランナのまわりに並ぶ可動羽根。角度を変えて水量と渦の向きを調節する（調速機が動かす）。' },
  frunner: { t: 'ランナ（フランシス）', d: '外周から入った水を軸の向き（下）へ曲げながら回す羽根車。圧力と速度の両方で回る反動水車。' },
  draft: { t: '吸出し管（ドラフトチューブ）', d: 'ランナの出口から放水路へつながる広がった管。放水面までの落差も有効に使い、運動エネルギーを圧力に戻す。' },
  cav: { t: 'キャビテーション（空洞現象）', d: '出口付近の圧力が下がりすぎると水に気泡ができ、つぶれるときの衝撃で羽根が削れる。落差が高すぎる反動水車で起きやすく、ランナを低く据える（吸出し高さを小さくする）と防げる。' },
  drunner: { t: 'ランナ（斜流・デリア）', d: '水を軸に対して斜め方向に流す反動水車。フランシスとプロペラの中間の形。' },
  dblade: { t: '可動羽根（斜流）', d: 'ハブの中の仕組みで羽根の角度を変えられる。落差や水量の変化が大きい貯水池式でも効率が落ちにくい。' },
  prunner: { t: 'ランナ（プロペラ・カプラン）', d: '船のスクリューのような羽根車。低い落差で大きな水量を軸方向へまっすぐ流す。' },
  kblade: { t: '可動羽根（カプラン）', d: '案内羽根と合わせて羽根の角度を変えられる。水量が減っても効率を高く保てる。' },
};

// 52×46 アイコン SVG（建設カード・取り替えボタン共用）
export function turbIconSvg(k) {
  const wrap = (body) => `<svg class="gt-ico" viewBox="0 0 52 46" aria-hidden="true">${body}</svg>`;
  if (k === 'pelton') {
    const bks = Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4;
      const x1 = (29 + 8.5 * Math.cos(a)).toFixed(1), y1 = (23 + 8.5 * Math.sin(a)).toFixed(1);
      const x2 = (29 + 13.5 * Math.cos(a)).toFixed(1), y2 = (23 + 13.5 * Math.sin(a)).toFixed(1);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#b85418" stroke-width="1.5"/><circle cx="${x2}" cy="${y2}" r="2.7" fill="#e67e22" stroke="#8a3d10" stroke-width="0.9"/>`;
    }).join('');
    return wrap(`
      <rect x="2" y="33" width="12" height="5" rx="1.5" fill="#4f8fc4" stroke="#2c587c" stroke-width="0.9"/>
      <polygon points="13,33.3 20,34.8 20,36.2 13,37.7" fill="#7a8c99" stroke="#3c4b57" stroke-width="0.8"/>
      <line x1="20" y1="35.5" x2="29" y2="35.5" stroke="#5ec2f5" stroke-width="2" stroke-dasharray="3 1.5"/>
      <circle cx="29" cy="23" r="10.5" fill="#f29f4b" stroke="#9e4512" stroke-width="1.3"/>
      ${bks}
      <circle cx="29" cy="23" r="3.4" fill="#5c3114"/>`);
  }
  if (k === 'francis') {
    return wrap(`
      <path d="M5,14 H20 A16,14 0 1,1 14,34 L14,27 A9,8 0 1,0 20,19 H5 Z" fill="#89a4ba" stroke="#3b5368" stroke-width="1.2"/>
      <circle cx="28" cy="23" r="10.5" fill="#f29f4b" stroke="#9e4512" stroke-width="1.3"/>
      <path d="M28,13.5 Q35,18 36,23 Q32,30 28,32.5 Q21,28 20,23 Q24,16 28,13.5" fill="none" stroke="#fff2e2" stroke-width="1.7"/>
      <path d="M20,23 H36 M28,14 V32" stroke="#9e4512" stroke-width="1.1"/>
      <circle cx="28" cy="23" r="3.2" fill="#5c3114"/>`);
  }
  if (k === 'diag') {
    return wrap(`
      <path d="M12,7 H40 L35,38 H17 Z" fill="#9fb5c7" stroke="#3b5368" stroke-width="1.2" opacity="0.55"/>
      <rect x="24" y="4" width="4" height="14" fill="#d96b27" stroke="#8a3d10" stroke-width="0.8"/>
      <path d="M20,16 L32,16 L36,26 L16,26 Z" fill="#f29f4b" stroke="#9e4512" stroke-width="1.2"/>
      <line x1="21" y1="17" x2="15" y2="28" stroke="#c85a17" stroke-width="3" stroke-linecap="round"/>
      <line x1="31" y1="17" x2="37" y2="28" stroke="#c85a17" stroke-width="3" stroke-linecap="round"/>
      <line x1="26" y1="17" x2="26" y2="29" stroke="#fff2e2" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M19,31 L23,36 M33,31 L29,36" stroke="#3d95cf" stroke-width="1.6" stroke-linecap="round"/>`);
  }
  // prop (プロペラ・カプラン)
  return wrap(`
    <path d="M14,6 H38 V28 L43,40 H9 L14,28 Z" fill="#9fb5c7" stroke="#3b5368" stroke-width="1.2" opacity="0.55"/>
    <rect x="24" y="4" width="4" height="16" fill="#d96b27" stroke="#8a3d10" stroke-width="0.8"/>
    <ellipse cx="18" cy="24" rx="7" ry="2.8" transform="rotate(-14 18 24)" fill="#f29f4b" stroke="#9e4512" stroke-width="1.1"/>
    <ellipse cx="34" cy="24" rx="7" ry="2.8" transform="rotate(14 34 24)" fill="#f29f4b" stroke="#9e4512" stroke-width="1.1"/>
    <ellipse cx="26" cy="24" rx="4" ry="5.5" fill="#d96b27" stroke="#8a3d10" stroke-width="1.1"/>
    <path d="M20,33 V39 M32,33 V39" stroke="#3d95cf" stroke-width="1.6" stroke-linecap="round"/>`);
}

// 落差と水車の帯の図（横軸：有効落差 1〜2,000 m の対数）
export function turbBandSvg(spec, siteName = '') {
  const W = 340, H = 132, x0 = 64, x1 = 330, y0 = 14, rowH = 22;
  const logMin = Math.log10(1), logMax = Math.log10(2000);
  const lx = (h) => x0 + ((Math.log10(Math.max(1, Math.min(2000, h))) - logMin) / (logMax - logMin)) * (x1 - x0);
  const rows = [
    { k: 'pelton', nm: 'ペルトン', col: '#d9741f', game: false },
    { k: 'francis', nm: 'フランシス', col: '#2f6fdf', game: false },
    { k: 'diag', nm: '斜流', col: '#1e8a4c', game: true },
    { k: 'prop', nm: 'プロペラ', col: '#8a4bb8', game: false },
  ];
  let nums = ''; // 範囲の数字は、この地点の縦線の上に重ねる（1.67.1：線が数字を横切らないように）
  let s = `<svg class="gt-band" viewBox="0 0 ${W} ${H}" role="img" aria-label="落差と水車の帯の図">`;
  for (const tick of [1, 3, 10, 30, 100, 300, 1000, 2000]) {
    const x = lx(tick).toFixed(1);
    s += `<line x1="${x}" x2="${x}" y1="${y0}" y2="${y0 + rowH * 4}" class="gt-bgrid"/>`;
    s += `<text x="${x}" y="${y0 + rowH * 4 + 12}" text-anchor="middle" class="gt-bax">${tick === 2000 ? '2000' : tick}</text>`;
  }
  s += `<text x="${x1}" y="${H - 2}" text-anchor="end" class="gt-bax">有効落差 H (m・対数)</text>`;
  rows.forEach((r, idx) => {
    const T = Gm.TURBINES[r.k];
    const y = y0 + idx * rowH;
    const bx1 = lx(T.lo), bx2 = lx(T.hi);
    const active = spec.turb === r.k;
    s += `<text x="${x0 - 5}" y="${y + 14}" text-anchor="end" class="gt-blb${active ? ' on' : ''}">${r.nm}${r.game ? '*' : ''}</text>`;
    // キャビテーション帯（反動水車で 1.5 × hi 以上）
    if (T.reaction && T.hi * 1.5 < 2000) {
      const cx1 = lx(T.hi * 1.5);
      s += `<rect x="${cx1.toFixed(1)}" y="${y + 7}" width="${(x1 - cx1).toFixed(1)}" height="7" rx="2" class="gt-bcav"/>`;
    }
    s += `<rect x="${bx1.toFixed(1)}" y="${y + 4}" width="${Math.max(4, bx2 - bx1).toFixed(1)}" height="13" rx="3" fill="${r.col}" opacity="${active ? '0.88' : '0.35'}" stroke="${r.col}" stroke-width="${active ? '1.6' : '0.8'}"/>`;
    const mid = (bx1 + bx2) / 2;
    nums += `<text x="${mid.toFixed(1)}" y="${y + 13}" text-anchor="middle" class="gt-brng">${T.lo}〜${T.hi}</text>`;
  });
  // この地点の縦線
  const hx = lx(spec.H);
  s += `<line x1="${hx.toFixed(1)}" x2="${hx.toFixed(1)}" y1="${y0 - 4}" y2="${y0 + rowH * 4 + 2}" class="gt-bnow"/>`;
  s += nums;
  s += `<circle cx="${hx.toFixed(1)}" cy="${y0 - 4}" r="3" fill="#c8372d"/>`;
  const anchor = hx > 250 ? 'end' : hx < 110 ? 'start' : 'middle';
  const tx = hx > 250 ? hx - 5 : hx < 110 ? hx + 5 : hx;
  s += `<text x="${tx.toFixed(1)}" y="9" text-anchor="${anchor}" class="gt-bnowt">${siteName ? `${esc(siteName)} ` : ''}${fmtH(spec.H)} m</text>`;
  s += '</svg>';
  return s;
}

// 切り欠き構成図 SVG（試作 v3 より描き込みを増やす：金属グラデーション・影・軸受・ボルト・水流矢印・回転アニメ）
export function turbCutawaySvg(k, { plan = false, only = false, sel = null } = {}) {
  const hit = (part, body) => `<g class="gt-hit${sel === part ? ' sel' : ''}" data-tpart="${part}">${body}</g>`;
  const defs = `<defs>
    <linearGradient id="gt-steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c6d0d9"/><stop offset="0.55" stop-color="#8b9aa8"/><stop offset="1" stop-color="#5d6b78"/></linearGradient>
    <linearGradient id="gt-case" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a8bac9"/><stop offset="1" stop-color="#6d8294"/></linearGradient>
    <linearGradient id="gt-rot" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7b267"/><stop offset="0.55" stop-color="#e07428"/><stop offset="1" stop-color="#a84610"/></linearGradient>
    <linearGradient id="gt-wat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7bc9f5" stop-opacity="0.72"/><stop offset="1" stop-color="#2e7db8" stop-opacity="0.85"/></linearGradient>
    <linearGradient id="gt-shaft" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e89a56"/><stop offset="0.5" stop-color="#c45c1b"/><stop offset="1" stop-color="#8a390a"/></linearGradient>
  </defs>`;
  let body = '';
  const cls = `gt-cut${only ? ' gt-only' : ''}`;

  if (k === 'pelton') {
    const buckets = Array.from({ length: 12 }, (_, i) => {
      const a = (i * 30 * Math.PI) / 180;
      const x1 = (205 + 36 * Math.cos(a)).toFixed(1), y1 = (102 + 36 * Math.sin(a)).toFixed(1);
      const x2 = (205 + 52 * Math.cos(a)).toFixed(1), y2 = (102 + 52 * Math.sin(a)).toFixed(1);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#8a390a" stroke-width="2.4"/>
        <ellipse cx="${x2}" cy="${y2}" rx="7.5" ry="5" transform="rotate(${i * 30 + 90} ${x2} ${y2})" fill="url(#gt-rot)" stroke="#7a320a" stroke-width="1.2"/>`;
    }).join('');
    body = `
      <!-- ケーシング外枠（空気中・吸出し管なし） -->
      <path class="gt-st" d="M126,38 Q205,12 284,38 V178 H126 Z" fill="none" stroke="#6f7d8a" stroke-width="2.2" stroke-dasharray="5 3"/>
      <text class="gt-st gt-lbl" x="278" y="34" text-anchor="end">空気中で回る（吸出し管なし）</text>
      <!-- 下の放水路 -->
      <rect class="gt-st" x="120" y="176" width="174" height="24" rx="3" fill="url(#gt-wat)"/>
      <path class="gt-st" d="M196,158 V175 M205,158 V175 M214,158 V175" stroke="#5ec2f5" stroke-width="2" stroke-dasharray="3 3"/>
      <text class="gt-st gt-lbl" x="205" y="192" text-anchor="middle" fill="#fff">放水路へそのまま落ちる</text>
      <!-- 水圧鉄管 -->
      ${hit('pipe', `<g class="gt-st"><rect x="14" y="144" width="76" height="22" rx="3" fill="url(#gt-case)" stroke="#3e5161" stroke-width="1.4"/><path d="M22,155 H84" stroke="#d9f2ff" stroke-width="3" stroke-dasharray="6 5"/><text class="gt-lbl" x="50" y="140" text-anchor="middle">水圧鉄管</text></g>`)}
      <!-- ノズルとニードル弁 -->
      ${hit('nozzle', `<g class="gt-st"><polygon points="88,144 134,151 134,159 88,166" fill="url(#gt-steel)" stroke="#3c4b57" stroke-width="1.4"/><polygon points="74,155 126,152 126,158" fill="#525f6b"/><line x1="134" y1="155" x2="188" y2="155" stroke="#45b5f2" stroke-width="4.5" stroke-linecap="round"/><path d="M140,155 H182" stroke="#e3f6ff" stroke-width="1.8" stroke-dasharray="5 4"/><text class="gt-lbl" x="108" y="180" text-anchor="middle">ノズル</text></g>`)}
      <!-- デフレクタ -->
      ${hit('def', `<g class="gt-st"><path d="M138,136 L156,149 L152,152 L134,140 Z" fill="#c76246" stroke="#6e2c1a" stroke-width="1.1"/><text class="gt-lbl" x="142" y="131" text-anchor="middle">デフレクタ</text></g>`)}
      <!-- ランナ（回転体） -->
      ${hit('wheel', `<g class="gt-rot gt-spinp" style="transform-origin:205px 102px">
        <circle cx="205" cy="102" r="37" fill="url(#gt-rot)" stroke="#7a320a" stroke-width="2"/>
        <circle cx="205" cy="102" r="24" fill="none" stroke="#ffdfb8" stroke-width="1.2" stroke-dasharray="4 3"/>
        ${buckets}
      </g>`)}
      ${hit('bucket', `<circle cx="205" cy="154" r="14" fill="transparent"/>`)}
      ${hit('shaft', `<g class="gt-rot"><circle cx="205" cy="102" r="11" fill="url(#gt-shaft)" stroke="#5c280a" stroke-width="1.6"/><circle cx="205" cy="102" r="4" fill="#fff2e2"/></g>`)}
      <text class="gt-lbl" x="205" y="106" text-anchor="middle" fill="#fff" style="font-size:8px">主軸</text>
      <text class="gt-lbl" x="266" y="156" text-anchor="start">バケット</text>`;
  } else if ((k === 'francis' || k === 'diag') && plan) {
    // 上から見た平面図（渦巻ケーシング・案内羽根・ランナ）
    const gvs = Array.from({ length: 12 }, (_, i) => {
      const a = (i * 30 * Math.PI) / 180;
      const x1 = (176 + 44 * Math.cos(a)).toFixed(1), y1 = (100 + 44 * Math.sin(a)).toFixed(1);
      const x2 = (176 + 56 * Math.cos(a + 0.28)).toFixed(1), y2 = (100 + 56 * Math.sin(a + 0.28)).toFixed(1);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#324759" stroke-width="3.2" stroke-linecap="round"/>`;
    }).join('');
    const blades = Array.from({ length: k === 'diag' ? 6 : 8 }, (_, i) => {
      const a = (i * (360 / (k === 'diag' ? 6 : 8)) * Math.PI) / 180;
      const x1 = (176 + 13 * Math.cos(a)).toFixed(1), y1 = (100 + 13 * Math.sin(a)).toFixed(1);
      const cx = (176 + 28 * Math.cos(a + 0.35)).toFixed(1), cy = (100 + 28 * Math.sin(a + 0.35)).toFixed(1);
      const x2 = (176 + 38 * Math.cos(a + 0.12)).toFixed(1), y2 = (100 + 38 * Math.sin(a + 0.12)).toFixed(1);
      return `<path d="M${x1},${y1} Q${cx},${cy} ${x2},${y2}" fill="none" stroke="#fff2e2" stroke-width="${k === 'diag' ? '3.4' : '2.4'}" stroke-linecap="round"/>`;
    }).join('');
    body = `
      ${hit('spiral', `<g class="gt-st"><path d="M24,62 H176 A76,72 0 1,1 104,132 L116,114 A56,56 0 1,0 176,44 H24 Z" fill="url(#gt-case)" stroke="#3b5368" stroke-width="1.8"/><path d="M36,74 H170 A58,56 0 0,1 228,118" fill="none" stroke="#cfeeff" stroke-width="2.5" stroke-dasharray="6 5"/><text class="gt-lbl" x="58" y="54">渦巻ケーシング（上から）</text></g>`)}
      ${hit('gv', `<g class="gt-st"><circle cx="176" cy="100" r="56" fill="rgba(123,201,245,0.28)" stroke="#4c6a82" stroke-width="1.2"/>${gvs}<text class="gt-lbl" x="266" y="64">案内羽根</text></g>`)}
      ${hit(k === 'diag' ? 'drunner' : 'frunner', `<g class="gt-rot gt-spinp" style="transform-origin:176px 100px"><circle cx="176" cy="100" r="40" fill="url(#gt-rot)" stroke="#7a320a" stroke-width="1.8"/>${blades}</g>`)}
      ${hit('shaft', `<g class="gt-rot"><circle cx="176" cy="100" r="12" fill="url(#gt-shaft)" stroke="#5c280a" stroke-width="1.5"/><circle cx="176" cy="100" r="4" fill="#fff2e2"/></g>`)}
      <text class="gt-lbl" x="266" y="148">ランナ（回転）</text>`;
  } else if (k === 'francis') {
    body = `
      <!-- 主軸・軸受 -->
      ${hit('shaft', `<g class="gt-rot"><rect x="166" y="10" width="16" height="92" fill="url(#gt-shaft)" stroke="#5c280a" stroke-width="1.3"/><rect class="gt-st" x="158" y="34" width="32" height="12" rx="2" fill="url(#gt-steel)" stroke="#3e4d59" stroke-width="1.1"/></g>`)}
      <text class="gt-lbl" x="196" y="24">発電機へ ↑</text>
      <!-- 渦巻ケーシング断面（左右の丸い断面） -->
      ${hit('spiral', `<g class="gt-st"><circle cx="88" cy="96" r="24" fill="url(#gt-case)" stroke="#3b5368" stroke-width="1.6"/><circle cx="88" cy="96" r="16" fill="url(#gt-wat)"/><circle cx="260" cy="96" r="18" fill="url(#gt-case)" stroke="#3b5368" stroke-width="1.6"/><circle cx="260" cy="96" r="11" fill="url(#gt-wat)"/><rect x="108" y="82" width="136" height="28" fill="url(#gt-wat)" opacity="0.55"/><text class="gt-lbl" x="52" y="64">渦巻ケーシング</text></g>`)}
      <!-- 案内羽根 -->
      ${hit('gv', `<g class="gt-st"><rect x="116" y="82" width="10" height="28" rx="2" fill="url(#gt-steel)" stroke="#324759" stroke-width="1.2"/><rect x="222" y="82" width="10" height="28" rx="2" fill="url(#gt-steel)" stroke="#324759" stroke-width="1.2"/><text class="gt-lbl" x="121" y="76" text-anchor="middle">案内羽根</text></g>`)}
      <!-- ランナ（外周から入って下へ抜ける） -->
      ${hit('frunner', `<g class="gt-rot"><path d="M132,82 H216 L204,124 H144 Z" fill="url(#gt-rot)" stroke="#7a320a" stroke-width="1.6"/><path d="M142,86 Q152,102 152,120 M162,86 Q168,104 166,120 M186,86 Q180,104 182,120 M206,86 Q196,102 196,120" fill="none" stroke="#fff2e2" stroke-width="2"/><text class="gt-lbl" x="174" y="108" text-anchor="middle" fill="#fff">ランナ</text></g>`)}
      <!-- 吸出し管（L 字に広がって放水路へ） -->
      ${hit('draft', `<g class="gt-st"><path d="M144,124 H204 V156 Q204,166 218,166 H312 V196 H148 Q138,196 138,180 Z" fill="url(#gt-wat)" stroke="#366282" stroke-width="1.6"/><path d="M174,128 V176 H302" fill="none" stroke="#e2f6ff" stroke-width="2.6" stroke-dasharray="6 5"/><text class="gt-lbl" x="256" y="186" text-anchor="middle" fill="#fff">吸出し管 → 放水路</text></g>`)}
      <!-- キャビテーション（ランナ出口） -->
      ${hit('cav', `<g class="gt-cav"><circle cx="150" cy="128" r="3.2"/><circle cx="160" cy="133" r="2.4"/><circle cx="196" cy="129" r="3"/><circle cx="186" cy="134" r="2.2"/><text class="gt-cavt" x="132" y="146" text-anchor="end">キャビテーション</text></g>`)}`;
  } else if (k === 'diag') {
    body = `
      ${hit('shaft', `<g class="gt-rot"><rect x="166" y="10" width="16" height="86" fill="url(#gt-shaft)" stroke="#5c280a" stroke-width="1.3"/><rect class="gt-st" x="158" y="32" width="32" height="12" rx="2" fill="url(#gt-steel)" stroke="#3e4d59" stroke-width="1.1"/></g>`)}
      <text class="gt-lbl" x="196" y="24">発電機へ ↑</text>
      ${hit('spiral', `<g class="gt-st"><circle cx="96" cy="76" r="21" fill="url(#gt-case)" stroke="#3b5368" stroke-width="1.5"/><circle cx="96" cy="76" r="13" fill="url(#gt-wat)"/><circle cx="252" cy="76" r="16" fill="url(#gt-case)" stroke="#3b5368" stroke-width="1.5"/><circle cx="252" cy="76" r="9" fill="url(#gt-wat)"/><path d="M114,68 L138,94 V126 H210 V94 L236,68" fill="url(#gt-wat)" opacity="0.55" stroke="#3b5368" stroke-width="1.4"/><text class="gt-lbl" x="64" y="50">ケーシング</text></g>`)}
      ${hit('gv', `<g class="gt-st"><line x1="122" y1="68" x2="132" y2="86" stroke="#324759" stroke-width="5" stroke-linecap="round"/><line x1="226" y1="68" x2="216" y2="86" stroke="#324759" stroke-width="5" stroke-linecap="round"/><text class="gt-lbl" x="242" y="54">案内羽根</text></g>`)}
      <!-- 斜流ランナ（斜めの羽根・可動） -->
      ${hit('drunner', `<g class="gt-rot"><path d="M156,82 H192 L184,116 H164 Z" fill="url(#gt-rot)" stroke="#7a320a" stroke-width="1.5"/></g>`)}
      ${hit('dblade', `<g class="gt-rot"><polygon points="158,92 134,112 142,120 164,104" fill="url(#gt-rot)" stroke="#7a320a" stroke-width="1.4"/><polygon points="190,92 214,112 206,120 184,104" fill="url(#gt-rot)" stroke="#7a320a" stroke-width="1.4"/><text class="gt-lbl" x="220" y="114">可動羽根（斜め）</text></g>`)}
      ${hit('draft', `<g class="gt-st"><path d="M142,126 H206 V156 Q206,166 220,166 H312 V196 H148 Q138,196 138,180 Z" fill="url(#gt-wat)" stroke="#366282" stroke-width="1.6"/><path d="M144,100 L166,136 V176 H302 M204,100 L182,136" fill="none" stroke="#e2f6ff" stroke-width="2.4" stroke-dasharray="5 4"/><text class="gt-lbl" x="256" y="186" text-anchor="middle" fill="#fff">吸出し管 → 放水路</text></g>`)}
      ${hit('cav', `<g class="gt-cav"><circle cx="148" cy="129" r="3"/><circle cx="198" cy="129" r="3"/><circle cx="158" cy="135" r="2.2"/><text class="gt-cavt" x="130" y="148" text-anchor="end">キャビテーション</text></g>`)}`;
  } else {
    // prop（プロペラ・カプラン）
    body = `
      ${hit('shaft', `<g class="gt-rot"><rect x="166" y="10" width="16" height="90" fill="url(#gt-shaft)" stroke="#5c280a" stroke-width="1.3"/><rect class="gt-st" x="158" y="32" width="32" height="12" rx="2" fill="url(#gt-steel)" stroke="#3e4d59" stroke-width="1.1"/></g>`)}
      <text class="gt-lbl" x="196" y="24">発電機へ ↑</text>
      ${hit('spiral', `<g class="gt-st"><path d="M40,54 H302 V92 H214 V134 H134 V92 H40 Z" fill="url(#gt-wat)" stroke="#3b5368" stroke-width="1.6"/><path d="M54,73 H146 Q156,73 156,92 V128 M288,73 H202 Q192,73 192,92 V128" fill="none" stroke="#e2f6ff" stroke-width="2.4" stroke-dasharray="6 4"/><text class="gt-lbl" x="78" y="48">低い落差・大水量</text></g>`)}
      ${hit('gv', `<g class="gt-st"><rect x="118" y="58" width="9" height="30" rx="2" fill="url(#gt-steel)" stroke="#324759" stroke-width="1.2"/><rect x="221" y="58" width="9" height="30" rx="2" fill="url(#gt-steel)" stroke="#324759" stroke-width="1.2"/><text class="gt-lbl" x="236" y="48">案内羽根</text></g>`)}
      <!-- カプランランナ（スクリュー形・可動羽根） -->
      ${hit('prunner', `<g class="gt-rot"><path d="M164,96 H184 L182,126 Q174,134 166,126 Z" fill="url(#gt-rot)" stroke="#7a320a" stroke-width="1.5"/></g>`)}
      ${hit('kblade', `<g class="gt-rot"><ellipse cx="149" cy="112" rx="16" ry="5.5" transform="rotate(-14 149 112)" fill="url(#gt-rot)" stroke="#7a320a" stroke-width="1.4"/><ellipse cx="199" cy="112" rx="16" ry="5.5" transform="rotate(14 199 112)" fill="url(#gt-rot)" stroke="#7a320a" stroke-width="1.4"/><text class="gt-lbl" x="222" y="116">可動羽根</text></g>`)}
      ${hit('draft', `<g class="gt-st"><path d="M134,134 H214 V156 Q214,166 226,166 H312 V196 H142 Q132,196 132,180 Z" fill="url(#gt-wat)" stroke="#366282" stroke-width="1.6"/><path d="M174,136 V178 H302" fill="none" stroke="#e2f6ff" stroke-width="2.6" stroke-dasharray="6 5"/><text class="gt-lbl" x="256" y="186" text-anchor="middle" fill="#fff">吸出し管 → 放水路</text></g>`)}
      ${hit('cav', `<g class="gt-cav"><circle cx="146" cy="136" r="3"/><circle cx="202" cy="136" r="3"/><circle cx="158" cy="141" r="2.2"/><text class="gt-cavt" x="126" y="152" text-anchor="end">キャビテーション</text></g>`)}`;
  }

  return `<svg class="${cls}" viewBox="0 0 340 206" role="img" aria-label="${esc(Gm.TURBINES[k]?.name || '')}の構成図">${defs}${body}</svg>`;
}

// 「水車の形と回るところ」ブロック全体
export function turbCutawayHtml({ turb = 'francis', plan = false, only = false, part = null, isPumped = false, unitButtons = () => '' } = {}) {
  const k = Gm.TURB_ORDER.includes(turb) ? turb : 'francis';
  const hasPlan = k === 'francis' || k === 'diag';
  const tabs = Gm.TURB_ORDER.map((tk) => `<button type="button" class="btn small${tk === k ? ' on' : ''}" data-tctab="${tk}">${esc(Gm.TURBINES[tk].short)}</button>`).join('');
  const info = part && TURB_PARTS[part]
    ? `<div class="gt-pinfo"><b>${esc(TURB_PARTS[part].t)}</b>：${esc(TURB_PARTS[part].d)}</div>`
    : '<p class="gp-note">図の部品を押すと、その働きが出る。橙＝回るところ・灰＝止まっているところ・赤い点＝キャビテーションが起きやすい所。</p>';
  return `<div class="gt-cutbox">
    <h4>水車の形と回るところ</h4>
    ${isPumped ? '<p class="gp-note">ポンプ水車はこの形のまま逆に回してポンプになる。</p>' : ''}
    <div class="gseg gt-tctabs">${tabs}</div>
    <div class="gt-tcopts">
      ${hasPlan ? `<label><input type="checkbox" data-tcplan ${plan ? 'checked' : ''}> 上から見る</label>` : ''}
      <label><input type="checkbox" data-tconly ${only ? 'checked' : ''}> 回るところだけ色</label>
    </div>
    ${turbCutawaySvg(k, { plan: hasPlan && plan, only, sel: part })}
    ${info}
    ${unitButtons(['generation-U03', 'generation-U04', 'denken3-denryoku-U01'])}
  </div>`;
}
