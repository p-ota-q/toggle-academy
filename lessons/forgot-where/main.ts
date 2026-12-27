import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { COUNT, NEW, OLD, TARGET, counted, hitsOf, kinds, lensRows, members, update, updated, whereText, type Member, type Where } from './table.ts'

const mission = $('#mission')
const query = $('#query')
const queryTitle = $('#query-title')
const sql = $('#sql')
const wire = $('#wire')
const reply = $('#reply')
const dbView = $('#db')
const mosaic = $('#mosaic')
const kindsView = $('#kinds')
const lens = $('#lens')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const ending = $('#ending')

/** SQL が DB に届くまでの長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 150 : 600)

addTerms({
  sql: {
    title: 'SQL',
    body: '<p>DB に頼みごとをするための言葉です。どの表の、どの行を、どうしたいかを1文で書いて送ります。</p>',
  },
  db: {
    title: 'DB(データベース)',
    body: '<p>データをしまっておき、「この行を見せて」「この行を書きかえて」のような頼みを受ける専用のプログラムです。会員や注文など、アプリのデータの多くは DB にあります。</p><p>アプリの画面からではなく、SQL を直接送って中身を変えることもできます。</p>',
  },
  where: {
    title: 'WHERE',
    body: '<p>SQL の中で「どの行に効かせるか」を決める条件です。<code>WHERE 番号 = 128</code> なら、番号の列が 128 の行です。SELECT、UPDATE、DELETE に付けられます。</p>',
  },
  autocommit: {
    title: '自動コミット',
    body: '<p>1文を送るたびに、その変更をすぐ確定(コミット)する設定です。確定した変更は、取り消しの命令(ROLLBACK)では戻せません。</p><p>多くの DB や道具は、ふつうこの設定で動きます。</p>',
  },
  backup: {
    title: 'バックアップ',
    body: '<p>DB の中身を、毎晩などの決まったときに、別の場所へ写して取っておいたものです。戻すと、写したときの状態になります。写したあとの変更は入っていません。</p>',
  },
  pk: {
    title: '主キー',
    body: '<p>表の中で、1行ごとに必ず違う値が入る列です。会員の番号のように、同じ値の行が2つできないように DB が守ります。</p><p>名前は、ほかの人と同じになることがあるので、主キーには向きません。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の SQL と表が動かない(W37) */
const MISSION = {
  fix: `128番の田中 一郎さんから、名前の字が違うと連絡がありました。正しくは「一朗」です。画面には直す機能がないので、${term('sql')} を ${term('db', 'DB')} に直接送ります。`,
  forgot: `もし最後の ${term('where')} の行を書き忘れたまま送っていたら、何人の名前が変わったでしょうか？`,
  undo: '会員の名前が、全員「田中 一朗」になってしまいました。元の名前に戻せるでしょうか？',
  check: 'AI に「田中 一郎さんの名前を直す SQL」を頼むと、WHERE の付いた UPDATE が返ってきました。送る前に、どうしますか？',
  check2: '直したいのは128番の1人だけです。この UPDATE をどうしますか？',
  ending: 'SQL を書けなくても、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))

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
/** 動いているあいだ、答えのボタンを消さずに押せなくする(並びが動かないように) */
const lock = () => controls.querySelectorAll('button').forEach((b) => (b.disabled = true))
/** 答えの理由や結果を、変わった表のすぐ下に要点だけ出す(W34)。下の操作欄に隠れるときだけ、隠れた分を送る */
const say = (text: string) => {
  closeTerms()
  voice.innerHTML = text
  if (text) revealAbove(voice, panel)
}

/* ---------- 送る SQL ---------- */

type Head = 'update' | 'count' | 'look' | 'rollback'
const HEADS: Record<Head, string[]> = {
  update: ['UPDATE 会員', `SET 名前 = '${NEW}'`],
  count: ['SELECT COUNT(*)', 'FROM 会員'],
  look: ['SELECT 名前', 'FROM 会員'],
  rollback: ['ROLLBACK'],
}
/** 行ごとの意味。送ったあとに、右の「?」で開く(W15)。答える前は、答えが書いてあるので開けない */
const EXPLAIN: Record<string, string> = {
  'UPDATE 会員': '会員の表の中身を書きかえる、という頼みの始まりです。',
  [HEADS.update[1]]: '名前の列を「田中 一朗」にします。どの行を書きかえるかは、この行には書いてありません。',
  'SELECT COUNT(*)': '当たる行の数を数えて返す頼みです。表の中身は変えません。',
  'SELECT 名前': '名前の列を見るだけの頼みです。表の中身は変えません。',
  'FROM 会員': '会員の表から探します。',
  ROLLBACK: 'まだ確定していない変更を、取り消す頼みです。確定したあとの変更は取り消せません。',
  [whereText({ col: '番号', value: TARGET })]: '番号が 128 の行だけに絞ります。番号は、1人に1つです。',
  [whereText({ col: '名前', value: OLD })]: '名前が「田中 一郎」の行に絞ります。同じ名前の行があれば、その全部が当たります。',
  missing: 'WHERE の行がないので、どの行かの条件がありません。DB は、表の全部の行に効かせます。',
}
const BY_NO: Where = { col: '番号', value: TARGET }
const BY_NAME: Where = { col: '名前', value: OLD }

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
/** キーワードを太く、文字の値を色付きにする */
const lineHtml = (text: string) =>
  escape(text)
    .replace(/'([^']*)'/g, `<span class="str">'$1'</span>`)
    .replace(/\b(UPDATE|SET|WHERE|SELECT|COUNT|FROM|ROLLBACK)\b/g, '<b class="kw">$1</b>')

