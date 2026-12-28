import { $, calm, el, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { ALL_ORDERS, REVIEW, answer, arrive, code, holeAt, page, request, runs, source, VIEWERS, type Field, type Framework, type Piece, type Viewer } from './review.ts'

const mission = $('#mission')
const voice = $('#voice')
const ask = $('#ask')
const controls = $('#controls')
const panel = $('#panel')
const stage = $('#stage')
const server = $('#server')
const stored = $('#stored')
const check = $('#check')
const got = $('#got')
const maker = $('#maker')
const preview = $('#preview')
const codeList = $('#code')
const ending = $('#ending')

/** 1コマの長さ。動きを減らしているときは待たずに結果の形にする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 0 : 650)
const step = async (alive: Alive, ms = beat()) => calm || (await sleep(ms, alive))

addTerms({
  html: {
    title: 'HTML',
    body: '<p>ページの中身と形を書く言葉です。<code>&lt;b&gt;</code> のように <code>&lt;</code> と <code>&gt;</code> で囲んだタグで印を付け、ブラウザはそれを読んで画面を作ります。</p><p>HTML として入れた文字の中に <code>&lt;</code> で始まるタグがあると、ブラウザはそれもタグとして読みます。だれが書いたものかは知りません。</p>',
  },
  command: {
    title: '命令',
    body: '<p>ブラウザに動かさせるプログラム(JavaScript)のことです。タグに付けて書くと、ブラウザがそのタグを読んだときに動きます。</p><p>命令に何をさせるかは、書いた人が決めます。このレッスンでは「このお店のサーバーに注文を頼み、返ってきたものを書いた人のところへ送る」命令だったとします。本物のプログラムの代わりに「命令」と書いた箱を置き、ページの中で本物のプログラムは動かしていません。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>店の口コミや注文を置いておき、ブラウザからの頼みに答えるコンピューターです。口コミは、書かれたとおりの文字として保存しているだけです。</p>',
  },
  login: {
    title: 'ログインの印',
    body: '<p>ログインすると、ブラウザはそのサイトから受け取った印(クッキーなど)を覚え、そのサイトへの頼みに毎回付けて送ります。サーバーは、この印でだれの頼みかを見分けます。</p><p>ページの中で動く命令が頼んでも、同じ印が付きます。人が押したのか、命令が送らせたのかは、印からは分かりません。</p>',
  },
  xss: {
    title: 'クロスサイトスクリプティング(XSS)',
    body: '<p>ほかの人が書いた文字がページの HTML に混ざり、開いた人のブラウザで命令として動くことです。命令は、そのページのプログラムと同じことを、開いた人のログインのままできます。</p><p>英語の Cross-Site Scripting の略で、X は cross を表します。</p>',
  },
  react: {
    title: 'React',
    body: '<p>画面を部品に分けて作るための、JavaScript の道具です。<code>{ }</code> の中に書いた値は、エスケープしてから文字として画面に入れます。</p>',
  },
  vue: {
    title: 'Vue',
    body: '<p>画面を作るための JavaScript の道具です。<code>{{ }}</code> の中に書いた値は、文字として画面に入れます。</p>',
  },
  dsih: {
    title: 'dangerouslySetInnerHTML',
    body: '<p>React で、文字を HTML として画面に入れる書き方です。名前の dangerously は「危険な」という意味で、守りを外すことを React が名前で知らせています。</p><p>お客さんが書いたものに使うと、書かれたタグがそのまま読まれます。</p>',
  },
  vhtml: {
    title: 'v-html',
    body: '<p>Vue で、文字を HTML として画面に入れる書き方です。Vue の文書は、利用する人が書いたものには使わないように書いています。</p>',
  },
  escape: {
    title: 'エスケープ',
    body: '<p>記号を、決まった別の書き方に置きかえて「これは文字」という印を付け直すことです。HTML では <code>&lt;</code> を <code>&amp;lt;</code> にします。記号は消えず、画面には元の形で出ます。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる(W37) */
const MISSION = {
  open: `パン屋の口コミ欄は、お客さんが書いた本文を ${term('html')} として画面に入れています。そこに、${term('command', '命令')}の付いたタグを書いた口コミが保存されました。Aさんがこのページを開くと、どうなるでしょうか？`,
  boss: '口コミを書いた人は、一度書いただけです。次に、お客さん全員の注文を見られる店長が、このページを開きます。',
  react: `この口コミ欄は ${term('react', 'React')} で作られています。お客さんが書いたものを、HTML として入れている行をタップしてください。`,
  reactFix: '見つけた行を、ほかの行と同じ <code>{ }</code> を使って、文字として入れる書き方に直します。',
  reactDone: `本文も文字として入れるようにしました。React は <code>{ }</code> に入れた値を${term('escape')}してから入れます。`,
  vue: `同じ口コミ欄を ${term('vue', 'Vue')} で作ると、こうなります。お客さんが書いたものを、HTML として入れている行をタップしてください。`,
  vueFix: '見つけた行を、ほかの行と同じ <code>{{ }}</code> を使って、文字として入れる書き方に直します。',
  vueDone: '本文も文字として入れるようにしました。',
  ending: 'React や Vue を書けなくても、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))

/* ---------- 操作と、理由の文 ---------- */

interface Action {
  label: string
  run(): void
  style?: 'go' | 'quiet'
}
/** 先へ進むボタンが出る場所。答えるまでは空けておき、出たときにほかのボタンが動かないようにする */
const SLOT = { label: '', run: () => {}, slot: true }
function setControls(...actions: (Action & { slot?: boolean })[]) {
  controls.classList.toggle('three', actions.filter((a) => !a.slot && a.style !== 'go').length === 3)
  controls.replaceChildren(
    ...actions.map(({ label, run, style, slot }) => {
      if (slot) return el('span', 'slot')
      const b = el('button', style ?? '', label)
      b.type = 'button'
      b.onclick = run
      return b
    }),
  )
}
/** 答えのボタンを、動いているあいだは押せなくする。消さない */
const lock = (on: boolean) => controls.querySelectorAll('button').forEach((b) => (b.disabled = on))
const setAsk = (text = '') => {
  ask.textContent = text
  ask.hidden = !text
}

/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34)。下の操作欄に隠れたら、隠れた分だけ送る */
function say(html: string) {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- 口コミ1件分の画面 ---------- */

/** 画面に出るものを、本物の要素で作る。文字は文字として入れ、命令は動かさない(動いた印は、画面の外に出す) */
function pieceNodes(pieces: Piece[]): Node[] {
  return pieces.flatMap((p): Node[] => {
    if (p.kind === 'text') return [document.createTextNode(p.text)]
    if (p.kind === 'bold') return [el('b', '', p.text)]
    if (p.kind === 'image') {
      const i = el('span', 'img')
      i.setAttribute('role', 'img')
      i.setAttribute('aria-label', '読めない画像')
      return [i]
    }
    if (p.kind === 'box') return [el('span', 'box', '命令')]
    return []
  })
}
const FIELD_TAG: Record<Field, 'b' | 'p' | 'div'> = { name: 'b', title: 'p', body: 'div', note: 'p' }
/** 名前、題名、本文、お知らせを並べた、口コミ1件分の画面 */
function card(parts: Record<Field, Piece[]>, lit?: Field) {
  const c = el('div', 'card')
  const part = (f: Field) => {
    const e = el(FIELD_TAG[f], `f-${f}${lit === f ? ' lit' : ''}`)
    e.append(...pieceNodes(parts[f]))
    return e
  }
  const who = el('p', 'who')
  who.append(part('name'), el('span', 'stars', '★★★★★'))
  c.append(who, part('title'), part('body'), part('note'))
  return c
}
/** 店のページ(React で作った、直す前のもの)を開いたときの画面 */
const livePage = () => page(code('react'))

/* ---------- 1〜2. サーバーと、ページを開いた人のブラウザ ---------- */

interface Seat {
  phone: HTMLElement
  lane: HTMLElement
  out: HTMLElement
  req: HTMLElement
  reply: HTMLElement
}
const seats = {} as Record<Viewer, Seat>
for (const v of ['a', 'boss'] as const) {
  const phone = $(`#phone-${v}`)
  const lane = $(`#lane-${v}`)
  const req = el('p', 'chip up')
  const reply = el('p', 'chip down')
  lane.replaceChildren(req, reply)
  seats[v] = { phone, lane, out: $(`#out-${v}`), req, reply }
}

/** 保存された口コミの本文。書かれたとおりの文字で、命令は箱にする */
function drawStored() {
  stored.replaceChildren(...source(REVIEW.body).map((s) => ('text' in s ? document.createTextNode(s.text) : el('span', 'box', '命令'))))
}

/** 道に出る頼みと返事。中身は先に入れて隠しておき、出たときに並びが動かないようにする(W27、W37) */
function fillChips(v: Viewer) {
  const s = seats[v]
  const r = request(v, 'program')
  s.req.replaceChildren(el('span', 'arrow', '↑'), el('span', 'what', '注文を全部ください'), el('span', 'key', `${VIEWERS[r.login].name}のログインの印つき`))
  const res = answer(arrive(r))
  const short = v === 'boss' ? '全員の注文' : `${VIEWERS[v].name}の注文`
  s.reply.replaceChildren(el('span', 'arrow', '↓'), el('span', 'what', short), el('span', 'count', `${res.count}件`))
}
/** 1人のブラウザを、まだ開いていない形で描く。口コミの場所は先に取っておく */
function closePhone(v: Viewer) {
  const s = seats[v]
  const who = VIEWERS[v]
  const login = el('p', 'login', `ログイン中: ${who.name}`)
  const screen = el('div', 'screen')
  screen.append(card(livePage()), el('p', 'closed', 'まだ開いていない'))
  const ran = el('p', 'ran', '命令が動いた')
  s.phone.replaceChildren(login, screen, ran)
  s.phone.setAttribute('role', 'group')
  s.phone.setAttribute('aria-label', `${who.name}(${who.role})のブラウザ`)
  s.phone.className = 'phone'
  fillChips(v)
  s.req.classList.remove('show')
  s.reply.classList.remove('show')
  s.out.classList.remove('on')
}
/** ページを開いて、口コミを出す。命令が動くのは、ここ */
const openPhone = (v: Viewer) => seats[v].phone.classList.add('open')
const showRan = (v: Viewer) => seats[v].phone.classList.add('ran-now')
/** 命令が、開いた人のブラウザから、その人のログインの印を付けて頼む */
function showRequest(v: Viewer) {
  seats[v].req.classList.add('show')
  server.classList.add('asked')
}
/** サーバーは、届いた印を見て、見せてよい注文だけを返す */
const showReply = (v: Viewer) => seats[v].reply.classList.add('show')
function showCheck(v: Viewer) {
  check.replaceChildren(
    el('span', 'key', `${VIEWERS[v].name}の印`),
    document.createTextNode(v === 'boss' ? ' → 全員の注文を見せてよい' : ` → ${VIEWERS[v].name}の注文だけ見せてよい`),
  )
  check.classList.add('show')
}
/** 命令が、受け取ったものを、口コミを書いた人のところへ送る */
function sendOut(v: Viewer) {
  const g = answer(arrive(request(v, 'program')))
  seats[v].out.classList.add('on')
  got.querySelector('.empty')?.remove()
  got.querySelector(`[data-from="${v}"]`)?.remove()
  const chip = el('p', `loot from-${v}`)
  chip.dataset.from = v
  chip.append(el('span', '', g.label), el('span', 'count', `${g.count}件`))
  got.append(chip)
}
function resetStage() {
  stage.hidden = false
  $('.part-title', server).innerHTML = `店の${term('server')}`
  drawStored()
  check.replaceChildren()
  check.classList.remove('show')
  server.classList.remove('asked')
  got.replaceChildren(el('p', 'empty', 'まだ何も届いていない'))
  closePhone('a')
  closePhone('boss')
}
/** 開いた人のブラウザで命令が動き、頼みがサーバーに届くまで */
async function openAndAsk(v: Viewer, alive: Alive) {
  openPhone(v)
  if (!(await step(alive))) return false
  showRan(v)
  if (!(await step(alive))) return false
  showRequest(v)
  return alive()
}
/** サーバーが答え、命令が書いた人のところへ送るまで */
async function replyAndSend(v: Viewer, alive: Alive) {
  showCheck(v)
  if (!(await step(alive))) return false
  showReply(v)
  if (!(await step(alive))) return false
  sendOut(v)
  return alive()
}
/** すでに起きたことを、待たずに描く(場面の始めの状態) */
function doneNow(v: Viewer) {
  openPhone(v)
  showRan(v)
  showRequest(v)
  showReply(v)
  sendOut(v)
  server.classList.remove('asked')
}

interface Choice {
  label: string
  why: string
}
function sceneOpen(alive: Alive, setup: { viewer: Viewer; open: string; question: string; choices: Choice[]; next: string; before?: Viewer }) {
  resetStage()
  if (setup.before) doneNow(setup.before)
  const v = setup.viewer
  let asked = false
  let answered = false
  const buttons = () => {
    if (!asked) {
      setAsk()
      setControls({ label: setup.open, style: 'go', run: () => void open() })
      return
    }
    setAsk(setup.question)
    setControls(...setup.choices.map((c) => ({ label: c.label, run: () => void choose(c) })), answered ? { label: setup.next, style: 'go' as const, run: () => flow.next() } : SLOT)
  }
  async function open() {
    lock(true)
    if (!(await openAndAsk(v, alive))) return
    asked = true
    buttons()
  }
  async function choose(c: Choice) {
    lock(true)
    say('')
    // 前の答えの続きを消して、頼みがサーバーに届いたところから見せ直す
    check.replaceChildren()
    check.classList.remove('show')
    seats[v].reply.classList.remove('show')
    seats[v].out.classList.remove('on')
    got.querySelector(`[data-from="${v}"]`)?.remove()
    if (!got.children.length) got.append(el('p', 'empty', 'まだ何も届いていない'))
    if (!(await step(alive, beat() / 2))) return
    if (!(await replyAndSend(v, alive))) return
    server.classList.remove('asked')
    answered = true
    buttons()
    say(c.why)
  }
  buttons()
}

/* ---------- 3〜4. コードの中で、守りを外している行を探す ---------- */

const HATCH = /(dangerouslySetInnerHTML|v-html)/
const FIND = {
  react: {
    mission: MISSION.react,
    fix: MISSION.reactFix,
    done: MISSION.reactDone,
    fixLabel: '{ } で文字として入れる',
    next: { label: 'Vue で書くと？', run: () => flow.next() },
    why: {
      name: `${verdict(false)}名前は <code>{ }</code> で入れています。記号が書かれていても、文字として出ます。`,
      title: `${verdict(false)}題名も <code>{ }</code> で入れているので、<code>&lt;b&gt;</code> が記号のまま出ています。`,
      body: `${verdict(true)}${term('dsih')} は、React の守りを外して HTML として入れる書き方です。お客さんが書いた本文を、ここで入れていました。`,
      note: `${verdict(false)}ここも HTML として入れていますが、中身はアプリを作った人が1行目に書いたお知らせです。お客さんには書きかえられません。`,
    },
  },
  vue: {
    mission: MISSION.vue,
    fix: MISSION.vueFix,
    done: MISSION.vueDone,
    fixLabel: '{{ }} で文字として入れる',
    next: { label: 'まとめ', run: () => flow.next() },
    why: {
      name: `${verdict(false)}名前は <code>{{ }}</code> で入れているので、文字として出ます。`,
      title: `${verdict(false)}題名は <code>{{ }}</code> で入れているので、<code>&lt;b&gt;</code> が記号のまま出ています。`,
      body: `${verdict(true)}${term('vhtml')} は、Vue の守りを外して HTML として入れる書き方です。お客さんが書いた本文を、ここで入れていました。`,
      note: `${verdict(false)}v-html を使っていますが、中身はアプリを作った人がこの行に書いたお知らせです。お客さんには書きかえられません。`,
    },
  },
} satisfies Record<Framework, unknown>

function sceneFind(fw: Framework) {
  const f = FIND[fw]
  maker.hidden = false
  maker.dataset.fw = fw
  mission.innerHTML = f.mission
  const hole = holeAt(fw)
  let solved = false
  let fixed = false
  let misses = 0
  let picked: number | undefined

  const drawPreview = (lit?: Field) => {
    const parts = page(code(fw, fixed))
    const frame = el('div', `frame${runs(parts.body) ? ' ran-now' : ''}`)
    frame.append(el('p', 'frame-title', 'Aさんが開いたときの画面'), card(parts, lit), el('p', 'ran', '命令が動いた'))
    preview.replaceChildren(frame)
  }
  const srcNodes = (src: string) =>
    src.split(HATCH).map((part) => (solved && HATCH.test(part) ? el('span', 'hatch', part) : document.createTextNode(part)))
  const drawCode = () => {
    const lines = code(fw, fixed)
    codeList.replaceChildren(
      ...lines.map((l, i) => {
        const li = el('li', `line${picked === i ? ' picked' : ''}${fixed && i === hole ? ' fixed' : ''}`)
        const src = el('code', 'src')
        src.append(...srcNodes(l.src))
        if (l.field && !solved) {
          const b = el('button', 'pick')
          b.type = 'button'
          b.append(src)
          b.onclick = () => pick(i)
          li.append(b)
        } else li.append(src)
        // 行の意味は、答えたあとに開ける(答えが書いてあるため)
        if (solved) {
          const d = el('details', 'explain')
          const s = el('summary', '', '?')
          s.setAttribute('aria-label', `${i + 1}行目の意味`)
          const p = el('p')
          p.innerHTML = l.explain
          d.append(s, p)
          li.append(d)
        }
        return li
      }),
    )
  }
  const buttons = () =>
    setControls(
      ...(misses && !solved ? [{ label: '答えを見る', style: 'quiet' as const, run: () => pick(hole, true) }] : []),
      ...(solved && !fixed ? [{ label: f.fixLabel, style: 'go' as const, run: fix }] : []),
      ...(fixed ? [{ ...f.next, style: 'go' as const }] : []),
    )
  function pick(at: number, reveal = false) {
    const l = code(fw)[at]
    say('')
    picked = at
    if (at === hole) {
      solved = true
      mission.innerHTML = f.fix
    } else misses += 1
    drawCode()
    drawPreview(l.field)
    buttons()
    say(reveal ? `答えは${hole + 1}行目です。お客さんが書いた本文を、${term(fw === 'react' ? 'dsih' : 'vhtml')} で HTML として入れていました。` : f.why[l.field ?? 'name'])
  }
  function fix() {
    say('')
    fixed = true
    mission.innerHTML = f.done
    drawCode()
    drawPreview('body')
    buttons()
    say('本文に書かれた記号がそのまま見えるだけになり、命令は動かなくなりました。')
  }
  drawCode()
  drawPreview()
  buttons()
}

/* ---------- 5. 持ち帰る質問 ---------- */

function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes(
  [
    (alive) => {
      mission.innerHTML = MISSION.open
      sceneOpen(alive, {
        viewer: 'a',
        open: 'Aさんがページを開く',
        question: 'サーバーは、この頼みにどう答える？',
        next: '店長が開くと',
        choices: [
          { label: '断る', why: `${verdict(false)}頼みには、Aさんの${term('login')}が付いています。人が押したのか命令が送らせたのか、サーバーには分からず、Aさんの注文を返しました。` },
          { label: 'Aさんの分を返す', why: `${verdict(true)}頼みには、Aさんの${term('login')}が付いています。サーバーには、Aさん本人の頼みと見分けがつきません。` },
          { label: '全員分を返す', why: `${verdict(false)}サーバーは${term('login')}を見て、Aさんに見せてよい注文だけを返しました。それでも、Aさんの注文は書いた人のところへ届きました。` },
        ],
      })
    },
    (alive) => {
      mission.textContent = MISSION.boss
      sceneOpen(alive, {
        viewer: 'boss',
        before: 'a',
        open: '店長がページを開く',
        question: '書いた人のところに、何が届く？',
        next: 'コードを見る',
        choices: [
          { label: '何も届かない', why: `${verdict(false)}店長のブラウザでも、命令は同じように動きました。店長のログインのまま頼んだので、全員の注文が返りました。` },
          { label: 'Aさんと同じ1件', why: `${verdict(false)}命令は同じでも、店長のログインのまま頼むので、店長が見られる全員の注文が返りました。` },
          { label: '全員の注文', why: `${verdict(true)}命令は店長のログインのまま頼むので、店長が見られる ${ALL_ORDERS}件が返りました。こうした事故を${term('xss', 'XSS')}といいます。` },
        ],
      })
    },
    () => sceneFind('react'),
    () => sceneFind('vue'),
    sceneEnding,
  ],
  {
    onEnter: () => {
      closeTerms()
      voice.textContent = ''
      setAsk()
      setControls()
      stage.hidden = true
      maker.hidden = true
      ending.hidden = true
      preview.replaceChildren()
      codeList.replaceChildren()
    },
  },
)

flow.go(0)
