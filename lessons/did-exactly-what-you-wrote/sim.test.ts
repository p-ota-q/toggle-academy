import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alarm, codeHtml, DAYS, fee, greeting, hello, meantFee, meantRing, rings, shipping, type Program } from './sim.ts'

/** 画面に出す文字だけを取り出す(テストで比べるため。HTML として使うものではない) */
const text = (html: string) =>
  html
    .split('<')
    .map((part, i) => (i ? part.slice(part.indexOf('>') + 1) : part))
    .join('')
    .replaceAll('&quot;', '"')
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&')

const lines = (p: Program) => p.code.map((l) => text(codeHtml(l))).join('\n')
const differs = (p: Program) => p.reading.flat().filter((piece) => !piece.same).map((piece) => piece.text)

test('画面に出すコードは、JavaScript として読める形になっている', () => {
  assert.equal(lines(shipping('>')), 'let 送料 = 500\nif (合計 > 5000) {\n  送料 = 0\n}')
  assert.equal(lines(shipping('>=')), 'let 送料 = 500\nif (合計 >= 5000) {\n  送料 = 0\n}')
  assert.equal(lines(alarm('||')), 'if (曜日 !== "土" || 曜日 !== "日") {\n  アラームを鳴らす()\n}')
  assert.equal(lines(alarm('&&')), 'if (曜日 !== "土" && 曜日 !== "日") {\n  アラームを鳴らす()\n}')
  assert.equal(lines(hello(true)), 'let 名前 = "さくら"\n画面に出す("こんにちは、" + "名前" + "さん")')
  assert.equal(lines(hello(false)), 'let 名前 = "さくら"\n画面に出す("こんにちは、" + 名前 + "さん")')
})

test('送料: > と書くと、ちょうど5,000円だけ、思っていたことと違う', () => {
  assert.equal(fee(5000, '>'), 500)
  assert.equal(meantFee(5000), 0)
  for (const total of [0, 4999, 5001, 6000]) assert.equal(fee(total, '>'), meantFee(total), `${total}円`)
  for (const total of [0, 4999, 5000, 5001, 6000]) assert.equal(fee(total, '>='), meantFee(total), `${total}円`)
  // 同じ値なら、何度動かしても同じ答え
  assert.deepEqual([1, 2, 3].map(() => fee(5000, '>')), [500, 500, 500])
})

test('アラーム: || と書くと、どの曜日でも鳴る。&& なら平日だけ', () => {
  assert.deepEqual(DAYS.filter((d) => rings(d, '||')), [...DAYS])
  assert.deepEqual(DAYS.filter((d) => rings(d, '&&')), DAYS.filter(meantRing))
  assert.deepEqual(DAYS.filter(meantRing), ['月', '火', '水', '木', '金'])
})

test('あいさつ: "名前" と囲むと、箱ではなく「名前」という文字そのものが出る', () => {
  assert.equal(greeting(true), 'こんにちは、名前さん')
  assert.equal(greeting(false), 'こんにちは、さくらさん')
})

test('読み上げで、頭の中と違うのは、直す前に1か所だけ。直したあとは0か所', () => {
  assert.deepEqual(differs(shipping('>')), ['合計が 5000 より大きい'])
  assert.deepEqual(differs(shipping('>=')), [])
  assert.deepEqual(differs(alarm('||')), ['または'])
  assert.deepEqual(differs(alarm('&&')), [])
  assert.deepEqual(differs(hello(true)), ['「名前」という文字と'])
  assert.deepEqual(differs(hello(false)), [])
})

test('読み上げの「はい」「いいえ」は、本当に計算した答えと同じ', () => {
  const at = (p: Program, id: string) => p.reading.flat().find((x) => x.id === id)
  assert.equal(at(shipping('>', 5000), 'gap')?.chip, 'いいえ')
  assert.equal(at(shipping('>', 5000), 'free')?.chip, '飛ばす')
  assert.equal(at(shipping('>=', 5000), 'gap')?.chip, 'はい')
  assert.equal(at(shipping('>=', 5000), 'free')?.chip, 'する')
  const sat = alarm('||', '土')
  assert.equal(at(sat, 'sat')?.chip, 'いいえ')
  assert.equal(at(sat, 'sun')?.chip, 'はい')
  assert.equal(at(sat, 'ring')?.chip, 'する')
  assert.equal(at(alarm('&&', '土'), 'ring')?.chip, '飛ばす')
  // 読み上げが比べる頭の中の文は、どれも本当にある
  for (const p of [shipping('>'), alarm('||'), hello(true)]) {
    const ids = new Set(p.thought.map((t) => t.id))
    for (const piece of p.reading.flat()) for (const m of piece.memo) assert.ok(ids.has(m), `${piece.text} → ${m}`)
  }
})
