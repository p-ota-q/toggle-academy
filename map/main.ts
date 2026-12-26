import data from 'virtual:lesson-map'
import { $, calm, el } from '../shared/dom.ts'
import { addSettingsMenu } from '../shared/settings.ts'
import { readSlugs, setRead } from '../shared/read.ts'
import { ease, flight, type View } from './camera.ts'
import { COLOR, createPainter, READABLE, type Mark, type Thread } from './draw.ts'
import { layout, TILE_H, TILE_W, type Rect } from './layout.ts'
import { createLinks } from './links.ts'
import { createSearch, excerpt } from './search.ts'
import { createTerms } from './terms.ts'
import type { Details } from './types.ts'

const { places, lessons, routes, terms } = data
const world = layout(places, lessons)
const placeOf = new Map(places.map((p) => [p.key, p]))
const regionOf = new Map(world.regions.map((r) => [r.key, r]))
const bySlug = new Map(lessons.map((l, i) => [l.slug, i]))
const { after, near } = createLinks(lessons)
const index = createTerms(terms, lessons)

const canvas = $<HTMLCanvasElement>('#canvas')
const panel = $('.panel')
const info = $('#info')
const cards = $('#cards')
const hand = $('#hand')
const input = $<HTMLInputElement>('#search')
const out = $<HTMLButtonElement>('#out')
const toList = $<HTMLAnchorElement>('#list')
const painter = createPainter(canvas, world, lessons)
const search = createSearch(data, index)

let read = new Set<number>()
const loadRead = () => {
  read = new Set([...readSlugs()].flatMap((slug) => bySlug.get(slug) ?? []))
}

/* 詳しい文は、要るときに読み込む */
let details: Details[] | undefined
let loading: Promise<Details[]> | undefined
const loadDetails = () =>
  (loading ??= import('virtual:lesson-details').then((m) => {
    details = m.default
    search.use(details)
    return details
  }))

/* ---- カメラ ---- */
let width = 0
let height = 0
let head = 0
let foot = 0
/** 広い画面では、下の欄が左に寄る。その幅 */
let side = 0
let view: View = { x: world.w / 2, y: world.h / 2, k: 0.1 }
let moving: { fly: ReturnType<typeof flight>; start: number } | undefined
let glide: { vx: number; vy: number } | undefined
let mark: Mark | undefined
const seen = () => ({ w: width - side, h: Math.max(120, height - head - foot) })
const center = () => ({ cx: side + (width - side) / 2, cy: head + seen().h / 2 })
const wholeK = () => Math.min(seen().w / world.w, seen().h / world.h)
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
function tidy(v: View): View {
  const k = clamp(v.k, wholeK() * 0.95, 5)
  const halfW = seen().w / 2 / k
  const halfH = seen().h / 2 / k
  const hold = (p: number, half: number, size: number) => (half * 2 >= size ? size / 2 : clamp(p, half * 0.6, size - half * 0.6))
  return { k, x: hold(v.x, halfW, world.w), y: hold(v.y, halfH, world.h) }
}
const whole = (): View => ({ x: world.w / 2, y: world.h / 2, k: wholeK() })
/** r が見える所。小さくなりすぎるときは、左上から見せる */
function fit(r: Rect, least = 0, most = 5, pad = 14): View {
  const { w, h } = seen()
  const k = clamp(Math.min((w - pad * 2) / r.w, (h - pad * 2) / r.h), least, most)
  const x = r.w * k > w - pad * 2 ? r.x + (w / 2 - pad) / k : r.x + r.w / 2
  const y = r.h * k > h - pad * 2 ? r.y + (h / 2 - pad * 2) / k : r.y + r.h / 2
  return { x, y, k }
}
const middle = (i: number) => ({ x: world.tiles[i].x + TILE_W / 2, y: world.tiles[i].y + TILE_H / 2 })
function boundsOf(list: number[]): Rect {
  const xs = list.map((i) => world.tiles[i].x)
  const ys = list.map((i) => world.tiles[i].y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x + TILE_W, h: Math.max(...ys) - y + TILE_H }
}
function flyTo(to: View) {
  glide = undefined
  const goal = tidy(to)
  if (calm) {
    view = goal
    moving = undefined
  } else moving = { fly: flight(view, goal, Math.max(width, seen().h)), start: performance.now() }
  redraw()
}

