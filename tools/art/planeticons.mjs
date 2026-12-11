// The projects' planets as pictures for the simple view, drawn by the 3D scene's own planet material, so a
// project has the same planet in both views.
//   node tools/art/planeticons.mjs [--base http://localhost:5180/]     (the dev server must be running)
// Writes public/media/site/planets.webp, one planet to a cell in the content's order, and
// src/ui/simple/planetPictures.json, which says whose look is in which cell. A planet whose type, seed or
// colours have changed since has no cell, and the simple view draws it flat in its colours until this is run
// again.
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'http://localhost:5180/'
const CELL = 192 // a planet is shown at most about 130 px wide, on screens up to twice as dense

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 800, height: 800 } })
const errors = []
page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('/favicon.ico') && errors.push(`${r.status()} ${r.url()}`))
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(new URL('tools/art/planeticons.html', base).href, { waitUntil: 'load' })
await page.waitForFunction(() => window.__planetPictures, null, { timeout: 120000 }).catch(() => {})
const pictures = await page.evaluate(() => window.__planetPictures)
await browser.close()
if (!pictures?.length || errors.length) {
  console.error('planet pictures: not drawn', errors.slice(0, 5))
  process.exit(1)
}

const cells = await Promise.all(pictures.map(({ png }) => sharp(Buffer.from(png.split(',')[1], 'base64')).resize(CELL, CELL, { kernel: 'lanczos3' }).png().toBuffer()))
const sheet = await sharp({ create: { width: CELL * cells.length, height: CELL, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(cells.map((input, i) => ({ input, left: i * CELL, top: 0 })))
  .webp({ quality: 88, alphaQuality: 100, effort: 6 })
  .toBuffer()
writeFileSync(join(root, 'public', 'media', 'site', 'planets.webp'), sheet)
// the address changes with the picture, so a browser never lays new cells over an old sheet
const version = createHash('sha256').update(sheet).digest('hex').slice(0, 8)
writeFileSync(join(root, 'src', 'ui', 'simple', 'planetPictures.json'), `${JSON.stringify({ sheet: `media/site/planets.webp?v=${version}`, looks: pictures.map((p) => p.look) }, null, 2)}\n`)
console.log(`planet pictures: ${cells.length} planets, ${sheet.length} bytes`)
