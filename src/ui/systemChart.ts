import { LIMITS, type Project } from '../content/schema'
import { layoutSystem } from '../world/orbits'

/**
 * The star system as a flat drawing for the simple view: the same lanes as the 3D system, each planet at the
 * place on its lane where the 3D overview first shows it. Units are those of the drawing (CHART.w wide).
 */
export const CHART = { w: 1000, h: 540, cx: 500, cy: 270, rx: 400, tilt: 0.5, star: 74 }

/** Turns the drawing so a planet sits where the 3D overview first shows it. */
const VIEW_TURN = 0.05

export type Side = 'e' | 'w' | 'n' | 's' | 'ne' | 'nw' | 'se' | 'sw'

/**
 * How a chart of a given width (in px) sets its labels, as the stylesheet does (work.css, .chart__label): the
 * type is 1.6% of the chart's width but never under 11 px, so on a narrow chart it is larger against the
 * drawing; and a chart under LABEL_SUB_FROM px names its planets without the line that says what each is.
 * `em` is the type's size in the drawing's units; `subEm` is the size of the second line against the first
 * (0.76, but never under 10 px).
 */
export interface LabelType {
  em: number
  sub: boolean
  subEm: number
}
export const LABEL_SUB_FROM = 640
export function labelType(chartWidth: number): LabelType {
  const px = Math.min(13.5, Math.max(11, chartWidth * 0.016))
  return { em: (px / chartWidth) * CHART.w * 1.01, sub: chartWidth >= LABEL_SUB_FROM, subEm: Math.max(10 / px, 0.76) }
}

