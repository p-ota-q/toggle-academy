// サーバーのコードを、画面に出す形(HTML)にする。文字の部分と、検索欄の文字(入力)を、色で分ける
import { FIXED, JOINED, NAME_ONLY, NAME_ONLY_PLACED, PLACED } from './sql.ts'

export const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
/** プログラムの中に書いた文字(" や ` で囲んだところ) */
const str = (s: string) => `<span class="str">${escape(s)}</span>`
/** 検索欄に書かれた文字が入っている変数 */
const INPUT = '<span class="in">入力</span>'
const op = (s: string) => `<b class="op">${escape(s)}</b>`

/** 入力を、+ で命令の文につなぐ */
export const CODE_JOIN = `db.query(${str(`"${JOINED.before}"`)} ${op('+')} ${INPUT} ${op('+')} ${str(`"${JOINED.after}"`)})`
/** 値の場所を ? にして、入力は別に渡す */
export const CODE_PLACE = `db.query(${str(`"${PLACED}"`)}, [${INPUT}])`

/** 別の画面のコード。どれも同じ会員の表に頼む */
export const OTHER_LINES = [
  { html: `db.query(${str(`"${FIXED}"`)})`, kind: 'fixed' },
  { html: `db.query(${str('`' + NAME_ONLY.before)}${op('${')}${INPUT}${op('}')}${str(NAME_ONLY.after + '`')})`, kind: 'join' },
  { html: `db.query(${str(`"${NAME_ONLY_PLACED}"`)}, [${INPUT}])`, kind: 'place' },
] as const
