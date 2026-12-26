import data from 'virtual:lesson-map'
import { createLinks } from '../map/links.ts'
import { createSearch, excerpt, nameIn } from '../map/search.ts'
import { createTerms, keyOf } from '../map/terms.ts'
import type { Details } from '../map/types.ts'
import { $, calm, el } from '../shared/dom.ts'
import { addSettingsMenu } from '../shared/settings.ts'
import { readSlugs, setRead } from '../shared/read.ts'
import { decode, encode, headOf, HEADS, type State } from './state.ts'

const { places, lessons, routes, terms } = data
const index = createTerms(terms, lessons)
const search = createSearch(data, index)
const { after, near } = createLinks(lessons)
const placeOf = new Map(places.map((p) => [p.key, p]))
const bySlug = new Map(lessons.map((l, i) => [l.slug, i]))
const compare = new Intl.Collator('ja').compare
/** 索引の並び */
const sorted = terms.map((_, t) => t).sort((a, b) => compare(terms[a].kana, terms[b].kana))

const main = $('#main')
const panel = $('.panel')
const rail = $('#rail')
const actions = $('#actions')
const input = $<HTMLInputElement>('#search')
const out = $<HTMLButtonElement>('#out')
const toMap = $<HTMLAnchorElement>('#map')
const picks = { place: $<HTMLSelectElement>('#place'), level: $<HTMLSelectElement>('#level'), done: $<HTMLSelectElement>('#done') }
picks.place.append(new Option('分野', ''), ...places.map((p) => new Option(p.name, p.key)))

let state: State = {}
let read = new Set<string>()

/* 詳しい文は、要るときに読み込む */
let details: Details[] | undefined
let loading: Promise<Details[]> | undefined
const loadDetails = () =>
  (loading ??= import('virtual:lesson-details').then((m) => {
    details = m.default
    search.use(details)
    return details
  }))

/* ---- 進む、戻る。戻ったときに、さっき押した所が見えるようにする ---- */
interface Trail { depth: number; key?: string; y?: number }
const trail = (): Trail => (typeof history.state?.depth === 'number' ? history.state : { depth: 0 })
history.scrollRestoration = 'manual'
const leave = (key?: string) => history.replaceState({ ...trail(), key, y: scrollY }, '')
function go(s: State, key?: string) {
  leave(key)
  history.pushState({ depth: trail().depth + 1 }, '', encode(s))
  show(s)
  scrollTo(0, 0)
  main.focus({ preventScroll: true })
}
/** 絞り込みのように、同じ所にいるまま変えるとき */
function change(s: State) {
  history.replaceState({ depth: trail().depth }, '', encode(s))
  show(s)
  scrollTo(0, 0)
}
function restore() {
  show(decode(location.hash))
  const { key, y } = trail()
  const from = key && main.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)
  if (from) {
    from.scrollIntoView({ block: 'center' })
    from.focus({ preventScroll: true })
  } else scrollTo(0, y ?? 0)
}
addEventListener('popstate', restore)
out.onclick = () => (trail().depth > 0 ? history.back() : change({}))

