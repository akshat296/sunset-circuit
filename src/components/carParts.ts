import {
  Color, Float32BufferAttribute, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  type BufferGeometry, type Material, type Object3D,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export interface CarParts {
  paint: BufferGeometry
  glass: BufferGeometry
  trim: BufferGeometry
  lamps: BufferGeometry
  /** Front left, front right, rear left, rear right. */
  wheels: { geometry: BufferGeometry; position: [number, number, number]; steers: boolean }[]
}

export const glassMaterial = new MeshStandardMaterial({ color: '#12151a', roughness: 0.05, metalness: 0.4 })
/**
 * Everything else: carbon, rubber, rims, steel. It is one material, so it is one request to the graphics card.
 * Colour, roughness and metalness come from the model, corner by corner.
 */
export const trimMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
trimMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', 'attribute vec2 finish;\nvarying vec2 vFinish;\nvoid main() {\nvFinish = finish;')
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', 'varying vec2 vFinish;\nvoid main() {')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
    // A low sun would turn black trim white at a flat angle. Only metal may shine that much.
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = mix(0.22, 1.0, vFinish.y);')
}
/** Lamps ignore the light around them. */
export const lampMaterial = new MeshBasicMaterial({ vertexColors: true })

const LAMP_COLORS: Record<string, string> = { Headlight: '#fff6e4', 'Tail light': '#ff2a16' }

const parts = new WeakMap<Object3D, CarParts>()

/**
 * Sorts the model into as few pieces as possible. Every piece of every car is one request to the
 * graphics card per frame, and the model comes with about 30 of them. This makes it 8.
 */
export function carParts(model: Object3D): CarParts {
  if (!parts.has(model)) parts.set(model, sortParts(model))
  return parts.get(model)!
}

function sortParts(model: Object3D): CarParts {
  const body = meshesIn(model.getObjectByName('CarBody')!)
  const pick = (...names: string[]) => merge(body.filter((m) => names.includes((m.material as Material).name)))
  return {
    paint: pick('Car paint'),
    glass: pick('Glass'),
    lamps: pick('Headlight', 'Tail light'),
    trim: merge(body.filter((m) => !['Car paint', 'Glass', 'Headlight', 'Tail light'].includes((m.material as Material).name))),
    wheels: ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'].map((name) => ({
      geometry: merge(meshesIn(model.getObjectByName(`${name}_spin`)!)),
      position: model.getObjectByName(name)!.position.toArray(),
      steers: name.startsWith('Wheel_F'),
    })),
  }
}

export function meshesIn(root: Object3D) {
  const found: Mesh[] = []
  root.traverse((o) => {
    if (o instanceof Mesh) found.push(o)
  })
  return found
}

/**
 * Joins meshes into one, and writes each one's colour and finish into its corners.
 * A model may bring shades of its own, such as lips on a face. They go on top of the material's colour.
 * colors: other colours for some of the materials, by name.
 */
export function merge(meshes: Mesh[], colors: Record<string, string> = LAMP_COLORS) {
  return mergeGeometries(
    meshes.map((mesh) => {
      const geometry = mesh.geometry.clone() as BufferGeometry
      const material = mesh.material as MeshStandardMaterial
      const color = colors[material.name] ? new Color(colors[material.name]) : material.color
      const count = geometry.getAttribute('position').count
      const tints = new Float32Array(count * 3)
      const finish = new Float32Array(count * 2)
      const shade = geometry.getAttribute('color')
      for (let i = 0; i < count; i++) {
        color.toArray(tints, i * 3)
        if (shade) {
          tints[i * 3] *= shade.getX(i)
          tints[i * 3 + 1] *= shade.getY(i)
          tints[i * 3 + 2] *= shade.getZ(i)
        }
        finish.set([material.roughness, material.metalness], i * 2)
      }
      geometry.setAttribute('color', new Float32BufferAttribute(tints, 3))
      geometry.setAttribute('finish', new Float32BufferAttribute(finish, 2))
      return geometry
    }),
  )
}
