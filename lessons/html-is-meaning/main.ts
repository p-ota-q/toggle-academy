import { $, calm, el, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { NO_MORE, recipe, role, speak, toHtml, type Block } from './page.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const stage = $('#stage')
const phone = $('#phone')
const sample = $('#sample')
const gutter = $('#gutter')
const ring = $('#ring')
const speech = $('#speech')
const chips = $('#chips')
const ending = $('#ending')

/** 読み上げが1つの見出しにとどまる長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 320 : 950)

addTerms({
  reader: {
    title: '読み上げソフト',
    body: '<p>画面の文字を声で読み上げるソフトです。スクリーンリーダーとも呼びます。目の見えない人や見えにくい人が、パソコンでもスマホでも使います。</p><p>1行ずつ読むほか、見出しから見出しへ、リンクからリンクへと、読む場所を飛ばせます。</p>',
  },
  level: {
    title: '見出しのレベル',
    body: '<p>見出しが、ページの中のどの深さの章かを表す数です。レベル1がページ全体の題名、レベル2がその中の章、レベル3がさらにその中の小さな章です。</p>',
  },
  html: {
    title: 'HTML',
    body: '<p>ウェブページの中身と組み立てを書く言葉です。文章の部分ごとに、見出し、段落、一覧、リンクなどの役目をタグで決めます。</p><p>色や大きさなどの見た目は CSS、押したら開くなどの動きは JavaScript と、別の言葉で書くのが基本です。</p>',
  },
  tag: {
    title: 'タグ',
    body: '<p><code>&lt;h2&gt;材料&lt;/h2&gt;</code> のように、部分を始まりのタグと終わりのタグではさんで、その部分の役目を決めます。h1 と h2 は見出し、p は段落、ul と ol は一覧、a はリンクです。</p><p>タグそのものは画面に出ません。</p>',
  },
  css: {
    title: 'CSS',
    body: '<p>ページの見た目(文字の大きさ、色、並べ方など)を決める言葉です。HTML のタグはそのままで、見た目だけを変えられます。</p>',
  },
  div: {
    title: 'div',
    body: '<p>特に役目を持たないまとまりを作るタグです。見た目を付けるために使いますが、見出しや一覧のような意味は伝えません。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  listen: `目の見えない人は、${term('reader')}でページを聞きます。長いページでは、見出しから見出しへ飛んで、読みたい章を探します。`,
  tags: `このページは ${term('html')} で書かれています。画面には出ない部分を見てみましょう。`,
  redesign: `デザインを新しくしました。変えたのは ${term('css')} だけです。見出しから見出しへ飛ぶと、どこに止まるでしょう？`,
  lookalike: '別の人が作った、見た目がそっくりなページです。こちらでも、見出しから見出しへ飛んでみます。',
  find: 'タグが違うのは、どの部分でしょう？ 部分をタップして、タグを確かめてください。',
  fix: '「作り方」を h2 のタグに直して、もう一度、見出しから見出しへ飛んでみます。',
  stand: '「30分でできます」を、もっと目立たせてほしいと頼まれました。どう直しますか？',
  ending: '大きな文字を見かけたら、こう聞いてみてください。',
}
steadyText(mission, Object.values(MISSION))

const WAITING = 'まだ読み上げていません'
// 読み上げの声に出る文を全部渡して、声の場所の高さをそろえる
steadyText(speech, [WAITING, NO_MORE, ...['かんたんカレー', '30分でできます', '材料', '作り方'].map((text) => speak({ text, level: 2 }))])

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
/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34) */
const say = (text: string) => {
  closeTerms()
  voice.innerHTML = text
  // 背の低い画面では、理由の文が下の操作の裏に隠れる。見えるところまで、少しだけ送る(W27)
  if (text) requestAnimationFrame(() => voice.textContent && voice.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }))
}

/* ---------- 見本のページ ---------- */

/** 見本のページを、指定のタグで作り直す。design は CSS の見た目 */
function render(blocks: Block[], design: 'a' | 'b' = 'a') {
  sample.className = `sample ${design}`
  sample.innerHTML = toHtml(blocks)
  // 見本の中のリンクは、レッスンの外へは行かない
  sample.querySelectorAll('a').forEach((a) => (a.onclick = (e) => e.preventDefault()))
  gutter.replaceChildren()
  ring.hidden = true
  ring.classList.remove('end')
  speech.textContent = WAITING
  speech.classList.add('idle')
  chips.replaceChildren()
}
const part = (key: Block['key']) => $(`[data-key="${key}"]`, sample)

/** 部分の場所を、見本のページの中での位置で返す */
function place(e: HTMLElement) {
  const p = phone.getBoundingClientRect()
  const r = e.getBoundingClientRect()
  return { top: r.top - p.top, left: r.left - p.left, width: r.width, height: r.height }
}

