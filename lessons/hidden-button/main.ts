import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { ACCOUNTS, ADMIN, CODE, JS_LINES, JS_SCRAMBLED, MEMBER, POSTS, decide, removePost, showsButton, type Decision, type Field, type Post, type Request, type Rule } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const stage = $('#stage')
const phones = $('#phones')
const blind = $('#blind')
const lane = $('#lane')
const inbox = $('#inbox')
const code = $('#code')
const accounts = $('#accounts')
const ending = $('#ending')

/** 1コマの長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 150 : 650)

addTerms({
  server: {
    title: 'サーバー',
    body: '<p>掲示板のプログラムが動いているコンピューターです。投稿をしまっておき、届いたリクエストを受け付けて、投稿を消したり断ったりします。</p>',
  },
  js: {
    title: 'JS(JavaScript)',
    body: '<p>ブラウザの中で画面を動かすプログラムです。ページを開くと、サーバーから利用する人のスマホに届きます。</p><p>届いた JS は、そのスマホの中にあるので、だれでも中身を読めます。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>ブラウザからサーバーへ送る頼みです。削除なら、どの投稿を消すかを書いて送ります。</p><p>ボタンは、JS がリクエストを送るきっかけにすぎません。同じリクエストは、ボタンを押さなくても送れます。</p>',
  },
  login: {
    title: 'ログインの Cookie',
    body: '<p>ログインすると、サーバーが発行した長い文字列が Cookie としてブラウザに入り、そのあとのリクエストに毎回付いて届きます。サーバーはそれで、どのアカウントからのリクエストかを調べます。</p><p>このレッスンでは、分かりやすく「アカウント7」のように書いています。</p>',
  },
  role: {
    title: '役割と権限',
    body: '<p>アカウントごとに決めた立場が役割で、立場ごとに決めた「してよいこと」が権限です。この掲示板では、管理者は投稿を削除でき、会員はできません。</p><p>役割は、サーバーのアカウントの表にあります。</p>',
  },
  authn: {
    title: '認証',
    body: '<p>リクエストを送ってきたのがだれかを確かめることです。ログインしているかを見るのが、これにあたります。</p><p>だれかが分かっても、その人が削除してよいかは、まだ分かりません。</p>',
  },
  authz: {
    title: '認可',
    body: '<p>そのアカウントに、その操作をしてよい権限があるかを確かめることです。認証のあとに、サーバーで確かめます。</p>',
  },
  forbidden: {
    title: '403',
    body: '<p>HTTP の答えの番号の1つで、「あなたにはその操作は許されていません」という意味です。サーバーがリクエストを断るときに返します。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  admin: `サークルの掲示板アプリです。削除のボタンは、管理者の画面にだけ出ます。管理者が「傘の忘れ物」を削除します。`,
  shipped: `会員の画面には、削除のボタンがありません。会員のスマホに、削除の${term('request')}の送り方は届いているでしょうか？`,
  direct: `会員がボタンを使わずに、手元の${term('js')}で「会費のお知らせ」の削除を頼みます。${term('server')}はどうするでしょうか？`,
  seat: 'サーバーに見えるのは、届いたリクエストだけです。会員からのリクエストだけを断るには、どこを見ればよいでしょうか？',
  fix: '会員からの削除のリクエストを、断れるように直します。どうすればよいでしょうか？',
  check: '会員から、役割欄に「管理者」と書いた削除のリクエストが届きました。断れるのは、どのコードでしょうか？',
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

/* ---------- 絵: スマホ ---------- */

type Who = 'admin' | 'member'
const accountOf: Record<Who, number> = { admin: ADMIN, member: MEMBER }

/** 配られた JS の見え方。closed はまだ中を見ていない。gone は削除の送り方を配っていない。scrambled は読みにくく書きかえた */
type JsLook = 'closed' | 'open' | 'gone' | 'scrambled'
interface PhoneLook {
  posts: Post[]
  js: JsLook
  /** JS の中で、今動いた行 */
  jsLit?: number[]
  /** 削除のボタンを押した投稿 */
  pressed?: number
  /** 新しい一覧が届いたばかり */
  fresh?: boolean
  /** 画面を使わずに送った */
  unused?: boolean
}
function drawPhone(who: Who, look: PhoneLook) {
  const board = $(`#board-${who}`)
  const button = showsButton(accountOf[who])
  board.className = `board${look.fresh ? ' fresh' : ''}${look.unused ? ' unused' : ''}`
  board.innerHTML = look.posts
    .map(
      (p) =>
        `<li class="post"><span class="title">${p.title}</span>${button ? `<span class="del${look.pressed === p.id ? ' lit' : ''}">削除</span>` : ''}</li>`,
    )
    .join('')
  const js = $(`#js-${who}`)
  js.className = `js ${look.js}`
  const lit = look.jsLit ?? []
  const lines =
    look.js === 'closed'
      ? '<p class="js-closed">まだ中を見ていません</p>'
      : JS_LINES.map((line, i) => {
          if (look.js === 'gone' && i === 1) return '<code class="js-line gone">(会員には配らない)</code>'
          const text = look.js === 'scrambled' ? JS_SCRAMBLED[i] : line
          return `<code class="js-line${lit.includes(i) ? ' lit' : ''}">${text}</code>`
        }).join('')
  js.innerHTML = `<p class="js-title">配られた JS</p>${lines}`
}

