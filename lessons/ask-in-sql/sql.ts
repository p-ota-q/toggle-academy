// DB の中の表と、SQL の1文を、画面から切り離して計算する部分。
// 画面(main.ts)は、ここで決めた「どの表の、どの行の、どの列か」と「何が変わったか」を、そのまま光らせる。

export type Value = string | number

export interface Row {
  /** 画面で行を見分けるための印。表の「番号」の列とは別に持つ */
  key: number
  cells: Value[]
}
export interface Table {
  name: string
  cols: string[]
  rows: Row[]
}
export type Db = Record<string, Table>

export interface Cond {
  col: string
  value: Value
}
export type Stmt =
  | { kind: 'select'; table: string; cols: string[]; where?: Cond }
  | { kind: 'update'; table: string; set: { col: string; value: Value }; where?: Cond }
  | { kind: 'insert'; table: string; values: Value[] }
  | { kind: 'delete'; table: string; where?: Cond }

/** 1文の中の、それぞれのかたまりが指すもの。表、行、列、足す行の中身 */
export type Role = 'table' | 'rows' | 'cols' | 'values'
export interface Clause {
  role: Role
  keyword: string
  rest: string
  /** 送ったあとに「?」で開ける、このかたまりの意味 */
  explain: string
}

const member = (key: number, name: string, pref: string, points: number): Row => ({ key, cells: [key, name, pref, points] })
const order = (key: number, who: number, item: string): Row => ({ key, cells: [key, who, item] })

/** どの場面も、この DB から始める。場面ごとに写しを作って使う */
export const BASE: Db = {
  会員: {
    name: '会員',
    cols: ['番号', '名前', '都道府県', 'ポイント'],
    rows: [member(1, '青木', '東京都', 120), member(2, '石田', '大阪府', 80), member(3, '上野', '東京都', 300), member(4, '江口', '福岡県', 50), member(5, '大塚', '大阪府', 200)],
  },
  注文: {
    name: '注文',
    cols: ['番号', '会員番号', '商品'],
    rows: [order(1, 1, 'ノート'), order(2, 3, 'ペン'), order(3, 2, 'はさみ'), order(4, 3, 'のり')],
  },
}

export const copyDb = (db: Db): Db =>
  Object.fromEntries(Object.entries(db).map(([k, t]) => [k, { ...t, cols: [...t.cols], rows: t.rows.map((r) => ({ key: r.key, cells: [...r.cells] })) }]))

/** SQL に書くときの値。文字は ' ' で囲む */
export const literal = (v: Value) => (typeof v === 'number' ? String(v) : `'${v}'`)

const whereClause = (w: Cond): Clause => ({
  role: 'rows',
  keyword: 'WHERE',
  rest: `${w.col} = ${literal(w.value)}`,
  explain: 'WHERE のあとに、どの行かを条件で書きます。ここの = は、等しいかを比べる印です。条件に合う行だけが対象になります。',
})

/** 書いてある順の、1文のかたまり */
export function clauses(s: Stmt): Clause[] {
  const list: Clause[] = []
  if (s.kind === 'select') {
    list.push(
      { role: 'cols', keyword: 'SELECT', rest: s.cols.join(', '), explain: 'SELECT のあとに、返してほしい列を書きます。いくつか並べるときは「,」で区切り、全部の列なら * と書きます。' },
      { role: 'table', keyword: 'FROM', rest: s.table, explain: 'FROM のあとに、どの表から探すかを書きます。' },
    )
    if (s.where) list.push(whereClause(s.where))
  } else if (s.kind === 'update') {
    list.push(
      { role: 'table', keyword: 'UPDATE', rest: s.table, explain: 'UPDATE のあとに、中身を書きかえる表を書きます。' },
      { role: 'cols', keyword: 'SET', rest: `${s.set.col} = ${literal(s.set.value)}`, explain: 'SET のあとに、どの列を何に書きかえるかを書きます。ここの = は「この値にする」という意味です。' },
    )
    if (s.where) list.push(whereClause(s.where))
  } else if (s.kind === 'insert') {
    list.push(
      { role: 'table', keyword: 'INSERT INTO', rest: s.table, explain: 'INSERT INTO のあとに、行を足す表を書きます。' },
      { role: 'values', keyword: 'VALUES', rest: `(${s.values.map(literal).join(', ')})`, explain: 'VALUES のあとに、足す行の中身を列の順に書きます。文字は \' \' で囲みます。' },
    )
  } else {
    list.push({ role: 'table', keyword: 'DELETE FROM', rest: s.table, explain: 'DELETE FROM のあとに、行を消す表を書きます。消すのは行まるごとで、列は選べません。' })
    if (s.where) list.push(whereClause(s.where))
  }
  return list
}

