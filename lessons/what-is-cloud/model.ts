// 絵の中で起きることを決める計算。画面とは分けて、テストで確かめる(model.test.ts)。
// 本物と同じ理由で起きるようにする:
// - クラウドで借りる1台は、クラウドの会社のデータセンターで、前から電源が入っている機械の空いた分。だから数分で使い始められる
// - 自分で買う機械は、注文してから届くまで待つ
// - 借りた1台が置かれる国と地域は、借りるときの設定(リージョン)で決まる。設定の画面には、最初からどこかの地域が選ばれている
// - 借りた1台は、その建物の機械の中にあるので、建物が止まれば止まる
// - 料金は、借りている間ずっとかかる。見に来る人がいなくても、画面を閉じても変わらない。返すと止まる

/** データセンターのある場所。abroad は、最初から選ばれている海外の地域 */
export type Place = 'tokyo' | 'abroad'
export const PLACE_NAME: Record<Place, string> = { tokyo: '東京の近く', abroad: 'アメリカ東部' }
/** 設定の画面に、最初から選ばれている地域。選び直さなければ、ここに置かれる */
export const DEFAULT_PLACE: Place = 'abroad'

/** あなたの1台の様子。returned は返した直後(空き)、taken は空いた分をほかの人が借りたところ */
export type Mine = 'none' | 'running' | 'returned' | 'taken'

/* ---- 建物の中の機械 ----
 * 3つの棚に4台ずつ、1台の機械を3つに区切って貸している。o はほかの人が借りている分、. は空き。
 * あなたの1台は、空いていた分(MINE)に入る */
export const RACKS = 3
export const ROWS = 4
export const PARTS = 3
export const CELLS = [
  ['oo.', 'ooo', 'o.o', 'ooo'],
  ['oo.', 'o.o', 'ooo', '.oo'],
  ['ooo', 'o.o', 'oo.', 'ooo'],
].flat().join('')
export const MINE = 1 * ROWS * PARTS + 1 * PARTS + 1 // 真ん中の棚の、上から2台目の真ん中

/** 1つの区切りの様子 */
export function cell(i: number, mine: Mine): 'mine' | 'other' | 'free' {
  if (i === MINE) return mine === 'running' ? 'mine' : mine === 'taken' ? 'other' : 'free'
  return CELLS[i] === 'o' ? 'other' : 'free'
}

/* ---- 用意するまでの日数 ---- */
/** 開店まで7日。買った機械が届くのは14日後。クラウドは数分 */
export const OPEN_DAY = 7
export const ARRIVE_DAY = 14
export type Get = 'buy' | 'borrow'
/** 開店日に、予約ページが動いているか */
export const readyOnOpening = (how: Get) => how === 'borrow' || ARRIVE_DAY <= OPEN_DAY

/* ---- お客さんのスマホから、予約ページを開けるか ---- */
export interface Building {
  power: boolean
  mine: Mine
}
/** 建物に電気が来ていて、あなたの1台を借りているときだけ、ページが返ってくる */
export const opens = (b: Building) => b.power && b.mine === 'running'

/** 停電。建物の中の機械は、ほかの人の分も含めて、全部止まる */
export const blackout = (b: Building): Building => ({ ...b, power: false })

/* ---- 料金 ---- */
/** 1か月の料金(架空)。借りている間は、使われていなくてもかかる */
export const MONTHLY = 8000
/** 受付が終わったあとの、請求を止めるための選び方 */
export type Stop = 'wait' | 'close' | 'return'
/** 選んだあと、あなたの1台を借りたままか */
export const stillRenting = (how: Stop) => how !== 'return'
/** 受付が終わってから months か月の、請求の合計 */
export const billAfter = (how: Stop, months: number) => (stillRenting(how) ? MONTHLY * months : 0)

/** 金額を「24,000円」の形にする */
export const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`
