import { test } from 'node:test'
import assert from 'node:assert/strict'
import { headings, recipe, role, speak, toHtml } from './page.ts'

/** HTML の文字から、開きタグの名前と中の文字を順に取り出す(テストで比べるため。HTML として使うものではない) */
const opened = (html: string) =>
  html
    .split('<')
    .slice(1)
    .filter((part) => !part.startsWith('/'))
    .map((part) => ({ tag: part.slice(0, part.search(/[\s>]/)), text: part.slice(part.indexOf('>') + 1) }))
const headingTexts = (html: string) => opened(html).filter((p) => /^h[1-6]$/.test(p.tag)).map((p) => `${p.tag}:${p.text}`)

test('もとのページは、見出しのタグが3つある', () => {
  const page = recipe()
  assert.deepEqual(headingTexts(toHtml(page)), ['h1:かんたんカレー', 'h2:材料', 'h2:作り方'])
  assert.deepEqual(headings(page).map(speak), ['「かんたんカレー」見出し レベル1', '「材料」見出し レベル2', '「作り方」見出し レベル2'])
})

test('「作り方」を div で大きくしただけだと、見出しの一覧から消える', () => {
  const page = recipe({ stepsHead: 'div' })
  const html = toHtml(page)
  assert.ok(html.includes('<div data-key="steps-head" class="big">作り方</div>'))
  assert.deepEqual(headingTexts(html), ['h1:かんたんカレー', 'h2:材料'])
  assert.deepEqual(headings(page).map((h) => h.text), ['かんたんカレー', '材料'])
  assert.deepEqual(role(page[4]), { tag: 'div', name: '役目なし' })
})

test('目立たせたい文に h2 を付けると、章の見出しが1つ増える。CSS で大きくしたときは増えない', () => {
  assert.deepEqual(headings(recipe({ catchAs: 'h2' })).map((h) => h.text), ['かんたんカレー', '30分でできます', '材料', '作り方'])
  const big = recipe({ catchAs: 'big' })
  assert.deepEqual(headings(big).map((h) => h.text), ['かんたんカレー', '材料', '作り方'])
  assert.ok(toHtml(big).includes('<p data-key="catch" class="big">30分でできます</p>'))
})

test('札の役目は、タグで決まる', () => {
  const page = recipe()
  assert.deepEqual(page.map((b) => `${role(b).tag} ${role(b).name}`), ['h1 見出し', 'p 段落', 'h2 見出し', 'ul 一覧', 'h2 見出し', 'ol 一覧', 'a リンク'])
  assert.deepEqual(opened(toHtml(page)).filter((p) => p.tag === 'li').map((p) => p.text), ['たまねぎ', 'にんじん', 'カレールー', '野菜を切って炒める', '水を入れて15分煮る', 'ルーを入れて溶かす'])
})
