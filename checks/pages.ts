// できあがったページを、スマホの大きさのブラウザで本当に開いて確かめる。
// 使い方: node checks/pages.ts [レッスンのフォルダ名 ...]。名前を付けなければ全部
import { createServer } from 'node:http'
import { availableParallelism } from 'node:os'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { readFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright'
import { filesIn, report, root } from './files.ts'
import { mkdirSync } from 'node:fs'

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const only = process.argv.slice(2)
// SHOTS=フォルダ のとき、場面ごとと、押したあとの画面を残す(npm run shots)。レビュー役が見るため
const SHOTS = process.env.SHOTS
async function shot(page: Page, file: string, name: string) {
  if (!SHOTS || !file.startsWith('lessons/')) return
  const dir = join(root, SHOTS, file.split('/')[1])
  mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: join(dir, `${name}.png`) })
}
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
  // W19: 吹き出しや札の文字が、枠からはみ出さない。枠(rect)と文字(text)を同じ <g> に入れた絵を見る
  const spills = await page.evaluate(() => [...document.querySelectorAll('svg g')].flatMap((g) => {
    const box = [...g.children].find((c): c is SVGRectElement => c instanceof SVGRectElement && c.getAttribute('visibility') !== 'hidden')
    if (!box || getComputedStyle(g).visibility === 'hidden') return []
    const b = box.getBBox()
    return [...g.children].filter((c): c is SVGTextElement => c instanceof SVGTextElement && Boolean(c.textContent?.trim())).filter((t) => {
      const r = t.getBBox()
      return r.width > 0 && (r.x < b.x - 1 || r.y < b.y - 1 || r.x + r.width > b.x + b.width + 1 || r.y + r.height > b.y + b.height + 1)
    }).map((t) => t.textContent!.trim().slice(0, 20))
  }))
  for (const t of new Set(spills)) problems.push(`${where}: 「${t}」が枠からはみ出しています(W19)`)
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
    if (file.startsWith('lessons/')) {
      await checkScenes(page, file, problems)
      await pressAll(page, file, problems)
    }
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
    await shot(page, file, `scene-${i + 1}`)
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

/** 画面の中身の目印。動いたかどうかを比べるのに使う */
const shape = (page: Page, part = 'body') => page.evaluate((part) => document.querySelector(part)?.innerHTML ?? '', part)
/** 押して確かめる候補。戻る、言葉の補足、ほかのページへのリンクは別に見る */
const CHOICES = 'main button:visible:enabled:not(.term):not(.term-note-close), #controls button:visible:enabled:not(.term):not(.term-note-close)'

/** docs/walkthrough.md のうち、機械で押して分かるもの。場面ごとに、ボタンを1つずつ押す */
async function pressAll(page: Page, file: string, problems: string[]) {
  const { count = 0 } = await scene(page)
  let pressed = 0
  for (let i = 0; i < count; i++) {
    const where = `${file} の場面${i + 1}`
    await scene(page, i)
    await settle(page)
    // W14: 言葉の補足は、押すと開く
    const term = page.locator('.term:visible').first()
    if (await term.count()) {
      await term.click()
      if (!(await page.locator('.term-note:visible').count())) problems.push(`${where}: 言葉「${(await term.innerText()).trim()}」を押しても、説明が開きません(W14)`)
      await term.click().catch(() => {})
    }
    const total = Math.min(8, await page.locator(CHOICES).count())
    for (let k = 0; k < total; k++) {
      await scene(page, i)
      await settle(page)
      const choice = page.locator(CHOICES).nth(k)
      if (!(await choice.count())) break
      const name = (await choice.innerText().catch(() => '')).trim().replace(/\s+/g, ' ').slice(0, 20) || (await choice.getAttribute('aria-label')) || `${k + 1}番目のボタン`
      const before = await shape(page)
      const beforeMain = await shape(page, 'main')
      await choice.click()
      pressed += 1
      // W10: 押したら、3秒以内に必ず何かが動く
      let moved = false
      for (let t = 0; t < 10 && !moved; t++) {
        await page.waitForTimeout(300)
        moved = (await shape(page)) !== before
      }
      if (!moved) {
        problems.push(`${where}: 「${name}」を押しても、3秒たっても何も変わりません。止まったように見えます(W10)`)
        continue
      }
      await settle(page)
      await shot(page, file, `scene-${i + 1}-press-${k + 1}`)
      const { index } = await scene(page)
      if (index !== i) continue // 次の場面へ進むボタン
      // W21: ダイアログは画面のまん中に開く
      const dialog = await page.locator('dialog[open]').evaluateAll((all) => all.map((d) => { const r = d.getBoundingClientRect(); return (r.top + r.height / 2) / innerHeight }))
      for (const middle of dialog) if (Math.abs(middle - 0.5) > 0.15) problems.push(`${where}: 「${name}」で開く窓が、画面のまん中から外れています(W21)`)
      if (dialog.length) {
        await page.keyboard.press('Escape')
        continue
      }
      const wrong = page.locator('.verdict.wrong:visible')
      if (await wrong.count()) {
        // W11: 不正解でも、絵の中で何かが起きる
        if ((await shape(page, 'main')) === beforeMain) problems.push(`${where}: 「${name}」は不正解ですが、絵の中が何も変わりません。その答えで何が起きるかを見せます(W11)`)
        // W23: 不正解のあと、同じ場面でもう一度選べる
        if (!(await page.locator(CHOICES).count())) problems.push(`${where}: 「${name}」で不正解のあと、もう一度選べるボタンがありません(W23)`)
      }
      // W13: 続けて別の答えを押したら、前の ○× はすぐ消える
      const shown = page.locator('.verdict:visible')
      const verdict = (await shown.count()) ? await shown.first().elementHandle() : null
      const other = page.locator(CHOICES).nth(k === 0 ? 1 : 0)
      if (verdict && (await other.count())) {
        await other.click()
        await page.waitForTimeout(150)
        if (await verdict.evaluate((v) => v.isConnected && (v as HTMLElement).offsetParent !== null)) problems.push(`${where}: 「${name}」のあとに別の答えを押しても、前の ○× が残っています(W13)`)
      }
    }
  }
  console.log(`  ${file}: ${count} 場面で、ボタンを ${pressed} 回押した`)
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
