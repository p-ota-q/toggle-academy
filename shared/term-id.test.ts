import { test } from 'node:test'
import assert from 'node:assert/strict'
import { noteId } from './term-id.ts'

test('補足の id に、空白や記号が入らない', () => {
  for (const key of ['API キー', 'a b', 'x"y', 'tab\tkey', 'IP アドレス', 'クッキー（cookie）']) assert.match(noteId(key), /^[\p{L}\p{N}_-]+$/u, key)
})

test('日本語や英数字の名前は、そのまま id に残る', () => {
  assert.equal(noteId('変数'), 'ta-term-note-変数')
  assert.equal(noteId('status-code_2'), 'ta-term-note-status-code_2')
})

test('空白の入れ方が違う言葉は、別の id になる', () => {
  assert.notEqual(noteId('a b'), noteId('a_b'))
  assert.notEqual(noteId('a b'), noteId('ab'))
})
