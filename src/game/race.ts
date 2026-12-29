import { CAR, MODES, PLAYER, RACE, RIVALS, TRACK } from '../config'
import { collide, createCar, stepCar, type CarState, type Controls } from './car'
import { clamp, lerp } from './math'
import { driveRival } from './rivalDriver'
import { weather } from './weather'
import { halfWidth, locate, pointAt, sampleCount, sampleSpacing, samples, trackLength } from './track'

export type Phase = 'menu' | 'countdown' | 'racing' | 'finished'

/** One car in the race, with everything the rules need to know about it. */
export interface Entrant {
  name: string
  color: string
  isPlayer: boolean
  skill: number
  car: CarState
  /** Place on the road: nearest track sample, distance from the start line, distance from the middle. */
  index: number
  s: number
  offset: number
  /** Distance driven the right way round since the start line. It decides laps and positions. */
  progress: number
  lapsDone: number
  lapStartedAt: number
  bestLap: number | null
  finishTime: number | null
  onGrass: boolean
  stuckFor: number
  wrongWayFor: number
  /** Rivals only: how far they have pulled out to pass someone. */
  passing: number
}

/**
 * The race itself, as plain mutable data. It lives outside React because it changes on every frame:
 * the 3D components read it in useFrame, and the store in store.ts copies what the screen text needs.
 */
export const race = {
  phase: 'menu' as Phase,
  mode: MODES.easy,
  countdown: RACE.countdown,
  time: 0,
  entrants: [] as Entrant[],
  player: null as unknown as Entrant,
  /** Counts how often your car was put back on the road, so the screen can say so. */
  playerResets: 0,
  /** Bumps between cars since the last frame was drawn, for the sparks. */
  bumps: [] as { x: number; z: number; impact: number }[],
}

export function setUpGrid() {
  const others = RIVALS.drivers.slice(0, RACE.rivals)
  const playerPlace = clamp(RACE.startPosition, 1, others.length + 1) - 1
  const drivers = others.map((d, i) => ({
    ...d,
    isPlayer: false,
    skill: lerp(race.mode.bestRival, race.mode.worstRival, others.length > 1 ? i / (others.length - 1) : 0),
  }))
  drivers.splice(playerPlace, 0, { ...PLAYER, isPlayer: true, skill: 0.9 })

  race.entrants = drivers.map((driver, place) => {
    const progress = -(7 + place * 7.5)
    const offset = place % 2 ? 2.8 : -2.8
    const { x, z, heading } = pointAt(trackLength + progress, offset)
    const at = locate(x, z, Math.round((trackLength + progress) / sampleSpacing) % sampleCount)
    return {
      ...driver, ...at, progress,
      car: createCar(x, z, heading),
      lapsDone: 0, lapStartedAt: 0, bestLap: null, finishTime: null,
      onGrass: false, stuckFor: 0, wrongWayFor: 0, passing: 0,
    }
  })
  race.player = race.entrants[playerPlace]
  race.phase = 'menu'
  race.countdown = RACE.countdown
  race.time = 0
  race.playerResets = 0
}

export function startCountdown() {
  setUpGrid()
  race.phase = 'countdown'
}

/** Puts a car back on the road, pointing the right way and already rolling, so it doesn't feel like a freeze. */
export function putBackOnRoad(entrant: Entrant) {
  const { x, z, heading } = pointAt(entrant.s, clamp(entrant.offset, 3 - halfWidth, halfWidth - 3))
  entrant.car = createCar(x, z, heading)
  entrant.car.vx = Math.cos(heading) * ROLLING_START
  entrant.car.vz = -Math.sin(heading) * ROLLING_START
  entrant.stuckFor = entrant.wrongWayFor = entrant.passing = 0
  if (entrant.isPlayer) race.playerResets++
}

/** First place first: finished cars by time, then the rest by how far they have come. */
export const standings = () =>
  [...race.entrants].sort((a, b) =>
    a.finishTime !== null || b.finishTime !== null
      ? (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity)
      : b.progress - a.progress,
  )

