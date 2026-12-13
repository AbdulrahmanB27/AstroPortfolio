// Pictures of this site taken from the site itself, so they cannot show a design it no longer has:
// the two pictures of the AstroPortfolio project, and the picture a link to the site is previewed with.
//   node tools/art/sitepictures.mjs [--base http://localhost:5180/] [--out <folder>]   (the dev server must be running)
// Writes public/media/projects/astroportfolio-home.webp and astroportfolio-system.webp (the 3D home and the
// system view, 1200 by 750) and public/media/site/share.jpg (the simple view's header, 1200 by 630). With
// --out the pictures go to that folder instead, to be looked at first.
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback)
const base = flag('--base', 'http://localhost:5180/')
const out = flag('--out', null)
const file = (inRepo) => {
  const path = out ? join(out, inRepo.split('/').pop()) : join(root, inRepo)
  mkdirSync(dirname(path), { recursive: true })
  return path
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
const errors = []
/**
 * One view of the site in a window of a given size, drawn at twice the size so the picture is crisp when it is
 * scaled down. `part` takes one element of the page in place of the window; `hide` is CSS for what a picture
 * leaves out.
 */
const take = async ({ query, ready, width, height, settle, part, hide }) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(base + query)
  await page.waitForSelector(ready, { timeout: 90000 })
  await page.evaluate(() => document.fonts.ready)
  if (hide) await page.addStyleTag({ content: `${hide} { visibility: hidden !important }` })
  await page.waitForTimeout(settle)
  const shot = part ? await page.locator(part).screenshot() : await page.screenshot({ clip: { x: 0, y: 0, width, height } })
  await page.close()
  return sharp(shot)
}

const home = await take({ query: '?view=home&t=6', ready: '.menu.is-on', width: 1200, height: 750, settle: 2500 })
await home.resize(1200, 750).webp({ quality: 84 }).toFile(file('public/media/projects/astroportfolio-home.webp'))
const system = await take({ query: '?view=orbit&t=6', ready: '.labels.is-on', width: 1200, height: 750, settle: 2500 })
await system.resize(1200, 750).webp({ quality: 84 }).toFile(file('public/media/projects/astroportfolio-system.webp'))
// the link preview: the simple view's header alone, in a window tall enough for it to be the shape of a card.
// The bar and the two buttons are left out: nothing in a preview can be pressed.
const share = await take({ query: '#simple', ready: '.simple .mast', width: 1200, height: 1260, settle: 1500, part: '.mast', hide: '.simple__bar, .mast__actions' })
await share.resize(1200, 630, { fit: 'cover', position: 'left top' }).jpeg({ quality: 86, mozjpeg: true }).toFile(file('public/media/site/share.jpg'))

await browser.close()
if (errors.length) {
  console.error('site pictures: the site reported errors while they were taken', errors.slice(0, 5))
  process.exit(1)
}
console.log('site pictures written', out ? `to ${out}` : 'to public/media')
