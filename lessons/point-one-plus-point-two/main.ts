import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  addExact, cut, cutPlaces, digits, edge, exact, firstDiff, offset, ONE_TENTH, ONE_THIRD,
  program, runMachine, stored, SUMS, times, windowAt, yen, type Fix, type Target,
} from './sim.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const ask = $('#ask')
const panel = $('.panel')
const views = ['#machine', '#digits', '#ruler', '#close', '#ledger', '#thermo', '#ending'].map((s) => $(s))

/** 1コマを見せる長さ。動きを減らしているときは、短くする(待ち時間を長くしない。W31) */
const beat = (ms: number) => (calm ? Math.min(ms, 120) : ms)

addTerms({
  ne: {
    title: '!==',
    body: '<p>左と右が違うかを比べて、違えば <code>true</code>(はい)、同じなら <code>false</code>(いいえ)を答えます。<code>===</code>(同じか)の反対です。</p><p>どちらも、中身がぴったり同じかどうかを比べます。「だいたい同じ」は同じに入りません。</p>',
  },
  round: {
    title: '丸める',
    body: '<p>決まった桁に収まるように、いちばん近い数に置きかえることです。0.34 を小数1桁に丸めると 0.3 になります。</p><p>画面に出すときに丸めても、箱(変数)の中身は変わりません。</p>',
  },
  dec: {
    title: '10進数',
    body: '<p>ふだん使う、0〜9 の10個の数字で数を書く方法です。小数点の右は、1/10、1/100、1/1000 … の位です。</p><p>目盛りを10等分して、どこに来るかを1桁ずつ書いていくのと同じです。</p>',
  },
  bin: {
    title: '2進数',
    body: '<p>0 と 1 の2つの数字だけで数を書く方法です。コンピューターの中では、数も文字も 0 と 1 で表します。</p><p>小数点の右は、1/2、1/4、1/8 … の位です。目盛りを半分に分けて、左なら 0、右なら 1 と書いていくのと同じです。</p>',
  },
  tick: {
    title: 'この図の目盛り',
    body: '<p>コンピューターが小数として持てる数を、目盛りとして描いています。持てる数はとびとびに決まっていて、それ以外の数は、近くの目盛りに置きかえて持ちます。</p>',
  },
  float: {
    title: '浮動小数点数',
    body: '<p>コンピューターで小数を表すときの、いちばんよく使われる形です。決まった桁数の 0 と 1 で表すので、持てる数はとびとびに決まっています(この図の目盛り)。</p><p>JavaScript の数は、どれもこの形(64ビット)です。0.1 のように、10進数では短い数でも、ぴったりは持てないことがあります。</p>',
  },
  int: {
    title: '整数',
    body: '<p>0、1、2、300 のような、小数点のない数です。JavaScript では、約9000兆までの整数は目盛りの上にぴったり乗るので、足してもずれません。</p>',
  },
  sen: {
    title: '銭',
    body: '<p>1円の100分の1です。0.1円は10銭です。電気料金や外国のお金との交換などで、円より細かい値段を使うときに出てきます。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  pour: `0.3 L のコップに 0.1 L ずつ注ぐ機械です。注いだ量が 0.3 と${term('ne', '違う')}あいだ、注ぎ続けます。0.3 L で止まるでしょうか？`,
  digits: `表示は中身を小数1桁に${term('round', '丸めて')}います。amount の中身とコードに書いた 0.3 を、もっと先の桁まで見てみます。`,
  ten: `${term('dec')}で 1 ÷ 3 は 0.333… と終わりません。目盛りを10等分しながら、1/3 が目盛りに乗るか確かめます。`,
  two: `コンピューターは${term('bin')}を使うので、${term('tick', '目盛り')}を半分ずつに分けます。0.1 が目盛りに乗るか確かめます。`,
  close: `${term('float')}の目盛りを、0.3 のまわりで大きく拡大しました。0.1 と 0.2 を足すと、答えはどこに置かれるでしょうか。`,
  fix: '機械を直します。どう直すと、0.3 L でぴったり止まるでしょうか？',
  money: `1回 0.1 円の手数料を、小数のまま足していくアプリです。1億回使われると、合計はどうなるでしょうか。`,
  temp: '体温を記録するアプリです。36.6℃ と入れても、中身はほんの少しずれています。',
  ending: 'コードを書けなくても、これは聞けます。',
}
steadyText(mission, Object.values(MISSION))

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
/** 操作のすぐ上の短い問い(40字まで) */
const setAsk = (text: string) => {
  ask.textContent = text
  ask.hidden = !text
}
/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}
const again = (): Action => ({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) })
const show = (view: string) => ($(view).hidden = false)
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/* ---------- 注ぐ機械 ---------- */

