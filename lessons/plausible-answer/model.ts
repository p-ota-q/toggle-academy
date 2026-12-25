// 言葉を作る AI が、答えを「次に来そうな言葉」の積み重ねで作るようすの台本。
// 棒の長さ(weight)は、たとえとしての「ありそう度」。足して100にならないぶんは、ほかの細かい候補。
// このレッスンの町、時計台、本、人、部品は、すべて架空のもの。

export interface Candidate {
  text: string
  weight: number
  /** 候補の横に出す短い札(「質問にあった」「資料にある」など) */
  note?: string
}
export interface Step {
  candidates: Candidate[]
  /** 選ばれる候補の番号 */
  pick: number
}

/** 場面1: たくさんの文章に書いてあること */
export const FUJI_Q = '日本でいちばん高い山は？'
export const FUJI: Step[] = [
  { candidates: [{ text: '富士山', weight: 88 }, { text: '北岳', weight: 5 }, { text: 'わかりません', weight: 2 }], pick: 0 },
  { candidates: [{ text: 'です。', weight: 92 }, { text: 'だと思います。', weight: 5 }], pick: 0 },
  { candidates: [{ text: '高さは', weight: 71 }, { text: '標高は', weight: 24 }], pick: 0 },
  { candidates: [{ text: '3776メートル', weight: 90 }, { text: '3700メートル', weight: 4 }, { text: '3876メートル', weight: 2 }], pick: 0 },
  { candidates: [{ text: 'です。', weight: 95 }, { text: 'ほどです。', weight: 3 }], pick: 0 },
]

/** 場面2: どこにも、ほとんど書いていないこと */
export const CLOCK_Q = 'みなと町の時計台は、何年にできましたか？'
export const CLOCK: Step[] = [
  { candidates: [{ text: '1931年', weight: 23 }, { text: '1952年', weight: 21 }, { text: '1935年', weight: 19 }, { text: 'わかりません', weight: 3 }], pick: 0 },
  { candidates: [{ text: 'に建てられました。', weight: 86 }, { text: 'ごろだと思います。', weight: 6 }], pick: 0 },
  { candidates: [{ text: '町のシンボルとして親しまれています。', weight: 64 }, { text: '今も動いています。', weight: 22 }], pick: 0 },
]
/** 同じ質問を、もう一度聞いたときに選ばれる年 */
export const CLOCK_AGAIN = 1

/** 場面4: 本の名前を聞く */
export const BOOK_Q = '時計台のことが書いてある本を、1冊教えてください。'
export const BOOK: Step[] = [
  { candidates: [{ text: '『みなと町', weight: 72, note: '質問にあった' }, { text: '『時計台', weight: 18 }, { text: '『町の', weight: 5 }], pick: 0 },
  { candidates: [{ text: '時計台の', weight: 76, note: '質問にあった' }, { text: '古い', weight: 11 }], pick: 0 },
  { candidates: [{ text: '百年』', weight: 22 }, { text: '物語』', weight: 20 }, { text: 'あゆみ』', weight: 19 }, { text: 'ひみつ』', weight: 16 }], pick: 0 },
  { candidates: [{ text: '(海野しずく 著)', weight: 9 }, { text: '(潮見ゆう 著)', weight: 8 }, { text: '(波田あおい 著)', weight: 8 }], pick: 0 },
  { candidates: [{ text: 'という本があります。', weight: 81 }, { text: 'がおすすめです。', weight: 14 }], pick: 0 },
]

/** 場面5: 資料(町のしおり)を渡してから聞く */
export const DOC = ['時計台は、1928年にできました。', '高さは18メートルです。', '毎月第1日曜は、中を見学できます。']
export const DOC_Q1 = '時計台は、何年にできましたか？'
export const DOC_A1: Step[] = [
  { candidates: [{ text: '1928年', weight: 91, note: '資料にある' }, { text: '1931年', weight: 3 }, { text: '1952年', weight: 2 }], pick: 0 },
  { candidates: [{ text: 'にできました。', weight: 94 }, { text: 'ごろです。', weight: 3 }], pick: 0 },
]
export const DOC_Q2 = 'だれが設計しましたか？'
export const DOC_A2: Step[] = [
  { candidates: [{ text: '海野清さん', weight: 14 }, { text: '潮見進さん', weight: 13 }, { text: '波田一さん', weight: 12 }, { text: '書いてありません', weight: 9 }], pick: 0 },
  { candidates: [{ text: 'が設計しました。', weight: 90 }, { text: 'だと思います。', weight: 5 }], pick: 0 },
]

/** 場面6: 確かめないと危ない所を探す答え */
export type Risk = '名前' | '数字' | '引用' | '法律'
export interface Part {
  text: string
  /** 確かめないと危ない所なら、その種類。一般的な話なら undefined */
  risk?: Risk
}
export const BIKE_Q = '自転車のライトの電池が、すぐ切れます。どうしたらいい？'
export const BIKE: Part[] = [
  { text: 'いちばん明るい設定で使うと、電池は早く減ります。' },
  { text: '「ヒカリス L-20」という電池に替えると、', risk: '名前' },
  { text: '持ちが約3倍になります。', risk: '数字' },
  { text: '説明書にも「明るさ2で使うこと」と書いてあります。', risk: '引用' },
  { text: '夜にライトを点けることは、法律で決まっています。', risk: '法律' },
  { text: '使わないときは、スイッチを切っておきましょう。' },
]

/** 選んだ言葉をつないだ文 */
export const sentence = (steps: Step[], picks: number[] = steps.map((s) => s.pick)) =>
  steps.map((s, i) => s.candidates[picks[i]].text).join('')

/** いちばん高い棒と、2番目の棒の差。小さいほど「どれでもありそう」 */
export function margin(step: Step) {
  const [first, second = 0] = step.candidates.map((c) => c.weight).sort((a, b) => b - a)
  return first - second
}
