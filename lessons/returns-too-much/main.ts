import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { ADDED, COLUMNS, afterFix, respond, styleToPick, unused, withAdded, type Column, type Fix, type Item, type Style } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const stage = $('#stage')
const ending = $('#ending')

/** 1コマの長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 150 : 600)

addTerms({
  server: {
    title: 'サーバー',
    body: '<p>口コミのページを返すプログラムが動いているコンピューターです。DB から口コミと会員を取り出して、レスポンスを作ります。</p>',
  },
  table: {
    title: '会員の表(テーブル)',
    body: '<p>DB の中の、行と列でできた表です。1人の会員が1行で、名前、メール、住所のような項目が1つずつの列です。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>ブラウザからサーバーへ送る頼みです。ページを開くと、ブラウザが「口コミの一覧をください」というリクエストを送ります。</p>',
  },
  response: {
    title: 'レスポンス',
    body: '<p>リクエストに答えて、サーバーがブラウザへ返すデータです。</p><p>画面は、届いたレスポンスから、画面のコードが使う項目だけを出します。使わない項目は、画面には出ませんが、ブラウザには届いています。</p>',
  },
  devtools: {
    title: '開発者ツール',
    body: '<p>ブラウザに付いている、作る人のための道具です。パソコンのブラウザなら、F12 キーなどで開けます。</p><p>「ネットワーク」の欄で、届いたレスポンスの中身をそのまま読めます。だれでも使えます。</p>',
  },
  select: {
    title: 'SELECT',
    body: '<p>DB の表から、行と列を選んで取り出す命令です。SELECT のすぐあとに、取り出す列の名前を書きます。</p>',
  },
  star: {
    title: '*(SELECT のあと)',
    body: '<p>SELECT のすぐあとの * は「全部の列」という意味です。列を名前で書かないので、あとから表に列を足すと、その列も取り出します。</p>',
  },
  https: {
    title: 'HTTPS',
    body: '<p>ブラウザとサーバーのあいだの通信を暗号化する仕組みです。途中で盗み見られても読めません。</p><p>届いたブラウザの中では元に戻るので、受け取った人には読めます。</p>',
  },
  column: {
    title: '列',
    body: '<p>表の縦のならびで、1つの項目にあたります。列を足すと、全部の会員の行に、その項目が増えます。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  open: `ログインなしで見られる、パン屋の口コミのページです。投稿者の名前は、${term('server')}の${term('table')}から届きます。`,
  guess: `画面に出ている投稿者の情報は、名前だけです。届いた${term('response')}には、何が入っているでしょうか？`,
  fix: '住所や電話番号を、ブラウザに届けないようにします。どう直せばよいでしょうか？',
  column: `誕生日のクーポンのために、会員の表に「生年月日」の${term('column')}を足します。直す前のサーバーでは、生年月日はどこに出るでしょうか？`,
  pick: 'AI が書いた2つのコードです。会員の行を丸ごとレスポンスに入れているのは、どちらでしょうか？',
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

/* ---------- 絵: 口コミのカード ---------- */

const stars = (n: number) => `<span class="face stars" role="img" aria-label="星${n}つ">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`
const chip = (c: Column, value: string, fresh: boolean) =>
  `<span class="chip leak${fresh ? ' new' : ''}"><span class="key">${c}</span>${value}</span>`

/** 1件の口コミ。表(画面に出るもの)と裏(届いたレスポンスの投稿者の項目)を同じ場所に重ねる。
 *  名前だけは、表でも裏でも同じ場所にある。画面は、届いた項目のうち名前だけを使っているから */
function cardHTML(item: Item, freshCol?: Column) {
  const p = item.poster
  const rest = unused(item).filter((c) => c !== '番号')
  const chips = rest.length
    ? rest.map((c) => chip(c, p[c] ?? '', c === freshCol)).join('')
    : '<span class="none">名前のほかは、届いていません</span>'
  return (
    `<li class="card"><div class="top"><span class="who">${p.名前 ?? ''}</span>` +
    `<span class="slot right">${stars(item.stars)}<span class="rear">${p.番号 ? chip('番号', p.番号, false) : ''}</span></span></div>` +
    `<div class="slot body"><p class="face text">${item.text}</p><p class="rear chips">${chips}</p></div></li>`
  )
}

