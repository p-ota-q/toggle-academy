import { $, calm } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { X, run, type Ask, type Cut, type Ledger, type ScreenResult } from './trip.ts'

const GO_Y = 78
const BACK_Y = 142
const laneY = (lane: 'go' | 'back') => (lane === 'go' ? GO_Y : BACK_Y)
const SVG = 'http://www.w3.org/2000/svg'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const road = $<SVGSVGElement>('#road')
const log = $('#log')
const why = $<HTMLDetailsElement>('#why')

/* 絵: 左から、スマホの画面、通信、サーバー、DB。上の道が行き、下の道が帰り */
road.innerHTML = `
  <text class="place" x="47" y="14">画面</text><text class="place" x="148" y="14">通信</text>
  <text class="place" x="238" y="14">サーバー</text><text class="place" x="318" y="14">DB</text>
  <rect class="net" x="96" y="24" width="104" height="170" rx="14"/>
  <line class="lane" x1="${X.screen}" y1="${GO_Y}" x2="${X.db}" y2="${GO_Y}"/>
  <line class="lane" x1="${X.db}" y1="${BACK_Y}" x2="${X.screen}" y2="${BACK_Y}"/>
  <path class="arrow" d="M182 ${GO_Y - 6}l10 6-10 6z"/><path class="arrow" d="M114 ${BACK_Y - 6}l-10 6 10 6z"/>
  <text class="lane-name" x="122" y="${GO_Y - 12}">行き</text><text class="lane-name" x="122" y="${BACK_Y + 22}">帰り</text>
  <circle class="spot" id="spot-go" cx="${X.cut}" cy="${GO_Y}" r="13"/><circle class="spot" id="spot-back" cx="${X.cut}" cy="${BACK_Y}" r="13"/>
  <g id="trails"></g>
  <g class="server" id="server"><rect class="box" x="202" y="30" width="72" height="160" rx="8"/>
    <rect class="part" x="212" y="96" width="52" height="7" rx="3"/><rect class="part" x="212" y="108" width="52" height="7" rx="3"/><rect class="part" x="212" y="120" width="52" height="7" rx="3"/></g>
  <g class="db" id="db"><path d="M284 42v136a34 10 0 0 0 68 0v-136"/><ellipse cx="318" cy="42" rx="34" ry="10"/></g>
  <g id="rows"></g>
  <rect class="phone" x="4" y="22" width="86" height="172" rx="12"/>
  <g id="screen"><rect class="glass" x="10" y="36" width="74" height="146" rx="4"/>
    <text class="shop" x="47" y="56">ケーキ屋</text>
    <rect class="buy" id="buy" x="16" y="104" width="62" height="28" rx="6"/><text class="buy-text" id="buy-text" x="47" y="123">注文する</text>
    <text class="status" id="s1" x="47" y="104"></text><text class="status small" id="s2" x="47" y="124"></text></g>
  <g class="wait" id="wait"><circle cx="35" cy="150" r="3.5"/><circle cx="47" cy="150" r="3.5"/><circle cx="59" cy="150" r="3.5"/></g>
  <g class="env" id="env" visibility="hidden"><rect x="-20" y="-11" width="40" height="22" rx="4"/><text x="0" y="4" id="env-text"></text></g>
  <g class="veil lifted" id="veil"><rect x="94" y="20" width="266" height="178" rx="10"/><text x="227" y="104">画面からは</text><text x="227" y="126">見えません</text></g>`

const env = $<SVGGElement>('#env')
const envText = $<SVGTextElement>('#env-text')
const trails = $<SVGGElement>('#trails')
const rows = $<SVGGElement>('#rows')

