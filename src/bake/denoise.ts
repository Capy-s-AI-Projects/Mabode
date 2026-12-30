/**
 * Turns a chart's running totals into light to show: averages, then smooths what is still grainy.
 * Straight light (from the sky and lamps) is nearly clean and keeps its shadow edges; bounced light
 * changes slowly over a surface, so it is smoothed over a wider area until enough rays are in.
 */

/** Smooths three numbers per texel with a small bell curve, along rows and then columns. */
function blur(a: Float32Array, w: number, h: number, radius: number) {
  const r = Math.ceil(radius * 2)
  if (r < 1) return
  const k = Array.from({ length: r + 1 }, (_, i) => Math.exp(-(i * i) / (2 * radius * radius)))
  const row = new Float32Array(Math.max(w, h) * 3)
  const pass = (n: number, m: number, step: number, line: number) => {
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < n; i++) {
        let s0 = 0, s1 = 0, s2 = 0, sum = 0 // prettier-ignore
        for (let d = -r; d <= r; d++) {
          const q = i + d
          if (q < 0 || q >= n) continue
          const g = k[d < 0 ? -d : d]!
          const o = (j * line + q * step) * 3
          s0 += a[o]! * g
          s1 += a[o + 1]! * g
          s2 += a[o + 2]! * g
          sum += g
        }
        row[i * 3] = s0 / sum
        row[i * 3 + 1] = s1 / sum
        row[i * 3 + 2] = s2 / sum
      }
      for (let i = 0; i < n; i++) {
        const o = (j * line + i * step) * 3
        a[o] = row[i * 3]!
        a[o + 1] = row[i * 3 + 1]!
        a[o + 2] = row[i * 3 + 2]!
      }
    }
  }
  pass(w, h, 1, w)
  pass(h, w, w, 1)
}

/** `sum` has six numbers per texel (straight light, then bounced) added up over `passes` passes of `rays` rays. */
export function finish(sum: Float32Array, w: number, h: number, passes: number, rays: number): Float32Array {
  const n = w * h
  const straight = new Float32Array(n * 3)
  const bounced = new Float32Array(n * 3)
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) {
      straight[i * 3 + c] = sum[i * 6 + c]! / passes
      bounced[i * 3 + c] = sum[i * 6 + 3 + c]! / passes
    }
  blur(straight, w, h, passes < 2 ? 1.2 : passes < 4 ? 0.8 : 0.55)
  // The grain halves with four times the rays.
  blur(bounced, w, h, Math.max(0.8, Math.min(4, 22 / Math.sqrt(passes * rays))))
  for (let i = 0; i < n * 3; i++) straight[i]! += bounced[i]!
  return straight
}
