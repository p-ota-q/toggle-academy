import assert from 'node:assert/strict'
import { test } from 'node:test'
import { plan, run } from './trip.ts'

test('切れなければ、DB に1件書かれ、画面に「注文できました」が届く', () => {
  const { ledger, screen } = run('none', 'order', [])
  assert.deepEqual(ledger, [1])
  assert.deepEqual(screen, { kind: 'ordered', id: 1 })
})

test('行きで切れると、DB には何も残らず、画面は「失敗」', () => {
  const { ledger, screen } = run('go', 'order', [])
  assert.deepEqual(ledger, [])
  assert.equal(screen.kind, 'failed')
})

test('帰りで切れると、画面は同じ「失敗」なのに、DB には注文が残る', () => {
  const go = run('go', 'order', [])
  const back = run('back', 'order', [])
  assert.deepEqual(back.screen, go.screen)
  assert.deepEqual(back.ledger, [1])
})

test('帰りで切れたあと、もう一度注文すると2件になる', () => {
  const first = run('back', 'order', [])
  const again = run('none', 'order', first.ledger)
  assert.deepEqual(again.ledger, [1, 2])
  assert.deepEqual(again.screen, { kind: 'ordered', id: 2 })
})

test('確かめる頼みは、帳簿を変えずに、入っている注文を返す', () => {
  const first = run('back', 'order', [])
  const look = run('none', 'look', first.ledger)
  assert.deepEqual(look.ledger, [1])
  assert.deepEqual(look.screen, { kind: 'found', ids: [1] })
})

test('道のりは、切れた場所で終わる。帰りの線は DB の後にしか始まらない', () => {
  const steps = plan('back').steps
  const db = steps.findIndex((s) => s.kind === 'db')
  const firstBack = steps.findIndex((s) => s.kind === 'move' && s.lane === 'back')
  assert.ok(db >= 0 && db < firstBack)
  assert.deepEqual(steps.at(-1), { kind: 'lost', lane: 'back' })
  assert.equal(plan('go').steps.some((s) => s.kind === 'db'), false)
})
