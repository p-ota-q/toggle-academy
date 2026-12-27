import { $, calm, pace, steadyText } from '../../shared/dom.ts'
import { clearHints } from '../../shared/hint.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { verdict } from '../../shared/verdict.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'

type Port = 443 | 5432
type Source = 'visitor' | 'home' | 'attacker'
/** その扉を、だれに向けて開けるか */
type Rule = 'nobody' | 'anyone' | 'home'
type Point = [x: number, y: number]

const RULES: Record<Rule, { name: string; code: string }> = {
  nobody: { name: '閉じている', code: '' },
  anyone: { name: 'だれでも', code: '0.0.0.0/0' },
  home: { name: '自分の家だけ', code: '203.0.113.7/32' },
}
const lets = (rule: Rule, source: Source) => rule === 'anyone' || (rule === 'home' && source === 'home')

const WALL_TOP = 160
const WALL_BOTTOM = 194
const DOOR_X: Record<Port, number> = { 443: 112, 5432: 272 }
const OTHER_DOORS = [18, 42, 66, 158, 181, 204, 227, 318, 342]
const SERVER_TOP = 292
const DB_TOP = 290
const COLOR: Record<Source, string> = { visitor: 'var(--visitor)', home: 'var(--home)', attacker: 'var(--attacker)' }

const map = $<SVGSVGElement>('#map')
const mission = $('#mission')
/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が上下に動かない(W37) */
const MISSION = [
  'お店のサイトを公開したのに、お客さんの画面は真っ白のままです。お客さんからの通信をサーバーまで届けてください。',
  'お客さんからの通信がサーバーまで届き、ページが表示されました。',
  '同じ扉から攻撃者の通信も入ってきました。',
  '攻撃者もアプリの前まで来ました。何を頼んでどうなるかを見てみましょう。',
  '扉では、お客さんと攻撃者を見分けられません。だから 443番はだれにでも開けておき、守りはアプリに任せます。',
  '自分の家から DB の中身を直接見たくなりました。家からの通信(緑の線)を DB まで届けてください。',
  'DB の中身が見られました！',
  '攻撃者の通信も DB に届いてしまいました。',
  '「この扉はだれに向けて開いていますか？」',
  `自分用に開けた扉が ${term('anyone', '0.0.0.0/0')}(だれでも)のままです。攻撃者を止めて、自分だけが DB を見られるようにしてください。`,
]
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
/** 理由の文が、下に貼りついた操作の裏に隠れているときだけ、隠れている分だけ送る(W27)。
 *  上の文や絵は、なるべく画面に残す。操作のボタンが変わると操作の欄の高さも変わるので、そのたびに見る */
