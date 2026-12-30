// The home menu at several window shapes: at rest, and with each button pointed at.
//   node tools/qa/menu.mjs <label> [--firefox] [--size 667x375] [--base http://localhost:5180/]
import { chromium, firefox } from 'playwright-core'
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const label = args[0] && !args[0].startsWith('--') ? args[0] : 'menu'
const base = opt('--base', 'http://localhost:5180/')
const useFirefox = args.includes('--firefox')
const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tasks', 'captures', label)
mkdirSync(out, { recursive: true })
const one = opt('--size', null)
const SIZES = one ? [one.split('x').map(Number)] : [[1920, 1080], [1366, 768], [1280, 720], [1024, 768], [844, 390], [667, 375], [390, 844], [360, 640], [320, 568]]

const browser = useFirefox
  ? await firefox.launch({ channel: 'moz-firefox', headless: true, timeout: 120000 })
  : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
let pass = 0
let fail = 0
const check = (name, ok, extra = '') => {
  ok ? pass++ : fail++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${extra}`)
}
for (const [width, height] of SIZES) {
  const tag = `${width}x${height}`
  const ctx = await browser.newContext({ viewport: { width, height } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`${base}?view=home`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__portfolio && window.__portfolio.app.getState().sceneReady && !window.__portfolio.app.getState().busy, null, { timeout: 150000 })
  await page.waitForTimeout(2200)
  await page.mouse.move(Math.round(width / 2), 4)
  const read = () =>
    page.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) } }
      const items = [...document.querySelectorAll('.menu__item')].map((el) => ({
        key: el.dataset.key,
        label: el.querySelector('.menu__label').textContent,
        font: parseFloat(getComputedStyle(el.querySelector('.menu__label')).fontSize),
        text: box(el.querySelector('.menu__label')),
        tick: box(el.querySelector('.menu__tick')),
        button: box(el),
        hint: box(el.querySelector('.menu__hint')),
        hintOpacity: +getComputedStyle(el.querySelector('.menu__hint')).opacity,
      }))
      const s = document.querySelector('.simplelink')
      return { items, simple: s ? { ...box(s), visible: getComputedStyle(s).visibility === 'visible' && +getComputedStyle(s).opacity > 0.9, font: parseFloat(getComputedStyle(s).fontSize) } : null, name: box(document.querySelector('.identity')) }
    })
  const rest = await read()
  await page.screenshot({ path: join(out, `${tag}_rest${useFirefox ? '_ff' : ''}.png`) })
  const [launch, cockpit] = rest.items
  check(`${tag}: two buttons in the menu, "Launch" and the cockpit`, rest.items.length === 2 && launch.label === 'Launch' && /cockpit/i.test(cockpit.label), rest.items.map((i) => i.label).join(' | '))
  check(`${tag}: Launch is the largest`, launch.font >= cockpit.font * 1.9, `${launch.font}px vs ${cockpit.font}px`)
  const gap = cockpit.text.y - launch.hint.b
  check(`${tag}: the cockpit button is right under it`, gap >= 0 && gap < launch.text.h * 0.9 && Math.abs(cockpit.text.x - launch.text.x) <= 3, `gap ${gap}px, left edges ${launch.text.x}/${cockpit.text.x}`)
  check(`${tag}: both hints are visible below their labels at rest`, rest.items.every((i) => i.hintOpacity > 0.95 && i.hint.y >= i.text.b && i.hint.b <= i.button.b && i.hint.b <= height && i.hint.r <= width), rest.items.map((i) => i.hint))
  check(`${tag}: buttons are tall enough to hit (40px on a touch-sized window, 32px with a mouse)`, rest.items.every((i) => i.button.h >= (width < 900 ? 40 : 32)), rest.items.map((i) => i.button.h).join(','))
  const s = rest.simple
  const clear = (a, b) => a.r <= b.x || b.r <= a.x || a.b <= b.y || b.b <= a.y
  check(`${tag}: the simple view switch is small, visible and inside the window`, !!s && s.visible && s.font < cockpit.font && s.x >= 0 && s.y >= 0 && s.r <= width && s.b <= height, JSON.stringify(s))
  check(`${tag}: it is away from the menu and the name`, !!s && rest.items.every((i) => clear(s, i.button)) && clear(s, rest.name) && Math.min(...rest.items.map((i) => Math.hypot(Math.max(0, Math.max(i.button.x - s.r, s.x - i.button.r)), Math.max(0, Math.max(i.button.y - s.b, s.y - i.button.b))))) >= 12, '')
  // The switch is bare text now, so what is behind it matters: not the ringed planet, not sunlit ground.
  if (s) {
    const words = await page.evaluate(() => { const range = document.createRange(); range.selectNodeContents(document.querySelector('.simplelink')); const r = range.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })
    // (its own style delays a change of visibility, so the delay is switched off for the capture)
    await page.evaluate(() => { const el = document.querySelector('.simplelink'); el.style.transition = 'none'; el.style.visibility = 'hidden' })
    const { data, info } = await sharp(await page.screenshot({ clip: words })).raw().toBuffer({ resolveWithObject: true })
    await page.evaluate(() => { const el = document.querySelector('.simplelink'); el.style.visibility = ''; el.style.transition = '' })
    let bright = 0
    for (let i = 0; i < data.length; i += info.channels) if (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2] > 120) bright++
    const share = bright / (info.width * info.height)
    check(`${tag}: the switch's words are on a dark part of the scene`, share < 0.15, `${(share * 100).toFixed(1)}% bright pixels behind them`)
  }
  // Where the menu stands beside the lander (in the sky, not down on the ground) it must be on dark sky:
  // with the menu hidden, hardly any pixel under its marks and labels may be bright. The lander's hull is.
  if (launch.text.b < height * 0.62 && width > height) {
    const b = rest.items.flatMap((i) => [i.text, i.tick])
    const x = Math.min(...b.map((r) => r.x))
    const y = Math.min(...b.map((r) => r.y))
    const clip = { x, y, width: Math.max(...b.map((r) => r.r)) - x, height: Math.max(...b.map((r) => r.b)) - y }
    await page.evaluate(() => { document.querySelector('.menu').style.visibility = 'hidden' })
    const { data, info } = await sharp(await page.screenshot({ clip })).raw().toBuffer({ resolveWithObject: true })
    await page.evaluate(() => { document.querySelector('.menu').style.visibility = '' })
    let bright = 0
    for (let i = 0; i < data.length; i += info.channels) if (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2] > 120) bright++
    const share = bright / (info.width * info.height)
    check(`${tag}: the menu stands on dark sky, clear of the lander`, share < 0.01, `${(share * 100).toFixed(2)}% bright pixels under it (a few stars may be)`)
  }
  if (!useFirefox || width > 500) {
    for (const item of rest.items) {
      await page.hover(`.menu__item[data-key="${item.key}"]`)
      await page.waitForTimeout(450)
      const now = await read()
      const me = now.items.find((i) => i.key === item.key)
      const other = now.items.find((i) => i.key !== item.key)
      await page.screenshot({ path: join(out, `${tag}_hover_${item.key}${useFirefox ? '_ff' : ''}.png`) })
      check(`${tag}: both hints stay visible when pointing at "${item.label}"`, me.hintOpacity > 0.95 && other.hintOpacity > 0.95)
      check(`${tag}: the hint does not move or cover anything`, now.items.every((i, k) => i.text.y === rest.items[k].text.y) && clear(me.hint, other.text) && me.hint.r <= width, JSON.stringify(me.hint))
    }
    await page.mouse.move(Math.round(width / 2), 4)
  }
  check(`${tag}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
  await ctx.close()
}
await browser.close()
console.log(`\n${pass}/${pass + fail} checks passed`)
process.exitCode = fail ? 1 : 0
