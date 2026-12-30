import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { COUNT, PRICE, features, recordedTotal, request, solved, yen, type Feature, type Place } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const stage = $('#stage')
const ending = $('#ending')
const more = $('#more')
const panel = $('#panel')

const FULL = PRICE * COUNT

/* ---- コードの札 ---- */

type AppId = 'menu' | 'total' | 'receive' | 'save'
type Id = AppId | Feature['id']
interface Code { title: string; code: string; tampered?: string; explain: string }

const CODES: Record<Id, Code> = {
  menu: { title: '画面を作る', code: 'showMenu(breads)', explain: 'パン(breads)の一覧と注文ボタンを画面に並べます。' },
  total: { title: '合計を出す', code: 'total = price * n', tampered: 'total = 1', explain: '値段(price)に数(n)をかけて合計(total)を出します。* はかけ算です。' },
  receive: { title: '注文を受ける', code: "app.post('/order')", explain: '端末から届いた注文を受け取る、サーバーの入口です。' },
  save: { title: '記録する', code: 'db.save(order)', explain: '注文を、お店のデータベース(DB)に記録します。' },
  ...Object.fromEntries(features.map((f) => [f.id, f])),
} as Record<Id, Code>

/* ---- 絵の状態。場面に入るたびに、一から作り直す ---- */

type Screen =
  | { kind: 'blank' }
  | { kind: 'order'; total: number | null; done?: boolean }
  | { kind: 'menu'; sort: 'new' | 'price'; color: 'orange' | 'pink' }
interface Rec { text: string; bad: boolean }
interface State {
  /** サイトが開かれて、画面のコードが端末に届いたか */
  opened: boolean
  /** どの札が、どちらにあるか。並びは表示の順 */
  place: [Id, Place][]
  tampered: Set<Id>
  hot: Set<Id>
  /** API キーが、全員の端末で読まれている */
  leaked: boolean
  screen: Screen
  /** ほかのお客さんの画面に出ている合計 */
  others: string
  records: Rec[] | null
  /** 最後の問いだけ、端末の札をタップして選ぶ */
  pick: ((id: Id) => void) | null
  /** 最後の問いでは、サーバーの札を小さくして、端末の札を見やすくする */
  compact: boolean
}

// 1つのフォルダの中では、画面のコードとサーバーのコードが混ざって並ぶ
const appPlace = (totalAt: Place = 'phone'): [Id, Place][] => [['menu', 'phone'], ['receive', 'server'], ['total', totalAt], ['save', 'server']]
const order = (totalAt: Place = 'phone'): State => ({
  opened: true,
  place: appPlace(totalAt),
  tampered: new Set(),
  hot: new Set(),
  leaked: false,
  screen: { kind: 'order', total: totalAt === 'phone' ? FULL : null },
  others: yen(FULL),
  records: [],
  pick: null,
  compact: false,
})
let state: State = order()

const sideOf = (s: State, id: Id) => s.place.find(([i]) => i === id)?.[1]
const on = (s: State, place: Place) => s.place.filter(([, p]) => p === place).map(([id]) => id)

function card(s: State, id: Id, place: Place) {
  const c = CODES[id]
  const tampered = s.tampered.has(id) && c.tampered
  const leak = s.leaked && id === 'key'
  const cls = ['card', s.opened ? (place === 'phone' ? 'front' : 'back') : 'plain', s.hot.has(id) ? 'hot' : '', tampered || leak ? 'bad' : '']
  if (s.compact && place === 'server') return `<div class="${cls.join(' ')} chip" data-id="${id}">${c.title}</div>`
  const mark = tampered ? '<em>書きかえ</em>' : leak ? '<em>読まれた</em>' : ''
  const body = `<span class="title">${c.title}${mark}</span><code>${tampered || c.code}</code>`
  const pick = s.pick && place === 'phone' ? `<button type="button" class="pick" data-pick="${id}">${body}</button>` : `<div class="pick">${body}</div>`
  return `<div class="${cls.join(' ')}" data-id="${id}">${pick}<details class="why"><summary aria-label="${c.title}のコードの意味">?</summary><p>${c.explain}</p></details></div>`
}

