import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  COUNTS, EDGE_TESTS, FIXES, HIDDEN, TEST_SETS, WRITTEN, ZOOM,
  at, codeFee, codeOrder, compare, ruleFee, ruleOrder, runs, unit, yen,
  type Answer, type Cond, type Fix, type View,
} from './sim.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const stageEl = $('#stage')
const vars = $('#vars')
const code = $('#code')
const cover = $('#cover')
const ruleText = $('#rule')
const legend = $('#legend')
const ticks = $('#ticks')
const unitName = $('#unit')
const over = $('#over')
const ending = $('#ending')

/** 1行を見せる長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 120 : 620)

addTerms({
  run: {
    title: '実行',
    body: '<p>コンピューターが、書かれた命令を上の行から順に行うことです。</p>',
  },
  if: {
    title: 'if',
    body: '<p><code>( )</code> の中の答えが「はい」(<code>true</code>)のときだけ、<code>{ }</code> の中を実行します。「いいえ」(<code>false</code>)なら、<code>{ }</code> の中を飛ばして先へ進みます。</p>',
  },
  variable: {
    title: '変数',
    body: '<p>値を入れておく、名前の付いた箱です。<code>total</code> には買い物の合計、<code>shipping</code> には送料が入ります。</p>',
  },
  ijou: {
    title: '以上',
    body: '<p>「5,000円以上」は、5,000円ちょうどを含みます。5,000円の人も無料です。</p><p>「5,000円を超える」「5,000円より大きい」は、5,000円ちょうどを含みません。言葉は似ていますが、境目の人の扱いが変わります。</p>',
  },
  made: {
    title: 'まで',
    body: '<p>「10個まで」は、10個ちょうどを含みます。10個の注文は受け付け、11個からは断ります。</p>',
  },
  gt: {
    title: '>(より大きい)',
    body: '<p>左と右の数を比べて、左が右より大きいときは「はい」(<code>true</code>)、そうでないときは「いいえ」(<code>false</code>)と答えます。</p><p>このような比べる印を、比較演算子といいます。</p>',
  },
  cmp: {
    title: '比較演算子',
    body: '<p>2つの値を比べて、「はい」(<code>true</code>)か「いいえ」(<code>false</code>)を答える印です。</p><ul><li><code>a &gt; b</code>: a が b より大きい</li><li><code>a &gt;= b</code>: a が b より大きいか、等しい</li><li><code>a &lt; b</code>: a が b より小さい</li><li><code>a &lt;= b</code>: a が b より小さいか、等しい</li></ul><p>等しいときに「はい」になるのは、<code>=</code> の付いた2つだけです。</p>',
  },
  boundary: {
    title: '境界値',
    body: '<p>決まりの答えが切りかわる境目にある値です。ここでは 5,000円です。境目ちょうどと、その両どなり(4,999円と5,001円)は、間違いが見つかりやすい値です。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下のコードと数直線が動かない(W37) */
