// The project planets' surfaces. Captures the system overview and the close view of every project, and checks
// what their maps (public/media/planets/, made by tools/art/planets.mjs) must keep true.
//   node tools/qa/planets.mjs <outDir> [--firefox] [--size 1440x900] [--only name,name] [--t 6] [--o 40]
//     --no-maps   every map is refused: each planet must still be drawn, plainly coloured, never black
//     --phone     a phone's screen (390x844): the maps are used at half size
//   node tools/qa/planets.mjs --lazy [--firefox]
//     the simple view must not fetch the maps; leaving it for the 3D site must
//   node tools/qa/planets.mjs --restore <outDir>
//     the graphics context is lost and restored in a close view: the maps must come back at full size
//   node tools/qa/planets.mjs --clear phone|tablet|desktop [--size 360x740] [--o 0,60,180,230,400,560] [--out <dir>]
//     every project at each of these orbit times (seconds on the orbit clock, `?o=`): nothing may stand between the
//     camera and the planet, or between the camera and the probe. It asks the scene itself, by rays from the
//     camera. A minute and a half for all six: give --o half of the times to run it in two parts side by side.
import { chromium, firefox } from 'playwright-core'
import sharp from 'sharp'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const has = (k) => args.includes(k)
const base = opt('--base', 'http://localhost:5180/')
const phone = has('--phone')
const [width, height] = (phone ? '390x844' : opt('--size', '1440x900')).split('x').map(Number)
const isMap = (url) => String(url).includes('/media/planets/')

const browser = has('--firefox')
  ? await firefox.launch({ channel: 'moz-firefox', headless: true, timeout: 120000 })
  : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
const ctx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, ...(has('--firefox') ? {} : { deviceScaleFactor: phone ? 2 : 1 }) })
if (has('--no-maps')) await ctx.route(isMap, (route) => route.abort())
const sceneReady = (page) => page.waitForFunction(() => window.__portfolio && window.__portfolio.app.getState().sceneReady, null, { timeout: 150000 })
const errors = []
const watch = (page, name) => {
  // a refused map is the point of --no-maps: the browser's own note that it did not load is not a fault
  page.on('console', (m) => m.type() === 'error' && !(has('--no-maps') && /Failed to load resource|ERR_FAILED/.test(m.text())) && errors.push(`${name}: ${m.text()}`))
  page.on('pageerror', (e) => errors.push(`${name}: pageerror ${e.message}`))
}

if (has('--lazy')) {
  const page = await ctx.newPage()
  watch(page, 'lazy')
  const fetched = []
  page.on('request', (r) => isMap(r.url()) && fetched.push(r.url().split('/').pop()))
  await page.goto(`${base}#simple`, { waitUntil: 'load' })
  await page.waitForTimeout(6000)
  const inSimpleView = fetched.length
  await page.evaluate(() => (window.location.hash = ''))
  await sceneReady(page)
  await page.waitForTimeout(3000)
  await browser.close()
  const ok = inSimpleView === 0 && fetched.length > 0
  console.log(JSON.stringify({ check: 'lazy', ok, fetchedInSimpleView: inSimpleView, fetchedAfterLeaving: fetched, errors }))
  process.exit(ok && !errors.length ? 0 : 1)
}

if (has('--restore')) {
  const out = opt('--restore')
  mkdirSync(out, { recursive: true })
  const page = await ctx.newPage()
  watch(page, 'restore')
  await page.addInitScript(() => {
    // every cube map the page allocates, by the size of its faces
    window.__cubes = []
    const storage = WebGL2RenderingContext.prototype.texStorage2D
    WebGL2RenderingContext.prototype.texStorage2D = function (target, levels, format, size, ...rest) {
      if (target === 0x8513) window.__cubes.push(size)
      return storage.call(this, target, levels, format, size, ...rest)
    }
  })
  await page.goto(`${base}?view=project&project=mykitchen&bare=1&t=6`, { waitUntil: 'load' })
  await sceneReady(page)
  await page.waitForTimeout(3000)
  await page.screenshot({ path: join(out, 'before-loss.png') })
  const atStart = await page.evaluate(() => window.__cubes.splice(0))
  const events = await page.evaluate(async () => {
    const canvas = document.querySelector('canvas')
    const lose = canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
    const seen = []
    canvas.addEventListener('webglcontextlost', () => seen.push('lost'))
    canvas.addEventListener('webglcontextrestored', () => seen.push('restored'))
    lose.loseContext()
    await new Promise((done) => setTimeout(done, 1000))
    lose.restoreContext()
    await new Promise((done) => setTimeout(done, 3000))
    return seen
  })
  await page.screenshot({ path: join(out, 'after-restore.png') })
  const afterRestore = await page.evaluate(() => window.__cubes.splice(0))
  await browser.close()
  // the ocean world and its moon are in view: their maps must have been made again, not left as the plain texel
  const ok = events.join() === 'lost,restored' && afterRestore.filter((size) => size > 1).length >= 3
  console.log(JSON.stringify({ check: 'restore', ok, events, cubeFacesAtStart: atStart, cubeFacesAfterRestore: afterRestore, errors }))
  process.exit(ok && !errors.length ? 0 : 1)
}

