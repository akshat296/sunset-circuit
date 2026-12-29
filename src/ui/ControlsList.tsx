const CONTROLS: [string[], string][] = [
  [['↑', 'W'], 'Accelerate'],
  [['↓', 'S'], 'Brake, then reverse'],
  [['←', '→', 'A', 'D'], 'Steer'],
  [['Shift'], 'Nitro boost'],
  [['Space'], 'Handbrake, to slide'],
  [['R'], 'Back on the road'],
  [['P'], 'Pause'],
  [['M'], 'Sound on or off'],
  [['F'], 'Show frame rate'],
]

export function ControlsList() {
  return (
    <dl className="controls">
      {CONTROLS.map(([keys, what]) => (
        <div key={what}>
          <dt>
            {keys.map((key) => (
              <kbd key={key}>{key}</kbd>
            ))}
          </dt>
          <dd>{what}</dd>
        </div>
      ))}
    </dl>
  )
}
