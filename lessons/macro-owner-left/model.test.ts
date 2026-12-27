import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DAYS_LEFT, MOVED, TAX_MONTH, beforeMacro, daysByHand, fixers, handMakers, monthAt, savedBy, tryRoute } from './model.ts'

test('マクロができる前は、40通を手で作ると3日かかる。マクロなら10分', () => {
  assert.equal(beforeMacro().handDays, 3)
  assert.equal(daysByHand(40), 3)
  assert.equal(monthAt(0).macroMinutes, 10)
})

test('2年で請求書は3倍になり、手で作ると9日かかる量になる', () => {
  assert.equal(monthAt(0).invoices, 40)
  assert.equal(monthAt(TAX_MONTH).invoices, 120)
  assert.equal(monthAt(TAX_MONTH).handDays, 9)
  assert.ok(monthAt(TAX_MONTH).handDays > DAYS_LEFT, '手で作ると、締め日に間に合わない')
  // 請求書の数は減らない
  for (let m = 1; m <= TAX_MONTH; m++) assert.ok(monthAt(m).invoices >= monthAt(m - 1).invoices)
})

test('作った日は、直せるのはAさんだけ。手で作れる人は3人いる', () => {
  const day0 = monthAt(0)
  assert.equal(fixers(day0), 1)
  assert.equal(handMakers(day0), 3)
})

test('何もしないと、Aさんの異動で直せる人が0人になり、手で作れる人も0人になる', () => {
  assert.equal(fixers(monthAt(MOVED - 1)), 1)
  const after = monthAt(TAX_MONTH)
  assert.equal(after.people.A.here, 'moved')
  assert.equal(fixers(after), 0)
  assert.equal(handMakers(after), 0)
  assert.equal(monthAt(19).people.B.hand, 'fading')
})

test('税率が変わった月は、何もしていなければ、どの道も行き止まり', () => {
  const m = monthAt(TAX_MONTH)
  assert.deepEqual(tryRoute('push', m), { ok: false, blocked: 'old-rate' })
  assert.deepEqual(tryRoute('code', m), { ok: false, blocked: 'nobody-reads' })
  assert.deepEqual(tryRoute('hand', m), { ok: false, blocked: 'nobody-knows' })
  assert.deepEqual(tryRoute('ask', m), { ok: false, blocked: 'busy' })
})

test('作った日に書いて残すと、直せる。バックアップ、パスワード、もっとまかせる、では直せない', () => {
  assert.equal(savedBy('note'), true)
  assert.equal(savedBy('backup'), false)
  assert.equal(savedBy('password'), false)
  assert.equal(savedBy('more'), false)
  const note = monthAt(TAX_MONTH, 'note')
  assert.equal(fixers(note), 2, 'BさんとDさん')
  assert.equal(tryRoute('code', note).ok, true)
  // 手順が残っていても、120通を手で作ると9日かかる
  assert.deepEqual(tryRoute('hand', note), { ok: false, blocked: 'too-slow' })
})

test('もっと多くの仕事をまかせると、止まったときに手でやる量が増える', () => {
  assert.equal(monthAt(TAX_MONTH, 'more').handDays, 15)
  assert.ok(monthAt(TAX_MONTH, 'more').handDays > monthAt(TAX_MONTH).handDays)
})

test('出来事の文は、その月だけに出る', () => {
  assert.match(monthAt(MOVED).event, /異動/)
  assert.equal(monthAt(MOVED + 1).event.includes('異動'), false)
  assert.match(monthAt(TAX_MONTH).event, /税率/)
  assert.equal(monthAt(1).event, '')
})