const code = $('#code')
const meter = $('#meter')
const cup = $('#cup')
const liquid = $('#liquid')
const puddle = $('#puddle')
const deviceTag = $('#device-tag')

function lineHtml(src: string, fix: Fix, changed: boolean) {
  let html = escape(src).replace(/^(\s*)(let|while)\b/, '$1<span class="kw">$2</span>')
  if (changed && fix === 'tenth') html = html.replaceAll('0.10', '<span class="changed">0.10</span>')
  else if (changed) html = html.replace(/^(\s*)(.+)$/, '$1<span class="changed">$2</span>')
  return html
}

/** コップの中の量(L)。0.3 L で縁まで。あふれた分は、外にこぼれる */
function setLevel(liters: number) {
  liquid.style.transform = `scaleY(${Math.min(liters, 0.3) / 0.3})`
  const over = liters - 0.3 > 1e-9
  cup.classList.toggle('over', over)
  puddle.style.transform = `scaleX(${over ? Math.min(1, (liters - 0.3) / 0.2) : 0})`
}

function machine(fix: Fix) {
  show('#machine')
  const p = program(fix)
  code.innerHTML = p.lines
    .map(
      (src, i) =>
        `<li class="line"><code class="src">${lineHtml(src, fix, p.changed.includes(i))}</code><span class="stamp"></span>` +
        `<details class="explain"><summary aria-label="${i + 1}行目の意味">?</summary><p>${p.explain[i]}</p></details></li>`,
    )
    .join('')
  const lines = [...code.querySelectorAll<HTMLElement>('.line')]
  meter.textContent = fix === 'ml' ? '0 mL' : fix === 'wide' ? '0 L' : '0.0 L'
  cup.classList.remove('pouring')
  setLevel(0)
  deviceTag.textContent = ''
  deviceTag.className = 'device-tag'
  const now = (at: number | null) => lines.forEach((l, i) => l.classList.toggle('now', i === at))

  /** 動かして見せる。場面を離れたら false */
  async function run(alive: Alive) {
    const { events, stopped } = runMachine(fix)
    let pours = 0
    for (const e of events) {
      // 3回注いだあとは、少し速く進める(同じことのくり返しなので)
      const quick = pours >= 3 ? 0.6 : 1
      if (e.type === 'check') {
        now(1)
        const stamp = $('.stamp', lines[1])
        stamp.textContent = e.differs ? '違う → もう一度注ぐ' : '同じ → 止める'
        stamp.className = `stamp ${e.differs ? 'differs' : 'same'}`
        if (!(await sleep(beat(480 * quick), alive))) return false
      } else if (e.type === 'pour') {
        pours += 1
        now(2)
        cup.classList.add('pouring')
        setLevel(e.liters)
        if (e.liters - 0.3 > 1e-9) {
          deviceTag.innerHTML = '<span>あふれた</span>'
          deviceTag.className = 'device-tag bad'
        }
        if (!(await sleep(beat(480 * quick), alive))) return false
        cup.classList.remove('pouring')
      } else if (e.type === 'add') {
        now(3)
        meter.textContent = e.meter
        if (!(await sleep(beat(360 * quick), alive))) return false
      } else {
        now(null)
        // 止まらないので、ここで電源を切る(あふれたことは残す)
        deviceTag.innerHTML = '<span>あふれた</span><span>電源を切った</span>'
        deviceTag.className = 'device-tag bad'
      }
    }
    if (stopped) {
      now(null)
      deviceTag.textContent = '止まった'
      deviceTag.className = 'device-tag ok'
    }
    return true
  }
  return { run }
}

