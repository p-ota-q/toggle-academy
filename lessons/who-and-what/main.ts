import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { NAME, doorNote, gateNote, person, walk, type DoorCheck, type GateCheck, type Layout, type Person, type Room, type Spot, type Who, type World } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const plan = $('#plan')
const track = $('#track')
const ending = $('#ending')

/** 1歩の長さと、確かめるときの間。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const step = () => (calm ? 120 : 600)
const pause = () => (calm ? 120 : 450)

addTerms({
  authn: {
    title: '認証',
    body: '<p>相手がだれかを確かめることです。この建物では入口の社員証、アプリではログインの ID とパスワードがこれにあたります。</p><p>分かるのは「だれか」までです。その人が何をしてよいかは、まだ決まっていません。</p>',
  },
  authz: {
    title: '認可',
    body: '<p>確かめた相手が、その操作をしてよいかを決めることです。人や役割ごとに、してよいこと(権限)を決めておき、操作のたびに確かめます。</p><p>だれかが分かっていないと、決められません。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>アプリからの頼み(リクエスト)を受けて、データを読み書きし、返事をするコンピューターです。ログインを確かめるのも、給与のデータを返すのも、サーバーの仕事です。</p>',
  },
  session: {
    title: 'セッション',
    body: '<p>ログインが済んだ人に、サーバーが渡す番号札のようなものです。ブラウザやアプリは次の頼みからそれを毎回付けて送り、サーバーはそれでだれかを調べます。</p><p>そのため、パスワードを入れるのはログインのときだけで済みます。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  one: `入口では社員証を見て、入る人がだれかを確かめています。これを${term('authn')}と言います。新人が金庫へ向かうと、どこで止められるでしょうか？`,
  two: `入口の${term('authn')}はそのままにして、金庫の扉にも確認を置きます。何を確かめれば、経理の人だけが金庫を開けられるでしょうか？`,
  three: `入口の${term('authn')}をやめて、金庫の扉で名簿だけを見ることにしました。外の人が「経理です」と名乗って入ると、金庫は開くでしょうか？`,
  four: `社内のアプリも同じ形です。全員の給与を経理だけに見せたいとき、${term('server')}のどこで「経理か」を確かめるとよいでしょうか？`,
  end: 'ログインのあるアプリなら、どれにでも聞けます。',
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
  revealAbove(voice, panel) // ボタンが変わると、操作の欄の高さも変わる
}
/** 動いているあいだは、答えのボタンを押せなくするだけにする(消すと、並びが変わって押しまちがえる) */
const lock = (on: boolean) => controls.querySelectorAll('button').forEach((b) => (b.disabled = on))
/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  revealAbove(voice, panel)
}

/* ---------- 絵 ---------- */

const ICON = {
  desk: '<svg viewBox="0 0 30 26"><rect x="3" y="11" width="24" height="3" rx="1" fill="#5b6a75"/><rect x="5" y="14" width="2.5" height="10" fill="#5b6a75"/><rect x="22.5" y="14" width="2.5" height="10" fill="#5b6a75"/><rect x="10" y="3" width="10" height="7" rx="1" fill="#8a9aa6"/></svg>',
  safe:
    '<svg viewBox="0 0 30 26"><g class="shut"><rect x="4" y="2" width="22" height="22" rx="2.5" fill="#4a5a66"/><circle cx="15" cy="13" r="5" fill="none" stroke="#fff" stroke-width="2"/><path d="M15 9v8M11 13h8" stroke="#fff" stroke-width="1.6"/></g>' +
    '<g class="opened"><rect x="4" y="2" width="22" height="22" rx="2.5" fill="#d7dee3"/><rect x="7" y="6" width="16" height="5" rx="1" fill="#e8b400"/><rect x="7" y="13" width="16" height="5" rx="1" fill="#e8b400"/><path d="M4 2 L-1 5 V23 L4 24 Z" fill="#4a5a66"/></g></svg>',
  mine: '<svg viewBox="0 0 30 26"><rect x="7" y="1" width="16" height="24" rx="2" fill="#fff" stroke="#5b6a75" stroke-width="2"/><path d="M10 7h10M10 11h10M10 15h6" stroke="#8a9aa6" stroke-width="2"/></svg>',
  all:
    '<svg viewBox="0 0 30 26"><g class="shut"><rect x="3" y="3" width="16" height="21" rx="2" fill="#fff" stroke="#5b6a75" stroke-width="2"/><rect x="11" y="1" width="16" height="21" rx="2" fill="#fff" stroke="#4a5a66" stroke-width="2"/><rect x="15" y="9" width="8" height="7" rx="1.5" fill="#4a5a66"/><path d="M16.5 9V7a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="#4a5a66" stroke-width="1.6"/></g>' +
    '<g class="opened"><rect x="3" y="3" width="16" height="21" rx="2" fill="#fff" stroke="#5b6a75" stroke-width="2"/><rect x="11" y="1" width="16" height="21" rx="2" fill="#fff" stroke="#4a5a66" stroke-width="2"/><path d="M14 6h10M14 10h10M14 14h10M14 18h7" stroke="#e8b400" stroke-width="2"/></g></svg>',
}

