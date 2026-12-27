import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { COUPON_REFUSED, DISCOUNT, run, STEP_NAME, yen, type Outcome, type Step } from './app.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const order = $('#order')
const phone = $('#phone')
const trail = $('#trail')
const youCard = $('#you')
const reportCard = $('#report')
const deskCard = $('#desk')
const ending = $('#ending')

/** 1コマを見せる長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 160 : 600)

addTerms({
  bug: {
    title: '不具合',
    body: '<p>アプリが、作った人の考えていたのとは違う動きをすることです。バグともいいます。</p><p>知らせる文を、バグ報告や不具合の報告といいます。</p>',
  },
  dev: {
    title: '開発者',
    body: '<p>アプリを作り、直す人です。お客さんのスマホは手元にないので、ふつうは自分の PC や試し用の端末で、同じことが起きるかを試します。</p>',
  },
  repro: {
    title: '再現',
    body: '<p>同じ手順と条件で、同じことをもう一度起こすことです。報告に書く手順を「再現手順」といいます。</p><p>再現できれば、原因を探せます。直したあとに同じ手順で試せば、直ったことも確かめられます。</p>',
  },
  device: {
    title: '端末',
    body: '<p>スマホや PC など、アプリを使う機械のことです。報告では、機種だけでなく、OS やブラウザ、アプリの版も書くと、開発者が同じ条件で試せます。端末によってだけ起きる不具合もあります。</p>',
  },
  log: {
    title: 'ログ',
    body: '<p>アプリやサーバーが、いつ、何をしたかを書き残した記録です。お客さんの画面には出ません。</p><p>1日に何千行にもなるので、いつのことかが分かると、探す場所を絞れます。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  order: 'お昼のお弁当を2つ、アプリで注文します。',
  send: `${term('bug')}を、こう知らせました。${term('dev')}は、これを読んで試します。`,
  why: 'あなたのスマホでは起きたのに、開発者のところでは起きませんでした。なぜでしょう？',
  rewrite: `何をしたかを書いて、送り直します。どう書けば、${term('repro', '同じことが起きる')}でしょうか？`,
  more: `同じことが起きました。いつ、どの${term('device')}でか、どうなるはずだったかも書き足します。`,
  check: '開発者が直しました。直ったことは、どう確かめればよいでしょうか？',
  receive: '今度はあなたが開発者です。「クーポンが使えません」と届きました。何と返しますか？',
  ending: '知らせる側でも、受ける側でも使えます。',
}
steadyText(mission, Object.values(MISSION))

/* ---------- 下の操作 ---------- */

interface Action {
  label: string
  run(): void
  style?: string
}
function setControls(...actions: Action[]) {
  controls.replaceChildren(
    ...actions.map(({ label, run: act, style = '' }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      b.className = style
      b.onclick = act
      return b
    }),
  )
}
/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34)。下の操作の裏に隠れたら、隠れた分だけ送る */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- 文字の部品 ---------- */

const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
/** 円の金額は、途中で折り返さない(W19) */
const money = (n: number) => `<b class="yen">${yen(n)}</b>`
const NUM = ['①', '②', '③', '④']

/** 報告に書いてあったか、書いていないので開発者がいつものやり方で埋めたか、まだ分からないか */
type From = 'report' | 'habit' | 'unknown' | 'mine'
const chip = (text: string, from: From, extra = '') => `<span class="chip ${from} ${extra}">${text}</span>`

/** 手順の並び。now は、いま実行している手順 */
const stepChips = (steps: Step[], from: Exclude<From, 'unknown'>, now = -1, missing: Step[] = []) =>
  steps
    .map((s, i) => {
      const lost = missing.includes(s)
      return chip(`${NUM[i]}${STEP_NAME[s]}${lost ? '<small class="lost-mark">届いていない</small>' : ''}`, from, `${i === now ? 'now' : ''} ${lost ? 'lost' : ''}`)
    })
    .join('<span class="then" aria-hidden="true">→</span>')

/** 試した結果の札 */
function resultChip(r: Outcome) {
  if (!r.ok) return `<span class="result bad">${esc(r.message.split('。')[0])}</span>`
  if (r.coupon && r.sent === undefined) return `<span class="result good">クーポン ${DISCOUNT}円引きが使えました</span>`
  return `<span class="result good">注文できました<small>${r.qty}個 ${money(r.total)}</small></span>`
}
const row = (key: string, value: string, extra = '') => `<div class="row ${extra}"><span class="key">${key}</span><span class="val">${value}</span></div>`

