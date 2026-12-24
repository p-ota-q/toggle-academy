import { $, calm } from '../../shared/dom.ts'
import { clearHints } from '../../shared/hint.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { verdict } from '../../shared/verdict.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { NEW, OLD, ruleCode, screens, type Line, type Screen } from './screens.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const cards = $('#cards')
const ruleSlot = $('#rule')
const threads = $<SVGSVGElement>('#threads')
const sheet = $<HTMLDialogElement>('#sheet')
const date = $('#date')

const ruleUsers = screens.filter((s) => s.usesRule)

let split = false // 決まりを外に出してあるか
let editable = false // 仕様変更が来て、直してよいときか
let shown: Screen[] = []
let changed = new Set<string>() // 数を直した場所
let opened = new Set<string>()
let lastOpened = ''

/** 上に場面の目的、下にその場の様子。どちらも言葉の補足(term)を入れられる */
const say = (m: string, v = '') => {
  closeTerms()
  mission.innerHTML = m
  voice.innerHTML = v
}

addTerms({
  spec: {
    title: '仕様変更',
    body: '<p>アプリの決まり(仕様)を、作ったあとで変えることです。値段、条件、表示の文言など、実際の開発では何度も起きます。</p>',
  },
  place: {
    title: '決まりを1か所に置く',
    body: '<p>「5,000円以上で送料無料」という決まりを、定数や関数として1か所に書き、ほかの画面はそれを呼び出して使う書き方です。決まりが変わったら、その1か所を直せば、使っている画面すべてに届きます。</p>',
  },
})
/** quiet は、主な操作の横に置く控えめな操作(もう一度、答えを見る など) */
function setControl(label?: string, run?: () => void, quiet?: { label: string; run: () => void }) {
  document.querySelectorAll('.panel .ask').forEach((a) => a.remove())
  controls.replaceChildren()
  if (quiet) {
    const q = document.createElement('button')
    q.type = 'button'
    q.className = 'quiet'
    q.textContent = quiet.label
    q.onclick = quiet.run
    controls.append(q)
  }
  if (!label) return
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = label
  b.onclick = () => run?.()
  controls.append(b)
}

/** カードを開いて裏のコードを見るまでは、先へ進めない */
let onClose = () => {}
// 見る操作も、親指の届く下に置く。どのカードを開くかは、絵の中で光らせる。カードを直接タップしてもよい
const pressAfterLooking = (label: string, s: Screen, run: () => void) => {
  setControl(label, run)
  const button = $<HTMLButtonElement>('button', controls)
  button.disabled = true
  const look = document.createElement('button')
  look.type = 'button'
  look.textContent = `${s.name}の裏側を見る`
  look.onclick = () => openCode(s.id, s.name, split ? s.shared : s.direct)
  controls.prepend(look)
  cardOf(s).classList.add('nudge')
  onClose = () => {
    if (!opened.has(s.id)) return
    onClose = () => {}
    look.remove()
    button.disabled = false
    cardOf(s).classList.remove('nudge')
    voice.textContent = '裏側では、5000 という数が直接書かれていました。では、1か月進めます。'
  }
}

const limitOf = (s: Screen) => (changed.has(split && s.usesRule ? 'rule' : s.id) ? NEW : OLD)
const cardOf = (s: Screen) => $(`[data-id="${s.id}"]`, cards)

function setDate(month: number) {
  date.textContent = month ? `${month}か月後` : '1日目'
  date.classList.remove('pop')
  requestAnimationFrame(() => date.classList.add('pop'))
}

function addScreens(month: number, animate = true) {
  setDate(month)
  screens
    .filter((s) => s.month === month)
    .forEach((s, i) => {
      const card = document.createElement('button')
      card.type = 'button'
      card.className = 'card'
      card.dataset.id = s.id
      if (animate) card.style.animationDelay = `${i * 150}ms`
      else card.style.animation = 'none'
      card.innerHTML = `<span class="name">${s.name}</span><span class="view"></span>`
      card.setAttribute('aria-describedby', 'voice')
      card.onclick = () => openCode(s.id, s.name, split ? s.shared : s.direct)
      cards.append(card)
      shown.push(s)
      draw(s)
    })
  drawThreads()
}

function draw(s: Screen) {
  $('.view', cardOf(s)).innerHTML = s.view(limitOf(s))
}

function openCode(id: string, name: string, lines: Line[]) {
  opened.add(id)
  lastOpened = id
  $('#sheet-title').textContent = `${name}の裏側`
  const hint = $('#hint')
  hint.textContent = editable ? '直す行をタップ。関係なければ、そのまま戻します。' : ''
  $('#code').replaceChildren(
    ...lines.map((line) => {
      const row = document.createElement('button')
      row.type = 'button'
      const show = () => {
        const on = Boolean(line.edit) && changed.has(id)
        row.textContent = on && line.edit ? line.text.replace(line.edit.from, line.edit.to) : line.text
        row.classList.toggle('changed', on)
      }
      show()
      row.disabled = !editable
      row.onclick = () => {
        if (!line.edit) {
          row.classList.remove('no')
          requestAnimationFrame(() => row.classList.add('no'))
          hint.textContent = 'この行に、変える数はなさそうです。'
          return
        }
        if (changed.has(id)) changed.delete(id)
        else changed.add(id)
        show()
        hint.textContent = changed.has(id) ? `${line.edit.from} を ${line.edit.to} に変えました。もう一度タップで元に戻せます。` : '元に戻しました。'
      }
      return row
    }),
  )
  sheet.showModal()
}
$('#close').onclick = () => sheet.close()
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) sheet.close()
})
let whenClosed = () => {}
sheet.addEventListener('close', () => {
  if (split) whenClosed()
  else shown.forEach(draw)
  onClose()
})

