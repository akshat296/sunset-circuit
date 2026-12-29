import { create } from 'zustand'
import { CAR } from '../config'
import { gearbox, type Gearbox } from './gearbox'
import { readControls } from './input'
import { clamp, damp, lerp } from './math'
import { race, type Entrant } from './race'
import { crash, drops, engine, hiss, LOOP_RPM, RATE, thunder } from './soundWaves'
import { weather } from './weather'

/**
 * The sound of the race, made in code with the browser's Web Audio. Every source runs all the time;
 * each frame only turns the volumes and pitches, so nothing has to be loaded or started mid-race.
 */
export interface SoundSettings {
  /** 0 to 1. */
  volume: number
  muted: boolean
  engines: boolean
  tyres: boolean
  weather: boolean
}

const KEY = 'car-race:sound'
const DEFAULTS: SoundSettings = { volume: 0.7, muted: false, engines: true, tyres: true, weather: true }

function load(): SoundSettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULTS // storage can be switched off
  }
}
export const useSound = create<SoundSettings>(load)
export function changeSound(settings: Partial<SoundSettings>) {
  useSound.setState(settings)
  try {
    localStorage.setItem(KEY, JSON.stringify(useSound.getState()))
  } catch {
    // then the choice lasts until the page closes
  }
}

const buffer = (wave: Float32Array) => {
  const b = new AudioBuffer({ length: wave.length, sampleRate: RATE })
  b.copyToChannel(wave as Float32Array<ArrayBuffer>, 0)
  return b
}

let waves: Record<'hiss' | 'engine' | 'drops' | 'thunder' | 'crash', Float32Array> | null = null
/** Works the raw sounds out. It takes a moment, so do it before the race. */
export const prepareSound = () => (waves ??= { hiss: hiss(), engine: engine(), drops: drops(), thunder: thunder(), crash: crash() })

/** Everything that makes a noise, connected up. */
export function buildSound(audio: BaseAudioContext) {
  const { hiss, engine, drops, thunder, crash } = prepareSound()
  const sounds = { hiss: buffer(hiss), engine: buffer(engine), drops: buffer(drops), thunder: buffer(thunder), crash: buffer(crash) }

  const master = new GainNode(audio, { gain: 0 })
  // Keeps the sum of it all from getting too loud.
  const limiter = new DynamicsCompressorNode(audio, { threshold: -16, ratio: 5, knee: 12, attack: 0.004, release: 0.2 })
  master.connect(limiter).connect(new GainNode(audio, { gain: 0.8 })).connect(audio.destination)
  const group = () => {
    const g = new GainNode(audio, { gain: 1 })
    g.connect(master)
    return g
  }
  const groups = { engines: group(), tyres: group(), weather: group(), signals: group() }

  const source = (sound: AudioBuffer, rate = 1) => {
    const s = new AudioBufferSourceNode(audio, { buffer: sound, loop: true, playbackRate: rate })
    s.start(0, Math.random() * sound.duration)
    return s
  }
  /** Hiss through a filter: with the right one it is wind, rain, a tyre or a flame. */
  const air = (into: AudioNode, type: BiquadFilterType, frequency: number, Q: number, rate = 1) => {
    const filter = new BiquadFilterNode(audio, { type, frequency, Q })
    const gain = new GainNode(audio, { gain: 0 })
    source(sounds.hiss, rate).connect(filter).connect(gain).connect(into)
    return { filter, gain: gain.gain }
  }
  const engineVoice = (into: AudioNode) => {
    const motor = source(sounds.engine)
    const muffler = new BiquadFilterNode(audio, { type: 'lowpass', frequency: 900, Q: 0.8 })
    const body = new BiquadFilterNode(audio, { type: 'peaking', frequency: 130, Q: 0.9, gain: 7 })
    const gain = new GainNode(audio, { gain: 0 })
    const place = new StereoPannerNode(audio)
    motor.connect(body).connect(muffler).connect(gain).connect(place).connect(into)
    return { rate: motor.playbackRate, muffler: muffler.frequency, gain: gain.gain, pan: place.pan }
  }

  const drip = new GainNode(audio, { gain: 0 })
  source(sounds.drops).connect(drip).connect(groups.weather)
  const squealer = new GainNode(audio, { gain: 1 })
  squealer.connect(groups.tyres)

  const once = (sound: AudioBuffer, into: AudioNode, when: number, volume: number, rate = 1, pan = 0) => {
    const s = new AudioBufferSourceNode(audio, { buffer: sound, playbackRate: rate })
    const gain = new GainNode(audio, { gain: volume })
    s.connect(gain).connect(new StereoPannerNode(audio, { pan })).connect(into)
    s.start(when)
  }
  const beep = (frequency: number, when: number, length: number) => {
    const tone = new OscillatorNode(audio, { type: 'triangle', frequency })
    const gain = new GainNode(audio, { gain: 0 })
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(0.32, when + 0.01)
    gain.gain.setValueAtTime(0.32, when + length)
    gain.gain.linearRampToValueAtTime(0, when + length + 0.12)
    tone.connect(gain).connect(groups.signals)
    tone.start(when)
    tone.stop(when + length + 0.2)
  }

  return {
    audio, master: master.gain, groups, once, beep, sounds,
    mine: engineVoice(groups.engines),
    // A second, slightly lower copy makes one engine sound big.
    under: engineVoice(groups.engines),
    others: race.entrants.map(() => engineVoice(groups.engines)),
    flame: air(groups.engines, 'bandpass', 700, 0.6),
    roar: air(groups.engines, 'lowpass', 170, 0.9, 0.7),
    squeal: air(squealer, 'bandpass', 1050, 9),
    squeal2: air(squealer, 'bandpass', 1620, 12, 0.9),
    ground: air(groups.tyres, 'lowpass', 210, 0.8, 0.8),
    spray: air(groups.tyres, 'highpass', 2600, 0.4),
    wind: air(groups.tyres, 'bandpass', 480, 0.5, 0.85),
    rain: air(groups.weather, 'bandpass', 3400, 0.35),
    rainLow: air(groups.weather, 'lowpass', 620, 0.4, 0.6),
    drip: drip.gain,
    storm: air(groups.weather, 'bandpass', 260, 1.1, 0.5),
  }
}
export type Sound = ReturnType<typeof buildSound>

