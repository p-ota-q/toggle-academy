import { $, calm, pace, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, type Alive } from '../../shared/scenes.ts'
import { verdict } from '../../shared/verdict.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { FIRST_CAKES, PAGE, cakeName, linked, plan, viewOf, type Request, type View } from './page.ts'

const mission = $('#mission')
const voice = $('#voice')
const ask = $('#ask')
const choices = $('#choices')
const phone = $('#phone')
const screen = $('#screen')
const address = $('#address')
const phoneName = $('#phone-name')
const counter = $('#count')
const wire = $('#wire')
const sheet = $('#sheet')
const extra = $<HTMLDetailsElement>('#extra')
const extraQ = $('#extra-q')
const extraBody = $('#extra-body')
const panel = $('#panel')
const stage = $('#stage')
const ending = $('#ending')
const more = $<HTMLDetailsElement>('#more')

/* ---- 言葉 ---- */

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

addTerms({
  browser: {
    title: 'ブラウザ',
    body: '<p>Chrome や Safari のような、Web のページを見るためのアプリです。サーバーにリクエストを送り、届いたものを組み立てて画面に出します。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>リクエストを待ち、レスポンスを返すプログラムや機械です。ここではケーキ屋のページや写真を持っていて、頼まれたものを1つずつ返します。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>ブラウザからサーバーに送る「これをください」という頼みです。ほしいものを / や style.css のような名前で書きます。/ はページ本体のことです。</p>',
  },
  response: {
    title: 'レスポンス',
    body: '<p>サーバーからブラウザへの返事です。うまくいったかどうかを表すステータスコード(200 など)と、頼まれた中身が入っています。1つのリクエストに、レスポンスは1つです。</p>',
  },
  http: {
    title: 'HTTP',
    body: '<p>ブラウザとサーバーがやりとりするときの決まりです。リクエストを送るのはいつもブラウザで、サーバーは届いたリクエストに1つずつレスポンスを返します。アドレスの最初の https も、この決まりの名前です(s は中身を暗号にして送る形という意味です)。</p>',
  },
  html: {
    title: 'HTML',
    body: '<p>ページの文字と、その並びを書いたものです。「ここにこの写真」「見た目はこのファイル」のように、ほかに要るものの<strong>名前</strong>も書いてあります。<strong>写真そのものは HTML の中に入っていません。</strong></p>',
  },
  status: {
    title: 'ステータスコード',
    body: '<p>レスポンスの最初に付く、結果を表す番号です。200 は「成功」、404 は「頼まれたものがサーバーに見つからない」という意味です。</p>',
  },
  devtools: {
    title: '開発者ツール',
    body: '<p>ブラウザに入っている、作る人のための道具です。PC のブラウザで開いて「ネットワーク(Network)」を選ぶと、ページを開いたときのリクエストが1行ずつ並びます。</p>',
  },
  'line-h1': {
    title: escape('<h1>ケーキのお店</h1>'),
    body: '<p>見出しの文字です。文字は HTML の中に入っているので、新しくリクエストしなくても出せます。</p>',
  },
  'line-link': {
    title: escape('<link href="style.css">'),
    body: '<p>「見た目は style.css に書いてあります」という行です。ブラウザはこれを読んで style.css をリクエストします。色や大きさ、並び方は、このファイル(CSS)で決まります。</p>',
  },
  'line-script': {
    title: escape('<script src="shop.js">'),
    body: '<p>「動きは shop.js に書いてあります」という行です。ボタンを押したときの動きなどを書いた JavaScript のファイルをリクエストします。</p>',
  },
  'line-logo': {
    title: escape('<img src="logo.png">'),
    body: '<p>「ここに logo.png の絵」という行です。HTML にあるのは絵の名前だけで、絵そのものは別にリクエストします。</p>',
  },
  'line-cake': {
    title: escape('<img src="cake01.jpg">'),
    body: '<p>ケーキの写真の行です。同じ形の行が cake25.jpg まで続き、1行ごとに1回リクエストします。</p>',
  },
  'line-map': {
    title: escape('<img src="map.png">'),
    body: '<p>お店の地図の絵です。これも1回リクエストします。</p>',
  },
})


/* ---- スマホの画面。どの頼みに返事が来たか(View)だけで描く ---- */

