import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  content, FIRST, FIXES, keyOf, LATER, leaked, PERSON, PERSONAL, play, safeToShare, sameKey, TITLE, twoPeople, URL_OF,
  type Copy, type Fix, type Page, type Part, type Setup, type Step, type Who,
} from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const askLine = $('#ask')
const panel = $('.panel')
const stage = $('#stage')
const ending = $('#ending')

/** 数と単位(0.8秒 など)を、途中で折り返さない */
const nb = (text: string) => `<span class="nb">${text}</span>`

addTerms({
  server: {
    title: 'サーバー',
    body: '<p>スマホから頼まれて、ページを作って返すプログラムです(それが動く機械もこう呼びます)。マイページなら、頼んだ人の名前や住所を調べて、その人のページを作ります。</p>',
  },
  cache: {
    title: 'キャッシュ',
    body: '<p>一度作った答えを写しておき、同じことを頼まれたら写しから返すものです。作り直さないので速くなります。</p><p>共用のキャッシュは、だれのリクエストにも同じ置き場から写しを返します。利用者の近くでページを配る CDN も、共用のキャッシュの1つです。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>スマホからサーバーへ送る頼みです。どのページがほしいか(URL)と、ログインのしるし(Cookie)などが入っています。</p>',
  },
  cookie: {
    title: 'Cookie',
    body: '<p>サイトがブラウザーに預けておく小さなデータです。ログインすると、「この人はだれか」を表すしるしが入り、そのあとのリクエストに毎回付いて送られます。</p>',
  },
  key: {
    title: 'キャッシュキー',
    body: '<p>キャッシュが写しを置くときと探すときに使う目印です。届いたリクエストから作り、同じ目印の写しがあれば、それを返します。</p><p>目印に何を使うかは、キャッシュの作りで決まります。ふつうは URL(ページの場所を表す文字)から作ります。</p>',
  },
})

/** 場面ごとの、上の文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が上下に動かない(W37) */
const MISSION = {
  alone: `マイページを速く出すため、${term('server', 'サーバー')}の手前に共用の${term('cache', 'キャッシュ')}を置きました。作った青木さんが、自分で試します。`,
  other: `坂本さんも、自分のスマホでマイページを開きます。${term('request', 'リクエスト')}の${term('cookie', 'Cookie')}には、坂本さんのしるしが入っています。`,
  key: `キャッシュは、届いたリクエストから目印を作り、同じ目印の写しがあれば返します。この目印を${term('key', 'キャッシュキー')}と呼びます。`,
  fix: `作りを直して、坂本さんに青木さんのページが渡らないようにします。坂本さんは、青木さんの${nb(`${LATER}秒後`)}に開きます。`,
  pick: '速くするため、お店のほかのページも、共用のキャッシュに置こうと考えています。',
  ending: '人によって中身が変わるページを、キャッシュで速くすると聞いたら、こう聞いてみましょう。',
}
steadyText(mission, Object.values(MISSION))

/** ボタンのすぐ上の短い問い(40字まで) */
const ASK = {
  other: '坂本さんの画面には、だれの住所が出るでしょう？',
  key: 'キャッシュキーは、リクエストのどこでしょう？',
  fix: 'どう直せば、坂本さんに坂本さんのページが出る？',
  pick: '共用のキャッシュに置いてよいページは？',
}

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
const lockControls = () => controls.querySelectorAll('button').forEach((b) => (b.disabled = true))
function ask(text: string) {
  askLine.textContent = text
  askLine.hidden = !text
}
/** 理由や結果を、変わった絵のすぐ下に出す(W34)。下に貼りついた操作の裏に隠れたときだけ、隠れた分だけ送る(W27) */
function say(html: string) {
  closeTerms()
  voice.innerHTML = html
  revealAbove(voice, panel)
}

/* ---------- 絵: 2人のスマホ、共用のキャッシュ、サーバー ---------- */

