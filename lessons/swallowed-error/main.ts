import { $, calm } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { verdict } from '../../shared/verdict.ts'
import { ERROR_SCREEN, lines, logOnly, plain, run, swallowed, tellBoth, whoKnows, type Outcome, type Stmt, type Who } from './model.ts'

const mission = $('#mission')
const talk = $('#talk')
const stage = $('#stage')
const code = $('#code')
const base = $('#base')
const phone = $('#phone')
const memo = $('#memo')
const status = $('#status')
const db = $('#db')
const shelf = $('#shelf')
const log = $('#log')
const logCount = $('#log-count')
const logLines = $('#log-lines')
const userKnows = $('#user-knows')
const readerKnows = $('#reader-knows')
const token = $('#token')
const ending = $('#ending')
const voice = $('#voice')
const controls = $('#controls')

const MEMO = '牛乳を買う'
/** 1つの出来事を見せる間。動きを減らしているときは、形を動かさずに色だけ変えるので、短くする(W31) */
const step = () => (calm ? 160 : 650)

addTerms({
  db: {
    title: 'DB(データベース)',
    body: '<p>アプリのデータをしまっておく場所です。メモは、ここに入って、はじめて「保存された」ことになります。</p>',
  },
  server: {
    title: 'サーバー',
    body: '<p>アプリの頼みを受けて、裏で動いているコンピューターです。「保存」を押すと、頼みがサーバーに届き、このコードが動きます。</p>',
  },
  exception: {
    title: '失敗の知らせ(例外)',
    body: '<p>処理がうまくいかなかったときに、プログラムが投げる知らせです。投げられると、その下の行はとばされ、受け止める所(<code>catch</code>)まで飛びます。どこでも受け止められなければ、いちばん外側の土台まで届きます。</p>',
  },
  base: {
    title: '土台(フレームワーク)',
    body: '<p>このコードを呼び出して動かしている、いちばん外側の仕組みです。このアプリでは、受け止められなかった失敗を、記録に書いてから、エラーの画面を返すようにしてあります。</p>',
  },
  trycatch: {
    title: 'try と catch',
    body: '<p><code>try { }</code> の中で失敗の知らせが投げられたら、<code>catch { }</code> がそれを受け止めます。受け止めた知らせは、土台までは届きません。<code>catch</code> の中に書いたことをしてから、<code>catch</code> の次の行へ進みます。</p>',
  },
  log: {
    title: '記録(ログ)',
    body: '<p>プログラムが、何が起きたかを書き残す所です。使う人には見えません。作った人や、困りごとを調べる人が、あとから読みます。</p>',
  },
})

/* ---- 絵 ---- */

let lineEls: HTMLElement[] = []

/** コードを並べる。added の行は、新しく足した行として色を付ける */
function drawCode(program: Stmt[], added: string[] = []) {
  lineEls = lines(program).map((l) => {
    const row = document.createElement('div')
    row.className = `line${added.includes(l.text) ? ' added' : ''}`
    row.style.setProperty('--depth', String(l.depth))
    const text = document.createElement('code')
    text.textContent = l.text
    row.append(text)
    if (l.explain) {
      const more = document.createElement('details')
      more.className = 'explain'
      more.innerHTML = `<summary aria-label="この行の意味">?</summary><p></p>`
      $('p', more).textContent = l.explain
      row.append(more)
    }
    return row
  })
  code.replaceChildren(...lineEls)
}

/** 場面に入るたびに、絵を一から作り直す */
function resetPicture(o: { program: Stmt[]; added?: string[]; dbUp: boolean }) {
  drawCode(o.program, o.added)
  stage.hidden = false
  ending.hidden = true
  talk.hidden = true
  base.classList.remove('hit')
  phone.className = 'box phone'
  memo.textContent = MEMO
  db.className = `box db${o.dbUp ? '' : ' stopped'}`
  log.className = 'box log'
  shelf.replaceChildren()
  logLines.replaceChildren()
  logCount.textContent = '0件'
  clearRun()
}

