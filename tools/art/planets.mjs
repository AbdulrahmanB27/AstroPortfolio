// The surface maps of the project planets, made once and shipped as small pictures.
//   node tools/art/planets.mjs [--out public/media/planets] [--only terrain,craters] [--preview dir] [--scale 0.5]
//
// Eight grey maps, each stored as the six faces of a cube side by side (+X -X +Y -Y +Z -Z, in the order and
// orientation a graphics card reads a cube map). A cube has no poles to pinch and no edge to wrap, and one
// channel per picture keeps the channels from leaking into each other under lossy compression.
// Every face carries a margin of its own surroundings, so the compression of one face never bleeds into the
// next; the site cuts the margins off when it loads a map (src/world/planetMaterial.ts).
//
//   terrain  512  height of a world with continents and mountain chains; 0.5 is sea level
//   craters  512  height of a cratered plain; 0.5 is the plain
//   gap      512  distance to the nearest plate boundary; 0 is on a crack
//   plate    256  a tone for each plate
//   lines    512  distance to the nearest long fracture; 0 is on one (the widest few reach 0, the rest stop short)
//   gas     1024  a gas giant's bands, storms and eddies, as a place on its colour ramp
//   clouds   512  cloud cover
//   folds    512  folded strata for stone, wind, ice and magma
//
// The planets share these maps: each turns them its own way (its seed) and reads them by its own recipe
// (its type), so no two look alike and the whole set stays a small download.
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const out = opt('--out', join(root, 'public', 'media', 'planets'))
const only = opt('--only', '')
const preview = opt('--preview', '')
const SCALE = Number(opt('--scale', '1'))
export const MARGIN = 8
mkdirSync(out, { recursive: true })
if (preview) mkdirSync(preview, { recursive: true })

