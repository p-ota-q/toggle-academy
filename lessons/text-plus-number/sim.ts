// 値と、その型(文字列か数値か)を持ったまま、短いコードを1行ずつ計算する。
// 画面の絵は、ここで計算した途中の形(コマ)をそのまま描く。答えを台本で決めず、JavaScript と同じ決まりで計算する(sim.test.ts で本物と比べる)

export type Value = { kind: 'text'; v: string } | { kind: 'num'; v: number }
export const text = (v: string): Value => ({ kind: 'text', v })
export const num = (v: number): Value => ({ kind: 'num', v })

/** 計算の途中の印。read は見た値、changed は型を変えた値、result は計算の答え */
export type Mark = 'read' | 'changed' | 'result' | undefined

export type Expr =
  | { t: 'value'; value: Value; mark?: Mark }
  | { t: 'var'; name: string }
  | { t: 'field' }
  | { t: 'op'; op: '+' | '-'; l: Expr; r: Expr }
  | { t: 'Number'; arg: Expr }

export type Stmt = { t: 'let' | 'set'; name: string; expr: Expr } | { t: 'field'; expr: Expr }

export interface Line {
  stmt: Stmt
  /** 行ごとの「?」で開く説明 */
  explain: string
  /** Number( ) で囲んで直した行か */
  fixed?: boolean
}

/** 画面の入力欄と、変数(箱) */
export interface Env {
  field: string
  vars: Map<string, Value>
}

/** JavaScript で、値を文字列にする・数値にする決まり(String()、Number())。このレッスンに出る値の範囲 */
export const toText = (x: Value): Value => (x.kind === 'text' ? x : text(String(x.v)))
export const toNum = (x: Value): Value => (x.kind === 'num' ? x : num(Number(x.v)))

/** 計算の途中の、1コマ。trail は、そのコマで起きたこと */
export interface Frame {
  expr: Expr
  trail: 'read' | 'convert' | 'compute'
}

const isValue = (e: Expr): e is Extract<Expr, { t: 'value' }> => e.t === 'value'
const plain = (e: Expr): Expr => (isValue(e) ? { t: 'value', value: e.value } : e.t === 'op' ? { ...e, l: plain(e.l), r: plain(e.r) } : e.t === 'Number' ? { ...e, arg: plain(e.arg) } : e)

/** 名前と入力欄を、今の値に置きかえる(見る) */
function read(e: Expr, env: Env): Expr {
  if (e.t === 'var') {
    const value = env.vars.get(e.name)
    if (!value) throw new Error(`${e.name} がありません`)
    return { t: 'value', value, mark: 'read' }
  }
  if (e.t === 'field') return { t: 'value', value: text(env.field), mark: 'read' }
  if (e.t === 'op') return { ...e, l: read(e.l, env), r: read(e.r, env) }
  if (e.t === 'Number') return { ...e, arg: read(e.arg, env) }
  return e
}

/** いちばん内側の計算を1つ進める。進めたら新しい式と、何をしたか。もう値なら null */
function reduce(e: Expr): { expr: Expr; trail: Frame['trail'] } | null {
  if (isValue(e)) return null
  if (e.t === 'Number') {
    const inner = reduce(e.arg)
    if (inner) return { expr: { ...e, arg: inner.expr }, trail: inner.trail }
    if (!isValue(e.arg)) throw new Error('計算できません')
    return { expr: { t: 'value', value: toNum(e.arg.value), mark: e.arg.value.kind === 'num' ? 'result' : 'changed' }, trail: 'convert' }
  }
  if (e.t === 'op') {
    const l = reduce(e.l)
    if (l) return { expr: { ...e, l: l.expr }, trail: l.trail }
    const r = reduce(e.r)
    if (r) return { expr: { ...e, r: r.expr }, trail: r.trail }
    if (!isValue(e.l) || !isValue(e.r)) throw new Error('計算できません')
    const a = e.l.value
    const b = e.r.value
    if (e.op === '+') {
      // + は、どちらかが文字列なら、もう片方も文字列に変えてつなぐ。両方が数値なら足す
      if (a.kind === 'text' || b.kind === 'text') {
        if (a.kind === 'num') return { expr: { ...e, l: { t: 'value', value: toText(a), mark: 'changed' } }, trail: 'convert' }
        if (b.kind === 'num') return { expr: { ...e, r: { t: 'value', value: toText(b), mark: 'changed' } }, trail: 'convert' }
        return { expr: { t: 'value', value: text(String(a.v) + String(b.v)), mark: 'result' }, trail: 'compute' }
      }
      return { expr: { t: 'value', value: num(Number(a.v) + Number(b.v)), mark: 'result' }, trail: 'compute' }
    }
    // - は、両方を数値に変えてから引く
    if (a.kind === 'text') return { expr: { ...e, l: { t: 'value', value: toNum(a), mark: 'changed' } }, trail: 'convert' }
    if (b.kind === 'text') return { expr: { ...e, r: { t: 'value', value: toNum(b), mark: 'changed' } }, trail: 'convert' }
    return { expr: { t: 'value', value: num(Number(a.v) - Number(b.v)), mark: 'result' }, trail: 'compute' }
  }
  throw new Error('先に read で値にします')
}

