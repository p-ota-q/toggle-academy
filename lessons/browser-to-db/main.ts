import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { ADDED, NAME, POLICY_TEXT, answer, spending, type Answer, type Fate, type Policy, type Request, type Row, type Table, type Who } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const stage = $('#stage')
const owner = $('#owner')
const screenRule = $('#screen-rule')
const list = $('#list')
const slip = $('#slip')
const band = $('#band')
const db = $('#db')
const ending = $('#ending')

/** 1コマの長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 150 : 600)

addTerms({
  baas: {
    title: 'クラウドの DB(BaaS)',
    body: '<p>画面のコードから直接使える、クラウドの DB や認証のサービスです。BaaS とも呼ばれます。自分でサーバーを作らなくても、アプリが動きます。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>画面のコードが DB へ送る頼みです。どの表の、どの行がほしいかを書いて送ります。</p><p>書いて送るのは、利用する人のスマホの中で動くコードです。</p>',
  },
  apikey: {
    title: '鍵',
    body: '<p>DB のサービスが、どのアプリからのリクエストかを見分けるための文字列です。画面のコードに書いておき、リクエストに付けて送ります。</p><p>パスワードとは違い、だれが頼んでいるかはこの鍵では分かりません。</p>',
  },
  token: {
    title: 'ログイン',
    body: '<p>ログインすると、サービスが署名を付けた文字列(トークン)を発行し、リクエストに付けて送ります。DB はこれで、だれのリクエストかを知ります。</p><p>書きかえると署名が合わなくなるので、別の人になりすますことはできません。</p>',
  },
  where: {
    title: '条件',
    body: '<p>表のうち、どの行がほしいかを DB に伝える部分です。画面のコードが書いて送ります。</p><p>DB は、条件に合う行を返します。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>アプリのプログラムを動かすコンピューターです。サーバーを置く作りでは、画面からのリクエストをサーバーが受け取り、確かめてから DB に頼みます。</p><p>このアプリでは、サーバーを作らず、画面が DB に直接頼みます。</p>',
  },
  rls: {
    title: '行ごとの決まり(行レベルセキュリティ)',
    body: '<p>DB が行ごとに、ログインした人にその行を読ませてよいかを確かめる仕組みです。リクエストの条件に何と書いてあっても、決まりに合わない行は返しません。</p><p>表ごとに有効にします。有効にしていない表には、決まりを書いても効きません。</p>',
  },
  account: {
    title: 'アカウント',
    body: '<p>このアプリは、メールアドレスがあればだれでもアカウントを作れます。ログインしている人は、知らない人かもしれません。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  open: `AI に頼んで、サーバーなしの家計簿アプリを作りました。画面のコードが${term('baas', 'クラウドの DB')}に直接${term('request')}を送ります。開いてみます。`,
  key: 'リクエストには、画面のコードに書いてある鍵が付いています。この鍵を持っているのはだれでしょうか？',
  direct: '画面のコードはスマホで動くので、リクエストは書きかえられます。公開前に、条件を消して送ってみます。何が返るでしょうか？',
  where: 'ほかの人の行が、あなたのスマホに届かないようにします。「ほかの人の行は渡さない」という決まりを、どこに書きますか？',
  policy: `決まりの書き方を AI に聞くと、案が2つ出ました。Aさんの${term('account', 'アカウント')}で確かめると、あなたの行が届かないのはどちらでしょうか？`,
  tables: '表を2つ足して、どの表にも決まりを書きました。それでも、ほかの人の行まで返ってくる表はどれでしょうか？',
  ending: '画面から DB を使うアプリを作る人や AI に、これを聞いてみてください。',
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

const chip = (who: Who | null) => (who ? `<span class="who who-${who}">${NAME[who]}</span>` : '<span class="who who-all">全員向け</span>')
const rowHtml = (r: Row, extra = '', tag = '') =>
  `<li class="row${extra}">${chip(r.owner)}<span class="text">${r.text}</span>${r.note ? `<b class="note">${r.note}</b>` : ''}${tag ? `<span class="tag">${tag}</span>` : ''}</li>`

interface PhoneLook {
  me: Who
  /** 画面に届いた行。null はまだ開いていない、または届くのを待っている */
  rows: Row[] | null
  /** 画面のコードで、ほかの人の行を出さないようにしている */
  hideOthers?: boolean
  fresh?: boolean
  lit?: boolean
}
function drawPhone(look: PhoneLook) {
  stage.dataset.me = look.me
  owner.textContent = `${NAME[look.me]}のスマホ`
  screenRule.hidden = !look.hideOthers
  list.className = `list${look.fresh ? ' fresh' : ''}`
  $('#phone').classList.toggle('lit', !!look.lit)
  if (look.rows === null) {
    list.innerHTML = '<li class="empty">まだ何も届いていません</li>'
    return
  }
  if (!look.rows.length) {
    list.innerHTML = '<li class="empty">届いた行はありません</li>'
    return
  }
  list.innerHTML = look.rows
    .map((r) => {
      const other = r.owner !== null && r.owner !== look.me
      if (!other) return rowHtml(r)
      return look.hideOthers ? rowHtml(r, ' other hid') : rowHtml(r, ' other')
    })
    .join('')
}

