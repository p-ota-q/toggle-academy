// 絵の裏にある決まり。画面はこの計算の結果を見せるだけにして、うそをつかないようにする

export const PRICE = 250
export const COUNT = 4
/** 書きかえた人が、合計の代わりに入れる数 */
export const TAMPERED_TOTAL = 1

export type Place = 'phone' | 'server'

/** 端末からサーバーへ届く注文の中身。合計は、送る側が勝手に書き足すこともできる */
export interface Request {
  count: number
  total?: number
}

/** 端末で動く「合計を出す」が出す数。書きかえられていれば、書きかえた数 */
export const phoneTotal = (tampered: boolean, count = COUNT) => (tampered ? TAMPERED_TOTAL : PRICE * count)

/** 端末が送る注文。合計を出すコードが端末にあれば、その答えを付けて送る。
 *  サーバーへ移したあとでも、書きかえる人は合計を書き足して送れる */
export function request(totalAt: Place, tampered: boolean): Request {
  if (totalAt === 'phone') return { count: COUNT, total: phoneTotal(tampered) }
  return tampered ? { count: COUNT, total: TAMPERED_TOTAL } : { count: COUNT }
}

/** お店のサーバーが記録する合計。
 *  合計を出すコードが端末にあると、サーバーは届いた数を信じるしかない。
 *  サーバーにあれば、届いた合計は使わず、自分の値段の表で計算する */
export function recordedTotal(totalAt: Place, req: Request): number {
  if (totalAt === 'phone') return req.total ?? Number.NaN
  return PRICE * req.count
}

export const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`

/** 最後の問いの、4つのコード。harmful は「端末に届くと、お店が困る」 */
export interface Feature {
  id: 'color' | 'point' | 'sort' | 'key'
  title: string
  code: string
  /** 書きかえた人が変えたあとのコード。API キーは書きかえなくても、読まれるだけで困る */
  tampered?: string
  explain: string
  harmful: boolean
}

export const features: Feature[] = [
  {
    id: 'color',
    title: 'ボタンの色',
    code: "paint(btn, 'orange')",
    tampered: "paint(btn, 'pink')",
    explain: '注文ボタンをオレンジ色にぬります。',
    harmful: false,
  },
  {
    id: 'point',
    title: 'ポイントを決める',
    code: 'point = total * 0.01',
    tampered: 'point = total * 100',
    explain: '合計(total)の 1% をポイントとして付けます。* はかけ算です。',
    harmful: true,
  },
  {
    id: 'sort',
    title: '並べる順',
    code: 'breads.sort(byNew)',
    tampered: 'breads.sort(byPrice)',
    explain: 'パン(breads)を新しい順に並べかえます。',
    harmful: false,
  },
  {
    id: 'key',
    title: '支払い会社の API キー',
    code: "payKey = 'xxxx-xxxx'",
    explain: '支払い会社に「このお店です」と名乗るための秘密の文字列です。持っている人はだれでも、このお店として支払い会社を使えます。',
    harmful: true,
  },
]

/** 困るものが全部、サーバーへ移ったか */
export const solved = (moved: Set<string>) => features.every((f) => !f.harmful || moved.has(f.id))
