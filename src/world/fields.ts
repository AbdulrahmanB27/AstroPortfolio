/**
 * The numbers the scene's made-up textures hold: the star's two (starNoise.ts) and the planets' grain
 * (planetMaterial.ts). They take a good part of a second to work out, so the site has them worked out beside the
 * page (fields.worker.ts). Nothing here may need three.js, or that worker would have to load it.
 */
export const SIZE = 512
export const FLOW_SIZE = 512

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

/** The corona's soft noise, one number a texel. */
export function softNoise() {
  const soft = new Float32Array(SIZE * SIZE)
  clouds(113, soft)
  return soft
}

/** What bends the surface's lines: the stream function, where its flow carries a point (across, down), and a smooth field. */
export function flowFields() {
  const field = () => new Float32Array(FLOW_SIZE * FLOW_SIZE)
  const [stream, across, down, smooth] = [field(), field(), field(), field()]
  streamFunction(211, stream)
  smoothField(405, smooth)
  carried(stream, across, down)
  return [stream, across, down, smooth]
}

export const GRAIN_SIZE = 64
/** Noise that fills space and repeats, one byte a point. */
export function grainField() {
  const N = GRAIN_SIZE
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
  return data
}
