// The keyboard must only ever stand on something the visitor can see, and must go where the visitor went.
//   node tools/qa/keyboard.mjs [walk|places|steps|sections ...] [--firefox] [--base http://localhost:5180/]     (no name: all four)
// 1. Every state of the 3D site: Tab right round the page, and each stop is a control that is on screen.
//    The cockpit's tabs: an arrow key chooses the next tab and the keyboard stands on it.
// 2. Going from place to place: the keyboard arrives with the visitor, never stays on a control that has been
//    hidden, and comes back to the control that led away. With the mouse the same happens unseen: no ring is
//    drawn and no planet is picked out.
// 3. The same by the browser's Back and Forward, also half way, in flight mode and at an address opened directly.
// 4. The simple view: a section link moves the keyboard to that section, so the next Tab is the first control
//    in it or after it, never the bar's next link.
import { chromium, firefox } from 'playwright-core'

const args = process.argv.slice(2)
const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'http://localhost:5180/'
const browser = args.includes('--firefox')
  ? await firefox.launch({ channel: 'moz-firefox', headless: true, timeout: 120000 })
  : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const PARTS = ['walk', 'places', 'steps', 'sections']
const wanted = (part) => !PARTS.some((p) => args.includes(p)) || args.includes(part)
const results = []
const check = (name, ok, extra = '') => {
  results.push(!!ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`)
}
const DESKTOP = { width: 1440, height: 900 }
const TABLET = { width: 820, height: 1180 }
const open = async (query, ready, viewport = DESKTOP) => {
  const page = await browser.newPage({ viewport })
  page.setDefaultTimeout(90000)
  await page.goto(base + query)
  await page.waitForSelector(ready, { timeout: 180000 })
  await page.waitForTimeout(1200)
  return page
}
/** Tabs until the keyboard is back where it began (or 60 stops) and says what each stop was. It may have begun half way: past the last stop it goes on from the top. */
const walk = async (page) => {
  const stops = []
  let round = false
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const r = el.getBoundingClientRect()
      const seen = el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight
      return { what: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 28)}"`, seen }
    })
    if (!stop) {
      if (round) break
      round = true
      continue
    }
    if (stops.length && stop.what === stops[0].what) break
    stops.push(stop)
  }
  return stops
}

if (wanted('walk')) for (const [name, query, ready, viewport] of [
  ['home', '?view=home', '.menu.is-on'],
  ['system view', '?view=orbit', '.labels.is-on'],
  ['project display', '?view=project', '.project.is-on'],
  ['cockpit', '?view=cockpit&tab=about', '.console.is-on'],
  // an upright screen has the list of projects as well, which must be gone when the system view is
  ['system view, upright', '?view=orbit', '.labels.is-on', TABLET],
  ['project display, upright', '?view=project', '.project.is-on', TABLET],
  ['cockpit, upright', '?view=cockpit&tab=about', '.console.is-on', TABLET],
]) {
  const page = await open(query, ready, viewport)
  const stops = await walk(page)
  const hidden = stops.filter((s) => !s.seen).map((s) => s.what)
  check(`${name}: every Tab stop can be seen`, stops.length > 0 && hidden.length === 0, hidden.length ? hidden : `${stops.length} stops`)
  await page.close()
}

if (wanted('walk')) {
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
  check('leaving Contact leaves only the surface to Tab through, from the one-page switch on round to the menu',
    remaining.length === 3 && remaining.every((stop) => stop.seen) && remaining[0].what.includes('simplelink'), remaining)
  await page.close()
}

/** Where the keyboard is, whether that can be seen, and whether a ring is drawn for it. */
const stand = (page) =>
  page.evaluate(() => {
    const el = document.activeElement
    const { mode, busy, hoverId } = window.__portfolio.app.getState()
    if (!el || el === document.body) return { on: null, mode, busy, hoverId }
    const seen = el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !el.closest('[aria-hidden="true"], [inert]')
    return { on: el.dataset.key ?? el.dataset.id ?? (el.id || String(el.className).split(' ')[0]), seen, ring: el.matches(':focus-visible'), mode, busy, hoverId }
  })
