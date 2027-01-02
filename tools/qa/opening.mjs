// How the site opens: who it is about at once, the menu early, nothing missing when it is pressed at once, and never stuck.
//   npm run build:qa && node tools/qa/opening.mjs [part ...] [--dist dist-qa] [--size 390x844] [--net 3000,100] [--out dir]
// Parts (each about a minute, all of them without a name): cold press late stuck broken tardy
//   cold    a first visit: when the name can be read and the menu used, what was fetched for it, long tasks, whether the name moved
//   press   Launch, the cockpit and the one-page link, each pressed in the first frame it can be
//   late    the same with the later parts of the scene held back: the lander waits on its pad, the door stays shut
//   stuck   a model that never arrives, one that is gone, and a slow line that is not stuck
//   broken  files of the page that no longer exist, as after a release
//   tardy   the page's own script long in coming, a worker that is gone, a script of somebody else's that fails
// --net is the line's speed in kbit/s and its delay in ms. Times depend on what else the computer is doing; counts do not.
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright-core'
import { startServer } from './static-server.mjs'

const args = process.argv.slice(2)
const option = (name, fallback) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : fallback)
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const dist = resolve(root, option('--dist', 'dist-qa'))
const [width, height] = option('--size', '1440x900').split('x').map(Number)
const net = option('--net', '')
const out = option('--out', '')
const parts = args.length ? args : ['cold', 'press', 'late', 'stuck', 'broken', 'tardy']
if (out) mkdirSync(out, { recursive: true })

