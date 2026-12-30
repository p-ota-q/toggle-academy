import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import {
  ABSOLUTE_ZERO,
  ANSWERS,
  COLUMNS,
  EVEN,
  KINDS,
  LEVELS,
  PLAYERS,
  QUIZ,
  STRETCHED,
  columnMean,
  holds,
  mean,
  meanOn,
  one,
  teamStats,
  two,
  type Kind,
  type Player,
} from './sim.ts'

const mission = $('#mission')
const stage = $('#stage')
const voice = $('#voice')
const controls = $('#controls')
const ending = $('#ending')
const panel = $('.panel')

/* ---- 待ち時間 ----
 * 動きを減らしているときは、形や位置が動かず、色と文字が変わるだけになる。待ち時間も短くする(W31)。
 * 待つのは sleep なので、「動きの速さ」も効く(W40) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 150) : ms, alive)

addTerms({
  sheet: {
    title: '表計算',
    body: '<p>Excel や Google スプレッドシートのように、表に入れた数字を計算するソフトです。AVERAGE は、選んだ列の平均を出す関数です。</p>',
  },
  mean: {
    title: '平均',
    body: '<p>全部の値を足して、値の数で割った数です。</p>',
  },
  shakudo: {
    title: '尺度',
    body: '<p>もともとは、長さを測るものさしのことです。数字の話では、その数字が何を表しているかの種類を言います。名義尺度(名札)、順序尺度(順番)、間隔尺度(差)、比例尺度(量)の4つに分けるのがよく使われる分け方です。</p><p>種類によって、意味のある計算が違います。</p>',
  },
  nominal: {
    title: '名義尺度',
    body: '<p>見分けるために付けた番号です。背番号、郵便番号、会員番号など。名札と同じで、同じか違うかだけが意味を持ちます。</p><p>数字で書いてあっても、大きさや順番は表していません。</p>',
  },
  ordinal: {
    title: '順序尺度',
    body: '<p>順番だけを表す数字です。順位や、満足度の1〜5など。どちらが上かは言えますが、間がどれだけ空いているかは分かりません。</p>',
  },
  interval: {
    title: '間隔尺度',
    body: '<p>目盛りの間が同じ広さで、0の場所を人が決めた数字です。セ氏の温度や西暦の年など。差と平均には意味がありますが、何倍とは言えません。</p>',
  },
  ratio: {
    title: '比例尺度',
    body: '<p>目盛りの間が同じ広さで、0が「何もない」を表す数字です。重さ、長さ、時間、金額など。平均も、何倍かも言えます。比率尺度とも呼びます。</p>',
  },
  absolute: {
    title: '絶対零度',
    body: '<p>温度がそれより下がらない点で、セ氏では −273.15 度です。物の中の粒の動きが、いちばん小さくなる温度です。</p><p>ここを0とする温度の単位を、ケルビン(K)と呼びます。</p>',
  },
  likert: {
    title: '満足度の1〜5',
    body: '<p>「1 とても不満、2 不満、3 ふつう、4 満足、5 とても満足」から1つ選んでもらう聞き方です。数字は、選んだ段の順番を表しています。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が動かない(W37) */
const MISSION = {
  table: `5人の選手の記録を、${term('sheet', '表計算')}の表にしました。全部の列の${term('mean', '平均')}を出してみます。`,
  numbers: '来季は、5人の背番号を付け替えます。選手は同じ5人です。背番号の平均は、どうなるでしょうか？',
  race: '50m走の順位を、組ごとに平均しました。速かったのは、どちらの組でしょうか？',
  temp: '昨日の最高気温は10度、今日は20度でした。今日は昨日の2倍暖かい、と言えるでしょうか？',
  weight: '米の袋が2つあります。20kgの袋は、10kgの袋の2倍の重さ、と言えるでしょうか？',
  likert: `2つの画面の案を5人ずつに見せて、${term('likert', '満足度を1〜5')}で答えてもらいました。案Bのほうが良い、と言い切れますか？`,
  quiz: [
    `数字の種類を${term('shakudo', '尺度')}と呼びます。「郵便番号」の列は、どの尺度でしょうか？`,
    '「生まれた年」の列は、どの尺度でしょうか？',
    '「人気ランキング」の列は、どの尺度でしょうか？',
    '「注文の金額」の列は、どの尺度でしょうか？',
  ],
  ending: '数字の平均を見たら、こう聞いてみましょう。',
}
steadyText(mission, [MISSION.table, MISSION.numbers, MISSION.race, MISSION.temp, MISSION.weight, MISSION.likert, ...MISSION.quiz, MISSION.ending])