// ── numbers ────────────────────────────────────────────────────────────────
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// Perlin's improved noise, about -1..1
const PERM = new Uint8Array(512)
{
  const r = rng(20261210)
  const p = [...Array(256).keys()]
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[p[i], p[j]] = [p[j], p[i]]
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)
function grad(h, x, y, z) {
  const g = h & 15
  const u = g < 8 ? x : y
  const v = g < 4 ? y : g === 12 || g === 14 ? x : z
  return ((g & 1) === 0 ? u : -u) + ((g & 2) === 0 ? v : -v)
}
function noise(x, y, z) {
  const xf = Math.floor(x)
  const yf = Math.floor(y)
  const zf = Math.floor(z)
  const X = xf & 255
  const Y = yf & 255
  const Z = zf & 255
  x -= xf
  y -= yf
  z -= zf
  const u = fade(x)
  const v = fade(y)
  const w = fade(z)
  const A = PERM[X] + Y
  const AA = PERM[A] + Z
  const AB = PERM[A + 1] + Z
  const B = PERM[X + 1] + Y
  const BA = PERM[B] + Z
  const BB = PERM[B + 1] + Z
  const l = (a, b, t) => a + (b - a) * t
  return l(
    l(l(grad(PERM[AA], x, y, z), grad(PERM[BA], x - 1, y, z), u), l(grad(PERM[AB], x, y - 1, z), grad(PERM[BB], x - 1, y - 1, z), u), v),
    l(l(grad(PERM[AA + 1], x, y, z - 1), grad(PERM[BA + 1], x - 1, y, z - 1), u), l(grad(PERM[AB + 1], x, y - 1, z - 1), grad(PERM[BB + 1], x - 1, y - 1, z - 1), u), v),
    w,
  )
}
function fbm(x, y, z, octaves, gain = 0.5, lacunarity = 2.02) {
  let sum = 0
  let amp = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x, y, z)
    norm += amp
    x = x * lacunarity + 19.7
    y = y * lacunarity + 7.3
    z = z * lacunarity + 31.1
    amp *= gain
  }
  return sum / norm
}
/** Sharp crests: mountain chains and their spurs. 0..1 */
function ridged(x, y, z, octaves) {
  let sum = 0
  let amp = 0.5
  let weight = 1
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noise(x, y, z))
    n *= n * weight
    weight = clamp(n * 2.2)
    sum += n * amp
    x = x * 2.07 + 11.3
    y = y * 2.07 + 5.1
    z = z * 2.07 + 23.9
    amp *= 0.5
  }
  return sum
}
function hash3(x, y, z, k) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(k, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// ── the cube ───────────────────────────────────────────────────────────────
/** The direction a texel of a face stands for, as OpenGL reads cube maps (first row of the picture is t = 0). */
function faceDir(face, sc, tc) {
  let x, y, z
  if (face === 0) [x, y, z] = [1, -tc, -sc]
  else if (face === 1) [x, y, z] = [-1, -tc, sc]
  else if (face === 2) [x, y, z] = [sc, 1, tc]
  else if (face === 3) [x, y, z] = [sc, -1, -tc]
  else if (face === 4) [x, y, z] = [sc, -tc, 1]
  else [x, y, z] = [-sc, -tc, -1]
  const l = Math.hypot(x, y, z)
  return [x / l, y / l, z / l]
}

/** Fills a strip of six faces from a function of direction, and returns the raw values (not yet 0..255). */
function bake(faceSize, valueAt) {
  const n = Math.max(16, Math.round(faceSize * SCALE))
  const tile = n + 2 * MARGIN
  const data = new Float32Array(6 * tile * tile)
  for (let face = 0; face < 6; face++) {
    for (let j = 0; j < tile; j++) {
      const tc = ((j - MARGIN + 0.5) / n) * 2 - 1
      for (let i = 0; i < tile; i++) {
        const sc = ((i - MARGIN + 0.5) / n) * 2 - 1
        const d = faceDir(face, sc, tc)
        data[j * 6 * tile + face * tile + i] = valueAt(d[0], d[1], d[2])
      }
    }
  }
  return { data, tile, n }
}
function percentile(data, q) {
  const step = Math.max(1, Math.floor(data.length / 200000))
  const sample = []
  for (let i = 0; i < data.length; i += step) sample.push(data[i])
  sample.sort((a, b) => a - b)
  return sample[Math.min(sample.length - 1, Math.floor(q * sample.length))]
}
async function write(name, baked, encode, quality) {
  const { data, tile } = baked
  const bytes = Buffer.alloc(data.length)
  for (let i = 0; i < data.length; i++) bytes[i] = Math.round(clamp(encode(data[i])) * 255)
  const file = join(out, `${name}.webp`)
  const info = await sharp(bytes, { raw: { width: 6 * tile, height: tile, channels: 1 } }).webp({ quality, effort: 6, smartSubsample: false }).toFile(file)
  console.log(`${name}.webp  ${info.width}x${info.height}  ${(info.size / 1024).toFixed(0)} KB`)
  return bytes
}
/** A flat map of the same field (longitude across, north up), for looking at only. */
async function flat(name, valueAt, encode) {
  if (!preview) return
  const w = 1024
  const h = 512
  const bytes = Buffer.alloc(w * h)
  for (let j = 0; j < h; j++) {
    const lat = (0.5 - (j + 0.5) / h) * Math.PI
    for (let i = 0; i < w; i++) {
      const lon = ((i + 0.5) / w) * 2 * Math.PI - Math.PI
      const c = Math.cos(lat)
      bytes[j * w + i] = Math.round(clamp(encode(valueAt(c * Math.cos(lon), Math.sin(lat), c * Math.sin(lon)))) * 255)
    }
  }
  await sharp(bytes, { raw: { width: w, height: h, channels: 1 } }).png().toFile(join(preview, `${name}.png`))
}
const wanted = (name) => !only || only.split(',').includes(name)

// ── terrain ────────────────────────────────────────────────────────────────
function terrainAt(x, y, z) {
  const wx = fbm(x * 1.6 + 3.1, y * 1.6 + 8.4, z * 1.6 + 1.7, 4) * 0.2
  const wy = fbm(x * 1.6 + 12.9, y * 1.6 + 2.2, z * 1.6 + 6.5, 4) * 0.2
  const wz = fbm(x * 1.6 + 7.7, y * 1.6 + 15.1, z * 1.6 + 9.3, 4) * 0.2
  const continent = fbm(x * 1.25 + wx, y * 1.25 + wy, z * 1.25 + wz, 10, 0.54)
  // mountain chains stand on the land and along its edges, not in mid-ocean
  const chains = ridged(x * 3.1 + wx * 1.5 + 4.0, y * 3.1 + wy * 1.5, z * 3.1 + wz * 1.5, 7)
  const onLand = smooth(-0.06, 0.12, continent)
  const where = smooth(-0.2, 0.3, fbm(x * 1.1 + 21.0, y * 1.1 + 3.0, z * 1.1 + 14.0, 3))
  return continent + (chains - 0.4) * (0.04 + 0.4 * onLand * where)
}

// ── craters ────────────────────────────────────────────────────────────────
function makeCraters() {
  const r = rng(77)
  const list = []
  const COUNT = 3600
  for (let i = 0; i < COUNT; i++) {
    const zc = r() * 2 - 1
    const a = r() * Math.PI * 2
    const s = Math.sqrt(1 - zc * zc)
    const radius = Math.min(0.3, 0.0115 / Math.sqrt(1 - r() * 0.9985))
    const age = r()
    // small craters are bowls a fifth as deep as they are wide; large ones are far shallower, with a flat floor
    const depth = ((0.42 * radius) / (1 + radius / 0.032)) * mix(1, 0.34, age * age)
    list.push({
      x: s * Math.cos(a),
      y: zc,
      z: s * Math.sin(a),
      radius,
      age,
      depth,
      rim: depth * mix(0.34, 0.1, age),
      inner: mix(0.2, 0.34, age),
      floor: radius > 0.06 ? mix(0.5, 0.75, r()) : 1,
      peak: radius > 0.085 && age < 0.7 ? depth * 0.35 : 0,
      wobble: r() * 100,
    })
  }
  // the oldest are stamped first: a later impact wipes out what it lands on
  list.sort((p, q) => q.age + q.radius - (p.age + p.radius))
  return list
}
function craterField() {
  const list = makeCraters()
  const G = 40
  const cells = Array.from({ length: 6 * G * G }, () => [])
  const cellRadius = 1.3 / G
  for (let face = 0; face < 6; face++) {
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const d = faceDir(face, ((i + 0.5) / G) * 2 - 1, ((j + 0.5) / G) * 2 - 1)
        const bucket = cells[(face * G + j) * G + i]
        list.forEach((c, n) => {
          const reach = c.radius * 2.6 + cellRadius
          if (d[0] * c.x + d[1] * c.y + d[2] * c.z > Math.cos(Math.min(Math.PI, reach))) bucket.push(n)
        })
      }
    }
  }
  const cellOf = (x, y, z) => {
    const ax = Math.abs(x)
    const ay = Math.abs(y)
    const az = Math.abs(z)
    let face, sc, tc
    if (ax >= ay && ax >= az) [face, sc, tc] = x > 0 ? [0, -z / ax, -y / ax] : [1, z / ax, -y / ax]
    else if (ay >= az) [face, sc, tc] = y > 0 ? [2, x / ay, z / ay] : [3, x / ay, -z / ay]
    else [face, sc, tc] = z > 0 ? [4, x / az, -y / az] : [5, -x / az, -y / az]
    const i = Math.min(G - 1, Math.floor(((sc + 1) / 2) * G))
    const j = Math.min(G - 1, Math.floor(((tc + 1) / 2) * G))
    return cells[(face * G + j) * G + i]
  }
  return (x, y, z) => {
    let h = 0
    for (const n of cellOf(x, y, z)) {
      const c = list[n]
      const cos = x * c.x + y * c.y + z * c.z
      const dist = Math.acos(clamp(cos, -1, 1)) / c.radius
      if (dist > 2.6) continue
      // no crater is a perfect circle
      const t = dist * (1 + 0.07 * noise(x * 9 + c.wobble, y * 9, z * 9) + 0.03 * noise(x * 31, y * 31 + c.wobble, z * 31))
      let shape
      if (t < 1) {
        const bowl = Math.max((t * t - 1) * c.depth, -c.depth * c.floor)
        const wall = c.rim * Math.exp(-(((t - 1) / c.inner) ** 2))
        const peak = c.peak * Math.exp(-((t / 0.17) ** 2))
        shape = bowl + wall + peak
      } else {
        shape = c.rim * Math.pow(t, -4.2)
      }
      h = h * (1 - smooth(1.12, 0.86, t)) + shape
    }
    return h
  }
}

