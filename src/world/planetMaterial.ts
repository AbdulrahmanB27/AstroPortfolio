import * as THREE from 'three'
import type { PlanetSpec, PlanetType } from '../content/schema'
import { STAR_POS, SYS_Y } from './constants'
import { assetUrl } from '../content/load'
import { SNOISE } from './glsl'

/** Default palettes: base, secondary, accent, plus atmosphere rim. Muted but distinct. */
export const PLANET_LOOKS: Record<PlanetType, { palette: [string, string, string]; rim: string; rimPower: number }> = {
  rock: { palette: ['#6b6965', '#8f8b84', '#454449'], rim: '#6a7484', rimPower: 0.22 },
  gas: { palette: ['#b98a4e', '#e3c79a', '#7a4a26'], rim: '#ffcf9a', rimPower: 0.5 },
  ice: { palette: ['#b3c3cc', '#e8eef1', '#6d8da2'], rim: '#a9d4ff', rimPower: 0.62 },
  desert: { palette: ['#a4573a', '#cf8a5c', '#5a3628'], rim: '#ffb28a', rimPower: 0.36 },
  ocean: { palette: ['#1d6672', '#5d7648', '#b3a078'], rim: '#7fd0e8', rimPower: 0.72 },
  ember: { palette: ['#332d2a', '#6b5c50', '#ff6a1e'], rim: '#ff8a4a', rimPower: 0.26 },
  moon: { palette: ['#96948e', '#c2bfb6', '#6b6966'], rim: '#8c94a0', rimPower: 0.12 },
}
const TYPE_INDEX: Record<PlanetType, number> = { rock: 0, gas: 1, ice: 2, desert: 3, ocean: 4, ember: 5, moon: 6 }

export function resolvePalette(spec: PlanetSpec): [THREE.Color, THREE.Color, THREE.Color] {
  const look = PLANET_LOOKS[spec.type]
  const custom = [0, 1, 2].map((i) => /^#[0-9a-fA-F]{6}$/.test(spec.palette[i] ?? ''))
  const r = Math.abs(Math.sin(spec.seed * 12.9898) * 43758.5453) % 1
  const r2 = Math.abs(Math.sin(spec.seed * 78.233) * 12543.123) % 1
  return [0, 1, 2].map((i) => {
    const c = new THREE.Color(custom[i] ? spec.palette[i] : look.palette[i])
    // default palettes drift a little in hue and value with the seed; explicit colours are left alone
    if (!custom[i]) c.offsetHSL((r - 0.5) * 0.09, (r2 - 0.5) * 0.12, (r2 - 0.5) * 0.08)
    return c
  }) as [THREE.Color, THREE.Color, THREE.Color]
}

const VERT = /* glsl */ `
uniform vec3 uStar; uniform vec3 uFill;
varying vec3 vObj; varying vec3 vWorld; varying vec3 vN; varying vec3 vLo; varying vec3 vFo;
void main(){
  vObj = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  // directions to the star and to the fill light in the planet's own frame, for the relief shading
  vLo = normalize((uStar - w.xyz) * mat3(modelMatrix));
  vFo = uFill * mat3(modelMatrix);         // left unnormalised: the ring shares this stage and has no fill
  gl_Position = projectionMatrix * viewMatrix * w;
}`

/**
 * The surfaces are read from eight shared maps (tools/art/planets.mjs), each the six faces of a cube: no poles
 * to pinch and no edge to wrap. A planet turns the maps its own way (its seed) and reads them by its type's
 * recipe, so two planets of one type do not look alike. The maps hold heights, distances and tones, never
 * colours: the colours stay the planet's own three, as the content studio sets them.
 */
const MAPS = ['terrain', 'craters', 'gap', 'plate', 'lines', 'gas', 'clouds', 'folds'] as const
type MapName = (typeof MAPS)[number]
/** The margin each face is stored with, so one face's compression cannot bleed into the next (see the tool). */
const MAP_MARGIN = 8
const uniformName = (name: MapName) => `t${name[0].toUpperCase()}${name.slice(1)}`

function singleChannel<T extends THREE.Texture>(texture: T) {
  texture.format = THREE.RedFormat
  texture.type = THREE.UnsignedByteType
  texture.colorSpace = THREE.NoColorSpace
  texture.needsUpdate = true
  return texture
}

/**
 * One texel on every face: what a map is until it arrives, and what it stays if it never does. A little under
 * mid-grey, which reads as open sea, unbroken ice and whole crust: a plain planet of its own colours.
 */
function plainMap() {
  const faces = Array.from({ length: 6 }, () => {
    const face = document.createElement('canvas')
    face.width = face.height = 1
    const pen = face.getContext('2d')
    if (pen) {
      pen.fillStyle = '#787878'
      pen.fillRect(0, 0, 1, 1)
    }
    return face
  })
  return singleChannel(new THREE.CubeTexture(faces))
}

/** Small screens and machines short of memory get the maps at half size: a quarter of the memory. */
function wantsHalfSize() {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  return Math.min(window.screen.width, window.screen.height) < 700 || (memory !== undefined && memory <= 4)
}

function cubeFromStrip(strip: HTMLImageElement, half: boolean) {
  const tile = strip.naturalWidth / 6
  const face = tile - 2 * MAP_MARGIN
  const size = half ? face / 2 : face
  const faces = Array.from({ length: 6 }, (_, i) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    canvas.getContext('2d')?.drawImage(strip, i * tile + MAP_MARGIN, MAP_MARGIN, face, face, 0, 0, size, size)
    return canvas
  })
  const cube = singleChannel(new THREE.CubeTexture(faces))
  cube.generateMipmaps = true
  cube.minFilter = THREE.LinearMipmapLinearFilter
  cube.magFilter = THREE.LinearFilter
  cube.anisotropy = 4
  return cube
}