const arrived = async (page, mode) => {
  // on the way the keyboard may be nowhere, but never on something hidden
  let hidden = null
  for (let i = 0; i < 200; i++) {
    const s = await stand(page)
    if (s.busy && i > 1 && s.on && !s.seen) hidden = s.on
    if (!s.busy && s.mode === mode) break
    await page.waitForTimeout(60)
  }
  await page.waitForTimeout(500)
  return { ...(await stand(page)), hidden }
}

if (wanted('places')) for (const how of ['keys', 'mouse']) {
  const page = await open('?view=home', '.menu.is-on')
  const first = await page.evaluate(() => window.__portfolio.app.getState().content.projects[0].id)
  const use = async (selector) => {
    if (how === 'mouse') return page.click(selector)
    await page.focus(selector)
    await page.keyboard.press('Enter')
  }
  const ring = how === 'keys'
  const good = (s, on) => s.on === on && s.seen && s.hidden === null && (ring ? s.ring : !s.ring && s.hoverId === null)
  await use('[data-key="launch"]')
  await page.waitForTimeout(700)
  await page.keyboard.press('Escape')
  if (!ring) await page.mouse.move(700, 40)
  const system = await arrived(page, 'orbit')
  check(`${how}: Launch takes the keyboard to the star system`, system.on === 'labels' && system.seen && system.hidden === null && system.hoverId === null, system)
  if (ring) {
    await page.keyboard.press('Tab')
    const next = await stand(page)
    check('keys: and the next Tab is the first planet, picked out', next.on === first && next.ring && next.hoverId === first, next)
  }
  await use(`.plabel[data-id="${first}"]`)
  const project = await arrived(page, 'project')
  check(`${how}: opening a project takes it to the project's text`, project.on === 'project__inner' && project.seen && project.hidden === null && (ring || !project.ring), project)
  if (ring) await page.keyboard.press('Escape')
  else await page.click('.backbtn--arrow')
  if (!ring) await page.mouse.move(700, 40)
  const closed = await arrived(page, 'orbit')
  check(`${how}: closing it returns to that planet's label`, good(closed, first), closed)
  if (!ring) {
    await use(`.plabel[data-id="${first}"]`)
    await arrived(page, 'project')
    await page.mouse.move(700, 40)
    await page.keyboard.press('Escape')
    const escaped = await arrived(page, 'orbit')
    check('mouse: Esc closes it as quietly: no ring, and no planet picked out', good(escaped, first), escaped)
  }
  await use('.plabel[data-id="__home"]')
  const landed = await arrived(page, 'home')
  check(`${how}: landing returns to Launch`, good(landed, 'launch'), landed)
  await use('[data-key="cockpit"]')
  const cockpit = await arrived(page, 'cockpit')
  check(`${how}: the cockpit takes it to the open tab`, good(cockpit, 'tab-about'), cockpit)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  const out = await arrived(page, 'home')
  check(`${how}: and leaving returns to its button`, out.on === 'cockpit' && out.seen && out.hidden === null, out)
  // (the small line is the last thing on the surface to show)
  const lineShown = () => page.waitForFunction(() => +getComputedStyle(document.querySelector('.simplelink')).opacity > 0.9)
  for (const way of ['its way back', 'Back']) {
    await lineShown()
    await use('.simplelink')
    await page.waitForSelector('.simple .mast')
    if (way === 'Back') await page.evaluate(() => history.back())
    else await use('.simple__close')
    await page.waitForSelector('.simple', { state: 'detached' })
    await lineShown()
    const left = await stand(page)
    check(`${how}: ${way} from the one-page view returns to the line that opened it`, left.on === 'simple' && left.seen && (ring || !left.ring), left)
  }
  await page.close()
}