/** カードを描き直す。dev なら裏(届いた項目)を見せる */
function drawCards(list: HTMLElement, items: Item[], { dev = false, fresh = false, freshCol }: { dev?: boolean; fresh?: boolean; freshCol?: Column } = {}) {
  list.innerHTML = items.map((i) => cardHTML(i, freshCol)).join('')
  list.querySelectorAll<HTMLElement>('.card').forEach((c) => {
    c.classList.toggle('fresh', fresh)
    flip(c, dev)
  })
}
/** 1枚のカードを、表(画面)か裏(開発者ツール)にする。見えていない側は読み上げない */
function flip(card: Element, dev: boolean) {
  card.classList.toggle('dev', dev)
  card.querySelectorAll('.face').forEach((e) => e.setAttribute('aria-hidden', String(dev)))
  card.querySelectorAll('.rear').forEach((e) => e.setAttribute('aria-hidden', String(!dev)))
}
/** ブラウザの窓を、画面か開発者ツールにする。カードは上から順に裏返す */
async function devtools(browser: HTMLElement, on: boolean, alive: Alive) {
  browser.classList.toggle('dev', on)
  $('.bar-title', browser).textContent = on ? '開発者ツール(レスポンス)' : 'パン屋の口コミ'
  for (const c of browser.querySelectorAll('.card')) {
    flip(c, on)
    if (on && !calm && !(await sleep(beat() / 3, alive))) return false
  }
  return alive()
}

/* ---------- 絵: 組み立て ---------- */

const browserHTML = (extra = '') =>
  `<section class="browser" id="browser"><p class="bar"><span class="bar-title">パン屋の口コミ</span>` +
  `<span class="legend" aria-hidden="true"><i class="sw used"></i>画面に出した<i class="sw leak"></i>出していない</span></p>` +
  `<ul class="reviews" id="reviews"></ul>${extra}</section>`
const laneHTML = '<p class="lane" id="lane"></p>'
const serverHTML = (code: boolean) =>
  `<section class="server" id="server"><p class="server-title">サーバー</p>${code ? '<div class="code" id="code"></div>' : ''}<p class="table" id="table"></p></section>`

/** スマホとサーバーのあいだ。up はサーバーから届くもの、down はサーバーへ送るもの */
function drawLane(dir: '' | 'up' | 'down', label = '', locked = false) {
  const lane = $('#lane')
  lane.className = `lane ${dir}${locked ? ' locked' : ''}`
  lane.innerHTML = dir
    ? `<span class="arrow" aria-hidden="true">${dir === 'up' ? '↑' : '↓'}</span><span class="what">${label}</span><span class="arrow" aria-hidden="true">${dir === 'up' ? '↑' : '↓'}</span>`
    : '<span class="what quiet">インターネット</span>'
}

/** 会員の表の列。read のときは、サーバーが表を読んでいる */
function drawTable(columns: Column[], { read = false, freshCol }: { read?: boolean; freshCol?: Column } = {}) {
  const t = $('#table')
  t.className = `table${read ? ' read' : ''}`
  t.innerHTML =
    '<span class="box-title">会員の表の列</span>' + columns.map((c) => `<span class="col${c === freshCol ? ' new' : ''}">${c}</span>`).join('')
}

/** 場面3のサーバーのコード。picked なら、名前だけを選ぶ形に直してある */
const CODE_LINES = (picked: boolean) => [
  {
    code: `投稿者 = SELECT ${picked ? '名前' : '*'} FROM 会員 WHERE 番号 = ?`,
    why: picked
      ? `会員の表から、口コミを書いた会員の行の、名前の列だけを取り出します。`
      : `${term('select')} で、口コミを書いた会員の行を取り出します。${term('star', '*')} は「全部の列」なので、住所も電話番号も取り出します。`,
  },
  { code: '口コミと投稿者を、レスポンスに入れて返す', why: '取り出した投稿者を、そのまま口コミと一緒にレスポンスに入れて、ブラウザへ返します。' },
]
function drawCode(picked: boolean, { lit = false, changed = false } = {}) {
  $('#code').innerHTML =
    '<p class="box-title">口コミのレスポンスを作るコード</p>' +
    CODE_LINES(picked)
      .map(
        (l, i) =>
          `<div class="line${lit ? ' lit' : ''}${changed && i === 0 ? ' added' : ''}"><code>${l.code}</code>` +
          `<details class="explain"><summary aria-label="${i + 1}行目の意味">?</summary><p>${l.why}</p></details></div>`,
      )
      .join('')
}

