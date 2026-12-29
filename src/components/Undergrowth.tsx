import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import {
  BufferGeometry, Color, DataTexture, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedBufferAttribute,
  InstancedBufferGeometry, LinearFilter, MeshLambertMaterial, RedFormat, Vector2, Vector3,
} from 'three'
import { TRACK } from '../config'
import { useEffects } from '../game/effects'
import { lerp, seededRandom } from '../game/math'
import { distanceToRoad, halfWidth, sampleCount, samples } from '../game/track'
import { useHud } from '../game/store'
import { shared, stoneMaterial } from './materials'
import { LAND, landHeight, nearGrandstand } from './places'
import { inBlocks, Scatter, type Placement } from './Scatter'

/**
 * Procedural instancing. One tuft of grass is drawn thousands of times and one rock hundreds of times,
 * each a bit different. Nothing of it is stored in a file.
 */
export function Undergrowth() {
  const group = useRef<Group>(null!)
  useFrame(() => {
    group.current.visible = useEffects.getState().grass
  })
  return (
    <>
      <Grass />
      <group ref={group}>
        <Rocks />
      </group>
    </>
  )
}

const TUFTS = 12000
const AREA = 88 // metres: the side of the square of grass that travels with you
const MAP_SIZE = 512
const MAP_METRES = 1100
const MAP_REACH = 42 // distances up to this are in the map

/** A picture of how far it is to the road, so the graphics card knows where grass may grow. */
function makeRoadMap() {
  const away = new Float32Array(MAP_SIZE * MAP_SIZE).fill(Infinity)
  const metres = MAP_METRES / MAP_SIZE
  const reach = Math.ceil((MAP_REACH + halfWidth) / metres)
  // Going along the road and marking what is near is much faster than searching the road for every pixel.
  for (let i = 0; i < sampleCount; i += 2) {
    const { x, z } = samples[i]
    const [column, row] = [x, z].map((v) => Math.round((v / MAP_METRES + 0.5) * MAP_SIZE - 0.5))
    for (let r = Math.max(0, row - reach); r <= Math.min(MAP_SIZE - 1, row + reach); r++) {
      for (let c = Math.max(0, column - reach); c <= Math.min(MAP_SIZE - 1, column + reach); c++) {
        const dx = ((c + 0.5) / MAP_SIZE - 0.5) * MAP_METRES - x
        const dz = ((r + 0.5) / MAP_SIZE - 0.5) * MAP_METRES - z
        const k = r * MAP_SIZE + c
        away[k] = Math.min(away[k], dx * dx + dz * dz)
      }
    }
  }
  const pixels = Uint8Array.from(away, (d) => Math.max(0, Math.min(1, (Math.sqrt(d) - halfWidth + 2) / MAP_REACH)) * 255)
  const map = new DataTexture(pixels, MAP_SIZE, MAP_SIZE, RedFormat)
  map.minFilter = map.magFilter = LinearFilter
  map.unpackAlignment = 1
  map.needsUpdate = true
  return map
}

/** Five blades that lean in different directions. */
function makeTuft() {
  const positions: number[] = []
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + i
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const lean = 0.1 + (i % 3) * 0.05
    const [x, z] = [cos * 0.07, sin * 0.07]
    positions.push(x - sin * 0.026, 0, z + cos * 0.026, x + sin * 0.026, 0, z - cos * 0.026)
    positions.push(x + cos * lean, 0.8 + (i % 2) * 0.35, z + sin * lean)
  }
  const tuft = new InstancedBufferGeometry()
  tuft.setAttribute('position', new Float32BufferAttribute(positions, 3))
  // All of it faces up, so the grass is lit like the ground it stands on.
  tuft.setAttribute('normal', new Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  return tuft
}

const ahead = new Vector3()

