import { $, calm, pace, revealAbove, steadyText, wait } from '../../shared/dom.ts'
import { createScenes, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  BIG, PHOTO, USES, aboutKB, aboutOne, brightestNear, busiest, capture, comma, count, ease, enough, eyeAt, rawBytes, spread, viewAt, zoomBetween,
  type Area, type Use, type View,
} from './sim.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('#panel')
const photoFig = $('#photo')
const pairFig = $('#pair')
const useFig = $('#use')
const ending = $('#ending')
const zoomCanvas = $<HTMLCanvasElement>('#zoom')
const thumb = $<HTMLCanvasElement>('#thumb')
const badge = $('#badge')
const tally = $('#tally')

addTerms({
  pixel: {
    title: '画素(ピクセル)',
    body: '<p>デジタルの写真や画面を作っている、1つ1つの点です。1つの画素には、1つの色だけが入っています。</p><p>英語では pixel といい、picture element(絵の要素)を縮めた言葉です。</p>',
  },
  interp: {
    title: '補間',
    body: '<p>大きくするときに、四角と四角のあいだの色を計算で作り、なめらかにつないで見せることです。写真のアプリの多くが、これをしています。</p><p>にじんで見えるのはこのためで、写っていなかった細かさが出てくるわけではありません。</p>',
  },
  resolution: {
    title: '解像度',
    body: '<p>画像の細かさのことです。「横 320 × 縦 240」のように画素の数で言うことも、「1インチに 300 点」のように長さあたりの数で言うこともあります。</p>',
  },
  raw: {
    title: '色の記録',
    body: '<p>1つの画素の色は、赤、緑、青の強さを 0〜255 の数で表し、1つ 1 バイトずつ、合わせて 3 バイトで記録します。1 KB は 1,000 バイトです(1,024 バイトとすることもあります)。</p><p>JPEG などで保存するときは、見た目を保ちながら縮めるので、ファイルはこれより小さくなります。それでも、画素が多いほど重くなります。</p>',
  },
  dots: {
    title: '使う場所の点',
    body: '<p>画面なら、画面に並ぶ画素です。印刷なら、紙に打つインクの点です。写真の画素1つは、この点の上に置かれます。点が写真の画素より多いと、画素1つを何個分かの点に広げて置くことになります。</p><p>印刷では、1インチ(2.54cm)に 300 点くらいがよく目安にされます。A4 の横 21cm なら、約 2,500 点です。</p>',
  },
  raster: {
    title: 'ラスター画像',
    body: '<p>画素を縦横に並べて描く画像です。写真はほとんどがこれです。</p><p>ロゴや図には、「ここに円」のように形で描くベクター画像(SVG など)もあり、こちらはどれだけ大きくしても四角になりません。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の写真が動かない(W37) */
const MISSION = {
  zoom: '小さめに保存した猫の写真です。猫の目をどんどん大きくしていくと、何が見えてくるでしょうか？',
  before: `枠で囲んだ${term('pixel', '画素')}は、大きくする前の写真にもあったのでしょうか？`,
  double: `同じ猫を、${term('resolution')}を縦横2倍にして撮り直します。写真全体の画素の数は、何倍になるでしょうか？`,
  use: `この写真は、横に 320 個の画素が並んでいます。使う場所の${term('dots', '点')}の数と比べて、四角が目立たずに使えるのはどれでしょうか？`,
  ending: 'カメラや画像に詳しくなくても、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))

/* ---------- 写真 ---------- */

const toCanvas = (img: Uint8ClampedArray<ArrayBuffer>, w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')!.putImageData(new ImageData(img, w, h), 0, 0)
  return c
}
/** ふだんの写真(横 320 × 縦 240)。開いたときに1回だけ撮る */
const photo = toCanvas(capture(PHOTO.w, PHOTO.h), PHOTO.w, PHOTO.h)
const EYE = eyeAt(PHOTO.w, PHOTO.h)
/** 目の光の、いちばん明るい画素。大きくしたときに枠で囲む */
const SPOT = brightestNear(photo.getContext('2d')!.getImageData(0, 0, PHOTO.w, PHOTO.h).data, PHOTO.w, PHOTO.h)
/** 3の場面で並べる、目のあたりの範囲(ふだんの写真の画素の座標) */
const CROP: Area = { x: SPOT.x - 4, y: SPOT.y - 3, w: 8, h: 6 }
/** 縦横2倍で撮った写真の、同じ範囲。使うところだけ撮る */
const bigArea: Area = { x: CROP.x * 2, y: CROP.y * 2, w: CROP.w * 2, h: CROP.h * 2 }
const bigPixels = capture(BIG.w, BIG.h, 2, bigArea)
const bigCrop = toCanvas(bigPixels, bigArea.w, bigArea.h)
/** 3の場面で囲む画素。新しい写真で、その場所に入った4つの色が違って見えるところ */
const SPLIT = (() => {
  const at = busiest(bigPixels, bigArea.w, bigArea.h)
  return { x: CROP.x + at.x, y: CROP.y + at.y }
})()

/** キャンバスの大きさを、画面に見えている大きさに合わせる(くっきり描くため) */
function fit(c: HTMLCanvasElement) {
  const r = devicePixelRatio || 1
  const w = Math.max(1, Math.round(c.clientWidth * r))
  const h = Math.max(1, Math.round(c.clientHeight * r))
  if (c.width !== w || c.height !== h) {
    c.width = w
    c.height = h
  }
  const ctx = c.getContext('2d')!
  return { ctx, W: w, H: h, r }
}
/** 写真の画素の四角を、そのまま(1色の四角のまま)大きくして描く */
function drawPixels(ctx: CanvasRenderingContext2D, src: CanvasImageSource, v: View, W: number, H: number, smooth = false) {
  ctx.imageSmoothingEnabled = smooth
  ctx.imageSmoothingQuality = 'high'
  ctx.clearRect(0, 0, W, H)
  ctx.drawImage(src, v.x, v.y, v.w, v.h, 0, 0, W, H)
}
/** 画素1つ(写真の座標 px, py)を、赤紫の枠で囲む。小さすぎて見えないときは、まわりに輪も描く */
function markPixel(ctx: CanvasRenderingContext2D, v: View, W: number, r: number, px: number, py: number, w = 1, h = 1) {
  const s = W / v.w
  const x = (px - v.x) * s
  const y = (py - v.y) * s
  ctx.save()
  ctx.lineJoin = 'miter'
  const line = Math.max(1, Math.min(2.5 * r, s * w * 0.12))
  ctx.lineWidth = line + 2 * r
  ctx.strokeStyle = '#fff'
  ctx.strokeRect(x, y, s * w, s * h)
  ctx.lineWidth = line
  ctx.strokeStyle = '#c2185b'
  ctx.strokeRect(x, y, s * w, s * h)
  // 何個の画素が入っているかが分かるように、中の区切りにも細い線を引く
  ctx.lineWidth = Math.max(1, r)
  ctx.beginPath()
  for (let i = 1; i < w; i++) {
    ctx.moveTo(x + s * i, y)
    ctx.lineTo(x + s * i, y + s * h)
  }
  for (let j = 1; j < h; j++) {
    ctx.moveTo(x, y + s * j)
    ctx.lineTo(x + s * w, y + s * j)
  }
  ctx.stroke()
  if (s * w < 10 * r) {
    ctx.lineWidth = 2.5 * r
    ctx.beginPath()
    ctx.arc(x + (s * w) / 2, y + (s * h) / 2, 13 * r, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

/* ---------- 大きくして見る枠(1〜2の場面) ---------- */

interface Look {
  zoom: number
  /** 枠で囲む画素 */
  mark?: { x: number; y: number }
  /** 大きくする場所を示す点線の輪 */
  ring?: boolean
}
let look: Look = { zoom: 1 }
function drawLook() {
  if (photoFig.hidden) return
  const { ctx, W, H, r } = fit(zoomCanvas)
  const v = viewAt(look.zoom, EYE)
  drawPixels(ctx, photo, v, W, H)
  if (look.ring) {
    const s = W / v.w
    ctx.save()
    ctx.setLineDash([6 * r, 5 * r])
    ctx.lineWidth = 2.5 * r
    ctx.strokeStyle = '#fff'
    ctx.beginPath()
    ctx.arc((EYE.x - v.x) * s, (EYE.y - v.y) * s, 24 * s, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = '#c2185b'
    ctx.lineDashOffset = 5.5 * r
    ctx.stroke()
    ctx.restore()
  }
  if (look.mark) markPixel(ctx, v, W, r, look.mark.x, look.mark.y)
  badge.textContent = `×${Math.round(look.zoom)}`
  zoomCanvas.setAttribute('aria-label', `猫の写真(×${Math.round(look.zoom)})`)
  // 右上の小さな写真に、今見ている範囲を示す
  thumb.classList.toggle('on', look.zoom > 1.5)
  const t = fit(thumb)
  drawPixels(t.ctx, photo, { x: 0, y: 0, w: PHOTO.w, h: PHOTO.h }, t.W, t.H, true)
  const k = t.W / PHOTO.w
  t.ctx.lineWidth = 2 * t.r
  t.ctx.strokeStyle = '#c2185b'
  t.ctx.strokeRect(v.x * k, v.y * k, Math.max(2 * t.r, v.w * k), Math.max(2 * t.r, v.h * k))
}
const showLook = (next: Look) => {
  look = next
  drawLook()
}
/** 倍率を from から to まで、なめらかに変える。動きを減らしているときは、すぐに終わりの形にする */
function zoomTo(from: number, to: number, rest: Omit<Look, 'zoom'>, alive: Alive) {
  if (calm) {
    showLook({ ...rest, zoom: to })
    return Promise.resolve(alive())
  }
  return new Promise<boolean>((done) => {
    const start = performance.now()
    const length = 1700 * pace
    const frame = (now: number) => {
      if (!alive()) return done(false)
      const t = Math.min(1, (now - start) / length)
      showLook({ ...rest, zoom: zoomBetween(from, to, ease(t)) })
      if (t < 1) requestAnimationFrame(frame)
      else done(true)
    }
    requestAnimationFrame(frame)
  })
}
addEventListener('resize', () => {
  drawLook()
  redraw?.()
})
/** 今の場面で、画面の大きさが変わったときに描き直す */
let redraw: (() => void) | null = null

/* ---------- 操作と、理由の文 ---------- */

interface Action {
  label: string
  run(): void
  style?: string
}
function setControls(...actions: Action[]) {
  controls.replaceChildren(
    ...actions.map(({ label, run, style = '' }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      b.className = style
      b.onclick = run
      return b
    }),
  )
}
/** 動いているあいだは、答えのボタンを押せなくする(ボタンは消さないので、並びがずれない) */
const lock = (on: boolean) => controls.querySelectorAll('button').forEach((b) => (b.disabled = on))
/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34) */
const say = (text: string) => {
  closeTerms()
  voice.innerHTML = text
  if (text) revealAbove(voice, panel)
}
/** 動きを減らしているときは短く待つ。その場面がまだ表示中なら true */
const pause = async (ms: number, alive: Alive) => {
  await wait(ms)
  return alive()
}

interface Option {
  label: string
  right: boolean
  why: string
  style?: string
  /** 4の場面で、選んだ使い方 */
  use?: Use
}
/** 答えを選ぶ場面の共通の流れ。選ぶたびに始めの形に戻してから、本当に起きることを動かして見せる */
function quiz(alive: Alive, setup: { options: Option[]; play(o: Option, live: Alive): Promise<boolean>; reset(): void; reveal: string; next: Action }) {
  let turn = 0
  let misses = 0
  const options = () =>
    setControls(
      ...setup.options.map((o) => ({ label: o.label, style: o.style, run: () => void choose(o) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet row', run: () => void choose(setup.options.find((o) => o.right)!, true) }] : []),
    )
  async function choose(o: Option, reveal = false) {
    const mine = ++turn
    const live = () => alive() && mine === turn
    say('')
    lock(true)
    setup.reset()
    if (!(await setup.play(o, live))) return
    if (o.right) {
      say(`${reveal ? setup.reveal : verdict(true)}${o.why}`)
      setControls(setup.next)
      return
    }
    misses += 1
    say(`${verdict(false)}${o.why}`)
    // 外したときは、同じ場面で選び直せる。答えを見る道も残す
    options()
  }
  options()
}

/* ---------- 場面 ---------- */

/** 1. 猫の目をどんどん大きくすると、四角が見えてくる */
/** 写真全体の画素の数の札。出していないあいだは、読み上げにも出さない */
const showTally = (on: boolean) => {
  tally.classList.toggle('off', !on)
  tally.classList.toggle('lit', on)
  if (on) tally.removeAttribute('aria-hidden')
  else tally.setAttribute('aria-hidden', 'true')
}

function sceneZoom(alive: Alive) {
  photoFig.hidden = false
  showTally(false)
  mission.textContent = MISSION.zoom
  showLook({ zoom: 1, ring: true })
  quiz(alive, {
    options: [
      { label: '毛の1本1本', right: false, why: '大きくしても、写っていない細かさは出てきません。見えてきたのは、1色ずつの四角です。' },
      { label: '色の付いた四角', right: true, why: `写真は、1色ずつの小さな四角を並べたものでした。この四角1つ1つを${term('pixel')}といいます。` },
      { label: 'にじんだ色', right: false, why: `にじんで見えるのは、アプリが四角のあいだを${term('interp', '計算でなめらかにつなぐ')}ときです。写真に入っているのは、この四角です。` },
    ],
    reset: () => showLook({ zoom: 1 }),
    play: (_o, live) => zoomTo(1, 16, {}, live),
    reveal: '答えは「色の付いた四角」です。',
    next: { label: '四角を1つ追いかける', run: () => flow.next() },
  })
}

/** 2. 四角は、大きくする前からあった。小さいと、目には隣どうしが混ざって見える */
function sceneBefore(alive: Alive) {
  photoFig.hidden = false
  showTally(false)
  mission.innerHTML = MISSION.before
  showLook({ zoom: 16, mark: SPOT })
  quiz(alive, {
    options: [
      { label: '大きくしたときに、四角になった', right: false, style: 'row', why: '大きくしても四角は増えません。×1 のときも同じ 76,800 個が小さく並び、目には隣どうしが混ざって見えていました。' },
      { label: '大きくする前から、小さな四角だった', right: true, style: 'row', why: '四角は最初から同じ 76,800 個で、大きくすると1つ1つが大きく映るだけです。小さいと、目には隣どうしの色が混ざって、なめらかに見えます。' },
    ],
    reset: () => {
      showTally(false)
      showLook({ zoom: 16, mark: SPOT })
    },
    play: async (_o, live) => {
      // 小さくしていくあいだも、写真全体の画素の数は変わらない
      showTally(true)
      if (!(await pause(300, live))) return false
      return zoomTo(16, 1, { mark: SPOT }, live)
    },
    reveal: '答えは「大きくする前から、小さな四角だった」です。',
    next: { label: '画素を増やして撮る', run: () => flow.next() },
  })
}

/** 3. 縦横2倍の画素で撮ると、四角1つの場所に4つ並ぶ */
function sceneDouble(alive: Alive) {
  pairFig.hidden = false
  mission.innerHTML = MISSION.double
  const a = $<HTMLCanvasElement>('#crop-a')
  const b = $<HTMLCanvasElement>('#crop-b')
  const waiting = $('#waiting')
  const base = { w: PHOTO.w, h: PHOTO.h }
  for (const n of pairFig.querySelectorAll('.raw-name')) n.innerHTML = term('raw')
  $('#count-a').textContent = `${comma(count(base.w, base.h))} 個`
  $('#size-a').textContent = `約 ${aboutKB(rawBytes(base.w, base.h))} KB`
  $('#bar-a').style.width = '25%'
  let shot = false
  let marked = false
  const draw = () => {
    const pa = fit(a)
    drawPixels(pa.ctx, photo, CROP, pa.W, pa.H)
    if (marked) markPixel(pa.ctx, CROP, pa.W, pa.r, SPLIT.x, SPLIT.y)
    const pb = fit(b)
    pb.ctx.clearRect(0, 0, pb.W, pb.H)
    if (shot) {
      const v = { x: 0, y: 0, w: bigArea.w, h: bigArea.h }
      drawPixels(pb.ctx, bigCrop, v, pb.W, pb.H)
      if (marked) markPixel(pb.ctx, v, pb.W, pb.r, SPLIT.x * 2 - bigArea.x, SPLIT.y * 2 - bigArea.y, 2, 2)
    }
  }
  const reset = () => {
    shot = false
    marked = false
    waiting.hidden = false
    b.classList.remove('new')
    b.setAttribute('aria-label', '撮り直す前')
    $('#count-b').textContent = '? 個'
    $('#size-b').textContent = '? KB'
    // 戻すときは、バーが縮む動きを見せない(減ったように見えるため)
    const bar = $('#bar-b')
    bar.style.transition = 'none'
    bar.style.width = '0'
    void bar.offsetWidth
    bar.style.transition = ''
    pairFig.querySelectorAll('.stat').forEach((s) => s.classList.remove('lit'))
    draw()
  }
  redraw = draw
  reset()
  quiz(alive, {
    options: [
      { label: '2倍', right: false, why: '横だけでなく縦も2倍なので、四角1つの場所に <span class="nobreak">2 × 2</span> で4つ並びます。画素も色の記録も4倍です。' },
      { label: '4倍', right: true, why: '縦も横も2倍なので、四角1つがあった場所に4つ並びます。画素の数も、色の記録の量も4倍です。' },
      { label: '8倍', right: false, why: '<span class="nobreak">2 × 2</span> で4倍です。四角1つがあった場所に、4つ並びました。' },
    ],
    reset,
    play: async (_o, live) => {
      // 撮る
      if (!(await pause(200, live))) return false
      shot = true
      waiting.hidden = true
      b.classList.add('new')
      b.setAttribute('aria-label', '縦横2倍で撮った写真の、目のあたり')
      draw()
      if (!(await pause(650, live))) return false
      // 今の四角1つと、同じ場所に入った四角を囲む
      marked = true
      draw()
      if (!(await pause(650, live))) return false
      const big = { w: PHOTO.w * 2, h: PHOTO.h * 2 }
      $('#count-b').textContent = `${comma(count(big.w, big.h))} 個`
      $('#size-b').textContent = `約 ${aboutKB(rawBytes(big.w, big.h))} KB`
      $('#bar-b').style.width = '100%'
      pairFig.querySelectorAll('#shot-b .stat').forEach((s) => s.classList.add('lit'))
      return pause(650, live)
    },
    reveal: '答えは4倍です。',
    next: { label: '使う大きさと比べる', run: () => flow.next() },
  })
}

/** 4. 使う場所の点の数と比べて、足りるかを決める */
function sceneUse(alive: Alive) {
  useFig.hidden = false
  mission.innerHTML = MISSION.use
  const loupe = $<HTMLCanvasElement>('#loupe')
  const place = $('#place')
  const spreadText = $('#spread')
  let chosen: Use | null = null
  /** ルーペの中は、使う場所の点1つを、この画面の点1つで見せる。広げるほど、同じルーペに入る範囲は狭くなる */
  const draw = () => {
    const { ctx, W, H } = fit(loupe)
    const k = chosen ? spread(chosen) : 1
    const dots = loupe.clientWidth
    const side = dots / k
    const v = { x: EYE.x - side / 2, y: EYE.y - side / 2, w: side, h: side * (H / W) }
    drawPixels(ctx, photo, v, W, H, k < 1)
  }
  const reset = () => {
    chosen = null
    place.textContent = '写真そのまま'
    spreadText.textContent = '点1つ分'
    spreadText.className = ''
    loupe.classList.remove('new')
    loupe.setAttribute('aria-label', '写真そのままの、目のあたり')
    draw()
  }
  redraw = draw
  reset()
  const why = (u: Use) => {
    const k = spread(u)
    if (enough(u)) return `点 ${u.dotsText} 個のところに画素が 320 個あるので、四角は点より細かく、目立ちません。`
    return `点 ${u.dotsText} 個に 320 個の画素を広げるので、四角1つが点 ${aboutOne(k)} 個分になり、${k > 5 ? 'はっきり見えます' : 'ぼやけたりガタガタに見えたりします'}。`
  }
  quiz(alive, {
    options: USES.map((u) => ({ label: u.label, right: enough(u), why: why(u), style: 'row', use: u })),
    reset,
    play: async (o, live) => {
      const u = o.use!
      if (!(await pause(150, live))) return false
      chosen = u
      place.textContent = u.place
      // 広がりは、ルーペが変わってから出す。前の値を残さない(W07)
      spreadText.textContent = ''
      loupe.classList.add('new')
      loupe.setAttribute('aria-label', `${u.place}で見た、目のあたり`)
      draw()
      if (!(await pause(500, live))) return false
      const k = spread(u)
      spreadText.textContent = enough(u) ? '点1つに収まる' : `点 ${aboutOne(k)} 個分`
      spreadText.className = enough(u) ? 'fine' : 'big'
      return pause(400, live)
    },
    reveal: '答えは「メッセージに小さく」です。',
    next: { label: 'まとめ', run: () => flow.next() },
  })
}

/** 5. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  $('#ending-text').innerHTML =
    `写真のようなデジタル画像の多くは、色の付いた画素を並べた${term('raster')}です。大きくしても画素は増えないので、足りるかどうかは、撮ったときや保存したときの画素の数で決まります。縦横2倍で撮ると画素は4倍になり、データも重くなります。使う場所の点の数と比べて、足りる分だけの画素にするのが、ちょうどよい大きさです。`
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneZoom, sceneBefore, sceneDouble, sceneUse, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    redraw = null
    photoFig.hidden = true
    pairFig.hidden = true
    useFig.hidden = true
    ending.hidden = true
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
