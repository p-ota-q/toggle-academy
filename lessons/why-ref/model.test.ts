import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, open, press, redraw, tellerOf, type Mode } from './model.ts'

test('ふつうの変数は増えても、画面は描いたときのまま', () => {
  const w = createWorld('plain', 0)
  open(w)
  for (let i = 0; i < 3; i++) press(w, 1)
  assert.equal(w.stored, 3)
  assert.equal(w.screen, 0)
  assert.equal(w.draws, 1)
  // だれかが描き直せば、そのときの値を写す
  redraw(w)
  assert.equal(w.screen, 3)
})

test('ref は、描くときに読まれたことを覚え、書かれたら描き直させる', () => {
  const w = createWorld('ref', 0)
  assert.equal(tellerOf(press(w, 1)), 'nobody', 'まだだれにも読まれていなければ、知らせる相手がいない')
  const first = open(w)
  assert.ok(first.some((b) => b.kind === 'read' && b.track))
  const beats = press(w, 1)
  assert.deepEqual(beats.map((b) => b.kind), ['write', 'notify', 'read', 'paint'])
  assert.equal(w.screen, 2)
  assert.equal(w.draws, 2)
})

test('React の state は、set で頼むと関数がもう一度呼ばれる', () => {
  const w = createWorld('state', 0)
  open(w)
  const beats = press(w, 1)
  assert.deepEqual(beats.map((b) => b.kind), ['request', 'store', 'call', 'read', 'paint'])
  press(w, 1)
  assert.equal(w.screen, 2)
  assert.equal(w.snapshot, 2)
})

test('React の関数の中のふつうの変数は、描き直されると最初の値に戻る', () => {
  const w = createWorld('local', 10)
  open(w)
  press(w, -1)
  assert.equal(w.stored, 9)
  assert.equal(w.screen, 10)
  redraw(w)
  assert.equal(w.stored, 10)
  assert.equal(w.screen, 10)
})

test('問いの答えは、計算と同じ', () => {
  const answer = (mode: Mode) => {
    const w = createWorld(mode, 10)
    open(w)
    return tellerOf(press(w, -1))
  }
  assert.equal(answer('local'), 'nobody')
  assert.equal(answer('plain'), 'nobody')
  assert.equal(answer('ref'), 'ref')
  assert.equal(answer('state'), 'react')
})
