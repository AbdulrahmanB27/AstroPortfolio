// The simple view's header art, made once and shipped as small pictures (nothing is drawn at run time).
//   node tools/art/hero.mjs [--out public/media/site] [--only sun|ground] [--drawn tools/art/drawn]
// With --only sun, writes hero-sun*.webp as the earlier ink drawing (the site's star is now made by
// tools/art/herostar.mjs): the star as an ink drawing (deep orange, bundles of fine flowing lines with dotted
// ground between them, a limb blown out to cream towards the light, and a half-tone glow round it; the limb
// is whole all the way round). And hero-ground*.webp: the ridge with the astronaut seated on it. Both are
// drawings (tools/art/drawn/, drawn once to the owner's concept) laid together in the frame the header is
// built round. Without those two files the renders of tools/blender/render_hero_ground.py, if they are in
// tools/blender/_work, are finished to look drawn instead: that was the picture before there were drawings.
import sharp from 'sharp'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback)
const out = opt('--out', join(root, 'public', 'media', 'site'))
const only = opt('--only', '')
const drawnFrom = opt('--drawn', join(root, 'tools', 'art', 'drawn'))
mkdirSync(out, { recursive: true })

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const mix = (a, b, t) => a + (b - a) * t
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// ── a smooth field in space; the lines are its contours ────────────────────
const SEED = 11
function hash(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(SEED, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return (h ^ (h >>> 16)) >>> 0
}
const GRADIENTS = [1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1]
function corner(xi, yi, zi, dx, dy, dz) {
  const g = (hash(xi, yi, zi) % 12) * 3
  return GRADIENTS[g] * dx + GRADIENTS[g + 1] * dy + GRADIENTS[g + 2] * dz
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)
function noise(x, y, z) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const zi = Math.floor(z)
  const fx = x - xi
  const fy = y - yi
  const fz = z - zi
  const u = fade(fx)
  const v = fade(fy)
  const w = fade(fz)
  const near = mix(mix(corner(xi, yi, zi, fx, fy, fz), corner(xi + 1, yi, zi, fx - 1, fy, fz), u), mix(corner(xi, yi + 1, zi, fx, fy - 1, fz), corner(xi + 1, yi + 1, zi, fx - 1, fy - 1, fz), u), v)
  const far = mix(mix(corner(xi, yi, zi + 1, fx, fy, fz - 1), corner(xi + 1, yi, zi + 1, fx - 1, fy, fz - 1), u), mix(corner(xi, yi + 1, zi + 1, fx, fy - 1, fz - 1), corner(xi + 1, yi + 1, zi + 1, fx - 1, fy - 1, fz - 1), u), v)
  return mix(near, far, w)
}
function fbm(x, y, z, octaves) {
  let sum = 0
  let amp = 0.5
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x, y, z)
    x = x * 2.02 + 11.3
    y = y * 2.02 + 7.9
    z = z * 2.02 + 3.1
    amp *= 0.5
  }
  return sum
}
/**
 * A slope across the disc, carried along by three swirls, each finer than the last. The contours of a slope
 * are lines that run on across the whole disc. A swirl turns the surface about the hills of a smooth
 * potential, so it bends the lines into long folded bundles without squeezing them together or pulling them
 * apart, like marbled ink. (A field of hills alone gives rings round every hill: a contour map.)
 * Returns the field, and a second number that runs along its contours (it places the dots on a dotted line).
 */
const SWIRLS = [[1.8, 0.3, 3.3], [4, 0.14, 7.4], [8.5, 0.035, 1.9]] // each: how many to a radius, how far it carries the surface, a seed
function flow(x, y) {
  const h = 0.02
  for (const [count, far, seed] of SWIRLS) {
    const px = x * count + seed
    const py = y * count + seed * 1.7
    const pz = 0.4 * count + seed * 0.6
    const acrossY = (noise(px, py + h, pz) - noise(px, py - h, pz)) / (4 * h)
    const acrossX = (noise(px + h, py, pz) - noise(px - h, py, pz)) / (4 * h)
    x += far * acrossY
    y -= far * acrossX
  }
  return [x * 0.2 + y * 0.98 + 0.12 * fbm(x * 1.3 + 2.0, y * 1.3 + 5.0, 1.4, 2), x * 0.98 - y * 0.2]
}

