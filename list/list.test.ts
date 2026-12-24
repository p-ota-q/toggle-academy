import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parse } from '../map/parse.ts'
import { createSearch, nameIn } from '../map/search.ts'
import { createTerms, createTermTable, keyOf } from '../map/terms.ts'
import { decode, encode, headOf, HEADS } from './state.ts'

const root = resolve(import.meta.dirname, '..')
const { map, details } = parse(root)
const { lessons, terms } = map
const index = createTerms(terms, lessons)
const search = createSearch(map, index)
search.use(details)
const first = (q: string) => {
  const [hit] = search.terms(q)
  return hit?.exact ? terms[hit.index].name : undefined
}

test('どのレッスンにも、見出し語がある', () => {
  const bare = lessons.filter((l) => l.terms[0].length + l.terms[1].length === 0).map((l) => l.id)
  assert.deepEqual(bare, [], '題材だけでは、名前で探せません。docs/lesson-list の項目に「見出し語」を書いてください')
})

test('漢字が入る見出し語には、読みがある', () => {
  const missing = terms.filter((t) => /[^ぁ-ゖーa-z0-9\s!-/:-@[-`{-~・–-]/.test(t.kana)).map((t) => `${t.name}(${t.kana})`)
  assert.deepEqual(missing, [], 'docs/terms.md の表に、読みを足してください')
  assert.ok(terms.every((t) => HEADS.includes(headOf(t.kana)) && headOf(t.kana) !== 'ほか' || !/[ぁ-んa-z0-9]/.test(t.kana[0])))
})

test('見出し語の表に、使っていないことばや、同じことばの重なりがない', () => {
  const table = createTermTable(readFileSync(resolve(root, 'docs/terms.md'), 'utf8'))
  table.indexes(terms.map((t) => t.name))
  assert.deepEqual(table.unused(), [])
  const names = new Map<string, string>()
  for (const { name } of terms) {
    const same = names.get(keyOf(name))
    assert.equal(same, undefined, `「${same}」と「${name}」は、書き方が違うだけです。docs/terms.md で、片方をもう片方の「ほかの言い方」にしてください`)
    names.set(keyOf(name), name)
  }
})

test('名前、別名、英語、略語、読みのどれからでも、同じことばに着く', () => {
  const cases: [string, string[]][] = [
    ['クリーンアーキテクチャ', ['クリーンアーキテクチャ', 'Clean Architecture', 'くりーんあーきてくちゃ', 'クリーンアーキテクチャについて勉強したい', 'クリーンアーキテクチャとは？']],
    ['JWT', ['JWT', 'jwt', 'ＪＷＴ', 'JSON Web Token', 'JWT の仕組み']],
    ['Kubernetes', ['Kubernetes', 'k8s', 'クーバネティス', 'K8S入門']],
    ['認可', ['認可', 'にんか', 'authorization']],
    ['冪等', ['冪等', 'べきとう', '冪等性', 'idempotency']],
    ['多要素認証', ['2段階認証', 'MFA', '二要素認証']],
    ['SQL インジェクション', ['SQLインジェクション', 'sql injection']],
    ['プログラミング言語', ['Java', 'PHP', 'C#']],
    ['N+1 問題', ['N+1']],
  ]
  for (const [name, queries] of cases) for (const q of queries) assert.equal(first(q), name, `「${q}」`)
  assert.equal(nameIn('SQL を学びたいです'), 'SQL')
  assert.equal(first('ぴょぴょぴょ'), undefined)
  assert.equal(first('の'), undefined)
})

test('名前で探すと、そのことばのレッスンが、読む順で先に出る', () => {
  for (const q of ['クリーンアーキテクチャ', 'JWT', 'k8s', 'Docker', '認証', 'SQL']) {
    const [t] = search.terms(q)
    const { steps } = index.path(t.index)
    assert.ok(steps.length > 1, `${q} のレッスンが少なすぎます`)
    assert.deepEqual(search.find(q).slice(0, steps.length).map((h) => h.index), steps, q)
  }
})

test('読む順では、先に見るものが必ず先に来て、もれも重なりもない', () => {
  terms.forEach((term, t) => {
    const { steps, first } = index.path(t)
    assert.deepEqual([...steps].sort((a, b) => a - b), [...new Set(index.all(t))].sort((a, b) => a - b), term.name)
    steps.forEach((i, n) => lessons[i].before.forEach((b) => assert.ok(steps.indexOf(b) < n, `${term.name}: ${lessons[b].id} は ${lessons[i].id} より先です`)))
    assert.ok(first.every((i) => !steps.includes(i)))
  })
})

test('かっこの中の「、」では切らない', () => {
  assert.ok(terms.every((t) => (t.name.match(/\(/g) ?? []).length === (t.name.match(/\)/g) ?? []).length))
})

test('URL から、同じ所へ戻れる', () => {
  for (const s of [{}, { term: 'C 言語' }, { q: 'C++ & N+1 #?=%' }, { by: 'lessons', place: 'S', level: 2, done: 'left' }, { route: 0 }] as const)
    assert.deepEqual(decode(encode(s)), s)
  assert.deepEqual(decode(`#q=${encodeURIComponent('C++ 入門')}`), { q: 'C++ 入門' }, '地図の側の書き方も読める')
  assert.deepEqual(decode('#level=9&done=x&route=a'), {})
  assert.equal(encode({ q: 'a b' }), '#q=a%20b')
})
