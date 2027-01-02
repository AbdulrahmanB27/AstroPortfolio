// The places where two things meet: a window turned in the middle of a move, a page laid over the scene, a part that
// fails to load and the way back from it, a choice made while the approach still plays.
//   node tools/qa/seams.mjs [turn page cut keys fail name] [--base http://localhost:4180/]
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const at = args.indexOf('--base')
const base = at >= 0 ? args.splice(at, 2)[1] : 'http://localhost:5180/'
let failed = 0
const check = (what, ok, detail) => {
  if (!ok) failed++
  console.log(ok ? 'PASS' : 'FAIL', what, ok ? '' : JSON.stringify(detail))
}
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
const LONG = { timeout: 90000 }
const open = async (address, size = { width: 1280, height: 720 }, before) => {
  const page = await (await browser.newContext({ viewport: size })).newPage()
  await before?.(page)
  await page.goto(base + address)
  return page
}
const query = (view) => `?view=${view}`
const rest = (page, mode) => page.waitForFunction((mode) => { const s = window.__portfolio?.app.getState(); return s && s.mode === mode && !s.busy && s.sceneReady }, mode, LONG)
const all = (page) => page.waitForFunction(() => Object.values(window.__portfolio.parts.getState()).every((part) => part === 'here'), null, LONG)
const state = (page) => page.evaluate(() => { const s = window.__portfolio.app.getState(); return { mode: s.mode, project: s.projectId, simple: s.simple, note: s.sceneNote, hash: location.hash, title: document.title } })

