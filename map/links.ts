// レッスンどうしのつながり。地図と、索引と一覧のページの両方で使う
import type { Lesson } from './types.ts'

export function createLinks(lessons: Lesson[]) {
  /** この次に見るとよいもの。「先に見ると分かりやすい」を逆にたどる */
  const after: number[][] = lessons.map(() => [])
  lessons.forEach((l, i) => l.before.forEach((b) => after[b].push(i)))
  after.forEach((list) => list.sort((a, b) => Number(lessons[b].ready) - Number(lessons[a].ready) || lessons[a].priority - lessons[b].priority))
  /** 題材が近いもの。片方からしか書いていなくても、両方から見えるようにする */
  const near = lessons.map((l) => new Set(l.near))
  near.forEach((_, i) => lessons[i].near.forEach((n) => near[n].add(i)))
  near.forEach((list, i) => [...lessons[i].before, ...after[i], i].forEach((n) => list.delete(n)))
  return { after, near }
}
