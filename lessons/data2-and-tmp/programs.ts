// このレッスンで読むコード。どれも架空のお店の、請求のメールを作るコード

/** 注文の中身。このコードより前に決まっている */
export const ORDER = { 税抜価格: 1000, 個数: 2 }
/** 正しい請求の金額と、決まりどおりのポイント(税抜の金額の100分の1) */
export const RIGHT_BILL = 2200
export const RIGHT_POINTS = 20

export const LINE1 = 'let tmp = 税抜価格 * 個数'
export const LINE2 = 'let data2 = tmp * 1.1'
/** 45行目。data2 を税抜だと思った人が、もう一度税を足した */
export const MAIL_TWICE = 'メールに書く(data2 * 1.1)'

/** 中身が分かる名前に、全部の場所で同じように変える */
export const BETTER = { tmp: '税抜合計', data2: '税込合計' }

export const MAIL_FIXED = 'メールに書く(税込合計)'
/** 46行目。ポイントの決まりは「税抜の金額の100分の1」 */
export const POINTS_WRONG = 'ポイントを付ける(税込合計 / 100)'
export const POINTS_FIXED = 'ポイントを付ける(税抜合計 / 100)'

/** 別のコードの、はじめの4行 */
export const SETTINGS = ['let 個数 = 2', 'let 税抜価格 = 1000', 'let 送り直す回数 = 3', 'let 待ち時間 = 5']
export const WAIT_FIXED = 'let 待ち秒数 = 5'