/* ---------- 操作の欄 ---------- */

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
/** 答えを選び直すあいだも、答えのボタンは消さずに押せなくする */
const freeze = () => controls.querySelectorAll('button').forEach((b) => (b.disabled = true))
/** 答えの理由や結果を、変わった絵のすぐ下に要点だけ出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- 予想してから、本当に動かして確かめる ---------- */

interface Option {
  label: string
  right: boolean
  /** 動かしたあとに出す理由 */
  why: string
}
interface Predict {
  options: Option[]
  next: string
  /** 動かして見せる。答えによって動きが変わらないときは、どれを選んでも同じ動き */
  run(o: Option, alive: Alive): Promise<boolean>
}
function predict(setup: Predict, alive: Alive) {
  const go = { label: setup.next, run: () => flow.next() }
  const again = () => flow.go(flow.index)
  const choose = async (o: Option) => {
    freeze()
    say('')
    if (!(await setup.run(o, alive))) return
    say(`${verdict(o.right)}${o.why}`)
    // 外したときは、同じ場面で選び直せる。動きで答えは見えているので、先へも進める
    if (o.right) setControls(go)
    else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: again }, go)
    revealAbove(voice, panel)
  }
  setControls(...setup.options.map((o) => ({ label: o.label, run: () => void choose(o) })))
}

/* ---------- 1. 表計算は、どの列にも平均を出す ---------- */

const cell = (v: number | string) => `<td>${v}</td>`

function buildSheet() {
  stage.className = 'stage sheet'
  stage.innerHTML =
    '<div class="fx" role="group" aria-label="数式"><span class="fx-mark" aria-hidden="true">fx</span><code id="formula"></code></div>' +
    '<table class="grid">' +
    '<colgroup><col class="g-who"><col span="3"></colgroup>' +
    `<thead><tr><th scope="col">選手</th>${COLUMNS.map((c) => `<th scope="col" data-col="${c.key}">${c.title}</th>`).join('')}</tr></thead>` +
    '<tbody>' +
    PLAYERS.map((p) => `<tr><th scope="row">${p.id}</th>${COLUMNS.map((c) => cell(p[c.key])).join('')}</tr>`).join('') +
    '</tbody>' +
    `<tfoot><tr><th scope="row">平均</th>${COLUMNS.map((c) => `<td data-avg="${c.key}"></td>`).join('')}</tr></tfoot>` +
    '</table>'
}

function sceneTable(alive: Alive) {
  buildSheet()
  mission.innerHTML = MISSION.table
  setControls({
    label: '全部の列の平均を出す',
    run: async () => {
      freeze()
      const formula = $('#formula', stage)
      const grid = $('.grid', stage)
      for (const [k, c] of COLUMNS.entries()) {
        // 計算している列を光らせる。列の何番目かは、選手の列のあとなので k + 2
        grid.querySelectorAll<HTMLElement>(`tr > :nth-child(${k + 2})`).forEach((e) => e.classList.add('is-reading'))
        formula.textContent = `=AVERAGE(選手[${c.title}])`
        if (!(await pause(650, alive))) return
        $(`[data-avg="${c.key}"]`, grid).textContent = one(columnMean(c.key))
        $(`[data-avg="${c.key}"]`, grid).classList.add('is-done')
        if (!(await pause(350, alive))) return
        grid.querySelectorAll<HTMLElement>('.is-reading').forEach((e) => e.classList.remove('is-reading'))
      }
      formula.textContent = ''
      say('どの列も、エラーにならずに平均が出ました。表計算は、その数字が何を表しているかを見ていません。')
      setControls({ label: '背番号の平均を見る', run: () => flow.next() })
    },
  })
}

/* ---------- 2. 背番号を付け替えると、同じ5人なのに平均が変わる ---------- */

