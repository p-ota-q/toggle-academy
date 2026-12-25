import { $, calm } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  CARDS, CUSTOMER, EMAIL, EMAIL_AT, FIELDS, USERS, access, byIndex, byKey, delivers, insert, literal, pick, printLabel, printed, shifts, withEmail,
  type Card, type FieldKey, type Item, type Ref,
} from './model.ts'

const mission = $('#mission')
const stage = $('#stage')
const why = $<HTMLDetailsElement>('#why')
const ending = $('#ending')
const voice = $('#voice')
const controls = $('#controls')

/** 1コマの長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = (ms: number) => (calm ? Math.min(ms, 80) : ms)
const scroll = (): ScrollBehavior => (calm ? 'auto' : 'smooth')

addTerms({
  array: {
    title: '配列',
    body: '<p>値を1列に並べて、まとめて持つ形です。並んだ順に、0、1、2…と番号が付きます。コードでは <code>[ ]</code> で囲んで書きます。</p><p>取り出すときは、<code>users[1]</code> のように、名前のあとに番号を書きます。</p>',
  },
  index: {
    title: '番号(インデックス、添字)',
    body: '<p>配列の中の場所を表す番号です。先頭が0です。「先頭から何個進むか」と考えると、数えまちがえにくくなります。</p><p>1から数えると、1つずれます。<code>users[1]</code> は1人目ではなく、2人目です。</p>',
  },
  object: {
    title: 'オブジェクト',
    body: '<p>値の1つ1つに名札(名前)を付けて、まとめて持つ形です。コードでは <code>{ }</code> で囲み、<code>名札: 値</code> と書きます。</p><p>取り出すときは、<code>user.address</code> のように、名前のあとに「.」と名札を書きます。番号は使いません。</p>',
  },
  undefined: {
    title: 'undefined',
    body: '<p>「何も入っていない」ことを表す値です。配列に無い番号を取り出すと、エラーにはならず、これが出てきます。</p><p>止まらないので、画面や紙に、そのまま「undefined」と出てしまうことがあります。</p>',
  },
  ...Object.fromEntries(
    [0, 1, 2, 3].map((i) => [
      `arr-${i}`,
      {
        title: `user[${i}]`,
        body: `<p><code>user</code> の${i}番(先頭から${i}個進んだ、${i + 1}つ目)を取り出して、この欄に印刷します。</p><p>${i}番に何が入っているかは、コードには書いてありません。データを作った人が決めた順番で決まります。${i + 1}つ目が無ければ、<code>undefined</code> が出てきます。</p>`,
      },
    ]),
  ),
  ...Object.fromEntries(
    FIELDS.map((f) => [
      `obj-${f.key}`,
      {
        title: `user.${f.key}`,
        body: `<p><code>user</code> から <code>${f.key}</code> という名札の付いた値を探して、この欄に印刷します。</p><p>何番目にあるかは見ません。名札が同じなら、場所が変わっても同じ値が出てきます。</p>`,
      },
    ]),
  ),
})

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
      b.innerHTML = label
      b.className = style
      b.onclick = run
      return b
    }),
  )
}
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
}
function showWhy(items: string[]) {
  $('ol', why).innerHTML = items.map((i) => `<li>${i}</li>`).join('')
  why.open = false
  why.hidden = false
}
why.addEventListener('toggle', () => {
  if (why.open) why.scrollIntoView({ block: 'nearest', behavior: scroll() })
})
/** 押した答えの動きだけを生かす。続けて別の答えを押したら、前の動きは止める */
function runner(alive: Alive) {
  let run = 0
  return () => {
    run += 1
    const mine = run
    return () => alive() && mine === run
  }
}

/* ---------- 並べた値(配列)と、名札の付いた値(オブジェクト) ---------- */

const FIELD_LABEL = Object.fromEntries(FIELDS.map((f) => [f.key, f.label])) as Record<FieldKey, string>

/** 値を縦に並べた絵。配列は、左の番号が場所に固定されている。オブジェクトは、値に名札が付いている。
 *  ラベルの欄の「印」は、配列では番号の場所に、オブジェクトでは値の名札に付く */
