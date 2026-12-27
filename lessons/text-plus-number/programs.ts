// カートの「＋」と「−」を押したときに動くコード。input は画面の数の入力欄
import { num, type Expr, type Line } from './sim.ts'

const count: Expr = { t: 'var', name: 'count' }
const field: Expr = { t: 'field' }
const one: Expr = { t: 'value', value: num(1) }

/** 直す場所。1 は入力欄から取り出すところ、2 は足す 1、3 は入力欄に戻すところ */
export type FixAt = 1 | 2 | 3

export function plus(fix?: FixAt): Line[] {
  return [
    {
      stmt: { t: 'let', name: 'count', expr: fix === 1 ? { t: 'Number', arg: field } : field },
      fixed: fix === 1,
      explain:
        fix === 1
          ? '入力欄の中身を Number( ) で数値に変えてから、count に入れます。'
          : '入力欄 input の中身(value)を取り出して、count という変数に入れます。入力欄には数字のほかの文字も打てるので、中身が数字だけでも、取り出した値はいつも文字列です。',
    },
    {
      stmt: { t: 'set', name: 'count', expr: { t: 'op', op: '+', l: count, r: fix === 2 ? { t: 'Number', arg: one } : one } },
      fixed: fix === 2,
      explain: 'count に 1 を + して、count に入れ直します。+ は、両方が数値なら足し算をして、どちらかが文字列ならつなぎます。',
    },
    {
      stmt: { t: 'field', expr: fix === 3 ? { t: 'Number', arg: count } : count },
      fixed: fix === 3,
      explain: 'count を入力欄に戻して、画面に出します。入力欄には、数値を入れても文字列として入ります。',
    },
  ]
}

export function minus(): Line[] {
  const [first, , last] = plus()
  return [
    first,
    {
      stmt: { t: 'set', name: 'count', expr: { t: 'op', op: '-', l: count, r: one } },
      explain: 'count から 1 を引いて、count に入れ直します。- は、文字列を数値に変えてから引きます。',
    },
    last,
  ]
}
