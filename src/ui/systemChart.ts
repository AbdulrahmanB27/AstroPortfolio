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
export const LABEL_SUB_FROM = 700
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
  /** how much larger than `d` the planet is drawn (the one being read, which grows towards the reading line) */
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

/** How wide a label's text may run, and the padding and border round it, in em. */
const LABEL_TEXT = 11.25
const LABEL_PAD = 1.45

/**
 * A title as a label sets it: on one line, or on two as even as its words allow. (Left to wrap by itself it
 * fills the first line and leaves the box wider than either.)
 */
export function labelLines(title: string): string[] {
  if (textWidth(title) <= LABEL_TEXT) return [title]
  const words = title.split(' ')
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' ') + ' ', words.slice(i + 1).join(' ')])
  const longest = (lines: string[]) => Math.max(...lines.map(textWidth))
  return splits.length ? splits.reduce((a, b) => (longest(b) < longest(a) ? b : a)) : [title]
}

/**
 * A label's size, estimated from its text. The figures are those of the stylesheet (work.css, .chart__label)
 * as measured on the page, each rounded up; the second line is in capitals, spaced out.
 */
function labelSize(p: Project, type: LabelType): { w: number; h: number } {
  const em = type.em
  const pad = LABEL_PAD * em
  const text = LABEL_TEXT * em
  const titleLines = labelLines(p.title).map((line) => textWidth(line) * em)
  const sub = type.sub ? p.category.length * 0.78 * type.subEm * em : 0
  const lines = titleLines.reduce((sum, width) => sum + Math.ceil(width / text), 0)
  const subLines = Math.ceil(sub / text)
  return { w: Math.min(text, Math.max(...titleLines, sub)) + pad, h: (lines * 1.3 + (subLines ? 0.25 + subLines * 1.27 * type.subEm : 0) + 1) * em }
}

/** how far off a label stands beside its planet, in em */
const BESIDE = 1.44

/** a ringed planet reaches further sideways than its disc */
const reachOf = (s: Spot) => (s.project.planet.ring ? s.d * 0.95 : s.d / 2)

/**
 * The label's box for one side of its planet. Matches the placement rules in work.css (.chart__label): beside
 * its planet a label stands BESIDE em off (a short line joins the two) or `out` further, above or under it
 * 0.56 em. At a corner
 * it sits on the planet's shoulder, except for the project being read: that planet is ringed, and its label
 * stands out at the ring.
 */
function labelBox(side: Side, s: Spot, l: { w: number; h: number }, em: number, out = 0): Box {
  const r = s.d / 2
  const k = s.d * (s.grown ? (s.project.planet.ring ? 0.76 : 0.52) : 0.3)
  const lead = reachOf(s) + (BESIDE + out) * em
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

/** how much of two boxes lies over one another (asked very often, and mostly of boxes far apart) */
function overlap(a: Box, b: Box) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  if (w <= 0) return 0
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return h <= 0 ? 0 : w * h
}

const outside = (a: Box) => a.w * a.h - overlap(a, { x: 4, y: 4, w: CHART.w - 8, h: CHART.h - 8 })

/** A planet's disc: its diameter in the drawing's units. */
const discOf = (p: Project) => 40 + 40 * ((p.planet.size - LIMITS.planetSize.min) / (LIMITS.planetSize.max - LIMITS.planetSize.min))

const starBox: Box = { x: CHART.cx - CHART.star / 2 - 8, y: CHART.cy - CHART.star / 2 - 8, w: CHART.star + 16, h: CHART.star + 16 }
const discBox = (s: Spot, room = 3): Box => {
  const grown = s.grown ?? 1
  return { x: s.x - reachOf(s) * grown - room, y: s.y - (s.d * grown) / 2 - room, w: (reachOf(s) * grown + room) * 2, h: s.d * grown + room * 2 }
}

/** How far into the amber ring round the planet being read another planet stands (the ring is drawn in work.css). */
const RING_ROOM = 2
const intoRing = (read: Spot, other: Spot) =>
  Math.max(0, read.d * (read.project.planet.ring ? 1.06 : 0.72) * (read.grown ?? 1) + reachOf(other) + RING_ROOM - Math.hypot(other.x - read.x, other.y - read.y))

/** A place for the name of the planet being read: a side of it, and how far off it stands there, in em. */
export interface NamePlace {
  side: Side
  gap?: number
}

/** Prefer the side nearest the panel, but allow the label to step away from a planet on a nearby lane. */
const HELD_SIDES: Side[] = ['e', 'ne', 'se', 'n', 's', 'w', 'nw', 'sw']
/** While the system turns, a name with no clear place close by may also stand further out, on a longer line. */
const NAME_PLACES: NamePlace[] = [...HELD_SIDES.map((side) => ({ side })), ...[2.5, 5].flatMap((out) => (['e', 'w'] as Side[]).map((side) => ({ side, gap: BESIDE + out })))]

