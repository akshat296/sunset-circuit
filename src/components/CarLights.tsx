import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Color, DynamicDrawUsage, InstancedMesh, Object3D } from 'three'
import { race } from '../game/race'
import { weather } from '../game/weather'
import { makeGlowMaterial } from './glow'

const o = new Object3D()
const HEAD = new Color('#ffe2b0')
const TAIL = new Color('#ff1a0a')

/** The light of the head and tail lamps on the road. You see it when the weather gets dark. */
export function CarLights() {
  const mesh = useRef<InstancedMesh>(null!)
  const count = race.entrants.length * 2
  const material = useMemo(makeGlowMaterial, [])
  const colors = useMemo(
    () => new Float32Array(race.entrants.flatMap(() => [...HEAD.toArray(), ...TAIL.toArray()])),
    [],
  )

  useFrame(() => {
    material.uniforms.strength.value = 0.75 * weather.dark ** 0.8
    race.entrants.forEach(({ car }, i) => {
      const [cos, sin] = [Math.cos(car.heading), Math.sin(car.heading)]
      const place = (slot: number, ahead: number, length: number, width: number) => {
        o.position.set(car.x + cos * ahead, 0.07, car.z - sin * ahead)
        o.rotation.set(-Math.PI / 2, 0, car.heading)
        o.scale.set(length, width, 1)
        o.updateMatrix()
        mesh.current.setMatrixAt(slot, o.matrix)
      }
      place(i * 2, 6.8, 11, 4.4)
      place(i * 2 + 1, -3.1, 3.6, 2.6)
    })
    mesh.current.instanceMatrix.setUsage(DynamicDrawUsage).needsUpdate = true
  })

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} material={material} frustumCulled={false} renderOrder={2}>
      <planeGeometry />
      <instancedBufferAttribute attach="instanceColor" args={[colors, 3]} />
    </instancedMesh>
  )
}
