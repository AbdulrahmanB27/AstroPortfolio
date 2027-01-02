// Every place has an address, and Back does what Esc does (src/state/places.ts).
//   node tools/qa/back.mjs [part ...] [--firefox] [--base http://localhost:5180/] [--out <dir>] [--headed]
// Parts (each opens one browser and ends in about a minute; with none named, all run one after the other):
//   walk     every path in and out, by the site's controls and by Back and Forward: the address, the view and the
//            title agree at every rest, and leaving does not pile up entries
//   equal    from every place, Esc and Back come to the same place and the same address
//   middle   Back in the middle of the launch, of a planet approach, of the walk to the cockpit, and ten fast ones
//   arrive   every address opened directly, and reloaded
//   direct   the way out of a place that was opened directly; an unknown project; a typed address
//   layers   the resume's pages and an enlarged picture are put away by Back, and nothing else with them
//   less     the same with reduced motion
// It needs the test handle, so it runs on the dev server or a QA build.
import { chromium, firefox } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const PARTS = ['walk', 'equal', 'middle', 'arrive', 'direct', 'layers', 'less']
const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const base = opt('--base', 'http://localhost:5180/')
const out = opt('--out', null)
const useFirefox = args.includes('--firefox')
const parts = PARTS.filter((p) => args.includes(p))
if (out) mkdirSync(out, { recursive: true })

const results = []
let began = Date.now()
const errors = []
const check = (name, ok, extra = '') => {
  results.push(!!ok)
  console.log(`${ok ? 'PASS' : 'FAIL'} ${String(Math.round((Date.now() - began) / 1000)).padStart(3)} s  ${name}${ok && !args.includes('--verbose') ? '' : `  ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`}`)
}

// A page before the site, so that "Back leaves the site" can be told from "Back did nothing".
const BEFORE = 'data:text/html,<title>before</title>before'

async function start(reduced = false) {
  const browser = useFirefox
    ? await firefox.launch({ channel: 'moz-firefox', headless: !args.includes('--headed'), timeout: 120000, firefoxUserPrefs: { ...(reduced ? { 'ui.prefersReducedMotion': 1 } : {}) } })
    : await chromium.launch({ channel: 'chrome', headless: !args.includes('--headed'), args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: reduced ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))
  return { browser, page, ...tools(page) }
}

