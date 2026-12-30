import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MONTHS, NEW_NAME, allRight, keyOf, linksAt, myPage, ordersAt, verdicts } from './model.ts'

test('4月は1人目の佐藤 恵さんだけ。傘と本は、名前で探しても本人だけにつながる', () => {
  assert.equal(MONTHS[0].members.length, 1)
  assert.deepEqual(linksAt(0, 'name'), [
    { item: '傘', by: 1, to: [1] },
    { item: '本', by: 1, to: [1] },
  ])
  assert.deepEqual(myPage(0, 'name', 1), ['傘', '本'])
  assert.ok(allRight(0, 'name'))
})

test('6月に同じ名前の人が入会すると、名前で探す注文は3件とも2人につながる(場面1の答えは「3件とも」)', () => {
  const [a, b] = MONTHS[1].members
  assert.equal(a.name, b.name)
  assert.notEqual(a.no, b.no)
  for (const l of linksAt(1, 'name')) assert.deepEqual(l.to, [1, 2])
  assert.deepEqual(myPage(1, 'name', 2), ['傘', '本', '靴'])
  assert.deepEqual(myPage(1, 'name', 1), ['傘', '本', '靴'])
  assert.equal(allRight(1, 'name'), false)
})

test('9月に1人目の名字が変わると、4月の傘はもう1人の佐藤 恵さんだけにつながる(場面2の答え)', () => {
  assert.equal(MONTHS[2].members[0].name, NEW_NAME)
  const umbrella = linksAt(2, 'name').find((l) => l.item === '傘')
  assert.deepEqual(umbrella?.to, [2])
  assert.deepEqual(myPage(2, 'name', 1), [])
  assert.deepEqual(myPage(2, 'name', 2), ['傘', '本', '靴'])
})

test('注文者の欄の値は、頼んだときの会員の行から写したまま変わらない', () => {
  assert.deepEqual(
    ordersAt(3, 'email').map((o) => o.written),
    ['megu@mail.test', 'megu@mail.test', 'kei@mail.test'],
  )
  assert.deepEqual(
    ordersAt(3, 'nameBirth').map((o) => o.written),
    ['佐藤 恵・4月8日', '佐藤 恵・4月8日', '佐藤 恵・11月3日'],
  )
})

test('場面3: メールアドレスは12月、名前と誕生日は9月に切れる。会員番号だけが12月まで本人につながる', () => {
  assert.deepEqual(verdicts('email'), [true, true, true, false])
  assert.deepEqual(verdicts('nameBirth'), [true, true, false, false])
  assert.deepEqual(verdicts('no'), [true, true, true, true])
  assert.deepEqual(verdicts('name'), [true, false, false, false])
  // 切れた注文は、どこにもつながらない(別の人にもつながらない)
  assert.deepEqual(linksAt(3, 'email').map((l) => l.to), [[], [], [2]])
  assert.deepEqual(linksAt(2, 'nameBirth').map((l) => l.to), [[], [], [2]])
})

test('会員番号は、どの月も会員ごとに違う', () => {
  for (const mo of MONTHS) assert.equal(new Set(mo.members.map((m) => keyOf(m, 'no'))).size, mo.members.length)
})