/** 部分の右に、タグと役目の札を出す */
function badge(b: Block, heading = /^h[1-6]$/.test(b.tag)) {
  const at = place(part(b.key))
  const r = role(b)
  const tag = document.createElement('span')
  tag.className = `badge${heading ? ' heading' : ''}${r.tag === 'div' ? ' none' : ''}`
  tag.dataset.for = b.key
  tag.innerHTML = `<code>${r.tag}</code>${r.name}`
  tag.style.top = `${at.top + at.height / 2}px`
  gutter.querySelector(`[data-for="${b.key}"]`)?.remove()
  gutter.append(tag)
  return tag
}
function badges(blocks: Block[]) {
  for (const b of blocks) badge(b)
}

/** 読み上げソフトで、見出しから見出しへ飛ぶ。見出しは、今のページの中の本物の h1〜h6 から探す */
async function jump(alive: Alive) {
  chips.replaceChildren()
  ring.classList.remove('end')
  const found = [...sample.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')]
  for (const h of found) {
    const at = place(h)
    ring.style.top = `${at.top - 4}px`
    ring.style.left = `${at.left - 5}px`
    ring.style.width = `${at.width + 10}px`
    ring.style.height = `${at.height + 8}px`
    ring.hidden = false
    const heading = { text: h.textContent ?? '', level: Number(h.tagName.slice(1)) }
    speech.classList.remove('idle')
    speech.textContent = speak(heading)
    const chip = document.createElement('li')
    // 見出しの文字は、ページから読んだ文字なので、HTML としてではなく文字として入れる
    chip.append(el('code', '', h.tagName.toLowerCase()), heading.text)
    chips.append(chip)
    if (!(await sleep(beat(), alive))) return false
  }
  // 最後の見出しの先には、もう見出しがない。読み上げソフトはそう告げて、最後の見出しにとどまる
  ring.classList.add('end')
  speech.textContent = NO_MORE
  return sleep(beat() / 2, alive)
}

/* ---------- 場面 ---------- */

/** 1. 読み上げソフトで、見出しから見出しへ飛ぶ */
function sceneListen(alive: Alive) {
  render(recipe())
  mission.innerHTML = MISSION.listen
  setControls({
    label: '見出しから見出しへ飛ぶ',
    run: async () => {
      setControls()
      if (!(await jump(alive))) return
      say(`声の${term('level', '「レベル」')}は、何段目の章かを表します。こうして章の名前を順に聞いて、読みたいところを探します。`)
      setControls({ label: '見出しの見つけ方を見る', run: () => flow.next() })
    },
  })
}

/** 2. 画面に出ない HTML のタグを見る */
function sceneTags(alive: Alive) {
  const page = recipe()
  render(page)
  mission.innerHTML = MISSION.tags
  setControls({
    label: 'HTML のタグを見る',
    run: async () => {
      setControls()
      for (const b of page) {
        badge(b)
        if (!(await sleep(calm ? 40 : 160, alive))) return
      }
      say(`HTML では、部分ごとに見出し、段落、一覧などの役目を${term('tag')}で書きます。読み上げソフトが止まったのは、見出しのタグ(h1、h2)の場所でした。`)
      setControls({ label: 'デザインを変えてみる', run: () => flow.next() })
    },
  })
}

interface Option {
  label: string
  right: boolean
  why: string
}

/** 3. CSS だけを変えて、見た目を新しくする。見出しはタグで決まるので、止まる場所は変わらない */
function sceneRedesign(alive: Alive) {
  const page = recipe()
  render(page, 'b')
  mission.innerHTML = MISSION.redesign
  const options: Option[] = [
    { label: '「30分でできます」', right: false, why: '文字が大きくなっても、タグは p(段落)のままなので止まりません。' },
    { label: '前と同じ場所', right: true, why: 'CSS で見た目を変えても、HTML のタグはそのままです。読み上げソフトは、見た目ではなくタグを見ています。' },
    { label: 'どこにも止まらない', right: false, why: '小さく見えても、タグは h1 と h2 のままなので止まります。' },
  ]
  const choose = async (o: Option) => {
    setControls()
    say('')
    render(page, 'b')
    if (!(await jump(alive))) return
    badges(page)
    say(`${verdict(o.right)}${o.why}`)
    const go = { label: '別の人のページ', run: () => flow.next() }
    if (o.right) setControls(go)
    else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go)
  }
  setControls(...options.map((o) => ({ label: o.label, run: () => void choose(o) })))
}

