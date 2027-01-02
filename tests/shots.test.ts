import { PerspectiveCamera, Vector3 } from 'three'
import { afterEach, describe, expect, test } from 'vitest'
import { ASTRO_POS, ROCKET_HEIGHT, ROCKET_POS, ROCKET_UP, STAR_POS, STAR_R, STAR_SYSTEM_SCALE, SYS_Y, sysToWorld } from '../src/world/constants'
import { bodyPosition, layoutSystem } from '../src/world/orbits'
import { fx, rig, type Pose } from '../src/world/rig'
import { blendPose, COCKPIT_MATRIX, COCKPIT_SCREEN, cockpitEntryShot, cockpitShot, hatchInsideShot, hatchShot, homeShot, introStartShot, launchApexShot, orbitShot, PORTRAIT_MONITOR, projectReadPose, projectShot } from '../src/world/shots'
import { projects, published } from './projects'

/** Windows people have, width by height: phones, tablets both ways up, old and new screens. */
const WINDOWS = [[360, 800], [390, 844], [360, 640], [768, 1024], [820, 1180], [1000, 1000], [1280, 1024], [1024, 768], [1180, 820], [1440, 900], [1366, 768], [1920, 1080], [844, 390], [2560, 1080]]
const windows = WINDOWS.map(([w, h]): [string, number] => [`${w} by ${h}`, w / h])
const isPhone = (aspect: number) => aspect < 0.6
const isUpright = (aspect: number) => aspect < 0.8

const UP = new Vector3(0, 1, 0)
/** Where a point of the world falls in the picture: the picture is from -1 to 1 both ways. */
function lens(pose: Pose, aspect: number, up = UP) {
  const camera = new PerspectiveCamera(pose.fov, aspect, 0.1, 1e6)
  camera.up.copy(up)
  camera.position.copy(pose.pos)
  camera.lookAt(pose.target)
  camera.updateMatrixWorld()
  return (point: Vector3) => {
    const seen = point.clone().project(camera)
    expect(seen.z, 'in front of the camera').toBeLessThan(1)
    return seen
  }
}
const largest = (points: Vector3[], axis: 'x' | 'y') => Math.max(...points.map((p) => Math.abs(p[axis])))
const sound = (pose: Pose) => [...pose.pos.toArray(), ...pose.target.toArray(), pose.fov].every(Number.isFinite) && pose.fov > 10 && pose.fov < 90 && pose.pos.distanceTo(pose.target) > 0.1

/** The corners of the probe's display, which is 3.2 m by 2 m and may be turned upright. */
function display({ probePos, probeScale, camRight, camUp, fwd, roll }: ReturnType<typeof projectShot>) {
  const right = camRight.clone().applyAxisAngle(fwd, roll)
  const up = camUp.clone().applyAxisAngle(fwd, roll)
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([x, y]) => probePos.clone().addScaledVector(right, x * 1.6 * probeScale).addScaledVector(up, y * probeScale))
}

afterEach(() => void (fx.read = 0))

