import {
  Color, DoubleSide, Matrix4, MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial, Vector2, Vector3,
  type Camera, type Material, type Mesh, type Object3D, type Texture,
} from 'three'
import { useEffects } from '../game/effects'
import { weather } from '../game/weather'
import { detailTexture } from './detailTexture'
import { treeTexture } from './treeTexture'

/**
 * The materials of the landscape. They start as the cheap kinds that three.js has, because the
 * landscape fills most of the screen, and the effects are added to their shaders below.
 *
 * Every effect is a number that is 0 when its switch is off. That way a switch works at once:
 * changing a number costs nothing, building a new shader would freeze the game for a moment.
 */
export const shared = {
  detail: { value: detailTexture },
  /** Seconds, for the wind. */
  time: { value: 0 },
  snowAmount: { value: 0 },
  wetness: { value: 0 },
  noiseOn: { value: 0 },
  bumpsOn: { value: 0 },
  roughOn: { value: 0 },
  scatterOn: { value: 0 },
  mirrorOn: { value: 0 },
  mirrorPart: { value: 1 },
  /** 1 = the whole wet road is a mirror, 0 = only puddles. */
  mirrorRoad: { value: 0 },
  cloudShade: { value: 0 },
  cloudDrift: { value: new Vector2() },
  mirror: { value: null as Texture | null },
  mirrorMatrix: { value: new Matrix4() },
  /** Towards the sun, as the camera sees it, and the light that comes from there. */
  sunDirection: { value: new Vector3() },
  sunLight: { value: new Color() },
}

const HEADER = /* glsl */ `
  varying vec3 worldAt;
  uniform sampler2D detail, mirror;
  uniform mat4 mirrorMatrix;
  uniform float snowAmount, wetness, noiseOn, bumpsOn, roughOn, scatterOn, mirrorOn, mirrorRoad, mirrorPart, cloudShade;
  uniform vec2 cloudDrift;
  uniform vec3 sunDirection, sunLight;
  const vec3 SNOW = vec3(0.78, 0.82, 0.9);
`

/** Adds pieces of shader code behind the named steps of a three.js material. */
function extend<M extends Material>(name: string, material: M, steps: Record<string, string>, vertex: [string, string][] = []) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared)
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 worldAt;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\nworldAt = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    for (const [step, code] of vertex) shader.vertexShader = shader.vertexShader.replace(step, code)
    const extras = vertex.length ? 'varying float vLeaf;' : ''
    let code = shader.fragmentShader.replace('void main() {', `${HEADER}\n${extras}\nvoid main() {`)
    for (const [step, extra] of Object.entries(steps)) {
      // The reflection has to come before the haze, everything else after its step.
      const include = `#include <${step}>`
      code = code.replace(include, step === 'fog_fragment' ? `${extra}\n${include}` : `${include}\n${extra}`)
    }
    shader.fragmentShader = code
  }
  material.customProgramCacheKey = () => name
  return material
}

const LOOK_UP = /* glsl */ `
  vec4 large = texture2D(detail, worldAt.xz * 0.021);
  vec4 fine = texture2D(detail, worldAt.xz * 0.31);
`

/** The normal map: tilts the surface a little, so the light catches the bumps. */
const bumps = (strength: number) => /* glsl */ `
  vec2 tilt = (fine.rg - 0.5) * bumpsOn * ${strength.toFixed(2)};
  normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz);
`

/** Drifting shadows of the clouds. */
const CLOUD_SHADE = /* glsl */ `
  diffuseColor.rgb *= 1.0 - cloudShade * smoothstep(0.5, 0.75, texture2D(detail, worldAt.xz * 0.0023 + cloudDrift).b);
`

