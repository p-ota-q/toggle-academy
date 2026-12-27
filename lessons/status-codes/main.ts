import { $, calm, el, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { GATES, REPORTS, respond, turnOf, type Gate, type Report, type Request, type Response, type Server } from './model.ts'

const mission = $('#mission')
const reports = $('#reports')
const pipe = $('#pipe')
const digits = $('#digits')
const voice = $('#voice')
const ending = $('#ending')
const panel = $('#panel')
const ask = $('#ask')
const controls = $('#controls')

const sideApp = $('#side-app')
const sideServer = $('#side-server')
const screen = $('#screen')
const reqSlip = $('#req')
const reqUrl = $('#req-url')
const reqLogin = $('#req-login')
const resSlip = $('#res')
const resStatus = $('#res-status')
const resNote = $('#res-note')
const wire = $('#wire')

/* ---- 待ち時間 ----
 * 動きを減らしているときは、紙は動かず色だけが変わる。待ち時間も短くする(待ち時間を長くして動きを減らさない。W31)。
 * 待つのは sleep なので、「動きの速さ」も効く(W40) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 160) : ms, alive)

addTerms({
  server: {
    title: 'サーバー',
    body: '<p>アプリからのリクエストを待っていて、レスポンスを返すプログラムや機械です。予約の一覧のように、お客さんの画面に出すものを持っています。</p><p>アプリを作る人と、サーバーを作る人が別のことはよくあります。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>アプリからサーバーへ送る頼みごとです。どの URL のものがほしいかと、ログインの情報などを付けて送ります。</p>',
  },
  response: {
    title: 'レスポンス',
    body: '<p>リクエストへの、サーバーからの返事です。最初に3けたの番号(ステータスコード)が付き、そのあとに中身が続きます。</p>',
  },
  url: {
    title: 'URL',
    body: '<p>サーバーの中の、どのものがほしいかを指す住所です。このレッスンでは、サーバーの名前のあとに続く <code>/reservations</code> の部分だけを見せています。</p><p>1文字でも違えば、別の住所として扱われます。</p>',
  },
  status: {
    title: 'ステータスコード',
    body: '<p>サーバーがレスポンスの最初に付ける3けたの番号です。HTTP という決まりで、番号ごとの意味が決めてあります。</p><p>ふつうはお客さんの画面には出ません。ブラウザの開発者ツールや、サーバーの記録(ログ)で見られます。</p>',
  },
  login: {
    title: 'ログインの情報',
    body: '<p>ログインしたあと、アプリがリクエストに付けて送る、長い文字の並びです(トークンや Cookie と呼ばれます)。サーバーはこれを見て、だれのリクエストかを知ります。</p><p>ふつうは決まった時間が過ぎると使えなくなり、ログインし直すことになります。</p>',
  },
  authn: {
    title: '認証',
    body: '<p>リクエストを送ってきたのがだれなのかを確かめることです。ログインの情報がない、古くて使えない、などのときは、だれか分からないので 401 を返します。</p>',
  },
  authz: {
    title: '認可',
    body: '<p>だれかが分かったあとで、その人にそれを許しているかを決めることです。認証とは別の確かめです。お客さんだと分かっても、お店の人だけのものは許しません。そのときは 403 を返します。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  hook: `予約アプリのお客さん2人から、同じ画面の「エラーが出た」という知らせが届きました。アプリか${term('server')}の担当に調べてもらいます。`,
  base: `アプリが${term('request')}を送ると、サーバーは①から④の順に確かめて、${term('response')}を返します。予約の一覧を頼んでみましょう。`,
  moved: `予約の一覧の ${term('url')} は、先月 /bookings から /reservations に変わりました。古い版のアプリは、前の URL で頼みます。`,
  notFound: '新しい版のアプリで予約の一覧を頼むと、404 が返ってきました。どうすれば一覧が届くでしょうか？',
  four: `4 で始まる番号は、ほかにもあります。${term('login')}や URL を変えて頼むと、どこで止まるでしょうか。`,
  five: '今度は URL もログインも正しいのに、500 が返ってきました。どうすれば一覧が届くでしょうか？',
  sort: `また知らせが4件届きました。画面は同じですが、今度は${term('status')}が分かります。上から1件ずつ、どちらを調べるか決めましょう。`,
  ending: '画面の文が同じでも、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))

interface Action {
  label: string
  run(): void
  style?: string
}
function setControls(...actions: Action[]) {
  controls.replaceChildren(
    ...actions.map(({ label, run, style = '' }) => {
      const b = el('button', style, label)
      b.type = 'button'
      b.onclick = run
      return b
    }),
  )
}
/** 動いているあいだは、答えのボタンを消さずに押せなくするだけにする */
const lock = () => controls.querySelectorAll('button').forEach((b) => (b.disabled = true))

/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34)。下に貼りついた操作欄に隠れたら、隠れた分だけ送る */
function say(html: string) {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- ステータスコードの最初の数字 ---------- */

const cells = [...digits.querySelectorAll<HTMLElement>('.cell')]
/** 分かった数だけ、最初の数字の意味を見せる。fresh なら、いま分かったものを光らせる */
function learn(count: number, fresh = false) {
  digits.hidden = false
  cells.forEach((c, i) => {
    c.classList.toggle('known', i < count)
    c.classList.toggle('new', fresh && i === count - 1)
  })
}

/* ---------- アプリとサーバー ---------- */

const GOOD: Request = { url: '/reservations', login: true }
const OK: Server = { broken: false }
const first = (code: number) => String(code).slice(0, 1)
/** ステータスコード。最初の数字だけを、別の印にして目立たせる */
function codeOf(code: number) {
  const b = el('b', 'code')
  b.dataset.first = first(code)
  b.append(el('span', 'd1', first(code)), document.createTextNode(String(code).slice(1)))
  return b
}

function showReq(req: Request, changed?: 'url' | 'login' | 'fix') {
  if (changed === 'fix') {
    // 足りなかった1文字だけを光らせる
    reqUrl.replaceChildren(document.createTextNode('/reservation'), el('mark', '', 's'))
  } else reqUrl.textContent = req.url
  reqLogin.textContent = req.login ? '会員 12' : 'なし'
  reqUrl.classList.toggle('changed', changed === 'url' || changed === 'fix')
  reqLogin.classList.toggle('changed', changed === 'login')
  reqLogin.classList.toggle('none', !req.login)
}

function gate(g: Gate) {
  return $(`.gate[data-gate="${g}"]`, pipe)
}
const MARK: Record<string, string> = { check: '…', pass: '✓', stop: '×', moved: '↪', fixed: '直した' }
function markGate(g: Gate, state: '' | 'check' | 'pass' | 'stop' | 'moved' | 'fixed') {
  const li = gate(g)
  li.dataset.state = state
  $('.mark', li).textContent = MARK[state] ?? ''
}
const clearGates = () => GATES.forEach((g) => markGate(g, ''))
/** 送ったあとの形を、動かさずにすぐ描く(場面の始めの状態を作るため) */
function paintGates(r: Response) {
  clearGates()
  for (const g of r.passed) markGate(g, 'pass')
  if (r.stoppedAt) markGate(r.stoppedAt, r.code === 301 ? 'moved' : 'stop')
}

function showRes(r: Response | null, note = '') {
  resSlip.classList.toggle('empty', !r)
  resSlip.dataset.first = r ? first(r.code) : ''
  if (!r) {
    resStatus.replaceChildren()
    resNote.textContent = ''
    return
  }
  resStatus.replaceChildren(codeOf(r.code), el('span', 'phrase', r.phrase))
  resNote.textContent = note
  // 新しく届いたことが分かるように、紙を右から入れる(動きを減らしているときは色だけ)
  resSlip.classList.remove('arrive')
  void resSlip.offsetWidth
  resSlip.classList.add('arrive')
}

function setScreen(kind: 'idle' | 'wait' | 'list' | 'error') {
  screen.dataset.kind = kind
  if (kind === 'list') {
    const row = el('p', 'scr-row')
    row.append(el('span', '', '1月10日'), el('span', '', '18:00'), el('span', '', '2名'))
    screen.replaceChildren(el('p', 'scr-title', '予約の一覧'), row)
  } else if (kind === 'error') screen.replaceChildren(el('p', 'scr-error', 'エラーが発生しました'))
  else if (kind === 'wait') screen.replaceChildren(el('p', 'scr-wait', '読み込み中…'))
  else screen.replaceChildren(el('p', 'scr-wait', '予約アプリ'))
}

/** 最初の数字で、直す番の側を光らせる。分かってから(4 は場面3、5 は場面5の答えのあと)だけ使う */
function setTurn(t: 'client' | 'server' | null) {
  sideApp.classList.toggle('turn', t === 'client')
  sideServer.classList.toggle('turn', t === 'server')
}

/** リクエストを送り、サーバーの中の①から④を順に光らせて、止まったところで付いた番号を返す */
async function send(req: Request, server: Server, alive: Alive, options: { turn?: boolean; note?: string } = {}): Promise<Response | null> {
  showRes(null)
  setTurn(null)
  clearGates()
  setScreen('wait')
  reqSlip.classList.add('sent')
  wire.dataset.state = 'go'
  if (!(await pause(450, alive))) return null
  const r = respond(req, server)
  for (const g of GATES) {
    markGate(g, 'check')
    if (!(await pause(340, alive))) return null
    if (r.passed.includes(g)) markGate(g, 'pass')
    else {
      markGate(g, r.code === 301 ? 'moved' : 'stop')
      break
    }
  }
  wire.dataset.state = 'back'
  if (!(await pause(300, alive))) return null
  wire.dataset.state = ''
  reqSlip.classList.remove('sent')
  showRes(r, options.note ?? (r.location ? `行き先 ${r.location}` : ''))
  setScreen(r.code === 200 ? 'list' : r.code === 301 ? 'wait' : 'error')
  if (options.turn) {
    const t = turnOf(r.code)
    setTurn(t === 'client' || t === 'server' ? t : null)
  }
  return r
}

function showPipe(req: Request) {
  pipe.hidden = false
  showReq(req)
  clearGates()
  showRes(null)
  setScreen('idle')
}

/* ---------- お客さんからの知らせ ---------- */

const SIDE = { client: 'アプリ', server: 'サーバー' } as const

function drawReports(list: Report[], covered: boolean) {
  reports.hidden = false
  reports.dataset.count = String(list.length)
  reports.replaceChildren(
    ...list.map((r, i) => {
      const card = el('div', 'card')
      card.dataset.id = r.id
      const did = el('p', 'did')
      did.append(el('span', 'no', `${i + 1}件目`), el('span', '', r.did))
      const head = el('p', `head${covered ? ' covered' : ''}`)
      head.append(codeOf(r.code), el('span', 'phrase', r.phrase))
      card.append(did, el('p', 'scr', 'エラーが発生しました'), head, el('b', 'badge'))
      return card
    }),
  )
}
const card = (id: string) => $(`.card[data-id="${id}"]`, reports)
function setBadge(id: string, text: string, kind: '' | 'fixed' | 'back') {
  const b = $('.badge', card(id))
  b.textContent = text
  b.dataset.kind = kind
}

/* ---------- 場面 ---------- */

/** 1. 同じ画面の知らせが2件。画面だけでは、だれに渡すか決められない */
function sceneHook(alive: Alive) {
  const two = REPORTS.slice(0, 2)
  drawReports(two, true)
  mission.innerHTML = MISSION.hook
  ask.textContent = '2件とも、だれに調べてもらいますか？'
  let misses = 0
  const options = () =>
    setControls(
      { label: 'アプリの担当へ', run: () => void both('client') },
      { label: 'サーバーの担当へ', run: () => void both('server') },
      { label: '画面だけでは決められない', run: () => void reveal(true), style: 'wide' },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void reveal(false) }] : []),
    )
  options()

  async function both(side: 'client' | 'server') {
    say('')
    lock()
    two.forEach((r) => setBadge(r.id, '', ''))
    // 2件とも、選んだ側の担当が調べる。原因がその側にあった1件だけが直り、もう1件は戻ってくる
    for (const r of two) {
      if (!(await pause(450, alive))) return
      setBadge(r.id, r.cause === side ? `✓ ${SIDE[side]}で直った` : `↩ ${SIDE[side]}に原因なし`, r.cause === side ? 'fixed' : 'back')
    }
    misses += 1
    say(
      side === 'client'
        ? `${verdict(false)}1件目はアプリの担当が直せましたが、2件目はアプリに原因がなく、戻ってきました。`
        : `${verdict(false)}2件目はサーバーの担当が直せましたが、1件目はサーバーに原因がなく、戻ってきました。`,
    )
    options()
  }

  async function reveal(right: boolean) {
    say('')
    lock()
    two.forEach((r) => setBadge(r.id, '', ''))
    reports.querySelectorAll('.head').forEach((h) => h.classList.remove('covered'))
    if (!(await pause(500, alive))) return
    say(`${right ? verdict(true) : '答えは「画面だけでは決められない」です。'}画面は同じでも、サーバーが返した番号は違いました。`)
    ask.textContent = ''
    setControls({ label: '番号の意味へ', run: () => flow.next() })
  }
}