const MISSION = {
  try: `送料の決まりを、${term('if')} を使ってコードにしました。4,000円と6,000円の買い物で${term('run')}して、決まりどおりか確かめましょう。`,
  edge: `今度は決まりの境目、ちょうど5,000円で実行します。2行目の ${term('gt', '<code>5000 &gt; 5000</code>')} は「はい」と「いいえ」のどちらでしょうか？`,
  zoom: 'コードを全部の金額で実行して、決まりと並べました。4,000円と6,000円の2回では、なぜ気づけなかったのでしょうか？',
  fix: `2行目の${term('cmp')}と数を直して「5,000円以上」にします。どれが正しいか、境目とその両どなりの金額で試します。`,
  hidden: '別の決まりで書いたコードです。中は見えません。決まりどおりかを3回だけ試せるなら、どの個数で試しますか？',
  ending: '数の決まりを見たら、こう聞いてみてください。',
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
/** 答えの理由や結果を、変わった数直線のすぐ下に要点だけ出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- 数直線 ---------- */

type Kind = 'yes' | 'no'
interface Piece {
  from: number
  to: number
  kind: Kind
  bad: boolean
}

/** 決まりかコードの答えを、数直線の上の帯として描く1本 */
class Lane {
  el: HTMLElement
  private pieces = new Map<string, { node: HTMLElement; p: Piece }>()
  private chips: { node: HTMLElement; v: number }[] = []
  private cells: HTMLElement
  private label: ((v: number) => string) | null = null
  constructor(el: HTMLElement) {
    this.el = el
    el.replaceChildren()
    el.classList.add('unknown')
    this.cells = document.createElement('div')
    this.cells.className = 'cells'
    el.append(this.cells)
  }
  /** 色の帯を置く。同じ key なら置きかえる */
  put(key: string, p: Piece) {
    let item = this.pieces.get(key)
    if (!item) {
      const node = document.createElement('i')
      this.el.insertBefore(node, this.cells)
      item = { node, p }
      this.pieces.set(key, item)
    }
    item.p = p
    item.node.className = `seg ${p.kind}${p.bad ? ' bad' : ''}`
  }
  /** 全部の値の答えで、帯を埋める */
  fill(from: number, to: number, kindOf: (v: number) => Kind, badAt: (v: number) => boolean = () => false) {
    const all = runs(from, to, (v) => `${kindOf(v)}${badAt(v) ? ' bad' : ''}`)
    all.forEach((r, i) => this.put(`run${i}`, { from: r.from, to: r.to, kind: r.value.split(' ')[0] as Kind, bad: r.value.endsWith(' bad') }))
    this.el.classList.remove('unknown')
  }
  /** 試した1つの値の答えを、札として置く(拡大していない数直線で使う) */
  chip(v: number, kind: Kind, text: string, bad: boolean) {
    const node = document.createElement('b')
    node.className = `chip ${kind}${bad ? ' bad' : ''}`
    node.innerHTML = `${text}${bad ? '<span class="x" aria-hidden="true">×</span>' : ''}`
    this.el.append(node)
    this.chips.push({ node, v })
  }
  /** マスに区切った数直線で、マスの中に答えの文字を出す */
  labels(f: ((v: number) => string) | null) {
    this.label = f
  }
  layout(view: View) {
    const u = unit(view)
    for (const { node, p } of this.pieces.values()) {
      node.style.left = `${at(view, p.from)}%`
      node.style.width = `${(p.to + 1 - p.from) * u}%`
    }
    for (const { node, v } of this.chips) node.style.left = `${at(view, v + 0.5)}%`
    this.cells.replaceChildren()
    if (!view.cells) return
    const wide = (this.el.getBoundingClientRect().width * u) / 100 >= 30
    for (let v = view.from; v <= view.to; v++) {
      const c = document.createElement('span')
      c.style.left = `${at(view, v)}%`
      c.style.width = `${u}%`
      c.textContent = wide ? (this.label?.(v) ?? '') : ''
      this.cells.append(c)
    }
  }
}

/** 決まりの帯、コードの帯、目盛り、拡大する範囲をまとめて持つ */
let current: Ruler | null = null
addEventListener('resize', () => current?.layout())
class Ruler {
  view: View
  rule: Lane
  code: Lane
  private lens: HTMLElement | null = null
  private col: HTMLElement | null = null
  /** 試した値。目盛りの数字に印を付ける */
  private tried = new Set<number>()
  constructor(view: View) {
    this.view = view
    this.rule = new Lane($('#lane-rule'))
    this.code = new Lane($('#lane-code'))
    over.replaceChildren()
    current = this
    this.layout()
  }
  setView(view: View) {
    this.view = view
    this.layout()
  }
  layout() {
    const view = this.view
    this.rule.layout(view)
    this.code.layout(view)
    ticks.replaceChildren(
      ...view.ticks.map((v) => {
        const s = document.createElement('span')
        const x = at(view, v + 0.5)
        s.textContent = view.from >= 100 ? yen(v) : String(v)
        s.style.left = `${x}%`
        // はしの数字は、数直線の外にはみ出さないように寄せる
        s.className = `${x < 3 ? 'start' : x > 97 ? 'end' : ''}${this.tried.has(v) ? ' tried' : ''}`
        return s
      }),
    )
    ticks.classList.toggle('dense', view.ticks.length >= 7)
    if (this.col) this.place(this.col, Number(this.col.dataset.v), Number(this.col.dataset.v))
    if (this.lens) this.place(this.lens, Number(this.lens.dataset.from), Number(this.lens.dataset.to))
  }
  private place(node: HTMLElement, from: number, to: number) {
    node.style.left = `${at(this.view, from)}%`
    node.style.width = `${(to + 1 - from) * unit(this.view)}%`
  }
  /** 今試している値の列を光らせる。null で消す。試した値は、目盛りの数字に印を残す */
  point(v: number | null) {
    this.col?.remove()
    this.col = null
    if (v === null) return
    this.mark(v)
    this.col = document.createElement('i')
    this.col.className = 'col'
    this.col.dataset.v = String(v)
    over.append(this.col)
    this.place(this.col, v, v)
  }
  /** 試した値として、目盛りの数字に印を付ける */
  mark(v: number) {
    this.tried.add(v)
    this.layout()
  }
  /** 次に「拡大する」で大きく見せる範囲を囲む。null で消す */
  zoomTo(next: View | null) {
    this.lens?.remove()
    this.lens = null
    if (!next) return
    this.lens = document.createElement('i')
    this.lens.className = 'lens'
    this.lens.dataset.from = String(next.from)
    this.lens.dataset.to = String(next.to)
    over.append(this.lens)
    this.place(this.lens, next.from, next.to)
  }
}

/* ---------- 送料のコードと、注文のコード ---------- */

type Prog = 'fee' | 'order'
const kindFee = (fee: number): Kind => (fee === 0 ? 'yes' : 'no')
const kindOrder = (a: Answer): Kind => (a === '受付' ? 'yes' : 'no')
const feeText = (fee: number) => (fee === 0 ? '無料' : `${fee}円`)
const opHtml = (op: string) => op.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

interface CodeView {
  cond: Cond
  /** 2行目の total(count) を、試している値に置きかえて見せる */
  sub?: number
  /** 2行目の比べ方を、まだ選んでいない */
  slot?: boolean
  /** 2行目の比べ方を光らせる。changed は直したところ、why は原因 */
  mark?: 'changed' | 'why'
}
function codeLines(prog: Prog, s: CodeView) {
  const name = prog === 'fee' ? 'total' : 'count'
  const left = s.sub === undefined ? name : `<mark class="sub">${s.sub}</mark>`
  const cond = s.slot
    ? '<span class="slot">？<span class="visually-hidden">(ここを直す)</span></span>'
    : `<span class="cond${s.mark ? ` ${s.mark}` : ''}">${opHtml(s.cond.op)} ${s.cond.n}</span>`
  return prog === 'fee'
    ? ['<span class="kw">let</span> shipping = 500', `<span class="kw">if</span> (${left} ${cond}) {`, '  shipping = 0', '}']
    : ['<span class="kw">let</span> result = <span class="str">"受付"</span>', `<span class="kw">if</span> (${left} ${cond}) {`, '  result = <span class="str">"お断り"</span>', '}']
}
/** 行ごとの「?」で開く、その行の意味(W15) */
function explains(prog: Prog, s: CodeView) {
  const how = s.slot
    ? 'どう比べるかを、下のボタンで選びます。'
    : `${s.cond.op === '>' ? `${s.cond.n} より大きい` : `${s.cond.n} 以上(${s.cond.n} より大きいか、等しい)`}かを比べます。`
  return prog === 'fee'
    ? [
        '送料の変数 shipping を作って、まず 500 を入れます。',
        `合計 total が ${how}「はい」のときだけ、3行目へ進みます。`,
        'shipping を 0 にします。送料が無料になります。',
        'if の { } の終わりです。',
      ]
    : [
        '結果の変数 result を作って、まず「受付」を入れます。',
        `個数 count が ${how}「はい」のときだけ、3行目へ進みます。`,
        'result を「お断り」にします。',
        'if の { } の終わりです。',
      ]
}
function drawCode(prog: Prog, s: CodeView) {
  const notes = explains(prog, s)
  code.innerHTML = codeLines(prog, s)
    .map(
      (html, i) =>
        `<li class="line"><code class="src">${html}</code><span class="note"></span>` +
        `<details class="explain"><summary aria-label="${i + 1}行目の意味">?</summary><p>${notes[i]}</p></details></li>`,
    )
    .join('')
}
const lineAt = (i: number) => code.querySelectorAll<HTMLElement>('.line')[i]
function lineState(i: number, state: 'now' | 'done' | 'skipped', note = '') {
  const l = lineAt(i)
  l.classList.remove('now', 'done', 'skipped', 'yes', 'no')
  l.classList.add(state)
  $('.note', l).textContent = note
}
/** 2行目だけを書きかえる(試している値を入れる) */
function redrawLine2(prog: Prog, s: CodeView) {
  $('.src', lineAt(1)).innerHTML = codeLines(prog, s)[1]
}

/** 変数の箱。プログラムに入る値と、出る値 */
function drawVars(prog: Prog) {
  const names = prog === 'fee' ? [['total', '合計'], ['shipping', '送料']] : [['count', '個数'], ['result', '結果']]
  vars.innerHTML =
    `<span class="vars-title ta-term-host">${term('variable')}</span>` +
    names.map(([n, label]) => `<span class="var" data-name="${n}"><small>${label}</small><code>${n}</code><b>―</b></span>`).join('')
}
function setVar(name: string, value: string) {
  const box = vars.querySelector<HTMLElement>(`[data-name="${name}"]`)
  if (!box) return
  $('b', box).textContent = value
  box.classList.remove('write')
  void box.offsetWidth
  box.classList.add('write')
}

/** 1つの値でコードを実行して見せる。場面を離れたら null */
async function runFee(cond: Cond, v: number, alive: Alive, mark?: CodeView['mark']): Promise<number | null> {
  drawCode('fee', { cond, mark })
  setVar('total', String(v))
  lineState(0, 'now')
  setVar('shipping', '500')
  if (!(await sleep(beat(), alive))) return null
  lineState(0, 'done')
  const yes = compare(v, cond)
  redrawLine2('fee', { cond, sub: v, mark })
  lineState(1, 'now', yes ? 'はい' : 'いいえ')
  lineAt(1).classList.add(yes ? 'yes' : 'no')
  if (!(await sleep(beat(), alive))) return null
  lineState(1, 'done', yes ? 'はい' : 'いいえ')
  lineAt(1).classList.add(yes ? 'yes' : 'no')
  if (yes) {
    lineState(2, 'now')
    setVar('shipping', '0')
    if (!(await sleep(beat(), alive))) return null
    lineState(2, 'done')
  } else lineState(2, 'skipped', '飛ばした')
  lineState(3, 'done')
  return codeFee(v, cond)
}
async function runOrder(v: number, alive: Alive, open: boolean): Promise<Answer | null> {
  drawCode('order', { cond: HIDDEN, mark: open ? 'why' : undefined })
  setVar('count', String(v))
  lineState(0, 'now')
  setVar('result', '受付')
  if (!(await sleep(beat(), alive))) return null
  lineState(0, 'done')
  const yes = compare(v, HIDDEN)
  redrawLine2('order', { cond: HIDDEN, sub: v, mark: open ? 'why' : undefined })
  lineState(1, 'done', yes ? 'はい' : 'いいえ')
  lineAt(1).classList.add(yes ? 'yes' : 'no')
  if (yes) setVar('result', 'お断り')
  else lineState(2, 'skipped', '飛ばした')
  lineState(3, 'done')
  if (!(await sleep(beat(), alive))) return null
  return codeOrder(v)
}

/* ---------- 場面の土台 ---------- */

const FEE_RULE = `<span class="tag">決まり</span>5,000円${term('ijou')}で送料無料`
const FEE_LEGEND = '<i class="sw no"></i>送料 500円 <i class="sw yes"></i>無料'
const ORDER_RULE = `<span class="tag">決まり</span>1回の注文は10個${term('made')}`
const ORDER_LEGEND = '<i class="sw no"></i>お断り <i class="sw yes"></i>受付'

/** 送料の決まりの帯。全部の金額で、決まりどおりに塗る */
function feeStage(view: View) {
  stageEl.hidden = false
  ruleText.innerHTML = FEE_RULE
  legend.innerHTML = FEE_LEGEND
  unitName.textContent = '円'
  drawVars('fee')
  const r = new Ruler(view)
  r.rule.fill(2000, 8000, (v) => kindFee(ruleFee(v)))
  r.rule.labels((v) => feeText(ruleFee(v)))
  r.rule.el.setAttribute('aria-label', '決まり: 4,999円までは送料 500円、5,000円からは無料')
  r.code.el.setAttribute('aria-label', 'コードの答え: まだ試していません')
  r.layout()
  return r
}
/** 試した値の答えを、拡大していない数直線に札で置く */
function pinFee(r: Ruler, v: number, fee: number) {
  const expect = ruleFee(v)
  r.mark(v)
  r.rule.chip(v, kindFee(expect), feeText(expect), false)
  r.code.chip(v, kindFee(fee), feeText(fee), fee !== expect)
  r.layout()
}
function describeCode(r: Ruler, tried: Map<number, string>, suffix = '円') {
  r.code.el.setAttribute('aria-label', `コードの答え: ${[...tried].map(([v, t]) => `${yen(v)}${suffix}は${t}`).join('、') || 'まだ試していません'}`)
}

/* ---------- 場面 ---------- */

/** 1. ふだんの金額で試すと、決まりどおりに見える */
function sceneTry(alive: Alive) {
  const r = feeStage(ZOOM[0])
  drawCode('fee', { cond: WRITTEN })
  mission.innerHTML = MISSION.try
  const tried = new Map<number, string>()
  let busy = false
  const buttons = () =>
    setControls(
      { label: '4,000円で実行', run: () => void tryIt(4000) },
      { label: '6,000円で実行', run: () => void tryIt(6000) },
      ...(tried.size === 2 ? [{ label: 'ちょうど5,000円だと？', run: () => flow.next(), style: 'wide' }] : []),
    )
  async function tryIt(v: number) {
    if (busy || tried.has(v)) return
    busy = true
    say('')
    setControls()
    r.point(v)
    const fee = await runFee(WRITTEN, v, alive)
    if (fee === null) return
    busy = false
    r.point(null)
    pinFee(r, v, fee)
    tried.set(v, feeText(fee))
    describeCode(r, tried)
    say(
      v === 4000
        ? '4000 は 5000 より大きくないので「いいえ」です。送料は 500円のままで、決まりと同じです。'
        : '6000 は 5000 より大きいので「はい」です。3行目で送料を 0 にして、決まりと同じ無料になりました。',
    )
    buttons()
  }
  buttons()
}

/** 2. 境目ちょうどで実行する */
function sceneEdge(alive: Alive) {
  const r = feeStage(ZOOM[0])
  drawCode('fee', { cond: WRITTEN })
  const tried = new Map<number, string>()
  for (const v of [4000, 6000]) {
    pinFee(r, v, codeFee(v, WRITTEN))
    tried.set(v, feeText(codeFee(v, WRITTEN)))
  }
  describeCode(r, tried)
  mission.innerHTML = MISSION.edge
  const choose = async (yes: boolean) => {
    say('')
    setControls()
    r.point(5000)
    const fee = await runFee(WRITTEN, 5000, alive, 'why')
    if (fee === null) return
    r.point(null)
    pinFee(r, 5000, fee)
    tried.set(5000, feeText(fee))
    describeCode(r, tried)
    say(
      yes
        ? `${verdict(false)}5000 は 5000 より大きくないので「いいえ」です。3行目を飛ばして、決まりでは無料の人に送料がかかりました。`
        : `${verdict(true)}<code>&gt;</code> は「より大きい」なので、等しいときは「いいえ」です。決まりでは無料の5,000円の人に、送料がかかりました。`,
    )
    const go = { label: '全部の金額で比べる', run: () => flow.next() }
    if (yes) setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go)
    else setControls(go)
  }
  setControls({ label: 'はい', run: () => void choose(true) }, { label: 'いいえ', run: () => void choose(false) })
}