addTerms({
  server: {
    title: 'サーバー',
    body: '<p>頼みを待っていて、届いたら処理をして、返事をするプログラムです(それが動く機械も、こう呼びます)。注文なら、中身を確かめて、DB に書くように頼みます。</p>',
  },
  db: {
    title: 'DB(データベース)',
    body: '<p>注文などのデータをしまっておく場所です。帳簿のように、書いたものは残ります。画面を閉じても、通信が切れても、消えません。</p>',
  },
  net: {
    title: '通信',
    body: '<p>スマホとサーバーのあいだをつなぐ道(インターネット)です。電波が弱い、地下に入る、サーバーが混んでいる、などで、途中で切れることがあります。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>画面からサーバーへ送る「頼み」です。注文なら「ケーキを1個、注文します」という中身が入っています。</p><p>中身は、たとえば <code>POST /orders</code>(注文を新しく作って)と、何を何個かを書いた文字です。</p>',
  },
  response: {
    title: 'レスポンス',
    body: '<p>サーバーから画面へ戻る「返事」です。「注文できました(注文1)」のように、結果が入っています。画面は、これを受け取って、はじめて結果を出せます。</p>',
  },
  double: {
    title: '二重送信',
    body: '<p>同じ頼みを、2回送ってしまうことです。注文のように、届くたびに新しく作る頼みでは、2件になります。見分ける仕組みを作っていなければ、サーバーには、2回目が「さっきと同じ注文」だとは分かりません。</p>',
  },
})

/* ---- 絵を動かす部品 ---- */

let ledger: Ledger = []

/** dup は2件目の注文、read は読まれた行、kept は「ここに残っている」の印 */
function renderRows(mark: 'none' | 'dup' | 'read' | 'kept' = 'none') {
  rows.innerHTML = ledger
    .map((id, i) => {
      const y = 64 + i * 26
      const cls = mark === 'dup' && i === ledger.length - 1 ? 'dup' : mark === 'read' || mark === 'kept' ? mark : ''
      return `<g class="row ${cls}"><rect x="288" y="${y}" width="60" height="20" rx="4"/><text x="318" y="${y + 14}">注文${id}</text></g>`
    })
    .join('')
}

type Phone = 'idle' | 'wait' | ScreenResult
function setPhone(state: Phone) {
  const s1 = $('#s1', road)
  const s2 = $('#s2', road)
  const idle = state === 'idle'
  for (const part of [$('#buy', road), $('#buy-text', road)]) part.setAttribute('visibility', idle ? 'visible' : 'hidden')
  $('#wait', road).setAttribute('visibility', state === 'wait' ? 'visible' : 'hidden')
  s1.classList.toggle('bad', typeof state === 'object' && state.kind === 'failed')
  const [a, b] =
    state === 'idle' ? ['', '']
    : state === 'wait' ? ['返事を', '待っています']
    : state.kind === 'failed' ? ['失敗しました', '']
    : state.kind === 'ordered' ? ['できました', `(注文${state.id})`]
    : [`注文${state.ids.join('、')}が`, 'あります']
  s1.textContent = a
  s2.textContent = b
}

const veil = (on: boolean) => $('#veil', road).classList.toggle('lifted', !on)
const spots = (on: boolean) => road.querySelectorAll('.spot').forEach((s) => s.classList.toggle('shown', on))

/** 今の道のりの線。前の道のりの線は、薄く残す(どこまで進んだかの足あと) */
let current: Partial<Record<'go' | 'back', SVGLineElement>> = {}
function trailTo(lane: 'go' | 'back', from: number, x: number, kind: 'req' | 'res') {
  let line = current[lane]
  if (!line) {
    line = document.createElementNS(SVG, 'line')
    line.setAttribute('class', `trail ${kind}`)
    line.setAttribute('x1', String(from))
    for (const a of ['y1', 'y2']) line.setAttribute(a, String(laneY(lane)))
    trails.append(line)
    current[lane] = line
  }
  line.setAttribute('x2', String(x))
}
function newTrip() {
  for (const t of trails.children) t.classList.add('old')
  current = {}
}
function clearTrails() {
  trails.replaceChildren()
  current = {}
}
function cutMark(lane: 'go' | 'back') {
  const y = laneY(lane)
  const g = document.createElementNS(SVG, 'g')
  g.setAttribute('class', 'cut')
  g.innerHTML = `<rect x="${X.cut - 7}" y="${y - 9}" width="14" height="18"/><path d="M${X.cut - 7} ${y - 8}l14 16M${X.cut + 7} ${y - 8}l-14 16"/>`
  trails.append(g)
}

