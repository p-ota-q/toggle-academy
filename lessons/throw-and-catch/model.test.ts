import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allLines, catchAroundPay, catchAtButton, catchInOrder, compile, MESSAGE, nextAfterThrow, noCatch, run, splitAtThrow, type Event, type Program } from './model.ts'

/** 行の番号(id)を、画面に出る文字にする */
const textOf = (program: Program) => {
  const lines = allLines(program)
  return (id: string) => lines.find((l) => l.id === id)?.text ?? id
}
/** 出来事を、読みやすい1行ずつにする */
const story = (program: Program, events: Event[]) => {
  const t = textOf(program)
  return events.map((e) => {
    switch (e.t) {
      case 'run': return `run ${t(e.line)}`
      case 'throw': return `throw ${t(e.line)}`
      case 'skip': return `skip ${e.lines.map(t).join(' / ')}`
      case 'pass': return `pass ${e.lines.map(t).join(' / ')}`
      case 'catch': return `catch ${t(e.line)}`
      case 'enter': return `enter ${e.fn}`
      case 'leave': return `leave ${e.fn} -> ${e.to === 'top' ? 'top' : t(e.to)}`
      case 'unwind': return `unwind ${e.fn} -> ${e.to === 'top' ? 'top' : t(e.to)}`
      case 'uncaught': return `uncaught ${e.text}`
    }
  })
}

test('画面に出すコードは、JavaScript として読める形になっている', () => {
  const code = (program: Program) => allLines(program).map((l) => `${'  '.repeat(l.depth - 1)}${l.text}`).join('\n')
  assert.equal(
    code(catchAtButton),
    [
      '表示("注文しています…")',
      'try {',
      '  注文する()',
      '  表示("注文を受け付けました")',
      '} catch (e) {',
      '  表示("お支払いできませんでした")',
      '}',
      '払う(3000)',
      '在庫を減らす()',
      'メールを送る()',
      'if (残高 < 金額) {',
      '  throw new Error("残高不足")',
      '}',
      '残高 = 残高 - 金額',
    ].join('\n'),
  )
  // 行の番号は、関数の中で重ならない
  const ids = allLines(catchInOrder).map((l) => l.id)
  assert.equal(new Set(ids).size, ids.length)
})

test('残高が足りれば、呼んだ関数が終わるたびに、呼んだ行に戻って次の行へ進む', () => {
  const out = run(noCatch, 5000)
  assert.deepEqual(story(noCatch, out.events), [
    'enter ボタン',
    'run 表示("注文しています…")',
    'run 注文する()',
    'enter 注文する',
    'run 払う(3000)',
    'enter 払う',
    'run if (残高 < 金額) {',
    'pass throw new Error("残高不足")',
    'run 残高 = 残高 - 金額',
    'leave 払う -> 払う(3000)',
    'run 在庫を減らす()',
    'run メールを送る()',
    'leave 注文する -> 注文する()',
    'run 表示("注文を受け付けました")',
    'leave ボタン -> top',
  ])
  assert.equal(out.balance, 2000)
  assert.equal(out.screen, MESSAGE.done)
  assert.ok(out.stock && out.mail && !out.uncaught)
})

test('だれも受け止めなければ、例外はいちばん外まで抜けて、画面は「注文しています…」のまま', () => {
  const out = run(noCatch, 1200)
  const s = story(noCatch, out.events)
  assert.deepEqual(s.slice(s.indexOf('throw throw new Error("残高不足")')), [
    'throw throw new Error("残高不足")',
    'skip 残高 = 残高 - 金額',
    'unwind 払う -> 払う(3000)',
    'skip 在庫を減らす() / メールを送る()',
    'unwind 注文する -> 注文する()',
    'skip 表示("注文を受け付けました")',
    'unwind ボタン -> top',
    'uncaught Uncaught Error: 残高不足',
  ])
  assert.equal(out.screen, MESSAGE.wait)
  assert.equal(out.balance, 1200)
  assert.ok(!out.stock && !out.mail && out.uncaught)
  assert.deepEqual(out.console, ['Uncaught Error: 残高不足'])
})

test('ボタンの関数で受け止めると、続きを飛ばして catch へ移り、お客さんに伝える', () => {
  const out = run(catchAtButton, 1200)
  const s = story(catchAtButton, out.events)
  assert.deepEqual(s.slice(s.indexOf('throw throw new Error("残高不足")')), [
    'throw throw new Error("残高不足")',
    'skip 残高 = 残高 - 金額',
    'unwind 払う -> 払う(3000)',
    'skip 在庫を減らす() / メールを送る()',
    'unwind 注文する -> 注文する()',
    'skip 表示("注文を受け付けました")',
    'catch } catch (e) {',
    'run 表示("お支払いできませんでした")',
    'leave ボタン -> top',
  ])
  assert.equal(out.screen, MESSAGE.failed)
  assert.ok(!out.stock && !out.mail && !out.uncaught)
  assert.equal(textOf(catchAtButton)(nextAfterThrow(out.events)!), '表示("お支払いできませんでした")')
  // 止めて見せる所は、throw の行
  const { before } = splitAtThrow(out.events)
  assert.equal(before.at(-1)?.t, 'throw')
})

test('残高が足りるときは、catch の中は動かない', () => {
  const out = run(catchAtButton, 5000)
  const s = story(catchAtButton, out.events)
  assert.ok(s.includes('pass } catch (e) { / 表示("お支払いできませんでした")'))
  assert.equal(out.screen, MESSAGE.done)
})

test('払う の1行だけを囲むと、払えていないのに在庫を減らし、メールを送り、「受け付けました」と出る', () => {
  const out = run(catchAroundPay, 1200)
  assert.equal(out.screen, MESSAGE.done)
  assert.equal(out.balance, 1200)
  assert.ok(out.stock && out.mail)
  assert.deepEqual(out.console, ['Error: 残高不足'])
  assert.equal(textOf(catchAroundPay)(nextAfterThrow(out.events)!), 'console.error(e)')
})

test('注文する の中を全部囲むと、在庫とメールは止まるが、ボタンの関数は気づかず「受け付けました」と出る', () => {
  const out = run(catchInOrder, 1200)
  assert.equal(out.screen, MESSAGE.done)
  assert.ok(!out.stock && !out.mail && !out.uncaught)
  assert.deepEqual(out.console, ['Error: 残高不足'])
})

test('置き場所を変えたときに足した行には、印が付く', () => {
  const tryStmt = catchInOrder.注文する[0]
  assert.equal(tryStmt.k, 'try')
  const handler = tryStmt.k === 'try' ? tryStmt.handler : []
  const added = compile(catchInOrder, '注文する', [tryStmt, ...handler]).lines.filter((l) => l.added).map((l) => l.text)
  assert.deepEqual(added, ['try {', '} catch (e) {', 'console.error(e)', '}'])
})
