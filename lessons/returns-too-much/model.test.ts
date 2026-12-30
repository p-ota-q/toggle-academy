import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADDED, COLUMNS, MEMBERS, REVIEWS, afterFix, respond, screenText, styleToPick, unused, withAdded } from './model.ts'

test('SELECT * のサーバーは、3人全員の住所と電話番号を返す', () => {
  const items = respond('all')
  assert.equal(items.length, 3)
  for (const i of items) {
    assert.ok(i.poster.住所)
    assert.ok(i.poster.電話)
    assert.deepEqual(unused(i), ['番号', 'メール', '住所', '電話'])
  }
})

test('名前だけを選ぶサーバーは、名前しか返さない', () => {
  for (const i of respond('name')) assert.deepEqual(Object.keys(i.poster), ['名前'])
})

test('どちらのサーバーでも、画面に出る文字は同じ', () => {
  assert.deepEqual(screenText(respond('all')), screenText(respond('name')))
  assert.deepEqual(screenText(respond('all', withAdded(COLUMNS))), screenText(respond('all')))
})

test('列を足すと、SELECT * のレスポンスにだけ生年月日が増える', () => {
  const cols = withAdded(COLUMNS)
  assert.ok(respond('all', cols).every((i) => i.poster[ADDED]))
  assert.ok(respond('all').every((i) => !(ADDED in i.poster)))
  assert.ok(respond('name', cols).every((i) => !(ADDED in i.poster)))
  assert.deepEqual(withAdded(cols), cols)
})

test('画面で出さないのも、暗号化も、届くものは変わらない。サーバーで選ぶと名前だけになる', () => {
  assert.deepEqual(afterFix('screen'), respond('all'))
  assert.deepEqual(afterFix('https'), respond('all'))
  assert.deepEqual(afterFix('server'), respond('name'))
})

test('会員を丸ごと入れるコードは SELECT * と同じ、名前を選ぶコードは名前だけ', () => {
  assert.equal(styleToPick('whole'), 'all')
  assert.equal(styleToPick('picked'), 'name')
})

test('例は架空のもの。メールは example.com、電話番号は 0 で埋めた形', () => {
  for (const m of MEMBERS) {
    assert.match(m.メール, /@example\.com$/)
    assert.match(m.電話, /^0\d0-0000-0000$/)
    assert.match(m.住所, /^架空市/)
  }
  for (const r of REVIEWS) assert.ok(MEMBERS.some((m) => m.番号 === r.member))
})
