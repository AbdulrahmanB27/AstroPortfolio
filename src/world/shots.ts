import { Matrix4, Vector3 } from 'three'
import { ASTRO_POS, ROCKET_POS, ROCKET_UP, STAR_POS, SYS_MATRIX, SYS_X, SYS_Y, SYS_Z, layout } from './constants'
import { fx, type Pose } from './rig'
import cockpitLayout from '../../public/models/cockpit_layout.json'

/**
 * Authored hero shots. Each takes the viewport aspect and returns a pose,
 * so wide, standard and portrait screens each get a composed frame.
 */
const V = (x: number, y: number, z: number) => new Vector3(x, y, z)
const rad = (d: number) => (d * Math.PI) / 180
const GROUND_CAM = layout.ground.camera[1]

/** Aim from `pos` using yaw (deg, + = right) and pitch (deg, + = up); the star is straight ahead at yaw 0. */
function aim(pos: Vector3, yaw: number, pitch: number, dist = 100): Vector3 {
  const y = rad(yaw)
  const p = rad(pitch)
  return V(pos.x + Math.sin(y) * Math.cos(p) * dist, pos.y + Math.sin(p) * dist, pos.z - Math.cos(y) * Math.cos(p) * dist)
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))

// ───────────────────────────────────────────────────────────────── HOME ──
export function homeShot(aspect: number): Pose {
  if (aspect < 0.8) {
    // Portrait: star mid-frame, astronaut lower-left and lander lower-right in front of it, ground left clear for the menu.
    const pos = V(-1.5, GROUND_CAM + 1.45, 11.0)
    return { pos, target: aim(pos, 5.0, -6.0), fov: 76, sway: 0.03 }
  }
  // 16:9 is the reference; narrower landscape screens pull back a little.
  const t = (aspect - 1.3) / (1.78 - 1.3)
  const pos = V(lerp(-0.2, -0.75, t), GROUND_CAM + 1.22, lerp(10.4, 8.9, t))
  return { pos, target: aim(pos, lerp(2.0, 3.6, t), 3.4), fov: lerp(46, 39, t), sway: 0.035 }
}

/** First frame of the opening: high above the planet, looking past it at the star. */
export function introStartShot(aspect: number): Pose {
  const pos = V(-260, 520, 1500)
  return { pos, target: V(0, -60, -400), fov: aspect < 0.8 ? 62 : 36, sway: 0 }
}

// ─────────────────────────────────────────────────────────────── ROCKET ──
const rocketPoint = (h: number) => ROCKET_POS.clone().addScaledVector(ROCKET_UP, h)
/** Horizontal direction the hatch faces (the lander is yawed so it greets the camera). */
export const ROCKET_YAW = rad(-32)
const HATCH_DIR = V(Math.sin(ROCKET_YAW), 0, Math.cos(ROCKET_YAW))

/** Standing in front of the hatch, used on the way into the cockpit. */
export function hatchShot(aspect: number): Pose {
  const hatch = rocketPoint(3.7)
  const pos = hatch.clone().addScaledVector(HATCH_DIR, aspect < 0.8 ? 11.5 : 8.6).add(V(0.4, 0.2, 0))
  return { pos, target: hatch.clone().add(V(0, aspect < 0.8 ? 0.6 : 0.2, 0)), fov: aspect < 0.8 ? 56 : 40, sway: 0.01 }
}

export function hatchInsideShot(aspect: number): Pose {
  const hatch = rocketPoint(3.65)
  const pos = hatch.clone().addScaledVector(HATCH_DIR, 2.75)
  return { pos, target: hatch.clone(), fov: aspect < 0.8 ? 60 : 46, sway: 0 }
}

// ───────────────────────────────────────────────────────────── COCKPIT ──
/**
 * The cockpit set sits in the capsule, facing the star, pitched a touch nose-up so the star's dome
 * clears the top of the monitor in the window. All cockpit shots are authored in the room's own frame.
 */
