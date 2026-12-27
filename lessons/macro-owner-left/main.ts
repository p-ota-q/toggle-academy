import { $, calm, revealAbove, steadyText, wait } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { DAYS_LEFT, MOVED, PEOPLE, TAX_MONTH, beforeMacro, monthAt, savedBy, type Can, type Measure, type Month, type Route, type Who } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const office = $('#office')
const when = $('#when')
const log = $('#log')
const months = $('#months')
const stage = $('#stage')
const who = $<HTMLTableElement>('#who')
const fill = $('#fill')
const deadline = $('#deadline')
const days = $('#days')
const ending = $('#ending')

addTerms({
  macro: {
    title: 'マクロ',
    body: '<p>Excel などで、いつもの操作をまとめて自動で行わせる仕組みです。中身は VBA というプログラムの言葉で書かれています。シートにボタンを置いておくと、押すだけで動きます。</p><p>押す人は、中で何が行われているかを見なくても使えます。</p>',
  },
  handover: {
    title: '引き継ぎ',
    body: '<p>担当が変わるときに、仕事のやり方や注意することを次の人に伝えることです。使い方だけを伝えると、止まったときの直し方は伝わりません。</p>',
  },
  transfer: {
    title: '異動',
    body: '<p>同じ会社の中で、別の部署や別の仕事に移ることです。会社にはいるので連絡はできますが、異動した人には新しい仕事があります。</p>',
  },
  closing: {
    title: '締め日',
    body: '<p>請求書を取引先に送る期限の日です。遅れると、入金も遅れます。</p>',
  },
  hardcode: {
    title: 'コードの中に直接書く',
    body: '<p>変わることのある値(税率など)を、表のマスや設定の場所ではなく、プログラムの文の中に数字のまま書くことです。「ハードコード」とも呼びます。</p><p>変えるには、コードを読んで、その数字を全部探して直す必要があります。</p>',
  },
  vba: {
    title: 'VBA',
    body: '<p>Excel などに入っている、マクロを書くためのプログラムの言葉です(Visual Basic for Applications)。読んで直すには、プログラムの知識が少し要ります。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる(W37) */
const MISSION = {
  made: `Aさんが、毎月の請求書を作る${term('macro')}を書きました。BさんとCさんが手で3日かけていた仕事です。ボタンを押してみましょう。`,
  years: `マクロは毎月使われます。2年のあいだにチームで何が変わり、異動のときに何が${term('handover', '引き継がれる')}かを見てみましょう。`,
  stuck: `Aさんが${term('transfer')}した翌月、税率が 8% から 10% に変わりました。${term('closing')}まであと5日です。作る道を1つずつ試してください。`,
  back: 'マクロができた日に戻ります。Aさんがこの日に30分だけ使えるなら、何をしておけば、あの月に直せたでしょうか？',
  ending: '表計算で仕事をしていても、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))

/** 絵の上の、その月に起きたこと。どの月の文でも高さが変わらないように、全部を先に渡す(W37) */
const EVENTS = [...new Set((['none', 'note', 'more', 'backup', 'password'] as Measure[]).flatMap((s) => Array.from({ length: TAX_MONTH + 1 }, (_, m) => monthAt(m, s).event)))]
steadyText(log, EVENTS)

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
/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34)。下の操作欄に隠れたら、隠れた分だけ送る */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}
/** 待ったあと、その場面がまだ表示中なら true。動きを減らしているときは、待ち時間を短くする(W31) */
const pause = async (ms: number, alive: Alive) => {
  await wait(ms)
  return alive()
}

/* ---------- チームの表(だれが何をできるか) ---------- */

const ROWS: { key: 'push' | 'hand' | 'fix'; label: string }[] = [
  { key: 'push', label: 'ボタンを押せる' },
  { key: 'hand', label: '手で作れる' },
  { key: 'fix', label: '直せる' },
]
const CAN_TEXT: Record<Can, string> = { yes: 'できる', fading: 'うろ覚え', no: 'できない' }
const HERE_TEXT = { here: '', left: '退職', moved: '異動', notyet: '' } as const
/** 読み上げのための、いない人の札 */
const AWAY_TEXT = { here: '', left: '退職しました', moved: '異動しました', notyet: 'まだいません' } as const

who.tHead!.rows[0].innerHTML =
  '<td></td>' + PEOPLE.map((w) => `<th scope="col" data-col="${w}"><span class="face">${w}</span><small class="here"></small><span class="visually-hidden">さん</span></th>`).join('')
who.tBodies[0].innerHTML = ROWS.map(
  (r) => `<tr data-row="${r.key}"><th scope="row">${r.label}</th>${PEOPLE.map((w) => `<td data-col="${w}"><i></i><span class="visually-hidden"></span></td>`).join('')}</tr>`,
).join('')

let shown: Month | null = null
type Lit = { row?: 'push' | 'hand' | 'fix'; col?: Who }
function drawTeam(m: Month, lit: Lit = {}) {
  for (const w of PEOPLE) {
    const p = m.people[w]
    const head = $<HTMLElement>(`thead [data-col="${w}"]`, who)
    head.className = `${p.here}${lit.col === w ? ' lit' : ''}`
    $('.here', head).textContent = HERE_TEXT[p.here]
    for (const r of ROWS) {
      const cell = $<HTMLElement>(`tr[data-row="${r.key}"] [data-col="${w}"]`, who)
      const can = p.here === 'here' ? p[r.key] : 'no'
      // 変わったところだけ、色で知らせる
      const changed = shown !== null && (shown.people[w][r.key] !== p[r.key] || shown.people[w].here !== p.here)
      cell.className = `${can} ${p.here}${changed ? ' changed' : ''}${lit.col === w ? ' lit' : ''}`
      $('.visually-hidden', cell).textContent = p.here === 'here' ? CAN_TEXT[can] : AWAY_TEXT[p.here]
    }
  }
  who.querySelectorAll('tbody tr').forEach((tr) => tr.classList.toggle('lit', tr.getAttribute('data-row') === lit.row))
  shown = m
}

/* ---------- 時間と、止まったときの手作業 ---------- */

months.innerHTML = Array.from({ length: TAX_MONTH + 1 }, (_, m) => `<li class="${m === TAX_MONTH ? 'tax' : m === MOVED ? 'moved' : ''}"></li>`).join('')
const MAX_DAYS = 15
const whenText = (m: number) => (m === 0 ? 'マクロができた日' : m === TAX_MONTH ? '異動の翌月' : `${m}か月目`)

/** 月を描く。絵の位置は変えず、文字と色と棒の長さだけを変える */
function drawMonth(m: Month, lit: Lit = {}, showDeadline = false) {
  when.textContent = whenText(m.month)
  months.querySelectorAll('li').forEach((li, i) => li.classList.toggle('on', i <= m.month))
  if (m.event || m.month === 0) log.textContent = m.event
  drawTeam(m, lit)
  fill.style.width = `${(Math.min(m.handDays, MAX_DAYS) / MAX_DAYS) * 100}%`
  fill.classList.toggle('over', showDeadline && m.handDays > DAYS_LEFT)
  deadline.hidden = !showDeadline
  deadline.style.left = `${(DAYS_LEFT / MAX_DAYS) * 100}%`
  days.innerHTML = showDeadline ? `${m.handDays}日<small>締め日まで${DAYS_LEFT}日</small>` : `${m.handDays}日`
}

/* ---------- 絵の上の窓(表計算の画面、マクロの中、手順、返事 など) ---------- */

interface Sheet {
  invoices: number
  /** できた請求書の数。まだ押していなければ null */
  done: number | null
  minutes: number | null
  /** ボタンが、今の操作で動くものとして光るか */
  lit?: boolean
  /** 古い税率のまま作ってしまった */
  oldRate?: boolean
  /** 作った日にしておいたこと。窓の上に札を付ける */
  measure?: Measure
}
const TAG: Partial<Record<Measure, string>> = {
  note: '<span class="tag note">メモあり</span>',
  backup: '<span class="tag">毎日バックアップ</span>',
  password: '<span class="tag lock">パスワード付き</span>',
  more: '<span class="tag">見積書と入金の確認も</span>',
}
function sheet(s: Sheet) {
  stage.className = 'stage'
  stage.innerHTML = `<div class="win">
    <p class="win-title"><i class="grid-icon"></i>請求書.xlsm${s.measure ? (TAG[s.measure] ?? '') : ''}</p>
    <div class="win-body">
      <span class="macro-btn${s.lit ? ' lit' : ''}${s.done !== null ? ' ran' : ''}">▶ 請求書を作る</span>
      <dl class="out">
        <div><dt>今月の請求書</dt><dd>${s.invoices}通</dd></div>
        <div><dt>できた請求書</dt><dd class="count">${s.done === null ? '—' : `${s.done}通`}</dd></div>
        <div><dt>マクロで</dt><dd>${s.minutes === null ? '—' : `${s.minutes}分`}</dd></div>
      </dl>
      ${s.oldRate ? '<p class="bad-rate">税率 8% で計算<small>新しい税率は 10%</small></p>' : ''}
    </div>
  </div>`
}
const window_ = (kind: string, title: string, body: string) => {
  stage.className = `stage ${kind}`
  stage.innerHTML = `<div class="win"><p class="win-title">${title}</p><div class="win-body">${body}</div></div>`
}
const STAGES = {
  code: () =>
    window_(
      'code',
      `マクロの中(${term('vba')})<span class="tag">412行</span><span class="tag">説明の書きこみ なし</span>`,
      `<pre><span class="ln">211</span>For i = 2 To n
<span class="ln">212</span>  s = Cells(i, 4) * Cells(i, 5)
<span class="ln">213</span>  t = Int(s * <mark>1.08</mark>)
<span class="ln">214</span>  ws.Cells(r, 6) = t</pre><p class="find">1.08 が、ほかにも3か所</p>`,
    ),
  hand: () =>
    window_(
      'paper',
      '手で作る手順(Bさんが思い出せたところまで)',
      '<ol><li>売上の表を、取引先ごとに分ける</li><li class="lost">？？？</li><li class="lost">？？？</li><li class="lost">？？？</li></ol>',
    ),
  ask: () =>
    window_(
      'chat',
      'Aさん(異動先)からの返事',
      '<p class="bubble">今週は異動先も締めで、手が空きません。2年前に書いたので、どこを直すかも思い出せなくて…</p>',
    ),
  backup: () =>
    window_(
      'files',
      'バックアップ(730個)',
      '<ul><li><span>請求書_2年前.xlsm</span><b>税率 8%</b></li><li class="more">…</li><li><span>請求書_きのう.xlsm</span><b>税率 8%</b></li></ul>',
    ),
  password: () => window_('lock', 'マクロの中を開く', '<p class="prompt">中を見るには、パスワードが必要です。</p><p class="field">••••••</p>'),
  note: () =>
    window_(
      'note',
      'このマクロについて(Aさんが作った日に書いたメモ)',
      `<dl>
        <div><dt>すること</dt><dd>売上の表から、取引先ごとの請求書を作る</dd></div>
        <div class="lit"><dt>税率を変えるとき</dt><dd>「設定」シートの B2 を変える</dd></div>
        <div><dt>確かめ方</dt><dd>1通を電卓で計算して比べる</dd></div>
        <div><dt>止まったとき</dt><dd>「手順」シートのとおりに手で作る</dd></div>
      </dl><p class="fixed">B2 を 8% → 10% に変えて実行。1通を確かめた<b>20分</b></p>`,
    ),
}

/* ---------- 場面 ---------- */

/** 1. マクロができた日。3日の仕事が10分になる */
function sceneMade(alive: Alive) {
  mission.innerHTML = MISSION.made
  const before = beforeMacro()
  shown = null
  drawMonth(before)
  log.textContent = ''
  sheet({ invoices: 40, done: null, minutes: null, lit: true })
  setControls({
    label: 'ボタンを押して作る',
    run: async () => {
      setControls()
      // 請求書が1通ずつできていく。動きを減らしているときは、すぐに40通にする
      const steps = calm ? [40] : [5, 10, 15, 20, 25, 30, 35, 40]
      for (const n of steps) {
        sheet({ invoices: 40, done: n, minutes: null })
        if (!(await sleep(110, alive))) return
      }
      sheet({ invoices: 40, done: 40, minutes: 10 })
      drawMonth(monthAt(0))
      say('3日の仕事が10分になり、BさんとCさんもボタン1つで作れるようになりました。')
      setControls({ label: '毎月使ってみる', run: () => flow.next() })
    },
  })
}

/** 2. 2年がたつ。便利なまま、止まったときに困る量だけが増える */
function sceneYears(alive: Alive) {
  mission.innerHTML = MISSION.years
  shown = null
  drawMonth(monthAt(0))
  log.textContent = ''
  sheet({ invoices: 40, done: 40, minutes: 10 })
  setControls({
    label: '2年分、1か月ずつ進める',
    run: async () => {
      setControls()
      for (let m = 1; m <= MOVED; m++) {
        const now = monthAt(m)
        drawMonth(now, m === MOVED ? { col: 'A' } : {})
        sheet({ invoices: now.invoices, done: now.invoices, minutes: now.macroMinutes })
        if (!(await pause(now.event ? 650 : 110, alive))) return
      }
      drawMonth(monthAt(MOVED), { row: 'fix' })
      say('毎月10分で終わるので、だれも困っていません。その間に、止まったときの手作業は9日分に増え、直せる人は0人になりました。')
      setControls({ label: '翌月へ', run: () => flow.next() })
    },
  })
}

const ROUTES: { route: Route; label: string; lit: Lit; why: string }[] = [
  {
    route: 'push',
    label: 'いつものように押す',
    lit: { row: 'push' },
    why: 'エラーは出ずに、120通が古い税率 8% のまま作られました。このまま送ると、金額の違う請求書になります。',
  },
  {
    route: 'code',
    label: 'マクロの中を開いて直す',
    lit: { row: 'fix' },
    why: `税率は${term('hardcode', 'コードの中に直接')}書かれていました。1.08 は4か所にあり、どれを直せばよいか、直して壊れないかを確かめられる人がいません。`,
  },
  {
    route: 'hand',
    label: '手で作る',
    lit: { row: 'hand' },
    why: '手順を覚えている人がいません。分かったとしても、120通を手で作ると9日かかり、締め日に間に合いません。',
  },
  {
    route: 'ask',
    label: 'Aさんに聞く',
    lit: { col: 'A' },
    why: '作った人に頼る道は、その人の都合と記憶しだいです。いつも開いているとは限りません。',
  },
]

/** 3. 税率が変わった月。どの道も行き止まり */
function sceneStuck(alive: Alive) {
  mission.innerHTML = MISSION.stuck
  const m = monthAt(TAX_MONTH)
  shown = null
  drawMonth(m, {}, true)
  sheet({ invoices: m.invoices, done: null, minutes: null })
  const tried = new Set<Route>()
  let busy = false
  const buttons = () =>
    setControls(
      ...ROUTES.map((r) => ({ label: r.label, style: `route${tried.has(r.route) ? ' tried' : ''}`, run: () => void go(r) })),
      ...(tried.size ? [{ label: '作った日に戻る', style: 'wide', run: () => flow.next() }] : []),
    )
  const go = async (r: (typeof ROUTES)[number]) => {
    if (busy) return
    busy = true
    say('')
    drawMonth(m, r.lit, true)
    if (r.route === 'push') {
      sheet({ invoices: m.invoices, done: 0, minutes: null })
      for (const n of calm ? [] : [30, 60, 90]) {
        sheet({ invoices: m.invoices, done: n, minutes: null })
        if (!(await sleep(120, alive))) return
      }
      sheet({ invoices: m.invoices, done: m.invoices, minutes: m.macroMinutes, oldRate: true })
    } else STAGES[r.route]()
    tried.add(r.route)
    busy = false
    say(r.why)
    buttons()
  }
  buttons()
}

interface Choice {
  measure: Measure
  label: string
  why: string
}
const CHOICES: Choice[] = [
  { measure: 'backup', label: 'ファイルを毎日バックアップする', why: '戻せるのは前と同じファイルだけで、どれも税率は 8% のままです。直し方はどこにも残っていません。' },
  { measure: 'password', label: 'パスワードで中を守る', why: '壊されなくなった代わりに、直す道もふさがりました。パスワードを知っているのは、異動したAさんだけです。' },
  { measure: 'more', label: 'もっと多くの仕事もまかせる', why: '止まったときに手でやる量が15日分に増え、直せる人は0人のままです。' },
  { measure: 'note', label: '何をするかと直し方を書く', why: 'Bさんがメモのとおりに税率を 10% に変え、1通を電卓で確かめました。コードを読めなくても、20分で直せました。' },
]

/** 4. 作った日に戻って、30分で何を残すかを選ぶ。選んだら2年を早送りして、あの月を見る */
function sceneBack(alive: Alive) {
  mission.innerHTML = MISSION.back
  shown = null
  drawMonth(monthAt(0))
  log.textContent = ''
  sheet({ invoices: 40, done: 40, minutes: 10 })
  let misses = 0
  let busy = false
  const options = () =>
    setControls(
      ...CHOICES.map((c) => ({ label: c.label, run: () => void pick(c) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void pick(CHOICES.find((c) => c.measure === 'note')!, true) }] : []),
    )
  const pick = async (c: Choice, reveal = false) => {
    if (busy) return
    busy = true
    say('')
    setControls()
    // 選んだことをした日から、2年を早送りする
    shown = null
    for (let m = 0; m <= MOVED; m++) {
      const now = monthAt(m, c.measure)
      drawMonth(now)
      sheet({ invoices: now.invoices, done: now.invoices, minutes: now.macroMinutes, measure: c.measure })
      if (!(await pause(m === 0 ? 400 : 45, alive))) return
    }
    const end = monthAt(TAX_MONTH, c.measure)
    const right = savedBy(c.measure)
    // 直せたときは、手で作る道は要らないので、締め日の印は出さない
    drawMonth(end, { row: 'fix' }, !right)
    if (c.measure === 'more') sheet({ invoices: end.invoices, done: end.invoices, minutes: end.macroMinutes, oldRate: true, measure: c.measure })
    else if (c.measure === 'none') sheet({ invoices: end.invoices, done: null, minutes: null })
    else STAGES[c.measure]()
    busy = false
    if (right) {
      say(`${reveal ? '答えは「何をするかと直し方を書く」です。' : verdict(true)}${c.why}`)
      setControls({ label: 'まとめ', run: () => flow.next() })
      return
    }
    misses += 1
    say(`${verdict(false)}${c.why}`)
    options()
  }
  options()
}

/** 5. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  office.hidden = true
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneMade, sceneYears, sceneStuck, sceneBack, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    office.hidden = false
    ending.hidden = true
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