function screen(s: Screen) {
  if (s.kind === 'blank') return '<p class="dim">まだ何も届いていません</p>'
  if (s.kind === 'menu') {
    const list = s.sort === 'new' ? ['くるみパン', 'あんパン'] : ['あんパン', 'くるみパン']
    return `<ol class="menu">${list.map((b) => `<li>${b}</li>`).join('')}</ol><span class="btn ${s.color}">注文する</span>`
  }
  const total = s.total === null ? '<span class="small">合計はお店が計算</span>' : `合計 <b>${yen(s.total)}</b>`
  return `<p>パン ×${COUNT}</p><p class="${s.total !== null && s.total !== FULL ? 'bad' : ''}">${total}</p>${s.done ? '<span class="btn done">受け付けました</span>' : '<span class="btn orange">注文する</span>'}`
}

function render() {
  const s = state
  const open = [...stage.querySelectorAll('details[open]')].map((d) => d.closest<HTMLElement>('[data-id]')?.dataset.id)
  const focused = (document.activeElement as HTMLElement | null)?.dataset?.pick
  const front = on(s, 'phone')
  const server = s.opened ? on(s, 'server') : s.place.map(([id]) => id)
  const shelf = s.opened && !s.compact ? `<div class="shelf"><span>端末へ送るファイル</span>${front.map((id) => `<i data-id="${id}@shelf">${CODES[id].title}</i>`).join('')}</div>` : ''
  const records = s.records
    ? `<div class="records"><b>注文の記録</b><ol>${s.records.length ? s.records.map((r) => `<li class="${r.bad ? 'bad' : ''}">${r.text}</li>`).join('') : '<li class="dim">まだありません</li>'}</ol></div>`
    : ''
  const mini = () =>
    `<div class="mini">${s.opened ? `<span>${s.others}</span>${front.map((id) => `<i class="${s.leaked && id === 'key' ? 'leak' : ''}"></i>`).join('')}` : ''}</div>`
  stage.innerHTML = `
    <div class="side server${s.compact ? ' compact' : ''}"><h2>お店のサーバー</h2>
      ${s.opened ? `${shelf}<p class="group">バックエンド</p>` : '<p class="group plain">パン屋のアプリ(1つのフォルダ)</p>'}
      <div class="cards">${server.map((id) => card(s, id, 'server')).join('')}</div>${records}</div>
    <div class="wire" aria-hidden="true"></div>
    <div class="side phone"><h2>あなたの端末</h2>
      <div class="screen" id="screen">${screen(s.screen)}</div>
      ${s.opened ? `<p class="group">フロントエンド</p><div class="cards">${front.map((id) => card(s, id, 'phone')).join('')}</div>` : ''}</div>
    <div class="others"><p>ほかのお客さんの端末</p><div>${mini()}${mini()}</div></div>`
  stage.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((b) => (b.onclick = () => s.pick?.(b.dataset.pick as Id)))
  for (const id of open) stage.querySelector<HTMLDetailsElement>(`[data-id="${id}"] details`)?.setAttribute('open', '')
  if (focused) stage.querySelector<HTMLElement>(`[data-pick="${focused}"]`)?.focus({ preventScroll: true })
}

/** 状態を変えて描き直す。札が場所を移ったときは、元の場所から動かして見せる(動きを減らしているときは、すぐに移る) */
function set(next: Partial<State>) {
  const before = new Map([...stage.querySelectorAll<HTMLElement>('[data-id]')].map((e) => [e.dataset.id!, e.getBoundingClientRect()]))
  state = { ...state, ...next }
  render()
  if (calm) return
  stage.querySelectorAll<HTMLElement>('[data-id]').forEach((e) => {
    const from = before.get(e.dataset.id!)
    if (!from) return
    const to = e.getBoundingClientRect()
    const [dx, dy] = [from.left - to.left, from.top - to.top]
    if (Math.abs(dx) + Math.abs(dy) < 2) return
    e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.3, 0, .2, 1)' })
  })
}

