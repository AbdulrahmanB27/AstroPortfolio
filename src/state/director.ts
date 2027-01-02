import gsap from 'gsap'
import { CatmullRomCurve3, Quaternion, Vector3 } from 'three'
import { app, type Tab } from './store'
import { fx, rig, setPose, currentPose, type Pose, type ShotFn } from '../world/rig'
import {
  blendPose,
  cockpitEntryShot,
  cockpitShot,
  crossing,
  hatchInsideShot,
  hatchShot,
  homeShot,
  introStartShot,
  launchApexShot,
  orbitShot,
  projectReadPose,
  projectShot,
} from '../world/shots'
import { ASTRO_POS, ROCKET_POS, ROCKET_UP, SYS_MATRIX } from '../world/constants'
import { landerOffset } from '../world/landerPath'
import { bodyPosition, planetScale, systemRefs } from '../world/orbits'
import { isHere, whenHere, type Part } from '../world/parts'
import { qa } from '../qa/params'
import { closeLayer, goTo, here, HOME, openLayer, projectAddress, projectIn, retitle, SIMPLE, standAt, startingPlace, SYSTEM, tabAddress, tabIn } from './places'

/**
 * The one place that owns transitions. Every move is a single GSAP timeline that:
 *  - locks input (`busy`) for its duration,
 *  - can be skipped (jumps to its end, which always calls the matching static state),
 *  - has a reduced-motion variant (a short dip to black instead of travel).
 */
const aspect = () => window.innerWidth / Math.max(1, window.innerHeight)
const outer = () => systemRefs.layout?.outer ?? 20000
const V = (x: number, y: number, z: number) => new Vector3(x, y, z)

let active: gsap.core.Timeline | null = null

/** Where the survey probe sits for the focused project (read by ProbeSet and the project panel). */
export const probeState = {
  pos: new Vector3(),
  quat: new Quaternion(),
  scale: 1,
  valid: false,
  /** true when the display stands on end (phones, full entries) */
  upright: false,
}

// ───────────────────────────────────────────────────────── static states ──
function resetFx() {
  fx.engine = 0
  fx.lift = 0
  fx.downrange = 0
  fx.pitch = 0
  fx.rocketVisible = 1
  fx.hatch = 0
  fx.hatchGlow = 0
  fx.cockpitPower = 0
  fx.blackout = 0
  fx.system = 0
  fx.focusDim = 0
  fx.probe = 0
  fx.dust = 0
  fx.gag = -1
  fx.read = 0
  rig.roll = 0
}

/** Default overview is turned a little so the home planet shows a lit crescent beside the star. */
export const ORBIT_AZ = 24
const orbitResting: ShotFn = (a) => orbitShot(a, outer(), rig.orbitAz, rig.orbitEl, rig.orbitZoom)

function setHome() {
  resetFx()
  rig.resting = homeShot
  setPose(homeShot(aspect()))
  app().set({ mode: 'home', menuUp: false, busy: false, skippable: false, projectId: null, hoverId: null })
}

function setCockpit(tab?: Tab) {
  resetFx()
  fx.cockpitPower = 1
  fx.rocketVisible = 0
  rig.resting = cockpitShot
  setPose(cockpitShot(aspect()))
  app().set({ mode: 'cockpit', busy: false, skippable: false, projectId: null, ...(tab ? { tab } : {}) })
}

function setOrbit() {
  resetFx()
  fx.system = 1
  fx.rocketVisible = 0
  rig.resting = orbitResting
  setPose(orbitResting(aspect()))
  app().set({ mode: 'orbit', busy: false, skippable: false, projectId: null, hoverId: null })
}

function projectFraming(id: string) {
  const b = systemRefs.world.get(id)
  if (!b) return null
  return projectShot(aspect(), b.pos, b.radius, isCompact(id))
}

/** Entries with almost nothing to show get a smaller display so the planet carries the frame. */
function isCompact(id: string) {
  const p = app().content?.projects.find((x) => x.id === id)
  return !!p && p.media.length === 0 && p.description.join(' ').length < 80
}

function placeProbe(f: NonNullable<ReturnType<typeof projectFraming>>) {
  probeState.pos.copy(f.probePos)
  // face the camera squarely: the probe's +Z looks back along the view direction
  const m = new Quaternion()
  const z = f.fwd.clone().negate()
  const x = f.camRight.clone()
  const y = f.camUp.clone()
  m.setFromRotationMatrix({ elements: [x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, 0, 0, 0, 1] } as never)
  probeState.quat.copy(m)
  if (f.roll) probeState.quat.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), f.roll))
  probeState.scale = f.probeScale
  probeState.upright = !!f.roll
  probeState.valid = true
}

