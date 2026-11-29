import { LIMITS, type Project } from '../content/schema'
import { layoutSystem } from '../world/orbits'

/**
 * The star system as a flat drawing for the simple view: the same lanes as the 3D system, each planet at the
 * place on its lane where the 3D overview first shows it. Units are those of the drawing (CHART.w wide).
 */
export const CHART = { w: 1000, h: 600, cx: 500, cy: 300, rx: 392, tilt: 0.6, star: 76 }

/** Turns the drawing so a planet sits where the 3D overview first shows it. */
const VIEW_TURN = 0.05

export type Side = 'e' | 'w' | 'n' | 's' | 'ne' | 'nw' | 'se' | 'sw'

export interface Spot {
  project: Project
  x: number
  y: number
  /** diameter of the planet's disc */
  d: number
  lane: number
  /** where its label sits, chosen so labels keep clear of each other, the planets and the star */
  side: Side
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

// A label's size is estimated from its text. Its type is 16 units tall on a wide chart and up to 17.2 on
// the narrowest one (where the title is held at 11 px and the line under it at 10 px); the larger figures are
// used, so labels never come out bigger than planned.
const LABEL_MAX = 215
const LABEL_PAD = 24
const GAP = 9

function labelSize(p: Project): { w: number; h: number } {
  const room = LABEL_MAX - LABEL_PAD
  const title = p.title.length * 9.8
  const sub = p.category.length * 12
  const lines = Math.min(3, Math.ceil(title / room))
  return { w: Math.min(LABEL_MAX, Math.max(title, sub) + LABEL_PAD), h: lines * 21.5 + (p.category ? 23.5 : 0) + 16 }
}

/** The label's box for one side of its planet. Matches the placement rules in ui.css (.chart__label). */
function labelBox(side: Side, x: number, y: number, d: number, reach: number, l: { w: number; h: number }): Box {
  const r = d / 2
  const k = d * 0.3
  switch (side) {
    case 'e':
      return { x: x + reach + GAP, y: y - l.h / 2, ...l }
    case 'w':
      return { x: x - reach - GAP - l.w, y: y - l.h / 2, ...l }
    case 'n':
      return { x: x - l.w / 2, y: y - r - GAP - l.h, ...l }
    case 's':
      return { x: x - l.w / 2, y: y + r + GAP, ...l }
    case 'ne':
      return { x: x + k, y: y - k - l.h, ...l }
    case 'nw':
      return { x: x - k - l.w, y: y - k - l.h, ...l }
    case 'se':
      return { x: x + k, y: y + k, ...l }
    case 'sw':
      return { x: x - k - l.w, y: y + k, ...l }
  }
}

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

const outside = (a: Box) => a.w * a.h - overlap(a, { x: 6, y: 6, w: CHART.w - 12, h: CHART.h - 12 })

export function chartSystem(projects: Project[]): Chart {
  const { bodies, lanes, outer } = layoutSystem(projects)
  const scale = CHART.rx / outer
  const { min, max } = LIMITS.planetSize
  const spots: Spot[] = bodies.map((b) => {
    const a = (b.phase + VIEW_TURN) * Math.PI * 2
    const rx = b.orbitRadius * scale
    const size = (b.project.planet.size - min) / (max - min)
    return { project: b.project, x: CHART.cx + Math.cos(a) * rx, y: CHART.cy + Math.sin(a) * rx * CHART.tilt, d: 32 + 30 * size, lane: b.lane, side: 'e' }
  })

  // a ringed planet reaches further sideways than its disc
  const reach = (s: Spot) => (s.project.planet.ring ? s.d * 0.95 : s.d / 2)
  const solid: Box[] = [
    { x: CHART.cx - CHART.star / 2 - 8, y: CHART.cy - CHART.star / 2 - 8, w: CHART.star + 16, h: CHART.star + 16 },
    ...spots.map((s) => ({ x: s.x - reach(s) - 3, y: s.y - s.d / 2 - 3, w: reach(s) * 2 + 6, h: s.d + 6 })),
  ]
  const labels = new Map<Spot, Box>()
  const place = (s: Spot) => {
    const size = labelSize(s.project)
    const own = solid[spots.indexOf(s) + 1]
    const others = [...solid.filter((o) => o !== own), ...[...labels].filter(([of]) => of !== s).map(([, box]) => box)]
    // outward first: there is more room outside the lanes than between them
    const order: Side[] = s.x >= CHART.cx ? ['e', 'ne', 'se', 'n', 's', 'w', 'nw', 'sw'] : ['w', 'nw', 'sw', 'n', 's', 'e', 'ne', 'se']
    let best = { cost: Infinity, side: order[0], box: labelBox(order[0], s.x, s.y, s.d, reach(s), size) }
    order.forEach((side, rank) => {
      const box = labelBox(side, s.x, s.y, s.d, reach(s), size)
      const cost = others.reduce((sum, o) => sum + overlap(box, o), 0) + outside(box) * 4 + rank * 24
      if (cost < best.cost) best = { cost, side, box }
    })
    s.side = best.side
    labels.set(s, best.box)
  }
  // The inner lanes are the crowded ones, so their labels choose first. Then every label gets to choose
  // again, twice, knowing where the others ended up.
  const inward = [...spots].sort((a, b) => a.lane - b.lane)
  for (let pass = 0; pass < 3; pass++) inward.forEach(place)
  return { rings: lanes.map((r) => ({ rx: r * scale, ry: r * scale * CHART.tilt })), spots }
}
