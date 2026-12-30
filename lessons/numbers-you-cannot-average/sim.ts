// このレッスンの数と計算。画面(main.ts)から切り離して、テスト(sim.test.ts)で確かめる。
// 選手、チーム、画面の案は、どれも架空のもの。

export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
export const mean = (values: number[]) => sum(values) / values.length
/** 小数1けたの文字にする(6.2、4.0 など) */
export const one = (v: number) => (Math.round(v * 10) / 10).toFixed(1)
/** 小数2けたの文字にする(7.53 など) */
export const two = (v: number) => (Math.round(v * 100) / 100).toFixed(2)

/* ---- 5人の選手の表 ---- */

export interface Player {
  id: string
  /** 今の背番号 */
  number: number
  /** 来季の背番号。付け替えても、同じ選手 */
  next: number
  /** 50m走の順位 */
  rank: number
  /** 50m走の時間(秒) */
  time: number
  /** 体重(kg) */
  weight: number
  /** 50m走の組 */
  team: 'red' | 'blue'
}

export const PLAYERS: Player[] = [
  { id: 'A', number: 1, next: 12, rank: 3, time: 7.9, weight: 72, team: 'blue' },
  { id: 'B', number: 4, next: 3, rank: 5, time: 8.1, weight: 58, team: 'red' },
  { id: 'C', number: 7, next: 18, rank: 1, time: 6.5, weight: 55, team: 'red' },
  { id: 'D', number: 9, next: 20, rank: 2, time: 7.8, weight: 63, team: 'blue' },
  { id: 'E', number: 10, next: 5, rank: 4, time: 8.0, weight: 59, team: 'red' },
]

/** 表の列。表計算は、どの列にも同じように平均を出す */
export const COLUMNS = [
  { key: 'number', title: '背番号' },
  { key: 'rank', title: '50m走の順位' },
  { key: 'weight', title: '体重(kg)' },
] as const
export type ColumnKey = (typeof COLUMNS)[number]['key']
export const columnMean = (key: ColumnKey) => mean(PLAYERS.map((p) => p[key]))

/** 組ごとの、順位の平均と時間の平均 */
export function teamStats(team: Player['team']) {
  const members = PLAYERS.filter((p) => p.team === team)
  return { rank: mean(members.map((p) => p.rank)), time: mean(members.map((p) => p.time)) }
}

/* ---- 気温 ---- */

/** 温度がまったくない点(絶対零度)。セルシウス度で -273.15 度 */
export const ABSOLUTE_ZERO = -273.15
/** 絶対零度から測った温度(ケルビン) */
export const kelvin = (celsius: number) => celsius - ABSOLUTE_ZERO
/** 絶対零度から測ったとき、b は a の何倍か */
export const timesFromAbsoluteZero = (a: number, b: number) => kelvin(b) / kelvin(a)

/* ---- 満足度(1〜5) ---- */

/** 2つの画面の案を、5人ずつに見せて聞いた満足度。1 とても不満、2 不満、3 ふつう、4 満足、5 とても満足 */
export const ANSWERS = {
  A: [4, 4, 4, 4, 4],
  B: [5, 5, 5, 5, 2],
}
export const LEVELS = ['とても不満', '不満', 'ふつう', '満足', 'とても満足']
/** 平均を出すときの間の取り方。1〜5 の間を、どれも同じ広さとして計算する */
export const EVEN = [1, 2, 3, 4, 5]
/** 順番は変えずに、間の広さだけを変えた取り方の1つ。「とても満足」は「満足」とほとんど同じで、「不満」はずっと悪い、と感じる人ばかりだった場合 */
export const STRETCHED = [0.6, 1, 3, 4, 4.3]
/** 答えを、その間の取り方の位置に置いて平均する */
export const meanOn = (answers: number[], places: number[]) => mean(answers.map((a) => places[a - 1]))

/* ---- 列の尺度を判断する ---- */

/** 尺度の段。下から、名札、順番、差、量 */
export const KINDS = ['name', 'order', 'gap', 'amount'] as const
export type Kind = (typeof KINDS)[number]

export interface Column {
  title: string
  example: string
  kind: Kind
}
export const QUIZ: Column[] = [
  { title: '郵便番号', example: '123-4567', kind: 'name' },
  { title: '生まれた年', example: '1990年、2003年', kind: 'gap' },
  { title: '人気ランキング', example: '1位、2位、3位', kind: 'order' },
  { title: '注文の金額', example: '1,200円、3,500円', kind: 'amount' },
]

/** その尺度の数字で、その段の計算が意味を持つか。尺度は段になっていて、自分の段より下の計算は全部できる */
export const holds = (kind: Kind, step: Kind) => KINDS.indexOf(step) <= KINDS.indexOf(kind)
