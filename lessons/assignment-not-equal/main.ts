import { $, calm, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { points, stampCard, total } from './programs.ts'
import { escape, indents, lineHtml, show, step, type Env, type Frame, type Line, type StepResult, type Value, type Write } from './sim.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const balance = $('#balance')
const machineView = $('#machine')
const code = $('#code')
const boxes = $('#boxes')
const view = $('#view')
const ending = $('#ending')

/** 1コマを見せる長さ。動きを減らしているときは、短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 160 : 650)
const scroll = (): ScrollBehavior => (calm ? 'auto' : 'smooth')

addTerms({
  run: {
    title: '実行',
    body: '<p>コンピューターが書かれた命令を行うことです。ふつうは上の行から1行ずつ順番に行います。</p>',
  },
  variable: {
    title: '変数',
    body: '<p>値を入れておく、名前の付いた箱です。名前で中身を取り出したり、入れ直したりできます。</p><p>箱に入るのは1つだけです。新しく入れると、前の中身は消えます(上書き)。</p>',
  },
  assign: {
    title: '代入',
    body: '<p><code>=</code> の右側を計算して、その答えを左の名前の箱に入れることです。算数の「等しい」とは別の意味です。</p><p>比べたいときは別の印 <code>===</code> を使います。</p>',
  },
  let: {
    title: 'let',
    body: '<p>新しい箱(変数)を作るときに書くキーワードです。作るのは最初の1回だけで、入れ直すときは <code>let</code> を付けません。</p>',
  },
  strict: {
    title: '===',
    body: '<p>左と右が等しいかを比べて、等しければ <code>true</code>(はい)、違えば <code>false</code>(いいえ)を答えます。箱の中身は見るだけで変えません。</p><p><code>=</code> が2つの <code>==</code> もありますが、比べる前に型(数か文字か)をそろえようとするので、思わぬ答えになることがあります。JavaScript ではふつう <code>===</code> を使います。</p>',
  },
  if: {
    title: 'if',
    body: '<p><code>( )</code> の中の答えが「はい」のときだけ、<code>{ }</code> の中を実行します。「いいえ」なら、<code>{ }</code> の中を飛ばして先へ進みます。</p>',
  },
  truthy: {
    title: '「はい」として扱う',
    body: '<p>if の <code>( )</code> に <code>true</code> や <code>false</code> 以外が来てもエラーにはなりません。<code>0</code> や空の文字 <code>""</code> などは「いいえ」、それ以外の数や文字は「はい」として扱います。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下のコードと箱が動かない(W37) */
const MISSION = {
  balance: 'プログラムによく出てくる1行です。算数の式として読むと、total がいくつのときに左右が等しくなるでしょうか？',
  firstLine: `今度はコンピューターと同じように、上から1行ずつ${term('run')}してみます。`,
  line2: '算数では成り立たなかったあの1行です。実行すると、total の箱はどうなるでしょうか？',
  line3: '3行目は自分で読んでみましょう。実行したあと、total の箱には何が入るでしょうか？',
  compare: `スタンプが10個たまったらプレゼントを渡すコードです。比べるときは、= を3つ並べた ${term('strict', '<code>===</code>')} を使います。`,
  slip: `ある日、だれかが ${term('if')} の中に = を1つだけ書いてしまいました。スタンプ3個の人で実行すると、どうなるでしょうか？`,
  find: 'ポイント 120 のお客さんが画面を開くと、0 ポイントになっていました。原因の = をコードの中からタップしてください。',
  ending: 'コードを書けなくても、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))

interface Action {
  label: string
  run(): void
  style?: string
}
function setControls(...actions: Action[]) {
  controls.replaceChildren(
    ...actions.map(({ label, run, style = '' }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      b.className = style
      b.onclick = run
      return b
    }),
  )
}
/** 答えの理由や結果を、変わった絵や箱のすぐ下に要点だけ出す(W34) */
const say = (text: string) => {
  closeTerms()
  voice.innerHTML = text
  // コードが長い場面では、理由の文が下の操作の裏に隠れる。見えるところまで、少しだけ送る(W27)。
  // 同じ操作の中で、このあとにボタンや「?」が変わって高さが変わるので、描く直前に送る
  if (text) requestAnimationFrame(() => voice.textContent && voice.scrollIntoView({ block: 'nearest', behavior: scroll() }))
}

/* ---------- 箱(変数) ---------- */

function boxOf(name: string) {
  return boxes.querySelector<HTMLElement>(`[data-name="${name}"]`)
}
/** 箱に値を入れる。前の中身は、消されたことが分かるように線を引いて残す */
function writeBox(w: Write, keepOld: boolean) {
  let box = boxOf(w.name)
  if (!box) {
    box = document.createElement('div')
    box.className = 'box new'
    box.dataset.name = w.name
    box.innerHTML = `<span class="label">${w.name}</span><span class="val"></span>`
    boxes.append(box)
  }
  const old = keepOld && w.old !== undefined ? `<s class="old"><span class="visually-hidden">前の中身 </span>${escape(show(w.old))}</s>` : ''
  $('.val', box).innerHTML = `${old}<b class="in">${escape(show(w.value))}</b>`
  box.classList.remove('read')
  box.classList.add('write')
}
const readBoxes = (names: string[]) => {
  boxes.querySelectorAll('.box').forEach((b) => b.classList.remove('read', 'write'))
  for (const n of names) boxOf(n)?.classList.add('read')
}

/* ---------- お客さんから見えるもの ---------- */

interface Look {
  /** 箱が書きかわったとき */
  stored(name: string, value: Value): void
  call?(name: string): void
}
const GIFT =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="9" width="18" height="12" rx="2" fill="#e8590c"/><rect x="2" y="7" width="20" height="4" rx="1.5" fill="#d9480f"/><rect x="11" y="7" width="2" height="14" fill="#fff"/><path d="M12 7c-2-4-6-4-6-1s4 1 6 1c2 0 6 2 6-1s-4-3-6 1z" fill="none" stroke="#d9480f" stroke-width="1.8"/></svg>'

/** スタンプカード。箱 stamps の中身を、お客さんの画面として見せる */
function stampLook(): Look {
  view.hidden = false
  view.className = 'view card'
  const draw = (n: number | null, gift: boolean) => {
    const dots = Array.from({ length: 10 }, (_, i) => `<i class="${n !== null && i < n ? 'on' : ''}"></i>`).join('')
    view.innerHTML = `<p class="view-title">お客さんのカード</p><span class="dots" role="img" aria-label="スタンプ ${n ?? 0}個">${dots}</span>
      <p class="gift ${gift ? 'got' : ''}">${gift ? `${GIFT}プレゼント` : 'プレゼントなし'}</p>`
  }
  let n: number | null = null
  let gift = false
  draw(n, gift)
  return {
    stored: (name, value) => {
      if (name !== 'stamps') return
      // 前の数から書きかわったら、カードの枠を赤くする(スタンプが勝手に増えた)
      const before = n
      n = Number(value)
      draw(n, gift)
      view.classList.toggle('overwritten', before !== null && before !== n)
    },
    call: () => {
      gift = true
      draw(n, gift)
    },
  }
}

/** お客さんの画面。ポイントと、あいさつの文 */
function pointsLook(): Look {
  view.hidden = false
  view.className = 'view phone'
  const state = { points: 120, message: '' }
  const draw = () => {
    view.innerHTML = `<p class="view-title">お客さんの画面</p><b class="pt ${state.points === 0 ? 'lost' : ''}">${state.points} ポイント</b><span class="msg">${escape(state.message) || '&nbsp;'}</span>`
  }
  draw()
  return {
    stored: (name, value) => {
      if (name === 'points') state.points = Number(value)
      if (name === 'message') state.message = String(value)
      draw()
    },
  }
}

/* ---------- コードを1行ずつ実行して見せる ---------- */

class Machine {
  env: Env = new Map()
  private lines: HTMLElement[] = []
  /** 実行した行の「?」を開けるようにするか。探す場面では、答えるまで開けない(答えが書いてあるため) */
  explain = true
  program: Line[]
  private look?: Look
  /** 行を書き直したあとに、行へ手を加える(= をボタンにする など) */
  private decorate?: (at: number, src: HTMLElement) => void
  constructor(program: Line[], look?: Look, decorate?: (at: number, src: HTMLElement) => void) {
    this.program = program
    this.look = look
    this.decorate = decorate
    machineView.hidden = false
    boxes.replaceChildren()
    this.render()
  }

  render() {
    const ind = indents(this.program)
    code.innerHTML = this.program
      .map(
        (l, i) =>
          `<li class="line"><code class="src">${lineHtml(l.stmt, ind[i])}</code><span class="stamp"></span>` +
          `<details class="explain" hidden><summary aria-label="${i + 1}行目の意味">?</summary><p>${l.explain.replace('let で', `${term('let')} で`)}</p></details></li>`,
      )
      .join('')
    this.lines = [...code.querySelectorAll<HTMLElement>('.line')]
    this.lines.forEach((line, i) => this.decorate?.(i, $('.src', line)))
  }

  private restore(at: number) {
    const src = $('.src', this.lines[at])
    src.innerHTML = lineHtml(this.program[at].stmt, indents(this.program)[at])
    this.decorate?.(at, src)
  }

  /** 次に、下のボタンで実行する行 */
  point(at: number | null) {
    this.lines.forEach((l, i) => l.classList.toggle('next', i === at))
  }

  private show(f: Frame, at: number, keepOld: boolean) {
    $('.src', this.lines[at]).innerHTML = f.html
    readBoxes(f.reads)
    if (f.write) {
      writeBox(f.write, keepOld)
      this.look?.stored(f.write.name, f.write.value)
    }
    if (f.call) this.look?.call?.(f.call)
  }

  private finish(at: number, r: StepResult) {
    this.restore(at)
    const line = this.lines[at]
    line.classList.remove('now')
    line.classList.add('done')
    $('.stamp', line).textContent = r.stamp
    line.classList.toggle('wrote', r.wrote)
    $('.explain', line).hidden = !this.explain
    if (r.skipped)
      for (let i = r.skipped[0]; i <= r.skipped[1]; i++) {
        this.lines[i].classList.add('skipped')
        $('.stamp', this.lines[i]).textContent = '飛ばした'
      }
  }

  /** 1行を、コマ送りで実行する。場面を離れたら null */
  async run(at: number, alive: Alive): Promise<StepResult | null> {
    const r = step(this.program, at, this.env)
    const line = this.lines[at]
    this.point(null)
    line.classList.add('now')
    line.scrollIntoView({ block: 'nearest', behavior: scroll() })
    for (const f of r.frames) {
      this.show(f, at, true)
      if (!(await sleep(beat(), alive))) return null
    }
    readBoxes([])
    this.finish(at, r)
    return r
  }

  /** 1行を、動かさずにすぐ実行する(場面の始めの状態を作るため) */
  instant(at: number) {
    const r = step(this.program, at, this.env)
    for (const f of r.frames) this.show(f, at, false)
    readBoxes([])
    this.finish(at, r)
    return r
  }

  /** from 行目から最後まで、コマ送りで実行する */
  async runAll(alive: Alive, from = 0, until = this.program.length) {
    for (let at = from; at < until; ) {
      const r = await this.run(at, alive)
      if (!r) return false
      at = r.next
    }
    return true
  }

  line(at: number) {
    return this.lines[at]
  }

  /** 実行した行の「?」を、あとから開けるようにする */
  openExplains() {
    this.explain = true
    this.lines.forEach((l) => ($('.explain', l).hidden = !l.classList.contains('done')))
  }
}

/* ---------- 場面 ---------- */

/** 1. 算数の式として読むと、どんな数でも成り立たない */
function sceneBalance() {
  balance.hidden = false
  const scale = $('#scale')
  const pan = (side: string, expr: string, value = '') => {
    $(`#pan-${side}`).innerHTML = `<span class="expr">${expr}</span><b>${value}</b>`
  }
  const note = $('#scale-note')
  const reset = () => {
    scale.classList.remove('tilt')
    pan('left', 'total')
    pan('right', 'total + 100')
    note.textContent = '算数の = は「左と右が等しい」という意味です。'
  }
  reset()
  mission.textContent = MISSION.balance
  let misses = 0
  const options = () =>
    setControls(
      ...[0, 100, 1000].map((n) => ({ label: String(n), run: () => tryNumber(n), style: 'num' })),
      { label: 'どの数でも等しくならない', run: () => answer(true), style: 'wide' },
      ...(misses ? [{ label: '答えを見る', run: () => answer(false), style: 'quiet' }] : []),
    )
  const tryNumber = (n: number) => {
    misses += 1
    pan('left', String(n))
    pan('right', `${n} + 100`, `= ${n + 100}`)
    scale.classList.add('tilt')
    say(`${verdict(false)}total が ${n} だと、右が 100 大きくなって等しくなりません。`)
    options()
  }
  const answer = (right: boolean) => {
    pan('left', 'total', 'どの数でも')
    pan('right', 'total + 100', '100 大きい')
    scale.classList.add('tilt')
    say(`${right ? verdict(true) : '答えは「どの数でも等しくならない」です。'}算数では成り立たない式ですが、プログラムでは毎日のように書かれます。`)
    setControls({ label: 'コードとして読む', run: () => flow.next() })
  }
  options()
}

/** 2. 1行目を実行する。箱(変数)と、入れること(代入)を知る */
function sceneFirstLine(alive: Alive) {
  const m = new Machine(total)
  mission.innerHTML = MISSION.firstLine
  m.point(0)
  setControls({
    label: '1行目を実行する',
    run: async () => {
      setControls()
      if (!(await m.run(0, alive))) return
      say(
        `total という名前の箱(${term('variable')})ができて、0 が入りました。<code>=</code> で箱に入れることを${term('assign')}といいます。`,
      )
      setControls({ label: '2行目へ', run: () => flow.next() })
    },
  })
}

interface Option {
  label: string
  right: boolean
  /** 選んだあとに出す理由。実行した結果のあとに読む */
  why: string
}
/** 実行する前に、どうなるかを選んでから、本当に実行して確かめる */
function predict(
  alive: Alive,
  setup: { program: Line[]; before: number; until?: number; text: string; options: Option[]; next: string; look?: () => Look },
) {
  const m = new Machine(setup.program, setup.look?.())
  for (let at = 0; at < setup.before; at++) m.instant(at)
  m.point(setup.before)
  mission.innerHTML = setup.text
  const choose = async (o: Option) => {
    setControls()
    say('')
    // 問うた行までだけ実行する。先の行まで動かすと、次に問う行の答えが見えてしまう(W32)
    if (!(await m.runAll(alive, setup.before, setup.until))) return
    say(`${verdict(o.right)}${o.why}`)
    const go = { label: setup.next, run: () => flow.next() }
    // 外したときは、同じ場面で選び直せる。答えは、いま実行した動きそのもの
    if (o.right) setControls(go)
    else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go)
  }
  setControls(...setup.options.map((o) => ({ label: o.label, run: () => void choose(o) })))
}

/** 5. === は、比べるだけ */
function sceneCompare(alive: Alive) {
  let tried = false
  mission.innerHTML = MISSION.compare
  const runWith = async (n: number) => {
    setControls()
    say('')
    const m = new Machine(stampCard(n), stampLook())
    if (!(await m.runAll(alive))) return
    tried = true
    say(
      n === 10
        ? `10 <code>===</code> 10 は true(はい)なので、プレゼントを渡しました。stamps は 10 のままです。`
        : `3 <code>===</code> 10 は false(いいえ)です。中身を見て比べただけなので、stamps は 3 のままです。`,
    )
    buttons()
  }
  const buttons = () =>
    setControls(
      { label: '3個の人で実行', run: () => void runWith(3) },
      { label: '10個の人で実行', run: () => void runWith(10) },
      ...(tried ? [{ label: '= が1つだと？', run: () => flow.next() }] : []),
    )
  new Machine(stampCard(3))
  buttons()
}

/** 7. 初めて見るコードで、比べるはずの = を探す */
function sceneFind(alive: Alive) {
  const BUG = 2
  let busy = false
  let misses = 0
  let picked: number | null = null
  let m: Machine
  const decorate = (at: number, src: HTMLElement) => {
    const eq = src.querySelector('.eq')
    if (!eq) return
    const b = document.createElement('button')
    b.type = 'button'
    b.className = `eqb${picked === at ? ' picked' : ''}`
    b.textContent = '='
    b.setAttribute('aria-label', `= (${at + 1}行目)`)
    b.disabled = busy
    b.onclick = () => void pick(at)
    eq.replaceWith(b)
  }
  const fresh = (program = points()) => {
    m = new Machine(program, pointsLook(), decorate)
    m.explain = false
  }
  const lock = (on: boolean) => {
    busy = on
    code.querySelectorAll<HTMLButtonElement>('.eqb').forEach((b) => (b.disabled = on))
  }
  const choices = () =>
    setControls(
      { label: '実行して確かめる', run: () => void tryRun() },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void pick(BUG, true) }] : []),
    )
  mission.textContent = MISSION.find
  fresh()
  choices()

  async function tryRun() {
    if (busy) return
    say('')
    setControls()
    picked = null
    fresh()
    lock(true)
    if (!(await m.runAll(alive))) return
    lock(false)
    say('0 ポイントになりました。行の横には、その行を実行したあとの箱の中身が出ています。')
    choices()
  }

  async function pick(at: number, reveal = false) {
    if (busy) return
    say('')
    setControls()
    picked = at
    fresh()
    lock(true)
    if (!(await m.runAll(alive))) return
    if (at === BUG) {
      say(
        `${reveal ? '答えは3行目の = でした。' : verdict(true)}比べるはずの if の中で、points に 0 を入れていました。0 は${term('truthy', '「いいえ」として扱われる')}ので、4行目は飛ばされます。`,
      )
      m.openExplains()
      setControls({ label: '=== に直して実行する', run: () => void fix() })
      return
    }
    misses += 1
    const r = m.line(at).classList.contains('done')
    const target = points()[at].stmt
    const what = 'name' in target ? target.name : ''
    say(
      r
        ? `${verdict(false)}この = は ${what} の箱に入れるためのもので、合っています。points が 0 になったのは何行目のあとでしょうか？`
        : `${verdict(false)}この行は今回は実行されていません(if が「いいえ」でした)。points が 0 になったのはもっと上の行です。`,
    )
    lock(false)
    choices()
  }

  async function fix() {
    say('')
    setControls()
    picked = null
    fresh(points(true))
    m.line(BUG).classList.add('fixed')
    lock(true)
    if (!(await m.runAll(alive))) return
    m.openExplains()
    say(`<code>===</code> は中身を見て比べるだけなので、points は 120 のままです。= が1つか3つかで、箱を書きかえるか見るだけかが変わります。`)
    setControls({ label: 'まとめ', run: () => flow.next() })
  }
}

