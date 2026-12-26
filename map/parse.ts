// docs/lesson-list.md と docs/lesson-list/*.md から、地図のデータを作る。ビルドのときだけ動く(vite.config.ts)。
// 一覧が元で、地図はそこから毎回作り直す。だから、作ったデータはリポジトリに置かない。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { extras } from './extras.ts'
import { createTermTable } from './terms.ts'
import type { Details, Lesson, MapData, Place } from './types.ts'

const FIELD = /^- \*\*(.+?)\*\*: (.*)$/
const REFERENCE = /(?<![A-Za-z0-9])([A-Z]\d{2,3})(?=「)/g

const plain = (text: string) => text.replaceAll('`', '').replaceAll('**', '').trim()
/** 「、」で切る。かっこの中の「、」では切らない(「命令セット(x86、ARM)」は1語) */
const words = (text = '') => plain(text).split(/、(?![^()]*\))/).map((w) => w.trim()).filter(Boolean)
const references = (text = '') => [...text.matchAll(REFERENCE)].map((m) => m[1])
const cells = (line: string) => line.split('|').slice(1, -1).map((c) => c.trim())

interface Raw { id: string; title: string; place: string; group: number; fields: Record<string, string> }

export function parse(root: string): { map: MapData; details: Details[] } {
  const listDir = join(root, 'docs/lesson-list')
  const index = readFileSync(join(root, 'docs/lesson-list.md'), 'utf8')
  const places: (Place & { file: string })[] = []
  const table = createTermTable(readFileSync(join(root, 'docs/terms.md'), 'utf8'))
  const raws: Raw[] = []

  // まとまりの順番と名前は、「全体の地図」の表から取る
  for (const line of index.split('\n')) {
    const m = line.match(/^\| \[\*\*([A-Z])\*\* (.+?)\]\(lesson-list\/([\w-]+\.md)\) \| (.+?) \|/)
    if (m) places.push({ key: m[1], name: m[2], about: plain(m[4]), file: m[3], groups: [] })
  }
  const files = readdirSync(listDir).filter((f) => f.endsWith('.md'))
  const unknown = files.filter((f) => !places.some((p) => p.file === f))
  if (unknown.length) throw new Error(`docs/lesson-list.md の表に無いファイルがあります: ${unknown.join(', ')}`)

  for (const place of places) {
    let raw: Raw | undefined
    for (const line of readFileSync(join(listDir, place.file), 'utf8').split('\n')) {
      const group = line.match(/^## (.+)$/)
      const lesson = line.match(/^### ([A-Z]\d{2,3}) (.+)$/)
      const field = line.match(FIELD)
      if (group) place.groups.push(plain(group[1]))
      else if (lesson) {
        raw = { id: lesson[1], title: plain(lesson[2]), place: place.key, group: place.groups.length - 1, fields: {} }
        if (raw.group < 0) throw new Error(`${raw.id} の前に「## 」の見出しがありません`)
        raws.push(raw)
      } else if (field && raw) raw.fields[field[1]] = field[2]
    }
  }

  const ready = new Set(
    readdirSync(join(root, 'lessons')).filter((name) => existsSync(join(root, 'lessons', name, 'index.html'))),
  )
  const reading = (slug: string) => existsSync(join(root, 'reading', `${slug}.md`))
  const details: Details[] = []
  const lessons = raws.map((raw): Lesson & { beforeIds: string[]; nearIds: string[] } => {
    const slug = raw.fields['置き場所']?.match(/^`lessons\/([a-z0-9-]+)\/`$/)?.[1]
    if (!slug) throw new Error(`${raw.id} の「置き場所」が読めません`)
    const priority = Number(raw.fields['優先度'])
    if (![1, 2, 3].includes(priority)) throw new Error(`${raw.id} の「優先度」が 1〜3 ではありません`)
    details.push({ why: plain(raw.fields['原因と結果'] ?? ''), can: plain(raw.fields['判断できるようになること'] ?? '') })
    return {
      id: raw.id, slug, title: raw.title, place: raw.place, group: raw.group, priority, ready: ready.has(slug), reading: reading(slug),
      terms: [
        table.indexes(words(raw.fields['土台から説明することば'])),
        table.indexes([...words(raw.fields['見出し語']), ...words(raw.fields['中で短く説明することば'])]),
        table.indexes(words(raw.fields['題材'])),
      ],
      before: [], near: [],
      beforeIds: references(raw.fields['対象と前提']), nearIds: references(raw.fields['関連']),
    }
  })
  // 一覧に載っていない、公開済みのレッスン
  for (const e of extras) {
    const place = places.find((p) => p.key === e.place)
    const group = place?.groups.indexOf(e.group) ?? -1
    if (group < 0) throw new Error(`map/extras.ts の ${e.id} の置き場所(${e.place} / ${e.group})が一覧にありません`)
    lessons.push({ id: e.id, slug: e.slug, title: e.title, place: e.place, group, priority: 1, ready: ready.has(e.slug), reading: reading(e.slug), terms: [table.indexes(e.words), table.indexes(e.inside), table.indexes(e.topics)], before: [], near: [], beforeIds: [], nearIds: [] })
    details.push({ why: e.why, can: e.can })
  }

  const at = new Map(lessons.map((l, i) => [l.id, i]))
  if (at.size !== lessons.length) throw new Error('同じ番号の項目があります')
  if (new Set(lessons.map((l) => l.slug)).size !== lessons.length) throw new Error('「置き場所」が同じ項目があります')
  const lost = [...ready].filter((slug) => !lessons.some((l) => l.slug === slug))
  if (lost.length) console.warn(`地図に載らないレッスンがあります: ${lost.join(', ')}。一覧の「置き場所」を、フォルダ名に合わせてください`)
  const find = (from: string, id: string) => {
    const i = at.get(id)
    if (i === undefined) throw new Error(`${from} が指している ${id} がありません`)
    return i
  }

  // おすすめの進み方の表
  const routes: MapData['routes'] = []
  const section = index.slice(index.indexOf('## おすすめの進み方'), index.indexOf('## 題材ごとの項目'))
  for (const line of section.split('\n').filter((l) => l.startsWith('| **'))) {
    const [who, order] = cells(line)
    const [name, about = ''] = who.split('<br>').map(plain)
    routes.push({ name, about, steps: references(order).map((id) => find(`「${name}」の進み方`, id)) })
  }

  // 「ことばの索引」にだけ書いてあることばも、探せるようにする
  const glossary = index.slice(index.indexOf('## ことばの索引'), index.indexOf('**レッスンの中で、開くと出る'))
  for (const line of glossary.split('\n').filter((l) => l.startsWith('| '))) {
    const [names, target = ''] = cells(line)
    for (const id of references(target)) {
      const lesson = lessons[find('ことばの索引', id)]
      lesson.terms[0] = [...new Set([...lesson.terms[0], ...table.indexes(words(names))])]
    }
  }

  // 同じことばは、いちばん主な所にだけ残す
  for (const { terms } of lessons) {
    terms[1] = terms[1].filter((t) => !terms[0].includes(t))
    terms[2] = terms[2].filter((t) => !terms[0].includes(t) && !terms[1].includes(t))
  }

  return {
    map: {
      places: places.map(({ key, name, about, groups }) => ({ key, name, about, groups })),
      terms: table.terms,
      lessons: lessons.map(({ beforeIds, nearIds, ...l }) => ({
        ...l,
        before: beforeIds.map((id) => find(l.id, id)),
        near: nearIds.map((id) => find(l.id, id)),
      })),
      routes,
    },
    details,
  }
}
