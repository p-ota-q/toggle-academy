import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { OWNER, SID, handle, leaked, lines, pass, send, serveAs, type Pick, type Reply, type Request, type Screen, type Server, type Who } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const stage = $('#stage')
const table = $('#table')
const desk = $('#desk')
const decide = $('#decide')
const ending = $('#ending')

/** 1コマの長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 150 : 600)

addTerms({
  request: {
    title: 'リクエスト',
    body: '<p>ブラウザからサーバーへ送る頼みです。1行目に何をしたいか(GET は「ページをください」、POST は「この内容を受け取ってください」)と、ほしいページの場所(/mypage)を書きます。その下に、Host(どのサイトあてか)などの行が続きます。</p><p>サーバーには送ってきた住所(IP アドレス)も見えますが、同じ Wi-Fi の人どうしは同じ住所に見えることがあり、移動すると変わるので、人を見分ける決め手にはなりません。</p>',
  },
  response: {
    title: 'レスポンス',
    body: '<p>リクエストに対して、サーバーが返す返事です。ページの中身のほか、ブラウザへの頼みの行(ヘッダー)も付けられます。このレッスンでは、そのうち Set-Cookie の行だけを見せています。リクエストとレスポンスの1往復で、1回のやりとりが終わります。</p>',
  },
  sid: {
    title: 'セッションID',
    body: '<p>ログインできた人に、サーバーが決めて渡す番号です。サーバーは、番号とだれかの組を表に書いておきます。この「ログインしてから終わるまでの一続き」をセッションと呼びます。</p><p>番号は、他人に当てられないように、長い乱数にします。</p>',
  },
  setcookie: {
    title: 'Set-Cookie',
    body: '<p>レスポンスに付ける行で、「この値をしまっておいて、次からのリクエストに付けてください」とブラウザに頼みます。</p>',
  },
  cookie: {
    title: 'Cookie',
    body: '<p>ブラウザがサイトごとにしまっておく小さな値です。しまった値は、同じサイトへのリクエストを送るたびに、ブラウザが自動で付けて送ります。使う人は何もしません。</p><p>ブラウザの Cookie を消すとログアウトしたことになるのは、番号を送れなくなるからです。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  login: 'ユキさんがショップのサイトにログインします。サーバーが受け取るのは、届いたリクエストに書いてあることだけです。',
  open: 'ログインできました。続けてマイページを開くと、何が出るでしょうか？',
  both: 'ユキさんはログインしたあとです。同じとき、別の人も同じショップを見ています。',
  which: `サーバーに2枚の${term('request')}が届きました。ユキさんのリクエストはどちらでしょうか？`,
  session: `サーバーを作り直しました。ログインできたら、${term('sid')}という番号を決めて表に書きます。`,
  again: '2台でもう一度、マイページを開きます。',
  which2: '今度はどうでしょう。ユキさんのリクエストはどちらでしょうか？',
  expire: '30分使われなかったセッションIDは、表から消すことにしています。30分たってからマイページを開くと、何が出るでしょうか？',
  stolen: '別の人が、何かの方法でユキさんのセッションIDを写しました。パスワードは知りません。この人がマイページを開くと？',
  ending: 'ログインのしくみを作る人や AI に、これを聞いてみてください。',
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
/** 答えの理由や結果を、絵のすぐ下に要点だけ出す(W34)。下の操作欄に隠れたら、隠れた分だけ送る */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  revealAbove(voice, panel)
}

/* ---------- 絵 ---------- */

