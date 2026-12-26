import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { verdict } from '../../shared/verdict.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { CODE, ask, powerOff, type Machine, type Outcome, type Program } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const picture = $<SVGSVGElement>('#picture')
const art = $('#art')
const tripLayer = $('#trip')
const wire = $('#wire-line')
const codeCard = $('#code')
const ending = $('#ending')
const more = $<HTMLDetailsElement>('#more')
const sceneBox = $('#scene')
const panel = $('#panel')

/* ---- 絵 ---- */

type Kind = 'laptop' | 'rack' | 'bigrack'
type Screen = 'blank' | 'page' | 'wait' | 'fail'
type Glow = 'phone' | 'door' | 'lamp' | ''
interface View {
  kind: Kind
  machine: Machine
  phone: Screen
  glow: Glow
  /** 機械の中が見えない(遠くの建物にある) */
  cover: boolean
  /** 線の上に出す札(「30分後」など) */
  note: string
  /** 機械の OS が「だれも待っていません」と断っている */
  refused: boolean
  port: number
  phoneName: string
  machineName: string
}
let view: View

const DOOR_X = 226
const LAMP: Record<Kind, [number, number]> = { laptop: [340, 137], rack: [336, 166], bigrack: [336, 166] }
/** 絵の中の札。プログラムの今の様子を、そのまま言う(W39) */
const PROGRAM_TEXT: Record<Program, string> = { none: '', ready: 'まだ待っていません', waiting: '番で待っています', stopped: '止まっています' }
const programText = (program: Program) => (program === 'waiting' ? `${view.port}${PROGRAM_TEXT.waiting}` : PROGRAM_TEXT[program])

/** 待つプログラム。waiting は扉のすぐ内側、ready は扉から離れたところにいる */
function figure(program: Program) {
  if (program === 'none') return ''
  const x = program === 'ready' ? 318 : 258
  const eyes = program === 'stopped'
    ? '<path d="M-5-15l3 3m0-3l-3 3M2-15l3 3m0-3l-3 3" stroke="#fff" stroke-width="1.6"/>'
    : '<circle cx="-3" cy="-13" r="1.6" fill="#fff"/><circle cx="3" cy="-13" r="1.6" fill="#fff"/>'
  const ring = program === 'waiting' ? '<circle class="listen" r="17" cy="-4"/>' : ''
  return `<g class="program ${program}" transform="translate(${x} 106)">${ring}<circle class="part" cy="-12" r="7"/><rect class="part" x="-9" y="-4" width="18" height="18" rx="6"/>${eyes}</g>
    <g class="label small"><text x="292" y="70">${programText(program)}</text></g>`
}

function machineArt() {
  const { kind, machine } = view
  const on = machine.power ? 'on' : 'off'
  const [lx, ly] = LAMP[kind]
  const body =
    kind === 'laptop'
      ? `<g class="box"><rect x="236" y="48" width="112" height="84" rx="7"/><path d="M226 132h132l-8 10H234z"/></g>`
      : `${kind === 'bigrack' ? '<g class="box back"><rect x="250" y="6" width="104" height="164" rx="7"/></g>' : ''}
        <g class="box"><rect x="236" y="14" width="112" height="164" rx="7"/></g>
        <g class="slots">${[24, 34, 134, 144, 154].map((y) => `<rect x="246" y="${y}" width="80" height="5" rx="2"/>`).join('')}</g>`
  const lamp = `<g class="lamp ${on}"><circle cx="${lx}" cy="${ly}" r="${kind === 'laptop' ? 3 : 4}"/></g>`
  const display = `<g class="display ${on}"><rect x="244" y="56" width="96" height="68" rx="2"/></g>`
  const door = `<g class="door"><rect x="${DOOR_X + 2}" y="84" width="12" height="38" rx="2"/></g>
    <g class="label small"><text class="end" x="${DOOR_X - 2}" y="96">${view.port}番</text></g>`
  const badge = machine.power && machine.program === 'waiting'
    ? '<g class="badge"><rect x="252" y="20" width="80" height="24" rx="12"/><text x="292" y="37">サーバー</text></g>' : ''
  const cover = view.cover ? '<g class="cover"><rect x="230" y="4" width="124" height="178" rx="8"/><text x="292" y="90">中は</text><text x="292" y="108">見えません</text></g>' : ''
  const name = `<g class="label"><text x="292" y="${kind === 'laptop' ? 160 : 194}">${view.machineName}</text></g>`
  return body + display + lamp + door + (machine.power ? figure(machine.program) : '') + badge + cover + name
}

