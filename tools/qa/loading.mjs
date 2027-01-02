// While the 3D scene is still loading, the way to the one-page portfolio is offered, can be pressed, and leads back.
//   node tools/qa/loading.mjs [outdir] [--base http://localhost:5180/]     (pictures are kept only with an outdir)

import { chromium } from 'playwright-core'
const args = process.argv.slice(2)
const base = args.includes('--base') ? args.splice(args.indexOf('--base'), 2)[1] : 'http://localhost:5180/'
const out = args[0]
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
let failed = 0
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${extra}`) }
for (const [w, h, touch] of [[1440, 900, false], [390, 844, true]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, isMobile: touch, hasTouch: touch })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  // the models arrive late, as on a slow line
  await page.route('**/*.glb', async (route) => { await new Promise((r) => setTimeout(r, 6000)); await route.continue().catch(() => {}) })
  await page.goto(base)
  await page.waitForTimeout(2500)
  const link = page.locator('.loader__plain')
  const seen = await link.isVisible().catch(() => false)
  const box = seen ? await link.boundingBox() : null
  check(`${w}x${h}: the loading screen offers the one-page portfolio`, seen && box && box.y + box.height <= h && box.x >= 0 && box.x + box.width <= w, JSON.stringify({ text: seen ? (await link.innerText()).trim() : '', box }))
  if (out) await page.screenshot({ path: `${out}/loader_${w}.png` })
  if (seen) {
    touch ? await link.tap() : await link.click()
    await page.waitForTimeout(1500)
    check(`${w}x${h}: it opens the one-page portfolio at its address`, (await page.locator('.simple .mast').isVisible()) && page.url().endsWith('#simple'), page.url().replace(base, '/'))
    if (out) await page.screenshot({ path: `${out}/loader_${w}_plain.png` })
    // and back to the scene once it has loaded: the menu comes up
    await page.keyboard.press('Escape')
    const menu = await page.waitForSelector('.menu.is-on', { timeout: 60000 }).then(() => true, () => false)
    check(`${w}x${h}: leaving it brings up the scene's menu`, menu)
    const gone = await page.evaluate(() => { const l = document.querySelector('.loader__plain'); return !l || !l.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || l.tabIndex === -1 })
    check(`${w}x${h}: the loading screen's link is gone with the loading screen`, gone)
  }
  check(`${w}x${h}: no errors`, errors.length === 0, JSON.stringify(errors.slice(0, 3)))
  await page.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