/** スマホとサーバーのあいだ。up はサーバーから届くもの、down はサーバーへ送るもの */
function drawLane(dir: '' | 'up' | 'down', label = '', from: Who | 'both' = 'both') {
  lane.className = `lane ${dir} from-${from}`
  lane.innerHTML = dir
    ? `<span class="arrow" aria-hidden="true">${dir === 'up' ? '↑' : '↓'}</span><span class="what">${label}</span><span class="arrow" aria-hidden="true">${dir === 'up' ? '↑' : '↓'}</span>`
    : '<span class="what quiet">インターネット</span>'
}

/* ---------- 絵: サーバー ---------- */

interface Slip {
  req: Request
  lit?: Field[]
  stamp?: 'deleted' | 'refused'
  /** 確かめたときに分かったこと、見つからなかったこと */
  tag?: string
  fresh?: boolean
}
const cell = (key: Field, name: string, value: string, lit: Field[]) =>
  `<span class="cell${lit.includes(key) ? ' lit' : ''}"><span>${name}</span><b>${value}</b></span>`
function drawInbox(slips: Slip[]) {
  inbox.className = 'inbox'
  if (!slips.length) {
    inbox.innerHTML = '<p class="box-title">届いたリクエスト</p><p class="empty">まだありません</p>'
    return
  }
  inbox.innerHTML =
    '<p class="box-title">届いたリクエスト</p><div class="slips">' +
    slips
      .map(({ req, lit = [], stamp, tag, fresh }) => {
        const rows =
          cell('post', '投稿', String(req.post), lit) +
          cell('account', 'アカウント', String(req.account), lit) +
          (req.role ? cell('role', '役割', req.role, lit) : '')
        const mark = stamp ? `<span class="stamp ${stamp}">${stamp === 'deleted' ? '消した' : '断った'}</span>` : ''
        return `<div class="slip${fresh ? ' fresh' : ''}"><p class="slip-title">削除</p><div class="cells">${rows}</div>${tag ? `<span class="slip-tag${tag === '管理者' ? ' admin' : tag === '会員' ? ' member' : ''}">${tag}</span>` : ''}${mark}</div>`
      })
      .join('') +
    '</div>'
}

/** サーバーのコード。rule が null なら、何も確かめない今のコード */
function drawCode(rule: Rule, lit: number[] = [], added = false) {
  code.className = 'code'
  code.innerHTML =
    '<p class="box-title">削除を受け付けるコード</p>' +
    CODE[rule]
      .map((line, i) => `<code class="line${i > 0 ? ' indent' : ''}${lit.includes(i) ? ' lit' : ''}${added && i === 1 ? ' added' : ''}">${line}</code>`)
      .join('')
}

/** 最後の場面の、3つのサーバーのコード */
const CARDS: Rule[] = ['login', 'table', 'field']
const NTH = ['1つ目', '2つ目', '3つ目']
function drawCards(picked?: Rule, d?: Decision) {
  code.className = 'code cards'
  code.innerHTML =
    '<p class="box-title">3つのサーバーの、削除を受け付けるコード</p>' +
    CARDS.map(
      (rule, i) =>
        `<div class="card${rule === picked ? ' picked' : ''}"><span class="nth">${NTH[i]}</span><div class="card-code">${CODE[rule]
          .map((line, j) => `<code class="line${j > 0 ? ' indent' : ''}${rule === picked && d?.lines.includes(j) ? ' lit' : ''}">${line}</code>`)
          .join('')}</div></div>`,
    ).join('')
}

/** サーバーが持っているアカウントの表 */
function drawAccounts(lit: number[] = []) {
  accounts.innerHTML =
    `<span class="box-title">アカウントの表</span>` +
    Object.entries(ACCOUNTS)
      .map(([id, role]) => `<span class="acct${lit.includes(Number(id)) ? ' lit' : ''}">アカウント${id}<b>${role}</b></span>`)
      .join('')
}

