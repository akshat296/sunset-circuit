import { useGLTF } from '@react-three/drei'

/** The car from Blender, in two versions. tools/car_model.py makes both files. */
const FILES = ['car.glb', 'car-fine.glb'].map((name) => `${import.meta.env.BASE_URL}${name}`)

// The two "false" switch off decoders for compressed models, which these don't need.
export function useCarModels() {
  const [simple, fine] = useGLTF(FILES, false, false)
  return { simple: simple.scene, fine: fine.scene }
}

useGLTF.preload(FILES, false, false)

/** The race crew, also from Blender: tools/crew_model.py. */
const CREW = `${import.meta.env.BASE_URL}crew.glb`
export const useCrewModel = () => useGLTF(CREW, false, false).scene

useGLTF.preload(CREW, false, false)
