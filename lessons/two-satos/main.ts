import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { MONTHS, keyOf, linksAt, ordersAt, allRight, type Key, type Member } from './model.ts'

const mission = $('#mission')
const shop = $('#shop')
const timeline = $('#timeline')
const tables = $('#tables')
const orderRows = $('#order-rows')
const memberList = $('#member-list')
const wires = $<SVGSVGElement>('#wires')
const voice = $('#voice')
const ask = $('#ask')
const controls = $('#controls')
const panel = $('.panel')
const ending = $('#ending')

/** 1コマの長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 150 : 650)

addTerms({
  db: {
    title: 'DB(データベース)',
    body: '<p>アプリのデータ(会員、注文など)をしまっておき、「この条件に合う行を探して」のような頼みに答える専用のプログラムです。</p>',
  },
  table: {
    title: '表(テーブル)',
    body: '<p>DB の中で、データを行と列で並べたものです。1行が1件(1人の会員、1件の注文)で、列が項目(名前、誕生日など)です。</p><p>表と表は、ある列に同じ値を書いておくことでつなぎます。</p>',
  },
  column: {
    title: '列',
    body: '<p>表の中の1つの項目です。会員の表なら、会員番号、名前、誕生日、メールアドレスがそれぞれ1つの列です。</p>',
  },
  pk: {
    title: '主キー',
    body: '<p>表の中で、1行を1つに決める列です。DB は、主キーの列に同じ値の行や空の行を入れさせません。</p><p>あとから値を変えないことは、DB ではなく作る人が守る決まりです。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の表が動かない(W37) */
