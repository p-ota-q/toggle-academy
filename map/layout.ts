// 1109本のレッスンの札を、世界の断面図に並べる。
// 決まりは1つ: 上ほど人に近く、下ほど機械に近い。右の人が頼んだことは、画面、道、壁の門、サーバー、データへ降りていく。
// 札の並び方が、そのまま場所の絵になる(画面ならスマホ、壁なられんが、データなら円柱)。
// 本数から計算するので、一覧の項目が増えても減っても、手で直すところはない。
import type { Lesson, Place } from './types.ts'

export const TILE_W = 46
export const TILE_H = 28
const GAP = 5
const PITCH_X = TILE_W + GAP
const PITCH_Y = TILE_H + GAP
/** 札の上に、中の分け方の名前を書くための高さ */
const HEAD = 17

export interface Rect { x: number; y: number; w: number; h: number }
/** 絵の部品。下から順に塗る */
export type Shape =
  | (Rect & { kind: 'rect'; r?: number; fill?: string; stroke?: string; line?: number })
  | (Rect & { kind: 'ellipse'; fill?: string; stroke?: string; line?: number })
  | { kind: 'path'; d: string; x: number; y: number; fill?: string; stroke?: string; line?: number }
export interface Group extends Rect {
  place: string; index: number; name: string; ink: string
  /** 名前を書く所。木だけは、幹の下に書く */
  label: { x: number; y: number; center: boolean }
}
export interface Region extends Rect { key: string; shapes: Shape[]; tile: string }
export interface World {
  w: number
  h: number
  /** lessons と同じ並び。札の左上 */
  tiles: { x: number; y: number }[]
  groups: Group[]
  regions: Region[]
  /** 頼みごとが通る道 */
  trip: { x: number; y: number }[]
}

/** 場所1つ分の絵。左上を 0,0 として作り、後で置く */
interface Block { w: number; h: number; tiles: { lesson: number; x: number; y: number }[]; groups: Group[]; regions: Region[] }

const LIGHT = '#ffffff'
const DARK = '#16203c'
const rect = (x: number, y: number, w: number, h: number, fill?: string, r = 0, more: { stroke?: string; line?: number } = {}): Shape => ({ kind: 'rect', x, y, w, h, r, fill, ...more })
const ellipse = (x: number, y: number, w: number, h: number, fill?: string, more: { stroke?: string; line?: number } = {}): Shape => ({ kind: 'ellipse', x, y, w, h, fill, ...more })
const path = (d: string, x: number, y: number, fill?: string, more: { stroke?: string; line?: number } = {}): Shape => ({ kind: 'path', d, x, y, fill, ...more })

interface Member { name: string; index: number; lessons: number[] }
type Cell = { col: number; row: number }
interface Placed { member: Member; x: number; y: number; w: number; h: number }

/** 中の分け方を、cols 枚ずつの升目にして、columns 本の列へ、低い列から順に積む */
function stack(members: Member[], columns: number, cols: number, space = 12) {
  const heights = Array.from({ length: columns }, () => 0)
  const w = cols * PITCH_X - GAP
  const placed = members.map((member): Placed => {
    const c = heights.indexOf(Math.min(...heights))
    const h = HEAD + Math.ceil(member.lessons.length / cols) * PITCH_Y - GAP
    const at = { member, x: c * (w + space + 6), y: heights[c], w, h }
    heights[c] += h + space
    return at
  })
  return { placed, w: columns * (w + space + 6) - space - 6, h: Math.max(...heights) - space }
}
const cellsOf = (n: number, cols: number): Cell[] => Array.from({ length: n }, (_, i) => ({ col: i % cols, row: Math.floor(i / cols) }))

