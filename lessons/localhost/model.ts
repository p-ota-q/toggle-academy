// 絵の中で起きることを決める計算。画面とは分けて、テストで確かめる(model.test.ts)。
// 本物と同じ理由で起きるようにする:
// - localhost は「開いた機械自身」を指す名前(数字では 127.0.0.1)。どの機械で開いても、その機械の中へ戻ってくる。頼みは機械の外へ出ない
// - 開発サーバーは、作った人の PC の中で、決まった番号(ポート 3000)で頼みを待つプログラム。ほかの機械の中にはいない
// - 頼んだ先の機械の、その番号で待つプログラムがいなければ、その機械がすぐに断る(ブラウザには「接続が拒否されました」)
// - PC を閉じてスリープすると、PC の中の開発サーバーも止まる
// - トンネル(外から届く入口)は、届く先が PC の中の開発サーバーのまま。PC が止まれば、入口の先には何もない
// - 公開用のサーバーは、いつも電源が入っていて、インターネットのどこからでも届く

/** 絵に出てくる機械 */
export type Machine = 'pc' | 'phone' | 'public'
/** URL の名前の部分。localhost、トンネルの入口のアドレス、公開用のサーバーのアドレス */
export type Host = 'localhost' | 'tunnel' | 'public'

export const PORT = 3000
export const URL_TEXT: Record<Host, string> = {
  localhost: `localhost:${PORT}`,
  tunnel: 'abc123.example.net',
  public: 'list.example.com',
}

/** URL の名前を、開いた機械がどの機械と読むか。localhost だけは、開いた機械によって行き先が変わる */
export function resolve(host: Host, opener: Machine): Machine {
  if (host === 'localhost') return opener
  if (host === 'tunnel') return 'pc'
  return 'public'
}

/** その時の様子。PC が起きているか、公開用のサーバーにアプリを置いたか */
export interface World {
  pcAwake: boolean
  published: boolean
}

/** その機械の中で、開発サーバー(または公開したアプリ)が頼みを待っているか */
export function listening(machine: Machine, world: World): boolean {
  if (machine === 'pc') return world.pcAwake
  if (machine === 'public') return world.published
  return false
}

export type Result = 'page' | 'refused' | 'offline'

/** opener の機械で URL を開いたときに、ブラウザに出るもの */
export function open(host: Host, opener: Machine, world: World): Result {
  const target = resolve(host, opener)
  if (listening(target, world)) return 'page'
  // トンネルの入口は外にあり、その先の PC が止まっていると、入口の側が「つなぐ先がない」と答える
  if (host === 'tunnel') return 'offline'
  return 'refused'
}

/** 頼みが、開いた機械の外へ出るか。localhost は外へ出ない */
export const leaves = (host: Host) => host !== 'localhost'