function setProject(id: string) {
  resetFx()
  fx.system = 1
  fx.rocketVisible = 0
  fx.focusDim = 1
  fx.probe = 1
  const f = projectFraming(id)
  if (!f) return setOrbit()
  placeProbe(f)
  rig.resting = (a) => {
    const b = systemRefs.world.get(id)
    if (!b) return orbitResting(a)
    const fr = projectShot(a, b.pos, b.radius, isCompact(id))
    placeProbe(fr)
    return fx.read > 0 ? blendPose(fr.pose, projectReadPose(a, fr), fx.read) : fr.pose
  }
  setPose(f.pose)
  app().set({ mode: 'project', busy: false, skippable: false, projectId: id, hoverId: null })
}

/** Where every planet is and how large, as the system view has it: what a project's framing needs when no frame of that view has been drawn. */
function placePlanets() {
  systemRefs.layout?.bodies.forEach((b) => {
    const w = systemRefs.world.get(b.project.id)
    if (!w) return
    bodyPosition(b, fx.orbitTime, w.pos).applyMatrix4(SYS_MATRIX)
    w.radius = b.radius * planetScale(aspect(), 1)
  })
}

/** The parts of the scene an address shows. */
function partsOf(address: string): Part[] {
  if (address === HOME) return []
  if (tabIn(address)) return ['cockpit']
  return projectIn(address) ? ['system', 'probe'] : ['system']
}

/** The scene at an address, with no way there played. */
function show(address: string) {
  const tab = tabIn(address)
  const id = projectIn(address)
  if (tab) return setCockpit(tab)
  if (address === HOME) return setHome()
  setOrbit()
  if (!id) return
  placePlanets()
  setProject(id)
}

// ───────────────────────────────────────────────────────── tween helpers ──
let readTween: gsap.core.Tween | null = null

function begin(skippable: boolean) {
  active?.kill()
  readTween?.kill()
  if (app().reading) app().set({ reading: false })
  rig.resting = null
  app().set({ busy: true, skippable, menuUp: false, held: false, hoverId: null, ...(app().held && { toast: null }) })
  document.body.style.cursor = ''
  const tl = gsap.timeline({
    onComplete: () => {
      if (active === tl) active = null
    },
  })
  active = tl
  return tl
}

/** Break off the move that is playing. What it was waiting for no longer concerns it. */
function stop() {
  active?.kill()
  active = null
}

function poseTo(tl: gsap.core.Timeline, to: Pose, duration: number, ease: string, at?: gsap.Position) {
  tl.to(rig.pos, { x: to.pos.x, y: to.pos.y, z: to.pos.z, duration, ease }, at)
  tl.to(rig.target, { x: to.target.x, y: to.target.y, z: to.target.z, duration, ease }, '<')
  tl.to(rig, { fov: to.fov, sway: to.sway ?? 0, duration, ease }, '<')
}

/** Fly the camera position along a smooth curve through `pts` while the look-at point follows `targets`. */
function flyCurve(tl: gsap.core.Timeline, pts: Vector3[], targets: Vector3[], fovTo: number, duration: number, ease: string, at?: gsap.Position) {
  const pc = new CatmullRomCurve3(pts, false, 'centripetal')
  const tc = new CatmullRomCurve3(targets, false, 'centripetal')
  const p = { t: 0 }
  const fov0 = { v: 0, set: false }
  tl.to(
    p,
    {
      t: 1,
      duration,
      ease,
      onStart: () => {
        fov0.v = rig.fov
        fov0.set = true
      },
      onUpdate: () => {
        pc.getPoint(p.t, rig.pos)
        tc.getPoint(p.t, rig.target)
        if (fov0.set) rig.fov = fov0.v + (fovTo - fov0.v) * p.t
      },
    },
    at,
  )
}

const WAITING: Record<Part, string> = { system: 'Loading the projects', cockpit: 'Loading the cockpit', probe: 'Loading the project' }
/**
 * A move that leads to a part of the scene which is still on its way goes as far as `at`, and waits there for it.
 * It cannot be skipped past that place meanwhile. Most visitors never see this: the parts are ready in a few seconds.
 */
function waitFor(tl: gsap.core.Timeline, part: Part, at: number) {
  if (isHere(part)) return
  const { skippable } = app()
  app().set({ skippable: false })
  const ready = whenHere(part)
  const own = (act: () => void) => () => void (active === tl && act())
  ready.then(own(() => app().set({ skippable })), () => undefined)
  tl.add(() => {
    if (isHere(part)) return
    tl.pause()
    app().set({ held: true })
    const slow = window.setTimeout(own(() => app().showToast(WAITING[part], 60000)), 600)
    const go = () => {
      app().set({ held: false, toast: null })
      tl.play()
    }
    ready.then(own(go), own(() => director.giveWay('failed'))).finally(() => window.clearTimeout(slow))
  }, at)
}

