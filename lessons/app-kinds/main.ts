import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  PEOPLE, STAY, WEB_DAY, WEB_FROM, WEB_UNTIL, grants, openApp, storeAt, tryUpdate, usingOld, webStart,
  type Kind, type Stage, type StoreState, type Version, type WebPhone, type Who, type Wish,
} from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const town = $('#town')
const band = $('#band')
const when = $('#when')
const phonesList = $('#phones')
const count = $('#count')
const plan = $('#plan')
const ending = $('#ending')

/** 1コマを見せる長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 160 : 520)

addTerms({
  web: {
    title: 'Web アプリ',
    body: '<p>ブラウザで開いて使うアプリです。画面を作るファイルは、開くたびにサーバーから受け取ります。端末に入れておく必要はありません。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>頼まれたら返事をするプログラムが動いている機械です。Web アプリのファイルは、ここに置いておき、開いた人のブラウザに渡します。</p>',
  },
  version: {
    title: '版(バージョン)',
    body: '<p>1.0、1.1 のような番号で、いつの時点の中身かを表します。直したり機能を足したりして、新しい版を出すことを「リリース」といいます。</p>',
  },
  native: {
    title: 'ネイティブアプリ',
    body: '<p>アプリストアから端末に入れて使うアプリです。中身は端末の中に入っていて、更新するまでその版のまま動きます。端末の機能(Bluetooth、カメラ、通知など)を広く使えます。</p>',
  },
  review: {
    title: 'アプリストアの審査',
    body: '<p>ストアを運営する会社(iPhone の App Store なら Apple、Google Play なら Google)が、出されたアプリが決まりに合っているかを確かめることです。直した版も、審査が通るまではストアに並びません。</p><p>Apple の案内では、多くは1日以内に終わります。混む時期や、決まりに合わないところがあると、もっとかかります。</p>',
  },
  autoupdate: {
    title: '自動の更新',
    body: '<p>新しい版がストアに出ると、持ち主が操作しなくても、端末が入れかえる仕組みです。いつ入るかは端末が決めます(Wi-Fi につながっているときなど)。</p><p>設定で切ることもでき、空き容量が足りないと入りません。</p>',
  },
  reload: {
    title: '読み込み直す',
    body: '<p>開いているページを、サーバーから受け取り直すことです。開いたままのページは、読み込み直すか、閉じて開き直すまで、前に受け取った版で動き続けます。</p>',
  },
  pwa: {
    title: 'PWA',
    body: '<p>ホーム画面にアイコンを置いて、アプリのように開ける Web アプリです。中身は Web アプリと同じくサーバーから受け取るので、ストアの審査はいりません。</p><p>iPhone では、ホーム画面に置いた Web アプリなら通知を受け取れます。ただし、使える端末の機能は、ストアのアプリより少なくなります。</p>',
  },
  notify: {
    title: '通知',
    body: '<p>アプリを開いていないときにも、端末の画面に出るお知らせです。</p>',
  },
  bluetooth: {
    title: 'Bluetooth',
    body: '<p>近くの機器と、線を使わずにつなぐ仕組みです。レジのプリンターやイヤホンなどで使います。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる(W37) */
const MISSION = {
  web: `合計が少なく出る不具合を直して、${term('version', '版')} 1.1 を${term('server')}に置きました。この${term('web')}を使う8人の手元には、いつ届くでしょうか？`,
  store: `同じ注文アプリを、ストアで配る${term('native')}としても出しています。直した 1.1 を${term('review', '審査')}に出して、時間を進めてください。`,
  who: '1か月たっても、2人の手元は 1.0 のままです。この2人の手元を 1.1 にできるのは、だれでしょうか？',
  planA: `新しいアプリを作ります。${term('pwa')}は、ホーム画面に置いて開ける Web アプリです。願いに合うのは、どの作り方でしょうか？`,
  planB: 'もう1つ、お店で使うアプリを作ります。今度の願いに合うのは、どの作り方でしょうか？',
  ending: '直したと聞いたら、これを聞けます。',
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
/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34)。下の操作欄に隠れたら、その分だけ送る */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}
/** 動きの印を付け直す(同じ印を続けて付けても、もう一度動くように) */
const replay = (e: Element, cls: string) => {
  e.classList.remove(cls)
  void (e as HTMLElement).offsetWidth
  e.classList.add(cls)
}
const chip = (v?: Version) => (v ? `<i class="chip ${v === '1.0' ? 'old' : 'new'}">${v}</i>` : '<i class="chip"></i>')

