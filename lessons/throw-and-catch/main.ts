import { $, calm, el, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  catchAroundPay,
  catchAtButton,
  catchInOrder,
  compile,
  HEAD,
  HEAD_EXPLAIN,
  noCatch,
  run,
  splitAtThrow,
  type Event,
  type Fn,
  type Line,
  type Program,
  type Stmt,
} from './model.ts'

const mission = $('#mission')
const stage = $('#stage')
const code = $('#code')
const msg = $('#msg')
const phone = $('#phone')
const consoleBox = $('#console')
const consoleOut = $('#console-out')
const chip = $('#chip')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const ending = $('#ending')

/** 1行を見せる長さ。動きを減らしているときは、形を動かさずに色だけ変えるので、短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 140 : 560)
const scroll = (): ScrollBehavior => (calm ? 'auto' : 'smooth')
const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`

addTerms({
  fn: {
    title: '関数',
    body: '<p>決まった手順に名前を付けて、まとめたものです。名前に <code>( )</code> を付けて書いた行で、中の手順が動きます。これを「呼ぶ」といいます。</p>',
  },
  call: {
    title: '呼ぶ',
    body: '<p>関数の名前に <code>( )</code> を付けた行で、その関数の中身が動き始めます。呼んだ行は、呼ばれた関数が終わるまで待ち、終わると次の行へ進みます。</p><p>実際のファイルでは、関数は離れた所に書かれています。この絵では、呼ばれる関数を、呼ぶ行のすぐ下に並べました。</p>',
  },
  exception: {
    title: '例外',
    body: '<p>処理を続けられなくなったことを知らせるために、プログラムが投げるものです。<code>throw</code> の行で投げられると、その先の行は動かず、受け止める所(<code>catch</code>)が見つかるまで、呼んだ関数へ、そのまた呼んだ関数へと抜けていきます。</p><p>「エラー」とも呼ばれます。書き間違いで最初から動かないのとは違い、動いている途中で起きます。</p>',
  },
  trycatch: {
    title: 'try / catch',
    body: '<p><code>try { }</code> の中で例外が投げられると、残りの行は飛ばされ、すぐ下の <code>catch (e) { }</code> の中が動きます。受け止めた例外は、それより外へは抜けていきません。</p><p><code>try</code> の中で何も起きなければ、<code>catch</code> の中は動きません。</p>',
  },
  console: {
    title: 'コンソール',
    body: '<p>ブラウザの中にある、作った人が見るための記録の欄です。お客さんの画面には出ません。受け止められなかった例外は、ブラウザがここに書き出します。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  normal: `残高 5,000円のお客さんが注文します。${term('call', '呼ばれる関数')}の中身は、呼ぶ行のすぐ下に並べてあります。`,
  uncaught: `残高が足りないので、「払う」の中で${term('exception', '例外')}が投げられます。だれも受け止めないと、お客さんの画面はどうなるでしょうか？`,
  caught: `${term('trycatch', 'try / catch')} を足しました。例外が投げられた所で止めてあります。次に動く行をタップしてください。`,
  where: 'try / catch を1か所だけ置くなら、どこがよいでしょうか？ 選んだ所に足して、同じお客さんで動かします。',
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
/** 答えの理由や結果を、コードのすぐ下に要点だけ出す(W34)。下の操作欄に隠れるときだけ、少し送る */
const say = (text: string) => {
  closeTerms()
  voice.innerHTML = text
  if (text) revealAbove(voice, panel)
}

/* ---------- 絵 ---------- */

class Picture {
  private lines = new Map<string, HTMLElement>()
  private frames = new Map<Fn, HTMLElement>()
  private texts = new Map<string, Line>()
  /** 例外が今いる所 */
  private at: HTMLElement | null = null
  /** 行の「?」を出さずにおくか。次に動く行を問う場面では、答えるまで出さない(行の意味に答えが書いてあるため) */
  quiet = false
  /** 払う の見出しの横に出す、残高 */
  private balance = el('span', 'stamp')

  constructor(program: Program, balance: number, added: Stmt[] = []) {
    code.replaceChildren(this.frame(program, 'ボタン', added, 0))
    msg.textContent = '(まだ何も出ていません)'
    msg.className = 'msg empty'
    this.balance.textContent = `残高 ${yen(balance)}`
    phone.classList.remove('flash')
    consoleOut.textContent = '(まだ何も出ていません)'
    consoleOut.className = 'out empty'
    consoleBox.classList.remove('hit')
    chip.className = 'chip jump'
    this.at = null
  }

