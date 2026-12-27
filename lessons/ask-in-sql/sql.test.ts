import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADD, ASK, BASE, CHANGE, JUDGE, READ, REMOVE, changes, clauses, run, sqlText, thinkOrder } from './sql.ts'

const names = (rows: { cells: (string | number)[] }[]) => rows.map((r) => r.cells[1])

test('画面に出す SQL は、そのまま DB に送れる形になっている', () => {
  assert.equal(sqlText(ASK), "SELECT 名前 FROM 会員 WHERE 都道府県 = '東京都';")
  assert.equal(sqlText(READ), "SELECT 名前, ポイント FROM 会員 WHERE 都道府県 = '大阪府';")
  assert.equal(sqlText(CHANGE), "UPDATE 会員 SET ポイント = 0 WHERE 都道府県 = '大阪府';")
  assert.equal(sqlText(ADD), "INSERT INTO 会員 VALUES (6, '木村', '東京都', 0);")
  assert.equal(sqlText(REMOVE), 'DELETE FROM 会員 WHERE 番号 = 2;')
  assert.equal(sqlText(JUDGE), 'DELETE FROM 注文 WHERE 会員番号 = 3;')
})

test('書く順と、DB が考える順は違う。考えるのは、表、行、列の順', () => {
  assert.deepEqual(clauses(ASK).map((c) => c.role), ['cols', 'table', 'rows'])
  assert.deepEqual(thinkOrder(ASK), ['table', 'rows', 'cols'])
  assert.deepEqual(thinkOrder(CHANGE), ['table', 'rows', 'cols'])
  assert.deepEqual(thinkOrder(ADD), ['table', 'values'])
  assert.deepEqual(thinkOrder(REMOVE), ['table', 'rows'])
})

test('SELECT は写しを返すだけで、DB の中は変わらない', () => {
  const out = run(BASE, ASK)
  assert.deepEqual(out.result, { cols: ['名前'], rows: [['青木'], ['上野']] })
  assert.deepEqual(out.db, BASE)
  assert.equal(out.reply, '2行を返しました')
  assert.equal(changes(ASK), false)
  const two = run(BASE, READ)
  assert.deepEqual(two.result?.rows, [['石田', 80], ['大塚', 200]])
})

test('UPDATE は、WHERE に合う行の、SET の列だけを書きかえる', () => {
  const out = run(BASE, CHANGE)
  assert.deepEqual(out.hits, [2, 5])
  assert.deepEqual(out.written.map((w) => [w.key, w.old, w.value]), [[2, 80, 0], [5, 200, 0]])
  assert.deepEqual(out.db.会員.rows.map((r) => r.cells[3]), [120, 0, 300, 50, 0])
  assert.equal(out.result, undefined)
  assert.equal(out.reply, '2行を書きかえました')
  // 元の DB は、場面に入り直すために残しておく
  assert.equal(BASE.会員.rows[1].cells[3], 80)
})

test('INSERT は行を1つ足し、DELETE は行をまるごと消す', () => {
  const added = run(BASE, ADD)
  assert.deepEqual(names(added.db.会員.rows), ['青木', '石田', '上野', '江口', '大塚', '木村'])
  assert.deepEqual(added.hits, [])
  const removed = run(BASE, REMOVE)
  assert.deepEqual(removed.removed, [2])
  assert.deepEqual(names(removed.db.会員.rows), ['青木', '上野', '江口', '大塚'])
  assert.equal(removed.reply, '1行を消しました')
})

test('FROM のあとの表だけに効く。会員番号3の注文が消え、会員の表はそのまま', () => {
  const out = run(BASE, JUDGE)
  assert.deepEqual(out.removed, [2, 4])
  assert.deepEqual(out.db.注文.rows.map((r) => r.cells[2]), ['ノート', 'はさみ'])
  assert.deepEqual(out.db.会員, BASE.会員)
})
