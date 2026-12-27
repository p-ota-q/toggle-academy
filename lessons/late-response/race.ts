// 1文字打つたびに検索を頼む画面で、返事がどの順に届き、一覧がどう書きかわるかを、時間ごとに計算する。
// 画面(main.ts)はこの結果を描くだけにして、ここをテストで確かめる。

/** 一覧を書きかえるコードの作り */
export type Fix = 'none' | 'wait' | 'clear' | 'check' | 'abort'

export interface Ask {
  /** この検索を頼んだときの入力欄の文字 */
  text: string
  /** 打った(頼んだ)時刻。秒 */
  at: number
  /** 頼んでから返事が届くまでの秒数 */
  takes: number
  /** 当てはまる候補の数 */
  count: number
  /** 一覧の上に出る候補 */
  items: string[]
}

/** 例の地名と件数は、作ったもの。「東」は候補が多く、探して並べるのに時間がかかる */
export const ASKS: Ask[] = [
  { text: '東', at: 0, takes: 1.8, count: 1240, items: ['東北', '東海', '東山'] },
  { text: '東京', at: 0.4, takes: 0.5, count: 38, items: ['東京駅', '東京都', '東京湾'] },
]
/** 絵の時間の帯の長さ(秒) */
export const END = 2.4
/** 返事が届いてから、足した1行で一覧に出すかを決めるまでの間(秒)。絵で見えるように少しだけ取る */
export const DELAY: Record<Fix, number> = { none: 0, abort: 0, wait: 0.5, clear: 0.15, check: 0.2 }

/** 1つの検索の、今のようす。
 *  flying: 返事を待っている。arrived: 届いて、足した1行にいる。shown: 一覧に出した。dropped: 捨てた。cancelled: 取り消した */
export type Status = 'idle' | 'flying' | 'arrived' | 'shown' | 'dropped' | 'cancelled'
/** そのコードが、今どの行にいるか */
export type Line = 'await' | 'slot' | 'show'

export interface Run {
  text: string
  at: number
  status: Status
  /** 帯を、どの時刻まで描くか(待っているあいだは今の時刻、届いたら届いた時刻、取り消したら取り消した時刻) */
  end: number
  /** 届いたあと、足した1行で止まっている時刻まで(待つ、空にする、確かめる) */
  hold?: number
  line?: Line
}

export interface State {
  /** 入力欄の文字 */
  input: string
  /** 一覧に出ている候補が、どの文字の検索の返事か。まだないか、空にしたときは null */
  list: string | null
  runs: Run[]
}

const EPS = 1e-9

/** 時刻 t のようす */
export function stateAt(fix: Fix, t: number, asks: Ask[] = ASKS): State {
  const s: State = { input: '', list: null, runs: [] }
  const events: { t: number; order: number; go: () => void }[] = []
  for (const a of asks) {
    const run: Run = { text: a.text, at: a.at, status: 'idle', end: a.at }
    s.runs.push(run)
    const arrive = a.at + a.takes
    // 打つと、入力欄が変わり、その文字で検索を頼む。取り消す作りなら、まだ届いていない前の検索を取り消す
    events.push({
      t: a.at,
      order: 0,
      go: () => {
        if (fix === 'abort')
          for (const r of s.runs)
            if (r !== run && r.status === 'flying') {
              r.status = 'cancelled'
              r.end = a.at
            }
        s.input = a.text
        run.status = 'flying'
        run.line = 'await'
      },
    })
    // 返事が届く
    events.push({
      t: arrive,
      order: 1,
      go: () => {
        if (run.status !== 'flying') return
        run.end = arrive
        if (DELAY[fix] === 0) {
          s.list = a.text
          run.status = 'shown'
          run.line = 'show'
          return
        }
        run.status = 'arrived'
        run.line = 'slot'
        run.hold = arrive
        if (fix === 'clear') s.list = null
      },
    })
    // 足した1行のあと、一覧に出すか、捨てる
    if (DELAY[fix] > 0)
      events.push({
        t: arrive + DELAY[fix],
        order: 2,
        go: () => {
          if (run.status !== 'arrived') return
          run.hold = arrive + DELAY[fix]
          if (fix === 'check' && s.input !== a.text) {
            run.status = 'dropped'
            return
          }
          s.list = a.text
          run.status = 'shown'
          run.line = 'show'
        },
      })
  }
  events.sort((x, y) => x.t - y.t || x.order - y.order)
  for (const e of events) if (e.t <= t + EPS) e.go()
  for (const r of s.runs) {
    if (r.status === 'flying') r.end = Math.max(r.at, t)
    if (r.status === 'arrived') r.hold = Math.max(r.end, t)
  }
  return s
}

/** 何かが変わる時刻。動きを減らしているときは、この時刻だけを順に見せる */
export function moments(fix: Fix, asks: Ask[] = ASKS): number[] {
  const times = new Set<number>()
  for (const a of asks) {
    times.add(a.at)
    times.add(a.at + a.takes)
    if (DELAY[fix] > 0) times.add(a.at + a.takes + DELAY[fix])
  }
  return [...times].map((t) => Math.round(t * 1000) / 1000).filter((t) => t <= END).sort((a, b) => a - b)
}

/** 何回目に、どの返事が一覧を書きかえたか */
export function writes(fix: Fix, asks: Ask[] = ASKS): string[] {
  const out: string[] = []
  let last: string | null = null
  for (const t of moments(fix, asks)) {
    const { list } = stateAt(fix, t, asks)
    if (list !== null && list !== last) out.push(list)
    last = list
  }
  return out
}

/** 件数を、3けたごとに区切る */
export const count = (n: number) => `${n.toLocaleString('ja-JP')}件`