/* ---- 部品 ---- */
const say = (text: string) => ($('#live').textContent = text)
const passes = (i: number) => {
  const l = lessons[i]
  return (!state.place || l.place === state.place) && (!state.level || l.priority === state.level)
    && (!state.done || (state.done === 'ready' ? l.ready : read.has(l.slug) === (state.done === 'read')))
}
const heading = (tag: 'h2' | 'h3', text: string, note = '') => {
  const h = el(tag, '', text)
  if (note) h.append(el('small', '', note))
  return h
}
function button(className: string, key: string, to: State) {
  const b = el('button', className)
  b.type = 'button'
  b.dataset.key = key
  b.onclick = () => go(to, key)
  return b
}
function wordButton(t: number, count = 0) {
  const b = button('word', `t${t}`, { term: terms[t].name })
  b.append(terms[t].name)
  if (count > 1) b.append(el('small', '', String(count)))
  return b
}
function words(list: number[], count?: (t: number) => number) {
  const div = el('div', 'words')
  div.append(...list.map((t) => wordButton(t, count?.(t))))
  return div
}
/** レッスンの1行。題名は文なので、何の話かが先に目に入るように、ことばを上に出す */
function row(i: number, note = '') {
  const l = lessons[i]
  const li = el('li')
  const b = button(`row${read.has(l.slug) ? ' read' : l.ready ? ' ready' : ''}`, l.slug, { lesson: l.slug })
  const names = (l.terms[0].length ? l.terms[0] : l.terms[1]).slice(0, 3).map((t) => terms[t].name).join('、')
  b.append(el('small', '', names), el('b', '', l.title))
  if (note) b.append(el('span', '', note))
  if (read.has(l.slug)) b.append(el('em', '', '読んだ'))
  else if (l.ready) b.append(el('em', '', '開ける'))
  li.append(b)
  return li
}
function rows(list: number[], ordered = false, note?: (i: number) => string) {
  const box = el(ordered ? 'ol' : 'ul', ordered ? 'rows steps' : 'rows')
  box.append(...list.map((i) => row(i, note?.(i))))
  return box
}
const nothing = (text: string) => el('p', 'nothing', text)
function fillRail(items: { label: string; to: HTMLElement }[]) {
  rail.hidden = items.length < 2
  rail.replaceChildren(...items.map(({ label, to }) => {
    const b = el('button', '', label)
    b.type = 'button'
    b.onclick = () => to.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
    return b
  }))
  rail.scrollLeft = 0
}
/** 見えていない所は、近づくまで描かない。高さの見当だけ伝えておく */
const block = (height: number) => {
  const s = el('section', 'block')
  s.style.containIntrinsicHeight = `auto ${Math.round(height)}px`
  return s
}

/* ---- 画面 ---- */
function show(s: State) {
  state = s
  read = readSlugs()
  const one = s.term ?? s.lesson ?? s.route
  main.replaceChildren()
  actions.replaceChildren()
  actions.hidden = true
  rail.hidden = true
  $('#filters').hidden = one !== undefined
  out.hidden = one === undefined && !s.q
  if (document.activeElement !== input) input.value = s.q ?? ''
  picks.place.value = s.place ?? ''
  picks.level.value = String(s.level ?? '')
  picks.done.value = s.done ?? ''
  for (const pick of Object.values(picks)) pick.classList.toggle('on', Boolean(pick.value))
  const list = one === undefined && !s.q
  $('#terms').setAttribute('aria-pressed', String(list && s.by !== 'lessons'))
  $('#lessons').setAttribute('aria-pressed', String(list && s.by === 'lessons'))
  // 地図は、1度に1つのことだけを見せる
  toMap.href = `../map/index.html${encode(s.lesson ? { lesson: s.lesson } : s.term ? { term: s.term } : s.route !== undefined ? { route: s.route } : s.q ? { q: s.q } : { place: s.place })}`
  if (s.lesson !== undefined) showLesson(bySlug.get(s.lesson))
  else if (s.term !== undefined) showTerm(s.term)
  else if (s.route !== undefined) showRoute(s.route)
  else if (s.q) showSearch(s.q)
  else if (s.by === 'lessons') showLessons()
  else showTerms()
}

/** ことばの索引 */
function showTerms() {
  const count = (t: number) => (index.all(t).filter(passes)).length
  const counts = new Map(sorted.map((t) => [t, count(t)]))
  const list = sorted.filter((t) => counts.get(t))
  const size = (t: number) => counts.get(t)!
  $('#here').textContent = `${list.length}語`
  if (!list.length) return main.append(nothing('合うものがありません。絞り込みを外してください。'))
  const often = [...list].sort((a, b) => size(b) - size(a)).slice(0, 16)
  if (list.length > 60) main.append(heading('h2', 'レッスンが多いことば'), words(often, size))
  const heads = HEADS.flatMap((head) => {
    const mine = list.filter((t) => headOf(terms[t].kana) === head)
    if (!mine.length) return []
    const box = block(mine.length * 21 + 60)
    box.append(heading('h2', head), words(mine, size))
    main.append(box)
    return [{ label: head, to: box }]
  })
  fillRail(heads)
}

