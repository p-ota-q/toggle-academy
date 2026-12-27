import { test } from 'node:test'
import assert from 'node:assert/strict'
import { badges, bodyOf, change, fire, lineHtml, open, start } from './sim.ts'
import { memo, total } from './programs.ts'

/** 画面に出す文字だけを取り出す(テストで比べるため。HTML として使うものではない) */
const text = (html: string) =>
  html
    .split('<')
    .map((part, i) => (i ? part.slice(part.indexOf('>') + 1) : part))
    .join('')
    .replaceAll('&quot;', '"')
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&')

const MEMO = { メモ欄: '' }

test('画面に出すコードは、JavaScript として読める形になっている', () => {
  assert.equal(memo('pass').map((l) => text(lineHtml(l.code))).join('\n'), "const 保存したメモ = []\nfunction 保存() {\n  保存したメモ.push(メモ欄.value)\n}\nボタン.addEventListener('click', 保存)")
  assert.equal(text(lineHtml(memo('call')[4].code, '保存()', 'call')), "ボタン.addEventListener('click', 保存())")
  assert.equal(total().map((l) => l.code).join('\n'), "function 計算() {\n  合計.textContent = 個数.value * 300\n}\n個数.addEventListener('input', 計算)\n計算()")
})

test('ページを開くと、上の行から1回だけ動いて終わる。関数の中の行は動かない', () => {
  const lines = memo('none')
  const s = start(lines, MEMO)
  const beats = open(lines, s)
  assert.deepEqual(s.ran, [[1], [1], [], []])
  assert.equal(s.ended, true)
  assert.equal(beats.at(-1)?.note, 'ended')
  assert.deepEqual(bodyOf(lines, '保存'), [2])
})

test('登録していなければ、名前が同じでも、押しても何も呼ばれない', () => {
  const lines = memo('none')
  const s = start(lines, MEMO)
  open(lines, s)
  change(s, 'メモ欄', '牛乳を買う')
  const beats = fire(lines, s, 'ボタン', 'click', 3)
  assert.deepEqual(beats.map((b) => b.note), ['no-listener'])
  assert.equal(beats[0].event?.found, null)
  assert.deepEqual(s.arrays['保存したメモ'], [])
  assert.deepEqual(s.ran[2], [])
})

test('保存 を渡して登録すると、押したときに呼ばれる。押すたびに呼ばれる', () => {
  const lines = memo('pass')
  const s = start(lines, MEMO)
  const opened = open(lines, s)
  assert.deepEqual(s.listeners, [{ target: 'ボタン', type: 'click', fn: '保存' }])
  assert.ok(opened.some((b) => b.note === 'registered'))
  assert.deepEqual(s.ran[2], [], '開いたときには、保存 の中は動かない')
  change(s, 'メモ欄', '牛乳を買う')
  const pressed = fire(lines, s, 'ボタン', 'click', 3)
  assert.equal(pressed[0].event?.found, '保存')
  assert.deepEqual(s.arrays['保存したメモ'], ['牛乳を買う'])
  fire(lines, s, 'ボタン', 'click', 3)
  assert.deepEqual(s.arrays['保存したメモ'], ['牛乳を買う', '牛乳を買う'])
  assert.deepEqual(badges(s.ran[2]), [[3, 2]])
})

test('保存() と書くと、開いたときにその場で呼び、まだ空のメモを保存する。登録はされず、押しても何も起きない', () => {
  const lines = memo('call')
  const s = start(lines, MEMO)
  const beats = open(lines, s)
  assert.deepEqual(s.arrays['保存したメモ'], [''])
  assert.deepEqual(s.ran[2], [1])
  assert.deepEqual(s.listeners, [])
  const gave = beats.find((b) => b.note === 'gave-undefined')
  assert.equal(text(gave?.code ?? ''), "ボタン.addEventListener('click', undefined)")
  change(s, 'メモ欄', '牛乳を買う')
  const pressed = fire(lines, s, 'ボタン', 'click', 3)
  assert.deepEqual(pressed.map((b) => b.note), ['no-listener'])
  assert.deepEqual(s.arrays['保存したメモ'], [''])
})

test('計算() と input の登録があると、開いたときと、個数を変えたときの両方で合計が書きかわる', () => {
  const lines = total()
  const s = start(lines, { 個数: '1' })
  open(lines, s)
  assert.equal(s.outs['合計'], '300')
  assert.deepEqual(s.ran[1], [1])
  change(s, '個数', '2')
  fire(lines, s, '個数', 'input', 2)
  assert.equal(s.outs['合計'], '600')
  assert.deepEqual(badges(s.ran[1]), [[1, 1], [2, 1]])
})

test('拍の状態は、そのときの写しで、あとから変わらない', () => {
  const lines = memo('pass')
  const s = start(lines, MEMO)
  const beats = open(lines, s)
  change(s, 'メモ欄', '牛乳を買う')
  fire(lines, s, 'ボタン', 'click', 3)
  assert.deepEqual(beats[0].state.arrays['保存したメモ'], [])
})