/* ---- 描く。動いている間だけ描き直し、止まったら何もしない ---- */
let waiting = false
const redraw = () => {
  if (waiting) return
  waiting = true
  requestAnimationFrame(frame)
}
let last = 0
let trip: { start: number } | undefined
let holding: { index: number; start: number; cards: { el: HTMLElement; index: number; color: string }[]; spots?: DOMRect[] } | undefined

/** 頼みごとの1往復。人から、画面、道、門、サーバー、データへ行って、返ってくる */
function tripAt(t: number) {
  const p = world.trip
  const there = (t < 0.5 ? t * 2 : 2 - t * 2) * (p.length - 1)
  const i = Math.min(p.length - 2, Math.floor(there))
  const part = ease(there - i)
  return { x: p[i].x + (p[i + 1].x - p[i].x) * part, y: p[i].y + (p[i + 1].y - p[i].y) * part }
}

function frame(now: number) {
  waiting = false
  const dt = Math.min(50, now - last)
  last = now
  if (moving) {
    const t = (now - moving.start) / moving.fly.ms
    view = moving.fly.at(ease(clamp(t, 0, 1)))
    if (t >= 1) moving = undefined
    redraw()
  } else if (glide) {
    view = tidy({ ...view, x: view.x - (glide.vx * dt) / view.k, y: view.y - (glide.vy * dt) / view.k })
    const slow = Math.exp(-dt / 260)
    glide = Math.hypot(glide.vx, glide.vy) * slow < 0.02 ? undefined : { vx: glide.vx * slow, vy: glide.vy * slow }
    redraw()
  }
  const { cx, cy } = center()
  let dot: { x: number; y: number } | undefined
  if (trip) {
    const t = (now - trip.start) / 4400
    if (t < 1) {
      if (t > 0) dot = tripAt(t)
      redraw()
    } else trip = undefined
  }
  painter.paint({ view, width, height, cx, cy, dpr: Math.min(2, devicePixelRatio || 1), read, mark, threads: holding && threadsAt(now, cx, cy), trip: dot })
  putNames(cx, cy)
}

/* ---- 場所の名前。Canvas の上に置く、本物のボタン ---- */
const names = world.regions.map((r) => {
  const place = placeOf.get(r.key)!
  const button = document.createElement('button')
  button.type = 'button'
  button.innerHTML = `<b></b><small></small>`
  $('b', button).textContent = place.name
  button.onclick = () => go({ place: r.key })
  $('#places').append(button)
  return { r, button, small: $('small', button), total: lessons.filter((l) => l.place === r.key).length }
})
let namesShown = true
function putNames(cx: number, cy: number) {
  // 全体が見えているときは、場所をタップすれば近づけるので、拡大のボタンは絵の邪魔をしないよう隠す
  $('.zoom').hidden = Boolean(holding) || view.k < wholeK() * 1.08
  const show = view.k < 0.5 && !holding
  if (show !== namesShown) $('#places').hidden = !(namesShown = show)
  if (!show) return
  for (const { r, button } of names) {
    button.style.maxWidth = `${Math.max(80, r.w * view.k + 10)}px`
    button.style.transform = `translate(${((r.x + r.w / 2 - view.x) * view.k + cx).toFixed(1)}px, ${((r.y + r.h - view.y) * view.k + cy).toFixed(1)}px) translate(-50%, -62%)`
  }
}
function countNames() {
  for (const { r, button, small, total } of names) {
    const mine = lessons.flatMap((l, i) => (l.place === r.key ? [i] : []))
    const lit = mark ? mine.filter((i) => mark!.lit.has(i)).length : 0
    const done = mine.filter((i) => read.has(i)).length
    small.textContent = mark ? (lit ? `${lit}本` : '') : done ? `${done}/${total}` : ''
    button.classList.toggle('none', Boolean(mark) && !lit)
    button.classList.toggle('some', lit > 0)
  }
}

