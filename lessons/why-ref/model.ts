// 値が変わったとき、画面に何が起きるかの計算。絵(stage.ts)は、ここが返す出来事の並びを、そのまま見せるだけにする。
// 決まりは、公式の文書のとおりにしている。
// - Vue: ref は、.value を読んだとき(getter)に「だれが読んだか」を記録し、書いたとき(setter)にその相手へ知らせる。知らされた部品は描き直される
// - React: state の値は React が持っている。set の関数で頼むと、React が部品の関数をもう一度呼び、その回の値で描き直す
// - ふつうの変数は、読み書きをだれにも見られない。書きかえても、だれも描き直さない。React の関数の中の変数は、呼ばれるたびに最初から作り直される

/** plain: Vue のふつうの変数、ref: Vue の ref、state: React の useState、local: React の関数の中のふつうの変数 */
export type Mode = 'plain' | 'ref' | 'state' | 'local'

export interface World {
  mode: Mode
  /** コードに書いてある、最初の値 */
  initial: number
  /** 箱(変数、ref、React が持つ値)の中身 */
  stored: number
  /** React の関数が、その回に受け取った値 */
  snapshot: number
  /** 画面に出ている数。まだ開いていなければ null */
  screen: number | null
  /** 描いた回数 */
  draws: number
  /** ref が、描く係に読まれたことを覚えているか */
  tracked: boolean
}

export type Beat =
  /** 変数や箱の中身が変わる */
  | { kind: 'write'; value: number }
  /** ref が、読んだ係に「変わりました」と知らせる */
  | { kind: 'notify' }
  /** set の関数で、React に次の値を頼む */
  | { kind: 'request'; value: number }
  /** React が、持っている値を書きかえる */
  | { kind: 'store'; value: number }
  /** React が、部品の関数を最初から呼ぶ */
  | { kind: 'call'; snapshot: number }
  /** 関数の最初で、ふつうの変数が作り直される */
  | { kind: 'reset'; value: number }
  /** 描く係が値を読む。track が true なら、ref がそれを覚える */
  | { kind: 'read'; value: number; track: boolean }
  /** 読んだ値で、画面を描く */
  | { kind: 'paint'; value: number; draws: number }

export const createWorld = (mode: Mode, initial: number): World => ({
  mode, initial, stored: initial, snapshot: initial, screen: null, draws: 0, tracked: false,
})

const isReact = (mode: Mode) => mode === 'state' || mode === 'local'

/** 描く。React では関数を呼ぶことが描くこと。Vue では、描く係が値を読む */
function draw(world: World): Beat[] {
  const beats: Beat[] = []
  if (isReact(world.mode)) {
    if (world.mode === 'local') {
      world.stored = world.initial
      beats.push({ kind: 'call', snapshot: world.stored }, { kind: 'reset', value: world.initial })
    } else {
      world.snapshot = world.stored
      beats.push({ kind: 'call', snapshot: world.snapshot })
    }
  }
  const track = world.mode === 'ref'
  if (track) world.tracked = true
  const value = world.mode === 'state' ? world.snapshot : world.stored
  world.screen = value
  world.draws += 1
  beats.push({ kind: 'read', value, track }, { kind: 'paint', value, draws: world.draws })
  return beats
}

/** アプリを開く(最初の1回を描く) */
export const open = (world: World): Beat[] => draw(world)

/** だれかが描き直す(Vue の $forceUpdate や、親の部品が描き直されたときなど) */
export const redraw = (world: World): Beat[] => draw(world)

/** ボタンを押して、値を delta だけ変える */
export function press(world: World, delta: number): Beat[] {
  switch (world.mode) {
    case 'plain':
    case 'local':
      world.stored += delta
      return [{ kind: 'write', value: world.stored }]
    case 'ref': {
      world.stored += delta
      const beats: Beat[] = [{ kind: 'write', value: world.stored }]
      if (!world.tracked) return beats
      return [...beats, { kind: 'notify' }, ...draw(world)]
    }
    case 'state': {
      // その回の値をもとに頼む。React が値を書きかえるのは、頼まれたあと
      const value = world.snapshot + delta
      world.stored = value
      return [{ kind: 'request', value }, { kind: 'store', value }, ...draw(world)]
    }
  }
}

/** 押したとき、だれが画面に知らせたか */
export type Teller = 'ref' | 'react' | 'nobody'
export function tellerOf(beats: Beat[]): Teller {
  if (beats.some((b) => b.kind === 'notify')) return 'ref'
  if (beats.some((b) => b.kind === 'request')) return 'react'
  return 'nobody'
}
