import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ALL_ORDERS, NOTE, REVIEW, answer, arrive, code, holeAt, isHole, page, plain, request, runs, show, source } from './review.ts'

test('本文を HTML として入れると、命令の付いたタグが読まれて命令が動く', () => {
  const pieces = show(REVIEW.body, 'html')
  assert.equal(runs(pieces), true)
  // 開いた人の画面に見えるのは、ふつうの感想と、読めない画像の枠だけ
  assert.equal(plain(pieces), 'とてもおいしかったです')
  assert.ok(pieces.some((p) => p.kind === 'image'))
})

test('本文を文字として入れると、書かれた記号がそのまま見え、命令は動かない', () => {
  const pieces = show(REVIEW.body, 'text')
  assert.equal(runs(pieces), false)
  assert.equal(plain(pieces), 'とてもおいしかったです<img src="…" 命令>')
})

test('題名の <b> は、文字として入れると記号のまま、HTML として入れると太字になる', () => {
  assert.equal(plain(show(REVIEW.title, 'text')), '<b>最高</b>のくるみパン')
  assert.deepEqual(show(REVIEW.title, 'html')[0], { kind: 'bold', text: '最高' })
})

test('保存されているのは、書かれたとおりの文字', () => {
  assert.deepEqual(source(REVIEW.body), [{ text: 'とてもおいしかったです<img src="…" ' }, { program: true }, { text: '>' }])
  assert.deepEqual(source(NOTE), [{ text: '<b>焼きたて</b>は朝9時から' }])
})

test('命令が送らせた頼みも、本人が押した頼みも、サーバーに届く形は同じ', () => {
  for (const v of ['a', 'boss'] as const) assert.deepEqual(arrive(request(v, 'program')), arrive(request(v, 'person')))
})

test('サーバーはログインの印を見て返す。同じ命令でも、店長のブラウザで動くと全員の注文が返る', () => {
  assert.equal(answer(arrive(request('a', 'program'))).count, 1)
  assert.equal(answer(arrive(request('a', 'program'))).label, 'Aさんの注文と住所')
  assert.equal(answer(arrive(request('boss', 'program'))).count, ALL_ORDERS)
})

test('React と Vue のコードには、お客さんが書いたものを HTML として入れる行が1つだけある', () => {
  for (const fw of ['react', 'vue'] as const) {
    const lines = code(fw)
    assert.equal(lines.filter(isHole).length, 1)
    assert.equal(lines[holeAt(fw)].field, 'body')
    // 店のお知らせも HTML として入れているが、書いたのはアプリを作った人
    assert.ok(lines.some((l) => l.field === 'note' && l.as === 'html' && l.by === 'app'))
    assert.equal(code(fw, true).filter(isHole).length, 0)
  }
})

test('コードのとおりに作った画面: 直す前は本文で命令が動き、直すと動かない', () => {
  for (const fw of ['react', 'vue'] as const) {
    const before = page(code(fw))
    assert.equal(runs(before.body), true)
    assert.equal(plain(before.title), '<b>最高</b>のくるみパン')
    assert.equal(plain(before.name), 'パン好き')
    assert.deepEqual(before.note[0], { kind: 'bold', text: '焼きたて' })
    const after = page(code(fw, true))
    assert.equal(runs(after.body), false)
    assert.equal(Object.values(after).some(runs), false)
  }
})
