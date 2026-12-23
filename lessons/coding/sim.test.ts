import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cakeInOneBreath, cakeWithGap, puzzles } from './programs.ts'
import { advance, createWorld, cutInCausesAccident, isAccident, totalWins, tryEveryOrder } from './sim.ts'

const gapsWithAccident = (program: (typeof puzzles)[number]['program']) =>
  Array.from({ length: program.steps.length + 1 }, (_, gap) => gap).filter((gap) => cutInCausesAccident(program, gap))

test('1人ずつ来れば、すき間のあるコードでも事故は起きない', () => {
  const world = createWorld(cakeWithGap, 2)
  for (const who of [0, 1]) while (!world.walkers[who].done) advance(cakeWithGap, world, who)
  assert.equal(totalWins(world), 1)
  assert.equal(isAccident(world), false)
})

test('すき間のあるコードは、順番によって事故になる', () => {
  const results = tryEveryOrder(cakeWithGap)
  assert.ok(results.includes(true))
  assert.ok(results.includes(false))
})

test('一度にやるコードは、どの順番でも事故にならない', () => {
  assert.ok(tryEveryOrder(cakeInOneBreath).every((accident) => !accident))
})

test('問題ごとの、割り込むと事故になる場所', () => {
  assert.deepEqual(puzzles.map((p) => gapsWithAccident(p.program)), [[1, 2, 3], [], [3, 4]])
})

test('「どこに入れても大丈夫」の問題は、どの順番でも事故にならない', () => {
  assert.ok(tryEveryOrder(puzzles[1].program).every((accident) => !accident))
})
