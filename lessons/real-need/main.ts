import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { clock, handTime, minutes, REPORT, REQUESTED, SIGNUPS, visibleSteps, withPlan, type Job, type Plan, type Reveals, type Step } from './sim.ts'

const mission = $('#mission')
const board = $('#board')
const noteTitle = $('#note-title')
const bubble = $('#bubble')
const sketch = $('#sketch')
const workTitle = $('#work-title')
const stepsEl = $('#steps')
const goalEl = $('#goal')
const totalEl = $('#total')
const voice = $('#voice')
const controls = $('#controls')
const ending = $('#ending')
const panel = $('.panel')

/* ---- 待ち時間 ----
 * 動きを減らしているときは、作業が1つずつ出る間を短くする(待ち時間を長くして動きを減らさない。W31)。
 * 待つのは sleep なので、「動きの速さ」も効く(W40) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 120) : ms, alive)
const STEP_GAP = 520
const scroll = (): ScrollBehavior => (calm ? 'auto' : 'smooth')

addTerms({
  csv: {
    title: 'CSV',
    body: '<p>表の中身を、1行ずつ、項目の間をカンマ(,)で区切った文字にしたファイルです。表計算のソフト(行と列のます目で並べ替えや合計ができるソフト)で開くと、表として読めます。</p><p>開いたあとの並べ替えや合計は、人が表計算のソフトでします。</p>',
  },
  youbou: {
    title: '要望',
    body: '<p>頼む人が「こうしてほしい」と言ったことです。「ボタンがほしい」のように、解決の形で言われることがよくあります。</p><p>困りごとを知るいちばんの手がかりですが、そのとおりに作れば困りごとが消えるとはかぎりません。</p>',
  },
  youken: {
    title: '要件',
    body: '<p>作る物が満たさなければならないことです。頼んだ人の困りごとと、何ができたら解決かから決めて、頼んだ人と作る人で確かめ合います。</p><p>要望を書き写したものではありません。要望とちがう形の物を作ることもあります。</p>',
  },
  teigi: {
    title: '要件定義',
    body: '<p>作る前に、困りごとと、何ができたら解決かを聞いて、作る物が満たすこと(要件)を決めて書いておくことです。</p><p>作り始めてから要件が変わると、作り直しになります。早く確かめるほど、直すのが楽です。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  request: `事務の人から、注文の一覧を ${term('csv', 'CSV')} で出すボタンを頼まれました。まずは頼まれたとおりに作ります。`,
  monday: 'ボタンを届けて1週間がたちました。頼んだ人の月曜の朝をのぞいてみます。',
  hearing: '頼まれた日に戻ります。作る人には、頼んだ人の仕事が見えていません。見えてくる質問を2つ選んでください。',
  decide: `頼まれた物(${term('youbou', '要望')})は CSV のボタンでした。作る物が満たすこと(${term('youken', '要件')})に合うのは、どれでしょうか？`,
  another: '別の人からの頼みごとです。今度も作る前に、頼んだ人の仕事が見えてくる質問を選んでください。',
  ending: '頼みごとを聞いたら、作る前にこう聞いてみましょう。',
}
steadyText(mission, Object.values(MISSION))

/** 上の吹き出しに出る言葉。全部を先に渡して高さをそろえ、言葉が変わっても下の仕事の絵が動かないようにする(W37) */
const SAY = {
  request: '注文の一覧を、CSV で出せるボタンがほしいです。',
  thanks: 'ありがとうございます。さっそく使います。',
  cols: '日付と担当者と金額があれば大丈夫です。',
  due: '来月の頭までにあると助かります。',
  next: '担当者ごとに並べ替えて合計を出し、メールで上司に送ります。',
  now: '画面を見て表計算に写しています。報告まで毎週2時間です。',
  need: '毎週月曜の朝、上司が担当者ごとの合計を読める。手作業はいらない。',
  print: '申し込みの一覧を、印刷できるようにしてほしいです。',
  count: '1日に20枚くらいです。',
  orient: '横向きだと見やすいです。',
  next2: '1人ずつ電話で日にちを確かめて、済んだ人に印を付けます。',
  now2: '画面を見ながら紙に写しています。毎朝1時間40分くらいです。',
}
steadyText(bubble, Object.values(SAY))