/** A letter's width in the labels' face (Poppins, semi-bold) in em: measured on the page and rounded up. */
const letter = (c: string) => (/[MWmw@]/.test(c) ? 0.97 : /[iljtfrI.,' ]/.test(c) ? 0.38 : /[A-Z0-9]/.test(c) ? 0.74 : 0.63)
const textWidth = (text: string) => [...text].reduce((sum, c) => sum + letter(c), 0)

export interface Spot {
  project: Project
  x: number
  y: number
  /** diameter of the planet's disc */
  d: number
  lane: number
  /** where its label sits, chosen so labels keep clear of each other, the planets and the star */
  side: Side
  /** a label with no clear place is not shown until its planet is pointed at */
  shown: boolean
  /** a label with no room for its second line (what the project is) goes without it */
  short?: boolean
  /** how much larger than `d` the planet is drawn (the one at the reading line) */
  grown?: number
}

export interface Chart {
  rings: { rx: number; ry: number }[]
  spots: Spot[]
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/**
 * A label's size, estimated from its text. The figures are those of the stylesheet (work.css, .chart__label)
 * as measured on the page, each rounded up: a label is 12.55 em wide at most, 1.45 of that its padding and
 * border; the second line is in capitals, spaced out.
 */
function labelSize(p: Project, type: LabelType): { w: number; h: number } {
  const em = type.em
  const most = 12.7 * em
  const pad = 1.45 * em
  const title = textWidth(p.title) * em
  const sub = type.sub ? p.category.length * 0.78 * type.subEm * em : 0
  const lines = Math.min(3, Math.ceil(title / (most - pad)))
  const subLines = Math.ceil(sub / (most - pad))
  return { w: Math.min(most, Math.max(title, sub) + pad), h: (lines * 1.3 + (subLines ? 0.25 + subLines * 1.27 * type.subEm : 0) + 1) * em }
}

/** a ringed planet reaches further sideways than its disc */
const reachOf = (s: Spot) => (s.project.planet.ring ? s.d * 0.95 : s.d / 2)

/**
 * The label's box for one side of its planet. Matches the placement rules in work.css (.chart__label): beside
 * its planet a label stands 1.44 em off (a short line joins the two), above or under it 0.56 em. At a corner
 * it sits on the planet's shoulder, except at the reading line: that planet is ringed, and its label stands
 * out at the ring.
 */
function labelBox(side: Side, s: Spot, l: { w: number; h: number }, em: number): Box {
  const r = s.d / 2
  const k = s.d * ((s.grown ?? 1) > 1 ? (s.project.planet.ring ? 0.76 : 0.52) : 0.3)
  const lead = reachOf(s) + 1.44 * em
  const gap = r + 0.56 * em
  switch (side) {
    case 'e':
      return { x: s.x + lead, y: s.y - l.h / 2, ...l }
    case 'w':
      return { x: s.x - lead - l.w, y: s.y - l.h / 2, ...l }
    case 'n':
      return { x: s.x - l.w / 2, y: s.y - gap - l.h, ...l }
    case 's':
      return { x: s.x - l.w / 2, y: s.y + gap, ...l }
    case 'ne':
      return { x: s.x + k, y: s.y - k - l.h, ...l }
    case 'nw':
      return { x: s.x - k - l.w, y: s.y - k - l.h, ...l }
    case 'se':
      return { x: s.x + k, y: s.y + k, ...l }
    case 'sw':
      return { x: s.x - k - l.w, y: s.y + k, ...l }
  }
}

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

const outside = (a: Box) => a.w * a.h - overlap(a, { x: 4, y: 4, w: CHART.w - 8, h: CHART.h - 8 })

/** A planet's disc: its diameter in the drawing's units. */
const discOf = (p: Project) => 40 + 40 * ((p.planet.size - LIMITS.planetSize.min) / (LIMITS.planetSize.max - LIMITS.planetSize.min))

const starBox: Box = { x: CHART.cx - CHART.star / 2 - 8, y: CHART.cy - CHART.star / 2 - 8, w: CHART.star + 16, h: CHART.star + 16 }
const discBox = (s: Spot): Box => {
  const grown = s.grown ?? 1
  return { x: s.x - reachOf(s) * grown - 3, y: s.y - (s.d * grown) / 2 - 3, w: reachOf(s) * grown * 2 + 6, h: s.d * grown + 6 }
}

/** Prefer the side nearest the panel, but allow the label to step away from a planet on a nearby lane. */
const HELD_SIDES: Side[] = ['e', 'ne', 'se', 'n', 's', 'w', 'nw', 'sw']

/**
 * Chooses a side for every label so that labels keep clear of each other, the planets and the star. The
 * `held` label (the planet at the reading line) is always shown, towards its panel. Any other label left with
 * no clear place asks one neighbour to step aside, then gives up its second line, and failing that is marked
 * not shown. Returns how many are not shown, and how much of the held label is covered by a planet or the
 * star (which nothing here can mend).
 */
function placeLabels(spots: Spot[], type: LabelType, held?: Spot): { hidden: number; blocked: number } {
  const em = type.em
  const solid = spots.map(discBox)
  const boxes = new Map<Spot, Box>()
  const sizes = new Map(spots.map((s) => [s, labelSize(s.project, type)]))
  // what a label's box covers: the star, other planets, the labels in `among`, and the chart's edge
  const covers = (s: Spot, box: Box, among: Spot[]) => {
    let sum = overlap(box, starBox) + outside(box) * 4
    spots.forEach((other, i) => {
      if (other === s) return
      sum += overlap(box, solid[i])
      const label = among.includes(other) && boxes.get(other)
      if (label) sum += overlap(box, label)
    })
    return sum
  }
  // outward first: there is more room outside the lanes than between them
  const sidesOf = (s: Spot): Side[] => (s === held ? HELD_SIDES : s.x >= CHART.cx ? ['e', 'ne', 'se', 'n', 's', 'w', 'nw', 'sw'] : ['w', 'nw', 'sw', 'n', 's', 'e', 'ne', 'se'])
  const place = (s: Spot, among: Spot[]) => {
    const order: Side[] = sidesOf(s)
    let best = { cost: Infinity, covered: 0, side: order[0], box: labelBox(order[0], s, sizes.get(s)!, em) }
    order.forEach((side, rank) => {
      const box = labelBox(side, s, sizes.get(s)!, em)
      const covered = covers(s, box, among)
      // The selected label can never hide, so even a small overlap outweighs its preferred side.
      const cost = covered + rank * (s === held ? 0.05 : 24)
      if (cost < best.cost) best = { cost, covered, side, box }
    })
    s.side = best.side
    boxes.set(s, best.box)
    return best.covered
  }
  if (held) place(held, [])
  // The inner lanes are the crowded ones, so their labels choose first. Then every label gets to choose
  // again, twice, knowing where the others ended up.
  const inward = [...spots].sort((a, b) => a.lane - b.lane)
  for (let pass = 0; pass < 3; pass++) inward.forEach((s) => place(s, spots))
  // What still covers something goes, the worst first, until the chart is clean; the held label stays.
  spots.forEach((s) => (s.shown = true))
  const shown = () => spots.filter((s) => s.shown)
  for (;;) {
    let worst: { s: Spot; covered: number } | null = null
    for (const s of shown()) {
      if (s === held) continue
      const covered = covers(s, boxes.get(s)!, shown())
      if (covered > 0.5 && (!worst || covered > worst.covered)) worst = { s, covered }
    }
    if (!worst) break
    worst.s.shown = false
  }
  // A label that went may have a clear place now that others have gone, or get one if a single neighbour
  // steps aside to another side of its own planet.
  const rescue = (s: Spot) => {
    if (place(s, shown()) <= 0.5) return true
    for (const side of sidesOf(s)) {
      const box = labelBox(side, s, sizes.get(s)!, em)
      if (covers(s, box, []) > 0.5) continue
      const inWay = shown().filter((o) => overlap(box, boxes.get(o)!) > 0.5)
      if (inWay.length !== 1 || inWay[0] === held) continue
      const neighbour = inWay[0]
      const among = [...shown().filter((o) => o !== neighbour), s]
      s.side = side
      boxes.set(s, box)
      for (const other of sidesOf(neighbour)) {
        const moved = labelBox(other, neighbour, sizes.get(neighbour)!, em)
        if (covers(neighbour, moved, among) > 0.5) continue
        neighbour.side = other
        boxes.set(neighbour, moved)
        return true
      }
    }
    return false
  }
  for (const s of inward) {
    if (s.shown) continue
    s.shown = rescue(s)
    if (s.shown || !type.sub) continue
    // failing that, it gives up its second line
    sizes.set(s, labelSize(s.project, { ...type, sub: false }))
    s.short = s.shown = rescue(s)
  }
  return { hidden: spots.length - shown().length, blocked: held ? covers(held, boxes.get(held)!, []) : 0 }
}

/** The system at rest, as the 3D overview first shows it. */
export function chartSystem(projects: Project[], type: LabelType): Chart {
  const { bodies, lanes, outer } = layoutSystem(projects)
  const scale = CHART.rx / outer
  const spots: Spot[] = bodies.map((b) => {
    const a = (b.phase + VIEW_TURN) * Math.PI * 2
    const rx = b.orbitRadius * scale
    return { project: b.project, x: CHART.cx + Math.cos(a) * rx, y: CHART.cy + Math.sin(a) * rx * CHART.tilt, d: discOf(b.project), lane: b.lane, side: 'e', shown: true }
  })
  placeLabels(spots, type)
  return { rings: lanes.map((r) => ({ rx: r * scale, ry: r * scale * CHART.tilt })), spots }
}

/**
 * The same system set turning by the page's scroll (the wide simple view). The scroll is the system's clock:
 * it runs from 0 to one less than the number of projects, and at each whole number that project's planet is
 * at the reading line, a line down the chart a little right of the star. Inner lanes run faster.
 */
export interface Turning {
  rings: { rx: number; ry: number }[]
  /** one per project, in the content's order */
  bodies: { project: Project; lane: number; rx: number; d: number; dock: number; rate: number }[]
  /** each label while project k rests at the reading line: labels[k][body] */
  labels: { side: Side; shown: boolean; short: boolean }[][]
}

/** how far right of the star the reading line is, as a share of the innermost lane */
const READING_LINE = 0.9
/** turns per project for the innermost lane; each lane further out runs at LANE_SLOWS of the one inside it */
const INNER_RATE = 0.46
const LANE_SLOWS = 0.78
/** the first round tries rates up to 30% either side of the nominal one in coarse steps; later rounds, fine steps either side of where it got to */
const COARSE = [1, 0.94, 1.06, 0.88, 1.12, 0.82, 1.18, 0.76, 1.24, 0.7, 1.3]
const FINE = [0.98, 1.02]
/** the lane spacing, in the drawing's units, at which planets are drawn at their full size */
const LANE_ROOM = 51
/** the planet at the reading line is drawn this much larger */
export const DOCKED_GROWS = 1.2

/** Where a body is when the clock reads `at`, in the drawing's units; `near` is 1 at the front of its lane, 0 at the back. */
export function turningAt(body: Turning['bodies'][number], index: number, at: number) {
  const a = body.dock + body.rate * Math.PI * 2 * (index - at)
  return { x: CHART.cx + Math.cos(a) * body.rx, y: CHART.cy + Math.sin(a) * body.rx * CHART.tilt, near: 0.5 + 0.5 * Math.sin(a) }
}

export function turningSystem(projects: Project[], type: LabelType): Turning {
  const { bodies: laid, lanes, outer } = layoutSystem(projects)
  const scale = CHART.rx / outer
  const line = lanes[0] * scale * READING_LINE
  const byProject = [...laid].sort((a, b) => a.index - b.index)
  // when the lanes are crowded the planets are drawn smaller, so neighbours on lanes side by side can pass
  const crowd = Math.min(1, ((lanes[1] ?? lanes[0] * 2) - lanes[0]) * scale / LANE_ROOM)
  const bodies: Turning['bodies'] = byProject.map((b) => {
    const rx = b.orbitRadius * scale
    // at the reading line, on the far side of its lane: up and to the right of the star, level with the head
    // of the panel that tells of it
    return { project: b.project, lane: b.lane, rx, d: discOf(b.project) * crowd, dock: -Math.acos(Math.min(1, line / rx)), rate: 0 }
  })
  const spotsAt = (k: number): Spot[] =>
    bodies.map((b, i) => ({ project: b.project, ...turningAt(b, i, k), d: b.d, grown: i === k ? DOCKED_GROWS : 1, lane: b.lane, side: 'e' as Side, shown: true }))
  const rest = (k: number) => {
    const spots = spotsAt(k)
    return { spots, ...placeLabels(spots, type, spots[k]) }
  }
  // How badly a set of rates serves, counted cheaply (the search asks this a few hundred times): over every
  // rest, planets that cover each other, and whatever stands where the reading line's own label goes. Where
  // the other labels go is planned once, for the rates that win.
  const heldSize = bodies.map((b) => labelSize(b.project, type))
  const trouble = () => {
    let sum = 0
    for (let k = 0; k < bodies.length; k++) {
      const spots = spotsAt(k)
      const discs = spots.map(discBox)
      for (let i = 0; i < discs.length; i++) for (let j = i + 1; j < discs.length; j++) sum += overlap(discs[i], discs[j])
      const label = labelBox('e', spots[k], heldSize[k], type.em)
      sum += overlap(label, starBox) + outside(label)
      for (let i = 0; i < discs.length; i++) if (i !== k) sum += overlap(label, discs[i])
    }
    return sum
  }
  // Each lane's rate is chosen from those near its nominal one, the lanes tried one after another, inner first,
  // until a round changes nothing. A search like that can settle where no single lane can do better, so it is
  // begun again from a few other starts, each the same on every visit, and the best of them is kept.
  const nominal = lanes.map((_, lane) => INNER_RATE * LANE_SLOWS ** lane)
  const rates = [...nominal]
  const apply = () => bodies.forEach((b) => (b.rate = rates[b.lane]))
  const settle = () => {
    for (let pass = 0; pass < 4; pass++) {
      let changed = false
      for (let lane = 0; lane < lanes.length; lane++) {
        let best = { rate: rates[lane], trouble: Infinity }
        const tried = pass === 0 ? COARSE.map((c) => nominal[lane] * c) : FINE.map((c) => rates[lane] * c)
        for (const rate of [rates[lane], ...tried]) {
          // inner lanes always run faster than the lanes outside them
          if ((lane > 0 && rate > rates[lane - 1] * 0.95) || (lane < lanes.length - 1 && rate < rates[lane + 1] / 0.95)) continue
          rates[lane] = rate
          apply()
          const found = trouble()
          if (found < best.trouble - 0.5) best = { rate, trouble: found }
        }
        changed ||= best.rate !== rates[lane]
        rates[lane] = best.rate
        apply()
      }
      if (!changed && pass > 0) break
    }
    return trouble()
  }
  // The starts are tried until one leaves no more than one label at each rest for pointing at, and of them the
  // one kept is the one that leaves the fewest.
  const unnamed = () => {
    let sum = 0
    for (let k = 0; k < bodies.length; k++) {
      const { hidden, blocked } = rest(k)
      sum += Math.max(0, hidden - 1) + (blocked > 0.5 ? 1 : 0)
    }
    return sum
  }
  const UNNAMED = 1e6
  const score = () => settle() + UNNAMED * unnamed()
  const first = score()
  let kept = { rates: [...rates], trouble: first }
  for (let start = 1; start < 8 && kept.trouble >= UNNAMED; start++) {
    nominal.forEach((r, lane) => (rates[lane] = r * (1 + 0.24 * (((Math.sin((start * 7 + lane) * 12.9898) * 43758.5453) % 1 + 1) % 1 - 0.5))))
    const found = score()
    if (found < kept.trouble) kept = { rates: [...rates], trouble: found }
  }
  kept.rates.forEach((r, lane) => (rates[lane] = r))
  apply()
  const labels = bodies.map((_, k) => rest(k).spots.map((s) => ({ side: s.side, shown: s.shown, short: !!s.short })))
  return { rings: lanes.map((r) => ({ rx: r * scale, ry: r * scale * CHART.tilt })), bodies, labels }
}

/** For the tests: what the plan of the labels is worked out from. */
export { discBox, labelBox, labelSize, overlap, starBox }
