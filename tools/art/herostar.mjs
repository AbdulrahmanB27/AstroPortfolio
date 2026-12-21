// The simple view's star, drawn by the 3D scene's own star (src/world/StarBody.tsx), so the star is one star in
// both views.
//   node tools/art/herostar.mjs [--base http://localhost:5180/] [--time 40]     (the dev server must be running)
// Writes public/media/site/hero-sun*.webp at the four sizes the header asks for. The disc takes 0.8 of the
// picture's width and nothing is drawn beyond 1.122 radii (0.449 of the width), as the header is measured from.
// The star is drawn on black and its light is turned into see-through colour, so it lies on the page as light.
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const base = opt('--base', 'http://localhost:5180/')
const time = opt('--time', '40')
const EDGE = 1.122
const QUALITY = { 1800: 50, 1200: 66, 840: 66, 560: 66 }
const NAMES = { 1800: 'hero-sun-1800.webp', 1200: 'hero-sun.webp', 840: 'hero-sun-840.webp', 560: 'hero-sun-560.webp' }

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 800, height: 800 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('/favicon.ico') && errors.push(`${r.status()} ${r.url()}`))
await page.goto(new URL(`tools/art/herostar.html?time=${time}`, base).href, { waitUntil: 'load' })
await page.waitForFunction(() => window.__heroStar, null, { timeout: 120000 }).catch(() => {})
const pictures = await page.evaluate(() => window.__heroStar)
await browser.close()
if (!pictures?.length || errors.length) {
  console.error('hero star: not drawn', errors.slice(0, 5))
  process.exit(1)
}

for (const { width, png } of pictures) {
  const { data, info } = await sharp(Buffer.from(png.split(',')[1], 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const out = Buffer.alloc(info.width * info.height * 4)
  const c = info.width / 2
  const radius = info.width * 0.4
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 3
      const o = (y * info.width + x) * 4
      const r = Math.hypot(x + 0.5 - c, y + 0.5 - c) / radius
      // inside the disc the star is solid; outside, its glow is light laid on the page, gone by the edge
      const fade = r <= 1 ? 1 : Math.max(0, 1 - (r - 1) / (EDGE - 1)) ** 2
      const lum = Math.max(data[i], data[i + 1], data[i + 2])
      const a = r <= 1 ? 255 : lum * fade
      const k = r <= 1 || lum === 0 ? 1 : 255 / lum
      out[o] = Math.min(255, data[i] * k)
      out[o + 1] = Math.min(255, data[i + 1] * k)
      out[o + 2] = Math.min(255, data[i + 2] * k)
      out[o + 3] = Math.round(a)
    }
  }
  const file = await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } })
    .webp({ quality: QUALITY[width], alphaQuality: 80, effort: 6, smartSubsample: true })
    .toFile(join(root, 'public', 'media', 'site', NAMES[width]))
  console.log(`${NAMES[width]} ${file.width}px ${(file.size / 1024).toFixed(0)} KB`)
}
