// できあがったページを、スマホの大きさのブラウザで本当に開いて確かめる。
// 使い方: node checks/pages.ts [レッスンのフォルダ名 ...]。名前を付けなければ全部
import { createServer } from 'node:http'
import { availableParallelism } from 'node:os'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium, type Browser, type Page } from 'playwright'
import { filesIn, report, root } from './files.ts'
import { pending } from './not-yet.ts'

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const only = process.argv.slice(2)
// SHOTS=フォルダ のとき、場面ごとと、押したあとの画面を残す(npm run shots)。レビュー役と、ブラウザを起動できないセッションが見るため。
// CI はプルリクエストごとに撮って残し、node checks/ci-shots.ts <番号> で取り寄せられる。レッスンごとに、撮った順と、何を押したあとかを index.md に書く
const SHOTS = process.env.SHOTS
const shotLog = new Map<string, string[]>()
// レッスンと読み物は、1本ずつ分けて押して、画面を残す。読み物の画面は reading-<フォルダ名> に置く
const perLesson = (f: string) => /^(lessons|reading)\/[a-z0-9-]+\//.test(f)
const shotDir = (f: string) => (f.startsWith('reading/') ? `reading-${f.split('/')[1]}` : f.split('/')[1])
async function shot(page: Page, file: string, name: string, label: string, fullPage = false) {
  if (!SHOTS || !perLesson(file)) return
  const lesson = shotDir(file)
  const dir = join(root, SHOTS, lesson)
  mkdirSync(dir, { recursive: true })
  // 何百本分も取り寄せるので、軽い JPEG にする
  await page.screenshot({ path: join(dir, `${name}.jpg`), type: 'jpeg', quality: 70, fullPage })
  const size = page.viewportSize()
  if (!shotLog.has(lesson)) shotLog.set(lesson, [])
  shotLog.get(lesson)!.push(`- [${name}.jpg](${name}.jpg) ${size?.width}×${size?.height}px: ${label}`)
}
const files = new Set(filesIn('dist').map((f) => f.slice(5)))
// 分けて押すとき(SHARD と SHARDS)は、レッスンを順に配り、レッスン以外のページは0番が受け持つ
const shards = Number(process.env.SHARDS ?? 1)
const shard = Number(process.env.SHARD ?? 0)
const sorted = [...files].filter((f) => f.endsWith('.html')).filter((f) => !only.length || !perLesson(f) || only.includes(f.split('/')[1])).sort()
const lessonFiles = sorted.filter(perLesson)
const targets = sorted.filter((f) => (perLesson(f) ? lessonFiles.indexOf(f) % shards === shard : shard === 0))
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
    // 下に貼りついた操作欄が、スクロールの途中の要素に重なるのは、スクロールすれば押せるので問題にしない。
    // 押せる大きさと間隔は、貼りつきを外して測る(外すのは確認の間だけ)
    const stuck = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => ['sticky', 'fixed'].includes(getComputedStyle(e).position))
    for (const e of stuck) e.style.setProperty('position', 'static', 'important')
    const { violations } = await (globalThis as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'] })
    for (const e of stuck) e.style.removeProperty('position')
    return violations.map((v: any) => `${v.help} [${v.id}] ${v.nodes.slice(0, 3).map((n: any) => `${n.target.join(' ')}(${String(n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 160)}${[...(n.any ?? []), ...(n.all ?? []), ...(n.none ?? [])].flatMap((c: any) => c.relatedNodes ?? []).slice(0, 3).map((r: any) => ` 重なり: ${r.target.join(' ')}`).join('')})`).join(' / ')}`)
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
  // W19(HTML): 小さな札の文字が、途中で折り返したり、枠の外へはみ出したりしない。例: 「1,000円」が「1,00 / 0円」に折れていた
  const broken = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main *, #controls *')].flatMap((e) => {
    if ([...e.childNodes].some((n) => n.nodeType === Node.ELEMENT_NODE)) return []
    const text = e.textContent?.trim() ?? ''
    if (!text || e.closest('.ta-term-note, details:not([open]), [hidden]') || !e.getClientRects().length) return []
    const style = getComputedStyle(e)
    if (style.visibility === 'hidden') return []
    const range = document.createRange()
    range.selectNodeContents(e)
    const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)))
    // 数字の入った短い札(金額、番号、時刻など)が2行になったら、折れている。読み上げ用に隠した小さな要素は見ない
    const box = e.getBoundingClientRect()
    const folded = text.length <= 8 && /\d/.test(text) && !/\s/.test(text) && box.width >= 4 && box.height >= 4 && tops.size > 1
    // 折り返さない札で、文字が枠の外へ出ている(切って「…」にしているものは、わざとなので見ない)
    // 字の間隔などで1〜2px 出るのは見て分からないので、3px を超えたときだけ
    const spilled = e instanceof HTMLElement && style.display !== 'inline' && style.whiteSpace === 'nowrap' && style.overflowX === 'visible' && e.scrollWidth > e.clientWidth + 3
    return folded || spilled ? [text.slice(0, 20)] : []
  }))
  for (const t of new Set(broken)) problems.push(`${where}: 「${t}」が、札の中で折り返すか、はみ出しています(W19)`)
  // W40: 見えている「動きの速さ」のスライダーは、指でつかめる高さ(44px 以上)で、両はしにカメとウサギの絵がある
  const sliders = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.ta-speed-line')].filter((l) => l.offsetParent).map((l) => ({ h: l.querySelector('.ta-speed-slider')?.getBoundingClientRect().height ?? 0, ends: l.querySelectorAll('.ta-speed-end svg').length })))
  for (const s of sliders) {
    if (s.h < 44) problems.push(`${where}: 「動きの速さ」のスライダーが、指でつかむには低すぎます(高さ 44px 未満)。このページの CSS に、スライダーの形がありません(W40)`)
    if (s.ends !== 2) problems.push(`${where}: 「動きの速さ」のスライダーの両はしに、カメとウサギの絵がありません(W40)`)
  }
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
/** 結果が出るまで待ち、かかった時間を返す。文が1秒変わらず、押せる操作が出たら「出た」とみなす。
 *  押したあと(press)は、文が一度は変わるまで待つ。動きを見せてから文を出すレッスンもあるので、8秒まで待つ。
 *  8秒たっても文が変わらなければ、絵だけが変わる操作とみなして止める。
 *  押せる操作が出ないまま10秒変わらなければ、そこで止める */
async function settleTimed(page: Page, press = false) {
  const start = Date.now()
  let before = await words(page)
  let last = 0
  let still = 0
  let changed = false
  while (Date.now() - start < 20000) {
    await page.waitForTimeout(250)
    const now = await words(page)
    if (now !== before) {
      before = now
      last = Date.now() - start
      still = 0
      changed = true
      continue
    }
    still += 1
    if (press && !changed) {
      if (still >= 32) break
      continue
    }
    if (still >= 40 || (still >= 4 && (await page.locator(`${CHOICES}, #controls a`).count()))) break
  }
  return { text: before, ms: last }
}
/** 動きを減らした状態で、場面に入ってから、または押してから、結果が出るまでの時間(W31) */
const calmTimes = new Map<string, number>()
const words = (page: Page) => page.evaluate(() => ['#mission', '#voice', '#controls'].map((s) => document.querySelector<HTMLElement>(s)?.innerText.trim() ?? '').join('\n'))

