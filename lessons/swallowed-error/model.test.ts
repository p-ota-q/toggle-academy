import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ERROR_SCREEN, lines, logOnly, plain, run, swallowed, tellBoth, whoKnows } from './model.ts'

const types = (program: Parameters<typeof run>[0], dbUp: boolean) => run(program, dbUp).events.map((e) => e.type)

test('DB が動いていれば、どのコードも保存して「保存しました」と出す', () => {
  for (const program of [plain, swallowed, logOnly, tellBoth]) {
    const out = run(program, true)
    assert.equal(out.saved, true)
    assert.equal(out.screen, '保存しました')
    assert.deepEqual(out.log, [])
  }
})

test('受け止めないと、下の行はとばされ、土台まで届く。使う人も記録を読む人も気づける', () => {
  const out = run(plain, false)
  assert.deepEqual(types(plain, false), ['run', 'fail', 'outer'])
  assert.deepEqual(out.events.at(-1), { type: 'outer', skipped: [1] })
  assert.equal(out.screen, ERROR_SCREEN)
  assert.equal(out.saved, false)
  assert.deepEqual(whoKnows(out), { user: true, reader: true })
})

test('catch の中が空だと、知らせは消え、次の行へ進んで「保存しました」と出る。だれも気づけない', () => {
  const out = run(swallowed, false)
  assert.deepEqual(types(swallowed, false), ['run', 'fail', 'catch', 'drop', 'show'])
  assert.equal(out.screen, '保存しました')
  assert.equal(out.saved, false)
  assert.deepEqual(out.log, [])
  assert.deepEqual(whoKnows(out), { user: false, reader: false })
  // 「保存しました」は catch のあとの行
  const show = out.events.find((e) => e.type === 'show')
  assert.equal(lines(swallowed)[show && 'line' in show ? show.line : -1].text, 'show("保存しました")')
})

test('記録に書くだけでは、使う人は「保存しました」を見る', () => {
  const out = run(logOnly, false)
  assert.deepEqual(types(logOnly, false), ['run', 'fail', 'catch', 'log', 'show'])
  assert.equal(out.screen, '保存しました')
  assert.deepEqual(whoKnows(out), { user: false, reader: true })
})

test('記録に書き、伝えて、return で終わると、両方が気づける。「保存しました」の行はとばす', () => {
  const out = run(tellBoth, false)
  assert.deepEqual(types(tellBoth, false), ['run', 'fail', 'catch', 'log', 'show', 'return'])
  assert.equal(out.screen, '保存できません')
  assert.deepEqual(whoKnows(out), { user: true, reader: true })
  const ret = out.events.at(-1)
  assert.ok(ret?.type === 'return')
  assert.deepEqual(ret.skipped.map((i) => lines(tellBoth)[i].text), ['show("保存しました")'])
})

test('行の並びと字下げ', () => {
  assert.deepEqual(lines(swallowed).map((l) => '  '.repeat(l.depth) + l.text), [
    'try {',
    '  db.save(memo)',
    '} catch (error) {',
    '}',
    'show("保存しました")',
  ])
  // 動く行と catch には、どれも「?」の説明がある
  for (const program of [plain, swallowed, logOnly, tellBoth])
    for (const l of lines(program)) if (l.part !== 'close') assert.ok(l.explain, l.text)
})
