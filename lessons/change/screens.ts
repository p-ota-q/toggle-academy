export const OLD = 5000
export const NEW = 4000
/** 仕様変更のあとに来るお客さんの買い物。新しい決まりなら送料無料になる */
export const TOTAL = 4200

export interface Line {
  text: string
  /** この行に数が書いてあるとき、直す前と後 */
  edit?: { from: string; to: string }
}

export interface Screen {
  id: string
  name: string
  month: number
  /** 送料の決まりを使う画面か */
  usesRule: boolean
  /** 数を直接書いた場合のコード */
  direct: Line[]
  /** 決まりを外に出した場合のコード */
  shared: Line[]
  /** 中に書いてある数が limit のとき、お客さんに見えるもの */
  view(limit: number): string
}

const yen = (n: number) => `¥${n.toLocaleString('ja-JP')}`
const feeOf = (limit: number) => (TOTAL >= limit ? 0 : 500)
const feeText = (limit: number) => (feeOf(limit) ? '500円' : '無料')
const number = (text: string): Line => ({ text, edit: { from: '5000', to: '4000' } })
const plain = (text: string): Line => ({ text })

export const screens: Screen[] = [
  {
    id: 'cart',
    name: 'カート',
    month: 0,
    usesRule: true,
    direct: [plain('let fee = 500'), number('if (total >= 5000) fee = 0'), plain('show(total, fee)')],
    shared: [plain('const fee = shippingFee(total)'), plain('show(total, fee)')],
    view: (limit) => `合計 ${yen(TOTAL)}<b>送料 ${feeText(limit)}</b>`,
  },
  {
    id: 'product',
    name: '商品ページ',
    month: 1,
    usesRule: true,
    direct: [number('const rest = 5000 - total'), plain('if (rest > 0) show("あと", rest)'), plain('else show("送料無料")')],
    shared: [plain('const rest = FREE_FROM - total'), plain('if (rest > 0) show("あと", rest)'), plain('else show("送料無料")')],
    view: (limit) => (limit > TOTAL ? `<b>あと ${yen(limit - TOTAL)}</b>で送料無料` : '<b>送料無料</b>になります'),
  },
  {
    id: 'confirm',
    name: '注文の確認',
    month: 1,
    usesRule: true,
    direct: [number('const fee = total < 5000 ? 500 : 0'), plain('show(total + fee)')],
    shared: [plain('const fee = shippingFee(total)'), plain('show(total + fee)')],
    view: (limit) => `送料 ${feeText(limit)}<b>支払い ${yen(TOTAL + feeOf(limit))}</b>`,
  },
  {
    id: 'mail',
    name: '注文メール',
    month: 2,
    usesRule: true,
    direct: [plain('let fee = 500'), { text: 'if (total > 4999) fee = 0', edit: { from: '4999', to: '3999' } }, plain('send("送料", fee)')],
    shared: [plain('const fee = shippingFee(total)'), plain('send("送料", fee)')],
    view: (limit) => `ご注文ありがとう<b>送料 ${feeText(limit)}</b>`,
  },
  {
    id: 'mypage',
    name: 'マイページ',
    month: 2,
    usesRule: false,
    direct: [plain('let rank = "ふつう"'), number('if (point >= 5000) rank = "金"'), plain('show(point, rank)')],
    shared: [plain('let rank = "ふつう"'), number('if (point >= 5000) rank = "金"'), plain('show(point, rank)')],
    view: (limit) => `4,200ポイント<b>${4200 >= limit ? '金' : 'ふつう'}会員</b>`,
  },
  {
    id: 'staff',
    name: '店員用の画面',
    month: 3,
    usesRule: true,
    direct: [plain('const total = order.total'), number('const free = total >= 5000'), plain('show(free ? "無料" : "500円")')],
    shared: [plain('const fee = shippingFee(order.total)'), plain('show(fee ? "500円" : "無料")')],
    view: (limit) => `4,200円の注文<b>送料 ${feeText(limit)}</b>`,
  },
]

export const ruleCode: Line[] = [
  number('const FREE_FROM = 5000'),
  plain('const shippingFee = (total) =>\n  total >= FREE_FROM ? 0 : 500'),
]
