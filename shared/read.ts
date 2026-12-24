// どのレッスンを読んだかを、この端末の中にだけ覚えておく部品。外には送らない。
const KEY = 'toggle-academy:read'

export function readSlugs(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return new Set(Array.isArray(saved) ? saved.filter((s) => typeof s === 'string') : [])
  } catch {
    return new Set() // 保存できない設定のブラウザでも、教材は動かす
  }
}

export function setRead(slug: string, read: boolean) {
  const slugs = readSlugs()
  if (read) slugs.add(slug)
  else slugs.delete(slug)
  try {
    localStorage.setItem(KEY, JSON.stringify([...slugs]))
  } catch {
    // 覚えられないだけで、困ることはない
  }
}

/** 今開いているレッスンのフォルダ名。レッスンのページでなければ undefined */
export const currentSlug = () => location.pathname.match(/\/lessons\/([a-z0-9-]+)\//)?.[1]
