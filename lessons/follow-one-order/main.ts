import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  FILES, FIRST, SECOND, file, fromTop, key, linesOn, longest, ordersWith, roads, run, totalLines,
  type FileName, type Input, type Loc, type Shape, type Stop,
} from './app.ts'

const mission = $('#mission')
const app = $('#app')
const map = $('#map')
const meter = $('#meter')
const lens = $('#lens')
const ending = $('#ending')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')

addTerms({
  file: {
    title: 'ファイル',
    body: '<p>コードは、いくつものファイルに分けて書かれています。ボタンを1つ押しただけでも、いくつものファイルの行が順に動きます。</p><p>ファイルの一覧は名前の順などで並んでいて、動く順番とは関係ありません。</p>',
  },
  db: {
    title: 'DB(データベース)',
    body: '<p>アプリのデータを保存しておく場所です。注文を受けると、ここに1行書き込まれます。</p>',
  },
  if: {
    title: 'if(もし〜なら)',
    body: '<p><code>if (…)</code> は、( ) の中の条件が成り立つときだけ、続く { } の中を実行します。成り立たなければ { } の中を飛ばして先へ進みます。</p><p>値が決まっていないと、どちらへ進むかも決まりません。</p>',
  },
  call: {
    title: '呼び出し',
    body: '<p><code>値段を計算(注文)</code> のように関数の名前のあとに ( ) を付けると、別の場所に定義してある関数が動きます。これを関数の呼び出しと言います。( ) の中の値は、呼び出した先へ渡されます。</p><p>呼び出した先の関数が終わると、呼び出した行へ戻ってきます。</p>',
  },
  local: {
    title: '関数の中の変数',
    body: '<p>変数は、値を入れておく名前の付いた入れ物です。関数の中で <code>let</code> や <code>const</code> で作った変数は、その関数の中でだけ使えます。関数が終わると消え、外の値は変わりません。</p>',
  },
  text: {
    title: '文字と数',
    body: "<p>同じ「2」でも、<code>'2'</code> のように ' で囲んであるのは文字で、<code>2</code> は数です。</p><p>画面の入力欄から読んだ値は、数字に見えても文字です。文字の '2' に 1 を足すと、つながって '21' になります。</p>",
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の地図が上下に動かない(W37) */
const MISSION = {
  start: `からあげ弁当を注文すると ${term('db', 'DB')} に何がどんな形で入るのか、コードで確かめます。地図の棒1本が1行です。7つの${term('file', 'ファイル')}のどこから読み始めますか？`,
  which: `注文の処理には ${term('if', 'if')} で道が分かれる所があります。注文ボタンを押した所から、どの注文を追いかけますか？`,
  walk: `この1件に付いていきます。値が渡されるたびに、その形(どんな欄があるか、中身が${term('text', '文字か数か')})を見ます。`,
  shape: '保存.js のこの行を読むとき、「注文」の中身はどうなっていますか？ 地図の印①〜⑤は、形が変わった所です。',
  second: '次はからあげ弁当を6個にします。ほかは1件目と同じです。1件目の道(青)とどこで分かれますか？',
  summary: 'コードを開いたら、こう聞いてみてください。',
}
steadyText(mission, Object.values(MISSION))

/** 動きを減らしているときは、ほとんど待たずに結果の形にする。色の変化と数で、何が起きたかは分かる(W31) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 30) : ms, alive)
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const show = (value: string | number) => (typeof value === 'number' ? String(value) : `'${value}'`)

/* ---------- アプリの画面(上の帯) ---------- */
type Field = '個数' | '受け取り' | 'クーポン'
function drawApp(values: Partial<Record<Field, string>> = {}, o: { glow?: boolean; reply?: string } = {}) {
  const box = (f: Field) => `<span class="field"><small>${f}</small><b>${values[f] ?? ''}</b></span>`
  app.innerHTML =
    `<span class="item">からあげ弁当</span>${box('個数')}${box('受け取り')}${box('クーポン')}` +
    `<span class="fake-button${o.glow ? ' glow' : ''}" aria-hidden="true">注文する</span>` +
    `<span class="reply">${o.reply ? esc(o.reply) : ''}</span>`
}
const appValues = (i: Partial<Input>): Partial<Record<Field, string>> => ({
  個数: i.個数 ?? '?',
  受け取り: i.受け取り ?? '?',
  クーポン: i.クーポン === undefined ? '?' : i.クーポン === '' ? 'なし' : i.クーポン,
})

/* ---------- ファイルの地図 ---------- */
const width = (code: string) => Math.max(10, Math.min(100, (code.trimStart().length / 30) * 100))
function drawMap() {
  map.innerHTML =
    FILES.map(
      (f) =>
        `<div class="card" data-file="${f.name}"><b class="fname">${f.name}</b><div class="bars">` +
        f.lines.map((l, i) => `<i data-line="${i}" style="--in:${l.code.search(/\S/) * 3}%;--w:${width(l.code)}%"></i>`).join('') +
        '</div></div>',
    ).join('') +
    `<div class="card db"><b class="fname">DB</b><div class="rows" id="db"><span class="empty">まだ空</span></div></div>` +
    '<svg class="threads" aria-hidden="true"></svg>'
}
const bar = (l: Loc) => map.querySelector<HTMLElement>(`.card[data-file="${l.file}"] i[data-line="${l.line}"]`)!
const card = (name: FileName) => map.querySelector<HTMLElement>(`.card[data-file="${name}"]`)!
function paint(locs: Iterable<Loc>, cls: string, on = true) {
  for (const l of locs) bar(l).classList.toggle(cls, on)
}
const clearPaint = (...cls: string[]) => map.querySelectorAll('.bars i').forEach((b) => b.classList.remove(...cls))

/** 地図の上に引く道。点は、通った行の左のはし */
interface Thread { locs: Loc[]; cls: string }
interface Pin { at: Loc; label: string; cls: string }
let threads: Thread[] = []
let pins: Pin[] = []
function point(l: Loc) {
  const base = map.getBoundingClientRect()
  const b = bar(l).getBoundingClientRect()
  const c = card(l.file).getBoundingClientRect()
  return { x: Math.round(c.left - base.left + 4), y: Math.round(b.top - base.top + b.height / 2), right: Math.round(c.right - base.left - 8) }
}
function drawThreads() {
  const svg = map.querySelector('svg.threads')
  if (!svg || !map.isConnected) return
  const lines = threads.map(({ locs, cls }) => {
    if (!locs.length) return ''
    const d = locs.map((l, i) => {
      const p = point(l)
      return `${i ? 'L' : 'M'}${p.x} ${p.y}`
    }).join('')
    return `<path class="${cls}" d="${d}"/>`
  })
  const marks = pins.map(({ at, label, cls }) => {
    const p = point(at)
    return `<g class="pin ${cls}"><circle cx="${p.right}" cy="${p.y}" r="7"/><text x="${p.right}" y="${p.y + 3.5}" text-anchor="middle">${label}</text></g>`
  })
  svg.innerHTML = lines.join('') + marks.join('')
}
addEventListener('resize', () => drawThreads())
/** 道の網(分かれ道が多いとき)。同じ区間は1回だけ引く */
function network(all: Loc[][], cls: string): Thread[] {
  const seen = new Set<string>()
  const out: Thread[] = []
  for (const road of all)
    for (let i = 1; i < road.length; i++) {
      const id = `${key(road[i - 1])}>${key(road[i])}`
      if (seen.has(id)) continue
      seen.add(id)
      out.push({ locs: [road[i - 1], road[i]], cls })
    }
  return out
}

function drawDb(rows: { fields: [string, string | number][]; cls?: string }[]) {
  const db = $('#db', map)
  if (!rows.length) return void (db.innerHTML = '<span class="empty">まだ空</span>')
  db.innerHTML = rows
    .map(({ fields, cls = '' }) => {
      const o = Object.fromEntries(fields)
      return `<span class="row ${cls}"><span>${o.個数}個</span><span>合計 ${o.合計}</span></span>`
    })
    .join('')
}

/* ---------- 開いているコード(レンズ) ---------- */
interface LensOptions {
  /** 光らせる行 */
  now?: number[]
  /** この注文で通った行。ほかの行は「通らない」としてたたむ */
  visited?: Set<number>
  /** if の行に付ける、進んだ向き */
  pills?: Record<number, string>
  /** 運んでいる値の札 */
  tag?: string
}
function drawLens(name: FileName, from: number, to: number, o: LensOptions = {}) {
  const f = file(name)
  let html = `<p class="lens-title"><b>${name}</b></p>${o.tag ?? ''}<div class="code">`
  let skipped: number[] = []
  const flush = () => {
    if (!skipped.length) return
    // 閉じかっこだけなら、たたまずに薄く出す
    if (skipped.every((i) => /^\s*[})]+\)?$/.test(f.lines[i].code))) skipped.forEach((i) => (html += lineHtml(name, i, o, true)))
    else html += `<div class="fold">通らない ${skipped.length}行</div>`
    skipped = []
  }
  for (let i = from; i <= to; i++) {
    if (o.visited && !o.visited.has(i)) {
      skipped.push(i)
      continue
    }
    flush()
    html += lineHtml(name, i, o, false)
  }
  flush()
  lens.innerHTML = `${html}</div>`
  lens.hidden = false
}
function lineHtml(name: FileName, i: number, o: LensOptions, dim: boolean) {
  const line = file(name).lines[i]
  const cls = `${o.now?.includes(i) ? ' now' : ''}${dim ? ' dim' : ''}`
  const pill = o.pills?.[i] ? `<span class="pill">${o.pills[i]}</span>` : ''
  const row = `<span class="no" aria-hidden="true">${i + 1}</span><code>${esc(line.code)}</code>${pill}`
  if (!line.explain) return `<div class="line${cls}"><div class="row">${row}</div></div>`
  return `<details class="line${cls}"><summary class="row">${row}<span class="q" aria-hidden="true">?</span><span class="visually-hidden">(この行の意味)</span></summary><p class="explain">${line.explain}</p></details>`
}

