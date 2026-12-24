// 地図を Canvas に描く。1100枚あまりの札は、場所ごとに1つの形にまとめて塗るので、動かしても軽い。
// 文字は、読める大きさになってから、見えている分だけ描く。
import type { View } from './camera.ts'
import { TILE_H, TILE_W, type Group, type World } from './layout.ts'
import type { Lesson } from './types.ts'

export const FONT = 'system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", "Yu Gothic UI", sans-serif'
const INK = '#16203c'
export const COLOR = { ready: '#ffd400', read: '#0b7a55', lit: '#ff5a36' }
/** 札の題名が読めるようになる拡大率 */
export const READABLE = 1.9

export interface Mark {
  /** 光らせる札。順番どおりにつなぐなら line を付ける */
  lit: Set<number>
  line?: number[]
  /** 今、下の欄で見ている札 */
  focus?: number
}
export interface Thread { from: { x: number; y: number }; to: number; color: string }
export interface Frame {
  view: View
  /** 画面の大きさと、地図のまん中が来る位置(CSS の px) */
  width: number; height: number; cx: number; cy: number; dpr: number
  read: Set<number>
  mark?: Mark
  /** 手に取っている間は、地図を暗くして、糸だけを見せる */
  threads?: Thread[]
  trip?: { x: number; y: number }
}