// ── the star ───────────────────────────────────────────────────────────────
async function makeSun() {
  const SIZE = 2400
  const K = SIZE / 1600 // the lengths below are in pixels of a 1600 px picture
  const R = SIZE * 0.4 // the disc; the rest of the picture is room for its glow
  const EDGE = 1.122 // in radii: nothing is drawn beyond it (0.449 of the picture's width)
  const C = SIZE / 2
  const LINES = 260 // contour levels across the field's range
  const BUNDLE = 13 // levels from one bundle of lines to the next
  const LIGHT = [-0.8, -0.6] // the limb is brightest towards the upper left
  const unit = (a, b, c) => hash(a, b, c) / 4294967295
  const wave = (x, seed) => {
    const i = Math.floor(x)
    const f = x - i
    return mix(unit(i, seed, 77), unit(i + 1, seed, 77), f * f * (3 - 2 * f))
  }

  // the field on a grid of every second pixel, then read between the grid points. The pattern lies on a
  // ball: it is unwrapped from the centre, so it closes up towards the limb.
  const G = SIZE / 2 + 1
  const field = new Float32Array(G * G)
  const course = new Float32Array(G * G)
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const x = (i * 2 - C) / R
      const y = (j * 2 - C) / R
      const d = Math.min(1, Math.hypot(x, y)) * 0.96
      const wrap = d > 1e-4 ? Math.asin(d) / d : 1
      const [f, along] = flow(x * wrap, y * wrap)
      field[j * G + i] = f
      course[j * G + i] = along
    }
  }
  const read = (grid, x, y) => {
    const gx = Math.min(G - 1.001, Math.max(0, x / 2))
    const gy = Math.min(G - 1.001, Math.max(0, y / 2))
    const i = Math.floor(gx)
    const j = Math.floor(gy)
    const tx = gx - i
    const ty = gy - j
    const o = j * G + i
    return mix(mix(grid[o], grid[o + 1], tx), mix(grid[o + G], grid[o + G + 1], tx), ty)
  }
  let lo = Infinity
  let hi = -Infinity
  for (const v of field) {
    if (v < lo) lo = v
    if (v > hi) hi = v
  }

  // burnt brown, orange, a saturated yellow, and cream only at the very top
  const STOPS = [[0, 66, 30, 8], [0.25, 128, 56, 6], [0.5, 204, 98, 4], [0.64, 240, 126, 8], [0.78, 254, 162, 36], [0.9, 255, 204, 74], [1, 255, 243, 180]]
  const ramp = (t) => {
    t = clamp01(t)
    let i = 0
    while (i < STOPS.length - 2 && t > STOPS[i + 1][0]) i++
    const a = STOPS[i]
    const b = STOPS[i + 1]
    const f = (t - a[0]) / (b[0] - a[0])
    return [mix(a[1], b[1], f), mix(a[2], b[2], f), mix(a[3], b[3], f)]
  }
  // The lines come in bundles: of every BUNDLE levels a run is drawn (between 45% and 80% of them) and the
  // rest is left open, to be dotted. 1 inside a bundle, 0 in the open.
  const bundleAt = (t) => {
    const n = Math.floor(t / BUNDLE)
    const f = t / BUNDLE - n
    const from = 0.04 + 0.12 * unit(n, 1, 77)
    const to = from + mix(0.45, 0.8, unit(n, 2, 77))
    return smooth(from - 0.03, from + 0.03, f) * (1 - smooth(to - 0.03, to + 0.03, f))
  }
  const px = Buffer.alloc(SIZE * SIZE * 4)
  const PITCH = 6.5 * K // of the glow's half-tone
  const DOTS = 64 // dots to a radius along a dotted line
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const ux = (x + 0.5 - C) / R
      const uy = (y + 0.5 - C) / R
      const d = Math.hypot(ux, uy)
      if (d > EDGE) continue
      const facing = (ux * LIGHT[0] + uy * LIGHT[1]) / (d || 1)
      const lit = smooth(-0.55, 0.95, facing) // 1 on the bright limb .. 0 opposite it
      let r = 0
      let g = 0
      let b = 0
      let alpha = 0

      if (d < 1.004) {
        const t = ((read(field, x, y) - lo) / (hi - lo)) * LINES
        const fx = (read(field, x + 2, y) - read(field, x - 2, y)) / 4
        const fy = (read(field, x, y + 2) - read(field, x, y - 2)) / 4
        const steep = Math.hypot(fx, fy)
        const apart = (hi - lo) / LINES / Math.max(steep, 1e-7) / K // from one line to the next
        const level = Math.floor(t)
        const away = Math.abs(t - level - 0.5) * apart // from the nearest line

        // the body: burnt orange, darker away from the light, mottled, yellow towards the lit limb
        const side = 0.5 + 0.5 * (ux * LIGHT[0] + uy * LIGHT[1])
        const mottle = fbm(ux * 3.3 + 9.1, uy * 3.3 + 2.4, 1.7, 3)
        const tier = wave(Math.round(t) * 0.23, 5) // steady from one line to the next: tones step at the lines, as in marbling
        const toLight = smooth(0.55, 0.97, facing)
        let tone = 0.28 + 0.3 * smooth(0.62, 1.02, side) - 0.12 * (1 - smooth(0.3, 0.62, side)) + (0.26 - 0.12 * side) * mottle
        tone += 0.3 * Math.pow(d, 6) * lit
        tone += 0.05 * (tier - 0.5) * (0.4 + tone)
        tone += (0.18 * smooth(0.8, 0.95, d + 0.06 * (tier - 0.5) + 0.03 * mottle) + 0.14 * Math.pow(smooth(0.7, 1.0, d), 2)) * toLight
        tone = Math.min(tone, 0.83) // the body stops at yellow
        // only the lit limb is blown out to cream, in a narrow band whose inner edge steps along the lines
        const cream = smooth(0.953, 0.963, d + 0.04 * toLight + 0.04 * (tier - 0.5)) * smooth(0.62, 0.9, facing)

        // lines of constant field, a steady width whatever the slope; a line is drawn whole or not at all
        const drawn = bundleAt(level + 0.5) > 0.5
        const stray = !drawn && unit(level, 4, 3) > 0.9 // a line alone in the open
        const weight = unit(level, 17, 3)
        const shine = wave((level + 0.5) / BUNDLE / 2.2, 11) // some bundles are brighter than others
        // where the lines crowd, the fine ones go: every second stays, then every fourth, eighth, sixteenth
        const family = level % 16 === 0 ? 16 : level % 8 === 0 ? 8 : level % 4 === 0 ? 4 : level % 2 === 0 ? 2 : 1
        const keep = family === 16 ? 1 : smooth(4.2, 6.0, apart * family)
        const steady = 1 - smooth(70, 170, apart) // a line across a flat patch would be a blot
        const run = 0.7 + 0.3 * smooth(-0.2, 0.25, fbm(ux * 2.7 + 5.2, uy * 2.7 + 1.3, 0.3, 2)) // a line swells and fades along its length
        const half = 0.8 + 0.9 * weight * weight * weight
        let ink = 0
        if (drawn || stray) ink = (1 - smooth(half - 0.6, half + 0.6, away)) * keep * steady * run * (stray ? 0.7 : weight > 0.82 ? 1 : 0.8 + 0.2 * weight) * (0.72 + 0.28 * shine)
        // in the open, most levels are dotted: dots of uneven size, a little off their places, some missing
        let dot = 0
        if (!drawn && !stray && unit(level, 5, 3) > 0.15 && steep > 0) {
          const ax = ((read(course, x + 2, y) - read(course, x - 2, y)) / 4) * DOTS
          const ay = ((read(course, x, y + 2) - read(course, x, y - 2)) / 4) * DOTS
          // the place along the line is read at the nearest point of the line, so a dot stays round
          const off = (t - level - 0.5) * apart * K
          const s = read(course, x, y) * DOTS - (off * (ax * fx + ay * fy)) / steep + unit(level, 6, 3)
          const gap = steep / Math.max(Math.abs(ay * fx - ax * fy), 1e-9) / K // from one dot to the next
          const which = Math.floor(s)
          const along = Math.abs(s - which - 0.5 - 0.3 * (unit(level, which, 21) - 0.5)) * gap
          const size = 0.7 + 0.75 * unit(level, which, 22)
          const there = unit(level, which, 23) < 0.78 ? 1 : 0
          dot = (1 - smooth(size - 0.6, size + 0.6, Math.hypot(away, along))) * there * smooth(3.2, 5.5, gap) * keep * steady * (0.6 + 0.4 * run)
        }
        tone += Math.exp(-(away * away) / 9) * ink * (0.08 + 0.1 * shine) + 0.03 * bundleAt(t)
        let [cr, cg, cb] = ramp(tone)
        // on the body the lines are gold; across the blown-out limb they show as orange streaks
        const mark = Math.max(ink, dot)
        const gold = ramp(0.74 + 0.08 * weight + 0.14 * shine + 0.45 * Math.max(0, tone - 0.4))
        cr = mix(cr, mix(gold[0], 246, cream), mark)
        cg = mix(cg, mix(gold[1], 160, cream), mark)
        cb = mix(cb, mix(gold[2], 40, cream), mark)
        cr = mix(cr, 255, cream * (1 - mark))
        cg = mix(cg, 228, cream * (1 - mark))
        cb = mix(cb, 138, cream * (1 - mark))
        // the limb itself: a thin hot edge all the way round the lit side
        const edge = smooth(0.979, 0.992, d) * (0.3 + 0.7 * lit)
        cr = mix(cr, 255, edge)
        cg = mix(cg, 232, edge)
        cb = mix(cb, 146, edge)

        r = cr
        g = cg
        b = cb
        alpha = 1 - smooth(0.997, 1.004, d)
      }
      if (d > 0.99) {
        // beyond the limb, strongest on the lit side: a close glow, and a half-tone that carries it further out
        const beyond = Math.max(0, d - 1)
        const end = 1 - smooth(EDGE - 0.042, EDGE, d)
        const reach = (0.22 + 0.78 * lit) * end
        const soft = (0.85 * Math.exp(-beyond / 0.024) + 0.5 * Math.exp(-beyond / 0.08)) * reach
        const hx = (x + y) * 0.7071
        const hy = (x - y) * 0.7071
        const ci = Math.round(hx / PITCH)
        const cj = Math.round(hy / PITCH)
        const strength = Math.exp(-beyond / 0.05) * reach
        const dotR = PITCH * 0.6 * Math.sqrt(strength) * (0.8 + 0.4 * unit(ci, cj, 63))
        const dotX = (ci + (unit(ci, cj, 61) - 0.5) * 0.3) * PITCH
        const dotY = (cj + (unit(ci, cj, 62) - 0.5) * 0.3) * PITCH
        // a dot too small to print is left out
        const tone = (1 - smooth(dotR - 0.7 * K, dotR + 0.7 * K, Math.hypot(hx - dotX, hy - dotY))) * smooth(0.3 * K, K, dotR) * (0.45 + 0.55 * strength)
        const glow = clamp01(Math.max(soft, tone))
        const hot = Math.exp(-beyond / 0.02)
        const tint = [mix(216, 255, hot), mix(104, 170, hot), mix(14, 50, hot)]
        const keep = alpha
        r = mix(tint[0], r, keep)
        g = mix(tint[1], g, keep)
        b = mix(tint[2], b, keep)
        alpha = keep + (1 - keep) * glow
      }
      const o = (y * SIZE + x) * 4
      px[o] = Math.round(r)
      px[o + 1] = Math.round(g)
      px[o + 2] = Math.round(b)
      px[o + 3] = Math.round(clamp01(alpha) * 255)
    }
  }

  // a little dust lifted off the lit limb, thinning with distance
  let dust = ''
  let n = 0
  for (let i = 0; i < 5200 && n < 240; i++) {
    const a = unit(i, 1, 9) * Math.PI * 2
    const far = Math.pow(unit(i, 2, 9), 1.6) * 0.098 + 0.02
    const nx = Math.cos(a)
    const ny = Math.sin(a)
    const lit = smooth(0.15, 0.95, nx * LIGHT[0] + ny * LIGHT[1])
    if (unit(i, 3, 9) > lit) continue
    const size = Math.max(0.5, 0.6 + unit(i, 4, 9) * 1.5 * (1 - far * 4.5)) * K
    dust += `<circle cx="${(C + nx * (1 + far) * R).toFixed(1)}" cy="${(C + ny * (1 + far) * R).toFixed(1)}" r="${size.toFixed(2)}" fill-opacity="${(0.35 + 0.6 * unit(i, 5, 9)).toFixed(2)}"/>`
    n++
  }
  const dustSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><g fill="#ffb548">${dust}</g></svg>`)
  const full = await sharp(px, { raw: { width: SIZE, height: SIZE, channels: 4 } }).composite([{ input: dustSvg }]).png().toBuffer()

  // the 1800 px copy is for screens that show two device pixels to one
  for (const [width, name, quality] of [[1800, 'hero-sun-1800.webp', 46], [1200, 'hero-sun.webp', 62], [840, 'hero-sun-840.webp', 62], [560, 'hero-sun-560.webp', 62]]) {
    const file = await sharp(full).resize(width, width, { kernel: 'lanczos3' }).webp({ quality, alphaQuality: 80, effort: 6, smartSubsample: true }).toFile(join(out, name))
    console.log(`${name} ${file.width}px ${(file.size / 1024).toFixed(0)} KB`)
  }
  console.log(`disc radius ${(R / SIZE).toFixed(3)} of the picture's width, nothing drawn beyond ${((EDGE * R) / SIZE).toFixed(3)}`)
}

