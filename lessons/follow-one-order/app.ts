// レッスンで読む、架空のお弁当屋さんのアプリ。ファイルの中身と、1件の注文を動かしたときに通る行。
// 通る行は台本ではなく、下の run() が、画面のコードと同じ手順を実際に動かして集める(app.test.ts で確かめる)

export type FileName = 'お知らせ.js' | '保存.js' | '値段.js' | '注文.js' | '画面.js' | '管理画面.js' | '配達.js'
export interface Line { code: string; explain: string }
export interface CodeFile { name: FileName; lines: Line[] }

const L = (code: string, explain = ''): Line => ({ code, explain })

/** ファイルの一覧。並びは、エディターの一覧に出る順(名前の文字の順)で、動く順番とは関係ない */
export const FILES: CodeFile[] = [
  {
    name: 'お知らせ.js',
    lines: [
      L("const お知らせ = DBから読む('お知らせ')", 'お店からのお知らせを DB から読み込みます。アプリを開いたときに1回だけ動きます。'),
      L('function お知らせを出す() {', 'お知らせを画面に並べる関数の定義です。注文とは関係ありません。'),
      L('  for (const 文 of お知らせ) {', 'お知らせを1つずつ取り出しながら、くり返します。'),
      L('    if (文.期限 < 今日()) {', '期限が過ぎたお知らせかどうかを調べます。'),
      L('      continue', '期限切れなら、画面に出さずに次のお知らせへ進みます。'),
      L('    }'),
      L('    画面に足す(文.見出し)', 'お知らせの見出しを画面に足します。'),
      L('  }'),
      L('}'),
      L('お知らせを出す()', 'アプリを開いたときに、関数「お知らせを出す」を呼び出します。'),
    ],
  },
  {
    name: '保存.js',
    lines: [
      L('function 保存(注文) {', '受け取った注文を DB に書き込む関数の定義です。呼び出されたときに、中の行が動きます。'),
      L('  const 行 = { ...注文, 受付: 今の時刻() }', '注文の中身を全部写し、受け付けた時刻を足して、DB に書き込む「行」を作ります。<code>...注文</code> は、注文の中身を全部ここに写す書き方です。'),
      L('  if (注文.合計 >= 5000) {', '合計が 5000 円以上かを調べます。'),
      L("    行.確認 = '電話で確かめる'", '大きな注文には「確認」の欄を足して、お店が電話で確かめることを書いておきます。'),
      L('  }'),
      L("  return DBに書く('注文', 行)", '行を DB に書き込みます。DB が付けた注文番号が返ってくるので、それを呼び出し元へ返します。'),
      L('}'),
      L('function 保存し直す(行) {', '一度書き込んだ行を書き直す関数の定義です。取り消しのときに使います。'),
      L("  return DBに書く('注文', 行)", '書き直した行を DB に書き込みます。'),
      L('}'),
    ],
  },
  {
    name: '値段.js',
    lines: [
      L('const 単価 = { からあげ弁当: 480, のり弁当: 390 }', 'お弁当1個の値段の表です。アプリを開いたときに1回だけ作られます。'),
      L('function 値段を計算(注文) {', '注文から払う金額を計算する関数の定義です。'),
      L('  let 合計 = 単価[注文.品] * 注文.個数', '1個の値段に個数をかけます。ここで作った変数「合計」は、この関数の中でだけ使えます。'),
      L('  if (注文.個数 >= 5) {', '5個以上の注文かを調べます。'),
      L('    合計 = 合計 - 200', 'まとめ買いなので 200 円引きます。'),
      L('  }'),
      L("  if (注文.受け取り === '配達') {", '配達の注文かを調べます。'),
      L('    合計 = 合計 + 配達料(注文.住所)', '配達.js の関数「配達料」を呼び出して、配達の料金を足します。'),
      L('  }'),
      L("  if (注文.クーポン !== '') {", 'クーポンが入っているか(空ではないか)を調べます。'),
      L('    合計 = 合計 - 100', 'クーポンの分として 100 円引きます。'),
      L('  }'),
      L('  return 合計', '計算した合計を呼び出し元へ返します。注文そのものは、ここでは変えていません。'),
      L('}'),
    ],
  },
  {
    name: '注文.js',
    lines: [
      L('function 注文を送る(入力) {', '画面から渡された「入力」を受け取って注文を受け付ける、関数の定義です。'),
      L("  if (入力.個数 === '') {", '個数の欄が空のままかを調べます。空の文字を数にすると 0 になってしまうので、先に調べています。'),
      L("    return '個数を入れてください'", '空なら、ここで返事を返して終わります。この先は動きません。'),
      L('  }'),
      L('  const 注文 = { ...入力, 個数: Number(入力.個数) }', '入力の中身を全部写し、個数だけを <code>Number</code> で文字から数に変えて「注文」を作ります。'),
      L('  注文.合計 = 値段を計算(注文)', '値段.js の関数「値段を計算」を呼び出します。返ってきた金額を、注文の「合計」に入れます。'),
      L('  const 番号 = 保存(注文)', '保存.js の関数「保存」を呼び出して、DB に書き込みます。返ってくるのは注文番号です。'),
      L("  return '注文番号 ' + 番号 + ' で受け付けました'", '番号を文字の間につないで画面に出す返事を作り、呼び出し元へ返します。'),
      L('}'),
      L('function 注文を取り消す(番号) {', '注文を取り消す関数の定義です。注文するときには呼び出されません。'),
      L("  const 行 = DBから読む('注文', 番号)", '取り消す注文を DB から読み込みます。'),
      L("  行.状態 = '取り消し'", '「状態」の欄を「取り消し」にします。'),
      L('  return 保存し直す(行)', '保存.js の関数「保存し直す」で書き直します。'),
      L('}'),
    ],
  },
  {
    name: '画面.js',
    lines: [
      L("const 個数の欄 = 画面の部品('個数')", '画面の「個数」の入力欄を取り出して、変数に入れます。アプリを開いたときに動きます。'),
      L("const 受け取りの欄 = 画面の部品('受け取り')", '「受け取り」の欄(お店か、配達か)です。'),
      L("const 住所の欄 = 画面の部品('住所')", '配達のときに入れる住所の欄です。'),
      L("const クーポンの欄 = 画面の部品('クーポン')", 'クーポンを入れる欄です。'),
      L("const 注文ボタン = 画面の部品('注文する')", '「注文する」ボタンです。'),
      L('注文ボタン.押されたら(() => {', '注文ボタンが押されたときに動かす処理を登録する行です。登録しただけでは { } の中は動かず、押されるたびに動きます。'),
      L('  const 入力 = {', '画面の欄に入っている値を集めて「入力」を作ります。'),
      L("    品: 'からあげ弁当',", 'この画面で売っているお弁当の名前です。'),
      L('    個数: 個数の欄.値,', '個数の欄の値です。欄の値は数字に見えても文字です。'),
      L('    受け取り: 受け取りの欄.値,', "受け取り方です。'店' か '配達' が入ります。"),
      L('    住所: 住所の欄.値,', 'お店で受け取るときは、空の文字のままです。'),
      L('    クーポン: クーポンの欄.値,', 'クーポンを入れなければ、空の文字です。'),
      L('  }'),
      L('  const 返事 = 注文を送る(入力)', '注文.js の関数「注文を送る」を呼び出して、入力を渡します。返ってきた返事を受け取ります。'),
      L('  画面に出す(返事)', '返事の文字を画面に出します。'),
      L('})'),
      L("const 戻るボタン = 画面の部品('戻る')", '「戻る」ボタンです。'),
      L('戻るボタン.押されたら(() => {', '戻るボタンが押されたときの処理を登録します。注文ボタンとは別です。'),
      L('  前の画面へ()', '1つ前の画面に戻ります。'),
      L('})'),
    ],
  },
  {
    name: '管理画面.js',
    lines: [
      L('function 今日の注文() {', 'お店の人が見る管理画面のための関数の定義です。お客さんが注文するときには呼び出されません。'),
      L("  return DBから読む('注文', 今日())", '今日の注文を DB から全部読み込みます。'),
      L('}'),
      L('function 一覧を出す() {', '今日の注文を表にして見せる関数の定義です。'),
      L('  const 注文たち = 今日の注文()', '今日の注文を集めます。'),
      L('  for (const 注文 of 注文たち) {', '1件ずつくり返します。'),
      L('    表に足す(注文.品, 注文.個数, 注文.合計)', '表に1行足します。'),
      L('  }'),
      L('}'),
      L('function 売り上げ() {', '今日の売り上げを数える関数の定義です。'),
      L('  let 合わせて = 0', '数え始めは 0 です。'),
      L('  for (const 注文 of 今日の注文()) {', '今日の注文を1件ずつくり返します。'),
      L('    合わせて = 合わせて + 注文.合計', '注文の合計を足していきます。'),
      L('  }'),
      L('  return 合わせて', '足し終えた金額を返します。'),
      L('}'),
      L('function 返金する(番号) {', 'お金を返すときの関数の定義です。'),
      L('  注文を取り消す(番号)', '注文.js の関数「注文を取り消す」を呼び出します。'),
      L('  お金を戻す(番号)', 'お金を戻します。'),
      L('}'),
      L('function 表を書き出す() {', '今日の注文を表のファイルにして書き出す関数の定義です。'),
      L('  const 注文たち = 今日の注文()', '今日の注文を集めます。'),
      L('  return 表にする(注文たち)', '表の形の文字にして返します。'),
      L('}'),
    ],
  },
  {
    name: '配達.js',
    lines: [
      L('function 配達料(住所) {', '配達の料金を決める関数の定義です。配達の注文のときだけ呼び出されます。'),
      L('  const 道のり = 道のりを調べる(住所)', 'お店から住所までの道のり(km)を調べます。'),
      L('  if (道のり <= 3) {', '3km までかを調べます。'),
      L('    return 300', '近いので 300 円です。'),
      L('  }'),
      L('  if (道のり <= 8) {', '8km までかを調べます。'),
      L('    return 500', '500 円です。'),
      L('  }'),
      L('  return 800', 'それより遠いと 800 円です。'),
      L('}'),
      L('function 配達の時刻(注文) {', '届く時刻の目安を出す関数の定義です。この注文では呼び出されません。'),
      L('  const 混み具合 = 今の混み具合()', 'お店の混み具合を調べます。'),
      L('  return 今の時刻() + 30 + 混み具合 * 10', '今の時刻に、届くまでの分数を足して返します。'),
      L('}'),
    ],
  },
]