function pageHtml(v: View) {
  if (v.mode === 'blank') return ''
  if (v.mode === 'wait') return '<span class="dots">…</span>'
  if (v.mode === 'notfound') return '<p class="nf"><b>404</b>見つかりません</p>'
  const img = (name: string, kind: string, color = '') => `<span class="img ${kind} ${v.images[name]}"${color ? ` style="--c:${color}"` : ''}></span>`
  const cakes = linked(v.count).filter((r) => r.name.startsWith('cake'))
  return `<div class="top">${img('logo.png', 'logo')}<b class="shop">ケーキのお店</b></div>
    <p class="today">今日のケーキ</p>
    <div class="grid">${cakes.map((c) => img(c.name, 'cake', c.color)).join('')}</div>
    ${img('map.png', 'map')}`
}

function describe(v: View) {
  if (v.mode === 'blank') return 'まだ何も出ていません'
  if (v.mode === 'wait') return '返事を待っています'
  if (v.mode === 'notfound') return '「404 見つかりません」と出ています'
  const cakes = linked(v.count).filter((r) => r.name.startsWith('cake'))
  const shown = cakes.filter((c) => v.images[c.name] === 'ok')
  const broken = cakes.filter((c) => v.images[c.name] === 'broken').map((c) => c.label)
  return `ケーキ屋のページです。${v.styled ? '色と並びがあります' : '色も並びもなく、文字と絵が詰めて並んでいます'}。ケーキの写真は ${cakes.length} 枚中 ${shown.length} 枚出ています${broken.length ? `。出ていない写真は${broken.join('、')}です` : ''}`
}

function paint(box: HTMLElement, v: View) {
  box.className = `screen ${v.mode} ${v.styled ? 'styled' : 'plain'}`
  box.innerHTML = pageHtml(v)
  box.setAttribute('aria-label', describe(v))
}
function drawPhone(v: View) {
  paint(screen, v)
  address.textContent = v.mode === 'blank' ? '' : 'cake.example'
}

/* ---- 右側の紙。届いた HTML、頼みの記録、連絡 ---- */

interface Line { key: string; code: string; res: string[] }
const LINES: Line[] = [
  { key: 'line-h1', code: '<h1>ケーキのお店</h1>', res: [] },
  { key: 'line-link', code: '<link href="style.css">', res: ['style.css'] },
  { key: 'line-script', code: '<script src="shop.js">', res: ['shop.js'] },
  { key: 'line-logo', code: '<img src="logo.png">', res: ['logo.png'] },
  { key: 'line-cake', code: '<img src="cake01.jpg">', res: Array.from({ length: FIRST_CAKES }, (_, i) => cakeName(i)) },
  { key: 'line-map', code: '<img src="map.png">', res: ['map.png'] },
]

function drawPaper() {
  const rows = LINES.map((l, i) => {
    const line = `<div class="line ta-term-host" data-line="${i}">${term(l.key, escape(l.code))}<span class="mark"></span></div>`
    return l.key === 'line-cake' ? `${line}<div class="line etc">⋮ cake25.jpg まで同じ形の行があと24行</div>` : line
  })
  sheet.dataset.mode = 'paper'
  sheet.innerHTML = `<p class="sheet-title">届いた ${term('html', 'HTML')}</p><div class="paper">${rows.join('')}</div>`
  markPaper([])
}

/** 頼んだものに印を付ける。今読んでいる行を光らせる */
function markPaper(done: Request[], reading?: string) {
  const got = new Map(done.map((r) => [r.res.name, r.status]))
  LINES.forEach((l, i) => {
    const li = sheet.querySelector<HTMLElement>(`[data-line="${i}"]`)
    const mark = li?.querySelector<HTMLElement>('.mark')
    if (!li || !mark) return
    const now = Boolean(reading && l.res.includes(reading))
    // 背の低い画面では紙がスクロールするので、今読んでいる行を見えるところへ送る(ページ全体は動かさない)
    if (now && !li.classList.contains('reading')) sheet.scrollTop = Math.max(0, li.offsetTop - sheet.clientHeight / 3)
    li.classList.toggle('reading', now)
    if (!l.res.length) {
      mark.textContent = '文字'
      mark.className = 'mark text'
      return
    }
    const ok = l.res.filter((n) => got.get(n) === 200).length
    const ng = l.res.filter((n) => got.get(n) === 404).length
    if (l.res.length > 1) mark.textContent = ok || ng ? `${ok}/${l.res.length}` : 'まだ'
    else mark.textContent = ok ? '✓' : ng ? '404' : 'まだ'
    mark.className = `mark ${ng ? 'ng' : ok === l.res.length ? 'ok' : ok ? 'part' : 'yet'}`
  })
}