// ── the rock and the astronaut (renders, finished as a drawing and laid together) ──
async function makeGround() {
  const from = (name) => join(root, 'tools', 'blender', '_work', name)
  const renders = ['hero_ground_rock.png', 'hero_ground_figure.png', 'hero_ground_parts.png', 'hero_ground.json']
  if (!renders.every((name) => existsSync(from(name)))) {
    console.log('no ground render found: run tools/blender/render_hero_ground.py first')
    return
  }
  const W = 2200
  const H = 653
  const read = (name) => sharp(from(name)).resize(W, H, { fit: 'fill', kernel: 'lanczos3' }).ensureAlpha().raw().toBuffer()
  const rock = await read('hero_ground_rock.png') // the ridge, lit from the star behind it
  const figure = await read('hero_ground_figure.png') // the astronaut alone
  const parts = await read('hero_ground_parts.png') // the astronaut again, each part in a flat colour of its own
  const facts = JSON.parse(readFileSync(from('hero_ground.json'), 'utf8'))

  const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
  const blend = (a, b, t) => a + (b - a) * t
  const ease = (a, b, v) => {
    const t = clamp((v - a) / (b - a))
    return t * t * (3 - 2 * t)
  }
  const rand = (x, y, k) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 1274126177)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295
  }
  // grain a little larger than a pixel, so it survives being shown smaller
  const speck = (x, y, size, k) => {
    const gx = x / size
    const gy = y / size
    const i = Math.floor(gx)
    const j = Math.floor(gy)
    const tx = gx - i
    const ty = gy - j
    return blend(blend(rand(i, j, k), rand(i + 1, j, k), tx), blend(rand(i, j + 1, k), rand(i + 1, j + 1, k), tx), ty)
  }
  const ramp = (stops, t) => {
    const at = clamp(t) * (stops.length - 1)
    const i = Math.min(stops.length - 2, Math.floor(at))
    return [0, 1, 2].map((c) => blend(stops[i][c], stops[i + 1][c], at - i))
  }
  // flat tones with a soft step between them, as ink is laid down: it is what makes a render read as a drawing
  const inSteps = (v, n, soft) => {
    const s = v * n
    return (Math.floor(s) + ease(0.5 - soft, 0.5 + soft, s - Math.floor(s))) / n
  }
  const light = (px, o) => (0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2]) / 255
  const rockAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : rock[(y * W + x) * 4 + 3] / 255)
  const figureAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : figure[(y * W + x) * 4 + 3] / 255)
  const apart = (p, q) => (Math.abs(parts[p] - parts[q]) + Math.abs(parts[p + 1] - parts[q + 1]) + Math.abs(parts[p + 2] - parts[q + 2])) / 255

  const SHADE = [11, 10, 11] // the rock out of the light: just off the page's dark
  const LIT = [[52, 26, 12], [108, 56, 22], [164, 92, 36], [214, 138, 62]] // the rock in the light, dim to full
  const CREST = [240, 205, 150]
  const INK = [12, 9, 8]
  const RIM = [255, 240, 200]
  const px = Buffer.alloc(W * H * 4)
  const LAMP_LIGHT = [215, 112, 22] // what the bars' light adds to the pack round them
  const glow = Buffer.alloc(W * H) // what shines by itself: the three bars on the pack
  const bars = facts.bars
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4
      // the rock: black where the star does not reach, and where it does, a stipple that thickens with the light
      const l = light(rock, o)
      // Only what faces the star is lit, and the light breaks up over the rock's face: most of the ridge is
      // left dark, as rock is drawn, where an even wash would read as sand.
      const face = 0.5 * speck(x, y * 2.4, 44, 11) + 0.32 * speck(x, y * 1.8, 13, 12) + 0.18 * speck(x, y, 4, 13)
      const lit = Math.pow(clamp((l - 0.05) / 0.82), 0.86) * blend(0.5, 1.1, ease(0.36, 0.6, face))
      const grain = 0.62 * speck(x, y, 2.3, 1) + 0.38 * rand(x, y, 2)
      const dot = ease(-0.09, 0.09, lit * 1.06 - grain)
      const tone = ramp(LIT, Math.pow(lit, 1.5) * (0.8 + 0.3 * rand(x, y, 5)))
      // a crest that catches the star full on is a line of light, and so is the skyline where the star stands
      // behind it (right of the astronaut), on and off
      const skyline = (1 - Math.min(rockAt(x, y - 2), rockAt(x + 1, y - 2), rockAt(x - 1, y - 2))) * ease(0.3, 0.62, speck(x, y, 46, 7)) * ease(240, 720, x)
      const hot = Math.max(ease(0.8, 0.98, l) * 0.85, skyline * 0.8)
      let r = blend(blend(SHADE[0], tone[0], dot), CREST[0], hot)
      let g = blend(blend(SHADE[1], tone[1], dot), CREST[1], hot)
      let b = blend(blend(SHADE[2], tone[2], dot), CREST[2], hot)
      let a = rock[o + 3] / 255

      // the astronaut: flat warm darks, the star's light kept on its edges, and a fine grain over it
      const fa = figure[o + 3] / 255
      if (fa > 0) {
        const raw = Math.max(light(figure, o), 0.004)
        // what the star lights full on is held back, so a lit leg is a warm surface and not a white patch
        const fl = raw < 0.5 ? raw : 0.5 + (raw - 0.5) * 0.3
        const deep = Math.pow(blend(fl, inSteps(fl, 6, 0.14), 0.65), 1.18) * 1.2
        const fine = 1 + 0.2 * (0.6 * speck(x, y, 1.7, 3) + 0.4 * rand(x, y, 4) - 0.5)
        const k = (deep / raw) * fine
        const bright = ease(0.36, 0.62, fl) // what is lit takes the star's orange; the shade goes brown
        let fr = clamp((figure[o] / 255) * k * blend(1.06, 1.08, bright)) * 255
        let fg = clamp((figure[o + 1] / 255) * k * blend(0.9, 0.84, bright)) * 255
        let fb = clamp((figure[o + 2] / 255) * k * blend(0.78, 0.56, bright)) * 255
        // ink where two parts meet
        const seam = x > 0 && y > 0 && x < W - 1 && y < H - 1 ? Math.max(apart(o - 4, o + 4), apart(o - W * 4, o + W * 4)) : 0
        const line = ease(0.12, 0.45, seam) * blend(0.85, 0.3, bright)
        fr = blend(fr, INK[0], line)
        fg = blend(fg, INK[1], line)
        fb = blend(fb, INK[2], line)
        // a thin line of light along the outline, where it faces up or towards the star
        const open = 1 - Math.min(figureAt(x, y - 3), figureAt(x + 3, y - 1), figureAt(x + 2, y - 2))
        const behindIt = 1 - Math.min(figureAt(x - 2, y - 2), figureAt(x - 3, y))
        const edge = Math.max(open, behindIt * 0.75) * 0.9
        fr = blend(fr, RIM[0], edge)
        fg = blend(fg, RIM[1], edge)
        fb = blend(fb, RIM[2], edge)
        r = blend(r, fr, fa)
        g = blend(g, fg, fa)
        b = blend(b, fb, fa)
        a = fa + a * (1 - fa)
        const onBars = x > bars.left - 4 && x < bars.right + 4 && y > bars.top - 4 && y < bars.bottom + 4
        if (onBars && figure[o] > 200 && figure[o + 2] < 140) glow[y * W + x] = 255
      }
      // The picture thins out to nothing at its foot and at its left end, so no edge of it shows on the page.
      // Only its opacity is touched: a dark colour painted in would come back a shade off after compression,
      // and show as a box. (The page puts its own dark behind the foot, so the star cannot show through there.)
      a *= (1 - ease(0.9 * H, 0.995 * H, y)) * ease(18, 150, x)
      px[o] = Math.round(r)
      px[o + 1] = Math.round(g)
      px[o + 2] = Math.round(b)
      px[o + 3] = Math.round(clamp(a) * 255)
    }
  }
  // the bars' light spreads a little over the pack
  const spread = await blurred(glow, W, H, 7)
  for (let i = 0; i < W * H; i++) {
    const s = Math.min(1, (spread[i] / 255) * 2.2)
    if (s <= 0.004 || px[i * 4 + 3] === 0) continue
    for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.min(255, px[i * 4 + c] + LAMP_LIGHT[c] * s)
  }
  await saveGround(px, W, H)
}