/* ---------- 操作の欄 ---------- */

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
/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  // 下に貼りついた操作の裏に隠れたときだけ、隠れた分だけ送る(W27)。このあとに操作のボタンが変わるので、描く直前に測る
  if (html) revealAbove(voice, panel)
}

/* ---------- 上: 頼んだ人の言葉と、頼まれた物 ---------- */

const PERSON = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="6.5" r="4" fill="currentColor"/><path d="M2.5 19c.8-4.6 3.8-7 7.5-7s6.7 2.4 7.5 7z" fill="currentColor"/></svg>'
const CHECK = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="1.5" y="1.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M5.5 10.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const FLAG = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 18.5V2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M5 2.5h10.5l-2.6 3.8 2.6 3.8H5z" fill="currentColor"/></svg>'
const ENVELOPE = '<svg viewBox="0 0 32 22" aria-hidden="true"><rect x="1.5" y="1.5" width="29" height="19" rx="3" fill="#fff" stroke="currentColor" stroke-width="2.4"/><path d="M2.5 3l13.5 10 13.5-10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>'

function setNote(who: 'person' | 'need', text: string) {
  noteTitle.innerHTML = who === 'person' ? `${PERSON}頼んだ人` : `${CHECK}要件`
  noteTitle.parentElement!.className = `note ${who}`
  bubble.textContent = text
}

interface SketchState {
  kind: 'csv' | 'totals' | 'mail' | 'print' | 'blank'
  /** 頼まれた物、できた物、作る物 */
  caption: string
  built?: boolean
  /** 質問で決まった、作る物の細かいところ */
  cols?: boolean
  due?: boolean
  count?: boolean
  wide?: boolean
  /** 今の操作で変わったところ。そこだけ光らせる */
  fresh?: 'cols' | 'due' | 'count' | 'wide' | 'built' | 'all'
}
let sketchNow: SketchState = { kind: 'blank', caption: '' }
const rows = (n: number) => '<span class="mini-row"></span>'.repeat(n)
function drawSketch(s: SketchState) {
  sketchNow = s
  const glow = (part: SketchState['fresh']) => (s.fresh === part || s.fresh === 'all' ? ' fresh' : '')
  const frame = (inner: string) => `<p class="cap">${s.caption}</p>${inner}`
  let html = ''
  if (s.kind === 'blank') html = frame('<div class="mini blank" aria-hidden="true"><span>?</span></div>')
  if (s.kind === 'csv')
    html = frame(
      `<div class="mini ${s.built ? 'built' : 'draft'}${glow('built')}"><p class="mini-title">注文の一覧</p>` +
        `<p class="mini-head${s.cols ? ` on${glow('cols')}` : ''}">${s.cols ? '<span>日付</span><span>担当者</span><span>金額</span>' : ''}</p>` +
        `${rows(2)}<span class="mini-btn">CSV で出す</span>` +
        (s.due ? `<span class="tag${glow('due')}">来月の頭まで</span>` : '') +
        '</div>' +
        (s.built ? `<span class="stamp${glow('built')}">できた</span>` : ''),
    )
  if (s.kind === 'totals')
    html = frame(
      `<div class="mini built${glow('all')}"><p class="mini-title">担当者ごとの合計</p>` +
        '<span class="mini-sum"><i></i><b></b></span>'.repeat(3) +
        '</div>',
    )
  if (s.kind === 'mail')
    html = frame(`<div class="mail${glow('all')}">${ENVELOPE}<p><b>月曜 9:00</b></p><p>上司へ</p><p>担当者ごとの合計</p></div>`)
  if (s.kind === 'print')
    html = frame(
      `<div class="mini draft"><p class="mini-title">申し込みの一覧</p><p class="mini-head"></p>${rows(2)}<span class="mini-btn">印刷する</span>` +
        `<span class="paper${s.wide ? ` wide${glow('wide')}` : ''}" aria-hidden="true"></span>` +
        (s.count ? `<span class="tag${glow('count')}">1日20枚くらい</span>` : '') +
        '</div>',
    )
  sketch.innerHTML = html
}

