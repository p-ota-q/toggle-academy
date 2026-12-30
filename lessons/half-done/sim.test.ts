import { test } from 'node:test'
import assert from 'node:assert/strict'
import { afterAll, afterStop, apply, cut, inside, start, total } from './sim.ts'
import { BANK, MONEY, POINTS, plain, split, swapped, wrapped } from './programs.ts'

test('BEGIN がないと、1つ目の UPDATE のあとで止まったら、A だけ減って 3,000円が消える', () => {
  const after = afterStop(BANK, plain(), 1)
  assert.deepEqual(after, { A: 7000, B: 0 })
  assert.equal(total(after, MONEY), 7000)
})

test('最後まで送れば、合計は変わらない', () => {
  for (const p of [plain(), swapped(), wrapped()]) {
    const after = afterAll(BANK, p)
    assert.deepEqual(after, { A: 7000, B: 3000 })
    assert.equal(total(after, MONEY), 10000)
  }
})

test('順番を入れかえると、止まったときに 3,000円が増える', () => {
  const after = afterStop(BANK, swapped(), 1)
  assert.deepEqual(after, { A: 10000, B: 3000 })
  assert.equal(total(after, MONEY), 13000)
})

test('BEGIN と COMMIT ではさむと、どこで止まっても「全部前」か「全部後」のどちらか', () => {
  const p = wrapped()
  const results = Array.from({ length: p.length + 1 }, (_, n) => afterStop(BANK, p, n))
  for (const r of results.slice(0, p.length)) assert.deepEqual(r, BANK)
  assert.deepEqual(results[p.length], { A: 7000, B: 3000 })
})

test('BEGIN のあとの変更は、COMMIT まではコミット済みの値に出ない。COMMIT で2つ同時に出る', () => {
  const p = wrapped()
  let db = start(BANK)
  db = apply(db, p[0])
  db = apply(db, p[1])
  assert.equal(inside(db, 'A'), 7000)
  assert.deepEqual(db.committed, BANK)
  db = apply(db, p[2])
  assert.equal(total(db.committed, MONEY), 10000)
  assert.deepEqual(cut(db).committed, BANK, '接続が切れたら取り消す')
  db = apply(db, p[3])
  assert.deepEqual(db.committed, { A: 7000, B: 3000 })
  assert.equal(db.pending, null)
})

test('BEGIN がないと、1つ送るたびにコミットされる', () => {
  const db = apply(start(BANK), plain()[0])
  assert.deepEqual(db.committed, { A: 7000, B: 0 })
  assert.equal(db.pending, null)
})

test('トランザクションが2つに分かれていると、あいだで止まったらポイントだけ減る', () => {
  const p = split()
  assert.deepEqual(afterStop(POINTS, p, 3), { pt: 1000, coupon: 0 })
  assert.deepEqual(afterStop(POINTS, p, 2), POINTS)
  assert.deepEqual(afterAll(POINTS, p), { pt: 1000, coupon: 1 })
})

test('SQL の文は、1つずつセミコロンで終わる', () => {
  for (const p of [plain(), swapped(), wrapped(), split()]) for (const s of p) assert.match(s.sql, /;$/)
})
