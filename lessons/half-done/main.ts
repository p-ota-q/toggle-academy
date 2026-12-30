import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { BANK, MONEY, POINTS, plain, split, swapped, wrapped } from './programs.ts'
import { apply, cut, start, total, yen, type Db, type Stmt } from './sim.ts'

const mission = $('#mission')
const app = $('#app')
const appState = $('#app-state')
const code = $('#code')
const wire = $('#wire')
const wireText = $('#wire-text')
const store = $('#store')
const storeTitle = $('#store-title')
const storeState = $('#store-state')
const rowsView = $('#rows')
const sumView = $('#sum')
const voice = $('#voice')
const question = $('#question')
const controls = $('#controls')
const panel = $('.panel')
const ending = $('#ending')

/** 命令が DB に届くまでの1コマ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 200 : 700)

addTerms({
  server: {
    title: 'アプリのサーバー',
    body: '<p>アプリの処理を動かしているコンピューターです。送金のボタンが押されると、ここで動くプログラムが、DB に命令を送ります。</p><p>プログラムが「次に何をするか」を覚えているのは、このコンピューターのメモリの中だけです。</p>',
  },
  db: {
    title: 'DB(データベース)',
    body: '<p>データをしまっておき、「この行を書きかえて」のような命令を受ける専用のプログラムです。口座の残高のような大事なデータは、ふつう DB に置きます。アプリのサーバーとは別のコンピューターで動くことが多く、アプリが止まっても DB の中身は残ります。</p>',
  },
  update: {
    title: 'UPDATE',
    body: '<p>DB の表の中身を書きかえる SQL(DB に送る命令の言葉)です。どの行を書きかえるかは、WHERE のあとに書きます。</p>',
  },
  power: {
    title: 'アプリが途中で止まる',
    body: '<p>停電のほか、新しい版への入れかえ、メモリ不足、ほかの不具合などで、アプリのプログラムは途中で止まることがあります。サーバーがたくさんあれば、どこかで毎日のように起きます。</p><p>止まると、メモリの中の「次に何をするか」は消えます。</p>',
  },
  autocommit: {
    title: '自動コミット',
    body: '<p>BEGIN を書かずに命令を送ると、DB は命令を1つ受け取るたびに、その場で確定(コミット)します。多くの DB は、ふつうこの動きです。</p><p>確定した変更は、そのあと何が起きても残ります。</p>',
  },
  tx: {
    title: 'トランザクション',
    body: '<p>いくつかの命令を「全部できたら確定、だめなら全部なかったことにする」1つのまとまりとして DB に頼むことです。BEGIN で始めて、COMMIT で確定します。</p><p>COMMIT までの変更は仮のもので、ほかの人からは見えません。</p>',
  },
  commit: {
    title: 'コミット',
    body: '<p>トランザクションの変更を、まとめて確定することです。COMMIT を送ると、それまでの変更が全部同時に、ほかの人からも見えるようになります。確定したあとは、DB が止まっても残ります。</p>',
  },
  rollback: {
    title: 'ロールバック',
    body: '<p>まだコミットしていない変更を、全部取り消すことです。アプリが ROLLBACK を送ったときのほか、コミットする前に接続が切れたときも、DB が自分でロールバックします。</p><p>コミットしたあとの変更は、ロールバックでは戻せません。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  send: `A さんから B さんへ 3,000円を送ります。アプリの${term('server', 'サーバー')}が、残高を書きかえる2つの ${term('update', 'UPDATE')} を、順に ${term('db', 'DB')} へ送ります。`,
  crash: `もう一度、初めから送ります。ほかにはだれも使っていません。ところが、1行目を送った直後に${term('power', 'アプリが止まります')}。`,
  swap: '順番を入れかえて、先に B を増やすことにしました。今度も、1行目を送った直後にアプリが止まります。',
  tx: `2つの UPDATE を BEGIN と COMMIT ではさみ、1つの${term('tx', 'トランザクション')}として送ります。`,
  txCrash: 'トランザクションにしたまま、もう一度送ります。今度も、1つ目の UPDATE を送った直後にアプリが止まります。',
  split: '別の機能のコードです。会員のポイント 500 を、引換券1枚に替えます。2つ目の BEGIN の前でアプリが止まります。',
  ending: 'お金やデータを続けて書きかえるコードを見たら、こう聞いてみましょう。',
}
steadyText(mission, Object.values(MISSION))

/** 操作のすぐ上に置く短い問い(40字まで) */
const QUESTION = '再起動したあと、DB の中はどうなっている？'

