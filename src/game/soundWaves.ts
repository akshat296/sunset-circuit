import { clamp, lerp, seededRandom } from './math'

/**
 * The raw sounds, worked out sample by sample. No recordings: each one is a list of numbers between
 * -1 and 1 that the browser plays, most of them in a loop.
 */
export const RATE = 44100

const makeWave = (seconds: number) => new Float32Array(Math.round(seconds * RATE))

/** Makes a wave as loud as asked: level is its average strength, and no peak goes over 1. */
function level(wave: Float32Array, wanted: number) {
  let sum = 0
  for (const v of wave) sum += v * v
  const gain = wanted / Math.sqrt(sum / wave.length)
  for (let i = 0; i < wave.length; i++) wave[i] = Math.tanh(wave[i] * gain)
  return wave
}

/** Blends the end into the start, so that a loop has no click. */
function loop(wave: Float32Array, seconds: number) {
  const overlap = Math.round(seconds * RATE)
  const length = wave.length - overlap
  for (let i = 0; i < overlap; i++) {
    const k = i / overlap
    wave[i] = wave[i] * Math.sqrt(k) + wave[length + i] * Math.sqrt(1 - k)
  }
  return wave.slice(0, length)
}

/** Even hiss, the start of wind, rain, tyres and flames. */
export function hiss() {
  const random = seededRandom(1)
  return loop(makeWave(3.2).map(() => random() * 1.4 - 0.7), 0.2)
}

/** The engine loop is recorded at this many turns a minute. Playing it faster is revving up. */
export const LOOP_RPM = 3000

/**
 * A V8, twelve rounds of its eight cylinders. Each firing is a short thump that rings in the exhaust.
 * No two are the same, which is the difference between an engine and a buzzer.
 */
export function engine() {
  const random = seededRandom(8)
  const round = Math.round((120 / LOOP_RPM) * RATE) // two turns of the crank
  const wave = new Float32Array(round * 12)
  const STRENGTH = [1, 0.72, 0.9, 0.8, 0.97, 0.68, 0.86, 0.78]
  for (let shot = 0; shot < 12 * 8; shot++) {
    const start = Math.round((shot * round) / 8 + (random() - 0.5) * 10)
    const strength = STRENGTH[shot % 8] * lerp(0.88, 1.1, random())
    const ring = lerp(0.95, 1.05, random())
    for (let i = 0; i < RATE * 0.022; i++) {
      const t = i / RATE
      const attack = Math.min(1, i / 12)
      const thump = Math.sin(2 * Math.PI * 95 * t) * Math.exp(-t / 0.007)
      const pipe = Math.sin(2 * Math.PI * 265 * ring * t) * Math.exp(-t / 0.0045)
      const rasp = Math.sin(2 * Math.PI * 720 * ring * t) * Math.exp(-t / 0.0018)
      const gas = (random() - 0.5) * Math.exp(-t / 0.0014)
      const at = (start + i + wave.length) % wave.length
      wave[at] += strength * attack * (thump + 0.75 * pipe + 0.42 * rasp + 0.6 * gas)
    }
  }
  return level(wave, 0.3)
}

/** Single drops on the road and the car. The steady part of the rain is hiss. */
export function drops() {
  const random = seededRandom(3)
  const wave = makeWave(4)
  for (let drop = 0; drop < 1500; drop++) {
    const start = Math.floor(random() * wave.length)
    const pitch = lerp(900, 5200, random() ** 2)
    const strength = 0.12 + random() ** 5
    const fade = lerp(0.0015, 0.006, random())
    for (let i = 0; i < RATE * fade * 6; i++) {
      const t = i / RATE
      wave[(start + i) % wave.length] += strength * Math.exp(-t / fade) * (Math.sin(2 * Math.PI * pitch * t) * 0.5 + (random() - 0.5))
    }
  }
  return level(wave, 0.12)
}

/** One clap of thunder: a crack, then rumbles that roll away. */
export function thunder() {
  const random = seededRandom(6)
  const wave = makeWave(6.5)
  const rolls = Array.from({ length: 9 }, (_, i) => ({ at: i === 0 ? 0.05 : random() ** 1.3 * 4, strength: i === 0 ? 1 : lerp(0.35, 0.9, random()), length: lerp(0.35, 1.1, random()) }))
  let [deep, deeper, sharp] = [0, 0, 0]
  for (let i = 0; i < wave.length; i++) {
    const t = i / RATE
    const noise = random() * 2 - 1
    // Three low-pass filters. The further away the sound seems, the deeper it gets.
    deep += (noise - deep) * lerp(0.045, 0.012, clamp(t / 4, 0, 1))
    deeper += (deep - deeper) * 0.03
    sharp += (noise - sharp) * 0.35
    let roll = 0
    for (const r of rolls) if (t > r.at) roll += r.strength * Math.min(1, (t - r.at) / 0.03) * Math.exp(-(t - r.at) / r.length)
    const crack = Math.exp(-t / 0.09) + 0.6 * Math.exp(-Math.abs(t - 0.16) / 0.04)
    const end = Math.min(1, (6.5 - t) / 1.5)
    wave[i] = (roll * (deep * 2.2 + deeper * 9) + crack * sharp * 0.5) * end
  }
  return level(wave, 0.24)
}

/** Two cars touching: a dull thud with some rattling plastic. */
export function crash() {
  const random = seededRandom(12)
  const wave = makeWave(0.45)
  let soft = 0
  for (let i = 0; i < wave.length; i++) {
    const t = i / RATE
    soft += (random() * 2 - 1 - soft) * 0.18
    const thud = Math.sin(2 * Math.PI * (78 - 40 * t) * t) * Math.exp(-t / 0.07)
    const rattle = Math.sin(2 * Math.PI * 410 * t) * Math.sin(2 * Math.PI * 633 * t) * Math.exp(-t / 0.05)
    wave[i] = thud + soft * 1.6 * Math.exp(-t / 0.06) + 0.35 * rattle
  }
  return level(wave, 0.22)
}
