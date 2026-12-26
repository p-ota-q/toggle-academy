import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { verdict } from '../../shared/verdict.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { CANCEL, ME, MOVE, SHOW, SHOW_FIXED, makeDb, serve, type Handler, type Order, type Outcome, type Person } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const me = $('#me')
const bar = $('#bar')
const page = $('#page')
const desk = $('#desk')
const route = $('#route')
const got = $('#got')
const code = $<HTMLOListElement>('#code')
const boxes = $('#boxes')
const ending = $('#ending')

/** 持ち主ごとの色。ログインしている人(あなた)の色と、取り出した注文の色が違えば、他人のもの */
const COLOR: Record<Person, string> = { あなた: 'o-me', Bさん: 'o-b', Cさん: 'o-c', Dさん: 'o-d' }

addTerms({
  request: {
    title: 'リクエスト',
    body: '<p>ブラウザからサーバーに送る依頼です。どのアドレスに何をしてほしいか(見る、取り消すなど)と、セッションが入っています。</p><p>サーバーにはリクエストに書かれたことしか分かりません。どの画面から送られたかは分かりません。</p>',
  },
  url: {
    title: 'アドレス(URL)',
    body: '<p>画面の上の欄に出る、リクエストのあて先です。/orders/1024 は「注文の 1024 番」という意味です。</p><p>この欄はだれでも書きかえられます。リンクを押しても、書きかえて開いても、サーバーに届くリクエストは同じ形です。</p>',
  },
  tag: {
    title: 'セッション',
    body: '<p>ログインすると、サーバーはブラウザにセッションの印を渡します。ブラウザはそのあと送るリクエストに、この印を自動で付けます。サーバーはそれを見て、だれがログインしているかを知ります。</p><p>セッションで分かるのは「だれか」だけです。「だれの注文を見てよいか」は、サーバーのコードが決めます。</p>',
  },
  db: {
    title: 'DB(データベース)',
    body: '<p>お店の注文を保存しておく場所です。番号を指定すると、その注文を取り出せます。番号は、注文が来た順に1つずつ増えます。</p>',
  },
})
$('#db-name').innerHTML = term('db', 'DB')

/* ---- 絵 ---- */

let db: Order[] = makeDb()
let handler: Handler = SHOW
/** 足したばかりの行。光らせる */
let added = -1
/** 場面の始めの絵に使う注文。前の場面で DB を書きかえていても、元の形を使う */
const orderOf = (id: number) => makeDb().find((o) => o.id === id)!

/** 選んだ行(問いの答え)を、枠で示す。none は「どこにもない」 */
function drawCode(chosen?: number | 'none') {
  desk.textContent = handler.name
  route.textContent = handler.route
  code.classList.toggle('chosen', chosen === 'none')
  code.replaceChildren(
    ...handler.lines.map((line, i) => {
      const li = document.createElement('li')
      li.classList.toggle('added', i === added)
      li.classList.toggle('chosen', chosen === i)
      li.innerHTML = '<span class="mark"></span><span class="num"></span><details><summary><code></code></summary><p></p></details>'
      $('.num', li).textContent = String(i + 1)
      $('code', li).textContent = line.code
      $('p', li).textContent = line.explain
      return li
    }),
  )
}
type Mark = 'run' | 'pass' | 'stop'
const MARK: Record<Mark, string> = { run: '▶', pass: '✓', stop: '✗' }
function setMark(i: number, mark: Mark) {
  const li = code.children[i] as HTMLElement
  li.dataset.mark = mark
  $('.mark', li).textContent = MARK[mark]
}

function drawBoxes(show: { picked?: number; skipped?: number } = {}) {
  boxes.replaceChildren(
    ...db.map((o) => {
      const box = document.createElement('div')
      box.className = `box ${COLOR[o.owner]}`
      box.classList.toggle('picked', o.id === show.picked)
      box.classList.toggle('skipped', o.id === show.skipped)
      box.classList.toggle('canceled', o.canceled)
      const stamp = o.canceled ? '取り消し' : o.id === show.skipped ? '持ち主が違う' : ''
      box.innerHTML = `<b>${o.id}</b><span>${o.owner}</span>${stamp ? `<i>${stamp}</i>` : ''}`
      return box
    }),
  )
}

