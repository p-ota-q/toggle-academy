// 1回の頼み(リクエスト)が、画面から DB まで行って、返事(レスポンス)が戻るまでの道のり。
// 絵はこの計算の結果をなぞるだけにする。どこで切れたかで、DB に残るものと、画面に出るものが決まる。

/** 道の上の場所(絵の横の位置)。行きは左から右、帰りは右から左へ進む */
export const X = { screen: 92, cut: 148, server: 204, serverEnd: 272, db: 282 } as const

/** どこで切れるか。none は切れない */
export type Cut = 'none' | 'go' | 'back'
/** 頼みの中身。order は注文を新しく作る、look は入っている注文を見せてもらう */
export type Ask = 'order' | 'look'

export type Step =
  | { kind: 'move'; lane: 'go' | 'back'; from: number; to: number }
  | { kind: 'server' }
  | { kind: 'db' }
  | { kind: 'lost'; lane: 'go' | 'back' }

export interface Trip {
  steps: Step[]
  /** DB まで届いたか(注文なら、ここで帳簿に書かれる) */
  reachedDb: boolean
  /** 返事が画面まで届いたか */
  answered: boolean
}

export function plan(cut: Cut): Trip {
  const steps: Step[] = [{ kind: 'move', lane: 'go', from: X.screen, to: X.cut }]
  if (cut === 'go') return { steps: [...steps, { kind: 'lost', lane: 'go' }], reachedDb: false, answered: false }
  steps.push(
    { kind: 'move', lane: 'go', from: X.cut, to: X.server },
    { kind: 'server' },
    { kind: 'move', lane: 'go', from: X.server, to: X.db },
    { kind: 'db' },
    { kind: 'move', lane: 'back', from: X.db, to: X.server },
    { kind: 'move', lane: 'back', from: X.server, to: X.cut },
  )
  if (cut === 'back') return { steps: [...steps, { kind: 'lost', lane: 'back' }], reachedDb: true, answered: false }
  steps.push({ kind: 'move', lane: 'back', from: X.cut, to: X.screen })
  return { steps, reachedDb: true, answered: true }
}

/** DB の帳簿。注文の番号が並ぶ */
export type Ledger = number[]

/** 頼みが DB に届いたときに、帳簿がどう変わるか。注文は、届くたびに新しい1件になる。見せてもらうだけなら変わらない */
export function atDb(ledger: Ledger, ask: Ask): Ledger {
  return ask === 'order' ? [...ledger, ledger.length + 1] : ledger
}

/** 画面に出る結果。返事が届かなければ、画面は中で何が起きたかを知らないまま「失敗しました」を出す */
export type ScreenResult = { kind: 'ordered'; id: number } | { kind: 'found'; ids: number[] } | { kind: 'failed' }

export function run(cut: Cut, ask: Ask, ledger: Ledger): { trip: Trip; ledger: Ledger; screen: ScreenResult } {
  const trip = plan(cut)
  const after = trip.reachedDb ? atDb(ledger, ask) : ledger
  if (!trip.answered) return { trip, ledger: after, screen: { kind: 'failed' } }
  return { trip, ledger: after, screen: ask === 'order' ? { kind: 'ordered', id: after.length } : { kind: 'found', ids: after } }
}
