import assert from 'node:assert/strict'
import { test } from 'node:test'
import { A, B, C, basic, fixes, shipping, shoppers, ticket, written } from './programs.ts'
import { deadLines, linesOf, trace, type Fields, type Program } from './run.ts'

// 画面のコードと同じものを、ふつうの JavaScript で書いたもの。計算の結果と比べる
function 書いたコード(会員: boolean, ゴールド: boolean) {
  let 割引
  if (会員) {
    割引 = '5%'
  } else if (ゴールド) {
    割引 = '20%'
  } else {
    割引 = 'なし'
  }
  return 割引
}
function 入れかえ(会員: boolean, ゴールド: boolean) {
  let 割引
  if (ゴールド) {
    割引 = '20%'
  } else if (会員) {
    割引 = '5%'
  } else {
    割引 = 'なし'
  }
  return 割引
}
function 分けた(会員: boolean, ゴールド: boolean) {
  let 割引
  if (会員) {
    割引 = '5%'
  }
  if (ゴールド) {
    割引 = '20%'
  } else {
    割引 = 'なし'
  }
  return 割引
}
function かつ(会員: boolean, ゴールド: boolean) {
  let 割引
  if (会員) {
    割引 = '5%'
  } else if (ゴールド && 会員) {
    割引 = '20%'
  } else {
    割引 = 'なし'
  }
  return 割引
}
function 送料(合計: number) {
  let 送料
  if (合計 >= 3000) {
    送料 = 300
  } else if (合計 >= 10000) {
    送料 = 0
  } else {
    送料 = 600
  }
  return 送料
}
function 料金(年齢: number) {
  let 料金
  if (年齢 < 6) {
    料金 = 0
  } else if (年齢 < 13) {
    料金 = 500
  } else if (年齢 >= 65) {
    料金 = 700
  } else {
    料金 = 1000
  }
  return 料金
}

const valueOf = (p: Program, f: Fields) => trace(p, f).value
const bodies = (p: Program) => linesOf(p).flatMap((l, i) => (l.kind === 'body' ? [i] : []))

test('画面に出すコードは、ふつうの JavaScript の書き方になっている', () => {
  assert.deepEqual(linesOf(written).map((l) => l.plain), ['if (会員) {', '  割引 = "5%"', '} else if (ゴールド) {', '  割引 = "20%"', '} else {', '  割引 = "なし"', '}'])
  assert.deepEqual(linesOf(fixes[1].program).map((l) => l.plain), ['if (会員) {', '  割引 = "5%"', '}', 'if (ゴールド) {', '  割引 = "20%"', '} else {', '  割引 = "なし"', '}'])
  assert.equal(linesOf(fixes[2].program)[2].plain, '} else if (ゴールド && 会員) {')
  assert.equal(linesOf(shipping.program)[0].plain, 'if (合計 >= 3000) {')
  assert.equal(linesOf(ticket.program)[0].plain, 'if (年齢 < 6) {')
})

test('計算の結果が、本物の JavaScript と同じ', () => {
  const real = [書いたコード, 入れかえ, 分けた, かつ]
  const programs = [written, ...fixes.map((f) => f.program)]
  for (const [i, p] of programs.entries())
    for (const s of shoppers) assert.equal(valueOf(p, s.fields), real[i](s.fields.会員 as boolean, s.fields.ゴールド as boolean), `${i} ${s.name}`)
  for (const f of shipping.samples) assert.equal(valueOf(shipping.program, f), `${送料(f.合計 as number).toLocaleString('ja-JP')}円`)
  for (const f of ticket.samples) assert.equal(valueOf(ticket.program, f), `${料金(f.年齢 as number).toLocaleString('ja-JP')}円`)
  assert.equal(valueOf(basic, A.fields), 'なし')
  assert.equal(valueOf(basic, B.fields), '5%')
})

test('ゴールド会員の Cさんは 5%。20% の行には、このお店のだれも来ない', () => {
  assert.equal(valueOf(written, C.fields), '5%')
  const { steps } = trace(written, C.fields)
  // 1つ目で決まり、残り(else if と else)は見ない
  assert.deepEqual(steps.filter((s) => s.type === 'test').length, 1)
  assert.deepEqual(steps.find((s) => s.type === 'skip'), { type: 'skip', lines: [2, 3, 4, 5] })
  assert.deepEqual(deadLines(written, shoppers.map((s) => s.fields)), [3])
  // ゴールドで会員でない人がいれば来るので、「会員でもある」ことが原因
  assert.deepEqual(deadLines(written, [{ 会員: false, ゴールド: true }]).includes(3), false)
})

test('直し方: 正しいのは入れかえだけ。ほかは、だれかの割引が決まりと違う', () => {
  const ok = fixes.map((f) => shoppers.every((s) => valueOf(f.program, s.fields) === s.expect))
  assert.deepEqual(ok, [true, false, false])
  assert.equal(valueOf(fixes[1].program, B.fields), 'なし')
  assert.equal(valueOf(fixes[2].program, C.fields), '5%')
})

test('送料には、だれも来ない行が1つ。入場料には、ない', () => {
  assert.deepEqual(deadLines(shipping.program, shipping.samples), [bodies(shipping.program)[1]])
  assert.deepEqual(deadLines(ticket.program, ticket.samples), [])
  // その行のつもりで書いた人を通すと、来る行には本当に来る
  for (const p of [shipping, ticket]) {
    const dead = deadLines(p.program, p.samples)
    bodies(p.program).forEach((line, k) => {
      const reached = trace(p.program, p.people[p.intended[k]].fields).entered.includes(line)
      assert.equal(reached, !dead.includes(line), `${p.title} ${line}`)
    })
  }
})
