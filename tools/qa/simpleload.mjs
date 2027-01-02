// A visitor who arrives on the simple view must not download the 3D scene.
//   npm run build && node tools/qa/simpleload.mjs
// Serves dist as GitHub Pages would, opens /#simple in a fresh browser and lists what it asked for. No model,
// no model decoder, no planet map and none of the scene's code may be among it. Then it asks for the 3D site
// and checks that the same files do arrive and the scene starts.
import { chromium } from 'playwright-core'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from './static-server.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PORT = Number(process.env.PORT ?? 4191)
const { server } = await startServer(join(root, 'dist'), '/space-portfolio', PORT)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const results = []
const check = (name, ok, extra = '') => {
  results.push(!!ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`)
}
const kb = (n) => `${Math.round(n / 1024)} KB`
const SCENE = /\.glb$|\/draco\/|\/media\/planets\/|\/textures\/|\/assets\/(World|r3f|fields|pixels)[.-]/

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const got = []
page.on('response', async (r) => {
  const body = await r.body().catch(() => null)
  got.push({ url: new URL(r.url()).pathname.replace('/space-portfolio', ''), bytes: body ? body.length : 0 })
})
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(`http://localhost:${PORT}/space-portfolio/#simple`)
await page.waitForSelector('.simple', { timeout: 20000 })
await page.waitForLoadState('networkidle')
await page.waitForTimeout(2500)
const cold = got.slice()
const sceneFiles = cold.filter((g) => SCENE.test(g.url))
const total = cold.reduce((n, g) => n + g.bytes, 0)
check('simple view: nothing of the 3D scene is downloaded', sceneFiles.length === 0, sceneFiles.map((g) => g.url))
check('simple view: no canvas', (await page.locator('canvas').count()) === 0)
console.log(`      ${cold.length} files, ${kb(total)} in all; scripts: ${cold.filter((g) => /\.js$/.test(g.url)).map((g) => `${g.url.split('/').pop()} ${kb(g.bytes)}`).join(', ')}`)

await page.locator('.simple__close').first().click()
await page.waitForFunction(() => document.querySelector('canvas') !== null, null, { timeout: 30000 })
await page.waitForSelector('.menu.is-on', { timeout: 60000 })
const later = got.slice(cold.length).filter((g) => SCENE.test(g.url))
check('3D asked for: the scene downloads and starts', later.some((g) => /\.glb$/.test(g.url)) && later.some((g) => /World-/.test(g.url)), `${later.length} files, ${kb(later.reduce((n, g) => n + g.bytes, 0))}`)
check('no console errors', errors.length === 0, errors)

await browser.close()
server.close()
const failed = results.filter((r) => !r).length
console.log(`${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
