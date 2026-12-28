// 共用のキャッシュの動きの計算。画面から切り離して、テストで確かめる。
// 名前、住所、品物、時間は、説明のための架空のもの。

export type Who = 'a' | 'b'

export const PERSON: Record<Who, { name: string; address: string; cart: string; order: string }> = {
  a: { name: '青木', address: 'かもめ市 みなと町 3-1', cart: 'コーヒー豆 2袋', order: '注文 コーヒー豆 2袋' },
  b: { name: '坂本', address: 'つばめ市 ひばり台 8-5', cart: '紅茶の葉 1缶', order: '注文 紅茶の葉 1缶' },
}

/** お店のページ */
export type Page = 'mypage' | 'cart' | 'product' | 'order'
export const URL_OF: Record<Page, string> = {
  mypage: '/mypage',
  cart: '/cart',
  product: '/items/beans',
  order: '/order/confirm',
}
export const TITLE: Record<Page, string> = { mypage: 'マイページ', cart: 'カート', product: 'コーヒー豆', order: '注文の確認' }
/** 開く人によって中身が変わるページか */
export const PERSONAL: Record<Page, boolean> = { mypage: true, cart: true, product: false, order: true }

/** ページの中身。人によって変わらないページは、だれが開いても同じ */
export function content(page: Page, owner: Who): string[] {
  const p = PERSON[owner]
  if (page === 'mypage') return [`${p.name} 様`, p.address]
  if (page === 'cart') return [`${p.name} 様`, p.cart]
  if (page === 'order') return [p.order, `お届け先 ${p.address}`]
  return ['980円', '在庫あり']
}

/** リクエストのうち、キャッシュキーに使う部分 */
export type Part = 'url' | 'cookie'
export interface Request {
  who: Who
  page: Page
}
/** リクエストから、キャッシュキーを作る */
export function keyOf(req: Request, parts: readonly Part[]) {
  return parts.map((p) => (p === 'url' ? URL_OF[req.page] : `Cookie ${PERSON[req.who].name}`)).join(' + ')
}

/** サーバーがページを作るのにかかる時間と、写しから返すときの時間(秒) */
export const BUILD = 0.8
export const HIT = 0.05

/** キャッシュの作り */
export interface Setup {
  /** キャッシュキーに使う部分 */
  key: readonly Part[]
  /** 写しを使ってよい秒数。null は期限なし */
  ttl: number | null
  /** 共用のキャッシュに置かないページ */
  skip: readonly Page[]
  /** 置き場所。どちらでも、だれのリクエストも受ける共用のキャッシュ */
  place: 'front' | 'inside'
}
export const FIRST: Setup = { key: ['url'], ttl: null, skip: [], place: 'front' }

export interface Copy {
  key: string
  page: Page
  /** 写したページを作ったときの、リクエストの人。人によって変わらないページでも、だれのリクエストで作ったかは残す */
  madeFor: Who
  /** 写した時刻(秒) */
  at: number
}
export interface Step {
  who: Who
  page: Page
  /** 開いた時刻(秒) */
  at: number
  from: 'cache' | 'server'
  /** 画面に出た中身。だれの情報か */
  shownFor: Who
  seconds: number
  /** この開き方で写しを置いたか */
  stored: boolean
  /** 写しから返したとき、期限の残り(秒)。期限なしなら null */
  left: number | null
}

/** 別の人の情報が、その人の画面に出たか。人によって変わらないページなら、だれのリクエストで作った写しでも困らない */
export const leaked = (s: Step) => PERSONAL[s.page] && s.shownFor !== s.who

/** 人が順にページを開く。キャッシュは、キャッシュキーが同じ写しがあれば(期限の中なら)、それを返す */
export function play(setup: Setup, visits: readonly { who: Who; page: Page; at: number }[]) {
  const copies = new Map<string, Copy>()
  let built = 0
  const steps: Step[] = visits.map(({ who, page, at }) => {
    const key = keyOf({ who, page }, setup.key)
    const copy = copies.get(key)
    const fresh = copy && (setup.ttl === null || at - copy.at < setup.ttl)
    if (copy && fresh) {
      return { who, page, at, from: 'cache', shownFor: copy.madeFor, seconds: HIT, stored: false, left: setup.ttl === null ? null : setup.ttl - (at - copy.at) }
    }
    built += 1
    const store = !setup.skip.includes(page)
    if (store) copies.set(key, { key, page, madeFor: who, at })
    return { who, page, at, from: 'server', shownFor: who, seconds: BUILD, stored: store, left: null }
  })
  return { steps, built, copies: [...copies.values()] }
}

/** 坂本さんが、青木さんの何秒後に開くか(直す場面) */
export const LATER = 20

/** 直し方の選びかた */
export type Fix = 'ttl' | 'inside' | 'skip'
export const FIXES: Record<Fix, Setup> = {
  ttl: { ...FIRST, ttl: 60 },
  inside: { ...FIRST, place: 'inside' },
  skip: { ...FIRST, skip: ['mypage'] },
}
/** 青木さんが開き、坂本さんが少しあとに開く */
export const twoPeople = (page: Page, later = LATER) => [
  { who: 'a' as const, page, at: 0 },
  { who: 'b' as const, page, at: later },
]

/** キャッシュキーの選びかたで、青木さんの写しが坂本さんに渡るか */
export function sameKey(parts: readonly Part[], page: Page = 'mypage') {
  return keyOf({ who: 'a', page }, parts) === keyOf({ who: 'b', page }, parts)
}

/** 共用のキャッシュに置いてよいか(選ぶ場面)。坂本さんに青木さんの情報が出なければよい */
export const PICKS = ['cart', 'product', 'order'] as const
export const safeToShare = (page: Page) => !play(FIRST, twoPeople(page)).steps.some(leaked)
