import type { Program } from './sim.ts'

/** 数を見てから、減らす。2行のあいだにすき間がある */
export const cakeWithGap: Program = {
  db: { stock: 1 },
  steps: [
    {
      code: ['const stock = await db.get()'],
      explain: 'DB(お店の帳簿)から在庫の数を読み、stock という名前のメモに書き写します。await は「返事が来るまで待つ」という意味です。',
      run: (db, memo) => {
        memo.stock = db.stock
        return { say: `DB を読んで「${db.stock}個」とメモした` }
      },
    },
    {
      code: ['if (stock === 0)', '  return "売り切れ"'],
      explain: 'メモの数が 0 なら「売り切れ」と返して、ここで終わります。=== は、同じかどうかを比べる記号です。',
      run: (_, memo) =>
        memo.stock === 0
          ? { say: 'メモは0個。「売り切れ」で帰る', end: true }
          : { say: `メモは${memo.stock}個。まだあるので先へ進む` },
    },
    {
      code: ['await db.set(stock - 1)'],
      explain: 'DB の在庫を「メモの数 − 1」に書きかえます。',
      writes: true,
      run: (db, memo) => {
        db.stock = memo.stock - 1
        return { say: `メモの ${memo.stock} から1を引いて、DB の在庫を「${db.stock}個」に書きかえた` }
      },
    },
    {
      code: ['return "買えました"'],
      explain: '「買えました」と返して終わります。',
      run: () => ({ say: '「買えました」を返して終わった', win: true, end: true }),
    },
  ],
}

/** 確認と、減らすのを、DB の中で一度にやる */
export const cakeInOneBreath: Program = {
  db: { stock: 1 },
  steps: [
    {
      code: ['const ok = await db.takeOne()'],
      explain: 'DB に「残っていれば1個減らして」と頼みます。DB はほかの人を待たせて、確かめることと減らすことを一度に行います。取れたかどうかは ok として返ってきます。',
      run: (db, memo) => {
        memo.ok = db.stock > 0 ? 1 : 0
        db.stock -= memo.ok
        return { say: memo.ok ? '残っていたので、その場で1個取った' : 'もう残っていないので、取れなかった' }
      },
    },
    {
      code: ['if (!ok)', '  return "売り切れ"'],
      explain: '! は「〜でない」という意味です。取れていなければ「売り切れ」と返して終わります。',
      run: (_, memo) =>
        memo.ok ? { say: '取れたので先へ進む' } : { say: '「売り切れ」で帰る', end: true },
    },
    {
      code: ['return "買えました"'],
      explain: '「買えました」と返して終わります。',
      run: () => ({ say: '「買えました」を返して終わった', win: true, end: true }),
    },
  ],
}

export interface Puzzle {
  title: string
  setting: string
  program: Program
  /** もらえるもの */
  prize: string
  /** 1つしかないはずのものが2回わたったときの言い方 */
  accident: string
  why: string
  /** 「なぜ、こうなったの？」を開くと出る、順を追った説明 */
  detail: string[]
}

/** 2人に売れた理由 */
export const rushWhy = [
  'A さんも B さんも、1行目で「1個」とメモします。',
  '2人とも自分のメモを見て if を通ります。',
  '2人ともメモの 1 から1を引いて、DB に「0個」と書きます。2人目が書いても DB は 0 のままなので、だれも事故に気づきません。',
  'どの行も、1人で通れば正しく動きます。危ないのは、読んでから書くまでのあいだにほかの人が同じ数を読めることです。',
]

/** 一度にやると事故にならない理由 */
export const rewriteWhy = [
  'takeOne は、ほかの人を待たせて「残っているか見る」と「1個減らす」を DB の中で一度にやります。',
  '2人目は1人目が減らし終わったあとの数(0)を見るので、取れません。',
  'メモに書き写した数で判断しないので、メモが古くなることもありません。',
]