/** 建物の言葉と、アプリの言葉。同じ形の絵に、名前だけを付けかえる */
const WORDS: Record<World, { span: string; outside: string; gate: string; hall: string; a: string; b: string; icon: [string, string]; door: Record<Room, string> }> = {
  building: { span: '建物の中', outside: '外', gate: '入口', hall: '廊下', a: '自分の席', b: '金庫', icon: [ICON.desk, ICON.safe], door: { a: '席の扉', b: '金庫の扉' } },
  app: { span: 'サーバー', outside: 'スマホ', gate: 'ログイン', hall: '', a: '自分の経費', b: '全員の給与', icon: [ICON.mine, ICON.all], door: { a: '経費を返す前', b: '給与を返す前' } },
}

const GATE_CHIP: Record<World, Record<GateCheck, string>> = {
  building: { none: 'なし', id: '社員証', idAndRole: '社員証と|名簿' },
  app: { none: 'なし', id: 'だれか', idAndRole: 'だれかと|経理か' },
}
const DOOR_CHIP: Record<World, Record<DoorCheck, string>> = {
  building: { none: 'なし', id: '社員証', role: '名簿' },
  app: { none: 'なし', id: 'ログイン', role: '経理か' },
}

let world: World = 'building'
let layout: Layout = { gate: 'id', a: 'none', b: 'none' }
const walkers = new Map<Who, { el: HTMLElement; at: Spot }>()

const chip = (id: string) => $(`#c-${id}`)
const spotEl = (s: Spot) => $(`[data-spot="${s}"]`, track)

function setChip(id: 'gate' | 'door-a' | 'door-b', text: string, kind: 'none' | 'check', isNew = false) {
  const c = chip(id)
  // 2つのことを確かめる札は、言葉の切れ目でだけ折り返す(| が切れ目)
  c.replaceChildren(...text.split('|').map((t) => {
    const part = document.createElement('span')
    part.className = 'part'
    part.textContent = t
    return part
  }))
  c.className = `chip ${kind === 'none' ? 'none' : ''} ${isNew ? 'set' : ''}`
}
function markChip(id: 'gate' | 'door-a' | 'door-b', pass: boolean) {
  const c = chip(id)
  c.classList.remove('pass', 'fail', 'set')
  c.classList.add(pass ? 'pass' : 'fail')
  const m = document.createElement('span')
  m.className = 'mark'
  m.textContent = pass ? '✓' : '✗'
  c.querySelector('.mark')?.remove()
  c.append(m)
}
function clearMarks() {
  for (const id of ['gate', 'door-a', 'door-b'] as const) {
    chip(id).classList.remove('pass', 'fail')
    chip(id).querySelector('.mark')?.remove()
  }
}

/** 置いた確認を、札に出す。新しく置いた札は光らせる(今の答えで変わったもの) */
function showLayout(fresh: Partial<Record<'gate' | 'a' | 'b', boolean>> = {}) {
  setChip('gate', GATE_CHIP[world][layout.gate], layout.gate === 'none' ? 'none' : 'check', fresh.gate)
  setChip('door-a', DOOR_CHIP[world][layout.a], layout.a === 'none' ? 'none' : 'check', fresh.a)
  setChip('door-b', DOOR_CHIP[world][layout.b], layout.b === 'none' ? 'none' : 'check', fresh.b)
}

