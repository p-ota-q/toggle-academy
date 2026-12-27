// 画面から切り離した、アプリと相手のやりとりの決まり。main.ts が絵にし、sim.test.ts が確かめる。
// アプリ、町、キャンプ場、会社は、どれも架空のもの。

/** アプリがリクエストを送る相手 */
export type Peer = 'weather' | 'map' | 'own' | 'pay'

export const PEER_NAME: Record<Peer, string> = {
  weather: '天気の会社',
  map: '地図の会社',
  own: '自社のサーバー',
  pay: '支払いの会社',
}

/** キャンプ場の予約アプリが、開いたときにリクエストを送る相手。支払いの会社には、払うときだけ送る */
export const ON_OPEN: Peer[] = ['weather', 'map', 'own']

/** リクエストへの、相手の答え方。reply は返事が来る、silent は返事が来ない、refused は断られる */
export type Outcome = 'reply' | 'silent' | 'refused'

/** その日の、相手の様子 */
export interface World {
  /** 止まっている相手 */
  down?: Peer
  /** 天気の会社のレスポンスの形。old は気温の名前が temp、new は temperature */
  form?: 'old' | 'new'
  /** 天気の会社が、無料で受け付ける1日の回数 */
  limit?: number
  /** 今日すでに受け付けた回数 */
  used?: number
}

/** 相手が、このリクエストにどう答えるか */
export function answer(peer: Peer, world: World): Outcome {
  if (world.down === peer) return 'silent'
  if (peer === 'weather' && world.limit !== undefined && (world.used ?? 0) >= world.limit) return 'refused'
  return 'reply'
}

/** 天気の会社に送るリクエストの中身 */
export const forecastRequest = { town: 'ほしぞら市', day: '明日' } as const

export type Reply = Record<string, string | number>

/** 天気の会社が返すレスポンスの中身。中の計算の機械を変えても、形が同じなら中身の形は同じ */
export function forecastReply(form: World['form'] = 'old'): Reply {
  return form === 'new' ? { weather: '雨', temperature: 18, rain: 60 } : { weather: '雨', temp: 18, rain: 60 }
}

/** アプリが画面に出すために読む名前。アプリは、作ったときに書いたこの名前を読み続ける */
export const APP_READS = ['weather', 'temp', 'rain'] as const

/** アプリが画面に出す文字。JavaScript では、ない名前を読むと undefined になり、文字にすると「undefined」と出る */
export function weatherText(reply: Reply) {
  const read = (name: (typeof APP_READS)[number]) => String(reply[name])
  return { weather: read('weather'), temp: `${read('temp')}℃`, rain: `${read('rain')}%` }
}

/** アプリが読む名前のうち、レスポンスにないもの */
export const missing = (reply: Reply) => APP_READS.filter((name) => !(name in reply))

/* ---- 1日のリクエストの回数 ---- */

/** 1日にアプリが開かれる時刻(0時からの分)。6時から22時まで、だいたい同じ間をあけて opens 回 */
export function dayOpens(opens = 300, from = 6 * 60, to = 22 * 60): number[] {
  return Array.from({ length: opens }, (_, i) => Math.round(from + ((to - from) * i) / opens))
}

/** その時刻までに、天気の会社が受け付けた回数(上限まで)と、断った回数 */
export function countAt(minute: number, limit: number, opens = dayOpens()) {
  const asked = opens.filter((t) => t < minute).length
  return { used: Math.min(asked, limit), refused: Math.max(0, asked - limit) }
}

/** 上限に届いた時刻(分)。届かなければ undefined */
export const limitReachedAt = (limit: number, opens = dayOpens()) => (opens.length >= limit ? opens[limit - 1] : undefined)

/** 分を「13:20」の形にする */
export const clock = (minute: number) => `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`
