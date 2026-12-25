// 画面に出すコード。まとまりごとに、タップすると意味が開く(W15)。動きは model.ts が計算する
import type { Setup } from './stage.ts'

const HANDLER = (name: string) => `画面の「${name}」を押すと動く関数です。ボタンとこの関数をつなぐ行は、短くするために省いています。`
const COMPONENT = '画面の部品(コンポーネント)を作る関数です。React は、描くたびに、この関数を最初の行から呼びます。'

/** 場面1と2: Vue で、ふつうの変数を使う */
export const vuePlain: Setup = {
  mode: 'plain', initial: 0, name: 'count', app: 'カウンター', button: '＋1',
  blocks: [
    { lines: [['decl', 'let count = 0']], explain: 'count という変数を作り、0 を入れます。ふつうの JavaScript の変数です。' },
    {
      lines: [['handler', 'function ふやす() {'], ['body', '  count = count + 1'], ['end', '}']],
      explain: `${HANDLER('＋1')}count に 1 を足して、入れ直します。プログラムの中の count は、本当に増えます。画面については、何もしていません。`,
    },
    {
      before: '画面の形(テンプレート)', lines: [['view', '<p>{{ count }}</p>']],
      explain: '<code>{{ }}</code> は「ここに値を入れる」という Vue の書き方です。画面を描くときに count を読んで、その数を出します。読むのは、描くときだけです。',
    },
  ],
}

/** 場面3: Vue の ref */
export const vueRef: Setup = {
  mode: 'ref', initial: 0, name: 'count', app: 'カウンター', button: '＋1',
  blocks: [
    { lines: [['decl', 'const count = ref(0)']], explain: '0 を ref の箱に入れて、その箱を count と名づけます。count は数ではなく、数の入った箱です。' },
    {
      lines: [['handler', 'function ふやす() {'], ['body', '  count.value = count.value + 1'], ['end', '}']],
      explain: `${HANDLER('＋1')}箱の中身(<code>.value</code>)を読んで、1 を足して書き戻します。描き直しを頼む行はありません。<code>.value</code> に書くと、Vue が気づきます。`,
    },
    {
      before: '画面の形(テンプレート)', lines: [['view', '<p>{{ count }}</p>']],
      explain: '描くときに、箱の中身を読みます。テンプレートの中では <code>.value</code> を書かなくても、Vue が中身を出します。このとき「この係が読んだ」と記録されます。',
    },
  ],
}

/** 場面4: React の state */
export const reactState: Setup = {
  mode: 'state', initial: 0, name: 'count', app: 'カウンター', button: '＋1', fn: 'カウンター', setter: 'setCount',
  blocks: [
    {
      lines: [['fn', 'function カウンター() {'], ['decl', '  const [count, setCount] = useState(0)']],
      explain: `${COMPONENT}<code>useState(0)</code> で React に 0 を預けます。返ってくるのは、この回の値 <code>count</code> と、次の値を頼む関数 <code>setCount</code> の2つです。`,
    },
    {
      lines: [['handler', '  function ふやす() {'], ['body', '    setCount(count + 1)'], ['end', '  }']],
      explain: `${HANDLER('＋1')}「次は count + 1 で描いて」と React に頼みます。この回の count は、書きかわりません。`,
    },
    {
      lines: [['view', '  return <p>{count}</p>'], ['end', '}']],
      explain: '画面の形を返します。<code>{count}</code> には、この回に受け取った値が入ります。',
    },
  ],
}

const SEAT_HANDLER = HANDLER('予約する')

/** 問い: AI が書いた、席を予約する画面。正解は、選んだ答えと model.ts の計算を比べて決める */
export const quiz: { lead: string; setup: Setup }[] = [
  {
    lead: 'React',
    setup: {
      mode: 'local', initial: 10, name: 'seats', app: '残りの席', button: '予約する', fn: '予約画面',
      blocks: [
        { lines: [['fn', 'function 予約画面() {'], ['decl', '  let seats = 10']], explain: `${COMPONENT}関数の中で変数 seats を作り、10 を入れます。` },
        { lines: [['handler', '  function 予約する() {'], ['body', '    seats = seats - 1'], ['end', '  }']], explain: `${SEAT_HANDLER}seats から 1 を引いて、入れ直します。` },
        { lines: [['view', '  return <p>{seats}</p>'], ['end', '}']], explain: '画面の形を返します。<code>{seats}</code> には、このとき seats に入っている値が入ります。' },
      ],
    },
  },
  {
    lead: 'Vue',
    setup: {
      mode: 'ref', initial: 10, name: 'seats', app: '残りの席', button: '予約する',
      blocks: [
        { lines: [['decl', 'const seats = ref(10)']], explain: '10 を箱に入れて、その箱を seats と名づけます。' },
        { lines: [['handler', 'function 予約する() {'], ['body', '  seats.value = seats.value - 1'], ['end', '}']], explain: `${SEAT_HANDLER}箱の中身(<code>.value</code>)から 1 を引いて、書き戻します。` },
        { before: '画面の形(テンプレート)', lines: [['view', '<p>{{ seats }}</p>']], explain: '描くときに、seats の中身を読んで出します。' },
      ],
    },
  },
  {
    lead: 'React',
    setup: {
      mode: 'state', initial: 10, name: 'seats', app: '残りの席', button: '予約する', fn: '予約画面', setter: 'setSeats',
      blocks: [
        { lines: [['fn', 'function 予約画面() {'], ['decl', '  const [seats, setSeats] = useState(10)']], explain: `${COMPONENT}<code>useState(10)</code> で 10 を用意します。返ってくるのは、この回の値 <code>seats</code> と、関数 <code>setSeats</code> の2つです。` },
        { lines: [['handler', '  function 予約する() {'], ['body', '    setSeats(seats - 1)'], ['end', '  }']], explain: `${SEAT_HANDLER}setSeats に、seats - 1 を渡します。` },
        { lines: [['view', '  return <p>{seats}</p>'], ['end', '}']], explain: '画面の形を返します。<code>{seats}</code> には、この回に受け取った値が入ります。' },
      ],
    },
  },
]
