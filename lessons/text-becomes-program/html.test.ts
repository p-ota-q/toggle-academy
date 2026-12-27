import { test } from 'node:test'
import assert from 'node:assert/strict'
import { caption, mix, name, plain, read, render, scriptName, type Ch } from './html.ts'

const joined = (list: Ch[]) => list.map((c) => c.c).join('')
const LI = ['<li>', '</li>'] as const

test('名前をそのまま混ぜると、名前の中の <b> がタグとして読まれ、太字になる', () => {
  const html = mix(LI[0], name('<b>太郎</b>'), LI[1], false)
  assert.equal(joined(html), '<li><b>太郎</b></li>')
  const segs = read(html)
  assert.deepEqual(segs.map((s) => s.kind), ['tag', 'tag', 'text', 'tag', 'tag'])
  assert.deepEqual(segs.map(caption), ['1行の始め', '太字の始め', '文字', '太字の終わり', '1行の終わり'])
  // 太字のタグは、名前の欄に書かれた文字でできている
  assert.ok(segs[1].chars.every((c) => c.by === 'user'))
  const { out, ran } = render(segs)
  assert.deepEqual(out, [{ type: 'bold', children: [{ type: 'text', text: '太郎', program: false }] }])
  assert.equal(ran, false)
})

test('ブラウザが読むのは文字だけで、だれが書いたかで読み方は変わらない', () => {
  const mine = read(mix('', name('<li><b>太郎</b></li>'), '', false))
  const mixed = read(mix(LI[0], name('<b>太郎</b>'), LI[1], false))
  assert.deepEqual(mine.map(caption), mixed.map(caption))
})

test('<script> を混ぜると、中身はプログラムとして読まれ、画面には出ない', () => {
  const segs = read(mix(LI[0], scriptName(), LI[1], false))
  assert.deepEqual(segs.map(caption), ['1行の始め', 'プログラムの始め', '動かす', 'プログラムの終わり', '1行の終わり'])
  const { out, ran } = render(segs)
  assert.equal(ran, true)
  assert.equal(plain(out), '')
})

test('エスケープして混ぜると、< は文字参照になり、記号のまま画面に出る', () => {
  const html = mix(LI[0], name('<b>太郎</b>'), LI[1], true)
  assert.equal(joined(html), '<li>&lt;b&gt;太郎&lt;/b&gt;</li>')
  const segs = read(html)
  assert.deepEqual(segs.map(caption), ['1行の始め', '「<」の文字', '文字', '「>」の文字', '文字', '「<」の文字', '文字', '「>」の文字', '1行の終わり'])
  const { out, ran } = render(segs)
  assert.equal(plain(out), '<b>太郎</b>')
  assert.equal(ran, false)
})

test('エスケープした <script> は、プログラムとして動かず、記号のまま出る', () => {
  const { out, ran } = render(read(mix(LI[0], scriptName(), LI[1], true)))
  assert.equal(ran, false)
  assert.deepEqual(out.map((o) => o.type === 'text' && o.text), ['<script>', '命令', '</script>'])
})

test('< のあとに英字が来なければ、タグではなく文字', () => {
  const segs = read(mix(LI[0], name('3 < 5'), LI[1], false))
  assert.equal(plain(render(segs).out), '3 < 5')
})
