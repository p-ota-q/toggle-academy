// サーバーの係(コードの行)を、本当に1行ずつ動かす計算。画面は、この結果を見せるだけにする。
// 台本ではなく、行の中身で結果が決まるようにして、テスト(model.test.ts)で確かめる。

export type Person = 'あなた' | 'Bさん' | 'Cさん' | 'Dさん'
/** 学ぶ人。名札(ログイン)は、いつもこの人 */
export const ME: Person = 'あなた'

export interface Order {
  id: number
  owner: Person
  item: string
  place: string
  canceled: boolean
  moved: boolean
}

/** お店の DB。番号は、来た順に1つずつ増える。例はすべて架空のもの */
export const makeDb = (): Order[] =>
  [
    { id: 1022, owner: 'Cさん' as Person, item: '本 3冊', place: 'すずらん町 7-1' },
    { id: 1023, owner: 'Bさん' as Person, item: '花束 1つ', place: 'かえで町 4-5' },
    { id: 1024, owner: ME, item: 'ケーキ 2個', place: 'みどり町 1-2' },
    { id: 1025, owner: 'Dさん' as Person, item: 'くつ 1足', place: 'ひのき町 3-8' },
  ].map((o) => ({ ...o, canceled: false, moved: false }))

/** 行のしていること */
export type Kind =
  | 'login' // 名札がなければ断る
  | 'find' // 番号だけで探す
  | 'findMine' // 番号と、名札の人の両方で探す
  | 'mustOwn' // 取り出した注文の持ち主と、名札の人を比べる
  | 'mustExist' // 見つからなければ断る
  | 'show' // 返す
  | 'cancel' // 取り消す
  | 'move' // 届け先を書きかえる

export interface Line {
  code: string
  /** 「?」で開く、この行の意味 */
  explain: string
  kind: Kind
}

export interface Handler {
  /** 係の名前 */
  name: string
  route: string
  /** 頼みのアドレス。:id に番号が入る */
  path: (id: number) => string
  lines: Line[]
}

export interface Request {
  id: number
  /** 頼みに付いてきた名札の人。名札がなければ null */
  user: Person | null
}

/** 1行を動かした記録 */
export interface Step {
  line: number
  /** この行を通りぬけたか。false なら、ここで断って終わった */
  pass: boolean
  /** 探した結果。探す行のときだけ。見つからなければ null */
  found?: Order | null
  /** 持ち主と名札の人を比べた行のとき */
  compare?: { owner: Person; user: Person | null; same: boolean }
  /** 番号は合ったが、持ち主が違って外れた注文(番号と持ち主で探したとき) */
  skipped?: Order
}

export interface Outcome {
  status: 200 | 401 | 404
  steps: Step[]
  /** 返した、取り消した、書きかえた注文 */
  order?: Order
  did?: 'show' | 'cancel' | 'move'
  /** 動かしたあとの DB。元の DB は変えない */
  db: Order[]
}

/** 係のコードを、1行ずつ動かす */
export function serve(handler: Handler, request: Request, before: Order[]): Outcome {
  const db = before.map((o) => ({ ...o }))
  const steps: Step[] = []
  let order: Order | null = null
  const end = (status: Outcome['status'], did?: Outcome['did']): Outcome => ({ status, steps, db, did, order: order ?? undefined })
  for (const [line, { kind }] of handler.lines.entries()) {
    switch (kind) {
      case 'login':
        if (!request.user) {
          steps.push({ line, pass: false })
          return end(401)
        }
        steps.push({ line, pass: true })
        break
      case 'find':
        order = db.find((o) => o.id === request.id) ?? null
        steps.push({ line, pass: true, found: order })
        break
      case 'findMine': {
        order = db.find((o) => o.id === request.id && o.owner === request.user) ?? null
        const skipped = order ? undefined : db.find((o) => o.id === request.id)
        steps.push({ line, pass: true, found: order, skipped })
        break
      }
      case 'mustOwn': {
        if (!order) {
          steps.push({ line, pass: false })
          return end(404)
        }
        const same = order.owner === request.user
        steps.push({ line, pass: same, compare: { owner: order.owner, user: request.user, same } })
        if (!same) {
          order = null // 断ったので、注文は返さない
          return end(404)
        }
        break
      }
      case 'mustExist':
        steps.push({ line, pass: Boolean(order) })
        if (!order) return end(404)
        break
      case 'show':
        steps.push({ line, pass: true })
        return order ? end(200, 'show') : end(404)
      case 'cancel':
        if (!order) return end(404)
        order.canceled = true
        steps.push({ line, pass: true })
        return end(200, 'cancel')
      case 'move':
        if (!order) return end(404)
        order.moved = true
        steps.push({ line, pass: true })
        return end(200, 'move')
    }
  }
  return end(order ? 200 : 404)
}

const LOGIN: Line = {
  code: 'if (!user) return 401',
  explain: 'user はログインしている人です。リクエストに付いてきたセッションから分かります。ログインしていなければ 401 を返して断ります。',
  kind: 'login',
}

/** 注文を見せる係。ログインは見ているが、だれの注文かは見ていない */
export const SHOW: Handler = {
  name: '注文を見せる処理',
  route: 'GET /orders/:id',
  path: (id) => `/orders/${id}`,
  lines: [
    LOGIN,
    {
      code: 'const order = db.find(id)',
      explain: 'id はアドレスの番号です。DB からその番号の注文を取り出します。',
      kind: 'find',
    },
    { code: 'return order', explain: '取り出した注文を、リクエストを送った人に返します。', kind: 'show' },
  ],
}

/** 持ち主を比べる行を足したもの */
export const OWNER_LINE: Line = {
  code: 'if (order.owner !== user) return 404',
  explain: '取り出した注文の持ち主(owner)と、ログインしている人(user)を比べます。!== は「同じではない」という意味で、違えば 404(見つかりません)を返して断ります。',
  kind: 'mustOwn',
}
export const SHOW_FIXED: Handler = { ...SHOW, lines: [SHOW.lines[0], SHOW.lines[1], OWNER_LINE, SHOW.lines[2]] }

/** 取り消す係。どの行も、持ち主を見ていない */
export const CANCEL: Handler = {
  name: '注文を取り消す処理',
  route: 'POST /orders/:id/cancel',
  path: (id) => `/orders/${id}/cancel`,
  lines: [
    LOGIN,
    {
      code: 'const order = db.find(id)',
      explain: 'DB から注文を探します。( ) の中の id(アドレスの番号)が探す条件です。',
      kind: 'find',
    },
    { code: 'db.cancel(order)', explain: '取り出した注文を取り消します。', kind: 'cancel' },
  ],
}

/** 届け先を変える係。探すときに、名札の人でも絞っている */
export const MOVE: Handler = {
  name: '届け先を変える処理',
  route: 'PUT /orders/:id/address',
  path: (id) => `/orders/${id}/address`,
  lines: [
    LOGIN,
    {
      code: 'const order = db.find(id, user)',
      explain: 'DB から注文を探します。( ) の中の id(アドレスの番号)と user(ログインしている人)の両方が探す条件です。',
      kind: 'findMine',
    },
    { code: 'if (!order) return 404', explain: '見つからなければ 404(見つかりません)を返して断ります。', kind: 'mustExist' },
    { code: 'order.address = newAddress', explain: '注文の届け先を新しい住所に書きかえます。', kind: 'move' },
  ],
}