  /** 関数の枠。呼ぶ行のすぐあとに、呼ばれる関数の枠を入れる */
  private frame(program: Program, fn: Fn, added: Stmt[], depth: number): HTMLElement {
    const box = el('div', 'frame idle')
    box.dataset.fn = fn
    box.style.setProperty('--depth', String(depth))
    const head = el('div', 'head')
    // 残高の札は、見出しのすぐあとに並べる(「?」の説明は、開くと見出しの下の行いっぱいに出る)
    head.append(el('code', 'src', HEAD[fn]), ...(fn === '払う' ? [this.balance] : []), explain(HEAD_EXPLAIN[fn], `関数「${fn === 'ボタン' ? '注文ボタンを押したとき' : fn}」の意味`))
    box.append(head)
    for (const line of compile(program, fn, added).lines) {
      const row = el('div', `line ${line.kind}${line.added ? ' added' : ''}`)
      row.dataset.id = line.id
      row.style.setProperty('--depth', String(line.depth))
      row.append(el('code', 'src', line.text), el('span', 'stamp'))
      if (line.explain) {
        const more = explain(line.explain, `${line.text} の意味`)
        more.hidden = true
        row.append(more)
      }
      box.append(row)
      this.lines.set(line.id, row)
      this.texts.set(line.id, line)
      if (line.call) box.append(this.frame(program, line.call, added, line.depth))
    }
    this.frames.set(fn, box)
    return box
  }

  line(id: string) {
    return this.lines.get(id)!
  }
  text(id: string) {
    return this.texts.get(id)?.text ?? ''
  }
  /** まだ動いていない、ふつうの行(try や catch や } の行は除く) */
  waitingLines() {
    return [...this.lines.entries()].filter(([id, row]) => {
      const t = this.text(id)
      return row.classList.contains('act') && !/^(try|\}|if)/.test(t) && !['done', 'waiting', 'threw', 'pass', 'skipped'].some((c) => row.classList.contains(c))
    })
  }

  private stamp(row: HTMLElement, text: string) {
    $('.stamp', row).textContent = text
  }
  private opened(row: HTMLElement) {
    const more = row.querySelector<HTMLElement>('.explain')
    if (more && !this.quiet) more.hidden = false
  }
  /** 動いた行と、飛ばした行の「?」を、あとから出す */
  openAll() {
    this.quiet = false
    this.lines.forEach((row) => {
      if (['done', 'skipped', 'threw', 'caught'].some((c) => row.classList.contains(c))) this.opened(row)
    })
  }
  /** 行が見えるところまで、最小限だけ送る(W27)。下の操作欄の高さを見て、その上に収める */
  private follow(target: HTMLElement) {
    target.style.scrollMarginBottom = `${panel.getBoundingClientRect().height + 12}px`
    target.scrollIntoView({ block: 'nearest', behavior: scroll() })
  }
  /** 例外を、target の右に置く。動きを減らしているときは、動かさずにそこへ出す(CSS が位置の動きを止める) */
  private moveChip(target: HTMLElement, jump = false) {
    this.at = target
    const box = stage.getBoundingClientRect()
    const src = target.querySelector<HTMLElement>(':scope > .src, :scope > .pick, :scope > .title') ?? target
    const r = src.getBoundingClientRect()
    const t = target.getBoundingClientRect()
    const x = Math.min(r.right - box.left + 6, box.width - chip.offsetWidth - 4)
    const y = t.top - box.top + Math.min(t.height, 30) / 2 - chip.offsetHeight / 2
    chip.classList.toggle('jump', jump)
    // 位置は translate で決める。出るときの拡大(scale)が、位置まで大きくずらさないように(transform で動かすと、scale が移動の量にもかかる)
    chip.style.translate = `${Math.round(x)}px ${Math.round(y)}px`
    chip.classList.add('on')
  }
  /** 画面の幅が変わったら、例外を今いる所に置き直す */
  replace() {
    if (this.at && chip.classList.contains('on')) this.moveChip(this.at, true)
  }

  /** 出来事を1つ絵にする。instant のときは待たない(場面の始めの形を作るため) */
  async show(e: Event, alive: Alive, instant = false) {
    const wait = (ms: number) => (instant ? Promise.resolve(alive()) : sleep(ms, alive))
    switch (e.t) {
      case 'enter':
        this.frames.get(e.fn)!.className = 'frame active'
        return true
      case 'run': {
        const row = this.line(e.line)
        this.lines.forEach((l) => l.classList.remove('now'))
        row.classList.add('now')
        if (!instant) this.follow(row)
        const effect = e.effect
        if (effect?.what === 'screen') {
          msg.textContent = effect.text
          msg.className = 'msg'
          phone.classList.add('flash')
        }
        if (effect?.what === 'balance') {
          this.balance.textContent = `残高 ${yen(effect.value)}`
        }
        if (effect?.what === 'log') {
          consoleOut.textContent = effect.text
          consoleOut.className = 'out'
          consoleBox.classList.add('hit')
        }
        if (!(await wait(beat()))) return false
        row.classList.remove('now')
        phone.classList.remove('flash')
        // 関数を呼んだ行は、呼ばれた関数が終わるまで待つ
        if (this.texts.get(e.line)?.call) {
          row.classList.add('waiting')
          this.stamp(row, '待っている')
        } else {
          row.classList.add('done')
          this.opened(row)
        }
        return true
      }
      case 'pass':
        for (const id of e.lines) this.line(id).classList.add('pass')
        return true
      case 'throw': {
        const row = this.line(e.line)
        this.lines.forEach((l) => l.classList.remove('now'))
        row.classList.add('threw')
        this.opened(row)
        if (!instant) this.follow(row)
        this.moveChip(row, true)
        chip.classList.remove('pop')
        if (!instant) {
          void chip.offsetWidth
          chip.classList.add('pop')
        }
        return wait(beat())
      }
      case 'skip':
        for (const id of e.lines) {
          const row = this.line(id)
          row.classList.add('skipped')
          this.stamp(row, '飛ばした')
          this.opened(row)
        }
        return wait(beat() * 0.8)
      case 'unwind': {
        this.frames.get(e.fn)!.className = 'frame unwound'
        if (e.to === 'top') {
          this.follow(consoleBox)
          this.moveChip(consoleBox)
          return wait(beat())
        }
        const row = this.line(e.to)
        row.classList.remove('waiting')
        row.classList.add('threw')
        this.stamp(row, '')
        this.opened(row)
        if (!instant) this.follow(row)
        this.moveChip(row, instant)
        return wait(beat())
      }
      case 'leave': {
        this.frames.get(e.fn)!.className = 'frame finished'
        if (e.to === 'top') return true
        const row = this.line(e.to)
        row.classList.remove('waiting')
        row.classList.add('done')
        this.stamp(row, '')
        this.opened(row)
        return true
      }
      case 'catch': {
        const row = this.line(e.line)
        row.classList.add('caught')
        this.stamp(row, '受け止めた')
        this.opened(row)
        if (!instant) this.follow(row)
        this.moveChip(row, instant)
        chip.classList.add('caught')
        return wait(beat())
      }
      case 'uncaught':
        consoleOut.innerHTML = ''
        consoleOut.append(el('span', 'bad', e.text))
        consoleOut.className = 'out'
        consoleBox.classList.add('hit')
        chip.classList.remove('on')
        return wait(beat())
    }
  }

  async play(events: Event[], alive: Alive, instant = false) {
    for (const e of events) if (!(await this.show(e, alive, instant))) return false
    return true
  }
}