const parts = {
  /** No frame of a move may leap when the window was turned on the way: the largest step is compared with the one before. */
  async turn() {
    const wide = { width: 844, height: 390 }
    const tall = { width: 390, height: 844 }
    for (const [what, view, mode, go] of [
      ['a launch', 'home', 'orbit', 'd.launch()'],
      ['the way to a project', 'orbit', 'project', "d.focusProject('myroom')"],
      ['the way to the next project', 'project&project=myroom', 'project', "d.focusProject('prayerlock')"],
      ['the way back to the system', 'project&project=myroom', 'orbit', 'd.closeProject()'],
    ]) {
      const page = await open(query(view), wide)
      await rest(page, view.split('&')[0])
      await all(page)
      await page.waitForTimeout(1500)
      await page.evaluate((go) => {
        const { rig, director: d, app } = window.__portfolio
        window.trail = []
        const note = () => {
          window.trail.push([rig.pos.x, rig.pos.y, rig.pos.z, rig.target.x, rig.target.y, rig.target.z, performance.now(), rig.fov, app.getState().busy ? 1 : 0])
          requestAnimationFrame(note)
        }
        note()
        new Function('d', go)(d)
      }, go)
      await page.waitForTimeout(500)
      await page.setViewportSize(tall)
      await rest(page, mode)
      await page.waitForTimeout(900)
      const leap = await page.evaluate(() => {
        const t = window.trail
        const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
        const end = t[t.length - 1]
        // (beside a dropped frame a long step is no jump) after the turn: a step that is a large share of all that is left, in one frame, is a jump
        let worst = { share: 0 }
        for (let i = 1; i < t.length; i++) {
          const left = far(t[i - 1], end)
          const step = far(t[i - 1], t[i])
          const away = Math.hypot(end[0] - end[3], end[1] - end[4], end[2] - end[5])
          if (left > away * 0.04 && step / left > worst.share && t[i][6] - t[i - 1][6] < 120 && (i < 2 || t[i - 1][6] - t[i - 2][6] < 120)) worst = { share: step / left, step, left, ms: t[i][6] - t[i - 1][6], fov: [t[i - 1][7], t[i][7]] }
        }
        return worst
      })
      check(`turn: ${what} ends without a jump`, leap.share < 0.8, leap)
      await page.context().close()
    }
  },

  /** A click on the one-page view is not a click on what lies under it. */
  async page() {
    const page = await open('#projects/myroom')
    await rest(page, 'project')
    await page.evaluate(() => window.__portfolio.director.setSimple(true))
    await page.waitForSelector('.simple .mast h1')
    await page.waitForTimeout(600)
    await page.mouse.click(8, 400)
    await page.waitForTimeout(600)
    const over = await state(page)
    check('page: a click on its ground changes nothing under it', over.mode === 'project' && over.project === 'myroom' && over.hash === '#simple', over)
    await page.context().close()
  },

  /** No half button at the foot of a preview, no hole at the foot of a page being read. */
  async cut() {
    for (const size of [{ width: 844, height: 390 }, { width: 740, height: 360 }, { width: 932, height: 430 }]) {
      const page = await open('#resume', size)
      await rest(page, 'cockpit')
      await page.waitForTimeout(1500)
      const halves = await page.evaluate(() => {
        const body = document.querySelector('.console__body')
        const foot = body.getBoundingClientRect().bottom
        return [...body.querySelectorAll('.btn')].filter((b) => { const r = b.getBoundingClientRect(); return r.top < foot - 1 && r.bottom > foot + 1 && getComputedStyle(b).opacity !== '0' }).map((b) => b.textContent)
      })
      check(`cut: no button is cut through on the Resume tab at ${size.width}x${size.height}`, halves.length === 0, halves)
      await page.context().close()
    }
    for (const size of [{ width: 390, height: 844 }, { width: 360, height: 740 }, { width: 430, height: 932 }]) {
      const page = await open('#resume', size)
      await rest(page, 'cockpit')
      await page.evaluate(() => window.__portfolio.director.setReading(true))
      await page.waitForTimeout(2500)
      const hole = await page.evaluate(() => {
        const body = document.querySelector('.console__body')
        const box = body.getBoundingClientRect()
        const lines = [...body.querySelectorAll('p, h2, h3, li, li > *, a')].filter((el) => !el.closest('[data-cut]') && !el.querySelector('[data-cut]')).map((el) => el.getBoundingClientRect().bottom).filter((y) => y <= box.bottom + 1)
        return Math.round(box.bottom - Math.max(...lines))
      })
      check(`cut: the page being read is filled to its foot at ${size.width}x${size.height}`, hole < 70, hole)
      await page.context().close()
    }
  },

  /** The keyboard arrives with the visitor, also when they chose early or skipped. */
  async keys() {
    const page = await open('')
    await page.waitForFunction(() => window.__portfolio?.app.getState().menuUp, null, LONG)
    await page.focus('.menu [data-key="cockpit"]')
    await page.keyboard.press('Enter')
    await rest(page, 'cockpit')
    await page.waitForTimeout(1200)
    const on = () => page.evaluate(() => document.activeElement.id || document.activeElement.className || document.activeElement.tagName)
    check('keys: chosen during the approach, the cockpit has the keyboard on arrival', /^tab-/.test(await on()), await on())
    await page.context().close()
    const second = await open('#projects/myroom')
    await rest(second, 'project')
    await all(second)
    const lost = []
    for (let i = 0; i < 6; i++) {
      await second.waitForTimeout(900)
      await second.focus('.project__next').catch(() => {})
      await second.keyboard.press('Enter')
      await second.waitForTimeout(350 + i * 90)
      await second.keyboard.press('Escape')
      await rest(second, 'project')
      await second.waitForTimeout(500)
      const where = await second.evaluate(() => !!document.activeElement.closest('.project'))
      if (!where) lost.push(i)
    }
    check('keys: a flight to the next project that is skipped leaves the keyboard on its display', lost.length === 0, lost)
    await second.context().close()
  },

  /** A cockpit that never comes: Back gets out, and the note does not come back by itself. */
  async fail() {
    const page = await open('#projects', undefined, (p) => p.route(/cockpit[^/]*\.glb/, (r) => r.abort()))
    await rest(page, 'orbit')
    await page.evaluate(() => (location.hash = '#about'))
    await page.waitForFunction(() => window.__portfolio.app.getState().simple, null, LONG)
    const seen = []
    for (let i = 0; i < 5; i++) {
      await page.goBack({ timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(900)
      const now = await page.evaluate(() => (window.__portfolio ? location.hash || 'home' : 'out')).catch(() => 'out')
      seen.push(now)
      if (now === 'out') break
    }
    check('fail: Back never leads into the page that stood in for the cockpit again', !seen.includes('#simple'), seen)
    await page.context().close()

    const slow = await open('', undefined, (p) => p.route(/cockpit[^/]*\.glb/, (r) => r.abort()))
    await rest(slow, 'home')
    await slow.evaluate(() => window.__portfolio.director.openCockpit('about'))
    await slow.waitForFunction(() => window.__portfolio.app.getState().sceneNote, null, LONG)
    await slow.goBack()
    await slow.waitForTimeout(900)
    await slow.evaluate(() => window.__portfolio.director.setSimple(true))
    await slow.waitForTimeout(500)
    const again = await state(slow)
    check('fail: after Back, the one-page view opened by hand says nothing of it', again.simple && again.note === null, again)
    await slow.context().close()
  },

  /** Opened on the star system, the name stays on the screen from the loader on. */
  async name() {
    const page = await open('#projects', undefined, (p) =>
      p.addInitScript(() => {
        window.seen = []
        const look = () => {
          const lit = (s) => { const el = document.querySelector(s); return el ? +getComputedStyle(el).opacity : 0 }
          if (window.__portfolio?.app.getState().sceneReady) window.seen.push(1 - (1 - lit('.identity')) * (1 - lit('.byline')))
          requestAnimationFrame(look)
        }
        look()
      }),
    )
    await rest(page, 'orbit')
    await page.waitForTimeout(1500)
    const least = await page.evaluate(() => Math.min(...window.seen))
    check('name: opened on the star system, it never fades', least > 0.97, least)
    await page.context().close()
  },
}
for (const name of args.length ? args : Object.keys(parts)) await parts[name]()
await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
