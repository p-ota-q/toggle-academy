import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blank, callWith, lastChoices, onlyWritten, second, secondChoices, unfamiliar, unfamiliarChoices } from './programs.ts'
import { layout, run } from './run.ts'

// 画面のコードと同じ関数を、本物の JavaScript で書いたもの。動かした結果を比べる
function 送料(合計: number) {
  if (合計 >= 5000) {
    return 0
  }
  return 500
}
function 割引(金額: number) {
  return 金額 - 300
}
function ポイント(金額: number) {
  return 金額 / 100
}

const bodyLines = (program: Parameters<typeof run>[0], fn: string) =>
  layout(program).lines.flatMap((l, i) => (l.inside === fn ? [i] : []))

test('画面に出すコードは、ふつうの JavaScript の書き方になっている', () => {
  assert.deepEqual(
    layout(callWith(4200)).lines.map((l) => l.plain),
    ['function 送料(合計) {', '  if (合計 >= 5000) {', '    return 0', '  }', '  return 500', '}', 'let 答え', '答え = 送料(4200)'],
  )
  assert.deepEqual(lastChoices.map((c) => c.label), ['送料(4200)', '答え = 送料', '答え = 送料(4200)'])
  assert.equal(layout(blank).lines.length, 8)
})

test('関数を書いただけでは、中の手順は1行も動かない', () => {
  const { events, ran } = run(onlyWritten)
  assert.deepEqual(events.map((e) => e.type), ['prepare', 'end'])
  assert.equal(ran.size, 0)
})

test('呼ぶと、引数が箱に入って手順が動き、答えが呼んだ所へ戻る', () => {
  for (const total of [4200, 4999, 5000, 6000]) {
    const { vars, events } = run(callWith(total))
    assert.equal(vars['答え'], 送料(total))
    const call = events.find((e) => e.type === 'call')
    const back = events.find((e) => e.type === 'return')
    assert.ok(call && back && call.type === 'call' && back.type === 'return')
    assert.equal(call.arg, total)
    assert.equal(back.to, call.line)
  }
})

test('return で手順は終わる。6000 なら、下の return 500 は動かない', () => {
  const { ran, lines } = run(second)
  const last = lines.findIndex((l) => l.plain.trim() === 'return 500')
  assert.equal(ran.has(last), false)
  assert.deepEqual(secondChoices.filter((c) => c.right).map((c) => c.label), [String(送料(6000))])
})

test('最後の1行: 受け取らないと捨てられ、かっこが無いと呼ばれない', () => {
  const [drop, noCall, receive] = lastChoices.map((c) => run(c.program))
  assert.equal(drop.vars['答え'], undefined)
  assert.ok(drop.events.some((e) => e.type === 'drop' && e.value === 500))
  assert.deepEqual(noCall.vars['答え'], { fn: '送料' })
  assert.equal(noCall.events.some((e) => e.type === 'call'), false)
  assert.equal(receive.vars['答え'], 500)
  assert.deepEqual(lastChoices.map((c) => c.right), [false, false, true])
})

test('初めて見るコード: 呼ばれていない「割引」は動かない', () => {
  const { vars, ran } = run(unfamiliar)
  assert.equal(vars['もらえる'], ポイント(4200))
  assert.ok(bodyLines(unfamiliar, '割引').every((i) => !ran.has(i)))
  // 39 は、割引のあとにポイントを通したと読みちがえたときの数
  assert.equal(ポイント(割引(4200)), 39)
  assert.deepEqual(unfamiliarChoices.filter((c) => c.right).map((c) => c.label), ['42'])
})
