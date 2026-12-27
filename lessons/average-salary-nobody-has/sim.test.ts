import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PEOPLE, levelOut, lowToHigh, mean, median, near, payOut, sum, trimFromEnds, withBossPay, yen } from './sim.ts'

const pays = PEOPLE.map((p) => p.pay)
const staff = PEOPLE.filter((p) => !p.boss).map((p) => p.pay)

test('10人の平均は600万円。600万円以上なのは社長の1人だけで、600万円前後の人はいない', () => {
  assert.equal(sum(pays), 6000)
  assert.equal(mean(pays), 600)
  assert.deepEqual(PEOPLE.filter((p) => p.pay >= 600).map((p) => p.boss), [true])
  assert.deepEqual(near(PEOPLE, 600), [])
  // 社長のほかの9人は、どれも平均の半分くらい
  assert.ok(staff.every((p) => p >= 250 && p <= 350))
})

test('社長を数えないと、平均は半分の300万円になる', () => {
  assert.equal(staff.length, 9)
  assert.equal(mean(staff), 300)
})

test('中央値は、低い順に並べた真ん中の2人の平均で、300万円', () => {
  const order = lowToHigh(PEOPLE)
  const sorted = order.map((id) => PEOPLE.find((p) => p.id === id)!.pay)
  assert.deepEqual(sorted, [260, 280, 290, 300, 300, 300, 310, 320, 340, 3300])
  const { rounds, middle } = trimFromEnds(10)
  assert.equal(rounds.length, 4)
  assert.deepEqual(rounds[0], [0, 9], '社長(いちばん高い人)は1回目で外れる')
  assert.deepEqual(middle, [4, 5])
  assert.equal((sorted[4] + sorted[5]) / 2, 300)
  assert.equal(median(pays), 300)
  assert.deepEqual(trimFromEnds(9).middle, [4])
})

test('社長が1億円になると、平均は1,270万円に上がるが、中央値は300万円のまま', () => {
  const rich = withBossPay(10000).map((p) => p.pay)
  assert.equal(mean(rich), 1270)
  assert.equal(median(rich), 300)
  // ほかの9人は変わらない
  assert.deepEqual(rich.filter((p) => p !== 10000), staff)
})

test('社長の多い分を配ると、10人とも平均の600万円になる', () => {
  const { level, moves } = levelOut(PEOPLE)
  assert.equal(level, 600)
  assert.ok(moves.every((m) => m.from === 3))
  assert.equal(sum(moves.map((m) => m.amount)), 2700)
  for (const p of PEOPLE) {
    const got = sum(moves.filter((m) => m.to === p.id).map((m) => m.amount))
    const gave = sum(moves.filter((m) => m.from === p.id).map((m) => m.amount))
    assert.equal(p.pay + got - gave, 600)
  }
})

test('平均 × 10人は合計そのもので足りる。中央値 × 10人では、社長の分が3,000万円足りない', () => {
  const order = lowToHigh(PEOPLE)
  const byMean = payOut(PEOPLE, order, mean(pays) * 10)
  assert.ok(byMean.every((r) => r.short === 0))
  const byMedian = payOut(PEOPLE, order, median(pays) * 10)
  assert.equal(sum(byMedian.map((r) => r.short)), 3000)
  const boss = byMedian.find((r) => r.id === 3)!
  assert.equal(boss.paid, 300)
  assert.equal(boss.short, 3000)
  assert.ok(byMedian.filter((r) => r.id !== 3).every((r) => r.short === 0))
})

test('中央値の前後100万円には、10人のうち9人がいる', () => {
  assert.equal(near(PEOPLE, 300).length, 9)
})

test('額は3けたごとに「,」を入れる', () => {
  assert.equal(yen(300), '300')
  assert.equal(yen(3300), '3,300')
  assert.equal(yen(10000), '10,000')
  assert.equal(yen(1270), '1,270')
})
