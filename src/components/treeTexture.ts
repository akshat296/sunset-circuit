import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace } from 'three'
import { lerp, seededRandom } from '../game/math'

/**
 * One picture with everything a tree needs, drawn in code. Four squares:
 *   0, 0  a cluster of broad leaves      1, 0  a branch of a spruce, from left to right
 *   0, 1  a cluster of small leaves      1, 1  bark: rough on the left half, birch on the right
 * It is grey: the colour comes from each tree. The empty parts between the leaves are see-through.
 */
const SIZE = 512
const CELL = SIZE / 2

const pixels = new Uint8Array(SIZE * SIZE * 4)

/** Paints one leaf: a pointed oval of the given length and width, with one half lighter than the other. */
function leaf(cellX: number, cellY: number, x: number, y: number, length: number, width: number, turn: number, shade: number) {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const reach = Math.ceil(length / 2 + 1)
  for (let py = Math.floor(y - reach); py <= y + reach; py++) {
    for (let px = Math.floor(x - reach); px <= x + reach; px++) {
      if (px < 3 || py < 3 || px >= CELL - 3 || py >= CELL - 3) continue
      const along = ((px - x) * cos + (py - y) * sin) / (length / 2)
      const across = (py - y) * cos - (px - x) * sin
      if (Math.abs(along) >= 1) continue
      const cover = Math.min(1, (width / 2) * (1 - along * along) - Math.abs(across) + 0.5)
      if (cover <= 0) continue
      const k = ((cellY * CELL + py) * SIZE + cellX * CELL + px) * 4
      const light = shade * (across > 0 ? 1.08 : 0.92) * (Math.abs(across) < 0.6 && width > 6 ? 0.85 : 1)
      const value = Math.min(255, light * 255)
      for (let c = 0; c < 3; c++) pixels[k + c] = lerp(pixels[k + c], value, cover)
      pixels[k + 3] = Math.max(pixels[k + 3], cover * 255)
    }
  }
}

function cluster(cellX: number, cellY: number, count: number, length: number, width: number, seed: number) {
  const random = seededRandom(seed)
  const middle = CELL / 2
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2
    // Dense in the middle, with loose leaves around it.
    const r = random() ** 0.62 * (middle - length * 0.4)
    // The first leaves are the ones deep inside, so they are darker.
    const shade = lerp(0.42, 0.95, i / count) * lerp(0.85, 1.1, random())
    const turn = angle + (random() - 0.5) * 2.2
    leaf(cellX, cellY, middle + Math.cos(angle) * r, middle + Math.sin(angle) * r, length * lerp(0.7, 1.15, random()), width, turn, shade)
  }
}

function spruceBranch() {
  const random = seededRandom(5)
  const middle = CELL / 2
  for (let layer = 0; layer < 2; layer++) {
    for (let x = 8; x < CELL - 14; x += 5) {
      const along = x / CELL
      const reach = (CELL * 0.46) * Math.min(1, along * 4 + 0.45) * (1 - along ** 2.2) + 6
      for (const side of [-1, 1]) {
        // A twig that points outwards and forwards, with needles along it.
        const angle = side * lerp(1.0, 0.7, along) + (random() - 0.5) * 0.3
        const length = reach * lerp(0.7, 1.05, random())
        for (let d = 0; d < length; d += 4) {
          const [tx, ty] = [x + Math.cos(angle) * d, middle + Math.sin(angle) * d]
          const shade = lerp(0.4, 0.75, layer) + 0.25 * (d / length)
          for (const lean of [-0.6, 0.6]) leaf(1, 0, tx, ty, 13, 2.6, angle + lean + (random() - 0.5) * 0.3, shade * lerp(0.85, 1.1, random()))
        }
      }
    }
  }
}

function bark() {
  const random = seededRandom(9)
  const half = CELL / 2
  const columns = Array.from({ length: half }, () => random())
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const birch = x >= half
      const ridge = columns[(x + Math.round(Math.sin(y * 0.07 + x * 0.3) * 1.5) + half) % half]
      const value = birch ? 0.86 + 0.1 * random() : 0.5 + 0.35 * ridge + 0.12 * random()
      const k = ((CELL + y) * SIZE + CELL + x) * 4
      pixels.fill(value * 255, k, k + 3)
      pixels[k + 3] = 255
    }
  }
  // The dark marks on a birch.
  for (let i = 0; i < 70; i++) {
    const [x0, y0, w, h] = [half + random() * half, random() * CELL, 6 + random() * 34, 1 + random() * 4]
    for (let y = Math.floor(y0); y < Math.min(CELL, y0 + h); y++) {
      for (let x = Math.floor(x0); x < Math.min(CELL, x0 + w); x++) {
        const k = ((CELL + y) * SIZE + CELL + x) * 4
        pixels.fill(45, k, k + 3)
      }
    }
  }
}

function makeTexture() {
  cluster(0, 0, 190, 37, 18, 1)
  cluster(0, 1, 330, 21, 10, 2)
  spruceBranch()
  bark()
  // Colour for the see-through parts too. Otherwise far trees get a black outline.
  for (let k = 0; k < pixels.length; k += 4) if (!pixels[k + 3]) pixels.fill(150, k, k + 3)
  const texture = new DataTexture(pixels, SIZE, SIZE, RGBAFormat)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

export const treeTexture = makeTexture()
