// セッションの時間切れを、時間の帯の上で計算する。画面(main.ts)は、ここで出した出来事を、今の時刻までだけ描く。
// 時間の単位は分。サーバーは、最後にリクエストが届いてから limit 分たつと、セッションを切る(何もしない時間で切るタイムアウト)。
// 読む、打つ、席を外すは、サーバーには届かない。届くのは、開く、次へ、送る、知らせへの「続ける」、自動で延ばす知らせ、ログインだけ。

/** 人がしていること。read: 読む、type: 入力、away: 席を外す(電話など)、left: 席を立った、other: 次の人が座った */
export type ActKind = 'read' | 'type' | 'away' | 'left' | 'other'
export interface Act {
  kind: ActKind
  from: number
  to: number
}
/** 人が送るリクエスト。open: 開く、next: 次へ、submit: 送る、back: 戻ってきて操作した、login: ログインし直す */
export type SendKind = 'open' | 'next' | 'submit' | 'back' | 'login'
export interface Plan {
  id: string
  who: string
  acts: Act[]
  sends: { at: number; kind: SendKind }[]
  /** 共用のパソコンで、次の人が座る時刻 */
  nextSeat?: number
  /** この人の帯を、どこまで描くか */
  until: number
}
export interface Policy {
  /** 最後のリクエストから、何分で切るか */
  limit: number
  /** 切れる何分前に知らせるか。その場にいれば、少しあとに「続ける」を押す */
  warnBefore?: number
  /** 画面を開いているあいだ、何分ごとに自動でリクエストを送って延ばすか */
  keepAlive?: number
  /** 画面に残り時間を出すか(出すだけで、延ばす方法はない) */
  clock?: boolean
  /** 切れても、書いた分を残すか */
  keepDraft?: boolean
}

export type ReqKind = SendKind | 'extend' | 'auto'
export interface Req {
  at: number
  kind: ReqKind
  /** セッションが続いているうちに届いたか */
  ok: boolean
}
export interface Run {
  plan: Plan
  policy: Policy
  requests: Req[]
  /** セッションが続いた区間。to は、次のリクエストか、切れた時刻か、帯の終わり。cut が true なら、to で切れた */
  life: { from: number; to: number; cut: boolean }[]
  warnings: { at: number; answered: boolean }[]
  /** 送れなかったリクエストの時刻(時間切れの画面が出た) */
  failAt?: number
  /** 消えた作業の区間。最後に届いたリクエストから、時間切れが分かったときまで */
  lost?: { from: number; to: number }
  /** 送れた(申し込めた)時刻 */
  doneAt?: number
  /** 次の人が座ったとき、前の人のセッションが続いていたか */
  exposed?: boolean
}

/** 知らせが出てから「続ける」を押すまで */
const REACT = 0.5

const present = (plan: Plan, t: number) => !plan.acts.some((a) => (a.kind === 'away' || a.kind === 'left' || a.kind === 'other') && a.from <= t && t < a.to)

/** 1人ぶんを、はじめから終わりまで計算する */
export function simulate(plan: Plan, policy: Policy): Run {
  const requests: Req[] = []
  const life: Run['life'] = []
  const warnings: Run['warnings'] = []
  const run: Run = { plan, policy, requests, life, warnings }
  const sends = [...plan.sends].sort((a, b) => a.at - b.at)
  let alive = false
  let last = 0
  let lastOk = 0
  let i = 0
  let warned = -1
  /** セッションを、時刻 at のリクエストで始めるか、延ばす */
  const touch = (at: number, kind: ReqKind) => {
    if (alive) life[life.length - 1].to = at
    life.push({ from: at, to: at, cut: false })
    alive = true
    last = at
    lastOk = at
    requests.push({ at, kind, ok: true })
  }
  for (;;) {
    const expiry = alive ? last + policy.limit : Infinity
    const send = sends[i]?.at ?? Infinity
    const auto = alive && policy.keepAlive ? last + policy.keepAlive : Infinity
    let warnAt = alive && policy.warnBefore ? expiry - policy.warnBefore : Infinity
    if (warnAt <= warned) warnAt = Infinity
    const react = warnAt < Infinity && present(plan, warnAt) ? warnAt + REACT : Infinity
    const next = Math.min(send, auto, warnAt, expiry)
    if (next > plan.until) {
      // 帯の終わりまで、何も起きない
      if (alive) life[life.length - 1].to = plan.until
      break
    }
    if (next === warnAt && warnAt < send && warnAt < auto) {
      warned = warnAt
      warnings.push({ at: warnAt, answered: react < expiry })
      if (react < expiry && react < send) touch(react, 'extend')
      continue
    }
    if (next === expiry && expiry < send && expiry < auto) {
      life[life.length - 1].to = expiry
      life[life.length - 1].cut = true
      alive = false
      continue
    }
    if (auto < send) {
      touch(auto, 'auto')
      continue
    }
    const s = sends[i++]
    if (s.kind === 'open' || s.kind === 'login' || alive) {
      touch(s.at, s.kind)
      if (s.kind === 'submit') run.doneAt = s.at
      continue
    }
    // セッションが切れたあとに送った。時間切れの画面が出る
    requests.push({ at: s.at, kind: s.kind, ok: false })
    if (run.failAt === undefined) {
      run.failAt = s.at
      if (!policy.keepDraft) run.lost = { from: lastOk, to: s.at }
    }
  }
  if (plan.nextSeat !== undefined) {
    const seat = plan.nextSeat
    run.exposed = life.some((l) => l.from <= seat && (seat < l.to || (!l.cut && seat <= l.to)))
  }
  return run
}

