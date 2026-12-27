// HTML に名前を混ぜてから、ブラウザが「文字か、タグか」を決めるまでを、1文字ずつ追える形にする。
// 本物の HTML の読み方(HTML Living Standard の「タグの始め」「文字参照」「script の中身」)を、
// このレッスンに出てくる形だけに絞って写したもの。画面に出すときも、本物のプログラムは動かさない。

/** だれが書いた文字か。ブラウザには届かない(絵の中だけの色) */
export type Author = 'app' | 'user'

/** 1文字。program は、本物のプログラムの代わりに置いた「命令」の箱 */
export interface Ch {
  c: string
  by: Author
  program?: boolean
}

/** 本物のプログラムの代わりに置く箱。中身は書かない(悪用の手順にしないため) */
export const PROGRAM = '命令'

const chars = (text: string, by: Author): Ch[] => [...text].map((c) => ({ c, by }))

/** 名前の欄に書かれたもの */
export interface Name {
  label: string
  chars: Ch[]
}
export const name = (text: string): Name => ({ label: text, chars: chars(text, 'user') })
/** <script>命令</script>。命令の中身は箱にして、書かない */
export const scriptName = (): Name => ({
  label: '<script>…</script>',
  chars: [...chars('<script>', 'user'), { c: PROGRAM, by: 'user', program: true }, ...chars('</script>', 'user')],
})

/** HTML で、文字として出すための置きかえ(エスケープ) */
const ESCAPES: Record<string, string> = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }
export function escapeChars(list: Ch[]): Ch[] {
  return list.flatMap((ch) => (!ch.program && ESCAPES[ch.c] ? chars(ESCAPES[ch.c], ch.by) : [ch]))
}

/** アプリの HTML の、名前を入れる場所に、名前を混ぜる */
export function mix(before: string, n: Name, after: string, escaped: boolean): Ch[] {
  return [...chars(before, 'app'), ...(escaped ? escapeChars(n.chars) : n.chars), ...chars(after, 'app')]
}

/* ---------- ブラウザが読む ---------- */

export type Kind = 'tag' | 'text' | 'ref' | 'program'
export interface Seg {
  kind: Kind
  chars: Ch[]
  /** タグの名前(b、li、script など) */
  tag?: string
  close?: boolean
  /** 文字参照が表す1文字 */
  out?: string
}

const REFS: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', '#39': "'" }
const isTagStart = (next?: Ch) => Boolean(next && !next.program && /[a-zA-Z/]/.test(next.c))

/** 頭から1文字ずつ読み、どこがタグで、どこが文字かに分ける */
export function read(list: Ch[]): Seg[] {
  const segs: Seg[] = []
  const text = (ch: Ch) => {
    const last = segs.at(-1)
    if (last?.kind === 'text') last.chars.push(ch)
    else segs.push({ kind: 'text', chars: [ch] })
  }
  for (let i = 0; i < list.length; ) {
    const ch = list[i]
    // < のすぐあとに英字か / が来たら、> までがタグ
    if (!ch.program && ch.c === '<' && isTagStart(list[i + 1])) {
      const end = list.findIndex((x, j) => j > i && !x.program && x.c === '>')
      if (end > 0) {
        const body = list.slice(i + 1, end).map((x) => x.c).join('')
        const close = body.startsWith('/')
        const tag = body.replace('/', '').toLowerCase()
        segs.push({ kind: 'tag', chars: list.slice(i, end + 1), tag, close })
        i = end + 1
        // <script> の中は、</script> までをまとめてプログラムとして読む(文字としては出さない)
        if (tag === 'script' && !close) {
          const stop = list.findIndex((_, j) => j >= i && list.slice(j, j + 9).map((x) => x.c).join('').toLowerCase() === '</script>')
          const to = stop < 0 ? list.length : stop
          if (to > i) segs.push({ kind: 'program', chars: list.slice(i, to) })
          i = to
        }
        continue
      }
    }
    // & から ; までが決まった名前なら、その1文字を表す文字参照
    if (!ch.program && ch.c === '&') {
      const end = list.findIndex((x, j) => j > i && x.c === ';')
      const key = end > 0 ? list.slice(i + 1, end).map((x) => x.c).join('') : ''
      if (REFS[key]) {
        segs.push({ kind: 'ref', chars: list.slice(i, end + 1), out: REFS[key] })
        i = end + 1
        continue
      }
    }
    text(ch)
    i += 1
  }
  return segs
}

/** 札に出す、ブラウザがそれをどう読んだか */
const TAG_NAMES: Record<string, string> = { b: '太字', li: '1行', p: '段落', script: 'プログラム' }
export function caption(s: Seg): string {
  if (s.kind === 'text') return '文字'
  if (s.kind === 'program') return '動かす'
  if (s.kind === 'ref') return `「${s.out}」の文字`
  const what = TAG_NAMES[s.tag ?? ''] ?? s.tag
  return `${what}の${s.close ? '終わり' : '始め'}`
}

/* ---------- 画面に出るもの ---------- */

export type Out = { type: 'text'; text: string; program?: boolean } | { type: 'bold'; children: Out[] } | { type: 'program' }

/** 読んだ結果から、画面に出るものを作る。li などの外側のタグは、一覧の1行そのものなので、中身だけを返す */
export function render(segs: Seg[]): { out: Out[]; ran: boolean } {
  const root: Out[] = []
  const stack: Out[][] = [root]
  let ran = false
  const top = () => stack[stack.length - 1]
  const addText = (text: string, program = false) => {
    const here = top()
    const last = here.at(-1)
    if (last?.type === 'text' && !last.program && !program) last.text += text
    else here.push({ type: 'text', text, program })
  }
  for (const s of segs) {
    if (s.kind === 'text') for (const ch of s.chars) addText(ch.c, ch.program)
    else if (s.kind === 'ref') addText(s.out ?? '')
    else if (s.kind === 'program') {
      ran = true
      top().push({ type: 'program' })
    } else if (s.tag === 'b') {
      if (!s.close) {
        const b: Out = { type: 'bold', children: [] }
        top().push(b)
        stack.push(b.children)
      } else if (stack.length > 1) stack.pop()
    }
  }
  return { out: root, ran }
}

/** 画面に出る文字だけ(テストと読み上げ用)。プログラムは出ない */
export function plain(out: Out[]): string {
  return out.map((o) => (o.type === 'text' ? o.text : o.type === 'bold' ? plain(o.children) : '')).join('')
}
