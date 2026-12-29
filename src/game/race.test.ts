import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CAR, LEVELS, MODES, NITRO, RACE, RIVALS, TRACK, WEATHERS, type Weather } from '../config'
import { createCar, stepCar } from './car'
import { advanceRace, race, standings, startCountdown } from './race'
import { driveRival } from './rivalDriver'
import { advanceWeather, chooseWeather, weather } from './weather'
import { distanceToRoad, halfWidth, pointAt, samples, setTrack, trackLength } from './track'

const FRAME = 1 / 60
const nothing = { throttle: 0, steer: 0, handbrake: false, nitro: false }

/** Plays until done() says so, with the player's controls coming from drive(). */
function play(drive: () => typeof nothing, done: () => boolean, limit = 600) {
  for (let t = 0; t < limit; t += FRAME) {
    advanceRace(FRAME, drive())
    if (done()) return
  }
  throw new Error(`not done after ${limit} seconds`)
}
const autopilot = (pace: number) => () => driveRival(race.player, race.entrants, pace, FRAME)

beforeEach(() => {
  race.mode = MODES.hard
  chooseWeather('clear')
  advanceWeather(2, false)
  startCountdown()
})

describe('car', () => {
  it('drives towards its front and turns the way it is steered', () => {
    const car = createCar(0, 0, 0)
    for (let i = 0; i < 120; i++) stepCar(car, { ...nothing, throttle: 1 }, false, 1 / 120)
    expect(car.x).toBeGreaterThan(5)
    expect(car.z).toBeCloseTo(0)
    for (let i = 0; i < 60; i++) stepCar(car, { ...nothing, throttle: 1, steer: 1 }, false, 1 / 120)
    expect(car.heading).toBeGreaterThan(0.2)
    expect(car.z).toBeLessThan(0) // facing +x, left is -z
  })

  it('turns in gradually at speed, and straightens out soon after you let go', () => {
    const car = createCar(0, 0, 0)
    car.vx = CAR.topSpeed * 0.8
    const turns = Array.from({ length: 60 }, (_, frame) => {
      const before = car.heading
      for (let i = 0; i < 2; i++) stepCar(car, { ...nothing, throttle: 0.4, steer: frame < 30 ? 1 : 0 }, false, 1 / 120)
      return (car.heading - before) / FRAME
    })
    const most = Math.max(...turns)
    turns.forEach((turn, i) => expect(Math.abs(turn - (turns[i - 1] ?? 0))).toBeLessThan(most * 0.25))
    expect(turns[14]).toBeGreaterThan(most * 0.85)
    expect(turns[44]).toBeLessThan(most * 0.15)
  })

  it('never goes faster than its top speed, and is slower on grass', () => {
    const road = createCar(0, 0, 0)
    const grass = createCar(0, 0, 0)
    for (let i = 0; i < 2400; i++) {
      stepCar(road, { ...nothing, throttle: 1 }, false, 1 / 120)
      stepCar(grass, { ...nothing, throttle: 1 }, true, 1 / 120)
    }
    expect(road.forwardSpeed).toBeLessThanOrEqual(CAR.topSpeed)
    expect(road.forwardSpeed).toBeGreaterThan(CAR.topSpeed * 0.95)
    expect(grass.forwardSpeed).toBeLessThan(CAR.topSpeed * 0.5)
  })
})

describe('nitro', () => {
  const drive = (seconds: number, car: ReturnType<typeof createCar>, onGrass: boolean, nitro: boolean) => {
    for (let i = 0; i < seconds * 120; i++) stepCar(car, { ...nothing, throttle: 1, nitro }, onGrass, 1 / 120)
  }

  it('fills on the road, not on the grass', () => {
    const [road, grass] = [createCar(0, 0, 0), createCar(0, 0, 0)]
    drive(NITRO.fillTime + 2, road, false, false)
    drive(NITRO.fillTime + 2, grass, true, false)
    expect(road.nitro).toBe(1)
    expect(grass.nitro).toBe(0)
    drive(2, road, true, false)
    expect(road.nitro).toBeCloseTo(1 - 2 * NITRO.leak, 1)
  })

  it('makes the car faster until the tank is empty', () => {
    const car = createCar(0, 0, 0)
    drive(NITRO.fillTime + 2, car, false, false)
    drive(NITRO.burnTime * 0.9, car, false, true)
    expect(car.forwardSpeed).toBeGreaterThan(CAR.topSpeed + 10)
    expect(car.forwardSpeed).toBeLessThanOrEqual(NITRO.topSpeed)
    drive(NITRO.burnTime * 0.2, car, false, true)
    expect(car.boosting).toBe(false)
    drive(6, car, false, false)
    expect(car.forwardSpeed).toBeLessThan(CAR.topSpeed + 1)
  })
})

