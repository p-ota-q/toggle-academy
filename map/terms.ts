// 見出し語。技術の名前や分野の名前から、関係するレッスンのまとまりと、読む順番を出す。
// 別名、英語、読みは docs/terms.md の表。どのレッスンがどのことばに関わるかは docs/lesson-list。
import type { Lesson, Term } from './types.ts'

/** 書き方のゆれをそろえる(全角半角、大文字小文字、カタカナとひらがな、「サーバ」と「サーバー」) */
export const normalize = (text: string) =>
  text.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[ー・、。「」『』（）()?？!！…]/g, '')

/** 空白や「-」の有無もそろえる。「Clean Architecture」と「cleanarchitecture」、「B-tree」と「Btree」 */
export const keyOf = (text: string) => normalize(text).replace(/[\s\-_/.'’–]/g, '') || text.normalize('NFKC').toLowerCase()

const split = (cell: string) => cell.split(/、(?![^()]*\))/).map((w) => w.trim()).filter(Boolean)
const hiragana = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))

/** 表を読む。表に無いことばも、そのままの名前で見出し語になる */
export function createTermTable(markdown: string) {
  const rows = new Map<string, Term>()
  /** 別名から、正式な名前へ。「CI/CD」のように、2つのことばを指す別名もある */
  const from = new Map<string, string[]>()
  for (const line of markdown.split('\n')) {
    if (!line.startsWith('| ') || /^\| (見出し語 |---)/.test(line)) continue
    const [name, kana, alias = '', kinds = ''] = line.split('|').slice(1, -1).map((c) => c.trim())
    if (rows.has(name)) throw new Error(`docs/terms.md に「${name}」が2回あります`)
    rows.set(name, { name, kana: hiragana(kana || name.replace(/\(.*\)$/, '')), alias: split(alias), kinds: split(kinds) })
    for (const a of split(alias)) from.set(a, [...(from.get(a) ?? []), name])
  }
  for (const a of from.keys()) if (rows.has(a)) throw new Error(`docs/terms.md の「${a}」が、見出し語と別名の両方にあります`)

  const terms: Term[] = []
  const at = new Map<string, number>()
  const add = (name: string) => {
    let i = at.get(name)
    if (i === undefined) {
      at.set(name, (i = terms.length))
      terms.push(rows.get(name) ?? { name, kana: hiragana(name.replace(/\(.*\)$/, '')), alias: [], kinds: [] })
    }
    return i
  }
  return {
    terms,
    /** 表にあるのに、どのレッスンからも使われていないことば */
    unused: () => [...rows.keys()].filter((name) => !at.has(name)),
    indexes: (names: string[]) => [...new Set(names.flatMap((n) => from.get(n) ?? [n]).map(add))],
  }
}

export interface TermPath {
  /** そのことばに関わるレッスン。読む順 */
  steps: number[]
  /** この中には無いが、先に見ると分かりやすいレッスン */
  first: number[]
}

export function createTerms(terms: Term[], lessons: Lesson[]) {
  const lists = [0, 1, 2].map(() => terms.map((): number[] => [])) // [主なことば, 中に出てくることば, 題材][ことば] → レッスン
  lessons.forEach((l, i) => l.terms.forEach((list, role) => list.forEach((t) => lists[role][t].push(i))))
  const [main, inside, topic] = lists
  const byName = new Map<string, number[]>()
  const put = (text: string, t: number) => {
    const list = byName.get(keyOf(text)) ?? []
    if (!list.includes(t)) byName.set(keyOf(text), [...list, t])
  }
  terms.forEach((t, i) => put(t.name, i))
  terms.forEach((t, i) => t.alias.forEach((a) => put(a, i)))

  /** 先に見るものを先に。同じなら、そのことばが主役のもの、優先度が高いもの、中に出てくるもの、いちばん多く載っている場所のもの、一覧で前のものから */
  const inOrder = (t: number) => {
    const list = [...main[t], ...inside[t], ...topic[t]]
    const role = new Map([main, inside, topic].flatMap((lists, r) => lists[t].map((i) => [i, r] as const)))
    const seen = new Set<number>()
    const done: number[] = []
    const places = new Map<string, number>()
    for (const i of list) places.set(lessons[i].place, (places.get(lessons[i].place) ?? 0) + 1)
    const home = [...places].sort((a, b) => b[1] - a[1])[0]?.[0]
    const at = (i: number) => (lessons[i].place === home ? 0 : 1)
    const easy = (a: number, b: number) => Number(role.get(a) !== 0) - Number(role.get(b) !== 0) || lessons[a].priority - lessons[b].priority || (role.get(a) ?? 3) - (role.get(b) ?? 3) || at(a) - at(b) || a - b
    const visit = (i: number) => {
      if (seen.has(i)) return
      seen.add(i)
      ;[...lessons[i].before].sort(easy).forEach(visit)
      if (role.has(i)) done.push(i)
    }
    ;[...list].sort(easy).forEach(visit)
    return done
  }

  return {
    main,
    /** 名前か別名が、ぴったり合うことば */
    named: (text: string) => byName.get(keyOf(text)) ?? [],
    /** そのことばが付いているレッスン。順番は付いていない */
    all: (t: number) => [...main[t], ...inside[t], ...topic[t]],
    path(t: number): TermPath {
      const steps = inOrder(t)
      const mine = new Set(steps)
      const first = (main[t].length ? main[t] : steps.slice(0, 3)).flatMap((i) => lessons[i].before).filter((i) => !mine.has(i))
      return { steps, first: [...new Set(first)].slice(0, 3) }
    },
    /** 同じレッスンに出てくる、近いことば */
    near(t: number, most = 8): number[] {
      const score = new Map<number, number>()
      const mine = main[t].length + inside[t].length ? [...main[t], ...inside[t]] : topic[t]
      for (const i of mine) for (const role of [0, 1] as const) for (const o of lessons[i].terms[role])
        if (o !== t) score.set(o, (score.get(o) ?? 0) + (role ? 1 : 1.6) / Math.sqrt(main[o].length + inside[o].length))
      return [...score].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, most).map(([o]) => o)
    },
  }
}
export type Terms = ReturnType<typeof createTerms>