/* ---------- 操作 ---------- */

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
/** 動いているあいだ、ボタンを消さずに押せなくする(並びが動かないように) */
const lock = () => controls.querySelectorAll('button').forEach((b) => (b.disabled = true))
/** 答えの理由や結果を、変わった表のすぐ下に要点だけ出す(W34)。下の操作欄に隠れるときだけ、隠れた分を送る */
const say = (text: string) => {
  closeTerms()
  voice.innerHTML = text
  if (text) revealAbove(voice, panel)
}

/* ---------- アプリのサーバー(送る命令) ---------- */

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
/** キーワードを太く、文字の値を色付きにする。1つの命令の中の改行は、行の折り返しとして見せる */
const sqlHtml = (sql: string) =>
  sql
    .split('\n')
    .map((part) =>
      escape(part)
        .replace(/'([^']*)'/g, `<span class="hd-str">'$1'</span>`)
        .replace(/\b(UPDATE|SET|WHERE|BEGIN|COMMIT|INSERT|INTO|VALUES)\b/g, '<b class="hd-kw">$1</b>'),
    )
    .map((html) => `<span class="hd-part">${html}</span>`)
    .join('')

let lines: HTMLElement[] = []

/** 命令の一覧を描く。stopAfter を渡すと、その命令のあとに「ここでアプリが止まる」の印を入れる */
function drawCode(program: Stmt[], stopAfter?: number) {
  code.replaceChildren()
  lines = program.map((s, i) => {
    const li = document.createElement('li')
    li.className = 'hd-line'
    li.innerHTML =
      `<code class="hd-src">${sqlHtml(s.sql)}</code>` +
      `<details class="hd-explain" hidden><summary aria-label="${i + 1}行目の意味">?</summary><p>${s.explain}</p></details>`
    code.append(li)
    if (stopAfter === i + 1) {
      const mark = document.createElement('li')
      mark.className = 'hd-stop'
      mark.textContent = 'ここでアプリが止まる'
      code.append(mark)
    }
    return li
  })
}
/** 次に下のボタンで送る命令を光らせる */
const point = (at: number | null) => lines.forEach((l, i) => l.classList.toggle('hd-next', i === at))
/** 送った命令の「?」を開けるようにする */
const explainSent = () => lines.forEach((l) => ($('.hd-explain', l).hidden = !l.classList.contains('hd-sent')))

/* ---------- DB(表) ---------- */

interface Row {
  key: string
  label: string
  unit: string
}
interface Kind {
  title: string
  rows: Row[]
  start: Record<string, number>
  /** 合計を出す行。お金の表だけ */
  sum?: string[]
}
const KINDS = {
  bank: {
    title: 'DB の口座の表',
    rows: [
      { key: 'A', label: 'A の残高', unit: '円' },
      { key: 'B', label: 'B の残高', unit: '円' },
    ],
    start: BANK,
    sum: MONEY,
  },
  points: {
    title: 'DB の中の、会員 7 のデータ',
    rows: [
      { key: 'pt', label: 'ポイント', unit: '' },
      { key: 'coupon', label: '引換券', unit: '枚' },
    ],
    start: POINTS,
  },
} satisfies Record<string, Kind>

let kind: Kind = KINDS.bank
let db: Db = start(BANK)

/** 表を描く。値はコミット済みのもの。コミット前の変更は、横に点線の札で出す */
function drawTable(hit: string[] = [], dropping = false) {
  storeTitle.textContent = kind.title
  rowsView.innerHTML = kind.rows
    .map((r) => {
      const now = db.committed[r.key]
      const moved = now !== kind.start[r.key]
      const pending = db.pending?.[r.key]
      const chip =
        pending === undefined
          ? ''
          : `<span class="hd-pending${dropping ? ' hd-dropping' : ''}">${yen(pending)}${r.unit} コミット前</span>`
      return `<tr class="${hit.includes(r.key) ? 'hd-hit' : ''}"><th scope="row">${r.label}</th><td><span class="hd-value${moved ? ' hd-moved' : ''}">${yen(now)}${r.unit}</span>${chip}</td></tr>`
    })
    .join('')
  if (!kind.sum) {
    sumView.replaceChildren()
    return
  }
  const sum = total(db.committed, kind.sum)
  const diff = sum - total(kind.start, kind.sum)
  const tag = diff ? `<span class="hd-diff">${diff > 0 ? '+' : '−'}${yen(Math.abs(diff))}円</span>` : ''
  sumView.innerHTML = `<tr class="${diff ? 'hd-off' : ''}"><th scope="row">合計</th><td><span class="hd-value">${yen(sum)}円</span>${tag}</td></tr>`
}

