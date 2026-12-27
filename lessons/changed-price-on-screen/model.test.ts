import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CODE, DB, ITEM, TAMPERED, charge, codeText, editPrice, openPage, orderFrom, orderLines, reload } from './model.ts'

test('ページを開くと、DB の値段で作った写しが届く', () => {
  assert.deepEqual(openPage(), { item: ITEM, price: 300, edited: false })
})

test('手元の写しを書きかえても、DB とほかの人の写しは変わらない', () => {
  const mine = openPage()
  const other = openPage()
  const edited = editPrice(mine, 1)
  assert.equal(edited.price, 1)
  assert.equal(edited.edited, true)
  assert.equal(mine.price, 300)
  assert.equal(other.price, 300)
  assert.equal(DB.price[ITEM], 300)
})

test('更新すると、写しが届き直して 300円に戻る', () => {
  assert.deepEqual(reload(), openPage())
})

test('届いた値段で計算するサーバーは、書きかえた1円で受け付ける', () => {
  const order = orderFrom(editPrice(openPage(), 1))
  assert.deepEqual(order, { item: ITEM, qty: 1, price: 1 })
  const r = charge('trust', order)
  assert.equal(r.total, 1)
  assert.equal(r.math, '1 × 1')
  assert.deepEqual(r.used.map((u) => u.from), ['order', 'order'])
})

test('画面を通さずに作った注文でも、届いた値段を使うサーバーは1円で受け付ける', () => {
  assert.equal(charge('trust', { item: ITEM, qty: 1, price: 1, direct: true }).total, 1)
})

test('DB の値段で計算し直すサーバーは、注文に1円と書いてあっても 300円で受け付ける', () => {
  const r = charge('db', orderFrom(editPrice(openPage(), 1)))
  assert.equal(r.total, 300)
  assert.deepEqual(r.used.map((u) => [u.name, u.from]), [['DBの値段', 'db'], ['注文の個数', 'order']])
})

test('書きかえた注文を3つのコードに送ると、1円で通るのは割引額を注文から取るコードだけ', () => {
  assert.equal(charge('db', TAMPERED).total, 300)
  assert.equal(charge('discount', TAMPERED).total, 1)
  assert.equal(charge('coupon', TAMPERED).total, 300)
  // DB にあるクーポン番号なら、DB の割引額だけ引く
  assert.equal(charge('coupon', { ...TAMPERED, coupon: '1225' }).total, 250)
})

test('計算に使う値は、どれもコードの中に書いてあり、「注文の」はスマホから、「DBの」は DB から来る', () => {
  for (const rule of ['trust', 'db', 'discount', 'coupon'] as const) {
    const tokens = CODE[rule].flat().filter((p) => typeof p !== 'string')
    for (const u of charge(rule, TAMPERED).used) assert.ok(tokens.includes(u), `${rule}: ${u.name}`)
    for (const tk of tokens) assert.equal(tk.from, tk.name.startsWith('注文の') ? 'order' : 'db', tk.name)
  }
})

test('コードを文字にすると、日本語の式として読める', () => {
  assert.deepEqual(codeText('trust'), ['合計 = 注文の値段 × 注文の個数'])
  assert.deepEqual(codeText('db'), ['合計 = DBの値段 × 注文の個数'])
  assert.deepEqual(codeText('discount'), ['合計 = DBの値段 × 注文の個数 − 注文の割引額'])
  assert.deepEqual(codeText('coupon'), ['割引 = DBの割引額[注文のクーポン番号]', '合計 = DBの値段 × 注文の個数 − 割引'])
})

test('DB にない商品は、受け付けない', () => {
  assert.equal(charge('db', { item: 'ない商品', qty: 1 }).total, null)
})

test('注文の行は、書いてあるものだけを出す', () => {
  assert.deepEqual(orderLines({ item: ITEM, qty: 1, price: 1 }), [['商品', ITEM], ['個数', '1'], ['値段', '1']])
  assert.equal(orderLines(TAMPERED).length, 5)
})
