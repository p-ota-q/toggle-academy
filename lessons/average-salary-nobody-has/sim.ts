// 10人の年収と、平均・中央値の計算。画面に出す数は、全部ここで計算する(台本で書かない)。
// 例の会社と人は架空のもの。単位は万円

export interface Person {
  /** 絵の中で、その人を見分ける番号 */
  id: number
  /** 年収(万円) */
  pay: number
  boss?: boolean
}

/** 小さな会社で働く10人。社長が1人だけ飛び抜けている。並びは、求人を見た人が知る順(年収の順ではない) */
export const PEOPLE: readonly Person[] = [
  { id: 0, pay: 300 },
  { id: 1, pay: 280 },
  { id: 2, pay: 340 },
  { id: 3, pay: 3300, boss: true },
  { id: 4, pay: 260 },
  { id: 5, pay: 310 },
  { id: 6, pay: 300 },
  { id: 7, pay: 290 },
  { id: 8, pay: 320 },
  { id: 9, pay: 300 },
]

/** 社長の年収を変えた10人(ほかの9人は同じ) */
export const withBossPay = (pay: number): Person[] => PEOPLE.map((p) => (p.boss ? { ...p, pay } : { ...p }))

export const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0)

/** 平均(算術平均): 全部を足して、人数で割る */
export const mean = (values: readonly number[]) => sum(values) / values.length

/** 中央値: 低い順に並べた真ん中。人数が偶数なら、真ん中の2人の平均 */
export function median(values: readonly number[]) {
  const s = [...values].sort((a, b) => a - b)
  const n = s.length
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2
}

/** 低い順に並べたときの、人の番号の並び。同じ額なら、元の並びの順 */
export const lowToHigh = (people: readonly Person[]) => [...people].sort((a, b) => a.pay - b.pay || a.id - b.id).map((p) => p.id)

/** 低い順に並べた n 人を、両はしから1人ずつ外していく。rounds[k] は k 回目に外す2人の位置。
 *  最後に残った1人か2人(middle)が、中央値の人 */
export function trimFromEnds(n: number) {
  const rounds: [number, number][] = []
  let lo = 0
  let hi = n - 1
  while (hi - lo >= 2) {
    rounds.push([lo, hi])
    lo += 1
    hi -= 1
  }
  const middle = lo === hi ? [lo] : [lo, hi]
  return { rounds, middle }
}

/** 平均にならす: 平均より多い人の、多い分を、平均より少ない人に配る。
 *  from から to へ、amount 万円。配ったあとは、全員がちょうど平均になる */
export function levelOut(people: readonly Person[]) {
  const level = mean(people.map((p) => p.pay))
  const givers = people.filter((p) => p.pay > level)
  const takers = people.filter((p) => p.pay < level)
  const moves: { from: number; to: number; amount: number }[] = []
  let gi = 0
  let left = givers[0] ? givers[0].pay - level : 0
  for (const t of takers) {
    let need = level - t.pay
    while (need > 1e-9 && gi < givers.length) {
      const give = Math.min(need, left)
      moves.push({ from: givers[gi].id, to: t.id, amount: give })
      need -= give
      left -= give
      if (left <= 1e-9) {
        gi += 1
        left = givers[gi] ? givers[gi].pay - level : 0
      }
    }
  }
  return { level, moves }
}

/** 用意したお金(budget)を、order の順に、年収の額だけ払っていく。足りなければ、そこで尽きる */
export function payOut(people: readonly Person[], order: readonly number[], budget: number) {
  let left = budget
  return order.map((id) => {
    const need = people.find((p) => p.id === id)!.pay
    const paid = Math.min(need, Math.max(0, left))
    left -= paid
    return { id, need, paid, short: need - paid }
  })
}

/** center の前後 range 万円に入る人の番号 */
export const near = (people: readonly Person[], center: number, range = 100) =>
  people.filter((p) => Math.abs(p.pay - center) <= range).map((p) => p.id)

/** 万円の額を、3けたごとに「,」を入れて書く */
export const yen = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
