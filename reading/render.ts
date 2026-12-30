// 読み物(reading/<フォルダ名>.md)を、1枚の静的な HTML にする。ビルドのときだけ動く(vite.config.ts)。
// 書く人が HTML の決まりを気にせず、文章に集中できるように、使える書き方は少しだけにしてある(docs/reading.md)。
// 書き方の崩れは、ここで見つけてビルドを止める。止めずに出すと、1100本のどこで崩れたかが分からなくなるため

export interface Glossary { [key: string]: { title: string; body: string } }

export interface Article {
  slug: string
  title: string
  /** 本文の HTML。<article> の中身 */
  html: string
  /** 本文で使った、ことばの補足のキー */
  terms: string[]
}

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

// 日本語の文字(ひらがな、カタカナ、漢字、全角の記号)
const JA = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/

/**
 * 段落の中の改行をつなぐ。文の途中で手で改行しない決まり(docs/reading.md)なので、書いた改行は画面に出さない。
 * 英語どうしの間だけ空白を残す。日本語の間に空白を入れると、ブラウザがすき間を出してしまう
 */
export function joinLines(lines: string[]): string {
  return lines.map((l) => l.trim()).filter(Boolean).reduce((all, line) => {
    if (!all) return line
    const a = all.at(-1)!
    const b = line[0]
    return JA.test(a) || JA.test(b) ? all + line : `${all} ${line}`
  }, '')
}

/** 文の中の書き方: `コード`、**太字**、[[ことば]] か [[ことば|見せる文字]]、[文字](リンク先) */
export function inline(text: string, glossary: Glossary, used: Set<string>, where: string): string {
  const problems: string[] = []
  const parts = text.split(/(`[^`]+`)/)
  const html = parts.map((part, i) => {
    if (i % 2 === 1) return `<code>${escape(part.slice(1, -1))}</code>`
    if (/<[a-z/!]/i.test(part)) problems.push(`HTML を直接書かないでください(${part.match(/<[^>]*>?/)?.[0]})`)
    let out = escape(part)
    out = out.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, key: string, label?: string) => {
      const entry = glossary[key.trim()]
      if (!entry) {
        problems.push(`ことばの補足「${key}」が reading/terms.md にありません`)
        return label ?? key
      }
      used.add(key.trim())
      return `<button type="button" class="ta-term" data-term="${escape(key.trim())}" aria-expanded="false">${label ?? entry.title}</button>`
    })
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => {
      if (!/^(https:\/\/|\.\.\/|\.\/|#)/.test(href)) problems.push(`リンク先は https か、相対の道にします(${href})`)
      return `<a href="${href}">${label}</a>`
    })
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    return out
  }).join('')
  if (problems.length) throw new Error(problems.map((p) => `${where}: ${p}`).join('\n'))
  return html
}

/** 文の書き方の崩れ。直すべきところを返す */
export function checkSentence(text: string): string[] {
  const plain = text.replace(/`[^`]+`/g, 'X')
  const problems: string[] = []
  if (/[\u3040-\u30ff\u3400-\u9fff][?!]/.test(plain)) problems.push('日本語の文の「?」「!」は、全角の「？」「！」にします')
  if (/[\u3040-\u30ff\u3400-\u9fff、。] +[\u3040-\u30ff\u3400-\u9fff]/.test(plain)) problems.push('日本語の文字の間に、空白が入っています')
  if (/[。、]{2,}|、。|。、/.test(plain)) problems.push('句読点が続いています')
  if (/、$/.test(plain.trim())) problems.push('「、」で終わっています')
  return problems
}

const SENTENCE_END = /[。？！」』）)]$/