const rowHtml = (r: Request, n: number) =>
  `<li class="row ${r.status === 200 ? 'ok' : 'ng'}" data-res="${r.res.name}"><span class="n">${n}</span><span class="name">${r.res.name === PAGE.name ? '/(ページ)' : r.res.name}</span><span class="st">${r.status}</span></li>`

function drawLog(done: Request[], top = '') {
  sheet.dataset.mode = 'log'
  sheet.innerHTML = `${top}<p class="sheet-title">リクエストの記録 <span class="small">${term('status', 'ステータスコード')}</span></p><ol class="log">${done.map((r, i) => rowHtml(r, i + 1)).join('')}</ol>`
}
/** 届いた返事を、頼んだ順に並べる。番号は、何回目の頼みか(返事が届いた順ではない) */
function fillLog(done: Request[], order: Map<string, number>) {
  const sorted = [...done].sort((a, b) => order.get(a.res.name)! - order.get(b.res.name)!)
  $('.log', sheet).innerHTML = sorted.map((r) => rowHtml(r, order.get(r.res.name)! + 1)).join('')
  sheet.scrollTop = sheet.scrollHeight
}
/** 記録の中の1行を光らせて、見えるところまで送る(ページ全体はスクロールしない) */
function pointRow(name: string) {
  const row = sheet.querySelector<HTMLElement>(`.row[data-res="${name}"]`)
  if (!row) return
  row.classList.add('hit')
  sheet.scrollTop = row.offsetTop - sheet.clientHeight / 2
}

const bubble = (who: 'guest' | 'shop' | 'server', text: string) => `<p class="bubble ${who}"><b>${{ guest: 'お客さん', shop: 'お店の人', server: 'サーバー' }[who]}</b>${text}</p>`
function drawTalk(...bubbles: string[]) {
  sheet.dataset.mode = 'talk'
  sheet.innerHTML = bubbles.join('')
}

/* ---- 頼みと返事が、線の上を行き来する ---- */

type Live = () => boolean
let token = 0
/** 答えを選び直したら、前の動きを止める */
const fresh = (alive: Alive): Live => {
  const my = ++token
  return () => alive() && my === token
}
const pause = (ms: number, live: Live) => new Promise<boolean>((done) => setTimeout(() => done(live()), ms * pace))

const LANE = (i: number) => wire.children[i % wire.children.length] as HTMLElement
const SHORT: Record<string, string> = { css: '見た目', js: '動き', html: 'HTML', img: '絵' }

/** 1つの頼みが行って、返事が戻る。動きを減らしているときは、点を動かさず、線の色を変えるだけにする */
async function travel(r: Request, lane: number, ms: number, dot: boolean, live: Live) {
  if (calm) {
    wire.dataset.flash = r.status === 200 ? 'ok' : 'ng'
    const ok = await pause(ms, live)
    delete wire.dataset.flash
    return ok
  }
  const chip = document.createElement('span')
  chip.className = dot ? 'chip dot' : 'chip'
  chip.textContent = dot ? '' : r.res.name === PAGE.name ? 'ページ' : r.res.name
  LANE(lane).append(chip)
  const go = (from: number, to: number) => chip.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: ms, easing: 'ease-in-out', fill: 'forwards' })
  const far = Math.max(0, wire.clientWidth - chip.offsetWidth)
  go(0, far)
  if (!(await pause(ms, live))) {
    chip.remove()
    return false
  }
  chip.classList.add(r.status === 200 ? 'ok' : 'ng')
  if (!dot) chip.textContent = r.status === 200 ? SHORT[r.res.kind] : '404'
  go(far, 0)
  const ok = await pause(ms, live)
  chip.remove()
  return ok
}

