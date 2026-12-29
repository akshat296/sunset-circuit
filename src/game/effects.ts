import { create } from 'zustand'
import { EFFECTS, HEAVY_FOR_PHONES, type Effect } from '../config'

/** Which graphics effects are switched on. The 3D scene reads this on every frame. */
type Switches = Record<Effect, boolean>

const KEY = 'car-race:effects'
export const effectNames = Object.keys(EFFECTS) as Effect[]

function load(): Switches {
  const switches = Object.fromEntries(effectNames.map((name) => [name, EFFECTS[name].on])) as Switches
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  if (phone) for (const name of HEAVY_FOR_PHONES) switches[name] = false
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    for (const name of effectNames) if (typeof saved[name] === 'boolean') switches[name] = saved[name]
  } catch {
    // storage can be switched off: then the choices last until the page closes
  }
  return switches
}

export const useEffects = create<Switches>(load)

function change(switches: Partial<Switches>) {
  useEffects.setState(switches)
  try {
    localStorage.setItem(KEY, JSON.stringify(useEffects.getState()))
  } catch {
    // see above
  }
}

export const toggleEffect = (name: Effect) => change({ [name]: !useEffects.getState()[name] })
export const setAllEffects = (on: boolean) =>
  change(Object.fromEntries(effectNames.map((name) => [name, on])))
/** Switches off everything that is hard work for the graphics card. */
export const lightEffectsOnly = () =>
  change(Object.fromEntries(effectNames.map((name) => [name, EFFECTS[name].cost === 1])))
