import { $, calm } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { blank, callWith, lastChoices, onlyWritten, secondChoices, unfamiliar, unfamiliarChoices, type Choice } from './programs.ts'
import { run, valueText, type Event, type Stmt } from './run.ts'

const mission = $('#mission')
const code = $('#code')
const voice = $('#voice')
const controls = $('#controls')
const ending = $('#ending')
const panel = $('.panel')

addTerms({
  fn: {
    title: '関数',
    body: '<p>手順に名前を付けて、しまっておくものです。名前のあとに ( ) を付けて呼ぶと、しまってあった手順が動きます。</p><p>同じ手順を、何度でも、別の値を渡して呼べます。</p>',
  },
  arg: {
    title: '引数(ひきすう)',
    body: '<p>呼ぶときに、関数へ渡す値です。<code>送料(4200)</code> の 4200 です。</p><p>関数の中では、( ) に書いた名前の箱(ここでは「合計」)に入って使われます。「合計」は箱の名前で、中身は呼ぶたびに変わります。</p>',
  },
  ret: {
    title: '戻り値(もどりち)',
    body: '<p>関数が <code>return</code> で返す答えです。呼んだ所へ戻ってきます。</p><p>受け取る先を書かないと、答えは使われないまま捨てられます。エラーにはなりません。</p>',
  },
  box: {
    title: '箱(変数)',
    body: '<p>値を入れておく、名前の付いた場所です。<code>let 答え</code> で空の箱を作り、<code>答え = …</code> で中身を入れます。</p>',
  },
})

/** 動きを減らしているときは、ほとんど待たずに結果の形にする。✓ と矢印と箱が残るので、順番は動きが無くても読める(W31) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 30) : ms, alive)

/** コードと、それを動かすようす。起きることは run.ts が計算し、ここでは見せるだけ */
class Player {
  private program: Stmt[]
  events: Event[] = []
  private lines: ReturnType<typeof run>['lines'] = []
  private jumps: { from: number; to: number; kind: 'go' | 'back' }[] = []

  constructor(program: Stmt[], prepared = true) {
    this.program = program
    this.reset(prepared)
  }

