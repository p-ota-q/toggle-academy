import { test } from 'node:test'
import assert from 'node:assert/strict'
import { URL_TEXT, leaves, open, resolve } from './model.ts'
import { ROUTES, blank, describe, draw, side } from './art.ts'

/** 絵に出す文字だけを取り出す(テストで比べるため。HTML として使うものではない) */
const text = (html: string) =>
  html
    .split('<')
    .map((part, i) => (i ? part.slice(part.indexOf('>') + 1) : part))
    .join('')

const day = { pcAwake: true, published: false }
const night = { pcAwake: false, published: false }

test('localhost は、開いた機械自身を指す', () => {
  assert.equal(resolve('localhost', 'pc'), 'pc')
  assert.equal(resolve('localhost', 'phone'), 'phone')
  assert.equal(leaves('localhost'), false)
  assert.equal(URL_TEXT.localhost, 'localhost:3000')
})

test('PC で開けばページが出て、スマホで開くと断られる', () => {
  assert.equal(open('localhost', 'pc', day), 'page')
  assert.equal(open('localhost', 'phone', day), 'refused')
  // 公開していても、localhost のまま送れば、スマホは自分の中を探すだけ
  assert.equal(open('localhost', 'phone', { pcAwake: true, published: true }), 'refused')
})

test('トンネルは PC が起きているあいだだけ。公開用のサーバーは、PC を閉じても動く', () => {
  assert.equal(resolve('tunnel', 'phone'), 'pc')
  assert.equal(open('tunnel', 'phone', day), 'page')
  assert.equal(open('tunnel', 'phone', night), 'offline')
  assert.equal(open('public', 'phone', { pcAwake: true, published: true }), 'page')
  assert.equal(open('public', 'phone', { pcAwake: false, published: true }), 'page')
})

test('作り話のアドレスだけを使う', () => {
  for (const url of Object.values(URL_TEXT)) assert.ok(url.startsWith('localhost') || url.endsWith('.example.net') || url.endsWith('.example.com'), url)
})

test('localhost の輪は、その機械の枠の外へ出ない', () => {
  // 左の PC の枠は x 4〜172、右の機械の枠は x 188〜356
  const xs = (d: string) => [...d.matchAll(/-?\d+(\.\d+)?/g)].map((m) => Number(m[0])).filter((_, i) => i % 2 === 0)
  for (const x of xs(ROUTES.loopLeft)) assert.ok(x >= 4 && x <= 172, `左の輪 ${x}`)
  for (const x of xs(ROUTES.loopRight)) assert.ok(x >= 188 && x <= 356, `右の輪 ${x}`)
})

test('3000番の中は、頼みが届くまで描かない(先に答えを見せない)', () => {
  const before = text(draw({ ...blank(), right: side('友だちのスマホ') }))
  assert.ok(!before.includes('待つプログラムなし'))
  const after = text(draw({ ...blank(), right: side('友だちのスマホ', { slot: 'empty', page: 'refused', tag: 'localhost = このスマホ' }) }))
  assert.ok(after.includes('待つプログラムなし'))
  assert.ok(after.includes('接続が拒否されました'))
  assert.ok(after.includes('このスマホ'))
})

test('公開用のサーバーとスリープは、出したときだけ絵にある', () => {
  assert.ok(!text(draw(blank())).includes('公開用のサーバー'))
  assert.ok(text(draw({ ...blank(), server: 'app' })).includes('買い物メモが動いています'))
  assert.ok(!text(draw(blank())).includes('スリープ'))
  assert.ok(text(draw({ ...blank(), asleep: true })).includes('閉じてスリープ中'))
  assert.match(describe({ ...blank(), asleep: true }), /スリープ/)
})

test('読み上げでは、3000番を重ねて言わず、PC と「の」の間に空白を入れる', () => {
  for (const slot of ['dev', 'empty', 'stopped'] as const) {
    const said = describe({ ...blank(), left: side('あなたの PC', { slot }), right: side('友だちのスマホ', { slot }) })
    assert.equal(said.match(/3000番/g)?.length, 2, said)
    assert.ok(said.includes('PC の中の 3000番'), said)
    assert.ok(said.includes('スマホの中の 3000番'), said)
  }
})
