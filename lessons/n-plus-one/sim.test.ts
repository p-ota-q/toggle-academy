import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TRIP_MS, oneByOne, seconds, stock, tally, together } from './sim.ts'

/** 画面に出す文字だけを取り出す(テストで比べるため。HTML として使うものではない) */
const text = (html: string) =>
  html
    .split('<')
    .map((part, i) => (i ? part.slice(part.indexOf('>') + 1) : part))
    .join('')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

test('画面に出すコードは、読める形になっている', () => {
  assert.deepEqual(oneByOne.lines.map((l) => text(l.html)), [
    'const 注文一覧 = await db.注文.全部()',
    'for (const 注文 of 注文一覧) {',
    '  注文.顧客 = await db.顧客.探す(注文.顧客id)',
    '}',
    '画面に出す(注文一覧)',
  ])
  assert.equal(text(together.lines[1].html), 'const ids = 注文一覧.map(注文 => 注文.顧客id)')
  assert.equal(text(stock.lines[2].html), '  商品.送料無料 = 商品.値段 >= 3000')
})

test('1件ずつ聞くコードは、件数より1回多く聞く(10件で11回、100件で101回)', () => {
  const ten = tally(oneByOne, 10)
  assert.equal(ten.total, 11)
  assert.deepEqual(ten.runs, [1, 0, 10, 0, 1])
  const hundred = tally(oneByOne, 100)
  assert.equal(hundred.total, 101)
  assert.deepEqual(hundred.trips, [1, 0, 100, 0, 0])
  assert.equal(hundred.ms, 101 * TRIP_MS)
  assert.equal(seconds(ten.ms), '0.06秒')
  assert.equal(seconds(hundred.ms), '0.51秒')
})

test('まとめて聞くコードは、何件でも2回。for は件数の分まわるが、聞きに行かない', () => {
  for (const n of [10, 100, 1000]) {
    const t = tally(together, n)
    assert.equal(t.total, 2)
    assert.equal(t.runs[4], n)
    assert.equal(t.trips[4], 0)
  }
  assert.equal(seconds(tally(together, 1000).ms), '0.01秒')
})

test('在庫を調べるコードは、4行目が商品の数だけ聞きに行き、3行目は聞きに行かない', () => {
  const t = tally(stock, 50)
  assert.equal(t.total, 51)
  assert.deepEqual(t.trips, [1, 0, 0, 50, 0, 0])
  assert.equal(t.runs[2], 50)
  assert.ok(t.steps.filter((s) => s.trip).every((s) => (s.line === 0 ? s.trip!.to === 'db' : s.trip!.to === 'api')))
})

test('聞きに行く行には色があり、聞きに行かない行にはない', () => {
  for (const p of [oneByOne, together, stock]) {
    const trips = tally(p, 5).trips
    p.lines.forEach((l, i) => assert.equal(Boolean(l.tone), trips[i] > 0, text(l.html)))
  }
})
