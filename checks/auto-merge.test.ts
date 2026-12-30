import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blockers, isSoon, toRetry, toStart, type Config, type Facts } from './auto-merge.ts'

const config: Config = {
  repo: 'me/repo',
  authors: ['me'],
  reviewer: 'ai[bot]',
  required: ['ci.yml'],
  protectedPaths: ['.github/', 'guard.ts'],
  holdLabel: 'hold',
  after: [{ workflow: 'pages.yml' }, { workflow: 'app.yml', paths: ['app/'] }],
  patchUpdates: { author: 'dependabot[bot]', required: ['ci.yml'] },
}
const facts = (): Facts => ({
  pull: {
    number: 1,
    title: 't',
    draft: false,
    user: { login: 'me' },
    labels: [],
    head: { sha: 'new', repo: { full_name: 'me/repo' } },
    base: { ref: 'main', repo: { default_branch: 'main' } },
  },
  files: [{ filename: 'a.md' }],
  reviews: [{ user: { login: 'ai[bot]' }, state: 'APPROVED', commit_id: 'new', submitted_at: '2026-01-02' }],
  runs: [{ id: 1, path: '.github/workflows/ci.yml', event: 'pull_request', run_number: 1, status: 'completed', conclusion: 'success' }],
  checks: [],
  statuses: [],
})
const why = (change: (f: Facts) => void): string => {
  const f = facts()
  change(f)
  return blockers(f, config).join('\n')
}

test('全部そろえばマージしてよい', () => assert.equal(why(() => undefined), ''))

test('PR そのもので止める', () => {
  assert.match(why((f) => (f.pull.draft = true)), /ドラフト/)
  assert.match(why((f) => (f.pull.base.ref = 'other')), /既定のブランチ/)
  assert.match(why((f) => (f.pull.head.repo = { full_name: 'you/repo' })), /このリポジトリ/)
  assert.match(why((f) => (f.pull.head.repo = null)), /このリポジトリ/)
  assert.match(why((f) => (f.pull.user = { login: 'you' })), /作者/)
  assert.match(why((f) => f.pull.labels.push({ name: 'hold' })), /hold/)
})

test('守りの仕組みを変えたら止める。名前を変えて逃れられない', () => {
  assert.match(why((f) => f.files.push({ filename: '.github/workflows/x.yml' })), /守りの仕組み/)
  assert.match(why((f) => f.files.push({ filename: 'x.ts', previous_filename: 'guard.ts' })), /守りの仕組み/)
  assert.match(why((f) => (f.files = [])), /全部は/)
})

test('レビューは、いまのコミットへの承認だけを数える', () => {
  assert.match(why((f) => (f.reviews = [])), /承認がない/)
  assert.match(why((f) => (f.reviews[0].state = 'COMMENTED')), /承認がない/)
  assert.match(why((f) => (f.reviews[0].state = 'DISMISSED')), /承認がない/)
  assert.match(why((f) => (f.reviews[0].commit_id = 'old')), /前のコミット/)
  assert.match(why((f) => (f.reviews[0].user = { login: 'you' })), /承認がない/)
  assert.match(why((f) => (f.reviews[0].state = 'CHANGES_REQUESTED')), /直しを求めている/)
  // ほかの人が直しを求めていても止める
  assert.match(why((f) => f.reviews.push({ user: { login: 'you' }, state: 'CHANGES_REQUESTED', commit_id: 'new' })), /you が直し/)
  // 直したあとの承認は数え、そのあとのコメントは判断を変えない
  assert.equal(
    why((f) => {
      f.reviews.unshift({ user: { login: 'ai[bot]' }, state: 'CHANGES_REQUESTED', commit_id: 'old', submitted_at: '2026-01-01' })
      f.reviews.push({ user: { login: 'ai[bot]' }, state: 'COMMENTED', commit_id: 'new', submitted_at: '2026-01-03' })
    }),
    '',
  )
})

test('CI は、ワークフローごとのいちばん新しい実行を見る', () => {
  assert.match(why((f) => (f.runs = [])), /ci\.yml の実行がない/)
  assert.match(why((f) => (f.runs[0].conclusion = 'skipped')), /ci\.yml が通っていない/)
  const rerun = { id: 2, path: '.github/workflows/ci.yml', event: 'pull_request', run_number: 2, status: 'completed' }
  assert.match(why((f) => f.runs.push({ ...rerun, conclusion: 'failure' })), /ci\.yml が通っていない/)
  assert.equal(
    why((f) => {
      f.runs[0].conclusion = 'failure'
      f.runs.unshift({ ...rerun, conclusion: 'success' })
    }),
    '',
  )
  // 同じワークフローが、別のきっかけで失敗していても止める
  assert.match(why((f) => f.runs.push({ ...rerun, event: 'push', conclusion: 'failure' })), /ci\.yml が通っていない/)
  const other = { id: 3, path: '.github/workflows/b.yml', event: 'pull_request', run_number: 1 }
  assert.match(why((f) => f.runs.push({ ...other, status: 'in_progress', conclusion: null })), /b\.yml が動いている/)
  assert.match(why((f) => f.runs.push({ ...other, status: 'completed', conclusion: 'cancelled' })), /b\.yml が通っていない/)
})