/** 全部のレッスン */
function showLessons() {
  const all = lessons.map((_, i) => i).filter(passes)
  $('#here').textContent = `${all.length}本`
  if (!state.place && !state.level && !state.done) {
    const more = el('details')
    const ways = el('div', 'ways')
    ways.append(...routes.map((r, n) => {
      const b = button('way', `r${n}`, { route: n })
      b.append(el('b', '', r.name), el('small', '', r.about))
      return b
    }))
    more.append(el('summary', '', `おすすめの進み方(${routes.length})`), ways)
    more.open = trail().key?.startsWith('r') ?? false
    main.append(more)
  }
  if (!all.length) return main.append(nothing('合うものがありません。絞り込みを外してください。'))
  const jumps: { label: string; to: HTMLElement }[] = []
  for (const p of places) {
    const mine = all.filter((i) => lessons[i].place === p.key)
    if (!mine.length) continue
    const title = heading('h2', p.name, `${mine.length}本`)
    main.append(title)
    if (!state.place) jumps.push({ label: p.name, to: title })
    p.groups.forEach((name, g) => {
      const some = mine.filter((i) => lessons[i].group === g)
      if (!some.length) return
      const box = block(some.length * 78 + 40)
      const h = heading('h3', name)
      box.append(h, rows(some))
      main.append(box)
      if (state.place) jumps.push({ label: name, to: box })
    })
  }
  fillRail(jumps)
}

/** 1つのことば。関係するレッスンを、読む順に */
function showTerm(name: string) {
  const [t] = index.named(name)
  if (t === undefined) return main.append(nothing('このことばは、索引にありません。'))
  const term = terms[t]
  const { steps, first } = index.path(t)
  $('#here').textContent = `${steps.length}本`
  main.append(heading('h2', term.name))
  const alias = term.alias.filter((a) => !a.startsWith(`${term.name}(`))
  if (alias.length) main.append(el('p', 'alias', alias.join('、')))
  if (term.kinds.length) main.append(el('p', 'kinds', `この仲間: ${term.kinds.join('、')}`))
  const others = index.near(t)
  const nearBox = others.length ? [heading('h3', '近いことば'), words(others)] : []
  // 本数が多い分野の名前では、先に近いことばから狭められるようにする
  if (steps.length > 20) main.append(...nearBox)
  if (first.length) main.append(heading('h3', '先に見ると分かりやすい'), rows(first))
  main.append(heading('h3', steps.length > 1 ? '読む順' : 'レッスン'), rows(steps, steps.length > 1))
  if (steps.length <= 20) main.append(...nearBox)
}

function showRoute(n: number) {
  const r = routes[n]
  if (!r) return main.append(nothing('この進み方は、ありません。'))
  $('#here').textContent = `${r.steps.length}本`
  main.append(heading('h2', r.name), el('p', 'kinds', r.about), rows(r.steps, true))
}

const MOST = 100
function showSearch(q: string) {
  if (!details) void loadDetails().then(() => state.q === q && show(state)).catch(() => {}) // 詳しい文が届いたら、もう一度探す
  const found = search.terms(q)
  const hits = search.find(q).map((h) => h.index).filter(passes)
  $('#here').textContent = `${hits.length}本`
  say(`ことば ${found.length}語、レッスン ${hits.length}本`)
  const key = keyOf(q)
  const asked = keyOf(nameIn(q))
  for (const { index: t, exact } of found.filter((f) => f.exact)) {
    const term = terms[t]
    const b = button('hit', `t${t}`, { term: term.name })
    const match = (list: string[]) => list.find((a) => keyOf(a) === key || keyOf(a) === asked)
    const kind = match(term.kinds)
    const alias = match([term.name]) ? undefined : match(term.alias)
    b.append(el('small', '', kind ? `${kind} は、この仲間` : alias ? `${alias} の正式な名前や、同じ意味のことば` : ''), el('b', '', term.name), el('em', '', `${index.all(t).length}本を読む順に`))
    main.append(b)
  }
  const rest = found.filter((f) => !f.exact).map((f) => f.index)
  if (rest.length) main.append(heading('h2', 'ことば'), words(rest, (t) => index.all(t).length))
  if (hits.length) {
    main.append(heading('h2', 'レッスン', hits.length > MOST ? `${hits.length}本のうち、近いものから${MOST}本` : `${hits.length}本`))
    main.append(rows(hits.slice(0, MOST), false, (i) => (details ? excerpt(details[i].why, q, lessons[i], terms) : '')))
  } else if (!rest.length) main.append(nothing(details ? '見つかりませんでした。別の言い方や、起きた困りごとで試してください。' : '探しています…'))
}

