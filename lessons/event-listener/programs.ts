import type { Line } from './sim.ts'

/** メモを保存する画面のコード。register で、最後の行(登録)を変える */
export function memo(register: 'none' | 'pass' | 'call'): Line[] {
  const lines: Line[] = [
    {
      code: 'const 保存したメモ = []',
      depth: 0,
      op: { t: 'array', name: '保存したメモ' },
      explain: '保存したメモを入れておく、空の配列を作ります。配列は、値を順に並べて入れておく入れ物です。',
    },
    {
      code: 'function 保存() {',
      depth: 0,
      op: { t: 'func', name: '保存' },
      explain: '関数「保存」を定義します。定義しただけでは、中の行は動きません。だれかが呼んだときに、はじめて動きます。',
    },
    {
      code: '  保存したメモ.push(メモ欄.value)',
      depth: 1,
      op: { t: 'push', array: '保存したメモ', field: 'メモ欄' },
      explain: 'メモ欄にいま書いてある文字を、保存したメモの最後に足します。メモ欄やボタンは画面の部品で、取り出す行は省いています。',
    },
    { code: '}', depth: 0, op: { t: 'close' }, explain: '関数「保存」の終わりです。' },
  ]
  if (register === 'pass')
    lines.push({
      code: "ボタン.addEventListener('click', 保存)",
      depth: 0,
      op: { t: 'listen', target: 'ボタン', type: 'click', fn: '保存', call: false },
      explain: 'ボタンで click が起きたら「保存」を呼んで、とブラウザに登録します。渡しているのは関数そのもので、この行では呼びません。',
    })
  if (register === 'call')
    lines.push({
      code: "ボタン.addEventListener('click', 保存())",
      depth: 0,
      op: { t: 'listen', target: 'ボタン', type: 'click', fn: '保存', call: true },
      explain: '( ) が付いているので、この行でその場で「保存」を呼びます。addEventListener に渡るのは、呼んだ答えの undefined です。undefined を渡しても、エラーにはならず、何も登録されません。',
    })
  return lines
}

/** 個数を変えると合計が出る画面のコード */
export function total(): Line[] {
  return [
    {
      code: 'function 計算() {',
      depth: 0,
      op: { t: 'func', name: '計算' },
      explain: '関数「計算」を定義します。この行では、中の行はまだ動きません。',
    },
    {
      code: '  合計.textContent = 個数.value * 300',
      depth: 1,
      op: { t: 'total', out: '合計', field: '個数', price: 300 },
      explain: '個数の欄の値に、1個の値段 300 をかけて、合計の欄に表示します。',
    },
    { code: '}', depth: 0, op: { t: 'close' }, explain: '関数「計算」の終わりです。' },
    {
      code: "個数.addEventListener('input', 計算)",
      depth: 0,
      op: { t: 'listen', target: '個数', type: 'input', fn: '計算', call: false },
      explain: '個数の欄で input(値が変わった)のイベントが起きたら「計算」を呼んで、とブラウザに登録します。',
    },
    {
      code: '計算()',
      depth: 0,
      op: { t: 'call', fn: '計算' },
      explain: '( ) が付いているので、この行でその場で「計算」を呼びます。ページを開いたときに、最初の合計を出すためです。',
    },
  ]
}
