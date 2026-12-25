import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ADDRESS, CARDS, CUSTOMER, EMAIL, USERS, access, byIndex, byKey, delivers, insert, pick, printLabel, shifts, withEmail,
} from './model.ts'

test('番号は0から。users[1] は2人目', () => {
  assert.equal(USERS[1], 'けん')
  assert.equal(pick(USERS.map((value) => ({ key: value, value })), { index: 1 }), 'けん')
})

test('3番目の住所は2番。3番には何もなく、止まらずに undefined と印刷される', () => {
  assert.equal(pick(CUSTOMER, { index: 2 }), ADDRESS)
  assert.equal(pick(CUSTOMER, { index: 3 }), undefined)
  assert.equal(printLabel(CUSTOMER, byIndex(3))[2].text, 'undefined')
  assert.ok(delivers(CUSTOMER, byIndex(2)))
  assert.ok(!delivers(CUSTOMER, byIndex(3)))
})

test('電話の次にメールを入れると、番号で取り出す住所の欄にメールが入る', () => {
  const after = withEmail(CUSTOMER)
  assert.deepEqual(after.map((i) => i.key), ['name', 'tel', 'email', 'address'])
  const label = printLabel(after, byIndex(2))
  assert.equal(label[2].text, EMAIL.value)
  assert.deepEqual(label.map((f) => f.ok), [true, true, false])
  assert.ok(!delivers(after, byIndex(2)))
})

test('名札で取り出せば、メールを入れても、ラベルは変わらない', () => {
  assert.deepEqual(printLabel(withEmail(CUSTOMER), byKey), printLabel(CUSTOMER, byKey))
  assert.ok(delivers(withEmail(CUSTOMER), byKey))
})

test('入れた場所より後ろだけがずれる。表示が変わるのは、名簿だけ', () => {
  assert.deepEqual(CARDS.map((c) => [c.id, shifts(c)]), [['reserve', false], ['member', true], ['photos', false]])
  const member = CARDS[1]
  assert.equal(pick(insert(member.items, member.at, member.add), member.ref), '3年')
  // 表紙も、先頭に入れた日には変わる
  const photos = CARDS[2]
  assert.notEqual(pick(insert(photos.items, 0, photos.add), photos.ref), pick(photos.items, photos.ref))
})

test('コードの書き方', () => {
  assert.equal(access('user', { index: 2 }), 'user[2]')
  assert.equal(access('user', { key: 'address' }), 'user.address')
})
