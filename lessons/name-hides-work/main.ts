import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  callerLines, checkShipping, checkShippingLines, DISCOUNT, freshStore, getTotalLines, HOME, openScreens, PARENTS, PATH, PRICE,
  questions, runGetTotal, shopWith, stepCallers, yen, type Effect, type Line, type Place, type Question, type Screen,
} from './model.ts'

const mission = $('#mission')
const stage = $('#stage')
const voice = $('#voice')
const panel = $('.panel')
const controls = $('#controls')
const ending = $('#ending')

addTerms({
  db: {
    title: 'お店の記録(DB)',
    body: '<p>アプリのデータを保存しておく場所(データベース)です。クーポンを使ったかどうかも、ここに残ります。関数が終わっても、画面を閉じても消えません。</p>',
  },
  fn: {
    title: '関数',
    body: '<p>いくつかの行に名前を付けて、ひとまとまりにしたものです。定義しただけでは、中の行は動きません。名前に ( ) を付けて書いた行を通ったとき(呼んだとき)に、中の行が上から動きます。</p>',
  },
  call: {
    title: '呼ぶ',
    body: '<p>関数の名前に ( ) を付けて書いた行を通ると、その関数の中の行が上から動きます。これを「呼ぶ」と言います。</p><p>呼ぶたびに、中の行は全部もう一度動きます。1回目に動いた行も、2回目にまた動きます。</p>',
  },
  local: {
    title: '関数の中の箱',
    body: '<p><code>let</code> で作った箱(変数)は、その関数の中だけで使えます。関数が終わると消えます。中身を変えても、関数の外の記録は変わりません。</p>',
  },
  side: {
    title: '副作用',
    body: '<p>関数が答えを返す以外にすることです。外の記録を書きかえる、メールを送るなどです。</p><p>薬の副作用とちがって、悪いものとは限りません。注文を送るなど、書きかえることが仕事の関数もあります。困るのは、名前や呼んだ所の1行からそれが見えないときです。</p>',
  },
  cqs: {
    title: 'コマンドクエリ分離',
    body: '<p>答えを返すだけの関数(クエリ)と、何かを書きかえる関数(コマンド)を分けて作る考え方です。答えを返すだけの関数は、どこで何回呼んでも記録を変えません。</p>',
  },
  review: {
    title: 'レビュー',
    body: '<p>書かれたコードを、別の人が読んで確かめることです。AI が書いたコードも人がレビューします。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵とコードが動かない(W37) */
const MISSION = {
  shopping: '500円引きのクーポンを1枚持っています。カートを見てから、注文の確認へ進みます。',
  callers: `どちらの画面も、裏で${term('fn', '関数')} getTotal を${term('call', '呼んで')}います。1行ずつ動かして、${term('db', 'お店の記録')}が変わる所を見てください。`,
  inside: `getTotal の中です。${term('db', 'お店の記録')}を書きかえているのはどの行でしょうか。行をタップして答えてください。`,
  move: 'getTotal から書きかえの行を外して、答えを返すだけにしました。外した行は、どこに置けばよいでしょうか。',
  review: `AI が書いた「送料を見る」画面のコードの${term('review', 'レビュー')}を頼まれました。まず何を聞きますか。`,
  summary: `${term('fn', '関数')}を見つけたら、名前だけで安心せずにこう聞いてください。`,
}
steadyText(mission, Object.values(MISSION))

/** 動きを減らしているときは、待たずに結果の形にする。ふつうより遅くしない(W31) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 40) : ms, alive)
const scroll = (): ScrollBehavior => (calm ? 'auto' : 'smooth')

interface Action { label: string; run(): void; style?: string }
function setControls(...actions: Action[]) {
  controls.replaceChildren(
    ...actions.map(({ label, run, style = '' }) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.className = style
      button.onclick = run
      return button
    }),
  )
}
/** 理由の文の中の金額。数と「円」のあいだで行が折れないようにする */
const amount = (text: string) => `<span class="amount">${text}</span>`
/** 答えの理由や結果を、変わった絵やコードのすぐ下に出す。下の操作の裏に隠れたら、隠れた分だけ送る(W27、W34) */
const say = (html: string) => {
  voice.innerHTML = html
  revealAbove(voice, panel)
}

/* ---- お店の記録(DB)。関数の外にあり、書きかわると色が変わる ---- */

interface Row { key: string; label: string; value: string }
function recordHtml(title: string, rows: Row[]) {
  return `<div class="record" role="group" aria-label="${title}"><p class="record-title">${title}</p>${rows
    .map((r) => `<p class="record-row" data-key="${r.key}"><span>${r.label}</span><b>${r.value}</b></p>`)
    .join('')}</div>`
}
/** 記録の値を書きかえる。tone は、書きかわった(changed)か、困った結果(bad)か、よい結果(good)か */
function setRecord(key: string, value: string, tone: 'changed' | 'bad' | 'good' | '' = 'changed') {
  const row = $(`.record-row[data-key="${key}"]`, stage)
  $('b', row).textContent = value
  row.classList.remove('changed', 'bad', 'good')
  if (tone) row.classList.add(tone)
}

/* ---- コードの行 ---- */

const explain = (text?: string) =>
  text ? `<details class="explain"><summary aria-label="この行の意味">?</summary><p>${text}</p></details>` : ''

function lineHtml(code: string, o: { i: number; depth?: number; explain?: string; pick?: boolean }) {
  const body = o.pick ? `<button type="button" class="pick"><code>${code}</code></button>` : `<code>${code}</code>`
  return `<div class="line${o.pick ? ' pickable' : ''}" data-i="${o.i}" style="--depth:${o.depth ?? 0}"><span class="mark" aria-hidden="true"></span>${body}${explain(o.explain)}<span class="out"></span></div>`
}
const lineAt = (i: number, from: ParentNode = stage) => $(`.line[data-i="${i}"]`, from)
/** 今動いている行に ▶ を、動いた行に ✓ を付ける */
function runAt(line: Element) {
  stage.querySelectorAll('.line.now').forEach((l) => {
    l.classList.remove('now')
    l.classList.add('ran')
  })
  line.classList.add('now')
}
function out(line: Element, text: string, tone = '') {
  const o = $('.out', line)
  o.textContent = text
  o.className = `out shown ${tone}`
}
/** その行が、記録を書きかえた印。書きかえた行に付ける(W05) */
function markWrote(line: Element) {
  out(line, '記録を書きかえた', 'wrote')
}
function clearLines(from: ParentNode = stage) {
  from.querySelectorAll('.line').forEach((l) => {
    l.classList.remove('now', 'ran', 'picked')
    const o = $('.out', l)
    o.textContent = ''
    o.className = 'out'
  })
}

/* ---- 場面1: お客さんとして、アプリを使う ---- */

const BAR: Record<Screen | 'home', string> = { home: 'ホーム', cart: 'カート', confirm: '注文の確認' }
function phoneHtml(screen: Screen | 'home', total = 0) {
  let body: string
  if (screen === 'home') body = '<p class="hold">持っているクーポン</p><p class="ticket">500円引き <small>1枚</small></p>'
  else {
    // 値引きされなかったのは、クーポンがもう使用済みだったから
    const used = total === PRICE
    body = `<p class="bill"><span>商品 2点</span><b>${yen(PRICE)}</b></p>
      <p class="bill${used ? ' lost' : ''}"><span>クーポン 500円引き</span><b>${used ? '使用済み' : `−${yen(DISCOUNT)}`}</b></p>
      <p class="bill sum${used ? ' lost' : ''}"><span>合計</span><b>${yen(total)}</b></p>`
  }
  return `<div class="phone" role="group" aria-label="アプリの画面"><p class="phone-bar">${BAR[screen]}</p><div class="phone-body">${body}</div></div>`
}

function shopping(alive: Alive) {
  mission.textContent = MISSION.shopping
  stage.innerHTML = phoneHtml('home')
  const opened: Screen[] = []
  const open = async (screen: Screen) => {
    opened.push(screen)
    const { shown } = openScreens(opened)
    const now = shown.at(-1)!
    stage.innerHTML = phoneHtml(screen, now.total)
    if (screen === 'cart' && opened.length === 1) return setControls({ label: '注文の確認へ', run: () => void open('confirm') })
    setControls()
    // 絵が先、文があと(W08)
    if (!(await pause(400, alive))) return
    say(
      screen === 'confirm'
        ? 'まだ何も買っていないのに、クーポンが使用済みになっています。'
        : 'カートにもどっても、値引きは消えたままです。',
    )
    setControls(
      ...(screen === 'confirm' ? [{ label: 'カートにもどる', style: 'quiet', run: () => void open('cart') }] : []),
      { label: '裏のコードを見る', run: next },
    )
  }
  setControls({ label: 'カートを見る', run: () => void open('cart') })
}

/* ---- 場面2: 呼ぶ側のコードを、1行ずつ動かす ---- */

const WHERE: Record<Screen, string> = { cart: 'カートの画面を開いたとき', confirm: '注文の確認の画面を開いたとき' }

function callers() {
  mission.innerHTML = MISSION.callers
  let html = recordHtml('お店の記録', [{ key: 'coupon', label: 'クーポン 500円引き', value: '未使用' }]) + '<div class="code">'
  callerLines.forEach((l, i) => {
    if (i === 0 || callerLines[i - 1].screen !== l.screen) html += `<p class="where">${WHERE[l.screen]}</p>`
    html += lineHtml(l.code, { i, depth: 1, explain: l.explain })
  })
  stage.innerHTML = `${html}</div>`
  const store = freshStore()
  let at = 0
  let last = 0
  const step = () => {
    const line = lineAt(at)
    runAt(line)
    const r = stepCallers(store, at, last)
    last = r.total
    if (callerLines[at].kind === 'show') out(line, `画面に ${yen(r.total)}`)
    else if (r.wrote) {
      setRecord('coupon', '使用済み')
      out(line, `答え ${yen(r.total)}・記録を書きかえた`, 'wrote')
    } else out(line, `答え ${yen(r.total)}`)
    say(
      at === 0
        ? '名前は「合計を取ってくる」なのに、記録が書きかわりました。'
        : at === 2
          ? `同じ getTotal なのに、答えが ${amount(yen(r.total))} です。1回目に呼んだときにクーポンが使用済みになったからです。`
          : at === callerLines.length - 1
            ? '記録を書きかえたのは、getTotal を呼んだ行でした。呼ぶ側の行だけを読むと、計算をしているようにしか見えません。'
            : '',
    )
    at += 1
    if (at < callerLines.length) return setControls({ label: '次の1行を動かす', run: step })
    line.classList.replace('now', 'ran')
    setControls({ label: 'getTotal の中を開ける', run: next })
  }
  setControls({ label: '1行目を動かす', run: step })
}

/* ---- 場面3: getTotal の中で、書きかえている行を探す ---- */

const PICK_WHY: Record<Effect, string> = {
  read: `この行はカートの金額を読んで${term('local', '関数の中の箱')}「合計」に入れるだけです。お店の記録は変わりません。`,
  test: 'クーポンが未使用かどうかを確かめるだけです。見ても記録は変わりません。',
  local: `変わったのは${term('local', '関数の中の箱')}「合計」だけです。この箱は getTotal が終わると消えるので、お店の記録には残りません。`,
  write: `この行が、関数の外にあるお店の記録を書きかえています。このように、答えを返す以外に外の物を変えることを${term('side', '副作用')}と言います。`,
  return: 'return は答えを返すだけです。記録が書きかわったのは、その前の行を通ったときでした。',
}

/** 関数の行を、上から upTo まで動かして見せる。動かした結果は model.ts の計算 */
async function playGetTotal(upTo: number, alive: Alive, token: () => boolean) {
  const store = freshStore()
  for (const t of runGetTotal(store, upTo).trace) {
    if (!(await pause(280, alive)) || !token()) return false
    const line = lineAt(t.line)
    runAt(line)
    if (t.effect === 'read' || t.effect === 'local') out(line, `合計 = ${t.local!.toLocaleString('en-US')}`)
    if (t.effect === 'test') out(line, `未使用? → ${t.yes ? 'はい' : 'いいえ'}`)
    if (t.effect === 'write') {
      setRecord('coupon', '使用済み')
      markWrote(line)
    }
    if (t.effect === 'return') out(line, `${t.returned!.toLocaleString('en-US')} を返す`)
  }
  return true
}

function inside(alive: Alive) {
  mission.innerHTML = MISSION.inside
  stage.innerHTML =
    recordHtml('お店の記録', [{ key: 'coupon', label: 'クーポン 500円引き', value: '未使用' }]) +
    `<div class="code">${getTotalLines.map((l, i) => lineHtml(l.code, { i, depth: l.depth, explain: l.explain, pick: Boolean(l.effect) })).join('')}</div>`
  let missed = false
  let run = 0
  const writeLine = getTotalLines.findIndex((l) => l.effect === 'write')
  const ask = () => setControls(...(missed ? [{ label: '答えを見る', style: 'quiet', run: () => void play(writeLine, true) }] : []))

  async function play(i: number, reveal = false) {
    const my = ++run
    // 前の答えの ○× は、次の答えを押した瞬間に消す(W13)
    say('')
    clearLines()
    setRecord('coupon', '未使用', '')
    lineAt(i).classList.add('picked')
    if (!(await playGetTotal(i, alive, () => my === run))) return
    const effect = getTotalLines[i].effect!
    if (effect !== 'write' && !stage.querySelector('.out.wrote')) out(lineAt(i), `${$('.out', lineAt(i)).textContent ?? ''}・記録はそのまま`)
    const right = effect === 'write'
    if (reveal) say(`答えは「クーポン.使用済みにする()」の行です。この行のように、答えを返す以外に外の記録を変えることを${term('side', '副作用')}と言います。`)
    else say(`${verdict(right)}${PICK_WHY[effect]}`)
    if (right || reveal) setControls({ label: 'この行の置き場所を考える', run: next })
    else {
      missed = true
      ask()
    }
  }
  stage.querySelectorAll<HTMLElement>('.line.pickable').forEach((line) => {
    $('.pick', line).onclick = () => void play(Number(line.dataset.i))
  })
  ask()
}

/* ---- 場面4: 外した書きかえの行を、どこに置くか ---- */

const PLACE_TITLE: Record<Place, string> = {
  cart: 'カートの画面を開いたとき',
  confirm: '注文の確認の画面を開いたとき',
  order: '「注文する」を押したとき',
}
const PLACE_CODE: Record<Place, [string, string]> = {
  cart: ['表示(getTotal(カート))', 'getTotal を呼んで、返ってきた金額をそのまま画面に出します。'],
  confirm: ['表示(getTotal(カート))', 'getTotal を呼んで、返ってきた金額をそのまま画面に出します。'],
  order: ['注文を送る(getTotal(カート))', 'getTotal を呼んで、返ってきた金額で注文を送ります。'],
}
const PLACE_WHY: Record<Place, string> = {
  cart: 'カートを開いて見ただけで使用済みになり、確認と注文では値引きが消えました。カートを見て買わずにやめた人のクーポンも消えてしまいます。',
  confirm: `注文の確認を開いて見ただけで使用済みになり、${amount('5,000円')}で注文されました。確認だけして買わずにやめた人のクーポンも消えてしまいます。`,
  order: `書きかえは注文のときの1回だけなので、getTotal はどこで何回呼んでも ${amount('4,500円')}を返します。答えを返す関数と書きかえる関数を分けることを${term('cqs', 'コマンドクエリ分離')}と言います。`,
}
const MOVED = 'クーポン.使用済みにする()'

function move(alive: Alive) {
  mission.textContent = MISSION.move
  const pure = ['function getTotal(カート) {', '  let 合計 = カート.商品の合計', '  if (クーポン.未使用) {', '    合計 = 合計 - 500', '  }', '  return 合計', '}'].join('\n')
  stage.innerHTML =
    recordHtml('お店の記録', [
      { key: 'coupon', label: 'クーポン 500円引き', value: '未使用' },
      { key: 'order', label: '注文', value: 'まだ' },
    ]) +
    `<div class="code"><p class="held">外した行 <code>${MOVED}</code></p>${PATH.map(
      (p, i) =>
        `<div class="block" data-place="${p}"><p class="where">${PLACE_TITLE[p]}</p>${lineHtml(PLACE_CODE[p][0], { i, depth: 1, explain: PLACE_CODE[p][1] })}<div class="slot"><code></code><span class="out"></span></div></div>`,
    ).join('')}<details class="peek"><summary>今の getTotal(答えを返すだけ)</summary><pre><code>${pure}</code></pre></details></div>`
  let missed = false
  let run = 0
  const choices = () => [
    { label: 'カートに置く', style: 'place', run: () => void put('cart') },
    { label: '確認に置く', style: 'place', run: () => void put('confirm') },
    { label: '注文に置く', style: 'place', run: () => void put('order') },
  ]
  const ask = () => setControls(...choices(), ...(missed ? [{ label: '答えを見る', style: 'quiet', run: () => void put('order', true) }] : []))

  async function put(place: Place, reveal = false) {
    const my = ++run
    say('')
    setControls()
    clearLines()
    stage.querySelectorAll('.block').forEach((b) => b.classList.remove('running'))
    stage.querySelectorAll('.slot').forEach((s) => {
      s.classList.toggle('filled', s.closest<HTMLElement>('.block')!.dataset.place === place)
      $('code', s).textContent = s.classList.contains('filled') ? MOVED : ''
      $('.out', s).textContent = ''
      $('.out', s).className = 'out'
    })
    $('.held', stage).hidden = true
    setRecord('coupon', '未使用', '')
    setRecord('order', 'まだ', '')
    const { visits, discounted } = shopWith(place)
    for (const [i, v] of visits.entries()) {
      if (!(await pause(650, alive)) || my !== run) return
      const block = $(`.block[data-place="${v.place}"]`, stage)
      stage.querySelectorAll('.block').forEach((b) => b.classList.toggle('running', b === block))
      const line = lineAt(i)
      runAt(line)
      if (v.place === 'order') {
        out(line, `${yen(v.total)}で注文`, discounted ? 'good' : 'bad')
        setRecord('order', `${yen(v.total)}${discounted ? '' : '(値引きなし)'}`, discounted ? 'good' : 'bad')
      } else out(line, `画面に ${yen(v.total)}`, v.total === PRICE ? 'bad' : '')
      if (v.wrote) {
        setRecord('coupon', '使用済み')
        markWrote($('.slot', block))
      }
    }
    if (!(await pause(300, alive)) || my !== run) return
    stage.querySelectorAll('.block').forEach((b) => b.classList.remove('running'))
    const right = place === 'order'
    say(reveal ? `答えは「注文する」を押したときです。書きかえは注文のときの1回だけなので、getTotal はどこで何回呼んでも ${amount('4,500円')}を返します。` : `${verdict(right)}${PLACE_WHY[place]}`)
    if (right) setControls({ label: '初めて見るコードで試す', run: next })
    else {
      missed = true
      ask()
    }
  }
  ask()
}

/* ---- 場面5: 初めて見るコードで、まず何を聞くか ---- */

const ASK_WHY: Record<Question['id'], string> = {
  trust: '名前からは分かりませんが、中でいつもの届け先を書きかえていました。贈り物の送料を見ただけで、次の注文から実家に届いてしまいます。',
  ask: 'この質問で中の書きかえが見つかりました。書きかえは「いつもの届け先にする」ボタンを押したときに移し、checkShipping は送料を返すだけにします。',
  rename: '「表示」の名前を変えても、checkShipping の中の書きかえは残ります。この画面で実家を選ぶたびに、いつもの届け先が実家に変わります。',
}

function review(alive: Alive) {
  mission.innerHTML = MISSION.review
  const inner = (lines: Line[]) => lines.map((l, i) => lineHtml(l.code, { i: 10 + i, depth: l.depth, explain: l.explain })).join('')
  stage.innerHTML =
    recordHtml('会員の記録', [{ key: 'usual', label: 'いつもの届け先', value: HOME }]) +
    `<div class="code"><p class="where">「送料を見る」画面で、実家を選んだとき</p>${lineHtml(`const 送料 = checkShipping(${PARENTS})`, {
      i: 0,
      depth: 1,
      explain: 'checkShipping を呼んで、返ってきた送料を「送料」という箱に入れます。check は「確かめる」、shipping は「送ること」という意味の英語です。',
    })}${lineHtml('表示(送料)', { i: 1, depth: 1, explain: '箱「送料」の中身を画面に出します。' })}<div class="lid"><p class="closed">checkShipping の中のコード(まだ見ていません)</p><div class="opened" hidden>${inner(checkShippingLines)}</div></div></div>`
  let missed = false
  let run = 0
  const write = 10 + checkShippingLines.findIndex((l) => l.effect === 'write')
  const ret = 10 + checkShippingLines.findIndex((l) => l.effect === 'return')
  const ask = () =>
    setControls(
      ...questions.map((q) => ({ label: q.label, style: 'question', run: () => void pick(q) })),
      ...(missed ? [{ label: '答えを見る', style: 'quiet', run: () => void pick(questions.find((q) => q.right)!, true) }] : []),
    )

  async function pick(q: Question, reveal = false) {
    const my = ++run
    say('')
    setControls()
    clearLines()
    setRecord('usual', HOME, '')
    const opened = $('.opened', stage)
    const renamed = q.id === 'rename'
    opened.hidden = renamed
    $('.closed', stage).hidden = !renamed
    const show = $('code', lineAt(1))
    show.textContent = renamed ? 'show(送料)' : '表示(送料)'
    lineAt(1).classList.toggle('renamed', renamed)
    const member = { usual: HOME }
    const fee = checkShipping(member, PARENTS)
    const steps: (() => void)[] = [
      () => runAt(lineAt(0)),
      ...(renamed
        ? [() => {
            setRecord('usual', member.usual)
            markWrote(lineAt(0))
          }]
        : [
            () => {
              runAt(lineAt(write))
              setRecord('usual', member.usual)
              markWrote(lineAt(write))
            },
            () => {
              runAt(lineAt(ret))
              out(lineAt(ret), `${yen(fee)} を返す`)
            },
          ]),
      () => {
        runAt(lineAt(1))
        out(lineAt(1), `画面に 送料 ${yen(fee)}`)
      },
    ]
    for (const s of steps) {
      if (!(await pause(500, alive)) || my !== run) return
      s()
    }
    lineAt(1).classList.replace('now', 'ran')
    say(reveal ? `答えは「${q.label}」です。この質問をすると、中の書きかえが見つかります。` : `${verdict(q.right)}${ASK_WHY[q.id]}`)
    if (q.right) setControls({ label: 'まとめを見る', run: next })
    else {
      missed = true
      ask()
    }
  }
  ask()
}

/* ---- まとめ ---- */

function summary() {
  mission.innerHTML = MISSION.summary
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([shopping, callers, inside, move, review, summary], {
  onEnter: () => {
    closeTerms()
    say('')
    stage.replaceChildren()
    controls.replaceChildren()
    ending.hidden = true
    scrollTo({ top: 0, behavior: scroll() })
  },
})
const next = () => flow.next()

flow.go(0)