/** 動きを減らしているときは、待ち時間も短くする(W31) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 200) : ms, alive)

/** 端末とサーバーのあいだを行き来する、注文や答えの紙 */
async function send(text: string, from: Element, to: Element, alive: Alive) {
  const box = stage.getBoundingClientRect()
  const [a, b] = [from.getBoundingClientRect(), to.getBoundingClientRect()]
  const slip = document.createElement('span')
  slip.className = 'slip'
  slip.textContent = text
  stage.append(slip)
  const at = (r: DOMRect) => [r.left + r.width / 2 - box.left - slip.offsetWidth / 2, r.top + r.height / 2 - box.top - slip.offsetHeight / 2]
  const [x0, y0] = at(a)
  const [x1, y1] = at(b)
  slip.style.left = `${x1}px`
  slip.style.top = `${y1}px`
  if (!calm) slip.animate([{ transform: `translate(${x0 - x1}px, ${y0 - y1}px)` }, { transform: 'none' }], { duration: 800, easing: 'ease-in-out' })
  const ok = await sleep(calm ? 250 : 900, alive)
  slip.remove()
  return ok
}

/** 注文を送って、サーバーが記録し、答えが戻るまで */
async function placeOrder(alive: Alive, tampered: boolean) {
  const totalAt = sideOf(state, 'total') ?? 'phone'
  const req = request(totalAt, tampered)
  const text = `パン${req.count}個${req.total === undefined ? '' : `・合計${yen(req.total)}`}`
  if (!(await send(text, $('#screen .btn', stage), $('[data-id="receive"]', stage), alive))) return false
  const total = recordedTotal(totalAt, req)
  // 記録を書くのは、お店のサーバーの「記録する」。端末から届いた数をそのまま使うか、自分で計算するかの違いだけ
  set({ hot: new Set<Id>(totalAt === 'server' ? ['receive', 'total', 'save'] : ['receive', 'save']), records: [...(state.records ?? []), { text: `パン${req.count}個 ${yen(total)}`, bad: total !== FULL }] })
  if (!(await pause(700, alive))) return false
  if (!(await send(totalAt === 'server' ? `合計${yen(total)}で受け付けました` : '受け付けました', $('[data-id="save"]', stage), $('#screen', stage), alive))) return false
  set({ hot: new Set(), screen: { kind: 'order', total, done: true } })
  return true
}

/* ---- 言葉 ---- */

addTerms({
  server: {
    title: 'サーバー',
    body: '<p>たくさんの人からの頼み(リクエスト)に答えるために動き続けているコンピューターです。ここでは、パン屋さんが用意して管理しています。</p>',
  },
  front: {
    title: 'フロントエンド(画面の側)',
    body: '<p>お客さんの端末(スマホやパソコン)のブラウザに届いて、そこで動くコードです。画面を作ったり、押されたボタンに反応したりします。</p><p>届いたコードは、<strong>その端末の持ち主が読んで書きかえられます</strong>。</p>',
  },
  back: {
    title: 'バックエンド(サーバーの側)',
    body: '<p>お店が管理するサーバーで動くコードです。注文を受けたり、記録したりします。</p><p>コードそのものは外に出ず、外に返すのは答えだけです。</p>',
  },
  devtools: {
    title: '開発者ツール',
    body: '<p>パソコンのブラウザ(Chrome、Edge、Firefox など)に最初から入っている道具です。届いたコードを読んだり、書きかえて動かしたりできます。Safari では、設定で「開発」メニューを出すと使えます。</p><p>書きかわるのは<strong>自分の端末の中のコピーだけ</strong>で、ほかの人の端末やお店のサーバーのコードは変わりません。</p>',
  },
  full: {
    title: 'フルスタック',
    body: '<p>フロントエンドとバックエンドの両方を作ること、またはそれができる人のことです。</p><p>同じ人が同じフォルダに書いても、コードが動く場所は2つに分かれます。</p>',
  },
})

/* ---- 操作 ---- */

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  open: `パン屋さんの注文サイトです。4つのコードを全部お店の${term('server', 'サーバー')}に置きました。お客さんがサイトを開くと、それぞれどこで動くでしょうか？`,
  order: 'あなたはお客さんです。パンを4個選びました。注文すると、端末とサーバーのあいだを何が行き来するでしょうか？',
  edit: `端末に届いたコードは、お客さんの手の中にあります。ブラウザの${term('devtools', '開発者ツール')}を使えば、持ち主ならだれでも書きかえられます。`,
  edited: 'このまま注文すると、どうなるでしょうか？',
  fix: '書きかえる人がいても、お店が困らないようにします。',
  find: '新しいコードを4つ足しました。端末に届くとお店が困るものが2つあります。タップしてサーバーへ移してください。',
  found: '困る2つをサーバーへ移しました。',
  ending: '「このコードは、お客さんの端末で動きますか、サーバーで動きますか？」',
}
steadyText(mission, Object.values(MISSION))