/** サーバーに届いたリクエストと、取り出した注文。same は、持ち主とログインしている人を比べた結果 */
interface Got { id?: number; order?: Order | null; same?: boolean }
function drawGot(g: Got) {
  if (g.id === undefined) {
    got.innerHTML = '<span class="wait">リクエストを待っています</span>'
    return
  }
  const compare = g.same === undefined ? '' : g.same ? ' same' : ' diff'
  const parts = [`<span class="chip">id <b>${g.id}</b></span>`, `<span class="chip ${COLOR[ME]}${compare}">user <b>${ME}</b></span>`]
  if (g.same !== undefined) parts.push(`<span class="cmp${compare}">${g.same ? '=' : '≠'}</span>`)
  if (g.order !== undefined)
    parts.push(g.order ? `<span class="chip ${COLOR[g.order.owner]}${compare}">order <b>${g.order.owner}の注文</b></span>` : '<span class="chip none">order <b>なし</b></span>')
  got.innerHTML = parts.join('')
}

/** アドレスの欄。null は、画面から隠したとき */
function drawBar(path: string | null, glow = false) {
  bar.classList.toggle('hidden-bar', path === null)
  if (path === null) {
    bar.textContent = 'アドレスは出していません'
    return
  }
  const [, head, number = '', tail = ''] = path.match(/^(\D*)(\d*)(.*)$/) ?? ['', path]
  bar.innerHTML = `${head}<b class="${glow ? 'glow' : ''}">${number}</b>${tail}`
}

type View =
  | { kind: 'list' }
  | { kind: 'loading' }
  | { kind: 'order'; order: Order }
  | { kind: 'missing' }
  | { kind: 'canceled'; order: Order }
  | { kind: 'moved'; order: Order }
  | { kind: 'tool'; id: number; reply?: Outcome }
let onRow = () => {}
const orderLine = (o: Order) =>
  `<p><b>注文 ${o.id}</b> ${o.item}</p><p>届け先 <span class="who ${COLOR[o.owner]}">${o.owner}</span> ${o.place}</p>`
function drawPage(view: View) {
  page.className = `page ${view.kind}`
  const other = 'order' in view && view.order.owner !== ME
  page.classList.toggle('other', other)
  switch (view.kind) {
    case 'list':
      page.innerHTML = '<p class="title">注文の履歴</p><button type="button" class="row glow">注文 1024 ケーキ 2個 <span aria-hidden="true">›</span></button>'
      $('button', page).onclick = () => onRow()
      return
    case 'loading':
      page.innerHTML = '<p class="dim">読みこみ中…</p>'
      return
    case 'order':
      page.innerHTML = orderLine(view.order)
      return
    case 'missing':
      page.innerHTML = '<p><b>404</b> 見つかりません</p>'
      return
    case 'canceled':
      page.innerHTML = `<p><b>注文 ${view.order.id}</b> を取り消しました</p><p>届け先 <span class="who ${COLOR[view.order.owner]}">${view.order.owner}</span> ${view.order.place}</p>`
      return
    case 'moved':
      page.innerHTML = `<p><b>注文 ${view.order.id}</b> の届け先を変えました</p>`
      return
    case 'tool': {
      const reply = view.reply
      page.classList.toggle('other', reply?.order !== undefined && reply.order.owner !== ME)
      const answer = !reply ? '<span class="dim">待っています</span>' : reply.order ? `注文 ${reply.order.id} <span class="who ${COLOR[reply.order.owner]}">${reply.order.owner}</span> ${reply.order.place}` : `${reply.status} 見つかりません`
      page.innerHTML = `<p>画面を通さずにリクエストを送る <code>/orders/${view.id}</code></p><p>返事: ${answer}</p>`
    }
  }
}

/* ---- リクエストを送って、サーバーのコードを1行ずつ動かす ---- */