const phone = (who: Who) => $(`#phone-${who}`)
const wire = (who: Who) => $(`#wire-${who}`)
const wireS = $('#wire-s')
const cacheBox = $('#cache')
const cacheName = $('#cache-name')
const place = $('#place')
const slot = $('#slot')
const server = $('#server')
const built = $('#built')
const later = $('#later')
let builtCount = 0
/** 写しのキャッシュキーを見せるか。キャッシュキーを調べる場面までは「？」にしておく(W08) */
let keyVisible = false

function setBuilt(n: number) {
  builtCount = n
  built.textContent = `${n}回`
}
/** スマホの画面を、開く前に戻す */
function clearPhone(who: Who, page: Page) {
  const p = phone(who)
  p.classList.remove('asking', 'leak')
  $('.part[data-part=url]', p).textContent = URL_OF[page]
  p.querySelectorAll('.part').forEach((e) => e.classList.remove('sent', 'key'))
  const screen = $('.screen', p)
  screen.replaceChildren()
  delete screen.dataset.for
  screen.setAttribute('aria-label', 'まだ開いていません')
  $('.time b', p).textContent = '―'
}
/** 画面に、開いたページを出す */
function showPage(step: Step) {
  const p = phone(step.who)
  const screen = $('.screen', p)
  const lines = content(step.page, step.shownFor)
  const title = document.createElement('b')
  title.className = 'page-title'
  title.textContent = TITLE[step.page]
  const rows = lines.map((l) => {
    const e = document.createElement('span')
    e.textContent = l
    return e
  })
  const leak = leaked(step)
  const mark = document.createElement('span')
  mark.className = 'whose'
  mark.textContent = leak ? `${PERSON[step.shownFor].name}さんの情報` : ''
  // 別の人の情報が出たら、ページの題名の横に札を出す
  const head = document.createElement('span')
  head.className = 'page-head'
  head.append(title, mark)
  screen.replaceChildren(head, ...rows)
  screen.dataset.for = PERSONAL[step.page] ? step.shownFor : 'all'
  p.classList.toggle('leak', leak)
  screen.setAttribute('aria-label', `${TITLE[step.page]}。${lines.join('、')}${leak ? `。${PERSON[step.shownFor].name}さんの情報です` : ''}`)
  $('.time b', p).textContent = `${step.seconds}秒`
}

/** キャッシュの置き場の中。写しがなければ「写しなし」。showKey で、写しのキャッシュキーを見せる */
function showSlot(copy: Copy | null, options: { showKey?: boolean; keyText?: string; hit?: boolean; left?: number | null } = {}) {
  if (!copy) {
    slot.replaceChildren(Object.assign(document.createElement('span'), { className: 'none', textContent: '写しなし' }))
    return
  }
  const chip = document.createElement('span')
  chip.className = 'copy'
  chip.dataset.for = PERSONAL[copy.page] ? copy.madeFor : 'all'
  chip.classList.toggle('hit', Boolean(options.hit))
  const k = document.createElement('span')
  k.className = 'key-tag'
  const kName = document.createElement('small')
  kName.textContent = 'キャッシュキー'
  const kText = document.createElement('code')
  kText.textContent = options.keyText ?? (options.showKey ? copy.key : '？')
  k.append(kName, kText)
  const body = document.createElement('span')
  body.className = 'copy-body'
  body.textContent = PERSONAL[copy.page] ? `${TITLE[copy.page]}(${PERSON[copy.madeFor].name}さん)の写し` : `${TITLE[copy.page]}の写し`
  chip.append(k, body)
  if (options.left !== undefined && options.left !== null) {
    const t = document.createElement('span')
    t.className = 'ttl nb'
    t.textContent = `期限 残り${options.left}秒`
    chip.append(t)
  }
  slot.replaceChildren(chip)
}

function setupStage(page: Page, setup: Setup = FIRST) {
  stage.hidden = false
  clearPhone('a', page)
  clearPhone('b', page)
  later.textContent = ''
  for (const w of [wire('a'), wire('b'), wireS]) w.classList.remove('on')
  cacheBox.classList.remove('read', 'hit')
  server.classList.remove('read')
  cacheName.textContent = '共用のキャッシュ'
  place.textContent = setup.place === 'inside' ? 'サーバーの中' : setup.skip.length ? `${TITLE[setup.skip[0]]}は置かない` : setup.ttl ? `写しの期限 ${setup.ttl / 60}分` : 'サーバーの手前'
  place.classList.toggle('changed', setup !== FIRST)
  showSlot(null)
  setBuilt(0)
}