let revealing = 0
const reveal = () => {
  // 同じ操作の中で何度呼ばれても、描く直前に1回だけ測って送る
  cancelAnimationFrame(revealing)
  revealing = requestAnimationFrame(() => {
    if (!voice.textContent) return
    const hidden = voice.getBoundingClientRect().bottom - (innerHeight - panel.offsetHeight - 8)
    if (hidden > 0) scrollBy({ top: hidden, behavior: calm ? 'auto' : 'smooth' })
  })
}
/** 理由や結果を、変わった絵のすぐ下に出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  reveal()
}

const phone = (x: number) => `<g class="phone" transform="translate(${x} 34)">
  <rect x="-13" y="-20" width="26" height="42" rx="5" fill="var(--ink)"/><rect class="screen" x="-10" y="-15" width="20" height="31" rx="1"/>
  <g class="page"><rect x="-10" y="-15" width="20" height="9" fill="var(--visitor)"/><rect x="-7" y="-2" width="14" height="6" fill="#ffb300"/><rect x="-7" y="7" width="9" height="3" fill="#9aa3b5"/></g></g>`
const door = (port: Port) => {
  const x = DOOR_X[port]
  return `<g id="d${port}"><rect class="wanted" x="${x - 33}" y="${WALL_TOP - 6}" width="66" height="46" rx="6" visibility="hidden"/>
    <rect class="hole" x="${x - 27}" y="${WALL_TOP}" width="54" height="34"/>
    <rect class="panel-door" x="${x - 27}" y="${WALL_TOP}" width="54" height="34"/>
  </g>`
}
/** 線の上に重ねる文字 */
const doorText = (port: Port) => {
  const x = DOOR_X[port]
  return `<g id="t${port}"><text class="number" x="${x}" y="${WALL_TOP + 23}">${port}</text>
    <text class="rule name" x="${x - 26}" y="${WALL_BOTTOM + 20}"></text><text class="rule code" x="${x - 26}" y="${WALL_BOTTOM + 35}"></text></g>`
}
map.innerHTML = `
  <rect x="-1000" y="${WALL_BOTTOM}" width="2360" height="${412 - WALL_BOTTOM}" fill="var(--ground)"/>
  <rect x="-1000" y="${WALL_TOP}" width="2360" height="${WALL_BOTTOM - WALL_TOP}" fill="var(--wall)"/>
  ${OTHER_DOORS.map((x) => `<rect x="${x - 8}" y="${WALL_TOP + 6}" width="16" height="28" rx="2" fill="#8a7793"/>`).join('')}
  ${door(443)}${door(5432)}
  <g id="rays"></g>
  <path class="ask-db" d="M150 358H236"/>
  ${doorText(443)}${doorText(5432)}
  ${phone(28)}${phone(64)}${phone(100)}<text x="64" y="72">お客さん</text>
  <g transform="translate(182 34)" fill="var(--attacker)"><path d="M0-22c15 0 19 14 19 26v18h-38V4c0-12 4-26 19-26z"/><path d="M-11-3Q0-15 11-3 9 9 0 10-9 9-11-3z" fill="#fff"/><circle cx="-4.5" cy="0" r="2.2"/><circle cx="4.5" cy="0" r="2.2"/></g><text x="182" y="72">攻撃者</text>
  <g transform="translate(300 34)"><path d="M-25 0 0-22 25 0h-6v22h-38V0z" fill="var(--home)"/><rect x="-6" y="6" width="12" height="16" fill="#fff"/></g><text x="300" y="72">自分の家</text>
  <text x="112" y="402">サーバー</text><text x="272" y="402">DB</text>
  <g transform="translate(112 0)"><rect x="-38" y="${SERVER_TOP}" width="76" height="92" rx="8" fill="var(--ink)"/>
    <rect x="-38" y="${SERVER_TOP}" width="76" height="26" rx="8" fill="#ffb300"/><text x="0" y="${SERVER_TOP + 18}">アプリ</text>
    <g fill="#8fa0c9"><rect x="-26" y="${SERVER_TOP + 40}" width="52" height="7" rx="3"/><rect x="-26" y="${SERVER_TOP + 54}" width="52" height="7" rx="3"/><rect x="-26" y="${SERVER_TOP + 68}" width="52" height="7" rx="3"/></g></g>
  <g class="db" id="db" stroke="var(--ink)" stroke-width="3" fill="#fff"><path d="M236 ${DB_TOP + 12}v68a36 12 0 0 0 72 0v-68"/><ellipse cx="272" cy="${DB_TOP + 12}" rx="36" ry="12"/><path d="M236 ${DB_TOP + 34}a36 12 0 0 0 72 0M236 ${DB_TOP + 57}a36 12 0 0 0 72 0" fill="none"/></g>
  <g class="talk" id="talk" visibility="hidden"><rect x="2" y="234" width="220" height="50" rx="10"/>
    <text class="ask" x="112" y="254" id="ask"></text><text class="answer" x="112" y="274" id="answer"></text></g>
  <g class="bubble" id="bubble" visibility="hidden"><rect x="196" y="246" width="152" height="26" rx="13"/><text x="272" y="263" id="tries"></text></g>`

/** 1本の線。通れるところまで伸びて、止められた場所で止まる */
class Ray {
  length = 0
  private points: Point[] = []
  private total = 0
  private readonly line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  private readonly tip = document.createElementNS('http://www.w3.org/2000/svg', 'circle')

  constructor(color: string, extra = '') {
    this.line.setAttribute('class', `ray ${extra}`.trim())
    this.line.style.stroke = color
    this.tip.setAttribute('class', 'end')
    this.tip.style.fill = color
    $('#rays').append(this.line, this.tip)
  }

  get arrived() {
    return this.length >= this.total
  }

