// reading/ の Markdown から、読み物のページ(reading/<フォルダ名>/index.html)を作る。vite.config.ts が、ビルドと開発のたびに呼ぶ。
// 作ったページはリポジトリに置かない(.gitignore)。元の Markdown とずれないようにするため
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from '../map/parse.ts'
import { page, parseGlossary, render } from './render.ts'

/** 読み物のフォルダ名(= レッスンのフォルダ名)。terms.md は、ことばの補足なので除く */
export const readingSlugs = (root: string) =>
  readdirSync(join(root, 'reading')).filter((f) => /^[a-z0-9-]+\.md$/.test(f) && f !== 'terms.md').map((f) => f.slice(0, -3)).sort()

/** 全部の読み物のページを書き出し、そのページの道を返す */
export function writeReading(root: string): string[] {
  const dir = join(root, 'reading')
  const glossary = parseGlossary(readFileSync(join(dir, 'terms.md'), 'utf8'))
  const { lessons } = parse(root).map
  const bySlug = new Map(lessons.map((l) => [l.slug, l]))
  const slugs = readingSlugs(root)
  const problems: string[] = []
  // 前に作ったページで、元の Markdown が消えたものは片づける
  for (const name of readdirSync(dir, { withFileTypes: true }))
    if (name.isDirectory() && !slugs.includes(name.name) && existsSync(join(dir, name.name, 'index.html'))) rmSync(join(dir, name.name), { recursive: true })
  const pages = slugs.flatMap((slug) => {
    const lesson = bySlug.get(slug)
    if (!lesson) {
      problems.push(`reading/${slug}.md: 一覧(docs/lesson-list)の「置き場所」に、${slug} がありません。読み物の名前は、レッスンのフォルダ名に合わせます`)
      return []
    }
    try {
      const article = render(slug, readFileSync(join(dir, `${slug}.md`), 'utf8'), glossary)
      mkdirSync(join(dir, slug), { recursive: true })
      const out = join(dir, slug, 'index.html')
      writeFileSync(out, page(article, glossary, { lessonTitle: lesson.ready ? lesson.title : undefined }))
      return [out]
    } catch (e) {
      problems.push((e as Error).message)
      return []
    }
  })
  if (problems.length) throw new Error(`読み物の書き方に、直すところがあります\n${problems.join('\n')}`)
  return pages
}