type WhereLine = Where | 'missing'
interface Shown {
  title: string
  head: Head
  where?: WhereLine
  /** 書きかえたばかりの行。光らせる */
  swapped?: ('head' | 'where')[]
}
/** SQL の1文を、いつも3行の場所に出す。行の数が変わっても、下の表が上下しない(W37) */
function showSql(s: Shown) {
  query.hidden = false
  // 返事の線は、SQL と一緒にいつも出しておく。出たり消えたりすると、下の表が上下する(W37)
  wire.hidden = false
  query.classList.remove('sent')
  queryTitle.textContent = s.title
  const head = HEADS[s.head]
  const lines: { key: string; text: string; part: 'head' | 'where' }[] = head.map((t) => ({ key: t, text: t, part: 'head' }))
  if (s.where === 'missing') lines.push({ key: 'missing', text: '', part: 'where' })
  else if (s.where) lines.push({ key: whereText(s.where), text: whereText(s.where), part: 'where' })
  const last = lines.map((l) => l.key !== 'missing').lastIndexOf(true)
  const items = lines.map((l, i) => {
    const li = document.createElement('li')
    li.className = `sql-line${l.part === 'where' ? ' is-where' : ''}${s.swapped?.includes(l.part) ? ' is-swapped' : ''}`
    if (l.key === 'missing') {
      li.classList.add('is-missing')
      li.innerHTML = '<span class="gap"><span class="visually-hidden">WHERE の行がありません</span></span>'
    } else li.innerHTML = `<code class="src">${lineHtml(l.text)}${i === last ? ';' : ''}</code>`
    const d = document.createElement('details')
    d.className = 'explain'
    d.hidden = true
    d.innerHTML = `<summary aria-label="${i + 1}行目の意味">?</summary><p></p>`
    $('p', d).textContent = EXPLAIN[l.key] ?? ''
    li.append(d)
    return li
  })
  // 3行に満たない文(ROLLBACK など)も、同じ高さを取っておく
  while (items.length < 3) {
    const li = document.createElement('li')
    li.className = 'sql-line is-blank'
    li.setAttribute('aria-hidden', 'true')
    items.push(li)
  }
  sql.replaceChildren(...items)
}
const openExplains = () => sql.querySelectorAll<HTMLElement>('.explain').forEach((d) => (d.hidden = false))

/* ---------- DB の中の表 ---------- */

let rows: Member[] = members()
/** 名前ごとの色。同じ名前は同じ色。新しい名前「田中 一朗」だけ、目立つだいだい */
function colorOf(name: string) {
  if (name === NEW) return '#e8590c'
  let h = 0
  for (const c of name) h = (h * 31 + (c.codePointAt(0) ?? 0)) % 100003
  // だいだいと赤に近い色は使わない
  return `hsl(${60 + (h % 270)} ${42 + (h % 17)}% ${56 + ((h >> 3) % 15)}%)`
}
const tiles = Array.from({ length: COUNT }, (_, i) => {
  const t = document.createElement('i')
  if (i + 1 === TARGET) t.className = 'is-target'
  return t
})
mosaic.append(...tiles)

