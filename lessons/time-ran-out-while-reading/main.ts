import { $, calm, revealAbove, steadyText, stickyBar } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { dictionary, finger, leftAt, library, listener, maker, phoneCall, simulate, type Plan, type Policy, type Run } from './model.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const chart = $('#chart')
const setting = $('#setting')
const key = $('#key')
const ruler = $('#ruler')
const lanesBox = $('#lanes')
const ending = $('#ending')

addTerms({
  request: {
    title: 'リクエスト',
    body: '<p>ブラウザからサーバーに送る、お願いの知らせです。ページを開く、「次へ」や「送る」を押す、といったときに届きます。</p><p>画面を読んでいるあいだや、文字を打っているあいだは、ふつう何も届きません。</p>',
  },
  session: {
    title: 'セッション',
    body: '<p>ログインしてから、サーバーがその人を覚えているあいだのことです。セッションが続いていれば、ページを移ってもログインしたままでいられます。</p><p>最後のリクエストから決まった時間がたつと、サーバーはセッションを切ります(タイムアウト)。切れたあとに送ると、時間切れの画面が出ます。</p>',
  },
  reader: {
    title: '読み上げ',
    body: '<p>画面の文字を声で読む機能です(スクリーンリーダー)。目の見えにくい人などが使います。</p><p>聞き直したり、前後を行き来したりするので、目で読む人と同じ時間で終わるとは限りません。</p>',
  },
  logout: {
    title: 'ログアウト',
    body: '<p>自分でセッションを終わらせる操作です。共用のパソコンでは、席を立つ前にログアウトしないと、次の人がそのまま続きを使えてしまいます。</p><p>押し忘れる人がいるので、サーバーは何も届かない時間が続いたら、自分でセッションを切ります。</p>',
  },
})

/** 場面ごとの、何をするかの文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の帯が動かない(W37) */
const MISSION = {
  maker: `申し込みのフォームを作りました。サーバーは、最後の${term('request')}から10分たつと${term('session')}を切ります。作った人が、自分で申し込んでみます。`,
  people: `同じフォームを、ほかの人も使います。辞書を引きながら読む人は、注意事項を読み終えるのに12分かかります。読んでいるあいだに、どうなるでしょうか？`,
  library: `図書館のパソコンで申し込んだ人が、${term('logout')}せずに席を立ちました。12分後に次の人が座ります。15分で切る設定に延ばすと、次の人には何が見えるでしょうか？`,
  fix: '10分で切る設定は変えずに、指が動かしにくい人も間に合うようにします。どうしますか？',
  phone: '指が動かしにくい人が、入力の途中で電話に出ます。書いた分が消える作りと、残す作りで比べます。',
  ending: '作る人に、これを聞いてみてください。',
}
steadyText(mission, Object.values(MISSION))

/* ---------- 操作の欄 ---------- */

interface Action {
  label: string
  run(): void
  style?: string
  disabled?: boolean
}
function setControls(...actions: Action[]) {
  controls.replaceChildren(
    ...actions.map(({ label, run, style = '', disabled = false }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      b.className = style
      b.disabled = disabled
      b.onclick = run
      return b
    }),
  )
}
/** 答えの理由や結果を、帯のすぐ下に要点だけ出す。操作欄の裏に隠れる分だけ送る(W34) */
const say = (html: string) => {
  closeTerms()
  voice.innerHTML = html
  const bar = stickyBar()
  if (html && bar) revealAbove(voice, bar)
}

/* ---------- 時間の帯 ---------- */

const PERSON =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5" r="3" fill="currentColor"/><path d="M2.5 15c.4-3.6 2.7-5.5 5.5-5.5s5.1 1.9 5.5 5.5z" fill="currentColor"/></svg>'
const SERVER =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="1.5" width="12" height="5.5" rx="1.2" fill="currentColor"/><rect x="2" y="9" width="12" height="5.5" rx="1.2" fill="currentColor"/><circle cx="11.3" cy="4.2" r="1" fill="#fff"/><circle cx="11.3" cy="11.7" r="1" fill="#fff"/></svg>'