function tools(page) {
  const state = () =>
    page.evaluate(() => {
      const s = window.__portfolio.app.getState()
      const projects = s.content?.projects ?? []
      const address = location.hash
      const [, project] = address.match(/^#projects\/(.+)$/) ?? []
      const tab = ['#about', '#skills', '#resume', '#contact'].includes(address) ? address.slice(1) : null
      // what the address promises, held against what is on the screen
      const scene = s.mode === 'project' ? `#projects/${s.projectId}` : s.mode === 'orbit' ? '#projects' : s.mode === 'cockpit' ? `#${s.tab}` : s.mode === 'home' ? '' : s.mode
      const visible = (sel) => !!document.querySelector(sel)?.checkVisibility({ opacityProperty: true })
      const onScreen = s.simple ? visible('.simple') : s.mode === 'project' ? visible('.project.is-on') : s.mode === 'orbit' ? visible('.labels.is-on') : s.mode === 'cockpit' ? visible('.console.is-on') : visible('.menu.is-on')
      const name = project ? projects.find((p) => p.id === project)?.title : address === '#projects' ? 'Projects' : address === '#simple' ? 'One-page portfolio' : tab ? tab[0].toUpperCase() + tab.slice(1) : null
      const title = name ? `${name} — ${s.content?.profile.name}` : s.content?.site.title
      return {
        address,
        scene,
        simple: s.simple,
        resume: s.resumeOpen && !!document.querySelector('.resumeview')?.open,
        busy: s.busy,
        length: history.length,
        agree: (address === '#simple' ? s.simple : !s.simple && scene === address) && onScreen && document.title === title,
        title: document.title,
      }
    })
  /** Waits until nothing moves and the address has stopped changing. */
  const settle = async (ms = 20000) => {
    const t0 = Date.now()
    let last = ''
    let same = 0
    while (Date.now() - t0 < ms) {
      const s = await state()
      const now = `${s.address}|${s.scene}|${s.simple}|${s.resume}|${s.busy}`
      // (behind the one-page view the scene may not have been loaded at all)
      same = now === last && (!s.busy || s.simple) ? same + 1 : 0
      if (same >= 4) return page.waitForTimeout(550) // (the controls of the new place fade in)
      last = now
      await page.waitForTimeout(100)
    }
  }
  const ready = async () => {
    await page.waitForFunction(() => window.__portfolio && window.__portfolio.app.getState().sceneReady && window.__portfolio.app.getState().mode !== 'boot', null, { timeout: 90000 })
    await page.evaluate(() => window.__portfolio.app.getState().mode === 'intro' && window.__portfolio.director.skip())
    await settle()
  }
  const open = async (address = '') => {
    await page.goto(BEFORE)
    await page.goto(base + address, { waitUntil: 'load' })
    if (address !== '#simple') return ready()
    await page.waitForSelector('.simple .mast', { timeout: 60000 })
    await settle()
  }
  // (the driver's own goBack waits for a page load that a step within the page never brings)
  const back = () => page.evaluate(() => history.back())
  const forward = () => page.evaluate(() => history.forward())
  const go = {
    launch: async (skip = true) => {
      await page.click('[data-key="launch"]')
      if (!skip) return
      await page.waitForTimeout(500)
      await page.keyboard.press('Escape')
      await settle()
    },
    cockpit: async () => {
      await page.click('[data-key="cockpit"]')
      await settle()
    },
    simple: async () => {
      await page.click('.simplelink')
      await settle()
    },
    project: async (id, wait = true) => {
      // a label beside its planet; by the keyboard's way in where it has no room
      await page.evaluate((id) => document.querySelector(`.plabel[data-id="${id}"]`).click(), id)
      if (wait) await settle()
    },
    home: async () => {
      await page.evaluate(() => document.querySelector('.plabel[data-id="__home"]').click())
      await settle()
    },
  }
  const ids = () => page.evaluate(() => window.__portfolio.app.getState().content.projects.map((p) => p.id))
  return { state, settle, ready, open, back, forward, go, ids }
}

/** Where the window is, asked of the page: in Firefox the driver does not notice a step back to another site. */
const where = (page) => page.evaluate(() => location.href).catch(() => '')

/** One Back from here must leave the site: nothing of it is left under the first entry. */
async function leavesTheSite(page, back) {
  await back().catch(() => {})
  for (let i = 0; i < 40; i++) {
    if ((await where(page)) === BEFORE) return true
    await page.waitForTimeout(150)
  }
  return false
}

const run = {
  async walk() {
    const { browser, page, state, settle, open, back, forward, go, ids } = await start()
    await open()
    const [first, second] = await ids()
    const expect = async (name, address, more = {}) => {
      const s = await state()
      check(`walk: ${name}`, s.address === address && s.agree && Object.entries(more).every(([k, v]) => s[k] === v), s)
      return s
    }
    const home = await expect('home has the bare address', '')
    await go.launch()
    await expect('Launch leads to #projects, in one entry', '#projects', { length: home.length + 1 })
    await go.project(first)
    await expect('a planet leads to its own address, in one more', `#projects/${first}`, { length: home.length + 2 })
    await back()
    await settle()
    await expect('Back from a project is the system view', '#projects')
    await forward()
    await settle()
    await expect('Forward opens the project again', `#projects/${first}`)
    await page.click('.backbtn--arrow')
    await settle()
    await expect('the arrow leads to the system view', '#projects')
    await go.project(second)
    await expect('another planet', `#projects/${second}`, { length: home.length + 2 })
    await page.mouse.click(1330, 40)
    await settle()
    await expect('a click on empty space leads to the system view', '#projects', { length: home.length + 2 })
    await go.home()
    await expect('landing leads to the bare address', '', { length: home.length + 2 })
    await go.cockpit()
    await expect('the cockpit is on a tab', '#about', { length: home.length + 1 })
    for (const tab of ['skills', 'resume', 'contact']) {
      await page.click(`#tab-${tab}`)
      await settle()
      await expect(`the ${tab} tab renames the entry and adds none`, `#${tab}`, { length: home.length + 1 })
    }
    await back()
    await settle()
    await expect('one Back leaves the cockpit, however many tabs were read', '')
    await go.cockpit()
    await expect('the cockpit opens on the tab last read', '#contact')
    await page.getByRole('button', { name: 'Exit cockpit' }).click()
    await settle()
    await expect('Exit cockpit leads to the bare address', '')
    await go.simple()
    await expect('the one-page view', '#simple', { length: home.length + 1 })
    await page.click('.simple__close')
    await settle()
    await expect('its way back to 3D steps back, and leaves no second entry', '', { length: home.length + 1 })
    check('walk: after all of it, one Back leaves the site', await leavesTheSite(page, back), await where(page))
    await browser.close()
  },

  async equal() {
    const { browser, page, state, settle, open, back, go, ids } = await start()
    await open()
    const [first] = await ids()
    const leave = { Esc: () => page.keyboard.press('Escape'), Back: back }
    const places = [
      ['the cockpit', go.cockpit, null],
      ['the one-page view', go.simple, null],
      ['a project', () => go.project(first), go.launch],
    ]
    for (const [name, enter, before] of places) {
      if (before) await before()
      const seen = []
      for (const way of Object.keys(leave)) {
        await enter()
        await leave[way]()
        await settle()
        const s = await state()
        seen.push(`${s.address}|${s.scene}|${s.simple}|${s.length}|${s.agree}`)
      }
      check(`equal: Esc and Back from ${name} come to the same place, address and history`, seen[0] === seen[1] && seen[0].endsWith('true'), seen)
    }
    // a display that has been zoomed in on: Esc pulls back first, Back leaves as the arrow does
    await go.project(first)
    await page.evaluate(() => window.__portfolio.director.setReading(true))
    await page.waitForTimeout(1100)
    await back()
    await settle()
    const s = await state()
    check('equal: Back from a zoomed display leads to the system view, as the arrow does', s.agree && s.address === '#projects', s)
    await browser.close()
  },

  async middle() {
    const { browser, page, state, settle, open, back, forward, go, ids } = await start()
    await open()
    const [first] = await ids()
    const expect = async (name, address) => {
      const s = await state()
      const steady = await page.evaluate(() => {
        const { fx } = window.__portfolio
        return { blackout: fx.blackout, system: fx.system, probe: fx.probe, lift: fx.lift, focusDim: fx.focusDim }
      })
      const want = { blackout: 0, lift: 0, system: address.startsWith('#projects') ? 1 : 0, probe: /\/./.test(address) ? 1 : 0, focusDim: /\/./.test(address) ? 1 : 0 }
      check(`middle: ${name}`, s.address === address && s.agree && Object.entries(want).every(([k, v]) => Math.abs(steady[k] - v) < 1e-6), { ...s, steady })
    }
    for (const [name, wait] of [['as the engines catch', 400], ['in the climb', 3000], ['as the system comes up', 5600]]) {
      await go.launch(false)
      await page.waitForTimeout(wait)
      const busy = (await state()).busy
      await back()
      if (out && wait === 3000) for (const ms of [120, 250, 400]) { await page.waitForTimeout(130); await page.screenshot({ path: join(out, `back-mid-launch-${ms}.png`) }) }
      await settle()
      await expect(`Back ${name} (the launch ${busy ? 'was running' : 'HAD ENDED'}) ends on the surface`, '')
    }
    await forward()
    await page.waitForTimeout(900)
    await back()
    await page.waitForTimeout(60)
    await forward()
    await settle()
    await expect('Forward, Back and Forward again in the launch end at the system view', '#projects')
    for (const wait of [120, 500, 900]) {
      await go.project(first, false)
      await page.waitForTimeout(wait)
      await back()
      await settle()
      await expect(`Back ${wait} ms into a planet approach ends at the system view`, '#projects')
    }
    await go.project(first)
    await back()
    await page.waitForTimeout(300)
    await forward()
    await settle()
    await expect('Forward on the way out of a project turns round to it', `#projects/${first}`)
    // ten fast ones over the project, the system and the surface, starting on the project
    for (const [steps, address] of [['bbfbffbbff', `#projects/${first}`], ['bfbbffbfbb', '']]) {
      // as fast as the browser takes them: a step asked for while another is pending may be dropped by the browser itself
      await page.evaluate(async (steps) => {
        for (const way of steps) {
          const landed = new Promise((done) => window.addEventListener('popstate', done, { once: true }))
          if (way === 'f') history.forward()
          else history.back()
          await Promise.race([landed, new Promise((done) => window.setTimeout(done, 3000))])
        }
      }, steps)
      await page.waitForTimeout(300)
      await settle()
      await expect(`ten fast steps (${steps}) end where the address says`, address)
    }
    await page.click('[data-key="cockpit"]')
    await page.waitForTimeout(900)
    await back()
    await settle()
    await expect('Back on the walk to the cockpit ends on the surface', '')
    await page.click('[data-key="launch"]')
    await page.waitForTimeout(2000)
    for (let i = 0; i < 10; i++) await back().catch(() => {})
    await page.waitForTimeout(1500)
    // (how far back they get on the pages before it is the browser's affair)
    const end = await where(page)
    check('middle: ten Backs in the launch leave the site', end !== '' && !end.startsWith(base), end)
    await browser.close()
  },

  async arrive() {
    const { browser, page, state, settle, ready, open, ids } = await start()
    await open()
    const [, second] = await ids()
    for (const address of ['#projects', `#projects/${second}`, '#about', '#contact', '#simple']) {
      await page.goto(BEFORE)
      await page.goto(base + address, { waitUntil: 'load' })
      // the first thing seen must be the place itself: no approach, no launch
      const modes = address === '#simple' ? [] : await page.evaluate(
        () => new Promise((done) => {
          const seen = new Set()
          const { app } = window.__portfolio
          const stop = app.subscribe((s) => {
            seen.add(s.mode)
            if (s.mode !== 'boot') window.setTimeout(() => (stop(), done([...seen])), 400)
          })
          window.setTimeout(() => (stop(), done([...seen, app.getState().mode])), 45000)
        }),
      )
      await settle()
      const first = await state()
      check(`arrive: ${address} opens there, with no way there flown`, first.agree && first.address === address && !modes.some((m) => m === 'intro' || m === 'launch'), { ...first, modes })
      await page.reload({ waitUntil: 'load' })
      if (address === '#simple') await page.waitForSelector('.simple .mast', { timeout: 60000 })
      else await ready()
      await settle()
      const again = await state()
      check(`arrive: reloading ${address} restores it`, again.agree && again.address === address && again.length === first.length, again)
    }
    await browser.close()
  },

  async direct() {
    const { browser, page, state, settle, open, go, ids } = await start()
    await open()
    const [first, second] = await ids()
    await open(`#projects/${first}`)
    const direct = await state()
    await page.keyboard.press('Escape')
    await settle()
    const out1 = await state()
    check('direct: Esc from a project opened directly leads to the system view and adds no entry', out1.agree && out1.address === '#projects' && out1.length === direct.length, out1)
    await go.home()
    const out2 = await state()
    check('direct: and landing from there leads to the bare address, still in one entry', out2.agree && out2.address === '' && out2.length === direct.length, out2)
    await open('#projects/no-such-project')
    const lost = await state()
    check('direct: an unknown project leads to the system view, and the address says so', lost.agree && lost.address === '#projects', lost)
    await page.evaluate((id) => (location.hash = `#projects/${id}`), second)
    await settle()
    const typed = await state()
    check('direct: an address typed in is followed', typed.agree && typed.address === `#projects/${second}`, typed)
    await page.keyboard.press('Escape')
    await settle()
    const left = await state()
    check('direct: and Esc steps back over it', left.agree && left.address === '#projects' && left.length === typed.length, left)
    await browser.close()
  },

  async layers() {
    const { browser, page, state, settle, open, back, forward, go, ids } = await start()
    await open('#simple')
    const length = (await state()).length
    const resume = async () => {
      await page.click('.simple__resume')
      await page.waitForFunction(() => document.querySelector('.resumeview')?.open)
      await settle()
    }
    await resume()
    const shown = await state()
    check('layers: the resume over the one-page view has an entry of its own', shown.resume && shown.address === '#simple' && shown.length === length + 1, shown)
    await back()
    await settle()
    const put = await state()
    check('layers: Back puts it away and leaves the page open', !put.resume && put.simple && put.agree, put)
    await forward()
    await settle()
    check('layers: Forward shows it again', (await state()).resume, await state())
    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('.simple .mast', { timeout: 60000 })
    await settle()
    check('layers: a reload keeps it open', (await state()).resume, await state())
    for (const way of ['Escape', 'Close']) {
      if (way === 'Escape') await page.keyboard.press('Escape')
      else await page.locator('.resumeview button', { hasText: 'Close' }).click()
      await settle()
      const s = await state()
      check(`layers: ${way} puts it away and steps back over its entry`, !s.resume && s.agree && s.length === length + 1 && (await page.evaluate(() => !history.state?.layer)), s)
      if (way === 'Escape') await resume()
    }
    // an enlarged picture of a project, on the one-page view
    const enlarge = page.locator('.simple .gallery__expand').first()
    await page.evaluate(() => document.getElementById('simple-projects')?.scrollIntoView())
    await page.waitForTimeout(900)
    await enlarge.evaluate((b) => b.click())
    await page.waitForSelector('.gallery__viewer[open]')
    await settle()
    await back()
    await settle()
    const pic = await state()
    check('layers: Back puts an enlarged picture away and leaves the page open', (await page.locator('.gallery__viewer[open]').count()) === 0 && pic.simple && pic.agree, pic)
    await forward()
    await page.waitForTimeout(500)
    await settle()
    check('layers: Forward to a picture that is gone does no harm', (await state()).agree && (await page.evaluate(() => !history.state?.layer)), await state())
    await enlarge.evaluate((b) => b.click())
    await page.waitForSelector('.gallery__viewer[open]')
    await page.keyboard.press('Escape')
    await settle()
    const esc = await state()
    check('layers: Esc puts it away the same', (await page.locator('.gallery__viewer[open]').count()) === 0 && esc.simple && esc.agree && (await page.evaluate(() => !history.state?.layer)), esc)
    check('layers: one Back then leaves the site', await leavesTheSite(page, back), await where(page))
    // over the cockpit
    await open('#resume')
    await page.locator('a:has-text("View the PDF")').click()
    await page.waitForFunction(() => document.querySelector('.resumeview')?.open)
    await settle()
    await back()
    await settle()
    const cockpit = await state()
    check('layers: the same over the cockpit', !cockpit.resume && cockpit.agree && cockpit.address === '#resume', cockpit)
    // and over a project's display
    const [first] = await ids()
    await open(`#projects/${first}`)
    await page.evaluate(() => window.__portfolio.director.setReading(true))
    await page.waitForTimeout(1100)
    await page.locator('.project .gallery__expand').evaluate((b) => b.click())
    await page.waitForSelector('.gallery__viewer[open]')
    await settle()
    await back()
    await settle()
    const probe = await state()
    check("layers: and over a project's display", (await page.locator('.gallery__viewer[open]').count()) === 0 && probe.agree && probe.address === `#projects/${first}`, probe)
    await browser.close()
  },

  async less() {
    const { browser, page, state, settle, open, back, forward, go, ids } = await start(true)
    await open()
    check('less: the page sees the setting', await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches && window.__portfolio.app.getState().reducedMotion))
    const [first] = await ids()
    const expect = async (name, address) => {
      const s = await state()
      check(`less: ${name}`, s.agree && s.address === address && (await page.evaluate(() => window.__portfolio.fx.blackout)) === 0, s)
    }
    await page.click('[data-key="launch"]')
    await settle()
    await expect('Launch', '#projects')
    await go.project(first)
    await expect('a project', `#projects/${first}`)
    await back()
    await settle()
    await expect('Back to the system', '#projects')
    await forward()
    await page.waitForTimeout(120)
    await back()
    await page.waitForTimeout(120)
    await back()
    await settle()
    await expect('fast steps end on the surface', '')
    await go.cockpit()
    await expect('the cockpit', '#about')
    await back()
    await settle()
    await expect('Back to the surface', '')
    await browser.close()
  },
}

for (const part of parts.length ? parts : PARTS) {
  began = Date.now()
  await run[part]().catch((e) => check(`${part}: ran to its end`, false, String(e).slice(0, 400)))
}
check('no errors', errors.length === 0, errors.slice(0, 5))
const failed = results.filter((r) => !r).length
console.log(`${results.length - failed}/${results.length} checks passed${useFirefox ? ' (Firefox)' : ''}`)
process.exit(failed ? 1 : 0)