/** 1. 0.3 L で止まるはずの機械が、止まらない */
function scenePour(alive: Alive) {
  mission.innerHTML = MISSION.pour
  const m = machine('float')
  const choose = async (right: boolean) => {
    setControls()
    say('')
    if (!(await m.run(alive))) return
    say(`${verdict(right)}表示が 0.3 L になっても、<code>!==</code> は「違う」と答えて、注ぎ続けました。`)
    const next = { label: '中身を見る', run: () => flow.next() }
    setControls(...(right ? [next] : [again(), next]))
  }
  setControls({ label: '止まる', run: () => void choose(false) }, { label: '止まらない', run: () => void choose(true) })
}

/* ---------- 数の中身を、桁をふやして見る ---------- */

const PLACES = [1, 6, 12, 17, 20]
/** 0.1 を3回足した、機械の中の amount */
const AMOUNT = [0.1, 0.1, 0.1].reduce((a, b) => a + b, 0)

/** 桁を出す。前より増えた桁と、2つが違い始めた桁から先に、印を付ける */
function digitHtml(s: string, before: number, diff: number) {
  let html = ''
  for (let i = 0; i < s.length; i++) {
    let c = s[i]
    if (diff >= 0 && i >= diff) c = `<mark>${c}</mark>`
    if (i >= before) c = `<span class="new">${c}</span>`
    html += c
  }
  return html
}

function sceneDigits() {
  mission.innerHTML = MISSION.digits
  show('#digits')
  let step = 0
  const draw = () => {
    const p = PLACES[step]
    const before = step ? PLACES[step - 1] + 2 : 0
    const a = digits(AMOUNT, p)
    const l = digits(0.3, p)
    const d = firstDiff(a, l)
    $('#num-amount').innerHTML = digitHtml(a, before, d)
    $('#num-literal').innerHTML = digitHtml(l, before, d)
    $('#places').textContent = `小数 ${p} 桁まで`
  }
  draw()
  const more = () => {
    step += 1
    draw()
    if (step < PLACES.length - 1) return
    say(`どちらも 0.3 ちょうどではなく、違う数でした。だから <code>!==</code> は、何度比べても「違う」と答えます。`)
    setControls({ label: 'なぜずれるのか', run: () => flow.next() })
  }
  setControls({ label: 'もっと先の桁を見る', run: more })
}

/* ---------- 目盛りを分けていく ---------- */

const svg = $<SVGSVGElement>('#ruler-svg')
const pin = $('#pin')
const put = $('#put')
const written = $('#written')
const kept = $('#kept')
const W = 300

/** はしの数が長すぎるときは、窓のはしには書かない */
const short = (s: string) => (s.length <= 13 ? s : '…')

