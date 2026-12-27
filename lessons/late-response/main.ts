import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { ASKS, END, count, moments, stateAt, type Fix, type Line, type Run, type Status } from './race.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const askLine = $('#ask')
const panel = $('.panel')
const stage = $('#stage')
const typed = $('#typed')
const list = $('#list')
const hits = $('#hits')
const lanesBox = $('#lanes')
const codeBox = $('#code-box')
const code = $('#code')
const ending = $('#ending')

addTerms({
  server: {
    title: 'サーバー',
    body: '<p>アプリから頼まれた仕事をして、結果を返すプログラムです(それが動く機械もこう呼びます)。ここでは、駅や地名の候補を探して返します。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>アプリからサーバーへ送る依頼です。ここでは「この文字で始まる駅や地名を探してください」という中身です。</p><p>サーバーからの返事はレスポンスと呼びます。</p>',
  },
  suggest: {
    title: '候補(サジェスト)',
    body: '<p>打っている途中で、続きの言葉の候補を一覧で出す仕組みです。打つたびに、そこまでの文字で探し直します。</p>',
  },
  await: {
    title: 'await',
    body: '<p>返事が届くまで、そのコードの続きを止めて待つ書き方です。止まるのはそのコードだけで、画面やほかの処理は動き続けます。</p><p>だから待っているあいだにも次の文字を打てて、同じコードがもう1つ動き出します。</p>',
  },
  abort: {
    title: '取り消す',
    body: '<p>頼んだ検索の返事を、もう待たないことにします。ブラウザでは AbortController の abort() を使います。</p><p>取り消した検索の await はエラーになり、一覧に出す行までは進みません。</p>',
  },
})

/** 場面ごとの、上の文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が上下に動かない(W37) */
const MISSION = {
  type: `駅や地名を探すアプリです。1文字打つたびに、${term('suggest', '候補')}の検索を${term('server', 'サーバー')}に頼みます。`,
  race: `1文字ごとに検索の${term('request', 'リクエスト')}が出ていました。「東」に当てはまる候補は1,240件、「東京」は38件です。`,
  check: '一覧に出すコードに1行足して直します。どの1行なら、古い返事で上書きされないでしょうか？',
  abort: `別の直し方です。次の文字を打ったら、前の検索を${term('abort', '取り消す')}ようにしました。`,
  ending: '画面が続けて何かを頼んでいたら、こう聞いてみましょう。',
}
steadyText(mission, Object.values(MISSION))

const ASK = {
  race: '先に頼んだ「東」と、あとに頼んだ「東京」。先に返事が届くのは？',
  abort: '「東」の返事は、どうなるでしょうか？',
}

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
/** 動いているあいだは、答えのボタンを消さずに押せなくする */
const lockControls = () => controls.querySelectorAll('button').forEach((b) => (b.disabled = true))
/** ボタンのすぐ上の短い問い(40字まで) */
function ask(text: string) {
  askLine.textContent = text
  askLine.hidden = !text
}
/** 理由や結果を、変わった絵のすぐ下に出す(W34)。下に貼りついた操作の裏に隠れたときだけ、隠れた分だけ送る(W27) */
function say(html: string) {
  closeTerms()
  voice.innerHTML = html
  revealAbove(voice, panel)
}

/* ---------- 時間の帯 ---------- */

/** 検索ごとの色。「東」は a、「東京」は b。帯、一覧の枠、コードの札で同じにする */
const COLOR = ['a', 'b']
const pct = (t: number) => `${(Math.max(0, Math.min(END, t)) / END) * 100}%`

