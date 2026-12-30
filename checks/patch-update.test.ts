import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isPatch, isReadable, notPatchOnly, versions, type Commit, type Edit } from './patch-update.ts'

const BOT = 'dependabot[bot]'
const signed: Commit = { author: { login: BOT }, commit: { verification: { verified: true } } }
const why = (edits: Edit[], commits = [signed]): string => notPatchOnly({ commits, edits }, BOT).join('\n')
const lock = (packages: Record<string, unknown>): string => JSON.stringify({ lockfileVersion: 3, packages })

test('3 つ目の数字だけが上がったものを、パッチ版とする', () => {
  assert.equal(isPatch('1.2.3', '1.2.4'), true)
  assert.equal(isPatch('^1.2.9', '^1.2.10'), true)
  assert.equal(isPatch('>=6.0.4', '>=6.0.5'), true)
  for (const [a, b] of [['1.2.3', '1.3.0'], ['1.2.3', '2.2.4'], ['1.2.4', '1.2.3'], ['1.2.3', '1.2.4-rc.1'], ['~1.2.3', '^1.2.4'], ['1.2', '1.2.1'], ['', '1.2.3'], ['*', '1.2.3']]) {
    assert.equal(isPatch(a, b), false, `${a} → ${b}`)
  }
})

test('ロックファイルは、直接使っているパッケージの、実際に入る版を見る', () => {
  const at = (direct: string, indirect: string): string =>
    lock({ '': { devDependencies: { a: '^1.0.0' } }, 'node_modules/a': { version: direct }, 'node_modules/b': { version: indirect } })
  const edit = (before: string, after: string): Edit[] => [{ filename: 'x/package-lock.json', before, after }]
  assert.deepEqual([...versions('package-lock.json', at('1.0.1', '3.0.0'))], [['a', '1.0.1']])
  assert.equal(why(edit(at('1.0.1', '3.0.0'), at('1.0.2', '3.1.0'))), '')
  // 範囲の書き方（^1.0.0）が同じでも、入る版がマイナーで上がれば止める
  assert.match(why(edit(at('1.0.1', '3.0.0'), at('1.1.0', '3.0.0'))), /a 1\.0\.1 → 1\.1\.0/)
  assert.match(why(edit(at('1.0.1', '3.0.0'), at('1.0.1', '3.1.0'))), /見つからない/)
  const nested = (version: string): string => lock({ '': {}, 'packages/w': { dependencies: { a: '1.0.0' } }, 'packages/w/node_modules/a': { version } })
  assert.match(why(edit(nested('1.0.0'), nested('2.0.0'))), /packages\/w の a/)
})

test('パッチ版とマイナー版が混ざっていれば止める', () => {
  const at = (a: string, b: string): string => `a>=${a} # 説明\nb[x]>=${b}\n`
  assert.equal(why([{ filename: 'requirements.txt', before: at('1.0.0', '2.0.0'), after: at('1.0.1', '2.0.0') }]), '')
  assert.match(why([{ filename: 'requirements.txt', before: at('1.0.0', '2.0.0'), after: at('1.0.1', '2.1.0') }]), /b\[x\]/)
  assert.match(why([{ filename: 'requirements.txt', before: 'a>=1.0.0', after: 'a>=1.0.1\n-r other.txt' }]), /other/)
})

test('依存の一覧のほかを変えていたり、ほかの人のコミットがあれば止める', () => {
  const ok: Edit = { filename: 'package.json', before: '{"dependencies":{"a":"1.0.0"}}', after: '{"dependencies":{"a":"1.0.1"}}' }
  assert.equal(why([ok]), '')
  assert.match(why([ok, { filename: 'a.ts', before: '', after: 'x' }]), /a\.ts/)
  assert.match(why([{ ...ok, before: undefined }]), /増えた/)
  assert.match(why([ok], []), /署名/)
  assert.match(why([ok], [signed, { ...signed, author: { login: 'me' } }]), /署名/)
  assert.match(why([ok], [{ ...signed, commit: { verification: { verified: false } } }]), /署名/)
  assert.equal(isReadable('.github/workflows/package.json'), false)
  assert.equal(isReadable('.github/workflows/ci.yml'), false)
})
