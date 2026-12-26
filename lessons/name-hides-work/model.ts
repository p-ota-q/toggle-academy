// このレッスンで起きることの計算。画面(main.ts)は、ここで計算した結果を見せるだけにする。
// 台本ではなく計算にしておくと、「どの行で、記録が書きかわったか」がうそにならない

export const PRICE = 5000
export const DISCOUNT = 500

/** お店の記録(DB)。関数の外にあって、関数が終わっても残る */
export interface Store {
  coupon: 'unused' | 'used'
  /** 記録を書きかえた回数 */
  writes: number
}
export const freshStore = (): Store => ({ coupon: 'unused', writes: 0 })

export const yen = (n: number) => `${n.toLocaleString('en-US')}円`

/** その行がしたこと。read: 読むだけ、test: 確かめるだけ、local: 関数の中の箱を変える、write: 外の記録を書きかえる、return: 答えを返す */
export type Effect = 'read' | 'test' | 'local' | 'write' | 'return'

export interface Line {
  code: string
  /** 字下げの深さ */
  depth: number
  effect?: Effect
  /** 「?」で開く、この行の意味 */
  explain?: string
}

/** 名前は「合計を取ってくる」なのに、中でクーポンを使用済みにしている getTotal */
export const getTotalLines: Line[] = [
  { code: 'function getTotal(カート) {', depth: 0 },
  {
    code: 'let 合計 = カート.商品の合計',
    depth: 1,
    effect: 'read',
    explain: 'カートの商品の合計(5,000円)を読んで、「合計」という箱に入れます。この箱は getTotal の中だけで使うものです。',
  },
  {
    code: 'if (クーポン.未使用) {',
    depth: 1,
    effect: 'test',
    explain: 'クーポンがまだ使われていないかを確かめます。「はい」のときだけ { } の中の2行が動きます。見るだけで何も変えません。',
  },
  {
    code: '合計 = 合計 - 500',
    depth: 2,
    effect: 'local',
    explain: '箱「合計」の中身から 500 を引いて入れ直します。変わるのはこの関数の中の箱だけです。',
  },
  {
    code: 'クーポン.使用済みにする()',
    depth: 2,
    effect: 'write',
    explain: 'クーポンの「使用済みにする」を呼ぶ行です。( ) が付いているので、これも関数の呼び出しです。',
  },
  { code: '}', depth: 1 },
  {
    code: 'return 合計',
    depth: 1,
    effect: 'return',
    explain: '箱「合計」の中身を答えとして、呼んだ所へ返します。',
  },
  { code: '}', depth: 0 },
]

/** 1行を動かしたときの記録 */
export interface Trace {
  line: number
  effect: Effect
  /** そのあとの、箱「合計」の中身 */
  local?: number
  /** if で確かめた結果 */
  yes?: boolean
  returned?: number
}

/** getTotal を上から動かす。upTo を付けると、その行まで動かして止める(その行が何をするかを見るため)。store は書きかわる */
export function runGetTotal(store: Store, upTo = getTotalLines.length - 1): { trace: Trace[]; total?: number } {
  const trace: Trace[] = []
  let local = 0
  let skip = false
  for (let i = 0; i <= upTo && i < getTotalLines.length; i++) {
    const { effect, depth } = getTotalLines[i]
    if (skip && depth >= 2) continue
    if (!effect) continue
    if (effect === 'read') local = PRICE
    if (effect === 'test') {
      const yes = store.coupon === 'unused'
      skip = !yes
      trace.push({ line: i, effect, yes })
      continue
    }
    if (effect === 'local') local -= DISCOUNT
    if (effect === 'write') {
      store.coupon = 'used'
      store.writes += 1
    }
    if (effect === 'return') {
      trace.push({ line: i, effect, returned: local })
      return { trace, total: local }
    }
    trace.push({ line: i, effect, local })
  }
  return { trace }
}

/** 書きかえの行を外した getTotal。答えを返すだけ */
export const pureTotal = (store: Store) => (store.coupon === 'unused' ? PRICE - DISCOUNT : PRICE)

/* ---- 場面1と2: 2つの画面が、それぞれ getTotal を呼ぶ ---- */

