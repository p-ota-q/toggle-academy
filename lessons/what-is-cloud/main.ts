import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { verdict } from '../../shared/verdict.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { ROUTE, blank, describe, draw, type World } from './art.ts'
import { ARRIVE_DAY, DEFAULT_PLACE, OPEN_DAY, PLACE_NAME, billAfter, blackout, opens, readyOnOpening, stillRenting, yen, type Get, type Place, type Stop } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const picture = $<SVGSVGElement>('#picture')
const art = $('#art')
const cover = $('#cover')
const dark = $('#dark')
const trip = $('#trip')
const ending = $('#ending')
const more = $<HTMLDetailsElement>('#more')
const sceneBox = $('#scene')
const panel = $('#panel')

/* ---- 絵 ---- */

let world: World
let wasCovered = false
function render() {
  // 雲が晴れた瞬間だけ、建物をゆっくり濃くする。そのあとの描き直しでは、もう一度は濃くしない
  art.innerHTML = draw(world, wasCovered && !world.covered)
  wasCovered = world.covered
  // 雲と停電の暗さは、描き直しても消えない層にして、色の濃さだけをゆっくり変える
  cover.classList.toggle('gone', !world.covered)
  dark.classList.toggle('on', !world.power)
  picture.setAttribute('aria-label', describe(world))
}
const update = (change: Partial<World>) => {
  Object.assign(world, change)
  render()
}

/** 線の上を、点が1回通る。動きを減らしているときは、点を動かさず、線の色だけを変える(待ち時間は長くしない) */
async function travel(route: [number, number][], kind: 'ask' | 'answer' | 'roster', alive: Alive) {
  const wires = $('#wires')
  if (calm) {
    wires.dataset.flash = kind
    const ok = await sleep(250, alive)
    delete wires.dataset.flash
    return ok
  }
  const lengths = route.slice(1).map(([x, y], i) => Math.hypot(x - route[i][0], y - route[i][1]))
  const total = lengths.reduce((a, b) => a + b, 0)
  let at = 0
  const frames: Keyframe[] = route.map(([x, y], i) => {
    if (i) at += lengths[i - 1]
    return { transform: `translate(${x}px, ${y}px)`, offset: at / total }
  })
  const dot = document.createElementNS('http://www.w3.org/2000/svg', kind === 'roster' ? 'rect' : 'circle')
  if (kind === 'roster') {
    dot.setAttribute('x', '-5')
    dot.setAttribute('y', '-6')
    dot.setAttribute('width', '10')
    dot.setAttribute('height', '12')
    dot.setAttribute('rx', '1')
  } else dot.setAttribute('r', '5')
  dot.setAttribute('class', `dot ${kind}`)
  trip.append(dot)
  const ms = 1100
  dot.animate(frames, { duration: ms, easing: 'ease-in-out', fill: 'forwards' })
  const ok = await sleep(ms, alive)
  dot.remove()
  return ok
}
const back = (route: [number, number][]) => [...route].reverse()

/** お客さんのスマホから予約ページを開く。返事が来るか、時間切れまでを見せる */
async function openPage(alive: Alive) {
  update({ phone: 'wait' })
  const ok = opens(world)
  if (calm || ok) {
    if (!(await travel(ROUTE.phone, 'ask', alive))) return false
  } else if (!(await travel(ROUTE.phone.slice(0, 4), 'ask', alive))) return false
  if (ok) {
    if (!(await travel(back(ROUTE.phone), 'answer', alive))) return false
  } else if (!(await sleep(calm ? 200 : 700, alive))) return false
  update({ phone: ok ? 'page' : 'fail' })
  return true
}

/* ---- 言葉 ---- */