/** 3. 全部の金額で比べても、違いは1円の幅しかない。拡大して探す */
function sceneZoom(alive: Alive) {
  const r = feeStage(ZOOM[0])
  drawCode('fee', { cond: WRITTEN })
  r.code.fill(2000, 8000, (v) => kindFee(codeFee(v, WRITTEN)), (v) => codeFee(v, WRITTEN) !== ruleFee(v))
  r.code.labels((v) => feeText(codeFee(v, WRITTEN)))
  r.code.el.setAttribute('aria-label', 'コードの答え(全部の金額で実行): 5,000円までは送料 500円、5,001円からは無料')
  r.layout()
  mission.textContent = MISSION.zoom
  let level = 0
  r.zoomTo(ZOOM[1])
  const SAY = [
    '',
    'まだ、決まりとコードの違いはほとんど見えません。',
    '5,000円のところに、細い線のような違いが見えてきました。',
    '違うのは、ちょうど5,000円の1マスだけでした。4,000円や6,000円で試しても、ここには当たりません。',
  ]
  const zoomIn = async () => {
    setControls()
    say('')
    level += 1
    r.zoomTo(null)
    r.setView(ZOOM[level])
    // 拡大の動きを見てから、次を出す
    if (!(await sleep(calm ? 0 : 650, alive))) return
    r.zoomTo(ZOOM[level + 1] ?? null)
    say(SAY[level])
    if (level < ZOOM.length - 1) setControls({ label: '囲んだところを拡大する', run: () => void zoomIn() })
    else setControls({ label: '直し方を選ぶ', run: () => flow.next() })
  }
  setControls({ label: '囲んだところを拡大する', run: () => void zoomIn() })
}

