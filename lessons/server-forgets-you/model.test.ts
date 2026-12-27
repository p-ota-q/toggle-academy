import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LIFETIME, SID, handle, leaked, lines, pass, send, serveAs, type Server } from './model.ts'

const login = { name: 'ユキ', right: true }

test('セッションを使わないサーバーでは、ログインしたあとのリクエストも、だれからか書いていない', () => {
  const s: Server = { sessions: false, table: [] }
  assert.equal(handle(s, send('yuki', undefined, 'POST', '/login', login)).screen, 'welcome')
  assert.deepEqual(s.table, [])
  const r = send('yuki', undefined, 'GET', '/mypage')
  assert.equal(handle(s, r).screen, 'again')
})

test('ユキさんと別の人のリクエストは、1文字も違わない', () => {
  const a = lines(send('yuki', undefined, 'GET', '/mypage'))
  const b = lines(send('other', undefined, 'GET', '/mypage'))
  assert.deepEqual(a, b)
  assert.deepEqual(a, ['GET /mypage', 'Host: shop.example'])
})

test('ログインの行は、パスワードを伏せ字にして見せる', () => {
  assert.deepEqual(lines(send('yuki', undefined, 'POST', '/login', login)), ['POST /login', 'name=ユキ', 'password=●●●●●●'])
})

test('セッションを使うと、ログインで表に番号を書き、Set-Cookie で返す', () => {
  const s: Server = { sessions: true, table: [] }
  const reply = handle(s, send('yuki', undefined, 'POST', '/login', login))
  assert.equal(reply.setCookie, SID)
  assert.deepEqual(s.table, [{ id: SID, user: 'ユキさん', left: LIFETIME }])
  assert.equal(handle(s, send('yuki', undefined, 'POST', '/login', { name: 'ユキ', right: false })).screen, 'again')
})

test('ブラウザが Cookie を自動で付けると、サーバーは表を引いてユキさんだと決める', () => {
  const s: Server = { sessions: true, table: [] }
  const jar = handle(s, send('yuki', undefined, 'POST', '/login', login)).setCookie
  const yuki = send('yuki', jar, 'GET', '/mypage')
  const other = send('other', undefined, 'GET', '/mypage')
  assert.deepEqual(lines(yuki), ['GET /mypage', 'Host: shop.example', `Cookie: session=${SID}`])
  assert.deepEqual(handle(s, yuki), { screen: 'mypage', user: 'ユキさん', row: s.table[0], decide: `${SID} は表にある → ユキさんのページを返す` })
  assert.equal(handle(s, other).screen, 'again')
})

test('期限が来ると表から消え、スマホに番号が残っていても通らない', () => {
  const s: Server = { sessions: true, table: [] }
  const jar = handle(s, send('yuki', undefined, 'POST', '/login', login)).setCookie
  assert.deepEqual(pass(s, LIFETIME - 10), [])
  assert.equal(s.table[0].left, 10)
  assert.equal(pass(s, 10).length, 1)
  assert.deepEqual(s.table, [])
  const r = send('yuki', jar, 'GET', '/mypage')
  assert.equal(r.cookie, SID)
  assert.deepEqual(handle(s, r), { screen: 'again', decide: `${SID} は表にない → ログインし直してもらう` })
})

test('使うたびに、期限はのびる', () => {
  const s: Server = { sessions: true, table: [] }
  const jar = handle(s, send('yuki', undefined, 'POST', '/login', login)).setCookie
  pass(s, 20)
  handle(s, send('yuki', jar, 'GET', '/mypage'))
  assert.equal(s.table[0].left, LIFETIME)
})

test('番号を写した別の人は、パスワードを知らなくてもユキさんとして通る', () => {
  const s: Server = { sessions: true, table: [] }
  const jar = handle(s, send('yuki', undefined, 'POST', '/login', login)).setCookie
  const thief = send('other', jar, 'GET', '/mypage')
  assert.equal(thief.login, undefined)
  const reply = handle(s, thief)
  assert.equal(reply.user, 'ユキさん')
  assert.equal(leaked(thief, reply), true)
  assert.equal(leaked(send('yuki', jar, 'GET', '/mypage'), reply), false)
})

test('サーバーになって選んだ1枚にだけ、ユキさんのページを返す', () => {
  assert.deepEqual(serveAs(0).map((r) => r.screen), ['mypage', 'again'])
  assert.deepEqual(serveAs(1).map((r) => r.screen), ['again', 'mypage'])
  assert.deepEqual(serveAs('none').map((r) => r.screen), ['again', 'again'])
})