function phoneArt() {
  const screens: Record<Screen, string> = {
    blank: '',
    page: '<rect class="bar" x="5" y="12" width="52" height="11"/><text x="31" y="50" class="hello">hello</text>',
    wait: '<text x="31" y="55" class="dots">…</text>',
    fail: '<text x="31" y="46" class="x">×</text><text x="31" y="66" class="tiny">つながり</text><text x="31" y="79" class="tiny">ません</text>',
  }
  return `<g class="phone" transform="translate(20 52)"><rect class="body" width="62" height="104" rx="9"/><rect class="screen ${view.phone}" x="5" y="12" width="52" height="78" rx="2"/>${screens[view.phone]}</g>
    <g class="label"><text x="51" y="174">${view.phoneName}</text></g>`
}

const GLOW: Record<Exclude<Glow, ''>, () => string> = {
  phone: () => '<rect x="14" y="46" width="74" height="116" rx="13"/>',
  door: () => `<rect x="${DOOR_X - 3}" y="78" width="24" height="50" rx="5"/>`,
  lamp: () => `<circle cx="${LAMP[view.kind][0]}" cy="${LAMP[view.kind][1]}" r="10"/>`,
}

function draw() {
  const notes = [
    // 待つプログラムが動き出したら、「だれも待っていません」はもう本当ではないので消す(W07)
    view.refused && ask(view.machine) === 'refused' ? '<g class="refused"><rect x="90" y="114" width="132" height="24" rx="12"/><text x="156" y="130">だれも待っていません</text></g>' : '',
    view.note ? `<g class="note"><rect x="106" y="64" width="102" height="24" rx="6"/><text x="157" y="80">${view.note}</text></g>` : '',
  ].join('')
  art.innerHTML = machineArt() + phoneArt() + notes + (view.glow ? `<g class="glow">${GLOW[view.glow]()}</g>` : '')
  const { machine } = view
  const INSIDE: Record<Program, string> = {
    none: '待つプログラムは動いていません',
    ready: '待つプログラムは、返事の仕方を決めただけで、まだ待っていません',
    waiting: `待つプログラムが${view.port}番で待っています。サーバーの札が付いています`,
    stopped: '待つプログラムは止まっています',
  }
  const inside = view.cover
    ? '中は見えません'
    : !machine.power
      ? '電源が切れています'
      : `電源が入っています。${INSIDE[machine.program]}`
  const screen: Record<Screen, string> = { blank: '何も出ていません', page: 'ページが出ています', wait: '返事を待っています', fail: '「つながりません」と出ています' }
  picture.setAttribute('aria-label', `左は${view.phoneName}。画面には${screen[view.phone]}。右は${view.machineName}。${inside}。`)
}

/* ---- 頼みと返事が、線の上を行き来する ---- */

const COLOR = { ask: 'var(--ask)', answer: 'var(--answer)', refuse: 'var(--refuse)' }
/** 線の上を、点が1回渡る。動きを減らしているときは、点を動かさず、線の色だけを変える(待ち時間は長くしない) */
async function cross(to: 'machine' | 'phone', color: string, alive: Alive, fade = false) {
  if (calm) {
    wire.style.stroke = color
    const ok = await sleep(200, alive)
    wire.style.stroke = ''
    return ok
  }
  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
  dot.setAttribute('r', '6')
  dot.setAttribute('cy', '104')
  dot.setAttribute('cx', to === 'machine' ? '86' : String(DOOR_X - 2))
  dot.style.fill = color
  tripLayer.append(dot)
  const distance = DOOR_X - 2 - 86
  const frames: Keyframe[] = [{ transform: 'translateX(0)' }, { transform: `translateX(${to === 'machine' ? distance : -distance}px)` }]
  if (fade) frames.push({ transform: `translateX(${distance}px)`, opacity: 0 })
  dot.animate(frames, { duration: fade ? 900 : 650, easing: 'ease-in-out', fill: 'forwards' })
  const ok = await sleep(fade ? 900 : 650, alive)
  dot.remove()
  return ok
}

