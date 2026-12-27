// 名簿から1人を探す2つの手順と、かかる回数と時間。画面から切り離して、テストをかける

/** あいうえお順に並んだ、16人の架空の名簿 */
export const NAMES = ['あべ', 'いとう', 'うえの', 'えんどう', 'おがわ', 'かとう', 'きむら', 'くどう', 'こばやし', 'さとう', 'しみず', 'すずき', 'たなか', 'なかむら', 'はやし', 'わたなべ']
/** 場面1と2で探す人 */
export const TARGET = 'しみず'
/** 場面6で探す、名簿にいない人 */
export const ABSENT = 'もり'

/** 人が手で探すとき、1回にかかる時間(秒)。仕組みを見せるために決めた数 */
export const SCAN_SECONDS = 1
export const HALF_SECONDS = 7
/** 場面5の機械は、1秒に何人を見られるか */
export const MACHINE_PER_SECOND = 10_000

/** 探す名前が、開いた名前より前か、後ろか、その人か */
export type Side = 'before' | 'after' | 'here'
/** ひらがなは、文字の番号の順が、あいうえお順と同じになっている(このレッスンの名前の範囲で) */
export const sideOf = (target: string, opened: string): Side => (target === opened ? 'here' : target < opened ? 'before' : 'after')

export const middle = (lo: number, hi: number) => Math.floor((lo + hi) / 2)

export interface HalfStep {
  /** 開いたページ(0 から) */
  opened: number
  side: Side
  /** この1回のあとに残る範囲。残りがなければ lo > hi */
  lo: number
  hi: number
}
/** 真ん中を開いて、残りを半分にしぼる(二分探索)。見つかるか、残りがなくなったら終わる */
export function halfPath(names: string[], target: string): HalfStep[] {
  const steps: HalfStep[] = []
  let lo = 0
  let hi = names.length - 1
  while (lo <= hi) {
    const opened = middle(lo, hi)
    const side = sideOf(target, names[opened])
    if (side === 'after') lo = opened + 1
    if (side === 'before') hi = opened - 1
    steps.push({ opened, side, lo, hi })
    if (side === 'here') break
  }
  return steps
}

/** 1人目から順に見る(線形探索)。見つかったところか、最後まで見たところで終わる。見た回数を返す */
export function scanCount(names: string[], target: string) {
  const at = names.indexOf(target)
  return at < 0 ? names.length : at + 1
}

/** n 人の名簿で、いちばん後ろの人を探すときに、1人目から見る回数 */
export const scanSteps = (n: number) => n
/** n 人の名簿で、いちばん後ろの人を探すときに、真ん中を開く回数。halfPath と同じ決め方で数える */
export function halfSteps(n: number) {
  let lo = 0
  let hi = n - 1
  let count = 0
  while (lo <= hi) {
    count += 1
    const opened = middle(lo, hi)
    if (opened === n - 1) return count
    lo = opened + 1
  }
  return count
}

const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const YEAR = 365.25 * DAY
const MONTH = YEAR / 12

/** 秒を、読みやすい長さにする。いちばん大きい2つの単位まで */
export function duration(seconds: number): string {
  const s = Math.round(seconds)
  if (s < MINUTE) return `${s}秒`
  if (s < HOUR) {
    const m = Math.floor(s / MINUTE)
    const rest = s % MINUTE
    return rest ? `${m}分${rest}秒` : `${m}分`
  }
  if (s < DAY) {
    let h = Math.floor(s / HOUR)
    let m = Math.round((s % HOUR) / MINUTE)
    if (m === 60) [h, m] = [h + 1, 0]
    return m ? `${h}時間${m}分` : `${h}時間`
  }
  if (s < YEAR) {
    let d = Math.floor(s / DAY)
    let h = Math.round((s % DAY) / HOUR)
    if (h === 24) [d, h] = [d + 1, 0]
    return h ? `${d}日${h}時間` : `${d}日`
  }
  let y = Math.floor(s / YEAR)
  let mo = Math.round((s % YEAR) / MONTH)
  if (mo === 12) [y, mo] = [y + 1, 0]
  return mo ? `${y}年${mo}か月` : `${y}年`
}

/** 人数を、読みやすい数にする */
export function people(n: number): string {
  if (n >= 100_000_000 && n % 100_000_000 === 0) return `${n / 100_000_000}億`
  if (n >= 10_000 && n % 10_000 === 0) return `${(n / 10_000).toLocaleString('ja-JP')}万`
  return n.toLocaleString('ja-JP')
}

/** 棒が、端から端までの何倍の長さか。収まらない棒に付ける札 */
export function times(ratio: number): string {
  if (ratio < 1000) return `約${Math.round(ratio)}倍`
  const digits = Math.floor(Math.log10(ratio)) - 1
  const round = Math.round(ratio / 10 ** digits) * 10 ** digits
  return `約${people(round)}倍`
}

/** 場面6の「適当なページを開く」手順で開くページ。毎回同じ並びになるよう、決まった数から作る */
export function randomPages(count: number, size = NAMES.length, seed = 7) {
  const pages: number[] = []
  let x = seed
  for (let i = 0; i < count; i++) {
    x = (x * 1103515245 + 12345) % 2147483648
    pages.push(Math.floor((x / 2147483648) * size))
  }
  return pages
}