class Shelf {
  readonly el: HTMLElement
  private rows: HTMLElement
  items: Item[]
  private kind: 'array' | 'object'
  private slots: number
  constructor(kind: 'array' | 'object', name: string, items: Item[], slots: number, tap?: (i: number) => void) {
    this.kind = kind
    this.slots = slots
    this.items = [...items]
    this.el = document.createElement('figure')
    this.el.className = `shelf ${kind}`
    this.el.innerHTML = `<figcaption><code>${name}</code>(${kind === 'array' ? '配列' : 'オブジェクト'})</figcaption><div class="rows" style="--n:${slots}"></div>`
    this.rows = $('.rows', this.el)
    if (kind === 'array') {
      for (let i = 0; i < slots; i++) this.rows.insertAdjacentHTML('beforeend', `<span class="no" style="--i:${i}" aria-hidden="true">[${i}]</span>`)
      if (items.length < slots) this.rows.insertAdjacentHTML('beforeend', `<span class="ghost" style="--i:${items.length}">なし</span>`)
    }
    items.forEach((item, i) => {
      const row = document.createElement(tap ? 'button' : 'div')
      if (row instanceof HTMLButtonElement) {
        row.type = 'button'
        row.onclick = () => tap?.(i)
      }
      row.className = 'item'
      row.dataset.key = item.key
      row.innerHTML = this.inner(item, i)
      row.style.setProperty('--i', String(i))
      this.rows.append(row)
    })
  }
  private inner(item: Item, i: number) {
    return this.kind === 'object'
      ? `<span class="key">${item.key}</span><span class="val">${item.value}</span>`
      : `<span class="visually-hidden">${i}番 </span><span class="val">${item.value}</span>`
  }
  row(key: string) {
    return this.rows.querySelector<HTMLElement>(`.item[data-key="${key}"]`)
  }
  /** ラベルの欄が、どこから取り出すかの印。配列は番号の場所に置き、オブジェクトは値の名札に付ける */
  pin(field: FieldKey, at?: number) {
    this.rows.querySelector(`.pin.f-${field}`)?.remove()
    const pin = document.createElement('span')
    pin.className = `pin f-${field}`
    pin.textContent = `${FIELD_LABEL[field]}の欄へ`
    if (this.kind === 'object') return void this.row(field)?.append(pin)
    pin.style.setProperty('--i', String(at))
    this.rows.append(pin)
  }
  /** at 番目に値を入れる。後ろの値は1つずつ下へずれる。配列の番号と印は、場所に残ったまま */
  insert(at: number, item: Item) {
    this.items = insert(this.items, at, item)
    const row = document.createElement('div')
    row.className = 'item new'
    row.dataset.key = item.key
    row.innerHTML = this.inner(item, at)
    this.rows.append(row)
    this.items.forEach((it, i) => {
      const r = this.row(it.key)
      r?.style.setProperty('--i', String(i))
      const hidden = r?.querySelector('.visually-hidden')
      if (hidden) hidden.textContent = `${i}番 `
    })
    if (this.items.length >= this.slots) this.rows.querySelector('.ghost')?.remove()
  }
}

/* ---------- 宛名ラベル ---------- */

class Label {
  readonly el: HTMLElement
  private outs: HTMLOutputElement[]
  private codes: HTMLElement[]
  private stamp: HTMLElement
  constructor() {
    this.el = document.createElement('figure')
    this.el.className = 'label'
    this.el.innerHTML =
      '<figcaption>宛名ラベル</figcaption>' +
      FIELDS.map((f) => `<div class="field term-host f-${f.key}"><span class="fname">${f.label}</span><span class="code"></span><output class="out">—</output></div>`).join('') +
      '<span class="stamp" hidden></span>'
    this.outs = [...this.el.querySelectorAll('output')]
    this.codes = [...this.el.querySelectorAll<HTMLElement>('.code')]
    this.stamp = $('.stamp', this.el)
  }
  /** 欄ごとの取り出すコード。開くと、その行の意味が読める */
  code(i: number, ref: Ref | null) {
    if (!ref) return void (this.codes[i].innerHTML = '<code>user[?]</code>')
    const key = 'index' in ref ? `arr-${ref.index}` : `obj-${ref.key}`
    this.codes[i].innerHTML = term(key, `<code>${access('user', ref)}</code>`)
  }
  clear() {
    this.outs.forEach((o) => {
      o.textContent = '—'
      o.className = 'out'
    })
    this.stamp.hidden = true
  }
  /** 上の欄から1つずつ印刷する。結果は model.ts の計算(本物の配列やオブジェクトから取り出した値) */
  async print(items: Item[], refs: Ref[], live: () => boolean) {
    this.clear()
    const lines = printLabel(items, refs)
    for (const [i, line] of lines.entries()) {
      if (!(await sleep(beat(300), live))) return false
      this.outs[i].textContent = line.text
      this.outs[i].className = `out ${line.ok ? 'ok' : 'bad'}`
    }
    if (!(await sleep(beat(300), live))) return false
    const ok = delivers(items, refs)
    this.stamp.textContent = ok ? '届きます' : '届きません'
    this.stamp.className = `stamp ${ok ? 'ok' : 'bad'}`
    this.stamp.hidden = false
    this.el.scrollIntoView({ block: 'nearest', behavior: scroll() })
    return true
  }
}

