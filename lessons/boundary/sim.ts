// 境目の値のレッスンの計算。画面(main.ts)から切り離して、テストをかける(sim.test.ts)

/** 2行目の比べ方。「>」は等しいときに「いいえ」、「>=」は等しいときも「はい」 */
export type Op = '>' | '>='
export interface Cond {
  op: Op
  n: number
}
export const compare = (v: number, c: Cond) => (c.op === '>' ? v > c.n : v >= c.n)

/* ---- 送料: 決まりは「5,000円以上で送料無料」。送料は 500円 ---- */
export const FEE = 500
export const LINE = 5000
/** 決まりどおりの送料 */
export const ruleFee = (total: number) => (total >= LINE ? 0 : FEE)
/** コードが出す送料。2行目の if (total ? n) が「はい」なら 0 にする */
export const codeFee = (total: number, c: Cond) => (compare(total, c) ? 0 : FEE)
/** 最初に書いたコード(> を使ってしまった) */
export const WRITTEN: Cond = { op: '>', n: 5000 }

/** 直し方の候補。正しいのは1つだけ */
export interface Fix {
  cond: Cond
  right: boolean
}
export const FIXES: Fix[] = [
  { cond: { op: '>=', n: 5000 }, right: true },
  { cond: { op: '>', n: 4000 }, right: false },
  { cond: { op: '>=', n: 5001 }, right: false },
]
/** 境目と、その両どなり */
export const EDGE_TESTS = [4999, 5000, 5001]

/* ---- 注文の個数: 決まりは「1回の注文は10個まで」 ---- */
export type Answer = '受付' | 'お断り'
export const ruleOrder = (count: number): Answer => (count <= 10 ? '受付' : 'お断り')
/** 中の見えないコード。>= を使ったので、10個ちょうども断ってしまう */
export const HIDDEN: Cond = { op: '>=', n: 10 }
export const codeOrder = (count: number): Answer => (compare(count, HIDDEN) ? 'お断り' : '受付')
/** 3回で試す個数の候補 */
export const TEST_SETS: { counts: number[]; right: boolean }[] = [
  { counts: [2, 4, 6], right: false },
  { counts: [9, 10, 11], right: true },
  { counts: [5, 12, 15], right: false },
]

/** 試した値のうち、決まりと違う結果が出たもの */
export function caught<T>(tests: number[], rule: (v: number) => T, code: (v: number) => T) {
  return tests.filter((v) => rule(v) !== code(v))
}

/** from から to まで(どちらも含む)の整数で、同じ答えが続くところをまとめる。絵の帯を作るのに使う */
export interface Run<T> {
  from: number
  to: number
  value: T
  /** 決まりと違う答えか */
  bad: boolean
}
export function runs<T>(from: number, to: number, code: (v: number) => T, rule: (v: number) => T = code): Run<T>[] {
  const out: Run<T>[] = []
  for (let v = from; v <= to; v++) {
    const value = code(v)
    const bad = value !== rule(v)
    const last = out.at(-1)
    if (last && last.value === value && last.bad === bad) last.to = v
    else out.push({ from: v, to: v, value, bad })
  }
  return out
}

/** 数直線の見える範囲。1つの整数 v は、v から v+1 の幅を持つ */
export interface View {
  from: number
  /** 見える最後の整数 */
  to: number
  ticks: number[]
  /** 1つずつのマスに区切って見せるか */
  cells: boolean
}
const steps = (from: number, to: number, by: number) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by)
/** 拡大の段。1目盛りが 1,000円、100円、10円、1円になる */
export const ZOOM: View[] = [
  { from: 3000, to: 7000, ticks: steps(3000, 7000, 1000), cells: false },
  { from: 4800, to: 5200, ticks: steps(4800, 5200, 100), cells: false },
  { from: 4980, to: 5020, ticks: steps(4980, 5020, 10), cells: false },
  { from: 4997, to: 5003, ticks: steps(4997, 5003, 1), cells: true },
]
export const COUNTS: View = { from: 1, to: 15, ticks: steps(1, 15, 1), cells: true }

/** 見える範囲の中での位置(0〜100%)。v が整数なら、そのマスの左はし */
export const at = (view: View, v: number) => ((v - view.from) / (view.to + 1 - view.from)) * 100
/** 1円(1個)の幅が、見える範囲の何%か */
export const unit = (view: View) => 100 / (view.to + 1 - view.from)

/** 3桁ごとにカンマを付ける(画面の金額) */
export const yen = (v: number) => v.toLocaleString('en-US')
