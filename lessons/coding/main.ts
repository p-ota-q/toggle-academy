import { $, calm, steadyText } from '../../shared/dom.ts'
import { clearHints } from '../../shared/hint.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { cakeInOneBreath, cakeWithGap, puzzles, rewriteWhy, rushWhy, type Puzzle } from './programs.ts'
import {
  advance, createWorld, cutInCausesAccident, isAccident, orderWithCutIn, totalWins, tryEveryOrder,
  type Program, type World,
} from './sim.ts'

/** 動きを減らす設定は途中で変わるので、使うたびに見る */
const scroll = (): ScrollBehavior => (calm ? 'auto' : 'smooth')
const NAMES = ['A さん', 'B さん']
const PERSON = (letter: string) =>
  `<svg viewBox="0 0 32 40" aria-hidden="true"><circle cx="16" cy="10" r="9" fill="currentColor"/><path d="M3 40V31a13 11 0 0 1 26 0v9z" fill="currentColor"/><text x="16" y="36" text-anchor="middle" font-size="13" font-weight="800" fill="#fff" font-family="system-ui">${letter}</text></svg>`
const CAKE =
  '<svg viewBox="0 0 50 42" aria-hidden="true"><path d="M4 20 36 9q10 2 10 11v18H4z" fill="#fff3d6" stroke="#2b2118" stroke-width="2.5" stroke-linejoin="round"/><path d="M4 20h42v6H4z" fill="#ff8fa3" stroke="#2b2118" stroke-width="2"/><circle cx="29" cy="8" r="6" fill="#e0213f" stroke="#2b2118" stroke-width="2"/></svg>'

const mission = $('#mission')
const shop = $('#shop')
const track = $('#track')
const voice = $('#voice')
const controls = $('#controls')
const orders = $('#orders')
const dots = $('#dots')
const ordersNote = $('#orders-note')
const ending = $('#ending')
const progress = $('#progress')
const why = $<HTMLDetailsElement>('#why')

/** 結果が出たあとに、「なぜ、こうなったの？」を開けるようにする */
function showWhy(items: string[]) {
  $('ol', why).innerHTML = items.map((item) => `<li>${item}</li>`).join('')
  why.open = false
  why.hidden = false
}
why.addEventListener('toggle', () => {
  if (why.open) why.scrollIntoView({ block: 'nearest', behavior: scroll() })
})

addTerms({
  db: {
    title: 'DB(データベース)',
    body: '<p>お店の帳簿のように、アプリのデータをしまっておく場所です。在庫の数もここにあります。たくさんの人が同時に読んだり書いたりします。</p>',
  },
})

/** 問題の場面の、何をするかの文 */
const puzzleMission = (p: Puzzle) => `<span class="setting">${p.setting}</span>2人目が割り込むと事故になる「すき間」は、どこでしょう。`
/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下のお店とコードが動かない(W37) */
const MISSION = {
  oneByOne: `ケーキは残り1個で、在庫の数は${term('db', 'DB')}にあります。お客さんを1行ずつ進めて、それぞれの行が何をするかを見てみましょう。`,
  rush: '発売日に、2人が同時に来ました。好きな順に2人を進めて、1個のケーキが2人に売れてしまう順番を探してください。',
  rewrite: `「残っていれば1個減らす」を、${term('db', 'DB')}に一度でやってもらう形に書き直しました。好きな順に2人を進めて、今度も事故を起こせるか試してください。`,
  ending: 'コードを書けなくても、この質問はできます。',
}
steadyText(mission, [...Object.values(MISSION), ...puzzles.map(puzzleMission)])

/** 答えの理由や結果を、変わったコードのすぐ下に出す。コードが長い場面では、下の操作の裏に隠れないところまで少しだけ送る(W27) */
function say(html: string) {
  voice.innerHTML = html
  // 同じ操作の中で、このあとにボタンが変わって高さが変わるので、描く直前に送る
  if (html) requestAnimationFrame(() => voice.textContent && voice.scrollIntoView({ block: 'nearest', behavior: scroll() }))
}

