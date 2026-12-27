// ページを開いたときに、コードのどの行が何回動き、DB や API に何回聞きに行くかを数える。
// 画面(main.ts)は、ここで作った順番どおりに、行の回数と問い合わせのマスを増やして見せる。

/** 1回の問い合わせで、聞いて返事が来るまでの時間(ミリ秒)。この教材で決めた数で、実際は環境によって違う */
export const TRIP_MS = 5

export type Target = 'db' | 'api'

/** 画面に出すコードの1行 */
export interface CodeLine {
  /** 画面に出すコード(HTML)。字下げも含む */
  html: string
  /** 「?」で開く、この行の意味(HTML) */
  explain: string
  /** 動いた回数を横に出すか。for の見出しや閉じかっこには出さない */
  counted: boolean
  /** 聞きに行く行の、マスの色。一覧を取る1回、繰り返しの中の1回、まとめて聞く1回 */
  tone?: Tone
}
export type Tone = 'first' | 'loop' | 'batch'

/** 1つの行が1回動いたこと。trip があれば、その行が DB か API に1回聞きに行った */
export interface Step {
  line: number
  trip?: { to: Target; ask: string }
}

export interface Program {
  lines: CodeLine[]
  /** 件数 n のとき、上から順に動く行 */
  steps(n: number): Step[]
}

const kw = (s: string) => `<span class="kw">${s}</span>`
const call = (s: string) => `<span class="call">${s}</span>`

/** 件数 n のときの、注文ごとの顧客の番号(架空) */
export const customerOf = (i: number) => ((i * 7) % 40) + 1

/** 注文の一覧を取り、for の中で注文ごとに顧客を1件ずつ DB に聞くコード */
export const oneByOne: Program = {
  lines: [
    {
      html: `${kw('const')} 注文一覧 = ${kw('await')} ${call('db.注文.全部()')}`,
      explain: '注文の表を、全部まとめて DB に頼みます。DB には <code>SELECT * FROM 注文</code> という SQL が1回送られます。',
      counted: true,
      tone: 'first',
    },
    {
      html: `${kw('for')} (${kw('const')} 注文 ${kw('of')} 注文一覧) {`,
      explain: '注文一覧の注文を1件ずつ取り出して、<code>{ }</code> の中を注文の数だけくり返します。',
      counted: false,
    },
    {
      html: `  注文.顧客 = ${kw('await')} ${call('db.顧客.探す(注文.顧客id)')}`,
      explain: 'この注文の顧客を、DB に1人分だけ聞きます。<code>SELECT * FROM 顧客 WHERE id = 7</code> のような SQL を送り、返事が来るまで待ちます。for の中なので、注文の数だけ送ります。',
      counted: true,
      tone: 'loop',
    },
    { html: '}', explain: 'くり返しの終わりです。', counted: false },
    {
      html: `${call('画面に出す')}(注文一覧)`,
      explain: '全部の注文に顧客がそろってから、ページを出します。それまでお客さんは待っています。',
      counted: true,
    },
  ],
  steps(n) {
    const out: Step[] = [{ line: 0, trip: { to: 'db', ask: 'SELECT * FROM 注文' } }]
    for (let i = 0; i < n; i++) out.push({ line: 2, trip: { to: 'db', ask: `SELECT * FROM 顧客 WHERE id = ${customerOf(i)}` } })
    out.push({ line: 4 })
    return out
  },
}

