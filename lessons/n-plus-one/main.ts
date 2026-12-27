import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { TRIP_MS, oneByOne, seconds, stock, tally, together, type Program, type Step } from './sim.ts'

const mission = $('#mission')
const stage = $('#stage')
const code = $('#code')
const tripName = $('#trip-name')
const tripCount = $('#trip-count')
const tripTime = $('#trip-time')
const pageState = $('#page-state')
const cells = $('#cells')
const legend = $('#legend')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const ending = $('#ending')

/** 1回の問い合わせを見せる長さ。実際の5ミリ秒を、目で追える長さにのばす。動きを減らしているときは短くする(W31) */
const tripBeat = () => (calm ? 12 : 28)
/** DB に聞かない行は、手元ですぐ終わる。まとめて数を進めるときの、1回分の長さ */
const localBeat = () => (calm ? 10 : 24)

addTerms({
  db: {
    title: 'DB(データベース)',
    body: '<p>データをしまっておき、「この表のこの行を見せて」のような頼みを受ける専用のプログラムです。ふつう、アプリのサーバーとは別の場所で動いていて、頼むたびにネットワークを通って行き来します。</p>',
  },
  query: {
    title: '問い合わせ(クエリ)',
    body: '<p>DB に「このデータを返して」と頼むことです。DB には SQL という言葉で書いて送ります。送ってから返事が来るまで、アプリは待っています。</p><p>速い問い合わせでも、行って返ってくる時間が、1回ごとに必ずかかります。</p>',
  },
  for: {
    title: 'for',
    body: '<p>一覧の中身を1件ずつ取り出して、<code>{ }</code> の中を件数の数だけくり返す書き方です。中に書いた行は、1行でも件数の数だけ動きます。</p>',
  },
  await: {
    title: 'await',
    body: '<p>DB や別のサーバーからの返事が来るまで、次へ進まずに待つ、という印です。<code>await</code> の付いた行は、どこかに聞きに行っていることが多いです。</p>',
  },
  api: {
    title: 'API',
    body: '<p>別のプログラムやサーバーに、決まった形で頼みごとをする窓口です。ここでは、在庫を受け持つ別のサーバーに「この商品の在庫は？」と聞く窓口です。DB と同じく、聞くたびに行き来の時間がかかります。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下のコードとマスが動かない(W37) */
const MISSION = {
  watch: `注文の一覧ページのコードです。注文が10件のとき、ページを開くと、${term('db', 'DB')} に何回聞きに行くかを見てみます。`,
  grow: '半年たって、注文が100件になりました。コードは同じです。ページを開くと、DB に何回聞くでしょうか？',
  together: '顧客をまとめて1回で聞くように書き直しました。注文が1000件に増えたら、DB に何回聞くでしょうか？',
  find: '商品の一覧に、在庫の数を出すページです。商品が増えるほど、聞きに行く回数が増える行をタップしてください。',
  ending: 'コードを書けなくても、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))

/* ---------- 操作 ---------- */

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
      b.textContent = label
      b.className = style
      b.disabled = disabled
      b.onclick = run
      return b
    }),
  )
}
/** 動いているあいだ、ボタンを消さずに押せなくする */
const lockControls = (on: boolean) => controls.querySelectorAll('button').forEach((b) => (b.disabled = on))

/** 答えの理由や結果を、マスのすぐ下に要点だけ出す(W34)。下の操作欄に隠れるときは、隠れた分だけ送る */
const say = (text: string) => {
  closeTerms()
  voice.innerHTML = text
  if (text) revealAbove(voice, panel)
}

/* ---------- コード ---------- */

let lines: HTMLElement[] = []

/** コードを描く。pick を渡すと、数える行(for を含む)をタップして選べるようにする */
function renderCode(program: Program, pick?: (at: number) => void) {
  code.replaceChildren(
    ...program.lines.map((l, i) => {
      const li = document.createElement('li')
      li.className = 'line'
      // 聞きに行く行は、左にマスと同じ色の印を付ける。探す場面では、答えが分かってしまうので付けない
      if (l.tone && !pick) li.dataset.tone = l.tone
      const count = document.createElement('span')
      count.className = 'count'
      const choosable = pick && l.html !== '}' && !l.html.includes('画面に出す')
      const src = document.createElement(choosable ? 'button' : 'code')
      src.className = choosable ? 'src pick' : 'src'
      if (src instanceof HTMLButtonElement) {
        src.type = 'button'
        src.onclick = () => pick?.(i)
      }
      // コードは、このレッスンで書いた決まった文字だけ
      src.innerHTML = l.html
      const why = document.createElement('button')
      why.type = 'button'
      why.className = 'why'
      why.hidden = true
      why.setAttribute('aria-expanded', 'false')
      why.innerHTML = `?<span class="visually-hidden">(${i + 1}行目の意味)</span>`
      const note = document.createElement('p')
      note.className = 'explain'
      note.hidden = true
      note.innerHTML = l.explain
      why.onclick = () => {
        note.hidden = !note.hidden
        why.setAttribute('aria-expanded', String(!note.hidden))
      }
      li.append(count, src, why, note)
      return li
    }),
  )
  lines = [...code.querySelectorAll<HTMLElement>('.line')]
}
/** 動いた行の「?」を開けるようにする */
function openExplains(program: Program, runs: number[]) {
  lines.forEach((l, i) => ($('.why', l).hidden = !(runs[i] > 0 || !program.lines[i].counted)))
}
const setCount = (at: number, n: number) => {
  $('.count', lines[at]).textContent = n ? `${n}回` : ''
  lines[at].classList.toggle('ran', n > 0)
}
const light = (at: number | null) => lines.forEach((l, i) => l.classList.toggle('now', i === at))
const lockPicks = (on: boolean) => code.querySelectorAll<HTMLButtonElement>('.pick').forEach((b) => (b.disabled = on))