/** 2. ふつうのやりとり(200)と、引っ越した URL(301) */
function sceneBase(alive: Alive) {
  showPipe(GOOD)
  learn(0)
  mission.innerHTML = MISSION.base
  setControls({
    label: '予約の一覧を頼む',
    run: async () => {
      lock()
      if (!(await send(GOOD, OK, alive))) return
      learn(1, true)
      say(`レスポンスの最初の 200 が${term('status')}です。2 で始まる番号は「できた」という意味です。`)
      mission.innerHTML = MISSION.moved
      setControls({ label: '古い版のアプリで頼む', run: () => void moved() })
    },
  })

  async function moved() {
    say('')
    lock()
    const old: Request = { url: '/bookings', login: true }
    showReq(old, 'url')
    showRes(null)
    clearGates()
    if (!(await pause(400, alive))) return
    const r = await send(old, OK, alive)
    if (!r?.location) return
    // 行き先が書いてあるので、アプリは自動でそちらへ頼み直す
    if (!(await pause(1100, alive))) return
    const next: Request = { url: r.location, login: true }
    showReq(next, 'url')
    if (!(await pause(400, alive))) return
    if (!(await send(next, OK, alive, { note: `1回目は 301 → ${r.location}` }))) return
    learn(2, true)
    say('サーバーは 301 と行き先を返し、アプリは自動でそちらへ頼み直しました。3 で始まる番号は「別の場所へ」です。')
    setControls({ label: '次へ', run: () => flow.next() })
  }
}

