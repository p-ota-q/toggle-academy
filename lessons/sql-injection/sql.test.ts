import { test } from 'node:test'
import assert from 'node:assert/strict'
import { APOSTROPHE, CRAFTED, FIXED, JOINED, MEMBERS, NAME_ONLY, NAME_ONLY_PLACED, PLACED, PLAIN, found, join, own, readChars, runSql } from './sql.ts'
import { CODE_JOIN, CODE_PLACE, OTHER_LINES } from './code.ts'

const sent = (input: string) => join(JOINED.before, input, JOINED.after)
const text = (chars: { ch: string }[]) => chars.map((c) => c.ch).join('')
/** 検索欄に書かれた文字のうち、命令や値の印として読まれた文字 */
const userAsCommand = (input: string) => {
  const chars = sent(input)
  const { reading } = readChars(chars)
  return chars.filter((c, i) => c.user && reading[i] !== 'val').map((c) => c.ch).join('')
}

test('画面に出す SQL は、そのまま DB に送れる形になっている', () => {
  assert.equal(text(sent(PLAIN)), "SELECT 名前 FROM 会員 WHERE 公開 = 'はい' AND 名前 = 'ken'")
  assert.equal(text(sent(CRAFTED)), "SELECT 名前 FROM 会員 WHERE 公開 = 'はい' AND 名前 = 'ken' OR 'あ' = 'あ'")
  assert.equal(PLACED, "SELECT 名前 FROM 会員 WHERE 公開 = 'はい' AND 名前 = ?")
})

test('ふつうの名前は、検索欄の文字が全部、値として読まれる', () => {
  const out = runSql(sent(PLAIN))
  assert.equal(out.error, false)
  assert.equal(userAsCommand(PLAIN), '')
  assert.deepEqual(found(out), ['ken'])
})

test("ken's と書くと、' で値が終わったと読まれ、残りが命令として読めずにエラーになる", () => {
  assert.equal(userAsCommand(APOSTROPHE), "'s")
  assert.equal(readChars(sent(APOSTROPHE)).open, true)
  const out = runSql(sent(APOSTROPHE))
  assert.equal(out.error, true)
  assert.deepEqual(found(out), [])
})

test('記号を混ぜた文字は、続きが命令として読まれ、非公開の会員まで全員が返る', () => {
  assert.equal(userAsCommand(CRAFTED), "' OR '' = '")
  const out = runSql(sent(CRAFTED))
  assert.equal(out.error, false)
  assert.deepEqual(found(out), MEMBERS.map((m) => m.name))
  assert.ok(MEMBERS.some((m) => !m.open))
})

test('値を ? の場所に別に渡すと、何を書かれてもただの文字になる', () => {
  const crafted = runSql(own(PLACED), [CRAFTED])
  assert.equal(crafted.error, false)
  assert.deepEqual(found(crafted), [])
  // 命令の文の中に、検索欄の文字は1字もない
  assert.ok(readChars(own(PLACED)).reading.includes('slot'))
  assert.deepEqual(found(runSql(own(PLACED), [APOSTROPHE])), ["ken's"])
  assert.deepEqual(found(runSql(own(PLACED), [PLAIN])), ['ken'])
})

test('別の画面の3つの文', () => {
  assert.deepEqual(found(runSql(own(FIXED))), ['ken', "ken's", 'みき'])
  assert.deepEqual(found(runSql(join(NAME_ONLY.before, CRAFTED, NAME_ONLY.after))), MEMBERS.map((m) => m.name))
  assert.deepEqual(found(runSql(own(NAME_ONLY_PLACED), [CRAFTED])), [])
})

test("値の中で '' と2つ重ねると、' という1文字として読まれる", () => {
  const out = runSql(sent("ken''s"))
  assert.equal(out.error, false)
  assert.deepEqual(found(out), ["ken's"])
})

test('AND は OR より先にまとまる', () => {
  // 公開 = 'いいえ' の人も、OR のうしろが正しければ返る
  const out = runSql(own("SELECT 名前 FROM 会員 WHERE 公開 = 'はい' AND 名前 = 'ken' OR 名前 = 'そら'"))
  assert.deepEqual(found(out), ['ken', 'そら'])
})

/** 画面に出す文字だけを取り出す(テストで比べるため。HTML として使うものではない) */
const shown = (html: string) =>
  html
    .split('<')
    .map((part, i) => (i ? part.slice(part.indexOf('>') + 1) : part))
    .join('')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

test('画面に出すサーバーのコードは、JavaScript として読める形になっている', () => {
  assert.equal(shown(CODE_JOIN), `db.query("SELECT 名前 FROM 会員 WHERE 公開 = 'はい' AND 名前 = '" + 入力 + "'")`)
  assert.equal(shown(CODE_PLACE), `db.query("SELECT 名前 FROM 会員 WHERE 公開 = 'はい' AND 名前 = ?", [入力])`)
  assert.deepEqual(OTHER_LINES.map((l) => shown(l.html)), [
    `db.query("SELECT 名前 FROM 会員 WHERE 公開 = 'はい'")`,
    'db.query(`SELECT 名前 FROM 会員 WHERE 名前 = \'${入力}\'`)',
    'db.query("SELECT 名前 FROM 会員 WHERE 名前 = ?", [入力])',
  ])
})
