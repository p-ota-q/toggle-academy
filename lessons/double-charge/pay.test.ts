import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AUTO, OPS, PRICE, REBUY, RETRY, serve, timeline, toRequests, wanted, yen } from './pay.ts'

test('金額は、3けたごとに区切って書く', () => {
  assert.equal(yen(PRICE), '1,800円')
  assert.equal(yen(PRICE * 2), '3,600円')
  assert.equal(yen(0), '0円')
})

test('送り直しと、もう1冊の買い物は、サーバーに届く中身がまったく同じ', () => {
  assert.equal(wanted(RETRY), 1)
  assert.equal(wanted(AUTO), 1)
  assert.equal(wanted(REBUY), 2)
  assert.deepEqual(toRequests(RETRY), toRequests(REBUY))
  assert.deepEqual(toRequests(AUTO), toRequests(REBUY))
})

test('中身だけで決める決まりは、どちらかの場合で請求を間違える', () => {
  // 届くたびに請求すると、送り直しが2回払いになる
  assert.equal(serve('every', toRequests(RETRY)).total, PRICE * 2)
  assert.equal(serve('every', toRequests(REBUY)).total, PRICE * 2)
  // 同じ中身の2回目を請求しないと、もう1冊の買い物が抜ける
  assert.equal(serve('skipSame', toRequests(RETRY)).total, PRICE)
  assert.equal(serve('skipSame', toRequests(REBUY)).total, PRICE)
})

test('受付番号を付けると、送り直しには控えの結果を返し、新しい買い物には請求する', () => {
  const retry = serve('keyReplay', toRequests(RETRY, ['5207']))
  assert.equal(retry.total, PRICE)
  assert.deepEqual(retry.handled, [
    { act: 'charged', reply: 'done' },
    { act: 'replayed', reply: 'done' },
  ])
  assert.equal(serve('keyReplay', toRequests(AUTO, ['5207'])).total, PRICE)
  assert.equal(serve('keyReplay', toRequests(REBUY, ['3141', '3142'])).total, PRICE * 2)
})

test('同じ受付番号でも請求すれば2回払い。エラーを返すと、払えたのに画面は失敗になる', () => {
  assert.equal(serve('keyCharge', toRequests(RETRY, ['5207'])).total, PRICE * 2)
  const error = serve('keyError', toRequests(RETRY, ['5207']))
  assert.equal(error.total, PRICE)
  assert.equal(error.handled[1].reply, 'error')
})

test('冪等なリクエストは、2回届いても1回のときと同じ。そうでないものは2回分になる', () => {
  for (const op of OPS) {
    const [, once, twice] = timeline(op)
    assert.equal(once === twice, op.idempotent, op.ask)
  }
  assert.deepEqual(timeline(OPS[0]), ['300', '400', '500'])
})
