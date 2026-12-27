// 注文のコードを、1行ずつ動かしたときに起きる出来事を計算する。画面(main.ts)は、この出来事を順に絵にするだけ。
// 例外が投げられたら、その場の続きを飛ばし、呼んだ側へ、そのまた呼んだ側へと、try が見つかるまで抜けていく。
// JavaScript の throw と try / catch と同じ順番になるように作り、model.test.ts で確かめる。

export type Fn = 'ボタン' | '注文する' | '払う'

export type Stmt =
  | { k: 'show'; text: string }
  | { k: 'call'; fn: Fn; arg?: string }
  | { k: 'stock' }
  | { k: 'mail' }
  | { k: 'log' }
  | { k: 'check' }
  | { k: 'pay' }
  | { k: 'try'; body: Stmt[]; handler: Stmt[] }

export type Program = Record<Fn, Stmt[]>

/** 払う金額。残高がこれより少ないと、払う の中で例外が投げられる */
export const PRICE = 3000
export const ERROR = '残高不足'
export const MESSAGE = {
  wait: '注文しています…',
  done: '注文を受け付けました',
  failed: 'お支払いできませんでした',
}

export const HEAD: Record<Fn, string> = {
  ボタン: 'function 注文ボタンを押したとき() {',
  注文する: 'function 注文する() {',
  払う: 'function 払う(金額) {',
}
export const HEAD_EXPLAIN: Record<Fn, string> = {
  ボタン: 'お客さんが注文ボタンを押すと、ブラウザがこの関数を呼びます。',
  注文する: '注文に要る手順(払う、在庫を減らす、確認メールを送る)を、順に呼ぶ関数です。',
  払う: '残高から代金を引く関数です。残高が足りなければ、例外を投げます。',
}

/* ---- 置き場所の違うコード ---- */

const pay: Stmt[] = [{ k: 'check' }, { k: 'pay' }]
const orderSteps: Stmt[] = [{ k: 'call', fn: '払う', arg: String(PRICE) }, { k: 'stock' }, { k: 'mail' }]
const button = (inner: Stmt[]): Stmt[] => [{ k: 'show', text: MESSAGE.wait }, ...inner]
const callOrder: Stmt[] = [{ k: 'call', fn: '注文する' }, { k: 'show', text: MESSAGE.done }]

/** 受け止める所がどこにもない */
export const noCatch: Program = { ボタン: button(callOrder), 注文する: orderSteps, 払う: pay }
/** ボタンの関数の中で受け止め、お客さんに伝える */
export const catchAtButton: Program = {
  ボタン: button([{ k: 'try', body: callOrder, handler: [{ k: 'show', text: MESSAGE.failed }] }]),
  注文する: orderSteps,
  払う: pay,
}
/** 注文する の中で、払う の1行だけを囲む */
export const catchAroundPay: Program = {
  ボタン: button(callOrder),
  注文する: [{ k: 'try', body: [orderSteps[0]], handler: [{ k: 'log' }] }, orderSteps[1], orderSteps[2]],
  払う: pay,
}
/** 注文する の中を全部囲む */
export const catchInOrder: Program = {
  ボタン: button(callOrder),
  注文する: [{ k: 'try', body: orderSteps, handler: [{ k: 'log' }] }],
  払う: pay,
}

/* ---- 行 ---- */

export type LineKind = 'act' | 'brace' | 'throw'
export interface Line {
  id: string
  fn: Fn
  text: string
  depth: number
  kind: LineKind
  /** この行が呼ぶ関数(中を並べて見せるもの) */
  call?: Fn
  explain: string
  /** try で足した行か(置き場所を選ぶ場面で、足した行に色を付ける) */
  added?: boolean
}

/** 文と、その文が受け持つ行 */
interface Node {
  stmt: Stmt
  /** 動いたときに光る行 */
  id: string
  /** if の中の throw の行 */
  throwId?: string
  /** try の「} catch (e) {」の行 */
  catchId?: string
  body?: Node[]
  handler?: Node[]
}