function buildTeam() {
  stage.className = 'stage team'
  stage.innerHTML =
    '<p class="season" id="season">今季の背番号</p>' +
    '<ul class="players">' +
    PLAYERS.map(
      (p) =>
        `<li class="player" data-id="${p.id}"><i class="head" aria-hidden="true"></i>` +
        `<span class="shirt"><b class="no">${p.number}</b></span><span class="who">選手${p.id}</span></li>`,
    ).join('') +
    '</ul>' +
    `<p class="team-avg">背番号の平均 <b class="old" id="avg-old">${one(mean(PLAYERS.map((p) => p.number)))}</b><b class="new" id="avg-new" hidden></b></p>`
}

function sceneNumbers(alive: Alive) {
  buildTeam()
  mission.innerHTML = MISSION.numbers
  const after = one(mean(PLAYERS.map((p) => p.next)))
  predict(
    {
      options: [
        { label: '6.2のまま', right: false, why: `選手は同じでも、平均は${after}に変わりました。背番号の平均は、チームではなく番号の付け方を表しています。` },
        { label: '変わる', right: true, why: `選手は同じなのに、平均は${after}になりました。背番号は選手を見分ける名札(${term('nominal')})なので、平均してもチームのことは分かりません。` },
      ],
      next: '順位の平均を見る',
      run: async (_o, alive) => {
        $('#season', stage).textContent = '来季の背番号'
        for (const p of PLAYERS) {
          const no = $(`[data-id="${p.id}"] .no`, stage)
          no.textContent = String(p.next)
          no.closest('.player')?.classList.add('is-changed')
          if (!calm) no.animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' })
          if (!(await pause(260, alive))) return false
        }
        if (!(await pause(250, alive))) return false
        $('#avg-old', stage).classList.add('is-gone')
        const now = $('#avg-new', stage)
        now.hidden = false
        now.textContent = after
        return pause(300, alive)
      },
    },
    alive,
  )
}

/* ---------- 3. 順位は順番だけ。間の広さは持っていない ---------- */

const X0 = 62
const X1 = 300
const rankX = (r: number) => X0 + ((r - 1) / 4) * (X1 - X0)
const T0 = 6.3
const T1 = 8.3
const timeX = (t: number) => X0 + ((t - T0) / (T1 - T0)) * (X1 - X0)
const RANK_Y = 36
/** 時間の点は、近くに並ぶので、上下2段に分けて重ならないようにする */
const timeY = (p: Player) => (p.rank % 2 === 0 ? 150 : 128)

function buildRace() {
  stage.className = 'stage race'
  const red = teamStats('red')
  const blue = teamStats('blue')
  const dot = (p: Player, x: number, y: number, cls: string) =>
    `<g class="dot ${p.team} ${cls}" data-id="${p.id}" transform="translate(${x} ${y})"><circle r="10"/><text y="4">${p.id}</text></g>`
  stage.innerHTML =
    `<svg viewBox="0 0 320 210" role="img" aria-label="5人の50m走の順位と時間">` +
    // 順位のものさし
    `<text class="axis-name" x="4" y="${RANK_Y + 4}">順位</text>` +
    `<line class="axis" x1="${X0 - 12}" x2="${X1 + 12}" y1="${RANK_Y}" y2="${RANK_Y}"/>` +
    [1, 2, 3, 4, 5].map((r) => `<text class="tick" x="${rankX(r)}" y="${RANK_Y - 16}">${r}位</text>`).join('') +
    // 時間のものさし(答えたあとに出す)
    '<g class="times" id="times">' +
    PLAYERS.map((p) => `<line class="link pending ${p.team}" data-link="${p.id}" x1="${rankX(p.rank)}" y1="${RANK_Y + 10}" x2="${timeX(p.time)}" y2="${timeY(p) - 10}"/>`).join('') +
    `<text class="axis-name" x="4" y="144">時間</text>` +
    `<line class="axis" x1="${X0 - 12}" x2="${X1 + 12}" y1="166" y2="166"/>` +
    [6.5, 7, 7.5, 8].map((t) => `<line class="tick-line" x1="${timeX(t)}" x2="${timeX(t)}" y1="162" y2="170"/><text class="tick" x="${timeX(t)}" y="182">${t.toFixed(1)}秒</text>`).join('') +
    PLAYERS.map((p) => dot(p, timeX(p.time), timeY(p), 'at-time pending')).join('') +
    `<g class="mean pending red" id="time-red" transform="translate(${timeX(red.time)} 188)"><path d="M0 0 l-5 8 h10z"/><text x="-4" y="19" text-anchor="end">赤組 ${two(red.time)}秒</text></g>` +
    `<g class="mean pending blue" id="time-blue" transform="translate(${timeX(blue.time)} 188)"><path d="M0 0 l-5 8 h10z"/><text x="4" y="19" text-anchor="start">青組 ${two(blue.time)}秒</text></g>` +
    '</g>' +
    // 順位の点と、組ごとの順位の平均
    PLAYERS.map((p) => dot(p, rankX(p.rank), RANK_Y, '')).join('') +
    `<g class="mean red" transform="translate(${rankX(red.rank)} ${RANK_Y + 12})"><path d="M0 0 l-5 8 h10z"/><text x="2" y="22" text-anchor="start">赤組 ${one(red.rank)}</text></g>` +
    `<g class="mean blue" transform="translate(${rankX(blue.rank)} ${RANK_Y + 12})"><path d="M0 0 l-5 8 h10z"/><text x="-2" y="22" text-anchor="end">青組 ${one(blue.rank)}</text></g>` +
    '</svg>'
}

