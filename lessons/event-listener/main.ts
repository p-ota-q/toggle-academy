import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { memo, total } from './programs.ts'
import { badges, change, escape, fire, headOf, bodyOf, lineHtml, open, start, type Beat, type Line, type Moment, type State } from './sim.ts'

const mission = $('#mission')
const stage = $('#stage')
const app = $('#app')
const momentsView = $('#moments')
const code = $('#code')
const endMark = $('#end')
const vars = $('#vars')
const voice = $('#voice')
const ending = $('#ending')
const ask = $('#ask')
const controls = $('#controls')
const panel = $('.panel')

/** 1拍を見せる長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 160 : 650)

addTerms({
  function: {
    title: '関数',
    body: '<p>いくつかの手順をまとめて、名前を付けたものです。<code>function</code> で定義しただけでは中の行は動かず、名前に ( ) を付けて呼んだときに動きます。</p>',
  },
  event: {
    title: 'イベント',
    body: '<p>押した(click)、値が変わった(input)、読み込みが終わった(load)など、画面で起きたことです。ブラウザは、イベントが起きるたびに、そのイベントに登録された関数を呼びます。</p><p>登録された関数がなければ、イベントが起きても、コードは何も動きません。エラーも出ません。</p>',
  },
  listener: {
    title: 'イベントリスナー',
    body: '<p>イベントが起きたときに呼んでほしい関数です。<code>addEventListener</code> で、要素とイベントの種類ごとにブラウザに登録します。</p><p>登録はブラウザが覚えていて、画面には出ません。この絵では、要素の下の欄に見えるようにしています。</p>',
  },
  add: {
    title: 'addEventListener',
    body: '<p>「この要素で、このイベントが起きたら、この関数を呼んで」とブラウザに登録する命令です。1つ目にイベントの種類(<code>\'click\'</code> など)、2つ目に呼んでほしい関数を渡します。</p>',
  },
  undefined: {
    title: 'undefined',
    body: '<p>値がないことを表す、特別な値です。<code>return</code> で答えを返さない関数を呼ぶと、答えは undefined になります。</p>',
  },
  input: {
    title: 'input',
    body: '<p>入力の欄の値が変わったときに起きるイベントです。文字を1つ打つたび、数を1つ変えるたびに起きます。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  name: `メモを書いて保存する画面です。ボタンの文字も、${term('function')}の名前も「保存」です。開いて、書いて、押してみます。`,
  pass: `ボタンを押すと、ブラウザの中で click という${term('event')}が起きます。最後の行で、click が起きたら「保存」を呼ぶように登録しました。`,
  call: `最後の行を「保存()」と、( ) を付けて書いてしまいました。「保存」の中の行は、いつ動くでしょうか？`,
  total: `個数を変えると合計が出る画面です。「計算」の中の行は、いつ動くでしょうか？`,
  ending: 'コードを書けなくても、これは聞けます。',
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
}
/** 動いているあいだは、ボタンを消さずに押せなくする */
const busy = () => controls.querySelectorAll('button').forEach((b) => (b.disabled = true))

/** 答えの理由や結果を、動いたコードのすぐ下に要点だけ出す(W34)。下の操作欄に隠れたら、隠れた分だけ送る */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- 画面とコード ---------- */

type AppKind = 'memo' | 'total'
interface Stage {
  state: State
  /** ページを開く(上の行から1回動いて終わる) */
  open(alive: Alive): Promise<boolean>
  /** 人が画面で値を変える */
  change(alive: Alive, value: string): Promise<boolean>
  /** 画面でイベントが起きる */
  fire(alive: Alive, m: Moment): Promise<boolean>
  /** 次のボタンで進むときを光らせる */
  next(m: Moment | null): void
  /** 行の「?」を開けるようにする */
  explain(): void
  /** 前の状態に戻す */
  restore(s: State): void
}