export const file = (name: FileName) => FILES.find((f) => f.name === name)!
export const totalLines = FILES.reduce((sum, f) => sum + f.lines.length, 0)
/** 1つのファイルの中で、何番目の行か */
export interface Loc { file: FileName; line: number }
export const key = (l: Loc) => `${l.file}:${l.line}`

/** 画面で入れた値。どれも画面の欄から読むので、文字のまま */
export interface Input { 個数: string; 受け取り: '店' | '配達'; 住所: string; クーポン: string }

/** 運ばれている値の形。欄の名前と、中身(文字か数) */
export type Fields = [string, string | number][]
export type Shape = { kind: 'fields'; fields: Fields } | { kind: 'text'; text: string }

/** 1件の注文に付いていくときに、立ち止まる所。そこを通ると、運んでいる値の形が変わるかどうか */
export interface Stop {
  file: FileName
  /** 光らせる行 */
  lines: number[]
  /** 立ち止まる前に運んでいたもの(名前と形) */
  before: { name: string; shape: Shape }
  after: { name: string; shape: Shape }
  /** 形が変わったか。欄が増える、減る、文字が数になる、別の名前の別の形になる */
  changed: boolean
  /** この所を通り終えたとき、通った行の数(visits の長さ) */
  upto: number
}

export interface Run {
  /** 動いた順に、通った行。呼んだ先から戻ると、呼んだ行をもう一度通る */
  visits: Loc[]
  stops: Stop[]
  /** DB に書いた行。書かなかったら null */
  row: Fields | null
  reply: string
}