/** 何をするかの文を変える */
const aim = (key: keyof typeof MISSION) => {
  closeTerms()
  mission.innerHTML = MISSION[key]
}
/** 理由や結果を、絵のすぐ下に出す。下の操作の裏に隠れるときだけ、隠れている分だけ送る(W27、W34) */
const tell = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}
interface Action { label: string; run(): void; pressed?: boolean; quiet?: boolean }
/** ask は、ボタンのすぐ上に置く問い */
function setControls(actions: Action[], ask = '') {
  controls.replaceChildren(
    ...(ask ? [Object.assign(document.createElement('p'), { className: 'ta-ask', textContent: ask })] : []),
    ...actions.map(({ label, run, pressed, quiet }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      if (quiet) b.className = 'quiet'
      if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed))
      b.onclick = run
      return b
    }),
  )
}
const choose = (label: string) => new Promise<void>((done) => setControls([{ label, run: done }]))

/** 答えを選ぶたびに増やす。前の答えの動きが、次の答えの絵を書きかえないようにする */
let run = 0

const flow = createScenes(
  [
    /* 1. サイトを開くと、画面のコードだけが、開いた人全員の端末へコピーされる */
    async (alive) => {
      set({ ...order(), opened: false, screen: { kind: 'blank' }, others: '', records: null })
      aim('open')
      await choose('お客さんがサイトを開く')
      if (!alive()) return
      controls.replaceChildren()
      set({ opened: true, screen: { kind: 'order', total: FULL }, others: yen(FULL) })
      if (!(await pause(900, alive))) return
      tell(`同じフォルダに書いたコードでも、画面を作る${term('front', 'フロントエンド')}は、開いた人全員の端末にコピーが届いてそこで動きます。注文を受ける${term('back', 'バックエンド')}はサーバーから出ません。`)
      setControls([{ label: '注文してみる', run: flow.next }])
    },

    /* 2. 注文すると、行き来するのは注文の中身と答えだけ */
    async (alive) => {
      set(order())
      aim('order')
      await choose('注文する')
      if (!alive()) return
      controls.replaceChildren()
      if (!(await placeOrder(alive, false))) return
      tell(`端末に戻ってきたのは答えだけで、サーバーのコードは一度も届いていません。送った「合計${yen(FULL)}」は、端末の「合計を出す」が計算した数です。`)
      setControls([{ label: '次へ', run: flow.next }])
    },

    /* 3. 端末のコピーを書きかえる。サーバーは、届いた合計を信じる */
    async (alive) => {
      set({ ...order(), hot: new Set(['total']) })
      aim('edit')
      await choose('合計を「1円」に書きかえる')
      if (!alive()) return
      set({ hot: new Set(), tampered: new Set(['total']), screen: { kind: 'order', total: 1 } })
      aim('edited')
      await choose('このまま注文する')
      if (!alive()) return
      controls.replaceChildren()
      if (!(await placeOrder(alive, true))) return
      tell('お店のサーバーは届いた合計を信じて、1円で記録しました。合計を決めたのが、お客さんの手の中のコードだったからです。')
      setControls([{ label: 'どうすれば防げる？', run: flow.next }])
    },

    /* 4. 合計を出すコードを、どちらで動かすかを選ぶ */
    (alive) => {
      set(order())
      aim('fix')
      let right = false
      let picked: Place | null = null
      const ask = () =>
        setControls(
          [
            { label: 'お客さんの端末', pressed: picked === 'phone', run: () => void pick('phone') },
            { label: 'お店のサーバー', pressed: picked === 'server', run: () => void pick('server') },
            ...(right ? [{ label: '次へ', run: flow.next }] : []),
          ],
          '「合計を出す」をどこで動かしますか？',
        )
      const pick = async (place: Place) => {
        const my = ++run
        const live = () => alive() && my === run
        picked = place
        if (place === 'phone') {
          set({ ...order(), tampered: new Set(['total']), screen: { kind: 'order', total: 1 } })
          tell(`${verdict(false)}端末のコードは持ち主が書きかえられるので、お店は届いた合計を信じるしかありません。`)
        } else {
          right = true
          set(order('server'))
          tell(`${verdict(true)}書きかえる人が合計を書き足して送っても、サーバーは自分の値段の表で計算し直します。`)
        }
        ask()
        $<HTMLButtonElement>('[aria-pressed=true]', controls).focus({ preventScroll: true })
        // 書きかえる人が、同じように1円で注文してみる
        if (await pause(500, live)) await placeOrder(live, true)
      }
      ask()
    },

    /* 5. 新しい4つのコードのうち、端末に届くと困るものを探す */
    (alive) => {
      const moved = new Set<Id>()
      const placeOf = (): [Id, Place][] => [
        ...(['receive', 'total', 'save'] as const).map((id): [Id, Place] => [id, 'server']),
        ...features.map((f): [Id, Place] => [f.id, moved.has(f.id) ? 'server' : 'phone']),
      ]
      const view = (tampered?: Id): Screen => ({ kind: 'menu', sort: tampered === 'sort' ? 'price' : 'new', color: tampered === 'color' ? 'pink' : 'orange' })
      const REASON: Record<string, string> = {
        color: '書きかえても、変わるのはその人の画面の色だけなので、お店は困りません。',
        sort: '書きかえても、変わるのはその人の画面の並び順だけなので、お店は困りません。',
        point: 'ポイントはお金と同じです。端末で決めると、100倍に書きかえて送れてしまいます。',
        key: 'API キーは、書きかえなくても読まれるだけで使われてしまいます。開いた人全員の端末に届いていました。',
      }
      const finish = () => {
        aim('found')
        setControls([{ label: 'まとめ', run: flow.next }])
      }
      /** 困ることを一瞬見せてから、サーバーへ移す */
      const move = async (ids: Id[], live: Alive) => {
        set({ tampered: new Set<Id>(ids.includes('point') ? ['point'] : []), leaked: ids.includes('key'), hot: new Set(ids), screen: view() })
        if (!(await pause(900, live))) return
        ids.forEach((id) => moved.add(id))
        set({ place: placeOf(), tampered: new Set(), leaked: false, hot: new Set() })
        if (solved(moved)) finish()
      }
      const pick = (id: Id) => {
        const my = ++run
        const live = () => alive() && my === run
        const f = features.find((f) => f.id === id)!
        tell(`${verdict(f.harmful)}${REASON[id]}`)
        if (f.harmful) void move([id], live)
        // 困らないコードは、もう一度押すと元に戻す。押すたびに画面が変わり、止まって見えない(W10)
        else if (state.tampered.has(id)) set({ place: placeOf(), tampered: new Set(), leaked: false, hot: new Set(), screen: view() })
        else set({ place: placeOf(), tampered: new Set([id]), leaked: false, hot: new Set(), screen: view(id) })
      }
      set({ ...order(), place: placeOf(), records: null, others: '', screen: view(), pick, compact: true })
      aim('find')
      setControls(
        [{
          label: '答えを見る',
          quiet: true,
          run: () => {
            const my = ++run
            tell('困るのは「ポイントを決める」と「支払い会社の API キー」です。お金に関わる決定と秘密はサーバーに置きます。')
            void move(['point', 'key'], () => alive() && my === run)
          },
        }],
      )
    },

    /* 6. まとめ */
    () => {
      set({ ...order(), place: [['menu', 'phone'], ['color', 'phone'], ['sort', 'phone'], ['receive', 'server'], ['total', 'server'], ['point', 'server'], ['key', 'server'], ['save', 'server']], records: null, others: '', screen: { kind: 'menu', sort: 'new', color: 'orange' }, compact: true })
      aim('ending')
      tell(`同じフォルダに書いても、コードが動く場所は2つに分かれます。両方を書く人を${term('full', 'フルスタック')}と呼びます。`)
      ending.hidden = false
      more.hidden = false
      const top = document.createElement('a')
      top.href = '../../index.html'
      top.textContent = 'トップへもどる'
      controls.replaceChildren(top)
    },
  ],
  {
    onEnter: () => {
      run += 1
      closeTerms()
      ending.hidden = true
      more.hidden = true
      voice.textContent = ''
      controls.replaceChildren()
      stage.querySelectorAll('.slip').forEach((s) => s.remove())
      scrollTo({ top: 0, behavior: 'auto' })
    },
  },
)

flow.go(0)
