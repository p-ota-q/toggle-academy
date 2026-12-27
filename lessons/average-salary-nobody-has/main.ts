import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { PEOPLE, levelOut, lowToHigh, mean, median, near, payOut, trimFromEnds, withBossPay, yen, type Person } from './sim.ts'

const mission = $('#mission')
const chart = $('#chart')
const voice = $('#voice')
const ask = $('#ask')
const controls = $('#controls')
const ending = $('#ending')
const panel = $('.panel')

/* ---- 待ち時間 ----
 * 動きを減らしているときは、棒が伸びたり動いたりせず、色が変わるだけになる。待ち時間も短くする(W31)。
 * 待つのは sleep なので、「動きの速さ」も効く(W40) */
const pause = (ms: number, alive: Alive) => sleep(calm ? Math.min(ms, 200) : ms, alive)

/** 棒の長さの目盛り。社長の 3,300万円が、ほぼ右はしまで届く。これより大きい額は、右はしで切って見せる */
const MAX = 3400
const x = (v: number) => `${(Math.min(v, MAX) / MAX) * 100}%`

addTerms({
  mean: {
    title: '平均',
    body: '<p>全員の値を足して、人数で割った値です。正しくは「算術平均」や「相加平均」と呼びます。何をしている計算なのかは、このあとの場面で見ます。</p>',
  },
  nenshu: {
    title: '年収',
    body: '<p>1年間にもらうお金の合計です。求人に書く年収は、ふつう税金などが引かれる前の額(額面)です。</p>',
  },
  median: {
    title: '中央値',
    body: '<p>値を低い順に並べたとき、ちょうど真ん中に来る値です。人数が偶数のときは、真ん中の2人の平均にします。</p><p>平均とは別の数です。平均のように全部を足すことはしません。</p>',
  },
  total: {
    title: '合計6,000万円',
    body: `<p>${PEOPLE.map((p) => yen(p.pay)).join(' + ')} = 6,000(万円)</p><p>6,000 ÷ 10人 = 600(万円)。これが平均の計算です。</p>`,
  },
  outlier: {
    title: '飛び抜けた値',
    body: '<p>ほかの値から大きく離れた値です。「外れ値」とも呼びます。打ち間違いのこともあれば、この社長のように本当に大きい値のこともあります。</p>',
  },
  jinkenhi: {
    title: '人件費',
    body: '<p>働く人のために会社が払うお金です。本当は給料のほかに、会社が払う保険料なども入ります。このレッスンでは、年収の合計だけを考えます。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下のグラフが動かない(W37) */
const MISSION = {
  ad: `小さな会社の求人に「10人の${term('mean', '平均')}${term('nenshu', '年収')}は600万円」とあります。10人のうち、600万円以上もらっている人は何人でしょうか？`,
  level: `${term('mean', '平均')}は、全員の年収を合わせて、10人で同じに分けた額です。社長の年収のうち600万円を超える分を、ほかの9人に配ってみます。`,
  without: `社長を数えずに、ほかの9人だけで${term('mean', '平均')}を出し直します。9人の平均は、いくらでしょうか？`,
  middle: `「ふつうの人は、いくら？」と知りたいときは、低い順に並べて真ん中の値を見ます。これを${term('median', '中央値')}と呼びます。`,
  rich: `社長の年収が、3,300万円から1億円に上がりました。ほかの9人は変わりません。${term('median', '中央値')}は、どうなるでしょうか？`,
  payroll: `来年も10人に同じ年収を払います。1年分の${term('jinkenhi', '人件費')}は、平均600万円と中央値300万円のどちらで見積もりますか？`,
  typical: `入社すると、ふつうはいくらくらいもらえそうでしょうか？${term('mean', '平均')}と${term('median', '中央値')}の、どちらで考えますか？`,
  ending: 'この数字を見たら、こう聞いてみましょう。',
}
steadyText(mission, Object.values(MISSION))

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
/** ボタンだけでは何を選ぶか分からないときの、短い問い */
const setAsk = (text = '') => {
  ask.textContent = text
  ask.hidden = !text
}
/** 答えの理由や結果を、変わったグラフのすぐ下に要点だけ出す(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}

/* ---------- グラフ ----------
 * 1人1本の横の棒。左の数が年収(万円)で、棒の長さも年収に比例する。
 * 縦の線は、平均(だいだいの点線)と中央値(青の実線)。線の札は、平均を上、中央値を下に出して重ねない */

let people: Person[] = []
const rowOf = (id: number) => $(`.row[data-id="${id}"]`, chart)
const barOf = (id: number) => $('.bar', rowOf(id))
const amtOf = (id: number) => $('.amt', rowOf(id))

function buildChart(options: { pays?: Person[]; sorted?: boolean; hidden?: boolean } = {}) {
  people = (options.pays ?? PEOPLE).map((p) => ({ ...p }))
  const order = options.sorted ? lowToHigh(people) : people.map((p) => p.id)
  chart.innerHTML =
    '<figcaption class="chart-head">この会社で働く10人の年収(万円)</figcaption>' +
    '<div class="tags top"><span class="tag mean" id="tag-mean" hidden></span><span class="tag budget" id="tag-budget" hidden></span></div>' +
    '<div class="rows" id="rows">' +
    // 読み上げの順も、見た目の並び(上から下)にそろえる
    order
      .map((id) => people.find((p) => p.id === id)!)
      .map(
        (p) =>
          `<div class="row${p.boss ? ' boss' : ''}" data-id="${p.id}" style="--slot: ${order.indexOf(p.id)}">` +
          `<span class="amt">${options.hidden ? '?' : yen(p.pay)}</span>` +
          `<span class="lane" aria-hidden="true"><i class="bar" style="width: ${options.hidden ? '0%' : x(p.pay)}"><i class="paid"></i></i>` +
          `${p.boss ? '<b class="who">社長</b><b class="short" hidden></b>' : ''}</span></div>`,
      )
      .join('') +
    '<div class="overlay" id="overlay" aria-hidden="true"><i class="band" id="band" hidden></i><i class="extra" id="extra" hidden></i>' +
    '<i class="vline mean" id="line-mean" hidden></i><i class="vline median" id="line-median" hidden></i></div>' +
    '</div>' +
    '<div class="tags bottom"><span class="tag median" id="tag-median" hidden></span></div>'
}

const slotOf = (id: number) => Number(rowOf(id).style.getPropertyValue('--slot'))

/** 平均か中央値の線と札を、その額の場所に出す */
function showLine(kind: 'mean' | 'median', value: number, label = kind === 'mean' ? '平均' : '中央値') {
  const line = $(`#line-${kind}`, chart)
  const tag = $(`#tag-${kind}`, chart)
  line.hidden = false
  tag.hidden = false
  line.style.left = x(value)
  tag.style.left = x(value)
  tag.textContent = `${label} ${yen(value)}万円`
}

/** 低い順に並べ替える。行が上下に動く(動きを減らしているときは、すぐに入れかわる) */
function sortRows() {
  lowToHigh(people).forEach((id, slot) => rowOf(id).style.setProperty('--slot', String(slot)))
}
/** 並べ替えが済んだら、読み上げの順も見た目の並びにそろえる。行は --slot の場所に置くので、入れかえても見た目は動かない */
function sortReadingOrder() {
  const overlay = $('#overlay', chart)
  for (const id of lowToHigh(people)) overlay.before(rowOf(id))
}

/** 低い順に並んだ行を、両はしから1人ずつ外していく。残った真ん中の人を光らせる */
async function trim(alive: Alive, step = 450) {
  const order = lowToHigh(people)
  const { rounds, middle } = trimFromEnds(order.length)
  for (const pair of rounds) {
    for (const slot of pair) rowOf(order[slot]).classList.add('out')
    if (!(await pause(step, alive))) return false
  }
  for (const slot of middle) rowOf(order[slot]).classList.add('mid')
  return true
}

/* ---- 平均にならす: 社長の多い分を切り分けて、9人の棒の先へ運ぶ ---- */

/** その行の棒の、グラフの重ね絵(overlay)の中での上の位置と高さ */
const ROW_BAR = (row: HTMLElement) => {
  const bar = $('.bar', row).getBoundingClientRect()
  return { top: bar.top - $('#overlay', chart).getBoundingClientRect().top, height: bar.height }
}

/** 社長の、平均を超える分を光らせる(次のボタンで動くもの。W17) */
function markExtra() {
  const boss = people.find((p) => p.boss)!
  const extra = $('#extra', chart)
  const { top, height } = ROW_BAR(rowOf(boss.id))
  extra.hidden = false
  extra.style.cssText = `top: ${top}px; height: ${height}px; left: ${x(mean(people.map((p) => p.pay)))}; width: ${x(boss.pay - 600)}`
}

async function level(alive: Alive) {
  const { level: lv, moves } = levelOut(people)
  const overlay = $('#overlay', chart)
  const width = overlay.clientWidth
  const boss = people.find((p) => p.boss)!
  const from = ROW_BAR(rowOf(boss.id))
  $('#extra', chart).hidden = true
  // 社長の棒を平均で切る。切った分は、同じ場所から9人の棒の先へ動く
  const bar = barOf(boss.id)
  bar.classList.add('instant')
  bar.style.width = x(lv)
  void bar.offsetWidth
  bar.classList.remove('instant')
  let cut = lv
  // 上の行から順に配る
  const ordered = [...moves].sort((a, b) => slotOf(a.to) - slotOf(b.to))
  ordered.forEach((m, k) => {
    const taker = people.find((p) => p.id === m.to)!
    const to = ROW_BAR(rowOf(m.to))
    const piece = document.createElement('i')
    piece.className = 'piece'
    piece.style.cssText = `top: ${to.top}px; height: ${to.height}px; left: ${x(taker.pay)}; width: ${x(m.amount)}`
    overlay.append(piece)
    if (!calm) {
      const dx = ((cut - taker.pay) / MAX) * width
      const dy = from.top - to.top
      piece.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 650, delay: k * 70, easing: 'ease-in-out', fill: 'backwards' })
    }
    cut += m.amount
  })
  if (!(await pause(650 + ordered.length * 70, alive))) return false
  for (const p of people) {
    amtOf(p.id).textContent = yen(lv)
    amtOf(p.id).classList.add('leveled')
  }
  return true
}

/** 配った分を、社長の棒へもどす */
async function unlevel(alive: Alive) {
  const overlay = $('#overlay', chart)
  const width = overlay.clientWidth
  const boss = people.find((p) => p.boss)!
  const from = ROW_BAR(rowOf(boss.id))
  const pieces = [...overlay.querySelectorAll<HTMLElement>('.piece')]
  let cut = 600
  for (const p of people) {
    amtOf(p.id).textContent = yen(p.pay)
    amtOf(p.id).classList.remove('leveled')
  }
  if (!calm) {
    const ordered = [...levelOut(people).moves].sort((a, b) => slotOf(a.to) - slotOf(b.to))
    pieces.forEach((piece, k) => {
      const m = ordered[k]
      const taker = people.find((p) => p.id === m.to)!
      const dx = ((cut - taker.pay) / MAX) * width
      const dy = from.top - ROW_BAR(rowOf(m.to)).top
      piece.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px)` }], { duration: 600, easing: 'ease-in-out', fill: 'forwards' })
      cut += m.amount
    })
    if (!(await pause(600, alive))) return false
  }
  const bar = barOf(boss.id)
  bar.classList.add('instant')
  bar.style.width = x(boss.pay)
  void bar.offsetWidth
  bar.classList.remove('instant')
  pieces.forEach((p) => p.remove())
  return alive()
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
  question?: string
  /** 選んだ答えのとおりに動かす。答えによって動きが変わらないときは、どれでも同じ動き */
  run(o: Option, alive: Alive): Promise<boolean>
  /** 選んだ答えで動きが変わる問いは、外したあとに「答えを見る」で正解の動きを見られる */
  showAnswer?: boolean
}
/** 「答えを見る」を押したら、場面に入り直してから、正解の動きを見せる */
let answerNext = false
function predict(setup: Predict, alive: Alive, again: () => void) {
  setAsk(setup.question)
  const go = { label: setup.next, run: () => flow.next() }
  const choose = async (o: Option, asAnswer = false) => {
    setControls()
    setAsk()
    say('')
    if (!(await setup.run(o, alive))) return
    if (asAnswer) {
      say(`答えは「${o.label}」です。${o.why}`)
      setControls(go)
      return
    }
    say(`${verdict(o.right)}${o.why}`)
    // 外したときは、同じ場面で選び直せる
    if (o.right) setControls(go)
    else {
      setControls(
        { label: 'もう一度選ぶ', style: 'quiet', run: again },
        setup.showAnswer
          ? {
              label: '答えを見る',
              run: () => {
                answerNext = true
                again()
              },
            }
          : go,
      )
    }
  }
  setControls(...setup.options.map((o) => ({ label: o.label, run: () => void choose(o) })))
  if (answerNext) {
    answerNext = false
    void choose(setup.options.find((r) => r.right)!, true)
  }
}

/* ---------- 場面 ---------- */

/** 1. 求人の平均年収。600万円以上の人は何人？ */
function sceneAd(alive: Alive) {
  buildChart({ hidden: true })
  showLine('mean', 600)
  mission.innerHTML = MISSION.ad
  predict(
    {
      options: [
        { label: '半分くらい', right: false, why: '600万円以上は社長の1人だけで、残りの9人は300万円前後です。平均は、真ん中の人の額ではありません。' },
        { label: '1人だけ', right: true, why: '600万円を超えているのは社長だけで、ほかの9人は300万円前後です。' },
        { label: '0人', right: false, why: '全員が平均より下になることはありません。社長の1人が、3,300万円もらっています。' },
      ],
      next: '平均の計算を見る',
      run: async (_o, alive) => {
        for (const p of people) {
          barOf(p.id).style.width = x(p.pay)
          amtOf(p.id).textContent = yen(p.pay)
          if (!(await pause(90, alive))) return false
        }
        if (!(await pause(600, alive))) return false
        for (const p of people) rowOf(p.id).classList.add(p.pay >= 600 ? 'above' : 'below')
        return true
      },
    },
    alive,
    () => flow.go(flow.index),
  )
}

/** 2. 平均は、全部を集めて同じに分けた額 */
function sceneLevel(alive: Alive) {
  buildChart()
  showLine('mean', 600)
  markExtra()
  mission.innerHTML = MISSION.level
  setControls({
    label: '600万円を超える分を配る',
    run: async () => {
      setControls()
      if (!(await level(alive))) return
      say(`社長の600万円を超える分(2,700万円)を配ると、10人とも600万円になりました。${term('total')}を10人で同じに分けた額が、平均です。`)
      setControls({
        label: '本当の年収に戻す',
        run: async () => {
          setControls()
          say('')
          if (!(await unlevel(alive))) return
          for (const p of people) rowOf(p.id).classList.add(p.pay >= 600 ? 'above' : 'below')
          say('本当に600万円もらっている人は、1人もいません。600万円は、社長の分を全員に配ったときの額です。')
          setControls({ label: '社長を数えないと？', run: () => flow.next() })
        },
      })
    },
  })
}

/** 3. 社長を外すと、平均は半分になる */
function sceneWithout(alive: Alive) {
  buildChart()
  showLine('mean', 600)
  mission.innerHTML = MISSION.without
  const staff = people.filter((p) => !p.boss).map((p) => p.pay)
  predict(
    {
      options: [
        { label: '550万円', right: false, why: '9人の年収は、どれも300万円前後です。9人で同じに分けても、300万円にしかなりません。' },
        { label: '300万円', right: true, why: `社長1人を外しただけで、平均は半分になりました。600万円は、${term('outlier', '飛び抜けた値')}の社長1人に引き上げられた額です。` },
        { label: '600万円', right: false, why: '平均は、だれを数えるかで変わります。社長を外すと、300万円に下がりました。' },
      ],
      next: '真ん中の人を見る',
      run: async (_o, alive) => {
        const boss = people.find((p) => p.boss)!
        rowOf(boss.id).classList.add('dropped')
        if (!(await pause(500, alive))) return false
        showLine('mean', mean(staff), '9人の平均')
        return pause(700, alive)
      },
    },
    alive,
    () => flow.go(flow.index),
  )
}

/** 4. 低い順に並べて、両はしから外すと、真ん中が残る */
function sceneMiddle(alive: Alive) {
  buildChart()
  showLine('mean', 600)
  mission.innerHTML = MISSION.middle
  setControls({
    label: '低い順に並べる',
    run: async () => {
      setControls()
      sortRows()
      if (!(await pause(650, alive))) return
      sortReadingOrder()
      setControls({
        label: '両はしから1人ずつ外す',
        run: async () => {
          setControls()
          say('')
          if (!(await trim(alive))) return
          showLine('median', median(people.map((p) => p.pay)))
          say('最後に、真ん中の2人が残りました。2人とも300万円なので、中央値は300万円です。')
          setControls({ label: '社長の年収が増えたら？', run: () => flow.next() })
        },
      })
    },
  })
}

/** 5. 社長が1億円になっても、中央値は動かない */
function sceneRich(alive: Alive) {
  buildChart({ sorted: true })
  showLine('mean', 600)
  showLine('median', 300)
  mission.innerHTML = MISSION.rich
  predict(
    {
      options: [
        { label: '上がる', right: false, why: '平均は1,270万円に上がりましたが、真ん中の2人は変わらないので、中央値は300万円のままです。' },
        { label: '変わらない', right: true, why: '社長は両はしから外す1回目でいなくなるので、いくらもらっても中央値は300万円のままです。動いたのは平均だけです。' },
        { label: '下がる', right: false, why: '真ん中の2人は変わらないので、中央値は300万円のままです。平均は1,270万円に上がりました。' },
      ],
      next: '平均と中央値の使い分け',
      run: async (_o, alive) => {
        const rich = withBossPay(10000)
        const boss = rich.find((p) => p.boss)!
        people = rich
        rowOf(boss.id).classList.add('over')
        barOf(boss.id).style.width = x(boss.pay)
        amtOf(boss.id).textContent = yen(boss.pay)
        if (!(await pause(600, alive))) return false
        showLine('mean', mean(rich.map((p) => p.pay)))
        if (!(await pause(700, alive))) return false
        if (!(await trim(alive, 300))) return false
        $('#tag-median', chart).classList.add('kept')
        return true
      },
    },
    alive,
    () => flow.go(flow.index),
  )
}

/** 6. 合計を知りたいときは、平均を使う */
function scenePayroll(alive: Alive) {
  buildChart({ sorted: true })
  mission.innerHTML = MISSION.payroll
  const pays = people.map((p) => p.pay)
  const byMean = '平均 × 10人'
  const byMedian = '中央値 × 10人'
  predict(
    {
      options: [
        { label: byMean, right: true, why: '平均600万円 × 10人 = 6,000万円は、10人の年収の合計そのものなので、ちょうど足ります。' },
        { label: byMedian, right: false, why: '中央値300万円 × 10人 = 3,000万円では、社長の分が3,000万円足りません。合計を知りたいときは、平均を使います。' },
      ],
      next: '入社したら、いくら？',
      showAnswer: true,
      run: async (o, alive) => {
        const budget = (o.label === byMean ? mean(pays) : median(pays)) * 10
        const tag = $('#tag-budget', chart)
        tag.hidden = false
        tag.textContent = `用意した額 ${yen(budget)}万円`
        chart.classList.add('paying')
        if (!(await pause(400, alive))) return false
        for (const r of payOut(people, lowToHigh(people), budget)) {
          $('.paid', barOf(r.id)).style.width = `${(r.paid / r.need) * 100}%`
          if (!(await pause(r.need > 1000 ? 500 : 110, alive))) return false
          if (r.short) {
            rowOf(r.id).classList.add('lacking')
            const short = $('.short', rowOf(r.id))
            short.hidden = false
            short.textContent = `${yen(r.short)}万円 足りない`
          }
        }
        return pause(300, alive)
      },
    },
    alive,
    () => flow.go(flow.index),
  )
}

/** 7. ふつうの人を知りたいときは、中央値を見る */
function sceneTypical(alive: Alive) {
  buildChart({ sorted: true })
  showLine('mean', 600)
  showLine('median', 300)
  mission.innerHTML = MISSION.typical
  const byMean = '平均の600万円'
  predict(
    {
      options: [
        { label: byMean, right: false, why: '600万円の前後100万円には、だれもいません。10人のうち9人は、平均に届いていません。' },
        { label: '中央値の300万円', right: true, why: '300万円の前後100万円に、10人のうち9人がいます。ふつうの人を知りたいときは、真ん中を見ます。' },
      ],
      next: 'まとめ',
      showAnswer: true,
      run: async (o, alive) => {
        const center = o.label === byMean ? 600 : 300
        const band = $('#band', chart)
        band.hidden = false
        band.style.left = x(center - 100)
        band.style.width = x(200)
        if (!(await pause(500, alive))) return false
        const inside = new Set(near(people, center))
        for (const p of people) rowOf(p.id).classList.add(inside.has(p.id) ? 'near' : 'far')
        return pause(400, alive)
      },
    },
    alive,
    () => flow.go(flow.index),
  )
}

/** 8. 持ち帰る質問 */
function sceneEnding() {
  buildChart({ sorted: true })
  showLine('mean', 600)
  showLine('median', 300)
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneAd, sceneLevel, sceneWithout, sceneMiddle, sceneRich, scenePayroll, sceneTypical, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setAsk()
    setControls()
    chart.className = 'chart'
    ending.hidden = true
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