/* ---------- 1. お客さんのスマホ ---------- */

/** done までの手順をアプリに通した画面。next は、次に下のボタンで動かす場所(光らせる) */
function drawPhone(done: Step[], next: Step | null, sending: boolean, onPress?: () => void) {
  const r = run(done)
  const ordered = done.includes('order')
  const lit = (s: Step) => (s === next ? 'next' : '')
  // 光っている場所は、絵の中でも押せる。下のボタンと同じ操作
  const part = (s: Step, inner: string) =>
    s === next ? `<button type="button" class="ui ${lit(s)}" data-step="${s}">${inner}</button>` : `<div class="ui">${inner}</div>`
  phone.innerHTML = `
    <p class="status"><span>11:42</span><span aria-hidden="true">▮▮▮</span></p>
    <p class="app">お弁当の注文</p>
    <div class="item"><span class="pic" aria-hidden="true"></span><span>のり弁</span>${money(480)}</div>
    ${part('coupon', `<span>クーポン <b class="num">${DISCOUNT}円引き</b></span><span class="pill ${r.coupon ? 'on' : ''}">${r.coupon ? '使用中' : '使う'}</span>`)}
    ${part('two', `<span>個数</span><span class="stepper"><i aria-hidden="true">−</i><b>${r.qty}</b><i aria-hidden="true">＋</i></span>`)}
    <div class="sum"><span>合計</span>${money(r.total)}</div>
    ${part('order', `<span class="buy">${sending ? '送っています…' : '注文する'}</span>`)}
    <p class="toast ${ordered && !sending ? 'show' : ''}" role="status">${ordered && !sending ? esc(r.message) : ''}</p>`
  phone.querySelector<HTMLButtonElement>('button.ui')?.addEventListener('click', () => onPress?.())
  trail.innerHTML = done
    .map((s, i) => `<li class="${i === done.length - 1 ? 'now' : ''}">${NUM[i]}${STEP_NAME[s]}</li>`)
    .concat(ordered && !sending ? [`<li class="said">${esc(r.message.split('。')[0])}</li>`] : [])
    .join('')
}

const YOUR_STEPS: Step[] = ['coupon', 'two', 'order']

function sceneOrder(alive: Alive) {
  order.hidden = false
  mission.textContent = MISSION.order
  const done: Step[] = []
  const nextStep = () => {
    const s = YOUR_STEPS[done.length]
    const act = async () => {
      setControls()
      done.push(s)
      if (s === 'order') {
        drawPhone(done, null, true)
        if (!(await sleep(beat() * 1.5, alive))) return
      }
      drawPhone(done, null, false)
      if (s === 'order') setControls({ label: '問い合わせを送る', run: () => flow.next() })
      else nextStep()
    }
    drawPhone(done, s, false, () => void act())
    setControls({ label: STEP_NAME[s], run: () => void act() })
  }
  nextStep()
}

/* ---------- 2〜7. あなたの手元、届いた報告、開発者の手元 ---------- */

interface You {
  time: string
  steps: Step[]
  result: Outcome
  now?: number
  /** 報告に入っていなかった手順 */
  missing?: Step[]
}
function drawYou(y: You) {
  youCard.hidden = false
  youCard.innerHTML = `<p class="card-title">あなた<span class="meta">スマホのアプリ・<time>${y.time}</time></span></p>
    ${row('手順', stepChips(y.steps, 'mine', y.now, y.missing), 'steps')}
    ${row('結果', y.now === undefined || y.now >= y.steps.length ? resultChip(y.result) : '…')}`
}

interface Talk {
  who: 'them' | 'me'
  html: string
  /** いま届いた文 */
  fresh?: boolean
}
function drawReport(title: string, talk: Talk[], note = '') {
  reportCard.hidden = false
  reportCard.innerHTML = `<p class="card-title">${title}</p>${talk
    .map((t) => `<p class="say ${t.who} ${t.fresh ? 'fresh' : ''}">${t.html}</p>`)
    .join('')}${note ? `<p class="more">${note}</p>` : ''}`
}