export const COCKPIT_ORIGIN = rocketPoint(5.05)
export const COCKPIT_MATRIX = new Matrix4().makeRotationX(rad(1.9)).setPosition(COCKPIT_ORIGIN)
const room = (v: number[]) => V(v[0], v[1], v[2]).applyMatrix4(COCKPIT_MATRIX)
const roomDir = (v: number[]) => V(v[0], v[1], v[2]).transformDirection(COCKPIT_MATRIX)
export const COCKPIT_SCREEN = cockpitLayout.screen as { center: number[]; normal: number[]; up: number[]; width: number; height: number }

/** Camera looks exactly along the screen normal, so the display projects as a true rectangle for the DOM layer. */
/** On phones the main display is a narrower unit: both bezels fit the screen at reading size. */
export const PORTRAIT_MONITOR = 0.56

export function cockpitShot(aspect: number): Pose {
  const c = room(COCKPIT_SCREEN.center)
  const n = roomDir(COCKPIT_SCREEN.normal)
  const u = roomDir(COCKPIT_SCREEN.up)
  const portrait = aspect < 0.8
  // phones stand taller and closer: the display fills the lower half, the star's dome clears its top edge
  // (the phone monitor is a narrower unit, see CockpitSet: at this distance both of its bezels are in frame)
  const fov = portrait ? 66 : 46
  let d = portrait ? 1.56 : lerp(2.36, 2.14, (aspect - 1.3) / (1.78 - 1.3))
  let lift = portrait ? 0.27 : 0.165
  if (fx.read > 0) {
    // reading: square on to the display and close enough for it to fill the view (height-limited on wide
    // screens, width-limited on phones); the dark bezel stays in frame so it still reads as hardware
    const half = Math.tan(rad(fov / 2))
    const w = COCKPIT_SCREEN.width * (portrait ? PORTRAIT_MONITOR : 1)
    const dRead = Math.max(COCKPIT_SCREEN.height / 2 / (0.86 * half), w / 2 / (0.93 * half * aspect))
    d += (dRead - d) * fx.read
    lift *= 1 - fx.read
  }
  const pos = c.clone().addScaledVector(n, d).addScaledVector(u, lift)
  return { pos, target: pos.clone().addScaledVector(n, -3), fov, sway: 0 }
}

export function cockpitEntryShot(_aspect: number): Pose {
  const c = room(COCKPIT_SCREEN.center)
  const n = roomDir(COCKPIT_SCREEN.normal)
  const u = roomDir(COCKPIT_SCREEN.up)
  const pos = c.clone().addScaledVector(n, 2.72).addScaledVector(u, 0.5).add(V(0.42, 0, 0))
  return { pos, target: c.clone().addScaledVector(u, 0.1), fov: 56, sway: 0 }
}

// ─────────────────────────────────────────────────────────────── SYSTEM ──
const sys = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(SYS_MATRIX)

export interface OrbitFraming {
  /** Outer orbit radius that has to fit. */
  outer: number
}

/** Three-quarter overview of the whole system. `outer` is the widest orbit radius. */
export function orbitShot(aspect: number, outer: number, az = 0, el = 0, zoom = 1): Pose {
  const portrait = aspect < 0.8
  const fov = portrait ? 46 : 32
  const elev = rad((portrait ? 56 : 33) + el)
  const half = Math.atan(Math.tan(rad(fov / 2)) * aspect)
  // distance so the full ring width fits with margin; portrait accepts the ring exceeding the sides
  const fitW = (outer * (portrait ? 1.16 : 1.24)) / Math.tan(half)
  const fitH = (outer * Math.sin(elev) * 1.42) / Math.tan(rad(fov / 2))
  const dist = Math.max(fitW, fitH) * zoom
  const a = rad(az)
  const pos = sys(Math.sin(a) * Math.cos(elev) * dist, Math.sin(elev) * dist, Math.cos(a) * Math.cos(elev) * dist)
  // portrait: the camera looks at a point in front of the star, which lifts the map into the upper
  // part of the screen above the project list. The offset follows the azimuth so the map stays put while turning.
  const k = dist * 0.15
  const target = portrait ? sys(Math.sin(a) * k, 0, Math.cos(a) * k) : sys(0, 0, outer * 0.2)
  return { pos, target, fov, sway: dist * 0.0012 }
}

