import { $, el, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { clock, FIRST, FIXED, ITEMS, REPLIES, replyLabel, screenAt, type Design, type Reply, type Screen, type Who } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const stage = $('#stage')
const clockView = $('#clock')
const lanesView = $('#lanes')
const code = $('#code')
const ending = $('#ending')

addTerms({
  server: {
    title: 'サーバー',
    body: '<p>お客さんのスマホやパソコンから頼みを受けて、注文の一覧などのデータを返すコンピューターです。お店の側にあり、インターネットを通してやりとりします。</p>',
  },
  await: {
    title: 'await',
    body: '<p>サーバーからの返事が届くまで、その行で待つ書き方です。待っているあいだ、次の行は動きません。届いたら続きの行へ進みます。</p><p>止まるのはこの続きだけで、ページ全体が固まるわけではありません。</p>',
  },
  response: {
    title: 'レスポンス',
    body: '<p>頼んだことへの、サーバーからの返事です。うまくいったときは頼んだデータが、うまくいかなかったときは失敗の知らせが届きます。</p>',
  },
  console: {
    title: 'コンソール',
    body: '<p>ブラウザの開発者ツールにある、エラーや記録を見る欄です。作る人が調べるためのもので、お客さんはふつう開きません。</p>',
  },
  loading: {
    title: 'ローディング',
    body: '<p>データが届くまでのあいだに出す「読み込み中」の表示です。文字のほかに、回る印や、形だけの灰色の枠(スケルトン)などがあります。</p>',
  },
  emptystate: {
    title: 'エンプティステート',
    body: '<p>データは届いたけれど、中身が0件のときの画面です。「まだありません」と知らせるだけでなく、次にできることを置いておくと、お客さんが迷いません。</p>',
  },
  errorhandling: {
    title: 'エラー処理',
    body: '<p>失敗したときに何をするかを決めて書くことです。画面で知らせる、もう一度ためせるようにする、作る人のために記録を残す、などがあります。</p>',
  },
  state: {
    title: '状態',
    body: '<p>その画面が今どうなっているかのことです。注文履歴なら「読み込み中」「注文が届いた」「0件」「失敗」の4つがあり、状態ごとに何を出すかを決めます。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下のスマホの絵が動かない(W37) */
const MISSION = {
  dev: '注文履歴の画面ができました。作った人のパソコンで開いてみます。',
  predict: '同じ画面を、3人のお客さんがスマホで開きます。開いて3秒後、3人の画面には何が出ているでしょうか？',
  tell: '3人の画面を並べかえました。サーバーが不調だったお客さんの画面は、どれでしょうか？',
  loading: '画面を直していきます。電波が弱いお客さんには、届くまでのあいだ何を出しますか？',
  error: 'サーバーから失敗のレスポンスが届いたお客さんには、何を出しますか？',
  replay: '読み込み中、0件、失敗のときの表示を足しました。3人のお客さんが、もう一度開きます。',
  review: '別の画面の案が届きました。お気に入りの一覧で、案はこの1枚だけです。まず何を聞きますか？',
  ending: '画面の案を見たら、これを聞けます。',
}
steadyText(mission, Object.values(MISSION))

/* ---------- 操作 ---------- */

interface Action {
  label: string
  run(): void
  style?: string
}
function setControls(...actions: Action[]) {
  const buttons = actions.map(({ label, run, style = '' }) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.className = style
    b.onclick = run
    return b
  })
  controls.replaceChildren(...buttons)
  return buttons
}
/** 動いているあいだ、ボタンを消さずに押せなくする(並びが動かないように) */
const lockControls = (on: boolean) => controls.querySelectorAll('button').forEach((b) => (b.disabled = on))

/** 答えの理由や結果を、変わった画面のすぐ下に要点だけ出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  // 理由の文が下の操作欄の裏に隠れるときだけ、隠れた分を送る。ボタンが変わったあとで測る(W34、W26)
  if (html) revealAbove(voice, panel)
}

/* ---------- スマホの絵 ---------- */

/** 何の一覧の画面か。注文履歴と、最後の場面のお気に入り */
interface Topic {
  bar: string
  items: string[]
  /** 0件のときに置く、次にできること */
  next: string
  /** 一覧の下に置くボタン(絵) */
  action?: string
  /** 読み込み中、0件、失敗のときの文 */
  text: { loading: string; empty: string; error: string }
}
const ORDERS: Topic = {
  bar: '注文履歴',
  items: ITEMS,
  next: '買い物をする',
  text: { loading: '注文を読み込んでいます', empty: 'まだ注文はありません', error: '注文を読み込めませんでした' },
}
// 4つ並べて狭いので、文を短くする
const FAVORITES: Topic = {
  bar: 'お気に入り',
  items: ['水筒', '日傘', '帽子'],
  next: '商品を見る',
  action: 'カートへ',
  text: { loading: '読み込んでいます', empty: 'まだありません', error: '読み込めませんでした' },
}

/** 画面に描かれるものを、スマホの絵の中に描く */
function paint(screen: HTMLElement, what: Screen, topic: Topic) {
  screen.dataset.screen = what
  if (what === 'blank') screen.replaceChildren()
  else if (what === 'rows') {
    screen.replaceChildren(...topic.items.map((item) => el('p', 'row', item)))
    if (topic.action) screen.append(el('span', 'fake soft', topic.action))
  }
  else if (what === 'loading') {
    const bars = el('span', 'skeleton')
    bars.setAttribute('aria-hidden', 'true')
    bars.append(el('i'), el('i'), el('i'))
    screen.replaceChildren(el('p', 'state', topic.text.loading), bars)
  } else if (what === 'empty') screen.replaceChildren(el('p', 'state', topic.text.empty), el('span', 'fake', topic.next))
  else screen.replaceChildren(el('p', 'state bad', topic.text.error), el('span', 'fake retry', 'もう一度'))
}

interface Lane {
  root: HTMLElement
  screen: HTMLElement
  /** スマホの絵の中に描くもの */
  show(what: Screen): void
  /** 下の札(サーバーから届いたレスポンス)。空なら隠す */
  reply(text: string): void
  /** お客さんの思ったこと。空なら消す */
  think(text: string): void
  label(text: string): void
}
interface LaneSpec {
  label: string
  topic?: Topic
}
function makeLanes(specs: LaneSpec[]): Lane[] {
  lanesView.dataset.n = String(specs.length)
  lanesView.replaceChildren()
  return specs.map((spec) => {
    const topic = spec.topic ?? ORDERS
    const root = el('div', 'lane')
    const who = el('p', 'who', spec.label)
    const phone = el('div', 'phone')
    const screen = el('div', 'screen')
    const thought = el('p', 'thought')
    thought.hidden = true
    phone.append(el('p', 'bar', topic.bar), screen, thought)
    const replyView = el('p', 'reply')
    const replyValue = el('b')
    replyView.append(el('span', '', 'レスポンス'), replyValue)
    replyView.classList.add('off')
    root.append(who, phone, replyView)
    lanesView.append(root)
    return {
      root,
      screen,
      show: (what) => paint(screen, what, topic),
      reply: (text) => {
        replyView.classList.toggle('off', !text)
        replyValue.textContent = text
        replyView.classList.toggle('waiting', text === 'まだ届かない')
        replyView.classList.toggle('bad', text === '失敗')
      },
      think: (text) => {
        thought.hidden = !text
        thought.textContent = text
      },
      label: (text) => (who.textContent = text),
    }
  })
}

/** 時計と、スマホの絵と、返事の札を、開いてから until 秒まで進める。途中で別の場面へ移ったら false */
interface Run {
  lane: Lane
  reply: Reply
  design: Design
  /** at 秒に、お客さんが思うこと */
  thought?: { at: number; text: string }
}
// 時計は0.2秒ずつ進める(0.25秒ずつだと、小数1けたの表示が 0.3、0.5、0.8 とふぞろいになる)
const STEP = 0.2
async function run(alive: Alive, runs: Run[], until: number) {
  const draw = (t: number) => {
    clockView.innerHTML = `開いてから <b>${clock(t)}</b>`
    for (const r of runs) {
      r.lane.show(screenAt(r.reply, t, r.design))
      r.lane.reply(replyLabel(r.reply, t))
      r.lane.think(r.thought && t >= r.thought.at ? r.thought.text : '')
    }
  }
  draw(0)
  for (let t = STEP; t <= until + 1e-9; t += STEP) {
    if (!(await sleep(STEP * 1000, alive))) return false
    draw(Math.min(t, until))
  }
  return true
}
const blankClock = () => (clockView.innerHTML = `開いてから <b>${clock(0)}</b>`)

/* ---------- 問い ---------- */

interface Option {
  label: string
  right: boolean
  why: string
  /** その答えで起きることを見せる。途中で別の場面へ移ったら false */
  act(alive: Alive): Promise<boolean>
  style?: string
}
/** 答えを選ぶと、その答えで起きることを動かし、○× と理由を出す。外したら「答えを見る」、当たったら次への道を出す */
function quiz(alive: Alive, options: Option[], forward: () => Action[]) {
  let solved = false
  let missed = false
  let turn = 0
  const draw = (picked?: Option) => {
    const acts: Action[] = options.map((o) => ({ label: o.label, run: () => void pick(o), style: o.style ?? 'choice' }))
    if (solved) acts.push(...forward())
    else if (missed) acts.push({ label: '答えを見る', run: () => void show(), style: 'quiet' })
    const buttons = setControls(...acts)
    buttons.forEach((b, i) => b.classList.toggle('picked', options[i] === picked))
  }
  const pick = async (o: Option) => {
    const my = ++turn
    say('')
    controls.querySelectorAll('button').forEach((b) => b.classList.toggle('picked', b.textContent === o.label))
    lockControls(true)
    if (!(await o.act(alive)) || my !== turn) return
    if (o.right) solved = true
    else missed = true
    draw(o)
    say(`${verdict(o.right)}${o.why}`)
  }
  const show = async () => {
    const answer = options.find((o) => o.right)!
    const my = ++turn
    say('')
    lockControls(true)
    if (!(await answer.act(alive)) || my !== turn) return
    solved = true
    draw(answer)
    say(`答えは「${answer.label}」です。${answer.why}`)
  }
  draw()
}

/* ---------- 場面 ---------- */

const CUSTOMERS: { who: Who; label: string }[] = [
  { who: 'slow', label: '電波が弱い' },
  { who: 'zero', label: 'まだ注文がない' },
  { who: 'fail', label: 'サーバーが不調' },
]
const customerLanes = () => makeLanes(CUSTOMERS.map(({ label }) => ({ label })))

/** 1. 作った人の手元 */
function sceneDev(alive: Alive) {
  mission.textContent = MISSION.dev
  stage.hidden = false
  const [lane] = makeLanes([{ label: '作った人のパソコン' }])
  blankClock()
  code.hidden = false
  const lines = [
    {
      src: 'const 注文 = await 注文を取ってくる()',
      explain: `サーバーに注文の一覧を頼み、${term('await')} で返事(${term('response', 'レスポンス')})が届くまで待ちます。届いた一覧を「注文」という名前で覚えます。`,
    },
    { src: '注文.forEach(行を並べる)', explain: '届いた注文を1件ずつ、画面の一覧に行として並べます。このコードで画面に何かを描くのは、この行だけです。' },
  ]
  code.innerHTML = lines
    .map(
      (l, i) =>
        `<li class="line"><code class="src">${l.src}</code>` +
        `<details class="explain"><summary aria-label="${i + 1}行目の意味">?</summary><p>${l.explain}</p></details></li>`,
    )
    .join('')
  const rows = [...code.querySelectorAll<HTMLElement>('.line')]
  const open = async () => {
    say('')
    lockControls(true)
    rows.forEach((r) => r.classList.remove('now', 'done'))
    lane.show('blank')
    lane.reply('')
    blankClock()
    // 1行目: 頼んで待つ。手元では一瞬で届く
    rows[0].classList.add('now')
    lane.reply('まだ届かない')
    if (!(await sleep(450, alive))) return
    clockView.innerHTML = `開いてから <b>${clock(REPLIES.dev.at)}</b>`
    lane.reply(replyLabel(REPLIES.dev, REPLIES.dev.at))
    rows[0].classList.replace('now', 'done')
    // 2行目: 届いた注文を並べる
    rows[1].classList.add('now')
    lane.show('rows')
    if (!(await sleep(450, alive))) return
    rows[1].classList.replace('now', 'done')
    setControls({ label: 'お客さんのスマホでは？', run: () => flow.next(), style: 'go' })
    say(`作った人の手元では、試しの${term('server', 'サーバー')}が同じパソコンで動き、試しの注文がいつも3件入っています。だから、何度開いても真っ白な画面は見えません。`)
  }
  setControls({ label: '画面を開く', run: () => void open(), style: 'go' })
}

/** 2. 3人のお客さんの画面を予想する */
function scenePredict(alive: Alive) {
  mission.textContent = MISSION.predict
  stage.hidden = false
  const lanes = customerLanes()
  blankClock()
  const open = () => run(alive, CUSTOMERS.map(({ who }, i) => ({ lane: lanes[i], reply: REPLIES[who], design: FIRST })), 3)
  quiz(
    alive,
    [
      {
        label: 'それぞれに合った知らせが出る',
        right: false,
        why: '知らせの文は、だれかがコードに書かないと出ません。この画面のコードには、届いた注文を並べる行しかありません。',
        act: open,
      },
      {
        label: '3人とも同じ真っ白な画面',
        right: true,
        why: '待っているあいだも、0件でも、失敗でも、並べる注文がないので何も描かれません。',
        act: open,
      },
      {
        label: '失敗した人にだけ、エラーが出る',
        right: false,
        why: `失敗は、作る人が見るブラウザの${term('console', 'コンソール')}に出るだけで、画面には出ません。`,
        act: open,
      },
    ],
    () => [{ label: 'お客さんから見ると？', run: () => flow.next(), style: 'go' }],
  )
}

/** 3. 並べかえた3つの画面から、失敗した人を見分ける */
function sceneTell(alive: Alive) {
  mission.textContent = MISSION.tell
  stage.hidden = false
  // 左から、まだ注文がない人、サーバーが不調の人、電波が弱い人。どれも開いて3秒後の画面
  const order = [CUSTOMERS[1], CUSTOMERS[2], CUSTOMERS[0]]
  const lanes = makeLanes(order.map(() => ({ label: '？' })))
  clockView.innerHTML = `開いてから <b>${clock(3)}</b>`
  const reset = () => lanes.forEach((l) => (l.label('？'), l.reply(''), l.think(''), l.show('blank'), l.root.classList.remove('focus')))
  reset()
  const reveal = (i: number) => {
    lanes[i].label(order[i].label)
    lanes[i].reply(replyLabel(REPLIES[order[i].who], 3))
    lanes[i].root.classList.add('focus')
  }
  const look = (i: number) => async () => {
    reset()
    if (!(await sleep(200, alive))) return false
    reveal(i)
    return true
  }
  const THOUGHT: Record<Who, string> = { dev: '', slow: '注文が消えた？', zero: 'こわれてる？', fail: '注文が消えた？' }
  const why = (i: number) =>
    order[i].who === 'fail'
      ? '当たってはいますが、たまたまです。3つとも同じ真っ白なので、見て選ぶ手がかりがありません。'
      : `これは「${order[i].label}」お客さんでした。3つとも同じ真っ白なので、見て選ぶことはできません。`
  const place = ['左', 'まん中', '右']
  quiz(
    alive,
    [
      ...place.map((label, i) => ({ label, right: false, why: why(i), act: look(i), style: 'pick' })),
      {
        label: '画面からは分からない',
        right: true,
        why: 'お客さんにも見分けられません。注文があるお客さんは「注文が全部消えた」と思い、お店に問い合わせます。',
        act: async () => {
          reset()
          if (!(await sleep(200, alive))) return false
          lanes.forEach((l, i) => (reveal(i), l.think(THOUGHT[order[i].who])))
          return true
        },
      },
    ],
    () => [{ label: '画面を直す', run: () => flow.next(), style: 'go' }],
  )
}

/** 直していくときの、電波が弱い人と、サーバーが不調な人の画面のコード。1つの場面で1つずつ直す */
const AFTER_LOADING: Design = { ...FIRST, waiting: 'loading' }

/** 4. 届くまでのあいだに出すもの */
function sceneLoading(alive: Alive) {
  mission.textContent = MISSION.loading
  stage.hidden = false
  const lanes = customerLanes()
  lanes[0].root.classList.add('focus')
  blankClock()
  const open = (waiting: Screen, thought: string) => () =>
    run(alive, [{ lane: lanes[0], reply: REPLIES.slow, design: { ...FIRST, waiting }, thought: { at: 1.5, text: thought } }], 3)
  quiz(
    alive,
    [
      {
        label: 'まだ注文はありません',
        right: false,
        why: '届く前に「ありません」と出すと、注文がある人にも届くまでのあいだ「ない」と伝えてしまいます。',
        act: open('empty', '注文が消えた？'),
      },
      {
        label: '何も出さない',
        right: false,
        why: '今と同じです。待てばよいのか、こわれているのか、お客さんには分かりません。',
        act: open('blank', 'こわれてる？'),
      },
      {
        label: '注文を読み込んでいます',
        right: true,
        why: `届くまで待てばよいことが伝わります。この表示を${term('loading', 'ローディング')}と呼びます。`,
        act: open('loading', '少し待とう'),
      },
    ],
    () => [{ label: '失敗のときは？', run: () => flow.next(), style: 'go' }],
  )
}

/** 5. 失敗が届いたときに出すもの */
function sceneError(alive: Alive) {
  mission.textContent = MISSION.error
  stage.hidden = false
  const lanes = customerLanes()
  const lane = lanes[2]
  lane.root.classList.add('focus')
  blankClock()
  const open = (failed: Screen, thought: string) => () =>
    run(alive, [{ lane, reply: REPLIES.fail, design: { ...AFTER_LOADING, failed }, thought: { at: 1.5, text: thought } }], 3)
  // 「もう一度」を押すと、もう一度サーバーに頼む。2回目は、サーバーが立ち直っていて注文が届く
  const retry = async () => {
    say('')
    lockControls(true)
    lane.screen.querySelector('.retry')?.classList.add('pressed')
    if (!(await sleep(300, alive))) return
    const again: Reply = { at: 0.6, ok: true, items: ITEMS }
    if (!(await run(alive, [{ lane, reply: again, design: { ...AFTER_LOADING, failed: 'error' } }], 1))) return
    setControls({ label: '3人の画面へ', run: () => flow.next(), style: 'go' })
    say('2回目は、サーバーが立ち直っていて、注文の一覧が届きました。')
  }
  const options: Option[] = [
    {
      label: 'まだ注文はありません',
      right: false,
      why: '失敗を0件として出すと、注文があるお客さんに「ない」と伝えてしまいます。',
      act: open('empty', '注文が消えた！'),
    },
    {
      label: '注文を読み込んでいます',
      right: false,
      why: '失敗はもう届いているのに、届かない注文をいつまでも待たせます。',
      act: open('loading', 'まだかな…'),
    },
    {
      label: '注文を読み込めませんでした',
      right: true,
      why: `失敗だと分かれば、お客さんはもう一度ためせます。失敗したときの動きを決めることを${term('errorhandling', 'エラー処理')}と呼びます。`,
      act: async () => {
        if (!(await open('error', '')())) return false
        // 次に押せる「もう一度」を光らせる(W17)
        lane.screen.querySelector('.retry')?.classList.add('hl')
        return true
      },
    },
  ]
  quiz(alive, options, () => [
    { label: '「もう一度」を押す', run: () => void retry(), style: 'quiet half' },
    { label: '3人の画面へ', run: () => flow.next(), style: 'go half' },
  ])
}

/** 6. 直した画面を、3人でもう一度開く */
function sceneReplay(alive: Alive) {
  mission.textContent = MISSION.replay
  stage.hidden = false
  const lanes = customerLanes()
  blankClock()
  const open = async () => {
    say('')
    lockControls(true)
    if (!(await run(alive, CUSTOMERS.map(({ who }, i) => ({ lane: lanes[i], reply: REPLIES[who], design: FIXED })), 3))) return
    setControls({ label: 'ほかの画面の案で', run: () => flow.next(), style: 'go' })
    say(`0件の画面には、次にできること(買い物)も置いておきます。この画面を${term('emptystate', 'エンプティステート')}と呼びます。`)
  }
  setControls({ label: '3人で開く', run: () => void open(), style: 'go' })
}

/** 7. 画面の案のレビュー */
function sceneReview(alive: Alive) {
  mission.textContent = MISSION.review
  stage.hidden = false
  clockView.innerHTML = '&nbsp;'
  const SLOTS: { label: string; screen: Screen }[] = [
    { label: '届く前', screen: 'loading' },
    { label: '0件', screen: 'empty' },
    { label: '失敗', screen: 'error' },
  ]
  const lanes = makeLanes([{ label: '案の1枚', topic: FAVORITES }, ...SLOTS.map(() => ({ label: '', topic: FAVORITES }))])
  lanes[0].show('rows')
  lanes[0].root.classList.add('focus')
  const hideSlots = () => lanes.slice(1).forEach((l) => (l.root.classList.add('later'), l.label(''), l.show('blank')))
  hideSlots()
  /** 答えのあとに、案にない3つの画面を出す。決めていなければ、真っ白のまま作られる */
  const slots = (decided: boolean) => async () => {
    hideSlots()
    lanes[0].root.classList.remove('darker')
    if (!(await sleep(250, alive))) return false
    for (const [i, slot] of SLOTS.entries()) {
      const lane = lanes[i + 1]
      lane.root.classList.remove('later')
      lane.label(slot.label)
      lane.show(decided ? slot.screen : 'blank')
      if (!(await sleep(250, alive))) return false
    }
    return true
  }
  quiz(
    alive,
    [
      {
        label: 'ボタンの色を、もっと濃くできますか？',
        right: false,
        why: '色はあとからでも直せます。案にない3つの画面は、決めないまま作られて真っ白になります。',
        act: async () => {
          const done = await slots(false)()
          lanes[0].root.classList.add('darker')
          return done
        },
      },
      {
        label: '読み込み中、0件、失敗のときは、どう見えますか？',
        right: true,
        why: '案にない3つの画面は、聞かないと決まらないまま作られます。聞けば、作る前に絵を足せます。',
        act: slots(true),
      },
      {
        label: 'もっと速く表示できますか？',
        right: false,
        why: '速くしても、電波が弱い人には時間がかかります。0件と失敗の画面も、決まらないままです。',
        act: slots(false),
      },
    ],
    () => [{ label: 'まとめ', run: () => flow.next(), style: 'go' }],
  )
}

/** 8. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneDev, scenePredict, sceneTell, sceneLoading, sceneError, sceneReplay, sceneReview, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    stage.hidden = true
    code.hidden = true
    code.replaceChildren()
    lanesView.replaceChildren()
    clockView.textContent = ''
    ending.hidden = true
  },
})

flow.go(0)
