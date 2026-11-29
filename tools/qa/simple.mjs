// The simple view: screenshots down the page at several sizes, and checks of what it promises.
//   node tools/qa/simple.mjs <label> [--firefox] [--base http://localhost:5180/]
import { chromium, firefox } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const label = args[0] && !args[0].startsWith('--') ? args[0] : 'simple'
const base = opt('--base', 'http://localhost:5180/')
const useFirefox = args.includes('--firefox')
const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tasks', 'captures', label)
mkdirSync(out, { recursive: true })
// the chart of the system needs 1180 px; below that the projects are a list
const SIZES = [[1920, 1080], [1366, 768], [1180, 820], [1024, 768], [768, 1024], [390, 844], [360, 640]]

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
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
  const failed = []
  page.on('requestfailed', (r) => failed.push(r.url()))
  page.on('response', (r) => r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`))
  await page.goto(`${base}#simple`, { waitUntil: 'load' })
  await page.waitForSelector('.simple', { timeout: 150000 })
  await page.waitForFunction(() => { const i = document.querySelector('.mast__still'); return i && i.complete && i.naturalWidth > 0 }, null, { timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(900)
  const shot = (name) => page.screenshot({ path: join(out, `${tag}_${name}${useFirefox ? '_ff' : ''}.png`) })
  // scroll the page's own scroller: scrollIntoView would also shift the fixed layers underneath
  const scrollTo = async (selector, at = 0.3) => {
    await page.evaluate(([sel, k]) => { const r = document.querySelector('.simple'); const el = document.querySelector(sel); r.scrollTo({ top: r.scrollTop + el.getBoundingClientRect().top - innerHeight * k }) }, [selector, at])
    await page.waitForTimeout(450)
  }
  await shot('1_top')
  const info = await page.evaluate(() => {
    const root = document.querySelector('.simple')
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) } }
    const still = document.querySelector('.mast__still')
    const resume = document.querySelector('.mast__actions .btn--primary')
    return {
      canvasInside: !!root.querySelector('canvas'),
      still: { ok: still.complete && still.naturalWidth > 0, src: still.currentSrc.split('/').pop(), ...box(still) },
      background: getComputedStyle(root, '::before').backgroundImage.split('gradient').length - 1,
      h1: { text: document.querySelector('.mast h1').textContent, ...box(document.querySelector('.mast h1')) },
      resume: resume ? box(resume) : null,
      facts: [...document.querySelectorAll('.facts dt')].map((d) => d.textContent),
      want: window.__portfolio.app.getState().content.projects.length,
      chart: document.querySelectorAll('.chart__planet').length,
      rows: document.querySelectorAll('.plist__row').length,
      overflowX: root.scrollWidth - root.clientWidth,
      pageHeight: root.scrollHeight,
      animations: document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity).length,
    }
  })
  const wide = width >= 1180
  check(`${tag}: no 3D canvas in the page, and nothing animates on a loop`, !info.canvasInside && info.animations === 0, `looping animations ${info.animations}`)
  check(`${tag}: the header still loaded and is on screen`, info.still.ok && info.still.w >= Math.min(width, 500) && info.still.b > 60, JSON.stringify(info.still))
  check(`${tag}: a painted sky, not a flat colour`, info.background >= 5, `${info.background} layers`)
  check(`${tag}: the name is on screen at the top`, info.h1.y > 0 && info.h1.b < height && info.h1.x >= 0 && info.h1.r <= width, JSON.stringify(info.h1))
  check(`${tag}: the resume is one click away without scrolling`, !!info.resume && info.resume.y > 0 && info.resume.b <= height && info.resume.r <= width, JSON.stringify(info.resume))
  check(`${tag}: degree, graduation, place and goal are stated under the name`, info.facts.length >= 3, info.facts.join(', '))
  check(`${tag}: nothing wider than the window`, info.overflowX <= 0, `overflow ${info.overflowX}px`)
  check(`${tag}: projects are ${wide ? 'a chart of the system' : 'a list'} at this width, one entry per project`, wide ? info.chart === info.want && info.rows === 0 : info.rows === info.want && info.chart === 0, `chart ${info.chart}, rows ${info.rows}, projects ${info.want}`)

  if (wide) {
    await scrollTo('.chart', 0.14)
    const map = await page.evaluate(() => {
      const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom } }
      const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1.5 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1.5
      const planets = [...document.querySelectorAll('.chart__planet')]
      const labels = planets.map((p) => rect(p.querySelector('.chart__label')))
      const discs = planets.map((p) => rect(p.querySelector('.planet__disc')))
      const star = rect(document.querySelector('.chart__star'))
      const frame = rect(document.querySelector('.chart__map'))
      const clashes = []
      labels.forEach((l, i) => {
        labels.forEach((m, j) => j > i && hit(l, m) && clashes.push(`labels ${i}+${j}`))
        discs.forEach((d, j) => j !== i && hit(l, d) && clashes.push(`label ${i} on planet ${j}`))
        if (hit(l, star)) clashes.push(`label ${i} on the star`)
        if (l.x < frame.x - 2 || l.r > frame.r + 2 || l.y < frame.y - 2 || l.b > frame.b + 2) clashes.push(`label ${i} outside the chart`)
      })
      return {
        clashes,
        colours: new Set(planets.map((p) => getComputedStyle(p.querySelector('.planet')).getPropertyValue('--a'))).size,
        labelFont: parseFloat(getComputedStyle(planets[0]).fontSize),
        picked: document.querySelector('.chart__planet.is-picked .chart__label b')?.textContent,
        card: document.querySelector('.pcard__head h3')?.textContent,
        orbits: document.querySelectorAll('.chart__orbits ellipse').length,
      }
    })
    check(`${tag}: every planet has its own colours and a label that can be read`, map.colours >= Math.min(info.want, 5) && map.labelFont >= 11, `${map.colours} colours, label type ${map.labelFont}px`)
    check(`${tag}: no label covers another label, a planet or the star, or leaves the chart`, map.clashes.length === 0, map.clashes.slice(0, 4).join('; '))
    check(`${tag}: one project is open beside the chart from the start`, !!map.card && map.card === map.picked, `${map.card} / ${map.picked}`)
    const target = await page.evaluate(() => [...document.querySelectorAll('.chart__planet')][3]?.querySelector('.chart__label b').textContent)
    await page.locator('.chart__planet', { hasText: target }).first().click()
    await page.waitForTimeout(500)
    const after = await page.evaluate(() => ({ card: document.querySelector('.pcard__head h3').textContent, pressed: document.querySelector('.chart__planet[aria-pressed="true"] .chart__label b')?.textContent, lit: document.querySelectorAll('.chart__orbits ellipse.is-picked').length, body: !!document.querySelector('.pcard__body .pcard__image') }))
    check(`${tag}: picking "${target}" on the chart shows that project`, after.card === target && after.pressed === target && after.lit === 1 && after.body, JSON.stringify(after))
    await shot('2_projects')
    await page.click('.pcard__step button[aria-label="Next project"]')
    await page.waitForTimeout(400)
    const stepped = await page.evaluate(() => ({ card: document.querySelector('.pcard__head h3').textContent, pressed: document.querySelector('.chart__planet[aria-pressed="true"] .chart__label b')?.textContent }))
    check(`${tag}: the arrows step to the next project, and the chart follows`, stepped.card !== target && stepped.card === stepped.pressed, JSON.stringify(stepped))
  } else {
    await scrollTo('.plist', 0.14)
    const first = await page.evaluate(() => ({ open: [...document.querySelectorAll('.plist__row[aria-expanded="true"] b')].map((b) => b.textContent), summaries: document.querySelectorAll('.plist__row[aria-expanded="false"] .plist__text span').length, rows: document.querySelectorAll('.plist__row').length }))
    check(`${tag}: the first project is open, and every closed row says what it is`, first.open.length === 1 && first.summaries === first.rows - 1, JSON.stringify(first))
    const row = page.locator('.plist__row').nth(3)
    const target = await row.locator('b').textContent()
    await scrollTo('.plist > li:nth-child(4)', 0.5)
    const at = await row.boundingBox()
    const before = at.y
    // Pressed at its own place with the mouse. The driver's click() may first scroll the row to the middle of
    // the window (Firefox's does, by half the row's height), and that would be measured as the page moving it.
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
    await page.waitForTimeout(500)
    const after = await page.evaluate(() => ({ open: [...document.querySelectorAll('.plist__row[aria-expanded="true"] b')].map((b) => b.textContent), body: !!document.querySelector('.plist > li:nth-child(4) .pcard__image'), small: [...document.querySelectorAll('.plist__row')].filter((r) => r.getBoundingClientRect().height < 44).length }))
    const moved = Math.round((await row.boundingBox()).y - before)
    check(`${tag}: a row opens in place, the one before it closes, and the pressed row does not move`, after.open.length === 1 && after.open[0] === target && after.body && Math.abs(moved) <= 1, JSON.stringify({ ...after, moved }))
    check(`${tag}: rows are tall enough to tap`, after.small === 0, `${after.small} under 44px`)
    await scrollTo('.plist > li:nth-child(4)', 0.14)
    await shot('2_projects')
  }

  // the bar jumps to a section and marks what is being read
  await page.locator('.simple__bar nav button', { hasText: 'Experience' }).click()
  await page.waitForTimeout(1300)
  const jumped = await page.evaluate(() => ({ here: [...document.querySelectorAll('.simple__bar .is-here')].map((b) => b.textContent), top: Math.round(document.getElementById('simple-experience').getBoundingClientRect().top - document.querySelector('.simple__bar').getBoundingClientRect().bottom), chrome: document.querySelector('.chrome').scrollTop }))
  check(`${tag}: "Experience" in the bar brings that section up and marks it`, jumped.here.includes('Experience') && jumped.top >= -4 && jumped.top < height * 0.4 && jumped.chrome === 0, JSON.stringify(jumped))
  await shot('3_middle')
  await page.evaluate(() => { const r = document.querySelector('.simple'); r.scrollTo({ top: r.scrollHeight }) })
  await page.waitForTimeout(600)
  const end = await page.evaluate(() => [...document.querySelectorAll('.simple__bar .is-here')].map((b) => b.textContent))
  check(`${tag}: at the end of the page the bar marks the last section`, end.length === 1 && end[0] === 'Contact', end.join(','))
  await shot('4_end')
  await page.click('.simple__foot .btn')
  await page.waitForTimeout(900)
  check(`${tag}: "Back to the 3D site" at the end closes it`, (await page.locator('.simple').count()) === 0 && !/#simple/.test(page.url()))
  // the dev server's own live-reload socket is not part of the site
  const devSocket = /ws:\/\/localhost|\?token=/
  const bad = failed.filter((u) => !/favicon/.test(u) && !devSocket.test(u))
  const real = errors.filter((e) => !devSocket.test(e))
  check(`${tag}: no console errors or failed requests`, real.length === 0 && bad.length === 0, [...real, ...bad].slice(0, 3).join(' | '))
  await ctx.close()
}
await browser.close()
console.log(`\n${pass}/${pass + fail} checks passed`)
process.exitCode = fail ? 1 : 0