async function saveGround(px, W, H) {
  const cut = await sharp(px, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer()
  for (const [width, name] of [[2200, 'hero-ground.webp'], [1500, 'hero-ground-1500.webp'], [1000, 'hero-ground-1000.webp']]) {
    // the alpha is kept exact: the star stands behind the ridge's body, and must not show through it
    const file = await sharp(cut).resize({ width }).webp({ quality: 80, alphaQuality: 100, effort: 6 }).toFile(join(out, name))
    console.log(`${name} ${file.width}x${file.height} ${(file.size / 1024).toFixed(0)} KB`)
  }
}

// ── the ridge and the astronaut as drawings, laid together ──
// The header (src/ui/simple/mast.css) is built round this picture's frame: 2200 by 653, the astronaut in
// the box below, the ridge's seat under it and its peak three quarters of the way along. The drawings are
// fitted to that frame, not the frame to them.
const FRAME = { w: 2200, h: 653, figure: { left: 275, right: 715, top: 181, bottom: 552 } }
/** The ridge was drawn to this frame's outline (its tail, its level seat, the hillock by the boots, the climb to
    the right edge, all as the owner's concept has them): the frame is its full width by these rows. */
const RIDGE_ROWS = [568, 1024]
/** the rock's lit faces are set a little deeper, to the concept's tan: each channel times this where the drawing is light */
const RIDGE_LIT = [0.865, 0.8, 0.775]
const ROCK = [14, 12, 12]

/** The drawn astronaut's tones are set to the concept's. The drawing is shaded softly in a neutral grey; the
    concept keeps more of the figure dark, its shade is a little browner and its light is cream. Each row is
    [a tone of the drawing, the tone it becomes, how much of its colour is kept (over 1: deepened)]. The
    tones are those that as much of each figure is darker than (a tenth, a quarter, half, three quarters,
    nine tenths, all but a thirtieth), read only where both pictures are figure: inside the pack, the
    helmet, the arm and back, and the legs. A box round the concept's figure holds its haze as well. */
const SUIT_TONES = [
  [0, 0, 1.15],
  [0.08, 0.07, 1.15],
  [0.15, 0.12, 1.15],
  [0.2, 0.16, 1.15],
  [0.27, 0.24, 1.1],
  [0.61, 0.68, 0.8],
  [0.85, 0.93, 0.62],
  [1, 1, 0.62],
]
/** where the lamps are on the drawn astronaut's pack, in shares of the cut-out's width and height: they and
    the glow drawn round them stay as drawn */
const LAMPS = { left: 0.09, right: 0.23, top: 0.47, bottom: 0.62 }

/** [the tone a tone of the drawing becomes, how much of its colour is kept] */
function suitTone(l) {
  const i = Math.max(1, SUIT_TONES.findIndex(([from]) => from >= l))
  const [a, b] = [SUIT_TONES[i - 1], SUIT_TONES[i]]
  const t = (l - a[0]) / (b[0] - a[0])
  return [mix(a[1], b[1], t), mix(a[2], b[2], t)]
}

/** Sets a cut-out astronaut (raw RGBA) to the concept's tones, in place. */
function inConceptTones(px, w, h) {
  const nearLamps = (x, y) => 1 - smooth(4, 14, Math.max(LAMPS.left * w - x, x - LAMPS.right * w, LAMPS.top * h - y, y - LAMPS.bottom * h, 0))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4
      const l = (0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2]) / 255
      if (px[o + 3] === 0 || l <= 0) continue
      const [tone, kept] = suitTone(l)
      // by the lamps, what glows stays as drawn
      const set = 1 - nearLamps(x, y) * smooth(0.3, 0.55, l)
      for (let c = 0; c < 3; c++) {
        const drawn = px[o + c] / 255
        px[o + c] = Math.round(clamp01(mix(drawn, ((l + (drawn - l) * kept) * tone) / l, set)) * 255)
      }
    }
  }
}

