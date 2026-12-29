import { useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react'
import { Color, InstancedMesh, Layers, Object3D, type Material } from 'three'
import { inMirror } from './Renderer'

export interface Placement {
  x: number
  y: number
  z: number
  /** Turn around the vertical axis. */
  turn?: number
  scale?: number | [number, number, number]
  color?: string
}

const inView = new Layers()

/** Draws the same shape in many places in one go, which is far cheaper than many meshes. */
export function Scatter({ at, castShadow = false, mirrored = false, order = 0, material, handle, children }: {
  at: Placement[]
  castShadow?: boolean
  /** Shows up in the wet road. */
  mirrored?: boolean
  /** Higher numbers are drawn later. For see-through things. */
  order?: number
  material?: Material
  /** Gives the parent the mesh, to swap its shape. */
  handle?: Ref<InstancedMesh>
  /** A geometry, and a material unless one is passed in. */
  children: ReactNode
}) {
  const mesh = useRef<InstancedMesh>(null!)
  useImperativeHandle(handle, () => mesh.current)

  useLayoutEffect(() => {
    const o = new Object3D()
    const color = new Color()
    at.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z)
      o.rotation.set(0, p.turn ?? 0, 0)
      if (Array.isArray(p.scale)) o.scale.set(...p.scale)
      else o.scale.setScalar(p.scale ?? 1)
      o.updateMatrix()
      mesh.current.setMatrixAt(i, o.matrix)
      if (p.color) mesh.current.setColorAt(i, color.set(p.color))
    })
    mesh.current.instanceMatrix.needsUpdate = true
    mesh.current.computeBoundingSphere()
  }, [at])

  return (
    <instancedMesh ref={mesh} args={[undefined, material, at.length]} castShadow={castShadow} receiveShadow layers={mirrored ? inMirror : inView} renderOrder={order}>
      {children}
    </instancedMesh>
  )
}

/**
 * Splits a scatter into square blocks. Each block is drawn on its own, so the ones behind you
 * and far from the shadows cost nothing.
 */
export function inBlocks(at: Placement[], size = 110) {
  const blocks = new Map<string, Placement[]>()
  for (const p of at) {
    const key = `${Math.floor(p.x / size)},${Math.floor(p.z / size)}`
    if (!blocks.has(key)) blocks.set(key, [])
    blocks.get(key)!.push(p)
  }
  return [...blocks.values()]
}