interface LogLine {
  time: string
  text: string
  bad?: boolean
}
interface Desk {
  who: string
  time: string
  tag?: string
  device: { text: string; from: From }
  steps?: { list: Step[]; from: Exclude<From, 'unknown'>; now?: number }
  result?: Outcome
  /** 報告にあった結果と比べて、同じか */
  same?: boolean
  log?: { title: string; lines: LogLine[]; foot?: string } | 'unknown'
  goal?: { text: string; from: From; met?: boolean }
  reply?: string
  tally?: string
  before?: string
  legend?: boolean
}
function drawDesk(d: Desk) {
  deskCard.hidden = false
  const steps = d.steps ? stepChips(d.steps.list, d.steps.from, d.steps.now) : chip('?', 'unknown')
  const running = d.steps?.now !== undefined && d.steps.now < d.steps.list.length
  let result = d.result && !running ? resultChip(d.result) : running ? '…' : chip('?', 'unknown')
  if (d.result && !running && d.same !== undefined) result += `<span class="same ${d.same ? 'yes' : 'no'}">${d.same ? '報告と同じ' : '報告と違う'}</span>`
  if (d.before && !running) result += `<span class="before">${d.before}</span>`
  let log = ''
  if (d.log === 'unknown') log = row('ログ', chip('今日のログは <b class="num">1,284行</b>。どれのことか分からない', 'unknown', 'text'), 'log')
  else if (d.log)
    log = row(
      'ログ',
      `<span class="log-title">${d.log.title}</span><span class="lines">${d.log.lines
        .map((l) => `<span class="line ${l.bad ? 'bad' : ''}"><time>${l.time}</time>${l.text}</span>`)
        .join('')}</span>${d.log.foot ? `<span class="log-foot">${d.log.foot}</span>` : ''}`,
      'log',
    )
  // 目標は、試す前に決まっているものなので上に置く。目標と比べた結果は、結果の札のすぐ横に出す
  const goal = d.goal ? row('目標', chip(d.goal.text, d.goal.from)) : ''
  if (d.result && !running && d.goal?.met !== undefined)
    result += `<span class="met ${d.goal.met ? 'yes' : 'no'}">${d.goal.met ? '目標のとおり' : '目標と比べられない'}</span>`
  deskCard.innerHTML = `<p class="card-title">${d.who}${d.tag ? `<span class="tag">${d.tag}</span>` : ''}<span class="meta"><time>${d.time}</time></span></p>
    ${d.legend ? `<p class="legend">${chip('点線', 'habit')}は、報告にないので開発者が決めたところ</p>` : ''}
    ${goal}
    ${row('端末', chip(d.device.text, d.device.from))}
    ${row('手順', steps, 'steps')}
    ${row('結果', result)}
    ${d.tally ? `<p class="tally">${d.tally}</p>` : ''}
    ${log}
    ${d.reply ? `<p class="reply"><span>返事</span>${d.reply}</p>` : ''}`
}

/** 手順を1つずつ光らせながら試す。場面を離れたら false */
async function tryOn(d: Desk, list: Step[], from: Exclude<From, 'unknown'>, alive: Alive, fixed = false) {
  d.result = run(list, { fixed })
  for (let i = 0; i <= list.length; i++) {
    d.steps = { list, from, now: i }
    drawDesk(d)
    if (!(await sleep(beat(), alive))) return false
  }
  d.steps = { list, from }
  drawDesk(d)
  return true
}

const YOURS: You = { time: '11:42', steps: YOUR_STEPS, result: run(YOUR_STEPS) }
const DEV_PC = { text: '開発用の PC', from: 'habit' as const }
const HABIT: Step[] = ['order']
const devDesk = (more: Partial<Desk> = {}): Desk => ({ who: '開発者が試す', time: '15:20', device: { text: '?', from: 'unknown' }, ...more })
const VAGUE: Talk = { who: 'them', html: '注文ボタンが動きません。' }

/** 報告の文。何をしたかと、何が起きたか */
const SENTENCE: Record<string, string> = {
  order: '注文するを押すと',
  'two coupon order': '2個にしてクーポンを使ってから注文すると',
  'coupon two order': 'クーポンを使ってから2個にして注文すると',
}
const reportText = (steps: Step[]) => `${SENTENCE[steps.join(' ')]}、「注文できませんでした」と出ます。`
const WHEN = 'スマホのアプリで、11:42 ごろです。'
const GOAL = '本当は、2個 860円で注文できるはずでした。'
const goodReport = (more: string[] = []): Talk[] => [{ who: 'them', html: [reportText(YOUR_STEPS), ...more].join('') }]

