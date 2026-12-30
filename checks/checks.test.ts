// 確認そのものの確認。悪い例を、ちゃんと見つけるか
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listed, NOT_YET } from './not-yet.ts'
import { checkBuiltHtml, checkCode, checkLesson, checkLock, checkPrivacy, checkPullRequest, checkWorkflow, CSP, hasPrivateWord, taNames, walkIds } from './rules.ts'

const one = (problems: string[], pattern: RegExp) => {
  assert.equal(problems.length, 1, problems.join('\n') || '見つかりませんでした')
  assert.match(problems[0], pattern)
}

test('通信を呼ぶ書き方を見つける。見せるための文字は見逃す', () => {
  one(checkCode('a.ts', 'const x: number = 1; void fetch("/a" + x)'), /fetch/)
  one(checkCode('a.ts', 'navigator.sendBeacon("/a")'), /sendBeacon/)
  one(checkCode('a.ts', 'new globalThis["WebSocket"]("x")'), /WebSocket/)
  one(checkCode('a.ts', 'import x from "https://cdn.example.com/x.js"; x'), /外部のアドレス/)
  one(checkCode('a.ts', 'eval("1")'), /eval/)
  one(checkCode('a.ts', 'document.write("<p>x</p>")'), /document\.write/)
  one(checkCode('a.ts', 'window.document.writeln("x")'), /document\.writeln/)
  one(checkCode('a.ts', 'frame.contentDocument.write("x")'), /contentDocument\.write/)
  // write という名前のほかの関数は止めない(自分で作った関数、ファイルやストリームに書く関数)
  assert.deepEqual(checkCode('a.ts', 'const write = (s: string) => s; write("x"); stream.write("x"); log.write("x")'), [])
  one(checkCode('a.test.ts', 'test.skip("x", () => {})'), /飛ばす/)
  assert.deepEqual(checkCode('a.ts', 'const code = `fetch("/orders")` // fetch(1)\nshow(code)'), [])
})

const html = `<!DOCTYPE html><html lang="ja"><head><meta name="viewport" content="width=device-width"><meta name="referrer" content="no-referrer"><title>題名 | Toggle Academy</title><link rel="stylesheet" href="../../shared/base.css"></head><body><a class="ta-back" href="../../index.html">トップへ</a><h1>題名</h1><button id="scene-back"></button></body></html>`
const main = `import { createScenes } from '../../shared/scenes.ts'\ncreateScenes([])`
const lesson = (change: Partial<{ slug: string; html: string; main: string }> = {}) =>
  checkLesson({ slug: change.slug ?? 'good', files: { 'index.html': change.html ?? html, 'main.ts': change.main ?? main } }, new Set(['good']))

test('レッスンの作り', () => {
  assert.deepEqual(lesson(), [])
  one(lesson({ slug: 'other' }), /置き場所/)
  one(lesson({ html: html.replace('width=device-width', 'width=device-width, user-scalable=no') }), /拡大/)
  one(lesson({ html: html.replace('id="scene-back"', '') }), /基準1/)
  one(lesson({ main: main + "\nmission.innerHTML = '原因の = を、コードの中で<br>タップしてください。'" }), /W33/)
  assert.deepEqual(lesson({ main: main + "\nslip.innerHTML = '404<br>見つかりません。'" }), [])
  // テストのファイルは画面に出ないので、W33 の文の確認から外す
  assert.deepEqual(checkLesson({ slug: 'good', files: { 'index.html': html, 'main.ts': main, 'model.test.ts': "test('ひらがなのあとの<br>は消える', () => {})" } }, new Set(['good'])), [])
  one(checkLesson({ slug: 'good', files: { 'index.html': html, 'main.ts': main, 'style.css': '.mission { word-break: auto-phrase; }' } }, new Set(['good'])), /W33/)
  one(checkLesson({ slug: 'good', files: { 'index.html': html, 'main.ts': main, 'stage.ts': 'export const later = (f: () => void) => setTimeout(f, 500)' } }, new Set(['good'])), /W40/)
  assert.deepEqual(checkLesson({ slug: 'good', files: { 'index.html': html, 'main.ts': main, 'stage.ts': "import { pace } from '../../shared/dom.ts'\nexport const later = (f: () => void) => setTimeout(f, 500 * pace)" } }, new Set(['good'])), [])
  one(lesson({ main: 'show()' }), /createScenes/)
  one(lesson({ main: `${main}; show('× 不正解')` }), /基準4/)
  one(lesson({ html: html.replace('<h1>', '<textarea></textarea><h1>') }), /打ち込む/)
})

