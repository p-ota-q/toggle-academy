import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  BAD, CAKE_PRICE, CAKE_SCREEN, CANDLE_STOCK, DIRECT, DIRECT_FORGED, FIELDS, FROM_SCREEN, ITEMS, MAX, MIN, NAME, PRICE, RULES, SERVER_CHECKS, STOCK,
  fieldValue, num, screenStep, serve, serveCake, yen,
  type Cake, type Counts, type Field, type Item, type Request, type Result, type ServerCheck,
} from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const stage = $('#stage')
const ending = $('#ending')
const screen = $('#screen')
const guard = $('#guard')
const phoneStatus = $('#phone-status')
const tool = $('#tool')
const toolWho = $('#tool-who')
const slip = $('#slip')
const toolStatus = $('#tool-status')
const road = $('#road')
const lanePhone = $('#lane-phone')
const laneTool = $('#lane-tool')
const server = $('#server')
const code = $('#code')
const db = $('#db')

/** 1コマを見せる長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 140 : 520)

addTerms({
  request: {
    title: 'リクエスト',
    body: '<p>スマホなどからサーバーへ送る頼みごとです。このお店の注文のリクエストには、商品と個数を書きます。値段は書きません。</p><p>中身は決まった形の文字なので、お店の画面を使わなくても、同じ形のものを作って送れます。</p>',
  },
  tool: {
    title: 'リクエストを送る道具',
    body: '<p>リクエストの中身を自分で書いて送れるソフトです。ブラウザの開発者ツールや、curl のようなコマンドがあります。開発者が動きを確かめるために、ふつうに使っています。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>お店のコンピューターです。届いたリクエストを読み、計算したり DB に書いたりして、返事を返します。</p>',
  },
  db: {
    title: 'DB',
    body: '<p>データベースの略で、値段や在庫など、お店のデータを保存しておく場所です。お店のサーバーが読み書きし、お客さんのスマホからは直接さわれません。</p>',
  },
  check: {
    title: '画面のチェック',
    body: '<p>入力した値が決まりに合っているかを、注文画面が確かめることです。入力チェックやバリデーションとも呼びます。この画面では、個数を0〜5個にしか合わせられません。</p>',
  },
  js: {
    title: 'JavaScript',
    body: '<p>ブラウザの中で動くプログラムの言葉です。お店のページと一緒にスマホへ届き、お客さんのスマホの中で動きます。届いたあとは、お客さんの手元にあるものです。</p>',
  },
  bad: {
    title: '400',
    body: '<p>「リクエストの中身がおかしいので受け付けません」という、サーバーの返事の番号です(400 Bad Request)。何がおかしいかも一緒に返し、画面はそれを見てお客さんに知らせます。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  order: 'ケーキ屋の注文画面です。焼き菓子はもう0個ですが、さらに1つ減らしてみます。',
  orderSend: `${term('check')}が止めました。このまま、ケーキ1個の${term('request', '注文のリクエスト')}を${term('server')}へ送ります。`,
  orderDone: `サーバーは、値段を${term('db')}から、個数をリクエストから取って計算しました。`,
  direct: `${term('request')}は、画面がなくても${term('tool', '道具')}で作れます。焼き菓子 −3 個で送ると、サーバーはどうするでしょうか？`,
  where: '画面には「0〜5個」のチェックがありました。このチェックは、どこで動いていたでしょうか？',
  fix: 'どちらから届いた注文でも −3 個を止めるには、どこを直せばよいでしょうか？',
  keep: 'サーバーで個数を確かめるようにしました。画面の「0〜5個」のチェックは、どうしますか？',
  birthday: '誕生日ケーキの画面には、チェックが3つあります。画面を通さずに送ったとき、サーバーで止まらないのはどれでしょうか？',
  ending: '作る人や AI に、これを聞いてみてください。',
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
/** 押したボタンを、動いているあいだだけ押せなくする */
const hold = (label: string) => setControls({ label, disabled: true, run: () => {} })
/** 答えの理由や結果を、絵のすぐ下に要点だけ出す(W34)。下の操作欄に隠れたら、隠れた分だけ送る */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  revealAbove(voice, panel)
}

