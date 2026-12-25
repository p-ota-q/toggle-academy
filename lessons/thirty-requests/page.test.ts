import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FIRST_CAKES, PAGE, cakeName, linked, plan, viewOf } from './page.ts'

test('1ページを開くと、ちょうど30回頼む', () => {
  const all = plan()
  assert.equal(all.length, 30)
  assert.equal(all[0].res, PAGE)
  assert.equal(new Set(all.map((r) => r.res.name)).size, 30)
  assert.ok(all.every((r) => r.status === 200))
})

test('ケーキを1つ足すと、31回になる', () => {
  assert.equal(plan(FIRST_CAKES + 1).length, 31)
  assert.ok(plan(FIRST_CAKES + 1).some((r) => r.res.name === cakeName(FIRST_CAKES)))
})

test('モンブランの写真は、7回目の頼み', () => {
  const all = plan(FIRST_CAKES, new Set(['cake03.jpg']))
  const i = all.findIndex((r) => r.status === 404)
  assert.equal(i + 1, 7)
  assert.equal(all[i].res.label, 'モンブラン')
  const view = viewOf(all)
  assert.equal(view.mode, 'page')
  assert.equal(view.styled, true)
  assert.equal(view.images['cake03.jpg'], 'broken')
  assert.equal(Object.values(view.images).filter((v) => v === 'ok').length, 26)
})

test('ページ本体が見つからないと、ほかは1つも頼まない', () => {
  const all = plan(FIRST_CAKES, new Set([PAGE.name]))
  assert.equal(all.length, 1)
  assert.equal(viewOf(all).mode, 'notfound')
})

test('見た目(CSS)が失敗すると、文字と絵はあるのに、見た目がない', () => {
  const view = viewOf(plan(FIRST_CAKES, new Set(['style.css'])))
  assert.equal(view.mode, 'page')
  assert.equal(view.styled, false)
  assert.ok(Object.values(view.images).every((v) => v === 'ok'))
})

test('1回で頼むのをやめると、文字だけで、見た目も絵もない。3回なら、見た目はあるが絵はない', () => {
  const one = viewOf(plan(FIRST_CAKES, new Set(), 1))
  assert.equal(one.styled, false)
  assert.ok(Object.values(one.images).every((v) => v === 'none'))
  const three = plan(FIRST_CAKES, new Set(), 3)
  assert.deepEqual(three.map((r) => r.res.name), ['/', 'style.css', 'shop.js'])
  const v = viewOf(three)
  assert.equal(v.styled, true)
  assert.ok(Object.values(v.images).every((x) => x === 'none'))
})

test('見た目が届くまでは、画面を出さずに待つ', () => {
  assert.equal(viewOf(plan().slice(0, 1), FIRST_CAKES, false).mode, 'wait')
  assert.equal(viewOf(plan().slice(0, 2), FIRST_CAKES, false).mode, 'page')
  assert.equal(viewOf([], FIRST_CAKES, true).mode, 'blank')
})

test('HTML に書いてあるのは、見た目1つ、動き1つ、絵27枚', () => {
  const kinds = linked().map((r) => r.kind)
  assert.deepEqual([kinds.filter((k) => k === 'css').length, kinds.filter((k) => k === 'js').length, kinds.filter((k) => k === 'img').length], [1, 1, 27])
})