const SCREENS: Record<Screen, [string, string]> = {
  shop: ['ショップ', 'おすすめの商品'],
  login: ['ログイン', '名前とパスワード'],
  welcome: ['ようこそ、ユキさん', 'ログインしました'],
  mypage: ['ユキさんのマイページ', '注文の記録 3件'],
  again: ['ログインしてください', '名前とパスワード'],
}
function screen(who: Who, s: Screen, note?: string) {
  const box = $(`#screen-${who}`)
  const [title, sub] = SCREENS[s]
  box.className = `screen ${s}`
  // ユキさんのページが別の人のスマホに出たら、赤くする
  box.classList.toggle('leak', s === 'mypage' && who !== 'yuki')
  box.innerHTML = `<b>${title}</b><small>${note ?? sub}</small>`
}
/** スマホのブラウザがしまっている Cookie */
function jar(who: Who, value?: string, how: '' | 'new' | 'copied' = '') {
  $(`#jar-${who}`).innerHTML = `<span class="k">Cookie</span>${
    value ? `<span class="v ${how}">session=${value}</span>${how === 'copied' ? '<span class="tag">写した</span>' : ''}` : '<span class="v none">なし</span>'
  }`
}
/** スマホとサーバーの間の矢印。下向きがリクエスト、上向きがレスポンス */
function way(who: Who, dir: '' | 'down' | 'up') {
  const w = $(`#way-${who}`)
  w.className = `way ${dir}`
  w.textContent = dir === 'down' ? '↓' : dir === 'up' ? '↑' : '｜'
}
const quiet = () => {
  way('yuki', '')
  way('other', '')
}
/** サーバーの表。sessions を使わないサーバーには出さない */
function drawTable(s: Server, hit?: string, gone?: string) {
  table.hidden = !s.sessions
  if (!s.sessions) return
  const rows = s.table.map(
    (r) =>
      `<span class="row${r.id === hit ? ' hit' : ''}${r.id === gone ? ' gone' : ''}"><span class="id">${r.id}</span><span class="user">${r.user}</span><span class="left">${r.id === gone ? '期限切れ' : `あと${r.left}分`}</span></span>`,
  )
  table.innerHTML = `<span class="table-title">セッションの表</span>${rows.join('') || '<span class="row none">なし</span>'}`
}

/** 届いたリクエストを机に並べる。fresh に入れた行は、ブラウザがいま付けた行として光らせる */
function drawDesk(reqs: Request[], fresh = false) {
  if (!reqs.length) {
    desk.innerHTML = '<p class="desk-empty">なし</p>'
    return []
  }
  desk.innerHTML = reqs
    .map(
      (r) =>
        `<div class="slip"><p class="from">リクエスト</p><code class="lines">${lines(r)
          .map((l) => `<span class="ln${l.startsWith('Cookie') ? ` ck${fresh ? ' new' : ''}` : ''}">${l}</span>`)
          .join('')}</code></div>`,
    )
    .join('')
  return [...desk.querySelectorAll<HTMLElement>('.slip')]
}
/** どのスマホから来たかを、答えたあとで明かす */
function reveal(slips: HTMLElement[], reqs: Request[]) {
  slips.forEach((slip, i) => {
    const from = $('.from', slip)
    from.textContent = `${OWNER[reqs[i].from]}から`
    slip.classList.add('shown', reqs[i].from)
  })
}
/** レスポンスを机に1枚だけ見せる(Set-Cookie を付けたとき) */
function drawReply(value: string) {
  desk.insertAdjacentHTML(
    'beforeend',
    `<div class="slip reply"><p class="from">レスポンス</p><code class="lines"><span class="ln ck new">Set-Cookie: session=${value}</span></code></div>`,
  )
}

/* ---------- やりとり ---------- */

/** スマホからリクエストを送り、サーバーが机に受け取るまで */
async function arrive(reqs: Request[], alive: Alive, fresh = false) {
  quiet()
  decide.textContent = ''
  for (const r of reqs) way(r.from, 'down')
  // ブラウザが Cookie を付けたスマホは、しまった場所を光らせる
  for (const r of reqs) if (r.cookie && fresh) $(`#jar-${r.from} .v`).classList.add('send')
  if (!(await sleep(beat(), alive))) return null
  return drawDesk(reqs, fresh)
}
/** サーバーが決めた結果を、スマホへ返す */
async function answer(reqs: Request[], replies: Reply[], alive: Alive) {
  if (!(await sleep(beat(), alive))) return false
  quiet()
  reqs.forEach((r, i) => {
    way(r.from, 'up')
    screen(r.from, replies[i].screen)
  })
  document.querySelectorAll('.jar .v.send').forEach((v) => v.classList.remove('send'))
  return true
}

