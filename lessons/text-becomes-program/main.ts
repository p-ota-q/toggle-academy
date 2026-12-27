import { $, calm, el, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { caption, mix, name, read, render, scriptName, type Ch, type Name, type Out } from './html.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const sheet = $('#sheet')
const legend = $('#legend')
const strip = $('#strip')
const screenTitle = $('#screen-title')
const screen = $('#screen')
const routes = $('#routes')
const maker = $('#maker')
const code = $('#code')
const page = $('#page')
const ending = $('#ending')

/** 1コマの長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 0 : 420)
const LI = ['<li>', '</li>'] as const

addTerms({
  html: {
    title: 'HTML',
    body: '<p>ページの中身と形を書く言葉です。<code>&lt;</code> と <code>&gt;</code> で囲んだタグで「ここは一覧の1行」「ここは太字」のように印を付け、ブラウザはそれを読んで画面を作ります。</p>',
  },
  tag: {
    title: 'タグ',
    body: '<p><code>&lt;</code> で始まり <code>&gt;</code> で終わる印です。<code>&lt;b&gt;</code> と <code>&lt;/b&gt;</code> で挟んだところが太字になるように、始めと終わりの組で使うものが多いです。</p><p>タグそのものは、画面に文字として出ません。</p>',
  },
  browser: {
    title: 'ブラウザ',
    body: '<p>ページを開いて表示するアプリです。サーバーから届いた HTML を頭から読み、画面を作ります。</p>',
  },
  script: {
    title: '<script>',
    body: '<p>中に書いたプログラム(JavaScript)を、ページを開いたその場でブラウザに動かさせるタグです。中身は画面に文字として出ません。</p><p>このレッスンでは、本物のプログラムの代わりに「命令」と書いた箱を置いています。</p>',
  },
  xss: {
    title: 'クロスサイトスクリプティング(XSS)',
    body: '<p>ほかの人が書いた文字がページの HTML に混ざり、開いた人のブラウザで命令として動くことです。</p><p>保存された文字が、見ただけで動くもの、特別なリンクを開くと動くものなど、入り方はいくつかありますが、元は同じです。英語の Cross-Site Scripting の略で、X は cross を表します。</p>',
  },
  escape: {
    title: 'エスケープ',
    body: '<p>記号を、決まった別の書き方に置きかえて「これは文字」という印を付け直すことです。HTML では <code>&lt;</code> を <code>&amp;lt;</code>、<code>&gt;</code> を <code>&amp;gt;</code>、<code>&amp;</code> を <code>&amp;amp;</code> にします。</p><p>記号は消えません。画面には元の形で出ます。</p>',
  },
  ref: {
    title: '文字参照',
    body: '<p><code>&amp;</code> で始まり <code>;</code> で終わる書き方です。<code>&amp;lt;</code> は「<code>&lt;</code> の文字」を表します。ブラウザはこれをタグの始めとは読まず、文字として画面に出します。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる(W37) */
const MISSION = {
  bold: `参加者の一覧のページは、${term('html')} に名前の欄の文字をそのまま混ぜて作っています。名前を <code>&lt;b&gt;太郎&lt;/b&gt;</code> として登録すると、一覧にはどう出るでしょうか？`,
  who: `${term('browser')}は、この HTML のどこまでをアプリが書き、どこからが名前の欄に書かれたものかを、知っているでしょうか？`,
  script: `タグには、中のプログラムを動かす ${term('script', '<code>&lt;script&gt;</code>')} もあります。だれかが名前の欄にこれを書いて登録しました。ほかの人が一覧を開くと、どうなるでしょうか？`,
  escape: `今度は、名前の中の <code>&lt;</code> を <code>&amp;lt;</code> に、<code>&gt;</code> を <code>&amp;gt;</code> に置きかえてから混ぜます。これを${term('escape')}といいます。一覧にはどう出るでしょうか？`,
  where: '名前は、登録画面のほかにリンクの中から届くこともあります。今はどちらから届いても命令が動きます。どこで直せばよいでしょうか？',
  find: 'このコードで作った一覧を開くと、命令が動きました。だれかが書いた文字をそのまま混ぜている行を、タップしてください。',
  ending: 'HTML を書けなくても、これは聞けます。',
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

/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34)。下の操作欄に隠れたら、隠れた分だけ送る */
function say(html: string) {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- ブラウザに届く HTML(1文字ずつ、だれが書いたかの色付き) ---------- */

/** 1文字を描く。「命令」の箱は、本物のプログラムの代わり */
function charEl(ch: Ch) {
  const c = el('span', `ch ${ch.by}${ch.program ? ' program' : ''}`, ch.c)
  return c
}

let segEls: HTMLElement[] = []
/** HTML を、ブラウザが読む前の形で並べる。札(タグか文字か)の場所は先に取っておき、読んだら見せる(並びが動かないように) */
function drawStrip(html: Ch[]) {
  strip.classList.remove('blind')
  legend.classList.remove('blind')
  const segs = read(html)
  segEls = segs.map((s) => {
    const seg = el('span', `seg ${s.kind}`)
    const row = el('span', 'chars')
    row.append(...s.chars.map(charEl))
    seg.append(row, el('span', 'cap', caption(s)))
    return seg
  })
  strip.replaceChildren(...segEls)
  strip.setAttribute('aria-label', `ブラウザに届く HTML: ${html.map((c) => c.c).join('')}`)
  return segs
}
/** ブラウザが頭から読み、< を見たところからをタグに、ほかを文字にしていく */
async function readStrip(alive: Alive) {
  for (const seg of segEls) {
    if (!calm) {
      seg.classList.add('reading')
      if (!(await sleep(beat(), alive))) return false
      seg.classList.remove('reading')
    }
    seg.classList.add('read')
  }
  return alive()
}
const readNow = () => segEls.forEach((s) => s.classList.add('read'))

/* ---------- ブラウザの画面 ---------- */

/** 画面に出るものを、本物の要素で作る。文字は文字として入れ、プログラムは動かさずに印だけ出す */
function outNodes(out: Out[]): Node[] {
  return out.map((o) => {
    if (o.type === 'text') return o.program ? el('span', 'box', o.text) : document.createTextNode(o.text)
    if (o.type === 'bold') {
      const b = el('b')
      b.append(...outNodes(o.children))
      return b
    }
    return el('span', 'ran', 'ここで命令が動いた')
  })
}
const OTHERS = ['さくら', 'ゆうと']
/** 参加者の一覧。新しく登録された名前の行(いちばん上)は、読み終わるまで「？」 */
function drawScreen(result?: ReturnType<typeof render>) {
  const rows = OTHERS.map((n) => el('li', '', n))
  const mine = el('li', 'mine')
  if (!result) mine.append(el('span', 'unknown', '？'))
  else mine.append(...outNodes(result.out))
  screen.replaceChildren(mine, ...rows)
  screen.classList.toggle('alarm', Boolean(result?.ran))
}

/* ---------- 予想してから、ブラウザが読むのを見る ---------- */

interface Option {
  label: string
  right: boolean
  why: string
}
function predict(alive: Alive, setup: { name: Name; escaped?: boolean; options: Option[]; next: string; viewer?: string }) {
  sheet.hidden = false
  screenTitle.textContent = setup.viewer ?? 'ブラウザの画面(参加者の一覧)'
  const html = mix(LI[0], setup.name, LI[1], Boolean(setup.escaped))
  drawStrip(html)
  drawScreen()
  let answered = false
  const buttons = () =>
    setControls(
      ...setup.options.map((o) => ({ label: o.label, run: () => void choose(o) })),
      answered ? { label: setup.next, style: 'go' as const, run: () => flow.next() } : SLOT,
    )
  const choose = async (o: Option) => {
    lock(true)
    say('')
    const segs = drawStrip(html)
    drawScreen()
    if (!(await readStrip(alive))) return
    drawScreen(render(segs))
    answered = true
    buttons()
    say(o.why)
  }
  buttons()
}

/** 2. ブラウザは、だれが書いたかを知らない。色を外して、届くものだけにする */
function sceneWho(alive: Alive) {
  sheet.hidden = false
  screenTitle.textContent = 'ブラウザの画面(参加者の一覧)'
  const html = mix(LI[0], name('<b>太郎</b>'), LI[1], false)
  const segs = drawStrip(html)
  readNow()
  drawScreen(render(segs))
  let answered = false
  const buttons = () =>
    setControls(
      { label: '知っている', run: () => void choose(false) },
      { label: '知らない', run: () => void choose(true) },
      answered ? { label: '太字のほかには？', style: 'go' as const, run: () => flow.next() } : SLOT,
    )
  const choose = async (right: boolean) => {
    lock(true)
    say('')
    strip.classList.remove('blind')
    legend.classList.remove('blind')
    if (!calm && !(await sleep(beat(), alive))) return
    // ブラウザに届くのは、色のない、ひと続きの文字だけ
    strip.classList.add('blind')
    legend.classList.add('blind')
    if (!calm && !(await sleep(beat() * 1.5, alive))) return
    answered = true
    buttons()
    say(
      right
        ? `${verdict(true)}届くのは、ひと続きの文字だけです。だれが書いたものでも、<code>&lt;</code> から始まればタグとして読みます。`
        : `${verdict(false)}色はこの絵で付けたもので、ブラウザには届きません。だれが書いたものでも、<code>&lt;</code> から始まればタグとして読みます。`,
    )
  }
  buttons()
}

/* ---------- 5. 名前が届く2つの道 ---------- */

type RouteResult = 'ran' | 'safe' | 'blocked' | 'none'
function sceneWhere(alive: Alive) {
  routes.hidden = false
  const bad = scriptName()
  // タグの途中で折り返さないよう、ブラウザが読むまとまりごとに並べる(色は、だれが書いたか)
  const mini = (target: HTMLElement, list: Ch[]) => {
    target.replaceChildren(...read(list).map((s) => {
      const seg = el('span', 'unit')
      seg.append(...s.chars.map(charEl))
      return seg
    }))
  }
  routes.querySelectorAll<HTMLElement>('[data-name]').forEach((m) => mini(m, bad.chars))
  const parts = {
    form: $('#from-form'),
    link: $('#from-link'),
    stop: $('#stop'),
    pipeForm: $('#pipe-form'),
    pipeLink: $('#pipe-link'),
    mixer: $('#mixer'),
    how: $('#how'),
    outPipeForm: $('#pipe-out-form'),
    outPipeLink: $('#pipe-out-link'),
    outForm: $('#out-form'),
    outLink: $('#out-link'),
  }
  const showOut = (box: HTMLElement, r: RouteResult) => {
    const body = $('.out-body', box)
    box.className = `out ${r}`
    if (r === 'ran') body.replaceChildren(el('span', 'ran', 'ここで命令が動いた'))
    else if (r === 'safe') body.replaceChildren(...outNodes(render(read(mix('', bad, '', true))).out))
    else if (r === 'blocked') body.replaceChildren(el('span', 'none', '名前は届かない'))
    else body.replaceChildren(el('span', 'unknown', '？'))
  }
  const reset = (start: RouteResult) => {
    for (const p of [parts.form, parts.link, parts.pipeForm, parts.pipeLink, parts.mixer, parts.outPipeForm, parts.outPipeLink]) p.classList.remove('on', 'blocked', 'escaped')
    parts.stop.classList.remove('show')
    parts.how.textContent = start === 'ran' ? 'そのまま' : ''
    showOut(parts.outForm, start)
    showOut(parts.outLink, start)
  }
  reset('ran')
  let misses = 0
  let solved = false
  const buttons = () =>
    setControls(
      { label: '登録画面で止める', run: () => void choose('form') },
      { label: '混ぜる前にエスケープ', run: () => void choose('mix') },
      solved
        ? { label: 'コードで探す', style: 'go' as const, run: () => flow.next() }
        : misses
          ? { label: '答えを見る', style: 'quiet' as const, run: () => void choose('mix', true) }
          : SLOT,
    )
  const step = async (ms = beat()) => calm || (await sleep(ms, alive))
  async function choose(where: 'form' | 'mix', reveal = false) {
    lock(true)
    say('')
    reset('none')
    parts.form.classList.add('on')
    parts.link.classList.add('on')
    if (!(await step())) return
    const blocked = where === 'form'
    if (blocked) {
      // 登録画面では < を止めた。リンクの道は、登録画面を通らない
      parts.form.classList.add('blocked')
      parts.stop.classList.add('show')
    } else parts.pipeForm.classList.add('on')
    parts.pipeLink.classList.add('on')
    if (!(await step())) return
    parts.mixer.classList.add('on')
    parts.mixer.classList.toggle('escaped', !blocked)
    parts.how.textContent = blocked ? 'そのまま' : 'エスケープして'
    if (!(await step())) return
    if (!blocked) parts.outPipeForm.classList.add('on')
    parts.outPipeLink.classList.add('on')
    showOut(parts.outForm, blocked ? 'blocked' : 'safe')
    showOut(parts.outLink, blocked ? 'ran' : 'safe')
    if (blocked) misses += 1
    else solved = true
    buttons()
    say(
      blocked
        ? `${verdict(false)}リンクの道は、登録画面を通りません。リンクから届いた名前は、そのまま混ぜられて命令として動きました。`
        : `${reveal ? '答えは「混ぜる前にエスケープ」です。' : verdict(true)}どちらの道も、画面に出る前に必ず混ぜるところを通ります。そこでエスケープすれば、どちらから届いても文字のまま出ます。`,
    )
  }
  buttons()
}

/* ---------- 6. コードの中で、そのまま混ぜている行を探す ---------- */

interface CodeLine {
  src: string
  /** 画面のどこに出るか。押すと光らせる */
  out?: 'title' | 'count' | 'name' | 'comment'
  why?: string
  explain: string
}
const BUG = 4
const lines = (fixed: boolean): CodeLine[] => [
  { src: 'html = "<h2>参加者</h2>"', out: 'title', why: `${verdict(false)}見出しの「参加者」は、アプリを作った人が書いた文字です。`, explain: '見出しを HTML に入れます。中身は、アプリを作った人が書いた文字だけです。' },
  { src: 'html += "<p>" + members.length + "人</p>"', out: 'count', why: `${verdict(false)}人数は、プログラムが数えた数です。だれかが書いた文字ではありません。`, explain: '参加者の人数を数えて入れます。プログラムが数えた数なので、記号は入りません。' },
  { src: 'for (const m of members) {', explain: '参加者を1人ずつ順に取り出して、次の2行をくり返します。' },
  { src: '  html += "<b>" + escapeHtml(m.name) + "</b>"', out: 'name', why: `${verdict(false)}名前は escapeHtml で置きかえてから混ぜているので、<code>&lt;b&gt;</code> と書かれても文字のまま出ています。`, explain: '名前を escapeHtml で置きかえてから混ぜます。escapeHtml は <code>&lt;</code> を <code>&amp;lt;</code> のように置きかえる関数で、このレッスンで付けた名前です。' },
  fixed
    ? { src: '  html += "<p>" + escapeHtml(m.comment) + "</p>"', out: 'comment', explain: 'ひとことも、escapeHtml で置きかえてから混ぜます。' }
    : { src: '  html += "<p>" + m.comment + "</p>"', out: 'comment', why: `${verdict(true)}ひとことは参加者が書いた文字なのに、置きかえずにそのまま混ぜていました。`, explain: 'ひとことを、置きかえずにそのまま混ぜます。参加者が書いた <code>&lt;</code> は、タグとして読まれます。' },
  { src: '}', explain: 'くり返しの終わりです。' },
]
const MEMBERS = [
  { name: name('さくら'), comment: name('よろしくお願いします') },
  { name: name('<b>ゆうと</b>'), comment: scriptName() },
]

/** コードの1行を、文字列(" で囲んだところ)と関数の名前に色を付けて描く。文字として入れる */
function codeNodes(src: string): Node[] {
  return src.split(/("[^"]*")/).flatMap((part) => {
    if (part.startsWith('"')) return [el('span', 'str', part)]
    return part.split(/(escapeHtml)/).map((p) => (p === 'escapeHtml' ? el('span', 'fn', p) : document.createTextNode(p)))
  })
}

function sceneFind() {
  maker.hidden = false
  let fixed = false
  let misses = 0
  let solved = false
  const drawPage = (lit?: CodeLine['out']) => {
    const part = (tag: 'h2' | 'p' | 'b', kind: NonNullable<CodeLine['out']>, nodes: Node[]) => {
      const e = el(tag, `out-${kind}${lit === kind ? ' lit' : ''}`)
      e.append(...nodes)
      return e
    }
    let ran = false
    const members = MEMBERS.map((m) => {
      const row = el('div', 'member')
      const nm = render(read(mix('', m.name, '', true)))
      const cm = render(read(mix('', m.comment, '', fixed)))
      ran ||= cm.ran
      row.append(part('b', 'name', outNodes(nm.out)), part('p', 'comment', outNodes(cm.out)))
      return row
    })
    const title = el('p', 'page-title', 'ブラウザの画面')
    page.replaceChildren(title, part('h2', 'title', [document.createTextNode('参加者')]), part('p', 'count', [document.createTextNode(`${MEMBERS.length}人`)]), ...members)
    page.classList.toggle('alarm', ran)
  }
  const drawCode = (picked?: number) => {
    const list = lines(fixed)
    code.replaceChildren(
      ...list.map((l, i) => {
        const li = el('li', `line${picked === i ? ' picked' : ''}${fixed && i === BUG ? ' fixed' : ''}`)
        const src = el('code', 'src')
        src.append(...codeNodes(l.src))
        if (l.out && !solved) {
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
      ...(misses && !solved ? [{ label: '答えを見る', style: 'quiet' as const, run: () => pick(BUG, true) }] : []),
      ...(solved && !fixed ? [{ label: 'escapeHtml を付ける', style: 'go' as const, run: fix }] : []),
      ...(fixed ? [{ label: 'まとめ', style: 'go' as const, run: () => flow.next() }] : []),
    )
  function pick(at: number, reveal = false) {
    const l = lines(false)[at]
    say('')
    if (at === BUG) solved = true
    else misses += 1
    drawCode(at)
    drawPage(l.out)
    buttons()
    say(reveal ? `答えは5行目です。ひとことは参加者が書いた文字なのに、置きかえずにそのまま混ぜていました。` : (l.why ?? ''))
  }
  function fix() {
    say('')
    fixed = true
    drawCode(BUG)
    drawPage('comment')
    buttons()
    say('ひとことも記号のまま出るようになり、命令は動かなくなりました。')
  }
  drawCode()
  drawPage()
  buttons()
}

/* ---------- 7. 持ち帰る質問 ---------- */

function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes(
  [
    (alive) => {
      mission.innerHTML = MISSION.bold
      predict(alive, {
        name: name('<b>太郎</b>'),
        next: 'ブラウザから見ると',
        options: [
          { label: '記号のまま出る', right: false, why: `${verdict(false)}ブラウザは <code>&lt;b&gt;</code> を、太字にする${term('tag')}として読みました。記号は画面に出ず、太郎が太字になりました。` },
          { label: '太字で出る', right: true, why: `${verdict(true)}ブラウザは <code>&lt;</code> から <code>&gt;</code> までを、文字ではなく太字にする${term('tag')}として読みました。` },
          { label: '何も出ない', right: false, why: `${verdict(false)}名前は消えません。<code>&lt;b&gt;</code> は太字にする${term('tag')}として読まれ、太郎が太字で出ました。` },
        ],
      })
    },
    (alive) => {
      mission.innerHTML = MISSION.who
      sceneWho(alive)
    },
    (alive) => {
      mission.innerHTML = MISSION.script
      predict(alive, {
        name: scriptName(),
        viewer: 'さくらさんが開いた一覧',
        next: '印を付け直す',
        options: [
          { label: '記号のまま出る', right: false, why: `${verdict(false)}<code>&lt;script&gt;</code> もタグとして読まれ、中の命令がさくらさんの画面で動きました。` },
          { label: '見た人の画面で動く', right: true, why: `${verdict(true)}名前は一覧を開いた人みんなの画面に混ざり、その画面の中で命令が動きます。これを${term('xss')}といいます。` },
          { label: '書いた本人の画面だけ', right: false, why: `${verdict(false)}保存された名前は、一覧を開いたほかの人の画面にも混ざります。さくらさんの画面で命令が動きました。` },
        ],
      })
    },
    (alive) => {
      mission.innerHTML = MISSION.escape
      predict(alive, {
        name: name('<b>太郎</b>'),
        escaped: true,
        next: 'どこで直す？',
        options: [
          { label: '記号のまま出る', right: true, why: `${verdict(true)}<code>&amp;lt;</code> は「<code>&lt;</code> の文字」を表す${term('ref')}です。タグの始めとは読まれず、記号のまま出ました。` },
          { label: '&lt;b&gt; と出る', right: false, why: `${verdict(false)}ブラウザは <code>&amp;lt;</code> を「<code>&lt;</code>」の文字に戻して画面に出します。<code>&lt;b&gt;太郎&lt;/b&gt;</code> と、記号のまま出ました。` },
          { label: '太郎とだけ出る', right: false, why: `${verdict(false)}エスケープは記号を消すのではなく、文字として出す書き方に置きかえます。記号もそのまま出ました。` },
        ],
      })
    },
    (alive) => {
      mission.textContent = MISSION.where
      sceneWhere(alive)
    },
    () => {
      mission.textContent = MISSION.find
      sceneFind()
    },
    sceneEnding,
  ],
  {
    onEnter: () => {
      closeTerms()
      voice.textContent = ''
      setControls()
      sheet.hidden = true
      routes.hidden = true
      maker.hidden = true
      ending.hidden = true
      strip.replaceChildren()
      screen.replaceChildren()
      code.replaceChildren()
      page.replaceChildren()
      scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    },
  },
)

flow.go(0)
