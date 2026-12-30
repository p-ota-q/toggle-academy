// 確認の決まり。ファイルを読まない関数だけを置き、checks.test.ts で確かめる。
import { parseSync } from 'vite'
import { pending } from './not-yet.ts'

export interface Lesson { slug: string; files: Record<string, string> }

/** 一覧(docs/lesson-list)ができる前に作った3本 */
const BEFORE_LIST = ['coding', 'network', 'change']

/** プログラムの中で、本当に呼んでいる名前を集める。教材の中に「見せるための文字」として書いた fetch( は数えない */
export function callsIn(file: string, code: string): Set<string> {
  const { program, errors } = parseSync(file, code)
  if (errors.length) throw new Error(`${file} が読めません: ${errors[0].message}`)
  const found = new Set<string>()
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node || typeof node !== 'object') return
    const n = node as Record<string, any>
    if (n.type === 'CallExpression' || n.type === 'NewExpression') {
      const callee = n.callee
      const name = callee.type === 'Identifier' ? callee.name : callee.type === 'MemberExpression' ? (callee.property.name ?? callee.property.value) : undefined
      if (typeof name === 'string') found.add(name)
      // 何の関数を呼んだかも残す(document.write など)。受け手は、名前か、最後のプロパティの名前
      if (typeof name === 'string' && callee.type === 'MemberExpression') {
        const object = callee.object
        const owner = object.type === 'Identifier' ? object.name : object.type === 'MemberExpression' ? (object.property.name ?? object.property.value) : undefined
        if (typeof owner === 'string') found.add(`${owner}.${name}`)
      }
    }
    if (/^(Import|Export)/.test(n.type ?? '') && typeof n.source?.value === 'string') found.add(`import:${n.source.value}`)
    for (const [key, value] of Object.entries(n)) if (key !== 'parent') walk(value)
  }
  walk(program)
  return found
}

const NETWORK = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'RTCPeerConnection', 'sendBeacon', 'importScripts']
const UNSAFE = ['eval', 'Function']
/** 文字を HTML としてページに書き込み、中のプログラムも動かす呼び出し。write という名前のほかの関数(自分で作った関数や、ファイルに書く関数)は止めない */
const DOCUMENT_WRITE = /^(document|doc|\w*Document)\.(write|writeln)$/