/** 場面の始めの状態を作る */
function setup(program: Stmt[], which: keyof typeof KINDS, stopAfter?: number) {
  kind = KINDS[which]
  db = start(kind.start)
  app.hidden = false
  wire.hidden = false
  store.hidden = false
  app.classList.remove('hd-down')
  appState.textContent = '動いている'
  wire.classList.remove('hd-going', 'hd-cut')
  wireText.textContent = ''
  storeState.textContent = ''
  drawCode(program, stopAfter)
  drawTable()
}

/** 1つの命令を DB へ送る。場面を離れたら false */
async function send(program: Stmt[], at: number, alive: Alive) {
  const s = program[at]
  const line = lines[at]
  point(null)
  line.classList.add('hd-now')
  wire.classList.add('hd-going')
  if (!(await sleep(beat(), alive))) return false
  const opened = db.pending
  db = apply(db, s)
  wire.classList.remove('hd-going')
  line.classList.remove('hd-now')
  line.classList.add('hd-sent')
  explainSent()
  if (s.kind === 'begin') storeState.textContent = 'トランザクション中'
  else if (s.kind === 'commit') storeState.textContent = 'コミットした'
  else storeState.textContent = db.pending ? 'トランザクション中' : 'その場でコミットした'
  drawTable(s.kind === 'change' ? [s.row] : s.kind === 'commit' ? Object.keys(opened ?? {}) : [])
  return sleep(beat(), alive)
}

/** アプリが止まり、再起動する。止まると接続が切れ、DB はコミット前の変更を取り消す */
async function stop(alive: Alive) {
  point(null)
  app.classList.add('hd-down')
  appState.textContent = '止まった'
  wire.classList.add('hd-cut')
  wireText.textContent = '接続が切れた'
  if (!(await sleep(beat(), alive))) return false
  if (db.pending) {
    const dropped = Object.keys(db.pending)
    storeState.textContent = 'ロールバックした'
    drawTable([], true)
    if (!(await sleep(beat(), alive))) return false
    db = cut(db)
    drawTable(dropped)
  } else storeState.textContent = ''
  if (!(await sleep(beat(), alive))) return false
  // 再起動したアプリは、どこまで送ったかを覚えていない
  app.classList.remove('hd-down')
  appState.textContent = '再起動した'
  lines.forEach((l) => l.classList.remove('hd-sent', 'hd-now'))
  wire.classList.remove('hd-cut')
  wireText.textContent = ''
  return true
}

/* ---------- 場面 ---------- */

/** 1. ふつうに送る。2つの命令のあいだ、合計が減っている */
function sceneSend(alive: Alive) {
  const program = plain()
  setup(program, 'bank')
  mission.innerHTML = MISSION.send
  point(0)
  setControls({
    label: '1行目を送る',
    run: async () => {
      lock()
      if (!(await send(program, 0, alive))) return
      say('2行目を送るまでのあいだ、この 3,000円はどの口座にもありません。')
      point(1)
      setControls({
        label: '2行目を送る',
        run: async () => {
          lock()
          say('')
          if (!(await send(program, 1, alive))) return
          say('ふだんは、2つの命令のあいだはほんの一瞬です。')
          setControls({ label: '途中で止まったら？', run: () => flow.next() })
        },
      })
    },
  })
}

interface Option {
  label: string
  right?: boolean
  why: string
}
interface Predict {
  program: () => Stmt[]
  kind: keyof typeof KINDS
  stopAfter: number
  text: string
  options: Option[]
  next: string
}

/** 2、3、5、6. 途中でアプリが止まったら、再起動したあと DB の中はどうなっているかを予想してから見る */
function predict(alive: Alive, p: Predict) {
  setup(p.program(), p.kind, p.stopAfter)
  mission.innerHTML = p.text
  question.textContent = QUESTION
  const right = p.options.find((o) => o.right)!
  let misses = 0
  const choices = () =>
    setControls(
      ...p.options.map((o) => ({ label: o.label, style: 'hd-opt', run: () => void answer(o) })),
      ...(misses ? [{ label: '答えを見る', style: 'hd-quiet', run: () => void answer(right, true) }] : []),
    )
  choices()

  async function answer(o: Option, reveal = false) {
    say('')
    lock()
    const program = p.program()
    setup(program, p.kind, p.stopAfter)
    for (let at = 0; at < p.stopAfter; at++) if (!(await send(program, at, alive))) return
    if (!(await stop(alive))) return
    explainSent()
    lines.slice(0, p.stopAfter).forEach((l) => ($('.hd-explain', l).hidden = false))
    if (o.right) {
      say(`${reveal ? `答えは「${o.label}」です。` : verdict(true)}${o.why}`)
      question.textContent = ''
      setControls({ label: p.next, run: () => flow.next() })
      return
    }
    misses += 1
    say(`${verdict(false)}${o.why}`)
    choices()
  }
}