/** 2人の進み方を全部試した結果と、その一言 */
function ordersSay(text: string) {
  ordersNote.textContent = text
  requestAnimationFrame(() => orders.scrollIntoView({ block: 'nearest', behavior: scroll() }))
}

let stage: Stage | null = null
const flow = createScenes(
  [chapterOneByOne, chapterRush, chapterRewrite, ...puzzles.map((p) => (alive: Alive) => chapterPuzzle(p, alive)), chapterEnding],
  {
    onEnter: (index) => {
      progress.innerHTML = Array.from({ length: flow.count }, (_, i) => `<i class="${i <= index ? 'on' : ''}"></i>`).join('')
      orders.hidden = true
      why.hidden = true
      ending.hidden = true
      shop.hidden = false
      track.hidden = false
      voice.textContent = ''
      controls.replaceChildren()
      clearAsk()
      stage = null
      clearHints()
      closeTerms()
      scrollTo({ top: 0, behavior: scroll() })
    },
  },
)
const next = () => flow.next()

interface Action { label: string; run(): void; style?: string; disabled?: boolean }
function setControls(...actions: Action[]) {
  clearAsk()
  controls.replaceChildren(
    ...actions.map(({ label, run, style = '', disabled = false }) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.className = style
      button.disabled = disabled
      button.onclick = run
      return button
    }),
  )
}

/** 下の操作のすぐ上に、ボタンだけでは何を選ぶか分からないときの短い問いを置く(40字まで。W34)。絵で伝わることは書かない */
function act(ask: string, ...actions: Action[]) {
  setControls(...actions)
  const p = document.createElement('p')
  p.className = 'ask'
  p.textContent = ask
  controls.before(p)
}
const clearAsk = () => document.querySelectorAll('.panel .ask').forEach((a) => a.remove())

/** コードの道と、そこを歩く2人。計算は sim.ts にまかせて、結果を見せるだけ */
class Stage {
  world: World
  private program: Program
  private prize: string | null
  private stones: HTMLElement[]
  private walkers: HTMLElement[]
  private hasTaken = false
  /** ケーキの店で、在庫を減らしてケーキを手にした人。だれが買えたかは、レシートの順ではなく DB への書き込みで決まる */
  private holder: number | null = null

