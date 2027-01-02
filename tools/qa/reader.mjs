// What a reader of the one-page view counts on: the resume can be read on a phone, a page loaded again opens where
// it was left, and what marks the place marks the right one.
//   node tools/qa/reader.mjs [--base http://localhost:4180/]
import { chromium } from 'playwright-core'

const at = process.argv.indexOf('--base')
const base = at > 0 ? process.argv[at + 1] : 'http://localhost:5180/'
let failed = 0
const check = (what, ok, detail) => {
  if (!ok) failed++
  console.log(ok ? 'PASS' : 'FAIL', what, ok ? '' : JSON.stringify(detail))
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--hide-scrollbars'] })
const open = async (options) => {
  const page = await (await browser.newContext(options)).newPage()
  await arrive(page)
  return page
}
const arrive = async (page) => {
  await page.goto(`${base}#simple`)
  await settled(page)
}
const settled = async (page) => {
  await page.waitForSelector('.mast h1')
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.waitForTimeout(900)
}
const top = (page) => page.evaluate(() => document.querySelector('.simple').scrollTop)
/** Scrolls so that `el`'s edge stands at `y` of the window, at once. */
const bring = async (page, selector, edge, y) => {
  await page.evaluate(
    ([selector, edge, y]) => {
      const view = document.querySelector('.simple')
      view.scrollTo({ top: view.scrollTop + document.querySelector(selector).getBoundingClientRect()[edge] - y, behavior: 'instant' })
    },
    [selector, edge, y],
  )
  await page.waitForTimeout(600)
}

{
  const page = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await page.locator('.mast__actions a').first().tap()
  await page.waitForSelector('.resumeview[open] img')
  const state = () =>
    page.evaluate(() => {
      const view = document.querySelector('.resumeview')
      const bar = view.querySelector('.resumeview__bar').getBoundingClientRect()
      return { open: view.open, page: Math.round(view.querySelector('img').getBoundingClientRect().width), left: view.scrollLeft, top: view.scrollTop, bar: [bar.x, bar.width] }
    })
  await page.waitForTimeout(600)
  const box = await page.locator('.resumeview img').boundingBox()
  await page.touchscreen.tap(box.x + box.width * 0.3, box.y + box.height * 0.5)
  await page.waitForTimeout(400)
  const large = await state()
  check('phone: a tap on the resume shows it at its reading size, at the place tapped', large.page === 850 && large.top > 50, large)
  check('phone: the bar with the way out stays whole', large.bar[0] === 0 && large.bar[1] === 390, large)
  await page.touchscreen.tap(200, 500)
  await page.waitForTimeout(400)
  check('phone: another tap shows it whole again', (await state()).page < 390, await state())
  await page.locator('.resumeview__size').tap()
  await page.waitForTimeout(400)
  const head = await state()
  check('phone: the line above the page does the same, from the head of the page', head.page === 850 && head.top < 30 && head.left < 30, head)
  await page.goBack()
  await page.waitForTimeout(500)
  check('phone: Back puts the resume away', !(await state()).open)
  await page.context().close()
}

for (const [tag, options] of [
  ['1440', { viewport: { width: 1440, height: 900 } }],
  ['390', { viewport: { width: 390, height: 844 } }],
  ['1440 still', { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }],
]) {
  const page = await open(options)
  for (const selector of ['#simple-projects', '#simple-skills']) {
    await bring(page, selector, 'top', 200)
    const left = await top(page)
    await page.reload()
    await settled(page)
    check(`${tag}: loaded again, the page opens where it was left (${selector})`, left > 100 && Math.abs((await top(page)) - left) < 60, [left, await top(page)])
  }
  if (tag === '1440') {
    const hint = () => page.evaluate(() => getComputedStyle(document.querySelector('.flight__hint')).opacity)
    await bring(page, '.flight', 'top', -20)
    const first = await hint()
    await bring(page, '.flight', 'bottom', 900)
    check('1440: "Scroll to fly on" is there at the first job and gone at the last', first === '1' && (await hint()) === '0', [first, await hint()])
  }
  if (tag === '1440 still') {
    for (const n of [6, 9]) {
      await page.evaluate(() => document.querySelector('.simple').scrollTo({ top: 0, behavior: 'instant' }))
      await page.waitForTimeout(400)
      const panel = `.pchart__panels > :nth-child(${n})`
      // the line being read falls between this panel and the one before
      await bring(page, panel, 'top', 900 * 0.4 + 6)
      const [marked, here] = await page.evaluate((panel) => [document.querySelector('.chart__planet.is-picked').textContent, document.querySelector(`${panel} h3`).textContent], panel)
      check(`${tag}: after a jump the chart marks the project on the screen (${here})`, marked.startsWith(here), marked)
    }
  }
  await page.goto('about:blank')
  await arrive(page)
  check(`${tag}: a new visit begins at the head of the page`, (await top(page)) === 0, await top(page))
  await page.context().close()
}
await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
