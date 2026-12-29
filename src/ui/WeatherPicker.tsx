import { pickWeather, useHud, weatherChoices } from '../game/store'

export function WeatherPicker({ label = 'Weather' }: { label?: string }) {
  const current = useHud((s) => s.weatherChoice)
  return (
    <div className="weather" role="group" aria-label={label}>
      <p>{label}</p>
      <div>
        {weatherChoices.map(({ choice, label }) => (
          <button key={choice} aria-pressed={choice === current} onClick={() => pickWeather(choice)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
