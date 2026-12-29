import { clamp } from './math'

/**
 * Keeps the game smooth, and writes down what went wrong when it wasn't.
 *
 * When frames come late, the picture is drawn at a slightly lower resolution, and higher again when
 * there is time to spare. Nothing has to be rebuilt for that, so it can happen in the middle of a race.
 */
const LATE = 21 // milliseconds between two frames. 60 frames a second leaves 16.7
const FREEZE = 70
const WINDOW = 30 // frames
const LOWEST = 0.55
const DOWN = 0.1
const UP = 0.05

export interface Freeze {
  /** Milliseconds, and how many of them the game's own code took. */
  length: number
  work: number
  /** Milliseconds the page itself was busy, in browsers that can tell. */
  page: number
  /** Milliseconds the graphics card needed for the frame before. */
  card: number
  at: number
  note: string
}

export const pace = {
  /** The share of the full resolution that is drawn now, 0.55 to 1. */
  resolution: 1,
  /** Even the lowest resolution is too much. */
  struggling: false,
  framesPerSecond: 60,
  /** Seconds between the last two pictures. */
  seconds: 0,
  freezes: [] as Freeze[],
}

let last = -Infinity
let started = 0
let work = 0
let late = 0
let counted = 0
let total = 0
let calm = 0
let ceiling = 1
let sinceRaise = Infinity
let note = ''
let cardTime = 0

// Chrome reports when the page was busy for long. What is left of a freeze was the graphics card, or another program.
try {
  new PerformanceObserver((list) => {
    for (const { startTime, duration } of list.getEntries()) {
      const freeze = pace.freezes.find((f) => startTime < f.at && startTime + duration > f.at - f.length)
      if (freeze) freeze.page = Math.max(freeze.page, Math.round(duration))
    }
  }).observe({ type: 'long-animation-frame' })
} catch {
  // not in this browser
}

/** How long the graphics card takes for a frame, from the moment it got the work. */
const waiting: { sync: WebGLSync; since: number }[] = []
export function watchCard(gl: WebGL2RenderingContext, now: number) {
  while (waiting.length && gl.getSyncParameter(waiting[0].sync, gl.SYNC_STATUS) === gl.SIGNALED) {
    const { sync, since } = waiting.shift()!
    cardTime = now - since
    gl.deleteSync(sync)
  }
  const sync = waiting.length < 4 && gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (sync) waiting.push({ sync, since: now })
}

let shown: number | null = null
/**
 * Seconds since the last picture on the screen. The clock that three.js offers is read when the code gets
 * its turn, a few milliseconds early or late, and at 200 km/h a millisecond is 6 centimetres of road.
 * The browser's own time stamp for the picture doesn't wobble. measured = what to use where there is none.
 */
export function pictureTime(measured: number) {
  const now = document.timeline?.currentTime
  const before = shown
  shown = typeof now === 'number' ? now : null
  pace.seconds = shown === null || before === null || shown < before ? measured : (shown - before) / 1000
  return pace.seconds
}

/** Call at the start of every frame. */
export function frameStarts(now: number) {
  const gap = now - last
  last = started = now
  if (gap > 2000 || gap <= 0) return resetWindow() // the tab was hidden
  if (gap > FREEZE) {
    pace.freezes.push({ length: Math.round(gap), work: Math.round(work), page: 0, card: Math.round(cardTime), at: now, note })
    if (pace.freezes.length > 40) pace.freezes.shift()
  }
  counted++
  total += gap
  if (gap > LATE) late++
  sinceRaise++
  if (counted === WINDOW) adjust()
}

/** Call when a frame has been handed to the graphics card. happening = what to write down about it. */
export function frameEnds(now: number, happening: string) {
  work = now - started
  note = happening
}

export function forgetFreezes() {
  pace.freezes.length = 0
  resetWindow()
}

function resetWindow() {
  late = counted = total = 0
}

function adjust() {
  const share = late / counted
  const average = total / counted
  pace.framesPerSecond = Math.round(1000 / average)
  resetWindow()

  if (share > 0.2) {
    // Too much right after going up: this computer's limit is just below.
    if (sinceRaise < WINDOW * 5) ceiling = Math.max(LOWEST, pace.resolution - UP)
    pace.struggling = pace.resolution <= LOWEST && share > 0.5
    pace.resolution = clamp(pace.resolution - DOWN, LOWEST, 1)
    calm = 0
  } else if (share === 0 && ++calm >= 8) {
    calm = 0
    pace.struggling = false
    if (pace.resolution < ceiling) {
      pace.resolution = clamp(pace.resolution + UP, LOWEST, ceiling)
      sinceRaise = 0
    }
  } else if (share > 0) calm = 0
}

/** One line per freeze, to copy and send to whoever can fix it. */
export const freezeReport = () =>
  [
    `Sunset Circuit: freezes ${pace.freezes.length}, ${pace.framesPerSecond} frames a second, resolution ${Math.round(pace.resolution * 100)}%`,
    ...pace.freezes.map((f) => `${f.length} ms, game code ${f.work} ms, page ${f.page} ms, graphics card ${f.card} ms: ${f.note}`),
  ].join('\n')