/** 運んでいる値の札。changed の欄は、色で示す */
function tagHtml(label: string, name: string, shape: Shape | null, changed: string[] = [], cls = '', absent: string[] = []) {
  const body = !shape
    ? '<span class="chip"><b>?</b></span>'
    : shape.kind === 'text'
      ? `<span class="chip whole${changed.length ? ' changed' : ''}"><b class="str">${esc(show(shape.text))}</b></span>`
      : shape.fields
          .map(([k, v]) => `<span class="chip${changed.includes(k) ? ' changed' : ''}"><small>${k}</small><b class="${typeof v === 'number' ? 'num' : 'str'}">${esc(show(v))}</b></span>`)
          .join('') + absent.map((k) => `<span class="chip missing"><small>${k}</small><b>なし</b></span>`).join('')
  return `<div class="tag ${cls}"><span class="holder"><small>${label}</small>${name}</span><span class="chips">${body}</span></div>`
}
/** 2つの形のちがう欄 */
function diff(a: Shape, b: Shape): string[] {
  if (a.kind !== 'fields' || b.kind !== 'fields') return a.kind === b.kind ? [] : ['*']
  const before = Object.fromEntries(a.fields)
  return b.fields.filter(([k, v]) => !(k in before) || before[k] !== v).map(([k]) => k)
}

