import { test } from 'node:test'
import assert from 'node:assert/strict'
import { all, ARTICLE, htmlOnly, looks, middle, SHOP, topsNow, under, withSize, type Arrived } from './model.ts'

const withLate = (...keys: string[]): Arrived => ({ html: true, late: new Set(keys) })

test('遅い回線では、画像が届く前の「戻る」の場所に、画像が届いたあと「この商品を買う」が来る', () => {
  const finger = middle(SHOP, htmlOnly(), 'return')
  assert.equal(under(SHOP, htmlOnly(), finger), 'return')
  assert.equal(under(SHOP, withLate('banner'), finger), 'buy')
})

test('画像が届くと、下の中身がちょうど1つ分押し下げられる', () => {
  const before = topsNow(SHOP, htmlOnly())
  const after = topsNow(SHOP, withLate('banner'))
  const buy = SHOP.findIndex((b) => b.key === 'buy')
  const back = SHOP.findIndex((b) => b.key === 'return')
  assert.equal(after[buy], before[back])
  assert.equal(after[0], before[0])
})

test('画像の大きさを書いておくと、届く前から場所が空いていて、指の下は「戻る」のまま', () => {
  const fixed = withSize(SHOP, 'banner')
  const finger = middle(fixed, htmlOnly(), 'return')
  assert.deepEqual(topsNow(fixed, htmlOnly()), topsNow(fixed, withLate('banner')))
  assert.equal(under(fixed, withLate('banner'), finger), 'return')
  assert.equal(looks(fixed, htmlOnly())[0], 'reserved')
  assert.equal(looks(SHOP, htmlOnly())[0], 'none')
})

test('速い回線では、画像も一緒に届いていて、指の下は「戻る」', () => {
  const finger = middle(SHOP, all(SHOP), 'return')
  assert.equal(under(SHOP, all(SHOP), finger), 'return')
})

test('記事のページでは、写真が届いても動かず、広告が届くと「次の記事へ」が下がる', () => {
  const next = ARTICLE.findIndex((b) => b.key === 'next')
  const first = topsNow(ARTICLE, htmlOnly())[next]
  assert.equal(topsNow(ARTICLE, withLate('photo'))[next], first)
  assert.ok(topsNow(ARTICLE, withLate('photo', 'ad'))[next] > first)
  // 押し下げられた「次の記事へ」の元の場所には、広告が来る
  const finger = middle(ARTICLE, htmlOnly(), 'next')
  assert.equal(under(ARTICLE, withLate('photo', 'ad'), finger), 'ad')
})

test('HTML が届く前は、何も描かれていない', () => {
  assert.equal(under(SHOP, { html: false, late: new Set() }, 10), null)
})
