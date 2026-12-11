import { useEffect, type RefObject } from 'react'

/**
 * Ties a few drawings to how far the page has scrolled. There is one listener; once a frame it writes a number
 * on each marked element that is in view, and the stylesheet turns that number into a transform:
 *
 *   data-fx="top"      --y: how far the page has scrolled, in px (the header's star sinks by it)
 *   data-fx            --p: 0 as the element comes in at the foot of the window, 1 as it leaves at the top
 *   data-fx="through"  --p: how far a line three fifths of the way down the window has got through the
 *                           element, 0 at its top and 1 at its bottom (a tall list that is read down)
 *   data-fx="rise"     --p: how much of the element has come up past the foot of the window (the page's
 *                           last band, which never leaves at the top)
 *
 * Nothing loops, and nothing moves unless the visitor scrolls. Under reduced motion nothing is written and
 * every drawing rests where the stylesheet puts it.
 *
 * A number is inherited by everything inside the element it is written on, and the browser restyles each of
 * those every frame. So it is written on the smallest element that uses it, never on a block of content
 * (written on the projects block, it cost a slow machine every other frame). Where that small element is not
 * the one whose passage up the window is measured, data-fx-box names the ancestor that is.
 *
 * Each frame every position is read first and only then are the numbers written: a write between two reads
 * makes the browser work the page's styles out again for the second read, once for every marked element.
 * A number that has not changed is not written at all.
 *
 * Two scenes hold still while the page scrolls and are carried along by it instead: the turning system and
 * the flight path. Each is a rail (addRail): it reads its own position with everything else, and writes its
 * own transforms with everything else, on this same listener.
 *
 * @param again anything whose change adds or removes marked elements (the wide and narrow layouts differ)
 */
export interface Rail {
  /** measure, and nothing else */
  read(): void
  /** move what the measurement says should move: transforms and opacity only */
  write(): void
}
const rails = new Set<Rail>()
let nextFrame: (() => void) | null = null

/** Adds a scene to the page's scroll listener. Returns the way to take it off again. */
export function addRail(rail: Rail) {
  rails.add(rail)
  nextFrame?.()
  return () => void rails.delete(rail)
}

export function useScrollFx(page: RefObject<HTMLElement | null>, on: boolean, again: unknown) {
  useEffect(() => {
    const root = page.current
    if (!root || !on || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    type Marked = HTMLElement | SVGElement
    const inView = new Set<Marked>()
    const boxOf = new Map<Marked, Element>() // the element whose passage is measured
    const written = new Map<Marked, string>()
    const watch = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) inView.add(e.target as Marked)
          else inView.delete(e.target as Marked)
        }
        later()
      },
      { root },
    )
    root.querySelectorAll<Marked>('[data-fx]').forEach((el) => {
      boxOf.set(el, (el.dataset.fxBox && el.closest(el.dataset.fxBox)) || el)
      watch.observe(el)
    })

    let frame = 0
    const write = () => {
      frame = 0
      const top = root.getBoundingClientRect().top
      const height = root.clientHeight
      const scrolled = String(Math.round(root.scrollTop))
      const numbers: [Marked, string, string][] = []
      for (const el of inView) {
        const kind = el.dataset.fx
        if (kind === 'top') {
          numbers.push([el, '--y', scrolled])
          continue
        }
        const box = boxOf.get(el)!.getBoundingClientRect()
        const down = box.top - top
        const p = kind === 'through' ? (height * 0.6 - down) / box.height : kind === 'rise' ? (height - down) / box.height : (height - down) / (height + box.height)
        numbers.push([el, '--p', Math.min(1, Math.max(0, p)).toFixed(4)])
      }
      for (const rail of rails) rail.read()
      for (const [el, name, value] of numbers) {
        if (written.get(el) === value) continue
        written.set(el, value)
        el.style.setProperty(name, value)
      }
      for (const rail of rails) rail.write()
    }
    function later() {
      if (!frame) frame = requestAnimationFrame(write)
    }
    nextFrame = later
    later()
    root.addEventListener('scroll', later, { passive: true })
    window.addEventListener('resize', later)
    return () => {
      nextFrame = null
      cancelAnimationFrame(frame)
      watch.disconnect()
      root.removeEventListener('scroll', later)
      window.removeEventListener('resize', later)
    }
  }, [page, on, again])
}