/** ログインする(名前とパスワードを送る)。セッションを使うサーバーなら、番号が Cookie にしまわれる */
async function logIn(s: Server, alive: Alive) {
  const r = send('yuki', undefined, 'POST', '/login', { name: 'ユキ', right: true })
  if (!(await arrive([r], alive))) return null
  if (!(await sleep(beat(), alive))) return null
  const reply = handle(s, r)
  decide.textContent = reply.decide
  drawTable(s, reply.row?.id)
  if (reply.setCookie) drawReply(reply.setCookie)
  if (!(await answer([r], [reply], alive))) return null
  if (reply.setCookie) jar('yuki', reply.setCookie, 'new')
  return reply
}

interface Option {
  label: string
  right: boolean
  style?: string
  /** 選んだときの動きを見せ、理由の文を返す。場面を離れたら null */
  run(alive: Alive): Promise<string | null>
}
/** 答えを選ぶ。どれを選んでも、その答えで本当に起きることを動かして見せる。
 *  動いているあいだも答えのボタンは消さず、押せなくするだけにする */
function ask(alive: Alive, options: Option[], next: string, setup: () => void) {
  let busy = false
  let solved = false
  let misses = 0
  const right = options.find((o) => o.right)!
  const draw = () =>
    setControls(
      ...options.map((o) => ({ label: o.label, style: o.style ?? '', disabled: busy, run: () => void pick(o) })),
      ...(solved && !busy ? [{ label: next, style: 'go', run: () => flow.next() }] : []),
      ...(!solved && misses && !busy ? [{ label: '答えを見る', style: 'quiet', run: () => void pick(right, true) }] : []),
    )
  async function pick(o: Option, shown = false) {
    if (busy) return
    busy = true
    say('')
    draw()
    setup()
    const why = await o.run(alive)
    if (why === null) return
    busy = false
    if (o.right) solved = true
    else misses += 1
    say(shown ? `答えは「${o.label}」です。${why}` : `${verdict(o.right)}${why}`)
    draw()
  }
  draw()
}

/** 2台がマイページを開いたときの、サーバーの机。学ぶ人がサーバーになって、どちらをユキさんとして扱うかを選ぶ */
function pickOne(reqs: Request[], why: (pick: Pick) => string, s?: Server): (pick: Pick) => Option['run'] {
  return (pick) => async (alive) => {
    const slips = await arrive(reqs, alive)
    if (!slips) return null
    if (!(await sleep(beat(), alive))) return null
    const replies = serveAs(pick)
    // 学ぶ人の選び方で返す。番号を表で引けた1枚は、表の行も光らせる
    const chosen = pick === 'none' ? -1 : pick
    const row = s && chosen >= 0 ? s.table.find((x) => x.id === reqs[chosen].cookie) : undefined
    if (s && row) {
      drawTable(s, row.id)
      slips[chosen].querySelector('.ck')?.classList.add('hit')
    }
    decide.textContent =
      pick === 'none'
        ? '決め手がない → 2枚ともログインし直してもらう'
        : row
          ? `${pick === 0 ? '左' : '右'}の ${row.id} は表にある → ユキさんのページを返す`
          : `${pick === 0 ? '左' : '右'}をユキさんとして、ユキさんのページを返す`
    reveal(slips, reqs)
    if (!(await answer(reqs, replies, alive))) return null
    return why(pick)
  }
}

/* ---------- 場面 ---------- */

/** 状態を一から作る。どの場面も、入るたびにここから始める */
function fresh(sessions: boolean): Server {
  const s: Server = { sessions, table: [] }
  screen('yuki', 'login')
  screen('other', 'shop')
  jar('yuki')
  jar('other')
  quiet()
  drawTable(s)
  drawDesk([])
  decide.textContent = ''
  return s
}