  /** 道が同じまま先が開いたときは、今の先端から伸ばす。出発点か1つ目の角が変わったら引き直す */
  aim(points: Point[]) {
    const sameWay = String(points.slice(0, 2)) === String(this.points.slice(0, 2))
    this.points = points
    this.total = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0)
    this.length = sameWay ? Math.min(this.length, this.total) : 0
    if (calm) this.length = this.total
  }

  draw(seconds: number, speed: number, time: number) {
    this.tip.style.visibility = this.total ? 'visible' : 'hidden'
    this.length = Math.min(this.total, this.length + speed * seconds)
    let rest = this.length
    let d = `M${this.points[0]}`
    let tip = this.points[0]
    for (let i = 1; i < this.points.length && rest > 0; i++) {
      const [from, to] = [this.points[i - 1], this.points[i]]
      const size = Math.hypot(to[0] - from[0], to[1] - from[1])
      const part = Math.min(1, rest / size)
      tip = [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part]
      d += `L${tip}`
      rest -= size
    }
    this.line.setAttribute('d', d)
    if (!calm) this.line.style.strokeDashoffset = String(-time * 40)
    this.tip.setAttribute('cx', String(tip[0]))
    this.tip.setAttribute('cy', String(tip[1]))
    // 止まっている先端は、扉をたたくように脈打つ
    this.tip.setAttribute('r', String(this.arrived && !calm ? 5 + Math.sin(time * 9) * 1.6 : 5))
  }
}

const rules: Record<Port, Rule> = { 443: 'nobody', 5432: 'nobody' }
const goalOf = (port: Port): Point => [DOOR_X[port], port === 443 ? SERVER_TOP : DB_TOP]

/** 扉の設定だけで、どこまで届くかが決まる */
function route(source: Source, start: Point, port: Port, shift = 0): Point[] {
  const x = DOOR_X[port] + shift
  const path: Point[] = [start, [x, WALL_TOP]]
  if (lets(rules[port], source)) path.push([x, goalOf(port)[1]])
  return path
}

const visitors = [28, 64, 100].map((x, i) => ({ start: [x, 80] as Point, shift: (i - 1) * 8, ray: new Ray(COLOR.visitor) }))
const homeRay = new Ray(COLOR.home)
const attackRay = new Ray(COLOR.attacker)
const inside = new Ray(COLOR.visitor, 'inside')
let homeCalls = false

/* 攻撃者は、狙いを定めているのではなく、扉を端から順にたたき続けている */
const sweep: (number | Port)[] = [18, 42, 66, 443, 158, 181, 204, 227, 5432, 318, 342]
let sweepAt = 0
let sweepWait = 0
let tries = 0
/** アプリの場面では、攻撃者を 443 番に止めておく */
let holdAttacker = false
const ATTACKER: Point = [182, 80]
const isPort = (d: number): d is Port => d === 443 || d === 5432

function aimAttacker() {
  const target = sweep[sweepAt]
  if (!isPort(target)) return attackRay.aim([ATTACKER, [target, WALL_TOP]])
  attackRay.aim(route('attacker', ATTACKER, target, target === 443 ? 18 : -14))
}
const attackerIsAtDb = () => sweep[sweepAt] === 5432 && lets(rules[5432], 'attacker') && attackRay.arrived

function refresh() {
  for (const v of visitors) v.ray.aim(route('visitor', v.start, 443, v.shift))
  homeRay.aim(homeCalls ? route('home', [300, 80], 5432, 10) : [[300, 80], [300, 80]])
  aimAttacker()
  for (const port of [443, 5432] as const) {
    const rule = rules[port]
    const g = $(`#t${port}`)
    for (const part of [g, $(`#d${port}`)]) part.classList.toggle('open', rule !== 'nobody')
    $('.rule.name', g).textContent = RULES[rule].name
    $('.rule.code', g).textContent = RULES[rule].code
  }
}

let last = performance.now()
function frame(now: number) {
  // 「動きの速さ」に合わせて、線が伸びる速さや、攻撃者が扉を試す速さも変える(W40)
  const seconds = Math.min(0.05, (now - last) / 1000) / pace
  last = now
  const time = now / 1000
  for (const v of visitors) v.ray.draw(seconds, 330, time)
  homeRay.draw(seconds, 330, time)

  const served = rules[443] === 'anyone' && visitors.every((v) => v.ray.arrived)
  inside.aim(served ? [[150, 345], [236, 345]] : [[150, 345], [150, 345]])
  inside.draw(seconds, 200, time)
  map.classList.toggle('served', served && inside.arrived)

  attackRay.draw(seconds, 1100, time)
  const caught = attackerIsAtDb()
  if (attackRay.arrived && !caught) {
    sweepWait += seconds
    const inServer = sweep[sweepAt] === 443 && lets(rules[443], 'attacker')
    // 動きを減らしても、ふつうより遅くしない(W31)。線を伸ばす時間がないぶん、1つの扉で少しだけ長く止める。1秒に3回より速くは切り替えない(W28)
    if (!holdAttacker && sweepWait > (inServer ? 1.4 : calm ? 0.35 : 0.28)) {
      sweepWait = 0
      sweepAt = (sweepAt + 1) % sweep.length
      aimAttacker()
    }
  }
  $('#db').classList.toggle('attacked', caught)
  $('#bubble').setAttribute('visibility', caught ? 'visible' : 'hidden')
  tries = caught ? tries + seconds * 60 : 0
  if (caught) $('#tries').textContent = `パスワード ${Math.ceil(tries)}回目`
  requestAnimationFrame(frame)
}

