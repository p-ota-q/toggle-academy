// 画面のコードが「いつ」動くかを、1行ずつ数えるための小さな模型。
// ブラウザの本当の決まりのうち、このレッスンに要るところだけを同じ理由で動かす。
// - ページを開くと、上の行から1回だけ動いて終わる
// - addEventListener は、要素とイベントの種類ごとに、呼んでほしい関数をブラウザに登録する(その場では呼ばない)
// - イベントが起きると、ブラウザは登録された関数を呼ぶ。登録がなければ、何も呼ばない
// - 関数に ( ) を付けると、その場で呼ぶ。addEventListener に渡るのは、呼んだ答え(ここでは undefined)で、何も登録されない

/** いつのことか。1 がページを開いたとき。2 から先は、そのあと画面で起きたこと */
export type Moment = 1 | 2 | 3

export type Op =
  | { t: 'array'; name: string }
  | { t: 'func'; name: string }
  | { t: 'close' }
  | { t: 'push'; array: string; field: string }
  | { t: 'total'; out: string; field: string; price: number }
  | { t: 'listen'; target: string; type: string; fn: string; call: boolean }
  | { t: 'call'; fn: string }

export interface Line {
  code: string
  /** 字下げの段 */
  depth: number
  op: Op
  /** 行の「?」で開く、この行がすること */
  explain: string
}

export interface Listener {
  target: string
  type: string
  fn: string
}

export interface State {
  arrays: Record<string, string[]>
  fields: Record<string, string>
  outs: Record<string, string>
  listeners: Listener[]
  /** 行ごとに、動いたときを並べる */
  ran: Moment[][]
  /** コードの上からの実行が、終わったか */
  ended: boolean
}

export interface Beat {
  /** 今動いている行。null はコードの外(画面やブラウザ)で起きたこと */
  line: number | null
  /** その行に、いま見せる中身(HTML)。ないときは元のまま */
  code?: string
  /** 中の行を動かしている関数 */
  calling?: string
  /** 起きたイベントと、呼ぶ関数(登録がなければ null) */
  event?: { target: string; type: string; found: string | null }
  /** その行で起きたこと */
  note?: 'defined' | 'registered' | 'gave-undefined' | 'called' | 'no-listener' | 'ended' | 'typed'
  /** この拍のあとの状態 */
  state: State
}

export const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

/** コードの1行を HTML にする。part があれば、その部分に印を付ける */
export function lineHtml(code: string, part?: string, cls = '') {
  const color = (s: string) =>
    escape(s)
      .replace(/^(\s*)(const|function)(?= )/, '$1<span class="kw">$2</span>')
      .replace(/'([^']*)'/g, '<span class="str">\'$1\'</span>')
  const marked = (text: string) => {
    const at = part ? text.lastIndexOf(part) : -1
    if (at < 0 || !part) return color(text)
    return `${color(text.slice(0, at))}<mark class="${cls}">${color(part)}</mark>${color(text.slice(at + part.length))}`
  }
  // 最後の引数や、= の右側はひとまとまりにして、途中で折り返さない(「保存」と「())」が別の行に分かれないように)
  const comma = code.lastIndexOf(', ')
  const cut = comma >= 0 ? comma + 2 : code.indexOf(' = ') >= 0 ? code.indexOf(' = ') + 3 : -1
  if (cut < 0) return marked(code)
  return `${marked(code.slice(0, cut))}<span class="arg">${marked(code.slice(cut))}</span>`
}

const copy = (s: State): State => structuredClone(s)

export function start(lines: Line[], fields: Record<string, string>): State {
  return { arrays: {}, fields: { ...fields }, outs: {}, listeners: [], ran: lines.map(() => []), ended: false }
}

/** 関数の中身の行(定義の行と、閉じかっこの行のあいだ) */
export function bodyOf(lines: Line[], fn: string): number[] {
  const head = lines.findIndex((l) => l.op.t === 'func' && l.op.name === fn)
  if (head < 0) return []
  const out: number[] = []
  for (let i = head + 1; i < lines.length && lines[i].op.t !== 'close'; i++) out.push(i)
  return out
}
export const headOf = (lines: Line[], fn: string) => lines.findIndex((l) => l.op.t === 'func' && l.op.name === fn)