/** Mid-launch beat: above the home planet, watching it fall away with the star beyond. */
export function launchApexShot(_aspect: number): Pose {
  // high and behind the pad: the little planet low in frame, the lander climbing away towards the star
  const pos = V(-300, 700, 1900)
  return { pos, target: V(0, 150, -1500), fov: 46, sway: 0 }
}

// ────────────────────────────────────────────────────────────── PROJECT ──
interface ProjectLayout {
  /** The planet's radius, and its middle, right and up from the middle of the window. */
  planet: { r: number; x: number; y: number }
  /** The display's width as it is seen, and its middle. */
  display: { w: number; x: number; y: number }
}

/**
 * Where the planet and the display stand in the project view, all in half window heights. The display is as
 * large as leaves the whole probe in the picture; the planet is whole and fills the room that is left.
 */
function projectLayout(aspect: number, compact: boolean): ProjectLayout {
  // a tablet held upright: the display is as wide as the window, and the frame may leave the picture at its foot
  if (aspect >= 0.6 && aspect < 0.8 && !compact) return { planet: { r: 0.31, x: 0.29, y: 0.61 }, display: { w: 1.44 * aspect, x: 0, y: -0.36 } }
  if (aspect < 0.8 && !compact) {
    // upright, under the planet: the frame round the display stays in the picture on all four sides
    const w = Math.min(1.56 * aspect, 0.8)
    const h = w * 1.6
    const foot = -1 + 0.1
    const room = 1 - 0.05 - (foot + h)
    const r = Math.min(0.6 * aspect, room * 0.5)
    return { planet: { r, x: aspect - r * 1.08, y: 1 - 0.05 - r }, display: { w, x: 0, y: foot + h / 2 } }
  }
  if (aspect < 0.8) return { planet: { r: 0.31, x: 0.06, y: 0.41 }, display: { w: 1.66 * aspect, x: 0, y: -0.52 } }
  const w = Math.min(aspect, Math.max(1.66, 0.9 * aspect)) * (compact ? 0.7 : 1)
  const frame = w * 0.575
  const x = aspect * 0.91 - frame
  const room = x - frame + aspect
  return { planet: { r: Math.min(0.76, room * 0.435), x: -aspect + room * 0.52, y: -0.1 }, display: { w, x, y: -0.08 } }
}

/**
 * Frame one planet with the survey probe beside it. Returns the camera pose and where the probe
 * (and its display) must sit so that it faces the camera squarely.
 */
export function projectShot(aspect: number, planet: Vector3, radius: number, compact = false) {
  const portrait = aspect < 0.8
  const upright = portrait && !compact
  const fov = portrait ? 50 : 34
  const half = Math.tan(rad(fov / 2))
  const place = projectLayout(aspect, compact)
  // view the planet from the sunlit three-quarter side, slightly above the plane
  const toStar = STAR_POS.clone().sub(planet).normalize()
  const up = V(0, 1, 0).applyMatrix4(SYS_MATRIX).sub(STAR_POS).normalize()
  const side = new Vector3().crossVectors(up, toStar).normalize()
  const viewDir = toStar.clone().multiplyScalar(0.62).addScaledVector(side, 0.72).addScaledVector(up, 0.28).normalize()
  const camRight = new Vector3().crossVectors(viewDir.clone().negate(), up).normalize()
  const camUp = new Vector3().crossVectors(camRight, viewDir.clone().negate()).normalize()
  const dist = radius * Math.hypot(1, 1 / (place.planet.r * half))
  const target = planet
    .clone()
    .addScaledVector(camRight, -place.planet.x * half * dist)
    .addScaledVector(camUp, -place.planet.y * half * dist)
  const pos = target.clone().addScaledVector(viewDir, dist)
  const fwd = viewDir.clone().negate()
  // the probe floats close to the camera on the free side, facing it
  const probeDist = radius * (portrait ? 1.75 : 1.45)
  const probePos = pos
    .clone()
    .addScaledVector(fwd, probeDist)
    .addScaledVector(camRight, place.display.x * half * probeDist)
    .addScaledVector(camUp, place.display.y * half * probeDist)
  // the display is 3.2 by 2.0 m; on phones the probe rolls a quarter turn and it stands upright
  const probeScale = (place.display.w * half * probeDist) / (upright ? 2.0 : 3.2)
  return { pose: { pos, target, fov, sway: radius * 0.004 } as Pose, probePos, probeScale, camRight, camUp, fwd, roll: upright ? Math.PI / 2 : 0 }
}

