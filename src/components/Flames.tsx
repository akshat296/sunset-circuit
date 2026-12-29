import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { AdditiveBlending, ConeGeometry, DoubleSide, DynamicDrawUsage, InstancedMesh, Object3D, ShaderMaterial } from 'three'
import { race } from '../game/race'
import { inMirror } from './Renderer'

const o = new Object3D()
/** Where the two exhausts are on the model: behind the middle, up, and to each side. */
const EXHAUST = { back: 2.28, up: 0.465, side: 0.075 }

/** The nitro flames. Every car has two, and they have no size while its nitro is off. */
export function Flames() {
  const mesh = useRef<InstancedMesh>(null!)
  const { geometry, material } = useMemo(() => {
    // One metre long, from the exhaust backwards along -x.
    const geometry = new ConeGeometry(1, 1, 12, 6, true).translate(0, 0.5, 0).rotateZ(Math.PI / 2)
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: { time: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float time;
        varying float along;
        varying vec3 facing, toEye;
        void main() {
          along = -position.x;
          vec3 p = position;
          float flicker = sin(time * 71.0 + instanceMatrix[3].x + along * 9.0) + sin(time * 113.0 + along * 17.0);
          p.yz *= 1.0 + 0.16 * flicker;
          p.x *= 1.0 + 0.07 * sin(time * 53.0 + instanceMatrix[3].z);
          vec4 world = instanceMatrix * vec4(p, 1.0);
          facing = normalize(mat3(instanceMatrix) * vec3(0.0, position.yz));
          toEye = cameraPosition - world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        varying float along;
        varying vec3 facing, toEye;
        void main() {
          float core = pow(abs(dot(normalize(facing), normalize(toEye))), 1.5);
          vec3 hot = mix(vec3(0.75, 0.9, 1.0), vec3(0.1, 0.35, 1.0), smoothstep(0.0, 0.45, along));
          vec3 color = mix(hot, vec3(1.0, 0.42, 0.08), smoothstep(0.4, 1.0, along));
          gl_FragColor = vec4(color * core * (1.0 - along) * 1.25, 1.0);
        }`,
    })
    return { geometry, material }
  }, [])

  useFrame((_, frameTime) => {
    material.uniforms.time.value = (material.uniforms.time.value + Math.min(frameTime, 0.1)) % 100
    race.entrants.forEach(({ car }, i) => {
      const [cos, sin] = [Math.cos(car.heading), Math.sin(car.heading)]
      for (const k of [0, 1]) {
        const side = k ? EXHAUST.side : -EXHAUST.side
        o.position.set(car.x - cos * EXHAUST.back + sin * side, EXHAUST.up, car.z + sin * EXHAUST.back + cos * side)
        o.rotation.set(0, car.heading, 0)
        const size = car.boost > 0.02 ? car.boost : 0
        o.scale.set(size * 1.5, size * 0.085, size * 0.085)
        o.updateMatrix()
        mesh.current.setMatrixAt(i * 2 + k, o.matrix)
      }
    })
    mesh.current.instanceMatrix.setUsage(DynamicDrawUsage).needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[geometry, material, race.entrants.length * 2]} frustumCulled={false} renderOrder={4} layers={inMirror} />
  )
}