  /** 最初の状態に作り直す。prepared のときは、関数をしまったところから始める */
  reset(prepared = true, program = this.program) {
    this.program = program
    const result = run(program)
    this.events = result.events
    this.lines = result.lines
    this.jumps = []
    let html = '<div class="edge" data-edge="start">はじめ</div>'
    for (let i = 0; i < this.lines.length; i++) {
      const line = this.lines[i]
      if (line.head) {
        const end = this.lines.findIndex((l, k) => k > i && l.inside !== line.head)
        html += `<div class="block" data-fn="${line.head}"><span class="state" hidden></span>`
        for (let k = i; k <= end; k++) html += this.lineHtml(k)
        html += '</div>'
        i = end
      } else html += this.lineHtml(i)
    }
    html += '<div class="edge" data-edge="end">おわり</div><svg class="jumps" aria-hidden="true"></svg>'
    code.innerHTML = html
    code.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => this.drawJumps()))
    if (prepared) this.show(this.events[0])
  }

  private lineHtml(i: number) {
    const line = this.lines[i]
    const box = line.box
      ? `<span class="box${line.box.param ? ' param' : ''}"><small>${line.box.name}</small><b></b></span>`
      : ''
    const text = line.slot ? '<span class="hole">ここに1行</span>' : line.html
    const row = `<span class="mark" aria-hidden="true"></span><code>${text}</code>${box}`
    if (!line.explain) return `<div class="line${line.slot ? ' slot' : ''}" data-line="${i}"><div class="row">${row}</div></div>`
    return `<details class="line" data-line="${i}"><summary class="row">${row}<span class="q" aria-hidden="true">?</span><span class="visually-hidden">(この行の意味)</span></summary><p class="explain">${line.explain}</p></details>`
  }

  private line = (i: number) => $(`[data-line="${i}"]`, code)
  private row = (i: number) => $('.row', this.line(i))
  private boxOf = (i: number) => $('.box', this.line(i))
  private block = (name: string) => $(`.block[data-fn="${name}"]`, code)
  private letLine = (name: string) => this.lines.findIndex((l) => l.box?.name === name && !l.box.param)

  private setNow(target: Element) {
    code.querySelectorAll('.now').forEach((e) => e.classList.remove('now'))
    target.classList.add('now')
  }
  private ran(i: number) {
    this.line(i).classList.add('ran')
  }
  private fill(box: HTMLElement, text: string) {
    box.classList.add('shown')
    $('b', box).textContent = text
  }
  private setState(name: string, state: 'stored' | 'running') {
    const block = this.block(name)
    block.classList.toggle('stored', state === 'stored')
    block.classList.toggle('running', state === 'running')
    const tag = $('.state', block)
    tag.hidden = false
    tag.textContent = state === 'stored' ? `「${name}」しまってある` : `「${name}」動いている`
  }

  /** 動きのない変化。動きを減らしているときも、これだけで原因と結果が分かるようにする */
  private show(e: Event) {
    switch (e.type) {
      case 'prepare':
        this.setNow($('[data-edge="start"]', code))
        e.defs.forEach((name) => this.setState(name, 'stored'))
        break
      case 'let':
        this.setNow(this.row(e.line))
        this.ran(e.line)
        this.fill(this.boxOf(e.line), '空')
        break
      case 'test': {
        this.setNow(this.row(e.line))
        this.ran(e.line)
        const pill = document.createElement('span')
        pill.className = `pill ${e.result ? 'yes' : 'no'}`
        pill.textContent = `${e.value} → ${e.result ? 'はい' : 'いいえ'}`
        $('code', this.row(e.line)).append(pill)
        break
      }
      case 'drop': {
        const val = $('.val', this.line(e.line))
        val.classList.add('dropped')
        const lost = document.createElement('span')
        lost.className = 'lost'
        lost.textContent = '捨てられた'
        val.after(lost)
        break
      }
      case 'end':
        this.setNow($('[data-edge="end"]', code))
        break
    }
  }

  /** 1つの出来事を見せる。動きを減らしているときは、値が飛ぶ動きを省いて、すぐ結果の形にする */
  async play(e: Event, alive: Alive): Promise<boolean> {
    switch (e.type) {
      case 'call': {
        const call = $('.call', this.line(e.line))
        this.setNow(this.row(e.line))
        this.ran(e.line)
        call.classList.add('calling')
        if (!(await pause(350, alive))) return false
        this.setState(e.name, 'running')
        this.jumps = [{ from: e.line, to: e.head, kind: 'go' }]
        this.drawJumps()
        const param = this.boxOf(e.head)
        if (!(await this.fly($('.arg', call), param, String(e.arg), alive))) return false
        this.fill(param, String(e.arg))
        this.setNow(this.row(e.head))
        return true
      }
      case 'return': {
        const text = valueText(e.value)
        this.setNow(this.row(e.line))
        this.ran(e.line)
        if (!(await pause(250, alive))) return false
        this.jumps = [{ from: e.line, to: e.to, kind: 'back' }]
        this.drawJumps()
        const call = $('.call', this.line(e.to))
        if (!(await this.fly($('code', this.row(e.line)), call, text, alive))) return false
        call.classList.remove('calling')
        call.innerHTML = `<span class="val">${text}</span>`
        const head = this.lines.findIndex((l) => l.head === e.name)
        // 引数の箱は、呼ばれているあいだだけのもの。終わったら空に戻る
        const param = $('.box', this.line(head))
        param.classList.remove('shown')
        $('b', param).textContent = ''
        this.setState(e.name, 'stored')
        this.setNow(this.row(e.to))
        return true
      }
      case 'set': {
        const box = this.boxOf(this.letLine(e.name))
        const text = valueText(e.value)
        let from: HTMLElement = $('code', this.row(e.line))
        if (e.from === 'call') from = $('.val', this.line(e.line))
        if (e.value && typeof e.value === 'object') {
          const name = $('.name', this.block(e.value.fn))
          name.classList.add('picked')
          from = name
        }
        this.setNow(this.row(e.line))
        this.ran(e.line)
        if (!(await this.fly(from, box, text, alive))) return false
        this.fill(box, text)
        box.classList.toggle('procedure', typeof e.value === 'object')
        return true
      }
      default:
        this.show(e)
        return true
    }
  }

  /** 今の行と箱が、下の操作欄に隠れないよう、要る分だけスクロールする(W26、W27) */
  keepInView() {
    const items = [...code.querySelectorAll('.now, .box.shown:not(.param)')]
    if (!items.length) return
    const top = Math.min(...items.map((e) => e.getBoundingClientRect().top))
    const bottom = Math.max(...items.map((e) => e.getBoundingClientRect().bottom))
    const limit = panel.getBoundingClientRect().top - 8
    if (bottom > limit) scrollBy({ top: Math.min(bottom - limit, Math.max(0, top - 8)), behavior: calm ? 'auto' : 'smooth' })
  }

  async runAll(alive: Alive, pace = 420) {
    for (const e of this.events) {
      if (!(await this.play(e, alive))) return false
      this.keepInView()
      if (e.type !== 'end' && !(await pause(pace, alive))) return false
    }
    return true
  }

  /** 値が、出た場所から入る場所へ移る。動きを減らしているときは飛ばない */
  private async fly(from: Element, to: Element, text: string, alive: Alive) {
    if (calm) return alive()
    const base = code.getBoundingClientRect()
    const a = from.getBoundingClientRect()
    const b = to.getBoundingClientRect()
    const chip = document.createElement('span')
    chip.className = 'chip'
    chip.setAttribute('aria-hidden', 'true')
    chip.textContent = text
    chip.style.left = `${a.left - base.left}px`
    chip.style.top = `${a.top - base.top + (a.height - 26) / 2}px`
    code.append(chip)
    chip.getBoundingClientRect()
    chip.style.transform = `translate(${b.left - a.left + (b.width - chip.offsetWidth) / 2}px, ${b.top - a.top + (b.height - a.height) / 2}px)`
    const ok = await sleep(600, alive)
    chip.remove()
    return ok
  }

  /** 行きと帰りの矢印。コードの左のすき間に引く */
  drawJumps() {
    const svg = code.querySelector('.jumps')
    if (!svg || !code.isConnected) return
    const base = code.getBoundingClientRect()
    svg.innerHTML =
      '<defs><marker id="head-go" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="var(--go)"/></marker>' +
      '<marker id="head-back" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="var(--back)"/></marker></defs>' +
      this.jumps
        .map(({ from, to, kind }) => {
          const y = (i: number) => {
            const r = this.row(i).getBoundingClientRect()
            return Math.round(r.top - base.top + r.height / 2)
          }
          return `<path class="${kind}" pathLength="1" marker-end="url(#head-${kind})" d="M20 ${y(from)}H7V${y(to)}H18"/>`
        })
        .join('')
  }
}

