import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { flight } from './camera.ts'
import { layout, TILE_H, TILE_W } from './layout.ts'
import { parse } from './parse.ts'
import { createSearch, excerpt } from './search.ts'

const { map, details } = parse(resolve(import.meta.dirname, '..'))
const { places, lessons, routes, terms } = map
const world = layout(places, lessons)

test('一覧の項目が、もれなく地図に載る', () => {
  assert.equal(places.length, 18)
  assert.ok(lessons.length >= 1109)
  assert.equal(details.length, lessons.length)
  assert.ok(details.every((d) => d.why && d.can))
  assert.ok(routes.length > 0 && routes.every((r) => r.steps.length > 2))
  lessons.forEach((l, i) => assert.ok(world.tiles[i], `${l.id} の札がありません`))
})

test('札どうしが重ならず、自分の場所の中にある', () => {
  for (const place of places) {
    const region = world.regions.find((r) => r.key === place.key)!
    const mine = lessons.flatMap((l, i) => (l.place === place.key ? [{ id: l.id, ...world.tiles[i] }] : []))
    mine.forEach((a, n) => {
      assert.ok(a.x >= region.x - 1 && a.x + TILE_W <= region.x + region.w + 1 && a.y >= region.y && a.y + TILE_H <= region.y + region.h, `${a.id} が場所の外にあります`)
      for (const b of mine.slice(n + 1)) assert.ok(Math.abs(a.x - b.x) >= TILE_W || Math.abs(a.y - b.y) >= TILE_H, `${a.id} と ${b.id} が重なっています`)
    })
  }
})

test('場所どうしが重ならない', () => {
  world.regions.forEach((a, n) => {
    for (const b of world.regions.slice(n + 1))
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.key} と ${b.key} が重なっています`)
  })
})

test('項目が増えても減っても、並べられる', () => {
  for (const some of [lessons.filter((_, i) => i % 3), [...lessons, ...lessons.filter((_, i) => i % 2)]])
    assert.equal(layout(places, some).tiles.filter(Boolean).length, some.length)
})

test('先に見るレッスンをたどると、必ず終わる', () => {
  const visit = (i: number, path: number[]) => {
    assert.ok(!path.includes(i), `前提が輪になっています: ${[...path, i].map((n) => lessons[n].id).join(' → ')}`)
    lessons[i].before.forEach((b) => visit(b, [...path, i]))
  }
  lessons.forEach((_, i) => visit(i, []))
})

const search = createSearch(map)
search.use(details)
const top = (q: string, n = 8) => search.find(q).slice(0, n).map((h) => lessons[h.index].id)

test('言葉と困りごとで探せる', () => {
  assert.equal(top('localhost')[0], 'A05')
  assert.equal(top('サーバ')[0], 'A02', '長音の書き方が違っても見つかる')
  assert.ok(top('ファイアウォール').includes('C02'))
  const cases: [string, string[]][] = [
    ['注文が二重になった', ['S25', 'A01', 'C01', 'S38']],
    ['メールが2回届いた', ['S38']],
    ['csvを開いたら0が消えた', ['A37']],
    ['他人の注文が見えてしまう', ['X23']],
    ['請求が高すぎる', ['O54', 'O55', 'O56', 'O57']],
    ['最新版がどれか分からない', ['G24']],
  ]
  for (const [q, want] of cases) assert.ok(top(q).some((id) => want.includes(id)), `「${q}」→ ${top(q).join(' ')}`)
  assert.deepEqual(search.find('   '), [])
  assert.deepEqual(search.find('ぴょぴょぴょ'), [])
})

test('本文で見つかったときだけ、その文を見せる', () => {
  const i = lessons.findIndex((l) => l.id === 'A05')
  assert.equal(excerpt(details[i].why, 'localhost', lessons[i], terms), '')
  assert.match(excerpt(details[i].why, '外から届く', lessons[i], terms), /外から届く/)
})

test('カメラは、行き先にぴったり着く', () => {
  const from = { x: 100, y: 100, k: 0.2 }
  for (const to of [{ x: 2000, y: 2500, k: 2.6 }, { x: 100, y: 100, k: 1 }]) {
    const f = flight(from, to, 600)
    assert.deepEqual(f.at(1), to)
    const start = f.at(0)
    assert.ok(Math.abs(start.x - from.x) < 1 && Math.abs(start.k - from.k) < 0.001)
  }
})