// ── plates ─────────────────────────────────────────────────────────────────
const PLATE_FREQ = 2.15
const SITE_SPAN = 12
const SITES = new Float32Array(SITE_SPAN ** 3 * 4)
for (let k = 0; k < SITE_SPAN; k++) {
  for (let j = 0; j < SITE_SPAN; j++) {
    for (let i = 0; i < SITE_SPAN; i++) {
      const [cx, cy, cz] = [i - SITE_SPAN / 2, j - SITE_SPAN / 2, k - SITE_SPAN / 2]
      SITES.set([cx + hash3(cx, cy, cz, 1), cy + hash3(cx, cy, cz, 2), cz + hash3(cx, cy, cz, 3), hash3(cx, cy, cz, 4)], ((k * SITE_SPAN + j) * SITE_SPAN + i) * 4)
    }
  }
}
const siteAt = (cx, cy, cz) => (((cz + SITE_SPAN / 2) * SITE_SPAN + cy + SITE_SPAN / 2) * SITE_SPAN + cx + SITE_SPAN / 2) * 4
/** The plate a point is on: its distance to the plate's edge (in planet radii) and the plate's tone. */
function platesAt(x, y, z) {
  const wx = fbm(x * 1.7 + 5.0, y * 1.7, z * 1.7, 3) * 0.3
  const wy = fbm(x * 1.7, y * 1.7 + 9.0, z * 1.7, 3) * 0.3
  const wz = fbm(x * 1.7, y * 1.7, z * 1.7 + 13.0, 3) * 0.3
  const px = (x + wx) * PLATE_FREQ
  const py = (y + wy) * PLATE_FREQ
  const pz = (z + wz) * PLATE_FREQ
  const ix = Math.floor(px)
  const iy = Math.floor(py)
  const iz = Math.floor(pz)
  let best = 9
  let home = 0
  for (let k = -1; k <= 1; k++) {
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const n = siteAt(ix + i, iy + j, iz + k)
        const d = Math.hypot(SITES[n] - px, SITES[n + 1] - py, SITES[n + 2] - pz)
        if (d < best) {
          best = d
          home = n
        }
      }
    }
  }
  // the edge is the nearest of the planes halfway to each neighbouring centre
  const [ax, ay, az] = [SITES[home], SITES[home + 1], SITES[home + 2]]
  const [hx, hy, hz] = [Math.floor(ax), Math.floor(ay), Math.floor(az)]
  let border = 9
  for (let k = -2; k <= 2; k++) {
    for (let j = -2; j <= 2; j++) {
      for (let i = -2; i <= 2; i++) {
        const n = siteAt(hx + i, hy + j, hz + k)
        if (n === home) continue
        const nx = SITES[n] - ax
        const ny = SITES[n + 1] - ay
        const nz = SITES[n + 2] - az
        const d = (((ax + SITES[n]) / 2 - px) * nx + ((ay + SITES[n + 1]) / 2 - py) * ny + ((az + SITES[n + 2]) / 2 - pz) * nz) / Math.hypot(nx, ny, nz)
        if (d < border) border = d
      }
    }
  }
  return [border / PLATE_FREQ, SITES[home + 3]]
}