/** 前の答えで動かした跡を消す */
function clearRun() {
  lineEls.forEach((l) => l.classList.remove('now', 'fail', 'skipped', 'caught'))
  status.className = 'status'
  status.textContent = ''
  userKnows.textContent = ''
  readerKnows.textContent = ''
  userKnows.className = readerKnows.className = 'knows'
  base.classList.remove('hit')
  shelf.querySelector('.missing')?.remove()
  ;[phone, db, log].forEach((b) => b.classList.remove('look'))
  // 記録は、場面に入ったときの分だけ残す
  logLines.querySelectorAll('.fresh').forEach((l) => l.remove())
  logCount.textContent = `${logLines.children.length}件`
  hideToken()
}

/** 知らせ(または保存するメモ)を、target の上に置く。動きを減らしているときは、動かさずにそこへ出す */
function moveToken(target: Element, kind: 'fail' | 'memo', where: 'right' | 'center' = 'center', jump = false) {
  const box = stage.getBoundingClientRect()
  const r = target.getBoundingClientRect()
  token.className = `token ${kind} on${jump ? ' jump' : ''}`
  token.textContent = kind === 'fail' ? '失敗' : MEMO
  const w = token.offsetWidth
  const h = token.offsetHeight
  const x = where === 'right' ? r.right - box.left - w - 30 : r.left - box.left + r.width / 2 - w / 2
  const y = r.top - box.top + r.height / 2 - h / 2
  token.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
}
/** 動かさずに、target の上へ出す(投げられた所、持ち出す所) */
function placeTokenNow(target: Element, kind: 'fail' | 'memo', where: 'right' | 'center' = 'center') {
  moveToken(target, kind, where, true)
  void token.offsetWidth
  token.classList.remove('jump')
}
const crushToken = () => token.classList.add('crushed')
function hideToken() {
  token.className = 'token'
  token.textContent = ''
}

const now = (line: number) => {
  lineEls.forEach((l) => l.classList.remove('now'))
  lineEls[line]?.classList.add('now')
}
function showStatus(text: string) {
  status.className = `status ${text === '保存しました' ? 'ok' : 'bad'}`
  status.textContent = text
}
/** 記録の1件。何が起きたかと、そのわけを、別の行に書く(小さい箱の中で、言葉の途中で折り返さないように) */
function addLog() {
  const row = document.createElement('span')
  row.className = 'fresh'
  const what = document.createElement('b')
  what.textContent = '保存に失敗'
  row.append(what, 'DB が止まっている')
  logLines.append(row)
  logCount.textContent = `${logLines.children.length}件`
}

/** 背の低い画面では、下の操作欄に絵の下のほうが隠れる。結果を見る箱が、操作欄の上に見えるところまで、最小限だけ動かす(W26、W27) */
function keepInView() {
  requestAnimationFrame(() => {
    if (stage.hidden) return
    const panel = document.querySelector('.panel')?.getBoundingClientRect().height ?? 0
    stage.style.scrollMarginBottom = `${Math.round(panel) + 8}px`
    stage.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
  })
}