/** スマホから1回頼み、返事か、断りか、時間切れまでを見せる */
async function request(alive: Alive): Promise<Outcome | undefined> {
  const outcome = ask(view.machine)
  view.phone = 'wait'
  view.refused = false
  view.glow = ''
  draw()
  if (!(await cross('machine', COLOR.ask, alive, outcome === 'timeout'))) return
  if (outcome === 'answered') {
    if (!(await cross('phone', COLOR.answer, alive))) return
  } else if (outcome === 'refused') {
    view.refused = true
    draw()
    if (!(await cross('phone', COLOR.refuse, alive))) return
  } else if (!(await sleep(calm ? 500 : 900, alive))) return
  view.phone = outcome === 'answered' ? 'page' : 'fail'
  draw()
  return outcome
}

/* ---- 言葉 ---- */

addTerms({
  request: {
    title: '頼みと返事',
    body: '<p>スマホのブラウザが「このページをください」と送るのが頼み(リクエスト)で、待っていたプログラムが送り返すのが返事(レスポンス)です。</p>',
  },
  port: {
    title: 'ポート(扉の番号)',
    body: '<p>1台の機械には、番号の付いた扉がたくさんあります。頼みは「何番の扉あて」と決めて届きます。どの番号で待つかは、待つプログラムの側で決めます。手元で試すときは3000番、Web のお店では443番がよく使われます。</p>',
  },
  os: {
    title: 'OS',
    body: '<p>機械の土台になるプログラムです。届いた頼みを、番号ごとにその扉で待っているプログラムへ渡します。だれも待っていなければ、OS がその場で断ります。電源が切れていると OS も動いていないので、断るものもありません。</p>',
  },
  client: {
    title: 'クライアント',
    body: '<p>頼む側のことです。ここでは友だちのスマホのブラウザです。サーバーが別のサーバーに頼むこともあり、そのときは頼んだほうがクライアントです。どちらも、機械ではなく役目の名前です。</p>',
  },
  wait: {
    title: '待つプログラム',
    body: '<p>決まった番号の扉で頼みが来るのを待ち続け、来たら返事をするプログラムです。ふつうは画面がないので、動いていても目には見えません。Web のページを返すものは「Web サーバー」とも呼ばれます。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>頼みを待って答える役目のことです。その役目のプログラムも、それを動かしている機械も、サーバーと呼ばれます。機械の大きさや値段では決まりません。</p>',
  },
})

/** 場面ごとに、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  ask: `同じ Wi-Fi にいる友だちが、スマホからあなたの PC にページを${term('request', '頼みます')}。`,
  again: 'もう一度、友だちのスマホから頼んでみます。',
  code: 'さっき動かしたプログラムです。どの行まで動かすと、PC はサーバーになるでしょうか？',
  stop: '友だちに返事をしなくなる止め方が2つあります。両方ためして、スマホの画面をくらべてください。',
  same: 'スマホの画面は、どちらも「つながりません」です。外からは同じに見えます。',
  bought: '「サーバー」として売られている大きな機械を買って、電源も入れました。それなのに、頼むと断られます。',
  down: 'お店のサイトが開きません。仲間から「サーバーが落ちた」と連絡が来ました。',
  ending: '「サーバーが落ちた」と聞いたら、こう聞いてみましょう。',
}
steadyText(mission, Object.values(MISSION))

/* ---- 操作 ---- */