/** 3. 404。送り直しても、サーバーを再起動しても変わらない。頼み方を直すと届く */
function sceneNotFound(alive: Alive) {
  const bad: Request = { url: '/reservation', login: true }
  showPipe(bad)
  learn(2)
  const start = respond(bad, OK)
  paintGates(start)
  showRes(start)
  setScreen('error')
  mission.textContent = MISSION.notFound
  let misses = 0
  const options = () =>
    setControls(
      { label: 'もう一度送る', run: () => void again() },
      { label: 'サーバーを再起動する', run: () => void restart() },
      { label: 'URL を直して送る', run: () => void fix(true) },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void fix(false) }] : []),
    )
  options()

  const wrong = (text: string) => {
    misses += 1
    say(`${verdict(false)}${text}`)
    options()
  }
  async function again() {
    say('')
    lock()
    showReq(bad)
    if (!(await send(bad, OK, alive))) return
    wrong('同じリクエストには、サーバーは何度でも同じ 404 を返します。')
  }
  async function restart() {
    say('')
    lock()
    showReq(bad)
    showRes(null)
    clearGates()
    setScreen('wait')
    sideServer.classList.add('restarting')
    if (!(await pause(900, alive))) return
    sideServer.classList.remove('restarting')
    if (!(await send(bad, OK, alive))) return
    wrong('サーバーは止まっていたのではなく、無い URL だと正しく答えていました。')
  }
  async function fix(right: boolean) {
    say('')
    lock()
    setTurn('client')
    if (!(await pause(500, alive))) return
    showReq(GOOD, 'fix')
    if (!(await pause(500, alive))) return
    if (!(await send(GOOD, OK, alive))) return
    showReq(GOOD, 'fix')
    learn(3, true)
    say(`${right ? verdict(true) : '答えは「URL を直して送る」です。'}頼み方を直したら届きました。4 で始まる番号は、頼み方の問題です。`)
    setControls({ label: '次へ', run: () => flow.next() })
  }
}

