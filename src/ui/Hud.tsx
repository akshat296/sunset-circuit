import { useEffect, useState } from 'react'
import { NITRO, RACE, WEATHERS } from '../config'
import { formatTime } from '../game/math'
import { race } from '../game/race'
import { togglePause, useHud } from '../game/store'
import { MiniMap } from './MiniMap'

const ordinal = (n: number) => ['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'

export function Hud() {
  return (
    <div className="hud">
      <Position />
      <Times />
      <MiniMap />
      <div className="dials">
        <Nitro />
        <Speed />
      </div>
      <Message />
    </div>
  )
}

function Position() {
  const position = useHud((s) => s.position)
  const lap = useHud((s) => s.lap)
  const weather = WEATHERS[useHud((s) => s.weather)]
  return (
    <div className="position">
      <p className="place">
        {position}
        <sup>{ordinal(position)}</sup>
        <small>of {RACE.rivals + 1}</small>
      </p>
      <p className="lap">
        Lap {lap} of {race.mode.laps}
      </p>
      {weather.grip < 1 && <p className="grip">{weather.label}: {Math.round(weather.grip * 100)}% grip</p>}
    </div>
  )
}

function Times() {
  const time = useHud((s) => s.time)
  const lapTime = useHud((s) => s.lapTime)
  const bestLap = useHud((s) => s.bestLap)
  const record = useHud((s) => s.record)
  return (
    <div className="times">
      <p className="clock"><Clock time={time} /></p>
      <dl>
        <dt>This lap</dt>
        <dd><Clock time={lapTime} /></dd>
        {bestLap !== null && (
          <>
            <dt>Best lap</dt>
            <dd><Clock time={bestLap} /></dd>
          </>
        )}
        {record !== null && (
          <>
            <dt>Record</dt>
            <dd><Clock time={record} /></dd>
          </>
        )}
      </dl>
      <button className="pause" onClick={togglePause} aria-label="Pause">
        <span />
        <span />
      </button>
    </div>
  )
}

/** A time whose digits all take the same room, so that it stands still while it runs. In this font a 1 is narrower. */
function Clock({ time }: { time: number }) {
  return [...formatTime(time)].map((sign, i) => (
    <span key={i} className={sign >= '0' && sign <= '9' ? 'digit' : undefined}>
      {sign}
    </span>
  ))
}

function Speed() {
  const kmh = useHud((s) => s.kmh)
  return (
    <div className="speed">
      <p>
        {kmh}
        <small>km/h</small>
      </p>
      <div className="bar">
        <div style={{ transform: `scaleX(${Math.min(1, kmh / (NITRO.topSpeed * 3.6))})` }} />
      </div>
    </div>
  )
}

/** The nitro tank. It fills while you stay off the grass. */
function Nitro() {
  const nitro = useHud((s) => s.nitro)
  const boosting = useHud((s) => s.boosting)
  const leaking = useHud((s) => s.onGrass && s.nitro > 0)
  const ready = nitro > NITRO.restart * 100
  const text = boosting ? 'Boost' : leaking ? 'Leaking' : nitro === 100 ? 'Full, hold Shift' : ready ? 'Hold Shift' : 'Filling'
  return (
    <div className={`nitro${boosting ? ' boosting' : ''}${leaking ? ' leaking' : ''}`}>
      <p>
        Nitro <small>{text}</small>
      </p>
      <div className="bar">
        <div style={{ transform: `scaleX(${nitro / 100})` }} />
      </div>
    </div>
  )
}

/** The one line in the middle of the screen: countdown, wrong way, back on track. It is always there, but often hidden. */
function Message() {
  const phase = useHud((s) => s.phase)
  const countdown = useHud((s) => s.countdown)
  const wrongWay = useHud((s) => s.wrongWay)
  const onGrass = useHud((s) => s.onGrass)
  const resets = useHud((s) => s.resets)
  const justStarted = useHud((s) => s.phase === 'racing' && s.time < 1)
  const [shownReset, setShownReset] = useState(resets)

  useEffect(() => {
    // A new race counts from zero again, so forget the old number at once.
    const timer = setTimeout(() => setShownReset(resets), resets ? 1400 : 0)
    return () => clearTimeout(timer)
  }, [resets])

  const [kind, text] =
    phase === 'countdown' ? ['count', countdown]
    : justStarted ? ['count', 'Go!']
    : wrongWay ? ['warning', 'Wrong way']
    : resets > shownReset ? ['info', 'Back on the road']
    : onGrass ? ['info', 'Grass slows you down and drains your nitro']
    : ['none', '\u00a0']
  return (
    <p className="message" data-kind={kind}>
      {text}
    </p>
  )
}
