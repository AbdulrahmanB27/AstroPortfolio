import * as THREE from 'three'

/**
 * Two small tiling textures that the star reads instead of evaluating noise per pixel (texture lookups compile
 * instantly and cost a fraction of analytic noise over a disc that fills the sky).
 *   starNoise  soft cloudy noise, for the corona's streamers
 *   starFlow   what bends the lines drawn on the star's surface: a stream function, where its flow carries
 *              each point, and one more smooth field. The lines are contours of a field that these push
 *              around, so they need more steps than eight bits give: with 256 levels a contour wobbles from
 *              texel to texel.
 */
const SIZE = 512
const FLOW_SIZE = 512

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Tiling value noise, a few octaves. */
function clouds(seed: number, out: Float32Array) {
  const r = rng(seed)
  let amp = 0.5
  let total = 0
  out.fill(0)
  for (let period = 4; period <= 64; period *= 2) {
    const g = new Float32Array(period * period)
    for (let i = 0; i < g.length; i++) g[i] = r()
    for (let y = 0; y < SIZE; y++) {
      const v = (y / SIZE) * period
      const y0 = Math.floor(v)
      const fy = v - y0
      const sy = fy * fy * (3 - 2 * fy)
      for (let x = 0; x < SIZE; x++) {
        const u = (x / SIZE) * period
        const x0 = Math.floor(u)
        const fx = u - x0
        const sx = fx * fx * (3 - 2 * fx)
        const a = g[(y0 % period) * period + (x0 % period)]
        const b = g[(y0 % period) * period + ((x0 + 1) % period)]
        const c = g[((y0 + 1) % period) * period + (x0 % period)]
        const d = g[((y0 + 1) % period) * period + ((x0 + 1) % period)]
        out[y * SIZE + x] += (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy) * amp
      }
    }
    total += amp
    amp *= 0.5
  }
  for (let i = 0; i < out.length; i++) out[i] /= total
}

let cached: THREE.DataTexture | null = null

export function starNoise(): THREE.DataTexture {
  if (cached) return cached
  const soft = new Float32Array(SIZE * SIZE)
  clouds(113, soft)
  const data = new Uint8Array(SIZE * SIZE * 4)
  for (let i = 0; i < SIZE * SIZE; i++) {
    const value = Math.round(soft[i] * 255)
    data[i * 4] = value
    data[i * 4 + 1] = value
    data[i * 4 + 2] = value
    data[i * 4 + 3] = 255
  }
  const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  cached = tex
  return tex
}

/** A tiling field with nothing fine in it: a few octaves of value noise, eased so its contours have no corners. */
function smoothField(seed: number, out: Float32Array) {
  const r = rng(seed)
  const octaves: [number, number][] = [[2, 0.5], [4, 0.3], [8, 0.15], [16, 0.05]]
  out.fill(0)
  for (const [period, amp] of octaves) {
    const g = new Float32Array(period * period)
    for (let i = 0; i < g.length; i++) g[i] = r()
    for (let y = 0; y < FLOW_SIZE; y++) {
      const v = (y / FLOW_SIZE) * period
      const y0 = Math.floor(v)
      const fy = v - y0
      const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
      for (let x = 0; x < FLOW_SIZE; x++) {
        const u = (x / FLOW_SIZE) * period
        const x0 = Math.floor(u)
        const fx = u - x0
        const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
        const a = g[(y0 % period) * period + (x0 % period)]
        const b = g[(y0 % period) * period + ((x0 + 1) % period)]
        const c = g[((y0 + 1) % period) * period + (x0 % period)]
        const d = g[((y0 + 1) % period) * period + ((x0 + 1) % period)]
        out[y * FLOW_SIZE + x] += (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy) * amp
      }
    }
  }
}

/** Noise cells across the stream function's texture (StarBody.tsx reads it by this number). */
export const FLOW_CELLS = 8

/**
 * A tiling stream function: one octave of gradient noise, so it has hills and hollows of one size and nothing
 * finer. The star's surface is carried along its contours.
 */
function streamFunction(seed: number, out: Float32Array) {
  const r = rng(seed)
  const angle = new Float32Array(FLOW_CELLS * FLOW_CELLS)
  for (let i = 0; i < angle.length; i++) angle[i] = r() * Math.PI * 2
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const corner = (cx: number, cy: number, dx: number, dy: number) => {
    const a = angle[(cy % FLOW_CELLS) * FLOW_CELLS + (cx % FLOW_CELLS)]
    return Math.cos(a) * dx + Math.sin(a) * dy
  }
  for (let y = 0; y < FLOW_SIZE; y++) {
    const v = (y / FLOW_SIZE) * FLOW_CELLS
    const y0 = Math.floor(v)
    const fy = v - y0
    const sy = fade(fy)
    for (let x = 0; x < FLOW_SIZE; x++) {
      const u = (x / FLOW_SIZE) * FLOW_CELLS
      const x0 = Math.floor(u)
      const fx = u - x0
      const sx = fade(fx)
      const top = corner(x0, y0, fx, fy) * (1 - sx) + corner(x0 + 1, y0, fx - 1, fy) * sx
      const bottom = corner(x0, y0 + 1, fx, fy - 1) * (1 - sx) + corner(x0 + 1, y0 + 1, fx - 1, fy - 1) * sx
      out[y * FLOW_SIZE + x] = top * (1 - sy) + bottom * sy
    }
  }
}