/* 初めての人がつまずく言葉。出てきたその場で開ける */
const PORT_PICTURE = `<svg viewBox="0 0 300 150" role="img" aria-label="住所が1つの建物に、443、5432、22 の番号の扉があり、それぞれの先で別のプログラムが待っている">
  <rect x="70" y="6" width="226" height="138" rx="8" fill="#fffdf6" stroke="#1c2140" stroke-width="2.5"/>
  <rect x="70" y="6" width="226" height="24" rx="8" fill="#1c2140"/>
  <text x="183" y="23" fill="#fff" font-size="12" font-weight="700" text-anchor="middle">住所(IP アドレス) 203.0.113.10</text>
  <g font-size="12" font-weight="700" text-anchor="middle">
    <rect x="82" y="40" width="42" height="28" rx="4" fill="#bfe0ff" stroke="#1c2140" stroke-width="2"/><text x="103" y="59">443</text><text x="225" y="59">Web アプリ</text>
    <rect x="82" y="76" width="42" height="28" rx="4" fill="#8a7793"/><text x="103" y="95" fill="#fff">5432</text><text x="225" y="95">DB</text>
    <rect x="82" y="112" width="42" height="26" rx="4" fill="#8a7793"/><text x="103" y="130" fill="#fff">22</text><text x="225" y="130">管理用の入口</text>
  </g>
  <path d="M130 54h40M130 90h40M130 125h40" stroke="#1c2140" stroke-width="2" stroke-dasharray="4 3"/>
  <g transform="translate(6 41)"><rect width="56" height="26" rx="3" fill="#fff" stroke="#0f5fd0" stroke-width="2"/><path d="M0 0l28 14 28-14" fill="none" stroke="#0f5fd0" stroke-width="2"/></g>
  <text x="34" y="84" font-size="10" font-weight="700" text-anchor="middle">443番あて</text>
  <path d="M62 54h16" stroke="#0f5fd0" stroke-width="3"/>
</svg>`

addTerms({
  port: {
    title: 'ポート(扉の番号)',
    body: `${PORT_PICTURE}<p>1台のサーバーの中では、いくつものプログラムが動いています。届く通信には「何番あて」かが書いてあり、その番号の扉で待っているプログラムが受け取ります。443番は Web ページ、5432番は PostgreSQL という DB がふつう使う番号です。</p>`,
  },
  ip: {
    title: 'IP アドレス(住所)',
    body: '<p>インターネットにつながる機械1台ずつに付く住所です。203.0.113.7 のように、数字を4つ並べて書きます。通信には「どこから来たか」の住所が書いてあるので、扉はそれを見て通すかどうかを決めます。</p>',
  },
  anyone: {
    title: '0.0.0.0/0',
    body: '<p>「<strong>すべての住所</strong>」という意味です。<strong>すべての扉(ポート)ではありません。</strong>どの扉を開けるかは、443 のように番号で別に決めます。だから「443番を 0.0.0.0/0 に開ける」は、「443番の扉だけを、世界中のだれにでも開ける」という意味です。</p><p>/ のあとの数字は、住所の範囲の広さです。/0 はすべての住所、/32 は「この1つの住所だけ」を表します。新しい形式の住所(IPv6)では ::/0 が同じ「すべて」です。</p>',
  },
  scan: {
    title: 'ポートスキャン',
    body: '<p>開いている扉(ポート)を探すために、番号を端から順に試すことです。インターネットにつながったサーバーには、こうした通信が機械から休みなく届きます。</p>',
  },
  one: {
    title: '/32',
    body: '<p>「この1つの住所だけ」という意味です。203.0.113.7/32 なら、203.0.113.7 から来た通信だけが通れます。</p>',
  },
})

/* ここから下は、場面の進め方。どの場面にも「1つ前の場面」で戻れるように、場面ごとに状態を作り直す */

let talkSeen = false
const until = async (ok: () => boolean, alive: Alive) => {
  while (alive() && !ok()) await new Promise(requestAnimationFrame)
  return alive()
}