/** 4. BEGIN と COMMIT ではさんで、1つずつ送る */
function sceneWrap(alive: Alive) {
  const program = wrapped()
  setup(program, 'bank')
  mission.innerHTML = MISSION.tx
  const LABELS = ['BEGIN を送る', '1つ目の UPDATE を送る', '2つ目の UPDATE を送る', 'COMMIT を送る']
  const VOICES = [
    '',
    'ほかの人からは、まだ元の 10,000円が見えています。',
    '',
    `${term('commit', 'COMMIT')} で、2つの変更が同時に確定しました。合計が 10,000円でない瞬間は、外からは一度も見えません。`,
  ]
  const step = (at: number) => {
    point(at)
    setControls({
      label: LABELS[at],
      run: async () => {
        lock()
        say('')
        if (!(await send(program, at, alive))) return
        say(VOICES[at])
        if (at + 1 < program.length) step(at + 1)
        else setControls({ label: '途中で止まったら？', run: () => flow.next() })
      },
    })
  }
  step(0)
}

/** 7. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes(
  [
    sceneSend,
    (alive) =>
      predict(alive, {
        program: plain,
        kind: 'bank',
        stopAfter: 1,
        text: MISSION.crash,
        next: '順番を変えたら？',
        options: [
          { label: 'B にも届いている', why: '再起動したアプリは、2行目をまだ送っていなかったことを覚えていません。' },
          { label: '両方とも元に戻っている', why: `1行目は、DB が受け取った${term('autocommit', 'その場でコミット')}されていたので、だれも元に戻しません。` },
          { label: 'A だけ減っている', right: true, why: 'A から引いた 3,000円は、どの口座にもないまま残りました。だれにも割り込まれていなくても、途中で止まるだけで起きます。' },
        ],
      }),
    (alive) =>
      predict(alive, {
        program: swapped,
        kind: 'bank',
        stopAfter: 1,
        text: MISSION.swap,
        next: 'まとめて頼む',
        options: [
          { label: 'B だけ増えている', right: true, why: 'だれも払っていない 3,000円が増えました。順番を変えても、残る半分が入れかわるだけです。' },
          { label: 'A からも引かれている', why: '2つ目の命令は送られていません。再起動したアプリも、続きを覚えていません。' },
          { label: '両方とも元に戻っている', why: 'B に足した変更は、その場でコミットされていたので、取り消されません。' },
        ],
      }),
    sceneWrap,
    (alive) =>
      predict(alive, {
        program: wrapped,
        kind: 'bank',
        stopAfter: 2,
        text: MISSION.txCrash,
        next: 'ほかのコードで聞く',
        options: [
          { label: 'A だけ減っている', why: 'A を減らした変更はコミット前だったので、接続が切れたときに DB が取り消しました。' },
          { label: 'B にも届いている', why: '2つ目の UPDATE は送られていません。DB は、送られていない命令を代わりに実行しません。' },
          {
            label: '両方とも元に戻っている',
            right: true,
            why: `接続が切れたので、DB がコミット前の変更を取り消しました(${term('rollback', 'ロールバック')})。送金はなかったことになり、もう一度送り直せます。`,
          },
        ],
      }),
    (alive) =>
      predict(alive, {
        program: split,
        kind: 'points',
        stopAfter: 3,
        text: MISSION.split,
        next: 'まとめ',
        options: [
          { label: '引換券も届いている', why: '2つ目のトランザクションは、始まってもいません。' },
          { label: 'ポイントだけ減っている', right: true, why: '1つ目の COMMIT で、ポイントを引いた変更だけが確定していました。まとめたい書き込みは、1つの BEGIN と COMMIT の中に入れます。' },
          { label: 'ポイントは元のまま', why: '1つ目のトランザクションは COMMIT まで済んでいたので、取り消されません。' },
        ],
      }),
    sceneEnding,
  ],
  {
    onEnter: () => {
      closeTerms()
      voice.textContent = ''
      question.textContent = ''
      setControls()
      app.hidden = true
      wire.hidden = true
      store.hidden = true
      code.replaceChildren()
      lines = []
      ending.hidden = true
    },
  },
)

flow.go(0)
