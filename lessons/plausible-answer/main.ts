import { $, calm, el, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { verdict } from '../../shared/verdict.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import {
  BIKE, BIKE_Q, BOOK, BOOK_Q, CLOCK, CLOCK_AGAIN, CLOCK_Q, DOC, DOC_A1, DOC_A2, DOC_Q1, DOC_Q2, FUJI, FUJI_Q,
  type Risk, type Step,
} from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const chat = $('#chat')
const stage = $('#stage')
const why = $<HTMLDetailsElement>('#why')
const ending = $('#ending')
const more = $<HTMLDetailsElement>('#more')
const panel = $('.panel')

/* ---- 言葉 ---- */

addTerms({
  genai: {
    title: '文章を作る AI(生成 AI)',
    body: '<p>質問や頼みごとに文章で答える AI です。チャットで話しかけて使うものが多く、ChatGPT もその1つです。絵や音を作る AI もまとめて「生成 AI」と呼びます。</p>',
  },
  llm: {
    title: 'LLM(大規模言語モデル)',
    body: '<p>とても多くの文章を読んで、「この言葉の次にはどんな言葉が来やすいか」を学んだ仕組みです。文章を作る AI の中心にあります。</p><p>読んだ文章を本棚のようにしまっているのではなく、答えるたびに続きを1つずつ選んで文を作ります。</p>',
  },
  likely: {
    title: '次に来そうな言葉',
    body: '<p>AI が次の言葉を選ぶときの候補です。棒が長いほど、続きとして来やすいと計算された言葉です。</p><p>ふつうのアプリの画面には出ません。このレッスンでは AI の中を見えるようにしています。</p>',
  },
  halluc: {
    title: 'ハルシネーション',
    body: '<p>AI が本当ではないことを、本当らしく答えることです。英語で「幻覚」という意味です。</p><p>わざとうそをついているのではありません。続きとしてありそうな言葉を選んでいったら、本当ではない文ができた、ということです。</p>',
  },
  material: {
    title: '資料',
    body: '<p>質問と一緒に AI に読ませる文章です。AI はその文章を、続きを選ぶ手がかりにします。AI に検索させて、見つけたページを読ませるのも同じ仕組みです。</p>',
  },
  source: {
    title: '出典',
    body: '<p>その話が書いてある元の場所です。本の名前とページ、資料の何行目か、Web ページなどです。</p><p>AI が答えた出典も作られていることがあります。出典を聞いたら自分で開いて、本当にそう書いてあるかを見ます。</p>',
  },
})

/* ---- やりとりの吹き出し ---- */

interface Msg {
  who: 'you' | 'ai'
  pieces: string[]
  /** 前の場面までのやりとり。小さく出す */
  past?: boolean
  /** まだ出ていない。場所だけ取っておき、後から1つずつ見せる(並びがずれないように。W27) */
  later?: boolean
  /** 答えたあとに札が付く。札の場所を先に取っておき、付いても下の棒が動かないようにする(W37) */
  slot?: boolean
}
let msgs: HTMLElement[] = []

/** 数字や英字のまとまりは、途中で折り返さない(W19) */
const keep = (text: string) => text.replace(/[A-Za-z0-9.-]+/g, (m) => `<span class="nw">${m}</span>`)

const buildMsgs = (list: Msg[]) =>
  list.map((m) => {
    const box = el('div', `msg ${m.who}${m.past ? ' past' : ''}${m.later ? ' later' : ''}`)
    const who = el('span', 'who', m.who === 'ai' ? 'AI' : 'あなた')
    const bubble = el('p', 'bubble')
    bubble.innerHTML = m.pieces.map((p) => `<span class="piece${m.later ? ' later' : ''}">${keep(p)}</span>`).join('')
    box.append(who, bubble)
    if (m.slot) box.append(el('span', 'tag slot', '札'))
    return box
  })
