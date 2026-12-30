// 動く系統の画面の共有の状態（1.14.5 で gridui.js から分けた）
// 2つ以上のファイルが書き換える変数をここにまとめ、U.panel = … のように書き換える（ES モジュールの import した変数には代入できないため）
// 1つのファイルだけが書き換える変数（A・sheetMode・store など）は、そのファイルに置いたまま（ほかのファイルは import して読むだけ）
import * as Mn from './gridmenu.js';

export const U = {
  lcCache: null, // 学習の状況（記録が変わったときだけ計算し直す）
  summary: null, // 開いたときのまとめ（閉じるまでパネルに出す）
  panel: null, // 開いているパネル：build・run・supply・list・manage・summary・node:ID・line:ID（null＝閉じている）
  buildFor: null, // 建設のパネルを地点から開いたとき：{ site } または { from }
  B: null, // 建設モード：{ kind: 'plant'|'line'|'sub', ... }
  whyOpen: null, // 建設のパネルで、理由を開いている種類
  townView: null, // 1.10.3 「町を見る」画面を開いている町の ID（null＝地図）
  townSnd: null, // 1.75.0 町を見る画面のまわりの音：{ weather, season, h, matsuri, fireworks }
  townNeedMapSync: false, // 町を見る画面を開いている間に時間が進んだ印（戻ったときに地図を最新化）
  resultView: null, // 1.45.0 1年のリザルト画面を開いている状態：{ yearIdx }（null＝閉じている）
  // 1.5.2 地点のメニュー：{ kind: 'node'|'line', id, branch: null|'build'|'line'|'rm', detail: false, anim: 'menu'|'branch'|null }
  sel: null,
  pendingPan: null,
  prevMidTop: null,
  inGrid: false, // 系統の画面（事故の問題の画面を含む）を開いている
  yenFx: Mn.yenFxState(), // 1.5.3 / 1.10.1 収益が増えたときの演出の間引き
  liveCv: null, // いま出している canvas（画面を作り直したら、古いほうのメモリを手放す）
  openSec: { 'mng-money': true, 'mng-rd': true }, // 1.25.0 経営パネルの畳める見出しの開閉
  focusTech: null,
};
