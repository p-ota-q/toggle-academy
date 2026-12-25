import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CANCEL, ME, MOVE, SHOW, SHOW_FIXED, makeDb, serve } from './model.ts'

test('番号を変えると、ログインの確認は通り、他人の注文が返る', () => {
  const own = serve(SHOW, { id: 1024, user: ME }, makeDb())
  assert.equal(own.status, 200)
  assert.equal(own.order?.owner, ME)
  const other = serve(SHOW, { id: 1023, user: ME }, makeDb())
  assert.equal(other.status, 200)
  assert.equal(other.order?.owner, 'Bさん')
  assert.equal(other.steps[0].pass, true) // ログインの行は通っている
  assert.ok(other.steps.every((s) => !s.compare)) // 持ち主を比べた行はない
})

test('名札がなければ、1行目で断られる', () => {
  const out = serve(SHOW, { id: 1024, user: null }, makeDb())
  assert.equal(out.status, 401)
  assert.equal(out.steps.length, 1)
})

test('持ち主を比べる行を足すと、他人の番号は断られ、自分の番号は開ける', () => {
  const other = serve(SHOW_FIXED, { id: 1023, user: ME }, makeDb())
  assert.equal(other.status, 404)
  assert.equal(other.order, undefined)
  assert.deepEqual(other.steps.at(-1)?.compare, { owner: 'Bさん', user: ME, same: false })
  assert.equal(other.steps.length, 3) // return の行まで進まない
  const own = serve(SHOW_FIXED, { id: 1024, user: ME }, makeDb())
  assert.equal(own.status, 200)
  assert.equal(own.order?.id, 1024)
})

test('取り消す係は、他人の注文も取り消してしまう。元の DB は変えない', () => {
  const db = makeDb()
  const out = serve(CANCEL, { id: 1023, user: ME }, db)
  assert.equal(out.did, 'cancel')
  assert.equal(out.db.find((o) => o.id === 1023)?.canceled, true)
  assert.equal(db.find((o) => o.id === 1023)?.canceled, false)
  assert.ok(CANCEL.lines.every((l) => l.kind !== 'mustOwn' && l.kind !== 'findMine'))
})

test('届け先を変える係は、2行目で名札の人の注文だけを探すので、他人の番号は見つからない', () => {
  const other = serve(MOVE, { id: 1023, user: ME }, makeDb())
  assert.equal(other.status, 404)
  assert.equal(other.steps[1].found, null)
  assert.equal(other.steps[1].skipped?.owner, 'Bさん')
  assert.equal(other.steps.length, 3) // 4行目まで進まない
  assert.equal(other.db.find((o) => o.id === 1023)?.moved, false)
  const own = serve(MOVE, { id: 1024, user: ME }, makeDb())
  assert.equal(own.did, 'move')
})

test('画面に出すコードは、スマホの幅に収まる長さ', () => {
  for (const h of [SHOW_FIXED, CANCEL, MOVE]) for (const l of h.lines) assert.ok(l.code.length <= 36, l.code)
})