test('共通の部品の class 名(ta-)を、別の意味に使わない', () => {
  const shared = new Set(['ta-back', 'ta-ask', 'ta-term', 'ta-term-note', 'ta-term-host'])
  const check = (files: Record<string, string>) => checkLesson({ slug: 'good', files: { 'index.html': html, 'main.ts': main, ...files } }, new Set(['good']), shared)
  assert.deepEqual(check({}), [])
  // 前の名前のトップへのリンクは止める
  one(checkLesson({ slug: 'good', files: { 'index.html': html.replace('ta-back', 'back'), 'main.ts': main } }, new Set(['good']), shared), /ta-back/)
  // back や ask は、もう共通の部品の名前ではないので、レッスンが自分の意味で使ってよい
  assert.deepEqual(check({ 'style.css': '.card.back { border-color: red; } .dot.ask { fill: red; }', 'main.ts': `${main}\nel.className = 'card back'` }), [])
  // 共通の部品の名前を、同じ意味で使う・見た目を足すのはよい
  assert.deepEqual(check({ 'style.css': '.controls .ta-ask { margin: 0; } .ta-term-note code { font-weight: 700; }', 'main.ts': `${main}\np.className = 'ta-ask'\nconst host = '<p class="ta-term-host">'` }), [])
  // 共通の部品にない ta- の名前は止める
  one(check({ 'style.css': '.ta-card { color: red; }' }), /ta-card/)
  one(check({ 'main.ts': `${main}\nbox.className = 'box ta-box'` }), /ta-box/)
  // id(#ta-… や id="ta-…")、data-term などの属性の名前は数えない
  assert.deepEqual(check({ 'main.ts': `${main}\nconst x = '<button data-term="a" id="ta-note-1">'\n$('#ta-note-1')` }), [])
  // トップへのリンクの見た目を、ほかの要素に付けない
  one(check({ 'main.ts': `${main}\nconst b = '<button class="ta-back">戻る</button>'` }), /トップへ戻るリンク/)
  one(check({ 'main.ts': `${main}\nb.className = 'ta-back'` }), /トップへ戻るリンク/)
  // 言葉の補足を前の名前で書くと、押しても開かない
  one(check({ 'main.ts': `${main}\nconst t = '<button type="button" class="term" data-term="x">x</button>'` }), /前の class 名/)
  // テストのファイルは画面に出ないので見ない
  assert.deepEqual(check({ 'a.test.ts': "const x = 'ta-nothing'" }), [])
  assert.deepEqual(taNames('.ta-term-note p, #ta-x, data-term, toggle-academy:pace, `ta-term-note-${key}`'), ['ta-term-note'])
})

test('本物らしい宛先を見つける。例のためのものは見逃す', () => {
  one(checkPrivacy('a', '連絡先 taro@real-shop.co.jp'), /メール/)
  one(checkPrivacy('a', 'https://intra.real-shop.co.jp/x'), /URL/)
  one(checkPrivacy('a', '接続先は 52.10.20.30 です'), /IP/)
  one(checkPrivacy('a', '電話 03-1234-5678'), /電話/)
  one(checkPrivacy('a', '/Users/taro/work'), /フォルダ/)
  assert.deepEqual(checkPrivacy('a', 'a@example.com https://shop.example/x 203.0.113.7/32 0.0.0.0/0 192.168.0.5 090-0000-0000 2026-01-0203 version 1.2.3'), [])
})

test('出してはいけない言葉', () => {
  assert.equal(hasPrivateWord(['株式会社ＡＢＣ商店の話'], 'abc商店, xyz'), true)
  assert.equal(hasPrivateWord(['別の話'], 'abc商店,,\n'), false)
})

test('GitHub Actions の危ない書き方', () => {
  const ok = 'permissions:\n  contents: read\njobs:\n  a:\n    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7\n      - run: echo hi\n        env:\n          A: ${{ github.ref }}\n'
  assert.deepEqual(checkWorkflow('a', ok), [])
  assert.deepEqual(checkWorkflow('a', ok.replace('contents: read', 'contents: read\n  statuses: read')), [])
  one(checkWorkflow('a', ok.replace(/@\w{40}/, '@v7')), /コミットの番号/)
  one(checkWorkflow('a', ok.replace('echo hi', 'echo ${{ github.event.pull_request.title }}')), /env/)
  one(checkWorkflow('a', ok.replace('- run: echo hi', '- run: |\n          echo ${{ github.head_ref }}')), /env/)
  one(checkWorkflow('a', `on: pull_request_target\n${ok}`), /pull_request_target/)
})

test('部品の出どころ', () => {
  const p = (resolved: string, integrity: string | undefined = 'sha512-x') => checkLock({ packages: { '': {}, 'node_modules/a': { resolved, integrity } } })
  assert.deepEqual(p('https://registry.npmjs.org/a/-/a-1.tgz'), [])
  one(p('https://evil.example/a.tgz'), /公式/)
})

