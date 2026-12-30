import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lessonDescription, pageUrl, readHead, sitemap } from './meta.ts'

test('公開のアドレスは、フォルダの形にそろえる', () => {
  assert.equal(pageUrl('index.html'), 'https://p-ota-q.github.io/toggle-academy/')
  assert.equal(pageUrl('lessons/coding/index.html'), 'https://p-ota-q.github.io/toggle-academy/lessons/coding/')
})

test('レッスンの説明文は、題名とことばから作り、句点を重ねない', () => {
  assert.equal(lessonDescription('最後の1個のケーキ', ['競合状態']), '最後の1個のケーキ。競合状態を、コードを書かずに、スマホでさわって確かめる無料のレッスンです。')
  assert.equal(lessonDescription('扉を開けると、だれが来る？', []), '扉を開けると、だれが来る？コードを書かずに、スマホでさわって確かめる無料のレッスンです。')
})

test('題名と説明を読み、sitemap には見つからないときのページを入れない', () => {
  assert.deepEqual(readHead('<title>A &amp; B | Toggle Academy</title>'), { title: 'A & B | Toggle Academy', description: '' })
  const xml = sitemap(['index.html', 'lessons/a/index.html', 'assets/x.js'])
  assert.match(xml, /<loc>https:\/\/p-ota-q\.github\.io\/toggle-academy\/lessons\/a\/<\/loc>/)
  assert.doesNotMatch(xml, /assets/)
})