interface Lane {
  bar: HTMLElement
  hold: HTMLElement
  mark: HTMLElement
}
let lanes: Lane[] = []
let now: HTMLElement
function buildLanes() {
  lanesBox.replaceChildren()
  const heads = ASKS.map((a, i) => {
    const head = document.createElement('p')
    head.className = `lane-head ${COLOR[i]}`
    head.innerHTML = `<b>「${a.text}」</b><small>${count(a.count)}</small>`
    return head
  })
  const ticks = document.createElement('div')
  ticks.className = 'ticks'
  ticks.setAttribute('aria-hidden', 'true')
  for (const s of [0, 1, 2]) {
    const tick = document.createElement('span')
    tick.textContent = `${s}秒`
    tick.style.top = pct(s)
    ticks.append(tick)
  }
  const track = document.createElement('div')
  track.className = 'track'
  lanes = ASKS.map((_, i) => {
    const lane = document.createElement('div')
    lane.className = `lane ${COLOR[i]}`
    const bar = document.createElement('span')
    bar.className = 'bar'
    const hold = document.createElement('span')
    hold.className = 'hold'
    const mark = document.createElement('span')
    mark.className = 'mark'
    lane.append(bar, hold, mark)
    track.append(lane)
    return { bar, hold, mark }
  })
  now = document.createElement('span')
  now.className = 'now'
  now.setAttribute('aria-hidden', 'true')
  track.append(now)
  lanesBox.append(document.createElement('span'), ...heads, ticks, track)
}
buildLanes()

/** 足した1行にいるあいだの札 */
const HOLDING: Record<Fix, string> = { none: '', abort: '', wait: '待っている', clear: '空にした', check: '確かめている' }
const MARK: Record<Status, string> = { idle: '', flying: '', arrived: '', shown: '一覧に出した', dropped: '捨てた', cancelled: '取り消した' }

/* ---------- コード ---------- */

interface CodeLine {
  key: Line | 'read' | 'abort'
  src: string
  why: string
  added?: boolean
}
const READ: CodeLine = { key: 'read', src: 'const 文字 = 入力欄.value', why: '打った瞬間の入力欄の文字を「文字」に取っておきます。' }
const AWAIT: CodeLine = {
  key: 'await',
  src: 'const 候補 = await 検索(文字)',
  why: `その文字で検索をサーバーに頼み、${term('await')}で返事を待ちます。待っているあいだに次の文字を打つと、同じコードがもう1つ動き出します。`,
}
const SHOW: CodeLine = { key: 'show', src: '一覧に出す(候補)', why: '届いた候補で一覧を書きかえます。前に出ていた候補は消えます。' }
const ABORT: CodeLine = {
  key: 'abort',
  src: '前の検索を取り消す()',
  why: '前の文字で頼んだ検索の返事がまだ届いていなければ、もう待たないことにします。実際には AbortController の abort() を使います。',
  added: true,
}
/** 足す1行の候補 */
const SLOT: Record<'wait' | 'clear' | 'check', CodeLine> = {
  wait: { key: 'slot', src: 'await 待つ(0.5)', why: '0.5秒待ってから、次の行へ進みます。', added: true },
  clear: { key: 'slot', src: '一覧を空にする()', why: '一覧をいったん空にしてから、次の行へ進みます。', added: true },
  check: {
    key: 'slot',
    src: 'if (文字 !== 入力欄.value) return',
    why: '頼んだときの文字と、今の入力欄の文字が違えば、return でここで終わります。古い返事を捨てるということです。',
    added: true,
  },
}
const EMPTY_SLOT: CodeLine = { key: 'slot', src: '', why: '' }

function showCode(lines: CodeLine[]) {
  codeBox.hidden = false
  code.replaceChildren(
    ...lines.map((l, i) => {
      const li = document.createElement('li')
      li.className = `line${l.added ? ' added' : ''}${l.key === 'slot' && !l.src ? ' empty' : ''}`
      li.dataset.key = l.key
      const src = document.createElement('code')
      src.className = 'src'
      src.textContent = l.src || 'ここに1行足す'
      const chips = document.createElement('span')
      chips.className = 'chips'
      li.append(src, chips)
      if (l.why) {
        const explain = document.createElement('details')
        explain.className = 'explain'
        explain.innerHTML = `<summary aria-label="${i + 1}行目の意味">?</summary><p>${l.why}</p>`
        li.append(explain)
      }
      return li
    }),
  )
}

/* ---------- 描く ---------- */

