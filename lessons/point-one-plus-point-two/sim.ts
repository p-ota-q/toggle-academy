// 画面から切り離した計算。どれも本物の JavaScript の数で計算する(作った数字を見せない)。
// 目盛り(浮動小数点数で表せる数)と、それを分けていく様子は、BigInt の分数で正確に計算する

/* ---------- 注ぐ機械 ---------- */

/** 直し方。float は直す前、wide は表示の桁をふやす、tenth は 0.1 を 0.10 と書く、ml は mL の整数で数える */
export type Fix = 'float' | 'wide' | 'tenth' | 'ml'

export interface Program {
  lines: string[]
  /** 1行ごとの意味(行の「?」で開く) */
  explain: string[]
  /** 直し方を選んだときに、書きかわった行 */
  changed: number[]
}

export function program(fix: Fix): Program {
  if (fix === 'ml')
    return {
      lines: ['let ml = 0', 'while (ml !== 300) {', '  注ぐ(100)', '  ml = ml + 100', '}'],
      explain: [
        '注いだ量を mL で数える箱(変数)ml を作り、0 を入れます。0.3 L は 300 mL です。',
        'ml が 300 と違うあいだ、{ } の中をくり返します。',
        '機械に 100 mL(0.1 L)注がせます。',
        '注いだ分の 100 を ml に足します。整数どうしの足し算なので、ずれません。',
        'ここで2行目に戻り、もう一度比べます。',
      ],
      changed: [0, 1, 2, 3],
    }
  const n = fix === 'tenth' ? '0.10' : '0.1'
  return {
    lines: ['let amount = 0', 'while (amount !== 0.3) {', `  注ぐ(${n})`, `  amount = amount + ${n}`, '}'],
    explain: [
      '注いだ量(L)を入れる箱(変数)amount を作り、0 を入れます。',
      'amount が 0.3 と違うあいだ、{ } の中をくり返します。!== は「違うか」を比べる印です。',
      `機械に ${n} L 注がせます。`,
      `注いだ分の ${n} を amount に足します。`,
      'ここで2行目に戻り、もう一度比べます。',
    ],
    changed: fix === 'tenth' ? [2, 3] : [],
  }
}

/** 機械が動いた順のできごと */
export type Event =
  | { type: 'check'; differs: boolean }
  | { type: 'pour'; liters: number }
  | { type: 'add'; meter: string }
  | { type: 'off' }

/** 本当に止まらない機械もあるので、limit 回注いだら電源を切る */
export function runMachine(fix: Fix, limit = 5): { events: Event[]; stopped: boolean; poured: number } {
  const events: Event[] = []
  let poured = 0
  if (fix === 'ml') {
    let ml = 0
    while (true) {
      const differs = ml !== 300
      events.push({ type: 'check', differs })
      if (!differs) return { events, stopped: true, poured }
      if (poured >= limit) break
      poured += 1
      events.push({ type: 'pour', liters: poured * 0.1 })
      ml = ml + 100
      events.push({ type: 'add', meter: `${ml} mL` })
    }
  } else {
    // 0.10 と書いても、0.1 と書いても、JavaScript の中では同じ数になる
    const step = fix === 'tenth' ? Number('0.10') : 0.1
    let amount = 0
    while (true) {
      const differs = amount !== 0.3
      events.push({ type: 'check', differs })
      if (!differs) return { events, stopped: true, poured }
      if (poured >= limit) break
      poured += 1
      events.push({ type: 'pour', liters: poured * 0.1 })
      amount = amount + step
      events.push({ type: 'add', meter: `${fix === 'wide' ? String(amount) : amount.toFixed(1)} L` })
    }
  }
  events.push({ type: 'off' })
  return { events, stopped: false, poured }
}

/* ---------- 数の中身を、桁をふやして見る ---------- */

/** 小数 places 桁まで出す。toFixed は、中身の正確な値から桁を出す(ECMAScript の Number.prototype.toFixed) */
export const digits = (x: number, places: number) => x.toFixed(places)

/** 2つの文字が初めて違う場所。同じなら -1 */
export function firstDiff(a: string, b: string) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return i
  return -1
}

/** 数の中身(64ビットの浮動小数点数)の、正確な10進数。どの double も、10進数なら終わる */
export function exact(x: number): string {
  const view = new DataView(new ArrayBuffer(8))
  view.setFloat64(0, x)
  const bits = view.getBigUint64(0)
  const e = Number((bits >> 52n) & 0x7ffn)
  const mantissa = (bits & ((1n << 52n) - 1n)) | (e ? 1n << 52n : 0n)
  const power = (e || 1) - 1075
  if (power >= 0) return (mantissa << BigInt(power)).toString()
  return fraction(mantissa, 1n << BigInt(-power))
}

/** 分数 n/d(d は 2 と 5 だけでできた数)の、正確な10進数 */
export function fraction(n: bigint, d: bigint): string {
  const whole = n / d
  let rest = n % d
  let out = ''
  while (rest) {
    rest *= 10n
    out += String(rest / d)
    rest %= d
  }
  return out ? `${whole}.${out}` : String(whole)
}

