import { $, calm, wait } from '../../shared/dom.ts'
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

const say = (m: string, v = '') => {
  mission.textContent = m
  voice.textContent = v
}
function setControl(label?: string, run?: () => void) {
  controls.replaceChildren()
  if (!label) return
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = label
  b.onclick = () => run?.()
  controls.append(b)
}
const press = (label: string) => new Promise<void>((done) => setControl(label, done))

/** カードを開いて裏のコードを見るまでは、先へ進めない */
let onClose = () => {}
const pressAfterLooking = (label: string, s: Screen) =>
  new Promise<void>((done) => {
    setControl(label, done)
    const button = $<HTMLButtonElement>('button', controls)
    button.disabled = true
    cardOf(s).classList.add('nudge')
    onClose = () => {
      if (!opened.has(s.id)) return
      onClose = () => {}
      button.disabled = false
      cardOf(s).classList.remove('nudge')
      voice.textContent = '裏側では、5000 という数が直接書かれていました。では、1か月進めます。'
    }
  })

const limitOf = (s: Screen) => (changed.has(split && s.usesRule ? 'rule' : s.id) ? NEW : OLD)
const cardOf = (s: Screen) => $(`[data-id="${s.id}"]`, cards)

function setDate(month: number) {
  date.textContent = month ? `${month}か月後` : '1日目'
  date.classList.remove('pop')
  requestAnimationFrame(() => date.classList.add('pop'))
}

function addScreens(month: number) {
  setDate(month)
  screens
    .filter((s) => s.month === month)
    .forEach((s, i) => {
      const card = document.createElement('button')
      card.type = 'button'
      card.className = 'card'
      card.dataset.id = s.id
      card.style.animationDelay = `${i * 150}ms`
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
async function publish() {
  editable = false
  setControl()
  cards.querySelectorAll<HTMLButtonElement>('.card').forEach((c) => (c.disabled = true))
  say('公開しました。4,200円の買い物をしたお客さんが、画面を見ていきます。')
  for (const s of shown) {
    const card = cardOf(s)
    const right = s.usesRule ? limitOf(s) === NEW : limitOf(s) === OLD
    card.classList.add('visiting')
    await wait(550)
    card.classList.remove('visiting')
    card.classList.add(right ? 'right' : 'wrong')
    await wait(150)
  }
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

async function writtenInside() {
  split = false
  clearBoard()
  addScreens(0)
  say('カートの画面に「5,000円以上で送料無料」と直接書きました。ちゃんと動きます。', 'まず、カートのカードをタップして、裏のコードを見てください。')
  await pressAfterLooking('1か月進める', screens[0])
  addScreens(1)
  say('ほかの画面にも、送料を出したくなりました。', 'カートの書き方をまねれば、すぐ完成です。')
  await press('もう1か月進める')
  addScreens(2)
  say('メールにも。マイページもできました。', 'アプリは順調に育っています。')
  await press('もう1か月進める')
  addScreens(3)
  editable = true
  say('仕様変更です。「4,000円以上で送料無料」になりました。', 'カードを開いて、直してください。何か所あるかは、だれも覚えていません。')
  await press('直し終わった。公開する')

  const looked = opened.size
  const missed = ruleUsers.filter((s) => !changed.has(s.id)).length
  const brokeOther = changed.has('mypage')
  await publish()
  xray()
  const results = [
    missed && `${missed}か所、直しもれ。`,
    brokeOther && '会員ランクの 5000 は、送料と関係のない数でした。',
  ].filter(Boolean)
  if (results.length) say(results.join(''), '同じ決まりが5か所に散っていて、1つは「4999」と書かれていました。')
  else say('全部直せました。お見事です。', `でも、${looked}画面を開いて探しました。次の変更でも、また同じ探し物です。`)
  await press('3か月前にもどって、やり直す')
}

async function writtenOnce() {
  setControl()
  for (const card of [...cards.children].reverse()) {
    card.remove()
    await wait(130)
  }
  clearBoard()
  addScreens(0)
  say('1日目にもどりました。まだ、カートだけです。', '送料の決まりを、画面の中ではなく、外の1か所に置いてみます。')
  await press('決まりを外に出す')
  split = true
  setControl()
  const rule = document.createElement('button')
  rule.type = 'button'
  const drawRule = () => {
    rule.innerHTML = `送料の決まり<br><b>${changed.has('rule') ? NEW : OLD}</b> 円以上で無料`
  }
  drawRule()
  rule.onclick = () => openCode('rule', '送料の決まり', ruleCode)
  ruleSlot.append(rule)
  await wait(700)
  drawThreads()
  say('カートは、決まりを聞きに行くだけになりました。', 'カードを開くと、もう 5000 とは書いてありません。')
  await press('3か月進める')
  setControl()
  for (const month of [1, 2, 3]) {
    addScreens(month)
    await wait(850)
  }

  editable = true
  say('仕様変更です。「4,000円以上で送料無料」になりました。', 'どこを直せばいいでしょう？')
  await new Promise<void>((done) => {
    whenClosed = () => {
      drawRule()
      if (changed.has('mypage')) {
        changed.delete('mypage')
        voice.textContent = 'それは会員ランクの数なので、元に戻しました。送料の決まりは、どこにありますか？'
      } else if (changed.has('rule')) done()
    }
  })
  whenClosed = () => {}
  editable = false
  drawThreads(true)
  await wait(750)
  for (const s of shown.filter((s) => s.usesRule)) {
    draw(s)
    cardOf(s).classList.add('updated')
  }
  await wait(700)
  await publish()
  rule.disabled = true
  say('直したのは1か所。5つの画面が、いっしょに変わりました。', '違いは、1日目に決まりをどこへ置いたかだけです。')
  await press('まとめ')
  $('#ending').hidden = false
  $('#ending').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

await writtenInside()
await writtenOnce()