/** 4. 直し方を選び、境目と両どなりで試す */
function sceneFix(alive: Alive) {
  const r = feeStage(ZOOM[3])
  drawCode('fee', { cond: WRITTEN, slot: true })
  mission.innerHTML = MISSION.fix
  const known = new Map<number, number>()
  r.code.labels((v) => (known.has(v) ? feeText(known.get(v)!) : ''))
  r.layout()
  const WHY: Record<string, string> = {
    '>= 5000': '3つとも決まりどおりです。<code>&gt;=</code> は「大きいか、等しい」なので、ちょうど5,000円も無料になります。',
    '> 4000': '4,999円も無料になりました。4,001円から4,999円の人も、送料がかからなくなります。',
    '>= 5001': 'ちょうど5,000円の人に、まだ送料がかかります。<code>&gt;=</code> にしても、数を 5001 にすると境目がずれます。',
  }
  const key = (c: Cond) => `${c.op} ${c.n}`
  const choose = async (fix: Fix, reveal = false) => {
    say('')
    setControls()
    known.clear()
    const fresh = feeStage(ZOOM[3])
    fresh.code.labels((v) => (known.has(v) ? feeText(known.get(v)!) : ''))
    for (const v of EDGE_TESTS) {
      fresh.point(v)
      const fee = await runFee(fix.cond, v, alive, 'changed')
      if (fee === null) return
      known.set(v, fee)
      fresh.code.put(`t${v}`, { from: v, to: v, kind: kindFee(fee), bad: fee !== ruleFee(v) })
      fresh.layout()
    }
    fresh.point(null)
    describeCode(fresh, new Map([...known].map(([v, f]) => [v, feeText(f)])))
    say(`${reveal ? `答えは <code>${opHtml(key(fix.cond))}</code> です。` : verdict(fix.right)}${WHY[key(fix.cond)]}`)
    const go = { label: '別の決まりで試す', run: () => flow.next() }
    if (fix.right) setControls(go)
    else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, { label: '答えを見る', style: 'quiet', run: () => void choose(FIXES[0], true) })
  }
  setControls(...FIXES.map((f) => ({ label: key(f.cond), style: 'mono', run: () => void choose(f) })))
}

