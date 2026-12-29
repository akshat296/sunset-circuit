import type { Effect } from '../config'
import { effectNames, useEffects } from '../game/effects'

/**
 * Some switches swap a shape or a material for a finer one. Everything that can be swapped is
 * registered here, so that both versions can be drawn once before the race. After that, a swap
 * finds everything ready on the graphics card and doesn't freeze the game.
 */
type Swap = (on: boolean) => void
const swaps = new Set<{ effect: Effect; swap: Swap }>()

/** Calls swap now and whenever the switch changes. Returns a function that stops it. */
export function addVariant(effect: Effect, swap: Swap) {
  const entry = { effect, swap }
  swaps.add(entry)
  swap(useEffects.getState()[effect])
  return () => void swaps.delete(entry)
}

useEffects.subscribe((now, before) => {
  for (const name of effectNames) {
    if (now[name] === before[name]) continue
    for (const { effect, swap } of swaps) if (effect === name) swap(now[name])
  }
})

/** Draws once with every fine version and once with every simple one. */
export function drawAllVariants(draw: () => void) {
  for (const on of [true, false]) {
    for (const { swap } of swaps) swap(on)
    draw()
  }
  const now = useEffects.getState()
  for (const { effect, swap } of swaps) swap(now[effect])
}
