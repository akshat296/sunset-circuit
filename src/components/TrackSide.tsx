import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { Color, CylinderGeometry, Group, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TRACK } from '../config'
import { distanceToRoad, pointAt, sampleCount, samples, sampleSpacing, trackLength } from '../game/track'
import { weather } from '../game/weather'
import { makeGlowMaterial } from './glow'
import { pairUp, plainMaterial } from './materials'
import { Grandstand } from './Grandstand'
import { RAIL_AT } from './places'
import { inBlocks, Scatter, type Placement } from './Scatter'
import { addVariant } from './variants'

const LAMP_LIGHT = new Color('#ffe9c4')
/** Everything here shares one plain material and takes its colours from the placements. */
const solid = pairUp(new MeshLambertMaterial(), new MeshStandardMaterial({ roughness: 0.6, metalness: 0.05 }))

/** What a real circuit has beside the road: tyre walls, a grandstand with people, floodlights, boards. */
export function TrackSide() {
  const group = useRef<Group>(null!)
  useLayoutEffect(() => addVariant('detail', (on) => { group.current.visible = on }), [])
  return (
    <group ref={group}>
      <TyreWalls />
      <Grandstand />
      <Floodlights />
      <Boards />
    </group>
  )
}

function TyreWalls() {
  const blocks = useMemo(() => {
    const tyres: Placement[] = []
    let stack = 0
    for (let i = 0; i < sampleCount; i++) {
      const { curvature } = samples[i]
      if (Math.abs(curvature) < 1 / 75) continue
      const side = curvature > 0 ? -1 : 1 // the outside of the corner
      for (const step of [0, 0.5]) {
        const p = pointAt((i + step) * sampleSpacing, side * (RAIL_AT - 0.62))
        if (distanceToRoad(p.x, p.z) < TRACK.resetDistance + 0.2) continue
        const color = Math.floor(stack++ / 4) % 2 ? '#b8231b' : '#e4dfd3'
        for (const row of [0, 1, 2]) {
          tyres.push({ x: p.x, y: 0.16 + row * 0.31, z: p.z, turn: stack + row, color: row === 1 ? color : '#1d1e21' })
        }
      }
    }
    return inBlocks(tyres, 150)
  }, [])
  const tyre = useMemo(() => {
    const ring = (radius: number, height: number) => new CylinderGeometry(radius, radius, height, 10, 1, true)
    const top = new CylinderGeometry(0.42, 0.5, 0.06, 10, 1).translate(0, 0.13, 0)
    return mergeGeometries([ring(0.5, 0.2), top])
  }, [])
  return blocks.map((tyres, i) => (
    <Scatter key={i} at={tyres} material={solid}>
      <primitive object={tyre} attach="geometry" />
    </Scatter>
  ))
}

const LAMP_EVERY = 48 // metres

function Floodlights() {
  const lampMaterial = useMemo(() => new MeshLambertMaterial({ emissive: LAMP_LIGHT }), [])
  const glow = useMemo(makeGlowMaterial, [])
  const flat = useMemo(() => new PlaneGeometry().rotateX(-Math.PI / 2), [])
  const { poles, lamps, pools } = useMemo(() => {
    const poles: Placement[] = []
    const lamps: Placement[] = []
    const pools: Placement[] = []
    const count = Math.floor(trackLength / LAMP_EVERY)
    for (let i = 0; i < count; i++) {
      const s = 5 + i * LAMP_EVERY
      const side = i % 2 ? 1 : -1
      const foot = pointAt(s, side * (RAIL_AT + 1))
      if (distanceToRoad(foot.x, foot.z) < TRACK.resetDistance) continue
      const head = pointAt(s, side * (RAIL_AT - 0.4))
      poles.push({ x: foot.x, y: 5.5, z: foot.z, turn: foot.heading, scale: [0.22, 11, 0.22], color: '#8b8e96' })
      lamps.push({ x: head.x, y: 11, z: head.z, turn: head.heading, scale: [2.6, 0.5, 0.9] })
      const pool = pointAt(s, side * 2.5)
      pools.push({ x: pool.x, y: 0.065, z: pool.z, turn: pool.heading, scale: [26, 1, 17], color: '#ffe9c4' })
    }
    return { poles, lamps, pools }
  }, [])

  // The lamps come on when it gets dark.
  useFrame(() => {
    const on = Math.max(0, weather.dark - 0.55) / 0.45
    lampMaterial.emissiveIntensity = on * 3
    glow.uniforms.strength.value = on * 0.4
  })
  return (
    <>
      <Scatter at={poles} material={solid} castShadow mirrored>
        <boxGeometry />
      </Scatter>
      <Scatter at={lamps} material={lampMaterial} mirrored>
        <boxGeometry />
      </Scatter>
      <Scatter at={pools} material={glow} order={2}>
        <primitive object={flat} attach="geometry" />
      </Scatter>
    </>
  )
}

/** Coloured boards along the rail of the start straight. */
function Boards() {
  const boards = useMemo(() => {
    const COLORS = ['#b8231b', '#e4dfd3', '#23467e', '#e0a21e']
    return Array.from({ length: 26 }, (_, i): Placement => {
      const p = pointAt(-62 + i * 6.4, -(RAIL_AT - 0.25))
      return { x: p.x, y: 0.62, z: p.z, turn: p.heading, scale: [6, 1, 0.08], color: COLORS[i % COLORS.length] }
    })
  }, [])
  return (
    <Scatter at={boards} material={plainMaterial}>
      <boxGeometry />
    </Scatter>
  )
}