export type Screen = 'cart' | 'confirm'
export const SCREEN_NAME: Record<Screen, string> = { cart: 'カート', confirm: '注文の確認' }

/** 画面を開いたときに出る金額。getTotal は書きかえるので、開いた順で結果が変わる */
export function openScreens(order: Screen[]) {
  const store = freshStore()
  const shown = order.map((screen) => {
    const total = runGetTotal(store).total ?? 0
    return { screen, total, couponAfter: store.coupon, writes: store.writes }
  })
  return { shown, store }
}

/** 呼ぶ側のコード。画面ごとに2行 */
export interface CallerLine {
  screen: Screen
  code: string
  kind: 'call' | 'show'
  explain: string
}
export const callerLines: CallerLine[] = (['cart', 'confirm'] as const).flatMap((screen) => [
  {
    screen,
    code: 'const 合計 = getTotal(カート)',
    kind: 'call' as const,
    explain: 'getTotal を呼んで、返ってきた答えを「合計」という箱に入れます。get は「取ってくる」、total は「合計」という意味の英語です。',
  },
  {
    screen,
    code: '表示(合計)',
    kind: 'show' as const,
    explain: '箱「合計」の中身を画面に出します。表示 も関数です。この例の 表示 は中を確かめてあり、画面に出すだけだと分かっています。',
  },
])

/** 呼ぶ側を1行ずつ動かす。i 行目を動かした結果 */
export function stepCallers(store: Store, i: number, last: number) {
  const line = callerLines[i]
  if (line.kind === 'show') return { total: last, wrote: false }
  const before = store.writes
  const total = runGetTotal(store).total ?? 0
  return { total, wrote: store.writes > before }
}

/* ---- 場面4: 外した書きかえの行を、どこに置くか ---- */

export type Place = 'cart' | 'confirm' | 'order'
export const PATH: Place[] = ['cart', 'confirm', 'order']

export interface Visit {
  place: Place
  /** 画面に出た金額。order のときは、注文した金額 */
  total: number
  /** ここで書きかえたか */
  wrote: boolean
  couponAfter: Store['coupon']
}

/** お客さんが、カート → 注文の確認 → 「注文する」と進む。書きかえの行は、表示や注文のあとに置く */
export function shopWith(place: Place) {
  const store = freshStore()
  const visits: Visit[] = PATH.map((at) => {
    const total = pureTotal(store)
    const wrote = at === place
    if (wrote) {
      store.coupon = 'used'
      store.writes += 1
    }
    return { place: at, total, wrote, couponAfter: store.coupon }
  })
  const ordered = visits.at(-1)!.total
  return { visits, ordered, store, discounted: ordered === PRICE - DISCOUNT }
}

/* ---- 場面5: 初めて見るコードで、まず何を聞くか ---- */

export interface Member {
  /** いつもの届け先 */
  usual: string
}
export const HOME = '自宅'
export const PARENTS = '実家'
export const SHIPPING: Record<string, number> = { [HOME]: 600, [PARENTS]: 800 }

export const checkShippingLines: Line[] = [
  { code: 'function checkShipping(届け先) {', depth: 0 },
  {
    code: '会員.いつもの届け先 = 届け先',
    depth: 1,
    effect: 'write',
    explain: '会員の記録にある「いつもの届け先」を、渡された届け先で書きかえます。次の注文から、ここに届きます。',
  },
  {
    code: 'return 送料(届け先)',
    depth: 1,
    effect: 'return',
    explain: '届け先までの送料を答えとして返します。',
  },
  { code: '}', depth: 0 },
]

/** 「送料を見る」画面で、実家までの送料を調べる */
export function checkShipping(member: Member, to: string) {
  member.usual = to
  return SHIPPING[to]
}

export interface Question {
  id: 'trust' | 'ask' | 'rename'
  label: string
  right: boolean
}
export const questions: Question[] = [
  { id: 'trust', label: '「check」なので、確かめるだけですね', right: false },
  { id: 'ask', label: '答えを返すだけですか。何かを書きかえますか？', right: true },
  { id: 'rename', label: '「表示」を show という名前にしませんか', right: false },
]
