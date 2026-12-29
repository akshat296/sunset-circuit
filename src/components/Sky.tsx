import { Environment, Lightformer } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import {
  DirectionalLight, Fog, HemisphereLight, Mesh, PMREMGenerator, Scene, SphereGeometry, SpotLight,
  type Texture,
} from 'three'
import type { Weather } from '../config'
import { useEffects } from '../game/effects'
import { race } from '../game/race'
import { useHud } from '../game/store'
import { presets, weather } from '../game/weather'
import { shared, updateMaterials } from './materials'
import { inMirror } from './Renderer'
import { makeSkyMaterial, SUN, sunGlow } from './skyMaterial'

/** The sky, the sun, the haze and the shadows. All of them follow the weather. */
export function Sky() {
  const dome = useRef<Mesh>(null!)
  const sun = useRef<DirectionalLight>(null!)
  const light = useRef<HemisphereLight>(null!)
  const lamp = useRef<SpotLight>(null!)
  const fog = useRef<Fog>(null!)
  const material = useMemo(() => makeSkyMaterial(weather), [])

  useFrame(({ camera }, frameTime) => {
    const { uniforms } = material
    camera.updateMatrixWorld()
    updateMaterials(camera, SUN)
    uniforms.glow.value = sunGlow(weather.sun)
    uniforms.flash.value = weather.flash
    uniforms.hdr.value = Number(useEffects.getState().hdrSky)
    uniforms.clouds.value = useEffects.getState().clouds ? weather.clouds : 0
    uniforms.stars.value = weather.stars
    if (!useHud.getState().paused) {
      uniforms.drift.value += Math.min(frameTime, 0.1) * 0.0012
      shared.cloudDrift.value.set(uniforms.drift.value, uniforms.drift.value * 0.6)
    }

    fog.current.color.copy(weather.haze)
    fog.current.near = weather.fogNear
    fog.current.far = weather.fogFar
    light.current.color.copy(weather.shade)
    light.current.intensity = weather.light + weather.flash * 1.6
    sun.current.color.copy(weather.sunColor)
    sun.current.intensity = weather.sun

    // The sky, the shadows and the headlight travel with your car.
    dome.current.position.copy(camera.position)
    const { x, z, heading } = race.player.car
    const [cos, sin] = [Math.cos(heading), Math.sin(heading)]
    sun.current.target.position.set(x, 0, z)
    sun.current.position.set(x + SUN.x * 80, SUN.y * 80, z + SUN.z * 80)
    sun.current.target.updateMatrixWorld()
    // Higher than the real lamps, so that the light doesn't only graze the road.
    lamp.current.position.set(x + cos, 4.2, z - sin)
    lamp.current.target.position.set(x + cos * 22, 0, z - sin * 22)
    lamp.current.target.updateMatrixWorld()
    lamp.current.intensity = Math.max(0, weather.dark - 0.25) * 900
  })

  return (
    <>
      <fog ref={fog} attach="fog" args={['#d98a63', 90, 430]} />
      <mesh ref={dome} material={material} renderOrder={1} frustumCulled={false} layers={inMirror}>
        <sphereGeometry args={[100, 24, 16]} />
      </mesh>
      <hemisphereLight ref={light} args={['#b9a6c9', '#5a5636', 2]} layers={inMirror} />
      <directionalLight
        ref={sun}
        layers={inMirror}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.06}
      >
        <orthographicCamera attach="shadow-camera" args={[-34, 34, 34, -34, 10, 150]} />
      </directionalLight>
      {/* Your headlight. The other cars only paint theirs on the road, in CarLights.tsx. */}
      <spotLight ref={lamp} args={['#ffe6bd', 0, 95, 0.46, 0.8, 1.7]} layers={inMirror} />
      <StudioLight />
      <Reflections />
    </>
  )
}

/** Which picture of the surroundings the paint and the glass reflect. */
function Reflections() {
  const { gl, scene } = useThree()
  const studio = useRef<Texture | null>(null)
  const skies = useRef<Partial<Record<Weather, Texture>>>({})

  // One HDR picture per weather, made before the race: making one takes long enough to see.
  useLayoutEffect(() => {
    studio.current = scene.environment
    const generator = new PMREMGenerator(gl)
    const dome = new SphereGeometry(100, 24, 16)
    const targets = (Object.keys(presets) as Weather[]).map((kind) => {
      const material = makeSkyMaterial(presets[kind])
      material.uniforms.glow.value = sunGlow(presets[kind].sun)
      material.uniforms.clouds.value = presets[kind].clouds
      material.uniforms.boost.value = 1
      const world = new Scene()
      const mesh = new Mesh(dome, material)
      mesh.frustumCulled = false
      world.add(mesh)
      const target = generator.fromScene(world, 0.01, 0.5, 500)
      skies.current[kind] = target.texture
      material.dispose()
      return target
    })
    generator.dispose()
    return () => {
      scene.environment = studio.current
      targets.forEach((t) => t.dispose())
    }
  }, [gl, scene])

  useFrame(() => {
    const hdr = useEffects.getState().hdrSky
    scene.environment = (hdr && skies.current[weather.kind]) || studio.current
    scene.environmentIntensity = hdr ? 0.85 : 0.3 + 0.3 * Math.min(1, weather.sun / 4)
  })
  return null
}

/** What the cars reflect with the HDR sky off: a warm horizon under a blue sky. memo: work it out once. */
const StudioLight = memo(function StudioLight() {
  return (
    <Environment resolution={64} frames={1}>
      <color attach="background" args={['#6d6fa6']} />
      <Lightformer position={[0, -5, 0]} rotation-x={-Math.PI / 2} scale={40} color="#3a3524" intensity={1} />
      <Lightformer position={[-6, 1.5, -7]} scale={[14, 3, 1]} color="#ffb070" intensity={5} target={[0, 0, 0]} />
      <Lightformer position={[7, 1, 6]} scale={[14, 1.5, 1]} color="#dc8078" intensity={2} target={[0, 0, 0]} />
      <Lightformer position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[8, 3, 1]} color="#8fa6e0" intensity={2} />
    </Environment>
  )
})
