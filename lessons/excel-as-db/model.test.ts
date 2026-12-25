import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  A_ROW, A_ROW2, BASE, B_LOOSE, B_ROW, CROWD, ROOMS, crowd, fitsSchema, insert, leftOpen, leftOpenAnswers, looseTotal,
  saveFile, sum, troubled, twoInserts, twoSaves, uncounted,
} from './model.ts'

const names = (rows: { name: string }[]) => rows.map((r) => r.name)

test('1人なら、開いて書いて保存すれば、置き場所に入る', () => {
  const { next, lost } = saveFile(BASE, [...BASE, A_ROW])
  assert.deepEqual(names(next), ['森', '林', '青木'])
  assert.deepEqual(lost, [])
})

test('2人が同じ表を開いて保存すると、どちらの順でも、先に保存した人の1件が消える', () => {
  const ab = twoSaves(['a', 'b'])
  assert.deepEqual(names(ab.shelf), ['森', '林', '川野'])
  assert.deepEqual(names(ab.lost), ['青木'])
  const ba = twoSaves(['b', 'a'])
  assert.deepEqual(names(ba.shelf), ['森', '林', '青木'])
  assert.deepEqual(names(ba.lost), ['川野'])
})

test('朝から開いたままの写しで保存すると、その間に保存された2件が消える', () => {
  const { before, next, lost } = leftOpen()
  assert.deepEqual(names(before), ['森', '林', '青木', '木村'])
  assert.deepEqual(names(next), ['森', '林', '川野'])
  assert.deepEqual(names(lost), [A_ROW.name, A_ROW2.name])
  assert.deepEqual(leftOpenAnswers(), { all: false, aLost: true, bMissing: false })
})

test('DB に1件ずつ送ると、どちらの順でも2件とも残る', () => {
  assert.deepEqual(names(twoInserts(['a', 'b'])), ['森', '林', '青木', '川野'])
  assert.deepEqual(names(twoInserts(['b', 'a'])), ['森', '林', '川野', '青木'])
})

test('20人が同時に予約しても、DB には20件とも入る', () => {
  const table = crowd(twoInserts(['a', 'b']))
  assert.equal(table.length, BASE.length + 2 + CROWD.length)
  assert.ok(CROWD.every(fitsSchema))
})

test('表計算の合計は、文字の入ったマスを飛ばす。エラーにならず、黙って少なくなる', () => {
  assert.equal(sum([...BASE, B_ROW]), 9)
  assert.equal(looseTotal(), 6)
  assert.deepEqual(uncounted([...BASE, B_LOOSE]), [B_LOOSE])
})

test('DB の決まり(スキーマ)は、形の違う1件を断り、表を変えない。直せば入る', () => {
  const refused = insert(BASE, B_LOOSE, true)
  assert.equal(refused.ok, false)
  assert.equal(refused.table, BASE)
  const fixed = insert(BASE, B_ROW, true)
  assert.equal(fixed.ok, true)
  assert.equal(sum(fixed.table), 9)
  assert.equal(fitsSchema({ name: 'x', count: '0' }), false)
  assert.equal(fitsSchema({ name: 'x', count: '21' }), false)
  // 決まりのない書きこみ(表計算のマス)なら、そのまま入る
  assert.equal(insert(BASE, B_LOOSE).ok, true)
})

test('境目: ファイルのままで困らないのは、1人で書き、人数を足さない教室だけ', () => {
  assert.deepEqual(ROOMS.filter((r) => !troubled(r)).map((r) => r.id), ['one'])
})
