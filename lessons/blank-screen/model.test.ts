import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clock, FIRST, FIXED, phaseAt, REPLIES, replyLabel, screenAt } from './model.ts'

test('作った人の手元では、すぐに注文が届き、真っ白な時間はほとんどない', () => {
  const dev = REPLIES.dev
  assert.ok(dev.at < 0.1)
  assert.equal(screenAt(dev, 0.05, FIRST), 'rows')
  assert.equal(replyLabel(dev, 0.05), '注文3件')
})

test('最初のコードでは、開いて3秒後の3人の画面が、どれも同じ真っ白になる', () => {
  const screens = (['slow', 'zero', 'fail'] as const).map((who) => screenAt(REPLIES[who], 3, FIRST))
  assert.deepEqual(screens, ['blank', 'blank', 'blank'])
  // 裏で起きていることは、3人とも違う
  const phases = (['slow', 'zero', 'fail'] as const).map((who) => phaseAt(REPLIES[who], 3))
  assert.deepEqual(phases, ['waiting', 'empty', 'failed'])
})

test('電波が弱い人にも、待てば注文が届く。届いたら、どのコードでも行が並ぶ', () => {
  assert.equal(phaseAt(REPLIES.slow, 3), 'waiting')
  assert.equal(screenAt(REPLIES.slow, 4, FIRST), 'rows')
  assert.equal(screenAt(REPLIES.slow, 4, FIXED), 'rows')
})

test('届く前に0件の表示を出すと、注文がある人にも「ありません」と出る', () => {
  const early = { ...FIXED, waiting: 'empty' as const }
  assert.equal(screenAt(REPLIES.slow, 1, early), 'empty')
  assert.equal(REPLIES.slow.items.length, 3)
})

test('失敗を0件として出すと、0件の人と失敗した人が同じ画面になる', () => {
  const merged = { ...FIXED, failed: 'empty' as const }
  assert.equal(screenAt(REPLIES.fail, 3, merged), screenAt(REPLIES.zero, 3, merged))
})

test('直したコードでは、開いて3秒後の3人の画面が、全部違う', () => {
  const screens = (['slow', 'zero', 'fail'] as const).map((who) => screenAt(REPLIES[who], 3, FIXED))
  assert.deepEqual(screens, ['loading', 'empty', 'error'])
})

test('札と時計の文字', () => {
  assert.equal(replyLabel(REPLIES.slow, 1), 'まだ届かない')
  assert.equal(replyLabel(REPLIES.zero, 1), '注文0件')
  assert.equal(replyLabel(REPLIES.fail, 1), '失敗')
  assert.equal(clock(0.03), '0.03秒')
  assert.equal(clock(3), '3.0秒')
  assert.equal(clock(0), '0.0秒')
})