/** 4. 401 と 403。どちらも 4 で始まり、頼んだ側の番 */
function sceneFour(alive: Alive) {
  showPipe(GOOD)
  learn(3)
  mission.innerHTML = MISSION.four
  const tried = new Set<string>()
  const buttons = () =>
    setControls(
      { label: 'ログインせずに頼む', run: () => void go('nologin') },
      { label: '売上の URL を頼む', run: () => void go('sales') },
      ...(tried.size === 2 ? [{ label: '次へ', run: () => flow.next() }] : []),
    )
  buttons()

  async function go(kind: 'nologin' | 'sales') {
    say('')
    lock()
    const req: Request = kind === 'nologin' ? { url: GOOD.url, login: false } : { url: '/admin/sales', login: true }
    showReq(req, kind === 'nologin' ? 'login' : 'url')
    showRes(null)
    clearGates()
    setTurn(null)
    if (!(await pause(400, alive))) return
    if (!(await send(req, OK, alive, { turn: true }))) return
    tried.add(kind)
    say(
      kind === 'nologin'
        ? `ログインの情報がないので、②の${term('authn')}で止まりました。401 は「だれか分からない」という番号です。`
        : `会員 12 だとは分かりましたが、③の${term('authz')}で断られました。403 は「あなたには許していない」という番号です。`,
    )
    buttons()
  }
}