function rulerScene(t: Target, alive: Alive, opt: { text: string; split: string; cutLabel: string; manual: number; next: string }) {
  mission.innerHTML = opt.text
  show('#ruler')
  const base = t.base
  let k = 0
  let busy = false
  $('#pin-label').textContent = t.label
  $('#written-title').textContent = `${base === 10 ? '10進数' : '2進数'}で書くと`
  put.hidden = true
  kept.hidden = true
  kept.replaceChildren()

  /** 小数点の下の数字。2進数は4桁ずつ区切り、くり返す 1001 に印を付ける */
  const writtenHtml = (s: string, fresh: number) => {
    const chars = [...s].map((c, i) => (i >= fresh ? `<span class="new">${c}</span>` : c))
    if (base === 10) return `0.${chars.join('')}`
    const groups: string[] = []
    for (let i = 0; i < chars.length; i += 4) {
      const raw = s.slice(i, i + 4)
      const g = chars.slice(i, i + 4).join('')
      groups.push(raw === '1001' && i > 0 ? `<mark>${g}</mark>` : g)
    }
    return `0.${groups.join(' ')}`
  }

  const draw = (sub: number | null) => {
    const w = windowAt(t, k)
    const parts: string[] = [`<line class="base" x1="0" y1="40" x2="${W}" y2="40"/>`]
    if (sub !== null) {
      const x = (W * sub) / base
      parts.push(`<rect class="part" x="${x}" y="30" width="${W / base}" height="20"/>`)
      for (let j = 1; j < base; j++) parts.push(`<line class="tick fresh" x1="${(W * j) / base}" y1="28" x2="${(W * j) / base}" y2="52"/>`)
    }
    parts.push(`<line class="tick end" x1="1.5" y1="20" x2="1.5" y2="58"/><line class="tick end" x1="${W - 1.5}" y1="20" x2="${W - 1.5}" y2="58"/>`)
    svg.innerHTML = `<g class="zoom">${parts.join('')}</g>`
    pin.style.left = `${w.at * 100}%`
    $('#end-left').textContent = short(edge(t, k, w.a))
    $('#end-right').textContent = short(edge(t, k, w.a + 1n))
    return w
  }
  /** 選んだ1区切りを、窓いっぱいに広げて見せる */
  const zoom = (sub: number) => {
    if (calm) return
    const g = svg.querySelector('.zoom')
    g?.animate([{ transform: `translate(${(W * sub) / base}px, 0) scale(${1 / base}, 1)` }, { transform: 'none' }], { duration: 420, easing: 'ease-out' })
  }
  draw(null)
  written.innerHTML = writtenHtml('', 0)

  const split = async () => {
    if (busy) return
    busy = true
    const now = windowAt(t, k)
    const sub = Math.floor(now.at * base)
    draw(sub)
    written.innerHTML = writtenHtml(windowAt(t, k + 1).written, k)
    if (!(await sleep(beat(450), alive))) return
    k += 1
    draw(null)
    zoom(sub)
    busy = false
    buttons()
  }

  const finish = async () => {
    if (busy) return
    busy = true
    setControls()
    const last = cutPlaces(t)
    // 決まった桁まで、続けて分ける
    while (k < last) {
      k += 1
      if (!calm || k === last) {
        draw(null)
        written.innerHTML = writtenHtml(windowAt(t, k).written, k - 1)
      }
      if (!calm && !(await sleep(base === 2 ? 45 : 160, alive))) return
    }
    if (!(await sleep(beat(300), alive))) return
    // 切って、近いほうの目盛りに置く
    const s = stored(t)
    put.hidden = false
    put.classList.toggle('left', !s.up)
    // 2進数は、切ったときに最後の桁が繰り上がる。書きかわった最後の4桁に印を付ける
    written.innerHTML = base === 2 ? writtenHtml(s.written, s.written.length).replace(/(\S+)$/, '<mark class="cut">$1</mark>') : writtenHtml(s.written, s.written.length)
    kept.hidden = false
    if (base === 10) {
      const three = addExact(addExact(s.value, s.value), s.value)
      kept.innerHTML = `<dt>${last}桁で切ると</dt><dd class="kept-value">${s.value}</dd><dt>3倍すると</dt><dd class="bad">${three}</dd>`
      say('1/3 は、何回分けても目盛りの間に来ます。どこかで切るしかないので、3倍しても 1 に戻りません。')
    } else {
      kept.innerHTML = `<dt>置かれる数</dt><dd class="kept-value">${digits(0.1, 20)}</dd><dt>0.1 とのずれ</dt><dd class="bad">+${cut(exact(0.1).replace(/^0\.1/, '0.0'), 20, '')}</dd>`
      say(`0.1 は2進数では書ききれないので、決まった桁で切り、いちばん近い目盛りに置きます。このように表す小数を${term('float')}といいます。`)
    }
    setControls({ label: opt.next, run: () => flow.next() })
  }

  const buttons = () =>
    setControls(
      { label: opt.split, run: () => void split() },
      ...(k >= opt.manual ? [{ label: opt.cutLabel, run: () => void finish() }] : []),
    )
  buttons()
}

/* ---------- 0.3 のまわりの目盛り ---------- */

const scale = $('#close-scale')
/** 上のはしと下のはし(0.3 ちょうどからのずれ。1e-17 を 1 とする) */
const TOP = 5.4
const BOTTOM = -2.2
const y = (off: number) => `${((TOP - off) / (TOP - BOTTOM)) * 100}%`

