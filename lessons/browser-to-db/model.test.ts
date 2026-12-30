import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADDED, SPENDING, allows, answer, others, spending } from './model.ts'

const ids = (rows: { id: string }[]) => rows.map((r) => r.id)

test('決まりがなく、条件が「持ち主 = あなた」なら、あなたの行だけが返る', () => {
  const a = answer(spending(false, 'none'), { table: '支出', login: 'you', where: 'you' })
  assert.deepEqual(ids(a.rows), ['s1', 's3'])
  assert.equal(a.fate.s2, 'where')
})

test('決まりがないと、条件を消したリクエストには全員の行が返る', () => {
  const a = answer(spending(false, 'none'), { table: '支出', login: 'you', where: null })
  assert.deepEqual(ids(a.rows), ids(SPENDING))
  assert.equal(others(a.rows, 'you').length, 2)
})

test('決まりがないと、ログインしていなくても全員の行が返る', () => {
  const a = answer(spending(false, 'none'), { table: '支出', login: null, where: null })
  assert.equal(a.rows.length, SPENDING.length)
})

test('「持ち主 = ログインした人」が有効なら、条件を消してもログインした人の行だけが返る', () => {
  const you = answer(spending(true, 'owner'), { table: '支出', login: 'you', where: null })
  assert.deepEqual(ids(you.rows), ['s1', 's3'])
  assert.equal(you.fate.s2, 'rule')
  const a = answer(spending(true, 'owner'), { table: '支出', login: 'a', where: null })
  assert.deepEqual(ids(a.rows), ['s2'])
})

test('「ログインしていれば読める」は、ログインした別の人に全員の行を返す', () => {
  const a = answer(spending(true, 'login'), { table: '支出', login: 'a', where: null })
  assert.deepEqual(ids(a.rows), ids(SPENDING))
  assert.equal(answer(spending(true, 'login'), { table: '支出', login: null, where: null }).rows.length, 0)
})

test('決まりを書いても、有効でなければ効かない', () => {
  const memo = ADDED.find((t) => t.name === 'メモ')!
  assert.equal(memo.policy, 'owner')
  assert.equal(answer(memo, { table: 'メモ', login: 'you', where: null }).rows.length, memo.rows.length)
})

test('有効でも、許す決まりがなければ、だれにも返さない', () => {
  assert.equal(answer(spending(true, 'none'), { table: '支出', login: 'you', where: null }).rows.length, 0)
  assert.equal(allows('none', SPENDING[0], 'you'), false)
})

test('あとから足した表のうち、ほかの人の行まで返るのはメモだけ', () => {
  const leaking = ADDED.filter((t) => others(answer(t, { table: t.name, login: 'you', where: null }).rows, 'you').length > 0)
  assert.deepEqual(leaking.map((t) => t.name), ['メモ'])
})
