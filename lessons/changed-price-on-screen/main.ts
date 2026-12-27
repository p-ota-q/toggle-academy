import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { CODE, DB, ITEM, TAMPERED, charge, editPrice, openPage, orderFrom, orderLines, reload, type Order, type Page, type Part, type Result, type Rule, type Token } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const stage = $('#stage')
const phones = $('#phones')
const lane = $('#lane')
const db = $('#db')
const inbox = $('#inbox')
const calc = $('#calc')
const ending = $('#ending')

/** 1コマの長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 150 : 650)

addTerms({
  server: {
    title: 'サーバー',
    body: '<p>お店のプログラムが動いているコンピューターです。ページの材料を返したり、注文を受け付けて金額を決めたりします。</p>',
  },
  html: {
    title: 'HTML',
    body: '<p>画面に何をどう並べるかを書いた文書です。ブラウザはこれを受け取って、スマホの中で画面を組み立てます。</p><p>組み立てた画面は、ページを開いたスマホごとに別々にできます。</p>',
  },
  devtools: {
    title: '開発者ツール',
    body: '<p>ブラウザに付いている、ページの組み立てを見たり、その場で変えたりする道具です。パソコンのブラウザでは、多くは F12 キーで開きます。</p><p>変わるのは自分のブラウザの中の画面だけで、サイトそのものは壊れません。</p>',
  },
  reload: {
    title: '更新',
    body: '<p>ページをもう一度サーバーから読み込むことです。手元で書きかえた画面は捨てられ、届き直した材料で組み立て直します。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>ブラウザからサーバーへ送る頼みです。注文なら、何をいくつ買うかなどの中身を書いて送ります。</p><p>中身は送る人のスマホで作るので、画面を通さずに作って送ることもできます。サーバーには、どの画面から来たかは分かりません。</p>',
  },
  vuln: {
    title: '脆弱性',
    body: '<p>悪用されると、作った人が許していないことができてしまう、作りの欠陥です。穴とも呼ばれます。</p><p>自分の画面を書きかえても、変わるのは自分の手元だけです。ほかの人にもお店にも何も起きないので、それだけでは脆弱性になりません。</p>',
  },
  db: {
    title: 'DB',
    body: '<p>データベースのことです。お店の商品や値段をしまっておく場所で、サーバーのプログラムだけが読み書きします。お客さんのスマホからは見えません。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  open: '2台のスマホで、同じお店のページを開きます。',
  edit: `${term('devtools')}を使うと、自分のスマホの画面はだれでも書きかえられます。値段を1円にしてみます。`,
  where: '画面の値段が1円になりました。このとき1円に変わったのは、どこでしょうか？',
  reload: `1円に書きかえたまま、ページを${term('reload')}します。画面の値段はどうなるでしょうか？`,
  buy: `もう一度1円に書きかえました。このお店の画面は、「買う」を押すと注文の${term('request')}に値段も書いて送ります。`,
  cause: '1円で受け付けてしまいました。原因はどこにあるでしょうか？',
  fix: 'サーバーの計算を直します。同じ注文が届いたとき、値段はどこから取ればよいでしょうか？',
  check: '画面を書きかえた人から、この注文が届きました。1円で受け付けてしまうのは、どのコードでしょうか？',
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

type Who = 'me' | 'other'
interface PhoneLook {
  /** 今の操作で変わる場所として光らせる */
  lit?: boolean
  /** 届いたばかり */
  fresh?: boolean
  /** サーバーから返ってきた、注文の結果 */
  done?: number
  /** この操作では、画面を使っていない */
  unused?: boolean
}
function drawPhone(who: Who, page: Page | null, look: PhoneLook = {}) {
  const box = $(`#screen-${who}`)
  box.className = `screen${look.fresh ? ' fresh' : ''}${look.unused ? ' unused' : ''}`
  if (!page) {
    // 開いたあとと同じ高さを取っておき、ページが届いても下のサーバーが動かないようにする(W27)
    box.innerHTML = `<p class="blank">まだ開いていません</p><p class="item" aria-hidden="true">&nbsp;</p><p class="price-line" aria-hidden="true"><span class="price">&nbsp;</span></p>${who === 'me' ? '<span class="buy" aria-hidden="true">&nbsp;</span>' : ''}`
    box.classList.add('empty')
    return
  }
  const price = `<span class="price${page.edited ? ' edited' : ''}${look.lit ? ' lit' : ''}">${page.price}円</span>`
  const tag = page.edited ? '<span class="tag">書きかえた</span>' : ''
  const foot =
    look.done !== undefined
      ? `<span class="done${look.done < DB.price[ITEM] ? ' bad' : ''}">${look.done}円で注文済み</span>`
      : who === 'me'
        ? '<span class="buy">買う</span>'
        : ''
  box.innerHTML = `<p class="item">${page.item}</p><p class="price-line">${price}${tag}</p>${foot}`
}

