import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ALLOWED, bestTtl, crowd, DELETED, hour, minutes, NEW, OLD, PAGES, saveAndOpen, stalePages, TTL_CHOICES, yen } from './model.ts'

test('キャッシュがなければ、30人で DB に30回問い合わせる', () => {
  const r = crowd(30, OLD, false)
  assert.equal(r.asks, 30)
  assert.ok(r.visits.every((v) => v.from === 'db' && v.price === OLD))
  assert.equal(r.cache, null)
})

test('キャッシュがあれば、問い合わせは最初の1人だけ', () => {
  const r = crowd(30, OLD, true)
  assert.equal(r.asks, 1)
  assert.equal(r.visits[0].from, 'db')
  assert.ok(r.visits.slice(1).every((v) => v.from === 'cache'))
  assert.equal(r.cache, OLD)
})

test('DB の値段を直しても、写しがあれば、30人とも前の値段で、DB には問い合わせない', () => {
  const r = crowd(30, NEW, true, OLD)
  assert.equal(r.asks, 0)
  assert.ok(r.visits.every((v) => v.price === OLD))
})

test('期限10分なら、直してから7分半前の値段が残り、DB への問い合わせは1時間に6回', () => {
  const h = hour(10)
  assert.deepEqual(h.refreshes, [0, 10, 20, 30, 40, 50])
  assert.equal(h.asks, 6)
  assert.equal(h.staleMinutes, 7.5)
  assert.equal(h.stalePeople, 300)
  assert.deepEqual(h.cache.slice(0, 3).map((s) => s.price), [OLD, OLD, NEW])
})

test('期限が短いほど、前の値段は早く消え、問い合わせは増える', () => {
  const [one, five, sixty] = TTL_CHOICES.map((t) => hour(t))
  assert.deepEqual([one.staleMinutes, five.staleMinutes, sixty.staleMinutes], [0.5, 2.5, 47.5])
  assert.deepEqual([one.asks, five.asks, sixty.asks], [60, 12, 1])
  assert.deepEqual([one.stalePeople, five.stalePeople, sixty.stalePeople], [20, 100, 1900])
  // 写しの古さは、長くても期限の長さまで
  for (const t of [1, 2, 3, 5, 7, 10, 15, 30, 60]) assert.ok(hour(t).staleMinutes <= t, `期限 ${t}分`)
})

test('店長の条件(5分)を守り、問い合わせが一番少ないのは5分', () => {
  assert.equal(bestTtl(TTL_CHOICES), 5)
  assert.ok(hour(60).staleMinutes > ALLOWED)
})

test('分の書き方', () => {
  assert.deepEqual([0.5, 2.5, 7.5, 47.5, 3].map(minutes), ['30秒', '2分半', '7分半', '47分半', '3分'])
  assert.equal(yen(1200), '1,200円')
})

test('商品ページの写しだけ消すと、一覧とおすすめ欄に前の値段が残る', () => {
  const r = saveAndOpen(DELETED)
  assert.deepEqual(stalePages(r), ['コーヒー豆の一覧', 'おすすめ欄'])
  assert.equal(r[0].from, 'db')
  assert.equal(r[0].shown, NEW)
  assert.deepEqual(stalePages(saveAndOpen(PAGES)), [])
})
