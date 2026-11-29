// A pixel that is not a finite number must not spread. The glow's blur turns one such pixel into a black
// block hundreds of pixels wide; which shader produces one depends on the graphics chip, so the frame has to
// survive it wherever it comes from.
//   node tools/qa/badpixel.mjs <label> [--base http://localhost:5180/]
// `?debug=badpx` puts a few broken pixels in the middle of the view and `?debug=hdrscan` counts them. The test
// checks that they are really there, and that the picture around them is the same as without them. It also
// checks that the scene itself has none, in every view.
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const label = args[0] && !args[0].startsWith('--') ? args[0] : 'badpixel'
const base = opt('--base', 'http://localhost:5180/')
const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tasks', 'captures', label)
mkdirSync(out, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
const results = []
const check = (name, ok, extra = '') => {
  results.push(!!ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${extra}`)
}

/** Loads a view with a frozen clock, waits for the scan, returns the scan and a screenshot. */
async function look(page, query, file) {
  await page.goto(`${base}?${query}`, { waitUntil: 'load', timeout: 120000 })
  await page.waitForFunction(() => window.__hdrscan && window.__hdrscan.scans >= 3, null, { timeout: 120000 })
  const scan = await page.evaluate(() => window.__hdrscan)
  // the readout is for people; it is not part of the picture being compared
  await page.addStyleTag({ content: 'body > pre { display: none !important }' })
  const png = await page.screenshot({ path: join(out, file) })
  return { scan, png }
}

/** Share of pixels that are pure black, and the largest difference between two pictures outside a small box. */
async function compare(a, b, hole) {
  const [ra, rb] = await Promise.all([a, b].map((p) => sharp(p).removeAlpha().raw().toBuffer({ resolveWithObject: true })))
  const { width, height } = ra.info
  let black = 0
  let differing = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3
      if (rb.data[i] + rb.data[i + 1] + rb.data[i + 2] === 0) black++
      if (x >= hole[0] && x <= hole[2] && y >= hole[1] && y <= hole[3]) continue
      const d = Math.abs(ra.data[i] - rb.data[i]) + Math.abs(ra.data[i + 1] - rb.data[i + 1]) + Math.abs(ra.data[i + 2] - rb.data[i + 2])
      if (d > 60) differing++
    }
  }
  return { black: black / (width * height), differing: differing / (width * height) }
}

for (const [w, h] of [
  [1863, 916],
  [1280, 720],
  [390, 844],
]) {
  const page = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage()
  const tag = `${w}x${h}`
  // t=4 freezes the clock and bare=1 hides the page's text (it fades in on its own clock), so the two
  // pictures differ only by the broken pixels
  const clean = await look(page, 'view=home&t=4&bare=1&debug=hdrscan', `clean_${tag}.png`)
  const broken = await look(page, 'view=home&t=4&bare=1&debug=hdrscan,badpx', `broken_${tag}.png`)
  check(`${tag}: the home scene itself has no broken pixel`, clean.scan.bad === 0, JSON.stringify(clean.scan.worst))
  const box = broken.scan.last.box
  check(`${tag}: the test pixels are really broken`, broken.scan.bad > 0 && !!box, JSON.stringify(broken.scan.last))
  if (box) {
    const pad = 6
    const { black, differing } = await compare(clean.png, broken.png, [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad])
    check(`${tag}: they do not spread (the picture round them is unchanged)`, differing < 0.0005, `${(differing * 100).toFixed(3)}% of the frame differs`)
    check(`${tag}: no black block`, black < 0.01, `${(black * 100).toFixed(2)}% pure black`)
  }
  await page.context().close()
}

// every other view: the scene must be finite everywhere
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
for (const q of ['view=orbit', 'view=project', 'view=cockpit', 'view=launch&t=3', 'view=launch&t=7', 'view=return&t=2', 'view=intro&t=2']) {
  const { scan } = await look(page, `${q}&debug=hdrscan`, `scan_${q.replace(/[^a-z0-9]+/g, '_')}.png`)
  check(`${q}: no broken pixel`, scan.bad === 0, JSON.stringify(scan.worst ?? scan.last))
}
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
