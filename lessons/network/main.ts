import { $, calm } from '../../shared/dom.ts'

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
const voice = $('#voice')
const controls = $('#controls')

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
  <rect x="-1000" y="${WALL_BOTTOM}" width="2360" height="600" fill="var(--ground)"/>
  <rect x="-1000" y="${WALL_TOP}" width="2360" height="${WALL_BOTTOM - WALL_TOP}" fill="var(--wall)"/>
  ${OTHER_DOORS.map((x) => `<rect x="${x - 8}" y="${WALL_TOP + 6}" width="16" height="28" rx="2" fill="#8a7793"/>`).join('')}
  ${door(443)}${door(5432)}
  <g id="rays"></g>
  ${doorText(443)}${doorText(5432)}
  ${phone(28)}${phone(64)}${phone(100)}<text x="64" y="72">お客さん</text>
  <g transform="translate(182 34)" fill="var(--attacker)"><path d="M0-22c15 0 19 14 19 26v18h-38V4c0-12 4-26 19-26z"/><path d="M-11-3Q0-15 11-3 9 9 0 10-9 9-11-3z" fill="#fff"/><circle cx="-4.5" cy="0" r="2.2"/><circle cx="4.5" cy="0" r="2.2"/></g><text x="182" y="72">攻撃者</text>
  <g transform="translate(300 34)"><path d="M-25 0 0-22 25 0h-6v22h-38V0z" fill="var(--home)"/><rect x="-6" y="6" width="12" height="16" fill="#fff"/></g><text x="300" y="72">自分の家</text>
  <text x="112" y="402">サーバー</text><text x="272" y="402">DB</text>
  <g transform="translate(112 0)"><rect x="-38" y="${SERVER_TOP}" width="76" height="92" rx="8" fill="var(--ink)"/>
    <rect x="-38" y="${SERVER_TOP}" width="76" height="26" rx="8" fill="#ffb300"/><text x="0" y="${SERVER_TOP + 18}">受付</text>
    <g fill="#8fa0c9"><rect x="-26" y="${SERVER_TOP + 40}" width="52" height="7" rx="3"/><rect x="-26" y="${SERVER_TOP + 54}" width="52" height="7" rx="3"/><rect x="-26" y="${SERVER_TOP + 68}" width="52" height="7" rx="3"/></g></g>
  <g class="db" id="db" stroke="var(--ink)" stroke-width="3" fill="#fff"><path d="M236 ${DB_TOP + 12}v68a36 12 0 0 0 72 0v-68"/><ellipse cx="272" cy="${DB_TOP + 12}" rx="36" ry="12"/><path d="M236 ${DB_TOP + 34}a36 12 0 0 0 72 0M236 ${DB_TOP + 57}a36 12 0 0 0 72 0" fill="none"/></g>
  <g class="talk" id="talk" visibility="hidden"><rect x="8" y="234" width="208" height="50" rx="10"/>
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
/** 受付の場面では、攻撃者を 443 番に止めておく */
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
  const seconds = Math.min(0.05, (now - last) / 1000)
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
    if (!holdAttacker && sweepWait > (inServer ? 1.4 : calm ? 1 : 0.28)) {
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

/* ここから下は、場面の進め方。どの場面にも「1つ前へ」で戻れるように、場面ごとに状態を作り直す */

let scene = 0
let talkSeen = false
let token = 0
const live = (my: number) => () => my === token
// 読む時間が要るので、動きを減らす設定でも待ち時間は縮めない
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
const until = async (ok: () => boolean, alive: () => boolean) => {
  while (alive() && !ok()) await new Promise(requestAnimationFrame)
}

const stepBack = $<HTMLButtonElement>('#step-back')
stepBack.onclick = () => go(scene - 1)

interface Action { label: string; run(): void; pressed?: boolean }
function setControls(...actions: Action[]) {
  controls.replaceChildren(
    ...actions.map(({ label, run, pressed }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed))
      b.onclick = run
      return b
    }),
  )
}

