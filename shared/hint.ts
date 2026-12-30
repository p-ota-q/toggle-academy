// 次に触る場所を、その場所のすぐ横で指さす部品。
// 指示を画面の下にまとめて書くと、読む前に下のボタンを押されやすい。触る場所そのものに案内を付ける。

export type Side = 'above' | 'below' | 'left' | 'right'

/** target は position が relative か absolute の要素にする。触ると消える */
export function pointAt(target: HTMLElement, text: string, side: Side = 'below') {
  clearHints()
  const hint = document.createElement('span')
  hint.className = `ta-hint ta-hint-${side}`
  hint.setAttribute('aria-hidden', 'true')
  hint.textContent = text
  target.append(hint)
  target.addEventListener('click', clearHints, { once: true })
  return hint
}

export const clearHints = () => document.querySelectorAll('.ta-hint').forEach((hint) => hint.remove())
