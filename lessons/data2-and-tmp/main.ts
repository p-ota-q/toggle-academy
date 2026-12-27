import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  BETTER, LINE1, LINE2, MAIL_FIXED, MAIL_TWICE, ORDER, POINTS_FIXED, POINTS_WRONG, RIGHT_BILL, RIGHT_POINTS, SETTINGS, WAIT_FIXED,
} from './programs.ts'
import { lineHtml, rename, run, yen, type Result } from './sim.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const stage = $('#stage')
const fileName = $('#file-name')
const traced = $('#traced')
const code = $('#code')
const knownRows = $('#known-rows')
const mail = $('#mail')
const ending = $('#ending')

/** 1行を実行して見せる長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 120 : 600)

addTerms({
  variable: {
    title: '変数',
    body: '<p>値を入れておく、名前の付いた箱です。名前を書くと、その箱の中身を使えます。</p><p>名前は、プログラムを書く人が自由に決めます。機械は名前で箱を見分けるだけで、名前の意味は読みません。</p>',
  },
  assign: {
    title: '代入',
    body: '<p><code>=</code> の右側を計算して、その答えを左の名前の変数に入れることです。<code>let</code> を付けると、新しい変数を作って入れます。</p>',
  },
  tax: {
    title: '税抜と税込',
    body: '<p>消費税を含めない金額が税抜、含めた金額が税込です。このレッスンでは消費税を10%として、税抜の金額を1.1倍すると税込になります。</p><p>1,000円(税抜)なら、税込は1,100円です。</p>',
  },
  ms: {
    title: 'ミリ秒',
    body: '<p>1秒の1000分の1です。5ミリ秒は0.005秒で、5秒の1000分の1の長さです。</p>',
  },
})

/** 文の中の変数の名前を、コードの文字にする(前後に空白などがあるものだけ) */
const NAMES = ['tmp', 'data2', '税抜合計', '税込合計', '待ち時間', '待ち秒数', '個数', '税抜価格', '送り直す回数', 'メールに書く']
const codeNames = (html: string) =>
  html.replace(new RegExp(`(?<=^|[\\s、。「]|</b>)(${NAMES.join('|')})(?=[\\s」]|$)`, 'g'), '<code>$1</code>')

/** 場面ごとの、何をするかの文。全部を先に渡して文の場所の高さをそろえ、下のコードが上下に動かないようにする(W37) */
const MISSION = {
  name: `請求のメールを作るコードです。45行目で、${term('variable', '変数')} data2 に消費税を足しています。data2 という名前から、中身について何が分かるでしょうか？`,
  trace: `中身を知るには、data2 に値を${term('assign', '代入')}した行を探すしかありません。コードの中の data2 をタップして、上へたどってください。`,
  trace2: 'data2 は、tmp を1.1倍して作っていました。tmp の中身も、名前からは分かりません。tmp もたどってください。',
  traced: '中身が分かりました。このコードで、お客さんに届くメールの金額を確かめます。',
  run: `1,000円(${term('tax', '税抜')})の商品を2個注文したお客さんに、このメールが届きます。請求の金額はいくらになるでしょうか？`,
  rename: 'tmp を 税抜合計 に、data2 を 税込合計 に、名前だけ変えました。もう一度実行すると、メールの金額はどうなるでしょうか？',
  points: 'ポイントは「税抜の金額の100分の1」と決まっています。だれかが46行目を足しました。上の行をたどらずに、この行が決まりどおりか言えますか？',
  units: '別のコードの、はじめの4行です。名前だけでは「何が、どの単位で」に答えられないのは、どの名前でしょうか？',
  ending: '名前を見たら、こう聞いてください。',
}
for (const key of Object.keys(MISSION) as (keyof typeof MISSION)[]) MISSION[key] = codeNames(MISSION[key])
steadyText(mission, Object.values(MISSION))

/* ---------- 操作 ---------- */

interface Action { label: string; run(): void; style?: string }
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
/** 答えの理由や結果を、変わったコードや表のすぐ下に、要点だけ出す(W34)。下の操作欄に隠れたら、隠れた分だけ送る */
function say(html: string) {
  closeTerms()
  voice.innerHTML = codeNames(html)
  if (html) revealAbove(voice, panel)
}

/* ---------- コード ---------- */