/** ページを開いた人たち。どの人のスマホにも、同じ画面のコードが届く */
type Visitor = 'you' | 'a' | 'guest'
const VISITORS: { id: Visitor; name: string; sub: string }[] = [
  { id: 'you', name: 'あなた', sub: 'ログイン中' },
  { id: 'a', name: 'Aさん', sub: 'ログイン中' },
  { id: 'guest', name: '知らない人', sub: 'ログインなし' },
]
function drawVisitors(got: Visitor[]) {
  delete stage.dataset.me
  owner.textContent = 'ページを開いた人'
  screenRule.hidden = true
  $('#phone').classList.remove('lit')
  list.className = 'list visitors'
  list.innerHTML = VISITORS.map(
    (v) =>
      `<li class="visitor${got.includes(v.id) ? ' got' : ''}"><span class="vname">${v.name}<small>${v.sub}</small></span><span class="key-chip">${got.includes(v.id) ? '鍵あり' : ''}</span></li>`,
  ).join('')
}

/* ---------- 絵: リクエスト ---------- */

type Field = 'table' | 'key' | 'login' | 'where'
interface SlipLook {
  req: Request
  /** 条件を消した */
  struck?: boolean
  lit?: Field[]
  /** 鍵が公開用だと分かった */
  publicKey?: boolean
  sent?: boolean
}
function drawSlip(s: SlipLook) {
  const lit = s.lit ?? []
  const field = (key: Field, name: string, value: string, extra = '') =>
    `<div class="field${lit.includes(key) ? ' lit' : ''}${extra}"><span class="k">${name}</span><b class="v">${value}</b></div>`
  const where = s.req.where ? `持ち主 = ${NAME[s.req.where]}` : ''
  slip.className = `slip${s.sent ? ' sent' : ''}`
  slip.innerHTML =
    `<div class="slip-title">${term('request')}</div>` +
    field('table', '表', s.req.table) +
    field('key', term('apikey', '鍵'), `7f3a9c…${s.publicKey ? '<small>公開用</small>' : ''}`) +
    field('login', term('token', 'ログイン'), s.req.login ? NAME[s.req.login] : 'なし') +
    (s.struck
      ? field('where', term('where', '条件'), '<s>持ち主 = …</s><span class="visually-hidden">(消した)</span>', ' struck')
      : field('where', term('where', '条件'), where))
}

/* ---------- 絵: サーバーのない道 ---------- */

function drawBand(dir: '' | 'down' | 'up') {
  band.className = `band ${dir}`
  band.innerHTML =
    `<span class="no-server">${term('server')}(作っていない)</span>` +
    `<span class="flow f-down" aria-hidden="${dir !== 'down'}">↓ リクエスト</span>` +
    `<span class="flow f-up" aria-hidden="${dir !== 'up'}">↑ 行が返る</span>`
}

/* ---------- 絵: DB ---------- */