/** 5. 中の見えないコードを、3回だけ試して確かめる */
function sceneHidden(alive: Alive) {
  const setup = () => {
    stageEl.hidden = false
    ruleText.innerHTML = ORDER_RULE
    legend.innerHTML = ORDER_LEGEND
    unitName.textContent = '個'
    drawVars('order')
    drawCode('order', { cond: HIDDEN })
    cover.hidden = false
    const r = new Ruler(COUNTS)
    r.rule.fill(1, 15, (v) => kindOrder(ruleOrder(v)))
    r.rule.el.setAttribute('aria-label', '決まり: 10個までは受付、11個からはお断り')
    r.code.el.setAttribute('aria-label', 'コードの答え: まだ試していません')
    r.layout()
    return r
  }
  setup()
  mission.textContent = MISSION.hidden
  const choose = async (set: (typeof TEST_SETS)[number], reveal = false) => {
    say('')
    setControls()
    const r = setup()
    const tried = new Map<number, string>()
    for (const v of set.counts) {
      r.point(v)
      const a = await runOrder(v, alive, false)
      if (a === null) return
      tried.set(v, a)
      r.code.put(`t${v}`, { from: v, to: v, kind: kindOrder(a), bad: a !== ruleOrder(v) })
      r.layout()
      describeCode(r, tried, '個')
    }
    r.point(null)
    if (!set.right) {
      // 見逃した間違いを見せる。全部の個数で実行して、決まりと違うマスを光らせる
      for (let v = 1; v <= 15; v++) {
        if (tried.has(v)) continue
        const a = codeOrder(v)
        r.code.put(`t${v}`, { from: v, to: v, kind: kindOrder(a), bad: a !== ruleOrder(v) })
        r.layout()
        if (!calm && !(await sleep(45, alive))) return
      }
      if (!alive()) return
      r.code.el.setAttribute('aria-label', 'コードの答え(全部の個数で実行): 9個までは受付、10個からはお断り')
    }
    // コードの中を見せる。原因の行を光らせる
    cover.hidden = true
    drawCode('order', { cond: HIDDEN, mark: 'why' })
    const both = set.counts.join('・')
    say(
      set.right
        ? `${reveal ? `答えは ${both}個です。` : verdict(true)}10個ちょうどが断られました。決まりの「10個まで」なら受け付ける数です。`
        : `${verdict(false)}${set.counts[0] > 4 ? '境目の両側は試しましたが' : '3回とも決まりどおりでしたが'}、全部の個数で実行すると、10個ちょうどが断られていました。`,
    )
    const go = { label: 'まとめ', run: () => flow.next() }
    if (set.right) setControls(go)
    else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, { label: '答えを見る', style: 'quiet', run: () => void choose(TEST_SETS[1], true) })
  }
  setControls(...TEST_SETS.map((s) => ({ label: `${s.counts.join('・')}個`, style: 'set', run: () => void choose(s) })))
}

/** 6. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneTry, sceneEdge, sceneZoom, sceneFix, sceneHidden, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    stageEl.hidden = true
    cover.hidden = true
    ending.hidden = true
    code.replaceChildren()
    vars.replaceChildren()
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