/* ---------- 問い合わせのマスと、かかった時間 ---------- */

function resetTrips(name: string, caption: string) {
  tripName.textContent = name
  tripCount.textContent = '0回'
  tripTime.textContent = seconds(0)
  pageState.textContent = ''
  pageState.className = 'page-state'
  cells.replaceChildren()
  cells.className = 'cells'
  cells.setAttribute('aria-label', '問い合わせはまだありません')
  legend.innerHTML = caption
}
function addCell(program: Program, step: Step, gray: boolean) {
  const c = document.createElement('i')
  c.className = `cell ${gray ? 'gray' : (program.lines[step.line].tone ?? 'loop')}`
  c.dataset.line = String(step.line)
  cells.append(c)
}
function showTrips(total: number) {
  tripCount.textContent = `${total}回`
  tripTime.textContent = seconds(total * TRIP_MS)
}

/**
 * ページを開く。コードを上から動かし、行ごとの回数、問い合わせのマス、かかった時間を増やしていく。
 * 光らせる行は、待ち時間のかかる行(聞きに行く行)と、手元で続けて何回も動く行だけ。
 * 1回ごとに行を行き来して光らせると、点滅のようになるため(W28)
 */
async function openPage(program: Program, n: number, alive: Alive, gray = false) {
  const { steps } = tally(program, n)
  const runs = program.lines.map(() => 0)
  let total = 0
  lines.forEach((_, i) => setCount(i, 0))
  pageState.textContent = '読み込み中'
  pageState.className = 'page-state loading'
  let batch = 0
  for (let k = 0; k < steps.length; k++) {
    const s = steps[k]
    runs[s.line] += 1
    if (program.lines[s.line].counted) setCount(s.line, runs[s.line])
    if (s.trip) {
      light(s.line)
      total += 1
      addCell(program, s, gray)
      showTrips(total)
      if (!(await sleep(tripBeat(), alive))) return null
      continue
    }
    const next = steps[k + 1]
    if (next && next.line === s.line) {
      // 手元で何回も続けて動く行は、少しずつまとめて数を進める
      light(s.line)
      batch += 1
      if (batch % Math.max(1, Math.ceil(n / 20)) === 0 && !(await sleep(localBeat(), alive))) return null
    }
  }
  light(null)
  pageState.textContent = '開きました'
  pageState.className = 'page-state open'
  cells.setAttribute('aria-label', `問い合わせ ${total}回`)
  return { runs, total }
}

/* ---------- 場面 ---------- */

const LEGEND = {
  db: `1マスが1回の${term('query')}です(聞いて返事が来るまで約5ミリ秒)。`,
  both: `1マスが、DB か ${term('api', 'API')} への1回の問い合わせです(約5ミリ秒)。`,
}

function showStage(program: Program, name = 'DB に聞いた回数', caption = LEGEND.db) {
  stage.hidden = false
  renderCode(program)
  resetTrips(name, caption)
}

/** 1. 注文10件で開く。11回聞くが、すぐ開く */
function sceneWatch(alive: Alive) {
  showStage(oneByOne)
  mission.innerHTML = MISSION.watch
  const go = async () => {
    say('')
    lockControls(true)
    const r = await openPage(oneByOne, 10, alive)
    if (!r) return
    openExplains(oneByOne, r.runs)
    say(`3行目は ${term('for')} の中にあるので、注文の数だけ DB に聞きました。どの1回も5ミリ秒ほどなので、ページはすぐに開きます。`)
    setControls({ label: '注文が100件になると', run: () => flow.next() })
  }
  setControls({ label: 'ページを開く(注文10件)', run: () => void go() })
}

