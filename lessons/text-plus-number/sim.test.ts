import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evaluate, lineHtml, num, runAll, say, source, step, text, type Env, type Expr } from './sim.ts'
import { minus, plus } from './programs.ts'

/** 画面に出す文字だけを取り出す(テストで比べるため。HTML として使うものではない) */
const strip = (html: string) =>
  html
    .split('<')
    .map((part, i) => (i ? part.slice(part.indexOf('>') + 1) : part))
    .join('')
    .replaceAll('&quot;', '"')

test('画面に出すコードは、JavaScript として読める形になっている', () => {
  assert.deepEqual(plus().map((l) => strip(lineHtml(l))), ['let count = input.value', 'count = count + 1', 'input.value = count'])
  assert.deepEqual(minus().map((l) => strip(lineHtml(l))), ['let count = input.value', 'count = count - 1', 'input.value = count'])
  assert.equal(strip(lineHtml(plus(1)[0])), 'let count = Number(input.value)')
  assert.equal(strip(lineHtml(plus(2)[1])), 'count = count + Number(1)')
  assert.equal(strip(lineHtml(plus(3)[2])), 'input.value = Number(count)')
  // タップして選ぶ場所は、どの行でも、いちばん右の値だけ
  const slots = (html: string) => [...html.matchAll(/<span class="slot">(.*?)<\/span>/g)].map((m) => strip(m[1]))
  assert.deepEqual(plus().flatMap((l) => slots(lineHtml(l, true))), ['input.value', '1', 'count'])
  assert.deepEqual(slots(lineHtml(plus(2)[1], true)), ['1'])
  assert.equal(strip(lineHtml(plus(2)[1], true)), 'count = count + Number(1)')
})

/** 本物の JavaScript で、同じコードを動かした結果。入力欄の value は文字列なので、文字列で持つ */
function real(field: string, op: '+' | '-', fix?: 1 | 2 | 3) {
  const input = { value: field }
  let count: any = fix === 1 ? Number(input.value) : input.value
  const one: any = fix === 2 ? Number(1) : 1
  count = op === '+' ? count + one : count - one
  input.value = String(fix === 3 ? Number(count) : count)
  return { field: input.value, count }
}

test('入力欄の値で「＋」と「−」を動かすと、本物の JavaScript と同じ結果になる', () => {
  for (const field of ['0', '1', '2', '9', '21', '120']) {
    for (const fix of [undefined, 1, 2, 3] as const) {
      const env = runAll(plus(fix), field)
      const want = real(field, '+', fix)
      assert.equal(env.field, want.field, `${field} で ${fix ?? '直さない'}`)
      const got = env.vars.get('count')!
      assert.equal(got.v, want.count)
      assert.equal(got.kind, typeof want.count === 'string' ? 'text' : 'num')
    }
    const env = runAll(minus(), field)
    assert.equal(env.field, real(field, '-').field)
    assert.deepEqual(env.vars.get('count'), num(Number(field) - 1))
  }
})

test('1 のときの「＋」は、文字列の "1" と数値の 1 をつないで、"11" になる', () => {
  assert.equal(String('1' as any + 1), '11')
  const env: Env = { field: '1', vars: new Map() }
  const [l1, l2, l3] = plus()
  assert.deepEqual(step(l1, env).value, text('1'))
  const r = step(l2, env)
  // 見る → 右の 1 を文字列に変える → つなぐ
  assert.deepEqual(r.frames.map((f) => [f.trail, source(f.expr)]), [['read', '"1" + 1'], ['convert', '"1" + "1"'], ['compute', '"11"']])
  assert.equal(say(r.value), '文字列の "11"')
  assert.equal(step(l3, env).stored, undefined)
  assert.equal(env.field, '11')
})

test('2 のときの「−」は、"2" を数値の 2 に変えてから引くので、正しく見える', () => {
  assert.equal(('2' as any) - 1, 1)
  const env: Env = { field: '2', vars: new Map() }
  const [l1, l2, l3] = minus()
  step(l1, env)
  const r = step(l2, env)
  assert.deepEqual(r.frames.map((f) => [f.trail, source(f.expr)]), [['read', '"2" - 1'], ['convert', '2 - 1'], ['compute', '1']])
  // 入力欄に戻すと、数値の 1 は文字列の "1" として入る
  assert.deepEqual(step(l3, env).stored, text('1'))
  assert.equal(env.field, '1')
})

test('直す場所によって、結果が変わる', () => {
  assert.equal(runAll(plus(1), '1').field, '2')
  assert.equal(runAll(plus(2), '1').field, '11')
  assert.equal(runAll(plus(3), '1').field, '11')
  assert.deepEqual(runAll(plus(3), '1').vars.get('count'), text('11'))
  const e: Expr = { t: 'Number', arg: { t: 'field' } }
  assert.deepEqual(evaluate(e, { field: '1', vars: new Map() }).frames.map((f) => source(f.expr)), ['Number("1")', '1'])
})
