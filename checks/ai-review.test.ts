import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ask,
  decide,
  HttpError,
  inlineFindings,
  limit,
  numbered,
  parseAnswer,
  review,
  sortFiles,
  summaryComment,
  tame,
  type Answer,
  type ChangedFile,
  type Finding,
  type Github,
  type Settings,
} from './ai-review.ts'

const settings: Settings = {
  repo: 'me/repo',
  number: 1,
  sha: 'abcdef0123',
  model: 'main-model',
  fallbackModel: 'spare-model',
  serviceTier: 'flex',
  maxChars: 5000,
  maxOutputTokens: 100,
  maxComments: 2,
  dailyLimit: 3,
  guide: '',
}
const PATCH = '@@ -1,3 +10,4 @@ fn\n same\n-old\n+new\n+more\n tail\n\\ No newline at end of file'
const file = (change: Partial<ChangedFile> = {}): ChangedFile => ({ filename: 'a.ts', status: 'modified', changes: 3, sha: 'x', patch: PATCH, ...change })
const finding = (change: Partial<Finding> = {}): Finding => ({ path: 'a.ts', line: 11, severity: 'major', title: '題', body: '中身', ...change })

test('差分に、変わったあとの行番号を付ける', () => {
  const { text, lines } = numbered(PATCH)
  assert.deepEqual([...lines], [10, 11, 12, 13])
  assert.match(text, /^ {3}11 \+new$/m)
  assert.match(text, /^ {6}-old$/m)
})

