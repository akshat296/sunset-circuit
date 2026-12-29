import { BufferGeometry, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three'
import { lerp, seededRandom } from '../game/math'

/**
 * Six kinds of trees and a bush, built from a trunk, branches and many small pictures of leaves. Each kind comes
 * in two versions: a full one for close by, and one with fewer, bigger leaves for further away.
 * All sizes are metres.
 */
type Cell = 'broad' | 'small' | 'spruce'
const CELLS: Record<Cell, [number, number]> = { broad: [0, 0], small: [0, 0.5], spruce: [0.5, 0] }

interface Blob {
  at: [number, number, number]
  size: [number, number, number]
}

class Builder {
  positions: number[] = []
  normals: number[] = []
  colors: number[] = []
  uvs: number[] = []
  /** 1 = a leaf, which takes the colour of its tree and moves in the wind. 0 = wood. */
  leaves: number[] = []

  corner(p: Vector3, n: Vector3, color: [number, number, number], u: number, v: number, leaf: number) {
    this.positions.push(p.x, p.y, p.z)
    this.normals.push(n.x, n.y, n.z)
    this.colors.push(...color)
    this.uvs.push(u, v)
    this.leaves.push(leaf)
  }

  /** A four-cornered picture. The corners go round, starting at the lower left of the picture. */
  quad(corners: Vector3[], normals: Vector3[], shades: number[], cell: Cell) {
    const [u, v] = CELLS[cell]
    const at = [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]]
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const s = shades[i]
      this.corner(corners[i], normals[i], [s, s, s], u + at[i][0], v + at[i][1], 1)
    }
  }

  /** A piece of trunk or branch that gets thinner. */
  wood(from: Vector3, to: Vector3, thick: number, thin: number, color: [number, number, number], birch = false, sides = 7) {
    const axis = to.clone().sub(from)
    const length = axis.length()
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize())
    const ring = (i: number, r: number) => new Vector3(Math.cos((i / sides) * Math.PI * 2), 0, Math.sin((i / sides) * Math.PI * 2)).multiplyScalar(r).applyQuaternion(turn)
    for (let i = 0; i < sides; i++) {
      const points = [
        [from, i, thick, 0], [from, i + 1, thick, 0], [to, i + 1, thin, 1],
        [from, i, thick, 0], [to, i + 1, thin, 1], [to, i, thin, 1],
      ] as [Vector3, number, number, number][]
      // Clockwise from outside would be hidden, but both sides are drawn anyway.
      for (const [base, k, r, up] of points) {
        const u = (birch ? 0.755 : 0.505) + ((k / sides) * 0.98) * 0.24
        this.corner(base.clone().add(ring(k, r)), ring(k, 1), color, u, 0.51 + Math.min(0.48, up * length * 0.05), 0)
      }
    }
  }

  build() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2))
    g.setAttribute('leaf', new Float32BufferAttribute(this.leaves, 1))
    return g
  }
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z)

/** Leaves all over a few blobs. They are lit as if the whole crown were one soft ball. */
function foliage(b: Builder, blobs: Blob[], count: number, size: number, cell: Cell, seed: number, droop = 0) {
  const random = seededRandom(seed)
  const low = Math.min(...blobs.map((o) => o.at[1] - o.size[1]))
  const high = Math.max(...blobs.map((o) => o.at[1] + o.size[1]))
  const middle = v(0, lerp(low, high, 0.42), 0)
  const volumes = blobs.map((o) => (o.size[0] * o.size[1] * o.size[2]) ** (2 / 3))
  const total = volumes.reduce((a, x) => a + x, 0)
  const basis = new Matrix4()
  blobs.forEach((blob, which) => {
    const n = Math.round((count * volumes[which]) / total)
    for (let i = 0; i < n; i++) {
      // Spread evenly over the ball, most of them near its surface.
      const y = 1 - (2 * (i + 0.5)) / n
      const around = i * 2.39996 + random() * 0.7
      const flat = Math.sqrt(1 - y * y)
      const depth = lerp(0.62, 1, random() ** 0.6)
      const out = v(Math.cos(around) * flat, y, Math.sin(around) * flat)
      const place = v(...blob.at).add(out.clone().multiply(v(...blob.size)).multiplyScalar(depth))
      const face = out.clone().add(v(random() - 0.5, random() - 0.5 + 0.25, random() - 0.5).multiplyScalar(1.7)).normalize()
      const side = v(random() - 0.5, (random() - 0.5) * (1 - droop), random() - 0.5).cross(face).normalize()
      const up = face.clone().cross(side)
      basis.makeBasis(side, up, face)
      const half = (size / 2) * lerp(0.75, 1.25, random())
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => v(x * half, z * half * (1 + droop), 0).applyMatrix4(basis).add(place))
      const soft = corners.map((c) => c.clone().sub(middle).normalize().lerp(out, 0.35).add(v(0, 0.25, 0)).normalize())
      // Darker low down and deep inside, where less light gets.
      const shades = corners.map((c) => lerp(0.5, 1.12, (c.y - low) / (high - low)) * lerp(0.55, 1, (depth - 0.62) / 0.38))
      b.quad(corners, soft, shades, cell)
    }
  })
}

