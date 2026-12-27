import { $, calm, el, revealAbove, steadyText } from '../../shared/dom.ts'
import { createScenes, sleep, type Alive } from '../../shared/scenes.ts'
import { verdict } from '../../shared/verdict.ts'
import { addTerms, closeTerms, term } from '../../shared/terms.ts'
import { applyEdits, EDITS, fixSnippet, MAX_POINT, PAGES, rank, SHOP_PAGE, SIGNALS, total, type Edit, type Page, type Signal } from './sim.ts'

const mission = $('#mission')
const voice = $('#voice')
const controls = $('#controls')
const search = $('#search')
const legend = $('#legend')
const results = $('#results')
const opened = $('#opened')
const pair = $('#pair')
const ending = $('#ending')
const more = $<HTMLDetailsElement>('#more')
const panel = $('.panel')

/* ---- 言葉 ---- */

addTerms({
  engine: {
    title: '検索エンジン',
    body: '<p>言葉を入れると、ネットの中から合いそうなページを探して、順番に並べて見せる仕組みです。検索のサービスの中で動いています。</p><p>並べる順番(検索順位)は、検索の会社が決めた点の付け方で決まります。上に出るページほど、多くの人に読まれます。</p>',
  },
  link: {
    title: 'リンク(紹介)',
    body: '<p>ほかのページへ飛べるようにした文字や絵です。たくさんのページからリンクされているページは、「ほかから紹介されている」と見なされて、点が上がります。</p><p>紹介した人が、中身を確かめたとはかぎりません。</p>',
  },
  basis: {
    title: '根拠',
    body: '<p>そう言える理由や、そのもとになった調べのことです。「1週間で治る」と言うなら、何人で試して、どう確かめたのかが要ります。</p>',
  },
  seo: {
    title: 'SEO',
    body: '<p>検索で上に出るように、ページの書き方や作りを工夫することです。英語の Search Engine Optimization(検索エンジン最適化)の頭文字です。</p><p>読む人のためにもなる工夫が多いですが、中身の正しさとは関係なく、上に出るためだけに使うこともできます。</p>',
  },
  owner: {
    title: '運営者',
    body: '<p>そのサイトを持って、動かしている会社や人です。ページのいちばん下や、「このサイトについて」「会社概要」のページに書いてあることが多いです。</p><p>どこにも書いていないサイトもあります。それも1つの手がかりです。</p>',
  },
})

/* ---- 検索の結果と、点 ---- */

const SIGNAL_NAME: Record<Signal, string> = { words: '言葉が合う', links: '紹介', easy: '読みやすい', fresh: '新しい' }
/** 点の棒の長さ。4つの手がかりが全部いちばん上のとき、棒がいっぱいになる */
const FULL = SIGNALS.length * MAX_POINT

legend.innerHTML = `${SIGNALS.map((k) => `<span class="key"><i class="sw ${k}" aria-hidden="true"></i>${k === 'links' ? term('link', '紹介(リンク)') : SIGNAL_NAME[k]}</span>`).join('')}<span class="key"><i class="sw truth" aria-hidden="true"></i>正しさ(点にしない)</span>`

interface Look {
  /** 光らせるページ */
  focus?: Page['id']
  /** 題名の下の説明を出すページ */
  snippet?: Page['id']
  /** 上がった手がかり */
  grew?: { id: Page['id']; signal: Signal }
}
let pages: Page[] = PAGES

/** 結果を、点の高い順に並べ直して描く。順番が変わったときは、前の場所からすべらせる(動きを減らしているときは、色の変化だけ) */
function drawResults(next: Page[], look: Look = {}) {
  const before = new Map([...results.children].map((li) => [(li as HTMLElement).dataset.id, li.getBoundingClientRect().top]))
  const was = new Map(pages.map((p) => [p.id, p.scores]))
  pages = next
  results.innerHTML = rank(pages)
    .map((p, i) => {
      const segs = SIGNALS.map((k) => `<i class="seg ${k}${look.grew?.id === p.id && look.grew.signal === k ? ' grew' : ''}" style="width:${(p.scores[k] / FULL) * 100}%"></i>`).join('')
      const said = SIGNALS.map((k) => `${SIGNAL_NAME[k]} ${p.scores[k]}`).join('、')
      return `<li class="result${look.focus === p.id ? ' focus' : ''}" data-id="${p.id}">
        <span class="place" aria-hidden="true">${i + 1}</span>
        <span class="visually-hidden">${i + 1}番目。</span>
        <span class="site">${p.site}</span>
        <b class="title">${p.title}</b>
        ${look.snippet === p.id ? `<span class="snippet" id="snippet-${p.id}">${p.snippet}</span>` : ''}
        <span class="score"><span class="bar" aria-hidden="true">${segs}</span><span class="sum">${total(p.scores)}点</span><span class="truth" aria-hidden="true">正しさ —</span>
          <span class="visually-hidden">点は、${said}、合計 ${total(p.scores)}点。正しさは点にしていません。</span></span>
      </li>`
    })
    .join('')
  if (calm) return
  // 上がった点の棒は、前の長さからのばす
  const grew = look.grew && results.querySelector<HTMLElement>(`[data-id=${look.grew.id}] .seg.grew`)
  const old = look.grew && was.get(look.grew.id)?.[look.grew.signal]
  if (grew && look.grew && old !== undefined) grew.animate([{ width: `${(old / FULL) * 100}%` }, { width: grew.style.width }], { duration: 450, easing: 'ease-out' })
  for (const li of results.children) {
    const from = before.get((li as HTMLElement).dataset.id)
    if (from === undefined) continue
    const dy = from - li.getBoundingClientRect().top
    if (Math.abs(dy) > 1) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 450, easing: 'ease-out' })
  }
}
/** 点を見せるか(はじめは隠しておき、場所だけ取っておく) */
const showScores = (on: boolean) => search.classList.toggle('scored', on)