/* ---------- 場面 ---------- */

const flow = createScenes([sceneUsers, sceneThird, sceneArrayLater, sceneObjectLater, scenePuzzle, sceneEnding], {
  onEnter: () => {
    voice.textContent = ''
    controls.replaceChildren()
    stage.replaceChildren()
    stage.className = 'stage'
    why.hidden = true
    ending.hidden = true
    closeTerms()
    scrollTo({ top: 0, behavior: scroll() })
  },
})
const next = () => flow.next()

/* 1. 並べて、番号で取り出す。users[1] は、だれか */
function sceneUsers(alive: Alive) {
  const start = runner(alive)
  let misses = 0
  mission.innerHTML = `値を1列に並べて持つ形を、${term('array', '配列')}と呼びます。並んだ順に${term('index', '番号')}が付きます。<code>users[1]</code> は、だれでしょう。`
  const shelf = new Shelf('array', 'users', USERS.map((value) => ({ key: value, value })), USERS.length, (i) => void answer(i))
  const finger = document.createElement('span')
  finger.className = 'finger'
  finger.hidden = true
  finger.setAttribute('aria-hidden', 'true')
  $('.rows', shelf.el).append(finger)
  stage.append(shelf.el)
  const rows = [...shelf.el.querySelectorAll<HTMLButtonElement>('.item')]
  const choices = () => USERS.map((name, i) => ({ label: name, run: () => void answer(i) }))
  const ask = () => setControls(...choices(), ...(misses ? [{ label: '答えを見る', style: 'quiet wide', run: () => void answer(null) }] : []))

  /** 先頭から1つずつ進んで、1番を取り出す。だれを選んでも、取り出されるのはいつも同じ人 */
  async function answer(picked: number | null) {
    const live = start()
    say('')
    rows.forEach((r, i) => {
      r.classList.toggle('mine', i === picked)
      r.classList.remove('hit')
    })
    finger.hidden = false
    finger.textContent = '先頭'
    finger.style.setProperty('--i', '0')
    if (!(await sleep(beat(500), live))) return
    finger.textContent = '1個進む'
    finger.style.setProperty('--i', '1')
    if (!(await sleep(beat(500), live))) return
    rows[1].classList.add('hit')
    if (picked === 1) {
      say(`${verdict(true)}番号は、先頭から何個進むかです。<code>users[1]</code> は、1個進んだ2人目です。`)
    } else if (picked === null) {
      say('答えは、けんさんです。番号は0から数えるので、1は2人目です。')
    } else {
      misses += 1
      say(`${verdict(false)}出てきたのは、けんさんです。0から数えるので、${USERS[picked]}さんは <code>users[${picked}]</code> です。`)
      return ask()
    }
    rows.forEach((r) => (r.disabled = true))
    setControls({ label: '1人分のデータを、配列で持つと？', run: next })
  }
  ask()
}

/** 宛名ラベルの場面の、データとラベルを並べる */
function labelStage(shelf: Shelf, label: Label) {
  stage.className = 'stage labels'
  stage.append(shelf.el, label.el)
}

