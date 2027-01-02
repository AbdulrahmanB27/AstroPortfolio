import { Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import { bodyPosition, layoutSystem, moonOffset, moonSize } from '../src/world/orbits'
import { LANE_FIRST, LANE_OUTER_MAX, STAR_R, STAR_SYSTEM_SCALE } from '../src/world/constants'
import { projects, published } from './projects'

const systems: [string, ReturnType<typeof projects>][] = [0, 1, 2, 3, 6, 7, 10, 16, 24].map((n) => [`${n} projects`, projects(n)])
systems.push(['the published projects', published.projects])

/** How far apart two places on a lane are, in turns. */
const apart = (a: number, b: number) => Math.abs(((((a - b) % 1) + 1.5) % 1) - 0.5)

describe.each(systems)('a system of %s', (_, list) => {
  const system = layoutSystem(list)

  test('gives every project one planet, in the order of the content', () => {
    expect(system.bodies.map((b) => b.project)).toEqual(list)
    expect(system.bodies.map((b) => b.index)).toEqual(list.map((_, i) => i))
  })

  test('has lanes that widen outwards, clear of the star and within reach of the camera', () => {
    expect(system.lanes.length).toBeGreaterThan(0)
    expect(system.lanes[0]).toBeGreaterThanOrEqual(LANE_FIRST)
    expect([...system.lanes].sort((a, b) => a - b)).toEqual(system.lanes)
    expect(system.outer).toBe(system.lanes.at(-1))
    expect(system.outer).toBeLessThanOrEqual(LANE_OUTER_MAX + 1)
    for (const b of system.bodies) expect(b.orbitRadius - b.radius).toBeGreaterThan(STAR_R * STAR_SYSTEM_SCALE)
  })

  test('never lets two planets touch, however long it runs', () => {
    const gap = system.lanes.length > 1 ? system.lanes[1] - system.lanes[0] : Infinity
    for (const b of system.bodies) {
      expect(b.radius).toBeGreaterThan(0)
      // on lanes side by side: both planets fit between them
      expect(b.radius * 2).toBeLessThan(gap)
      // on one lane: they run at one speed, so they stay as far apart as they start
      for (const mate of system.bodies.filter((o) => o !== b && o.lane === b.lane)) {
        expect(mate.speed).toBe(b.speed)
        expect(2 * b.orbitRadius * Math.sin(Math.PI * apart(b.phase, mate.phase))).toBeGreaterThan(b.radius + mate.radius)
      }
    }
  })

  test('runs its inner lanes faster, in circles round the star', () => {
    for (const b of system.bodies) {
      for (const other of system.bodies) if (other.lane > b.lane) expect(b.speed).toBeGreaterThan(other.speed)
      for (const t of [0, 40, 1e3, 1e6]) expect(bodyPosition(b, t).length()).toBeCloseTo(b.orbitRadius, 3)
    }
  })
})

test('a planet keeps the lane and the place the content gives it', () => {
  const list = projects(6)
  list[4].planet.orbit = 2
  list[4].planet.phase = 0.6
  const body = layoutSystem(list).bodies[4]
  expect(body.lane).toBe(1)
  expect(body.phase).toBeCloseTo(0.6)
})

test('a place that is taken is not given twice', () => {
  const list = projects(4)
  for (const p of list) Object.assign(p.planet, { orbit: 1, phase: 0.25 })
  const phases = layoutSystem(list).bodies.map((b) => b.phase)
  for (const a of phases) for (const b of phases) if (a !== b) expect(apart(a, b)).toBeGreaterThan(0.05)
  expect(new Set(phases).size).toBe(4)
})

test("moons stay outside their planet and out of each other's way", () => {
  for (let t = 0; t < 400; t += 3) {
    const moons = [0, 1, 2].map((i) => moonOffset(7, i, t, new Vector3()))
    moons.forEach((m, i) => expect(m.length() - moonSize(i)).toBeGreaterThan(1.2))
    expect(moons[0].distanceTo(moons[1])).toBeGreaterThan(moonSize(0) + moonSize(1))
    expect(moons[1].distanceTo(moons[2])).toBeGreaterThan(moonSize(1) + moonSize(2))
  }
})
