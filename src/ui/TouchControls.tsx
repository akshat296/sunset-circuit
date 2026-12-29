import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { holdPedal, type Pedal } from '../game/input'

/** Buttons for phones and tablets. The style sheet hides them where there is a mouse. */
export function TouchControls() {
  /** Which finger is on which button. */
  const fingers = useRef(new Map<number, Pedal>())
  const [held, setHeld] = useState<ReadonlySet<Pedal>>(new Set())

  const change = (finger: number, pedal: Pedal | null) => {
    const before = fingers.current.get(finger)
    if (pedal) fingers.current.set(finger, pedal)
    else if (!fingers.current.delete(finger)) return
    // A pedal stays down for as long as any finger is on its button.
    const now = new Set(fingers.current.values())
    if (before && !now.has(before)) holdPedal(before, false)
    if (pedal) holdPedal(pedal, true)
    setHeld(now)
  }

  // The buttons go away when you pause. No pedal may stay down then.
  useEffect(() => {
    const down = fingers.current
    return () => {
      for (const pedal of down.values()) holdPedal(pedal, false)
      down.clear()
    }
  }, [])

  const button = (pedal: Pedal, label: string, text: string, down = held.has(pedal)) => {
    const release = (e: PointerEvent) => change(e.pointerId, null)
    return (
      <button
        data-pedal={pedal}
        className={down ? 'down' : undefined}
        aria-label={label}
        tabIndex={-1}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          change(e.pointerId, pedal)
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onContextMenu={(e) => e.preventDefault()}
      >
        {text}
      </button>
    )
  }

  return (
    <div className="touch">
      <div>
        {button('left', 'Steer left', '←')}
        {button('right', 'Steer right', '→')}
      </div>
      <div>
        {button('nitro', 'Nitro boost, also accelerates', 'Nitro')}
        {button('brake', 'Brake', 'Brake')}
        {/* Nitro holds this one too, see readControls. */}
        {button('gas', 'Accelerate', 'Go', held.has('gas') || held.has('nitro'))}
      </div>
    </div>
  )
}
