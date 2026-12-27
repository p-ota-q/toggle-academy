// 絵: 左に値の箱、まん中に画面を描く係(React では部品の関数)、右にスマホの画面。上にコード。
// 何が起きるかは model.ts が決め、ここは出来事を1つずつ見せるだけ。
// 動きを減らしているときは、動かさずに、すぐ結果の形にする(色の変化だけ残す)。待ち時間は長くしない(W31)
import { calm, pace } from '../../shared/dom.ts'
import type { Alive } from '../../shared/scenes.ts'
import { createWorld, type Beat, type Mode, type World } from './model.ts'

export type Role = 'fn' | 'decl' | 'handler' | 'body' | 'view' | 'end'
/** コードのまとまり。まとまりごとにタップして意味を開く(押す場所を 24px 以上にするため、1行ずつにはしない) */
export interface Block {
  lines: [Role, string][]
  /** 開くと出る、このまとまりがしていること(HTML) */
  explain: string
  /** このまとまりの前に置く小さな見出し(Vue の「画面の形」など) */
  before?: string
}
export interface Setup {
  mode: Mode
  initial: number
  /** 変数の名前 */
  name: string
  /** アプリの名前と、押すボタンの名前 */
  app: string
  button: string
  /** React の部品の関数の名前 */
  fn?: string
  /** set の関数の名前 */
  setter?: string
  blocks: Block[]
  /** 問いのあいだは、箱の種類の札を隠す。答えを先に言わないため */
  veiled?: boolean
}

const BOX_TITLE: Record<Mode, string> = { plain: 'ふつうの変数', ref: 'ref の箱', state: 'React が持つ値', local: '関数の中の変数' }
const isReact = (mode: Mode) => mode === 'state' || mode === 'local'
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
type Point = [number, number]
const A: Point = [48, 57]
const B: Point = [168, 57]
const SCREEN: Point = [287, 64]
const THREAD = 'M74 26C90 4 150 4 160 26'

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
/** t を 0 から 1 まで動かす。動きを減らしているときは、すぐに 1 にする */
function tween(ms: number, step: (t: number) => void, alive: Alive) {
  if (calm) {
    step(1)
    return Promise.resolve(alive())
  }
  return new Promise<boolean>((done) => {
    const start = performance.now()
    const frame = (now: number) => {
      if (!alive()) return done(false)
      const t = Math.min(1, (now - start) / (ms * pace))
      step(ease(t))
      if (t < 1) requestAnimationFrame(frame)
      else done(true)
    }
    requestAnimationFrame(frame)
  })
}
/** 止まって見せる間。動きを減らしているときは、ほとんど待たない */
const hold = (ms: number, alive: Alive) =>
  new Promise<boolean>((done) => setTimeout(() => done(alive()), calm ? 30 : ms * pace))
const between = (from: Point, to: Point, t: number): Point => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]

const codeHtml = (setup: Setup) => setup.blocks
  .map((b) => `${b.before ? `<p class="part">${b.before}</p>` : ''}<details class="block"><summary>${b.lines.map(([role, code]) => `<code class="ln" data-role="${role}">${esc(code)}</code>`).join('')}</summary><p>${b.explain}</p></details>`)
  .join('')

export class Stage {
  /** 計算(model.ts)が進める世界。押した瞬間に、結果まで進む */
  world: World = createWorld('plain', 0)
  /** 絵に今出ている状態。出来事を見せるたびに、1つずつ追いつく */
  private shown = { stored: 0, snapshot: 0, screen: null as number | null, draws: 0, tracked: false }
  setup: Setup | null = null
  private lineEls: HTMLElement[] = []

  private readonly svg: SVGSVGElement
  private readonly code: HTMLElement
  private readonly tap: HTMLButtonElement
  constructor(svg: SVGSVGElement, code: HTMLElement, tap: HTMLButtonElement) {
    this.svg = svg
    this.code = code
    this.tap = tap
  }