/* ---------- 絵: お客さんのスマホ ---------- */

type Tone = '' | 'ok' | 'bad' | 'wait'
interface Status {
  text: string
  /** 2つ目の部分(金額など)。道具の狭い枠では、次の行に出す */
  sub?: string
  tone?: Tone
}
/** 画面のチェックの見た目。pass は通った、block は止めた、skip は通っていない、lit は指さし、off は消した */
type GuardLook = '' | 'pass' | 'block' | 'skip' | 'lit' | 'more' | 'off'

interface ShopPhone {
  counts: Counts
  look?: GuardLook
  status?: Status | null
  /** 今の操作で変わった個数 */
  changed?: Item
}
const BUY = '<span class="buy">注文する</span>'
function drawStatus(box: HTMLElement, status: Status | null | undefined, idle: string) {
  box.className = `status${status?.tone ? ` ${status.tone}` : ''}`
  if (!status) {
    box.innerHTML = idle
    return
  }
  const parts = [status.text, status.sub].filter((t): t is string => !!t).map((t) => {
    const span = document.createElement('span')
    span.textContent = t
    return span
  })
  box.replaceChildren(...parts)
}
const RANGE = `画面のチェック ${MIN}〜${MAX}個`
const GUARD_TEXT: Record<GuardLook, string> = {
  '': RANGE,
  pass: RANGE,
  block: RANGE,
  skip: RANGE,
  lit: RANGE,
  more: 'チェックを2つに増やした',
  off: '画面のチェック なし',
}
function drawGuard(look: GuardLook, text = GUARD_TEXT[look]) {
  guard.className = `guard${look ? ` ${look}` : ''}`
  guard.textContent = text
}
function drawShopPhone(p: ShopPhone) {
  screen.className = 'screen'
  screen.innerHTML = ITEMS.map((item) => {
    const n = p.counts[item]
    const cls = `qty${p.changed === item ? ' changed' : ''}${n < 0 ? ' minus' : ''}`
    return `<p class="row"><span class="name">${NAME[item]}</span><span class="price">${yen(PRICE[item])}</span><span class="${cls}">${num(n)}</span></p>`
  }).join('')
  drawGuard(p.look ?? '')
  drawStatus(phoneStatus, p.status, BUY)
}

/** 誕生日ケーキの画面。決まりは行ごとに付いている */
function drawCakePhone(look: GuardLook = '') {
  screen.className = 'screen cake'
  screen.innerHTML = FIELDS.map((f) => `<p class="row"><span class="name">${RULES[f].label}</span><span class="val">${fieldValue(f, CAKE_SCREEN)}</span><span class="rule">${RULES[f].screen}</span></p>`).join('')
  drawGuard(look, '画面のチェック 3つ')
  drawStatus(phoneStatus, null, BUY)
}

/* ---------- 絵: リクエストを送る道具 ---------- */

interface ToolLook {
  /** 道具がなければ、場所だけ取っておく(あとから出ても、下の絵が動かない) */
  shown: boolean
  /** 書いた注文の中身 */
  rows?: [string, string, boolean?][]
  status?: Status | null
}
function drawTool(t: ToolLook) {
  tool.classList.toggle('unused', !t.shown)
  tool.setAttribute('aria-hidden', String(!t.shown))
  road.classList.toggle('solo', !t.shown)
  toolWho.textContent = 'リクエストを送る道具'
  // 中身の行は、いちばん多い3行の高さを取っておく(行の数が変わっても、下のサーバーが動かない)
  slip.innerHTML = `<p class="slip-title">注文のリクエスト</p>${(t.rows ?? []).map(([k, v, hot]) => `<p class="kv${hot ? ' hot' : ''}"><span>${k}</span><b>${v}</b></p>`).join('')}`
  drawStatus(toolStatus, t.status, '')
}
const shopRows = (req: Request): [string, string, boolean?][] => [
  ...ITEMS.map((i): [string, string, boolean] => [NAME[i], `${num(req.counts[i])}個`, req.counts[i] < 0]),
  ...(req.from ? [['送り元', req.from, true] as [string, string, boolean]] : []),
]
const cakeRows = (c: Cake, hot?: Field): [string, string, boolean?][] => FIELDS.map((f) => [RULES[f].label, fieldValue(f, c), f === hot])