const fields = (o: Record<string, string | number>): Shape => ({ kind: 'fields', fields: Object.entries(o) })
const text = (t: string): Shape => ({ kind: 'text', text: t })
/** この教材の中の、注文番号と時刻。どちらも架空 */
export const ORDER_NO = 1024
export const RECEIVED = '12:05'
const UNIT: Record<string, number> = { からあげ弁当: 480, のり弁当: 390 }
/** 住所から道のり(km)。架空の住所なので、ここで決める */
export const DISTANCE: Record<string, number> = { 近く: 2, 少し先: 5, 遠く: 10 }

/** 1件の注文で、注文ボタンを押してから返事が出るまでを、画面のコードと同じ手順で動かす */
export function run(input: Input, no = ORDER_NO): Run {
  const visits: Loc[] = []
  const stops: Stop[] = []
  const go = (name: FileName, ...lines: number[]) => lines.forEach((line) => visits.push({ file: name, line }))
  let carrying = { name: '', shape: text('') }
  const stop = (name: FileName, lines: number[], after: { name: string; shape: Shape }, changed: boolean) => {
    stops.push({ file: name, lines, before: carrying, after, changed, upto: visits.length })
    carrying = after
  }

  // 画面.js: 押されたら、欄の値を集める
  go('画面.js', 5, 6, 7, 8, 9, 10, 11)
  const 入力 = { 品: 'からあげ弁当', 個数: input.個数, 受け取り: input.受け取り as string, 住所: input.住所, クーポン: input.クーポン }
  stop('画面.js', [6, 7, 8, 9, 10, 11], { name: '入力', shape: fields(入力) }, true)
  go('画面.js', 13)

  // 注文.js
  go('注文.js', 0, 1)
  stop('注文.js', [0, 1], carrying, false)
  let 返事: string
  let row: Fields | null = null
  if (入力.個数 === '') {
    go('注文.js', 2)
    返事 = '個数を入れてください'
    stop('注文.js', [2], { name: '返事', shape: text(返事) }, true)
  } else {
    go('注文.js', 4)
    const 注文: Record<string, string | number> = { ...入力, 個数: Number(入力.個数) }
    stop('注文.js', [4], { name: '注文', shape: fields(注文) }, true)
    go('注文.js', 5)

    // 値段.js: 合計は、この手順の中の箱。注文そのものは変えない
    go('値段.js', 1, 2)
    let 合計 = UNIT[注文.品] * (注文.個数 as number)
    go('値段.js', 3)
    if ((注文.個数 as number) >= 5) {
      go('値段.js', 4)
      合計 = 合計 - 200
    }
    go('値段.js', 6)
    if (注文.受け取り === '配達') {
      go('値段.js', 7)
      go('配達.js', 0, 1, 2)
      const 道のり = DISTANCE[注文.住所 as string] ?? 0
      let 料金: number
      if (道のり <= 3) {
        go('配達.js', 3)
        料金 = 300
      } else {
        go('配達.js', 5)
        if (道のり <= 8) {
          go('配達.js', 6)
          料金 = 500
        } else {
          go('配達.js', 8)
          料金 = 800
        }
      }
      go('値段.js', 7)
      合計 = 合計 + 料金
    }
    go('値段.js', 9)
    if (注文.クーポン !== '') {
      go('値段.js', 10)
      合計 = 合計 - 100
    }
    go('値段.js', 12)
    stop('値段.js', [1, 2, 3, 6, 9, 12], carrying, false)

    // 注文.js に戻って、返ってきた金額を注文に入れる
    go('注文.js', 5)
    注文.合計 = 合計
    stop('注文.js', [5], { name: '注文', shape: fields(注文) }, true)
    go('注文.js', 6)

    // 保存.js
    go('保存.js', 0, 1)
    const 行: Record<string, string | number> = { ...注文, 受付: RECEIVED }
    stop('保存.js', [0, 1], { name: '行', shape: fields(行) }, true)
    go('保存.js', 2)
    if (注文.合計 >= 5000) {
      go('保存.js', 3)
      行.確認 = '電話で確かめる'
    }
    go('保存.js', 5)
    row = Object.entries(行)
    stop('保存.js', [2, 5], { name: '行', shape: fields(行) }, false)

    // 注文.js に戻って、返事の文字を作る
    go('注文.js', 6, 7)
    返事 = '注文番号 ' + no + ' で受け付けました'
    stop('注文.js', [6, 7], { name: '返事', shape: text(返事) }, true)
  }
  go('画面.js', 13, 14)
  return { visits, stops, row, reply: 返事 }
}