export function render(slug: string, source: string, glossary: Glossary): Article {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const where = (n: number) => `reading/${slug}.md の ${n + 1}行目`
  const problems: string[] = []
  const used = new Set<string>()
  const out: string[] = []

  const first = lines.findIndex((l) => l.trim())
  const titleLine = lines[first]?.match(/^# (.+)$/)
  if (!titleLine) throw new Error(`reading/${slug}.md: 1行目は「# 題名」にしてください`)
  const title = titleLine[1].trim()

  const safe = (fn: () => string) => {
    try {
      return fn()
    } catch (e) {
      problems.push((e as Error).message)
      return ''
    }
  }

  let i = first + 1
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i += 1
      continue
    }
    const start = i
    // コードのかたまり
    if (line.startsWith('```')) {
      const body: string[] = []
      i += 1
      while (i < lines.length && !lines[i].startsWith('```')) body.push(lines[i++])
      if (i >= lines.length) problems.push(`${where(start)}: コードのかたまりが閉じていません`)
      i += 1
      out.push(`<pre tabindex="0"><code>${escape(body.join('\n'))}</code></pre>`)
      continue
    }
    const heading = line.match(/^(#{2,3}) (.+)$/)
    if (heading) {
      const level = heading[1].length
      const text = heading[2].trim()
      if (/[。、]$/.test(text)) problems.push(`${where(start)}: 見出しは「。」「、」で終えません`)
      out.push(`<h${level}>${safe(() => inline(text, glossary, used, where(start)))}</h${level}>`)
      i += 1
      continue
    }
    if (/^#/.test(line)) {
      problems.push(`${where(start)}: 見出しは「## 」か「### 」にします(題名の「# 」は1行目だけ)`)
      i += 1
      continue
    }
    // 箇条書き。続きの行は、2つ空白を下げて書く
    const bullet = line.match(/^(-|\d+\.) /)
    if (bullet) {
      const ordered = bullet[1] !== '-'
      const items: { text: string; line: number }[] = []
      while (i < lines.length && lines[i].trim()) {
        const m = lines[i].match(/^(-|\d+\.) (.*)$/)
        if (m) items.push({ text: m[2], line: i })
        else if (/^ {2,}\S/.test(lines[i]) && items.length) items.at(-1)!.text = joinLines([items.at(-1)!.text, lines[i]])
        else {
          problems.push(`${where(i)}: 箇条書きの続きは、2つ空白を下げて書きます`)
          break
        }
        i += 1
      }
      const tag = ordered ? 'ol' : 'ul'
      out.push(`<${tag}>${items.map((it) => {
        for (const p of checkSentence(it.text)) problems.push(`${where(it.line)}: ${p}`)
        // ことばの補足は、shared/terms.ts が .ta-term-host のすぐ後ろに開く。<li> の後ろ(<ol> の直下)に開くと、並びの形が崩れるため
        return `<li><span class="ta-term-host">${safe(() => inline(it.text, glossary, used, where(it.line)))}</span></li>`
      }).join('')}</${tag}>`)
      continue
    }
    // 引用の形で、持ち帰ってほしい問いを目立たせる
    const quote = line.startsWith('> ')
    const body: string[] = []
    while (i < lines.length && lines[i].trim() && !lines[i].startsWith('```') && !/^(#{1,3} |- |\d+\. )/.test(lines[i])) {
      if (quote !== lines[i].startsWith('> ')) break
      body.push(quote ? lines[i].slice(2) : lines[i])
      i += 1
    }
    const text = joinLines(body)
    for (const p of checkSentence(text)) problems.push(`${where(start)}: ${p}`)
    if (!SENTENCE_END.test(text)) problems.push(`${where(start)}: 段落は「。」や「？」で終えます。文の途中で空行を入れていませんか`)
    const html = safe(() => inline(text, glossary, used, where(start)))
    out.push(quote ? `<blockquote><p>${html}</p></blockquote>` : `<p>${html}</p>`)
  }
  const questions = out.filter((b) => b.startsWith('<blockquote>')).length
  if (questions !== 1) problems.push(`reading/${slug}.md: 持ち帰ってほしい問い(「> 」の段落)は、1本に1つにします(今は${questions}つ)`)
  if (problems.length) throw new Error(problems.join('\n'))
  return { slug, title, html: out.join('\n'), terms: [...used] }
}

/** reading/terms.md(ことばの補足)を読む。「## 見出し」が1つのことばで、その下の段落が説明 */
export function parseGlossary(source: string): Glossary {
  const glossary: Glossary = {}
  const problems: string[] = []
  let key = ''
  let body: string[][] = []
  const flush = () => {
    if (!key) return
    const paragraphs = body.map(joinLines).filter(Boolean)
    if (!paragraphs.length) problems.push(`reading/terms.md: 「${key}」に説明がありません`)
    for (const p of paragraphs) for (const q of checkSentence(p)) problems.push(`reading/terms.md の「${key}」: ${q}`)
    try {
      glossary[key] = { title: key, body: paragraphs.map((p) => `<p>${inline(p, {}, new Set(), `reading/terms.md の「${key}」`)}</p>`).join('') }
    } catch (e) {
      problems.push((e as Error).message)
    }
  }
  for (const line of source.replace(/\r\n/g, '\n').split('\n')) {
    const h = line.match(/^## (.+)$/)
    if (h) {
      flush()
      key = h[1].trim()
      if (glossary[key]) problems.push(`reading/terms.md: 「${key}」が2つあります`)
      if (/["<>|\]]/.test(key)) problems.push(`reading/terms.md: 「${key}」に使えない記号があります`)
      body = [[]]
    } else if (key) {
      if (line.trim()) body.at(-1)!.push(line)
      else body.push([])
    }
  }
  flush()
  if (problems.length) throw new Error(problems.join('\n'))
  return glossary
}

export interface PageLinks {
  /** レッスンの題名(一覧の題名)。レッスンがまだ無ければ undefined */
  lessonTitle?: string
}

/** 1枚のページ。reading/<フォルダ名>/index.html に置く */
export function page(article: Article, glossary: Glossary, links: PageLinks): string {
  const terms = article.terms.map((k) => `<template data-term="${escape(k)}" data-title="${escape(glossary[k].title)}">${glossary[k].body}</template>`).join('\n')
  const lesson = links.lessonTitle
    ? `<a class="to-lesson" href="../../lessons/${article.slug}/index.html"><small>さわって確かめる</small><b>レッスン「${escape(links.lessonTitle)}」を開く</b></a>`
    : ''
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#f6f1e7">
<title>${escape(article.title.replaceAll('`', ''))} | 文章で読む | Toggle Academy</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="../../shared/base.css">
<link rel="stylesheet" href="../style.css">
</head>
<body>
<header>
  <a class="ta-back" href="../../index.html">トップへ</a>
  <p class="kind">文章で読む</p>
</header>
<main>
<article>
<h1>${inline(article.title, {}, new Set(), `reading/${article.slug}.md の題名`)}</h1>
${article.html}
</article>
<nav class="after" aria-label="つづき">
${lesson}
<a class="to-map" href="../../map/index.html#lesson=${article.slug}">地図で、つながるレッスンを見る</a>
</nav>
</main>
${terms}
<script type="module" src="../page.ts"></script>
</body>
</html>
`
}
