// 人が入口を通って奥の部屋へ向かうとき、どこで何を確かめ、どこまで進めるかを決める計算。
// 絵の動きと、下の「確かめたこと」の文は、どちらもこの結果から作る(台本ではなく、置いた確認から決まる)。

/** 歩く人。新人と経理の人は社員証を持っている。外の人は持っていない */
export type Who = 'newbie' | 'accounting' | 'outsider'

export const NAME: Record<Who, string> = { newbie: '新人', accounting: '経理', outsider: '外の人' }

export interface Person {
  who: Who
  /** 社員証(アプリでは、ログインできる ID とパスワード)を持っているか */
  badge: boolean
  /** 入口で確かめられなかったときに、自分で名乗る名前 */
  claims: Who
}

export const person = (who: Who, claims: Who = who): Person => ({ who, badge: who !== 'outsider', claims })

/** 入口で確かめること。none は何も見ない。id は社員証(パスワード)でだれかを確かめる。idAndRole は、だれかを確かめたうえで、経理だけを通す */
export type GateCheck = 'none' | 'id' | 'idAndRole'
/** 扉の前で確かめること。none は何も見ない。id は社員証をもう一度見る。role は経理の名簿を見る */
export type DoorCheck = 'none' | 'id' | 'role'

export interface Layout {
  gate: GateCheck
  /** 上の部屋(自分の席、自分の経費)の扉。だれでも使ってよい部屋 */
  a: DoorCheck
  /** 下の部屋(金庫、全員の給与)の扉。経理だけが使ってよい部屋 */
  b: DoorCheck
}

export type Room = 'a' | 'b'
export type Spot = 'outside' | 'gate' | 'hall' | 'door-a' | 'door-b' | 'room-a' | 'room-b'

/** 歩いた結果。どこで止まったか、それぞれの確認で何が分かったか */
export interface Walk {
  /** 通った場所の順番。止められた場所で終わる */
  path: Spot[]
  gate: { pass: boolean; knew: Who | null }
  /** 扉まで行けなかったときは null */
  door: { pass: boolean; check: DoorCheck; judged: Who | null } | null
  opened: boolean
}

export function walk(layout: Layout, p: Person, room: Room): Walk {
  const path: Spot[] = ['outside', 'gate']
  // 入口: 社員証を見れば、本当にだれかが分かる。見なければ、だれかは分からない
  let knew: Who | null = null
  let pass = true
  if (layout.gate !== 'none') {
    pass = p.badge
    knew = p.badge ? p.who : null
    if (pass && layout.gate === 'idAndRole') pass = p.who === 'accounting'
  }
  if (!pass) return { path, gate: { pass, knew }, door: null, opened: false }
  path.push('hall', `door-${room}`)
  const check = layout[room]
  // 扉の前で名簿を見るときは、入口で分かった人で見る。入口で確かめていなければ、名乗った名前で見るしかない
  const judged = check === 'none' ? null : check === 'id' ? (p.badge ? p.who : null) : (knew ?? p.claims)
  const open = check === 'none' ? true : check === 'id' ? p.badge : judged === 'accounting'
  if (open) path.push(`room-${room}`)
  return { path, gate: { pass, knew }, door: { pass: open, check, judged }, opened: open }
}

/** 建物の言葉で言うか、アプリの言葉で言うか */
export type World = 'building' | 'app'

/** 下の「確かめたこと」に出す、入口の行 */
export function gateNote(world: World, layout: Layout, w: Walk): string {
  if (layout.gate === 'none') return '何も見ていない'
  if (!w.gate.knew) return world === 'building' ? '社員証がない' : 'ログインしていない'
  if (!w.gate.pass) return `${NAME[w.gate.knew]}だと分かった。経理ではない`
  return `${world === 'building' ? '社員証を見た' : 'ログインを確かめた'} → ${NAME[w.gate.knew]}`
}

/** 下の「確かめたこと」に出す、扉の行 */
export function doorNote(world: World, w: Walk): string {
  if (!w.door) return world === 'building' ? '入口で止められた' : 'ログインで止められた'
  const { check, judged, pass } = w.door
  if (check === 'none') return '何も見ていない'
  if (check === 'id') return `${world === 'building' ? '社員証' : 'ログイン'}を見た → ${judged ? NAME[judged] : 'ない'}`
  const list = world === 'building' ? '名簿を見た' : '経理かを見た'
  // 入口で確かめていないときは、名乗った名前で見ている
  const name = w.gate.knew ? NAME[judged!] : `名乗った「${NAME[judged!]}」`
  return `${list} → ${name}${world === 'building' ? (pass ? 'はある' : 'はない') : pass ? 'は経理' : 'は経理ではない'}`
}
