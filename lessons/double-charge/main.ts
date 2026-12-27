import { $, calm, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { AUTO, OPS, REBUY, RETRY, serve, timeline, toRequests, yen, type Act, type Handled, type Req, type Rule, type Send } from './pay.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const askLine = $('#ask')
const panel = $('.panel')
const lanes = $('#lanes')
const ops = $('#ops')
const ending = $('#ending')

/** 1コマを見せる長さ。動きを減らしているときは短くする(待ち時間を長くしない。W31) */
const beat = () => (calm ? 140 : 480)

addTerms({
  server: {
    title: 'サーバー',
    body: '<p>リクエストが届くのを待ち、届いたら処理をしてレスポンスを返すプログラムです(それが動く機械もこう呼びます)。ここでは、お店の支払いを受け付けて、カードに請求します。</p>',
  },
  request: {
    title: 'リクエスト',
    body: '<p>スマホのアプリからサーバーへ送る依頼です。支払いなら「この本を1冊、1,800円で買います」という中身が入っています。</p>',
  },
  response: {
    title: 'レスポンス',
    body: '<p>サーバーからスマホへ戻る返事です。アプリはこれを受け取って、はじめて「支払い完了」と出せます。途中で通信が切れると届きません。</p>',
  },
  double: {
    title: '二重決済',
    body: '<p>1回の買い物のつもりで、2回お金を払ってしまうことです。同じリクエストを2回送ってしまうこと(二重送信)から起きます。</p>',
  },
  key: {
    title: '受付番号',
    body: '<p>買い物1回ごとにアプリが作る番号です。送り直すときは同じ番号を、新しい買い物には新しい番号を付けます。</p><p>実際には「冪等キー」と呼ばれ、まず重ならない長い文字の列を使います。この絵では、見やすい短い数字にしました。</p>',
  },
  memo: {
    title: '控え',
    body: '<p>サーバーが、受付番号ごとに、そのリクエストを処理した結果を残しておくものです。同じ番号が届いたら、もう一度処理せずに、ここにある結果を返します。</p>',
  },
  retry: {
    title: '自動の再試行',
    body: '<p>返事が来ないときに、アプリのプログラムが人の操作なしに、同じリクエストをもう一度送ることです。リトライとも呼びます。通信は途中で切れることがあるので、多くのアプリに入っています。</p>',
  },
  idem: {
    title: '冪等(べきとう)',
    body: '<p>同じ処理を何回しても、1回したときと同じ結果になることです。もとは数学の言葉です。</p><p>大事なのはサーバーのデータが1回分のままであることで、2回目のレスポンスの文まで同じとは限りません。</p>',
  },
})

/** 場面ごとの、上の文。全部を先に渡して、文の場所の高さをそろえる。行数が変わっても、下の絵が上下に動かない(W37) */
const MISSION = {
  pay: `ネットのお店で 1,800円の本を1冊買います。「支払う」を押すと、支払いの${term('request', 'リクエスト')}を${term('server', 'サーバー')}へ送り、返事の${term('response', 'レスポンス')}を待ちます。`,
  again: '画面には「もう一度お試しください」と出ています。もう一度「支払う」を押すと、請求はどうなるでしょうか？',
  server: 'サーバーの側から見てみます。上は返事が来ずにもう一度押した人、下は友だちの分も買おうともう1冊買った人です。',
  key: `アプリが買い物1回ごとに${term('key', '受付番号')}を作り、リクエストに付けて送るようにしました。送り直すときは同じ番号を付けます。`,
  button: '押したらすぐに「支払う」を押せなくするアプリもあります。受付番号は付けていません。',
  buttonKey: '今度は、ボタンを押せなくしたうえで、受付番号も付けて送ります。',
  op0: `何回受けても、1回受けたときと同じ結果になる処理を${term('idem', '冪等(べきとう)')}といいます。受付番号は、支払いを冪等にするための工夫です。`,
  op1: 'ほかのリクエストでも確かめます。',
  op2: 'もう1つ確かめます。',
  ending: 'お金や送信の処理を見かけたら、こう聞いてみましょう。',
}
steadyText(mission, Object.values(MISSION))

const ASK = {
  server: '上は1回、下は2回の請求になる決まりは？',
  key: '上に届いた 5207 の2回目を、どうしますか？',
  button: 'これで2回払いは防げるでしょうか？',
  op: 'このリクエストが2回届いたら、どうなるでしょうか？',
}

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
/** 動いているあいだは、答えのボタンを消さずに押せなくする */
const lockControls = () => controls.querySelectorAll('button').forEach((b) => (b.disabled = true))
/** ボタンのすぐ上の短い問い(40字まで) */
function ask(text: string) {
  askLine.textContent = text
  askLine.hidden = !text
}
/** 理由や結果を、変わった絵のすぐ下に出す(W34)。下に貼りついた操作の裏に隠れたときだけ、隠れた分だけ送る(W27) */
function say(html: string) {
  closeTerms()
  voice.innerHTML = html
  revealAbove(voice, panel)
}

/* ---------- スマホとサーバーのやりとり(1つの場合を1列で見せる) ---------- */

type Phone = 'idle' | 'busy' | 'error' | 'done' | 'fail'
const PHONE: Record<Phone, [string, string]> = {
  idle: ['支払う', ''],
  busy: ['処理中…', ''],
  error: ['通信エラー', 'もう一度お試しください'],
  done: ['支払い完了', ''],
  fail: ['支払い失敗', ''],
}
const ACT: Record<Act | 'pending', string> = {
  charged: '請求した',
  skipped: '請求しなかった',
  replayed: '控えの結果を返した',
  refused: 'エラーを返した',
  pending: 'どうする？',
}
const NUMBERS = ['①', '②']

class Lane {
  el: HTMLElement
  want: number
  /** 押したらボタンを押せなくするアプリか */
  locked = false
  private total = 0
  constructor(setup: { story?: string; want: number }) {
    this.want = setup.want
    this.el = document.createElement('section')
    this.el.className = 'lane'
    this.el.setAttribute('aria-label', setup.story ?? 'あなたのスマホとサーバー')
    this.el.innerHTML = `
      <p class="lane-head"><span class="want">${setup.want}冊のつもり</span><span class="judge"></span></p>
      <div class="lane-body">
        <div class="phone">
          <p class="ph-label">スマホ</p>
          <p class="ph-state"><b></b><small></small></p>
          <p class="ph-tags"><span class="ph-key" hidden></span><span class="ph-auto">自動の再試行</span></p>
        </div>
        <div class="wire" aria-hidden="true">
          <span class="track go"></span><span class="track ret"></span>
          <span class="track-name go">リクエスト</span><span class="track-name ret">レスポンス</span>
          <span class="slip req" data-at="start"></span>
          <span class="slip res" data-at="end"></span>
          <span class="cut">✕ 途切れた</span>
        </div>
        <div class="server">
          <p class="sv-head"><span class="sv-title">サーバー</span><span class="total">請求 <b class="nb"></b></span></p>
          <ol class="rows" aria-label="サーバーに届いたリクエスト"></ol>
          <p class="memo" hidden><span class="memo-title">控え</span><span class="memo-list"></span></p>
        </div>
      </div>`
    this.reset()
  }

  private part(selector: string) {
    return $(selector, this.el)
  }

  /** 最初の状態に戻す */
  reset() {
    this.total = 0
    this.locked = false
    this.part('.rows').replaceChildren()
    this.part('.memo').hidden = true
    this.part('.memo-list').replaceChildren()
    this.part('.total b').textContent = yen(0)
    this.part('.ph-key').hidden = true
    this.part('.ph-auto').classList.remove('on')
    this.part('.cut').classList.remove('on')
    this.part('.req').classList.remove('on')
    this.part('.res').classList.remove('on')
    this.judge('', true)
    this.phone('idle')
  }

  phone(state: Phone) {
    const [main, sub] = PHONE[state]
    const box = this.part('.ph-state')
    box.dataset.state = state
    $('b', box).textContent = main
    // 押せなくしたボタンは、返事が来るまでも来たあとも押せないまま。そのあいだに届く2回目は、ボタンを通っていない
    $('small', box).textContent = this.locked && state !== 'idle' && !sub ? 'ボタンは押せません' : sub
  }

  /** アプリが受付番号を作る */
  showKey(key: string) {
    const tag = this.part('.ph-key')
    tag.hidden = false
    tag.innerHTML = `受付番号 <span class="nb">${key}</span>`
  }

  /** i 番目に届いたリクエストの行。なければ作る */
  row(i: number, req: Req, act: Act | 'pending' | 'none') {
    const rows = this.part('.rows')
    let row = rows.children[i] as HTMLElement | undefined
    if (!row) {
      row = document.createElement('li')
      row.className = 'row'
      // 受付番号があるときは、番号で見分けるので、届いた順の印の代わりに番号を出す
      const head = req.key ? `<span class="nb kno">${req.key}</span>` : `<span class="no">${NUMBERS[i]}</span>`
      row.innerHTML = `${head}<span class="what">本1冊 <span class="nb">${yen(req.price)}</span></span><span class="act"></span>`
      rows.append(row)
    }
    const tag = $('.act', row)
    tag.dataset.act = act
    tag.textContent = act === 'none' ? '' : ACT[act]
    return row
  }

  private memo(key: string, reply: Handled['reply']) {
    const memo = this.part('.memo')
    memo.hidden = false
    const list = this.part('.memo-list')
    let item = list.querySelector<HTMLElement>(`[data-key="${key}"]`)
    if (!item) {
      item = document.createElement('span')
      item.className = 'memo-item'
      item.dataset.key = key
      list.append(item)
    }
    item.innerHTML = `<span class="nb">${key}</span> ${reply === 'done' ? '完了' : 'エラー'}`
    return item
  }

  /** 届いたリクエストを処理した結果を、すぐに書く(場面の始めの状態を作るため) */
  settled(i: number, req: Req, h: Handled) {
    this.row(i, req, h.act)
    if (h.act === 'charged') {
      this.total += req.price
      this.part('.total b').textContent = yen(this.total)
      if (req.key) this.memo(req.key, h.reply)
    }
  }

  judge(text: string, ok: boolean) {
    const j = this.part('.judge')
    j.textContent = text
    j.classList.toggle('bad', !ok)
  }

  /** 請求の合計と、画面に出たことから、ねらいどおりかを書く */
  verdictBy(lastReply: Handled['reply']) {
    const right = this.total === this.want * 1800
    if (lastReply === 'error') this.judge('払えたのに「失敗」', false)
    else if (right) this.judge('ねらいどおり', true)
    else if (this.total > this.want * 1800) this.judge('2回払い', false)
    else this.judge('2冊目が払われていない', false)
  }

  /** 見えないまま、別の場所へ移す(動きを見せない) */
  private place(slip: HTMLElement, at: string) {
    slip.classList.add('warp')
    slip.dataset.at = at
    void slip.offsetWidth
    slip.classList.remove('warp')
  }

  /** リクエストが、スマホからサーバーへ下りていく */
  async deliver(s: Send, req: Req, alive: Alive) {
    if (s.by === 'auto') this.part('.ph-auto').classList.add('on')
    this.part('.cut').classList.remove('on')
    this.phone('busy')
    const slip = this.part('.req')
    this.place(slip, 'start')
    slip.textContent = req.key ?? ''
    slip.classList.add('on')
    if (!(await sleep(beat() * 0.5, alive))) return false
    slip.dataset.at = 'end'
    if (!(await sleep(beat(), alive))) return false
    slip.classList.remove('on')
    return true
  }

  /** サーバーが処理して、レスポンスがスマホへ上っていく。lost なら途中で途切れる */
  async process(i: number, req: Req, h: Handled, lost: boolean, alive: Alive) {
    const row = this.row(i, req, h.act)
    row.classList.add('fresh')
    if (h.act === 'charged') {
      this.total += req.price
      const sum = this.part('.total b')
      sum.textContent = yen(this.total)
      sum.classList.remove('up')
      void sum.offsetWidth
      sum.classList.add('up')
    }
    if (req.key && h.act === 'charged') this.memo(req.key, h.reply)
    if (req.key && h.act === 'replayed') this.memo(req.key, h.reply).classList.add('used')
    if (!(await sleep(beat(), alive))) return false
    row.classList.remove('fresh')
    const res = this.part('.res')
    this.place(res, 'end')
    res.textContent = h.reply === 'done' ? '完了' : 'エラー'
    res.classList.toggle('error', h.reply === 'error')
    res.classList.add('on')
    if (!(await sleep(beat() * 0.4, alive))) return false
    res.dataset.at = lost ? 'mid' : 'start'
    if (!(await sleep(beat(), alive))) return false
    res.classList.remove('on')
    if (lost) {
      this.part('.cut').classList.add('on')
      return true
    }
    this.phone(h.reply === 'done' ? 'done' : 'fail')
    return true
  }

  /** 1回分を送って、処理して、返す */
  async send(i: number, s: Send, req: Req, h: Handled, alive: Alive) {
    if (!(await this.deliver(s, req, alive))) return false
    return this.process(i, req, h, s.replyLost, alive)
  }

  /** 送ったものを順に全部。返事が途切れて人が押し直すときは、画面に「通信エラー」を出してから押す */
  async play(sends: Send[], reqs: Req[], rule: Rule, alive: Alive) {
    const { handled } = serve(rule, reqs)
    for (let i = 0; i < sends.length; i++) {
      if (!(await this.send(i, sends[i], reqs[i], handled[i], alive))) return false
      if (sends[i].replyLost && sends[i + 1]?.by === 'press') {
        this.phone('error')
        if (!(await sleep(beat() * 1.4, alive))) return false
      } else if (sends[i].replyLost) {
        if (!(await sleep(beat(), alive))) return false
      } else if (i < sends.length - 1 && !(await sleep(beat(), alive))) return false
    }
    this.verdictBy(handled.at(-1)!.reply)
    return true
  }
}

/** 列を並べる。2つのときは上下に重ねて、サーバーに届いた行を見比べる */
function laneSet(setups: { story?: string; want: number }[]) {
  lanes.hidden = false
  lanes.classList.toggle('two', setups.length > 1)
  const made = setups.map((s) => new Lane(s))
  lanes.replaceChildren(...made.map((l) => l.el))
  return made
}

const LEFT = { story: '返事が来ず、もう一度押した', want: 1 }
const RIGHT = { story: '友だちの分も、もう1冊買った', want: 2 }

/* ---------- 場面 ---------- */

/** 1. 支払ったのに、レスポンスが途切れる。もう一度押すと */
function scenePay(alive: Alive) {
  mission.innerHTML = MISSION.pay
  const [lane] = laneSet([{ want: 1 }])
  const reqs = toRequests(RETRY)
  const { handled } = serve('every', reqs)
  const choose = (right: boolean) => async () => {
    lockControls()
    say('')
    if (!(await lane.send(1, RETRY[1], reqs[1], handled[1], alive))) return
    lane.verdictBy('done')
    say(
      right
        ? `${verdict(true)}サーバーには、2回目も新しい支払いのリクエストに見えました。1冊のつもりが2回の請求になる${term('double', '二重決済')}です。`
        : `${verdict(false)}サーバーには、さっきの続きだとは分かりません。2回目も新しい支払いとして請求しました。`,
    )
    const go = { label: 'サーバーの側から見る', run: () => flow.next() }
    setControls(...(right ? [go] : [{ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go]))
  }
  setControls({
    label: '支払う',
    run: async () => {
      lockControls()
      if (!(await lane.send(0, RETRY[0], reqs[0], handled[0], alive))) return
      if (!(await sleep(beat(), alive))) return
      lane.phone('error')
      mission.innerHTML = MISSION.again
      setControls({ label: '1回分のまま', run: choose(false) }, { label: '2回分になる', run: choose(true) })
    },
  })
}

/** 2. サーバーには、送り直しも、もう1冊の買い物も、同じ中身に見える */
function sceneServer(alive: Alive) {
  mission.innerHTML = MISSION.server
  const [left, right] = laneSet([LEFT, RIGHT])
  const reqs = toRequests(RETRY)
  // 届いた中身だけを並べておく。サーバーに見えるのは、これだけ
  const arrived = () => {
    for (const lane of [left, right]) {
      lane.reset()
      reqs.forEach((r, i) => lane.row(i, r, 'none'))
      lane.phone('done')
    }
  }
  arrived()
  ask(ASK.server)
  let misses = 0
  const options = () =>
    setControls(
      { label: '届くたびに請求する', run: () => void tryRule('every') },
      { label: '同じ中身の2回目は請求しない', run: () => void tryRule('skipSame') },
      { label: '中身だけでは決められない', run: () => void conclude(false) },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void conclude(true) }] : []),
    )
  const tryRule = async (rule: Rule) => {
    lockControls()
    say('')
    left.reset()
    right.reset()
    const done = await Promise.all([left.play(RETRY, toRequests(RETRY), rule, alive), right.play(REBUY, toRequests(REBUY), rule, alive)])
    if (!done.every(Boolean)) return
    misses += 1
    say(
      rule === 'every'
        ? `${verdict(false)}下は合っていますが、上は1冊のつもりで2回払いになりました。`
        : `${verdict(false)}上は合っていますが、下は2冊買ったつもりなのに、2冊目の請求が抜けました。`,
    )
    options()
  }
  const conclude = async (reveal: boolean) => {
    lockControls()
    say('')
    arrived()
    for (let i = 0; i < reqs.length; i++) {
      for (const lane of [left, right]) $(`.row:nth-child(${i + 1})`, lane.el).classList.add('same')
      if (!(await sleep(beat(), alive))) return
    }
    left.judge('中身は下と同じ', true)
    right.judge('中身は上と同じ', true)
    say(
      `${reveal ? '答えは「中身だけでは決められない」です。' : verdict(true)}上も下も、サーバーに届いたのは同じ中身のリクエストです。中身を見るだけでは、送り直しか新しい買い物かを見分けられません。`,
    )
    ask('')
    setControls({ label: '受付番号を付けて送る', run: () => flow.next() })
  }
  options()
}