/* ---- 操作 ---- */

interface Action { label: string; run: () => void; quiet?: boolean; wide?: boolean; pressed?: boolean; disabled?: boolean }
/** 主な操作は、見ている結果のすぐ下に続けて置く(W35)。ask は、ボタンだけでは選ぶものが分からないときに、すぐ上に置く短い問い */
function setControls(actions: Action[], ask = '') {
  controls.replaceChildren(
    ...(ask ? [el('p', 'ask', ask)] : []),
    ...actions.map(({ label, run, quiet, wide, pressed, disabled }) => {
      const b = el('button', `${quiet ? 'quiet' : ''}${wide ? ' wide' : ''}`.trim(), label)
      b.type = 'button'
      if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed))
      if (disabled) b.disabled = true
      b.onclick = run
      return b
    }),
  )
}
const nextButton = (label = '次へ'): Action => ({ label, run: () => flow.next(), wide: true })

/** 何をするかの文。場面の中では変えない。高さは、いちばん長い文に合わせておく(W37) */
const MISSION = {
  search: `ひざが痛むので、治し方を${term('engine', '検索')}しました。出てきた順番は、どう決まったのでしょう？`,
  fix: `1番目のページの説明には「飲むだけで1週間で治る」とありますが、その${term('basis', '根拠')}はどこにも書かれていません。`,
  climb: '4番目の病院のページを、上に出してみます。書いてある中身は、そのままにします。',
  open: 'はじめに1番目だったページを開きました。だれが、何のために書いたのか、手がかりをタップして探してください。',
  when: '2つのことを検索しました。もし一番上のページが間違っていたら、どうなるでしょう？',
  ending: '検索の一番上を読む前に',
}
steadyText(mission, Object.values(MISSION))
const setMission = (html: string) => {
  closeTerms()
  mission.innerHTML = html
}
/** 答えの理由や結果を、変わった結果のすぐ下に要点だけ出す。下の操作の裏に隠れていたら、隠れている分だけ送る(W27、W34) */
function say(html = '') {
  closeTerms()
  voice.innerHTML = html
  if (html) revealAbove(voice, panel)
}
/** 「答えを見る」で出したときは、○ 正解 ではなく「答え」の札を付ける */
const mark = (right: boolean, shown: boolean) => (shown ? '<b class="answer-tag">答え</b>' : verdict(right))

/** 押すたびに増える番号。前の押した結果の続きが、あとから書きこまないようにする */
let run = 0
const pause = async (ms: number, my: number, alive: Alive) => (await sleep(ms, alive)) && my === run

/** 場面の始めの状態。戻ったときも、ここから作り直す */
function setup() {
  run += 1
  closeTerms()
  setMission('')
  say()
  controls.replaceChildren()
  search.hidden = true
  search.classList.remove('searched', 'truth-mark')
  showScores(false)
  results.replaceChildren()
  pages = PAGES
  opened.hidden = true
  opened.replaceChildren()
  pair.hidden = true
  pair.replaceChildren()
  ending.hidden = true
  more.hidden = true
  more.open = false
}
/** 検索したあとの結果を出す。scored なら、点も見せる */
function showSearch(scored: boolean, look: Look = {}, list = PAGES) {
  search.hidden = false
  search.classList.add('searched')
  showScores(scored)
  drawResults(list, look)
}

/* ---- 場面 ---- */