/** The outcrop beside the boots is flat-topped in the concept; the drawing's comes to a point, because the
    outline I gave for it did. From that point (a column and a row of the frame) a shoulder of dark rock runs
    `length` to the right, falling `fall` a pixel, and then drops at `drop` a pixel to the ridge as drawn. */
const SHOULDER = { from: 899, row: 488, length: 110, fall: 0.05, drop: 0.85 }

function flatTopped(px, W, H) {
  for (let x = SHOULDER.from; x < W; x++) {
    const along = x - SHOULDER.from
    // not ruled: the rock's edge wanders a pixel or two
    const rough = (2.5 * noise(x / 14, 0.5, 4.2) + 1.5 * noise(x / 5, 0.5, 8.6)) * Math.min(1, along / 12)
    const top = Math.round(SHOULDER.row + SHOULDER.fall * Math.min(along, SHOULDER.length) + SHOULDER.drop * Math.max(0, along - SHOULDER.length) + rough)
    let y = top
    for (; y < H && px[(y * W + x) * 4 + 3] < 128; y++) {
      const o = (y * W + x) * 4
      px[o] = ROCK[0]
      px[o + 1] = ROCK[1]
      px[o + 2] = ROCK[2]
      px[o + 3] = 255
    }
    if (y === top && along > SHOULDER.length) break
  }
}