/* ---------- 下: 頼んだ人の仕事 ---------- */

/** 棒の長さの目もり。いちばん長い作業(60分)で、棒がいっぱいになる */
const SCALE = 60

class Work {
  job: Job
  private items: HTMLElement[] = []
  /** 見えている作業。null は、まだ作る人から見えていない */
  shown: (Step | null)[]
  totalKnown = false
  goalShown = false
  /** 見えた作業の時間を、そのつど足していく(届けたあとの月曜の朝を、時間の順にのぞくとき) */
  tally = false
  constructor(job: Job) {
    this.job = job
    this.shown = job.steps.map(() => null)
    workTitle.textContent = '頼んだ人の仕事'
    stepsEl.innerHTML = job.steps
      .map(() => '<li class="step fog"><span class="s-label"></span><span class="s-bar" aria-hidden="true"><i></i></span><b class="s-min"></b></li>')
      .join('')
    this.items = [...stepsEl.querySelectorAll<HTMLElement>('.step')]
    goalEl.innerHTML = `<span class="g-flag" aria-hidden="true">${FLAG}</span><span class="g-label"></span><b class="g-time"></b>`
    totalEl.innerHTML = '<span class="t-label"></span><b class="t-min"></b>'
    this.items.forEach((_, i) => this.drawRow(i))
    this.drawGoal()
    this.drawTotal()
  }

  /** 作業を1つ見せる、または書きかえる。grow なら、棒が0から伸びる */
  set(i: number, step: Step | null, mark: '' | 'target' = '', grow = false) {
    this.shown[i] = step
    this.drawRow(i, mark, grow)
  }

  private drawRow(i: number, mark = '', grow = false) {
    const li = this.items[i]
    const step = this.shown[i]
    const bar = $<HTMLElement>('.s-bar i', li)
    const label = $('.s-label', li)
    const min = $('.s-min', li)
    if (!step) {
      li.className = 'step fog'
      label.textContent = '見えていません'
      min.textContent = '?'
      bar.style.width = '0'
      return
    }
    li.className = `step ${step.by}${mark ? ` ${mark}` : ''}${grow ? ' fresh' : ''}`
    label.innerHTML = step.by === 'auto' ? `<s>${step.label}</s>` : step.label
    min.textContent = minutes(step.min)
    const width = `${Math.round((step.min / SCALE) * 100)}%`
    if (grow && !calm) {
      bar.style.width = '0'
      void bar.offsetWidth
    }
    bar.style.width = width
  }

  showGoal() {
    this.goalShown = true
    this.drawGoal()
  }
  showTotal() {
    this.totalKnown = true
    this.drawTotal()
  }

  /** 全部の作業が見えていれば、人の手の時間の合計 */
  private hands() {
    if (this.tally) return handTime(this.shown.filter((s): s is Step => s !== null))
    return this.shown.every((s) => s) ? handTime(this.shown as Step[]) : null
  }

  drawGoal() {
    const label = $('.g-label', goalEl)
    const time = $('.g-time', goalEl)
    if (!this.goalShown) {
      goalEl.className = 'goal fog'
      label.textContent = '見えていません'
      time.textContent = '?'
      return
    }
    const m = this.hands() ?? (this.totalKnown ? handTime(this.job.steps) : null)
    const auto = this.shown.every((s) => s?.by === 'auto')
    goalEl.className = `goal${auto ? ' auto' : ''}`
    label.textContent = this.job.goal
    // 届く時刻。人の手の時間が分からないうちは出さない
    time.textContent = m === null ? '?' : clock(this.job.start, m)
  }

