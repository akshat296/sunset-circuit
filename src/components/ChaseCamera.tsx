import { useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'
import { PerspectiveCamera, Vector3 } from 'three'
import { CAMERA, CAR } from '../config'
import { angleBetween, clamp, damp } from '../game/math'
import { pace } from '../game/pace'
import { race } from '../game/race'
import { useHud } from '../game/store'

const eye = new Vector3()
const target = new Vector3()

/** Follows your car during the race, and circles it on the start and finish screens. */
export function ChaseCamera() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const portrait = useThree((s) => s.size.width < s.size.height)
  const angle = useRef(0)
  const orbit = useRef(0)
  const lastRace = useRef(-1)

  useFrame(() => {
    const { paused, raceNumber, phase } = useHud.getState()
    if (paused) return
    const dt = Math.min(pace.seconds, 0.1)
    const { car } = race.player
    const newRace = lastRace.current !== raceNumber
    lastRace.current = raceNumber

    if (phase === 'menu' || phase === 'finished') {
      orbit.current += dt * 0.22
      const a = car.heading + 0.75 + orbit.current
      const distance = portrait ? 9 : 6.4
      eye.set(car.x + Math.cos(a) * distance, phase === 'menu' ? 1.5 : 2.4, car.z - Math.sin(a) * distance)
      target.set(car.x, 0.7, car.z)
      // Glide in after the finish instead of cutting.
      if (newRace) camera.position.copy(eye)
      else camera.position.lerp(eye, 1 - Math.exp(-3.5 * dt))
      camera.fov = damp(camera.fov, 46, 3, dt)
      camera.lookAt(target)
      camera.updateProjectionMatrix()
      angle.current = car.heading
      return
    }

    if (newRace) {
      angle.current = car.heading
      orbit.current = 0
    }
    // Look where the car is going, not only where it points: that shows a slide.
    const slide = Math.atan2(car.sideSpeed, Math.max(car.forwardSpeed, 8))
    const wanted = car.heading - slide * 0.5
    angle.current += angleBetween(angle.current, wanted) * (1 - Math.exp(-CAMERA.follow * dt))

    const cos = Math.cos(angle.current)
    const sin = Math.sin(angle.current)
    const speed = clamp(car.forwardSpeed / CAR.topSpeed, 0, 1)
    const distance = CAMERA.distance + speed * 0.7 + car.boost * 0.5
    camera.position.set(car.x - cos * distance, CAMERA.height, car.z + sin * distance)
    target.set(car.x + cos * CAMERA.lookAhead, 0.9, car.z - sin * CAMERA.lookAhead)
    camera.lookAt(target)

    const base = CAMERA.fieldOfView + (portrait ? 14 : 0)
    camera.fov = damp(camera.fov, base + CAMERA.speedFieldOfView * speed ** 1.5 + CAMERA.nitroFieldOfView * car.boost, 4, dt)
    camera.updateProjectionMatrix()
  })
  return null
}
