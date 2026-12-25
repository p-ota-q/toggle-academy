// if の並びを、1人ずつ上から順に調べる計算。画面(main.ts)は、ここで起きたことを見せるだけにする。
// 行き先は台本ではなく、ここで条件を本当に調べた結果で決まる(run.test.ts で、ふつうの JavaScript と比べている)

export type Value = boolean | number
export type Fields = Record<string, Value>

export type Cond =
  | { kind: 'is'; field: string }
  | { kind: 'and'; fields: string[] }
  | { kind: 'cmp'; field: string; op: '>=' | '<'; value: number }

export interface Branch {
  /** 無ければ else */
  cond?: Cond
  /** コードに書く値(例: "5%") と、手元の札に出す言い方(例: 5%) */
  value: { code: string; shows: string }
}
/** if から } までの、ひと続きの並び */
export interface Chain { branches: Branch[] }
export interface Program { target: string; chains: Chain[] }

export type LineKind = 'if' | 'elseif' | 'else' | 'body' | 'close'
export interface Line {
  kind: LineKind
  /** 画面にそのまま出す、ふつうの JavaScript の文字 */
  plain: string
  chain: number
  branch: number
  explain?: string
}

const condCode = (c: Cond) =>
  c.kind === 'is' ? c.field : c.kind === 'and' ? c.fields.join(' && ') : `${c.field} ${c.op} ${c.value}`

const ask = (c: Cond) =>
  c.kind === 'is'
    ? `「${c.field}」が はい か`
    : c.kind === 'and'
      ? `${c.fields.map((f) => `「${f}」`).join('と')}が、両方とも はい か`
      : `「${c.field}」が ${c.value} ${c.op === '>=' ? '以上' : 'より小さい'}か`

export const condFields = (c: Cond) => (c.kind === 'and' ? c.fields : [c.field])

export function check(c: Cond, f: Fields): boolean {
  if (c.kind === 'is') return f[c.field] === true
  if (c.kind === 'and') return c.fields.every((name) => f[name] === true)
  const v = Number(f[c.field])
  return c.op === '>=' ? v >= c.value : v < c.value
}

/** 画面に出す行。1つの並びは「if … {」「本文」「} else if … {」…「}」になる */
export function linesOf(p: Program): Line[] {
  const lines: Line[] = []
  p.chains.forEach((chain, ci) => {
    const single = chain.branches.length === 1
    chain.branches.forEach((b, bi) => {
      if (bi === 0) {
        lines.push({
          kind: 'if', plain: `if (${condCode(b.cond!)}) {`, chain: ci, branch: bi,
          explain: `${ask(b.cond!)}を調べます。当てはまれば、すぐ下の行へ。当てはまらなければ、${single ? '{ } の中を飛ばして、} の下へ' : '次の else へ'}進みます。`,
        })
      } else if (b.cond) {
        lines.push({
          kind: 'elseif', plain: `} else if (${condCode(b.cond)}) {`, chain: ci, branch: bi,
          explain: `ここまでの条件に、どれも当てはまらなかった人だけが来ます。${ask(b.cond)}を調べます。`,
        })
      } else {
        lines.push({ kind: 'else', plain: '} else {', chain: ci, branch: bi, explain: 'ここまでの条件に、どれも当てはまらなかった人が来ます。調べることは何もなく、すぐ下の行へ進みます。' })
      }
      lines.push({
        kind: 'body', plain: `  ${p.target} = ${b.value.code}`, chain: ci, branch: bi,
        explain: `${p.target}を ${b.value.code} にします。${bi === chain.branches.length - 1 ? '' : 'この並び(if から } まで)の残りの行は、もう見ません。'}`,
      })
    })
    lines.push({ kind: 'close', plain: '}', chain: ci, branch: -1 })
  })
  return lines
}

export type Step =
  | { type: 'test'; line: number; result: boolean; fields: string[] }
  | { type: 'enter'; line: number }
  | { type: 'set'; line: number; shows: string }
  | { type: 'skip'; lines: number[] }
  | { type: 'leave'; line: number }

/** 1人が上から順に進むようす。最初に当てはまった所に入り、その並びの残りは見ない */
export function trace(p: Program, f: Fields): { steps: Step[]; value: string | undefined; entered: number[] } {
  const lines = linesOf(p)
  const at = (chain: number, branch: number, kind: LineKind[]) => lines.findIndex((l) => l.chain === chain && l.branch === branch && kind.includes(l.kind))
  const steps: Step[] = []
  const entered: number[] = []
  let value: string | undefined
  p.chains.forEach((chain, ci) => {
    for (let bi = 0; bi < chain.branches.length; bi++) {
      const b = chain.branches[bi]
      const head = at(ci, bi, ['if', 'elseif', 'else'])
      if (b.cond) {
        const result = check(b.cond, f)
        steps.push({ type: 'test', line: head, result, fields: condFields(b.cond) })
        if (!result) continue
      }
      const body = at(ci, bi, ['body'])
      steps.push({ type: 'enter', line: body }, { type: 'set', line: body, shows: b.value.shows })
      entered.push(body)
      value = b.value.shows
      const rest = lines.flatMap((l, i) => (l.chain === ci && l.branch > bi ? [i] : []))
      if (rest.length) steps.push({ type: 'skip', lines: rest })
      break
    }
    steps.push({ type: 'leave', line: lines.findIndex((l) => l.chain === ci && l.kind === 'close') })
  })
  return { steps, value, entered }
}

/** 本文の行のうち、samples のだれもたどり着かない行 */
export function deadLines(p: Program, samples: Fields[]): number[] {
  const reached = new Set(samples.flatMap((f) => trace(p, f).entered))
  return linesOf(p).flatMap((l, i) => (l.kind === 'body' && !reached.has(i) ? [i] : []))
}
