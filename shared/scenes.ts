// どのレッスンでも、場面を1つ前に戻れるようにするための部品。
// 場面の関数は、入るたびに状態を一から作り直すこと。戻ったときに、前の続きが残らないようにするため。

import { currentSlug, setRead } from './read.ts'
import { calm, calmBySystem, setCalm } from './dom.ts'

/** その場面がまだ表示中か。戻る・進むで別の場面に移ると false になる */
export type Alive = () => boolean
export type Scene = (alive: Alive) => void | Promise<void>

export function createScenes(scenes: Scene[], options: { onEnter?: (index: number) => void } = {}) {
  const back = document.querySelector<HTMLButtonElement>('#scene-back')
  let index = 0
  let token = 0
  const go = (to: number) => {
    token += 1
    const my = token
    index = Math.max(0, Math.min(scenes.length - 1, to))
    if (back) back.hidden = index === 0
    options.onEnter?.(index)
    // 最後の場面まで来たら、地図の上で「読んだ」になる
    const slug = currentSlug()
    if (slug && index === scenes.length - 1) setRead(slug, true)
    void scenes[index](() => my === token)
  }
  if (back) back.onclick = () => go(index - 1)
  // 動きを減らす。押すと、今の場面を、減らした動きで最初から見せ直す
  const header = document.querySelector('header')
  if (header && !header.querySelector('.calm-toggle')) {
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.className = 'calm-toggle'
    toggle.textContent = '動きを減らす'
    const show = () => {
      toggle.setAttribute('aria-pressed', String(calm))
      toggle.disabled = calmBySystem()
      toggle.title = calmBySystem() ? '端末の設定で、動きを減らしています' : ''
    }
    toggle.onclick = () => {
      setCalm(!calm)
      show()
      go(index)
    }
    show()
    header.append(toggle)
  }
  // 自動の確認(checks/pages.ts)が、どの場面にも直接入れるようにする。どの場面も一から作り直す決まりなので、途中から始めても成り立つ
  document.addEventListener('toggle-academy:scene', (event) => {
    const { detail } = event as CustomEvent<{ to?: number; index?: number; count?: number }>
    if (detail.to !== undefined) go(detail.to)
    detail.index = index
    detail.count = scenes.length
  })
  return {
    go,
    next: () => go(index + 1),
    get index() {
      return index
    },
    count: scenes.length,
  }
}

/** 待ったあと、その場面がまだ表示中なら true */
export const sleep = (ms: number, alive: Alive) =>
  new Promise<boolean>((done) => setTimeout(() => done(alive()), ms))