  private q<T extends Element>(selector: string) {
    const found = this.svg.querySelector<T>(selector)
    if (!found) throw new Error(`見つかりません: ${selector}`)
    return found
  }

  /** コードの場所の高さを、出るコードのうちいちばん高いものに合わせる。コードの行数が変わっても、下の絵が上下にずれない(W37) */
  steadyCode(setups: Setup[]) {
    const measure = () => {
      const width = this.code.getBoundingClientRect().width
      if (!width) return
      const copy = this.code.cloneNode(false) as HTMLElement
      copy.removeAttribute('id')
      copy.setAttribute('aria-hidden', 'true')
      copy.style.cssText = `position: absolute; visibility: hidden; left: -10000px; top: 0; min-height: 0; width: ${width}px`
      document.body.append(copy)
      const tallest = Math.max(...setups.map((setup) => {
        copy.innerHTML = codeHtml(setup)
        return copy.getBoundingClientRect().height
      }))
      copy.remove()
      this.code.style.minHeight = `${Math.ceil(tallest)}px`
    }
    measure()
    addEventListener('resize', measure)
  }

  /** 絵とコードを、始めの状態から作り直す */
  build(setup: Setup) {
    this.setup = setup
    this.unveiled = false
    this.world = createWorld(setup.mode, setup.initial)
    this.shown = { stored: setup.initial, snapshot: setup.initial, screen: null, draws: 0, tracked: false }
    const react = isReact(setup.mode)
    this.code.hidden = false
    this.code.innerHTML = codeHtml(setup)
    this.lineEls = [...this.code.querySelectorAll<HTMLElement>('.ln')]
    const bell = setup.mode === 'ref'
      ? '<g class="bell" aria-hidden="true"><path d="M78 40q0-8 6-8t6 8v4l2 3h-16l2-3z"/><circle cx="84" cy="49" r="1.8"/></g>' : ''
    this.svg.classList.toggle('react', react)
    // 前の場面の線や時計が残らないように、絵の状態を始めに戻す(W03、W07)
    this.svg.classList.remove('tracked', 'waiting', 'ringing', 'calling')
    this.svg.innerHTML = `
      <path class="thread" d="${THREAD}"/>
      <g class="titles">
        <text class="title box-title" x="${A[0]}" y="104">${setup.veiled ? '' : BOX_TITLE[setup.mode]}</text>
        <text class="title" x="${B[0]}" y="104">${react ? `${esc(setup.fn ?? '')}()` : '画面を描く処理'}</text>
        <text class="said" x="117" y="22">読んだ</text>
      </g>
      <g class="box ${setup.mode}" id="box"><rect x="4" y="26" width="88" height="62" rx="10"/>
        <text class="name" x="${A[0]}" y="43">${esc(setup.name)}</text><text class="value" x="${A[0]}" y="77">${setup.initial}</text></g>
      ${bell}
      <g class="card" id="card"><rect x="124" y="26" width="88" height="62" rx="10"/>
        <text class="${react ? 'snap' : 'small'}" x="${B[0]}" y="${react ? 52 : 50}"></text><text class="${react ? 'small' : 'count'}" x="${B[0]}" y="${react ? 75 : 76}"></text></g>
      <g class="call" aria-hidden="true"><path d="M94 57h26"/><path d="M114 51l6 6-6 6"/><text x="107" y="49">呼ぶ</text></g>
      <g class="phone" id="phone"><rect class="body" x="238" y="2" width="98" height="128" rx="14"/>
        <rect class="screen" x="245" y="12" width="84" height="108" rx="4"/>
        <text class="app" x="${SCREEN[0]}" y="32"></text><text class="number" x="${SCREEN[0]}" y="76"></text>
        <rect class="button" x="257" y="88" width="60" height="24" rx="8"/><text class="button-label" x="${SCREEN[0]}" y="105">${esc(setup.button)}</text></g>
      <rect class="ring" x="234" y="-2" width="106" height="136" rx="17"/>
      <rect class="ring-button" x="253" y="84" width="68" height="32" rx="10"/>
      <g class="clock" aria-hidden="true"><circle cx="150" cy="12" r="8"/><path d="M150 7v5l3 2"/><text x="162" y="16"></text></g>
      <g class="chip"><rect x="-17" y="-11" width="34" height="22" rx="6"/><text x="0" y="5"></text></g>
      <g class="ask-card"><rect x="-42" y="-11" width="84" height="22" rx="4"/><text x="0" y="4"></text></g>
      <circle class="pulse" r="5"/>`
    this.svg.setAttribute('aria-label', this.describe())
    this.tap.disabled = true
    this.tap.setAttribute('aria-label', `画面の「${setup.button}」`)
    this.light(null)
    this.showCard()
  }

