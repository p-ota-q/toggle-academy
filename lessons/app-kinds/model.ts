// 直した版が、8人のお客さんの手元に、いつ届くかの計算。画面からは切り離して、テストをかける

export type Version = '1.0' | '1.1'
export const PEOPLE = 8

/* ---------- Web アプリ: 開くたびに、サーバーから受け取る ---------- */

/** 1人の端末の様子。Web アプリは、開いている間だけ、受け取った版が端末にある */
export interface WebPhone {
  open: boolean
  /** 開いたときに受け取った版。閉じている端末には、何も入っていない */
  version?: Version
}

/** 直した版をサーバーに置いたとき(13時)の様子。朝から開いたままの人が2人いる */
export const webStart = (): WebPhone[] =>
  Array.from({ length: PEOPLE }, (_, i) => (i === 0 || i === 4 ? { open: true, version: '1.0' } : { open: false }))

export interface WebEvent {
  hour: number
  who: number
  /** 開いたままの人が、読み込み直した */
  reload?: boolean
}
/** 13時のあとに、アプリを開いた人。4番目と7番目の人は、今日は開かない */
export const WEB_DAY: WebEvent[] = [
  { hour: 14, who: 2 },
  { hour: 15, who: 0, reload: true },
  { hour: 17, who: 5 },
  { hour: 19, who: 7 },
  { hour: 20, who: 1 },
  { hour: 22, who: 4, reload: true },
]
export const WEB_FROM = 13
export const WEB_UNTIL = 23

/** 開くと、そのときサーバーにある版を受け取る */
export function openApp(phones: WebPhone[], who: number, server: Version): WebPhone[] {
  return phones.map((p, i) => (i === who ? { open: true, version: server } : p))
}

/** 古い版のまま使っている人の数 */
export const usingOld = (phones: { version?: Version }[]) => phones.filter((p) => p.version === '1.0').length

/* ---------- ストアで配るアプリ: 端末の中に入っていて、持ち主の更新で入れかわる ---------- */

export type Stage = 'fixed' | 'review' | 'morning' | 'week' | 'month'
export const STAGES: Stage[] = ['fixed', 'review', 'morning', 'week', 'month']

/** 1か月たっても更新しない人と、その理由 */
export const STAY: Record<number, string> = { 2: '自動更新オフ', 4: '空き容量不足' }
/** 自動の更新や、本人の更新で 1.1 になった時期 */
const UPDATED: Record<number, Stage> = { 1: 'morning', 3: 'morning', 6: 'morning', 0: 'week', 5: 'week', 7: 'month' }

export interface StoreState {
  /** 審査の箱にある版 */
  review?: Version
  /** ストアが配っている版 */
  store: Version
  phones: Version[]
}

export function storeAt(stage: Stage): StoreState {
  const n = STAGES.indexOf(stage)
  const phones = Array.from({ length: PEOPLE }, (_, i) => {
    const at = UPDATED[i]
    return at && STAGES.indexOf(at) <= n ? '1.1' : '1.0'
  }) as Version[]
  return { review: stage === 'review' ? '1.1' : undefined, store: n >= STAGES.indexOf('morning') ? '1.1' : '1.0', phones }
}

/** 残った人を 1.1 にできるのはだれか。端末の中の版を入れかえられるのは、持ち主の更新だけ */
export type Who = 'maker' | 'store' | 'owner'
export function tryUpdate(phones: Version[], who: Who): Version[] {
  return who === 'owner' ? phones.map(() => '1.1') : phones
}

/* ---------- どの作り方にするか ---------- */

export type Kind = 'web' | 'pwa' | 'store'
export type Wish = 'fast-fix' | 'notify' | 'bluetooth' | 'monthly-fix'

/** その作り方で、願いがかなうか。iPhone で使う前提 */
export function grants(kind: Kind, wish: Wish): boolean {
  switch (wish) {
    // 直しを、次に開いたときに届ける: サーバーから受け取る作りだけ
    case 'fast-fix':
      return kind !== 'store'
    // iPhone に通知を送る: ブラウザで開いたページには届かない。ホーム画面に置いた Web アプリ(PWA)と、ストアのアプリは送れる
    case 'notify':
      return kind !== 'web'
    // iPhone から Bluetooth の機器につなぐ: iPhone のブラウザが対応していないので、ストアのアプリだけ
    case 'bluetooth':
      return kind === 'store'
    // 直しは月に1回でよい: 審査と更新を待っても間に合う
    case 'monthly-fix':
      return true
  }
}
export const fits = (kind: Kind, wishes: Wish[]) => wishes.every((w) => grants(kind, w))