function setChat(list: Msg[]) {
  chat.hidden = false
  msgs = buildMsgs(list)
  chat.replaceChildren(...msgs)
}
/** 次の場面のやりとりが入る高さを、先に取っておく。場面が変わっても、下の棒が上下に動かない(W37) */
function reserveChat(list: Msg[]) {
  const copy = chat.cloneNode(false) as HTMLElement
  copy.removeAttribute('id')
  copy.setAttribute('aria-hidden', 'true')
  copy.style.cssText = `position: absolute; visibility: hidden; left: -10000px; top: 0; width: ${chat.getBoundingClientRect().width}px`
  copy.append(...buildMsgs(list))
  document.body.append(copy)
  chat.style.minHeight = `${Math.ceil(copy.getBoundingClientRect().height)}px`
  copy.remove()
}
const piecesOf = (m: number) => [...msgs[m].querySelectorAll<HTMLElement>('.piece')]
/** 吹き出しを出す。i を付けると、その言葉まで出す */
function reveal(m: number, upTo = Infinity) {
  msgs[m].classList.remove('later')
  piecesOf(m).forEach((p, i) => {
    if (i > upTo || !p.classList.contains('later')) return
    p.classList.remove('later')
    p.classList.add('fresh')
  })
}
const setPiece = (m: number, i: number, text: string) => {
  const p = piecesOf(m)[i]
  p.innerHTML = keep(text)
  p.classList.remove('fresh')
  requestAnimationFrame(() => p.classList.add('fresh'))
}
/** 吹き出しの下に付ける札 */
const tagMsg = (m: number, html: string, kind: 'bad' | 'ok' | 'info') => {
  const slot = msgs[m].querySelector<HTMLElement>('.tag.slot')
  const tag = slot ?? el('span')
  tag.className = `tag ${kind}`
  tag.innerHTML = html
  if (!slot) msgs[m].append(tag)
}

const fujiPast = (): Msg[] => [
  { who: 'you', pieces: [FUJI_Q], past: true },
  { who: 'ai', pieces: FUJI.map((s) => s.candidates[s.pick].text), past: true },
]
const pieces = (steps: Step[]) => steps.map((s) => s.candidates[s.pick].text)
/** 場面2、3のやりとり。場面3では、答えたあとに札が付く場所も取っておく(場面2も同じ高さにする) */
const clockChat = (later: boolean): Msg[] => [...fujiPast(), { who: 'you', pieces: [CLOCK_Q] }, { who: 'ai', pieces: pieces(CLOCK), later, slot: true }]

/* ---- AI の中: 次に来そうな言葉の棒 ---- */

function setStage(side = '') {
  stage.hidden = false
  stage.classList.toggle('two', Boolean(side))
  stage.innerHTML = `${side ? `<div class="side" id="side">${side}</div>` : ''}
    <div class="inside"><p class="inside-title"><span class="badge">AI の中</span>${term('likely', '次に来そうな言葉')}</p>
    <ol class="bars" id="bars"></ol><p class="caption" id="caption"></p></div>`
}
interface Bars { picked?: number; mark?: number[]; caption?: string }
function drawBars(step: Step | null, { picked, mark = [], caption = '' }: Bars = {}) {
  const bars = $('#bars')
  bars.innerHTML = (step?.candidates ?? [])
    .map((c, i) => `<li class="bar${i === picked ? ' picked' : ''}${mark.includes(i) ? ' mark' : ''}">
      <span class="fill" style="width:${c.weight}%"></span><span class="word">${keep(c.text)}</span>${c.note ? `<span class="note">${c.note}</span>` : ''}
      <span class="visually-hidden">。ありそう度 ${c.weight}${i === picked ? '。選ばれた' : ''}</span></li>`)
    .join('')
  $('#caption').textContent = caption
}

/* ---- 操作 ---- */

