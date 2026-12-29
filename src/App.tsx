import { useProgress } from '@react-three/drei'
import { useEffect, useState } from 'react'
import { Scene } from './components/Scene'
import { listenToKeys } from './game/input'
import { putBackOnRoad, race } from './game/race'
import { changeSound, hushSound, prepareSound, useSound, wakeSound } from './game/sound'
import { startRace, togglePause, useHud } from './game/store'
import { FrameStats } from './ui/FrameStats'
import { FinishScreen } from './ui/FinishScreen'
import { Hud } from './ui/Hud'
import { MenuScreen } from './ui/MenuScreen'
import { PauseScreen } from './ui/PauseScreen'
import { TouchControls } from './ui/TouchControls'

declare global {
  interface Window { pauseRace?: () => boolean }
}

export function App() {
  const phase = useHud((s) => s.phase)
  const paused = useHud((s) => s.paused)
  const [stats, setStats] = useState(false)
  const loading = useProgress((s) => s.active)

  useEffect(
    () =>
      listenToKeys((code) => {
        const now = useHud.getState()
        const waiting = now.phase === 'menu' || now.phase === 'finished'
        if (code === 'Enter' && waiting) startRace()
        if (code === 'KeyR' && now.phase === 'racing' && !now.paused) putBackOnRoad(race.player)
        if (code === 'KeyM') changeSound({ muted: !useSound.getState().muted })
        if (code === 'KeyF') setStats((shown) => !shown)
        if (code === 'KeyP' || code === 'Escape') togglePause()
      }),
    [],
  )

  // Nobody should lose a race because they looked at another tab.
  useEffect(() => {
    const pause = () => {
      if (!document.hidden) return
      hushSound()
      if (!useHud.getState().paused) togglePause()
    }
    document.addEventListener('visibilitychange', pause)
    return () => document.removeEventListener('visibilitychange', pause)
  }, [])

  // The back gesture in the Android app asks this, see MainActivity.java. True means that it paused a race.
  useEffect(() => {
    window.pauseRace = () => {
      const { phase, paused } = useHud.getState()
      const driving = !paused && (phase === 'racing' || phase === 'countdown')
      if (driving) togglePause()
      return driving
    }
    return () => { delete window.pauseRace }
  }, [])

  // Browsers keep a page silent until you click or press something.
  useEffect(() => {
    const timer = setTimeout(prepareSound, 300)
    const events = ['pointerup', 'keydown'] as const
    for (const event of events) window.addEventListener(event, wakeSound)
    return () => {
      clearTimeout(timer)
      for (const event of events) window.removeEventListener(event, wakeSound)
    }
  }, [])

  const driving = phase === 'countdown' || phase === 'racing'
  return (
    <>
      <Scene />
      {phase === 'menu' && <MenuScreen loading={loading} />}
      {driving && !paused && <Hud />}
      {driving && !paused && <TouchControls />}
      {driving && paused && <PauseScreen />}
      {phase === 'finished' && <FinishScreen />}
      {stats && <FrameStats />}
    </>
  )
}