interface Option {
  label: string
  right: boolean
  why: string
}
/** 開く前に、何回聞くかを選び、本当に開いて確かめる */
function predict(alive: Alive, setup: { program: Program; n: number; text: string; options: Option[]; next: string }) {
  showStage(setup.program)
  mission.innerHTML = setup.text
  let answered = false
  const buttons = (picked?: Option) =>
    setControls(
      ...setup.options.map((o) => ({ label: o.label, style: `num${o === picked ? ' picked' : ''}`, run: () => void choose(o) })),
      ...(answered ? [{ label: setup.next, style: 'next', run: () => flow.next() }] : []),
    )
  const choose = async (o: Option) => {
    say('')
    buttons(o)
    lockControls(true)
    resetTrips('DB に聞いた回数', LEGEND.db)
    const r = await openPage(setup.program, setup.n, alive)
    if (!r) return
    openExplains(setup.program, r.runs)
    answered = true
    buttons(o)
    say(`${verdict(o.right)}${o.why}`)
  }
  buttons()
}

/** 4. ほかのコードで、件数の分だけ聞きに行く行を探す */
function sceneFind(alive: Alive) {
  const RIGHT = 3
  const N = 50
  stage.hidden = false
  mission.innerHTML = MISSION.find
  let opened: { runs: number[]; total: number } | null = null
  let misses = 0
  let busy = false
  const reset = () => resetTrips('DB と API に聞いた回数', LEGEND.both)
  renderCode(stock, (at) => void pick(at))
  reset()

  const lock = (on: boolean) => {
    busy = on
    lockPicks(on)
    lockControls(on)
  }
  const choices = () =>
    setControls(
      { label: `ページを開く(商品${N}件)`, run: () => void open() },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void pick(RIGHT, true) }] : []),
    )
  const highlight = (at: number | null) => {
    cells.classList.toggle('picking', at !== null)
    cells.querySelectorAll<HTMLElement>('.cell').forEach((c) => c.classList.toggle('lit', Number(c.dataset.line) === at))
    lines.forEach((l, i) => l.classList.toggle('picked', i === at))
  }
  async function open() {
    if (busy) return
    say('')
    highlight(null)
    lock(true)
    reset()
    opened = await openPage(stock, N, alive, true)
    if (!opened) return
    lock(false)
    say('行をタップすると、その行が聞きに行った分のマスが光ります。')
  }
  async function pick(at: number, reveal = false) {
    if (busy) return
    say('')
    highlight(null)
    if (!opened) {
      lock(true)
      reset()
      opened = await openPage(stock, N, alive, true)
      if (!opened) return
      lock(false)
    }
    highlight(at)
    if (at === RIGHT) {
      openExplains(stock, opened.runs)
      lockPicks(true)
      say(
        `${reveal ? '答えは4行目でした。' : verdict(true)}${term('await')} の付いた関数「在庫を調べる」の中で、在庫の ${term('api', 'API')} に商品1件ずつ聞いていました。商品が増えるほど、聞く回数も増えます。`,
      )
      setControls({ label: 'まとめ', run: () => flow.next() })
      return
    }
    misses += 1
    say(
      verdict(false) +
        (at === 0
          ? '1行目が聞いたのは、一覧を取る1回だけです。商品が増えても1回のままです。'
          : at === 1
            ? 'for そのものは、どこにも聞きに行きません。中のどの行が聞いているかを見ます。'
            : `この行は${N}回動きますが、手元で値段を比べるだけで、どこにも聞いていません。`),
    )
    choices()
  }
  choices()
}

/** 5. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes(
  [
    sceneWatch,
    (alive) =>
      predict(alive, {
        program: oneByOne,
        n: 100,
        text: MISSION.grow,
        next: 'まとめて聞くと？',
        options: [
          { label: '11回', right: false, why: 'コードが同じでも、for の中の3行目は注文の数だけ動きます。100件なら101回です。' },
          { label: '100回', right: false, why: 'for の中の100回に、1行目で一覧を取る1回が加わって101回です。' },
          {
            label: '101回',
            right: true,
            why: '一覧を取る1回に、for の中の100回が加わりました。1回ずつは速くても、合わせるとページが開くまで0.5秒かかります。',
          },
        ],
      }),
    (alive) =>
      predict(alive, {
        program: together,
        n: 1000,
        text: MISSION.together,
        next: 'ほかのコードで探す',
        options: [
          { label: '1回', right: false, why: '注文の一覧を取る1回と、顧客をまとめて取る1回で、2回です。' },
          {
            label: '2回',
            right: true,
            why: '一覧で1回、顧客をまとめて1回です。for は1000回まわっても、手元に届いた顧客たちから取り出すだけで、DB には聞きません。',
          },
          { label: '1001回', right: false, why: 'for は1000回まわりますが、5行目は手元に届いた顧客たちから取り出すだけです。DB に聞いたのは2回でした。' },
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
      stage.hidden = true
      code.replaceChildren()
      cells.replaceChildren()
      ending.hidden = true
    },
  },
)

flow.go(0)
