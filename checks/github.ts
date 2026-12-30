// GitHub の API を呼ぶ共通の部品。auto-merge.ts と ai-review.ts が使う。トークンは環境変数 GH_TOKEN

type Body = Record<string, unknown>
export async function api<T>(path: string, method = 'GET', body?: Body): Promise<T> {
  const res = await fetch(`https://api.github.com/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${process.env.GH_TOKEN}`,
      accept: 'application/vnd.github+json',
      ...(body && { 'content-type': 'application/json' }),
      'x-github-api-version': '2022-11-28',
    },
    body: body && JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path.split('?')[0]} が ${res.status}: ${text.slice(0, 300)}`)
  return (text ? JSON.parse(text) : undefined) as T
}

/** 一覧を最後のページまで読む。key は、一覧が入っている項目の名前 */
export async function list<T>(path: string, key?: string): Promise<T[]> {
  const all: T[] = []
  for (let page = 1; ; page += 1) {
    const got = await api<unknown>(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`)
    const items = (key ? (got as Record<string, T[]>)[key] : got) as T[]
    all.push(...items)
    if (items.length < 100) return all
  }
}