export const puzzles: Puzzle[] = [
  {
    title: '1人1回だけのクーポン',
    detail: [
      'A さんが「まだ使っていない」と読んでから「使用済み」と書くのは、3行あとです。',
      'そのあいだに2回目のタップ(B さん)が読むと、B さんも「まだ使っていない」とメモします。',
      '2人とも if を通るので、割引が2回行われます。',
      '直すなら、「まだなら使用済みにして」と DB に一度で頼み、使用済みにできた人だけに割引します。',
    ],
    setting: 'あわてた人がボタンを2回押しました。',
    prize: '割引',
    accident: '1回だけのはずの割引が2回行われました',
    why: '「使ったか」を読んでから「使用済み」と書き込むまでのあいだは、どこもすき間でした。',
    program: {
      db: { used: 0 },
      steps: [
        {
          code: ['const used = await db.isUsed()'],
          explain: 'このクーポンがもう使われたかを DB に聞いて、メモ(used)に書き写します。',
          run: (db, memo) => {
            memo.used = db.used
            return { say: db.used ? '「使用済み」とメモ' : '「まだ使っていない」とメモ' }
          },
        },
        {
          code: ['if (used)', '  return "使用済みです"'],
          explain: 'メモが「使用済み」なら、ここで断ります。',
          run: (_, memo) => (memo.used ? { say: '使用済みなので帰る', end: true } : { say: '先へ進む' }),
        },
        { code: ['await giveDiscount()'], explain: '割引します。', run: () => ({ say: '割引した', win: true }) },
        {
          code: ['await db.markUsed()'],
          explain: 'DB に「使用済み」と書き込みます。',
          run: (db) => {
            db.used = 1
            return { say: 'DB に「使用済み」と書いた', end: true }
          },
        },
      ],
    },
  },
  {
    title: '入会プレゼント',
    detail: [
      'addIfNew は「いるか確かめる」と「登録する」を DB の中で一度にやります。同じ人を2回登録できない決まりを DB に置くのが、ふつうのやり方です。',
      '2人目は1人目が登録し終わったあとを見るので、必ず「登録済み」になります。',
      'プレゼントは登録できた(ok)人にだけ送るので、届くのは1個だけです。',
      '名前が addIfNew でも、中で「見る」と「書く」を別々にやっていたら危険です。名前だけで安心せず、中身を確かめます。',
    ],
    setting: '同じ人がスマホと PC から同時に申し込みました。',
    prize: 'プレゼント',
    accident: 'プレゼントが2個届きました',
    why: '「いなければ登録」を DB が一度にやるので、プレゼントは登録できた1人だけに届きます。',
    program: {
      db: { member: 0 },
      steps: [
        {
          code: ['const ok = await db.addIfNew()'],
          explain: 'DB に「まだいなければ登録して」と頼みます。DB は確かめることと登録することを一度に行い、登録できたかどうかを ok として返します。',
          run: (db, memo) => {
            memo.ok = db.member ? 0 : 1
            db.member = 1
            return { say: memo.ok ? 'いなかったので、その場で登録した' : 'もういたので、登録できなかった' }
          },
        },
        {
          code: ['if (!ok)', '  return "登録済みです"'],
          explain: 'もう登録されていて登録できなかったなら、ここで断ります。',
          run: (_, memo) => (memo.ok ? { say: '先へ進む' } : { say: '登録済みなので帰る', end: true }),
        },
        { code: ['await sendGift()'], explain: 'プレゼントを送ります。', run: () => ({ say: 'プレゼントを送った', win: true, end: true }) },
      ],
    },
  },
  {
    title: 'AI「確認を2回にして、安全にしました」',
    detail: [
      '2回目に「1」と読んでから書き込むまでのあいだが、すき間のまま残っています。',
      'そこで B さんが2回とも「1」と読むと、2人とも予約できてしまいます。',
      '確認を何回増やしても、最後に読んでから書くまでのすき間は消えません。',
      '直すなら、ケーキと同じく「残っていれば減らす」を DB に一度で頼みます。',
    ],
    setting: '最後の1席を2人が同時に予約しました。',
    prize: '予約できた',
    accident: '1つの席を2人が予約できました',
    why: '確認を増やしても、最後の確認から書き込むまでのすき間は残ります。',
    program: {
      db: { seat: 1 },
      steps: [
        {
          code: ['const seat = await db.get()'],
          explain: '残りの席の数を読んで、メモ(seat)に書き写します。',
          run: (db, memo) => {
            memo.seat = db.seat
            return { say: `席は「${db.seat}」とメモ` }
          },
        },
        {
          code: ['if (seat === 0)', '  return "満席"'],
          explain: 'メモが 0 なら「満席」と断ります。',
          run: (_, memo) => (memo.seat ? { say: '先へ進む' } : { say: '満席なので帰る', end: true }),
        },
        {
          code: ['const again = await db.get()'],
          explain: '念のためもう一度読んで、別のメモ(again)に書き写します。',
          run: (db, memo) => {
            memo.again = db.seat
            return { say: `もう一度読んで「${db.seat}」とメモ` }
          },
        },
        {
          code: ['if (again === 0)', '  return "満席"'],
          explain: 'もう一度、0 かどうか確かめます。',
          run: (_, memo) => (memo.again ? { say: '先へ進む' } : { say: '満席なので帰る', end: true }),
        },
        {
          code: ['await db.set(again - 1)'],
          explain: 'DB の席の数を「メモ again の数 − 1」に書きかえます。',
          run: (db, memo) => {
            db.seat = memo.again - 1
            return { say: 'メモ again から1を引いて、DB に書いた', win: true, end: true }
          },
        },
      ],
    },
  },
]
