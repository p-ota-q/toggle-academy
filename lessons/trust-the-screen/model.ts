// 画面のチェックと、サーバーのチェック。絵の中で起きることは、全部ここで計算する(main.ts は描くだけ)。
// お店はどれも架空。値段と在庫はお店の DB にあり、注文のリクエストには商品と個数だけを書く(値段はサーバーが DB から取る)

/* ---------- ケーキ屋の注文(場面1〜5) ---------- */

export type Item = 'cake' | 'cookie'
export const ITEMS: Item[] = ['cake', 'cookie']
export const NAME: Record<Item, string> = { cake: 'ケーキ', cookie: '焼き菓子' }
/** お店の DB にある値段(円) */
export const PRICE: Record<Item, number> = { cake: 3600, cookie: 600 }
/** お店の DB にある、焼き菓子の在庫(個) */
export const STOCK = 10
/** 画面にもサーバーにも使う、個数の決まり */
export const MIN = 0
export const MAX = 5

export type Counts = Record<Item, number>
/** 注文のリクエスト。送る人が中身を書く。from は「どこから送ったか」として送る人が書く値 */
export interface Request {
  counts: Counts
  from?: string
}

export const inRange = (n: number) => Number.isInteger(n) && n >= MIN && n <= MAX

/** 画面の「1つ減らす」。画面のチェックがあれば、0〜5 の外には出さずに止める */
export function screenStep(n: number, delta: number, guard: boolean): { n: number; blocked: boolean } {
  const next = n + delta
  if (guard && !inRange(next)) return { n, blocked: true }
  return { n: next, blocked: false }
}

/** サーバーの入口で確かめること。none は確かめない */
export type ServerCheck = 'none' | 'counts' | 'from'
/** お店の画面から送ったときに、お店の画面が書く「送り元」 */
export const SHOP_SCREEN = 'お店の画面'

export interface Line {
  item: Item
  price: number
  qty: number
  sub: number
}
export interface Result {
  /** 受け付けたか */
  ok: boolean
  /** サーバーの返事の番号。200 は受け付けた、400 はリクエストの中身がおかしいので断った */
  status: 200 | 400
  /** 断ったときの理由 */
  reason?: string
  /** 計算した行(断ったときは空) */
  lines: Line[]
  total: number | null
  /** 注文のあとの焼き菓子の在庫 */
  stock: number
}

export function serve(req: Request, check: ServerCheck): Result {
  const refuse = (reason: string): Result => ({ ok: false, status: 400, reason, lines: [], total: null, stock: STOCK })
  if (check === 'counts' && !ITEMS.every((i) => inRange(req.counts[i]))) return refuse(`個数は${MIN}〜${MAX}で送ってください`)
  if (check === 'from' && req.from !== SHOP_SCREEN) return refuse('お店の画面から送ってください')
  // 値段は DB から取り、個数は届いたリクエストのものを使う
  const lines = ITEMS.map((item) => ({ item, price: PRICE[item], qty: req.counts[item], sub: PRICE[item] * req.counts[item] }))
  const total = lines.reduce((sum, l) => sum + l.sub, 0)
  return { ok: true, status: 200, lines, total, stock: STOCK - req.counts.cookie }
}

/** 場面1で、画面から送る注文 */
export const FROM_SCREEN: Request = { counts: { cake: 1, cookie: 0 }, from: SHOP_SCREEN }
/** 画面を通さずに、道具で作って送る注文 */
export const DIRECT: Request = { counts: { cake: 1, cookie: -3 } }
/** 「お店の画面から」と、道具で書きこんだ注文 */
export const DIRECT_FORGED: Request = { ...DIRECT, from: SHOP_SCREEN }

/* ---------- 誕生日ケーキの注文(場面6) ---------- */

export type Field = 'qty' | 'day' | 'candles'
export const FIELDS: Field[] = ['qty', 'day', 'candles']
export interface Cake {
  qty: number
  /** 受け取る日。今日から何日後か(-1 は昨日) */
  day: number
  candles: number
}
export const CAKE_PRICE = 4200
export const CANDLE_STOCK = 200
export const CAKE_SCREEN: Cake = { qty: 1, day: 1, candles: 3 }

export interface Rule {
  label: string
  /** 画面に出す決まり */
  screen: string
  /** サーバーのコードで確かめるときの1行 */
  server: string
  ok(c: Cake): boolean
}
export const RULES: Record<Field, Rule> = {
  qty: { label: '個数', screen: '1〜5個', server: '個数が1〜5でなければ断る', ok: (c) => Number.isInteger(c.qty) && c.qty >= 1 && c.qty <= 5 },
  day: { label: '受け取り', screen: '明日以降', server: '受け取りが明日より前なら断る', ok: (c) => Number.isInteger(c.day) && c.day >= 1 },
  candles: { label: 'ろうそく', screen: '0〜10本', server: 'ろうそくが0〜10本でなければ断る', ok: (c) => Number.isInteger(c.candles) && c.candles >= 0 && c.candles <= 10 },
}
/** このお店のサーバーが確かめていること。ろうそくの本数は確かめていない */
export const SERVER_CHECKS: Field[] = ['qty', 'day']
/** 画面を通さずに送る、決まりを1つだけ外した注文 */
export const BAD: Record<Field, Cake> = {
  qty: { ...CAKE_SCREEN, qty: -3 },
  day: { ...CAKE_SCREEN, day: -1 },
  candles: { ...CAKE_SCREEN, candles: 999 },
}

export interface CakeResult {
  ok: boolean
  status: 200 | 400
  /** 断ったときの、引っかかった決まり */
  failed?: Field
  total: number | null
  /** 注文のあとの、ろうそくの在庫 */
  candlesLeft: number
}
export function serveCake(c: Cake, checks: Field[] = SERVER_CHECKS): CakeResult {
  for (const f of checks) if (!RULES[f].ok(c)) return { ok: false, status: 400, failed: f, total: null, candlesLeft: CANDLE_STOCK }
  return { ok: true, status: 200, total: CAKE_PRICE * c.qty, candlesLeft: CANDLE_STOCK - c.candles }
}
/** 画面を通さずに送ると、すり抜ける決まり(画面にはあるのに、サーバーにない) */
export const slipsThrough = (f: Field) => serveCake(BAD[f]).ok

/* ---------- 表示 ---------- */

/** 数を、桁区切りとマイナス記号(−)付きで書く */
export const num = (n: number) => (n < 0 ? `−${Math.abs(n).toLocaleString('ja-JP')}` : n.toLocaleString('ja-JP'))
export const yen = (n: number) => `${num(n)}円`
export function dayLabel(d: number) {
  if (d === -1) return '昨日'
  if (d === 0) return '今日'
  if (d === 1) return '明日'
  return d < 0 ? `${-d}日前` : `${d}日後`
}
export function fieldValue(f: Field, c: Cake) {
  if (f === 'qty') return `${num(c.qty)}個`
  if (f === 'day') return dayLabel(c.day)
  return `${num(c.candles)}本`
}