function Grass() {
  const { geometry, material, uniforms } = useMemo(() => {
    const geometry = makeTuft()
    const random = seededRandom(21)
    geometry.setAttribute(
      'seed',
      new InstancedBufferAttribute(Float32Array.from({ length: TUFTS * 3 }, random), 3),
    )
    const uniforms = {
      roadMap: { value: makeRoadMap() },
      middle: { value: new Vector2() },
      time: { value: 0 },
      detail: shared.detail,
      snowAmount: shared.snowAmount,
    }
    const material = new MeshLambertMaterial({ side: 2 })
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', /* glsl */ `
          attribute vec3 seed;
          uniform sampler2D roadMap, detail;
          uniform vec2 middle;
          uniform float time, snowAmount;
          varying vec3 bladeColor;
          void main() {`)
        .replace('#include <begin_vertex>', /* glsl */ `
          // Every tuft has a fixed place in the world. The square only decides which ones are drawn.
          vec2 offset = mod(seed.xy * ${AREA.toFixed(1)} - middle, ${AREA.toFixed(1)}) - ${(AREA / 2).toFixed(1)};
          vec2 place = middle + offset;
          float away = texture2D(roadMap, place / ${MAP_METRES.toFixed(1)} + 0.5).r * ${MAP_REACH.toFixed(1)} - 2.0;
          vec4 patches = texture2D(detail, place * 0.021);
          float edge = 1.0 - smoothstep(0.36, 0.5, max(abs(offset.x), abs(offset.y)) / ${AREA.toFixed(1)});
          float height = smoothstep(1.7, 3.6, away) * (1.0 - smoothstep(30.0, 36.0, away)) * edge
            * (0.16 + 0.34 * seed.z) * (0.6 + 0.8 * patches.b) * (1.0 - 0.45 * snowAmount);
          float turn = seed.z * 40.0;
          mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
          vec3 transformed = position;
          transformed.xz = spin * transformed.xz * (0.6 + height);
          transformed.y *= height;
          float wind = sin(time * 1.9 + place.x * 0.22 + place.y * 0.17) + 0.4 * sin(time * 4.3 + place.x * 0.9);
          transformed.xz += vec2(0.05, 0.03) * wind * position.y * height * 2.5;
          transformed.xz += place;
          if (height < 0.03) transformed = vec3(0.0, -50.0, 0.0);
          float dry = smoothstep(0.35, 0.8, patches.b + (seed.x - 0.5) * 0.4);
          bladeColor = mix(vec3(0.075, 0.12, 0.022), vec3(0.24, 0.22, 0.06), dry) * (0.45 + 0.95 * position.y);
          bladeColor = mix(bladeColor, vec3(0.75, 0.79, 0.87), snowAmount * (0.35 + 0.5 * position.y));`)
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'varying vec3 bladeColor;\nvoid main() {')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = bladeColor;')
        // Seen from behind, a blade is still lit from above.
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
    }
    return { geometry, material, uniforms }
  }, [])

  useFrame(({ camera }, frameTime) => {
    geometry.instanceCount = useEffects.getState().grass ? TUFTS : 1
    camera.getWorldDirection(ahead)
    uniforms.middle.value.set(camera.position.x + ahead.x * 30, camera.position.z + ahead.z * 30)
    if (!useHud.getState().paused) uniforms.time.value += Math.min(frameTime, 0.1)
  })
  return <mesh geometry={geometry} material={material} frustumCulled={false} receiveShadow />
}

/** A ball of triangles, pushed in and out by chance. */
function lump(seed: number, detail: number, flat: number, rough: number) {
  const g = new IcosahedronGeometry(1, detail)
  const position = g.getAttribute('position')
  const random = seededRandom(seed)
  const pushes = new Map<string, number>()
  for (let i = 0; i < position.count; i++) {
    // The same corner shows up in several triangles: move it the same way in all of them.
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((v) => v.toFixed(2)).join()
    if (!pushes.has(key)) pushes.set(key, 1 + (random() - 0.5) * rough)
    const push = pushes.get(key)!
    position.setXYZ(i, position.getX(i) * push, position.getY(i) * push * flat, position.getZ(i) * push)
  }
  g.computeVertexNormals()
  g.deleteAttribute('uv')
  return g as BufferGeometry
}

function Rocks() {
  const { blocks, rock } = useMemo(() => {
    const random = seededRandom(33)
    const rocks: Placement[] = []
    const tint = new Color()
    for (let tries = 0; tries < 3600; tries++) {
      const x = lerp(LAND.x[0], LAND.x[1], random())
      const z = lerp(LAND.z[0], LAND.z[1], random())
      const away = distanceToRoad(x, z)
      // Behind the rail only: nobody should hit a rock.
      if (away < TRACK.resetDistance + 2.4 || away > 50 || nearGrandstand(x, z)) continue
      const size = 0.25 + random() ** 3 * 1.3
      rocks.push({
        x, z,
        y: landHeight(x, z, away),
        turn: random() * 6,
        scale: [size, size * lerp(0.7, 1.1, random()), size * lerp(0.7, 1.2, random())],
        color: `#${tint.set('#8a857d').multiplyScalar(lerp(0.7, 1.15, random())).getHexString()}`,
      })
    }
    return { blocks: inBlocks(rocks, 220), rock: lump(1, 1, 0.75, 0.5) }
  }, [])
  return blocks.map((at, i) => (
    <Scatter key={i} at={at} material={stoneMaterial}>
      <primitive object={rock} attach="geometry" />
    </Scatter>
  ))
}