const APPS = {
  memo: {
    target: 'ボタン',
    type: 'click',
    field: 'メモ欄',
    fields: { メモ欄: '' },
    moments: ['ページを開く', 'メモを書く', '保存を押す'],
  },
  total: {
    target: '個数',
    type: 'input',
    field: '個数',
    fields: { 個数: '1' },
    moments: ['ページを開く', '個数を変える'],
  },
} as const

function makeStage(kind: AppKind, lines: Line[], added: number | null = null): Stage {
  const cfg = APPS[kind]
  stage.hidden = false
  let state = start(lines, cfg.fields)
  let explainable = false
  const opened = new Set<number>()
  /** 最後に起きたイベントの印。答えの理由を読むあいだも、何が起きたかが見えるように、次の操作まで残す */
  let shown: Beat['event']

  /* 画面。人に見えるもの */
  app.innerHTML =
    kind === 'memo'
      ? `<div class="screen" id="screen"><p class="screen-title">画面</p><p class="closed-note">まだ開いていません</p>
          <div class="screen-row"><div class="field" id="field"><small>メモ欄</small><span class="field-text" id="field-text"></span></div>
          <span class="fake-button" id="target">保存<span class="burst" id="burst" aria-hidden="true"></span></span></div></div>
         <p class="listeners" id="listeners"><span class="lt">ボタンの${term('listener')}</span><b class="lv" id="lv"></b></p>`
      : `<div class="screen" id="screen"><p class="screen-title">画面</p><p class="closed-note">まだ開いていません</p>
          <div class="screen-row"><div class="field num" id="target"><small>個数</small><span class="field-text" id="field-text"></span><span class="burst" id="burst" aria-hidden="true"></span></div>
          <div class="out"><small>合計</small><span><b id="out"></b> 円</span></div></div></div>
         <p class="listeners" id="listeners"><span class="lt">個数の欄の${term('listener')}</span><b class="lv" id="lv"></b></p>`
  const screen = $('#screen', app)
  const fieldText = $('#field-text', app)
  const target = $('#target', app)
  const burst = $('#burst', app)
  const listenerBox = $('#listeners', app)
  const lv = $('#lv', app)
  const out = kind === 'total' ? $('#out', app) : null

  momentsView.innerHTML = cfg.moments.map((label, i) => `<li data-m="${i + 1}"><i class="m m${i + 1}">${i + 1}</i>${label}</li>`).join('')
  const momentItems = [...momentsView.querySelectorAll<HTMLElement>('li')]
  const setMoment = (m: Moment | null, cls: 'now' | 'next') => momentItems.forEach((li, i) => li.classList.toggle(cls, m === i + 1))
  const done = (m: Moment) => momentItems[m - 1]?.classList.add('done')

  const drawApp = (s: State, b?: Beat) => {
    screen.classList.toggle('closed', !s.ended && !b)
    const value = s.fields[cfg.field] ?? ''
    if (kind === 'memo') fieldText.textContent = value || 'まだ何も書いていません'
    else fieldText.textContent = value
    fieldText.classList.toggle('empty', !value)
    if (out) out.textContent = s.outs['合計'] ?? ''
    const mine = s.listeners.filter((l) => l.target === cfg.target)
    lv.textContent = mine.length ? mine.map((l) => `${l.type} → ${l.fn}`).join('、') : 'なし'
    listenerBox.classList.toggle('has', mine.length > 0)
    listenerBox.classList.toggle('new', b?.note === 'registered')
    const ev = b?.event
    burst.textContent = ev ? ev.type : ''
    target.classList.toggle('fired', !!ev)
    listenerBox.classList.toggle('hit', !!ev?.found)
    listenerBox.classList.toggle('miss', (!!ev && !ev.found) || b?.note === 'gave-undefined')
  }

  const drawCode = (s: State, b?: Beat) => {
    const calling = b?.calling
    const inCall = new Set(calling ? [headOf(lines, calling), ...bodyOf(lines, calling), bodyOf(lines, calling).at(-1)! + 1] : [])
    code.classList.toggle('idle', s.ended && !calling)
    code.innerHTML = lines
      .map((l, i) => {
        const marks = badges(s.ran[i])
          .map(([m, n]) => `<i class="m m${m}">${m}</i>${n > 1 ? `<small>×${n}</small>` : ''}`)
          .join('')
        const said = marks ? `<span class="visually-hidden">(${badges(s.ran[i]).map(([m, n]) => `${m} で${n > 1 ? `${n}回` : ''}実行`).join('、')})</span>` : ''
        const stamp = l.op.t === 'func' && s.ran[i].length ? '<span class="stamp">定義した</span>' : ''
        const src = `<code class="src">${b?.line === i && b.code ? b.code : lineHtml(l.code)}</code>`
        const row = `<span class="gut" aria-hidden="true">${marks}</span>${said}${src}${stamp}`
        const cls = ['line', b?.line === i ? 'now' : '', inCall.has(i) ? 'in-call' : '', added === i ? 'added' : ''].filter(Boolean).join(' ')
        if (!explainable) return `<li class="${cls}"><div class="row">${row}</div></li>`
        return `<li class="${cls}"><details data-i="${i}"${opened.has(i) ? ' open' : ''}><summary class="row">${row}<span class="q" aria-hidden="true">?</span></summary><p class="explain">${escape(l.explain)}</p></details></li>`
      })
      .join('')
    code.querySelectorAll('details').forEach((d) =>
      d.addEventListener('toggle', () => {
        const i = Number(d.dataset.i)
        if (d.open) opened.add(i)
        else opened.delete(i)
      }),
    )
    endMark.classList.toggle('shown', s.ended)
  }

  const drawVars = (s: State) => {
    if (kind !== 'memo') {
      vars.hidden = true
      return
    }
    vars.hidden = false
    const arr = s.arrays['保存したメモ']
    vars.classList.toggle('shown', !!arr)
    const items = arr ?? []
    const shownItems = items.length > 3 ? items.slice(0, 2) : items
    const chips = shownItems.map((v) => (v ? `<q class="item">${escape(v)}</q>` : '<q class="item blank">空の文字 ""</q>')).join('')
    const more = items.length > 3 ? `<span class="more">ほか ${items.length - 2} 件</span>` : ''
    vars.innerHTML = `<span class="var-name">保存したメモ</span><span class="arr">[ ${chips}${more} ]</span>`
  }

  const draw = (s: State, b: Beat | undefined = shown ? { line: null, event: shown, state: s } : undefined) => {
    drawApp(s, b)
    drawCode(s, b)
    drawVars(s)
  }
  draw(state)

  /** 拍を順に見せる。keep なら、最後に起きたイベントの印を、次の操作まで残す */
  const play = async (beats: Beat[], alive: Alive, keep = false) => {
    shown = undefined
    for (const b of beats) {
      draw(b.state, b)
      if (b.line !== null) code.children[b.line]?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
      if (!(await sleep(b.event ? beat() * 1.4 : beat(), alive))) return false
    }
    shown = keep ? [...beats].reverse().find((b) => b.event)?.event : undefined
    draw(state)
    return true
  }

  return {
    get state() {
      return state
    },
    async open(alive) {
      setMoment(null, 'next')
      setMoment(1, 'now')
      const beats = open(lines, state)
      const ok = await play(beats, alive)
      if (ok) {
        setMoment(null, 'now')
        done(1)
      }
      return ok
    },
    async change(alive, value) {
      shown = undefined
      setMoment(null, 'next')
      setMoment(2, 'now')
      if (kind === 'memo' && !calm) {
        // 人が1文字ずつ書く。そのあいだ、コードはどの行も動かない
        for (let n = 1; n <= value.length; n++) {
          fieldText.textContent = value.slice(0, n)
          fieldText.classList.remove('empty')
          if (!(await sleep(90, alive))) return false
        }
      }
      const ok = await play(change(state, cfg.field, value), alive)
      if (ok) {
        setMoment(null, 'now')
        done(2)
      }
      return ok
    },
    async fire(alive, m) {
      setMoment(null, 'next')
      setMoment(m, 'now')
      const ok = await play(fire(lines, state, cfg.target, cfg.type, m), alive, true)
      if (ok) {
        setMoment(null, 'now')
        done(m)
      }
      return ok
    },
    next: (m) => setMoment(m, 'next'),
    explain() {
      explainable = true
      draw(state)
    },
    restore(s) {
      shown = undefined
      state = structuredClone(s)
      draw(state)
    },
  }
}

