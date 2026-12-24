// 「2人が同じコードを同時に歩く」を、画面と切り離して計算する部分

export type Memo = Record<string, number>
export type Db = Record<string, number>

export interface Step {
  /** 画面に出すコード。配列の1要素が1行 */
  code: string[]
  /** この行の意味を、コードを読まない人にもわかる言葉で */
  explain: string
  /** 残りを確かめずに、DB の数をそのまま書きかえる行。もうケーキが無いのに書くと、上書きになる */
  writes?: boolean
  /** この行がしたことを、ふつうの言葉で返す */
  run(db: Db, memo: Memo): { say: string; win?: boolean; end?: boolean }
}

export interface Program {
  db: Db
  steps: Step[]
}

export interface Walker {
  /** 次に実行する行。最初の行の手前にいるときは 0 */
  next: number
  memo: Memo
  wins: number
  done: boolean
}

export interface World {
  db: Db
  walkers: Walker[]
}

export const createWorld = (program: Program, people: number): World => ({
  db: { ...program.db },
  walkers: Array.from({ length: people }, () => ({ next: 0, memo: {}, wins: 0, done: false })),
})

export function advance(program: Program, world: World, who: number) {
  const walker = world.walkers[who]
  if (walker.done) throw new Error('もう歩き終わっています')
  const line = walker.next
  const result = program.steps[line].run(world.db, walker.memo)
  walker.next += 1
  if (result.win) walker.wins += 1
  walker.done = Boolean(result.end) || walker.next >= program.steps.length
  return { line, ...result }
}

export const totalWins = (world: World) => world.walkers.reduce((sum, w) => sum + w.wins, 0)

/** 1つしかないものが、2回以上わたってしまったか */
export const isAccident = (world: World) => totalWins(world) > 1

/** 2人の進む順番を、すべて試す。true は事故 */
export function tryEveryOrder(program: Program): boolean[] {
  const results: boolean[] = []
  const visit = (world: World) => {
    const movable = world.walkers.flatMap((w, i) => (w.done ? [] : [i]))
    if (!movable.length) results.push(isAccident(world))
    for (const who of movable) {
      const copy = structuredClone(world)
      advance(program, copy, who)
      visit(copy)
    }
  }
  visit(createWorld(program, 2))
  return results
}

/** 1人目が gap 行ぶん進んだところに、2人目がまるごと割り込む順番 */
export function orderWithCutIn(program: Program, gap: number): number[] {
  const world = createWorld(program, 2)
  const order: number[] = []
  const go = (who: number, limit: number) => {
    for (let i = 0; i < limit && !world.walkers[who].done; i++) {
      advance(program, world, who)
      order.push(who)
    }
  }
  go(0, gap)
  go(1, Infinity)
  go(0, Infinity)
  return order
}

export function cutInCausesAccident(program: Program, gap: number) {
  const world = createWorld(program, 2)
  for (const who of orderWithCutIn(program, gap)) advance(program, world, who)
  return isAccident(world)
}