/** 表の中身を、1マス1人の色で描く */
function paint() {
  rows.forEach((m, i) => (tiles[i].style.backgroundColor = colorOf(m.name)))
  const k = kinds(rows)
  kindsView.textContent = `名前は${k}通り`
  mosaic.setAttribute('aria-label', k === 1 ? `会員${COUNT}人の名前。全員が${rows[0].name}` : `会員${COUNT}人の名前。違う名前が${k}通り`)
}
const markHits = (hits: number[]) => tiles.forEach((t, i) => t.classList.toggle('is-hit', hits.includes(i + 1)))

interface LensMarks {
  hits?: number[]
  changed?: number[]
}
/** 表の一部を、3行だけ大きく見せる */
function showLens(nos: number[], marks: LensMarks = {}) {
  const tr = nos.map((no) => {
    const m = rows[no - 1]
    const changed = marks.changed?.includes(no)
    const wrong = changed && no !== TARGET
    const cls = [no === TARGET ? 'is-target' : '', marks.hits?.includes(no) ? 'is-hit' : '', changed ? 'is-changed' : '', wrong ? 'is-wrong' : ''].join(' ')
    const tag = no === TARGET ? '<span class="tag">直したい人</span>' : wrong ? '<span class="tag bad">別の人</span>' : ''
    return `<tr class="${cls.trim()}"><td>${no}</td><td class="name">${escape(m.name)}</td><td>${m.pref}</td><td>${tag}</td></tr>`
  })
  lens.innerHTML =
    '<p class="lens-title">表の一部</p>' +
    '<table class="grid"><colgroup><col style="width:15%"><col style="width:35%"><col style="width:27%"><col style="width:23%"></colgroup>' +
    '<thead><tr><th scope="col">番号</th><th scope="col">名前</th><th scope="col">都道府県</th><th scope="col"><span class="visually-hidden">印</span></th></tr></thead>' +
    `<tbody>${tr.join('')}</tbody></table>`
}

/** 昨夜のバックアップ。上書きされる前の名前が、別の場所に写してある。今日入会した2人は、まだいない */
function showBackup() {
  const before = members()
  const mini = document.createElement('div')
  mini.className = 'mosaic mini'
  mini.setAttribute('role', 'img')
  mini.setAttribute('aria-label', `昨夜のバックアップ。会員${COUNT - 2}人の、元の名前`)
  mini.append(
    ...before.map((m, i) => {
      const t = document.createElement('i')
      if (i >= COUNT - 2) t.className = 'is-empty'
      else t.style.backgroundColor = colorOf(m.name)
      return t
    }),
  )
  const title = document.createElement('p')
  title.className = 'lens-title'
  title.innerHTML = `昨夜の${term('backup')}`
  const note = document.createElement('p')
  note.className = 'legend'
  note.textContent = '空いた2マスは、今日入会した2人です'
  lens.replaceChildren(title, mini, note)
  lens.classList.add('is-backup')
}

/** 場面の始めの表 */
function showDb(start: Member[]) {
  rows = start
  dbView.hidden = false
  mosaic.classList.remove('is-read')
  lens.classList.remove('is-backup')
  markHits([])
  paint()
  showLens(lensRows([]))
}

/* ---------- 送る ---------- */

/** SQL を DB へ送る。届くまで待ち、場面を離れたら false */
async function transmit(alive: Alive) {
  wire.hidden = false
  reply.textContent = ''
  // 背の低い画面では、表のマスが下の操作欄の裏に隠れる。書きかわるところが見えるまで、隠れた分だけ送る(W26)
  revealAbove(mosaic, panel)
  wire.classList.remove('going')
  void wire.offsetWidth
  wire.classList.add('going')
  query.classList.add('sent')
  const ok = await sleep(beat(), alive)
  wire.classList.remove('going')
  return ok
}
const answer = (text: string) => {
  wire.hidden = false
  reply.textContent = text
}