/** 計算した出来事(model.ts)を、順に絵にする。途中で場面が変わったら false */
async function play(outcome: Outcome, alive: Alive) {
  clearRun()
  keepInView()
  for (const e of outcome.events) {
    switch (e.type) {
      case 'run':
        now(e.line)
        break
      case 'saved': {
        placeTokenNow(memo, 'memo')
        if (!(await sleep(calm ? 0 : 60, alive))) return false
        moveToken(shelf, 'memo')
        if (!(await sleep(step(), alive))) return false
        hideToken()
        const chip = document.createElement('span')
        chip.className = 'chip'
        chip.textContent = MEMO
        shelf.append(chip)
        continue
      }
      case 'fail':
        lineEls[e.line].classList.add('fail')
        placeTokenNow(lineEls[e.line], 'fail', 'right')
        break
      case 'skip':
        e.lines.forEach((l) => lineEls[l].classList.add('skipped'))
        continue
      case 'catch':
        now(e.line)
        lineEls[e.line].classList.add('caught')
        moveToken(lineEls[e.line], 'fail', 'right')
        break
      case 'drop':
        crushToken()
        break
      case 'log':
        now(e.line)
        moveToken(log, 'fail')
        if (!(await sleep(step(), alive))) return false
        hideToken()
        addLog()
        continue
      case 'show':
        now(e.line)
        showStatus(e.text)
        break
      case 'return':
        now(e.line)
        e.skipped.forEach((l) => lineEls[l].classList.add('skipped'))
        break
      case 'outer':
        e.skipped.forEach((l) => lineEls[l].classList.add('skipped'))
        lineEls.forEach((l) => l.classList.remove('now'))
        moveToken(base, 'fail')
        base.classList.add('hit')
        if (!(await sleep(step(), alive))) return false
        moveToken(log, 'fail')
        if (!(await sleep(step(), alive))) return false
        hideToken()
        addLog()
        showStatus(ERROR_SCREEN)
        break
    }
    if (!(await sleep(step(), alive))) return false
  }
  lineEls.forEach((l) => l.classList.remove('now'))
  if (!outcome.saved) {
    const missing = document.createElement('span')
    missing.className = 'chip missing'
    missing.textContent = 'Cさんのメモ: なし'
    shelf.append(missing)
  }
  return true
}

/** 失敗したとき、だれが気づけるかを、画面と記録の箱に出す */
function markWho(who: Who) {
  userKnows.textContent = who.user ? 'Cさん: 気づける' : 'Cさん: 気づけない'
  userKnows.className = `knows ${who.user ? 'yes' : 'no'}`
  readerKnows.textContent = who.reader ? '読む人: 気づける' : '読む人: 気づけない'
  readerKnows.className = `knows ${who.reader ? 'yes' : 'no'}`
}

/* ---- 下の操作 ---- */

interface Action { label: string; run: () => void; quiet?: boolean; disabled?: boolean }
function setControls(...actions: Action[]) {
  document.querySelectorAll('.panel .ask').forEach((a) => a.remove())
  controls.classList.toggle('many', actions.length > 3)
  controls.replaceChildren(
    ...actions.map((a) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = a.label
      if (a.quiet) b.className = 'quiet'
      b.disabled = Boolean(a.disabled)
      b.onclick = a.run
      return b
    }),
  )
  // 答えのあとに操作欄が高くなっても、結果の箱が隠れないように
  if (actions.length && voice.textContent) keepInView()
}
/** 操作のすぐ上に、ボタンの名前だけでは伝わらない問いを1行で */
function ask(text: string, ...actions: Action[]) {
  setControls(...actions)
  const p = document.createElement('p')
  p.className = 'ask'
  p.textContent = text
  controls.before(p)
}

function say(m: string, v = '') {
  closeTerms()
  mission.innerHTML = m
  voice.innerHTML = v
}

const flow = createScenes(
  [sceneSave, sceneStopped, sceneSwallowed, sceneThreeDays, (alive) => sceneWho(alive, logOnly), (alive) => sceneWho(alive, tellBoth), sceneEnding],
  {
    onEnter: () => {
      closeTerms()
      setControls()
      voice.textContent = ''
      scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    },
  },
)

/* 1. 保存のコードを読む */
function sceneSave(alive: Alive) {
  resetPicture({ program: plain, dbUp: true })
  say(`メモのアプリで「保存」を押すと、${term('server', 'サーバー')}でこの2行が動き、メモを${term('db', 'DB')}にしまいます。保存して、行ごとに何が起きるか見てみましょう。`)
  setControls({
    label: '保存する',
    run: async () => {
      setControls()
      voice.textContent = '保存しています…'
      if (!(await play(run(plain, true), alive))) return
      voice.textContent = ''
      setControls({ label: 'DB が止まった日へ', run: flow.next })
    },
  })
}

