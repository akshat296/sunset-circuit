import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo } from 'react'
import {
  BufferGeometry, Float32BufferAttribute, Layers, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, Scene,
  ShaderMaterial, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderTarget, type Object3D, type WebGLRenderer,
} from 'three'
import { CAR } from '../config'
import { useEffects } from '../game/effects'
import { clamp } from '../game/math'
import { frameEnds, pace, watchCard } from '../game/pace'
import { mostSteer } from '../game/car'
import { race } from '../game/race'
import { useHud } from '../game/store'
import { weather } from '../game/weather'
import { setMirror, swapMaterials } from './materials'
import { ROAD_HEIGHT } from './places'
import { addVariant, drawAllVariants } from './variants'

/** Give this to an object as its layers to make it show up in the wet road. */
export const inMirror = new Layers()
inMirror.enable(1)

/** The picture of the reflection is this much smaller than the screen. Puddles use only a part of it. */
const MIRROR_SCALE = 0.65
const PUDDLES = 0.6
/** Reflections further away than this are left out, in metres. */
const MIRROR_REACH = 190

/**
 * Draws each frame, in up to three steps:
 *  1. the planar reflection: the scene again, from a camera mirrored in the road,
 *  2. the scene itself, into a picture with smooth edges,
 *  3. that picture onto the screen, enlarged if it was drawn smaller, and smeared for motion blur.
 * Step 1 is skipped when it is switched off or wouldn't show. It is always the same steps, because the first
 * time a graphics card draws something in a new way it needs a moment.
 */
export function Renderer() {
  const { gl, scene, camera } = useThree() as unknown as { gl: WebGLRenderer; scene: Scene; camera: PerspectiveCamera }
  const tools = useMemo(() => ({ mirror: makeMirror(), blur: makeBlur() }), [])
  const trackNumber = useHud((s) => s.trackNumber)

  useLayoutEffect(
    () => () => {
      tools.mirror.target.dispose()
      tools.blur.target.dispose()
    },
    [tools],
  )

  /**
   * Draws everything once before the race, and again on every new track, also what is out of view and what is switched off.
   * The first time the graphics card sees something it needs a moment, and mid-race that is a freeze.
   */
  useLayoutEffect(() => {
    const stop = addVariant('pbr', (on) => swapMaterials(scene, on))
    const outOfView: Object3D[] = []
    scene.traverse((o) => {
      if (!o.frustumCulled) return
      o.frustumCulled = false
      outOfView.push(o)
    })
    drawAllVariants(() => {
      tools.mirror.draw(gl, scene, camera, 1)
      tools.blur.draw(gl, scene, camera, 0.01, 0, 1)
    })
    for (const o of outOfView) o.frustumCulled = true
    return stop
  }, [gl, scene, camera, tools, trackNumber])

  // The 1 tells React Three Fiber that this component does the drawing, after all other updates.
  useFrame(() => {
    const on = useEffects.getState()
    const { phase, paused } = useHud.getState()

    const mirrorRoad = on.mirrorRoad && weather.rain > 0
    const reflecting = mirrorRoad || (on.reflections && weather.wet + weather.white > 0.1)
    const { resolution } = pace
    const part = resolution * (mirrorRoad ? 1 : PUDDLES)
    if (reflecting) tools.mirror.draw(gl, scene, camera, part)
    setMirror(tools.mirror.target.texture, tools.mirror.matrix, part, reflecting)

    const { car } = race.player
    const speed = clamp((car.forwardSpeed - 14) / (CAR.topSpeed - 14), 0, 1) * (1 + 0.5 * car.boost)
    const blurring = on.motionBlur && phase === 'racing' && !paused && speed > 0.02
    // Sideways smear in a turn, by how much of the possible turn it is.
    const sweep = (car.steer / mostSteer(Math.abs(car.forwardSpeed), CAR.cornerGrip)) * 0.13 * speed
    tools.blur.draw(gl, scene, camera, blurring ? speed ** 1.4 : 0, blurring ? sweep : 0, resolution)

    if (pace.struggling !== useHud.getState().slow) useHud.setState({ slow: pace.struggling })
    watchCard(gl.getContext() as WebGL2RenderingContext, performance.now())
    const { programs, memory } = gl.info
    const { wrongWay, onGrass, boosting } = useHud.getState()
    frameEnds(
      performance.now(),
      `${phase}, ${weather.kind}, ${race.time.toFixed(1)} s, ${Math.round(car.forwardSpeed * 3.6)} km/h, ` +
        `${onGrass ? 'grass' : 'road'}${wrongWay ? ', wrong way' : ''}${boosting ? ', nitro' : ''}, rescues ${race.playerResets}, resolution ${Math.round(resolution * 100)}%, ` +
        `shaders ${programs?.length}, shapes ${memory.geometries}, pictures ${memory.textures}`,
    )
  }, 1)
  return null
}

/**
 * A picture to draw into that behaves like the screen. isXRRenderTarget makes three.js write final
 * screen colours into it. Then the same shaders serve for the screen and for the picture, so
 * switching between the two never has to build new ones.
 */
