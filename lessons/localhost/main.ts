import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { verdict } from '../../shared/verdict.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { ROUTES, blank, describe, draw, side, type Kind, type Page, type Picture, type RouteName, type Side } from './art.ts'
import { URL_TEXT, open, type Host, type Machine, type Result, type World } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const picture = $<SVGSVGElement>('#picture')
const art = $('#art')
const trip = $('#trip')
const ending = $('#ending')
const more = $<HTMLDetailsElement>('#more')
const sceneBox = $('#scene')
const panel = $('#panel')

/* ---- 絵 ---- */

let pic: Picture
function render() {
  art.innerHTML = draw(pic)
  picture.setAttribute('aria-label', describe(pic))
}
const update = (change: Partial<Picture>) => {
  Object.assign(pic, change)
  render()
}
const setLeft = (change: Partial<Side>) => update({ left: { ...pic.left, ...change } })
const setRight = (change: Partial<Side>) => update({ right: pic.right && { ...pic.right, ...change } })
const addTrail = (route: RouteName, kind: Kind) => update({ trails: [...pic.trails, { route, kind }] })

/** 道の上の点を、端から端まで取り出す。点を動かすときに使う */
function pointsOf(route: RouteName) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', ROUTES[route])
  path.setAttribute('visibility', 'hidden')
  trip.append(path)
  const length = path.getTotalLength()
  const points = Array.from({ length: 25 }, (_, i) => {
    const p = path.getPointAtLength((length * i) / 24)
    return [p.x, p.y] as [number, number]
  })
  path.remove()
  return points
}

/** 頼みや返事が、道の上を1回通る。通ったあと、頼みの道は線として残す(だれの頼みが、どこへ行ったかが分かるように)。
 *  動きを減らしているときは、点を動かさず、線をすぐに出すだけにする(待ち時間は長くしない。W31) */
async function travel(route: RouteName, kind: Kind | 'answer', alive: Alive, options: { back?: boolean; keep?: boolean } = {}) {
  const keep = options.keep ?? kind !== 'answer'
  if (calm) {
    if (keep && kind !== 'answer') addTrail(route, kind)
    return sleep(250, alive)
  }
  const points = pointsOf(route)
  if (options.back) points.reverse()
  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
  dot.setAttribute('r', '5.5')
  dot.setAttribute('class', `dot ${kind}`)
  trip.append(dot)
  const ms = route === 'loopLeft' || route === 'loopRight' ? 800 : 1100
  dot.animate(
    points.map(([x, y]) => ({ transform: `translate(${x}px, ${y}px)` })),
    { duration: ms, easing: 'ease-in-out', fill: 'forwards' },
  )
  const ok = await sleep(ms, alive)
  dot.remove()
  if (ok && keep && kind !== 'answer') addTrail(route, kind)
  return ok
}

/* ---- 言葉 ---- */

addTerms({
  localhost: {
    title: 'localhost',
    body: '<p>「この機械自身」を指す名前です。PC で開けばその PC を、スマホで開けばそのスマホを指します。リクエストは機械の外へ出ません。</p><p>インターネットのどこかにある、決まった1台の名前ではありません。数字で書くと <code>127.0.0.1</code> で、こちらに書きかえても同じです。</p>',
  },
  devserver: {
    title: '開発サーバー',
    body: '<p>作っている途中のアプリを、自分の PC で動かして確かめるためのプログラムです。ターミナルで <code>npm run dev</code> のような命令を打つと動き始め、止めるか PC を閉じると止まります。</p>',
  },
  url: {
    title: 'URL',
    body: '<p>ページの場所を書いたアドレスです。<code>localhost:3000</code> は「localhost という機械の、3000番のポート」という意味です。</p><p>ポートは、1台の機械の中で、どのプログラムにリクエストを届けるかを決める番号です。開発サーバーは、決まった番号でリクエストを待ちます。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>ブラウザが「このページをください」と送るお願いです。URL に書いた機械の、書いた番号(ポート)に届けられます。</p>',
  },
  refused: {
    title: '接続が拒否されました',
    body: '<p>頼んだ先の機械の、その番号(ここでは 3000番)で待っているプログラムがいないときに出ます。機械がすぐに断ったという意味で、パスワードや権限の話ではありません。ブラウザによって、出る文は少し違います。</p>',
  },
  tunnel: {
    title: 'トンネル',
    body: '<p>PC の中で動いている開発サーバーに、外から届くアドレスを付ける仕組みです。届く先は PC の中のままなので、PC を閉じたり、開発サーバーを止めたりすると、見られなくなります。</p>',
  },
  hosting: {
    title: '公開用のサーバー',
    body: '<p>いつも電源が入っていて、インターネットのどこからでも届く場所にある機械です。作ったアプリをここに置く(公開する)と、あなたの PC を閉じても動き続けます。クラウドの会社が貸しているものを使うことが多いです。</p>',
  },
})

