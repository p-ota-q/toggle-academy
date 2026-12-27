// 支払いのリクエストを、サーバーがどう受けるか。画面から切り離した計算だけを置く(pay.test.ts で確かめる)

export const PRICE = 1800

/** 金額を「1,800円」の形にする */
export const yen = (n: number) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}円`

/** スマホから送る1回分。purchase は何回目の買い物か(0 から)。送り直しは同じ purchase のまま */
export interface Send {
  purchase: number
  /** press は人がボタンを押した、auto はアプリの自動の再試行 */
  by: 'press' | 'auto'
  /** サーバーのレスポンスが、帰りの途中で途切れる */
  replyLost: boolean
}

/** 返事が来ず、もう一度押した(1冊のつもり) */
export const RETRY: Send[] = [
  { purchase: 0, by: 'press', replyLost: true },
  { purchase: 0, by: 'press', replyLost: false },
]
/** ボタンは押せなくしたが、アプリが自動でもう一度送った(1冊のつもり) */
export const AUTO: Send[] = [
  { purchase: 0, by: 'press', replyLost: true },
  { purchase: 0, by: 'auto', replyLost: false },
]
/** 友だちの分も、もう1冊買った(2冊のつもり) */
export const REBUY: Send[] = [
  { purchase: 0, by: 'press', replyLost: false },
  { purchase: 1, by: 'press', replyLost: false },
]

/** 買うつもりの冊数 */
export const wanted = (sends: Send[]) => new Set(sends.map((s) => s.purchase)).size

/** サーバーに届くリクエストの中身 */
export interface Req {
  item: string
  price: number
  /** 受付番号。買い物1回ごとにアプリが作り、送り直すときも同じ番号を付ける */
  key?: string
}

/** keys を渡すと、買い物ごとの受付番号を付けて送る */
export const toRequests = (sends: Send[], keys?: string[]): Req[] =>
  sends.map((s) => ({ item: '本1冊', price: PRICE, ...(keys ? { key: keys[s.purchase] } : {}) }))

/** サーバーの決まり
 *  every: 届くたびに請求する
 *  skipSame: 同じ中身が続いたら、2回目は請求しない
 *  keyCharge: 受付番号を見ずに、届くたびに請求する
 *  keyReplay: 控えにある受付番号なら、請求せず、控えの結果を返す
 *  keyError: 控えにある受付番号なら、請求せず、エラーを返す */
export type Rule = 'every' | 'skipSame' | 'keyCharge' | 'keyReplay' | 'keyError'

/** charged は請求した、skipped は請求しなかった、replayed は控えの結果を返した、refused はエラーを返した */
export type Act = 'charged' | 'skipped' | 'replayed' | 'refused'
export interface Handled {
  act: Act
  /** 画面に返すレスポンス */
  reply: 'done' | 'error'
}

const same = (a: Req, b: Req) => a.item === b.item && a.price === b.price && a.key === b.key

/** 届いた順に処理する。請求した合計と、1つずつの処理を返す */
export function serve(rule: Rule, reqs: Req[]) {
  const memo = new Map<string, Handled['reply']>()
  const handled: Handled[] = []
  let total = 0
  reqs.forEach((req, i) => {
    const charge = (): Handled => {
      total += req.price
      if (req.key) memo.set(req.key, 'done')
      return { act: 'charged', reply: 'done' }
    }
    const seen = req.key !== undefined && memo.has(req.key)
    if (rule === 'skipSame' && i > 0 && same(req, reqs[i - 1])) handled.push({ act: 'skipped', reply: 'done' })
    else if (rule === 'keyReplay' && seen) handled.push({ act: 'replayed', reply: memo.get(req.key!)! })
    else if (rule === 'keyError' && seen) handled.push({ act: 'refused', reply: 'error' })
    else handled.push(charge())
  })
  return { handled, total }
}

/** 冪等かどうかを確かめるリクエスト。apply は、サーバーのデータに1回効かせたあとの値 */
export interface Op {
  ask: string
  label: string
  start: string
  apply(value: string): string
  /** 2回届いても、1回のときと同じか */
  idempotent: boolean
}

export const OPS: Op[] = [
  { ask: 'ポイントに 100 を足す', label: 'ポイント', start: '300', apply: (v) => String(Number(v) + 100), idempotent: false },
  { ask: '表示名を「ゆう」にする', label: '表示名', start: 'ゆき', apply: () => 'ゆう', idempotent: true },
  { ask: '注文12 を取り消す', label: '注文12', start: '受付中', apply: () => '取り消し済み', idempotent: true },
]

/** 0回、1回、2回届いたあとの値 */
export const timeline = (op: Op) => {
  const once = op.apply(op.start)
  return [op.start, once, op.apply(once)]
}