/** 時刻 t に、セッションが切れるまでの残り(分)。切れていれば 0 */
export function leftAt(run: Run, t: number) {
  const l = run.life.find((x) => x.from <= t && t < x.to)
  if (!l) return 0
  return Math.max(0, l.from + run.policy.limit - t)
}

/* ---- レッスンに出てくる人(どれも架空。時間は、たとえ) ---- */

/** フォームを作った人。注意事項を1分で読み、2分で打って送る */
export const maker: Plan = {
  id: 'maker',
  who: '作った人',
  acts: [
    { kind: 'read', from: 0, to: 1 },
    { kind: 'type', from: 1, to: 3 },
  ],
  sends: [
    { at: 0, kind: 'open' },
    { at: 1, kind: 'next' },
    { at: 3, kind: 'submit' },
  ],
  until: 3,
}
/** 辞書を引きながら、注意事項を12分かけて読む人 */
export const dictionary: Plan = {
  id: 'dictionary',
  who: '辞書を引きながら読む人',
  acts: [{ kind: 'read', from: 0, to: 12 }],
  sends: [
    { at: 0, kind: 'open' },
    { at: 12, kind: 'next' },
  ],
  until: 12,
}
/** 読み上げで聞く人。注意事項を5分で聞き、11分かけて打つ */
export const listener: Plan = {
  id: 'listener',
  who: '読み上げで聞く人',
  acts: [
    { kind: 'read', from: 0, to: 5 },
    { kind: 'type', from: 5, to: 16 },
  ],
  sends: [
    { at: 0, kind: 'open' },
    { at: 5, kind: 'next' },
    { at: 16, kind: 'submit' },
  ],
  until: 16,
}
/** 指が動かしにくい人。注意事項を2分で読み、13分かけて打つ */
export const finger: Plan = {
  id: 'finger',
  who: '指が動かしにくい人',
  acts: [
    { kind: 'read', from: 0, to: 2 },
    { kind: 'type', from: 2, to: 15 },
  ],
  sends: [
    { at: 0, kind: 'open' },
    { at: 2, kind: 'next' },
    { at: 15, kind: 'submit' },
  ],
  until: 15,
}
/** 図書館のパソコンで3分で申し込み、ログアウトせずに席を立った人。12分後に次の人が座る */
export const library: Plan = {
  id: 'library',
  who: '図書館で席を立った人',
  acts: [
    { kind: 'read', from: 0, to: 1 },
    { kind: 'type', from: 1, to: 3 },
    { kind: 'left', from: 3, to: 15 },
    { kind: 'other', from: 15, to: 17 },
  ],
  sends: [
    { at: 0, kind: 'open' },
    { at: 1, kind: 'next' },
    { at: 3, kind: 'submit' },
  ],
  nextSeat: 15,
  until: 17,
}

/** 入力の途中で電話に出た、指が動かしにくい人。戻ると時間切れ。ログインし直したあと、
 *  書いた分が消える作りでは注意事項から読み直し、残す作りでは続きを打つ */
export function phoneCall(keepDraft: boolean): Plan {
  const back = 13
  const login = 14
  const acts: Act[] = [
    { kind: 'read', from: 0, to: 2 },
    { kind: 'type', from: 2, to: 7 },
    { kind: 'away', from: 7, to: back },
  ]
  const sends: Plan['sends'] = [
    { at: 0, kind: 'open' },
    { at: 2, kind: 'next' },
    { at: back, kind: 'back' },
    { at: login, kind: 'login' },
  ]
  if (keepDraft) {
    // 打ってあった5分ぶんは残っている。残りの8分を打つ
    acts.push({ kind: 'type', from: login, to: login + 8 })
    sends.push({ at: login + 8, kind: 'submit' })
  } else {
    // 最初から。注意事項を読み直し、13分打ち直す
    acts.push({ kind: 'read', from: login, to: login + 2 }, { kind: 'type', from: login + 2, to: login + 15 })
    sends.push({ at: login + 2, kind: 'next' }, { at: login + 15, kind: 'submit' })
  }
  const until = sends[sends.length - 1].at
  return { id: keepDraft ? 'keep' : 'lose', who: keepDraft ? '書いた分を残す作り' : '書いた分が消える作り', acts, sends, until }
}