/** 2. 「動きません」を送り、開発者が試す */
function sceneSend(alive: Alive) {
  mission.innerHTML = MISSION.send
  drawYou(YOURS)
  drawReport('届いた報告', [VAGUE])
  const d = devDesk()
  drawDesk(d)
  setControls({
    label: '開発者が試す',
    run: async () => {
      setControls()
      d.device = DEV_PC
      drawDesk(d)
      if (!(await sleep(beat(), alive))) return
      if (!(await tryOn(d, HABIT, 'habit', alive))) return
      d.reply = 'こちらでは注文できました。直っているようです。'
      drawDesk(d)
      setControls({ label: '理由を考える', run: () => flow.next() })
    },
  })
}

interface Option {
  label: string
  right: boolean
  /** その答えで起きることを動かして見せる。場面を離れたら false */
  show(alive: Alive): Promise<boolean>
  why: string
}
/** 「答えを見る」を押したら、場面に入り直してから、正解の動きを見せる。外した答えの続きを残さないため */
let showAnswer = false
/** 答えを選ぶと、その答えで起きることを動かし、○× と理由を出す。外したら、選び直すか答えを見る(W23、W24) */
function ask(alive: Alive, options: Option[], next: Action) {
  const answer = options.find((o) => o.right)!
  const choose = async (o: Option, reveal = false) => {
    setControls()
    say('')
    if (!(await o.show(alive))) return
    say(`${reveal ? `答えは${o.label.startsWith('「') ? o.label : `「${o.label}」`}です。` : verdict(o.right)}${o.why}`)
    if (o.right) setControls(next)
    else
      setControls(
        { label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) },
        {
          label: '答えを見る',
          style: 'quiet',
          run: () => {
            showAnswer = true
            flow.go(flow.index)
          },
        },
      )
  }
  if (showAnswer) {
    showAnswer = false
    void choose(answer, true)
    return
  }
  setControls(...options.map((o) => ({ label: o.label, run: () => void choose(o) })))
}

/** 3. なぜ、開発者のところでは起きなかったのか */
function sceneWhy(alive: Alive) {
  mission.textContent = MISSION.why
  const you: You = { ...YOURS }
  drawYou(you)
  drawReport('届いた報告', [VAGUE])
  const d = devDesk({ device: DEV_PC, steps: { list: HABIT, from: 'habit' }, result: run(HABIT) })
  drawDesk(d)
  ask(
    alive,
    [
      {
        label: '確かめ方が足りない',
        right: false,
        why: 'ていねいに試しても、あなたと同じ順番にはなかなかたどり着けません。',
        show: async (alive) => {
          const tries: Step[][] = [['two', 'order'], ['coupon', 'order'], ['two', 'coupon', 'order']]
          for (const [i, t] of tries.entries()) {
            d.tally = `${i + 1}通り目`
            if (!(await tryOn(d, t, 'habit', alive))) return false
          }
          d.tally = '4通り試して、4通りとも注文できました'
          drawDesk(d)
          return true
        },
      },
      {
        label: '何をしたかが届いていない',
        right: true,
        why: '「動きません」には、何をしたかが入っていませんでした。',
        show: async (alive) => {
          you.missing = ['coupon', 'two']
          drawYou(you)
          if (!(await sleep(beat(), alive))) return false
          d.legend = true
          drawDesk(d)
          return true
        },
      },
      {
        label: 'その間に直った',
        right: false,
        why: 'あなたのスマホでは、今も同じことが起きます。直ってはいません。',
        show: async (alive) => {
          you.time = '15:25'
          for (let i = 0; i <= you.steps.length; i++) {
            you.now = i
            drawYou(you)
            if (!(await sleep(beat(), alive))) return false
          }
          you.now = undefined
          drawYou(you)
          return true
        },
      },
    ],
    { label: '書き直す', run: () => flow.next() },
  )
}

