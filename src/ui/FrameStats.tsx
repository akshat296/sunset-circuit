import { useEffect, useRef } from 'react'
import { pace } from '../game/pace'

/** Press F to see how smoothly the game runs. The pause screen has the full freeze report. */
export function FrameStats() {
  const text = useRef<HTMLParagraphElement>(null!)
  useEffect(() => {
    const show = () => {
      const longest = Math.max(0, ...pace.freezes.map((f) => f.length))
      text.current.textContent =
        `${pace.framesPerSecond} frames a second, resolution ${Math.round(pace.resolution * 100)}%, ` +
        `freezes ${pace.freezes.length}${longest ? `, longest ${longest} ms` : ''}`
    }
    show()
    const timer = setInterval(show, 500)
    return () => clearInterval(timer)
  }, [])
  return <p ref={text} className="stats" />
}