function sceneClose(alive: Alive) {
  mission.innerHTML = MISSION.close
  show('#close')
  $('#inside-1').textContent = digits(0.1, 20)
  $('#inside-2').textContent = digits(0.2, 20)
  const sum = addExact(exact(0.1), exact(0.2))
  const mark = (cls: string, off: number, tag: string, value: string) => {
    const m = document.createElement('div')
    m.className = `mark ${cls}`
    m.style.top = y(off)
    m.innerHTML = `<span class="tag">${tag}</span><i></i><code>${value}</code>`
    scale.append(m)
    return m
  }
  scale.replaceChildren()
  const upper = mark('tick', offset(exact(0.1 + 0.2)), '', digits(0.1 + 0.2, 20))
  mark('true', 0, '0.3 ちょうど', '0.3')
  const lower = mark('tick', offset(exact(0.3)), '<b class="k">0.3 と書いた数</b>', digits(0.3, 20))
  const bar = (from: number, to: number) => {
    const b = document.createElement('i')
    b.className = 'step'
    b.style.top = y(to)
    b.style.height = `calc(${y(from)} - ${y(to)})`
    scale.append(b)
  }

  setControls({
    label: '0.1 と 0.2 を足す',
    run: async () => {
      setControls()
      // 0.1 ちょうど + 0.2 ちょうど = 0.3 ちょうど。そこへ、2つの中身のずれが足される
      const first = offset(addExact(exact(0.1), '0.2'))
      bar(0, first)
      if (!(await sleep(beat(450), alive))) return
      bar(first, offset(sum))
      if (!(await sleep(beat(450), alive))) return
      const dot = mark('sum fresh', offset(sum), '足した答え<small>目盛りの真ん中</small>', cut(sum, 20, ''))
      if (!(await sleep(beat(900), alive))) return
      // 目盛りの上にしか置けないので、隣の目盛りへ移す。真ん中だった場所は、薄く残す
      dot.classList.add('ghost')
      const lift = document.createElement('i')
      lift.className = 'lift'
      lift.style.top = y(offset(exact(0.1 + 0.2)))
      lift.style.height = `calc(${y(offset(sum))} - ${y(offset(exact(0.1 + 0.2)))})`
      scale.append(lift)
      if (!(await sleep(beat(500), alive))) return
      $('.tag', upper).innerHTML = '<b class="s">0.1 + 0.2 の答え</b>'
      lower.classList.add('bad')
      say('0.1 も 0.2 も少し大きく置かれていたので、足した答えは 0.3 と書いた数の隣の目盛りに置かれました。違う目盛りなので、<code>===</code> で比べると「違う」になります。')
      setControls({ label: '機械を直す', run: () => flow.next() })
    },
  })
}

/* ---------- 機械を直す ---------- */

function sceneFix(alive: Alive) {
  mission.innerHTML = MISSION.fix
  machine('float')
  const WHY: Record<Exclude<Fix, 'float'>, string> = {
    wide: '表示に 0.30000000000000004 L と出るようになっただけで、比べる数は同じなので、注ぎ続けました。',
    tenth: '0.10 と書いても、0.1 と同じ目盛りに置かれます。だから足した答えも同じで、注ぎ続けました。',
    ml: `100 を3回足すと 300 ちょうどになり、止まりました。${term('int')}は目盛りの上にぴったり乗るので、足してもずれません。`,
  }
  const choose = async (fix: Exclude<Fix, 'float'>, reveal = false) => {
    setControls()
    say('')
    const m = machine(fix)
    if (!(await m.run(alive))) return
    const right = fix === 'ml'
    say(`${reveal ? '答えは「mL の整数で数える」です。' : verdict(right)}${WHY[fix]}`)
    const next = { label: 'お金を足していくと？', run: () => flow.next() }
    if (right) setControls(next)
    else setControls(again(), { label: '答えを見る', run: () => void choose('ml', true) })
  }
  setControls(
    { label: '表示の桁をふやす', style: 'three', run: () => void choose('wide') },
    { label: '0.10 と書く', style: 'three', run: () => void choose('tenth') },
    { label: 'mL の整数で数える', style: 'three', run: () => void choose('ml') },
  )
}

/* ---------- お金を何回も足す ---------- */

