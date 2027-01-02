import * as THREE from 'three'
import { app } from '../state/store'
import { page } from '../ui/firstScreen'

/**
 * Getting things ready to be drawn. The first time something is drawn the graphics card needs its shaders built
 * and its pictures handed over, and the page stands still until it has them. Here both are done ahead: shaders
 * are built beside the page and only waited for, and what has to happen on the page itself is cut into steps
 * with room for a frame between them.
 */
export interface Stage {
  gl: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.Camera
}
export type Pause = () => Promise<void>
/** Between steps while nothing is drawn yet. */
export const briefly: Pause = () => new Promise((go) => setTimeout(go))
/** Between steps while the visitor is watching: wait for the next frame, and work after it. Less so once the view stands still for this. */
export const afterFrame: Pause = () => (app().held ? briefly() : new Promise((go) => requestAnimationFrame(() => setTimeout(go))))
/** How long a step may hold the page, in milliseconds. */
const STEP = 5

/** Whether shaders can be built beside the page. Where they cannot (Firefox), the page stands still for each until it is done. */
export const buildsBeside = (gl: THREE.WebGLRenderer) => gl.extensions.has('KHR_parallel_shader_compile')

/** True while something is being got ready: frames drawn now say little about what the graphics card can do. */
export const preparing = { now: 0 }

type Drawn = THREE.Mesh | THREE.Points | THREE.Line
const isDrawn = (o: THREE.Object3D): o is Drawn => 'material' in o && 'geometry' in o
const materialsOf = (o: Drawn) => [o.material].flat() as THREE.Material[]

interface Program {
  isReady(): boolean
  getUniforms(): unknown
}
const wait = (ms: number) => new Promise((go) => setTimeout(go, ms))
const programsOf = (gl: THREE.WebGLRenderer, material: THREE.Material) =>
  [...((gl.properties.get(material) as { programs?: Map<string, Program> }).programs?.values() ?? [])]

/** The scene is drawn into the post-processing's buffer, and a shader is built for the kind of buffer it draws into. */
const frame = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType })

/**
 * Have the shaders of `things` built, as they will be drawn in `scene`. Resolves when drawing them no longer
 * waits for any. Hidden things count too. `target` is what they will be drawn into: null is the screen itself.
 * While the visitor is watching they are built one after another, for the view has to be drawn as well; and where
 * they hold the page, so that it can answer between two of them.
 */
export async function buildShaders({ gl, scene, camera }: Stage, things: THREE.Object3D[], pause: Pause, target: THREE.WebGLRenderTarget | null = frame) {
  const begun = new Set<string>()
  const pending = new Set<Program>()
  const done = new Set<Program>()
  const oneByOne = pause === afterFrame || !buildsBeside(gl)
  let since = performance.now()
  const step = async () => {
    if (performance.now() - since < STEP) return
    await pause()
    since = performance.now()
  }
  const finish = async () => {
    for (const program of pending) {
      while (!program.isReady()) {
        await wait(15)
        since = performance.now()
      }
      // the first look at a finished shader is a question to the graphics card: asked here, not while drawing
      program.getUniforms()
      page?.progress()
      done.add(program)
      await step()
    }
    pending.clear()
  }

  const drawn: Drawn[] = []
  for (const thing of things) thing.traverse((o) => void (isDrawn(o) && drawn.push(o)))
  for (const o of drawn) {
    const kind = [...materialsOf(o).map((m) => m.uuid), ...Object.keys(o.geometry.attributes), o.type].join()
    if (begun.has(kind)) continue
    begun.add(kind)
    // without its children, so that each is a step of its own
    const Twin = o.constructor as new (g: THREE.BufferGeometry, m: Drawn['material']) => Drawn
    const before = gl.getRenderTarget()
    gl.setRenderTarget(target)
    const materials = gl.compile(new Twin(o.geometry, o.material), camera, scene)
    gl.setRenderTarget(before)
    for (const m of materials) for (const program of programsOf(gl, m)) if (!done.has(program)) pending.add(program)
    if (oneByOne) await finish()
    await step()
  }
  await finish()
}

/** Hand over the pictures `things` are drawn with, one to a step. */
export async function handOverPictures({ gl }: Stage, things: THREE.Object3D[], pause: Pause) {
  const pictures = new Set<THREE.Texture>()
  const note = (value: unknown) => {
    const t = value as THREE.Texture | null
    if (t?.isTexture && t.image && !t.isRenderTargetTexture) pictures.add(t)
  }
  for (const thing of things) {
    thing.traverse((o) => {
      if (!isDrawn(o)) return
      for (const m of materialsOf(o)) {
        Object.values(m).forEach(note)
        Object.values((m as THREE.ShaderMaterial).uniforms ?? {}).forEach((u) => note(u.value))
      }
    })
  }
  for (const picture of pictures) {
    gl.initTexture(picture)
    await pause()
  }
}
