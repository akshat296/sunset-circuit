import { useEffect, useMemo, useRef } from 'react'
import { race } from '../game/race'
import { samples } from '../game/track'

/** The road as a line, and the box around it. */
function drawMap() {
  const xs = samples.map((s) => s.x)
  const zs = samples.map((s) => s.z)
  const PAD = 32
  const box = {
    x: Math.min(...xs) - PAD,
    y: Math.min(...zs) - PAD,
    width: Math.max(...xs) - Math.min(...xs) + PAD * 2,
    height: Math.max(...zs) - Math.min(...zs) + PAD * 2,
  }
  const road = `M${samples.filter((_, i) => i % 4 === 0).map((s) => `${s.x.toFixed(1)},${s.z.toFixed(1)}`).join('L')}Z`
  return { box, road }
}

/** The circuit from above. The road is drawn once. The dots are layers of their own that only move. */
export function MiniMap() {
  const { box, road } = useMemo(drawMap, [])
  const frame = useRef<HTMLDivElement>(null!)
  const dots = useRef<(HTMLElement | null)[]>([])

  useEffect(() => {
    let scale = frame.current.clientWidth / box.width
    const measure = () => { scale = frame.current.clientWidth / box.width }
    const move = () => {
      race.entrants.forEach(({ car }, i) => {
        const dot = dots.current[i]
        if (dot) dot.style.transform = `translate(${((car.x - box.x) * scale).toFixed(1)}px, ${((car.z - box.y) * scale).toFixed(1)}px)`
      })
    }
    move()
    const timer = setInterval(move, 1000 / 15)
    window.addEventListener('resize', measure)
    return () => {
      clearInterval(timer)
      window.removeEventListener('resize', measure)
    }
  }, [box])

  const start = samples[0]
  return (
    <div ref={frame} className="map" role="img" aria-label="Map of the circuit">
      <svg viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}>
        <path d={road} className="road-edge" />
        <path d={road} className="road" />
        <line x1={start.x} x2={start.x} y1={start.z - 26} y2={start.z + 26} className="start" />
      </svg>
      {race.entrants
        .map((entrant, i) => ({ entrant, i }))
        .sort((a, b) => Number(a.entrant.isPlayer) - Number(b.entrant.isPlayer)) // you on top
        .map(({ entrant, i }) => (
          <i
            key={entrant.name}
            ref={(el) => { dots.current[i] = el }}
            className={entrant.isPlayer ? 'dot you' : 'dot'}
            style={{ background: entrant.isPlayer ? '#ff6a1f' : entrant.color }}
          />
        ))}
    </div>
  )
}