function sceneMoney(alive: Alive) {
  mission.innerHTML = MISSION.money
  show('#ledger')
  const count = $('#count')
  const float = $('#sum-float')
  const exactSum = $('#sum-exact')
  const rowFloat = $('#row-float')
  const rowInt = $('#row-int')
  count.textContent = '0回'
  float.textContent = '0.00 円'
  exactSum.textContent = '0.00 円'
  rowFloat.className = 'ledger-row'
  rowInt.hidden = true

  const answer = (right: boolean) => {
    setControls()
    setAsk('')
    // 銭の整数で数えた合計も、同じ回数で並べる
    const last = SUMS[SUMS.length - 1]
    $('#sum-int').textContent = `${yen((last.times * 10) / 100)} 円`
    rowInt.hidden = false
    rowInt.className = 'ledger-row good fresh'
    say(
      right
        ? `${verdict(true)}お金は1銭でもずれてはいけない数です。${term('sen')}の整数で数えると、何回足してもずれません。`
        : `${verdict(false)}1億回で約2銭ずれて、正しい合計と合わなくなります。お金は1銭でもずれてはいけない数です。`,
    )
    const next = { label: '体温なら？', run: () => flow.next() }
    setControls(...(right ? [next] : [{ label: '選び直す', style: 'quiet', run: question }, next]))
  }
  function question() {
    say('')
    rowInt.hidden = true
    setAsk('このずれで、困りますか？')
    setControls({ label: '困る', run: () => answer(true) }, { label: '困らない', run: () => answer(false) })
  }

  setControls({
    label: '1億回まで早送りする',
    run: async () => {
      setControls()
      for (const { times: n, sum } of SUMS) {
        count.textContent = `${times(n)}回`
        float.textContent = `${yen(sum)} 円`
        exactSum.textContent = `${yen(n / 10)} 円`
        rowFloat.classList.toggle('bad', yen(sum) !== yen(n / 10))
        if (!(await sleep(beat(600), alive))) return
      }
      question()
    },
  })
}

/* ---------- 体温 ---------- */

function sceneTemp() {
  mission.innerHTML = MISSION.temp
  show('#thermo')
  $('#temp-inside').textContent = digits(36.6, 17)
  const scales = $('#scales')
  scales.hidden = true
  const answer = (right: boolean) => {
    scales.hidden = false
    // 開くたびに、もう一度のばして見せる
    scales.querySelectorAll('.bar').forEach((b) => b.replaceWith(b.cloneNode()))
    say(
      right
        ? `${verdict(true)}ずれは体温計のきざみ 0.1℃ の約70兆分の1です。ただし比べるときは、<code>=== 37.5</code> ではなく <code>&gt;= 37.5</code> のように範囲で比べます。`
        : `${verdict(false)}ずれは体温計のきざみ 0.1℃ の約70兆分の1しかなく、測るときの誤差のほうがずっと大きいので、困りません。`,
    )
    setAsk('')
    const next = { label: 'まとめ', run: () => flow.next() }
    setControls(...(right ? [next] : [{ label: '選び直す', style: 'quiet', run: question }, next]))
  }
  function question() {
    say('')
    scales.hidden = true
    setAsk('このずれで、困りますか？')
    setControls({ label: '困る', run: () => answer(false) }, { label: '困らない', run: () => answer(true) })
  }
  question()
}

/* ---------- まとめ ---------- */

function sceneEnding() {
  mission.textContent = MISSION.ending
  show('#ending')
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes(
  [
    scenePour,
    sceneDigits,
    (alive) =>
      rulerScene(ONE_THIRD, alive, { text: MISSION.ten, split: '10等分する', cutLabel: '8桁で切る', manual: 3, next: 'コンピューターでは？' }),
    (alive) =>
      rulerScene(ONE_TENTH, alive, { text: MISSION.two, split: '半分に分ける', cutLabel: '決まった桁で切る', manual: 4, next: '0.1 + 0.2 では？' }),
    sceneClose,
    sceneFix,
    sceneMoney,
    sceneTemp,
    sceneEnding,
  ],
  {
    onEnter: () => {
      closeTerms()
      voice.textContent = ''
      setAsk('')
      setControls()
      for (const v of views) v.hidden = true
      scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    },
  },
)

flow.go(0)