/** 1. ログインしたのに、次のページでは分からない */
function sceneLogin(alive: Alive) {
  const s = fresh(false)
  mission.textContent = MISSION.login
  const loggedIn = () => {
    quiet()
    screen('yuki', 'welcome')
    drawDesk([])
    decide.textContent = ''
  }
  const open = (why: string) => async (a: Alive) => {
    const r = send('yuki', undefined, 'GET', '/mypage')
    if (!(await arrive([r], a))) return null
    if (!(await sleep(beat(), a))) return null
    const reply = handle(s, r)
    decide.textContent = reply.decide
    if (!(await answer([r], [reply], a))) return null
    return why
  }
  setControls({
    label: 'ログインする',
    run: async () => {
      setControls({ label: 'ログインする', disabled: true, run: () => {} })
      if (!(await logIn(s, alive))) return
      if (!(await sleep(beat(), alive))) return
      loggedIn()
      mission.textContent = MISSION.open
      ask(
        alive,
        [
          { label: 'マイページ', right: false, run: open('さっきログインしたのに、ログインし直しになりました。このリクエストには、だれからかが書いてありません。') },
          { label: 'ログインの画面', right: true, run: open('このリクエストには、だれからかが書いてありません。さっきのログインとは関係のない1回として扱われます。') },
        ],
        '別の人も開いたら？',
        loggedIn,
      )
    },
  })
}

/** 2. 2枚のリクエストは、1文字も違わない */
function sceneTwo(alive: Alive) {
  fresh(false)
  const start = () => {
    screen('yuki', 'welcome')
    screen('other', 'shop')
    quiet()
    drawDesk([])
    decide.textContent = ''
  }
  start()
  mission.textContent = MISSION.both
  // 届いた順は、左が別の人、右がユキさん。机の上の並びは、どのスマホから来たかと関係ない
  const reqs = [send('other', undefined, 'GET', '/mypage'), send('yuki', undefined, 'GET', '/mypage')]
  const run = pickOne(reqs, (pick) =>
    pick === 0
      ? '左は別の人のスマホからでした。ユキさんのページを、別の人に見せてしまいました。'
      : pick === 1
        ? '右はユキさんでしたが、当たったのはたまたまです。2枚は1文字も違わず、決め手がありません。'
        : '2枚は1文字も違いません。だれのリクエストか分からないので、サーバーはどちらにもユキさんのページを返せません。',
  )
  setControls({
    label: '2台ともマイページを開く',
    run: async () => {
      setControls({ label: '2台ともマイページを開く', disabled: true, run: () => {} })
      if (!(await arrive(reqs, alive))) return
      mission.innerHTML = MISSION.which
      const again = () => {
        start()
        drawDesk(reqs)
      }
      again()
      ask(
        alive,
        [
          { label: '左の1枚', right: false, run: run(0) },
          { label: '右の1枚', right: false, run: run(1) },
          { label: '見分けられない', right: true, style: 'wide', run: run('none') },
        ],
        'セッションIDを使う',
        again,
      )
    },
  })
}

/** 3. ログインで番号を渡し、ブラウザが毎回付けて送る */
function sceneSession(alive: Alive) {
  const s = fresh(true)
  mission.innerHTML = MISSION.session
  // 今度は、左がユキさん、右が別の人の順に届く
  const reqs = [send('yuki', SID, 'GET', '/mypage'), send('other', undefined, 'GET', '/mypage')]
  const run = pickOne(
    reqs,
    (pick) =>
      pick === 0
        ? '左には、ブラウザが自動で付けた Cookie の行があります。その番号を表で引けば、ユキさんだと分かります。'
        : pick === 1
          ? '右には Cookie の行がありません。別の人のスマホからで、ユキさんのページを見せてしまいました。'
          : '今度は左にだけ Cookie の行があります。その番号を表で引けば、ユキさんだと分かります。',
    s,
  )
  const opened = () => {
    screen('yuki', 'welcome')
    screen('other', 'shop')
    jar('yuki', SID)
    quiet()
    drawTable(s)
    drawDesk(reqs, true)
    decide.textContent = ''
  }
  const openBoth = async () => {
    setControls({ label: '2台ともマイページを開く', disabled: true, run: () => {} })
    say('')
    // ログインのときの光を消す。ここから光るのは、このボタンで動くもの(ブラウザが付けた Cookie)だけ
    drawTable(s)
    jar('yuki', SID)
    decide.textContent = ''
    if (!(await arrive(reqs, alive, true))) return
    mission.textContent = MISSION.which2
    ask(
      alive,
      [
        { label: '左の1枚', right: true, run: run(0) },
        { label: '右の1枚', right: false, run: run(1) },
        { label: '見分けられない', right: false, style: 'wide', run: run('none') },
      ],
      '30分たったら？',
      opened,
    )
  }
  setControls({
    label: 'ログインする',
    run: async () => {
      setControls({ label: 'ログインする', disabled: true, run: () => {} })
      if (!(await logIn(s, alive))) return
      mission.innerHTML = MISSION.again
      say(`番号は${term('response')}の ${term('setcookie')} の行で届き、ブラウザが ${term('cookie')} にしまいました。`)
      setControls({ label: '2台ともマイページを開く', run: () => void openBoth() })
    },
  })
}