/* ---------- 絵: 通り道 ---------- */

type LaneLook = '' | 'go' | 'reply' | 'lit'
function drawLane(box: HTMLElement, look: LaneLook) {
  box.className = `lane${look ? ` ${look}` : ''}`
  box.innerHTML =
    look === 'go'
      ? '<span class="pill">リクエスト ↓</span>'
      : look === 'reply'
        ? '<span class="pill reply">返事 ↑</span>'
        : look === 'lit'
          ? '<span class="pill lit">運ぶだけ</span>'
          : '<span class="arrow" aria-hidden="true">↓</span>'
}

/* ---------- 絵: サーバーのコードと DB ---------- */

type RowState = '' | 'now' | 'pass' | 'stop' | 'done' | 'miss'
interface Row {
  html: string
  state?: RowState
  /** 場所だけ取っておく、空の行 */
  slot?: boolean
}
/** コードを描く。確かめる行があとから足される場面では、その行の場所を空けておく(下が動かない) */
function drawCode(rows: Row[]) {
  const filled = rows
  code.innerHTML = filled
    .map((r) => (r.slot ? `<li class="slot${r.state ? ` ${r.state}` : ''}"${r.html ? '' : ' aria-hidden="true"'}>${r.html || '&nbsp;'}</li>` : `<li class="${r.state ?? ''}">${r.html}</li>`))
    .join('')
}
const G = (t: string) => `<b class="g">${t}</b>`
const O = (t: string) => `<b class="o">${t}</b>`
const CHECK_TEXT: Record<Exclude<ServerCheck, 'none'>, string> = {
  counts: `個数が${MIN}〜${MAX}でなければ断る`,
  from: 'お店の画面から以外は断る',
}

/** ケーキ屋のサーバーのコード。届いたリクエストがあれば、その値を入れて見せる */
/** 確かめる行の場所を空けておく場面か(場面3、4)。shop() が決める */
let slotted = false
function shopRows4(check: ServerCheck, opts: { r?: Result; upto?: number; checkState?: RowState; missing?: boolean } = {}): Row[] {
  const { r, upto = r ? 3 : 0, checkState = '' } = opts
  const head: Row[] =
    check !== 'none' ? [{ html: CHECK_TEXT[check], state: checkState }] : slotted ? [{ html: opts.missing ? '個数を確かめる行はない' : '', slot: true, state: opts.missing ? 'miss' : '' }] : []
  const lines: Row[] = ITEMS.map((item, k) => {
    const l = r?.lines[k]
    return l && k < upto
      ? { html: `${NAME[item]} ${G(num(l.price))} × ${O(num(l.qty))} = ${num(l.sub)}`, state: k === upto - 1 && upto < 3 ? 'now' : 'done' }
      : { html: `${NAME[item]} ${G('値段')} × ${O('個数')}` }
  })
  const totalRow: Row = r?.total != null && upto >= 3 ? { html: `合計 <b>${yen(r.total)}</b> で受け付ける`, state: 'now' } : { html: '合計で受け付ける' }
  return [...head, ...lines, totalRow]
}

interface DbLook {
  /** 焼き菓子の在庫。前と変わったら、前の値に線を引いて残す */
  stock: number
  lit?: boolean
}
function drawShopDb(d: DbLook) {
  const changed = d.stock !== STOCK
  db.className = 'db'
  db.innerHTML = `<p class="db-title">DB</p>
    <p class="db-label">値段</p>${ITEMS.map((i) => `<p class="db-row"><span>${NAME[i]}</span><b>${num(PRICE[i])}</b></p>`).join('')}
    <p class="db-label">焼き菓子の在庫</p><p class="db-stock${changed ? ' moved' : ''}">${changed ? `<s>${STOCK}</s> ` : ''}<b>${num(d.stock)}個</b></p>`
}