// ── long fractures ─────────────────────────────────────────────────────────
const LINE_RANGE = 0.1
const FRACTURES = (() => {
  const r = rng(909)
  return Array.from({ length: 34 }, (_, i) => {
    const y = r() * 2 - 1
    const a = r() * Math.PI * 2
    const q = Math.sqrt(1 - y * y)
    const axis = [q * Math.cos(a), y, q * Math.sin(a)]
    // two directions square to the axis, to measure the way round it
    const other = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    let u = [axis[1] * other[2] - axis[2] * other[1], axis[2] * other[0] - axis[0] * other[2], axis[0] * other[1] - axis[1] * other[0]]
    const ul = Math.hypot(...u)
    u = u.map((c) => c / ul)
    const v = [axis[1] * u[2] - axis[2] * u[1], axis[2] * u[0] - axis[0] * u[2], axis[0] * u[1] - axis[1] * u[0]]
    return {
      axis,
      u,
      v,
      // near a right angle from the axis: almost a great circle, so the line runs nearly straight
      cone: Math.PI / 2 + (r() - 0.5) * 0.9,
      start: r() * Math.PI * 2,
      span: 0.7 + r() * r() * 4.6,
      // the first few are wide; the others stop short of zero, so they show only as thin lines
      rank: i < 6 ? 0 : 0.003 + 0.009 * r(),
    }
  })
})()
function linesAt(x, y, z) {
  // the lines wander a little
  const wx = x + 0.035 * fbm(x * 3.3 + 2.0, y * 3.3, z * 3.3, 3) + 0.006 * noise(x * 19, y * 19, z * 19)
  const wy = y + 0.035 * fbm(x * 3.3, y * 3.3 + 7.0, z * 3.3, 3) + 0.006 * noise(x * 19 + 5, y * 19, z * 19)
  const wz = z + 0.035 * fbm(x * 3.3, y * 3.3, z * 3.3 + 11.0, 3) + 0.006 * noise(x * 19, y * 19 + 5, z * 19)
  const l = Math.hypot(wx, wy, wz)
  ;[x, y, z] = [wx / l, wy / l, wz / l]
  let best = 9
  for (const f of FRACTURES) {
    let dist = Math.abs(Math.acos(clamp(x * f.axis[0] + y * f.axis[1] + z * f.axis[2], -1, 1)) - f.cone)
    if (dist > LINE_RANGE) continue
    let round = Math.atan2(x * f.v[0] + y * f.v[1] + z * f.v[2], x * f.u[0] + y * f.u[1] + z * f.u[2]) - f.start
    round -= Math.floor(round / (Math.PI * 2)) * Math.PI * 2
    // past either end, the distance is to the end
    if (round > f.span) dist = Math.hypot(dist, Math.min(round - f.span, Math.PI * 2 - round) * Math.sin(f.cone))
    best = Math.min(best, dist + f.rank)
  }
  return best
}

