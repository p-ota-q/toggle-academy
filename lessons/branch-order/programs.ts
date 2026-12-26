// レッスンに出てくるコードと人。どれも架空のお店の例
import type { Branch, Cond, Fields, Program } from './run.ts'

export interface Person {
  name: string
  letter: string
  fields: Fields
  /** お店の決まりでは、いくらになるはずか */
  expect?: string
}

const is = (field: string): Cond => ({ kind: 'is', field })
const discount = (shows: string) => ({ code: `"${shows}"`, shows })
const yen = (n: number) => ({ code: String(n), shows: `${n.toLocaleString('ja-JP')}円` })
const when = (cond: Cond | undefined, value: Branch['value']): Branch => ({ cond, value })

/* お客さん。このお店では、会員のうち、たくさん買った人がゴールド会員になる。だからゴールド会員は、会員でもある */
export const A: Person = { name: 'Aさん', letter: 'A', fields: { 会員: false, ゴールド: false }, expect: 'なし' }
export const B: Person = { name: 'Bさん', letter: 'B', fields: { 会員: true, ゴールド: false }, expect: '5%' }
export const C: Person = { name: 'Cさん', letter: 'C', fields: { 会員: true, ゴールド: true }, expect: '20%' }
/** このお店にいる人の全部の組み合わせ。ゴールドで会員でない人はいない */
export const shoppers = [A, B, C]

/** if を初めて見る */
export const basic: Program = { target: '割引', chains: [{ branches: [when(is('会員'), discount('5%')), when(undefined, discount('なし'))] }] }

/** 決まりのとおりに書いたつもりのコード。ゴールド会員の行に、だれも来ない */
export const written: Program = {
  target: '割引',
  chains: [{ branches: [when(is('会員'), discount('5%')), when(is('ゴールド'), discount('20%')), when(undefined, discount('なし'))] }],
}

export interface Fix { label: string; program: Program; why: string }
export const fixes: Fix[] = [
  {
    label: '2つの順番を入れかえる',
    program: { target: '割引', chains: [{ branches: [when(is('ゴールド'), discount('20%')), when(is('会員'), discount('5%')), when(undefined, discount('なし'))] }] },
    why: 'ゴールドを先に調べるので、Cさんはそこで 20% に決まります。Bさんは次の「会員」で 5% に決まります。',
  },
  {
    label: 'else if をただの if にする',
    program: {
      target: '割引',
      chains: [{ branches: [when(is('会員'), discount('5%'))] }, { branches: [when(is('ゴールド'), discount('20%')), when(undefined, discount('なし'))] }],
    },
    why: 'Bさんが「なし」になりました。2つ目の if も必ず調べるので、その else が 5% を「なし」で上書きしたからです。',
  },
  {
    label: '2つ目に「&& 会員」を足す',
    program: {
      target: '割引',
      chains: [{ branches: [when(is('会員'), discount('5%')), when({ kind: 'and', fields: ['ゴールド', '会員'] }, discount('20%')), when(undefined, discount('なし'))] }],
    },
    why: 'Cさんはまだ 5% です。1つ目の「会員」で決まるので、2つ目の条件をくわしくしても、そこまで来ません。',
  },
]

/** 初めて見るコードで探す。人は、その行のために書いたつもりの人(intended)。この人を通すと、本当の行き先が分かる */
export interface Puzzle {
  title: string
  rule: string
  /** 比べる記号と、その読み方 */
  hint: { sym: string; reads: string }
  program: Program
  people: Person[]
  /** 本文の行の順に、その行のつもりで書いた人の番号 */
  intended: number[]
  /** だれも来ない行があるかを、もれなく確かめるための人たち */
  samples: Fields[]
  right: string
}

const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step)

export const shipping: Puzzle = {
  title: '送料',
  rule: '3,000円以上は送料300円、10,000円以上は無料',
  hint: { sym: '>=', reads: '以上' },
  program: {
    target: '送料',
    chains: [{
      branches: [
        when({ kind: 'cmp', field: '合計', op: '>=', value: 3000 }, yen(300)),
        when({ kind: 'cmp', field: '合計', op: '>=', value: 10000 }, yen(0)),
        when(undefined, yen(600)),
      ],
    }],
  },
  people: [
    { name: 'Dさん', letter: 'D', fields: { 合計: 1000 } },
    { name: 'Eさん', letter: 'E', fields: { 合計: 5000 } },
    { name: 'Fさん', letter: 'F', fields: { 合計: 12000 } },
  ],
  intended: [1, 2, 0],
  samples: range(0, 50000, 10).map((合計) => ({ 合計 })),
  right: '12,000円のFさんも「3,000円以上」に当てはまり、1つ目で決まりました。10,000円以上の人はみんな3,000円以上でもあるので、送料 = 0 の行にはだれも来ません。',
}

export const ticket: Puzzle = {
  title: '入場料',
  rule: '6歳未満は無料、13歳未満は500円、65歳以上は700円、ほかは1,000円',
  hint: { sym: '<', reads: 'より小さい' },
  program: {
    target: '料金',
    chains: [{
      branches: [
        when({ kind: 'cmp', field: '年齢', op: '<', value: 6 }, yen(0)),
        when({ kind: 'cmp', field: '年齢', op: '<', value: 13 }, yen(500)),
        when({ kind: 'cmp', field: '年齢', op: '>=', value: 65 }, yen(700)),
        when(undefined, yen(1000)),
      ],
    }],
  },
  people: [
    { name: 'Gさん', letter: 'G', fields: { 年齢: 4 } },
    { name: 'Hさん', letter: 'H', fields: { 年齢: 10 } },
    { name: 'Jさん', letter: 'J', fields: { 年齢: 70 } },
    { name: 'Kさん', letter: 'K', fields: { 年齢: 30 } },
  ],
  intended: [0, 1, 2, 3],
  samples: range(0, 120, 1).map((年齢) => ({ 年齢 })),
  right: '4歳のGさんは「13歳より小さい」にも当てはまりますが、先にある「6歳より小さい」で決まりました。狭い条件が先にあるので、どの行にも来る人がいます。',
}

const UNITS: Record<string, string> = { 合計: '円', 年齢: '歳' }
/** 手元の札に出す値 */
export const show = (field: string, v: unknown) =>
  typeof v === 'boolean' ? (v ? 'はい' : 'いいえ') : `${Number(v).toLocaleString('ja-JP')}${UNITS[field] ?? ''}`