const state = { flash: 0, count: 0, phase: 'menu', time: 0, gust: 0, gears: [] as Gearbox[] }
const LOUDEST_RIVAL = 0.3

/** Turns every knob to where the race is now. now is the clock of the sound card, in seconds. */
export function updateSound(sound: Sound, now: number, paused: boolean) {
  const dt = clamp(now - state.time, 0, 0.1)
  state.time = now
  // Glides there instead of jumping, because a jump clicks.
  const to = (knob: AudioParam, value: number, seconds = 0.05) => knob.setTargetAtTime(value, now, seconds)
  const { volume, muted, ...on } = useSound.getState()
  to(sound.master, muted || paused ? 0 : volume ** 1.6 * 1.3, 0.08)
  for (const name of ['engines', 'tyres', 'weather'] as const) to(sound.groups[name].gain, Number(on[name]))
  if (paused) return

  const { player, phase } = race
  const { car } = player
  const driving = phase !== 'menu'
  const speed = Math.abs(car.forwardSpeed)
  const fast = clamp(speed / CAR.topSpeed, 0, 1.4)
  const controls = readControls()
  const gas = phase === 'racing' || phase === 'countdown' ? Math.max(0, controls.throttle) : 0.3

  // your engine
  const mine = (state.gears[0] ??= gearbox())
  mine.update(speed, gas, phase === 'countdown', dt)
  const pull = mine.pull
  const rate = (mine.rpm / LOOP_RPM) * (1 + 0.004 * Math.sin(now * 31))
  to(sound.mine.rate, rate, 0.02)
  to(sound.under.rate, rate * 0.501, 0.02)
  const revs = mine.rpm / 8000
  to(sound.mine.muffler, lerp(500, 1300, revs) + 3600 * pull * revs)
  to(sound.under.muffler, lerp(260, 700, revs) + 500 * pull)
  to(sound.mine.gain, driving ? lerp(0.22, 0.5, pull) * lerp(0.75, 1, revs) : 0, 0.04)
  to(sound.under.gain, driving ? lerp(0.25, 0.42, pull) : 0, 0.04)

  // the rivals: quieter with distance, from their side, and higher while they come closer
  race.entrants.forEach((entrant, i) => {
    const voice = sound.others[i]
    if (entrant.isPlayer) return
    const { away, side, closing } = heardFrom(player, entrant)
    const gears = (state.gears[i + 1] ??= gearbox())
    const theirSpeed = Math.abs(entrant.car.forwardSpeed)
    gears.update(theirSpeed, phase === 'countdown' ? 0.15 : 0.8, phase === 'countdown', dt)
    to(voice.rate, (gears.rpm / LOOP_RPM) * (0.9 + 0.035 * i) * clamp(1 + closing / 340, 0.8, 1.25), 0.03)
    to(voice.muffler, clamp(3200 - away * 28, 400, 3200))
    to(voice.gain, driving && away < 130 ? LOUDEST_RIVAL / (1 + (away / 9) ** 1.6) : 0)
    to(voice.pan, side * 0.8)
  })

  // nitro
  to(sound.flame.gain, car.boost * 0.5, 0.04)
  to(sound.flame.filter.frequency, 420 + 1100 * car.boost, 0.12)
  to(sound.roar.gain, car.boost * 0.9, 0.05)

  // tyres and air
  const dry = 1 - Math.max(weather.wet, weather.white)
  const braking = controls.throttle < 0 && car.forwardSpeed > 12 ? 0.35 : 0
  const sliding = clamp((Math.abs(car.sideSpeed) - 3.2) / 6, 0, 1)
  const slip = driving && !player.onGrass ? clamp(sliding + braking * dry, 0, 1) * (0.25 + 0.75 * dry) : 0
  to(sound.squeal.gain, slip * 0.75, 0.04)
  to(sound.squeal2.gain, slip * slip * 0.6, 0.04)
  to(sound.squeal.filter.frequency, 880 + 260 * sliding + 90 * Math.sin(now * 23))
  const rough = player.onGrass ? 1 : 0.16 + 0.35 * weather.white
  to(sound.ground.gain, driving ? rough * clamp(speed / 20, 0, 1) * 1.1 : 0)
  to(sound.spray.gain, driving ? weather.wet * clamp(speed / 45, 0, 1) * 0.16 : 0)
  to(sound.wind.gain, driving ? fast ** 2 * 0.2 : 0)
  to(sound.wind.filter.frequency, 380 + 420 * fast)

  // weather
  state.gust = damp(state.gust, 0.55 + 0.45 * Math.sin(now * 0.7) * Math.sin(now * 0.31 + 1), 1.5, dt)
  const blow = Math.max(weather.lightning, 0.35 * weather.white, 0.25 * weather.rain)
  to(sound.rain.gain, weather.rain * 0.24, 0.3)
  to(sound.rainLow.gain, weather.rain * 0.3, 0.3)
  to(sound.drip, weather.rain * 0.55, 0.3)
  to(sound.storm.gain, blow * state.gust * 0.9, 0.3)
  to(sound.storm.filter.frequency, 170 + 230 * state.gust, 0.4)
  if (weather.flash > state.flash + 0.4) {
    // Light is faster than sound: the thunder comes a moment after the lightning.
    const away = 0.35 + Math.random() * 1.9
    sound.once(sound.sounds.thunder, sound.groups.weather, now + away, lerp(1.5, 0.8, away / 2.2), lerp(1.08, 0.8, Math.random()), Math.random() - 0.5)
  }
  state.flash = weather.flash

  // signals and bumps
  if (phase === 'countdown' && Math.ceil(race.countdown) !== state.count) {
    state.count = Math.ceil(race.countdown)
    sound.beep(440, now, 0.16)
  }
  if (phase === 'racing' && state.phase === 'countdown') sound.beep(880, now, 0.5)
  if (phase === 'finished' && state.phase === 'racing') [660, 880, 1100].forEach((f, i) => sound.beep(f, now + i * 0.17, 0.12))
  if (phase !== 'countdown') state.count = 0
  state.phase = phase
  for (const { x, z, impact } of race.bumps) {
    const away = Math.hypot(x - car.x, z - car.z)
    if (away < 60) sound.once(sound.sounds.crash, sound.groups.tyres, now, clamp(impact / 7, 0.2, 1.4) / (1 + away / 8), lerp(0.85, 1.2, Math.random()))
  }
}

