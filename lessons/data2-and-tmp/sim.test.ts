import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lineHtml, rename, runAll, tokenize } from './sim.ts'
import { BETTER, LINE1, LINE2, MAIL_FIXED, MAIL_TWICE, ORDER, POINTS_FIXED, POINTS_WRONG, RIGHT_BILL, RIGHT_POINTS, SETTINGS, WAIT_FIXED } from './programs.ts'

const bill = (lines: string[]) => runAll(lines, ORDER).calls.find((c) => c.fn === 'メールに書く')?.value
const points = (lines: string[]) => runAll(lines, ORDER).calls.find((c) => c.fn === 'ポイントを付ける')?.value

test('tmp は税抜の合計、data2 は税込の合計になる', () => {
  const { env } = runAll([LINE1, LINE2], ORDER)
  assert.equal(env.get('tmp'), 2000)
  assert.equal(env.get('data2'), RIGHT_BILL)
})

test('税込の data2 にもう一度税を足すと、請求は 2,420円になる(JavaScript の小数の計算でも、ちょうどこの数)', () => {
  assert.equal(bill([LINE1, LINE2, MAIL_TWICE]), 2420)
  assert.equal(2420 - RIGHT_BILL, 220)
})

test('名前を全部の場所で同じように変えても、計算の結果は1つも変わらない', () => {
  const before = runAll([LINE1, LINE2, MAIL_TWICE], ORDER)
  const after = runAll([LINE1, LINE2, MAIL_TWICE].map((l) => rename(l, BETTER)), ORDER)
  assert.deepEqual(after.calls, before.calls)
  assert.equal(after.env.get('税込合計'), before.env.get('data2'))
  assert.equal(after.env.get('税抜合計'), before.env.get('tmp'))
  assert.equal(rename(MAIL_TWICE, BETTER), 'メールに書く(税込合計 * 1.1)')
  assert.equal(rename(LINE2, BETTER), 'let 税込合計 = 税抜合計 * 1.1')
})

test('直したメールは 2,200円、ポイントは税込で割ると 22、税抜で割ると決まりどおりの 20', () => {
  const lines = [LINE1, LINE2].map((l) => rename(l, BETTER))
  assert.equal(bill([...lines, MAIL_FIXED]), RIGHT_BILL)
  assert.equal(points([...lines, MAIL_FIXED, POINTS_WRONG]), 22)
  assert.equal(points([...lines, MAIL_FIXED, POINTS_FIXED]), RIGHT_POINTS)
})

test('名前を変えるのは名前だけ。キーワード、数、関数の名前はそのまま', () => {
  assert.equal(rename('let tmp = tmp * 1.1', { tmp: 'x', let: 'y', 1: 'z' }), 'let x = x * 1.1')
  assert.equal(rename(SETTINGS[3], { 待ち時間: '待ち秒数' }), WAIT_FIXED)
  assert.deepEqual(tokenize('let a = 1').map((t) => t.kind), ['kw', 'space', 'name', 'space', 'op', 'space', 'num'])
})

test('画面の HTML は、もとの文字をそのまま並べたもの', () => {
  // 画面に出す文字だけを取り出す(テストで比べるため。HTML として使うものではない)
  const text = (html: string) =>
    html
      .split('<')
      .map((part, i) => (i ? part.slice(part.indexOf('>') + 1) : part))
      .join('')
  for (const l of [LINE1, LINE2, MAIL_TWICE, POINTS_WRONG, ...SETTINGS]) assert.equal(text(lineHtml(l)), l)
  assert.match(lineHtml(LINE2, { data2: 'hot' }), /class="nm hot" data-name="data2"/)
})

test('値を入れていない名前を使うと、止まる(名前を片方だけ変えた場合)', () => {
  assert.throws(() => runAll([LINE1, rename(LINE2, { data2: '税込合計' }), MAIL_TWICE], ORDER), ReferenceError)
})
