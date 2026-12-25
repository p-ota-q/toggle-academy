import { $, calm } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { open, press, redraw, tellerOf, type Teller } from './model.ts'
import { quiz, reactState, vuePlain, vueRef } from './programs.ts'
import { Stage } from './stage.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const picture = $('#picture')
const summary = $('#summary')
const more = $<HTMLDetailsElement>('#more')
const tap = $<HTMLButtonElement>('#tap')
const stage = new Stage($<SVGSVGElement>('#stage'), $('#code'), tap)

addTerms({
  vue: {
    title: 'Vue',
    body: '<p>画面を作るための道具(フレームワーク)の1つです。値と、動きと、画面の形(テンプレート)を、1つの部品にまとめて書きます。</p>',
  },
  react: {
    title: 'React',
    body: '<p>画面を作るための道具の1つです。画面の部品を、画面の形を返す「関数」として書きます。Vue とは、値の変化を画面に伝える仕組みが違います。</p>',
  },
  render: {
    title: '画面を描く',
    body: '<p>値を読んで画面の形を作り、実際の画面に出すことです。英語では render(レンダー)と言います。</p><p><strong>描いたあとに値が変わっても、描き直すまで、画面は前のままです。</strong>画面が、変数をずっと見ているわけではありません。</p>',
  },
  ref: {
    title: 'ref',
    body: '<p>Vue で、値を入れておく箱です。中身は <code>count.value</code> で読み書きします。</p><p>ふつうの変数は、読まれても書かれても、だれにも分かりません。ref の箱は、<strong>読まれたら「だれが読んだか」を覚え、書かれたら、その相手に知らせます。</strong></p>',
  },
  state: {
    title: 'state(状態)',
    body: '<p>React に預けておく値です。<code>useState(0)</code> と書くと、その回の値と、次の値を頼む関数(<code>setCount</code> など)の2つが返ってきます。</p><p>値を持っているのは React です。部品の関数は、呼ばれるたびに、その回の値を受け取ります。</p>',
  },
})

interface Action { label: string; run(): void; style?: string }
let buttons: HTMLButtonElement[] = []
/** ask は、ボタンのすぐ上に置く問い。絵とボタンの名前だけでは伝わらないときだけ書く */
function setControls(actions: Action[], ask = '') {
  buttons = actions.map(({ label, run, style = '' }) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.className = style
    b.onclick = run
    return b
  })
  controls.replaceChildren(...(ask ? [Object.assign(document.createElement('p'), { className: 'ask', textContent: ask })] : []), ...buttons)
}
/** 動いているあいだは押せない。並びは変えない(画面が跳ばないように) */
const lock = (locked: boolean) => buttons.forEach((b) => (b.disabled = locked))

/** 「＋1」を押すたびの動き。下のボタンでも、絵の中の画面のボタンでも同じ */
let onTap: (() => void) | null = null
tap.addEventListener('click', () => onTap?.())

const flow = createScenes([sceneStuck, sceneWhatNeeded, sceneRef, sceneState, sceneQuiz, sceneEnd], {
  onEnter: () => {
    closeTerms()
    onTap = null
    voice.textContent = ''
    controls.replaceChildren()
    buttons = []
    picture.hidden = false
    summary.hidden = true
    more.hidden = true
    more.open = false
    scrollTo({ top: 0 })
  },
})

/** アプリを開く操作。開いたら then へ */
function offerOpen(alive: Alive, then: () => void) {
  stage.light('phone')
  setControls([{
    label: 'アプリを開く',
    run: async () => {
      lock(true)
      stage.light(null)
      if (await stage.play(open(stage.world), alive)) then()
    },
  }])
}

/** ＋1 を押せるようにする。押すたびに after(押した回数) を呼ぶ。extra は横に並べるボタン */
function offerPress(alive: Alive, after: (times: number) => Action[]) {
  let times = 0
  const show = (extra: Action[]) => {
    setControls([{ label: `${stage.setup?.button} を押す`, run: go }, ...extra])
    stage.light('button')
  }
  const go = async () => {
    if (tap.disabled) return
    lock(true)
    stage.light(null)
    if (!(await stage.play(press(stage.world, 1), alive))) return
    times += 1
    show(after(times))
  }
  onTap = () => void go()
  show([])
}