/** b にあって a に無い欄 */
const missing = (a: Shape, b: Shape) =>
  a.kind === 'fields' && b.kind === 'fields' ? b.fields.map(([k]) => k).filter((k) => !a.fields.some(([x]) => x === k)) : []

/** 今の行が、下の操作欄に隠れないよう、要る分だけスクロールする(W26、W27) */
function keepInView(target: Element | null = [...lens.querySelectorAll('.now')].pop() ?? lens) {
  if (!target || lens.hidden) return
  const r = target.getBoundingClientRect()
  const limit = panel.getBoundingClientRect().top - 8
  if (r.bottom > limit) scrollBy({ top: Math.min(r.bottom - limit, Math.max(0, r.top - 60)), behavior: calm ? 'auto' : 'smooth' })
}

/** 場面に入ったとき、見るべき所(el の下のはし)が下に貼りついた操作の上に来るまで送る。前の場面からのスクロールを上書きするので、行き先は絶対の位置で決める(W26) */
function showOnEnter(el: () => Element | null) {
  requestAnimationFrame(() => {
    const target = el()
    if (!target) return
    const want = target.getBoundingClientRect().bottom + scrollY - (innerHeight - panel.offsetHeight - 8)
    if (want > 0) scrollTo({ top: want, behavior: calm ? 'auto' : 'smooth' })
  })
}

