// The simple view: screenshots down the page at several sizes, and checks of what it promises.
//   node tools/qa/simple.mjs <label> [--firefox] [--only 1366,390] [--base http://localhost:5180/]
import { chromium, firefox } from 'playwright-core'
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const label = args[0] && !args[0].startsWith('--') ? args[0] : 'simple'
const base = opt('--base', 'http://localhost:5180/')
const useFirefox = args.includes('--firefox')
// --only 1366,390 runs just those widths
const only = args.includes('--only') ? opt('--only').split(',').map(Number) : null
const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tasks', 'captures', label)
mkdirSync(out, { recursive: true })
// The chart of the system needs 1180 px; below that the projects are a list. From 1280 px wide and 620 px tall
// the scroll carries the reader through two scenes that hold still: the system turns, experience is flown.
const SIZES = [[1920, 1080], [1366, 768], [1280, 680], [1180, 820], [1024, 768], [900, 700], [768, 1024], [390, 844], [360, 640]]

const browser = useFirefox
  ? await firefox.launch({ channel: 'moz-firefox', headless: true, timeout: 120000 })
  : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] })
let pass = 0
let fail = 0
const check = (name, ok, extra = '') => {
  ok ? pass++ : fail++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${extra}`)
}
for (const [width, height] of only ? SIZES.filter(([w]) => only.includes(w)) : SIZES) {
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
  await page.waitForFunction(() => [...document.querySelectorAll('.mast__sun, .mast__ground')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(900)
  const shot = (name) => page.screenshot({ path: join(out, `${tag}_${name}${useFirefox ? '_ff' : ''}.png`) })
  // scroll the page's own scroller: scrollIntoView would also shift the fixed layers underneath
  const scrollTo = async (selector, at = 0.3) => {
    await page.evaluate(([sel, k]) => { const r = document.querySelector('.simple'); const el = document.querySelector(sel); r.scrollTo({ top: r.scrollTop + el.getBoundingClientRect().top - innerHeight * k }) }, [selector, at])
    await page.waitForTimeout(450)
  }
  await shot('1_top')
  const info = await page.evaluate(async () => {
    const root = document.querySelector('.simple')
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) } }
    const still = document.querySelector('.mast__sun')
    const figure = document.querySelector('.mast__ground')
    const resume = document.querySelector('.mast__actions a')
    const words = [...document.querySelectorAll('.mast h1 span')].map(box)
    // the orbit round the last word: where its line runs (both halves), and the body at its end
    const ringBody = document.querySelector('.mast__ring--near circle')
    const ringPaths = [...document.querySelectorAll('.mast__ring path')].map((path) => path.getBoundingClientRect())
    const ringLine = ringPaths.length ? { left: Math.round(Math.min(...ringPaths.map((r) => r.left))), low: Math.round(Math.max(...ringPaths.map((r) => r.bottom))) } : null
    // every line of text in the header, as the boxes its letters fill
    const lines = [...document.querySelectorAll('.mast h1 > span, .mast__role, .mast__tagline, .mast__actions > *')].flatMap((el) => {
      if (el.parentElement.tagName === 'H1' || el.closest('.mast__actions')) return [box(el)]
      const range = document.createRange()
      range.selectNodeContents(el)
      return [...range.getClientRects()].filter((r) => r.width > 4 && r.height > 4).map((r) => ({ x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }))
    })
    // The ridge and the astronaut are one picture with a see-through ground. Which of its points are solid is
    // read from the picture itself, and counted behind every line of text.
    const groundBehind = await (async () => {
      await figure.decode().catch(() => {})
      const w = 1100
      const h = Math.round((w * figure.naturalHeight) / figure.naturalWidth)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      ctx.drawImage(figure, 0, 0, w, h)
      const alpha = ctx.getImageData(0, 0, w, h).data
      const g = figure.getBoundingClientRect()
      let solid = 0
      let hits = 0
      for (let i = 3; i < alpha.length; i += 4) if (alpha[i] > 200) solid++
      for (const l of lines) {
        for (let y = l.y; y <= l.b; y += 3) {
          for (let x = l.x; x <= l.r; x += 3) {
            const px = Math.floor(((x - g.left) / g.width) * w)
            const py = Math.floor(((y - g.top) / g.height) * h)
            if (px >= 0 && px < w && py >= 0 && py < h && alpha[(py * w + px) * 4 + 3] > 48) hits++
          }
        }
      }
      return { solid: Math.round((solid / (w * h)) * 100), hits }
    })()
    const groups = [...document.querySelectorAll('.sskills > div')]
    return {
      ring: ringBody && ringLine ? { body: box(ringBody), line: ringLine } : null,
      roleTop: Math.round(document.querySelector('.mast__role').getBoundingClientRect().top),
      skills: {
        rows: groups.length,
        want: window.__portfolio.app.getState().content.skills.length,
        bars: document.querySelectorAll('.sskills progress, .sskills meter, .sskills [role="progressbar"]').length,
        percent: /\d\s*%/.test(document.querySelector('.sskills')?.textContent ?? ''),
        inside: groups.every((g) => [...g.querySelectorAll('li')].every((li) => li.getBoundingClientRect().right <= innerWidth + 1)),
        // the stroke before the first tool of a line lies wholly outside the column, which cuts it off
        strokes: groups.flatMap((g) => {
          const column = g.querySelector('dd')
          const edge = column.getBoundingClientRect().left
          const cuts = ['clip', 'hidden'].includes(getComputedStyle(column).overflowX)
          return [...g.querySelectorAll('li')]
            .filter((li) => li.getBoundingClientRect().left < edge - 1)
            .map((li) => ({ cuts, over: Math.round((li.getBoundingClientRect().left + parseFloat(getComputedStyle(li, '::before').width) - edge) * 10) / 10 }))
        }),
      },
      canvasInside: !!root.querySelector('canvas'),
      still: { ok: still.complete && still.naturalWidth > 0, src: still.currentSrc.split('/').pop(), ...box(still) },
      figure: figure.complete && figure.naturalWidth > 0,
      ground: box(figure),
      lines,
      groundBehind,
      background: getComputedStyle(root).backgroundImage.split('gradient').length - 1,
      words,
      nameSize: parseFloat(getComputedStyle(document.querySelector('.mast h1')).fontSize),
      nameRoom: Math.round(document.querySelector('.mast h1').getBoundingClientRect().width),
      h1: { text: document.querySelector('.mast h1').textContent, ...box(document.querySelector('.mast h1')) },
      resume: resume ? box(resume) : null,
      facts: [...document.querySelectorAll('.facts dt')].map((d) => d.textContent),
      factsInAbout: !!document.querySelector('#simple-about .facts'),
      lastWordSize: parseFloat(getComputedStyle(document.querySelector('.mast h1 > span:last-child')).fontSize),
      bar: { ground: getComputedStyle(document.querySelector('.simple__bar')).backgroundColor, b: Math.round(document.querySelector('.simple__bar').getBoundingClientRect().bottom) },
      strip: {
        text: document.querySelector('.strip')?.textContent ?? '',
        school: window.__portfolio.app.getState().content.education[0] ?? null,
        // how far its widest part reaches past the page's own right edge (the strip does not wrap)
        past: Math.round(Math.max(...[...document.querySelectorAll('.strip > *')].filter((el) => getComputedStyle(el).display !== 'none').map((el) => el.getBoundingClientRect().right)) - document.querySelector('.strip').getBoundingClientRect().right),
      },
      // how many lines each part of the role takes: a line may break between two parts, never inside one
      roleParts: [...document.querySelectorAll('.mast__role em')].map((part) => {
        const range = document.createRange()
        range.selectNodeContents(part)
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size
      }),
      // where the resume can be had from, besides the header's button: the bar, or Contact where the bar has no room
      resumeIn: ['.simple__resume', '.scontact__resume'].filter((sel) => document.querySelector(sel)?.getClientRects().length),
      headings: [...root.querySelectorAll('h1, h2, h3, h4, h5')].filter((h) => h.getClientRects().length).map((h) => Number(h.tagName[1])),
      factRows: Object.values(Object.groupBy([...document.querySelectorAll('.facts dl > div')], (d) => Math.round(d.getBoundingClientRect().top))).map((row) => row.length),
      workTop: Math.round(document.querySelector('#simple-projects h2').getBoundingClientRect().top),
      buttons: [...document.querySelectorAll('.mast__actions .slant')].map((b) => b.textContent.trim()),
      scenes: { orbit: document.querySelectorAll('.orbit').length, flight: document.querySelectorAll('.flight').length },
      want: window.__portfolio.app.getState().content.projects.length,
      chart: document.querySelectorAll('.chart__planet').length,
      rows: document.querySelectorAll('.plist__row').length,
      overflowX: root.scrollWidth - root.clientWidth,
      pageHeight: root.scrollHeight,
      animations: document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity).length,
    }
  })
  const wide = width >= 1180
  const rails = width >= 1280 && height >= 620
  // a colour's opacity, from the form the browser reports it in
  const opacityOf = (colour) => (colour.startsWith('rgba') ? Number(colour.split(',')[3].replace(')', '')) : 1)
  check(`${tag}: no 3D canvas in the page, and nothing animates on a loop`, !info.canvasInside && info.animations === 0, `looping animations ${info.animations}`)
  check(`${tag}: the drawn star and the astronaut loaded, and the star is on screen`, info.still.ok && info.figure && info.still.w >= 200 && info.still.b > 60 && info.still.y < height, JSON.stringify(info.still))
  check(`${tag}: a painted sky, not a flat colour`, info.background >= 3, `${info.background} layers`)
  // the name is the picture: its longest word fills the column, no word is cut off, and it is set large
  const widest = Math.max(...info.words.map((w) => w.w))
  check(`${tag}: the name is set as large as its column allows, and no word is cut off`, info.words.every((w) => w.x >= 0 && w.r <= width + 1) && (widest >= info.nameRoom * 0.93 || info.nameSize >= 175) && info.nameSize >= 38, `type ${info.nameSize}px, widest word ${widest}px of ${info.nameRoom}px`)
  check(`${tag}: the last word of the name is set larger than the first`, info.lastWordSize >= info.nameSize * 1.3, `${info.lastWordSize}px against ${info.nameSize}px`)
  // the orbit round the last word is placed from the word: its body is beside the word, its line clear of the text under it
  const lastWord = info.words[info.words.length - 1]
  check(`${tag}: the orbit round the name ends on a body beside the last word, and keeps clear of the line under it`, !!info.ring && info.ring.body.x >= lastWord.r - 2 && info.ring.body.r <= width && info.ring.line.left >= 0 && info.ring.line.low <= info.roleTop, JSON.stringify({ ring: info.ring, word: lastWord, roleTop: info.roleTop }))
  // Beside the name, the star's light (in its picture the disc, its glow and the dust off its limb reach 0.452
  // of the width from the centre) begins to the right of the name: the name stands on dark ground.
  if (width >= 900) {
    const nameRight = Math.max(...info.words.map((w) => w.r))
    const light = info.still.x + info.still.w / 2 - info.still.w * 0.452
    check(`${tag}: the star's light begins to the right of the name`, light >= nameRight + 8, `light from ${Math.round(light)}px, name ends ${nameRight}px, star ${info.still.w}px wide`)
  }
  // The star stands behind the ridge as in the owner's concept: its whole top limb is under the bar (in its
  // picture the disc is 0.4 of the width out from the middle), and its middle is down at the ridge's foot.
  {
    const discTop = info.still.y + info.still.w * 0.1
    const middle = info.still.y + info.still.w / 2
    check(`${tag}: the star's top limb is whole under the bar, and its middle is down behind the ridge`, discTop >= info.bar.b - 2 && discTop <= info.bar.b + 40 && middle >= info.ground.y + info.ground.h * 0.6, `disc top ${Math.round(discTop)}px, bar ends ${info.bar.b}px, middle ${Math.round(middle)}px, ridge from ${info.ground.y}px to ${info.ground.b}px`)
  }
  // The astronaut and the ridge are one picture. Nothing solid in it may be behind a line of text (counted
  // from the picture's own see-through ground), and the window must not cut the astronaut, whose middle is
  // 22.5% of the way along the picture.
  {
    const g = info.ground
    const figure = { x: Math.round(g.x + g.w * 0.13), r: Math.round(g.x + g.w * 0.32) }
    check(`${tag}: the astronaut and the ridge keep clear of every line of text, and the astronaut is whole`, info.lines.length >= 5 && info.groundBehind.solid >= 8 && info.groundBehind.hits === 0 && figure.x >= 0 && figure.r <= width + 1, JSON.stringify({ figure, behind: info.groundBehind, lines: info.lines.length }))
  }
  // the bar: clear over the star while the page is at its top (beside the name), solid where the drawing is a band
  check(`${tag}: the bar is ${width >= 900 ? 'clear at the top of the page' : 'solid from the start'}`, width >= 900 ? opacityOf(info.bar.ground) === 0 : opacityOf(info.bar.ground) === 1, info.bar.ground)
  check(`${tag}: two actions under the pitch, and the strip under the header says the degree and when it is finished`, info.buttons.length === 2 && info.strip.text.includes(info.strip.school.degree) && info.strip.text.includes(info.strip.school.end.replace(/^expected /i, '')), JSON.stringify({ buttons: info.buttons, strip: info.strip.text }))
  check(`${tag}: no part of the role is broken over two lines`, info.roleParts.length > 0 && info.roleParts.every((lines) => lines === 1), info.roleParts.join(', '))
  check(`${tag}: the resume is in the bar, or in Contact where the bar has no room for it`, info.resumeIn.join() === (width > 760 ? '.simple__resume' : '.scontact__resume'), info.resumeIn.join(', '))
  check(`${tag}: no heading skips a level`, info.headings[0] === 1 && info.headings.every((level, i) => i === 0 || level <= info.headings[i - 1] + 1), info.headings.join(''))
  check(`${tag}: no fact stands alone on a line`, info.factRows.every((n) => n === info.factRows[0] && n > 1), info.factRows.join(' + '))
  check(`${tag}: the strip fits the page`, info.strip.past <= 1, `${info.strip.past}px past its right edge`)
  if (width >= 900) check(`${tag}: the projects begin in the first screen`, info.workTop > info.bar.b && info.workTop < height - 40, `heading at ${info.workTop}px of ${height}px`)
  check(`${tag}: the scroll ${rails ? 'carries the reader through the turning system and the flight path' : 'only scrolls the page at this size'}`, info.scenes.orbit === (rails ? 1 : 0) && info.scenes.flight === (rails ? 1 : 0), JSON.stringify(info.scenes))
  // Beside the text, the star's orbits pass behind what is said under the name and the star stands next to it.
  // Neither may show through a line: with the letters made see-through, each line's strip is plain dark ground
  // (about 10 of 255; an orbit line or the star's dots are several times that).
  if (width >= 900) {
    const hide = await page.addStyleTag({ content: '.mast h1 > span, .mast__role, .mast__role::before, .mast__tagline { color: transparent !important }' })
    // every word of the name but the last (an orbit is drawn round that one on purpose), the role and the pitch
    const strips = await page.evaluate(() =>
      [...document.querySelectorAll('.mast h1 > span:not(:last-child), .mast__role, .mast__tagline')].flatMap((el) => {
        // a word of the name is its own line, as tall as the line; the letters' own box is taller and reaches
        // into the next word, where the orbit is
        const range = document.createRange()
        range.selectNodeContents(el)
        const rects = el.parentElement.tagName === 'H1' ? [el.getBoundingClientRect()] : [...range.getClientRects()]
        return rects.filter((r) => r.width > 4 && r.height > 4).map((r) => ({ x: Math.floor(r.left), y: Math.floor(r.top), width: Math.ceil(r.width), height: Math.ceil(r.height) }))
      }),
    )
    // a point of the painted sky may lie behind a line (a pixel or two); a line or the star's dots are hundreds
    let lit = 0
    let brightest = 0
    for (const clip of strips) {
      const { data } = await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      for (let i = 0; i < data.length; i += 3) {
        const value = Math.max(data[i], data[i + 1], data[i + 2])
        if (value > brightest) brightest = value
        if (value > 28) lit++
      }
    }
    await hide.evaluate((el) => el.remove())
    check(`${tag}: nothing of the drawing shows through the name or the lines under it`, strips.length >= 3 && lit <= 12, `${strips.length} lines, ${lit} lit points behind them, brightest ${brightest} of 255`)
  }
  check(`${tag}: no line of skills starts with a stroke`, info.skills.strokes.length >= info.skills.rows && info.skills.strokes.every((k) => k.cuts && Math.abs(k.over) <= 0.6), JSON.stringify(info.skills.strokes.slice(0, 6)))
  check(`${tag}: skills are named in a row for each group, with no bars or percentages`, info.skills.rows === info.skills.want && info.skills.rows > 0 && info.skills.bars === 0 && !info.skills.percent && info.skills.inside, JSON.stringify(info.skills))
  check(`${tag}: the name is on screen at the top`, info.h1.y > 0 && info.h1.b < height && info.h1.x >= 0 && info.h1.r <= width, JSON.stringify(info.h1))
  check(`${tag}: the resume is one click away without scrolling`, !!info.resume && info.resume.y > 0 && info.resume.b <= height && info.resume.r <= width, JSON.stringify(info.resume))
  check(`${tag}: degree, graduation, place and goal are stated at the top of About`, info.facts.length >= 3 && info.factsInAbout, info.facts.join(', '))
  check(`${tag}: nothing wider than the window`, info.overflowX <= 0, `overflow ${info.overflowX}px`)
  check(`${tag}: projects are ${wide ? 'a chart of the system' : 'a list'} at this width, one entry per project`, wide ? info.chart === info.want && info.rows === 0 : info.rows === info.want && info.chart === 0, `chart ${info.chart}, rows ${info.rows}, projects ${info.want}`)

  if (wide) {
    const panelSel = rails ? '.orbit__panels' : '.pchart__panels'
    // the turning scene: scroll to where project `k` rests at the reading line (a half is half-way to the next)
    const orbitTo = async (k) => {
      await page.evaluate((k) => {
        const r = document.querySelector('.simple')
        const track = document.querySelector('.orbit')
        const stage = document.querySelector('.orbit__stage')
        const steps = document.querySelectorAll('.orbit__panels .pcard').length - 1
        // the scene is held a little past the last project (--held-past), which is not part of the clock
        const past = parseFloat(getComputedStyle(track).getPropertyValue('--held-past')) || 0
        r.scrollTo({ top: r.scrollTop + track.getBoundingClientRect().top - parseFloat(getComputedStyle(stage).top) + ((track.offsetHeight - stage.offsetHeight - past) * k) / steps })
      }, k)
      await page.waitForTimeout(500)
      // the panels change over in a short transition, which is let finish before anything is read
      await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))), new Promise((done) => setTimeout(done, 1500))]))
    }
    if (rails) await orbitTo(0)
    else await scrollTo('.chart', 0.14)
    const readMap = () => page.evaluate(() => {
      const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom } }
      const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1.5 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1.5
      const planets = [...document.querySelectorAll('.chart__planet')]
      // a label with no clear place at this turn of the system is not shown, and so covers nothing
      const showing = planets.map((p) => Number(getComputedStyle(p.querySelector('.chart__label')).opacity) > 0.5)
      const labels = planets.map((p) => rect(p.querySelector('.chart__label')))
      const discs = planets.map((p) => rect(p.querySelector('.planet__disc')))
      const star = rect(document.querySelector('.chart__star'))
      const frame = rect(document.querySelector('.chart__map'))
      const clashes = []
      labels.forEach((l, i) => {
        if (!showing[i]) return
        labels.forEach((m, j) => j > i && showing[j] && hit(l, m) && clashes.push(`labels ${i}+${j}`))
        discs.forEach((d, j) => j !== i && hit(l, d) && clashes.push(`label ${i} on planet ${j}`))
        if (hit(l, star)) clashes.push(`label ${i} on the star`)
        if (l.x < frame.x - 2 || l.r > frame.r + 2 || l.y < frame.y - 2 || l.b > frame.b + 2) clashes.push(`label ${i} outside the chart`)
      })
      discs.forEach((d, i) => discs.forEach((e, j) => j > i && hit(d, e) && clashes.push(`planets ${i}+${j}`)))
      const pickedAt = planets.findIndex((p) => p.classList.contains('is-picked'))
      return {
        clashes,
        colours: new Set(planets.map((p) => getComputedStyle(p.querySelector('.planet')).getPropertyValue('--a'))).size,
        labelFont: parseFloat(getComputedStyle(planets[0]).fontSize),
        picked: planets[pickedAt]?.querySelector('.chart__label b')?.textContent,
        // where the picked planet stands from the star: right of it and above it is the reading line
        fromStar: pickedAt < 0 ? null : { x: Math.round((discs[pickedAt].x + discs[pickedAt].r - star.x - star.r) / 2), y: Math.round((discs[pickedAt].y + discs[pickedAt].b - star.y - star.b) / 2) },
        places: discs.map((d) => `${Math.round(d.x)},${Math.round(d.y)}`),
        labelsShown: showing.filter(Boolean).length,
        pickedShown: pickedAt >= 0 && showing[pickedAt],
        orbits: document.querySelectorAll('.chart__orbits ellipse').length,
      }
    })
    const map = await readMap()
    check(`${tag}: every planet has its own colours and a label that can be read`, map.colours >= Math.min(info.want, 5) && map.labelFont >= 11, `${map.colours} colours, label type ${map.labelFont}px`)
    check(`${tag}: no label covers another label, a planet or the star, or leaves the chart`, map.clashes.length === 0, map.clashes.slice(0, 4).join('; '))
    const panels = await page.evaluate((sel) => ({ count: document.querySelectorAll(`${sel} .pcard`).length, titles: [...document.querySelectorAll(`${sel} .pcard h3`)].map((h) => h.textContent), pictures: document.querySelectorAll(`${sel} .pcard .pcard__image`).length, summaries: document.querySelectorAll(`${sel} .pcard .pcard__summary`).length }), panelSel)
    check(`${tag}: every project is on the page in full beside the chart, nothing behind a click`, panels.count === info.want && panels.pictures === info.want && panels.summaries === info.want, JSON.stringify({ ...panels, titles: panels.titles.length }))
    check(`${tag}: the chart marks the first project from the start`, !!map.picked && map.picked === panels.titles[0], `${map.picked} / ${panels.titles[0]}`)
    const reading = () =>
      page.evaluate((sel) => {
        const pressed = document.querySelector('.chart__planet[aria-pressed="true"] .chart__label b')?.textContent
        const all = [...document.querySelectorAll(`${sel} .pcard`)]
        const head = all.map((c) => c.querySelector('h3')).find((h) => h.textContent === pressed)
        const chart = document.querySelector('.chart__map').getBoundingClientRect()
        const seen = all.filter((c) => Number(getComputedStyle(c).opacity) > 0.02)
        const stage = document.querySelector('.orbit__stage')
        return {
          pressed,
          lit: document.querySelectorAll('.chart__orbits ellipse.is-picked').length,
          headTop: head ? Math.round(head.getBoundingClientRect().top) : null,
          chartTop: Math.round(chart.top),
          chartBottom: Math.round(chart.bottom),
          // the turning scene shows one panel at a time
          seen: seen.map((c) => c.querySelector('h3').textContent),
          opacity: seen.length ? Math.round(Number(getComputedStyle(seen[0]).opacity) * 100) / 100 : 0,
          turning: !!document.querySelector('.chart__map.is-turning'),
          held: stage ? Math.round(stage.getBoundingClientRect().top - parseFloat(getComputedStyle(stage).top)) : null,
        }
      }, panelSel)
    // a project is up when the chart marks it and its head is in the upper part of the window; in the turning
    // scene, when it is also the only panel showing and the scene has not left its place
    const isUp = (r, title) => r.pressed === title && r.lit === 1 && r.headTop !== null && r.headTop > 0 && r.headTop < height * 0.6 && (!rails || (r.seen.length === 1 && r.seen[0] === title && r.opacity === 1 && !r.turning && r.held === 0))

    if (rails) {
      const first = await reading()
      check(`${tag}: at rest the first project's planet is at the reading line, and only its panel shows`, isUp(first, panels.titles[0]) && map.fromStar.x > 0 && map.fromStar.y < 0 && map.pickedShown && map.labelsShown >= info.want - 1, JSON.stringify({ first, fromStar: map.fromStar, labels: map.labelsShown }))
      // the scroll is the system's clock: every project comes to the reading line in turn, the scene holds
      // still, and at each rest the labels are clear: the planet being read is named, and at most one other
      // planet (one with no clear place for its label at that turn) goes unnamed until it is pointed at
      const rests = []
      for (let k = 1; k < info.want; k++) {
        await orbitTo(k)
        const [r, m] = [await reading(), await readMap()]
        rests.push({ k, ok: isUp(r, panels.titles[k]) && m.fromStar.x > 0 && m.fromStar.y < 0 && m.clashes.length === 0 && m.pickedShown && m.labelsShown >= info.want - 1, pressed: r.pressed, seen: r.seen.join('+'), held: r.held, labels: m.labelsShown, clashes: m.clashes.slice(0, 3).join('; ') })
      }
      check(`${tag}: scrolling brings every project's planet round to the reading line in turn, with every label clear`, rests.length === info.want - 1 && rests.every((r) => r.ok), JSON.stringify(rests.filter((r) => !r.ok).slice(0, 3)))
      await orbitTo(1)
      const rested = await readMap()
      await orbitTo(1.5)
      const between = await readMap()
      const mid = await reading()
      await page.waitForTimeout(500)
      const later = await readMap()
      const moved = between.places.filter((place, i) => place !== rested.places[i]).length
      check(`${tag}: between two projects the system turns: every planet has moved, no planet but the one being read is named, and it holds still when the scroll does`, moved === info.want && between.labelsShown - (between.pickedShown ? 1 : 0) === 0 && !between.clashes.some((c) => c.startsWith('label')) && mid.turning && mid.held === 0 && later.places.join() === between.places.join(), JSON.stringify({ moved, labels: between.labelsShown, turning: mid.turning, held: mid.held, still: later.places.join() === between.places.join() }))
      // the page moves on: half a window for a project, at rest for half of that; and its picture has the panel's width,
      // or in a window too short for that stands beside the words, in its own shape
      const pace = await page.evaluate(() => {
        const track = document.querySelector('.orbit')
        const card = track.querySelector('.pcard.is-reading')
        const picture = card.querySelector('.pcard__image').getBoundingClientRect()
        return { step: (track.offsetHeight - document.querySelector('.orbit__stage').offsetHeight) / (track.querySelectorAll('.pcard').length - 1) / innerHeight, picture: Math.round(picture.width), tall: Math.round(picture.height), panel: card.clientWidth, over: [...track.querySelectorAll('.pcard')].filter((c) => c.scrollHeight > c.clientHeight).map((c) => c.querySelector('h3').textContent) }
      })
      check(`${tag}: a project takes about half a window of scroll, and its picture is ${height > 690 ? 'as wide as its panel' : 'the larger part of its panel'}`, pace.step > 0.45 && pace.step < 0.56 && pace.picture >= pace.panel * (height > 690 ? 1 : 0.55) - 2 && pace.tall >= 190, JSON.stringify(pace))
      // (a panel that is taller, by a pixel, takes the wheel for itself and the page does not move)
      check(`${tag}: no project's panel is taller than the scene`, pace.over.length === 0, pace.over.join(', '))
      // the name of the planet being read is lit through the moment the system starts to turn
      await orbitTo(1)
      const lit = await page.evaluate(async () => {
        const root = document.querySelector('.simple')
        const length = (document.querySelector('.orbit').offsetHeight - document.querySelector('.orbit__stage').offsetHeight) / (document.querySelectorAll('.orbit__panels .pcard').length - 1)
        const from = root.scrollTop
        let least = 1
        let turned = false
        for (let i = 0; i <= 40; i++) {
          root.scrollTop = from + (length * 0.4 * i) / 40
          await new Promise(requestAnimationFrame)
          turned ||= !!document.querySelector('.is-turning')
          least = Math.min(least, Number(getComputedStyle(document.querySelector('.chart__planet.is-picked .chart__label')).opacity))
        }
        return { least, turned }
      })
      check(`${tag}: the name of the project being read does not blink as the system starts to turn`, lit.turned && lit.least === 1, JSON.stringify(lit))
      // the planet being read keeps its name all through the turn (it may step aside for a moment where no side
      // of its planet is clear), and the name covers no other planet and not the star: read every 12 px of scroll
      const named = await page.evaluate(async () => {
        const root = document.querySelector('.simple')
        const track = document.querySelector('.orbit')
        const stage = document.querySelector('.orbit__stage')
        const calm = document.createElement('style')
        calm.textContent = '.chart * { transition: none !important; animation: none !important }'
        document.head.append(calm)
        const from = root.scrollTop + track.getBoundingClientRect().top - parseFloat(getComputedStyle(stage).top)
        const length = track.offsetHeight - stage.offsetHeight
        const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1.5
        let read = 0
        let shown = 0
        const covers = []
        // the jump back to the first project is the check's own, not a scroll: it is drawn before the reading starts
        root.scrollTop = from
        await new Promise((done) => setTimeout(done, 300))
        for (let y = 0; y <= length; y += 12) {
          root.scrollTop = from + y
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          read++
          const label = document.querySelector('.chart__planet.is-picked .chart__label')
          if (Number(getComputedStyle(label).opacity) < 0.5) continue
          shown++
          const name = label.getBoundingClientRect()
          for (const solid of document.querySelectorAll('.chart__star, .chart__planet:not(.is-picked) .planet__disc')) if (hit(name, solid.getBoundingClientRect())) covers.push(`${label.textContent} at ${y}px`)
        }
        calm.remove()
        return { shown: Math.round((shown / read) * 1000) / 10, covers }
      })
      check(`${tag}: the planet being read keeps its name while the system turns, and the name covers no planet and not the star`, named.shown >= 97 && named.covers.length === 0, JSON.stringify({ shown: `${named.shown}% of the scroll`, covers: named.covers.slice(0, 3) }))
      await orbitTo(1.5)
      const stopped = await reading()
      check(`${tag}: stopped half-way between two projects, one project is still up to read, and the chart marks the same one`, stopped.seen.length === 1 && stopped.opacity === 1 && stopped.seen[0] === stopped.pressed && [panels.titles[1], panels.titles[2]].includes(stopped.seen[0]), JSON.stringify({ seen: stopped.seen, opacity: stopped.opacity, pressed: stopped.pressed }))
      await shot('2_turning')
      await orbitTo(0)
    }
    const target = panels.titles[3]
    await page.locator('.chart__planet', { hasText: target }).first().click()
    await page.waitForTimeout(1600)
    const after = await reading()
    check(`${tag}: picking "${target}" on the chart brings that project up, and the chart stays in view`, isUp(after, target) && after.chartTop >= 0 && after.chartBottom <= height, JSON.stringify(after))
    await shot('2_projects')
    // (pressed at its place with the mouse: the tool's own click first scrolls a held thing in Firefox)
    const next = await page.locator('.pcard__step button[aria-label="Next project"]').evaluate((el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
    await page.mouse.click(...next)
    await page.waitForTimeout(1600)
    const stepped = await reading()
    check(`${tag}: the arrows go to the next project, and the chart follows`, isUp(stepped, panels.titles[4]), JSON.stringify(stepped))
    if (rails) {
      // a link reached with the Tab key is in a panel that may not be showing: its project comes round
      const linked = await page.evaluate((sel) => {
        const cards = [...document.querySelectorAll(`${sel} .pcard`)]
        const at = cards.findIndex((c) => !c.classList.contains('is-reading') && c.querySelector('a[href], summary'))
        cards[at]?.querySelector('a[href], summary').focus()
        return at < 0 ? null : cards[at].querySelector('h3').textContent
      }, panelSel)
      await page.waitForTimeout(700)
      const focused = await reading()
      check(`${tag}: a link reached with the keyboard brings its own project round`, !!linked && isUp(focused, linked), JSON.stringify({ linked, focused }))
      // past the last project the page goes on
      await orbitTo(info.want - 1)
      const last = await reading()
      await page.evaluate(() => { const r = document.querySelector('.simple'); r.scrollTo({ top: r.scrollTop + innerHeight * 0.8 }) })
      await page.waitForTimeout(450)
      const gone = await reading()
      check(`${tag}: after the last project the page scrolls on`, isUp(last, panels.titles[info.want - 1]) && gone.held < -100, JSON.stringify({ last: last.pressed, held: gone.held }))
    } else {
      // scrolling by hand: the chart marks whichever project has reached the reading line
      const second = panels.titles[1]
      await scrollTo(`${panelSel} .pcard:nth-child(2)`, 0.3)
      await page.waitForTimeout(500)
      const byHand = await reading()
      check(`${tag}: scrolling to "${second}" makes the chart mark it`, byHand.pressed === second && byHand.lit === 1, JSON.stringify(byHand))
    }
    // Dark artwork on a see-through ground cannot be seen on a dark page: it gets light ground, and only it does.
    // Worked out here a second time from the pictures themselves.
    await page.evaluate((sel) => document.querySelectorAll(`${sel} img.pcard__image`).forEach((i) => (i.loading = 'eager')), panelSel)
    await page.waitForFunction((sel) => [...document.querySelectorAll(`${sel} img.pcard__image`)].every((i) => i.complete && i.naturalWidth > 0), panelSel, { timeout: 20000 }).catch(() => {})
    await page.waitForTimeout(300)
    const grounds = await page.evaluate((sel) =>
      [...document.querySelectorAll(`${sel} img.pcard__image`)].map((img) => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 16
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, 16, 16)
        const px = ctx.getImageData(0, 0, 16, 16).data
        let drawn = 0
        let light = 0
        for (let i = 0; i < px.length; i += 4) {
          const a = px[i + 3] / 255
          drawn += a
          light += (a * (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2])) / 255
        }
        const bg = getComputedStyle(img).backgroundColor.match(/[\d.]+/g).map(Number)
        return { src: img.currentSrc.split('/').pop(), needs: drawn > 0 && drawn < 256 * 0.85 && light / drawn < 0.5, marked: img.dataset.ground === 'light', lightGround: bg[0] + bg[1] + bg[2] > 450 }
      }), panelSel)
    const wrong = grounds.filter((g) => g.needs !== g.marked || g.marked !== g.lightGround)
    const pictured = await page.evaluate(() => window.__portfolio.app.getState().content.projects.filter((p) => p.media.length > 0).length)
    check(`${tag}: every project's picture is fetched once it is reached; dark artwork on a see-through ground stands on light ground, and no other picture does`, grounds.length === pictured && wrong.length === 0, `${grounds.length} pictures of ${pictured}, ${grounds.filter((g) => g.marked).length} on light ground; wrong: ${JSON.stringify(wrong.slice(0, 3))}`)
  } else {
    await scrollTo('.plist', 0.14)
    const first = await page.evaluate(() => {
      const projects = window.__portfolio.app.getState().content.projects
      return {
        open: document.querySelectorAll('.plist__row[aria-expanded="true"]').length,
        summaries: document.querySelectorAll('.plist__row .plist__text span').length,
        rows: document.querySelectorAll('.plist__row').length,
        linked: document.querySelectorAll('.plist > li > .plist__links').length,
        wantLinked: projects.filter((p) => p.links.length > 0).length,
        pictured: [...document.querySelectorAll('.plist__row .planet')].filter((planet) => planet.querySelector('.planet__skin')).length,
      }
    })
    check(`${tag}: no row is open at first; every row says what the project is and shows where to see it`, first.open === 0 && first.summaries === first.rows && first.linked === first.wantLinked && first.linked > 0, JSON.stringify(first))
    const reach = await page.evaluate(() => {
      // (a lead project's row gives part of its width to its picture where that stands beside the words)
      const closed = document.querySelector('.plist > li:not(:has(.plist__cover)) .plist__row[aria-expanded="false"]')
      const says = closed.querySelector('.plist__text span').getBoundingClientRect()
      return { summaryRight: Math.round(says.right), markLeft: Math.round(closed.querySelector('.plist__mark').getBoundingClientRect().left), summaryTop: Math.round(says.top), titleBottom: Math.round(closed.querySelector('b').getBoundingClientRect().bottom) }
    })
    check(`${tag}: a row says what the project is under its title, as wide as the row's text can be`, reach.summaryRight > reach.markLeft && reach.summaryTop >= reach.titleBottom, JSON.stringify(reach))
    // the lead projects show their first picture in the closed row, in a frame that is there before the picture is
    const covers = await page.evaluate(() => {
      const lead = window.__portfolio.app.getState().content.projects.filter((p) => p.featured && p.media.length > 0)
      const all = [...document.querySelectorAll('.plist__cover')]
      const inside = (el) => {
        const r = el.getBoundingClientRect()
        const words = [...el.closest('li').querySelectorAll('.plist__text > *, .plist__links a, .plist__mark')].map((w) => w.getBoundingClientRect())
        return r.width >= 140 && r.right <= innerWidth && words.every((w) => w.right <= r.left + 1 || w.left >= r.right - 1 || w.bottom <= r.top + 1 || w.top >= r.bottom - 1)
      }
      return { lead: lead.length, drawn: all.length, late: all.filter((c) => c.querySelector('img').loading === 'lazy').length, clear: all.every(inside), held: all.every((c) => Math.abs(c.offsetWidth / c.offsetHeight - 16 / 9) < 0.03) }
    })
    check(`${tag}: each lead project shows its first picture in its closed row, clear of the words, and fetched late into a frame that is already there`, covers.lead > 0 && covers.drawn === covers.lead && covers.late === covers.drawn && covers.clear && covers.held, JSON.stringify(covers))
    // Pressed at its own place with the mouse. The driver's click() may first scroll the row to the middle of
    // the window (Firefox's does, by half the row's height), and that would be measured as the page moving it.
    const press = async (nth) => {
      const row = page.locator('.plist__row').nth(nth)
      await scrollTo(`.plist > li:nth-child(${nth + 1})`, 0.5)
      const at = await row.boundingBox()
      const tops = () => page.evaluate(() => [...document.querySelectorAll('.plist__row')].map((r) => Math.round(r.getBoundingClientRect().top)))
      const before = await tops()
      await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
      await page.waitForTimeout(500)
      const after = await tops()
      // how far the pressed row and every row above it moved
      return Math.max(...before.slice(0, nth + 1).map((top, i) => Math.abs(after[i] - top)))
    }
    const movedFirst = await press(1)
    const movedSecond = await press(3)
    const after = await page.evaluate(() => ({
      open: [...document.querySelectorAll('.plist__row')].map((r, i) => (r.getAttribute('aria-expanded') === 'true' ? i : -1)).filter((i) => i >= 0),
      body: !!document.querySelector('.plist > li:nth-child(4) .pcard__image'),
      inside: document.querySelectorAll('.plist details, .plist [aria-expanded] [aria-expanded]').length,
      small: [...document.querySelectorAll('.plist__row')].filter((r) => r.getBoundingClientRect().height < 44).length,
    }))
    check(`${tag}: a row opens in place: no other row closes, nothing above it moves, and there is nothing further to open inside it`, after.open.join() === '1,3' && after.body && movedFirst <= 1 && movedSecond <= 1 && after.inside === 0, JSON.stringify({ ...after, movedFirst, movedSecond }))
    check(`${tag}: rows are tall enough to tap`, after.small === 0, `${after.small} under 44px`)
    // closed from its foot, a long row would leave the reader among the rows after it: its head is brought back
    await scrollTo('.plist > li:nth-child(2) .plist__close', 0.6)
    const foot = await page.locator('.plist > li:nth-child(2) .plist__close').boundingBox()
    await page.mouse.click(foot.x + foot.width / 2, foot.y + foot.height / 2)
    await page.waitForTimeout(500)
    const shut = await page.evaluate(() => {
      const row = document.querySelector('.plist > li:nth-child(2) .plist__row')
      return { open: row.getAttribute('aria-expanded'), top: Math.round(row.getBoundingClientRect().top), bar: document.querySelector('.simple__bar').offsetHeight, height: innerHeight, focused: document.activeElement === row, others: document.querySelectorAll('.plist__row[aria-expanded="true"]').length }
    })
    check(`${tag}: a row closed from its foot is put away with its head still in view, and the keyboard stays with it`, shut.open === 'false' && shut.top >= shut.bar && shut.top < shut.height - 60 && shut.focused && shut.others === 1, JSON.stringify(shut))
    await scrollTo('.plist > li:nth-child(4)', 0.14)
    await shot('2_projects')
  }

  // what moves is tied to the scroll position: the star sinks as the page is scrolled, and holds still otherwise
  {
    const sunAt = () => page.evaluate(() => Math.round(document.querySelector('.mast__sun').getBoundingClientRect().top - document.querySelector('.mast').getBoundingClientRect().top))
    await page.evaluate(() => void document.querySelector('.simple').scrollTo({ top: 0 }))
    await page.waitForTimeout(350)
    const rest = await sunAt()
    await page.waitForTimeout(500)
    const still = await sunAt()
    await page.evaluate(() => void document.querySelector('.simple').scrollTo({ top: 200 }))
    await page.waitForTimeout(350)
    const sunk = await sunAt()
    check(`${tag}: the star sinks as the page is scrolled and holds still when it is not`, still === rest && sunk - rest >= 30 && sunk - rest <= 70, `at rest ${rest}px, after 200px of scroll ${sunk}px`)
    await page.waitForFunction(() => !/, 0(\.\d+)?\)$/.test(getComputedStyle(document.querySelector('.simple__bar')).backgroundColor), null, { timeout: 4000 }).catch(() => {})
    const barGround = await page.evaluate(() => getComputedStyle(document.querySelector('.simple__bar')).backgroundColor)
    check(`${tag}: once the page has scrolled the bar is solid`, opacityOf(barGround) === 1, barGround)
  }

  // A scroll number is inherited by everything inside the element it is written on, and all of that is
  // restyled every frame: it must sit on a small element, never on a block of content.
  {
    const marked = await page.evaluate(() => [...document.querySelectorAll('[data-fx]')].map((el) => ({ el: el.className?.baseVal ?? el.className, inside: el.querySelectorAll('*').length })).sort((a, b) => b.inside - a.inside))
    check(`${tag}: every scroll number is written on a small element`, marked.length >= 6 && marked[0].inside <= 80, `largest: ${marked[0].el} with ${marked[0].inside} elements inside; ${marked.length} marked`)
  }

  // the name does nothing of its own as the header is scrolled away: it leaves with the page (the owner, round 9)
  {
    const linesAt = () => page.evaluate(() => [...document.querySelectorAll('.mast h1 > span')].map((s) => Math.round(s.getBoundingClientRect().x)))
    await page.evaluate(() => void document.querySelector('.simple').scrollTo({ top: 0 }))
    await page.waitForTimeout(350)
    const rest = await linesAt()
    await page.evaluate(() => void document.querySelector('.simple').scrollTo({ top: 240 }))
    await page.waitForTimeout(350)
    const left = (await linesAt()).map((x, i) => rest[i] - x)
    check(`${tag}: the name does not move sideways as the header is scrolled away`, left.length >= 2 && left.every((x) => x === 0), `moved left by ${left.join(', ')}px after 240px of scroll`)
  }

  // a heading comes in: its rule is drawn out from the heading as it comes up the window
  {
    const rule = () => page.evaluate(() => ({ drawn: Math.round(new DOMMatrix(getComputedStyle(document.querySelector('#simple-about .sect__head i')).transform).a * 100) / 100, heading: document.querySelector('#simple-about h2').textContent }))
    await scrollTo('#simple-about .sect__head', 0.97)
    const coming = await rule()
    await scrollTo('#simple-about .sect__head', 0.3)
    const home = await rule()
    check(`${tag}: a heading's rule is drawn out as the heading comes up the window`, coming.drawn < 0.5 && home.drawn === 1 && home.heading === 'About', JSON.stringify({ coming, home }))
  }

  // Experience where the scroll carries the reader: a flight path travelled sideways. The scene holds still,
  // the page's scroll is the distance flown (--pace pixels along for a pixel down), the craft stays on the path, the
  // path is whole behind it and dashed ahead, and each job comes to the craft in turn.
  if (rails) {
    const flyTo = async (legs, extra = 0) => {
      await page.evaluate(([legs, extra]) => {
        const r = document.querySelector('.simple')
        const track = document.querySelector('.flight')
        const stage = document.querySelector('.flight__stage')
        // a leg is the way from one station to the next
        const [first, second] = document.querySelectorAll('.flight__stops > li')
        const leg = second.getBoundingClientRect().left - first.getBoundingClientRect().left
        const pace = Number(getComputedStyle(track).getPropertyValue('--pace'))
        r.scrollTo({ top: r.scrollTop + track.getBoundingClientRect().top - parseFloat(getComputedStyle(stage).top) + (leg * legs) / pace + extra })
      }, [legs, extra])
      await page.waitForTimeout(500)
    }
    const flight = () => page.evaluate(() => {
      const stage = document.querySelector('.flight__stage')
      const craft = document.querySelector('.flight__craft').getBoundingClientRect()
      const band = document.querySelector('.flight__band').getBoundingClientRect()
      const behind = document.querySelector('.flight__window--behind')
      const ahead = document.querySelector('.flight__window--ahead')
      // where the drawn path is under the craft: its nearest point
      const svg = ahead.querySelector('svg')
      const path = svg.querySelector('path')
      const drawn = svg.getBoundingClientRect()
      const length = path.getTotalLength()
      let under = { x: -1e9, y: 0 }
      for (let i = 0; i <= 2400; i++) {
        const p = path.getPointAtLength((length * i) / 2400)
        const x = drawn.left + (p.x / svg.viewBox.baseVal.width) * drawn.width
        if (Math.abs(x - craft.left) < Math.abs(under.x - craft.left)) under = { x, y: drawn.top + (p.y / svg.viewBox.baseVal.height) * drawn.height }
      }
      const head = stage.querySelector('.sect__head').getBoundingClientRect()
      return {
        held: Math.round(stage.getBoundingClientRect().top - parseFloat(getComputedStyle(stage).top)),
        craft: { x: Math.round(craft.left), y: Math.round(craft.top) },
        offPath: Math.round(Math.abs(under.y - craft.top) * 10) / 10,
        cut: [Math.round(behind.getBoundingClientRect().right), Math.round(ahead.getBoundingClientRect().left)],
        dashes: [getComputedStyle(behind.querySelector('path')).strokeDasharray, getComputedStyle(path).strokeDasharray],
        want: window.__portfolio.app.getState().content.experience.length,
        stops: [...document.querySelectorAll('.flight__stops > li')].map((li) => {
          const card = li.querySelector('.flight__card').getBoundingClientRect()
          return { x: Math.round(li.getBoundingClientRect().left), here: li.classList.contains('is-here'), title: li.querySelector('h3').textContent, when: li.querySelector('.flight__when').textContent.trim(), whole: card.left >= 0 && card.right <= innerWidth && card.top >= head.bottom && card.bottom <= band.top + 1 }
        }),
      }
    })
    const atStation = (f, k) => f.held === 0 && f.stops[k].here && f.stops.filter((s) => s.here).length === 1 && Math.abs(f.stops[k].x - f.craft.x) <= 2 && f.stops[k].whole && f.offPath <= 3
    await flyTo(0)
    const start = await flight()
    check(`${tag}: experience is a flight path: every job is a station with its year, and the first is at the craft`, start.stops.length === start.want && start.stops.every((s) => s.title && s.when) && atStation(start, 0), JSON.stringify({ ...start, stops: start.stops.slice(0, 2) }))
    check(`${tag}: the path is whole behind the craft and dashed ahead of it`, start.cut[0] === start.cut[1] && Math.abs(start.cut[0] - start.craft.x) <= 1 && start.dashes[0] === 'none' && start.dashes[1] !== 'none', JSON.stringify({ cut: start.cut, craft: start.craft.x, dashes: start.dashes }))
    const legs = []
    for (let k = 1; k < start.want; k++) {
      await flyTo(k)
      const f = await flight()
      legs.push({ k, ok: atStation(f, k), held: f.held, x: f.stops[k].x, craft: f.craft, offPath: f.offPath, whole: f.stops[k].whole })
    }
    check(`${tag}: scrolling flies the craft from job to job: each comes to the craft in turn, in full, and the scene holds still`, legs.length === start.want - 1 && legs.every((l) => l.ok), JSON.stringify(legs.filter((l) => !l.ok).slice(0, 3)))
    // the last job is not whisked away as it arrives: the scene holds it a little longer, then the page goes on
    await flyTo(start.want - 1, 100)
    const waiting = await flight()
    await flyTo(start.want - 1, 700)
    const left = await flight()
    check(`${tag}: the last job is held a moment at the craft, then the page scrolls on`, atStation(waiting, start.want - 1) && left.held < -100, JSON.stringify({ held: [waiting.held, left.held], x: waiting.stops[start.want - 1].x, craft: waiting.craft.x }))
    await flyTo(1)
    const one = await flight()
    await flyTo(1, 150)
    const on = await flight()
    await page.waitForTimeout(450)
    const rest = await flight()
    check(`${tag}: the craft flies a pixel and a half for a pixel of scroll and stays on the path, and nothing moves when the scroll does not`, Math.abs(one.stops[1].x - on.stops[1].x - 225) <= 2 && on.craft.x === one.craft.x && on.offPath <= 3 && rest.stops[1].x === on.stops[1].x && rest.craft.y === on.craft.y, JSON.stringify({ flown: one.stops[1].x - on.stops[1].x, offPath: on.offPath, craft: [one.craft, on.craft] }))
    await shot('3_flight')
  } else {
    const line = () => page.evaluate(() => {
      const track = document.querySelector('.xpline__track')
      if (getComputedStyle(track).display === 'none') return { shown: false }
      const t = track.getBoundingClientRect()
      const tip = track.querySelector('i').getBoundingClientRect().bottom
      // every piece of text in the list, as the boxes its letters fill
      const walker = document.createTreeWalker(document.querySelector('.xp'), NodeFilter.SHOW_TEXT)
      const crossed = []
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const r of range.getClientRects()) if (r.width > 2 && r.right > t.left && r.left < t.right) crossed.push(node.textContent.trim().slice(0, 30))
      }
      return { shown: true, p: parseFloat(getComputedStyle(track).getPropertyValue('--p')), tip: Math.round(tip), crossed }
    })
    await scrollTo('.xpline', 0.42)
    const part = await line()
    if (width > 760) {
      await page.evaluate(() => { const r = document.querySelector('.simple'); r.scrollTo({ top: r.scrollTop + document.querySelector('.xpline').getBoundingClientRect().bottom - innerHeight * 0.5 }) })
      await page.waitForTimeout(450)
      const done = await line()
      check(`${tag}: the experience line is drawn as far as has been read, and crosses no text`, part.shown && part.p > 0.02 && part.p < 0.9 && Math.abs(part.tip - height * 0.6) <= 14 && done.p === 1 && part.crossed.length === 0, JSON.stringify({ part, done: done.p }))
    } else {
      check(`${tag}: no experience line where the years stand over their entries`, part.shown === false)
    }
  }

  // skills: a row's rule is drawn and its tools come in from the right as it crosses the foot of the window
  {
    const row = () => page.evaluate(() => {
      const el = document.querySelector('.sskills > div:nth-child(2)')
      const dd = el.querySelector('dd')
      return { opacity: Number(getComputedStyle(dd).opacity), shift: Math.round(dd.getBoundingClientRect().x - el.getBoundingClientRect().x - dd.offsetLeft), rule: Math.round(parseFloat(getComputedStyle(el, '::before').transform.split('(')[1]) * 100) / 100 }
    })
    await scrollTo('.sskills > div:nth-child(2)', 0.97)
    const coming = await row()
    await scrollTo('.sskills > div:nth-child(2)', 0.5)
    const home = await row()
    check(`${tag}: a skills row comes in as it crosses the foot of the window and then rests`, coming.opacity < 0.4 && coming.shift > 8 && coming.rule < 0.4 && home.opacity === 1 && home.shift === 0 && home.rule === 1, JSON.stringify({ coming, home }))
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
  // the foot of the page: the star comes up over the page's edge, and stays clear of the words beside it
  {
    const foot = () => page.evaluate(() => {
      const el = document.querySelector('.simple__foot')
      const star = document.querySelector('.simple__dawn')
      const s = star.getBoundingClientRect()
      const f = el.getBoundingClientRect()
      const lines = [...el.querySelectorAll('.simple__foot-say p, .simple__foot-say button')].flatMap((node) => {
        if (node.tagName === 'BUTTON') return [node.getBoundingClientRect()]
        const range = document.createRange()
        range.selectNodeContents(node)
        return [...range.getClientRects()]
      })
      // the star's light: its disc, glow and dust reach 0.452 of the picture's width from its middle
      const light = { x: s.x + s.width * 0.048, y: s.y + s.width * 0.048 }
      return { p: parseFloat(getComputedStyle(el).getPropertyValue('--p')), loaded: star.complete && star.naturalWidth > 0, src: star.currentSrc.split('/').pop(), header: document.querySelector('.mast__sun').currentSrc.split('/').pop(), above: Math.round(f.bottom - light.y), endsAtPage: Math.round(f.bottom - document.querySelector('.simple__page').getBoundingClientRect().bottom), rise: Math.round(s.y - f.y), hit: lines.filter((l) => l.right > light.x - 8 && l.bottom > light.y - 4).length, lines: lines.length }
    })
    await page.waitForFunction(() => { const i = document.querySelector('.simple__dawn'); return i.complete && i.naturalWidth > 0 }, null, { timeout: 15000 }).catch(() => {})
    const end = await foot()
    // two fifths of the foot in view
    await page.evaluate(() => { const r = document.querySelector('.simple'); const f = document.querySelector('.simple__foot').getBoundingClientRect(); r.scrollTo({ top: r.scrollTop + f.top - innerHeight + f.height * 0.4 }) })
    await page.waitForTimeout(450)
    const part = await foot()
    await page.evaluate(() => { const r = document.querySelector('.simple'); r.scrollTo({ top: r.scrollHeight }) })
    await page.waitForTimeout(450)
    check(`${tag}: at the page's foot the star has come up over the edge, clear of the words, from the header's own file`, end.p >= 0.98 && end.loaded && end.src === end.header && end.above >= 80 && end.endsAtPage === 0 && end.lines >= 2 && end.hit === 0 && part.p < end.p && part.rise > end.rise + 8, JSON.stringify({ end, part: { p: part.p, rise: part.rise } }))
  }
  // A project's planet is a picture of its 3D planet, cut from one sheet. The 3D planets' own maps are not
  // fetched here, and a planet whose look is not on the sheet is flat in its colours, never blank.
  {
    const planets = await page.evaluate(async () => {
      const skins = () => [...document.querySelectorAll('.planet')].filter((planet) => planet.querySelector('.planet__skin')).length
      const all = document.querySelectorAll('.planet').length
      const skin = document.querySelector('.planet__skin')
      const url = skin ? getComputedStyle(skin).backgroundImage.match(/url\("?([^")]+)/)?.[1] : null
      const sheet = url ? await new Promise((done) => { const i = new Image(); i.onload = () => done({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => done(null); i.src = url }) : null
      const pictured = skins()
      const store = window.__portfolio.app
      const content = store.getState().content
      const [first, ...rest] = content.projects
      store.setState({ content: { ...content, projects: [{ ...first, planet: { ...first.planet, seed: first.planet.seed + 1 } }, ...rest] } })
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      const changed = skins()
      const drawn = [...document.querySelectorAll('.planet__disc')].every((disc) => getComputedStyle(disc).backgroundImage !== 'none' || getComputedStyle(disc).backgroundColor !== 'rgba(0, 0, 0, 0)')
      store.setState({ content })
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      return { all, pictured, sheet, changed, drawn, restored: skins(), maps: performance.getEntriesByType('resource').filter((e) => /\/media\/planets\//.test(e.name)).length }
    })
    check(`${tag}: every project's planet is a picture of its 3D planet, cut from one sheet, and the 3D planets' maps are not fetched`, planets.all > 0 && planets.pictured === planets.all && !!planets.sheet && planets.sheet.w > planets.sheet.h && planets.maps === 0, JSON.stringify(planets))
    check(`${tag}: a planet whose look is not on the sheet is drawn flat in its colours`, planets.changed < planets.pictured && planets.drawn && planets.restored === planets.pictured, JSON.stringify(planets))
  }
  // The resume: its button shows the PDF's pages on the site, with the download above them. Esc, Close or a
  // click beside the page puts them away, and the simple view stays open.
  {
    await page.evaluate(() => document.querySelector('.simple').scrollTo({ top: 0 }))
    await page.waitForTimeout(450)
    const button = page.locator('.mast__actions a').first()
    const file = await button.evaluate((a) => decodeURIComponent(a.getAttribute('href').split('/').pop()))
    const lastName = await page.evaluate(() => window.__portfolio.app.getState().content.profile.name.trim().split(/\s+/).pop())
    check(`${tag}: the resume's file is named last name first`, file.startsWith(`${lastName}_`) && file.endsWith('.pdf'), file)
    const shown = async () => {
      await page.waitForFunction(() => { const i = document.querySelector('.resumeview img'); return i && i.complete && i.naturalWidth > 0 }, null, { timeout: 15000 }).catch(() => {})
      await page.waitForTimeout(350)
      return page.evaluate(() => {
        const view = document.querySelector('.resumeview')
        const img = view.querySelector('img')
        const r = img ? img.getBoundingClientRect() : null
        const download = view.querySelector('a[download]')
        return { open: view.open, modal: view.matches(':modal'), loaded: !!img && img.complete && img.naturalWidth > 0, width: r ? Math.round(r.width) : 0, fine: !!r && img.naturalWidth >= r.width * Math.min(2, devicePixelRatio), inside: !!r && r.left >= 0 && r.right <= innerWidth, download: download ? decodeURIComponent(download.getAttribute('href').split('/').pop()) : '', simple: !!document.querySelector('.simple'), hash: location.hash }
      })
    }
    const state = () => page.evaluate(() => ({ open: document.querySelector('.resumeview').open, simple: !!document.querySelector('.simple'), hash: location.hash, onButton: document.activeElement === document.querySelector('.mast__actions a') }))
    await button.click()
    const open = await shown()
    check(`${tag}: the resume button shows the PDF's page on the site, sharp and inside the window, with the download above it`, open.open && open.modal && open.loaded && open.fine && open.inside && open.width > 200 && open.download === file && open.simple, JSON.stringify(open))
    await shot('5_resume')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(450)
    const escaped = await state()
    check(`${tag}: Esc puts the resume away, leaves the simple view open and returns the keyboard to the button`, !escaped.open && escaped.simple && escaped.hash === '#simple' && escaped.onButton, JSON.stringify(escaped))
    await button.click()
    await shown()
    // beside the page: in the room under its foot
    const beside = await page.evaluate(() => {
      const view = document.querySelector('.resumeview')
      view.scrollTo({ top: view.scrollHeight })
      const pages = view.querySelector('.resumeview__pages').getBoundingClientRect()
      const last = [...view.querySelectorAll('img')].pop().getBoundingClientRect()
      return { x: Math.round(pages.left + pages.width / 2), y: Math.round((last.bottom + Math.min(pages.bottom, innerHeight)) / 2), room: Math.round(Math.min(pages.bottom, innerHeight) - last.bottom) }
    })
    await page.waitForTimeout(200)
    await page.mouse.click(beside.x, beside.y)
    await page.waitForTimeout(450)
    const clicked = await state()
    check(`${tag}: a click beside the page puts the resume away`, beside.room > 12 && !clicked.open && clicked.simple, JSON.stringify({ beside, clicked }))
    await button.click()
    await shown()
    await page.locator('.resumeview button', { hasText: 'Close' }).click()
    await page.waitForTimeout(450)
    const closed = await state()
    check(`${tag}: Close puts the resume away`, !closed.open && closed.simple, JSON.stringify(closed))
    await page.evaluate(() => { const r = document.querySelector('.simple'); r.scrollTo({ top: r.scrollHeight }) })
    await page.waitForTimeout(450)
  }
  // The header in windows between the sizes above: the ridge runs on past the window's edge, and the strip is whole
  if (width < 900) {
    const cut = []
    for (const [w, h] of [[480, 800], [568, 320], [667, 375], [844, 390], [899, 420]]) {
      await page.setViewportSize({ width: w, height: h })
      await page.waitForTimeout(250)
      const ends = await page.evaluate(() => ({ ridge: document.querySelector('.mast__ground').getBoundingClientRect().right, strip: [...document.querySelectorAll('.strip span')].pop().getBoundingClientRect().right }))
      if (ends.ridge < w || ends.strip > w - 8) cut.push(`${w}x${h}: ridge to ${Math.round(ends.ridge)}, strip to ${Math.round(ends.strip)}`)
    }
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(400)
    check(`${tag}: in odd windows too the ridge reaches the window's edge and the strip is whole`, cut.length === 0, cut.join(' | '))
  }
  // The window changes under the reader: turned on its side, drawn wider or narrower, or printed. Much above is then
  // set anew, and the projects may take another form, yet the same project and the same job are still up.
  {
    const other = { width: width >= 1180 ? 820 : width >= 768 ? 1366 : height, height: width >= 1180 ? 1180 : width >= 768 ? 1024 : width }
    const reading = () => page.evaluate(() => {
      const line = innerHeight * 0.4
      const at = (sel) => [...document.querySelectorAll(sel)].find((el) => { const r = el.getBoundingClientRect(); return r.top <= line && r.bottom > line })
      return at('.stop')?.dataset.place ?? at('.plist > li, .pchart .pcard, .xp > li')?.dataset.place ?? null
    })
    const turns = []
    for (const name of await page.evaluate(() => { const { projects, experience } = window.__portfolio.app.getState().content; return [projects[3].id, projects[7].id, experience[2].id] })) {
      await page.evaluate((name) => {
        const root = document.querySelector('.simple')
        const r = [...document.querySelectorAll('.stop, .plist > li, .pchart .pcard, .xp > li')].find((el) => el.dataset.place === name).getBoundingClientRect()
        root.scrollTo({ top: root.scrollTop + r.top + r.height / 2 - innerHeight * 0.4 })
      }, name)
      await page.waitForTimeout(450)
      const seen = [await reading()]
      await page.setViewportSize(other)
      await page.waitForTimeout(700)
      seen.push(await reading())
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(700)
      seen.push(await reading())
      turns.push({ name, ok: seen.every((s) => s === name), seen: seen.join(' > ') })
    }
    check(`${tag}: turned or resized to ${other.width}x${other.height} and back, the window still shows what was being read`, turns.every((t) => t.ok), JSON.stringify(turns.filter((t) => !t.ok)))
    if (!useFirefox) {
      const top = () => page.evaluate(() => Math.round(document.querySelector('.simple').scrollTop))
      const before = await top()
      const sheets = ((await page.pdf({ format: 'Letter' })).toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length
      await page.waitForTimeout(600)
      const after = await top()
      check(`${tag}: printed, it is the whole portfolio on a few sheets, and the reader's place is kept`, sheets >= 2 && sheets <= 6 && after === before, JSON.stringify({ sheets, before, after }))
    }
    await page.evaluate(() => { const r = document.querySelector('.simple'); r.scrollTo({ top: r.scrollHeight }) })
    await page.waitForTimeout(450)
  }
  await page.click('.simple__foot button')
  await page.waitForTimeout(900)
  check(`${tag}: "Back to the 3D site" at the end closes it`, (await page.locator('.simple').count()) === 0 && !/#simple/.test(page.url()))
  // the dev server's own live-reload socket is not part of the site
  const devSocket = /ws:\/\/localhost|\?token=/
  const bad = failed.filter((u) => !/favicon/.test(u) && !devSocket.test(u))
  const real = errors.filter((e) => !devSocket.test(e))
  check(`${tag}: no console errors or failed requests`, real.length === 0 && bad.length === 0, [...real, ...bad].slice(0, 3).join(' | '))
  await ctx.close()
}
// Less motion asked for: nothing is tied to the scroll. Every drawing rests where the stylesheet puts it, and
// nothing that comes in with the scroll is left hidden.
{
  // This Firefox does not take the setting from a page context (measured: the media query stays false); it
  // takes it as a user preference, so it gets a browser of its own.
  const own = useFirefox ? await firefox.launch({ channel: 'moz-firefox', headless: true, timeout: 120000, firefoxUserPrefs: { 'ui.prefersReducedMotion': 1 } }) : null
  const ctx = await (own ?? browser).newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.goto(`${base}#simple`, { waitUntil: 'load' })
  await page.waitForSelector('.simple', { timeout: 150000 })
  await page.waitForTimeout(900)
  check('reduced motion: the browser reports the setting to the page', await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches))
  const state = () => page.evaluate(() => {
    const row = document.querySelector('.sskills > div:nth-child(2)')
    const dd = row.querySelector('dd')
    const star = document.querySelector('.simple__dawn').getBoundingClientRect()
    const foot = document.querySelector('.simple__foot').getBoundingClientRect()
    return {
      written: [...document.querySelectorAll('[data-fx]')].filter((el) => el.style.getPropertyValue('--p') || el.style.getPropertyValue('--y')).length,
      marked: document.querySelectorAll('[data-fx]').length,
      name: [...document.querySelectorAll('.mast h1 > span')].map((s) => Math.round(s.getBoundingClientRect().x)),
      sun: Math.round(document.querySelector('.mast__sun').getBoundingClientRect().top - document.querySelector('.mast').getBoundingClientRect().top),
      row: Number(getComputedStyle(dd).opacity),
      rowShift: Math.round(dd.getBoundingClientRect().x - row.getBoundingClientRect().x - dd.offsetLeft),
      rule: new DOMMatrix(getComputedStyle(document.querySelector('#simple-about .sect__head i')).transform).a,
      scenes: { orbit: document.querySelectorAll('.orbit').length, flight: document.querySelectorAll('.flight').length, chart: document.querySelectorAll('.pchart').length, list: document.querySelectorAll('.xpline').length },
      starUp: Math.round(foot.bottom - star.y - star.width * 0.048),
    }
  })
  const to = async (selector, at) => {
    await page.evaluate(([sel, k]) => { const r = document.querySelector('.simple'); const el = sel && document.querySelector(sel); r.scrollTo({ top: el ? r.scrollTop + el.getBoundingClientRect().top - innerHeight * k : k }) }, [selector, at])
    await page.waitForTimeout(350)
  }
  const top = await state()
  await to(null, 240)
  const scrolled = await state()
  await to('#simple-about .sect__head', 0.95)
  const heading = await state()
  await to('.sskills > div:nth-child(2)', 0.97)
  const skills = await state()
  await to(null, 1e6)
  const end = await state()
  const all = [top, scrolled, heading, skills, end]
  check('reduced motion: nothing is written by the scroll, and nothing moves with it', top.marked >= 6 && all.every((s) => s.written === 0) && scrolled.name.join() === top.name.join() && scrolled.sun === top.sun, JSON.stringify({ marked: top.marked, written: all.map((s) => s.written), name: [top.name, scrolled.name], sun: [top.sun, scrolled.sun] }))
  check('reduced motion: what comes in with the scroll is simply there', heading.rule === 1 && skills.row === 1 && skills.rowShift === 0 && end.starUp >= 80, JSON.stringify({ rule: heading.rule, row: skills.row, rowShift: skills.rowShift, starUp: end.starUp }))
  check('reduced motion: no scene is carried by the scroll: the projects stand beside a chart that stays put, experience is a list', top.scenes.orbit === 0 && top.scenes.flight === 0 && top.scenes.chart === 1 && top.scenes.list === 1, JSON.stringify(top.scenes))
  await ctx.close()
  await own?.close()
}
// On paper: the whole portfolio as dark text on white, wherever the page stood and whatever was open. (Chrome
// only: this Firefox does not take the setting from a page context either.)
if (!useFirefox) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  const page = await ctx.newPage()
  await page.goto(`${base}#simple`, { waitUntil: 'load' })
  await page.waitForSelector('.simple', { timeout: 150000 })
  await page.evaluate(() => { const r = document.querySelector('.simple'); r.scrollTop = r.scrollHeight * 0.3 })
  await page.waitForTimeout(500)
  await page.emulateMedia({ media: 'print' })
  const paper = await page.evaluate(() => {
    const { profile, projects, experience, education, skills, contact } = window.__portfolio.app.getState().content
    const sheet = document.querySelector('.print')
    const text = sheet.textContent
    const all = [profile.name, profile.role, contact.email, ...projects.filter((p) => !p.placeholder).flatMap((p) => [p.title, p.summary, ...p.description]), ...experience.flatMap((e) => [e.org, ...e.highlights]), ...education.map((e) => e.degree), ...skills.flatMap((g) => g.items)]
    return {
      missing: all.filter((t) => !text.includes(t)),
      others: [...document.querySelectorAll('.chrome > *, .world')].filter((el) => el !== sheet && el.getClientRects().length).map((el) => el.className),
      pinned: getComputedStyle(document.querySelector('#root')).position,
      flows: document.documentElement.scrollHeight >= sheet.scrollHeight,
      dark: getComputedStyle(sheet).color,
      ground: getComputedStyle(document.body).backgroundColor,
    }
  })
  check('on paper: all of the content is there and nothing else, in black on white', paper.missing.length === 0 && paper.others.length === 0 && paper.pinned === 'static' && paper.flows && paper.dark === 'rgb(0, 0, 0)' && paper.ground === 'rgb(255, 255, 255)', JSON.stringify(paper))
  const pdf = await page.pdf({ path: join(out, 'print.pdf'), format: 'Letter' })
  const sheets = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length
  check('on paper: it takes a few pages', sheets >= 2 && sheets <= 6, `${sheets} pages`)
  await ctx.close()
}
await browser.close()
console.log(`\n${pass}/${pass + fail} checks passed`)
process.exitCode = fail ? 1 : 0
