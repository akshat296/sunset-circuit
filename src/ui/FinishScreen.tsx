import { LEVELS } from '../config'
import { useLevels } from '../game/levels'
import { formatTime } from '../game/math'
import { backToMenu, nextLevel, startRace, useHud } from '../game/store'
import { WeatherPicker } from './WeatherPicker'

const TITLES = ['You won', 'Second place', 'Third place']

export function FinishScreen() {
  const results = useHud((s) => s.results)
  const position = useHud((s) => s.position)
  const newRecord = useHud((s) => s.newRecord)
  const bestLap = useHud((s) => s.bestLap)
  const opened = useHud((s) => s.opened)
  const level = useLevels((s) => s.level)
  const next = LEVELS[level + 1]
  return (
    <main className="screen finish">
      <h1>{TITLES[position - 1] ?? `You finished ${position}th`}</h1>
      <p className="lead">
        {bestLap !== null && `Your best lap was ${formatTime(bestLap)}${newRecord ? ', a new record.' : '.'}`}
        {opened && next && ` Level ${level + 2} is open now.`}
      </p>
      <table>
        <thead>
          <tr>
            <th>Place</th>
            <th>Driver</th>
            <th>Time</th>
            <th>Best lap</th>
          </tr>
        </thead>
        <tbody>
          {results.map((row, i) => (
            <tr key={row.name} className={row.isPlayer ? 'you' : undefined}>
              <td>{i + 1}</td>
              <td>
                <span className="swatch" style={{ background: row.color }} />
                {row.name}
              </td>
              <td>{row.finishTime === null ? 'Still racing' : formatTime(row.finishTime)}</td>
              <td>{row.bestLap === null ? '' : formatTime(row.bestLap)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <WeatherPicker label="Weather for the next race" />
      <div className="buttons">
        {next && (
          <button className="main" onClick={nextLevel} autoFocus>
            Next: {next.name}
          </button>
        )}
        <button className={next ? undefined : 'main'} onClick={startRace} autoFocus={!next}>
          Race again
        </button>
        <button onClick={backToMenu}>Levels and modes</button>
      </div>
    </main>
  )
}
