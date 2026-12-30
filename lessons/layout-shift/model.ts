// ページの中身が、届いたものに合わせてどこに描かれるか。画面とは切り離して、テストできるようにする。
// ブラウザは届いた順に描く。大きさの分からない画像や広告は、届くまで場所を取らず、届いた瞬間に下の中身を押し下げる。

/** あとから届くもの。sized は、大きさが HTML に書いてあって、届く前から場所を空けておけるもの */
export type Late = 'sized' | 'unsized'

export interface Block {
  key: string
  /** 描いたときの高さ(px) */
  h: number
  /** 下のブロックとのすき間(px) */
  gap: number
  /** HTML と一緒ではなく、あとから届くもの */
  late?: Late
}

/** 商品のページ。上にセールの画像、その下に商品名、値段、「この商品を買う」「戻る」 */
export const SHOP: Block[] = [
  { key: 'banner', h: 30, gap: 6, late: 'unsized' },
  { key: 'title', h: 18, gap: 2 },
  { key: 'price', h: 18, gap: 6 },
  { key: 'buy', h: 30, gap: 6 },
  { key: 'return', h: 30, gap: 0 },
]

/** 記事のページ。見出し、写真(大きさが書いてある)、広告の枠(高さが決まっていない)、「次の記事へ」 */
export const ARTICLE: Block[] = [
  { key: 'heading', h: 18, gap: 4 },
  { key: 'photo', h: 48, gap: 6, late: 'sized' },
  { key: 'ad', h: 36, gap: 6, late: 'unsized' },
  { key: 'next', h: 30, gap: 0 },
]

/** key のブロックに、大きさを書いた(width と height)ことにする */
export const withSize = (blocks: Block[], key: string): Block[] =>
  blocks.map((b) => (b.key === key && b.late ? { ...b, late: 'sized' } : b))

/** 全部が届いたときの、それぞれの上の端(ページの上からの px) */
export function fullTops(blocks: Block[]): number[] {
  let y = 0
  return blocks.map((b) => {
    const top = y
    y += b.h + b.gap
    return top
  })
}

/** 今届いているもの。html が届くと、あとから届くもの以外が描かれる */
export interface Arrived {
  html: boolean
  late: ReadonlySet<string>
}
export const NOTHING: Arrived = { html: false, late: new Set() }
export const htmlOnly = (): Arrived => ({ html: true, late: new Set() })
export const all = (blocks: Block[]): Arrived => ({ html: true, late: new Set(blocks.filter((b) => b.late).map((b) => b.key)) })

/** 大きさが分からないまま、まだ届いていないもの。場所を取らない */
const missing = (b: Block, arrived: Arrived) => b.late === 'unsized' && !arrived.late.has(b.key)

/** それぞれのブロックが、全部届いたときの場所から、どれだけ上にずれて描かれているか(px。0 か、マイナス) */
export function shifts(blocks: Block[], arrived: Arrived): number[] {
  let up = 0
  return blocks.map((b) => {
    const now = -up
    if (missing(b, arrived)) up += b.h + b.gap
    return now
  })
}

/** 今の、それぞれの上の端 */
export function topsNow(blocks: Block[], arrived: Arrived): number[] {
  const full = fullTops(blocks)
  return shifts(blocks, arrived).map((s, i) => full[i] + s)
}

/** 何が見えているか。描かれていない、場所だけ空けてある、描かれている */
export type Look = 'none' | 'reserved' | 'drawn'
export function looks(blocks: Block[], arrived: Arrived): Look[] {
  return blocks.map((b) => {
    if (!arrived.html) return 'none'
    if (!b.late || arrived.late.has(b.key)) return 'drawn'
    return b.late === 'sized' ? 'reserved' : 'none'
  })
}

/** ページの上から y の場所に描かれているブロック。なければ null */
export function under(blocks: Block[], arrived: Arrived, y: number): string | null {
  const tops = topsNow(blocks, arrived)
  const seen = looks(blocks, arrived)
  const i = blocks.findIndex((b, k) => seen[k] === 'drawn' && y >= tops[k] && y < tops[k] + b.h)
  return i < 0 ? null : blocks[i].key
}

/** key のブロックの、今のまん中の高さ。指を下ろす場所 */
export function middle(blocks: Block[], arrived: Arrived, key: string): number {
  const i = blocks.findIndex((b) => b.key === key)
  return topsNow(blocks, arrived)[i] + blocks[i].h / 2
}

/** 全部のブロックを並べたときの、ページの高さ */
export const pageHeight = (blocks: Block[]) => blocks.reduce((sum, b) => sum + b.h + b.gap, 0)