  drawTotal() {
    const label = $('.t-label', totalEl)
    const min = $('.t-min', totalEl)
    const m = this.hands() ?? (this.totalKnown ? handTime(this.job.steps) : null)
    if (m === null) {
      totalEl.className = 'total fog'
      label.textContent = '手作業の時間'
      min.textContent = '?'
      return
    }
    totalEl.className = `total${m === 0 ? ' none' : ''}`
    label.textContent = `${this.job.every}の手作業`
    min.textContent = minutes(m)
  }

  /** 見えている作業を、1つずつ伸ばしながら見せる */
  async reveal(steps: number[], alive: Alive, mark: (i: number) => '' | 'target' = () => '') {
    for (const i of steps) {
      this.set(i, this.job.steps[i], mark(i), true)
      this.drawTotal()
      this.drawGoal()
      if (!(await pause(STEP_GAP, alive))) return false
    }
    return true
  }
}

/** 作業の行を、ひと目で全部見せる(場面の始めの状態を作るため) */
function showAll(work: Work, job: Job) {
  job.steps.forEach((s, i) => work.set(i, s))
  work.showGoal()
  work.showTotal()
}

function showBoard() {
  board.hidden = false
}

/* ---------- 質問して、見えないところを聞き出す ---------- */

interface Question {
  label: string
  /** 頼んだ人の答え(吹き出しに出す) */
  answer: string
  /** 何が見えるか。nothing は、作る物の細かいところが決まるだけ */
  reveals: Reveals
  /** 作る物の、どこが決まるか */
  refine?: 'cols' | 'due' | 'count' | 'wide'
  why: string
}

/** 質問を選んで、頼んだ人の仕事の見えないところを聞き出す場面。need は、先へ進むのに要る見えるところ */
function hearing(
  alive: Alive,
  setup: {
    job: Job
    sketch: SketchState
    request: string
    questions: Question[]
    need: Reveals[]
    /** true なら、need のどれか1つが見えれば先へ進める。○ の答えのあと、先へ進めないままにしないため */
    any?: boolean
    reveal: string
    next: string
  },
) {
  const work = new Work(setup.job)
  showBoard()
  setNote('person', setup.request)
  drawSketch({ ...setup.sketch })
  const seen = new Set<Reveals>()
  let misses = 0
  let busy = false
  const done = () => (setup.any ? setup.need.some((r) => seen.has(r)) : setup.need.every((r) => seen.has(r)))

  const buttons = () =>
    setControls(
      ...setup.questions.map((q) => ({ label: q.label, run: () => void ask(q), style: 'q' })),
      ...(done() ? [{ label: setup.next, run: () => flow.next(), style: 'wide go' }] : misses ? [{ label: '答えを見る', run: () => void showAnswer(), style: 'wide quiet' }] : []),
    )

  /** 聞いた答えで、絵を変える。見えたところは、1つずつ伸ばして見せる */
  async function apply(q: Question) {
    bubble.textContent = q.answer
    // 光らせるのは、今の質問で変わったところだけ(W17)
    drawSketch(q.refine ? { ...sketchNow, [q.refine]: true, fresh: q.refine } : { ...sketchNow, fresh: undefined })
    if (seen.has(q.reveals) || q.reveals === 'nothing') {
      seen.add(q.reveals)
      return true
    }
    seen.add(q.reveals)
    if (q.reveals === 'before') {
      work.showTotal()
      // 頼まれた物が代わるのは、この作業だけ。頼まれた物と同じ色の点線で囲む
      return work.reveal([REQUESTED], alive, () => 'target')
    }
    const after = [...visibleSteps(setup.job, new Set(['after']))]
    if (!(await work.reveal(after, alive))) return false
    work.showGoal()
    return true
  }

  async function ask(q: Question) {
    if (busy) return
    busy = true
    say('')
    setControls()
    if (!(await apply(q))) return
    busy = false
    const right = q.reveals !== 'nothing'
    if (!right) misses += 1
    say(`${verdict(right)}${q.why}`)
    buttons()
  }

  async function showAnswer() {
    if (busy) return
    busy = true
    say('')
    setControls()
    // 答えを見るときは、正解の質問を全部聞く(どれか1つで進める場面でも、全部を見せる)
    for (const q of setup.questions.filter((q) => setup.need.includes(q.reveals))) if (!(await apply(q))) return
    busy = false
    say(setup.reveal)
    buttons()
  }

  buttons()
}

