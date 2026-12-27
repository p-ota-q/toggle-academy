import { $, calm, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  answer,
  clock,
  countAt,
  dayOpens,
  forecastReply,
  forecastRequest,
  missing,
  ON_OPEN,
  PEER_NAME,
  weatherText,
  type Outcome,
  type Peer,
  type Reply,
  type World,
} from './sim.ts'

const mission = $('#mission')
const stage = $('#stage')
const spec = $('#spec')
const voice = $('#voice')
const ask = $('#ask')
const controls = $('#controls')
const ending = $('#ending')

/* ---- 待ち時間 ----
 * 動きを減らしているときは、紙が動かず、色が変わるだけになる。待ち時間も短くする(待ち時間を長くして動きを減らさない。W31)。
 * 待つのは sleep なので、「動きの速さ」も効く(W40) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 200) : ms, alive)
const TRAVEL = 480
const THINK = 300
const TIMEOUT = 1500
const scroll = (): ScrollBehavior => (calm ? 'auto' : 'smooth')

addTerms({
  api: {
    title: 'API',
    body: '<p>プログラムが、ほかのプログラムに頼みごとをするための入口です。どんな形で頼めば、どんな形で返すかが決めてあるので、頼む側は相手の中の作りを知らなくても使えます。</p><p>天気、地図、支払いのように、ほかの会社が API を用意して、たくさんのアプリから頼まれていることがよくあります。無料のものも、回数に応じてお金がかかるものもあります。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>アプリから相手へ送る頼みごとです。何がほしいかを、決まった名前で書いて送ります。</p>',
  },
  response: {
    title: 'レスポンス',
    body: '<p>リクエストへの、相手からの返事です。これも決まった名前で返ってきます。アプリは、その中の名前を読んで画面に出します。</p>',
  },
  spec: {
    title: 'API の仕様',
    body: '<p>リクエストに何をどんな名前で書くか、レスポンスに何がどんな名前で入るかを決めたものです。API を用意した会社が説明書(ドキュメント)として公開し、使う側はそれを読んでアプリを作ります。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>ほかの機械からのリクエストを待っていて、レスポンスを返すプログラムや機械です。この絵の4つの相手は、どれもインターネットの向こうにあるサーバーです。</p><p>自社のサーバーは、このアプリを作った会社が自分で動かしているサーバーです。</p>',
  },
  timeout: {
    title: '時間切れ(タイムアウト)',
    body: '<p>レスポンスが来ないとき、アプリはいつまでも待たずに、決めた時間であきらめます。あきらめたあと画面に何を出すかも、アプリを作るときに決めておきます。</p>',
  },
  undefined: {
    title: 'undefined',
    body: '<p>JavaScript で、ない名前を読んだときの値です。「値がない」という意味で、そのまま文字にすると「undefined」と出ます。</p><p>エラーで止まらないので、気づかないまま画面に出てしまうことがあります。</p>',
  },
  apikey: {
    title: 'API キー',
    body: '<p>API を使う申しこみをしたアプリに渡される、長い文字の並びです。アプリはリクエストに付けて送るので、相手はどのアプリからのリクエストかを見分け、回数を数えて料金を決めます。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  ask: '天気アプリに、明日のほしぞら市は雨と出ています。アプリは、この予報をどうやって知ったのでしょうか？',
  shape: `天気アプリは、天気の会社の${term('api', 'API')}に、決まった形で頼みます。`,
  inside: '天気の会社が、予報を計算する機械を新しくしました。アプリを直さなくても、天気は出るでしょうか？',
  rename: '今度は天気の会社が、レスポンスの形を変えました。アプリは直していません。天気は出るでしょうか？',
  camp: `キャンプ場の予約アプリです。画面の部分ごとに、別の${term('server', 'サーバー')}へリクエストを送ります。`,
  map: '地図の会社のサーバーが止まりました。このアプリを開くと、どこまで動くでしょうか？',
  pay: '今度は、支払いの会社のサーバーが止まりました。どこまで動くでしょうか？',
  limit: '天気の会社が料金を変え、無料で頼めるのは1日100回までになりました。このアプリは、1日に約300回開かれます。',
  ending: 'アプリを使うときも作るときも、こう聞いてみましょう。',
}
steadyText(mission, Object.values(MISSION))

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
/** ボタンだけでは何を選ぶか分からないときの、短い問い */
const setAsk = (text = '') => {
  ask.textContent = text
  ask.hidden = !text
}
/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) requestAnimationFrame(() => voice.textContent && voice.scrollIntoView({ block: 'nearest', behavior: scroll() }))
}

