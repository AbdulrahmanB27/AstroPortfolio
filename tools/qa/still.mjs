// A still of the 3D scene, saved as a web image (used for the simple view's header).
//   node tools/qa/still.mjs "view=home&bare=1&t=6" public/media/site/home-still.webp [--size 2400x1000] [--width 2000] [--quality 80]
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const [query, out] = args
if (!query || !out) throw new Error('usage: still.mjs "<query>" <out.webp> [--size WxH] [--width N] [--quality Q]')
const [width, height] = opt('--size', '2400x1000').split('x').map(Number)
const base = opt('--base', 'http://localhost:5180/')
mkdirSync(dirname(out), { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(`${base}?${query}`, { waitUntil: 'load' })
await page.waitForFunction(() => window.__portfolio && window.__portfolio.app.getState().sceneReady, null, { timeout: 150000 })
await page.waitForTimeout(2500)
const png = await page.screenshot({ type: 'png' })
await browser.close()
const info = await sharp(png).resize(Number(opt('--width', String(width)))).webp({ quality: Number(opt('--quality', '80')) }).toFile(out)
console.log(JSON.stringify({ out, width: info.width, height: info.height, kb: Math.round(info.size / 1024), errors }))