// Fold a layered material in several passes. Working on the sphere keeps the veins continuous over
// the cube edges. The broad valleys survive even at the scale of the orbit chart.
function foldsAt(x, y, z) {
  let a = x * 2.2 + 4.7
  let b = y * 2.2 + 9.3
  let c = z * 2.2 + 1.1
  for (const scale of [0.84, 0.42, 0.19, 0.075]) {
    const f = 0.65 / scale
    const s = noise(a * f, b * f, c * f)
    const t = noise(c * f + 13, a * f, b * f + 7)
    a += scale * t
    b += scale * s
    c += scale * (t - s) * 0.65
  }
  const seam = fbm(a * 1.9, b * 1.9, c * 1.9, 6, 0.56)
  return 0.5 + 0.78 * seam + 0.2 * (ridged(a * 2.7, b * 2.7, c * 2.7, 5) - 0.5)
}

// ── gas giant ──────────────────────────────────────────────────────────────
function bandProfile(lat) {
  // broad zones and belts of uneven width, the belts split by thin bright lanes
  const broad = Math.tanh(2.6 * Math.sin(lat * 8.6 + 1.1 * Math.sin(lat * 3.7 + 0.8) + 0.4))
  const lanes = Math.sin(lat * 27 + 2.0 * Math.sin(lat * 6.1)) * 0.5 + Math.sin(lat * 61 + 1.3) * 0.26 + Math.sin(lat * 113 + 0.4) * 0.12
  return 0.5 + 0.25 * broad + 0.22 * lanes
}
const STORMS = (() => {
  const named = [
    // longitude, latitude (radians), size, how far it winds the bands round itself, tone of its heart
    { lon: 0.6, lat: -0.36, size: 0.18, wind: 5.8, tone: 0.06, stretch: 1.62 },
    { lon: 3.5, lat: 0.3, size: 0.1, wind: 2.6, tone: 0.95, stretch: 1.5 },
    { lon: 2.2, lat: -0.12, size: 0.075, wind: 2.2, tone: 0.1, stretch: 2.2 },
    { lon: 4.9, lat: -0.62, size: 0.085, wind: 2.4, tone: 0.9, stretch: 1.3 },
    { lon: 5.6, lat: 0.52, size: 0.06, wind: 2.0, tone: 0.92, stretch: 1.4 },
    { lon: 1.5, lat: 0.6, size: 0.055, wind: 2.0, tone: 0.9, stretch: 1.4 },
    ...Array.from({ length: 7 }, (_, i) => ({ lon: 0.5 + i * 0.86, lat: 0.775 + 0.012 * Math.sin(i * 2.1), size: 0.034, wind: 1.8, tone: 0.93, stretch: 1.25 })),
  ]
  // where a zone meets a belt the flow shears, and rolls up into a street of eddies with no heart of their own
  const r = rng(4242)
  const eddies = []
  for (let lat = -1.05; lat < 1.05; lat += 0.004) {
    if (bandProfile(lat) - 0.5 > 0 === bandProfile(lat + 0.004) - 0.5 > 0) continue
    const count = 5 + Math.floor(r() * 5)
    const first = r() * Math.PI * 2
    for (let i = 0; i < count; i++) {
      eddies.push({ lon: first + (i + 0.6 * r()) * ((Math.PI * 2) / count), lat: lat + (r() - 0.5) * 0.03, size: 0.022 + 0.03 * r(), wind: 1.3 + 1.6 * r(), tone: null, stretch: 1.3 + r() })
    }
  }
  return [...named, ...eddies].map((s) => ({ ...s, x: Math.cos(s.lat) * Math.cos(s.lon), y: Math.sin(s.lat), z: Math.cos(s.lat) * Math.sin(s.lon) }))
})()