function sceneRace(alive: Alive) {
  buildRace()
  mission.innerHTML = MISSION.race
  const gap = one(teamStats('blue').time - teamStats('red').time)
  predict(
    {
      options: [
        { label: '青組', right: false, why: `時間の平均で比べると、赤組のほうが${gap}秒速かったです。1位の選手Cが飛び抜けて速いことは、順位の平均には出てきません。` },
        { label: '順位だけでは決められない', right: true, why: `時間の平均で比べると、赤組のほうが${gap}秒速かったです。順位は順番(${term('ordinal')})だけを表し、間がどれだけ空いたかは持っていません。` },
      ],
      next: '気温を比べる',
      run: async (_o, alive) => {
        const times = $('#times', stage)
        times.classList.add('is-shown')
        if (!(await pause(400, alive))) return false
        // ゴールした順に、時間の目盛りに置いていく。待つ長さは、本当の時間の差に合わせる(1秒を0.8秒で見せる)
        const order = [...PLAYERS].sort((a, b) => a.time - b.time)
        let last = order[0].time
        for (const p of order) {
          if (!(await pause((p.time - last) * 800, alive))) return false
          last = p.time
          stage.querySelector(`.at-time[data-id="${p.id}"]`)?.classList.add('is-in')
          stage.querySelector(`[data-link="${p.id}"]`)?.classList.add('is-in')
        }
        if (!(await pause(450, alive))) return false
        $('#time-red', stage).classList.add('is-in')
        $('#time-blue', stage).classList.add('is-in')
        return pause(300, alive)
      },
    },
    alive,
  )
}

/* ---------- 4. 温度の0度は、何もない点ではない ---------- */

/** 温度の目盛りの上のはし */
const TOP = 30
/** 下のはしが lo 度のとき、t 度の高さ(%) */
const level = (t: number, lo: number) => `${(((t - lo) / (TOP - lo)) * 100).toFixed(2)}%`

function buildThermo() {
  stage.className = 'stage thermo'
  stage.innerHTML =
    '<div class="plot" id="plot">' +
    '<i class="zero" id="zero"><span class="zero-label">0度</span></i>' +
    '<i class="abs" id="abs"><span>−273度</span></i>' +
    '<div class="tube" data-day="yesterday"><i class="fill"></i><b class="t-val">10度</b></div>' +
    '<div class="tube" data-day="today"><i class="fill"></i><b class="t-val">20度</b></div>' +
    '<i class="gap" aria-hidden="true"><span>差 10度</span></i>' +
    '</div>' +
    '<div class="days"><span>昨日</span><span>今日</span></div>'
  setThermo(0)
}
/** 目盛りの下のはしを lo 度にして描く */
function setThermo(lo: number) {
  const plot = $('#plot', stage)
  plot.style.setProperty('--z', level(0, lo))
  plot.style.setProperty('--h10', level(10, lo))
  plot.style.setProperty('--h20', level(20, lo))
}

