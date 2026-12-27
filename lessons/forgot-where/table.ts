// 会員の表と、SQL の UPDATE と SELECT COUNT(*) の計算。画面から切り離して、テストで確かめる。
// 名前は、ありふれた名字と名前を組み合わせて作った架空のもの。

export const COUNT = 400
/** 名前を直したい人の番号 */
export const TARGET = 128
export const OLD = '田中 一郎'
export const NEW = '田中 一朗'
/** 名前が同じ「田中 一郎」さん。都道府県が違う、別の人 */
export const NAMESAKES = [57, TARGET, 311]

export interface Member {
  no: number
  name: string
  pref: string
}

/** WHERE の条件。null は WHERE がないこと */
export type Where = { col: '番号'; value: number } | { col: '名前'; value: string } | null

const SURNAMES = ['佐藤', '鈴木', '高橋', '伊藤', '渡辺', '山本', '中村', '小林', '加藤', '吉田', '山田', '佐々木', '山口', '松本', '井上', '木村', '林', '清水', '森', '池田', '橋本', '阿部', '石川', '石井', '前田', '藤田', '小川', '岡田', '後藤', '田中']
const GIVEN = ['陽菜', '結衣', '大翔', '蓮', '美咲', '翔太', 'さくら', '大輔', '健太', '愛', '直子', '誠', '恵', '拓也', '彩', '裕子', '達也', '真由美', '浩', '由美', '学', '千尋', '亮', '舞', '悠真', '花', '修', '明美', '颯太', '和也', '綾', '剛', '優子']
const PREFS = ['北海道', '宮城県', '東京都', '神奈川県', '埼玉県', '愛知県', '大阪府', '兵庫県', '広島県', '福岡県', '静岡県', '新潟県']
const PLACE: Record<number, string> = { 57: '北海道', [TARGET]: '福岡県', 311: '宮城県' }

/** 会員の表の、始めの状態。いつ呼んでも同じ表を新しく作る */
export function members(): Member[] {
  return Array.from({ length: COUNT }, (_, i) => {
    const no = i + 1
    const pref = PLACE[no] ?? PREFS[(i * 5 + 3) % PREFS.length]
    if (NAMESAKES.includes(no)) return { no, name: OLD, pref }
    let name = `${SURNAMES[(i * 7) % SURNAMES.length]} ${GIVEN[(i * 11 + Math.floor(i / 30)) % GIVEN.length]}`
    // 田中 一郎さんと田中 一朗さんは、決めた3人のほかにはいない
    if (name === OLD || name === NEW) name = `田中 ${GIVEN[i % 5]}`
    return { no, name, pref }
  })
}

const matches = (m: Member, where: Where) => !where || (where.col === '番号' ? m.no === where.value : m.name === where.value)

/** WHERE に合う行の番号。WHERE がなければ、表の全部の行 */
export const hitsOf = (rows: Member[], where: Where) => rows.filter((m) => matches(m, where)).map((m) => m.no)

/** UPDATE 会員 SET 名前 = name WHERE ...。DB は確かめずに、合う行を全部書きかえる。前の名前は、どこにも残さない */
export function update(rows: Member[], where: Where, name: string) {
  const changed = hitsOf(rows, where)
  return { rows: rows.map((m) => (matches(m, where) ? { ...m, name } : m)), changed }
}

/** SELECT COUNT(*) FROM 会員 WHERE ...。数えるだけで、表は変えない */
export const count = (rows: Member[], where: Where) => hitsOf(rows, where).length

/** 表の中の、違う名前の数 */
export const kinds = (rows: Member[]) => new Set(rows.map((m) => m.name)).size

/** 表の一部として見せる3行。当たった行が3行以上ならその3行、少なければ、当たった行とその前後 */
export function lensRows(hits: number[], around = TARGET) {
  if (hits.length >= 3 && hits.length < COUNT) return hits.slice(0, 3)
  const mid = hits.length && hits.length < COUNT ? hits[0] : around
  const first = Math.min(Math.max(1, mid - 1), COUNT - 2)
  return [first, first + 1, first + 2]
}

/** SQL の WHERE の1行 */
export const whereText = (where: Exclude<Where, null>) => `WHERE ${where.col} = ${typeof where.value === 'number' ? where.value : `'${where.value}'`}`

/** 画面に出す SQL を、DB に送れる1文にする */
export function sqlText(head: string[], where: Where) {
  return `${[...head, ...(where ? [whereText(where)] : [])].join(' ')};`
}

/** DB の返事。書きかえた行の数と、かかった時間(この大きさの表なら、一瞬) */
export const updated = (n: number) => `${n}行を書きかえました(${n > 100 ? '0.02' : '0.01'}秒)`
export const counted = (n: number) => `数えた結果: ${n}行(0.01秒)`
