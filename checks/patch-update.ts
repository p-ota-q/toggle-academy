// Dependabot の PR が、パッチ版の更新だけかを確かめる。auto-merge.ts が使う。
// PR の題・本文・コミットに書かれた版は、実際に入る版とずれることがある。前後のファイルの中身そのものを比べる。
// 読み取れないもの・分からないものは、パッチ版ではない側に倒す。
import { api, list } from './github.ts'

/** 1 つのファイルの、更新の前と後の中身。片方が無ければ undefined */
export type Edit = { filename: string; before?: string; after?: string }
export type Commit = { author: { login: string } | null; commit: { verification: { verified: boolean } | null } }
export type Update = { commits: Commit[]; edits: Edit[] }

/** 見てよいファイルの名前。ほかのファイルが変わっていれば、自動ではマージしない */
const READABLE = new Set(['package.json', 'package-lock.json', 'requirements.txt'])
const SECTIONS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
type Manifest = Record<string, Record<string, string> | undefined>
type Lock = { packages?: Record<string, Manifest & { version?: string }> }

const basename = (path: string): string => path.split('/').at(-1) ?? ''
export const isReadable = (path: string): boolean => !path.startsWith('.github/') && READABLE.has(basename(path))

/** 直接使っているパッケージの名前と版。間接のパッケージは、直接のものに付いて変わるので見ない */
export function versions(filename: string, text: string): Map<string, string> {
  const found = new Map<string, string>()
  if (basename(filename) === 'requirements.txt') {
    for (const line of text.split('\n').map((l) => l.replace(/(^|\s)#.*$/, '').trim()).filter(Boolean)) {
      const [, name, version] = /^([\w.-]+(?:\[[^\]]*\])?)\s*(.*)$/.exec(line) ?? []
      // 読めない行は、行そのものを名前にする。変わっていれば、増えた・減ったとして止まる
      found.set(name ?? line, version ?? '')
    }
    return found
  }
  const json = JSON.parse(text) as Manifest & Lock
  if (basename(filename) === 'package.json') {
    for (const section of SECTIONS) {
      for (const [name, range] of Object.entries(json[section] ?? {})) found.set(`${section} の ${name}`, range)
    }
    return found
  }
  const packages = json.packages ?? {}
  // '' は一番上の package.json。workspaces を使っていれば、そのフォルダも並ぶ
  for (const from of Object.keys(packages).filter((key) => !key.includes('node_modules/'))) {
    for (const name of SECTIONS.flatMap((section) => Object.keys(packages[from][section] ?? {}))) {
      const own = packages[`${from}/node_modules/${name}`] ?? packages[`node_modules/${name}`]
      found.set(from ? `${from} の ${name}` : name, own?.version ?? '')
    }
  }
  return found
}

const parse = (version: string): RegExpExecArray | null => /^(\^|~|==|>=|~=)?\s*(\d+)\.(\d+)\.(\d+)$/.exec(version)

/** 3 つ目の数字だけが上がったか。1.0.0-beta のような版や、書き方が変わったものは認めない */
export function isPatch(before: string, after: string): boolean {
  const [a, b] = [parse(before), parse(after)]
  return !!a && !!b && [1, 2, 3].every((i) => a[i] === b[i]) && Number(b[4]) > Number(a[4])
}

/** パッチ版の更新だけだと言えない理由を返す。空なら、パッチ版の更新だけ */
export function notPatchOnly(update: Update | undefined, author: string): string[] {
  if (!update) return ['更新の中身を確かめられない']
  const why: string[] = []
  // ほかの人が足したコミットは、AI のレビューを通っていない
  if (!update.commits.length || update.commits.some((c) => c.author?.login !== author || !c.commit.verification?.verified)) {
    why.push(`${author} の署名が無いコミットがある`)
  }
  let bumped = 0
  for (const { filename, before, after } of update.edits) {
    if (!isReadable(filename)) {
      why.push(`依存の一覧ではないファイルを変えている（${filename}）`)
      continue
    }
    if (before === undefined || after === undefined) {
      why.push(`${filename} が増えたか、消えている`)
      continue
    }
    const [old, now] = [versions(filename, before), versions(filename, after)]
    for (const name of new Set([...old.keys(), ...now.keys()])) {
      const [a, b] = [old.get(name), now.get(name)]
      if (a === b) continue
      if (a !== undefined && b !== undefined && isPatch(a, b)) bumped += 1
      else why.push(`パッチ版ではない更新がある（${name} ${a ?? 'なし'} → ${b ?? 'なし'}）`)
    }
  }
  if (!bumped && !why.length) why.push('パッチ版の更新が見つからない')
  return why
}

/** 判定に使うものを GitHub から集める。main が進んでいても、PR が変えた分だけを見るため、枝分かれした所と比べる */
export async function readUpdate(base: string, main: string, number: number, sha: string, files: string[]): Promise<Update> {
  const commits = await list<Commit>(`${base}/pulls/${number}/commits`)
  if (!files.every(isReadable)) return { commits, edits: files.map((filename) => ({ filename })) }
  const { merge_base_commit: from } = await api<{ merge_base_commit: { sha: string } }>(`${base}/compare/${main}...${sha}`)
  const read = async (path: string, ref: string): Promise<string> => {
    const url = `${base}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`
    const { content, encoding } = await api<{ content: string; encoding: string }>(url)
    // 1 MB を超えるファイルは、中身が返らない
    if (encoding !== 'base64') throw new Error(`${path} を読めない`)
    return Buffer.from(content, 'base64').toString('utf8')
  }
  const edits = files.map(async (filename) => ({
    filename,
    before: await read(filename, from.sha),
    after: await read(filename, sha),
  }))
  return { commits, edits: await Promise.all(edits) }
}