const MISSION = {
  join: `小さなお店の${term('db', 'DB')}です。注文の${term('table', '表')}の「注文者」には、頼んだ人の名前を書いています。6月に、同じ名前の人が入会して靴を頼みます。`,
  rename: '9月に、1人目の佐藤 恵さんの名字が鈴木に変わりました。会員の表の名前を書きかえます。',
  key: `「注文者」に名前の代わりに会員の表のどの${term('column', '列')}を書けば、12月まで、どの注文も頼んだ本人につながるでしょうか？`,
  ending: 'コードや SQL を書けなくても、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))

/* ---------- 操作 ---------- */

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
/** 動いているあいだ、答えのボタンを消さずに押せなくする(並びが動かないように) */
const lock = () => controls.querySelectorAll('button').forEach((b) => (b.disabled = true))
const setAsk = (text: string) => {
  ask.textContent = text
  ask.hidden = !text
}
/** 答えの理由や結果を、変わった表のすぐ下に要点だけ出す(W34)。下の操作欄に隠れるときだけ、隠れた分を送る */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- 時の帯 ---------- */

const months = MONTHS.map((mo) => {
  const li = document.createElement('li')
  const m = document.createElement('b')
  m.textContent = mo.label
  const e = document.createElement('span')
  e.className = 'tl-event'
  e.textContent = mo.event
  const mark = document.createElement('i')
  mark.className = 'tl-mark'
  li.append(m, mark, e)
  return li
})
timeline.append(...months)

/** 今の月を光らせる。marks は、その月までの ○× (まだ流していない月は undefined) */
function showTime(now: number, marks: (boolean | undefined)[]) {
  months.forEach((li, i) => {
    li.classList.toggle('is-now', i === now)
    li.classList.toggle('is-later', i > now)
    const mark = $('.tl-mark', li)
    const m = marks[i]
    mark.className = `tl-mark${m === undefined ? '' : m ? ' is-ok' : ' is-bad'}`
    mark.textContent = m === undefined ? '' : m ? '✓' : '×'
    if (m !== undefined)
      mark.append(Object.assign(document.createElement('span'), { className: 'visually-hidden', textContent: m ? 'どの注文も本人につながる' : '本人以外につながる注文がある' }))
  })
}

/* ---------- 会員の表 ---------- */

const PHONE =
  '<svg viewBox="0 0 12 16" aria-hidden="true"><rect x="1" y="1" width="10" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="4.5" y="12" width="3" height="1.2" rx=".6" fill="currentColor"/></svg>'

/** 2人分の行を最初から作っておく。まだ入会していない人の行は、見えないまま場所だけ取る(W37) */
const cards = [1, 2].map((no) => {
  const card = document.createElement('div')
  card.className = `member-card who-${no === 1 ? 'first' : 'second'}`
  card.dataset.no = String(no)
  card.innerHTML =
    `<p class="m-top"><span class="m-num" data-field="no"></span><span class="pk-tag" hidden>主キー</span><b class="m-name" data-field="name"></b></p>` +
    `<p class="m-birth" data-field="birth"></p><p class="m-email" data-field="email"></p>` +
    `<p class="m-page">${PHONE}<span class="m-page-title">マイページ</span><span class="m-items"></span></p>`
  memberList.append(card)
  return card
})
const cardOf = (no: number) => cards[no - 1]

/** その月の会員の表を描く。前の月から変わった欄は、だいだいで示す */
function showMembers(month: number, entering: boolean) {
  const now = MONTHS[month].members
  const before = month > 0 ? MONTHS[month - 1].members : []
  cards.forEach((card, i) => {
    const m: Member | undefined = now[i]
    card.classList.toggle('is-absent', !m)
    card.setAttribute('aria-hidden', m ? 'false' : 'true')
    if (!m) return
    const old = before.find((b) => b.no === m.no)
    card.classList.remove('is-new')
    if (entering && !old) {
      void card.offsetWidth
      card.classList.add('is-new')
    }
    $('.m-num', card).textContent = `${m.no}番`
    $('.m-name', card).textContent = m.name
    $('.m-birth', card).textContent = `${m.birthday}生まれ`
    $('.m-email', card).textContent = m.email
    $('.m-name', card).classList.toggle('is-changed', !!old && old.name !== m.name)
    $('.m-email', card).classList.toggle('is-changed', !!old && old.email !== m.email)
  })
}

/** 注文者の欄と比べる、会員の行の欄 */
const FIELDS: Record<Key, string[]> = { name: ['name'], nameBirth: ['name', 'birth'], email: ['email'], no: ['no'] }
function markKeyFields(key: Key | null) {
  memberList.querySelectorAll<HTMLElement>('[data-field]').forEach((f) => f.classList.toggle('is-key', !!key && FIELDS[key].includes(f.dataset.field ?? '')))
}
/** 探しているあいだ、注文者の欄と同じ値の欄を光らせる */
function lightHits(month: number, key: Key | null) {
  memberList.querySelectorAll('.is-hit').forEach((f) => f.classList.remove('is-hit'))
  orderRows.querySelectorAll('.o-key').forEach((k) => k.classList.toggle('is-seek', !!key))
  if (!key) return
  const written = new Set(ordersAt(month, key).map((o) => o.written))
  for (const m of MONTHS[month].members)
    if (written.has(keyOf(m, key))) for (const f of FIELDS[key]) cardOf(m.no).querySelector(`[data-field="${f}"]`)?.classList.add('is-hit')
}
const unlight = () => {
  memberList.querySelectorAll('.is-hit').forEach((f) => f.classList.remove('is-hit'))
  orderRows.querySelectorAll('.is-seek').forEach((k) => k.classList.remove('is-seek'))
}

/** マイページに出る注文。品物の札は、実際に頼んだ人の色にする */
function showPages(month: number, key: Key | null) {
  const links = key ? linksAt(month, key) : []
  cards.forEach((card, i) => {
    const no = i + 1
    const items = links.filter((l) => l.to.includes(no))
    const box = $('.m-items', card)
    if (!items.length) {
      box.innerHTML = '<span class="m-none">なし</span>'
      return
    }
    box.replaceChildren(
      ...items.map((l) => {
        const chip = document.createElement('span')
        chip.className = `item-chip who-${l.by === 1 ? 'first' : 'second'}${l.by === no ? '' : ' is-other'}`
        chip.textContent = l.item
        if (l.by !== no) chip.append(Object.assign(document.createElement('span'), { className: 'visually-hidden', textContent: '(別の人の注文)' }))
        return chip
      }),
    )
  })
}

/* ---------- 注文の表 ---------- */

const ITEMS = MONTHS[MONTHS.length - 1].orders
const rows = ITEMS.map((o) => {
  const tr = document.createElement('tr')
  tr.className = `o-row who-${o.by === 1 ? 'first' : 'second'}`
  tr.dataset.item = o.item
  tr.innerHTML = `<th scope="row">${o.item}</th><td class="o-key"><span class="key"></span></td>`
  orderRows.append(tr)
  return tr
})

/** 注文者の欄の値を、読みやすく折り返せる形にする。メールアドレスは @ の前で、名前と誕生日はそのあいだで折り返す */
function keyHtml(key: Key, written: string) {
  const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  if (key === 'email') return written.split('@').map(esc).join('<wbr>@')
  if (key === 'nameBirth') return written.split('・').map((p) => `<span class="part">${esc(p)}</span>`).join('')
  if (key === 'no') return `${esc(written)}番`
  return esc(written)
}
/** その月の注文の表を描く。key が null なら、注文者の欄はまだ決めていない(？) */
function showOrders(month: number, key: Key | null, entering: boolean) {
  const there = MONTHS[month].orders.map((o) => o.item)
  const before = month > 0 ? MONTHS[month - 1].orders.map((o) => o.item) : []
  const written = key ? ordersAt(month, key) : []
  rows.forEach((tr) => {
    const item = tr.dataset.item ?? ''
    const on = there.includes(item)
    tr.classList.toggle('is-absent', !on)
    tr.setAttribute('aria-hidden', on ? 'false' : 'true')
    tr.classList.remove('is-new')
    if (entering && on && !before.includes(item)) {
      void tr.offsetWidth
      tr.classList.add('is-new')
    }
    const k = $('.key', tr)
    k.classList.toggle('is-email', key === 'email')
    k.classList.toggle('is-blank', !key)
    const w = written.find((o) => o.item === item)
    if (!key) k.textContent = '？'
    else if (w) k.innerHTML = keyHtml(key, w.written)
    else k.textContent = ''
  })
}

/* ---------- 線 ---------- */

const NS = 'http://www.w3.org/2000/svg'
let drawn: { month: number; key: Key } | null = null
/** 注文から、見つかった会員の行へ線を引く。本人なら本人の色、別の人なら赤の破線、見つからなければ途中で切れた線と × */
function drawWires(month: number, key: Key | null, fade: boolean) {
  drawn = key ? { month, key } : null
  wires.replaceChildren()
  if (!key) return
  const box = tables.getBoundingClientRect()
  wires.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`)
  const field = FIELDS[key][0]
  for (const l of linksAt(month, key)) {
    const tr = rows.find((r) => r.dataset.item === l.item)
    if (!tr) continue
    const from = $('.o-key', tr).getBoundingClientRect()
    const x1 = from.right - box.left
    const y1 = from.top + from.height / 2 - box.top
    const add = (d: string, cls: string) => {
      const p = document.createElementNS(NS, 'path')
      p.setAttribute('d', d)
      p.setAttribute('class', `wire ${cls}${fade ? '' : ' is-on'}`)
      wires.append(p)
      return p
    }
    if (!l.to.length) {
      const x2 = x1 + 16
      add(`M${x1} ${y1} L${x2} ${y1}`, 'is-none')
      const t = document.createElementNS(NS, 'text')
      t.setAttribute('x', String(x2 + 1))
      t.setAttribute('y', String(y1 + 5))
      t.setAttribute('class', `wire-x${fade ? '' : ' is-on'}`)
      t.textContent = '×'
      wires.append(t)
      continue
    }
    for (const no of l.to) {
      const card = cardOf(no)
      const target = card.querySelector(`[data-field="${field}"]`) ?? card
      const c = card.getBoundingClientRect()
      const f = target.getBoundingClientRect()
      const x2 = c.left - box.left
      const y2 = f.top + f.height / 2 - box.top
      const dx = (x2 - x1) * 0.55
      const right = no === l.by
      add(`M${x1} ${y1} C${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`, right ? `is-right who-${no === 1 ? 'first' : 'second'}` : 'is-wrong')
    }
  }
  if (fade) {
    void wires.getBoundingClientRect()
    wires.querySelectorAll('.wire, .wire-x').forEach((w) => w.classList.add('is-on'))
  }
}
// 画面の幅が変わったら、線を引き直す
new ResizeObserver(() => drawn && drawWires(drawn.month, drawn.key, false)).observe(tables)

/* ---------- 月を描く、月を進める ---------- */

let marks: (boolean | undefined)[] = []
/** month の時点を、動きなしですぐに描く */
function render(month: number, key: Key | null, upTo: (boolean | undefined)[]) {
  marks = [...upTo]
  showTime(month, marks)
  showMembers(month, false)
  showOrders(month, key, false)
  markKeyFields(key)
  unlight()
  showPages(month, key)
  drawWires(month, key, false)
}

/** 次の月へ進める。出来事を表に書き、線を消して、注文者の欄と同じ値の行を探し直す。場面を離れたら false */
async function advance(month: number, key: Key, alive: Alive) {
  showTime(month, marks)
  showMembers(month, true)
  showOrders(month, key, true)
  markKeyFields(key)
  wires.replaceChildren()
  drawn = null
  if (!(await sleep(beat(), alive))) return false
  lightHits(month, key)
  if (!(await sleep(beat(), alive))) return false
  showPages(month, key)
  drawWires(month, key, true)
  marks[month] = allRight(month, key)
  showTime(month, marks)
  if (!(await sleep(beat() * 0.6, alive))) return false
  unlight()
  return true
}

/* ---------- 答える ---------- */

interface Option {
  label: string
  right: boolean
  why: string
}
interface Quiz {
  options: Option[]
  /** 選ぶたびに、場面の始めの状態に戻してから、答えのとおりに動かす */
  play(o: Option, alive: Alive): Promise<boolean>
  next: Action
  /** 正解のあとに足すこと */
  after?(): void
}
function quiz(q: Quiz, alive: Alive) {
  const right = q.options.find((o) => o.right)!
  const choices = (extra?: Action) =>
    setControls(...q.options.map((o) => ({ label: o.label, style: 'opt', run: () => void choose(o, false) })), ...(extra ? [extra] : []))
  const choose = async (o: Option, revealed: boolean) => {
    say('')
    lock()
    if (!(await q.play(o, alive))) return
    say(`${revealed ? `答えは「${o.label}」です。` : verdict(o.right)}${o.why}`)
    if (o.right) q.after?.()
    choices(o.right ? { ...q.next, style: 'more' } : { label: '答えを見る', style: 'more quiet', run: () => void choose(right, true) })
    if (voice.textContent) revealAbove(voice, panel)
  }
  choices()
}

/* ---------- 場面 ---------- */

/** 1. 同じ名前の人が入会する */
function sceneJoin(alive: Alive) {
  mission.innerHTML = MISSION.join
  render(0, 'name', [true])
  setAsk('2人目の佐藤 恵さんのマイページに出る注文は？')
  quiz(
    {
      options: [
        { label: '靴の1件だけ', right: false, why: '注文者の欄は名前だけなので、DB は名前が同じ3件を全部この人の注文として出しました。' },
        { label: '3件とも', right: true, why: '注文者の欄は名前だけなので、DB にはどれがだれの注文か見分けられません。1人目のマイページにも靴が出ます。' },
        { label: '入会できない', right: false, why: '会員の表には、同じ名前を止める決まりがありません。入会でき、3件とも2人につながりました。' },
      ],
      play: async (_o, alive) => {
        render(0, 'name', [true])
        return advance(1, 'name', alive)
      },
      next: { label: '名字が変わったら？', run: () => flow.next() },
    },
    alive,
  )
}

/** 2. 1人目の名字が変わる */
function sceneRename(alive: Alive) {
  mission.textContent = MISSION.rename
  const start = () => {
    render(1, 'name', [true, false])
    rows[0].classList.add('is-asked')
  }
  start()
  setAsk('4月に頼んだ傘は、だれにつながる？')
  quiz(
    {
      options: [
        { label: '鈴木 恵さん', right: false, why: 'DB は、傘の注文者の欄「佐藤 恵」と同じ名前を探します。鈴木 恵さんは、もう当たりません。' },
        { label: 'もう1人の佐藤 恵さん', right: true, why: '傘の注文者の欄は「佐藤 恵」のままなので、同じ名前のもう1人だけに当たります。鈴木 恵さんの昔の注文は、マイページから消えました。' },
        { label: 'だれにもつながらない', right: false, why: '同じ名前のもう1人がいるので、傘はその人につながりました。同じ名前の人がいなければ、どこにもつながらなくなります。' },
      ],
      play: async (_o, alive) => {
        start()
        return advance(2, 'name', alive)
      },
      next: { label: '名前の代わりに書くもの', run: () => flow.next() },
    },
    alive,
  )
}

/** 3. 注文者の欄に、名前の代わりに何を書くか。選んだもので、4月から12月まで流す */
function sceneKey(alive: Alive) {
  mission.innerHTML = MISSION.key
  const start = () => {
    render(0, null, [])
    cards.forEach((c) => ($('.pk-tag', c).hidden = true))
  }
  start()
  setAsk('「注文者」に書くのは？')
  const KEYS: Record<string, Key> = { メールアドレス: 'email', 名前と誕生日: 'nameBirth', 会員番号: 'no' }
  quiz(
    {
      options: [
        { label: 'メールアドレス', right: false, why: 'メールアドレスは重なりませんが、変えられます。12月に変えた日から、傘と本はだれの注文でもなくなりました。' },
        { label: '名前と誕生日', right: false, why: '名前と誕生日は重なりにくいですが、名字が変わった9月から、傘と本はだれの注文でもなくなりました。' },
        { label: '会員番号', right: true, why: `会員番号はお店が1人に1つ付け、あとから変えません。このように表の1行を1つに決める列を、${term('pk')}と呼びます。` },
      ],
      play: async (o, alive) => {
        start()
        const key = KEYS[o.label]
        for (let m = 0; m < MONTHS.length; m++) if (!(await advance(m, key, alive))) return false
        return true
      },
      after: () => cards.forEach((c) => ($('.pk-tag', c).hidden = false)),
      next: { label: 'まとめ', run: () => flow.next() },
    },
    alive,
  )
}

/** 4. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  shop.hidden = true
  ending.hidden = false
  setAsk('')
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneJoin, sceneRename, sceneKey, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    setAsk('')
    shop.hidden = false
    ending.hidden = true
    rows.forEach((r) => r.classList.remove('is-asked'))
    cards.forEach((c) => ($('.pk-tag', c).hidden = true))
  },
})

flow.go(0)
