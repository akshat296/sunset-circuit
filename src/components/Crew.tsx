import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type { Mesh } from 'three'
import { damp } from '../game/math'
import { race } from '../game/race'
import { useHud } from '../game/store'
import { pointAt, trackLength } from '../game/track'
import { weather } from '../game/weather'
import { useCrewModel } from './carModel'
import { merge, meshesIn, trimMaterial } from './carParts'
import { shared } from './materials'
import { STARTER } from './places'
import { inMirror } from './Renderer'

const SKIN = ['#8d5a3c', '#c68a63', '#5b3522', '#d9a27c', '#744629', '#b3784f']
const HAIR = ['#17100c', '#2b1810', '#0f0c0b', '#5a3517', '#1b1210', '#3a2114']

/** Where they stand during the race: this far from the middle of the road, on the grass. */
const ROADSIDE = 10.8
/** They step back when a car comes closer than this. */
const ROOM = 3.6

type Point = { x: number; z: number }
/** Where to stand, looking at another point. The models look along +z. */
const lookAt = (from: Point, to: Point) => ({
  position: [from.x, 0, from.z] as [number, number, number],
  turn: Math.atan2(to.x - from.x, to.z - from.z),
})

/** How far along the road from one place to another, the short way round. */
const along = (from: number, to: number) => {
  const d = (((to - from) % trackLength) + trackLength) % trackLength
  return d > trackLength / 2 ? d - trackLength : d
}

/** The place beside the road that is clear of every car, now and in the next moment. */
function clearOffset(s: number, side: number) {
  let offset = ROADSIDE
  for (const { car, s: at, offset: carOffset } of race.entrants) {
    const near = Math.abs(along(at, s)) < 8 + Math.abs(car.forwardSpeed) * 0.7
    if (near) offset = Math.max(offset, carOffset * side + ROOM)
  }
  return offset
}

/**
 * The race crew. A woman with an umbrella in the team's colours waits beside every car. When the race starts,
 * they stand beside the road and stay there. Another one waves the flag from the stand at the start line.
 * In the sun they wear T-shirts and shorts, in any other weather jackets and trousers.
 */
export function Crew() {
  const model = useCrewModel()
  const women = useRef<(Mesh | null)[]>([])
  const starterRef = useRef<Mesh>(null!)
  const flag = useRef<Mesh>(null!)
  const sunny = useRef(weather.kind === 'clear')
  const dressedFor = useRef(-1)

  const { people, starter, tower, banner, stand, hand } = useMemo(() => {
    const parts = (name: string) => meshesIn(model.getObjectByName(name)!)
    const outfits = { warm: parts('Crew'), sun: parts('Crew_sun'), warmFar: parts('Crew_far'), sunFar: parts('Crew_sun_far') }
    const people = race.entrants.map(({ color }, place) => {
      const colors = { Suit: color, Skin: SKIN[place % SKIN.length], Hair: HAIR[place % HAIR.length] }
      const side = place % 2 ? 1 : -1
      const s = -(7 + place * 7.5)
      return {
        s, side, offset: ROADSIDE,
        warm: merge(outfits.warm, colors), sun: merge(outfits.sun, colors),
        warmFar: merge(outfits.warmFar, colors), sunFar: merge(outfits.sunFar, colors),
        grid: lookAt(pointAt(s + 0.3, side * 4.6), pointAt(s - 1.2, side * 2.8)),
        turn: lookAt(pointAt(s, side * ROADSIDE), pointAt(s - 7, 0)).turn,
      }
    })
    return {
      people,
      starter: { warm: merge(parts('Starter'), {}), sun: merge(parts('Starter_sun'), {}) },
      tower: merge(parts('Tower'), {}),
      banner: merge(parts('Tower_flag'), {}),
      stand: lookAt(pointAt(STARTER.at, STARTER.offset), pointAt(STARTER.at - 16, 0)),
      hand: model.getObjectByName('Tower_flag')!.position.toArray(),
    }
  }, [model])

  useFrame((_, dt) => {
    const { phase, raceNumber } = useHud.getState()
    const onGrid = phase === 'menu'
    // During a race they change clothes only while you are somewhere else on the track.
    if (onGrid || raceNumber !== dressedFor.current || Math.abs(along(0, race.player.s)) > 250) sunny.current = weather.kind === 'clear'
    dressedFor.current = raceNumber

    people.forEach((woman, i) => {
      const mesh = women.current[i]
      if (!mesh) return
      if (onGrid) {
        // The camera is close here, so this is the finer model.
        mesh.geometry = sunny.current ? woman.sun : woman.warm
        mesh.position.set(...woman.grid.position)
        mesh.rotation.y = woman.grid.turn
        woman.offset = ROADSIDE
      } else {
        mesh.geometry = sunny.current ? woman.sunFar : woman.warmFar
        woman.offset = damp(woman.offset, clearOffset(woman.s, woman.side), 6, dt)
        const { x, z } = pointAt(woman.s, woman.side * woman.offset)
        mesh.position.set(x, 0, z)
        mesh.rotation.y = woman.turn
      }
    })
    starterRef.current.geometry = sunny.current ? starter.sun : starter.warm

    const [pace, reach] = onGrid ? [1.6, 0.12] : [6.5, 0.42]
    flag.current.rotation.z = Math.sin(shared.time.value * pace) * reach
    flag.current.rotation.x = Math.cos(shared.time.value * pace * 0.5) * reach * 0.4
  })

  return (
    <>
      {people.map(({ warm, grid }, i) => (
        <mesh
          key={i} ref={(mesh) => { women.current[i] = mesh }} geometry={warm} material={trimMaterial}
          position={grid.position} rotation-y={grid.turn} layers={inMirror} castShadow receiveShadow
        />
      ))}
      <group position={stand.position} rotation-y={stand.turn}>
        <mesh geometry={tower} material={trimMaterial} layers={inMirror} castShadow />
        <mesh ref={starterRef} geometry={starter.warm} material={trimMaterial} layers={inMirror} castShadow />
        <mesh ref={flag} geometry={banner} material={trimMaterial} position={hand} layers={inMirror} castShadow />
      </group>
    </>
  )
}
