import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dictionary, finger, leftAt, library, listener, maker, phoneCall, simulate } from './model.ts'

const ten = { limit: 10 }

test('作った人は3分で送れる。サーバーに届くのは、開く、次へ、送るの3回だけ', () => {
  const r = simulate(maker, ten)
  assert.equal(r.doneAt, 3)
  assert.deepEqual(r.requests.map((q) => q.kind), ['open', 'next', 'submit'])
  assert.equal(r.failAt, undefined)
})

test('読んでいるあいだは何も届かないので、最後のリクエストから10分で切れる', () => {
  const r = simulate(dictionary, ten)
  assert.deepEqual(r.life.at(-1), { from: 0, to: 10, cut: true })
  // 気づくのは、読み終えて「次へ」を押したとき
  assert.equal(r.failAt, 12)
  assert.deepEqual(r.lost, { from: 0, to: 12 })
  assert.equal(leftAt(r, 6), 4)
  assert.equal(leftAt(r, 11), 0)
})

test('打っているあいだも何も届かない。読み上げで聞く人は15分、指の人は12分で切れる', () => {
  const a = simulate(listener, ten)
  assert.equal(a.life.at(-1)?.to, 15)
  assert.equal(a.failAt, 16)
  assert.deepEqual(a.lost, { from: 5, to: 16 })
  const b = simulate(finger, ten)
  assert.equal(b.life.at(-1)?.to, 12)
  assert.equal(b.failAt, 15)
})

test('10分なら、席を立った人のセッションは、次の人が座る前に切れる。15分では切れていない', () => {
  assert.equal(simulate(library, ten).exposed, false)
  assert.equal(simulate(library, { limit: 15 }).exposed, true)
  // 15分なら、指の人は間に合う
  assert.equal(simulate(finger, { limit: 15 }).doneAt, 15)
})

test('残り時間を出すだけでは、何も変わらない', () => {
  const r = simulate(finger, { limit: 10, clock: true })
  assert.equal(r.failAt, 15)
})

test('自動で延ばし続けると、指の人は間に合うが、席を立った人のセッションも続く', () => {
  assert.equal(simulate(finger, { limit: 10, keepAlive: 2 }).doneAt, 15)
  const r = simulate(library, { limit: 10, keepAlive: 2 })
  assert.equal(r.exposed, true)
  assert.ok(r.requests.some((q) => q.kind === 'auto' && q.at > 3))
})

test('切れる前に知らせると、その場にいる人だけが延ばせる', () => {
  const policy = { limit: 10, warnBefore: 2 }
  const a = simulate(finger, policy)
  assert.deepEqual(a.warnings, [{ at: 10, answered: true }])
  assert.ok(a.requests.some((q) => q.kind === 'extend' && q.at === 10.5))
  assert.equal(a.doneAt, 15)
  const b = simulate(library, policy)
  assert.deepEqual(b.warnings, [{ at: 11, answered: false }])
  assert.equal(b.exposed, false)
})

test('電話で知らせに気づかず切れた。書いた分を残す作りなら、ログインし直して続きを打つだけ', () => {
  const policy = { limit: 10, warnBefore: 2 }
  const lose = simulate(phoneCall(false), policy)
  const keep = simulate(phoneCall(true), { ...policy, keepDraft: true })
  for (const r of [lose, keep]) {
    assert.deepEqual(r.warnings[0], { at: 10, answered: false })
    assert.equal(r.failAt, 13)
  }
  assert.deepEqual(lose.lost, { from: 2, to: 13 })
  assert.equal(keep.lost, undefined)
  assert.equal(lose.doneAt, 29)
  assert.equal(keep.doneAt, 22)
  // 打ち直しが長い人は、もう一度知らせが出て、そのときは席にいるので延ばせる
  assert.deepEqual(lose.warnings[1], { at: 24, answered: true })
})