/* 1. ふつうの変数を増やしても、画面は 0 のまま */
function sceneStuck(alive: Alive) {
  stage.build(vuePlain)
  mission.innerHTML = `数をかぞえるアプリを、${term('vue', 'Vue')} で作りました。アプリを開いてください。`
  offerOpen(alive, () => {
    mission.textContent = '画面の「＋1」を3回押して、count と画面の数を見くらべてください。'
    offerPress(alive, (times) => {
      if (times < 3) return []
      mission.textContent = 'プログラムの中の count は増えているのに、画面は変わりません。'
      return [{ label: 'なぜ、変わらないの？', run: flow.next }]
    })
  })
}

/* 2. 画面が変わるには、何が起きればよいか */
function sceneWhatNeeded(alive: Alive) {
  stage.build(vuePlain)
  stage.settle({ stored: 3, screen: 0, draws: 1 })
  mission.innerHTML = `画面を${term('render', '描く')}係が写したのは、0 でした。画面に今の count が出るには、何が起きればよいでしょう。`
  let misses = 0
  const ask = () =>
    setControls([
      { label: 'count を増やす', run: () => void more() },
      { label: 'しばらく待つ', run: () => void waitAWhile() },
      { label: '画面をもう一度描く', run: () => void draw('') },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void draw('答えは「画面をもう一度描く」です。') }] : []),
    ])
  const start = () => {
    voice.textContent = ''
    lock(true)
  }
  const miss = (why: string) => {
    misses += 1
    voice.innerHTML = `${verdict(false)}${why}`
    ask()
  }
  async function more() {
    start()
    if (!(await stage.play(press(stage.world, 1), alive))) return
    miss(`count が増えるだけです。画面は、描いたときに写した 0 のままです。`)
  }
  async function waitAWhile() {
    start()
    // 動きを減らしているときは、待たずに「3秒たった」ところを見せる(W31)
    for (let s = calm ? 3 : 1; s <= 3; s++) {
      stage.clock(s)
      if (!(await sleep(calm ? 0 : 500, alive))) return
    }
    miss('画面は、自分から count を見に来ません。何秒待っても、0 のままです。')
  }
  async function draw(lead: string) {
    start()
    if (lead) voice.textContent = lead
    if (!(await stage.play(redraw(stage.world), alive))) return
    voice.innerHTML = `${lead || verdict(true)}画面は、描いたときに count を読んで写すだけです。値が変わったら、だれかが「描き直して」と知らせる必要があります。`
    setControls([{ label: 'だれが知らせるの？', run: flow.next }])
  }
  ask()
}

/* 3. Vue の ref: 読んだ係を覚えていて、書かれたら知らせる */
function sceneRef(alive: Alive) {
  stage.build(vueRef)
  mission.innerHTML = `count を ${term('ref', 'ref')} の箱に入れました。アプリを開いて、描くときに何が起きるか見てください。`
  offerOpen(alive, () => {
    voice.textContent = 'ref の箱は、描くときに自分を読んだ係を覚えます。'
    mission.textContent = '「＋1」を押して、何が起きるか見てください。'
    offerPress(alive, () => {
      voice.textContent = '.value に書くと、ref の箱が、読んだ係に「変わりました」と知らせます。知らされた係が、描き直します。'
      return [{ label: 'React では？', run: flow.next }]
    })
  })
}

/* 4. React の state: set の関数で頼むと、React が関数をもう一度呼ぶ */
function sceneState(alive: Alive) {
  stage.build(reactState)
  mission.innerHTML = `${term('react', 'React')} では、値を React に預けます(${term('state', 'state')})。アプリを開いてください。`
  offerOpen(alive, () => {
    voice.textContent = 'React が関数を呼び、関数はその回の count を受け取って、画面の形を返します。'
    mission.textContent = '「＋1」を押して、だれが何をするか見てください。'
    offerPress(alive, () => {
      voice.textContent = 'setCount で次の値を頼むと、React が値を書きかえて、関数をもう一度呼びます。'
      return [{ label: '問題へ', run: flow.next }]
    })
  })
}

