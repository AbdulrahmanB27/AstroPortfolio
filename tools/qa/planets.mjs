// The project planets' surfaces. Captures the system overview and the close view of every project, and checks
// what their maps (public/media/planets/, made by tools/art/planets.mjs) must keep true.
//   node tools/qa/planets.mjs <outDir> [--firefox] [--size 1440x900] [--only name,name] [--t 6]
//     --no-maps   every map is refused: each planet must still be drawn, plainly coloured, never black
//     --phone     a phone's screen (390x844): the maps are used at half size
//   node tools/qa/planets.mjs --lazy [--firefox]
//     the simple view must not fetch the maps; leaving it for the 3D site must
//   node tools/qa/planets.mjs --restore <outDir>
//     the graphics context is lost and restored in a close view: the maps must come back at full size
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

const out = args[0]
if (!out || out.startsWith('--')) throw new Error('usage: planets.mjs <outDir> [--firefox] [--no-maps] [--phone] [--only name,name] | planets.mjs --lazy | planets.mjs --restore <outDir>')
mkdirSync(out, { recursive: true })
const only = opt('--only', '')
const t = opt('--t', '6')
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
