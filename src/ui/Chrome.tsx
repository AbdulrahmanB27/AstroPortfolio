import { useEffect, useState, type MouseEvent } from 'react'
import { useApp } from '../state/store'
import { useArriving } from './useArriving'
import { director } from '../state/director'
import { Console } from './Console'
import { ProjectPanel } from './ProjectPanel'
import { OrbitHud } from './OrbitHud'
import { SimpleView } from './simple/SimpleView'
import { ResumePreview } from './ResumePreview'
import { PrintPage } from './PrintPage'
import { PlaceFocus } from './PlaceFocus'
import { qa } from '../qa/params'
import { firstScreen } from './firstScreen'
import { useParts } from '../world/parts'

/** What the way to the plain page is called wherever the 3D site offers it. */
const PLAIN_LABEL = 'One-page portfolio'

/** Designed load state: never a half-built scene. index.html carries the same lines for before this has loaded (tools/page). */
function Loader() {
  const ready = useApp((s) => s.sceneReady)
  const mode = useApp((s) => s.mode)
  const covered = useApp((s) => s.simple)
  const no3d = useApp((s) => s.no3d)
  const [gone, setGone] = useState(no3d)
  const done = ready && mode !== 'boot'
  useEffect(() => {
    if (!done) return
    const id = window.setTimeout(() => setGone(true), 900)
    return () => window.clearTimeout(id)
  }, [done])
  if (gone) return null
  const open = (e: MouseEvent) => {
    e.preventDefault()
    director.setSimple(true)
  }
  return (
    <div className={`loader${done ? ' is-done' : ''}${covered ? ' is-covered' : ''}`} role="status" aria-hidden={covered || done}>
      <div className="loader__mark" aria-hidden="true">
        <span className="loader__orbit" style={{ animationDelay: `${-firstScreen.turned}ms` }} />
        <span className="loader__star" />
      </div>
      <p className="loader__text">Loading the 3D portfolio</p>
      <div className="loader__bar" aria-hidden="true">
        <i />
      </div>
      <a className="loader__plain" href="#simple" onClick={open} tabIndex={done || covered ? -1 : 0}>
        {PLAIN_LABEL}
      </a>
    </div>
  )
}

/** Who this is and what they want. It is on the page before this code is, and stays where it is. */
function Identity() {
  const profile = useApp((s) => s.content?.profile) ?? firstScreen
  const mode = useApp((s) => s.mode)
  const busy = useApp((s) => s.busy)
  const arriving = useArriving()
  const show = mode === 'boot' || mode === 'intro' || (mode === 'home' && (!busy || arriving))
  return (
    <header className={`identity${show ? ' is-on' : ''}`}>
      <h1 className="identity__name">{profile.name}</h1>
      <p className="identity__role">{profile.role}</p>
      {profile.tagline && <p className="identity__goal">{profile.tagline}</p>}
    </header>
  )
}

/** Both destinations explain what is inside before the visitor chooses one. */
const MENU: { key: 'launch' | 'cockpit'; label: string; hint: string }[] = [
  { key: 'launch', label: 'Launch', hint: 'Explore the projects' },
  { key: 'cockpit', label: 'Enter the cockpit', hint: 'About · Skills · Resume · Contact' },
]