/** 1人が開く。リクエストがキャッシュに届き、写しがなければサーバーまで行って作る */
async function visit(step: Step, setup: Setup, copy: Copy | null, alive: Alive) {
  const p = phone(step.who)
  clearPhone(step.who, step.page)
  p.classList.add('asking')
  p.querySelectorAll('.part').forEach((e) => e.classList.add('sent'))
  wire(step.who).classList.add('on')
  if (!(await sleep(calm ? 80 : 350, alive))) return false
  cacheBox.classList.add('read')
  if (step.from === 'cache') {
    showSlot(copy, { showKey: keyVisible, hit: true, left: step.left })
    if (!(await sleep(calm ? 80 : 350, alive))) return false
  } else {
    wireS.classList.add('on')
    server.classList.add('read')
    if (!(await sleep(calm ? 120 : 700, alive))) return false
    setBuilt(builtCount + 1)
    server.classList.remove('read')
    wireS.classList.remove('on')
    if (step.stored) showSlot({ key: keyOf(step, setup.key), page: step.page, madeFor: step.who, at: step.at }, { showKey: keyVisible })
  }
  showPage(step)
  wire(step.who).classList.remove('on')
  cacheBox.classList.remove('read')
  p.classList.remove('asking')
  return true
}

/** 2人(か1人)が順に開く。写しの絵は、そのときの写しを出す */
async function playAll(setup: Setup, visits: { who: Who; page: Page; at: number }[], alive: Alive, gap = calm ? 120 : 450) {
  const { steps, copies } = play(setup, visits)
  let copy: Copy | null = null
  for (const [i, step] of steps.entries()) {
    if (i > 0 && !(await sleep(gap, alive))) return null
    if (step.who === 'b' && step.at > 0) later.textContent = `${step.at}秒後`
    if (!(await visit(step, setup, copy, alive))) return null
    if (step.stored) copy = copies.find((c) => c.page === step.page) ?? null
  }
  return steps
}

/* ---------- 1. 青木さんが自分で試す ---------- */

function sceneAlone(alive: Alive) {
  mission.innerHTML = MISSION.alone
  setupStage('mypage')
  const visits = [
    { who: 'a' as const, page: 'mypage' as const, at: 0 },
    { who: 'a' as const, page: 'mypage' as const, at: 5 },
  ]
  const { steps, copies } = play(FIRST, visits)
  phone('a').classList.add('next')
  setControls({
    label: '青木さんがマイページを開く',
    run: async () => {
      lockControls()
      phone('a').classList.remove('next')
      if (!(await visit(steps[0], FIRST, null, alive))) return
      setControls({
        label: '青木さんがもう一度開く',
        run: async () => {
          lockControls()
          if (!(await visit(steps[1], FIRST, copies[0], alive))) return
          say(`2回目は写しから返ったので、${nb('0.8秒')}が${nb('0.05秒')}になりました。表示も青木さんのページで、おかしなところはありません。`)
          setControls({ label: '坂本さんも開く', run: () => flow.next() })
        },
      })
    },
  })
}

/** 青木さんが開いたあとの状態(写しが1つある) */
function afterAoki(page: Page = 'mypage') {
  setupStage(page)
  const { steps, copies } = play(FIRST, [{ who: 'a', page, at: 0 }])
  showPage(steps[0])
  showSlot(copies[0], { showKey: false })
  setBuilt(1)
  return copies[0]
}

/* ---------- 2. 坂本さんが開く ---------- */