const EXPLAIN: Record<string, string> = {
  stock: '在庫を減らす関数を呼びます。中身はこのレッスンでは省きます。',
  mail: 'お客さんに「ご注文ありがとうございます」という確認メールを送る関数を呼びます。中身は省きます。',
  log: '受け止めた例外を、コンソールに書き出します。お客さんには見えず、作った人があとで読むための記録です。',
  check: '残高が金額より少ないかを比べます。少なければ { } の中へ進みます。',
  throw: '「残高不足」という例外を投げます。この行から先は、受け止める所まで飛ばされます。',
  pay: '残高から金額を引いて、残高を入れ直します。',
  try: 'ここから下の { } の中を動かします。中で例外が投げられたら、すぐに下の catch へ移ります。',
  catch: 'try の中で投げられた例外を受け止めます。受け止めた例外は e という名前で使えます。例外が投げられなかったときは、この中は動きません。',
}
const explainShow = (text: string) =>
  text === MESSAGE.wait
    ? 'お客さんの画面に「注文しています…」と出します。'
    : text === MESSAGE.done
      ? 'お客さんの画面に「注文を受け付けました」と出します。'
      : 'お客さんの画面に「お支払いできませんでした」と出します。お客さんは、別の払い方でもう一度注文できます。'
const explainCall = (fn: Fn) =>
  fn === '注文する'
    ? '関数「注文する」を呼びます。下に並べた中身が動き、終わるまでこの行で待ちます。'
    : `関数「払う」に、金額 ${PRICE.toLocaleString('ja-JP')} を渡して呼びます。下に並べた中身が動き、終わるまでこの行で待ちます。`

/** 関数の中身を、画面に並べる行と、動かすための形にする */
export function compile(program: Program, fn: Fn, added: Stmt[] = []) {
  const lines: Line[] = []
  let n = 0
  const push = (text: string, depth: number, kind: LineKind, explain: string, stmt: Stmt | null, call?: Fn) => {
    const id = `${fn}.${n++}`
    const isAdded = stmt !== null && added.includes(stmt)
    lines.push({ id, fn, text, depth, kind, explain, call, ...(isAdded ? { added: true } : {}) })
    return id
  }
  const block = (stmts: Stmt[], depth: number): Node[] =>
    stmts.map((stmt) => {
      switch (stmt.k) {
        case 'show':
          return { stmt, id: push(`表示("${stmt.text}")`, depth, 'act', explainShow(stmt.text), stmt) }
        case 'call':
          return { stmt, id: push(`${stmt.fn}(${stmt.arg ?? ''})`, depth, 'act', explainCall(stmt.fn), stmt, stmt.fn) }
        case 'stock':
          return { stmt, id: push('在庫を減らす()', depth, 'act', EXPLAIN.stock, stmt) }
        case 'mail':
          return { stmt, id: push('メールを送る()', depth, 'act', EXPLAIN.mail, stmt) }
        case 'log':
          return { stmt, id: push('console.error(e)', depth, 'act', EXPLAIN.log, stmt) }
        case 'pay':
          return { stmt, id: push('残高 = 残高 - 金額', depth, 'act', EXPLAIN.pay, stmt) }
        case 'check': {
          const id = push('if (残高 < 金額) {', depth, 'act', EXPLAIN.check, stmt)
          const throwId = push(`throw new Error("${ERROR}")`, depth + 1, 'throw', EXPLAIN.throw, stmt)
          push('}', depth, 'brace', '', stmt)
          return { stmt, id, throwId }
        }
        case 'try': {
          const id = push('try {', depth, 'act', EXPLAIN.try, stmt)
          const body = block(stmt.body, depth + 1)
          const catchId = push('} catch (e) {', depth, 'act', EXPLAIN.catch, stmt)
          const handler = block(stmt.handler, depth + 1)
          push('}', depth, 'brace', '', stmt)
          return { stmt, id, catchId, body, handler }
        }
      }
    })
  const nodes = block(program[fn], 1)
  return { lines, nodes }
}

/** 画面に並べる行。呼ぶ行のすぐあとに、呼ばれる関数の行が続く(呼ばれる関数を、呼ぶ行の下に並べて見せるため) */
export function allLines(program: Program) {
  return (['ボタン', '注文する', '払う'] as Fn[]).flatMap((fn) => compile(program, fn).lines)
}

/* ---- 動かす ---- */

export type Effect =
  | { what: 'screen'; text: string }
  | { what: 'balance'; value: number }
  | { what: 'stock' }
  | { what: 'mail' }
  | { what: 'log'; text: string }

