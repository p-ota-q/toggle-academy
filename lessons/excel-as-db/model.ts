// 予約表の動き。絵(main.ts)は、ここで計算した結果だけを見せる。台本ではなく、保存と書きこみの決まりから結果を出す

export type Who = 'a' | 'b'
export interface Row {
  name: string
  /** 人数のマスに書いた文字。表計算のマスには、数字でも文字でも入る */
  count: string
  /** その行を書いた人。前からある行は、だれのものでもない */
  by?: Who
}

/** 上書き保存: 置き場所のファイルを、PC の写しで丸ごと置きかえる。写しに無い行は、置き場所から消える */
export function saveFile(shelf: Row[], copy: Row[]) {
  const kept = new Set(copy.map(key))
  return { next: copy.map((r) => ({ ...r })), lost: shelf.filter((r) => !kept.has(key(r))) }
}
const key = (r: Row) => `${r.name}:${r.count}`

/** 人数の決まり(スキーマ)。1〜20 の数字だけ */
export const COUNT_RULE = { min: 1, max: 20 }
export function fitsSchema(row: Row) {
  if (!/^\d+$/.test(row.count)) return false
  const n = Number(row.count)
  return n >= COUNT_RULE.min && n <= COUNT_RULE.max
}

/** DB への書きこみ: 届いた1件だけを、表に足す。決まりがあれば、合わない1件は断る(表は変わらない) */
export function insert(table: Row[], row: Row, schema = false): { ok: boolean; table: Row[] } {
  if (schema && !fitsSchema(row)) return { ok: false, table }
  return { ok: true, table: [...table, { ...row }] }
}

/** 表計算の合計の式(SUM)。数字のマスだけを足し、文字の入ったマスは黙って飛ばす */
export function sum(rows: Row[]) {
  return rows.reduce((total, r) => (/^\d+$/.test(r.count) ? total + Number(r.count) : total), 0)
}
/** 合計で数えられていないマス */
export const uncounted = (rows: Row[]) => rows.filter((r) => !/^\d+$/.test(r.count))

/* ---- 教室の予約表 ---- */

export const BASE: Row[] = [
  { name: '森', count: '2' },
  { name: '林', count: '4' },
]
export const A_ROW: Row = { name: '青木', count: '2', by: 'a' }
export const A_ROW2: Row = { name: '木村', count: '1', by: 'a' }
export const B_ROW: Row = { name: '川野', count: '3', by: 'b' }
export const B_LOOSE: Row = { name: '川野', count: '3名くらい', by: 'b' }

/** 2人が同じ表を開き、1件ずつ書いて、order の順に保存する。最後の置き場所と、消えた行 */
export function twoSaves(order: Who[]) {
  const copies: Record<Who, Row[]> = { a: [...BASE, A_ROW], b: [...BASE, B_ROW] }
  let shelf = BASE
  const lost: Row[] = []
  for (const who of order) {
    const saved = saveFile(shelf, copies[who])
    shelf = saved.next
    lost.push(...saved.lost)
  }
  return { shelf, lost }
}

/** 開いたまま: B さんは朝の写しのまま。その間に A さんが2件書いて保存。昼に B さんが保存する */
export function leftOpen() {
  const morning = BASE
  const afterA = saveFile(morning, [...morning, A_ROW, A_ROW2]).next
  return { before: afterA, ...saveFile(afterA, [...morning, B_ROW]) }
}

/** DB に、2人が1件ずつ送る */
export function twoInserts(order: Who[]) {
  const rows: Record<Who, Row> = { a: A_ROW, b: B_ROW }
  return order.reduce((table, who) => insert(table, rows[who]).table, BASE)
}

/** 20人が同時に予約する(DB は1件ずつ受け取って足す) */
export const CROWD = ['小池', '中島', '大野', '石田', '山口', '坂本', '松井', '内田', '平野', '西村', '野口', '藤井', '岡田', '上野', '北川', '杉山', '森田', '安藤', '丸山', '今井'].map(
  (name, i): Row => ({ name, count: String((i % 3) + 1) }),
)
export const crowd = (table: Row[]) => CROWD.reduce((t, r) => insert(t, r, true).table, table)

/* ---- 問い。正解は、上の計算から決める ---- */

/** 開いたままの問い。答えの名前ごとに、計算の結果と合っているか */
export function leftOpenAnswers() {
  const { next, lost } = leftOpen()
  const has = (r: Row) => next.some((n) => n.name === r.name)
  return {
    all: lost.length === 0,
    aLost: !has(A_ROW) && !has(A_ROW2) && has(B_ROW),
    bMissing: !has(B_ROW),
  }
}

/** 合計の問い: 「3名くらい」を確定すると、合計はいくつか */
export const looseTotal = () => sum([...BASE, B_LOOSE])

/** 境目の問い。ファイルのままで困るかどうか */
export interface Room {
  id: 'one' | 'two' | 'order'
  /** 同時に書く人の数 */
  writers: number
  /** 人数を足して使うか(形がずれると、合計がずれる) */
  sums: boolean
}
export const ROOMS: Room[] = [
  { id: 'one', writers: 1, sums: false },
  { id: 'two', writers: 2, sums: false },
  { id: 'order', writers: 1, sums: true },
]
/** ファイルのままで困るか。同時に書く人が2人以上か、形がずれると困る使い方なら、困る */
export const troubled = (room: Room) => room.writers > 1 || room.sums