/* ---------- 8人の端末 ---------- */

interface PhoneLook {
  /** Web アプリで、開いているか。ストアのアプリは、いつも中身が入っている */
  open?: boolean
  version?: Version
  tag?: string
}
let phoneEls: HTMLElement[] = []
function makePhones(kind: 'web' | 'store') {
  phonesList.className = `phones ${kind}`
  phonesList.innerHTML = Array.from(
    { length: PEOPLE },
    (_, i) =>
      `<li class="phone"><span class="body"><span class="screen"></span><span class="slot"></span><span class="mark" aria-hidden="true"></span></span><span class="tag"></span><span class="visually-hidden">${i + 1}人目</span><span class="visually-hidden state"></span></li>`,
  ).join('')
  phoneEls = [...phonesList.querySelectorAll<HTMLElement>('.phone')]
}
function setPhone(i: number, look: PhoneLook, arrive = false) {
  const p = phoneEls[i]
  const store = phonesList.classList.contains('store')
  const open = store || !!look.open
  p.classList.toggle('open', !!look.open)
  p.classList.toggle('closed', !open)
  $('.slot', p).innerHTML = open ? chip(look.version) : ''
  $('.tag', p).textContent = look.tag ?? ''
  $('.state', p).textContent = open ? `: ${look.version} が入っている` : ': 閉じていて、何も入っていない'
  p.classList.remove('blocked', 'why', 'act')
  $('.mark', p).textContent = ''
  if (arrive) replay($('.slot .chip', p), 'arrive')
}
const markPhone = (i: number, mark: string, cls: 'blocked' | 'why' | 'act') => {
  const p = phoneEls[i]
  $('.mark', p).textContent = mark
  replay(p, cls)
}
const setCount = (label: string, n: number) => {
  count.innerHTML = `${label} <b class="${n ? 'bad' : 'good'}">${n}人</b>`
}

/* ---------- 1. Web アプリ ---------- */

const hour = (h: number) => `${h}:00`
function drawWeb(phones: WebPhone[], tags: string[] = []) {
  phones.forEach((p, i) => setPhone(i, { open: p.open, version: p.version, tag: tags[i] }))
  setCount('1.0 を使っている人', usingOld(phones))
}
function sceneWeb(alive: Alive) {
  town.hidden = false
  makePhones('web')
  band.innerHTML = `<div class="node server"><b>サーバー</b>${chip('1.1')}</div>`
  when.innerHTML = `<span class="clock"><small>今日</small><b id="time">${hour(WEB_FROM)}</b></span>`
  const time = $('#time')
  let phones = webStart()
  drawWeb(phones)
  mission.innerHTML = MISSION.web
  replay($('.server .chip', band), 'arrive')

  const reset = () => {
    phones = webStart()
    time.textContent = hour(WEB_FROM)
    drawWeb(phones)
  }
  const options = () =>
    setControls(
      { label: '次に開いたとき', run: () => void run('open') },
      { label: '本人が更新したとき', run: () => void run('update') },
      { label: '明日の朝に一斉に', run: () => void run('morning') },
    )
  options()

  async function run(guess: 'open' | 'update' | 'morning') {
    setControls()
    say('')
    reset()
    const tags: string[] = []
    for (let h = WEB_FROM + 1; h <= WEB_UNTIL; h++) {
      if (!(await sleep(beat(), alive))) return
      time.textContent = hour(h)
      for (const e of WEB_DAY.filter((e) => e.hour === h)) {
        phones = openApp(phones, e.who, '1.1')
        tags[e.who] = e.reload ? '読み込み直した' : ''
        drawWeb(phones, tags)
        setPhone(e.who, { open: true, version: '1.1', tag: tags[e.who] }, true)
      }
    }
    phones.forEach((p, i) => !p.open && (tags[i] = '開いていない'))
    drawWeb(phones, tags)
    const what = '開いた人から順に、サーバーの 1.1 を受け取りました。'
    if (guess === 'open') {
      say(`${verdict(true)}${what}開いたままだった人も、${term('reload', '読み込み直した')}ときに受け取りました。`)
      setControls({ label: 'ストアのアプリでは？', run: () => flow.next() })
      return
    }
    say(
      guess === 'update'
        ? `${verdict(false)}Web アプリには、お客さんが更新する操作がありません。${what}`
        : `${verdict(false)}明日まで待つ仕組みはありません。${what}`,
    )
    setControls(
      { label: 'もう一度選ぶ', style: 'quiet', run: () => (say(''), reset(), options()) },
      { label: 'ストアのアプリでは？', run: () => flow.next() },
    )
  }
}