function setWorld(w: World) {
  world = w
  const words = WORDS[w]
  $('#span').textContent = words.span
  $('#n-outside').textContent = words.outside
  $('#n-gate').textContent = words.gate
  $('#n-hall').textContent = words.hall
  $('#n-room-a').textContent = words.a
  $('#n-room-b').textContent = words.b
  $('#i-room-a').innerHTML = words.icon[0]
  $('#i-room-b').innerHTML = words.icon[1]
  plan.setAttribute('aria-label', w === 'building' ? '会社の建物。外から入口、廊下、扉を通って、自分の席と金庫へ' : '社内のアプリ。スマホからログイン、サーバーの中を通って、自分の経費と全員の給与へ')
}

/** 人を、その場所に立たせる。扉と部屋では、自分の行(上か下)に立つ */
function place(el: HTMLElement, s: Spot) {
  const t = spotEl(s)
  const box = track.getBoundingClientRect()
  const r = t.getBoundingClientRect()
  const w = el.offsetWidth
  const row = s.endsWith('-a') ? 0 : s.endsWith('-b') ? 1 : 0.5
  const y = s.startsWith('door') || s.startsWith('room') ? row * 56 + 18 : 46
  const x = s.startsWith('room') ? r.left - box.left + 4 : r.left - box.left + r.width / 2 - w / 2
  el.style.setProperty('--x', `${Math.round(x)}px`)
  el.style.setProperty('--y', `${Math.round(y)}px`)
}

function addWalker(who: Who, lead = false) {
  const el = document.createElement('span')
  el.className = `walker ${lead ? 'lead' : ''}`
  el.textContent = NAME[who]
  el.style.setProperty('--who', `var(--${who})`)
  track.append(el)
  walkers.set(who, { el, at: 'outside' })
  // 最初の位置へは、動かさずに置く
  el.style.transition = 'none'
  place(el, 'outside')
  void el.offsetWidth
  el.style.transition = ''
  return el
}
addEventListener('resize', () => walkers.forEach(({ el, at }) => place(el, at)))

function resetRooms() {
  for (const r of ['a', 'b'] as const) {
    const room = $(`#room-${r}`)
    room.classList.remove('open')
    room.style.removeProperty('--who')
  }
}

/** 下の「確かめたこと」の欄 */
function ledger(p: Person | null, room: Room = 'b', notes: { gate?: [string, 'pass' | 'fail' | 'none']; door?: [string, 'pass' | 'fail' | 'none'] } = {}) {
  $('#ledger-title').textContent = p ? `${NAME[p.who]}について、確かめたこと` : '確かめたこと'
  $('#l-gate').textContent = WORDS[world].gate
  $('#l-door').textContent = WORDS[world].door[room]
  const put = (id: string, note?: [string, string]) => {
    const dd = $(`#${id}`)
    dd.textContent = note ? note[0] : '―'
    dd.className = note ? note[1] : 'none'
  }
  put('d-gate', notes.gate)
  put('d-door', notes.door)
}

/** 1人を、部屋まで歩かせる。途中で止められたら、そこで止まる。戻る・進むで場面を離れたら false */
async function go(who: Who, room: Room, alive: Alive, claims: Who = who) {
  const p = person(who, claims)
  const w = walk(layout, p, room)
  const me = walkers.get(who) ?? { el: addWalker(who), at: 'outside' as Spot }
  walkers.set(who, me)
  const { el } = me
  el.classList.remove('stopped', 'gone')
  const notes: Parameters<typeof ledger>[2] = {}
  ledger(p, room, notes)
  for (const s of w.path.slice(1)) {
    place(el, s)
    me.at = s
    if (!(await sleep(step(), alive))) return false
    if (s === 'gate') {
      const gate: [string, 'pass' | 'fail' | 'none'] = [gateNote(world, layout, w), layout.gate === 'none' ? 'none' : w.gate.pass ? 'pass' : 'fail']
      notes.gate = gate
      if (layout.gate !== 'none') markChip('gate', w.gate.pass)
      if (!w.gate.pass) notes.door = [doorNote(world, w), 'none']
      ledger(p, room, notes)
      if (!(await sleep(pause(), alive))) return false
    }
    if (s === `door-${room}`) {
      const check = layout[room]
      notes.door = [doorNote(world, w), check === 'none' ? 'none' : w.door?.pass ? 'pass' : 'fail']
      if (check !== 'none') markChip(`door-${room}`, Boolean(w.door?.pass))
      ledger(p, room, notes)
      if (!(await sleep(pause(), alive))) return false
    }
    if (s === `room-${room}`) {
      const r = $(`#room-${room}`)
      r.style.setProperty('--who', `var(--${who})`)
      r.classList.add('open')
    }
  }
  if (!w.opened) el.classList.add('stopped')
  return true
}

