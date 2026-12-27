// 画面の値段を書きかえたとき、どこが変わり、サーバーがいくらで注文を受けるか。
// 画面(DOM)はスマホの中の写しで、サーバーの DB とは別のもの。サーバーが受け取るのは、届いた注文(リクエスト)に書いてあることだけ。
// 金額を決めるのは、サーバーが計算に使った値。その値がどこから来たか(注文か、DB か)で、結果が決まる。

export const ITEM = 'いちご大福'

/** お店の DB。お客さんのスマホからは見えない */
export const DB = {
  price: { [ITEM]: 300 } as Record<string, number>,
  coupon: { '1225': 50 } as Record<string, number>,
}

/** スマホに届いて、ブラウザが組み立てた画面(の写し) */
export interface Page {
  item: string
  price: number
  /** 開発者ツールで書きかえたか */
  edited: boolean
}

/** スマホからサーバーへ送る注文(リクエストの中身) */
export interface Order {
  item: string
  qty: number
  /** このお店の画面は、注文に値段も書いて送る */
  price?: number
  discount?: number
  coupon?: string
  /** 画面を通さずに作った注文か */
  direct?: boolean
}

/** サーバーからページを開く。届くのは DB の値段で作った写し */
export const openPage = (): Page => ({ item: ITEM, price: DB.price[ITEM], edited: false })

/** 開発者ツールで、手元の写しの値段を書きかえる。サーバーの DB には何も送らない */
export const editPrice = (page: Page, price: number): Page => ({ ...page, price, edited: true })

/** 更新する。サーバーから写しが届き直すので、書きかえは消える */
export const reload = (): Page => openPage()

/** 画面の「買う」。このお店の画面は、画面に出ている値段を注文に書いて送る */
export const orderFrom = (page: Page): Order => ({ item: page.item, qty: 1, price: page.price })

/** サーバーが金額を決めるやり方 */
export type Rule = 'trust' | 'db' | 'discount' | 'coupon'

/** 値の出どころ。order はスマホから届いた注文(送る人が書ける)、db はお店の DB */
export type From = 'order' | 'db'
/** どこの値かを示す。order なら注文の行の名前、db なら DB の行(price か coupon) */
export interface Token {
  name: string
  from: From
  row: string
}
export type Part = string | Token

const t = (name: string, from: From, row: string): Token => ({ name, from, row })
const ORDER_PRICE = t('注文の値段', 'order', '値段')
const ORDER_QTY = t('注文の個数', 'order', '個数')
const ORDER_OFF = t('注文の割引額', 'order', '割引額')
const ORDER_COUPON = t('注文のクーポン番号', 'order', 'クーポン')
const DB_PRICE = t('DBの値段', 'db', 'price')
const DB_COUPON = t('DBの割引額', 'db', 'coupon')

/** 計算のしかた(コードを日本語で書いたもの)。1行ずつ、文字と値の名前を並べる。
 *  「注文の」は届いたリクエストから、「DBの」はお店の DB から取る */
export const CODE: Record<Rule, Part[][]> = {
  trust: [['合計 = ', ORDER_PRICE, ' × ', ORDER_QTY]],
  db: [['合計 = ', DB_PRICE, ' × ', ORDER_QTY]],
  discount: [['合計 = ', DB_PRICE, ' × ', ORDER_QTY, ' − ', ORDER_OFF]],
  coupon: [
    ['割引 = ', DB_COUPON, '[', ORDER_COUPON, ']'],
    ['合計 = ', DB_PRICE, ' × ', ORDER_QTY, ' − 割引'],
  ],
}
/** コードを文字だけにする(テストと読み上げのため) */
export const codeText = (rule: Rule) => CODE[rule].map((line) => line.map((p) => (typeof p === 'string' ? p : p.name)).join(''))

export interface Result {
  /** 受け付けた金額。計算できなければ null */
  total: number | null
  /** 計算に使った値 */
  used: Token[]
  /** 数で書いた計算 */
  math: string
  /** サーバーが断ったときの理由 */
  refused?: string
}

/** サーバーが注文を受け取って、金額を決める */
export function charge(rule: Rule, order: Order): Result {
  const known = DB.price[order.item]
  if (known === undefined) return { total: null, used: [], math: '', refused: 'DB にない商品' }
  const qty = order.qty
  if (rule === 'trust') {
    const price = order.price ?? 0
    return { total: price * qty, used: [ORDER_PRICE, ORDER_QTY], math: `${price} × ${qty}` }
  }
  const base = known * qty
  if (rule === 'db') return { total: base, used: [DB_PRICE, ORDER_QTY], math: `${known} × ${qty}` }
  if (rule === 'discount') {
    const off = order.discount ?? 0
    return { total: base - off, used: [DB_PRICE, ORDER_QTY, ORDER_OFF], math: `${known} × ${qty} − ${off}` }
  }
  // クーポンは番号だけを受け取り、いくら引くかは DB で引く。DB にない番号なら、引かない
  const off = DB.coupon[order.coupon ?? ''] ?? 0
  return { total: base - off, used: [ORDER_COUPON, DB_COUPON, DB_PRICE, ORDER_QTY], math: `${known} × ${qty} − ${off}` }
}

/** 最後の場面で、3つのコードに送る注文。画面を書きかえた人が、値段も割引額もクーポン番号も好きに書いた */
export const TAMPERED: Order = { item: ITEM, qty: 1, price: 1, discount: 299, coupon: '999' }

/** 注文の行。画面に出す順 */
export function orderLines(order: Order): [string, string][] {
  const rows: [string, string][] = [
    ['商品', order.item],
    ['個数', String(order.qty)],
  ]
  if (order.price !== undefined) rows.push(['値段', String(order.price)])
  if (order.discount !== undefined) rows.push(['割引額', String(order.discount)])
  if (order.coupon !== undefined) rows.push(['クーポン', order.coupon])
  return rows
}
