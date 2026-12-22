// 1.49.1 解説に付ける動く図の一覧（どの問題に、どの図を、どの見せ方で出すか）。app.js はこの表だけを先に読む
// fig：図の名前／mode：'d' 差をつける・'c' 両方を同じだけ動かす／vd・vc：最初の入力（mV）／i0：テール電流（mA）／tan：V_i＝0 の接線
export const FIG_QUESTIONS = {
  'ic-a-Q18': { fig: 'diffpair', mode: 'd', vd: 104, i0: 1 },
  'ic-a-Q33': { fig: 'diffpair', mode: 'd', vd: 52, i0: 1 },
  'ic-a-Q34': { fig: 'diffpair', mode: 'd', vd: 0, i0: 0.52, tan: true },
  'ic-a-Q20': { fig: 'diffpair', mode: 'c', vd: 52, vc: 500, i0: 1 },
  'ic-a-Q39': { fig: 'diffpair', mode: 'c', vd: 52, vc: 500, i0: 1 },
};
