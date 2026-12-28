// 口コミのページと、それを返すサーバー。絵の中で起きることは、全部ここで計算する(main.ts は描くだけ)。
// お店、会員、住所、電話番号、メールアドレスは、どれも架空。

/** 会員の表の列。誕生日のクーポンのために、あとから「生年月日」を足す */
export type Column = '番号' | '名前' | 'メール' | '住所' | '電話' | '生年月日'
export const COLUMNS: Column[] = ['番号', '名前', 'メール', '住所', '電話']
export const ADDED: Column = '生年月日'
export const withAdded = (columns: Column[]) => (columns.includes(ADDED) ? columns : [...columns, ADDED])

/** 会員の表の行。生年月日は、列を足すまでは表にない */
export type Member = Record<Column, string>
export const MEMBERS: Member[] = [
  { 番号: '12', 名前: 'ハル', メール: 'haru@example.com', 住所: '架空市 東町 1-2', 電話: '090-0000-0000', 生年月日: '1994-04-01' },
  { 番号: '27', 名前: 'モモ', メール: 'momo@example.com', 住所: '架空市 西町 3-4', 電話: '080-0000-0000', 生年月日: '1988-09-15' },
  { 番号: '35', 名前: 'ソラ', メール: 'sora@example.com', 住所: '架空市 南町 5-6', 電話: '070-0000-0000', 生年月日: '2001-12-24' },
]

/** 口コミの表の行。だれが書いたかは、会員の番号だけを持つ */
export interface Review {
  stars: number
  text: string
  member: string
}
export const REVIEWS: Review[] = [
  { stars: 5, text: '焼きたてのパンが、とてもおいしかったです。', member: '12' },
  { stars: 4, text: 'クロワッサンが好きです。朝は混みます。', member: '27' },
  { stars: 4, text: '店員さんが親切でした。また来ます。', member: '35' },
]

/** 口コミのページの画面が、投稿者のうち使う項目 */
export const SCREEN_USES: Column[] = ['名前']

/** サーバーが投稿者を取り出す書き方。all は SELECT *(全部の列)、name は SELECT 名前(選んだ列だけ) */
export type Pick = 'all' | 'name'

/** レスポンスの1件。口コミの星と本文と、投稿者の項目 */
export interface Item {
  stars: number
  text: string
  poster: Partial<Member>
}

/** 会員の表(columns の列がある)から、pick の書き方で投稿者を取り出して、口コミのレスポンスを作る */
export function respond(pick: Pick, columns: Column[] = COLUMNS): Item[] {
  return REVIEWS.map((r) => {
    const row = MEMBERS.find((m) => m.番号 === r.member)!
    const take = pick === 'all' ? columns : SCREEN_USES.filter((c) => columns.includes(c))
    const poster: Partial<Member> = {}
    for (const c of take) poster[c] = row[c]
    return { stars: r.stars, text: r.text, poster }
  })
}

/** 画面に出る文字。画面は、投稿者のうち名前だけを使う。レスポンスにほかの項目があっても、画面は変わらない */
export const screenText = (items: Item[]) => items.map((i) => `${i.poster.名前 ?? ''} ${'★'.repeat(i.stars)} ${i.text}`)

/** レスポンスに入っているのに、画面に出していない項目 */
export const unused = (item: Item) => (Object.keys(item.poster) as Column[]).filter((c) => !SCREEN_USES.includes(c))

/** 場面3の直し方。screen は画面で出さない、https は通信を暗号化する、server はサーバーで名前だけを返す */
export type Fix = 'screen' | 'https' | 'server'
/** 直したあと、ブラウザに届くレスポンス。暗号化は途中だけで、届いたブラウザでは元に戻る */
export const afterFix = (fix: Fix): Item[] => respond(fix === 'server' ? 'name' : 'all')

/** 場面5の2つのコード。whole は会員の行をそのまま入れる。picked は名前だけを選んで入れる */
export type Style = 'picked' | 'whole'
export const styleToPick = (s: Style): Pick => (s === 'whole' ? 'all' : 'name')