/**
 * The end of a move that was worked out for a window of shape `from`. Where the window has been turned or resized
 * meanwhile the view now belongs somewhere else: it goes on there in one short move instead of jumping.
 */
function arrive(from: number, settle: () => void) {
  const last = currentPose()
  settle()
  const now = aspect()
  if (Math.abs(now - from) < 1e-3) return
  const { resting } = rig
  const tl = begin(true)
  const to = currentPose()
  setPose(last)
  poseTo(tl, to, 0.6, 'power2.inOut', 0)
  // (the display has taken its new place and size at once: it comes up there)
  if (app().mode === 'project') tl.fromTo(fx, { probe: 0 }, { probe: 1, duration: 0.5, ease: 'power2.out' }, 0.1)
  tl.add(() =>
    arrive(now, () => {
      rig.resting = resting
      if (resting) setPose(resting(aspect()))
      app().set({ busy: false, skippable: false })
    }),
  )
}

/** Reduced-motion transition: dip to black, switch state, come back. */
function cut(apply: () => void, ...needs: Part[]) {
  const tl = begin(false)
  needs.forEach((part, i) => waitFor(tl, part, i * 0.001))
  tl.to(fx, { blackout: 1, duration: 0.22, ease: 'power1.in' })
  tl.add(() => {
    apply()
    app().set({ busy: true })
    fx.blackout = 1
  })
  tl.to(fx, { blackout: 0, duration: 0.3, ease: 'power1.out' })
  tl.add(() => app().set({ busy: false }))
}

const reduced = () => app().reducedMotion
const launchTmp = new Vector3()
const landerGround = new Vector3()
const rocketPoint = (h: number) => ROCKET_POS.clone().addScaledVector(ROCKET_UP, h)

// ─────────────────────────────────────────────────────────── transitions ──
/** What the visitor chose while the approach was still playing. */
let chosen: (() => void) | null = null
let hurried = false
/** Bring the approach to its end quickly, along its own path, and then do what was chosen. */
function land(then?: () => void) {
  if (then) {
    chosen = then
    app().set({ menuUp: false })
  }
  if (!hurried) gsap.to(active, { timeScale: 6, duration: 0.5, ease: 'power1.in' })
  hurried = true
}

function buildIntro(short: boolean) {
  const a = aspect()
  const end = homeShot(a)
  const tl = begin(true)
  resetFx()
  chosen = null
  hurried = false
  app().set({ mode: 'intro' })
  // the view is calm enough to read over as soon as it has come out of the black: nobody has to sit the approach out
  tl.add(() => app().set({ menuUp: !chosen }), short ? 0.5 : 1.2)
  if (short) {
    const start: Pose = { pos: end.pos.clone().add(V(-0.6, 0.9, 3.4)), target: end.target.clone().add(V(0, 6, 0)), fov: end.fov + 5, sway: 0 }
    setPose(start)
    fx.blackout = 1
    tl.to(fx, { blackout: 0, duration: 0.7, ease: 'power1.out' }, 0)
    poseTo(tl, end, 1.5, 'power3.out', 0)
  } else {
    const start = introStartShot(a)
    setPose(start)
    fx.blackout = 1
    tl.to(fx, { blackout: 0, duration: 1.1, ease: 'power1.out' }, 0)
    flyCurve(
      tl,
      [start.pos, V(-150, 210, 640), V(-34, 44, 150), V(-5, 7.5, 34), end.pos],
      [start.target, V(0, -30, -420), V(2, 6, -160), V(2, 3.2, -70), end.target],
      end.fov,
      5.6,
      'power2.inOut',
      0,
    )
  }
  tl.add(() => {
    try {
      localStorage.setItem('ab-visited', '1')
    } catch {
      /* private mode */
    }
    setHome()
    chosen?.()
  })
  return tl
}

/** The height at which the lander's path turns over towards the star. */
const TURN_HEIGHT = 1500
/** The launch camera's speed is a share of how far it has come, counted from this far out. */
const LAUNCH_PACE = 30
const smooth = (v: number) => {
  const c = Math.min(1, Math.max(0, v))
  return c * c * (3 - 2 * c)
}

