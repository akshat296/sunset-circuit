import { create } from 'zustand'
import { LEVELS, MODES, RACE, WEATHERS, type Mode, type Weather, type WeatherChoice } from '../config'
import { changeProgress, finishLevel, isOpen, useLevels } from './levels'
import { race, setUpGrid, standings, startCountdown, type Phase } from './race'
import { forgetFreezes } from './pace'
import { setTrack } from './track'
import { chooseWeather, restartWeather, weather } from './weather'

export interface ResultRow {
  name: string
  color: string
  isPlayer: boolean
  finishTime: number | null
  bestLap: number | null
}

/** What the text on the screen shows. React only re-renders the parts that changed. */
interface Hud {
  phase: Phase
  paused: boolean
  countdown: number
  lap: number
  position: number
  time: number
  lapTime: number
  bestLap: number | null
  /** Your fastest lap ever in this browser, in the weather you picked. */
  record: number | null
  newRecord: boolean
  kmh: number
  /** How full the nitro tank is, in percent. */
  nitro: number
  boosting: boolean
  wrongWay: boolean
  onGrass: boolean
  resets: number
  /** Goes up by one with every new race, so the 3D cars start afresh. */
  raceNumber: number
  /** Goes up by one with every other track, so the landscape is built again. */
  trackNumber: number
  /** The race you just finished opened the next level. */
  opened: boolean
  results: ResultRow[]
  /** The computer can't keep up, even at the lowest sharpness. */
  slow: boolean
  weatherChoice: WeatherChoice
  /** The kind of weather it is now. */
  weather: Weather
}

/** Rain makes laps slower, so each weather has its own record on each track. */
const recordKey = (choice: WeatherChoice) => {
  const key = `car-race:record:${LEVELS[useLevels.getState().level].id}`
  return choice === 'clear' ? key : `${key}:${choice}`
}

function loadRecord(choice: WeatherChoice) {
  try {
    return Number(localStorage.getItem(recordKey(choice))) || null
  } catch {
    return null // storage can be switched off
  }
}
function saveRecord(seconds: number) {
  try {
    localStorage.setItem(recordKey(weather.choice), String(seconds))
  } catch {
    // then the record only lasts until the page closes
  }
}

export const useHud = create<Hud>(() => ({
  phase: 'menu',
  paused: false,
  countdown: RACE.countdown,
  lap: 1,
  position: RACE.startPosition,
  time: 0,
  lapTime: 0,
  bestLap: null,
  record: null,
  newRecord: false,
  kmh: 0,
  nitro: 0,
  boosting: false,
  wrongWay: false,
  onGrass: false,
  resets: 0,
  raceNumber: 0,
  trackNumber: 0,
  opened: false,
  results: [],
  slow: false,
  weatherChoice: 'clear',
  weather: 'clear',
}))

export const weatherChoices: { choice: WeatherChoice; label: string }[] = [
  ...Object.entries(WEATHERS).map(([choice, { label }]) => ({ choice: choice as Weather, label })),
  { choice: 'changing', label: 'Changing' },
]

export function pickWeather(choice: WeatherChoice) {
  chooseWeather(choice)
  useHud.setState({ weatherChoice: choice, weather: weather.kind, record: loadRecord(choice) })
}

/** Numbers that never stand still are shown this often. More only costs time, nobody can read it. */
const TICK = 1000 / 15
let lastTick = 0

/** Copies the race into the store. Called after every frame. */
export function publishRace() {
  const { player, phase } = race
  const { record, newRecord } = useHud.getState()
  const isRecord = player.bestLap !== null && (record === null || player.bestLap < record)
  if (isRecord) saveRecord(player.bestLap!)
  const order = standings()
  const justFinished = phase === 'finished' && useHud.getState().phase !== 'finished'
  if (justFinished) useHud.setState({ opened: finishLevel(order.indexOf(player) + 1) })
  const tick = performance.now() - lastTick > TICK
  if (tick) lastTick = performance.now()

  useHud.setState({
    phase,
    countdown: Math.ceil(race.countdown),
    lap: Math.min(player.lapsDone + 1, race.mode.laps),
    position: order.indexOf(player) + 1,
    weather: weather.kind,
    bestLap: player.bestLap,
    record: isRecord ? player.bestLap : record,
    newRecord: newRecord || isRecord,
    wrongWay: phase === 'racing' && player.wrongWayFor > 0.8 && player.car.forwardSpeed > 0,
    onGrass: phase === 'racing' && player.onGrass,
    boosting: player.car.boosting,
    resets: race.playerResets,
    ...(tick && {
      time: player.finishTime ?? race.time,
      lapTime: race.time - player.lapStartedAt,
      kmh: Math.round(Math.abs(player.car.forwardSpeed) * 3.6),
      nitro: Math.round(player.car.nitro * 100),
    }),
    ...(phase === 'finished' && tick && {
      results: order.map(({ name, color, isPlayer, finishTime, bestLap }) => ({
        name, color, isPlayer, finishTime, bestLap,
      })),
    }),
  })
}

export function startRace() {
  startCountdown()
  restartWeather()
  forgetFreezes()
  lastTick = 0
  useHud.setState((hud) => ({ paused: false, newRecord: false, opened: false, results: [], raceNumber: hud.raceNumber + 1 }))
  publishRace()
}

export function backToMenu() {
  setUpGrid()
  restartWeather()
  lastTick = 0
  useHud.setState((hud) => ({ paused: false, results: [], raceNumber: hud.raceNumber + 1 }))
  publishRace()
}

export function togglePause() {
  const { phase, paused } = useHud.getState()
  if (phase === 'racing' || phase === 'countdown') useHud.setState({ paused: !paused })
}

/** Goes to another track. Building its landscape takes a moment, so it only happens in the menus. */
export function pickLevel(level: number) {
  if (!LEVELS[level] || !isOpen(level, useLevels.getState().places)) return
  const other = level !== useLevels.getState().level
  changeProgress({ level })
  if (!other) return
  setTrack(LEVELS[level])
  useHud.setState((hud) => ({ trackNumber: hud.trackNumber + 1 }))
  pickWeather(LEVELS[level].weather)
  backToMenu()
}

export function pickMode(mode: Mode) {
  changeProgress({ mode })
  race.mode = MODES[mode]
  setUpGrid()
  useHud.setState((hud) => ({ raceNumber: hud.raceNumber + 1 }))
}

export function nextLevel() {
  pickLevel(useLevels.getState().level + 1)
  startRace()
}

// Carry on where you left off last time.
{
  const { level, mode } = useLevels.getState()
  race.mode = MODES[mode]
  if (level) setTrack(LEVELS[level])
  setUpGrid()
  pickWeather(LEVELS[level].weather)
}
