export function $<T extends Element = HTMLElement>(selector: string, from: ParentNode = document): T {
  const found = from.querySelector<T>(selector)
  if (!found) throw new Error(`見つかりません: ${selector}`)
  return found
}

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, calm ? Math.min(ms, 250) : ms))

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const e = document.createElement(tag)
  e.className = className
  e.textContent = text
  return e
}
