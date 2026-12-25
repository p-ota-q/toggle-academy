// 架空のケーキ屋のページと、ブラウザが頼むものの一覧。画面に何が出るかは、どの頼みに返事が来たかだけで決まる。
// 絵の台本ではなく、この計算の結果を描く(テストは page.test.ts)

export type Kind = 'html' | 'css' | 'js' | 'img'
export type Status = 200 | 404
export interface Resource {
  /** 頼むときの名前(記録に出る名前) */
  name: string
  kind: Kind
  /** 画面のどこになるか。写真なら、ケーキの名前 */
  label: string
  /** 写真の色(絵の中だけで使う) */
  color?: string
}

export const PAGE: Resource = { name: '/', kind: 'html', label: 'ページ本体' }

const CAKES: [string, string][] = [
  ['ショートケーキ', '#f6a5b4'], ['チョコケーキ', '#7a4a2e'], ['モンブラン', '#c99a5b'], ['チーズケーキ', '#f3d27a'], ['いちごタルト', '#e04f6a'],
  ['ロールケーキ', '#f1c48f'], ['シュークリーム', '#e8b765'], ['プリン', '#f0b43c'], ['ガトーショコラ', '#4e2c1c'], ['ミルフィーユ', '#e9d3a5'],
  ['抹茶ケーキ', '#6f9a3c'], ['レモンケーキ', '#f5dd3b'], ['シフォンケーキ', '#f4e2b8'], ['エクレア', '#8a5532'], ['ティラミス', '#a5784f'],
  ['フルーツタルト', '#f08c3a'], ['マカロン', '#c995e0'], ['ベイクドチーズ', '#d9a441'], ['パウンドケーキ', '#c98b4a'], ['カップケーキ', '#8fc7ea'],
  ['ブルーベリータルト', '#4a5fb0'], ['桃のケーキ', '#f7b9a0'], ['栗のタルト', '#9b6a3c'], ['紅茶のケーキ', '#b57a52'], ['ゆずのケーキ', '#f2c230'],
  ['りんごのタルト', '#d9452f'],
]
/** 最初のページにあるケーキの数。26個目は、あとでお店の人が足す */
export const FIRST_CAKES = 25
export const cakeName = (i: number) => `cake${String(i + 1).padStart(2, '0')}.jpg`

export function cakes(count: number): Resource[] {
  return CAKES.slice(0, count).map(([label, color], i) => ({ name: cakeName(i), kind: 'img', label, color }))
}

/** HTML に「これも」と書いてあるもの。上から読んだ順 */
export function linked(count = FIRST_CAKES): Resource[] {
  return [
    { name: 'style.css', kind: 'css', label: '見た目' },
    { name: 'shop.js', kind: 'js', label: '動き' },
    { name: 'logo.png', kind: 'img', label: 'お店のマーク' },
    ...cakes(count),
    { name: 'map.png', kind: 'img', label: '地図' },
  ]
}

export interface Request { res: Resource; status: Status }

/**
 * ブラウザが頼む順番と、その返事。
 * - 最初に、ページ本体(HTML)を1回頼む
 * - 返ってきた HTML に書いてあるものを、続けて1つずつ頼む。limit で、そこまでで頼むのをやめた場合を作れる
 * - ページ本体が見つからなければ、HTML が届かないので、ほかは頼まない
 */
export function plan(count = FIRST_CAKES, missing: ReadonlySet<string> = new Set(), limit = Infinity): Request[] {
  const status = (r: Resource): Status => (missing.has(r.name) ? 404 : 200)
  const first: Request = { res: PAGE, status: status(PAGE) }
  if (first.status === 404) return [first]
  return [first, ...linked(count).map((res) => ({ res, status: status(res) }))].slice(0, limit)
}

/** 画面の様子。頼みが全部終わったあとの形 */
export interface View {
  mode: 'blank' | 'wait' | 'page' | 'notfound'
  /** 見た目(CSS)が届いたか */
  styled: boolean
  count: number
  /** 写真や絵ごとに、届いた(ok)、失敗した(broken)、まだ頼んでいない(none) */
  images: Record<string, 'ok' | 'broken' | 'none'>
}

export function viewOf(done: Request[], count = FIRST_CAKES, finished = true): View {
  const got = new Map(done.map((r) => [r.res.name, r.status]))
  const images: View['images'] = {}
  for (const r of linked(count)) if (r.kind === 'img') images[r.name] = got.get(r.name) === 200 ? 'ok' : got.get(r.name) === 404 ? 'broken' : 'none'
  const page = got.get(PAGE.name)
  const css = got.get('style.css')
  // 見た目の返事が来るまでは、ブラウザは画面を出さずに待つ。来なかった(失敗した、頼まなかった)ときは、見た目なしで出す
  const mode: View['mode'] = page === undefined ? (finished ? 'blank' : 'wait') : page === 404 ? 'notfound' : css === undefined && !finished ? 'wait' : 'page'
  return { mode, styled: css === 200, count, images }
}