/** 1文を、1行の SQL の文字にする */
export const sqlText = (s: Stmt) => `${clauses(s).map((c) => `${c.keyword} ${c.rest}`).join(' ')};`

/** DB が考える順。表を決めて、行を絞って、列を選ぶ(または足す行を作る) */
const THINK: Role[] = ['table', 'rows', 'cols', 'values']
export const thinkOrder = (s: Stmt) => THINK.filter((r) => clauses(s).some((c) => c.role === r))

/** 見るだけの文か、DB の中の本物を変える文か */
export const changes = (s: Stmt) => s.kind !== 'select'

export const matches = (t: Table, row: Row, w?: Cond) => !w || row.cells[t.cols.indexOf(w.col)] === w.value

export interface Written {
  key: number
  col: string
  old: Value
  value: Value
}
export interface Outcome {
  /** 送ったあとの DB(元の db は変えない) */
  db: Db
  /** WHERE に合った行。WHERE のない INSERT は空 */
  hits: number[]
  /** 対象の列。SELECT の列か、UPDATE の SET の列 */
  cols: string[]
  /** SELECT で返ってきた写し */
  result?: { cols: string[]; rows: Value[][] }
  written: Written[]
  added?: Row
  removed: number[]
  /** DB からの返事 */
  reply: string
}

export function run(db: Db, s: Stmt): Outcome {
  const next = copyDb(db)
  const t = next[s.table]
  if (!t) throw new Error(`表がありません: ${s.table}`)
  const where = 'where' in s ? s.where : undefined
  const hit = s.kind === 'insert' ? [] : t.rows.filter((r) => matches(t, r, where))
  const hits = hit.map((r) => r.key)
  const base = { db: next, hits, cols: [] as string[], written: [] as Written[], removed: [] as number[] }
  if (s.kind === 'select') {
    const at = s.cols.map((c) => t.cols.indexOf(c))
    return { ...base, cols: s.cols, result: { cols: s.cols, rows: hit.map((r) => at.map((i) => r.cells[i])) }, reply: `${hit.length}行を返しました` }
  }
  if (s.kind === 'update') {
    const i = t.cols.indexOf(s.set.col)
    const written = hit.map((r) => {
      const old = r.cells[i]
      r.cells[i] = s.set.value
      return { key: r.key, col: s.set.col, old, value: s.set.value }
    })
    return { ...base, cols: [s.set.col], written, reply: `${hit.length}行を書きかえました` }
  }
  if (s.kind === 'insert') {
    const added = { key: Math.max(0, ...t.rows.map((r) => r.key)) + 1, cells: [...s.values] }
    t.rows.push(added)
    return { ...base, added, reply: '1行を足しました' }
  }
  t.rows = t.rows.filter((r) => !hits.includes(r.key))
  return { ...base, removed: hits, reply: `${hits.length}行を消しました` }
}

/* ---- 場面で送る SQL ---- */

export const ASK: Stmt = { kind: 'select', table: '会員', cols: ['名前'], where: { col: '都道府県', value: '東京都' } }
export const READ: Stmt = { kind: 'select', table: '会員', cols: ['名前', 'ポイント'], where: { col: '都道府県', value: '大阪府' } }
export const CHANGE: Stmt = { kind: 'update', table: '会員', set: { col: 'ポイント', value: 0 }, where: { col: '都道府県', value: '大阪府' } }
export const ADD: Stmt = { kind: 'insert', table: '会員', values: [6, '木村', '東京都', 0] }
export const REMOVE: Stmt = { kind: 'delete', table: '会員', where: { col: '番号', value: 2 } }
export const JUDGE: Stmt = { kind: 'delete', table: '注文', where: { col: '会員番号', value: 3 } }
