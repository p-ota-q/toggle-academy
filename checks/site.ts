// ビルドしてできた dist/ を確かめる: CSP、リンク切れ、外部からの読み込み、重さ
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { filesIn, read, report, root } from './files.ts'
import { checkBuiltHtml } from './rules.ts'

const files = filesIn('dist').map((f) => f.slice('dist/'.length))
if (!files.length) throw new Error('dist/ がありません。先に npm run build をしてください')
const has = new Set(files)
const html = files.filter((f) => f.endsWith('.html'))
report('CSP とリンク', html.flatMap((f) => checkBuiltHtml(f, read(`dist/${f}`), (p) => has.has(p), (p) => read(`dist/${p}`))))
report('見た目のファイルが、外部から読み込まない', files.filter((f) => f.endsWith('.css')).flatMap((f) =>
  /(url\(\s*['"]?|@import\s+['"])(https?:)?\/\//.test(read(`dist/${f}`)) ? [`${f}: 外部のアドレスがあります`] : []))

// Pages に置けるのは全部で約1GB。1100本を超えるので、1本あたりの余裕は小さい
const size = (f: string) => statSync(join(root, 'dist', f)).size
const LIMIT = 700 * 1024
report('重さ', html.flatMap((f) => {
  const seen = new Set<string>()
  const add = (path: string) => {
    if (seen.has(path) || !has.has(path)) return
    seen.add(path)
    if (!/\.(html|js|css)$/.test(path)) return
    // 後から読み込むものも含めて、名前が出てくるファイルを全部数える
    for (const name of read(`dist/${path}`).match(/[\w-]+\.(js|css|png|jpe?g|webp|avif|svg|gif|mp3|m4a|mp4|webm|woff2)/g) ?? []) add(`assets/${name}`)
  }
  add(f)
  const total = [...seen].reduce((sum, p) => sum + size(p), 0)
  return f.startsWith('lessons/') && total > LIMIT ? [`${f}: ${Math.round(total / 1024)}KB です。1本 ${LIMIT / 1024}KB までにします`] : []
}))