/** 8. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes(
  [
    sceneBalance,
    sceneFirstLine,
    (alive) =>
      predict(alive, {
        program: total,
        before: 1,
        until: 2,
        text: MISSION.line2,
        next: '3行目へ',
        options: [
          { label: '100 になる', right: true, why: '右側を先に計算して(0 + 100)、その答えを左の total に入れ直しました。' },
          { label: '0 のまま', right: false, why: '= は等しいかを確かめる印ではありません。右側の答え 100 を箱に入れました。' },
          { label: 'エラーで止まる', right: false, why: '算数として成り立たなくても止まりません。右側を計算して左に入れるだけです。' },
        ],
      }),
    (alive) =>
      predict(alive, {
        program: total,
        before: 2,
        text: MISSION.line3,
        next: '比べるときは？',
        options: [
          { label: '250', right: false, why: '右側の total は今の中身 100 として計算されます。100 + 250 で 350 が入りました。' },
          { label: '350', right: true, why: '今の中身 100 に 250 を足して入れ直しました。' },
          { label: '100 のまま', right: false, why: '= は入れる命令なので、箱は書きかわります。100 + 250 で 350 が入りました。' },
        ],
      }),
    sceneCompare,
    (alive) =>
      predict(alive, {
        program: stampCard(3, true),
        before: 1,
        look: stampLook,
        text: MISSION.slip,
        next: 'ほかのコードで探す',
        options: [
          { label: 'プレゼントなし', right: false, why: '= が1つなので比べていません。stamps に 10 を入れてしまい、「はい」へ進んでプレゼントを渡しました。' },
          { label: 'プレゼントを渡す', right: true, why: '比べずに stamps に 10 を入れました。入れた 10 が if の答えになって「はい」へ進み、カードも10個になりました。' },
          { label: 'エラーで止まる', right: false, why: '書き方としては正しいので、エラーにはなりません。10 を入れてプレゼントまで渡しました。' },
        ],
      }),
    sceneFind,
    sceneEnding,
  ],
  {
    onEnter: () => {
      closeTerms()
      voice.textContent = ''
      setControls()
      balance.hidden = true
      machineView.hidden = true
      view.hidden = true
      view.replaceChildren()
      boxes.replaceChildren()
      code.replaceChildren()
      ending.hidden = true
      scrollTo({ top: 0, behavior: scroll() })
    },
  },
)

flow.go(0)