  /** 読み上げのための、今の絵の説明 */
  private describe() {
    const w = { ...this.shown, mode: this.world.mode }
    const s = this.setup!
    const box = `${s.veiled && !this.unveiled ? '' : BOX_TITLE[w.mode]} ${s.name} は ${w.stored}`
    const screen = w.screen === null ? '画面はまだ開いていない' : `画面には ${w.screen}`
    return `${box.trim()}。${screen}。描いた回数は ${w.draws}回`
  }

  /** 係の札。React では、関数が呼ばれた回数と、その回に受け取った値 */
  private showCard(draws = this.shown.draws) {
    const w = { ...this.shown, mode: this.world.mode }
    const react = isReact(w.mode)
    const [top, bottom] = this.q('#card').querySelectorAll('text')
    if (react) {
      top.textContent = draws && w.mode === 'state' ? `${this.setup!.name}: ${w.snapshot}` : ''
      bottom.textContent = `呼んだ ${draws}回`
    } else {
      top.textContent = '描いた'
      bottom.textContent = `${draws}回`
    }
    this.svg.setAttribute('aria-label', this.describe())
  }

  private showBox(value: number) {
    this.q('#box .value').textContent = String(value)
    this.flash('#box')
    this.svg.setAttribute('aria-label', this.describe())
  }

  private flash(selector: string) {
    const g = this.q(selector)
    g.classList.remove('flash')
    void g.getBoundingClientRect()
    g.classList.add('flash')
    setTimeout(() => g.classList.remove('flash'), 700 * pace)
  }

  private showScreen() {
    const w = this.shown
    const phone = this.q('#phone')
    phone.classList.toggle('open', w.screen !== null)
    this.q('#phone .app').textContent = w.screen === null ? '' : this.setup!.app
    this.q('#phone .number').textContent = w.screen === null ? '' : String(w.screen)
    this.svg.setAttribute('aria-label', this.describe())
  }

  /** 次の操作で動くものを光らせる。phone: アプリ全体(開く)、button: 画面のボタン(押す) */
  light(what: 'phone' | 'button' | null) {
    this.svg.classList.toggle('lit-phone', what === 'phone')
    this.svg.classList.toggle('lit-button', what === 'button')
    this.tap.disabled = what !== 'button'
  }

  /** 箱の種類の札を出す(問いに答えたあと) */
  private unveiled = false
  unveil() {
    this.unveiled = true
    this.q('.box-title').textContent = BOX_TITLE[this.world.mode]
    this.svg.setAttribute('aria-label', this.describe())
  }

  /** 動かさずに、開いたあとの状態にする。場面の始めを作るとき */
  settle(world: Partial<World>) {
    Object.assign(this.world, world)
    const { stored, snapshot, screen, draws, tracked } = this.world
    this.shown = { stored, snapshot, screen, draws, tracked }
    this.q('#box .value').textContent = String(stored)
    this.svg.classList.toggle('tracked', tracked)
    this.showScreen()
    this.showCard()
  }