export function checkCode(file: string, code: string): string[] {
  const calls = callsIn(file, code)
  const problems: string[] = []
  for (const name of NETWORK) if (calls.has(name)) problems.push(`${file}: ${name} を呼んでいます。外部との通信は入れません`)
  for (const name of UNSAFE) if (calls.has(name)) problems.push(`${file}: ${name} は、文字をプログラムとして動かすので使いません`)
  for (const call of calls) if (DOCUMENT_WRITE.test(call)) problems.push(`${file}: ${call} は、文字を HTML として書き込み、中のプログラムも動かすので使いません`)
  for (const c of calls) if (/^import:(https?:)?\/\//.test(c)) problems.push(`${file}: 外部のアドレスから読み込んでいます(${c.slice(7)})`)
  if (/\.test\.ts$/.test(file) && ['skip', 'only', 'todo'].some((n) => calls.has(n))) problems.push(`${file}: テストを飛ばす書き方(skip、only、todo)が残っています`)
  return problems
}

/** docs/direction.md の「どのレッスンにも守ること」のうち、ファイルを見れば分かるもの */
/** レッスンのファイルの中で、class 名として使っている ta- で始まる名前。id(#ta-… や id="ta-…")は数えない */
export function taNames(text: string): string[] {
  const names = new Set<string>()
  for (const m of text.matchAll(/(?<![\w#-])\.?(ta-[a-z0-9]+(?:-[a-z0-9]+)*)(?![\w-])/g)) {
    const before = text.slice(Math.max(0, m.index - 4), m.index)
    if (/id=["']$/.test(before)) continue
    names.add(m[1])
  }
  return [...names]
}

/** 共通の部品の class 名(ta- で始まる)を、レッスンが別の意味に使っていないか。shared は、共通の部品が使う ta- の名前の全部(checks/source.ts が shared/ から集める) */
export function sharedNameProblems(files: Record<string, string>, shared: Set<string>): string[] {
  const problems: string[] = []
  for (const [f, text] of Object.entries(files)) {
    if (f.endsWith('.test.ts')) continue
    // ta- は共通の部品の名前。レッスンだけの名前に使うと、あとで共通の部品が同じ名前を使ったときにぶつかる
    for (const name of taNames(text)) if (!shared.has(name)) problems.push(`${f}: class 名「${name}」は ta- で始まりますが、共通の部品(shared/)にありません。ta- で始まる名前は共通の部品だけが使います。レッスンだけの名前にします`)
    // トップへのリンクの見た目(ta-back)を、ほかの要素に付けない
    if (!f.endsWith('.css')) {
      const backs = [...text.matchAll(/<[a-z]+\b[^>]*\bclass="[^"]*\bta-back\b[^"]*"[^>]*>/g)].filter((m) => !/^<a\b[^>]*href="\.\.\/\.\.\/index\.html"/.test(m[0]))
      if (backs.length || /className\s*[=:]\s*['"`][^'"`]*\bta-back\b|classList\.(add|toggle)\([^)]*['"`]ta-back['"`]/.test(text)) problems.push(`${f}: ta-back は、トップへ戻るリンク(<a class="ta-back" href="../../index.html">)だけに付けます`)
    }
    // 言葉の補足のボタンは、shared/terms.ts の term() で作る。前の名前(class="term")のままだと、押しても開かない
    if (/class="term"[^>]*data-term=/.test(text)) problems.push(`${f}: 言葉の補足のボタンが、前の class 名(term)のままです。term() で作るか、class="ta-term" にします`)
  }
  return problems
}

export function checkLesson({ slug, files }: Lesson, listed: Set<string>, shared?: Set<string>): string[] {
  const problems: string[] = []
  const say = (text: string) => problems.push(`lessons/${slug}: ${text}`)
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) say('フォルダ名は、小文字の英数字とハイフンだけにします')
  if (!listed.has(slug) && !BEFORE_LIST.includes(slug)) say('docs/lesson-list の「置き場所」に無い名前です。名前を変えたときは、一覧の「置き場所」も直します')
  const html = files['index.html']
  if (!html) return [...problems, `lessons/${slug}: index.html がありません`]
  const code = Object.entries(files).filter(([f]) => f.endsWith('.ts')).map(([, c]) => c).join('\n')

  if (!/<html lang="ja"/.test(html)) say('<html lang="ja"> がありません')
  if (!/<title>[^<]+ \| Toggle Academy<\/title>/.test(html)) say('<title> は「題名 | Toggle Academy」にします')
  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) say('<h1> は1つだけにします')
  if (!/name="viewport"/.test(html)) say('viewport の指定がありません')
  if (/user-scalable\s*=\s*(no|0)|maximum-scale/.test(html)) say('指で拡大できなくする指定(user-scalable、maximum-scale)は使いません')
  if (!/name="referrer" content="no-referrer"/.test(html)) say('<meta name="referrer" content="no-referrer"> がありません')
  if (!/shared\/base\.css/.test(html)) say('shared/base.css を読み込みます')
  if (!/<a[^>]*class="ta-back"[^>]*href="\.\.\/\.\.\/index\.html"|<a[^>]*href="\.\.\/\.\.\/index\.html"[^>]*class="ta-back"/.test(html)) say('トップへ戻るリンク(class="ta-back")がありません。共通の部品の class 名は ta- で始まります(shared/base.css)')
  if (shared) for (const text of sharedNameProblems(files, shared)) say(text)
  // 基準1
  if (!/id="scene-back"/.test(html)) say('「1つ前の場面」のボタン(id="scene-back")がありません(基準1)')
  if (!/from '\.\.\/\.\.\/shared\/scenes\.ts'/.test(code) || !/\bcreateScenes\(/.test(code)) say('場面は shared/scenes.ts の createScenes で作ります(基準1)')
  // 基準4
  if (/['"`>](○\s*正解|×\s*不正解)/.test(code + html)) say('「○ 正解」「× 不正解」は、直接書かずに shared/verdict.ts を使います(基準4)')
  // 学ぶ人にコードは書かせない
  if (/<textarea|contenteditable/i.test(html + code)) say('文章やコードを打ち込む欄は置きません(学ぶ人にコードは書かせない)')
  // W33: 文の途中で手で改行しない。読点やひらがなのすぐあとの <br> は、文の途中で切っている
  if (!pending(slug, 'W33')) {
    for (const [f, text] of Object.entries(files)) {
      // テストのファイルは画面に出ないので見ない(テストの名前に「<br>」と書いても、文の途中の改行にはならない)
      if (f.endsWith('.test.ts')) continue
      const m = text.match(/[、ぁ-ゖ]\s*<br\s*\/?>/)
      if (m) say(`${f}: 文の途中で <br> を使っています(「${m[0].slice(0, 1)}<br>」)。改行の位置は画面の幅に任せます(W33)`)
      if (f.endsWith('.css') && /word-break\s*:\s*auto-phrase/.test(text)) say(`${f}: word-break: auto-phrase は使いません。言葉のまとまりで無理に折り返すと、1語だけ次の行に落ちます(W33)`)
    }
  }
  // W40: 自分で時間を数えて動かすところ(setTimeout、performance.now()、requestAnimationFrame の時刻)にも、「動きの速さ」の pace をかける
  for (const [f, text] of Object.entries(files)) {
    if (!/\.ts$/.test(f)) continue
    const timed = /setTimeout\(|performance\.now\(\)|requestAnimationFrame\(\s*frame/.test(text)
    if (timed && !/\bpace\b/.test(text)) say(`${f}: 自分で時間を数えて動かしていますが、「動きの速さ」の pace をかけていません。待ち時間は sleep か wait で待つか、時間に pace をかけます(W40)`)
  }
  return problems
}

/* ---- 勤務先や個人が分かる情報、本物の宛先 ---- */
const FAKE_HOST = /(^|\.)(example(\.(com|net|org|jp|co\.jp))?|test|invalid|localhost)$/
const KNOWN_HOST = new Set(['www.w3.org', 'www.sitemaps.org', 'github.com', 'p-ota-q.github.io', 'claude.com', 'claude.ai', 'claude.site', 'docs.github.com', 'code.claude.com', 'creativecommons.org', 'registry.npmjs.org'])
/** 説明のために取ってある住所か、家や会社の中だけで使う住所 */
const FAKE_IP = /^(192\.0\.2|198\.51\.100|203\.0\.113|10\.\d+\.\d+|192\.168\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+|127\.\d+\.\d+|169\.254\.\d+|0\.0\.0|255\.255\.\d+|224\.0\.0)\./

export function checkPrivacy(file: string, text: string): string[] {
  const problems: string[] = []
  text.split('\n').forEach((line, i) => {
    const say = (what: string) => problems.push(`${file}:${i + 1}: ${what}`)
    for (const [, host] of line.matchAll(/[\w.+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)) if (!FAKE_HOST.test(host.toLowerCase())) say('本物かもしれないメールアドレスがあります。example.com を使います')
    for (const [, name] of line.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
      const host = name.toLowerCase().replace(/\.$/, '')
      if (host.includes('.') && !FAKE_HOST.test(host) && !KNOWN_HOST.has(host) && !/^\d+(\.\d+){3}$/.test(host)) say(`本物の URL があります(${host})。例なら example.com を使います。要るものなら checks/rules.ts の KNOWN_HOST に足します`)
    }
    for (const [ip] of line.matchAll(/(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/g)) if (!FAKE_IP.test(ip)) say(`本物かもしれない IP アドレスがあります(${ip})。203.0.113.x などを使います`)
    if (/(?<![\d-])0\d{1,3}-\d{2,4}-\d{4}(?![\d-])/.test(line) && !/(?<![\d-])0\d{1,3}-0{2,4}-0000/.test(line)) say('本物かもしれない電話番号があります。090-0000-0000 のようにします')
    if (/(\/Users\/|\/home\/|C:\\Users\\)(?!user\b|name\b|you\b|runner\b|xxx)[A-Za-z][\w.-]+/.test(line)) say('自分の PC のフォルダ名が入っています')
  })
  return problems
}

/** 出してはいけない言葉。どの言葉がどこにあったかは、公開の記録に残るので書かない */
/** PRIVATE_WORDS を、比べる形にそろえる。カンマか改行で区切り、全角と半角、大文字と小文字を同じに扱う。1文字の言葉は使わない */
export const privateWordList = (words: string) =>
  words.split(/[\n,]/).map((w) => w.trim().normalize('NFKC').toLowerCase()).filter((w) => w.length >= 2)
export const forPrivateCheck = (text: string) => text.normalize('NFKC').toLowerCase()

export function hasPrivateWord(texts: string[], words: string): boolean {
  const list = privateWordList(words)
  return texts.some((t) => {
    const text = forPrivateCheck(t)
    return list.some((w) => text.includes(w))
  })
}

/* ---- GitHub Actions と、部品 ---- */
export function checkWorkflow(file: string, text: string): string[] {
  const problems: string[] = []
  for (const [, action] of text.matchAll(/\buses:\s*(\S+)/g))
    if (!action.startsWith('./') && !/@[0-9a-f]{40}$/.test(action)) problems.push(`${file}: ${action} を、版の名前ではなくコミットの番号(40文字)で指定します`)
  if (/pull_request_target|workflow_run/.test(text)) problems.push(`${file}: pull_request_target と workflow_run は、外の人のコードに権限を渡しやすいので使いません`)
  if (!/^permissions:/m.test(text)) problems.push(`${file}: permissions を、ファイルの上のほうで決めます`)
  if (/permissions:\s*write-all/.test(text)) problems.push(`${file}: write-all は使いません`)
  // 外の人が書ける文字を run に直接入れると、命令として動いてしまう。env を通す
  let inRun = -1
  for (const line of text.split('\n')) {
    const indent = line.search(/\S/)
    if (/^\s*(- )?run:/.test(line)) inRun = line.indexOf('run:')
    else if (indent >= 0 && indent <= inRun) inRun = -1
    if (inRun >= 0 && /\$\{\{/.test(line)) problems.push(`${file}: run の中に \${{ }} を直接書かず、env を通します: ${line.trim()}`)
  }
  return problems
}

export function checkLock(lock: { packages: Record<string, { resolved?: string; integrity?: string; hasInstallScript?: boolean; link?: boolean }> }): string[] {
  const problems: string[] = []
  for (const [name, p] of Object.entries(lock.packages)) {
    if (!name) continue
    if (!p.resolved?.startsWith('https://registry.npmjs.org/')) problems.push(`package-lock.json: ${name} が npm の公式の場所から来ていません`)
    if (!p.integrity?.startsWith('sha512-')) problems.push(`package-lock.json: ${name} に、中身を確かめる値(integrity)がありません`)
  }
  return problems
}

/* ---- プルリクエストの決まり ---- */
export interface Change { status: string; path: string }
/** docs/walkthrough.md の「見ること」の番号(W01 など) */
export const walkIds = (walkthrough: string) => [...new Set([...walkthrough.matchAll(/^- \[ \] (W\d{2})\b/gm)].map((m) => m[1]))]
/** <!-- から --> までを落とす。閉じていないものは、最後まで落とす */
const withoutComments = (body: string) => body.split('<!--').map((part, i) => (i ? part.split('-->').slice(1).join('-->') : part)).join('')
const section = (body: string, title: string) => body.match(new RegExp(`^## ${title}[^\\n]*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm'))?.[1].trim()

/** 目で見ていない項目に書く言葉。マージのあと、公開ページで押して確かめる */
export const LATER = '公開後に確かめる'

export function checkPullRequest(changes: Change[], existing: Set<string>, body: string, ids: string[] = []): string[] {
  const problems: string[] = []
  const touched = new Set(changes.map((c) => c.path.match(/^lessons\/([^/]+)\//)?.[1]).filter((s): s is string => Boolean(s)))
  if (!touched.size) return []
  const clean = withoutComments(body)
  // どのレッスンの変更でも、スマホの幅で全部押して、一覧の全部にチェックを付ける(docs/walkthrough.md)
  const pressed = section(clean, 'スマホの幅で押したもの')
  if (!pressed || !/\d+\s*px/.test(pressed)) problems.push('本文の「スマホの幅で押したもの」に、幅(例: 390px)と、押した場面と答えを書いてください(docs/walkthrough.md)')
  // ブラウザのない環境で作ったときは、目で見ていない項目にチェックを付けず「公開後に確かめる」と書く。うそのチェックより正直さを取る
  const later = (line: string) => line.includes(LATER)
  const missing = ids.filter((id) => !new RegExp(`^- \\[(?:[xX]\\] ${id}\\b| \\] ${id}\\b.*${LATER})`, 'm').test(clean))
  if (missing.length) problems.push(`押して確かめる一覧の ${missing.join('、')} に、チェックがありません。当てはまらないものは、行の後ろに理由を書いてチェックを付けてください(docs/walkthrough.md)`)
  const added = new Set([...touched].filter((s) => !existing.has(s)))
  if (!added.size) return problems
  if (added.size > 1) problems.push(`新しいレッスンは、1つのプルリクエストに1本だけにします(今は ${[...added].join('、')})`)
  // 一覧は、フォルダ名を変えたときの「置き場所」の直しのために許す
  const others = changes.filter((c) => ![...added].some((s) => c.path.startsWith(`lessons/${s}/`)) && !c.path.startsWith('docs/lesson-list/'))
  for (const o of others) problems.push(`${o.path}: 新しいレッスンのプルリクエストでは、そのレッスンのフォルダだけを変えます。共通の部品や設定は、別のプルリクエストにします`)
  if (!section(clean, '見終わった人に、何と言ってほしいか')) problems.push('本文の「見終わった人に、何と言ってほしいか」を、1文で書いてください')
  if (!/- \[[ xX]\]/.test(clean)) problems.push('本文に、人が見る基準のチェックがありません。.github/pull_request_template.md を写してください')
  if (clean.split('\n').some((l) => /^- \[ \]/.test(l) && !later(l))) problems.push('人が見る基準に、まだチェックの付いていないものがあります。当てはまらないものは、行の後ろに理由を書いてチェックを付けてください')
  return problems
}

/* ---- できあがったページ ---- */
export const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'"
const attributes = (html: string, name: string) => [...html.matchAll(new RegExp(`<([a-z0-9-]+)\\b[^>]*?\\s${name}="([^"]*)"`, 'gi'))].map((m) => ({ tag: m[1].toLowerCase(), value: m[2].replaceAll('&amp;', '&') }))

/** 確かめるのは、読み込む前の HTML に書いてあるもの。動かしてから増えるものは pages.ts が見る */
export function checkBuiltHtml(file: string, html: string, exists: (path: string) => boolean, idsOf: (path: string) => string): string[] {
  const problems: string[] = []
  const say = (text: string) => problems.push(`${file}: ${text}`)
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)?.[1].replaceAll('&#39;', "'")
  if (csp !== CSP) say(csp ? '通信を止める設定(CSP)が、決めた内容と違います' : '通信を止める設定(CSP)がありません')
  if (/<script(?![^>]*\ssrc=)[^>]*>/.test(html)) say('HTML の中に直接書いたプログラムは、CSP で動きません')
  if (/\son[a-z]+="/.test(html)) say('onclick などを HTML に直接書いても、CSP で動きません')
  // 検索や SNS のための情報(site/meta.ts)。canonical だけは絶対アドレスで書く決まりなので、読み込みの確かめから外し、指す先があるかを見る
  const SITE = 'https://p-ota-q.github.io/toggle-academy/'
  const canonical = html.match(/<link rel="canonical" href="([^"]*)">/)?.[1]
  if (file !== '404.html') {
    if (!canonical) say('検索のための canonical がありません(site/meta.ts)')
    else if (!canonical.startsWith(SITE)) say(`canonical が公開の場所を指していません(${canonical})`)
    else {
      const path = canonical.slice(SITE.length)
      if (!exists(path === '' || path.endsWith('/') ? `${path}index.html` : path)) say(`canonical の指す先がありません(${canonical})`)
    }
    if (!/<meta name="description" content="[^"]+">/.test(html)) say('検索結果に出る説明(description)がありません')
    if (!/<meta property="og:title" content="[^"]+">/.test(html)) say('SNS で共有したときの題名(og:title)がありません')
  }
  for (const { tag, value } of [...attributes(html, 'href'), ...attributes(html, 'src'), ...attributes(html, 'poster')]) {
    if (value.startsWith('data:')) continue
    if (tag === 'link' && value === canonical) continue
    if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(value)) {
      if (tag !== 'a') say(`<${tag}> が外部から読み込みます(${value})`)
      else if (!value.startsWith('https://')) say(`リンクは https にします(${value})`)
      continue
    }
    if (value.startsWith('/')) say(`/ で始まるアドレスは、Pages では別の場所を指します(${value})`)
    const url = new URL(value, `http://site/${file}`)
    const path = decodeURIComponent(url.pathname).slice(1)
    const target = path === '' || path.endsWith('/') ? `${path}index.html` : path
    if (!exists(target)) say(`リンク切れです(${value})`)
    else if (url.hash.length > 1 && !url.hash.includes('=') && target.endsWith('.html') && !idsOf(target).includes(`id="${decodeURIComponent(url.hash.slice(1))}"`)) say(`リンク先に、その見出しがありません(${value})`)
  }
  return problems
}

/** 文書の中の、リポジトリ内へのリンク */
export const markdownLinks = (text: string) => [...text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '').matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]).filter((l) => !/^[a-z]+:/i.test(l))
