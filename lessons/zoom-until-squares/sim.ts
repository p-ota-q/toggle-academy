// 架空の猫の写真を、画素(ピクセル)の並びとして作る。画面に描く部分(main.ts)から切り離して、テストできるようにする。
// 写真は、形と色で描いた猫の絵を、縦横に区切った1マスずつ「そのマスの中の色の平均」にしたもの。
// カメラが1つの画素に届いた光をまとめて1色にするのと、同じ考え方で作っている

export type RGB = [number, number, number]

/** 撮り直した写真(縦横2倍)と、ふだんの写真の大きさ */
export const BIG = { w: 640, h: 480 }
export const PHOTO = { w: 320, h: 240 }

/* ---------- 猫の絵(写真に撮る前の、本物の景色) ----------
 * 座標は 横 0〜4、縦 0〜3。どれだけ細かく見ても、なめらかな形になっている */

const mix = (a: RGB, b: RGB, t: number): RGB => {
  const k = Math.min(1, Math.max(0, t))
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k]
/** 点 (px, py) から、線分 (ax, ay)-(bx, by) までの距離 */
function toSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax
  const dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
}
/** 三角形の中か */
function inTriangle(px: number, py: number, t: number[]) {
  const [ax, ay, bx, by, cx, cy] = t
  const s1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax)
  const s2 = (cx - bx) * (py - by) - (cy - by) * (px - bx)
  const s3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx)
  return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)
}
/** 写真らしさのための、細かなざらつき。同じ場所なら、いつも同じ値 */
function grain(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n) - 0.5
}

const HEAD = { x: 2, y: 1.72, rx: 1.02, ry: 0.86 }
/** 左の目(写真で見て左)。大きくするときは、ここに寄る */
export const EYE = { x: 1.6, y: 1.55, rx: 0.21, ry: 0.16 }
const EYES = [EYE, { ...EYE, x: 2.4 }]
const EARS = [
  [1.08, 1.32, 1.32, 0.5, 1.78, 1.0],
  [2.92, 1.32, 2.68, 0.5, 2.22, 1.0],
]
const INNER_EARS = [
  [1.22, 1.2, 1.36, 0.7, 1.64, 1.02],
  [2.78, 1.2, 2.64, 0.7, 2.36, 1.02],
]
const FUR: RGB = [214, 134, 60]
const FUR_DARK: RGB = [160, 88, 34]
const MUZZLE: RGB = [246, 222, 190]