addTerms({
  cloud: {
    title: 'クラウド',
    body: '<p>クラウドの会社がデータセンターに並べたコンピューターを、インターネットを通して、使う分だけ借りる仕組みです。借りるのも返すのも、設定の画面から自分でできます。機械が雲の中にあるわけではありません。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>頼みを待って答える役目のことです。ここでは、お客さんのスマホに予約ページを返すプログラムと、それを動かす機械のことです。</p>',
  },
  datacenter: {
    title: 'データセンター',
    body: '<p>たくさんのコンピューターを棚に並べて、電気と冷房とネットワークを用意した建物です。クラウドの会社は、世界のいろいろな国にデータセンターを持っています。</p>',
  },
  others: {
    title: 'ほかの人が借りている分',
    body: '<p>同じ建物、同じ機械を、ほかの会社や人も借りています。区切りどうしは分けられていて、ほかの人の中身は見えません。</p>',
  },
  region: {
    title: '地域(リージョン)',
    body: '<p>借りるときに選ぶ、データセンターのある地域です。選んだ地域の建物に、借りた1台とその中のデータが置かれます。設定の画面には、最初からどこかの地域が選ばれていて、それが国内とはかぎりません。</p>',
  },
  give: {
    title: '返す(削除)',
    body: '<p>借りた1台を消して、クラウドの会社に返すことです。返すと料金が止まり、中のデータも消えます。要るデータは、先に取り出しておきます。</p>',
  },
})

/** 場面ごとに、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  get: `${OPEN_DAY}日後に開店するパン屋で、予約ページを始めます。ページを動かす${term('server', 'サーバー')}が1台要ります。`,
  got: `「クラウド」と聞くと雲の中のようですが、借りた1台は${term('datacenter', 'データセンター')}という建物の中にありました。`,
  region: 'お客さんの予約の名簿を置く場所を、新しく借ります。お客さんには「名簿は国内に置きます」と伝えてあります。',
  outage: 'ある夜、東京の近くのあのデータセンターで停電が起きました。予備の電源も動きません。',
  idle: '期間限定の予約の受付が終わりました。もうだれも予約ページを開きません。',
  ending: 'クラウドを使うときは、こう聞いてみましょう。',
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
    ...(ask ? [Object.assign(document.createElement('p'), { className: 'ta-ask', textContent: ask })] : []),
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

/** 動いているあいだは、ボタンを押せなくする。続けて押して、結果が混ざらないようにする */
async function busy<T>(run: () => Promise<T>) {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('#controls button')]
  for (const b of buttons) b.disabled = true
  try {
    return await run()
  } finally {
    for (const b of buttons) b.disabled = false
  }
}

/** 「答えを見る」で出すときは、○ 正解 ではなく「答え」の札を付ける */
const mark = (right: boolean, shown: boolean) => (shown ? '<b class="answer-tag">答え</b>' : verdict(right))

/** 理由や結果を、変わった絵のすぐ下に出す(W34)。下に貼りついた操作の裏に隠れたら、隠れた分だけ送る(W27) */
function say(html: string) {
  closeTerms()
  voice.innerHTML = html
  revealAbove(voice, panel)
}

/** 場面の始めの状態。戻ったときも、答えを選び直したときも、ここから作り直す。
 *  答えを選び直すときは keep にして、答えのボタンを残す(動いているあいだ、ボタンが消えて並びが跳ばないように) */
function setup(w: Partial<World>, layout: 'picture' | 'ending' = 'picture', keep = false) {
  closeTerms()
  trip.replaceChildren()
  world = { ...blank(), ...w }
  wasCovered = world.covered
  render()
  say('')
  if (!keep) controls.replaceChildren()
  document.body.dataset.layout = layout
  sceneBox.hidden = layout === 'ending'
  ending.hidden = layout !== 'ending'
  more.hidden = layout !== 'ending'
  more.open = false
}

/** 答えの場面の、ボタンの並び。答えると、選んだボタンに印が付く。正解したら「次へ」が出る */
function quiz(options: { label: string; wide?: boolean }[], ask: string, right: number, answer: (i: number, shown: boolean) => Promise<boolean>) {
  let picked = -1
  let solved = false
  const show = () =>
    setControls(
      [
        ...options.map((o, i) => ({ label: o.label, wide: o.wide, pressed: picked === i, run: () => choose(i) })),
        solved ? { label: '次へ', run: flow.next } : { label: '答えを見る', run: () => choose(right, true), quiet: true },
      ],
      ask,
    )
  const choose = async (i: number, shown = false) => {
    picked = i
    show()
    const done = await busy(() => answer(i, shown))
    if (!done) return
    solved ||= i === right
    show()
  }
  show()
}

/* ---- 場面 ---- */

const LINES = {
  none: ['地域 東京', 'サーバー なし'],
  running: ['地域 東京', 'サーバー 1台', '動いています'],
}