/* ---------- 送る ---------- */

type From = 'phone' | 'tool'
const statusBox = (from: From) => (from === 'phone' ? phoneStatus : toolStatus)
const laneOf = (from: From) => (from === 'phone' ? lanePhone : laneTool)

/** リクエストを送り、サーバーが確かめて、計算して、返事を返すまでを見せる。場面を離れたら null */
async function send(from: From, req: Request, check: ServerCheck, alive: Alive): Promise<Result | null> {
  const r = serve(req, check)
  drawStatus(statusBox(from), { text: '送っています', tone: 'wait' }, '')
  // 道具から送ったリクエストは、スマホの画面のチェックを通らない(画面がその場で止めたときは、止めた印を残す)
  if (from === 'tool' && !guard.classList.contains('block')) guard.classList.add('skip')
  drawLane(laneOf(from), 'go')
  server.classList.add('busy')
  if (!(await sleep(beat(), alive))) return null
  if (check !== 'none') {
    drawCode(shopRows4(check, { checkState: 'now' }))
    if (!(await sleep(beat() * 0.8, alive))) return null
    drawCode(shopRows4(check, { checkState: r.ok ? 'pass' : 'stop' }))
    if (!r.ok) {
      drawLane(laneOf(from), 'reply')
      drawStatus(statusBox(from), { text: '断られました', sub: '(400)', tone: 'bad' }, '')
      server.classList.remove('busy')
      return r
    }
  }
  const checkState: RowState = check === 'none' ? '' : 'pass'
  for (let upto = 1; upto <= 3; upto += 1) {
    drawCode(shopRows4(check, { r, upto, checkState }))
    if (!(await sleep(beat() * 0.8, alive))) return null
  }
  drawShopDb({ stock: r.stock })
  drawLane(laneOf(from), 'reply')
  drawStatus(statusBox(from), { text: '受け付けました', sub: yen(r.total ?? 0), tone: 'ok' }, '')
  server.classList.remove('busy')
  return r
}

/* ---------- 誕生日ケーキのサーバー ---------- */

const CAKE_CODE: Row[] = [
  ...SERVER_CHECKS.map((f) => ({ html: RULES[f].server })),
  { html: `ろうそくの在庫 − ${O('本数')}` },
  { html: `${G('値段')} × ${O('個数')} で受け付ける` },
]
function drawCakeDb(candlesLeft = CANDLE_STOCK) {
  const changed = candlesLeft !== CANDLE_STOCK
  db.className = 'db'
  db.innerHTML = `<p class="db-title">DB</p>
    <p class="db-label">値段</p><p class="db-row"><span>ケーキ</span><b>${num(CAKE_PRICE)}</b></p><p class="db-row"><span>ろうそく</span><b>0</b></p>
    <p class="db-label">ろうそくの在庫</p><p class="db-stock${changed ? ' moved' : ''}${candlesLeft < 0 ? ' minus' : ''}">${changed ? `<s>${CANDLE_STOCK}</s> ` : ''}<b>${num(candlesLeft)}本</b></p>`
}
async function sendCake(c: Cake, alive: Alive): Promise<boolean> {
  const r = serveCake(c)
  const rows = CAKE_CODE.map((row) => ({ ...row }))
  drawStatus(toolStatus, { text: '送っています', tone: 'wait' }, '')
  guard.classList.add('skip')
  drawLane(laneTool, 'go')
  server.classList.add('busy')
  if (!(await sleep(beat(), alive))) return false
  for (const [k, f] of SERVER_CHECKS.entries()) {
    rows[k].state = 'now'
    drawCode(rows)
    if (!(await sleep(beat() * 0.8, alive))) return false
    const stop = r.failed === f
    rows[k].state = stop ? 'stop' : 'pass'
    drawCode(rows)
    if (stop) {
      drawLane(laneTool, 'reply')
      drawStatus(toolStatus, { text: '断られました', sub: '(400)', tone: 'bad' }, '')
      server.classList.remove('busy')
      return true
    }
  }
  const k = SERVER_CHECKS.length
  rows[k] = { html: `ろうそくの在庫 − ${O(num(c.candles))}`, state: 'now' }
  drawCode(rows)
  drawCakeDb(r.candlesLeft)
  if (!(await sleep(beat() * 0.8, alive))) return false
  rows[k].state = 'done'
  rows[k + 1] = { html: `<b>${yen(r.total ?? 0)}</b> で受け付ける`, state: 'now' }
  drawCode(rows)
  drawLane(laneTool, 'reply')
  drawStatus(toolStatus, { text: '受け付けました', sub: yen(r.total ?? 0), tone: 'ok' }, '')
  server.classList.remove('busy')
  return true
}