/** 3. 受付番号を付けると、サーバーは「さっきの続き」と分かる。2回目には、前の結果を返す */
function sceneKey(alive: Alive) {
  mission.innerHTML = MISSION.key
  const [left, right] = laneSet([LEFT, RIGHT])
  const leftReqs = toRequests(RETRY, ['5207'])
  const rightReqs = toRequests(REBUY, ['3141', '3142'])
  const setup = () => {
    left.reset()
    left.showKey('5207')
    left.settled(0, leftReqs[0], serve('keyReplay', leftReqs).handled[0])
    left.phone('busy')
    left.row(1, leftReqs[1], 'pending')
    right.reset()
    right.showKey('3142')
    serve('keyReplay', rightReqs).handled.forEach((h, i) => right.settled(i, rightReqs[i], h))
    right.phone('done')
    right.verdictBy('done')
  }
  setup()
  ask(ASK.key)
  let misses = 0
  const options = () =>
    setControls(
      { label: 'もう一度請求する', run: () => void choose('keyCharge') },
      { label: '請求せず、前の結果を返す', run: () => void choose('keyReplay') },
      { label: 'エラーを返す', run: () => void choose('keyError') },
      ...(misses ? [{ label: '答えを見る', style: 'quiet', run: () => void choose('keyReplay', true) }] : []),
    )
  const WHY: Partial<Record<Rule, string>> = {
    keyCharge: '番号を見ずに請求したので、2回払いです。受付番号は、サーバーが控えと見比べてはじめて役に立ちます。',
    keyReplay: `${term('memo', '控え')}にある 5207 の結果「完了」を、もう一度返しました。請求は1回のままで、画面にも「完了」が届きます。`,
    keyError: '請求は1回で済みましたが、画面は「失敗」です。払えていないと思って、別の方法で買い直すかもしれません。',
  }
  const choose = async (rule: Rule, reveal = false) => {
    lockControls()
    say('')
    setup()
    const h = serve(rule, leftReqs).handled[1]
    if (!(await left.process(1, leftReqs[1], h, false, alive))) return
    left.verdictBy(h.reply)
    const ok = rule === 'keyReplay'
    say(`${reveal ? '答えは「請求せず、前の結果を返す」です。' : verdict(ok)}${WHY[rule]}`)
    if (ok) ask('')
    if (ok) setControls({ label: 'ボタンを押せなくすれば？', run: () => flow.next() })
    else {
      misses += 1
      options()
    }
  }
  options()
}

