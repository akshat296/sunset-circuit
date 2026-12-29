import { LEVELS, TRACK, type Level } from '../config'

/**
 * The circuit as a ring of evenly spaced samples. Everything that needs to know about the road
 * (the 3D mesh, the lap counter, the rivals, the mini-map) reads these arrays.
 *
 * "s" is the distance along the centre line from the start line, "offset" the distance to the
 * right of it, in the driving direction.
 *
 * They change when another level is picked, so read them when you need them instead of keeping a copy.
 */
const SPACING = 2 // metres, roughly

export interface TrackSample {
  x: number
  z: number
  /** Unit vector along the road. */
  tx: number
  tz: number
  /** 1 / radius of the bend. Positive bends right. */
  curvature: number
}

/** The centre line as many points close together: straights, with an arc of a circle at every corner. */
export function outline({ corners, startBefore }: Level) {
  const points: [number, number][] = []
  const direction = (from: number[], to: number[]) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    return [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
  }
  corners.forEach((corner, i) => {
    const [x, z, radius] = corner
    const [inX, inZ] = direction(corners.at(i - 1)!, corner)
    const [outX, outZ] = direction(corner, corners[(i + 1) % corners.length])
    const cross = inX * outZ - inZ * outX
    const angle = Math.atan2(cross, inX * outX + inZ * outZ)
    const cut = radius * Math.tan(Math.abs(angle) / 2) // where the arc starts, before the corner point
    if (i === 0) points.push([x - inX * startBefore, z - inZ * startBefore])
    const side = Math.sign(cross)
    const middle = [x - inX * cut - inZ * radius * side, z - inZ * cut + inX * radius * side]
    const steps = Math.ceil(Math.abs(angle) / 0.04)
    for (let k = 0; k <= steps; k++) {
      const a = (angle * k) / steps
      const [px, pz] = [inZ * radius * side, -inX * radius * side]
      points.push([
        middle[0] + px * Math.cos(a) - pz * Math.sin(a),
        middle[1] + px * Math.sin(a) + pz * Math.cos(a),
      ])
    }
  })
  return points
}

/** Points along a closed line, all the same distance apart. */
function spaceOut(points: [number, number][], count?: number) {
  const lengths = points.map((p, i) => {
    const next = points[(i + 1) % points.length]
    return Math.hypot(next[0] - p[0], next[1] - p[1])
  })
  const total = lengths.reduce((sum, l) => sum + l, 0)
  const n = count ?? Math.round(total / SPACING)
  const spaced: [number, number][] = []
  let [piece, passed] = [0, 0]
  for (let i = 0; i < n; i++) {
    const s = (i / n) * total
    while (passed + lengths[piece] < s) passed += lengths[piece++]
    const [a, b] = [points[piece], points[(piece + 1) % points.length]]
    const k = (s - passed) / lengths[piece]
    spaced.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k])
  }
  return { spaced, total }
}

const wrapAt = <T>(list: T[], i: number) => list[((i % list.length) + list.length) % list.length]

export let trackLength = 0
export let sampleCount = 0
export let sampleSpacing = 0
export let samples: TrackSample[] = []
export const halfWidth = TRACK.width / 2

export const wrapIndex = (i: number) => ((i % sampleCount) + sampleCount) % sampleCount

const followers: (() => void)[] = []
/** Runs work now, and again whenever the track changes. In the order in which it was asked for. */
export function onTrackChange(work: () => void) {
  followers.push(work)
  work()
}

/** Lays out the road of a level, and everything that is worked out from it. */
export function setTrack(level: Level) {
  // Averaging neighbours eases the road into each bend. A straight stays exactly straight.
  let line = spaceOut(outline(level)).spaced
  for (let round = 0; round < 24; round++) {
    line = line.map(([x, z], i) => {
      const [a, b] = [wrapAt(line, i - 1), wrapAt(line, i + 1)]
      return [(a[0] + b[0] + 2 * x) / 4, (a[1] + b[1] + 2 * z) / 4]
    })
  }
  const { spaced, total } = spaceOut(line, line.length)
  trackLength = total
  sampleCount = spaced.length
  sampleSpacing = total / sampleCount
  samples = spaced.map(([x, z], i) => {
    const [a, b] = [wrapAt(spaced, i - 1), wrapAt(spaced, i + 1)]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    return { x, z, tx: (b[0] - a[0]) / length, tz: (b[1] - a[1]) / length, curvature: 0 }
  })
  samples.forEach((s, i) => {
    const a = samples[wrapIndex(i - 2)]
    const b = samples[wrapIndex(i + 2)]
    s.curvature = Math.asin(a.tx * b.tz - a.tz * b.tx) / (4 * sampleSpacing)
  })
  for (const work of followers) work()
}
setTrack(LEVELS[0])

/** The point at distance s, moved sideways by offset. */
export function pointAt(s: number, offset = 0) {
  const f = s / sampleSpacing
  const i = Math.floor(f)
  const k = f - i
  const a = samples[wrapIndex(i)]
  const b = samples[wrapIndex(i + 1)]
  const tx = a.tx + (b.tx - a.tx) * k
  const tz = a.tz + (b.tz - a.tz) * k
  return {
    x: a.x + (b.x - a.x) * k - tz * offset,
    z: a.z + (b.z - a.z) * k + tx * offset,
    heading: headingOf(tx, tz),
  }
}

/** The turn around the vertical axis that points a car, whose front is +x, along (x, z). */
export const headingOf = (x: number, z: number) => Math.atan2(-z, x)

/**
 * Where a position is on the road. The search only looks near the last known place, so driving
 * across the grass can't jump to another part of the circuit and win a shortcut.
 */
export function locate(x: number, z: number, near: number) {
  let best = near
  let bestDistance = Infinity
  for (let d = -12; d <= 12; d++) {
    const i = wrapIndex(near + d)
    const distance = (samples[i].x - x) ** 2 + (samples[i].z - z) ** 2
    if (distance < bestDistance) [best, bestDistance] = [i, distance]
  }
  const p = samples[best]
  const along = (x - p.x) * p.tx + (z - p.z) * p.tz
  const offset = (z - p.z) * p.tx - (x - p.x) * p.tz
  return { index: best, s: best * sampleSpacing + along, offset }
}

/** The same for a position that could be anywhere. Slower: for placing scenery. */
export function locateAnywhere(x: number, z: number) {
  let best = 0
  let bestDistance = Infinity
  samples.forEach((p, i) => {
    const distance = (p.x - x) ** 2 + (p.z - z) ** 2
    if (distance < bestDistance) [best, bestDistance] = [i, distance]
  })
  return locate(x, z, best)
}

/** The distance from any position to the nearest bit of road. Slower: for placing scenery. */
export function distanceToRoad(x: number, z: number) {
  let best = Infinity
  for (const p of samples) best = Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2)
  return Math.sqrt(best) - halfWidth
}
