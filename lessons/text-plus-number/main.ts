import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { minus, plus, type FixAt } from './programs.ts'
import { exprHtml, lineHtml, runAll, step, valueHtml, type Env, type Expr, type Line } from './sim.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const ask = $('#ask')
const panel = $('#panel')
const stage = $('#stage')
const qty = $('#qty')
const sub = $('#sub')
const log = $('#log')
const code = $('#code')
const works = $('#works')
const box = $('#box')
const boxVal = $('#box-val')
const benchTitle = $('#bench-title')
const expr = $('#expr')
const ending = $('#ending')

/** 1コマを見せる長さ。動きを減らしているときは、短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 160 : 700)
const PRICE = 120

addTerms({
  type: {
    title: '型',
    body: '<p>値の種類のことです。このレッスンに出てくるのは、文字列と数値の2つです。</p><p>見た目が同じ 1 でも、型が違うと、同じ <code>+</code> でも結果が変わります。</p>',
  },
  run: {
    title: '実行',
    body: '<p>コンピューターが、書かれた命令を行うことです。ふつうは上の行から1行ずつ順番に行います。</p>',
  },
  string: {
    title: '文字列',
    body: '<p>文字を並べた値です。コードの中では <code>"1"</code> のように引用符で囲んで書きます。</p><p>数字だけでできていても、文字列は数としては扱われません。</p>',
  },
  number: {
    title: '数値',
    body: '<p>足したり引いたりできる数です。コードの中では <code>1</code> のように引用符を付けずに書きます。</p>',
  },
  Number: {
    title: 'Number( )',
    body: '<p><code>( )</code> の中の値を数値に変える関数です。<code>Number("1")</code> は数値の 1 になります。</p><p>数字として読めない文字列は、<code>NaN</code>(数値として読めなかったことを表す特別な値)になります。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  test: 'テストする人になって、カートの「−」と「＋」を両方とも押し、数が1つずつ変わるかを確かめてください。',
  plus: `値には、文字列か数値かという${term('type')}があります。1 のときに「＋」を押すと動くコードを、1行ずつ${term('run')}して型を見ます。`,
  minus: '今度は「−」のコードです。2 のときに押すと、count には文字列の <code>"2"</code> が入ります。2行目の <code>count - 1</code> は、どうなるでしょうか？',
  fix: `${term('Number', '<code>Number( )</code>')} で囲むと、文字列を数値に変えられます。1 のときの「＋」で 2 になるように、囲む場所をコードの中でタップしてください。`,
  ending: 'コードを書けなくても、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))

interface Action {
  label: string
  run(): void
  style?: string
  disabled?: boolean
}
function setControls(...actions: Action[]) {
  controls.replaceChildren(
    ...actions.map(({ label, run, style = '', disabled = false }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.disabled = disabled
      b.textContent = label
      b.className = style
      b.onclick = run
      return b
    }),
  )
}
const setAsk = (text = '') => {
  ask.textContent = text
  ask.hidden = !text
}
/** 答えの理由や結果を、変わった値のすぐ下に要点だけ出す(W34)。下の操作欄に隠れたら、隠れた分だけ送る */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- お客さんが見るカート ---------- */

/** 入力欄の中身を、お客さんの画面に出す。画面では、文字列か数値かは見えない */
function showCart(field: string, how?: 'read' | 'write') {
  qty.textContent = field
  qty.setAttribute('aria-label', `数の入力欄 ${field}`)
  sub.textContent = `${(PRICE * Number(field)).toLocaleString('ja-JP')}円`
  qty.classList.remove('read', 'write')
  if (how) qty.classList.add(how)
}

/** カートのボタンの「押した」印を消す。場面に入るたびに、前に押した印を残さない */
const resetKeys = () => document.querySelectorAll('.key').forEach((k) => k.classList.remove('on'))

/* ---------- コードを1行ずつ実行して、値の型を見せる ---------- */