interface Load {
  live: Live
  cakes?: number
  /** すでに届いている分(ページ本体など)。そこから続ける */
  start?: Request[]
  /** 記録に1行ずつ足す */
  log?: boolean
  paper?: boolean
  /** 答えを比べるための早送り */
  quick?: boolean
  /** 返事が届くたびに描く画面。描かないときは null */
  phone?: ((v: View) => void) | null
}

/** 頼みを順に送る。ページ本体の返事を待ってから、HTML に書いてあるものを続けて頼む。見た目の返事が来たら、画面を出す */
async function load(reqs: Request[], o: Load) {
  const count = o.cakes ?? FIRST_CAKES
  const done: Request[] = [...(o.start ?? [])]
  const draw = o.phone === undefined ? drawPhone : o.phone
  const speed = o.quick ? 0.5 : 1
  const order = new Map(reqs.map((r, i) => [r.res.name, i]))
  const arrive = (r: Request) => {
    done.push(r)
    counter.textContent = String(done.length)
    if (o.log) fillLog(done, order)
    if (o.paper) markPaper(done)
    draw?.(viewOf(done, count, false))
  }
  const send = async (r: Request, lane: number, ms: number, dot = false) => {
    if (o.paper) markPaper(done, r.res.name)
    if (!(await travel(r, lane, ms * speed, dot, o.live))) return false
    arrive(r)
    return true
  }
  const rest = reqs.filter((r) => !done.some((d) => d.res.name === r.res.name))
  if (calm) {
    // 点は動かさない。結果は、ふつうの動きより早く出す(W31)
    for (const r of rest) if (!(await send(r, 0, r.res.name.startsWith('cake') ? 20 : 60))) return false
  } else {
    const page = rest.find((r) => r.res === PAGE)
    if (page && !(await send(page, 0, 420))) return false
    const css = rest.find((r) => r.res.name === 'style.css')
    if (css && !(await send(css, 0, 420))) return false
    const others = rest.filter((r) => r !== page && r !== css)
    // ブラウザは、いくつもの頼みを同時に送る。写真は数が多いので、小さな点にして、続けて送る
    let at = 0
    const runs = others.map(async (r, i) => {
      const cake = r.res.name.startsWith('cake')
      const delay = at
      at += cake ? 70 : 150
      if (!(await pause(delay * speed, o.live))) return false
      return send(r, i, cake ? 300 : 420, cake)
    })
    if (!(await Promise.all(runs)).every(Boolean)) return false
  }
  if (!o.live()) return false
  draw?.(viewOf(done, count, true))
  if (o.paper) markPaper(done)
  return true
}

/* ---- 操作 ---- */

