// どのレッスンでも、場面を1つ前に戻れるようにするための部品。
// 場面の関数は、入るたびに状態を一から作り直すこと。戻ったときに、前の続きが残らないようにするため。

import { currentSlug, setRead } from './read.ts'
import { pace } from './dom.ts'
import { addSettingsMenu } from './settings.ts'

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
    // 場面に入ったら、ページの上(何をするかの文)が見えるところまで戻す。前の場面で下へ送ったままだと、新しい場面の目的が見えない(W01)
    if (scrollY > 0) scrollTo({ top: 0, behavior: 'instant' })
    // 前の場面や前の答えの色や位置が、ゆっくり元に戻っていくのを見せない(W03)。
    // 場面の関数が始めに作る状態(最初の待ちまで)は、色の変化(transition)なしですぐに描き、そのあとの変化は、いつもどおり動かす
    const root = document.documentElement
    root.dataset.entering = ''
    try {
      if (back) back.hidden = index === 0
      options.onEnter?.(index)
      // 最後の場面まで来たら、地図の上で「読んだ」になる
      const slug = currentSlug()
      if (slug && index === scenes.length - 1) setRead(slug, true)
      void scenes[index](() => my === token)
      void root.offsetWidth
    } finally {
      delete root.dataset.entering
    }
  }
  if (back) back.onclick = () => go(index - 1)
  // 設定(動きを減らす)は、見出しの右の「⋯」から開く。切り替えたら、今の場面を最初から見せ直す
  const header = document.querySelector('header')
  if (header) addSettingsMenu(header, () => go(index))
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
  // 「動きの速さ」に合わせて、待ち時間をのばしたり縮めたりする(W40)
  new Promise<boolean>((done) => setTimeout(() => done(alive()), ms * pace))