export function layout(places: Place[], lessons: Lesson[]): World {
  const membersOf = (key: string): Member[] => {
    const place = places.find((p) => p.key === key)!
    return place.groups.map((name, index) => ({
      // 地図の上では短く。かっこの中は、下の欄で見せる
      name: name.replace(/\(.*?\)/g, ''),
      index,
      // 先に見るとよいものから並べる
      lessons: lessons.map((l, i) => ({ l, i })).filter(({ l }) => l.place === key && l.group === index).sort((a, b) => a.l.priority - b.l.priority || a.i - b.i).map(({ i }) => i),
    }))
  }

  function block(key: string, w: number, h: number, tile: string, shapes: Shape[]): Block {
    return { w, h, tiles: [], groups: [], regions: [{ key, x: 0, y: 0, w, h, shapes, tile }] }
  }
  function put(b: Block, key: string, p: Placed, ink: string, cells: Cell[] | { x: number; y: number }[], label = { x: p.x, y: p.y, center: false }) {
    b.groups.push({ place: key, index: p.member.index, name: p.member.name, x: p.x, y: p.y, w: p.w, h: p.h, ink, label })
    p.member.lessons.forEach((lesson, i) => {
      const c = cells[i]
      b.tiles.push('col' in c ? { lesson, x: p.x + c.col * PITCH_X, y: p.y + HEAD + c.row * PITCH_Y } : { lesson, x: p.x + c.x, y: p.y + HEAD + c.y })
    })
  }
  /** ただ積むだけの場所。pad は [上, 右, 下, 左] */
  function simple(key: string, columns: number, cols: number, pad: [number, number, number, number], tile: string, ink: string, draw: (w: number, h: number, placed: Placed[]) => Shape[]): Block {
    const s = stack(membersOf(key), columns, cols)
    const placed = s.placed.map((p) => ({ ...p, x: p.x + pad[3], y: p.y + pad[0] }))
    const w = s.w + pad[1] + pad[3]
    const h = s.h + pad[0] + pad[2]
    const b = block(key, w, h, tile, draw(w, h, placed))
    for (const p of placed) put(b, key, p, ink, cellsOf(p.member.lessons.length, cols))
    return b
  }

  const make: Record<string, () => Block> = {
    /* 町。中の分け方1つが、1軒の家 */
    L: () => {
      const walls = ['#ff8a65', '#f2686b', '#e9779b', '#f59e52', '#d96f8e']
      const b = block('L', 0, 0, '#ffe9df', [])
      const { shapes } = b.regions[0]
      const roof = 34
      const cols = 2
      const w = cols * PITCH_X - GAP + 20
      const members = membersOf('L')
      const perRow = 6
      let y = 0
      for (let i = 0; i < members.length; i += perRow) {
        const row = members.slice(i, i + perRow)
        const tall = Math.max(...row.map((m) => Math.ceil(m.lessons.length / cols)))
        const ground = y + roof + HEAD + tall * PITCH_Y + 14
        row.forEach((member, j) => {
          const rows = Math.ceil(member.lessons.length / cols)
          const h = HEAD + rows * PITCH_Y + 12
          const x = j * (w + 12)
          const top = ground - h
          shapes.push(path(`M-7 0L${w / 2} ${-roof}L${w + 7} 0Z`, x, top, '#7a3b4e'), rect(x, top, w, h, walls[(i + j) % walls.length]))
          put(b, 'L', { member, x: x + 10, y: top + 2, w: w - 20, h: h - 8 }, DARK, cellsOf(member.lessons.length, cols))
          b.w = Math.max(b.w, x + w)
        })
        shapes.push(rect(-7, ground, perRow * (w + 12) + 2, 6, '#7ab87a', 3))
        y = ground + 14
      }
      return { ...b, h: y - 8, regions: [{ ...b.regions[0], w: b.w, h: y - 8 }] }
    },
    /* 机の上のパソコン */
    A: () => simple('A', 2, 5, [22, 20, 66, 20], '#e3f4f6', LIGHT, (w, h) => [
      path(`M${w / 2 - 46} ${h - 50}h92l14 44h-120z`, 0, 0, '#8d9bb0'), rect(w / 2 - 95, h - 9, 190, 9, '#66758d', 4),
      rect(0, 0, w, h - 44, '#16203c', 16), rect(9, 9, w - 18, h - 62, '#17808f', 8),
    ]),
    /* フィルム */
    V: () => simple('V', 2, 4, [30, 16, 30, 16], '#eceaf6', LIGHT, (w, h) => [
      rect(0, 0, w, h, '#2c2a45', 6),
      ...Array.from({ length: Math.floor(w / 24) }, (_, i) => [rect(i * 24 + 9, 8, 13, 11, '#f7f5ff', 3), rect(i * 24 + 9, h - 19, 13, 11, '#f7f5ff', 3)]).flat(),
    ]),
    /* 棒グラフ。足もとをそろえる */
    T: () => {
      const cols = 3
      const members = membersOf('T')
      const tall = Math.max(...members.map((m) => Math.ceil(m.lessons.length / cols)))
      const barW = cols * PITCH_X - GAP + 14
      const h = HEAD + tall * PITCH_Y + 26
      const w = members.length * (barW + 14) + 20
      const b = block('T', w, h, '#fff4d6', [])
      members.forEach((member, i) => {
        const rows = Math.ceil(member.lessons.length / cols)
        const barH = HEAD + rows * PITCH_Y + 6
        const x = 20 + i * (barW + 14)
        const y = h - 8 - barH
        b.regions[0].shapes.push(rect(x, y, barW, barH, ['#e58a1f', '#d9772b', '#c96a35'][i % 3], 4))
        // 棒は下から積む。余りの段が一番上に来る
        const n = member.lessons.length
        const cells = Array.from({ length: n }, (_, j) => ({ col: j % cols, row: rows - 1 - Math.floor(j / cols) }))
        put(b, 'T', { member, x: x + 7, y: y + 3, w: barW - 14, h: barH - 6 }, DARK, cells)
      })
      b.regions[0].shapes.push(path(`M6 0V${h - 4}H${w}`, 0, 0, undefined, { stroke: '#16203c', line: 7 }))
      return b
    },
    /* 図面の板 */
    P: () => simple('P', 2, 5, [32, 22, 24, 22], '#dfe9ff', LIGHT, (w, h) => [
      rect(0, 0, w, h, '#2c62c9', 6),
      ...Array.from({ length: Math.floor(w / 40) }, (_, i) => rect(i * 40 + 20, 0, 1, h, '#5b88dc')),
      ...Array.from({ length: Math.floor(h / 40) }, (_, i) => rect(0, i * 40 + 20, w, 1, '#5b88dc')),
      rect(w / 2 - 50, -9, 100, 20, '#16203c', 6),
    ]),
    /* 見出しの付いた書類ばさみ */
    B: () => simple('B', 2, 5, [26, 16, 18, 16], '#fff3dc', DARK, (w, h) => [
      path(`M0 14Q0 -10 14 -10H${w * 0.34}L${w * 0.4} 6H${w - 12}Q${w} 6 ${w} 18V${h}H0Z`, 0, 0, '#c98a2e'), rect(0, 14, w, h - 14, '#eab04f', 8),
    ]),
    /* 吹き出し */
    G: () => {
      const s = stack(membersOf('G'), 2, 5, 38)
      const pad = 12
      const w = s.w + pad * 2
      const h = s.h + pad * 2 + 20
      const b = block('G', w, h, '#efe9ff', [])
      s.placed.forEach((p, i) => {
        const at = { ...p, x: p.x + pad, y: p.y + pad }
        const color = ['#7a55d3', '#5f6fdc', '#9a4fc4', '#5a62c9'][i % 4]
        const tail = i % 2 ? at.x + at.w - 44 : at.x + 18
        b.regions[0].shapes.push(rect(at.x - pad, at.y - pad + 4, at.w + pad * 2, at.h + pad * 2 - 4, color, 18), path(i % 2 ? 'M0 0h26v24z' : 'M0 0h26l-26 24z', tail, at.y + at.h + pad - 2, color))
        put(b, 'G', at, LIGHT, cellsOf(p.member.lessons.length, 5))
      })
      return b
    },
    /* コード。段を下げながら進む */
    R: () => {
      const indent = [0, 1, 2, 2, 1]
      const per = 8
      const members = membersOf('R')
      const w = (per + 2) * PITCH_X + 62
      const b = block('R', w, 0, '#e2e8fb', [])
      let y = 34
      let line = 1
      const numbers: Shape[] = []
      for (const member of members) {
        const cells: { x: number; y: number }[] = []
        let left = member.lessons.length
        let row = 0
        while (left > 0) {
          const start = indent[row % indent.length]
          // 行の長さは、本物のコードのようにそろわない
          const length = Math.min(left, [per, per - 2, per - 1, per - 3][(row + member.index) % 4])
          for (let i = 0; i < length; i++) cells.push({ x: (start + i) * PITCH_X, y: row * PITCH_Y })
          numbers.push(rect(13, y + HEAD + row * PITCH_Y + 11, line++ % 3 ? 10 : 16, 5, '#6c7bab', 2))
          left -= length
          row += 1
        }
        put(b, 'R', { member, x: 48, y, w: w - 64, h: HEAD + row * PITCH_Y - GAP }, LIGHT, cells)
        y += HEAD + row * PITCH_Y + 7
      }
      const h = y + 8
      b.regions[0].shapes.push(rect(0, 0, w, h, '#232c52', 12), rect(0, 0, 36, h, '#1a2142', 12), ...['#ff6b61', '#ffc53d', '#4cc46a'].map((c, i) => ellipse(48 + i * 18, 11, 11, 11, c)), ...numbers)
      return { ...b, h, regions: [{ ...b.regions[0], h }] }
    },
    /* 引き出し */
    M: () => simple('M', 2, 5, [26, 22, 34, 22], '#fbeadb', LIGHT, (w, h, placed) => [
      rect(12, h - 14, 26, 14, '#5c3216'), rect(w - 38, h - 14, 26, 14, '#5c3216'), rect(0, 0, w, h - 10, '#87491f', 8),
      ...placed.flatMap((p) => [rect(p.x - 10, p.y - 5, p.w + 20, p.h + 13, '#a9642f', 5), rect(p.x + p.w - 32, p.y + 2, 30, 7, '#f0c48c', 4)]),
    ]),
    /* 木。根から枝分かれする */
    J: () => {
      const members = membersOf('J')
      const b = block('J', 0, 0, '#e4f6e4', [])
      const trees = members.map((member) => {
        const rows: number[] = []
        let left = member.lessons.length
        for (let n = 1; left > 0; n++) {
          rows.push(Math.min(n, left))
          left -= n
        }
        return { member, rows, w: Math.max(...rows) * PITCH_X + 16 }
      })
      const perRow = 3
      let y = 0
      for (let i = 0; i < trees.length; i += perRow) {
        const row = trees.slice(i, i + perRow)
        const tall = Math.max(...row.map((t) => t.rows.length))
        const ground = y + 24 + HEAD + tall * PITCH_Y + 28
        let x = i ? 62 : 0
        for (const t of row) {
          const h = HEAD + t.rows.length * PITCH_Y
          const top = ground - 26 - h
          const mid = x + t.w / 2
          b.regions[0].shapes.push(
            rect(mid - 9, ground - 28, 18, 28, '#7a5230'),
            path(`M0 -20L${t.w / 2 + 14} ${h + 4}Q0 ${h + 16} ${-t.w / 2 - 14} ${h + 4}Z`, mid, top, i + row.indexOf(t) & 1 ? '#2f8a52' : '#3b9c58'),
          )
          const cells = t.rows.flatMap((n, r) => Array.from({ length: n }, (_, k) => ({ x: t.w / 2 + (k - n / 2) * PITCH_X + GAP / 2, y: r * PITCH_Y })))
          put(b, 'J', { member: t.member, x, y: top, w: t.w, h }, LIGHT, cells, { x: mid, y: ground, center: true })
          x += t.w + 22
          b.w = Math.max(b.w, x - 22)
        }
        y = ground + HEAD + 4
      }
      return { ...b, h: y, regions: [{ ...b.regions[0], w: b.w, h: y }] }
    },
    /* 学習する網。層から層へ線がつながる */
    I: () => {
      const cols = 2
      const members = membersOf('I')
      const colW = cols * PITCH_X - GAP
      const space = 34
      const tall = Math.max(...members.map((m) => Math.ceil(m.lessons.length / cols)))
      const w = members.length * (colW + space) - space + 40
      const h = HEAD + tall * PITCH_Y + 34
      const b = block('I', w, h, '#ffe6f1', [rect(0, 0, w, h, '#b83a78', 26)])
      const layers = members.map((member, i) => {
        const rows = Math.ceil(member.lessons.length / cols)
        return { member, rows, x: 20 + i * (colW + space), y: (h - (HEAD + rows * PITCH_Y)) / 2 }
      })
      layers.slice(1).forEach((to, i) => {
        const from = layers[i]
        let d = ''
        for (let a = 0; a < from.rows; a += 2) for (let c = 0; c < to.rows; c += 2)
          d += `M${from.x + colW} ${from.y + HEAD + a * PITCH_Y + TILE_H / 2}L${to.x} ${to.y + HEAD + c * PITCH_Y + TILE_H / 2}`
        b.regions[0].shapes.push(path(d, 0, 0, undefined, { stroke: '#e58cb6', line: 1.2 }))
      })
      for (const l of layers) put(b, 'I', { member: l.member, x: l.x, y: l.y, w: colW, h: HEAD + l.rows * PITCH_Y - GAP }, LIGHT, cellsOf(l.member.lessons.length, cols))
      return b
    },
    /* スマホ */
    F: () => simple('F', 1, 6, [56, 24, 56, 24], '#e6f2ff', DARK, (w, h) => [
      rect(-4, 110, 8, 60, '#0c1226', 3), rect(0, 0, w, h, '#16203c', 40), rect(11, 11, w - 22, h - 22, '#7cc0f7', 30),
      rect(w / 2 - 42, 21, 84, 20, '#16203c', 10), rect(w / 2 - 55, h - 27, 110, 6, '#16203c', 3),
    ]),
    /* 海の底のケーブル。波打つ線に、札が並ぶ */
    N: () => {
      const members = membersOf('N')
      const perLane = 30
      const wave = (x: number, lane: number) => Math.sin(x / 150 + lane * 1.7) * 15
      const b = block('N', 0, 0, '#dff4ff', [])
      const cables: Shape[] = []
      let lane = 0
      let x = 40
      const right = perLane * PITCH_X + 70
      const top = (l: number) => 22 + l * 84
      for (const member of members) {
        const w = member.lessons.length * PITCH_X - GAP
        if (x + w > right && x > 40) {
          lane += 1
          x = 40
        }
        const y = top(lane)
        put(b, 'N', { member, x, y, w, h: HEAD + 30 + TILE_H }, LIGHT, member.lessons.map((_, i) => ({ x: i * PITCH_X, y: 15 + wave(x + i * PITCH_X, lane) })))
        x += w + 40
      }
      const h = top(lane) + 88
      for (let l = 0; l <= lane; l++) {
        const point = (px: number) => `${px} ${(top(l) + HEAD + 15 + TILE_H / 2 + wave(px - TILE_W / 2, l)).toFixed(1)}`
        const steps = Array.from({ length: Math.ceil(right / 20) + 1 }, (_, i) => point(Math.min(right, i * 20)))
        cables.push(path(`M${steps.join('L')}`, 0, 0, undefined, { stroke: '#0d3f6b', line: 9 }), path(`M${steps.join('L')}`, 0, 0, undefined, { stroke: '#ffc53d', line: 2 }))
      }
      b.regions[0].shapes.push(rect(0, 0, right, h, '#1c78b5'), path(`M0 0${Array.from({ length: Math.floor(right / 60) }, () => 'q15 -12 30 0t30 0').join('')}V10H0Z`, 0, 0, '#1c78b5'), ...cables)
      return { ...b, w: right, h, regions: [{ ...b.regions[0], w: right, h }] }
    },
    /* れんがの壁。まん中に門がある */
    X: () => {
      const rows = 4
      const members = membersOf('X')
      const parts = members.map((member) => ({ member, cols: Math.max(2, Math.ceil(member.lessons.length / rows)) }))
      const total = parts.reduce((s, p) => s + p.cols, 0)
      const b = block('X', 0, 0, '#ffe5dc', [])
      const gate = 116
      const h = HEAD + rows * PITCH_Y + 46
      const bricks: Shape[] = []
      let x = 26
      let used = 0
      let gateX = -1
      for (const { member, cols } of parts) {
        if (gateX < 0 && used + cols / 2 > total / 2) {
          gateX = x + 4
          x += gate + 8
        }
        const cells: { x: number; y: number }[] = []
        for (let i = 0; i < cols * rows; i++) {
          const row = Math.floor(i / cols)
          const at = { x: (i % cols) * PITCH_X + (row % 2 ? 12 : 0), y: row * PITCH_Y }
          if (i < member.lessons.length) cells.push(at)
          // 札の無い所は、ただのれんが
          else bricks.push(rect(x + at.x, 30 + HEAD + at.y, TILE_W, TILE_H, '#a34a34', 2))
        }
        const w = cols * PITCH_X - GAP + 12
        put(b, 'X', { member, x, y: 30, w, h: HEAD + rows * PITCH_Y - GAP }, LIGHT, cells)
        x += w + 9
        used += cols
      }
      const w = x + 17
      const teeth = Array.from({ length: Math.ceil(w / 52) }, (_, i) => rect(i * 52, -14, 30, 26, '#7f3222', 2)).filter((t) => t.kind === 'rect' && t.x + 30 <= w)
      b.regions[0].shapes.push(...teeth, rect(0, 8, w, h - 8, '#8c3a28', 4), ...bricks,
        path(`M0 ${h}V70Q${gate / 2} 0 ${gate} 70V${h}Z`, gateX, 0, '#16203c'), path(`M10 ${h}V74Q${gate / 2} 14 ${gate - 10} 74V${h}Z`, gateX, 0, '#ffd66b'))
      return { ...b, w, h, regions: [{ ...b.regions[0], w, h }] }
    },
    /* 雲の中に積まれた箱 */
    O: () => simple('O', 2, 5, [62, 44, 40, 44], '#e4edff', LIGHT, (w, h, placed) => [
      ...[[0, 34, 190, 150], [120, -8, 230, 180], [310, 4, 220, 170], [w - 170, 44, 180, 150], [-8, h - 170, 170, 172], [w - 165, h - 170, 175, 172]].map(([x, y, a, c]) => ellipse(x, y, a, c, '#c9dcf5')),
      rect(26, 60, w - 52, h - 62, '#c9dcf5', 46),
      ...placed.map((p, i) => rect(p.x - 7, p.y - 3, p.w + 14, p.h + 9, ['#3566b8', '#2b7d9c', '#4b57b5', '#2f6fae'][i % 4], 4)),
    ]),
    /* サーバーの棚 */
    S: () => simple('S', 2, 4, [26, 20, 24, 20], '#e8ecf7', LIGHT, (w, h, placed) => [
      rect(0, 0, w, h, '#38415f', 8),
      ...placed.flatMap((p) => [rect(p.x - 7, p.y - 2, p.w + 14, p.h + 8, '#505c82', 4), ...['#5ee08a', '#5ee08a', '#ffc53d'].map((c, i) => ellipse(p.x + p.w - 28 + i * 10, p.y + 5, 6, 6, c))]),
    ]),
    /* 円柱。中の分け方1つが、1枚の円盤 */
    D: () => simple('D', 1, 7, [58, 20, 40, 20], '#dcf6ef', LIGHT, (w, _, placed) => {
      const e = 44
      const disk = (y: number, bottom: number, color: string): Shape[] => [path(`M0 ${y}V${bottom}A${w / 2} ${e / 2} 0 0 0 ${w} ${bottom}V${y}Z`, 0, 0, color)]
      const colors = ['#0f8573', '#0b7263']
      return [
        ...placed.map((p, i) => disk(i ? p.y - 6 : e / 2 + 4, p.y + p.h + (i === placed.length - 1 ? 12 : 8), colors[i % 2])).reverse().flat(),
        ellipse(0, 4, w, e, '#5cc7b2'),
      ]
    }),
    /* 基板 */
    H: () => {
      const s = simple('H', 3, 10, [34, 42, 32, 42], '#dff3e2', LIGHT, (w, h, placed) => [
        ...Array.from({ length: Math.floor((w - 60) / 34) }, (_, i) => [rect(36 + i * 34, -12, 14, 16, '#d6b25c', 2), rect(36 + i * 34, h - 4, 14, 16, '#d6b25c', 2)]).flat(),
        rect(0, 0, w, h, '#14573a', 10),
        ...placed.map((p) => rect(p.x - 9, p.y - 4, p.w + 18, p.h + 12, '#0d3d28', 5, { stroke: '#d6b25c', line: 1.5 })),
        ...[[14, 14], [w - 26, 14], [14, h - 26], [w - 26, h - 26]].map(([x, y]) => ellipse(x, y, 12, 12, '#d6b25c')),
      ])
      return s
    },
  }

  /* ここから、場所を世界に置く。行ごとに、上から下へ */
  const move = (b: Block, dx: number, dy: number): Block => ({
    w: b.w, h: b.h,
    tiles: b.tiles.map((t) => ({ ...t, x: t.x + dx, y: t.y + dy })),
    groups: b.groups.map((g) => ({ ...g, x: g.x + dx, y: g.y + dy, label: { ...g.label, x: g.label.x + dx, y: g.label.y + dy } })),
    regions: b.regions.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy, shapes: r.shapes.map((s) => ({ ...s, x: s.x + dx, y: s.y + dy })) })),
  })
  const merge = (list: Block[], w: number, h: number): Block => ({ w, h, tiles: list.flatMap((b) => b.tiles), groups: list.flatMap((b) => b.groups), regions: list.flatMap((b) => b.regions) })
  const SPACE = 44
  const across = (list: Block[], align: 'end' | 'center' = 'center') => {
    const h = Math.max(...list.map((b) => b.h))
    let x = 0
    return merge(list.map((b) => {
      const moved = move(b, x, align === 'end' ? h - b.h : (h - b.h) / 2)
      x += b.w + SPACE
      return moved
    }), x - SPACE, h)
  }
  const down = (list: Block[], space = SPACE) => {
    const w = Math.max(...list.map((b) => b.w))
    let y = 0
    return merge(list.map((b) => {
      const moved = move(b, (w - b.w) / 2, y)
      y += b.h + space
      return moved
    }), w, y - space)
  }
  const left = places.filter((p) => !make[p.key])
  if (left.length) throw new Error(`地図に絵の無いまとまりがあります: ${left.map((p) => p.key).join(', ')}。map/layout.ts に足してください`)
  const b = (key: string) => make[key]()

  const all = down([
    across([b('L'), b('A'), down([b('V'), b('T')])], 'end'),
    across([down([b('P'), b('G')]), b('F'), down([b('R'), b('B')]), down([b('I'), b('M')])]),
    b('N'),
    b('X'),
    across([b('O'), b('S'), b('D'), b('J')], 'end'),
    b('H'),
  ], 50)

  const margin = 40
  const world = move(all, margin, margin + 30)
  const tiles: World['tiles'] = []
  for (const t of world.tiles) tiles[t.lesson] = { x: t.x, y: t.y }
  const region = (key: string) => world.regions.find((r) => r.key === key)!
  const center = (key: string) => ({ x: region(key).x + region(key).w / 2, y: region(key).y + region(key).h / 2 })
  return {
    w: all.w + margin * 2, h: all.h + margin * 2 + 60,
    tiles, groups: world.groups, regions: world.regions,
    trip: ['L', 'F', 'N', 'X', 'S', 'D'].map(center),
  }
}