/* ---------- 場面の状態 ---------- */

interface State {
  posts: Post[]
  adminJs: JsLook
  memberJs: JsLook
  rule?: Rule
  slips?: Slip[]
  blind?: boolean
}
/** 状態を一から描く。どの場面も、入るたびにここから始める */
function draw(s: State) {
  phones.hidden = false
  lane.hidden = false
  stage.classList.remove('check')
  blind.hidden = !s.blind
  phones.classList.toggle('covered', !!s.blind)
  drawPhone('admin', { posts: s.posts, js: s.adminJs })
  drawPhone('member', { posts: s.posts, js: s.memberJs })
  drawLane('')
  drawInbox(s.slips ?? [])
  drawCode(s.rule ?? 'none')
  drawAccounts()
}

/* ---------- やりとり ---------- */

interface Send {
  who: Who
  req: Request
  rule: Rule
  posts: Post[]
  /** 送ったあと、スマホの JS の見え方 */
  js: { admin: JsLook; member: JsLook }
  /** 道の札。ふつうは「削除のリクエスト」 */
  label?: string
  /** 管理者が画面のボタンを押した */
  pressed?: boolean
  /** 新しく足した行を光らせる */
  added?: boolean
}
/** リクエストがサーバーに届き、サーバーが決めて、新しい一覧がスマホに返るまで。場面を離れたら null */
async function send(s: Send, alive: Alive): Promise<{ decision: Decision; posts: Post[] } | null> {
  const other: Who = s.who === 'admin' ? 'member' : 'admin'
  const phoneOf = (who: Who, more: Partial<PhoneLook> = {}) => drawPhone(who, { posts: s.posts, js: s.js[who], ...more })
  // 前のリクエストと結果は消してから送る。新しいリクエストが届くまで、前の結果を出したままにしない(W07)
  drawInbox([])
  drawAccounts()
  drawCode(s.rule, [], s.added)
  phoneOf(other)
  // ボタンを押したときは、画面のボタンと JS の送る行が光る。ボタンを使わないときは、JS の送る行だけが光る
  phoneOf(s.who, { pressed: s.pressed ? s.req.post : undefined, jsLit: [1], unused: !s.pressed })
  if (!(await sleep(beat() / 2, alive))) return null
  drawLane('down', s.label ?? '削除のリクエスト', s.who)
  if (!(await sleep(beat(), alive))) return null
  drawInbox([{ req: s.req, fresh: true }])
  drawLane('')
  if (!(await sleep(beat(), alive))) return null
  const d = decide(s.rule, s.req)
  drawCode(s.rule, d.lines, s.added)
  drawInbox([{ req: s.req, lit: d.read.filter((f) => f !== 'post' || d.deleted) }])
  if (d.looked !== null) drawAccounts([d.looked])
  if (!(await sleep(beat(), alive))) return null
  drawInbox([{ req: s.req, lit: d.read.filter((f) => f !== 'post' || d.deleted), stamp: d.deleted ? 'deleted' : 'refused' }])
  if (!(await sleep(beat() / 2, alive))) return null
  // サーバーの答えが、スマホに返る。消したときは、どちらのスマホの一覧からも消える
  const posts = d.deleted ? removePost(s.posts, s.req.post) : s.posts
  drawLane('up', d.deleted ? '新しい一覧' : '断りました(403)', d.deleted ? 'both' : s.who)
  if (!(await sleep(beat() / 2, alive))) return null
  if (d.deleted) {
    drawPhone('admin', { posts, js: s.js.admin, fresh: true })
    drawPhone('member', { posts, js: s.js.member, fresh: true })
  }
  if (!(await sleep(beat() / 2, alive))) return null
  drawLane('')
  return { decision: d, posts }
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
  // 長い答えは、1つずつ段に並べる(W19)
  controls.classList.toggle('long', options.some((o) => o.label.length > 9))
  const show = () =>
    setControls(
      ...options.map((o) => ({ label: o.label, style: o.style ?? '', disabled: busy, run: () => void pick(o) })),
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
    if (why === null) return
    busy = false
    if (o.right) solved = true
    else misses += 1
    say(shown ? `答えは「${o.label}」です。${why}` : `${verdict(o.right)}${why}`)
    show()
  }
  show()
}

/* ---------- 場面 ---------- */

