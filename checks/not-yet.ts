// 新しく決めた観点に、まだ合わせていないレッスン。レッスンごとに、合わせていない観点の番号を書く。
// ここに書いた観点は、そのレッスンでは確認の機械が見ない。直したら、ここから消す。新しいレッスンは足さない
export const NOT_YET: Record<string, string[]> = {}

/** そのレッスンで、まだ合わせていない観点か */
export const pending = (slug: string, id: string) => NOT_YET[slug]?.includes(id) ?? false