/** 行の意味。行の右の「?」で開く */
const EXPLAIN: Record<string, string> = {
  [LINE1]: '税抜価格 に 個数 を掛けた数を、新しい変数 tmp に入れます。<code>let</code> は、新しい変数を作るときに書きます。',
  [LINE2]: 'tmp を1.1倍した数を、新しい変数 data2 に入れます。1.1倍は、10%の消費税を足す計算です。',
  [MAIL_TWICE]: 'data2 を1.1倍した数を、請求の金額としてメールに書きます。メールに書く は、( ) の中の数をメールに書く関数です。',
  [MAIL_FIXED]: '税込合計 を、そのまま請求の金額としてメールに書きます。',
  [POINTS_WRONG]: '税込合計 を100で割った数だけ、ポイントを付けます。',
  [POINTS_FIXED]: '税抜合計 を100で割った数だけ、ポイントを付けます。',
  [SETTINGS[0]]: '変数 個数 に 2 を入れます。',
  [SETTINGS[1]]: '変数 税抜価格 に 1000 を入れます。',
  [SETTINGS[2]]: '変数 送り直す回数 に 3 を入れます。メールが届かなかったときに、何回まで送り直すかです。',
  [SETTINGS[3]]: '変数 待ち時間 に 5 を入れます。メールを送り直す前に、どれだけ待つかです。',
  [WAIT_FIXED]: '変数 待ち秒数 に 5 を入れます。5秒待ってから送り直します。',
}
// 名前を変えた行にも、同じ意味の説明を付ける(説明の中の名前も変える)
const renameText = (text: string) => Object.entries(BETTER).reduce((t, [from, to]) => t.replaceAll(from, to), text)
for (const [src, text] of Object.entries(EXPLAIN)) EXPLAIN[rename(src, BETTER)] ??= renameText(text)

interface Row {
  /** 行の番号。省いた行のまとまりは '…' */
  no: string
  /** 行のコード。まだ読んでいない行は undefined */
  src?: string
  /** 省いた行のまとまりの説明 */
  fold?: string
  /** 行の印(found: たどって見つけた行、new: 足された行、fixed: 直した行) */
  cls?: string
  /** 名前ごとの印 */
  mark?: Record<string, string>
}
const FOLD: Row = { no: '…', fold: '3〜44行目(42行)' }
const UNREAD = (no: string): Row => ({ no })

function drawCode(rows: Row[]) {
  code.innerHTML = rows
    .map((r) => {
      if (r.fold) return `<li class="line fold" data-no="${r.no}"><span class="no" aria-hidden="true">⋮</span><span class="src">${r.fold}</span></li>`
      if (!r.src) return `<li class="line unread" data-no="${r.no}"><span class="no">${r.no}</span><span class="src">まだ読んでいない行</span></li>`
      const explain = EXPLAIN[r.src]
      return (
        `<li class="line ${r.cls ?? ''}" data-no="${r.no}"><span class="no">${r.no}</span><code class="src">${lineHtml(r.src, r.mark)}</code>` +
        (explain ? `<details class="explain"><summary aria-label="${r.no}行目の意味">?</summary><p>${explain}</p></details>` : '') +
        '</li>'
      )
    })
    .join('')
}
const lineOf = (no: string) => code.querySelector<HTMLElement>(`.line[data-no="${no}"]`)

/** コードの中の名前を、押せるボタンにする。たどる場面で使う */
function nameButton(no: string, name: string, onPress: () => void) {
  const span = lineOf(no)?.querySelector<HTMLElement>(`.nm[data-name="${name}"]`)
  if (!span) return
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'nmb'
  b.textContent = name
  b.setAttribute('aria-label', `${no}行目の ${name} をたどる`)
  b.onclick = onPress
  span.replaceWith(b)
}

/** 使った行から、値を入れた行まで、左の余白に線を引く。どれだけ上へたどったかが見える */
function jump(fromNo: string, toNo: string) {
  const from = lineOf(fromNo)
  const to = lineOf(toNo)
  if (!from || !to) return
  const line = document.createElement('span')
  line.className = 'jump'
  line.setAttribute('aria-hidden', 'true')
  const top = to.offsetTop + to.offsetHeight / 2
  line.style.top = `${top}px`
  line.style.height = `${from.offsetTop + from.offsetHeight / 2 - top}px`
  code.append(line)
}

