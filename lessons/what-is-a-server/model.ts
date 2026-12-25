// 絵の中で起きることを決める計算。画面とは分けて、テストで確かめる(model.test.ts)。
// 本物と同じ理由で起きるようにする:
// - 機械が動いていて、その番号の扉でプログラムが待っていれば、返事が来る
// - 機械は動いているのに、だれも待っていなければ、機械の OS がすぐに断る(Node.js の ECONNREFUSED)
// - 機械が止まっていれば、だれも返事をしないので、頼んだ側が待ちきれずにあきらめる(時間切れ。ETIMEDOUT)

/** 待つプログラムの様子。ready は、返事の仕方を決めただけで、まだ扉で待っていない */
export type Program = 'none' | 'ready' | 'waiting' | 'stopped'
export interface Machine {
  power: boolean
  program: Program
}
export type Outcome = 'answered' | 'refused' | 'timeout'

export function ask(machine: Machine): Outcome {
  if (!machine.power) return 'timeout'
  return machine.program === 'waiting' ? 'answered' : 'refused'
}

/** サーバーかどうかは、機械の種類ではなく、待って答えるプログラムが動いているかで決まる */
export const isServer = (machine: Machine) => ask(machine) === 'answered'

/** 電源を切ると、中のプログラムも全部止まる */
export const powerOff = (machine: Machine): Machine => ({ ...machine, power: false, program: 'none' })

/** 待つプログラムの中身。画面に見せるコードと、その行まで動かしたときの様子 */
export const CODE: { text: string; after: Program }[] = [
  { text: "import { createServer } from 'node:http'", after: 'none' },
  { text: "const server = createServer(\n  (req, res) => res.end('hello')\n)", after: 'ready' },
  { text: 'server.listen(3000)', after: 'waiting' },
]
