// レッスンで見せる、小さなコードを本当に1行ずつ実行する部品。
// 画面の文字(コード)も、箱の中身の変わり方も、ここの計算から作る。台本で結果を書かないため。
// 動きは JavaScript と同じにする: = は右側を計算してから左の箱に入れる。=== は比べるだけで、箱を変えない。
// if の ( ) に数が来たら、0 は「いいえ」、それ以外は「はい」として扱う。

export type Value = number | string | boolean

export type Expr =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'name'; name: string }
  | { kind: 'add'; left: Expr; right: Expr }
  | { kind: 'same'; left: Expr; right: Expr }
  /** if の ( ) の中に書いてしまった = */
  | { kind: 'put'; name: string; value: Expr }
  /** ここから下は、計算の途中にだけ出る形 */
  | { kind: 'val'; value: Value; tone: 'read' | 'calc' }
  | { kind: 'wrote'; name: string; value: Value }

export type Stmt =
  | { kind: 'let'; name: string; value: Expr }
  | { kind: 'set'; name: string; value: Expr }
  | { kind: 'if'; test: Expr }
  | { kind: 'call'; name: string }
  | { kind: 'close' }

export interface Line {
  stmt: Stmt
  /** 行の「?」で開く、この行がすること */
  explain: string
}

export const num = (value: number): Expr => ({ kind: 'num', value })
export const str = (value: string): Expr => ({ kind: 'str', value })
export const name = (n: string): Expr => ({ kind: 'name', name: n })
export const add = (left: Expr, right: Expr): Expr => ({ kind: 'add', left, right })
export const same = (left: Expr, right: Expr): Expr => ({ kind: 'same', left, right })
export const put = (n: string, value: Expr): Expr => ({ kind: 'put', name: n, value })

export type Env = Map<string, Value>

export interface Write {
  name: string
  value: Value
  /** 前に入っていたもの。新しく作った箱なら undefined */
  old?: Value
}

/** 実行の途中の、1コマ。行の見え方と、そのとき箱に起きたこと */
export interface Frame {
  html: string
  /** 中身を見た箱 */
  reads: string[]
  write?: Write
  call?: string
  /** if が、どちらへ進むか */
  branch?: boolean
}

export interface StepResult {
  frames: Frame[]
  next: number
  /** 行の横に残す、その行がしたこと */
  stamp: string
  /** 箱に入れた(stamp が「入れた」記録か、「見た」記録か) */
  wrote: boolean
  /** if で、{ } の中に進まなかった */
  skipped?: [number, number]
}

export const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const show = (v: Value) => (typeof v === 'string' ? `"${v}"` : String(v))

/** 式を、画面に出す形にする。計算の途中で置きかわった値には印を付ける */
export function exprHtml(e: Expr): string {
  switch (e.kind) {
    case 'num':
      return String(e.value)
    case 'str':
      return escape(show(e.value))
    case 'name':
      return e.name
    case 'add':
      return `${exprHtml(e.left)} + ${exprHtml(e.right)}`
    case 'same':
      return `${exprHtml(e.left)} <span class="cmp">===</span> ${exprHtml(e.right)}`
    case 'put':
      return `<span class="tgt">${e.name}</span> <span class="eq">=</span> ${exprHtml(e.value)}`
    case 'wrote':
      return `<span class="tgt on">${e.name}</span> <span class="arrow">←</span> <mark class="w">${escape(show(e.value))}</mark>`
    case 'val':
      return `<mark class="${e.tone === 'read' ? 'r' : 'c'}">${escape(show(e.value))}</mark>`
  }
}

/** 1行を、画面に出す形にする。if の中の行は字下げする */
export function lineHtml(s: Stmt, indent = 0, value?: Expr, writing = false): string {
  const pad = '  '.repeat(indent)
  const v = value ?? ('value' in s ? s.value : undefined)
  switch (s.kind) {
    case 'let':
    case 'set': {
      const head = s.kind === 'let' ? '<span class="kw">let</span> ' : ''
      if (writing && v?.kind === 'val')
        return `${pad}${head}<span class="tgt on">${s.name}</span> <span class="arrow">←</span> <mark class="w">${escape(show(v.value))}</mark>`
      return `${pad}${head}<span class="tgt">${s.name}</span> <span class="eq">=</span> ${exprHtml(v!)}`
    }
    case 'if':
      return `${pad}<span class="kw">if</span> (${exprHtml(value ?? s.test)}) {`
    case 'call':
      return `${pad}${s.name}()`
    case 'close':
      return `${pad}}`
  }
}

/** 何段、字下げするか */
export function indents(program: Line[]): number[] {
  let depth = 0
  return program.map(({ stmt }) => {
    if (stmt.kind === 'close') depth = Math.max(0, depth - 1)
    const here = depth
    if (stmt.kind === 'if') depth += 1
    return here
  })
}

/** if に対応する } の行 */
export function closeOf(program: Line[], at: number): number {
  let depth = 0
  for (let i = at; i < program.length; i++) {
    const k = program[i].stmt.kind
    if (k === 'if') depth += 1
    if (k === 'close') depth -= 1
    if (depth === 0) return i
  }
  throw new Error(`${at + 1}行目の if が閉じていません`)
}

/** if の答えを「はい」とみなすか(JavaScript の truthy と同じ。このレッスンで使う値の分だけ) */
export const truthy = (v: Value) => v !== false && v !== 0 && v !== ''