/* ---------- 分かっていること(名前、何が、単位、中身) ---------- */

/** unknown: まだ見ていない。missing: 名前に書いてない。traced: たどって分かった。named: 名前から分かる */
type How = 'unknown' | 'missing' | 'traced' | 'named'
interface Cell { text: string; how: How }
interface Known { name: string; what: Cell; unit: Cell; value: string }
const UNKNOWN: Cell = { text: '？', how: 'unknown' }
const MISSING: Cell = { text: '名前にない', how: 'missing' }
const traceCell = (text: string): Cell => ({ text, how: 'traced' })
const nameCell = (text: string): Cell => ({ text, how: 'named' })
const NOT_RUN = '―'
const HOW_TEXT: Record<How, string> = { unknown: '(まだ分からない)', missing: '', traced: '(たどって分かった)', named: '(名前から分かる)' }

function cellHtml(c: Cell) {
  const icon = c.how === 'traced' ? '<span class="icon" aria-hidden="true">↑</span>' : ''
  const said = !HOW_TEXT[c.how] ? '' : `<span class="visually-hidden">${HOW_TEXT[c.how]}</span>`
  return `<td class="c-${c.how}">${icon}${c.text}${said}</td>`
}
function drawKnown(rows: Known[]) {
  knownRows.innerHTML = rows
    .map((r) => `<tr data-name="${r.name}"><th scope="row"><code>${r.name}</code></th>${cellHtml(r.what)}${cellHtml(r.unit)}<td class="value">${r.value}</td></tr>`)
    .join('')
}

/* ---------- お客さんに届くメール ---------- */

interface Mail { bill?: number; points?: number | null }
/** メールを描く。points が undefined ならポイントの行は出さない。null は、まだ付いていない */
function drawMail(m: Mail) {
  mail.hidden = false
  const bill =
    m.bill === undefined
      ? `<b>${NOT_RUN}</b>`
      : `<b class="${m.bill === RIGHT_BILL ? 'ok' : 'bad'}">${yen(m.bill)}円</b>` +
        (m.bill > RIGHT_BILL ? `<span class="diff bad">${yen(m.bill - RIGHT_BILL)}円 多い</span>` : '')
  const pts =
    m.points === undefined
      ? ''
      : `<p class="mail-row"><span>ポイント</span>${
          m.points === null
            ? `<b>${NOT_RUN}</b>`
            : `<b class="${m.points === RIGHT_POINTS ? 'ok' : 'bad'}">${m.points}</b>` +
              (m.points !== RIGHT_POINTS ? `<span class="diff bad">決まりでは ${RIGHT_POINTS}</span>` : '')
        }</p>`
  mail.innerHTML =
    `<p class="mail-title">お客さんに届くメール</p>` +
    `<p class="mail-row"><span>ご注文</span><span class="order">${yen(ORDER.税抜価格)}円(税抜)× ${ORDER.個数}個</span></p>` +
    `<p class="mail-row"><span>ご請求</span>${bill}</p>${pts}`
}

/** 上から1行ずつ実行して、表の中身とメールを書きかえる。場面を離れたら false */
async function play(rows: Row[], known: Known[], m: Mail, alive: Alive) {
  const state: Result = { env: new Map(Object.entries(ORDER)), calls: [] }
  for (const r of rows) {
    const line = lineOf(r.no)
    code.querySelectorAll('.line.now').forEach((l) => l.classList.remove('now'))
    line?.classList.add('now')
    if (r.src) {
      const got = run(r.src, state)
      const row = known.find((k) => k.name === got.name)
      if (row) {
        row.value = yen(got.value)
        drawKnown(known)
        knownRows.querySelector(`tr[data-name="${got.name}"] .value`)?.classList.add('fresh')
      }
      if (got.name === 'メールに書く') m.bill = got.value
      if (got.name === 'ポイントを付ける') m.points = got.value
      drawMail(m)
    }
    if (!(await sleep(beat(), alive))) return false
  }
  code.querySelectorAll('.line.now').forEach((l) => l.classList.remove('now'))
  return true
}

/* ---------- 場面で使うコード ---------- */

