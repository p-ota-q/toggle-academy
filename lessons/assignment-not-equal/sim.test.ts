import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lineHtml, runAll, step, indents } from './sim.ts'
import { points, stampCard, total } from './programs.ts'

/** 画面に出す文字だけを取り出す(テストで比べるため。HTML として使うものではない) */
const text = (html: string) =>
  html
    .split('<')
    .map((part, i) => (i ? part.slice(part.indexOf('>') + 1) : part))
    .join('')
    .replaceAll('&quot;', '"')

test('画面に出すコードは、JavaScript として読める形になっている', () => {
  const lines = (p: typeof total) => p.map((l, i) => text(lineHtml(l.stmt, indents(p)[i]))).join('\n')
  assert.equal(lines(total), 'let total = 0\ntotal = total + 100\ntotal = total + 250')
  assert.equal(lines(stampCard(3, true)), 'let stamps = 3\nif (stamps = 10) {\n  プレゼントを渡す()\n}')
  assert.equal(lines(points()), 'let points = 120\nlet message = "ようこそ"\nif (points = 0) {\n  message = "ポイントがありません"\n}')
})

test('total = total + 100 は、右を計算してから、左の箱に入れ直す', () => {
  const env = new Map()
  step(total, 0, env)
  const { frames, stamp } = step(total, 1, env)
  assert.deepEqual(frames.map((f) => text(f.html)), ['total = 0 + 100', 'total = 100', 'total ← 100'])
  assert.deepEqual(frames[0].reads, ['total'])
  assert.deepEqual(frames.at(-1)?.write, { name: 'total', value: 100, old: 0 })
  assert.equal(stamp, 'total は 100')
  assert.equal(runAll(total).env.get('total'), 350)
})

test('=== は比べるだけで、箱を変えない', () => {
  const three = runAll(stampCard(3))
  assert.equal(three.env.get('stamps'), 3)
  assert.deepEqual(three.calls, [])
  const ten = runAll(stampCard(10))
  assert.deepEqual(ten.calls, ['プレゼントを渡す'])
  const compare = step(stampCard(3), 1, new Map([['stamps', 3]]))
  assert.deepEqual(compare.frames.map((f) => text(f.html)), ['if (3 === 10) {', 'if (false) {'])
  assert.ok(compare.frames.every((f) => !f.write))
})

test('if (stamps = 10) は、10 を入れてしまい、3個の人にもプレゼントを渡す', () => {
  const { env, calls, done } = runAll(stampCard(3, true))
  assert.equal(env.get('stamps'), 10)
  assert.deepEqual(calls, ['プレゼントを渡す'])
  const line = done.find((d) => d.at === 1)!.result
  assert.deepEqual(line.frames.map((f) => text(f.html)), ['if (stamps ← 10) {', 'if (10) {'])
  assert.deepEqual(line.frames[0].write, { name: 'stamps', value: 10, old: 3 })
})

test('if (points = 0) は、ポイントを 0 にし、メッセージは変わらない。=== に直すと 120 のまま', () => {
  const bug = runAll(points())
  assert.equal(bug.env.get('points'), 0)
  assert.equal(bug.env.get('message'), 'ようこそ')
  assert.ok(!bug.done.some((d) => d.at === 3), '4行目は動かない')
  const fixed = runAll(points(true))
  assert.equal(fixed.env.get('points'), 120)
  assert.equal(fixed.env.get('message'), 'ようこそ')
})