/** スマホとサーバーのあいだ。上向きはサーバーから届くもの、下向きはサーバーへ送るもの */
function drawLane(dir: '' | 'up' | 'down', label = '') {
  lane.className = `lane ${dir}`
  lane.innerHTML = dir
    ? `<span class="arrow" aria-hidden="true">${dir === 'up' ? '↑' : '↓'}</span><span class="what">${label}</span><span class="arrow" aria-hidden="true">${dir === 'up' ? '↑' : '↓'}</span>`
    : '<span class="what quiet">インターネット</span>'
}

/* ---------- 絵: サーバー ---------- */

interface DbLook {
  open: boolean
  coupon?: boolean
  /** 計算に使った行 */
  lit?: string[]
  /** 持っているのに、計算に使わなかった行 */
  unused?: string[]
}
function drawDb({ open, coupon = false, lit = [], unused = [] }: DbLook) {
  db.className = `db${open ? '' : ' closed'}`
  const row = (key: string, name: string, value: string) =>
    `<p class="row${lit.includes(key) ? ' lit' : ''}${unused.includes(key) ? ' unused' : ''}"><span>${name}</span><b>${value}</b>${unused.includes(key) ? '<i>使っていない</i>' : ''}</p>`
  db.innerHTML = `<p class="box-title">お店の${term('db')}</p>${
    open
      ? row('price', ITEM, `${DB.price[ITEM]}円`) + (coupon ? row('coupon', 'クーポン 1225', '50円引き') : '')
      : '<p class="hidden-note">お客さんからは見えません</p>'
  }`
}

function drawInbox(order: Order | null, look: { lit?: string[]; fresh?: boolean } = {}) {
  inbox.className = `inbox${look.fresh ? ' fresh' : ''}`
  if (!order) {
    inbox.innerHTML = '<p class="box-title">届いた注文</p><p class="empty">まだありません</p>'
    return
  }
  const lit = look.lit ?? []
  const rows = orderLines(order)
    .map(([k, v]) => `<span class="cell${lit.includes(k) ? ' lit' : ''}"><span>${k}</span><b>${v}</b></span>`)
    .join('')
  inbox.innerHTML = `<p class="box-title">${order.direct ? '画面を通さずに作った注文' : '届いた注文'}</p><div class="cells">${rows}</div>`
}

/** コードの1行。「注文の」はだいだい、「DBの」は緑。計算に使った値を光らせる */
const lineHtml = (line: Part[], lit: Token[] = []) =>
  line
    .map((p) => (typeof p === 'string' ? p : `<span class="tok from-${p.from}${lit.includes(p) ? ' lit' : ''}">${p.name}</span>`))
    .join('')

const EXPLAIN =
  '<details class="explain"><summary aria-label="コードの読み方">?</summary><p>「注文の」が付いた値は、スマホから届いたリクエストに書いてあった値です。送った人が自由に書けます。「DBの」が付いた値は、お店の DB にある値で、お客さんには変えられません。[ ] は、中の番号で DB の表を探す書き方です。</p></details>'

const resultHtml = (r: Result) =>
  r.total === null ? '' : `<p class="result${r.total < DB.price[ITEM] ? ' bad' : ' ok'}">${r.math} = <b>${r.total}円</b>で受け付けました</p>`

