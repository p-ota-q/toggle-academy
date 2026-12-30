import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ANSWERS, EVEN, PLAYERS, QUIZ, STRETCHED, columnMean, holds, kelvin, mean, meanOn, one, teamStats, timesFromAbsoluteZero, two } from './sim.ts'

test('表計算は、どの列にも平均を出す。背番号 6.2、順位 3.0、体重 61.4', () => {
  assert.equal(one(columnMean('number')), '6.2')
  assert.equal(one(columnMean('rank')), '3.0')
  assert.equal(one(columnMean('weight')), '61.4')
})

test('背番号を付け替えると、同じ5人なのに平均は 11.6 になる', () => {
  assert.equal(one(mean(PLAYERS.map((p) => p.next))), '11.6')
  // 背番号は、付け替えたあとも1人に1つ
  assert.equal(new Set(PLAYERS.map((p) => p.next)).size, 5)
  // 今の背番号の平均 6.2 を背負う選手はいない
  assert.ok(PLAYERS.every((p) => p.number !== 6.2))
})

test('順位は時間の順。1位と2位の間は1.3秒、2位から5位までは0.1秒ずつ', () => {
  const byRank = [...PLAYERS].sort((a, b) => a.rank - b.rank)
  assert.deepEqual(byRank.map((p) => p.rank), [1, 2, 3, 4, 5])
  const times = byRank.map((p) => p.time)
  assert.deepEqual([...times].sort((a, b) => a - b), times)
  assert.equal(two(times[1] - times[0]), '1.30')
  for (let i = 2; i < times.length; i++) assert.equal(two(times[i] - times[i - 1]), '0.10')
})

test('順位の平均では青組が上なのに、時間の平均では赤組のほうが0.3秒速い', () => {
  const red = teamStats('red')
  const blue = teamStats('blue')
  assert.equal(one(red.rank), '3.3')
  assert.equal(one(blue.rank), '2.5')
  assert.ok(blue.rank < red.rank, '順位の平均は、青組のほうが小さい(上)')
  assert.equal(two(red.time), '7.53')
  assert.equal(two(blue.time), '7.85')
  assert.ok(red.time < blue.time, '時間の平均は、赤組のほうが短い(速い)')
  assert.equal(one(blue.time - red.time), '0.3')
})

test('絶対零度から測ると、20度は10度の約1.04倍。差の10度は、どちらで測っても10', () => {
  assert.equal(kelvin(10).toFixed(2), '283.15')
  assert.equal(kelvin(20).toFixed(2), '293.15')
  assert.equal(timesFromAbsoluteZero(10, 20).toFixed(2), '1.04')
  assert.equal((kelvin(20) - kelvin(10)).toFixed(2), '10.00')
})

test('満足度の平均は、間を同じ広さにすると案Bが上、間の取り方を変えると案Aが上になる', () => {
  assert.equal(one(meanOn(ANSWERS.A, EVEN)), '4.0')
  assert.equal(one(meanOn(ANSWERS.B, EVEN)), '4.4')
  assert.equal(one(meanOn(ANSWERS.A, STRETCHED)), '4.0')
  assert.equal(one(meanOn(ANSWERS.B, STRETCHED)), '3.6')
  // 間の取り方を変えても、順番(1 < 2 < 3 < 4 < 5)は変えていない
  for (let i = 1; i < STRETCHED.length; i++) assert.ok(STRETCHED[i] > STRETCHED[i - 1])
  // 案Bは、「満足」以上が4人、「不満」が1人。案Aは5人とも「満足」
  assert.equal(ANSWERS.B.filter((a) => a >= 4).length, 4)
  assert.equal(ANSWERS.A.filter((a) => a >= 4).length, 5)
})

test('尺度は段になっていて、自分の段より下の計算は全部できる', () => {
  assert.ok(holds('amount', 'name') && holds('amount', 'order') && holds('amount', 'gap') && holds('amount', 'amount'))
  assert.ok(holds('gap', 'gap') && !holds('gap', 'amount'))
  assert.ok(holds('order', 'order') && !holds('order', 'gap'))
  assert.ok(holds('name', 'name') && !holds('name', 'order'))
  assert.deepEqual(QUIZ.map((c) => c.kind), ['name', 'gap', 'order', 'amount'])
})