/**
 * Fine grain that fills space and repeats, so it can be laid over a sphere at any scale with no seam. It is
 * what keeps a surface crisp when the camera is closer than the maps resolve. Made here: nothing to fetch.
 */
function grainTexture() {
  const N = 64
  const data = new Uint8Array(N * N * N)
  let state = 0x9e3779b9
  const random = () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
  const layers = [8, 16, 32].map((cells) => ({ cells, values: Float32Array.from({ length: cells ** 3 }, random) }))
  const weights = [0.5, 0.3, 0.2]
  const ease = (t: number) => t * t * (3 - 2 * t)
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let sum = 0
        layers.forEach(({ cells, values }, n) => {
          const at = (i: number, j: number, k: number) => values[((k % cells) * cells + (j % cells)) * cells + (i % cells)]
          const [fx, fy, fz] = [(x * cells) / N, (y * cells) / N, (z * cells) / N]
          const [i, j, k] = [Math.floor(fx), Math.floor(fy), Math.floor(fz)]
          const [u, v, w] = [ease(fx - i), ease(fy - j), ease(fz - k)]
          const near = (at(i, j, k) * (1 - u) + at(i + 1, j, k) * u) * (1 - v) + (at(i, j + 1, k) * (1 - u) + at(i + 1, j + 1, k) * u) * v
          const far = (at(i, j, k + 1) * (1 - u) + at(i + 1, j, k + 1) * u) * (1 - v) + (at(i, j + 1, k + 1) * (1 - u) + at(i + 1, j + 1, k + 1) * u) * v
          sum += weights[n] * (near * (1 - w) + far * w)
        })
        data[(z * N + y) * N + x] = Math.round(sum * 255)
      }
    }
  }
  const grain = new THREE.Data3DTexture(data, N, N, N)
  grain.wrapS = grain.wrapT = grain.wrapR = THREE.RepeatWrapping
  grain.minFilter = THREE.LinearMipmapLinearFilter
  grain.magFilter = THREE.LinearFilter
  grain.generateMipmaps = true
  grain.unpackAlignment = 1
  return singleChannel(grain)
}

type MapUniform = THREE.IUniform<THREE.Texture>
type MapUniforms = Record<string, MapUniform>
let shared: MapUniforms | null = null
/**
 * The maps, shared by every planet and fetched once, the first time a planet is made (so never by a visitor
 * who stays in the simple view). Each uniform starts as a plain grey map and is swapped when its picture has
 * loaded; a picture that fails to load leaves its planets plainly coloured.
 */