/** 4. 見た目がそっくりなのに、「作り方」だけ div で大きくしたページ。読み上げでは章が1つ消える */
function sceneLookalike(alive: Alive) {
  let page = recipe({ stepsHead: 'div' })
  render(page)
  mission.textContent = MISSION.lookalike
  let misses = 0
  let solved = false

  const why: Partial<Record<Block['key'], string>> = {
    title: '「かんたんカレー」は h1 の見出しで、最初に止まっていました。',
    catch: 'これは p の段落です。もともと見出しではないので、止まらないのが正しい部分です。',
    'materials-head': '「材料」は h2 の見出しで、ちゃんと止まっていました。',
    materials: 'これは ul の一覧です。一覧は、見出しから見出しへ飛ぶときの止まり先ではありません。',
    steps: 'これは ol の一覧です。一覧は、見出しから見出しへ飛ぶときの止まり先ではありません。',
    print: 'これは a のリンクです。リンクは、見出しから見出しへ飛ぶときの止まり先ではありません。',
  }

  /** 部分ごとに、タップしてタグを見るボタンを重ねる。探すこと自体が学びなので、絵の中を直接タップする */
  const targets = () => {
    for (const b of page) {
      const at = place(part(b.key))
      const t = document.createElement('button')
      t.type = 'button'
      t.className = 'probe'
      t.dataset.for = b.key
      const name = b.text ?? b.link ?? (b.key === 'materials' ? '材料の一覧' : '作り方の一覧')
      t.innerHTML = `<span class="mark" aria-hidden="true">?</span><span class="visually-hidden">「${name}」のタグを見る</span>`
      t.style.top = `${at.top - 1}px`
      t.style.height = `${Math.max(at.height + 2, 28)}px`
      t.onclick = () => pick(b, false)
      phone.append(t)
    }
  }
  const clearTargets = () => phone.querySelectorAll('.probe').forEach((t) => t.remove())
  const choices = () => setControls(...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => pick(page[4], true) }] : []))

  const pick = (b: Block, reveal: boolean) => {
    if (solved) return
    phone.querySelectorAll('.probe').forEach((t) => {
      const mine = t.getAttribute('data-for') === b.key
      t.classList.toggle('picked', mine)
      if (mine) t.classList.add('revealed')
    })
    const shown = badge(b)
    if (b.key === 'steps-head') {
      solved = true
      mission.textContent = MISSION.fix
      shown.classList.add('answer')
      phone.querySelectorAll<HTMLButtonElement>('.probe').forEach((t) => (t.disabled = true))
      say(
        `${reveal ? '答えは「作り方」でした。' : verdict(true)}「作り方」は ${term('div')} に CSS で大きな文字を付けただけでした。見出しのタグではないので、読み上げソフトには章の分け目が伝わりません。`,
      )
      setControls({ label: 'h2 に直して飛ぶ', run: () => void fix() })
      return
    }
    misses += 1
    say(`${verdict(false)}${why[b.key]}`)
    choices()
  }

  const fix = async () => {
    setControls()
    say('')
    clearTargets()
    page = recipe()
    render(page)
    part('steps-head').classList.add('fixed')
    badge(page[4])
    if (!(await jump(alive))) return
    say('見た目は変わらないまま、タグを直しただけで「作り方」が見出しとして伝わりました。')
    setControls({ label: '目立たせたいときは', run: () => flow.next() })
  }

  setControls({
    label: '見出しから見出しへ飛ぶ',
    run: async () => {
      setControls()
      if (!(await jump(alive))) return
      say('「作り方」も大きな文字なのに、止まりませんでした。')
      mission.textContent = MISSION.find
      targets()
      choices()
    },
  })
}

/** 5. 目立たせたいだけで h2 を付けると、章が1つ増える */
function sceneStandOut(alive: Alive) {
  render(recipe())
  mission.textContent = MISSION.stand
  const options: (Option & { as: 'h2' | 'big' })[] = [
    { label: 'h2 のタグにする', as: 'h2', right: false, why: '目立ちましたが、読み上げでは「30分でできます」が材料や作り方と同じ章の見出しになりました。' },
    { label: 'CSS で文字を大きくする', as: 'big', right: true, why: '同じように大きく見えて、見出しは前と同じ3つのままです。見た目は CSS で変えます。' },
  ]
  const choose = async (o: (typeof options)[number]) => {
    setControls()
    say('')
    const page = recipe({ catchAs: o.as })
    render(page)
    part('catch').classList.add('changed')
    badge(page[1])
    if (!(await jump(alive))) return
    say(`${verdict(o.right)}${o.why}`)
    const go = { label: 'まとめ', run: () => flow.next() }
    if (o.right) setControls(go)
    else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go)
  }
  setControls(...options.map((o) => ({ label: o.label, run: () => void choose(o) })))
}

/** 6. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  stage.hidden = true
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneListen, sceneTags, sceneRedesign, sceneLookalike, sceneStandOut, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    stage.hidden = false
    ending.hidden = true
    phone.querySelectorAll('.probe').forEach((t) => t.remove())
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
