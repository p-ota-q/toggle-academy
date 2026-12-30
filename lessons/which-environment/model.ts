// 開発環境と本番環境で、同じコードが何につながり、配ったときに何が起きるか。画面とは切り離して、テストできるようにする。

/** 環境。dev は開発環境(作る人が試す一式)、prod は本番環境(お客さんが使っている一式) */
export type Env = 'dev' | 'prod'

/** 設定ファイルの3行。コードは同じで、この値だけが環境ごとに違う */
export interface Config {
  /** 画面の上に出す、環境の名前 */
  label: Env
  /** クーポンを書きこむ DB */
  db: Env
  /** メールの送り方。dev は開発用の受信箱にためるだけ、prod はお客さんに送る */
  mail: Env
}
export type Key = keyof Config
export const KEYS: Key[] = ['label', 'db', 'mail']

export const DEV: Config = { label: 'dev', db: 'dev', mail: 'dev' }
export const PROD: Config = { label: 'prod', db: 'prod', mail: 'prod' }
/** 開発用の DB が止まったので、本番の設定ファイルから、つなぎ先の2行(DB とメール)だけを写した。画面の表示の行は写していない */
export const COPIED: Config = { ...DEV, db: PROD.db, mail: PROD.mail }

export const KEY_NAME: Record<Key, string> = { label: '画面の表示', db: 'つなぐDB', mail: 'メール' }
export const VALUE: Record<Key, Record<Env, string>> = {
  label: { dev: '開発環境', prod: '本番環境' },
  db: { dev: '開発用のDB', prod: '本番のDB' },
  mail: { dev: '受信箱にためる', prod: 'お客さんに送る' },
}

/** DB にいるお客さんの人数。開発用の DB には試しのお客さんだけ、本番の DB には本物のお客さん(作りものの人数) */
export const PEOPLE: Record<Env, number> = { dev: 3, prod: 1204 }

/** 写し間違いに備えて足す仕組み。loud は画面の表示を目立たせる、separate は本番には本番のサーバーからしかつなげない、backup は本番の DB を毎晩写しておく */
export type Guard = 'none' | 'loud' | 'separate' | 'backup'

export type Screen = 'sent' | 'dbDown' | 'refused'
export interface Outcome {
  /** 画面の上に出る環境の名前 */
  banner: Env
  /** 「配る」を押したあと、作る人の画面に出ること */
  screen: Screen
  /** クーポンを書きこんだ DB。書けなかったら null */
  wrote: Env | null
  /** メールが届いた先と通数。送れなかったら null */
  mailed: { to: Env; count: number } | null
  /** 本番への接続を、本番の側で断った */
  refused: boolean
  /** 書きこんだあと、DB を前の晩の写しに戻した */
  restored: boolean
}

/** 「クーポンを配る」を押したときに起きること。コードはどの環境でも同じで、つなぎ先は設定ファイルだけで決まる。
 *  server は、このアプリが動いているサーバー。devDbDown は、開発用の DB が止まっているか */
export function deliver(config: Config, options: { server: Env; devDbDown?: boolean; guard?: Guard }): Outcome {
  const { server, devDbDown = false, guard = 'none' } = options
  const nothing = { wrote: null, mailed: null, restored: false }
  // 本番には本番のサーバーからしかつなげないなら、ほかのサーバーから本番の DB を読もうとした時点で断られる。
  // コードは、まずお客さんの一覧を DB から読むので、メールまでは進まない
  if (guard === 'separate' && server !== 'prod' && config.db === 'prod')
    return { banner: config.label, screen: 'refused', refused: true, ...nothing }
  if (config.db === 'dev' && devDbDown) return { banner: config.label, screen: 'dbDown', refused: false, ...nothing }
  // メールの送り先だけを本番にしても、本番のサーバーの外からは断る
  if (guard === 'separate' && server !== 'prod' && config.mail === 'prod')
    return { banner: config.label, screen: 'refused', refused: true, ...nothing }
  // 読んだ DB のお客さん全員にクーポンを書き、メールを送る
  const count = PEOPLE[config.db]
  return {
    banner: config.label,
    screen: 'sent',
    wrote: config.db,
    mailed: { to: config.mail, count },
    refused: false,
    restored: guard === 'backup',
  }
}

/** 作る人の画面に出る文 */
export const SCREEN_TEXT: Record<Screen, string> = {
  sent: '配りました',
  dbDown: 'DBにつなげません',
  refused: '本番のDBにつなげません',
}

/** 届いた通数を数えて見せるときの、途中の数。最後は届いた通数そのもの */
export function countSteps(total: number, steps: number): number[] {
  if (total <= steps) return Array.from({ length: total }, (_, i) => i + 1)
  return Array.from({ length: steps }, (_, i) => (i === steps - 1 ? total : Math.round((total * (i + 1)) / steps)))
}

/** 1,204 のように3けたごとに区切る */
export const digits = (n: number) => n.toLocaleString('en-US')
