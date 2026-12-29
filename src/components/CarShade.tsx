import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { DynamicDrawUsage, InstancedMesh, Object3D, ShaderMaterial } from 'three'
import { race } from '../game/race'

const o = new Object3D()

/** The soft dark patch under each car, darkest where the tyres touch. Without it a car seems to float. */
export function CarShade() {
  const mesh = useRef<InstancedMesh>(null!)
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        vertexShader: /* glsl */ `
          varying vec2 at;
          void main() {
            at = position.xy;
            gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 at;
          void main() {
            // Metres from the middle of the car, x along it.
            vec2 p = abs(at * vec2(5.6, 3.0));
            float body = (1.0 - smoothstep(1.5, 2.7, p.x)) * (1.0 - smoothstep(0.45, 1.35, p.y));
            vec2 tyre = (p - vec2(1.35, 0.8)) / vec2(0.34, 0.26);
            float touch = exp(-dot(tyre, tyre));
            gl_FragColor = vec4(0.0, 0.0, 0.0, min(0.85, 0.6 * body + 0.6 * touch));
          }`,
      }),
    [],
  )
  useFrame(() => {
    race.entrants.forEach(({ car }, i) => {
      o.position.set(car.x, 0.048, car.z)
      o.rotation.set(-Math.PI / 2, 0, car.heading)
      o.scale.set(5.6, 3, 1)
      o.updateMatrix()
      mesh.current.setMatrixAt(i, o.matrix)
    })
    mesh.current.instanceMatrix.setUsage(DynamicDrawUsage).needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined, material, race.entrants.length]} frustumCulled={false} renderOrder={1}>
      <planeGeometry />
    </instancedMesh>
  )
}
