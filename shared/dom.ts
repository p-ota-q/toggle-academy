export function $<T extends Element = HTMLElement>(selector: string, from: ParentNode = document): T {
  const found = from.querySelector<T>(selector)
  if (!found) throw new Error(`見つかりません: ${selector}`)
  return found
}

// 動きを減らすかどうか。端末の「視差効果を減らす」などの設定か、レッスンの「動きを減らす」(この端末に覚える)で決まる。
// 酔いやすい人のため。動きを止めても、原因と結果は色や文字の変化で分かるように作る(docs/walkthrough.md の W29)
const CALM_KEY = 'toggle-academy:calm'
const system = matchMedia('(prefers-reduced-motion: reduce)')
let picked = (() => {
  try {
    return localStorage.getItem(CALM_KEY) === '1'
  } catch {
    return false // 覚えられない設定のブラウザでも、教材は動かす
  }
})()
/** 今、動きを減らしているか。読み込んだ後に切り替わることがあるので、使うたびに見る */
export let calm = false
/** 端末の設定で、動きを減らしているか。このときは、レッスンの中では元に戻せない */
export const calmBySystem = () => system.matches
function applyCalm() {
  calm = system.matches || picked
  document.documentElement.dataset.motion = calm ? 'calm' : 'full'
}
applyCalm()
system.addEventListener('change', applyCalm)
/** レッスンの「動きを減らす」で切り替える。この端末に覚える */
export function setCalm(on: boolean) {
  picked = on
  try {
    localStorage.setItem(CALM_KEY, on ? '1' : '0')
  } catch {
    // 覚えられなくても、今のページでは切り替える
  }
  applyCalm()
}

export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, calm ? Math.min(ms, 250) : ms))

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const e = document.createElement(tag)
  e.className = className
  e.textContent = text
  return e
}

/** 上の文の行数が変わっても、その下の絵が上下に動かないように、文の場所の高さをそろえる(W37)。
 *  texts に、その場所に出る文を全部渡すと、いちばん長い文の高さを最初から取っておく。
 *  渡していない文が出たときは、その高さまで広げ、そのあとは縮めない。幅が変わったら測り直す。
 *  開いた言葉の補足(.term-note)は、学ぶ人が自分で開いたものなので、高さに数えない */
export function steadyText(el: HTMLElement, texts: string[] = []) {
  let width = -1
  let tallest = 0
  const measure = (html: string) => {
    const copy = el.cloneNode(false) as HTMLElement
    copy.removeAttribute('id')
    copy.removeAttribute('aria-live')
    copy.setAttribute('aria-hidden', 'true')
    copy.style.cssText = `position: absolute; visibility: hidden; left: -10000px; top: 0; min-height: 0; width: ${el.getBoundingClientRect().width}px`
    copy.innerHTML = html
    copy.querySelectorAll('.term-note').forEach((n) => n.remove())
    document.body.append(copy)
    const h = copy.getBoundingClientRect().height
    copy.remove()
    return h
  }
  const update = () => {
    const now = el.getBoundingClientRect().width
    if (!now) return
    if (now !== width) {
      width = now
      tallest = Math.max(0, ...texts.map(measure))
    }
    tallest = Math.max(tallest, measure(el.innerHTML))
    el.style.minHeight = `${Math.ceil(tallest)}px`
  }
  new MutationObserver(update).observe(el, { childList: true, characterData: true, subtree: true })
  addEventListener('resize', update)
  update()
}

/** 理由の文などが、下に貼りついた操作欄(bar)の裏に隠れているときだけ、隠れている分だけ送る(W27、W34)。
 *  上の文や絵は、なるべく画面に残す。同じ操作の中で何度呼んでも、描く直前に1回だけ測る */
let revealing = 0
export function revealAbove(el: HTMLElement, bar: HTMLElement) {
  cancelAnimationFrame(revealing)
  revealing = requestAnimationFrame(() => {
    if (!el.textContent?.trim()) return
    const hidden = el.getBoundingClientRect().bottom - (innerHeight - bar.offsetHeight - 8)
    if (hidden > 0) scrollBy({ top: hidden, behavior: calm ? 'auto' : 'smooth' })
  })
}
