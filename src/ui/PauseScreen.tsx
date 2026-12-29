import { backToMenu, startRace, togglePause } from '../game/store'
import { Options } from './Options'

export function PauseScreen() {
  return (
    <main className="screen">
      <h1>Paused</h1>
      <div className="buttons">
        <button className="main" onClick={togglePause} autoFocus>
          Carry on
        </button>
        <button onClick={startRace}>Restart race</button>
        <button onClick={backToMenu}>Quit to start</button>
      </div>
      <Options />
    </main>
  )
}
