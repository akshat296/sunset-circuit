import { useMemo } from 'react'
import { CanvasTexture, Color, Float32BufferAttribute, PlaneGeometry, SRGBColorSpace } from 'three'
import { TRACK } from '../config'
import { clamp, seededRandom } from '../game/math'
import { distanceToRoad, pointAt, sampleCount, samples, sampleSpacing } from '../game/track'
import { Crew } from './Crew'
import { landMaterial } from './materials'
import { landHeight, RAIL_AT } from './places'
import { Scatter, type Placement } from './Scatter'
import { TrackSide } from './TrackSide'
import { Trees } from './Trees'
import { Undergrowth } from './Undergrowth'

const LAND_SIZE = 1900

export function Scenery() {
  return (
    <>
      <Land />
      <Trees />
      <GuardRails />
      <CornerBoards />
      <TrackSide />
      <Crew />
      <Undergrowth />
    </>
  )
}

function Land() {
  const geometry = useMemo(() => {
    const plane = new PlaneGeometry(LAND_SIZE, LAND_SIZE, 120, 120).rotateX(-Math.PI / 2)
    const flat = plane.toNonIndexed() // separate triangles give the low-poly look
    const position = flat.getAttribute('position')
    const heights = new Map<string, number>()
    for (let i = 0; i < position.count; i++) {
      const [x, z] = [position.getX(i), position.getZ(i)]
      const key = `${Math.round(x)},${Math.round(z)}`
      if (!heights.has(key)) heights.set(key, landHeight(x, z, distanceToRoad(x, z)))
      position.setY(i, heights.get(key)! - 0.02)
    }
    const random = seededRandom(4)
    const colors: number[] = []
    const [grass, dry, hill, tint] = ['#5c6b2c', '#7d7434', '#3d5240', '#000000'].map((c) => new Color(c))
    for (let i = 0; i < position.count; i += 3) {
      const y = position.getY(i)
      tint.copy(grass).lerp(dry, random() * 0.45).lerp(hill, clamp(y / 22, 0, 0.9))
      for (let k = 0; k < 3; k++) colors.push(tint.r, tint.g, tint.b)
    }
    flat.setAttribute('color', new Float32BufferAttribute(colors, 3))
    flat.computeVertexNormals()
    return flat
  }, [])
  return (
    <mesh geometry={geometry} material={landMaterial} receiveShadow />
  )
}

/** The rail marks where a car gets put back, so nobody ever drives into it. */
function GuardRails() {
  const { posts, rails } = useMemo(() => {
    const posts: Placement[] = []
    const rails: Placement[] = []
    for (const side of [-1, 1]) {
      for (let i = 0; i < sampleCount; i += 2) {
        const a = pointAt(i * sampleSpacing, side * RAIL_AT)
        const b = pointAt((i + 2) * sampleSpacing, side * RAIL_AT)
        // On the inside of a tight corner the rail would cross the grass: leave it out there.
        const clear = [a, b].every((p) => distanceToRoad(p.x, p.z) > TRACK.resetDistance + 0.5)
        const length = Math.hypot(b.x - a.x, b.z - a.z)
        if (!clear || length < 1) continue
        const turn = Math.atan2(-(b.z - a.z), b.x - a.x)
        posts.push({ x: a.x, y: 0.4, z: a.z, turn })
        rails.push({ x: (a.x + b.x) / 2, y: 0.68, z: (a.z + b.z) / 2, turn, scale: [length + 0.1, 1, 1] })
      }
    }
    return { posts, rails }
  }, [])
  return (
    <>
      <Scatter at={posts}>
        <boxGeometry args={[0.12, 0.8, 0.12]} />
        <meshLambertMaterial color="#8d8f94" />
      </Scatter>
      <Scatter at={rails} mirrored>
        <boxGeometry args={[1, 0.3, 0.07]} />
        <meshLambertMaterial color="#d2d0ca" />
      </Scatter>
    </>
  )
}

/** Red and white arrow boards on the outside of the sharp corners. */
function CornerBoards() {
  const { left, right } = useMemo(() => {
    const boards = { left: [] as Placement[], right: [] as Placement[] }
    for (let i = 0; i < sampleCount; i += 5) {
      const { curvature } = samples[i]
      if (Math.abs(curvature) < 1 / 75) continue
      const bendsRight = curvature > 0
      const p = pointAt(i * sampleSpacing, (bendsRight ? -1 : 1) * (RAIL_AT + 0.8))
      // Turned to face the cars that are coming.
      boards[bendsRight ? 'right' : 'left'].push({ x: p.x, y: 1.75, z: p.z, turn: p.heading - Math.PI / 2 + (bendsRight ? -0.6 : 0.6) })
    }
    return boards
  }, [])
  const textures = useMemo(() => [arrowTexture(1), arrowTexture(-1)], [])
  return [right, left].map((at, i) => (
    <Scatter key={i} at={at} mirrored>
      <boxGeometry args={[3, 1.5, 0.1]} />
      <meshLambertMaterial map={textures[i]} />
    </Scatter>
  ))
}

function arrowTexture(direction: 1 | -1) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#c8281e'
  ctx.fillRect(0, 0, 256, 128)
  ctx.strokeStyle = '#f3efe4'
  ctx.lineWidth = 26
  for (const middle of [72, 128, 184]) {
    ctx.beginPath()
    ctx.moveTo(middle - 22 * direction, 14)
    ctx.lineTo(middle + 22 * direction, 64)
    ctx.lineTo(middle - 22 * direction, 114)
    ctx.stroke()
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}