/** 1つの行を動かす。関数を呼ぶときは、その中の行も続けて動かす */
function exec(lines: Line[], at: number, s: State, m: Moment, beats: Beat[], calling?: string) {
  const { op, code } = lines[at]
  const mark = () => s.ran[at].push(m)
  switch (op.t) {
    case 'array':
      s.arrays[op.name] = []
      mark()
      beats.push({ line: at, calling, state: copy(s) })
      return
    case 'func':
      mark()
      beats.push({ line: at, note: 'defined', state: copy(s) })
      return
    case 'close':
      return
    case 'push':
      ;(s.arrays[op.array] ??= []).push(s.fields[op.field] ?? '')
      mark()
      beats.push({ line: at, calling, state: copy(s) })
      return
    case 'total':
      s.outs[op.out] = String(Number(s.fields[op.field]) * op.price)
      mark()
      beats.push({ line: at, calling, state: copy(s) })
      return
    case 'call':
      mark()
      beats.push({ line: at, code: lineHtml(code, `${op.fn}()`, 'call'), state: copy(s) })
      run(lines, op.fn, s, m, beats)
      return
    case 'listen':
      mark()
      if (!op.call) {
        // 関数そのものを渡す。ここでは呼ばずに、ブラウザが覚えておく
        if (!s.listeners.some((l) => l.target === op.target && l.type === op.type && l.fn === op.fn)) s.listeners.push({ target: op.target, type: op.type, fn: op.fn })
        beats.push({ line: at, code: lineHtml(code, op.fn, 'pass'), note: 'registered', state: copy(s) })
        return
      }
      // 保存() は、この行でその場で呼ぶ。渡るのは答えの undefined で、何も登録されない
      beats.push({ line: at, code: lineHtml(code, `${op.fn}()`, 'call'), state: copy(s) })
      run(lines, op.fn, s, m, beats)
      beats.push({ line: at, code: lineHtml(code.replace(`${op.fn}()`, 'undefined'), 'undefined', 'gave'), note: 'gave-undefined', state: copy(s) })
      return
  }
}

/** 関数を呼んで、中の行を動かす */
function run(lines: Line[], fn: string, s: State, m: Moment, beats: Beat[]) {
  const head = headOf(lines, fn)
  if (head < 0) return
  beats.push({ line: head, calling: fn, note: 'called', state: copy(s) })
  for (const at of bodyOf(lines, fn)) exec(lines, at, s, m, beats, fn)
}

/** ページを開く。上の行から1回だけ動かして、終わる */
export function open(lines: Line[], s: State): Beat[] {
  const beats: Beat[] = []
  for (let at = 0; at < lines.length; at++) {
    if (lines[at].depth > 0 || lines[at].op.t === 'close') continue
    exec(lines, at, s, 1, beats)
  }
  s.ended = true
  beats.push({ line: null, note: 'ended', state: copy(s) })
  return beats
}

/** 画面で値が変わる(人が書く、選ぶ)。コードは動かない */
export function change(s: State, field: string, value: string): Beat[] {
  s.fields[field] = value
  return [{ line: null, note: 'typed', state: copy(s) }]
}

/** 画面でイベントが起きる。ブラウザは、その要素とイベントの種類に登録された関数を、登録した順に呼ぶ */
export function fire(lines: Line[], s: State, target: string, type: string, m: Moment): Beat[] {
  const beats: Beat[] = []
  const found = s.listeners.filter((l) => l.target === target && l.type === type)
  if (!found.length) {
    beats.push({ line: null, event: { target, type, found: null }, note: 'no-listener', state: copy(s) })
    return beats
  }
  for (const l of found) {
    beats.push({ line: null, event: { target, type, found: l.fn }, state: copy(s) })
    run(lines, l.fn, s, m, beats)
  }
  return beats
}

/** 行ごとの、動いたときと回数。[[1, 1]] は「1 で1回」 */
export function badges(ran: Moment[]): [Moment, number][] {
  const out: [Moment, number][] = []
  for (const m of ran) {
    const last = out.at(-1)
    if (last && last[0] === m) last[1] += 1
    else out.push([m, 1])
  }
  return out
}