let failed = 0
const check = (name, ok, extra = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`)
}
const note = (text) => console.log(`      ${text}`)
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

// ── the site as GitHub Pages serves it, with files that can be made to fail ──
const BASE = '/space-portfolio'
const { server, url } = await startServer(dist, BASE, 4197)
const [asItIs] = server.listeners('request')
server.removeAllListeners('request')
/** { file: pattern, do: (answer, res, count) => void } for the files that are to misbehave. */
let rules = []
let asked = []
server.on('request', (req, res) => {
  const path = decodeURIComponent(new URL(req.url, url).pathname).slice(BASE.length + 1) || 'index.html'
  const entry = { path, at: Date.now(), bytes: 0 }
  asked.push(entry)
  const file = join(dist, path)
  const rule = rules.find((r) => r.file.test(path))
  const count = asked.filter((a) => a.path === path).length
  const answer = () => {
    if (!existsSync(file) || statSync(file).isDirectory() || !/\.(js|css|html|json|svg)$/.test(path)) {
      if (existsSync(file)) entry.bytes = statSync(file).size
      return asItIs(req, res)
    }
    const body = gzipSync(readFileSync(file))
    entry.bytes = body.length
    const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml' }
    res.writeHead(200, { 'content-type': `${types[extname(path)]}; charset=utf-8`, 'content-encoding': 'gzip', 'cache-control': 'max-age=600' })
    res.end(body)
  }
  if (rule) rule.do(answer, res, count, file)
  else answer()
})
const gone = (_, res) => void (res.writeHead(404), res.end('gone'))

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })

/** A fresh visitor, who sees `log` filled from the first frame on. */
async function visit(tail = '', { size = [width, height], misbehave = [], reducedMotion = 'no-preference' } = {}) {
  rules = misbehave
  asked = []
  const touch = size[0] < 700
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: touch ? 2 : 1, isMobile: touch, hasTouch: touch, reducedMotion })
  const page = await context.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(String(e)))
  await page.addInitScript(() => {
    const log = (window.__log = { boxes: [], dimmed: 0, tasks: [], marks: {}, shifts: 0, held: [], plainFlash: false })
    new PerformanceObserver((l) => l.getEntries().forEach((e) => log.tasks.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true })
    new PerformanceObserver((l) => l.getEntries().forEach((e) => e.sources?.some((s) => s.node?.closest?.('.identity')) && (log.shifts += e.value))).observe({ type: 'layout-shift', buffered: true })
    const mark = (name) => (log.marks[name] ??= Math.round(performance.now()))
    const frame = () => {
      const name = document.querySelector('.identity__name')
      const who = name?.parentElement
      if (name && who.checkVisibility({ checkVisibilityCSS: true })) {
        const painted = performance.getEntriesByName('first-contentful-paint').length > 0
        if (painted && +getComputedStyle(who).opacity > 0.5 && document.fonts.check('16px Michroma', name.textContent)) mark('name')
        const box = [name.getBoundingClientRect()].map((r) => [r.x, r.y, r.width, r.height].map((v) => v.toFixed(1)).join(' '))[0]
        if (log.boxes.at(-1) !== box) log.boxes.push(box)
        if (log.marks.name && !log.marks.menu && getComputedStyle(who).opacity < 0.99) log.dimmed++
        if (location.hash === '#simple') log.plainFlash = true
      }
      const launch = document.querySelector('.menu.is-on [data-key=launch]')
      if (launch) {
        mark('menuOn')
        const r = launch.getBoundingClientRect()
        if (+getComputedStyle(launch.closest('li')).opacity > 0.6 && launch.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) mark('menu')
      }
      const site = window.__portfolio
      if (site && !log.site) site.app.subscribe((s) => s.sceneReady && mark('scene'))
      log.site ??= !!site
      if (site && log.watch) log.watch(site)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  if (net) {
    const [speed, delay] = net.split(',').map(Number)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: delay, downloadThroughput: speed * 125, uploadThroughput: speed * 125 })
  }
  await page.goto(url + tail, { waitUntil: 'commit' })
  return page
}
const close = (page) => page.context().close()
const log = (page) => page.evaluate(() => ({ ...window.__log, watch: undefined }))
const shot = (page, name) => (out ? page.screenshot({ path: join(out, `${name}.png`) }) : undefined)
const menuUp = (page, timeout = 90000) => page.waitForFunction(() => window.__log.marks.menu, null, { timeout, polling: 50 }).then(() => true, () => false)
/** Press a menu button in the very frame it is first shown, as a hand that was already there would. */
const pressAtOnce = (page, key) =>
  page.evaluate(
    (key) =>
      new Promise((done) => {
        const look = () => {
          const button = document.querySelector(`.is-on [data-key=${key}], .is-on[data-key=${key}]`)
          if (!button) return requestAnimationFrame(look)
          button.click()
          done(Math.round(performance.now()))
        }
        look()
      }),
    key,
  )
const state = (page) => page.evaluate(() => (({ mode, busy, simple, sceneNote, toast }) => ({ mode, busy, simple, sceneNote, toast }))(window.__portfolio.app.getState()))
const modeIs = (page, mode, timeout = 60000) => page.waitForFunction((mode) => { const s = window.__portfolio?.app.getState(); return s?.mode === mode && !s.busy }, mode, { timeout, polling: 50 }).then(() => true, () => false)

const run = {
  async cold() {
    const page = await visit()
    const up = await menuUp(page)
    const before = asked.slice()
    const seen = await log(page)
    await shot(page, `menu_${width}`)
    await modeIs(page, 'home')
    await sleep(1500)
    const after = await log(page)
    const kb = (list) => Math.round(list.reduce((sum, a) => sum + a.bytes, 0) / 1024)
    check('the menu comes up', up)
    note(`name ${seen.marks.name} ms, scene ${seen.marks.scene} ms, menu ${seen.marks.menu} ms after the page was asked for`)
    note(`before the menu: ${before.length} requests, ${kb(before)} KB; in all ${asked.length}, ${kb(asked)} KB`)
    const long = (tasks) => `${tasks.length}, ${tasks.reduce((sum, t) => sum + t[1], 0)} ms in all, longest ${Math.max(0, ...tasks.map((t) => t[1]))} ms`
    note(`long tasks before the menu: ${long(seen.tasks)}; after it: ${long(after.tasks.slice(seen.tasks.length))}`)
    const moved = Math.max(...seen.boxes.flatMap((b) => b.split(' ').map((v, i) => Math.abs(v - seen.boxes[0].split(' ')[i]))))
    check('the name stands still from the first frame to the menu', moved < 0.5 && seen.shifts === 0, { boxes: seen.boxes, shift: seen.shifts })
    check('the name never fades', seen.dimmed === 0, `${seen.dimmed} frames`)
    check('the menu comes while the approach still plays', after.marks.menu < after.marks.scene + 4500, `${after.marks.menu - after.marks.scene} ms after the scene was ready`)
    const early = await page.evaluate((scene) => performance.getEntriesByType('resource').filter((e) => e.startTime < scene && /cockpit|probe|scout|freighter|station|media\/planets/.test(e.name)).map((e) => e.name.split('/').pop()), seen.marks.scene)
    check('only the home view is fetched before the loading screen lifts', early.length === 0, early)
    const twice = [...new Set(asked.map((a) => a.path))].filter((p) => asked.filter((a) => a.path === p).length > 1)
    check('nothing is fetched twice', twice.length === 0, twice)
    check('no errors', page.errors.length === 0, page.errors)
    await close(page)

    const plain = await visit('#simple')
    await plain.waitForSelector('.simple .mast')
    await sleep(800)
    check('on the plain page neither the name nor the loading screen of the 3D site shows', !(await log(plain)).plainFlash)
    await close(plain)
  },

  async press() {
    // what may not be seen: the lander off the ground before the planets are ready, the door open before the cockpit is
    const watch = (page) =>
      page.evaluate(() => {
        window.__log.watch = ({ fx, parts }) => {
          const here = parts.getState()
          if (fx.lift > 0.01 && here.system !== 'here') window.__log.held.push('took off without the planets')
          if ((fx.hatch > 0.01 || fx.cockpitPower > 0.01) && here.cockpit !== 'here') window.__log.held.push('opened the door without the cockpit')
        }
      })
    for (const [key, mode] of [['launch', 'orbit'], ['cockpit', 'cockpit']]) {
      const page = await visit()
      await page.waitForFunction(() => window.__log && window.__portfolio, null, { polling: 30 })
      await watch(page)
      const pressed = await pressAtOnce(page, key)
      await sleep(350)
      const soon = await state(page)
      check(`${key}, pressed at once: it is taken`, !(await page.locator('.menu.is-on').count()), { after: pressed, ...soon })
      await shot(page, `press_${key}_${width}_1`)
      await sleep(900)
      await shot(page, `press_${key}_${width}_2`)
      check(`${key}: it arrives`, await modeIs(page, mode), await state(page))
      const { held } = await log(page)
      check(`${key}: nothing was missing on the way`, held.length === 0, [...new Set(held)])
      await sleep(400)
      await shot(page, `press_${key}_${width}_3`)
      check(`${key}: no errors`, page.errors.length === 0, page.errors)
      await close(page)
    }
    const page = await visit()
    await pressAtOnce(page, 'simple')
    await sleep(700)
    check('one-page, pressed at once: it opens', await page.locator('.simple .mast').isVisible(), page.url())
    await page.keyboard.press('Escape')
    await sleep(900)
    check('one-page: leaving it leads to the menu, the approach is over', (await page.locator('.menu.is-on').count()) === 1, await state(page))
    await close(page)
  },

  async late() {
    const hold = (ms) => (answer) => void setTimeout(answer, ms)
    const launch = await visit('', { misbehave: [{ file: /media\/planets\//, do: hold(7000) }] })
    await pressAtOnce(launch, 'launch')
    await sleep(3800)
    const waiting = await launch.evaluate(() => ({ lift: window.__portfolio.fx.lift, engine: window.__portfolio.fx.engine, held: window.__portfolio.app.getState().held, line: document.querySelector('.toast.is-on')?.textContent }))
    check('planets on their way: the lander waits on its pad with its engine running', waiting.held && waiting.lift === 0 && waiting.engine > 0.3, waiting)
    await shot(launch, `late_launch_${width}`)
    check('and takes off when they are here', await modeIs(launch, 'orbit'), await state(launch))
    await sleep(500)
    await shot(launch, `late_orbit_${width}`)
    await close(launch)

    const cockpit = await visit('', { misbehave: [{ file: /cockpit/, do: hold(9000) }] })
    await pressAtOnce(cockpit, 'cockpit')
    await sleep(4300)
    const door = await cockpit.evaluate(() => ({ hatch: window.__portfolio.fx.hatch, held: window.__portfolio.app.getState().held, line: document.querySelector('.toast.is-on')?.textContent }))
    check('cockpit on its way: the visitor stands before a shut door', door.held && door.hatch === 0, door)
    await shot(cockpit, `late_door_${width}`)
    check('and goes in when it is here', await modeIs(cockpit, 'cockpit'), await state(cockpit))
    check('no line is left behind', (await cockpit.locator('.toast.is-on').count()) === 0)
    await close(cockpit)

    const still = await visit('', { misbehave: [{ file: /media\/planets\//, do: hold(5000) }], reducedMotion: 'reduce' })
    await pressAtOnce(still, 'launch')
    check('with less motion: the system is shown when its planets are here', (await modeIs(still, 'orbit')) && (await still.evaluate(() => window.__portfolio.parts.getState().system)) === 'here')
    await close(still)
  },

  async stuck() {
    let release = () => {}
    const stalled = await visit('', { misbehave: [{ file: /rocket\.glb/, do: (answer) => void (release = answer) }] })
    const line = (page) => page.evaluate(() => document.querySelector('.scenenote')?.textContent ?? null)
    await sleep(14000)
    check('a model that does not come: for a while the loading screen stays', (await stalled.locator('.simple').count()) === 0)
    const opened = await stalled.waitForSelector('.simple .mast', { timeout: 20000 }).then(() => true, () => false)
    await sleep(600)
    check('then the one-page view opens by itself and says why', opened && /still loading/.test((await line(stalled)) ?? ''), (await line(stalled)) ?? 'no line')
    await shot(stalled, `stuck_slow_${width}`)
    release()
    const ready = await stalled.waitForSelector('.scenenote button', { timeout: 40000 }).then(() => true, () => false)
    check('once the scene is ready the line has a way back', ready, (await line(stalled)) ?? 'no line')
    await shot(stalled, `stuck_ready_${width}`)
    if (ready) await stalled.locator('.scenenote button').click()
    check('which leads to the menu', (await menuUp(stalled, 15000)) && !(await state(stalled)).simple, await state(stalled))
    await close(stalled)

    const missing = await visit('', { misbehave: [{ file: /astronaut\.glb/, do: gone }] })
    const plain = await missing.waitForSelector('.simple .mast', { timeout: 30000 }).then(() => true, () => false)
    await sleep(600)
    check('a model that is gone: the one-page view opens and says so', plain && /could not load/.test((await line(missing)) ?? ''), (await line(missing)) ?? 'no line')
    await shot(missing, `stuck_failed_${width}`)
    rules = []
    if (plain) await missing.locator('.scenenote button').click()
    check('Try again, with the model back: the scene opens', await menuUp(missing, 60000))
    await close(missing)
  },

  async slow() {
    // three seconds between two drops, for longer than it takes to be called stuck
    const drip = async (_, res, __, file) => {
      const body = readFileSync(file)
      res.writeHead(200, { 'content-type': 'model/gltf-binary' })
      for (let i = 0; i < 9; i++) {
        res.write(body.subarray(Math.floor((i * body.length) / 9), Math.floor(((i + 1) * body.length) / 9)))
        await sleep(3000)
      }
      res.end()
    }
    const page = await visit('', { misbehave: [{ file: /rocket\.glb/, do: drip }] })
    await sleep(25000)
    check('a slow line that still brings something is left to finish', (await page.locator('.simple').count()) === 0)
    check('and the menu comes', await menuUp(page, 30000))
    await close(page)
  },

  async broken() {
    const reloads = () => asked.filter((a) => a.path === 'index.html').length
    // the page is old, its files were replaced: the second time it is asked for, the new one is there
    const once = (answer, res) => (reloads() < 2 ? gone(answer, res) : answer())
    const old = await visit('', { misbehave: [{ file: /assets\/World-/, do: once }] })
    check('the scene’s code is gone: the page is loaded again and opens', (await menuUp(old)) && reloads() === 2, `${reloads()} loads`)
    await close(old)
    const oldMain = await visit('', { misbehave: [{ file: /assets\/main-.*\.js/, do: once }] })
    check('the page’s own script is gone: the page is loaded again and opens', (await menuUp(oldMain)) && reloads() === 2, `${reloads()} loads`)
    await close(oldMain)

    const never = await visit('', { misbehave: [{ file: /assets\/World-/, do: gone }] })
    const plain = await never.waitForSelector('.simple .mast', { timeout: 30000 }).then(() => true, () => false)
    await sleep(2000)
    check('the scene’s code stays gone: loaded again once, then the one-page view', plain && reloads() === 2, `${reloads()} loads`)
    check('with a line that says so', /could not load/.test((await never.evaluate(() => document.querySelector('.scenenote')?.textContent)) ?? ''))
    await shot(never, `broken_scene_${width}`)
    await close(never)
    const words = await visit('', { misbehave: [{ file: /assets\/main-.*\.js/, do: gone }] })
    const said = await words.waitForSelector('.words', { timeout: 30000 }).then(() => true, () => false)
    await sleep(1000)
    check('the page’s own script stays gone: the portfolio in plain words, no loop', said && reloads() === 2, `${reloads()} loads`)
    await shot(words, `broken_page_${width}`)
    await close(words)
  },

  async tardy() {
    let release = () => {}
    const late = await visit('', { misbehave: [{ file: /assets\/main-.*\.js/, do: (answer) => void (release = answer) }] })
    await sleep(1500)
    await late.click('.loader__plain')
    check('the page’s own script is long in coming: a press on the one-page link is answered', await late.locator('.loader__text', { hasText: /one-page/i }).waitFor({ timeout: 5000 }).then(() => true, () => false))
    const said = await late.waitForSelector('.words', { timeout: 30000 }).then(() => true, () => false)
    check('after a while the portfolio is there in plain words', said && (await late.locator('.words a').first().isVisible()))
    await shot(late, `tardy_words_${width}`)
    release()
    check('and when it comes the page that was asked for takes their place', (await late.waitForSelector('.simple .mast', { timeout: 20000 }).then(() => true, () => false)) && (await late.locator('.words').count()) === 0)
    await close(late)

    const empty = await visit('#simple', { misbehave: [{ file: /data\/portfolio\.json/, do: () => {} }] })
    check('the content never comes: the plain words, not an empty page', await empty.waitForSelector('.words', { timeout: 30000 }).then(() => true, () => false))
    await close(empty)

    const page = await visit('', { misbehave: [{ file: /assets\/fields\.worker/, do: gone }] })
    await pressAtOnce(page, 'launch')
    check('the worker’s file is gone: the scene opens and the lander still takes off', await modeIs(page, 'orbit'), await state(page))
    const strange = () => page.evaluate(() => new Promise((done) => {
      const script = document.createElement('script')
      script.onerror = () => setTimeout(done, 500)
      script.src = 'http://localhost:9/strange.js'
      document.head.append(script)
    }))
    await strange()
    await strange()
    check('a script of somebody else’s fails: the page stays as it is', (await page.locator('.words').count()) === 0 && (await state(page)).mode === 'orbit' && asked.filter((a) => a.path === 'index.html').length === 1)
    await close(page)
  },
}

for (const part of parts.flatMap((p) => (p === 'stuck' ? ['stuck', 'slow'] : [p]))) {
  console.log(`\n${part}`)
  await run[part]()
}
await browser.close()
server.close()
server.closeAllConnections()
console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
