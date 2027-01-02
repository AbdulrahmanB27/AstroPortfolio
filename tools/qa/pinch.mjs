// After a pinch the fingers never lift together. The one that is left behind must not turn the system.
//   node tools/qa/pinch.mjs [behind|other] [--base http://localhost:5180/]
// Two parts of a minute or so each, which can run side by side (neither named: both):
//   behind   a pinch each way, each finger lifting first
//   other    a third finger, a pinch on a label, the mouse and its wheel, and one finger alone
// Real touch events on a phone's screen, in Chrome (the installed Firefox cannot be sent touches). It needs the
// test handle only to read the view's turn, tilt and zoom; ?view=orbit brings it.
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'http://localhost:5180/'
const wanted = (part) => args.includes(part) || !['behind', 'other'].some((p) => args.includes(p))
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
const page = await ctx.newPage()
const cdp = await ctx.newCDPSession(page)
const results = []
const check = (name, ok, extra = '') => {
  results.push(!!ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(extra)}`)
}

// (touchStart and touchMove name the fingers that are down, touchEnd the ones that lift; none named is all of them)
const touch = (type, fingers) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers.map(([id, x, y]) => ({ id, x, y, radiusX: 5, radiusY: 5, force: 1 })) })
const view = () => page.evaluate(() => { const { rig, app } = window.__portfolio; return { mode: app.getState().mode, turn: +rig.orbitAz.toFixed(2), tilt: +rig.orbitEl.toFixed(2), zoom: +rig.orbitZoom.toFixed(3) } })
const moved = (a, b) => ({ turn: +(b.turn - a.turn).toFixed(2), tilt: +(b.tilt - a.tilt).toFixed(2), zoom: +(b.zoom - a.zoom).toFixed(3) })
const fresh = async () => {
  await page.goto(`${base}?view=orbit`)
  await page.waitForFunction(() => window.__portfolio?.app.getState().mode === 'orbit', null, { timeout: 60000 })
  await page.waitForTimeout(1200)
}
/** Moves fingers from one set of places to another, as a hand does. */
const glide = async (from, to, steps = 12) => {
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', from.map(([id, x, y], n) => [id, x + ((to[n][1] - x) * i) / steps, y + ((to[n][2] - y) * i) / steps]))
    await page.waitForTimeout(16)
  }
}

// two places of open sky, and where the fingers end
const NEAR = [[0, 150, 190], [1, 250, 330]]
const FAR = [[0, 90, 110], [1, 310, 410]]
const PINCHES = [
  ['opening, the second finger lifts first', NEAR, FAR, 0],
  ['opening, the first finger lifts first', NEAR, FAR, 1],
  ['closing, the second finger lifts first', FAR, NEAR, 0],
  ['closing, the first finger lifts first', FAR, NEAR, 1],
]
await fresh()
if (wanted('behind')) for (const [name, from, to, stays] of PINCHES) {
  await page.reload()
  await page.waitForFunction(() => window.__portfolio?.app.getState().mode === 'orbit', null, { timeout: 60000 })
  await page.waitForTimeout(900)
  const start = await view()
  await touch('touchStart', [from[0]])
  await page.waitForTimeout(40)
  await touch('touchStart', from)
  await page.waitForTimeout(40)
  await glide(from, to)
  await page.waitForTimeout(900)
  const held = await view()
  const pinched = moved(start, held)
  check(`${name}: the pinch zooms and does not turn`, Math.abs(pinched.zoom) > 0.1 && Math.abs(pinched.turn) < 0.5 && Math.abs(pinched.tilt) < 0.5, pinched)
  const left = to[stays]
  await touch('touchEnd', [to[1 - stays]])
  await page.waitForTimeout(50)
  // the finger that is left slips a pixel or two as it goes
  await touch('touchMove', [[left[0], left[1] + 2, left[2] - 1]])
  await page.waitForTimeout(900)
  const slipped = moved(held, await view())
  check(`${name}: the finger left behind slips, and the view stays`, Math.abs(slipped.turn) < 1 && Math.abs(slipped.tilt) < 1 && Math.abs(slipped.zoom) < 0.01, slipped)
  // ...and if it goes on to drag, the system turns with it from there
  const now = [[left[0], left[1] + 2, left[2] - 1]]
  const way = left[1] > 200 ? -40 : 40
  await glide(now, [[left[0], left[1] + 2 + way, left[2] - 1]])
  await page.waitForTimeout(900)
  const dragged = moved(held, await view())
  check(`${name}: and a drag with it turns the system by as much as it moves`, Math.abs(dragged.turn + way * 0.22) < 1.5 && Math.abs(dragged.tilt) < 1, dragged)
  await touch('touchEnd', [])
  await page.waitForTimeout(200)
  check(`${name}: nothing was opened by it`, (await view()).mode === 'orbit')
}

// a third finger joins and leaves: the two that stay go on with their pinch, from where they are
if (wanted('other')) {
  const before = await view()
  await touch('touchStart', NEAR)
  await touch('touchStart', [...NEAR, [2, 200, 480]])
  await glide([...NEAR, [2, 200, 480]], [...NEAR, [2, 120, 470]])
  await touch('touchEnd', [[2, 120, 470]])
  await touch('touchMove', NEAR.map(([id, x, y]) => [id, x + 1, y]))
  await page.waitForTimeout(900)
  const m = moved(before, await view())
  check('a third finger that comes and goes moves nothing', Math.abs(m.turn) < 1 && Math.abs(m.tilt) < 1 && Math.abs(m.zoom) < 0.02, m)
  await touch('touchEnd', [])
}

// a pinch is a pinch wherever its fingers land, a planet's label included
if (wanted('other')) {
  await fresh()
  const label = await page.evaluate(() => {
    for (const el of document.querySelectorAll('.plabel')) {
      const r = el.getBoundingClientRect()
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
      if (getComputedStyle(el).opacity !== '1' || y < 150 || y > 400 || document.elementFromPoint(x, y)?.closest('.plabel') !== el) continue
      // ...and open sky some way off for the other finger
      for (const [dx, dy] of [[110, 50], [-110, 50], [110, -50], [-110, -50], [90, 90], [-90, 90]])
        if (document.elementFromPoint(x + dx, y + dy)?.tagName === 'CANVAS') return { at: [x, y], dx, dy }
    }
    return null
  })
  const before = await view()
  const { at, dx, dy } = label
  const from = [[0, ...at], [1, at[0] + dx, at[1] + dy]]
  const to = [[0, at[0] - dx * 0.25, at[1] - dy * 0.25], [1, at[0] + dx * 1.25, at[1] + dy * 1.25]]
  await touch('touchStart', [from[0]])
  await page.waitForTimeout(40)
  await touch('touchStart', from)
  await glide(from, to)
  await page.waitForTimeout(900)
  const m = moved(before, await view())
  check('a pinch with a finger on a label zooms and does not turn', m.zoom < -0.1 && Math.abs(m.turn) < 0.5, m)
  await touch('touchEnd', [])
  await page.waitForTimeout(700)
  check('...and opens nothing, and does not zoom the page', (await view()).mode === 'orbit' && (await page.evaluate(() => visualViewport.scale)) === 1)
}

// with a mouse: a drag that begins on a label turns the system and does not open it; a plain click does
if (wanted('other')) {
  const desk = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await desk.goto(`${base}?view=orbit`)
  await desk.waitForSelector('.labels.is-on', { timeout: 60000 })
  await desk.waitForTimeout(1200)
  const now = () => desk.evaluate(() => { const { rig, app } = window.__portfolio; const s = app.getState(); return { mode: s.mode, busy: s.busy, turn: +rig.orbitAz.toFixed(2), zoom: +rig.orbitZoom.toFixed(2) } })
  const label = desk.locator('.plabel:not([data-id="__home"])').first()
  const box = await label.boundingBox()
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  const before = await now()
  await desk.mouse.move(x, y)
  await desk.mouse.down()
  await desk.mouse.move(x + 30, y + 2, { steps: 6 })
  await desk.mouse.move(x + 8, y + 2, { steps: 6 })
  await desk.mouse.up()
  await desk.waitForTimeout(700)
  const after = await now()
  check('mouse: a drag from a label turns the system and opens nothing', after.mode === 'orbit' && !after.busy && Math.abs(after.turn - before.turn + 1.76) < 0.5, { before, after })
  await desk.mouse.wheel(0, -200)
  await desk.waitForTimeout(700)
  const wheeled = await now()
  check('mouse: the wheel zooms with the pointer on a label', wheeled.zoom < after.zoom - 0.1, { before: after.zoom, after: wheeled.zoom })
  await label.click()
  await desk.waitForTimeout(2600)
  check('mouse: a click on it opens it', (await now()).mode === 'project', await now())
  await desk.close()
}

// one finger alone still does what it did: a drag turns, a tap on a planet opens it
if (wanted('other')) {
  await fresh()
  const before = await view()
  await touch('touchStart', [[0, 120, 150]])
  await glide([[0, 120, 150]], [[0, 200, 150]])
  await touch('touchEnd', [])
  await page.waitForTimeout(900)
  const m = moved(before, await view())
  check('one finger turns the system', Math.abs(m.turn + 17.6) < 2, m)
  const planet = await page.evaluate(() => {
    const { screenDiscs } = window.__portfolio
    for (const [id, d] of screenDiscs) {
      if (id.startsWith('__') || d.x < 20 || d.x > 370 || d.y < 80 || d.y > 480) continue
      if (document.elementFromPoint(d.x, d.y)?.tagName === 'CANVAS') return { id, x: d.x, y: d.y }
    }
    return null
  })
  await touch('touchStart', [[0, planet.x, planet.y]])
  await page.waitForTimeout(40)
  await touch('touchEnd', [])
  await page.waitForTimeout(2600)
  const opened = await page.evaluate(() => { const s = window.__portfolio.app.getState(); return { mode: s.mode, project: s.projectId } })
  check('a tap on a planet opens it', opened.mode === 'project' && opened.project === planet.id, { planet: planet.id, ...opened })
}

await browser.close()
const failed = results.filter((r) => !r).length
console.log(`${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