/** ログインしたあとの状態を、すぐに作る(4と5の場面の始め) */
function signedIn() {
  const s = fresh(true)
  handle(s, send('yuki', undefined, 'POST', '/login', { name: 'ユキ', right: true }))
  screen('yuki', 'mypage')
  jar('yuki', SID)
  drawTable(s)
  return s
}

/** 4. 期限が来ると、表から消える */
function sceneExpire(alive: Alive) {
  let s = signedIn()
  mission.textContent = MISSION.expire
  const run = (why: string) => async (a: Alive) => {
    // 30分を、10分ずつ進める。押したらすぐ1回目を進める
    for (let m = 0; m < 3; m++) {
      if (m && !(await sleep(beat(), a))) return null
      const gone = pass(s, 10)
      if (gone.length) {
        s.table = gone // 消える前の行を、期限切れとして一度だけ見せる
        drawTable(s, undefined, gone[0].id)
        s.table = []
      } else drawTable(s)
    }
    if (!(await sleep(beat(), a))) return null
    drawTable(s)
    const r = send('yuki', SID, 'GET', '/mypage')
    if (!(await arrive([r], a, true))) return null
    if (!(await sleep(beat(), a))) return null
    const reply = handle(s, r)
    decide.textContent = reply.decide
    if (!(await answer([r], [reply], a))) return null
    return why
  }
  ask(
    alive,
    [
      { label: 'マイページ', right: false, run: run('スマホには番号が残っていて、送ってもいます。でも表から消えていたので、ログインし直しになりました。') },
      { label: 'ログインの画面', right: true, run: run('ブラウザは番号を送りましたが、表から消えていたので、サーバーにとっては知らない番号でした。') },
    ],
    'セッションIDを写されたら？',
    () => {
      s = signedIn()
    },
  )
}

/** 5. 番号を写されると、パスワードを知らない人でも本人として通る */
function sceneStolen(alive: Alive) {
  let s = signedIn()
  const setup = () => {
    s = signedIn()
    screen('other', 'login', 'パスワードは知らない')
    jar('other', SID, 'copied')
  }
  setup()
  mission.textContent = MISSION.stolen
  const run = (why: string) => async (a: Alive) => {
    const r = send('other', SID, 'GET', '/mypage')
    const slips = await arrive([r], a, true)
    if (!slips) return null
    if (!(await sleep(beat(), a))) return null
    const reply = handle(s, r)
    decide.textContent = reply.decide
    drawTable(s, reply.row?.id)
    slips[0].querySelector('.ck')?.classList.add('hit')
    reveal(slips, [r])
    if (!(await answer([r], [reply], a))) return null
    if (leaked(r, reply)) $('#screen-other small').textContent = '別の人のスマホに出ている'
    return why
  }
  ask(
    alive,
    [
      { label: 'ログインの画面', right: false, run: run('パスワードは送っていませんが、番号が表にあるので、ユキさんとして通りました。') },
      { label: 'ユキさんのページ', right: true, run: run('サーバーが確かめているのは番号だけです。パスワードを知らなくても、ユキさんとして通りました。') },
      { label: 'エラーで止まる', right: false, run: run('このサーバーが見ているのは番号だけです。別のスマホからでも、番号が合えばユキさんとして通ります。') },
    ],
    'まとめ',
    setup,
  )
}

/** 6. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  stage.hidden = true
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneLogin, sceneTwo, sceneSession, sceneExpire, sceneStolen, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    stage.hidden = false
    ending.hidden = true
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
