// 新しく決めた観点や、新しく足した確かめ方に、まだ合わせていないレッスン(直すまでの一覧)。
// レッスンごとに、合わせていない項目を書く。項目は、観点の番号(W34 など)か、観点の中の1つの確かめ方(W34/隠れる など)。
// 番号だけを書くと、その観点の確かめ方を全部見ない。「/」のあとまで書くと、その確かめ方だけを見ない。
// ここに書いた項目は、そのレッスンでは確認の機械が見ない。直したら、ここから消す。新しいレッスンは足さない。
//
// 観点の中の確かめ方(checks/pages.ts):
// - W34/隠れる: 押したあと、理由の文(#voice)の下の端が、下に貼りついた操作欄に隠れる
// - W02/先へ: ○ 正解が出たのに、先へ進むボタンも、次の場面への道も出ない
// - W19/ボタン: ボタンの文字が、幅 360px で3行以上に折れるか、最後の行が1文字だけになる
// - W26/絵: 最後の場面のほかの場面に入ったとき、本文の中の主な絵(いちばん大きな figure か、本文のいちばん大きな部分)の下の端が、下に貼りついた操作欄に隠れる(幅 360×640px と 375×548px)
// - W10/奥、W11/奥、W21/奥、W23/奥、W26/奥、W34/奥: 答えのあとに出たボタンを、続けて押していった先で見つかったもの
// 2026-12-28 に W26/絵 を足したとき、主な絵の下の端が操作欄に隠れていた公開済みの29本(コメントは、隠れていた場面。layout-shift、returns-too-much、comment-runs、browser-to-db、time-ran-out-while-reading は、確認を足す前に入った新しい5本)
export const NOT_YET: Record<string, string[]> = {
  'app-kinds': ['W26/絵'], // 548px の場面5
  'branch-order': ['W26/絵'], // 548px の場面2〜6(#code)
  'browser-to-db': ['W26/絵'], // 548px の場面2〜6(#stage、6〜13px)
  'bug-report': ['W26/絵'], // 場面3〜6(#stage)
  'change-the-number': ['W26/絵'], // 548px の場面5
  'coding': ['W26/絵'], // 場面1〜6(#track)
  'comment-runs': ['W26/絵'], // 場面1〜4(#stage、#maker)
  'data2-and-tmp': ['W26/絵'], // 場面3〜6(#stage)
  'did-exactly-what-you-wrote': ['W26/絵'], // 548px の場面4
  'double-charge': ['W26/絵'], // 場面2、3(#lanes)
  'event-listener': ['W26/絵'], // 548px の場面3、4
  'follow-one-order': ['W26/絵'], // 場面3、4(#lens)
  'front-or-back': ['W26/絵'], // 548px の場面2〜5
  'hidden-button': ['W26/絵'], // 548px の場面2〜5
  'html-is-meaning': ['W26/絵'], // 548px の場面2〜5
  'layout-shift': ['W26/絵'], // 548px の場面4(#stage)
  'macro-owner-left': ['W26/絵'], // 場面1〜4(#office)
  'n-plus-one': ['W26/絵'], // 548px の場面2〜4(#trips)
  'name-hides-work': ['W26/絵'], // 548px の場面4
  'plausible-answer': ['W26/絵'], // 場面6(#chat)
  'real-need': ['W26/絵'], // 548px の場面2〜5(#board)
  'returns-too-much': ['W26/絵'], // 548px の場面2、4(#stage)
  'sql-injection': ['W26/絵'], // 548px の場面2〜5(#server)
  'swallowed-error': ['W26/絵'], // 548px の場面6
  'text-becomes-program': ['W26/絵'], // 548px の場面1〜4(#sheet)、場面6(#maker)
  'throw-and-catch': ['W26/絵'], // 場面1〜4(#stage)
  'time-ran-out-while-reading': ['W26/絵'], // 548px の場面2、4(#chart、64〜69px)
  'top-is-not-truest': ['W26/絵'], // 場面1〜3(#search)
  'trust-the-screen': ['W26/絵'], // 548px の場面2〜6
}

/** 一覧 list に、項目 id が入っているか。「W34/隠れる」は、「W34」と書いてあっても入っているとみなす */
export const listed = (list: string[], id: string) => list.includes(id) || list.includes(id.split('/')[0])

/** そのレッスンで、まだ合わせていない項目か */
export const pending = (slug: string, id: string) => listed(NOT_YET[slug] ?? [], id)
