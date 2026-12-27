import { test } from 'node:test'
import assert from 'node:assert/strict'
import { at, caught, codeFee, codeOrder, compare, EDGE_TESTS, FIXES, LINE, ruleFee, ruleOrder, runs, TEST_SETS, WRITTEN, ZOOM } from './sim.ts'

test('> は等しいときに「いいえ」、>= は等しいときも「はい」', () => {
  assert.equal(compare(5000, { op: '>', n: 5000 }), false)
  assert.equal(compare(5000, { op: '>=', n: 5000 }), true)
  assert.equal(compare(5001, { op: '>', n: 5000 }), true)
})

test('最初のコードは、4,000円と6,000円では決まりどおりで、ちょうど5,000円だけ違う', () => {
  const code = (v: number) => codeFee(v, WRITTEN)
  assert.equal(code(4000), ruleFee(4000))
  assert.equal(code(6000), ruleFee(6000))
  assert.deepEqual(caught([4000, 6000], ruleFee, code), [])
  // 0円から1万円まで全部の金額で比べても、違うのは 5,000円だけ
  const bad = runs(0, 10000, code, ruleFee).filter((r) => r.bad)
  assert.deepEqual(bad, [{ from: LINE, to: LINE, value: 500, bad: true }])
})

test('直し方の候補は、境目と両どなりの3つで試すと、正しいものだけが通る', () => {
  for (const fix of FIXES) {
    const found = caught(EDGE_TESTS, ruleFee, (v) => codeFee(v, fix.cond))
    assert.equal(found.length === 0, fix.right, `${fix.cond.op} ${fix.cond.n}`)
    // 正しい直し方は、どの金額でも決まりどおり
    if (fix.right) assert.equal(runs(0, 10000, (v) => codeFee(v, fix.cond), ruleFee).some((r) => r.bad), false)
  }
  // > 4000 は下どなりの 4,999円で、>= 5001 は境目の 5,000円で見つかる
  assert.deepEqual(caught(EDGE_TESTS, ruleFee, (v) => codeFee(v, FIXES[1].cond)), [4999])
  assert.deepEqual(caught(EDGE_TESTS, ruleFee, (v) => codeFee(v, FIXES[2].cond)), [5000])
})

test('中の見えないコードは、10個ちょうどだけ決まりと違い、境目を試した組だけが見つける', () => {
  assert.deepEqual(runs(1, 15, codeOrder, ruleOrder).filter((r) => r.bad).map((r) => [r.from, r.to]), [[10, 10]])
  for (const set of TEST_SETS) assert.equal(caught(set.counts, ruleOrder, codeOrder).length > 0, set.right, set.counts.join(','))
})

test('拡大の段は、どれも 5,000円を真ん中に含み、最後は1円ずつのマスになる', () => {
  for (const view of ZOOM) {
    assert.ok(view.from < LINE && LINE < view.to)
    assert.ok(Math.abs(at(view, LINE + 0.5) - 50) < 1)
  }
  assert.equal(ZOOM.at(-1)!.cells, true)
  assert.equal(ZOOM.at(-1)!.to - ZOOM.at(-1)!.from + 1, 7)
})
