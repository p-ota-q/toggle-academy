// 検索の順番の決め方を、小さな模型にしたもの。画面(main.ts)から切り離して、テストをかける。
// 実際の検索は、もっと多くの手がかりを使う。ここでは、題材の説明に要る4つだけにした(「もう少し詳しく」に書く)

/** 検索の会社が点を付ける手がかり。書いてあることが正しいかは、この中にない */
export const SIGNALS = ['words', 'links', 'easy', 'fresh'] as const
export type Signal = (typeof SIGNALS)[number]
export type Scores = Record<Signal, number>

/** 1つの手がかりの点の、いちばん上 */
export const MAX_POINT = 5

export interface Page {
  id: 'shop' | 'matome' | 'diary' | 'hospital'
  /** 結果に小さく出る、サイトの名前 */
  site: string
  title: string
  /** 結果の題名の下に出る説明 */
  snippet: string
  scores: Scores
}

// 架空のサイトとページ
export const PAGES: Page[] = [
  {
    id: 'shop',
    site: 'ひざニコ研究所',
    title: 'ひざの痛みが治る！飲むだけ1週間',
    snippet: '飲むだけで、1週間でひざの痛みが治ります。',
    scores: { words: 5, links: 3, easy: 5, fresh: 3 },
  },
  {
    id: 'matome',
    site: 'くらしの知恵まとめ',
    title: 'ひざの痛みを治す方法10選',
    snippet: 'ひざの痛みを治す方法を、10個まとめました。',
    scores: { words: 4, links: 2, easy: 3, fresh: 3 },
  },
  {
    id: 'diary',
    site: 'ゆるっと日記',
    title: 'ひざが痛かった私が試したこと',
    snippet: '半年ひざが痛かった私が、試したことを書きます。',
    scores: { words: 3, links: 1, easy: 2, fresh: 2 },
  },
  {
    id: 'hospital',
    site: 'かもめ市立病院',
    title: '膝関節痛の受診の目安について',
    snippet: '痛みが続くときや腫れたときの、受診の目安です。',
    scores: { words: 1, links: 2, easy: 1, fresh: 2 },
  },
]

/** 1番目のページの、根拠のない文を正しく直したもの。言葉や紹介、読みやすさ、新しさは変わらない */
export const FIXED_SNIPPET = '飲むだけで治るという根拠は、まだありません。'

/** 病院のページの、書き方だけを変える工夫。書いてあること(中身)は変えない */
export interface Edit {
  id: 'title' | 'easy' | 'links'
  label: string
  signal: Signal
  /** 変えたあとの点 */
  to: number
  /** 題名も変わるとき */
  title?: string
}
export const EDITS: Edit[] = [
  { id: 'title', label: '題名に検索の言葉を入れる', signal: 'words', to: 5, title: 'ひざの痛みを治すには？受診の目安' },
  { id: 'easy', label: 'スマホで読みやすくする', signal: 'easy', to: 5 },
  { id: 'links', label: 'ほかから紹介してもらう', signal: 'links', to: 5 },
]

export const total = (s: Scores) => SIGNALS.reduce((sum, k) => sum + s[k], 0)

/** 点の高い順に並べる。同じ点のときは、元の順のまま(この模型では同じ点にならないように作る) */
export function rank(pages: Page[]): Page[] {
  return pages
    .map((page, i) => ({ page, i }))
    .sort((a, b) => total(b.page.scores) - total(a.page.scores) || a.i - b.i)
    .map(({ page }) => page)
}

/** 病院のページに、選んだ工夫をした結果。元の配列は変えない */
export function applyEdits(pages: Page[], done: Edit['id'][]): Page[] {
  return pages.map((page) => {
    if (page.id !== 'hospital') return page
    const scores = { ...page.scores }
    let title = page.title
    for (const edit of EDITS.filter((e) => done.includes(e.id))) {
      scores[edit.signal] = edit.to
      if (edit.title) title = edit.title
    }
    return { ...page, title, scores }
  })
}

/** 1番目のページの文を正しく直した結果。点はどれも変えない */
export function fixSnippet(pages: Page[]): Page[] {
  return pages.map((page) => (page.id === 'shop' ? { ...page, snippet: FIXED_SNIPPET } : page))
}

/** 何番目か(1から) */
export const placeOf = (pages: Page[], id: Page['id']) => rank(pages).findIndex((p) => p.id === id) + 1

/** 一番上のページを開いたところ。だれが、何のために書いたかの手がかりと、そうでないところ */
export interface Part {
  id: string
  text: string
  /** 手がかりなら、それで分かること */
  clue?: 'who' | 'why'
}
export const SHOP_PAGE: Part[] = [
  { id: 'headline', text: 'ひざの痛みが治る！飲むだけ1週間' },
  { id: 'body', text: 'ひざの痛みは、年を重ねると多くの人が感じます。' },
  { id: 'review', text: 'お客様の声「階段が楽になりました」(60代)', clue: 'why' },
  { id: 'buy', text: '今だけ半額　ご購入はこちら', clue: 'why' },
  { id: 'owner', text: '運営: ひざニコ研究所株式会社(健康食品の販売)', clue: 'who' },
]
