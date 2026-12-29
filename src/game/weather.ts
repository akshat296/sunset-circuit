import { Color } from 'three'
import { WEATHERS, type Weather, type WeatherChoice } from '../config'
import { clamp, lerp } from './math'

/**
 * The weather right now. Every value can sit between two kinds of weather, so a shower can roll in
 * slowly. The 3D scene, the tyres and the rivals all read this one object.
 */
const COLORS = ['skyLow', 'skyRose', 'skyDusk', 'skyHigh', 'haze', 'sunColor', 'shade'] as const
const NUMBERS = ['sun', 'light', 'fogNear', 'fogFar', 'rain', 'snow', 'wet', 'white', 'lightning', 'dark', 'clouds', 'stars', 'grip'] as const
type Colors = Record<(typeof COLORS)[number], Color>
type Numbers = Record<(typeof NUMBERS)[number], number>

export const presets = Object.fromEntries(
  Object.entries(WEATHERS).map(([name, w]) => [
    name,
    { ...w, ...Object.fromEntries(COLORS.map((c) => [c, new Color(w[c])])) },
  ]),
) as unknown as Record<Weather, Colors & Numbers>

const copy = (w: Colors & Numbers): Colors & Numbers => ({
  ...w,
  ...(Object.fromEntries(COLORS.map((c) => [c, w[c].clone()])) as Colors),
})

export const weather = {
  ...copy(presets.clear),
  /** What you picked, and the kind of weather it is at this moment. */
  choice: 'clear' as WeatherChoice,
  kind: 'clear' as Weather,
  /** 0 to 1: how bright the sky is lit up by lightning. */
  flash: 0,
}

/** "Changing" goes through these in order, each for a while. */
const CYCLE: Weather[] = ['clear', 'rain', 'storm', 'night', 'fog', 'snow']
const STAY = 22 // seconds, including the change
const CHANGE = 8

let from = copy(presets.clear)
let change = 1 // how far the change from the last weather has come, 0 to 1
let changeTime = 1
let clock = 0
let nextFlash = 5

function head(kind: Weather, seconds: number) {
  if (kind === weather.kind) return
  from = copy(weather)
  weather.kind = kind
  change = 0
  changeTime = seconds
}

export function chooseWeather(choice: WeatherChoice) {
  weather.choice = choice
  clock = 0
  head(choice === 'changing' ? CYCLE[0] : choice, 0.8)
}

/** A new race under "changing" weather starts from the beginning again. */
export const restartWeather = () => chooseWeather(weather.choice)

export function advanceWeather(dt: number, racing: boolean) {
  if (weather.choice === 'changing' && racing) {
    clock += dt
    head(CYCLE[Math.floor(clock / STAY) % CYCLE.length], CHANGE)
  }

  if (change < 1) {
    change = clamp(change + dt / changeTime, 0, 1)
    const to = presets[weather.kind]
    for (const key of NUMBERS) weather[key] = lerp(from[key], to[key], change)
    for (const key of COLORS) weather[key].lerpColors(from[key], to[key], change)
  }

  // Lightning: one soft flash now and then, never a flicker.
  weather.flash *= Math.exp(-3.2 * dt)
  nextFlash -= dt * weather.lightning
  if (nextFlash <= 0) {
    nextFlash = 7 + Math.random() * 8
    weather.flash = 1
  }
}
