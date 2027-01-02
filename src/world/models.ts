import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { file } from './files'

// Models are Draco-compressed; the decoder is served from this site, never a CDN.
const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`).preload()
const loader = new GLTFLoader().setDRACOLoader(draco)

const models = new Map<string, Promise<GLTF>>()
/** One of the scene's models. Hand it to React's `use`; one that is used twice is loaded once. */
export function model(path: string) {
  if (!models.has(path)) models.set(path, file(path).then((bytes) => loader.parseAsync(bytes, '')))
  return models.get(path)!
}
