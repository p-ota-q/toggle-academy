// 開いている PR を見て、条件がそろったものだけをマージする。
// 条件は docs/review.md の「マージ」。main のコードだけで動かし、PR のコードは取り出さない。
// 分からないとき（レビューが無い・CI が終わっていない・API が失敗した）は、マージしない側に倒す。
import { appendFileSync } from 'node:fs'
import { api, list } from './github.ts'
import { notPatchOnly, readUpdate, type Update } from './patch-update.ts'

export type Config = {
  repo: string
  /** PR の作者として認める人 */
  authors: string[]
  /** 別の AI のレビューの名前 */
  reviewer: string
  /** 成功していなければならないワークフローのファイル名 */
  required: string[]
  /** 変えたら自動ではマージしないファイル（/ で終わればフォルダ） */
  protectedPaths: string[]
  /** 付いていたら自動ではマージしないラベル */
  holdLabel: string
  /** マージのあとに起こすワークフロー。paths があれば、その下が変わったときだけ */
  after: { workflow: string; paths?: string[]; before?: boolean }[]
  /** 失敗したら、時間をおいてやり直すワークフロー（無料枠の上限や混雑で、レビューできなかったとき） */
  retry?: { workflow: string; hours: number; attempts: number }
  /** 依存の更新をする bot。パッチ版の更新だけなら、AI のレビューが無くても、required が通ればマージする */
  patchUpdates?: { author: string; required: string[] }
  /** PR を閉じたら消すブランチの頭（番号が続く） */
  cleanupPrefix?: string
}

export type Pull = {
  number: number
  title: string
  draft: boolean
  user: { login: string } | null
  labels: { name: string }[]
  head: { sha: string; repo: { full_name: string } | null }
  base: { ref: string; repo: { default_branch: string } }
}
export type Review = { user: { login: string } | null; state: string; commit_id: string | null; submitted_at?: string }
export type Run = { id: number; path: string; event: string; run_number: number; status: string; conclusion: string | null; run_attempt?: number; updated_at?: string }
export type Check = { name: string; status: string; conclusion: string | null; app: { slug: string } | null }
export type Status = { context: string; state: string }
export type Changed = { filename: string; previous_filename?: string }
export type Facts = { pull: Pull; files: Changed[]; reviews: Review[]; runs: Run[]; checks: Check[]; statuses: Status[]; update?: Update }

const PASSED = new Set(['success', 'neutral', 'skipped'])
/** GitHub が一覧で返すファイルの上限。これに届いたら、全部を見たとは言えない */
const FILE_LIMIT = 3000

export const isUnder = (file: string, paths: string[]): boolean =>
  paths.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p))
const names = (files: Changed[]): string[] =>
  files.flatMap((f) => (f.previous_filename ? [f.filename, f.previous_filename] : [f.filename]))

const file = (run: Run): string => run.path.split('@')[0].split('/').at(-1) ?? ''

/** ワークフローときっかけごとに、いちばん新しい実行だけを返す。本文を直してやり直したときに、古い失敗で止めないため */
export function latestRuns(runs: Run[]): Run[] {
  const latest = new Map<string, Run>()
  for (const run of runs) {
    const key = `${run.path} ${run.event}`
    const known = latest.get(key)
    if (!known || run.run_number > known.run_number) latest.set(key, run)
  }
  return [...latest.values()]
}

/** 時間をおいてやり直す実行を返す。回数を使い切っていたら、やり直さない */
export function toRetry(runs: Run[], config: Config, now: Date): Run | undefined {
  const { retry } = config
  if (!retry) return undefined
  return latestRuns(runs).find(
    (r) =>
      file(r) === retry.workflow &&
      r.conclusion === 'failure' &&
      (r.run_attempt ?? 1) < retry.attempts &&
      now.getTime() - Date.parse(r.updated_at ?? '') >= retry.hours * 3600_000,
  )
}

const RUNNING = ' が動いている'
/** 理由が「CI が動いている」だけなら、少し待てばマージできる */
export const isSoon = (why: string[]): boolean => why.length > 0 && why.every((w) => w.endsWith(RUNNING))

const isBot = (pull: Pull, config: Config): boolean =>
  config.patchUpdates !== undefined && pull.user?.login === config.patchUpdates.author