/* ---------- 操作 ---------- */
interface Action { label: string; run(): void; style?: string; disabled?: boolean }
function setControls(...actions: Action[]) {
  controls.replaceChildren(
    ...actions.map(({ label, run, style = '', disabled = false }) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.className = style
      button.disabled = disabled
      button.onclick = run
      return button
    }),
  )
}
const say = (m: string) => {
  closeTerms()
  mission.innerHTML = m
  voice.innerHTML = ''
}
/** 答えの理由を、変わったコードや札のすぐ下に出す。下に貼りついた操作の裏に隠れたら、隠れた分だけ送る(W27、W34) */
const tell = (html: string) => {
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}
const setMeter = (html: string) => (meter.innerHTML = html)
const readCount = (n: number) => `読んだ行 <b>${n}</b> / ${totalLines}`

/** 選ぶ場面の共通の流れ。答えるたびに、前の ○× を消してから、その答えで起きることを動かす */
interface Choice { label: string; right: boolean; play(alive: Alive): Promise<boolean>; why: string }
function quiz(alive: Alive, o: { choices: Choice[]; reset(): void; answer: string; nextLabel: string }) {
  let missed = false
  let busy = false
  const right = o.choices.find((c) => c.right)!
  const ask = () =>
    setControls(
      ...o.choices.map((c) => ({ label: c.label, run: () => void pick(c) })),
      ...(missed ? [{ label: '答えを見る', style: 'quiet', run: () => void reveal() }] : []),
    )
  const start = async (c: Choice) => {
    if (busy) return false
    busy = true
    voice.innerHTML = ''
    setControls()
    o.reset()
    const ok = await c.play(alive)
    busy = false
    return ok
  }
  async function pick(c: Choice) {
    if (!(await start(c))) return
    if (c.right) {
      setControls({ label: o.nextLabel, run: next })
      tell(`${verdict(true)}${c.why}`)
    } else {
      missed = true
      ask()
      tell(`${verdict(false)}${c.why}`)
    }
  }
  async function reveal() {
    if (!(await start(right))) return
    setControls({ label: o.nextLabel, run: next })
    tell(`${o.answer}${right.why}`)
  }
  ask()
}

/* ---------- 場面 ---------- */
const road1 = run(FIRST)
const road2 = run(SECOND, 1025)
const first1 = linesOn([road1.visits])
const PIN_STOPS = road1.stops.map((s, i) => (s.changed ? i : -1)).filter((i) => i >= 0)
const pinOf = (s: Stop, n: number): Pin => ({ at: { file: s.file, line: s.lines[0] }, label: String(n + 1), cls: 'p1' })
const allPins = () => PIN_STOPS.map((i, n) => pinOf(road1.stops[i], n))

/** 1. どこから読み始めるか */
function whereToStart(alive: Alive) {
  const reset = () => {
    drawMap()
    drawApp()
    threads = []
    pins = []
    drawThreads()
    lens.hidden = true
    setMeter(readCount(0))
  }
  reset()
  say(MISSION.start)
  const sweep = async (locs: Loc[]) => {
    let n = 0
    for (const l of locs) {
      bar(l).classList.add('read')
      n += 1
      if (!calm && n % 2 === 0) {
        setMeter(readCount(n))
        if (!(await sleep(45, alive))) return false
      }
    }
    setMeter(readCount(n))
    const last = locs.at(-1)!
    drawLens(last.file, Math.max(0, last.line - 3), last.line)
    return alive()
  }
  const top = fromTop(3)
  const long = longest()
  quiz(alive, {
    reset,
    choices: [
      {
        label: '一覧のいちばん上から',
        right: false,
        play: () => sweep(top),
        why: `一覧の並びは、動く順番とは関係ありません。${top.length}行読んでも、注文ボタンを押したときにどこから動き始めるのかは分かりません。`,
      },
      {
        label: 'いちばん長いファイルから',
        right: false,
        play: () => sweep(long.lines.map((_, line) => ({ file: long.name, line }))),
        why: 'いちばん長いのは、お店の人が使う管理画面のファイルでした。お客さんが注文するときには1行も動きません。',
      },
      {
        label: '注文ボタンを押した所から',
        right: true,
        play: async (a) => {
          drawApp({}, { glow: true })
          if (!(await pause(500, a))) return false
          const start = road1.visits[0]
          bar(start).classList.add('now')
          threads = [{ locs: [start], cls: 'r1' }]
          drawThreads()
          setMeter(readCount(1))
          drawLens('画面.js', 4, 7, { now: [start.line] })
          return a()
        },
        why: `押した所から読むと、最初に動く1行が決まります。そこから${term('call', '呼び出される')}先へたどれます。`,
      },
    ],
    answer: '答えは「注文ボタンを押した所から」でした。',
    nextLabel: 'どの注文をたどるか決める',
  })
}