/* ---------- 絵の部品 ---------- */

const RAIN =
  '<svg class="icon" viewBox="0 0 32 28" aria-hidden="true"><path d="M9 17a6 6 0 0 1 .6-12 8 8 0 0 1 15 3 4.5 4.5 0 0 1-.6 9z" fill="#7d8b99"/><path d="M11 20l-2 5M17 20l-2 5M23 20l-2 5" stroke="#1b5fa8" stroke-width="2.4" stroke-linecap="round"/></svg>'
const MAP =
  '<svg class="mini-map" viewBox="0 0 120 44" aria-hidden="true"><rect width="120" height="44" rx="6" fill="#e3efe2"/><path d="M0 30C30 24 40 38 70 30S110 18 120 22" stroke="#7fb3d9" stroke-width="7" fill="none"/><path d="M14 0 30 44M0 12H120" stroke="#fff" stroke-width="4"/><path d="M84 8c-5 0-8 3.5-8 7.5 0 5.5 8 12.5 8 12.5s8-7 8-12.5C92 11.5 89 8 84 8z" fill="#2a7a3b"/><circle cx="84" cy="15.5" r="3" fill="#fff"/></svg>'

interface Row {
  part: HTMLElement
  wire: HTMLElement
  slip: HTMLElement
  box: HTMLElement
}
let rows = new Map<Peer, Row>()
const row = (peer: Peer) => rows.get(peer)!

type PartState = 'empty' | 'wait' | 'ok' | 'odd' | 'timeout' | 'refused' | 'paid' | 'paying' | 'unpaid'

/** アプリの画面の、その部分に出るもの。アプリが届いたレスポンスから作る */
function setPart(peer: Peer, state: PartState, reply: Reply = forecastReply()) {
  const part = row(peer).part
  part.dataset.state = state
  const big = stage.classList.contains('weather')
  const holder = (lines: number) => `<span class="holder" aria-hidden="true">${'<i></i>'.repeat(lines)}</span>`
  if (state === 'empty') part.innerHTML = holder(big ? 3 : peer === 'map' ? 2 : 1)
  else if (state === 'wait') part.innerHTML = `${holder(1)}<span class="note">読み込み中…</span>`
  else if (state === 'timeout') part.innerHTML = `<span class="fail">${peer === 'map' ? '地図を表示できません' : '読み込めません'}</span>`
  else if (state === 'refused') part.innerHTML = `<span class="fail">天気を読み込めません</span>`
  else if (peer === 'weather') {
    const w = weatherText(reply)
    const odd = (s: string) => (s.startsWith('undefined') ? `<b class="odd">${s}</b>` : `<b>${s}</b>`)
    part.innerHTML = big
      ? `<span class="w-where">明日のほしぞら市</span><span class="w-main">${RAIN}<b>${w.weather}</b>${odd(w.temp)}</span><span class="w-sub">降水確率 <b>${w.rain}</b></span>`
      : `<span class="w-line">${RAIN}<b>${w.weather}</b>${odd(w.temp)}<span class="w-rain">降水 <b>${w.rain}</b></span></span>`
  } else if (peer === 'map') part.innerHTML = `${MAP}<span class="visually-hidden">キャンプ場への地図</span>`
  else if (peer === 'own')
    part.innerHTML = `<span class="slots" aria-hidden="true"><i class="free"></i><i></i><i class="free"></i><i class="free"></i><i></i></span><span class="own-text">空き <b>3区画</b></span>`
  else {
    const label = state === 'paid' ? '予約できました' : state === 'unpaid' ? '支払いができませんでした' : '予約して払う'
    part.innerHTML = state === 'paid' || state === 'unpaid' ? `<span class="${state === 'paid' ? 'done' : 'fail'}">${label}</span>` : `<span class="fake-button">${label}</span>`
  }
}

