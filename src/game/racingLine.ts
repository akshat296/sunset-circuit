import { CAR, NITRO } from '../config'
import { clamp } from './math'
import { halfWidth, onTrackChange, sampleCount, sampleSpacing, samples, wrapIndex } from './track'

/**
 * The path the rivals drive: wide into a corner, tight in the middle, wide out again.
 * It starts as the centre line and is pulled tight like a rubber band, over and over,
 * without leaving the road. For each sample it gives the sideways offset and the
 * fastest speed that still makes the next corners. On a straight that is more than a car does without nitro.
 */
const EDGE = 2.2 // stay this far from the edge of the road

const position = (i: number) => {
  const s = samples[wrapIndex(i)]
  const o = lineOffset[wrapIndex(i)]
  return { x: s.x - s.tz * o, z: s.z + s.tx * o }
}

export let lineOffset: number[] = []
export let lineSpeed: number[] = []

onTrackChange(() => {
  lineOffset = new Array(sampleCount).fill(0)
  for (const reach of [12, 6, 3, 1]) {
    for (let round = 0; round < 120; round++) {
      for (let i = 0; i < sampleCount; i++) {
        const a = position(i - reach)
        const b = position(i + reach)
        const s = samples[i]
        const pull = -((a.x + b.x) / 2 - s.x) * s.tz + ((a.z + b.z) / 2 - s.z) * s.tx
        lineOffset[i] = clamp(pull, -(halfWidth - EDGE), halfWidth - EDGE)
      }
    }
  }

  lineSpeed = samples.map((_, i) => {
    const a = position(i - 3)
    const b = position(i)
    const c = position(i + 3)
    const bend = Math.abs(
      Math.atan2((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z)),
    )
    const radius = Math.hypot(c.x - a.x, c.z - a.z) / 2 / Math.max(bend, 1e-4)
    return Math.min(NITRO.topSpeed, Math.sqrt(CAR.cornerGrip * radius))
  })
  // Work backwards round the lap, twice, so every braking zone starts early enough.
  for (let i = sampleCount * 2; i >= 0; i--) {
    const next = lineSpeed[wrapIndex(i + 1)]
    const here = wrapIndex(i)
    lineSpeed[here] = Math.min(lineSpeed[here], Math.sqrt(next ** 2 + 2 * CAR.braking * 0.55 * sampleSpacing))
  }
})