/** 式を計算して、途中のコマを全部返す。最後のコマが答え */
export function evaluate(e: Expr, env: Env): { frames: Frame[]; value: Value } {
  let now = read(e, env)
  const frames: Frame[] = [{ expr: now, trail: 'read' }]
  for (let r = reduce(plain(now)); r; r = reduce(plain(now))) {
    now = r.expr
    frames.push({ expr: now, trail: r.trail })
  }
  if (!isValue(now)) throw new Error('計算できません')
  return { frames, value: now.value }
}

export interface StepResult {
  frames: Frame[]
  /** 入れた値。入力欄に入れたときは、文字列に変わったあとの値 */
  value: Value
  /** 入力欄に入れるときに、数値が文字列に変わったか */
  stored?: Value
}

/** 1行を実行する。env を書きかえる */
export function step(line: Line, env: Env): StepResult {
  const { stmt } = line
  const { frames, value } = evaluate(stmt.expr, env)
  if (stmt.t === 'field') {
    // 入力欄の中身(value)には、いつも文字列で入る
    const stored = toText(value)
    env.field = String(stored.v)
    return { frames, value, stored: stored === value ? undefined : stored }
  }
  env.vars.set(stmt.name, value)
  return { frames, value }
}

export function runAll(program: Line[], field: string) {
  const env: Env = { field, vars: new Map() }
  for (const line of program) step(line, env)
  return env
}

/* ---------- 画面に出す形 ---------- */

export const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** コードとしての書き方。文字列は "1" のように引用符で囲む */
export function source(e: Expr): string {
  if (e.t === 'value') return e.value.kind === 'text' ? `"${e.value.v}"` : String(e.value.v)
  if (e.t === 'var') return e.name
  if (e.t === 'field') return 'input.value'
  if (e.t === 'op') return `${source(e.l)} ${e.op} ${source(e.r)}`
  return `Number(${source(e.arg)})`
}

/** 1行を、コードとして HTML にする。直した行の Number( ) は印を付ける。
 *  slots のときは、Number( ) で囲める場所(行のいちばん右の値)を <span class="slot"> で包む。学ぶ人が、ここをタップして選ぶ */
export function lineHtml(line: Line, slots = false): string {
  const ex = (e: Expr): string => {
    if (e.t === 'Number') return `<mark class="fix">Number(</mark>${ex(e.arg)}<mark class="fix">)</mark>`
    if (e.t === 'op') return `${ex(e.l)} ${e.op} ${ex(e.r)}`
    return escape(source(e))
  }
  const slot = (e: Expr): string => {
    if (!slots) return ex(e)
    if (e.t === 'Number') return `<mark class="fix">Number(</mark><span class="slot">${ex(e.arg)}</span><mark class="fix">)</mark>`
    return `<span class="slot">${ex(e)}</span>`
  }
  const { stmt } = line
  if (stmt.t === 'field') return `input.value = ${slot(stmt.expr)}`
  const right = stmt.expr.t === 'op' ? `${ex(stmt.expr.l)} ${stmt.expr.op} ${slot(stmt.expr.r)}` : slot(stmt.expr)
  return `${stmt.t === 'let' ? '<span class="kw">let</span> ' : ''}${stmt.name} = ${right}`
}

/** 値を、型の分かる形で描く。文字列は1文字ずつのマスを引用符ではさみ、数値は丸に入れる */
export function valueHtml(x: Value, mark?: Mark): string {
  const cls = mark ? ` ${mark}` : ''
  if (x.kind === 'text') {
    const cells = [...x.v].map((c) => `<i>${escape(c)}</i>`).join('')
    return `<span class="v txt${cls}"><span class="shape"><span class="q" aria-hidden="true">"</span>${cells}<span class="q" aria-hidden="true">"</span></span><small>文字列</small></span>`
  }
  return `<span class="v num${cls}"><span class="shape">${escape(String(x.v))}</span><small>数値</small></span>`
}

/** 計算の途中の式を、値の形で描く */
export function exprHtml(e: Expr): string {
  if (e.t === 'value') return valueHtml(e.value, e.mark)
  if (e.t === 'op') return `${exprHtml(e.l)}<span class="sym">${e.op === '-' ? '−' : '+'}</span>${exprHtml(e.r)}`
  if (e.t === 'Number') return `<span class="call">Number(</span>${exprHtml(e.arg)}<span class="call">)</span>`
  return escape(source(e))
}

/** 読み上げや、テストで比べる言い方。文字列 "11" / 数値 11 */
export const say = (x: Value) => (x.kind === 'text' ? `文字列の "${x.v}"` : `数値の ${x.v}`)