const LAND = {
  color_fragment: /* glsl */ `
    ${LOOK_UP}
    diffuseColor.rgb *= 1.0 + noiseOn * ((large.b - 0.5) * 0.7 + (fine.a - 0.5) * 0.6);
    // With ground texture on, the snow lies in drifts and lets some grass through.
    float cover = snowAmount * mix(0.88, 0.7 + 0.3 * smoothstep(0.25, 0.55, large.b), noiseOn);
    diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, cover);
    ${CLOUD_SHADE}`,
  normal_fragment_maps: bumps(0.9),
  // Physically based version only: snow is smoother than soil.
  roughnessmap_fragment: /* glsl */ `
    roughnessFactor = mix(0.96 - 0.12 * noiseOn * fine.a, 0.62, cover);`,
  emissivemap_fragment: /* glsl */ `
    float facing = dot(normal, sunDirection);
    // Subsurface scattering: light that went into the snow comes out blue on the shaded side.
    totalEmissiveRadiance += scatterOn * cover * vec3(0.03, 0.07, 0.16) * (1.0 - max(facing, 0.0));
    // Roughness: a few crystals are smooth enough to flash.
    float crystal = texture2D(detail, worldAt.xz * 1.7).a * fine.a;
    float near = 1.0 - smoothstep(8.0, 45.0, length(vViewPosition));
    totalEmissiveRadiance += roughOn * cover * near * smoothstep(0.52, 0.62, crystal) * sunLight * 0.35;`,
}

const TREE = {
  color_fragment: /* glsl */ `
    // Snow lies on what faces up.
    vec3 upward = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, snowAmount * (0.2 + 0.65 * smoothstep(0.0, 0.8, dot(normalize(vNormal), upward))));`,
  // Leaves are lit from the side they are on, whichever way you look at them.
  normal_fragment_begin: /* glsl */ `
    normal = normalize(vNormal);
    nonPerturbedNormal = normal;`,
  emissivemap_fragment: /* glsl */ `
    // Subsurface scattering: with the sun behind it, a tree glows because light passes through the leaves.
    vec3 toEye = normalize(vViewPosition);
    float through = pow(max(dot(-toEye, sunDirection), 0.0), 3.0);
    float wrap = max(0.0, 0.5 - 0.5 * dot(normal, sunDirection));
    totalEmissiveRadiance += scatterOn * vLeaf * diffuseColor.rgb * sunLight * (through * 0.5 + wrap * 0.08);`,
}
/** Only the leaves take the colour of the tree and move in the wind. The wood keeps its own. */
const TREE_VERTEX: [string, string][] = [
  ['varying vec3 worldAt;', 'varying vec3 worldAt;\nattribute float leaf;\nvarying float vLeaf;\nuniform float time;'],
  ['#include <color_vertex>', /* glsl */ `
    vColor = vec4(color * mix(vec3(1.0), instanceColor, leaf), 1.0);
    vLeaf = leaf;`],
  ['#include <begin_vertex>', /* glsl */ `
    #include <begin_vertex>
    float phase = instanceMatrix[3].x * 0.3 + instanceMatrix[3].z * 0.2;
    float gust = sin(time * 1.3 + phase) + 0.5 * sin(time * 2.9 + phase * 1.7);
    transformed.xz += vec2(0.8, 0.5) * gust * 0.0009 * position.y * position.y;
    transformed += leaf * 0.035 * sin(time * vec3(3.1, 3.7, 2.7) + position.yzx * 4.0 + phase);`],
]

const PAINT = {
  color_fragment: /* glsl */ `
    ${LOOK_UP}
    diffuseColor.rgb *= 1.0 + noiseOn * (fine.a - 0.5) * 0.5;
    diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, snowAmount * mix(0.45, 0.85 * smoothstep(0.2, 0.5, large.b), noiseOn));
    ${CLOUD_SHADE}`,
  roughnessmap_fragment: /* glsl */ `
    roughnessFactor = mix(0.75, 0.3, wetness);`,
}

