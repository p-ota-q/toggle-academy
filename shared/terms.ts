// 初めての人がつまずく言葉に、その場で開ける短い説明を付ける部品。
// 文の中の言葉をタップすると、その文のすぐ下に説明が開く。もう一度タップするか「とじる」で閉じる。

import { revealAbove, stickyBar } from './dom.ts'
import { noteId } from './term-id.ts'

export interface Term {
  title: string
  /** 説明の本文(HTML)。誤解しやすい点を先回りして書く */
  body: string
}

const dictionary: Record<string, Term> = {}

/** 文の中に入れる、タップできる言葉 */
export const term = (key: string, label = dictionary[key]?.title ?? key) =>
  `<button type="button" class="ta-term" data-term="${key}" aria-expanded="false">${label}</button>`

export function addTerms(terms: Record<string, Term>) {
  Object.assign(dictionary, terms)
}

/** 開いている説明をすべて閉じる。場面が変わるときに呼ぶ */
export function closeTerms() {
  document.querySelectorAll('.ta-term-note').forEach((note) => note.remove())
  document.querySelectorAll('.ta-term[aria-expanded=true]').forEach((b) => b.setAttribute('aria-expanded', 'false'))
}

document.addEventListener('click', (event) => {
  const target = event.target as Element
  const close = target.closest('.ta-term-close')
  if (close) {
    const note = close.closest('.ta-term-note')
    document.querySelector(`.ta-term[aria-controls="${note?.id}"]`)?.setAttribute('aria-expanded', 'false')
    note?.remove()
    return
  }
  const button = target.closest<HTMLButtonElement>('button.ta-term')
  if (!button) return
  const key = button.dataset.term ?? ''
  const id = noteId(key)
  const open = document.getElementById(id)
  if (open) {
    open.remove()
    button.setAttribute('aria-expanded', 'false')
    return
  }
  const entry = dictionary[key]
  if (!entry) return
  const note = document.createElement('div')
  note.className = 'ta-term-note'
  note.id = id
  note.setAttribute('role', 'note')
  note.innerHTML = `<b>${entry.title}</b>${entry.body}<button type="button" class="ta-term-close">とじる</button>`
  // 言葉を含む文のすぐ下に開く
  const host = button.closest('p, li, figcaption, .ta-term-host') ?? button.parentElement
  host?.after(note)
  button.setAttribute('aria-controls', id)
  button.setAttribute('aria-expanded', 'true')
  // 開いた説明は、下に貼りついた操作欄の裏に隠れないところまで送る。理由の文の中の言葉を開いたときも読めるように(W14、W34)。
  // 説明が長くて収まらないときは、説明の始まりを画面に残す。操作欄の中や窓(dialog)の中で開いたときと、操作欄のないページでは、画面に入るだけ送る
  const bar = stickyBar()
  if (bar && !bar.contains(note) && !note.closest('dialog')) revealAbove(note, bar, { keepTop: true })
  else note.scrollIntoView({ block: 'nearest' })
})

// 説明の元になった言葉が画面から消えたら(場面の文が書きかわったら)、説明も閉じる
new MutationObserver(() => {
  document.querySelectorAll<HTMLElement>('.ta-term-note').forEach((note) => {
    if (!document.querySelector(`.ta-term[aria-controls="${note.id}"]`)) note.remove()
  })
}).observe(document.body, { childList: true, subtree: true })