/* ---------- 2. ストアで配るアプリ ---------- */

const STOPS: { stage: Stage; label: string }[] = [
  { stage: 'fixed', label: '直した日' },
  { stage: 'morning', label: '翌朝' },
  { stage: 'week', label: '1週間後' },
  { stage: 'month', label: '1か月後' },
]
function storeTown() {
  town.hidden = false
  makePhones('store')
  band.innerHTML = `<div class="node maker"><b>作った人</b>${chip('1.1')}</div><span class="arrow" aria-hidden="true">→</span><div class="node review"><b>審査</b>${chip()}</div><span class="arrow" aria-hidden="true">→</span><div class="node store"><b>ストア</b>${chip('1.0')}</div>`
  when.innerHTML = `<ol class="days">${STOPS.map((s) => `<li data-stage="${s.stage}">${s.label}</li>`).join('')}</ol>`
}
function drawStore(s: StoreState, stage: Stage, changed: number[] = []) {
  $('.review .chip', band).outerHTML = chip(s.review)
  $('.store .chip', band).outerHTML = chip(s.store)
  const at = stage === 'review' ? 'fixed' : stage
  when.querySelectorAll('li').forEach((li) => li.classList.toggle('now', li.dataset.stage === at))
  s.phones.forEach((v, i) => setPhone(i, { version: v, tag: stage === 'month' ? STAY[i] : '' }, changed.includes(i)))
  setCount('手元が 1.0 の人', s.phones.filter((v) => v === '1.0').length)
}
function sceneStore(alive: Alive) {
  storeTown()
  let stage: Stage = 'fixed'
  drawStore(storeAt(stage), stage)
  mission.innerHTML = MISSION.store
  const steps: { to: Stage; label: string; text: string }[] = [
    {
      to: 'review',
      label: '審査に出す',
      text: `ストアの会社が、ストアに出してよいかを確かめています。審査が通るまで、ストアは 1.0 を配り続けます。`,
    },
    { to: 'morning', label: '翌朝まで進める', text: `審査が通りました。夜のあいだに${term('autoupdate')}が入った3人だけが 1.1 になりました。` },
    { to: 'week', label: '1週間後まで進める', text: '自動の更新が入った人と、自分で更新した人が増えました。' },
    { to: 'month', label: '1か月後まで進める', text: '2人の手元には、まだ 1.0 が残っています。この2人が注文すると、合計は少なく出たままです。' },
  ]
  const offer = (n: number) => {
    const step = steps[n]
    if (!step) return setControls({ label: '残った2人には？', run: () => flow.next() })
    setControls({ label: step.label, run: () => void advance(n) })
  }
  async function advance(n: number) {
    const step = steps[n]
    setControls()
    say('')
    const before = storeAt(stage)
    const after = storeAt(step.to)
    if (step.to === 'review') {
      drawStore(after, step.to)
      replay($('.review .chip', band), 'arrive')
    } else {
      // 審査が通ってストアに並んだあと、更新が入った人から順に入れかわる
      if (before.store !== after.store) {
        drawStore({ ...before, review: undefined, store: after.store }, step.to)
        replay($('.store .chip', band), 'arrive')
        if (!(await sleep(beat(), alive))) return
      }
      const changed = after.phones.flatMap((v, i) => (v !== before.phones[i] ? [i] : []))
      let now = { ...after, phones: [...before.phones] }
      for (const i of changed) {
        if (!(await sleep(beat() * 0.6, alive))) return
        now = { ...now, phones: now.phones.map((v, j) => (j === i ? after.phones[i] : v)) }
        drawStore(now, step.to, [i])
      }
      drawStore(after, step.to)
    }
    stage = step.to
    say(step.text)
    offer(n + 1)
  }
  offer(0)
}

/* ---------- 3. 残った2人を、だれが 1.1 にできるか ---------- */

