import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ASKS, END, count, moments, stateAt, writes } from './race.ts'

test('あとに頼んだ「東京」の返事が、先に頼んだ「東」より先に届く', () => {
  const [east, tokyo] = ASKS
  assert.ok(east.at < tokyo.at, '「東」を先に頼む')
  assert.ok(tokyo.at + tokyo.takes < east.at + east.takes, '「東京」が先に届く')
  assert.ok(east.count > tokyo.count, '「東」のほうが候補が多い')
})

test('届いたら上書きする作りだと、入力欄は「東京」、一覧は「東」になる', () => {
  assert.deepEqual(writes('none'), ['東京', '東'])
  const end = stateAt('none', END)
  assert.equal(end.input, '東京')
  assert.equal(end.list, '東')
  // 途中では、一度だけ正しい「東京」の候補が出ている
  assert.equal(stateAt('none', 1.2).list, '東京')
})

test('出す前に待っても、一覧を空にしても、最後に書きかえるのは「東」のまま', () => {
  assert.deepEqual(writes('wait'), ['東京', '東'])
  assert.equal(stateAt('wait', END).list, '東')
  assert.deepEqual(writes('clear'), ['東京', '東'])
  assert.equal(stateAt('clear', END).list, '東')
  // 空にした瞬間は、一覧に何もない
  assert.equal(stateAt('clear', 1.8).list, null)
})

test('今の入力と同じか確かめると、遅れた「東」の返事は捨てられる', () => {
  const end = stateAt('check', END)
  assert.equal(end.list, '東京')
  assert.deepEqual(end.runs.map((r) => r.status), ['dropped', 'shown'])
  assert.deepEqual(writes('check'), ['東京'])
  // 届いた瞬間は、足した1行で止まっている
  assert.equal(stateAt('check', 1.8).runs[0].line, 'slot')
})

test('次の文字で前の検索を取り消すと、「東」の返事は待たない', () => {
  const at = stateAt('abort', 0.4)
  assert.equal(at.runs[0].status, 'cancelled')
  assert.equal(at.runs[0].end, 0.4)
  const end = stateAt('abort', END)
  assert.equal(end.list, '東京')
  assert.equal(end.runs[0].status, 'cancelled')
  assert.deepEqual(writes('abort'), ['東京'])
})

test('待っているあいだの帯は、今の時刻まで伸びる', () => {
  const s = stateAt('none', 0.6)
  assert.equal(s.runs[0].status, 'flying')
  assert.equal(s.runs[0].end, 0.6)
  assert.equal(s.runs[1].end, 0.6)
  assert.equal(stateAt('none', 0.2).runs[1].status, 'idle')
})

test('変わる時刻は、帯の長さの中に収まり、順に並ぶ', () => {
  for (const fix of ['none', 'wait', 'clear', 'check', 'abort'] as const) {
    const m = moments(fix)
    assert.deepEqual(m, [...m].sort((a, b) => a - b))
    assert.ok(m.every((t) => t >= 0 && t <= END))
  }
  assert.equal(count(1240), '1,240件')
})