const afterAdmin = () => removePost(POSTS, 2)
const memberReq: Request = { post: 3, account: MEMBER }
const adminReq: Request = { post: 2, account: ADMIN }

/** 1. 管理者がボタンを押すと、JS がリクエストを送り、サーバーが消す */
function sceneAdmin(alive: Alive) {
  draw({ posts: POSTS, adminJs: 'closed', memberJs: 'closed' })
  // 押すと動くもの(管理者の画面の削除のボタン)を光らせておく
  drawPhone('admin', { posts: POSTS, js: 'closed', pressed: 2 })
  mission.textContent = MISSION.admin
  const label = '管理者の画面で削除を押す'
  setControls({
    label,
    run: async () => {
      hold(label)
      // ボタンを押すと、画面の裏の JS の送る行が動く。管理者の JS を、ここで初めて開いて見せる
      const r = await send({ who: 'admin', req: adminReq, rule: 'none', posts: POSTS, js: { admin: 'open', member: 'closed' }, pressed: true }, alive)
      if (!r) return
      say(`ボタンは、${term('js')}が${term('request')}を送るきっかけです。投稿を消したのは、${term('server')}です。`)
      setControls({ label: '会員の画面を見る', style: 'go', run: () => flow.next() })
    },
  })
}

/** 2. 会員のスマホにも、同じ JS が届いている */
function sceneShipped(alive: Alive) {
  const start = () => draw({ posts: afterAdmin(), adminJs: 'open', memberJs: 'closed' })
  start()
  mission.innerHTML = MISSION.shipped
  const run = (why: string) => async (a: Alive) => {
    drawLane('up', '画面の JS(全員に同じファイル)')
    if (!(await sleep(beat(), a))) return null
    drawPhone('admin', { posts: afterAdmin(), js: 'open', jsLit: [1] })
    drawPhone('member', { posts: afterAdmin(), js: 'open', jsLit: [1] })
    if (!(await sleep(beat() / 2, a))) return null
    drawLane('')
    return why
  }
  ask(
    alive,
    [
      { label: '届いている', right: true, run: run('どちらにも同じ JS が届いています。会員の画面では、ボタンを出す行がボタンを出さないだけです。') },
      { label: '届いていない', right: false, run: run('会員のスマホにも、同じ JS が届いています。ボタンが出ないだけで、送り方は手元にあります。') },
    ],
    '会員が送ったら？',
    start,
  )
}

/** 3. 会員がボタンを使わずに送ると、確かめないサーバーは消す */
function sceneDirect(alive: Alive) {
  const start = () => {
    draw({ posts: afterAdmin(), adminJs: 'open', memberJs: 'open' })
    // 会員が使うのは、画面ではなく、手元の JS の送る行
    drawPhone('member', { posts: afterAdmin(), js: 'open', jsLit: [1] })
  }
  start()
  mission.innerHTML = MISSION.direct
  const run = (why: string) => async (a: Alive) => {
    const r = await send({ who: 'member', req: memberReq, rule: 'none', posts: afterAdmin(), js: { admin: 'open', member: 'open' } }, a)
    return r ? why : null
  }
  ask(
    alive,
    [
      { label: '消す', right: true, run: run('このコードは、だれからのリクエストかを見ないで消します。管理者の画面からも消えました。') },
      { label: '断る', right: false, run: run('断る行がないので、会員からのリクエストでも消しました。管理者の画面からも消えました。') },
    ],
    'サーバーから見ると？',
    start,
  )
}

/** 4. サーバーの席から見ると、2つのリクエストはボタンでは見分けられない。分かるのはログインだけ */
function sceneSeat(alive: Alive) {
  const slips = (more: (req: Request) => Partial<Slip> = () => ({})): Slip[] =>
    [adminReq, memberReq].map((req) => ({ req, ...more(req) }))
  const start = () => draw({ posts: removePost(afterAdmin(), 3), adminJs: 'open', memberJs: 'open', slips: slips(), blind: true })
  start()
  mission.textContent = MISSION.seat
  /** リクエストの欄を、上から順に見ていく */
  const scan = async (a: Alive) => {
    for (const f of ['post', 'account'] as Field[]) {
      drawInbox(slips(() => ({ lit: [f] })))
      if (!(await sleep(beat() / 2, a))) return false
    }
    return true
  }
  const missing = (tag: string, why: string) => async (a: Alive) => {
    if (!(await scan(a))) return null
    drawInbox(slips(() => ({ tag })))
    return why
  }
  ask(
    alive,
    [
      {
        label: 'ボタンを押したか',
        right: false,
        run: missing('ボタンの欄なし', 'リクエストには、ボタンを押したかは書いてありません。どちらも同じ形で届きます。'),
      },
      {
        label: 'どの画面からか',
        right: false,
        run: missing('同じアプリから', '会員も同じアプリのページを開いて送ったので、どの画面からかでは見分けられません。'),
      },
      {
        label: 'だれのログインか',
        right: true,
        run: async (a) => {
          drawInbox(slips(() => ({ lit: ['account'] })))
          if (!(await sleep(beat() / 2, a))) return null
          drawAccounts([ADMIN, MEMBER])
          drawInbox(slips((req) => ({ lit: ['account'], tag: ACCOUNTS[req.account] })))
          return `${term('login')}で、どのアカウントからかが分かります。${term('role', '役割')}は、サーバーのアカウントの表で調べます。`
        },
      },
    ],
    'サーバーを直す',
    start,
  )
}