/** 金額を決めるコード。rule が null なら、値段の場所を空けておく(直す場面) */
/** 開いていたコードの読み方は、描き直しても開いたままにする */
const explainOpen = () => calc.querySelector<HTMLDetailsElement>('.explain')?.open ?? false
const keepExplain = (open: boolean) => {
  if (open) calc.querySelector<HTMLDetailsElement>('.explain')?.setAttribute('open', '')
}
function drawCalc(rule: Rule | null, result?: Result, lit: Token[] = []) {
  const open = explainOpen()
  calc.hidden = false
  calc.className = 'calc'
  const code = rule
    ? CODE[rule].map((l) => `<code class="line">${lineHtml(l, lit)}</code>`).join('')
    : `<code class="line">合計 = <span class="tok blank">？</span> × <span class="tok from-order">注文の個数</span></code>`
  calc.innerHTML = `<p class="box-title">金額を決めるコード</p>${EXPLAIN}${code}${result ? resultHtml(result) : ''}`
  keepExplain(open)
}

/** 最後の場面の、3つのお店のコード */
const CARDS: Rule[] = ['db', 'discount', 'coupon']
const NTH = ['1つ目', '2つ目', '3つ目']
function drawCards(picked?: Rule, result?: Result) {
  const open = explainOpen()
  calc.hidden = false
  calc.className = 'calc cards'
  calc.innerHTML =
    `<p class="box-title">3つのお店の、金額を決めるコード</p>${EXPLAIN}` +
    CARDS.map(
      (rule, i) =>
        `<div class="card${rule === picked ? ' picked' : ''}"><span class="nth">${NTH[i]}</span><div class="card-code">${CODE[rule]
          .map((l) => `<code class="line">${lineHtml(l, rule === picked ? result?.used : [])}</code>`)
          .join('')}${rule === picked && result ? resultHtml(result) : ''}</div></div>`,
    ).join('')
  keepExplain(open)
}

/* ---------- 場面の状態 ---------- */

interface State {
  me: Page | null
  other: Page | null
  dbOpen: boolean
  coupon?: boolean
  order?: Order | null
  rule?: Rule | null | 'none'
  result?: Result
  done?: number
}
/** 状態を一から描く。どの場面も、入るたびにここから始める */
function draw(s: State) {
  phones.hidden = false
  lane.hidden = false
  stage.classList.remove('check')
  drawPhone('me', s.me, { done: s.done })
  drawPhone('other', s.other)
  drawLane('')
  drawDb({ open: s.dbOpen, coupon: s.coupon })
  drawInbox(s.order ?? null)
  if (s.rule === 'none' || s.rule === undefined) calc.hidden = true
  else drawCalc(s.rule, s.result)
}

/* ---------- やりとり ---------- */

/** ページの写しが、サーバーからスマホに届く */
async function deliver(who: Who[], alive: Alive, page: () => Page) {
  drawLane('up', '画面の材料(HTML)')
  if (!(await sleep(beat(), alive))) return false
  for (const w of who) drawPhone(w, page(), { fresh: true })
  if (!(await sleep(beat() / 2, alive))) return false
  drawLane('')
  return true
}