describe('track', () => {
  afterEach(() => setTrack(LEVELS[0]))

  it.each(LEVELS)('$name has corners a car can take and never runs into itself', (level) => {
    setTrack(level)
    const tightest = Math.max(...samples.map((s) => Math.abs(s.curvature)))
    expect(1 / tightest).toBeGreaterThan(halfWidth + 5)
    let gap = Infinity
    samples.forEach((a, i) => {
      samples.forEach((b, j) => {
        const apart = Math.min(Math.abs(i - j), samples.length - Math.abs(i - j))
        if (apart > 40) gap = Math.min(gap, Math.hypot(a.x - b.x, a.z - b.z))
      })
    })
    expect(gap).toBeGreaterThan(TRACK.width + TRACK.resetDistance)
    expect(distanceToRoad(samples[0].x, samples[0].z)).toBeLessThan(0)
  })
})

describe('race', () => {
  it('holds everyone still until the countdown ends', () => {
    const { x } = race.player.car
    play(() => ({ ...nothing, throttle: 1 }), () => race.phase === 'racing')
    expect(race.player.car.x - x).toBeLessThan(0.1)
  })

  it('counts laps, finishes, and lets every rival finish without a rescue', () => {
    let rescues = 0
    play(autopilot(0.97), () => {
      rescues += race.entrants.filter((e) => e.stuckFor > 1.5).length
      return race.entrants.every((e) => e.finishTime !== null)
    })
    expect(rescues).toBe(0)
    expect(race.phase).toBe('finished')
    for (const e of race.entrants) expect(e.lapsDone).toBe(race.mode.laps)
    const times = standings().map((e) => e.finishTime!)
    expect(times).toEqual([...times].sort((a, b) => a - b))
    console.log(standings().map((e) => `${e.name} ${e.finishTime!.toFixed(1)}s, best lap ${e.bestLap!.toFixed(1)}s`).join('\n'))
  })

  it.each(LEVELS)('lets every rival finish on this track: $name', (level) => {
    setTrack(level)
    chooseWeather(level.weather)
    advanceWeather(2, false)
    startCountdown()
    play(autopilot(0.9 * Math.sqrt(weather.grip)), () => race.entrants.every((e) => e.finishTime !== null), 900)
    setTrack(LEVELS[0])
  })

  it.each(Object.keys(WEATHERS) as Weather[])('lets every rival finish in this weather: %s', (kind) => {
    chooseWeather(kind)
    advanceWeather(2, false)
    expect(weather.grip).toBe(WEATHERS[kind].grip)
    let rescues = 0
    play(autopilot(0.9 * Math.sqrt(weather.grip)), () => {
      rescues += race.entrants.filter((e) => e.stuckFor > 1.5).length
      return race.entrants.every((e) => e.finishTime !== null)
    })
    expect(rescues).toBe(0)
  })

  it('goes through every weather when it is set to changing', () => {
    chooseWeather('changing')
    const seen = new Set<Weather>()
    for (let t = 0; t < 134; t += FRAME) {
      advanceWeather(FRAME, true)
      seen.add(weather.kind)
    }
    expect(seen.size).toBe(Object.keys(WEATHERS).length)
  })

  it('does not count a lap for driving back and forth over the line', () => {
    play(autopilot(0.5), () => race.player.progress > 20)
    play(() => ({ ...nothing, throttle: -1 }), () => race.player.progress < -5)
    play(autopilot(0.5), () => race.player.progress > 20)
    expect(race.player.lapsDone).toBe(0)
  })

  it('puts a car back on the road when it leaves it', () => {
    play(() => nothing, () => race.phase === 'racing')
    const away = pointAt(200, halfWidth + TRACK.resetDistance + 2)
    Object.assign(race.player, { index: Math.round(200 / (trackLength / samples.length)), s: 200 })
    Object.assign(race.player.car, { x: away.x, z: away.z })
    advanceRace(FRAME, nothing)
    expect(race.playerResets).toBe(1)
    expect(Math.abs(race.player.offset)).toBeLessThan(halfWidth + TRACK.resetDistance + 3)
    advanceRace(FRAME, nothing)
    expect(Math.abs(race.player.offset)).toBeLessThan(halfWidth)
  })

  it('has enough drivers for the number of rivals', () => {
    expect(RIVALS.drivers.length).toBeGreaterThanOrEqual(RACE.rivals)
  })
})