const readsField = (e: Expr): boolean => e.t === 'field' || (e.t === 'op' ? readsField(e.l) || readsField(e.r) : e.t === 'Number' ? readsField(e.arg) : false)

class Lab {
  env: Env
  program: Line[]
  private lines: HTMLElement[] = []
  /** slots を渡すと、Number( ) で囲める場所を、行ごとに渡した関数で押せるものに変える */
  constructor(program: Line[], field: string, slots?: (at: number, slot: HTMLElement) => void) {
    this.program = program
    this.env = { field, vars: new Map() }
    stage.hidden = false
    code.hidden = false
    works.hidden = false
    code.innerHTML = program
      .map(
        (l, i) =>
          `<li class="line${l.fixed ? ' fixed' : ''}"><code class="src">${lineHtml(l, Boolean(slots))}</code>` +
          `<details class="explain" hidden><summary aria-label="${i + 1}行目の意味">?</summary><p>${l.explain}</p></details></li>`,
      )
      .join('')
    this.lines = [...code.querySelectorAll<HTMLElement>('.line')]
    if (slots) this.lines.forEach((line, i) => line.querySelectorAll<HTMLElement>('.slot').forEach((s) => slots(i, s)))
    showCart(field)
    this.drawBox()
    benchTitle.textContent = '= の右側'
    expr.replaceChildren()
  }

  private drawBox(how?: 'write') {
    const v = this.env.vars.get('count')
    boxVal.innerHTML = v ? valueHtml(v) : '<span class="empty">まだ作られていない</span>'
    box.classList.toggle('write', how === 'write')
  }

  /** 次に、下のボタンで実行する行を光らせる */
  point(at: number | null) {
    this.lines.forEach((l, i) => l.classList.toggle('next', i === at))
  }

  private finish(at: number) {
    const line = this.lines[at]
    line.classList.remove('now', 'next')
    line.classList.add('done')
    $('.explain', line).hidden = false
  }

  /** 1行を、コマ送りで実行する。場面を離れたら false */
  async run(at: number, alive: Alive) {
    const line = this.program[at]
    const r = step(line, this.env)
    this.point(null)
    this.lines[at].classList.add('now')
    this.lines[at].scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
    box.classList.remove('write')
    // 変数をそのまま入力欄に戻すだけの行は、計算の台を書きかえない。直前の行の計算の答えを、見えるまま残すため
    const plainCopy = line.stmt.t === 'field' && line.stmt.expr.t === 'var'
    if (plainCopy && !(await sleep(beat(), alive))) return false
    if (!plainCopy) {
      benchTitle.textContent = `${at + 1}行目の = の右側`
      for (const [k, f] of r.frames.entries()) {
        expr.innerHTML = exprHtml(f.expr)
        // 入力欄から取り出すときは、画面の入力欄を光らせる
        if (k === 0 && readsField(line.stmt.expr)) qty.classList.add('read')
        if (!(await sleep(beat(), alive))) return false
        qty.classList.remove('read')
      }
    }
    // 入力欄には、数値を入れても文字列として入る(3行目の「?」に書いてある)
    if (line.stmt.t === 'field') showCart(this.env.field, 'write')
    else this.drawBox('write')
    this.finish(at)
    return true
  }

  /** 1行を、動かさずにすぐ実行する(場面の始めの状態を作るため) */
  instant(at: number) {
    const r = step(this.program[at], this.env)
    if (this.program[at].stmt.t === 'field') showCart(this.env.field)
    else {
      expr.innerHTML = exprHtml(r.frames.at(-1)!.expr)
      benchTitle.textContent = `${at + 1}行目の = の右側`
      this.drawBox()
    }
    this.finish(at)
  }

  async runAll(alive: Alive, from = 0) {
    for (let at = from; at < this.program.length; at++) if (!(await this.run(at, alive))) return false
    return true
  }
}

/* ---------- 場面 ---------- */

