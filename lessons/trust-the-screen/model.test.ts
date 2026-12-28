import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BAD, CAKE_SCREEN, CANDLE_STOCK, DIRECT, DIRECT_FORGED, FIELDS, FROM_SCREEN, RULES, SERVER_CHECKS, STOCK, dayLabel, num, screenStep, serve, serveCake, slipsThrough, yen } from './model.ts'

test('画面のチェックがあると、0個からさらに減らそうとしても止まる', () => {
  assert.deepEqual(screenStep(0, -1, true), { n: 0, blocked: true })
  assert.deepEqual(screenStep(1, -1, true), { n: 0, blocked: false })
})

test('画面のチェックを消すと、画面でもマイナスにできる', () => {
  assert.deepEqual(screenStep(0, -1, false), { n: -1, blocked: false })
})

test('画面から送った注文は、DB の値段で 3,600円になる', () => {
  const r = serve(FROM_SCREEN, 'none')
  assert.equal(r.ok, true)
  assert.equal(r.total, 3600)
  assert.equal(r.stock, STOCK)
})

test('確かめないサーバーは、道具で送った −3 個をそのまま使い、1,800円で受け付けて在庫が13個に増える', () => {
  const r = serve(DIRECT, 'none')
  assert.equal(r.ok, true)
  assert.equal(r.status, 200)
  assert.deepEqual(r.lines.map((l) => l.sub), [3600, -1800])
  assert.equal(r.total, 1800)
  assert.equal(r.stock, 13)
})

test('値段は、リクエストではなく DB から取っている(それでもマイナスの個数で安くなる)', () => {
  const r = serve(DIRECT, 'none')
  assert.deepEqual(r.lines.map((l) => l.price), [3600, 600])
  assert.ok(!('price' in DIRECT.counts))
})

test('「送り元」で見分けるサーバーは、道具が「お店の画面」と書くと、同じように受け付ける', () => {
  assert.equal(serve(DIRECT, 'from').ok, false)
  const r = serve(DIRECT_FORGED, 'from')
  assert.equal(r.ok, true)
  assert.equal(r.total, 1800)
})

test('個数を確かめるサーバーは、どこから届いても −3 個を 400 で断り、在庫は変わらない', () => {
  for (const req of [DIRECT, DIRECT_FORGED, { counts: { cake: 1, cookie: -1 } }]) {
    const r = serve(req, 'counts')
    assert.equal(r.ok, false)
    assert.equal(r.status, 400)
    assert.equal(r.stock, STOCK)
  }
  assert.equal(serve(FROM_SCREEN, 'counts').ok, true)
})

test('1.5個のような、整数でない個数も断る', () => {
  assert.equal(serve({ counts: { cake: 1.5, cookie: 0 } }, 'counts').ok, false)
})

test('誕生日ケーキ: 画面どおりの注文は通る', () => {
  for (const f of FIELDS) assert.ok(RULES[f].ok(CAKE_SCREEN), f)
  assert.equal(serveCake(CAKE_SCREEN).ok, true)
})

test('誕生日ケーキ: 決まりを1つ外した注文は、それぞれその決まりだけに引っかかる', () => {
  for (const f of FIELDS) {
    for (const g of FIELDS) assert.equal(RULES[g].ok(BAD[f]), f !== g, `${f} を外した注文の ${g}`)
  }
})

test('誕生日ケーキ: サーバーが確かめていない、ろうそくだけがすり抜ける', () => {
  assert.deepEqual(FIELDS.filter(slipsThrough), ['candles'])
  assert.deepEqual(FIELDS.filter((f) => !SERVER_CHECKS.includes(f)), ['candles'])
  assert.equal(serveCake(BAD.qty).failed, 'qty')
  assert.equal(serveCake(BAD.day).failed, 'day')
  assert.equal(serveCake(BAD.candles).candlesLeft, CANDLE_STOCK - 999)
})

test('誕生日ケーキ: ろうそくも確かめれば、999本は断る', () => {
  assert.equal(serveCake(BAD.candles, FIELDS).ok, false)
})

test('表示: マイナスは − を付け、桁を区切る', () => {
  assert.equal(num(-1800), '−1,800')
  assert.equal(yen(3600), '3,600円')
  assert.equal(num(-799), '−799')
  assert.equal(dayLabel(-1), '昨日')
  assert.equal(dayLabel(1), '明日')
})