function explain(text: string, label: string) {
  const more = document.createElement('details')
  more.className = 'explain'
  const summary = el('summary', '', '?')
  summary.setAttribute('aria-label', label)
  more.append(summary, el('p', '', text))
  return more
}

let picture: Picture | null = null
addEventListener('resize', () => picture?.replace())

/* ---------- 場面 ---------- */

/** 1. 残高が足りるとき。呼ばれた関数が終わると、呼んだ行に戻って次の行へ進む */
function sceneNormal(alive: Alive) {
  mission.innerHTML = MISSION.normal
  picture = new Picture(noCatch, 5000)
  const p = picture
  setControls({
    label: '注文ボタンを押す',
    run: async () => {
      setControls()
      say('')
      if (!(await p.play(run(noCatch, 5000).events, alive))) return
      say('呼ばれた関数が終わると、呼んだ行に戻って、その次の行へ進みます。')
      setControls({ label: '残高が足りないときは？', run: () => flow.next() })
    },
  })
}

interface Option {
  label: string
  right: boolean
  why: string
}

/** 2. だれも受け止めないと、例外はいちばん外まで抜けて、画面は変わらない */
function sceneUncaught(alive: Alive) {
  mission.innerHTML = MISSION.uncaught
  picture = new Picture(noCatch, 1200)
  const options: Option[] = [
    { label: '「注文を受け付けました」と出る', right: false, why: '例外が投げられると、その場の続きは動きません。「注文する」も「注文ボタンを押したとき」も、途中で抜けました。' },
    { label: '「注文しています…」のまま', right: true, why: `例外はどの関数でも受け止められず、いちばん外まで抜けました。画面は変わらず、例外は${term('console')}にだけ出ています。` },
    { label: '「お支払いできませんでした」と出る', right: false, why: `そう出す行は、どこにもありません。例外は${term('console')}にだけ出て、画面は「注文しています…」のままです。` },
  ]
  const choose = async (o: Option) => {
    setControls()
    say('')
    const p = new Picture(noCatch, 1200)
    picture = p
    if (!(await p.play(run(noCatch, 1200).events, alive))) return
    say(`${verdict(o.right)}${o.why}`)
    const go = { label: 'try / catch を足す', run: () => flow.next() }
    if (o.right) setControls(go)
    else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go)
  }
  setControls(...options.map((o) => ({ label: o.label, style: 'row', run: () => void choose(o) })))
}