function screenLikeTarget(samples: number) {
  const target = new WebGLRenderTarget(4, 4, { samples, colorSpace: SRGBColorSpace })
  ;(target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true
  target.scissorTest = true
  target.texture.internalFormat = 'RGBA8' // the colours are final: store and read them as they are
  return target
}

const size = new Vector2()
const area = new Vector4()

/** Draw into only a part of the picture. Its size stays the same, so nothing has to be rebuilt. */
function useOnly(target: WebGLRenderTarget, part: number) {
  area.set(0, 0, Math.ceil(target.width * part), Math.ceil(target.height * part))
  target.viewport.copy(area)
  target.scissor.copy(area)
}

function makeMirror() {
  const target = screenLikeTarget(0)
  const eye = new PerspectiveCamera()
  eye.layers.set(1)
  const matrix = new Matrix4()
  const ahead = new Vector3()

  function draw(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, part: number) {
    gl.getDrawingBufferSize(size).multiplyScalar(MIRROR_SCALE).floor()
    target.setSize(Math.max(4, size.x), Math.max(4, size.y))
    useOnly(target, part)
    // The same camera, upside down below the road.
    camera.getWorldDirection(ahead)
    eye.position.set(camera.position.x, 2 * ROAD_HEIGHT - camera.position.y, camera.position.z)
    eye.up.set(0, -1, 0)
    eye.lookAt(eye.position.x + ahead.x, eye.position.y - ahead.y, eye.position.z + ahead.z)
    eye.updateMatrixWorld()
    eye.fov = camera.fov
    eye.aspect = camera.aspect
    eye.near = camera.near
    eye.far = MIRROR_REACH
    eye.updateProjectionMatrix()
    // From a place in the world to a place in the picture.
    matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    matrix.multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse)

    const { autoUpdate } = gl.shadowMap
    gl.shadowMap.autoUpdate = false // the shadows are the same ones
    gl.setRenderTarget(target)
    gl.clear()
    gl.render(scene, eye)
    gl.setRenderTarget(null)
    gl.shadowMap.autoUpdate = autoUpdate
  }
  return { target, matrix, draw }
}

function makeBlur() {
  const target = screenLikeTarget(4)
  const material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      picture: { value: target.texture },
      strength: { value: 0 },
      sweep: { value: 0 },
      wide: { value: 1 },
      part: { value: new Vector2(1, 1) },
      edge: { value: new Vector2(1, 1) },
      car: { value: new Vector2(0.5, 0.36) },
    },
    vertexShader: /* glsl */ `
      varying vec2 at;
      void main() {
        at = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 at;
      uniform sampler2D picture;
      uniform float strength, sweep, wide;
      uniform vec2 car, part, edge;
      void main() {
        // Everything streams away from the point you drive towards. Your own car stays sharp.
        vec2 out_ = at - vec2(0.5, 0.56);
        vec2 fromCar = (at - car) * vec2(wide, 1.25);
        float moving = smoothstep(0.17, 0.34, length(fromCar));
        float rim = smoothstep(0.08, 0.6, length(out_ * vec2(1.0, 0.8)));
        vec2 path = (out_ * 0.1 * rim * strength + vec2(sweep * 0.035, 0.0)) * moving;
        vec3 sum = vec3(0.0);
        // A little noise in the starting point hides the separate copies.
        float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        if (strength == 0.0) {
          gl_FragColor = vec4(texture2D(picture, min(at * part, edge)).rgb, 1.0);
          return;
        }
        for (int i = 0; i < 8; i++) {
          sum += texture2D(picture, min((at - path * ((float(i) + jitter) / 8.0)) * part, edge)).rgb;
        }
        gl_FragColor = vec4(sum / 8.0, 1.0);
      }`,
  })
  const triangle = new BufferGeometry()
  triangle.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const screen = new Scene()
  const mesh = new Mesh(triangle, material)
  mesh.frustumCulled = false
  screen.add(mesh)
  const flat = new OrthographicCamera()
  const place = new Vector3()

  function draw(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, strength: number, sweep: number, part: number) {
    gl.getDrawingBufferSize(size)
    target.setSize(size.x, size.y)
    useOnly(target, part)
    material.uniforms.part.value.set(area.z / size.x, area.w / size.y)
    material.uniforms.edge.value.set((area.z - 1) / size.x, (area.w - 1) / size.y)
    gl.setRenderTarget(target)
    gl.clear()
    gl.render(scene, camera)
    gl.setRenderTarget(null)

    const { car } = race.player
    place.set(car.x, 0.6, car.z).project(camera)
    material.uniforms.car.value.set(place.x * 0.5 + 0.5, place.y * 0.5 + 0.5)
    material.uniforms.strength.value = strength
    material.uniforms.sweep.value = sweep
    material.uniforms.wide.value = size.x / size.y
    gl.render(screen, flat)
  }
  return { target, draw }
}