/** 並びのずれ(Layout Shift)を数える。押した直後 0.5 秒のずれは、ブラウザが数えない */
const SHIFTS = `globalThis.__shift = 0; try { new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) globalThis.__shift += e.value }).observe({ type: 'layout-shift', buffered: true }) } catch {}`
const shiftSince = async (page: Page, run: () => Promise<unknown>) => {
  await page.evaluate(() => ((globalThis as any).__shift = 0))
  await run()
  return page.evaluate(() => (globalThis as any).__shift as number)
}
/** くり返す CSS の動き。duration はミリ秒 */
const loops = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).map((a) => ({ name: (a as CSSAnimation).animationName ?? '', duration: Number(a.effect?.getTiming().duration) || 0 })))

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
    await page.addInitScript(SHIFTS)
    await page.goto(`${origin}/toggle-academy/${file}`)
    await settle(page)
    await look(page, file, problems)
    if (!file.startsWith('lessons/')) await checkWraps(page, file, file, problems)
    if (file.startsWith('reading/')) await checkReading(page, file, problems)
    if (file.startsWith('lessons/')) {
      await checkScenes(page, file, problems)
      await pressAll(page, file, problems)
      await checkShortAndMoving(file, problems)
      await checkSpeeds(file, problems)
      console.log(`  ${file}: 答えのあと、理由の文と下に貼りついた操作欄を ${voiceMeasured.get(file) ?? 0} 回測った(W34、W26)`)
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

/** 読み物: 全体を1枚に撮り、ことばの補足を1つ開いても崩れないかを見る */
async function checkReading(page: Page, file: string, problems: string[]) {
  await shot(page, file, 'page', '開いたところ(ページ全体)', true)
  const term = page.locator('article button.ta-term').first()
  if (!(await term.count())) return
  await term.click()
  if (!(await page.locator('.ta-term-note').count())) problems.push(`${file}: ことばの補足を押しても、説明が開きません`)
  await look(page, `${file} の、ことばの補足を開いたあと`, problems)
  await shot(page, file, 'term', `「${(await term.innerText()).slice(0, 20)}」の補足を開いたところ`)
  await term.click()
}

async function checkScenes(page: Page, file: string, problems: string[]) {
  const { count } = await scene(page)
  if (!count) return void problems.push(`${file}: 場面が shared/scenes.ts で作られていません(基準1)`)
  const back = page.locator('#scene-back')
  let fresh = ''
  const tops: (Awaited<ReturnType<typeof figureTop>>)[] = []
  for (let i = 0; i < count; i++) {
    const where = `${file} の場面${i + 1}`
    let now = ''
    const shift = await shiftSince(page, async () => {
      await scene(page, i)
      const done = await settleTimed(page)
      now = done.text
      calmTimes.set(`${file}#${i}`, done.ms)
    })
    if (shift >= 0.25) problems.push(`${where}: 場面に入ったときに、並びが大きくずれます(${shift.toFixed(2)})。画面が跳んだように見えます(W27)`)
    // W29: 動きを減らしているときは、くり返しの動きが止まる
    for (const l of await loops(page)) problems.push(`${where}: 動きを減らしているのに、くり返しの動き(${l.name || '名前なし'})が止まりません(W29)`)
    await shot(page, file, `scene-${i + 1}`, `場面${i + 1}に入ったところ(動きを減らす)`)
    if (!now.trim()) problems.push(`${where}: 何をする場面かの文も、操作もありません`)
    await look(page, where, problems)
    const slug = file.split('/')[1]
    await checkWraps(page, file, where, problems)
    if (i < count - 1) await checkFigure(page, slug, where, problems)
    // 基準2: 主な操作は親指の届く下に、押しやすい大きさで
    const buttons = await page.locator('#controls button:visible, #controls a:visible').evaluateAll((all) => all.map((b) => {
      const r = b.getBoundingClientRect()
      return { name: b.textContent?.trim() ?? '', middle: (r.top + r.height / 2) / innerHeight, height: r.height, width: r.width, bottom: r.bottom - innerHeight }
    }))
    for (const b of buttons) {
      if (b.height < 44 || b.width < 44) problems.push(`${where}: 「${b.name}」が小さすぎます(${Math.round(b.width)}×${Math.round(b.height)}px。44px 以上に)`)
      if (b.middle < 0.3) problems.push(`${where}: 「${b.name}」が画面の上のほうにあります。指が届きにくいので、上から3割より下に置きます(W20)`)
      if (b.bottom > 1) problems.push(`${where}: 「${b.name}」が画面の下に隠れています(基準2)`)
    }
    if (!pending(slug, 'W34')) for (const t of await bottomText(page)) problems.push(`${where}: 画面の下に貼りついた欄に、説明の文があります(「${t}」)。理由や結果は、変わった行や箱のそばに要点の1文だけ出します(W34)`)
    const gap = await contentGap(page)
    if (!pending(slug, 'W35') && gap !== null && gap > 48) problems.push(`${where}: 主な操作が、内容から ${Math.round(gap)}px 離れています。見ている絵やコードのすぐ下に続けて置きます(W35)`)
    // W37: 場面が変わっても、同じ絵は同じ場所にある。上の文の行数が変わって、絵が上下にずれない
    const top = await figureTop(page)
    if (!pending(slug, 'W37') && top && tops[i - 1]?.key === top.key && Math.abs(top.top - tops[i - 1]!.top) > 4)
      problems.push(`${where}: 前の場面から進むと、絵(${top.key})が上下に ${Math.round(Math.abs(top.top - tops[i - 1]!.top))}px ずれます。上の文の場所の高さをそろえます(W37)`)
    tops[i] = top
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

/** W34: 画面の下に貼りついた欄にある、ボタン、「1つ前の場面」、短い問い(40字まで)のほかの文。理由の文(#voice)が欄の中にあれば、空でもそう返す */
const bottomText = (page: Page) => page.evaluate(() => {
  const out: string[] = []
  for (const bar of document.querySelectorAll<HTMLElement>('body *')) {
    const s = getComputedStyle(bar)
    if (!['sticky', 'fixed'].includes(s.position) || s.bottom === 'auto' || !bar.getClientRects().length) continue
    if (bar.querySelector('#voice')) out.push('理由の文の置き場所 #voice が、この欄の中にあります')
    const copy = bar.cloneNode(true) as HTMLElement
    copy.querySelectorAll('[hidden], button, a, .ta-ask, .ta-hint, .ta-term-note, #voice').forEach((e) => e.remove())
    const text = copy.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    if (text) out.push(text.slice(0, 30))
    for (const ask of bar.querySelectorAll<HTMLElement>('.ta-ask')) if ((ask.textContent?.trim().length ?? 0) > 40) out.push(ask.textContent!.trim().slice(0, 30))
  }
  return out
})
/** W37: 本文の中でいちばん大きな絵(何をするかの文、理由の文、操作の欄を除く)と、ページの上からの位置 */
const figureTop = (page: Page) => page.evaluate(() => {
  let best: { key: string; top: number } | null = null
  let area = 0
  for (const e of document.querySelectorAll<HTMLElement>('main > *')) {
    if (e.matches('#mission, #voice, .mission, .voice, .panel') || e.querySelector('#controls')) continue
    const r = e.getBoundingClientRect()
    if (r.width * r.height > area && getComputedStyle(e).visibility !== 'hidden') {
      area = r.width * r.height
      best = { key: e.id ? `#${e.id}` : `main > ${e.tagName.toLowerCase()}:nth-child(${[...e.parentElement!.children].indexOf(e) + 1})`, top: r.top + scrollY }
    }
  }
  return area > 20000 ? best : null
})
/** W26/絵: 最後の場面(まとめ)のほかの場面に入ったとき、本文の中の主な絵(いちばん大きな figure。なければ、何をするかの文、理由の文、操作の欄、終わりのまとめ(#ending、文を読む欄)を除いた、本文のいちばん大きな部分)の下の端が、
 *  下に貼りついた操作欄の上の端より下にあれば、隠れている高さ(px)。隠れていなければ null */
const figureHidden = (page: Page) => page.evaluate(() => {
  let bar = document.querySelector<HTMLElement>('#controls')
  while (bar && !(['sticky', 'fixed'].includes(getComputedStyle(bar).position) && getComputedStyle(bar).bottom !== 'auto')) bar = bar.parentElement
  if (!bar || !bar.getClientRects().length) return null
  const shown = (e: HTMLElement) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !bar!.contains(e) && !e.contains(bar!) && !e.closest('dialog, [hidden], details:not([open])')
  const area = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return r.width * r.height }
  const pick = (all: HTMLElement[]) => all.filter((e) => shown(e) && area(e) > 20000).sort((x, y) => area(y) - area(x))[0]
  const figure = pick([...document.querySelectorAll<HTMLElement>('main figure')])
    ?? pick([...document.querySelectorAll<HTMLElement>('main > *')].filter((e) => !e.matches('#mission, #voice, .mission, .voice, .panel, #ending, .ending') && !e.querySelector('#mission')))
  if (!figure) return null
  const r = figure.getBoundingClientRect()
  const b = bar.getBoundingClientRect()
  const hidden = Math.round(r.bottom - b.top)
  if (hidden <= 4) return null
  const key = figure.id ? `#${figure.id}` : `${figure.tagName.toLowerCase()}${figure.classList.length ? `.${[...figure.classList].join('.')}` : ''}`
  return { key, hidden }
})
async function checkFigure(page: Page, slug: string, where: string, problems: string[]) {
  if (pending(slug, 'W26/絵')) return
  const h = await figureHidden(page)
  if (h) problems.push(`${where}: 場面に入ったとき、主な絵(${h.key})の下の端が、下に貼りついた操作欄に ${h.hidden}px 隠れています。絵の高さを詰めるか、上の文を短くして、操作と絵が同時に見えるようにします(W26)`)
}
/** 行の「?」(details)を開いて撮ったレッスンと、言葉の補足を開いて撮ったレッスン。どちらも1本に1枚 */
const detailsShot = new Set<string>()
const termShot = new Set<string>()

/** W35: 内容が画面に収まっているとき、主な操作の欄が、すぐ上の内容からどれだけ離れているか。収まっていなければ null */
const contentGap = (page: Page) => page.evaluate(() => {
  const controls = document.querySelector<HTMLElement>('#controls')
  if (!controls?.getClientRects().length || document.documentElement.scrollHeight > innerHeight + 1) return null
  const bar = controls.closest<HTMLElement>('.panel') ?? controls
  let bottom = 0
  for (const e of document.querySelectorAll<HTMLElement>('main > *')) {
    if (bar.contains(e) || e.contains(bar)) continue
    const r = e.getBoundingClientRect()
    if (r.height && getComputedStyle(e).visibility !== 'hidden') bottom = Math.max(bottom, r.bottom)
  }
  return bottom ? bar.getBoundingClientRect().top - bottom : null
})

/** 画面の中身の目印。動いたかどうかを比べるのに使う */
const shape = (page: Page, part = 'body') => page.evaluate((part) => document.querySelector(part)?.innerHTML ?? '', part)
/** 押して確かめる候補。戻る、言葉の補足、ほかのページへのリンクは別に見る */
const CHOICES = 'main button:visible:enabled:not(.ta-term):not(.ta-term-close):not(#scene-back), #controls button:visible:enabled:not(.ta-term):not(.ta-term-close)'

/** docs/walkthrough.md のうち、機械で押して分かるもの。場面ごとに、ボタンを1つずつ押す */
async function pressAll(page: Page, file: string, problems: string[]) {
  const { count = 0 } = await scene(page)
  let pressed = 0
  // W32: 場面に入ったときの文と、正解を押したあとの文。次の場面の正解が、前の場面の答えのあとに先に見えていないかを比べる
  const entered: string[] = []
  const right: ({ label: string; after: string } | undefined)[] = []
  for (let i = 0; i < count; i++) {
    const where = `${file} の場面${i + 1}`
    await scene(page, i)
    await settle(page)
    entered[i] = await seen(page)
    // W14: 言葉の補足は、押すと開く
    const term = page.locator('.ta-term:visible').first()
    if (await term.count()) {
      await term.click()
      if (!(await page.locator('.ta-term-note:visible').count())) problems.push(`${where}: 言葉「${(await term.innerText()).trim()}」を押しても、説明が開きません(W14)`)
      // 開いた補足の見た目(開いた場所の枠や余白を引き継いでいないか)を目で見られるように、レッスンごとに1枚撮る
      else if (!termShot.has(file)) {
        termShot.add(file)
        await shot(page, file, `scene-${i + 1}-term`, `場面${i + 1}で、言葉「${(await term.innerText()).trim().slice(0, 20)}」の補足を開いたところ`)
      }
      await term.click().catch(() => {})
    }
    // 行の「?」(details と summary)は、押す候補(button)に入らない。開いた中身を目で見られるように、レッスンごとに1つ開いて撮る
    if (!detailsShot.has(file)) {
      const summary = page.locator('main details:not([open]) > summary:visible').first()
      if (await summary.count()) {
        detailsShot.add(file)
        const label = (await summary.innerText().catch(() => '')).trim().replace(/\s+/g, ' ').slice(0, 20) || '?'
        // 下に貼りついた操作欄の裏にあって押せないときは、撮らずに先へ進む(撮るのが目的で、ここでは止めない)
        const opened = await summary.click({ timeout: 3000 }).then(() => true, () => false)
        await page.waitForTimeout(300)
        if (!opened) detailsShot.delete(file)
        else if (!(await page.locator('main details[open]').count())) problems.push(`${where}: 「${label}」(details の summary)を押しても、開きません(W15)`)
        else {
          // 開いた中身が、下に貼りついた操作欄の裏に隠れたまま撮らないように、まん中まで送る
          await page.locator('main details[open]').first().evaluate((d) => d.scrollIntoView({ block: 'center' }))
          await page.waitForTimeout(200)
          await shot(page, file, `scene-${i + 1}-details`, `場面${i + 1}で、行の「${label}」(details)を開いたところ`)
          // 開いた「?」の中の言葉の補足も開いて撮る。行の説明の箱の見た目を、補足が引き継いでいないかを見るため
          const inner = page.locator('main details[open] .ta-term:visible').first()
          if (await inner.count()) {
            const word = (await inner.innerText()).trim().slice(0, 20)
            if (await inner.click({ timeout: 3000 }).then(() => true, () => false)) {
              await page.waitForTimeout(300)
              await shot(page, file, `scene-${i + 1}-details-term`, `場面${i + 1}で、行の「${label}」の中の言葉「${word}」の補足を開いたところ`)
              await inner.click().catch(() => {})
            }
          }
          await summary.click().catch(() => {})
        }
      }
    }
    const total = Math.min(8, await page.locator(CHOICES).count())
    // 答えのあとに続けて押す回数の上限は、場面ごと
    const budget = { left: PRESS_LIMIT }
    for (let k = 0; k < total; k++) {
      await scene(page, i)
      await settle(page)
      const choice = page.locator(CHOICES).nth(k)
      if (!(await choice.count())) break
      const name = (await choice.innerText().catch(() => '')).trim().replace(/\s+/g, ' ').slice(0, 20) || (await choice.getAttribute('aria-label')) || `${k + 1}番目のボタン`
      // 押すと、ボタンが作り直されることがある。札の文字は押す前に読んでおく
      const label = (await choice.innerText().catch(() => '')).trim().replace(/\s+/g, ' ')
      const start = await figureTop(page)
      const before = await shape(page)
      const beforeMain = await shape(page, 'main')
      const was = await afterState(page)
      await page.evaluate(() => ((globalThis as any).__shift = 0))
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
      calmTimes.set(`${file}#${i}:${k}`, (await settleTimed(page, true)).ms + 300)
      if (k < SPEED_PRESSES) normalAfter.set(`${file}#${i}:${k}`, await reason(page))
      const shifted = await page.evaluate(() => (globalThis as any).__shift as number)
      if (shifted >= 0.25) problems.push(`${where}: 「${name}」を押したあと、並びが大きくずれます(${shifted.toFixed(2)})。画面が跳んだように見えます(W27)`)
      await shot(page, file, `scene-${i + 1}-press-${k + 1}`, `場面${i + 1}で「${name}」を押したあと`)
      const { index } = await scene(page)
      if (index !== i) continue // 次の場面へ進むボタン
      const after = await figureTop(page)
      // W21: ダイアログは画面のまん中に開く
      const dialog = await page.locator('dialog[open]').evaluateAll((all) => all.map((d) => { const r = d.getBoundingClientRect(); return { middle: (r.top + r.height / 2) / innerHeight, fits: r.top >= -1 && r.bottom <= innerHeight + 1 } }))
      for (const d of dialog) {
        if (Math.abs(d.middle - 0.5) > 0.15) problems.push(`${where}: 「${name}」で開く窓が、画面のまん中から外れています(W21)`)
        if (!d.fits) problems.push(`${where}: 「${name}」で開く窓が、画面の高さに収まりません(W26)`)
      }
      if (dialog.length) {
        await page.keyboard.press('Escape')
        continue
      }
      if (start && after && start.key === after.key && Math.abs(after.top - start.top) > 4 && !pending(file.split('/')[1], 'W37'))
        problems.push(`${where}: 「${name}」を押したあと、絵(${start.key})が上下に ${Math.round(Math.abs(after.top - start.top))}px ずれます。上の文の場所の高さをそろえます(W37)`)
      if (!pending(file.split('/')[1], 'W34')) for (const t of await bottomText(page)) problems.push(`${where}: 「${name}」を押したあと、画面の下に貼りついた欄に、説明の文があります(「${t}」)。理由や結果は、変わった行や箱のそばに要点の1文だけ出します(W34)`)
      const stuck = await afterChecks(page, file, i, count, `「${name}」`, was, problems)
      const wrong = page.locator('.ta-verdict-wrong:visible')
      if (!right[i] && !(await wrong.count()) && (await page.locator('.ta-verdict:visible').count())) right[i] = { label, after: await seen(page) }
      if (await wrong.count()) {
        // W11: 不正解でも、絵の中で何かが起きる
        if ((await shape(page, 'main')) === beforeMain) problems.push(`${where}: 「${name}」は不正解ですが、絵の中が何も変わりません。その答えで何が起きるかを見せます(W11)`)
        // W23: 不正解のあと、同じ場面でもう一度選べる
        if (!(await page.locator(CHOICES).count())) problems.push(`${where}: 「${name}」で不正解のあと、もう一度選べるボタンがありません(W23)`)
      }
      // W13: 続けて別の答えを押したら、前の ○× はすぐ消える
      const shown = page.locator('.ta-verdict:visible')
      const verdict = (await shown.count()) ? await shown.first().elementHandle() : null
      const other = page.locator(CHOICES).nth(k === 0 ? 1 : 0)
      if (verdict && (await other.count())) {
        await other.click()
        await page.waitForTimeout(150)
        if (await verdict.evaluate((v) => v.isConnected && (v as HTMLElement).offsetParent !== null)) problems.push(`${where}: 「${name}」のあとに別の答えを押しても、前の ○× が残っています(W13)`)
      }
      // W02/先へ: ○ のあとすぐには道がなかった。入り直して同じ答えを押し、残りのボタンを押して確かめる
      if (stuck) {
        await scene(page, i)
        await settle(page)
        await page.locator(CHOICES).nth(k).click()
        await settleTimed(page, true)
        if ((await scene(page)).index === i && !(await findsWayForward(page, i))) problems.push(stuckMessage(where, `「${name}」`))
      }
      // 押したあとに新しく出たボタン(次へ、答えを見る、もう一度、拡大、次の行へ など)を、上限まで続けて押していく
      pressed += await pressDeeper(page, file, i, k, name, count, budget, problems)
    }
  }
  for (let i = 1; i < count; i++) {
    const now = right[i]
    const prev = right[i - 1]
    if (now && prev && shows(prev.after, now.label) && !shows(entered[i - 1], now.label))
      problems.push(`${file} の場面${i}: 正解を押したあとに、次の場面${i + 1}の答え「${now.label}」が先に見えています。問う前に答えを見せません(W32)`)
  }
  console.log(`  ${file}: ${count} 場面で、ボタンを ${pressed} 回押した(答えのあとに続けて押したのも含む)`)
}

/** 画面で読める文(本文と、○× の理由) */
const seen = (page: Page) => page.evaluate(() => ['main', '#voice'].map((s) => document.querySelector<HTMLElement>(s)?.innerText ?? '').join('\n'))
/** はい・いいえのように、どこにでも出る短い答えは比べない */
const COMMON = new Set(['はい', 'いいえ', '正しい', '間違い', '次へ', 'OK'])
/** 文の中に、答えの札がそのまま出ているか。数字は前後が数字でないときだけ(35 と 350 を取りちがえない) */
function shows(text: string, label: string) {
  const want = label.replace(/\s+/g, '')
  // 「2行目」のような場所だけの札は、別のコードの話にも出るので比べない
  if (want.length < 2 || COMMON.has(want) || /^[0-9０-９]+(行目|番目|つ目|個目)$/.test(want)) return false
  const esc = want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![0-9０-９,])${esc}(?![0-9０-９])`).test(text.replace(/\s+/g, ''))
}

const choiceNames = (page: Page, which = CHOICES) => page.locator(which).evaluateAll((all) => all.map((b) => (b.textContent ?? '').trim().replace(/\s+/g, ' ') || b.getAttribute('aria-label') || ''))

/** 答えのあとに出たボタンを、どこまで押していくか。同じ画面に戻ったり、同じボタンを押し続けたりして、終わらなくならないように上限を決める */
const PRESS_LIMIT = 20 // 1つの場面で、答えのあとに押す回数
const DEPTH_LIMIT = 8 // 1つの道で、続けて押す回数
const REPEAT_LIMIT = 5 // 同じ名前のボタン(拡大、次の行へ など)を、続けて押す回数
const BRANCHES = 3 // 答えのすぐあとに出たボタンのうち、それぞれ場面に入り直して押す数

type Spot = { x: number; y: number; width: number; height: number }
type Seen = { name: string; fresh: boolean; x: number; y: number }
type Next = { index: number; name: string; kind: 'new' | 'changed' | 'repeat' }
/** 押せるボタンの一覧。fresh は、押す前に印を付けたあとで、新しく作られたもの */
const buttonsNow = (page: Page) => page.locator(CHOICES).evaluateAll((all) => all.map((b) => {
  const r = b.getBoundingClientRect()
  return { name: (b.textContent ?? '').trim().replace(/\s+/g, ' ') || b.getAttribute('aria-label') || '', fresh: !b.hasAttribute('data-pressed-before'), x: r.x + r.width / 2, y: r.y + r.height / 2 }
}))
/** 押す前に、今あるボタンに印を付ける */
const markButtons = (page: Page) => page.locator(CHOICES).evaluateAll((all) => all.forEach((b) => b.setAttribute('data-pressed-before', '')))
/** 画面の状態の目印。同じ状態に戻ったら、そこで押すのをやめる */
const stateKey = (page: Page) => page.evaluate(() => {
  const s = document.body.innerHTML.replace(/ data-pressed-before=""/g, '')
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return `${s.length}:${h}`
})
/** 押したあとに、次に押すボタン。
 *  1. 押す前になかった名前のボタン(新しく出たもの)。押したボタンと同じ場所に出たもの、文字が変わったものは changed
 *  2. 押したのと同じ名前のボタン(拡大、次の行へ など、何度も押す操作)。○× が出た答えは、くり返さない */
function nextButtons(now: Seen[], before: string[], pressed: { name: string; spot: Spot | null; repeat: boolean }, repeats: number) {
  const out: Next[] = []
  const names = new Set<string>()
  now.forEach((b, index) => {
    if (!b.name || before.includes(b.name) || names.has(b.name)) return
    names.add(b.name)
    const s = pressed.spot
    const at = s !== null && Math.abs(b.x - (s.x + s.width / 2)) < s.width / 2 && Math.abs(b.y - (s.y + s.height / 2)) < s.height / 2
    out.push({ index, name: b.name, kind: b.fresh && !at ? 'new' : 'changed' })
  })
  out.sort((a, b) => Number(a.kind !== 'new') - Number(b.kind !== 'new'))
  const again = now.findIndex((b) => b.name === pressed.name)
  if (pressed.repeat && repeats < REPEAT_LIMIT && again >= 0) out.push({ index: again, name: pressed.name, kind: 'repeat' })
  return out
}
/** 押したあとの文と絵が落ち着くまで待つ(絵だけが変わる操作用)。1.2秒変わらなければ、長くても6秒 */
async function settleShape(page: Page) {
  let before = ''
  let still = 0
  for (let t = 0; t < 30 && still < 6; t++) {
    await page.waitForTimeout(200)
    const now = `${await stateKey(page)}\n${await words(page)}`
    still = now === before ? still + 1 : 0
    before = now
  }
}

/** 場面 i で k 番目を押したあとに出たボタンを、続けて押していく。答えのすぐあとに出たボタンは BRANCHES 個まで、それぞれ場面に入り直して押す。
 *  その先は、新しく出たボタン、同じ名前のボタン(何度も押す操作)の順に1つずつ押し、同じ画面に戻ったら、次の場面へ進んだら、上限に来たらやめる。
 *  押すたびに、W10(押したら動く)、W11 と W23(不正解でも動き、選び直せる)、W21 と W26(窓)、W34、理由の文が隠れない、○ のあと先へ進める、ボタンの文字の折れを見る */
async function pressDeeper(page: Page, file: string, i: number, k: number, first: string, count: number, budget: { left: number }, problems: string[]) {
  const slug = file.split('/')[1]
  const where = `${file} の場面${i + 1}`
  /** 場面に入り直して、k 番目を押す */
  const enter = async () => {
    await scene(page, i)
    await settle(page)
    await markButtons(page)
    const before = await buttonsNow(page)
    const choice = page.locator(CHOICES).nth(k)
    if (!(await choice.count())) return null
    const spot = await choice.boundingBox()
    const verdicts = await page.locator('.ta-verdict:visible').count()
    await choice.click()
    await settleTimed(page, true)
    if ((await scene(page)).index !== i || (await page.locator('dialog[open]').count())) return null
    const repeat = (await page.locator('.ta-verdict:visible').count()) <= verdicts
    return { names: before.map((b) => b.name), pressed: { name: before[k]?.name ?? first, spot, repeat } }
  }
  const start = await enter()
  if (!start) return 0
  const firstNext = nextButtons(await buttonsNow(page), start.names, start.pressed, 0)
  const branches = Math.min(BRANCHES, firstNext.length)
  let pressed = 0
  // 押しても文が変わらなかった名前。くり返して押すときは、絵が落ち着くのだけを待つ
  const quiet = new Set<string>()
  for (let j = 0; j < branches && budget.left > 0; j++) {
    if (j > 0 && !(await enter())) break
    let target: Next | undefined = j === 0 ? firstNext[0] : nextButtons(await buttonsNow(page), start.names, start.pressed, 0)[j]
    const visited = new Set([await stateKey(page)])
    const path = [first]
    let repeats = 0
    for (let depth = 0; target && depth < DEPTH_LIMIT && budget.left > 0; depth++) {
      repeats = target.kind === 'repeat' ? repeats + 1 : 0
      await markButtons(page)
      const before = await buttonsNow(page)
      const choice = page.locator(CHOICES).nth(target.index)
      if (!(await choice.count())) break
      const spot = await choice.boundingBox()
      const bodyBefore = await shape(page)
      const mainBefore = await shape(page, 'main')
      const wordsBefore = await words(page)
      const was = await afterState(page)
      await choice.click()
      budget.left -= 1
      pressed += 1
      path.push(target.name.slice(0, 20))
      const label = path.map((p) => `「${p}」`).join('のあとの')
      const shotName = `scene-${i + 1}-press-${k + 1}-then-${j + 1}${depth ? `-${depth + 1}` : ''}`
      let moved = false
      for (let t = 0; t < 10 && !moved; t++) {
        await page.waitForTimeout(300)
        moved = (await shape(page)) !== bodyBefore
      }
      if (!moved) {
        // 新しく出たボタンが動かないのは止まって見える。同じボタンの押し直しや、文字が変わっただけのボタンは、動かなくてもよい
        if (target.kind === 'new' && !pending(slug, 'W10/奥')) problems.push(`${where}: ${label}を押しても、3秒たっても何も変わりません。止まったように見えます(W10)`)
        break
      }
      if (target.kind === 'repeat' && quiet.has(target.name)) await settleShape(page)
      else {
        await settleTimed(page, true)
        if ((await words(page)) === wordsBefore) quiet.add(target.name)
      }
      await shot(page, file, shotName, `場面${i + 1}で${label}を押したあと`)
      if ((await scene(page)).index !== i) break // 次の場面へ進んだ
      const dialog = await page.locator('dialog[open]').evaluateAll((all) => all.map((d) => { const r = d.getBoundingClientRect(); return { middle: (r.top + r.height / 2) / innerHeight, fits: r.top >= -1 && r.bottom <= innerHeight + 1 } }))
      for (const d of dialog) {
        if (Math.abs(d.middle - 0.5) > 0.15 && !pending(slug, 'W21/奥')) problems.push(`${where}: ${label}で開く窓が、画面のまん中から外れています(W21)`)
        if (!d.fits && !pending(slug, 'W26/奥')) problems.push(`${where}: ${label}で開く窓が、画面の高さに収まりません(W26)`)
      }
      if (dialog.length) {
        await page.keyboard.press('Escape')
        await settle(page)
      } else {
        if (await page.locator('.ta-verdict-wrong:visible').count()) {
          if ((await shape(page, 'main')) === mainBefore && !pending(slug, 'W11/奥')) problems.push(`${where}: ${label}は不正解ですが、絵の中が何も変わりません(W11)`)
          if (!(await page.locator(CHOICES).count()) && !pending(slug, 'W23/奥')) problems.push(`${where}: ${label}で不正解のあと、もう一度選べるボタンがありません(W23)`)
        }
        if (!pending(slug, 'W34/奥')) for (const t of await bottomText(page)) problems.push(`${where}: ${label}を押したあと、画面の下に貼りついた欄に、説明の文があります(「${t}」)。理由や結果は、変わった行や箱のそばに要点の1文だけ出します(W34)`)
        if (await afterChecks(page, file, i, count, label, was, problems)) {
          if (!(await findsWayForward(page, i))) problems.push(stuckMessage(where, label))
          break // 残りを押して、画面が変わったので、この道はここまで
        }
      }
      const key = await stateKey(page)
      if (visited.has(key)) break // 前に見た画面に戻った
      visited.add(key)
      const repeat: boolean = target.kind === 'repeat' || !(await page.locator('.ta-verdict:visible').count()) || was.verdicts >= (await page.locator('.ta-verdict:visible').count())
      target = nextButtons(await buttonsNow(page), before.map((b) => b.name), { name: target.name, spot, repeat }, repeats)[0]
    }
  }
  return pressed
}

/** 押す前の様子。押したあとに、何が新しく出たかを比べる */
async function afterState(page: Page) {
  return { names: await choiceNames(page), voice: await reason(page), right: await page.locator('.ta-verdict-right:visible').count(), verdicts: await page.locator('.ta-verdict:visible').count() }
}
/** 先へ進むボタンらしい名前 */
const FORWARD = /次|進む|先へ|続き|つぎ|まとめ|→|▶/
/** 押したあとに、どの深さでも見ること(幅 360px)。
 *  W34/隠れる: 理由の文が、下に貼りついた操作欄に隠れない。W02/先へ: ○ のあと、先へ進める。W19/ボタン: ボタンの文字が変に折れない */
async function afterChecks(page: Page, file: string, i: number, count: number, label: string, was: Awaited<ReturnType<typeof afterState>>, problems: string[]) {
  const slug = file.split('/')[1]
  const where = `${file} の場面${i + 1}`
  const voice = await reason(page)
  if (voice && voice !== was.voice && !pending(slug, 'W34/隠れる')) await checkVoice(page, file, `${where}: ${label}を押したあと`, problems)
  await checkWraps(page, file, `${where}で${label}を押したあと`, problems)
  // ○ が出たのに、すぐには先へ進む道がない。続けて答える問い(全部見つける、何回か選ぶ)もあるので、呼んだ側が、残りを押して確かめる
  return i < count - 1 && !was.right && (await page.locator('.ta-verdict-right:visible').count()) > 0 && !pending(slug, 'W02/先へ') && !(await wayForward(page, i, was.names))
}
/** 理由の文が操作欄に隠れていれば止める。測った回数は、確認の記録に出す(測れていることを見るため) */
const voiceMeasured = new Map<string, number>()
async function checkVoice(page: Page, file: string, where: string, problems: string[]) {
  const { measured, hidden } = await voiceHidden(page)
  if (measured) voiceMeasured.set(file, (voiceMeasured.get(file) ?? 0) + 1)
  if (hidden !== null) problems.push(`${where}、理由の文の下の端が、下に貼りついた操作欄に ${hidden}px 隠れています。理由の文を、操作欄の上に見えるところまで出します(shared/dom.ts の revealAbove)(W34、W26)`)
}
/** W19/ボタン。同じボタンは、レッスンごとに1回だけ書く */
const wrapSeen = new Set<string>()
async function checkWraps(page: Page, file: string, where: string, problems: string[]) {
  if (file.startsWith('lessons/') && pending(file.split('/')[1], 'W19/ボタン')) return
  for (const t of await wraps(page)) {
    if (wrapSeen.has(`${file}\n${t.text}`)) continue
    wrapSeen.add(`${file}\n${t.text}`)
    problems.push(`${where}: ボタン「${t.text}」の文字が、幅 360px で${t.how}。文を短くするか、ボタンの幅を広げます(W19)`)
  }
}
/** ○ のあと、すぐには先へ進む道がないとき、まだ押していないボタンを順に押して、先へ進む道が出るかを見る(全部見つける問い、何回か続けて選ぶ問いのため)。
 *  押したボタンには印を付け、同じボタンは押し直さない(作り直されたボタンは、また押す)。FOLLOW_LIMIT 回押しても出なければ、行き止まり */
const FOLLOW_LIMIT = 16
async function findsWayForward(page: Page, i: number) {
  await page.evaluate(() => document.querySelectorAll('[data-followed]').forEach((e) => e.removeAttribute('data-followed')))
  for (let t = 0; t < FOLLOW_LIMIT; t++) {
    const all = page.locator(CHOICES)
    const index = await all.evaluateAll((els) => els.findIndex((e) => !e.hasAttribute('data-followed')))
    if (index < 0) return false
    const names = await choiceNames(page)
    const button = all.nth(index)
    await button.evaluate((e) => e.setAttribute('data-followed', ''))
    const before = await shape(page)
    await button.click()
    let moved = false
    for (let w = 0; w < 10 && !moved; w++) {
      await page.waitForTimeout(300)
      moved = (await shape(page)) !== before
    }
    if (!moved) continue
    await settleTimed(page, true)
    if (await wayForward(page, i, names)) return true
  }
  return false
}
const stuckMessage = (where: string, label: string) => `${where}: ${label}で ○ 正解が出たのに、先へ進むボタンも、次の場面への道も出ません。残りのボタンを${FOLLOW_LIMIT}回まで押しても出ませんでした(W02)`
/** ○ のあと、先へ進む道があるか。次の場面へ進んだ、押す前になかったボタンが出た、先へ進む名前のボタンかリンクがある、のどれか。少し遅れて出るものも待つ */
async function wayForward(page: Page, i: number, before: string[]) {
  for (let t = 0; t < 12; t++) {
    if ((await scene(page)).index !== i) return true
    const names = await choiceNames(page)
    if (names.some((n) => n && (!before.includes(n) || FORWARD.test(n))) || (await page.locator('#controls a:visible').count())) return true
    await page.waitForTimeout(250)
  }
  return false
}
/** W34/W26: 理由の文(#voice)の下の端が、下に貼りついた操作欄の上の端より下にあれば、隠れている高さ(px)。隠れていなければ null。
 *  欄が貼りついていない(内容が画面に収まり、欄が続けて置かれている)ときは重ならない。答えたあとに欄が高くなっても、そのときの高さで測る */
const voiceHidden = (page: Page) => page.evaluate(() => {
  const none = { measured: false, hidden: null as number | null }
  const voice = document.querySelector<HTMLElement>('#voice')
  if (!voice || !voice.innerText.trim() || !voice.getClientRects().length || voice.closest('dialog')) return none
  let bar = document.querySelector<HTMLElement>('#controls')
  while (bar && !(['sticky', 'fixed'].includes(getComputedStyle(bar).position) && getComputedStyle(bar).bottom !== 'auto')) bar = bar.parentElement
  if (!bar || bar.contains(voice) || !bar.getClientRects().length) return none
  const v = voice.getBoundingClientRect()
  const b = bar.getBoundingClientRect()
  // 欄より下に、隠れずに見えている(欄のあとに続けて置いた)ときは、隠れていない
  if (v.top >= b.bottom - 1 && v.bottom <= innerHeight + 1) return { measured: true, hidden: null }
  const hidden = Math.round(v.bottom - b.top)
  return { measured: true, hidden: hidden > 4 ? hidden : null }
})
/** W19/ボタン: 幅 360px で、ボタンの文字が3行以上に折れているか、最後の行が1文字だけのボタンの文字。言葉の補足、読み上げ用に隠した文字、絵の中の文字は見ない */
const wraps = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main button, #controls button')].flatMap((b) => {
  if (!b.getClientRects().length || b.matches('.ta-term, .ta-term-close') || b.closest('[hidden], details:not([open]), .ta-term-note') || getComputedStyle(b).visibility === 'hidden') return []
  // ボタンの中を、わざと行に分けて並べたもの(札と金額を縦に並べたカード、改行を残したコードなど)は、ブロックごと、改行ごとに行を数える
  const blocks = new Map<string, { top: number; bottom: number; count: number }[]>()
  // ブロックごとの番号と、そのブロックで残した改行の数(行の区切り)
  const ids = new Map<Element, number>()
  const parts = new Map<Element, number>()
  const blockOf = (e: Element) => {
    for (let x: Element | null = e; x && x !== b; x = x.parentElement) if (!getComputedStyle(x).display.startsWith('inline')) return x
    return b
  }
  const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  const range = document.createRange()
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    // <br> で分けた行も、わざと分けた行として数える
    if (n instanceof HTMLBRElement && n.parentElement) {
      const block = blockOf(n.parentElement)
      parts.set(block, (parts.get(block) ?? 0) + 1)
    }
    if (n.nodeType !== Node.TEXT_NODE) continue
    const parent = n.parentElement
    if (!parent || parent.closest('svg')) continue
    const p = parent.getBoundingClientRect()
    if (p.width < 4 || p.height < 4 || getComputedStyle(parent).visibility === 'hidden') continue
    const text = n.textContent ?? ''
    const block = blockOf(parent)
    if (!ids.has(block)) ids.set(block, ids.size)
    // 同じブロックの中で、改行で分けたあとの行は別に数える
    const keepsBreaks = /^(pre|pre-wrap|pre-line|break-spaces)$/.test(getComputedStyle(parent).whiteSpace)
    for (let c = 0; c < text.length; ) {
      const ch = String.fromCodePoint(text.codePointAt(c)!)
      const end = c + ch.length
      if (ch === '\n' && keepsBreaks) parts.set(block, (parts.get(block) ?? 0) + 1)
      const key = `${ids.get(block)}:${parts.get(block) ?? 0}`
      if (!blocks.has(key)) blocks.set(key, [])
      const lines = blocks.get(key)!
      if (!/\s/.test(ch)) {
        range.setStart(n, c)
        range.setEnd(n, end)
        const r = [...range.getClientRects()].find((x) => x.width > 0)
        if (r) {
          const middle = (r.top + r.bottom) / 2
          const line = lines.find((l) => middle >= l.top && middle <= l.bottom)
          if (line) line.count += 1
          else lines.push({ top: r.top, bottom: r.bottom, count: 1 })
        }
      }
      c = end
    }
  }
  const text = (b.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 20) || b.getAttribute('aria-label') || ''
  for (const lines of blocks.values()) {
    lines.sort((x, y) => x.top - y.top)
    if (lines.length >= 3) return [{ text, how: `${lines.length}行に折れています` }]
    if (lines.length === 2 && lines[1].count === 1) return [{ text, how: '2行に折れ、最後の行が1文字だけです' }]
  }
  return []
}))

/** 背の低いスマホ(ブラウザのバーが出た状態)で、ふつうの動きのまま見る(W26、W28、W29) */
async function checkShortAndMoving(file: string, problems: string[]) {
  const context = await browser.newContext({ viewport: { width: 375, height: 548 }, isMobile: true, hasTouch: true, reducedMotion: 'no-preference', locale: 'ja-JP' })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  try {
    await context.route('**/*', (route) => (route.request().url().startsWith(origin) || route.request().url().startsWith('data:') ? route.continue() : route.abort()))
    await page.goto(`${origin}/toggle-academy/${file}`)
    await settle(page)
    const { count = 0 } = await scene(page)
    // W30: 設定は、見出しの中の小さな「⋯」にまとめ、閉じているときは本文や絵に重ねない
    const gear = await page.evaluate(() => {
      const open = document.querySelector('header .ta-settings-open')
      const menu = document.querySelector<HTMLElement>('.ta-settings-menu')
      const header = document.querySelector('header')
      if (!open || !header) return null
      const r = open.getBoundingClientRect()
      const h = header.getBoundingClientRect()
      return { small: r.width <= 48 && r.height <= 48, inside: r.bottom <= h.bottom + 1 && r.top >= h.top - 1, closed: !menu || menu.hidden }
    })
    if (!gear) problems.push(`${file}: 見出しに、設定の「⋯」がありません(W30)`)
    else if (!gear.small || !gear.inside || !gear.closed) problems.push(`${file}: 設定の「⋯」が大きいか、見出しからはみ出しているか、最初から開いています。本文に重ねません(W30)`)
    /** ふつうの動きでの時間と比べる。動きを減らしたほうが、はっきり遅いときだけ止める(W31) */
    const compare = (key: string, label: string, normal: number) => {
      const reduced = calmTimes.get(key)
      if (reduced !== undefined && reduced > normal + 1000 && reduced > normal * 1.3) problems.push(`${label}: 動きを減らすと、結果が出るまで ${(reduced / 1000).toFixed(1)} 秒かかります。ふつうは ${(normal / 1000).toFixed(1)} 秒です。動きを減らしても、遅くしません(W31)`)
    }
    for (let i = 0; i < count; i++) {
      const where = `${file} の場面${i + 1}(高さ 548px)`
      await scene(page, i)
      compare(`${file}#${i}`, `${file} の場面${i + 1}`, (await settleTimed(page)).ms)
      const total = Math.min(8, await page.locator(CHOICES).count())
      let moving = false
      for (let k = 0; k < total; k++) {
        if (!calmTimes.has(`${file}#${i}:${k}`)) continue
        await scene(page, i)
        await settleTimed(page)
        const choice = page.locator(CHOICES).nth(k)
        if (!(await choice.count())) break
        const name = (await choice.innerText().catch(() => '')).trim().replace(/\s+/g, ' ').slice(0, 20)
        const voiceBefore = await reason(page)
        const clicked = Date.now()
        await choice.click()
        // ふつうの動きで、押してから約0.5秒後の画面を、場面ごとに1枚撮る。動いている途中の絵を目で見るため(CI の画面のほかは、動きを減らして撮っている)
        await page.waitForTimeout(moving ? 300 : 500)
        if (!moving) await shot(page, file, `moving-scene-${i + 1}`, `場面${i + 1}で「${name}」を押して約0.5秒後(背の低い画面、ふつうの動き)`)
        moving = true
        const early = Date.now() - clicked
        compare(`${file}#${i}:${k}`, `${file} の場面${i + 1}「${name}」`, (await settleTimed(page, true)).ms + early)
        // W34/W26: 背の低い画面で、答えたあとに操作欄が高くなっても、理由の文が欄に隠れない
        const voice = await reason(page)
        if (voice && voice !== voiceBefore && (await scene(page)).index === i && !pending(file.split('/')[1], 'W34/隠れる')) await checkVoice(page, file, `${where}: 「${name}」を押したあと`, problems)
      }
      await scene(page, i)
      await settle(page)
      await shot(page, file, `short-scene-${i + 1}`, `場面${i + 1}に入ったところ(背の低い画面、ふつうの動き)`)
      if (i < count - 1) await checkFigure(page, file.split('/')[1], where, problems)
      // W26: 操作の欄が、画面の半分以上をふさがない。ボタンが隠れない
      const panel = await page.evaluate(() => {
        let box = document.querySelector<HTMLElement>('#controls')
        while (box && !['sticky', 'fixed'].includes(getComputedStyle(box).position)) box = box.parentElement
        return box ? box.getBoundingClientRect().height / innerHeight : 0
      })
      if (panel > 0.5) problems.push(`${where}: 操作の欄が、画面の ${Math.round(panel * 100)}% をふさいでいます。絵が見えなくなります(W26)`)
      const hidden = await page.locator('#controls button:visible, #controls a:visible').evaluateAll((all) => all.filter((b) => b.getBoundingClientRect().bottom > innerHeight + 1).map((b) => b.textContent?.trim() ?? ''))
      for (const h of hidden) problems.push(`${where}: 「${h}」が画面の下に隠れています(W26)`)
      // W28: 速いくり返しの動きがない
      for (const l of await loops(page)) if (l.duration < 500) problems.push(`${where}: くり返しの動き(${l.name || '名前なし'})が速すぎます(1回 ${l.duration}ms)。酔いやすくなります(W28)`)
    }
    // W29: 設定の「動きを減らす」で、くり返しの動きが止まる
    const toggle = page.locator('header .ta-calm-toggle')
    if (!(await toggle.count())) problems.push(`${file}: 設定に「動きを減らす」がありません(W29)`)
    else {
      await scene(page, 0)
      await page.locator('header .ta-settings-open').click()
      await toggle.click()
      await page.keyboard.press('Escape')
      await settle(page)
      if ((await page.evaluate(() => document.documentElement.dataset.motion)) !== 'calm' || (await toggle.getAttribute('aria-checked')) !== 'true') problems.push(`${file}: 「動きを減らす」を押しても、切り替わりません(W29)`)
      for (let i = 0; i < count; i++) {
        await scene(page, i)
        await settle(page)
        for (const l of await loops(page)) problems.push(`${file} の場面${i + 1}: 「動きを減らす」を入れても、くり返しの動き(${l.name || '名前なし'})が止まりません(W29)`)
      }
      await page.reload()
      if ((await page.evaluate(() => document.documentElement.dataset.motion)) !== 'calm') problems.push(`${file}: 「動きを減らす」が、開き直すと元に戻ります。この端末に覚えます(W29)`)
    }
    // W40: 設定に「動きの速さ」のスライダーがあり、背の低い画面でも全部見え、いちばん遅くでき、開き直しても覚えている
    const slider = page.locator('header .ta-speed-slider')
    if ((await slider.count()) !== 1) problems.push(`${file}: 設定に「動きの速さ」のスライダーがありません(W40)`)
    else {
      await page.locator('header .ta-settings-open').click()
      const box = await slider.boundingBox()
      if (!box || box.y < 0 || box.y + box.height > 548) problems.push(`${file}: 設定を開いても、「動きの速さ」のスライダーが画面からはみ出します(高さ 548px)(W40)`)
      await slider.focus()
      await page.keyboard.press('Home')
      await page.keyboard.press('Escape')
      const paceNow = async () => Number(await page.evaluate(() => document.documentElement.dataset.pace))
      if (!((await paceNow()) > 2.5)) problems.push(`${file}: 「動きの速さ」をいちばん左(カメ)にしても、待ち時間がふつうの 2.5倍より長くなりません。今のゆっくりより、はっきり遅くできるようにします(W40)`)
      await page.reload()
      if (!((await paceNow()) > 2.5)) problems.push(`${file}: 「動きの速さ」が、開き直すと元に戻ります。この端末に覚えます(W40)`)
    }
  } catch (e) {
    problems.push(`${file}(高さ 548px): 確かめている途中で止まりました(${(e as Error).message.split('\n')[0]})`)
  }
  await context.close()
}