function heardFrom(me: Entrant, other: Entrant) {
  const dx = other.car.x - me.car.x
  const dz = other.car.z - me.car.z
  const away = Math.hypot(dx, dz)
  const near = Math.max(away, 3)
  const side = (dx * Math.sin(me.car.heading) + dz * Math.cos(me.car.heading)) / near
  const closing = -((other.car.vx - me.car.vx) * dx + (other.car.vz - me.car.vz) * dz) / near
  return { away, side, closing }
}

let playing: Sound | null = null
/** Browsers only allow sound after a click or a key. Call this from one; calling it again does no harm. */
export function wakeSound() {
  if (typeof AudioContext === 'undefined') return
  try {
    playing ??= buildSound(new AudioContext({ latencyHint: 'interactive' }))
    const audio = playing.audio as AudioContext
    if (audio.state !== 'running') void audio.resume().catch(() => {})
  } catch {
    // No sound card, or not allowed here: the race goes on without sound.
  }
}

/** Called on every frame. */
export function playSound(paused: boolean) {
  if (playing?.audio.state === 'running') updateSound(playing, playing.audio.currentTime, paused)
}
/** Silence, for when the page is hidden: then no more frames come that could turn it down. */
export function hushSound() {
  if (!playing) return
  playing.master.setTargetAtTime(0, playing.audio.currentTime, 0.05)
  // Then switch it off, so that it uses no battery either. The next tap or key wakes it.
  const audio = playing.audio as AudioContext
  setTimeout(() => { if (document.hidden) void audio.suspend().catch(() => {}) }, 250)
}