function buildLaunch(alt: boolean) {
  const a = aspect()
  const tl = begin(true)
  const home = currentPose()
  const end = orbitShot(a, outer(), ORBIT_AZ, 0, 1)
  rig.orbitAz = ORBIT_AZ
  rig.orbitEl = 0
  rig.orbitZoom = 1
  app().set({ mode: 'launch', projectId: null })
  // 1. settle on the rocket, engines catch
  let watch: Pose = { pos: home.pos.clone().add(V(0.9, 0.05, 2.4)), target: rocketPoint(4.5), fov: Math.min(home.fov + 6, 56), sway: 0 }
  // the secret: the astronaut's leg is tied to the ship. Stand further back and frame both of them for the moment the line goes taut.
  if (alt) watch = { pos: home.pos.clone().add(V(-1.6, 0.9, 9.5)), target: rocketPoint(4.5).lerp(ASTRO_POS, 0.42), fov: Math.min(home.fov + 12, 62), sway: 0 }
  poseTo(tl, watch, 1.0, 'power2.inOut', 0)
  tl.to(fx, { engine: 0.42, duration: 0.7, ease: 'power2.in' }, 0.25)
  const liftOff = 1.0
  // (with the system still loading the engines idle on the pad, and the dust waits for lift-off)
  tl.to(fx, { dust: 1, duration: 2.6, ease: 'power1.out' }, isHere('system') ? 0.5 : liftOff)
  waitFor(tl, 'system', liftOff - 0.001)
  // 2. From lift-off on, one clock moves the lander, the camera, where it looks and its lens. Each is worked out from
  // the time alone, so no stage hands over to a next one: nothing pauses, jumps or is written twice.
  /** How far the lander has flown, by the seconds since lift-off: it only ever gathers speed. */
  let flown = (s: number) => 14.25 * s ** 3 + 0.56 * s ** 5
  /** How long the camera stays on the ground after lift-off. */
  let wait = 0
  let climb = 5.85
  if (alt) {
    tl.add(() => {
      fx.gag = 0
    }, 0.05)
    tl.to(fx, { gag: 1, duration: 4.1, ease: 'none' }, 0.9)
    // the ship strains against the line, then goes, at the speed it had
    const strain = 3.1
    flown = (s) => {
      const u = s - strain
      return u < 0 ? 24 * (s / strain) ** 3 : 24 + (72 / strain) * u + 40 * u ** 3 + 2.2 * u ** 5
    }
    wait = strain
    climb = 4.3
  }
  tl.to(fx, { engine: 1, duration: alt ? 0.5 : 0.45, ease: 'power2.in' }, liftOff)
  // the camera's one path from the pad to the overview: up beside the lander, back over the planet, out to the system
  const apex = launchApexShot(a).pos
  const path = new CatmullRomCurve3([watch.pos, watch.pos.clone().add(V(-40, 120, 160)), apex, apex.clone().lerp(end.pos, 0.42).add(V(0, 2400, 0)), end.pos], false, 'centripetal')
  path.arcLengthDivisions = 1200
  const rate = Math.log(1 + path.getLength() / LAUNCH_PACE)
  const clock = { s: 0 }
  tl.to(
    clock,
    {
      s: wait + climb,
      duration: wait + climb,
      ease: 'none',
      onUpdate: () => {
        // the lander goes straight up, then over towards the star, its nose along its path
        const way = flown(clock.s)
        const up = TURN_HEIGHT * Math.tanh(way / TURN_HEIGHT)
        const upright = 1 - (up / TURN_HEIGHT) ** 2
        fx.lift = up
        fx.downrange = way - up
        fx.pitch = Math.atan2(1 - upright, upright)
        // the camera sets off slowly, goes faster the further out it is, and comes to rest gently
        const x = Math.min(1, Math.max(0, (clock.s - wait) / climb))
        const along = 1 - (1 - x * x) ** 3
        if (x > 0) {
          path.getPointAt(Math.expm1(rate * along) / Math.expm1(rate), rig.pos)
          rig.fov = watch.fov + (end.fov - watch.fov) * along
        }
        // it watches the lander (in the secret launch, the lander and the astronaut it drags), then lets go for the overview
        const free = alt ? smooth(x / 0.3) : 1
        launchTmp.copy(ROCKET_POS).addScaledVector(ROCKET_UP, up * (0.4375 + 0.5625 * free) + 4.5)
        launchTmp.add(landerOffset(fx.downrange, landerGround))
        launchTmp.lerp(ASTRO_POS, 0.42 * (1 - free))
        rig.target.copy(launchTmp).lerp(end.target, smooth((x - 0.45) / 0.55))
      },
    },
    liftOff,
  )
  tl.add(() => {
    fx.gag = -1
  }, liftOff + wait + 1.35)
  // 3. the system comes up while the camera is on its way out
  tl.to(fx, { system: 1, duration: 2.0, ease: 'power2.inOut' }, liftOff + wait + climb * 0.5)
  tl.add(() => arrive(a, setOrbit))
  return tl
}