/** 注文の一覧を取り、そこに出てくる顧客を、まとめて1回で DB に聞くコード */
export const together: Program = {
  lines: [
    {
      html: `${kw('const')} 注文一覧 = ${kw('await')} ${call('db.注文.全部()')}`,
      explain: '注文の表を、全部まとめて DB に頼みます。前と同じ1回です。',
      counted: true,
      tone: 'first',
    },
    {
      html: `${kw('const')} ids = 注文一覧.map(注文 =&gt; 注文.顧客id)`,
      explain: '注文一覧から、顧客の番号だけを集めて並べます。手元で並べるだけで、DB には聞きません。',
      counted: true,
    },
    {
      html: `${kw('const')} 顧客たち = ${kw('await')} ${call('db.顧客.まとめて探す(ids)')}`,
      explain: '集めた番号の顧客を、1回でまとめて DB に聞きます。<code>SELECT * FROM 顧客 WHERE id IN (8, 15, 22, …)</code> のような SQL が1回送られます。',
      counted: true,
      tone: 'batch',
    },
    {
      html: `${kw('for')} (${kw('const')} 注文 ${kw('of')} 注文一覧) {`,
      explain: '注文の数だけ、<code>{ }</code> の中をくり返します。',
      counted: false,
    },
    {
      html: '  注文.顧客 = 顧客たち[注文.顧客id]',
      explain: 'もう手元に届いている顧客たちの中から、番号で取り出すだけです。DB には聞きに行かないので、何回くり返しても待ちません。',
      counted: true,
    },
    { html: '}', explain: 'くり返しの終わりです。', counted: false },
    {
      html: `${call('画面に出す')}(注文一覧)`,
      explain: '全部の注文に顧客がそろったので、ページを出します。',
      counted: true,
    },
  ],
  steps(n) {
    const ids = Array.from({ length: n }, (_, i) => customerOf(i))
    const unique = [...new Set(ids)]
    const out: Step[] = [
      { line: 0, trip: { to: 'db', ask: 'SELECT * FROM 注文' } },
      { line: 1 },
      { line: 2, trip: { to: 'db', ask: `SELECT * FROM 顧客 WHERE id IN (${unique.slice(0, 3).join(', ')}, …)` } },
    ]
    for (let i = 0; i < n; i++) out.push({ line: 4 })
    out.push({ line: 6 })
    return out
  },
}

/** 商品の一覧に、在庫の数を出すコード。在庫を調べる() の中で、在庫の API に1件ずつ聞いている */
export const stock: Program = {
  lines: [
    {
      html: `${kw('const')} 商品一覧 = ${kw('await')} ${call('db.商品.全部()')}`,
      explain: '商品の表を、まとめて DB に頼みます。何件あっても1回です。',
      counted: true,
      tone: 'first',
    },
    {
      html: `${kw('for')} (${kw('const')} 商品 ${kw('of')} 商品一覧) {`,
      explain: 'for そのものは、どこにも聞きに行きません。中の行を商品の数だけくり返します。',
      counted: false,
    },
    {
      html: '  商品.送料無料 = 商品.値段 &gt;= 3000',
      explain: '値段が 3000 以上かを、手元で比べるだけです。DB にも API にも聞きません。',
      counted: true,
    },
    {
      html: `  商品.在庫 = ${kw('await')} ${call('在庫を調べる(商品.id)')}`,
      explain: '関数「在庫を調べる」の中で、在庫を受け持つ別のサーバーの API に、商品1件分の在庫を聞いています。名前だけでは、聞きに行くことが見えません。for の中なので、商品の数だけ聞きます。',
      counted: true,
      tone: 'loop',
    },
    { html: '}', explain: 'くり返しの終わりです。', counted: false },
    {
      html: `${call('画面に出す')}(商品一覧)`,
      explain: '全部の商品の在庫がそろってから、ページを出します。',
      counted: true,
    },
  ],
  steps(n) {
    const out: Step[] = [{ line: 0, trip: { to: 'db', ask: 'SELECT * FROM 商品' } }]
    for (let i = 0; i < n; i++) {
      out.push({ line: 2 })
      out.push({ line: 3, trip: { to: 'api', ask: `在庫の API に、商品 ${i + 1} の在庫を聞く` } })
    }
    out.push({ line: 5 })
    return out
  },
}

/** 件数 n で開いたときの、行ごとに動いた回数と、問い合わせの回数と時間 */
export function tally(program: Program, n: number) {
  const steps = program.steps(n)
  const runs = program.lines.map(() => 0)
  const trips = program.lines.map(() => 0)
  for (const s of steps) {
    runs[s.line] += 1
    if (s.trip) trips[s.line] += 1
  }
  const total = trips.reduce((a, b) => a + b, 0)
  return { steps, runs, trips, total, ms: total * TRIP_MS }
}

/** かかった時間を、秒で見せる文字にする。0.055 秒は 0.06秒 */
export const seconds = (ms: number) => `${(Math.round(ms / 10) / 100).toFixed(2)}秒`

/** 「?」の中に、画面に出す字をそのまま書くために使う */
export const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