/** UPDATE を送って、表を書きかえる。確かめる画面は出ず、一瞬で終わる */
async function sendUpdate(where: Where, alive: Alive) {
  if (!(await transmit(alive))) return null
  const out = update(rows, where, NEW)
  rows = out.rows
  markHits([])
  paint()
  showLens(lensRows(out.changed), { changed: out.changed })
  answer(updated(out.changed.length))
  return out.changed
}
/** 同じ WHERE で、当たる行を数える。表は変わらない */
async function sendCount(where: Where, alive: Alive) {
  if (!(await transmit(alive))) return null
  const hits = hitsOf(rows, where)
  markHits(hits)
  showLens(lensRows(hits), { hits })
  answer(counted(hits.length))
  return hits
}

/* ---------- 場面 ---------- */

/** 1. WHERE で1行に絞った UPDATE を送る */
function sceneFix(alive: Alive) {
  mission.innerHTML = MISSION.fix
  showDb(members())
  showSql({ title: '送る SQL', head: 'update', where: BY_NO })
  setControls({
    label: 'この SQL を送る',
    run: async () => {
      lock()
      if (!(await sendUpdate(BY_NO, alive))) return
      openExplains()
      say('WHERE に合う128番の1行だけが、田中 一朗に書きかわりました。')
      setControls({ label: 'WHERE を書き忘れたら？', run: () => flow.next() })
    },
  })
}

interface Option {
  label: string
  right: boolean
  why: string
}
/** 2. WHERE を書き忘れた UPDATE。何人が変わるかを選んでから、本当に送って確かめる */
function sceneForgot(alive: Alive) {
  mission.innerHTML = MISSION.forgot
  showDb(members())
  showSql({ title: '送る SQL', head: 'update', where: 'missing' })
  const options: Option[] = [
    { label: '直したい1人だけ', right: false, why: 'どの行かを書いていないので、DB は表の全部の行を書きかえました。確かめる画面も出ません。' },
    { label: 'エラーで止まる', right: false, why: '書き方としては正しいので、エラーになりません。DB は表の全部の行を書きかえました。' },
    { label: '会員の全員', right: true, why: 'どの行かを書いていないので、DB は表の全部の行に効かせました。確かめる画面も出ず、一瞬で終わりました。' },
  ]
  const choose = async (o: Option) => {
    say('')
    lock()
    if (!(await sendUpdate(null, alive))) return
    openExplains()
    say(`${verdict(o.right)}${o.why}`)
    const go = { label: '元に戻せる？', run: () => flow.next() }
    if (o.right) setControls(go)
    else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go)
  }
  setControls(...options.map((o) => ({ label: o.label, style: 'opt', run: () => void choose(o) })))
}

/** 3. 書きかえたあとで、元に戻せるか */
function sceneUndo(alive: Alive) {
  mission.textContent = MISSION.undo
  showDb(update(members(), null, NEW).rows)
  showLens(lensRows([]), { changed: rows.map((m) => m.no) })
  showSql({ title: '送った SQL', head: 'update', where: 'missing' })
  query.classList.add('sent')
  answer(updated(COUNT))
  const retry = { label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }
  const reveal = { label: '答えを見る', style: 'quiet', run: () => right(true) }
  const choices = () =>
    setControls(
      { label: '命令で取り消す', style: 'opt', run: () => void rollback() },
      { label: '表の中から元の名前を探す', style: 'opt', run: () => void look() },
      { label: 'この表だけでは戻せない', style: 'opt', run: () => right(false) },
    )
  choices()

  async function rollback() {
    say('')
    lock()
    showSql({ title: '送る SQL', head: 'rollback' })
    if (!(await transmit(alive))) return
    answer('取り消せる変更はありません')
    openExplains()
    say(`${verdict(false)}この DB は1文ごとにすぐ確定する設定(${term('autocommit')})なので、UPDATE はもう確定していました。`)
    setControls(retry, reveal)
  }
  async function look() {
    say('')
    lock()
    showSql({ title: '送る SQL', head: 'look' })
    if (!(await transmit(alive))) return
    mosaic.classList.add('is-read')
    showLens(lensRows([]), { hits: rows.map((m) => m.no), changed: rows.map((m) => m.no) })
    answer(`${COUNT}行を返しました(0.01秒)`)
    openExplains()
    say(`${verdict(false)}どの行も「田中 一朗」です。上書きした元の名前は、表のどこにも残っていません。`)
    setControls(retry, reveal)
  }
  function right(revealed: boolean) {
    say('')
    showBackup()
    say(`${revealed ? '答えは「この表だけでは戻せない」です。' : verdict(true)}上書きした名前は表に残りません。戻すには、別に取っておいた写しが要ります。`)
    setControls({ label: '防ぐには？', run: () => flow.next() })
  }
}