function surfaceMaps(): MapUniforms {
  if (shared) return shared
  const plain = plainMap()
  const maps: MapUniforms = { tGrain: { value: grainTexture() } }
  const half = wantsHalfSize()
  /**
   * The faces are four bytes a texel and wanted only for the upload, so a map lets go of them once it is on the
   * graphics card and keeps the plain faces in their place. If the graphics context is lost and restored, three
   * uploads those (which is how this hears of it) and the map is made again from its picture. The one it
   * replaces is a texel a face and is left to the collector: three cannot dispose of a texture across a restore
   * without deleting from the context that is gone.
   */
  const show = (uniform: MapUniform, strip: HTMLImageElement) => {
    const cube = cubeFromStrip(strip, half)
    cube.onUpdate = () => {
      if (cube.image === plain.image) show(uniform, strip)
      else cube.image = plain.image
    }
    uniform.value = cube
  }
  for (const name of MAPS) {
    const uniform: MapUniform = { value: plain }
    maps[uniformName(name)] = uniform
    const strip = new Image()
    strip.decoding = 'async'
    strip.onload = () => show(uniform, strip)
    strip.src = assetUrl(`media/planets/${name}.webp`)
  }
  shared = maps
  return maps
}

/** How this planet turns the shared maps. Worlds with caps, belts or bands keep their axis: they turn about it only. */
function mapTurn(spec: PlanetSpec) {
  const roll = (k: number) => Math.abs(Math.sin(spec.seed * k) * 43758.5453) % 1
  const keepsAxis = spec.type === 'gas' || spec.type === 'ocean' || spec.type === 'desert'
  const full = Math.PI * 2
  const turn = new THREE.Matrix4().makeRotationFromEuler(keepsAxis ? new THREE.Euler(0, roll(12.9898) * full, 0) : new THREE.Euler(roll(12.9898) * full, roll(78.233) * full, roll(39.425) * full))
  if (roll(4.123) > 0.5) turn.scale(new THREE.Vector3(1, -1, 1)) // north and south change places
  return new THREE.Matrix3().setFromMatrix4(turn)
}

// The same gaps cut through the visible rings and the shadow they cast on their planet.
const RING_MASK = /* glsl */ `
float ringDust(float r) {
  float t = (r - 1.35) / 0.9;
  float edge = smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.86, 1.0, t));
  float gap = smoothstep(0.018, 0.05, abs(t - 0.65)) * smoothstep(0.003, 0.014, abs(t - 0.83));
  return edge * gap * (0.38 + 0.62 * smoothstep(0.19, 0.23, t));
}`

