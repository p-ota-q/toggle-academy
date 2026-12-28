import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ACCOUNTS, ADMIN, CODE, MEMBER, POSTS, decide, removePost, showsButton } from './model.ts'

test('削除のボタンは、管理者の画面にだけ出る', () => {
  assert.equal(showsButton(ADMIN), true)
  assert.equal(showsButton(MEMBER), false)
})

test('確かめないサーバーは、だれからのリクエストでも消す', () => {
  assert.equal(decide('none', { post: 2, account: ADMIN }).deleted, true)
  const d = decide('none', { post: 3, account: MEMBER })
  assert.equal(d.deleted, true)
  assert.deepEqual(d.lines, [0, 1])
  assert.equal(d.looked, null)
})

test('アカウントの表で確かめるサーバーは、会員からのリクエストを断り、管理者からなら消す', () => {
  const member = decide('table', { post: 3, account: MEMBER })
  assert.equal(member.deleted, false)
  assert.equal(member.looked, MEMBER)
  assert.deepEqual(member.lines, [0, 1])
  const admin = decide('table', { post: 3, account: ADMIN })
  assert.equal(admin.deleted, true)
  assert.deepEqual(admin.lines, [0, 1, 2])
})

test('役割欄に「管理者」と書いても、アカウントの表で確かめるサーバーは断る', () => {
  assert.equal(decide('table', { post: 3, account: MEMBER, role: '管理者' }).deleted, false)
})

test('リクエストの役割欄を信じるサーバーは、会員が「管理者」と書けば消す', () => {
  const d = decide('field', { post: 3, account: MEMBER, role: '管理者' })
  assert.equal(d.deleted, true)
  assert.deepEqual(d.read, ['role', 'post'])
  assert.equal(decide('field', { post: 3, account: MEMBER }).deleted, false)
})

test('ログインしているかだけを見るサーバーは、ログインした会員からのリクエストを消す', () => {
  assert.equal(decide('login', { post: 3, account: MEMBER }).deleted, true)
  assert.equal(decide('login', { post: 3, account: 99 }).deleted, false)
})

test('役割は、サーバーのアカウントの表にだけある', () => {
  assert.equal(ACCOUNTS[ADMIN], '管理者')
  assert.equal(ACCOUNTS[MEMBER], '会員')
})

test('削除すると、その投稿だけが一覧から消える', () => {
  assert.deepEqual(removePost(POSTS, 2).map((p) => p.id), [1, 3])
  assert.equal(POSTS.length, 3)
})

test('どのコードも、最初の行で受け取り、最後の行で消す', () => {
  for (const lines of Object.values(CODE)) {
    assert.equal(lines[0], '削除のリクエストが届いたら')
    assert.equal(lines.at(-1), '投稿[番号] を消す')
  }
})