/* ---- 今どこを見ているか。URL に入れるので、戻るボタンでも戻れる ---- */
interface State { place?: string; lesson?: string; term?: string; route?: number; q?: string; set?: 'ready' | 'next' | 'read' }
const encode = (s: State) => {
  const [key, value] = Object.entries(s)[0] ?? []
  return key ? `#${key}=${encodeURIComponent(String(value))}` : '#'
}
function decode(): State {
  const [, key, value] = location.hash.match(/^#(\w+)=(.*)$/) ?? []
  let text = ''
  try {
    text = decodeURIComponent(value ?? '')
  } catch {
    return {}
  }
  if (key === 'place' && placeOf.has(text)) return { place: text }
  if (key === 'lesson' && bySlug.has(text)) return { lesson: text }
  if (key === 'term' && index.named(text).length) return { term: text }
  if (key === 'route' && routes[Number(text)]) return { route: Number(text) }
  if (key === 'q' && text) return { q: text }
  if (key === 'set' && (text === 'ready' || text === 'next' || text === 'read')) return { set: text }
  return {}
}
/** 地図の中で進んだ回数。0 なら、戻る先は地図の全体 */
let depth = 0
function go(s: State) {
  if (encode(s) === (location.hash || '#')) return show(s)
  depth += 1
  history.pushState(depth, '', encode(s))
  show(s)
}
addEventListener('popstate', () => {
  depth = typeof history.state === 'number' ? history.state : 0
  show(decode())
})
out.onclick = () => {
  if (depth > 0) history.back()
  else {
    history.replaceState(0, '', '#')
    show({})
  }
}

const say = (text: string) => ($('#live').textContent = text)
const homeName = (i: number) => {
  const p = placeOf.get(lessons[i].place)!
  return `${p.name} › ${p.groups[lessons[i].group]}`
}
const stateName = (i: number) => (read.has(i) ? '読んだ' : lessons[i].ready ? '開ける' : '準備中')

function measure() {
  width = innerWidth
  height = innerHeight
  head = $('header').offsetHeight
  const wide = width >= 800
  side = wide ? panel.offsetWidth + 16 : 0
  foot = wide ? 0 : panel.offsetHeight
  document.documentElement.style.setProperty('--foot', `${foot}px`)
  document.documentElement.style.setProperty('--side', `${side}px`)
}

let state: State = {}
function show(s: State) {
  state = s
  drop()
  loadRead()
  trip = undefined
  mark = undefined
  info.replaceChildren()
  cards.hidden = true
  cards.replaceChildren()
  out.hidden = !Object.keys(s).length
  toList.href = `../list/index.html${s.set ? `#by=lessons${s.set === 'next' ? '' : `&done=${s.set}`}` : s.place ? `${encode(s)}&by=lessons` : encode(s)}`
  if (s.q !== input.value && document.activeElement !== input) input.value = s.q ?? ''
  if (s.lesson !== undefined) showLesson(bySlug.get(s.lesson)!)
  else if (s.place !== undefined) showPlace(s.place)
  else if (s.term !== undefined) showTerm(s.term)
  else if (s.route !== undefined) showSet(routes[s.route].name, routes[s.route].about, routes[s.route].steps, true)
  else if (s.set !== undefined) showSet(...namedSet(s.set))
  else if (s.q) showSearch(s.q)
  else showWorld()
  countNames()
  redraw()
}

/* ---- 全体 ---- */
/** 読んだものの、次に見るとよいもの */
const nextOnes = () => [...new Set([...read].flatMap((i) => after[i]))].filter((i) => !read.has(i)).sort((a, b) => Number(lessons[b].ready) - Number(lessons[a].ready) || lessons[a].priority - lessons[b].priority)
function namedSet(name: 'ready' | 'next' | 'read'): [string, string, number[]] {
  if (name === 'ready') return ['今、開けるもの', '', lessons.flatMap((l, i) => (l.ready ? [i] : []))]
  if (name === 'read') return ['読んだもの', 'この端末の中だけに記録しています。', [...read]]
  return ['読んだものの、次', '', nextOnes()]
}
function chip(label: string, to: State, dot = '') {
  const b = el('button', 'chip', label)
  b.type = 'button'
  if (dot) b.prepend(Object.assign(el('i'), { style: `background:${dot}` }))
  b.onclick = () => go(to)
  return b
}
function showWorld() {
  $('#here').textContent = `${lessons.length}本`
  info.append(el('p', 'lead', '上ほど人に近く、下ほど機械に近い、アプリの世界の断面図です。気になる場所へ、近づいてください。'))
  const row = el('div', 'chips')
  row.append(chip(`開ける ${lessons.filter((l) => l.ready).length}本`, { set: 'ready' }, COLOR.ready))
  if (read.size) row.append(chip(`読んだ ${read.size}本`, { set: 'read' }, COLOR.read))
  if (nextOnes().length) row.append(chip('その次は', { set: 'next' }))
  routes.forEach((r, i) => row.append(chip(r.name, { route: i })))
  info.append(row)
  measure()
  flyTo(whole())
}

/* ---- 札の並び。横にすべらせると、地図がその場所へ動く ---- */
let shown: number[] = []
let at = -1
/** 地図の側から札を動かしたときに、地図がもう一度動かないようにする */
let quiet = 0
const MOST = 100
function fillCards(list: number[], note: (i: number, n: number) => string) {
  shown = list.slice(0, MOST)
  at = -1
  cards.hidden = !shown.length
  cards.replaceChildren(...shown.map((i, n) => {
    const li = el('li')
    const b = el('button', `card${lessons[i].ready ? ' ready' : ''}${read.has(i) ? ' read' : ''}`)
    b.type = 'button'
    b.append(el('small', '', note(i, n)), el('b', '', lessons[i].title), el('em', '', stateName(i)))
    b.onclick = () => go({ lesson: lessons[i].slug })
    li.append(b)
    return li
  }))
  cards.scrollLeft = 0
}
const nearestCard = () => {
  const box = cards.getBoundingClientRect()
  const mid = box.left + box.width / 2
  // 端まで来たら、端の札
  if (cards.scrollLeft < 8) return 0
  if (cards.scrollLeft > cards.scrollWidth - cards.clientWidth - 8) return shown.length - 1
  let best = 0
  let gap = Infinity
  ;[...cards.children].forEach((c, n) => {
    const r = c.getBoundingClientRect()
    const d = Math.abs(r.left + r.width / 2 - mid)
    if (d < gap) (gap = d), (best = n)
  })
  return best
}
let settle = 0
cards.addEventListener('scroll', () => {
  clearTimeout(settle)
  settle = window.setTimeout(() => {
    if (performance.now() < quiet || cards.hidden) return
    const n = nearestCard()
    if (n !== at) look(n)
  }, 110)
}, { passive: true })
/** n 枚目の札の場所を、地図で見る */
function look(n: number) {
  at = n
  const i = shown[n]
  if (i === undefined) return
  if (mark) mark.focus = i
  else mark = undefined
  $('#here').textContent = homeName(i)
  const m = middle(i)
  flyTo({ ...m, k: mark ? Math.max(1, Math.min(view.k, 2.6)) : Math.max(view.k, 1) })
}
function bringCard(i: number) {
  const n = shown.indexOf(i)
  if (n < 0) return
  quiet = performance.now() + 700
  at = n
  const c = cards.children[n] as HTMLElement
  cards.scrollTo({ left: c.offsetLeft - (cards.clientWidth - c.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' })
}

function showPlace(key: string) {
  const place = placeOf.get(key)!
  const mine = world.groups.filter((g) => g.place === key).flatMap((g) => tilesIn(key, g.index))
  $('#here').textContent = `${place.name} ${mine.length}本`
  info.append(el('p', 'lead', place.about))
  fillCards(mine, (i) => place.groups[lessons[i].group])
  measure()
  flyTo(fit(regionOf.get(key)!, 0.62, 1.4))
}
/** 見出し語のレッスンを、読む順に線でつなぐ */
function showTerm(name: string) {
  const [t] = index.named(name)
  // 多すぎると、線が絡んで順番が読めないので、光らせるだけにする
  const { steps } = index.path(t)
  showSet(terms[t].name, '', steps, steps.length <= 40)
}
/** 見出し語のボタン。押すと、そのことばのレッスンが地図に光る */
function wordsOf(list: number[]) {
  const p = el('p', 'words', '分かることば: ')
  for (const t of list) {
    const b = el('button', '', terms[t].name)
    b.type = 'button'
    b.onclick = () => go({ term: terms[t].name })
    p.append(b)
  }
  return p
}
const tilesIn = (key: string, group: number) =>
  lessons.flatMap((l, i) => (l.place === key && l.group === group ? [i] : [])).sort((a, b) => world.tiles[a].y - world.tiles[b].y || world.tiles[a].x - world.tiles[b].x)

function showSet(name: string, about: string, list: number[], ordered = false) {
  $('#here').textContent = `${list.length}本`
  const p = el('p', 'lead')
  p.append(el('b', '', name), about ? ` ${about}` : '')
  if (!list.length) p.append(' まだありません。')
  info.append(p)
  mark = { lit: new Set(list), line: ordered ? list : undefined }
  fillCards(list, (i, n) => (ordered ? `${n + 1}. ` : '') + placeOf.get(lessons[i].place)!.name)
  measure()
  flyTo(list.length ? fit(boundsOf(list), 0, 1.2, 40) : whole())
}

/* ---- 探す ---- */
function showSearch(q: string) {
  if (!details) void loadDetails().then(() => state.q === q && show({ q })).catch(() => {}) // 詳しい文が届いたら、もう一度探す
  const hits = search.find(q)
  const list = hits.map((h) => h.index)
  $('#here').textContent = `${list.length}本`
  mark = { lit: new Set(list) }
  const named = search.terms(q, 6)
  if (named.length) {
    const row = el('div', 'chips')
    row.append(...named.map((n) => chip(terms[n.index].name, { term: terms[n.index].name })))
    info.append(row)
  }
  if (!list.length) {
    info.append(el('p', 'lead', details ? '見つかりませんでした。短い言葉や、起きた困りごとで試してください。' : '探しています…'))
  }
  fillCards(list, (i) => (details && excerpt(details[i].why, q, lessons[i], terms)) || placeOf.get(lessons[i].place)!.name)
  measure()
  flyTo(whole())
  say(`${list.length}本見つかりました`)
}
let typing = 0
input.addEventListener('focus', () => void loadDetails().then(() => setTimeout(() => search.warm(), 60)).catch(() => {}))
input.addEventListener('input', () => {
  clearTimeout(typing)
  typing = window.setTimeout(() => {
    const q = input.value.trim()
    if (!q) {
      if (state.q) {
        history.replaceState(history.state, '', '#')
        show({})
      }
    } else if (state.q) {
      history.replaceState(history.state, '', encode({ q }))
      show({ q })
    } else go({ q })
  }, 160)
})
$('#form').addEventListener('submit', (e) => {
  e.preventDefault()
  input.blur() // キーボードを閉じて、地図を見せる
})

/* ---- 手に取る。つながるレッスンが、離れた場所から糸を引いて集まる ---- */
const WAY = { before: '#7fd4ff', after: '#ffd400', near: '#ffffff' }
function showLesson(index: number) {
  const l = lessons[index]
  $('#here').textContent = homeName(index)
  const title = el('h2', 'visually-hidden', l.title)
  title.tabIndex = -1
  const can = el('p', 'can', details?.[index].can ?? '')
  if (!details) void loadDetails().then((d) => {
    if (state.lesson !== l.slug) return
    can.textContent = d[index].can
    measure()
    redraw()
  }).catch(() => {})
  const row = el('div', 'actions')
  if (l.ready) {
    const open = el('a', 'open', '開く')
    open.href = `../lessons/${l.slug}/index.html`
    const done = el('button', 'done', read.has(index) ? '✓ 読んだ' : '読んだことにする')
    done.type = 'button'
    done.setAttribute('aria-pressed', String(read.has(index)))
    done.onclick = () => {
      setRead(l.slug, !read.has(index))
      loadRead()
      done.textContent = read.has(index) ? '✓ 読んだ' : '読んだことにする'
      done.setAttribute('aria-pressed', String(read.has(index)))
      redraw()
    }
    row.append(open, done)
    if (l.reading) {
      const text = el('a', 'done', '文章で読む')
      text.href = `../reading/${l.slug}/index.html`
      row.append(text)
    }
  } else row.append(el('p', 'soon', '準備中です'))
  const spot = el('button', 'done', '地図で場所を見る')
  spot.type = 'button'
  spot.onclick = () => {
    go({ place: l.place })
    flyTo({ ...middle(index), k: 2.6 })
    bringCard(index)
  }
  row.append(spot)
  info.append(title, ...(l.terms[0].length ? [wordsOf(l.terms[0])] : []), can, row)
  title.focus({ preventScroll: true })

  hand.replaceChildren()
  hand.hidden = false
  const gathered: { el: HTMLElement; index: number; color: string }[] = []
  const shelf = (label: string, list: number[], color: string, name: string) => {
    if (!list.length) return
    const ul = el('ul', name)
    for (const i of list) {
      const li = el('li')
      const b = el('button', `${lessons[i].ready ? 'ready' : ''}${read.has(i) ? ' read' : ''}`)
      b.type = 'button'
      b.append(el('small', '', placeOf.get(lessons[i].place)!.name), el('b', '', lessons[i].title))
      b.onclick = () => go({ lesson: lessons[i].slug })
      li.append(b)
      ul.append(li)
      gathered.push({ el: li, index: i, color })
    }
    ul.addEventListener('scroll', regather, { passive: true })
    ul.setAttribute('aria-label', label)
    const box = el('div', 'shelf')
    box.style.setProperty('--way', color)
    box.append(el('p', '', label + (list.length > 3 ? `(${list.length})` : '')), ul)
    hand.append(box)
  }
  shelf('先に見ると分かりやすい', l.before, WAY.before, 'before')
  const me = el('div', 'me')
  me.setAttribute('aria-hidden', 'true')
  me.append(el('b', '', l.title))
  hand.append(me)
  shelf('この次に', after[index], WAY.after, 'after')
  shelf('題材が近い', [...near[index]], WAY.near, 'near')
  measure()
  holding = { index, start: performance.now(), cards: gathered }
  hand.classList.toggle('flying', !calm)
  flyTo(whole()) // 集まる札の元の場所が、全部見えるように引く
}
function drop() {
  holding = undefined
  hand.hidden = true
  hand.replaceChildren()
}
/** 札の位置が変わったら、測り直して糸を引き直す */
function regather() {
  if (holding) holding.spots = undefined
  redraw()
}
hand.addEventListener('scroll', regather, { passive: true })
/** 集まってくる途中の札の位置と、元の場所へ伸びる糸 */
function threadsAt(now: number, cx: number, cy: number): Thread[] {
  if (!holding) return []
  const t = calm ? 1 : clamp((now - holding.start) / 750, 0, 1)
  const list: Thread[] = []
  if (!holding.spots) {
    // 毎コマ測ると重いので、集まったあとの位置は1回だけ測る。測る前に、動かした分を戻す
    for (const c of holding.cards) c.el.style.transform = ''
    holding.spots = holding.cards.map((c) => c.el.getBoundingClientRect())
  }
  const { spots } = holding
  holding.cards.forEach((c, n) => {
    const b = spots[n]
    let x = b.left + b.width / 2
    const y = b.top + b.height / 2
    const p = ease(clamp(t * 1.35 - Math.min(n, 6) * 0.05, 0, 1))
    const m = middle(c.index)
    const home = { x: (m.x - view.x) * view.k + cx, y: (m.y - view.y) * view.k + cy }
    if (t < 1) c.el.style.transform = `translate(${(home.x - x) * (1 - p)}px, ${(home.y - y) * (1 - p)}px) scale(${0.12 + 0.88 * p})`
    // 横にすべらせて見えていない札の糸は、描かない
    if (x < side || x > width) return
    x = home.x + (x - home.x) * p
    list.push({ from: { x, y: home.y + (y - home.y) * p }, to: c.index, color: c.color })
  })
  if (t < 1) redraw()
  else if (hand.classList.contains('flying')) {
    hand.classList.remove('flying')
    for (const c of holding.cards) c.el.style.transform = ''
  }
  return list
}

/* ---- 指とマウスとキー ---- */
const fingers = new Map<number, { x: number; y: number }>()
let pinch: { d: number; k: number } | undefined
let moved = 0
let track: { x: number; y: number; t: number }[] = []
const zoomAt = (px: number, py: number, k: number, by = { x: 0, y: 0 }) => {
  const { cx, cy } = center()
  const wx = view.x + (px - by.x - cx) / view.k
  const wy = view.y + (py - by.y - cy) / view.k
  const next = clamp(k, wholeK() * 0.95, 5)
  view = tidy({ k: next, x: wx - (px - cx) / next, y: wy - (py - cy) / next })
  redraw()
}
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (fingers.size === 1) {
    moved = glide ? 99 : 0 // すべっている地図を止めるだけのタップは、選んだことにしない
    track = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }]
  } else moved = 99
  moving = glide = trip = pinch = undefined
  redraw()
})
canvas.addEventListener('pointermove', (e) => {
  const old = fingers.get(e.pointerId)
  if (!old) return
  const now = { x: e.clientX, y: e.clientY }
  if (fingers.size === 1) {
    moved += Math.hypot(now.x - old.x, now.y - old.y)
    if (moved > 8) {
      view = tidy({ ...view, x: view.x - (now.x - old.x) / view.k, y: view.y - (now.y - old.y) / view.k })
      redraw()
    }
    track.push({ ...now, t: e.timeStamp })
    while (track.length > 2 && e.timeStamp - track[0].t > 90) track.shift()
    fingers.set(e.pointerId, now)
    return
  }
  const before = [...fingers.values()]
  fingers.set(e.pointerId, now)
  const [a, b] = [...fingers.values()]
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const was = { x: (before[0].x + before[1].x) / 2, y: (before[0].y + before[1].y) / 2 }
  const d = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y))
  pinch ??= { d: Math.max(20, Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y)), k: view.k }
  zoomAt(mid.x, mid.y, (pinch.k * d) / pinch.d, { x: mid.x - was.x, y: mid.y - was.y })
})
const lift = (e: PointerEvent) => {
  if (!fingers.delete(e.pointerId)) return
  pinch = undefined
  if (fingers.size) return
  if (e.type === 'pointerup' && moved <= 8) return tap(e.clientX, e.clientY)
  const [a, z] = [track[0], track[track.length - 1]]
  if (moved < 99 || !a || z.t - a.t < 10 || e.timeStamp - z.t > 60 || calm) return
  glide = { vx: (z.x - a.x) / (z.t - a.t), vy: (z.y - a.y) / (z.t - a.t) }
  redraw()
}
canvas.addEventListener('pointerup', lift)
canvas.addEventListener('pointercancel', lift)
canvas.addEventListener('wheel', (e) => {
  e.preventDefault()
  moving = glide = trip = undefined
  zoomAt(e.clientX, e.clientY, view.k * Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.012 : 0.0022)))
}, { passive: false })