  /** 何秒たったか、時計で見せる。null で消す */
  clock(seconds: number | null) {
    this.svg.classList.toggle('waiting', seconds !== null)
    this.q('.clock text').textContent = seconds === null ? '' : `${seconds}秒`
  }

  private runLines(role: Role | Role[], on: boolean) {
    const roles = [role].flat()
    this.lineEls.forEach((l) => {
      if (roles.includes(l.dataset.role as Role)) l.classList.toggle('run', on)
    })
  }
  private clearLines() {
    this.lineEls.forEach((l) => l.classList.remove('run'))
  }

  private place(selector: string, [x, y]: Point, text?: string) {
    const g = this.q<SVGGElement>(selector)
    g.setAttribute('transform', `translate(${x} ${y})`)
    g.classList.add('shown')
    if (text !== undefined) g.querySelector('text')!.textContent = text
  }
  private hide(selector: string) {
    this.q(selector).classList.remove('shown')
  }
  private move(selector: string, from: Point, to: Point, ms: number, alive: Alive) {
    return tween(ms, (t) => this.place(selector, between(from, to, t)), alive)
  }

  /** 出来事を1つずつ見せる。途中で場面が変わったら false */
  async play(beats: Beat[], alive: Alive): Promise<boolean> {
    const s = this.setup!
    const w = this.shown
    for (const beat of beats) {
      this.clearLines()
      switch (beat.kind) {
        case 'write':
          this.runLines(['handler', 'body'], true)
          w.stored = beat.value
          this.showBox(beat.value)
          if (!(await hold(380, alive))) return false
          break
        case 'notify': {
          this.svg.classList.add('ringing')
          const path = this.q<SVGPathElement>('.thread')
          const total = path.getTotalLength()
          const ok = await tween(500, (t) => {
            const p = path.getPointAtLength(total * t)
            const dot = this.q('.pulse')
            dot.setAttribute('cx', String(p.x))
            dot.setAttribute('cy', String(p.y))
            dot.classList.add('shown')
          }, alive)
          if (!ok) return false
          this.hide('.pulse')
          this.svg.classList.remove('ringing')
          this.flash('#card')
          if (!(await hold(150, alive))) return false
          break
        }
        case 'request':
          this.runLines(['handler', 'body'], true)
          this.place('.ask-card', B, `${s.setter}(${beat.value})`)
          if (!(await hold(250, alive))) return false
          if (!(await this.move('.ask-card', B, A, 450, alive))) return false
          this.hide('.ask-card')
          break
        case 'store':
          w.stored = beat.value
          this.showBox(beat.value)
          if (!(await hold(300, alive))) return false
          break
        case 'call': {
          // React は、部品の関数を最初の行から呼ぶ
          this.svg.classList.add('calling')
          w.snapshot = beat.snapshot
          for (const l of this.lineEls) {
            l.classList.add('run')
            if (!(await hold(70, alive))) return false
            l.classList.remove('run')
          }
          this.svg.classList.remove('calling')
          this.showCard(w.draws + 1)
          this.flash('#card')
          break
        }
        case 'reset':
          this.runLines('decl', true)
          w.stored = beat.value
          this.showBox(beat.value)
          if (!(await hold(300, alive))) return false
          break
        case 'read':
          this.runLines('view', true)
          if (beat.track && !w.tracked) {
            w.tracked = true
            this.svg.classList.add('tracked')
          }
          this.place('.chip', A, String(beat.value))
          if (!(await this.move('.chip', A, B, 330, alive))) return false
          break
        case 'paint':
          this.runLines('view', true)
          if (!(await this.move('.chip', B, SCREEN, 330, alive))) return false
          this.hide('.chip')
          w.screen = beat.value
          w.draws = beat.draws
          this.showScreen()
          this.showCard()
          this.flash('#phone')
          if (!(await hold(200, alive))) return false
          break
      }
    }
    this.clearLines()
    return alive()
  }
}