/**
 * From one project straight to another: one clock for the camera, the probe and the system, which is there only
 * while the view is high above it. The two projects change places while every planet is in the picture.
 */
function buildCrossing(from: Vector3, id: string, there: Vector3, f: NonNullable<ReturnType<typeof projectFraming>>) {
  const a = aspect()
  const move = crossing(a, currentPose(), f.pose, from, there)
  const read = fx.read
  const tl = begin(true)
  const clock = { t: 0 }
  tl.to(clock, {
    t: 1,
    duration: move.seconds,
    ease: 'none',
    onUpdate: () => {
      const t = clock.t
      move.at(t, rig)
      fx.read = read * (1 - smooth(t / 0.3))
      fx.focusDim = 1 - smooth((t - 0.06) / 0.34) * (1 - smooth((t - 0.56) / 0.34))
      const arriving = t > 0.48
      if (arriving && app().projectId !== id) {
        app().set({ projectId: id })
        placeProbe(f)
      }
      fx.probe = arriving ? smooth((t - 0.68) / 0.32) : 1 - smooth(t / 0.22)
    },
  })
  tl.add(() => arrive(a, () => setProject(id)))
}

/** To a planet, from wherever the camera is over the system. */
function flyToProject(id: string) {
  const a = aspect()
  const f = projectFraming(id)
  if (!f) return
  const tl = begin(true)
  const arrival = isHere('probe') ? 0.5 : 1.15
  waitFor(tl, 'probe', arrival - 0.001)
  fx.orbitPaused = true
  app().set({ projectId: id })
  placeProbe(f)
  poseTo(tl, f.pose, 1.15, 'power3.inOut', 0)
  tl.to(fx, { blackout: 0, duration: 0.3 }, 0)
  tl.to(fx, { focusDim: 1, duration: 0.8, ease: 'power1.out' }, 0.1)
  tl.to(fx, { probe: 1, duration: 0.7, ease: 'power2.out' }, arrival)
  tl.add(() => arrive(a, () => setProject(id)))
}

/** Back to the system view, from a planet or from any point of the way to one. */
function flyToSystem() {
  const a = aspect()
  const tl = begin(true)
  app().set({ mode: 'orbit' })
  tl.to(fx, { probe: 0, duration: 0.35, ease: 'power2.in' }, 0)
  tl.to(fx, { blackout: 0, duration: 0.3 }, 0)
  tl.to(fx, { focusDim: 0, duration: 0.7, ease: 'power1.inOut' }, 0.1)
  poseTo(tl, orbitResting(a), 0.95, 'power3.inOut', 0.05)
  tl.add(() => arrive(a, setOrbit))
}

/**
 * The browser has gone to another address (Back, Forward, a typed one). The scene follows by the move a visitor
 * would have made, where it is one step away and at rest. In the middle of a cinematic, or further off, it dips
 * to black and comes up at the place the address names.
 */
function travel(to: string) {
  const { mode, busy, projectId } = app()
  const tab = tabIn(to)
  const id = projectIn(to)
  if (tab && mode === 'cockpit' && !busy) return app().set({ tab })
  if (!reduced()) {
    // between the system and a planet the move can turn round half way
    if (to === SYSTEM && (mode === 'project' || mode === 'orbit')) return flyToSystem()
    if (id && mode === 'orbit' && (!busy || projectId === id)) return flyToProject(id)
    if (!busy && mode === 'home' && tab) return director.openCockpit(tab)
    if (!busy && mode === 'home' && to === SYSTEM) return director.launch()
    if (!busy && mode === 'cockpit' && to === HOME) return director.exitCockpit()
    if (!busy && (mode === 'orbit' || mode === 'flight') && to === HOME) return director.returnHome()
  }
  cut(() => show(to), ...partsOf(to))
}

/** What a test view is called in the address bar. */
function viewAddress(view: NonNullable<typeof qa.view>, project?: string) {
  if (view === 'home' || view === 'intro') return HOME
  if (view === 'cockpit') return tabAddress(qa.tab ?? 'about')
  return view === 'project' && project ? projectAddress(project) : SYSTEM
}

/** The transition that is playing, if any (QA scripts scrub it frame by frame). */
export const activeTimeline = () => active

