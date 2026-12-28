// 検索や SNS で見つけてもらうための、ページの頭の情報と sitemap.xml。vite.config.ts が、ビルドのたびに全部のページへ入れる。
// レッスンを足すセッションは、ここを気にしなくてよい。題名とことばは、教材の一覧(docs/lesson-list)から取る
import type { MapData } from '../map/types.ts'

/** 公開している場所。canonical、OGP、sitemap.xml は、この下の絶対アドレスで書く決まり */
export const SITE = 'https://p-ota-q.github.io/toggle-academy/'
export const SITE_NAME = 'Toggle Academy'

/** dist/ からの道(lessons/coding/index.html)を、公開のアドレスにする。index.html は付けず、フォルダの形にそろえる */
export const pageUrl = (path: string) => SITE + path.replace(/(^|\/)index\.html$/, '$1')

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const unescape = (s: string) => s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&')

/** 題名の終わりに句点を足す。？や！で終わっていれば足さない */
const sentence = (s: string) => (/[。？！?!」]$/.test(s) ? s : `${s}。`)

/** レッスンの説明文。検索結果の題名の下に出る */
export const lessonDescription = (title: string, words: string[]) =>
  `${sentence(title)}${words.length ? `${words.join('、')}を、` : ''}コードを書かずに、スマホでさわって確かめる無料のレッスンです。`

/** 読み物の説明文 */
export const readingDescription = (title: string) => `${sentence(title)}レッスンと同じ題材を、文章で読めるページです。`

/** ページの HTML から、題名と説明を読む */
export function readHead(html: string) {
  const title = unescape(html.match(/<title>([^<]*)<\/title>/)?.[1].trim() ?? '')
  const description = unescape(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '')
  return { title, description }
}

/** dist/ からの道ごとに、説明文を決める。HTML に説明が書いてあれば、それを使う */
export function describe(path: string, html: string, data: MapData): string {
  const head = readHead(html)
  if (head.description) return head.description
  const slug = path.match(/^(lessons|reading)\/([a-z0-9-]+)\/index\.html$/)
  const lesson = slug && data.lessons.find((l) => l.slug === slug[2])
  if (!lesson) return `${SITE_NAME}。コードを書かずに、スマホでさわって学ぶ無料の教材です。`
  if (slug[1] === 'reading') return readingDescription(head.title.replace(/ \|.*$/, '') || lesson.title)
  return lessonDescription(lesson.title, lesson.terms[0].map((t) => data.terms[t].name))
}

/** ページの頭に足すもの。説明がまだ無いページにだけ description を足す */
export function headTags(path: string, html: string, description: string) {
  const { title } = readHead(html)
  const url = pageUrl(path)
  const tags: { tag: string; attrs: Record<string, string> }[] = []
  if (!readHead(html).description) tags.push({ tag: 'meta', attrs: { name: 'description', content: description } })
  tags.push(
    { tag: 'link', attrs: { rel: 'canonical', href: url } },
    { tag: 'meta', attrs: { property: 'og:type', content: path === 'index.html' ? 'website' : 'article' } },
    { tag: 'meta', attrs: { property: 'og:site_name', content: SITE_NAME } },
    { tag: 'meta', attrs: { property: 'og:title', content: title } },
    { tag: 'meta', attrs: { property: 'og:description', content: description } },
    { tag: 'meta', attrs: { property: 'og:url', content: url } },
    { tag: 'meta', attrs: { property: 'og:locale', content: 'ja_JP' } },
    { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary' } },
  )
  return tags
}

/** 見つけてほしいページの一覧。開けるレッスンと読み物だけを入れる(まだ無いレッスンは入れない) */
export function sitemap(paths: string[]) {
  const urls = paths.filter((p) => p.endsWith('index.html')).map(pageUrl).sort()
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escape(u)}</loc></url>`).join('\n')}
</urlset>
`
}

/** トップと同じ、スイッチの形のアイコン。レッスンや地図の「data:,」(空のアイコン)を、これに置きかえる */
export const ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect y='7' width='32' height='18' rx='9' fill='%2300695c'/%3E%3Ccircle cx='23' cy='16' r='6.5' fill='white'/%3E%3C/svg%3E"
