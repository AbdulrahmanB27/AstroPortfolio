// node tools/qa/gallery.mjs [--base http://localhost:5180/]
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const base = process.argv.includes('--base') ? process.argv[process.argv.indexOf('--base') + 1] : 'http://localhost:5180/'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []
browser.on('context', (context) => context.on('weberror', (event) => errors.push(event.error().message)))

try {
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const cdp = await phone.context().newCDPSession(phone)
  const data = await (await phone.request.get(base + 'data/portfolio.json')).json()
  const project = data.projects.find((p) => p.media.length > 1 && p.description.length)
  assert(project, 'Need a project with several images')
  const url = base + '?view=project&project=' + project.id
  const viewer = phone.locator('.gallery__viewer[open]')
  const gallery = phone.locator('.gallery')
  for (const probe of [false, true]) {
    await phone.goto(probe ? url : base + '#simple')
    if (probe) {
      const picture = phone.locator('.project.is-on .gallery img')
      await picture.waitFor()
      await phone.waitForTimeout(900)
      // Tap the visible image directly. A locator tap may scroll the probe and trigger the zoom first.
      const box = await picture.boundingBox()
      await phone.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
      await phone.waitForSelector('.project.is-reading')
      await phone.waitForTimeout(950)
      assert.equal(await viewer.count(), 0, 'The first tap must only zoom the probe')
    } else {
      await phone.locator('.plist__row', { hasText: project.title }).tap()
      await gallery.scrollIntoViewIfNeeded()
    }
    const expand = gallery.locator('.gallery__expand')
    await expand.waitFor()
    for (const button of await gallery.locator('.gallery__controls button').all()) {
      const box = await button.boundingBox()
      assert(box.width >= 44 && box.height >= 44)
    }
    // Real touch input. A horizontal drag should change the picture without triggering its zoom click.
    const { x, y, width, height } = await expand.boundingBox()
    for (let i = 0; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: x + width * (0.75 - i / 16), y: y + height / 2 }],
      })
      await phone.waitForTimeout(16)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await phone.waitForFunction((src) => document.querySelector('.gallery img').src.endsWith(src), project.media[1].src)
    await phone.waitForTimeout(350) // Let Chrome end the swipe gesture before starting the next tap.
    assert.equal(await viewer.count(), 0)
    await expand.tap()
    await viewer.waitFor()
    await viewer.getByRole('button', { name: 'Previous image' }).tap()
    await phone.keyboard.press('ArrowRight')
    assert((await viewer.locator('img').getAttribute('src')).endsWith(project.media[1].src))
    await phone.keyboard.press('Escape')
    await viewer.waitFor({ state: 'detached' })
    assert(await expand.evaluate((el) => document.activeElement === el))
    assert(await phone.locator(probe ? '.project.is-reading' : '.simple').isVisible())
    console.log('PASS  Gallery swipe, fullscreen, keyboard and focus on ' + (probe ? 'probe' : 'one-page view'))
  }

  // An entry without a picture still needs the short metadata line on a phone.
  project.media = []
  await phone.route('**/data/portfolio.json*', (route) => route.fulfill({ json: data }))
  await phone.goto(url)
  await phone.waitForSelector('.project.is-on.no-media .project__meta')
  assert((await phone.locator('.project__meta').textContent()).includes(project.year))
  console.log('PASS  Project facts without an image')
  await phone.close()

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  // A visitor can click Resume before the list of preview pages makes it over the network.
  const pending = Promise.withResolvers()
  await page.route('**/*.preview.json', async (route) => {
    await pending.promise
    await route.continue()
  })
  await page.goto(base + '#simple')
  const resume = page.locator('.simple__resume')
  await resume.waitFor()
  assert.equal(await resume.getAttribute('download'), null, 'A pending preview must not auto-download')
  await resume.click()
  const dialog = page.locator('.resumeview[open]')
  await dialog.locator('a[download]').waitFor()
  pending.resolve()
  await page.waitForFunction(() => document.querySelector('.resumeview[open] img')?.naturalWidth > 0)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  console.log('PASS  Early Resume click opens a preview with an immediate download option')
  await page.getByRole('button', { name: 'Explore projects' }).click()
  await page.waitForTimeout(1200)
  await page.locator('.chart__planet', { hasText: project.title }).click()
  const panel = page.locator('.orbit .pcard.is-reading')
  await page.waitForTimeout(1400)
  await panel.locator('summary').click()
  await page.waitForTimeout(600)
  const story = await panel.locator('details').boundingBox()
  assert(story.width > 0.85 * (await panel.boundingBox()).width)
  const step = data.projects[0].id === project.id ? ['Next project', 'Previous project'] : ['Previous project', 'Next project']
  for (const name of step) {
    await page.getByRole('button', { name }).click()
    await page.waitForTimeout(1200)
  }
  assert.equal(await panel.getAttribute('data-project'), project.id)
  assert.equal(await panel.evaluate((el) => el.scrollTop), 0)
  // At the last size before the list, a forced second grid column can squeeze the title out entirely.
  await page.setViewportSize({ width: 1180, height: 820 })
  const stacked = page.locator('.pchart__panels .pcard:has(.slinks)').first()
  await stacked.waitFor()
  const words = await stacked.locator('.pcard__text').boundingBox()
  const picture = await stacked.locator('.gallery').boundingBox()
  assert(words.width > 300 && picture.width > 300 && picture.y >= words.y + words.height - 1)
  console.log('PASS  Medium desktop keeps all text and the gallery in one column')
  assert.deepEqual(errors, [])
  console.log('PASS  Desktop story spans the panel and returns to the top')
} finally {
  await browser.close()
}
