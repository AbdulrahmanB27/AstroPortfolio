import { useLayoutEffect, useRef, type RefObject } from 'react'

/** What the page is read by: its sections, and in them the projects and the jobs, whatever form they have. */
const PLACES = '.sect, .plist > [data-place], .pchart [data-place], .xp > [data-place], .stop'
/** the line being read, as a share of the window's height */
const LINE = 0.4
/** how often the place is looked up while the page scrolls, in ms: every frame would cost a share of each */
const NOTED_EVERY = 120

type Place = { name: string; share: number } | null

/**
 * The place is also kept for a page that is loaded again (a reload, a phone that had put the tab away, Back from
 * another site). It is forgotten when the view is left, so opening it anew always begins at its head.
 */
const KEPT = 'one-page-place'
const keep = (place: Place) => {
  try {
    if (place) sessionStorage.setItem(KEPT, JSON.stringify(place))
    else sessionStorage.removeItem(KEPT)
  } catch {
    // no storage: the page then begins at its head
  }
}
let before: Place = null
try {
  const [load] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  if (load?.type !== 'navigate') before = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null')
} catch {
  // as above
}

const nameOf = (el: HTMLElement) => el.dataset.place ?? el.id
const places = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(PLACES)]

/**
 * Keeps what is being read in the window when the window changes: a phone turned on its side, a tablet turned
 * from the list of projects to their chart, a window drawn wider. Everything above is then set anew, so the same
 * scroll position would be another part of the page. The page remembers which of its places is at the line being
 * read, and how far through it, and goes back there.
 *
 * In a scene that holds still the projects and the jobs stand on one another, so each has a mark down the
 * scene's track instead (Stops), as long as the scroll it is up for.
 *
 * @param form which form the page is in: with another one the projects and the jobs are other elements
 */
export function useKeptPlace(page: RefObject<HTMLElement | null>, on: boolean, form: string) {
  const goBack = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    const root = page.current
    if (!root || !on) return
    const line = () => root.getBoundingClientRect().top + root.clientHeight * LINE
    const sizeNow = () => [root.clientWidth, root.clientHeight]
    let size = sizeNow()
    let place: Place = null

    let due = 0
    const note = () => {
      due = 0
      // a window that has just changed moves the page by itself: that is not the reader's doing
      if (sizeNow().join() !== size.join()) return
      const y = line()
      const here = places(root).filter((el) => el.getBoundingClientRect().top <= y).pop()
      const box = here?.getBoundingClientRect()
      place = here && box ? { name: nameOf(here), share: Math.min(1, (y - box.top) / box.height) } : null
      keep(place)
    }
    goBack.current = () => {
      const here = place && places(root).find((el) => nameOf(el) === place!.name)
      if (!here || !place) return
      const box = here.getBoundingClientRect()
      root.scrollTo({ top: root.scrollTop + box.top + box.height * place.share - line(), behavior: 'instant' })
    }
    const resized = () => {
      const was = size
      size = sizeNow()
      // what is set by the window's width alone stands still when only its height changes; the held scenes do not
      if (size[0] !== was[0] || root.querySelector('.stop')) goBack.current?.()
    }
    const scrolled = () => {
      due ||= window.setTimeout(note, NOTED_EVERY)
    }
    note()
    // where the reader was before the page was loaded again, once it is laid out in its own faces
    let gone = false
    if (before)
      void document.fonts.ready.then(() =>
        requestAnimationFrame(() => {
          if (gone || !before) return
          place = before
          before = null
          goBack.current?.()
        }),
      )
    root.addEventListener('scroll', scrolled, { passive: true })
    window.addEventListener('resize', resized)
    return () => {
      gone = true
      keep(null)
      goBack.current = null
      window.clearTimeout(due)
      root.removeEventListener('scroll', scrolled)
      window.removeEventListener('resize', resized)
    }
  }, [page, on])

  useLayoutEffect(() => goBack.current?.(), [form])
}
