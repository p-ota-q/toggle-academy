// できあがったページを、スマホの大きさのブラウザで本当に開いて確かめる。
// 使い方: node checks/pages.ts [レッスンのフォルダ名 ...]。名前を付けなければ全部
import { createServer } from 'node:http'
import { availableParallelism } from 'node:os'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { readFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright'
import { filesIn, report, root } from './files.ts'

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const only = process.argv.slice(2)
const files = new Set(filesIn('dist').map((f) => f.slice(5)))
const targets = [...files].filter((f) => f.endsWith('.html')).filter((f) => !only.length || !f.startsWith('lessons/') || only.includes(f.split('/')[1]))
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' }

// Pages と同じように、/toggle-academy/ の下に置く
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname).replace(/^\/toggle-academy\//, '')
  const file = path === '' || path.endsWith('/') ? `${path}index.html` : path
  if (!files.has(file)) return void res.writeHead(404).end()
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(join(root, 'dist', file)))
})
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`

/** 今の画面で、いつでも成り立つはずのこと */
async function look(page: Page, where: string, problems: string[]) {
  // はみ出すと innerWidth も広がるので、決めた幅と比べる
  const wide = (await page.evaluate(() => document.documentElement.scrollWidth)) - page.viewportSize()!.width
  if (wide > 1) problems.push(`${where}: 横に ${wide}px はみ出しています`)
  const found = await page.evaluate(async () => {
    const { violations } = await (globalThis as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'] })
    return violations.map((v: any) => `${v.help} [${v.id}] ${v.nodes.slice(0, 3).map((n: any) => n.target.join(' ')).join(' / ')}`)
  })
  for (const f of found) problems.push(`${where}: ${f}`)
}
const scene = (page: Page, to?: number) =>
  page.evaluate((to) => {
    const detail: { to?: number; index?: number; count?: number } = { to }
    document.dispatchEvent(new CustomEvent('toggle-academy:scene', { detail }))
    return detail
  }, to)
/** 動きが落ち着いて、文が変わらなくなるまで待つ(長くても3秒) */
async function settle(page: Page) {
  let before = ''
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(300)
    const now = await words(page)
    if (now === before) return now
    before = now
  }
  return before
}
const words = (page: Page) => page.evaluate(() => ['#mission', '#controls'].map((s) => document.querySelector<HTMLElement>(s)?.innerText.trim() ?? '').join('\n'))

async function checkPage(file: string): Promise<string[]> {
  const problems: string[] = []
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ja-JP' })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => problems.push(`${file}: エラーで止まりました(${e.message})`))
  page.on('console', (m) => m.type() === 'error' && problems.push(`${file}: ${m.text().slice(0, 200)}`))
  await context.route('**/*', (route) => {
    const url = route.request().url()
    if (url.startsWith(origin) || url.startsWith('data:')) return route.continue()
    problems.push(`${file}: 外部へ通信しようとしました(${new URL(url).host})`)
    return route.abort()
  })
  try {
    // 確認の道具は、ページの CSP の外から入れる
    await page.addInitScript(axe)
    await page.goto(`${origin}/toggle-academy/${file}`)
    await settle(page)
    await look(page, file, problems)
    if (file.startsWith('lessons/')) await checkScenes(page, file, problems)
    // 横向きや、広い画面でもはみ出さない
    for (const size of [{ width: 844, height: 390 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size)
      const wide = (await page.evaluate(() => document.documentElement.scrollWidth)) - size.width
      if (wide > 1) problems.push(`${file}: 幅 ${size.width}px で、横に ${wide}px はみ出しています`)
    }
  } catch (e) {
    problems.push(`${file}: 確かめている途中で止まりました(${(e as Error).message.split('\n')[0]})`)
  }
  await context.close()
  return [...new Set(problems)]
}

async function checkScenes(page: Page, file: string, problems: string[]) {
  const { count } = await scene(page)
  if (!count) return void problems.push(`${file}: 場面が shared/scenes.ts で作られていません(基準1)`)
  const back = page.locator('#scene-back')
  let fresh = ''
  for (let i = 0; i < count; i++) {
    const where = `${file} の場面${i + 1}`
    await scene(page, i)
    const now = await settle(page)
    if (!now.trim()) problems.push(`${where}: 何をする場面かの文も、操作もありません`)
    await look(page, where, problems)
    // 基準2: 主な操作は親指の届く下に、押しやすい大きさで
    const buttons = await page.locator('#controls button:visible, #controls a:visible').evaluateAll((all) => all.map((b) => {
      const r = b.getBoundingClientRect()
      return { name: b.textContent?.trim() ?? '', middle: (r.top + r.height / 2) / innerHeight, height: r.height, width: r.width, bottom: r.bottom - innerHeight }
    }))
    for (const b of buttons) {
      if (b.height < 44 || b.width < 44) problems.push(`${where}: 「${b.name}」が小さすぎます(${Math.round(b.width)}×${Math.round(b.height)}px。44px 以上に)`)
      if (b.middle < 0.45) problems.push(`${where}: 「${b.name}」が画面の上のほうにあります。主な操作は親指の届く下に置きます(基準2)`)
      if (b.bottom > 1) problems.push(`${where}: 「${b.name}」が画面の下に隠れています(基準2)`)
    }
    // 基準1: どの場面からも戻れて、戻った先に前の続きが残らない
    if ((await back.isVisible()) !== i > 0) problems.push(`${where}: ${i ? '「1つ前の場面」が見えません' : '最初の場面に「1つ前の場面」が出ています'}(基準1)`)
    else if (i > 0) {
      await back.click()
      const after = await settle(page)
      const { index } = await scene(page)
      if (index !== i - 1) problems.push(`${where}: 「1つ前の場面」で、前の場面に戻りません(基準1)`)
      else if (after !== fresh) problems.push(`${where}: 戻った先の文や操作が、初めて来たときと違います。場面に入るたびに、状態を一から作り直します(基準1)`)
    }
    fresh = now
  }
}

const browser = await chromium.launch()
const queue = [...targets]
const problems: string[] = []
await Promise.all(Array.from({ length: Math.min(4, availableParallelism(), queue.length) }, async () => {
  for (let file = queue.shift(); file; file = queue.shift()) {
    const found = await checkPage(file)
    console.log(`${found.length ? '×' : '○'} ${file}`)
    problems.push(...found)
  }
}))
await browser.close()
server.close()
report(`ブラウザで開いて確かめる(${targets.length}ページ)`, problems)
