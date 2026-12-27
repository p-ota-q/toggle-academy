// 1枚の絵。左があなたの PC とお客さんのスマホ、右がクラウドの会社のデータセンター。
// 同じ絵をどの場面でも同じ場所に置き、場面ごとに中身だけを変える(W37)。
// 文字列を返すだけの関数にしてあるので、テストで中身を確かめられる(model.test.ts)。

import { MINE, PARTS, PLACE_NAME, RACKS, ROWS, cell, type Mine, type Place } from './model.ts'

export type Screen = 'blank' | 'page' | 'wait' | 'fail'
export type Glow = '' | 'region' | 'mine' | 'power' | 'pc'
export interface World {
  /** 建物が、クラウドの絵(雲)に隠れている */
  covered: boolean
  place: Place
  power: boolean
  mine: Mine
  /** あなたの1台に、予約の名簿が置かれている */
  roster: boolean
  /** 左上の札(今日、3日後 など)。空なら札を出さない */
  time: string
  /** PC の設定画面の行(3行まで) */
  lines: string[]
  /** PC の画面を閉じた */
  closed: boolean
  /** PC の下の札(届くまでの日数、請求など)。空なら出さない */
  note: string
  phone: Screen
  glow: Glow
}

export const blank = (): World => ({
  covered: false,
  place: 'tokyo',
  power: true,
  mine: 'none',
  roster: false,
  time: '',
  lines: [],
  closed: false,
  note: '',
  phone: 'blank',
  glow: '',
})

/* ---- 置き場所(viewBox 0 0 360 214) ---- */
export const BUILDING = { x: 166, y: 46, w: 188, h: 146 }
const RACK_X = (r: number) => 176 + r * 60
const ROW_Y = (row: number) => 60 + row * 25
const PART_X = (p: number) => 3 + p * 15
const CELL_W = 13
const CELL_H = 20
/** 区切りの番号から、左上の位置 */
export function cellBox(i: number) {
  const rack = Math.floor(i / (ROWS * PARTS))
  const row = Math.floor((i % (ROWS * PARTS)) / PARTS)
  const part = i % PARTS
  return { x: RACK_X(rack) + PART_X(part), y: ROW_Y(row) }
}
const mineBox = cellBox(MINE)
export const MINE_CENTER: [number, number] = [mineBox.x + CELL_W / 2, mineBox.y + CELL_H / 2]
/** 線の通り道。PC とスマホからの線が、まん中の線で1本になって、建物の入口に入る */
const BUS_X = 130
const ENTRY_Y = 128
export const ROUTE = {
  phone: [[54, 200], [BUS_X, 200], [BUS_X, ENTRY_Y], [BUILDING.x, ENTRY_Y], MINE_CENTER] as [number, number][],
  pc: [[112, 72], [BUS_X, 72], [BUS_X, ENTRY_Y], [BUILDING.x, ENTRY_Y], MINE_CENTER] as [number, number][],
}
const LINE_Y = [56, 74, 92]

function building(w: World) {
  const { x, y, w: bw, h } = BUILDING
  const racks = Array.from({ length: RACKS }, (_, r) => {
    const rows = Array.from({ length: ROWS }, (_, row) => {
      const parts = Array.from({ length: PARTS }, (_, p) => {
        const i = r * ROWS * PARTS + row * PARTS + p
        const { x: cx, y: cy } = cellBox(i)
        const roster = i === MINE && w.roster && w.mine === 'running' ? `<g class="roster"><rect x="${cx + 2}" y="${cy + 4}" width="9" height="12" rx="1"/><path d="M${cx + 4} ${cy + 8}h5M${cx + 4} ${cy + 11}h5M${cx + 4} ${cy + 14}h3"/></g>` : ''
        return `<rect class="cell ${cell(i, w.mine)}" x="${cx}" y="${cy}" width="${CELL_W}" height="${CELL_H}" rx="2"/>${roster}`
      }).join('')
      return `<rect class="machine" x="${RACK_X(r) + 1}" y="${ROW_Y(row) - 2}" width="48" height="${CELL_H + 4}" rx="3"/>${parts}`
    }).join('')
    return `<rect class="rack" x="${RACK_X(r) - 2}" y="54" width="54" height="104" rx="4"/>${rows}`
  }).join('')
  // 色の見本と、その名前。見本の枠と名前は別の <g> に入れる(名前は見本の枠の外に並べるため)
  const legend = [
    ['mine', 'あなた', 176],
    ['other', 'ほかの人', 236],
    ['free', '空き', 300],
  ].map(([k, t, lx]) => `<g><rect class="cell ${k}" x="${lx}" y="170" width="10" height="12" rx="2"/></g><text class="left" x="${Number(lx) + 14}" y="180">${t}</text>`).join('')
  const labels = `<g class="label"><text x="${x + bw / 2 - 10}" y="${y - 6}">クラウドの会社のデータセンター</text></g>
      <g class="place"><rect x="${x + bw / 2 - 48}" y="196" width="96" height="17" rx="8"/><text x="${x + bw / 2}" y="208">${PLACE_NAME[w.place]}</text></g>`
  const power = `<g class="power ${w.power ? 'on' : 'off'}"><path class="cable" d="M350 0V${y}"/><path class="bolt" d="M352 8l-7 11h5l-3 9 8-12h-5z"/></g>`
  const outage = w.power ? '' : '<g class="outage"><rect x="294" y="6" width="44" height="20" rx="10"/><text x="316" y="20">停電</text></g>'
  return `<g class="house"><rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="6"/></g>${racks}<g class="legend">${legend}</g>${power}${outage}${labels}`
}