/** 4. AI が書いた UPDATE。送る前に、同じ WHERE で数える */
function sceneCheck(alive: Alive) {
  const start = () => {
    showDb(members())
    reply.textContent = ''
  }
  start()
  mission.textContent = MISSION.check
  showSql({ title: 'AI が書いた SQL', head: 'update', where: BY_NAME })
  const firstChoices = () =>
    setControls(
      { label: 'WHERE があるので、このまま送る', style: 'opt', run: () => void sendAsIs(false) },
      { label: '同じ WHERE で数える', style: 'opt', run: () => void countFirst(false) },
    )
  firstChoices()

  /** 名前で絞った UPDATE を、そのまま送る。別の田中 一郎さんまで書きかわる */
  async function sendAsIs(afterCount: boolean) {
    say('')
    lock()
    showSql({ title: '送る SQL', head: 'update', where: BY_NAME, swapped: afterCount ? ['head'] : [] })
    if (!(await sendUpdate(BY_NAME, alive))) return
    openExplains()
    say(
      afterCount
        ? `${verdict(false)}数えたとおり3行が書きかわり、別の田中 一郎さん2人の名前まで変わりました。`
        : `${verdict(false)}北海道と宮城県の、別の田中 一郎さんの名前まで変わりました。`,
    )
    setControls(
      { label: 'もう一度選ぶ', style: 'quiet', run: () => (afterCount ? void countFirst(false, true) : flow.go(flow.index)) },
      { label: '答えを見る', style: 'quiet', run: () => (afterCount ? void countFirst(false, true, true) : void countFirst(true)) },
    )
  }

  /** 頭だけを SELECT COUNT(*) に変えて、WHERE はそのまま送る */
  async function countFirst(revealed: boolean, instant = false, thenFix = false) {
    say('')
    lock()
    if (instant || revealed) start()
    showSql({ title: '数える SQL', head: 'count', where: BY_NAME, swapped: instant ? [] : ['head'] })
    if (instant) {
      const hits = hitsOf(rows, BY_NAME)
      markHits(hits)
      showLens(lensRows(hits), { hits })
      answer(counted(hits.length))
    } else if (!(await sendCount(BY_NAME, alive))) return
    openExplains()
    mission.textContent = MISSION.check2
    if (thenFix) return void fixWhere(true)
    if (!instant)
      say(`${revealed ? '答えは「同じ WHERE で数える」です。' : verdict(true)}書きかえる前に同じ WHERE で数えると、何行が変わるかが分かります。`)
    setControls(
      { label: 'このまま UPDATE を送る', style: 'opt', run: () => void sendAsIs(true) },
      { label: 'WHERE を番号に書き直す', style: 'opt', run: () => void fixWhere(false) },
    )
  }

  /** WHERE を、1人に1つの番号に書き直して、数え直す */
  async function fixWhere(revealed: boolean) {
    say('')
    lock()
    markHits([])
    showSql({ title: '数える SQL', head: 'count', where: BY_NO, swapped: ['where'] })
    if (!(await sendCount(BY_NO, alive))) return
    openExplains()
    say(`${revealed ? '答えは「WHERE を番号に書き直す」です。' : verdict(true)}番号は${term('pk')}で1人に1つなので、当たるのは128番の1行だけです。`)
    setControls({ label: 'この WHERE で UPDATE を送る', run: () => void sendFixed() })
  }

  async function sendFixed() {
    say('')
    lock()
    showSql({ title: '送る SQL', head: 'update', where: BY_NO, swapped: ['head'] })
    if (!(await sendUpdate(BY_NO, alive))) return
    openExplains()
    say('数えた1行と同じ、128番の1行だけが書きかわりました。')
    setControls({ label: 'まとめ', run: () => flow.next() })
  }
}

/** 5. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneFix, sceneForgot, sceneUndo, sceneCheck, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    query.hidden = true
    query.classList.remove('sent')
    sql.replaceChildren()
    wire.hidden = true
    wire.classList.remove('going')
    reply.textContent = ''
    dbView.hidden = true
    mosaic.classList.remove('is-read')
    lens.classList.remove('is-backup')
    lens.replaceChildren()
    markHits([])
    ending.hidden = true
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
