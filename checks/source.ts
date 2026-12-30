// 書いたものを、動かさずに確かめる: レッスンの作り、通信、個人や勤務先の情報、文書のリンク、Actions、部品
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { filesIn, lessonSlugs, publicFiles, read, report, root } from './files.ts'
import { checkCode, checkLesson, checkLock, checkPrivacy, checkWorkflow, hasPrivateWord, markdownLinks, taNames, walkIds } from './rules.ts'

const docs = ['README.md', ...filesIn('docs').filter((f) => f.endsWith('.md'))]
// 公開するプログラムと文。フォルダが増えたら足す
const pages = ['index.html', ...['lessons', 'shared', 'map', 'list', 'reading'].flatMap(filesIn)].filter((f) => /\.(html|ts|css|svg|json)$/.test(f) && !/^reading\/[^/]+\/index\.html$/.test(f))
// 読み物の元。公開する文なので、個人や勤務先の情報を同じように確かめる(docs/reading.md)
const readings = filesIn('reading').filter((f) => f.endsWith('.md'))
const list = filesIn('docs/lesson-list')
const listed = new Set(list.flatMap((f) => [...read(f).matchAll(/\*\*置き場所\*\*: `lessons\/([^/`]+)\/`/g)].map((m) => m[1])))

// 共通の部品が使う class 名(ta- で始まる)。shared/ の CSS と、部品のプログラムが付ける名前
const shared = new Set(filesIn('shared').filter((f) => /\.(css|ts)$/.test(f) && !f.endsWith('.test.ts')).flatMap((f) => taNames(read(f))))
report('レッスンの作り', lessonSlugs().flatMap((slug) => {
  const files = Object.fromEntries(filesIn(`lessons/${slug}`).filter((f) => /\.(html|ts|css)$/.test(f)).map((f) => [f.slice(`lessons/${slug}/`.length), read(f)]))
  return checkLesson({ slug, files }, listed, shared)
}))
report('通信や、危ない書き方がない', pages.filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts')).flatMap((f) => checkCode(f, read(f))))
report('本物の宛先や、個人の情報がない', [...pages, ...docs, ...readings].flatMap((f) => checkPrivacy(f, read(f))))
if (process.env.PRIVATE_WORDS)
  // プルリクエストの本文は、ファイルとは別に足す。本文が空のとき(main への push や週1回の確認)に、フォルダを読もうとして止まらないように
  report('出してはいけない言葉がない', hasPrivateWord([...publicFiles().map(read), process.env.PR_TITLE ?? '', process.env.PR_BODY ?? ''], process.env.PRIVATE_WORDS)
    ? ['見つかりました。公開の記録に残るので、場所と言葉はここに出しません。手元で PRIVATE_WORDS の言葉を探してください'] : [])

const heading = (text: string) => new Set([...text.matchAll(/^#+ (.+)$/gm)].map((m) => m[1].toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-')))
report('文書のリンク', docs.flatMap((f) => markdownLinks(read(f)).flatMap((link) => {
  const [path, hash] = decodeURIComponent(link).split('#')
  const target = path ? join(dirname(f), path) : f
  if (!existsSync(join(root, target))) return [`${f}: リンク切れです(${link})`]
  return hash && target.endsWith('.md') && !heading(read(target)).has(hash) ? [`${f}: リンク先に、その見出しがありません(${link})`] : []
})))

// 一覧の中で、番号と題名の組がずれていないか
const titles = new Map(list.flatMap((f) => [...read(f).matchAll(/^### ([A-Z]\d+) (.+)$/gm)].map((m) => [m[1], m[2]] as const)))
const same = (title: string) => title.replace(/[「」『』`]/g, '')
report('一覧の番号と題名', [...list, 'docs/lesson-list.md'].flatMap((f) => [...read(f).matchAll(/(?<![A-Za-z0-9])([A-Z]\d{2,3})「((?:[^「」]|「[^」]*」)*)」/g)].flatMap(([, id, title]) =>
  /^C0[123]$/.test(id) ? [] : !titles.has(id) ? [`${f}: ${id} がありません`] : same(titles.get(id)!) !== same(title) ? [`${f}: ${id} の題名が違います(${title})`] : [])))

// 押して確かめる一覧(docs/walkthrough.md)の番号が、プルリクエストのひな形に全部ある
const template = read('.github/pull_request_template.md')
report('ひな形に、押して確かめる一覧が全部ある', walkIds(read('docs/walkthrough.md')).filter((id) => !new RegExp(`^- \\[ \\] ${id}\\b`, 'm').test(template)).map((id) => `.github/pull_request_template.md: docs/walkthrough.md の ${id} がありません`))
report('GitHub Actions', filesIn('.github/workflows').flatMap((f) => checkWorkflow(f, read(f))))
report('部品の出どころ', checkLock(JSON.parse(read('package-lock.json'))))