interface Lane {
  run: Run
  badge: HTMLElement
  clock: HTMLElement
  person: HTMLElement
  server: HTMLElement
}
let lanes: Lane[] = []
let range = 16

const fmt = (m: number) => (Number.isInteger(m) ? `${m}` : m.toFixed(1))
const pct = (m: number) => `${Math.max(0, Math.min(100, (m / range) * 100)).toFixed(2)}%`
const span = (from: number, to: number) => `left:${pct(from)};width:calc(${pct(to)} - ${pct(from)})`

/** 設定の札。サーバーがどう切るかと、足した仕組み */
function describe(policy: Policy) {
  const lines = [`何も届かないまま${policy.limit}分で切る`]
  if (policy.warnBefore) lines.push(`切れる${policy.warnBefore}分前に知らせる`)
  if (policy.keepAlive) lines.push(`開いているあいだ、${policy.keepAlive}分ごとに自動で延ばす`)
  if (policy.clock) lines.push('画面に残り時間を出す')
  if (policy.keepDraft) lines.push('切れても、書いた分を残す')
  return lines
}

/** 場面の帯を組み立てる。人ごとの名前の行と、2段の帯。中身は draw で今の時刻まで描く */
function build(plans: Plan[], policies: Policy[], to: number, legend: string[], choices: Policy[] = policies) {
  range = to
  chart.hidden = false
  setRule(policies[0])
  // 答えで設定の行が増えても、下の帯が動かないように、いちばん多い行の数の高さを取っておく(W37)
  setting.style.minHeight = `${(Math.max(...choices.map((c) => describe(c).length)) + 1) * 1.45}em`
  key.innerHTML = legend.map((k) => `<span><i class="tr-sw tr-k-${k}"></i>${KEY_NAME[k]}</span>`).join('')
  const ticks: string[] = []
  // 目盛りの文字は、左はしでは右へ、右はしでは左へ寄せて、帯の外にはみ出さないようにする
  for (let m = 0; m <= range; m += 5) ticks.push(`<span style="left:${pct(m)};translate:-${Math.round((m / range) * 100)}% 0">${m}${m + 5 > range ? '分' : ''}</span>`)
  ruler.innerHTML = `<b class="tr-nowtag" id="nowtag"></b><div class="tr-ticks">${ticks.join('')}</div>`
  lanesBox.replaceChildren()
  lanes = plans.map((plan, i) => {
    const lane = document.createElement('div')
    lane.className = 'tr-lane'
    lane.setAttribute('role', 'group')
    lane.setAttribute('aria-label', plan.who)
    lane.innerHTML = `<p class="tr-who"><span class="tr-name">${plan.who}</span><b class="tr-clock" hidden></b><b class="tr-badge"></b></p>
      <div class="tr-row" aria-hidden="true">${PERSON}<div class="tr-bar tr-person"></div></div>
      <div class="tr-row" aria-hidden="true">${SERVER}<div class="tr-bar tr-server"></div></div>`
    lanesBox.append(lane)
    return { run: simulate(plan, policies[i] ?? policies[0]), badge: $('.tr-badge', lane), clock: $('.tr-clock', lane), person: $('.tr-person', lane), server: $('.tr-server', lane) }
  })
}
const KEY_NAME: Record<string, string> = {
  read: '読む',
  type: '入力',
  away: '電話',
  left: '席を立った',
  other: '次の人',
  req: 'リクエスト',
  life: 'セッション',
  warn: '知らせ',
}
function setRule(policy: Policy) {
  setting.innerHTML = `<span class="tr-setname">サーバーの設定</span>${describe(policy)
    .map((l) => `<span class="tr-setline">${l}</span>`)
    .join('')}`
}
/** 同じ人で、設定だけを変えて計算し直す */
function reset(policy: Policy, plans = lanes.map((l) => l.run.plan)) {
  setRule(policy)
  lanes.forEach((l, i) => (l.run = simulate(plans[i], policy)))
}