const ROAD = {
  color_fragment: /* glsl */ `
    ${LOOK_UP}
    float patches = mix(0.5, large.b, max(noiseOn, roughOn));
    diffuseColor.rgb *= 1.0 + noiseOn * ((fine.a - 0.5) * 0.36 + (large.b - 0.5) * 0.3);
    // As a mirror, the water covers the whole road. Otherwise it stands in puddles.
    float puddle = wetness * max(smoothstep(0.48, 0.64, patches), mirrorRoad * (0.8 + 0.2 * smoothstep(0.3, 0.5, patches)));
    // The roughness map: packed snow is matt, the bare patches between are smooth ice.
    float packed = mix(0.32, 0.72 * smoothstep(0.36, 0.6, patches), roughOn);
    float ice = snowAmount * roughOn * (1.0 - smoothstep(0.36, 0.6, patches));
    diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, snowAmount * packed);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.27, 0.36), ice * 0.6);
    ${CLOUD_SHADE}`,
  normal_fragment_maps: /* glsl */ `
    float flatness = max(puddle, ice);
    vec2 tilt = (fine.rg - 0.5) * bumpsOn * 0.8 * (1.0 - 0.9 * flatness);
    normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz);`,
  specularmap_fragment: /* glsl */ `
    specularStrength *= 1.0 + 1.5 * puddle + 7.0 * ice;`,
  roughnessmap_fragment: /* glsl */ `
    roughnessFactor = 0.88 + 0.2 * noiseOn * (fine.a - 0.5);
    roughnessFactor = mix(roughnessFactor, 0.42, wetness);
    roughnessFactor = mix(roughnessFactor, 0.12, max(puddle, ice));
    roughnessFactor = mix(roughnessFactor, 0.8, snowAmount * packed);`,
  // The planar reflection: the mirrored picture from Renderer.tsx, stronger the flatter you look at it.
  fog_fragment: /* glsl */ `
    if (mirrorOn > 0.0) {
      vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
      float grazing = pow(1.0 - abs(dot(normalize(vViewPosition), up)), 3.0);
      vec4 m = mirrorMatrix * vec4(worldAt, 1.0);
      vec2 at = clamp(m.xy / m.w + tilt * 0.05, 0.0, 0.985) * mirrorPart;
      float smear = mix(0.004 + 0.012 * (1.0 - flatness), 0.0012, mirrorRoad * wetness) * mirrorPart;
      vec3 seen = 0.4 * texture2D(mirror, at).rgb
        + 0.3 * texture2D(mirror, at + vec2(0.0, smear)).rgb
        + 0.3 * texture2D(mirror, at - vec2(0.0, smear)).rgb;
      float wetShine = wetness * (0.18 + 0.5 * grazing) * (0.6 + 0.8 * puddle / max(wetness, 0.01));
      float fullShine = wetness * (0.62 + 0.36 * grazing);
      float shine = mix(wetShine, fullShine, mirrorRoad) + ice * (0.15 + 0.4 * grazing);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, seen, mirrorOn * clamp(shine, 0.0, 0.94));
    }`,
}

/**
 * Two versions of each: a cheap one, and a physically based one (PBR) that works out how light
 * bounces off from how rough and how metallic the surface is. The PBR switch swaps them.
 */
const partner = new Map<Material, { simple: Material; pbr: Material }>()
export function pairUp<M extends Material>(simple: M, pbr: Material) {
  const pair = { simple, pbr }
  partner.set(simple, pair)
  partner.set(pbr, pair)
  return simple
}
export function swapMaterials(scene: Object3D, usePbr: boolean) {
  scene.traverse((o) => {
    const mesh = o as Mesh
    const pair = mesh.isMesh && partner.get(mesh.material as Material)
    if (pair) mesh.material = usePbr ? pair.pbr : pair.simple
  })
}

const lambert = () => new MeshLambertMaterial({ vertexColors: true })
const standard = () => new MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.85 })

/** Rocks and bushes: one colour each, with snow on them in winter. */
const STONE = {
  color_fragment: /* glsl */ `
    diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, snowAmount * 0.72);`,
}
export const stoneMaterial = pairUp(
  extend('stone', new MeshLambertMaterial(), STONE),
  extend('stone pbr', new MeshStandardMaterial({ roughness: 0.85 }), STONE),
)