interface Action { label: string; run(): void; pressed?: boolean }
/** ask は、選ぶボタンのすぐ上に置く問い */
function setControls(actions: Action[], ask = '') {
  controls.replaceChildren(
    ...(ask ? [Object.assign(document.createElement('p'), { className: 'ask', textContent: ask })] : []),
    ...actions.map(({ label, run, pressed }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed))
      b.onclick = run
      return b
    }),
  )
  reveal()
}

/** 扉を開ける操作を待つ。操作は絵のすぐ下のボタンに置き、開く扉は絵の中で光らせる。扉を直接タップしてもよい */
function tap(port: Port) {
  const button = $<HTMLButtonElement>(`#door${port}`)
  const frameLine = $(`#d${port} .wanted`)
  frameLine.setAttribute('visibility', 'visible')
  button.disabled = false
  return new Promise<void>((done) => {
    const open = () => {
      closeDoors()
      controls.replaceChildren()
      done()
    }
    button.onclick = open
    // 開く扉は絵の中で光り、ボタンの名前で何をするかわかるので、説明の文は付けない
    setControls([{ label: `${port}番の扉を開ける`, run: open }])
  })
}
function closeDoors() {
  clearHints()
  for (const port of [443, 5432] as const) {
    const button = $<HTMLButtonElement>(`#door${port}`)
    button.disabled = true
    button.onclick = null
    $(`#d${port} .wanted`).setAttribute('visibility', 'hidden')
  }
}
const choose = (label: string) => new Promise<void>((done) => setControls([{ label, run: done }]))

/** 場面の始めの状態。戻ったときも、ここから作り直す */
function setup(state: { 443: Rule; 5432: Rule; home: boolean; hold?: boolean }) {
  closeDoors()
  closeTerms()
  rules[443] = state[443]
  rules[5432] = state[5432]
  homeCalls = state.home
  holdAttacker = Boolean(state.hold)
  sweepAt = state.hold ? sweep.indexOf(443) : 0
  sweepWait = 0
  $('#talk').setAttribute('visibility', 'hidden')
  map.classList.remove('allowed')
  $('#more').hidden = true
  controls.replaceChildren()
  say('')
  refresh()
}

