// 注文履歴の画面を開いたとき、時間がたつと何が描かれるか。画面とは切り離して、テストできるようにする。

/** 画面を開く人。作った人のパソコンと、3人のお客さん */
export type Who = 'dev' | 'slow' | 'zero' | 'fail'

/** サーバーからの返事。at は、画面を開いてから届くまでの秒 */
export interface Reply {
  at: number
  ok: boolean
  items: string[]
}

export const ITEMS = ['マグカップ', 'ノート', 'ボールペン']

/** 作った人の手元は、試しのサーバーが同じパソコンで動き、試しの注文がいつも3件ある。
 *  お客さんは、電波が弱くて届くのが遅い人、まだ注文したことがない人、サーバーが不調で失敗が返る人 */
export const REPLIES: Record<Who, Reply> = {
  dev: { at: 0.03, ok: true, items: ITEMS },
  slow: { at: 3.5, ok: true, items: ITEMS },
  zero: { at: 0.4, ok: true, items: [] },
  fail: { at: 0.6, ok: false, items: [] },
}

/** 今どうなっているか。届くのを待っている、注文が届いた、0件が届いた、失敗が届いた */
export type Phase = 'waiting' | 'items' | 'empty' | 'failed'

export function phaseAt(reply: Reply, t: number): Phase {
  if (t < reply.at) return 'waiting'
  if (!reply.ok) return 'failed'
  return reply.items.length ? 'items' : 'empty'
}

/** 画面に描かれるもの。何も描かれない、注文の行、読み込み中の表示、0件の表示、失敗の表示 */
export type Screen = 'blank' | 'rows' | 'loading' | 'empty' | 'error'

/** 画面のコードが、届いた注文のほかに何を描くか。
 *  最初のコードは「届いた注文を1件ずつ並べる」だけなので、ほかの3つのときは何も描かない */
export interface Design {
  waiting: Screen
  empty: Screen
  failed: Screen
}
export const FIRST: Design = { waiting: 'blank', empty: 'blank', failed: 'blank' }
export const FIXED: Design = { waiting: 'loading', empty: 'empty', failed: 'error' }

export function screenAt(reply: Reply, t: number, design: Design): Screen {
  const phase = phaseAt(reply, t)
  return phase === 'items' ? 'rows' : design[phase]
}

/** 画面の下に出す、サーバーから届いたレスポンスの札 */
export function replyLabel(reply: Reply, t: number): string {
  const phase = phaseAt(reply, t)
  if (phase === 'waiting') return 'まだ届かない'
  if (phase === 'failed') return '失敗'
  return `注文${reply.items.length}件`
}

/** 開いてからの時間の文字。0.1秒より短いときは、小数2けたまで出す */
export const clock = (t: number) => `${t < 0.1 && t > 0 ? t.toFixed(2) : t.toFixed(1)}秒`
