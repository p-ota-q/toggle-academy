import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clock, handTime, minutes, REPORT, REQUESTED, SIGNUPS, visibleSteps, withPlan } from './sim.ts'

test('時間は「1時間35分」のように書き、時刻は「10:35」のように書く', () => {
  assert.equal(minutes(0), '0分')
  assert.equal(minutes(25), '25分')
  assert.equal(minutes(60), '1時間')
  assert.equal(minutes(95), '1時間35分')
  assert.equal(minutes(120), '2時間')
  assert.equal(clock(9 * 60, 0), '9:00')
  assert.equal(clock(9 * 60, 95), '10:35')
  assert.equal(clock(9 * 60, 120), '11:00')
})

test('今の報告は、毎週2時間かかる', () => {
  assert.equal(handTime(REPORT.steps), 120)
  assert.ok(REPORT.steps.every((s) => s.by === 'hand'))
})

test('頼まれたとおり CSV のボタンを作ると、写す作業だけが短くなり、1時間35分が残る', () => {
  const after = withPlan(REPORT, 'csv')
  assert.equal(handTime(after.steps), 95)
  // 変わるのは、ボタンが代わる1つ目の作業だけ
  after.steps.forEach((s, i) => (i === REQUESTED ? assert.notDeepEqual(s, REPORT.steps[i]) : assert.deepEqual(s, REPORT.steps[i])))
  assert.equal(after.steps[REQUESTED].by, 'tool')
})

test('合計を画面に出しても、メールを書く作業が残る', () => {
  const after = withPlan(REPORT, 'totals')
  assert.equal(handTime(after.steps), 25)
  assert.equal(after.steps[3].by, 'hand')
})

test('合計をメールで届けると、人の手はいらなくなる', () => {
  const after = withPlan(REPORT, 'mail')
  assert.equal(handTime(after.steps), 0)
  assert.ok(after.steps.every((s) => s.by === 'auto' && s.min === 0))
})

test('どの案でも、作業の行の数は同じ。絵の高さが変わらない(W37)', () => {
  for (const plan of ['csv', 'totals', 'mail'] as const) assert.equal(withPlan(REPORT, plan).steps.length, REPORT.steps.length)
  assert.equal(SIGNUPS.steps.length, REPORT.steps.length)
})

test('申し込みの確かめは、毎朝1時間40分かかり、印刷が代わるのは写す15分だけ', () => {
  assert.equal(handTime(SIGNUPS.steps), 100)
  assert.equal(SIGNUPS.steps[REQUESTED].min, 15)
})

test('「今は」で頼まれた物が代わる作業が、「次に」でそのあとの作業が見える', () => {
  assert.deepEqual([...visibleSteps(REPORT, new Set())], [])
  assert.deepEqual([...visibleSteps(REPORT, new Set(['nothing']))], [])
  assert.deepEqual([...visibleSteps(REPORT, new Set(['before']))], [0])
  assert.deepEqual([...visibleSteps(REPORT, new Set(['after']))].sort(), [1, 2, 3])
  assert.deepEqual([...visibleSteps(REPORT, new Set(['before', 'after']))].sort(), [0, 1, 2, 3])
})
