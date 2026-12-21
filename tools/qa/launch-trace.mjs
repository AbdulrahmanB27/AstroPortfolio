// The launch, frame by frame: is anything on the screen jolted? A jolt is a sudden change of speed: the view
// swinging, the camera travelling, the lens, or the lander's climb changing pace between one frame and the next.
//   node tools/qa/launch-trace.mjs [--size 1366x768] [--table] [--base http://localhost:5180/]
// The transition is paused and stepped a sixtieth of a second at a time, so the numbers do not depend on how
// fast this machine draws. Fails if a speed changes by more than the allowance in one frame.
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const [width, height] = opt('--size', '1366x768').split('x').map(Number)
const base = opt('--base', 'http://localhost:5180/')

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width, height } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(`${base}?view=home`)
await page.waitForFunction(() => window.__portfolio && window.__portfolio.app.getState().sceneReady && !window.__portfolio.app.getState().busy, null, { timeout: 150000 })
await page.waitForTimeout(800)

const frames = await page.evaluate(async (alt) => {
  const { director, rig, fx, timeline } = window.__portfolio
  const { ROCKET_POS, ROCKET_UP } = await import('/src/world/constants.ts')
  const { landerOffset } = await import('/src/world/landerPath.ts')
  const ground = { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); return this } }
  director.launch(alt)
  const tl = timeline()
  tl.pause()
  const dur = tl.duration()
  const out = []
  // the last frame is left out: there the launch hands over to the system view, which puts the lander back on its pad
  for (let i = 0; i < Math.floor(dur * 60); i++) {
    const t = i / 60
    tl.time(t, false)
    // where the lander is, as the scene places it
    landerOffset(fx.downrange, ground)
    const lander = [ROCKET_POS.x + ROCKET_UP.x * fx.lift + ground.x, ROCKET_POS.y + ROCKET_UP.y * fx.lift, ROCKET_POS.z + ROCKET_UP.z * fx.lift + ground.z]
    out.push({ t, pos: rig.pos.toArray(), target: rig.target.toArray(), fov: rig.fov, lift: fx.lift, downrange: fx.downrange, pitch: fx.pitch, system: fx.system, engine: fx.engine, lander })
  }
  return { dur, out }
}, args.includes('--alt'))
await browser.close()

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const deg = (r) => (r * 180) / Math.PI
const angle = (a, b) => deg(Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))))
const F = frames.out
const dt = 1 / 60

// per frame: how fast the view swings (degrees a second), how fast the camera travels (as a share of its
// distance to what it looks at, a second), the lens (degrees a second), the lander's climb (metres a second,
// as a share of its height), and where the lander is on the screen (in half-heights of the picture from the middle)
const rows = F.map((f, i) => {
  const p = F[Math.max(0, i - 1)]
  const view = sub(f.target, f.pos), viewBefore = sub(p.target, p.pos)
  const toLander = sub(f.lander, f.pos)
  const off = angle(view, toLander) / (f.fov / 2)
  return {
    t: f.t,
    swing: i ? angle(view, viewBefore) / dt : 0,
    travel: i ? len(sub(f.pos, p.pos)) / dt / Math.max(len(view), 1) : 0,
    lens: i ? (f.fov - p.fov) / dt : 0,
    climb: i ? (f.lift - p.lift) / dt / Math.max(f.lift, 4) : 0,
    range: i ? (f.downrange - p.downrange) / dt / Math.max(f.downrange, 200) : 0,
    scale: i ? (f.system - p.system) / dt : 0,
    landerOff: off,
    fov: f.fov,
    lift: f.lift,
  }
})
if (args.includes('--table')) {
  console.log('   t   swing°/s  travel/s  lens°/s  climb/s  range/s  scale/s  lander   fov    lift')
  for (let i = 0; i < rows.length; i += 6) {
    const r = rows[i]
    console.log([r.t.toFixed(2), r.swing.toFixed(1), r.travel.toFixed(2), r.lens.toFixed(1), r.climb.toFixed(2), r.range.toFixed(2), r.scale.toFixed(2), r.landerOff.toFixed(2), r.fov.toFixed(1), r.lift.toFixed(0)].map((s) => s.padStart(8)).join(''))
  }
}

// a jolt: a speed that changes, in one frame, by more than a tenth of the largest it reaches in the whole launch
// (and by more than a floor, so stillness is not measured against itself)
const jolts = []
const allow = { swing: [0.1, 2], travel: [0.1, 0.05], lens: [0.1, 2], climb: [0.1, 0.25], range: [0.1, 0.25], scale: [0.1, 0.08] }
for (const key of Object.keys(allow)) {
  const peak = Math.max(...rows.map((r) => Math.abs(r[key])))
  const limit = Math.max(allow[key][0] * peak, allow[key][1])
  let worst = { step: 0, t: 0 }
  for (let i = 2; i < rows.length; i++) {
    const step = Math.abs(rows[i][key] - rows[i - 1][key])
    if (step > worst.step) worst = { step, t: rows[i].t, from: rows[i - 1][key], to: rows[i][key] }
    if (step > limit) jolts.push({ what: key, t: rows[i].t, from: rows[i - 1][key], to: rows[i][key], limit })
  }
  console.log(`${key.padEnd(7)} peak ${peak.toFixed(2)}, largest change in one frame ${worst.step.toFixed(2)} at ${worst.t.toFixed(2)} s (${(worst.from ?? 0).toFixed(2)} to ${(worst.to ?? 0).toFixed(2)}); allowed ${limit.toFixed(2)}`)
}
// the lander should stay in the picture while the camera is watching it (the first seconds)
const lost = rows.filter((r) => r.t > 1 && r.t < frames.dur - 3.4 && r.landerOff > 1.05)
console.log(`launch ${frames.dur.toFixed(2)} s, ${rows.length} frames; lander out of the picture while watched: ${lost.length} frames${lost.length ? ` (from ${lost[0].t.toFixed(2)} s)` : ''}`)
const byWhat = {}
for (const j of jolts) (byWhat[j.what] ??= []).push(j)
for (const [what, list] of Object.entries(byWhat)) {
  console.log(`JOLT  ${what}: ${list.length} frames, e.g. ${list.slice(0, 6).map((j) => `${j.t.toFixed(2)} s ${j.from.toFixed(2)}→${j.to.toFixed(2)}`).join('; ')}`)
}
if (errors.length) console.log('errors', errors.slice(0, 3))
const ok = jolts.length === 0 && errors.length === 0
console.log(ok ? 'PASS  no speed changes abruptly' : `FAIL  ${jolts.length} abrupt changes of speed`)
process.exit(ok ? 0 : 1)