/** 時刻 t までを描く */
function draw(t: number) {
  const tag = document.getElementById('nowtag')
  if (tag) {
    tag.textContent = `${fmt(Math.floor(t))}分`
    tag.style.left = pct(t)
    tag.style.translate = `-${Math.round(Math.min(1, t / range) * 100)}% 0`
  }
  for (const lane of lanes) drawLane(lane, t)
}
function drawLane({ run, badge, clock, person, server }: Lane, t: number) {
  const { plan, policy } = run
  const end = Math.min(t, plan.until)
  const now = `<i class="tr-now" style="left:${pct(t)}"></i>`
  // 上の段: 人のしていること。消えた分は、時間切れが分かってから斜線にする
  const acts = plan.acts
    .filter((a) => a.from < end)
    .map((a) => `<i class="tr-seg tr-${a.kind}" style="${span(a.from, Math.min(a.to, end))}"></i>`)
  const lost = run.lost && run.failAt !== undefined && t >= run.failAt ? `<i class="tr-seg tr-lost" style="${span(run.lost.from, run.lost.to)}"></i>` : ''
  const marks: string[] = []
  for (const w of run.warnings) if (t >= w.at) marks.push(`<i class="tr-bell${w.answered ? ' tr-answered' : ''}" style="left:${pct(w.at)}"></i>`)
  if (run.failAt !== undefined && t >= run.failAt) marks.push(`<i class="tr-mark tr-failmark" style="left:${pct(run.failAt)}">✕</i>`)
  if (run.doneAt !== undefined && t >= run.doneAt) marks.push(`<i class="tr-mark tr-donemark" style="left:${pct(run.doneAt)}">✓</i>`)
  person.innerHTML = acts.join('') + lost + marks.join('') + now
  // 下の段: セッションが続いた長さ。今続いているものは、切れる時刻までを薄く描く(サーバーが知っている残り)
  const life: string[] = []
  for (const l of run.life) {
    if (l.from > t) continue
    const upto = Math.min(t, l.to)
    life.push(`<i class="tr-seg tr-life" style="${span(l.from, upto)}"></i>`)
    const current = l.from <= t && (t < l.to || (!l.cut && t >= plan.until && t <= l.to + 0.001))
    if (current && t <= plan.until) life.push(`<i class="tr-seg tr-rest" style="${span(t, Math.min(l.from + policy.limit, range))}"></i>`)
    if (l.cut && t >= l.to) life.push(`<i class="tr-mark tr-cut" style="left:${pct(l.to)}">✕</i>`)
  }
  const reqs = run.requests.filter((q) => q.at <= t).map((q) => `<i class="tr-req${q.ok ? '' : ' tr-refused'}${q.kind === 'auto' ? ' tr-auto' : ''}" style="left:${pct(q.at)}"></i>`)
  server.innerHTML = life.join('') + reqs.join('') + now
  // 名前の行の札。起きたあとにだけ出す(W07)
  let text = ''
  let good = true
  if (run.doneAt !== undefined && t >= run.doneAt) text = `${fmt(run.doneAt)}分で申し込めた`
  if (run.failAt !== undefined && t >= run.failAt && (run.doneAt === undefined || t < run.doneAt)) {
    text = `${fmt(run.failAt)}分で時間切れ`
    good = false
  }
  if (plan.nextSeat !== undefined && t >= plan.nextSeat) {
    text = run.exposed ? '次の人に住所が見えた' : '次の人にはログイン画面'
    good = !run.exposed
  }
  badge.textContent = text
  badge.className = `tr-badge${text ? (good ? ' tr-good' : ' tr-bad') : ''}`
  // 画面に残り時間を出す設定のときだけ、その人の画面の残り時間
  clock.hidden = !policy.clock || t >= plan.until || (run.doneAt !== undefined && t >= run.doneAt)
  if (!clock.hidden) clock.textContent = `画面: 残り${Math.ceil(leftAt(run, t))}分`
}

