// 請求書を作るマクロと、チームの2年間。画面から切り離した計算だけを置く(テストできるように)。
// 数(通数、日数、分)は説明のための架空の数。1通を手で作ると約36分、1日8時間で数える。

export type Who = 'A' | 'B' | 'C' | 'D'
export const PEOPLE: Who[] = ['A', 'B', 'C', 'D']

/** その人が、その仕事をできるか。fading は「手順がうろ覚え」 */
export type Can = 'yes' | 'fading' | 'no'
/** その人がチームにいるか */
export type Here = 'here' | 'left' | 'moved' | 'notyet'

export interface Person {
  here: Here
  /** マクロのボタンを押して請求書を作れる */
  push: Can
  /** マクロを使わずに、手で請求書を作れる */
  hand: Can
  /** マクロがおかしいとき、直せる */
  fix: Can
}

/** 作った日に、Aさんが30分で何をしておいたか */
export type Measure = 'none' | 'backup' | 'password' | 'more' | 'note'

/** マクロができた日を 0 とした月。24 で Aさんが異動し、25 が税率の変わった月 */
export const MOVED = 24
export const TAX_MONTH = 25

export interface Month {
  month: number
  /** その月の請求書の数 */
  invoices: number
  /** マクロが止まったら、手でやると何日かかるか */
  handDays: number
  /** マクロで何分かかるか */
  macroMinutes: number
  people: Record<Who, Person>
  /** その月に起きたこと。何もなければ空 */
  event: string
}

/** 取引先が増えて、請求書が増えていく */
export function invoicesAt(month: number) {
  if (month >= 17) return 120
  if (month >= 13) return 100
  if (month >= 8) return 80
  if (month >= 4) return 60
  return 40
}

const MINUTES_PER_INVOICE = 36
const HOURS_PER_DAY = 8
/** 手で作ると何日かかるか。0.5日きざみに丸める */
export const daysByHand = (invoices: number, extra = 1) =>
  Math.round(((invoices * MINUTES_PER_INVOICE * extra) / 60 / HOURS_PER_DAY) * 2) / 2

/** 「もっと多くの仕事もまかせる」と、見積書と入金の確認もマクロが受け持つ。手でやると、請求書の約1.7倍の時間になる */
const MORE = 5 / 3

/** マクロができる前の日(場面1でボタンを押す前) */
export function beforeMacro(): Month {
  return {
    month: 0,
    invoices: 40,
    handDays: daysByHand(40),
    macroMinutes: 0,
    people: {
      A: { here: 'here', push: 'yes', hand: 'yes', fix: 'yes' },
      B: { here: 'here', push: 'no', hand: 'yes', fix: 'no' },
      C: { here: 'here', push: 'no', hand: 'yes', fix: 'no' },
      D: { here: 'notyet', push: 'no', hand: 'no', fix: 'no' },
    },
    event: '',
  }
}

/** マクロができた日から month か月目の、チームのようす */
export function monthAt(month: number, measure: Measure = 'none'): Month {
  const note = measure === 'note'
  const people = beforeMacro().people
  // マクロができた日に、BさんとCさんもボタンの押し方を覚える
  people.B.push = 'yes'
  people.C.push = 'yes'
  // メモがあれば、だれでも、メモを見て直せる。手でやる手順も「手順」シートに残っている
  if (note) people.B.fix = people.C.fix = 'yes'
  let event = ''
  const at = (m: number, text: string) => {
    if (month === m) event = text
  }
  if (month >= 4) at(4, '取引先が増えて、請求書が60通になりました。')
  if (month >= 9) {
    people.C = { here: 'left', push: 'no', hand: 'no', fix: 'no' }
    at(9, 'Cさんが別の会社へ移りました。')
  }
  if (month >= 12) {
    people.D = { here: 'here', push: 'yes', hand: note ? 'yes' : 'no', fix: note ? 'yes' : 'no' }
    at(12, note ? 'Dさんが入りました。ボタンの押し方とメモの場所を教わりました。' : 'Dさんが入りました。教わったのは、ボタンの押し方だけです。')
  }
  if (month >= 17) at(17, '請求書が120通になりました。')
  if (!note && month >= 18) {
    people.B.hand = month >= 21 ? 'no' : 'fading'
    at(18, 'Bさんは1年半、手で作っていません。手順はうろ覚えです。')
  }
  if (!note && month >= 21) at(21, '手で作る手順は、どこにも書かれていません。')
  if (month >= MOVED) {
    people.A = { here: 'moved', push: 'no', hand: 'no', fix: 'no' }
    at(MOVED, note ? 'Aさんが別の部署へ異動しました。引き継ぎは「メモを見てください」でした。' : 'Aさんが別の部署へ異動しました。引き継ぎは「ボタンを押すだけです」の一言でした。')
  }
  at(TAX_MONTH, '税率が 8% から 10% に変わりました。締め日まで、あと5日です。')
  const more = measure === 'more' && month >= 6
  if (measure === 'more') at(6, '見積書と入金の確認も、マクロにまかせました。')
  const invoices = invoicesAt(month)
  return {
    month,
    invoices,
    handDays: daysByHand(invoices, more ? MORE : 1),
    macroMinutes: more ? 25 : 10,
    people,
    event,
  }
}

/** 直せる人の数(チームにいる人だけ) */
export const fixers = (m: Month) => PEOPLE.filter((w) => m.people[w].here === 'here' && m.people[w].fix === 'yes').length
/** 手で作れる人の数(チームにいる人だけ。うろ覚えは数えない) */
export const handMakers = (m: Month) => PEOPLE.filter((w) => m.people[w].here === 'here' && m.people[w].hand === 'yes').length

/** 締め日まで残っている日 */
export const DAYS_LEFT = 5

/** 税率が変わった月に、それぞれの道を試すとどうなるか */
export type Route = 'push' | 'code' | 'hand' | 'ask'
export interface RouteResult {
  /** 正しい請求書を、締め日までに作れたか */
  ok: boolean
  /** 何が足りなかったか */
  blocked: 'old-rate' | 'nobody-reads' | 'too-slow' | 'nobody-knows' | 'busy' | null
}
export function tryRoute(route: Route, m: Month): RouteResult {
  switch (route) {
    // ボタンは押せる。ただ、税率がコードの中に直接書いてあるので、古い税率のまま作られる
    case 'push':
      return { ok: false, blocked: 'old-rate' }
    case 'code':
      return fixers(m) > 0 ? { ok: true, blocked: null } : { ok: false, blocked: 'nobody-reads' }
    case 'hand':
      if (handMakers(m) === 0) return { ok: false, blocked: 'nobody-knows' }
      return m.handDays <= DAYS_LEFT ? { ok: true, blocked: null } : { ok: false, blocked: 'too-slow' }
    case 'ask':
      return m.people.A.here === 'here' ? { ok: true, blocked: null } : { ok: false, blocked: 'busy' }
  }
}

/** 作った日にしておいたことで、税率の変わった月に直せるか */
export const savedBy = (measure: Measure) => fixers(monthAt(TAX_MONTH, measure)) > 0