/* ---------- 場面 ---------- */

/** 1. 頼まれたとおりに作る */
function sceneRequest(alive: Alive) {
  showBoard()
  mission.innerHTML = MISSION.request
  setNote('person', SAY.request)
  drawSketch({ kind: 'csv', caption: '頼まれた物' })
  new Work(REPORT)
  setControls({
    label: '頼まれたとおりに作る',
    run: async () => {
      setControls()
      drawSketch({ kind: 'csv', caption: 'できた物', built: true, fresh: 'built' })
      if (!(await pause(450, alive))) return
      bubble.textContent = SAY.thanks
      setControls({ label: 'その後の月曜の朝を見る', run: () => flow.next() })
    },
  })
}

/** 2. 届けたあとの月曜の朝。作る人からは見えないところを、のぞく */
function sceneMonday(alive: Alive) {
  showBoard()
  mission.textContent = MISSION.monday
  setNote('person', SAY.thanks)
  drawSketch({ kind: 'csv', caption: 'できた物', built: true })
  const after = withPlan(REPORT, 'csv')
  const work = new Work(after)
  setControls({
    label: '月曜の朝を見る',
    run: async () => {
      setControls()
      say('')
      work.tally = true
      // ボタンで短くなった作業は、作った物と同じ色で出す
      if (!(await work.reveal(after.steps.map((_, i) => i), alive))) return
      work.showGoal()
      work.showTotal()
      say('ボタンが受け持つのは最初の作業だけで、そのあとの3つは毎週手でしています。')
      setControls({ label: '頼まれた日に戻る', run: () => flow.next() })
    },
  })
}

/** 3. 頼まれた日に戻って、作る前に聞く */
function sceneHearing(alive: Alive) {
  mission.textContent = MISSION.hearing
  const blind = 'ボタンのことは詳しくなりましたが、頼んだ人の仕事は見えないままです。'
  hearing(alive, {
    job: REPORT,
    sketch: { kind: 'csv', caption: '頼まれた物' },
    request: SAY.request,
    need: ['before', 'after'],
    next: '何を作るか決める',
    reveal: '答えは「今は、どうしていますか？」と「それができたら、次に何をしますか？」でした。どちらも、ボタンではなく頼んだ人の仕事を聞いています。',
    questions: [
      { label: 'CSV には、どの列を入れますか？', answer: SAY.cols, reveals: 'nothing', refine: 'cols', why: blind },
      {
        label: 'それができたら、次に何をしますか？',
        answer: SAY.next,
        reveals: 'after',
        why: 'ボタンの先に、並べ替えと合計とメールが続いていました。上司が読みたいのは、担当者ごとの合計です。',
      },
      { label: 'いつまでに、あると助かりますか？', answer: SAY.due, reveals: 'nothing', refine: 'due', why: '期限は決まりましたが、頼んだ人の仕事は見えないままです。' },
      {
        label: '今は、どうしていますか？',
        answer: SAY.now,
        reveals: 'before',
        why: '今は手で写していて、報告まで毎週2時間かかっていました。ボタンが代わるのは、写す30分だけです。',
      },
    ],
  })
}

