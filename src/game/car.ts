import { CAR, NITRO } from '../config'
import { clamp, damp, lerp, moveTowards } from './math'

/** What a driver, you or a rival, asks of the car. */
export interface Controls {
  /** 1 = full throttle, -1 = brake, then reverse. */
  throttle: number
  /** 1 = full left, -1 = full right. */
  steer: number
  handbrake: boolean
  /** Burn the nitro. */
  nitro: boolean
}

export interface CarState {
  x: number
  z: number
  heading: number
  vx: number
  vz: number
  /** Front wheel angle. Positive is left. */
  steer: number
  /** How far the wheels have rolled, in metres. */
  rolled: number
  /** Speed along the car (negative in reverse) and across it (positive is a slide to the right). */
  forwardSpeed: number
  sideSpeed: number
  /** How far the body leans in corners and dips under braking, for the 3D model only. */
  roll: number
  pitch: number
  /** How full the nitro tank is, 0 to 1, and how strongly it burns right now. */
  nitro: number
  boost: number
  boosting: boolean
}

export const WHEEL_BASE = 2.7
export const WHEEL_RADIUS = 0.34
/** The share of its speed a sliding car scrubs off. Real tyres: 1. Less keeps drifts fun. */
const SLIDE_COST = 0.5

export const createCar = (x: number, z: number, heading: number): CarState => ({
  x, z, heading,
  vx: 0, vz: 0, steer: 0, rolled: 0, forwardSpeed: 0, sideSpeed: 0, roll: 0, pitch: 0,
  nitro: 0, boost: 0, boosting: false,
})

/**
 * The furthest the front wheels turn at this speed. Fast cars need little: beyond this angle the tyres
 * can't pull the car round any harder. Keys and touch buttons are all or nothing, so without this limit
 * a tap at speed asked for seven times too much, and the car snapped into the turn.
 */
export function mostSteer(speed: number, cornerGrip: number) {
  const lock = CAR.steerAngle * (1 - 0.72 * clamp(speed / CAR.topSpeed, 0, 1))
  return Math.min(lock, Math.atan((cornerGrip * WHEEL_BASE) / Math.max(speed, 1) ** 2))
}

/**
 * Moves one car forward by dt seconds. This is an arcade model, not a simulation:
 *  1. split the velocity into a part along the car and a part across it,
 *  2. engine and brakes change the first, the tyres kill the second,
 *  3. the front wheels turn the car, but never harder than the tyres can grip.
 */
