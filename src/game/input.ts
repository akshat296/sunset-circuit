import type { Controls } from './car'

/** Which keys do what. The names are KeyboardEvent.code values, so they work on any keyboard layout. */
const KEYS = {
  gas: ['ArrowUp', 'KeyW'],
  brake: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  handbrake: ['Space'],
  nitro: ['ShiftLeft', 'ShiftRight', 'KeyN'],
}
export type Pedal = keyof typeof KEYS

const pressed = new Set<string>()

/** The touch buttons press pedals directly. */
export const holdPedal = (pedal: Pedal, down: boolean) =>
  down ? pressed.add(pedal) : pressed.delete(pedal)

const isDown = (pedal: Pedal) => pressed.has(pedal) || KEYS[pedal].some((code) => pressed.has(code))

export function readControls(): Controls {
  // One thumb can't hold two buttons, so the Nitro button on a touch screen also accelerates. Keys don't.
  const gas = isDown('gas') || pressed.has('nitro')
  return {
    throttle: isDown('brake') ? -1 : gas ? 1 : 0,
    steer: Number(isDown('left')) - Number(isDown('right')),
    handbrake: isDown('handbrake'),
    nitro: isDown('nitro'),
  }
}

const drivingKeys = new Set(Object.values(KEYS).flat())

/** Starts listening. onKey gets every key that isn't for driving. Returns a function that stops it. */
export function listenToKeys(onKey: (code: string) => void) {
  const down = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    // Space and Enter should still press a button that has focus.
    const onButton = e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')
    if (onButton) return
    if (drivingKeys.has(e.code)) {
      e.preventDefault() // no page scrolling
      pressed.add(e.code)
    } else if (!e.repeat) onKey(e.code)
  }
  const up = (e: KeyboardEvent) => pressed.delete(e.code)
  const letGo = () => pressed.clear()
  window.addEventListener('keydown', down)
  window.addEventListener('keyup', up)
  window.addEventListener('blur', letGo)
  return () => {
    window.removeEventListener('keydown', down)
    window.removeEventListener('keyup', up)
    window.removeEventListener('blur', letGo)
    letGo()
  }
}