/** The ridge (raw RGBA) made solid under its skyline, in place: the star stands behind it and must not show through. */
function solidUnderSkyline(px, W, H) {
  for (let x = 0; x < W; x++) {
    let y = 0
    while (y < H && px[(y * W + x) * 4 + 3] < 128) y++
    for (y += 2; y < H; y++) {
      const o = (y * W + x) * 4
      const a = px[o + 3] / 255
      for (let c = 0; c < 3; c++) px[o + c] = Math.round(mix(ROCK[c], px[o + c], a))
      px[o + 3] = 255
    }
  }
}

/** The drawing lights whole faces of the rock. The concept's rock is three quarters dark: lit along the crests
    of its faces, brightest on the crest itself, the light thinning out below it in grain. So each lit face is
    kept whole for `whole` rows under its top edge and is thinned to nothing by `gone` rows, in grains about
    `grain` pixels across; and its first rows are lighter by `light`, back to the face's own tone by `lightRows`.
    Here and there, in stretches about `plane` wide and tall, the light stays broad instead, as the concept's
    does on some planes of its rock: a face there loses no more than `planeLoss` of its grains. */
const CREST = { whole: 3, gone: 24, grain: 2.4, light: 1.8, lightRows: 7, plane: [260, 110], planeLoss: 0.5 }

