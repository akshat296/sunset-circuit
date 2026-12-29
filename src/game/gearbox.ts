import { CAR } from '../config'
import { clamp, damp } from './math'

/** Metres per second at which each gear is out of breath. The last one only gets there with nitro. */
const GEARS = [13, 23, 34, 45, CAR.topSpeed * 1.03, 80]
const IDLE = 950
const REDLINE = 8000
const SHIFT_TIME = 0.13

/**
 * The car itself has no gears: in car.ts it simply speeds up. This works out which gear it would be in
 * and how fast the engine would turn, so that it sounds like one that does.
 */
export function gearbox() {
  let gear = 0
  let shifting = 0
  const box = {
    /** Turns a minute. */
    rpm: IDLE,
    /** How hard the engine works, 0 to 1. Short dips are gear changes. */
    pull: 0,
    get gear() {
      return gear + 1
    },
    update(speed: number, gas: number, standing: boolean, dt: number) {
      shifting = Math.max(0, shifting - dt)
      if (standing) {
        gear = 0
        // Waiting for the start: the clutch is in and the engine revs freely.
        box.rpm = damp(box.rpm, gas > 0 ? 5200 + 500 * Math.sin(box.rpm) : IDLE, gas > 0 ? 5 : 3, dt)
        box.pull = damp(box.pull, gas * 0.8, 10, dt)
        return
      }
      if (speed > GEARS[gear] * 0.97 && gear < GEARS.length - 1) {
        gear++
        shifting = SHIFT_TIME
      } else if (gear > 0 && speed < GEARS[gear - 1] * 0.76) {
        gear--
        shifting = SHIFT_TIME
      }
      // In first gear the clutch slips, so the engine never drops to idle while you pull away.
      const slip = gear === 0 ? gas * 2300 * (1 - speed / GEARS[0]) : 0
      const wanted = clamp(IDLE + (REDLINE - IDLE) * (speed / GEARS[gear]) + slip, IDLE, REDLINE * 1.02)
      box.rpm = damp(box.rpm, wanted, 16, dt)
      box.pull = damp(box.pull, shifting > 0 ? 0.05 : gas, 22, dt)
    },
  }
  return box
}
export type Gearbox = ReturnType<typeof gearbox>