/** 場面ごとに、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  open: `AI に作ってもらった買い物メモのアプリを、${term('devserver', '開発サーバー')}で動かしました。画面に出た ${term('url', 'URL')} を PC のブラウザで開きます。`,
  send: 'うまく動いたので、同じ URL を遠くに住む友だちにチャットで送りました。',
  who: '今度は手元のほかの機械で開いてみます。あなたのスマホは、PC と同じ Wi-Fi につながっています。',
  publish: '友だちにいつでも見てもらいたいです。ただし、夜は PC を閉じて寝ます。',
  ending: '人に見せたいアプリができたら、こう聞いてみましょう。',
}
steadyText(mission, Object.values(MISSION))

/* ---- 操作 ---- */

interface Action {
  label: string
  run: () => void
  quiet?: boolean
  pressed?: boolean
}
/** 主な操作は、絵のすぐ下に続けて置く。ask は、ボタンだけでは何を選ぶか分からないときに、ボタンのすぐ上に置く短い問い */
function setControls(actions: Action[], ask = '') {
  controls.replaceChildren(
    ...(ask ? [Object.assign(document.createElement('p'), { className: 'ask', textContent: ask })] : []),
    ...actions.map(({ label, run, quiet, pressed }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      if (quiet) b.classList.add('quiet')
      if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed))
      b.onclick = run
      return b
    }),
  )
  revealAbove(voice, panel)
}

/** 動いているあいだは、ボタンを押せなくする(消さない)。続けて押して、結果が混ざらないようにする */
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
function setup(p: Partial<Picture>, layout: 'picture' | 'ending' = 'picture', keep = false) {
  closeTerms()
  trip.replaceChildren()
  pic = { ...blank(), ...p }
  render()
  say('')
  if (!keep) controls.replaceChildren()
  sceneBox.hidden = layout === 'ending'
  ending.hidden = layout !== 'ending'
  more.hidden = layout !== 'ending'
  more.open = false
}