function gasAt(x, y, z) {
  let heart = 0
  let heartTone = 0
  // each storm winds the flow round itself
  for (const s of STORMS) {
    const cos = x * s.x + y * s.y + z * s.z
    if (cos < Math.cos(Math.min(3, s.size * 3.2 * s.stretch))) continue
    // east and north at the storm, to measure a flattened oval
    const el = Math.hypot(s.x, s.z)
    const ex = -s.z / el
    const ez = s.x / el
    const nx = -s.y * ez
    const ny = el
    const nz = s.y * ex
    const u = (x * ex + z * ez) / s.stretch
    const v = x * nx + y * ny + z * nz
    const dist = Math.hypot(u, v) / s.size
    if (dist > 3.2) continue
    const turn = s.wind * Math.exp(-dist * dist * 0.9) * (s.lat < 0 ? 1 : -1)
    const c = Math.cos(turn)
    const sn = Math.sin(turn)
    const u2 = (u * c - v * sn) * s.stretch
    const v2 = u * sn + v * c
    const w = Math.sqrt(Math.max(0, 1 - u2 * u2 - v2 * v2))
    x = s.x * w + ex * u2 + nx * v2
    y = s.y * w + ny * v2
    z = s.z * w + ez * u2 + nz * v2
    const core = s.tone === null ? 0 : Math.exp(-dist * dist * 2.2)
    if (core > heart) {
      heart = core
      heartTone = s.tone + 0.23 * Math.sin(dist * 16 + Math.atan2(v, u) * 2 + turn * 2) * smooth(0, 0.3, dist)
    }
  }
  const lat = Math.asin(clamp(y, -1, 1))
  // turbulence is carried along the bands: long east to west, short north to south
  const t1 = fbm(x * 2.1, y * 8.5, z * 2.1, 5)
  const t2 = fbm(x * 5.3 + 7.0, y * 21.0, z * 5.3, 4)
  // the edges of the bands shear into waves and curls
  const edge = Math.abs(bandProfile(lat + 0.012) - bandProfile(lat - 0.012)) / 0.024
  const curl = fbm(x * 6.5 + 3.0 * t1, y * 13.0, z * 6.5 + 3.0 * t1, 4)
  const shifted = lat + 0.067 * t1 + 0.023 * t2 + clamp(edge * 0.02, 0, 0.105) * curl
  let v = bandProfile(shifted)
  v += 0.08 * fbm(x * 1.6, y * 70.0, z * 1.6, 4) + 0.05 * t2 + 0.06 * curl * clamp(edge * 0.2) + 0.04 * fbm(x * 14.0 + 2.0 * t1, y * 40.0, z * 14.0 + 2.0 * t1, 3)
  // towards the poles the bands break up into a dark mottle of small storms
  const polar = smooth(0.95, 1.25, Math.abs(lat) + 0.06 * t1)
  const mottle = 0.32 + 0.3 * fbm(x * 7.0, y * 7.0, z * 7.0, 5) + 0.12 * fbm(x * 19.0, y * 19.0, z * 19.0, 3)
  v = mix(v, mottle, polar)
  return mix(v, heartTone, clamp(heart * 1.25))
}