const hideStage = () => {
  stage.hidden = true
  app.replaceChildren()
  momentsView.replaceChildren()
  code.replaceChildren()
  vars.replaceChildren()
  endMark.classList.remove('shown')
}

/* ---------- 場面 ---------- */

/** 1. 名前が同じでも、押しても何も呼ばれない */
function sceneName(alive: Alive) {
  mission.innerHTML = MISSION.name
  const s = makeStage('memo', memo('none'))
  let before: State
  let missed = false
  let solved = false
  const openPage = () => {
    s.next(1)
    setControls({
      label: 'ページを開く',
      run: async () => {
        busy()
        if (await s.open(alive)) writeStep()
      },
    })
  }
  const writeStep = () => {
    s.next(2)
    setControls({
      label: 'メモを書く',
      run: async () => {
        busy()
        if (!(await s.change(alive, '牛乳を買う'))) return
        before = structuredClone(s.state)
        s.next(3)
        ask.textContent = '押したら、「保存」の中の行は動くでしょうか？'
        options()
      },
    })
  }
  const options = () =>
    setControls(
      { label: '動く', style: 'choice', run: () => void answer('動く') },
      { label: '動かない', style: 'choice', run: () => void answer('動かない') },
      ...(missed && !solved ? [{ label: '答えを見る', style: 'quiet', run: () => void answer(null) }] : []),
      ...(solved ? [{ label: '押したら呼ぶように登録する', style: 'next', run: () => flow.next() }] : []),
    )
  const answer = async (pick: string | null) => {
    say('')
    busy()
    s.restore(before)
    if (!(await s.fire(alive, 3))) return
    s.explain()
    const why = 'このボタンには、押されたら呼ぶ関数が登録されていないからです。'
    if (pick === '動かない') {
      solved = true
      say(`${verdict(true)}名前が同じでも、つながりません。${why}`)
    } else if (pick === '動く') {
      missed = true
      say(`${verdict(false)}名前が同じでも、つながりません。${why}`)
    } else {
      solved = true
      say(`答えは「動かない」です。名前が同じでも、つながりません。${why}`)
    }
    options()
  }
  openPage()
}

