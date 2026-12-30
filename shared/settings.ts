// 設定。「動きを減らす」と「動きの速さ」。レッスンと地図と索引では、見出しの右の「⋯」から開く。
// 閉じているときは小さな「⋯」だけにして、本文や絵の上に重ねない(docs/walkthrough.md の W30)。
// 値はこの端末に覚え、どのページでも同じになる(shared/dom.ts)
import { calm, calmBySystem, pace, setCalm, setSpeed, SPEED_MAX, SPEED_MIN, speedValue } from './dom.ts'

/** 「動きを減らす」の切り替え。押すたびに onChange を呼ぶ */
export function calmSwitch(onChange?: () => void) {
  const row = document.createElement('div')
  row.className = 'ta-calm-row'
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'ta-calm-toggle'
  button.setAttribute('role', 'switch')
  button.innerHTML = '<span>動きを減らす</span><i aria-hidden="true"></i>'
  const note = document.createElement('p')
  note.className = 'ta-calm-note'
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

const TURTLE = '<svg viewBox="0 0 32 24" aria-hidden="true"><ellipse cx="15" cy="13" rx="10" ry="7" fill="#3f8f5b"/><path d="M8 13h14M11 8l2 10M19 8l-2 10" stroke="#2c6b42" stroke-width="1.5" fill="none"/><circle cx="27" cy="13" r="3.5" fill="#6fae7f"/><circle cx="28" cy="12" r=".9" fill="#1d1a26"/><rect x="8" y="18" width="4" height="4" rx="2" fill="#6fae7f"/><rect x="18" y="18" width="4" height="4" rx="2" fill="#6fae7f"/></svg>'
const RABBIT = '<svg viewBox="0 0 32 24" aria-hidden="true"><ellipse cx="13" cy="15" rx="9" ry="6" fill="#8e87a0"/><circle cx="23" cy="11" r="4.5" fill="#8e87a0"/><ellipse cx="22" cy="4" rx="1.6" ry="4.5" fill="#8e87a0"/><ellipse cx="25.5" cy="4.5" rx="1.6" ry="4.5" fill="#8e87a0"/><circle cx="24.5" cy="10.5" r=".9" fill="#1d1a26"/><circle cx="4.5" cy="14" r="2.2" fill="#c9c4d3"/><rect x="9" y="19" width="5" height="3" rx="1.5" fill="#6f6882"/><rect x="18" y="19" width="5" height="3" rx="1.5" fill="#6f6882"/></svg>'

/** 読み上げで伝える、今の速さ */
const speedText = () => {
  if (Math.abs(pace - 1) < 0.04) return 'ふつう'
  return pace > 1 ? `ふつうよりゆっくり(待ち時間 ${pace.toFixed(1)}倍)` : `ふつうより速い(待ち時間 ${pace.toFixed(1)}倍)`
}

/** 「動きの速さ」。左にカメ、右にウサギの絵を置いたスライダー1本(W40)。動かすたびに onChange を呼ぶ */
export function speedChoice(onChange?: () => void) {
  const row = document.createElement('div')
  row.className = 'ta-speed-row'
  const title = document.createElement('p')
  title.className = 'ta-speed-title'
  title.id = `speed-title-${Math.random().toString(36).slice(2, 8)}`
  title.textContent = '動きの速さ'
  const line = document.createElement('div')
  line.className = 'ta-speed-line'
  const slider = document.createElement('input')
  slider.type = 'range'
  slider.className = 'ta-speed-slider'
  slider.min = String(SPEED_MIN)
  slider.max = String(SPEED_MAX)
  slider.step = '0.1'
  slider.value = String(speedValue())
  slider.setAttribute('aria-labelledby', title.id)
  // ふつうの位置に目盛りを置き、近くで離すとふつうにそろえる
  const ticks = document.createElement('datalist')
  ticks.id = `${title.id}-ticks`
  ticks.innerHTML = '<option value="0"></option>'
  slider.setAttribute('list', ticks.id)
  const show = () => slider.setAttribute('aria-valuetext', speedText())
  slider.addEventListener('input', () => {
    const v = Number(slider.value)
    setSpeed(Math.abs(v) <= 0.1 ? 0 : v)
    show()
    onChange?.()
  })
  slider.addEventListener('change', () => {
    slider.value = String(speedValue())
  })
  show()
  const slow = document.createElement('span')
  slow.className = 'ta-speed-end'
  slow.innerHTML = TURTLE
  const fast = document.createElement('span')
  fast.className = 'ta-speed-end'
  fast.innerHTML = RABBIT
  line.append(slow, slider, fast, ticks)
  row.append(title, line)
  return row
}

/** 見出しの右に「⋯」を置き、押すと設定が開く */
export function addSettingsMenu(header: Element, onChange?: () => void) {
  if (header.querySelector('.ta-settings')) return
  const box = document.createElement('div')
  box.className = 'ta-settings'
  const open = document.createElement('button')
  open.type = 'button'
  open.className = 'ta-settings-open'
  open.setAttribute('aria-label', '設定')
  open.setAttribute('aria-expanded', 'false')
  open.setAttribute('aria-controls', 'ta-settings-menu')
  open.textContent = '⋯'
  const menu = document.createElement('div')
  menu.className = 'ta-settings-menu'
  menu.id = 'ta-settings-menu'
  menu.hidden = true
  // 同じ題材の読み物があれば、文章で読む道も置く。ビルドのときに、レッスンのページへ場所が書かれる(vite.config.ts)
  const reading = document.querySelector<HTMLMetaElement>('meta[name="toggle-academy:reading"]')?.content
  if (reading) {
    const link = document.createElement('a')
    link.className = 'ta-reading-link'
    link.href = reading
    link.innerHTML = '<span>文章で読む</span><small>同じ題材を、文章で読めます</small>'
    menu.append(link)
  }
  menu.insertAdjacentHTML('beforeend', '<p class="ta-settings-title">設定</p>')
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
