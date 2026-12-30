import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { readingSlugs } from './build.ts'
import { checkSentence, inline, joinLines, page, parseGlossary, render } from './render.ts'

const root = resolve(import.meta.dirname, '..')
const glossary = parseGlossary(readFileSync(join(root, 'reading/terms.md'), 'utf8'))
const one = (body: string) => `# 題名\n\n${body}\n\n> 問いですか？\n`

test('段落の中の改行は、日本語の間では消し、英語の間では空白にする', () => {
  assert.equal(joinLines(['コードの中で', '書いた改行は消えます。']), 'コードの中で書いた改行は消えます。')
  assert.equal(joinLines(['use the', 'value']), 'use the value')
  assert.equal(joinLines(['JavaScript', 'では']), 'JavaScriptでは')
})

test('文の中の書き方を HTML にする', () => {
  const used = new Set<string>()
  const html = inline('`a < b` と **大事** と [[変数]] と [[代入|入れること]] と [地図](../../map/index.html)', glossary, used, 'テスト')
  assert.match(html, /<code>a &lt; b<\/code>/)
  assert.match(html, /<strong>大事<\/strong>/)
  assert.match(html, /<button type="button" class="ta-term" data-term="変数" aria-expanded="false">変数<\/button>/)
  assert.match(html, /data-term="代入" aria-expanded="false">入れること</)
  assert.match(html, /<a href="..\/..\/map\/index.html">地図<\/a>/)
  assert.deepEqual([...used].sort(), ['代入', '変数'].sort())
})

test('書き方の崩れで止まる', () => {
  assert.throws(() => inline('[[無いことば]]', glossary, new Set(), 'テスト'), /reading\/terms\.md にありません/)
  assert.throws(() => inline('<br>で改行', glossary, new Set(), 'テスト'), /HTML を直接書かないでください/)
  assert.throws(() => inline('[外](http://example.com)', glossary, new Set(), 'テスト'), /https/)
  assert.throws(() => render('x', '題名だけ', glossary), /1行目は「# 題名」/)
  assert.throws(() => render('x', one('終わりが無い'), glossary), /段落は「。」や「？」で終えます/)
  assert.throws(() => render('x', one('```js\nconst a = 1'), glossary), /閉じていません/)
  assert.throws(() => render('x', '# 題名\n\n問いが無い。\n', glossary), /1本に1つ/)
  assert.throws(() => render('x', one('## 見出し。'), glossary), /見出しは/)
  assert.deepEqual(checkSentence('これは何?'), ['日本語の文の「?」「!」は、全角の「？」「！」にします'])
  assert.deepEqual(checkSentence('ここに 空白'), ['日本語の文字の間に、空白が入っています'])
  assert.deepEqual(checkSentence('`a = 1` の行です。'), [])
})

test('ことばの補足は、ページの中に入り、使ったものだけが載る', () => {
  const article = render('x', one('[[変数]]を使います。'), glossary)
  const html = page(article, glossary, { lessonTitle: 'レッスン' })
  assert.match(html, /<template data-term="変数" data-title="変数">/)
  assert.doesNotMatch(html, /data-term="代入"/)
  assert.match(html, /href="..\/..\/lessons\/x\/index.html"/)
  assert.doesNotMatch(page(article, glossary, {}), /lessons\/x/)
})

test('今ある読み物が、全部ページにでき、読める長さに収まる', () => {
  const slugs = readingSlugs(root)
  assert.ok(slugs.length > 0)
  for (const slug of slugs) {
    const article = render(slug, readFileSync(join(root, 'reading', `${slug}.md`), 'utf8'), glossary)
    // スマホで2〜4分。数えるのはタグを除いた文字
    let length = 0
    let inTag = false
    for (const c of article.html) {
      if (c === '<') inTag = true
      else if (c === '>') inTag = false
      else if (!inTag) length += 1
    }
    assert.ok(length >= 800 && length <= 4200, `${slug} は ${length} 字です。目安は 1,500〜2,500 字です`)
  }
})
