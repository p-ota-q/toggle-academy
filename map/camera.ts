// 地図を見るカメラ。x, y は画面の見える所のまん中に来る世界の位置、k は拡大率
export interface View { x: number; y: number; k: number }

/** 遠くへ飛ぶときは、いったん引いて、道のりが見えるように動く(van Wijk & Nuij の滑らかなズーム) */
export function flight(from: View, to: View, size: number) {
  const rho = 1.25
  const w0 = size / from.k
  const w1 = size / to.k
  const dx = to.x - from.x
  const dy = to.y - from.y
  const u1 = Math.hypot(dx, dy)
  let length: number
  let at: (s: number) => { u: number; w: number }
  if (u1 < 1e-3 * w0) {
    const sign = w1 < w0 ? -1 : 1
    length = Math.abs(Math.log(w1 / w0)) / rho
    at = (s) => ({ u: 0, w: w0 * Math.exp(sign * rho * s) })
  } else {
    const b = (i: number) => (w1 ** 2 - w0 ** 2 + (i ? -1 : 1) * rho ** 4 * u1 ** 2) / (2 * (i ? w1 : w0) * rho ** 2 * u1)
    const r0 = Math.log(Math.sqrt(b(0) ** 2 + 1) - b(0))
    const r1 = Math.log(Math.sqrt(b(1) ** 2 + 1) - b(1))
    length = (r1 - r0) / rho
    at = (s) => ({
      u: (w0 / rho ** 2) * (Math.cosh(r0) * Math.tanh(rho * s + r0) - Math.sinh(r0)),
      w: (w0 * Math.cosh(r0)) / Math.cosh(rho * s + r0),
    })
  }
  return {
    ms: Math.min(1500, Math.max(260, length * 420)),
    at(t: number): View {
      if (t >= 1) return to
      const { u, w } = at(t * length)
      const part = u1 ? u / u1 : 0
      return { x: from.x + dx * part, y: from.y + dy * part, k: size / w }
    },
  }
}
export const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
