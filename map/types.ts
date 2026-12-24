/** 地図の場所。一覧の「まとまり」1つ */
export interface Place { key: string; name: string; about: string; groups: string[] }

export interface Lesson {
  id: string
  /** lessons/ の下のフォルダ名。番号と違って変わらないので、URL と「読んだ」の記録に使う */
  slug: string
  title: string
  place: string
  /** places[].groups の何番目か */
  group: number
  priority: number
  /** もう開けるか(lessons/<slug>/index.html があるか) */
  ready: boolean
  words: string[]
  topics: string[]
  /** 先に見ると分かりやすいレッスン(lessons の添字) */
  before: number[]
  near: number[]
}

export interface Route { name: string; about: string; steps: number[] }
export interface MapData { places: Place[]; lessons: Lesson[]; routes: Route[] }

/** 重いので、探すときかレッスンを手に取ったときに、後から読み込む。lessons と同じ並び */
export interface Details { why: string; can: string }
