// 画面に出すコードを、本当に1行ずつ計算する小さな仕組み。
// 金額やポイントは台本ではなく、この計算の結果を出す。名前を変えても結果が同じことも、ここで確かめる(sim.test.ts)

export type Token = { kind: 'kw' | 'name' | 'num' | 'op' | 'paren' | 'space'; text: string }

const KEYWORDS = new Set(['let'])

/** 1行を、言葉の単位に分ける。名前には日本語も使える(JavaScript と同じ) */
export function tokenize(src: string): Token[] {
  const out: Token[] = []
  const re = /(\s+)|(\d+(?:\.\d+)?)|([\p{L}_$][\p{L}\p{N}_$]*)|([=+*/-])|([(),])/uy
  let at = 0
  while (at < src.length) {
    re.lastIndex = at
    const m = re.exec(src)
    if (!m) throw new Error(`読めない文字があります: ${src.slice(at)}`)
    at = re.lastIndex
    if (m[1]) out.push({ kind: 'space', text: m[1] })
    else if (m[2]) out.push({ kind: 'num', text: m[2] })
    else if (m[3]) out.push({ kind: KEYWORDS.has(m[3]) ? 'kw' : 'name', text: m[3] })
    else if (m[4]) out.push({ kind: 'op', text: m[4] })
    else out.push({ kind: 'paren', text: m[5] })
  }
  return out
}

type Expr = { num: number } | { ref: string } | { op: string; a: Expr; b: Expr }
export type Stmt = { kind: 'let'; name: string; expr: Expr } | { kind: 'call'; fn: string; expr: Expr }

/** let 名前 = 式 と、関数(式) の2つの形だけを読む */
export function parse(src: string): Stmt {
  const t = tokenize(src).filter((x) => x.kind !== 'space')
  let i = 0
  const peek = () => t[i]
  const take = (text?: string) => {
    const x = t[i++]
    if (!x || (text !== undefined && x.text !== text)) throw new Error(`「${text}」がありません: ${src}`)
    return x
  }
  const atom = (): Expr => {
    const x = take()
    if (x.kind === 'num') return { num: Number(x.text) }
    if (x.kind === 'name') return { ref: x.text }
    if (x.text === '(') {
      const e = sum()
      take(')')
      return e
    }
    throw new Error(`式が読めません: ${src}`)
  }
  const product = (): Expr => {
    let e = atom()
    while (peek()?.text === '*' || peek()?.text === '/') e = { op: take().text, a: e, b: atom() }
    return e
  }
  const sum = (): Expr => {
    let e = product()
    while (peek()?.text === '+' || peek()?.text === '-') e = { op: take().text, a: e, b: product() }
    return e
  }
  let stmt: Stmt
  if (peek()?.text === 'let') {
    take('let')
    const name = take().text
    take('=')
    stmt = { kind: 'let', name, expr: sum() }
  } else {
    const fn = take().text
    take('(')
    stmt = { kind: 'call', fn, expr: sum() }
    take(')')
  }
  if (i !== t.length) throw new Error(`行の終わりに余りがあります: ${src}`)
  return stmt
}

function value(e: Expr, env: Map<string, number>): number {
  if ('num' in e) return e.num
  if ('ref' in e) {
    const v = env.get(e.ref)
    if (v === undefined) throw new ReferenceError(`${e.ref} is not defined`)
    return v
  }
  const a = value(e.a, env)
  const b = value(e.b, env)
  return e.op === '+' ? a + b : e.op === '-' ? a - b : e.op === '*' ? a * b : a / b
}

export interface Result {
  /** 変数の名前と、入った数 */
  env: Map<string, number>
  /** 呼んだ関数と、渡した数 */
  calls: { fn: string; value: number }[]
}

/** 1行を実行する。env と calls を書きかえ、その行で決まった数を返す */
export function run(src: string, state: Result): { name: string; value: number } {
  const s = parse(src)
  const v = value(s.expr, state.env)
  if (s.kind === 'let') {
    state.env.set(s.name, v)
    return { name: s.name, value: v }
  }
  state.calls.push({ fn: s.fn, value: v })
  return { name: s.fn, value: v }
}

/** 上から全部を実行する。inputs は、このコードより前に決まっている数(注文の中身) */
export function runAll(lines: string[], inputs: Record<string, number>): Result {
  const state: Result = { env: new Map(Object.entries(inputs)), calls: [] }
  for (const l of lines) run(l, state)
  return state
}

/** 名前を全部の場所で同じように変える。キーワード、数、記号はそのまま */
export const rename = (src: string, names: Record<string, string>) =>
  tokenize(src).map((x) => (x.kind === 'name' && names[x.text] ? names[x.text] : x.text)).join('')

export const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** 画面に出すための HTML。名前には data-name を付け、mark に入れた名前は印を付ける */
export function lineHtml(src: string, mark: Record<string, string> = {}) {
  return tokenize(src)
    .map((x) => {
      const t = escape(x.text)
      if (x.kind === 'kw') return `<span class="kw">${t}</span>`
      if (x.kind === 'num') return `<span class="num">${t}</span>`
      if (x.kind === 'name') return `<span class="nm${mark[x.text] ? ` ${mark[x.text]}` : ''}" data-name="${t}">${t}</span>`
      return t
    })
    .join('')
}

/** 金額などの数を、3けたごとの「,」付きで出す */
export const yen = (n: number) => n.toLocaleString('ja-JP')