export type Event =
  /** 関数が呼ばれて、動き始めた */
  | { t: 'enter'; fn: Fn }
  /** 行が動いた */
  | { t: 'run'; line: string; effect?: Effect }
  /** if が「いいえ」だったので、動かなかった行(例外とは関係ない) */
  | { t: 'pass'; lines: string[] }
  /** 例外が投げられた */
  | { t: 'throw'; line: string }
  /** 例外のせいで飛ばされた行 */
  | { t: 'skip'; lines: string[] }
  /** 例外を持ったまま、関数を抜けた。to は呼んだ行。'top' はブラウザ */
  | { t: 'unwind'; fn: Fn; to: string | 'top' }
  /** ふつうに終わって、呼んだ行に戻った */
  | { t: 'leave'; fn: Fn; to: string | 'top' }
  /** catch が受け止めた */
  | { t: 'catch'; line: string }
  /** だれも受け止めなかった。ブラウザがコンソールに書き出した */
  | { t: 'uncaught'; text: string }

export interface Outcome {
  events: Event[]
  screen: string
  balance: number
  stock: boolean
  mail: boolean
  console: string[]
  /** 例外が、だれにも受け止められなかったか */
  uncaught: boolean
}

/** 文が受け持つ、動く行(飛ばしたと示す行) */
function acts(nodes: Node[]): string[] {
  return nodes.flatMap((n) => [n.id, ...(n.throwId ? [n.throwId] : []), ...acts(n.body ?? []), ...(n.catchId ? [n.catchId] : []), ...acts(n.handler ?? [])])
}

/** 押したときの出来事を、順に並べる */
export function run(program: Program, balance: number): Outcome {
  const events: Event[] = []
  const out: Outcome = { events, screen: '', balance, stock: false, mail: false, console: [], uncaught: false }
  const compiled = Object.fromEntries((['ボタン', '注文する', '払う'] as Fn[]).map((fn) => [fn, compile(program, fn)])) as Record<Fn, ReturnType<typeof compile>>
  const ok = true
  const thrown = false

  const block = (nodes: Node[]): boolean => {
    for (let i = 0; i < nodes.length; i++) {
      if (exec(nodes[i])) continue
      const rest = acts(nodes.slice(i + 1))
      if (rest.length) events.push({ t: 'skip', lines: rest })
      return thrown
    }
    return ok
  }
  const exec = (node: Node): boolean => {
    const { stmt } = node
    switch (stmt.k) {
      case 'show':
        out.screen = stmt.text
        events.push({ t: 'run', line: node.id, effect: { what: 'screen', text: stmt.text } })
        return ok
      case 'stock':
        out.stock = true
        events.push({ t: 'run', line: node.id, effect: { what: 'stock' } })
        return ok
      case 'mail':
        out.mail = true
        events.push({ t: 'run', line: node.id, effect: { what: 'mail' } })
        return ok
      case 'log': {
        const text = `Error: ${ERROR}`
        out.console.push(text)
        events.push({ t: 'run', line: node.id, effect: { what: 'log', text } })
        return ok
      }
      case 'pay':
        out.balance -= PRICE
        events.push({ t: 'run', line: node.id, effect: { what: 'balance', value: out.balance } })
        return ok
      case 'check':
        events.push({ t: 'run', line: node.id })
        if (out.balance < PRICE) {
          events.push({ t: 'throw', line: node.throwId! })
          return thrown
        }
        events.push({ t: 'pass', lines: [node.throwId!] })
        return ok
      case 'call':
        events.push({ t: 'run', line: node.id })
        return call(stmt.fn, node.id)
      case 'try': {
        events.push({ t: 'run', line: node.id })
        if (block(node.body!)) {
          events.push({ t: 'pass', lines: [node.catchId!, ...acts(node.handler!)] })
          return ok
        }
        events.push({ t: 'catch', line: node.catchId! })
        return block(node.handler!)
      }
    }
  }
  const call = (fn: Fn, from: string | 'top'): boolean => {
    events.push({ t: 'enter', fn })
    if (block(compiled[fn].nodes)) {
      events.push({ t: 'leave', fn, to: from })
      return ok
    }
    events.push({ t: 'unwind', fn, to: from })
    return thrown
  }

  if (!call('ボタン', 'top')) {
    const text = `Uncaught Error: ${ERROR}`
    out.console.push(text)
    out.uncaught = true
    events.push({ t: 'uncaught', text })
  }
  return out
}

/** 例外が投げられた所までの出来事と、そのあとの出来事に分ける(投げられた所で止めて見せる場面のため) */
export function splitAtThrow(events: Event[]) {
  const at = events.findIndex((e) => e.t === 'throw') + 1
  return { before: events.slice(0, at), after: events.slice(at) }
}

/** 例外のあとで、次に動く行(catch の行そのものは、受け止める印なので数えない) */
export function nextAfterThrow(events: Event[]): string | null {
  const next = splitAtThrow(events).after.find((e) => e.t === 'run')
  return next?.t === 'run' ? next.line : null
}
