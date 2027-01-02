// A browser that cannot draw the 3D scene must get the simple view, not an empty page.
//   node tools/qa/no3d.mjs <label> [--firefox] [--base http://localhost:5180/]
// Three visitors are played:
//   none     the browser has no WebGL at all (an old machine, hardware acceleration switched off)
//   refused  the browser offers WebGL 2 but refuses the scene its context when it asks for one
//   normal   3D works: the site opens in 3D and the simple view keeps its way back
import { chromium, firefox } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const label = args[0] && !args[0].startsWith('--') ? args[0] : 'no3d'
const base = opt('--base', 'http://localhost:5180/')
const useFirefox = args.includes('--firefox')
const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tasks', 'captures', label)
mkdirSync(out, { recursive: true })

let browser
for (let i = 0; i < 3 && !browser; i++) {
  try {
    browser = useFirefox
      ? await firefox.launch({ channel: 'moz-firefox', headless: true, timeout: 120000 })
      : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
  } catch {
    console.log('launch failed, trying again')
  }
}
const results = []
const check = (name, ok, extra = '') => {
  results.push(!!ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`)
}

/** Takes 3D away from the page before any of its scripts run. */
const TAKE_AWAY = {
  none: () => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return /webgl/i.test(String(type)) ? null : real.call(this, type, ...rest)
    }
  },
  // the site's own test (no options) is answered; the scene's request (with options) is refused
  refused: () => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return /webgl/i.test(String(type)) && rest.length ? null : real.call(this, type, ...rest)
    }
  },
}

const read = (page) =>
  page.evaluate(() => {
    const simple = document.querySelector('.simple')
    const box = simple?.getBoundingClientRect()
    const name = document.querySelector('.mast h1')
    const resume = document.querySelector('.mast__actions a')
    return {
      simple: !!simple && box.width >= innerWidth - 1 && box.height >= innerHeight - 1,
      name: name ? name.textContent.trim().length > 0 && name.getBoundingClientRect().bottom < innerHeight : false,
      resumeOnFirstScreen: resume ? resume.getBoundingClientRect().bottom < innerHeight : false,
      projects: document.querySelectorAll('.simple .chart__planet, .simple .plist__row').length,
      canvas: document.querySelectorAll('canvas').length,
      wayBack: document.querySelectorAll('.simple__close, .simple__foot button').length,
      notes: [...document.querySelectorAll('.simple__foot p, .scenenote')].map((p) => p.firstChild.textContent).filter((line) => /3D/.test(line)),
      hash: location.hash,
      text: document.body.innerText.trim().length,
    }
  })

for (const [w, h] of [
  [1366, 768],
  [390, 844],
]) {
  const tag = `${w}x${h}`
  for (const kind of ['none', 'refused']) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } })
    await ctx.addInitScript(TAKE_AWAY[kind])
    const page = await ctx.newPage()
    const thrown = []
    page.on('pageerror', (e) => thrown.push(String(e).slice(0, 160)))
    const errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))
    await page.goto(base, { waitUntil: 'load', timeout: 120000 })
    await page.waitForSelector('.simple', { timeout: 60000 }).catch(() => {})
    await page.waitForTimeout(1200)
    const s = await read(page)
    await page.screenshot({ path: join(out, `${kind}_${tag}.png`) })
    check(`${tag} ${kind}: the visitor gets the simple view, filling the window`, s.simple, s)
    check(`${tag} ${kind}: the name and the resume button are on the first screen`, s.name && s.resumeOnFirstScreen)
    check(`${tag} ${kind}: every project is there`, s.projects >= 5, `${s.projects}`)
    check(`${tag} ${kind}: no 3D canvas is left in the page`, s.canvas === 0, `${s.canvas}`)
    check(`${tag} ${kind}: no button offers a 3D site that cannot run`, s.wayBack === 0, `${s.wayBack}`)
    check(`${tag} ${kind}: the page says why, in one line`, s.notes.length === 1, s.notes)
    check(`${tag} ${kind}: the address is left alone (it may be passed on to a browser that can draw)`, s.hash === '', s.hash)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    const after = await read(page)
    check(`${tag} ${kind}: Escape does not close the only page there is`, after.simple && after.text > 400)
    // with no WebGL at all the scene is never started, so nothing may be thrown or logged
    if (kind === 'none') check(`${tag} none: nothing is thrown and no error is logged`, thrown.length === 0 && errors.length === 0, [...thrown, ...errors].slice(0, 2).join(' | '))
    await ctx.close()
  }
}

// a browser that can draw: the 3D site, and the simple view keeps its way back
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  const page = await ctx.newPage()
  await page.goto(`${base}?view=home`, { waitUntil: 'load', timeout: 120000 })
  await page.waitForFunction(() => window.__portfolio && window.__portfolio.app.getState().sceneReady, null, { timeout: 120000 })
  const st = await page.evaluate(() => ({ no3d: window.__portfolio.app.getState().no3d, simple: window.__portfolio.app.getState().simple, canvas: document.querySelectorAll('canvas').length }))
  check('normal: the site opens in 3D', st.no3d === false && st.simple === false && st.canvas === 1, st)
  await page.goto(`${base}#simple`, { waitUntil: 'load', timeout: 120000 })
  await page.reload({ waitUntil: 'load' })
  await page.waitForSelector('.simple', { timeout: 60000 })
  const s = await read(page)
  check('normal: the simple view offers the way back to the 3D site, twice', s.wayBack === 2, `${s.wayBack}`)
  await ctx.close()
}

await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
