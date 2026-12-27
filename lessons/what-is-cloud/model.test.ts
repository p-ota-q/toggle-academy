import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ARRIVE_DAY, CELLS, DEFAULT_PLACE, MINE, MONTHLY, OPEN_DAY, billAfter, blackout, cell, opens, readyOnOpening, stillRenting, yen } from './model.ts'
import { blank, describe, draw } from './art.ts'

/** 絵に出す文字だけを取り出す(テストで比べるため。HTML として使うものではない) */
const text = (html: string) =>
  html
    .split('<')
    .map((part, i) => (i ? part.slice(part.indexOf('>') + 1) : part))
    .join('')

test('借りる1台は、建物の中の、もともと空いていた区切り', () => {
  assert.equal(CELLS.length, 36)
  assert.equal(CELLS[MINE], '.')
  assert.equal(cell(MINE, 'none'), 'free')
  assert.equal(cell(MINE, 'running'), 'mine')
  assert.equal(cell(MINE, 'returned'), 'free')
  assert.equal(cell(MINE, 'taken'), 'other')
  // ほかの人の分は、あなたが借りても返しても変わらない
  for (let i = 0; i < CELLS.length; i++) if (i !== MINE) assert.equal(cell(i, 'running'), cell(i, 'returned'))
})

test('買った機械は開店に間に合わず、借りれば間に合う', () => {
  assert.ok(ARRIVE_DAY > OPEN_DAY)
  assert.equal(readyOnOpening('buy'), false)
  assert.equal(readyOnOpening('borrow'), true)
})

test('最初から選ばれている地域は、国内ではない', () => {
  assert.notEqual(DEFAULT_PLACE, 'tokyo')
})

test('建物が止まると、借りた1台のページも開かない', () => {
  const b = { power: true, mine: 'running' as const }
  assert.equal(opens(b), true)
  assert.equal(opens(blackout(b)), false)
  assert.equal(opens({ power: true, mine: 'returned' }), false)
})

test('借りているあいだは、使われていなくても払い続け、返すと止まる', () => {
  assert.equal(billAfter('wait', 3), MONTHLY * 3)
  assert.equal(billAfter('close', 3), MONTHLY * 3)
  assert.equal(billAfter('return', 3), 0)
  assert.equal(stillRenting('close'), true)
  assert.equal(stillRenting('return'), false)
  assert.equal(yen(24000), '24,000円')
})

test('雲に隠れているあいだは、建物の名前も場所も出さない', () => {
  const hidden = text(draw({ ...blank(), covered: true }))
  assert.ok(!hidden.includes('データセンター'))
  const seen = text(draw({ ...blank(), place: 'abroad' }))
  assert.ok(seen.includes('クラウドの会社のデータセンター'))
  assert.ok(seen.includes('アメリカ東部'))
  assert.ok(seen.includes('海'))
  assert.ok(!text(draw(blank())).includes('海'))
})

test('停電の札は、停電しているときだけ出る', () => {
  assert.ok(!text(draw(blank())).includes('停電'))
  assert.ok(text(draw({ ...blank(), power: false })).includes('停電'))
  assert.match(describe({ ...blank(), power: false }), /停電/)
})
