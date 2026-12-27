// 架空のお弁当の注文アプリ。お客さんのスマホでも、開発者の PC でも、同じこの計算で動く。
// 画面の結果(注文できた、できなかった)は台本ではなく、手順をこの計算に通した答え。
// 不具合: クーポンを使ったときの金額をアプリが覚えておき、そのあと個数を変えても、その古い金額を送っていた。
// お店の側(サーバー)は金額を計算し直して比べるので、合わない注文を断る。

export type Step = 'coupon' | 'two' | 'tea' | 'order'

/** 手順の名前。報告にも、開発者が試す手順にも、同じ名前を使う */
export const STEP_NAME: Record<Step, string> = {
  coupon: 'クーポンを使う',
  two: '2個にする',
  tea: 'お茶を入れる',
  order: '注文する',
}

export const BENTO = 480
export const TEA = 150
export const DISCOUNT = 100

export interface Outcome {
  /** 最後まで進めたか(注文できた、またはクーポンが使えた) */
  ok: boolean
  /** 画面に出る文 */
  message: string
  qty: number
  tea: boolean
  coupon: boolean
  /** 画面に出ている合計 */
  total: number
  /** 注文したとき、アプリが送った金額 */
  sent?: number
  /** お店の側が計算し直した金額 */
  correct?: number
  /** クーポンを断られたか */
  refused?: boolean
}

export const ORDER_FAILED = '注文できませんでした。もう一度お試しください。'
export const COUPON_REFUSED = 'このクーポンは使えません'

/** 手順を、頭から順に実行する。fixed は、開発者が直したあとのアプリ */
export function run(steps: Step[], { fixed = false } = {}): Outcome {
  let qty = 1
  let tea = false
  let coupon = false
  /** クーポンを使ったときに覚えた金額(不具合の元) */
  let remembered = 0
  const total = () => qty * BENTO + (tea ? TEA : 0) - (coupon ? DISCOUNT : 0)
  const now = (ok: boolean, message: string, more: Partial<Outcome> = {}): Outcome => ({ ok, message, qty, tea, coupon, total: total(), ...more })
  // 最後に画面に出ている文と、注文したときの金額。途中の手順のあとも、そのときの個数と合計で返す
  let message = ''
  let paid: Partial<Outcome> = {}
  for (const step of steps) {
    if (step === 'two') qty = 2
    if (step === 'tea') tea = true
    if (step === 'coupon') {
      // お弁当の注文に使えるクーポン。確かめ方の不具合で、お茶が入っていると断ってしまう
      if (tea) return now(false, COUPON_REFUSED, { refused: true })
      coupon = true
      remembered = total()
      message = `${DISCOUNT}円引き`
    }
    if (step === 'order') {
      const sent = coupon && !fixed ? remembered : total()
      const correct = total()
      if (sent !== correct) return now(false, ORDER_FAILED, { sent, correct })
      message = '注文できました'
      paid = { sent, correct }
    }
  }
  return now(true, message, paid)
}

/** 円の書き方(1,440円) */
export const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`
