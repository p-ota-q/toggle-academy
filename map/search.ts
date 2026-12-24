// 言葉で探す。まず、書いてある言葉どおりに探す。
// 見つかりにくいときは、2文字ずつに切って、重なりの多いものを拾う。「注文が2回入った」のような、困りごとの文でも探せるように。
import type { Details, Lesson, Place } from './types.ts'

export interface Hit { index: number; score: number }

/** 書き方のゆれをそろえる(全角半角、大文字小文字、カタカナとひらがな、「サーバ」と「サーバー」) */
export const normalize = (text: string) =>
  text.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[ー・、。「」『』（）()?？!！…]/g, '')

/** 困った人が使う言葉と、一覧で使っている言葉の橋わたし */
const SAME: [string, string[]][] = [
  ['重い', ['遅い', '遅く', '時間がかかる']], ['遅い', ['遅く', '時間がかかる', '待たされ']], ['重たい', ['遅い', '遅く']],
  ['落ちた', ['止まった', '落ちる']], ['固まる', ['止まる', '動かな']], ['フリーズ', ['固ま', '止まる', '動かな']],
  ['二重', ['2回', '2件', '二重']], ['2重', ['2回', '2件', '二重']],
  ['ハッキング', ['攻撃者', '乗っ取']], ['乗っ取り', ['乗っ取', 'なりすま']], ['ウイルス', ['マルウェア', 'ランサム']],
  ['詐欺', ['だまし', 'だまされ', 'にせ']], ['値段', ['金額', '費用', '料金']], ['お金', ['費用', '請求', '料金']],
  ['消えた', ['消えて', '消した', '残っていない']], ['真っ白', ['何も出ない', '表示されない', '空の画面']],
  ['文字化け', ['文字コード', '読めない文字']], ['スマホ', ['スマートフォン', '端末']], ['写真', ['画像']],
  ['バグ', ['不具合']], ['エラー', ['失敗']], ['ログインできない', ['ログイン']], ['チャットgpt', ['ai']], ['chatgpt', ['ai']],
]
const same = new Map(SAME.map(([word, others]) => [normalize(word), others.map(normalize)]))

interface Doc { words: string[]; title: string; topics: string; home: string; body: string; pairs: Set<string> }

const pairsOf = (text: string) => {
  const pairs = new Set<string>()
  for (let i = 0; i + 1 < text.length; i++) if (!/\s/.test(text.slice(i, i + 2))) pairs.add(text.slice(i, i + 2))
  return pairs
}

export function createSearch(lessons: Lesson[], places: Place[]) {
  const placeOf = new Map(places.map((p) => [p.key, p]))
  let docs: Doc[] = []
  let weight = new Map<string, number>()
  const known = new Map<string, number>()
  const build = (details?: Details[]) => {
    known.clear()
    docs = lessons.map((l, i) => {
      const place = placeOf.get(l.place)!
      const title = normalize(l.title)
      const body = normalize(details ? `${details[i].why} ${details[i].can}` : '')
      const words = l.words.map(normalize)
      const topics = normalize(l.topics.join(' '))
      return { words, title, topics, home: normalize(`${place.name} ${place.groups[l.group]}`), body, pairs: pairsOf(`${title} ${words.join(' ')} ${topics} ${body}`) }
    })
    const count = new Map<string, number>()
    for (const d of docs) for (const p of d.pairs) count.set(p, (count.get(p) ?? 0) + 1)
    // めずらしい2文字ほど手がかりになる。ひらがなだけの2文字は、つなぎの言葉が多いので軽くする
    weight = new Map([...count].map(([p, n]) => [p, Math.log(docs.length / n) * (/^[ぁ-ゖ]+$/.test(p) ? 0.35 : 1)]))
  }

  const scoreWord = (d: Doc, q: string) =>
    d.words.includes(q) ? 40 : d.words.some((w) => w.includes(q)) ? 16 : d.title.includes(q) ? 12 : d.topics.includes(q) ? 5 : d.home.includes(q) ? 4 : d.body.includes(q) ? 3 : 0

  const has = (d: Doc, q: string) => d.title.includes(q) || d.topics.includes(q) || d.body.includes(q) || d.words.some((w) => w.includes(q))
  const rarity = (alike: string[]) => {
    const key = alike.join('|')
    let w = known.get(key)
    if (w === undefined) known.set(key, (w = Math.log((docs.length + 1) / (docs.filter((d) => alike.some((q) => has(d, q))).length + 1))))
    return w
  }

  let source: Details[] | undefined
  return {
    /** 詳しい文も使って探す。準備は重いので、次に探すときまで待つ */
    use(details: Details[]) {
      source = details
      docs = []
    },
    /** 打ち始める前に、準備を済ませておく */
    warm() {
      if (!docs.length) build(source)
    },
    find(text: string): Hit[] {
      this.warm()
      const parts = text.normalize('NFKC').split(/\s+/).map(normalize).filter(Boolean)
      if (!parts.length) return []
      const hits = new Map<number, number>()
      docs.forEach((d, i) => {
        let total = 0
        for (const q of parts) {
          const s = Math.max(scoreWord(d, q), ...(same.get(q) ?? []).map((o) => scoreWord(d, o) * 0.6))
          if (!s) return
          total += s
        }
        hits.set(i, total + (lessons[i].ready ? 1.5 : 0) + (3 - lessons[i].priority) * 0.4)
      })
      if (hits.size < 4) {
        // 文から、中身のある言葉(漢字、カタカナ、英数字の続き)を拾う。めずらしい言葉が合うほど上に出す
        const chunks = [...new Set(text.normalize('NFKC').match(/[一-龠々〇]+|[ァ-ヶー]{2,}|[A-Za-z0-9.]{2,}/g) ?? [])].map(normalize)
        const near = docs.flatMap((d, index) => {
          if (hits.has(index)) return []
          let got = 0
          let full = 0
          for (const c of chunks) {
            const alike = [c, ...(same.get(c) ?? [])]
            const w = rarity(alike)
            full += w
            if (alike.some((o) => has(d, o))) got += w
          }
          const pairs = [...pairsOf(parts.join(' '))]
          const all = pairs.reduce((sum, p) => sum + (weight.get(p) ?? 1), 0)
          const some = pairs.reduce((sum, p) => sum + (d.pairs.has(p) ? weight.get(p)! : 0), 0)
          const score = (full ? got / full : 0) * 0.7 + (all ? some / all : 0) * 0.3
          return score > 0.42 ? [{ index, score }] : []
        })
        near.sort((a, b) => b.score - a.score).slice(0, 12).forEach((n) => hits.set(n.index, n.score))
      }
      return [...hits].map(([index, score]) => ({ index, score })).sort((a, b) => b.score - a.score || a.index - b.index)
    },
  }
}

/** 本文のどこに書いてあったか。題名やことばで見つかったときは空 */
export function excerpt(text: string, query: string, lesson: Lesson): string {
  const parts = query.normalize('NFKC').split(/\s+/).map(normalize).filter(Boolean)
  const front = normalize(`${lesson.title} ${lesson.words.join(' ')} ${lesson.topics.join(' ')}`)
  const all = parts.flatMap((p) => [p, ...(same.get(p) ?? [])])
  if (all.some((p) => front.includes(p))) return ''
  const sentences = text.split(/(?<=。)/)
  return sentences.find((s) => all.some((p) => normalize(s).includes(p)))?.replace(/。$/, '') ?? ''
}