interface Action {
  label: string
  run: () => void
  quiet?: boolean
  wide?: boolean
  pressed?: boolean
}
/** 主な操作は、絵のすぐ下に続けて置く。ask は、ボタンだけでは何を選ぶか分からないときに、ボタンのすぐ上に置く短い問い */
function setControls(actions: Action[], ask = '') {
  controls.replaceChildren(
    ...(ask ? [Object.assign(document.createElement('p'), { className: 'ask', textContent: ask })] : []),
    ...actions.map(({ label, run, quiet, wide, pressed }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      if (quiet) b.classList.add('quiet')
      if (wide) b.classList.add('wide')
      if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed))
      b.onclick = run
      return b
    }),
  )
  revealAbove(voice, panel)
}
const press = (label: string) => new Promise<void>((done) => setControls([{ label, run: done }]))

/** 点が渡っているあいだは、ボタンを押せなくする。続けて押して、結果が混ざらないようにする */
async function busy<T>(run: () => Promise<T>) {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('#controls button, #code button')]
  for (const b of buttons) b.disabled = true
  try {
    return await run()
  } finally {
    for (const b of buttons) b.disabled = false
  }
}

/** 「答えを見る」で出すときは、○ 正解 ではなく「答え」の札を付ける */
const mark = (right: boolean, shown: boolean) => (shown ? '<b class="answer-tag">答え</b>' : verdict(right))

/** 理由や結果を、変わった絵やコードのすぐ下に出す(W34)。下に貼りついた操作の裏に隠れたら、隠れた分だけ送る(W27) */
function say(html: string) {
  closeTerms()
  voice.innerHTML = html
  revealAbove(voice, panel)
}

/** 場面の始めの状態。戻ったときも、ここから作り直す */
function setup(v: Partial<View>, layout: 'picture' | 'code' | 'ending' = 'picture') {
  closeTerms()
  tripLayer.replaceChildren()
  wire.style.stroke = ''
  view = {
    kind: 'laptop',
    machine: { power: true, program: 'none' },
    phone: 'blank',
    glow: '',
    cover: false,
    note: '',
    refused: false,
    port: 3000,
    phoneName: '友だちのスマホ',
    machineName: 'あなたの PC',
    ...v,
  }
  view.machine = { ...view.machine }
  say('')
  controls.replaceChildren()
  document.body.dataset.layout = layout
  sceneBox.hidden = layout === 'ending'
  codeCard.hidden = layout !== 'code'
  ending.hidden = layout !== 'ending'
  more.hidden = layout !== 'ending'
  more.open = false
  draw()
}

/* ---- 場面 ---- */