let runId = 0
/** 番号 id のリクエストを、あなたのセッションを付けて送る。コードは今の handler。途中で場面が変わったら null */
async function send(id: number, alive: Alive, options: { tool?: boolean; glow?: boolean } = {}): Promise<Outcome | null> {
  const my = ++runId
  const live = () => alive() && my === runId
  // 動きを減らしても、結果までの時間は短くするだけ(W31)
  const step = calm ? 110 : 480
  code.querySelectorAll('li').forEach((li) => {
    delete li.dataset.mark
    $('.mark', li).textContent = ''
  })
  drawBoxes()
  drawGot({})
  if (options.tool) drawPage({ kind: 'tool', id })
  else {
    drawBar(handler.path(id), true)
    drawPage({ kind: 'loading' })
  }
  if (!(await sleep(step, live))) return null
  const out = serve(handler, { id, user: ME }, db)
  const shown: Got = { id }
  drawGot(shown)
  got.classList.remove('arrive')
  void got.offsetWidth
  got.classList.add('arrive')
  let picked: number | undefined
  let skipped: number | undefined
  for (const [n, s] of out.steps.entries()) {
    setMark(s.line, 'run')
    if (!(await sleep(step, live))) return null
    if (s.found !== undefined) {
      shown.order = s.found
      picked = s.found?.id
      skipped = s.skipped?.id
    }
    if (s.compare) shown.same = s.compare.same
    if (n === out.steps.length - 1 && out.did) db = out.db // 取り消しなど、DB を書きかえたのは最後の行
    drawGot(shown)
    drawBoxes({ picked, skipped })
    setMark(s.line, s.pass ? 'pass' : 'stop')
  }
  if (!(await sleep(step, live))) return null
  // 番号を光らせるのは、ボタンでその番号を変える場面だけ(W17)
  if (!options.tool) drawBar(handler.path(id), Boolean(options.glow))
  if (options.tool) drawPage({ kind: 'tool', id, reply: out })
  else if (out.did === 'show' && out.order) drawPage({ kind: 'order', order: out.order })
  else if (out.did === 'cancel' && out.order) drawPage({ kind: 'canceled', order: out.order })
  else if (out.did === 'move' && out.order) drawPage({ kind: 'moved', order: out.order })
  else drawPage({ kind: 'missing' })
  return out
}

/* ---- 操作 ---- */

interface Action { label: string; run: () => void }
function setControls(actions: Action[], columns = 0) {
  controls.className = columns ? `controls cols${columns}` : 'controls'
  controls.replaceChildren(
    ...actions.map(({ label, run }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      b.onclick = run
      return b
    }),
  )
  revealAbove(voice, panel) // ボタンが変わると、操作の欄の高さも変わる
}
/** リクエストが動いているあいだは、押せなくする。押せないのは数秒だけで、動いている絵で分かる */
const lock = () => document.querySelectorAll<HTMLButtonElement>('#controls button, #page button').forEach((b) => (b.disabled = true))
/** 理由や結果を、変わった絵のすぐ下に出す(W34)。下に貼りついた操作の裏に隠れたら、隠れた分だけ送る(W27) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  revealAbove(voice, panel)
}

interface Choice {
  label: string
  /** 正解のときは true。「答えを見る」は answer */
  right?: boolean
  answer?: boolean
  play: () => Promise<string | null>
}
/** 答えるたびに、その答えのとおりにリクエストを動かし、終わったら ○× と理由を絵の下に出す。正解か答えを見たら、次へ進める */
function quiz(alive: Alive, columns: number, choices: Choice[]) {
  let solved = false
  const show = () =>
    setControls(
      [
        ...choices.filter((c) => !(solved && c.answer)).map((c) => ({ label: c.label, run: () => void pick(c) })),
        ...(solved ? [{ label: '次へ', run: flow.next }] : []),
      ],
      columns,
    )
  const pick = async (c: Choice) => {
    lock()
    const text = await c.play()
    if (text === null || !alive()) return
    solved ||= Boolean(c.right || c.answer)
    say(text)
    show()
  }
  show()
}

/* ---- 場面 ---- */

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が上下に動かない(W37) */
const MISSION = {
  open: '先週ケーキを注文しました。注文の履歴から、中身を確かめてみましょう。',
  change: `画面のリンクは自分の注文だけですが、${term('url', 'アドレス')}の番号は書きかえられます。1つ変えて開いてみてください。`,
  fix: '1023 番のリクエストが来ても、Bさんの注文は返さないようにします。どの直し方が効くでしょうか？',
  cancel: '今度は注文を取り消す処理です。本人の注文かどうかを見ているのは、どの行でしょうか？',
  move: '今度は届け先を変える処理です。本人の注文かどうかを見ているのは、どの行でしょうか？',
  ending: '「番号を変えたら、他人のものが見えませんか？ 本人のものかどうかは、どの行で見ていますか？」',
}
steadyText(mission, Object.values(MISSION))

