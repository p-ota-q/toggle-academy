import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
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
    body: '<p>手順に名前を付けて、ひとまとまりにしたものです。定義しておくだけでは動かず、名前のあとに ( ) を付けて呼んだときに、中の手順が動きます。</p><p>同じ関数を、別の値を渡して何度でも呼べます。</p>',
  },
  def: {
    title: '定義',
    body: '<p>関数の名前と中の手順を書いておくことです。<code>function 送料(合計) { … }</code> の部分が、関数「送料」の定義です。</p><p>定義した所をコードが通っても、中の手順は動きません。名前に ( ) を付けて呼んだときに、はじめて動きます。</p>',
  },
  arg: {
    title: '引数(ひきすう)',
    body: '<p>呼ぶときに関数へ渡す値です。<code>送料(4200)</code> の 4200 です。</p><p>関数の中では、( ) に書いた名前の箱(ここでは「合計」)に入って使われます。「合計」は箱の名前で、中身は呼ぶたびに変わります。</p>',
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

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下のコードが上下にずれない(W37) */
const MISSION = {
  written: `買い物の合計から送料を決める手順を、「送料」という名前の${term('fn', '関数')}にしました。このコードを動かすと、どの行が動くでしょうか？`,
  call: '最後の行で、買い物の合計 4200 を渡して関数「送料」を呼びます。1行ずつ進めて、どこが動くか見てみましょう。',
  second: `今度は 6000 を渡して、同じ関数を呼びます。「答え」の${term('box', '箱')}には何が入るでしょうか？`,
  last: `「答え」の${term('box', '箱')}に送料を入れるには、最後にどの1行を足せばよいでしょうか？`,
  unfamiliar: `初めて見るコードです。${term('fn', '関数')}が2つ定義してあります。「もらえる」の箱にはいくつ入るでしょうか？`,
  ending: 'コードの中に関数を見つけたら、こう聞いてみてください。',
}
steadyText(mission, Object.values(MISSION))

/** 動きを減らしているときは、ほとんど待たずに結果の形にする。✓ と矢印と箱が残るので、順番は動きが無くても読める(W31) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 30) : ms, alive)

/** コードと、それを動かすようす。起きることは run.ts が計算し、ここでは見せるだけ */
class Player {
  private program: Stmt[]
  events: Event[] = []
  private lines: ReturnType<typeof run>['lines'] = []
  private jumps: { from: number; to: number; kind: 'go' | 'back' }[] = []
  /** 一度でも呼ばれた関数。札を「まだ動かない」から「実行が終わった」に変える */
  private called = new Set<string>()

  constructor(program: Stmt[], prepared = true) {
    this.program = program
    this.reset(prepared)
  }

  /** 最初の状態に作り直す。prepared のときは、関数を定義し終えたところから始める */
  reset(prepared = true, program = this.program) {
    this.program = program
    const result = run(program)
    this.events = result.events
    this.lines = result.lines
    this.jumps = []
    this.called = new Set()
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
    // 札は本当の仕組みで言う。定義しただけ、呼ばれて実行中、実行が終わった(W39)
    if (state === 'running') this.called.add(name)
    tag.textContent = state === 'running' ? '呼ばれて実行中' : this.called.has(name) ? '実行が終わった' : '定義しただけ。まだ動いていない'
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

  /** 今の行と箱と理由の文が、下に貼りついた操作の裏に隠れないよう、要る分だけ下へ送る(W26、W27)。
   *  行き先はページの上からの位置で決める。なめらかに送っている途中で呼び直しても、送りすぎない */
  keepInView() {
    const items = [...code.querySelectorAll('.now, .box.shown:not(.param)'), ...(voice.textContent?.trim() ? [voice] : [])]
    if (!items.length) return
    const top = Math.min(...items.map((e) => e.getBoundingClientRect().top)) + scrollY
    const bottom = Math.max(...items.map((e) => e.getBoundingClientRect().bottom)) + scrollY
    const view = innerHeight - panel.offsetHeight - 8
    // 下の端が見えるところまで。ただし、いちばん上のもの(今の行)は画面から出さない
    const aim = Math.min(bottom - view, top - 8)
    if (aim > scrollY + 1) scrollTo({ top: aim, behavior: calm ? 'auto' : 'smooth' })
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

const setMission = (key: keyof typeof MISSION) => {
  closeTerms()
  mission.innerHTML = MISSION[key]
}
/** 理由や結果。動いたコードのすぐ下に、要点の1文(多くても2文)だけを出す(W34)。
 *  コードが長い場面では、下に貼りついた操作の裏に隠れることがあるので、隠れた分だけ送る(W27) */
const tell = (text: string) => {
  closeTerms()
  voice.innerHTML = text
  // ボタンが変わると下の操作の高さも変わるので、描く直前に測る
  if (text) requestAnimationFrame(() => (player ? player.keepInView() : revealAbove(voice, panel)))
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

/* 1. 定義しただけ。動かしても、中の手順は動かない */
function written(alive: Alive) {
  player = new Player(onlyWritten, false)
  setMission('written')
  setControls({
    label: 'このコードを動かす',
    run: async () => {
      setControls()
      if (!(await player!.runAll(alive, 600))) return
      tell(`関数は${term('def', '定義')}しただけでは動かないので、中の行は1つも動きませんでした。`)
      setControls({ label: '呼んでみる', run: next })
    },
  })
}

/* 2. 呼ぶ。1行ずつ進めて、行きと帰りを見る */
function call(alive: Alive) {
  const p = (player = new Player(callWith(4200)))
  setMission('call')
  let at = 1 // 0 番目(関数を用意する)は、もう済んでいる
  const why = (e: Event) => {
    if (e.type === 'call') return `呼ぶと 4200 が「合計」の箱に入り、定義しておいた手順が動き始めます。呼ぶときに渡す値を${term('arg', '引数')}と言います。`
    if (e.type === 'test') return `「${e.param}」は ${e.value} なので、${e.atLeast} 以上${e.result ? 'です' : 'ではありません'}。`
    if (e.type === 'return') return `return で、答えの 500 を呼んだ所へ返します。返ってくる答えを${term('ret', '戻り値')}と言います。`
    return ''
  }
  const step = async () => {
    tell('')
    setControls({ label: '1行進める', run: () => {}, disabled: true })
    const e = p.events[at++]
    if (!(await p.play(e, alive))) return
    p.keepInView()
    if (e.type === 'set') {
      if (!(await pause(500, alive))) return
      await p.play(p.events[at++], alive)
      tell('「送料(4200)」と呼んだ所に答えの 500 が戻り、「答え」の箱に入りました。')
      setControls({ label: '金額を変えて呼ぶ', run: next })
      return
    }
    tell(why(e))
    setControls({ label: '1行進める', run: () => void step() })
  }
  setControls({ label: '1行進める', run: () => void step() })
}

/** 答えを選ぶと、そのコードを最後まで動かして、箱に入ったものを見せる。外したら、もう一度選べる */
function quiz(alive: Alive, o: { program: Stmt[]; mission: keyof typeof MISSION; choices: Choice[]; answer: string; nextLabel: string }) {
  const p = (player = new Player(o.program))
  setMission(o.mission)
  let missed = false
  const right = o.choices.find((c) => c.right)!
  const ask = () =>
    setControls(
      ...o.choices.map((c) => ({ label: c.label, style: c.code ? 'code' : '', run: () => void pick(c) })),
      ...(missed ? [{ label: '答えを見る', style: 'quiet', run: () => void reveal() }] : []),
    )
  const play = async (c: Choice) => {
    // 前の答えの ○× は、次の答えを押した瞬間に消す(W13)
    tell('')
    setControls()
    p.reset(true, c.program)
    if (!(await pause(300, alive))) return false
    return p.runAll(alive)
  }
  const done = (lead: string) => {
    tell(lead)
    setControls({ label: o.nextLabel, run: next })
  }
  async function pick(c: Choice) {
    if (!(await play(c))) return
    if (c.right) return done(`${verdict(true)}${c.why}`)
    missed = true
    tell(`${verdict(false)}${c.why}`)
    ask()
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
        mission: 'second',
        choices: secondChoices,
        answer: '答えは 0 でした。',
        nextLabel: '受け取り方を変える',
      }),
    (alive) =>
      quiz(alive, {
        program: blank,
        mission: 'last',
        choices: lastChoices,
        answer: '答えは <code>答え = 送料(4200)</code> でした。',
        nextLabel: '初めて見るコードを読む',
      }),
    (alive) =>
      quiz(alive, {
        program: unfamiliar,
        mission: 'unfamiliar',
        choices: unfamiliarChoices,
        answer: '答えは 42 でした。',
        nextLabel: 'まとめ',
      }),
    /* まとめ */
    () => {
      player = null
      code.replaceChildren()
      code.hidden = true
      setMission('ending')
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