const FATE_TAG: Record<Fate, string> = { sent: '返す', rule: '決まりで外す', where: '' }
const fateClass = (f?: Fate) => (f ? ` fate-${f}` : '')
function ruleHtml(t: Table, lit = false) {
  const state = t.enabled && t.policy !== 'none' ? 'on' : 'off'
  const text = !t.enabled && t.policy === 'none' ? 'なし' : `${POLICY_TEXT[t.policy]}${t.enabled ? '' : '<small>(無効)</small>'}`
  return `<p class="rule ${state}${lit ? ' lit' : ''}"><span class="rule-name">行ごとの決まり</span><b>${text}</b></p>`
}
/** 表を1つ描く。fate があれば、DB がその行をどうしたかを見せる */
function drawDb(t: Table, fate?: Answer['fate'], opts: { ruleLit?: boolean; pending?: boolean; ruleText?: string } = {}) {
  db.className = 'db one'
  const rows = t.rows.map((r) => rowHtml(r, fateClass(fate?.[r.id]), fate ? FATE_TAG[fate[r.id]] : '')).join('')
  db.innerHTML =
    `<p class="db-title">クラウドの DB<span>表「${t.name}」</span></p><ul class="rows">${rows}</ul>` +
    (opts.pending || opts.ruleText
      ? `<p class="rule ${opts.pending ? 'pending' : 'on'}${opts.ruleLit ? ' lit' : ''}"><span class="rule-name">行ごとの決まり</span><b>${opts.ruleText ?? '2つの案のどちらか'}</b></p>`
      : ruleHtml(t, opts.ruleLit))
}
/** 表をいくつも描く(表を足した場面)。picked の表に、DB がどうしたかを見せる */
function drawTables(tables: Table[], picked?: string, fate?: Answer['fate']) {
  db.className = 'db many'
  db.innerHTML =
    '<p class="db-title">クラウドの DB<span>表と、行ごとの決まり</span></p>' +
    tables
      .map((t) => {
        const on = picked === t.name
        const dots = t.rows
          .map((r) => {
            const f = on ? fate?.[r.id] : undefined
            return `<span class="dot${fateClass(f)}">${r.owner ? NAME[r.owner] : '全員向け'}</span>`
          })
          .join('')
        const state = t.enabled ? '<span class="state on">有効</span>' : '<span class="state off">無効</span>'
        return `<div class="tcard${on ? ' picked' : ''}"><p class="thead">表「${t.name}」</p><p class="tpolicy">${state}<span>${POLICY_TEXT[t.policy]}</span></p><p class="dots">${dots}</p></div>`
      })
      .join('')
}

/* ---------- やりとり ---------- */

interface Send {
  me: Who
  table: Table
  req: Request
  struck?: boolean
  hideOthers?: boolean
  /** 表をいくつも描く場面 */
  tables?: Table[]
  /** DB の決まりを、書き方ではなく、したいことで見せる */
  ruleText?: string
  /** 鍵が公開用だと、もう分かっている(場面2のあと) */
  publicKey?: boolean
}
/** リクエストが DB に届き、DB が行を選んで返し、スマホに出るまで。場面を離れたら null */
async function send(s: Send, alive: Alive): Promise<Answer | null> {
  const a = answer(s.table, s.req)
  const drawStore = (fate?: Answer['fate']) => (s.tables ? drawTables(s.tables, s.table.name, fate) : drawDb(s.table, fate, { ruleText: s.ruleText }))
  // 前の結果は、新しいリクエストを送る前に消す(W07、W13)
  drawPhone({ me: s.me, rows: null, hideOthers: s.hideOthers })
  drawStore()
  drawSlip({ req: s.req, struck: s.struck, publicKey: s.publicKey ?? true, sent: true })
  if (!(await sleep(beat() / 2, alive))) return null
  drawBand('down')
  if (!(await sleep(beat(), alive))) return null
  // DB が、決まりと条件で行を選ぶ
  drawStore(a.fate)
  drawSlip({ req: s.req, struck: s.struck, publicKey: s.publicKey ?? true })
  if (!(await sleep(beat() * 1.3, alive))) return null
  drawBand('up')
  if (!(await sleep(beat(), alive))) return null
  drawPhone({ me: s.me, rows: a.rows, hideOthers: s.hideOthers, fresh: true })
  drawBand('')
  return a
}

