// レッスンで読むコード。例はすべて架空のお店
import { layout, run, type Stmt } from './run.ts'

/** 合計が 5000 以上なら送料 0、そうでなければ 500 */
export const shippingFee: Stmt = {
  kind: 'def',
  name: '送料',
  param: '合計',
  body: [
    { kind: 'if', param: '合計', atLeast: 5000, then: [{ kind: 'return', value: { num: 0 } }] },
    { kind: 'return', value: { num: 500 } },
  ],
}

/** 1. 関数を書いただけ */
export const onlyWritten: Stmt[] = [shippingFee]

/** 2〜3. 呼んで、答えを箱に入れる */
export const callWith = (total: number): Stmt[] => [
  shippingFee,
  { kind: 'let', name: '答え' },
  { kind: 'set', name: '答え', value: { call: '送料', arg: total } },
]

export interface Choice {
  label: string
  program: Stmt[]
  right: boolean
  why: string
  /** ボタンの文字を、コードの書き方で出す */
  code?: boolean
}

/** 3. 6000 を渡すと、「答え」に何が入るか */
export const second = callWith(6000)
const secondAnswer = run(second).vars['答え']
export const secondChoices: Choice[] = [
  { label: '6000', why: '渡した 6000 は「合計」の箱に入って、比べるのに使われただけです。返ってくるのは return の答えです。' },
  { label: '500', why: '6000 は 5000 以上なので return 0 で返りました。return で手順は終わるので、下の return 500 は動いていません。' },
  { label: '0', why: '6000 は 5000 以上なので、return 0 で 0 が返り、手順はそこで終わりました。' },
].map((c) => ({ ...c, program: second, right: Number(c.label) === secondAnswer }))

/** 4. 最後に足す1行。受け取らない、呼ばない、受け取る */
const slotted = (last: Stmt): Stmt[] => [shippingFee, { kind: 'let', name: '答え' }, last]
export const blank = slotted({ kind: 'slot' })
const lastLines: { stmt: Stmt; why: string }[] = [
  { stmt: { kind: 'expr', value: { call: '送料', arg: 4200 } }, why: '呼ばれて 500 が返ってきましたが、受け取る先が無いので捨てられました。エラーは出ません。' },
  { stmt: { kind: 'set', name: '答え', value: { fn: '送料' } }, why: 'かっこが無いので呼んでいません。中の手順は動かず、関数そのものが箱に入りました。' },
  { stmt: { kind: 'set', name: '答え', value: { call: '送料', arg: 4200 } }, why: '4200 を渡して呼び、返ってきた 500 を「答え」の箱に入れました。' },
]
export const lastChoices: Choice[] = lastLines.map(({ stmt, why }) => {
  const program = slotted(stmt)
  const { lines } = layout(program)
  return { label: lines.at(-1)!.plain.trim(), program, why, code: true, right: run(program).vars['答え'] === 500 }
})

/** 5. 初めて見るコード。書いてある関数が、全部動くわけではない */
export const unfamiliar: Stmt[] = [
  { kind: 'def', name: '割引', param: '金額', body: [{ kind: 'return', value: { calc: ['金額', '-', 300] } }] },
  { kind: 'def', name: 'ポイント', param: '金額', body: [{ kind: 'return', value: { calc: ['金額', '/', 100] } }] },
  { kind: 'let', name: 'もらえる' },
  { kind: 'set', name: 'もらえる', value: { call: 'ポイント', arg: 4200 } },
]
const unfamiliarAnswer = run(unfamiliar).vars['もらえる']
export const unfamiliarChoices: Choice[] = [
  { label: '39', why: '「割引」は定義してあるだけで、一度も呼ばれていません。書いてある関数が上から全部動くわけではありません。' },
  { label: '42', why: '呼んでいるのは最後の行の「ポイント」だけで、4200 を 100 で割った 42 が返りました。' },
  { label: '4200', why: '渡した 4200 は「金額」の箱に入って、計算に使われます。返ってくるのは return の答えです。' },
].map((c) => ({ ...c, program: unfamiliar, right: Number(c.label) === unfamiliarAnswer }))