/** ページを開く。リクエストが届き、サーバーが表を読み、レスポンスが返って、カードが描かれる。場面を離れたら false */
async function load(
  alive: Alive,
  o: { items: Item[]; columns: Column[]; lists: HTMLElement[]; upLabel?: string; locked?: boolean; code?: () => void },
) {
  drawLane('down', 'リクエスト')
  if (!(await sleep(beat(), alive))) return false
  drawLane('')
  drawTable(o.columns, { read: true })
  o.code?.()
  if (!(await sleep(beat(), alive))) return false
  drawTable(o.columns)
  drawLane('up', o.upLabel ?? 'レスポンス', o.locked)
  if (!(await sleep(beat(), alive))) return false
  for (const list of o.lists) drawCards(list, o.items, { fresh: true })
  drawLane('')
  return sleep(beat() / 2, alive)
}

/* ---------- 答えを選ぶ ---------- */

interface Option {
  label: string
  right: boolean
  /** 選んだときの動きを見せ、理由の文を返す。場面を離れたら null */
  run(alive: Alive): Promise<string | null>
}
/** どれを選んでも、その答えで本当に起きることを動かして見せる。動いているあいだも答えのボタンは消さず、押せなくするだけにする */
function ask(alive: Alive, options: Option[], next: string, setup: () => void) {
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

/** 1. ページを開く。名前が、サーバーの会員の表から届く */
function sceneOpen(alive: Alive) {
  stage.innerHTML = browserHTML() + laneHTML + serverHTML(false)
  const list = $('#reviews')
  list.innerHTML = '<li class="empty">まだ開いていません</li>'
  drawLane('')
  drawTable(COLUMNS)
  mission.innerHTML = MISSION.open
  const label = 'ページを開く'
  setControls({
    label,
    run: async () => {
      hold(label)
      if (!(await load(alive, { items: respond('all'), columns: COLUMNS, lists: [list] }))) return
      say(`${term('request')}に答えて届いたのが${term('response')}です。画面は、その中から名前を出しています。`)
      setControls({ label: '次へ', style: 'go', run: () => flow.next() })
    },
  })
}

/** 2. 届いたレスポンスを、開発者ツールで見る */
function sceneGuess(alive: Alive) {
  stage.innerHTML = browserHTML() + laneHTML + serverHTML(false)
  const browser = $('#browser')
  const list = $('#reviews')
  const start = () => {
    browser.classList.remove('dev')
    $('.bar-title', browser).textContent = 'パン屋の口コミ'
    drawCards(list, respond('all'))
  }
  start()
  drawLane('')
  drawTable(COLUMNS)
  mission.innerHTML = MISSION.guess
  const look = (why: string) => async (a: Alive) => ((await devtools(browser, true, a)) ? why : null)
  ask(
    alive,
    [
      { label: '名前だけ', right: false, run: look(`${term('devtools')}で見ると、画面に出ていない住所や電話番号も3人分届いています。`) },
      { label: '画面に出ていない項目も', right: true, run: look(`${term('devtools')}で見ると、住所や電話番号も3人分届いています。ページを開いた人なら、だれにでも届きます。`) },
    ],
    '次へ',
    start,
  )
}

/** 3. 直す。画面で出さなくても、暗号化しても、届くものは変わらない。サーバーで選べば届かない */
function sceneFix(alive: Alive) {
  stage.innerHTML = browserHTML('<p class="screen-code" id="screen-code"></p>') + laneHTML + serverHTML(true)
  const browser = $('#browser')
  const list = $('#reviews')
  const screenCode = $('#screen-code')
  const drawScreenCode = (changed: boolean) => {
    screenCode.className = `screen-code${changed ? ' added' : ''}`
    screenCode.innerHTML = `<span class="box-title">画面のコード</span>${changed ? '名前を出す。住所と電話番号は出さない' : '投稿者の名前を出す'}`
  }
  const first = (items: Item[]) => items.slice(0, 1)
  const start = () => {
    browser.classList.add('dev')
    $('.bar-title', browser).textContent = '開発者ツール(レスポンス)'
    drawCards(list, first(respond('all')), { dev: true })
    drawScreenCode(false)
    drawCode(false)
    drawLane('')
    drawTable(COLUMNS)
  }
  start()
  mission.textContent = MISSION.fix
  const fix = (f: Fix, why: string) => async (a: Alive) => {
    // 先に、直したところを光らせて見せる
    if (f === 'screen') drawScreenCode(true)
    if (f === 'server') drawCode(true, { changed: true })
    if (!(await sleep(beat(), a))) return null
    const picked = f === 'server'
    const ok = await load(a, {
      items: first(afterFix(f)),
      columns: COLUMNS,
      lists: [list],
      upLabel: f === 'https' ? '暗号化したレスポンス' : 'レスポンス',
      locked: f === 'https',
      code: () => drawCode(picked, { lit: true, changed: picked }),
    })
    if (!ok) return null
    drawCode(picked, { changed: picked })
    // 届いたカードは、まず画面の形で描かれる。開発者ツールで、届いた項目を見る
    browser.classList.remove('dev')
    $('.bar-title', browser).textContent = 'パン屋の口コミ'
    if (!(await sleep(beat(), a))) return null
    return (await devtools(browser, true, a)) ? why : null
  }
  ask(
    alive,
    [
      { label: '画面で出さない', right: false, run: fix('screen', '画面はもともと名前しか出していません。レスポンスには、変わらず全部入っています。') },
      {
        label: '通信を暗号化する',
        right: false,
        run: fix('https', `${term('https')}は、途中で盗み見られないようにするものです。届いたブラウザでは元に戻るので、開発者ツールで読めます。`),
      },
      { label: 'サーバーで名前だけ返す', right: true, run: fix('server', 'サーバーが名前の列だけを選んで返すので、住所や電話番号はブラウザに届きません。') },
    ],
    '次へ',
    start,
  )
}

/** 4. 列を足す。丸ごと返すサーバーからは、足した列も届く。画面は変わらない */
function sceneColumn(alive: Alive) {
  stage.innerHTML =
    '<div class="sides">' +
    `<section class="side" id="side-all"><p class="side-head"><span class="side-name">直す前</span><code>SELECT * FROM 会員 …</code></p>${browserHTML().replace(' id="browser"', '').replace(' id="reviews"', '')}</section>` +
    `<section class="side" id="side-name"><p class="side-head"><span class="side-name">直したあと</span><code>SELECT 名前 FROM 会員 …</code></p>${browserHTML().replace(' id="browser"', '').replace(' id="reviews"', '')}</section>` +
    '</div>' +
    laneHTML +
    serverHTML(false)
  const sideAll = $('#side-all')
  const sideName = $('#side-name')
  const listAll = $('.reviews', sideAll)
  const listName = $('.reviews', sideName)
  const browsers = [$('.browser', sideAll), $('.browser', sideName)]
  const first = (items: Item[]) => items.slice(0, 1)
  const start = () => {
    for (const b of browsers) {
      b.classList.add('dev')
      $('.bar-title', b).textContent = '開発者ツール(レスポンス)'
    }
    drawCards(listAll, first(respond('all')), { dev: true })
    drawCards(listName, first(respond('name')), { dev: true })
    sideAll.classList.remove('lit')
    sideName.classList.remove('lit')
    drawLane('')
    drawTable(COLUMNS)
  }
  start()
  mission.innerHTML = MISSION.column
  const cols = withAdded(COLUMNS)
  const add = (why: string) => async (a: Alive) => {
    drawTable(cols, { freshCol: ADDED })
    if (!(await sleep(beat(), a))) return null
    // どちらのサーバーでも、ページを開き直す。届いたカードは、まず画面の形で描かれる
    for (const b of browsers) {
      b.classList.remove('dev')
      $('.bar-title', b).textContent = 'パン屋の口コミ'
    }
    drawLane('down', 'どちらのページも開き直す')
    if (!(await sleep(beat(), a))) return null
    drawTable(cols, { read: true })
    sideAll.classList.add('lit')
    sideName.classList.add('lit')
    drawLane('up', 'レスポンス')
    if (!(await sleep(beat(), a))) return null
    drawCards(listAll, first(respond('all', cols)), { fresh: true, freshCol: ADDED })
    drawCards(listName, first(respond('name', cols)), { fresh: true })
    sideAll.classList.remove('lit')
    sideName.classList.remove('lit')
    drawTable(cols)
    drawLane('')
    if (!(await sleep(beat() * 1.5, a))) return null
    for (const b of browsers) if (!(await devtools(b, true, a))) return null
    return why
  }
  ask(
    alive,
    [
      { label: '画面に出る', right: false, run: add('画面は名前しか使わないので、見た目は変わりません。レスポンスにだけ、生年月日が増えました。') },
      { label: 'レスポンスだけ', right: true, run: add(`${term('star', '*')}は「その時にある全部の列」なので、足した列もその日から届きます。直したあとのサーバーは変わりません。`) },
      { label: 'どこにも出ない', right: false, run: add('画面は変わりませんが、直す前のサーバーのレスポンスには、生年月日が増えました。コードはだれも変えていません。') },
    ],
    '次へ',
    start,
  )
}

/** 5. 見分ける。SQL でなくても、会員の行をそのまま入れれば丸ごと届く */
const STYLES: { style: Style; nth: string; lines: string[] }[] = [
  { style: 'picked', nth: '1つ目', lines: ['会員 = 会員の表.探す(口コミ.会員番号)', '口コミ.投稿者 = { 名前: 会員.名前 }'] },
  { style: 'whole', nth: '2つ目', lines: ['会員 = 会員の表.探す(口コミ.会員番号)', '口コミ.投稿者 = 会員'] },
]
function scenePick(alive: Alive) {
  stage.innerHTML =
    '<div class="codes">' +
    STYLES.map(
      (s) =>
        `<section class="codecard" id="cc-${s.style}"><p class="nth">${s.nth}</p>${s.lines.map((l, i) => `<code class="${i === 1 ? 'key-line' : ''}">${l}</code>`).join('')}</section>`,
    ).join('') +
    '</div>' +
    browserHTML()
  const browser = $('#browser')
  const list = $('#reviews')
  const cols = withAdded(COLUMNS)
  const start = () => {
    for (const s of STYLES) $(`#cc-${s.style}`).classList.remove('picked')
    browser.classList.remove('dev')
    $('.bar-title', browser).textContent = 'パン屋の口コミ'
    drawCards(list, respond('all', cols).slice(0, 1))
  }
  start()
  mission.textContent = MISSION.pick
  const run = (style: Style, why: string) => async (a: Alive) => {
    $(`#cc-${style}`).classList.add('picked')
    if (!(await sleep(beat(), a))) return null
    drawCards(list, respond(styleToPick(style), cols).slice(0, 1), { fresh: true })
    if (!(await sleep(beat(), a))) return null
    return (await devtools(browser, true, a)) ? why : null
  }
  ask(
    alive,
    [
      { label: '1つ目', right: false, run: run('picked', '1つ目は、会員の行から名前だけを選んで入れています。届くのは名前だけです。') },
      { label: '2つ目', right: true, run: run('whole', '2つ目は、会員の行をそのまま入れています。SELECT * と同じで、表の列が全部届きます。') },
    ],
    'まとめ',
    start,
  )
}

/** 6. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  stage.hidden = true
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneOpen, sceneGuess, sceneFix, sceneColumn, scenePick, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    stage.hidden = false
    ending.hidden = true
  },
})

flow.go(0)
