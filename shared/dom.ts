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

/* ---- 動きの速さ(W40) ----
 * 動きが速くて追いつけない人のために、「⋯」の設定のスライダー(左がカメ、右がウサギ)で、好きな速さに合わせられる。
 * この端末に覚え、どのページでも同じになる。
 * 速さは、待ち時間(sleep、wait)と、CSS や element.animate() の動きの両方に効く。結果そのもの(何が出るか)は変えない。
 * スライダーの値は「速さ」の段(log2)。0 がふつう、-1.6 がいちばん遅い(待ち時間がふつうの約3倍)、1 がいちばん速い(半分) */
export const SPEED_MIN = -1.6
export const SPEED_MAX = 1
const PACE_KEY = 'toggle-academy:pace'
const clampSpeed = (v: number) => Math.min(SPEED_MAX, Math.max(SPEED_MIN, Math.round(v * 10) / 10))
let speedLevel = (() => {
  try {
    const saved = Number(localStorage.getItem(PACE_KEY))
    if (localStorage.getItem(PACE_KEY) !== null && Number.isFinite(saved)) return clampSpeed(saved)
    // 前の3つのボタンで選んだ速さを引き継ぐ(ゆっくり = 待ち時間 1.6倍、はやい = 0.6倍)
    const old = localStorage.getItem('toggle-academy:speed')
    if (old === 'slow') return clampSpeed(-Math.log2(1.6))
    if (old === 'fast') return clampSpeed(-Math.log2(0.6))
  } catch {
    // 覚えていなければ、ふつう
  }
  return 0
})()
/** 今の速さの段。0 がふつう、マイナスほど遅く、プラスほど速い */
export const speedValue = () => speedLevel
/** 待ち時間にかける倍率。遅いほど長く、速いほど短くなる。使うたびに見る */
export let pace = 2 ** -speedLevel
/** 動いている途中の動きにも、新しい速さを効かせる */
const retime = (animations: Animation[]) => {
  for (const a of animations) a.playbackRate = 1 / pace
}
function applySpeed() {
  pace = 2 ** -speedLevel
  document.documentElement.dataset.pace = pace.toFixed(2)
  retime(document.getAnimations())
}
/** 「動きの速さ」のスライダーで変える。この端末に覚える */
export function setSpeed(value: number) {
  speedLevel = clampSpeed(value)
  try {
    localStorage.setItem(PACE_KEY, String(speedLevel))
    localStorage.removeItem('toggle-academy:speed')
  } catch {
    // 覚えられなくても、今のページでは変える
  }
  applySpeed()
}
// CSS の動き(animation、transition)が始まるたびに、速さを合わせる
for (const type of ['animationstart', 'transitionrun'])
  document.addEventListener(type, (e) => {
    const target = e.target as Element | null
    if (target?.getAnimations) retime(target.getAnimations())
  }, true)
// JavaScript の element.animate() にも、速さを合わせる
const animate = Element.prototype.animate
Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
  const a = animate.apply(this, args)
  a.playbackRate = 1 / pace
  return a
}
applySpeed()

export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, (calm ? Math.min(ms, 250) : ms) * pace))

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const e = document.createElement(tag)
  e.className = className
  e.textContent = text
  return e
}

/** 上の文の行数が変わっても、その下の絵が上下に動かないように、文の場所の高さをそろえる(W37)。
 *  texts に、その場所に出る文を全部渡すと、いちばん長い文の高さを最初から取っておく。
 *  渡していない文が出たときは、その高さまで広げ、そのあとは縮めない。幅が変わったら測り直す。
 *  開いた言葉の補足(.ta-term-note)は、学ぶ人が自分で開いたものなので、高さに数えない */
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
    copy.querySelectorAll('.ta-term-note').forEach((n) => n.remove())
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

/** 下に貼りついた操作欄。#controls を含む欄のうち、position が sticky か fixed で、下に付くもの。なければ null */
export function stickyBar(): HTMLElement | null {
  let bar = document.querySelector<HTMLElement>('#controls')
  while (bar) {
    const style = getComputedStyle(bar)
    if (['sticky', 'fixed'].includes(style.position) && style.bottom !== 'auto') return bar
    bar = bar.parentElement
  }
  return null
}

/** 理由の文などが、下に貼りついた操作欄(bar)の裏に隠れているときだけ、隠れている分だけ送る(W27、W34)。
 *  上の文や絵は、なるべく画面に残す。同じ要素について同じ操作の中で何度呼んでも、描く直前に1回だけ測る。
 *  keepTop を付けると、要素が長くて操作欄の上に収まらないときは、要素の始まりが画面の上に残るところで止める(開いた言葉の補足など) */
const revealing = new Map<Element, number>()
export function revealAbove(el: HTMLElement, bar: HTMLElement, options: { keepTop?: boolean } = {}) {
  cancelAnimationFrame(revealing.get(el) ?? 0)
  revealing.set(el, requestAnimationFrame(() => {
    revealing.delete(el)
    if (!el.isConnected || !el.textContent?.trim()) return
    const r = el.getBoundingClientRect()
    let hidden = r.bottom - (innerHeight - bar.offsetHeight - 8)
    if (options.keepTop) hidden = Math.min(hidden, r.top - 8)
    if (hidden > 0) scrollBy({ top: hidden, behavior: calm ? 'auto' : 'smooth' })
  }))
}