/** 新しい場面の絵を、始めの状態にする */
function fresh(w: World, l: Layout, lead: Who | null) {
  // 前の場面や前の答えの色が、ゆっくり消えていくのを見せない
  plan.classList.add('instant')
  setWorld(w)
  layout = l
  plan.hidden = false
  ending.hidden = true
  walkers.forEach(({ el }) => el.remove())
  walkers.clear()
  resetRooms()
  showLayout()
  clearMarks()
  if (lead) addWalker(lead, true)
  ledger(lead ? person(lead) : null)
  void plan.offsetWidth
  plan.classList.remove('instant')
}

/* ---------- 答える ---------- */

interface Choice {
  label: string
  right?: boolean
  /** 選んだ答えで、実際に何が起きるかを動かす。終わったら、理由の文を返す。場面を離れたら null */
  play(alive: Alive): Promise<string | null>
}
/** 問いのボタンを並べる。答えるたびに前の ○× を消し、選んだ答えの結果を動かしてから、○× と理由を出す */
function ask(alive: Alive, choices: Choice[], after: (alive: Alive) => Action[]) {
  let wrongOnce = false
  const answer = async (c: Choice) => {
    say('')
    lock(true)
    const reason = await c.play(alive)
    if (reason === null || !alive()) return
    say(`${verdict(Boolean(c.right))}${reason}`)
    if (!c.right) wrongOnce = true
    render(c.right ? after(alive) : [])
  }
  const render = (extra: Action[]) => {
    const list: Action[] = choices.map((c) => ({ label: c.label, style: 'fit', run: () => void answer(c) }))
    const right = choices.find((c) => c.right)
    if (wrongOnce && !extra.length && right) list.push({ label: '答えを見る', style: 'wide quiet', run: () => void answer(right) })
    setControls(...list, ...extra)
  }
  render([])
}

const next = (): Action => ({ label: '次へ', style: 'wide', run: () => flow.next() })

/* ---------- 場面 ---------- */