/** 4. 何をしたかを書く。順番まで同じでないと、同じことは起きない */
function sceneRewrite(alive: Alive) {
  mission.innerHTML = MISSION.rewrite
  drawYou(YOURS)
  drawReport('届いた報告', [{ who: 'them', html: '<span class="blank">何をしたか</span>、「注文できませんでした」と出ます。' }])
  const d = devDesk({ legend: true })
  drawDesk(d)
  const option = (steps: Step[], right: boolean, why: string): Option => ({
    label: steps.map((s) => STEP_NAME[s]).join('→'),
    right,
    why,
    show: async (alive) => {
      d.same = undefined
      drawReport('届いた報告', [{ who: 'them', html: reportText(steps), fresh: true }])
      d.device = DEV_PC
      if (!(await tryOn(d, steps, 'report', alive))) return false
      d.same = !d.result!.ok && d.result!.message === YOURS.result.message
      drawDesk(d)
      return true
    },
  })
  ask(
    alive,
    [
      option(['order'], false, '押したボタンだけでは、その前にしたことが届きません。'),
      option(['two', 'coupon', 'order'], false, '順番が入れかわると、開発者のところでは起きません。'),
      option(YOUR_STEPS, true, `開発者のところでも起きました。これを${term('repro')}といいます。`),
    ],
    { label: 'ほかにも書き足す', run: () => flow.next() },
  )
}

/** 5. いつ、どの端末でか。どうなるはずだったか */
function sceneMore(alive: Alive) {
  mission.innerHTML = MISSION.more
  const added: string[] = []
  const lines: string[] = []
  const d = devDesk({
    legend: true,
    device: DEV_PC,
    steps: { list: YOUR_STEPS, from: 'report' },
    result: run(YOUR_STEPS),
    same: true,
    log: 'unknown',
    goal: { text: '書いていないので分からない', from: 'unknown' },
  })
  const draw = (fresh: boolean) => drawReport('届いた報告', [{ ...goodReport(lines)[0], fresh }])
  draw(false)
  drawDesk(d)
  const r = run(YOUR_STEPS)
  const buttons = () => {
    const left: Action[] = []
    if (!added.includes('when')) left.push({ label: 'いつ・どの端末でかを書き足す', run: () => void addWhen() })
    if (!added.includes('goal')) left.push({ label: 'どうなるはずだったかを書き足す', run: () => void addGoal() })
    if (!left.length) left.push({ label: '開発者が直す', run: () => flow.next() })
    setControls(...left)
  }
  const addWhen = async () => {
    setControls()
    say('')
    added.push('when')
    lines.push(WHEN)
    draw(true)
    d.device = { text: 'スマホのアプリ', from: 'report' }
    drawDesk(d)
    if (!(await sleep(beat(), alive))) return
    d.log = {
      title: '11:42 ごろのログ',
      lines: [
        { time: '11:41:52', text: `注文を受けた 1個 ${money(run(['order']).total)}` },
        { time: '11:42:07', text: `注文を断った 金額が合わない(送られた ${money(r.sent!)}、正しくは ${money(r.correct!)})`, bad: true },
        { time: '11:42:31', text: `注文を受けた 2個 ${money(run(['two', 'order']).total)}` },
      ],
    }
    drawDesk(d)
    say(`その時刻の${term('log')}に、注文を断った理由が残っていました。`)
    buttons()
  }
  const addGoal = async () => {
    setControls()
    say('')
    added.push('goal')
    lines.push(GOAL)
    draw(true)
    if (!(await sleep(beat(), alive))) return
    d.goal = { text: `2個 ${money(860)}で注文できる`, from: 'report' }
    drawDesk(d)
    say('直したあとに、何を確かめればよいかが決まりました。')
    buttons()
  }
  buttons()
}

