import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Color, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, ShaderMaterial, Vector3 } from 'three'
import { CAR } from '../config'
import { useEffects } from '../game/effects'
import { clamp } from '../game/math'
import { race } from '../game/race'
import { useHud } from '../game/store'
import { weather } from '../game/weather'

/** The drops fill a box around the camera. One that leaves on one side comes back in on the other. */
const BOX = new Vector3(44, 18, 44)

// All the drops move in the vertex shader: the processor only sends a few numbers per frame.
const vertexShader = /* glsl */ `
  attribute vec3 seed;
  uniform vec3 box, shift, streak;
  uniform vec2 size;
  uniform float sway, time;
  varying float fade;
  varying vec2 at;
  void main() {
    vec3 p = seed * box + shift;
    p.xz += sway * sin(time + seed.yx * 40.0);
    vec3 middle = cameraPosition + vec3(0.0, 4.0, 0.0);
    p = mod(p - middle, box) - box * 0.5 + middle;
    vec3 toEye = cameraPosition - p;
    float away = length(toEye);
    vec3 side = normalize(cross(streak, toEye));
    p += streak * size.y * position.y + side * size.x * position.x;
    fade = smoothstep(1.2, 3.0, away) * (1.0 - smoothstep(14.0, 21.0, away));
    at = position.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`

const fragmentShader = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  varying float fade;
  varying vec2 at;
  void main() {
    float edge = 1.0 - smoothstep(0.2, 0.5, max(abs(at.x), abs(at.y) * 0.9));
    gl_FragColor = vec4(color, opacity * fade * edge);
    #include <colorspace_fragment>
  }`

interface Kind {
  count: number
  /** Width and length of a drop, in metres. */
  size: [number, number]
  color: string
  opacity: number
  /** Metres per second, wind included. */
  fall: Vector3
  /** How far a flake drifts from side to side. */
  sway: number
  /** 1 = drops become streaks that lean towards you at speed. */
  streaks: number
  amount: () => number
}

const RAIN: Kind = {
  count: 2200, size: [0.026, 0.8], color: '#d6deee', opacity: 0.5,
  fall: new Vector3(3, -26, 1.5), sway: 0, streaks: 1, amount: () => weather.rain,
}
const SNOW: Kind = {
  count: 1700, size: [0.085, 0.085], color: '#ffffff', opacity: 0.9,
  fall: new Vector3(1.6, -3.2, 0.8), sway: 0.5, streaks: 0, amount: () => weather.snow,
}

/** Not weather, but it works the same way: motes in the air that turn into lines at speed. */
const SPEED_LINES: Kind = {
  count: 150, size: [0.018, 2.6], color: '#ffffff', opacity: 0.4,
  fall: new Vector3(0, 0, 0), sway: 0, streaks: 1,
  amount: () =>
    useEffects.getState().speedLines ? clamp((race.player.car.forwardSpeed - 30) / (CAR.topSpeed - 32), 0, 1) * (0.6 + 0.4 * race.player.car.boost) : 0,
}

export function Precipitation() {
  return (
    <>
      <Falling kind={SPEED_LINES} />
      <Falling kind={RAIN} />
      <Falling kind={SNOW} />
    </>
  )
}

const cameraSpeed = new Vector3()

function Falling({ kind }: { kind: Kind }) {
  const lastCamera = useRef<Vector3 | null>(null)
  const { geometry, material } = useMemo(() => {
    const geometry = new InstancedBufferGeometry()
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3),
    )
    geometry.setIndex([0, 1, 2, 0, 2, 3])
    geometry.setAttribute(
      'seed',
      new InstancedBufferAttribute(Float32Array.from({ length: kind.count * 3 }, () => Math.random()), 3),
    )
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: 2,
      uniforms: {
        box: { value: BOX },
        shift: { value: new Vector3() },
        streak: { value: new Vector3(0, 1, 0) },
        size: { value: kind.size },
        sway: { value: kind.sway },
        time: { value: 0 },
        color: { value: new Color(kind.color) },
        opacity: { value: kind.opacity },
      },
    })
    return { geometry, material }
  }, [kind])

  useFrame(({ camera }, frameTime) => {
    // Always at least one drop, so the first shower has nothing left to prepare.
    geometry.instanceCount = Math.max(1, Math.round(kind.count * kind.amount()))
    if (useHud.getState().paused) return
    const dt = Math.min(frameTime, 0.1)
    const { shift, streak, time } = material.uniforms
    time.value += dt
    shift.value.addScaledVector(kind.fall, dt)
    for (const axis of ['x', 'y', 'z'] as const) shift.value[axis] %= BOX[axis]

    lastCamera.current ??= camera.position.clone()
    cameraSpeed.copy(camera.position).sub(lastCamera.current).divideScalar(Math.max(dt, 0.001)).clampLength(0, 60)
    lastCamera.current.copy(camera.position)
    if (kind.streaks) streak.value.copy(kind.fall).addScaledVector(cameraSpeed, -0.45).normalize()
    material.uniforms.opacity.value = kind.opacity * Math.min(1, kind.amount() * 3)
  })

  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />
}