/** 時刻 t のようすを、スマホ、時間の帯、コードの札に描く */
function draw(fix: Fix, t: number) {
  const s = stateAt(fix, t)
  // スマホ
  typed.textContent = s.input
  typed.classList.toggle('blank', !s.input)
  if (!s.input) typed.textContent = '駅や地名'
  const shown = ASKS.find((a) => a.text === s.list)
  const from = shown ? COLOR[ASKS.indexOf(shown)] : ''
  list.dataset.from = from
  list.replaceChildren(
    ...[0, 1, 2].map((k) => {
      const li = document.createElement('li')
      const item = shown?.items[k]
      if (item) {
        const b = document.createElement('b')
        b.textContent = shown.text
        li.append(b, item.slice(shown.text.length))
      }
      return li
    }),
  )
  hits.textContent = shown ? count(shown.count) : ''
  // 時間の帯
  now.style.top = pct(t)
  now.hidden = t < 0
  s.runs.forEach((r, i) => drawLane(lanes[i], r, fix))
  // コードの札
  if (!codeBox.hidden) {
    code.querySelectorAll('.chips').forEach((c) => c.replaceChildren())
    s.runs.forEach((r, i) => {
      if (!r.line || r.status === 'idle') return
      const lane = code.querySelector(`[data-key="${r.line}"] .chips`)
      if (!lane) return
      const chip = document.createElement('span')
      chip.className = `chip ${COLOR[i]} ${r.status}`
      chip.textContent = `${r.status === 'cancelled' || r.status === 'dropped' ? '✕' : ''}${r.text}`
      lane.append(chip)
    })
    // 今動いている行を光らせる(待っている行と、止まった行は光らせない)
    code.querySelectorAll('.line').forEach((li) => li.classList.remove('hit'))
    for (const r of s.runs) if (r.status === 'arrived') code.querySelector('[data-key="slot"]')?.classList.add('hit')
  }
}
function drawLane(lane: Lane, r: Run, fix: Fix) {
  const on = r.status !== 'idle'
  lane.bar.hidden = !on
  lane.bar.style.top = pct(r.at)
  lane.bar.style.height = `calc(${pct(r.end)} - ${pct(r.at)})`
  lane.bar.className = `bar ${r.status}`
  const held = r.hold !== undefined && r.hold > r.end
  lane.hold.hidden = !held
  if (held) {
    lane.hold.style.top = pct(r.end)
    lane.hold.style.height = `calc(${pct(r.hold!)} - ${pct(r.end)})`
  }
  const text = r.status === 'arrived' ? HOLDING[fix] : MARK[r.status]
  lane.mark.textContent = text
  lane.mark.hidden = !text
  lane.mark.className = `mark ${r.status}`
  lane.mark.style.top = pct(held ? r.hold! : r.end)
}

/** 時間を進めて見せる。動きを減らしているときは、何かが変わる時刻だけを順に見せる(待ち時間を長くしない。W31) */
const STEP = 0.04
async function play(fix: Fix, alive: Alive) {
  if (calm) {
    for (const t of [...moments(fix), END]) {
      draw(fix, t)
      if (!(await sleep(230, alive))) return false
    }
    return true
  }
  const steps = Math.round(END / STEP)
  for (let k = 0; k <= steps; k++) {
    draw(fix, k * STEP)
    if (!(await sleep(STEP * 1000, alive))) return false
  }
  draw(fix, END)
  return true
}

/* ---------- 場面 ---------- */

/** 1. お客さんの画面だけを見る。一覧が、いったん「東京」になってから「東」に戻る */
function sceneType(alive: Alive) {
  mission.innerHTML = MISSION.type
  stage.classList.remove('open')
  draw('none', -1)
  const typeIt = async () => {
    lockControls()
    say('')
    draw('none', -1)
    if (!(await play('none', alive))) return
    say('入力欄は「東京」のままなのに、一覧は一度「東京」の候補になったあと、「東」の候補に戻りました。')
    setControls({ label: 'もう一度打つ', style: 'quiet', run: () => void typeIt() }, { label: '画面の外を見る', run: () => flow.next() })
  }
  setControls({ label: '「東京」と打つ', run: () => void typeIt() })
}