/** その扉がタップされるのを待つ */
function tap(port: Port) {
  const button = $<HTMLButtonElement>(`#door${port}`)
  const frameLine = $(`#d${port} .wanted`)
  frameLine.setAttribute('visibility', 'visible')
  button.disabled = false
  return new Promise<void>((done) => {
    button.onclick = () => {
      closeDoors()
      done()
    }
  })
}
function closeDoors() {
  for (const port of [443, 5432] as const) {
    const button = $<HTMLButtonElement>(`#door${port}`)
    button.disabled = true
    button.onclick = null
    $(`#d${port} .wanted`).setAttribute('visibility', 'hidden')
  }
}
const choose = (label: string) => new Promise<void>((done) => setControls({ label, run: done }))

/** 場面の始めの状態。戻ったときも、ここから作り直す */
function setup(state: { 443: Rule; 5432: Rule; home: boolean; hold?: boolean }) {
  closeDoors()
  rules[443] = state[443]
  rules[5432] = state[5432]
  homeCalls = state.home
  holdAttacker = Boolean(state.hold)
  sweepAt = state.hold ? sweep.indexOf(443) : 0
  sweepWait = 0
  $('#talk').setAttribute('visibility', 'hidden')
  map.classList.remove('allowed')
  $('#more').hidden = true
  refresh()
}