/* 決まりの置き場所から、使っている画面へ線をのばす */
function drawThreads(pulse = false) {
  threads.querySelectorAll(pulse ? '.pulse' : 'path').forEach((p) => p.remove())
  const source = ruleSlot.firstElementChild as HTMLElement | null
  if (!split || !source) return
  const box = threads.getBoundingClientRect()
  const from = source.getBoundingClientRect()
  const x = box.width / 2
  for (const s of shown.filter((s) => s.usesRule)) {
    const card = cardOf(s)
    const left = card.offsetLeft < x
    const y = card.offsetTop + card.offsetHeight / 2
    const edge = left ? card.offsetLeft + card.offsetWidth : card.offsetLeft
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', `M${x} ${from.bottom - box.top}V${y}H${edge}`)
    path.setAttribute('pathLength', '1')
    if (pulse) path.setAttribute('class', 'pulse')
    threads.append(path)
  }
}
addEventListener('resize', () => drawThreads())

function clearBoard() {
  cards.replaceChildren()
  ruleSlot.replaceChildren()
  threads.replaceChildren()
  shown = []
  changed = new Set()
  opened = new Set()
  editable = false
}

/** 公開して、4,200円のお客さんに全部の画面を見てもらう */
async function publish(alive: Alive) {
  editable = false
  setControl()
  cards.querySelectorAll<HTMLButtonElement>('.card').forEach((c) => (c.disabled = true))
  say('公開しました。4,200円の買い物をしたお客さんが、画面を見ていきます。')
  for (const s of shown) {
    const card = cardOf(s)
    const right = s.usesRule ? limitOf(s) === NEW : limitOf(s) === OLD
    card.classList.add('visiting')
    if (!(await sleep(calm ? 200 : 550, alive))) return false
    card.classList.remove('visiting')
    card.classList.add(right ? 'right' : 'wrong')
    if (!(await sleep(150, alive))) return false
  }
  return true
}

/** それぞれの画面に、直接書かれていた数を表に出す */
function xray() {
  for (const s of shown) {
    if (!s.usesRule && !changed.has(s.id)) continue
    const edit = s.direct.find((l) => l.edit)?.edit
    if (!edit) continue
    const spot = document.createElement('span')
    const right = s.usesRule === changed.has(s.id)
    spot.className = right ? 'spot' : 'spot bad'
    spot.textContent = changed.has(s.id) ? edit.to : edit.from
    cardOf(s).append(spot)
  }
}

/** その月までの画面を並べ直す。最後の月だけ、カードが出てくる動きを見せる */
function rebuild(month: number) {
  clearBoard()
  for (let m = 0; m <= month; m++) addScreens(m, m === month)
}

let ruleButton: HTMLButtonElement | null = null
const drawRule = () => {
  if (ruleButton) ruleButton.innerHTML = `送料の決まり<br><b>${changed.has('rule') ? NEW : OLD}</b> 円以上で無料`
}
function makeRule() {
  ruleButton = document.createElement('button')
  ruleButton.type = 'button'
  drawRule()
  ruleButton.onclick = () => openCode('rule', '送料の決まり', ruleCode)
  ruleSlot.append(ruleButton)
}

const ending = $('#ending')

