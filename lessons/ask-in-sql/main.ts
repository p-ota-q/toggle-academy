import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { ADD, ASK, BASE, CHANGE, JUDGE, READ, REMOVE, clauses, copyDb, run, thinkOrder, type Db, type Outcome, type Role, type Stmt, type Table, type Value } from './sql.ts'

const mission = $('#mission')
const query = $('#query')
const sql = $('#sql')
const dbView = $('#db')
const tabs = $('#tabs')
const sheet = $('#sheet')
const reply = $('#reply')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const ending = $('#ending')

/** 1コマを見せる長さ。動きを減らしているときは、短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 160 : 550)
/** DB が1行ずつ条件を確かめていく長さ */
const scanBeat = () => (calm ? 90 : 280)

addTerms({
  db: {
    title: 'DB(データベース)',
    body: '<p>データをしまっておき、「この行を見せて」「この行を足して」のような頼みを受ける専用のプログラムです。会員や注文など、アプリのデータの多くは DB にあります。</p>',
  },
  sql: {
    title: 'SQL',
    body: '<p>DB に頼みごとをするための言葉です。どの表の、どの行の、どの列がほしいか(または、どう変えたいか)を1文で書きます。</p><p>どう探すかの手順は書きません。手順は DB が決めます。</p>',
  },
  table: {
    title: '表(テーブル)',
    body: '<p>DB の中で、データを行と列の形でしまっておく単位です。会員の表、注文の表のように、しまうものごとに分けます。</p><p>このように表の形でしまう DB を、リレーショナルデータベースといいます。</p>',
  },
  copy: {
    title: '写し',
    body: '<p>SELECT で返ってくるのは、DB の中の値を写したものです。アプリの画面でこの写しを書きかえても、DB の中は変わりません。</p>',
  },
  query: {
    title: 'クエリ',
    body: '<p>DB への1回の頼みごとです。もとは「問い合わせ」という意味で、SELECT を指すことが多いですが、UPDATE などの頼みもまとめてクエリと呼ぶことがよくあります。</p>',
  },
  rowcol: {
    title: '行と列',
    body: '<p>表の横1本が行で、会員1人のような1件のデータです。縦1本が列で、名前や都道府県のような項目です。</p><p>SQL では、どの行かを WHERE で、どの列かを SELECT や SET のあとに書きます。</p>',
  },
  dml: {
    title: '見る、足す、変える、消す',
    body: '<p>SQL では、SELECT(見る)、INSERT(足す)、UPDATE(変える)、DELETE(消す)と書きます。どれも最初の1語で分かります。</p><p>SELECT のほかの3つは、送ったとたんに DB の中のデータが変わります。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の SQL と表が動かない(W37) */
const MISSION = {
  ask: `「<span class="k-table">会員の表から</span>、<span class="k-rows">東京都の人の</span><span class="k-cols">名前だけ</span>」がほしいとします。${term('db', 'DB')} への頼みは、${term('sql')} という言葉で書いて送ります。`,
  read: `今度は日本語の訳なしで、この${term('query', 'クエリ')}を読んでみます。送ると、何が返ってくるでしょうか？`,
  change: `SQL の基本は、${term('dml', '見る、足す、変える、消す')}の4つです。変える頼みの UPDATE を送ると、DB の中はどうなるでしょうか？`,
  add: `足すときは INSERT です。送って、会員の${term('table', '表')}がどう変わるかを見てください。`,
  remove: `消すときは DELETE です。この SQL を送ると、表の${term('rowcol', '行')}はどうなるでしょうか？`,
  judge: 'アプリがこの SQL を送ろうとしています。見るだけですか、変えますか。どの表のどの行に効きますか？',
  ending: 'SQL を書けなくても、これは聞けます。',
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
const lockControls = (on: boolean) => controls.querySelectorAll('button').forEach((b) => (b.disabled = on))

/** 答えの理由や結果を、変わった表や返ってきた結果のすぐ下に、要点だけ出す(W34) */
const say = (text: string) => {
  closeTerms()
  voice.innerHTML = text
  // 理由の文が下の操作欄の裏に隠れるときだけ、隠れた分を送る。ボタンが変わったあとで測る(W34、W26)
  if (text) revealAbove(voice, panel)
}

/* ---------- SQL の1文 ---------- */

const ROLE_NAME: Record<Role, string> = { table: '表', rows: '行', cols: '列', values: '足す行' }
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function renderSql(s: Stmt) {
  query.hidden = false
  const list = clauses(s)
  sql.innerHTML = list
    .map(
      (c, i) =>
        `<li class="clause" data-role="${c.role}"><code class="src"><b class="kw">${c.keyword}</b> ${escape(c.rest)}${i === list.length - 1 ? ';' : ''}</code>` +
        `<span class="role">${ROLE_NAME[c.role]}</span>` +
        `<details class="explain" hidden><summary aria-label="${c.keyword} の意味">?</summary><p>${c.explain}</p></details></li>`,
    )
    .join('')
}
const clauseOf = (role: Role) => sql.querySelector<HTMLElement>(`.clause[data-role="${role}"]`)
/** 送ったあとに、かたまりごとの「?」を開けるようにする(W15)。答える前は、答えが書いてあるので開けない */
const openExplains = () => sql.querySelectorAll<HTMLElement>('.explain').forEach((d) => (d.hidden = false))

/* ---------- DB の中の表 ---------- */

let db: Db = copyDb(BASE)

function renderTabs(active: string) {
  tabs.innerHTML = Object.keys(db)
    .map((name) => `<span class="tab${name === active ? ' on' : ''}" data-table="${name}">${name}の表</span>`)
    .join('')
}
const cellHtml = (v: Value) => escape(String(v))
function renderTable(t: Table) {
  const widths: Record<string, string> = { 番号: '15%', 名前: '24%', 都道府県: '31%', ポイント: '30%', 会員番号: '35%', 商品: '50%' }
  sheet.innerHTML =
    `<table class="grid" aria-label="${t.name}の表"><colgroup>${t.cols.map((c) => `<col style="width:${widths[c] ?? 'auto'}">`).join('')}</colgroup>` +
    `<thead><tr>${t.cols.map((c) => `<th scope="col" data-col="${c}">${c}</th>`).join('')}</tr></thead>` +
    `<tbody>${t.rows.map((r) => rowHtml(t, r.key, r.cells)).join('')}</tbody></table>`
}
const rowHtml = (t: Table, key: number, cells: Value[]) =>
  `<tr data-key="${key}">${cells.map((v, i) => `<td data-col="${t.cols[i]}">${cellHtml(v)}</td>`).join('')}</tr>`

function showDb(table = '会員') {
  db = copyDb(BASE)
  dbView.hidden = false
  sheet.className = 'sheet'
  renderTabs(table)
  renderTable(db[table])
}
const rowEl = (key: number) => sheet.querySelector<HTMLElement>(`tr[data-key="${key}"]`)
const cellsOf = (col: string) => [...sheet.querySelectorAll<HTMLElement>(`[data-col="${col}"]`)]

/* ---------- 返ってきたもの ---------- */

function showReply(out: Outcome) {
  reply.hidden = false
  if (out.result) {
    const { cols, rows } = out.result
    reply.className = 'reply copy'
    reply.innerHTML =
      `<p class="reply-title">返ってきた${term('copy', '写し')}<span class="count">${out.reply}</span></p>` +
      `<table class="grid small" aria-label="返ってきた結果"><thead><tr>${cols.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead>` +
      `<tbody>${rows.map((r) => `<tr>${r.map((v) => `<td>${cellHtml(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  } else {
    reply.className = 'reply note'
    reply.innerHTML = `<p class="reply-title">DB からの返事</p><p class="count big">${out.reply}</p>`
  }
}

/* ---------- 送って、DB が考える順に光らせる ---------- */

/** SQL を送る。DB が、表を決めて、行を確かめて、列を選び、結果を返すか本物を書きかえるまでを見せる。場面を離れたら null */
async function send(s: Stmt, alive: Alive): Promise<Outcome | null> {
  const out = run(db, s)
  const t = db[s.table]
  // 背の低い画面では、表が下の操作欄の裏に隠れる。光る表が見えるところまで、隠れた分だけ送る(W26)
  revealAbove(dbView, panel)
  const light = (role: Role) => {
    sql.querySelectorAll('.clause').forEach((c) => c.classList.remove('now'))
    const c = clauseOf(role)
    c?.classList.add('now', 'lit')
  }
  for (const role of thinkOrder(s)) {
    light(role)
    if (role === 'table') {
      // どの表か。FROM や UPDATE のあとの名前の表を開く
      if (tabs.querySelector('.tab.on')?.getAttribute('data-table') !== s.table) {
        renderTabs(s.table)
        renderTable(t)
      }
      tabs.querySelector('.tab.on')?.classList.add('picked')
      sheet.classList.add('picked')
      if (!(await sleep(beat(), alive))) return null
    } else if (role === 'rows' && 'where' in s && s.where) {
      // どの行か。DB が1行ずつ、条件の列を確かめる
      const col = s.where.col
      cellsOf(col).find((c) => c.tagName === 'TH')?.classList.add('cond')
      for (const r of t.rows) {
        const tr = rowEl(r.key)
        const cell = tr?.querySelector<HTMLElement>(`[data-col="${col}"]`)
        cell?.classList.add('checking')
        if (!(await sleep(scanBeat(), alive))) return null
        cell?.classList.remove('checking')
        tr?.classList.add(out.hits.includes(r.key) ? 'hit' : 'miss')
      }
      if (!(await sleep(beat() / 2, alive))) return null
    } else if (role === 'cols') {
      // どの列か
      for (const c of out.cols) cellsOf(c).forEach((e) => e.classList.add('col'))
      if (!(await sleep(beat(), alive))) return null
    } else if (role === 'values') {
      // 足す行。表の最後に、新しい行ができる
      const added = out.added
      if (added) {
        sheet.querySelector('tbody')?.insertAdjacentHTML('beforeend', rowHtml(t, added.key, added.cells))
        rowEl(added.key)?.classList.add('added')
      }
      if (!(await sleep(beat(), alive))) return null
    }
  }
  sql.querySelectorAll('.clause').forEach((c) => c.classList.remove('now'))
  // 書きかえる。DB の中の本物が、その場で変わる
  for (const w of out.written) {
    const cell = rowEl(w.key)?.querySelector<HTMLElement>(`[data-col="${w.col}"]`)
    if (cell) {
      cell.innerHTML = `<s class="old"><span class="visually-hidden">前は </span>${cellHtml(w.old)}</s> <b class="new">${cellHtml(w.value)}</b>`
      cell.classList.add('written')
    }
  }
  // 消す。行まるごとが、DB の中から消える
  if (out.removed.length) {
    for (const key of out.removed) rowEl(key)?.classList.add('gone')
    if (!(await sleep(beat(), alive))) return null
    // 消した行は、もう DB にない。どこにあったかだけを、中身のない印で残す
    for (const key of out.removed) {
      const tr = rowEl(key)
      if (!tr) continue
      tr.className = 'removed'
      tr.innerHTML = `<td colspan="${t.cols.length}">消した行</td>`
    }
  }
  db = out.db
  showReply(out)
  openExplains()
  return out
}

/** まだ送っていない、場面の始めの形 */
function setup(s: Stmt, table = s.table === '注文' ? '会員' : s.table) {
  renderSql(s)
  showDb(table)
}

/* ---------- 場面 ---------- */

/** 1. 日本語の頼みと、同じことを書いた SQL。送ると、DB が探して写しを返す */
function sceneAsk(alive: Alive) {
  mission.innerHTML = MISSION.ask
  setup(ASK)
  setControls({
    label: 'この SQL を DB に送る',
    run: async () => {
      lockControls(true)
      if (!(await send(ASK, alive))) return
      setControls({ label: '日本語なしで読む', run: () => flow.next() })
      say('どの表のどの行のどの列かを書いただけで、探し方は書いていません。探すのは DB で、結果の写しだけが返ってきました。')
    },
  })
}

interface Option {
  label: string
  right: boolean
  /** 送った結果を見たあとに読む理由 */
  why: string
}
/** 送る前に、どうなるかを選んでから、本当に送って確かめる */
function predict(alive: Alive, set: { stmt: Stmt; text: string; options: Option[]; next: string }) {
  mission.innerHTML = set.text
  setup(set.stmt)
  const choose = async (o: Option, button: HTMLButtonElement) => {
    say('')
    lockControls(true)
    button.classList.add('chosen')
    if (!(await send(set.stmt, alive))) return
    const go = { label: set.next, run: () => flow.next() }
    // 外したときは、同じ場面で選び直せる。答えは、いま送った結果そのもの
    if (o.right) setControls(go)
    else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go)
    say(`${verdict(o.right)}${o.why}`)
  }
  const buttons = setControls(...set.options.map((o, i) => ({ label: o.label, style: 'answer', run: () => void choose(o, buttons[i]) })))
}

/** 4. 足す。送ると、表に1行増える */
function sceneAdd(alive: Alive) {
  mission.innerHTML = MISSION.add
  setup(ADD)
  setControls({
    label: 'この INSERT を送る',
    run: async () => {
      lockControls(true)
      if (!(await send(ADD, alive))) return
      setControls({ label: '消す SQL へ', run: () => flow.next() })
      say('表の最後に1行増えました。INSERT も UPDATE も DELETE も、送ったとたんに DB の中の本物が変わります。')
    },
  })
}

/** 7. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes(
  [
    sceneAsk,
    (alive) =>
      predict(alive, {
        stmt: READ,
        text: MISSION.read,
        next: '変える SQL へ',
        options: [
          { label: '大阪府の人の行まるごと', right: false, why: '返ってくるのは、SELECT のあとに並べた名前とポイントの列だけです。行まるごとなら SELECT * と書きます。' },
          { label: '大阪府の人の名前とポイント', right: true, why: 'WHERE に合う大阪府の2行から、SELECT のあとに並べた2つの列だけが返ってきました。' },
          { label: '全員の名前とポイント', right: false, why: 'WHERE で大阪府の行に絞っているので、返ってきたのは2人分だけです。' },
        ],
      }),
    (alive) =>
      predict(alive, {
        stmt: CHANGE,
        text: MISSION.change,
        next: '足す SQL へ',
        options: [
          { label: '大阪府の人のポイントを見るだけ', right: false, why: 'UPDATE は変える頼みです。大阪府の2人のポイントが、DB の中で 0 に書きかわりました。' },
          { label: '全員のポイントが 0 になる', right: false, why: 'WHERE で大阪府の行に絞っているので、ほかの3人はそのままです。' },
          { label: '大阪府の人のポイントが 0 になる', right: true, why: '送ったとたんに、DB の中の本物が書きかわりました。返ってきたのは、書きかえた行の数だけです。' },
        ],
      }),
    sceneAdd,
    (alive) =>
      predict(alive, {
        stmt: REMOVE,
        text: MISSION.remove,
        next: '最後の1文を読む',
        options: [
          { label: '2番の人の名前だけが消える', right: false, why: 'DELETE は列を選べず、行をまるごと消します。名前だけを空にするなら UPDATE です。' },
          { label: '2番の人の行が消える', right: true, why: 'WHERE に合う行をまるごと消しました。消した行は、もう DB の中にありません。' },
          { label: '2番の人を見るだけ', right: false, why: 'DELETE は消す頼みです。2番の石田さんの行が、DB の中から消えました。' },
        ],
      }),
    (alive) =>
      predict(alive, {
        stmt: JUDGE,
        text: MISSION.judge,
        next: 'まとめ',
        options: [
          { label: '会員の表から3番の人を消す', right: false, why: 'FROM のあとは注文の表です。会員の上野さんはそのままで、上野さんの注文が2行消えました。' },
          { label: '会員3の注文を見るだけ', right: false, why: '最初の1語が DELETE なので、見るだけではありません。注文の表から2行消えました。' },
          { label: '注文の表から、会員3の注文を消す', right: true, why: 'FROM のあとが注文なので、会員の表には触りません。WHERE に合う2行だけが消えました。' },
        ],
      }),
    sceneEnding,
  ],
  {
    onEnter: () => {
      closeTerms()
      voice.textContent = ''
      setControls()
      query.hidden = true
      sql.replaceChildren()
      dbView.hidden = true
      sheet.replaceChildren()
      tabs.replaceChildren()
      reply.hidden = true
      reply.replaceChildren()
      ending.hidden = true
      scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    },
  },
)

flow.go(0)
