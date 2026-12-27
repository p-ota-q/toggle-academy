import { test } from 'node:test'
import assert from 'node:assert/strict'
import { REPORTS, respond, turnOf } from './model.ts'

const ok = { broken: false }

test('正しいリクエストは、①から④を全部通って 200', () => {
  const r = respond({ url: '/reservations', login: true }, ok)
  assert.equal(r.code, 200)
  assert.deepEqual(r.passed, ['url', 'authn', 'authz', 'process'])
  assert.equal(r.stoppedAt, null)
})

test('引っ越した URL は、① で 301 と行き先が返り、行き先へ頼み直すと 200', () => {
  const r = respond({ url: '/bookings', login: true }, ok)
  assert.equal(r.code, 301)
  assert.equal(r.stoppedAt, 'url')
  assert.equal(r.location, '/reservations')
  assert.equal(respond({ url: r.location!, login: true }, ok).code, 200)
})

test('止まった場所で番号が決まる: 404 は①、401 は②、403 は③、500 は④', () => {
  assert.equal(respond({ url: '/reservation', login: true }, ok).stoppedAt, 'url')
  assert.equal(respond({ url: '/reservation', login: true }, ok).code, 404)
  const noLogin = respond({ url: '/reservations', login: false }, ok)
  assert.deepEqual([noLogin.code, noLogin.stoppedAt, noLogin.passed], [401, 'authn', ['url']])
  const sales = respond({ url: '/admin/sales', login: true }, ok)
  assert.deepEqual([sales.code, sales.stoppedAt, sales.passed], [403, 'authz', ['url', 'authn']])
  const broken = respond({ url: '/reservations', login: true }, { broken: true })
  assert.deepEqual([broken.code, broken.stoppedAt, broken.passed], [500, 'process', ['url', 'authn', 'authz']])
})

test('同じリクエストを送り直しても、サーバーを直さなければ同じ番号', () => {
  for (const [req, server] of [[{ url: '/reservation', login: true }, ok], [{ url: '/reservations', login: true }, { broken: true }]] as const)
    assert.equal(respond(req, server).code, respond(req, server).code)
  // 404 は、サーバーを直しても(再起動しても)変わらない。変わるのは URL を直したとき
  assert.equal(respond({ url: '/reservation', login: true }, { broken: false }).code, 404)
  // 500 は、ログインし直しても変わらない
  assert.equal(respond({ url: '/reservations', login: true }, { broken: true }).code, 500)
})

test('最初の数字で、だれの番かが決まる', () => {
  assert.equal(turnOf(200), 'done')
  assert.equal(turnOf(301), 'moved')
  for (const c of [400, 401, 403, 404, 429]) assert.equal(turnOf(c), 'client')
  for (const c of [500, 502, 503, 504]) assert.equal(turnOf(c), 'server')
})

test('知らせの正しい答えは、どれも最初の数字の決まりと合っている', () => {
  for (const r of REPORTS) assert.equal(turnOf(r.code), r.cause, r.id)
  // 最初の2件は、同じことをして、同じ画面になった
  assert.equal(REPORTS[0].did, REPORTS[1].did)
  assert.notEqual(REPORTS[0].cause, REPORTS[1].cause)
})

