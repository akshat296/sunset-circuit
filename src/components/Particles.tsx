import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import { Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, ShaderMaterial } from 'three'
import { useEffects } from '../game/effects'
import { race, type Entrant } from '../game/race'
import { useHud } from '../game/store'
import { weather } from '../game/weather'

const COUNT = 170
/** Cars further away than this make no particles: you couldn't see them. */
const VISIBLE = 70

interface Kind {
  color: Color
  alpha: number
  size: number
  /** How much bigger it is at the end of its life. */
  grow: number
  life: number
  /** Upward speed at the start, and what pulls it down after that. */
  rise: number
  gravity: number
  spread: number
}

const kind = (color: string, k: Omit<Kind, 'color'>): Kind => ({ color: new Color(color), ...k })
const SMOKE = kind('#d9d3cd', { alpha: 0.3, size: 0.7, grow: 2.4, life: 0.8, rise: 0.8, gravity: 0, spread: 0.6 })
const DIRT = kind('#8a7448', { alpha: 0.45, size: 0.7, grow: 2.2, life: 0.7, rise: 1.4, gravity: 2, spread: 0.9 })
const SPRAY = kind('#c3cad6', { alpha: 0.22, size: 0.6, grow: 2.8, life: 0.6, rise: 1.6, gravity: 2, spread: 0.7 })
const POWDER = kind('#f4f7fc', { alpha: 0.4, size: 0.6, grow: 2.6, life: 0.8, rise: 1.5, gravity: 2, spread: 0.9 })
const SPARK = kind('#ffb84a', { alpha: 1, size: 0.09, grow: 0.4, life: 0.5, rise: 3.2, gravity: 11, spread: 5.5 })

/** Tyre smoke, dust from the grass, spray in the wet, powder in the snow, and sparks when cars touch. */
export function Particles() {
  const { geometry, material, place, look, bits } = useMemo(() => {
    const geometry = new InstancedBufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    geometry.setIndex([0, 1, 2, 0, 2, 3])
    // x, y, z, size and red, green, blue, alpha. They are there from the start, all invisible.
    const place = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage)
    const look = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage)
    geometry.setAttribute('place', place)
    geometry.setAttribute('look', look)
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { daylight: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float daylight;
        attribute vec4 place, look;
        varying vec4 tint;
        varying vec2 at;
        void main() {
          vec4 p = viewMatrix * vec4(place.xyz, 1.0);
          tint = look;
          tint.rgb *= look.a > 0.6 ? 1.0 : daylight; // sparks make their own light
          tint.a *= smoothstep(1.5, 4.5, -p.z); // nothing right in front of your eyes
          p.xy += position.xy * place.w;
          at = position.xy;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 tint;
        varying vec2 at;
        void main() {
          float soft = max(0.0, 1.0 - length(at));
          gl_FragColor = vec4(tint.rgb, tint.a * soft * soft * (3.0 - 2.0 * soft));
          #include <colorspace_fragment>
        }`,
    })
    const bits = Array.from({ length: COUNT }, () => ({
      kind: SMOKE, age: Infinity, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1,
    }))
    return { geometry, material, place, look, bits, next: 0 }
  }, [])
  const clock = useMemo(() => ({ wait: 0, next: 0, empty: false }), [])

  useFrame((_, frameTime) => {
    if (useHud.getState().paused) return
    const dt = Math.min(frameTime, 0.1)
    const on = useEffects.getState().particles
    material.uniforms.daylight.value = Math.min(1, 0.12 + (weather.light + weather.sun * 0.4) / 3.4)

    const emit = (k: Kind, x: number, z: number, vx: number, vz: number) => {
      const jolt = () => (Math.random() - 0.5) * 2 * k.spread
      Object.assign(bits[clock.next++ % COUNT], {
        kind: k, age: 0, x, y: 0.2, z,
        vx: vx + jolt(), vy: k.rise * (0.6 + Math.random() * 0.8), vz: vz + jolt(),
        size: k.size * (0.7 + Math.random() * 0.6),
      })
    }

    clock.wait -= dt
    if (on && clock.wait <= 0) {
      clock.wait = 0.045
      for (const entrant of race.entrants) {
        const k = kindFor(entrant)
        const { car } = entrant
        if (!k || Math.hypot(car.x - race.player.car.x, car.z - race.player.car.z) > VISIBLE) continue
        const [cos, sin] = [Math.cos(car.heading), Math.sin(car.heading)]
        for (const side of [-0.8, 0.8]) {
          emit(k, car.x - cos * 1.6 + sin * side, car.z + sin * 1.6 + cos * side, car.vx * 0.25, car.vz * 0.25)
        }
      }
    }
    for (const { x, z, impact } of race.bumps.splice(0)) {
      if (!on) continue
      const { vx, vz } = race.player.car
      for (let i = 0; i < Math.min(16, 3 + impact * 2); i++) emit(SPARK, x, z, vx * 0.7, vz * 0.7)
    }

    // Nothing in the air, and that has already been drawn: no work this frame.
    const empty = bits.every((b) => b.age >= b.kind.life)
    if (empty && clock.empty) return
    clock.empty = empty
    bits.forEach((b, i) => {
      b.age += dt
      const life = b.age / b.kind.life
      if (life >= 1) return void look.setW(i, 0)
      b.vy -= b.kind.gravity * dt
      b.x += b.vx * dt
      b.y = Math.max(0.05, b.y + b.vy * dt)
      b.z += b.vz * dt
      const { r, g, b: blue } = b.kind.color
      const size = b.size * (1 + (b.kind.grow - 1) * life)
      place.setXYZW(i, b.x, b.y + size * 0.6, b.z, size) // sitting on the road, not cut off by it
      look.setXYZW(i, r, g, blue, b.kind.alpha * (1 - life) * Math.min(1, life * 8 + 0.2))
    })
    place.needsUpdate = true
    look.needsUpdate = true
  })

  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />
}

function kindFor({ car, onGrass }: Entrant): Kind | null {
  const speed = Math.abs(car.forwardSpeed)
  if (weather.white > 0.5 && speed > 12) return POWDER
  if (onGrass && speed > 5) return DIRT
  if (weather.wet > 0.5 && speed > 14) return SPRAY
  return Math.abs(car.sideSpeed) > 4.5 ? SMOKE : null
}
