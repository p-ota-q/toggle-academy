// コードと、書いてあるとおりの読み上げと、書いた人の頭の中の文を、同じデータから作る。
// 画面の答えは台本ではなく、ここで本当に計算した値から出す(テストは sim.test.ts)。

/** コードの1かけら。k は色分け、id は「この部分を光らせる」ための名前 */
export interface Seg {
  t: string
  k?: 'kw' | 'str' | 'num' | 'op' | 'fn'
  id?: string
}

/** 書いた人の頭の中の文の1かけら */
export interface Thought {
  id: string
  text: string
}

/** 書いてあるとおりに読み上げた1かけら。same は頭の中と同じ意味か。memo は頭の中のどこと比べるか */
export interface Piece {
  id: string
  text: string
  same: boolean
  memo: string[]
  /** 具体的な値で読んだときの答え(はい、いいえ、する、飛ばす) */
  chip?: string
  /** 答えが「いいえ」「飛ばす」のときは、灰色にする */
  off?: boolean
}

export interface Program {
  thought: Thought[]
  code: Seg[][]
  /** 行ごとの読み上げ。空の行(閉じかっこ)は読まない */
  reading: Piece[][]
}

export const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`

/* ---------- 1. 送料 ---------- */

export type Cmp = '>' | '>='
/** 決まりの境目 */
export const LINE = 5000
export const BASE_FEE = 500

/** コードを本当に実行した送料 */
export function fee(total: number, cmp: Cmp) {
  let shipping = BASE_FEE
  if (cmp === '>' ? total > LINE : total >= LINE) shipping = 0
  return shipping
}
/** 書いた人が思っていた送料 */
export const meantFee = (total: number) => (total >= LINE ? 0 : BASE_FEE)

export function shipping(cmp: Cmp, total = LINE): Program {
  const yes = cmp === '>' ? total > LINE : total >= LINE
  return {
    thought: [
      { id: 'base', text: '送料はふつう500円。' },
      { id: 'cond', text: '合計が5,000円以上' },
      { id: 'then', text: 'なら、' },
      { id: 'free', text: '送料を0円にする。' },
    ],
    code: [
      [{ t: 'let', k: 'kw' }, { t: ' 送料 = ' }, { t: '500', k: 'num' }],
      [{ t: 'if', k: 'kw' }, { t: ' (合計 ' }, { t: cmp, k: 'op', id: 'gap' }, { t: ' ' }, { t: '5000', k: 'num' }, { t: ') {' }],
      [{ t: '  送料 = ' }, { t: '0', k: 'num' }],
      [{ t: '}' }],
    ],
    reading: [
      [{ id: 'base', text: '送料の箱に 500 を入れる', same: true, memo: ['base'] }],
      [
        { id: 'if', text: 'もし', same: true, memo: ['then'] },
        {
          id: 'gap',
          text: cmp === '>' ? `合計が ${LINE} より大きい` : `合計が ${LINE} 以上`,
          same: cmp === '>=',
          memo: ['cond'],
          chip: yes ? 'はい' : 'いいえ',
          off: !yes,
        },
        { id: 'then', text: 'なら', same: true, memo: ['then'] },
      ],
      [{ id: 'free', text: '送料の箱に 0 を入れる', same: true, memo: ['free'], chip: yes ? 'する' : '飛ばす', off: !yes }],
      [],
    ],
  }
}

/* ---------- 2. アラーム ---------- */

export type Join = '||' | '&&'
export const DAYS = ['月', '火', '水', '木', '金', '土', '日'] as const
export type Day = (typeof DAYS)[number]

/** コードを本当に実行して、鳴るかどうか */
export function rings(day: Day, join: Join) {
  const notSat = day !== '土'
  const notSun = day !== '日'
  return join === '||' ? notSat || notSun : notSat && notSun
}
/** 書いた人が思っていたこと: 土曜でも日曜でもない日に鳴らす */
export const meantRing = (day: Day) => day !== '土' && day !== '日'

const yn = (v: boolean) => (v ? 'はい' : 'いいえ')

export function alarm(join: Join, day: Day = '土'): Program {
  const notSat = day !== '土'
  const notSun = day !== '日'
  const go = rings(day, join)
  return {
    thought: [
      { id: 'sat', text: '土曜でもなく、' },
      { id: 'sun', text: '日曜でもない' },
      { id: 'when', text: '日に、' },
      { id: 'ring', text: 'アラームを鳴らす。' },
    ],
    code: [
      [
        { t: 'if', k: 'kw' },
        { t: ' (曜日 !== ' },
        { t: '"土"', k: 'str' },
        { t: ' ' },
        { t: join, k: 'op', id: 'gap' },
        { t: ' 曜日 !== ' },
        { t: '"日"', k: 'str' },
        { t: ') {' },
      ],
      [{ t: '  ' }, { t: 'アラームを鳴らす', k: 'fn' }, { t: '()' }],
      [{ t: '}' }],
    ],
    reading: [
      [
        { id: 'if', text: 'もし', same: true, memo: ['when'] },
        { id: 'sat', text: '曜日が「土」ではない', same: true, memo: ['sat'], chip: yn(notSat), off: !notSat },
        // 頭の中は「土曜でもなく、日曜でもない」の両方。「または」は、どちらか1つでよい
        { id: 'gap', text: join === '||' ? 'または' : 'かつ', same: join === '&&', memo: ['sat', 'sun'] },
        { id: 'sun', text: '曜日が「日」ではない', same: true, memo: ['sun'], chip: yn(notSun), off: !notSun },
        { id: 'then', text: 'なら', same: true, memo: ['when'] },
      ],
      [{ id: 'ring', text: 'アラームを鳴らす', same: true, memo: ['ring'], chip: go ? 'する' : '飛ばす', off: !go }],
      [],
    ],
  }
}

/* ---------- 3. あいさつ ---------- */

export const NAME = 'さくら'

/** 画面に出る文字。quoted なら、"名前" という文字そのものをつなぐ */
export const greeting = (quoted: boolean) => `こんにちは、${quoted ? '名前' : NAME}さん`

export function hello(quoted: boolean): Program {
  return {
    thought: [
      { id: 'box', text: '名前の箱に入れた名前を使って、' },
      { id: 'say', text: '「こんにちは、さくらさん」と出す。' },
    ],
    code: [
      [{ t: 'let', k: 'kw' }, { t: ' 名前 = ' }, { t: `"${NAME}"`, k: 'str' }],
      [
        { t: '画面に出す', k: 'fn' },
        { t: '(' },
        { t: '"こんにちは、"', k: 'str' },
        { t: ' + ' },
        quoted ? { t: '"名前"', k: 'str', id: 'gap' } : { t: '名前', id: 'gap' },
        { t: ' + ' },
        { t: '"さん"', k: 'str' },
        { t: ')' },
      ],
    ],
    reading: [
      [{ id: 'box', text: `名前の箱に「${NAME}」を入れる`, same: true, memo: ['box'] }],
      [
        { id: 'hi', text: '「こんにちは、」と', same: true, memo: ['say'] },
        quoted
          ? { id: 'gap', text: '「名前」という文字と', same: false, memo: ['box'] }
          : { id: 'gap', text: `名前の箱の中身「${NAME}」と`, same: true, memo: ['box'] },
        { id: 'san', text: '「さん」を', same: true, memo: ['say'] },
        { id: 'out', text: 'つないで画面に出す', same: true, memo: ['say'] },
      ],
    ],
  }
}

/** コードの1行を、画面に出すための HTML にする */
export function codeHtml(line: Seg[]) {
  return line
    .map((s) => {
      const text = escape(s.t)
      const cls = [s.k ?? '', s.id ? `seg-${s.id}` : ''].filter(Boolean).join(' ')
      return cls ? `<span class="${cls}">${text}</span>` : text
    })
    .join('')
}

export const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
