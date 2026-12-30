import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { parse } from './map/parse.ts'
import { writeReading } from './reading/build.ts'
import { describe, headTags, ICON, sitemap } from './site/meta.ts'

const root = import.meta.dirname

// lessons/ の下にフォルダと index.html を置くだけで、1つのページとして公開される
const lessons = readdirSync(resolve(root, 'lessons'))
  .map((name) => resolve(root, 'lessons', name, 'index.html'))
  .filter((path) => existsSync(path))

// 文章で読みたい人のための読み物。reading/<フォルダ名>.md から、reading/<フォルダ名>/index.html を作る(docs/reading.md)
const readings = writeReading(root)

// レッスンのページに、同じ題材の読み物の場所を書いておく。見出しの右の「⋯」が、これを見て「文章で読む」を出す(shared/settings.ts)
const readingLink: Plugin = {
  name: 'reading-link',
  transformIndexHtml(_html, { filename }) {
    const slug = filename.replaceAll('\\', '/').match(/\/lessons\/([a-z0-9-]+)\/index\.html$/)?.[1]
    if (!slug || !existsSync(resolve(root, 'reading', `${slug}.md`))) return
    return [{ tag: 'meta', attrs: { name: 'toggle-academy:reading', content: `../../reading/${slug}/index.html` }, injectTo: 'head' }]
  },
  configureServer(server) {
    server.watcher.add(resolve(root, 'reading'))
    server.watcher.on('change', (file) => {
      if (!/reading.[a-z0-9-]+\.md$/.test(file.replaceAll('\\', '/'))) return
      try {
        writeReading(root)
      } catch (e) {
        server.config.logger.error((e as Error).message)
      }
      server.ws.send({ type: 'full-reload' })
    })
  },
}

// 外部との通信をブラウザ側でも止める。開発中は Vite の通信が要るので、ビルド時だけ入れる
const blockNetwork: Plugin = {
  name: 'block-network',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'",
      },
      injectTo: 'head-prepend',
    },
  ],
}

// 教材の一覧(docs/lesson-list)と見出し語の表(docs/terms.md)から、地図と索引のデータを作る。
// 詳しい文は重いので分けておき、要るときだけ読み込む。CSP で fetch も止めているので、JSON ではなく JS として渡す
const lessonMap: Plugin = {
  name: 'lesson-map',
  resolveId: (id) => (id === 'virtual:lesson-map' || id === 'virtual:lesson-details' ? `\0${id}` : undefined),
  load(id) {
    if (id !== '\0virtual:lesson-map' && id !== '\0virtual:lesson-details') return
    const { map, details } = parse(root)
    const json = JSON.stringify(id.endsWith('map') ? map : details)
    return `export default JSON.parse(${JSON.stringify(json)})`
  },
  configureServer(server) {
    server.watcher.add(resolve(root, 'docs'))
    server.watcher.on('change', (file) => {
      if (!/lesson-list|docs.terms\.md/.test(file)) return
      server.moduleGraph.invalidateAll()
      server.ws.send({ type: 'full-reload' })
    })
  },
}

// 検索や SNS で見つけてもらうための情報(site/meta.ts)。全部のページに、説明、canonical、OGP を足し、sitemap.xml を作る。
// レッスンを作るセッションは何もしなくてよい。見つからないときのページ(404.html)は、検索に出さない
let mapData: ReturnType<typeof parse>['map'] | undefined
const siteMeta: Plugin = {
  name: 'site-meta',
  apply: 'build',
  buildStart() {
    mapData = parse(root).map // ページごとに読み直さない
  },
  transformIndexHtml(html, { filename }) {
    const path = filename.replaceAll('\\', '/').slice(root.replaceAll('\\', '/').length + 1)
    const withIcon = html.replace('<link rel="icon" href="data:,">', `<link rel="icon" href="${ICON}">`)
    if (path === '404.html') return withIcon
    return { html: withIcon, tags: headTags(path, html, describe(path, html, mapData ?? parse(root).map)).map((t) => ({ ...t, injectTo: 'head' as const })) }
  },
  // ページの HTML は、ほかの部品が書き出したあとにそろうので、書き終えてから dist/ を見て作る
  writeBundle({ dir }, bundle) {
    const pages = Object.keys(bundle).filter((f) => f.endsWith('.html') && f !== '404.html')
    writeFileSync(resolve(dir ?? resolve(root, 'dist'), 'sitemap.xml'), sitemap(pages))
  },
}

export default defineConfig({
  base: './', // どの URL の下に置いても動くようにする
  plugins: [blockNetwork, lessonMap, readingLink, siteMeta],
  build: {
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    rolldownOptions: { input: [resolve(root, 'index.html'), resolve(root, '404.html'), resolve(root, 'map/index.html'), resolve(root, 'list/index.html'), ...lessons, ...readings] },
  },
})