const BROWN: [number, number, number] = [0.2, 0.13, 0.09]
const GREY: [number, number, number] = [0.27, 0.23, 0.19]
const RED: [number, number, number] = [0.42, 0.2, 0.1]
const WHITE: [number, number, number] = [0.8, 0.78, 0.74]

/** A trunk that splits into branches towards the blobs. */
function frame(b: Builder, blobs: Blob[], fork: number, thick: number, color: [number, number, number], full: boolean, birch = false) {
  const top = v(0, fork, 0)
  b.wood(v(0, -0.6, 0), v(0, 0.5, 0), thick * 1.35, thick, color, birch, full ? 8 : 5)
  b.wood(v(0, 0.5, 0), top, thick, thick * 0.7, color, birch, full ? 8 : 5)
  for (const blob of full ? blobs : blobs.slice(0, 1)) b.wood(top, v(...blob.at), thick * 0.55, thick * 0.12, color, birch, full ? 5 : 3)
}

function broadleaf(options: {
  blobs: Blob[]; fork: number; thick: number; bark: [number, number, number]; birch?: boolean
  cell: Cell; leaves: number; size: number; seed: number; droop?: number
}) {
  return [true, false].map((full) => {
    const { blobs, fork, thick, bark, birch, cell, leaves, size, seed, droop } = options
    const b = new Builder()
    frame(b, blobs, fork, thick, bark, full, birch)
    foliage(b, blobs, full ? leaves : leaves * 0.22, full ? size : size * 1.75, cell, seed, droop)
    return b.build()
  }) as [BufferGeometry, BufferGeometry]
}

/** Rings of drooping branches, each a little roof of two pictures, so it looks full from every side. */
function spruce() {
  return [true, false].map((full) => {
    const b = new Builder()
    const random = seededRandom(12)
    const HEIGHT = 14
    b.wood(v(0, -0.6, 0), v(0, HEIGHT * 0.9, 0), 0.3, 0.05, BROWN, false, full ? 7 : 4)
    const tiers = full ? 18 : 10
    for (let tier = 0; tier < tiers; tier++) {
      const up = tier / (tiers - 1)
      const y = lerp(2.6, HEIGHT - 0.1, up ** 0.95)
      const reach = lerp(3.3, 0.55, up ** 0.85)
      const branches = full ? Math.round(lerp(8, 5, up)) : 4
      const spin = random() * 6
      for (let i = 0; i < branches; i++) {
        const angle = spin + ((i + (random() - 0.5) * 0.4) / branches) * Math.PI * 2
        const out = v(Math.cos(angle), 0, Math.sin(angle))
        const side = v(-out.z, 0, out.x)
        const length = reach * lerp(0.82, 1.12, random())
        const wide = length * (full ? 0.55 : 0.85)
        const root = v(0, y, 0)
        const tip = out.clone().multiplyScalar(length).add(v(0, y - length * lerp(0.6, 0.75, up), 0))
        const sag = wide * 0.8
        // The picture runs along the branch. Its middle line is the ridge of the roof.
        for (const s of [-1, 1]) {
          const edge = (p: Vector3) => p.clone().addScaledVector(side, s * wide).add(v(0, -sag, 0))
          const corners = [root, tip, edge(tip), edge(root)]
          const normals = corners.map((_, k) => out.clone().multiplyScalar(0.8).addScaledVector(side, k > 1 ? s * 0.5 : 0).add(v(0, 0.75, 0)).normalize())
          const light = lerp(0.72, 1.1, up)
          const shades = [0.45, 1.05, 0.95, 0.4].map((x) => x * light)
          const [u0, v0] = CELLS.spruce
          const uv = [[0, 0.25], [0.5, 0.25], [0.5, s > 0 ? 0.5 : 0], [0, s > 0 ? 0.5 : 0]]
          for (const k of [0, 1, 2, 0, 2, 3]) {
            b.corner(corners[k], normals[k], [shades[k], shades[k], shades[k]], u0 + uv[k][0], v0 + uv[k][1], 1)
          }
        }
      }
    }
    return b.build()
  }) as [BufferGeometry, BufferGeometry]
}