/** 4. ボタンを押せなくしても、アプリの自動の再試行は送り直す */
function sceneButton(alive: Alive) {
  mission.innerHTML = MISSION.button
  const [lane] = laneSet([{ want: 1 }])
  ask(ASK.button)
  const choose = (right: boolean) => async () => {
    lockControls()
    say('')
    lane.reset()
    lane.locked = true
    if (!(await lane.play(AUTO, toRequests(AUTO), 'every', alive))) return
    say(
      `${verdict(right)}${right ? 'ボタンは押せませんでしたが' : 'ボタンを通らずに'}、アプリの${term('retry', '自動の再試行')}がもう一度送りました。再読み込みや別のタブから届くこともあります。`,
    )
    ask('')
    const go = { label: '受付番号も付けて送る', run: () => void withKey() }
    setControls(...(right ? [go] : [{ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go]))
  }
  const withKey = async () => {
    lockControls()
    say('')
    mission.innerHTML = MISSION.buttonKey
    lane.reset()
    lane.locked = true
    lane.showKey('5207')
    if (!(await lane.play(AUTO, toRequests(AUTO, ['5207']), 'keyReplay', alive))) return
    say('自動で送り直しても、請求は1回です。2回払いを防ぐのは、ボタンではなくサーバーの側の仕組みです。')
    setControls({ label: '次へ', run: () => flow.next() })
  }
  setControls({ label: '防げる', run: choose(false) }, { label: '防げない', run: choose(true) })
}

/** 5〜7. 2回届いたら、サーバーのデータはどうなるか */
function opScene(index: 0 | 1 | 2) {
  const text = [MISSION.op0, MISSION.op1, MISSION.op2][index]
  const why = [
    '足すたびに増えるので、2回届くと 500 になります。冪等ではないので、送り直しに備えて受付番号が要ります。',
    '2回目も「ゆう」にするだけなので、データは変わりません。冪等です。',
    '1回目で取り消し済みになり、2回目では何も変わりません。冪等です。',
  ][index]
  return (alive: Alive) => {
    const op = OPS[index]
    const values = timeline(op)
    mission.innerHTML = text
    ops.hidden = false
    $('#op-ask').textContent = op.ask
    const now = $('#op-now')
    const log = $('#op-log')
    const reqBox = $('#op-req')
    const fresh = () => {
      now.innerHTML = `${op.label} <span class="nb">${values[0]}</span>`
      log.replaceChildren()
      reqBox.classList.remove('hit')
    }
    fresh()
    ask(ASK.op)
    const choose = (same: boolean) => async () => {
      lockControls()
      say('')
      fresh()
      for (let n = 1; n <= 2; n++) {
        reqBox.classList.add('hit')
        if (!(await sleep(beat() * 0.7, alive))) return
        const changed = values[n] !== values[n - 1]
        now.innerHTML = `${op.label} <span class="nb">${values[n]}</span>`
        now.classList.toggle('changed', changed)
        const li = document.createElement('li')
        li.className = changed ? 'changed' : 'kept'
        li.innerHTML = `<span>${n}回目のあと</span> <b>${op.label} <span class="nb">${values[n]}</span></b>${changed ? '' : ' <small>変わらない</small>'}`
        log.append(li)
        reqBox.classList.remove('hit')
        if (!(await sleep(beat() * 0.7, alive))) return
      }
      const right = same === op.idempotent
      say(`${verdict(right)}${why}`)
      ask('')
      const go = { label: index < 2 ? '次のリクエスト' : 'まとめ', run: () => flow.next() }
      setControls(...(right ? [go] : [{ label: 'もう一度選ぶ', style: 'quiet', run: () => flow.go(flow.index) }, go]))
    }
    setControls({ label: '1回のときと同じ', run: choose(true) }, { label: '2回分になる', run: choose(false) })
  }
}

/** 8. 持ち帰る質問 */
function sceneEnding() {
  mission.textContent = MISSION.ending
  ending.hidden = false
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

const flow = createScenes([scenePay, sceneServer, sceneKey, sceneButton, opScene(0), opScene(1), opScene(2), sceneEnding], {
  onEnter: () => {
    closeTerms()
    voice.textContent = ''
    ask('')
    setControls()
    lanes.hidden = true
    lanes.replaceChildren()
    ops.hidden = true
    $('#op-now').classList.remove('changed')
    ending.hidden = true
    scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  },
})

flow.go(0)