function sceneWho(alive: Alive) {
  storeTown()
  const month = storeAt('month')
  drawStore(month, 'month')
  mission.textContent = MISSION.who
  let misses = 0
  const stay = Object.keys(STAY).map(Number)
  const options = () =>
    setControls(
      { label: '作った人', run: () => void choose('maker') },
      { label: 'ストア', run: () => void choose('store') },
      { label: '持ち主', run: () => void choose('owner') },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void choose('owner', true) }] : []),
    )
  options()

  async function choose(who: Who, reveal = false) {
    setControls()
    say('')
    drawStore(month, 'month')
    // 前に選んだ相手の光を消す。光るのは、今選んだ相手だけ(W06、W13)
    band.querySelectorAll('.node').forEach((n) => n.classList.remove('send'))
    const from = who === 'maker' ? '.maker' : who === 'store' ? '.store' : ''
    if (from) replay($(from, band), 'send')
    if (!(await sleep(beat(), alive))) return
    const after = tryUpdate(month.phones, who)
    for (const i of stay) {
      if (who === 'owner') {
        markPhone(i, '更新', 'act')
        if (!(await sleep(beat() * 0.6, alive))) return
      }
      setPhone(i, { version: after[i], tag: who === 'owner' ? '' : STAY[i] }, who === 'owner')
      if (who === 'maker') markPhone(i, '✕', 'blocked')
      if (who === 'store') markPhone(i, '✕', 'why')
    }
    setCount('手元が 1.0 の人', after.filter((v) => v === '1.0').length)
    if (who === 'owner') {
      say(
        `${reveal ? '答えは「持ち主」です。' : verdict(true)}端末の中の版を入れかえるのは、持ち主の更新です。作る側にできるのは、古い版を開いた人に「更新してください」と出すところまでです。`,
      )
      setControls({ label: 'どの作り方にするか', run: () => flow.next() })
      return
    }
    misses += 1
    say(
      who === 'maker'
        ? `${verdict(false)}端末に入ったアプリの中身を、作った人が外から書きかえることはできません。`
        : `${verdict(false)}ストアは 1.1 を用意して待つだけです。自動の更新を切った端末や、空き容量が足りない端末には入りません。`,
    )
    options()
  }
}

/* ---------- 4、5. どの作り方にするか ---------- */

interface Plan {
  title: string
  /** 選んだ作り方で動かす端末 */
  device: string
  wishes: { wish: Wish; text: string }[]
  text: string
  next: string
  why: Record<Kind, string>
}
const KIND_LABEL: Record<Kind, string> = { web: 'Web アプリ', pwa: 'PWA', store: 'ストアのアプリ' }