/** 4. 何を作るかを決める。案ごとに、頼んだ人の仕事がどう変わるかを見る */
function sceneDecide(alive: Alive) {
  showBoard()
  mission.innerHTML = MISSION.decide
  setNote('need', SAY.need)
  drawSketch({ kind: 'blank', caption: '作る物' })
  let work = new Work(REPORT)
  showAll(work, REPORT)
  let misses = 0
  let busy = false
  const options: { plan: Plan; label: string; why: string }[] = [
    { plan: 'csv', label: '頼まれたとおり、CSV のボタン', why: '写す30分が5分になっただけで、並べ替えと合計とメールは毎週残ります。' },
    { plan: 'mail', label: '合計を毎週メールで上司に届ける', why: '頼んだ人の手作業がなくなり、上司は月曜の9時に合計を読めます。作る前に、この案を頼んだ人と上司に見せて確かめます。' },
    { plan: 'totals', label: '担当者ごとの合計を画面に出す', why: '並べ替えと合計はなくなりましたが、メールに写して送る作業が毎週残ります。' },
  ]
  const buttons = (solved: boolean) =>
    setControls(
      // 3つの案と、答えを見る(または次へ)を2つずつ並べ、操作の欄が絵をふさがないようにする(W26)
      ...options.map((o) => ({ label: o.label, run: () => void choose(o.plan), style: 'q' })),
      ...(solved ? [{ label: '別の頼みごとで聞く', run: () => flow.next(), style: 'q go' }] : misses ? [{ label: '答えを見る', run: () => void choose('mail', true), style: 'q quiet' }] : []),
    )
  async function choose(plan: Plan, reveal = false) {
    if (busy) return
    busy = true
    say('')
    setControls()
    const kinds: Record<Plan, SketchState['kind']> = { csv: 'csv', totals: 'totals', mail: 'mail' }
    drawSketch({ kind: kinds[plan], caption: '作る物', built: plan === 'csv', fresh: 'all' })
    // 今の仕事から始めて、案で変わる作業を1つずつ変えていく
    work = new Work(REPORT)
    showAll(work, REPORT)
    const after = withPlan(REPORT, plan)
    for (const [i, s] of after.steps.entries()) {
      if (s === REPORT.steps[i]) continue
      if (!(await pause(STEP_GAP, alive))) return
      work.set(i, s)
      work.drawTotal()
      work.drawGoal()
    }
    busy = false
    const right = plan === 'mail'
    if (!right) misses += 1
    const o = options.find((x) => x.plan === plan)!
    // 答えを見たときは、答えの名前と、理由の初めの1文だけにする(多くても2文。W34)
    say(reveal ? `答えは「${o.label}」でした。${o.why.split('。')[0]}。` : `${verdict(right)}${o.why}`)
    buttons(right)
  }
  buttons(false)
}

/** 5. 別の頼みごとでも、同じ聞き方で見えるか */
function sceneAnother(alive: Alive) {
  mission.textContent = MISSION.another
  const blind = '印刷のことは詳しくなりましたが、頼んだ人の仕事は見えないままです。'
  hearing(alive, {
    job: SIGNUPS,
    sketch: { kind: 'print', caption: '頼まれた物' },
    request: SAY.print,
    need: ['before', 'after'],
    any: true,
    next: 'まとめ',
    reveal: '答えは「今は、どうしていますか？」と「印刷したら、次に何をしますか？」でした。印刷の先には、1人ずつの電話が待っていました。',
    questions: [
      { label: '1日に何枚くらい印刷しますか？', answer: SAY.count, reveals: 'nothing', refine: 'count', why: blind },
      {
        label: '今は、どうしていますか？',
        answer: SAY.now2,
        reveals: 'before',
        why: '毎朝1時間40分かかっていました。印刷が代わるのは、写す15分だけです。',
      },
      { label: '紙は縦と横、どちらの向きにしますか？', answer: SAY.orient, reveals: 'nothing', refine: 'wide', why: blind },
      {
        label: '印刷したら、次に何をしますか？',
        answer: SAY.next2,
        reveals: 'after',
        why: '印刷の先にあったのは、1人ずつの電話でした。日にちをメールで知らせれば、印刷も電話もいらないかもしれません。',
      },
    ],
  })
}

/** 6. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  $('#teigi').innerHTML = term('teigi', '要件定義')
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneRequest, sceneMonday, sceneHearing, sceneDecide, sceneAnother, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    board.hidden = true
    ending.hidden = true
    scrollTo({ top: 0, behavior: scroll() })
  },
})

flow.go(0)
