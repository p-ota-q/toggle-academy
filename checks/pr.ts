// プルリクエストの決まり: 新しいレッスンは1本ずつ、そのフォルダだけ、人が見る基準のチェックつき
import { execFileSync } from 'node:child_process'
import { report } from './files.ts'
import { checkPullRequest } from './rules.ts'

const base = process.env.BASE_REF ?? 'main'
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' })
const changes = git('diff', '--name-status', '--no-renames', '-z', `origin/${base}...HEAD`).split('\0').filter(Boolean)
const pairs = Array.from({ length: changes.length / 2 }, (_, i) => ({ status: changes[i * 2], path: changes[i * 2 + 1] }))
const existing = new Set(git('ls-tree', '-d', '--name-only', `origin/${base}`, 'lessons/').split('\n').map((p) => p.replace('lessons/', '')).filter(Boolean))
report('プルリクエストの決まり', checkPullRequest(pairs, existing, process.env.PR_BODY ?? ''))