test('Actions のほかの確認も見る', () => {
  const check = { name: 'CodeQL', status: 'completed', app: { slug: 'github-advanced-security' } }
  assert.match(why((f) => f.checks.push({ ...check, conclusion: 'failure' })), /CodeQL/)
  assert.equal(why((f) => f.checks.push({ ...check, conclusion: 'neutral' })), '')
  assert.match(why((f) => f.statuses.push({ context: 'AI', state: 'pending' })), /AI が pending/)
})

test('マージのあとに起こすものを、変わったファイルで選ぶ', () => {
  assert.deepEqual(toStart(['a.md'], config).map((a) => a.workflow), ['pages.yml'])
  assert.deepEqual(toStart(['app/x.kt'], config).map((a) => a.workflow), ['pages.yml', 'app.yml'])
})

test('レビューの失敗は、時間をおいて、決めた回数までやり直す', () => {
  const retrying: Config = { ...config, retry: { workflow: 'ai.yml', hours: 6, attempts: 3 } }
  const run = { id: 9, path: '.github/workflows/ai.yml', event: 'pull_request', run_number: 1, status: 'completed' }
  const failed = { ...run, conclusion: 'failure', run_attempt: 1, updated_at: '2026-01-01T00:00:00Z' }
  const later = new Date('2026-01-01T06:00:00Z')
  assert.equal(toRetry([failed], retrying, later)?.id, 9)
  assert.equal(toRetry([failed], config, later), undefined)
  assert.equal(toRetry([failed], retrying, new Date('2026-01-01T05:59:00Z')), undefined)
  assert.equal(toRetry([{ ...failed, run_attempt: 3 }], retrying, later), undefined)
  assert.equal(toRetry([{ ...failed, conclusion: 'success' }], retrying, later), undefined)
  assert.equal(toRetry([failed, { ...failed, run_number: 2, conclusion: 'success' }], retrying, later), undefined)
})

test('CI が動いているだけなら待つ。ほかの理由があれば待たない', () => {
  const running = (f: Facts): void => void Object.assign(f.runs[0], { status: 'in_progress', conclusion: null })
  const soon = (change: (f: Facts) => void): boolean => isSoon(why(change).split('\n').filter(Boolean))
  assert.equal(soon(running), true)
  assert.equal(soon(() => undefined), false)
  assert.equal(soon((f) => { running(f); f.reviews = []; }), false)
  assert.equal(soon((f) => (f.runs[0].conclusion = 'failure')), false)
})

test('Dependabot は、パッチ版の更新だけなら、レビューが無くてもマージしてよい', () => {
  const bot = (after: string, change: (f: Facts) => void = () => undefined): string =>
    why((f) => {
      f.pull.user = { login: 'dependabot[bot]' }
      f.reviews = []
      f.files = [{ filename: 'package.json' }]
      const text = (version: string): string => JSON.stringify({ dependencies: { a: version } })
      f.update = {
        commits: [{ author: { login: 'dependabot[bot]' }, commit: { verification: { verified: true } } }],
        edits: [{ filename: 'package.json', before: text('1.2.3'), after: text(after) }],
      }
      change(f)
    })
  assert.equal(bot('1.2.4'), '')
  assert.match(bot('1.3.0'), /パッチ版ではない/)
  assert.match(bot('1.2.4', (f) => (f.update = undefined)), /確かめられない/)
  // AI のレビューは飛ばされるが、必須の CI とラベルは、ほかの PR と同じ
  const skipped = { id: 5, path: '.github/workflows/ai-review.yml', event: 'pull_request', run_number: 1, status: 'completed', conclusion: 'skipped' }
  assert.equal(bot('1.2.4', (f) => f.runs.push(skipped)), '')
  assert.match(bot('1.2.4', (f) => (f.runs = [])), /ci\.yml の実行がない/)
  assert.match(bot('1.2.4', (f) => (f.runs[0].conclusion = 'failure')), /ci\.yml が通っていない/)
  assert.match(bot('1.2.4', (f) => f.pull.labels.push({ name: 'hold' })), /hold/)
  assert.match(bot('1.2.4', (f) => f.reviews.push({ user: { login: 'me' }, state: 'CHANGES_REQUESTED', commit_id: 'new' })), /直しを求めている/)
  // 設定が無ければ、これまでどおり止める
  const { patchUpdates: _, ...without } = config
  assert.match(blockers({ ...facts(), pull: { ...facts().pull, user: { login: 'dependabot[bot]' } } }, without).join(), /作者/)
})
