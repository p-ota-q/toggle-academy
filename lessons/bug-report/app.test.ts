import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COUPON_REFUSED, ORDER_FAILED, run, type Step } from './app.ts'

test('お客さんがした順番(クーポンを使ってから2個にする)だけ、注文を断られる', () => {
  const r = run(['coupon', 'two', 'order'])
  assert.equal(r.ok, false)
  assert.equal(r.message, ORDER_FAILED)
  // 画面の合計は合っているので、お客さんには原因が見えない
  assert.equal(r.total, 860)
  assert.equal(r.sent, 380)
  assert.equal(r.correct, 860)
})

test('開発者のいつもの手順や、よくある手順では、注文できる', () => {
  const tries: Step[][] = [['order'], ['two', 'order'], ['coupon', 'order'], ['two', 'coupon', 'order']]
  for (const steps of tries) assert.equal(run(steps).ok, true, steps.join(' → '))
  assert.equal(run(['order']).total, 480)
  assert.equal(run(['two', 'coupon', 'order']).total, 860)
})

test('クーポンと2個にするの、2つの順番のうち、断られるのは片方だけ', () => {
  const failing = [['coupon', 'two'], ['two', 'coupon']].filter((s) => !run([...(s as Step[]), 'order']).ok)
  assert.deepEqual(failing, [['coupon', 'two']])
})

test('途中の手順のあとも、そのときの個数と合計が画面に出る', () => {
  assert.deepEqual([run(['coupon']).total, run(['coupon', 'two']).total, run(['coupon', 'two']).qty], [380, 860, 2])
  assert.equal(run(['coupon', 'two']).sent, undefined)
})

test('直したあとは、報告の手順でも 860円で注文できる', () => {
  const r = run(['coupon', 'two', 'order'], { fixed: true })
  assert.equal(r.ok, true)
  assert.equal(r.total, 860)
  assert.equal(r.sent, 860)
})

test('お茶を入れてからクーポンを使うと、クーポンを断られる。お弁当だけなら使える', () => {
  assert.equal(run(['coupon']).ok, true)
  const r = run(['tea', 'coupon'])
  assert.equal(r.ok, false)
  assert.equal(r.message, COUPON_REFUSED)
})
