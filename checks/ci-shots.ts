// CI(確認 の「できあがったページ」)が撮った画面を、手元に取り寄せる。
// ブラウザを起動できない環境でも、全部の場面と、押したあとの画面を目で見るため。
// 使い方: node checks/ci-shots.ts <プルリクエストの番号>
// 取り寄せた画面は shots-ci/<レッスンのフォルダ名>/ に入る。index.md に撮った順と、何を押したあとかが書いてある
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { root } from './files.ts'

const number = process.argv[2]
if (!/^\d+$/.test(number ?? '')) {
  console.error('使い方: node checks/ci-shots.ts <プルリクエストの番号>')
  process.exit(1)
}
const repo = process.env.GITHUB_REPOSITORY ?? 'p-ota-q/toggle-academy'
const api = (path: string) => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8' }))

const sha: string = api(`repos/${repo}/pulls/${number}`).head.sha
const runs = api(`repos/${repo}/actions/runs?head_sha=${sha}&event=pull_request&per_page=50`).workflow_runs.filter((r: any) => r.name === '確認')
const run = runs.sort((a: any, b: any) => b.run_number - a.run_number || b.run_attempt - a.run_attempt)[0]
if (!run) {
  console.error(`プルリクエスト #${number} の最新のコミット(${sha.slice(0, 7)})で、確認がまだ動いていません`)
  process.exit(2)
}
if (run.status !== 'completed') {
  console.error(`確認がまだ終わっていません(${run.status})。終わってから、もう一度動かしてください: ${run.html_url}`)
  process.exit(2)
}
const artifacts = api(`repos/${repo}/actions/runs/${run.id}/artifacts?per_page=100`).artifacts.filter((a: any) => a.name.startsWith('shots-') && !a.expired)
if (!artifacts.length) {
  console.error(`確認(${run.html_url})に、画面が残っていません。レッスンを押していないか、14日たって消えた可能性があります`)
  process.exit(2)
}

const out = join(root, 'shots-ci')
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
for (const a of artifacts) {
  const zip = join(tmpdir(), `${a.name}-${a.id}.zip`)
  writeFileSync(zip, execFileSync('gh', ['api', `repos/${repo}/actions/artifacts/${a.id}/zip`], { maxBuffer: 1024 * 1024 * 1024 }))
  execFileSync('unzip', ['-o', '-q', zip, '-d', out])
  rmSync(zip)
}
const lessons = readdirSync(out).filter((d) => existsSync(join(out, d, 'index.md'))).sort()
console.log(`#${number}(${sha.slice(0, 7)})の確認で撮った画面を、shots-ci/ に取り寄せました: ${run.html_url}`)
for (const l of lessons) console.log(`  shots-ci/${l}/index.md(${readdirSync(join(out, l)).filter((f) => f.endsWith('.png')).length}枚)`)
