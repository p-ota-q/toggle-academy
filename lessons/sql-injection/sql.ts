// DB が、届いた SQL の文を左から読み、どこが命令でどこが値かを決めるところを、小さく作り直したもの。
// 画面の絵(main.ts)は、ここで決まった読み方と結果を、そのまま色と動きにする。

/** 会員の表の1行。名前は会員が自分で付けた呼び名(架空) */
export interface Member {
  name: string
  /** 検索の結果に出してよいと、会員が決めたか */
  open: boolean
}
export const MEMBERS: Member[] = [
  { name: 'ken', open: true },
  { name: "ken's", open: true },
  { name: 'みき', open: true },
  { name: 'そら', open: false },
  { name: 'りく', open: false },
]

/** 検索欄に書かれる文字 */
export const PLAIN = 'ken'
export const APOSTROPHE = "ken's"
export const CRAFTED = "ken' OR 'あ' = 'あ"

/** サーバーのコードが組み立てる SQL。入力を、命令の文にそのままつなぐ形 */
export const JOINED = { before: "SELECT 名前 FROM 会員 WHERE 公開 = 'はい' AND 名前 = '", after: "'" }
/** 値の場所を ? にしておき、入力は別に渡す形 */
export const PLACED = "SELECT 名前 FROM 会員 WHERE 公開 = 'はい' AND 名前 = ?"
/** 入力を使わない文 */
export const FIXED = "SELECT 名前 FROM 会員 WHERE 公開 = 'はい'"
/** 別の画面の、名前だけでさがす文。入力を埋めこむ形と、? にして別に渡す形 */
export const NAME_ONLY = { before: "SELECT 名前 FROM 会員 WHERE 名前 = '", after: "'" }
export const NAME_ONLY_PLACED = 'SELECT 名前 FROM 会員 WHERE 名前 = ?'

/** DB にとっての、1文字の読み方。cmd は命令、val は値の中、quote は値の始まりか終わりの印、slot は値を当てはめる場所(?) */
export type Reading = 'cmd' | 'val' | 'quote' | 'slot'

/** 1文字。user は、検索欄に書かれた文字か(DB には分からない。絵で見せるための印) */
export interface Char {
  ch: string
  user: boolean
}

/** 命令の文に、入力をそのままつなぐ。だれが書いた文字かの印は、DB には届かない */
export const join = (before: string, input: string, after: string): Char[] => [
  ...[...before].map((ch) => ({ ch, user: false })),
  ...[...input].map((ch) => ({ ch, user: true })),
  ...[...after].map((ch) => ({ ch, user: false })),
]
/** プログラムが書いた文字だけの文 */
export const own = (text: string): Char[] => [...text].map((ch) => ({ ch, user: false }))

/** DB は文を左から読み、' が来たら値の始まり、次の ' で値の終わりと決める。値の中で '' と2つ続くと、' という1文字の値になる */
export function readChars(chars: Char[]): { reading: Reading[]; open: boolean } {
  const reading: Reading[] = []
  let inValue = false
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i].ch
    if (!inValue) {
      if (ch === "'") {
        inValue = true
        reading.push('quote')
      } else reading.push(ch === '?' ? 'slot' : 'cmd')
      continue
    }
    if (ch !== "'") {
      reading.push('val')
      continue
    }
    if (chars[i + 1]?.ch === "'") {
      reading.push('val', 'val')
      i += 1
      continue
    }
    inValue = false
    reading.push('quote')
  }
  return { reading, open: inValue }
}

type Token = { kind: 'word'; text: string } | { kind: 'value'; text: string } | { kind: 'eq' } | { kind: 'slot' }

/** 読み方の決まった文字を、言葉に分ける */
function tokens(chars: Char[], reading: Reading[]): Token[] {
  const out: Token[] = []
  let word = ''
  let value: string | null = null
  const flush = () => {
    if (word) out.push({ kind: 'word', text: word })
    word = ''
  }
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i].ch
    const r = reading[i]
    if (r === 'quote') {
      if (value === null) {
        flush()
        value = ''
      } else {
        out.push({ kind: 'value', text: value })
        value = null
      }
    } else if (r === 'val') {
      value = (value ?? '') + ch
      // '' は、値の中では ' の1文字
      if (ch === "'") i += 1
    } else if (r === 'slot') {
      flush()
      out.push({ kind: 'slot' })
    } else if (ch === '=') {
      flush()
      out.push({ kind: 'eq' })
    } else if (ch === ' ') flush()
    else word += ch
  }
  flush()
  return out
}

type Operand = { column: string } | { value: string } | { slot: number }
interface Compare {
  left: Operand
  right: Operand
}
/** OR でつないだ、AND のまとまり。AND が先にまとまる */
type Where = Compare[][]

const COLUMNS = ['名前', '公開']

/** SELECT 名前 FROM 会員 WHERE ... の形だけを読む。読めなければ、書き方のエラー */
function parse(list: Token[]): Where | null {
  let at = 0
  const word = (text: string) => {
    const t = list[at]
    if (t?.kind === 'word' && t.text.toUpperCase() === text) {
      at += 1
      return true
    }
    return false
  }
  if (!word('SELECT') || !word('名前') || !word('FROM') || !word('会員') || !word('WHERE')) return null
  let slots = 0
  const operand = (): Operand | null => {
    const t = list[at]
    at += 1
    if (t?.kind === 'value') return { value: t.text }
    if (t?.kind === 'slot') return { slot: slots++ }
    if (t?.kind === 'word' && COLUMNS.includes(t.text)) return { column: t.text }
    return null
  }
  const compare = (): Compare | null => {
    const left = operand()
    if (!left || list[at]?.kind !== 'eq') return null
    at += 1
    const right = operand()
    return right ? { left, right } : null
  }
  const where: Where = []
  for (;;) {
    const group: Compare[] = []
    for (;;) {
      const c = compare()
      if (!c) return null
      group.push(c)
      if (!word('AND')) break
    }
    where.push(group)
    if (!word('OR')) break
  }
  return at === list.length ? where : null
}

const valueOf = (o: Operand, m: Member, params: string[]) =>
  'value' in o ? o.value : 'slot' in o ? params[o.slot] : o.column === '名前' ? m.name : m.open ? 'はい' : 'いいえ'

export interface Outcome {
  /** 1文字ずつの読み方。値を別に渡したときは、命令の文の分だけ */
  reading: Reading[]
  /** 書き方のエラーで、DB が文を実行しなかった */
  error: boolean
  /** 会員ごとに、条件に合ったか */
  hits: boolean[]
}

/** 届いた文を読んで、実行する。params は、? の場所に当てはめる値。値は読まずに、まるごと1つの文字として使う */
export function runSql(chars: Char[], params: string[] = []): Outcome {
  const { reading, open } = readChars(chars)
  const where = open ? null : parse(tokens(chars, reading))
  if (!where) return { reading, error: true, hits: MEMBERS.map(() => false) }
  const hits = MEMBERS.map((m) => where.some((group) => group.every((c) => valueOf(c.left, m, params) === valueOf(c.right, m, params))))
  return { reading, error: false, hits }
}

/** 返ってきた会員の名前 */
export const found = (out: Outcome) => MEMBERS.filter((_, i) => out.hits[i]).map((m) => m.name)