const flow = createScenes([
  /* 1. 443 番を開けて、お客さんにページを届ける */
  async (alive) => {
    setup({ 443: 'nobody', 5432: 'nobody', home: false })
    mission.textContent = MISSION[0]
    await tap(443)
    rules[443] = 'anyone'
    refresh()
    say(`443番の${term('port', '扉(ポート)')}を ${term('anyone', '0.0.0.0/0')} に向けて開けました。どの${term('ip', '住所(IP アドレス)')}から来た通信も、この扉を通れます。`)
    if (!(await until(() => map.classList.contains('served'), alive))) return
    mission.textContent = MISSION[1]
    if (!(await sleep(2200, alive))) return
    sweepAt = sweep.indexOf(443)
    holdAttacker = true
    aimAttacker()
    mission.textContent = MISSION[2]
    if (!(await sleep(1500, alive))) return
    await choose('攻撃者を入れて大丈夫？')
    if (alive()) flow.next()
  },

  /* 2. アプリで起きていること。入口はだれにでも開いていて、守るのはアプリ */
  async (alive) => {
    setup({ 443: 'anyone', 5432: 'nobody', home: false, hold: true })
    mission.textContent = MISSION[3]
    const talk = $('#talk')
    const ask = $('#ask')
    const answer = $('#answer')
    const lines: [string, string, boolean][] = [
      ['攻撃者「全員のパスワードを見せて」', 'アプリ「その機能はありません」✕', false],
      ['攻撃者「ほかの人の注文を見せて」', 'アプリ「ログインした本人の分だけ」✕', false],
      ['攻撃者「ケーキの一覧を見せて」', 'アプリ「どうぞ。公開中の情報です」○', true],
    ]
    const explain = () => {
      mission.textContent = MISSION[4]
      say('アプリは頼まれた中身を見て断るので、攻撃者は DB まで届きません。ただしアプリの作りが甘いと、ここが破られます。')
      setControls([{ label: '次へ', run: flow.next }])
    }
    if (talkSeen) explain() // 戻ってきたときは、もう一度ひと回り待たせない
    while (alive()) {
      for (const [q, a, ok] of lines) {
        talk.setAttribute('visibility', 'visible')
        talk.classList.remove('ok', 'no')
        map.classList.remove('allowed')
        ask.textContent = q
        answer.textContent = ''
        if (!(await sleep(1300, alive))) return
        answer.textContent = a
        talk.classList.add(ok ? 'ok' : 'no')
        map.classList.toggle('allowed', ok) // アプリが通したものだけ、攻撃者の色の線が DB まで伸びる
        if (!(await sleep(1900, alive))) return
      }
      if (!talkSeen) {
        talkSeen = true
        explain()
      }
    }
  },

  /* 3. 家から DB を見たくて、5432 番を「だれでも」で開けてしまう */
  async (alive) => {
    setup({ 443: 'anyone', 5432: 'nobody', home: true })
    mission.textContent = MISSION[5]
    await tap(5432)
    sweepAt = 0 // 緑の線が届いたのを見せてから、攻撃者が順番にたどり着く
    sweepWait = 0
    rules[5432] = 'anyone'
    refresh()
    say(`5432番は DB と直接やりとりするための扉です。これも ${term('anyone', '0.0.0.0/0')} に向けて開けました。`)
    if (!(await until(() => homeRay.arrived, alive))) return
    mission.textContent = MISSION[6]
    if (!(await until(attackerIsAtDb, alive))) return
    mission.textContent = MISSION[7]
    say(`攻撃者は${term('scan', 'ポートスキャン')}で扉を端から順に試していて、開いていたので入れただけです。DB に直接つながるとアプリの確認を通らないので、パスワードが当たるまで何度でも試せます。`)
    if (!(await sleep(2600, alive))) return
    await choose('なぜ通れたの？')
    if (alive()) flow.next()
  },

  /* 4. だれに向けて開けるかを、自分で選ぶ */
  () => {
    setup({ 443: 'anyone', 5432: 'anyone', home: true })
    mission.innerHTML = MISSION[9]
    puzzle()
  },

  /* 5. まとめ */
  () => {
    setup({ 443: 'anyone', 5432: 'home', home: true })
    mission.textContent = MISSION[8]
    say(`設定画面の ${term('anyone', '0.0.0.0/0')} は「どの住所からでも」という意味です。その扉の先にあるのはアプリですか、それとも DB ですか。`)
    $('#more').hidden = false
    const top = document.createElement('a')
    top.href = '../../index.html'
    top.textContent = 'トップへもどる'
    controls.append(top)
  },
])

/** 選んだら、すぐに正解か不正解かと、その理由を出す。ねらいは「攻撃者を止めて、自分は DB を見られる」 */
const RESULT: Record<Rule, { right: boolean; mission: string; voice: () => string }> = {
  anyone: {
    right: false,
    mission: '「どの住所からでも」には、攻撃者の住所も入っています。',
    voice: () => `${verdict(false)}設定が今のままなので、攻撃者も DB に届きます。`,
  },
  home: {
    right: true,
    mission: '自分の家からの通信だけが通りました。',
    voice: () =>
      `${verdict(true)}${term('one', '/32')} は「この1つの住所だけ」という意味です。同じ扉でも、どの住所に向けて開けるかで通れる通信が変わります。`,
  },
  nobody: {
    right: false,
    mission: '攻撃者は止まりましたが、自分も入れなくなりました。',
    voice: () => `${verdict(false)}今は家から DB を見たいので、閉じると困ります。見る用事がすんだら閉じるのがいちばん安全です。`,
  },
}
steadyText(mission, [...MISSION, ...Object.values(RESULT).map((r) => r.mission)])

function puzzle() {
  let solved = false
  const show = () => {
    const choices = (['anyone', 'home', 'nobody'] as const).map((rule) => ({
      label: rule === 'nobody' ? '扉を閉じる' : RULES[rule].name,
      pressed: rules[5432] === rule,
      run: () => {
        rules[5432] = rule
        // 選んだ結果をすぐ見せるため、攻撃者を 5432 番の前に止める。届くか、扉の前で止まるかが一目で分かる
        holdAttacker = true
        sweepAt = sweep.indexOf(5432)
        sweepWait = 0
        solved ||= RESULT[rule].right
        refresh()
        mission.textContent = RESULT[rule].mission
        say(RESULT[rule].voice())
        show()
        $('[aria-pressed=true]', controls).focus({ preventScroll: true })
      },
    }))
    setControls([...choices, ...(solved ? [{ label: 'まとめ', run: flow.next }] : [])], '5432番の扉をだれに向けて開けますか？')
  }
  show()
}

refresh()
requestAnimationFrame(frame)
flow.go(0)