function sceneTemp(alive: Alive) {
  buildThermo()
  mission.innerHTML = MISSION.temp
  const why = `本当の0の${term('absolute')}から測ると、20度は10度の約1.04倍です。`
  predict(
    {
      options: [
        { label: '言える', right: false, why: `0度は水が凍る温度で、温度がない点ではありません。${why}` },
        { label: '言えない', right: true, why: `0度は水が凍る温度で、温度がない点ではありません。${why}` },
      ],
      next: '重さなら？',
      run: async (_o, alive) => {
        // 目盛りの下のはしを、絶対零度まで下げる。棒は下に伸び、0度の線は上へ上がる
        $('#plot', stage).classList.add('is-deep')
        setThermo(ABSOLUTE_ZERO)
        return pause(1500, alive)
      },
    },
    alive,
  )
}

/* ---------- 5. 重さの0kgは、何もない状態 ---------- */

function buildScale() {
  stage.className = 'stage balance'
  const bag = (x: number, y: number, w: number, h: number, kg: number, cls = '') =>
    `<g class="bag ${cls}" transform="translate(${x} ${y})"><rect width="${w}" height="${h}" rx="7"/><text x="${w / 2}" y="${h / 2 + 5}">${kg}kg</text></g>`
  stage.innerHTML =
    '<svg viewBox="0 0 320 200" role="img" aria-label="てんびん。左に20kgの袋、右に10kgの袋">' +
    '<path class="post" d="M160 64 L146 182 H174 Z"/><rect class="base" x="110" y="182" width="100" height="10" rx="4"/>' +
    '<g class="beam" id="beam"><rect x="56" y="58" width="208" height="8" rx="4"/><circle cx="160" cy="62" r="6"/></g>' +
    // 左の皿: 20kg
    '<g class="pan" id="pan-left"><path class="string" d="M60 62 L28 118 M60 62 L92 118"/><rect class="plate" x="20" y="118" width="80" height="6" rx="3"/>' +
    bag(34, 70, 52, 48, 20) +
    '</g>' +
    // 右の皿: 10kg。もう1つの10kgは、答えたあとに載る
    '<g class="pan" id="pan-right"><path class="string" d="M260 62 L228 118 M260 62 L292 118"/><rect class="plate" x="220" y="118" width="80" height="6" rx="3"/>' +
    bag(224, 86, 34, 32, 10) +
    bag(262, 86, 34, 32, 10, 'extra') +
    '</g>' +
    '</svg>'
}

function sceneWeight(alive: Alive) {
  buildScale()
  mission.innerHTML = MISSION.weight
  const why = `重さの0kgは、何もない状態です。だから、何倍と言えます(${term('ratio')})。`
  predict(
    {
      options: [
        { label: '言える', right: true, why: `10kgの袋2つで、20kgと釣り合いました。${why}` },
        { label: '言えない', right: false, why: `10kgの袋2つで、20kgと釣り合いました。${why}` },
      ],
      next: '満足度の平均を見る',
      run: async (_o, alive) => {
        stage.querySelector('.extra')?.classList.add('is-on')
        if (!(await pause(500, alive))) return false
        $('#beam', stage).classList.add('is-level')
        $('#pan-left', stage).classList.add('is-level')
        $('#pan-right', stage).classList.add('is-level')
        return pause(900, alive)
      },
    },
    alive,
  )
}

/* ---------- 6. 満足度の1〜5は、順番。間の広さはだれも測っていない ---------- */

const SX = (v: number) => 40 + ((v - 0.5) / 5) * 270
const ROWS = { A: 84, B: 172 }

