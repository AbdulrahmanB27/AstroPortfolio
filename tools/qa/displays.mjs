// Every project on the survey probe and every tab of the mission computer, one window size at a time.
//   node tools/qa/displays.mjs [--size 390x844] [--projects] [--cockpit] [--out folder] [--base http://localhost:5180/]
// From a distance: the whole summary can be read, clear of the fade, and the status line and the way to the next
// project are there. Zoomed in, at the top and at the foot of the page: the status line says how to go on or how to
// leave, the foot keeps one height, the links stand in one row at one height. Everywhere: no text runs past the
// display's margin, none is under 12 px on a phone or tablet, and all of it has a contrast of at least 4.5 against
// what is really behind it, read from the picture.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const [width, height] = opt('--size', '390x844').split('x').map(Number)
const base = opt('--base', 'http://localhost:5180/')
const out = opt('--out', '')
const both = !args.includes('--projects') && !args.includes('--cockpit')
const upright = width / height < 0.8
const touch = upright || height < 500
const SMALLEST = touch ? 12 : 11
if (out) mkdirSync(out, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
const ready = () => page.waitForFunction(() => window.__portfolio?.app.getState().sceneReady && !window.__portfolio.app.getState().busy, null, { timeout: 150000 })

let bad = 0
let faintest = { ratio: Infinity }
const report = (name, problems) => {
  if (problems.length) bad++
  console.log(`${problems.length ? 'FAIL' : 'PASS'}  ${name}${problems.length ? '  ' + problems.join('; ') : ''}`)
}

/** What the open display shows: every line of text that is in view and clear of the fade, with its size and place. */
const look = () =>
  page.evaluate(() => {
    const screen = document.querySelector('.screen.is-on')
    const scroller = screen.querySelector('.scrollcue')
    const scale = screen.getBoundingClientRect().width / screen.offsetWidth
    const box = scroller.getBoundingClientRect()
    const fade = /calc\(100% - ([\d.]+)px\)/.exec(getComputedStyle(scroller).maskImage || getComputedStyle(scroller).webkitMaskImage)
    const foot = box.bottom - (fade ? Number(fade[1]) * scale : 0)
    const texts = []
    /** Lines of the page that are below the fold, or held back because the fold would cut them. */
    let unread = 0
    const walk = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (!/[\p{L}\p{N}]/u.test(node.data)) continue
      const el = node.parentElement
      if (el.closest('[data-cut]') && getComputedStyle(el.closest('[data-cut]')).opacity === '0') {
        unread++
        continue
      }
      const range = document.createRange()
      range.selectNodeContents(node)
      const style = getComputedStyle(el)
      const inner = getComputedStyle(scroller)
      for (const r of range.getClientRects()) {
        if (r.width < 2 || r.height < 2) continue
        const scrolled = scroller.contains(el)
        if (scrolled && r.bottom > box.bottom) unread++
        if (scrolled && (r.top < box.top + 2 || r.bottom > foot + 1)) continue
        const right = scrolled ? box.right - parseFloat(inner.paddingRight) * scale : screen.getBoundingClientRect().right
        texts.push({ text: node.data.trim().slice(0, 32), size: parseFloat(style.fontSize) * scale, over: r.right - right, x: r.x, y: r.y, w: r.width, h: r.height })
      }
    }
    const rect = (s) => {
      const el = [...screen.querySelectorAll(s)].find((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
      return el ? (({ x, y, width, height, right, bottom }) => ({ x, y, width, height, right, bottom, text: el.innerText.replace(/\s+/g, ' ').trim() }))(el.getBoundingClientRect()) : null
    }
    const hidden = (el) => getComputedStyle(el).opacity === '0'
    const headless = [...scroller.querySelectorAll('h2, h3')].filter((h) => h.getClientRects().length && hidden(h) && h.nextElementSibling)
      .filter((h) => { const item = h.nextElementSibling.querySelector('li') ?? h.nextElementSibling; return !hidden(item) && item.getBoundingClientRect().top < box.bottom - 30 })
    return {
      texts,
      foot,
      headless: headless.map((h) => h.textContent),
      cue: rect('.screen__more .cue'),
      next: rect('.project__next'),
      status: rect('.project__foot') ?? rect('.screen__more'),
      summary: rect('.project__summary'),
      screen: rect('.screen__more') && (({ x, y, right, bottom }) => ({ x, y, right, bottom }))(screen.getBoundingClientRect()),
      links: [...screen.querySelectorAll('.project__links a')].filter((a) => a.getClientRects().length).map((a) => (({ y, height }) => ({ y, height }))(a.getBoundingClientRect())),
      unread,
      room: scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop,
    }
  })

const light = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
/** Contrast of each text in the picture: the commonest tone of its box against the tone furthest from that. */
async function contrast(texts) {
  const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const k = info.width / width
  const faint = []
  for (const t of texts) {
    const [x0, y0, x1, y1] = [t.x, t.y, t.x + t.w, t.y + t.h].map((v, i) => Math.max(0, Math.min((i % 2 ? info.height : info.width) - 1, Math.round(v * k))))
    const tones = []
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const at = (y * info.width + x) * 3
      tones.push(0.2126 * light(data[at] / 255) + 0.7152 * light(data[at + 1] / 255) + 0.0722 * light(data[at + 2] / 255))
    }
    if (tones.length < 40) continue
    tones.sort((a, b) => a - b)
    const ground = tones[Math.floor(tones.length / 2)]
    const [dark, bright] = [tones[Math.floor(tones.length * 0.015)], tones[Math.floor(tones.length * 0.985)]]
    const ratio = Math.max((bright + 0.05) / (ground + 0.05), (ground + 0.05) / (dark + 0.05))
    if (ratio < faintest.ratio) faintest = { ratio, text: t.text }
    if (ratio < 4.5) faint.push(`"${t.text}" ${ratio.toFixed(1)}`)
  }
  return faint
}

async function judge(name, state) {
  const v = await look()
  if (out) writeFileSync(`${out}/${width}x${height}_${name}_${state}.png`, await page.screenshot())
  const problems = []
  const small = v.texts.filter((t) => t.size < SMALLEST - 0.05)
  const over = v.texts.filter((t) => t.over > 1)
  const faint = await contrast(v.texts)
  if (small.length) problems.push(`under ${SMALLEST} px: ${small.slice(0, 3).map((t) => `"${t.text}" ${t.size.toFixed(1)}`).join(', ')}`)
  if (over.length) problems.push(`past the margin: ${over.slice(0, 3).map((t) => `"${t.text}" by ${t.over.toFixed(0)} px`).join(', ')}`)
  if (faint.length) problems.push(`too faint: ${faint.slice(0, 4).join(', ')}`)
  if (v.headless.length) problems.push(`shown without its heading: ${v.headless.join(', ')}`)
  if (!v.cue) problems.push('no status line')
  else if (v.cue.bottom > v.screen.bottom + 1 || v.cue.x < v.screen.x) problems.push('the status line is cut')
  return { v, problems }
}

/** Zooms in or out and waits for the camera to come to rest. */
async function read(on) {
  await page.evaluate((on) => window.__portfolio.director.setReading(on), on)
  await page.waitForFunction((on) => Math.abs(window.__portfolio.fx.read - (on ? 1 : 0)) < 0.0005, on, { timeout: 15000 })
  await page.waitForTimeout(300)
}

await page.goto(`${base}?view=orbit&t=6`)
await ready()
await page.waitForTimeout(600)

if (both || args.includes('--projects')) {
  const ids = await page.evaluate(() => window.__portfolio.app.getState().content.projects.map((p) => p.id))
  for (const id of ids) {
    await page.evaluate((id) => {
      const { director, app } = window.__portfolio
      if (app.getState().mode === 'project') { director.closeProject(); director.skip() }
      director.focusProject(id)
      director.skip()
    }, id)
    await page.waitForTimeout(700)
    await page.waitForFunction(() => [...document.querySelectorAll('.project img')].every((i) => i.complete && i.naturalWidth), null, { timeout: 15000 })
    await page.waitForTimeout(250)
    const far = await judge(id, 'far')
    if (!far.v.summary || far.v.summary.bottom > far.v.foot + 2) far.problems.push(`the summary ends ${(far.v.summary.bottom - far.v.foot).toFixed(0)} px into the fade`)
    if (!far.v.next) far.problems.push('no way to the next project')
    await read(true)
    const top = await judge(id, 'near')
    await page.evaluate(() => { const s = document.querySelector('.project .scrollcue'); s.scrollTop = s.scrollHeight })
    await page.waitForTimeout(300)
    const end = await judge(id, 'foot')
    for (const s of [top, end]) {
      const { cue, next, links } = s.v
      if (!next) s.problems.push('no way to the next project')
      if (links.some((l) => Math.abs(l.y - links[0].y) > 1 || Math.abs(l.height - links[0].height) > 1)) s.problems.push('the links are not one row of one height')
      if (cue && !(s.v.unread ? /more/i : /^(?!.*more).*zoom out/i).test(cue.text)) s.problems.push(`the status line says "${cue.text}" with ${s.v.unread} lines still to come`)
      if (cue && next && upright && Math.abs(cue.y + cue.height / 2 - next.y - next.height / 2) > 4) s.problems.push('the status line is in two rows')
    }
    if (end.v.room > 1) end.problems.push(`the page's foot cannot be reached (${end.v.room} px)`)
    if (Math.abs(top.v.status.height - end.v.status.height) > 0.5) end.problems.push('the foot changes its height with the status line')
    report(`${id} from a distance`, far.problems)
    report(`${id} zoomed in`, top.problems)
    report(`${id} at the foot of its page`, end.problems)
    await read(false)
  }
}
if (both || args.includes('--cockpit')) {
  await page.goto(`${base}?view=cockpit&tab=about&t=6`)
  await ready()
  await page.waitForTimeout(1200)
  for (const reading of [false, true]) {
    await read(reading)
    for (const tab of ['about', 'skills', 'resume', 'contact']) {
      await page.evaluate((tab) => window.__portfolio.app.getState().set({ tab }), tab)
      await page.waitForTimeout(700)
      const { problems } = await judge(tab, reading ? 'near' : 'far')
      report(`${tab} ${reading ? 'zoomed in' : 'from a distance'}`, problems)
      if (!reading) continue
      await page.evaluate(() => { const s = document.querySelector('.console .scrollcue'); s.scrollTop = s.scrollHeight })
      await page.waitForTimeout(300)
      report(`${tab} at the foot of its page`, (await judge(tab, 'foot')).problems)
    }
  }
}
await browser.close()
if (errors.length) console.log('errors', errors.slice(0, 3))
console.log(`${bad || errors.length ? 'FAIL' : 'PASS'}  displays at ${width}x${height}: ${bad} at fault; the faintest text has a contrast of ${faintest.ratio.toFixed(1)} ("${faintest.text}")`)
process.exit(bad || errors.length ? 1 : 0)