/** 景色の (x, y) の色 */
export function scenery(x: number, y: number): RGB {
  // 背景は、明るい壁と、下のほうのソファー
  let c: RGB = y > 2.55 ? mix([86, 128, 140], [60, 96, 108], (y - 2.55) / 0.45) : mix([236, 224, 204], [206, 186, 158], y / 2.55)
  const g = grain(x, y)
  // ひげ(顔の外にもはみ出す)
  const whisker = (side: number) => {
    for (let k = 0; k < 3; k++) if (toSegment(x, y, 2 + side * 0.28, 2.0 + k * 0.05, 2 + side * 1.25, 1.86 + k * 0.15) < 0.011) return true
    return false
  }
  const nearWhiskers = y > 1.82 && y < 2.22 && Math.abs(x - 2) > 0.25 && Math.abs(x - 2) < 1.3
  const dx = (x - HEAD.x) / HEAD.rx
  const dy = (y - HEAD.y) / HEAD.ry
  const head = dx * dx + dy * dy
  const ear = EARS.some((t) => inTriangle(x, y, t))
  if (head <= 1 || ear) {
    // 毛の色。額のしま模様と、ほおのしま模様
    let fur = FUR
    const ax = Math.abs(x - 2)
    if (y < 1.42 && y > 0.98 && ax < 0.42 && Math.sin((x - 2) * 22) > 0.55) fur = FUR_DARK
    if (ax > 0.62 && head <= 1 && Math.sin(y * 24 + ax * 3) > 0.7) fur = FUR_DARK
    // 口のまわりは白っぽい
    const m = Math.hypot((x - 2) / 0.5, (y - 2.06) / 0.32)
    if (m < 1) fur = mix(MUZZLE, fur, m * m)
    if (INNER_EARS.some((t) => inTriangle(x, y, t))) fur = [226, 160, 150]
    // 丸みの影
    c = shade(fur, 1.06 - 0.22 * Math.min(1, head))
    // 目
    for (const e of EYES) {
      if (Math.abs(x - e.x) > e.rx || Math.abs(y - e.y) > e.ry) continue
      const ex = (x - e.x) / e.rx
      const ey = (y - e.y) / e.ry
      const r = ex * ex + ey * ey
      if (r <= 1) {
        c = mix([206, 214, 84], [96, 128, 40], r)
        if (r > 0.82) c = [58, 52, 30]
        if (Math.hypot((x - e.x) / 0.055, (y - e.y) / 0.15) < 1) c = [18, 16, 14]
        if (Math.hypot(x - (e.x + 0.07), y - (e.y - 0.055)) < 0.034) c = [252, 252, 246]
      }
    }
    // 鼻と口
    if (Math.abs(x - 2) < 0.12 && y > 1.86 && y < 2.14) {
        if (inTriangle(x, y, [1.9, 1.88, 2.1, 1.88, 2, 1.99])) c = [214, 124, 126]
      if (toSegment(x, y, 2, 1.99, 2, 2.06) < 0.012 || toSegment(x, y, 2, 2.06, 1.9, 2.12) < 0.012 || toSegment(x, y, 2, 2.06, 2.1, 2.12) < 0.012)
        c = [92, 58, 42]
    }
  }
  if (nearWhiskers && (whisker(-1) || whisker(1))) c = mix(c, [250, 246, 238], 0.85)
  return [c[0] + g * 16, c[1] + g * 16, c[2] + g * 16]
}

/* ---------- 写真に撮る(画素に分ける) ---------- */

export interface Area {
  x: number
  y: number
  w: number
  h: number
}
/** 横 w × 縦 h の画素で撮る。1つの画素は、そのマスの中を n × n か所見た色の平均になる。
 *  area を渡すと、その範囲の画素だけを撮る(縦横2倍の写真は、目のまわりだけ使うので) */
export function capture(w: number, h: number, n = 2, area: Area = { x: 0, y: 0, w, h }): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(area.w * area.h * 4)
  const sx = 4 / w
  const sy = 3 / h
  for (let j = 0; j < area.h; j++)
    for (let i = 0; i < area.w; i++) {
      let r = 0
      let g = 0
      let b = 0
      for (let a = 0; a < n; a++)
        for (let c = 0; c < n; c++) {
          const [cr, cg, cb] = scenery((area.x + i + (a + 0.5) / n) * sx, (area.y + j + (c + 0.5) / n) * sy)
          r += cr
          g += cg
          b += cb
        }
      const k = (j * area.w + i) * 4
      out[k] = r / (n * n)
      out[k + 1] = g / (n * n)
      out[k + 2] = b / (n * n)
      out[k + 3] = 255
    }
  return out
}

/** 写真の目の位置(画素の座標) */
export const eyeAt = (w: number, h: number) => ({ x: (EYE.x / 4) * w, y: (EYE.y / 3) * h })

/** 目の光(白い点)のあたりで、いちばん明るい画素。大きくしたときに枠で囲む1つ */
export function brightestNear(img: Uint8ClampedArray, w: number, h: number) {
  const e = eyeAt(w, h)
  let best = { x: 0, y: 0, light: -1 }
  for (let y = Math.floor(e.y - h / 30); y <= e.y; y++)
    for (let x = Math.floor(e.x); x <= e.x + w / 40; x++) {
      const k = (y * w + x) * 4
      const light = img[k] + img[k + 1] + img[k + 2]
      if (light > best.light) best = { x, y, light }
    }
  return { x: best.x, y: best.y }
}

