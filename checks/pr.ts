// プルリクエストの決まり: レッスンを変えたら、スマホの幅で全部押した記録と、押して確かめる一覧のチェックつき。新しいレッスンは1本ずつ、そのフォルダだけ
import { execFileSync } from 'node:child_process'
import { report } from './files.ts'
import { checkPullRequest, hasPrivateWord, walkIds } from './rules.ts'

const base = process.env.BASE_REF ?? 'main'
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' })
const changes = git('diff', '--name-status', '--no-renames', '-z', `origin/${base}...HEAD`).split('\0').filter(Boolean)
const pairs = Array.from({ length: changes.length / 2 }, (_, i) => ({ status: changes[i * 2], path: changes[i * 2 + 1] }))
const existing = new Set(git('ls-tree', '-d', '--name-only', `origin/${base}`, 'lessons/').split('\n').map((p) => p.replace('lessons/', '')).filter(Boolean))
// 一覧の番号は、元のブランチと、このプルリクエストの両方から集める。消して逃れられないようにするため
const show = (ref: string) => { try { return git('show', `${ref}:docs/walkthrough.md`) } catch { return '' } }
const ids = [...new Set([...walkIds(show(`origin/${base}`)), ...walkIds(show('HEAD'))])]
report('プルリクエストの決まり', checkPullRequest(pairs, existing, process.env.PR_BODY ?? '', ids))
// 題と本文は、あとから直せる。コミットの文も公開の記録に残るので、直すたびに一緒に見る
if (process.env.PRIVATE_WORDS)
  report('題、本文、コミットの文、ブランチとファイルの名前に、出してはいけない言葉がない', hasPrivateWord(
    [process.env.PR_TITLE ?? '', process.env.PR_BODY ?? '', process.env.HEAD_REF ?? '', git('log', '--format=%B', `origin/${base}..HEAD`), ...pairs.map((p) => p.path)], process.env.PRIVATE_WORDS)
    ? ['見つかりました。公開の記録に残るので、場所と言葉はここに出しません'] : [])
