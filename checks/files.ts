import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

export const root = resolve(import.meta.dirname, '..')
export const read = (path: string) => readFileSync(join(root, path), 'utf8')
/** dir の下の全部のファイル。リポジトリの一番上からの道で返す */
export function filesIn(dir: string): string[] {
  const full = join(root, dir)
  if (!existsSync(full)) return []
  return readdirSync(full, { recursive: true, encoding: 'utf8' })
    .map((f) => relative(root, join(full, f)).replaceAll('\\', '/'))
    .filter((f) => statSync(join(root, f)).isFile())
    .sort()
}
/** 公開される文の全部。Git に入っている、文字のファイル(部品の一覧は、長い記号の並びに当たるので除く) */
export const publicFiles = () =>
  execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0')
    .filter((f) => /(^|\/)[^.]+$|\.(html|ts|css|svg|json|md|ya?ml|txt)$/.test(f) && f !== 'package-lock.json' && existsSync(join(root, f)))
export const lessonSlugs = () =>
  readdirSync(join(root, 'lessons'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)

/** 見つけた問題を出して、あれば失敗で終わる */
export function report(name: string, problems: string[]) {
  if (!problems.length) return console.log(`○ ${name}`)
  console.error(`× ${name}: ${problems.length}件`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exitCode = 1
}
