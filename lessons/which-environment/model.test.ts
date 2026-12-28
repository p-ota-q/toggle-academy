import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COPIED, countSteps, deliver, DEV, digits, KEYS, PEOPLE, PROD, SCREEN_TEXT } from './model.ts'

test('開発環境で配ると、試しのお客さん3人のクーポンを書き、メールは開発用の受信箱にたまる', () => {
  const o = deliver(DEV, { server: 'dev' })
  assert.equal(o.banner, 'dev')
  assert.equal(o.screen, 'sent')
  assert.equal(o.wrote, 'dev')
  assert.deepEqual(o.mailed, { to: 'dev', count: 3 })
})

test('本番環境は同じコードで、設定ファイルの3行だけが違う。本番で配ると、本物のお客さん全員に届く', () => {
  assert.deepEqual(KEYS.filter((k) => DEV[k] !== PROD[k]), ['label', 'db', 'mail'])
  const o = deliver(PROD, { server: 'prod' })
  assert.equal(o.wrote, 'prod')
  assert.deepEqual(o.mailed, { to: 'prod', count: PEOPLE.prod })
})

test('開発用の DB が止まっていると、開発環境の設定では配れない', () => {
  const o = deliver(DEV, { server: 'dev', devDbDown: true })
  assert.equal(o.screen, 'dbDown')
  assert.equal(o.wrote, null)
  assert.equal(o.mailed, null)
})

test('本番から2行を写すと、画面の表示は開発環境のまま、本番の DB を書きかえ、本物のお客さんにメールが届く', () => {
  assert.equal(COPIED.label, 'dev')
  const o = deliver(COPIED, { server: 'dev', devDbDown: true })
  assert.equal(o.banner, 'dev')
  assert.equal(o.wrote, 'prod')
  assert.deepEqual(o.mailed, { to: 'prod', count: 1204 })
  // 作る人の画面に出ることは、開発環境で試したときと同じ
  assert.equal(SCREEN_TEXT[o.screen], SCREEN_TEXT[deliver(DEV, { server: 'dev' }).screen])
})

test('画面の表示を目立たせても、つなぎ先は変わらないので、同じ事故が起きる', () => {
  assert.deepEqual(deliver(COPIED, { server: 'dev', devDbDown: true, guard: 'loud' }), deliver(COPIED, { server: 'dev', devDbDown: true }))
})

test('本番には本番のサーバーからしかつなげないと、写し間違えても配る前に止まる。本番のサーバーからは配れる', () => {
  const o = deliver(COPIED, { server: 'dev', devDbDown: true, guard: 'separate' })
  assert.equal(o.screen, 'refused')
  assert.equal(o.refused, true)
  assert.equal(o.wrote, null)
  assert.equal(o.mailed, null)
  assert.equal(deliver(PROD, { server: 'prod', guard: 'separate' }).screen, 'sent')
  // メールの行だけを写しても止まる
  assert.equal(deliver({ ...DEV, mail: 'prod' }, { server: 'dev', guard: 'separate' }).screen, 'refused')
})

test('毎晩のバックアップがあると DB は戻せるが、届いたメールは残る', () => {
  const o = deliver(COPIED, { server: 'dev', devDbDown: true, guard: 'backup' })
  assert.equal(o.restored, true)
  assert.deepEqual(o.mailed, { to: 'prod', count: 1204 })
})

test('通数の数え方と、3けたの区切り', () => {
  assert.deepEqual(countSteps(3, 6), [1, 2, 3])
  const steps = countSteps(1204, 6)
  assert.equal(steps.length, 6)
  assert.equal(steps.at(-1), 1204)
  assert.ok(steps.every((n, i) => i === 0 || n > steps[i - 1]))
  assert.equal(digits(1204), '1,204')
  assert.equal(digits(3), '3')
})