/** 名前を変えた行。mark なら、変えた名前に印を付ける(変えたばかりの場面だけ) */
const named = (rows: Row[], mark = true) =>
  rows.map((r) => (r.src ? { ...r, src: rename(r.src, BETTER), mark: mark ? { 税抜合計: 'renamed', 税込合計: 'renamed' } : {} } : r))
const firstRows = (): Row[] => [{ no: '1', src: LINE1 }, { no: '2', src: LINE2 }, FOLD]
const betterKnown = (): Known[] => [
  { name: '税抜合計', what: nameCell('合計'), unit: nameCell('円(税抜)'), value: NOT_RUN },
  { name: '税込合計', what: nameCell('合計'), unit: nameCell('円(税込)'), value: NOT_RUN },
]
const tracedKnown = (): Known[] => [
  { name: 'tmp', what: traceCell('注文の合計'), unit: traceCell('円(税抜)'), value: NOT_RUN },
  { name: 'data2', what: traceCell('注文の合計'), unit: traceCell('円(税込)'), value: NOT_RUN },
]
function showFile(title: string) {
  stage.hidden = false
  fileName.textContent = title
  traced.textContent = ''
}

interface Option { label: string; right: boolean; why: string }

/* ---------- 場面 ---------- */

/** 1. data2 という名前から、中身について何が分かるか */
function sceneName() {
  showFile('請求のメールを作るコード')
  mission.innerHTML = MISSION.name
  drawCode([UNREAD('1'), UNREAD('2'), FOLD, { no: '45', src: MAIL_TWICE, mark: { data2: 'hot' } }])
  const known: Known[] = [{ name: 'data2', what: UNKNOWN, unit: UNKNOWN, value: NOT_RUN }]
  drawKnown(known)
  const options: Option[] = [
    { label: '税抜の合計', right: false, why: 'data2 という名前のどこにも、税抜とは書いてありません。税抜でも税込でも、名前は同じ data2 です。' },
    { label: '税込の合計', right: false, why: 'data2 という名前のどこにも、税込とは書いてありません。税抜でも税込でも、名前は同じ data2 です。' },
    { label: '名前からは分からない', right: true, why: 'data2 は「2つ目のデータ」というだけで、何が、どの単位で入っているかは書いてありません。' },
  ]
  const choose = (o: Option) => {
    known[0].what = MISSING
    known[0].unit = MISSING
    drawKnown(known)
    say(`${verdict(o.right)}${o.why}`)
    const go = { label: '上へたどって確かめる', run: () => flow.next() }
    setControls(...(o.right ? [go] : [{ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go]))
  }
  setControls(...options.map((o) => ({ label: o.label, run: () => choose(o) })))
}

/** 2. 名前で分からないので、値を入れた行まで上へたどる */
function sceneTrace() {
  showFile('請求のメールを作るコード')
  mission.innerHTML = MISSION.trace
  const rows: Row[] = [UNREAD('1'), UNREAD('2'), FOLD, { no: '45', src: MAIL_TWICE, mark: { data2: 'hot' } }]
  const known: Known[] = [{ name: 'data2', what: MISSING, unit: MISSING, value: NOT_RUN }]
  let count = 0
  const draw = () => {
    drawCode(rows)
    drawKnown(known)
    traced.textContent = count ? `たどった: ${count}か所` : ''
  }
  const traceData2 = () => {
    if (rows[1].src) return
    rows[1] = { no: '2', src: LINE2, cls: 'found', mark: { data2: 'hot', tmp: 'next' } }
    rows[3].mark = { data2: 'from' }
    known[0] = { name: 'data2', what: traceCell('tmp の1.1倍'), unit: UNKNOWN, value: NOT_RUN }
    known.unshift({ name: 'tmp', what: UNKNOWN, unit: UNKNOWN, value: NOT_RUN })
    count = 1
    draw()
    jump('45', '2')
    mission.innerHTML = MISSION.trace2
    nameButton('2', 'tmp', traceTmp)
    say('')
    setControls({ label: 'tmp を入れた行を探す', run: traceTmp })
  }
  const traceTmp = () => {
    if (rows[0].src) return
    rows[0] = { no: '1', src: LINE1, cls: 'found', mark: { tmp: 'hot' } }
    rows[1] = { ...rows[1], cls: 'found', mark: { tmp: 'from', data2: 'hot' } }
    known.splice(0, 2, ...tracedKnown())
    count = 2
    draw()
    jump('45', '2')
    jump('2', '1')
    mission.innerHTML = MISSION.traced
    say('tmp は税抜の合計で、data2 はそれに税を足した税込の合計でした。名前では分からないので、44行上までたどって、やっと分かりました。')
    setControls({ label: '実行してメールを見る', run: () => flow.next() })
  }
  draw()
  nameButton('45', 'data2', traceData2)
  setControls({ label: 'data2 を入れた行を探す', run: traceData2 })
}

/** 予想してから実行する。答えの理由は、実行した結果のあとに出す */
function predict(
  alive: Alive,
  setup: { rows: Row[]; known: () => Known[]; mail: () => Mail; text: string; options: Option[]; after: (right: boolean) => Action[]; cause: string },
) {
  const known = setup.known()
  drawCode(setup.rows)
  drawKnown(known)
  drawMail(setup.mail())
  mission.innerHTML = setup.text
  const choose = async (o: Option) => {
    setControls()
    say('')
    const fresh = setup.known()
    const m = setup.mail()
    drawKnown(fresh)
    drawMail(m)
    if (!(await play(setup.rows, fresh, m, alive))) return
    // 結果を変えた行に、印を付ける
    lineOf(setup.cause)?.classList.add('cause')
    say(`${verdict(o.right)}${o.why}`)
    const again = { label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }
    setControls(...(o.right ? [] : [again]), ...setup.after(o.right))
  }
  // 答えの札の長さに合わせて並べる。長い札は次の行に回り、文の途中で折れにくい
  setControls(...setup.options.map((o) => ({ label: o.label, run: () => void choose(o), style: 'fit' })))
}

/** 3. 実行すると、税が2回足される */
function sceneRun(alive: Alive) {
  showFile('請求のメールを作るコード')
  predict(alive, {
    rows: [...firstRows(), { no: '45', src: MAIL_TWICE }],
    known: tracedKnown,
    mail: () => ({}),
    text: MISSION.run,
    options: [
      { label: '2,000円', right: false, why: '45行目で1.1倍しています。しかも data2 はもう税込だったので、2,420円になりました。' },
      { label: '2,200円', right: false, why: '正しい金額は 2,200円ですが、税込の data2 を45行目でもう一度1.1倍したので、2,420円になりました。' },
      { label: '2,420円', right: true, why: 'data2 はもう税込だったので、税が2回足されて、220円多く請求しました。' },
    ],
    after: () => [{ label: '名前を変えてみる', run: () => flow.next() }],
    cause: '45',
  })
}

/** 4. 名前を変えても、機械の動きは変わらない。変わるのは、読む人に見えるもの */
function sceneRename(alive: Alive) {
  showFile('請求のメールを作るコード')
  const rows = named([...firstRows(), { no: '45', src: MAIL_TWICE }])
  const fix = async () => {
    setControls()
    say('')
    rows[3] = { no: '45', src: MAIL_FIXED, cls: 'fixed', mark: { 税込合計: 'renamed' } }
    drawCode(rows)
    const known = betterKnown()
    const m: Mail = {}
    drawKnown(known)
    drawMail(m)
    if (!(await play(rows, known, m, alive))) return
    say('税込合計 をそのまま書いて、2,200円になりました。')
    setControls({ label: '別の1行を読む', run: () => flow.next() })
  }
  predict(alive, {
    rows,
    known: betterKnown,
    mail: () => ({}),
    text: MISSION.rename,
    options: [
      { label: '2,200円に直る', right: false, why: '名前を変えても、計算は1つも変わりません。2,420円のままでした。' },
      { label: '2,420円のまま', right: true, why: '機械にとって、名前はただの目印です。でも45行目を読むと、税込の合計をもう一度1.1倍しているのが、その行だけで分かります。' },
      { label: 'エラーで止まる', right: false, why: '使っている場所を全部同じ名前に変えたので、そのまま動きます。2,420円のままでした。' },
    ],
    after: () => [{ label: '45行目を直す', run: () => void fix() }],
    cause: '45',
  })
}

/** 5. 中身が分かる名前なら、たどらずに、その行だけで間違いに気づける */
function scenePoints(alive: Alive) {
  showFile('請求のメールを作るコード')
  const rows = named([...firstRows(), { no: '45', src: MAIL_FIXED }], false)
  rows.push({ no: '46', src: POINTS_WRONG, cls: 'new' })
  const fix = async () => {
    setControls()
    say('')
    rows[4] = { no: '46', src: POINTS_FIXED, cls: 'fixed' }
    drawCode(rows)
    const known = betterKnown()
    const m: Mail = { points: null }
    drawKnown(known)
    drawMail(m)
    if (!(await play(rows, known, m, alive))) return
    say('税抜合計 の100分の1で、決まりどおり 20 ポイントになりました。')
    setControls({ label: 'ほかの名前も読む', run: () => flow.next() })
  }
  predict(alive, {
    rows,
    known: betterKnown,
    mail: () => ({ points: null }),
    text: MISSION.points,
    options: [
      { label: '決まりどおり', right: false, why: '46行目は税込合計を100で割っています。決まりは税抜なので、20 のはずが 22 になりました。' },
      { label: '決まりと違う', right: true, why: '名前に「税込」とあるので、この行だけで分かります。前の名前なら <code>data2 / 100</code> となり、この行だけでは分かりませんでした。' },
      { label: 'たどらないと分からない', right: false, why: '名前に「税込」とあるので、この行だけで決まりと違うと分かります。実行すると、22 ポイントが付きました。' },
    ],
    after: () => [{ label: '税抜合計 に直す', run: () => void fix() }],
    cause: '46',
  })
}

/** 6. 単位が名前にない名前を探す */
function sceneUnits() {
  showFile('注文を受けるコード')
  mission.innerHTML = MISSION.units
  const rows: Row[] = SETTINGS.map((src, i) => ({ no: String(i + 1), src }))
  drawCode(rows)
  const values = ['2', '1,000', '3', '5']
  const names = ['個数', '税抜価格', '送り直す回数', '待ち時間']
  const known: Known[] = names.map((name, i) => ({ name, what: UNKNOWN, unit: UNKNOWN, value: values[i] }))
  drawKnown(known)
  const READ: Record<string, [string, Cell, string]> = {
    個数: ['商品の数', nameCell('個'), '個数 なら、商品が何個かだと名前から言えます。'],
    税抜価格: ['1個の値段', nameCell('円(税抜)'), '税抜価格 なら、1個の値段が税抜の円だと名前から言えます。'],
    送り直す回数: ['送り直す数', nameCell('回'), '送り直す回数 なら、メールを何回まで送り直すかだと名前から言えます。'],
    待ち時間: ['待つ長さ', MISSING, `5 が5秒なのか、5分なのか、5${term('ms', 'ミリ秒')}なのか、名前からは分かりません。`],
  }
  let misses = 0
  const pick = (name: string, reveal = false) => {
    const [what, unit, why] = READ[name]
    const row = known.find((k) => k.name === name)!
    row.what = nameCell(what)
    row.unit = unit
    drawKnown(known)
    knownRows.querySelector(`tr[data-name="${name}"]`)?.classList.add('picked')
    const right = name === '待ち時間'
    if (!right) misses += 1
    say(`${reveal ? '答えは 待ち時間 でした。' : verdict(right)}${why}`)
    if (right) setControls({ label: '名前を 待ち秒数 に直す', run: fix })
    else choices()
  }
  const fix = () => {
    say('')
    rows[3] = { no: '4', src: WAIT_FIXED, cls: 'fixed', mark: { 待ち秒数: 'renamed' } }
    drawCode(rows)
    known[3] = { name: '待ち秒数', what: nameCell('待つ長さ'), unit: nameCell('秒'), value: '5' }
    drawKnown(known)
    say('待ち秒数 なら、5秒だと名前から分かります。')
    setControls({ label: 'まとめ', run: () => flow.next() })
  }
  const choices = () =>
    setControls(
      ...names.map((n) => ({ label: n, run: () => pick(n), style: 'name' })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => pick('待ち時間', true) }] : []),
    )
  choices()
}

/** 7. 持ち帰る質問 */
function sceneEnding() {
  mission.innerHTML = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneName, sceneTrace, sceneRun, sceneRename, scenePoints, sceneUnits, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    stage.hidden = true
    mail.hidden = true
    mail.replaceChildren()
    code.replaceChildren()
    knownRows.replaceChildren()
    traced.textContent = ''
    ending.hidden = true
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
