import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  ABSENT,
  HALF_SECONDS,
  MACHINE_PER_SECOND,
  NAMES,
  SCAN_SECONDS,
  TARGET,
  duration,
  halfPath,
  halfSteps,
  people,
  randomPages,
  scanCount,
  scanSteps,
  times,
  type Side,
} from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const book = $('#book')
const pages = $('#pages')
const tally = $('#tally')
const race = $('#race')
const ending = $('#ending')

/** 1コマを見せる長さ。動きを減らしているときは、短くする(待ち時間を長くしない。W31) */
const beat = (ms: number) => (calm ? Math.min(ms, 40) : ms)

addTerms({
  algorithm: {
    title: 'アルゴリズム',
    body: '<p>答えにたどり着くための、はっきり決まった手順です。どの順に何をするか、いつ終えるかが、迷わないように決まっています。</p><p>同じ答えにたどり着くアルゴリズムは、ふつういくつもあり、どれを選ぶかで、かかる時間が大きく変わります。</p>',
  },
  linear: {
    title: '線形探索',
    body: '<p>先頭から1つずつ順に見ていき、見つかったら終える探し方です。並んでいない名簿でも使えます。</p><p>人数が2倍になると、見る回数もいちばん多いときで2倍になります。</p>',
  },
  binary: {
    title: '二分探索',
    body: '<p>残りの真ん中を開き、探す名前がそれより前か後ろかで、残りを半分にしぼっていく探し方です。</p><p>名簿があいうえお順に並んでいるから使えます。並んでいなければ、前か後ろかを決められません。</p>',
  },
  cost: {
    title: '1回にかかる時間',
    body: '<p>1人目から順に見るときは、次の名前に目を移すだけです。真ん中から探すときは、残りの真ん中を探して開き、前か後ろかを決めるので、1回の手間が大きくなります。</p><p>ここでは、人が手で探すとして1秒と7秒にしました。仕組みを見せるために決めた数です。</p>',
  },
  complexity: {
    title: '計算量',
    body: '<p>量が増えたときに、手順の回数や時間がどう伸びるかのことです。</p><p>1人目から順に見る手順は、人数に比例して伸びます。真ん中を開いてしぼる手順は、人数が2倍になっても1回増えるだけです。機械の速さを変えても、この伸び方は変わりません。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の名簿や棒が動かない(W37) */
const MISSION = {
  scan: `あいうえお順に並んだ16人の名簿から、しみずさんを探します。まずは${term('linear')}で、1人目から順に見ていきます。`,
  half: `今度は${term('binary')}で、残りの真ん中を開いていきます。しみずさんは、開いたページの人より前ですか、後ろですか？`,
  race: `人が手で、いちばん後ろのわたなべさんを探します。${term('cost')}は、手順によって違います。どちらが早く終わるでしょうか？`,
  grow: '名簿の人数を100倍の1万人にします。真ん中を開いてしぼる手順では、開く回数はどうなるでしょうか？',
  growMore: 'さらに100倍ずつ増やして、2つの手順の時間の伸び方を比べます。',
  machine: '1人目から順に見る手順を、1万倍速い機械にやらせます。人数を100倍の1億人にすると、どちらが早く終わるでしょうか？',
  mustEnd: 'アルゴリズムと呼べるのは、いつか必ず終わる手順です。名簿にいない、もりさんを探すとき、いつまでも終わらない手順はどれでしょうか？',
  ending: '試すときの少ない量では、どの手順も一瞬で終わります。だから、こう聞いてみてください。',
}
steadyText(mission, Object.values(MISSION))
const setMission = (key: keyof typeof MISSION) => {
  closeTerms()
  mission.innerHTML = MISSION[key]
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
/** 答えの理由や結果を、変わった名簿や棒のすぐ下に、要点だけ出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- 名簿 ---------- */

/** 開いたページだけ、名前が見える。見たページは名前を残して薄くする */
function drawBook(target: string) {
  book.hidden = false
  $('#book-target').textContent = target
  pages.innerHTML = NAMES.map(
    (_, i) => `<li class="page" data-i="${i}" aria-label="${i + 1}人目"><span class="name"></span><span class="no" aria-hidden="true">${i + 1}</span></li>`,
  ).join('')
}
const page = (i: number) => $(`.page[data-i="${i}"]`, pages)
/** ページを開いて、名前を見せる */
function open(i: number) {
  pages.querySelectorAll('.now').forEach((p) => p.classList.remove('now'))
  const p = page(i)
  $('.name', p).textContent = NAMES[i]
  p.setAttribute('aria-label', `${i + 1}人目 ${NAMES[i]}`)
  p.classList.add('now', 'seen')
}
/** もう探さないページ(二分探索で捨てた半分) */
function drop(from: number, to: number) {
  for (let i = from; i <= to; i++) page(i).classList.add('out')
}
const clearMarks = () => pages.querySelectorAll('.wrong, .miss').forEach((p) => p.classList.remove('wrong', 'miss'))

interface Row {
  key: string
  label: string
  value: string
}
function drawTally(rows: Row[]) {
  tally.innerHTML = rows.map((r) => `<p class="row ${r.key}"><span>${r.label}</span><b>${r.value}</b></p>`).join('')
}

/* ---------- かかる時間の棒 ---------- */

interface Lane {
  speed: string
  /** 今までに数えた回数と、かかった時間(秒) */
  steps: number
  seconds: number
  /** 1回にかかる時間(秒)。棒の目盛りに使う */
  per: number
  done: boolean
}
/** 端から端までを scale 秒として、2つの棒を描く。収まらない棒には、何倍かの札を付ける */
function drawRace(amount: string, scale: number, lanes: { scan: Lane; half: Lane }) {
  race.hidden = false
  $('#race-amount').textContent = amount
  $('#race-scale').textContent = `端から端まで ${duration(scale)}`
  for (const [key, lane] of Object.entries(lanes)) {
    const box = $(`#lane-${key}`)
    $('.speed', box).textContent = lane.speed
    const track = $('.track', box)
    const fill = $('.fill', track)
    const ratio = lane.seconds / scale
    fill.style.width = `${Math.min(ratio, 1) * 100}%`
    // 1回ずつの区切り。細かすぎて見えないときは描かない
    const seg = (lane.per / scale) * track.clientWidth
    fill.style.setProperty('--seg', seg >= 5 ? `${seg}px` : '0px')
    track.classList.toggle('overflow', ratio > 1)
    $('.over', track).textContent = ratio > 1 ? `→ この幅の${times(ratio)}` : ''
    $('.steps', box).textContent = `${lane.steps.toLocaleString('ja-JP')}回`
    $('.time', box).textContent = duration(lane.seconds)
    box.classList.toggle('done', lane.done)
  }
}
const finished = (steps: number, per: number, speed: string): Lane => ({ speed, steps, seconds: steps * per, per, done: true })

/* ---------- 場面 ---------- */

/** 1. 1人目から順に見る */
function sceneScan(alive: Alive) {
  setMission('scan')
  drawBook(TARGET)
  drawTally([{ key: 'scan', label: '1人目から順に見る', value: '0回' }])
  const count = scanCount(NAMES, TARGET)
  setControls({
    label: '1人目から順に見る',
    run: async () => {
      setControls()
      for (let i = 0; i < count; i++) {
        open(i)
        drawTally([{ key: 'scan', label: '1人目から順に見る', value: `${i + 1}回` }])
        if (!(await sleep(beat(230), alive))) return
      }
      page(count - 1).classList.add('found')
      say('しみずさんが見つかりました。名簿が長くなれば、見る回数もその分だけ増えます。')
      setControls({ label: 'ほかの手順で探す', run: () => flow.next() })
    },
  })
}

const kana = (name: string) => `「${name[0]}」`
const SIDE_LABEL: Record<Side, string> = { before: '前にいる', after: '後ろにいる', here: 'この人' }

/** 2. 真ん中を開いてしぼる。前か後ろかを、学ぶ人が決める */
function sceneHalf(alive: Alive) {
  setMission('half')
  drawBook(TARGET)
  const path = halfPath(NAMES, TARGET)
  let step = 0
  let misses = 0
  let busy = false
  const rows = () =>
    drawTally([
      { key: 'scan done', label: '1人目から順に見る', value: `${scanCount(NAMES, TARGET)}回` },
      { key: 'half', label: '真ん中を開いてしぼる', value: `${step + 1}回` },
    ])
  open(path[0].opened)
  rows()

  const choices = () =>
    setControls(
      ...(['before', 'after', 'here'] as Side[]).map((s) => ({ label: SIDE_LABEL[s], run: () => void choose(s) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet full', run: () => void choose(path[step].side, true) }] : []),
    )
  choices()

  async function choose(picked: Side, reveal = false) {
    if (busy) return
    say('')
    clearMarks()
    const now = path[step]
    const name = NAMES[now.opened]
    if (picked !== now.side) {
      misses += 1
      const lo = step ? path[step - 1].lo : 0
      const hi = step ? path[step - 1].hi : NAMES.length - 1
      if (picked === 'here') {
        page(now.opened).classList.add('miss')
        say(`${verdict(false)}開いたのは、${name}さんです。`)
      } else {
        // 選んだ半分を残すと、しみずさんのいないところを探すことになる
        const keep = picked === 'before' ? [lo, now.opened - 1] : [now.opened + 1, hi]
        for (let i = keep[0]; i <= keep[1]; i++) page(i).classList.add('wrong')
        if (keep[0] > keep[1]) page(now.opened).classList.add('miss')
        say(
          now.side === 'here'
            ? `${verdict(false)}開いたページが、しみずさんです。`
            : `${verdict(false)}${kana(TARGET)}は${kana(name)}より${now.side === 'after' ? '後ろ' : '前'}です。赤い枠の半分を残すと、しみずさんのいないところを探すことになります。`,
        )
      }
      choices()
      return
    }
    const head = reveal ? `答えは「${SIDE_LABEL[now.side]}」でした。` : verdict(true)
    if (now.side === 'here') {
      page(now.opened).classList.add('found')
      setControls()
      say(`${head}1人目からとは違う手順で、同じ答えにたどり着きました。答えにたどり着く、はっきりした手順のことを${term('algorithm')}といいます。`)
      setControls({ label: 'かかる時間を比べる', run: () => flow.next() })
      return
    }
    busy = true
    setControls()
    if (now.side === 'after') drop(step ? path[step - 1].lo : 0, now.opened)
    else drop(now.opened, step ? path[step - 1].hi : NAMES.length - 1)
    say(`${head}${kana(TARGET)}は${kana(name)}より${now.side === 'after' ? '後ろなので、前' : '前なので、後ろ'}の半分はもう見なくてよくなりました。`)
    if (!(await sleep(beat(700), alive))) return
    step += 1
    misses = 0
    open(path[step].opened)
    rows()
    busy = false
    choices()
  }
}

interface Option {
  label: string
  right: boolean
  why: string
}
/** 先に選んでから、本当に動かして確かめる。外したら同じ場面で選び直せる */
function ask(options: Option[], run: () => Promise<boolean>, after: (right: boolean) => void, style = '') {
  const choose = async (o: Option) => {
    setControls()
    say('')
    if (!(await run())) return
    say(`${verdict(o.right)}${o.why}`)
    after(o.right)
  }
  setControls(...options.map((o) => ({ label: o.label, style, run: () => void choose(o) })))
}
const again = { label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }

const HAND_SCAN = `人の手 1回${SCAN_SECONDS}秒`
const HAND_HALF = `人の手 1回${HALF_SECONDS}秒`

/** 3. 16人なら、どちらが早いか。2つの手順を同時に走らせる */
function sceneRace(alive: Alive) {
  setMission('race')
  const n = NAMES.length
  const scanTotal = scanSteps(n) * SCAN_SECONDS
  const halfTotal = halfSteps(n) * HALF_SECONDS
  const scale = Math.max(scanTotal, halfTotal)
  const at = (t: number) => ({
    scan: { speed: HAND_SCAN, steps: Math.min(Math.ceil(t / SCAN_SECONDS), scanSteps(n)), seconds: Math.min(t, scanTotal), per: SCAN_SECONDS, done: t >= scanTotal },
    half: { speed: HAND_HALF, steps: Math.min(Math.ceil(t / HALF_SECONDS), halfSteps(n)), seconds: Math.min(t, halfTotal), per: HALF_SECONDS, done: t >= halfTotal },
  })
  const amount = `名簿 ${n}人・いちばん後ろの人を探す`
  drawRace(amount, scale, at(0))
  const run = async () => {
    // 1秒ずつ進める。動きを減らしているときは、すぐに終わりの形にする
    for (let t = calm ? scale : 1; t <= scale; t++) {
      drawRace(amount, scale, at(t))
      if (!(await sleep(beat(80), alive))) return false
    }
    return true
  }
  ask(
    [
      { label: '1人目から順に見る', right: true, why: '開く回数は少なくても、1回に7秒かかる真ん中からのほうが遅くなりました。16人では、手順の差は見えにくいのです。' },
      { label: '真ん中を開いてしぼる', right: false, why: '開く回数は5回と少なくても、1回に7秒かかります。16人なら、1人目からのほうが早く終わります。' },
      { label: '同じくらい', right: false, why: '1人目からのほうが、倍以上早く終わりました。1回にかかる時間が、真ん中からのほうが長いためです。' },
    ],
    run,
    (right) => {
      const next = { label: '人数を増やす', run: () => flow.next() }
      if (right) setControls(next)
      else setControls(again, next)
    },
  )
}

/** 4. 人数を100倍ずつ増やす。棒の物さしは、1億人を真ん中から探す時間 */
const LEVELS = [100, 10_000, 1_000_000, 100_000_000]
const BIG_SCALE = halfSteps(LEVELS.at(-1)!) * HALF_SECONDS
const handLanes = (n: number) => ({
  scan: finished(scanSteps(n), SCAN_SECONDS, HAND_SCAN),
  half: finished(halfSteps(n), HALF_SECONDS, HAND_HALF),
})
const bigAmount = (n: number) => `名簿 ${people(n)}人・いちばん後ろの人を探す`

function sceneGrow(alive: Alive) {
  setMission('grow')
  let level = 0
  const show = async (to: number) => {
    level = to
    drawRace(bigAmount(LEVELS[level]), BIG_SCALE, handLanes(LEVELS[level]))
    // 棒が伸びるのを見てから、理由を出す
    return sleep(beat(700), alive)
  }
  drawRace(bigAmount(LEVELS[0]), BIG_SCALE, handLanes(LEVELS[0]))
  const more = () => ({
    label: 'さらに100倍にする',
    run: async () => {
      setControls()
      say('')
      setMission('growMore')
      if (!(await show(level + 1))) return
      if (level < LEVELS.length - 1) {
        say('1人目からの時間は人数と同じく100倍に伸び、真ん中からは1分足らずしか増えません。')
        setControls(more())
        return
      }
      say(`答えは同じでも、片方は3分、片方は3年かかります。量が増えたときの手間の伸び方を、${term('complexity')}といいます。`)
      setControls({ label: '速い機械なら？', run: () => flow.next() })
    },
  })
  ask(
    [
      { label: '700回になる', right: false, why: '開く回数は14回でした。1回開くたびに残りが半分になるので、人数が100倍になっても、7回ほど増えるだけです。' },
      { label: '7回ほど増える', right: true, why: '7回から14回へ、7回増えただけです。人数が2倍になるたびに、開く回数は1回ずつ増えます。' },
      { label: '7回のまま', right: false, why: '開く回数は14回に増えました。人数が2倍になるたびに、開く回数は1回ずつ増えます。' },
    ],
    () => show(1),
    (right) => (right ? setControls(more()) : setControls(again, more())),
    // 数の入った短い札が折れないように、1行に1つずつ並べる(W19)
    'wide',
  )
}

/** 5. 1人目から順に見る手順を、速い機械にやらせる */
function sceneMachine(alive: Alive) {
  setMission('machine')
  const machineSpeed = `機械 1秒に${people(MACHINE_PER_SECOND)}人`
  const lanes = (n: number) => ({
    scan: finished(scanSteps(n), 1 / MACHINE_PER_SECOND, machineSpeed),
    half: finished(halfSteps(n), HALF_SECONDS, HAND_HALF),
  })
  drawRace(bigAmount(LEVELS[2]), BIG_SCALE, lanes(LEVELS[2]))
  ask(
    [
      { label: '速い機械', right: false, why: '100万人では機械のほうが早くても、人数が100倍になると、1人目からの時間も100倍になります。' },
      { label: '真ん中から探す人', right: true, why: '1人目からの手順は、人数が100倍になると時間も100倍になります。機械を1万倍速くしても、量が増えれば追いつかれます。' },
      { label: '同じくらい', right: false, why: '差は大きく開きました。1人目からの手順は、人数が100倍になると時間も100倍になります。' },
    ],
    async () => {
      drawRace(bigAmount(LEVELS[3]), BIG_SCALE, lanes(LEVELS[3]))
      return sleep(beat(700), alive)
    },
    (right) => {
      const next = { label: 'いない人を探す', run: () => flow.next() }
      if (right) setControls(next)
      else setControls(again, next)
    },
  )
}

/** 6. 名簿にいない人を探す。いつか必ず終わる手順か */
function sceneMustEnd(alive: Alive) {
  setMission('mustEnd')
  drawBook(ABSENT)
  drawTally([{ key: 'none', label: 'まだ探していません', value: '' }])
  let misses = 0
  let solved = false
  type Kind = 'scan' | 'random' | 'half'
  const LABEL: Record<Kind, string> = {
    scan: '1人目から順に見て、最後まで見たら「いない」と答える',
    random: '適当なページを開いて、見つかるまで続ける',
    half: '真ん中を開いてしぼり、残りがなくなったら「いない」と答える',
  }
  const SHORT: Record<Kind, string> = { scan: '1人目から順に見る', random: '適当に開く', half: '真ん中を開いてしぼる' }
  const RANDOM_SHOWN = 14
  const options = () =>
    setControls(
      ...(['scan', 'random', 'half'] as Kind[]).map((k) => ({ label: LABEL[k], style: 'wide', run: () => void tryKind(k) })),
      ...(misses && !solved ? [{ label: '答えを見る', style: 'quiet', run: () => void tryKind('random', true) }] : []),
      ...(solved ? [{ label: 'まとめ', run: () => flow.next() }] : []),
    )
  options()

  async function tryKind(kind: Kind, reveal = false) {
    setControls()
    say('')
    drawBook(ABSENT)
    const row = (value: string) => drawTally([{ key: kind, label: SHORT[kind], value }])
    row('0回')
    if (kind === 'scan') {
      for (let i = 0; i < NAMES.length; i++) {
        open(i)
        row(`${i + 1}回`)
        if (!(await sleep(beat(180), alive))) return
      }
      pages.querySelector('.now')?.classList.remove('now')
      row(`${NAMES.length}回で「いない」`)
      misses += 1
      say(`${verdict(false)}この手順は、最後の${NAMES.length}人目まで見たところで「いない」と答えて終わりました。`)
    } else if (kind === 'half') {
      const path = halfPath(NAMES, ABSENT)
      for (const [k, s] of path.entries()) {
        open(s.opened)
        row(`${k + 1}回`)
        if (!(await sleep(beat(450), alive))) return
        const prev = k ? path[k - 1] : { lo: 0, hi: NAMES.length - 1 }
        if (s.side === 'after') drop(prev.lo, s.opened)
        else drop(s.opened, prev.hi)
      }
      pages.querySelector('.now')?.classList.remove('now')
      row(`${path.length}回で「いない」`)
      misses += 1
      say(`${verdict(false)}この手順は、${path.length}回開いて残りがなくなったところで「いない」と答えて終わりました。`)
    } else {
      const opened = randomPages(RANDOM_SHOWN)
      for (const [k, i] of opened.entries()) {
        open(i)
        row(`${k + 1}回`)
        if (!(await sleep(beat(200), alive))) return
      }
      row(`${RANDOM_SHOWN}回。まだ終わらない`)
      solved = true
      say(
        `${reveal ? '答えは「適当に開く」手順でした。' : verdict(true)}もりさんは名簿にいないので、何回開いても見つからず、ここで止めなければ続きます。いつか必ず終わり、正しい答えを出す手順だけが、アルゴリズムと呼べます。`,
      )
    }
    options()
  }
}

/** 7. 持ち帰る質問 */
function sceneEnding() {
  setMission('ending')
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneScan, sceneHalf, sceneRace, sceneGrow, sceneMachine, sceneMustEnd, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    book.hidden = true
    race.hidden = true
    ending.hidden = true
    pages.replaceChildren()
    tally.replaceChildren()
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
