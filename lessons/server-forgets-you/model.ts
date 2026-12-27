// ログインのしくみの計算。画面からは切り離して、テストをかける(model.test.ts)。
// 本物の HTTP と同じ理由で動くようにしてある。リクエストは1回ずつ別々で、サーバーが「だれか」を決める手がかりは、
// そのリクエストの中に書いてあることだけ。

/** どのスマホか。ユキさんのスマホと、別の人のスマホ */
export type Who = 'yuki' | 'other'
export const OWNER: Record<Who, string> = { yuki: 'ユキさんのスマホ', other: '別の人のスマホ' }

/** ログインできたときに、サーバーが決める番号(セッションID)。本物はもっと長い、推測できない乱数 */
export const SID = '7f3a9c'
/** 使われないまま、この分数がたつと、表から消す */
export const LIFETIME = 30
export const HOST = 'shop.example'

export interface Request {
  /** どのスマホから来たか。サーバーには見えない(画面でも、答えるまでは出さない) */
  from: Who
  method: 'GET' | 'POST'
  path: string
  /** ブラウザが自動で付けた Cookie の値 */
  cookie?: string
  /** ログインのときに送る名前とパスワード。パスワードは画面では伏せ字にし、合っているかだけを持つ */
  login?: { name: string; right: boolean }
}

/** ブラウザ。しまってある Cookie を、同じサイトへのリクエストに、毎回自動で付けて送る */
export function send(from: Who, jar: string | undefined, method: Request['method'], path: string, login?: Request['login']): Request {
  return { from, method, path, ...(jar ? { cookie: jar } : {}), ...(login ? { login } : {}) }
}

/** 画面に出すリクエストの行。サーバーが受け取るのは、これだけ */
export function lines(r: Request): string[] {
  const out = [`${r.method} ${r.path}`]
  if (r.login) return [...out, `name=${r.login.name}`, 'password=●●●●●●']
  out.push(`Host: ${HOST}`)
  if (r.cookie) out.push(`Cookie: session=${r.cookie}`)
  return out
}

/** サーバーの表の1行。番号と、だれか、あと何分で消すか */
export interface Row {
  id: string
  user: string
  left: number
}
export interface Server {
  /** セッションIDを使うか。使わないサーバーは、ログインの結果をどこにも書かない */
  sessions: boolean
  table: Row[]
}

export type Screen = 'shop' | 'login' | 'welcome' | 'mypage' | 'again'
export interface Reply {
  /** 返したページ */
  screen: Screen
  /** だれのページとして返したか */
  user?: string
  /** レスポンスに付けた Set-Cookie の値 */
  setCookie?: string
  /** サーバーが何を見て、どう決めたか */
  decide: string
  /** 表のどの行を見たか */
  row?: Row
}

/** サーバーが1つのリクエストを処理する。見るのは、このリクエストに書いてあることと、自分の表だけ */
export function handle(s: Server, r: Request): Reply {
  if (r.method === 'POST' && r.path === '/login') {
    const ok = r.login?.right
    if (!ok) return { screen: 'again', decide: 'パスワードが違う → ログインし直してもらう' }
    const user = `${r.login!.name}さん`
    if (!s.sessions) return { screen: 'welcome', user, decide: 'パスワードが合っている → ようこそ、と返す' }
    const row = { id: SID, user, left: LIFETIME }
    s.table = [...s.table.filter((x) => x.id !== SID), row]
    return { screen: 'welcome', user, setCookie: SID, row, decide: 'パスワードが合っている → 番号を決めて表に書く' }
  }
  if (r.path === '/mypage') {
    if (!r.cookie) return { screen: 'again', decide: 'だれからか書いていない → ログインし直してもらう' }
    const row = s.table.find((x) => x.id === r.cookie)
    if (!row) return { screen: 'again', decide: `${r.cookie} は表にない → ログインし直してもらう` }
    row.left = LIFETIME // 使われたら、期限をのばす
    return { screen: 'mypage', user: row.user, row, decide: `${row.id} は表にある → ${row.user}のページを返す` }
  }
  return { screen: 'shop', decide: 'ショップのページを返す' }
}

/** 時間を進める。期限が来た行は、表から消す。消した行を返す */
export function pass(s: Server, minutes: number): Row[] {
  for (const row of s.table) row.left -= minutes
  const gone = s.table.filter((x) => x.left <= 0)
  s.table = s.table.filter((x) => x.left > 0)
  return gone
}

/** 学ぶ人がサーバーになって、届いた2枚のうちどちらをユキさんとして扱うかを決めたとき。
 *  none は「見分けられない」。選ばなかった1枚には、ログインし直してもらう */
export type Pick = 0 | 1 | 'none'
export function serveAs(pick: Pick): Reply[] {
  return [0, 1].map((i) =>
    pick === i
      ? { screen: 'mypage' as const, user: 'ユキさん', decide: '' }
      : { screen: 'again' as const, decide: '' },
  )
}

/** ユキさんのページが、ユキさん以外のスマホに出たか */
export const leaked = (r: Request, reply: Reply) => reply.screen === 'mypage' && reply.user === 'ユキさん' && r.from !== 'yuki'