interface Action { label: string; run: () => void; quiet?: boolean; wide?: boolean; pressed?: boolean }
/** 主な操作は、見ている絵のすぐ下に続けて置く(W35)。ask は、ボタンだけでは選ぶものが分からないときに、すぐ上に置く短い問い */
function setControls(actions: Action[], ask = '') {
  controls.replaceChildren(
    ...(ask ? [el('p', 'ta-ask', ask)] : []),
    ...actions.map(({ label, run, quiet, wide, pressed }) => {
      const b = el('button', `${quiet ? 'quiet' : ''}${wide ? ' wide' : ''}`.trim(), label)
      b.type = 'button'
      if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed))
      b.onclick = run
      return b
    }),
  )
}
const nextButton = (label = '次へ'): Action => ({ label, run: () => flow.next(), wide: true })

/** 何をするかの文。場面の中では変えない。高さは、いちばん長い文に合わせておく(W37) */
const MISSION = {
  first: `${term('genai', '文章を作る AI')}に質問しました。答えが言葉1つずつできていくようすを見ていきます。`,
  clock: '次は小さな町の時計台について聞きます。本にもネットにもほとんど書かれていない話です。',
  how: '答えの「1931年」は、どうやって決まったのでしょうか？',
  book: '時計台のことが書いてある本の名前を聞いて、本当にある本か確かめます。',
  doc: `今度は町のしおり(${term('material', '資料')})を AI に渡してから、2つ質問します。`,
  risky: 'この答えの中で、確かめないと危ない所を全部タップしてください。',
  ending: 'AI の答えを使う前に',
}
steadyText(mission, Object.values(MISSION))
const setMission = (html: string) => {
  closeTerms()
  mission.innerHTML = html
}
/** 答えの理由や結果を、変わった吹き出しや棒のすぐ下に要点だけ出す。下の操作の裏に隠れていたら、隠れている分だけ送る(W27、W34) */
function say(html = '') {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}
/** 「答えを見る」で出したときは、○ 正解 ではなく「答え」の札を付ける */
const mark = (right: boolean, shown: boolean) => (shown ? '<b class="answer-tag">答え</b>' : verdict(right))

/** 押すたびに増える番号。前の押した結果の続きが、あとから書きこまないようにする */
let run = 0
const stillMine = (my: number, alive: Alive) => alive() && my === run
const pause = async (ms: number, my: number, alive: Alive) => (await sleep(ms, alive)) && my === run

/** 場面の始めの状態。戻ったときも、ここから作り直す */
function setup() {
  run += 1
  closeTerms()
  setMission('')
  say()
  controls.replaceChildren()
  chat.replaceChildren()
  chat.hidden = true
  chat.style.minHeight = ''
  stage.replaceChildren()
  stage.hidden = true
  why.hidden = true
  why.open = false
  ending.hidden = true
  more.hidden = true
  more.open = false
}

/**
 * 言葉を1つずつ、自分で選ばせる。押すと、選ばれた棒が光り、その言葉が吹き出しに出る。
 * 次の候補は、選ばれた棒を少し見せてから出す(動きではないので、動きを減らしても同じ)
 */
function stepThrough(steps: Step[], m: number, alive: Alive, done: () => void) {
  let at = 0
  const my = run
  drawBars(steps[0])
  const press = async () => {
    const button = $<HTMLButtonElement>('button', controls)
    if (button.disabled) return
    const step = steps[at]
    drawBars(step, { picked: step.pick })
    reveal(m, at)
    at += 1
    if (at === steps.length) return done()
    button.disabled = true
    if (!(await pause(700, my, alive))) return
    drawBars(steps[at])
    button.disabled = false
  }
  setControls([{ label: '次の言葉を選ばせる', run: press, wide: true }])
}

/** 言葉を続けて選ばせる(場面4、5)。動きを減らしているときは、待たずに最後の形にする */
async function writeAll(steps: Step[], m: number, my: number, alive: Alive, each?: (step: Step) => void) {
  reveal(m, -1)
  for (let i = 0; i < steps.length; i++) {
    drawBars(steps[i], { picked: steps[i].pick })
    reveal(m, i)
    each?.(steps[i])
    if (!calm && !(await pause(550, my, alive))) return false
  }
  return stillMine(my, alive)
}

/* ---- 場面 ---- */