/** 相手の箱の様子。state は、止まっている、上限に届いた、など */
function setBox(peer: Peer, extra = '') {
  $('.peer-state', row(peer).box).innerHTML = extra
}

/** 天気の会社の中の作り。アプリからは見えない */
const inside = (machine: 'old' | 'new', glow: boolean) =>
  `<span class="inside"><span class="inside-title">中の作り</span><i>観測のデータ</i><i class="${glow ? 'renewed' : ''}">${machine === 'new' ? '新しい計算の機械' : '計算の機械'}</i></span>`

/** 絵を作り直す。kind が weather なら天気アプリ1つ、camp ならキャンプ場の予約アプリ */
function buildStage(kind: 'weather' | 'camp', options: { hidden?: boolean; machine?: 'old' | 'new'; renewed?: boolean; world?: World } = {}) {
  stage.hidden = false
  stage.className = `stage ${kind}`
  const peers: Peer[] = kind === 'weather' ? ['weather'] : ['weather', 'map', 'own', 'pay']
  stage.style.setProperty('--rows', String(peers.length))
  stage.innerHTML =
    `<div class="phone" aria-hidden="true"></div><p class="app-title">${kind === 'weather' ? 'お天気' : 'ほしぞら湖キャンプ場'}</p>` +
    (kind === 'camp' ? '<p class="peers-title">リクエストを送る相手</p>' : '') +
    peers
      .map((p, i) => {
        const r = `style="grid-row: ${i + 2}"`
        const down = options.world?.down === p
        return (
          `<div class="part" data-peer="${p}" ${r}></div>` +
          `<div class="wire" data-peer="${p}" ${r} aria-hidden="true"><i class="slip" hidden></i></div>` +
          `<div class="peer${down ? ' down' : ''}" data-peer="${p}" ${r}><span class="api-tab">API</span><b class="peer-name">${PEER_NAME[p]}</b>` +
          `${p === 'weather' && kind === 'weather' ? inside(options.machine ?? 'old', options.renewed ?? false) : ''}<span class="peer-state">${down ? '止まっている' : ''}</span></div>`
        )
      })
      .join('')
  rows = new Map(
    peers.map((p) => {
      const wire = $(`.wire[data-peer="${p}"]`, stage)
      return [p, { part: $(`.part[data-peer="${p}"]`, stage), wire, slip: $('.slip', wire), box: $(`.peer[data-peer="${p}"]`, stage) }]
    }),
  )
  // 最初の問いの答えを先に見せないように、相手は答えるまで見せない(W08)
  stage.classList.toggle('alone', options.hidden ?? false)
  for (const p of peers) setPart(p, 'empty')
}

/** 紙(リクエストかレスポンス)を、線の上で動かす。動きを減らしているときは動かさず、線の色だけを変える */
async function travel(r: Row, back: boolean, kind: 'req' | 'res' | 'ng', alive: Alive) {
  if (calm) return pause(TRAVEL, alive)
  const slip = r.slip
  slip.className = `slip ${kind}`
  slip.hidden = false
  const far = Math.max(0, r.wire.clientWidth - slip.offsetWidth)
  const [from, to] = back ? [far, 0] : [0, far]
  const move = slip.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: TRAVEL, easing: 'ease-in-out', fill: 'forwards' })
  await move.finished.catch(() => {})
  slip.hidden = true
  return alive()
}

interface Hooks {
  /** リクエストが出たとき */
  sent?(): void
  /** レスポンスが届いたとき */
  replied?(reply: Reply): void
}

/** その部分のために、相手にリクエストを送り、答え方に合わせて画面の部分を変える */
async function request(peer: Peer, outcome: Outcome, alive: Alive, reply: Reply = forecastReply(), hooks: Hooks = {}) {
  const r = row(peer)
  if (peer !== 'pay') setPart(peer, 'wait')
  r.wire.dataset.state = 'asking'
  hooks.sent?.()
  if (!(await travel(r, false, 'req', alive))) return false
  r.box.classList.add('got')
  if (outcome === 'silent') {
    // 止まっているので、レスポンスが来ない。アプリは決めた時間で待つのをやめる
    if (!(await pause(TIMEOUT, alive))) return false
    r.wire.dataset.state = 'lost'
    setPart(peer, peer === 'pay' ? 'unpaid' : 'timeout')
    return true
  }
  if (!(await pause(THINK, alive))) return false
  r.box.classList.remove('got')
  r.wire.dataset.state = outcome === 'refused' ? 'refused' : 'answered'
  if (!(await travel(r, true, outcome === 'refused' ? 'ng' : 'res', alive))) return false
  if (outcome === 'refused') {
    setPart(peer, 'refused')
    return true
  }
  hooks.replied?.(reply)
  if (peer === 'pay') setPart(peer, 'paid')
  else setPart(peer, missing(reply).length ? 'odd' : 'ok', reply)
  r.part.classList.add('from')
  return true
}