// ── clouds ─────────────────────────────────────────────────────────────────
const LOWS = Array.from({ length: 11 }, (_, i) => {
  const r = rng(300 + i)
  const south = i % 2 === 0
  const lat = (south ? -1 : 1) * (0.62 + 0.3 * r())
  const lon = r() * Math.PI * 2
  return { x: Math.cos(lat) * Math.cos(lon), y: Math.sin(lat), z: Math.cos(lat) * Math.sin(lon), size: 0.13 + 0.08 * r(), wind: (south ? 1 : -1) * (7.0 + r()), lat }
})
function cloudsAt(x, y, z) {
  let eye = 0
  for (const s of LOWS) {
    const cos = x * s.x + y * s.y + z * s.z
    if (cos < Math.cos(s.size * 3)) continue
    const dist = Math.acos(clamp(cos, -1, 1)) / s.size
    // turn the point round the low: the cloud bands wind into a spiral
    const turn = s.wind * Math.exp(-dist * 1.1) * smooth(3, 1.6, dist)
    const c = Math.cos(turn)
    const sn = Math.sin(turn)
    const dot = cos
    const cx = s.y * z - s.z * y
    const cy = s.z * x - s.x * z
    const cz = s.x * y - s.y * x
    ;[x, y, z] = [x * c + cx * sn + s.x * dot * (1 - c), y * c + cy * sn + s.y * dot * (1 - c), z * c + cz * sn + s.z * dot * (1 - c)]
    eye = Math.max(eye, Math.exp(-dist * dist * 1.4))
  }
  const lat = Math.asin(clamp(y, -1, 1))
  const wx = fbm(x * 2.0 + 4.0, y * 2.0, z * 2.0, 4) * 0.5
  const wz = fbm(x * 2.0, y * 2.0 + 6.0, z * 2.0 + 2.0, 4) * 0.5
  // weather lies in belts: a wet band at the equator, dry either side of it, wet again towards the poles
  const belt = 0.1 * Math.cos(lat * 6.2) - 0.07 * Math.cos(lat * 2.0) + 0.04
  const cover = fbm(x * 2.6 + wx, y * 4.4, z * 2.6 + wz, 7, 0.56) + belt + 0.16 * eye
  const wisps = 1 - Math.abs(fbm(x * 6.0 + wx * 2.0, y * 9.0, z * 6.0 + wz * 2.0, 4))
  return cover + 0.29 * (wisps - 0.75) + 0.08 * fbm(x * 23, y * 46, z * 23, 4)
}

