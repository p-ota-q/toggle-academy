// 保存のコードを1行ずつ動かして、失敗の知らせ(例外)がどこへ行くかを計算する。
// 画面の動きは、この計算の結果だけを見せる。台本ではなく、コードの形から決まるようにするため(うそをつかない)

export type Stmt =
  | { op: 'save' }
  | { op: 'show'; text: string }
  | { op: 'log' }
  | { op: 'return' }
  | { op: 'try'; body: Stmt[]; handler: Stmt[] }

/** 画面に出す1行。stmt は、その行が表す文。try は「try {」「} catch」「}」の3行になる */
export interface Line {
  text: string
  depth: number
  stmt?: Stmt
  part?: 'try' | 'catch' | 'close'
  /** 「?」で開く、この行の意味 */
  explain?: string
}

/** 失敗の知らせが、どこを通ったか。画面はこの順に見せる */
export type Event =
  | { type: 'run'; line: number } // その行を動かした
  | { type: 'fail'; line: number } // その行で、失敗の知らせが投げられた
  | { type: 'skip'; lines: number[] } // 知らせが飛んだので、とばした行
  | { type: 'catch'; line: number } // catch が知らせを受け止めた
  | { type: 'log'; line: number } // 知らせの中身を、記録に書いた
  | { type: 'show'; line: number; text: string } // 使う人の画面に出した
  | { type: 'drop'; line: number } // catch が終わり、知らせは何にも伝わらずに消えた
  | { type: 'return'; line: number; skipped: number[] } // ここで終わり。下の行は動かない
  | { type: 'outer'; skipped: number[] } // どこでも受け止められず、土台まで届いた
  | { type: 'saved' } // DB にしまえた

export interface Outcome {
  events: Event[]
  /** 使う人の画面に、最後に出ていることば */
  screen: string | null
  /** DB にメモが入ったか */
  saved: boolean
  /** 記録に残った行 */
  log: string[]
}

/** 土台が、受け止められなかった失敗に返す画面 */
export const ERROR_SCREEN = 'エラーが起きました'
export const LOG_LINE = '保存に失敗: DB が止まっている'

const EXPLAIN: Record<string, string> = {
  save: 'メモを DB にしまいます。DB が止まっていると、ここで「失敗の知らせ」が投げられます。',
  log: '受け止めた知らせの中身を、記録に書きます。使う人には見えません。作った人や、調べる人が、あとから読めます。',
  return: 'ここで終わります。下の行には進みません。',
  try: 'ここから「} catch」の行までの中で失敗したら、catch へ飛ぶ、という印です。',
}

/** コードを、画面に出す行の並びにする */
export function lines(program: Stmt[]): Line[] {
  const out: Line[] = []
  const walk = (stmts: Stmt[], depth: number) => {
    for (const s of stmts) {
      if (s.op === 'try') {
        out.push({ text: 'try {', depth, stmt: s, part: 'try', explain: EXPLAIN.try })
        walk(s.body, depth + 1)
        out.push({
          text: '} catch (error) {',
          depth,
          stmt: s,
          part: 'catch',
          explain:
            'try の中で投げられた失敗の知らせを、ここで受け止めます。知らせは error という名前で受け取り、この下から「}」までの行を動かします。そのあと、「}」の次の行へ進みます。' +
            (s.handler.length ? '' : '今は、中に行がありません。'),
        })
        walk(s.handler, depth + 1)
        out.push({ text: '}', depth, stmt: s, part: 'close' })
      } else if (s.op === 'show') {
        const failing = s.text !== '保存しました'
        out.push({
          text: `show("${s.text}")`,
          depth,
          stmt: s,
          explain: failing
            ? `使う人の画面に「${s.text}」と出して、保存できなかったことを伝えます。`
            : '使う人の画面に「保存しました」と出します。この行は、DB に入ったかどうかを見ていません。ここまで進んできたら、出します。',
        })
      } else {
        const text = s.op === 'save' ? 'db.save(memo)' : s.op === 'log' ? 'log.error(error)' : 'return'
        out.push({ text, depth, stmt: s, explain: EXPLAIN[s.op] })
      }
    }
  }
  walk(program, 0)
  return out
}

