// DB の中で、命令を1つずつ受け取ったときと、途中で止まったときに何が残るかを計算する。
// 画面の絵は、ここで計算した結果だけを見せる(台本にしない)。
//
// 仕組みは PostgreSQL の文書(3.4 Transactions、54.2 Message Flow)に合わせた。
// - BEGIN を書かないと、1つの命令ごとに、その場でコミットされる(自動コミット)
// - BEGIN のあとの変更は、COMMIT までは仮のもの。ほかの人からは見えず、COMMIT で全部が同時に見えるようになる
// - 接続が切れると、コミットしていない変更は取り消される(ロールバック)

export type Stmt =
  | { kind: 'begin'; sql: string; explain: string }
  | { kind: 'commit'; sql: string; explain: string }
  | { kind: 'change'; sql: string; explain: string; row: string; delta: number }

export interface Db {
  /** コミット済みの値。ほかの人から見え、止まっても残る */
  committed: Record<string, number>
  /** コミット前の値。BEGIN のあとだけある。null ならトランザクションの外 */
  pending: Record<string, number> | null
}

export const start = (rows: Record<string, number>): Db => ({ committed: { ...rows }, pending: null })

/** 命令を1つ受け取ったあとの DB */
export function apply(db: Db, s: Stmt): Db {
  const committed = { ...db.committed }
  const pending = db.pending && { ...db.pending }
  if (s.kind === 'begin') return { committed, pending: {} }
  if (s.kind === 'commit') return { committed: { ...committed, ...(pending ?? {}) }, pending: null }
  if (pending) {
    pending[s.row] = (pending[s.row] ?? committed[s.row]) + s.delta
    return { committed, pending }
  }
  // トランザクションの外。その1つの命令だけで始まり、すぐコミットされる
  committed[s.row] += s.delta
  return { committed, pending: null }
}

/** 接続が切れたあと(アプリのサーバーの電源が落ちたあと)の DB。コミット前の変更は取り消される */
export const cut = (db: Db): Db => ({ committed: { ...db.committed }, pending: null })

/** 初めの count 個の命令を送ったところで電源が落ちたら、再起動したあとに残る値 */
export function afterStop(rows: Record<string, number>, program: Stmt[], count: number) {
  let db = start(rows)
  for (const s of program.slice(0, count)) db = apply(db, s)
  return cut(db).committed
}

/** 最後まで送ったときの値 */
export const afterAll = (rows: Record<string, number>, program: Stmt[]) => afterStop(rows, program, program.length)

/** 今の値(コミット前の変更があれば、それを含む)。このトランザクションの中から見える値 */
export const inside = (db: Db, row: string) => db.pending?.[row] ?? db.committed[row]

/** 合計。ほかの人から見えるのは、コミット済みの値だけ */
export const total = (values: Record<string, number>, rows: string[]) => rows.reduce((sum, r) => sum + values[r], 0)

/** 3,000 → 「3,000」 */
export const yen = (n: number) => n.toLocaleString('en-US')