if (wanted('steps')) {
  // the browser's own steps, and the hidden flight mode, which has no control to stand on
  const page = await open(`?view=orbit`, '.labels.is-on')
  const first = await page.evaluate(() => window.__portfolio.app.getState().content.projects[0].id)
  await page.focus(`.plabel[data-id="${first}"]`)
  await page.keyboard.press('Enter')
  await arrived(page, 'project')
  await page.evaluate(() => history.back())
  await page.waitForTimeout(200)
  const back = await arrived(page, 'orbit')
  check('Back from a project returns to its label', back.on === first && back.seen && back.hidden === null, back)
  await page.evaluate(() => history.forward())
  await page.waitForTimeout(200)
  const forward = await arrived(page, 'project')
  check('Forward goes to its text again', forward.on === 'project__inner' && forward.seen && forward.hidden === null, forward)
  await page.keyboard.press('Escape')
  await arrived(page, 'orbit')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  await page.evaluate(() => history.back())
  await page.waitForTimeout(200)
  const turned = await arrived(page, 'orbit')
  check('Back half way to a project returns to its label', turned.on === first && turned.seen && turned.hidden === null, turned)
  for (const k of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) await page.keyboard.press(k)
  const flying = await arrived(page, 'flight')
  check('in flight the keyboard stands on nothing hidden', flying.mode === 'flight' && (flying.on === null || flying.seen), flying)
  await page.keyboard.press('Escape')
  const down = await arrived(page, 'orbit')
  check('and it comes back to the system after', down.on !== null && down.seen && down.hidden === null, down)
  await page.close()
  // on an upright screen a project can be opened from the list, and the keyboard comes back to its row there
  const upright = await open('?view=orbit', '.labels.is-on', TABLET)
  await upright.focus(`.pindex [data-id="${first}"]`)
  await upright.keyboard.press('Enter')
  await upright.waitForTimeout(400)
  await arrived(upright, 'project')
  await upright.keyboard.press('Escape')
  await arrived(upright, 'orbit')
  const row = await upright.evaluate(() => !!document.activeElement.closest('.pindex') && document.activeElement.dataset.id)
  check('closing a project opened from the list returns to its row', row === first, row)
  await upright.close()
  // the resume's pages come up at once when Forward leads to them, while the scene is still on its way to the cockpit
  const pages = await open('', '.loader.is-done')
  await pages.evaluate(() => window.__portfolio.director.skip())
  await arrived(pages, 'home')
  await pages.focus('[data-key="launch"]')
  await pages.keyboard.press('Enter')
  await pages.waitForTimeout(1200)
  await pages.evaluate(() => history.back())
  await pages.waitForTimeout(200)
  const grounded = await arrived(pages, 'home')
  check('Back in the middle of a launch returns to Launch', grounded.on === 'launch' && grounded.seen && grounded.hidden === null, grounded)
  await pages.focus('[data-key="cockpit"]')
  await pages.keyboard.press('Enter')
  await arrived(pages, 'cockpit')
  await pages.click('#tab-resume')
  await pages.locator('.console a', { hasText: 'View the PDF' }).click()
  await pages.waitForFunction(() => document.querySelector('.resumeview')?.open)
  await pages.evaluate(() => history.go(-2))
  await pages.waitForTimeout(200)
  await arrived(pages, 'home')
  await pages.evaluate(() => history.go(2))
  await pages.waitForTimeout(200)
  await arrived(pages, 'cockpit')
  const over = await stand(pages)
  await pages.keyboard.press('Escape')
  await pages.waitForTimeout(600)
  const under = await stand(pages)
  check("the resume's pages, opened by Forward on the way, give the keyboard to the cockpit under them", over.on !== null && over.seen && under.on === 'tab-resume' && under.seen, { over, under })
  await pages.close()
  // an address opened directly moves nothing: the first Tab starts at the top of what is shown
  const direct = await open(`#projects/${first}`, '.project.is-on')
  const start = await stand(direct)
  check('a project opened by its address draws no ring', start.on === null || (start.seen && !start.ring), start)
  await direct.keyboard.press('Tab')
  const tabbed = await stand(direct)
  check('and the first Tab lands on something that can be seen', tabbed.on !== null && tabbed.seen, tabbed)
  await direct.close()
}

if (wanted('sections')) {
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
