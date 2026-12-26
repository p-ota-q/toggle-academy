// 新しく決めた観点に、まだ合わせていないレッスン。レッスンごとに、合わせていない観点の番号を書く。
// ここに書いた観点は、そのレッスンでは確認の機械が見ない。直したら、ここから消す。新しいレッスンは足さない
export const NOT_YET: Record<string, string[]> = {
  'branch-order': ['W34', 'W35', 'W37'],
  'change': ['W33', 'W34', 'W35', 'W37'],
  'change-the-number': ['W35'],
  'coding': ['W33', 'W34', 'W35', 'W37'],
  'define-vs-call': ['W34', 'W35', 'W37'],
  'excel-as-db': ['W33', 'W34', 'W35', 'W37'],
  'follow-one-order': ['W34', 'W35', 'W37'],
  'front-or-back': ['W34', 'W35', 'W37'],
  'list-and-labels': ['W33', 'W34', 'W35'],
  'name-hides-work': ['W35', 'W37'],
  'network': ['W34', 'W35'],
  'order-journey': ['W34', 'W35'],
  'plausible-answer': ['W34', 'W35', 'W37'],
  'swallowed-error': ['W34', 'W35', 'W37'],
  'thirty-requests': ['W34', 'W35'],
  'what-is-a-server': ['W34', 'W35', 'W37'],
  'why-ref': ['W33', 'W34', 'W35', 'W37'],
}

/** そのレッスンで、まだ合わせていない観点か */
export const pending = (slug: string, id: string) => NOT_YET[slug]?.includes(id) ?? false