function tap(px: number, py: number) {
  input.blur()
  const { cx, cy } = center()
  const x = view.x + (px - cx) / view.k
  const y = view.y + (py - cy) / view.k
  if (holding) return out.click()
  const gapTo = (i: number) => {
    const t = world.tiles[i]
    return Math.hypot(Math.max(t.x - x, 0, x - t.x - TILE_W), Math.max(t.y - y, 0, y - t.y - TILE_H)) * view.k
  }
  const closest = (list: Iterable<number>, reach: number) => {
    let best = -1
    for (const i of list) {
      const d = gapTo(i)
      if (d < reach) (reach = d), (best = i)
    }
    return best
  }
  if (mark) {
    const i = closest(mark.lit, 20)
    if (i >= 0) {
      if (mark.focus === i || view.k > READABLE) return go({ lesson: lessons[i].slug })
      mark.focus = i
      $('#here').textContent = homeName(i)
      bringCard(i)
      return flyTo({ ...middle(i), k: Math.max(1, view.k) })
    }
  }
  if (view.k > READABLE - 0.2) {
    const i = closest(lessons.keys(), 6)
    if (i >= 0) go({ lesson: lessons[i].slug })
    return
  }
  const region = world.regions.find((r) => x > r.x - 8 && x < r.x + r.w + 8 && y > r.y - 20 && y < r.y + r.h + 20)
  if (!region) return
  if (view.k < 0.5 || (state.place !== region.key && !mark)) return go({ place: region.key })
  // 札の題名が読めるところまで近づく
  const i = closest(lessons.flatMap((l, n) => (l.place === region.key ? [n] : [])), 200)
  if (i < 0) return
  $('#here').textContent = homeName(i)
  if (!mark) bringCard(i)
  flyTo({ ...middle(i), k: 2.6 })
}
const step = (by: number) => flyTo({ ...view, k: view.k * by })
$('#in').onclick = () => step(1.8)
$('#less').onclick = () => step(1 / 1.8)
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !out.hidden) return out.click()
  if (document.activeElement !== canvas) return
  const far = 90 / view.k
  const keys: Record<string, () => void> = {
    ArrowLeft: () => flyTo({ ...view, x: view.x - far }), ArrowRight: () => flyTo({ ...view, x: view.x + far }),
    ArrowUp: () => flyTo({ ...view, y: view.y - far }), ArrowDown: () => flyTo({ ...view, y: view.y + far }),
    '+': () => step(1.5), ';': () => step(1.5), '-': () => step(1 / 1.5), Enter: () => tap(center().cx, center().cy),
  }
  if (!keys[e.key]) return
  e.preventDefault()
  keys[e.key]()
})

new ResizeObserver(() => {
  const was = { width, height, foot }
  measure()
  if (was.width !== width || was.height !== height) {
    // 全体を見ているときは、向きが変わっても全体のまま
    view = Object.keys(state).length ? tidy(view) : whole()
    moving = undefined
  }
  regather()
}).observe(document.body)
new ResizeObserver(() => {
  measure()
  regather()
}).observe(panel)
// レッスンを読んで戻ってきたとき、「読んだ」を映す
addEventListener('pageshow', (e) => e.persisted && show(state))

measure()
view = whole()
history.replaceState(depth, '', location.hash || '#')
show(decode())
if (!Object.keys(state).length && !calm) trip = { start: performance.now() + 700 }

// 設定(動きを減らす)は、見出しの右の「⋯」から開く
addSettingsMenu($('header'))
