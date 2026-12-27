// 設定。「動きを減らす」と「動きの速さ」。レッスンと地図と索引では、見出しの右の「⋯」から開く。
// 閉じているときは小さな「⋯」だけにして、本文や絵の上に重ねない(docs/walkthrough.md の W30)。
// 値はこの端末に覚え、どのページでも同じになる(shared/dom.ts)
import { calm, calmBySystem, setCalm, setSpeed, speed, SPEEDS } from './dom.ts'

/** 「動きを減らす」の切り替え。押すたびに onChange を呼ぶ */
export function calmSwitch(onChange?: () => void) {
  const row = document.createElement('div')
  row.className = 'calm-row'
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'calm-toggle'
  button.setAttribute('role', 'switch')
  button.innerHTML = '<span>動きを減らす</span><i aria-hidden="true"></i>'
  const note = document.createElement('p')
  note.className = 'calm-note'
  const show = () => {
    button.setAttribute('aria-checked', String(calm))
    button.disabled = calmBySystem()
    note.textContent = calmBySystem()
      ? '端末の設定で、動きを減らしています。'
      : '形や位置の動きを止めて、色の変化だけにします。この端末に覚えます。'
  }
  button.onclick = () => {
    setCalm(!calm)
    show()
    onChange?.()
  }
  show()
  row.append(button, note)
  return row
}

/** 「動きの速さ」。ゆっくり、ふつう、はやいの3つから選ぶ(W40)。押すたびに onChange を呼ぶ */
export function speedChoice(onChange?: () => void) {
  const row = document.createElement('div')
  row.className = 'speed-row'
  const title = document.createElement('p')
  title.className = 'speed-title'
  title.id = `speed-title-${Math.random().toString(36).slice(2, 8)}`
  title.textContent = '動きの速さ'
  const group = document.createElement('div')
  group.className = 'speed-choice'
  group.setAttribute('role', 'radiogroup')
  group.setAttribute('aria-labelledby', title.id)
  const buttons = SPEEDS.map(({ value, label }) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.setAttribute('role', 'radio')
    b.dataset.speed = value
    b.textContent = label
    b.onclick = () => {
      setSpeed(value)
      show()
      onChange?.()
    }
    return b
  })
  const show = () => buttons.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.speed === speed())))
  show()
  const note = document.createElement('p')
  note.className = 'calm-note'
  note.textContent = '動きと待ち時間の速さです。追いつけないときは「ゆっくり」にします。この端末に覚えます。'
  group.append(...buttons)
  row.append(title, group, note)
  return row
}

/** 見出しの右に「⋯」を置き、押すと設定が開く */
export function addSettingsMenu(header: Element, onChange?: () => void) {
  if (header.querySelector('.settings')) return
  const box = document.createElement('div')
  box.className = 'settings'
  const open = document.createElement('button')
  open.type = 'button'
  open.className = 'settings-open'
  open.setAttribute('aria-label', '設定')
  open.setAttribute('aria-expanded', 'false')
  open.setAttribute('aria-controls', 'settings-menu')
  open.textContent = '⋯'
  const menu = document.createElement('div')
  menu.className = 'settings-menu'
  menu.id = 'settings-menu'
  menu.hidden = true
  // 同じ題材の読み物があれば、文章で読む道も置く。ビルドのときに、レッスンのページへ場所が書かれる(vite.config.ts)
  const reading = document.querySelector<HTMLMetaElement>('meta[name="toggle-academy:reading"]')?.content
  if (reading) {
    const link = document.createElement('a')
    link.className = 'reading-link'
    link.href = reading
    link.innerHTML = '<span>文章で読む</span><small>同じ題材を、文章で読めます</small>'
    menu.append(link)
  }
  menu.insertAdjacentHTML('beforeend', '<p class="settings-title">設定</p>')
  menu.append(calmSwitch(onChange), speedChoice(onChange))
  const toggle = (show: boolean) => {
    menu.hidden = !show
    open.setAttribute('aria-expanded', String(show))
  }
  open.onclick = () => toggle(menu.hidden === true)
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !box.contains(e.target as Node)) toggle(false)
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) {
      toggle(false)
      open.focus()
    }
  })
  box.append(open, menu)
  header.append(box)
}
