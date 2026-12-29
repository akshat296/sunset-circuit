import { CAR, NITRO } from '../config'
import { mostSteer, WHEEL_BASE, type Controls } from './car'
import { angleBetween, clamp, damp } from './math'
import type { Entrant } from './race'
import { lineOffset, lineSpeed } from './racingLine'
import { halfWidth, headingOf, pointAt, sampleSpacing, trackLength, wrapIndex } from './track'
import { weather } from './weather'

/**
 * Decides what a computer driver does: look at a point further up the racing line, steer for it,
 * and match the speed the line allows. pace scales that speed.
 */
export function driveRival(me: Entrant, everyone: Entrant[], pace: number, dt: number): Controls {
  const { car } = me
  const speed = Math.max(car.forwardSpeed, 0)

  // Pull out to pass the car in front, on whichever side has more room.
  let wish = 0
  for (const other of everyone) {
    if (other === me) continue
    let gap = other.s - me.s
    if (gap < -trackLength / 2) gap += trackLength
    if (gap < 1 || gap > 6 + speed * 0.45) continue
    if (Math.abs(other.offset - me.offset) > 2.6 || other.car.forwardSpeed > speed + 1) continue
    wish = other.offset > 0 ? -4.5 : 4.5
  }
  me.passing = damp(me.passing, wish, wish ? 2.2 : 0.9, dt)

  const reach = 6 + speed * 0.36
  const ahead = wrapIndex(Math.round((me.s + reach) / sampleSpacing))
  const room = halfWidth - 1.8
  const target = pointAt(me.s + reach, clamp(lineOffset[ahead] + me.passing, -room, room))

  const dx = target.x - car.x
  const dz = target.z - car.z
  const angle = angleBetween(car.heading, headingOf(dx, dz))
  const wheel = Math.atan((2 * WHEEL_BASE * Math.sin(angle)) / Math.hypot(dx, dz))
  const fullLock = mostSteer(speed, CAR.cornerGrip * weather.grip * (me.onGrass ? CAR.grassGrip : 1))

  // Nitro is for the straights: when the tank is well filled, and until the next corner is close.
  const straight = [40, 100, 160].every((d) => lineSpeed[wrapIndex(Math.round((me.s + d) / sampleSpacing))] > CAR.topSpeed)
  const nitro = pace > 0.6 && straight && (car.boosting || car.nitro > 0.75)
  const fastest = Math.min(lineSpeed[wrapIndex(Math.round((me.s + speed * 0.12) / sampleSpacing))], nitro ? NITRO.topSpeed : CAR.topSpeed)
  const wanted = fastest * pace
  return {
    steer: clamp((wheel * 1.15) / fullLock, -1, 1),
    throttle: speed > wanted + 1.5 ? -clamp((speed - wanted) / 6, 0.2, 1) : clamp((wanted - speed) / 2, 0, 1),
    handbrake: false,
    nitro,
  }
}