/** 2. どの1件を追いかけるか */
function whichOne(alive: Alive) {
  const reset = () => {
    drawMap()
    drawApp(appValues({}))
    threads = []
    pins = []
    drawThreads()
    bar(road1.visits[0]).classList.add('now')
    lens.hidden = true
    setMeter('')
  }
  reset()
  say(MISSION.which)
  const follow = (known: Partial<Input>) => async (a: Alive) => {
    drawApp(appValues(known))
    const all = roads(ordersWith(known))
    const lines = linesOn(all)
    if (!(await pause(300, a))) return false
    threads = network(all, all.length > 1 ? 'r1 many' : 'r1')
    drawThreads()
    map.querySelectorAll<HTMLElement>('.bars i').forEach((b) => {
      const name = b.closest<HTMLElement>('.card')!.dataset.file as FileName
      b.classList.toggle('on1', lines.has(`${name}:${b.dataset.line}`))
    })
    setMeter(`読む行 <b>${lines.size}</b> / ${totalLines}・道 <b>${all.length}</b>本`)
    // 値段.js の if が、どちらへ進むか
    const visited = new Set([...lines].filter((k) => k.startsWith('値段.js:')).map((k) => Number(k.split(':')[1])))
    const pills: Record<number, string> = {}
    for (const [line, body] of [[3, 4], [6, 7], [9, 10]]) {
      const goes = all.map((r) => r.some((l) => l.file === '値段.js' && l.line === body))
      pills[line] = goes.every(Boolean) ? '入る' : goes.some(Boolean) ? 'どちらも' : '入らない'
    }
    drawLens('値段.js', 1, 13, { visited, pills })
    return a()
  }
  quiz(alive, {
    reset,
    choices: [
      { label: 'どんな注文でも', right: false, play: follow({}), why: '値が決まっていないので、if のたびに道が2つに分かれます。分かれた先も全部読むことになります。' },
      {
        label: 'からあげ弁当を2個',
        right: false,
        play: follow({ 個数: '2' }),
        why: '受け取り方とクーポンが決まっていないので、まだ道が分かれます。1件とは、値を全部決めた注文のことです。',
      },
      {
        label: '2個・店で受け取り・クーポンなし',
        right: true,
        play: follow(FIRST),
        why: '値が全部決まっているので、if のたびに進む道が1つに決まります。通らない道は読みません。',
      },
    ],
    answer: '答えは「2個・店で受け取り・クーポンなし」でした。',
    nextLabel: 'この1件に付いていく',
  })
}