  constructor(program: Program, options: { prize?: string; sign?: string; onGap?: (gap: number) => void } = {}) {
    this.program = program
    this.prize = options.prize ?? null
    this.world = createWorld(program, 2)
    const gap = (i: number) =>
      options.onGap ? `<button type="button" class="gap" data-gap="${i}"><span>ここに2人目</span></button>` : ''
    track.className = options.onGap ? 'track puzzle' : 'track'
    track.innerHTML =
      program.steps
        .map(
          (s, i) =>
            `${gap(i)}<div class="stone"><code>${s.code.join('\n')}</code><small></small>` +
            `<details class="explain"><summary aria-label="この行の意味">?</summary><p>${s.explain}</p></details></div>`,
        )
        .join('') +
      gap(program.steps.length) +
      ['A', 'B']
        .map(
          (l, i) =>
            `<div class="walker w${i}" role="group" aria-label="${NAMES[i]}">${PERSON(l)}<span class="memo" hidden></span></div>`,
        )
        .join('')
    this.stones = [...track.querySelectorAll<HTMLElement>('.stone')]
    this.walkers = [...track.querySelectorAll<HTMLElement>('.walker')]
    // 行の説明を開くと行の高さが変わるので、人とすき間の位置を合わせ直す
    track.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => this.relayout()))
    track.querySelectorAll<HTMLElement>('.gap').forEach((b) => {
      b.onclick = () => options.onGap?.(Number(b.dataset.gap))
    })
    const [name, value] = Object.entries(program.db)[0]
    shop.className = this.prize ? 'shop plain' : 'shop'
    shop.innerHTML = `${options.sign ? `<p class="sign">${options.sign}</p>` : ''}<div class="hand a"></div>
      <div class="case">${this.prize ? '' : CAKE}<div class="tag">db: ${name} = <b>${value}</b></div></div>
      <div class="hand b"></div>`
    this.place()
    stage = this
  }

  /** 下のボタンで動く人を光らせる。押す前に、だれが動くかわかるように */
  ready(who: number[]) {
    this.walkers.forEach((walker, i) => {
      const w = this.world.walkers[i]
      const can = who.includes(i) && !w.done
      walker.classList.toggle('can', can)
    })
  }

  /** 横幅が変わると行の高さも変わるので、人とすき間の位置を合わせ直す */
  relayout() {
    if (!this.stones[0].isConnected) return
    this.place()
    if (track.querySelector('.gapzone')) this.showGap(false)
  }

  reset() {
    this.ready([])
    this.world = createWorld(this.program, 2)
    this.hasTaken = false
    this.holder = null
    shop.querySelector('.clash')?.remove()
    this.walkers.forEach((w) => {
      w.classList.remove('done')
      const memo = $('.memo', w)
      memo.hidden = true
      memo.classList.remove('stale')
    })
    this.stones.forEach((s) => {
      s.classList.remove('at-0', 'at-1')
      $('small', s).textContent = ''
    })
    track.querySelector('.gapzone')?.remove()
    shop.querySelectorAll('.hand').forEach((h) => h.replaceChildren())
    $('.case', shop).classList.remove('empty')
    this.showDb(false)
    this.place()
  }

  step(who: number) {
    const before = Object.values(this.world.db)[0]
    const result = advance(this.program, this.world, who)
    const stone = this.stones[result.line]
    const note = $('small', stone)
    note.textContent = result.say
    note.className = `by-${who}`
    this.showMemo(who)
    const after = Object.values(this.world.db)[0]
    if (after !== before) {
      this.showDb(true)
      this.markStale(1 - who)
    }
    if (!this.prize) this.takeOrClash(who, before, after, Boolean(this.program.steps[result.line].writes))
    if (result.win) this.give(who)
    else if (result.end) this.leave(who, result.line)
    this.place()
    stone.scrollIntoView({ block: 'nearest', behavior: scroll() })
    if (result.end) this.walkers[who].classList.add('done')
    return result.say
  }

  /** コードの道は隠したまま、2人を order の順に進める。お店に出る結果だけを見せる(どこで割り込まれたかは明かさない) */
  async runHidden(order: number[], alive: Alive) {
    this.reset()
    track.classList.add('veiled')
    for (const who of order) {
      if (!(await sleep(420, alive))) return false
      const before = Object.values(this.world.db)[0]
      const result = advance(this.program, this.world, who)
      if (Object.values(this.world.db)[0] !== before) this.showDb(true)
      if (result.win) this.give(who)
      else if (result.end) this.leave(who, result.line)
    }
    if (!(await sleep(500, alive))) return false
    track.classList.remove('veiled')
    return true
  }

  /** 割り込まれると事故になる範囲を、道の上に塗る */
  showGap(follow = true) {
    const gaps = this.program.steps.map((_, i) => i + 1).filter((g) => cutInCausesAccident(this.program, g))
    if (!gaps.length) return
    const first = this.stones[gaps[0] - 1]
    const last = this.stones[Math.max(...gaps)]
    const zone = document.createElement('div')
    zone.className = 'gapzone'
    const top = first.offsetTop + first.offsetHeight
    zone.style.top = `${top}px`
    zone.style.height = `${last.offsetTop - top}px`
    track.querySelector('.gapzone')?.remove()
    track.append(zone)
    if (follow) zone.scrollIntoView({ block: 'nearest', behavior: scroll() })
  }

  place() {
    this.world.walkers.forEach((w, who) => {
      const at = w.next - 1
      const y = at < 0 ? 0 : this.stones[at].offsetTop + 2
      this.walkers[who].style.transform = `translateY(${y}px)`
      this.stones.forEach((s, i) => s.classList.toggle(`at-${who}`, i === at && !w.done))
    })
  }

  private showMemo(who: number) {
    const last = Object.entries(this.world.walkers[who].memo).at(-1)
    const el = $('.memo', this.walkers[who])
    if (!last || el.dataset.key === last[0] && !el.hidden) return
    const [key, value] = last
    el.hidden = false
    el.dataset.key = key
    el.classList.remove('stale')
    el.innerHTML = `${key}<b>${key === 'ok' ? (value ? '○' : '×') : value}</b>`
  }

  private markStale(who: number) {
    const w = this.world.walkers[who]
    const el = $('.memo', this.walkers[who])
    if (!w.done && !el.hidden && el.dataset.key !== 'ok') el.classList.add('stale')
  }

  private showDb(animate: boolean) {
    const value = $('.tag b', shop)
    value.textContent = String(Object.values(this.world.db)[0])
    value.classList.remove('pop')
    if (animate) requestAnimationFrame(() => value.classList.add('pop'))
  }

  private give(who: number) {
    const hand = shop.querySelectorAll('.hand')[who]
    const second = this.hasTaken
    this.hasTaken = true
    if (this.prize) {
      hand.innerHTML = `<span class="slip ${second ? 'bad' : ''}">${this.prize}</span>`
      return
    }
    // レシートを先にもらったかではなく、在庫を減らしてケーキを手にしたかで決まる
    hand.innerHTML =
      this.holder === who
        ? `${CAKE}<span class="slip">買えました</span>`
        : '<span class="slip bad">払ったのにケーキがない</span>'
  }

  /** 何ももらわずに帰った人にも、受け取った答え(「売り切れ」など)を手元に出す。買えた人とそろえて、両方の結果が見えるように */
  private leave(who: number, line: number) {
    const said = this.program.steps[line].code.join('\n').match(/return "([^"]+)"/)?.[1]
    if (!said) return
    shop.querySelectorAll('.hand')[who].innerHTML = `<span class="slip out">${said}</span>`
  }

  /** ケーキの店で、DB の在庫を書きかえた瞬間。減らせた人がケースからケーキを取る。減らないのに書いたら、そこでぶつかっている */
  private takeOrClash(who: number, before: number, after: number, wrote: boolean) {
    if (after < before) {
      this.holder = who
      $('.case', shop).classList.add('empty')
      shop.querySelectorAll('.hand')[who].innerHTML = CAKE
      return
    }
    if (!wrote || this.holder === null || this.holder === who) return
    const clash = document.createElement('span')
    clash.className = 'clash'
    clash.textContent = '上書き'
    shop.querySelector('.clash')?.remove()
    $('.case', shop).append(clash)
    this.showDb(true)
  }
}