/* 2. 受け止めない失敗は、土台まで届く */
function sceneStopped(alive: Alive) {
  resetPicture({ program: plain, dbUp: false })
  say('ある日、DB が止まりました。同じコードで、Cさんがメモを保存します。')
  setControls({
    label: '保存する',
    run: async () => {
      setControls()
      voice.textContent = '保存しています…'
      const outcome = run(plain, false)
      if (!(await play(outcome, alive))) return
      markWho(whoKnows(outcome))
      voice.innerHTML = `1行目で${term('exception', '失敗の知らせ')}が投げられ、2行目はとばされて、${term('base', '土台')}まで届きました。止まった画面は困りますが、失敗は隠れていません。`
      setControls({ label: 'AI に直してもらう', run: flow.next })
    },
  })
}

/* 3. AI が「エラーが出ないように」した。画面に何が出るかを当てる */
function sceneSwallowed(alive: Alive) {
  resetPicture({ program: swallowed, added: ['try {', '} catch (error) {', '}'], dbUp: false })
  say(`エラーの画面が出ないように、AI がコードを直しました。足したのは、色の付いた${term('trycatch', 'try と catch')}の行です。`)
  talk.hidden = false
  talk.innerHTML = '<b>AI</b>エラーの画面が出ないようにしました。'
  let missed = false
  const outcome = run(swallowed, false)
  const reason = '知らせは catch で受け止められ、中に何も書いていないので、そのまま消えました。そして次の行へ進み、「保存しました」と出しました。'
  const choose = async (picked: string | null) => {
    setControls()
    voice.textContent = picked ? '保存しています…' : '答えの動きを見せます…'
    if (!(await play(outcome, alive))) return
    markWho(whoKnows(outcome))
    if (picked === '保存しました' || picked === null) {
      voice.innerHTML = `${picked ? verdict(true) : '答えは「保存しました」です。'}${reason}DB にメモは入っていません。`
      setControls({ label: '3日後へ', run: flow.next })
      return
    }
    missed = true
    voice.innerHTML = `${verdict(false)}${picked === ERROR_SCREEN ? '失敗は土台まで届きませんでした。' : ''}${reason}`
    offer()
  }
  const offer = () =>
    ask(
      '同じように DB が止まった日。Cさんの画面には、何が出ますか？',
      { label: 'エラーが起きました', run: () => void choose(ERROR_SCREEN) },
      { label: '保存しました', run: () => void choose('保存しました') },
      { label: '何も出ない', run: () => void choose('何も出ない') },
      ...(missed ? [{ label: '答えを見る', quiet: true, run: () => void choose(null) }] : []),
    )
  offer()
}

/* 4. 3日後。調べようとしても、手がかりがない */
function sceneThreeDays(alive: Alive) {
  resetPicture({ program: swallowed, dbUp: true })
  memo.textContent = 'メモ: 0件'
  // 3日間、ほかの人の保存はうまくいっていた。記録に残る失敗は0件
  for (const other of ['Aさん: 電池', 'Bさん: 卵']) {
    const chip = document.createElement('span')
    chip.className = 'chip'
    chip.textContent = other
    shelf.append(chip)
  }
  say(`AI が直してから3日。${term('log', '記録')}に残ったエラーは0件で、安定しているように見えます。そこへ、Cさんから連絡が来ました。`)
  talk.hidden = false
  talk.innerHTML = '<b>Cさん</b>「保存しました」と出たのに、メモがありません。'
  let missed = false
  const ANSWER = '記録からは分からない'
  const choose = async (picked: string | null) => {
    setControls()
    clearRun()
    voice.textContent = '記録と DB とコードを調べています…'
    // 調べる人が見られる所を、順に見る
    for (const box of [log, db]) {
      box.classList.add('look')
      if (!(await sleep(step(), alive))) return
    }
    const catchLine = lineEls.findIndex((l) => l.textContent?.startsWith('} catch'))
    lineEls[catchLine].classList.add('caught')
    readerKnows.textContent = '手がかりなし'
    readerKnows.className = 'knows no'
    const missing = document.createElement('span')
    missing.className = 'chip missing'
    missing.textContent = 'Cさんのメモ: なし'
    shelf.append(missing)
    if (!(await sleep(step(), alive))) return
    if (picked === ANSWER || picked === null) {
      voice.innerHTML = `${picked ? verdict(true) : `答えは「${ANSWER}」です。`}失敗は catch で捨てられて、記録にも DB にも残っていません。原因を調べることも、Cさんに説明することもできません。`
      setControls({ label: 'catch の中を読む', run: flow.next })
      return
    }
    missed = true
    voice.innerHTML =
      picked === 'DB が止まっていた'
        ? `${verdict(false)}前の場面を見たあなたは知っています。でも記録には何も残っていないので、3日後に調べる人は、そうだと言えません。`
        : `${verdict(false)}そう言える手がかりも、記録にはありません。分からないまま、Cさんのせいにしてしまいます。`
    offer()
  }
  const offer = () =>
    ask(
      'Cさんのメモが消えたわけを、調べて言えますか？',
      { label: 'DB が止まっていた', run: () => void choose('DB が止まっていた') },
      { label: 'Cさんが消した', run: () => void choose('Cさんが消した') },
      { label: ANSWER, run: () => void choose(ANSWER) },
      ...(missed ? [{ label: '答えを見る', quiet: true, run: () => void choose(null) }] : []),
    )
  offer()
}