/** How long the stream function's flow carries a point: the cells it would cross on a slope of one. */
const CARRY = 0.32
const CARRY_STEPS = 6

/**
 * Where the flow along the stream function's contours carries each point, followed here, once, in small
 * steps. The shader then moves the surface in one lookup, and the folds stay round however strong the swirl
 * is. (Stepping along the slope in the shader, in one or two long steps, folds the surface over on itself
 * where the swirl is strong, and the lines that cross such a fold come out as a flight of stairs.) The
 * result is written the way the shader reads a slope: it turns (across, down) into the movement
 * (down, -across), so 'across' holds minus the movement down and 'down' the movement across, in cells.
 */
function carried(stream: Float32Array, across: Float32Array, down: Float32Array) {
  const perCell = FLOW_SIZE / FLOW_CELLS / 2
  const texelsPerCell = FLOW_SIZE / FLOW_CELLS
  const mask = FLOW_SIZE - 1
  const slopeX = new Float32Array(FLOW_SIZE * FLOW_SIZE)
  const slopeY = new Float32Array(FLOW_SIZE * FLOW_SIZE)
  for (let y = 0; y < FLOW_SIZE; y++) {
    for (let x = 0; x < FLOW_SIZE; x++) {
      const i = y * FLOW_SIZE + x
      slopeX[i] = (stream[y * FLOW_SIZE + ((x + 1) & mask)] - stream[y * FLOW_SIZE + ((x - 1) & mask)]) * perCell
      slopeY[i] = (stream[((y + 1) & mask) * FLOW_SIZE + x] - stream[((y - 1) & mask) * FLOW_SIZE + x]) * perCell
    }
  }
  // the value of a field between texels
  const read = (field: Float32Array, x: number, y: number) => {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = x - x0
    const fy = y - y0
    const r0 = (y0 & mask) * FLOW_SIZE
    const r1 = ((y0 + 1) & mask) * FLOW_SIZE
    const c0 = x0 & mask
    const c1 = (x0 + 1) & mask
    const top = field[r0 + c0] + (field[r0 + c1] - field[r0 + c0]) * fx
    const bottom = field[r1 + c0] + (field[r1 + c1] - field[r1 + c0]) * fx
    return top + (bottom - top) * fy
  }
  const step = (CARRY / CARRY_STEPS) * texelsPerCell
  for (let y0 = 0; y0 < FLOW_SIZE; y0++) {
    for (let x0 = 0; x0 < FLOW_SIZE; x0++) {
      let x = x0
      let y = y0
      for (let k = 0; k < CARRY_STEPS; k++) {
        // each step goes by the flow half a step on, so the path follows the contour round
        const mx = x + 0.5 * step * read(slopeY, x, y)
        const my = y - 0.5 * step * read(slopeX, x, y)
        x += step * read(slopeY, mx, my)
        y -= step * read(slopeX, mx, my)
      }
      const i = y0 * FLOW_SIZE + x0
      across[i] = -(y - y0) / texelsPerCell
      down[i] = (x - x0) / texelsPerCell
    }
  }
}

let cachedFlow: THREE.DataTexture | null = null

/**
 * Red: the stream function. Green and blue: where its flow carries a point (see 'carried'). Alpha: a smooth
 * field.
 */
export function starFlow(): THREE.DataTexture {
  if (cachedFlow) return cachedFlow
  const stream = new Float32Array(FLOW_SIZE * FLOW_SIZE)
  const field = new Float32Array(FLOW_SIZE * FLOW_SIZE)
  streamFunction(211, stream)
  smoothField(405, field)
  const across = new Float32Array(FLOW_SIZE * FLOW_SIZE)
  const down = new Float32Array(FLOW_SIZE * FLOW_SIZE)
  carried(stream, across, down)
  const data = new Uint16Array(FLOW_SIZE * FLOW_SIZE * 4)
  const half = THREE.DataUtils.toHalfFloat
  for (let i = 0; i < FLOW_SIZE * FLOW_SIZE; i++) {
    data[i * 4] = half(stream[i])
    data[i * 4 + 1] = half(across[i])
    data[i * 4 + 2] = half(down[i])
    data[i * 4 + 3] = half(field[i])
  }
  // half floats, read between texels: every WebGL 2 device can do that. No smaller copies: the fields have
  // nothing in them that a distant star could alias.
  const tex = new THREE.DataTexture(data, FLOW_SIZE, FLOW_SIZE, THREE.RGBAFormat, THREE.HalfFloatType)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  cachedFlow = tex
  return tex
}
