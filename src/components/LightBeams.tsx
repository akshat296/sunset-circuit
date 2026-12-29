import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { AdditiveBlending, ConeGeometry, DoubleSide, DynamicDrawUsage, InstancedMesh, Object3D, ShaderMaterial } from 'three'
import { useEffects } from '../game/effects'
import { race } from '../game/race'
import { weather } from '../game/weather'
import { detailTexture } from './detailTexture'

const LENGTH = 17
const o = new Object3D()

/**
 * Volumetric light: the headlight beams you see hanging in the air at night, in rain and in fog.
 * Each beam is a hollow cone that fades with distance and towards its outline, with drifting noise in it.
 */
export function LightBeams() {
  const mesh = useRef<InstancedMesh>(null!)
  const { geometry, material } = useMemo(() => {
    // The tip is at the lamp and the cone opens along +x, the way the car points.
    const geometry = new ConeGeometry(2.5, LENGTH, 20, 1, true).translate(0, -LENGTH / 2, 0).rotateZ(Math.PI / 2)
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: { strength: { value: 0 }, detail: { value: detailTexture }, time: { value: 0 } },
      vertexShader: /* glsl */ `
        varying float along;
        varying vec3 facing, toEye, worldAt;
        void main() {
          along = position.x / ${LENGTH.toFixed(1)};
          vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
          worldAt = world.xyz;
          facing = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          toEye = cameraPosition - world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        uniform float strength, time;
        uniform sampler2D detail;
        varying float along;
        varying vec3 facing, toEye, worldAt;
        void main() {
          float soft = pow(abs(dot(normalize(facing), normalize(toEye))), 1.15);
          float fade = pow(1.0 - along, 1.8) * smoothstep(0.0, 0.05, along) * smoothstep(0.0, 0.6, worldAt.y);
          float mist = 0.55 + 0.9 * texture2D(detail, worldAt.xz * 0.05 + vec2(time, worldAt.y * 0.12)).b;
          float clear = smoothstep(4.0, 13.0, length(toEye)); // no glare from a car right behind you
          gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * soft * fade * mist * clear * strength, 1.0);
        }`,
    })
    return { geometry, material }
  }, [])

  useFrame((_, frameTime) => {
    const { strength, time } = material.uniforms
    // Drops and mist in the air catch more of the light.
    const mist = 0.75 + 0.35 * weather.rain + 0.3 * weather.snow + (weather.fogFar < 150 ? 0.4 : 0)
    strength.value = useEffects.getState().beams ? weather.dark * mist : 0
    time.value += Math.min(frameTime, 0.1) * 0.02
    race.entrants.forEach(({ car }, i) => {
      const [cos, sin] = [Math.cos(car.heading), Math.sin(car.heading)]
      for (const side of [0, 1]) {
        const across = side ? 0.7 : -0.7
        o.position.set(car.x + cos * 2.05 + sin * across, 0.54, car.z - sin * 2.05 + cos * across)
        o.rotation.set(0, car.heading, -0.02)
        // With no strength there is nothing to see, so don't draw it.
        o.scale.setScalar(strength.value > 0.01 ? 1 : 0)
        o.updateMatrix()
        mesh.current.setMatrixAt(i * 2 + side, o.matrix)
      }
    })
    mesh.current.instanceMatrix.setUsage(DynamicDrawUsage).needsUpdate = true
  })

  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, material, race.entrants.length * 2]}
      frustumCulled={false}
      renderOrder={4}
    />
  )
}