interface Base { handler: Handler; path: string | null; view: View; got?: Got; picked?: number; added?: number }
function setup(base: Base) {
  runId += 1
  closeTerms()
  db = makeDb()
  handler = base.handler
  added = base.added ?? -1
  me.textContent = 'ログイン中 あなた'
  say('')
  me.classList.remove('strict')
  drawCode()
  drawBoxes({ picked: base.picked })
  got.classList.remove('arrive')
  drawGot(base.got ?? {})
  drawBar(base.path)
  drawPage(base.view)
}

const flow = createScenes(
  [
    /* 1. ふつうに使う。リンクを押すと、アドレスの番号とセッションが、サーバーに届く */
    (alive) => {
      setup({ handler: SHOW, path: '/orders', view: { kind: 'list' } })
      mission.innerHTML = MISSION.open
      const open = async () => {
        lock()
        if (!(await send(1024, alive))) return
        say(`自分の注文が表示されました。リンクを押すと、${term('url', 'アドレス')}の番号と${term('tag', 'セッション')}(だれがログインしているか)が${term('request', 'リクエスト')}としてサーバーに届きます。`)
        setControls([{ label: '次へ', run: flow.next }])
      }
      onRow = () => void open()
      setControls([{ label: '注文 1024 を開く', run: () => void open() }])
    },

    /* 2. 番号を書きかえる。ログインは通り、他人の注文が返る */
    (alive) => {
      const own = orderOf(1024)
      setup({ handler: SHOW, path: '/orders/1024', view: { kind: 'order', order: own }, got: { id: 1024, order: own }, picked: 1024 })
      drawBar('/orders/1024', true)
      mission.innerHTML = MISSION.change
      let tried = false
      const actions = () => [
        ...[1023, 1025].map((n) => ({ label: `${n} を開く`, run: () => void open(n) })),
        ...(tried ? [{ label: '直してみる', run: flow.next }] : []),
      ]
      const open = async (n: number) => {
        lock()
        say('')
        if (!(await send(n, alive, { glow: true }))) return
        tried = true
        say('知らない人の注文と住所が表示されました。1行目でログインは確かめていますが、だれの注文かはどの行も見ていません。')
        setControls(actions())
      }
      setControls(actions())
    },

    /* 3. どう直すか。画面で隠す、ログインを厳しくする、では止まらない */
    (alive) => {
      const leaked = orderOf(1023)
      const base = () =>
        setup({ handler: SHOW, path: '/orders/1023', view: { kind: 'order', order: orderOf(1023) }, got: { id: 1023, order: leaked }, picked: 1023 })
      base()
      mission.innerHTML = MISSION.fix
      const owner = async (lead: string) => {
        base()
        handler = SHOW_FIXED
        added = 2
        drawCode()
        say('取り出した注文の持ち主と、ログインしている人を比べる行を足しました。1023 番のリクエストを送ります。')
        if (!(await send(1023, alive))) return null
        // ふつうの動きでも、押してから3秒以内に文を1つ変える(W31 の時間を正しく測れるように)
        say('1023 番は断られました。')
        if (!(await sleep(calm ? 150 : 1000, alive))) return null
        say('自分の 1024 番も開いてみます。')
        if (!(await send(1024, alive))) return null
        return `${lead}1023 番は断られ、自分の 1024 番は開けました。持ち主とログインしている人が同じときだけ、注文を返します。`
      }
      quiz(alive, 2, [
        {
          label: '番号を画面から隠す',
          play: async () => {
            base()
            drawBar(null)
            say('アドレスの欄を画面から隠しました。画面を通さずに、同じリクエストを送ってみます。')
            if (!(await send(1023, alive, { tool: true }))) return null
            return `${verdict(false)}Bさんの注文が返ってきました。サーバーに届くのはリクエストだけで、どの画面から送られたかは分かりません。`
          },
        },
        {
          label: 'ログインを厳しくする',
          play: async () => {
            base()
            me.textContent = 'ログイン中 あなた ✓✓'
            me.classList.add('strict')
            say('ログインのときに、パスワードをもう一度確かめるようにしました。1023 番のリクエストを送ります。')
            if (!(await send(1023, alive))) return null
            return `${verdict(false)}Bさんの注文が返ってきました。確かめたのは「だれか」だけで、「だれの注文か」は見ていません。`
          },
        },
        { label: '持ち主を確かめる', right: true, play: () => owner(verdict(true)) },
        { label: '答えを見る', answer: true, play: () => owner('答えは「持ち主を確かめる」です。') },
      ])
    },

    /* 4. 取り消す処理を読む。持ち主を見ている行は、どこにもない */
    (alive) => {
      const base = () => setup({ handler: CANCEL, path: '/orders/1024', view: { kind: 'order', order: orderOf(1024) } })
      base()
      mission.innerHTML = MISSION.cancel
      const play = (chosen: number | 'none', result: string) => async () => {
        base()
        drawCode(chosen)
        say('番号を 1023 に変えて、取り消しのリクエストを送ります。')
        if (!(await send(1023, alive))) return null
        return result
      }
      const gone = 'Bさんの注文が取り消されてしまいました。'
      const why = 'どの行も持ち主を見ていないので、Bさんの注文まで取り消せてしまいました。2行目のあとに、持ち主を比べる行が要ります。'
      quiz(alive, 3, [
        { label: '1行目', play: play(0, `${verdict(false)}${gone}1行目が見ているのは、ログインしているかどうかだけです。`) },
        { label: '2行目', play: play(1, `${verdict(false)}${gone}2行目は番号だけで注文を探しています。`) },
        { label: '3行目', play: play(2, `${verdict(false)}${gone}3行目は、取り出した注文をそのまま取り消します。`) },
        { label: 'どこにもない', right: true, play: play('none', `${verdict(true)}${why}`) },
        { label: '答えを見る', answer: true, play: play('none', `答えは「どこにもない」です。${why}`) },
      ])
    },

    /* 5. 届け先を変える処理を読む。探すときに、ログインしている人でも絞っている */
    (alive) => {
      const base = () => setup({ handler: MOVE, path: '/orders/1024', view: { kind: 'order', order: orderOf(1024) } })
      base()
      mission.innerHTML = MISSION.move
      const play = (chosen: number | 'none', result: string) => async () => {
        base()
        drawCode(chosen)
        say('番号を 1023 に変えて、届け先を変えるリクエストを送ります。')
        if (!(await send(1023, alive))) return null
        return result
      }
      const why = '番号とログインしている人の両方で探すので、Bさんの注文は見つかりません。'
      quiz(alive, 3, [
        { label: '1行目', play: play(0, `${verdict(false)}1行目はログインを見ているだけです。止めたのは、ログインしている人の注文だけを探す2行目です。`) },
        { label: '2行目', right: true, play: play(1, `${verdict(true)}2行目は${why}`) },
        { label: '3行目', play: play(2, `${verdict(false)}3行目は、見つからなかったときに断るだけです。見つからないようにしたのは2行目です。`) },
        { label: '4行目', play: play(3, `${verdict(false)}4行目までは進みませんでした。2行目で、ログインしている人の注文だけを探しています。`) },
        { label: 'どこにもない', play: play('none', `${verdict(false)}リクエストは断られました。2行目が、ログインしている人の注文だけを探しているからです。`) },
        { label: '答えを見る', answer: true, play: play(1, `答えは「2行目」です。${why}`) },
      ])
    },

    /* 6. まとめ */
    () => {
      const own = orderOf(1024)
      setup({ handler: SHOW_FIXED, added: 2, path: '/orders/1024', view: { kind: 'order', order: own }, got: { id: 1024, order: own, same: true }, picked: 1024 })
      mission.innerHTML = MISSION.ending
      ending.hidden = false
      controls.className = 'controls'
      controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
    },
  ],
  {
    onEnter: () => {
      runId += 1
      closeTerms()
      ending.hidden = true
      $<HTMLDetailsElement>('#more').open = false
      onRow = () => {}
      scrollTo({ top: 0, behavior: 'auto' })
    },
  },
)

flow.go(0)