if (has('--clear')) {
  const kind = opt('--clear')
  const size = opt('--size', { phone: '390x844', tablet: '820x1180', desktop: '1440x900' }[kind])
  const [w, h] = size.split('x').map(Number)
  const times = opt('--o', '0,60,180,230,400,560').split(',').map(Number)
  const dir = opt('--out', null)
  if (dir) mkdirSync(dir, { recursive: true })
  // (under reduced motion a project opens by a short dip to black, and the orbits stand still)
  const still = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' })
  const page = await still.newPage()
  watch(page, kind)
  const ids = JSON.parse(readFileSync(new URL('../../public/data/portfolio.json', import.meta.url), 'utf8')).projects.map((project) => project.id)
  const at = (mode, id) => page.waitForFunction(([mode, id]) => { const s = window.__portfolio.app.getState(); return s.mode === mode && !s.busy && s.projectId === id }, [mode, id], { timeout: 15000 })
  let views = 0
  let wouldBlock = 0
  const blocked = []
  await page.goto(`${base}?view=orbit&o=${times[0]}`, { waitUntil: 'load' })
  await sceneReady(page)
  await at('orbit', null)
  for (const o of times) {
    if (o !== times[0]) await page.evaluate((o) => new Promise((done) => { window.__portfolio.fx.orbitTime = o; requestAnimationFrame(() => requestAnimationFrame(done)) }), o)
    for (const id of ids) {
      await page.evaluate((id) => window.__portfolio.director.focusProject(id), id)
      await at('project', id)
      await page.waitForTimeout(60)
      const seen = await page.evaluate(lookAt, id)
      views++
      if (seen.orbitTime !== o) errors.push(`${kind} o=${o} ${id}: the orbit clock reads ${seen.orbitTime}`)
      if (!seen.planet.rays || !seen.probe.rays) errors.push(`${kind} o=${o} ${id}: no part of the planet or the probe is in the window`)
      if (seen.planet.by.length || seen.probe.by.length) blocked.push({ o, id, planet: seen.planet, probe: seen.probe })
      if (seen.withOthers) wouldBlock++
      if (dir && (seen.withOthers || seen.planet.by.length)) await page.screenshot({ path: join(dir, `clear-${kind}-${o}-${id}.png`) })
      await page.evaluate(() => window.__portfolio.director.closeProject())
      await at('orbit', null)
    }
  }
  await browser.close()
  console.log(JSON.stringify({ check: 'clear', kind, size, times, views, blocked, blockedIfTheOtherPlanetsWereDrawn: wouldBlock, errors }))
  process.exit(blocked.length || errors.length ? 1 : 0)
}