async function showOrders(program: Program, alive: Alive) {
  const results = tryEveryOrder(program)
  dots.replaceChildren()
  ordersNote.textContent = ''
  orders.hidden = false
  requestAnimationFrame(() => orders.scrollIntoView({ block: 'nearest', behavior: scroll() }))
  const pace = Math.min(80, 1200 / results.length)
  results.forEach((bad, i) => {
    const dot = document.createElement('i')
    if (bad) dot.className = 'bad'
    dot.style.animationDelay = `${i * pace}ms`
    dots.append(dot)
  })
  const ok = await sleep(calm ? 250 : results.length * pace + 200, alive)
  return { ok, all: results.length, bad: results.filter(Boolean).length }
}

/** 問題の場面で、人を1行進めて、その行がしたことを伝える。問題では行の下の札を出さないので、ここに書く */
function stepAndTell(stage: Stage, who: number) {
  voice.textContent = `${NAMES[who]}: ${stage.step(who)}`
}

/* 1. 1人ずつ歩かせて、コードを読む */
function chapterOneByOne() {
  const stage = new Stage(cakeWithGap)
  mission.innerHTML = MISSION.oneByOne
  const update = () => {
    const who = stage.world.walkers.findIndex((w) => !w.done)
    if (who < 0) {
      stage.ready([])
      say('A さんは買えて、B さんは「売り切れ」でした。テストは合格なので、お店を開きましょう。')
      setControls({ label: '発売日へ', run: next })
      return
    }
    stage.ready([who])
    setControls({
      label: `${NAMES[who]}を1行進める`,
      style: 'ab'[who],
      run: () => {
        // 行の下の札に、その行がしたことが出る。同じことを文で繰り返さない(W18)
        stage.step(who)
        update()
      },
    })
  }
  update()
}

