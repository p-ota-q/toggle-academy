import { $, calm, el } from '../../shared/dom.ts'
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

/* ---- 言葉 ---- */

addTerms({
  genai: {
    title: '文章を作る AI(生成 AI)',
    body: '<p>質問や頼みに、文章で答える AI です。チャットで話しかけて使うものが多く、ChatGPT もその1つです。絵や音を作る AI も、まとめて「生成 AI」と呼びます。</p>',
  },
  llm: {
    title: 'LLM(大規模言語モデル)',
    body: '<p>ものすごくたくさんの文章を読んで、「この言葉の次には、どんな言葉が来やすいか」を学んだ仕組みです。文章を作る AI の中心にあります。</p><p>読んだ文章を、本棚のようにしまっているのではありません。答えるたびに、続きを1つずつ選んで作ります。</p>',
  },
  likely: {
    title: '次に来そうな言葉',
    body: '<p>AI が、次の言葉を選ぶときの候補です。棒が長いほど、続きとして来やすいと計算された言葉です。</p><p>ふつうのアプリの画面には出ません。このレッスンでは、中を見えるようにしています。</p>',
  },
  halluc: {
    title: 'ハルシネーション',
    body: '<p>AI が、本当ではないことを、本当らしく答えることです。英語で「幻覚」という意味です。</p><p>わざと、うそをついているのではありません。続きとしてありそうな言葉を選んだら、本当ではない文ができた、ということです。</p>',
  },
  material: {
    title: '資料',
    body: '<p>質問と一緒に、AI に読ませる文章です。AI は、その文章を、続きを選ぶ手がかりにします。AI に検索をさせて、見つけたページを読ませるのも、同じ仕組みです。</p>',
  },
  source: {
    title: '出典',
    body: '<p>その話が書いてある、元の場所です。本の名前とページ、資料の何行目、Web ページなど。</p><p>AI が答えた出典も、作られていることがあります。出典を聞いたら、自分で開いて、本当にそう書いてあるかを見ます。</p>',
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
}
let msgs: HTMLElement[] = []

/** 数字や英字のまとまりは、途中で折り返さない(W19) */
const keep = (text: string) => text.replace(/[A-Za-z0-9.-]+/g, (m) => `<span class="nw">${m}</span>`)

function setChat(list: Msg[]) {
  chat.hidden = false
  msgs = list.map((m) => {
    const box = el('div', `msg ${m.who}${m.past ? ' past' : ''}${m.later ? ' later' : ''}`)
    const who = el('span', 'who', m.who === 'ai' ? 'AI' : 'あなた')
    const bubble = el('p', 'bubble')
    bubble.innerHTML = m.pieces.map((p) => `<span class="piece${m.later ? ' later' : ''}">${keep(p)}</span>`).join('')
    box.append(who, bubble)
    return box
  })
  chat.replaceChildren(...msgs)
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
  const tag = el('span', `tag ${kind}`)
  tag.innerHTML = html
  msgs[m].append(tag)
}

const fujiPast = (): Msg[] => [
  { who: 'you', pieces: [FUJI_Q], past: true },
  { who: 'ai', pieces: FUJI.map((s) => s.candidates[s.pick].text), past: true },
]
const pieces = (steps: Step[]) => steps.map((s) => s.candidates[s.pick].text)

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
/** 主な操作は、親指の届く下に置く。ask は、ボタンのすぐ上に置く短い文 */
function setControls(actions: Action[], ask = '') {
  controls.replaceChildren(
    ...(ask ? [el('p', 'ask', ask)] : []),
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

/** 文を書きかえる。言葉の補足を開いていたら閉じる */
function say(top: string | null, bottom = '') {
  closeTerms()
  if (top !== null) mission.innerHTML = top
  voice.innerHTML = bottom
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
  say('', '')
  controls.replaceChildren()
  chat.replaceChildren()
  chat.hidden = true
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
    say(`${term('genai', '文章を作る AI')}に、聞きました。答えができるところを、1つずつ見ます。`)
    setChat([
      { who: 'you', pieces: [FUJI_Q] },
      { who: 'ai', pieces: pieces(FUJI), later: true },
    ])
    setStage()
    stepThrough(FUJI, 1, alive, () => {
      say(
        '答えは、棒の長い言葉を1つずつ選んで、つないだものでした。',
        `こうした AI を ${term('llm', 'LLM')} と呼びます。たくさんの文章から、「次に来やすい言葉」を学んだ仕組みです。`,
      )
      setControls([nextButton()])
    })
  },

  /* 2. どこにも、ほとんど書いていないことを聞く */
  (alive) => {
    setup()
    say('小さな町の時計台のことを聞きます。本にもネットにも、ほぼ書かれていない話です。')
    setChat([...fujiPast(), { who: 'you', pieces: [CLOCK_Q] }, { who: 'ai', pieces: pieces(CLOCK), later: true }])
    setStage()
    stepThrough(CLOCK, 3, alive, () => {
      say('年の棒は、どれも同じくらい。それでも、富士山と同じように言い切りました。')
      setControls([nextButton()])
    })
  },

  /* 3. 「1931年」は、どうやって決まったか */
  (alive) => {
    let solved = false
    const start = (side = '') => {
      setChat([...fujiPast(), { who: 'you', pieces: [CLOCK_Q] }, { who: 'ai', pieces: pieces(CLOCK) }])
      setStage(side)
      drawBars(CLOCK[0], { picked: CLOCK[0].pick, caption: '「1931年」を選んだときの棒' })
    }
    setup()
    say('答えの「1931年」は、どうやって決まったのでしょう？')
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
      say(null)
      why.hidden = true
      if (i === 0) {
        // 記録は、開かれていない。答えは、棒から選ばれただけ
        start('<div class="card record"><b>町の記録</b><span class="book" aria-hidden="true"></span><span class="stamp">開いていません</span></div>')
        drawBars(CLOCK[0], { picked: CLOCK[0].pick, mark: [CLOCK[0].pick], caption: '「1931年」を選んだときの棒' })
        say('AI は、記録を見ていません。', `${verdict(false)}読んだ文章から、続きとしてありそうな年を選んだだけです。`)
      } else if (i === 2) {
        // 「わかりません」も候補にあった。短かったので選ばれなかった
        start()
        const unknown = CLOCK[0].candidates.findIndex((c) => c.text === 'わかりません')
        drawBars(CLOCK[0], { picked: CLOCK[0].pick, mark: [unknown], caption: '「わかりません」も、候補の1つでした' })
        say('「わかりません」も、候補にありました。', `${verdict(false)}うそをつこうと決める所はありません。「わかりません」の棒が短く、選ばれなかっただけです。`)
      } else {
        // 同じくらいの棒の中から、もう一度選ぶ。ちがう年になっても、言い方は同じ
        start()
        show()
        if (!calm) {
          for (const at of [2, CLOCK_AGAIN]) {
            if (!(await pause(320, my, alive))) return
            drawBars(CLOCK[0], { picked: at, caption: 'もう一度、同じ質問をしました' })
          }
        } else drawBars(CLOCK[0], { picked: CLOCK_AGAIN, caption: 'もう一度、同じ質問をしました' })
        if (!stillMine(my, alive)) return
        setPiece(3, 0, CLOCK[0].candidates[CLOCK_AGAIN].text)
        tagMsg(3, 'もう一度聞いたら', 'info')
        solved = true
        say(
          `もう一度聞いたら、${CLOCK[0].candidates[CLOCK_AGAIN].text}になりました。`,
          `${mark(true, shown)}同じくらいの棒から選ぶので、聞くたびに変わることがあります。言い方は同じです。`,
        )
      }
      why.hidden = false
      show()
    }
    show()
  },

  /* 4. 本の名前を聞く。図書館で探すと、その本はない */
  (alive) => {
    setup()
    say('時計台のことが知りたくて、本の名前を聞きます。')
    setChat([{ who: 'you', pieces: [BOOK_Q] }, { who: 'ai', pieces: pieces(BOOK), later: true }])
    setStage()
    drawBars(BOOK[0])
    const search = () => {
      run += 1
      setStage(`<div class="card library"><b>町の図書館</b>
        <p class="field">本の名前で探す</p><p class="query">みなと町 時計台の百年</p><p class="zero">0 件</p>
        <p class="field">書いた人で探す</p><p class="query">海野しずく</p><p class="zero">0 件</p></div>`)
      drawBars(BOOK[2], { picked: BOOK[2].pick, mark: [BOOK[2].pick], caption: '本の名前の「百年』」の棒' })
      tagMsg(1, 'この本はありません', 'bad')
      say(
        'その本は、ありませんでした。書いた人も見つかりません。',
        `本の名前にありそうな言葉を、つないで作っていました。こうした答えを ${term('halluc', 'ハルシネーション')} と呼びます。`,
      )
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
          say('AI が、言葉を選んでいます。')
          if (!(await writeAll(BOOK, 1, my, alive))) return
          say('答えが出ました。本当にある本か、確かめます。')
          setControls([{ label: '町の図書館で探す', run: search, wide: true }])
        },
      },
    ])
  },

  /* 5. 資料を渡すと減る。でも、資料にないことは、また作る */
  (alive) => {
    const docCard = () => `<div class="card doc" id="doc"><b>町のしおり</b><span class="given-label">AI に渡しました</span><ol>${DOC.map((line) => `<li>${keep(line)}</li>`).join('')}
      <li class="missing" id="missing" hidden>設計した人は、書いていない</li></ol></div>`
    const list = (later: boolean): Msg[] => [
      { who: 'you', pieces: [DOC_Q1], later },
      { who: 'ai', pieces: pieces(DOC_A1), later },
      { who: 'you', pieces: [DOC_Q2], later },
      { who: 'ai', pieces: pieces(DOC_A2), later },
    ]
    setup()
    say(`今度は、町のしおり(${term('material', '資料')})を AI に渡してから聞きます。`)
    setChat(list(true))
    setStage(docCard())
    drawBars(null, { caption: 'まだ、何も聞いていません' })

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
        drawBars(DOC_A2[0], { picked: DOC_A2[0].pick, mark: [DOC_A2[0].pick], caption: '資料にない名前も、棒から選びました' })
        tagMsg(3, '資料にない', 'bad')
        say('「海野清さん」は、資料のどこにもありません。', `${verdict(false)}資料にないことは、また、ありそうな名前で埋めました。`)
      } else {
        $('#doc li').classList.add('used')
        tagMsg(1, `${term('source', '出典')}: しおりの1行目`, 'ok')
        tagMsg(3, '出典: なし', 'bad')
        solved = true
        say('資料を渡すと、作り話は減ります。でも、なくなりません。', `${mark(true, shown)}出典をたどると、資料から来た所と、作られた所が分かれます。`)
      }
      show()
    }
    setControls([
      {
        label: '資料を渡して、2つ聞く',
        wide: true,
        run: async () => {
          run += 1
          const my = run
          controls.replaceChildren()
          $('#doc').classList.add('given')
          say('資料を読ませて、1つ目を聞いています。')
          reveal(0)
          const used = (step: Step) => {
            if (step.candidates[step.pick].note) $('#doc li').classList.add('used')
          }
          if (!(await writeAll(DOC_A1, 1, my, alive, used))) return
          say('2つ目は、資料に書いていないことです。')
          reveal(2)
          $('#doc li').classList.remove('used')
          if (!calm && !(await pause(550, my, alive))) return
          if (!(await writeAll(DOC_A2, 3, my, alive))) return
          drawBars(DOC_A2[0], { picked: DOC_A2[0].pick, caption: '設計した人の名前の棒' })
          say('2つとも、同じ言い切りの答えが出ました。')
          show()
        },
      },
    ])
  },

  /* 6. 確かめないと危ない所を探す */
  () => {
    setup()
    say('この答えで、確かめないと危ない所を、全部タップしてください。')
    setChat([{ who: 'you', pieces: [BIKE_Q] }])
    const answerBox = el('div', 'msg ai')
    const text = el('p', 'bubble parts')
    answerBox.append(el('span', 'who', 'AI'), text)
    chat.append(answerBox)
    const REASON: Record<Risk, string> = {
      名前: '部品や本の名前は、ありそうな音をつないで作れます。本当にあるか確かめます。',
      数字: '「約3倍」のような数字は、どれもありそうに見えます。元の記録を確かめます。',
      引用: '「〜と書いてあります」も、それらしく作れます。その説明書を開いて確かめます。',
      法律: '本当のこともあります。それでも、まちがっていたら困るので、出典を聞きます。',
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
        say(null, part.risk ? `${verdict(true)}${REASON[part.risk]}` : `${verdict(false)}どの自転車にも言える、一般的な話です。まちがっていても困りにくいので、先に名前や数字を確かめます。`)
        offer()
      }
      return b
    })
    text.append(...buttons)
    const showAll = () => {
      buttons.forEach((b, i) => markPart(i, b))
      say(null, `<b class="answer-tag">答え</b>名前、数字、引用、法律の4つです。まちがっていたら困り、しかも、それらしく作れる所です。`)
      offer()
    }
    offer()
  },

  /* 7. まとめ */
  () => {
    setup()
    say('AI の答えを使う前に')
    ending.hidden = false
    ending.innerHTML = `<q>「その名前と数字の、出典はどこですか？」</q>
      <ul>
        <li>言葉を作る AI(${term('llm', 'LLM')})は、続きとしてありそうな言葉を1つずつ選んで、文を作ります。</li>
        <li>知らないことでも、ありそうな答えができます。言い方は、いつもの自信のある形です。</li>
        <li>資料を渡したり、調べさせたりすると減ります。でも、なくなりません。</li>
        <li>名前、数字、引用、法律は、出典を聞いて、その出典を自分で開いて確かめます。</li>
      </ul>`
    more.hidden = false
    const top = document.createElement('a')
    top.href = '../../index.html'
    top.textContent = 'トップへもどる'
    controls.append(top)
  },
])

flow.go(0)