test('レッスンのプルリクエスト', () => {
  const ids = ['W01', 'W02']
  const walked = '## スマホの幅で押したもの\n\n390px で、全部の場面と答えを押した\n\n## 押して確かめる一覧\n- [x] W01 目的\n- [x] W02 進めない(当てはまらない: 進む操作がない)\n'
  const body = `## 見終わった人に、何と言ってほしいか\n\n「ほかの人は入れませんか？」\n\n${walked}\n## 人が見る基準\n- [x] a\n- [X] b`
  const add = (path: string) => ({ status: 'A', path })
  const old = new Set(['coding'])
  assert.deepEqual(checkPullRequest([add('lessons/new/index.html'), add('docs/lesson-list/basics.md')], old, body, ids), [])
  assert.deepEqual(checkPullRequest([add('shared/a.ts'), add('docs/a.md')], old, '', ids), [], 'レッスンを変えないものには、かからない')
  assert.deepEqual(checkPullRequest([add('lessons/coding/main.ts')], old, walked, ids), [], '今あるレッスンの直しは、押した記録と一覧だけ')
  one(checkPullRequest([add('lessons/coding/main.ts')], old, walked.replace('[x] W02', '[ ] W02'), ids), /W02/)
  one(checkPullRequest([add('lessons/coding/main.ts')], old, walked.replace('390px', '<!-- 幅 -->'), ids), /スマホの幅で押したもの/)
  one(checkPullRequest([add('lessons/new/a'), add('shared/a.ts')], old, body, ids), /そのレッスンのフォルダだけ/)
  one(checkPullRequest([add('lessons/new/a'), add('lessons/new2/a')], old, body, ids), /1本だけ/)
  one(checkPullRequest([add('lessons/new/a')], old, body.replace('[X]', '[ ]'), ids), /チェックの付いていない/)
  one(checkPullRequest([add('lessons/new/a')], old, body.replace('「ほかの人は入れませんか？」', '<!-- 1文で -->'), ids), /1文で/)
  const later = body.replace('- [x] W02 進めない(当てはまらない: 進む操作がない)', '- [ ] W02 進めない(公開後に確かめる: この環境ではブラウザを開けない)').replace('- [X] b', '- [ ] b(公開後に確かめる)')
  assert.deepEqual(checkPullRequest([add('lessons/new/a')], old, later, ids), [], '目で見ていない項目は、チェックを付けずに「公開後に確かめる」と書ける')
  one(checkPullRequest([add('lessons/coding/main.ts')], old, later.replace('- [ ] W02 進めない(公開後に確かめる: この環境ではブラウザを開けない)', '- [ ] W02 進めない(あとで)'), ids), /W02/)
  assert.deepEqual(walkIds('- [ ] W01 a\n- [ ] W02 b\n- [x] W09 c\n- [ ] 番号なし'), ['W01', 'W02'])
})

test('できあがったページ', () => {
  const head = (url = 'https://p-ota-q.github.io/toggle-academy/lessons/a/') =>
    `<link rel="canonical" href="${url}"><meta name="description" content="説明"><meta property="og:title" content="題名">`
  const page = (inside: string, meta = head()) => `<meta http-equiv="Content-Security-Policy" content="${CSP.replaceAll("'", '&#39;')}">${meta}${inside}`
  const check = (text: string) => checkBuiltHtml('lessons/a/index.html', text, (p) => p === 'index.html' || p === 'lessons/a/index.html', () => '<h2 id="top">')
  assert.deepEqual(check(page('<a href="../../index.html#top">x</a><a href="https://github.com/">y</a>')), [])
  one(check(page('<a href="../b/index.html">x</a>')), /リンク切れ/)
  one(check(page('<a href="../../index.html#none">x</a>')), /見出し/)
  one(check(page('<img src="https://example.com/a.png">')), /外部から/)
  one(check(page('<a href="/index.html">x</a>')).slice(0, 1), /\/ で始まる/)
  one(check('<p>x</p>').slice(0, 1), /CSP/)
  // 検索や SNS のための情報(site/meta.ts)
  one(check(page('<p>x</p>', '')).slice(0, 1), /canonical/)
  one(check(page('<p>x</p>', head('https://p-ota-q.github.io/toggle-academy/lessons/b/'))), /canonical の指す先/)
  one(check(page('<p>x</p>', head('https://example.com/'))), /公開の場所/)
  assert.deepEqual(checkBuiltHtml('404.html', page('<p>x</p>', ''), () => true, () => ''), [])
})

test('直すまでの一覧: 番号だけなら、その観点の確かめ方を全部見ない。「/」のあとまで書けば、その確かめ方だけ', () => {
  assert.equal(listed(['W34'], 'W34'), true)
  assert.equal(listed(['W34'], 'W34/隠れる'), true)
  assert.equal(listed(['W34/隠れる'], 'W34/隠れる'), true)
  assert.equal(listed(['W34/隠れる'], 'W34'), false)
  assert.equal(listed(['W34/隠れる'], 'W34/奥'), false)
  assert.equal(listed([], 'W02/先へ'), false)
  // 一覧の項目は、番号か、番号/確かめ方の名前
  for (const [slug, items] of Object.entries(NOT_YET)) for (const item of items) assert.match(item, /^W\d{2}(\/(隠れる|先へ|ボタン|奥|絵))?$/, `${slug}: ${item}`)
})
