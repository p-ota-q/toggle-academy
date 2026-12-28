// 画面から直接 DB に頼むアプリの、DB の答え方。
// DB はリクエストの「条件」のとおりに行を返す。行ごとの決まり(行レベルセキュリティ)が有効なら、その前に、決まりに合わない行を外す。
// 画面の絵は、ここで計算した結果だけを見せる(台本にしない)。

export type Who = 'you' | 'a' | 'b'
export const NAME: Record<Who, string> = { you: 'あなた', a: 'Aさん', b: 'Bさん' }

export interface Row {
  id: string
  /** 行の持ち主。全員向けの行は null */
  owner: Who | null
  text: string
  /** 金額などの、行の右に出る短い札 */
  note?: string
}

/** 行ごとの決まり。none は決まりを書いていない */
export type Policy = 'none' | 'login' | 'owner' | 'everyone'
export const POLICY_TEXT: Record<Policy, string> = {
  none: 'なし',
  login: 'ログインしていれば読める',
  owner: '持ち主 = ログインした人',
  everyone: 'だれでも読める',
}

export interface Table {
  name: string
  rows: Row[]
  /** 行ごとの決まりが、有効になっているか */
  enabled: boolean
  policy: Policy
}

export interface Request {
  table: string
  /** ログインしているアカウント。ログインしていなければ null */
  login: Who | null
  /** 条件「持ち主 = だれ」。消したら null */
  where: Who | null
}

export type Fate = 'sent' | 'rule' | 'where'
export interface Answer {
  /** 返した行 */
  rows: Row[]
  /** 行ごとの運命。sent は返した、rule は決まりで外した、where は条件に合わなかった */
  fate: Record<string, Fate>
}

/** 決まりが、その行をこのログインに読ませるか */
export function allows(policy: Policy, row: Row, login: Who | null): boolean {
  if (policy === 'everyone') return true
  if (policy === 'login') return login !== null
  if (policy === 'owner') return login !== null && row.owner === login
  // 有効なのに許す決まりがなければ、だれにも読ませない
  return false
}

export function answer(table: Table, req: Request): Answer {
  const fate: Record<string, Fate> = {}
  const rows: Row[] = []
  for (const row of table.rows) {
    if (table.enabled && !allows(table.policy, row, req.login)) fate[row.id] = 'rule'
    else if (req.where !== null && row.owner !== req.where) fate[row.id] = 'where'
    else {
      fate[row.id] = 'sent'
      rows.push(row)
    }
  }
  return { rows, fate }
}

/** 家計簿の「支出」の表。DB には全員の行が入っている */
export const SPENDING: Row[] = [
  { id: 's1', owner: 'you', text: '昼ごはん', note: '800円' },
  { id: 's2', owner: 'a', text: '本', note: '1,500円' },
  { id: 's3', owner: 'you', text: '電車', note: '220円' },
  { id: 's4', owner: 'b', text: '美容院', note: '4,000円' },
]

export const spending = (enabled: boolean, policy: Policy): Table => ({ name: '支出', rows: SPENDING, enabled, policy })

/** あとから足した表。どれにも決まりを書いたが、メモだけは有効にしていない */
export const ADDED: Table[] = [
  spending(true, 'owner'),
  {
    name: 'メモ',
    rows: [
      { id: 'm1', owner: 'you', text: '家賃を払う' },
      { id: 'm2', owner: 'a', text: '病院の予約' },
      { id: 'm3', owner: 'b', text: '貯金の目標' },
    ],
    enabled: false,
    policy: 'owner',
  },
  {
    name: 'お知らせ',
    rows: [{ id: 'n1', owner: null, text: '新しい機能が増えました' }],
    enabled: true,
    policy: 'everyone',
  },
]

/** 行の持ち主が、見ている人と別の人か */
export const others = (rows: Row[], me: Who) => rows.filter((r) => r.owner !== null && r.owner !== me)
