import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useApp } from '../state/store'
import { director } from '../state/director'
import { Console } from './Console'
import { ProjectPanel } from './ProjectPanel'
import { OrbitHud } from './OrbitHud'
import { SimpleView } from './simple/SimpleView'
import { ResumePreview } from './ResumePreview'
import { PrintPage } from './PrintPage'
import { qa } from '../qa/params'

/** What the way to the plain page is called wherever the 3D site offers it. */
const PLAIN_LABEL = 'One-page portfolio'

/** Designed load state: never a half-built scene. */
function Loader() {
  const ready = useApp((s) => s.sceneReady)
  const mode = useApp((s) => s.mode)
  const error = useApp((s) => s.contentError)
  const covered = useApp((s) => s.simple)
  const initials = useApp((s) => s.content?.profile.initials) || 'AB'
  const no3d = useApp((s) => s.no3d)
  const progress = useApp((s) => s.loadProgress)
  const [gone, setGone] = useState(false)
  const done = ready && mode !== 'boot'
  useEffect(() => {
    if (!done) return
    const id = window.setTimeout(() => setGone(true), 900)
    return () => window.clearTimeout(id)
  }, [done])
  if (gone) return null
  return (
    <div className={`loader${done ? ' is-done' : ''}${covered ? ' is-covered' : ''}`} role="status" aria-live="polite" aria-hidden={covered}>
      <div className="loader__mark" aria-hidden="true">
        <span className="loader__orbit" />
        <span className="loader__star" />
      </div>
      {error ? (
        <p className="loader__text loader__text--error">{error}. Check that data/portfolio.json is published.</p>
      ) : (
        <>
          <p className="loader__text">{initials} · preparing the system</p>
          <div className="loader__bar" aria-hidden="true">
            <i style={{ transform: `scaleX(${Math.max(0.04, (ready ? 100 : progress) / 100)})` }} />
          </div>
          {!no3d && (
            <button type="button" className="loader__plain" onClick={() => director.setSimple(true)} tabIndex={done || covered ? -1 : 0}>
              {PLAIN_LABEL}
            </button>
          )}
        </>
      )}
    </div>
  )
}

function Identity() {
  const profile = useApp((s) => s.content?.profile)
  const mode = useApp((s) => s.mode)
  const busy = useApp((s) => s.busy)
  if (!profile) return null
  const show = (mode === 'home' && !busy) || mode === 'intro'
  return (
    <header className={`identity${show ? ' is-on' : ''}${mode === 'intro' ? ' is-intro' : ''}`}>
      <h1 className="identity__name">{profile.name}</h1>
      <p className="identity__role">{profile.role}</p>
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
  const show = mode === 'home' && !busy && !simple
  const cockpit = useRef<HTMLButtonElement>(null)
  const returning = useRef(false)
  useEffect(() => {
    if (mode === 'cockpit') returning.current = true
    if (show && returning.current) {
      returning.current = false
      cockpit.current?.focus({ preventScroll: true })
    }
  }, [mode, show])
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
              <button ref={m.key === 'cockpit' ? cockpit : undefined} type="button" className={`menu__item${m.key === 'launch' ? ' menu__item--primary' : ''}`} data-key={m.key} onClick={go(m.key)} tabIndex={show ? 0 : -1}>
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

function Skip() {
  const skippable = useApp((s) => s.skippable)
  const busy = useApp((s) => s.busy)
  const mode = useApp((s) => s.mode)
  const simple = useApp((s) => s.simple)
  const show = busy && skippable && !simple && (mode === 'intro' || mode === 'launch')
  useEffect(() => {
    if (!show) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        director.skip()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [show])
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
      <ResumePreview />
    </div>
  )
}