let player: Player | null = null
addEventListener('resize', () => player?.drawJumps())

const say = (m: string, v = '') => {
  closeTerms()
  mission.innerHTML = m
  voice.innerHTML = v
}

interface Action { label: string; run(): void; style?: string; disabled?: boolean }
function setControls(...actions: Action[]) {
  controls.replaceChildren(
    ...actions.map(({ label, run, style = '', disabled = false }) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.className = style
      button.disabled = disabled
      button.onclick = run
      return button
    }),
  )
}

/* 1. 書いただけ。動かしても、中の手順は動かない */
function written(alive: Alive) {
  player = new Player(onlyWritten, false)
  say(`合計の金額から送料を決める手順を、${term('fn', '関数')}にしました。名前は「送料」です。動かして、どの行が動くか見てみましょう。`)
  setControls({
    label: 'このコードを動かす',
    run: async () => {
      setControls()
      if (!(await player!.runAll(alive, 600))) return
      say(`書いただけでは、中の手順は動きません。${term('fn', '関数')}は、手順に名前を付けて、しまっておくものです。`)
      setControls({ label: '呼んでみる', run: next })
    },
  })
}

/* 2. 呼ぶ。1行ずつ進めて、行きと帰りを見る */
function call(alive: Alive) {
  const p = (player = new Player(callWith(4200)))
  say(`最後の行で、${term('fn', '関数')}「送料」に、買い物の合計 4200 を渡して呼びます。1行ずつ進めて、どこが動くか見ます。`)
  let at = 1 // 0 番目(関数をしまう)は、もう済んでいる
  const tell = (e: Event) => {
    if (e.type === 'call') return `呼ぶと、4200 が「合計」の箱に入り、しまってあった手順が動き始めます。呼ぶときに渡す値を、${term('arg', '引数')}と言います。`
    if (e.type === 'test') return `「${e.param}」は ${e.value}。${e.atLeast} 以上${e.result ? 'です' : 'ではありません'}。`
    if (e.type === 'return') return `return で、答えの 500 を、呼んだ所へ返します。返ってくる答えを、${term('ret', '戻り値')}と言います。`
    return ''
  }
  const step = async () => {
    voice.innerHTML = ''
    setControls({ label: '1行進める', run: () => {}, disabled: true })
    const e = p.events[at++]
    if (!(await p.play(e, alive))) return
    p.keepInView()
    if (e.type === 'set') {
      if (!(await pause(500, alive))) return
      await p.play(p.events[at++], alive)
      p.keepInView()
      say('「送料(4200)」と呼んだ所に、答えの 500 が戻ってきて、「答え」の箱に入りました。')
      setControls({ label: '金額を変えて呼ぶ', run: next })
      return
    }
    voice.innerHTML = tell(e)
    setControls({ label: '1行進める', run: () => void step() })
    p.keepInView()
  }
  setControls({ label: '1行進める', run: () => void step() })
}