interface Option {
  label: string
  right: boolean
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
  const show = () =>
    setControls(
      ...options.map((o) => ({ label: o.label, style: 'pick', disabled: busy, run: () => void pick(o) })),
      ...(solved && !busy ? [{ label: next, style: 'go', run: () => flow.next() }] : []),
      ...(!solved && misses && !busy ? [{ label: '答えを見る', style: 'quiet', run: () => void pick(right, true) }] : []),
    )
  async function pick(o: Option, shown = false) {
    if (busy) return
    busy = true
    say('')
    show()
    setup()
    // 背の低い画面では、DB が下の操作欄に隠れることがある。DB で起きることが見えるところまで送る(W26、W27)
    revealAbove(db, panel)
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

/* ---------- 場面 ---------- */

const mine: Request = { table: '支出', login: 'you', where: 'you' }
const noWhere = (login: Who, table = '支出'): Request => ({ table, login, where: null })
const MY_ROWS = answer(spending(false, 'none'), mine).rows

/** 1. サーバーなしで、画面が DB に直接頼む。あなたの行だけが返る */
function sceneOpen(alive: Alive) {
  drawPhone({ me: 'you', rows: null, lit: true })
  drawSlip({ req: mine })
  drawBand('')
  drawDb(spending(false, 'none'))
  mission.innerHTML = MISSION.open
  const label = 'アプリを開く'
  setControls({
    label,
    run: async () => {
      hold(label)
      const a = await send({ me: 'you', table: spending(false, 'none'), req: mine, publicKey: false }, alive)
      if (!a) return
      say(`DB には全員の行がありますが、${term('where', '条件')}に合うあなたの2行だけが返りました。`)
      setControls({ label: '次へ', style: 'go', run: () => flow.next() })
    },
  })
}

/** 2. 鍵は、ページを開いた全員に届く */
function sceneKey(alive: Alive) {
  const start = () => {
    drawVisitors([])
    drawSlip({ req: mine, lit: ['key'] })
    drawBand('')
    drawDb(spending(false, 'none'))
  }
  start()
  mission.textContent = MISSION.key
  const deliver = (why: string) => async (a: Alive) => {
    const got: Visitor[] = []
    drawBand('up')
    band.querySelector('.f-up')!.textContent = '↑ 画面のコード'
    for (const v of VISITORS) {
      if (!(await sleep(beat() / 1.5, a))) return null
      got.push(v.id)
      drawVisitors(got)
    }
    drawBand('')
    drawSlip({ req: mine, lit: ['key'], publicKey: true })
    return why
  }
  ask(
    alive,
    [
      { label: 'あなただけ', right: false, run: deliver('Aさんにも、ログインしていない人にも、ページと一緒に鍵が届きました。') },
      { label: 'ログインした人', right: false, run: deliver('ログインしていない人にも、ページを開いただけで鍵が届きました。') },
      {
        label: '開いた人全員',
        right: true,
        run: deliver('画面のコードは、開いた人全員に配られます。この鍵は、配られても困らないように作られた公開用の鍵です。'),
      },
    ],
    '次へ',
    start,
  )
}

/** 3. 条件を消して送ると、DB は全員の行を返す */
function sceneDirect(alive: Alive) {
  const start = () => {
    drawPhone({ me: 'you', rows: MY_ROWS })
    drawSlip({ req: noWhere('you'), struck: true, lit: ['where'], publicKey: true })
    drawBand('')
    drawDb(spending(false, 'none'))
  }
  start()
  mission.textContent = MISSION.direct
  const run = (why: string) => async (a: Alive) => {
    const r = await send({ me: 'you', table: spending(false, 'none'), req: noWhere('you'), struck: true }, a)
    return r ? why : null
  }
  ask(
    alive,
    [
      { label: 'あなたの行だけ', right: false, run: run('全員の4行が返りました。条件を消したので、DB は表の行を全部返します。') },
      { label: '何も返らない', right: false, run: run('鍵が合っているので、DB は受け付けて全員の行を返しました。') },
      {
        label: '全員の行',
        right: true,
        run: run('DB は条件のとおりに返します。「あなたの分だけ」は、画面のコードが条件に書いていただけでした。'),
      },
    ],
    '次へ',
    start,
  )
}

/** 4. 決まりを画面に書いても、行はスマホまで届く。DB に書くと、DB が外す */
function sceneWhere(alive: Alive) {
  const start = () => {
    drawPhone({ me: 'you', rows: MY_ROWS })
    drawSlip({ req: noWhere('you'), struck: true, publicKey: true })
    drawBand('')
    drawDb(spending(false, 'none'))
  }
  start()
  mission.textContent = MISSION.where
  ask(
    alive,
    [
      {
        label: '画面のコード',
        right: false,
        run: async (a) => {
          drawPhone({ me: 'you', rows: MY_ROWS, hideOthers: true, lit: true })
          if (!(await sleep(beat(), a))) return null
          const r = await send({ me: 'you', table: spending(false, 'none'), req: noWhere('you'), struck: true, hideOthers: true }, a)
          return r ? '4行ともスマホに届いています。画面に出さないだけで、スマホの中では読めます。' : null
        },
      },
      {
        label: 'DB',
        right: true,
        run: async (a) => {
          const table = spending(true, 'owner')
          const ruleText = 'ほかの人の行は渡さない'
          drawDb(table, undefined, { ruleLit: true, ruleText })
          if (!(await sleep(beat(), a))) return null
          const r = await send({ me: 'you', table, req: noWhere('you'), struck: true, ruleText }, a)
          return r
            ? `DB が${term('rls', '行ごとの決まり')}で持ち主を見て、ほかの人の行を外しました。条件がなくても、あなたの行だけが返ります。`
            : null
        },
      },
    ],
    'Aさんでも確かめる',
    start,
  )
}

/** 5. 「ログインしていれば読める」では、ログインした別の人に全員の行が返る */
function scenePolicy(alive: Alive) {
  const pending = spending(true, 'owner')
  const start = () => {
    drawPhone({ me: 'a', rows: null })
    drawSlip({ req: noWhere('a'), struck: true, publicKey: true, lit: ['login'] })
    drawBand('')
    drawDb(pending, undefined, { pending: true })
  }
  start()
  mission.innerHTML = MISSION.policy
  const run = (policy: Policy, why: string) => async (a: Alive) => {
    const table = spending(true, policy)
    drawDb(table, undefined, { ruleLit: true })
    if (!(await sleep(beat(), a))) return null
    const r = await send({ me: 'a', table, req: noWhere('a'), struck: true }, a)
    return r ? why : null
  }
  ask(
    alive,
    [
      {
        label: POLICY_TEXT.login,
        right: false,
        run: run('login', 'Aさんもログインしているので、あなたの行まで返りました。アカウントは、だれでも作れます。'),
      },
      {
        label: POLICY_TEXT.owner,
        right: true,
        run: run('owner', 'DB が行の持ち主とログインした人を比べて、Aさんには Aさんの行だけを返しました。'),
      },
    ],
    '表を足したら？',
    start,
  )
}

/** 6. 決まりを書いても、有効にしていない表には効かない */
function sceneTables(alive: Alive) {
  const start = () => {
    drawPhone({ me: 'you', rows: null })
    drawSlip({ req: noWhere('you', '…'), struck: true, publicKey: true, lit: ['table'] })
    drawBand('')
    drawTables(ADDED)
  }
  start()
  mission.textContent = MISSION.tables
  const run = (name: string, why: string) => async (a: Alive) => {
    const table = ADDED.find((t) => t.name === name)!
    const r = await send({ me: 'you', table, req: noWhere('you', name), struck: true, tables: ADDED }, a)
    return r ? why : null
  }
  ask(
    alive,
    [
      { label: '支出', right: false, run: run('支出', '決まりが有効なので、あなたの行だけが返りました。') },
      {
        label: 'メモ',
        right: true,
        run: run('メモ', `決まりが書いてあっても、${term('rls', '有効')}にしていない表には効きません。全員のメモが返りました。`),
      },
      { label: 'お知らせ', right: false, run: run('お知らせ', '全員に見せるための表で、決まりもそう書いてあります。ほかの人の行はありません。') },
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

const flow = createScenes([sceneOpen, sceneKey, sceneDirect, sceneWhere, scenePolicy, sceneTables, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    stage.hidden = false
    ending.hidden = true
  },
})

flow.go(0)
