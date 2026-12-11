// What the simple view's scroll effects cost.
//   node tools/qa/scrollcost.mjs [--size 1366x768] [--ratio 1] [--slow 6] [--base http://localhost:5180/]
// The page is scrolled from top to bottom, one step a frame, once with the effects running and once with them
// off (reduced motion) as the baseline.
//   1. At full speed, the browser's own counts are read before and after: how many layouts and style passes a
//      frame of scrolling took, and how much main-thread time. The run fails if the effects cause more than
//      LAYOUTS_ALLOWED layouts a frame. That count is exact and repeats: an effect that changes a size or a
//      position lays the page out on every frame it runs (0.5 a frame while the chart's hand changed its
//      width, 0.09 without that).
//   2. The time the effects add to a frame is printed, not judged: on the development laptop it came out
//      between 0.9 and 2.4 ms over a dozen runs of the same code, mostly about 1.2. Nearly all of it is the
//      browser working out the styles of the few elements a number is written on.
//   3. On a processor slowed by the DevTools protocol, frames over 25 ms are counted as missed. Also printed,
//      not judged: the baseline alone went from 9 to 37 missed frames between runs on an idle machine.
// To find which effect costs: FX_DROP='.chart__orbits, .sskills > div' stops the numbers being written on
// those elements (so they rest where the stylesheet puts them); FX_OFF='<css>' adds a style rule;
// --cost-only skips the slowed pass.
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const base = opt('--base', 'http://localhost:5180/')
const [width, height] = opt('--size', '1366x768').split('x').map(Number)
const ratio = Number(opt('--ratio', '1'))
const slow = Number(opt('--slow', '6'))
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })

const LAYOUTS_ALLOWED = 0.25
const COUNTED = ['TaskDuration', 'ScriptDuration', 'RecalcStyleDuration', 'LayoutDuration', 'RecalcStyleCount', 'LayoutCount']

async function run(reduced, rate) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: ratio, isMobile: width < 700, hasTouch: width < 700, reducedMotion: reduced ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  await page.goto(`${base}#simple`, { waitUntil: 'load' })
  await page.waitForSelector('.simple', { timeout: 150000 })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1500)
  if (process.env.FX_OFF) await page.addStyleTag({ content: process.env.FX_OFF })
  if (process.env.FX_DROP) await page.evaluate((sel) => document.querySelectorAll(sel).forEach((el) => (el.style.setProperty = () => {})), process.env.FX_DROP)
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  await cdp.send('Performance.enable')
  const counts = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.filter((m) => COUNTED.includes(m.name)).map((m) => [m.name, m.value]))
  const before = await counts()
  const result = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const root = document.querySelector('.simple')
        const end = root.scrollHeight - root.clientHeight
        const topOf = (el) => el.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - root.clientHeight
        // where each part of the page starts to come into view
        const parts = [['header', -1e9], ...['projects', 'about', 'experience', 'skills', 'contact'].map((id) => [id, topOf(document.getElementById(`simple-${id}`))]), ['foot', topOf(document.querySelector('.simple__foot'))]]
        const frames = []
        let last = performance.now()
        const step = (now) => {
          frames.push([now - last, root.scrollTop])
          last = now
          if (root.scrollTop >= end - 1) {
            const seen = {}
            const missed = {}
            for (const [ms, y] of frames.slice(3)) {
              const part = parts.filter(([, top]) => y >= top).pop()[0]
              seen[part] = (seen[part] || 0) + 1
              if (ms > 25) missed[part] = (missed[part] || 0) + 1
            }
            const sorted = frames.slice(3).map(([ms]) => ms).sort((a, b) => a - b)
            const at = (q) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] * 10) / 10
            resolve({ frames: sorted.length, missed: sorted.filter((ms) => ms > 25).length, p95: at(0.95), p99: at(0.99), worst: at(1), byPart: Object.keys(seen).map((k) => `${k} ${missed[k] || 0}/${seen[k]}`).join(', ') })
            return
          }
          root.scrollTop = Math.min(end, root.scrollTop + 14)
          requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
      }),
  )
  const after = await counts()
  const perFrame = (name) => Math.round(((after[name] - before[name]) * 1000 * 100) / result.frames) / 100
  result.ms = { all: perFrame('TaskDuration'), script: perFrame('ScriptDuration'), style: perFrame('RecalcStyleDuration'), layout: perFrame('LayoutDuration') }
  const aFrame = (name) => Math.round(((after[name] - before[name]) / result.frames) * 100) / 100
  result.perFrame = { restyles: aFrame('RecalcStyleCount'), layouts: aFrame('LayoutCount') }
  await ctx.close()
  return result
}

console.log(`${width}x${height} at ratio ${ratio}`)
const costOn = await run(false, 1)
const costOff = await run(true, 1)
const added = Math.round((costOn.ms.all - costOff.ms.all) * 100) / 100
console.log('main thread, ms a frame, effects on :', JSON.stringify(costOn.ms), JSON.stringify(costOn.perFrame))
console.log('main thread, ms a frame, effects off:', JSON.stringify(costOff.ms), JSON.stringify(costOff.perFrame))
console.log(`the effects add ${added} ms to a frame (${Math.round(added * slow * 10) / 10} ms on a processor ${slow} times slower)`)
if (!args.includes('--cost-only')) {
  const brief = ({ frames, missed, p95, p99, worst, byPart }) => JSON.stringify({ frames, missed, p95, p99, worst, byPart })
  const on = await run(false, slow)
  console.log(`slowed ${slow} times, effects on :`, brief(on))
  const off = await run(true, slow)
  console.log(`slowed ${slow} times, effects off:`, brief(off))
}
await browser.close()
const steady = costOn.perFrame.layouts <= LAYOUTS_ALLOWED
console.log(steady ? `PASS  no effect lays the page out (${costOn.perFrame.layouts} layouts a frame, ${LAYOUTS_ALLOWED} allowed)` : `FAIL  an effect lays the page out: ${costOn.perFrame.layouts} layouts a frame, ${LAYOUTS_ALLOWED} allowed`)
process.exitCode = steady ? 0 : 1
