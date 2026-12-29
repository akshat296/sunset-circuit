import type { PointerEvent } from 'react'
import { holdPedal, type Pedal } from '../game/input'

/** Buttons for phones and tablets. The style sheet hides them where there is a mouse. */
export function TouchControls() {
  return (
    <div className="touch">
      <div>
        <Hold pedal="left" label="Steer left">←</Hold>
        <Hold pedal="right" label="Steer right">→</Hold>
      </div>
      <div>
        <Hold pedal="nitro" label="Nitro boost">Nitro</Hold>
        <Hold pedal="brake" label="Brake">Brake</Hold>
        <Hold pedal="gas" label="Accelerate">Go</Hold>
      </div>
    </div>
  )
}

function Hold({ pedal, label, children }: { pedal: Pedal; label: string; children: string }) {
  const press = (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    holdPedal(pedal, true)
  }
  const release = () => holdPedal(pedal, false)
  return (
    <button
      aria-label={label}
      tabIndex={-1}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  )
}