interface Choice { label: string; run: () => void; quiet?: boolean; wide?: boolean; pick?: boolean }
let picked = ''
function setChoices(list: Choice[], question = '') {
  ask.textContent = question
  choices.replaceChildren(
    ...list.map(({ label, run, quiet, wide, pick }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      if (quiet) b.classList.add('quiet')
      if (wide) b.classList.add('wide')
      if (pick) b.setAttribute('aria-pressed', String(picked === label))
      b.onclick = run
      return b
    }),
  )
}
/** 答えのボタンを、選んだものだけ押した見た目にする。ボタンは作り直さない */
function press(label: string) {
  picked = label
  choices.querySelectorAll('button[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === label)))
}
const once = (label: string) => new Promise<void>((done) => setChoices([{ label, run: done, wide: true }]))
const next = (): Choice => ({ label: '次へ', run: flow.next })

/** 「答えを見る」で出したときは、○ 正解 ではなく「答え」の札を付ける */
const mark = (right: boolean, shown: boolean) => (shown ? '<b class="answer-tag">答え</b>' : verdict(right))

/** 理由や結果は、変わった絵のすぐ下に出す。下に貼りついた操作の裏に隠れたら、見えるところまで送る */
const say = (text: string) => {
  closeTerms()
  voice.innerHTML = text
  revealAbove(voice, panel)
}
/** 理由のあとに、読みたい人だけが開く補足 */
const aside = (body: string, question = 'もう少し詳しく') => {
  extraQ.textContent = question
  extraBody.innerHTML = body
  extra.open = false
  extra.hidden = false
}

/** 場面の始めの状態。戻ったときも、ここから作り直す */
function setup(o: { phone: View; who?: string; count?: number; layout?: 'stage' | 'ending' }) {
  token += 1
  closeTerms()
  phone.classList.remove('glow')
  picked = ''
  wire.querySelectorAll('.chip').forEach((c) => c.remove())
  delete wire.dataset.flash
  drawPhone(o.phone)
  phoneName.textContent = o.who ?? 'お客さんのスマホ'
  counter.textContent = String(o.count ?? 0)
  sheet.replaceChildren()
  sheet.dataset.mode = ''
  sheet.scrollTop = 0
  extra.hidden = true
  extra.open = false
  extraBody.innerHTML = ''
  mission.innerHTML = ''
  voice.innerHTML = ''
  setChoices([])
  const end = o.layout === 'ending'
  stage.hidden = end
  ending.hidden = !end
  more.hidden = !end
  more.open = false
}

const blank = (): View => viewOf([], FIRST_CAKES, true)
const waiting = (): View => viewOf(plan().slice(0, 1), FIRST_CAKES, false)
const full = (cakes = FIRST_CAKES, missing: string[] = []) => viewOf(plan(cakes, new Set(missing)), cakes, true)

/* ---- 場面 ---- */

/** 上の文。高さを、いちばん長い文に合わせておく(絵が上下に跳ばない。W37) */
const MISSION = {
  open: `スマホの${term('browser', 'ブラウザ')}で、ケーキ屋のページを開きます。`,
  count: 'ブラウザは届いた HTML を上から読みます。ページが全部出るまでに、リクエストを何回送るでしょう？',
  ask: 'お客さんから連絡が来ました。作ったあなたは、最初に何を聞きますか？',
  guess: '別のお客さんから届いた画面です。どのリクエストが失敗すると、こうなるでしょう？',
  added: 'お店の人がサーバーにケーキを1つ足しました。開いたままのお客さんの画面はどうなりますか？',
  ending: '画面の一部が欠けていたら',
}
steadyText(mission, Object.values(MISSION))

const flow = createScenes(
  [
    /* 1. 1回頼んで、1回返る */
    async (alive) => {
      setup({ phone: blank() })
      mission.innerHTML = MISSION.open
      phone.classList.add('glow')
      await once('ページを開く')
      phone.classList.remove('glow')
      const live = fresh(alive)
      setChoices([])
      address.textContent = 'cake.example'
      if (!(await load(plan().slice(0, 1), { live, phone: () => drawPhone(waiting()) }))) return
      drawPaper()
      say(`ブラウザが${term('request', 'リクエスト')}を1回送り、${term('server', 'サーバー')}から${term('response', 'レスポンス')}が1つ届きました。中身は ${term('html', 'HTML')} です。`)
      aside(`リクエストを1回送ると、レスポンスが1回返ります。このやりとりの決まりを ${term('http', 'HTTP')} と言います。`)
      setChoices([next()])
    },

    /* 2. 届いた HTML に書いてあるものを、続けて頼む */
    (alive) => {
      const start = () => {
        setup({ phone: waiting(), count: 1 })
        drawPaper()
      }
      start()
      mission.textContent = MISSION.count
      let solved = false
      const RESULT: Record<number, [boolean, string]> = {
        1: [false, 'HTML の1回だけでは、出るのは文字だけです。見た目も写真も、別にリクエストするものです。'],
        3: [false, '見た目は出ますが、写真は1枚も届きません。写真は1枚ごとに別のリクエストです。'],
        30: [true, 'HTML に書いてあるものを1つずつリクエストして、1ページで30回になりました。'],
      }
      const answer = async (n: number, label: string, shown = false) => {
        const live = fresh(alive)
        sheet.scrollTop = 0
        counter.textContent = '1'
        drawPhone(waiting())
        markPaper(plan().slice(0, 1))
        extra.hidden = true
        press(label)
        say('ブラウザが HTML を上から読んでいます。')
        if (!(await load(plan(FIRST_CAKES, new Set(), n), { live, start: plan().slice(0, 1), paper: true }))) return
        const [right, why] = RESULT[n]
        solved ||= right
        say(`${mark(right, shown)}${why}`)
        if (right) aside('写真や見た目のファイルは、ほかのページでも使い回せるように別のファイルになっています。ブラウザはいくつも同時にリクエストを送るので、30回でもふつうはすぐに終わります。', '1つにまとめて送らないのはなぜ？')
        show()
      }
      const show = () =>
        setChoices([
          { label: '1回で終わり', run: () => void answer(1, '1回で終わり'), pick: true },
          { label: '3回', run: () => void answer(3, '3回'), pick: true },
          { label: '30回', run: () => void answer(30, '30回'), pick: true },
          solved ? next() : { label: '答えを見る', run: () => void answer(30, '30回', true), quiet: true },
        ])
      show()
    },

    /* 3. 文字は出たのに、写真が1枚だけ無い。最初に何を聞くか */
    (alive) => {
      const BROKEN = 'cake03.jpg'
      const start = () => {
        setup({ phone: full(FIRST_CAKES, [BROKEN]), count: 30 })
        drawTalk(bubble('guest', 'モンブランの写真だけ出ません'))
      }
      start()
      mission.textContent = MISSION.ask
      let solved = false
      const answer = async (i: number, label: string, shown = false) => {
        start()
        const live = fresh(alive)
        mission.textContent = MISSION.ask
        show()
        press(label)
        if (i === 0) {
          say('サーバーの様子を見ています。')
          if (!(await pause(calm ? 250 : 600, live))) return
          drawTalk(bubble('guest', 'モンブランの写真だけ出ません'), bubble('server', '動いています'))
          say(`${verdict(false)}サーバーは動いていました。止まっていたら、文字もほかの写真も出ません。`)
        } else if (i === 1) {
          say('お客さんがページを開き直しています。')
          counter.textContent = '0'
          drawPhone(blank())
          if (!(await load(plan(FIRST_CAKES, new Set([BROKEN])), { live, quick: true }))) return
          drawTalk(bubble('guest', 'モンブランの写真だけ出ません'), bubble('guest', '開き直しても出ません'))
          say(`${verdict(false)}開き直しても同じところが欠けます。失敗するリクエストは毎回同じです。`)
        } else {
          drawLog(plan(FIRST_CAKES, new Set([BROKEN])))
          pointRow(BROKEN)
          screen.querySelectorAll('.img.broken').forEach((t) => t.classList.add('hit'))
          solved = true
          say(`${mark(true, shown)}30回のうち、7回目の cake03.jpg だけレスポンスが 404(見つかりません)でした。ほかは 200 です。`)
          aside(`この記録は、ブラウザの${term('devtools', '開発者ツール')}で見られます。404 は写真の置き忘れや、名前の打ち間違いで起きます。`)
          show()
        }
      }
      const QUESTIONS = ['サーバーが止まっていませんか？', 'もう一度開いてみてください', 'どのリクエストが失敗しましたか？']
      const show = () =>
        setChoices([
          ...QUESTIONS.map((q, i) => ({ label: q, run: () => void answer(i, q), pick: true })),
          solved ? next() : { label: '答えを見る', run: () => void answer(2, QUESTIONS[2], true), quiet: true },
        ])
      show()
    },

    /* 4. 画面の欠け方から、失敗した頼みを当てる */
    (alive) => {
      const start = () => {
        setup({ phone: full(FIRST_CAKES, ['style.css']), count: 30, who: 'お客さんの画面' })
        sheet.dataset.mode = 'repro'
        sheet.innerHTML = '<p class="sheet-title">選んだリクエストをここで失敗させます</p><div class="repro" id="repro"><div class="mini"><div class="screen blank"></div></div><p class="repro-say" id="repro-say"></p></div>'
      }
      start()
      mission.textContent = MISSION.guess
      let solved = false
      const PICKS = [
        { name: PAGE.name, label: 'ページ本体(/)', right: false, why: 'ページ本体が届かないと、ほかに何をリクエストすればいいかも分かりません。リクエストは1回で終わり、ページは出ません。' },
        { name: 'style.css', label: 'style.css(見た目)', right: true, why: '見た目は、style.css の1回で全部届きます。それが失敗すると、色と並びが全部なくなります。' },
        { name: 'cake01.jpg', label: 'cake01.jpg(写真)', right: false, why: '写真のリクエストが失敗しても、欠けるのはその1枚だけです。お客さんの画面では、見た目が全部なくなっています。' },
      ]
      const answer = async (i: number, shown = false) => {
        const p = PICKS[i]
        start()
        const live = fresh(alive)
        mission.textContent = MISSION.guess
        show()
        press(p.label)
        say(`${p.name === PAGE.name ? 'ページ本体' : p.name} を失敗させて開いてみます。`)
        const mini = $('#repro .screen', sheet)
        counter.textContent = '0'
        const reqs = plan(FIRST_CAKES, new Set([p.name]))
        if (!(await load(reqs, { live, quick: true, phone: (v) => paint(mini, v) }))) return
        $('#repro-say', sheet).innerHTML = `<b>${p.name === PAGE.name ? '/' : p.name}</b> が 404 だとこうなります`
        solved ||= p.right
        say(`${mark(p.right, shown)}${p.why}`)
        show()
      }
      const show = () =>
        setChoices(
          [
            ...PICKS.map((p, i) => ({ label: p.label, run: () => void answer(i), pick: true })),
            solved ? next() : { label: '答えを見る', run: () => void answer(1, true), quiet: true },
          ],
        )
      show()
    },

    /* 5. サーバーは、頼まれていないものを送れない */
    (alive) => {
      const NEW = FIRST_CAKES + 1
      const start = () => {
        setup({ phone: full(), count: 30 })
        drawLog(plan(), bubble('shop', `サーバーに${NEW}個目のケーキ(りんごのタルト)を足しました`))
      }
      start()
      mission.textContent = MISSION.added
      let solved = false
      const answer = async (i: number, label: string, shown = false) => {
        start()
        const live = fresh(alive)
        mission.textContent = MISSION.added
        show()
        press(label)
        if (i === 0) {
          say('そのまましばらく待ちます。')
          if (!(await pause(calm ? 250 : 900, live))) return
          sheet.insertAdjacentHTML('afterbegin', '<p class="later">5分後</p>')
          say(`${verdict(false)}5分たっても、画面も記録もそのままです。サーバーは、リクエストされていないものを自分からは送りません。`)
          aside('チャットのように、新しいものが向こうから届くアプリもあります。あれは、ブラウザが先にリクエストを送ってつながりを開いたままにしておく、別の仕組みです。')
        } else {
          say('お客さんがページを開き直しています。')
          counter.textContent = '0'
          drawPhone(blank())
          drawLog([], bubble('shop', `サーバーに${NEW}個目のケーキ(りんごのタルト)を足しました`))
          if (!(await load(plan(NEW), { live, cakes: NEW, log: true }))) return
          pointRow(cakeName(NEW - 1))
          solved = true
          say(`${mark(true, shown)}開き直すと、新しいリクエストに新しい HTML が返ります。${NEW}個目の写真もリクエストして、今度は31回です。`)
          show()
        }
      }
      const CHOICES = ['すぐに画面に増える', '開き直すまで変わらない']
      const show = () =>
        setChoices([
          ...CHOICES.map((c, i) => ({ label: c, run: () => void answer(i, c), pick: true })),
          solved ? next() : { label: '答えを見る', run: () => void answer(1, CHOICES[1], true), quiet: true },
        ])
      show()
    },

    /* 6. まとめ */
    () => {
      setup({ phone: blank(), layout: 'ending' })
      mission.textContent = MISSION.ending
      ending.innerHTML = `<q>「どのリクエストが失敗しましたか？」</q>
        <p>1ページは1回ではなく、何十回ものリクエストとレスポンスでできています。欠けたところには、失敗したリクエストがあります。</p>
        <ul>
          <li>リクエストを送るのは、いつもブラウザです。1回送ると、レスポンスが1回返ります(${term('http', 'HTTP')})。</li>
          <li>届いた HTML に書いてあるものを、続けて1つずつリクエストします。</li>
          <li>リクエストの記録は、ブラウザの${term('devtools', '開発者ツール')}の「ネットワーク」で見られます。</li>
        </ul>`
      const top = document.createElement('a')
      top.href = '../../index.html'
      top.textContent = 'トップへもどる'
      choices.append(top)
    },
  ],
  { onEnter: () => scrollTo({ top: 0, behavior: 'auto' }) },
)

flow.go(0)