function placeEnv(x: number, y: number) {
  env.setAttribute('transform', `translate(${x} ${y})`)
}
function showEnv(label: string, kind: 'req' | 'res') {
  envText.textContent = label
  env.setAttribute('class', `env ${kind}`)
  env.setAttribute('visibility', 'visible')
}

/** 道の上を進む。動きを減らしているときは、区切りごとに一度に進む(待ち時間は、ふつうより短い) */
const SPEED = 200 // 1秒に進む長さ(絵の単位)
async function move(lane: 'go' | 'back', from: number, to: number, start: number, kind: 'req' | 'res', alive: Alive) {
  const y = laneY(lane)
  if (calm) {
    placeEnv(to, y)
    trailTo(lane, start, to, kind)
    return sleep(220, alive)
  }
  const ms = (Math.abs(to - from) / SPEED) * 1000
  const begin = performance.now()
  for (;;) {
    await new Promise(requestAnimationFrame)
    if (!alive()) return false
    const t = Math.min(1, (performance.now() - begin) / ms)
    const eased = t * t * (3 - 2 * t)
    const x = from + (to - from) * eased
    placeEnv(x, y)
    trailTo(lane, start, x, kind)
    if (t === 1) return true
  }
}
const pause = (normal: number, quiet: number, alive: Alive) => sleep(calm ? quiet : normal, alive)

/** 1回の頼みを、画面から送る。切れた場所で止まり、返事が来なければ、画面が自分で「失敗しました」と出す */
async function play(cut: Cut, ask: Ask, alive: Alive, onLost?: (lane: 'go' | 'back') => void): Promise<ScreenResult | null> {
  const result = run(cut, ask, ledger)
  newTrip()
  setPhone('wait')
  showEnv(ask === 'order' ? '注文' : '見せて', 'req')
  placeEnv(X.screen, GO_Y)
  let kind: 'req' | 'res' = 'req'
  for (const step of result.trip.steps) {
    if (step.kind === 'move') {
      if (step.lane === 'back' && kind === 'req') {
        kind = 'res'
        showEnv('返事', 'res')
      }
      if (!(await move(step.lane, step.from, step.to, step.lane === 'go' ? X.screen : X.db, kind, alive))) return null
    } else if (step.kind === 'server') {
      const server = $('#server', road)
      server.classList.add('busy')
      const ok = await pause(400, 250, alive)
      server.classList.remove('busy')
      if (!ok) return null
    } else if (step.kind === 'db') {
      // 注文なら、ここで帳簿に1件書かれる。見せてもらうだけなら、読むだけ
      ledger = result.ledger
      renderRows(ask === 'order' ? (ledger.length > 1 ? 'dup' : 'none') : 'read')
      $('#db', road).classList.add('busy')
      const ok = await pause(500, 300, alive)
      $('#db', road).classList.remove('busy')
      if (!ok) return null
    } else {
      cutMark(step.lane)
      env.classList.add('lost')
      onLost?.(step.lane)
      if (!(await pause(500, 300, alive))) return null
      env.setAttribute('visibility', 'hidden')
      // 画面は、返事を待ってから、あきらめる
      if (!(await pause(1100, 800, alive))) return null
    }
  }
  env.setAttribute('visibility', 'hidden')
  ledger = result.ledger
  setPhone(result.screen)
  return result.screen
}

/* ---- 操作の欄 ---- */

