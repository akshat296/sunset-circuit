import { create } from 'zustand'
import { LEVELS, MODES, type Mode } from '../config'

/** Which level and mode are picked, and what you have finished so far. The browser remembers all of it. */
interface Progress {
  /** Place in LEVELS, from 0. */
  level: number
  mode: Mode
  /** Your best place in every level and mode that you finished. */
  places: Record<string, Partial<Record<Mode, number>>>
}

const KEY = 'car-race:levels'
export const modeNames = Object.keys(MODES) as Mode[]

function load(): Progress {
  const fresh: Progress = { level: 0, mode: 'easy', places: {} }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (saved.places && typeof saved.places === 'object') fresh.places = saved.places
    if (saved.mode in MODES) fresh.mode = saved.mode
    if (LEVELS[saved.level] && isOpen(saved.level, fresh.places)) fresh.level = saved.level
  } catch {
    // storage can be switched off: then the progress lasts until the page closes
  }
  return fresh
}

/** A level opens when the one before it is finished, in any mode and any place. */
export const isOpen = (level: number, places: Progress['places']) =>
  level === 0 || Object.keys(places[LEVELS[level - 1].id] ?? {}).length > 0

export const useLevels = create<Progress>(load)

export function changeProgress(progress: Partial<Progress>) {
  useLevels.setState(progress)
  try {
    localStorage.setItem(KEY, JSON.stringify(useLevels.getState()))
  } catch {
    // see above
  }
}

/** Notes a finished race. Returns whether that opened the next level. */
export function finishLevel(place: number) {
  const { level, mode, places } = useLevels.getState()
  const { id } = LEVELS[level]
  const next = level + 1
  const wasOpen = next < LEVELS.length && isOpen(next, places)
  const best = Math.min(place, places[id]?.[mode] ?? Infinity)
  changeProgress({ places: { ...places, [id]: { ...places[id], [mode]: best } } })
  return next < LEVELS.length && !wasOpen
}
