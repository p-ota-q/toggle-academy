import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BUILD, content, FIRST, FIXES, HIT, keyOf, leaked, PICKS, play, safeToShare, sameKey, twoPeople } from './model.ts'

test('1人で2回開くと、2回目は写しから速く返り、自分のページのまま', () => {
  const r = play(FIRST, [
    { who: 'a', page: 'mypage', at: 0 },
    { who: 'a', page: 'mypage', at: 5 },
  ])
  assert.deepEqual(r.steps.map((s) => [s.from, s.seconds, s.shownFor]), [['server', BUILD, 'a'], ['cache', HIT, 'a']])
  assert.ok(!r.steps.some(leaked))
  assert.equal(r.built, 1)
})

test('キャッシュキーが URL だけだと、次に開いた坂本さんに青木さんのマイページが渡る', () => {
  const r = play(FIRST, twoPeople('mypage'))
  const b = r.steps[1]
  assert.equal(b.from, 'cache')
  assert.equal(b.shownFor, 'a')
  assert.ok(leaked(b))
  assert.equal(r.built, 1, '坂本さんのリクエストは、サーバーに届いていない')
})

test('キャッシュキーは、選んだ部分からできる', () => {
  assert.equal(keyOf({ who: 'a', page: 'mypage' }, ['url']), '/mypage')
  assert.equal(keyOf({ who: 'b', page: 'mypage' }, ['url', 'cookie']), '/mypage + Cookie 坂本')
  assert.ok(sameKey(['url']))
  assert.ok(!sameKey(['cookie']))
  assert.ok(!sameKey(['url', 'cookie']))
})

test('期限を1分にしても、20秒後に開いた坂本さんには写しが渡る', () => {
  const b = play(FIXES.ttl, twoPeople('mypage')).steps[1]
  assert.ok(leaked(b))
  assert.equal(b.left, 40)
})

test('サーバーの中に移しても、共用の写しでキャッシュキーが同じなら渡る', () => {
  assert.ok(leaked(play(FIXES.inside, twoPeople('mypage')).steps[1]))
})

test('マイページを共用のキャッシュに置かなければ、2人ともサーバーが自分のページを作る', () => {
  const r = play(FIXES.skip, twoPeople('mypage'))
  assert.deepEqual(r.steps.map((s) => [s.from, s.shownFor, s.stored]), [['server', 'a', false], ['server', 'b', false]])
  assert.equal(r.built, 2)
  assert.equal(r.copies.length, 0)
})

test('置いてよいのは、だれが開いても同じ中身の商品ページだけ', () => {
  assert.deepEqual(PICKS.filter(safeToShare), ['product'])
  assert.deepEqual(content('product', 'a'), content('product', 'b'))
  assert.notDeepEqual(content('cart', 'a'), content('cart', 'b'))
  const product = play(FIRST, twoPeople('product')).steps[1]
  assert.equal(product.from, 'cache')
  assert.equal(product.seconds, HIT)
})

test('スマホの小さな画面に出す行は、22文字まで', () => {
  for (const page of ['mypage', 'cart', 'product', 'order'] as const)
    for (const who of ['a', 'b'] as const) for (const line of content(page, who)) assert.ok(line.length <= 22, line)
})
