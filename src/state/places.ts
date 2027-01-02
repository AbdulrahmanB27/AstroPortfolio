import { app, TABS, type Tab } from './store'
import { qa } from '../qa/params'

/**
 * Every place has an address, and the browser's Back and Forward move between places.
 *
 *   (bare)            the surface
 *   #projects         the star system          #projects/<id>   one project
 *   #about #skills #resume #contact            the cockpit, on that tab
 *   #simple           the one-page view, which covers the scene without moving it
 *
 * The site adds one history entry for each step inwards and steps back over it on the way out, so leaving by
 * Esc, by a button or by Back comes to the same thing. An entry notes the address it was opened from (`from`):
 * only then is the page under it known to be that place. Without it (a visitor who arrived on the address
 * itself) the entry is rewritten instead.
 */
export const HOME = ''
export const SYSTEM = '#projects'
export const SIMPLE = '#simple'
export const projectAddress = (id: string) => `${SYSTEM}/${id}`
export const tabAddress = (tab: Tab) => `#${tab}`

export const projectIn = (address: string) => (address.startsWith(`${SYSTEM}/`) ? address.slice(SYSTEM.length + 1) : null)
export const tabIn = (address: string) => TABS.find((tab) => tabAddress(tab) === address) ?? null

/** Something shown over a place, which Back puts away: it has an entry of its own but no address. */
export type Layer = 'resume' | 'picture'
interface Entry {
  from?: string
  layer?: Layer
}
const entry = (): Entry => window.history.state ?? {}
export const openedLayer = () => entry().layer ?? null

/** The address as the site writes it. A project that does not exist leads to the star system, anything else unknown to the surface. */
function known(address: string) {
  const plain = address.toLowerCase().replace(/\/+$/, '')
  if (plain === SIMPLE || plain === SYSTEM || tabIn(plain)) return plain
  const id = projectIn(plain)
  if (id === null) return HOME
  const projects = app().content?.projects
  return !projects || projects.some((p) => p.id === id) ? plain : SYSTEM
}

export const here = {
  /** What the address bar says, or will say once a step back has landed. */
  address: HOME,
  /** Where the scene is, or is on its way to. Under the one-page view it stays what it was. */
  scene: HOME,
}

function read() {
  here.address = known(window.location.hash)
  if (here.address !== window.location.hash) change('replaceState', here.address, entry())
}

function change(how: 'pushState' | 'replaceState', address: string, state: Entry) {
  try {
    window.history[how](state, '', address || window.location.pathname + window.location.search)
  } catch {
    /* Safari refuses more than 100 changes in half a minute: the address falls behind, the site does not stop */
  }
}

// A step back takes the browser a moment. What is to be written meanwhile waits until it has landed.
let stepping = false
const waiting: (() => void)[] = []
function step(by: number) {
  stepping = true
  window.history.go(by)
}
function write(job: () => void) {
  if (stepping) waiting.push(job)
  else job()
}

const isAbove = (to: string, from: string) => from === SIMPLE || (from !== HOME && to === HOME) || from.startsWith(`${to}/`)
const isBeside = (to: string, from: string) => (tabIn(to) && tabIn(from)) || (projectIn(to) && projectIn(from))

/** The visitor has set off for a place by a control of the site: the address goes with them. */
export function goTo(to: string) {
  const from = here.address
  if (to !== SIMPLE) here.scene = to
  if (to === from) return
  here.address = to
  write(() => {
    const now = entry()
    if (isAbove(to, from)) {
      if (now.from === to) step(now.layer ? -2 : -1)
      else change('replaceState', to, { from: now.from })
    } else if (isBeside(to, from)) change('replaceState', to, now)
    else change('pushState', to, { from })
  })
  retitle()
}

/** The view was put at a place without a step being taken (the start of a visit). */
export function standAt(to: string) {
  here.scene = to
  if (here.address === SIMPLE || here.address === to) return
  here.address = to
  change('replaceState', to, entry())
  retitle()
}

export function openLayer(layer: Layer) {
  write(() => {
    if (!entry().layer) change('pushState', here.address, { ...entry(), layer })
  })
}
export function closeLayer() {
  write(() => {
    if (entry().layer) step(-1)
  })
}

/** Names the place in the window's title and in the browser's list of pages. Without 3D the one page is the whole site. */
export function retitle() {
  const content = app().content
  if (!content || qa.debug.has('title')) return
  const address = app().no3d ? HOME : here.address
  const tab = tabIn(address)
  const project = content.projects.find((p) => p.id === projectIn(address))
  const name = address === SIMPLE ? 'One-page portfolio' : tab ? tab[0].toUpperCase() + tab.slice(1) : (project?.title ?? (address === SYSTEM ? 'Projects' : ''))
  document.title = name ? `${name} — ${content.profile.name}` : content.site.title || document.title
}

/** The place the visit starts from, once the content says which projects there are. */
export function startingPlace() {
  read()
  here.scene = here.address === SIMPLE ? known(entry().from ?? HOME) : here.address
  retitle()
  return here.scene
}

/** Calls `follow` with the place to show whenever the browser moves to another entry, and once at the start. */
export function watchAddress(follow: (address: string, layer: Layer | null) => void) {
  const arrive = () => {
    // a picture is not opened again by Forward or by a reload: its entry is stepped over
    if (entry().layer === 'picture') return step(-1)
    read()
    retitle()
    follow(here.address, openedLayer())
  }
  const onPop = () => {
    stepping = false
    const from = here.address
    // an entry without a note was made by the browser: an address typed in, or a link
    if (!window.history.state) change('replaceState', window.location.hash, { from })
    if (!waiting.length) return arrive()
    while (waiting.length && !stepping) waiting.shift()!()
  }
  if (!window.history.state) change('replaceState', window.location.hash, {})
  startingPlace()
  arrive()
  window.addEventListener('popstate', onPop)
  return () => window.removeEventListener('popstate', onPop)
}
