// 小さなコードを、本物の JavaScript と同じ決まりで1行ずつ動かし、起きたことを順に並べる。
// 画面は、この並び(events)をそのまま見せるだけにする。絵が台本ではなく、計算の結果になるように(docs/direction.md の5)。
// 決まりは JavaScript に合わせる: function で書いた関数は、動かし始める前に用意される(巻き上げ)。
// 書いた所を通っても、中の手順は動かない。呼んだときだけ、引数が箱に入って動き、return の答えが呼んだ所へ戻る

export type Expr =
  | { num: number }
  /** 名前に ( ) を付けて呼ぶ。送料(4200) */
  | { call: string; arg: number }
  /** かっこを付けず、名前だけを書く。呼ばずに、手順そのものを指す */
  | { fn: string }
  /** 箱の中身を使った計算。金額 - 300、金額 / 100 */
  | { calc: [name: string, op: '-' | '/', num: number] }

export type Stmt =
  | { kind: 'def'; name: string; param: string; body: Stmt[] }
  | { kind: 'if'; param: string; atLeast: number; then: Stmt[] }
  | { kind: 'return'; value: Expr }
  | { kind: 'let'; name: string }
  | { kind: 'set'; name: string; value: Expr }
  /** 答えを受け取らずに、呼ぶだけの行 */
  | { kind: 'expr'; value: Expr }
  /** まだ何も書いていない行 */
  | { kind: 'slot' }

export type Value = number | { fn: string } | undefined

export interface Line {
  /** 画面に出す文字(HTML)。呼ぶ所や箱の名前に印を付けてある */
  html: string
  /** 印を外した、コードそのもの */
  plain: string
  /** 開くと出る、この行の意味 */
  explain?: string
  /** 関数の中の行なら、その関数の名前 */
  inside?: string
  /** 関数の見出しの行なら、その関数の名前 */
  head?: string
  /** この行の右に置く箱(let の箱、または引数の箱) */
  box?: { name: string; param?: boolean }
  slot?: boolean
}

export type Event =
  | { type: 'prepare'; defs: string[] }
  | { type: 'let'; line: number; name: string }
  | { type: 'call'; line: number; name: string; arg: number; head: number; param: string }
  | { type: 'test'; line: number; param: string; value: number; atLeast: number; result: boolean }
  | { type: 'return'; line: number; name: string; value: Value; to: number }
  | { type: 'set'; line: number; name: string; value: Value; from: 'call' | 'fn' | 'num' }
  | { type: 'drop'; line: number; value: Value }
  | { type: 'end' }

const s = (cls: string, text: string) => `<span class="${cls}">${text}</span>`
const exprHtml = (e: Expr): string => {
  if ('num' in e) return String(e.num)
  if ('fn' in e) return s('call ref', e.fn)
  if ('calc' in e) return `${e.calc[0]} ${e.calc[1]} ${e.calc[2]}`
  return s('call', `${e.call}(${s('arg', String(e.arg))})`)
}
/** 印を付けない、コードそのもの。HTML から印を外すのではなく、別に組み立てる */
const exprPlain = (e: Expr): string => {
  if ('num' in e) return String(e.num)
  if ('fn' in e) return e.fn
  if ('calc' in e) return `${e.calc[0]} ${e.calc[1]} ${e.calc[2]}`
  return `${e.call}(${e.arg})`
}
const calcWords = ([name, op, num]: [string, '-' | '/', number]) => `「${name}」${op === '-' ? `から ${num} を引いた数` : `を ${num} で割った数`}`

function explainOf(stmt: Stmt): string | undefined {
  switch (stmt.kind) {
    case 'def':
      return `「${stmt.name}」という名前で、中の手順をしまいます。( ) の中の「${stmt.param}」は、呼ばれたときに渡される値を入れる箱です。`
    case 'if':
      return `「${stmt.param}」が ${stmt.atLeast} 以上なら、{ } の中へ進みます。そうでなければ、中を飛ばします。`
    case 'return': {
      const v = stmt.value
      const what = 'num' in v ? String(v.num) : 'calc' in v ? calcWords(v.calc) : 'その値'
      return `${what}を答えにして、呼んだ所へ返します。関数の手順は、ここで終わります。`
    }
    case 'let':
      return `「${stmt.name}」という名前の、空の箱を作ります。`
    case 'set': {
      const v = stmt.value
      if ('call' in v) return `「${v.call}」を、${v.arg} を渡して呼びます。返ってきた答えを、「${stmt.name}」の箱に入れます。`
      if ('fn' in v) return `かっこが無いので、「${v.fn}」を呼びません。しまってある手順そのものを、「${stmt.name}」の箱に入れます。`
      return undefined
    }
    case 'expr': {
      const v = stmt.value
      if ('call' in v) return `「${v.call}」を、${v.arg} を渡して呼びます。返ってきた答えを入れる先は、書いてありません。`
      return undefined
    }
    default:
      return undefined
  }
}

