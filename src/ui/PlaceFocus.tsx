import { useEffect, useRef } from 'react'
import { useApp } from '../state/store'

/** Where the visitor stands: a place, one project by its id, or null on the way between two. */
type Stand = string | null

/** The keys a visitor moves about with. Escape is not one of them: somebody using a mouse presses it too. */
const MOVING = /^(Tab|Enter| |Arrow\w+)$/

const one = (selector: string) => document.querySelector<HTMLElement>(selector)
/** (the list of projects is only there on a narrow screen) */
const shown = (selector: string) => (one(selector)?.getClientRects().length ? one(selector) : null)

/**
 * The keyboard goes where the visitor goes. Setting off lets go of the control that was used, which is about to
 * be hidden; arriving puts the keyboard in the new place, or back on the control that led out of this one.
 */
export function PlaceFocus() {
  const at: Stand = useApp((s) => (s.simple ? 'simple' : s.busy ? null : s.mode === 'project' ? s.projectId : s.mode))
  const pages = useApp((s) => s.resumeOpen)
  const last = useRef<Stand>(null)
  const letGo = useRef<HTMLElement | null>(null)
  const usedList = useRef(false)
  const keys = useRef(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => void (keys.current ||= MOVING.test(e.key))
    const onPointer = () => void (keys.current = false)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPointer, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPointer, true)
    }
  }, [])

  useEffect(() => {
    // the resume's pages hold the keyboard while they are up, also when the scene under them goes somewhere else
    if (pages) return
    const from = last.current
    const held = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
    if (at === null || at === 'flight') {
      letGo.current = held
      if (from === 'orbit') usedList.current = !!held?.closest('.pindex')
      held?.blur()
    }
    if (at === null) return
    last.current = at
    const used = letGo.current
    letGo.current = null
    // the start of a visit moves nothing (unless the menu was used while the approach still played), and the one-page
    // view takes the keyboard itself
    const early = from === null && at !== 'home' && !!document.activeElement?.closest('.menu')
    if ((from === null && !early) || at === 'simple' || (from === at && !used)) return
    const arrival = (): HTMLElement | null => {
      if (from === at) return used // (turned back half way)
      if (at === 'flight') return null
      if (at === 'home') return one(from === 'simple' ? '.simplelink' : `.menu [data-key="${from === 'cockpit' ? 'cockpit' : 'launch'}"]`)
      if (at === 'cockpit') return one('.console [role="tab"][aria-selected="true"]')
      if (at !== 'orbit') return one('.project__inner')
      return (usedList.current && shown(`.pindex [data-id="${from}"]`)) || one(`.plabel[data-id="${from}"]`) || one('.labels')
    }
    // What is hidden cannot be given the keyboard, and the new place takes a moment to show itself: it is asked
    // again until it can, unless the visitor has moved the keyboard meanwhile.
    const stood = document.activeElement
    const until = performance.now() + 1500
    let frame = 0
    const settle = () => {
      if (document.activeElement !== stood && document.activeElement !== document.body) return
      const el = arrival()
      el?.focus({ preventScroll: true, focusVisible: keys.current } as FocusOptions)
      if (el && document.activeElement !== el && performance.now() < until) frame = requestAnimationFrame(settle)
    }
    settle()
    return () => cancelAnimationFrame(frame)
  }, [at, pages])
  return null
}
