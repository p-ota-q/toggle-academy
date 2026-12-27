import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  ALLOWED, bestTtl, CHANGE_AT, crowd, DELETED, HOUR, hour, minutes, NEW, OLD, PAGES, PER_MINUTE, SAVE_CODE, saveAndOpen, stalePages, TTL_CHOICES, yen,
  type Hour, type Page, type Visit,
} from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const askLine = $('#ask')
const panel = $('.panel')
const stage = $('#stage')
const hourFig = $('#hour')
const pagesFig = $('#pages')
const ending = $('#ending')

/** 数と単位(1,200円、12回 など)を、途中で折り返さない */
const nb = (text: string) => `<span class="nb">${text}</span>`

addTerms({
  db: {
    title: 'DB(データベース)',
    body: '<p>商品や値段など、なくしてはいけないデータをまとめて置いておく場所です。お店の人が値段を直すと、ここが書きかわります。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>お客さんのスマホから頼まれて、ページを作って返すプログラムです(それが動く機械もこう呼びます)。値段は自分では持たず、DB に問い合わせて知ります。</p>',
  },
  cache: {
    title: 'キャッシュ',
    body: '<p>一度問い合わせた答えを、すぐ取り出せる場所に写しておくものです。同じことをまた聞かれたら、DB まで行かずに写しから答えます。</p><p>この絵ではサーバーの中に置いていますが、置く場所はほかにもあります。</p>',
  },
  ttl: {
    title: '期限(TTL)',
    body: '<p>キャッシュの写しを使ってよい時間です。Time To Live の略です。期限が切れた写しは使わず、次に聞かれたときに DB に問い合わせて、写し直します。</p>',
  },
  invalidate: {
    title: '無効化',
    body: '<p>元のデータを直したときに、その写しを消して、もう使わないようにすることです。消したあとに聞かれると、写しがないので DB に問い合わせます。</p>',
  },
})

/** 場面ごとの、上の文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が上下に動かない(W37) */
const MISSION = {
  noCache: `ネットのお店でコーヒー豆を売っています。お客さんが商品ページを開くたびに、${term('server', 'サーバー')}は ${term('db', 'DB')} に値段を問い合わせます。`,
  cache: `同じことを何度も問い合わせないように、DB の答えをサーバーの中に写しておく${term('cache', 'キャッシュ')}を置きました。`,
  fixed: `セールのために、店の人が DB の値段を ${nb('980円')} に直しました。`,
  ttl: `キャッシュに${term('ttl', '期限(TTL)')}を10分付けました。期限が切れた写しは使わず、次のお客さんのときに DB に問い合わせて写し直します。`,
  choose: `店長は「セールの値段は、直してから${ALLOWED}分のうちに出ていればよい。DB はなるべく混ませたくない」と言っています。`,
  del: `今度は期限を待たずに、値段を直したときにキャッシュの写しを消す(${term('invalidate', '無効化')})ようにしました。`,
  ending: '値段や在庫のように、あとで直すことのある情報を見かけたら、こう聞いてみましょう。',
}
steadyText(mission, Object.values(MISSION))

