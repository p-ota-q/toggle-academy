import { $, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { countSteps, COPIED, deliver, DEV, digits, KEY_NAME, KEYS, PROD, SCREEN_TEXT, VALUE, type Config, type Env, type Guard, type Key, type Outcome, type Screen } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const stage = $('#stage')
const ending = $('#ending')
const browser = $('#browser')
const banner = $('#banner')
const status = $('#status')
const server = $('#server')
const serverTitle = $('#server-title')
const same = $('#same')
const lines = $('#lines')
const guardTag = $('#guard')
const veil = $('#veil')
const wiresView = document.querySelector<SVGSVGElement>('#wires')!
const cells = { db: { dev: $('#dev-db'), prod: $('#prod-db') }, mail: { dev: $('#dev-mail'), prod: $('#prod-mail') } }
const recs = { dev: [...$('#dev-recs').querySelectorAll('i')], prod: [...$('#prod-recs').querySelectorAll('i')] }
const marks = { dev: $('#dev-mark'), prod: $('#prod-mark') }
const letters = [...$('#dev-letters').querySelectorAll('i')]
const phones = [...$('#phones').querySelectorAll('i')]
const counts = { dev: $('#dev-count'), prod: $('#prod-count') }

addTerms({
  dev: {
    title: '開発環境',
    body: '<p>作る人が、作ったものを試すための一式です。本番と同じコードを動かしますが、DB には試しのデータだけを入れ、メールも本当の宛先には出さないようにしておきます。</p><p>チームによって、テスト環境や検証環境とも呼びます。</p>',
  },
  prod: {
    title: '本番環境',
    body: '<p>お客さんが実際に使っている一式です。サーバー、DB、メールの送り先が、本物のお客さんにつながっています。ここで起きたことは、そのままお客さんに届きます。</p>',
  },
  config: {
    title: '設定ファイル',
    body: '<p>つなぐ DB やメールの送り方など、環境ごとに変わる値を、コードの外に書いておくファイルです。同じコードでも、読む設定ファイルが違えば、つながる先が変わります。</p><p>ファイルではなく、環境変数という形で渡すこともあります。</p>',
  },
  db: {
    title: 'DB',
    body: '<p>データベースのことです。お客さんの情報や、配ったクーポンを覚えておく場所です。</p>',
  },
  inbox: {
    title: '開発用の受信箱',
    body: '<p>開発環境から送ったメールを、本当の宛先には届けずにためておく箱です。中を見られるのはチームの人だけで、メールの見た目や文面を確かめられます。</p>',
  },
  staging: {
    title: 'ステージング環境',
    body: '<p>本番に出す前に、本番とできるだけ同じ作りで、最後に確かめるための環境です。本番に近くても、本物のお客さんにはつなげないようにします。</p>',
  },
  backup: {
    title: 'バックアップ',
    body: '<p>データの写しを取っておき、壊れたり書きかえたりしたときに、写しを取った時点の中身に戻せるようにすることです。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  try: `クーポンのお知らせメールを直しました。${term('dev', '開発環境')}で、試しに配ってみます。`,
  differ: `${term('prod', '本番環境')}でも、同じアプリが動いています。開発環境と違うのは、どこでしょう？`,
  copy: `開発用のDBが止まりました。本番の${term('config', '設定ファイル')}から2行を写して試します。`,
  predict: '画面の表示は、開発環境のままです。配ると、メールはだれに届くでしょう？',
  guard: '写し間違えても事故にならないよう、1つ足します。どれが止めてくれますか？',
  ending: '試しに動かすと聞いたら、これを聞けます。',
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

/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  // 理由の文が下の操作欄の裏に隠れるときだけ、隠れた分を送る。ボタンが変わったあとで測る(W34、W26)
  if (html) revealAbove(voice, panel)
}

/* ---------- 線(設定の行が、どこへつながっているか) ---------- */

type Mode = 'idle' | 'flow' | 'used' | 'refused'
const wires = {
  db: { to: 'dev' as Env, mode: 'idle' as Mode },
  mail: { to: 'dev' as Env, mode: 'idle' as Mode },
  /** 本番には本番のサーバーからしかつなげない壁 */
  wall: false,
}
function drawWires() {
  if (stage.hidden) return
  const s = stage.getBoundingClientRect()
  if (!s.width) return
  const box = (e: Element) => {
    const r = e.getBoundingClientRect()
    return { l: r.left - s.left, r: r.right - s.left, t: r.top - s.top, b: r.bottom - s.top, cy: (r.top + r.bottom) / 2 - s.top }
  }
  const b = box(browser)
  const srv = box(server)
  const rows = { db: { dev: box(cells.db.dev), prod: box(cells.db.prod) }, mail: { dev: box(cells.mail.dev), prod: box(cells.mail.prod) } }
  const bus = (rows.db.dev.r + rows.db.prod.l) / 2
  const wallX = rows.db.prod.l - 3
  wiresView.setAttribute('viewBox', `0 0 ${s.width} ${s.height}`)
  // 画面と、アプリが動いているサーバーをつなぐ線
  const parts = [`<path class="link" d="M${b.r} ${b.t + 22} H${srv.l}"/>`]
  // 先に曲がる線(DB)を、曲がる側に置く。線どうしが交わらないように
  const side = wires.db.to === 'prod' ? 1 : -1
  for (const key of ['db', 'mail'] as const) {
    const w = wires[key]
    const target = rows[key][w.to]
    const x = bus + (key === 'db' ? 5 : -5) * side
    const stopped = w.to === 'prod' && wires.wall
    const end = w.to === 'dev' ? target.r : stopped ? wallX - 5 : target.l
    parts.push(`<path class="wire ${w.to} ${w.mode}" d="M${x} ${srv.b} V${target.cy} H${end}"/>`)
    if (w.mode === 'refused') parts.push(`<path class="cross" d="M${end - 4} ${target.cy - 5} l8 10 m0 -10 l-8 10"/>`)
  }
  if (wires.wall) parts.push(`<path class="wall" d="M${wallX} ${rows.db.prod.t - 2} V${rows.mail.prod.b + 2}"/>`)
  wiresView.innerHTML = parts.join('')
}
new ResizeObserver(drawWires).observe(stage)

/* ---------- 絵の各部分 ---------- */

type Status = 'ready' | 'sending' | Screen
function setStatus(state: Status, highlight = false) {
  if (state === 'ready') {
    const fake = document.createElement('span')
    fake.className = highlight ? 'fake hl' : 'fake'
    fake.textContent = '配る'
    status.replaceChildren(fake)
  } else if (state === 'sending') status.textContent = '配っています…'
  else {
    const b = document.createElement('b')
    b.className = state === 'sent' ? 'ok' : 'bad'
    b.textContent = SCREEN_TEXT[state]
    status.replaceChildren(b)
  }
}

function setServer(env: Env) {
  server.classList.toggle('prod', env === 'prod')
  serverTitle.textContent = `${VALUE.label[env]}のサーバー`
}

/** 設定ファイルの1行を書きかえる。画面の表示と、線のつなぎ先も、その行に合わせる */
function setLine(key: Key, env: Env, changed = false) {
  const li = lines.querySelector<HTMLElement>(`[data-key=${key}]`)!
  const value = li.querySelector('.v')!
  value.textContent = VALUE[key][env]
  value.className = `v ${env}`
  li.classList.toggle('changed', changed)
  if (key === 'label') {
    banner.textContent = VALUE.label[env]
    banner.classList.toggle('prod', env === 'prod')
  } else wires[key].to = env
  drawWires()
}
function renderLines(config: Config, changed: Key[] = []) {
  lines.replaceChildren(
    ...KEYS.map((key) => {
      const li = document.createElement('li')
      li.dataset.key = key
      const k = document.createElement('span')
      k.className = 'k'
      k.textContent = KEY_NAME[key]
      const v = document.createElement('span')
      li.append(k, v)
      v.className = 'v'
      return li
    }),
  )
  for (const key of KEYS) setLine(key, config[key], changed.includes(key))
}

/** 下の段を、何も書いていない始めの状態にする */
function resetFar(devDown: boolean) {
  for (const env of ['dev', 'prod'] as const) {
    recs[env].forEach((r) => r.classList.remove('w'))
    marks[env].textContent = ''
    marks[env].className = 'mark'
    counts[env].textContent = '0通'
  }
  letters.forEach((l) => l.classList.remove('got'))
  phones.forEach((p) => p.classList.remove('got'))
  cells.db.dev.classList.toggle('down', devDown)
  if (devDown) {
    marks.dev.textContent = '止まっています'
    marks.dev.classList.add('down')
  }
}

const GUARD_TAG: Partial<Record<Guard, string>> = { separate: '開発環境は通さない', backup: '毎晩バックアップ' }
function setGuard(guard: Guard) {
  banner.classList.toggle('loud', guard === 'loud')
  guardTag.hidden = !GUARD_TAG[guard]
  guardTag.textContent = GUARD_TAG[guard] ?? ''
  wires.wall = guard === 'separate'
  drawWires()
}

interface Setup {
  server: Env
  config: Config
  changed?: Key[]
  status: Status
  highlight?: boolean
  devDown?: boolean
  veiled?: boolean
}
/** 場面や答えの始めの状態を、一から作る */
function show(s: Setup) {
  stage.hidden = false
  same.hidden = true
  setServer(s.server)
  wires.db.mode = 'idle'
  wires.mail.mode = 'idle'
  renderLines(s.config, s.changed)
  setStatus(s.status, s.highlight)
  resetFar(s.devDown ?? false)
  veil.hidden = !s.veiled
  setGuard('none')
}

/** DB の行に、1人ずつクーポンを書きこむ */
async function writeDb(env: Env, alive: Alive) {
  for (const r of recs[env]) {
    r.classList.add('w')
    if (!(await sleep(110, alive))) return false
  }
  marks[env].textContent = 'クーポン'
  marks[env].className = 'mark coupon'
  return true
}

/** メールが届いていく。開発用の受信箱には1通ずつ、お客さんのスマホには数を数えながら */
async function deliverMail(to: Env, count: number, alive: Alive) {
  const steps = countSteps(count, 6)
  const icons = to === 'dev' ? letters : phones
  for (const [i, n] of steps.entries()) {
    icons[Math.min(i, icons.length - 1)].classList.add('got')
    counts[to].textContent = `${digits(n)}通`
    if (!(await sleep(to === 'dev' ? 160 : 120, alive))) return false
  }
  return true
}

/** 「配る」を押したときに起きることを、順に動かして見せる。途中で別の場面へ移ったら null */
async function play(alive: Alive, config: Config, options: Parameters<typeof deliver>[1]): Promise<Outcome | null> {
  const o = deliver(config, options)
  setStatus('sending')
  // まず DB から、お客さんの一覧を読みにいく
  wires.db.mode = 'flow'
  drawWires()
  if (!(await sleep(450, alive))) return null
  if (!o.wrote || !o.mailed) {
    wires.db.mode = o.refused ? 'refused' : 'idle'
    drawWires()
    setStatus(o.screen)
    return o
  }
  if (!(await writeDb(o.wrote, alive))) return null
  wires.db.mode = 'used'
  wires.mail.mode = 'flow'
  drawWires()
  if (!(await sleep(300, alive))) return null
  if (!(await deliverMail(o.mailed.to, o.mailed.count, alive))) return null
  wires.mail.mode = 'used'
  drawWires()
  setStatus(o.screen)
  if (o.restored) {
    // あとで気づいて、DB を前の晩のバックアップに戻す。届いたメールはそのまま
    if (!(await sleep(600, alive))) return null
    recs[o.wrote].forEach((r) => r.classList.remove('w'))
    marks[o.wrote].textContent = '戻した'
    marks[o.wrote].className = 'mark restored'
  }
  return o
}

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

/** 1. 開発環境で、試しに配る */
function sceneTry(alive: Alive) {
  mission.innerHTML = MISSION.try
  show({ server: 'dev', config: DEV, status: 'ready', highlight: true })
  const run = async () => {
    say('')
    lockControls(true)
    if (!(await play(alive, DEV, { server: 'dev' }))) return
    setControls({ label: '本番環境では？', run: () => flow.next(), style: 'go' })
    say(`開発用の${term('db', 'DB')}には、試しのお客さんが3人だけいます。メールは外に出ず、チームだけが見られる${term('inbox', '受信箱')}にたまります。`)
  }
  setControls({ label: 'クーポンを配る', run: () => void run(), style: 'go' })
}

/** 2. 本番環境のアプリと、どこが違うか */
function sceneDiffer(alive: Alive) {
  mission.innerHTML = MISSION.differ
  show({ server: 'dev', config: DEV, status: 'ready' })
  // 本番環境のサーバーで動いているアプリを見せる。コードはそのままで、設定ファイルの行が1つずつ本番の値になる
  const reveal = async () => {
    show({ server: 'dev', config: DEV, status: 'ready' })
    if (!(await sleep(250, alive))) return false
    setServer('prod')
    same.hidden = false
    for (const key of KEYS) {
      setLine(key, PROD[key], true)
      if (!(await sleep(300, alive))) return false
    }
    return true
  }
  quiz(
    alive,
    [
      {
        label: 'コード',
        right: false,
        why: 'コードは開発環境と同じです。同じコードだから、開発環境で試したものを、本番でもそのまま動かせます。',
        act: reveal,
        style: 'pick',
      },
      {
        label: '設定ファイル',
        right: true,
        why: '違うのは設定ファイルだけです。同じコードが、設定に書いたつなぎ先へつながります。',
        act: reveal,
        style: 'pick',
      },
      {
        label: '両方',
        right: false,
        why: 'コードは同じです。違うのは設定ファイルで、つなぎ先が本番のDBとお客さんへのメールになります。',
        act: reveal,
        style: 'pick',
      },
    ],
    () => [{ label: '開発用のDBが止まった日', run: () => flow.next(), style: 'go' }],
  )
}

/** 3. 本番の設定を写して、試しに配る */
function sceneCopy(alive: Alive) {
  mission.innerHTML = MISSION.copy
  // 作る人に見えるのは上の段だけ。開発用の DB が止まっていて、画面には「つなげません」と出ている
  show({ server: 'dev', config: DEV, status: 'dbDown', devDown: true, veiled: true })
  const copied = () => show({ server: 'dev', config: COPIED, changed: ['db', 'mail'], status: 'ready', devDown: true, veiled: true })
  const send = async () => {
    copied()
    if (!(await sleep(250, alive))) return false
    // 見えないところで起きることを、ここで見せる
    veil.hidden = true
    return Boolean(await play(alive, COPIED, { server: 'dev', devDbDown: true }))
  }
  const ask = () => {
    mission.innerHTML = MISSION.predict
    quiz(
      alive,
      [
        {
          label: '開発用の受信箱',
          right: false,
          why: '画面の表示は設定の1行目なので、開発環境のままでした。メールの行き先は、写したメールの行が決めます。',
          act: send,
          style: 'pick',
        },
        {
          label: '本物のお客さん',
          right: true,
          why: '写した2行のつなぎ先が本番なので、本番のDBを書きかえ、1,204人にメールが届きました。画面は試したときと同じです。',
          act: send,
          style: 'pick',
        },
        {
          label: 'どこにも届かない',
          right: false,
          why: '本番のDBもメールも、ふつうに動いています。開発環境のサーバーから、本番にそのままつながりました。',
          act: send,
          style: 'pick',
        },
      ],
      () => [{ label: '止める仕組みを足す', run: () => flow.next(), style: 'go' }],
    )
  }
  const copy = async () => {
    lockControls(true)
    for (const key of ['db', 'mail'] as const) {
      setLine(key, PROD[key], true)
      if (!(await sleep(350, alive))) return
    }
    // DB が答えるようになったので、画面のエラーが消えて、配れるようになる
    setStatus('ready')
    ask()
  }
  setControls({ label: '本番から2行を写す', run: () => void copy(), style: 'go' })
}

/** 4. 写し間違えても止まる仕組み */
function sceneGuard(alive: Alive) {
  mission.innerHTML = MISSION.guard
  const base = () => show({ server: 'dev', config: COPIED, status: 'ready', devDown: true })
  base()
  const attempt = (guard: Guard) => async () => {
    base()
    if (!(await sleep(250, alive))) return false
    setGuard(guard)
    if (!(await sleep(400, alive))) return false
    return Boolean(await play(alive, COPIED, { server: 'dev', devDbDown: true, guard }))
  }
  quiz(
    alive,
    [
      {
        label: '画面の表示を、大きく目立たせる',
        right: false,
        why: '表示は設定の1行目なので、開発環境のままです。つなぎ先は本番なので、メールは届きます。',
        act: attempt('loud'),
      },
      {
        label: '開発環境からは、本番につなげなくする',
        right: true,
        why: '開発環境のサーバーからは本番のDBにつながらず、配る前に止まりました。',
        act: attempt('separate'),
      },
      {
        label: '本番のDBを、毎晩バックアップする',
        right: false,
        why: `DBは前の晩の${term('backup', 'バックアップ')}に戻せても、届いたメールは取り消せません。`,
        act: attempt('backup'),
      },
    ],
    () => [{ label: 'まとめ', run: () => flow.next(), style: 'go' }],
  )
}

/** 5. 持ち帰る質問 */
function sceneEnding() {
  mission.innerHTML = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneTry, sceneDiffer, sceneCopy, sceneGuard, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    stage.hidden = true
    ending.hidden = true
  },
})

flow.go(0)
