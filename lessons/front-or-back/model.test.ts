import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COUNT, PRICE, TAMPERED_TOTAL, features, recordedTotal, request, solved } from './model.ts'

test('合計を端末で出すと、書きかえた合計がそのまま記録される', () => {
  assert.equal(recordedTotal('phone', request('phone', false)), PRICE * COUNT)
  assert.equal(recordedTotal('phone', request('phone', true)), TAMPERED_TOTAL)
})

test('合計をサーバーで出すと、合計を書き足して送っても、記録はサーバーの計算になる', () => {
  const forged = request('server', true)
  assert.equal(forged.total, TAMPERED_TOTAL)
  assert.equal(recordedTotal('server', forged), PRICE * COUNT)
  assert.equal(recordedTotal('server', request('server', false)), PRICE * COUNT)
})

test('最後の問いで、困るものは2つ。両方を移すと解ける', () => {
  const harmful = features.filter((f) => f.harmful).map((f) => f.id)
  assert.deepEqual(harmful, ['point', 'key'])
  assert.equal(solved(new Set(['point'])), false)
  assert.equal(solved(new Set(['point', 'key'])), true)
  // 困らないものは、書きかえたあとのコードがある(その人の画面が変わるのを見せる)
  for (const f of features.filter((f) => !f.harmful)) assert.ok(f.tampered)
})