/** 2人を好きな順番で進める。終わったら onEnd */
function freeWalk(stage: Stage, onEnd: () => void) {
  const update = () => {
    if (stage.world.walkers.every((w) => w.done)) {
      stage.ready([])
      setControls()
      return onEnd()
    }
    stage.ready([0, 1])
    setControls(
      ...NAMES.map((name, who) => ({
        label: `${name}を1行`,
        style: 'ab'[who],
        disabled: stage.world.walkers[who].done,
        run: () => {
          stage.step(who)
          update()
        },
      })),
    )
  }
  update()
}

/* 2. 同じコードを、2人が同時に歩く */
function chapterRush(alive: Alive) {
  const stage = new Stage(cakeWithGap)
  let tries = 0
  const start = () => {
    stage.reset()
    controls.replaceChildren()
    orders.hidden = true
    why.hidden = true
    mission.textContent = MISSION.rush
    voice.textContent = tries >= 2 ? 'ヒント: 2人とも先に1行目を通すと、どうなるでしょうか？' : ''
    freeWalk(stage, () => void end())
  }
  const end = async () => {
    tries += 1
    if (!isAccident(stage.world)) {
      say('今回は1人だけに売れました。別の順番ではどうでしょうか？')
      setControls({ label: 'もう一度', run: start })
      return
    }
    say('1個のケーキが、2人に売れました。')
    if (!(await sleep(1100, alive))) return
    stage.showGap()
    say('どの行も間違っていません。危ないのは、在庫を見てから書くまでの「すき間」です。')
    const { ok, all, bad } = await showOrders(cakeWithGap, alive)
    if (!ok) return
    ordersSay(`2人の進み方 ${all}通りのうち、${bad}通りで事故になります。ふだんは1人ずつ来るので、なかなか気づけません。`)
    showWhy(rushWhy)
    setControls({ label: 'すき間をなくすには？', run: next })
  }
  start()
}

/* 3. すき間のないコードを、もう一度壊しにいく */
function chapterRewrite(alive: Alive) {
  const stage = new Stage(cakeInOneBreath)
  const start = () => {
    stage.reset()
    controls.replaceChildren()
    why.hidden = true
    orders.hidden = true
    mission.innerHTML = MISSION.rewrite
    voice.textContent = ''
    freeWalk(stage, end)
  }
  const end = () => {
    say(`買えたのは${totalWins(stage.world)}人だけでした。ほかの順番なら、事故を起こせるでしょうか？`)
    setControls(
      { label: 'もう一度', run: start, style: 'quiet' },
      {
        label: '全部の順番で試す',
        run: async () => {
          controls.replaceChildren()
          const { ok, all } = await showOrders(cakeInOneBreath, alive)
          if (!ok) return
          say('在庫を見たときには、もう1個取っています。だから、あいだに入れません。')
          ordersSay(`${all}通り、どれも買えたのは1人だけでした。`)
          showWhy(rewriteWhy)
          setControls({ label: '知らないコードを読んでみる', run: next })
        },
      },
    )
  }
  start()
}