/** ボタンのすぐ上の短い問い(40字まで) */
const ASK = {
  next: '次に開く30人には、いくらと出るでしょうか？',
  choose: '条件を守り、問い合わせが一番少ない期限は？',
  del: '3つのページを開くと、前の値段が出るのは？',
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

/** 値段に合わせて、色を変える。だいだいが前の値段、緑が直した値段 */
function showPrice(el: HTMLElement, price: number | null, empty = '―') {
  el.textContent = price === null ? empty : yen(price)
  if (price === null) delete el.dataset.price
  else el.dataset.price = price === OLD ? 'old' : 'new'
}

/* ---------- お客さん、サーバー、DB ---------- */

const PEOPLE = 30
const people = $('#people')
const dots = Array.from({ length: PEOPLE }, () => document.createElement('i'))
people.replaceChildren(...dots)
const shown = $('#shown')
const screen = $('#screen')
const cacheBox = $('#cache')
const cached = $('#cached')
const differs = $('#differs')
const pass = $('#pass')
const dbBox = $('#db')
const dbPrice = $('#dbprice')
const asked = $('#asked')
const staff = $('#staff')
const wireA = $('#wire-a')
const wireB = $('#wire-b')
let askCount = 0

function setAsked(n: number) {
  askCount = n
  asked.textContent = `${n}回`
}
/** だれも開いていない状態に戻す */
function clearPeople() {
  for (const d of dots) delete d.dataset.price
  people.setAttribute('aria-label', `お客さん ${PEOPLE}人。まだ開いていません`)
  showPrice(shown, null)
  screen.classList.remove('stale')
}
function setupStage(useCache: boolean) {
  stage.hidden = false
  clearPeople()
  pass.hidden = useCache
  cacheBox.hidden = !useCache
  cacheBox.classList.remove('read', 'stale')
  showPrice(cached, null, 'なし')
  differs.classList.add('off')
  showPrice(dbPrice, OLD)
  dbBox.classList.remove('read', 'changed')
  staff.classList.add('off')
  setAsked(0)
  wireA.classList.remove('on')
  wireB.classList.remove('on')
  $('#crowd').classList.remove('next')
}

/** 1人ずつ順に開く。DB に問い合わせたあいだは、サーバーと DB の間の線が光る */
async function openPages(visits: Visit[], alive: Alive) {
  const step = calm ? 30 : 70
  clearPeople()
  wireA.classList.add('on')
  for (const [i, v] of visits.entries()) {
    const toDb = v.from === 'db'
    // 光らせたり消したりをくり返すと点滅になるので、線は問い合わせが続くあいだ光らせたままにする(W28)
    wireB.classList.toggle('on', toDb)
    dbBox.classList.toggle('read', toDb)
    cacheBox.classList.toggle('read', !toDb)
    if (toDb) setAsked(askCount + 1)
    if (!(await sleep(step, alive))) return false
    if (toDb && !cacheBox.hidden) showPrice(cached, v.price)
    dots[i].dataset.price = v.price === OLD ? 'old' : 'new'
    showPrice(shown, v.price)
  }
  people.setAttribute('aria-label', `お客さん ${PEOPLE}人。全員の画面に ${yen(visits.at(-1)!.price)}`)
  if (!(await sleep(step * 3, alive))) return false
  wireA.classList.remove('on')
  wireB.classList.remove('on')
  dbBox.classList.remove('read')
  cacheBox.classList.remove('read')
  return true
}

/* ---------- 1. 毎回 DB に問い合わせる ---------- */

function sceneNoCache(alive: Alive) {
  mission.innerHTML = MISSION.noCache
  setupStage(false)
  $('#crowd').classList.add('next')
  setControls({
    label: '30人が開く',
    run: async () => {
      lockControls()
      $('#crowd').classList.remove('next')
      if (!(await openPages(crowd(PEOPLE, OLD, false).visits, alive))) return
      say(`${nb('30人')}とも同じ ${nb('1,200円')} なのに、DB には${nb('30回')}問い合わせました。お客さんが多い時間ほど、DB は混んで遅くなります。`)
      setControls({ label: 'DB の答えを写しておく', run: () => flow.next() })
    },
  })
}

/* ---------- 2. キャッシュ。DB を直しても、写しは前のまま ---------- */

function sceneCache(alive: Alive) {
  mission.innerHTML = MISSION.cache
  setupStage(true)
  $('#crowd').classList.add('next')
  /** 値段を直したあとの、問う前の状態 */
  const afterFix = () => {
    clearPeople()
    differs.classList.add('off')
    cacheBox.classList.remove('stale')
  }
  const options = () => {
    ask(ASK.next)
    setControls({ label: '980円', style: 'num', run: () => void choose(false) }, { label: '1,200円', style: 'num', run: () => void choose(true) })
  }
  const choose = async (right: boolean) => {
    lockControls()
    say('')
    afterFix()
    if (!(await openPages(crowd(PEOPLE, NEW, true, OLD).visits, alive))) return
    differs.classList.remove('off')
    cacheBox.classList.add('stale')
    screen.classList.add('stale')
    say(
      right
        ? `${verdict(true)}サーバーはキャッシュから答えるので、直した DB には問い合わせません。写しは ${nb('1,200円')} のままです。`
        : `${verdict(false)}${nb('30人')}とも ${nb('1,200円')} でした。サーバーはキャッシュから答えるので、直した DB を見に行きません。`,
    )
    ask('')
    const go = { label: 'キャッシュに期限を付ける', run: () => flow.next() }
    setControls(...(right ? [go] : [{ label: 'もう一度選ぶ', style: 'quiet', run: () => (say(''), afterFix(), options()) }, go]))
  }
  const fix = async () => {
    lockControls()
    say('')
    clearPeople()
    showPrice(dbPrice, NEW)
    dbBox.classList.add('changed')
    staff.classList.remove('off')
    mission.innerHTML = MISSION.fixed
    if (!(await sleep(calm ? 100 : 400, alive))) return
    options()
  }
  setControls({
    label: '30人が開く',
    run: async () => {
      lockControls()
      $('#crowd').classList.remove('next')
      if (!(await openPages(crowd(PEOPLE, OLD, true).visits, alive))) return
      say(`DB に問い合わせたのは、最初の${nb('1人')}のときだけです。残りの${nb('29人')}には、キャッシュの写しから答えました。`)
      setControls({ label: '店の人が値段を直す', run: () => void fix() })
    },
  })
}

/* ---------- 3、4. 期限(TTL)を付けた1時間 ---------- */

const bands = $('#bands')
const ttlName = $('#ttl-name')
const stalePeople = $('#stale-people')
const asks = $('#asks')
const pct = (m: number) => `${((m / HOUR) * 100).toFixed(2)}%`
const priceClass = (p: number) => (p === OLD ? 'old' : 'new')

/** 1時間の帯を、t 分まで描く。h が null なら、キャッシュの帯はまだ空 */
function drawHour(h: Hour | null, t: number, showAllowed: boolean) {
  const until = (s: { from: number; to: number }) => ({ from: s.from, to: Math.min(s.to, t) })
  const segs = (list: { from: number; to: number; price: number }[], upTo: boolean) =>
    list
      .map((s) => ({ ...(upTo ? until(s) : s), price: s.price }))
      .filter((s) => s.to > s.from)
      .map((s) => `<i class="seg" data-price="${priceClass(s.price)}" style="left:${pct(s.from)};width:${pct(s.to - s.from)}"></i>`)
      .join('')
  const db = h?.db ?? hour(10).db
  const staleEnd = h ? CHANGE_AT + h.staleMinutes : CHANGE_AT
  const staleShown = h && t > CHANGE_AT ? Math.min(t, staleEnd) - CHANGE_AT : 0
  const ticks = h ? h.refreshes.filter((r) => r <= t).map((r) => `<i style="left:${pct(r)}"></i>`).join('') : ''
  const staleBox = staleShown > 0 ? `<span class="stale-box" style="left:${pct(CHANGE_AT)};width:${pct(staleShown)}"></span>` : ''
  const done = h !== null && t >= staleEnd
  const staleLabel = h && t > CHANGE_AT ? `<span class="stale-label${done && h.staleMinutes > ALLOWED && showAllowed ? ' over' : ''}" style="left:${pct(CHANGE_AT)}">前の値段 ${minutes(staleShown)}</span>` : ''
  const playhead = h && t < HOUR ? `<span class="playhead" style="left:${pct(t)}"></span>` : ''
  bands.innerHTML = `
    <span class="marks" aria-hidden="true"><span class="fix-label" style="left:${pct(CHANGE_AT)}">直した</span>${showAllowed ? `<span class="allowed-label" style="left:${pct(CHANGE_AT + ALLOWED)}">${ALLOWED}分後</span>` : ''}</span>
    <span class="band-name">DB</span><span class="band" aria-hidden="true">${segs(db, false)}</span>
    <span class="ticks" aria-hidden="true">${ticks}</span>
    <span class="band-name">キャッシュ</span><span class="band cache-band" aria-hidden="true">${h ? segs(h.cache, true) : ''}${staleBox}</span>
    <span class="under" aria-hidden="true">${staleLabel}</span>
    <span class="lines" aria-hidden="true"><span class="fix-line" style="left:${pct(CHANGE_AT)}"></span>${showAllowed ? `<span class="allowed-line" style="left:${pct(CHANGE_AT + ALLOWED)}"></span>` : ''}${playhead}</span>`
  const seen = h && t > CHANGE_AT ? Math.round(staleShown * PER_MINUTE) : 0
  stalePeople.textContent = h ? `${seen.toLocaleString('ja-JP')}人` : '―'
  asks.textContent = h ? `${h.refreshes.filter((r) => r <= t).length}回` : '―'
  bands.setAttribute(
    'aria-label',
    !h || !done
      ? 'DB は12時12分半に 1,200円 から 980円 に変わります。'
      : staleEnd >= HOUR
        ? 'DB は12時12分半に 980円 に変わりましたが、キャッシュは1時間のあいだ 1,200円 のままでした。'
        : `DB は12時12分半に 980円 に変わり、キャッシュは${minutes(h.staleMinutes)}あとに 980円 になりました。`,
  )
}

function setupHour(ttl: number | null, showAllowed: boolean) {
  hourFig.hidden = false
  ttlName.textContent = ttl === null ? '期限 ―' : `期限 ${ttl}分`
  drawHour(null, 0, showAllowed)
}

/** 1時間を早送りする。動きを減らしているときは、すぐに1時間後の絵にする(W31) */
async function playHour(h: Hour, showAllowed: boolean, alive: Alive) {
  if (calm) {
    drawHour(h, HOUR, showAllowed)
    return sleep(150, alive)
  }
  for (let t = 0; t <= HOUR; t += 1) {
    drawHour(h, t, showAllowed)
    if (!(await sleep(40, alive))) return false
  }
  return true
}

function sceneTtl(alive: Alive) {
  mission.innerHTML = MISSION.ttl
  setupHour(10, false)
  setControls({
    label: '1時間を早送りする',
    run: async () => {
      lockControls()
      const h = hour(10)
      if (!(await playHour(h, false, alive))) return
      say(
        `直してから写し直すまでの${nb(minutes(h.staleMinutes))}、前の値段が出つづけました。期限が${nb('10分')}なので、長いときは${nb('10分')}近く残ります。`,
      )
      setControls({ label: '期限の長さを決める', run: () => flow.next() })
    },
  })
}

function sceneChoose(alive: Alive) {
  mission.innerHTML = MISSION.choose
  setupHour(null, true)
  const best = bestTtl(TTL_CHOICES)
  let misses = 0
  const options = () => {
    ask(ASK.choose)
    setControls(
      ...TTL_CHOICES.map((t) => ({ label: `${t}分`, style: 'num', run: () => void choose(t) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet full', run: () => void choose(best, true) }] : []),
    )
  }
  const WHY: Record<number, string> = {
    1: `${nb(minutes(hour(1).staleMinutes))}で新しい値段になりましたが、問い合わせは1時間に${nb(`${hour(1).asks}回`)}です。${nb(`${ALLOWED}分`)}まで古くてよいなら、ここまで短くしなくて済みます。`,
    5: `期限が${nb(`${ALLOWED}分`)}なら、前の値段が残るのは長くても${nb(`${ALLOWED}分`)}です。問い合わせは1時間に${nb(`${hour(5).asks}回`)}で済みます。`,
    60: `直してから${nb(minutes(hour(60).staleMinutes))}、前の値段が出つづけました。店長の言う${nb(`${ALLOWED}分`)}を大きく超えています。`,
  }
  const choose = async (ttl: number, reveal = false) => {
    lockControls()
    say('')
    ttlName.textContent = `期限 ${ttl}分`
    drawHour(null, 0, true)
    if (!(await playHour(hour(ttl), true, alive))) return
    const ok = ttl === best
    say(`${reveal ? `答えは「${best}分」です。` : verdict(ok)}${WHY[ttl]}`)
    if (ok) {
      ask('')
      setControls({ label: '直したときに消す', run: () => flow.next() })
    } else {
      misses += 1
      options()
    }
  }
  options()
}

/* ---------- 5. 直したときに、キャッシュを消す ---------- */

const code = $('#code')
const pageDb = $('#page-db')
const rows = $('#page-rows')

function setupPages() {
  pagesFig.hidden = false
  code.innerHTML = SAVE_CODE.map(
    (_, i) =>
      `<li class="line"><code class="src"></code><details class="explain"><summary aria-label="${i + 1}行目の意味">?</summary><p></p></details></li>`,
  ).join('')
  code.querySelectorAll('.line').forEach((li, i) => {
    $('.src', li).textContent = SAVE_CODE[i].code
    $('.explain p', li).textContent = SAVE_CODE[i].explain
  })
  showPrice(pageDb, OLD)
  rows.innerHTML = PAGES.map(() => '<tr><th scope="row"></th><td><b class="nb cell-cache"></b></td><td><b class="nb cell-shown"></b></td></tr>').join('')
  rows.querySelectorAll('tr').forEach((tr, i) => {
    $('th', tr).textContent = PAGES[i]
    showPrice($('.cell-cache', tr), OLD)
    showPrice($('.cell-shown', tr), null)
  })
  pagesFig.classList.remove('saved')
}
const rowOf = (page: Page) => rows.querySelectorAll('tr')[PAGES.indexOf(page)] as HTMLElement
/** 値段を保存したあとの状態(DB は 980円、商品ページの写しは消した。だれもまだ開いていない) */
function savedState() {
  showPrice(pageDb, NEW)
  for (const page of PAGES) {
    const tr = rowOf(page)
    tr.classList.remove('now', 'stale')
    const c = $('.cell-cache', tr)
    if (DELETED.includes(page)) {
      c.textContent = '消した'
      c.dataset.price = 'gone'
    } else showPrice(c, OLD)
    showPrice($('.cell-shown', tr), null)
  }
}

function sceneDelete(alive: Alive) {
  mission.innerHTML = MISSION.del
  setupPages()
  code.classList.add('next')
  const lines = () => [...code.querySelectorAll<HTMLElement>('.line')]
  const correct = stalePages(saveAndOpen(DELETED))
  type Pick = 'none' | 'others' | 'product'
  const PICKED: Record<Pick, Page[]> = { none: [], others: ['コーヒー豆の一覧', 'おすすめ欄'], product: ['商品ページ'] }
  let misses = 0
  const options = () => {
    ask(ASK.del)
    setControls(
      { label: 'どこにも出ない', run: () => void choose('none') },
      { label: '一覧とおすすめ欄', run: () => void choose('others') },
      { label: '商品ページ', run: () => void choose('product') },
      ...(misses ? [{ label: '答えを見る', style: 'quiet full', run: () => void choose('others', true) }] : []),
    )
  }
  const WHY: Record<Pick, string> = {
    none: `消したのは商品ページの写しだけです。一覧とおすすめ欄には写しが残っていて、${nb('1,200円')} が出ました。`,
    others: '値段の写しは3つのページにありましたが、コードが消したのは商品ページの分だけでした。消し忘れた2つには、期限がなければいつまでも前の値段が出ます。',
    product: `商品ページは写しを消したので、DB に問い合わせて ${nb('980円')} が出ました。前の値段が出たのは、消していない一覧とおすすめ欄です。`,
  }
  const choose = async (pick: Pick, reveal = false) => {
    lockControls()
    say('')
    savedState()
    const results = saveAndOpen(DELETED)
    for (const r of results) {
      const tr = rowOf(r.page)
      tr.classList.add('now')
      if (!(await sleep(calm ? 120 : 450, alive))) return
      // 写しを消したページは、DB に問い合わせて写し直す
      if (r.from === 'db') showPrice($('.cell-cache', tr), r.shown)
      showPrice($('.cell-shown', tr), r.shown)
      tr.classList.toggle('stale', r.shown !== NEW)
      tr.classList.remove('now')
    }
    const ok = PICKED[pick].join() === correct.join()
    say(`${reveal ? '答えは「一覧とおすすめ欄」です。' : verdict(ok)}${WHY[pick]}`)
    if (ok) {
      ask('')
      setControls({ label: 'まとめへ', run: () => flow.next() })
    } else {
      misses += 1
      options()
    }
  }
  const save = async () => {
    lockControls()
    code.classList.remove('next')
    const [l1, l2] = lines()
    l1.classList.add('now')
    if (!(await sleep(calm ? 120 : 500, alive))) return
    showPrice(pageDb, NEW)
    l1.classList.replace('now', 'done')
    l2.classList.add('now')
    if (!(await sleep(calm ? 120 : 500, alive))) return
    savedState()
    l2.classList.replace('now', 'done')
    pagesFig.classList.add('saved')
    options()
  }
  setControls({ label: '店の人が値段を直す', run: () => void save() })
}

/* ---------- まとめ ---------- */

function sceneEnding() {
  mission.innerHTML = MISSION.ending
  ending.hidden = false
}

const flow = createScenes([sceneNoCache, sceneCache, sceneTtl, sceneChoose, sceneDelete, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    ask('')
    setControls()
    stage.hidden = true
    hourFig.hidden = true
    pagesFig.hidden = true
    ending.hidden = true
  },
})
flow.go(0)