function scenePlan(alive: Alive, p: Plan) {
  plan.hidden = false
  $('#plan-title').textContent = p.title
  $('#device-name').textContent = p.device
  const wishes = $('#wishes')
  wishes.innerHTML = p.wishes.map((w) => `<li data-wish="${w.wish}"><i class="mark" aria-hidden="true"></i><span>${w.text}</span><span class="visually-hidden result"></span></li>`).join('')
  const route = $('#route')
  const device = $('#device')
  const notice = $('#notice')
  const appChip = $('#app-chip')
  const printer = $('#printer')
  const link = $('#link')
  const paper = $('#paper')
  const needsPrinter = p.wishes.some((w) => w.wish === 'bluetooth')
  printer.hidden = !needsPrinter
  const reset = () => {
    route.innerHTML = ''
    device.className = 'device'
    notice.className = 'notice'
    notice.textContent = ''
    appChip.innerHTML = chip('1.0')
    link.className = 'link'
    link.textContent = ''
    paper.className = 'paper'
    paper.textContent = ''
    wishes.querySelectorAll('li').forEach((li) => {
      li.className = ''
      $('.mark', li).textContent = ''
      $('.result', li).textContent = ''
    })
  }
  reset()
  mission.innerHTML = p.text
  let misses = 0
  const answer = (['web', 'pwa', 'store'] as Kind[]).find((k) => p.wishes.every((w) => grants(k, w.wish)))!
  const options = () =>
    setControls(
      ...(['web', 'pwa', 'store'] as Kind[]).map((k) => ({ label: KIND_LABEL[k], style: 'fit', run: () => void choose(k) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void choose(answer, true) }] : []),
    )
  options()

  const mark = (wish: Wish, ok: boolean) => {
    const li = wishes.querySelector<HTMLElement>(`[data-wish="${wish}"]`)
    if (!li) return
    li.className = ok ? 'ok' : 'ng'
    $('.mark', li).textContent = ok ? '✓' : '✕'
    $('.result', li).textContent = ok ? 'かなう' : 'かなわない'
    replay(li, 'judged')
  }

  async function choose(kind: Kind, reveal = false) {
    setControls()
    say('')
    reset()
    device.classList.add(kind === 'web' ? 'in-browser' : 'on-home')
    // 直した版の通り道を、順に光らせる
    const path = kind === 'store' ? ['審査', 'ストア'] : ['サーバー']
    for (const [n, name] of path.entries()) {
      route.insertAdjacentHTML('beforeend', `${n ? '<span class="arrow" aria-hidden="true">→</span>' : ''}<span class="hop">${name}</span>`)
      if (!(await sleep(beat(), alive))) return
    }
    if (kind === 'store') {
      route.insertAdjacentHTML('beforeend', '<span class="arrow" aria-hidden="true">→</span><span class="hop wait">持ち主の更新を待つ</span>')
      // 月に1回の直しなら、待っているうちに更新が入る。毎日の直しは、待っている間に次の直しが来る
      if (p.wishes.some((w) => w.wish === 'monthly-fix')) {
        if (!(await sleep(beat(), alive))) return
        appChip.innerHTML = chip('1.1')
        replay($('.chip', appChip), 'arrive')
      }
    } else {
      route.insertAdjacentHTML('beforeend', '<span class="arrow" aria-hidden="true">→</span><span class="hop">次に開いたとき</span>')
      appChip.innerHTML = chip('1.1')
      replay($('.chip', appChip), 'arrive')
    }
    const delivery = p.wishes.find((w) => w.wish === 'fast-fix' || w.wish === 'monthly-fix')!
    mark(delivery.wish, grants(kind, delivery.wish))
    if (!(await sleep(beat(), alive))) return
    const feature = p.wishes.find((w) => w !== delivery)!
    const ok = grants(kind, feature.wish)
    if (feature.wish === 'notify') {
      notice.className = `notice ${ok ? 'came' : 'none'}`
      notice.textContent = ok ? 'お知らせ' : '✕ 届かない'
    } else {
      link.className = `link ${ok ? 'linked' : 'cut'}`
      link.textContent = ok ? '' : '✕'
      if (ok) {
        if (!(await sleep(beat() * 0.6, alive))) return
        paper.className = 'paper out'
        paper.textContent = 'レシート'
      }
    }
    mark(feature.wish, ok)
    const right = kind === answer
    say(`${right ? (reveal ? `答えは「${KIND_LABEL[answer]}」です。` : verdict(true)) : verdict(false)}${p.why[kind]}`)
    if (right) return setControls({ label: p.next, run: () => flow.next() })
    misses += 1
    options()
  }
}

const PLAN_A: Plan = {
  title: 'セールの案内アプリ',
  device: 'お客さんの iPhone',
  wishes: [
    { wish: 'fast-fix', text: '毎日のように直して、すぐ届けたい' },
    { wish: 'notify', text: `iPhone にも、セールの${term('notify')}を送りたい` },
  ],
  text: MISSION.planA,
  next: 'もう1つのアプリ',
  why: {
    web: '直しはすぐ届きますが、iPhone ではブラウザで開いたページに通知を送れません。',
    pwa: 'ホーム画面に置いた Web アプリなので、iPhone にも通知を送れます。直しは Web アプリと同じく、サーバーから届きます。',
    store: '通知は送れますが、毎日の直しのたびに、審査と持ち主の更新を待つことになります。',
  },
}
const PLAN_B: Plan = {
  title: 'お店のレジのアプリ',
  device: 'お店の iPhone',
  wishes: [
    { wish: 'monthly-fix', text: '直しは月に1回くらいでよい' },
    { wish: 'bluetooth', text: `お店の iPhone から、${term('bluetooth')}でプリンターに印刷したい` },
  ],
  text: MISSION.planB,
  next: 'まとめ',
  why: {
    web: 'iPhone のブラウザからは、Bluetooth のプリンターにつなげません。',
    pwa: 'PWA も中身は Web アプリなので、iPhone ではプリンターにつなげません。',
    store: 'ストアのアプリなら、端末の Bluetooth を使えます。直しは審査と更新を待ちますが、月に1回なら間に合います。',
  },
}

/* ---------- 6. 持ち帰る質問 ---------- */

function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes(
  [sceneWeb, sceneStore, sceneWho, (alive) => scenePlan(alive, PLAN_A), (alive) => scenePlan(alive, PLAN_B), sceneEnding],
  {
    onEnter: () => {
      closeTerms()
      voice.textContent = ''
      setControls()
      town.hidden = true
      plan.hidden = true
      ending.hidden = true
      phonesList.replaceChildren()
      band.replaceChildren()
      when.replaceChildren()
      count.replaceChildren()
      scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    },
  },
)

flow.go(0)