function showLesson(i: number | undefined) {
  if (i === undefined) return main.append(nothing('このレッスンは、一覧にありません。'))
  const l = lessons[i]
  const place = placeOf.get(l.place)!
  $('#here').textContent = place.name
  main.append(heading('h2', l.title))
  const can = el('p', 'can', details?.[i].can ?? '')
  if (!details) void loadDetails().then((d) => (can.textContent = d[i].can)).catch(() => {})
  const home = button('home', 'home', { by: 'lessons', place: l.place })
  home.textContent = `${place.name} › ${place.groups[l.group]}`
  main.append(can, words(l.terms.flat()), home)
  const shelf = (label: string, list: number[]) => list.length && main.append(heading('h3', label), rows(list))
  shelf('先に見ると分かりやすい', l.before)
  shelf('この次に', after[i])
  shelf('題材が近い', [...near[i]])

  actions.hidden = false
  if (!l.ready) return actions.append(el('p', 'soon', '準備中です'))
  const open = el('a', 'open', '開く')
  open.href = `../lessons/${l.slug}/index.html`
  const done = el('button', 'done')
  done.type = 'button'
  const paint = () => {
    done.textContent = read.has(l.slug) ? '✓ 読んだ' : '読んだことにする'
    done.setAttribute('aria-pressed', String(read.has(l.slug)))
  }
  done.onclick = () => {
    setRead(l.slug, !read.has(l.slug))
    read = readSlugs()
    paint()
  }
  paint()
  actions.append(open, done)
  if (l.reading) {
    const text = el('a', 'done', '文章で読む')
    text.href = `../reading/${l.slug}/index.html`
    actions.append(text)
  }
}

/* ---- 下の欄 ---- */
const filters = (): State => ({ place: state.place, level: state.level, done: state.done })
$('#terms').onclick = () => (state.term || state.lesson || state.route !== undefined || state.q ? go({}) : change({ ...filters() }))
$('#lessons').onclick = () => (state.term || state.lesson || state.route !== undefined || state.q ? go({ by: 'lessons' }) : change({ ...filters(), by: 'lessons' }))
for (const pick of Object.values(picks)) pick.onchange = () =>
  change({
    ...state,
    place: picks.place.value || undefined,
    level: (Number(picks.level.value) || undefined) as State['level'],
    done: (picks.done.value || undefined) as State['done'],
  })
toMap.addEventListener('click', () => leave())
main.addEventListener('click', (e) => (e.target as Element).closest('a') && leave())

let typing = 0
input.addEventListener('focus', () => void loadDetails().then(() => setTimeout(() => search.warm(), 60)).catch(() => {}))
input.addEventListener('input', () => {
  clearTimeout(typing)
  typing = window.setTimeout(() => {
    const q = input.value.trim()
    if (q === (state.q ?? '')) return
    if (!q) return trail().depth > 0 ? history.back() : change({})
    if (state.q) return change({ ...state, q })
    leave()
    history.pushState({ depth: trail().depth + 1 }, '', encode({ ...filters(), q }))
    show({ ...filters(), q })
    scrollTo(0, 0)
  }, 160)
})
$('#form').addEventListener('submit', (e) => {
  e.preventDefault()
  input.blur() // キーボードを閉じて、結果を見せる
})
addEventListener('keydown', (e) => e.key === 'Escape' && !out.hidden && out.click())
// 最後の行が、下の欄に隠れないようにする
new ResizeObserver(() => document.documentElement.style.setProperty('--foot', `${panel.offsetHeight}px`)).observe(panel)
// レッスンや地図から戻ってきたとき、「読んだ」を映す
addEventListener('pageshow', (e) => e.persisted && restore())
restore()

// 設定(動きを減らす)は、見出しの右の「⋯」から開く
addSettingsMenu($('header'))
