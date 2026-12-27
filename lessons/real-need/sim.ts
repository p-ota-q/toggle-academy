// 頼んだ人の仕事を、作業ごとの時間で表す。画面に出す数は、全部ここから計算する。
// 会社、人、数は、どれも架空のもの

/** だれがする作業か。hand は人が手でする、tool は作った物を使って人がする、auto は仕組みが代わりにして人の手はいらない */
export type By = 'hand' | 'tool' | 'auto'

export interface Step {
  label: string
  /** 1回あたりの、人の手の時間(分)。auto のときは 0 */
  min: number
  by: By
}

export interface Job {
  /** いつの作業か(毎週月曜、毎朝 など) */
  every: string
  /** 作業を始める時刻(0時からの分) */
  start: number
  /** この仕事の行き先。ここに届けば用事が終わる */
  goal: string
  steps: Step[]
}

/** 時間を「1時間35分」のように書く */
export function minutes(m: number) {
  if (m < 60) return `${m}分`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h}時間${m % 60}分` : `${h}時間`
}

/** 始める時刻から m 分たった時刻 */
export function clock(start: number, m: number) {
  const t = start + m
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

/** 人の手がかかる時間の合計 */
export const handTime = (steps: Step[]) => steps.reduce((sum, s) => sum + (s.by === 'auto' ? 0 : s.min), 0)

/** 頼まれたボタンが代わる作業(1つ目の作業) */
export const REQUESTED = 0

/** 1本目: 毎週の報告。頼まれたのは「注文の一覧を CSV で出すボタン」 */
export const REPORT: Job = {
  every: '毎週月曜',
  start: 9 * 60,
  goal: '上司が担当者ごとの合計を読む',
  steps: [
    { label: '画面を見て表計算に写す', min: 30, by: 'hand' },
    { label: '担当者ごとに並べ替える', min: 30, by: 'hand' },
    { label: '担当者ごとに合計を出す', min: 40, by: 'hand' },
    { label: 'メールに貼って上司に送る', min: 20, by: 'hand' },
  ],
}

/** 何を作るかの案 */
export type Plan = 'csv' | 'totals' | 'mail'

/** 案を作ったあとの、同じ仕事 */
export function withPlan(job: Job, plan: Plan): Job {
  const [copy, sort, sum, mail] = job.steps
  const auto = (s: Step): Step => ({ ...s, min: 0, by: 'auto' })
  const steps: Record<Plan, Step[]> = {
    // 頼まれたとおり。写す作業だけが、CSV を出して開く作業に変わる
    csv: [{ label: 'CSV を出して表計算で開く', min: 5, by: 'tool' }, sort, sum, mail],
    // 合計まで画面に出す。並べ替えと合計は仕組みがするが、メールは人が書く
    totals: [{ label: '合計の画面を開く', min: 5, by: 'tool' }, auto(sort), auto(sum), mail],
    // 合計を毎週メールで届ける。人の手はいらない
    mail: [auto(copy), auto(sort), auto(sum), auto(mail)],
  }
  return { ...job, steps: steps[plan] }
}

/** 2本目: 申し込みの確かめ。頼まれたのは「申し込みの一覧を印刷できるようにすること」 */
export const SIGNUPS: Job = {
  every: '毎朝',
  start: 9 * 60,
  goal: '申し込んだ人に日にちが伝わる',
  steps: [
    { label: '画面を見て紙に写す', min: 15, by: 'hand' },
    { label: '1人ずつ電話して確かめる', min: 60, by: 'hand' },
    { label: 'つながらない人にかけ直す', min: 15, by: 'hand' },
    { label: '確かめた人に印を付ける', min: 10, by: 'hand' },
  ],
}

/** どの質問で、仕事のどこが見えるか。before は今のやり方(頼まれた物が代わる作業と、全体の時間)、after はそのあとの作業と行き先 */
export type Reveals = 'before' | 'after' | 'nothing'

/** 見えている作業の番号。before で頼まれた物が代わる作業が、after でそのあとの作業が見える */
export function visibleSteps(job: Job, seen: Set<Reveals>) {
  const out = new Set<number>()
  if (seen.has('before')) out.add(REQUESTED)
  if (seen.has('after')) job.steps.forEach((_, i) => i !== REQUESTED && out.add(i))
  return out
}
