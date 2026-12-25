import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CODE, ask, isServer, powerOff } from './model.ts'

test('待つプログラムがいるときだけ、返事が来る', () => {
  assert.equal(ask({ power: true, program: 'waiting' }), 'answered')
  for (const program of ['none', 'ready', 'stopped'] as const) assert.equal(ask({ power: true, program }), 'refused')
})

test('機械が止まっていると、断られもせず、時間切れになる', () => {
  assert.equal(ask(powerOff({ power: true, program: 'waiting' })), 'timeout')
  assert.equal(powerOff({ power: true, program: 'waiting' }).program, 'none')
})

test('サーバーになるのは、listen の行を動かしたときだけ', () => {
  const servers = CODE.map((line) => isServer({ power: true, program: line.after }))
  assert.deepEqual(servers, [false, false, true])
  assert.match(CODE[2].text, /listen\(3000\)/)
})