/** 答えを選ぶと、そのコードを最後まで動かして、箱に入ったものを見せる。外したら、もう一度選べる */
function quiz(alive: Alive, o: { program: Stmt[]; mission: string; choices: Choice[]; answer: string; nextLabel: string }) {
  const p = (player = new Player(o.program))
  say(o.mission)
  let missed = false
  const right = o.choices.find((c) => c.right)!
  const ask = () =>
    setControls(
      ...o.choices.map((c) => ({ label: c.label, style: c.code ? 'code' : '', run: () => void pick(c) })),
      ...(missed ? [{ label: '答えを見る', style: 'quiet', run: () => void reveal() }] : []),
    )
  const play = async (c: Choice) => {
    // 前の答えの ○× は、次の答えを押した瞬間に消す(W13)
    voice.innerHTML = ''
    setControls()
    p.reset(true, c.program)
    if (!(await pause(300, alive))) return false
    return p.runAll(alive)
  }
  const done = (lead: string) => {
    voice.innerHTML = lead
    setControls({ label: o.nextLabel, run: next })
    p.keepInView()
  }
  async function pick(c: Choice) {
    if (!(await play(c))) return
    if (c.right) return done(`${verdict(true)}${c.why}`)
    missed = true
    voice.innerHTML = `${verdict(false)}${c.why}`
    ask()
    p.keepInView()
  }
  async function reveal() {
    if (!(await play(right))) return
    done(`${o.answer}${right.why}`)
  }
  ask()
}

const flow = createScenes(
  [
    written,
    call,
    (alive) =>
      quiz(alive, {
        program: secondChoices[0].program,
        mission: `同じ手順を、今度は 6000 を渡して呼びます。「答え」の${term('box', '箱')}には、何が入りますか？`,
        choices: secondChoices,
        answer: '答えは 0 でした。',
        nextLabel: '受け取り方を変える',
      }),
    (alive) =>
      quiz(alive, {
        program: blank,
        mission: `「答え」の${term('box', '箱')}に、送料を入れたい。最後に足す1行は、どれですか？`,
        choices: lastChoices,
        answer: '答えは「答え = 送料(4200)」でした。',
        nextLabel: '初めて見るコードを読む',
      }),
    (alive) =>
      quiz(alive, {
        program: unfamiliar,
        mission: `初めて見るコードです。${term('fn', '関数')}が2つあります。「もらえる」の箱には、いくつ入りますか？`,
        choices: unfamiliarChoices,
        answer: '答えは 42 でした。',
        nextLabel: 'まとめ',
      }),
    /* まとめ */
    () => {
      player = null
      code.replaceChildren()
      code.hidden = true
      say('関数を見つけたら、こう聞いてみてください。')
      ending.hidden = false
      controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
    },
  ],
  {
    onEnter: () => {
      closeTerms()
      voice.textContent = ''
      controls.replaceChildren()
      ending.hidden = true
      code.hidden = false
      scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    },
  },
)
const next = () => flow.next()

flow.go(0)