const FRAG = /* glsl */ `
#ifdef HAS_RING
${RING_MASK}
#endif
const int uType = PTYPE;   // compile-time: dead branches are dropped, each type compiles to a small program
uniform vec3 uA; uniform vec3 uB; uniform vec3 uC; uniform vec3 uRim;
uniform float uTime; uniform vec3 uStar; uniform vec3 uFill; uniform float uDim; uniform float uBump; uniform mat3 uTurn;
uniform sampler3D tGrain;
uniform samplerCube tFolds;
#if PTYPE == 1
uniform samplerCube tGas;
#else
uniform samplerCube tTerrain;
#endif
#if PTYPE == 0 || PTYPE == 3 || PTYPE == 5 || PTYPE == 6
uniform samplerCube tCraters;
#endif
#if PTYPE == 2 || PTYPE == 5
uniform samplerCube tGap; uniform samplerCube tPlate;
uniform samplerCube tLines;
#endif
#if PTYPE == 2
uniform float uHaze;
#endif
#if PTYPE == 4 || PTYPE == 2
uniform samplerCube tClouds;
#endif
varying vec3 vObj; varying vec3 vWorld; varying vec3 vN; varying vec3 vLo; varying vec3 vFo;

vec3 spin(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z); }
/** A point of the surface as the maps see it: the planet's slow rotation, then its own turn of the maps. */
vec3 onMaps(vec3 d){ return uTurn * spin(d, uTime * 0.012); }
float grain(vec3 m){ return texture(tGrain, m * 3.1).r - 0.5; }
float fineGrain(vec3 m){ return texture(tGrain, m.zxy * 11.3 + 0.37).r - 0.5; }
float folds(vec3 m){ return texture(tFolds, m).r - 0.5; }

// Height of the ground at a point of the maps, in planet radii, and the readings it was made from (for the
// colour). A second, unrelated reading of a map is the same map with its axes changed round.
#if PTYPE == 0 || PTYPE == 6
float relief(vec3 m, out vec4 s){
  float k = texture(tCraters, m).r - 0.5;
  float t = texture(tTerrain, m.yzx).r - 0.5;
  float g = grain(m);
#if PTYPE == 6
  float mare = 1.0 - smoothstep(-0.14, 0.03, t + 0.22 * folds(m));
  s = vec4(k, t, g, mare);
  return k * 0.042 * (1.0 - 0.7 * mare) + t * 0.03 * (1.0 - mare) + g * 0.004 * (1.0 - 0.6 * mare);
#else
  // rugged ground with fewer craters than a moon
  float ore = folds(m);
  s = vec4(k, t, g, ore);
  return k * 0.017 + t * 0.078 + g * 0.007 + abs(ore) * 0.017;
#endif
}
#elif PTYPE == 3
float relief(vec3 m, out vec4 s){
  float t = texture(tTerrain, m).r - 0.5;
  float k = texture(tCraters, m.zxy).r - 0.5;
  float g = grain(m);
  // Sand pools below the highlands, blowing over most of the old impact marks.
  float sand = folds(m.zxy);
  float high = smoothstep(-0.14, 0.09, t + 0.16 * sand);
  s = vec4(t, sand, k, g);
  return t * 0.058 + high * 0.008 + k * 0.006 * high + abs(sand) * 0.019 + g * 0.002;
}
#elif PTYPE == 2
float relief(vec3 m, out vec4 s){
  float t = texture(tTerrain, m).r - 0.5;
  float gap = texture(tGap, m.zxy).r;
  float far = texture(tLines, m.yzx).r;
  float g = grain(m);
  float crack = 1.0 - smoothstep(0.008, 0.055, gap);
  float line = 1.0 - smoothstep(0.06, 0.14, far);
  // the ice is pushed up into a low ridge either side of a crack or a line
  float shoulder = (1.0 - smoothstep(0.03, 0.15, gap)) * (1.0 - crack);
  float frost = t + folds(m) * 0.62 + g * 0.1;
  s = vec4(frost, crack, line, gap);
  return t * 0.032 + frost * 0.011 + (shoulder * 0.004 - crack * 0.009 - line * 0.004) * (1.0 - 0.94 * uHaze);
}
#elif PTYPE == 4
float relief(vec3 m, out vec4 s){
  float g = grain(m);
  float c = texture(tTerrain, m).r + g * 0.022 + 0.04 * folds(m);
  s = vec4(c, g, 0.0, 0.0);
  return max(c - 0.5, 0.0) * 0.1;
}
#elif PTYPE == 5
float relief(vec3 m, out vec4 s){
  float gap = texture(tGap, m).r;
  float tone = texture(tPlate, m).r;
  float t = texture(tTerrain, m.yzx).r - 0.5;
  float g = grain(m);
  float basalt = folds(m.zxy);
  s = vec4(gap, tone, t, basalt);
  return (tone - 0.5) * 0.01 + t * 0.056 + (texture(tCraters, m.zxy).r - 0.5) * 0.014 + g * 0.006 + abs(basalt) * 0.02 + smoothstep(0.0, 0.08, gap) * 0.012;
}
#endif

void main(){
  vec3 d0 = normalize(vObj);
  vec3 m = onMaps(d0);
  vec3 alb = uA; float h = 0.0; vec3 emi = vec3(0.0); float gloss = 0.0; float cloud = 0.0;
  vec4 s = vec4(0.0);
  float fg = fineGrain(m);

#if PTYPE == 1                           // gas giant: the map is a place on the ramp from belt to zone
  // finer than the map resolves: streaks drawn out along the bands
  float streaks = texture(tGrain, vec3(m.x * 2.0, m.y * 38.0, m.z * 2.0)).r + 0.5 * texture(tGrain, vec3(m.z * 4.1, m.y * 97.0, m.x * 4.1)).r - 0.75;
  // and wisps that fray the edge of every band
  float wisp = texture(tGrain, vec3(m.x * 5.0, m.y * 21.0, m.z * 5.0) + 0.3).r - 0.5;
  // Separate speeds for the deep bands and the thin clouds above them.
  float silk = folds(spin(m, uTime * 0.0025));
  vec3 flow = normalize(m + vec3(0.0, wisp * 0.012 + silk * 0.051, 0.0));
  float v = texture(tGas, flow).r + streaks * 0.16 + silk * 0.22 + fg * 0.045;
  alb = mix(uC, uA, smoothstep(0.07, 0.48, v));
  alb = mix(alb, uB, smoothstep(0.48, 0.94, v));
  alb *= 1.0 + silk * 0.3 + 0.12 * streaks;
#elif PTYPE == 4                         // ocean world
  h = relief(m, s);
  float c = s.x;
  float aa = max(fwidth(c), 0.0012);
  float land = smoothstep(0.5 - aa, 0.5 + aa, c);
  float elev = clamp((c - 0.5) / 0.4, 0.0, 1.0);
  float depth = clamp((0.5 - c) / 0.4, 0.0, 1.0);
  vec3 sea = mix(uA * 1.3 + vec3(0.0, 0.39, 0.22), uA * 0.44, smoothstep(0.0, 0.24, depth));
  sea *= 1.0 + 0.72 * folds(m.yzx);
  float wet = texture(tTerrain, m.yzx).r;
  vec3 ground = mix(uB, uC, smoothstep(0.42, 0.6, wet + elev * 0.3));
  ground = mix(ground, uC * 0.72, smoothstep(0.3, 0.65, elev) * 0.65);
  ground = mix(ground, vec3(0.9, 0.92, 0.95), smoothstep(0.66, 0.84, elev + s.y * 0.25));
  ground = mix(uC * 1.3, ground, smoothstep(0.0, 0.04, elev));
  ground *= 0.84 + 0.38 * s.y + 0.17 * fg;
  alb = mix(sea, ground, land);
  float cap = smoothstep(0.8, 0.9, abs(d0.y) + (c - 0.5) * 0.25);
  alb = mix(alb, vec3(0.9, 0.93, 0.95), cap);
  gloss = (1.0 - land) * (1.0 - cap) * 0.9;
  // the weather drifts over the ground; its edges are broken up finer than its map resolves
  vec3 sky = uTurn * spin(d0, uTime * 0.019 + 2.0);
  float billow = (texture(tGrain, sky * 2.3 + 0.11).r - 0.5) * 0.22 + fg * 0.14 + folds(sky) * 0.33;
  cloud = smoothstep(0.52, 0.85, texture(tClouds, sky).r + billow);
#elif PTYPE == 2                         // ice: plates, the cracks between them, and long lines across them
  h = relief(m, s);
  float tone = texture(tPlate, m.zxy).r - 0.5;
  // Translucent shelves over dark ice. Deep channels remain visible under the thin edges.
  float sheet = s.x + tone * 0.28 + fg * 0.09;
  float snow = smoothstep(-0.03, 0.32, sheet);
  alb = mix(uC, uA, smoothstep(-0.32, 0.04, sheet));
  alb = mix(alb, uB, snow);
  float edge = (1.0 - smoothstep(0.03, 0.17, s.w)) * (1.0 - uHaze);
  alb = mix(alb, uB, edge * 0.38);
  alb = mix(alb, uC, clamp(s.y * 0.95 + s.z * 0.64, 0.0, 1.0) * (1.0 - 0.96 * uHaze));
  alb *= 0.9 + 0.2 * fg;
  gloss = mix(0.65, 0.04, snow);
  vec3 sky = spin(m, uTime * 0.003);
  float mist = folds(sky.xzy);
  cloud = smoothstep(0.48, 0.94, texture(tClouds, sky.yzx).r + 0.24 * mist) * (0.38 + 0.42 * uHaze);
  alb = mix(alb, uB, cloud);
  // Dense atmospheres veil the fault lines and carry a pair of rippling polar lights.
  float latitude = abs(d0.y) + 0.28 * mist + 0.1 * grain(sky);
  float curtain = (1.0 - smoothstep(0.0, 0.17, abs(latitude - 0.56))) * uHaze;
  vec3 aurora = mix(uB, vec3(0.10, 1.0, 0.82), smoothstep(0.45, 0.59, latitude));
  emi = uA * (0.035 + 0.13 * s.y * (1.0 - uHaze)) * (1.0 - snow);
  emi += aurora * curtain * (0.18 + 0.6 * curtain) * (0.9 + 1.2 * mist);
#elif PTYPE == 3                         // desert: uplands, dark provinces, old craters, dunes in the lowlands
  h = relief(m, s);
  float province = texture(tTerrain, m.yzx).r;
  float basin = 1.0 - smoothstep(-0.19, 0.09, s.x + s.y * 0.19);
  float strata = s.x * 0.82 + s.y * 0.24;
  alb = mix(uC, uA, smoothstep(0.67, 0.95, 1.32 - province - s.y * 0.24));
  alb = mix(alb, uB, smoothstep(-0.005, 0.33, strata) * 0.86 + basin * 0.14);
  float dunes = sin(112.0 * m.y + 16.0 * province + 5.0 * s.y);
  alb *= 0.96 + 0.17 * s.w + 0.08 * fg + basin * (0.11 * dunes + 0.47 * s.y);
  alb *= 1.0 + clamp(s.z * 1.5, -0.14, 0.11) + (1.0 - basin) * 0.075 * sin(strata * 78.0);
  float cap = smoothstep(0.86, 0.93, abs(d0.y) + s.x * 0.14);
  alb = mix(alb, vec3(0.86, 0.84, 0.8), cap * 0.85);
#elif PTYPE == 5                         // ember: crust plates, a few molten seams
  h = relief(m, s);
  float gap = s.x; float tone = s.y;
  float molten = smoothstep(0.32, 0.64, texture(tGrain, m * 0.37 + 0.2).r + 0.28 * s.w);
  float wide = min(fwidth(gap) * 0.78, 0.13);
  float faults = min(gap, texture(tLines, m.zxy).r * 0.78 + 0.025);
  float lava = faults + 0.14 * s.w + 0.045 * fg;
  float fissure = (1.0 - smoothstep(0.003, 0.048 + wide, lava)) * molten;
  float halo = (1.0 - smoothstep(0.0, 0.3, lava)) * molten;
  alb = mix(uA, uB, smoothstep(-0.08, 0.48, s.z + tone * 0.25 + s.w * 0.35));
  alb *= 0.82 + 0.75 * s.w + 0.26 * fg;
  float pulse = 0.9 + 0.1 * sin(uTime * 0.38 + s.w * 6.0 + tone);
  emi = uC * (fissure * 1.95 + halo * halo * 0.52) * pulse;
  emi += vec3(1.8, 0.84, 0.12) * pow(fissure, 3.0);
#else                                    // rock and moon: craters over rough ground
  h = relief(m, s);
#if PTYPE == 6
  alb = mix(uA, uB, smoothstep(-0.12, 0.27, s.y + s.z * 0.2 + 0.48 * folds(m))) * 0.88;
  alb = mix(alb, uC * 0.85, s.w * 0.85);
  alb *= 1.0 + clamp(s.x * 2.4, -0.2, 0.22) * (1.0 - 0.5 * s.w);
  alb *= 1.0 + 0.12 * s.z + 0.08 * fg;
#else
  float ore = s.y + s.w * 0.56 + s.z * 0.08;
  alb = mix(uC, uA, smoothstep(-0.19, 0.03, ore));
  alb = mix(alb, uB, smoothstep(0.025, 0.32, ore));
  float vein = 1.0 - smoothstep(0.0, 0.065 + fwidth(s.w), abs(s.w - 0.085));
  alb = mix(alb, uB, vein * 0.16);
  alb *= 1.0 + clamp(s.x * 2.2, -0.24, 0.2);       // crater floors lie in their own shade, rims catch the dust
  alb *= 1.0 + 0.22 * s.z + 0.14 * fg;
#endif
#endif

  vec3 G = normalize(vN);
  vec3 L = normalize(uStar - vWorld);
  vec3 V = normalize(cameraPosition - vWorld);
  float geo = dot(G, L);
  float mu = clamp(dot(G, V), 0.0, 1.0);                   // a hair above 1 would make the pow() below undefined
  bool gas = uType == 1;
  // the fill: a dim cool light from above the orbital plane, the only light the unlit side gets
  float geoFill = dot(G, uFill);
  // both lights again, as the relief turns the surface to or from them
  float ndl = geo;
  float ndf = geoFill;
  vec3 lt = vLo - d0 * dot(vLo, d0);                       // the way to the star, along the ground
#if PTYPE != 1
  // Relief. Diffuse shading only needs the slope along the light, so one more reading of the height (a step
  // along the surface towards the light) replaces a full normal. The step goes towards whichever light shows
  // at this point: the star on the day side, the fill on the night side.
  // It is read every time, not only where it will be used: a texture read inside a branch has no defined
  // level of detail.
  float foot = max(length(dFdx(vWorld)), length(dFdy(vWorld))) / max(uBump, 1.0);
  float k = 1.0 - smoothstep(0.05, 0.12, foot);
  vec3 fo = vFo / max(length(vFo), 1e-6);
  vec3 ft = fo - d0 * dot(fo, d0);
  vec3 wt = mix(ft, lt, smoothstep(-0.34, -0.14, geo));
  float sw = length(wt);
  vec3 wd = wt / max(sw, 1e-4);
  float e = clamp(foot, 0.005, 0.036);
  vec4 unused;
  float h1 = relief(onMaps(normalize(d0 + wd * e)), unused);
  // (fades out where the light stands straight overhead and the step has no direction)
  float slope = 0.6 * k * smoothstep(0.02, 0.12, sw) * (h1 - h) / e;
  float unit = 1.0 / sqrt(1.0 + slope * slope);
  ndl = (geo - slope * dot(lt, wd)) * unit;
  ndf = (geoFill - slope * dot(ft, wd)) * unit;
#endif
  // Rounded daylight falloff keeps detail on the sunlit face, including bright snow and clouds.
  float day = smoothstep(-0.14, 0.16, geo) * pow(clamp((ndl + 0.11) / 1.11, 0.0, 1.0), gas ? 0.54 : 0.72);
  day *= clamp(1.0 + 0.8 * (ndl - geo), 0.45, 1.15);
  #ifdef HAS_RING
    vec3 ray = normalize(vLo);
    float hit = -d0.y * sign(ray.y) / max(abs(ray.y), 0.0001);
    day *= 1.0 - 0.62 * ringDust(length(d0 + ray * hit)) * step(0.0, hit);
  #endif
  vec3 sun = vec3(1.56, 1.36, 1.18);
  vec3 col = alb * day * sun;
  if (gas) col *= mix(0.5, 1.0, pow(mu, 0.45));           // limb darkening: reads as depth of atmosphere
#if PTYPE == 4
  // the weather throws its shadow on the ground, a little way down-light; thick cloud is brighter than thin
  col *= 1.0 - 0.43 * (1.0 - cloud) * smoothstep(0.52, 0.85, texture(tClouds, uTurn * spin(normalize(d0 + lt * 0.02), uTime * 0.019 + 2.0)).r + billow);
  col = mix(col, vec3(0.96, 0.98, 1.0) * sqrt(max(geo, 0.0)) * sun * (0.35 + 0.52 * cloud), cloud * 0.9);
#endif
  col += vec3(1.0, 0.9, 0.75) * pow(max(dot(G, L + V) / max(length(L + V), 1e-4), 0.0), 64.0) * gloss * day * 1.3;
  // Unlit side: the fill wraps right round, so no body vanishes into the sky and none goes flat. It is shaped
  // by the same relief (as strongly as the star's light is, above) and falls on the cloud deck too, so the
  // far side is the same planet in the dark.
  // Dark ground would still vanish under so little light, so the fill sees a lifted version of the colour.
  float wrap = 0.5 + 0.5 * clamp(geoFill + 2.0 * (ndf - geoFill), -1.0, 1.0);
  vec3 dim = max(mix(alb, vec3(0.9, 0.93, 0.95), cloud * 0.8), 0.0);
  dim = mix(dim, sqrt(dim), 0.38);
  float fill = (0.056 + 0.28 * wrap * wrap) * mix(1.0, 0.25, smoothstep(-0.1, 0.35, geo));
  col += dim * vec3(0.79, 0.9, 1.0) * fill * (0.72 + 0.42 * mu);
  col += emi;
  float fres = pow(1.0 - mu, gas ? 4.5 : 3.0);
  col += uRim * fres * (0.25 + 1.2 * smoothstep(-0.3, 0.4, geo));
  gl_FragColor = vec4(col * uDim, 1.0);
}`

