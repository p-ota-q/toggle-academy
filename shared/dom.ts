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