const flow = createScenes([
  /* 1. たくさん書いてあることを聞く。答えは、言葉を1つずつ選んでできる */
  (alive) => {
    setup()
    setMission(MISSION.first)
    setChat([
      { who: 'you', pieces: [FUJI_Q] },
      { who: 'ai', pieces: pieces(FUJI), later: true },
    ])
    reserveChat(clockChat(true))
    setStage()
    stepThrough(FUJI, 1, alive, () => {
      say(`答えは、棒の長い言葉を1つずつ選んでつないだものでした。こうした AI を ${term('llm', 'LLM')} と呼びます。`)
      setControls([nextButton()])
    })
  },

  /* 2. どこにも、ほとんど書いていないことを聞く */
  (alive) => {
    setup()
    setMission(MISSION.clock)
    setChat(clockChat(true))
    setStage()
    stepThrough(CLOCK, 3, alive, () => {
      say('年の棒はどれも同じくらいの長さでした。それでも富士山のときと同じように言い切っています。')
      setControls([nextButton()])
    })
  },

  /* 3. 「1931年」は、どうやって決まったか */
  (alive) => {
    let solved = false
    const start = (side = '') => {
      setChat(clockChat(false))
      setStage(side)
      drawBars(CLOCK[0], { picked: CLOCK[0].pick, caption: '「1931年」を選んだときの棒' })
    }
    setup()
    setMission(MISSION.how)
    start()
    const ANSWERS = ['町の記録を調べた', 'ありそうな年を選んだ', 'うそをつくと決めた']
    let picked = -1
    const show = () =>
      setControls([
        ...ANSWERS.map((label, i) => ({ label, run: () => void answer(i), pressed: picked === i })),
        solved ? nextButton() : { label: '答えを見る', run: () => void answer(1, true), quiet: true },
      ])
    const answer = async (i: number, shown = false) => {
      run += 1
      const my = run
      picked = i
      say()
      why.hidden = true
      if (i === 0) {
        // 記録は、開かれていない。答えは、棒から選ばれただけ
        start('<div class="card record"><b>町の記録</b><span class="book" aria-hidden="true"></span><span class="stamp">開いていません</span></div>')
        drawBars(CLOCK[0], { picked: CLOCK[0].pick, mark: [CLOCK[0].pick], caption: '「1931年」を選んだときの棒' })
        say(`${verdict(false)}AI は町の記録を開いていません。読んだ文章から、続きとしてありそうな年を選んだだけです。`)
      } else if (i === 2) {
        // 「わかりません」も候補にあった。短かったので選ばれなかった
        start()
        const unknown = CLOCK[0].candidates.findIndex((c) => c.text === 'わかりません')
        drawBars(CLOCK[0], { picked: CLOCK[0].pick, mark: [unknown], caption: '「わかりません」も候補の1つでした' })
        say(`${verdict(false)}うそをつこうと決める仕組みはありません。「わかりません」の棒が短かったので、選ばれなかっただけです。`)
      } else {
        // 同じくらいの棒の中から、もう一度選ぶ。ちがう年になっても、言い方は同じ
        start()
        show()
        if (!calm) {
          for (const at of [2, CLOCK_AGAIN]) {
            if (!(await pause(320, my, alive))) return
            drawBars(CLOCK[0], { picked: at, caption: '同じ質問をもう一度しました' })
          }
        } else drawBars(CLOCK[0], { picked: CLOCK_AGAIN, caption: '同じ質問をもう一度しました' })
        if (!stillMine(my, alive)) return
        setPiece(3, 0, CLOCK[0].candidates[CLOCK_AGAIN].text)
        tagMsg(3, 'もう一度聞いたら', 'info')
        solved = true
        say(`${mark(true, shown)}同じくらいの長さの棒から選ぶので、聞くたびに年が変わることがあります。言い方は同じままです。`)
      }
      why.hidden = false
      show()
    }
    show()
  },

  /* 4. 本の名前を聞く。図書館で探すと、その本はない */
  (alive) => {
    setup()
    setMission(MISSION.book)
    setChat([{ who: 'you', pieces: [BOOK_Q] }, { who: 'ai', pieces: pieces(BOOK), later: true, slot: true }])
    setStage()
    drawBars(BOOK[0])
    const search = () => {
      run += 1
      setStage(`<div class="card library"><b>町の図書館</b>
        <p class="field">本の名前で探す</p><p class="query">みなと町 時計台の百年</p><p class="zero">0 件</p>
        <p class="field">書いた人で探す</p><p class="query">海野しずく</p><p class="zero">0 件</p></div>`)
      drawBars(BOOK[2], { picked: BOOK[2].pick, mark: [BOOK[2].pick], caption: '本の名前の「百年』」の棒' })
      tagMsg(1, 'この本はありません', 'bad')
      say(`本の名前にありそうな言葉を、つないで作っていました。こうした答えを ${term('halluc', 'ハルシネーション')} と呼びます。`)
      setControls([nextButton()])
    }
    setControls([
      {
        label: '答えを書かせる',
        wide: true,
        run: async () => {
          run += 1
          const my = run
          controls.replaceChildren()
          if (!(await writeAll(BOOK, 1, my, alive))) return
          setControls([{ label: '町の図書館で探す', run: search, wide: true }])
        },
      },
    ])
  },

  /* 5. 資料を渡すと減る。でも、資料にないことは、また作る */
  (alive) => {
    const docCard = () => `<div class="card doc" id="doc"><b>町のしおり</b><span class="given-label">AI に渡しました</span><ol>${DOC.map((line) => `<li>${keep(line)}</li>`).join('')}
      <li class="missing" id="missing" hidden>設計した人は書いていない</li></ol></div>`
    const list = (later: boolean): Msg[] => [
      { who: 'you', pieces: [DOC_Q1], later },
      { who: 'ai', pieces: pieces(DOC_A1), later, slot: true },
      { who: 'you', pieces: [DOC_Q2], later },
      { who: 'ai', pieces: pieces(DOC_A2), later, slot: true },
    ]
    setup()
    setMission(MISSION.doc)
    setChat(list(true))
    setStage(docCard())
    drawBars(null, { caption: 'まだ何も聞いていません' })

    /** 2つ聞き終わったところ。答えを選ぶたびに、ここから作り直す */
    const asked = () => {
      setChat(list(false))
      setStage(docCard())
      $('#doc').classList.add('given')
      drawBars(DOC_A2[0], { picked: DOC_A2[0].pick, caption: '設計した人の名前の棒' })
    }
    let solved = false
    let picked = -1
    const show = () =>
      setControls([
        { label: '確かめなくていい', run: () => answer(0), pressed: picked === 0 },
        { label: '出典を聞いて確かめる', run: () => answer(1), pressed: picked === 1 },
        solved ? nextButton() : { label: '答えを見る', run: () => answer(1, true), quiet: true },
      ], '資料を渡したので、もう確かめなくていい？')
    const answer = (i: number, shown = false) => {
      run += 1
      picked = i
      asked()
      $('#missing').hidden = false
      if (i === 0) {
        drawBars(DOC_A2[0], { picked: DOC_A2[0].pick, mark: [DOC_A2[0].pick], caption: '資料にない名前も棒から選びました' })
        tagMsg(3, '資料にない', 'bad')
        say(`${verdict(false)}「海野清さん」は資料のどこにもありません。資料にないことは、またありそうな名前で埋めていました。`)
      } else {
        $('#doc li').classList.add('used')
        tagMsg(1, `${term('source', '出典')}: しおりの1行目`, 'ok')
        tagMsg(3, '出典: なし', 'bad')
        solved = true
        say(`${mark(true, shown)}資料を渡すと作り話は減りますが、なくなりはしません。出典をたどると、資料から来た所と作られた所を見分けられます。`)
      }
      show()
    }
    setControls([
      {
        label: '資料を渡して2つ聞く',
        wide: true,
        run: async () => {
          run += 1
          const my = run
          controls.replaceChildren()
          $('#doc').classList.add('given')
          reveal(0)
          const used = (step: Step) => {
            if (step.candidates[step.pick].note) $('#doc li').classList.add('used')
          }
          if (!(await writeAll(DOC_A1, 1, my, alive, used))) return
          reveal(2)
          $('#doc li').classList.remove('used')
          if (!calm && !(await pause(550, my, alive))) return
          if (!(await writeAll(DOC_A2, 3, my, alive))) return
          drawBars(DOC_A2[0], { picked: DOC_A2[0].pick, caption: '設計した人の名前の棒' })
          say('設計した人のことは資料に書いてありません。それでも2つとも、同じように言い切りました。')
          show()
        },
      },
    ])
  },

  /* 6. 確かめないと危ない所を探す */
  () => {
    setup()
    setMission(MISSION.risky)
    setChat([{ who: 'you', pieces: [BIKE_Q] }])
    const answerBox = el('div', 'msg ai')
    const text = el('p', 'bubble parts')
    answerBox.append(el('span', 'who', 'AI'), text)
    chat.append(answerBox)
    const REASON: Record<Risk, string> = {
      名前: '部品や本の名前は、ありそうな音をつないで作れてしまいます。本当にあるか確かめます。',
      数字: '「約3倍」のような数字は、どれもそれらしく見えます。元の記録を確かめます。',
      引用: '「〜と書いてあります」という引用も作れてしまいます。その説明書を開いて確かめます。',
      法律: '本当のこともありますが、まちがっていたら困るので出典を聞きます。',
    }
    const found = new Set<number>()
    const total = BIKE.filter((p) => p.risk).length
    const marked = new Map<number, HTMLElement>()
    const markPart = (i: number, button: HTMLButtonElement) => {
      if (marked.has(i)) return
      const risk = BIKE[i].risk
      const tag = el('span', `tag inline ${risk ? 'bad' : 'plain'}`, risk ? `出典は？(${risk})` : '一般的な話')
      button.classList.add(risk ? 'flag' : 'plain')
      button.after(tag)
      marked.set(i, tag)
      if (risk) found.add(i)
    }
    const offer = () =>
      setControls(
        [found.size === total ? nextButton('まとめへ') : { label: '答えを見る', run: showAll, quiet: true, wide: true }],
        `見つけた所: ${found.size} / ${total}`,
      )
    const buttons = BIKE.map((part, i) => {
      const b = el('button', 'part')
      b.type = 'button'
      b.innerHTML = keep(part.text)
      b.onclick = () => {
        markPart(i, b)
        say(part.risk ? `${verdict(true)}${REASON[part.risk]}` : `${verdict(false)}どの自転車にも言える一般的な話です。まちがっていても困りにくいので、先に名前や数字を確かめます。`)
        offer()
      }
      return b
    })
    text.append(...buttons)
    const showAll = () => {
      buttons.forEach((b, i) => markPart(i, b))
      say('<b class="answer-tag">答え</b>名前、数字、引用、法律の4つです。まちがっていたら困るうえに、それらしく作れてしまう所です。')
      offer()
    }
    offer()
  },

  /* 7. まとめ */
  () => {
    setup()
    setMission(MISSION.ending)
    ending.hidden = false
    ending.innerHTML = `<q>「その名前と数字の、出典はどこですか？」</q>
      <ul>
        <li>文章を作る AI(${term('llm', 'LLM')})は、続きとしてありそうな言葉を1つずつ選んで文を作ります。</li>
        <li>知らないことでも、ありそうな答えができてしまいます。言い方はいつもと同じ、自信のある形です。</li>
        <li>資料を渡したり調べさせたりすると減りますが、なくなりはしません。</li>
        <li>名前、数字、引用、法律は出典を聞き、その出典を自分で開いて確かめます。</li>
      </ul>`
    more.hidden = false
    const top = document.createElement('a')
    top.href = '../../index.html'
    top.textContent = 'トップへもどる'
    controls.append(top)
  },
])

flow.go(0)