/* 5・6. catch の中を読んで、だれが気づけるかを当てる */
const WHO: { label: string; who: Who }[] = [
  { label: 'だれも気づけない', who: { user: false, reader: false } },
  { label: 'Cさんだけ', who: { user: true, reader: false } },
  { label: '記録を読む人だけ', who: { user: false, reader: true } },
  { label: 'Cさんと、記録を読む人', who: { user: true, reader: true } },
]
const same = (a: Who, b: Who) => a.user === b.user && a.reader === b.reader

function sceneWho(alive: Alive, program: Stmt[]) {
  const added = program === logOnly ? ['log.error(error)'] : ['log.error(error)', 'show("保存できません")', 'return']
  resetPicture({ program, added, dbUp: false })
  say(
    program === logOnly
      ? `空だった catch の中に、${term('log', '記録')}に書く1行を足しました。DB は、また止まっています。`
      : 'さらに、Cさんに伝える行と、そこで終える行を足しました。DB は、また止まっています。',
  )
  const outcome = run(program, false)
  const truth = whoKnows(outcome)
  const answer = WHO.find((w) => same(w.who, truth))!
  let missed = false
  const why = () =>
    (outcome.screen === '保存しました'
      ? 'Cさんの画面には「保存しました」と出たので、Cさんはメモがあると思っています。'
      : `Cさんの画面には「${outcome.screen}」と出たので、Cさんは保存できなかったと分かります。`) +
    (outcome.log.length ? '記録には1件残ったので、あとから調べられます。' : '記録には何も残りませんでした。')
  const choose = async (picked: Who | null) => {
    setControls()
    voice.textContent = picked ? '保存しています…' : '答えの動きを見せます…'
    if (!(await play(outcome, alive))) return
    markWho(truth)
    if (picked === null || same(picked, truth)) {
      voice.innerHTML = `${picked ? verdict(true) : `答えは「${answer.label}」です。`}${why()}`
      setControls({ label: program === logOnly ? '次のコード' : 'まとめ', run: flow.next })
      return
    }
    missed = true
    voice.innerHTML = `${verdict(false)}${why()}`
    offer()
  }
  const offer = () =>
    ask(
      'DB が止まった日。失敗に気づけるのは、だれですか？',
      ...WHO.map((w) => ({ label: w.label, run: () => void choose(w.who) })),
      ...(missed ? [{ label: '答えを見る', quiet: true, run: () => void choose(null) }] : []),
    )
  offer()
}

/* 7. 持ち帰るのは、質問ひとつ */
function sceneEnding() {
  stage.hidden = true
  talk.hidden = true
  ending.hidden = false
  say('catch を見たら、こう聞いてください。')
  controls.innerHTML = '<a href="../../index.html">トップへもどる</a>'
}

addEventListener('resize', hideToken)
flow.go(0)
