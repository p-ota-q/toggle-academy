// キャッシュの動きの計算。画面から切り離して、テストで確かめる。

/** 前の値段と、直した値段 */
export const OLD = 1200
export const NEW = 980

export const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`

/* ---------- 1. 30人が商品ページを開く ---------- */

/** 1人ぶんの表示。どこから値段を出したかと、出た値段 */
export interface Visit {
  from: 'db' | 'cache'
  price: number
}

/**
 * お客さんが1人ずつ順に開く。キャッシュを使うときは、写しがなければ DB に問い合わせて写し、あれば写しから答える。
 * cache は最初の写しの値段(なければ null)。お客さんの間は、DB の答えが返るより空いている(同時に来たときの話は「もう少し詳しく」)
 */
export function crowd(count: number, db: number, useCache: boolean, cache: number | null = null) {
  const visits: Visit[] = []
  let copy = cache
  for (let i = 0; i < count; i++) {
    if (useCache && copy !== null) visits.push({ from: 'cache', price: copy })
    else {
      visits.push({ from: 'db', price: db })
      if (useCache) copy = db
    }
  }
  return { visits, asks: visits.filter((v) => v.from === 'db').length, cache: copy }
}

/* ---------- 2. 期限(TTL)を付けた1時間 ---------- */

/** 12時から何分後に、店の人が値段を直すか(12時12分30秒) */
export const CHANGE_AT = 12.5
/** 1分に開くお客さんの数 */
export const PER_MINUTE = 40
export const HOUR = 60

export interface Segment {
  from: number
  to: number
  price: number
}
export interface Hour {
  ttl: number
  /** キャッシュを写し直した(DB に問い合わせた)時刻。12時からの分 */
  refreshes: number[]
  /** キャッシュに入っていた値段。お客さんに出る値段と同じ */
  cache: Segment[]
  /** DB の値段 */
  db: Segment[]
  /** 直してから、キャッシュが新しい値段になるまで(分) */
  staleMinutes: number
  stalePeople: number
  asks: number
}

/**
 * お客さんが途切れなく来るので、期限が切れた瞬間に次のお客さんが来て、DB に問い合わせて写し直す。
 * だから写し直す時刻は 0、ttl、2×ttl … になる
 */
export function hour(ttl: number, change = CHANGE_AT, length = HOUR, perMinute = PER_MINUTE): Hour {
  const refreshes: number[] = []
  for (let t = 0; t < length; t += ttl) refreshes.push(t)
  const priceAt = (t: number) => (t < change ? OLD : NEW)
  const cache = refreshes.map((r, i) => ({ from: r, to: refreshes[i + 1] ?? length, price: priceAt(r) }))
  // 1時間のうちに写し直さなければ、次に写し直すのは1時間のあと
  const fresh = refreshes.find((r) => r > change) ?? refreshes.length * ttl
  const staleMinutes = fresh - change
  return {
    ttl,
    refreshes,
    cache,
    db: [
      { from: 0, to: change, price: OLD },
      { from: change, to: length, price: NEW },
    ],
    staleMinutes,
    stalePeople: Math.round(staleMinutes * perMinute),
    asks: refreshes.length,
  }
}

/** 7.5 → 「7分半」、0.5 → 「30秒」 */
export function minutes(m: number) {
  const whole = Math.floor(m)
  const half = m - whole >= 0.5
  if (whole === 0) return half ? '30秒' : '0分'
  return `${whole}分${half ? '半' : ''}`
}

/** 店長の条件: 直してから、この分のうちに新しい値段が出ていればよい */
export const ALLOWED = 5
export const TTL_CHOICES = [1, 5, 60] as const

/** 条件を守る期限のうち、DB への問い合わせが一番少ないもの */
export function bestTtl(choices: readonly number[], allowed = ALLOWED) {
  // 運によらず守れるか(写しの古さは、長くても期限の長さまで)で選ぶ
  const safe = choices.filter((t) => t <= allowed)
  return safe.reduce((best, t) => (hour(t).asks < hour(best).asks ? t : best), safe[0])
}

/* ---------- 3. 直したときに、キャッシュを消す ---------- */

/** 値段の写しを持っているページ */
export const PAGES = ['商品ページ', 'コーヒー豆の一覧', 'おすすめ欄'] as const
export type Page = (typeof PAGES)[number]

export interface PageResult {
  page: Page
  /** 値段を直したあとの、そのページのキャッシュ。消したら null */
  cacheAfterSave: number | null
  /** 次に開いたお客さんに出た値段 */
  shown: number
  from: 'db' | 'cache'
}

/** 値段を直して、deleted のページの写しだけを消す。そのあと、3つのページを1人ずつ開く */
export function saveAndOpen(deleted: readonly Page[]): PageResult[] {
  return PAGES.map((page) => {
    const gone = deleted.includes(page)
    return { page, cacheAfterSave: gone ? null : OLD, shown: gone ? NEW : OLD, from: gone ? 'db' : 'cache' }
  })
}

/** 前の値段が出たページ */
export const stalePages = (results: PageResult[]) => results.filter((r) => r.shown !== NEW).map((r) => r.page)

/** 値段を保存するときに動くコード(この場面のもの) */
export const SAVE_CODE: { code: string; explain: string }[] = [
  { code: 'db.update("コーヒー豆", { price: 980 })', explain: 'DB にあるコーヒー豆の値段を 980 に書きかえます。' },
  { code: 'cache.delete("商品ページ")', explain: 'キャッシュから「商品ページ」の写しを消します。次にだれかが商品ページを開くと、写しがないので DB に問い合わせて、写し直します。' },
]
export const DELETED: Page[] = ['商品ページ']
