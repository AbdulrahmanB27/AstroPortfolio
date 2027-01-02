// Opens the built site in the installed Chrome, the way GitHub Pages serves it and without a graphics card:
//   npm run build && npm run smoke
// The one-page view has to open with the name, every project and a resume that can be read and downloaded, and
// the content studio has to load, with nothing failing on the way. The 3D scene is not looked at here.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { startServer } from '../tools/qa/static-server.mjs'

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const content = JSON.parse(readFileSync(join(dist, 'data', 'portfolio.json'), 'utf8'))
const plain = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase()

let failed = 0
function check(what, wrong) {
  if (wrong.length) failed++
  console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${what}${wrong.length ? `: ${wrong.join('; ')}` : ''}`)
}

const { server, url } = await startServer(dist, '/portfolio', 4191)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu'] })
try {
  const context = await browser.newContext({ viewport: { width: 1024, height: 900 }, reducedMotion: 'reduce' })
  context.setDefaultTimeout(30000)

  /** Opens a page of the site, and keeps what goes wrong on it. */
  async function open(path) {
    const page = await context.newPage()
    const errors = []
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
    page.on('pageerror', (error) => errors.push(String(error)))
    page.on('response', (answer) => answer.status() >= 400 && errors.push(`${answer.status()} ${answer.url()}`))
    await page.goto(new URL(path, url).href)
    return { page, errors }
  }

  const site = await open('#simple')
  await site.page.locator('.simple h1').waitFor()
  check('the one-page view has the name', plain(await site.page.locator('.simple h1').innerText()) === plain(content.profile.name) ? [] : ['it says something else'])
  const shown = plain(await site.page.locator('#simple-projects').innerText())
  check(`it has all ${content.projects.length} projects`, content.projects.map((p) => p.title).filter((title) => !shown.includes(plain(title))))

  const resume = site.page.locator('.simple a[href$=".pdf"]').first()
  const pdf = await context.request.get(await resume.evaluate((link) => link.href))
  check('the resume is there', pdf.ok() && (await pdf.body()).subarray(0, 5).toString() === '%PDF-' ? [] : [`${pdf.status()} ${pdf.url()}`])
  await resume.click()
  const pages = site.page.locator('dialog[open] img')
  await pages.first().waitFor()
  check('a click on it shows its pages', await pages.evaluateAll((all) => Promise.all(all.map((img) => img.decode().then(() => [], () => [img.src]))).then((broken) => broken.flat())))
  check('nothing failed on the page', site.errors)

  const studio = await open('admin/')
  await studio.page.locator('#root button').first().waitFor()
  check('the content studio loads, and nothing failed on it', studio.errors)
} finally {
  await browser.close()
  server.close()
}
process.exit(failed ? 1 : 0)