/** 2. 登録すると、押したときに呼ばれる */
function scenePass(alive: Alive) {
  mission.innerHTML = MISSION.pass
  const lines = memo('pass')
  const s = makeStage('memo', lines, lines.length - 1)
  s.next(1)
  setControls({
    label: 'ページを開く',
    run: async () => {
      busy()
      if (!(await s.open(alive))) return
      s.explain()
      s.next(2)
      setControls({
        label: 'メモを書く',
        run: async () => {
          busy()
          if (!(await s.change(alive, '牛乳を買う'))) return
          s.next(3)
          setControls({ label: '保存を押す', run: () => void press(false) })
        },
      })
    },
  })
  const press = async (again: boolean) => {
    say('')
    busy()
    if (!(await s.fire(alive, 3))) return
    say(again ? '押すたびに呼ばれます。コードの実行が終わっても、登録はブラウザに残っています。' : 'click が起きたので、ブラウザが登録された「保存」を呼びました。')
    setControls({ label: 'もう一度押す', run: () => void press(true) }, { label: '保存() と書いたら？', style: 'next', run: () => flow.next() })
  }
}

interface Choice {
  label: string
  right: boolean
  why: string
  /** 文字が長いので、1段を広く使う */
  wide?: boolean
}
/** 予想してから、開いたときから最後までを通して見る */
function predict(o: { kind: AppKind; lines: Line[]; mission: keyof typeof MISSION; choices: Choice[]; answer: string; steps: (s: Stage) => Promise<boolean>; next: string; changed?: boolean }) {
  mission.innerHTML = MISSION[o.mission]
  const changed = o.changed ? o.lines.length - 1 : null
  let s = makeStage(o.kind, o.lines, changed)
  let missed = false
  let solved = false
  const options = () =>
    setControls(
      ...o.choices.map((c) => ({ label: c.label, style: c.wide ? 'choice wide' : 'choice', run: () => void pick(c) })),
      ...(missed && !solved ? [{ label: '答えを見る', style: 'quiet', run: () => void pick(null) }] : []),
      ...(solved ? [{ label: o.next, style: 'next', run: () => flow.next() }] : []),
    )
  const pick = async (c: Choice | null) => {
    say('')
    busy()
    // 選び直すたびに、ページを開く前から通し直す
    s = makeStage(o.kind, o.lines, changed)
    if (!(await o.steps(s))) return
    s.explain()
    if (!c) {
      solved = true
      say(`答えは「${o.answer}」です。${o.choices.find((x) => x.right)!.why}`)
    } else {
      if (c.right) solved = true
      else missed = true
      say(`${verdict(c.right)}${c.why}`)
    }
    options()
  }
  options()
}