test('読めないファイルを、読んだことにしない', () => {
  const none = { patch: undefined }
  const { shown, skipped, unread } = sortFiles([
    file(),
    file({ ...none, filename: 'big.ts', changes: 90000 }),
    file({ ...none, filename: 'tool.jar', status: 'added', changes: 0 }),
    file({ ...none, filename: 'moved.ts', status: 'renamed', changes: 0 }),
    file({ ...none, filename: '.gitkeep', status: 'added', changes: 0, sha: 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391' }),
    file({ filename: 'x/package-lock.json' }),
    file({ ...none, filename: 'p.png' }),
  ])
  assert.deepEqual(shown.map((f) => f.filename), ['a.ts', 'moved.ts', '.gitkeep'])
  assert.deepEqual(skipped, ['x/package-lock.json', 'p.png'])
  assert.deepEqual(unread, ['big.ts', 'tool.jar'])
})

test('承認は、重い指摘も読めないファイルも無いときだけ', () => {
  assert.equal(decide([], []), 'APPROVE')
  assert.equal(decide([finding({ severity: 'minor' })], []), 'APPROVE')
  assert.equal(decide([finding({ severity: 'major' })], []), 'REQUEST_CHANGES')
  assert.equal(decide([finding({ severity: 'critical' })], ['big.ts']), 'REQUEST_CHANGES')
  assert.equal(decide([], ['big.ts']), 'NONE')
})

test('形の違う答えは、指摘なしにせず失敗にする', () => {
  assert.deepEqual(parseAnswer('{"summary":"s","findings":[]}'), { summary: 's', findings: [] })
  const bad = [
    'not json', 'null', '{}', '{"summary":"s"}', '{"summary":"","findings":[]}',
    '{"summary":"s","findings":[{"path":"a","line":1,"severity":"high","title":"t","body":"b"}]}',
  ]
  for (const text of bad) assert.throws(() => parseAnswer(text), text)
})

test('AI の文で、人への通知や隠れた文を作れない', () => {
  assert.doesNotMatch(tame('@someone'), /@someone/)
  assert.doesNotMatch(tame('<!-- x --><img src=y>'), /<!--|<img/)
  assert.doesNotMatch(tame('![x](https://example.com/a.png)'), /!\[/)
  assert.equal(tame('a < b なら 1 @ 2'), 'a < b なら 1 @ 2')
})

test('行ごとの指摘は、差分にある行だけ・重い順・重ねない・上限まで', () => {
  const all = [
    finding({ line: 13, severity: 'minor' }), finding({ line: 12 }), finding({ line: 11, severity: 'critical' }),
    finding({ line: 99 }), finding({ line: 0 }), finding({ path: 'other.ts' }),
  ]
  assert.deepEqual(inlineFindings(all, [file()], [], 9).map((f) => f.line), [11, 12, 13])
  assert.deepEqual(inlineFindings(all, [file()], [{ path: 'a.ts', line: 11 }], 1).map((f) => f.line), [12])
  // 行に付けられない指摘も、まとめには残る
  assert.match(summaryComment({ sha: 'abc', result: 'r', answer: { summary: 's', findings: all } }), /other\.ts/)
})

test('上限の設定が数でなければ、失敗にする', () => {
  assert.equal(limit('X', '20'), 20)
  for (const bad of [undefined, '', '0', '-1', 'abc', '1e9']) assert.throws(() => limit('X', bad))
})

/* ---- Gemini API のやり直し ---- */
const reply = (text: string, finishReason = 'STOP'): unknown => ({
  candidates: [{ finishReason, content: { parts: [{ text: '考え中', thought: true }, { text }] } }],
  usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2, thoughtsTokenCount: 3 },
})
const GOOD = '{"summary":"s","findings":[]}'
const run = async (answers: (unknown | Error)[], s = settings): Promise<{ sent: string[]; result: string }> => {
  const sent: string[] = []
  const result = await ask(s, 'p', (model, body) => {
    sent.push(`${model}/${(body as { serviceTier?: string }).serviceTier ?? '-'}`)
    const next = answers.shift()
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
  }, async () => undefined).then((r) => `${r.usage.model} ${r.usage.input}/${r.usage.output}`, (e: Error) => `失敗 ${e.message}`)
  return { sent, result }
}

test('混んでいたらやり直し、だめなら控えのモデルを標準の枠で使う', async () => {
  const busy = (): Error => new HttpError(503, 'busy')
  assert.deepEqual(await run([busy(), reply(GOOD)]), { sent: ['main-model/flex', 'main-model/flex'], result: 'main-model 10/5' })
  const spare = await run([busy(), busy(), busy(), busy(), reply(GOOD)])
  assert.deepEqual(spare.sent.slice(-2), ['main-model/flex', 'spare-model/-'])
  // 間違った頼み方や、途中で切れた答えは、同じモデルに繰り返さない
  assert.deepEqual((await run([new HttpError(400, 'bad'), reply(GOOD)])).sent, ['main-model/flex', 'spare-model/-'])
  assert.deepEqual((await run([reply(GOOD, 'MAX_TOKENS'), reply(GOOD)])).sent, ['main-model/flex', 'spare-model/-'])
  assert.match((await run([reply('x')], { ...settings, fallbackModel: '' })).result, /^失敗/)
})

/* ---- GitHub とのやりとりを、通しで ---- */
type Call = { method: string; path: string; body?: Record<string, unknown> }
async function play(options: { answer?: Answer; files?: ChangedFile[]; heads?: string[]; runs?: number; notes?: unknown[] }): Promise<{ calls: Call[]; asked: number; result: string }> {
  const calls: Call[] = []
  let asked = 0
  const heads = [...(options.heads ?? [])]
  const github: Github = {
    api: async <T>(path: string, method = 'GET', body?: Record<string, unknown>) => {
      if (method !== 'GET') calls.push({ method, path, body })
      return { title: 't', body: null, state: 'open', head: { sha: heads.shift() ?? settings.sha } } as T
    },
    list: async <T>(path: string) => {
      if (path.endsWith('/files')) return (options.files ?? [file()]) as T[]
      if (path.includes('/runs?')) return Array.from({ length: options.runs ?? 1 }, () => ({ conclusion: null })) as T[]
      return (path.includes('/issues/') ? (options.notes ?? []) : []) as T[]
    },
  }
  const result = await review(settings, github, async () => {
    asked += 1
    return { answer: options.answer ?? { summary: 's', findings: [] }, usage: { model: 'm', input: 1, output: 1 } }
  }).catch((e: Error) => `失敗 ${e.message}`)
  return { calls, asked, result }
}
const reviewOf = (calls: Call[]): Record<string, unknown> | undefined => calls.find((c) => c.path.endsWith('/reviews'))?.body

test('問題がなければ、読んだコミットに承認を付ける', async () => {
  const { calls } = await play({})
  assert.equal(reviewOf(calls)?.event, 'APPROVE')
  assert.equal(reviewOf(calls)?.commit_id, settings.sha)
  // まとめ → 承認 → 自動マージを起こす
  assert.deepEqual(calls.map((c) => c.path.split('/').at(-1)), ['comments', 'reviews', 'dispatches'])
})

test('重い指摘があれば直しを求め、行に付ける。前のまとめは書き直す', async () => {
  const notes = [
    { id: 6, user: { login: 'someone' }, body: '<!-- ai-review --> まね' },
    { id: 7, user: { login: 'github-actions[bot]' }, body: '<!-- ai-review -->\n前' },
  ]
  const { calls } = await play({ answer: { summary: 's', findings: [finding()] }, notes })
  assert.equal(reviewOf(calls)?.event, 'REQUEST_CHANGES')
  assert.equal((reviewOf(calls)?.comments as unknown[]).length, 1)
  assert.ok(!calls.some((c) => c.path.endsWith('/dispatches')))
  assert.deepEqual([calls[0].method, calls[0].path], ['PATCH', 'repos/me/repo/issues/comments/7'])
})

test('確かめられないときは承認しない', async () => {
  const unread = await play({ files: [file(), file({ filename: 'b.bin', patch: undefined })] })
  assert.equal(reviewOf(unread.calls), undefined)
  // 大きすぎる差分は、AI を呼ばない
  const big = await play({ files: [file({ patch: `@@ -1 +1 @@\n+${'x'.repeat(6000)}` })] })
  assert.deepEqual([big.asked, reviewOf(big.calls)], [0, undefined])
  // 1 日の上限
  const many = await play({ runs: 4 })
  assert.deepEqual([many.asked, many.calls.length], [0, 0])
  assert.match(many.result, /上限/)
  // 始める前と、待っている間の push
  assert.deepEqual((await play({ heads: ['other'] })).asked, 0)
  assert.deepEqual((await play({ heads: [settings.sha, 'other'] })).calls, [])
})
