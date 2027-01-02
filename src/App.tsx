import { Component, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Chrome } from './ui/Chrome'
import { useApp, app } from './state/store'
import { loadPortfolio } from './content/load'
import { activeTimeline, director } from './state/director'
import { retitle, watchAddress } from './state/places'
import { useKeys } from './state/useKeys'
import { watchLoading } from './state/watch'
import { qa } from './qa/params'
import { fx, rig } from './world/rig'
import { layoutSystem, systemRefs } from './world/orbits'
import { useParts } from './world/parts'
import { screenDiscs } from './ui/labels'
import { NOT_LOADED, page } from './ui/firstScreen'

// The 3D scene (its libraries, models and textures) is a download of its own. It starts at once for a visitor
// who arrives on the scene, and not before 3D is asked for by one who arrives on the plain page.
// (If one of its files is gone, the page may already be loading again for a newer one: then nothing more happens here.)
const loadWorld = () => import('./world/World').then((m) => m ?? new Promise<never>(() => {}))
const World = lazy(() => loadWorld().then((m) => ({ default: m.World })))
if (!app().simple) void loadWorld().catch(() => undefined)

// Test handle for automated QA (dev server and ?view= test states only; never a privileged API).
if (import.meta.env.DEV || import.meta.env.VITE_QA === '1' || qa.view !== null) {
  ;(window as unknown as Record<string, unknown>).__portfolio = { app: useApp, director, fx, rig, systemRefs, screenDiscs, parts: useParts, timeline: activeTimeline }
}

/**
 * If the 3D scene throws while starting (the browser offers WebGL 2 but will not give a context, a model or the
 * scene's own code fails to load), the visitor gets the plain page instead of an empty one.
 */
class SceneGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    if (!page?.reloading) director.without3d()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export function App() {
  const content = useApp((s) => s.content)
  const sceneReady = useApp((s) => s.sceneReady)
  const simple = useApp((s) => s.simple)
  // a visitor who arrives on the plain page does not load the 3D scene until they ask for it
  const [sceneWanted, setSceneWanted] = useState(() => !app().simple)
  const booted = useRef(false)
  useKeys()

  useLayoutEffect(() => {
    if (simple) return
    setSceneWanted(true)
    // the first screen was kept back from a visitor who arrived on the plain page
    document.documentElement.classList.remove('is-plain')
  }, [simple])

  useEffect(watchLoading, [])

  useEffect(() => {
    let alive = true
    loadPortfolio()
      .then(({ data, draft }) => {
        if (!alive) return
        systemRefs.layout = layoutSystem(data.projects)
        app().set({ content: data, draftPreview: draft, gridOn: data.site.settings.grid.enabled })
        retitle()
      })
      .catch(() => alive && page?.words(NOT_LOADED))
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMq = () => app().set({ reducedMotion: mq.matches })
    mq.addEventListener('change', onMq)
    const unwatch = watchAddress((address, layer) => director.follow(address, layer === 'resume'))
    return () => {
      alive = false
      mq.removeEventListener('change', onMq)
      unwatch()
    }
  }, [])

  useEffect(() => {
    if (!content || !sceneReady || booted.current) return
    booted.current = true
    // let the first frames (shader compile, shadow map) land before the opening starts
    const id = window.setTimeout(() => director.boot(), qa.view ? 0 : 250)
    return () => window.clearTimeout(id)
  }, [content, sceneReady])

  return (
    <>
      {content && sceneWanted && (
        <SceneGuard>
          <Suspense fallback={null}>
            <World />
          </Suspense>
        </SceneGuard>
      )}
      <Chrome />
    </>
  )
}
