// 口コミが、読んだ人のブラウザでどう出るか、そこで動いた命令がサーバーに何を頼めるかを、計算だけで書いたもの。
// 本物の HTML の読み方と、ログインの印(クッキーなど)の働きを、このレッスンに出てくる形だけに絞って写した。
// 画面に出すときも、本物のプログラムは動かさない。命令の中身は書かない(悪用の手順にしないため)。

/* ---------- 書かれた文字 ---------- */

/** 書かれたもののひとかたまり。bold は <b>…</b>、img は命令の付いた <img> のタグ */
export type Token = { kind: 'text'; text: string } | { kind: 'bold'; text: string } | { kind: 'img' }
const t = (text: string): Token => ({ kind: 'text', text })

export type Field = 'name' | 'title' | 'body' | 'note'

/** 命令の付いたタグを書いた口コミ。名前、題名、本文は、お客さんが書いた */
export const REVIEW: Record<Exclude<Field, 'note'>, Token[]> = {
  name: [t('パン好き')],
  title: [{ kind: 'bold', text: '最高' }, t('のくるみパン')],
  body: [t('とてもおいしかったです'), { kind: 'img' }],
}
/** 店のお知らせ。アプリを作った人がコードに書いた */
export const NOTE: Token[] = [{ kind: 'bold', text: '焼きたて' }, t('は朝9時から')]
export const NOTE_SOURCE = '<b>焼きたて</b>は朝9時から'

/** 書かれたとおりの文字。命令は、中身を書かずに箱にする */
export type Src = { text: string } | { program: true }
export function source(tokens: Token[]): Src[] {
  const out: Src[] = []
  const add = (text: string) => {
    const last = out.at(-1)
    if (last && 'text' in last) last.text += text
    else out.push({ text })
  }
  for (const tk of tokens) {
    if (tk.kind === 'text') add(tk.text)
    else if (tk.kind === 'bold') add(`<b>${tk.text}</b>`)
    else {
      add('<img src="…" ')
      out.push({ program: true })
      add('>')
    }
  }
  return out
}

/* ---------- 画面に出るもの ---------- */

/** text: 文字。bold: 太字。image: 画像の枠(読めない画像)。program: 動いた命令。box: 命令の箱を、文字として見せたもの(動かない) */
export type Piece = { kind: 'text'; text: string } | { kind: 'bold'; text: string } | { kind: 'image' } | { kind: 'program' } | { kind: 'box' }
export type As = 'text' | 'html'

/** 書かれたものを、文字として入れたか、HTML として入れたかで、画面に出るものを作る */
export function show(tokens: Token[], as: As): Piece[] {
  if (as === 'text') return source(tokens).map((s) => ('text' in s ? { kind: 'text', text: s.text } : { kind: 'box' }))
  return tokens.flatMap((tk): Piece[] => {
    if (tk.kind === 'img') return [{ kind: 'image' }, { kind: 'program' }]
    return [tk.kind === 'bold' ? { kind: 'bold', text: tk.text } : { kind: 'text', text: tk.text }]
  })
}
export const runs = (pieces: Piece[]) => pieces.some((p) => p.kind === 'program')
/** 画面に見える文字だけ(テストと読み上げ用)。動いた命令と画像の枠は、文字としては見えない */
export const plain = (pieces: Piece[]) => pieces.map((p) => (p.kind === 'text' || p.kind === 'bold' ? p.text : p.kind === 'box' ? '命令' : '')).join('')

/* ---------- サーバーと、ログインの印 ---------- */

export type Viewer = 'a' | 'boss'
export const VIEWERS: Record<Viewer, { name: string; role: string }> = {
  a: { name: 'Aさん', role: 'お客さん' },
  boss: { name: '店長', role: '店長' },
}
/** 店にある注文の数(架空) */
export const ALL_ORDERS = 128

/** ブラウザが送る頼み。by は、だれが送らせたか。サーバーには届かない */
export interface Request {
  ask: 'orders'
  login: Viewer
  by: 'person' | 'program'
}
/** ブラウザは、そのサイトへの頼みに、開いている人のログインの印を毎回付ける。ページの中の命令が頼んでも同じ */
export const request = (viewer: Viewer, by: Request['by']): Request => ({ ask: 'orders', login: viewer, by })
/** サーバーに届く形。だれが押したか(人か、命令か)は入っていない */
export const arrive = ({ ask, login }: Request) => ({ ask, login })

/** サーバーは、ログインの印を見て、その人に見せてよい注文だけを返す */
export function answer(arrived: ReturnType<typeof arrive>) {
  return arrived.login === 'boss'
    ? { label: 'お客さん全員の注文と住所', count: ALL_ORDERS }
    : { label: `${VIEWERS[arrived.login].name}の注文と住所`, count: 1 }
}

