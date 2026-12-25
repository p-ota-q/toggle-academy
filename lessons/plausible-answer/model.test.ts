import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BIKE, BOOK, CLOCK, CLOCK_AGAIN, DOC, DOC_A1, DOC_A2, FUJI, margin, sentence, type Step } from './model.ts'

const top = (s: Step) => s.candidates.reduce((best, c, i) => (c.weight > s.candidates[best].weight ? i : best), 0)

test('たくさん書いてあることは、どの言葉も、いちばん高い棒が大きく抜けている', () => {
  for (const step of FUJI) {
    assert.equal(step.pick, top(step))
    assert.ok(margin(step) >= 40)
  }
  assert.equal(sentence(FUJI), '富士山です。高さは3776メートルです。')
})

test('書いていないことは、数字の棒がほぼ同じ高さ。それでも、言い切る言い方の棒は高い', () => {
  assert.ok(margin(CLOCK[0]) <= 5)
  const unknown = CLOCK[0].candidates.find((c) => c.text === 'わかりません')
  assert.ok(unknown && unknown.weight < 5)
  assert.ok(margin(CLOCK[1]) >= 40)
  assert.match(CLOCK[1].candidates[CLOCK[1].pick].text, /建てられました/)
})

test('聞き直すと別の年になるが、言い方は同じ', () => {
  const first = sentence(CLOCK)
  const again = sentence(CLOCK, [CLOCK_AGAIN, CLOCK[1].pick, CLOCK[2].pick])
  assert.notEqual(first, again)
  assert.equal(first.replace(/^\d+年/, ''), again.replace(/^\d+年/, ''))
})

test('本の名前は、質問の言葉と、どれでもありそうな言葉でできている', () => {
  assert.ok(BOOK[0].candidates[0].note && BOOK[1].candidates[0].note)
  assert.ok(margin(BOOK[2]) <= 5 && margin(BOOK[3]) <= 5)
})

test('資料にあることは資料から選び、資料にないことは、また作る', () => {
  const doc = DOC.join('')
  const year = DOC_A1[0].candidates[DOC_A1[0].pick].text
  assert.ok(doc.includes(year))
  // さっき作った年は、資料のどこにもない
  for (const c of CLOCK[0].candidates) assert.ok(!doc.includes(c.text))
  const name = DOC_A2[0].candidates[DOC_A2[0].pick].text.replace('さん', '')
  assert.ok(!doc.includes(name))
  assert.ok(margin(DOC_A2[0]) <= 5)
})

test('探す答えには、確かめる所が4つ、一般的な話が2つある', () => {
  assert.deepEqual(BIKE.filter((p) => p.risk).map((p) => p.risk), ['名前', '数字', '引用', '法律'])
  assert.equal(BIKE.filter((p) => !p.risk).length, 2)
})
