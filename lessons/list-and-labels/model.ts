// 値の持ち方の計算。画面(main.ts)とは切り離して、テスト(model.test.ts)で確かめる。
// 取り出すのは、本物の JavaScript の配列とオブジェクトから。絵の結果は、台本ではなくこの計算で決まる

/** 1つの値。key はオブジェクトのときの名札。配列のときは、絵の中で同じ値を追いかけるための目印にだけ使う */
export interface Item {
  key: string
  value: string
  /** 数なので、コードでは "" を付けずに書く */
  num?: boolean
}

/** 取り出し方。番号(配列)か、名札(オブジェクト)か */
export type Ref = { index: number } | { key: string }

export const asArray = (items: Item[]): string[] => items.map((i) => i.value)
export const asObject = (items: Item[]): Record<string, string> => Object.fromEntries(items.map((i) => [i.key, i.value]))

/** at 番目に item を入れる。at より後ろは、1つずつ後ろへずれる */
export function insert(items: Item[], at: number, item: Item): Item[] {
  return [...items.slice(0, at), item, ...items.slice(at)]
}

/** 本物の配列やオブジェクトから取り出す。無い番号や名札なら undefined(エラーにはならない) */
export function pick(items: Item[], ref: Ref): string | undefined {
  if ('index' in ref) return asArray(items)[ref.index]
  return asObject(items)[ref.key]
}

/** 画面やラベルに印刷したときの文字。`${x}` と同じで、undefined は "undefined" と出る */
export const printed = (value: string | undefined) => `${value}`

/* ---- 1. users[1] ---- */
export const USERS = ['あおい', 'けん', 'みお']

/* ---- 2〜4. 宛名ラベル ---- */
export const ADDRESS = 'ほしぞら町 3-4'
/** お客さん1人分。名前、電話、住所の順 */
export const CUSTOMER: Item[] = [
  { key: 'name', value: 'はな' },
  { key: 'tel', value: '090-0000-0000' },
  { key: 'address', value: ADDRESS },
]
/** 3か月後に足す値。電話の次(2番)に入れる */
export const EMAIL: Item = { key: 'email', value: 'hana@example.com' }
export const EMAIL_AT = 2
export const withEmail = (items: Item[]) => insert(items, EMAIL_AT, EMAIL)

/** ラベルの欄。どの値が入れば正しいか */
export const FIELDS = [
  { key: 'name', label: 'お名前' },
  { key: 'tel', label: '電話' },
  { key: 'address', label: '住所' },
] as const
export type FieldKey = (typeof FIELDS)[number]['key']

/** 番号で取り出すラベル。住所の欄の番号は、学ぶ人が選ぶ */
export const byIndex = (address: number): Ref[] => [{ index: 0 }, { index: 1 }, { index: address }]
/** 名札で取り出すラベル */
export const byKey: Ref[] = FIELDS.map((f) => ({ key: f.key }))

/** ラベルを印刷する。欄ごとの文字と、その欄に入るべき値だったか */
export function printLabel(items: Item[], refs: Ref[]) {
  const right = asObject(CUSTOMER)
  return FIELDS.map((field, i) => {
    const text = printed(pick(items, refs[i]))
    return { field: field.key, text, ok: text === right[field.key] }
  })
}
/** 荷物が届くか。住所の欄に、住所が印刷されたときだけ */
export const delivers = (items: Item[], refs: Ref[]) => printLabel(items, refs).every((f) => f.ok)

/* ---- 5. 初めて見るコード ---- */
export interface Card {
  id: string
  title: string
  /** 何を表示するか(画面の欄の名前) */
  shows: string
  shape: 'array' | 'object'
  /** 変数の名前 */
  name: string
  items: Item[]
  at: number
  add: Item
  ref: Ref
}
export const CARDS: Card[] = [
  {
    id: 'reserve',
    title: '予約の確認',
    shows: '日付',
    shape: 'object',
    name: 'reserve',
    items: [
      { key: 'name', value: 'そら' },
      { key: 'date', value: '12/30' },
      { key: 'people', value: '2', num: true },
    ],
    at: 1,
    add: { key: 'seat', value: '窓ぎわ' },
    ref: { key: 'date' },
  },
  {
    id: 'member',
    title: '部活の名簿',
    shows: 'クラス',
    shape: 'array',
    name: 'member',
    items: [
      { key: 'name', value: '陸' },
      { key: 'grade', value: '3年' },
      { key: 'class', value: '2組' },
    ],
    at: 1,
    add: { key: 'kana', value: 'りく' },
    ref: { index: 2 },
  },
  {
    id: 'photos',
    title: 'アルバムの表紙',
    shows: '表紙',
    shape: 'array',
    name: 'photos',
    items: [
      { key: 'sea', value: '海' },
      { key: 'mountain', value: '山' },
      { key: 'river', value: '川' },
    ],
    at: 2,
    add: { key: 'forest', value: '森' },
    ref: { index: 0 },
  },
]
/** 1つ入れたあとに、表示が変わってしまうか */
export const shifts = (card: Card) => pick(card.items, card.ref) !== pick(insert(card.items, card.at, card.add), card.ref)

/** コードに書くときの値 */
export const literal = (item: Item) => (item.num ? item.value : `"${item.value}"`)
/** 取り出すコード。user[2] や user.address */
export const access = (name: string, ref: Ref) => ('index' in ref ? `${name}[${ref.index}]` : `${name}.${ref.key}`)
