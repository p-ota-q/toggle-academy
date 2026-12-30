import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADDRESS, EMAIL, EMAIL_PARTS, NUMBER_CHOICES, SCREENS, addressChars, askedTimes, chars, differs, isRight, pasted, throughFix } from './model.ts'

test('住所を1回書くと24文字。2画面目でもう一度書くと、合わせて48文字になる', () => {
  assert.equal(chars('かもめ市'), 4)
  assert.equal(addressChars(), 24)
  assert.equal(addressChars() * 2, 48)
})

test('番地の答えのうち、1画面目と同じものは1つだけ', () => {
  assert.deepEqual(NUMBER_CHOICES.filter((n) => n === ADDRESS.number), [ADDRESS.number])
  assert.equal(NUMBER_CHOICES.length, 3)
})

test('ちがう文字の位置が分かる。14 と 41 の取りちがえは2文字', () => {
  assert.deepEqual(differs('2-14-3', '2-41-3'), [2, 3])
  assert.deepEqual(differs('2-14-3', '2-14-8'), [5])
  assert.deepEqual(differs('2-14-3', '2-14-3'), [])
  assert.deepEqual(differs('ab', 'abcd'), [2, 3])
})

test('注意書きを足しても、書く文字は同じで、覚えちがいの番地が記録される', () => {
  const r = throughFix('note')
  assert.equal(r.typed, 24)
  assert.notEqual(r.stored, ADDRESS.number)
  assert.equal(isRight('note'), false)
})

test('1画面目の住所を入れておくか、「同じ」を選べると、書く文字は0で、1画面目と同じ番地が記録される', () => {
  for (const fix of ['prefill', 'same'] as const) {
    assert.equal(throughFix(fix).typed, 0)
    assert.equal(throughFix(fix).stored, ADDRESS.number)
    assert.equal(isRight(fix), true)
  }
})

test('2回書かせて確かめると、書く文字は2倍。覚えちがいは2回とも同じなので、確かめても通る', () => {
  const r = throughFix('twice')
  assert.equal(r.typed, 48)
  assert.equal(r.matched, true)
  assert.notEqual(r.stored, ADDRESS.number)
  assert.equal(isRight('twice'), false)
})

test('お客さんの順に通すと、住所は3回、名前とメールアドレスは2回聞かれる', () => {
  const times = askedTimes(SCREENS)
  const most = new Map<string, number>()
  SCREENS.forEach((s, i) => s.fields.forEach((f, j) => most.set(f.what, Math.max(most.get(f.what) ?? 0, times[i][j]))))
  assert.equal(most.get('address'), 3)
  assert.equal(most.get('name'), 2)
  assert.equal(most.get('email'), 2)
  assert.equal(most.get('password'), 1)
  // どの画面にも、その画面の中では同じことを2回聞く欄はない(担当ごとに見ると、気づけない)
  for (const s of SCREENS) assert.equal(new Set(s.fields.map((f) => f.what)).size, s.fields.length)
})

test('上の欄を下に貼ると、打ちまちがいごと同じになる。大きく見せると、まちがいは名前の部分だけ', () => {
  assert.equal(pasted(EMAIL.typed), EMAIL.typed)
  assert.notEqual(EMAIL.typed, EMAIL.meant)
  assert.deepEqual(differs(EMAIL.typed, EMAIL.meant), [3, 4])
  assert.deepEqual(EMAIL_PARTS.filter((p) => p.wrong).map((p) => p.text), [EMAIL.typed])
  assert.equal(EMAIL_PARTS.map((p) => p.text).join(''), `${EMAIL.typed}@${EMAIL.domain}`)
})
