import { EffectPass, type BloomEffect, type Effect, type EffectComposer, type Pass } from 'postprocessing'
import * as THREE from 'three'
import * as vsm from 'three/src/renderers/shaders/ShaderLib/vsm.glsl.js'
import { STAR_DIR } from './constants'
import { briefly, buildShaders, type Stage } from './prepare'

/**
 * The shaders the scene needs that belong to none of its objects: those that make the light from all round, the
 * shadows and the finish of the picture. three.js builds them where they are first used, with the page standing
 * still. These are built ahead instead, while the files are still on their way.
 */
const shape = new THREE.BufferGeometry()
shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3))
shape.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2))
const wearing = (material: THREE.Material) => new THREE.Mesh(shape, material)
/** Drawn with no light in the scene, as all of these are. */
const unlit = (stage: Stage): Stage => ({ ...stage, scene: new THREE.Scene() })

const SURROUNDINGS = 256
/** Parts of three's own generator that it does not offer, but that are there to be used (checked before use). */
type Inner = THREE.PMREMGenerator & { _setSize?: (size: number) => void; _allocateTargets?: () => THREE.WebGLRenderTarget; _ggxMaterial?: THREE.Material; _blurMaterial?: THREE.Material }

/** Tiny procedural environment: dark space, warm glow towards the star, soft bounce from below. */
function surroundings() {
  const env = new THREE.Scene()
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(50, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { uStar: { value: STAR_DIR.clone() } },
      vertexShader: /* glsl */ `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
uniform vec3 uStar; varying vec3 vD;
void main(){
  vec3 d = normalize(vD);
  float s = max(dot(d, uStar), 0.0);
  vec3 col = vec3(0.010, 0.012, 0.018);
  col += vec3(0.085, 0.066, 0.05) * smoothstep(0.15, -0.6, d.y);          // ground bounce
  col += vec3(0.05, 0.06, 0.085) * smoothstep(-0.1, 0.9, d.y) * 0.5;       // cool sky fill
  col += vec3(1.0, 0.56, 0.22) * pow(s, 5.0) * 0.9;                         // corona wash
  col += vec3(1.0, 0.86, 0.62) * smoothstep(0.955, 0.975, s) * 26.0;        // the disc
  gl_FragColor = vec4(col, 1.0);
}`,
    }),
  )
  env.add(dome)
  return env
}

/**
 * Light the scene from all round. The scene is told at once what kind of light to expect, so its own shaders can
 * be built for it meanwhile; the light itself follows when its maker's shaders are done.
 */
export async function lightAllRound(stage: Stage) {
  const { gl, scene } = stage
  const expected = new THREE.Texture()
  expected.mapping = THREE.CubeUVReflectionMapping
  ;(expected as THREE.Texture<unknown>).image = { width: 3 * SURROUNDINGS, height: 4 * SURROUNDINGS }
  scene.environment = expected
  scene.environmentIntensity = 0.5

  const maker: Inner = new THREE.PMREMGenerator(gl)
  const around = surroundings()
  maker._setSize?.(SURROUNDINGS)
  maker._allocateTargets?.().dispose()
  const shaders = [maker._ggxMaterial, maker._blurMaterial].filter((m) => !!m)
  await buildShaders(unlit(stage), [...shaders.map(wearing), around], briefly)
  scene.environment = maker.fromScene(around, 0.015).texture
  maker.dispose()
}

/** Kept: a shader is thrown away with the last material that uses it, and the shadow's own materials come later. */
const shadowMaterials = [THREE.FrontSide, THREE.DoubleSide].map((side): THREE.Material => new THREE.MeshDepthMaterial({ side }))

/** The shadow is drawn from the star's side, then softened across and down. */
export function buildShadows(stage: Stage) {
  const soften = { uniforms: { shadow_pass: { value: null }, resolution: { value: new THREE.Vector2() }, radius: { value: 4 } }, vertexShader: vsm.vertex, fragmentShader: vsm.fragment }
  shadowMaterials.push(new THREE.ShaderMaterial({ ...soften, defines: { VSM_SAMPLES: 8 } }), new THREE.ShaderMaterial({ ...soften, defines: { VSM_SAMPLES: 8, HORIZONTAL_PASS: 1 } }))
  return buildShaders(unlit(stage), shadowMaterials.map(wearing), briefly)
}

type Opened<T, K extends string> = T & { [key in K]: THREE.Material }
/** The passes that finish the picture: the glow, the tone curve, the smoothed edges. */
export async function buildFinish(stage: Stage, composer: () => EffectComposer | null) {
  const passes = () => (composer()?.passes ?? []).filter((p): p is EffectPass => p instanceof EffectPass)
  // the composer puts its passes together over a few renders of its own
  for (let settled = ''; !settled || settled !== passes().map((p) => p.fullscreenMaterial.uuid).join(); await new Promise((go) => setTimeout(go, 30))) settled = passes().map((p) => p.fullscreenMaterial.uuid).join()
  for (const pass of passes()) {
    const { effects } = pass as unknown as { effects: Effect[] }
    const glow = effects.find((e) => e.name === 'BloomEffect') as (BloomEffect & { luminancePass: Pass; mipmapBlurPass: Pass }) | undefined
    if (glow) {
      const blur = glow.mipmapBlurPass as unknown as Opened<Pass, 'downsamplingMaterial' | 'upsamplingMaterial'>
      await buildShaders(unlit(stage), [glow.luminancePass.fullscreenMaterial, blur.downsamplingMaterial, blur.upsamplingMaterial].map(wearing), briefly)
    }
    await buildShaders(unlit(stage), [wearing(pass.fullscreenMaterial)], briefly, pass.renderToScreen ? null : undefined)
  }
}