interface Action { label: string; run(): void; style?: string }
function setControls(actions: Action[], ask = '') {
  controls.replaceChildren(
    ...(ask ? [Object.assign(document.createElement('p'), { className: 'ask', textContent: ask })] : []),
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
/** 押したら、前の説明と ○× をすぐ消して、動いているあいだは操作を隠す */
function busy() {
  closeTerms()
  voice.textContent = ''
  controls.replaceChildren()
}

function showWhy(items: string[]) {
  $('ol', why).innerHTML = items.map((item) => `<li>${item}</li>`).join('')
  why.open = false
  why.hidden = false
}

/** 場面の始めの状態。戻ったときも、ここから作り直す */
function setup() {
  closeTerms()
  ledger = []
  renderRows()
  clearTrails()
  env.setAttribute('visibility', 'hidden')
  env.setAttribute('class', 'env')
  setPhone('idle')
  $('#buy', road).classList.remove('glow')
  veil(false)
  spots(false)
  log.replaceChildren()
  log.hidden = true
  why.hidden = true
  $('#ending').hidden = true
  $('#more').hidden = true
  mission.textContent = ''
  voice.textContent = ''
  controls.replaceChildren()
}

/** 「帰りで切れた」あとの絵を、動かさずに作る。問題とまとめの始めの状態 */
function failedOnTheWayBack() {
  ledger = [1]
  renderRows()
  clearTrails()
  trailTo('go', X.screen, X.db, 'req')
  trailTo('back', X.db, X.cut, 'res')
  cutMark('back')
  setPhone({ kind: 'failed' })
}

const CUT_WHY = [
  '行きで切れたとき: 注文はサーバーに届かず、DB には何も書かれません。',
  '帰りで切れたとき: 注文は DB まで届いて書かれ、そのあと返事だけが消えました。',
  '画面は、どちらのときも返事を受け取れません。中で何が起きたかを知らないまま、同じ「失敗しました」を出します。',
]
const QUIZ_WHY = [
  '1回目の注文は、DB まで届いて書かれていました。消えたのは、帰りの返事だけです。',
  '返事が来ないので、画面は「失敗しました」と出しました。',
  'もう一度押すと、サーバーは新しい注文として、もう1件書きます。見分ける仕組みがなければ、2回目が「さっきと同じ注文」だとは分かりません。',
  '確かめると、「入っている注文を見せて」という新しい頼みが DB まで行き、返事が戻ってきます。行きで切れていたなら「ありません」と返るので、そのときは注文し直せば大丈夫です。',
]

const flow = createScenes([
  /* 1. 注文の行きと帰りを、ゆっくり見る */
  (alive) => {
    setup()
    mission.innerHTML = `ケーキを1個、注文します。押したあと、注文が${term('server', 'サーバー')}と${term('db', 'DB')}をどう通り、返事がどう戻るかを見てください。`
    $('#buy', road).classList.add('glow')
    setControls([
      {
        label: '注文する',
        run: async () => {
          busy()
          $('#buy', road).classList.remove('glow')
          if (!(await play('none', 'order', alive))) return
          mission.textContent = '返事が画面まで戻ってきて、はじめて「できました」と出ました。'
          voice.innerHTML = `行きに運んだのが${term('request', 'リクエスト')}、帰りが${term('response', 'レスポンス')}です。`
          setControls([{ label: '途中で切れたら？', run: flow.next }])
        },
      },
    ])
  },

  /* 2. 行きと帰りで、それぞれ切ってみる。画面は同じ「失敗」なのに、DB に残るものが違う */
  (alive) => {
    setup()
    spots(true)
    mission.innerHTML = `${term('net', '通信')}は、途中で切れることがあります。行きと帰り、それぞれで切って注文してください。`
    const tried = new Map<Cut, boolean>()
    const show = () => {
      const actions: Action[] = [
        { label: '行きで切る', run: () => void trial('go') },
        { label: '帰りで切る', run: () => void trial('back') },
      ]
      if (tried.size === 2) actions.push({ label: '「失敗」と出たら、どうする？', run: flow.next, style: 'wide' })
      setControls(actions, tried.size ? '' : 'どこで切りますか？')
    }
    const trial = async (cut: Cut) => {
      busy()
      ledger = []
      renderRows()
      clearTrails()
      road.querySelectorAll('.spot').forEach((s) => s.classList.toggle('active', s.id === `spot-${cut}`))
      // 消えた瞬間には、画面はまだそれを知らない
      const lost = (lane: 'go' | 'back') =>
        (mission.textContent = `${lane === 'go' ? '注文' : '返事'}が、${lane === 'go' ? '行き' : '帰り'}の途中で消えました。画面は、まだ返事を待っています。`)
      if (!(await play(cut, 'order', alive, lost))) return
      mission.textContent = `${cut === 'go' ? '注文は行き' : '返事は帰り'}で消えました。画面は待ちきれずに「失敗しました」と出しました。`
      tried.set(cut, ledger.length > 0)
      log.hidden = false
      log.innerHTML = (['go', 'back'] as const)
        .filter((c) => tried.has(c))
        .map((c) => `<li><b>${c === 'go' ? '行き' : '帰り'}で切った</b><span>画面「失敗しました」</span><span class="${tried.get(c) ? 'kept' : ''}">DB ${tried.get(c) ? '注文1 が残った' : '何も残らない'}</span></li>`)
        .join('')
      if (tried.size === 2) {
        mission.textContent = '画面は、どちらも「失敗しました」。でも、DB に残ったものは違います。'
        voice.textContent = '返事が来ないので、画面が自分で「失敗」と出したのです。'
        showWhy(CUT_WHY)
      } else voice.textContent = cut === 'go' ? '次は、帰りで切ってみてください。' : '次は、行きで切ってみてください。'
      show()
    }
    show()
  },

  /* 3. 中が見えないまま「失敗しました」。どうするかを選ぶ */
  (alive) => {
    setup()
    failedOnTheWayBack()
    veil(true)
    mission.textContent = '別の日。注文したら「失敗しました」と出ました。中は、画面からは見えません。'
    let misses = 0
    let solved = false
    const show = (first = false) =>
      setControls(
        [
          { label: 'もう一度 注文する', run: () => void answer('again') },
          { label: '注文が入ったか 確かめる', run: () => void answer('check') },
          { label: 'あきらめる', run: () => void answer('giveup') },
          ...(misses && !solved ? [{ label: '答えを見る', run: () => void answer('reveal'), style: 'quiet wide' }] : []),
          ...(solved ? [{ label: 'まとめ', run: flow.next, style: 'wide' }] : []),
        ],
        first ? 'どうしますか？' : '',
      )
    const answer = async (kind: 'again' | 'check' | 'giveup' | 'reveal') => {
      busy()
      // どの答えも、同じ「失敗しました」のあとから始める。中を見せてから、その答えで起きることを動かす
      failedOnTheWayBack()
      veil(false)
      if (!(await pause(800, 500, alive))) return
      mission.textContent = '中では、注文が DB まで届いていました。消えたのは、帰りの返事です。'
      if (!(await pause(600, 400, alive))) return
      if (kind === 'again') {
        if (!(await play('none', 'order', alive))) return
        misses += 1
        mission.innerHTML = `DB に、同じ注文が2件あります。${term('double', '二重送信')}です。`
        voice.innerHTML = `${verdict(false)}1件目が入っていたのに、同じ注文をもう1回送りました。`
      } else if (kind === 'giveup') {
        renderRows('kept')
        if (!(await pause(500, 300, alive))) return
        misses += 1
        mission.textContent = '注文は、入っていました。ケーキは用意されます。'
        voice.innerHTML = `${verdict(false)}画面の「失敗」だけで、注文は無いと決めてしまいました。`
      } else {
        if (!(await play('none', 'look', alive))) return
        solved = true
        mission.textContent = '確かめたら、注文1 が入っていました。'
        voice.innerHTML =
          kind === 'check'
            ? `${verdict(true)}どこまで進んだかを確かめたので、2件になりません。`
            : '答えは「注文が入ったか確かめる」でした。'
        showWhy(QUIZ_WHY)
      }
      show()
    }
    show(true)
  },

  /* 4. 持ち帰るのは、質問ひとつ */
  () => {
    setup()
    failedOnTheWayBack()
    mission.textContent = '画面にエラーが出たら、これを聞けます。'
    $('#ending').hidden = false
    $('#more').hidden = false
    const top = document.createElement('a')
    top.href = '../../index.html'
    top.textContent = 'トップへもどる'
    controls.append(top)
  },
])

flow.go(0)