/* ---------- 答えを選ぶ ---------- */

interface Option {
  label: string
  right: boolean
  /** 選んだときの動きを見せ、理由の文を返す。場面を離れたら null */
  run(alive: Alive): Promise<string | null>
}
/** どれを選んでも、その答えで本当に起きることを動かして見せる。
 *  動いているあいだも答えのボタンは消さず、押せなくするだけにする */
function choose(alive: Alive, options: Option[], next: string, setup: () => void) {
  let busy = false
  let solved = false
  let misses = 0
  const right = options.find((o) => o.right)!
  const show = () =>
    setControls(
      ...options.map((o) => ({ label: o.label, disabled: busy, run: () => void pick(o) })),
      ...(solved && !busy ? [{ label: next, style: 'go', run: () => flow.next() }] : []),
      ...(!solved && misses && !busy ? [{ label: '答えを見る', style: 'quiet', run: () => void pick(right, true) }] : []),
    )
  async function pick(o: Option, shown = false) {
    if (busy) return
    busy = true
    say('')
    show()
    setup()
    const why = await o.run(alive)
    if (why === null || !alive()) return
    busy = false
    if (o.right) solved = true
    else misses += 1
    say(shown ? `答えは「${o.label}」です。${why}` : `${verdict(o.right)}${why}`)
    show()
  }
  show()
}

/* ---------- 場面ごとの始めの絵 ---------- */

const START: Counts = { cake: 1, cookie: 0 }
/** ケーキ屋の絵を、始めの状態で描く */
function shop(opts: { tool: boolean; check?: ServerCheck; look?: GuardLook; slot?: boolean }) {
  slotted = opts.slot ?? false
  stage.hidden = false
  ending.hidden = true
  server.classList.remove('busy', 'picked')
  road.classList.remove('picked')
  drawShopPhone({ counts: START, look: opts.look ?? '', status: opts.tool ? { text: '' } : null })
  drawTool({ shown: opts.tool, rows: opts.tool ? shopRows(DIRECT) : [] })
  drawLane(lanePhone, '')
  drawLane(laneTool, '')
  drawCode(shopRows4(opts.check ?? 'none'))
  drawShopDb({ stock: STOCK })
}

/** 道具から −3 個を送り、受け付けたあとの絵(場面3は、ここから始める) */
function afterDirect() {
  shop({ tool: true, look: 'skip', slot: true })
  const r = serve(DIRECT, 'none')
  drawCode(shopRows4('none', { r }).map((row, k, all) => (k === all.length - 1 ? { ...row, state: 'done' } : row)))
  drawShopDb({ stock: r.stock })
  drawStatus(toolStatus, { text: '受け付けました', sub: yen(r.total ?? 0), tone: 'ok' }, '')
}

/* ---------- 場面 ---------- */

