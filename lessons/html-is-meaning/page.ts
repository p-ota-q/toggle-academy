// レッスンで使う見本のページ(架空のレシピのページ)。部分ごとに、どのタグで書くかを決めて、HTML の文字にする。
// 画面の見本は、この HTML をそのまま本物のタグとしてページに入れる。読み上げの動きは、入れたページから本物の h1〜h6 を探して作る

export type Tag = 'h1' | 'h2' | 'p' | 'ul' | 'ol' | 'div'

export interface Block {
  /** 部分の名前(レッスンの中で探すため) */
  key: 'title' | 'catch' | 'materials-head' | 'materials' | 'steps-head' | 'steps' | 'print'
  tag: Tag
  /** CSS で文字を大きくするか(class="big") */
  big?: boolean
  text?: string
  items?: string[]
  /** 中にリンク(a)を置く */
  link?: string
}

/** 見本のページの組み立て。stepsHead は「作り方」を書くタグ、catchAs は「30分でできます」をどう書くか */
export function recipe({ stepsHead = 'h2', catchAs = 'p' }: { stepsHead?: 'h2' | 'div'; catchAs?: 'p' | 'big' | 'h2' } = {}): Block[] {
  return [
    { key: 'title', tag: 'h1', text: 'かんたんカレー' },
    { key: 'catch', tag: catchAs === 'h2' ? 'h2' : 'p', big: catchAs === 'big', text: '30分でできます' },
    { key: 'materials-head', tag: 'h2', text: '材料' },
    { key: 'materials', tag: 'ul', items: ['たまねぎ', 'にんじん', 'カレールー'] },
    { key: 'steps-head', tag: stepsHead, big: stepsHead === 'div', text: '作り方' },
    { key: 'steps', tag: 'ol', items: ['野菜を切って炒める', '水を入れて15分煮る', 'ルーを入れて溶かす'] },
    { key: 'print', tag: 'p', link: '印刷用のページ' },
  ]
}

/** その部分を書いたタグと、そのタグの役目。画面の右の札に出す */
export function role(b: Block): { tag: string; name: string } {
  if (b.link) return { tag: 'a', name: 'リンク' }
  const names: Record<Tag, string> = { h1: '見出し', h2: '見出し', p: '段落', ul: '一覧', ol: '一覧', div: '役目なし' }
  return { tag: b.tag, name: names[b.tag] }
}

/** 見本のページの HTML。中身は、このファイルに書いた決まった文字だけ */
export function toHtml(blocks: Block[]): string {
  return blocks
    .map((b) => {
      const attrs = ` data-key="${b.key}"${b.big ? ' class="big"' : ''}`
      if (b.items) return `<${b.tag}${attrs}>${b.items.map((i) => `<li>${i}</li>`).join('')}</${b.tag}>`
      if (b.link) return `<${b.tag}${attrs}><a href="#print">${b.link}</a></${b.tag}>`
      return `<${b.tag}${attrs}>${b.text}</${b.tag}>`
    })
    .join('')
}

export interface Heading {
  text: string
  level: number
}

/** 読み上げソフトが見出しとして見つける部分。見た目(big)は関係なく、h1〜h6 のタグだけで決まる */
export const headings = (blocks: Block[]): Heading[] =>
  blocks.filter((b) => /^h[1-6]$/.test(b.tag)).map((b) => ({ text: b.text ?? '', level: Number(b.tag.slice(1)) }))

/** 読み上げソフトの声(言い方はソフトによって違う。レッスンでは、言葉と見出しのレベルを読む) */
export const speak = (h: Heading) => `「${h.text}」見出し レベル${h.level}`
export const NO_MORE = '次の見出しはありません'