/** 3. 1本だけたどり、運んでいる値の形が変わる所に印を付ける */
const STOP_WHY = [
  '',
  '入力は名前も中身もそのまま注文.js に渡りました。ここでは個数が空かどうかを見ただけです。',
  "個数が文字の '2' から数の 2 に変わりました。名前も「入力」から「注文」になります。",
  `「値段を計算」は、${term('local', '関数の中だけの変数')}「合計」で金額を計算して返すだけです。注文の中身はここでは変わりません。`,
  '返ってきた 960 が注文の「合計」に入りました。欄が1つ増えます。',
  '注文の中身を写し、受け付けた時刻を足して「行」ができました。',
  '合計が 5000 円より少ないので、「確認」の欄は足されません。行はそのままの形で DB に書き込まれます。',
  'DB から返ってきたのは注文番号だけです。それを文字につないで、返事の文字ができました。',
]
function walk() {
  drawMap()
  drawApp(appValues(FIRST))
  pins = []
  const stops = road1.stops
  let at = 1
  const upto = (n: number) => road1.visits.slice(0, n)
  const lensFor = (s: Stop, tag: string) => {
    const f = file(s.file)
    const visited = new Set(road1.visits.filter((l) => l.file === s.file).map((l) => l.line))
    // その関数の始めから終わりまで(画面.js は、押されたときの手順)
    const head = Math.min(...s.lines)
    let from = head
    while (from > 0 && !/^(\s*function |\S.*=> \{$)/.test(f.lines[from].code)) from -= 1
    let to = Math.max(...s.lines)
    while (to < f.lines.length - 1 && !/^[})]/.test(f.lines[to].code)) to += 1
    // 背の低い画面でも収まるよう、光らせる行のまわりだけを出す
    from = Math.max(from, head - 1)
    to = Math.min(to, Math.max(...s.lines) + 1)
    drawLens(s.file, from, to, { now: s.lines, visited, tag })
  }
  const showStop = () => {
    const s = stops[at]
    const done = upto(stops[at - 1].upto)
    clearPaint('on1', 'now')
    paint(done, 'on1')
    paint(s.lines.map((line) => ({ file: s.file, line })), 'now')
    threads = [{ locs: done, cls: 'r1' }]
    drawThreads()
    setMeter(readCount(linesOn([done]).size))
    lensFor(s, tagHtml('今の値', s.before.name, s.before.shape))
    say(MISSION.walk)
    const ask = document.createElement('p')
    ask.className = 'ta-ask'
    ask.textContent = 'ここを通ると、値の形は変わりますか？'
    setControls(
      { label: '形が変わる', run: () => answer(true) },
      { label: '変わらない', run: () => answer(false) },
    )
    controls.prepend(ask)
    keepInView()
  }
  const answer = (changed: boolean) => {
    const s = stops[at]
    voice.innerHTML = ''
    const done = upto(s.upto)
    paint(done, 'on1')
    threads = [{ locs: done, cls: 'r1' }]
    if (s.changed) pins.push(pinOf(s, pins.length))
    drawThreads()
    setMeter(readCount(linesOn([done]).size))
    const changes = diff(s.before.shape, s.after.shape)
    lensFor(s, tagHtml(s.changed ? '形が変わった' : '形は同じ', s.after.name, s.after.shape, changes, s.changed ? 'changed' : 'same'))
    if (s.file === '保存.js' && s.lines.includes(5)) drawDb([{ fields: road1.row! }])
    const last = at === stops.length - 1
    if (last) {
      const all = road1.visits
      paint(all, 'on1')
      threads = [{ locs: all, cls: 'r1' }]
      drawThreads()
      setMeter(readCount(first1.size))
      drawApp(appValues(FIRST), { reply: road1.reply })
    }
    at += 1
    setControls(last ? { label: '今の形を答えてみる', run: next } : { label: '次の所へ', run: showStop })
    tell(`${verdict(changed === s.changed)}${STOP_WHY[at - 1]}`)
  }
  // 最初の形は、画面で作ったときの形。ここに①の印を付けてから、歩き始める
  pins = [pinOf(stops[0], 0)]
  showStop()
}

/** 4. 今、その値は、どんな形か */
function shapeNow(alive: Alive) {
  const s5 = road1.stops[5] // 保存.js で「行」を作る所
  const reset = () => {
    drawMap()
    drawApp(appValues(FIRST), { reply: road1.reply })
    paint(road1.visits, 'on1')
    paint([{ file: '保存.js', line: 1 }], 'now')
    threads = [{ locs: road1.visits, cls: 'r1' }]
    pins = allPins()
    drawThreads()
    setMeter(readCount(first1.size))
    drawDb([])
    drawLens('保存.js', 0, 6, { now: [1], tag: tagHtml('この行で', '注文', null) })
  }
  reset()
  say(MISSION.shape)
  const real = s5.before.shape
  const pickShape = (shape: Shape) => async (a: Alive) => {
    const mine = shape.kind === 'fields' ? [...shape.fields, ['受付', '12:05'] as [string, string]] : []
    const truth = real.kind === 'fields' ? [...real.fields, ['受付', '12:05'] as [string, string]] : []
    const wrongKeys = diff({ kind: 'fields', fields: mine }, { kind: 'fields', fields: truth })
    drawLens('保存.js', 0, 6, {
      now: [1],
      tag:
        tagHtml('あなたの答え', '注文', shape, diff(real, shape), 'mine', missing(shape, real)) +
        tagHtml('DB に入った行', '行', { kind: 'fields', fields: truth }, wrongKeys, 'truth'),
    })
    if (!(await pause(250, a))) return false
    drawDb([{ fields: truth }])
    return a()
  }
  const at = (i: number) => road1.stops[i].after.shape
  quiz(alive, {
    reset,
    choices: [
      {
        label: "個数 '2'・合計なし",
        right: false,
        play: pickShape(at(0)),
        why: 'それは画面で作ったときの形(①)です。そのあと②で個数が数になり、③で合計が足されたので DB の行には合計が入っています。',
      },
      {
        label: '個数 2・合計なし',
        right: false,
        play: pickShape(at(2)),
        why: 'それは②のあとの形です。③で「値段を計算」から返ってきた合計が足されたので DB の行には合計が入っています。',
      },
      {
        label: '個数 2・合計 960',
        right: true,
        play: pickShape(at(4)),
        why: '②で個数が数になり、③で合計が足されたあとの形です。印を順に見ていけば、今の形が言えます。',
      },
    ],
    answer: '答えは「個数 2・合計 960」でした。',
    nextLabel: '2件目の注文をたどる',
  })
  // 「この行」が操作の裏に隠れないようにする
  showOnEnter(() => lens.querySelector('.now'))
}

