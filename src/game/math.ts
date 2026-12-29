export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** Goes from a towards b at a rate that doesn't depend on the frame rate. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(b, a, Math.exp(-rate * dt))

export const moveTowards = (a: number, b: number, step: number) =>
  Math.abs(b - a) <= step ? b : a + Math.sign(b - a) * step

/** The shortest signed turn from angle a to angle b. */
export const angleBetween = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

/** The same "random" numbers on every run, so the scenery never moves. */
export function seededRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function formatTime(seconds: number) {
  const ms = Math.floor(seconds * 1000)
  const minutes = Math.floor(ms / 60000)
  const rest = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')
  return `${minutes}:${rest}.${String(ms % 1000).padStart(3, '0')}`
}
