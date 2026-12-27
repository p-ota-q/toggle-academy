import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyEdits, EDITS, fixSnippet, MAX_POINT, PAGES, placeOf, rank, SHOP_PAGE, SIGNALS, total, type Edit } from './sim.ts'

test('はじめは、売る会社のページが1番目、病院のページが4番目。点は同じにならない', () => {
  assert.deepEqual(rank(PAGES).map((p) => p.id), ['shop', 'matome', 'diary', 'hospital'])
  const totals = PAGES.map((p) => total(p.scores))
  assert.equal(new Set(totals).size, totals.length)
  for (const p of PAGES) for (const k of SIGNALS) assert.ok(p.scores[k] >= 0 && p.scores[k] <= MAX_POINT)
})

test('1番目のページの文を正しく直しても、点も順番も変わらない', () => {
  const fixed = fixSnippet(PAGES)
  assert.notEqual(fixed[0].snippet, PAGES[0].snippet)
  assert.deepEqual(fixed.map((p) => p.scores), PAGES.map((p) => p.scores))
  assert.equal(placeOf(fixed, 'shop'), 1)
})

test('病院のページは、書き方を1つ変えるたびに1つずつ上がり、3つ変えると1番目になる。どの順に変えても同じ', () => {
  const orders: Edit['id'][][] = [
    ['title', 'easy', 'links'], ['title', 'links', 'easy'], ['easy', 'title', 'links'],
    ['easy', 'links', 'title'], ['links', 'title', 'easy'], ['links', 'easy', 'title'],
  ]
  for (const order of orders) {
    for (let n = 0; n <= order.length; n++) {
      const pages = applyEdits(PAGES, order.slice(0, n))
      assert.equal(placeOf(pages, 'hospital'), 4 - n, `${order.slice(0, n).join(',')}`)
      const totals = pages.map((p) => total(p.scores))
      assert.equal(new Set(totals).size, totals.length, '同じ点にならない')
    }
  }
})

test('書き方の工夫は、病院のページの点だけを変え、ほかのページは変えない', () => {
  const pages = applyEdits(PAGES, EDITS.map((e) => e.id))
  for (const p of pages.filter((p) => p.id !== 'hospital')) assert.deepEqual(p, PAGES.find((q) => q.id === p.id))
  const hospital = pages.find((p) => p.id === 'hospital')!
  assert.equal(hospital.snippet, PAGES[3].snippet, '中身(説明)は変えない')
  assert.match(hospital.title, /ひざの痛み/)
  assert.match(hospital.title, /治す/)
})

test('開いたページには、だれが書いたかの手がかりが1つ、何のためかの手がかりが2つ、手がかりでないところが2つある', () => {
  assert.equal(SHOP_PAGE.filter((p) => p.clue === 'who').length, 1)
  assert.equal(SHOP_PAGE.filter((p) => p.clue === 'why').length, 2)
  assert.equal(SHOP_PAGE.filter((p) => !p.clue).length, 2)
  assert.equal(SHOP_PAGE[0].text, PAGES[0].title, '開いたページの見出しは、結果の題名と同じ')
})