/** 答えの場面の、ボタンの並び。答えると、選んだボタンに印が付く。正解したら「次へ」が出る */
function quiz(options: string[], ask: string, right: number, answer: (i: number, shown: boolean) => Promise<boolean>) {
  let picked = -1
  let solved = false
  const show = () =>
    setControls(
      [
        ...options.map((label, i) => ({ label, pressed: picked === i, run: () => choose(i) })),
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

/** その機械のブラウザで URL を開く。頼みが本当に行く道を通り、届いた先の様子とブラウザの画面を変える */
async function openFrom(who: 'left' | 'right', host: Host, opener: Machine, world: World, alive: Alive) {
  const set = who === 'left' ? setLeft : setRight
  const kind: Kind = who === 'left' ? 'pc' : 'phone'
  set({ url: URL_TEXT[host], page: 'loading' })
  if (!(await sleep(calm ? 120 : 350, alive))) return false
  const result = open(host, opener, world)
  if (host === 'localhost') {
    const loop: RouteName = who === 'left' ? 'loopLeft' : 'loopRight'
    if (!(await travel(loop, kind, alive))) return false
    // 頼みが届いて初めて、その機械の 3000番の中が見える
    set({ slot: result === 'page' ? 'dev' : 'empty' })
    if (result === 'page' && !(await travel(loop, 'answer', alive, { back: true }))) return false
    set({ page: screen(result), tag: `localhost = ${opener === 'pc' ? 'この PC' : 'このスマホ'}` })
    return true
  }
  if (host === 'tunnel') {
    if (result === 'page') {
      if (!(await travel('tunnel', kind, alive))) return false
      if (!(await travel('tunnel', 'answer', alive, { back: true }))) return false
    } else if (!(await travel('tunnelGate', kind, alive))) return false
    set({ page: screen(result) })
    return true
  }
  if (!(await travel('toPublic', kind, alive))) return false
  if (!(await travel('toPublic', 'answer', alive, { back: true }))) return false
  set({ page: screen(result) })
  return true
}

/** ブラウザに出る画面。ページが返ってきたら、アプリの画面 */
const screen = (r: Result): Page => (r === 'page' ? 'app' : r)

/** 夜になって、PC を閉じる。PC の中の開発サーバーも止まる */
async function night(alive: Alive) {
  if (!(await sleep(calm ? 200 : 700, alive))) return false
  update({ trails: [], asleep: true, left: { ...pic.left, chip: '夜', slot: 'stopped' }, right: pic.right && { ...pic.right, page: 'blank' } })
  return sleep(calm ? 200 : 700, alive)
}

/* ---- 場面 ---- */

const APP_ON_PC = { url: URL_TEXT.localhost, page: 'app', slot: 'dev' } as const

const flow = createScenes([
  /* 1. localhost は、開いた機械自身。PC のブラウザの頼みは、PC の外へ出ずに、同じ PC の開発サーバーへ戻る */
  (alive) => {
    const start = (): Partial<Picture> => ({ left: side('あなたの PC', { url: URL_TEXT.localhost, slot: 'dev' }), glow: 'left-url' })
    setup(start())
    mission.innerHTML = MISSION.open
    const REASON = [
      `${term('request', 'リクエスト')}は PC の外へ出ていません。${term('localhost')} は開いた機械自身を指す名前で、同じ PC の開発サーバーが答えました。`,
      `${term('localhost')} は開いた機械自身を指す名前です。${term('request', 'リクエスト')}は PC の外へ出ずに、同じ PC の開発サーバーに届きました。`,
    ]
    quiz(['インターネットから', 'この PC の中から'], 'ページはどこから届く？', 1, async (i, shown) => {
      setup({ ...start(), glow: '' }, 'picture', true)
      mission.innerHTML = MISSION.open
      if (!(await openFrom('left', 'localhost', 'pc', { pcAwake: true, published: false }, alive))) return false
      say(`${mark(i === 1, shown)}${REASON[i]}`)
      return true
    })
  },

  /* 2. 友だちのスマホの localhost は、友だちのスマホ自身。その中に開発サーバーはない */
  (alive) => {
    const start = (): Partial<Picture> => ({ left: side('あなたの PC', APP_ON_PC), right: side('友だちのスマホ'), glow: 'right' })
    setup(start())
    mission.innerHTML = MISSION.send
    const REASON = [
      `URL の文字は届きましたが、アプリは届いていません。友だちのスマホは localhost を自分自身と読み、その中に開発サーバーはありませんでした。`,
      `友だちのスマホは localhost を自分自身と読みました。その中の 3000番で待っているプログラムはないので、「${term('refused', '接続が拒否されました')}」と出ました。`,
    ]
    quiz(['同じページが見える', 'つながらない'], '友だちのスマホでは？', 1, async (i, shown) => {
      setup({ ...start(), glow: '' }, 'picture', true)
      mission.innerHTML = MISSION.send
      // チャットで送るのは、URL の文字だけ。インターネットを通って、友だちのスマホに届く
      if (!(await travel('chat', 'chat', alive))) return false
      if (!(await openFrom('right', 'localhost', 'phone', { pcAwake: true, published: false }, alive))) return false
      say(`${mark(i === 1, shown)}${REASON[i]}`)
      return true
    })
  },

  /* 3. 見えるかどうかは、だれが開くかではなく、どの機械で開くかで決まる */
  (alive) => {
    const start = (): Partial<Picture> => ({ left: side('あなたの PC', APP_ON_PC), right: side('あなたのスマホ') })
    setup(start())
    mission.innerHTML = MISSION.who
    const REASON = [
      'あなたのスマホでも、localhost はそのスマホ自身です。同じ Wi-Fi でも、リクエストは PC へは行きません。',
      '同じ PC の中なら、どのブラウザでも開けます。見えるかどうかは、だれが開くかではなく、どの機械で開くかで決まります。',
    ]
    quiz(['あなたのスマホ', 'PC の別のブラウザ'], '同じページが見えるのは？', 1, async (i, shown) => {
      setup(start(), 'picture', true)
      mission.innerHTML = MISSION.who
      const world = { pcAwake: true, published: false }
      if (i === 0) {
        update({ glow: 'right' })
        if (!(await sleep(calm ? 100 : 300, alive))) return false
        update({ glow: '' })
        if (!(await openFrom('right', 'localhost', 'phone', world, alive))) return false
      } else {
        // PC の中の、もう1つのブラウザ。開く前は何も出ていない
        setLeft({ chip: '別のブラウザ', url: '', page: 'blank' })
        update({ glow: 'left-url' })
        if (!(await sleep(calm ? 100 : 300, alive))) return false
        update({ glow: '' })
        if (!(await openFrom('left', 'localhost', 'pc', world, alive))) return false
      }
      say(`${mark(i === 1, shown)}${REASON[i]}`)
      return true
    })
  },

  /* 4. いつも見てもらうには、いつも動いていて、外から届く場所に置く。PC を閉じても動くかで分かれる */
  (alive) => {
    const start = (): Partial<Picture> => ({ left: side('あなたの PC', { ...APP_ON_PC, chip: '昼' }), right: side('友だちのスマホ') })
    setup(start())
    mission.innerHTML = MISSION.publish
    const REASON = [
      `昼は見えましたが、届く先は PC の中の開発サーバーでした。${term('tunnel', 'トンネル')}を付けても、PC を閉じるといっしょに止まります。`,
      `アプリは、いつも電源が入っている${term('hosting', '公開用のサーバー')}で動いています。PC を閉じても、友だちは見られます。`,
    ]
    quiz(['PC に外からの入口を付ける', 'サーバーで公開する'], 'どうしますか？', 1, async (i, shown) => {
      setup(start(), 'picture', true)
      mission.innerHTML = MISSION.publish
      if (i === 0) {
        update({ tunnel: true })
        if (!(await sleep(calm ? 150 : 500, alive))) return false
        if (!(await openFrom('right', 'tunnel', 'phone', { pcAwake: true, published: false }, alive))) return false
        if (!(await night(alive))) return false
        if (!(await openFrom('right', 'tunnel', 'phone', { pcAwake: false, published: false }, alive))) return false
      } else {
        update({ server: 'empty' })
        if (!(await sleep(calm ? 150 : 500, alive))) return false
        // PC で作ったアプリを、公開用のサーバーに置く
        if (!(await travel('deploy', 'deploy', alive))) return false
        update({ server: 'app' })
        if (!(await openFrom('right', 'public', 'phone', { pcAwake: true, published: true }, alive))) return false
        if (!(await night(alive))) return false
        if (!(await openFrom('right', 'public', 'phone', { pcAwake: false, published: true }, alive))) return false
      }
      say(`${mark(i === 1, shown)}${REASON[i]}`)
      return true
    })
  },

  /* 5. まとめ */
  () => {
    setup({}, 'ending')
    mission.innerHTML = MISSION.ending
    ending.innerHTML = `<q>「これは、だれの機械で動いていますか。私が PC を閉じても動きますか？」</q>
      <p>${term('localhost')} は、開いた機械自身を指す名前です。localhost の URL を送っても、相手の機械は自分の中を探すだけで、あなたの PC には届きません。</p>
      <ul>
        <li><b>だれの機械で</b>: 開発サーバーは、作った人の PC の中で動いています。URL を送っても、アプリそのものは送られていません。</li>
        <li><b>PC を閉じたら</b>: 開発サーバーも止まります。いつでも見てもらうには、いつも動いていて外から届く、公開用のサーバーに置きます。</li>
      </ul>`
    const top = document.createElement('a')
    top.href = '../../index.html'
    top.textContent = 'トップへもどる'
    controls.append(top)
  },
])

flow.go(0)