const flow = createScenes([
  /* 1. 検索した。この順番は、どう決まったか */
  () => {
    setup()
    setMission(MISSION.search)
    showSearch(false)
    // 場面に入ったときだけ、結果を上から順に出す
    for (const li of results.children) li.classList.add('fresh')
    let solved = false
    let picked = -1
    const ANSWERS = ['書いてあることが正しい順', '手がかりの点が高い順']
    const show = () =>
      setControls([
        ...ANSWERS.map((label, i) => ({ label, run: () => answer(i), pressed: picked === i })),
        solved ? nextButton() : { label: '答えを見る', run: () => answer(1, true), quiet: true },
      ])
    const answer = (i: number, shown = false) => {
      run += 1
      picked = i
      showSearch(true)
      if (i === 0) {
        // 正しさは、どのページでも点にしていない。点線の枠を光らせる
        search.classList.add('truth-mark')
        say(`${verdict(false)}書いてあることが正しいかは、点に入っていません。点線の「正しさ」は、どのページも空のままです。`)
      } else {
        search.classList.remove('truth-mark')
        solved = true
        say(`${mark(true, shown)}4つの手がかりの点を足して、高い順に並べています。書いてあることが正しいかは、1つずつ確かめていません。`)
      }
      show()
    }
    show()
  },

  /* 2. 1番目のページの文を正しく直す。点も順番も変わらない */
  (alive) => {
    setup()
    setMission(MISSION.fix)
    showSearch(true, { focus: 'shop', snippet: 'shop' })
    $('#snippet-shop').classList.add('doubt')
    let solved = false
    let picked = -1
    const ANSWERS = ['下がる', '変わらない', '上がる']
    const show = () =>
      setControls([
        ...ANSWERS.map((label, i) => ({ label, run: () => void answer(i), pressed: picked === i })),
        solved ? nextButton() : { label: '答えを見る', run: () => void answer(1, true), quiet: true, wide: true },
      ], 'この文を正しく直すと、16点はどうなる？')
    const answer = async (i: number, shown = false) => {
      run += 1
      const my = run
      picked = i
      say()
      show()
      // 文だけを書き直す。点の棒は、そのまま見比べられるように光らせる
      drawResults(fixSnippet(PAGES), { focus: 'shop', snippet: 'shop' })
      $('#snippet-shop').classList.add('fixed')
      results.querySelector('[data-id=shop]')?.classList.add('checked')
      if (!calm && !(await pause(500, my, alive))) return
      if (my !== run || !alive()) return
      if (i === 1) solved = true
      const tail = '正しく直したかどうかは、点に入っていないからです。'
      say(i === 0 ? `${verdict(false)}点は16点のままで、1番目から動きません。${tail}`
        : i === 2 ? `${verdict(false)}正しく直しても、点は1点も増えません。${tail}`
        : `${mark(true, shown)}16点のままで、1番目から動きません。${tail}`)
      show()
    }
    show()
  },

  /* 3. 病院のページを、書き方だけ変えて上に出す */
  () => {
    setup()
    setMission(MISSION.climb)
    showSearch(true, { focus: 'hospital' })
    const done: Edit['id'][] = []
    const REASON: Record<Edit['id'], string> = {
      title: '検索した言葉が題名に入ったので、「言葉が合う」の点が上がりました。',
      easy: '見出しを付けて、スマホですぐ開けるようにしたので、「読みやすい」の点が上がりました。',
      links: 'ほかのサイトからリンクされたので、「紹介」の点が上がりました。',
    }
    const show = () => {
      const left = EDITS.filter((e) => !done.includes(e.id))
      setControls([
        ...EDITS.map((e) => ({ label: e.label, disabled: done.includes(e.id), run: () => apply(e) })),
        ...(left.length ? [] : [nextButton()]),
      ])
    }
    const apply = (edit: Edit) => {
      if (done.includes(edit.id)) return
      run += 1
      done.push(edit.id)
      drawResults(applyEdits(PAGES, done), { focus: 'hospital', grew: { id: 'hospital', signal: edit.signal } })
      say(done.length === EDITS.length
        ? `中身は変えていないのに、1番目になりました。はじめの1番目のページは、こうした${term('seo', 'SEO')}の工夫をしていました。`
        : REASON[edit.id])
      show()
    }
    show()
  },

  /* 4. はじめの1番目のページを開いて、だれが何のために書いたかを探す */
  () => {
    setup()
    setMission(MISSION.open)
    opened.hidden = false
    const found = new Set<string>()
    const need = SHOP_PAGE.filter((p) => p.clue).length
    opened.innerHTML = `<div class="phone"><p class="page-site">${PAGES[0].site}</p><div class="page-body" id="page-body"></div></div>
      <dl class="found" id="found"><div><dt>だれが</dt><dd id="who">？</dd></div><div><dt>何のために</dt><dd id="why">？</dd></div></dl>`
    const body = $('#page-body')
    const REASON: Record<string, string> = {
      headline: `${verdict(false)}見出しは、だれでも同じように書けます。書いた人の手がかりにはなりません。`,
      body: `${verdict(false)}どこにでもある一般的な話です。だれが書いたかは分かりません。`,
      review: `${verdict(true)}使った人の声は、売るためのページによく載っています。1人の感想は、だれにでも効くという証拠にはなりません。`,
      buy: `${verdict(true)}このページは、この商品を買ってもらうために書かれています。`,
      owner: `${verdict(true)}書いたのは、この商品を売っている会社です。${term('owner', '運営者')}は、ページの下に小さく書いてあることが多いです。`,
    }
    const fill = () => {
      const has = (id: string) => found.has(id)
      $('#who').textContent = has('owner') ? '健康食品を売る会社' : '？'
      $('#why').textContent = has('buy') || has('review') ? '商品を買ってもらうため' : '？'
      $('#found').classList.toggle('done', found.size === need)
    }
    const parts = SHOP_PAGE.map((part) => {
      const b = el('button', `part ${part.id}`)
      b.type = 'button'
      b.textContent = part.text
      b.onclick = () => {
        b.classList.add(part.clue ? 'clue' : 'plain')
        if (part.clue) found.add(part.id)
        fill()
        say(REASON[part.id])
        offer()
      }
      return b
    })
    body.append(...parts)
    const offer = () =>
      setControls([found.size === need ? nextButton() : { label: '答えを見る', run: showAll, quiet: true, wide: true }], `手がかり ${found.size} / ${need}`)
    const showAll = () => {
      SHOP_PAGE.forEach((part, i) => {
        parts[i].classList.add(part.clue ? 'clue' : 'plain')
        if (part.clue) found.add(part.id)
      })
      fill()
      say('<b class="answer-tag">答え</b>運営者、買うボタン、お客様の声の3つです。売っている会社が、買ってもらうために書いたページでした。')
      offer()
    }
    offer()
  },

  /* 5. 順番のまま読んでよいときと、だれが書いたかで選ぶとき */
  () => {
    setup()
    setMission(MISSION.when)
    pair.hidden = false
    const card = (id: string, query: string, site: string, title: string, risk: string) =>
      `<div class="case" id="case-${id}"><p class="mini-query">${query}</p><p class="mini-top"><span class="place" aria-hidden="true">1</span><span><span class="site">${site}</span><b class="title">${title}</b></span></p>
        <p class="risk" id="risk-${id}"><span>間違っていたら</span>${risk}</p></div>`
    pair.innerHTML = card('curry', 'カレー 作り方', 'ことこと台所', 'おうちで作る本格カレー', '味が少し変わる')
      + card('knee', 'ひざ 痛み 治す', PAGES[0].site, PAGES[0].title, '受診が遅れることも')
    let solved = false
    let picked = -1
    const ANSWERS = ['カレーの作り方', 'ひざの痛みの治し方']
    const show = () =>
      setControls([
        ...ANSWERS.map((label, i) => ({ label, run: () => answer(i), pressed: picked === i })),
        solved ? nextButton('まとめへ') : { label: '答えを見る', run: () => answer(0, true), quiet: true },
      ], 'そのまま読んでも困りにくいのは？')
    const answer = (i: number, shown = false) => {
      run += 1
      picked = i
      // 間違っていたときに起きることを、その検索の下に出す
      $('#risk-knee').classList.add('shown', 'bad')
      $('#risk-curry').classList.toggle('shown', i === 0)
      $('#risk-curry').classList.toggle('ok', i === 0)
      if (i === 1) {
        say(`${verdict(false)}病気のことは、間違っていたときに困ります。順番ではなく、だれが書いたかで選びます。`)
      } else {
        solved = true
        say(`${mark(true, shown)}料理なら、間違っていても困ることは少ないです。病気やお金のことは、だれが書いたかで選びます。`)
      }
      show()
    }
    show()
  },

  /* 6. まとめ */
  () => {
    setup()
    setMission(MISSION.ending)
    ending.hidden = false
    ending.innerHTML = `<q>「これは、だれが、何のために書いたページですか？」</q>
      <ul>
        <li>検索の順番は、言葉が合うか、ほかのページから紹介されているか、読みやすいか、新しいかなどの点で決まります。</li>
        <li>書いてあることが正しいかを、1つずつ確かめてはいません。一番上が間違っているという意味ではなく、正しさとは別の理由で並んでいます。</li>
        <li>上に出るように書き方を工夫したページ(${term('seo', 'SEO')})もたくさんあります。</li>
        <li>病気やお金のように、間違うと困ることは、順番ではなく、だれが何のために書いたかで選びます。</li>
        <li>だれが書いたかは、ページの下の${term('owner', '運営者')}や「このサイトについて」で分かることが多いです。役所や病院、専門家の団体のページを先に読みます。</li>
      </ul>`
    more.hidden = false
    const top = document.createElement('a')
    top.href = '../../index.html'
    top.textContent = 'トップへもどる'
    controls.append(top)
  },
])

flow.go(0)