class Thrown {}
class Returned {}

/** dbUp が false のとき、DB は止まっていて、save は失敗の知らせを投げる */
export function run(program: Stmt[], dbUp: boolean): Outcome {
  const all = lines(program)
  const lineOf = (s: Stmt, part?: Line['part']) => all.findIndex((l) => l.stmt === s && l.part === part)
  /** 動く行(try の印やかっこではない行)のうち、from より後ろで to より前のもの */
  const between = (from: number, to = all.length) =>
    all.map((l, i) => ({ l, i })).filter(({ l, i }) => i > from && i < to && !l.part).map(({ i }) => i)
  const events: Event[] = []
  const out: Outcome = { events, screen: null, saved: false, log: [] }
  let at = -1 // 今いる行

  const exec = (stmts: Stmt[]) => {
    for (const s of stmts) {
      if (s.op === 'try') {
        try {
          exec(s.body)
        } catch (signal) {
          if (!(signal instanceof Thrown)) throw signal
          const catchLine = lineOf(s, 'catch')
          const skipped = between(at, catchLine)
          if (skipped.length) events.push({ type: 'skip', lines: skipped })
          events.push({ type: 'catch', line: catchLine })
          at = catchLine
          const before = events.length
          exec(s.handler)
          if (!events.slice(before).some((e) => e.type === 'log')) events.push({ type: 'drop', line: catchLine })
        }
        at = lineOf(s, 'close')
        continue
      }
      at = lineOf(s)
      if (s.op === 'save') {
        events.push({ type: 'run', line: at })
        if (!dbUp) {
          events.push({ type: 'fail', line: at })
          throw new Thrown()
        }
        out.saved = true
        events.push({ type: 'saved' })
      } else if (s.op === 'show') {
        events.push({ type: 'show', line: at, text: s.text })
        out.screen = s.text
      } else if (s.op === 'log') {
        events.push({ type: 'log', line: at })
        out.log.push(LOG_LINE)
      } else {
        events.push({ type: 'return', line: at, skipped: between(at) })
        throw new Returned()
      }
    }
  }

  try {
    exec(program)
  } catch (signal) {
    if (signal instanceof Thrown) {
      // どこでも受け止められなかった。土台が受け取り、記録に書いて、エラーの画面を返す
      events.push({ type: 'outer', skipped: between(at) })
      out.log.push(LOG_LINE)
      out.screen = ERROR_SCREEN
    } else if (!(signal instanceof Returned)) throw signal
  }
  return out
}

/** 失敗したとき、だれが気づけるか */
export interface Who {
  /** 使う人: 画面のことばで、保存できなかったと分かる */
  user: boolean
  /** 記録を読む人: 記録に残っている */
  reader: boolean
}
export function whoKnows(outcome: Outcome): Who {
  return { user: outcome.screen !== null && outcome.screen !== '保存しました', reader: outcome.log.length > 0 }
}

/* ---- このレッスンのコード ---- */
const save: Stmt = { op: 'save' }
const ok = (): Stmt => ({ op: 'show', text: '保存しました' })

/** はじめのコード。失敗は受け止めない */
export const plain: Stmt[] = [save, ok()]
/** AI が「エラーが出ないように」したコード。catch の中が空 */
export const swallowed: Stmt[] = [{ op: 'try', body: [{ op: 'save' }], handler: [] }, ok()]
/** 記録には書くが、そのあと「保存しました」へ進むコード */
export const logOnly: Stmt[] = [{ op: 'try', body: [{ op: 'save' }], handler: [{ op: 'log' }] }, ok()]
/** 記録に書き、使う人にも伝えて、そこで終わるコード */
export const tellBoth: Stmt[] = [
  { op: 'try', body: [{ op: 'save' }], handler: [{ op: 'log' }, { op: 'show', text: '保存できません' }, { op: 'return' }] },
  ok(),
]