/** キャンプ場の予約アプリを開く。開くときの相手に、同時にリクエストを送る */
async function openCamp(world: World, alive: Alive) {
  const done = await Promise.all(ON_OPEN.map((p) => request(p, answer(p, world), alive)))
  return done.every(Boolean)
}

/** アプリの「予約して払う」を押して、支払いの会社にリクエストを送る */
async function pay(world: World, alive: Alive) {
  const part = row('pay').part
  setPart('pay', 'paying')
  part.classList.add('pressed')
  if (!(await pause(400, alive))) return false
  return request('pay', answer('pay', world), alive)
}

/* ---------- API の仕様(リクエストとレスポンスの決まった形) ---------- */

const slot = (name: string, meaning: string, extra = '', shown = `<code>${name}</code>`) =>
  `<div class="slot ${extra}" data-name="${name}"><dt>${shown}<small>${meaning}</small></dt><dd></dd></div>`

function buildSpec(form: 'old' | 'new') {
  spec.hidden = false
  spec.innerHTML =
    `<p class="spec-title term-host">天気の会社の${term('spec', 'API の仕様')}</p>` +
    `<div class="spec-cols"><div class="spec-col"><p class="spec-head term-host">${term('request', 'リクエスト')}</p><dl>${slot('town', '町')}${slot('day', '日')}</dl></div>` +
    `<div class="spec-col"><p class="spec-head term-host">${term('response', 'レスポンス')}</p><dl>${slot('weather', '天気')}` +
    (form === 'new' ? slot('temperature', '気温', 'changed', '<code><s>temp</s> temperature</code>') : slot('temp', '気温')) +
    `${slot('rain', '降水確率')}</dl></div></div>`
}
const fill = (name: string, value: string | number) => {
  const s = spec.querySelector<HTMLElement>(`.slot[data-name="${name}"]`)
  if (!s) return
  $('dd', s).textContent = String(value)
  s.classList.add('filled')
}
/** 仕様の欄に、リクエストとレスポンスの中身を書き入れる */
const specHooks: Hooks = {
  sent: () => Object.entries(forecastRequest).forEach(([k, v]) => fill(k, v)),
  replied: (reply) => {
    Object.entries(reply).forEach(([k, v]) => fill(k, v))
    // アプリが読む名前がレスポンスにないときは、その名前を「ない」として見せる
    for (const name of missing(reply)) {
      const ghost = document.createElement('div')
      ghost.className = 'slot ghost'
      ghost.innerHTML = `<dt><code>${name}</code><small>アプリが読む名前</small></dt><dd>ない</dd>`
      spec.querySelectorAll('dl')[1]?.append(ghost)
    }
  },
}

/* ---------- 予想してから、本当に動かして確かめる ---------- */

interface Option {
  label: string
  right: boolean
  /** 動かしたあとに出す理由 */
  why: string
}
function predict(setup: { question?: string; options: Option[]; next: string; run(alive: Alive): Promise<boolean> }, alive: Alive) {
  setAsk(setup.question)
  const choose = async (o: Option) => {
    setControls()
    setAsk()
    say('')
    if (!(await setup.run(alive))) return
    say(`${verdict(o.right)}${o.why}`)
    const go = { label: setup.next, run: () => flow.next() }
    // 外したときは、同じ場面で選び直せる。答えは、いま動いたことそのもの
    if (o.right) setControls(go)
    else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go)
  }
  setControls(...setup.options.map((o) => ({ label: o.label, run: () => void choose(o) })))
}

/* ---------- 場面 ---------- */

