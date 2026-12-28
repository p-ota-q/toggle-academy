import { $, calm, el, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { all, ARTICLE, fullTops, htmlOnly, looks, middle, NOTHING, SHOP, shifts, under, withSize, type Arrived, type Block } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const stage = $('#stage')
const barView = $('#bar')
const screen = $('#screen')
const whoView = $('#who')
const events = $('#events')
const outcome = $('#outcome')
const code = $('#code')
const ending = $('#ending')

addTerms({
  html: {
    title: 'HTML',
    body: '<p>ページの文字やボタン、画像を置く場所などを書いたファイルです。ブラウザは最初にこれを受け取り、中に書かれた画像などは、そのあとで別に頼みます。</p>',
  },
  browser: {
    title: 'ブラウザ',
    body: '<p>Web のページを見るためのアプリです。届いた HTML や画像から、画面を組み立てて描きます。</p>',
  },
  line: {
    title: '回線',
    body: '<p>スマホやパソコンが、インターネットにつながる道のことです。電波が弱い場所や混んでいる時間は、データが届くのに時間がかかります。</p>',
  },
  img: {
    title: 'img',
    body: '<p>HTML で画像を出す書き方です。src に画像のファイルの名前を書きます。alt は、画像が見えない人や、画像が出ないときのための説明の文です。</p>',
  },
  size: {
    title: 'width と height',
    body: '<p>画像の幅と高さを、HTML の中に書いておくものです。ブラウザは画像が届く前に、これを見て場所を空けられます。</p><p>画面に出す大きさは CSS で変えてもかまいません。ブラウザは、幅と高さの比から高さを出します。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>スマホやパソコンから頼まれて、ページや画像、広告などを返すコンピューターです。</p>',
  },
  layoutshift: {
    title: 'レイアウトシフト',
    body: '<p>ページを開いたあと、あとから届いたものに押されて、すでに描かれていた文字やボタンの場所がずれることです。</p><p>押したり開いたりした結果として、わざと動かすものは含みません。</p>',
  },
  cls: {
    title: 'CLS',
    body: '<p>Cumulative Layout Shift の略です。1回ごとのずれを、ずれた範囲の広さと距離から数にし、続けて起きたずれのまとまりのうち、いちばん大きいものを CLS とします。0.1 以下がよいとされます。</p>',
  },
  cwv: {
    title: 'Core Web Vitals',
    body: '<p>Google が決めた、ページの使いやすさを測る3つの数です。表示の速さ(LCP)、押したときの反応の速さ(INP)、表示のずれ(CLS)があります。</p>',
  },
  imageopt: {
    title: '画像の最適化',
    body: '<p>画面に出す大きさに合わせて画像を小さくする、軽い形式(WebP や AVIF など)にする、といった工夫で、画像を早く届けることです。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下のスマホの絵が動かない(W37) */
const MISSION = {
  dev: '作った人が、お店の商品のページを手元のスマホで開きます。見終わったら「戻る」を押します。',
  slow: '同じページを、お客さんが電波の弱い電車の中で開きます。開いたら「戻る」を押してください。',
  why: '「戻る」に指を下ろしたのに、「この商品を買う」が押されました。指が届くまでに、何が起きたのでしょうか？',
  fix: `お客さんが「戻る」を押せるように、ページの${term('html', 'HTML')}を直します。どう直しますか？`,
  find: `別のサイトの記事のページです。遅い${term('line', '回線')}で開くと、あとから「次の記事へ」を押し下げるのはどれでしょうか？`,
  ending: 'ページを見たら、これを聞けます。',
}
steadyText(mission, Object.values(MISSION))

/* ---------- 操作 ---------- */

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

/** 答えの理由や結果を、変わった画面のすぐ下に要点だけ出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  // 理由の文が下の操作欄の裏に隠れるときだけ、隠れた分を送る。ボタンが変わったあとで測る(W34、W26)
  if (html) revealAbove(voice, panel)
}

/** 待つ。動きを減らしているときは、待ち時間も短くする(結果が出るまでを、ふつうより長くしない。W31) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 250) : ms, alive)

/* ---------- スマホの絵 ---------- */

/** ページの上の余白(px)。ブロックの場所は、この下から数える */
const TOP = 8
const TEXT: Record<string, string> = {
  banner: '冬のセール',
  title: 'ステンレスの水筒',
  price: '2,800円',
  buy: 'この商品を買う',
  return: '戻る',
  heading: '週末の山歩き',
  photo: '山の写真',
  ad: '広告',
  next: '次の記事へ',
}

interface Phone {
  blocks: Block[]
  arrived: Arrived
  /** 届いたものに合わせて描き直す */
  draw(arrived: Arrived): void
  /** key のブロックも届いたことにする */
  arrive(key: string): void
  part(key: string): HTMLElement
  finger: HTMLElement
}
/** スマホの画面を作り直す。ブロックは、全部が届いたときの場所に置き、まだ届いていないものの分だけ上にずらして描く */
function makePhone(blocks: Block[], bar: string): Phone {
  barView.textContent = bar
  delete screen.dataset.slow
  const tops = fullTops(blocks)
  const parts = new Map<string, HTMLElement>()
  screen.replaceChildren()
  blocks.forEach((b, i) => {
    const part = el('div', `blk blk-${b.key} none`, TEXT[b.key])
    part.style.top = `${TOP + tops[i]}px`
    part.style.height = `${b.h}px`
    screen.append(part)
    parts.set(b.key, part)
  })
  const finger = el('span', 'finger')
  screen.append(finger)
  const phone: Phone = {
    blocks,
    arrived: NOTHING,
    draw(arrived) {
      phone.arrived = arrived
      const moved = shifts(blocks, arrived)
      const seen = looks(blocks, arrived)
      blocks.forEach((b, i) => {
        const part = parts.get(b.key)!
        part.classList.toggle('none', seen[i] === 'none')
        part.classList.toggle('reserved', seen[i] === 'reserved')
        part.style.transform = moved[i] ? `translateY(${moved[i]}px)` : ''
      })
    },
    arrive(key) {
      phone.draw({ html: true, late: new Set([...phone.arrived.late, key]) })
    },
    part: (key) => parts.get(key)!,
    finger,
  }
  phone.draw(NOTHING)
  return phone
}

/** 右の「起きた順」。4行分の場所を、いつも取っておく(行が増えても、まわりが動かない) */
let rows: HTMLElement[] = []
function setEvents(labels: string[]) {
  rows = [0, 1, 2, 3].map((i) => el('li', '', labels[i] ?? ''))
  events.replaceChildren(...rows)
}
function mark(i: number) {
  rows.forEach((r) => r.classList.remove('now'))
  rows[i]?.classList.add('on', 'now')
}
const markDone = () => rows.forEach((r) => r.classList.remove('now'))
function setOutcome(text = '', kind: 'ok' | 'bad' | '' = '') {
  outcome.textContent = text
  outcome.className = `outcome ${kind}`
}

/** 指を、今「戻る」が描かれている場所に向けて下ろす。指が届くまでのあいだに arrives が届く。押されたボタンの key を返す */
async function tap(
  alive: Alive,
  phone: Phone,
  opts: { ms: number; arrives?: string; arriveAt?: number; start: number; arrived?: number; land: number },
): Promise<string | null> {
  const y = middle(phone.blocks, phone.arrived, 'return')
  const { finger } = phone
  finger.style.top = `${TOP + y}px`
  finger.classList.remove('down')
  phone.part('return').classList.remove('hl')
  finger.classList.add('on')
  mark(opts.start)
  // 指が近づいてくるところ。動きを減らしているときは、輪が出るだけにする
  if (!calm) finger.animate([{ transform: 'scale(2.4)', opacity: 0.1 }, { transform: 'scale(1)', opacity: 0.95 }], { duration: opts.ms, easing: 'ease-in' })
  const at = opts.arriveAt ?? 0.4
  if (!(await pause(opts.ms * at, alive))) return null
  if (opts.arrives) {
    phone.arrive(opts.arrives)
    if (opts.arrived !== undefined) mark(opts.arrived)
  }
  if (!(await pause(opts.ms * (1 - at), alive))) return null
  finger.classList.add('down')
  mark(opts.land)
  const hit = under(phone.blocks, phone.arrived, y)
  if (hit) phone.part(hit).classList.add(hit === 'return' ? 'pressed-ok' : 'pressed-bad')
  if (!(await pause(300, alive))) return null
  markDone()
  if (hit === 'return') setOutcome('前のページに戻りました', 'ok')
  else if (hit === 'buy') setOutcome('注文が確定しました', 'bad')
  return hit
}

/** ページを開く。速い回線では HTML と画像がほとんど同時に、遅い回線では HTML だけが先に届く */
async function open(alive: Alive, phone: Phone, line: 'fast' | 'slow') {
  if (!(await pause(line === 'fast' ? 300 : 600, alive))) return false
  phone.draw(line === 'fast' ? all(phone.blocks) : htmlOnly())
  mark(0)
  return true
}

const FAST_EVENTS = ['HTML と画像', '指を下ろしはじめる', '指が画面に届く']
const SLOW_EVENTS = ['HTML', '指を下ろしはじめる', '画像', '指が画面に届く']
const FAST_TAP = { ms: 900, start: 1, land: 2 }
const SLOW_TAP = { ms: 900, arrives: 'banner', start: 1, arrived: 2, land: 3 }

/* ---------- ページの HTML ---------- */

interface Line {
  src: string
  explain: string
  tall?: boolean
}
function showCode(lines: Line[]) {
  code.hidden = false
  code.replaceChildren(
    ...lines.map((l, i) => {
      const li = el('li', `line${l.tall ? ' tall' : ''}`)
      const details = el('details', 'explain')
      const summary = el('summary', '', '?')
      summary.setAttribute('aria-label', `${i + 1}行目の意味`)
      const p = el('p')
      p.innerHTML = l.explain
      details.append(summary, p)
      li.append(el('code', 'src', l.src), details)
      return li
    }),
  )
}
/** 1行目の HTML を書きかえて、黄色で示す。null なら元に戻す */
function rewrite(first: string, src: string | null) {
  const line = code.querySelector('.line')
  const view = line?.querySelector('.src')
  if (!line || !view) return
  view.textContent = src ?? first
  line.classList.toggle('changed', src !== null)
}

/* ---------- 問い ---------- */

interface Option {
  label: string
  right: boolean
  why: string
  /** その答えで起きることを見せる。途中で別の場面へ移ったら false */
  act(alive: Alive): Promise<boolean>
}
/** 答えを選ぶと、その答えで起きることを動かし、○× と理由を出す。外したら「答えを見る」、当たったら次への道を出す */
function quiz(alive: Alive, options: Option[], forward: Action) {
  let solved = false
  let missed = false
  let turn = 0
  const draw = (picked?: Option) => {
    const acts: Action[] = options.map((o) => ({ label: o.label, run: () => void pick(o), style: 'pick' }))
    if (solved) acts.push({ ...forward, style: 'go' })
    else if (missed) acts.push({ label: '答えを見る', run: () => void show(), style: 'quiet' })
    const buttons = setControls(...acts)
    buttons.forEach((b, i) => b.classList.toggle('picked', options[i] === picked))
  }
  const pick = async (o: Option) => {
    const my = ++turn
    say('')
    controls.querySelectorAll('button').forEach((b) => b.classList.toggle('picked', b.textContent === o.label))
    lockControls(true)
    if (!(await o.act(alive)) || my !== turn) return
    if (o.right) solved = true
    else missed = true
    draw(o)
    say(`${verdict(o.right)}${o.why}`)
  }
  const show = async () => {
    const answer = options.find((o) => o.right)!
    const my = ++turn
    say('')
    lockControls(true)
    if (!(await answer.act(alive)) || my !== turn) return
    solved = true
    draw(answer)
    say(`答えは「${answer.label}」です。${answer.why}`)
  }
  draw()
}

/* ---------- 場面 ---------- */

const SHOP_BAR = '雑貨のお店'

/** 1. 作った人の手元(速い回線) */
function sceneDev(alive: Alive) {
  mission.textContent = MISSION.dev
  stage.hidden = false
  const phone = makePhone(SHOP, SHOP_BAR)
  whoView.textContent = '作った人の手元(速い回線)'
  setEvents(FAST_EVENTS)
  const push = async () => {
    lockControls(true)
    if (!(await tap(alive, phone, FAST_TAP))) return
    setControls({ label: 'お客さんのスマホでは？', run: () => flow.next(), style: 'go' })
    say(`作った人の手元では、画像も${term('html', 'HTML')}とほとんど同時に届くので、何も動きません。`)
  }
  const start = async () => {
    lockControls(true)
    if (!(await open(alive, phone, 'fast'))) return
    phone.part('return').classList.add('hl')
    setControls({ label: '「戻る」を押す', run: () => void push(), style: 'go' })
  }
  setControls({ label: 'ページを開く', run: () => void start(), style: 'go' })
}

/** 2. お客さんのスマホ(遅い回線)。自分で「戻る」を押す */
function sceneSlow(alive: Alive) {
  mission.textContent = MISSION.slow
  stage.hidden = false
  const phone = makePhone(SHOP, SHOP_BAR)
  whoView.textContent = 'お客さんのスマホ(遅い回線)'
  setEvents(SLOW_EVENTS)
  const push = async () => {
    lockControls(true)
    if (!(await tap(alive, phone, SLOW_TAP))) return
    setControls({ label: '何が起きた？', run: () => flow.next(), style: 'go' })
    say('このお店では、1回押すだけで注文が確定します。')
  }
  const start = async () => {
    lockControls(true)
    if (!(await open(alive, phone, 'slow'))) return
    phone.part('return').classList.add('hl')
    setControls({ label: '「戻る」を押す', run: () => void push(), style: 'go' })
  }
  setControls({ label: 'ページを開く', run: () => void start(), style: 'go' })
}

/** 3. ゆっくり見直して、何が起きたかを選ぶ */
function sceneWhy(alive: Alive) {
  mission.textContent = MISSION.why
  stage.hidden = false
  whoView.textContent = 'お客さんのスマホ(ゆっくり再生)'
  let phone = makePhone(SHOP, SHOP_BAR)
  /** 指を下ろしはじめたところまで戻す */
  const rewind = () => {
    phone = makePhone(SHOP, SHOP_BAR)
    screen.dataset.slow = ''
    setEvents(SLOW_EVENTS)
    setOutcome()
    phone.draw(htmlOnly())
    phone.finger.style.top = `${TOP + middle(SHOP, htmlOnly(), 'return')}px`
    phone.finger.classList.add('on')
    mark(0)
    mark(1)
  }
  rewind()
  /** 見るところを青で囲んでから、ゆっくり再生する */
  const replay = (focus: string[]) => async (a: Alive) => {
    rewind()
    for (const key of focus) (key === 'finger' ? phone.finger : phone.part(key)).classList.add('focus')
    if (!(await pause(300, a))) return false
    return (await tap(a, phone, { ...SLOW_TAP, ms: 2000 })) !== null
  }
  quiz(
    alive,
    [
      {
        label: '指がずれた',
        right: false,
        why: '指は同じ場所に下りています。動いたのは、画面の中身のほうです。',
        act: replay(['finger']),
      },
      {
        label: '並びが入れかわった',
        right: false,
        why: '「この商品を買う」が上で「戻る」が下の並びは、変わっていません。2つとも下にずれました。',
        act: replay(['buy', 'return']),
      },
      {
        label: '中身が押し下げられた',
        right: true,
        why: `画像が届いて場所を取った分だけ、下の中身が押し下げられました。${term('browser', 'ブラウザ')}は届いたものから順に描きますが、画像の大きさは届くまで分からないので、場所を空けずに描いていました。`,
        act: replay(['banner']),
      },
    ],
    { label: '直す', run: () => flow.next() },
  )
}

/** 4. 直し方を選ぶ */
const BANNER_SRC = '<img src="sale.png" alt="冬のセール">'
function sceneFix(alive: Alive) {
  mission.innerHTML = MISSION.fix
  stage.hidden = false
  whoView.textContent = 'お客さんのスマホ(遅い回線)'
  const phone = makePhone(SHOP, SHOP_BAR)
  phone.draw(htmlOnly())
  setEvents(SLOW_EVENTS)
  mark(0)
  markDone()
  showCode([
    { src: BANNER_SRC, tall: true, explain: `セールの画像を出す${term('img', 'img')}の行です。ブラウザはこの行を読んでから、画像を別に頼みます。` },
    { src: '<button>この商品を買う</button>', explain: '押すとすぐに注文が確定するボタンです。' },
    { src: '<button>戻る</button>', explain: '前のページに戻るボタンです。' },
  ])
  /** その直し方で、お客さんがもう一度開いて「戻る」を押す */
  const replay = (how: 'size' | 'light' | 'fast') => async (a: Alive) => {
    setOutcome()
    rewrite(BANNER_SRC, how === 'size' ? '<img src="sale.png" alt="冬のセール" width="360" height="70">' : how === 'light' ? '<img src="sale-small.webp" alt="冬のセール">' : null)
    whoView.textContent = how === 'fast' ? '作った人の手元(速い回線)' : 'お客さんのスマホ(遅い回線)'
    const p = makePhone(how === 'size' ? withSize(SHOP, 'banner') : SHOP, SHOP_BAR)
    setEvents(how === 'fast' ? FAST_EVENTS : how === 'light' ? ['HTML', '指を下ろしはじめる', '画像(軽くした)', '指が画面に届く'] : SLOW_EVENTS)
    if (!(await open(a, p, how === 'fast' ? 'fast' : 'slow'))) return false
    if (!(await pause(250, a))) return false
    const tapping = how === 'fast' ? FAST_TAP : how === 'light' ? { ...SLOW_TAP, arriveAt: 0.25 } : SLOW_TAP
    return (await tap(a, p, tapping)) !== null
  }
  quiz(
    alive,
    [
      {
        label: '画像の幅と高さを書く',
        right: true,
        why: `${term('size', 'width と height')}で大きさが HTML に書いてあるので、ブラウザは画像が届く前から場所を空けて描きます。`,
        act: replay('size'),
      },
      {
        label: '画像を軽くする',
        right: false,
        why: '画像は HTML を読んでから頼むので、軽くしても HTML より後に届きます。届いた瞬間に押し下げることは変わりません。',
        act: replay('light'),
      },
      {
        label: '速い回線で確かめる',
        right: false,
        why: '速い回線では画像もすぐ届くので、動きません。お客さんの遅い回線では、まだ押し下げます。',
        act: replay('fast'),
      },
    ],
    { label: 'ほかのページでも', run: () => flow.next() },
  )
}

/** 5. 別のページで、あとから押し下げるものを探す */
function sceneFind(alive: Alive) {
  mission.innerHTML = MISSION.find
  stage.hidden = false
  whoView.textContent = 'お客さんのスマホ(遅い回線)'
  const BAR = '山の記事'
  let phone = makePhone(ARTICLE, BAR)
  const EVENTS = ['HTML', '写真', '広告']
  const reset = () => {
    phone = makePhone(ARTICLE, BAR)
    phone.draw(htmlOnly())
    setEvents(EVENTS)
    mark(0)
    markDone()
  }
  reset()
  showCode([
    { src: '<img src="yama.jpg" alt="山の写真" width="360" height="112">', tall: true, explain: `写真を出す行です。${term('size', 'width と height')}で、写真の大きさを書いてあります。` },
    { src: '<div class="ad"></div>', explain: `広告を入れる枠です。中の広告は、ページを開いたあとに、広告を配る${term('server', 'サーバー')}から届きます。` },
    { src: '<a href="next.html">次の記事へ</a>', explain: '次の記事へ進むリンクです。' },
  ])
  /** 選んだものと「次の記事へ」を青で囲み、選んだものが届くところまで進める */
  const watch = (key: 'heading' | 'photo' | 'ad') => async (a: Alive) => {
    reset()
    phone.part(key).classList.add('focus')
    phone.part('next').classList.add('focus')
    if (!(await pause(500, a))) return false
    if (key === 'heading') return true
    phone.arrive('photo')
    mark(1)
    if (!(await pause(700, a))) return false
    if (key === 'ad') {
      phone.arrive('ad')
      mark(2)
      if (!(await pause(700, a))) return false
    }
    markDone()
    return true
  }
  quiz(
    alive,
    [
      {
        label: '見出し',
        right: false,
        why: '見出しの文字は HTML の中にあるので、最初から描かれています。あとから大きさは変わりません。',
        act: watch('heading'),
      },
      {
        label: '写真',
        right: false,
        why: '写真は幅と高さが書いてあるので、届く前から場所が空いています。届いても下は動きません。',
        act: watch('photo'),
      },
      {
        label: '広告の枠',
        right: true,
        why: '広告の枠は高さが決まっていないので、広告が届いた瞬間に下を押し下げます。枠の高さを先に決めておけば動きません。',
        act: watch('ad'),
      },
    ],
    { label: 'まとめ', run: () => flow.next() },
  )
}

/** 6. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneDev, sceneSlow, sceneWhy, sceneFix, sceneFind, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    stage.hidden = true
    code.hidden = true
    code.replaceChildren()
    screen.replaceChildren()
    setOutcome()
    ending.hidden = true
  },
})

flow.go(0)