/** 1. 画面のチェックが止める。止めたあとの注文は、DB の値段で計算される */
function sceneOrder(alive: Alive) {
  shop({ tool: false })
  mission.textContent = MISSION.order
  say('')
  const minus = '焼き菓子を1つ減らす'
  setControls({
    label: minus,
    run: () => {
      const step = screenStep(START.cookie, -1, true)
      drawShopPhone({ counts: { ...START, cookie: step.n }, look: 'block', changed: 'cookie', status: { text: `${MIN}個より少なくはできません`, tone: 'bad' } })
      mission.innerHTML = MISSION.orderSend
      const go = 'このまま注文する'
      setControls({
        label: go,
        run: async () => {
          hold(go)
          drawShopPhone({ counts: START, look: 'pass', status: { text: '' } })
          if (!(await send('phone', FROM_SCREEN, 'none', alive))) return
          mission.innerHTML = MISSION.orderDone
          setControls({ label: '画面を通さずに送る', style: 'go', run: () => flow.next() })
        },
      })
    },
  })
}

/** 2. 画面を通さずに −3 個を送る */
function sceneDirect(alive: Alive) {
  const start = () => shop({ tool: true })
  start()
  mission.innerHTML = MISSION.direct
  say('')
  const run = (why: string) => async (a: Alive) => ((await send('tool', DIRECT, 'none', a)) ? why : null)
  choose(
    alive,
    [
      { label: '画面が止める', right: false, run: run('道具から送ったリクエストは、スマホの画面を通りません。画面のチェックは一度も動きませんでした。') },
      { label: 'サーバーが断る', right: false, run: run('このサーバーは個数を確かめていないので、−3 もそのまま計算に使いました。') },
      { label: 'そのまま受け付ける', right: true, run: run('サーバーは届いた −3 個で計算しました。3,600円のケーキが1,800円で売れ、焼き菓子の在庫は13個に増えました。') },
    ],
    'チェックの場所を見る',
    start,
  )
}

/** 3. 画面のチェックは、どこで動いていたか */
function sceneWhere(alive: Alive) {
  afterDirect()
  mission.textContent = MISSION.where
  say('')
  const reveal = async (a: Alive) => {
    if (!(await sleep(beat(), a))) return false
    drawGuard('lit')
    return true
  }
  const right = `画面のチェックは、お店から届いた${term('js')}がスマホの中で動かしています。送る人の手元にあるので、使わずに送ることもできます。`
  choose(
    alive,
    [
      {
        label: 'お客さんのスマホ',
        right: true,
        run: async (a) => (await reveal(a) ? right : null),
      },
      {
        label: 'お店のサーバー',
        right: false,
        run: async (a) => {
          const r = serve(DIRECT, 'none')
          server.classList.add('picked')
          drawCode(shopRows4('none', { r, missing: true }).map((row, k, all) => (k === all.length - 1 ? { ...row, state: 'done' } : row)))
          return (await reveal(a)) ? 'サーバーのコードには、個数を確かめる行がありません。チェックはスマホの中にありました。' : null
        },
      },
      {
        label: 'その間の通り道',
        right: false,
        run: async (a) => {
          road.classList.add('picked')
          drawLane(lanePhone, 'lit')
          drawLane(laneTool, 'lit')
          return (await reveal(a)) ? '間の通り道は、リクエストを届けるだけで、中身は確かめません。チェックはスマホの中にありました。' : null
        },
      },
    ],
    '直し方を考える',
    afterDirect,
  )
}

/** 4. どこを直せば、どちらから届いても止められるか */
function sceneFix(alive: Alive) {
  const start = () => shop({ tool: true, slot: true })
  start()
  mission.textContent = MISSION.fix
  say('')
  choose(
    alive,
    [
      {
        label: '画面のチェックを増やす',
        right: false,
        run: async (a) => {
          drawGuard('more')
          if (!(await sleep(beat(), a))) return null
          return (await send('tool', DIRECT, 'none', a)) ? '増やしたチェックもスマホの中で動くので、道具から送ったリクエストはそこを通らずに届きます。また1,800円で受け付けました。' : null
        },
      },
      {
        label: '画面からの注文だけ通す',
        right: false,
        run: async (a) => {
          drawCode(shopRows4('from'))
          drawTool({ shown: true, rows: shopRows(DIRECT_FORGED) })
          if (!(await sleep(beat(), a))) return null
          return (await send('tool', DIRECT_FORGED, 'from', a)) ? '「送り元」もリクエストに書く値なので、道具でも「お店の画面」と書けます。また1,800円で受け付けました。' : null
        },
      },
      {
        label: 'サーバーで個数を確かめる',
        right: true,
        run: async (a) => {
          drawCode(shopRows4('counts'))
          if (!(await sleep(beat(), a))) return null
          return (await send('tool', DIRECT, 'counts', a)) ? `サーバーが自分のコードで確かめるので、どこから届いても −3 個は${term('bad')}で断れます。在庫も10個のままです。` : null
        },
      },
    ],
    '画面のチェックを考える',
    start,
  )
}

