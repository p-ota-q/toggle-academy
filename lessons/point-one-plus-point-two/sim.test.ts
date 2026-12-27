import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addExact, cutPlaces, digits, edge, exact, firstDiff, nibbles, offset, ONE_TENTH, ONE_THIRD, program, runMachine, stored, SUMS, windowAt, yen } from './sim.ts'

test('直す前の機械は、0.3 L で止まらない。メーターは 0.3 L と出している', () => {
  const { events, stopped, poured } = runMachine('float')
  assert.equal(stopped, false)
  assert.equal(poured, 5)
  const meters = events.flatMap((e) => (e.type === 'add' ? [e.meter] : []))
  assert.deepEqual(meters, ['0.1 L', '0.2 L', '0.3 L', '0.4 L', '0.5 L'])
  // 3回注いだあとの比べ方も「違う」
  const checks = events.flatMap((e) => (e.type === 'check' ? [e.differs] : []))
  assert.deepEqual(checks, [true, true, true, true, true, true])
  assert.equal(events.at(-1)?.type, 'off')
})

test('本物の JavaScript でも、同じ書き方は 0.3 で止まらない', () => {
  let amount = 0
  let n = 0
  while (amount !== 0.3 && n < 100) {
    amount = amount + 0.1
    n += 1
  }
  assert.equal(n, 100)
  assert.equal(0.1 + 0.2, 0.30000000000000004)
  assert.notEqual(0.1 + 0.2, 0.3)
  assert.equal(0.2 + 0.1, 0.1 + 0.2)
})

test('表示の桁をふやしても、0.10 と書いても止まらない。mL の整数なら 300 で止まる', () => {
  const wide = runMachine('wide')
  assert.equal(wide.stopped, false)
  assert.deepEqual(wide.events.flatMap((e) => (e.type === 'add' ? [e.meter] : [])).slice(0, 3), ['0.1 L', '0.2 L', '0.30000000000000004 L'])
  assert.equal(runMachine('tenth').stopped, false)
  assert.equal(0.10, 0.1)
  const ml = runMachine('ml')
  assert.equal(ml.stopped, true)
  assert.equal(ml.poured, 3)
  assert.deepEqual(ml.events.flatMap((e) => (e.type === 'add' ? [e.meter] : [])), ['100 mL', '200 mL', '300 mL'])
  assert.equal(program('ml').lines.length, program('float').lines.length)
  assert.equal(program('tenth').lines[3], '  amount = amount + 0.10')
})

test('桁をふやすと、17桁目で違いが見え、0.3 と書いた数も 0.3 ちょうどではない', () => {
  assert.equal(digits(0.1 + 0.2, 16), digits(0.3, 16))
  assert.equal(digits(0.1 + 0.2, 17), '0.30000000000000004')
  assert.equal(digits(0.3, 17), '0.29999999999999999')
  assert.equal(digits(0.3, 20), '0.29999999999999998890')
  assert.equal(digits(0.1 + 0.2, 20), '0.30000000000000004441')
  assert.equal(firstDiff('0.30000000000000004', '0.29999999999999999'), 2)
  assert.equal(firstDiff('0.3', '0.3'), -1)
})

test('中身の正確な値', () => {
  assert.equal(exact(0.1), '0.1000000000000000055511151231257827021181583404541015625')
  assert.equal(exact(0.3), '0.299999999999999988897769753748434595763683319091796875')
  assert.equal(exact(0.1 + 0.2), '0.3000000000000000444089209850062616169452667236328125')
  assert.equal(exact(36.6), '36.60000000000000142108547152020037174224853515625')
  assert.equal(exact(300), '300')
})

test('10進数の目盛りでは 1/3 は乗らず、8桁で切ると 0.33333333。3倍しても 1 に戻らない', () => {
  for (let k = 1; k <= 12; k++) assert.equal(windowAt(ONE_THIRD, k).lands, false)
  assert.equal(windowAt(ONE_THIRD, 3).written, '333')
  assert.equal(edge(ONE_THIRD, 2, windowAt(ONE_THIRD, 2).a), '0.33')
  const s = stored(ONE_THIRD)
  assert.equal(s.k, 8)
  assert.equal(s.up, false)
  assert.equal(s.value, '0.33333333')
  assert.equal(addExact(addExact(s.value, s.value), s.value), '0.99999999')
  // 10進数なら、0.1 は1回で目盛りに乗る
  assert.equal(windowAt({ base: 10, num: 1n, den: 10n, label: '0.1' }, 1).lands, true)
})

test('2進数の目盛りでは 0.1 は乗らず、0011 がくり返す。決まった桁で切ると、JavaScript の 0.1 と同じ数になる', () => {
  for (let k = 1; k <= 80; k++) assert.equal(windowAt(ONE_TENTH, k).lands, false)
  assert.equal(windowAt(ONE_TENTH, 12).written, '000110011001')
  assert.equal(cutPlaces(ONE_TENTH), 56)
  const s = stored(ONE_TENTH)
  assert.equal(s.up, true)
  assert.equal(s.value, exact(0.1))
  assert.equal(nibbles(s.written), `0001 ${'1001 '.repeat(12)}1010`)
  // 本物の 0.1 の、0 と 1 の並び(先頭の 1 を除いた52桁)と合う
  const view = new DataView(new ArrayBuffer(8))
  view.setFloat64(0, 0.1)
  const mantissa = (view.getBigUint64(0) & ((1n << 52n) - 1n)).toString(2).padStart(52, '0')
  assert.equal(s.written.slice(4), mantissa)
  // 窓の中の位置: 分けるたびに、左なら 0、右なら 1
  const w = windowAt(ONE_TENTH, 4)
  assert.equal(edge(ONE_TENTH, 4, w.a), '0.0625')
  assert.equal(edge(ONE_TENTH, 4, w.a + 1n), '0.125')
  assert.ok(Math.abs(w.at - 0.6) < 1e-6)
})

test('0.1 と 0.2 の中身を足すと、0.3 と書いた数とその隣の目盛りの、ちょうど真ん中に来る', () => {
  const sum = addExact(exact(0.1), exact(0.2))
  assert.equal(sum, '0.3000000000000000166533453693773481063544750213623046875')
  assert.equal(addExact(exact(0.3), exact(0.1 + 0.2)), addExact(sum, sum))
  assert.equal(offset(exact(0.3)), -1.11)
  assert.equal(offset(exact(0.1 + 0.2)), 4.44)
  assert.equal(offset(sum), 1.665)
  assert.equal(offset(addExact(exact(0.1), '0.2')), 0.555)
})

test('0.1 を何回も足した答えは、本物の JavaScript と同じ', () => {
  for (const { times, sum } of SUMS) {
    let s = 0
    for (let i = 0; i < times; i++) s += 0.1
    assert.equal(s, sum, `${times}回`)
  }
  assert.equal(yen(SUMS[3].sum), '9,999,999.98')
  assert.equal(yen(100_000_000 / 10), '10,000,000.00')
  // 銭の整数で数えると、ずれない
  let sen = 0
  for (let i = 0; i < 100_000_000; i++) sen += 10
  assert.equal(sen, 1_000_000_000)
})

test('体温 36.6 の中身のずれは、0.1℃ の約70兆分の1', () => {
  assert.equal(exact(36.6).slice(0, 20), '36.60000000000000142')
  // 36.6 からのずれは 0.0000000000000014210854…
  assert.ok(exact(36.6).startsWith('36.6000000000000014210854'))
  const ratio = 0.1 / 1.4210854715202004e-15
  assert.ok(ratio > 7e13 && ratio < 7.1e13)
})