export function makePlanetMaterial(spec: PlanetSpec) {
  const [a, b, c] = resolvePalette(spec)
  const look = PLANET_LOOKS[spec.type]
  return new THREE.ShaderMaterial({
    defines: { PTYPE: TYPE_INDEX[spec.type], HAS_RING: spec.ring && spec.type !== 'moon' },
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      ...surfaceMaps(),
      uA: { value: a },
      uB: { value: b },
      uC: { value: c },
      uRim: { value: new THREE.Color(look.rim).multiplyScalar(look.rimPower) },
      uTurn: { value: mapTurn(spec) },
      uHaze: { value: THREE.MathUtils.smoothstep(Math.abs(Math.sin(spec.seed * 3) * 43758.5453) % 1, 0.2, 0.8) },
      uTime: { value: 0 },
      uStar: { value: STAR_POS.clone() },
      uFill: { value: SYS_Y.clone() },
      uDim: { value: 1 },
      uBump: { value: 1 },
    },
  })
}

const RING_FRAG = /* glsl */ `
${SNOISE}
${RING_MASK}
uniform vec3 uB; uniform vec3 uC; uniform vec3 uStar; uniform vec3 uCenter; uniform float uRadius; uniform float uDim; uniform float uSeed;
varying vec3 vObj; varying vec3 vWorld; varying vec3 vN;
void main(){
  float r = length(vObj.xy);              // 1.35 .. 2.25 planet radii
  // Uneven density, from broad bands down to the thin outer arcs.
  float broad = 0.5 + 0.5 * snoise(vec3(r * 4.2 + uSeed, 0.0, 0.0));
  float fine = 0.5 + 0.5 * snoise(vec3(r * 21.0, 3.0, uSeed));
  float threads = cos(196.0 * r + fine * 7.0) * (1.0 - smoothstep(0.004, 0.02, fwidth(r)));
  float bands = 0.27 + 0.45 * broad + 0.22 * fine + 0.09 * threads;
  float alpha = ringDust(r) * (0.55 + 0.3 * broad + 0.15 * fine + 0.09 * threads);
  vec3 L = normalize(uStar - vWorld);
  vec3 rel = vWorld - uCenter;
  float along = dot(rel, L);
  float perp = length(rel - along * L);
  float shadow = along < 0.0 ? mix(0.09, 1.0, smoothstep(0.95, 1.04, perp / uRadius)) : 1.0;
  float lit = 0.35 + 0.65 * abs(dot(normalize(vN), L));
  vec3 col = mix(uC, uB, bands) * lit * shadow * 1.5;
  gl_FragColor = vec4(col * uDim, alpha * 0.82);
}`

export function makeRingMaterial(spec: PlanetSpec) {
  const [, b, c] = resolvePalette(spec)
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: RING_FRAG,
    uniforms: {
      uB: { value: b },
      uC: { value: c },
      uStar: { value: STAR_POS.clone() },
      uCenter: { value: new THREE.Vector3() },
      uRadius: { value: 1 },
      uDim: { value: 1 },
      uSeed: { value: spec.seed * 0.37 },
    },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
}