/* ---------- 口コミ欄を作るコード ---------- */

export type Framework = 'react' | 'vue'
export interface Line {
  src: string
  /** 画面のどこを作るか */
  field?: Field
  /** 文字として入れるか、HTML として入れるか */
  as?: As
  /** その文字を書いたのはだれか */
  by?: 'customer' | 'app'
  /** 行の意味(答えたあとに開ける) */
  explain: string
}

const REACT = (fixed: boolean): Line[] => [
  { src: `const NOTE = '${NOTE_SOURCE}'`, explain: '店のお知らせを、アプリを作った人がコードの中に書いています。' },
  { src: 'function Review({ review }) {', explain: '口コミ1件分の画面を作る部品です。review に、サーバーから届いた口コミが入っています。' },
  { src: '  return <li>', explain: '口コミ1件を、一覧の1行として作ります。' },
  { src: '    <b>{review.name}</b>', field: 'name', as: 'text', by: 'customer', explain: '名前を <code>{ }</code> で入れます。React は記号をエスケープしてから、文字として入れます。' },
  { src: '    <p>{review.title}</p>', field: 'title', as: 'text', by: 'customer', explain: '題名も <code>{ }</code> で入れます。<code>&lt;b&gt;</code> と書かれていても、記号のまま出ます。' },
  fixed
    ? { src: '    <div>{review.body}</div>', field: 'body', as: 'text', by: 'customer', explain: '本文も <code>{ }</code> で、文字として入れるようにしました。改行を残したいときは、CSS の <code>white-space: pre-wrap</code> で残せます。' }
    : { src: '    <div dangerouslySetInnerHTML={{ __html: review.body }} />', field: 'body', as: 'html', by: 'customer', explain: '本文を HTML として入れます。本文の改行や太字を残したくて、こう書くことがあります。お客さんが書いたタグも、そのままタグとして読まれます。' },
  { src: '    <p dangerouslySetInnerHTML={{ __html: NOTE }} />', field: 'note', as: 'html', by: 'app', explain: '店のお知らせを、太字を残すために HTML として入れます。中身は1行目でアプリを作った人が書いたもので、お客さんには変えられません。' },
  { src: '  </li>', explain: '1行の終わりです。' },
  { src: '}', explain: '部品の終わりです。' },
]
const VUE = (fixed: boolean): Line[] => [
  { src: '<template>', explain: 'ここから、口コミ1件分の画面の形を書きます。review に、サーバーから届いた口コミが入っています。' },
  { src: '  <li>', explain: '口コミ1件を、一覧の1行として作ります。' },
  { src: '    <b>{{ review.name }}</b>', field: 'name', as: 'text', by: 'customer', explain: '名前を <code>{{ }}</code> で入れます。Vue は、これを文字として入れます。' },
  fixed
    ? { src: '    <div>{{ review.body }}</div>', field: 'body', as: 'text', by: 'customer', explain: '本文も <code>{{ }}</code> で、文字として入れるようにしました。' }
    : { src: '    <div v-html="review.body"></div>', field: 'body', as: 'html', by: 'customer', explain: '本文を、v-html で HTML として入れます。お客さんが書いたタグも、そのままタグとして読まれます。' },
  { src: '    <p>{{ review.title }}</p>', field: 'title', as: 'text', by: 'customer', explain: '題名を <code>{{ }}</code> で入れます。<code>&lt;b&gt;</code> と書かれていても、記号のまま出ます。' },
  { src: `    <p v-html="'${NOTE_SOURCE}'"></p>`, field: 'note', as: 'html', by: 'app', explain: '店のお知らせを、v-html で HTML として入れます。中身はアプリを作った人がこの行に書いたもので、お客さんには変えられません。' },
  { src: '  </li>', explain: '1行の終わりです。' },
  { src: '</template>', explain: '画面の形の終わりです。' },
]
export const code = (fw: Framework, fixed = false) => (fw === 'react' ? REACT : VUE)(fixed)

/** お客さんが書いたものを、HTML として入れている行。命令が動くのは、ここ */
export const isHole = (l: Line) => l.as === 'html' && l.by === 'customer'
export const holeAt = (fw: Framework) => code(fw).findIndex(isHole)

/** コードのとおりに作った、口コミ1件分の画面 */
export function page(lines: Line[]): Record<Field, Piece[]> {
  const out = {} as Record<Field, Piece[]>
  for (const l of lines) if (l.field && l.as) out[l.field] = show(l.field === 'note' ? NOTE : REVIEW[l.field], l.as)
  return out
}
