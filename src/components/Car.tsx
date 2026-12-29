import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import { CAR } from '../config'
import { WHEEL_RADIUS } from '../game/car'
import { clamp } from '../game/math'
import { race } from '../game/race'
import { useCarModels } from './carModel'
import { carParts, glassMaterial, lampMaterial, trimMaterial } from './carParts'
import { pairUp } from './materials'
import { ROAD_HEIGHT } from './places'
import { inMirror } from './Renderer'
import { addVariant } from './variants'

/** One car on the road. It copies its place from the race on every frame. */
export function Car({ index }: { index: number }) {
  const models = useCarModels()
  const simple = carParts(models.simple)
  const { color, isPlayer } = race.entrants[index]
  const root = useRef<Group>(null!)
  const body = useRef<Group>(null!)
  const shell = useRef<(Mesh | null)[]>([])
  const steering = useRef<(Group | null)[]>([])
  const rolling = useRef<(Mesh | null)[]>([])

  // With PBR on, a clear coat lies over the paint, like on a real car.
  const paint = useMemo(
    () =>
      pairUp(
        new MeshStandardMaterial({ color, roughness: 0.28, metalness: 0.3 }),
        new MeshPhysicalMaterial({ color, roughness: 0.45, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.04 }),
      ),
    [color],
  )

  // Only your own car gets the detailed model. The others are never as close.
  useLayoutEffect(() => {
    if (!isPlayer) return
    return addVariant('detail', (on) => {
      const parts = on ? carParts(models.fine) : simple
      const pieces = [parts.paint, parts.glass, parts.trim, parts.lamps]
      shell.current.forEach((mesh, i) => mesh && (mesh.geometry = pieces[i]))
      rolling.current.forEach((mesh, i) => mesh && (mesh.geometry = parts.wheels[i].geometry))
    })
  }, [isPlayer, models, simple])

  useFrame(() => {
    const { car } = race.entrants[index]
    root.current.position.set(car.x, ROAD_HEIGHT, car.z)
    root.current.rotation.y = car.heading
    body.current.rotation.x = car.roll
    body.current.rotation.z = car.pitch
    // At speed the wheels hardly turn. Show a little more, or a corner looks as if nobody steers.
    const shownSteer = car.steer * (1 + 2.5 * clamp(car.forwardSpeed / CAR.topSpeed, 0, 1))
    steering.current.forEach((wheel, i) => {
      if (wheel && simple.wheels[i].steers) wheel.rotation.y = shownSteer
    })
    // The front is +x, so rolling forwards is a negative turn around z.
    for (const wheel of rolling.current) if (wheel) wheel.rotation.z = -car.rolled / WHEEL_RADIUS
  })

  const pieces = [
    { geometry: simple.paint, material: paint, shadow: true },
    { geometry: simple.glass, material: glassMaterial, shadow: false },
    { geometry: simple.trim, material: trimMaterial, shadow: false },
    { geometry: simple.lamps, material: lampMaterial, shadow: false },
  ]
  return (
    <group ref={root} name={`car ${index}`}>
      <group ref={body} name="body">
        {pieces.map(({ geometry, material, shadow }, i) => (
          <mesh
            key={i}
            ref={(m) => { shell.current[i] = m }}
            geometry={geometry}
            material={material}
            layers={inMirror}
            castShadow={shadow}
            receiveShadow={shadow}
          />
        ))}
      </group>
      {simple.wheels.map(({ geometry, position }, i) => (
        <group key={i} position={position} ref={(g) => { steering.current[i] = g }}>
          <mesh geometry={geometry} material={trimMaterial} layers={inMirror} castShadow ref={(m) => { rolling.current[i] = m }} />
        </group>
      ))}
    </group>
  )
}
