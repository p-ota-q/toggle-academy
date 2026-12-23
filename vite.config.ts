import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

const root = import.meta.dirname

// lessons/ の下にフォルダと index.html を置くだけで、1つのページとして公開される
const lessons = readdirSync(resolve(root, 'lessons'))
  .map((name) => resolve(root, 'lessons', name, 'index.html'))
  .filter((path) => existsSync(path))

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

export default defineConfig({
  base: './', // どの URL の下に置いても動くようにする
  plugins: [blockNetwork],
  build: {
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    rolldownOptions: { input: [resolve(root, 'index.html'), ...lessons] },
  },
})
