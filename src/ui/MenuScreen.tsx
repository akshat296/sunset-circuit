import { LEVELS } from '../config'
import { useLevels } from '../game/levels'
import { formatTime } from '../game/math'
import { startRace, useHud } from '../game/store'
import { LevelPicker } from './LevelPicker'
import { Options } from './Options'
import { WeatherPicker } from './WeatherPicker'

export function MenuScreen({ loading }: { loading: boolean }) {
  const record = useHud((s) => s.record)
  const level = useLevels((s) => s.level)
  return (
    <main className="screen menu">
      <h1>{LEVELS[level].name}</h1>
      <p className="lead">
        Level {level + 1} of {LEVELS.length}. {level + 1 < LEVELS.length ? 'Finish it to open the next one.' : 'The last and hardest one.'}
        {record !== null && ` Your best lap here in this weather is ${formatTime(record)}.`}
      </p>
      <button className="main" onClick={startRace} disabled={loading} autoFocus>
        {loading ? 'Loading the cars' : 'Start race'}
      </button>
      <LevelPicker />
      <WeatherPicker />
      <Options />
    </main>
  )
}