/** 1. 明日の雨は、どこから来たのか */
function sceneAsk(alive: Alive) {
  buildStage('weather', { hidden: true })
  setPart('weather', 'ok')
  mission.textContent = MISSION.ask
  const truth = `天気の会社に${term('request', 'リクエスト')}を送り、返ってきた予報を出しました。`
  predict(
    {
      options: [
        { label: 'スマホのセンサーで予想した', right: false, why: `スマホ1台では、明日のほしぞら市の雨は分かりません。${truth}` },
        { label: 'アプリが自分で計算した', right: false, why: `アプリの中では、予報を計算していません。${truth}` },
        { label: '天気の会社に聞いた', right: true, why: `観測も予報の計算も天気の会社がしていて、アプリは届いた${term('response', 'レスポンス')}を画面に出しただけです。` },
      ],
      next: '何を送っている？',
      run: async (alive) => {
        // 画面を開き直すところから、ゆっくり見せる
        stage.classList.remove('alone')
        setPart('weather', 'empty')
        if (!(await pause(350, alive))) return false
        return request('weather', 'reply', alive)
      },
    },
    alive,
  )
}

/** 2. 決まった形で頼むと、決まった形で返る */
function sceneShape(alive: Alive) {
  buildStage('weather')
  buildSpec('old')
  mission.innerHTML = MISSION.shape
  setControls({
    label: 'リクエストを送る',
    run: async () => {
      setControls()
      if (!(await request('weather', 'reply', alive, forecastReply(), specHooks))) return
      say('リクエストもレスポンスも、仕様で決めた名前で書かれています。アプリは weather、temp、rain を読んで画面に出しました。')
      setControls({ label: '中が変わったら？', run: () => flow.next() })
    },
  })
}

/** 3. 中の作りが変わっても、形が同じならそのまま動く */
function sceneInside(alive: Alive) {
  // 変わったのは中の計算の機械なので、そこを光らせる
  buildStage('weather', { machine: 'new', renewed: true })
  buildSpec('old')
  mission.textContent = MISSION.inside
  predict(
    {
      options: [
        { label: 'そのまま出る', right: true, why: 'アプリが知っているのは、API の形だけです。中の作りが変わっても、形が同じなら同じように読めます。' },
        { label: 'アプリも直さないと出ない', right: false, why: 'アプリは中の作りを知らずに、決まった形で頼んで読むだけです。形は変わっていないので、そのまま出ました。' },
      ],
      next: '形が変わったら？',
      run: (alive) => request('weather', 'reply', alive, forecastReply('old'), specHooks),
    },
    alive,
  )
}

/** 4. 形が変わると、アプリは書かれた名前を読んで外れる */
function sceneRename(alive: Alive) {
  buildStage('weather', { machine: 'new' })
  buildSpec('new')
  mission.textContent = MISSION.rename
  predict(
    {
      options: [
        { label: '気温がおかしな表示になる', right: true, why: `アプリは今も temp という名前を読みます。届いたレスポンスに temp はないので、気温が${term('undefined')}(値がない)になりました。` },
        { label: 'いつもどおり出る', right: false, why: 'アプリは、書かれたとおり temp という名前を読むだけです。名前が変わったことには、アプリを直すまで気づけません。' },
        { label: 'リクエストが断られる', right: false, why: 'リクエストは今までどおり受け付けられ、レスポンスも届きました。読む名前が合わないので、気温だけが出ません。' },
      ],
      next: 'ほかのアプリでは？',
      run: (alive) => request('weather', 'reply', alive, forecastReply('new'), specHooks),
    },
    alive,
  )
}

/** 5. 画面の部分ごとに、別の相手から届く */
function sceneCamp(alive: Alive) {
  buildStage('camp')
  mission.innerHTML = MISSION.camp
  setControls({
    label: 'アプリを開く',
    run: async () => {
      setControls()
      if (!(await openCamp({}, alive))) return
      say('天気、地図、空き区画は、それぞれの相手から届きました。支払いの会社には、払うときにリクエストを送ります。')
      setControls({
        label: '予約して払う',
        run: async () => {
          setControls()
          say('')
          if (!(await pay({}, alive))) return
          say('支払いの会社から払えたというレスポンスが届いて、予約が済みました。')
          setControls({ label: '地図の会社が止まったら？', run: () => flow.next() })
        },
      })
    },
  })
}

