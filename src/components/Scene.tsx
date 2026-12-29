import { Canvas, useFrame } from '@react-three/fiber'
import { Suspense, useLayoutEffect, useRef } from 'react'
import { Mesh, type BufferGeometry, type Group } from 'three'
import { CAMERA } from '../config'
import { readControls } from '../game/input'
import { frameStarts, pictureTime } from '../game/pace'
import { advanceRace, race } from '../game/race'
import { playSound } from '../game/sound'
import { publishRace, useHud } from '../game/store'
import { advanceWeather } from '../game/weather'
import { Car } from './Car'
import { CarLights } from './CarLights'
import { CarShade } from './CarShade'
import { ChaseCamera } from './ChaseCamera'
import { Flames } from './Flames'
import { LightBeams } from './LightBeams'
import { Particles } from './Particles'
import { Precipitation } from './Precipitation'
import { Renderer } from './Renderer'
import { Scenery } from './Scenery'
import { Sky } from './Sky'
import { Track } from './Track'

/** Pixels per screen point, at most. pace.ts draws fewer when the computer can't keep up. */
const SHARPNESS = 1.25

// Keep state out of this component. If it renders again, so does everything in the scene.
export function Scene() {
  return (
    <Canvas
      shadows="percentage"
      dpr={[1, SHARPNESS]}
      gl={{ powerPreference: 'high-performance', alpha: false, antialias: false }}
      camera={{ fov: CAMERA.fieldOfView, near: 0.5, far: 1300, position: [0, 3, 10] }}
    >
      <Suspense fallback={null}>
        <RaceClock />
        {race.entrants.map((entrant, i) => (
          <Car key={entrant.name} index={i} />
        ))}
        <ChaseCamera />
        <Sky />
        <Place />
        <CarShade />
        <CarLights />
        <Flames />
        <LightBeams />
        <Particles />
        <Precipitation />
        <Renderer />
      </Suspense>
    </Canvas>
  )
}

/** Everything that belongs to one track. The key makes React build it afresh when another level is picked. */
function Place() {
  const trackNumber = useHud((s) => s.trackNumber)
  return <Landscape key={trackNumber} />
}

function Landscape() {
  const group = useRef<Group>(null!)
  // The shapes of the old track would stay on the graphics card forever, so take them off when it goes.
  useLayoutEffect(() => {
    const shapes = new Set<BufferGeometry>()
    group.current.traverse((o) => {
      if (o instanceof Mesh) shapes.add(o.geometry)
    })
    return () => shapes.forEach((shape) => shape.dispose())
  }, [])
  return (
    <group ref={group}>
      <Track />
      <Scenery />
    </group>
  )
}

/** Moves the race on by one frame. It comes first in the scene, so everything else draws the new state. */
function RaceClock() {
  useFrame((_, measured) => {
    frameStarts(performance.now())
    const frameTime = pictureTime(measured)
    const { paused } = useHud.getState()
    if (paused) return playSound(true)
    advanceWeather(Math.min(frameTime, 0.1), race.phase === 'racing')
    advanceRace(frameTime, readControls())
    playSound(false)
    publishRace()
  })
  return null
}
