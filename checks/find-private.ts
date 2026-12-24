// 手元だけで使う: 出してはいけない言葉が、どのファイルの何行目にあるかを出す
// 使い方: PRIVATE_WORDS='言葉1,言葉2' npm run find-private
// 公開の記録に場所と言葉を残さないため、CI では動かさない
import { filesIn, read } from './files.ts'
import { forPrivateCheck, privateWordList } from './rules.ts'

if (process.env.CI) {
  console.log('CI では動かしません。場所と言葉が公開の記録に残るためです。手元で動かしてください')
  process.exit(1)
}
const words = privateWordList(process.env.PRIVATE_WORDS ?? '')
if (!words.length) {
  console.log("PRIVATE_WORDS='言葉1,言葉2' npm run find-private のように、言葉を渡してください")
  process.exit(1)
}
// checks/source.ts と同じ範囲を見る
const files = [
  'README.md',
  ...filesIn('docs').filter((f) => f.endsWith('.md')),
  'index.html',
  ...['lessons', 'shared', 'map', 'list'].flatMap(filesIn).filter((f) => /\.(html|ts|css|svg|json)$/.test(f)),
]
let found = 0
for (const file of files) {
  read(file).split('\n').forEach((line, i) => {
    const text = forPrivateCheck(line)
    for (const word of words.filter((w) => text.includes(w))) {
      found += 1
      console.log(`${file}:${i + 1}: 「${word}」`)
    }
  })
}
console.log(found ? `${found}か所。プルリクエストの本文も、同じ言葉がないか見てください` : 'ファイルにはありません。プルリクエストの本文を見てください')