/** 6. 地図の会社が止まる */
function sceneMapDown(alive: Alive) {
  const world: World = { down: 'map' }
  buildStage('camp', { world })
  mission.textContent = MISSION.map
  predict(
    {
      options: [
        { label: 'アプリが開かない', right: false, why: 'ほかの部分は別の相手から届いて、表示されました。出ないのは地図だけです。' },
        { label: '地図のところだけ出ない', right: true, why: `地図の会社からレスポンスが来ないので、アプリは${term('timeout', '時間切れ')}であきらめました。ほかの部分は別の相手から届きました。` },
        { label: '全部いつもどおり出る', right: false, why: '地図はアプリの中にはありません。地図の会社が答えないので、地図だけが出ませんでした。' },
      ],
      next: '支払いの会社が止まったら？',
      run: (alive) => openCamp(world, alive),
    },
    alive,
  )
}

/** 7. 支払いの会社が止まる。開くときは頼まないので、最後の一歩で止まる */
function scenePayDown(alive: Alive) {
  const world: World = { down: 'pay' }
  buildStage('camp', { world })
  mission.textContent = MISSION.pay
  predict(
    {
      options: [
        { label: 'アプリが開かない', right: false, why: '開くときには支払いの会社に頼まないので、アプリは開きました。止まったのは、払うところです。' },
        { label: '見られるが、予約で止まる', right: true, why: '開くときは支払いの会社に頼まないので、画面はふつうに出ます。止まるのは、お金を払う最後の一歩です。' },
        { label: 'いつもどおり予約できる', right: false, why: 'アプリの中では支払いができません。支払いの会社が答えないので、払えず、予約も済みませんでした。' },
      ],
      next: '料金が変わったら？',
      run: async (alive) => (await openCamp(world, alive)) && (await pause(500, alive)) && pay(world, alive),
    },
    alive,
  )
}

/** 8. 無料で頼める回数を使い切ると、断られる */
function sceneLimit(alive: Alive) {
  const LIMIT = 100
  const opens = dayOpens()
  buildStage('camp')
  const counter = (minute: number) => {
    const { used } = countAt(minute, LIMIT, opens)
    row('weather').box.classList.toggle('full', used >= LIMIT)
    setBox('weather', `<span class="count"><span class="clock">${clock(minute)}</span> 今日 <b>${used} / ${LIMIT}回</b></span>`)
  }
  counter(6 * 60)
  mission.textContent = MISSION.limit
  predict(
    {
      question: '夕方の18時に開くと、どうなるでしょうか？',
      options: [
        { label: 'いつもどおり全部出る', right: false, why: '無料の100回は、お昼前に使い切りました。それより後のリクエストは断られ、天気が出ません。' },
        { label: '天気のところだけ出ない', right: true, why: `天気の会社は${term('apikey', 'API キー')}でこのアプリを見分けて、101回目からは断ります。地図や空き区画は、ほかの相手から届きました。` },
        { label: 'アプリが開かない', right: false, why: '断られたのは、天気の会社へのリクエストだけです。地図や空き区画は、ほかの相手から届きました。' },
      ],
      next: 'まとめ',
      run: async (alive) => {
        // 6時から18時まで、ほかの人が開くたびに回数が増える
        const steps = calm ? [11 * 60 + 20, 18 * 60] : Array.from({ length: 24 }, (_, i) => 6 * 60 + (i + 1) * 30)
        for (const minute of steps) {
          counter(minute)
          if (!(await pause(calm ? 150 : 70, alive))) return false
        }
        return openCamp({ limit: LIMIT, used: countAt(18 * 60, LIMIT, opens).used }, alive)
      },
    },
    alive,
  )
}

/** 9. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneAsk, sceneShape, sceneInside, sceneRename, sceneCamp, sceneMapDown, scenePayDown, sceneLimit, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setAsk()
    setControls()
    stage.hidden = true
    stage.replaceChildren()
    rows = new Map()
    spec.hidden = true
    spec.replaceChildren()
    ending.hidden = true
    scrollTo({ top: 0, behavior: scroll() })
  },
})

flow.go(0)