/** a one-channel picture, blurred (sharp hands a blurred grey picture back in three channels: one is taken) */
const blurred = (grey, W, H, sigma) => sharp(grey, { raw: { width: W, height: H, channels: 1 } }).blur(sigma).extractChannel(0).raw().toBuffer()

async function litOnItsCrests(px, W, H) {
  // Where the lit faces are: the drawing's light, blurred a little, so that the grain inside a face and the soft
  // end of one are part of it and not edges of their own.
  const light = Buffer.alloc(W * H)
  for (let i = 0; i < W * H; i++) light[i] = px[i * 4 + 3] ? Math.round(0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) : 0
  const soft = await blurred(light, W, H, 2.4)
  // how far gone the light is at each point of a face: by the rows it is under the face's top edge, column by column
  const face = Buffer.alloc(W * H)
  const gone = Buffer.alloc(W * H)
  const crest = Buffer.alloc(W * H)
  for (let x = 0; x < W; x++) {
    let rows = 0
    for (let y = 0; y < H; y++) {
      rows = soft[y * W + x] > 58 ? rows + 1 : 0
      if (!rows) continue
      face[y * W + x] = 255
      gone[y * W + x] = Math.round(255 * smooth(CREST.whole, CREST.gone, rows))
      crest[y * W + x] = Math.round(255 * (1 - smooth(1, CREST.lightRows, rows)))
    }
  }
  // neighbouring columns agree on it (counting the face's own points only), or a face would end in upright edges
  const [goneNear, crestNear, faceNear] = await Promise.all([blurred(gone, W, H, 5), blurred(crest, W, H, 2), blurred(face, W, H, 5)])
  for (let i = 0; i < W * H; i++) {
    if (!face[i]) continue
    const x = i % W
    const y = (i - x) / W
    const byDepth = Math.min(1, goneNear[i] / Math.max(1, faceNear[i]))
    // here and there the light stays broad, a whole plane of the rock in grain; elsewhere it is thin
    const plane = smooth(0.14, 0.36, noise(x / CREST.plane[0], y / CREST.plane[1], 9.1))
    const lost = mix(byDepth, Math.min(byDepth, CREST.planeLoss), plane)
    const grain = 0.5 + 0.8 * noise(x / CREST.grain, y / CREST.grain, 3.7)
    const keep = smooth(lost * 1.2 - 0.18, lost * 1.2 - 0.02, grain)
    const light = mix(1, CREST.light, crestNear[i] / 255)
    for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.round(mix(ROCK[c], Math.min(255, px[i * 4 + c] * light), keep))
  }
}

