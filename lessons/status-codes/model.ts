// サーバーが、リクエストを①から④の順に確かめて、止まったところでステータスコードを付ける。
// 番号は台本ではなく、この順番の結果として決まる。画面(main.ts)は、この結果を見せるだけ。

export type Gate = 'url' | 'authn' | 'authz' | 'process'
export const GATES: Gate[] = ['url', 'authn', 'authz', 'process']

export interface Request {
  url: string
  /** ログインの情報が付いているか(会員 12 としてログインしている) */
  login: boolean
}
export interface Server {
  /** 処理のプログラムに、まちがいが残っている */
  broken: boolean
}
export interface Response {
  code: number
  phrase: string
  /** 通った確かめ */
  passed: Gate[]
  /** 止まった確かめ。最後まで通ったときは null */
  stoppedAt: Gate | null
  /** 3 で始まるときの行き先 */
  location?: string
}

/** サーバーにある URL。お店の売上は、お店の人だけに許している */
const ROUTES: Record<string, { login: boolean; staffOnly: boolean }> = {
  '/reservations': { login: true, staffOnly: false },
  '/admin/sales': { login: true, staffOnly: true },
}
/** 引っ越した URL と、その行き先 */
const MOVED: Record<string, string> = { '/bookings': '/reservations' }

export function respond(req: Request, server: Server): Response {
  const passed: Gate[] = []
  const stop = (at: Gate, code: number, phrase: string, location?: string): Response => ({ code, phrase, passed: [...passed], stoppedAt: at, location })
  if (req.url in MOVED) return stop('url', 301, 'Moved Permanently', MOVED[req.url])
  const route = ROUTES[req.url]
  if (!route) return stop('url', 404, 'Not Found')
  passed.push('url')
  if (route.login && !req.login) return stop('authn', 401, 'Unauthorized')
  passed.push('authn')
  // ログインしているのはお客さん(会員 12)なので、お店の人だけのものは許さない
  if (route.staffOnly) return stop('authz', 403, 'Forbidden')
  passed.push('authz')
  if (server.broken) return stop('process', 500, 'Internal Server Error')
  passed.push('process')
  return { code: 200, phrase: 'OK', passed, stoppedAt: null }
}

/** 最初の数字で、次にだれが動く番か */
export type Turn = 'done' | 'moved' | 'client' | 'server'
export function turnOf(code: number): Turn {
  const first = Math.floor(code / 100)
  if (first === 2) return 'done'
  if (first === 3) return 'moved'
  if (first === 4) return 'client'
  if (first === 5) return 'server'
  throw new Error(`このレッスンでは使わない番号です: ${code}`)
}

/** お客さんから届いた知らせ。画面はどれも同じで、違うのはステータスコードと、本当の原因のある側 */
export interface Report {
  id: string
  /** お客さんがしたこと */
  did: string
  code: number
  phrase: string
  /** 本当の原因があった側 */
  cause: 'client' | 'server'
  /** 原因のある側が見つけたこと */
  found: string
  /** 原因のない側が調べたときに分かること */
  clear: string
}
export const REPORTS: Report[] = [
  {
    id: 'a',
    did: '予約の一覧を開いた',
    code: 404,
    phrase: 'Not Found',
    cause: 'client',
    found: '新しい版のアプリが、URL を1文字まちがえていました。',
    clear: 'サーバーは、無い URL だと正しく答えていました。',
  },
  {
    id: 'b',
    did: '予約の一覧を開いた',
    code: 500,
    phrase: 'Internal Server Error',
    cause: 'server',
    found: 'サーバーの処理が、日付の空いた予約で止まっていました。',
    clear: 'アプリのリクエストは正しく、サーバーの中で止まっていました。',
  },
  {
    id: 'c',
    did: '売上のボタンを押した',
    code: 403,
    phrase: 'Forbidden',
    cause: 'client',
    found: 'お店の人だけが使う売上のボタンが、お客さんの画面に出ていました。',
    clear: 'サーバーは、お客さんには売上を見せないと正しく断っていました。',
  },
  {
    id: 'd',
    did: '予約を送った',
    code: 503,
    phrase: 'Service Unavailable',
    cause: 'server',
    found: '予約の受付が始まった直後で、サーバーが混み合って受けきれませんでした。',
    clear: 'アプリのリクエストは正しく、サーバーが受けきれずに断っていました。',
  },
]
