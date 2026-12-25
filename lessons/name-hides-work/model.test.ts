import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  callerLines, checkShipping, freshStore, getTotalLines, HOME, openScreens, PARENTS, questions, runGetTotal, shopWith, stepCallers, yen,
} from './model.ts'

// 画面に出すコードと同じものを、本物の JavaScript で書いたもの。計算の結果を比べる
function makeShop() {
  const クーポン = {
    未使用: true,
    使用済みにする() {
      this.未使用 = false
    },
  }
  const カート = { 商品の合計: 5000 }
  function getTotal(c: typeof カート) {
    let 合計 = c.商品の合計
    if (クーポン.未使用) {
      合計 = 合計 - 500
      クーポン.使用済みにする()
    }
    return 合計
  }
  return { クーポン, カート, getTotal }
}

test('画面のコードは、ふつうの JavaScript と同じ答えを出す', () => {
  const real = makeShop()
  const store = freshStore()
  for (let i = 0; i < 3; i++) assert.equal(runGetTotal(store).total, real.getTotal(real.カート))
  assert.equal(store.coupon, 'used')
  assert.equal(real.クーポン.未使用, false)
  assert.deepEqual(
    getTotalLines.map((l) => `${'  '.repeat(l.depth)}${l.code}`),
    ['function getTotal(カート) {', '  let 合計 = カート.商品の合計', '  if (クーポン.未使用) {', '    合計 = 合計 - 500', '    クーポン.使用済みにする()', '  }', '  return 合計', '}'],
  )
})

test('外の記録を書きかえるのは、使用済みにする行だけ。関数の中の箱を変える行は、記録を変えない', () => {
  getTotalLines.forEach((line, i) => {
    if (!line.effect) return
    const store = freshStore()
    runGetTotal(store, i)
    const passesWrite = getTotalLines.slice(0, i + 1).some((l) => l.effect === 'write')
    assert.equal(store.coupon === 'used', passesWrite, line.code)
  })
  const store = freshStore()
  const { trace } = runGetTotal(store, 3)
  assert.equal(trace.at(-1)?.local, 4500)
  assert.equal(store.writes, 0)
})

test('1回目の呼び出しで書きかわるので、2回目からは値引きされない', () => {
  const { shown, store } = openScreens(['cart', 'confirm', 'cart'])
  assert.deepEqual(shown.map((s) => s.total), [4500, 5000, 5000])
  assert.equal(shown[0].couponAfter, 'used')
  assert.equal(store.writes, 1)
})

test('呼ぶ側を1行ずつ動かすと、最初の getTotal の行で書きかわる', () => {
  const store = freshStore()
  let last = 0
  const wrote: boolean[] = []
  const totals: number[] = []
  callerLines.forEach((_, i) => {
    const r = stepCallers(store, i, last)
    last = r.total
    wrote.push(r.wrote)
    totals.push(r.total)
  })
  assert.deepEqual(wrote, [true, false, false, false])
  assert.deepEqual(totals, [4500, 4500, 5000, 5000])
})

test('書きかえを「注文する」に置いたときだけ、値引きされて注文でき、書きかえは注文のあと1回', () => {
  const order = shopWith('order')
  assert.equal(order.ordered, 4500)
  assert.deepEqual(order.visits.map((v) => v.total), [4500, 4500, 4500])
  assert.deepEqual(order.visits.map((v) => v.couponAfter), ['unused', 'unused', 'used'])
  assert.equal(order.store.writes, 1)
  for (const place of ['cart', 'confirm'] as const) {
    const r = shopWith(place)
    assert.equal(r.ordered, 5000, place)
    assert.equal(r.discounted, false)
    assert.equal(r.store.writes, 1)
  }
})

test('送料を調べただけで、いつもの届け先が書きかわる。正解は1つだけ', () => {
  const member = { usual: HOME }
  assert.equal(checkShipping(member, PARENTS), 800)
  assert.equal(member.usual, PARENTS)
  assert.equal(questions.filter((q) => q.right).length, 1)
  assert.equal(yen(4500), '4,500円')
})