export function stepCar(car: CarState, input: Controls, onGrass: boolean, dt: number, weatherGrip = 1) {
  const cos = Math.cos(car.heading)
  const sin = Math.sin(car.heading)
  let forward = car.vx * cos - car.vz * sin
  let side = car.vx * sin + car.vz * cos
  const before = forward
  const braking = CAR.braking * weatherGrip

  // 1. engine and brakes
  burnNitro(car, input, forward, onGrass, dt)
  const topSpeed = onGrass ? CAR.topSpeed * CAR.grassSpeed : lerp(CAR.topSpeed, NITRO.topSpeed, car.boost)
  if (input.throttle > 0) {
    const pull = forward < 0 ? braking : CAR.acceleration * Math.max(0, 1 - (forward / topSpeed) ** 2)
    forward += input.throttle * pull * dt
  } else if (input.throttle < 0) {
    if (forward > 0.2) forward = Math.max(0, forward + input.throttle * braking * dt)
    else forward = Math.max(-CAR.reverseSpeed, forward + input.throttle * CAR.acceleration * 0.5 * dt)
  } else {
    forward = moveTowards(forward, 0, CAR.coasting * dt)
  }
  if (car.boosting) forward += NITRO.push * Math.max(0, 1 - (forward / topSpeed) ** 4) * dt
  if (input.handbrake) forward = moveTowards(forward, 0, CAR.handbrakeBraking * dt)
  if (forward > topSpeed) forward = damp(forward, topSpeed, onGrass ? CAR.grassDrag : 0.8, dt)

  // 2. steering: the wheels turn less the faster you go, and they get there gently
  const surface = (onGrass ? CAR.grassGrip : 1) * weatherGrip
  const cornerGrip = (input.handbrake ? CAR.handbrakeCornerGrip : CAR.cornerGrip) * surface
  const slideGrip = (input.handbrake ? CAR.handbrakeSlideGrip : CAR.slideGrip) * surface
  const wheelAngle = input.steer * mostSteer(Math.abs(forward), cornerGrip)
  const turningIn = Math.abs(wheelAngle) > Math.abs(car.steer) && wheelAngle * car.steer >= 0
  car.steer = damp(car.steer, wheelAngle, turningIn ? CAR.steerIn : CAR.steerOut, dt)
  const mostTurn = cornerGrip / Math.max(Math.abs(forward), 1)
  const turn = clamp((forward * Math.tan(car.steer)) / WHEEL_BASE, -mostTurn, mostTurn)
  car.heading += turn * dt

  // 3. the velocity keeps its old direction while the car turns under it, and the tyres pull it round
  const turned = turn * dt
  const slide = side * Math.cos(turned) + forward * Math.sin(turned)
  forward -= side * Math.sin(turned) * SLIDE_COST
  side = slide * Math.exp(-slideGrip * dt)

  const c = Math.cos(car.heading)
  const s = Math.sin(car.heading)
  car.vx = forward * c + side * s
  car.vz = -forward * s + side * c
  car.x += car.vx * dt
  car.z += car.vz * dt

  car.forwardSpeed = forward
  car.sideSpeed = side
  car.rolled += forward * dt
  car.roll = damp(car.roll, clamp(turn * forward * 0.0026, -0.08, 0.08), 7, dt)
  car.pitch = damp(car.pitch, clamp(((forward - before) / dt) * 0.0014, -0.05, 0.03), 7, dt)
}

/** Fills the tank on the road, empties it while it burns, and lets it leak on the grass. */
function burnNitro(car: CarState, input: Controls, forward: number, onGrass: boolean, dt: number) {
  const enough = car.nitro > (car.boosting ? 0 : NITRO.restart)
  car.boosting = input.nitro && input.throttle > 0 && enough && !onGrass
  if (car.boosting) car.nitro -= dt / NITRO.burnTime
  else if (onGrass) car.nitro -= NITRO.leak * dt
  else if (forward > NITRO.fillSpeed) car.nitro += dt / NITRO.fillTime
  car.nitro = clamp(car.nitro, 0, 1)
  car.boost = damp(car.boost, Number(car.boosting), car.boosting ? 7 : 2.5, dt)
}

/** Each car is two circles, one at each end, so cars can rub sides without snagging. */
const CIRCLE_AT = 1.15
const CIRCLE_RADIUS = 1.02

/** Pushes two touching cars apart and swaps some of their speed. Returns how hard they hit, in metres per second. */
export function collide(a: CarState, b: CarState) {
  let impact = 0
  if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 25) return impact
  for (const endA of [CIRCLE_AT, -CIRCLE_AT]) {
    for (const endB of [CIRCLE_AT, -CIRCLE_AT]) {
      const dx = b.x + Math.cos(b.heading) * endB - (a.x + Math.cos(a.heading) * endA)
      const dz = b.z - Math.sin(b.heading) * endB - (a.z - Math.sin(a.heading) * endA)
      const distance = Math.hypot(dx, dz) || 0.001
      const overlap = CIRCLE_RADIUS * 2 - distance
      if (overlap <= 0) continue
      const nx = dx / distance
      const nz = dz / distance
      a.x -= (nx * overlap) / 2
      a.z -= (nz * overlap) / 2
      b.x += (nx * overlap) / 2
      b.z += (nz * overlap) / 2
      const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz
      if (closing <= 0) continue
      impact = Math.max(impact, closing)
      const push = closing * 0.6
      a.vx -= nx * push
      a.vz -= nz * push
      b.vx += nx * push
      b.vz += nz * push
    }
  }
  return impact
}