/** 注文がサーバーに届き、サーバーが金額を決めて返すまで */
async function send(order: Order, rule: Rule, page: Page, alive: Alive) {
  // 前の注文と結果は消してから送る。新しい注文が届くまで、前の結果を出したままにしない(W07)
  drawInbox(null)
  drawDb({ open: true })
  drawCalc(rule)
  drawPhone('me', page)
  drawLane('down', order.direct ? '画面を通さずに作ったリクエスト' : '注文のリクエスト')
  if (order.direct) drawPhone('me', page, { unused: true })
  if (!(await sleep(beat(), alive))) return null
  drawInbox(order, { fresh: true })
  drawLane('')
  if (!(await sleep(beat(), alive))) return null
  const r = charge(rule, order)
  const used = r.used.filter((u) => u.from === 'order').map((u) => u.row)
  drawInbox(order, { lit: used })
  drawDb({ open: true, lit: r.used.filter((u) => u.from === 'db').map((u) => u.row) })
  drawCalc(rule, r, r.used)
  if (!(await sleep(beat(), alive))) return null
  // サーバーが決めた金額が、スマホに返る
  drawLane('up', '注文の結果')
  if (!order.direct) drawPhone('me', page, { done: r.total ?? 0 })
  if (!(await sleep(beat() / 2, alive))) return null
  drawLane('')
  return r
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

const edited = () => editPrice(openPage(), 1)

/** 1. ページを開くと、スマホごとに写しが届く */
function sceneOpen(alive: Alive) {
  draw({ me: null, other: null, dbOpen: false })
  mission.textContent = MISSION.open
  const label = '2台でページを開く'
  setControls({
    label,
    run: async () => {
      hold(label)
      if (!(await deliver(['me', 'other'], alive, openPage))) return
      say(`${term('server')}から届いた材料(${term('html')})で、スマホごとに画面が組み立てられました。`)
      setControls({ label: '値段を書きかえてみる', style: 'go', run: () => flow.next() })
    },
  })
}

/** 2. 書きかえて変わるのは、自分の写しだけ */
function sceneEdit(alive: Alive) {
  draw({ me: openPage(), other: openPage(), dbOpen: false })
  // このボタンで変わるのは、自分のスマホの値段
  drawPhone('me', openPage(), { lit: true })
  mission.innerHTML = MISSION.edit
  const after = () => draw({ me: edited(), other: openPage(), dbOpen: false })
  const label = '値段を1円に書きかえる'
  setControls({
    label,
    run: async () => {
      hold(label)
      drawPhone('me', edited(), { lit: true })
      if (!(await sleep(beat(), alive))) return
      // 問いのあいだは、どこも光らせない(W17)
      after()
      mission.textContent = MISSION.where
      ask(
        alive,
        [
          {
            label: '自分の画面だけ',
            right: true,
            run: async (a) => {
              drawDb({ open: true, lit: ['price'] })
              drawPhone('other', openPage(), { lit: true })
              if (!(await sleep(beat() / 2, a))) return null
              return `${term('devtools')}で変わるのは、自分のスマホの中の写しだけです。DB も、ほかの人の画面も300円のままです。`
            },
          },
          {
            label: 'お店の DB も',
            right: false,
            run: async (a) => {
              drawDb({ open: true, lit: ['price'] })
              if (!(await sleep(beat() / 2, a))) return null
              return 'お店の DB は300円のままです。書きかえたのは、スマホに届いた写しです。'
            },
          },
          {
            label: 'ほかの人の画面も',
            right: false,
            run: async (a) => {
              drawPhone('other', openPage(), { lit: true })
              if (!(await sleep(beat() / 2, a))) return null
              return 'ほかの人のスマホには、別の写しが届いています。そちらは300円のままです。'
            },
          },
        ],
        '更新したら？',
        after,
      )
    },
  })
}

/** 3. 更新すると、写しが届き直す */
function sceneReload(alive: Alive) {
  const start = () => draw({ me: edited(), other: openPage(), dbOpen: true })
  start()
  mission.innerHTML = MISSION.reload
  const run = (why: string) => async (a: Alive) => {
    if (!(await deliver(['me'], a, reload))) return null
    drawPhone('me', reload(), { lit: true })
    return why
  }
  ask(
    alive,
    [
      { label: '1円のまま', right: false, run: run('更新すると、サーバーから写しが届き直して300円に戻ります。書きかえは手元にしかありませんでした。') },
      { label: '300円に戻る', right: true, run: run('サーバーから写しが届き直しました。書きかえは手元にしかなかったので、消えました。') },
    ],
    '1円のまま買うと？',
    start,
  )
}

/** 4. 届いた値段で計算するお店では、1円で通る */
function sceneBuy(alive: Alive) {
  const page = edited()
  const order = orderFrom(page)
  const first = charge('trust', order)
  draw({ me: page, other: openPage(), dbOpen: true, rule: 'trust' })
  mission.innerHTML = MISSION.buy
  // 買ったあとの絵(答えを選ぶたびに、ここから始める)
  const bought = () => draw({ me: page, other: openPage(), dbOpen: true, order, rule: 'trust', result: first, done: first.total ?? 0 })
  const label = '1円のまま「買う」を押す'
  setControls({
    label,
    run: async () => {
      hold(label)
      if (!(await send(order, 'trust', page, alive))) return
      mission.textContent = MISSION.cause
      ask(
        alive,
        [
          {
            label: '画面を書きかえられること',
            right: false,
            run: async (a) => {
              // 画面を使わずに、注文の中身だけを作って送る
              if (!(await send({ item: ITEM, qty: 1, price: 1, direct: true }, 'trust', page, a))) return null
              return '画面を通さずに作った注文でも、1円で通りました。注文の中身は、送る人が自由に書けます。'
            },
          },
          {
            label: '届いた値段で計算したこと',
            right: true,
            run: async (a) => {
              const lit = first.used.filter((u) => u.name === '注文の値段')
              drawCalc('trust', first, lit)
              drawInbox(order, { lit: ['値段'] })
              drawDb({ open: true, unused: ['price'] })
              if (!(await sleep(beat() / 2, a))) return null
              return `サーバーは DB に300円を持っているのに、注文に書いてあった1円で計算しました。画面を書きかえられること自体は、${term('vuln')}ではありません。`
            },
          },
        ],
        '計算を直す',
        bought,
      )
    },
  })
}

/** 5. DB の値段で計算し直す */
function sceneFix(alive: Alive) {
  const page = edited()
  const order = orderFrom(page)
  const start = () => draw({ me: page, other: openPage(), dbOpen: true, rule: null })
  start()
  mission.textContent = MISSION.fix
  const run = (rule: Rule, why: string) => async (a: Alive) => {
    drawCalc(rule)
    if (!(await sleep(beat() / 2, a))) return null
    if (!(await send(order, rule, page, a))) return null
    return why
  }
  ask(
    alive,
    [
      { label: '注文に書いてある値段', right: false, run: run('trust', '注文に書いてあるのは、送った人が書いた値段です。また1円で受け付けました。') },
      { label: 'DB にある値段', right: true, run: run('db', '注文に1円と書いてあっても、DB の値段で計算し直すので300円です。画面に1円と出ていても、払うのは300円です。') },
    ],
    'ほかのコードも見る',
    start,
  )
}

/** 6. 3つのお店のコードから、届いた値で金額を決めているものを見つける */
function sceneCheck(alive: Alive) {
  const start = () => {
    draw({ me: null, other: null, dbOpen: true, coupon: true, order: TAMPERED })
    phones.hidden = true
    lane.hidden = true
    stage.classList.add('check')
    drawCards()
  }
  start()
  mission.textContent = MISSION.check
  const run = (rule: Rule, why: string) => async (a: Alive) => {
    const r = charge(rule, TAMPERED)
    drawCards(rule)
    if (!(await sleep(beat() / 2, a))) return null
    drawInbox(TAMPERED, { lit: r.used.filter((u) => u.from === 'order').map((u) => u.row) })
    // DB にない番号は、DB のクーポンの行を引けていないので光らせない(W07)
    const missed = DB.coupon[TAMPERED.coupon ?? ''] === undefined ? ['coupon'] : []
    drawDb({ open: true, coupon: true, lit: r.used.filter((u) => u.from === 'db' && !missed.includes(u.row)).map((u) => u.row) })
    drawCards(rule, r)
    return why
  }
  ask(
    alive,
    [
      { label: NTH[0], right: false, run: run('db', '1つ目は DB の値段を使っていて、注文に書いてある値段の1は使っていません。300円です。') },
      { label: NTH[1], right: true, run: run('discount', '値段は DB から取っていても、割引額を注文から取っているので、1円になりました。') },
      { label: NTH[2], right: false, run: run('coupon', '3つ目が注文から使うのはクーポンの番号だけで、いくら引くかは DB で決めます。999 は DB にないので、引きません。') },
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

const flow = createScenes([sceneOpen, sceneEdit, sceneReload, sceneBuy, sceneFix, sceneCheck, sceneEnding], {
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
