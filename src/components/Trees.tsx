import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Color, DynamicDrawUsage, InstancedBufferAttribute, Object3D, Vector3, type InstancedMesh, type PerspectiveCamera } from 'three'
import { LEVELS, TRACK } from '../config'
import { useEffects } from '../game/effects'
import { useLevels } from '../game/levels'
import { lerp, seededRandom } from '../game/math'
import { distanceToRoad } from '../game/track'
import { useHud } from '../game/store'
import { weather } from '../game/weather'
import { shared, treeMaterial } from './materials'
import { LAND, landHeight, nearGrandstand } from './places'
import { inMirror } from './Renderer'
import { makeTreeKinds, type TreeKind } from './treeShapes'

/** Closer than this you get the full tree, further away the one with fewer leaves. */
const FULL_WITHIN = 70

interface Forest {
  kind: TreeKind
  count: number
  x: Float32Array
  z: Float32Array
  matrices: Float32Array
  colors: Float32Array
}

const ahead = new Vector3()
const lastSeen = new Vector3(Infinity, 0, 0)

/** Decides once where every tree stands. Neighbours tend to be of the same kind, like in a real wood. */
function plant(): Forest[] {
  lastSeen.set(Infinity, 0, 0) // look at all of them in the first frame
  const mix = LEVELS[useLevels.getState().level].trees ?? {}
  const kinds = makeTreeKinds()
  const random = seededRandom(7)
  const spots = kinds.map(() => [] as { x: number; z: number; y: number; size: number; tall: number; turn: number; color: string }[])
  const taken = new Set<string>()
  for (let tries = 0; tries < 11000; tries++) {
    const x = lerp(LAND.x[0], LAND.x[1], random())
    const z = lerp(LAND.z[0], LAND.z[1], random())
    const cell = `${Math.round(x / 5)},${Math.round(z / 5)}`
    if (taken.has(cell)) continue
    const away = distanceToRoad(x, z)
    if (away < TRACK.resetDistance + 5 || away > 105 || nearGrandstand(x, z)) continue
    const grove = Math.sin(x * 0.031) * Math.cos(z * 0.037) + Math.sin(x * 0.011 + z * 0.017)
    if (random() > 0.4 + grove * 0.4) continue
    taken.add(cell)
    // Each kind has places it likes. Where two of them mix, chance decides.
    let best = 0
    let most = -Infinity
    kinds.forEach(({ name, share }, i) => {
      if (!share) return
      const likes = Math.sin(x * 0.017 + i * 2.1) * Math.sin(z * 0.019 + i * 4.7)
      const score = Math.log(share * (mix[name] ?? 1)) + likes * 1.6 + random() * 2.2
      if (score > most) [best, most] = [i, score]
    })
    const { leaves } = kinds[best]
    const size = lerp(0.72, 1.18, random())
    spots[best].push({
      x, z, y: landHeight(x, z, away) - 0.15, size, tall: size * lerp(0.92, 1.15, random()),
      turn: random() * 6.28, color: leaves[Math.floor(random() * leaves.length)],
    })
  }
  const bush = kinds.findIndex((k) => !k.share)
  for (let tries = 0; tries < 4200; tries++) {
    const x = lerp(LAND.x[0], LAND.x[1], random())
    const z = lerp(LAND.z[0], LAND.z[1], random())
    const away = distanceToRoad(x, z)
    if (away < TRACK.resetDistance + 2.6 || away > 60 || nearGrandstand(x, z)) continue
    const size = lerp(0.7, 1.7, random() ** 1.5)
    const { leaves } = kinds[bush]
    spots[bush].push({
      x, z, y: landHeight(x, z, away) - 0.05, size, tall: size * lerp(0.8, 1.2, random()),
      turn: random() * 6.28, color: leaves[Math.floor(random() * leaves.length)],
    })
  }
  const o = new Object3D()
  const color = new Color()
  return kinds.map((kind, i) => {
    const count = spots[i].length
    const matrices = new Float32Array(count * 16)
    const colors = new Float32Array(count * 3)
    spots[i].forEach((s, k) => {
      o.position.set(s.x, s.y, s.z)
      o.rotation.y = s.turn
      o.scale.set(s.size, s.tall, s.size)
      o.updateMatrix()
      o.matrix.toArray(matrices, k * 16)
      color.set(s.color).multiplyScalar(lerp(0.85, 1.15, random())).toArray(colors, k * 3)
    })
    return {
      kind, count, matrices, colors,
      x: Float32Array.from(spots[i], (s) => s.x),
      z: Float32Array.from(spots[i], (s) => s.z),
    }
  })
}