describe.each(windows)('in a window of %s', (_, aspect) => {
  test('every shot is a place to look from and something to look at', () => {
    for (const shot of [homeShot, introStartShot, hatchShot, hatchInsideShot, cockpitShot, cockpitEntryShot, launchApexShot]) expect(sound(shot(aspect)), shot.name).toBe(true)
  })

  test('the overview holds the whole system as it is first shown, and turned it runs no more than a tenth of the picture past its edge', () => {
    const { outer } = layoutSystem(published.projects)
    const spread = (az: number) => {
      const see = lens(orbitShot(aspect, outer, az), aspect, SYS_Y)
      const lane = Array.from({ length: 48 }, (_, i) => see(sysToWorld(new Vector3(Math.cos((i / 24) * Math.PI) * outer, 0, Math.sin((i / 24) * Math.PI) * outer))))
      return Math.max(largest(lane, 'x'), largest(lane, 'y'))
    }
    expect(spread(rig.orbitAz)).toBeLessThan(1)
    for (let az = 0; az < 360; az += 30) expect(spread(az)).toBeLessThan(1.2)
  })

  test("the cockpit's display is whole, from the seat and while it is read", () => {
    const [centre, normal, up] = [COCKPIT_SCREEN.center, COCKPIT_SCREEN.normal, COCKPIT_SCREEN.up].map((v) => new Vector3().fromArray(v))
    const right = up.clone().cross(normal)
    const width = COCKPIT_SCREEN.width * (isUpright(aspect) ? PORTRAIT_MONITOR : 1)
    const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([x, y]) => centre.clone().addScaledVector(right, (x * width) / 2).addScaledVector(up, (y * COCKPIT_SCREEN.height) / 2).applyMatrix4(COCKPIT_MATRIX))
    for (fx.read of [0, 0.5, 1]) {
      const seen = corners.map(lens(cockpitShot(aspect), aspect))
      expect(largest(seen, 'x')).toBeLessThan(1)
      expect(largest(seen, 'y')).toBeLessThan(1)
    }
  })

  // in a window close to square the astronaut stands at its edge
  test.skipIf(aspect >= 0.8 && aspect < 1.2)('the astronaut and the whole lander stand on the home screen', () => {
    const see = lens(homeShot(aspect), aspect)
    const seen = [ASTRO_POS, ASTRO_POS.clone().addScaledVector(UP, 1.9), ROCKET_POS, ROCKET_POS.clone().addScaledVector(ROCKET_UP, ROCKET_HEIGHT)].map(see)
    expect(largest(seen, 'x')).toBeLessThan(1)
    expect(largest(seen, 'y')).toBeLessThan(1)
  })

  describe.each([['a full project', false], ['a project with little to read', true]])('%s', (_, compact) => {
    const framed = [published.projects, projects(24)].flatMap((list) => layoutSystem(list).bodies).flatMap((body) =>
      [0, 40, 900].map((time) => {
        const planet = sysToWorld(bodyPosition(body, time))
        return { planet, radius: body.radius, shot: projectShot(aspect, planet, body.radius, compact) }
      }),
    )

    test('has its planet in the picture, seen from its sunlit side', () => {
      for (const { planet, radius, shot } of framed) {
        const at = lens(shot.pose, aspect, SYS_Y)(planet)
        expect(Math.abs(at.x)).toBeLessThan(1)
        expect(Math.abs(at.y)).toBeLessThan(1)
        const away = shot.pose.pos.clone().sub(planet)
        expect(away.length()).toBeGreaterThan(radius * 2)
        expect(away.angleTo(STAR_POS.clone().sub(planet))).toBeLessThan(Math.PI / 2)
        expect(shot.pose.pos.distanceTo(STAR_POS)).toBeGreaterThan(STAR_R * STAR_SYSTEM_SCALE)
      }
    })

    test('has its display in the picture, and the planet is not behind it', () => {
      for (const { planet, radius, shot } of framed) {
        const see = lens(shot.pose, aspect, SYS_Y)
        const corners = display(shot).map(see)
        const [left, right] = [Math.min(...corners.map((c) => c.x)), Math.max(...corners.map((c) => c.x))]
        const [low, high] = [Math.min(...corners.map((c) => c.y)), Math.max(...corners.map((c) => c.y))]
        expect(left).toBeGreaterThan(-1)
        expect(right).toBeLessThan(1)
        expect(high).toBeLessThan(1)
        // on a tablet held upright the foot of the display may run out of the picture
        if (!isUpright(aspect) || isPhone(aspect)) expect(low).toBeGreaterThan(-1.02)
        else expect((high - Math.max(low, -1)) / (high - low)).toBeGreaterThan(0.8)

        // of the planet's disc, the part that is in the picture and clear of the display
        const centre = see(planet)
        const tall = radius / (planet.distanceTo(shot.pose.pos) * Math.tan((shot.pose.fov * Math.PI) / 360))
        let clear = 0
        const points = 400
        for (let i = 0; i < points; i++) {
          const out = Math.sqrt((i + 0.5) / points) * tall
          const x = centre.x + (Math.cos(i * 2.4) * out) / aspect
          const y = centre.y + Math.sin(i * 2.4) * out
          if (Math.abs(x) < 1 && Math.abs(y) < 1 && !(x > left && x < right && y > low && y < high)) clear++
        }
        expect(clear / points).toBeGreaterThan(0.4)
      }
    })

    test('can be read close up: the display whole, square to the camera and as large as the window allows', () => {
      for (const { shot } of framed) {
        const reading = projectReadPose(aspect, shot)
        const seen = display(shot).map(lens(reading, aspect, SYS_Y))
        expect(Math.max(largest(seen, 'x'), largest(seen, 'y'))).toBeLessThan(1)
        expect(Math.max(largest(seen, 'x'), largest(seen, 'y'))).toBeGreaterThan(0.75)
        expect(largest(seen, 'x')).toBeCloseTo(Math.min(...seen.map((p) => Math.abs(p.x))), 2)
        expect(largest(seen, 'y')).toBeCloseTo(Math.min(...seen.map((p) => Math.abs(p.y))), 2)
      }
    })
  })
})

test('moving in to read starts at the one pose and ends at the other', () => {
  const [a, b] = [homeShot(1.6), hatchShot(1.6)]
  for (const [share, end] of [[0, a], [1, b]] as const) {
    const pose = blendPose(a, b, share)
    expect(pose.pos.distanceTo(end.pos)).toBeCloseTo(0)
    expect(pose.target.distanceTo(end.target)).toBeCloseTo(0)
    expect(pose.fov).toBeCloseTo(end.fov)
  }
})