/** 時間を from から to まで進めて見せる。出来事のところでは少し止まる。動きを減らしているときは、すぐに終わりを描く(W31) */
async function play(from: number, to: number, alive: Alive) {
  if (calm) {
    draw(to)
    return alive()
  }
  const events = new Set<number>()
  for (const { run } of lanes) {
    for (const l of run.life) if (l.cut) events.add(l.to)
    for (const w of run.warnings) events.add(w.at)
    if (run.failAt !== undefined) events.add(run.failAt)
    if (run.doneAt !== undefined) events.add(run.doneAt)
    if (run.plan.nextSeat !== undefined) events.add(run.plan.nextSeat)
  }
  const step = 0.25
  for (let t = from; t <= to + 1e-9; t += step) {
    draw(t)
    const hit = [...events].some((e) => e > t - step / 2 && e <= t + step / 2)
    if (!(await sleep(hit ? 420 : 40, alive))) return false
  }
  draw(to)
  return alive()
}

/* ---------- 問い ---------- */

interface Choice {
  label: string
  right: boolean
  why: string
  play(alive: Alive): Promise<boolean>
}
/** 答えのボタンは、動いているあいだも消さずに押せなくするだけ。答えると、ボタンの上の帯が動き、すぐ下に ○× と理由が出る */
function ask(alive: Alive, choices: Choice[], next: { label: string; afterWrong: boolean }, style = '') {
  let forward = false
  let missed = false
  const render = (busy: boolean) =>
    setControls(
      ...choices.map((c) => ({ label: c.label, run: () => void pick(c), style, disabled: busy })),
      ...(missed && !forward ? [{ label: '答えを見る', run: () => void pick(choices.find((c) => c.right)!, true), style: 'tr-quiet', disabled: busy }] : []),
      ...(forward ? [{ label: next.label, run: () => flow.next(), style: 'tr-go', disabled: busy }] : []),
    )
  const pick = async (c: Choice, reveal = false) => {
    say('')
    render(true)
    if (!(await c.play(alive))) return
    say(reveal ? `答えは「${c.label}」です。${c.why}` : `${verdict(c.right)}${c.why}`)
    if (c.right || reveal || next.afterWrong) forward = true
    else missed = true
    render(false)
  }
  render(false)
}

/* ---------- 場面 ---------- */

const TEN: Policy = { limit: 10 }

/** 1. 作った人が自分で試す。3分で終わり、届くリクエストは3回だけ */
function sceneMaker(alive: Alive) {
  mission.innerHTML = MISSION.maker
  build([maker], [TEN], 16, ['read', 'type', 'req', 'life'])
  draw(0)
  setControls({
    label: '申し込んでみる',
    run: async () => {
      setControls({ label: '申し込んでみる', run: () => {}, disabled: true })
      if (!(await play(0, 4, alive))) return
      say('3分で申し込めました。サーバーに届いたリクエストは、開く、次へ、送るの3回だけです。')
      setControls({ label: 'ほかの人も使う', run: () => flow.next(), style: 'tr-go' })
    },
  })
}

/** 2. 読んでいるあいだも、打っているあいだも、サーバーには何も届かない */
function scenePeople(alive: Alive) {
  mission.innerHTML = MISSION.people
  build([maker, dictionary, listener, finger], [TEN], 16, ['read', 'type', 'req', 'life'])
  // 読み上げの補足は、帯の名前から開ける
  const name = lanesBox.querySelectorAll('.tr-name')[2]
  if (name) name.innerHTML = `${term('reader')}で聞く人`
  draw(0)
  const why = '読んでいることも打っていることも、サーバーには届きません。最後のリクエストから10分で切れ、次に押したときに時間切れの画面が出ました。'
  const run = (a: Alive) => play(0, 16, a)
  ask(alive, [
    { label: '読んでいるあいだは切れない', right: false, why, play: run },
    { label: '読んでいても10分で切れる', right: true, why, play: run },
  ], { label: '時間を延ばしたら？', afterWrong: true })
}