function sceneOther(alive: Alive) {
  mission.innerHTML = MISSION.other
  const copy = afterAoki()
  const options = () => {
    ask(ASK.other)
    setControls({ label: '坂本さんの住所', run: () => void choose(false) }, { label: '青木さんの住所', run: () => void choose(true) })
  }
  const choose = async (right: boolean) => {
    lockControls()
    say('')
    clearPhone('b', 'mypage')
    showSlot(copy, { showKey: false })
    const step = play(FIRST, twoPeople('mypage', 0)).steps[1]
    if (!(await visit(step, FIRST, copy, alive))) return
    showSlot(copy, { showKey: false, hit: true })
    say(
      right
        ? `${verdict(true)}キャッシュは青木さんの写しを、そのまま坂本さんに渡しました。坂本さんのリクエストは、サーバーまで届いていません。`
        : `${verdict(false)}坂本さんの画面に、青木さんの名前と住所が出ました。リクエストはサーバーまで届かず、キャッシュが青木さんの写しを返しました。`,
    )
    ask('')
    const go = { label: 'なぜ渡したのか調べる', run: () => flow.next() }
    setControls(...(right ? [go] : [{ label: 'もう一度選ぶ', style: 'quiet', run: () => (say(''), clearPhone('b', 'mypage'), showSlot(copy, { showKey: false }), options()) }, go]))
  }
  options()
}

/* ---------- 3. キャッシュキー ---------- */

function sceneKey(alive: Alive) {
  mission.innerHTML = MISSION.key
  const copy = afterAoki()
  const leakStep = play(FIRST, twoPeople('mypage', 0)).steps[1]
  showPage(leakStep)
  showSlot(copy, { showKey: false })
  type Pick = 'url' | 'cookie' | 'both'
  const PARTS: Record<Pick, Part[]> = { url: ['url'], cookie: ['cookie'], both: ['url', 'cookie'] }
  let misses = 0
  const mark = (parts: Part[]) =>
    document.querySelectorAll<HTMLElement>('.part').forEach((e) => e.classList.toggle('key', parts.includes(e.dataset.part as Part)))
  const options = () => {
    ask(ASK.key)
    setControls(
      { label: 'URL だけ', run: () => void choose('url') },
      { label: 'Cookie だけ', run: () => void choose('cookie') },
      { label: 'URL と Cookie', run: () => void choose('both') },
      ...(misses ? [{ label: '答えを見る', style: 'quiet full', run: () => void choose('url', true) }] : []),
    )
  }
  const WHY: Record<Pick, string> = {
    url: `キャッシュキーが URL だけなので、だれのリクエストでも ${nb('/mypage')} という同じ目印になり、青木さんの写しが渡りました。`,
    cookie: 'Cookie が目印なら、2人の目印は違うので、青木さんの写しは渡りません。でも実際には渡りました。',
    both: 'URL と Cookie が目印なら、2人の目印は違うので、青木さんの写しは渡りません。でも実際には渡りました。',
  }
  const choose = async (pick: Pick, reveal = false) => {
    lockControls()
    say('')
    mark([])
    showSlot(copy, { showKey: false })
    slot.querySelector('.compare')?.remove()
    if (!(await sleep(calm ? 60 : 200, alive))) return
    const parts = PARTS[pick]
    mark(parts)
    showSlot(copy, { keyText: keyOf({ who: 'a', page: 'mypage' }, parts) })
    const same = sameKey(parts)
    const row = document.createElement('span')
    row.className = `compare ${same ? 'same' : 'differ'}`
    const rowName = document.createElement('small')
    rowName.textContent = '坂本さんのリクエスト'
    const rowKey = document.createElement('code')
    rowKey.textContent = keyOf({ who: 'b', page: 'mypage' }, parts)
    const rowMark = document.createElement('b')
    rowMark.textContent = same ? '同じ目印' : '違う目印'
    row.append(rowName, rowKey, rowMark)
    slot.append(row)
    const ok = pick === 'url'
    say(`${reveal ? '答えは「URL だけ」です。' : verdict(ok)}${WHY[pick]}`)
    if (ok) {
      ask('')
      setControls({ label: '直し方を考える', run: () => flow.next() })
    } else {
      misses += 1
      options()
    }
  }
  options()
}

/* ---------- 4. 直す ---------- */