/** W40: 「動きの速さ」を変えても、出る結果は同じ。答えが先に出たり、絵がずれたりしない。
 *  スライダーのいちばん遅い端(カメ)と、いちばん速い端(ウサギ)で、場面ごとに初めの3つのボタンを押し、ふつうの速さで押したときの文と比べる */
const SPEED_PRESSES = 3
const normalAfter = new Map<string, string>()
const flat = (text: string) => text.replace(/\s+/g, ' ').trim()
/** 答えの結果として出る文(○× と理由)。動いている途中の数(試した回数など)は、時間で変わるので比べない */
const reason = async (page: Page) => flat(await page.evaluate(() => document.querySelector<HTMLElement>('#voice')?.innerText ?? ''))
async function checkSpeeds(file: string, problems: string[]) {
  for (const [value, label] of [['-1.6', 'いちばん遅い'], ['1', 'いちばん速い']] as const) {
    const context = await browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, reducedMotion: 'no-preference', locale: 'ja-JP' })
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    try {
      await context.route('**/*', (route) => (route.request().url().startsWith(origin) || route.request().url().startsWith('data:') ? route.continue() : route.abort()))
      await page.addInitScript((v) => localStorage.setItem('toggle-academy:pace', v), value)
      await page.goto(`${origin}/toggle-academy/${file}`)
      await settle(page)
      if ((await page.evaluate(() => document.documentElement.dataset.pace)) !== (2 ** -Number(value)).toFixed(2)) problems.push(`${file}: 「動きの速さ」を${label}にしても、ページに効いていません(W40)`)
      const { count = 0 } = await scene(page)
      let before: Awaited<ReturnType<typeof figureTop>> = null
      for (let i = 0; i < count; i++) {
        const where = `${file} の場面${i + 1}(速さ: ${label})`
        await scene(page, i)
        await settleTimed(page)
        const top = await figureTop(page)
        if (top && before?.key === top.key && Math.abs(top.top - before.top) > 4) problems.push(`${where}: 前の場面から進むと、絵が上下に ${Math.round(Math.abs(top.top - before.top))}px ずれます(W37、W40)`)
        before = top
        const total = Math.min(SPEED_PRESSES, await page.locator(CHOICES).count())
        for (let k = 0; k < total; k++) {
          const normal = normalAfter.get(`${file}#${i}:${k}`)
          if (normal === undefined) continue
          await scene(page, i)
          await settleTimed(page)
          const choice = page.locator(CHOICES).nth(k)
          if (!(await choice.count())) break
          const name = (await choice.innerText().catch(() => '')).trim().replace(/\s+/g, ' ').slice(0, 20)
          const start = await figureTop(page)
          await choice.click()
          // ゆっくりのときは、いちばん遅いときは、結果が出るまでふつうの約3倍かかる。理由の文がふつうの速さのときと同じになるまで、30秒まで待つ
          let now = ''
          for (let t = 0; t < 100; t++) {
            await page.waitForTimeout(300)
            now = await reason(page)
            if (now === normal) break
          }
          if ((await scene(page)).index !== i) continue
          const after = await figureTop(page)
          if (start && after && start.key === after.key && Math.abs(after.top - start.top) > 4) problems.push(`${where}: 「${name}」を押したあと、絵が上下に ${Math.round(Math.abs(after.top - start.top))}px ずれます(W37、W40)`)
          if (now !== normal) problems.push(`${where}: 「${name}」を押したあとの理由の文が、ふつうの速さのときと違います(「${now.slice(0, 40)}」と「${normal.slice(0, 40)}」)。速さで結果を変えません(W40)`)
        }
      }
    } catch (e) {
      problems.push(`${file}(速さ: ${label}): 確かめている途中で止まりました(${(e as Error).message.split('\n')[0]})`)
    }
    await context.close()
  }
}

// ブラウザは Playwright が入れたもの。CHROMIUM_PATH か CHROME_PATH があれば、そのブラウザを使う。
// Claude Code のクラウドのセッションには、Chrome for Testing が入っていて、CHROME_PATH にその場所が入っている
let browser: Browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || process.env.CHROME_PATH || undefined })
} catch (e) {
  server.close()
  console.error(`この環境では、ブラウザを起動できません(${(e as Error).message.split('\n')[0]})。
クラウドのセッションでは、Playwright のブラウザのダウンロードが止められていることがあります。
そのときは、プルリクエストを出して CI を待ち、node checks/ci-shots.ts <プルリクエストの番号> で、CI が撮った画面を取り寄せて見てください(CLAUDE.md の「自分で押して、画面を見る」)`)
  process.exit(1)
}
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
for (const [lesson, lines] of shotLog) writeFileSync(join(root, SHOTS!, lesson, 'index.md'), `# ${lesson} の画面(撮った順)\n\n${lines.join('\n')}\n`)
report(`ブラウザで開いて確かめる(${targets.length}ページ)`, problems)