/* 5. 初めて見るコードで、だれが画面に知らせるかを見分ける */
const CHOICES: { teller: Teller; label: string }[] = [
  { teller: 'ref', label: 'ref が知らせる' },
  { teller: 'react', label: 'set で頼む' },
  { teller: 'nobody', label: 'だれも知らせない' },
]
/** 答えごとの理由。正解の理由は、答えを見たときにも出す */
const REASONS: Record<Teller, string>[] = [
  {
    nobody: 'seats はふつうの変数なので、だれも React に知らせません。もし描き直されても、関数の最初の <code>let seats = 10</code> から作り直されて、10 に戻ります。',
    ref: 'ref は Vue の箱です。このコードには、ref も set の関数もありません。',
    react: 'React のコードでも、set の関数を呼ばなければ、React は値が変わったことを知りません。',
  },
  {
    ref: '<code>ref(10)</code> の箱は、描くときに読んだ係を覚えていて、<code>.value</code> に書かれると知らせます。',
    react: 'これは Vue の ref です。頼む関数を呼ばなくても、<code>.value</code> に書いたときに、箱が自分で知らせます。',
    nobody: 'ref の箱は、<code>.value</code> に書かれると、読んだ係に知らせます。だから画面が 9 になりました。',
  },
  {
    react: 'setSeats で次の値を頼むと、React が関数をもう一度呼んで、描き直します。',
    ref: 'ref は Vue の箱です。React では、useState が返す setSeats で頼みます。',
    nobody: 'setSeats が、React に「次は 9 で」と頼んでいます。だから関数がもう一度呼ばれました。',
  },
]

function sceneQuiz(alive: Alive) {
  let at = 0
  let misses = 0
  let solved = false
  const ask = () => {
    const q = quiz[at]
    stage.build({ ...q.setup, veiled: true })
    mission.textContent = `問${at + 1}/3 AI が書いた予約画面です(${q.lead})。予約したことを、だれが画面に知らせますか？`
    choose()
  }
  const choose = () =>
    setControls([
      ...CHOICES.map(({ teller, label }) => ({ label, run: () => void answer(teller) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void answer(null) }] : []),
    ])
  /** 選んだ答えで、そのコードを本当に動かす。開いて描いてから、1回予約する */
  async function answer(picked: Teller | null) {
    voice.textContent = picked ? 'このコードで、アプリを開いて1回予約します。' : '答えを見るために、アプリを開いて1回予約します。'
    lock(true)
    stage.build({ ...quiz[at].setup, veiled: true })
    // 開くところは、すぐに結果の形にする。見てほしいのは、予約したあと
    open(stage.world)
    stage.settle({})
    if (!(await sleep(calm ? 0 : 400, alive))) return
    const beats = press(stage.world, -1)
    if (!(await stage.play(beats, alive))) return
    const right = tellerOf(beats)
    stage.unveil()
    const reasons = REASONS[at]
    if (picked === null || picked === right) {
      solved = true
      const name = CHOICES.find((c) => c.teller === right)!.label
      voice.innerHTML = `${picked ? verdict(true) : `答えは「${name}」です。`}${reasons[right]}`
      setControls([{ label: at < quiz.length - 1 ? '次の問い' : 'まとめ', run: nextQuestion }])
      return
    }
    misses += 1
    voice.innerHTML = `${verdict(false)}${reasons[picked]}`
    choose()
  }
  const nextQuestion = () => {
    if (!solved) return
    if (at === quiz.length - 1) return flow.next()
    at += 1
    misses = 0
    solved = false
    voice.textContent = ''
    ask()
  }
  ask()
}

/* 6. 持ち帰るのは、質問ひとつ */
function sceneEnd() {
  picture.hidden = true
  summary.hidden = false
  more.hidden = false
  mission.textContent = 'コードを書けなくても、これは聞けます。'
  const top = document.createElement('a')
  top.href = '../../index.html'
  top.textContent = 'トップへもどる'
  controls.append(top)
}

flow.go(0)
