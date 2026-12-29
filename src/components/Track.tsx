import { useMemo } from 'react'
import { BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, SRGBColorSpace } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LEVELS, RACE, TRACK } from '../config'
import { useLevels } from '../game/levels'
import { halfWidth, pointAt, sampleCount, samples, wrapIndex } from '../game/track'
import { paintMaterial, plainMaterial, roadMaterial } from './materials'
import { ROAD_HEIGHT } from './places'
import { inMirror } from './Renderer'
import { Scatter, type Placement } from './Scatter'

type Paint = (i: number) => string | null

/**
 * A band that follows the road between two sideways offsets. paint picks the colour of each
 * piece, or null to leave a gap.
 */
function ribbon(from: number, to: number, y: number, paint: Paint) {
  const positions: number[] = []
  const colors: number[] = []
  const color = new Color()
  const corner = (i: number, offset: number) => {
    const s = samples[wrapIndex(i)]
    return [s.x - s.tz * offset, y, s.z + s.tx * offset]
  }
  for (let i = 0; i < sampleCount; i++) {
    const css = paint(i)
    if (!css) continue
    const [a, b, c, d] = [corner(i, from), corner(i, to), corner(i + 1, to), corner(i + 1, from)]
    positions.push(...a, ...b, ...d, ...b, ...c, ...d)
    color.set(css)
    for (let k = 0; k < 6; k++) colors.push(color.r, color.g, color.b)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  return geometry
}

/** Is there a corner near this piece of road? Those get red and white kerbs. */
const nearCorner = (i: number) =>
  [-6, 0, 6].some((d) => Math.abs(samples[wrapIndex(i + d)].curvature) > 1 / 120)

export function Track() {
  const { road, markings } = useMemo(() => {
    const edge = halfWidth
    return {
      road: ribbon(-edge, edge, ROAD_HEIGHT, (i) => (Math.floor(i / 7) % 2 ? '#4a4c53' : '#53555c')),
      // Everything that is painted beside or on top of the road, as one mesh.
      markings: mergeGeometries([
        ribbon(-edge - 1.6, -edge, 0.015, () => '#6d5a3a'), // dusty verge
        ribbon(edge, edge + 1.6, 0.015, () => '#6d5a3a'),
        ribbon(-edge + 0.3, -edge + 0.5, 0.035, () => '#e6e0cf'),
        ribbon(edge - 0.5, edge - 0.3, 0.035, () => '#e6e0cf'),
        ribbon(-0.08, 0.08, 0.035, (i) => (i % 5 < 2 ? '#e6e0cf' : null)),
        ...[-1, 1].map((side) =>
          ribbon(side * edge - 0.45, side * edge + 0.45, 0.045, (i) =>
            nearCorner(i) ? (i % 2 ? '#c8281e' : '#ece7da') : null,
          ),
        ),
      ]),
    }
  }, [])

  return (
    <>
      <mesh geometry={road} material={roadMaterial} receiveShadow />
      <mesh geometry={markings} material={paintMaterial} receiveShadow />
      <StartLine />
      <Gantry />
      <GridBoxes />
    </>
  )
}

function StartLine() {
  const tiles = useMemo(() => {
    const columns = Math.round(TRACK.width / 0.8)
    const size = TRACK.width / columns
    return Array.from({ length: columns * 3 }, (_, i): Placement => {
      const row = Math.floor(i / columns)
      const column = i % columns
      const { x, z, heading } = pointAt((row - 1) * size, (column + 0.5) * size - halfWidth)
      return { x, y: 0.05, z, turn: heading, scale: [size, 1, size], color: (row + column) % 2 ? '#f3efe4' : '#17181b' }
    })
  }, [])
  return (
    <Scatter at={tiles} material={plainMaterial}>
      <boxGeometry args={[1, 0.01, 1]} />
    </Scatter>
  )
}

/** The arch over the start line. */
function Gantry() {
  const { x, z, heading } = pointAt(0)
  const banner = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 96
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#b8100c'
    ctx.fillRect(0, 0, 1024, 96)
    ctx.fillStyle = '#f3efe4'
    for (const start of [0, 928]) {
      for (let i = 0; i < 16; i++) {
        if ((i + Math.floor(i / 4)) % 2) ctx.fillRect(start + (i % 4) * 24, Math.floor(i / 4) * 24, 24, 24)
      }
    }
    ctx.font = 'italic 700 66px "Barlow Condensed", "Arial Narrow", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(LEVELS[useLevels.getState().level].name.toUpperCase(), 512, 50)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    return texture
  }, [])
  const span = TRACK.width + 5
  return (
    <group position={[x, 0, z]} rotation-y={heading}>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[0, 3.2, (side * span) / 2]} layers={inMirror} castShadow>
          <boxGeometry args={[0.5, 6.4, 0.5]} />
          <meshLambertMaterial color="#2b2d33" />
        </mesh>
      ))}
      <mesh position={[0, 6.4, 0]} layers={inMirror} castShadow>
        <boxGeometry args={[0.5, 1.5, span + 0.5]} />
        <meshLambertMaterial color="#b8100c" />
      </mesh>
      {banner && (
        <mesh position={[-0.27, 6.4, 0]} rotation-y={-Math.PI / 2} layers={inMirror}>
          <planeGeometry args={[span, 1.5]} />
          <meshLambertMaterial map={banner} emissive="#ffffff" emissiveMap={banner} emissiveIntensity={0.35} />
        </mesh>
      )}
    </group>
  )
}

/** A white bracket in front of every starting place. */
function GridBoxes() {
  const boxes = useMemo(
    () =>
      Array.from({ length: RACE.rivals + 1 }, (_, place): Placement => {
        const { x, z, heading } = pointAt(-(7 + place * 7.5) + 2.7, place % 2 ? 2.8 : -2.8)
        return { x, y: 0.045, z, turn: heading, scale: [0.18, 1, 2.8], color: '#e6e0cf' }
      }),
    [],
  )
  return (
    <Scatter at={boxes} material={plainMaterial}>
      <boxGeometry args={[1, 0.01, 1]} />
    </Scatter>
  )
}