/** Moves the whole race forward by a frame, in equal steps that are short enough to be stable. */
export function advanceRace(frameTime: number, playerInput: Controls) {
  const time = Math.min(frameTime, 0.1)
  const steps = Math.ceil(time * 120)
  for (let i = 0; i < steps; i++) step(time / steps, playerInput)
}

/** Metres per second. */
const ROLLING_START = 14

const WAITING: Controls = { throttle: 0, steer: 0, handbrake: true, nitro: false }

function step(dt: number, playerInput: Controls) {
  if (race.phase === 'menu') return
  if (race.phase === 'countdown') {
    race.countdown -= dt
    if (race.countdown > 0) return
    race.phase = 'racing'
  }
  race.time += dt

  for (const entrant of race.entrants) {
    const input = controlsFor(entrant, playerInput, dt)
    stepCar(entrant.car, input, entrant.onGrass, dt, weather.grip)
    applyRules(entrant, input, dt)
  }
  for (let a = 0; a < race.entrants.length; a++) {
    for (let b = a + 1; b < race.entrants.length; b++) {
      const [carA, carB] = [race.entrants[a].car, race.entrants[b].car]
      const impact = collide(carA, carB)
      if (impact > 1.5) race.bumps.push({ x: (carA.x + carB.x) / 2, z: (carA.z + carB.z) / 2, impact })
    }
  }
}

function controlsFor(entrant: Entrant, playerInput: Controls, dt: number): Controls {
  // After the flag everyone, you included, rolls on at a gentle pace.
  if (entrant.finishTime !== null) return driveRival(entrant, race.entrants, 0.55, dt)
  if (entrant.isPlayer) return race.phase === 'racing' ? playerInput : WAITING
  const behind = clamp((race.player.progress - entrant.progress) / 100, -1, 1)
  // Speed in a corner goes with the square root of the grip, so rivals slow down in the wet too.
  const pace = Math.sqrt(entrant.skill * weather.grip) * (1 + (race.player.finishTime === null ? behind * RIVALS.catchUp : 0))
  return driveRival(entrant, race.entrants, pace, dt)
}

/** Laps, the finish, grass, driving the wrong way, and rescuing cars. */
function applyRules(entrant: Entrant, input: Controls, dt: number) {
  const { car } = entrant
  const at = locate(car.x, car.z, entrant.index)
  let moved = at.s - entrant.s
  if (moved > trackLength / 2) moved -= trackLength
  if (moved < -trackLength / 2) moved += trackLength
  entrant.progress += moved
  Object.assign(entrant, at)

  const offRoad = Math.abs(at.offset) - halfWidth
  entrant.onGrass = offRoad > 0.4

  const laps = Math.floor(entrant.progress / trackLength)
  if (laps > entrant.lapsDone && entrant.finishTime === null) {
    const lapTime = race.time - entrant.lapStartedAt
    entrant.lapsDone = laps
    entrant.lapStartedAt = race.time
    entrant.bestLap = Math.min(entrant.bestLap ?? Infinity, lapTime)
    if (laps >= race.mode.laps) {
      entrant.finishTime = race.time
      if (entrant.isPlayer) race.phase = 'finished'
    }
  }

  const road = samples[at.index]
  const alongRoad = car.vx * road.tx + car.vz * road.tz
  entrant.wrongWayFor = alongRoad < -2 ? entrant.wrongWayFor + dt : 0

  const pushing = input.throttle !== 0 && Math.abs(car.forwardSpeed) < CAR.topSpeed * 0.02
  entrant.stuckFor = pushing ? entrant.stuckFor + dt : 0
  const lost = !entrant.isPlayer && entrant.wrongWayFor > 2
  if (offRoad > TRACK.resetDistance || entrant.stuckFor > TRACK.stuckTime || lost) putBackOnRoad(entrant)
}

setUpGrid()
