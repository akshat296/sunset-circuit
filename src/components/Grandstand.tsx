import { useMemo } from 'react'
import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute, Matrix4, Quaternion,
  SphereGeometry, Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { lerp, seededRandom } from '../game/math'
import { pointAt } from '../game/track'
import { builtMaterial, crowdMaterial, plainMaterial } from './materials'
import { GRANDSTAND } from './places'
import { inMirror } from './Renderer'
import { Scatter, type Placement } from './Scatter'

const ROWS = 9
const ROW_DEPTH = 0.92
const RISE = 0.44
const FRONT = 1.5 // height of the first row
const SECTIONS = 5
const AISLE = 1.5
const SEAT = 0.62
const LENGTH = GRANDSTAND.to - GRANDSTAND.from
const SECTION = LENGTH / SECTIONS
const DEEP = ROWS * ROW_DEPTH
const BACK = FRONT + ROWS * RISE

/** Collects boxes and panels into one shape, each with its own colour. x is along the road, z away from it. */
class Kit {
  parts: BufferGeometry[] = []
  add(shape: BufferGeometry, css: string, x = 0, y = 0, z = 0, turn: [number, number, number] = [0, 0, 0]) {
    const g = shape.index ? shape.toNonIndexed() : shape
    g.deleteAttribute('uv')
    g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1)))
    const c = new Color(css)
    const count = g.getAttribute('position').count
    g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [c.r, c.g, c.b]).flat(), 3))
    this.parts.push(g)
  }
  box(size: [number, number, number], css: string, x: number, y: number, z: number, turn?: [number, number, number]) {
    this.add(new BoxGeometry(...size), css, x, y, z, turn)
  }
  /** A round bar from one point to another. */
  bar(from: Vector3, to: Vector3, radius: number, css: string, sides = 6) {
    const axis = to.clone().sub(from)
    const g = new CylinderGeometry(radius, radius, axis.length(), sides, 1, true)
    g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.clone().normalize()))
    this.add(g, css, ...from.clone().lerp(to, 0.5).toArray())
  }
  build() {
    return mergeGeometries(this.parts)
  }
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
/** The roof seen from the side: [away from the road, height]. It hangs over the seats without pillars in front. */
const ROOF: [number, number][] = [[DEEP + 2.6, 9.6], [DEEP + 0.8, 10.7], [DEEP - 1.6, 11.3], [DEEP - 4.4, 11.55], [-0.4, 11.5]]