/** 3. 受け止める所を作った。投げられた所で止めて、次に動く行を選ぶ */
async function sceneCaught(alive: Alive) {
  mission.innerHTML = MISSION.caught
  const p = new Picture(catchAtButton, 1200)
  p.quiet = true
  picture = p
  const { before, after } = splitAtThrow(run(catchAtButton, 1200).events)
  await p.play(before, alive, true)
  const RIGHT = '表示("お支払いできませんでした")'
  const why = (text: string) =>
    text === RIGHT
      ? '例外は「払う」と「注文する」を抜けて、<code>try</code> で囲んだ所まで飛び、<code>catch</code> の中が動きました。'
      : text.startsWith('残高')
        ? '<code>throw</code> の行から先は、同じ関数の中でも動きません。'
        : text.startsWith('表示')
          ? '<code>try</code> の中の残りの行も飛ばされ、例外はすぐに <code>catch</code> へ移ります。'
          : '呼んだ「注文する」に戻っても、続きは動きません。例外は「注文する」も抜けていきます。'
  const picks = p.waitingLines()
  const choose = async (id: string) => {
    const text = p.text(id)
    // 選べなくして、選んだ行に印を付ける
    for (const [, row] of picks) $('.pick', row).replaceWith(el('code', 'src', p.text(row.dataset.id!)))
    p.line(id).classList.add('chosen')
    say('')
    if (!(await p.play(after, alive))) return
    p.openAll()
    const right = text === RIGHT
    say(`${verdict(right)}${why(text)}`)
    const go = { label: 'どこで受け止める？', run: () => flow.next() }
    if (right) setControls(go)
    else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go)
  }
  for (const [id, row] of picks) {
    const b = el('button', 'pick')
    b.type = 'button'
    b.append(el('code', 'src', p.text(id)))
    b.setAttribute('aria-label', `次に動く行: ${p.text(id)}`)
    b.onclick = () => void choose(id)
    $('.src', row).replaceWith(b)
  }
}

/** 4. どこで受け止めるか。置いた所によって、お客さんに伝わるかが変わる */
function sceneWhere(alive: Alive) {
  mission.textContent = MISSION.where
  picture = new Picture(noCatch, 1200)
  const tryOf = (program: Program, fn: Fn): Stmt[] => {
    const t = program[fn].find((s) => s.k === 'try')
    return t && t.k === 'try' ? [t, ...t.handler] : []
  }
  const options: (Option & { program: Program; fn: Fn })[] = [
    { label: '「払う(3000)」の1行だけを囲む', right: false, program: catchAroundPay, fn: '注文する', why: '払えていないのに、在庫を減らして確認メールも送りました。1行だけで受け止めたので、「注文する」は失敗に気づかず先へ進みました。' },
    { label: '「注文する」の中を全部囲む', right: false, program: catchInOrder, fn: '注文する', why: '注文は止まりましたが、画面には「注文を受け付けました」と出ました。「注文ボタンを押したとき」は、失敗を知らないまま次の行へ進みました。' },
    { label: '「注文ボタンを押したとき」の中を囲む', right: true, program: catchAtButton, fn: 'ボタン', why: '画面に出せる所で受け止めたので、お客さんに伝えられました。在庫もメールもそのままです。' },
  ]
  const choose = async (o: (typeof options)[number], reveal = false) => {
    setControls()
    say('')
    const p = new Picture(o.program, 1200, tryOf(o.program, o.fn))
    picture = p
    if (!(await p.play(run(o.program, 1200).events, alive))) return
    say(`${reveal ? '答えは、「注文ボタンを押したとき」の中で受け止めることです。' : verdict(o.right)}${o.why}`)
    if (o.right) return setControls({ label: 'まとめ', run: () => flow.next() })
    setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, { label: '答えを見る', run: () => void choose(options[2], true) })
  }
  setControls(...options.map((o) => ({ label: o.label, style: 'row', run: () => void choose(o) })))
}

/** 5. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  stage.hidden = true
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneNormal, sceneUncaught, sceneCaught, sceneWhere, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    stage.hidden = false
    ending.hidden = true
    picture = null
    scrollTo({ top: 0, behavior: scroll() })
  },
})

flow.go(0)
