// 今どこを見ているか。URL の # の後ろに入れるので、戻るボタンでも、地図から戻ってきたときも、同じ所が出る。
// #term= #lesson= #place= #q= #route= は、地図(map/main.ts)と同じ書き方。だから、そのまま行き来できる。
export interface State {
  term?: string
  lesson?: string
  route?: number
  q?: string
  /** 一覧を、ことばで並べるか、レッスンで並べるか */
  by?: 'lessons'
  place?: string
  level?: 1 | 2 | 3
  done?: 'ready' | 'left' | 'read'
}

export function encode(s: State): string {
  const p = new URLSearchParams()
  for (const [key, value] of Object.entries(s)) if (value !== undefined && value !== '') p.set(key, String(value))
  // 「+」は地図の側で空白に戻らないので、%20 にそろえる
  return `#${p.toString().replaceAll('+', '%20')}`
}

export function decode(hash: string): State {
  // 検索のことばに入っている「+」(C++、N+1)を、空白にしない
  const p = new URLSearchParams(hash.replace(/^#/, '').replaceAll('+', '%2B'))
  const s: State = {}
  if (p.get('term')) s.term = p.get('term')!
  if (p.get('lesson')) s.lesson = p.get('lesson')!
  if (/^\d+$/.test(p.get('route') ?? '')) s.route = Number(p.get('route'))
  if (p.get('q')) s.q = p.get('q')!
  if (p.get('by') === 'lessons') s.by = 'lessons'
  if (p.get('place')) s.place = p.get('place')!
  const level = Number(p.get('level'))
  if (level === 1 || level === 2 || level === 3) s.level = level
  const done = p.get('done')
  if (done === 'ready' || done === 'left' || done === 'read') s.done = done
  return s
}

/** 索引の見出し。五十音は行ごと、英字は1文字ごと、数字は「0–9」 */
export function headOf(kana: string): string {
  const c = kana.normalize('NFKD')[0] ?? ''
  if (/[a-z]/.test(c)) return c.toUpperCase()
  if (/\d/.test(c)) return '0–9'
  const rows: [string, string][] = [['あ', 'ぁ-おゔ'], ['か', 'か-ご'], ['さ', 'さ-ぞ'], ['た', 'た-ど'], ['な', 'な-の'], ['は', 'は-ぽ'], ['ま', 'ま-も'], ['や', 'ゃ-よ'], ['ら', 'ら-ろ'], ['わ', 'ゎ-ん']]
  return rows.find(([, range]) => new RegExp(`[${range}]`).test(c))?.[0] ?? 'ほか'
}
export const HEADS = ['あ', 'か', 'さ', 'た', 'な', 'は', 'ま', 'や', 'ら', 'わ', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '0–9', 'ほか']