/** 縦横2倍で撮った写真(横 w × 縦 h の一部)で、ふだんの写真の画素1つの場所に入った 2 × 2 の4つの色が、いちばん違う場所。
 *  ふちを除いた、ふだんの写真の画素の座標(その一部の左上から)で返す。4つが同じ色だと、4つに分かれたことが見えないため */
export function busiest(big: Uint8ClampedArray, w: number, h: number) {
  let best = { x: 0, y: 0, spread: -1 }
  for (let j = 1; j < h / 2 - 1; j++)
    for (let i = 1; i < w / 2 - 1; i++) {
      const lights = [0, 1, 2, 3].map((n) => {
        const k = ((2 * j + (n >> 1)) * w + 2 * i + (n & 1)) * 4
        return big[k] + big[k + 1] + big[k + 2]
      })
      const spread = Math.max(...lights) - Math.min(...lights)
      if (spread > best.spread) best = { x: i, y: j, spread }
    }
  return { x: best.x, y: best.y }
}

/* ---------- 大きくして見る ---------- */

export interface View {
  x: number
  y: number
  w: number
  h: number
}
/** 倍率 zoom で見るときの、写真の中の範囲。focus(画素の座標)が、枠の中の同じ場所にとどまるように大きくする。
 *  指で広げるときと同じで、寄りたいところが逃げていかない */
export function viewAt(zoom: number, focus: { x: number; y: number }, size = PHOTO): View {
  const z = Math.max(1, zoom)
  const w = size.w / z
  const h = size.h / z
  return { x: focus.x * (1 - 1 / z), y: focus.y * (1 - 1 / z), w, h }
}

/** 倍率を、始めから終わりまで、比で同じ速さに変える(1→2 と 8→16 が同じ長さ) */
export const zoomBetween = (from: number, to: number, t: number) => from * (to / from) ** Math.min(1, Math.max(0, t))

/** なめらかに始まり、なめらかに止まる */
export const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

/* ---------- 数 ---------- */

export const count = (w: number, h: number) => w * h
/** 色を記録する量(縮める前)。1つの画素に、赤、緑、青を 1 バイトずつ */
export const rawBytes = (w: number, h: number) => w * h * 3
/** 約 何 KB か。10 KB の位で丸める */
export const aboutKB = (bytes: number) => Math.round(bytes / 10000) * 10
export const comma = (n: number) => n.toLocaleString('ja-JP')

export interface Use {
  key: string
  label: string
  /** 使う場所の名前 */
  place: string
  /** 使う場所で、横に並ぶ点の数 */
  dots: number
  /** 点の数の言い方(「約 2,500」など) */
  dotsText: string
}
/** A4 の横 210mm を、1インチ(25.4mm)に 300 点で印刷するときの点の数 */
export const A4_DOTS = Math.round((210 / 25.4) * 300)
export const USES: Use[] = [
  { key: 'message', label: 'メッセージに小さく(横 240 点)', place: 'メッセージの小さな写真', dots: 240, dotsText: '240' },
  { key: 'phone', label: 'スマホの画面いっぱい(横 1,080 点)', place: 'スマホの画面', dots: 1080, dotsText: '1,080' },
  { key: 'flyer', label: 'A4 のチラシいっぱい(横 約 2,500 点)', place: 'A4 のチラシ', dots: A4_DOTS, dotsText: `約 ${comma(Math.round(A4_DOTS / 100) * 100)}` },
]
/** 写真の画素1つが、使う場所の点いくつ分に広がるか */
export const spread = (use: Use, photoWidth = PHOTO.w) => use.dots / photoWidth
/** 四角が目立たずに使えるか。画素1つが、点1つより大きく広がらなければ足りる */
export const enough = (use: Use, photoWidth = PHOTO.w) => spread(use, photoWidth) <= 1
/** 「約 3.4」のように、小数1桁で言う */
export const aboutOne = (n: number) => (Number.isInteger(n) ? String(n) : `約 ${n.toFixed(1)}`)
