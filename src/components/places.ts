import { TRACK } from '../config'
import { clamp } from '../game/math'
import { halfWidth, locateAnywhere, onTrackChange, samples, trackLength } from '../game/track'

/** The road lies this far above zero, so that it never flickers through the ground. Cars stand on it. */
export const ROAD_HEIGHT = 0.02

/** The guard rail stands this far from the middle of the road, just past where cars get put back. */
export const RAIL_AT = halfWidth + TRACK.resetDistance + 1.2

const around = (values: number[], margin: number): [number, number] => [Math.min(...values) - margin, Math.max(...values) + margin]
/** Where rocks, bushes and trees may stand: the circuit and some room around it. */
export const LAND: { x: [number, number]; z: [number, number] } = { x: [0, 0], z: [0, 0] }
onTrackChange(() => {
  LAND.x = around(samples.map((s) => s.x), 110)
  LAND.z = around(samples.map((s) => s.z), 110)
})

/** The grandstand on the start straight: where along the road, and how far from the middle. */
export const GRANDSTAND = { from: 14, to: 78, offset: RAIL_AT + 3, depth: 12 }

/** The starter's stand on the other side of the road, just before the start line. */
export const STARTER = { at: -4, offset: -(RAIL_AT + 1.2) }

/** Keeps trees and bushes out of the seats and away from the starter. */
export function nearGrandstand(x: number, z: number) {
  const { s, offset } = locateAnywhere(x, z)
  const { from, to, offset: near, depth } = GRANDSTAND
  const seats = s > from - 5 && s < to + 5 && offset > near - 3 && offset < near + depth + 5
  const beforeLine = s > trackLength / 2 ? s - trackLength : s
  return seats || (Math.abs(beforeLine - STARTER.at) < 10 && offset < 0 && offset > STARTER.offset - 8)
}

/** Flat around the road, rolling further out, with hills on the horizon. */
export function landHeight(x: number, z: number, roadDistance: number) {
  const rise = clamp((roadDistance - 34) / 60, 0, 1)
  const far = clamp((roadDistance - 110) / 200, 0, 1)
  const waves = 0.55 + 0.3 * Math.sin(x * 0.021 + 1) * Math.cos(z * 0.017) + 0.15 * Math.sin(x * 0.05 + z * 0.043)
  return rise * rise * waves * (4 + 58 * far * far * (3 - 2 * far))
}