const scenes: ((alive: () => boolean) => Promise<void> | void)[] = [
  /* 1. 443 番を開けて、お客さんにページを届ける */
  async (alive) => {
    setup({ 443: 'nobody', 5432: 'nobody', home: false })
    mission.textContent = 'お店のサイトを公開しました。でも、お客さんの画面は真っ白です。'
    voice.textContent = '線が止まっている扉をタップ。'
    setControls()
    await tap(443)
    rules[443] = 'anyone'
    refresh()
    voice.textContent = '443番は、Web ページを見に来る人が使う扉です。'
    await until(() => map.classList.contains('served'), alive)
    if (!alive()) return
    mission.textContent = '線がサーバーまで届いて、ページが出ました。'
    await pause(2200)
    if (!alive()) return
    sweepAt = sweep.indexOf(443)
    holdAttacker = true
    aimAttacker()
    mission.textContent = '同じ扉から、攻撃者の線も入ってきます。'
    voice.textContent = '443番は「だれでも」なので、攻撃者も通れます。'
    await pause(1500)
    if (!alive()) return
    await choose('攻撃者を入れて、大丈夫？')
    if (alive()) go(1)
  },

  /* 2. 受付で起きていること。入口はだれにでも開いていて、守るのは受付 */
  async (alive) => {
    setup({ 443: 'anyone', 5432: 'nobody', home: false, hold: true })
    mission.textContent = '攻撃者も、受付の前まで来ました。何を頼むでしょう。'
    voice.textContent = ''
    setControls()
    const talk = $('#talk')
    const ask = $('#ask')
    const answer = $('#answer')
    const lines: [string, string, boolean][] = [
      ['攻撃者「全員のパスワードを見せて」', '受付「その窓口はありません」✕', false],
      ['攻撃者「ほかの人の注文を見せて」', '受付「ログインした本人の分だけ」✕', false],
      ['攻撃者「ケーキの一覧を見せて」', '受付「どうぞ。公開している情報です」○', true],
    ]
    const explain = () => {
      mission.textContent = '扉の前では、お客さんか攻撃者か見分けられません。だから443番は全員に開けて、守るのは受付です。'
      voice.textContent = '受付は「何を頼まれたか」を見て断るので、DB まで届きません。ただし受付の作りが甘いと、ここが破られます。'
      setControls({ label: '次へ', run: () => go(2) })
    }
    if (talkSeen) explain() // 戻ってきたときは、もう一度ひと回り待たせない
    while (alive()) {
      for (const [q, a, ok] of lines) {
        talk.setAttribute('visibility', 'visible')
        talk.classList.remove('ok', 'no')
        map.classList.remove('allowed')
        ask.textContent = q
        answer.textContent = ''
        await pause(1300)
        if (!alive()) return
        answer.textContent = a
        talk.classList.add(ok ? 'ok' : 'no')
        map.classList.toggle('allowed', ok) // 受付が通したものだけ、DB への線が光る
        await pause(1900)
        if (!alive()) return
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
    mission.textContent = '家から、DB の中身を直接見たくなりました。'
    voice.textContent = '緑の線が止まっている扉をタップ。'
    setControls()
    await tap(5432)
    sweepAt = 0 // 緑の線が届いたのを見せてから、攻撃者が順番にたどり着く
    sweepWait = 0
    rules[5432] = 'anyone'
    refresh()
    voice.textContent = '5432番は、DB と直接話すための扉です。'
    await until(() => homeRay.arrived, alive)
    if (!alive()) return
    mission.textContent = '見られました！'
    await until(attackerIsAtDb, alive)
    if (!alive()) return
    mission.textContent = '攻撃者も、DB に届きました。'
    voice.textContent = '扉を端からたたいていたら、開いていただけ。DB の前には受付がいないので、当たるまで何度でも試せます。'
    await pause(2600)
    if (!alive()) return
    await choose('なぜ通れたの？')
    if (alive()) go(3)
  },

  /* 4. だれに向けて開けるかを、自分で選ぶ */
  () => {
    setup({ 443: 'anyone', 5432: 'anyone', home: true })
    mission.textContent = 'あなたのために開けた扉ですが、設定は「だれでも」でした。'
    voice.textContent = '攻撃者だけを止めて、自分は DB を見るには？ 5432番の扉を、だれに向けて開けますか。'
    puzzle()
  },

  /* 5. まとめ */
  () => {
    setup({ 443: 'anyone', 5432: 'home', home: true })
    mission.textContent = '「この扉は、だれに向けて開いていますか？」'
    voice.textContent = '設定画面で 0.0.0.0/0 を見たら、「だれでも」です。扉の先に、受付はいますか。それとも DB ですか。'
    $('#more').hidden = false
    setControls()
    const top = document.createElement('a')
    top.href = '../../index.html'
    top.textContent = 'トップへもどる'
    controls.append(top)
  },
]

function go(index: number) {
  token += 1
  scene = index
  stepBack.hidden = index === 0
  void scenes[index](live(token))
}

const RESULT: Record<Rule, [string, string]> = {
  anyone: ['「だれでも」の中に、攻撃者も入っています。', 'ほかの相手も試してみてください。'],
  home: ['自分の線だけが、通りました。', '同じ扉でも、「だれに向けて開けるか」で、届く線が変わります。'],
  nobody: ['攻撃者は止まりました。自分も入れません。', 'お客さんの画面はそのまま。サイトは内側の線で DB を使うので、この扉は要りません。'],
}

function puzzle() {
  const seen = new Set<Rule>()
  const show = () => {
    const choices = (['anyone', 'home', 'nobody'] as const).map((rule) => ({
      label: rule === 'nobody' ? '扉を閉じる' : RULES[rule].name,
      pressed: rules[5432] === rule,
      run: () => {
        rules[5432] = rule
        seen.add(rule)
        refresh()
        ;[mission.textContent, voice.textContent] = RESULT[rule]
        show()
        $('[aria-pressed=true]', controls).focus({ preventScroll: true })
      },
    }))
    const solved = seen.has('home') && seen.has('nobody')
    setControls(...choices, ...(solved ? [{ label: 'まとめ', run: () => go(4) }] : []))
  }
  show()
}

/* 「番号って？」の説明 */
const portSheet = $<HTMLDialogElement>('#port-sheet')
$('#what-port').onclick = () => portSheet.showModal()
$('#port-close').onclick = () => portSheet.close()
portSheet.addEventListener('click', (e) => {
  if (e.target === portSheet) portSheet.close()
})

refresh()
requestAnimationFrame(frame)
go(0)
