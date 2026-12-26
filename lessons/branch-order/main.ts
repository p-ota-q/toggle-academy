import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { A, B, C, basic, fixes, shipping, shoppers, show, ticket, written, type Person, type Puzzle } from './programs.ts'
import { deadLines, linesOf, trace, type Line, type Program } from './run.ts'

const mission = $('#mission')
const people = $('#people')
const code = $('#code')
const why = $<HTMLDetailsElement>('#why')
const ending = $('#ending')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')

addTerms({
  if: {
    title: 'if(条件分岐)',
    body: '<p><code>if (条件) { … }</code> は「条件に当てはまるなら、{ } の中を動かす」という書き方です。当てはまらなければ { } の中を飛ばします。</p><p>当てはまるかどうかで道が分かれるので、条件分岐といいます。</p>',
  },
  else: {
    title: 'else(そうでなければ)',
    body: '<p>すぐ上の if に当てはまらなかったときだけ、else の { } の中を動かします。</p><p><code>else if (条件)</code> は「そうでなければ、次はこれを調べる」という意味です。上の条件に当てはまった人は、ここまで来ません。</p>',
  },
  gold: {
    title: 'ゴールド会員',
    body: '<p>このお店では、会員のうちたくさん買った人がゴールド会員になります。だからゴールド会員は、みんな会員でもあります。</p>' +
      '<svg viewBox="0 0 220 120" role="img" aria-label="会員の丸の中に、ゴールド会員の丸がある図"><ellipse cx="110" cy="60" rx="104" ry="55" fill="#fff4d6" stroke="#3a2a12" stroke-width="2"/><text x="52" y="64" font-size="15" font-weight="700" fill="#3a2a12">会員</text><circle cx="148" cy="60" r="38" fill="#f2c14e" stroke="#3a2a12" stroke-width="2"/><text x="148" y="58" font-size="13" font-weight="700" text-anchor="middle" fill="#3a2a12">ゴールド</text><text x="148" y="75" font-size="13" font-weight="700" text-anchor="middle" fill="#3a2a12">会員</text></svg>' +
      '<p>ゴールド会員のCさんは、「会員」も「ゴールド」も はい です。ゴールドなのに会員でない人はいません。</p>',
  },
  and: {
    title: '&&(かつ)',
    body: '<p>「かつ」です。<code>ゴールド &amp;&amp; 会員</code> は、「ゴールド」と「会員」の両方が はい のときだけ当てはまります。</p>',
  },
  cmp: {
    title: '&gt;= と &lt;',
    body: '<p><code>合計 &gt;= 3000</code> は「合計が3000以上」です。3000ちょうども当てはまります。</p><p><code>年齢 &lt; 6</code> は「年齢が6より小さい(6未満)」です。6は当てはまりません。</p><p>コードの中の数にはカンマを付けません。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の札とコードが動かない(W37) */
const searchMission = (p: Puzzle) =>
  `<span class="rule">お店の決まり: ${p.rule}。${term('cmp', escape(p.hint.sym))} は「${p.hint.reads}」です。</span>だれもたどり着かない行はありますか？`
const MISSION = {
  first: `レジで割引を決めるコードです。${term('if', 'if')} は、( ) の中が はい の人だけをすぐ下の行へ進めます。AさんとBさんで実行してみましょう。`,
  predict: `会員は5%引き、${term('gold', 'ゴールド会員')}は20%引きという決まりを、そのとおりに書きました。ゴールド会員のCさんは何%引きになるでしょうか？`,
  reach: '20%引きの行にたどり着く人はいますか？ 3人とも実行して確かめてください。',
  fix: `Cさんも20%引きになる直し方はどれでしょうか？ 選んだ直し方のコードを3人で実行します。${term('and', '&amp;&amp;')} は「かつ」です。`,
  closing: 'if が並んでいたら、こう聞いてみてください。',
}

/** 動きを減らしているときは、ほとんど待たずに結果の形にする。行の色と札が残るので、順番は動きが無くても読める(W31) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 30) : ms, alive)
function escape(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

/** 手元の札。value には、結果の欄に最初から入れておく値を渡せる(高さを測るため) */
function cardsHtml(who: Person[], target: string, judge: boolean, value = '') {
  const fields = [...new Set(who.flatMap((p) => Object.keys(p.fields)))]
  return who
    .map(
      (p, k) =>
        `<div class="card" data-k="${k}"><b class="who"><i aria-hidden="true">${p.letter}</i>${p.name}</b>` +
        fields.map((f) => `<span class="f" data-field="${f}">${f}<b>${show(f, p.fields[f])}</b></span>`).join('') +
        (judge ? `<span class="f expect">決まりでは<b>${p.expect}</b></span>` : '') +
        `<span class="result"><small>${target}</small><span class="v">${value}</span></span></div>`,
    )
    .join('')
}

interface BoardOptions {
  /** 本文の行をタップして選べるようにする */
  pick?: (line: number) => void
  /** 本文の行ごとに、来た人の数を数える */
  count?: boolean
  /** 札に、お店の決まりではいくらになるはずかを出す */
  judge?: boolean
}

/** コードと、そこを上から順に通る人。行き先は run.ts が計算し、ここでは見せるだけ */
class Board {
  readonly program: Program
  readonly lines: Line[]
  private people: Person[]
  private rows: HTMLElement[]
  private cards: HTMLElement[]
  private token: HTMLElement
  private counts: number[]
  private notes = new Map<number, { text: string; cls: string }>()
  private judge: boolean

  constructor(program: Program, who: Person[], options: BoardOptions = {}) {
    this.program = program
    this.people = who
    this.lines = linesOf(program)
    this.judge = Boolean(options.judge)
    this.counts = options.count ? this.lines.map(() => 0) : []
    code.innerHTML =
      '<span class="token" aria-hidden="true" hidden></span>' +
      this.lines
        .map((l, i) => {
          const text = `<code>${escape(l.plain)}</code>`
          const main = options.pick && l.kind === 'body' ? `<button type="button" class="pick" data-line="${i}">${text}</button>` : text
          const help = l.explain
            ? `<details class="explain"><summary aria-label="この行の意味">?</summary><p>${l.explain}</p></details>`
            : ''
          return `<div class="line k-${l.kind}" data-line="${i}"><div class="row">${main}<span class="state"></span><span class="note"></span></div>${help}</div>`
        })
        .join('')
    this.rows = [...code.querySelectorAll<HTMLElement>('.line')]
    this.token = $('.token', code)
    code.querySelectorAll<HTMLButtonElement>('.pick').forEach((b) => {
      b.onclick = () => options.pick?.(Number(b.dataset.line))
    })
    code.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => this.placeToken()))
    people.innerHTML = cardsHtml(who, program.target, this.judge)
    this.cards = [...people.querySelectorAll<HTMLElement>('.card')]
    this.reset()
  }

  /** 行の色と印を、だれも通っていない形に戻す。数と、手元の札の結果は残す */
  reset() {
    this.rows.forEach((row, i) => {
      row.classList.remove('now', 'skip', 'entered')
      $('.state', row).replaceChildren()
      this.renderNote(i)
    })
    this.cards.forEach((c) => c.classList.remove('active'))
    this.look([])
    this.token.hidden = true
  }

  clearCard(k: number) {
    const card = this.cards[k]
    card.classList.remove('good', 'bad', 'done')
    $('.result .v', card).replaceChildren()
  }

  /** 本文の行の右に、ずっと残す印(「だれも来ない」など) */
  note(line: number, text: string, cls = '') {
    this.notes.set(line, { text, cls })
    this.renderNote(line)
  }

  private renderNote(i: number) {
    const span = $('.note', this.rows[i])
    const note = this.notes.get(i)
    const counted = this.counts.length && this.lines[i].kind === 'body'
    span.className = `note ${note?.cls ?? (counted ? 'count' : '')}`
    span.textContent = note?.text ?? (counted ? `${this.counts[i]}人` : '')
  }

  private setNow(i: number) {
    this.rows.forEach((r, k) => r.classList.toggle('now', k === i))
    this.placeToken()
  }

  private placeToken() {
    const now = this.rows.findIndex((r) => r.classList.contains('now'))
    if (now < 0) return
    const row = $('.row', this.rows[now])
    this.token.style.transform = `translateY(${this.rows[now].offsetTop + (row.offsetHeight - 22) / 2}px)`
  }

  private look(fields: string[], k = -1) {
    people.querySelectorAll('.f.look').forEach((f) => f.classList.remove('look'))
    if (k >= 0) fields.forEach((f) => this.cards[k].querySelector(`.f[data-field="${f}"]`)?.classList.add('look'))
  }

  private setResult(k: number, shows: string) {
    const v = $('.result .v', this.cards[k])
    const before = v.querySelector('b')
    // 上書きされたら、前の値を消し線で残す。上書きされたことが見えるように
    if (before) {
      const old = document.createElement('s')
      old.textContent = before.textContent
      v.replaceChildren(old)
    }
    const b = document.createElement('b')
    b.textContent = shows
    v.append(b)
  }

  /** k 番目の人を、上から順に通す */
  async run(k: number, alive: Alive, pace = 520) {
    const person = this.people[k]
    this.reset()
    this.clearCard(k)
    const card = this.cards[k]
    card.classList.add('active')
    this.token.textContent = person.letter
    this.token.hidden = false
    // 前の人の位置から滑らせず、いちばん上から始める
    this.token.style.transition = 'none'
    this.setNow(0)
    this.token.getBoundingClientRect()
    this.token.style.transition = ''
    const { steps, value } = trace(this.program, person.fields)
    for (const s of steps) {
      this.look([])
      if (s.type === 'test') {
        this.setNow(s.line)
        this.look(s.fields, k)
        this.keepInView()
        if (!(await pause(pace * 0.5, alive))) return false
        const pill = document.createElement('span')
        pill.className = `pill ${s.result ? 'yes' : 'no'}`
        pill.textContent = s.result ? 'はい' : 'いいえ'
        $('.state', this.rows[s.line]).replaceChildren(pill)
        // 当てはまらなければ、すぐ下の行(その条件の中身)は飛ばす
        if (!s.result) this.rows[s.line + 1].classList.add('skip')
      } else if (s.type === 'enter') {
        this.setNow(s.line)
        this.rows[s.line].classList.add('entered')
        this.keepInView()
        continue
      } else if (s.type === 'set') {
        this.setResult(k, s.shows)
        if (this.counts.length) {
          this.counts[s.line] += 1
          this.renderNote(s.line)
        }
      } else if (s.type === 'skip') {
        for (const i of s.lines) {
          this.rows[i].classList.add('skip')
          if (this.lines[i].kind !== 'body') {
            const tag = document.createElement('span')
            tag.className = 'pill skipped'
            tag.textContent = '調べない'
            $('.state', this.rows[i]).replaceChildren(tag)
          }
        }
      } else {
        this.setNow(s.line)
        this.keepInView()
      }
      if (!(await pause(pace, alive))) return false
    }
    this.look([])
    this.token.hidden = true
    this.rows.forEach((r) => r.classList.remove('now'))
    card.classList.remove('active')
    card.classList.add('done')
    if (this.judge) card.classList.add(value === person.expect ? 'good' : 'bad')
    return true
  }

  /** 今の行が、下の操作欄に隠れないよう、要る分だけスクロールする(W26、W27) */
  private keepInView() {
    const now = this.rows.find((r) => r.classList.contains('now'))
    if (!now) return
    const r = now.getBoundingClientRect()
    const limit = panel.getBoundingClientRect().top - 8
    if (r.bottom > limit) scrollBy({ top: r.bottom - limit, behavior: calm ? 'auto' : 'smooth' })
    else if (r.top < 0) scrollBy({ top: r.top - 8, behavior: calm ? 'auto' : 'smooth' })
  }

  /** 通し終わったら、手元の札が見える所まで戻す */
  showCards() {
    const top = people.getBoundingClientRect().top
    if (top < 0) scrollBy({ top: top - 8, behavior: calm ? 'auto' : 'smooth' })
  }

  bodyLines = () => this.lines.flatMap((l, i) => (l.kind === 'body' ? [i] : []))
  lockPicks(locked: boolean) {
    code.querySelectorAll<HTMLButtonElement>('.pick').forEach((b) => (b.disabled = locked))
  }
}

steadyText(mission, [...Object.values(MISSION), searchMission(shipping), searchMission(ticket)])
// 札の項目の数は場面で変わる(会員だけ、会員とゴールド、決まり付き)。いちばん背の高い札の高さを取っておき、下のコードを動かさない(W37)
steadyText(people, [
  cardsHtml(shoppers, written.target, true, '<s>5%</s><b>なし</b>'),
  cardsHtml(shipping.people, shipping.program.target, false, '<b>600円</b>'),
  cardsHtml(ticket.people, ticket.program.target, false, '<b>1,000円</b>'),
])

/** 何をするかの文。場面の中では変えない */
const setMission = (html: string) => {
  closeTerms()
  mission.innerHTML = html
}
/** 答えの理由や結果を、コードのすぐ下に要点だけ出す。下の操作の裏に隠れていたら、隠れている分だけ送る(W27、W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

interface Action { label: string; run(): void; style?: string }
function setControls(...actions: Action[]) {
  document.querySelectorAll('.panel .ask').forEach((a) => a.remove())
  controls.replaceChildren(
    ...actions.map(({ label, run, style = '' }) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.className = style
      button.onclick = run
      return button
    }),
  )
}
/** 操作のすぐ上に、ボタンの名前だけでは何を選ぶか分からないときの短い問いを書く(40字まで。W34) */
function act(ask: string, ...actions: Action[]) {
  setControls(...actions)
  const p = document.createElement('p')
  p.className = 'ask'
  p.textContent = ask
  controls.before(p)
}

/** 結果が出たあとに、「なぜ、こうなったの？」を開けるようにする */
function showWhy(items: string[]) {
  $('ol', why).innerHTML = items.map((item) => `<li>${item}</li>`).join('')
  why.open = false
  why.hidden = false
}

/* 1. if は、当てはまる人だけ、すぐ下の行へ進む */
function first(alive: Alive) {
  const board = new Board(basic, [
    { ...A, fields: { 会員: false } },
    { ...B, fields: { 会員: true } },
  ])
  setMission(MISSION.first)
  const sent = new Set<number>()
  const ask = () =>
    setControls(
      ...[A, B].map((p, k) => ({ label: `${p.name}で実行`, style: sent.has(k) ? 'quiet' : '', run: () => void go(k) })),
      ...(sent.size === 2 ? [{ label: '決まりを1つ増やす', run: next }] : []),
    )
  const go = async (k: number) => {
    setControls()
    say('')
    if (!(await board.run(k, alive))) return
    sent.add(k)
    const told =
      k === 0
        ? 'Aさんは「会員」が いいえ なので、5% の行を飛ばして else の行へ進みました。'
        : 'Bさんは「会員」が はい なので、すぐ下の 5% の行へ進み、else の行は調べませんでした。'
    say(
      sent.size === 2
        ? `${told}はい なら下の行へ、いいえ なら ${term('else', 'else')} へと道が分かれるので、これを${term('if', '条件分岐')}といいます。`
        : told,
    )
    ask()
  }
  ask()
}

/** 答えを選ぶと、そのコードに人を通して見せる。外したら、もう一度選べる */
function quiz<T>(o: {
  choices: T[]
  label: (c: T) => string
  /** 選んだ答えを、絵の中で動かす。正しかったかを返す。途中で場面を出たら undefined */
  play: (c: T) => Promise<boolean | undefined>
  reason: (c: T, right: boolean) => string
  answer: T
  answerLead: string
  why: string[]
  nextLabel: string
}) {
  let missed = false
  let busy = false
  const ask = () =>
    setControls(
      ...o.choices.map((c) => ({ label: o.label(c), run: () => void pick(c) })),
      ...(missed ? [{ label: '答えを見る', style: 'quiet', run: () => void pick(o.answer, true) }] : []),
    )
  async function pick(c: T, reveal = false) {
    if (busy) return
    busy = true
    // 前の答えの ○× は、次の答えを押した瞬間に消す(W13)
    say('')
    why.hidden = true
    setControls()
    const right = await o.play(c)
    busy = false
    if (right === undefined) return
    showWhy(o.why)
    if (right || reveal) {
      say(`${reveal ? o.answerLead : verdict(true)}${o.reason(c, true)}`)
      setControls({ label: o.nextLabel, run: next })
      return
    }
    missed = true
    say(`${verdict(false)}${o.reason(c, false)}`)
    ask()
  }
  ask()
}

/* 2. 決まりのとおりに書いたのに、ゴールド会員の Cさんは 5% */
function predict(alive: Alive) {
  const board = new Board(written, [C])
  const actual = trace(written, C.fields).value
  setMission(MISSION.predict)
  quiz({
    choices: ['20%', '5%', '25%'],
    label: (c) => `${c}引き`,
    play: async (c) => ((await board.run(0, alive)) ? c === actual : undefined),
    reason: (c, right) =>
      right
        ? 'Cさんは会員でもあるので、1つ目の「会員」に当てはまって 5% に決まりました。20% の行は調べず、エラーも出ません。'
        : c === '20%'
          ? 'Cさんは会員でもあるので、上から順に調べると1つ目の「会員」に当てはまり、そこで 5% に決まります。20% の行は調べません。'
          : '動くのは、最初に当てはまった1か所だけです。Cさんは1つ目の「会員」で 5% に決まり、そのあとの行は調べていません。',
    answer: actual ?? '5%',
    answerLead: `答えは ${actual}引きでした。`,
    why: [
      'ゴールド会員は会員でもあるので、Cさんの「会員」は はい です。',
      '上から順に調べるので、1つ目の <code>if (会員)</code> に当てはまり、5% の行へ進みました。',
      '行き先が決まると、その並びの残り(else if から下)は調べずに、最後の } の下へ進みます。',
      'どの行も書き方は正しいので、エラーは出ません。コンピューターは書かれた順に調べただけです。',
    ],
    nextLabel: 'ほかの人なら？',
  })
}

/* 3. 20% の行に、たどり着く人はいるか */
function reach(alive: Alive) {
  const board = new Board(written, shoppers, { count: true })
  const twenty = board.bodyLines()[1]
  setMission(MISSION.reach)
  const sent = new Set<number>()
  const ask = () =>
    setControls(
      ...shoppers.map((p, k) => ({ label: `${p.name}で実行`, style: sent.has(k) ? 'quiet' : '', run: () => void go(k) })),
      ...(sent.size === shoppers.length ? [{ label: '直し方を選ぶ', run: next }] : []),
    )
  const go = async (k: number) => {
    setControls()
    say('')
    if (!(await board.run(k, alive))) return
    board.showCards()
    sent.add(k)
    if (sent.size === shoppers.length && deadLines(written, shoppers.map((p) => p.fields)).includes(twenty)) {
      board.note(twenty, 'だれも来ない', 'dead')
      say('20%引きの行には、だれも来ませんでした。Aさんはゴールドではなく、BさんとCさんは1つ目の「会員」で決まるからです。')
    }
    ask()
  }
  ask()
}

/* 4. 直し方を選ぶ。直したコードに3人を通して、決まりどおりかを見る */
function fix(alive: Alive) {
  let board = new Board(written, shoppers, { judge: true })
  setMission(MISSION.fix)
  const fits = (p: Program) => shoppers.every((s) => trace(p, s.fields).value === s.expect)
  quiz({
    choices: fixes,
    label: (f) => f.label,
    play: async (f) => {
      board = new Board(f.program, shoppers, { judge: true })
      for (let k = 0; k < shoppers.length; k++) if (!(await board.run(k, alive, 360))) return undefined
      board.showCards()
      return fits(f.program)
    },
    reason: (f) => f.why,
    answer: fixes.find((f) => fits(f.program))!,
    answerLead: `答えは「${fixes.find((f) => fits(f.program))!.label}」でした。`,
    why: [
      '上から順に調べて、最初に当てはまった所で決まります。',
      '「会員」はゴールド会員も含む広い条件です。広い条件が先にあると、その下の狭い条件(ゴールド)にはだれも来ません。',
      '狭い条件を先に置けば、狭い条件に当てはまる人はそこで決まり、残りの人だけが次へ進みます。',
      'if を2つに分けると、2つ目の if は1つ目で決まった人も調べます。その else はゴールドでない人みんなに当てはまるので、5% に決まったBさんも「なし」で上書きされます。',
      '&amp;&amp;(かつ)で2つ目の条件をくわしくしても、1つ目で決まった人は2つ目まで来ないので、結果は変わりません。',
    ],
    nextLabel: '初めて見るコードで探す',
  })
}

/* 5、6. 初めて見るコードで、だれもたどり着かない行を探す。行は、コードの中をタップして選ぶ */
function search(puzzle: Puzzle, alive: Alive, nextLabel: string) {
  const dead = deadLines(puzzle.program, puzzle.samples)
  let misses = 0
  let busy = false
  const board = new Board(puzzle.program, puzzle.people, { pick: (line) => void pick(line) })
  const bodies = board.bodyLines()
  const person = (line: number) => puzzle.intended[bodies.indexOf(line)]
  setMission(searchMission(puzzle))

  const ask = () =>
    act(
      'あると思ったら、その行をコードの中でタップします。',
      { label: 'どの行にもだれか来る', run: () => void none() },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void reveal() }] : []),
    )
  const start = () => {
    busy = true
    say('')
    why.hidden = true
    setControls()
    board.lockPicks(true)
    board.reset()
  }
  const miss = (text: string) => {
    misses += 1
    say(`${verdict(false)}${text}`)
    busy = false
    board.lockPicks(false)
    ask()
  }
  const finish = (lead: string) => {
    dead.forEach((line) => board.note(line, 'だれも来ない', 'dead'))
    say(lead + puzzle.right)
    setControls({ label: nextLabel, run: next })
  }
  /** その行のつもりで書いた人を通して、本当はどこへ行くかを見せる */
  const runFor = async (line: number) => {
    const k = person(line)
    if (!(await board.run(k, alive))) return null
    board.showCards()
    return k
  }
  const runAll = async () => {
    for (let k = 0; k < puzzle.people.length; k++) if (!(await board.run(k, alive, 360))) return false
    board.showCards()
    return true
  }
  const who = (k: number) => `${show(Object.keys(puzzle.people[k].fields)[0], Object.values(puzzle.people[k].fields)[0])}の${puzzle.people[k].name}`

  async function pick(line: number) {
    if (busy) return
    start()
    const k = await runFor(line)
    if (k === null) return
    if (dead.includes(line)) return finish(verdict(true))
    board.note(line, '来た', 'came')
    miss(`${who(k)}が、この行に来ました。`)
  }
  async function none() {
    if (busy) return
    start()
    if (!dead.length) {
      if (!(await runAll())) return
      return finish(verdict(true))
    }
    const k = await runFor(dead[0])
    if (k === null) return
    const landed = trace(puzzle.program, puzzle.people[k].fields).entered[0]
    miss(`${who(k)}は <code>${escape(board.lines[landed].plain.trim())}</code> の行に来ました。<code>${escape(board.lines[dead[0]].plain.trim())}</code> は、この人のために書いたはずの行です。`)
  }
  async function reveal() {
    if (busy) return
    start()
    if (!dead.length) {
      if (!(await runAll())) return
      return finish('答えは「どの行にもだれか来る」でした。')
    }
    if ((await runFor(dead[0])) === null) return
    finish(`答えは <code>${escape(board.lines[dead[0]].plain.trim())}</code> の行でした。`)
  }
  ask()
}

/* 7. 持ち帰るのは、質問ひとつ */
function closing() {
  code.replaceChildren()
  people.replaceChildren()
  code.hidden = true
  people.hidden = true
  setMission(MISSION.closing)
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes(
  [
    first,
    predict,
    reach,
    fix,
    (alive) => search(shipping, alive, 'もう1つ'),
    (alive) => search(ticket, alive, 'まとめ'),
    closing,
  ],
  {
    onEnter: () => {
      closeTerms()
      say('')
      setControls()
      why.hidden = true
      ending.hidden = true
      code.hidden = false
      people.hidden = false
      scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    },
  },
)
const next = () => flow.next()

flow.go(0)