/** 2. 画面の外の時間を見る。あとに頼んだ「東京」の返事が、先に届く */
function sceneRace(alive: Alive) {
  mission.innerHTML = MISSION.race
  stage.classList.add('open')
  draw('none', -1)
  ask(ASK.race)
  let misses = 0
  const options = () =>
    setControls(
      { label: '「東」', run: () => void choose(false) },
      { label: '「東京」', run: () => void choose(true) },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void choose(true, true) }] : []),
    )
  const choose = async (right: boolean, reveal = false) => {
    lockControls()
    say('')
    draw('none', -1)
    if (!(await play('none', alive))) return
    if (right) {
      say(`${reveal ? '答えは「東京」です。' : verdict(true)}「東」は候補が多く、探すのに時間がかかりました。返事は、頼んだ順に届くとは限りません。`)
      ask('')
      setControls({ label: 'コードを見る', run: () => flow.next() })
      return
    }
    misses += 1
    say(`${verdict(false)}あとに頼んだ「東京」の返事が先に届き、遅れて届いた「東」の返事が一覧を上書きしました。`)
    options()
  }
  options()
}

/** 3. 足す1行を選ぶ。今の入力と同じか確かめれば、古い返事を捨てられる */
function sceneCheck(alive: Alive) {
  mission.innerHTML = MISSION.check
  stage.classList.add('open')
  showCode([READ, AWAIT, EMPTY_SLOT, SHOW])
  draw('none', -1)
  let misses = 0
  const WHY = {
    wait: 'どちらも0.5秒遅れて出るだけで、最後に一覧を書きかえるのは「東」のままです。',
    clear: '空にしても、遅れて届いた「東」の候補で、また書きかわりました。',
    check: '「東」の返事が届いたとき、入力欄はもう「東京」だったので、一覧に出さずに捨てました。',
  }
  const options = () =>
    setControls(
      { label: '出す前に0.5秒待つ', run: () => void choose('wait') },
      { label: '空にしてから出す', run: () => void choose('clear') },
      { label: '今の入力と同じ文字か確かめる', run: () => void choose('check') },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void choose('check', true) }] : []),
    )
  const choose = async (fix: 'wait' | 'clear' | 'check', reveal = false) => {
    lockControls()
    say('')
    showCode([READ, AWAIT, SLOT[fix], SHOW])
    draw(fix, -1)
    // 背の低い画面では、コードの札が下の操作欄に隠れる。隠れた分だけ送ってから動かす
    revealAbove(codeBox, panel)
    if (!(await play(fix, alive))) return
    const right = fix === 'check'
    say(`${reveal ? '答えは「今の入力と同じ文字か確かめる」です。' : verdict(right)}${WHY[fix]}`)
    if (right) {
      setControls({ label: '別の直し方', run: () => flow.next() })
      return
    }
    misses += 1
    options()
  }
  options()
}

/** 4. 次の文字を打ったら、前の検索を取り消す。「東」の返事は、もう待たない */
function sceneAbort(alive: Alive) {
  mission.innerHTML = MISSION.abort
  stage.classList.add('open')
  showCode([ABORT, READ, AWAIT, SHOW])
  draw('abort', -1)
  ask(ASK.abort)
  let misses = 0
  type Pick = 'late' | 'drop' | 'gone'
  const WHY: Record<Pick, string> = {
    late: '「京」を打った時点で取り消したので、遅れて一覧を書きかえることはありません。',
    drop: '届いてから捨てるのは、1つ前の直し方です。取り消すと、返事を待つこと自体をやめます。',
    gone: '「京」を打った時点で、「東」の検索の返事を待つのをやめました。一覧に出す行まで進みません。',
  }
  const options = () =>
    setControls(
      { label: '届いて上書きする', run: () => void choose('late') },
      { label: '届くが出さない', run: () => void choose('drop') },
      { label: 'スマホはもう待たない', run: () => void choose('gone') },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void choose('gone', true) }] : []),
    )
  const choose = async (pick: Pick, reveal = false) => {
    lockControls()
    say('')
    draw('abort', -1)
    revealAbove(codeBox, panel)
    if (!(await play('abort', alive))) return
    const right = pick === 'gone'
    say(`${reveal ? '答えは「スマホはもう待たない」です。' : verdict(right)}${WHY[pick]}`)
    if (right) {
      ask('')
      setControls({ label: 'まとめ', run: () => flow.next() })
      return
    }
    misses += 1
    options()
  }
  options()
}

/** 5. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  stage.hidden = true
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneType, sceneRace, sceneCheck, sceneAbort, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    ask('')
    setControls()
    stage.hidden = false
    codeBox.hidden = true
    code.replaceChildren()
    ending.hidden = true
  },
})

flow.go(0)