/** コードを行に並べる。どの文が何行目かも返す */
export function layout(program: Stmt[]) {
  const lines: Line[] = []
  const at = new Map<Stmt, number>()
  const walk = (stmts: Stmt[], depth: number, inside?: string) => {
    const pad = '  '.repeat(depth)
    const add = (stmt: Stmt | null, html: string, plain: string, extra: Partial<Line> = {}) => {
      if (stmt) at.set(stmt, lines.length)
      lines.push({ html: pad + html, plain: pad + plain, explain: stmt ? explainOf(stmt) : undefined, inside, ...extra })
    }
    for (const stmt of stmts) {
      switch (stmt.kind) {
        case 'def':
          add(stmt, `function ${s('name', stmt.name)}(${stmt.param}) {`, `function ${stmt.name}(${stmt.param}) {`, { head: stmt.name, inside: undefined, box: { name: stmt.param, param: true } })
          walk(stmt.body, depth + 1, stmt.name)
          add(null, '}', '}', { explain: `「${stmt.name}」の手順は、ここまでです。` })
          break
        case 'if':
          add(stmt, `if (${stmt.param} >= ${stmt.atLeast}) {`, `if (${stmt.param} >= ${stmt.atLeast}) {`)
          walk(stmt.then, depth + 1, inside)
          add(null, '}', '}')
          break
        case 'return':
          add(stmt, `return ${exprHtml(stmt.value)}`, `return ${exprPlain(stmt.value)}`)
          break
        case 'let':
          add(stmt, `let ${stmt.name}`, `let ${stmt.name}`, { box: { name: stmt.name } })
          break
        case 'set':
          add(stmt, `${stmt.name} = ${exprHtml(stmt.value)}`, `${stmt.name} = ${exprPlain(stmt.value)}`)
          break
        case 'expr':
          add(stmt, exprHtml(stmt.value), exprPlain(stmt.value))
          break
        case 'slot':
          add(stmt, '', '', { slot: true })
          break
      }
    }
  }
  walk(program, 0)
  return { lines, at }
}

/** 動かす。起きたことの並び、最後の箱の中身、動いた行を返す */
export function run(program: Stmt[]) {
  const { lines, at } = layout(program)
  const events: Event[] = []
  const ran = new Set<number>()
  const defs = new Map<string, Extract<Stmt, { kind: 'def' }>>()
  for (const stmt of program) if (stmt.kind === 'def') defs.set(stmt.name, stmt)
  // 動かし始める前に、function で書いた関数をまとめて用意する(しまう)
  events.push({ type: 'prepare', defs: [...defs.keys()] })
  const vars: Record<string, Value> = {}

  const evaluate = (e: Expr, line: number, env: Record<string, Value>): Value => {
    if ('num' in e) return e.num
    if ('fn' in e) return { fn: e.fn }
    if ('calc' in e) {
      const [name, op, num] = e.calc
      const v = env[name] as number
      return op === '-' ? v - num : v / num
    }
    const def = defs.get(e.call)
    if (!def) throw new Error(`${e.call} という関数はありません`)
    events.push({ type: 'call', line, name: def.name, arg: e.arg, head: at.get(def)!, param: def.param })
    const result = body(def.body, { [def.param]: e.arg }, line, def.name)
    if (result.done) return result.value
    // return に届かずに終わった関数は、undefined を返す
    events.push({ type: 'return', line: at.get(def)!, name: def.name, value: undefined, to: line })
    return undefined
  }

  const body = (stmts: Stmt[], env: Record<string, Value>, callLine: number, name: string): { done: boolean; value?: Value } => {
    for (const stmt of stmts) {
      const line = at.get(stmt)!
      ran.add(line)
      if (stmt.kind === 'if') {
        const value = env[stmt.param] as number
        const result = value >= stmt.atLeast
        events.push({ type: 'test', line, param: stmt.param, value, atLeast: stmt.atLeast, result })
        if (result) {
          const inner = body(stmt.then, env, callLine, name)
          if (inner.done) return inner
        }
      } else if (stmt.kind === 'return') {
        const value = evaluate(stmt.value, line, env)
        events.push({ type: 'return', line, name, value, to: callLine })
        return { done: true, value }
      }
    }
    return { done: false }
  }

  for (const stmt of program) {
    if (stmt.kind === 'def' || stmt.kind === 'slot') continue
    const line = at.get(stmt)!
    ran.add(line)
    if (stmt.kind === 'let') {
      vars[stmt.name] = undefined
      events.push({ type: 'let', line, name: stmt.name })
    } else if (stmt.kind === 'set') {
      const value = evaluate(stmt.value, line, vars)
      vars[stmt.name] = value
      const from = 'call' in stmt.value ? 'call' : 'fn' in stmt.value ? 'fn' : 'num'
      events.push({ type: 'set', line, name: stmt.name, value, from })
    } else if (stmt.kind === 'expr') {
      const value = evaluate(stmt.value, line, vars)
      events.push({ type: 'drop', line, value })
    }
  }
  events.push({ type: 'end' })
  return { lines, events, vars, ran }
}

/** 箱に出す文字 */
export const valueText = (v: Value) => (v === undefined ? '空' : typeof v === 'number' ? String(v) : `${v.fn}の手順`)
