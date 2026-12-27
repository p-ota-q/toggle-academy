import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COUNT, NAMESAKES, NEW, OLD, TARGET, count, hitsOf, kinds, lensRows, members, sqlText, update } from './table.ts'

const HEAD = ['UPDATE 会員', `SET 名前 = '${NEW}'`]

test('会員は400人。田中 一郎さんは決めた3人だけで、田中 一朗さんはまだいない', () => {
  const rows = members()
  assert.equal(rows.length, COUNT)
  assert.deepEqual(rows.map((m) => m.no), Array.from({ length: COUNT }, (_, i) => i + 1))
  assert.deepEqual(hitsOf(rows, { col: '名前', value: OLD }), NAMESAKES)
  assert.equal(count(rows, { col: '名前', value: NEW }), 0)
  // 3人の田中 一郎さんは、住んでいるところが違う別の人
  assert.equal(new Set(NAMESAKES.map((no) => rows[no - 1].pref)).size, 3)
  // 名前はいろいろで、表を何度作っても同じ
  assert.ok(kinds(rows) > 150)
  assert.deepEqual(members(), rows)
})

test('WHERE で番号を指定すると、その1行だけが書きかわる', () => {
  const out = update(members(), { col: '番号', value: TARGET }, NEW)
  assert.deepEqual(out.changed, [TARGET])
  assert.equal(out.rows[TARGET - 1].name, NEW)
  assert.equal(out.rows[56].name, OLD)
  assert.equal(out.rows.filter((m) => m.name !== members()[m.no - 1].name).length, 1)
})

test('WHERE がないと、確かめずに表の全部の行が書きかわり、元の名前はどこにも残らない', () => {
  const before = members()
  const out = update(before, null, NEW)
  assert.equal(out.changed.length, COUNT)
  assert.equal(kinds(out.rows), 1)
  assert.ok(out.rows.every((m) => m.name === NEW))
  // 同じ名前で書きかえ直しても、元の名前には戻らない
  assert.equal(kinds(update(out.rows, null, OLD).rows), 1)
  // 前の表は、別に取っておいた写しにしかない
  assert.ok(kinds(before) > 150)
})

test('名前で絞ると、同じ名前の別の人まで書きかわる。先に同じ WHERE で数えれば分かる', () => {
  const byName = { col: '名前', value: OLD } as const
  assert.equal(count(members(), byName), 3)
  const out = update(members(), byName, NEW)
  assert.deepEqual(out.changed, NAMESAKES)
  // 数えた行と、書きかわる行は、同じ WHERE なので同じ
  assert.deepEqual(hitsOf(members(), byName), out.changed)
  assert.equal(count(members(), { col: '番号', value: TARGET }), 1)
})

test('画面に出す SQL は、そのまま DB に送れる形になっている', () => {
  assert.equal(sqlText(HEAD, { col: '番号', value: TARGET }), "UPDATE 会員 SET 名前 = '田中 一朗' WHERE 番号 = 128;")
  assert.equal(sqlText(HEAD, null), "UPDATE 会員 SET 名前 = '田中 一朗';")
  assert.equal(sqlText(['SELECT COUNT(*)', 'FROM 会員'], { col: '名前', value: OLD }), "SELECT COUNT(*) FROM 会員 WHERE 名前 = '田中 一郎';")
})

test('表の一部に見せる3行は、当たった行を含む', () => {
  assert.deepEqual(lensRows([]), [127, 128, 129])
  assert.deepEqual(lensRows([TARGET]), [127, 128, 129])
  assert.deepEqual(lensRows(NAMESAKES), NAMESAKES)
  assert.deepEqual(lensRows(hitsOf(members(), null)), [127, 128, 129])
  assert.deepEqual(lensRows([1]), [1, 2, 3])
  assert.deepEqual(lensRows([COUNT]), [COUNT - 2, COUNT - 1, COUNT])
})