/** 1. テストする人として、「−」と「＋」を試す。「−」は正しく動き、「＋」だけがおかしくなる */
function sceneTest() {
  stage.hidden = false
  log.hidden = false
  log.replaceChildren()
  mission.textContent = MISSION.test
  let field = '2'
  showCart(field)
  const tried = { '-': false, '+': false }
  const press = (op: '-' | '+') => {
    const before = field
    field = runAll(op === '+' ? plus() : minus(), before).field
    showCart(field, 'write')
    const key = $(op === '+' ? '#key-plus' : '#key-minus')
    resetKeys()
    void key.offsetWidth
    key.classList.add('on')
    const want = Number(before) + (op === '+' ? 1 : -1)
    const ok = field === String(want)
    const row = document.createElement('li')
    row.className = ok ? 'ok' : 'ng'
    row.innerHTML = `<span class="op">${op === '+' ? '＋' : '−'}</span><span class="move">${before} → <b>${field}</b></span><span class="mark">${ok ? '✓ 期待どおり' : `✗ ${want} のはず`}</span>`
    log.append(row)
    while (log.children.length > 4) log.firstElementChild?.remove()
    tried[op] = true
    buttons()
  }
  const buttons = () =>
    setControls(
      // 0 より少なくはできない(本物のカートと同じ)。押せないのは、画面の数が 0 なので分かる
      { label: '「−」を押す', run: () => press('-'), disabled: Number(field) <= 0 },
      { label: '「＋」を押す', run: () => press('+') },
      ...(tried['-'] && tried['+'] ? [{ label: '「＋」のコードを見る', run: () => flow.next(), style: 'wide' }] : []),
    )
  buttons()
}

interface Option {
  label: string
  right: boolean
  /** 実行した結果のあとに出す理由 */
  why: string
}

/** 2. 「＋」のコードを1行ずつ実行する。入力欄から来た 1 は文字列で、+ はつなぐ */
function scenePlus(alive: Alive) {
  mission.innerHTML = MISSION.plus
  const options: Option[] = [
    { label: '数値の 2', right: false, why: 'count が文字列なので、<code>+</code> は足し算をせずにつなぎました。' },
    { label: '文字列の "11"', right: true, why: '<code>+</code> は、どちらかが文字列だと、もう片方も文字列に変えてつなぎます。' },
    { label: 'エラーになる', right: false, why: 'JavaScript では、文字列と数値を <code>+</code> してもエラーにならず、つなぎます。' },
  ]
  /** 1行目を実行したあとの状態で、2行目を問う */
  const question = (lab: Lab) => {
    lab.point(1)
    setAsk('2行目の count + 1 は、どうなる？')
    setControls(...options.map((o) => ({ label: o.label, run: () => void choose(o), style: 'opt' })))
  }
  const choose = async (o: Option) => {
    setControls()
    setAsk()
    say('')
    const lab = new Lab(plus(), '1')
    lab.instant(0)
    if (!(await lab.runAll(alive, 1))) return
    say(`${verdict(o.right)}${o.why}`)
    const go = { label: '「−」も見る', run: () => flow.next() }
    if (o.right) setControls(go)
    else
      setControls(
        {
          label: 'もう一度選ぶ',
          style: 'quiet',
          run: () => {
            say('')
            const again = new Lab(plus(), '1')
            again.instant(0)
            question(again)
          },
        },
        go,
      )
  }
  const lab = new Lab(plus(), '1')
  lab.point(0)
  setControls({
    label: '1行目を実行する',
    run: async () => {
      setControls()
      if (!(await lab.run(0, alive))) return
      say(`入力欄から取り出した 1 は、${term('string')}でした。画面の 1 だけでは、文字列か${term('number')}かは見分けられません。`)
      question(lab)
    },
  })
}