function HomeMenu() {
  const mode = useApp((s) => s.mode)
  const busy = useApp((s) => s.busy)
  const simple = useApp((s) => s.simple)
  const early = useApp((s) => s.menuUp)
  const show = ((mode === 'home' && !busy) || early) && !simple
  const go = (key: (typeof MENU)[number]['key']) => (e: MouseEvent) => {
    if (key === 'launch') director.launch(e.altKey || e.shiftKey)
    else director.openCockpit(useApp.getState().tab)
  }
  return (
    <>
      <nav className={`menu${show ? ' is-on' : ''}`} aria-label="Destinations" aria-hidden={!show}>
        <ul>
          {MENU.map((m, i) => (
            <li key={m.key} style={{ ['--i' as string]: i }}>
              <button type="button" className={`menu__item${m.key === 'launch' ? ' menu__item--primary' : ''}`} data-key={m.key} onClick={go(m.key)} tabIndex={show ? 0 : -1}>
                <span className="menu__tick" aria-hidden="true" />
                <span className="menu__label">{m.label}</span>
                <span className="menu__hint">{m.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {/* the plain page is a different view of the same content, not a place in the scene: a small switch, out of the way */}
      <button type="button" className={`simplelink${show ? ' is-on' : ''}`} data-key="simple" title="The whole portfolio on one page, without the 3D scene" onClick={() => director.setSimple(true)} tabIndex={show ? 0 : -1} aria-hidden={!show}>
        {PLAIN_LABEL}
      </button>
    </>
  )
}

/**
 * The launch has a button to skip it. The approach needs none: the menu is up over most of it. A key, or a press on
 * the open sky, still brings it to its end.
 */
function Skip() {
  const skippable = useApp((s) => s.skippable)
  const busy = useApp((s) => s.busy)
  const mode = useApp((s) => s.mode)
  const simple = useApp((s) => s.simple)
  const playing = busy && skippable && !simple
  const show = playing && mode === 'launch'
  const approach = playing && mode === 'intro'
  useEffect(() => {
    if (!show && !approach) return
    const onKey = (e: KeyboardEvent) => {
      // (a key still held down from the press that began this is no wish to skip it)
      if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat) return
      // over the approach these keys may be pressing what is in the menu
      if (approach && e.target instanceof Element && e.target.closest('a, button')) return
      e.preventDefault()
      director.skip()
    }
    const onPress = (e: PointerEvent) => void (approach && e.target instanceof HTMLCanvasElement && director.skip())
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPress)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPress)
    }
  }, [show, approach])
  return (
    <button type="button" className={`skip${show ? ' is-on' : ''}`} onClick={() => director.skip()} tabIndex={show ? 0 : -1} aria-hidden={!show}>
      Skip
    </button>
  )
}

function Toast() {
  const toast = useApp((s) => s.toast)
  return (
    <div className={`toast${toast ? ' is-on' : ''}`} role="status" aria-live="polite">
      {toast}
    </div>
  )
}

/**
 * The scene did not come in time, or not at all, and the plain page is open in its place: one line that says so, with
 * the way back as soon as there is one.
 */
function SceneNote() {
  const note = useApp((s) => s.sceneNote)
  const simple = useApp((s) => s.simple)
  const sceneReady = useApp((s) => s.sceneReady)
  const settled = useParts((s) => Object.values(s).every((part) => part === 'here' || part === 'failed'))
  if (!note || !simple) return null
  const again = () => {
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    window.location.reload()
  }
  const say = (line: string, label?: string, act?: () => void) => (
    <p className="scenenote" role="status">
      {line}
      {label && (
        <button type="button" onClick={act}>
          {label}
        </button>
      )}
    </p>
  )
  if (note === 'failed') return say('The 3D view could not load. This page has everything in it.', 'Try again', again)
  if (sceneReady && settled) return say('The 3D view is ready.', 'Open it', () => director.setSimple(false))
  return say('The 3D view is still loading. This page has everything in it.')
}

function DraftBadge() {
  const draft = useApp((s) => s.draftPreview)
  if (!draft) return null
  return <div className="draft-badge">Previewing a local draft — not the published content</div>
}

export function Chrome() {
  if (qa.bare) return <div id="veil" className="veil" />
  return (
    <div className="chrome">
      <div id="veil" className="veil" />
      <Identity />
      <HomeMenu />
      <Console />
      <OrbitHud />
      <ProjectPanel />
      <Skip />
      <Toast />
      <DraftBadge />
      <PrintPage />
      <Loader />
      <SimpleView />
      <SceneNote />
      <ResumePreview />
      <PlaceFocus />
    </div>
  )
}
