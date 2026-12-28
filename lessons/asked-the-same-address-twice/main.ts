import { $, calm, el, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { ADDRESS, EMAIL, EMAIL_PARTS, MISREMEMBERED, NUMBER_CHOICES, SCREENS, askedTimes, chars, differs, isRight, throughFix, type Fix } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const device = $('#device')
const steps = [...$('#steps').querySelectorAll('li')]
const screen = $('#form-screen')
const record = $('#record')
const typedBar = $('#typed-bar')
const typedCount = $('#typed-count')
const teams = $('#teams')
const teamRow = $('#team-row')
const ending = $('#ending')

addTerms({
  form: {
    title: 'フォーム',
    body: '<p>名前や住所などを書いて、お店に送るための画面です。1つのことを書く欄(入力欄)、選ぶ欄、送るボタンなどでできています。</p>',
  },
  field: {
    title: '入力欄',
    body: '<p>フォームの中で、1つのことを書く場所です。「住所」「メールアドレス」のように、欄ごとに何を書くかが決まっています。</p><p>どの欄を置くかは、その画面を作る担当が決めます。</p>',
  },
  record: {
    title: 'お店の記録',
    body: '<p>お店のサーバーが、データベースに残した内容です。1画面目の住所と、2画面目のお届け先は、別々のものとして残ります。</p><p>2つがちがっていても、お店にはどちらが正しいか分かりません。荷物は、お届け先に書かれたほうへ送ります。</p>',
  },
  autofill: {
    title: '自動入力',
    body: '<p>ブラウザやスマホが、前に打った名前や住所を覚えていて、欄に入れてくれる機能です。</p><p>使っていない人、保存していない人、別の端末で申し込む人には効きません。お店の画面が、前の画面の答えを自分で入れておくのとは別のものです。</p>',
  },
  confirmMail: {
    title: '確認のメール',
    body: '<p>書いてもらったメールアドレスに、お店が送るメールです。注文の内容や、次の手続きの案内が書いてあります。</p><p>アドレスがちがうと、本人には届かず、ほかのだれかに届くこともあります。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の画面が上下にずれない(W37) */
const MISSION = {
  write: `引っ越したばかりのお客さんになって、ネットのお店で申し込みます。1画面目の${term('form')}に、新しい住所を書きます。`,
  again: 'お店の2画面目です。さっき書いた住所を、もう一度書いてください。番地はどれでしたか？',
  teams: `3つの画面は、別々の担当が作りました。どの担当も、自分の画面に要るものを${term('field')}で聞いています。`,
  fix: 'あなたは2画面目の担当です。お客さんが住所をもう一度書かずに済むように直します。どうしますか？',
  paste: '確かめるために、メールアドレスを2回書かせる画面です。多くの人は、上の欄をコピーして下に貼ります。',
  look: '書いたものを、そのまま見せる画面に変えました。まちがっているところをタップしてください。',
  end: '画面を作る人でなくても、申し込みを通してみれば、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))
const setMission = (key: keyof typeof MISSION) => {
  closeTerms()
  mission.innerHTML = MISSION[key]
}

/** 理由や結果を、変わった画面のすぐ下に出す。下の操作欄の裏に隠れるときだけ、隠れた分を送る(W34) */
function say(html: string) {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

interface Action { label: string; run(): void; style?: string }
let buttons: HTMLButtonElement[] = []
function setControls(actions: Action[]) {
  buttons = actions.map(({ label, run, style = '' }) => {
    const b = el('button', style, label)
    b.type = 'button'
    b.onclick = run
    return b
  })
  controls.replaceChildren(...buttons)
  // 答えたあとにボタンが増えて操作欄が高くなっても、理由の文が隠れないようにする
  if (voice.textContent) revealAbove(voice, panel)
}
/** 動いているあいだは押せない。ボタンは消さず、並びも変えない */
const lock = (locked: boolean) => buttons.forEach((b) => (b.disabled = locked))

/** 1文字を打つ間。動きを減らしているときは、打ち終わった形をすぐに出す(W31) */
const KEY = 40

/* ---------- お客さんのスマホ ---------- */

const setStep = (at: number) => steps.forEach((s, i) => {
  s.classList.toggle('step-now', i === at)
  s.classList.toggle('step-past', i < at)
  if (i === at) s.setAttribute('aria-current', 'step')
  else s.removeAttribute('aria-current')
})

interface Row { key: string; label: string; value?: string }
/** 入力欄を並べる。値は、打つ前の始めの値 */
function showRows(rows: Row[]) {
  screen.replaceChildren(...rows.map(row))
}
function row({ key, label, value = '' }: Row) {
  const r = el('div', 'fld')
  r.dataset.key = key
  const box = el('span', 'fld-box')
  box.append(el('span', 'fld-val', value))
  r.append(el('span', 'fld-label', label), box)
  return r
}
const rowOf = (key: string) => $(`.fld[data-key="${key}"]`, screen)
const valueOf = (key: string) => $('.fld-val', rowOf(key))

/* お客さんが打った文字の数。画面ごとに色を分けて、帯の長さで見せる */
const MAX_TYPED = 72
let typed: number[] = []
function drawTyped() {
  typedBar.replaceChildren(...typed.map((n, i) => {
    const s = el('span', `seg seg-${i}`)
    s.style.width = `${(n / MAX_TYPED) * 100}%`
    return s
  }))
  typedCount.textContent = `${typed.reduce((a, b) => a + b, 0)}字`
}
const resetTyped = (...counts: number[]) => {
  typed = counts
  drawTyped()
}

/** 欄に1文字ずつ打つ。打った文字は、今の画面の帯に数える。場面を離れたら false */
async function typeInto(key: string, text: string, live: Alive, segment: number): Promise<boolean> {
  const val = valueOf(key)
  const box = val.parentElement!
  box.classList.add('typing')
  try {
    if (calm) {
      val.textContent += text
      typed[segment] += chars(text)
      drawTyped()
      return live()
    }
    for (const c of text) {
      if (!(await sleep(KEY, live))) return false
      val.textContent += c
      typed[segment] += 1
      drawTyped()
    }
    return true
  } finally {
    box.classList.remove('typing')
  }
}

/** 欄の中の番地の部分を、1画面目とくらべて、ちがう文字に印を付ける */
function markNumber(key: string, number: string, building = '') {
  const val = valueOf(key)
  const wrong = differs(number, ADDRESS.number)
  val.replaceChildren(ADDRESS.town, ...[...number].map((c, i) => (wrong.includes(i) ? el('mark', 'off', c) : c)), building)
  rowOf(key).classList.toggle('mismatch', wrong.length > 0)
  rowOf(key).classList.toggle('match', wrong.length === 0)
}
/** 1画面目に書いた住所(お店の記録)を、画面の下に出す */
function showRecord(lead: string) {
  record.hidden = false
  record.innerHTML = `<span class="record-title">${lead}</span>`
  const addr = el('span', 'record-addr')
  addr.append(ADDRESS.town, el('b', 'record-num', ADDRESS.number), ` ${ADDRESS.building}`)
  record.append(addr)
}

/* ---------- 場面 ---------- */

const flow = createScenes([sceneWrite, sceneAgain, sceneTeams, sceneFix, sceneConfirm, sceneEnd], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    controls.replaceChildren()
    buttons = []
    device.hidden = false
    teams.hidden = true
    ending.hidden = true
    record.hidden = true
    record.replaceChildren()
    screen.className = 'form-screen'
    resetTyped(0)
  },
})

/* 1. 1画面目に、新しい住所を書く */
function sceneWrite(alive: Alive) {
  setMission('write')
  setStep(0)
  showRows([
    { key: 'addr', label: '住所' },
    { key: 'bld', label: '建物名と部屋' },
  ])
  resetTyped(0)
  setControls([{ label: '次の画面へ', run: flow.next }])
  lock(true)
  void (async () => {
    if (!(await typeInto('addr', ADDRESS.town + ADDRESS.number, alive, 0))) return
    if (!(await typeInto('bld', ADDRESS.building, alive, 0))) return
    lock(false)
  })()
}

/* 2. 2画面目で、同じ住所をもう一度書く。番地を覚えているか */
function sceneAgain(alive: Alive) {
  setMission('again')
  setStep(1)
  showRows([
    { key: 'addr', label: 'お届け先の住所' },
    { key: 'bld', label: '建物名と部屋' },
  ])
  resetTyped(chars(ADDRESS.town + ADDRESS.number + ADDRESS.building), 0)
  let turn = 0
  let misses = 0
  const choose = () =>
    setControls([
      ...NUMBER_CHOICES.map((n) => ({ label: n, style: 'num', run: () => void answer(n) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void answer(null) }] : []),
    ])
  /** 町の名前までは、だれでも書ける。お客さんが打つ */
  const startRow = async (live: Alive) => {
    valueOf('addr').textContent = ''
    valueOf('bld').textContent = ''
    rowOf('addr').classList.remove('mismatch', 'match')
    rowOf('addr').classList.add('waiting')
    typed[1] = 0
    drawTyped()
    return typeInto('addr', ADDRESS.town, live, 1)
  }
  async function answer(picked: string | null) {
    const mine = ++turn
    const live = () => alive() && mine === turn
    say('')
    record.hidden = true
    lock(true)
    const number = picked ?? ADDRESS.number
    if (!(await startRow(live))) return
    rowOf('addr').classList.remove('waiting')
    if (!(await typeInto('addr', number, live, 1))) return
    if (!(await typeInto('bld', ADDRESS.building, live, 1))) return
    showRecord(`1画面目で${term('record', 'お店に記録')}した住所`)
    markNumber('addr', number)
    if (picked !== null && picked !== ADDRESS.number) {
      misses += 1
      say(`${verdict(false)}1画面目とちがう番地です。荷物は、2画面目に書いた ${picked} へ送られます。`)
      choose()
      return
    }
    say(`${picked ? verdict(true) : `答えは ${ADDRESS.number} です。`}番地は合っています。それでも、同じ住所を打つのは2回目です。`)
    setControls([{ label: '作った側から見る', run: flow.next }])
  }
  choose()
  lock(true)
  const first = ++turn
  void (async () => {
    if (await startRow(() => alive() && first === turn)) lock(false)
  })()
}

/* 3. 担当ごとに見ると気づかない。お客さんの順に通すと、同じことを何度も聞いている */
function sceneTeams(alive: Alive) {
  setMission('teams')
  device.hidden = true
  teams.hidden = false
  const times = askedTimes(SCREENS)
  const cards = SCREENS.map((s, i) => {
    const card = el('section', 'team-card')
    card.setAttribute('aria-label', `${i + 1}画面目 ${s.title}`)
    const list = el('ul', 'team-fields')
    list.append(...s.fields.map((f, j) => {
      const li = el('li', 'team-field', f.label)
      li.dataset.times = String(times[i][j])
      return li
    }))
    card.append(el('p', 'team-owner', s.owner), el('p', 'team-title', `${i + 1} ${s.title}`), list)
    return card
  })
  const walker = el('span', 'walker', 'お客さん')
  walker.setAttribute('aria-hidden', 'true')
  walker.hidden = true
  teamRow.replaceChildren(...cards, walker)
  const walk = async () => {
    lock(true)
    walker.hidden = false
    for (let i = 0; i < cards.length; i++) {
      walker.style.setProperty('--at', String(i))
      cards.forEach((c, k) => c.classList.toggle('visit', k === i))
      if (!(await sleep(calm ? 0 : 650, alive))) return
      for (const li of cards[i].querySelectorAll<HTMLElement>('.team-field')) {
        const n = Number(li.dataset.times)
        if (n < 2) continue
        li.classList.add('again')
        li.append(el('b', 'nth', `${n}回目`))
      }
      if (!(await sleep(calm ? 0 : 450, alive))) return
    }
    cards.forEach((c) => c.classList.remove('visit'))
    say('1画面ずつ見ると、どの担当も気づきません。お客さんは、住所を3回書いています。')
    setControls([{ label: '2画面目を直す', run: flow.next }])
  }
  setControls([{ label: 'お客さんの順に通す', run: () => void walk() }])
}

/* 4. 2画面目を直す。覚えちがいのお客さんが、それぞれの直し方の画面を通る */
const FIXES: { fix: Fix; label: string }[] = [
  { fix: 'note', label: '「書きまちがいに注意」と書く' },
  { fix: 'prefill', label: '1画面目の住所を入れておく' },
  { fix: 'twice', label: '2回書かせて、同じか確かめる' },
  { fix: 'same', label: '「1画面目と同じ」を選べるようにする' },
]
function sceneFix(alive: Alive) {
  setMission('fix')
  setStep(1)
  showRecord(`1画面目で${term('record', 'お店に記録')}した住所`)
  const base = (): Row[] => [
    { key: 'addr', label: 'お届け先の住所' },
    { key: 'bld', label: '建物名と部屋' },
  ]
  showRows(base())
  resetTyped(chars(ADDRESS.town + ADDRESS.number + ADDRESS.building), 0)
  let turn = 0
  let misses = 0
  const choose = () =>
    setControls([
      ...FIXES.map(({ fix, label }) => ({ label, style: 'fix', run: () => void answer(fix) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void answer(null) }] : []),
    ])
  async function answer(picked: Fix | null) {
    const mine = ++turn
    const live = () => alive() && mine === turn
    say('')
    lock(true)
    const fix = picked ?? 'prefill'
    // 選び直したら、2画面目は直す前の形から作り直す
    screen.className = 'form-screen'
    showRows(fix === 'twice' ? [...base(), { key: 'again', label: '確認のため、もう一度' }] : base())
    typed[1] = 0
    drawTyped()
    const result = throughFix(fix)
    if (fix === 'note') {
      screen.prepend(el('p', 'fld-note', '書きまちがいに注意してください'))
      if (!(await sleep(calm ? 0 : 400, live))) return
    }
    if (fix === 'prefill') {
      screen.classList.add('prefilled')
      valueOf('addr').textContent = ADDRESS.town + ADDRESS.number
      valueOf('bld').textContent = ADDRESS.building
      for (const k of ['addr', 'bld']) rowOf(k).append(el('span', 'fld-tag', '1画面目から'))
    }
    if (fix === 'same') {
      screen.classList.add('same-pick')
      const same = el('p', 'fld-same')
      same.append(el('span', 'tick', '✓'), '1画面目と同じ住所に届ける')
      screen.prepend(same)
      valueOf('addr').textContent = ADDRESS.town + ADDRESS.number
      valueOf('bld').textContent = ADDRESS.building
    }
    if (fix === 'note' || fix === 'twice') {
      if (!(await typeInto('addr', ADDRESS.town + MISREMEMBERED, live, 1))) return
      if (!(await typeInto('bld', ADDRESS.building, live, 1))) return
    }
    if (fix === 'twice') {
      if (!(await typeInto('again', ADDRESS.town + MISREMEMBERED, live, 1))) return
      valueOf('again').textContent += ' '
      if (!(await typeInto('again', ADDRESS.building, live, 1))) return
      if (result.matched) rowOf('again').append(el('span', 'fld-tag ok', '✓ 2つは同じです'))
      if (!(await sleep(calm ? 0 : 400, live))) return
    }
    markNumber('addr', result.stored)
    if (!isRight(fix)) {
      misses += 1
      say(fix === 'note'
        ? `${verdict(false)}注意書きを読んでも、打つ文字は同じです。番地を覚えちがえた人は、そのまま書きます。`
        : `${verdict(false)}覚えちがいは2回とも同じに書くので、確かめても通ります。打つ文字は2倍です。`)
      choose()
      return
    }
    const lead = picked ? verdict(true) : '答えは、1画面目の住所を入れておくか、「1画面目と同じ」を選べるようにすることです。'
    say(fix === 'same'
      ? `${lead}打つ文字は0字です。ちがう住所に送る人は、選ぶのをやめて書きます。`
      : `${lead}打つ文字は0字です。ブラウザの${term('autofill')}を使っていない人にも効きます。`)
    setControls([{ label: '確かめるための2回目は？', run: flow.next }])
  }
  choose()
}

/* 5. 確かめるために2回打たせる。コピーして貼ると、まちがいごと同じになる。見せれば気づける */
function sceneConfirm(alive: Alive) {
  setMission('paste')
  setStep(0)
  const address = EMAIL_PARTS.map((p) => p.text).join('')
  showRows([
    { key: 'name', label: '名前' },
    { key: 'mail', label: 'メールアドレス' },
    { key: 'mail2', label: '確認のため、もう一度' },
  ])
  screen.classList.add('mail-form')
  resetTyped(0)
  let solved = false
  const paste = async () => {
    lock(true)
    const val = valueOf('mail2')
    val.textContent = valueOf('mail').textContent
    rowOf('mail2').classList.add('pasted')
    if (!(await sleep(calm ? 0 : 450, alive))) return
    rowOf('mail2').append(el('span', 'fld-tag ok', '✓ 2つは同じです'))
    say(`打ちまちがえたまま写したので、2つは同じになりました。このまま送ると、${term('confirmMail')}はさくらさんに届きません。`)
    setControls([{ label: '打ったものを大きく見せる', run: look }])
  }
  const look = () => {
    say('')
    setMission('look')
    rowOf('mail2').remove()
    const box = el('div', 'mail-check')
    box.append(el('p', 'mail-check-title', 'このアドレスに確認のメールを送ります'))
    const line = el('p', 'mail-parts')
    line.append(...EMAIL_PARTS.map((p, i) => {
      const b = el('button', 'mail-part', p.text)
      b.type = 'button'
      b.onclick = () => pick(i)
      return b
    }))
    box.append(line)
    screen.append(box)
    setControls([])
  }
  const parts = () => [...screen.querySelectorAll<HTMLButtonElement>('.mail-part')]
  const found = (lead: string) => {
    solved = true
    const [first] = parts()
    first.classList.add('mistake')
    $('.mail-check', screen).append(el('p', 'mail-meant', `正しくは ${EMAIL.meant}`))
    parts().forEach((b) => (b.disabled = true))
    say(`${lead}u と r が入れかわっていました。見て確かめれば、打つのは1回で済みます。`)
    setControls([{ label: 'まとめへ', run: flow.next }])
  }
  const pick = (i: number) => {
    if (solved) return
    const p = EMAIL_PARTS[i]
    parts().forEach((b) => b.classList.remove('part-ok'))
    if (p.wrong) return found(verdict(true))
    parts()[i].classList.add('part-ok')
    say(`${verdict(false)}「${p.text}」は合っています。ほかのところを見てください。`)
    setControls([{ label: '答えを見る', style: 'quiet', run: () => found(`答えは「${EMAIL.typed}」のところです。`) }])
  }
  setControls([{ label: '上をコピーして、下に貼る', run: () => void paste() }])
  lock(true)
  void (async () => {
    if (!(await typeInto('name', 'さくら', alive, 0))) return
    if (!(await typeInto('mail', address, alive, 0))) return
    lock(false)
  })()
}

/* 6. 持ち帰るのは、質問ひとつ */
function sceneEnd() {
  setMission('end')
  device.hidden = true
  ending.hidden = false
  const top = el('a', '', 'トップへもどる')
  top.href = '../../index.html'
  controls.append(top)
}

flow.go(0)
