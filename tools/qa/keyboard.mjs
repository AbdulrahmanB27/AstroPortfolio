// The keyboard must only ever stand on something the visitor can see, and must go where the visitor went.
//   node tools/qa/keyboard.mjs [--base http://localhost:5180/]
// 1. Every state of the 3D site: Tab right round the page, and each stop is a control that is on screen.
// 2. The cockpit's tabs: an arrow key chooses the next tab and the keyboard stands on it.
/// 3. The simple view: a section link moves the keyboard to that section, so the next Tab is the first control
//    in it or after it, never the bar's next link.
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'http://localhost:5180/'
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const results = []
const check = (name, ok, extra = '') => {
  results.push(!!ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`)
}
const open = async (query, ready) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(base + query)
  await page.waitForSelector(ready, { timeout: 60000 })
  await page.waitForTimeout(1200)
  return page
}
/** Tabs until the keyboard is back where it began (or 60 stops) and says what each stop was. */
const walk = async (page) => {
  const stops = []
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const r = el.getBoundingClientRect()
      const seen = el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight
      return { what: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 28)}"`, seen }
    })
    if (!stop) break
    if (stops.length && stop.what === stops[0].what) break
    stops.push(stop)
  }
  return stops
}

for (const [name, query, ready] of [
  ['home', '?view=home', '.menu.is-on'],
  ['system view', '?view=orbit', '.labels.is-on'],
  ['project display', '?view=project', '.project.is-on'],
  ['cockpit', '?view=cockpit&tab=about', '.console.is-on'],
]) {
  const page = await open(query, ready)
  const stops = await walk(page)
  const hidden = stops.filter((s) => !s.seen).map((s) => s.what)
  check(`${name}: every Tab stop can be seen`, stops.length > 0 && hidden.length === 0, hidden.length ? hidden : `${stops.length} stops`)
  await page.close()
}

{
  const page = await open('?view=cockpit&tab=about', '.console.is-on')
  await page.locator('#tab-about').focus()
  await page.keyboard.press('ArrowRight')
  const now = await page.evaluate(() => ({ focus: document.activeElement?.id, chosen: document.querySelector('[role="tab"][aria-selected="true"]')?.id }))
  check('cockpit: the arrow key takes the keyboard to the tab it chose', now.focus === 'tab-skills' && now.chosen === 'tab-skills', now)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  const back = await page.evaluate(() => document.activeElement?.id)
  check('cockpit: and round the end', back === 'tab-contact', back)
  await page.getByRole('button', { name: 'Exit cockpit' }).click()
  await page.waitForSelector('.menu.is-on')
  await page.waitForTimeout(1100)
  check('leaving Contact returns focus to the cockpit button', await page.locator('[data-key="cockpit"]:focus').count() === 1)
  const remaining = await walk(page)
  check('leaving Contact exposes only the visible one-page switch after the cockpit button',
    remaining.length === 1 && remaining[0].seen && remaining[0].what.includes('simplelink'), remaining)
  await page.close()
}

{
  const page = await open('#simple', '.simple__bar nav button')
  for (const id of ['contact', 'about', 'projects']) {
    await page.locator('.simple__bar nav button', { hasText: new RegExp(`^${id}$`, 'i') }).focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(900)
    await page.keyboard.press('Tab')
    const where = await page.evaluate((id) => {
      const el = document.activeElement
      const head = document.getElementById(`simple-${id}-h`)
      const after = !!el && !!head && (head.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
      const mail = el?.getAttribute('href')?.startsWith('mailto:')
      return { after, inBar: !!el?.closest('.simple__bar'), what: mail ? 'the email link' : `${el?.tagName.toLowerCase()} "${(el?.textContent || '').trim().slice(0, 30)}"` }
    }, id)
    check(`simple view: after the ${id} link, Tab goes on from that section`, where.after && !where.inBar, where.what)
  }
  await page.close()
}

await browser.close()
const failed = results.filter((r) => !r).length
console.log(`${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