/** 名前を、今の箱の中身に置きかえる。左側(入れる先)の名前は置きかえない */
function readNames(e: Expr, env: Env, reads: string[]): Expr {
  switch (e.kind) {
    case 'name': {
      if (!env.has(e.name)) throw new Error(`${e.name} という箱がありません`)
      reads.push(e.name)
      return { kind: 'val', value: env.get(e.name)!, tone: 'read' }
    }
    case 'add':
    case 'same':
      return { ...e, left: readNames(e.left, env, reads), right: readNames(e.right, env, reads) }
    case 'put':
      return { ...e, value: readNames(e.value, env, reads) }
    default:
      return e
  }
}

const isVal = (e: Expr): e is Extract<Expr, { kind: 'val' }> => e.kind === 'val'
const literal = (e: Expr): Expr =>
  e.kind === 'num' || e.kind === 'str' ? { kind: 'val', value: e.value, tone: 'calc' } : e

/** いちばん内側の計算を1つ進める。進められなければ null */
function reduceOnce(e: Expr, env: Env): { expr: Expr; write?: Write } | null {
  switch (e.kind) {
    case 'add':
    case 'same': {
      const l = literal(e.left)
      const r = literal(e.right)
      if (isVal(l) && isVal(r)) {
        const value =
          e.kind === 'same' ? l.value === r.value : typeof l.value === 'number' && typeof r.value === 'number' ? l.value + r.value : `${l.value}${r.value}`
        return { expr: { kind: 'val', value, tone: 'calc' } }
      }
      const left = reduceOnce(e.left, env)
      if (left) return { ...left, expr: { ...e, left: left.expr } }
      const right = reduceOnce(e.right, env)
      return right ? { ...right, expr: { ...e, right: right.expr } } : null
    }
    case 'put': {
      const v = literal(e.value)
      if (isVal(v)) {
        const write: Write = { name: e.name, value: v.value, old: env.get(e.name) }
        env.set(e.name, v.value)
        return { expr: { kind: 'wrote', name: e.name, value: v.value }, write }
      }
      const inner = reduceOnce(e.value, env)
      return inner ? { ...inner, expr: { ...e, value: inner.expr } } : null
    }
    case 'wrote':
      // 入れた値が、そのまま式の答えになる(MDN: The assignment expression itself has a value, which is the assigned value)
      return { expr: { kind: 'val', value: e.value, tone: 'calc' } }
    default:
      return null
  }
}

/** 式を最後まで計算する。名前を置きかえたとき、計算を1つ進めたときに、1コマずつ残す */
function evaluate(e: Expr, env: Env, frame: (expr: Expr, extra: Partial<Frame>) => void): Value {
  const reads: string[] = []
  let expr = readNames(e, env, reads)
  if (reads.length) frame(expr, { reads })
  for (let step = reduceOnce(expr, env); step; step = reduceOnce(expr, env)) {
    expr = step.expr
    frame(expr, step.write ? { write: step.write } : {})
  }
  const end = literal(expr)
  if (!isVal(end)) throw new Error('計算が終わりませんでした')
  return end.value
}

/** at 行目を実行する。env(箱の中身)を書きかえ、見せるコマを返す */
export function step(program: Line[], at: number, env: Env): StepResult {
  const { stmt } = program[at]
  const indent = indents(program)[at]
  const frames: Frame[] = []
  const push = (html: string, extra: Partial<Frame> = {}) => frames.push({ html, reads: [], ...extra })
  switch (stmt.kind) {
    case 'let':
    case 'set': {
      const value = evaluate(stmt.value, env, (expr, extra) => push(lineHtml(stmt, indent, expr), extra))
      const write: Write = { name: stmt.name, value, old: env.get(stmt.name) }
      env.set(stmt.name, value)
      push(lineHtml(stmt, indent, { kind: 'val', value, tone: 'calc' }, true), { write })
      return { frames, next: at + 1, stamp: `${stmt.name} は ${show(value)}`, wrote: true }
    }
    case 'if': {
      const value = evaluate(stmt.test, env, (expr, extra) => push(lineHtml(stmt, indent, expr), extra))
      const yes = truthy(value)
      const last = frames.at(-1)
      if (last) last.branch = yes
      else push(lineHtml(stmt, indent), { branch: yes })
      const end = closeOf(program, at)
      // 比べるつもりの ( ) の中で箱を書きかえていたら、それも行の横に残す
      const wrote = frames.find((f) => f.write)?.write
      const answer = yes ? 'はい' : 'いいえ'
      return { frames, next: yes ? at + 1 : end + 1, stamp: wrote ? `${wrote.name} は ${show(wrote.value)}・${answer}` : answer, wrote: Boolean(wrote), skipped: yes ? undefined : [at + 1, end - 1] }
    }
    case 'call':
      push(lineHtml(stmt, indent), { call: stmt.name })
      return { frames, next: at + 1, stamp: '実行した', wrote: false }
    case 'close':
      return { frames, next: at + 1, stamp: '', wrote: false }
  }
}

/** 最後まで実行する(テストと、結果だけを知りたいとき) */
export function runAll(program: Line[], env: Env = new Map()) {
  const done: { at: number; result: StepResult }[] = []
  for (let at = 0; at < program.length; ) {
    const result = step(program, at, env)
    done.push({ at, result })
    at = result.next
  }
  return { env, done, calls: done.flatMap((d) => d.result.frames.flatMap((f) => (f.call ? [f.call] : []))) }
}