function sceneFix(alive: Alive) {
  mission.innerHTML = MISSION.fix
  setupStage('mypage')
  let misses = 0
  const options = () => {
    ask(ASK.fix)
    setControls(
      { label: '期限を短くする', run: () => void choose('ttl') },
      { label: 'サーバーの中に移す', run: () => void choose('inside') },
      { label: 'マイページは置かない', run: () => void choose('skip') },
      ...(misses ? [{ label: '答えを見る', style: 'quiet full', run: () => void choose('skip', true) }] : []),
    )
  }
  const WHY: Record<Fix, string> = {
    ttl: `期限を${nb('1分')}にしても、坂本さんが開いたのは${nb(`${LATER}秒後`)}で、写しはまだ使えました。期限は写しをいつまで使うかを決めるだけで、だれに渡すかは決めません。`,
    inside: 'サーバーの中に移しても、だれのリクエストも受ける共用の写しで、キャッシュキーも URL だけのままです。',
    skip: `マイページは共用のキャッシュに置かないので、坂本さんのリクエストはサーバーまで届き、坂本さんのページが作られました。2人とも${nb('0.8秒')}かかります。`,
  }
  const choose = async (fix: Fix, reveal = false) => {
    lockControls()
    say('')
    const setup = FIXES[fix]
    setupStage('mypage', setup)
    if (!(await sleep(calm ? 60 : 250, alive))) return
    const steps = await playAll(setup, twoPeople('mypage'), alive)
    if (!steps) return
    const ok = !leaked(steps[1])
    say(`${reveal ? '答えは「マイページは置かない」です。' : verdict(ok)}${WHY[fix]}`)
    if (ok) {
      ask('')
      setControls({ label: 'ほかのページも考える', run: () => flow.next() })
    } else {
      misses += 1
      options()
    }
  }
  options()
}

/* ---------- 5. 置いてよいページを選ぶ ---------- */

function scenePick(alive: Alive) {
  mission.innerHTML = MISSION.pick
  setupStage('cart')
  // まだ選んでいないので、URL の欄は空にしておく
  document.querySelectorAll<HTMLElement>('.part[data-part=url]').forEach((e) => (e.textContent = '/…'))
  let misses = 0
  const PICKS: { page: Page; label: string }[] = [
    { page: 'cart', label: 'カート' },
    { page: 'product', label: '商品ページ' },
    { page: 'order', label: '注文の確認' },
  ]
  const options = () => {
    ask(ASK.pick)
    setControls(
      ...PICKS.map(({ page, label }) => ({ label, run: () => void choose(page) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet full', run: () => void choose('product', true) }] : []),
    )
  }
  const WHY: Partial<Record<Page, string>> = {
    cart: '坂本さんの画面に、青木さんのカートの中身が出ました。カートは、開く人によって中身が変わります。',
    product: `商品ページは、だれが開いても同じ中身なので、青木さんのリクエストで作った写しを渡しても困りません。坂本さんの表示は${nb('0.05秒')}でした。`,
    order: '坂本さんの画面に、青木さんの注文のお届け先として、名前と住所が出ました。',
  }
  const choose = async (page: Page, reveal = false) => {
    lockControls()
    say('')
    setupStage(page)
    if (!(await sleep(calm ? 60 : 250, alive))) return
    if (!(await playAll(FIRST, twoPeople(page), alive))) return
    const ok = safeToShare(page)
    say(`${reveal ? '答えは「商品ページ」です。' : verdict(ok)}${WHY[page]}`)
    if (ok) {
      ask('')
      setControls({ label: 'まとめへ', run: () => flow.next() })
    } else {
      misses += 1
      options()
    }
  }
  options()
}

/* ---------- まとめ ---------- */

function sceneEnding() {
  mission.innerHTML = MISSION.ending
  ending.hidden = false
}

const flow = createScenes([sceneAlone, sceneOther, sceneKey, sceneFix, scenePick, sceneEnding], {
  onEnter: (index) => {
    // キャッシュキーを調べたあと(直す場面から)は、写しのキャッシュキーを見せる
    keyVisible = index >= 3
    closeTerms()
    voice.textContent = ''
    ask('')
    setControls()
    stage.hidden = true
    ending.hidden = true
    phone('a').classList.remove('next')
  },
})
flow.go(0)