/**
 * The woods: two meshes per kind of tree, however many trees there are. A few times a second each kind
 * copies the trees that are in view into them, so nothing behind you or lost in the haze gets drawn.
 */
export function Trees() {
  const forests = useMemo(plant, [])
  const full = useRef<(InstancedMesh | null)[]>([])
  const light = useRef<(InstancedMesh | null)[]>([])
  const turn = useRef(0)

  const choose = (which: number, camera: PerspectiveCamera) => {
    const [near, far] = [full.current[which], light.current[which]]
    if (!near || !far) return
    const { x, z, count, matrices, colors } = forests[which]
    const { detail } = useEffects.getState()
    const length = Math.hypot(ahead.x, ahead.z) || 1
    const [ax, az] = [ahead.x / length, ahead.z / length]
    // Half the angle you can see, and a bit more for turning before the next look.
    const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.25
    const narrow = Math.cos(Math.min(half, Math.PI))
    let [n, f] = [0, 0]
    for (let i = 0; i < count; i++) {
      const dx = x[i] - camera.position.x
      const dz = z[i] - camera.position.z
      const away = Math.hypot(dx, dz)
      // Everything close stays, because its shadow may be in view.
      if (away > weather.fogFar + 10 || (away > 45 && dx * ax + dz * az < away * narrow)) continue
      const target: InstancedMesh = detail && away < FULL_WITHIN ? near : far
      const slot = target === near ? n++ : f++
      const m = target.instanceMatrix.array as Float32Array
      const c = target.instanceColor!.array as Float32Array
      for (let k = 0; k < 16; k++) m[slot * 16 + k] = matrices[i * 16 + k]
      for (let k = 0; k < 3; k++) c[slot * 3 + k] = colors[i * 3 + k]
    }
    for (const [mesh, used] of [[near, n], [far, f]] as const) {
      mesh.count = used
      for (const [attribute, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor!, 3]] as const) {
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(0, used * size)
        attribute.needsUpdate = used > 0
      }
    }
  }

  useFrame(({ camera }, frameTime) => {
    if (!useHud.getState().paused) shared.time.value += Math.min(frameTime, 0.1)
    camera.getWorldDirection(ahead)
    // After a jump, like a new race, all of them at once. Otherwise one kind per frame.
    const jumped = lastSeen.distanceToSquared(camera.position) > 400
    lastSeen.copy(camera.position)
    if (jumped) forests.forEach((_, i) => choose(i, camera as PerspectiveCamera))
    else choose(turn.current++ % forests.length, camera as PerspectiveCamera)
  })

  const mesh = (list: typeof full, version: 0 | 1) =>
    forests.map(({ kind, count, matrices, colors }, i) => (
      <instancedMesh
        key={`${kind.name} ${version}`}
        ref={(m) => {
          list.current[i] = m
          if (!m || m.instanceColor) return
          m.instanceMatrix = new InstancedBufferAttribute(matrices.slice(), 16).setUsage(DynamicDrawUsage) as typeof m.instanceMatrix
          m.instanceColor = new InstancedBufferAttribute(colors.slice(), 3).setUsage(DynamicDrawUsage)
        }}
        args={[kind.shapes[version], treeMaterial, count]}
        frustumCulled={false}
        castShadow={version === 0}
        receiveShadow={version === 0}
        layers={inMirror}
      />
    ))
  return (
    <>
      {mesh(full, 0)}
      {mesh(light, 1)}
    </>
  )
}