export const director = {
  /** Called once the scene has mounted. */
  boot() {
    const v = qa.view
    if (qa.t !== null) {
      fx.frozen = true
      fx.time = qa.t
    }
    if (qa.o !== null) fx.orbitTime = qa.o
    const start = startingPlace()
    if (v) standAt(viewAddress(v, qa.project && systemRefs.world.has(qa.project) ? qa.project : app().content?.projects[0]?.id))
    if (v === 'cockpit') return setCockpit(qa.tab ?? 'about')
    if (v === 'orbit') return setOrbit()
    if (v === 'return') {
      // system view, then the trip back to the surface on its own (for watching that transition in any browser)
      setOrbit()
      window.setTimeout(() => director.returnHome(), 3500)
      return
    }
    if (v === 'project') {
      setOrbit()
      const id = qa.project && systemRefs.world.has(qa.project) ? qa.project : app().content?.projects[0]?.id
      // planets register their positions on the first frame
      requestAnimationFrame(() => requestAnimationFrame(() => (id ? setProject(id) : undefined)))
      return
    }
    if (v === 'flight' || v === 'deathstar') {
      setOrbit()
      app().set({ flightUnlocked: true })
      requestAnimationFrame(() => requestAnimationFrame(() => director.enterFlight(v === 'deathstar')))
      return
    }
    if (v === 'home') return setHome()
    if (v === 'launch' || v === 'altlaunch') {
      setHome()
      const tl = buildLaunch(v === 'altlaunch')
      if (qa.t !== null) {
        tl.pause()
        tl.time(Math.min(qa.t, tl.duration() - 0.001), false)
      }
      return
    }
    // an address that names a place goes straight there: no approach is flown first
    if (!v && start !== HOME) {
      if (partsOf(start).every(isHere)) return show(start)
      // (the address changed while the home view was loading: the rest is still on its way)
      setHome()
      return cut(() => show(start), ...partsOf(start))
    }
    let visited = false
    try {
      visited = localStorage.getItem('ab-visited') === '1'
    } catch {
      /* private mode */
    }
    if (v === 'intro') {
      const tl = buildIntro(false)
      if (qa.t !== null) {
        tl.pause()
        tl.time(Math.min(qa.t, tl.duration() - 0.001), false)
      }
      return
    }
    if (reduced()) {
      setHome()
      fx.blackout = 1
      gsap.to(fx, { blackout: 0, duration: 0.6 })
      return
    }
    // arriving straight on the plain page: no opening shot plays behind it
    if (app().simple) return setHome()
    buildIntro(visited)
  },

  skip() {
    if (!active) return
    if (app().mode === 'intro') land()
    else if (app().skippable) active.progress(1, false)
  },

  openCockpit(tab: Tab) {
    const st = app()
    if (st.mode === 'intro') return land(() => director.openCockpit(tab))
    if (st.busy) return
    if (st.mode !== 'home' && st.mode !== 'cockpit') return
    goTo(tabAddress(tab))
    st.set({ tab })
    if (st.mode === 'cockpit') return
    if (reduced()) return cut(() => setCockpit(tab), 'cockpit')
    const a = aspect()
    const tl = begin(true)
    // with the cockpit still loading the door stays shut until the walk is over, and opens when there is something behind it
    const door = isHere('cockpit') ? 0.45 : 1.25
    waitFor(tl, 'cockpit', door - 0.001)
    poseTo(tl, hatchShot(a), 1.25, 'power2.inOut', 0)
    tl.to(fx, { hatch: 1, duration: 0.7, ease: 'power2.inOut' }, door)
    tl.to(fx, { hatchGlow: 1, duration: 0.6, ease: 'power1.out' }, door + 0.05)
    poseTo(tl, hatchInsideShot(a), 0.62, 'power2.in', door + 0.77)
    tl.to(fx, { blackout: 1, duration: 0.3, ease: 'power1.in' }, door + 1.05)
    tl.add(() => {
      // the doorway is black: swap exterior for interior
      fx.rocketVisible = 0
      fx.hatch = 0
      fx.hatchGlow = 0
      fx.cockpitPower = 0
      app().set({ mode: 'cockpit' })
      setPose(cockpitEntryShot(a))
    }, door + 1.39)
    tl.to(fx, { blackout: 0, duration: 0.45, ease: 'power1.out' }, door + 1.41)
    poseTo(tl, cockpitShot(a), 1.0, 'power2.out', door + 1.41)
    tl.to(fx, { cockpitPower: 1, duration: 0.75, ease: 'power2.out' }, door + 1.6)
    tl.add(() => arrive(a, () => setCockpit(tab)))
  },

  exitCockpit() {
    const st = app()
    if (st.busy || st.mode !== 'cockpit') return
    goTo(HOME)
    if (reduced()) return cut(setHome)
    const a = aspect()
    const tl = begin(true)
    tl.to(fx, { cockpitPower: 0.25, duration: 0.26, ease: 'power1.in' }, 0)
    tl.to(fx, { blackout: 1, duration: 0.22, ease: 'power1.in' }, 0.06)
    tl.add(() => {
      resetFx()
      fx.blackout = 1
      fx.hatch = 1
      fx.hatchGlow = 1
      app().set({ mode: 'home', busy: true })
      setPose(hatchShot(a))
    }, 0.3)
    tl.to(fx, { blackout: 0, duration: 0.3, ease: 'power1.out' }, 0.31)
    poseTo(tl, homeShot(a), 1.4, 'power2.inOut', 0.36)
    tl.to(fx, { hatch: 0, duration: 0.6, ease: 'power2.inOut' }, 0.8)
    tl.to(fx, { hatchGlow: 0, duration: 0.5 }, 0.95)
    tl.add(() => arrive(a, setHome))
  },

  launch(alt = false) {
    const st = app()
    if (st.mode === 'intro') return land(() => director.launch(alt))
    if (st.busy || st.mode !== 'home') return
    goTo(SYSTEM)
    if (reduced()) return cut(setOrbit, 'system')
    buildLaunch(alt)
  },

  /** To a project: from the system view, or straight from the project that is open. */
  focusProject(id: string) {
    const st = app()
    if (st.busy || (st.mode !== 'orbit' && st.mode !== 'project') || (st.mode === 'project' && st.projectId === id)) return
    const f = projectFraming(id)
    const there = systemRefs.world.get(id)
    if (!f || !there) return
    goTo(projectAddress(id))
    if (reduced()) return cut(() => setProject(id), 'probe')
    const open = st.mode === 'project' && systemRefs.world.get(st.projectId ?? '')
    if (open) return buildCrossing(open.pos.clone(), id, there.pos.clone(), f)
    flyToProject(id)
  },

  closeProject() {
    const st = app()
    if (st.busy || st.mode !== 'project') return
    goTo(SYSTEM)
    if (reduced()) return cut(setOrbit)
    flyToSystem()
  },

  returnHome() {
    const st = app()
    if (st.busy || (st.mode !== 'orbit' && st.mode !== 'flight')) return
    goTo(HOME)
    if (reduced()) return cut(setHome)
    const a = aspect()
    const end = homeShot(a)
    const apex = launchApexShot(a)
    const overview = orbitShot(a, outer(), ORBIT_AZ, 0, 1)
    const fromFlight = st.mode === 'flight'
    // where the visitor left the system view (they may have turned, tilted and zoomed it)
    const az0 = rig.orbitAz
    const el0 = rig.orbitEl
    const zoom0 = rig.orbitZoom
    const dAz = ((((ORBIT_AZ - az0 + 180) % 360) + 360) % 360) - 180
    const tl = begin(true)
    st.set({ mode: 'launch', altShipActive: st.altShipActive })
    let t0 = 0
    if (fromFlight) {
      poseTo(tl, overview, 1.0, 'power3.inOut', 0)
      t0 = 1.0
    }
    // 1. One continuous move: the view turns back to the composed overview along its own orbit (so it can
    //    never cut through the star or pass beneath the home planet) while it closes in on the point above
    //    and behind the landing site. A view that was turned further gets a little more time.
    const turn = fromFlight ? 0 : Math.min(0.9, Math.abs(dAz) / 200 + Math.abs(el0) / 80 + Math.abs(zoom0 - 1) * 0.5)
    const T1 = 1.35 + turn
    const smooth = (x: number) => {
      const u = Math.min(1, Math.max(0, x))
      return u * u * (3 - 2 * u)
    }
    const leg = { k: 0 }
    tl.to(
      leg,
      {
        k: 1,
        duration: T1,
        ease: 'power2.inOut',
        onUpdate: () => {
          const u = fromFlight ? 1 : smooth(leg.k / 0.65)
          const o = orbitShot(a, outer(), az0 + dAz * u, el0 * (1 - u), zoom0 + (1 - zoom0) * u)
          const w = smooth((leg.k - 0.22) / 0.78)
          rig.pos.copy(o.pos).lerp(apex.pos, w)
          rig.pos.y += 900 * Math.sin(Math.PI * w)
          rig.target.copy(o.target).lerp(apex.target, w)
          rig.fov = o.fov + (apex.fov - o.fov) * w
          rig.sway = 0
        },
      },
      t0,
    )
    tl.to(fx, { system: 0, duration: 1.2, ease: 'power2.inOut' }, t0 + T1 - 1.2)
    tl.add(() => {
      fx.rocketVisible = 1
      fx.lift = 0
    }, t0 + T1 - 0.35)
    // 2. down to the surface, the star ahead the whole way
    flyCurve(tl, [apex.pos, V(-150, 210, 640), V(-34, 44, 150), V(-5, 7.5, 34), end.pos], [apex.target, V(0, -30, -420), V(2, 6, -160), V(2, 3.2, -70), end.target], end.fov, 1.5, 'power2.out', t0 + T1 - 0.05)
    tl.add(() => arrive(a, setHome))
  },

  enterFlight(nearStation = false) {
    const st = app()
    if (st.busy || st.mode !== 'orbit') return
    st.set({ mode: 'flight', hoverId: null, busy: false })
    rig.resting = null
    flightRequest.pending = nearStation ? 'station' : 'start'
  },

  exitFlight() {
    const st = app()
    if (st.mode !== 'flight') return
    if (reduced()) return cut(setOrbit)
    const a = aspect()
    const tl = begin(false)
    st.set({ mode: 'orbit', busy: true })
    poseTo(tl, orbitResting(a), 1.0, 'power3.inOut', 0)
    tl.add(() => arrive(a, setOrbit))
  },

  toggleGrid() {
    app().set({ gridOn: !app().gridOn })
  },

  /**
   * Push the camera in on the display being read (cockpit computer or project display), or pull back out.
   * Not a cinematic: input stays live and the display follows the camera every frame.
   */
  setReading(on: boolean) {
    const st = app()
    if (st.busy || (st.mode !== 'cockpit' && st.mode !== 'project') || st.reading === on) return
    st.set({ reading: on })
    readTween?.kill()
    const apply = () => {
      if (rig.resting) setPose(rig.resting(aspect()))
    }
    if (reduced()) {
      fx.read = on ? 1 : 0
      return apply()
    }
    readTween = gsap.to(fx, { read: on ? 1 : 0, duration: 0.7, ease: 'power3.inOut', onUpdate: apply })
  },

  /** The browser has gone to another address: shows that place, and the resume's pages if the entry had them open. */
  follow(to: string, resumeOpen: boolean) {
    const st = app()
    // with no 3D scene to go back to, the plain page is the site
    const simple = to === SIMPLE || st.no3d
    if (st.simple !== simple || st.resumeOpen !== resumeOpen) st.set({ simple, resumeOpen, ...(simple ? {} : { sceneNote: null }) })
    if (simple || to === here.scene) return
    here.scene = to
    // (a scene that is still loading starts from `here` when it is ready)
    if (st.mode !== 'boot') travel(to)
  },

  /** The plain one-page version of the site, laid over the scene. */
  setSimple(on: boolean) {
    const st = app()
    if (!on && st.no3d) return
    // the resume's pages are put away with the page they were opened from
    if (st.simple !== on) st.set({ simple: on, resumeOpen: false, ...(on ? {} : { sceneNote: null }) })
    // nobody watches the approach any more: it is over when they come back, and what was chosen over it is dropped
    if (on && st.mode === 'intro') {
      chosen = null
      active?.progress(1, false)
    }
    goTo(on ? SIMPLE : here.scene)
  },

  /**
   * The 3D scene failed to start. The visitor gets the plain page instead of an empty one, and it stays. The
   * address is left alone: someone they send it to may well have a browser that can draw the scene.
   */
  without3d() {
    stop()
    app().set({ no3d: true, simple: true, sceneNote: 'failed' })
    retitle()
  },

  /**
   * What the visitor is waiting for is not arriving. They get the plain page, which says so and has the way back
   * once the scene is ready (SceneNote in Chrome).
   */
  giveWay(note: 'slow' | 'failed') {
    const { mode } = app()
    stop()
    if (mode === 'orbit') {
      setOrbit()
      // (out of a project that is a step back; anywhere else, such as the cockpit's address, it is no step at all)
      if (projectIn(here.address)) goTo(SYSTEM)
      else standAt(SYSTEM)
    } else if (mode !== 'boot') {
      setHome()
      goTo(HOME)
    }
    app().set({ held: false, toast: null })
    director.setSimple(true)
    app().set({ sceneNote: note })
  },

  /** The resume's pages, shown over whatever is open (the plain page or the cockpit). */
  setResume(open: boolean) {
    if (app().resumeOpen === open) return
    app().set({ resumeOpen: open })
    if (open) openLayer('resume')
    else closeLayer()
  },

  /** Step back one level (Escape / back buttons). */
  back() {
    const st = app()
    if (st.resumeOpen) return director.setResume(false)
    if (st.simple) return director.setSimple(false)
    if (st.busy) return director.skip()
    if (st.reading) return director.setReading(false)
    if (st.mode === 'project') director.closeProject()
    else if (st.mode === 'cockpit') director.exitCockpit()
    else if (st.mode === 'flight') director.exitFlight()
  },
}

/** Flight mode asks its set to (re)spawn the ship. */
export const flightRequest = { pending: null as null | 'start' | 'station' }
