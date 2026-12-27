import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  alarm, codeHtml, DAYS, escape, fee, greeting, hello, meantRing, NAME, rings, shipping, yen,
  type Day, type Piece, type Program,
} from './sim.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const desk = $('#desk')
const head = $('#head')
const thought = $('#thought')
const input = $('#input')
const code = $('#code')
const result = $('#result')
const ending = $('#ending')

/** 1つの言葉を読み上げる長さ、1行を実行する長さ。動きを減らしているときは、待たずにすぐ出す(W31) */
const word = () => (calm ? 0 : 380)
const beat = () => (calm ? 0 : 260)

addTerms({
  run: {
    title: '実行',
    body: '<p>コンピューターが、書かれた命令を行うことです。上の行から1行ずつ順番に行います。</p>',
  },
  variable: {
    title: '変数',
    body: '<p>値を入れておく、名前の付いた箱です。<code>let 送料 = 500</code> は、「送料」という箱を作って 500 を入れます。</p>',
  },
  if: {
    title: 'if',
    body: '<p><code>( )</code> の中の答えが「はい」のときだけ、<code>{ }</code> の中を実行します。「いいえ」なら、<code>{ }</code> の中を飛ばします。</p>',
  },
  neq: {
    title: '!==',
    body: '<p>左と右が等しくないかを比べます。等しくなければ「はい」、等しければ「いいえ」です。<code>曜日 !== "土"</code> は、土曜の日だけ「いいえ」になります。</p>',
  },
  or: {
    title: '||',
    body: '<p>「または」です。左か右のどちらか1つでも「はい」なら、全体が「はい」になります。</p>',
  },
  and: {
    title: '&&',
    body: '<p>「かつ」です。左と右の両方が「はい」のときだけ、全体が「はい」になります。</p>',
  },
  string: {
    title: '文字列',
    body: '<p><code>" "</code> で囲んだところは、その文字そのものとして扱われます。<code>"名前"</code> は「名前」という2文字で、<code>名前</code> の箱とは関係がありません。</p><p>囲まずに <code>名前</code> と書くと、その名前の箱の中身を使います。</p>',
  },
  bug: {
    title: 'バグ',
    body: '<p>書いた人が思っていたことと、コードに書いてあることの違いです。機械は書いてあるとおりに動くので、その違いが、思っていなかった動きになって表に出ます。</p><p>英語で「虫」という意味の言葉です。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  again: `ちょうど5,000円買ったお客さんから、送料がかかったと言われました。同じ5,000円であと3回${term('run')}すると、どうなるでしょうか？`,
  readShip: `${term('if')} の行も含めて、コードを書いてあるとおりに言葉にします。合計がちょうど5,000円のときで読み上げます。`,
  tapShip: `頭の中の文と比べて、意味が違う言葉をタップしてください。「箱」は${term('variable')}のことです。`,
  week: `平日だけ鳴らすはずのアラームが、土曜の朝にも鳴ったそうです。まず1週間分${term('run')}して、同じことが起きるか見ます。`,
  readAlarm: `土曜の日で、書いてあるとおりに読み上げます。${term('neq', '<code>!==</code>')} は「等しくない」という意味です。`,
  tapAlarm: '頭の中の文と比べて、意味が違う言葉をタップしてください。',
  fixed: '書いてあることを、頭の中と同じ意味に書き直して実行しました。',
  hello: 'あいさつの画面に「こんにちは、名前さん」と出ました。今度は自分で読みます。2行目には、何と書いてあるでしょうか？',
  ending: '機械がおかしいと思ったら、まずこう聞いてください。',
}
steadyText(mission, Object.values(MISSION))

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
/** 動いているあいだは、ボタンを消さずに押せなくする */
const lockControls = (on: boolean) => controls.querySelectorAll('button').forEach((b) => (b.disabled = on))

/** 答えの理由や結果を、変わった言葉や結果のすぐ下に要点だけ出す(W34)。下の操作欄に隠れるときだけ送る */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- 頭の中、コード、読み上げ ---------- */

let program: Program
function show(p: Program) {
  program = p
  desk.hidden = false
  thought.innerHTML = p.thought.map((t) => `<span class="th" data-id="${t.id}">${escape(t.text)}</span>`).join('')
  code.innerHTML = p.code
    .map((line) => `<li class="line"><code class="src">${codeHtml(line)}</code><div class="say" hidden></div></li>`)
    .join('')
}
const lineEl = (i: number) => code.children[i] as HTMLElement
const sayEl = (i: number) => $('.say', lineEl(i))
const thoughtOf = (id: string) => thought.querySelector<HTMLElement>(`.th[data-id="${id}"]`)

/** 読み上げの1つの言葉。tap があれば押せる言葉にする(最初は押せない) */
function pieceEl(p: Piece, tap?: (p: Piece, el: HTMLElement) => void) {
  const node = document.createElement(tap ? 'button' : 'span')
  node.className = `piece${p.off ? ' off' : ''}`
  node.dataset.id = p.id
  node.append(document.createTextNode(p.text))
  if (p.chip) {
    // 読み上げでも、言葉と答えのあいだに区切りが入るようにする
    node.append(document.createTextNode(' '))
    const chip = document.createElement('small')
    chip.className = 'chip'
    chip.textContent = p.chip
    node.append(chip)
  }
  if (tap && node instanceof HTMLButtonElement) {
    node.type = 'button'
    node.disabled = true
    node.onclick = () => tap(p, node)
  }
  return node
}

/** コードを、書いてあるとおりに1語ずつ読み上げる。場面を離れたら false */
async function readAloud(alive: Alive, only: number[] | null, tap?: (p: Piece, el: HTMLElement) => void) {
  for (let i = 0; i < program.reading.length; i++) {
    const pieces = program.reading[i]
    if (!pieces.length || (only && !only.includes(i))) continue
    const box = sayEl(i)
    box.hidden = false
    box.replaceChildren()
    lineEl(i).classList.add('is-reading')
    for (const p of pieces) {
      const node = pieceEl(p, tap)
      node.classList.add('is-now')
      box.append(node)
      if (word() && !(await sleep(word(), alive))) return false
      node.classList.remove('is-now')
    }
    lineEl(i).classList.remove('is-reading')
  }
  code.querySelectorAll<HTMLButtonElement>('button.piece').forEach((b) => (b.disabled = false))
  return true
}

/** 読み上げを、動かさずにすぐ出す(直したあとの文を見せるため) */
function readNow(only: number[] | null = null) {
  program.reading.forEach((pieces, i) => {
    if (!pieces.length || (only && !only.includes(i))) return
    const box = sayEl(i)
    box.hidden = false
    box.replaceChildren(...pieces.map((p) => pieceEl(p)))
  })
}

/** 1行ずつ実行して見せる。skip の行は飛ばしたことを灰色で示す */
async function runLines(alive: Alive, lines: { at: number; skip?: boolean }[]) {
  code.querySelectorAll('.line').forEach((l) => l.classList.remove('is-run', 'is-skip'))
  for (const { at, skip } of lines) {
    lineEl(at).classList.add(skip ? 'is-skip' : 'is-run')
    if (beat() && !(await sleep(beat(), alive))) return false
  }
  return true
}
/** 機械が動いているあいだ、頭の中を薄くする。機械が読むのは、書いてあることだけだから */
const machine = (on: boolean) => head.classList.toggle('is-unread', on)
const clearRun = () => code.querySelectorAll('.line').forEach((l) => l.classList.remove('is-run', 'is-skip'))

/** 頭の中と同じか違うかを、読み上げの言葉と頭の中の文の両方に付ける */
function mark(p: Piece, node: HTMLElement | null, same: boolean) {
  const cls = same ? 'is-same' : 'is-diff'
  node?.classList.add(cls)
  for (const id of p.memo) thoughtOf(id)?.classList.add(cls)
  if (!same) code.querySelectorAll('.seg-gap').forEach((s) => s.classList.add('is-diff'))
}

/* ---------- 動かした結果 ---------- */

/** 送料の明細を、動かした回ごとに横に並べる */
function slips() {
  result.innerHTML = '<div class="slips"><p class="slips-name">送料</p><div class="slip-row" id="slip-row"></div></div>'
  const row = $('#slip-row')
  return (label: string, value: number, wrong: boolean) => {
    const s = document.createElement('div')
    s.className = `slip${wrong ? ' is-wrong' : ''}`
    s.innerHTML = `<small>${escape(label)}</small><b>${yen(value)}</b>`
    row.append(s)
  }
}

const BELL =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6z" fill="currentColor"/><circle cx="12" cy="19" r="2.2" fill="currentColor"/></svg>'

/** 1週間のカレンダー。鳴った日にベルが出る */
function week() {
  result.innerHTML = `<div class="week" role="list" aria-label="1週間">${DAYS.map(
    (d) => `<div class="day" role="listitem" data-day="${d}"><b>${d}</b><span class="bell"></span></div>`,
  ).join('')}</div>`
}
const dayEl = (d: Day) => $(`.day[data-day="${d}"]`, result)
function dayResult(d: Day, rang: boolean) {
  const cell = dayEl(d)
  cell.classList.remove('is-ring', 'is-quiet', 'is-wrong')
  cell.classList.add(rang ? 'is-ring' : 'is-quiet')
  // 頭の中と違う結果になった日は、赤い枠にする
  if (rang !== meantRing(d)) cell.classList.add('is-wrong')
  $('.bell', cell).innerHTML = rang ? `${BELL}<span class="visually-hidden">鳴った</span>` : '<span class="quiet">鳴らない</span>'
}

/** あいさつの画面 */
function phone(text: string, wrongWord = '') {
  const shown = escape(text)
  const html = wrongWord ? shown.replace(escape(wrongWord), `<mark class="hit">${escape(wrongWord)}</mark>`) : shown
  result.innerHTML = `<div class="phone"><small>お客さんの画面</small><p>${html}</p></div>`
}

/* ---------- 場面 ---------- */

/** 1. 機械の調子が悪いのか。同じ値で、もう一度動かしてみる */
function sceneAgain(alive: Alive) {
  show(shipping('>'))
  input.innerHTML = '<span class="val">合計 <b>5000</b></span>'
  mission.innerHTML = MISSION.again
  let busy = false
  const fresh = () => {
    const add = slips()
    add('お客さん', fee(5000, '>'), true)
    return add
  }
  fresh()
  interface Option { label: string; right: boolean; why: string }
  const answers: Option[] = [
    { label: '今度は無料になる', right: false, why: '3回とも送料500円でした。同じ5,000円なら、機械は毎回同じことをします。' },
    { label: 'また送料がかかる', right: true, why: '何度動かしても、同じ5,000円なら同じ答えです。機械は毎回、書いてあるとおりに動いています。' },
    { label: '回ごとに変わる', right: false, why: '3回とも同じ送料500円でした。同じ値で動かせば、毎回同じ行を同じように通ります。' },
  ]
  const options: Action[] = answers.map((o) => ({ label: o.label, run: () => void choose(o) }))
  let answered = false
  const buttons = () =>
    setControls(...options, ...(answered ? [{ label: '書いてあるとおりに読む', style: 'wide', run: () => flow.next() }] : []))
  async function choose(o: Option) {
    if (busy) return
    busy = true
    say('')
    lockControls(true)
    const add = fresh()
    machine(true)
    for (const n of [1, 2, 3]) {
      if (!(await runLines(alive, [{ at: 0 }, { at: 1 }, { at: 2, skip: fee(5000, '>') !== 0 }]))) return
      add(`${n}回目`, fee(5000, '>'), true)
      if (beat() && !(await sleep(beat(), alive))) return
    }
    machine(false)
    busy = false
    answered = true
    say(`${verdict(o.right)}${o.why}`)
    buttons()
  }
  buttons()
}

/** 読み上げた言葉を押して、頭の中と比べる。見つけたら then を呼ぶ */
function compare(notes: Record<string, string>, found: string, then: () => void) {
  let done = false
  const pick = (p: Piece, node: HTMLElement | null, reveal = false) => {
    if (done) return
    say('')
    if (p.same) {
      mark(p, node, true)
      say(`${verdict(false)}${notes[p.id] ?? 'ここは、頭の中と同じ意味です。'}`)
      setControls({ label: '答えを見る', style: 'quiet', run: () => showAnswer() })
      return
    }
    done = true
    mark(p, node, false)
    code.querySelectorAll<HTMLButtonElement>('button.piece').forEach((b) => (b.disabled = true))
    say(`${reveal ? '' : verdict(true)}${found}`)
    then()
  }
  const showAnswer = () => {
    const p = program.reading.flat().find((x) => !x.same)
    if (p) pick(p, code.querySelector<HTMLElement>(`button.piece[data-id="${p.id}"]`), true)
  }
  return pick
}

/** 2. 送料のコードを、書いてあるとおりに読み上げる */
function sceneReadShip(alive: Alive) {
  show(shipping('>'))
  input.innerHTML = '<span class="val">合計 <b>5000</b></span>'
  const add = slips()
  add('お客さん', fee(5000, '>'), true)
  mission.innerHTML = MISSION.readShip
  const pick = compare(
    {
      base: 'ふつうの送料500円を入れています。頭の中と同じです。',
      if: '「もし〜なら」は、頭の中の「〜なら」と同じ意味です。',
      then: '「もし〜なら」は、頭の中の「〜なら」と同じ意味です。',
      free: '送料を0円にするところは、頭の中と同じです。今回は「いいえ」なので飛ばしました。',
    },
    `頭の中は「5,000円以上」、書いてあるのは「5000 より大きい」でした。思っていたことと書いてあることの、この差を${term('bug')}と呼びます。`,
    () => setControls({ label: '「以上」と書き直して動かす', run: () => void fix() }),
  )
  setControls({
    label: '5,000円のときで読み上げる',
    run: async () => {
      lockControls(true)
      // 比べるのは頭の中と読み上げなので、明細はいったん下げる(理由の文が出ても、頭の中が画面に残るように)
      result.hidden = true
      if (!(await readAloud(alive, null, pick))) return
      mission.innerHTML = MISSION.tapShip
      setControls()
    },
  })
  async function fix() {
    lockControls(true)
    say('')
    mission.innerHTML = MISSION.fixed
    show(shipping('>='))
    code.querySelectorAll('.seg-gap').forEach((s) => s.classList.add('is-fixed'))
    readNow()
    machine(true)
    if (!(await runLines(alive, [{ at: 0 }, { at: 1 }, { at: 2 }]))) return
    machine(false)
    result.hidden = false
    add('直したあと', fee(5000, '>='), false)
    say('書いてあることが頭の中と同じになり、ちょうど5,000円でも送料が0円になりました。')
    setControls({ label: '次の苦情へ', run: () => flow.next() })
  }
}

/** 3. アラームが土曜にも鳴る。1週間動かしてから、土曜で読み上げる */
function sceneAlarm(alive: Alive) {
  show(alarm('||'))
  input.innerHTML = '<span class="val">曜日 <b class="day-now">?</b></span>'
  week()
  mission.innerHTML = MISSION.week
  const dayNow = () => $('.day-now', input)

  async function runWeek(join: '||' | '&&') {
    machine(true)
    for (const d of DAYS) {
      dayNow().textContent = `"${d}"`
      result.querySelectorAll('.day').forEach((c) => c.classList.toggle('is-look', c === dayEl(d)))
      if (!(await runLines(alive, [{ at: 0 }, { at: 1, skip: !rings(d, join) }]))) return false
      dayResult(d, rings(d, join))
    }
    result.querySelectorAll('.day').forEach((c) => c.classList.remove('is-look'))
    clearRun()
    machine(false)
    return true
  }

  const pick = compare(
    {
      if: '「もし〜なら」は、頭の中の「〜日に」と同じ意味です。',
      then: '「もし〜なら」は、頭の中の「〜日に」と同じ意味です。',
      sat: '「土」ではないかは、頭の中の「土曜でもなく」と同じです。土曜なので「いいえ」になりました。',
      sun: '「日」ではないかは、頭の中の「日曜でもない」と同じです。土曜は「日」ではないので「はい」です。',
      ring: 'アラームを鳴らすところは、頭の中と同じです。',
    },
    `頭の中は「土曜でもなく、日曜でもない」の両方でしたが、書いてあるのは ${term('or', '<code>||</code>')}「または」でした。「または」は、どちらか1つが「はい」なら中を実行します。`,
    () => setControls({ label: '「かつ」と書き直して1週間動かす', run: () => void fix() }),
  )

  setControls({
    label: '1週間動かす',
    run: async () => {
      lockControls(true)
      if (!(await runWeek('||'))) return
      say('土曜にも日曜にも鳴りました。')
      setControls({ label: '土曜の日で読み上げる', run: () => void read() })
    },
  })

  async function read() {
    lockControls(true)
    say('')
    mission.innerHTML = MISSION.readAlarm
    show(alarm('||', '土'))
    dayNow().textContent = '"土"'
    dayEl('土').classList.add('is-look')
    if (!(await readAloud(alive, null, pick))) return
    mission.innerHTML = MISSION.tapAlarm
    setControls()
  }

  async function fix() {
    lockControls(true)
    say('')
    mission.innerHTML = MISSION.fixed
    show(alarm('&&', '土'))
    code.querySelectorAll('.seg-gap').forEach((s) => s.classList.add('is-fixed'))
    week()
    if (!(await runWeek('&&'))) return
    // 直したあとの読み上げも、土曜の日で見せる
    readNow()
    dayNow().textContent = '"土"'
    dayEl('土').classList.add('is-look')
    say(`${term('and', '<code>&amp;&amp;</code>')} は「かつ」で、両方が「はい」の日だけ鳴ります。土曜と日曜は鳴らなくなりました。`)
    setControls({ label: '次の苦情へ', run: () => flow.next() })
  }
}

/** 4. 今度は自分で、書いてあるとおりに読む */
function sceneHello(alive: Alive) {
  show(hello(true))
  input.innerHTML = `<span class="val box" id="box">名前 <b>${NAME}</b></span>`
  phone(greeting(true))
  mission.innerHTML = MISSION.hello
  let busy = false
  let solved = false
  let missed = false

  /** 学ぶ人が選んだ読み方で、2行目の下に読み上げを出す */
  const reading = (pieces: Piece[], wrong: boolean) => {
    const box = sayEl(1)
    box.hidden = false
    box.classList.toggle('mine', wrong)
    const label = document.createElement('small')
    label.className = 'mine-label'
    label.textContent = '選んだ読み方'
    box.replaceChildren(...(wrong ? [label] : []), ...pieces.map((p) => pieceEl(p)))
  }
  const clear = () => {
    say('')
    show(hello(true))
    sayEl(1).classList.remove('mine')
    $('#box').classList.remove('is-look')
    phone(greeting(true))
  }
  const asBox: Piece[] = [
    { id: 'hi', text: '「こんにちは、」と', same: true, memo: ['say'] },
    { id: 'gap', text: `名前の箱の中身「${NAME}」と`, same: true, memo: ['box'] },
    { id: 'san', text: '「さん」を', same: true, memo: ['say'] },
    { id: 'out', text: 'つないで画面に出す', same: true, memo: ['say'] },
  ]
  const asAdd: Piece[] = [{ id: 'gap', text: '名前の箱に「こんにちは、」と「さん」を足して入れる', same: true, memo: ['box'] }]

  const options: Action[] = [
    {
      label: '名前の箱の中身をつなぐ',
      style: 'half',
      run: () => {
        clear()
        reading(asBox, true)
        phone(greeting(true), '名前')
        missed = true
        say(`${verdict(false)}そう書いてあれば「${NAME}」が出るはずですが、画面に出たのは「名前」という文字です。`)
        buttons()
      },
    },
    {
      label: '「名前」という文字をつなぐ',
      style: 'half',
      run: () => answer(false),
    },
    {
      label: '名前の箱に足して入れる',
      style: 'half',
      run: () => {
        clear()
        reading(asAdd, true)
        $('#box').classList.add('is-look')
        missed = true
        say(`${verdict(false)}<code>+</code> は文字をつなぐだけで、箱には入れません。名前の箱は「${NAME}」のままです。`)
        buttons()
      },
    },
  ]
  /** 正しい読み方。reveal は「答えを見る」から来たとき */
  function answer(reveal: boolean) {
    clear()
    solved = true
    readNow([1])
    code.querySelectorAll('.seg-gap').forEach((s) => s.classList.add('is-diff'))
    code.querySelector('.piece[data-id="gap"]')?.classList.add('is-diff')
    thoughtOf('box')?.classList.add('is-diff')
    phone(greeting(true), '名前')
    say(
      `${reveal ? '答えは、「名前」という文字をつなぐ読み方でした。' : verdict(true)}${term('string', '<code>" "</code> で囲んだところ')}は、箱ではなく、その文字そのものです。機械は書いてあるとおり「名前」と出しました。`,
    )
    buttons()
  }
  const buttons = () => {
    const extra: Action[] = solved
      ? [{ label: '" " を外して動かす', style: 'wide', run: () => void fix() }]
      : missed
        ? [{ label: '答えを見る', style: 'quiet', run: () => answer(true) }]
        : []
    setControls(...options, ...extra)
    if (busy) lockControls(true)
  }
  async function fix() {
    busy = true
    lockControls(true)
    say('')
    show(hello(false))
    code.querySelectorAll('.seg-gap').forEach((s) => s.classList.add('is-fixed'))
    readNow([1])
    phone('')
    machine(true)
    if (!(await runLines(alive, [{ at: 0 }, { at: 1 }]))) return
    machine(false)
    phone(greeting(false))
    say(`箱の中身の「${NAME}」がつながり、思っていたとおりのあいさつになりました。`)
    setControls({ label: 'まとめ', run: () => flow.next() })
  }
  buttons()
}

/** 5. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneAgain, sceneReadShip, sceneAlarm, sceneHello, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    desk.hidden = true
    head.classList.remove('is-unread')
    thought.replaceChildren()
    input.replaceChildren()
    code.replaceChildren()
    result.replaceChildren()
    result.hidden = false
    ending.hidden = true
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