/** 3. 「−」は、文字列を数値に変えてから引く。だから「−」だけを試すと、正しく見える */
function sceneMinus(alive: Alive) {
  mission.innerHTML = MISSION.minus
  const options: Option[] = [
    { label: '数値の 1', right: true, why: '<code>-</code> は数値の計算しかしないので、<code>"2"</code> を数値の 2 に変えてから引きました。「−」だけを試すと、正しく動いて見えます。' },
    { label: '文字列の "2"', right: false, why: '<code>-</code> は、文字列を数値に変えてから引きます。<code>2 - 1</code> で、数値の 1 になりました。' },
    { label: 'エラーになる', right: false, why: 'エラーにはならず、<code>"2"</code> を数値の 2 に変えてから引きました。' },
  ]
  const start = () => {
    const lab = new Lab(minus(), '2')
    lab.instant(0)
    lab.point(1)
    return lab
  }
  const question = () => setControls(...options.map((o) => ({ label: o.label, run: () => void choose(o), style: 'opt' })))
  const choose = async (o: Option) => {
    setControls()
    say('')
    const lab = start()
    if (!(await lab.runAll(alive, 1))) return
    say(`${verdict(o.right)}${o.why}`)
    const go = { label: '直す場所を探す', run: () => flow.next() }
    if (o.right) setControls(go)
    else
      setControls(
        {
          label: 'もう一度選ぶ',
          style: 'quiet',
          run: () => {
            say('')
            start()
            question()
          },
        },
        go,
      )
  }
  start()
  question()
}

/** 4. Number( ) で数値に変える場所を選んで、実行して確かめる */
function sceneFix(alive: Alive) {
  mission.innerHTML = MISSION.fix
  let misses = 0
  let busy = false
  let picked: FixAt | null = null
  const WHY: Record<FixAt, string> = {
    1: '入力欄から取り出したところで数値にしたので、<code>1 + 1</code> が足し算になりました。',
    2: '右の 1 はもともと数値です。左の count が文字列のままなので、つなぎました。',
    3: '2行目でつないだあとなので、<code>"11"</code> が数値の 11 になっただけでした。',
  }
  // 直す場所を探すこと自体が学びなので、コードの中の値をタップして選ぶ(docs/direction.md の基準2の例外)
  const slots = (i: number, slot: HTMLElement) => {
    const at = (i + 1) as FixAt
    const b = document.createElement('button')
    b.type = 'button'
    b.className = `slot-b${picked === at ? ' picked' : ''}`
    b.innerHTML = slot.innerHTML
    b.setAttribute('aria-label', `${at}行目の ${slot.textContent} を Number( ) で囲む`)
    b.disabled = busy
    b.onclick = () => void pick(at)
    slot.replaceWith(b)
  }
  const lock = (on: boolean) => {
    busy = on
    code.querySelectorAll<HTMLButtonElement>('.slot-b').forEach((b) => (b.disabled = on))
  }
  const choices = () => setControls(...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void pick(1, true) }] : []))
  const pick = async (at: FixAt, reveal = false) => {
    if (busy) return
    setControls()
    say('')
    picked = at
    busy = true
    const lab = new Lab(plus(at), '1', slots)
    if (!(await lab.runAll(alive))) return
    if (at === 1) {
      say(`${reveal ? '答えは1行目でした。' : verdict(true)}${WHY[at]}`)
      setControls({ label: 'まとめ', run: () => flow.next() })
      return
    }
    misses += 1
    lock(false)
    say(`${verdict(false)}${WHY[at]}`)
    choices()
  }
  new Lab(plus(), '1', slots)
  choices()
}

/** 5. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneTest, scenePlus, sceneMinus, sceneFix, sceneEnding], {
  onEnter: () => {
    closeTerms()
    resetKeys()
    voice.textContent = ''
    setAsk()
    setControls()
    stage.hidden = true
    log.hidden = true
    log.replaceChildren()
    code.hidden = true
    code.replaceChildren()
    works.hidden = true
    expr.replaceChildren()
    ending.hidden = true
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