/** PR そのものを見て、自動でマージしない理由を返す（API を余分に呼ばずに分かるもの） */
export function blockedByPull(pull: Pull, config: Config): string[] {
  const why: string[] = []
  if (pull.draft) why.push('ドラフト')
  if (pull.base.ref !== pull.base.repo.default_branch) why.push('行き先が既定のブランチではない')
  if (pull.head.repo?.full_name !== config.repo) why.push('このリポジトリのブランチではない')
  if (!isBot(pull, config) && !config.authors.includes(pull.user?.login ?? '')) why.push('自動でマージする作者ではない')
  if (pull.labels.some((l) => l.name === config.holdLabel)) why.push(`ラベル ${config.holdLabel} が付いている`)
  return why
}

/** 集めた事実から、自動でマージしない理由を返す。空ならマージしてよい */
export function blockers(facts: Facts, config: Config): string[] {
  const { pull, files, reviews, runs, checks, statuses } = facts
  const why = blockedByPull(pull, config)
  const bot = isBot(pull, config) ? config.patchUpdates : undefined
  const required = bot?.required ?? config.required

  if (!files.length || files.length >= FILE_LIMIT) why.push('変わったファイルを全部は確かめられない')
  // bot の PR は、変えてよいファイルを依存の一覧だけに絞る（守りの仕組みの package.json も、版が上がるだけなら認める）
  if (bot) why.push(...notPatchOnly(facts.update, bot.author))
  const guarded = bot ? [] : names(files).filter((f) => isUnder(f, config.protectedPaths))
  if (guarded.length) why.push(`守りの仕組みを変えている（${guarded.slice(0, 3).join('、')}）`)

  const current = latestRuns(runs)
  for (const name of required) {
    const own = current.filter((r) => file(r) === name)
    if (own.some((r) => r.status === 'completed' && r.conclusion !== 'success')) why.push(`${name} が通っていない`)
    else if (!own.length) why.push(`${name} の実行がない`)
    else if (own.some((r) => r.status !== 'completed')) why.push(`${name}${RUNNING}`)
  }
  for (const run of current) {
    if (required.includes(file(run))) continue
    if (run.status !== 'completed') why.push(`${file(run)}${RUNNING}`)
    else if (!PASSED.has(run.conclusion ?? '')) why.push(`${file(run)} が通っていない`)
  }
  // Actions のほかの確認（CodeQL の結果など）
  for (const check of checks.filter((c) => c.app?.slug !== 'github-actions')) {
    if (check.status !== 'completed') why.push(`${check.name}${RUNNING}`)
    else if (!PASSED.has(check.conclusion ?? '')) why.push(`${check.name} が通っていない`)
  }
  for (const status of statuses.filter((s) => s.state !== 'success')) why.push(`${status.context} が ${status.state}`)

  // 人ごとに、いちばん新しい判断だけを見る（コメントだけのレビューは、判断を変えない）
  const verdicts = new Map<string, Review>()
  const inOrder = [...reviews].sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? ''))
  for (const review of inOrder) {
    if (['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(review.state)) verdicts.set(review.user?.login ?? '', review)
  }
  for (const [who, review] of verdicts) if (review.state === 'CHANGES_REQUESTED') why.push(`${who} が直しを求めている`)
  if (bot) return why
  // 確認の表示が「成功」でも、回数の上限で飛ばしただけのことがある。いまのコミットへの承認そのものを見る
  const verdict = verdicts.get(config.reviewer)
  if (verdict?.state !== 'APPROVED' && verdict?.state !== 'CHANGES_REQUESTED') why.push(`${config.reviewer} の承認がない`)
  else if (verdict.state === 'APPROVED' && verdict.commit_id !== pull.head.sha) why.push(`${config.reviewer} の承認が、前のコミットに付いたもの`)
  return why
}

/** マージで変わったファイルから、起こすワークフローを選ぶ */
export const toStart = (files: string[], config: Config): Config['after'] =>
  config.after.filter((a) => !a.paths || files.some((f) => isUnder(f, a.paths ?? [])))

/* ---- ここから下は、GitHub とのやりとり ---- */

/** 残りの CI を待つ時間と、見直す間隔 */
const WAIT_MS = 40 * 60_000
const EVERY_MS = 90_000

async function main(): Promise<void> {
  const config = JSON.parse(process.env.CONFIG ?? '') as Config
  config.repo = process.env.REPO ?? ''
  const base = `repos/${config.repo}`
  const said = new Set<string>()
  const say = (line: string): void => {
    // 待っている間に、同じ行を何度も出さない
    if (said.has(line)) return
    said.add(line)
    console.log(line)
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${line}\n`)
  }
  // 会社名などの確認ができない間は、自動のマージをしない
  if (process.env.HAS_PRIVATE_WORDS !== 'true') return say('シークレット PRIVATE_WORDS が無いので、どの PR もマージしない')

  const until = Date.now() + WAIT_MS
  // 承認が先に付いて、CI がまだ動いている PR があれば、終わるまで見直す
  let waiting = await sweep(config, base, say)
  while (waiting.size && Date.now() < until) {
    await new Promise((done) => setTimeout(done, EVERY_MS))
    // API の回数の上限に当たらないよう、待っている PR だけを見直す
    waiting = await sweep(config, base, say, waiting)
  }
}

/** 開いている PR（only があれば、その番号だけ）を 1 回ずつ見て、CI が終わればマージできる PR の番号を返す */
async function sweep(config: Config, base: string, say: (line: string) => void, only?: Set<number>): Promise<Set<number>> {
  const soon = new Set<number>()
  const { default_branch: main } = await api<{ default_branch: string }>(base)
  const before = (await api<{ object: { sha: string } }>(`${base}/git/ref/heads/${main}`)).object.sha
  const merged: string[] = []
  try {
    for (const pull of (await list<Pull>(`${base}/pulls?state=open`)).reverse()) {
      if (only && !only.has(pull.number)) continue
      try {
        const early = blockedByPull(pull, config)
        if (early.length) {
          say(`#${pull.number}: 待つ（${early.join('、')}）`)
          continue
        }
        const sha = pull.head.sha
        const [files, reviews, runs, checks, statuses] = await Promise.all([
          list<Changed>(`${base}/pulls/${pull.number}/files`),
          list<Review>(`${base}/pulls/${pull.number}/reviews`),
          list<Run>(`${base}/actions/runs?head_sha=${sha}`, 'workflow_runs'),
          list<Check>(`${base}/commits/${sha}/check-runs`, 'check_runs'),
          list<Status>(`${base}/commits/${sha}/status`, 'statuses'),
        ])
        const update = isBot(pull, config) ? await readUpdate(base, main, pull.number, sha, names(files)) : undefined
        const why = blockers({ pull, files, reviews, runs, checks, statuses, update }, config)
        if (why.length) {
          say(`#${pull.number}: 待つ（${why.join('、')}）`)
          if (isSoon(why) && process.env.DRY_RUN !== 'true') soon.add(pull.number)
          const again = toRetry(runs, config, new Date())
          if (again && process.env.DRY_RUN !== 'true') {
            await api(`${base}/actions/runs/${again.id}/rerun-failed-jobs`, 'POST')
            say(`#${pull.number}: ${file(again)} をやり直した（${(again.run_attempt ?? 1) + 1} 回目）`)
          }
          continue
        }
        if (process.env.DRY_RUN === 'true') {
          say(`#${pull.number}: 条件はそろっている（試しなのでマージしない）`)
          continue
        }
        // sha を渡し、確かめたあとに push されていたらマージしない
        await api(`${base}/pulls/${pull.number}/merge`, 'PUT', {
          merge_method: 'squash',
          sha,
          commit_title: `${pull.title} (#${pull.number})`,
        })
        merged.push(...names(files))
        say(`#${pull.number}: マージした`)
        if (config.cleanupPrefix) {
          await api(`${base}/git/refs/heads/${config.cleanupPrefix}${pull.number}`, 'DELETE').catch(() => undefined)
        }
      } catch (error) {
        // ぶつかりなどで 1 本が失敗しても、ほかの PR は続ける
        say(`#${pull.number}: マージできなかった（${(error as Error).message}）`)
      }
    }
  } finally {
    // GITHUB_TOKEN でのマージは、push で動くワークフローを起こさない。公開などを、ここで起こす
    if (merged.length) {
      for (const next of toStart(merged, config)) {
        try {
          await api(`${base}/actions/workflows/${next.workflow}/dispatches`, 'POST', {
            ref: main,
            ...(next.before && { inputs: { before } }),
          })
          say(`${next.workflow} を起こした`)
        } catch (error) {
          say(`${next.workflow} を起こせなかった（${(error as Error).message}）`)
          process.exitCode = 1
        }
      }
    }
  }
  return soon
}

if (process.argv[1] === import.meta.filename) await main()