/** 小数を places 桁で打ち切る(正確な値を、画面に収まる長さで見せる)。打ち切ったときは、最後に more を付ける */
export const cut = (s: string, places: number, more = '…') => {
  const [w, f = ''] = s.split('.')
  return f.length > places ? `${w}.${f.slice(0, places)}${more}` : s
}

/* ---------- 目盛りを分けていく ---------- */

/** 0 から 1 の目盛りを base 等分していき、target(num/den)がどこに来るかを見る */
export interface Target {
  base: 2 | 10
  num: bigint
  den: bigint
  label: string
}
export const ONE_THIRD: Target = { base: 10, num: 1n, den: 3n, label: '1/3' }
export const ONE_TENTH: Target = { base: 2, num: 1n, den: 10n, label: '0.1' }

export interface Window {
  /** 何回分けたか */
  k: number
  /** 窓の左はしは a / base^k、右はしは (a+1) / base^k */
  a: bigint
  /** 窓の中で、target がどこにあるか(0 が左はし、1 が右はし) */
  at: number
  /** target が、ちょうど目盛りの上に乗ったか */
  lands: boolean
  /** 分けて書いた数字(小数点の下)。2進数なら 0 か 1 */
  written: string
}

export function windowAt(t: Target, k: number): Window {
  const b = BigInt(t.base)
  const scaled = t.num * b ** BigInt(k)
  const a = scaled / t.den
  const rest = scaled % t.den
  let written = ''
  let n = t.num
  for (let i = 0; i < k; i++) {
    n *= b
    written += String(n / t.den)
    n %= t.den
  }
  return { k, a, at: Number((rest * 1_000_000n) / t.den) / 1_000_000, lands: rest === 0n, written }
}

/** 窓のはしの数を、10進数で書く */
export const edge = (t: Target, k: number, a: bigint) => fraction(a, BigInt(t.base) ** BigInt(k))

/** JavaScript の数(倍精度)は、最初の 1 から数えて 53 桁の 0 と 1 を持つ。10進数のほうは、電卓のように8桁で切る */
export function cutPlaces(t: Target) {
  if (t.base === 10) return 8
  const w = windowAt(t, 64)
  return w.written.indexOf('1') + 53
}

/** 決まった桁で切って、近いほうの目盛りに置いた数。ちょうど真ん中なら、末尾が偶数のほうへ(IEEE 754 の決まり) */
export function stored(t: Target) {
  const k = cutPlaces(t)
  const w = windowAt(t, k)
  const b = BigInt(t.base)
  const rest = t.num * b ** BigInt(k) - w.a * t.den
  const twice = rest * 2n
  const up = twice > t.den || (twice === t.den && w.a % 2n === 1n)
  const a = up ? w.a + 1n : w.a
  return { k, a, up, value: fraction(a, b ** BigInt(k)), written: windowAt({ ...t, num: a, den: b ** BigInt(k) }, k).written }
}

/** 2進数の数字を、4桁ずつ区切る */
export const nibbles = (s: string) => s.replace(/(.{4})(?=.)/g, '$1 ')

/* ---------- 0.3 のまわりの目盛り ---------- */

/** 0.3 ちょうどからのずれを、0.00000000000000001(1e-17)を 1 として数える */
export function offset(value: string) {
  const [w, f = ''] = value.split('.')
  const places = f.length
  const n = BigInt(w + f)
  const three = 3n * 10n ** BigInt(places - 1)
  const diff = (n - three) * 1000n
  return Number(diff / 10n ** BigInt(places - 17)) / 1000
}

/** 2つの正確な10進数の和 */
export function addExact(a: string, b: string) {
  const places = Math.max(a.split('.')[1]?.length ?? 0, b.split('.')[1]?.length ?? 0)
  const big = (s: string) => {
    const [w, f = ''] = s.split('.')
    return BigInt(w + f.padEnd(places, '0'))
  }
  return fraction(big(a) + big(b), 10n ** BigInt(places))
}

/* ---------- 何回も足す ---------- */

/** 0.1 を何回も足したときの、本当の JavaScript の答え。1億回は、画面で毎回計算すると重いので、テスト(sim.test.ts)で確かめた値を置く */
export const SUMS: { times: number; sum: number }[] = [
  { times: 10, sum: 0.9999999999999999 },
  { times: 1_000, sum: 99.9999999999986 },
  { times: 1_000_000, sum: 100000.00000133288 },
  { times: 100_000_000, sum: 9999999.98112945 },
]

/** 円を、銭(小数2桁)まで、3桁ごとのカンマで書く */
export const yen = (x: number) => {
  const [w, f] = x.toFixed(2).split('.')
  return `${w.replace(/\B(?=(\d{3})+$)/g, ',')}.${f}`
}

/** 回数を、万と億で書く */
export const times = (n: number) => (n >= 100_000_000 ? `${n / 100_000_000}億` : n >= 10_000 ? `${n / 10_000}万` : n.toLocaleString('ja-JP'))
