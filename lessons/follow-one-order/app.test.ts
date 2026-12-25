import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FILES, FIRST, SECOND, file, fromTop, key, linesOn, longest, ordersWith, roads, run, totalLines, type Input } from './app.ts'

// 画面に出すコードと同じ計算を、ふつうの JavaScript で書いたもの。run() の答えと比べる
function 値段(i: Input) {
  const 個数 = Number(i.個数)
  let 合計 = 480 * 個数
  if (個数 >= 5) 合計 -= 200
  if (i.受け取り === '配達') 合計 += { 近く: 300, 少し先: 500, 遠く: 800 }[i.住所 as '近く']
  if (i.クーポン !== '') 合計 -= 100
  return 合計
}
const codeAt = (k: string) => {
  const [name, line] = k.split(':')
  return FILES.find((f) => f.name === name)!.lines[Number(line)].code
}

test('1本目の注文は 960 円で DB に入り、返事は文字になる', () => {
  const r = run(FIRST)
  const row = Object.fromEntries(r.row!)
  assert.equal(row.合計, 960)
  assert.equal(row.個数, 2)
  assert.equal(typeof row.個数, 'number')
  assert.equal(row.受付, '12:05')
  assert.equal(r.reply, '注文番号 1024 で受け付けました')
})

test('どの注文でも、合計はふつうの JavaScript の計算と同じ', () => {
  for (const i of ordersWith({})) {
    const r = run(i)
    if (i.個数 === '') {
      assert.equal(r.row, null)
      assert.equal(r.reply, '個数を入れてください')
      continue
    }
    const row = Object.fromEntries(r.row!)
    assert.equal(row.合計, 値段(i), JSON.stringify(i))
    assert.equal(row.確認 !== undefined, 値段(i) >= 5000)
  }
})

test('通る行は、コードの中で本当にその仕事をする行', () => {
  const visited = linesOn(roads(ordersWith({})))
  for (const k of visited) assert.notEqual(codeAt(k).trim(), '}', `${k} は閉じかっこだけの行`)
  // 1本目は、まとめ割、配達、クーポン、5000 円以上の行を通らない
  const first = linesOn([run(FIRST).visits])
  for (const skipped of ['値段.js:4', '値段.js:7', '値段.js:10', '保存.js:3', '注文.js:2']) assert.ok(!first.has(skipped), skipped)
  assert.ok(![...first].some((k) => k.startsWith('配達.js') || k.startsWith('お知らせ.js') || k.startsWith('管理画面.js')))
  // 呼んだ先の最初の行は、その関数の書き出し
  assert.match(codeAt('値段.js:1'), /^function 値段を計算/)
  assert.match(codeAt('保存.js:0'), /^function 保存/)
  assert.match(codeAt('注文.js:0'), /^function 注文を送る/)
  assert.match(codeAt('画面.js:5'), /注文ボタン\.押されたら/)
})

test('値が全部決まると道は1本、決まっていないと分かれる', () => {
  assert.equal(roads(ordersWith(FIRST)).length, 1)
  assert.equal(roads(ordersWith({ 個数: '2' })).length, 8)
  assert.equal(roads(ordersWith({})).length, 25)
  assert.ok(linesOn(roads(ordersWith({}))).size > linesOn(roads(ordersWith(FIRST))).size)
})

test('立ち止まる所: 形が変わる所と、変わらない所', () => {
  const { stops } = run(FIRST)
  assert.deepEqual(stops.map((s) => s.changed), [true, false, true, false, true, true, false, true])
  assert.deepEqual(stops.map((s) => s.after.name), ['入力', '入力', '注文', '注文', '注文', '行', '行', '返事'])
  // 変わらない所では、本当に中身が同じ。変わる所では、本当に違う
  for (const s of stops.slice(1)) assert.equal(JSON.stringify(s.before) === JSON.stringify(s.after), !s.changed, s.file)
  // 画面から来た個数は文字、注文.js で数になる
  const fieldOf = (i: number, name: string) => (stops[i].after.shape.kind === 'fields' ? Object.fromEntries(stops[i].after.shape.fields)[name] : undefined)
  assert.equal(fieldOf(0, '個数'), '2')
  assert.equal(fieldOf(2, '個数'), 2)
  assert.equal(fieldOf(3, '合計'), undefined)
  assert.equal(fieldOf(4, '合計'), 960)
  // upto は、だんだん増える
  for (let i = 1; i < stops.length; i++) assert.ok(stops[i].upto > stops[i - 1].upto)
})

test('2本目は、値段.js の「5個以上か」で分かれ、新しく読む行は1行', () => {
  const one = linesOn([run(FIRST).visits])
  const two = run(SECOND).visits.map(key)
  const firstNew = two.findIndex((k) => !one.has(k))
  assert.equal(two[firstNew - 1], '値段.js:3')
  assert.deepEqual([...new Set(two.filter((k) => !one.has(k)))], ['値段.js:4'])
  assert.equal(Object.fromEntries(run(SECOND).row!).合計, 2680)
})

test('一覧の上から3つ読んでも、注文ボタンの行には着かない。いちばん長いのは管理画面', () => {
  const top = fromTop(3).map(key)
  assert.ok(!top.some((k) => k.startsWith('画面.js')))
  assert.equal(longest().name, '管理画面.js')
  assert.equal(totalLines, FILES.reduce((s, f) => s + f.lines.length, 0))
  assert.equal(file('画面.js').lines.length, 20)
})
