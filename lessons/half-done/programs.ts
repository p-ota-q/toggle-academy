// レッスンで送る SQL。表や列の名前は、読みやすいように日本語にした(実際には英語の名前が多い)。
// 名前、金額、会員番号は架空のもの
import type { Stmt } from './sim.ts'

export const BANK = { A: 10000, B: 0 }
export const MONEY = ['A', 'B']
export const POINTS = { pt: 1500, coupon: 0 }

const minus = (who: 'A' | 'B', amount: number): Stmt => ({
  kind: 'change',
  sql: `UPDATE 口座 SET 残高 = 残高 - ${amount}\nWHERE 名義 = '${who}';`,
  explain: `口座の表で、名義が ${who} の行の残高から ${amount.toLocaleString('en-US')} を引きます。`,
  row: who,
  delta: -amount,
})
const plus = (who: 'A' | 'B', amount: number): Stmt => ({
  kind: 'change',
  sql: `UPDATE 口座 SET 残高 = 残高 + ${amount}\nWHERE 名義 = '${who}';`,
  explain: `口座の表で、名義が ${who} の行の残高に ${amount.toLocaleString('en-US')} を足します。`,
  row: who,
  delta: amount,
})
const begin = (explain = 'ここからトランザクションを始める、という合図です。COMMIT までの変更は、まだ確定しません。'): Stmt => ({
  kind: 'begin',
  sql: 'BEGIN;',
  explain,
})
const commit = (explain = 'BEGIN からここまでの変更を、全部まとめて確定します(コミット)。'): Stmt => ({
  kind: 'commit',
  sql: 'COMMIT;',
  explain,
})

/** BEGIN を書かずに、2つの UPDATE を続けて送る。1つ送るたびに、その場でコミットされる */
export const plain = (): Stmt[] => [minus('A', 3000), plus('B', 3000)]
/** 順番を入れかえ、先に B を増やす */
export const swapped = (): Stmt[] => [plus('B', 3000), minus('A', 3000)]
/** BEGIN と COMMIT ではさむ */
export const wrapped = (): Stmt[] => [begin(), minus('A', 3000), plus('B', 3000), commit()]

/** ポイント 500 を引換券1枚に替える。BEGIN と COMMIT はあるが、2つに分かれている */
export const split = (): Stmt[] => [
  begin('1つ目のトランザクションを始めます。'),
  {
    kind: 'change',
    sql: 'UPDATE 会員 SET ポイント = ポイント - 500\nWHERE 番号 = 7;',
    explain: '会員の表で、番号 7 の会員のポイントから 500 を引きます。',
    row: 'pt',
    delta: -500,
  },
  commit('1つ目のトランザクションを確定します。ポイントを引いた変更は、ここで確定します。'),
  begin('2つ目のトランザクションを始めます。'),
  {
    kind: 'change',
    sql: 'INSERT INTO 引換券 (会員番号)\nVALUES (7);',
    explain: '引換券の表に、会員 7 の引換券を1枚加えます。',
    row: 'coupon',
    delta: 1,
  },
  commit('2つ目のトランザクションを確定します。'),
]