const flow = createScenes([
  /* 1. 買うと届くまで待つ。借りると、建物にもうある機械の空いた分を、すぐに使える */
  (alive) => {
    const start = (): Partial<World> => ({ covered: true, time: '今日', lines: LINES.none })
    setup(start())
    mission.innerHTML = MISSION.get
    const REASON: Record<Get, string> = {
      buy: `注文した機械が届いたのは${ARRIVE_DAY}日後で、開店の日には予約ページがありませんでした。`,
      borrow: '数分で動き始めました。機械は前から建物で動いていて、空いていた分を借りたからです。',
    }
    const HOW: Get[] = ['buy', 'borrow']
    quiz(
      [{ label: '機械を買う' }, { label: 'クラウドで借りる' }],
      '開店に間に合うのは？',
      1,
      async (i, shown) => {
        const how = HOW[i]
        setup(start(), 'picture', true)
        mission.innerHTML = MISSION.get
        const step = calm ? 250 : 650
        if (how === 'buy') {
          update({ lines: ['機械を注文', '届くまで待ち'], note: `届くまで ${ARRIVE_DAY}日` })
          if (!(await sleep(step, alive))) return false
          update({ time: '3日後', note: `届くまで ${ARRIVE_DAY - 3}日` })
          if (!(await sleep(step, alive))) return false
          update({ time: `${OPEN_DAY}日後 開店日`, note: `届くまで ${ARRIVE_DAY - OPEN_DAY}日` })
          // 開店日に、お客さんが予約ページを開こうとする。サーバーがまだないので、つながらない
          update({ phone: 'wait' })
          if (!(await sleep(step, alive))) return false
          update({ phone: 'fail' })
          // 開店の日に、予約ページが開かないところを、少し長く見せる
          if (!(await sleep(calm ? 400 : 1200, alive))) return false
          update({ time: `${ARRIVE_DAY}日後 届いた`, lines: ['機械が届いた', 'これから設置'], note: '' })
        } else {
          update({ time: '1分後', lines: ['地域 東京', 'サーバー 1台', '準備しています'] })
          if (!(await sleep(step, alive))) return false
          // 雲が晴れると、建物の中で、あなたの分の区切りが動き出している
          update({ time: '3分後', covered: false, mine: 'running', lines: LINES.running, glow: 'mine' })
          if (!(await sleep(calm ? 250 : 900, alive))) return false
        }
        const right = readyOnOpening(how)
        say(`${mark(right, shown)}${REASON[how]}`)
        if (right) mission.innerHTML = MISSION.got
        return true
      },
    )
  },

  /* 2. 名簿が置かれる国は、借りるときの地域の設定で決まる */
  (alive) => {
    const start = (): Partial<World> => ({
      covered: true,
      place: DEFAULT_PLACE,
      lines: [`地域 ${PLACE_NAME[DEFAULT_PLACE]}`, '名簿の置き場所', 'まだありません'],
      glow: 'region',
    })
    setup(start())
    mission.innerHTML = MISSION.region
    const PLACES: Place[] = [DEFAULT_PLACE, 'tokyo']
    const REASON: Record<Place, string> = {
      abroad: '最初から選ばれていた地域は、海外でした。名簿は、海の向こうの国のデータセンターに置かれました。',
      tokyo: `名簿は、東京の近くのデータセンターに置かれました。どの国のどの${term('region', '地域')}に置くかは、借りる人が選びます。`,
    }
    quiz(
      [{ label: 'このまま借りる' }, { label: '地域を東京に変えて借りる', wide: true }],
      'どう借りますか？',
      1,
      async (i, shown) => {
        const place = PLACES[i]
        setup(start(), 'picture', true)
        mission.innerHTML = MISSION.region
        if (place !== DEFAULT_PLACE) {
          update({ lines: [`地域 ${PLACE_NAME[place]}`, '名簿の置き場所', 'まだありません'], place })
          if (!(await sleep(calm ? 200 : 500, alive))) return false
        }
        update({ covered: false, mine: 'running', lines: [`地域 ${PLACE_NAME[place]}`, '名簿の置き場所', '借りました'], glow: '' })
        if (!(await sleep(calm ? 200 : 600, alive))) return false
        // 名簿が、PC から線を通って、その建物の機械に入る
        if (!(await travel(ROUTE.pc, 'roster', alive))) return false
        update({ roster: true, glow: 'mine' })
        say(`${mark(place === 'tokyo', shown)}${REASON[place]}`)
        return true
      },
    )
  },

  /* 3. 建物が止まれば、借りた1台も止まる */
  (alive) => {
    const start = (): Partial<World> => ({ time: 'ある夜', mine: 'running', roster: true, lines: LINES.running, glow: 'power' })
    setup(start())
    mission.innerHTML = MISSION.outage
    const REASON = [
      'クラウドの中身は、この建物の機械でした。建物が止まり、予約ページも止まりました。',
      '借りた1台は、この建物の機械の中にあります。建物が止まれば、いっしょに止まります。',
    ]
    quiz(
      [{ label: 'クラウドなので動き続ける', wide: true }, { label: '止まる' }],
      '予約ページは、どうなるでしょう？',
      1,
      async (i, shown) => {
        setup(start(), 'picture', true)
        mission.innerHTML = MISSION.outage
        // 停電すると、建物の中の機械は、ほかの人の分も全部止まる
        update({ ...blackout(world), glow: '' })
        if (!(await sleep(calm ? 250 : 700, alive))) return false
        update({ lines: ['地域 東京', 'サーバー 1台', '応答がありません'] })
        if (!(await openPage(alive))) return false
        say(`${mark(i === 1, shown)}${REASON[i]}`)
        return true
      },
    )
  },

  /* 4. 借りているあいだは、だれも使っていなくても払い続ける。返すと止まる */
  (alive) => {
    const start = (): Partial<World> => ({ time: '受付の終わり', mine: 'running', lines: LINES.running, note: `請求 ${yen(0)}`, glow: 'mine' })
    setup(start())
    mission.innerHTML = MISSION.idle
    const STOPS: Stop[] = ['wait', 'close', 'return']
    const REASON: Record<Stop, string> = {
      wait: 'だれも開かなくても、借りているあいだは料金がかかります。3か月分の請求が来ました。',
      close: '画面を閉じても、建物の機械は借りたままです。3か月分の請求が来ました。',
      return: `${term('give', '返した')}日から、請求は増えません。空いた分は、ほかの人が借りていきました。`,
    }
    quiz(
      [{ label: 'このまま様子を見る' }, { label: 'PC の画面を閉じる' }, { label: '借りた1台を返す', wide: true }],
      '請求を止めるには？',
      2,
      async (i, shown) => {
        const how = STOPS[i]
        setup(start(), 'picture', true)
        mission.innerHTML = MISSION.idle
        if (how === 'close') update({ closed: true, glow: '' })
        if (how === 'return') update({ mine: 'returned', lines: ['地域 東京', 'サーバー なし', '返しました'], glow: '' })
        for (let month = 1; month <= 3; month++) {
          if (!(await sleep(calm ? 250 : 650, alive))) return false
          update({ time: `${month}か月後`, note: `請求 ${yen(billAfter(how, month))}`, ...(how === 'return' && month === 2 ? { mine: 'taken' as const } : {}) })
        }
        // 3か月後に、あなたの区切りがどうなったかを光らせて見せる(借りたまま、または、ほかの人が借りた)
        update({ glow: 'mine' })
        say(`${mark(!stillRenting(how), shown)}${REASON[how]}`)
        return true
      },
    )
  },

  /* 5. まとめ */
  () => {
    setup({}, 'ending')
    mission.innerHTML = MISSION.ending
    ending.innerHTML = `<q>「どこの、だれの機械を借りていますか。止まったとき、払い過ぎたとき、どうなりますか？」</q>
      <p>${term('cloud', 'クラウド')}は、クラウドの会社が建物に並べたコンピューターを、使う分だけ、すぐに借りる仕組みです。機械が消えたわけではありません。</p>
      <ul>
        <li><b>どこの、だれの</b>: 借りた1台は、クラウドの会社のデータセンターの中にあり、${term('others', 'ほかの人')}と同じ機械を分けて使っています。データが置かれる国は、借りるときの地域の設定で決まります。</li>
        <li><b>止まったとき</b>: その建物が止まれば、借りた1台も止まります。</li>
        <li><b>払い過ぎたとき</b>: 借りているあいだは、使われていなくても払い続けます。要らなくなったら返します。</li>
      </ul>`
    const top = document.createElement('a')
    top.href = '../../index.html'
    top.textContent = 'トップへもどる'
    controls.append(top)
  },
])

flow.go(0)
