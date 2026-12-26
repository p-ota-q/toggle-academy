import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  A_ROW, BASE, B_LOOSE, B_ROW, CROWD, COUNT_RULE, ROOMS, crowd, insert, leftOpen, leftOpenAnswers, looseTotal,
  saveFile, sum, troubled, twoInserts, uncounted, type Room, type Row, type Who,
} from './model.ts'

const mission = $('#mission')
const room = $('#room')
const voice = $('#voice')
const controls = $('#controls')
const panel = $('.panel')
const ending = $('#ending')
const why = $<HTMLDetailsElement>('#why')
const more = $<HTMLDetailsElement>('#more')

addTerms({
  shared: {
    title: 'みんなの置き場所(共有フォルダ)',
    body: '<p>何人かで同じファイルを使うための置き場所です。事務所のファイルサーバーにあるフォルダや、インターネットの保存サービスのフォルダなどがあります。</p>',
  },
  copy: {
    title: '写し',
    body: '<p>ファイルを開くと、中身がその PC のメモリに読みこまれます。書いている間に変わるのは PC の中の写しだけで、置き場所のファイルは保存するまで前のままです。</p>',
  },
  save: {
    title: '上書き保存',
    body: '<p>PC の写しで、置き場所のファイルを丸ごと置きかえることです。置きかえる前のファイルにあって写しに無いものは、残りません。</p>',
  },
  db: {
    title: 'DB(データベース)',
    body: '<p>データをしまっておき、「この1件を足して」「人数が4人以上の予約を見せて」のような頼みを受ける専用のプログラムです。予約や会員や注文など、アプリのデータの多くは DB にあります。</p><p>表計算のファイルと違って、ファイルを丸ごと渡したり受け取ったりはしません。頼まれた分だけを読み書きします。</p>',
  },
  schema: {
    title: 'スキーマ',
    body: '<p>DB の表にどんな列があり、それぞれに何を入れてよいかを決めたものです。ここでは「人数は 1〜20 の数字」と決めてあります。決まりに合わない書きこみは、DB が断ります。</p>',
  },
  sum: {
    title: '合計の式(SUM)',
    body: '<p>表計算で、選んだマスの数を足す式です。文字が入ったマスは飛ばして足し、エラーは出ません。</p>',
  },
  coedit: {
    title: '同時に書ける表計算サービス',
    body: '<p>インターネット上の1つのファイルを、何人かが同時に開いて書けるサービスです。ファイルを丸ごと置きかえる使い方ではないので、ここで見た消え方は起きにくくなります。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の表が上下にずれない(W37) */
const MISSION = {
  one: `料理教室の予約表です。ファイルにして${term('shared', 'みんなの置き場所')}に置いてあります。Aさんが電話で予約を受けました。`,
  two: '電話が2本続けて鳴りました。AさんとBさんがそれぞれファイルを開き、1件ずつ書きました。',
  leftOpen: 'Bさんは朝9時にファイルを開き、昼まで閉じませんでした。その間にAさんが2件書いて保存しました。',
  toDb: `予約表を${term('db', 'DB')}に移しました。DB はデータをしまっておき、頼まれた1件ずつを書きこむ専用のプログラムです。`,
  loose: `教室では${term('sum', '人数の合計')}を見て材料を用意します。Bさんは、川野さんの人数に「3名くらい」と書きました。`,
  schema: `DB の表には${term('schema', 'スキーマ')}という決まりがあります。Bさんが、同じ「3名くらい」を DB に送ります。`,
  boundary: '3つの教室が、予約表を表計算のファイルで使っています。',
  closing: '表計算か DB かで迷ったら、この2つを聞いてみてください。',
}
steadyText(mission, Object.values(MISSION))
const setMission = (key: keyof typeof MISSION) => {
  closeTerms()
  mission.innerHTML = MISSION[key]
}

/* ---- 絵 ---- */

type Tone = '' | 'a' | 'b' | 'bad' | 'ok'
interface SheetCard { kind: 'sheet'; title: string; rows: Row[]; lost?: Row[]; by?: Who; fresh?: string[] }
interface DbCard { kind: 'db'; rows: Row[]; schema?: boolean; total?: boolean; fresh?: string[] }
interface FormCard { kind: 'form'; row: Row; refused?: boolean; sent?: boolean }
type Card = SheetCard | DbCard | FormCard
interface Spot { label: string; card?: Card; status?: string; tone?: Tone; glow?: boolean }
type Place = 'a' | 'mid' | 'b'
let spots: Record<Place, Spot>

const NAME: Record<Who, string> = { a: 'Aさん', b: 'Bさん' }
const SHELF = 'みんなの置き場所'
const DB_PLACE = 'DB'

const rowHtml = (r: Row, fresh = false, extra = '') =>
  `<div class="row${r.by ? ` by-${r.by}` : ''}${fresh ? ' fresh' : ''}${extra}"><span class="name">${r.name}</span><span class="num">${r.count}</span></div>`
const lostHtml = (r: Row) => `<div class="row lost"><span class="name"><s>${r.name}</s></span><span class="num">消えた</span></div>`
const HEAD = '<div class="row head"><span>名前</span><span>人数</span></div>'

function cardHtml(card: Card, glow: boolean) {
  const g = glow ? ' glow' : ''
  if (card.kind === 'sheet') {
    const fresh = new Set(card.fresh ?? [])
    return `<div class="card sheet${card.by ? ` saved-${card.by}` : ''}${g}"><p class="card-title">${card.title}<b>${card.rows.length}件</b></p>${HEAD}${card.rows.map((r) => rowHtml(r, fresh.has(r.name))).join('')}${(card.lost ?? []).map(lostHtml).join('')}</div>`
  }
  if (card.kind === 'db') {
    const fresh = new Set(card.fresh ?? [])
    const shown = card.rows.slice(-3)
    const hidden = card.rows.length - shown.length
    return `<div class="card db${g}"><p class="card-title"><i class="can" aria-hidden="true"></i>予約の表<b>${card.rows.length}件</b></p>${card.schema ? '' : HEAD}${hidden ? `<div class="row skip">ほか ${hidden}件</div>` : ''}${shown.map((r) => rowHtml(r, fresh.has(r.name))).join('')}${card.total ? `<div class="row total"><span>合計</span><span class="num">${sum(card.rows)}</span></div>` : ''}${card.schema ? `<p class="rule">決まり: 人数は${COUNT_RULE.min}〜${COUNT_RULE.max}の数字</p>` : ''}</div>`
  }
  return `<div class="card form${g}"><p class="card-title">予約の画面</p>${HEAD}${rowHtml(card.row, false, ' send')}${card.refused ? '<p class="refused"><span>入れられません</span><span>人数が数字ではありません</span></p>' : card.sent ? '<p class="sent">送りました</p>' : '<p class="pending">送る1件</p>'}</div>`
}

function draw() {
  room.dataset.layout = 'three'
  room.innerHTML = (['a', 'mid', 'b'] as Place[])
    .map((p) => {
      const s = spots[p]
      return `<div class="spot ${p}" role="group" aria-label="${s.label}"><p class="who">${s.label}</p><div class="slot">${s.card ? cardHtml(s.card, Boolean(s.glow)) : '<p class="empty">開いていません</p>'}</div><p class="status${s.tone ? ` tone-${s.tone}` : ''}">${s.status ?? ''}</p></div>`
    })
    .join('')
}

const cardOf = (p: Place) => room.querySelector<HTMLElement>(`.spot.${p} .card`)
const sendRow = (p: Place) => room.querySelector<HTMLElement>(`.spot.${p} .row.send`)

/** 動くもの(写し、または送る1件)を、置き場所まで運ぶ。動きを減らしているときは運ばず、すぐに結果の形にする。
 *  back のときは、DB の手前で断られて戻ってくる */
async function fly(from: HTMLElement | null, to: HTMLElement | null, alive: Alive, back = false) {
  if (calm || !from || !to) return sleep(calm ? 150 : 0, alive)
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const ghost = from.cloneNode(true) as HTMLElement
  ghost.classList.remove('glow')
  ghost.classList.add('flying')
  ghost.setAttribute('aria-hidden', 'true')
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` })
  document.body.append(ghost)
  const dx = b.left + b.width / 2 - (a.left + a.width / 2)
  const dy = b.top + b.height / 2 - (a.top + a.height / 2)
  const still = { transform: 'translate(0, 0)' }
  const frames = back ? [still, { transform: `translate(${dx * 0.6}px, ${dy * 0.6}px)`, offset: 0.5 }, still] : [still, { transform: `translate(${dx}px, ${dy}px)` }]
  const ms = back ? 800 : 650
  ghost.animate(frames, { duration: ms, easing: 'ease-in-out', fill: 'forwards' })
  const ok = await sleep(ms, alive)
  ghost.remove()
  return ok
}

/* ---- 操作 ---- */

interface Action { label: string; run: () => void; style?: string }
function setControls(...actions: Action[]) {
  panel.querySelectorAll('.ask').forEach((a) => a.remove())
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
/** ボタンだけでは何を選ぶか分からないときの短い問い(40字まで)を、ボタンのすぐ上に置く(W34) */
function act(ask: string, ...actions: Action[]) {
  setControls(...actions)
  const p = document.createElement('p')
  p.className = 'ask'
  p.textContent = ask
  controls.before(p)
}
/** 動いているあいだは、ボタンを押せなくする。並びは変えない(画面が跳ばないように) */
const hold = () => controls.querySelectorAll('button').forEach((b) => (b.disabled = true))

/** 結果や答えの理由。変わった表のすぐ下に、要点の1文(多くても2文)だけを出す(W34)。
 *  背の低い画面で下の操作の裏に隠れたときは、隠れた分だけ送る。上の文と表は、なるべく画面に残す */
function say(text: string) {
  closeTerms()
  voice.innerHTML = text
  if (text) revealAbove(voice, panel)
}

/** 結果のあとに、「なぜ、こうなったの？」を開けるようにする */
function showWhy(items: string[]) {
  $('ol', why).innerHTML = items.map((item) => `<li>${item}</li>`).join('')
  why.open = false
  why.hidden = false
}

interface Choice { label: string; right: boolean; reason: string; id?: string }
/** 問い。答えを押すたびに、その場面を始めの形に戻し、本当に起きることを動かして見せてから、○× と理由を出す */
function quiz(
  q: { ask: string; choices: Choice[]; reset: () => void; play: (c: Choice) => Promise<boolean>; why: string[]; done: () => void },
) {
  let misses = 0
  const show = () =>
    act(
      q.ask,
      ...q.choices.map((c) => ({ label: c.label, run: () => void pick(c) })),
      ...(misses ? [{ label: '答えを見る', style: 'quiet peek', run: () => void pick(q.choices.find((c) => c.right)!, true) }] : []),
    )
  const pick = async (c: Choice, shown = false) => {
    // 前の答えの ○× は、次の答えを押した瞬間に消す
    say('')
    why.hidden = true
    hold()
    q.reset()
    if (!(await q.play(c))) return
    say(`${shown ? '<b class="answer-tag">答え</b>' : verdict(c.right)}${shown ? `「${c.label}」。` : ''}${c.reason}`)
    if (c.right || shown) {
      showWhy(q.why)
      q.done()
      return
    }
    misses += 1
    show()
  }
  show()
}

const flow = createScenes([oneByOne, twoOpen, leftOpenQuiz, toDb, looseQuiz, schemaQuiz, boundary, closing], {
  onEnter: () => {
    closeTerms()
    document.querySelectorAll('.flying').forEach((g) => g.remove())
    voice.textContent = ''
    setControls()
    why.hidden = true
    more.hidden = true
    ending.hidden = true
    room.hidden = false
    scrollTo({ top: 0, behavior: 'auto' })
  },
})
const next = () => flow.next()

/* 1. 1人で使う日。開くと写しが来て、保存すると丸ごと置きかわる */
async function oneByOne(alive: Alive) {
  spots = {
    a: { label: 'Aさんの PC' },
    mid: { label: SHELF, card: { kind: 'sheet', title: '予約表', rows: BASE }, glow: true },
    b: { label: 'Bさんの PC' },
  }
  draw()
  setMission('one')
  const step = (label: string) => new Promise<void>((done) => setControls({ label, style: 'a', run: () => done() }))
  await step('ファイルを開く')
  if (!alive()) return
  hold()
  if (!(await fly(cardOf('mid'), room.querySelector('.spot.a .slot'), alive))) return
  spots.mid.glow = false
  spots.a = { label: 'Aさんの PC', card: { kind: 'sheet', title: '写し', rows: BASE }, status: '開いています', glow: true }
  draw()
  say(`開くと、ファイルの中身が Aさんの PC に読みこまれます。これが${term('copy', '写し')}です。`)
  await step('青木さんの予約を書く')
  if (!alive()) return
  spots.a.card = { kind: 'sheet', title: '写し', rows: [...BASE, A_ROW], fresh: [A_ROW.name] }
  draw()
  say('書いたのは Aさんの PC の写しです。置き場所のファイルはまだ前のままです。')
  await step('上書き保存する')
  if (!alive()) return
  hold()
  if (!(await fly(cardOf('a'), cardOf('mid'), alive))) return
  const saved = saveFile(BASE, [...BASE, A_ROW])
  spots.a = { label: 'Aさんの PC', card: { kind: 'sheet', title: '写し', rows: [...BASE, A_ROW] }, status: '保存しました', tone: 'a' }
  spots.mid = { label: SHELF, card: { kind: 'sheet', title: '予約表', rows: saved.next, by: 'a', fresh: [A_ROW.name] }, status: 'Aさんの写しで上書き', tone: 'a' }
  draw()
  say(`${term('save', '上書き保存')}すると、置き場所のファイルが写しで丸ごと置きかわります。1人で使うなら、これで困りません。`)
  setControls({ label: '2人で使う日へ', run: next })
}

/* 2. 2人で開いた日。後から保存した写しが丸ごと入り、先の1件が消える */
function twoOpen(alive: Alive) {
  let tries = 0
  const start = () => {
    const order: Who[] = []
    let shelf = BASE
    let lost: Row[] = []
    why.hidden = true
    spots = {
      a: { label: 'Aさんの PC', card: { kind: 'sheet', title: '写し', rows: [...BASE, A_ROW] }, status: '開いて書きました', glow: true },
      mid: { label: SHELF, card: { kind: 'sheet', title: '予約表', rows: BASE } },
      b: { label: 'Bさんの PC', card: { kind: 'sheet', title: '写し', rows: [...BASE, B_ROW] }, status: '開いて書きました', glow: true },
    }
    draw()
    setMission('two')
    say('')
    const ask = tries ? '今度は、さっきと逆の順に保存してください。' : '2人とも上書き保存します。好きな順に押してください。'
    const buttons = () =>
      act(ask, ...(['a', 'b'] as Who[]).filter((w) => !order.includes(w)).map((w) => ({ label: `${NAME[w]}が保存`, style: w, run: () => void save(w) })))
    const save = async (who: Who) => {
      hold()
      if (!(await fly(cardOf(who), cardOf('mid'), alive))) return
      const copy = (spots[who].card as SheetCard).rows
      const result = saveFile(shelf, copy)
      order.push(who)
      shelf = result.next
      lost = [...lost.filter((r) => !shelf.some((s) => s.name === r.name)), ...result.lost]
      spots[who] = { ...spots[who], status: '保存しました', tone: who, glow: false }
      spots.mid = { label: SHELF, card: { kind: 'sheet', title: '予約表', rows: shelf, lost, by: who, fresh: copy.filter((r) => r.by).map((r) => r.name) }, status: `${NAME[who]}の写しで上書き`, tone: who }
      draw()
      if (order.length < 2) return buttons()
      tries += 1
      const [first, last] = order
      const gone = first === 'a' ? A_ROW.name : B_ROW.name
      say(tries > 1
        ? `今度は${gone}さんの予約が消えました。順番を変えても、消えるのは先に保存した人の1件です。`
        : `2人とも「保存しました」と出たのに、置き場所の表から${gone}さんの予約が消えました。`)
      showWhy([
        '2人とも同じ2件の表を開いたので、それぞれの PC に写しが1つずつできました。',
        `${NAME.a}の写しには${A_ROW.name}さんの予約が、${NAME.b}の写しには${B_ROW.name}さんの予約が足されています。相手の1件は、自分の写しに入っていません。`,
        `上書き保存は、写しでファイルを丸ごと置きかえます。後から保存した${NAME[last]}の写しには、${NAME[first]}が書いた1件がありません。`,
        'どちらの画面にもエラーは出ません。消えたことに気づくのは、予約したはずのお客さんが来た日です。',
      ])
      setControls({ label: '逆の順で試す', style: 'quiet', run: start }, { label: 'ファイルを開いたままだったら？', run: next })
    }
    buttons()
  }
  start()
}

/* 3. 開いたまま。「同時に」は、開いてから保存するまでが重なること */
function leftOpenQuiz(alive: Alive) {
  const { before, next: after, lost } = leftOpen()
  const reset = () => {
    spots = {
      a: { label: 'Aさんの PC', status: '10時に保存しました', tone: 'a' },
      mid: { label: SHELF, card: { kind: 'sheet', title: '予約表', rows: before, by: 'a' }, status: 'Aさんの写しで上書き', tone: 'a' },
      b: { label: 'Bさんの PC', card: { kind: 'sheet', title: '写し', rows: [...BASE, B_ROW], fresh: [] }, status: '朝9時から開いたまま', glow: true },
    }
    draw()
  }
  reset()
  setMission('leftOpen')
  const answers = leftOpenAnswers()
  quiz({
    ask: 'Bさんが昼に1件書いて上書き保存すると、置き場所の表はどうなるでしょうか？',
    choices: [
      { label: '5件とも残る', right: answers.all, reason: 'Bさんの写しは朝9時のままで、Aさんの2件は入っていません。' },
      { label: 'Aさんの2件が消える', right: answers.aLost, reason: '朝9時の写しで丸ごと置きかわったので、その間に保存されたAさんの2件が消えました。' },
      { label: 'Bさんの1件が入らない', right: answers.bMissing, reason: '後から保存したBさんの写しが、そのまま入ります。消えたのは、先に保存されたAさんの2件です。' },
    ],
    reset,
    play: async () => {
      if (!(await fly(cardOf('b'), cardOf('mid'), alive))) return false
      spots.b = { ...spots.b, status: '昼に保存しました', tone: 'b', glow: false }
      spots.mid = { label: SHELF, card: { kind: 'sheet', title: '予約表', rows: after, lost, by: 'b', fresh: [B_ROW.name] }, status: 'Bさんの写しで上書き', tone: 'b' }
      draw()
      return true
    },
    why: [
      'Bさんの写しは、朝9時に開いたときの2件のままでした。',
      'Aさんの2件は10時に置き場所に入りましたが、Bさんの写しには届きません。',
      '昼の上書き保存で、置き場所は「朝9時の写しに、Bさんの1件を足したもの」に置きかわりました。',
      '「同時に」は、同じ秒のことではありません。開いてから保存するまでの間が、ほかの人と重なることです。開いたまま席を離れても重なります。',
    ],
    done: () => setControls({ label: 'DB にすると？', run: next }),
  })
}

/* 4. DB は、表を丸ごと受け取らず、届いた1件だけを足す。大勢でも消えない */
function toDb(alive: Alive) {
  const order: Who[] = []
  let table = BASE
  spots = {
    a: { label: 'Aさんの PC', card: { kind: 'form', row: A_ROW }, glow: true },
    mid: { label: DB_PLACE, card: { kind: 'db', rows: BASE } },
    b: { label: 'Bさんの PC', card: { kind: 'form', row: B_ROW }, glow: true },
  }
  draw()
  setMission('toDb')
  const buttons = () =>
    act(
      '2人とも1件ずつ送ります。好きな順に押してください。',
      ...(['a', 'b'] as Who[]).filter((w) => !order.includes(w)).map((w) => ({ label: `${NAME[w]}が送る`, style: w, run: () => void send(w) })),
    )
  const send = async (who: Who) => {
    hold()
    if (!(await fly(sendRow(who), cardOf('mid'), alive))) return
    order.push(who)
    table = twoInserts(order)
    const row = who === 'a' ? A_ROW : B_ROW
    spots[who] = { ...spots[who], card: { kind: 'form', row, sent: true }, glow: false }
    spots.mid = { label: DB_PLACE, card: { kind: 'db', rows: table, fresh: [row.name] }, status: `${NAME[who]}の1件を足しました`, tone: who }
    draw()
    if (order.length < 2) return buttons()
    say('どちらの1件も残りました。DB は表を丸ごと置きかえず、届いた1件だけを足すからです。')
    setControls({ label: '20人が同時に予約したら？', run: () => void rush() })
  }
  const rush = async () => {
    hold()
    say(`お客さん${CROWD.length}人のスマホから、同時に予約が届きます。`)
    let now = table
    for (const row of CROWD) {
      if (!calm && !(await sleep(60, alive))) return
      now = insert(now, row, true).table
      spots.mid = { label: DB_PLACE, card: { kind: 'db', rows: now, fresh: [row.name] }, status: 'スマホから1件ずつ', tone: '' }
      if (!calm) draw()
    }
    if (calm && !(await sleep(150, alive))) return
    now = crowd(table)
    spots.mid = { label: DB_PLACE, card: { kind: 'db', rows: now, fresh: CROWD.slice(-3).map((r) => r.name) }, status: `${CROWD.length}件とも足しました`, tone: 'ok' }
    draw()
    say(`${now.length}件になりました。大勢が同時に書いても、DB は1件ずつ受け取って足すので消えません。`)
    setControls({ label: '書き方をまちがえたら？', run: next })
  }
  buttons()
}

/* 5. 形のちがう値。表計算のマスには何でも入り、合計は黙ってずれる */
function looseQuiz(alive: Alive) {
  const total = looseTotal()
  const reset = () => {
    room.dataset.layout = 'wide'
    room.innerHTML = `<div class="spot wide" role="group" aria-label="Bさんの PC"><p class="who">Bさんの PC(予約表を書いているところ)</p>
      <div class="card sheet glow"><p class="card-title">予約表<b>3件</b></p>${HEAD}${BASE.map((r) => rowHtml(r)).join('')}
      <div class="row by-b editing"><span class="name">${B_LOOSE.name}</span><span class="num">${B_LOOSE.count}<i class="caret" aria-hidden="true"></i></span></div>
      <div class="row total"><span>人数の合計</span><span class="num" id="total">${sum(BASE)}</span></div></div>
      <p class="status" id="supply">材料は合計の人数分を用意します</p></div>`
  }
  reset()
  setMission('loose')
  quiz({
    ask: '書いたマスを確定すると、合計はどうなるでしょうか？',
    choices: [
      { label: `${sum([...BASE, B_ROW])} になる`, right: false, reason: '合計の式は、文字の入ったマスを飛ばして足します。「3名くらい」は数に入りません。' },
      { label: `${total} のまま`, right: true, reason: '「3名くらい」は文字なので、黙って合計から外れます。材料が3人分足りません。' },
      { label: 'エラーが出る', right: false, reason: 'エラーは出ません。合計の式は文字のマスを黙って飛ばすので、だれも気づきません。' },
    ],
    reset,
    play: async () => {
      if (!(await sleep(calm ? 100 : 400, alive))) return false
      const row = room.querySelector('.row.editing')
      row?.classList.replace('editing', 'uncounted')
      room.querySelector('.caret')?.remove()
      room.querySelector('.card')?.classList.remove('glow')
      const cell = $('#total', room)
      cell.textContent = String(total)
      cell.classList.add('checked')
      if (uncounted([...BASE, B_LOOSE]).length) row?.insertAdjacentHTML('beforeend', '<span class="flag">合計に入っていません</span>')
      const supply = $('#supply', room)
      supply.textContent = `材料は${total}人分(本当は${total + 3}人)`
      supply.className = 'status tone-bad'
      return true
    },
    why: [
      '表計算のマスには、数字でも文字でも何でも入ります。',
      `合計の式が足すのは、数字のマスだけです。「3名くらい」は文字なので飛ばされ、合計は${total}のまま、エラーも出ません。`,
      'ずれに気づくのは、当日になって材料が足りなくなったときです。',
    ],
    done: () => setControls({ label: 'DB に送ったら？', run: next }),
  })
}

/* 6. DB の決まり(スキーマ)。合わない1件は、書きこむ前に断られ、送った人がその場で気づく */
function schemaQuiz(alive: Alive) {
  const reset = () => {
    spots = {
      a: { label: 'Aさんの PC' },
      mid: { label: DB_PLACE, card: { kind: 'db', rows: BASE, schema: true, total: true } },
      b: { label: 'Bさんの PC', card: { kind: 'form', row: B_LOOSE }, glow: true },
    }
    draw()
  }
  reset()
  setMission('schema')
  const refused = !insert(BASE, B_LOOSE, true).ok
  quiz({
    ask: 'DB はこの1件をどうするでしょうか？',
    choices: [
      { label: 'そのまま入れる', right: !refused, reason: '人数の列には数字だけを入れる、と決めてあります。決まりに合わない1件は入れません。' },
      { label: '断る', right: refused, reason: '決まりに合わない1件は、書きこむ前に断られます。Bさんはその場で気づけます。' },
      { label: '3 に直して入れる', right: false, reason: 'この DB は勝手に直しません。断って送った人に知らせるので、直すのはBさんです。' },
    ],
    reset,
    play: async () => {
      if (!(await fly(sendRow('b'), cardOf('mid'), alive, true))) return false
      spots.b = { ...spots.b, card: { kind: 'form', row: B_LOOSE, refused: true }, glow: false, status: 'DB からのエラー', tone: 'bad' }
      spots.mid = { ...spots.mid, status: 'エラーを返しました', tone: 'bad' }
      draw()
      return true
    },
    why: [
      'DB の表を作るときに「人数は 1〜20 の数字」と決めておきました。これがスキーマです。',
      '「3名くらい」は数字ではないので、DB は表に書きこまず、送った画面にエラーを返しました。',
      '表計算では、まちがいが黙って入り、合計がずれてから気づきました。DB では、書いたその場で気づけます。',
    ],
    done: () => setControls({ label: '3 に直して送る', style: 'b', run: () => void fix() }),
  })
  const fix = async () => {
    hold()
    say('')
    why.hidden = true
    spots.b = { label: 'Bさんの PC', card: { kind: 'form', row: B_ROW }, glow: true }
    draw()
    if (!(await fly(sendRow('b'), cardOf('mid'), alive))) return
    const { table } = insert(BASE, B_ROW, true)
    spots.b = { label: 'Bさんの PC', card: { kind: 'form', row: B_ROW, sent: true } }
    spots.mid = { label: DB_PLACE, card: { kind: 'db', rows: table, schema: true, total: true, fresh: [B_ROW.name] }, status: 'Bさんの1件を足しました', tone: 'b' }
    draw()
    say(`直した1件は決まりに合うので入りました。合計は${sum(table)}人です。`)
    setControls({ label: '表計算か DB か、見分ける', run: next })
  }
}

/* 7. 境目。表計算で十分なのは、どんなときか */
function boundary(alive: Alive) {
  const TEXT: Record<Room['id'], [string, string]> = {
    one: ['ア', '先生が1人で書きます。予約は月に20件ほどです。'],
    two: ['イ', '受付の2人が、電話を受けながらそれぞれ開いて書きます。'],
    order: ['ウ', '受付は1人です。人数の合計を見て材料を注文します。'],
  }
  const reset = () => {
    room.dataset.layout = 'rooms'
    room.innerHTML = ROOMS.map((r) => `<div class="case" id="case-${r.id}" role="group" aria-label="教室${TEXT[r.id][0]}"><p class="case-name">${TEXT[r.id][0]}</p><p class="case-text">${TEXT[r.id][1]}</p><div class="case-show"></div></div>`).join('')
  }
  reset()
  setMission('boundary')
  /** 選んだ教室で、ファイルのまま使うと何が起きるかを見せる */
  const act = async (id: Room['id']) => {
    const box = $(`#case-${id} .case-show`, room)
    $(`#case-${id}`, room).classList.add('picked')
    // 1行ずつ出す。最後の行は、その教室で起きる結果
    const steps: string[][] =
      id === 'one'
        ? [[rowHtml({ name: '森', count: '2' })], [rowHtml({ name: '森', count: '2' }), rowHtml({ name: '林', count: '4' })]]
        : id === 'two'
          ? [[rowHtml(A_ROW)], [rowHtml(A_ROW), rowHtml(B_ROW)], [lostHtml(A_ROW), rowHtml(B_ROW)]]
          : [[rowHtml(B_LOOSE)], [rowHtml(B_LOOSE), `<div class="row total"><span>合計</span><span class="num">${looseTotal()}</span></div>`]]
    const result: Record<Room['id'], string> = {
      one: '<p class="verdict-line tone-ok">困りません</p>',
      two: '<p class="verdict-line tone-bad">1件消えました</p>',
      order: '<p class="verdict-line tone-bad">材料が足りません</p>',
    }
    if (calm) {
      if (!(await sleep(150, alive))) return false
    } else {
      for (const [i, rows] of steps.entries()) {
        if (!(await sleep(i ? 380 : 150, alive))) return false
        box.innerHTML = `<div class="case-rows">${rows.join('')}</div>`
      }
      if (!(await sleep(300, alive))) return false
    }
    box.innerHTML = `<div class="case-rows">${steps.at(-1)!.join('')}</div>${result[id]}`
    // 下の操作欄に隠れないように、選んだ教室だけを見える所まで動かす
    $(`#case-${id}`, room).scrollIntoView({ block: 'nearest' })
    return true
  }
  const short: Record<Room['id'], string> = { one: '先生1人', two: '受付2人', order: '材料の注文' }
  const reasons: Record<Room['id'], string> = {
    one: '書くのは1人だけなので、開いてから保存するまでがだれとも重なりません。表計算で十分です。',
    two: '2人の「開いてから保存するまで」が重なると、1件が消えます。DB か、同時に書ける表計算サービスにします。',
    order: '書くのが1人でも、形のちがう人数が入ると、合計が黙ってずれます。入れてよい形を決めておきます。',
  }
  quiz({
    ask: 'ファイルのままで困らないのは、どの教室でしょうか？',
    choices: ROOMS.map((r) => ({ id: r.id, label: `${TEXT[r.id][0]} ${short[r.id]}`, right: !troubled(r), reason: reasons[r.id] })),
    reset,
    play: (c) => act(c.id as Room['id']),
    why: [
      `イは、同時に書く人が2人います。開いてから保存するまでが重なると1件が消えるので、${term('coedit', '同時に書ける表計算サービス')}か DB を考えます。`,
      'ウは、書く人が1人でも、形がずれると困る使い方です。入れてよい形を決められる DB が向いています。',
      'アはどちらでもありません。小さな表を1人で使うなら、表計算で十分です。',
    ],
    done: () => setControls({ label: 'まとめ', run: next }),
  })
}

/* 8. 持ち帰るのは、質問2つ */
function closing() {
  room.hidden = true
  ending.hidden = false
  more.hidden = false
  more.open = false
  setMission('closing')
  ending.innerHTML = `<q>「何人が同時に書きますか？」</q><q>「形のちがう値が入ったら困りますか？」</q>
    <p>1人で書く小さな表なら、表計算で十分です。同時に書く人がいるか、形がずれると困るか。どちらかが「はい」なら、DB を考えます。</p>`
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

flow.go(0)
