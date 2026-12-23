import type { Program } from './sim.ts'

/** 数を見てから、減らす。2行のあいだにすき間がある */
export const cakeWithGap: Program = {
  db: { stock: 1 },
  steps: [
    {
      code: ['const stock = await db.get()'],
      run: (db, memo) => {
        memo.stock = db.stock
        return { say: `ケースを見て「${db.stock}個」とメモした` }
      },
    },
    {
      code: ['if (stock === 0)', '  return "売り切れ"'],
      run: (_, memo) =>
        memo.stock === 0
          ? { say: 'メモは0個。「売り切れ」で帰る', end: true }
          : { say: `メモは${memo.stock}個。まだある、と先へ進む` },
    },
    {
      code: ['await db.set(stock - 1)'],
      run: (db, memo) => {
        db.stock = memo.stock - 1
        return { say: `メモの ${memo.stock} から1引いて、残りを「${db.stock}個」と書いた` }
      },
    },
    {
      code: ['return "買えました"'],
      run: () => ({ say: '「買えました」。レシートをもらった', win: true, end: true }),
    },
  ],
}

/** 確認と、減らすのを、DB の中で一度にやる */
export const cakeInOneBreath: Program = {
  db: { stock: 1 },
  steps: [
    {
      code: ['const ok = await db.takeOne()'],
      run: (db, memo) => {
        memo.ok = db.stock > 0 ? 1 : 0
        db.stock -= memo.ok
        return { say: memo.ok ? '残っていたので、その場で1個取った' : 'もう残っていないので、取れなかった' }
      },
    },
    {
      code: ['if (!ok)', '  return "売り切れ"'],
      run: (_, memo) =>
        memo.ok ? { say: '取れている。先へ進む' } : { say: '「売り切れ」で帰る', end: true },
    },
    {
      code: ['return "買えました"'],
      run: () => ({ say: '「買えました」。レシートをもらった', win: true, end: true }),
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
}

export const puzzles: Puzzle[] = [
  {
    title: '1人1回だけのクーポン',
    setting: 'あわてた人が、ボタンを2回押しました。',
    prize: '割引',
    accident: '1回だけのはずが、2回割引された',
    why: '「使ったか」を見てから「使用済み」と書くまで、ずっとすき間でした。',
    program: {
      db: { used: 0 },
      steps: [
        {
          code: ['const used = await db.isUsed()'],
          run: (db, memo) => {
            memo.used = db.used
            return { say: db.used ? '「使用済み」とメモ' : '「まだ使っていない」とメモ' }
          },
        },
        {
          code: ['if (used)', '  return "使用済みです"'],
          run: (_, memo) => (memo.used ? { say: '使用済みなので帰る', end: true } : { say: '先へ進む' }),
        },
        { code: ['await giveDiscount()'], run: () => ({ say: '割引した', win: true }) },
        {
          code: ['await db.markUsed()'],
          run: (db) => {
            db.used = 1
            return { say: '「使用済み」と書いた', end: true }
          },
        },
      ],
    },
  },
  {
    title: '入会プレゼント',
    setting: '同じ人が、スマホと PC から同時に申し込みました。',
    prize: 'プレゼント',
    accident: 'プレゼントが2個届いた',
    why: '「いなければ登録」を、DB が一度にやっています。プレゼントは、登録できた1人だけに届きます。',
    program: {
      db: { member: 0 },
      steps: [
        {
          code: ['const ok = await db.addIfNew()'],
          run: (db, memo) => {
            memo.ok = db.member ? 0 : 1
            db.member = 1
            return { say: memo.ok ? 'いなかったので、その場で登録した' : 'もういたので、登録できなかった' }
          },
        },
        {
          code: ['if (!ok)', '  return "登録済みです"'],
          run: (_, memo) => (memo.ok ? { say: '先へ進む' } : { say: '登録済みなので帰る', end: true }),
        },
        { code: ['await sendGift()'], run: () => ({ say: 'プレゼントを送った', win: true, end: true }) },
      ],
    },
  },
  {
    title: 'AI「確認を2回にして、安全にしました」',
    setting: '最後の1席を、2人が同時に予約しました。',
    prize: '予約できた',
    accident: '1つの席を、2人が予約できた',
    why: '確認を増やしても、最後の確認と書き込みのあいだに、すき間が残っていました。',
    program: {
      db: { seat: 1 },
      steps: [
        {
          code: ['const seat = await db.get()'],
          run: (db, memo) => {
            memo.seat = db.seat
            return { say: `席は「${db.seat}」とメモ` }
          },
        },
        {
          code: ['if (seat === 0) return "満席"'],
          run: (_, memo) => (memo.seat ? { say: '先へ進む' } : { say: '満席なので帰る', end: true }),
        },
        {
          code: ['const again = await db.get()'],
          run: (db, memo) => {
            memo.again = db.seat
            return { say: `もう一度見て「${db.seat}」とメモ` }
          },
        },
        {
          code: ['if (again === 0) return "満席"'],
          run: (_, memo) => (memo.again ? { say: '先へ進む' } : { say: '満席なので帰る', end: true }),
        },
        {
          code: ['await db.set(again - 1)'],
          run: (db, memo) => {
            db.seat = memo.again - 1
            return { say: '席を1つ減らして書いた', win: true, end: true }
          },
        },
      ],
    },
  },
]