/**
 * Chooses a side for every label so that labels keep clear of each other, the planets and the star. The
 * `held` label (the planet at the reading line) is always shown, towards its panel. Any other label left with
 * no clear place asks one neighbour to step aside, then gives up its second line, and failing that is marked
 * not shown. Returns how many are not shown, and how much of the held label is covered by a planet or the
 * star (which nothing here can mend).
 */
function placeLabels(spots: Spot[], type: LabelType, held?: Spot, heldSides = HELD_SIDES): { hidden: number; blocked: number } {
  const em = type.em
  const solid = spots.map((s) => discBox(s))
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
  const sidesOf = (s: Spot): Side[] => (s === held ? heldSides : s.x >= CHART.cx ? ['e', 'ne', 'se', 'n', 's', 'w', 'nw', 'sw'] : ['w', 'nw', 'sw', 'n', 's', 'e', 'ne', 'se'])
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
  /**
   * Where project k's own name stands while the system turns, in TURN_PARTS parts from half a project before
   * its rest to half a project after: names[k][part]. Null where no place by its planet is clear.
   */
  names: (NamePlace | null)[][]
}

/** the turn from half-way before a project to half-way after it, in parts: its name keeps one side through each */
const TURN_PARTS = 16
/** which part of its turn a project is in when the clock reads `at` */
export const turnPart = (index: number, at: number) => Math.min(TURN_PARTS - 1, Math.max(0, Math.floor((at - index + 0.5) * TURN_PARTS)))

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
  const spotsAt = (k: number, at = k): Spot[] => {
    const grown = 1 + (DOCKED_GROWS - 1) * Math.max(0, 1 - Math.abs(at - k) * 2)
    return bodies.map((b, i) => {
      const { x, y } = turningAt(b, i, at)
      return { project: b.project, x, y, d: b.d, grown: i === k ? grown : undefined, lane: b.lane, side: 'e', shown: true }
    })
  }
  // Which places for project k's name are clear of the star and every other planet, in each part of its turn.
  const clearPlaces = (k: number): NamePlace[][] => {
    const clearAt = (at: number) => {
      const spots = spotsAt(k, at)
      const planet = spots[k]
      const solid = [starBox, ...spots.filter((s) => s !== planet).map((s) => discBox(s))]
      return NAME_PLACES.filter(({ side, gap = BESIDE }) => {
        const label = labelBox(side, planet, heldSize[k], type.em, gap - BESIDE)
        if (outside(label) > 0.5) return false
        // a longer line must not run across a planet either
        if (gap > BESIDE) {
          const from = side === 'e' ? planet.x + reachOf(planet) : label.x + label.w
          const line = { x: from, y: planet.y - 3, w: gap * type.em, h: 6 }
          if (solid.some((box) => overlap(line, box) > 0.5)) return false
        }
        return solid.every((box) => overlap(label, box) < 0.5)
      })
    }
    const ends = Array.from({ length: TURN_PARTS + 1 }, (_, i) => clearAt(k - 0.5 + i / TURN_PARTS))
    return ends.slice(1).map((after, i) => after.filter((place) => ends[i].includes(place)))
  }
  /** the sides of its planet, the one that stays clear for most of the turn first */
  const steadiest = (clear: NamePlace[][]) => {
    const parts = new Map(HELD_SIDES.map((side) => [side, clear.filter((places) => places.some((p) => p.side === side && !p.gap)).length]))
    return [...HELD_SIDES].sort((a, b) => parts.get(b)! - parts.get(a)!)
  }
  const rest = (k: number, clear: NamePlace[][]) => {
    const spots = spotsAt(k)
    return { spots, ...placeLabels(spots, type, spots[k], steadiest(clear)) }
  }
  // How badly a set of rates serves, counted cheaply (the search asks this a few hundred times): over every
  // rest, planets that cover each other, and whatever stands where the reading line's own label goes. Where
  // the other labels go is planned once, for the rates that win.
  const heldSize = bodies.map((b) => labelSize(b.project, type))
  // A body's disc and the reading line's label keep their shape wherever they are, so each is measured once
  // from its planet's middle and only moved.
  const middle = (i: number, k: number): Spot => ({ project: bodies[i].project, x: 0, y: 0, d: bodies[i].d, grown: i === k ? DOCKED_GROWS : undefined, lane: 0, side: 'e', shown: true })
  const shapes = bodies.map((_, i) => middle(i, -1))
  const discShape = bodies.map((_, i) => discBox(middle(i, -1)))
  const heldDisc = bodies.map((_, k) => discBox(middle(k, k)))
  const heldLabel = bodies.map((_, k) => labelBox('e', middle(k, k), heldSize[k], type.em))
  const moved = (box: Box, by: { x: number; y: number }): Box => ({ x: box.x + by.x, y: box.y + by.y, w: box.w, h: box.h })
  const trouble = () => {
    let sum = 0
    for (let k = 0; k < bodies.length; k++) {
      const places = bodies.map((b, i) => turningAt(b, i, k))
      const discs = places.map((place, i) => moved(i === k ? heldDisc[i] : discShape[i], place))
      for (let i = 0; i < discs.length; i++) for (let j = i + 1; j < discs.length; j++) sum += overlap(discs[i], discs[j])
      const label = moved(heldLabel[k], places[k])
      sum += overlap(label, starBox) + outside(label)
      for (let i = 0; i < discs.length; i++) {
        if (i === k) continue
        sum += overlap(label, discs[i]) + 20 * intoRing({ ...shapes[k], ...places[k], grown: DOCKED_GROWS }, { ...shapes[i], ...places[i] })
      }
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
  // The starts are tried until one covers no planet with another at a rest, keeps the ring of the planet being
  // read clear of the others, leaves no more than one label there
  // for pointing at, and leaves the name of the project being read without a place for no more than three parts
  // of a turn in all. Of them the one kept is the one that comes nearest to that.
  // Planets are counted first: that is cheap, and rates that are already no better than `enough` need no labels.
  const faults = (enough: number) => {
    let sum = 0
    for (let k = 0; k < bodies.length; k++) {
      const spots = spotsAt(k)
      const discs = spots.map((s) => discBox(s, 0))
      discs.forEach((disc, i) => (sum += 2 * discs.slice(i + 1).filter((other) => overlap(disc, other) > 0).length))
      sum += 2 * spots.filter((s, i) => i !== k && intoRing(spots[k], s) > 0).length
    }
    for (let k = 0; k < bodies.length && sum < enough; k++) {
      const clear = clearPlaces(k)
      const { hidden, blocked } = rest(k, clear)
      sum += Math.max(0, hidden - 1) + (blocked > 0.5 ? 3 : 0) + clear.filter((places) => places.length === 0).length / TURN_PARTS
    }
    return sum
  }
  const FAULT = 1e6
  const STARTS = 15
  // (found by trying thousands: with the projects as they are, one of these serves every width of the chart)
  const GOOD_STARTS = [[1087, 0.6], [833, 0.4], [3541, 0.4], [1745, 0.6]]
  const score = (enough: number) => settle() + FAULT * faults(enough / FAULT)
  const first = score(Infinity)
  let kept = { rates: [...rates], trouble: first }
  for (let start = 1; start < STARTS && kept.trouble >= (FAULT * 3.5) / TURN_PARTS; start++) {
    const [seed, spread] = GOOD_STARTS[start - 1] ?? [start * 59, 0.24]
    nominal.forEach((r, lane) => (rates[lane] = r * (1 + spread * (((Math.sin((seed + lane) * 12.9898) * 43758.5453) % 1 + 1) % 1 - 0.5))))
    const found = score(kept.trouble)
    // (a start may have an inner lane slower than the next one out, and not every one of those comes right)
    const inOrder = rates.every((rate, lane) => lane === 0 || rate < rates[lane - 1])
    if (inOrder && found < kept.trouble) kept = { rates: [...rates], trouble: found }
  }
  kept.rates.forEach((r, lane) => (rates[lane] = r))
  apply()
  const clear = bodies.map((_, k) => clearPlaces(k))
  const labels = bodies.map((_, k) => rest(k, clear[k]).spots.map((s) => ({ side: s.side, shown: s.shown, short: !!s.short })))
  const names = bodies.map((_, k) => namePlaces(clear[k], labels[k][k].side))
  return { rings: lanes.map((r) => ({ rx: r * scale, ry: r * scale * CHART.tilt })), bodies, labels, names }
}

/**
 * A place for the name in each part of a turn. From the rest outwards it stays where it is for as long as that
 * is clear, then goes where it can stay longest, close to its planet rather than far.
 */
function namePlaces(clear: NamePlace[][], atRest: Side): (NamePlace | null)[] {
  const names: (NamePlace | null)[] = Array(clear.length).fill(null)
  const walk = (from: number, step: 1 | -1) => {
    const stays = (place: NamePlace, part: number) => {
      let parts = 0
      for (let i = part; clear[i]?.includes(place); i += step) parts++
      return parts - (place.gap ?? 0) * 0.4
    }
    let place: NamePlace | null = NAME_PLACES.find((p) => p.side === atRest)!
    for (let part = from; part >= 0 && part < clear.length; part += step) {
      if (!place || !clear[part].includes(place)) place = clear[part].reduce<NamePlace | null>((best, p) => (!best || stays(p, part) > stays(best, part) ? p : best), null)
      names[part] = place
    }
  }
  walk(clear.length / 2, 1)
  walk(clear.length / 2 - 1, -1)
  return names
}

/** For the tests: what the plan of the labels is worked out from. */
export { discBox, labelBox, labelSize, intoRing, overlap, starBox }