const flow = createScenes(
  [
    sceneName,
    scenePass,
    (alive) =>
      predict({
        kind: 'memo',
        lines: memo('call'),
        mission: 'call',
        changed: true,
        answer: 'ページを開いたとき',
        next: '別の画面のコードを読む',
        steps: async (s) => (await s.open(alive)) && (await s.change(alive, '牛乳を買う')) && (await s.fire(alive, 3)),
        choices: [
          { label: 'ページを開いたとき', right: true, why: `( ) を付けると、その場で呼びます。まだ空のメモを保存し、登録には ${term('undefined')} が渡るので、押しても何も起きません。` },
          { label: '保存を押したとき', right: false, why: '押す前の、ページを開いたときに動きました。( ) を付けると、その行でその場で呼ぶからです。' },
          { label: 'どちらでも動かない', right: false, why: 'ページを開いたときに動きました。( ) を付けると、その行でその場で呼ぶからです。' },
        ],
      }),
    (alive) =>
      predict({
        kind: 'total',
        lines: total(),
        mission: 'total',
        answer: '開いたときと、変えたとき',
        next: 'まとめへ',
        steps: async (s) => (await s.open(alive)) && (await s.change(alive, '2')) && (await s.fire(alive, 2)),
        choices: [
          { label: '開いたときだけ', right: false, why: `個数を変えたときにも動きました。個数の欄の ${term('input')} のイベントに「計算」を登録してあるからです。` },
          { label: '変えたときだけ', right: false, why: 'ページを開いたときにも動きました。最後の行の「計算()」が、その場で呼んでいるからです。' },
          { label: '開いたときと、変えたとき', right: true, wide: true, why: `開いたときは最後の行の「計算()」が呼び、個数を変えたときは ${term('input')} のイベントでブラウザが呼びました。` },
        ],
      }),
    () => {
      mission.textContent = MISSION.ending
      ending.hidden = false
      controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
    },
  ],
  {
    onEnter: () => {
      closeTerms()
      voice.textContent = ''
      ask.textContent = ''
      setControls()
      hideStage()
      ending.hidden = true
      scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    },
  },
)

flow.go(0)
