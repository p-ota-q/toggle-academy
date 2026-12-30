// 小さなお店の DB。会員の表と注文の表を、注文の「注文者」の欄に書いた値でつなぐ。
// つながりは DB の中に線としてしまってあるのではなく、見るたびに「注文者の欄と同じ値の会員の行」を探し直して決まる。
// その探し方を、画面と同じ計算でテストする。

/** 注文者の欄に書くもの。name は名前だけ、nameBirth は名前と誕生日、email はメールアドレス、no は会員番号 */
export type Key = 'name' | 'nameBirth' | 'email' | 'no'

export interface Member {
  /** 会員番号。入会の順にお店が付け、あとから変えない */
  no: number
  name: string
  birthday: string
  email: string
  /** 絵の中で、この人を見分ける色の名前 */
  who: 'first' | 'second'
}
export interface Order {
  item: string
  /** 実際に頼んだ人の会員番号。DB はこれを知らない(注文者の欄に書いた値しか持たない) */
  by: number
  /** 注文者の欄に書いた値。頼んだときの会員の行から写す */
  written: string
}
export interface Month {
  label: string
  /** 時の帯に出す短い出来事 */
  event: string
  members: Member[]
  /** この月までに入った注文(書いた値は、まだ決めていない) */
  orders: { item: string; by: number }[]
}

const FIRST: Member = { no: 1, name: '佐藤 恵', birthday: '4月8日', email: 'megu@mail.test', who: 'first' }
const SECOND: Member = { no: 2, name: '佐藤 恵', birthday: '11月3日', email: 'kei@mail.test', who: 'second' }
export const NEW_NAME = '鈴木 恵'
export const NEW_EMAIL = 'megu.s@mail.test'

const APRIL_ORDERS = [
  { item: '傘', by: 1 },
  { item: '本', by: 1 },
]
const JUNE_ORDERS = [...APRIL_ORDERS, { item: '靴', by: 2 }]

/** 4月から12月まで、月ごとの会員の表と注文 */
export const MONTHS: Month[] = [
  { label: '4月', event: '入会・注文', members: [FIRST], orders: APRIL_ORDERS },
  { label: '6月', event: '同じ名前の人', members: [FIRST, SECOND], orders: JUNE_ORDERS },
  { label: '9月', event: '名字が変わる', members: [{ ...FIRST, name: NEW_NAME }, SECOND], orders: JUNE_ORDERS },
  { label: '12月', event: 'メールを変える', members: [{ ...FIRST, name: NEW_NAME, email: NEW_EMAIL }, SECOND], orders: JUNE_ORDERS },
]

/** 会員の行から、注文者の欄に書く値を作る */
export function keyOf(m: Member, key: Key): string {
  if (key === 'name') return m.name
  if (key === 'nameBirth') return `${m.name}・${m.birthday}`
  if (key === 'email') return m.email
  return String(m.no)
}

/** 注文が入った月 */
const placedIn = (item: string) => MONTHS.findIndex((mo) => mo.orders.some((o) => o.item === item))

/** month の時点の注文の表。注文者の欄には、頼んだ月の会員の行から写した値が入っている(あとで会員の行が変わっても、写した値は変わらない) */
export function ordersAt(month: number, key: Key): Order[] {
  return MONTHS[month].orders.map((o) => {
    const then = MONTHS[placedIn(o.item)].members.find((m) => m.no === o.by)!
    return { ...o, written: keyOf(then, key) }
  })
}

/** 1件の注文が、会員の表のどの行につながるか。注文者の欄と同じ値の行を全部探す(マイページを開くたびに、こう探す) */
export const linksOf = (order: Order, members: Member[], key: Key) => members.filter((m) => keyOf(m, key) === order.written).map((m) => m.no)

export interface Link {
  item: string
  by: number
  /** つながった会員番号。0件ならどこにもつながらない。2件以上なら、だれの注文か決められない */
  to: number[]
}
export function linksAt(month: number, key: Key): Link[] {
  const { members } = MONTHS[month]
  return ordersAt(month, key).map((o) => ({ item: o.item, by: o.by, to: linksOf(o, members, key) }))
}

/** 会員ごとの、マイページに出る注文 */
export function myPage(month: number, key: Key, no: number): string[] {
  return linksAt(month, key)
    .filter((l) => l.to.includes(no))
    .map((l) => l.item)
}

/** どの注文も、頼んだ本人だけにつながっているか */
export const allRight = (month: number, key: Key) => linksAt(month, key).every((l) => l.to.length === 1 && l.to[0] === l.by)

/** 4月から12月まで流したときの、月ごとの ○× */
export const verdicts = (key: Key) => MONTHS.map((_, i) => allRight(i, key))
