// From one project straight to the next, frame by frame: the move must be one calm move, clear of everything.
//   node tools/qa/crossing-trace.mjs [--size 1440x900] [--times 40,180,400] [--strip out.png --from id] [--base http://localhost:5180/]
// Every project's crossing to the next is paused and stepped a sixtieth of a second at a time, at several places
// of the orbits. Fails if the view's swing or its pace changes abruptly, if it rests on the way, if it passes
// through a planet, the home planet or the star, or if it does not end where the project's view begins.
// --strip saves twelve frames of one crossing as a picture.
import { chromium } from 'playwright-core'
import sharp from 'sharp'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const [width, height] = opt('--size', '1440x900').split('x').map(Number)
const base = opt('--base', 'http://localhost:5180/')
const times = opt('--times', '40,180,400').split(',').map(Number)
const strip = opt('--strip', '')

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
const page = await browser.newPage({ viewport: { width, height } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(`${base}?view=orbit&t=6`)
await page.waitForFunction(() => window.__portfolio?.app.getState().sceneReady && window.__portfolio.app.getState().mode === 'orbit', null, { timeout: 150000 })
await page.waitForTimeout(800)

/** Opens a project with the orbits at a given moment, without playing the way there. */
const open = (id, time) =>
  page.evaluate(async ([id, time]) => {
    const { director, fx, app } = window.__portfolio
    const frames = (n) => new Promise((done) => { const next = () => (n-- ? requestAnimationFrame(next) : done()); next() })
    if (app.getState().mode === 'project') { director.closeProject(); director.skip() }
    fx.orbitTime = time
    await frames(3)
    director.focusProject(id)
    director.skip()
    await frames(3)
  }, [id, time])

const ids = await page.evaluate(() => window.__portfolio.app.getState().content.projects.map((p) => p.id))

if (strip) {
  const from = opt('--from', ids[0])
  const to = ids[(ids.indexOf(from) + 1) % ids.length]
  await open(from, times[0])
  await page.evaluate((id) => { const { director, timeline } = window.__portfolio; director.focusProject(id); timeline().pause() }, to)
  const shots = []
  for (let i = 0; i < 12; i++) {
    await page.evaluate((k) => { const tl = window.__portfolio.timeline(); tl.time(tl.duration() * k, false) }, Math.min(0.999, i / 11))
    await page.waitForTimeout(160)
    shots.push(await sharp(await page.screenshot()).resize({ width: +opt("--w", "480") }).png().toBuffer())
  }
  const h = (await sharp(shots[0]).metadata()).height
  await sharp({ create: { width: 4 * (+opt("--w", "480") + 6), height: 3 * (h + 6), channels: 3, background: '#555' } }).composite(shots.map((input, i) => ({ input, left: (i % 4) * (+opt("--w", "480") + 6), top: Math.floor(i / 4) * (h + 6) }))).png().toFile(strip)
  await browser.close()
  console.log(`saved ${strip}: ${from} to ${to}`)
  process.exit(0)
}

const len = (a) => Math.hypot(...a)
const sub = (a, b) => a.map((v, i) => v - b[i])
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0)
const unit = (a) => { const l = len(a) || 1; return a.map((v) => v / l) }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const deg = (r) => (r * 180) / Math.PI
/** The turn between two camera frames, roll included. */
const turn = (a, b) => {
  const trace = dot(a.right, b.right) + dot(a.up, b.up) + dot(a.fwd, b.fwd)
  return deg(Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))))
}
let bad = 0
let worst = { swing: 0, step: 0, gap: Infinity }
for (const time of times) {
  for (let n = 0; n < ids.length; n++) {
    const from = ids[n]
    const to = ids[(n + 1) % ids.length]
    await open(from, time)
    const run = await page.evaluate(async (id) => {
      const { director, rig, fx, app, timeline, systemRefs } = window.__portfolio
      const { STAR_POS, STAR_R, STAR_SYSTEM_SCALE, SYS_Y } = await import('/src/world/constants.ts')
      const before = { pos: rig.pos.toArray(), target: rig.target.toArray() }
      director.focusProject(id)
      const tl = timeline()
      tl.pause()
      const out = []
      for (let i = 0; i < Math.floor(tl.duration() * 60); i++) {
        tl.time(i / 60, false)
        out.push({ pos: rig.pos.toArray(), target: rig.target.toArray(), focus: app.getState().projectId, dim: fx.focusDim, probe: fx.probe })
      }
      tl.progress(1, false)
      const after = { pos: rig.pos.toArray(), target: rig.target.toArray() }
      const bodies = [...systemRefs.world].map(([key, b]) => ({ key, pos: b.pos.toArray(), r: b.radius }))
      bodies.push({ key: '__star', pos: STAR_POS.toArray(), r: STAR_R * STAR_SYSTEM_SCALE })
      return { before, after, out, bodies, up: SYS_Y.toArray(), mode: app.getState().mode, at: app.getState().projectId }
    }, to)
    const frames = run.out.map((f) => {
      const fwd = unit(sub(f.target, f.pos))
      const right = unit(cross(fwd, run.up))
      return { ...f, fwd, right, up: cross(right, fwd) }
    })
    // the view's swing (degrees a second) and how fast the picture as a whole changes: the point looked at
    // sliding by, the distance to it growing or shrinking, and the swing, all as shares of the view, a second
    const speeds = frames.slice(1).map((f, i) => {
      const p = frames[i]
      const [far, farBefore] = [len(sub(f.target, f.pos)), len(sub(p.target, p.pos))]
      const swing = turn(p, f) * 60
      return { swing, change: (len(sub(f.target, p.target)) / far + Math.abs(Math.log(far / farBefore))) * 60 + (swing * Math.PI) / 180 }
    })
    const peak = (k) => Math.max(...speeds.map((s) => s[k]))
    const step = (k) => Math.max(...speeds.slice(1).map((s, i) => Math.abs(s[k] - speeds[i][k]))) / Math.max(peak(k), 1e-6)
    // it never rests between leaving and arriving
    const middle = speeds.slice(Math.round(speeds.length * 0.25), Math.round(speeds.length * 0.75))
    const slowest = Math.min(...middle.map((s) => s.change)) / peak('change')
    let gap = { ratio: Infinity }
    for (const f of frames) for (const b of run.bodies) {
      // the other projects' planets are withdrawn round a project: they count at the size they are drawn
      const drawn = b.key.startsWith('__') || b.key === f.focus ? b.r : b.r * (1 - f.dim)
      const ratio = drawn > 0 ? len(sub(f.pos, b.pos)) / drawn : Infinity
      if (ratio < gap.ratio) gap = { ratio, key: b.key }
    }
    const ends = len(sub(run.after.pos, frames.at(-1).pos)) / len(sub(run.after.pos, run.after.target))
    const starts = len(sub(run.before.pos, frames[0].pos))
    const problems = []
    if (peak('swing') > 160) problems.push(`the view swings at ${peak('swing').toFixed(0)} degrees a second`)
    if (step('swing') > 0.12) problems.push(`the swing jumps by ${(step('swing') * 100).toFixed(0)}% of its peak in a frame`)
    if (step('change') > 0.12) problems.push(`its pace jumps by ${(step('change') * 100).toFixed(0)}% of its peak in a frame`)
    if (slowest < 0.25) problems.push(`it nearly stops on the way (${(slowest * 100).toFixed(0)}% of its peak speed)`)
    if (gap.ratio < 1.8) problems.push(`it passes ${gap.ratio.toFixed(2)} radii from the centre of ${gap.key}`)
    if (ends > 0.01 || starts > 1) problems.push(`it does not join the views it runs between (${ends.toFixed(3)}, ${starts.toFixed(1)})`)
    if (run.mode !== 'project' || run.at !== to) problems.push(`it ends in ${run.mode} ${run.at}`)
    worst = { swing: Math.max(worst.swing, peak('swing')), step: Math.max(worst.step, step('swing'), step('change')), gap: Math.min(worst.gap, gap.ratio) }
    if (problems.length) bad++
    if (problems.length || args.includes('--all')) console.log(`${problems.length ? 'FAIL' : 'PASS'}  orbits at ${time} s  ${from} to ${to}: swing ${peak('swing').toFixed(0)} deg/s, slowest half-way ${(slowest * 100).toFixed(0)}% of its peak pace, nearest ${gap.key} ${gap.ratio.toFixed(2)} radii  ${problems.join('; ')}`)
  }
}
await browser.close()
if (errors.length) console.log('errors', errors.slice(0, 3))
const ok = !bad && !errors.length
console.log(`${ok ? 'PASS' : 'FAIL'}  ${ids.length * times.length} crossings at ${width}x${height}, ${bad} at fault; fastest swing ${worst.swing.toFixed(0)} deg/s, largest change in a frame ${(worst.step * 100).toFixed(0)}% of the peak, nearest pass ${worst.gap.toFixed(2)} radii`)
process.exit(ok ? 0 : 1)
