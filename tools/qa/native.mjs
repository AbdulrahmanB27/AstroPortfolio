// A visible browser window at the screen's OWN pixel density, loaded several times the way a visitor arrives.
// Every other script here runs at 1x (a fixed viewport makes the driver force a pixel ratio of 1), so on a
// high-density screen they never enter the path a real visitor is on: a larger canvas, no MSAA at first, and
// resolution scaling that steps down and switches MSAA on while the page is running.
//   node tools/qa/native.mjs <label> [--firefox] [--runs 4] [--each 14] [--query "debug=title"]
// Logs every change of render size and saves the browser's screenshot after each settle. To see what the
// compositor really shows (a browser's own screenshot can differ), capture the screen while this runs.
import { chromium, firefox } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const label = args[0] && !args[0].startsWith('--') ? args[0] : 'native'
const base = opt('--base', 'http://localhost:5180/')
const runs = Number(opt('--runs', '4'))
const each = Number(opt('--each', '14'))
const query = opt('--query', 'debug=title')
const useFirefox = args.includes('--firefox')
const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tasks', 'captures', label)
mkdirSync(out, { recursive: true })

let browser
for (let i = 0; i < 3 && !browser; i++) {
  try {
    browser = useFirefox
      ? await firefox.launch({ channel: 'moz-firefox', headless: false, timeout: 120000 })
      : await chromium.launch({ channel: 'chrome', headless: false, args: ['--start-maximized'] })
  } catch {
    console.log('launch failed, trying again')
  }
}
// viewport: null = no emulation: the window's real size and the screen's real pixel ratio
const page = await (await browser.newContext({ viewport: null })).newPage()
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 240)))
page.on('pageerror', (e) => errors.push(String(e).slice(0, 240)))
const t0 = Date.now()
const stamp = () => `${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s`
for (let r = 1; r <= runs; r++) {
  await page.goto(`${base}?${query}`, { waitUntil: 'load', timeout: 120000 })
  const start = Date.now()
  let last = ''
  let skipped = false
  while (Date.now() - start < each * 1000) {
    await page.waitForTimeout(400)
    const now = await page
      .evaluate(() => {
        const c = document.querySelector('canvas')
        const s = window.__portfolio ? window.__portfolio.app.getState() : null
        return `render ${c ? c.width + 'x' + c.height : '-'}  window ${innerWidth}x${innerHeight}  screen ratio ${devicePixelRatio}  ${s ? s.mode : ''}`
      })
      .catch(() => '')
    // odd runs skip the opening early, even runs let more of it play
    if (!skipped && Date.now() - start > (r % 2 ? 1500 : 5500) && / intro$/.test(now)) {
      await page.keyboard.press('Escape')
      skipped = true
    }
    if (now && now !== last) console.log(stamp(), `run ${r}`, now)
    last = now
  }
  await page.screenshot({ path: join(out, `run${r}${useFirefox ? '_ff' : ''}.png`) })
}
console.log(errors.length ? `console errors: ${errors.slice(0, 5).join(' | ')}` : 'no console errors')
await browser.close()
process.exitCode = errors.length ? 1 : 0