const flow = createScenes(
  [
    /* 1日目。カートに直接書く。裏のコードを必ず一度見てもらう */
    () => {
      split = false
      rebuild(0)
      say(
        'カートの画面に「5,000円以上で送料無料」と直接書きました。ちゃんと動きます。カードの裏側の、コードを見てみましょう。',
      )
      pressAfterLooking('1か月進める', screens[0], flow.next)
    },
    /* 1か月後 */
    () => {
      split = false
      rebuild(1)
      say('ほかの画面にも、送料を出したくなりました。', 'カートの書き方をまねれば、すぐ完成です。')
      setControl('もう1か月進める', flow.next)
    },
    /* 2か月後 */
    () => {
      split = false
      rebuild(2)
      say('メールにも。マイページもできました。', 'アプリは順調に育っています。')
      setControl('もう1か月進める', flow.next)
    },
    /* 3か月後。仕様変更を、直接書いた世界で直す */
    (alive) => {
      split = false
      rebuild(3)
      editable = true
      say(
        `${term('spec')}です。「4,000円以上で送料無料」になりました。カードを開いて、送料の数を直してください。`,
        'どこに何か所あるかは、だれも覚えていません。',
      )
      // 1枚も開かずに公開されないよう、最初のカードを開くまでは押せない
      setControl('直し終わった。公開する', () => void finish())
      const button = $<HTMLButtonElement>('button', controls)
      button.disabled = true
      onClose = () => {
        if (opened.size) button.disabled = false
      }
      const finish = async () => {
        const looked = opened.size
        const missed = ruleUsers.filter((s) => !changed.has(s.id)).length
        const brokeOther = changed.has('mypage')
        if (!(await publish(alive))) return
        xray()
        const results = [
          missed && `${missed}か所、直しもれ。`,
          brokeOther && '会員ランクの 5000 は、送料と関係のない数でした。',
        ].filter(Boolean)
        if (results.length) say(verdict(false) + results.join(''), '同じ決まりが5か所に散っていて、1つは「4999」と書かれていました。')
        else say(`${verdict(true)}全部直せました。お見事です。`, `でも、${looked}画面を開いて探しました。次の変更でも、また同じ探し物です。`)
        // 外したときは、同じ3か月後でもう一度探せる。先へ進む道も残す
        setControl('1日目にもどって、やり直す', flow.next, results.length ? { label: 'もう一度探す', run: () => flow.go(3) } : undefined)
      }
    },
    /* もう一度1日目。決まりを外に出す */
    (alive) => {
      split = false
      rebuild(0)
      say('1日目にもどりました。まだ、カートだけです。', `送料の決まりを、画面の中ではなく、${term('place', '外の1か所')}に置いてみます。`)
      setControl('決まりを外に出す', async () => {
        split = true
        setControl()
        makeRule()
        if (!(await sleep(700, alive))) return
        drawThreads()
        say('カートは、決まりを聞きに行くだけになりました。', 'カードを開くと、もう 5000 とは書いてありません。')
        setControl('3か月進める', flow.next)
      })
    },
    /* 3か月後。決まりが1か所にある世界で、同じ仕様変更を直す */
    async (alive) => {
      split = true
      rebuild(0)
      makeRule()
      drawThreads()
      say('決まりを1か所に置いたまま、画面が増えていきます。')
      for (const month of [1, 2, 3]) {
        addScreens(month)
        if (!(await sleep(850, alive))) return
      }
      editable = true
      say(`${term('spec')}です。「4,000円以上で送料無料」になりました。`, 'どこを直せばいいでしょう？')
      const mypage = screens.find((s) => s.id === 'mypage')!
      // 外したあとは、答えを見る道を出す。決まりの裏側を開いて、直す行を示す
      const offerAnswer = () =>
        setControl('答えを見る', () => {
          openCode('rule', '送料の決まり', ruleCode)
          $('#hint').textContent = '送料の決まりは、ここ1か所だけです。数の行をタップして直します。'
        })
      const done = await new Promise<boolean>((resolve) => {
        whenClosed = () => {
          if (!alive()) return resolve(false)
          drawRule()
          if (changed.has('rule')) {
            voice.textContent = ''
            setControl()
            return resolve(true)
          }
          if (changed.has('mypage')) {
            // 直したら何が起きるかを見せてから、元に戻す
            draw(mypage)
            cardOf(mypage).classList.add('wrong')
            voice.innerHTML = `${verdict(false)}それは会員ランクの数です。4,200ポイントの人が、金会員になってしまいました。元に戻します。`
            void sleep(1600, alive).then((ok) => {
              if (!ok || !changed.has('mypage')) return
              changed.delete('mypage')
              draw(mypage)
              cardOf(mypage).classList.remove('wrong')
              voice.innerHTML = `${verdict(false)}会員ランクの数は、元に戻しました。送料の決まりは、どこにありますか？`
            })
            offerAnswer()
          } else if (lastOpened === 'rule') {
            voice.textContent = '数の行をタップすると、直せます。'
          } else if (opened.size) {
            voice.textContent = 'その画面には、送料の数が書いてありませんでした。送料の決まりは、どこにありますか？'
            offerAnswer()
          }
        }
      })
      whenClosed = () => {}
      if (!done) return
      editable = false
      drawThreads(true)
      if (!(await sleep(750, alive))) return
      for (const s of shown.filter((s) => s.usesRule)) {
        draw(s)
        cardOf(s).classList.add('updated')
      }
      if (!(await sleep(700, alive))) return
      if (!(await publish(alive))) return
      if (ruleButton) ruleButton.disabled = true
      say(`${verdict(true)}直したのは1か所。5つの画面が、いっしょに変わりました。`, '違いは、1日目に決まりをどこへ置いたかだけです。')
      setControl('まとめ', flow.next)
    },
    /* まとめ */
    () => {
      say('どちらの書き方でも、書いた日には同じように動きました。')
      ending.hidden = false
      ending.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
      controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
    },
  ],
  {
    onEnter: () => {
      clearHints()
      closeTerms()
      if (sheet.open) sheet.close()
      whenClosed = () => {}
      onClose = () => {}
      editable = false
      ending.hidden = true
      ruleButton = null
      setControl()
      scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    },
  },
)

flow.go(0)
