import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ABSENT, NAMES, TARGET, duration, halfPath, halfSteps, people, randomPages, scanCount, sideOf, times } from './model.ts'

test('名簿は、あいうえお順に並んでいる(真ん中を開く手順の前提)', () => {
  for (let i = 1; i < NAMES.length; i++) assert.equal(sideOf(NAMES[i], NAMES[i - 1]), 'after', `${NAMES[i - 1]} と ${NAMES[i]}`)
})

test('しみずさんは、1人目からだと11回、真ん中からだと4回で見つかる。前と後ろの両方を選ぶ', () => {
  assert.equal(scanCount(NAMES, TARGET), 11)
  const path = halfPath(NAMES, TARGET)
  assert.deepEqual(path.map((s) => s.side), ['after', 'before', 'after', 'here'])
  assert.equal(NAMES[path.at(-1)!.opened], TARGET)
})

test('名簿にいない人は、どちらの手順でも「いない」で終わる。適当に開く手順は、何回開いても見つからない', () => {
  assert.equal(scanCount(NAMES, ABSENT), NAMES.length)
  const path = halfPath(NAMES, ABSENT)
  assert.equal(path.length, 5)
  assert.ok(path.at(-1)!.lo > path.at(-1)!.hi)
  assert.ok(!randomPages(200).some((p) => NAMES[p] === ABSENT))
})

test('いちばん後ろの人を探すとき、真ん中を開く回数は、2倍ごとに1回増える', () => {
  assert.equal(halfSteps(NAMES.length), halfPath(NAMES, NAMES.at(-1)!).length)
  for (const n of [16, 100, 10_000, 1_000_000, 100_000_000]) assert.equal(halfSteps(n), Math.floor(Math.log2(n)) + 1)
})

test('画面に出す時間と人数', () => {
  assert.equal(duration(16), '16秒')
  assert.equal(duration(35), '35秒')
  assert.equal(duration(100), '1分40秒')
  assert.equal(duration(14 * 7), '1分38秒')
  assert.equal(duration(10_000), '2時間47分')
  assert.equal(duration(1_000_000), '11日14時間')
  assert.equal(duration(27 * 7), '3分9秒')
  assert.equal(duration(100_000_000), '3年2か月')
  assert.equal(people(100_000_000), '1億')
  assert.equal(people(1_000_000), '100万')
  assert.equal(times(10_000 / 189), '約53倍')
  assert.equal(times(100_000_000 / 189), '約53万倍')
})