/** 3. 延ばすと、ゆっくりの人は間に合うが、置き忘れたログインが次の人に見える */
function sceneLibrary(alive: Alive) {
  mission.innerHTML = MISSION.library
  build([finger, library], [TEN], 18, ['read', 'type', 'left', 'other', 'req', 'life'], [TEN, { limit: 15 }])
  // 始めは、今の10分の設定で、最後まで進めた形を見せる
  draw(18)
  const why = '次の人が座ったときもセッションが続いていて、前の人の住所が見えました。サーバーには、読んでいる人も席を立った人も、同じ「何も届かない」に見えます。'
  const longer = async (a: Alive) => {
    reset({ limit: 15 })
    return play(0, 18, a)
  }
  ask(alive, [
    { label: 'ログインの画面', right: false, why, play: longer },
    { label: '前の人の申し込み内容', right: true, why, play: longer },
  ], { label: 'ほかの手を考える', afterWrong: true })
}

/** 4. 10分のまま、その場にいる人だけが延ばせるようにする */
function sceneFix(alive: Alive) {
  mission.textContent = MISSION.fix
  const policies: Policy[] = [{ limit: 10, clock: true }, { limit: 10, keepAlive: 2 }, { limit: 10, warnBefore: 2 }]
  build([finger, library], [TEN], 18, ['read', 'type', 'left', 'other', 'req', 'life', 'warn'], policies)
  draw(0)
  const with_ = (policy: Policy) => async (a: Alive) => {
    reset(policy)
    return play(0, 18, a)
  }
  ask(
    alive,
    [
      { label: '画面に残り時間を出す', right: false, why: '残り時間が見えても延ばす方法がないので、指が動かしにくい人は入力の途中で切れました。', play: with_(policies[0]) },
      { label: '開いているあいだ、自動で延ばす', right: false, why: '指が動かしにくい人は間に合いましたが、席を立ったあとも延び続け、次の人に住所が見えました。', play: with_(policies[1]) },
      { label: '切れる前に知らせ、押せば延ばす', right: true, why: '「続ける」を押せるのは、その場にいる人だけです。指が動かしにくい人は延ばせて、席を立った人は何も届かないまま10分たって切れました。', play: with_(policies[2]) },
    ],
    { label: '知らせに気づけなかったら？', afterWrong: false },
    'tr-full',
  )
}

/** 5. 知らせに気づけなくても、書いた分が残れば、やり直すのはログインだけ */
function scenePhone(alive: Alive) {
  mission.textContent = MISSION.phone
  const warn: Policy = { limit: 10, warnBefore: 2 }
  build([phoneCall(false), phoneCall(true)], [warn, { ...warn, keepDraft: true }], 30, ['read', 'type', 'away', 'req', 'life', 'warn'])
  draw(0)
  setControls({
    label: '電話に出る',
    run: async () => {
      setControls({ label: '電話に出る', run: () => {}, disabled: true })
      if (!(await play(0, 13, alive))) return
      say('知らせは電話のあいだに出たので、だれも押せないまま切れました。')
      setControls({ label: 'ログインし直す', run: () => void again() })
    },
  })
  const again = async () => {
    say('')
    setControls({ label: 'ログインし直す', run: () => {}, disabled: true })
    if (!(await play(13, 30, alive))) return
    say('書いた分が残っていれば、ログインして続きを打つだけです。消える作りでは、注意事項から読み直しました。')
    setControls({ label: 'まとめ', run: () => flow.next(), style: 'tr-go' })
  }
}

/** 6. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([sceneMaker, scenePeople, sceneLibrary, sceneFix, scenePhone, sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    setControls()
    chart.hidden = true
    lanesBox.replaceChildren()
    lanes = []
    ending.hidden = true
  },
})

flow.go(0)