function wires(w: World) {
  const sea = !w.covered && w.place === 'abroad'
  const entry = sea
    ? `<path class="wire" d="M${BUS_X} ${ENTRY_Y}H134"/><path class="sea" d="M134 ${ENTRY_Y}q4-5 8 0t8 0 8 0 8 0"/><path class="wire" d="M166 ${ENTRY_Y}H162"/><g class="label small"><text x="148" y="${ENTRY_Y - 9}">海</text></g>`
    : `<path class="wire" d="M${BUS_X} ${ENTRY_Y}H${BUILDING.x}"/>`
  return `<g id="wires"><path class="wire" d="M112 72H${BUS_X}V200H54"/>${entry}</g>`
}

function pc(w: World) {
  const lines = w.closed
    ? '<text class="off" x="59" y="76">閉じています</text>'
    : w.lines.map((t, i) => `${w.glow === 'region' && i === 0 ? `<rect class="mark" x="13" y="${LINE_Y[i] - 12}" width="92" height="16" rx="3"/>` : ''}<text class="left" x="14" y="${LINE_Y[i]}">${t}</text>`).join('')
  return `<g class="pc"><rect class="body" x="6" y="34" width="106" height="76" rx="6"/><path class="body" d="M0 110h118l-8 8H8z"/></g>
    <g class="pc-screen${w.closed ? ' closed' : ''}"><rect x="11" y="39" width="96" height="66" rx="2"/>${lines}</g>
    <g class="label"><text x="59" y="132">あなたの PC</text></g>`
}

function phone(w: World) {
  const screens: Record<Screen, string> = {
    blank: '',
    page: '<rect class="bar" x="3" y="6" width="28" height="6"/><text x="17" y="26">予約</text>',
    wait: '<text x="17" y="27">…</text>',
    fail: '<text class="x" x="17" y="29">×</text>',
  }
  return `<g class="phone" transform="translate(20 166)"><rect class="body" width="34" height="44" rx="6"/><rect class="screen ${w.phone}" x="3" y="5" width="28" height="32" rx="2"/>${screens[w.phone]}</g>
    <g class="label small"><text class="left" x="60" y="181">お客さんの</text><text class="left" x="60" y="194">スマホ</text></g>`
}

const GLOW: Record<Exclude<Glow, ''>, string> = {
  mine: `<rect x="${mineBox.x - 4}" y="${mineBox.y - 4}" width="${CELL_W + 8}" height="${CELL_H + 8}" rx="5"/>`,
  region: '<rect x="11" y="41" width="96" height="21" rx="4"/>',
  power: '<rect x="339" y="1" width="22" height="34" rx="6"/>',
  pc: '<rect x="2" y="30" width="114" height="92" rx="9"/>',
}

/** 絵の中身(#art に入れる)。雲に隠れているあいだは、建物を描かない。reveal は、雲が晴れた瞬間だけ、建物をゆっくり濃くする */
export function draw(w: World, reveal = false) {
  const time = w.time ? `<g class="time"><rect x="6" y="6" width="106" height="22" rx="11"/><text x="59" y="21">${w.time}</text></g>` : ''
  const note = w.note ? `<g class="note"><rect x="6" y="140" width="106" height="20" rx="6"/><text x="59" y="154">${w.note}</text></g>` : ''
  const house = w.covered ? '' : `<g class="building${reveal ? ' reveal' : ''}">${building(w)}</g>`
  return wires(w) + house + pc(w) + phone(w) + time + note + (w.glow ? `<g class="glow">${GLOW[w.glow]}</g>` : '')
}

/** 読み上げ用の、絵の説明 */
export function describe(w: World) {
  const screen: Record<Screen, string> = { blank: '何も出ていません', page: '予約ページが出ています', wait: '返事を待っています', fail: '「つながりません」と出ています' }
  const pcText = w.closed ? 'PC の設定画面は閉じています' : `PC の設定画面には「${w.lines.join('」「')}」と出ています`
  const mine = { none: 'あなたが借りている分はありません', running: `あなたの1台が動いています${w.roster ? '。予約の名簿が置かれています' : ''}`, returned: 'あなたの1台は返して、空きになりました', taken: 'あなたが返した分は、ほかの人が借りています' }[w.mine]
  const house = w.covered
    ? 'データセンターは、クラウドの絵に隠れて見えません'
    : `${PLACE_NAME[w.place]}にあるクラウドの会社のデータセンターには、棚に機械が並び、ほかの人が借りている分と空きがあります。${mine}。${w.power ? '' : '停電で、建物の中の機械が全部止まっています。'}`
  return [w.time, `${pcText}。`, w.note, `お客さんのスマホには${screen[w.phone]}。`, house].filter(Boolean).join(' ')
}
