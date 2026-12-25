// 画面に出すコード。どの行も、タップすると意味が開く(W15)。動きは model.ts が計算する
import type { Setup } from './stage.ts'

const HANDLER = (name: string) => `画面の「${name}」を押すと動く関数です。ボタンとこの関数をつなぐ行は、短くするために省いています。`
const END_PLAIN = '関数の終わりです。この関数は、画面については何もしていません。'

/** 場面1と2: Vue で、ふつうの変数を使う */
export const vuePlain: Setup = {
  mode: 'plain', initial: 0, name: 'count', app: 'カウンター', button: '＋1',
  lines: [
    { role: 'decl', code: 'let count = 0', explain: 'count という変数を作り、0 を入れます。ふつうの JavaScript の変数です。' },
    { role: 'handler', code: 'function ふやす() {', explain: HANDLER('＋1') },
    { role: 'body', code: '  count = count + 1', explain: 'count に 1 を足して、入れ直します。プログラムの中の count は、本当に増えます。' },
    { role: 'end', code: '}', explain: END_PLAIN },
    { role: 'view', before: '画面の形(テンプレート)', code: '<p>{{ count }}</p>', explain: '<code>{{ }}</code> は「ここに値を入れる」という Vue の書き方です。画面を描くときに count を読んで、その数を出します。読むのは、描くときだけです。' },
  ],
}

/** 場面3: Vue の ref */
export const vueRef: Setup = {
  mode: 'ref', initial: 0, name: 'count', app: 'カウンター', button: '＋1',
  lines: [
    { role: 'decl', code: 'const count = ref(0)', explain: '0 を ref の箱に入れて、その箱を count と名づけます。count は数ではなく、数の入った箱です。' },
    { role: 'handler', code: 'function ふやす() {', explain: HANDLER('＋1') },
    { role: 'body', code: '  count.value = count.value + 1', explain: '箱の中身(<code>.value</code>)を読んで、1 を足して書き戻します。<code>.value</code> に書くと、Vue が気づきます。' },
    { role: 'end', code: '}', explain: '関数の終わりです。描き直しを頼む行はありません。知らせるのは、ref の箱です。' },
    { role: 'view', before: '画面の形(テンプレート)', code: '<p>{{ count }}</p>', explain: '描くときに、箱の中身を読みます。テンプレートの中では <code>.value</code> を書かなくても、Vue が中身を出します。このとき「この係が読んだ」と記録されます。' },
  ],
}

/** 場面4: React の state */
export const reactState: Setup = {
  mode: 'state', initial: 0, name: 'count', app: 'カウンター', button: '＋1', fn: 'カウンター', setter: 'setCount',
  lines: [
    { role: 'fn', code: 'function カウンター() {', explain: '画面の部品(コンポーネント)を作る関数です。React は、描くたびに、この関数を最初の行から呼びます。' },
    { role: 'decl', code: '  const [count, setCount] = useState(0)', explain: 'React に 0 を預けます。返ってくるのは、この回の値 <code>count</code> と、次の値を頼む関数 <code>setCount</code> の2つです。' },
    { role: 'handler', code: '  function ふやす() {', explain: HANDLER('＋1') },
    { role: 'body', code: '    setCount(count + 1)', explain: '「次は count + 1 で描いて」と React に頼みます。この回の count は、書きかわりません。' },
    { role: 'end', code: '  }', explain: 'ふやすの終わりです。' },
    { role: 'view', code: '  return <p>{count}</p>', explain: '画面の形を返します。<code>{count}</code> には、この回に受け取った値が入ります。' },
    { role: 'end', code: '}', explain: '部品の関数の終わりです。' },
  ],
}

const SEAT_HANDLER = HANDLER('予約する')

/** 問い: AI が書いた、席を予約する画面。answer は model.ts の計算から決める */
export const quiz: { lead: string; setup: Setup }[] = [
  {
    lead: 'React',
    setup: {
      mode: 'local', initial: 10, name: 'seats', app: '残りの席', button: '予約する', fn: '予約画面',
      lines: [
        { role: 'fn', code: 'function 予約画面() {', explain: '画面の部品(コンポーネント)を作る関数です。React は、描くたびに、この関数を最初の行から呼びます。' },
        { role: 'decl', code: '  let seats = 10', explain: '関数の中で、変数 seats を作り、10 を入れます。' },
        { role: 'handler', code: '  function 予約する() {', explain: SEAT_HANDLER },
        { role: 'body', code: '    seats = seats - 1', explain: 'seats から 1 を引いて、入れ直します。' },
        { role: 'end', code: '  }', explain: '予約するの終わりです。' },
        { role: 'view', code: '  return <p>{seats}</p>', explain: '画面の形を返します。<code>{seats}</code> には、このとき seats に入っている値が入ります。' },
        { role: 'end', code: '}', explain: '部品の関数の終わりです。' },
      ],
    },
  },
  {
    lead: 'Vue',
    setup: {
      mode: 'ref', initial: 10, name: 'seats', app: '残りの席', button: '予約する',
      lines: [
        { role: 'decl', code: 'const seats = ref(10)', explain: '10 を箱に入れて、その箱を seats と名づけます。' },
        { role: 'handler', code: 'function 予約する() {', explain: SEAT_HANDLER },
        { role: 'body', code: '  seats.value = seats.value - 1', explain: '箱の中身(<code>.value</code>)から 1 を引いて、書き戻します。' },
        { role: 'end', code: '}', explain: '予約するの終わりです。' },
        { role: 'view', before: '画面の形(テンプレート)', code: '<p>{{ seats }}</p>', explain: '描くときに、seats の中身を読んで出します。' },
      ],
    },
  },
  {
    lead: 'React',
    setup: {
      mode: 'state', initial: 10, name: 'seats', app: '残りの席', button: '予約する', fn: '予約画面', setter: 'setSeats',
      lines: [
        { role: 'fn', code: 'function 予約画面() {', explain: '画面の部品(コンポーネント)を作る関数です。React は、描くたびに、この関数を最初の行から呼びます。' },
        { role: 'decl', code: '  const [seats, setSeats] = useState(10)', explain: 'useState で 10 を用意します。返ってくるのは、この回の値 <code>seats</code> と、関数 <code>setSeats</code> の2つです。' },
        { role: 'handler', code: '  function 予約する() {', explain: SEAT_HANDLER },
        { role: 'body', code: '    setSeats(seats - 1)', explain: 'setSeats に、seats - 1 を渡します。' },
        { role: 'end', code: '  }', explain: '予約するの終わりです。' },
        { role: 'view', code: '  return <p>{seats}</p>', explain: '画面の形を返します。<code>{seats}</code> には、この回に受け取った値が入ります。' },
        { role: 'end', code: '}', explain: '部品の関数の終わりです。' },
      ],
    },
  },
]
