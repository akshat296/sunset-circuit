import { useState, type ReactNode } from 'react'
import { EFFECTS } from '../config'
import { effectNames, lightEffectsOnly, setAllEffects, toggleEffect, useEffects } from '../game/effects'
import { freezeReport, pace } from '../game/pace'
import { useHud } from '../game/store'
import { changeSound, useSound } from '../game/sound'
import { ControlsList } from './ControlsList'

/** The lower part of the start and pause screens: the keys, the sound, or the graphics switches. */
export function Options() {
  const [tab, setTab] = useState<'controls' | 'sound' | 'graphics'>(useHud.getState().slow ? 'graphics' : 'controls')
  return (
    <section className="options">
      <div className="tabs" role="group" aria-label="Options">
        <button aria-pressed={tab === 'controls'} onClick={() => setTab('controls')}>Controls</button>
        <button aria-pressed={tab === 'sound'} onClick={() => setTab('sound')}>Sound</button>
        <button aria-pressed={tab === 'graphics'} onClick={() => setTab('graphics')}>Graphics</button>
      </div>
      {tab === 'controls' && <ControlsList />}
      {tab === 'sound' && <SoundOptions />}
      {tab === 'graphics' && <Graphics />}
    </section>
  )
}

const SOUNDS = [
  ['engines', 'Engines and nitro'],
  ['tyres', 'Tyres, bumps and wind'],
  ['weather', 'Rain and thunder'],
] as const

function SoundOptions() {
  const sound = useSound()
  return (
    <div className="graphics">
      <label className="volume">
        Volume
        <input
          type="range"
          min={0}
          max={100}
          value={sound.muted ? 0 : Math.round(sound.volume * 100)}
          onChange={(e) => changeSound({ volume: Number(e.target.value) / 100, muted: false })}
        />
      </label>
      <div className="switches">
        <Switch on={!sound.muted} onClick={() => changeSound({ muted: !sound.muted })}>Sound</Switch>
        {SOUNDS.map(([name, label]) => (
          <Switch key={name} on={sound[name]} onClick={() => changeSound({ [name]: !sound[name] })}>{label}</Switch>
        ))}
      </div>
    </div>
  )
}

function Switch({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button role="switch" aria-checked={on} onClick={onClick}>
      <span className="knob" />
      {children}
    </button>
  )
}

function Graphics() {
  const on = useEffects()
  const slow = useHud((s) => s.slow)
  return (
    <div className="graphics">
      <p>
        {slow
          ? 'Your computer is working hard. Turn off the ones marked heavy first.'
          : 'If the game stutters, turn off the ones marked heavy first.'}
      </p>
      <div className="switches">
        {effectNames.map((name) => (
          <Switch key={name} on={on[name]} onClick={() => toggleEffect(name)}>
            {EFFECTS[name].label}
            {EFFECTS[name].cost > 1 && <small>heavy</small>}
          </Switch>
        ))}
      </div>
      <div className="buttons">
        <button onClick={() => setAllEffects(false)}>Turn all off</button>
        <button onClick={lightEffectsOnly}>Only the light ones</button>
        <button onClick={() => setAllEffects(true)}>Turn all on</button>
      </div>
      <Freezes />
    </div>
  )
}

/** What pace.ts wrote down during this race. */
function Freezes() {
  const [copied, setCopied] = useState('')
  const { freezes } = pace
  if (!freezes.length) return null
  const longest = Math.max(...freezes.map((f) => f.length))
  const copy = () =>
    navigator.clipboard.writeText(freezeReport()).then(
      () => setCopied('Copied. Paste it to whoever helps you with the game.'),
      () => setCopied(freezeReport()),
    )
  return (
    <div className="freezes">
      <p>
        {freezes.length === 1 ? '1 freeze' : `${freezes.length} freezes`} in this race, the longest {longest} ms.
      </p>
      <button onClick={copy}>Copy freeze report</button>
      {copied && <pre>{copied}</pre>}
    </div>
  )
}