function buildLikert() {
  stage.className = 'stage likert'
  const row = (name: 'A' | 'B') => {
    const y = ROWS[name]
    const count = [0, 0, 0, 0, 0]
    return (
      `<text class="row-name" x="2" y="${y + 4}">案${name}</text>` +
      `<line class="axis" x1="${SX(0.5)}" x2="${SX(5.5)}" y1="${y}" y2="${y}"/>` +
      EVEN.map((_, i) => `<g class="mark" data-row="${name}" data-level="${i}" style="transform: translate(${SX(EVEN[i])}px, ${y}px)"><line y1="-4" y2="4"/><text y="16">${i + 1}</text></g>`).join('') +
      ANSWERS[name]
        .map((a) => {
          const k = count[a - 1]++
          return `<g class="vote" data-row="${name}" data-level="${a - 1}" style="transform: translate(${SX(EVEN[a - 1])}px, ${y}px)"><circle cy="${-10 - k * 13}" r="5.5"/></g>`
        })
        .join('') +
      `<g class="avg" data-row="${name}" style="transform: translate(${SX(meanOn(ANSWERS[name], EVEN))}px, ${y + 22}px)"><path d="M0 0 l-5 8 h10z"/><text y="20">平均 <tspan class="avg-value">${one(meanOn(ANSWERS[name], EVEN))}</tspan></text></g>`
    )
  }
  stage.innerHTML =
    `<p class="legend">${LEVELS.map((l, i) => `<span>${i + 1} ${l}</span>`).join('')}</p>` +
    '<p class="likert-note" id="note">平均は、1〜5の間をどれも同じ広さとして計算します。</p>' +
    '<svg viewBox="0 14 320 200" role="img" aria-label="2つの案の満足度の答えと平均">' +
    row('A') +
    row('B') +
    '</svg>'
}
/** 1〜5の目盛りを places の位置に置き直し、答えと平均も一緒に動かす */
function placeLikert(places: number[]) {
  for (const name of ['A', 'B'] as const) {
    const y = ROWS[name]
    for (const g of stage.querySelectorAll<SVGGElement>(`.mark[data-row="${name}"], .vote[data-row="${name}"]`)) g.style.transform = `translate(${SX(places[Number(g.dataset.level)])}px, ${y}px)`
    const avg = $(`.avg[data-row="${name}"]`, stage)
    avg.style.transform = `translate(${SX(meanOn(ANSWERS[name], places))}px, ${y + 22}px)`
    $('.avg-value', avg).textContent = one(meanOn(ANSWERS[name], places))
  }
}

function sceneLikert(alive: Alive) {
  buildLikert()
  mission.innerHTML = MISSION.likert
  const turn = `順番はそのままで間の広さだけを変えると、案Aのほうが上になりました。`
  predict(
    {
      options: [
        { label: '言い切れる', right: false, why: `${turn}1〜5の間がどれも同じ広さかどうかは、だれも確かめていません。` },
        { label: '言い切れない', right: true, why: `${turn}1〜5は順番(${term('ordinal')})を表すだけで、間の広さはだれも測っていません。` },
      ],
      next: '列の尺度を見分ける',
      run: async (_o, alive) => {
        $('#note', stage).textContent = '順番はそのままで、「とても満足」は「満足」とほぼ同じ、「不満」はずっと悪いとした例です。'
        stage.classList.add('is-stretched')
        placeLikert(STRETCHED)
        return pause(1300, alive)
      },
    },
    alive,
  )
}

/* ---------- 7〜10. 列の尺度を見分ける ---------- */

const KIND_WORD: Record<Kind, string> = { name: '名札', order: '順番', gap: '差', amount: '量' }
const KIND_TERM: Record<Kind, string> = { name: '名義尺度', order: '順序尺度', gap: '間隔尺度', amount: '比例尺度' }
const KIND_CAN: Record<Kind, string> = {
  amount: '何倍かを言える',
  gap: '差を比べ、平均できる',
  order: 'どちらが上かを言える',
  name: '同じか違うかを言える',
}

