import { test } from 'node:test'
import assert from 'node:assert/strict'
import { doorNote, gateNote, person, walk, type Layout } from './model.ts'

const onlyGate: Layout = { gate: 'id', a: 'none', b: 'none' }

test('入口で社員証を見るだけなら、新人も金庫を開けられる', () => {
  const w = walk(onlyGate, person('newbie'), 'b')
  assert.deepEqual(w.path, ['outside', 'gate', 'hall', 'door-b', 'room-b'])
  assert.equal(w.opened, true)
  assert.equal(gateNote('building', onlyGate, w), '社員証を見た → 新人')
  assert.equal(doorNote('building', w), '何も見ていない')
})

test('外の人は、入口で止められる', () => {
  const w = walk(onlyGate, person('outsider'), 'b')
  assert.deepEqual(w.path, ['outside', 'gate'])
  assert.equal(w.opened, false)
  assert.equal(gateNote('building', onlyGate, w), '社員証がない')
  assert.equal(doorNote('building', w), '入口で止められた')
})

test('金庫の扉で社員証をもう一度見ても、新人は通る', () => {
  const layout: Layout = { gate: 'id', a: 'none', b: 'id' }
  const w = walk(layout, person('newbie'), 'b')
  assert.equal(w.opened, true)
  assert.equal(doorNote('building', w), '社員証を見た → 新人')
})

test('金庫の扉で名簿を見れば、新人は止まり、経理は開けられる', () => {
  const layout: Layout = { gate: 'id', a: 'none', b: 'role' }
  const newbie = walk(layout, person('newbie'), 'b')
  assert.deepEqual(newbie.path, ['outside', 'gate', 'hall', 'door-b'])
  assert.equal(newbie.opened, false)
  assert.equal(doorNote('building', newbie), '名簿を見た → 新人はない')
  const accounting = walk(layout, person('accounting'), 'b')
  assert.equal(accounting.opened, true)
  assert.equal(doorNote('building', accounting), '名簿を見た → 経理はある')
})

test('入口で確かめないと、外の人が「経理です」と名乗るだけで金庫が開く', () => {
  const layout: Layout = { gate: 'none', a: 'none', b: 'role' }
  const liar = person('outsider', 'accounting')
  const w = walk(layout, liar, 'b')
  assert.equal(w.opened, true)
  assert.equal(w.gate.knew, null)
  assert.equal(gateNote('building', layout, w), '何も見ていない')
  assert.equal(doorNote('building', w), '名簿を見た → 名乗った「経理」はある')
  // 入口の確認を戻すと、入口で止まる
  const back = walk({ ...layout, gate: 'id' }, liar, 'b')
  assert.deepEqual(back.path, ['outside', 'gate'])
  assert.equal(back.opened, false)
})

test('アプリで、ログインのときに経理だけを通すと、新人は自分の経費も見られない', () => {
  const layout: Layout = { gate: 'idAndRole', a: 'none', b: 'none' }
  const w = walk(layout, person('newbie'), 'a')
  assert.deepEqual(w.path, ['outside', 'gate'])
  assert.equal(w.opened, false)
  assert.equal(gateNote('app', layout, w), '新人だと分かった。経理ではない')
  assert.equal(walk(layout, person('accounting'), 'b').opened, true)
})

test('アプリで、給与を返す前に経理かを見ると、新人は自分の経費だけを見られる', () => {
  const layout: Layout = { gate: 'id', a: 'none', b: 'role' }
  const own = walk(layout, person('newbie'), 'a')
  assert.equal(own.opened, true)
  assert.equal(gateNote('app', layout, own), 'ログインを確かめた → 新人')
  const pay = walk(layout, person('newbie'), 'b')
  assert.equal(pay.opened, false)
  assert.equal(doorNote('app', pay), '経理かを見た → 新人は経理ではない')
})