async function drawnGround(ridgeFile, figureFile) {
  const { w: W, h: H, figure: box } = FRAME
  const whole = await sharp(ridgeFile).metadata()
  const ridge = await sharp(ridgeFile)
    .extract({ left: 0, top: RIDGE_ROWS[0], width: whole.width, height: RIDGE_ROWS[1] - RIDGE_ROWS[0] })
    .resize(W, H, { fit: 'fill', kernel: 'lanczos3' })
    .ensureAlpha()
    .raw()
    .toBuffer()
  flatTopped(ridge, W, H)
  solidUnderSkyline(ridge, W, H)
  await litOnItsCrests(ridge, W, H)
  // the astronaut: as tall as its box, about the box's middle, seated on its bottom line
  const fitted = await sharp(figureFile).resize({ height: box.bottom - box.top, kernel: 'lanczos3' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  inConceptTones(fitted.data, fitted.info.width, fitted.info.height)
  const left = Math.round((box.left + box.right - fitted.info.width) / 2)
  const figure = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: fitted.data, raw: { width: fitted.info.width, height: fitted.info.height, channels: 4 }, left, top: box.top }])
    .raw()
    .toBuffer()
  // where it sits the rock is darker: the figure's own shape, moved a little down and away from the star, softened
  const moved = Buffer.alloc(W * H)
  for (let y = 7; y < H; y++) for (let x = 0; x < W - 16; x++) moved[y * W + x] = figure[((y - 7) * W + x + 16) * 4 + 3]
  const cast = await blurred(moved, W, H, 9)

  const px = Buffer.alloc(W * H * 4)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4
      const i = y * W + x
      const lit = smooth(0.1, 0.42, (0.2126 * ridge[o] + 0.7152 * ridge[o + 1] + 0.0722 * ridge[o + 2]) / 255)
      const shade = (cast[i] / 255) * 0.8
      let r = mix(ridge[o] * mix(1, RIDGE_LIT[0], lit), ROCK[0], shade)
      let g = mix(ridge[o + 1] * mix(1, RIDGE_LIT[1], lit), ROCK[1], shade)
      let b = mix(ridge[o + 2] * mix(1, RIDGE_LIT[2], lit), ROCK[2], shade)
      let a = ridge[o + 3] / 255
      const fa = figure[o + 3] / 255
      r = mix(r, figure[o], fa)
      g = mix(g, figure[o + 1], fa)
      b = mix(b, figure[o + 2], fa)
      a = fa + a * (1 - fa)
      // The picture thins out to nothing at its foot and at its left end, so no edge of it shows on the page
      // (only its opacity is touched; the page puts its own dark behind the foot).
      a *= (1 - smooth(0.9 * H, 0.995 * H, y)) * smooth(18, 150, x)
      px[o] = Math.round(r)
      px[o + 1] = Math.round(g)
      px[o + 2] = Math.round(b)
      px[o + 3] = Math.round(clamp01(a) * 255)
    }
  }
  console.log(`drawn ridge ${whole.width}x${whole.height}, drawn astronaut ${fitted.info.width}x${fitted.info.height} at ${left},${box.top}`)
  await saveGround(px, W, H)
}
// The star the header shows is now drawn by the 3D scene's own star (tools/art/herostar.mjs). The ink drawing
// below is kept, and made only when asked for by name.
if (only === 'sun') await makeSun()
if (only !== 'sun') {
  const drawn = ['ridge.png', 'astronaut.png'].map((name) => join(drawnFrom, name))
  if (drawn.every((file) => existsSync(file))) await drawnGround(...drawn)
  else await makeGround()
}