/** 5. サーバーで確かめるなら、画面のチェックはどうするか */
function sceneKeep(alive: Alive) {
  const start = () => shop({ tool: true, check: 'counts' })
  start()
  mission.textContent = MISSION.keep
  say('')
  choose(
    alive,
    [
      {
        label: '消す',
        right: false,
        run: async (a) => {
          drawShopPhone({ counts: START, look: 'off' })
          if (!(await sleep(beat(), a))) return null
          // 間違えて押したお客さんの画面。チェックがないので、−1 個になる
          const step = screenStep(START.cookie, -1, false)
          const counts = { ...START, cookie: step.n }
          drawShopPhone({ counts, look: 'off', changed: 'cookie' })
          if (!(await sleep(beat(), a))) return null
          return (await send('phone', { counts }, 'counts', a)) ? '守りはサーバーで足りますが、間違えたお客さんは、送って断られるまで気づけません。' : null
        },
      },
      {
        label: '残す',
        right: true,
        run: async (a) => {
          drawShopPhone({ counts: START, look: 'block', changed: 'cookie', status: { text: `${MIN}個より少なくはできません`, tone: 'bad' } })
          if (!(await sleep(beat() * 1.5, a))) return null
          return (await send('tool', DIRECT, 'counts', a)) ? '画面のチェックは、送る前にその場で知らせる親切です。守りは、サーバーのチェックが受け持ちます。' : null
        },
      },
    ],
    'ほかの決まりも見る',
    start,
  )
}

/** 6. 画面にはあるのに、サーバーにない決まりを探す */
function sceneBirthday(alive: Alive) {
  const start = (hot?: Field) => {
    stage.hidden = false
    ending.hidden = true
    server.classList.remove('busy', 'picked')
    road.classList.remove('picked')
    drawCakePhone()
    drawTool({ shown: true, rows: cakeRows(hot ? BAD[hot] : CAKE_SCREEN, hot), status: { text: '' } })
    drawLane(lanePhone, '')
    drawLane(laneTool, '')
    drawCode(CAKE_CODE)
    drawCakeDb()
  }
  start()
  mission.textContent = MISSION.birthday
  say('')
  const why: Record<Field, string> = {
    qty: 'サーバーも個数を確かめているので、−3 個の注文は断られました。',
    day: 'サーバーも受け取りの日を確かめているので、昨日の受け取りは断られました。',
    candles: 'サーバーはろうそくの本数を確かめていないので、999本の注文がそのまま入り、在庫は −799本になりました。',
  }
  // 決まりの数字は、スマホの画面の札で見る(ボタンの文字に数字を入れると、折れて読みにくい)
  const CHOICE: Record<Field, string> = { qty: '個数', day: '受け取りの日', candles: 'ろうそくの本数' }
  choose(
    alive,
    FIELDS.map((f) => ({
      label: CHOICE[f],
      right: !SERVER_CHECKS.includes(f),
      run: async (a: Alive) => {
        start(f)
        if (!(await sleep(beat(), a))) return null
        return (await sendCake(BAD[f], a)) ? why[f] : null
      },
    })),
    'まとめへ',
    () => start(),
  )
}

/** 7. まとめ */
function sceneEnding() {
  stage.hidden = true
  ending.hidden = false
  mission.textContent = MISSION.ending
  say('')
  setControls()
}

const flow = createScenes([sceneOrder, sceneDirect, sceneWhere, sceneFix, sceneKeep, sceneBirthday, sceneEnding], {
  onEnter: () => closeTerms(),
})
flow.go(0)