export { ASTRO_POS }

/**
 * The same project framing with the camera pushed in on the probe's display (reading). It keeps the
 * establishing shot's direction, so the display stays square to the camera all the way in.
 */
export function projectReadPose(aspect: number, f: ReturnType<typeof projectShot>): Pose {
  const upright = f.roll !== 0
  const half = Math.tan(rad(f.pose.fov / 2))
  const w = (upright ? 2.0 : 3.2) * f.probeScale
  const h = (upright ? 3.2 : 2.0) * f.probeScale
  const d = Math.max(h / 2 / (0.82 * half), w / 2 / (0.9 * half * aspect))
  const pos = f.probePos.clone().addScaledVector(f.fwd, -d)
  const reach = f.pose.target.distanceTo(f.pose.pos)
  return { pos, target: pos.clone().addScaledVector(f.fwd, reach), fov: f.pose.fov, sway: 0 }
}

const smoother = (v: number) => {
  const c = Math.min(1, Math.max(0, v))
  return c * c * c * (c * (c * 6 - 15) + 10)
}

/**
 * From one project's view to another's in one move. The camera looks at a point that slides from the first planet
 * (`here`) to the second (`there`); it stands further off and higher while that point is on its way, and walks
 * round it by the shorter side. `at(t, out)` writes the pose at the share `t` of `seconds`.
 */
export function crossing(aspect: number, from: Pose, to: Pose, here: Vector3, there: Vector3) {
  const view = (p: Pose) => {
    const d = p.pos.clone().sub(p.target)
    const dist = d.length()
    d.divideScalar(dist)
    return { dist, high: Math.asin(d.dot(SYS_Y)), heading: Math.atan2(d.dot(SYS_X), d.dot(SYS_Z)) }
  }
  const a = view(from)
  const b = view(to)
  const round = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading))
  // far enough at the half-way point for both planets to be in the picture
  const wide = here.distanceTo(there) / 2 / (Math.tan(rad(to.fov / 2)) * aspect)
  const far = Math.log(Math.max(1.5, wide / Math.sqrt(a.dist * b.dist)))
  const HIGH = rad(44)
  // the views look past their planets, to leave room for the probe; on the way the planets have the middle
  const asideHere = from.target.clone().sub(here)
  const asideThere = to.target.clone().sub(there)
  return {
    seconds: 1.8 + (0.8 * Math.abs(round)) / Math.PI,
    at(t: number, out: Pose) {
      const k = smoother(t)
      const away = (4 * k * (1 - k)) ** 1.5
      const high = a.high + (b.high - a.high) * k
      const rise = high + (HIGH - high) * away
      const heading = a.heading + round * k
      const dist = Math.exp(Math.log(a.dist) + Math.log(b.dist / a.dist) * k + far * away)
      out.target
        .copy(here)
        .lerp(there, smoother((t - 0.18) / 0.64))
        .addScaledVector(asideHere, 1 - smoother(t / 0.5))
        .addScaledVector(asideThere, smoother((t - 0.5) / 0.5))
      out.pos
        .copy(out.target)
        .addScaledVector(SYS_Y, dist * Math.sin(rise))
        .addScaledVector(SYS_X, dist * Math.cos(rise) * Math.sin(heading))
        .addScaledVector(SYS_Z, dist * Math.cos(rise) * Math.cos(heading))
      out.fov = from.fov + (to.fov - from.fov) * k
    },
  }
}

export function blendPose(a: Pose, b: Pose, k: number): Pose {
  return { pos: a.pos.clone().lerp(b.pos, k), target: a.target.clone().lerp(b.target, k), fov: a.fov + (b.fov - a.fov) * k, sway: (a.sway ?? 0) * (1 - k) + (b.sway ?? 0) * k }
}