// ── make them ──────────────────────────────────────────────────────────────
// The heights are lit by their slope, which shows every flaw of the compression: they are kept at a high quality.
const QUALITY = { terrain: Number(opt('--q', '92')), craters: Number(opt('--q', '92')), gap: 86, plate: 78, lines: 84, gas: 82, clouds: 70, folds: 82 }
const report = {}
if (wanted('folds')) {
  const encode = (v) => v
  await write('folds', bake(512, foldsAt), encode, QUALITY.folds)
  await flat('folds', foldsAt, encode)
}
if (wanted('terrain')) {
  const baked = bake(512, terrainAt)
  const sea = percentile(baked.data, 0.57)
  const top = percentile(baked.data, 0.9985)
  const bottom = percentile(baked.data, 0.0015)
  const unit = Math.max(top - sea, sea - bottom) / 0.47
  const encode = (v) => 0.5 + (v - sea) / unit
  await write('terrain', baked, encode, QUALITY.terrain)
  await flat('terrain', terrainAt, encode)
  report.terrain = { seaLevel: 0.5 }
}
if (wanted('craters')) {
  const at = craterField()
  const baked = bake(512, at)
  const top = percentile(baked.data, 0.9995)
  const bottom = percentile(baked.data, 0.0005)
  const unit = Math.max(top, -bottom) / 0.47
  const encode = (v) => 0.5 + v / unit
  await write('craters', baked, encode, QUALITY.craters)
  await flat('craters', at, encode)
  report.craters = { radiiPerUnit: +unit.toFixed(5) }
}
if (wanted('gap') || wanted('plate')) {
  const GAP_RANGE = 0.3
  if (wanted('gap')) {
    const at = (x, y, z) => platesAt(x, y, z)[0]
    await write('gap', bake(512, at), (v) => v / GAP_RANGE, QUALITY.gap)
    await flat('gap', at, (v) => v / GAP_RANGE)
  }
  if (wanted('plate')) {
    const at = (x, y, z) => platesAt(x, y, z)[1]
    await write('plate', bake(256, at), (v) => v, QUALITY.plate)
    await flat('plate', at, (v) => v)
  }
  report.gap = { radiiAtWhite: GAP_RANGE }
}
if (wanted('gas')) {
  await write('gas', bake(1024, gasAt), (v) => v, QUALITY.gas)
  await flat('gas', gasAt, (v) => v)
}
if (wanted('lines')) {
  await write('lines', bake(512, linesAt), (v) => v / LINE_RANGE, QUALITY.lines)
  await flat('lines', linesAt, (v) => v / LINE_RANGE)
  report.lines = { radiansAtWhite: LINE_RANGE }
}
if (wanted('clouds')) {
  const baked = bake(512, cloudsAt)
  const mid = percentile(baked.data, 0.56)
  const spread = percentile(baked.data, 0.98) - mid
  const encode = (v) => 0.5 + ((v - mid) / spread) * 0.42
  await write('clouds', baked, encode, QUALITY.clouds)
  await flat('clouds', cloudsAt, encode)
}
console.log(JSON.stringify(report))
