import { useMemo } from 'react'
import { LEVELS, MODES, type Level } from '../config'
import { isOpen, modeNames, useLevels } from '../game/levels'
import { pickLevel, pickMode } from '../game/store'
import { outline } from '../game/track'

const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`

/** The five levels with their maps, and the three modes. */
export function LevelPicker() {
  const { level, mode, places } = useLevels()
  return (
    <>
      <div className="levels" role="group" aria-label="Level">
        {LEVELS.map((it, i) => {
          const open = isOpen(i, places)
          const done = modeNames.filter((name) => places[it.id]?.[name])
          return (
            <button key={it.id} aria-pressed={i === level} disabled={!open} onClick={() => pickLevel(i)}>
              <LevelMap level={it} />
              <b>
                {i + 1}. {it.name}
              </b>
              <small>
                {!open
                  ? `Finish level ${i} first`
                  : done.length
                    ? done.map((name) => `${MODES[name].label} ${ordinal(places[it.id][name]!)}`).join(', ')
                    : 'Not finished yet'}
              </small>
            </button>
          )
        })}
      </div>
      <div className="weather" role="group" aria-label="Mode">
        <p>Mode</p>
        <div>
          {modeNames.map((name) => (
            <button key={name} aria-pressed={name === mode} onClick={() => pickMode(name)}>
              {MODES[name].label}, {MODES[name].laps} {MODES[name].laps === 1 ? 'lap' : 'laps'}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

function LevelMap({ level }: { level: Level }) {
  const road = useMemo(
    () => `M${outline(level).map(([x, z]) => `${x.toFixed(0)},${z.toFixed(0)}`).join('L')}Z`,
    [level],
  )
  return (
    <svg viewBox="-510 -370 1020 740" aria-hidden="true">
      <path d={road} />
    </svg>
  )
}