export function createPainter(canvas: HTMLCanvasElement, world: World, lessons: Lesson[]) {
  const ctx = canvas.getContext('2d', { alpha: false })!
  const paths = new Map<string, Path2D>()
  const pathOf = (d: string) => {
    let p = paths.get(d)
    if (!p) paths.set(d, (p = new Path2D(d)))
    return p
  }
  const regionTiles = new Map(world.regions.map((r) => {
    const p = new Path2D()
    lessons.forEach((l, i) => {
      if (l.place === r.key && !l.ready) p.roundRect(world.tiles[i].x, world.tiles[i].y, TILE_W, TILE_H, 4)
    })
    return [r.key, p]
  }))
  const readyTiles = lessons.flatMap((l, i) => (l.ready ? [i] : []))

  /* 札の中の題名。言葉の途中でなるべく切らずに折り返す */
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ja', { granularity: 'word' }) : undefined
  const NO_HEAD = /^[、。」』）)？?！!ーっゃゅょ…・々]/
  const wrapped = new Map<number, { size: number; lines: string[] }>()
  function wrap(text: string, width: number) {
    const units: string[] = []
    for (const s of segmenter ? [...segmenter.segment(text)].map((x) => x.segment) : [...text]) {
      if (units.length && (NO_HEAD.test(s) || /[「『（(]$/.test(units[units.length - 1]))) units[units.length - 1] += s
      else units.push(s)
    }
    const lines = ['']
    for (const u of units) {
      const last = lines.length - 1
      if (!lines[last] || ctx.measureText(lines[last] + u).width <= width) lines[last] += u
      else lines.push(u)
    }
    // 長い英語などは、文字で切る
    return lines.flatMap((line) => {
      const out = ['']
      for (const c of line) if (ctx.measureText(out[out.length - 1] + c).width > width) out.push(c)
      else out[out.length - 1] += c
      return out
    })
  }
  function title(i: number) {
    let t = wrapped.get(i)
    if (t) return t
    for (const size of [4.7, 4.2, 3.7, 3.2]) {
      ctx.font = `700 ${size * 10}px ${FONT}`
      const lines = wrap(lessons[i].title, (TILE_W - 5) * 10)
      t = { size, lines }
      if (lines.length * size * 1.22 <= TILE_H - 3) break
    }
    wrapped.set(i, t!)
    return t!
  }

  function groupName(g: Group, k: number) {
    const size = Math.min(17, Math.max(11, 9 * k))
    ctx.font = `700 ${size / k}px ${FONT}`
    const room = g.w + 4
    let name = g.name
    while (name.length > 2 && ctx.measureText(name).width > room) name = `${name.replace('…', '').slice(0, -1)}…`
    ctx.fillStyle = g.ink
    ctx.textAlign = g.label.center ? 'center' : 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(name, g.label.x, g.label.y + 8.5)
  }

  function paint(f: Frame) {
    const { view: { x, y, k }, width, height, cx, cy, dpr } = f
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
    }
    const left = x - cx / k
    const top = y - cy / k
    const right = left + width / k
    const bottom = top + height / k
    const sees = (r: { x: number; y: number; w: number; h: number }) => r.x < right && r.x + r.w > left && r.y < bottom && r.y + r.h > top
    const seesTile = (i: number) => sees({ ...world.tiles[i], w: TILE_W, h: TILE_H })

    ctx.setTransform(k * dpr, 0, 0, k * dpr, (cx - x * k) * dpr, (cy - y * k) * dpr)
    // 空から地下へ
    const sky = ctx.createLinearGradient(0, 0, 0, world.h)
    sky.addColorStop(0, '#d9efff')
    sky.addColorStop(0.5, '#9cc4e4')
    sky.addColorStop(1, '#232a4a')
    ctx.fillStyle = sky
    ctx.fillRect(left, top, width / k, height / k)

    for (const r of world.regions) {
      if (!sees({ x: r.x - 20, y: r.y - 40, w: r.w + 40, h: r.h + 60 })) continue
      for (const s of r.shapes) {
        if (s.kind === 'path') {
          ctx.save()
          ctx.translate(s.x, s.y)
          if (s.fill) (ctx.fillStyle = s.fill), ctx.fill(pathOf(s.d))
          if (s.stroke) (ctx.strokeStyle = s.stroke), (ctx.lineWidth = s.line ?? 1), ctx.stroke(pathOf(s.d))
          ctx.restore()
          continue
        }
        ctx.beginPath()
        if (s.kind === 'rect') s.r ? ctx.roundRect(s.x, s.y, s.w, s.h, s.r) : ctx.rect(s.x, s.y, s.w, s.h)
        else ctx.ellipse(s.x + s.w / 2, s.y + s.h / 2, s.w / 2, s.h / 2, 0, 0, Math.PI * 2)
        if (s.fill) (ctx.fillStyle = s.fill), ctx.fill()
        if (s.stroke) (ctx.strokeStyle = s.stroke), (ctx.lineWidth = s.line ?? 1), ctx.stroke()
      }
      ctx.globalAlpha = 0.86
      ctx.fillStyle = r.tile
      ctx.fill(regionTiles.get(r.key)!)
      ctx.globalAlpha = 1
    }

    /** 引いて見ているときも見失わないように、小さくなりすぎない札 */
    const tile = (i: number, fill: string, edge: string, min = 8) => {
      const t = world.tiles[i]
      const w = Math.max(TILE_W, min / k)
      const h = Math.max(TILE_H, (min * 0.8) / k)
      ctx.beginPath()
      ctx.roundRect(t.x + (TILE_W - w) / 2, t.y + (TILE_H - h) / 2, w, h, Math.min(4, h / 4))
      ctx.fillStyle = fill
      ctx.fill()
      ctx.lineWidth = Math.max(1.2, 1.4 / k)
      ctx.strokeStyle = edge
      ctx.stroke()
    }
    const own = (i: number) => (f.read.has(i) ? COLOR.read : COLOR.ready)
    for (const i of readyTiles) if (seesTile(i)) tile(i, own(i), INK)

    if (k > 0.5) for (const g of world.groups) if (sees(g)) groupName(g, k)

    const text = (i: number, color: string) => {
      const t = title(i)
      const { x: tx, y: ty } = world.tiles[i]
      ctx.font = `700 ${t.size}px ${FONT}`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = color
      const step = t.size * 1.22
      const first = ty + TILE_H / 2 - ((t.lines.length - 1) * step) / 2
      t.lines.forEach((line, n) => ctx.fillText(line, tx + 2.5, first + n * step))
    }
    const readable = Math.min(1, Math.max(0, (k - READABLE) / 0.3))
    if (readable) {
      ctx.globalAlpha = readable
      lessons.forEach((_, i) => {
        if (seesTile(i)) text(i, f.read.has(i) ? '#fff' : INK)
      })
      ctx.globalAlpha = 1
    }

    const veil = (alpha: number) => {
      ctx.fillStyle = `rgb(18 24 52 / ${alpha})`
      ctx.fillRect(left, top, width / k, height / k)
    }
    const middle = (i: number) => ({ x: world.tiles[i].x + TILE_W / 2, y: world.tiles[i].y + TILE_H / 2 })

    if (f.mark) {
      const { lit, line, focus } = f.mark
      veil(0.5)
      if (line) {
        ctx.beginPath()
        line.forEach((i, n) => {
          const m = middle(i)
          if (!n) return ctx.moveTo(m.x, m.y)
          // まっすぐだと重なるので、少しふくらませる
          const p = middle(line[n - 1])
          ctx.quadraticCurveTo((p.x + m.x) / 2 + (m.y - p.y) * 0.14, (p.y + m.y) / 2 - (m.x - p.x) * 0.14, m.x, m.y)
        })
        ctx.lineCap = ctx.lineJoin = 'round'
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 3 / k
        ctx.stroke()
      }
      for (const i of lit) {
        if (!seesTile(i)) continue
        tile(i, lessons[i].ready ? own(i) : k > READABLE ? '#fff' : COLOR.lit, k > READABLE ? COLOR.lit : '#fff', 10)
        if (readable) text(i, f.read.has(i) ? '#fff' : INK)
      }
      if (focus !== undefined) {
        const m = middle(focus)
        const w = Math.max(TILE_W + 8, 22 / k)
        const h = Math.max(TILE_H + 8, 18 / k)
        ctx.beginPath()
        ctx.roundRect(m.x - w / 2, m.y - h / 2, w, h, 6)
        ctx.lineWidth = Math.max(2, 3 / k)
        ctx.strokeStyle = '#fff'
        ctx.stroke()
      }
    }

    if (f.trip) {
      ctx.beginPath()
      ctx.arc(f.trip.x, f.trip.y, 9 / k, 0, Math.PI * 2)
      ctx.fillStyle = COLOR.lit
      ctx.fill()
      ctx.lineWidth = 3 / k
      ctx.strokeStyle = '#fff'
      ctx.stroke()
    }

    if (f.threads) {
      veil(0.62)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.lineCap = 'round'
      for (const t of f.threads) {
        const m = middle(t.to)
        const home = { x: (m.x - x) * k + cx, y: (m.y - y) * k + cy }
        const bend = { x: (t.from.x + home.x) / 2 + (home.y - t.from.y) * 0.12, y: (t.from.y + home.y) / 2 }
        ctx.beginPath()
        ctx.moveTo(t.from.x, t.from.y)
        ctx.quadraticCurveTo(bend.x, bend.y, home.x, home.y)
        ctx.strokeStyle = t.color
        ctx.lineWidth = 2.5
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(home.x, home.y, 5, 0, Math.PI * 2)
        ctx.fillStyle = t.color
        ctx.fill()
      }
    }
  }
  return { paint }
}
