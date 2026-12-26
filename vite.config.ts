import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { parse } from './map/parse.ts'
import { writeReading } from './reading/build.ts'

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

export default defineConfig({
  base: './', // どの URL の下に置いても動くようにする
  plugins: [blockNetwork, lessonMap, readingLink],
  build: {
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    rolldownOptions: { input: [resolve(root, 'index.html'), resolve(root, 'map/index.html'), resolve(root, 'list/index.html'), ...lessons, ...readings] },
  },
})
