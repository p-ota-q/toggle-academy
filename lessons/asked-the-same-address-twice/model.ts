// 申し込みの画面で、お客さんが書くもの。画面に描く部分(main.ts)から切り離して、テストをかける。
// 住所、名前、メールアドレスは、どれも架空のもの。

/** 1画面目に書いた住所。引っ越したばかりのお客さんの、新しい住所 */
export const ADDRESS = { town: 'かもめ市なぎさ町', number: '2-14-3', building: 'しおかぜハイツ201' } as const

/** 2画面目で「番地はどれでしたか」と聞くときの答え。1つだけが、1画面目に書いたもの */
export const NUMBER_CHOICES = ['2-41-3', '2-14-3', '2-14-8'] as const

/** 文字の数。かなも漢字も1文字と数える */
export const chars = (text: string) => [...text].length

/** 住所を1回書くと、お客さんが打つ文字の数 */
export const addressChars = (number: string = ADDRESS.number) => chars(ADDRESS.town) + chars(number) + chars(ADDRESS.building)

/** 2つの文字で、ちがう文字の位置。長さがちがうときは、長いほうの残りも全部ちがうとする */
export function differs(a: string, b: string): number[] {
  const x = [...a]
  const y = [...b]
  const out: number[] = []
  for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) out.push(i)
  return out
}

/** 覚えちがえたときに書く番地。14 と 41 を取りちがえた */
export const MISREMEMBERED = '2-41-3'

/* ---- 2画面目の直し方 ---- */
export type Fix = 'note' | 'prefill' | 'same' | 'twice'
export interface FixResult {
  /** 2画面目で、お客さんが打つ文字の数 */
  typed: number
  /** お店に記録される、お届け先の番地 */
  stored: string
  /** 2画面目で、2つの欄が同じかを確かめたか。確かめたら、その結果 */
  matched?: boolean
}
/** 覚えちがいをしたお客さん(番地を 2-41-3 と覚えている)が、それぞれの直し方の2画面目を通ったとき */
export function throughFix(fix: Fix): FixResult {
  switch (fix) {
    // 注意書きを読んでも、書くのは同じ。覚えちがいは、覚えちがいのまま書く
    case 'note': return { typed: addressChars(MISREMEMBERED), stored: MISREMEMBERED }
    // 1画面目に書いたものが入っている。書くものはない
    case 'prefill': return { typed: 0, stored: ADDRESS.number }
    // 「1画面目と同じ」を選ぶだけ。書くものはない
    case 'same': return { typed: 0, stored: ADDRESS.number }
    // 2回書く。覚えちがいは、2回とも同じに書くので、確かめても同じになる
    case 'twice': {
      const first = MISREMEMBERED
      const second = MISREMEMBERED
      return { typed: addressChars(first) + addressChars(second), stored: first, matched: first === second }
    }
  }
}
export const isRight = (fix: Fix) => throughFix(fix).stored === ADDRESS.number

/* ---- 担当ごとの画面 ---- */
export interface Field { label: string; what: string }
export interface Screen { title: string; owner: string; fields: Field[] }
export const SCREENS: Screen[] = [
  { title: '会員登録', owner: '会員の担当', fields: [
    { label: '名前', what: 'name' },
    { label: 'メールアドレス', what: 'email' },
    { label: '住所', what: 'address' },
    { label: 'パスワード', what: 'password' },
  ] },
  { title: 'お届け先', owner: '配送の担当', fields: [
    { label: 'お届け先の名前', what: 'name' },
    { label: 'お届け先の住所', what: 'address' },
    { label: '届ける日', what: 'date' },
  ] },
  { title: 'お支払い', owner: '支払いの担当', fields: [
    { label: 'カード番号', what: 'card' },
    { label: '請求先の住所', what: 'address' },
    { label: 'メールアドレス', what: 'email' },
  ] },
]
/** お客さんの順に通したとき、それぞれの欄が、同じことを聞く何回目か。[画面][欄] */
export function askedTimes(screens: Screen[]): number[][] {
  const seen = new Map<string, number>()
  return screens.map((s) => s.fields.map((f) => {
    const n = (seen.get(f.what) ?? 0) + 1
    seen.set(f.what, n)
    return n
  }))
}

/* ---- 確かめるための2回目 ---- */
/** お客さんの名前は「さくら」。メールアドレスの名前の部分を、u と r を入れかえて打ってしまった */
export const EMAIL: { meant: string; typed: string; domain: string } = { meant: 'sakura', typed: 'sakrua', domain: 'example.com' }
/** 大きく見せたときに、タップできる部分。まちがっているのは最初の部分だけ */
export const EMAIL_PARTS = [
  { text: EMAIL.typed, wrong: EMAIL.typed !== EMAIL.meant },
  { text: '@', wrong: false },
  { text: 'example', wrong: false },
  { text: '.com', wrong: false },
]
/** 上の欄を下の欄にコピーして貼ると、まちがいごと同じになる */
export const pasted = (above: string) => above
