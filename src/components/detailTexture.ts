import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three'
import { seededRandom } from '../game/math'

/**
 * One picture of procedural noise that every surface shares. Working noise out per pixel is slow,
 * looking it up is nearly free. It repeats without a seam.
 *   red, green: a normal map, the slope of the bumps
 *   blue: large soft patches
 *   alpha: fine grain
 */
const SIZE = 256

/** Smooth noise that repeats after `cells` cells. Returns 0 to 1. */
function noise(cells: number, seed: number) {
  const random = seededRandom(seed)
  const grid = Float32Array.from({ length: cells * cells }, random)
  const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)]
  const smooth = (t: number) => t * t * (3 - 2 * t)
  return (u: number, v: number) => {
    const [x, y] = [u * cells, v * cells]
    const [x0, y0] = [Math.floor(x), Math.floor(y)]
    const [fx, fy] = [smooth(x - x0), smooth(y - y0)]
    const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx
    const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx
    return top * (1 - fy) + bottom * fy
  }
}

/** Several sizes of noise on top of each other. */
function layered(cells: number[], seed: number) {
  const layers = cells.map((c, i) => noise(c, seed + i))
  const total = cells.reduce((sum, _, i) => sum + 0.55 ** i, 0)
  return Float32Array.from({ length: SIZE * SIZE }, (_, i) => {
    const [u, v] = [(i % SIZE) / SIZE, Math.floor(i / SIZE) / SIZE]
    return layers.reduce((sum, layer, k) => sum + layer(u, v) * 0.55 ** k, 0) / total
  })
}

function makeTexture() {
  const patches = layered([4, 8, 16, 32], 1)
  const grain = layered([64, 128], 20)
  const bumps = layered([16, 32, 64, 128], 40)
  const pixels = new Uint8Array(SIZE * SIZE * 4)
  const wrap = (n: number) => (n + SIZE) % SIZE
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x
      const slopeX = bumps[y * SIZE + wrap(x + 1)] - bumps[y * SIZE + wrap(x - 1)]
      const slopeY = bumps[wrap(y + 1) * SIZE + x] - bumps[wrap(y - 1) * SIZE + x]
      const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)))
      pixels[i * 4] = byte(0.5 - slopeX * 2.4)
      pixels[i * 4 + 1] = byte(0.5 - slopeY * 2.4)
      pixels[i * 4 + 2] = byte((patches[i] - 0.5) * 1.7 + 0.5)
      pixels[i * 4 + 3] = byte((grain[i] - 0.5) * 1.5 + 0.5)
    }
  }
  const texture = new DataTexture(pixels, SIZE, SIZE, RGBAFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

export const detailTexture = makeTexture()
