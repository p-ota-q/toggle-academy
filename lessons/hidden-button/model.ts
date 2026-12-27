// 掲示板の削除の受け付けを、画面から切り離して計算する。main.ts はこの結果を描くだけにする。
// サーバーに見えるのは、届いたリクエストと、サーバー自身が持っている表(投稿とアカウント)だけ。
// どの画面から、ボタンを押して送ったかは、リクエストに入っていない。

export type Role = '管理者' | '会員'

/** サーバーが持っているアカウントの表。役割は、ここでしか決まらない */
export const ACCOUNTS: Record<number, Role> = { 1: '管理者', 7: '会員' }
export const ADMIN = 1
export const MEMBER = 7

export interface Post {
  id: number
  title: string
}
export const POSTS: Post[] = [
  { id: 1, title: '集まりは土曜' },
  { id: 2, title: '傘の忘れ物' },
  { id: 3, title: '会費のお知らせ' },
]

/** サーバーに届く、削除のリクエスト。画面やボタンの情報は入っていない */
export interface Request {
  post: number
  /** ログインの Cookie から分かるアカウント。サーバーが発行したもので、送る人には変えられない */
  account: number
  /** 送る人がリクエストに書いた役割。送る人が自由に書ける */
  role?: Role
}

/** 削除を受け付けるサーバーのコード。
 *  none: 確かめない / login: ログインしているかだけ / field: リクエストの役割欄 / table: サーバーのアカウントの表 */
export type Rule = 'none' | 'login' | 'field' | 'table'

export const CODE: Record<Rule, string[]> = {
  none: ['削除のリクエストが届いたら', '投稿[番号] を消す'],
  login: ['削除のリクエストが届いたら', 'ログインしていなければ 断る', '投稿[番号] を消す'],
  field: ['削除のリクエストが届いたら', 'リクエストの役割欄が管理者でなければ 断る', '投稿[番号] を消す'],
  table: ['削除のリクエストが届いたら', 'アカウントの表で管理者でなければ 断る', '投稿[番号] を消す'],
}

/** リクエストの中で、確かめるときに見た欄 */
export type Field = 'post' | 'account' | 'role'

export interface Decision {
  deleted: boolean
  /** 動いたコードの行(0 から) */
  lines: number[]
  /** 確かめるときに見た、リクエストの欄 */
  read: Field[]
  /** アカウントの表で引いたアカウント。引いていなければ null */
  looked: number | null
}

/** サーバーが、届いたリクエストをどうするか */
export function decide(rule: Rule, req: Request): Decision {
  const del = (check: number[], read: Field[], looked: number | null): Decision => ({
    deleted: true,
    lines: [0, ...check, CODE[rule].length - 1],
    read: [...read, 'post'],
    looked,
  })
  const refuse = (read: Field[], looked: number | null): Decision => ({ deleted: false, lines: [0, 1], read, looked })
  switch (rule) {
    case 'none':
      return del([], [], null)
    case 'login':
      return ACCOUNTS[req.account] ? del([1], ['account'], null) : refuse(['account'], null)
    case 'field':
      return req.role === '管理者' ? del([1], ['role'], null) : refuse(['role'], null)
    case 'table':
      return ACCOUNTS[req.account] === '管理者' ? del([1], ['account'], req.account) : refuse(['account'], req.account)
  }
}

/** 削除したあとの投稿の一覧 */
export const removePost = (posts: Post[], id: number) => posts.filter((p) => p.id !== id)

/** 画面の JS。全員に同じファイルが配られる */
export const JS_LINES = ['管理者なら ボタンを出す', '削除を頼む(番号)']
/** 読みにくく書きかえた JS。見た目は変わっても、送るリクエストは同じ */
export const JS_SCRAMBLED = ['if(a.r==1)b()', 'q(n){…}']

/** その人の画面に、削除のボタンが出るか。画面の JS が、アカウントの役割を見て決める */
export const showsButton = (account: number) => ACCOUNTS[account] === '管理者'
