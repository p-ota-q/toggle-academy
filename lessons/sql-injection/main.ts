import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { CODE_JOIN, CODE_PLACE, OTHER_LINES, escape } from './code.ts'
import { APOSTROPHE, CRAFTED, FIXED, JOINED, MEMBERS, NAME_ONLY, NAME_ONLY_PLACED, PLACED, PLAIN, join, own, runSql, type Char, type Outcome } from './sql.ts'

const mission = $('#mission')
const stage = $('#stage')
const app = $('#app')
const field = $('#field')
const result = $('#result')
const code = $('#code')
const lines = $('#lines')
const sent = $('.sent')
const sql = $('#sql')
const valLane = $('#val-lane')
const vals = $('#vals')
const keys = $('#keys')
const sqlExplain = $<HTMLDetailsElement>('#sql-explain')
const sqlWhy = $('#sql-why')
const db = $('#db')
const members = $('#members')
const dbReply = $('#db-reply')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const ending = $('#ending')

/** 1コマを見せる長さ。動きを減らしているときは、短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 160 : 450)
/** DB が1字ずつ読み進める長さ */
const charBeat = () => 28
/** DB が会員を1人ずつ確かめる長さ */
const rowBeat = () => (calm ? 80 : 260)

addTerms({
  sql: {
    title: 'SQL',
    body: '<p>DB に頼みごとをするための言葉です。「会員の表から、名前が ken の人を見せて」のような頼みを、1つの文に書いて送ります。</p>',
  },
  db: {
    title: 'DB(データベース)',
    body: '<p>データをしまっておき、SQL の頼みを受けて、探したり書きかえたりする専用のプログラムです。</p>',
  },
  value: {
    title: '値',
    body: "<p>SQL の文の中で、命令ではなく、ただのデータとして扱う部分です。名前のような文字の値は、<code>'</code> と <code>'</code> で囲んで書きます。</p><p>DB は、どの文字をだれが書いたかを知りません。<code>'</code> の印だけを見て、値の始まりと終わりを決めます。</p>",
  },
  error: {
    title: '書き方のエラー',
    body: '<p>SQL の文が、決まった書き方になっていないときに、DB は文を実行せずにエラーを返します。何も探さず、何も変えません。</p>',
  },
  or: {
    title: 'OR',
    body: '<p>左と右の条件の、どちらかが正しければ「合う」とする言葉です。AND は、両方が正しいときだけ「合う」とします。</p>',
  },
  injection: {
    title: 'SQL インジェクション',
    body: '<p>入力の文字を SQL の文にそのままつないだせいで、入力の一部が命令として読まれてしまう弱点です。インジェクションは「注入」という意味です。</p><p>見えないはずのデータが見えたり、データを書きかえられたりすることがあります。</p>',
  },
  placeholder: {
    title: 'プレースホルダー',
    body: '<p>SQL の文の中に「ここに値が入る」と書いておく印です。<code>?</code> のほか、<code>$1</code> や <code>:name</code> と書く道具もあります。</p><p>値は文とは別に渡すので、DB は文を読むとき、値の中の記号を見ません。</p>',
  },
  join: {
    title: '文字をつなぐ書き方',
    body: '<p>JavaScript では、<code>"あい" + 入力</code> のように <code>+</code> で文字をつなぎます。<code>`あい${入力}`</code> のように、<code>`</code> で囲んだ文字の中に <code>${ }</code> で埋めこむ書き方もあります。どちらも、できあがるのは1つの文字の列です。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  plain: `会員を名前でさがす画面です。サーバーは、検索欄の文字を ${term('sql')} の文につないで ${term('db', 'DB')} に送ります。`,
  apostrophe: `ken's という名前の会員もいます。検索欄に ken's と書いてさがすと、どうなるでしょうか？`,
  crafted: `今度はだれかが、検索欄にこう書きました。${term('or', 'OR')} は「または」という意味です。DB が返すのはだれでしょうか？`,
  placed: `直し方です。値の場所を ${term('placeholder', '?')} にした文と検索欄の文字を、別々に DB に渡します。同じ文字だと、だれが返るでしょうか？`,
  find: `別の画面のコードです。入力を命令の文に${term('join', 'つないで')}いるのはどの行でしょうか？タップして答えてください。`,
  ending: 'コードを書けなくても、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))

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
const lock = (on: boolean) => document.querySelectorAll<HTMLButtonElement>('#controls button, .pick').forEach((b) => (b.disabled = on))

/** 答えの理由や結果を、DB の表のすぐ下に、要点だけ出す(W34) */
const say = (text: string) => {
  closeTerms()
  voice.innerHTML = text
  // 理由の文が下の操作欄の裏に隠れるときだけ、隠れた分を送る。ボタンが変わったあとで測る(W34、W26)
  if (text) revealAbove(voice, panel)
}

/* ---------- 絵 ---------- */

/** 検索欄に書かれた文字。サーバーの文の中でも、同じ色の下線で、検索欄から来た文字だと分かるようにする */
const typed = (text: string) => `<span class="u">${escape(text)}</span>`

function setField(input: string) {
  field.innerHTML = typed(input)
}

function clearResult() {
  result.innerHTML = '<span class="result-name">検索の結果</span>'
}

function renderMembers() {
  members.innerHTML = MEMBERS.map(
    (m, i) =>
      `<li class="member" data-i="${i}"><b>${escape(m.name)}</b><small class="${m.open ? 'pub' : 'priv'}">${m.open ? '公開' : '非公開'}</small><span class="mark" aria-hidden="true"></span></li>`,
  ).join('')
  dbReply.hidden = true
  db.classList.remove('is-error')
}

/** 1文字の印。u は検索欄から来た文字 */
const charHtml = (c: Char) => `<span class="ch${c.user ? ' u' : ''}">${escape(c.ch)}</span>`

/** DB に送るもの。命令の文に入力をつなぐか、? にして値を別に渡すか */
type Job =
  | { kind: 'join'; before: string; after: string; input: string }
  | { kind: 'place'; command: string; input: string }
  | { kind: 'fixed'; command: string }

/** 送る前の形。joined でなければ、つなぐ文は入力の入る場所を空けておく */
function setup(job: Job, joined = false) {
  sql.className = 'sql'
  keys.replaceChildren()
  sqlExplain.hidden = true
  sqlExplain.open = false
  valLane.hidden = job.kind !== 'place'
  vals.className = 'sql vals'
  if (job.kind === 'join' && joined) sql.innerHTML = join(job.before, job.input, job.after).map((c) => charHtml(c)).join('')
  else if (job.kind === 'join') {
    sql.innerHTML =
      own(job.before).map((c) => charHtml(c)).join('') + '<span class="slot-empty">入力</span>' + own(job.after).map((c) => charHtml(c)).join('')
  } else sql.innerHTML = own(job.command).map((c) => charHtml(c)).join('')
  // 値の段は、値を別に渡すときだけ使う。前の場面の値を残さない
  vals.innerHTML = job.kind !== 'place' ? '' : joined ? typedChars(job.input) : '<span class="slot-empty">入力</span>'
  if (job.kind !== 'fixed') setField(job.input)
  clearResult()
  renderMembers()
}

const typedChars = (input: string) => [...input].map((ch) => `<span class="ch u">${escape(ch)}</span>`).join('')

const READ_CLASS = { cmd: 'r-cmd', val: 'r-val', quote: 'r-quote', slot: 'r-slot' } as const

/** 送って、DB が文を読み、会員を1人ずつ確かめるまでを見せる。joined なら、つないだ形から始める。場面を離れたら null */
async function send(job: Job, alive: Alive, joined = false): Promise<Outcome | null> {
  setup(job, joined)
  lock(true)
  const chars = job.kind === 'join' ? join(job.before, job.input, job.after) : own(job.command)
  // 1. つなぐ。検索欄の文字が、命令の文の空けておいた場所に入る
  if (!joined && job.kind !== 'fixed') {
    sql.innerHTML = chars.map((c) => charHtml(c)).join('')
    if (job.kind === 'place') vals.innerHTML = typedChars(job.input)
    document.querySelectorAll('#sql .u, #vals .u').forEach((e) => e.classList.add('arrive'))
    if (!(await sleep(beat(), alive))) return null
  }
  // 2. DB が左から読み、どこが命令でどこが値かを決める。背の低い画面では、読むところが操作欄の裏に隠れないように送る(W26)
  revealAbove(sent, panel)
  const out = job.kind === 'place' ? runSql(chars, [job.input]) : runSql(chars)
  const spans = [...sql.querySelectorAll<HTMLElement>('.ch')]
  if (calm) spans.forEach((s, i) => s.classList.add(READ_CLASS[out.reading[i]]))
  else
    for (let i = 0; i < spans.length; i++) {
      spans[i].classList.add(READ_CLASS[out.reading[i]], 'at')
      if (!(await sleep(charBeat(), alive))) return null
      spans[i].classList.remove('at')
    }
  // 値を別に渡したときは、命令の文を読み終えてから、値をまるごと1つとして ? の場所に当てはめる
  if (job.kind === 'place') {
    if (!(await sleep(beat() / 2, alive))) return null
    vals.classList.add('is-whole')
  }
  const hasUser = (r: string) => [...sql.querySelectorAll('.u')].some((e) => e.classList.contains(r))
  const danger = hasUser('r-cmd') || hasUser('r-quote')
  // 検索欄の文字が届いていないとき(入力を使わない文)は、その札を出さない(W07)
  const fromField = document.querySelector('#sql .u, #vals .u') !== null
  keys.innerHTML =
    '<span class="key k-val">値</span><span class="key k-cmd">命令</span>' +
    (fromField ? '<span class="key k-user">検索欄の文字</span>' : '') +
    (danger ? '<span class="key k-bad">命令になった</span>' : '')
  sqlWhy.innerHTML = explainReading(job, out)
  sqlExplain.hidden = false
  if (!(await sleep(beat(), alive))) return null
  // 3. 書き方が正しくなければ、DB は何も探さずにエラーを返す
  if (out.error) {
    db.classList.add('is-error')
    dbReply.hidden = false
    dbReply.innerHTML = `DB の返事: ${term('error', '書き方のエラー')}`
    result.innerHTML = '<span class="result-name">検索の結果</span><b class="none">エラーになりました</b>'
    revealAbove(db, panel)
    return out
  }
  // 4. 条件に合うかを、会員ごとに確かめる
  revealAbove(db, panel)
  const items = [...members.querySelectorAll<HTMLElement>('.member')]
  for (let i = 0; i < items.length; i++) {
    items[i].classList.add('is-checking')
    if (!(await sleep(rowBeat(), alive))) return null
    items[i].classList.remove('is-checking')
    items[i].classList.add(out.hits[i] ? 'is-hit' : 'is-miss')
    $('.mark', items[i]).textContent = out.hits[i] ? '合う' : '合わない'
  }
  // 5. 合った会員が、アプリの画面に返る
  const got = MEMBERS.filter((_, i) => out.hits[i])
  result.innerHTML =
    '<span class="result-name">検索の結果</span>' +
    (got.length
      ? got.map((m) => `<span class="got${m.open ? '' : ' secret'}">${escape(m.name)}${m.open ? '' : '<small>非公開</small>'}</span>`).join('')
      : '<b class="none">見つかりませんでした</b>')
  return out
}

/** 送ったあとに「?」で開ける、DB がどう読んだかの説明(W15) */
function explainReading(job: Job, out: Outcome) {
  if (job.kind === 'place')
    return 'DB は先に命令の文だけを読み、<code>?</code> を値の場所と決めます。そのあとで検索欄の文字をまるごと1つの値として当てはめるので、中の記号は読みません。'
  if (job.kind === 'fixed') return 'この文はプログラムに書いた文字だけでできています。<code>\'</code> と <code>\'</code> のあいだの はい も、コードを書いた人が決めた値です。'
  if (out.error) return "DB は <code>'</code> が来るたびに、値の始まりか終わりだと読みます。ken のあとの <code>'</code> で値が終わり、s は命令として読まれ、最後の <code>'</code> から始まった値は終わりませんでした。"
  if (out.hits.every(Boolean))
    return "DB は、どの文字が検索欄から来たかを知りません。ken のあとの <code>'</code> で値が終わったと読み、OR からあとを命令として実行しました。"
  return "DB は文を左から読み、<code>'</code> が来たら値の始まり、次の <code>'</code> で値の終わりと決めます。検索欄の文字は、全部が値の中に入りました。"
}

/* ---------- 場面 ---------- */

/** 1. ふつうの名前でさがす。検索欄の文字が、SQL の文の中の値になる */
function scenePlain(alive: Alive) {
  mission.innerHTML = MISSION.plain
  code.innerHTML = codeHtml(CODE_JOIN, JOIN_WHY)
  const job: Job = { kind: 'join', ...JOINED, input: PLAIN }
  setup(job)
  setControls({
    label: 'ken をさがす',
    run: async () => {
      say('')
      if (!(await send(job, alive))) return
      setControls({ label: '次の名前へ', run: () => flow.next() })
      say(`DB は <code>'</code> から次の <code>'</code> までを${term('value', '値')}として読み、名前がその値と同じ会員をさがしました。`)
    },
  })
}

/** コードの行と、その行の意味を開く「?」(W15) */
const codeHtml = (html: string, why: string) =>
  `<code class="src">${html}</code><details class="explain"><summary aria-label="コードの意味">?</summary><p>${why}</p></details>`

interface Option {
  label: string
  right: boolean
  /** 送った結果を見たあとに読む理由 */
  why: string
}
/** 送る前に、どうなるかを選んでから、本当に送って確かめる */
function predict(alive: Alive, set: { job: Job; text: string; code: string; codeWhy: string; options: Option[]; next: string; after?: (alive: Alive) => Action[] }) {
  mission.innerHTML = set.text
  code.innerHTML = codeHtml(set.code, set.codeWhy)
  setup(set.job, true)
  const right = set.options.find((o) => o.right)!
  const forward = () => [...(set.after?.(alive) ?? []), { label: set.next, run: () => flow.next() }]
  const choose = async (o: Option, button: HTMLButtonElement) => {
    say('')
    button.classList.add('chosen')
    if (!(await send(set.job, alive, true))) return
    // 外したときは、同じ場面で選び直せる。答えは、いま送った結果そのもの
    if (o.right) setControls(...forward())
    else
      setControls(
        { label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) },
        {
          label: '答えを見る',
          style: 'quiet',
          run: () => {
            setControls(...forward())
            say(`答えは「${right.label}」です。${right.why}`)
          },
        },
      )
    say(`${verdict(o.right)}${o.why}`)
  }
  const buttons = setControls(...set.options.map((o, i) => ({ label: o.label, style: 'answer', run: () => void choose(o, buttons[i]) })))
}

/** 5. 別の画面のコードから、入力を命令の文につないでいる行を探す */
function sceneFind(alive: Alive) {
  const BAD = 1
  mission.innerHTML = MISSION.find
  code.hidden = true
  lines.hidden = false
  const why = [
    'この行の文には、検索欄の文字が入りません。プログラムに書いた文字だけでできています。',
    '` で囲んだ SQL の文字の中に、${ } で検索欄の文字(入力)を埋めこんでいます。+ でつなぐのと同じです。',
    'SQL の文には ? と書いておき、検索欄の文字は [入力] として別に渡しています。',
  ]
  const draw = (picked: number | null, open: boolean) => {
    lines.innerHTML = OTHER_LINES.map(
      (l, i) =>
        `<li class="line${picked === i ? ' is-picked' : ''}"><button type="button" class="pick" data-i="${i}"><span class="num">${i + 1}</span><code class="src">${l.html}</code></button>` +
        `<details class="explain"${open ? '' : ' hidden'}><summary aria-label="${i + 1}行目の意味">?</summary><p>${why[i]}</p></details></li>`,
    ).join('')
    lines.querySelectorAll<HTMLButtonElement>('.pick').forEach((b) => (b.onclick = () => void pick(Number(b.dataset.i))))
  }
  const jobOf = (i: number): Job =>
    OTHER_LINES[i].kind === 'fixed'
      ? { kind: 'fixed', command: FIXED }
      : OTHER_LINES[i].kind === 'join'
        ? { kind: 'join', ...NAME_ONLY, input: CRAFTED }
        : { kind: 'place', command: NAME_ONLY_PLACED, input: CRAFTED }
  // まだ何も送っていない。どの行を選んだかで、届くものが変わる
  draw(null, false)
  setup({ kind: 'fixed', command: '' })
  setField(CRAFTED)

  async function pick(i: number, reveal = false) {
    say('')
    draw(i, false)
    setControls()
    if (!(await send(jobOf(i), alive))) return
    if (i === BAD) {
      draw(i, true)
      lines.querySelectorAll<HTMLButtonElement>('.pick').forEach((b) => (b.disabled = true))
      setControls({ label: '? で渡す形に直す', run: () => void fix() })
      say(`${reveal ? '答えは2行目です。' : verdict(true)}\${ } で入力を命令の文に埋めこんでいるので、さっきと同じく全員が返りました。`)
      return
    }
    lock(false)
    setControls({ label: '答えを見る', style: 'quiet', run: () => void pick(BAD, true) })
    say(
      OTHER_LINES[i].kind === 'fixed'
        ? `${verdict(false)}この行には入力が入りません。<code>'</code> のあいだの はい は、コードを書いた人が決めた値です。`
        : `${verdict(false)}この行は ? にして、入力を値として別に渡しています。同じ文字でも、だれも返りません。`,
    )
  }

  async function fix() {
    say('')
    setControls()
    const line = lines.querySelectorAll<HTMLElement>('.line')[BAD]
    line.innerHTML = `<span class="num" aria-hidden="true">2</span><code class="src">${OTHER_LINES[2].html}</code>`
    line.classList.add('is-fixed')
    if (!(await send({ kind: 'place', command: NAME_ONLY_PLACED, input: CRAFTED }, alive))) return
    setControls({ label: 'まとめ', run: () => flow.next() })
    say('? にして入力を値として渡すと、同じ文字でもただの名前として読まれ、だれも返らなくなりました。')
  }
}

/** 6. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  stage.hidden = true
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const JOIN_WHY = 'サーバーは、" で囲んだ SQL の文字のあいだに、+ で検索欄の文字(入力)をつないで、1つの文を作っています。'

const flow = createScenes(
  [
    scenePlain,
    (alive) =>
      predict(alive, {
        job: { kind: 'join', ...JOINED, input: APOSTROPHE },
        text: MISSION.apostrophe,
        code: CODE_JOIN,
        codeWhy: JOIN_WHY,
        next: '次へ',
        options: [
          { label: "ken's の人が見つかる", right: false, why: "ken のあとの ' で値が終わったと読まれ、残りの s' が命令として読めずにエラーになりました。" },
          { label: 'ken の人が見つかる', right: false, why: "値は ken で終わったと読まれましたが、残りの s' が命令として読めず、文ごとエラーになりました。" },
          { label: 'エラーになる', right: true, why: "ken のあとの ' で値が終わったと読まれ、残りの s' は命令として読めませんでした。" },
        ],
      }),
    (alive) =>
      predict(alive, {
        job: { kind: 'join', ...JOINED, input: CRAFTED },
        text: MISSION.crafted,
        code: CODE_JOIN,
        codeWhy: JOIN_WHY,
        next: '直し方を見る',
        options: [
          { label: 'だれも返さない', right: false, why: "ken のあとの ' で値が終わり、OR からあとが命令として読まれました。あ と あ はいつも等しいので、全員が条件に合いました。" },
          { label: 'ken だけ', right: false, why: "OR のうしろの 'あ' = 'あ' はいつも正しいので、ken 以外の会員も条件に合いました。" },
          { label: '公開している人だけ', right: false, why: "OR のうしろの 'あ' = 'あ' はいつも正しいので、公開かどうかに関係なく全員が合いました。" },
          {
            label: '非公開の人も全員',
            right: true,
            why: `検索欄の文字の一部が命令として読まれ、いつも正しい条件が足されました。これを${term('injection', 'SQL インジェクション')}といいます。`,
          },
        ],
      }),
    (alive) =>
      predict(alive, {
        job: { kind: 'place', command: PLACED, input: CRAFTED },
        text: MISSION.placed,
        code: CODE_PLACE,
        codeWhy: 'SQL の文の中の ? は、値を入れる場所の印です。検索欄の文字(入力)は、[入力] として文とは別に渡しています。',
        next: 'コードで見分ける',
        options: [
          { label: 'だれも返さない', right: true, why: '検索欄の文字は、まるごと1つの名前として扱われました。この名前の会員はいないので、だれも返りません。' },
          { label: 'ken だけ', right: false, why: "値は命令の文とは別に届くので、' も OR もただの文字です。名前がこの文字とまったく同じ会員はいません。" },
          { label: '公開している人だけ', right: false, why: "値は命令の文とは別に届くので、' も OR もただの文字です。名前がこの文字とまったく同じ会員はいません。" },
          { label: '非公開の人も全員', right: false, why: "値は命令の文とは別に届くので、' も OR もただの文字です。名前がこの文字とまったく同じ会員はいません。" },
        ],
        after: (alive) => [
          {
            label: "ken's でさがす",
            style: 'quiet',
            run: async () => {
              say('')
              if (!(await send({ kind: 'place', command: PLACED, input: APOSTROPHE }, alive, true))) return
              setControls({ label: 'コードで見分ける', run: () => flow.next() })
              say("ken's も、' を含んだまま1つの名前として扱われ、正しく見つかりました。")
            },
          },
        ],
      }),
    sceneFind,
    sceneEnding,
  ],
  {
    onEnter: () => {
      closeTerms()
      voice.textContent = ''
      setControls()
      stage.hidden = false
      app.hidden = false
      code.hidden = false
      code.replaceChildren()
      lines.hidden = true
      lines.replaceChildren()
      field.className = 'field'
      ending.hidden = true
      scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    },
  },
)

flow.go(0)
