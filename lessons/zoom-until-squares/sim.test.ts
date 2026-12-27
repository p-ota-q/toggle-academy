import { test } from 'node:test'
import assert from 'node:assert/strict'
import { A4_DOTS, BIG, PHOTO, USES, aboutKB, brightestNear, busiest, capture, count, enough, eyeAt, rawBytes, scenery, spread, viewAt, zoomBetween } from './sim.ts'

test('写真は、横 320 × 縦 240 の画素。1つの画素には、色が1つだけ入る', () => {
  const img = capture(PHOTO.w, PHOTO.h)
  assert.equal(img.length, PHOTO.w * PHOTO.h * 4)
  assert.equal(count(PHOTO.w, PHOTO.h), 76800)
})

test('1つの画素は、そのマスの中の色の平均になる。猫のふちの画素は、猫と背景のあいだの色になる', () => {
  // 1画素だけ、マスの中を 4 × 4 か所見て撮る
  const [r, g, b] = capture(PHOTO.w, PHOTO.h, 4, { x: 10, y: 10, w: 1, h: 1 })
  let sum = [0, 0, 0]
  for (let a = 0; a < 4; a++)
    for (let c = 0; c < 4; c++) {
      const s = scenery((10 + (a + 0.5) / 4) * (4 / PHOTO.w), (10 + (c + 0.5) / 4) * (3 / PHOTO.h))
      sum = sum.map((v, i) => v + s[i])
    }
  assert.deepEqual([r, g, b], sum.map((v) => Math.round(v / 16)))
})

test('倍率を上げると、見える範囲は縦横とも倍率分の1になる。目の位置は枠の中で動かない', () => {
  const eye = eyeAt(PHOTO.w, PHOTO.h)
  for (const z of [1, 2, 4, 16]) {
    const v = viewAt(z, eye)
    assert.equal(v.w, PHOTO.w / z)
    assert.equal(v.h, PHOTO.h / z)
    // 目は、枠の左から同じ割合の場所にある
    assert.ok(Math.abs((eye.x - v.x) / v.w - eye.x / PHOTO.w) < 1e-9)
    assert.ok(v.x >= 0 && v.x + v.w <= PHOTO.w && v.y >= 0 && v.y + v.h <= PHOTO.h)
  }
  assert.deepEqual(viewAt(1, eye), { x: 0, y: 0, w: PHOTO.w, h: PHOTO.h })
})

test('倍率は、比で同じ速さに変わる', () => {
  assert.equal(zoomBetween(1, 16, 0), 1)
  assert.equal(zoomBetween(1, 16, 0.5), 4)
  assert.equal(zoomBetween(1, 16, 1), 16)
  assert.equal(zoomBetween(16, 1, 0.25), 8)
})

test('目の光のあたりで、いちばん明るい画素は、白に近い', () => {
  const img = capture(PHOTO.w, PHOTO.h)
  const { x, y } = brightestNear(img, PHOTO.w, PHOTO.h)
  const k = (y * PHOTO.w + x) * 4
  assert.ok(img[k] > 200 && img[k + 1] > 200 && img[k + 2] > 200)
})

test('縦横2倍で撮ると、画素の数も、色の記録の量も4倍になる', () => {
  assert.equal(count(640, 480) / count(320, 240), 4)
  assert.equal(rawBytes(640, 480) / rawBytes(320, 240), 4)
  assert.equal(aboutKB(rawBytes(320, 240)), 230)
  assert.equal(aboutKB(rawBytes(640, 480)), 920)
})

test('横 320 の写真で足りるのは、横 240 点のメッセージだけ。A4 は 300 点で約 2,500 点', () => {
  assert.equal(A4_DOTS, 2480)
  const by = Object.fromEntries(USES.map((u) => [u.key, u]))
  assert.equal(enough(by.message), true)
  assert.equal(enough(by.phone), false)
  assert.equal(enough(by.flyer), false)
  assert.equal(spread(by.phone).toFixed(1), '3.4')
  assert.equal(spread(by.flyer).toFixed(1), '7.8')
})

test('縦横2倍の写真で囲む場所は、4つの画素の色がはっきり違う(4つに分かれたことが見える)', () => {
  const small = capture(PHOTO.w, PHOTO.h)
  const spot = brightestNear(small, PHOTO.w, PHOTO.h)
  const area = { x: (spot.x - 6) * 2, y: (spot.y - 4) * 2, w: 24, h: 18 }
  const big = capture(BIG.w, BIG.h, 2, area)
  const at = busiest(big, area.w, area.h)
  assert.ok(at.x >= 1 && at.x <= 10 && at.y >= 1 && at.y <= 7)
  const lights = [0, 1, 2, 3].map((n) => {
    const k = ((2 * at.y + (n >> 1)) * area.w + 2 * at.x + (n & 1)) * 4
    return big[k] + big[k + 1] + big[k + 2]
  })
  assert.ok(Math.max(...lights) - Math.min(...lights) > 150)
})