export const landMaterial = pairUp(extend('land', lambert(), LAND), extend('land pbr', standard(), LAND))
/** alphaToCoverage gives the leaves soft edges without sorting them from back to front. */
const LEAFY = { vertexColors: true, map: treeTexture, alphaTest: 0.4, alphaToCoverage: true, side: DoubleSide }
export const treeMaterial = pairUp(
  extend('tree', new MeshLambertMaterial(LEAFY), TREE, TREE_VERTEX),
  extend('tree pbr', new MeshStandardMaterial({ ...LEAFY, roughness: 0.75 }), TREE, TREE_VERTEX),
)
export const paintMaterial = pairUp(extend('paint', lambert(), PAINT), extend('paint pbr', standard(), PAINT))
const roadPbr = extend('road pbr', standard(), ROAD)
export const roadMaterial = extend('road', new MeshPhongMaterial({ vertexColors: true, shininess: 45 }), ROAD)
pairUp(roadMaterial, roadPbr)

export const plainMaterial = new MeshLambertMaterial()
/** Buildings: every corner has its own colour. */
export const builtMaterial = pairUp(
  new MeshLambertMaterial({ vertexColors: true }),
  new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 }),
)

/** Spectators. One shape for all of them: who has which skin, hair and trousers follows from where they sit. */
export const crowdMaterial = new MeshLambertMaterial({ side: DoubleSide })
crowdMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.time = shared.time
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', 'attribute vec2 look;\nuniform float time;\nvoid main() {')
    .replace('#include <color_vertex>', /* glsl */ `
      #include <color_vertex>
      vec3 chance = fract(sin(vec3(dot(instanceMatrix[3].xyz, vec3(12.99, 78.23, 37.72))) + vec3(0.0, 2.1, 4.7)) * 43758.5);
      vec3 skin = mix(vec3(0.62, 0.36, 0.23), vec3(0.16, 0.075, 0.04), chance.x);
      vec3 trousers = mix(vec3(0.02, 0.03, 0.06), vec3(0.2, 0.17, 0.13), chance.y * chance.y);
      vec3 hair = mix(vec3(0.012, 0.009, 0.008), vec3(0.24, 0.13, 0.05), chance.z * chance.z);
      if (look.x > 2.5) vColor.rgb = hair;
      else if (look.x > 1.5) vColor.rgb = trousers;
      else if (look.x > 0.5) vColor.rgb = skin;`)
    .replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      float beat = instanceMatrix[3].x * 7.0 + instanceMatrix[3].z * 3.0;
      transformed.x += look.y * 0.22 * sin(time * 7.0 + beat);
      transformed.y += (look.y > 0.0 ? 0.03 : 0.004) * sin(time * 5.0 + beat);`)
}

const dry = new Color('#ffffff')
const soaked = new Color('#989eac')

/** Called once per frame. sun is the direction towards the sun in the world. */
export function updateMaterials(camera: Camera, sun: Vector3) {
  const on = useEffects.getState()
  shared.noiseOn.value = Number(on.noise)
  shared.bumpsOn.value = Number(on.normalMap)
  shared.roughOn.value = Number(on.roughness)
  shared.scatterOn.value = Number(on.scattering)
  shared.snowAmount.value = weather.white
  shared.wetness.value = weather.wet
  shared.sunDirection.value.copy(sun).transformDirection(camera.matrixWorldInverse)
  shared.sunLight.value.copy(weather.sunColor).multiplyScalar(weather.sun)
  shared.mirrorRoad.value = Number(on.mirrorRoad && weather.rain > 0) * Math.min(1, weather.rain * 2)
  shared.cloudShade.value = on.clouds ? 0.3 * weather.clouds * Math.min(1, weather.sun / 3) : 0
  roadMaterial.color.lerpColors(dry, soaked, weather.wet)
  roadPbr.color.copy(roadMaterial.color)
  roadMaterial.specular.setScalar(weather.wet * 0.75)
}

/** part: how much of the picture is in use, from the lower left corner. */
export function setMirror(texture: Texture, matrix: Matrix4, part: number, on: boolean) {
  shared.mirrorPart.value = part
  shared.mirror.value = texture
  shared.mirrorMatrix.value.copy(matrix)
  shared.mirrorOn.value = Number(on)
}
