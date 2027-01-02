import { create } from 'zustand'
import type { Portfolio } from '../content/schema'

export type Mode = 'boot' | 'intro' | 'home' | 'cockpit' | 'launch' | 'orbit' | 'project' | 'flight'
export type Tab = 'about' | 'skills' | 'resume' | 'contact'
export const TABS: Tab[] = ['about', 'skills', 'resume', 'contact']

interface AppState {
  mode: Mode
  /** A cinematic owns the camera; ordinary input is ignored. */
  busy: boolean
  /** The running cinematic can be skipped. */
  skippable: boolean
  /** The menu is up over the last of the approach: a visitor can already choose. */
  menuUp: boolean
  /** A move has come to a place that is still loading, and waits there. */
  held: boolean
  tab: Tab
  projectId: string | null
  hoverId: string | null
  /** The camera has pushed in on the display the visitor is reading (cockpit computer or project display). */
  reading: boolean
  /** The plain one-page version of the site is laid over the scene. */
  simple: boolean
  /** The resume's pages are shown over whatever is open. */
  resumeOpen: boolean
  /** The 3D scene cannot run here (no WebGL 2, or it failed to start): the plain page is the whole site and stays open. */
  no3d: boolean
  /** The plain page was opened because the 3D view is slow to arrive, or did not. */
  sceneNote: 'slow' | 'failed' | null
  content: Portfolio | null
  draftPreview: boolean
  sceneReady: boolean
  gridOn: boolean
  reducedMotion: boolean
  flightUnlocked: boolean
  stationFound: boolean
  altShipUnlocked: boolean
  altShipActive: boolean
  toast: string | null
  set: (patch: Partial<AppState>) => void
  showToast: (text: string, ms?: number) => void
}

let toastTimer: ReturnType<typeof setTimeout> | undefined

/**
 * Whether this browser can draw the 3D scene at all. It needs WebGL 2, which an old machine, a locked-down
 * work computer or a browser with hardware acceleration switched off may not have. Asked once, before
 * anything is loaded; the test context is given back straight away.
 */
function canDraw3d() {
  if (typeof document === 'undefined') return true
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch {
    return false
  }
}
const NO_3D = !canDraw3d()

export const useApp = create<AppState>((set) => ({
  mode: 'boot',
  busy: true,
  skippable: false,
  menuUp: false,
  held: false,
  tab: 'about',
  projectId: null,
  hoverId: null,
  reading: false,
  simple: NO_3D || (typeof window !== 'undefined' && /^#simple\/*$/i.test(window.location.hash)),
  no3d: NO_3D,
  resumeOpen: false,
  sceneNote: null,
  content: null,
  draftPreview: false,
  sceneReady: false,
  gridOn: false,
  reducedMotion: typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  flightUnlocked: false,
  stationFound: false,
  altShipUnlocked: false,
  altShipActive: false,
  toast: null,
  set: (patch) => set(patch),
  showToast: (text, ms = 3800) => {
    clearTimeout(toastTimer)
    set({ toast: text })
    toastTimer = setTimeout(() => set({ toast: null }), ms)
  },
}))

export const app = () => useApp.getState()