export interface TreeKind {
  name: string
  /** Close by, and far away. */
  shapes: [BufferGeometry, BufferGeometry]
  /** Leaf colours to choose from. */
  leaves: string[]
  /** How common it is. 0 = not a tree: bushes are planted on their own. */
  share: number
}

export const makeTreeKinds = (): TreeKind[] => [
  { name: 'Spruce', shapes: spruce(), leaves: ['#35552c', '#2f4c2f', '#40602f'], share: 5 },
  {
    name: 'Oak',
    shapes: broadleaf({
      blobs: [
        { at: [0, 7.2, 0], size: [3, 2.5, 3] }, { at: [2.5, 5.9, 0.8], size: [2.3, 1.9, 2.2] },
        { at: [-2.4, 6.1, -0.9], size: [2.3, 1.9, 2.3] }, { at: [0.6, 5.7, -2.5], size: [2.2, 1.8, 2.1] },
        { at: [-0.7, 5.6, 2.5], size: [2.2, 1.8, 2.1] },
      ],
      fork: 2.9, thick: 0.42, bark: GREY, cell: 'broad', leaves: 170, size: 2.1, seed: 3,
    }),
    leaves: ['#5d7a2c', '#6c832f', '#4f6e2b'], share: 4,
  },
  {
    name: 'Birch',
    shapes: broadleaf({
      blobs: [
        { at: [0, 9.6, 0], size: [1.3, 2, 1.3] }, { at: [0.6, 7.4, 0.3], size: [1.8, 1.9, 1.7] },
        { at: [-0.6, 5.7, -0.3], size: [1.8, 1.8, 1.9] },
      ],
      fork: 5, thick: 0.17, bark: WHITE, birch: true, cell: 'small', leaves: 130, size: 1.55, seed: 4, droop: 0.4,
    }),
    leaves: ['#93973a', '#a8a03c', '#7f8f38'], share: 3,
  },
  {
    name: 'Scots pine',
    shapes: broadleaf({
      blobs: [
        { at: [0.3, 11.6, 0], size: [2.2, 1.2, 2.1] }, { at: [1.6, 9.8, 0.7], size: [1.8, 0.8, 1.6] },
        { at: [-1.6, 9.3, -0.4], size: [1.8, 0.8, 1.7] }, { at: [0.2, 8.4, -1.5], size: [1.5, 0.65, 1.4] },
      ],
      fork: 7.6, thick: 0.27, bark: RED, cell: 'small', leaves: 130, size: 1.7, seed: 5,
    }),
    leaves: ['#4a6638', '#3f5c35'], share: 3,
  },
  {
    name: 'Poplar',
    shapes: broadleaf({
      blobs: [
        { at: [0, 4.6, 0], size: [1.15, 3, 1.15] }, { at: [0, 9, 0], size: [1.25, 3.6, 1.25] },
        { at: [0, 13, 0], size: [0.75, 2.7, 0.75] },
      ],
      fork: 1.6, thick: 0.25, bark: GREY, cell: 'small', leaves: 160, size: 1.5, seed: 6,
    }),
    leaves: ['#6b7f30', '#7d8a33'], share: 1.2,
  },
  {
    name: 'Maple',
    shapes: broadleaf({
      blobs: [
        { at: [0, 6.6, 0], size: [2.4, 2.4, 2.4] }, { at: [1.3, 4.9, 0.9], size: [2, 1.8, 2] },
        { at: [-1.3, 4.8, -0.8], size: [2, 1.8, 2] },
      ],
      fork: 2.3, thick: 0.27, bark: BROWN, cell: 'broad', leaves: 140, size: 1.8, seed: 8,
    }),
    leaves: ['#c2561d', '#d07a22', '#b5391c', '#c99a2b'], share: 1.6,
  },
  {
    name: 'Bush',
    shapes: broadleaf({
      blobs: [
        { at: [0, 0.55, 0], size: [0.85, 0.6, 0.8] }, { at: [0.75, 0.4, 0.25], size: [0.6, 0.45, 0.6] },
        { at: [-0.65, 0.4, -0.3], size: [0.6, 0.42, 0.55] },
      ],
      fork: 0.15, thick: 0.05, bark: BROWN, cell: 'small', leaves: 34, size: 0.95, seed: 9,
    }),
    leaves: ['#566f2b', '#6b7a30', '#7c7a35', '#4c6430'], share: 0,
  },
]