/** 5. 500。頼み方を変えても変わらない。サーバーの処理を直すと届く */
function sceneFive(alive: Alive) {
  const BROKEN: Server = { broken: true }
  showPipe(GOOD)
  learn(3)
  const start = respond(GOOD, BROKEN)
  paintGates(start)
  showRes(start)
  setScreen('error')
  mission.textContent = MISSION.five
  let misses = 0
  const options = () =>
    setControls(
      { label: 'もう一度送る', run: () => void again(false) },
      { label: 'ログインし直して送る', run: () => void again(true) },
      { label: 'サーバーの処理を直す', run: () => void fix(true) },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void fix(false) }] : []),
    )
  options()

  async function again(relogin: boolean) {
    say('')
    lock()
    showReq(GOOD, relogin ? 'login' : undefined)
    showRes(null)
    clearGates()
    if (!(await pause(400, alive))) return
    if (!(await send(GOOD, BROKEN, alive))) return
    misses += 1
    say(
      relogin
        ? `${verdict(false)}ログインは前から通っていました。止まっているのは④のサーバーの処理です。`
        : `${verdict(false)}リクエストは①から③を通り、④の処理の中で止まっています。同じリクエストでは、また 500 です。`,
    )
    options()
  }
  async function fix(right: boolean) {
    say('')
    lock()
    showReq(GOOD)
    setTurn('server')
    if (!(await pause(500, alive))) return
    markGate('process', 'fixed')
    if (!(await pause(700, alive))) return
    if (!(await send(GOOD, OK, alive))) return
    learn(4, true)
    say(`${right ? verdict(true) : '答えは「サーバーの処理を直す」です。'}サーバーを直したら届きました。5 で始まる番号は、サーバーの中の失敗です。`)
    setControls({ label: '次へ', run: () => flow.next() })
  }
}

/** 6. 番号を見て、1件ずつ、どちらを調べるか決める */
function sceneSort(alive: Alive) {
  drawReports(REPORTS, false)
  learn(4)
  mission.innerHTML = MISSION.sort
  let at = 0
  const focus = () => reports.querySelectorAll<HTMLElement>('.card').forEach((c, i) => c.classList.toggle('now', i === at))
  const options = () =>
    setControls(
      { label: 'アプリを調べる', run: () => void route('client') },
      { label: 'サーバーを調べる', run: () => void route('server') },
    )
  focus()
  options()

  async function route(side: 'client' | 'server') {
    const r = REPORTS[at]
    say('')
    lock()
    setBadge(r.id, '', '')
    card(r.id).classList.add('checking')
    if (!(await pause(450, alive))) return
    card(r.id).classList.remove('checking')
    const right = r.cause === side
    setBadge(r.id, right ? `✓ ${SIDE[side]}で直った` : `↩ ${SIDE[side]}に原因なし`, right ? 'fixed' : 'back')
    say(`${verdict(right)}${right ? r.found : r.clear}`)
    if (!right) return options()
    at += 1
    if (at < REPORTS.length)
      setControls({
        label: '次の知らせ',
        run: () => {
          say('')
          focus()
          options()
        },
      })
    else {
      focus()
      setControls({ label: 'まとめ', run: () => flow.next() })
    }
  }
}

/** 7. 持ち帰る質問 */
function sceneEnding() {
  learn(4)
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneHook, sceneBase, sceneNotFound, sceneFour, sceneFive, sceneSort, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    ask.textContent = ''
    setControls()
    reports.hidden = true
    reports.replaceChildren()
    pipe.hidden = true
    digits.hidden = true
    ending.hidden = true
    setTurn(null)
    sideServer.classList.remove('restarting')
    reqSlip.classList.remove('sent')
    wire.dataset.state = ''
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