/** 5. 直す。画面の側を変えても、サーバーが確かめなければ消える */
function sceneFix(alive: Alive) {
  const start = () => draw({ posts: afterAdmin(), adminJs: 'open', memberJs: 'open' })
  start()
  mission.textContent = MISSION.fix
  const posts = afterAdmin()
  const changeJs = (look: JsLook, label: string, why: string) => async (a: Alive) => {
    // 先に、会員のスマホの JS を変えて見せる
    drawPhone('member', { posts, js: look, jsLit: look === 'scrambled' ? [0, 1] : [] })
    if (!(await sleep(beat(), a))) return null
    const r = await send({ who: 'member', req: memberReq, rule: 'none', posts, js: { admin: 'open', member: look }, label }, a)
    return r ? why : null
  }
  ask(
    alive,
    [
      {
        label: '会員には送り方を配らない',
        right: false,
        run: changeJs('gone', '自分で作った同じリクエスト', '送り方を配らなくても、同じ形のリクエストは作れます。サーバーは消しました。'),
      },
      {
        label: '送り方を読みにくく書きかえる',
        right: false,
        run: changeJs('scrambled', '削除のリクエスト', '読みにくくしても、JS は同じリクエストを送ります。サーバーは消しました。'),
      },
      {
        label: 'サーバーで管理者か確かめる',
        right: true,
        run: async (a) => {
          drawCode('table', [1], true)
          if (!(await sleep(beat(), a))) return null
          const r = await send({ who: 'member', req: memberReq, rule: 'table', posts, js: { admin: 'open', member: 'open' }, added: true }, a)
          if (!r) return null
          return `アカウント7は会員なので、${term('forbidden', '403')}を返して断りました。管理者からなら、これまでどおり消します。`
        },
      },
    ],
    'ほかのコードも見る',
    start,
  )
}

/** 6. 3つのサーバーのコードから、会員を断れるものを見つける */
function sceneCheck(alive: Alive) {
  const req: Request = { post: 3, account: MEMBER, role: '管理者' }
  const start = () => {
    draw({ posts: afterAdmin(), adminJs: 'open', memberJs: 'open', slips: [{ req }] })
    phones.hidden = true
    lane.hidden = true
    stage.classList.add('check')
    drawCards()
  }
  start()
  mission.textContent = MISSION.check
  const run = (rule: Rule, why: string) => async (a: Alive) => {
    const d = decide(rule, req)
    drawCards(rule, { ...d, lines: [0] })
    if (!(await sleep(beat() / 2, a))) return null
    const read = d.read.filter((f) => f !== 'post' || d.deleted)
    drawInbox([{ req, lit: read }])
    if (d.looked !== null) drawAccounts([d.looked])
    drawCards(rule, d)
    if (!(await sleep(beat(), a))) return null
    drawInbox([{ req, lit: read, stamp: d.deleted ? 'deleted' : 'refused' }])
    return why
  }
  ask(
    alive,
    [
      { label: NTH[0], right: false, run: run('login', `ログインしているか(${term('authn')})だけを見ています。会員もログインしているので、消しました。`) },
      { label: NTH[1], right: true, run: run('table', `役割欄は使わずに、アカウントの表で会員と分かったので断りました。これが${term('authz')}です。`) },
      { label: NTH[2], right: false, run: run('field', '役割欄は、送る人が書いた値です。会員が「管理者」と書いたので、消しました。') },
    ],
    'まとめ',
    start,
  )
}

/** 7. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  stage.hidden = true
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneAdmin, sceneShipped, sceneDirect, sceneSeat, sceneFix, sceneCheck, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    controls.classList.remove('long')
    stage.hidden = false
    ending.hidden = true
  },
})

flow.go(0)