/* 2. 住所は3番目。何番から取り出すか */
function sceneThird(alive: Alive) {
  const start = runner(alive)
  let misses = 0
  mission.innerHTML = 'お客さん1人の名前、電話、住所を、この順に配列で持っています。住所の欄は、何番から取り出しますか。'
  const shelf = new Shelf('array', 'user', CUSTOMER, 4)
  shelf.pin('name', 0)
  shelf.pin('tel', 1)
  const label = new Label()
  label.code(0, { index: 0 })
  label.code(1, { index: 1 })
  label.code(2, null)
  labelStage(shelf, label)
  const ask = () =>
    setControls(
      ...[3, 2].map((i) => ({ label: `<code>user[${i}]</code>`, run: () => void answer(i) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet wide', run: () => void answer(2, true) }] : []),
    )
  async function answer(index: number, reveal = false) {
    const live = start()
    say('')
    shelf.pin('address', index)
    label.code(2, { index })
    if (!(await label.print(shelf.items, byIndex(index), live))) return
    if (index === 3) {
      misses += 1
      say(`${verdict(false)}3番は4つ目です。4つ目は無いので、${term('undefined')} が印刷されました。止まらずに印刷されます。`)
      return ask()
    }
    say(`${reveal ? '答えは2番です。' : verdict(true)}0から数えるので、3番目は2番です。`)
    setControls({ label: '3か月後へ', run: next })
  }
  ask()
}

/** 3と4. 3か月後、電話の次にメールを入れる。印刷する前に、どうなるかを考える */
function laterScene(kind: 'array' | 'object', alive: Alive) {
  const start = runner(alive)
  let misses = 0
  const refs = kind === 'array' ? byIndex(2) : byKey
  const shelf = new Shelf(kind, 'user', CUSTOMER, 4)
  FIELDS.forEach((f, i) => shelf.pin(f.key, i))
  const label = new Label()
  refs.forEach((ref, i) => label.code(i, ref))
  labelStage(shelf, label)
  mission.innerHTML =
    kind === 'array'
      ? '3か月後。メールアドレスも持つことになり、電話の次に入れることにしました。'
      : `今度は、値の1つ1つに名札を付けた形(${term('object', 'オブジェクト')})で持ちます。同じく、電話の次にメールを入れます。`

  const works = delivers(withEmail(CUSTOMER), refs)
  /** 3つの予想。どれを選んでも、本当に印刷して見せる */
  const guesses = [
    { id: 'same', label: '今までどおり届く', right: works },
    { id: 'mail', label: '住所の欄がメールになる', right: !works },
    { id: 'stop', label: 'エラーで止まる', right: false },
  ]
  const reasons: Record<string, string> =
    kind === 'array'
      ? {
          right: '住所の欄は、今も2番を取り出します。2番の中身が、メールに入れかわりました。',
          same: '住所の欄は、今も2番を取り出します。2番には、メールが入りました。',
          stop: '止まりません。2番にも値があるので、そのまま印刷され、荷物が出ていきます。',
        }
      : {
          right: '住所の欄は、address という名札で探します。場所が変わっても、名札は値に付いたままです。',
          mail: 'メールの名札は email です。住所の欄が探すのは address なので、取り出されません。',
          stop: '名札が1つ増えただけです。今までの名札は、どれも残っています。',
        }
  const ask = () =>
    setControls(
      ...guesses.map((g) => ({ label: g.label, run: () => void guess(g.id) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet wide', run: () => void guess(guesses.find((g) => g.right)!.id, true) }] : []),
    )
  async function guess(id: string, reveal = false) {
    const live = start()
    say('')
    why.hidden = true
    if (!(await label.print(shelf.items, refs, live))) return
    const right = guesses.find((g) => g.id === id)!.right
    if (kind === 'array')
      showWhy([
        'コードが覚えているのは「2番」という場所だけです。2番が住所だとは、知りません。',
        'メールを2番に入れたので、住所から後ろが、1つずつ下へずれました。',
        'それでも、2番には値があるので、エラーにはならず、そのまま印刷されます。',
        '最後に入れればずれませんが、1つ消した日や、順番を入れかえた日には、後ろが全部ずれます。',
      ])
    if (!right) {
      misses += 1
      say(`${verdict(false)}${reasons[id]}`)
      return ask()
    }
    say(`${reveal ? `答えは「${guesses.find((g) => g.right)!.label}」でした。` : verdict(true)}${reasons.right}`)
    setControls({ label: kind === 'array' ? '名札を付けていたら？' : '初めて見るコードで', run: next })
  }

  setControls({
    label: '電話の次に、メールを入れる',
    run: () => {
      shelf.insert(EMAIL_AT, EMAIL)
      mission.textContent = 'ラベルを印刷すると、どうなるでしょう。'
      ask()
    },
  })
}
function sceneArrayLater(alive: Alive) {
  laterScene('array', alive)
}
function sceneObjectLater(alive: Alive) {
  laterScene('object', alive)
}

/* 5. 初めて見るコード。間に1つ入れて、表示が変わってしまうのは、どれか */
function scenePuzzle(alive: Alive) {
  const start = runner(alive)
  let misses = 0
  mission.textContent = 'どれも、＋の場所に値を1つ入れます。表示が変わってしまうのは、どれでしょう。'
  const box = document.createElement('div')
  box.className = 'cards'
  stage.append(box)
  const draw = (card: Card, added: boolean) => {
    const items = added ? insert(card.items, card.at, card.add) : card.items
    const parts = items.map((item, i) => {
      const fresh = added && i === card.at ? ' new' : ''
      const comma = i < items.length - 1 ? ',' : ''
      const body = card.shape === 'object' ? `${item.key}: ${literal(item)}` : `<span class="i" aria-hidden="true">${i}</span>${literal(item)}`
      return `<span class="el${fresh}">${body}${comma}</span>`
    })
    if (!added) parts.splice(card.at, 0, '<span class="plus" aria-hidden="true">＋</span><span class="visually-hidden">(ここに入れる)</span>')
    const [open, close] = card.shape === 'object' ? ['{', '}'] : ['[', ']']
    return `<span class="card-title">${card.title}</span>
      <code class="data"><span class="el">${card.name} = ${open}</span> ${parts.join(' ')} <span class="el">${close}</span></code>
      <span class="show">${card.shows}の欄 ← <code>${access(card.name, card.ref)}</code> <b class="now">${valueOf(card)}</b></span>`
  }
  const buttons = CARDS.map((card) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'card'
    b.dataset.card = card.id
    b.innerHTML = draw(card, false)
    b.onclick = () => void choose(card)
    box.append(b)
    return b
  })
  const answer = CARDS.find(shifts)!
  const reasons: Record<string, string> = {
    member: '番号で取り出していました。入れた場所より後ろが1つずつずれて、2番が「3年」になりました。',
    reserve: '名札 date で取り出すので、間に増えても、日付のままです。',
    photos: '番号ですが、入れたのは0番より後ろです。ずれるのは、入れた場所より後ろだけです。',
  }
  const ask = () => setControls(...(misses ? [{ label: '答えを見る', style: 'quiet wide', run: () => void choose(answer, true) }] : []))

  /** 1つ入れたあとの表示を出す。試したカードは結果を残したまま、押せなくする(同じ答えを2回選ばない) */
  const shown = new Set<Card>()
  function result(card: Card) {
    const b = buttons[CARDS.indexOf(card)]
    if (!shown.has(card)) b.innerHTML = draw(card, true)
    shown.add(card)
    const changed = shifts(card)
    const now = $('.now', b)
    now.textContent = valueAfter(card)
    b.classList.add(changed ? 'changed' : 'same')
    b.querySelector('.state')?.remove()
    now.insertAdjacentHTML('afterend', `<i class="state">${changed ? '変わった' : 'そのまま'}</i>`)
    b.disabled = true
    return { b, changed }
  }

  async function choose(card: Card, reveal = false) {
    const live = start()
    say('')
    why.hidden = true
    // 前に試したカードの動きが途中なら、結果の形にしてから次へ
    CARDS.forEach((c, i) => {
      if (buttons[i].disabled && !buttons[i].classList.contains('changed') && !buttons[i].classList.contains('same')) result(c)
    })
    const b = buttons[CARDS.indexOf(card)]
    b.innerHTML = draw(card, true)
    shown.add(card)
    b.disabled = true
    if (!(await sleep(beat(700), live))) return
    const { changed } = result(card)
    b.scrollIntoView({ block: 'nearest', behavior: scroll() })
    showWhy([
      '部活の名簿は、番号2で取り出していました。「りく」を1番に入れたので、1番から後ろが1つずつ後ろへずれ、2番は「3年」になりました。',
      '予約の確認は、名札 date で取り出すので、どこに入っても日付のままです。',
      'アルバムの表紙は番号0ですが、入れたのは2番です。ずれるのは入れた場所より後ろだけなので、0番は海のままです。先頭に入れた日には、表紙が変わります。',
    ])
    if (!changed) {
      misses += 1
      say(`${verdict(false)}${reasons[card.id]}`)
      return ask()
    }
    // 答えが分かったら、残りのカードにも入れて、変わらないことを見せる
    CARDS.forEach((c) => result(c))
    say(`${reveal ? '答えは、部活の名簿でした。' : verdict(true)}${reasons[card.id]}`)
    setControls({ label: 'まとめ', run: next })
  }
  ask()
}
const valueOf = (card: Card) => printed(pick(card.items, card.ref))
const valueAfter = (card: Card) => printed(pick(insert(card.items, card.at, card.add), card.ref))

/* 6. 持ち帰るのは、質問ひとつ */
function sceneEnding() {
  mission.textContent = 'コードを書けなくても、これは聞けます。'
  $('#ending-use').innerHTML = `同じ種類のものを並べて、並び順に意味があるとき(並んだ順、写真の並び)は、${term('array', '配列')}と番号が向いています。名前、電話、住所のように、意味の違う値をまとめるときは、${term('object', 'オブジェクト')}にして名札で取り出すと、増えてもずれません。`
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

flow.go(0)