/** 列ごと、選んだ尺度ごとの理由。自分の段の上を選ぶと、成り立たない計算をすることになる。下を選ぶと、言えることを捨てる */
const QUIZ_WHY: Record<Kind, string>[] = [
  {
    name: '郵便番号は、場所を見分けるための名札です。平均しても、どの場所も表しません。',
    order: '番号が大きいほうが、何かが多いわけではありません。郵便番号は、場所を見分けるための名札です。',
    gap: '番号の差は、場所の離れぐあいを表しません。郵便番号は、場所を見分けるための名札です。',
    amount: '番号が2倍でも、何かが2倍になるわけではありません。郵便番号は、場所を見分けるための名札です。',
  },
  {
    name: '同じ年かどうかのほかに、どちらが先か、何年離れているかも言えます。',
    order: 'どちらが先かだけでなく、何年離れているかも言えます。年の差と平均には意味があります。',
    gap: '年の差と平均には意味がありますが、西暦の数え始めは人が決めた点なので、何倍とは言えません。',
    amount: '西暦の数え始めは人が決めた点です。2000年は1000年の2倍、と言っても意味がありません。',
  },
  {
    name: '名札とちがい、1位は2位より上、と順番を言えます。',
    order: 'どちらが上かは言えますが、間の広さは分かりません。平均より、真ん中や上位の数で見ます。',
    gap: '1位と2位の間が、2位と3位の間と同じ広さとは限りません。50m走の順位と同じです。',
    amount: '2位は1位の半分の人気、とは言えません。順位は順番だけを表します。',
  },
  {
    name: '金額は、同じか違うかのほかに、いくら違うかも、何倍かも言えます。',
    order: '金額は、どちらが高いかだけでなく、いくら違うかも、何倍かも言えます。',
    gap: '0円は何もない状態なので、3,000円は1,500円の2倍、と言えます。',
    amount: '0円は何もない状態です。差も平均も、何倍かも言えます。',
  },
]

function buildLadder(i: number) {
  stage.className = 'stage quiz'
  const c = QUIZ[i]
  stage.innerHTML =
    `<div class="column-card"><span class="column-title">${c.title}</span><span class="column-ex">例: ${c.example}</span></div>` +
    '<table class="ladder">' +
    '<colgroup><col class="l-name"><col><col class="l-mark"></colgroup>' +
    '<thead><tr><th scope="col">尺度</th><th scope="col">その尺度の数字でできること</th><th scope="col">この列</th></tr></thead>' +
    '<tbody>' +
    [...KINDS]
      .reverse()
      .map((k) => `<tr data-kind="${k}"><th scope="row">${KIND_WORD[k]}<small>${KIND_TERM[k]}</small></th><td>${KIND_CAN[k]}</td><td class="mark"></td></tr>`)
      .join('') +
    '</tbody></table>'
}

function quizScene(i: number) {
  return (alive: Alive) => {
    buildLadder(i)
    mission.innerHTML = MISSION.quiz[i]
    const c = QUIZ[i]
    const last = i === QUIZ.length - 1
    const go = { label: last ? 'まとめ' : '次の列へ', run: () => flow.next() }
    const choose = async (k: Kind) => {
      freeze()
      say('')
      const rows = (kind: Kind) => $(`tr[data-kind="${kind}"]`, stage)
      for (const kind of KINDS) rows(kind).classList.remove('is-picked', 'is-top')
      for (const kind of KINDS) $('.mark', rows(kind)).textContent = ''
      rows(k).classList.add('is-picked')
      // 下の段から順に、この列でその計算が成り立つかを書いていく
      for (const kind of KINDS) {
        if (!(await pause(160, alive))) return
        const mark = $('.mark', rows(kind))
        const ok = holds(c.kind, kind)
        mark.textContent = ok ? '○' : '×'
        mark.className = `mark ${ok ? 'is-ok' : 'is-no'}`
      }
      if (!(await pause(200, alive))) return
      const right = k === c.kind
      if (right) rows(c.kind).classList.add('is-top')
      say(`${verdict(right)}${QUIZ_WHY[i][k]}`)
      if (right) setControls(go)
      else setControls({ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go)
      revealAbove(voice, panel)
    }
    setControls(...KINDS.map((k) => ({ label: KIND_WORD[k], style: 'kind', run: () => void choose(k) })))
  }
}

/* ---------- 11. まとめ ---------- */

function sceneEnding() {
  stage.hidden = true
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneTable, sceneNumbers, sceneRace, sceneTemp, sceneWeight, sceneLikert, ...QUIZ.map((_, i) => quizScene(i)), sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    stage.hidden = false
    stage.className = 'stage'
    stage.replaceChildren()
    ending.hidden = true
  },
})

flow.go(0)
