import { Vector3 } from 'three'

// Where the departing lander goes along the ground, by how far it has flown downrange. It heads for the star
// while the camera is close, then swings round on to a course across the system, as if going into orbit, so in
// the overview it never flies into the star.
const STRAIGHT = 1200
const TURN_RADIUS = 1500
const TURN_ANGLE = (95 * Math.PI) / 180

/** How far round the lander has turned from the star (0 = heading for it), in radians. */
export function landerHeading(downrange: number): number {
  return Math.min(Math.max(0, downrange - STRAIGHT) / TURN_RADIUS, TURN_ANGLE)
}

/** The lander's ground offset from its pad, written into `out`. */
export function landerOffset(downrange: number, out: Vector3): Vector3 {
  if (downrange <= STRAIGHT) return out.set(0, 0, -downrange)
  const turned = landerHeading(downrange)
  const beyond = Math.max(0, downrange - STRAIGHT - TURN_RADIUS * TURN_ANGLE)
  return out.set(
    TURN_RADIUS * (1 - Math.cos(turned)) + beyond * Math.sin(turned),
    0,
    -(STRAIGHT + TURN_RADIUS * Math.sin(turned)) + beyond * Math.cos(turned),
  )
}
