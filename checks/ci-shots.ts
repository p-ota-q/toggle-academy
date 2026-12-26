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
// 画面は、確認が置いたブランチ shots/pr-<番号> にある(Actions の保管場所は、セッションのネットワークから届かないことがあるため)
const branch = `shots/pr-${number}`
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
try {
  git('fetch', '-q', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`)
} catch {
  console.error(`画面のブランチ ${branch} が見つかりません。レッスンを押していないか、プルリクエストが閉じて消えた可能性があります: ${run.html_url}`)
  process.exit(2)
}
const message = git('log', '-1', '--format=%s', `origin/${branch}`).trim()
if (!message.endsWith(sha)) console.error(`注意: ${branch} は最新のコミット(${sha.slice(0, 7)})の画面ではありません(${message})。確認の終わりを待ってから、もう一度動かしてください`)

const out = join(root, 'shots-ci')
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const tar = join(tmpdir(), `shots-${number}.tar`)
writeFileSync(tar, execFileSync('git', ['archive', '--format=tar', `origin/${branch}`], { cwd: root, maxBuffer: 1024 * 1024 * 1024 }))
execFileSync('tar', ['-xf', tar, '-C', out])
rmSync(tar)
const lessons = readdirSync(out).filter((d) => existsSync(join(out, d, 'index.md'))).sort()
console.log(`#${number}(${sha.slice(0, 7)})の確認で撮った画面を、shots-ci/ に取り寄せました: ${run.html_url}`)
for (const l of lessons) console.log(`  shots-ci/${l}/index.md(${readdirSync(join(out, l)).filter((f) => f.endsWith('.jpg')).length}枚)`)