const flow = createScenes(
  [
    // 1. 入口だけで確かめている建物。新人が金庫へ
    (alive) => {
      mission.innerHTML = MISSION.one
      say('')
      fresh('building', { gate: 'id', a: 'none', b: 'none' }, 'newbie')
      const run = (reason: string) => async (live: Alive) => {
        fresh('building', { gate: 'id', a: 'none', b: 'none' }, 'newbie')
        return (await go('newbie', 'b', live)) ? reason : null
      }
      ask(
        alive,
        [
          { label: '入口', play: run('新人も社員証を持っているので、入口は通れます。入口で分かるのは、だれかまでです。') },
          { label: '金庫の扉', play: run('金庫の扉では、だれも何も確かめていません。') },
          { label: '止められない', right: true, play: run('入口で確かめたのは、だれかまでです。金庫の扉では何も見ていないので、社員証で入れた人はだれでも開けられます。') },
        ],
        () => [next()],
      )
    },
    // 2. 金庫の扉で、何を確かめるか
    (alive) => {
      mission.innerHTML = MISSION.two
      say('')
      fresh('building', { gate: 'id', a: 'none', b: 'none' }, 'newbie')
      const badge = async (live: Alive) => {
        fresh('building', { gate: 'id', a: 'none', b: 'id' }, 'newbie')
        showLayout({ b: true })
        if (!(await sleep(pause(), live))) return null
        return (await go('newbie', 'b', live)) ? '社員証で分かるのは、だれかまでです。新人も社員証を持っているので開きます。' : null
      }
      const list = async (live: Alive) => {
        fresh('building', { gate: 'id', a: 'none', b: 'role' }, 'newbie')
        showLayout({ b: true })
        if (!(await sleep(pause(), live))) return null
        if (!(await go('newbie', 'b', live))) return null
        // 名簿にある人なら開けられることも見せる(正しい確認は、止めるだけではない)
        addWalker('accounting')
        if (!(await sleep(pause(), live))) return null
        if (!(await go('accounting', 'b', live))) return null
        return `名簿にない新人は止まり、経理の人は開けられます。扉で「この人が、これをしてよいか」を確かめることを${term('authz')}と言います。`
      }
      ask(
        alive,
        [
          { label: '社員証があるか', play: badge },
          { label: '経理の名簿にあるか', right: true, play: list },
        ],
        () => [next()],
      )
    },
    // 3. 入口の確認をやめたら
    (alive) => {
      mission.innerHTML = MISSION.three
      say('')
      const start = () => fresh('building', { gate: 'none', a: 'none', b: 'role' }, 'outsider')
      start()
      const run = (reason: string) => async (live: Alive) => {
        start()
        return (await go('outsider', 'b', live, 'accounting')) ? reason : null
      }
      const restore = async () => {
        say('')
        lock(true)
        start()
        layout = { ...layout, gate: 'id' }
        showLayout({ gate: true })
        if (!(await sleep(pause(), alive))) return
        if (!(await go('outsider', 'b', alive, 'accounting'))) return
        say(`社員証のない外の人は、入口で止まります。だれかが分かってはじめて、名簿で${term('authz')}ができます。`)
        setControls(next())
      }
      ask(
        alive,
        [
          { label: '開く', right: true, play: run('名簿に「経理」があっても、本当に経理の人かはだれも確かめていません。だれか分からないままでは、してよいかも決められません。') },
          { label: '開かない', play: run('金庫の扉は、名乗った名前で名簿を見るしかありません。名簿にある「経理」を名乗れば開きます。') },
        ],
        () => [{ label: '入口の確認を戻す', style: 'wide', run: () => void restore() }],
      )
    },
    // 4. 同じ形の、社内のアプリ
    (alive) => {
      mission.innerHTML = MISSION.four
      say('')
      fresh('app', { gate: 'id', a: 'none', b: 'none' }, 'newbie')
      const atLogin = async (live: Alive) => {
        fresh('app', { gate: 'idAndRole', a: 'none', b: 'none' }, 'newbie')
        showLayout({ gate: true })
        if (!(await sleep(pause(), live))) return null
        return (await go('newbie', 'a', live)) ? '新人はログインで止まり、自分の経費も見られなくなりました。してよいことは、機能ごとに違います。' : null
      }
      const beforePay = async (live: Alive) => {
        fresh('app', { gate: 'id', a: 'none', b: 'role' }, 'newbie')
        showLayout({ b: true })
        if (!(await sleep(pause(), live))) return null
        if (!(await go('newbie', 'a', live))) return null
        if (!(await sleep(pause(), live))) return null
        // 2回目の頼み。もう一度スマホから送る
        const me = walkers.get('newbie')!
        me.el.classList.add('gone')
        if (!(await sleep(calm ? 0 : 250, live))) return null
        me.el.style.transition = 'none'
        place(me.el, 'outside')
        me.at = 'outside'
        void me.el.offsetWidth
        me.el.style.transition = ''
        clearMarks()
        if (!(await go('newbie', 'b', live))) return null
        return '新人は自分の経費を見られて、全員の給与は断られます。ログインで分かるのはだれかまでで、してよいかは機能ごとに確かめます。'
      }
      ask(
        alive,
        [
          { label: 'ログインのとき', play: atLogin },
          { label: '給与を返す前', right: true, play: beforePay },
        ],
        () => [next()],
      )
    },
    // 5. まとめ
    () => {
      mission.innerHTML = MISSION.end
      say('')
      walkers.forEach(({ el }) => el.remove())
      walkers.clear()
      plan.hidden = true
      ending.hidden = false
      $('#ending-text').innerHTML = `ログインのような${term('authn')}で分かるのは「だれか」までです。「その人が、これをしてよいか」の${term('authz')}は、機能ごとに${term('server')}が確かめます。だれか分からないままでは、してよいかも決められないので、両方がこの順番で要ります。`
      $('#map-gate').innerHTML = `ログイン(ID とパスワード)。ログインのあとは、${term('session')}でだれかを確かめる`
      setControls({ label: '最初から見る', style: 'wide quiet', run: () => flow.go(0) })
    },
  ],
  {
    onEnter: () => {
      closeTerms()
      // 前の場面で理由の文まで送っていても、新しい場面は何をするかの文から見せる(W01)
      scrollTo({ top: 0 })
    },
  },
)
flow.go(0)