/** In the page: sends rays from the camera to a project's planet and to its probe, and says what they met first. */
function lookAt(id) {
  const { scene, camera, raycaster, systemRefs, fx } = window.__portfolio
  const body = systemRefs.world.get(id)
  const V = body.pos.constructor
  const planets = []
  let probe = null
  scene.traverse((o) => {
    if (o.name === 'WingL') probe = o.parent
    if (!o.isGroup || o.children.length < 2) return
    for (const [key, b] of systemRefs.world) if (!key.startsWith('__') && o.getWorldPosition(new V()).distanceTo(b.pos) < 0.01) planets.push({ key, group: o, radius: b.radius })
  })
  const planet = planets.find((p) => p.key === id).group
  const within = (o, root) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false }
  const drawn = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return o.isMesh && o.material.colorWrite !== false && o.material.opacity > 0 }
  // only what hides what is behind it counts: the glow round the star and the dust in the plane add light and hide nothing
  const hides = (o) => drawn(o) && o.material.blending !== 2
  const label = (o) => { for (const p of planets) if (within(o, p.group)) return p.key; return o.name || o.parent?.name || `${o.geometry?.type} ${o.material?.type}` }
  let solid = []
  const firstHit = (point) => {
    const p = point.clone().project(camera)
    if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return null
    raycaster.setFromCamera(p, camera)
    raycaster.far = Infinity
    return { hit: raycaster.intersectObjects(solid, false)[0] ?? null }
  }
  // points over a disc as the camera sees it
  const right = new V().setFromMatrixColumn(camera.matrixWorld, 0)
  const up = new V().setFromMatrixColumn(camera.matrixWorld, 1)
  const disc = (c, r) => [[0, 0], ...[0.45, 0.85].flatMap((k) => Array.from({ length: 12 }, (_, i) => [k * Math.cos((i * Math.PI) / 6), k * Math.sin((i * Math.PI) / 6)]))].map(([x, y]) => c.clone().addScaledVector(right, x * r).addScaledVector(up, y * r))
  // points on the probe's own frame and screen: its parts' corners, and a grid across the screen
  const parts = []
  probe.traverse((o) => {
    if (!o.isMesh || !drawn(o)) return
    o.geometry.computeBoundingBox()
    const { min, max } = o.geometry.boundingBox
    const n = o.name === 'Screen' ? 4 : 1
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) parts.push(o.localToWorld(new V(min.x + ((max.x - min.x) * i) / n, min.y + ((max.y - min.y) * j) / n, max.z)))
  })
  const ask = (points, allowed) => {
    const by = new Set()
    let rays = 0
    for (const point of points) {
      const seen = firstHit(point)
      if (!seen) continue
      rays++
      // past the limb or between the probe's struts a ray goes on to what lies behind: that is no obstacle
      if (!seen.hit || allowed.some((root) => within(seen.hit.object, root))) continue
      if (seen.hit.distance < camera.position.distanceTo(point) * 0.98) by.add(label(seen.hit.object))
    }
    return { rays, by: [...by] }
  }
  const look = () => {
    solid = []
    scene.traverse((o) => void (hides(o) && solid.push(o)))
    return { planet: ask(disc(body.pos, body.radius), [planet, probe]), probe: ask(parts, [probe]) }
  }
  const now = look()
  // the same question with every other planet drawn at its full size, as they once were: shows that the rays would see one
  const others = planets.filter((p) => p.key !== id).map((p) => ({ ...p, was: p.group.visible, scale: p.group.scale.x }))
  for (const p of others) { p.group.visible = true; p.group.scale.setScalar(p.radius); p.group.updateMatrixWorld(true) }
  const then = look()
  for (const p of others) { p.group.visible = p.was; p.group.scale.setScalar(p.scale); p.group.updateMatrixWorld(true) }
  return { ...now, withOthers: then.planet.by.length + then.probe.by.length > 0, orbitTime: fx.orbitTime }
}

const out = args[0]
if (!out || out.startsWith('--')) throw new Error('usage: planets.mjs <outDir> [--firefox] [--no-maps] [--phone] [--only name,name] | planets.mjs --lazy | planets.mjs --restore <outDir> | planets.mjs --clear phone|tablet|desktop')
mkdirSync(out, { recursive: true })
const only = opt('--only', '')
const t = `${opt('--t', '6')}&o=${opt('--o', '40')}`
const ids = JSON.parse(readFileSync(new URL('../../public/data/portfolio.json', import.meta.url), 'utf8')).projects.map((project) => project.id)
const shots = [['overview', `view=orbit&bare=1&t=${t}`], ...ids.map((id) => [id, `view=project&project=${id}&bare=1&t=${t}`])].filter(([name]) => !only || only.split(',').includes(name))
const report = []
for (const [name, query] of shots) {
  const page = await ctx.newPage()
  watch(page, name)
  const maps = {}
  page.on('response', (r) => isMap(r.url()) && (maps[r.url().split('/').pop()] = r.status()))
  await page.goto(`${base}?${query}`, { waitUntil: 'load' })
  await sceneReady(page)
  await page.waitForTimeout(3000)
  const file = join(out, `${name}.png`)
  await page.screenshot({ path: file })
  await page.close()
  // the middle of the planet in a close view: how bright it is, so a black planet cannot pass unseen
  const entry = { name, maps: Object.keys(maps).length }
  if (name !== 'overview') {
    // In portrait the planet is above the probe, on the right. Screenshots include the device pixel ratio.
    const image = sharp(file)
    const { width: w, height: h } = await image.metadata()
    const [x, y, dx, dy] = phone ? [0.64, 0.09, 0.26, 0.17] : [0.08, 0.3, 0.16, 0.4]
    const { data, info } = await image.extract({ left: Math.round(w * x), top: Math.round(h * y), width: Math.round(w * dx), height: Math.round(h * dy) }).raw().toBuffer({ resolveWithObject: true })
    let sum = 0
    for (let i = 0; i < data.length; i += info.channels) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
    entry.planetLuma = Math.round(sum / (data.length / info.channels))
    if (entry.planetLuma < 24) errors.push(`${name}: the planet is nearly black (${entry.planetLuma})`)
  }
  report.push(entry)
}
await browser.close()
console.log(JSON.stringify({ out, size: `${width}x${height}`, shots: report, errors }))
process.exit(errors.length ? 1 : 0)
