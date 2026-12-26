/** 地図の場所。一覧の「まとまり」1つ */
export interface Place { key: string; name: string; about: string; groups: string[] }

/** 見出し語。技術の名前や、分野の名前(docs/terms.md) */
export interface Term {
  name: string
  /** 並べる順と、読みで探すときに使う。ひらがなか、小文字の英数字 */
  kana: string
  /** 同じ意味の、ほかの言い方。英語や略語も */
  alias: string[]
  /** この仲間に入る、製品や方式の名前。「Java」から「プログラミング言語」へ着けるように */
  kinds: string[]
}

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
  /** 同じ題材の読み物があるか(reading/<slug>.md があるか) */
  reading: boolean
  /** 見出し語(terms の添字)。土台から説明することば、中に出てくることば、題材の順に分けてある */
  terms: [main: number[], inside: number[], topic: number[]]
  /** 先に見ると分かりやすいレッスン(lessons の添字) */
  before: number[]
  near: number[]
}

export interface Route { name: string; about: string; steps: number[] }
export interface MapData { places: Place[]; terms: Term[]; lessons: Lesson[]; routes: Route[] }

/** 重いので、探すときかレッスンを手に取ったときに、後から読み込む。lessons と同じ並び */
export interface Details { why: string; can: string }