/** 6. 直ったことを、どう確かめるか */
function sceneCheck(alive: Alive) {
  mission.textContent = MISSION.check
  drawReport('届いた報告', goodReport([WHEN, GOAL]))
  const d: Desk = {
    who: '開発者が試す',
    tag: '直したあと',
    time: '16:05',
    legend: true,
    device: { text: 'スマホのアプリ', from: 'report' },
    goal: { text: `2個 ${money(860)}で注文できる`, from: 'report' },
  }
  drawDesk(d)
  ask(
    alive,
    [
      {
        label: '報告の手順で試し、目標と比べる',
        right: true,
        why: '直す前に起きた手順で、もう起きなくなりました。',
        show: async (alive) => {
          d.log = undefined
          if (!(await tryOn(d, YOUR_STEPS, 'report', alive, true))) return false
          d.goal = { ...d.goal!, met: true }
          drawDesk(d)
          return true
        },
      },
      {
        label: 'いつもの手順で試す',
        right: false,
        why: 'これでは、直ったかどうか分かりません。',
        show: async (alive) => {
          d.log = undefined
          if (!(await tryOn(d, HABIT, 'habit', alive, true))) return false
          d.before = `直す前も、この手順なら注文できた`
          d.goal = { ...d.goal!, met: false }
          drawDesk(d)
          return true
        },
      },
      {
        label: '断ったログが出なくなるのを待つ',
        right: false,
        why: 'その順番で注文した人がいないので、ログに出ないだけです。',
        show: async (alive) => {
          const orders: [string, Step[]][] = [
            ['16:12:40', ['order']],
            ['16:31:05', ['two', 'order']],
            ['16:48:17', ['coupon', 'order']],
          ]
          const lines: LogLine[] = []
          for (const [time, steps] of orders) {
            const o = run(steps, { fixed: true })
            lines.push({ time, text: `注文を受けた ${o.qty}個 ${money(o.total)}${o.coupon ? '(クーポン)' : ''}` })
            d.log = { title: '直したあとのログ', lines: [...lines] }
            drawDesk(d)
            if (!(await sleep(beat(), alive))) return false
          }
          d.log = { title: '直したあとのログ', lines, foot: '断った注文 0件。クーポンのあとに個数を変えた注文も 0件' }
          drawDesk(d)
          return true
        },
      },
    ],
    { label: '受ける側になる', run: () => flow.next() },
  )
}

/** 7. 受ける側。「クーポンが使えません」とだけ届いた */
function sceneReceive(alive: Alive) {
  mission.textContent = MISSION.receive
  const talk: Talk[] = [{ who: 'them', html: 'クーポンが使えません。' }]
  drawReport('届いた報告', talk)
  const coupon: Step[] = ['coupon']
  const d: Desk = { who: 'あなたが試す', time: '10:30', legend: true, device: DEV_PC, steps: { list: coupon, from: 'habit' }, result: run(coupon) }
  drawDesk(d)
  const exchange = async (alive: Alive, mine: string, theirs: string, note = '') => {
    talk.forEach((t) => (t.fresh = false))
    talk.push({ who: 'me', html: mine, fresh: true })
    drawReport('やりとり', talk)
    if (!(await sleep(beat() * 1.3, alive))) return false
    talk.forEach((t) => (t.fresh = false))
    talk.push({ who: 'them', html: theirs, fresh: true })
    drawReport('やりとり', talk, note)
    return sleep(beat(), alive)
  }
  const TEA_STEPS: Step[] = ['tea', 'coupon']
  ask(
    alive,
    [
      {
        label: '「こちらでは使えます」',
        right: false,
        why: 'お客さんのところでは、不具合が残ったままです。',
        show: (alive) => exchange(alive, 'こちらでは使えます。直っているようです。', '(次の日)まだ使えません。', 'ほかのお客さんからも、同じ知らせが2件'),
      },
      {
        label: '「どうすれば、同じことが起きますか？」',
        right: true,
        why: '手順が届いたので、あなたのところでも再現できました。',
        show: async (alive) => {
          const said = `お茶を入れてからクーポンを使うと、「${COUPON_REFUSED}」と出ます。お弁当だけなら使えました。スマホのアプリで、9:15 ごろです。`
          if (!(await exchange(alive, 'どうすれば、同じことが起きますか？', said))) return false
          d.device = { text: 'スマホのアプリ', from: 'report' }
          d.same = undefined
          if (!(await tryOn(d, TEA_STEPS, 'report', alive))) return false
          d.same = d.result!.message === COUPON_REFUSED
          drawDesk(d)
          return true
        },
      },
      {
        label: '「もう一度試してください」',
        right: false,
        why: '同じことがもう一度起きただけで、手がかりは増えていません。',
        show: (alive) => exchange(alive, 'もう一度試してください。', 'もう一度試しましたが、やっぱり使えません。'),
      },
    ],
    { label: 'まとめ', run: () => flow.next() },
  )
}

/** 8. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneOrder, sceneSend, sceneWhy, sceneRewrite, sceneMore, sceneCheck, sceneReceive, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    for (const part of [order, youCard, reportCard, deskCard, ending]) part.hidden = true
    for (const part of [phone, trail, youCard, reportCard, deskCard]) part.replaceChildren()
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)