function building() {
  const kit = new Kit()
  const [CONCRETE, DARK, STEEL, WHITE] = ['#a5a4a6', '#5f6068', '#d9dce1', '#eceff2']
  // Steps, with a darker riser under each so that the rows can be told apart.
  for (let row = 0; row < ROWS; row++) {
    const top = FRONT + row * RISE
    kit.box([LENGTH, 0.14, ROW_DEPTH + 0.04], CONCRETE, 0, top - 0.07, (row + 0.5) * ROW_DEPTH)
    kit.box([LENGTH, RISE, 0.06], '#7f7e84', 0, top - RISE / 2 - 0.02, row * ROW_DEPTH + 0.02)
    // Two small steps per row in the aisles, with a bright edge.
    for (let i = 1; i < SECTIONS; i++) {
      const x = i * SECTION - LENGTH / 2
      kit.box([AISLE - 0.25, RISE / 2, ROW_DEPTH / 2], '#bab9ba', x, top + RISE / 4, (row + 0.75) * ROW_DEPTH)
      kit.box([AISLE - 0.25, 0.03, 0.06], '#e2b52f', x, top + RISE / 2 + 0.005, (row + 0.52) * ROW_DEPTH)
    }
  }
  // Front wall with a coloured band, and a rail on top of it.
  kit.box([LENGTH, FRONT, 0.2], '#d6d7da', 0, FRONT / 2, -0.1)
  kit.box([LENGTH + 0.02, 0.5, 0.04], '#b8231b', 0, FRONT * 0.62, -0.22)
  kit.box([LENGTH + 0.02, 0.06, 0.045], WHITE, 0, FRONT * 0.62 - 0.32, -0.22)
  for (const height of [0.45, 0.95]) kit.bar(v(-LENGTH / 2, FRONT + height, -0.05), v(LENGTH / 2, FRONT + height, -0.05), 0.03, STEEL)
  for (let x = -LENGTH / 2; x <= LENGTH / 2; x += 2) kit.bar(v(x, FRONT, -0.05), v(x, FRONT + 0.95, -0.05), 0.025, STEEL, 4)
  // Side walls that climb with the rows.
  for (const side of [-1, 1]) {
    for (let row = 0; row < ROWS; row++) {
      const height = FRONT + row * RISE + 0.75
      kit.box([0.18, height, ROW_DEPTH], DARK, side * (LENGTH / 2 + 0.09), height / 2, (row + 0.5) * ROW_DEPTH)
    }
  }
  // Behind the top row: a gallery with windows, split by slim posts.
  const gallery = 2.9
  kit.box([LENGTH, BACK, 2.4], DARK, 0, BACK / 2, DEEP + 1.2)
  kit.box([LENGTH, 0.5, 0.25], WHITE, 0, BACK + 0.25, DEEP + 0.35)
  kit.box([LENGTH, gallery, 0.1], '#18212c', 0, BACK + 0.5 + gallery / 2, DEEP + 0.42)
  kit.box([LENGTH, 0.35, 2.2], WHITE, 0, BACK + 0.5 + gallery + 0.15, DEEP + 1.3)
  for (let x = -LENGTH / 2; x <= LENGTH / 2 + 0.01; x += LENGTH / 20) kit.box([0.09, gallery, 0.16], STEEL, x, BACK + 0.5 + gallery / 2, DEEP + 0.36)
  kit.box([LENGTH, 0.07, 0.14], STEEL, 0, BACK + 1.6, DEEP + 0.36)

  // The roof skin, the white edge at its front, and the steel that holds it.
  const width = LENGTH + 3
  ROOF.slice(1).forEach(([z, y], i) => {
    const [z0, y0] = ROOF[i]
    const length = Math.hypot(z - z0, y - y0)
    const tilt = Math.atan2(y - y0, z0 - z)
    kit.box([width, 0.12, length + 0.06], i % 2 ? '#e4e7ea' : '#dcdfe3', 0, (y + y0) / 2, (z + z0) / 2, [tilt, 0, 0])
  })
  const [edgeZ, edgeY] = ROOF.at(-1)!
  kit.box([width, 0.42, 0.16], '#b8231b', 0, edgeY - 0.06, edgeZ)
  kit.box([width, 0.05, 0.2], WHITE, 0, edgeY - 0.3, edgeZ + 0.02)
  for (let i = 0; i <= 8; i++) {
    const x = (i / 8 - 0.5) * (LENGTH + 1.6)
    kit.bar(v(x, 0, DEEP + 2.7), v(x, 10.2, DEEP + 2.3), 0.17, STEEL, 8) // the mast at the back
    // A truss under the roof: a lower bar that rises to meet the edge, and a zigzag between.
    const upper = (k: number) => {
      const f = Math.min(ROOF.length - 1.001, k * (ROOF.length - 1))
      const [a, b] = [ROOF[Math.floor(f)], ROOF[Math.floor(f) + 1]]
      return v(x, lerp(a[1], b[1], f % 1) - 0.12, lerp(a[0], b[0], f % 1))
    }
    const lower = (k: number) => upper(k).setY(lerp(8.1, edgeY - 0.35, k ** 0.8))
    const STEPS = 7
    for (let s = 0; s < STEPS; s++) {
      kit.bar(lower(s / STEPS), lower((s + 1) / STEPS), 0.075, STEEL, 5)
      kit.bar(lower(s / STEPS), upper((s + 0.5) / STEPS), 0.04, STEEL, 4)
      kit.bar(upper((s + 0.5) / STEPS), lower((s + 1) / STEPS), 0.04, STEEL, 4)
    }
    kit.bar(v(x, 4.5, DEEP + 2.55), lower(0.16), 0.08, STEEL, 5)
  }
  // Purlins: long bars along the roof.
  for (const [z, y] of ROOF.slice(1, 4)) kit.bar(v(-width / 2, y - 0.14, z), v(width / 2, y - 0.14, z), 0.06, STEEL, 4)
  return kit.build()
}

/** One spectator, sitting. The shirt takes the colour of the placement; skin, hair and trousers vary in the shader. */
function spectator(standing: boolean) {
  const parts: BufferGeometry[] = []
  /** kind: 0 = shirt, 1 = skin, 2 = trousers, 3 = hair */
  const add = (g: BufferGeometry, kind: (y: number, z: number) => number, wave = 0) => {
    const flat = g.index ? g.toNonIndexed() : g
    flat.deleteAttribute('uv')
    const p = flat.getAttribute('position')
    const look: number[] = []
    for (let i = 0; i < p.count; i += 3) {
      const [y, z] = [0, 1].map((axis) => [0, 1, 2].reduce((sum, k) => sum + (axis ? p.getZ(i + k) : p.getY(i + k)), 0) / 3)
      for (let k = 0; k < 3; k++) look.push(kind(y, z), wave * Math.max(0, p.getY(i + k) - 0.55))
    }
    flat.setAttribute('look', new Float32BufferAttribute(look, 2))
    parts.push(flat)
  }
  const limb = (from: Vector3, to: Vector3, thick: number, thin: number, kind: (y: number, z: number) => number, wave = 0) => {
    const axis = to.clone().sub(from)
    const g = new CylinderGeometry(thin, thick, axis.length(), 5, 1, true)
    g.applyQuaternion(new Quaternion().setFromUnitVectors(v(0, 1, 0), axis.normalize()))
    g.translate(...from.clone().lerp(to, 0.5).toArray())
    add(g, kind, wave)
  }
  const hip = standing ? 0.86 : 0.46
  const body = new CylinderGeometry(0.17, 0.14, 0.5, 7, 1, true).scale(1.15, 1, 0.75).translate(0, hip + 0.27, 0)
  add(body, () => 0)
  add(new CylinderGeometry(0.06, 0.17, 0.1, 7, 1, true).scale(1.15, 1, 0.75).translate(0, hip + 0.57, 0), () => 0)
  const head = hip + 0.76
  // Hair on top and at the back. The road, and so the face, is towards -z.
  add(new SphereGeometry(0.105, 7, 5).scale(0.92, 1.18, 1).translate(0, head, -0.01), (y, z) => (y > head + 0.045 || z > 0.03 ? 3 : 1))
  for (const s of [-1, 1]) {
    if (standing) {
      limb(v(s * 0.08, hip + 0.04, 0), v(s * 0.1, 0, 0), 0.085, 0.06, () => 2)
      // arms up
      limb(v(s * 0.19, hip + 0.48, 0), v(s * 0.3, hip + 0.74, -0.06), 0.05, 0.042, () => 0, 1)
      limb(v(s * 0.3, hip + 0.74, -0.06), v(s * 0.24, hip + 1.02, -0.1), 0.04, 0.034, () => 1, 1)
    } else {
      limb(v(s * 0.09, hip + 0.03, 0.02), v(s * 0.11, hip + 0.02, -0.42), 0.085, 0.07, () => 2)
      limb(v(s * 0.11, hip + 0.03, -0.42), v(s * 0.11, 0.02, -0.4), 0.065, 0.05, () => 2)
      limb(v(s * 0.2, hip + 0.48, 0), v(s * 0.23, hip + 0.2, -0.08), 0.052, 0.044, () => 0)
      limb(v(s * 0.23, hip + 0.2, -0.08), v(s * 0.1, hip + 0.1, -0.33), 0.04, 0.034, () => 1)
    }
  }
  return mergeGeometries(parts)
}