/* 4〜6. 初めて見るコードで、すき間を探す。答えは、コードの上で選ぶ。答えるたびに、正解か不正解かと、その理由をすぐ見せる */
function chapterPuzzle(puzzle: Puzzle, alive: Alive) {
  let busy = false
  let misses = 0
  const stage = new Stage(puzzle.program, { prize: puzzle.prize, sign: puzzle.title, onGap: (gap) => void pick(gap) })
  mission.innerHTML = puzzleMission(puzzle)
  const gapButtons = [...track.querySelectorAll<HTMLButtonElement>('.gap')]
  const dangerous = gapButtons.map((_, gap) => cutInCausesAccident(puzzle.program, gap))
  const firstDanger = dangerous.indexOf(true)
  // 「大丈夫」が正解のとき、例として割り込ませる場所。1行目と最後の行のあいだ
  const middle = Math.max(1, Math.floor((gapButtons.length - 1) / 2))

  const ask = () =>
    act(
      'すき間は、コードの中の「ここに2人目」をタップして答えます。',
      { label: 'どこに割り込まれても大丈夫', run: () => void sayItIsSafe() },
      ...(misses ? [{ label: '答えを見る', style: 'quiet peek', run: () => void reveal() }] : []),
    )
  const lock = (locked: boolean) => {
    busy = locked
    gapButtons.forEach((b) => (b.disabled = locked))
    if (locked) {
      // 前の答えの ○×を、次の答えの動きのあいだ残さない
      voice.textContent = ''
      setControls()
    } else ask()
  }

  /** すき間に、割り込ませた結果を書く。正解・不正解は、コードのすぐ下の理由の文に出す(色の意味が混ざらないように) */
  const mark = (gap: number) => {
    gapButtons[gap].classList.add(dangerous[gap] ? 'bad' : 'good')
    $('span', gapButtons[gap]).textContent = dangerous[gap] ? '事故になる' : '無事'
  }

  /** 2人目を gap に割り込ませて、最後まで歩かせる */
  async function play(gap: number) {
    stage.reset()
    for (const who of orderWithCutIn(puzzle.program, gap)) {
      if (!(await sleep(480, alive))) return false
      stepAndTell(stage, who)
    }
    if (!(await sleep(700, alive))) return false
    mark(gap)
    return true
  }

  /** 答えがわかったあと: すき間を全部見せて、次へ */
  function finish(lead: string) {
    dangerous.forEach((_, g) => mark(g))
    stage.showGap()
    say(lead + puzzle.why)
    showWhy(puzzle.detail)
    setControls({ label: flow.index === flow.count - 2 ? 'まとめ' : '次のコード', run: next })
  }

  async function pick(gap: number) {
    if (busy) return
    lock(true)
    if (!(await play(gap))) return
    if (dangerous[gap]) return finish(`${verdict(true)}${puzzle.accident}。`)
    misses += 1
    say(`${verdict(false)}ここに割り込まれても、無事でした。${whySafe(puzzle.program, gap)}`)
    lock(false)
  }

  async function sayItIsSafe() {
    if (busy) return
    if (firstDanger < 0) {
      // 正解でも、割り込ませて無事なことを動きで見せる
      lock(true)
      if (!(await play(middle))) return
      return finish(verdict(true))
    }
    // 事故になる割り込み方で動かして、結果だけを見せる。場所は、学ぶ人が探す
    lock(true)
    if (!(await stage.runHidden(orderWithCutIn(puzzle.program, firstDanger), alive))) return
    misses += 1
    say(`${verdict(false)}ある場所に割り込ませると、${puzzle.accident}。`)
    lock(false)
  }

  async function reveal() {
    if (busy) return
    lock(true)
    if (firstDanger < 0) {
      if (!(await play(middle))) return
      return finish('答えは「どこに割り込まれても大丈夫」です。')
    }
    voice.textContent = '答えのすき間に、2人目を割り込ませます。'
    if (!(await sleep(700, alive))) return
    if (!(await play(firstDanger))) return
    finish(`答えは、赤い斜線のところです。${puzzle.accident}。`)
  }
  ask()
}

/** 割り込んでも無事だったとき、なぜかを一言で。A さんがどこまで進んでいたかで決まる */
function whySafe(program: Program, gap: number) {
  if (gap === 0) return 'A さんが始める前なので、2人が順番に並んだのと同じです。'
  const world = createWorld(program, 2)
  for (let i = 0; i < gap && !world.walkers[0].done; i++) advance(program, world, 0)
  if (world.walkers[0].done) return 'A さんが終わったあとなので、2人が順番に並んだのと同じです。'
  if (JSON.stringify(world.db) !== JSON.stringify(program.db))
    return 'A さんがもう DB を書きかえていたので、B さんは書きかえたあとの DB を読みました。'
  return 'A さんが、B さんが書いたあとの DB を読み直しました。'
}

/* 7. 持ち帰るのは、質問ひとつ */
function chapterEnding() {
  mission.textContent = MISSION.ending
  shop.hidden = true
  track.hidden = true
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

addEventListener('resize', () => stage?.relayout())
flow.go(0)