const flow = createScenes([
  /* 1. 自分の PC でも、待つプログラムを動かせばサーバーになる */
  async (alive) => {
    setup({ glow: 'phone' })
    mission.innerHTML = MISSION.ask
    await press('スマホから頼む')
    if (!alive() || !(await busy(() => request(alive)))) return
    say(`PC は動いているのに断られました。${term('port', '3000番の扉')}で待つプログラムがいないので、PC の${term('os', 'OS')}がすぐに断ったのです。`)
    view.glow = 'door'
    draw()
    await press('PC で、待つプログラムを動かす')
    if (!alive()) return
    view.machine.program = 'waiting'
    view.glow = 'phone'
    draw()
    mission.innerHTML = MISSION.again
    say(`${term('wait', '待つプログラム')}には、ふつう画面がありません。目に見えないまま待っています。`)
    await press('もう一度、スマホから頼む')
    if (!alive() || !(await busy(() => request(alive)))) return
    say(`PC は同じままでも、待つプログラムが動けば返事が届きます。頼む側を${term('client', 'クライアント')}、待って答える側を${term('server', 'サーバー')}と呼びます。`)
    setControls([{ label: '次へ', run: flow.next }])
  },

  /* 2. プログラムの中身。どの行で、サーバーになるか */
  (alive) => {
    setup({}, 'code')
    mission.innerHTML = MISSION.code
    let solved = false
    const REASON = [
      '部品を読み込んだだけです。まだ何も待っていません。',
      '何を返すかを決めただけで、まだ扉で待っていません。',
      'listen(聞く)で、3000番の扉で待ち始めました。ここからがサーバーです。',
    ]
    const lines = CODE.map((line, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'line'
      b.innerHTML = `<code>${line.text}</code>`
      b.setAttribute('aria-pressed', 'false')
      b.onclick = () => choose(i)
      return b
    })
    codeCard.replaceChildren(...lines)
    const offer = () =>
      setControls(solved ? [{ label: '次へ', run: flow.next }] : [{ label: '答えを見る', run: () => choose(2, true), quiet: true }])
    const choose = async (i: number, shown = false) => {
      lines.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)))
      setup({ machine: { power: true, program: CODE[i].after } }, 'code')
      codeCard.replaceChildren(...lines)
      offer()
      // 選んだ行まで動かしたプログラムに、友だちのスマホから頼む
      if (!(await busy(() => request(alive)))) return
      const right = i === 2
      solved ||= right
      say(`${mark(right, shown)}${REASON[i]}`)
      offer()
    }
    offer()
  },

  /* 3. 止め方は2つ。外からは同じに見える */
  (alive) => {
    setup({ machine: { power: true, program: 'waiting' }, phone: 'page' })
    mission.innerHTML = MISSION.stop
    const tried = new Set<string>()
    const RESULT = {
      program: 'PC は動いたままです。扉で待つプログラムがいないので、PC の OS が断りました。',
      power: 'PC ごと止まったので、中のプログラムも止まりました。断る OS も動いていないので、時間切れになります。',
    }
    const show = () =>
      setControls([
        { label: 'プログラムだけ止める', run: () => stop('program') },
        { label: 'PC の電源を切る', run: () => stop('power') },
        ...(tried.size === 2 ? [{ label: '次へ', run: flow.next, wide: true }] : []),
      ])
    const stop = async (how: 'program' | 'power') => {
      setup({ machine: { power: true, program: 'waiting' }, phone: 'page' })
      show()
      view.machine = how === 'program' ? { power: true, program: 'none' } : powerOff(view.machine)
      draw()
      if (!(await busy(() => request(alive)))) return
      tried.add(how)
      // 両方ためしたら、上の文で、2つを比べた結果を言う
      mission.innerHTML = tried.size === 2 ? MISSION.same : MISSION.stop
      say(RESULT[how])
      show()
    }
    show()
  },

  /* 4. 大きな機械を買っても、待つプログラムがいなければ返事はない */
  (alive) => {
    const start = (): Partial<View> => ({ kind: 'rack', port: 443, phoneName: 'お客さんのスマホ', machineName: 'サーバー用の機械' })
    // 頼む操作は場面1で済ませたので、断られたところから始める。答えのボタンは、場面に入ったときから出しておく
    setup({ ...start(), refused: true, phone: 'fail' })
    mission.innerHTML = MISSION.bought
    let solved = false
    const ANSWERS = [
      { label: '機械の力が足りない', right: false },
      { label: '電源が入っていない', right: false },
      { label: '待つプログラムが動いていない', right: true },
    ]
    const REASON = [
      'もっと大きな機械に替えても、扉で待つプログラムがいなければ断られます。',
      'ランプが付いていたので、電源は入っていました。入れ直しても、待つプログラムは動いていません。',
      '待つプログラムを動かしたら、返事が来ました。この機械も、ここからがサーバーです。',
    ]
    let picked = -1
    const show = () =>
      setControls(
        [
          ...ANSWERS.map((a, i) => ({ label: a.label, run: () => answer(i), pressed: picked === i })),
          solved ? { label: '次へ', run: flow.next } : { label: '答えを見る', run: () => answer(2, true), quiet: true },
        ],
        'なぜ断られるのでしょう？',
      )
    const answer = async (i: number, shown = false) => {
      picked = i
      setup({ ...start(), refused: true, phone: 'fail' })
      show()
      const ok = await busy(async () => {
        if (i === 0) {
          view.kind = 'bigrack'
          view.machineName = 'もっと大きな機械'
        } else if (i === 1) {
          // 電源を入れ直す。ランプが一度消えて、また付く
          view.glow = 'lamp'
          view.machine = powerOff(view.machine)
          draw()
          if (!(await sleep(calm ? 200 : 450, alive))) return false
          view.machine = { power: true, program: 'none' }
        } else view.machine.program = 'waiting'
        draw()
        if (!(await sleep(calm ? 100 : 300, alive))) return false
        return Boolean(await request(alive))
      })
      if (!ok) return
      solved ||= ANSWERS[i].right
      say(`${mark(ANSWERS[i].right, shown)}${REASON[i]}`)
      show()
    }
    show()
  },

  /* 5. 「サーバーが落ちた」と聞いたら */
  (alive) => {
    const start = (): Partial<View> => ({
      kind: 'rack',
      port: 443,
      machine: { power: true, program: 'stopped' },
      cover: true,
      phone: 'fail',
      phoneName: 'お客さんのスマホ',
      machineName: 'お店の機械',
    })
    setup(start())
    mission.innerHTML = MISSION.down
    let picked = -1
    const show = () =>
      setControls(
        [
          { label: '機械を買い替えますか？', run: () => answer(0), pressed: picked === 0 },
          { label: 'しばらく待ちますか？', run: () => answer(1), pressed: picked === 1 },
          { label: '機械とプログラムのどちらが止まりましたか？', run: () => answer(2), pressed: picked === 2, wide: true },
          { label: '答えを見る', run: () => answer(2, true), quiet: true },
        ],
        '最初に何を聞きますか？',
      )
    const answer = async (i: number, shown = false) => {
      picked = i
      setup(start())
      show()
      if (i === 2) {
        // 中を見ると、機械は動いていて、プログラムが止まっていた
        view.cover = false
        draw()
        say(`${mark(true, shown)}機械は動いていて、止まっていたのはプログラムでした。何が止まったかによって、直し方が変わります。`)
        await press('プログラムを動かし直す')
        if (!alive()) return
        say('')
        view.machine.program = 'waiting'
        draw()
        if (!(await busy(() => request(alive)))) return
        say('返事が戻りました。機械には何もしていません。')
        setControls([{ label: '次へ', run: flow.next }])
        return
      }
      const ok = await busy(async () => {
        if (i === 0) {
          // 新しい機械にしても、待つプログラムは、まだだれも動かしていない
          view.note = '新しい機械に交換'
          view.machine = { power: true, program: 'none' }
        } else view.note = '30分後'
        draw()
        if (!(await sleep(calm ? 200 : 500, alive))) return false
        return Boolean(await request(alive))
      })
      if (!ok) return
      say(
        i === 0
          ? `${verdict(false)}新しい機械では、待つプログラムがまだ動いていません。前の機械も、止まってはいませんでした。`
          : `${verdict(false)}動かし直す人や仕組みがなければ、止まったプログラムは止まったままです。`,
      )
      show()
    }
    show()
  },

  /* 6. まとめ */
  () => {
    setup({}, 'ending')
    mission.innerHTML = MISSION.ending
    ending.innerHTML = `<q>「機械が止まったのですか、待っているプログラムが止まったのですか？」</q>
      <p>${term('server', 'サーバー')}は、機械の大きさや値段で決まる名前ではなく、頼みを待って答える役目の名前です。</p>
      <ul>
        <li><b>機械が止まった</b>: 中のプログラムも全部止まります。電源や機械を直してから、プログラムも動かします。</li>
        <li><b>プログラムが止まった</b>: 機械は動いたままです。プログラムを動かし直して、なぜ止まったかを調べます。</li>
      </ul>`
    const top = document.createElement('a')
    top.href = '../../index.html'
    top.textContent = 'トップへもどる'
    controls.append(top)
  },
])

flow.go(0)