const SHIRTS = ['#e8e6e0', '#d9d6cf', '#2c3440', '#3a4658', '#23262c', '#7f8b99', '#a33a2c', '#8c2f28', '#c9682c', '#d8a53a', '#3f6b57', '#5a7fa6', '#9aa7b4', '#6a4b3a']

function plan() {
  const { offset } = GRANDSTAND
  const middle = pointAt((GRANDSTAND.from + GRANDSTAND.to) / 2, offset)
  const [cos, sin] = [Math.cos(middle.heading), Math.sin(middle.heading)]
  const put = (along: number, y: number, back: number) => ({
    x: middle.x + cos * along + sin * back, y, z: middle.z - sin * along + cos * back, turn: middle.heading,
  })
  const random = seededRandom(3)
  const seats: Placement[] = []
  const sitting: Placement[] = []
  const cheering: Placement[] = []
  const perSection = Math.floor((SECTION - AISLE) / SEAT)
  for (let row = 0; row < ROWS; row++) {
    for (let section = 0; section < SECTIONS; section++) {
      for (let seat = 0; seat < perSection; seat++) {
        const along = (section + 0.5) * SECTION - LENGTH / 2 + (seat - (perSection - 1) / 2) * SEAT
        const back = (row + 0.66) * ROW_DEPTH
        const y = FRONT + row * RISE
        seats.push({ ...put(along, y, back), color: (section + row) % 2 ? '#a8251d' : '#8e1f19' })
        if (random() < 0.27) continue
        const up = random() < 0.16
        ;(up ? cheering : sitting).push({
          ...put(along + (random() - 0.5) * 0.08, y, back - (up ? 0.3 : 0.02)),
          turn: middle.heading + (random() - 0.5) * 0.7,
          scale: lerp(0.9, 1.08, random()),
          color: `#${new Color(SHIRTS[Math.floor(random() * SHIRTS.length)]).multiplyScalar(lerp(0.8, 1.1, random())).getHexString()}`,
        })
      }
    }
  }
  return { middle, seats, sitting, cheering }
}

/** The grandstand on the start straight, with everyone who came to watch. */
export function Grandstand() {
  const { middle, seats, sitting, cheering } = useMemo(plan, [])
  const { stand, seat, sitter, cheerer } = useMemo(
    () => ({
      stand: building(),
      seat: mergeGeometries([
        new BoxGeometry(0.48, 0.05, 0.4).translate(0, 0.42, 0),
        new BoxGeometry(0.48, 0.4, 0.05).rotateX(0.12).translate(0, 0.62, 0.22),
        new BoxGeometry(0.08, 0.4, 0.2).translate(0, 0.2, 0.05),
      ]),
      sitter: spectator(false),
      cheerer: spectator(true),
    }),
    [],
  )
  return (
    <>
      <mesh
        geometry={stand}
        material={builtMaterial}
        position={[middle.x, 0, middle.z]}
        rotation-y={middle.heading}
        layers={inMirror}
        castShadow
        receiveShadow
      />
      <Scatter at={seats} material={plainMaterial}>
        <primitive object={seat} attach="geometry" />
      </Scatter>
      <Scatter at={sitting} material={crowdMaterial}>
        <primitive object={sitter} attach="geometry" />
      </Scatter>
      <Scatter at={cheering} material={crowdMaterial}>
        <primitive object={cheerer} attach="geometry" />
      </Scatter>
    </>
  )
}