/** 1本目にたどる注文: からあげ弁当を2個、お店で受け取り、クーポンなし */
export const FIRST: Input = { 個数: '2', 受け取り: '店', 住所: '', クーポン: '' }
/** 2本目: 個数だけが違う */
export const SECOND: Input = { ...FIRST, 個数: '6' }

/** 値が決まっていないとき、ありうる注文。分かれ目ごとに、道が変わる値を1つずつ選んである */
export const SAMPLE = {
  個数: ['', '2', '6', '12'],
  届け方: [
    { 受け取り: '店', 住所: '' },
    ...Object.keys(DISTANCE).map((住所) => ({ 受け取り: '配達', 住所 })),
  ] as { 受け取り: Input['受け取り']; 住所: string }[],
  クーポン: ['', 'HARU'],
}

/** 決めた値だけを決めて、残りはありうる全部の注文を作る */
export function ordersWith(known: Partial<Input>): Input[] {
  const out: Input[] = []
  for (const 個数 of known.個数 !== undefined ? [known.個数] : SAMPLE.個数)
    for (const way of known.受け取り !== undefined ? [{ 受け取り: known.受け取り, 住所: known.住所 ?? '' }] : SAMPLE.届け方)
      for (const クーポン of known.クーポン !== undefined ? [known.クーポン] : SAMPLE.クーポン) out.push({ 個数, ...way, クーポン })
  return out
}

/** 通る道(行の並び)が違うものだけを残す */
export function roads(inputs: Input[]): Loc[][] {
  const seen = new Map<string, Loc[]>()
  for (const i of inputs) {
    const { visits } = run(i)
    seen.set(visits.map(key).join(' '), visits)
  }
  return [...seen.values()]
}

/** 道の上の行(同じ行は1回だけ数える) */
export const linesOn = (all: Loc[][]) => new Set(all.flat().map(key))

/** 一覧のいちばん上から読んでいったときに、読む行。files 個のファイルぶん */
export const fromTop = (files: number): Loc[] =>
  FILES.slice(0, files).flatMap((f) => f.lines.map((_, line) => ({ file: f.name, line })))

/** いちばん長いファイル */
export const longest = () => FILES.reduce((a, b) => (b.lines.length > a.lines.length ? b : a))
