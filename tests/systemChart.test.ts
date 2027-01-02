import { describe, expect, test, vi } from 'vitest'
import { CHART, chartSystem, discBox, DOCKED_GROWS, intoRing, LABEL_SUB_FROM, labelBox, labelSize, labelType, overlap, starBox, turningAt, turningSystem, type LabelType, type Spot } from '../src/ui/systemChart'
import { projects, published } from './projects'

/** Less than this, in the drawing's units, is no overlap anyone could see. */
const TOUCH = 0.5
const WIDTHS = [560, LABEL_SUB_FROM, 760, 900, 1100, 1400, 1900]

/** Every shown label with its box, as large as it is drawn. */
const labelsOf = (spots: Spot[], type: LabelType) =>
  spots.filter((s) => s.shown).map((spot) => ({ spot, box: labelBox(spot.side, spot, labelSize(spot.project, spot.short ? { ...type, sub: false } : type), type.em) }))

/** What is wrong with a chart's labels, in words. The `held` one is always shown, so a planet may have to cross it. */
function faults(spots: Spot[], type: LabelType, held?: Spot) {
  const found: string[] = []
  const labels = labelsOf(spots, type)
  labels.forEach((a, i) => {
    const name = a.spot.project.title
    for (const b of labels.slice(i + 1)) if (overlap(a.box, b.box) > TOUCH) found.push(`${name} covers the label ${b.spot.project.title}`)
    if (a.spot === held) return
    if (overlap(a.box, starBox) > TOUCH) found.push(`${name} covers the star`)
    for (const s of spots) if (s !== a.spot && overlap(a.box, discBox(s)) > TOUCH) found.push(`${name} covers the planet ${s.project.title}`)
    if (a.box.x < 0 || a.box.y < 0 || a.box.x + a.box.w > CHART.w || a.box.y + a.box.h > CHART.h) found.push(`${name} leaves the chart`)
  })
  return found
}

/** The chart at each rest: where every planet stands while project k is at the reading line. */
const rests = (system: ReturnType<typeof turningSystem>) =>
  system.bodies.map((_, k) => system.bodies.map((b, i): Spot => ({ project: b.project, lane: b.lane, d: b.d, ...turningAt(b, i, k), grown: i === k ? DOCKED_GROWS : undefined, ...system.labels[k][i] })))

const lists: [string, ReturnType<typeof projects>][] = [0, 1, 2, 10, 24].map((n) => [`${n} projects`, projects(n)])
lists.push(['the published projects', published.projects])

// (planning a chart of 24 projects at every width takes a while on a busy computer)
vi.setConfig({ testTimeout: 30000 })

describe.each(lists)('a chart of %s', (_, list) => {
  const charts = WIDTHS.map((width) => ({ width, type: labelType(width), system: turningSystem(list, labelType(width)) }))

  test('names every project once, in the order of the content', () => {
    for (const { type, system } of charts) {
      expect(system.bodies.map((b) => b.project)).toEqual(list)
      expect(system.labels.map((l) => l.length)).toEqual(list.map(() => list.length))
      expect(chartSystem(list, type).spots.map((s) => s.project)).toEqual(list)
    }
  })

  test('has no label over another, a planet or the star, at any rest', () => {
    for (const { width, type, system } of charts) rests(system).forEach((spots, k) => expect(faults(spots, type, spots[k]), `${width} px wide, at project ${k + 1}`).toEqual([]))
  })

  test('has none while it stands still either', () => {
    for (const { width, type } of charts) expect(faults(chartSystem(list, type).spots, type), `${width} px wide`).toEqual([])
  })

  test('always names the project being read', () => {
    for (const { system } of charts) system.labels.forEach((labels, k) => expect(labels[k].shown).toBe(true))
  })

  test('brings every project round to one line, up and to the right of the star', () => {
    for (const { system } of charts) {
      const docked = system.bodies.map((b, k) => turningAt(b, k, k))
      for (const at of docked) {
        expect(at.x).toBeCloseTo(docked[0].x, 6)
        expect(at.x).toBeGreaterThan(CHART.cx + CHART.star / 2)
        expect(at.y).toBeLessThan(CHART.cy)
      }
    }
  })

  test('runs inner lanes faster, and keeps every planet on the chart', () => {
    for (const { system } of charts) {
      for (const a of system.bodies) for (const b of system.bodies) if (a.lane < b.lane) expect(a.rate).toBeGreaterThan(b.rate)
      for (const spots of rests(system)) {
        for (const s of spots) {
          expect(Math.abs(s.x - CHART.cx) + s.d / 2).toBeLessThan(CHART.w / 2)
          expect(Math.abs(s.y - CHART.cy) + s.d / 2).toBeLessThan(CHART.h / 2)
        }
      }
    }
  })

  test('is the same on every visit', () => {
    const { type, system } = charts[3]
    expect(turningSystem(list, type)).toEqual(system)
  })
})

test('most of the published projects are named at every rest', () => {
  for (const width of WIDTHS) {
    for (const labels of turningSystem(published.projects, labelType(width)).labels) expect(labels.filter((l) => l.shown).length).toBeGreaterThan(labels.length * 0.7)
  }
})

test('nothing stands over the name of a published project while it is read', () => {
  for (const width of WIDTHS) {
    const type = labelType(width)
    rests(turningSystem(published.projects, type)).forEach((spots, k) => expect(faults(spots, type), `${width} px wide, at project ${k + 1}`).toEqual([]))
  }
})

test('no planet of the published projects touches another or the ring round the one being read, and all but one are named', () => {
  for (const width of [540, 548, 560, 578, 600, 617, 650, 690, 722, 750, 774]) {
    rests(turningSystem(published.projects, labelType(width))).forEach((spots, k) => {
      const where = `${width} px wide, at project ${k + 1}`
      const discs = spots.map((s) => discBox(s, 0))
      expect(discs.flatMap((a, i) => discs.slice(i + 1).filter((b) => overlap(a, b) > 0)).length, where).toBe(0)
      expect(spots.filter((s) => !s.shown).length, where).toBeLessThanOrEqual(1)
      expect(spots.filter((s, i) => i !== k && intoRing(spots[k], s) > 0).map((s) => s.project.title), where).toEqual([])
    })
  }
})