/** 5. 2本目は、どこで分かれるか */
function secondRoad(alive: Alive) {
  const candidates: { at: Loc; label: string }[] = [
    { at: { file: '注文.js', line: 4 }, label: '① 個数を数にする所' },
    { at: { file: '値段.js', line: 3 }, label: '② 5個以上かを見る所' },
    { at: { file: '保存.js', line: 2 }, label: '③ 5000円以上かを見る所' },
  ]
  const reset = () => {
    drawMap()
    drawApp(appValues(SECOND))
    paint(road1.visits, 'on1')
    threads = [{ locs: road1.visits, cls: 'r1' }]
    pins = candidates.map((c, i) => ({ at: c.at, label: String(i + 1), cls: 'cand' }))
    drawThreads()
    drawDb([{ fields: road1.row! }])
    setMeter('')
    lens.hidden = true
  }
  reset()
  say(MISSION.second)
  const two = road2.visits.map(key)
  const go = (c: { at: Loc }) => async (a: Alive) => {
    const end = two.indexOf(key(c.at))
    const part = road2.visits.slice(0, end + 1)
    const full = c.at.file === '値段.js'
    const drawn = full ? road2.visits : part
    if (!(await pause(250, a))) return false
    threads = [{ locs: road1.visits, cls: 'r1' }, { locs: drawn, cls: 'r2' }]
    const fresh = drawn.filter((l) => !first1.has(key(l)))
    paint(drawn, 'on2')
    paint([c.at], 'now')
    drawThreads()
    setMeter(`新しく読んだ行 <b>${new Set(fresh.map(key)).size}</b>`)
    const visited = new Set(drawn.filter((l) => l.file === c.at.file).map((l) => l.line))
    const f = file(c.at.file)
    let from = c.at.line
    while (from > 0 && !/^\s*function /.test(f.lines[from].code)) from -= 1
    let to = c.at.line
    while (to < f.lines.length - 1 && !/^}/.test(f.lines[to].code)) to += 1
    drawLens(c.at.file, from, full ? to : c.at.line, { now: [c.at.line], visited })
    if (full) {
      drawDb([{ fields: road1.row! }, { fields: road2.row!, cls: 'second' }])
      drawApp(appValues(SECOND), { reply: road2.reply })
    }
    return a()
  }
  quiz(alive, {
    reset,
    choices: [
      { label: candidates[0].label, right: false, play: go(candidates[0]), why: 'ここでは個数が 6 になるだけで、通る行は1件目と同じです。' },
      {
        label: candidates[1].label,
        right: true,
        play: go(candidates[1]),
        why: '6個は5個以上なので、1件目では通らなかった「200 円引く」行に入ります。新しく読むのはその1行だけで、ほかは1件目の道をそのまま使えます。',
      },
      { label: candidates[2].label, right: false, play: go(candidates[2]), why: '6個でも合計は 2680 円です。5000 円より少ないので、ここも1件目と同じ道を進みます。' },
    ],
    answer: '答えは「② 5個以上かを見る所」でした。',
    nextLabel: 'まとめ',
  })
}

/** 6. まとめ */
function summary() {
  drawMap()
  drawApp()
  paint(road1.visits, 'on1')
  paint(road2.visits.filter((l) => !first1.has(key(l))), 'on2')
  threads = [{ locs: road1.visits, cls: 'r1' }, { locs: road2.visits, cls: 'r2' }]
  pins = allPins()
  drawThreads()
  setMeter('')
  lens.hidden = true
  say(MISSION.summary)
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
  // 背の低い画面でも、聞いてみる2つの問いが見えるようにする
  showOnEnter(() => ending.querySelector('q'))
}

const flow = createScenes([whereToStart, whichOne, walk, shapeNow, secondRoad, summary], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    controls.replaceChildren()
    ending.hidden = true
    lens.hidden = true
    threads = []
    pins = []
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})
const next = () => flow.next()

flow.go(0)
