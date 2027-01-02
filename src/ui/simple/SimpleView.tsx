import { useEffect, useRef, useState } from 'react'
import { useApp } from '../../state/store'
import { director } from '../../state/director'
import type { Portfolio } from '../../content/schema'
import { useResumeLink } from '../ResumePreview'
import { Hero } from './Hero'
import { Work } from './Work'
import { About, Arc, Contact, Experience, Foot, Section, Skills, Strip } from './sections'
import { useKeptPlace } from './useKeptPlace'
import { useScrollFx } from './useScrollFx'
import './simple.css'

const SECTIONS = [
  ['projects', 'Projects'],
  ['about', 'About'],
  ['experience', 'Experience'],
  ['skills', 'Skills'],
  ['contact', 'Contact'],
] as const

/** The chart needs room for its labels; a narrower window gets the projects as a list. */
const CHART_FITS = '(min-width: 1180px)'
/**
 * Where the page's scroll can carry the reader through a scene that holds still (the turning system, the
 * flight path): a window wide and tall enough to hold one, and a visitor who has not asked for less motion.
 */
const RAILS_FIT = '(min-width: 1280px) and (min-height: 620px) and (prefers-reduced-motion: no-preference)'

/** Whether the window answers a query. Not asked of paper: a page being printed would change its layout, and back, and lose the reader's place. */
function useMedia(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => {
      if (!window.matchMedia('print').matches) setMatches(media.matches)
    }
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}

/** The one thing a recruiter may want from anywhere on the page. */
function ResumeLink({ c }: { c: Portfolio }) {
  const resume = useResumeLink(c)
  if (!resume) return null
  return (
    <a className="simple__resume" {...resume.link}>
      Resume {!resume.previews && <span aria-hidden="true">↓</span>}
    </a>
  )
}

/**
 * The whole portfolio on one page: for a quick read, a slow device or a screen reader.
 * It is drawn to be looked at (the name very large, a drawn star, orbits that join the sections) but it
 * draws nothing in 3D and nothing loops: what moves is tied to the scroll position (useScrollFx).
 * It covers the 3D scene, which stops drawing while this is open.
 */
export function SimpleView() {
  const on = useApp((s) => s.simple)
  const no3d = useApp((s) => s.no3d)
  const content = useApp((s) => s.content)
  const root = useRef<HTMLDivElement>(null)
  const [here, setHere] = useState<string[]>([])
  const [scrolled, setScrolled] = useState(false)
  const wide = useMedia(CHART_FITS)
  const rails = useMedia(RAILS_FIT)
  const shown = on && !!content
  useScrollFx(root, shown, `${wide}/${rails}`)
  useKeptPlace(root, shown, `${wide}/${rails}`)

  useEffect(() => {
    if (!shown) return
    root.current?.focus({ preventScroll: true })
    // back on the surface, the keyboard continues from the control that opened this page
    return () => void window.setTimeout(() => document.querySelector<HTMLElement>('.simplelink.is-on')?.focus(), 60)
  }, [shown])

  // The bar marks what is being read: every section that crosses a line a quarter of the way down the
  // window, and the last one once the page has reached its end.
  useEffect(() => {
    const page = root.current
    if (!shown || !page) return
    const sections = SECTIONS.map(([id]) => ({ id, el: document.getElementById(`simple-${id}`) }))
    let frame = 0
    const read = () => {
      frame = 0
      const line = page.getBoundingClientRect().top + page.clientHeight * 0.25
      const atEnd = page.scrollTop > 0 && page.scrollTop + page.clientHeight >= page.scrollHeight - 2
      const now = atEnd
        ? [sections[sections.length - 1].id]
        : sections.filter(({ el }) => el && el.getBoundingClientRect().top <= line && el.getBoundingClientRect().bottom > line).map((s) => s.id)
      setHere((was) => (was.join() === now.join() ? was : now))
      setScrolled(page.scrollTop > 4)
    }
    const later = () => {
      if (!frame) frame = requestAnimationFrame(read)
    }
    read()
    page.addEventListener('scroll', later, { passive: true })
    window.addEventListener('resize', later)
    return () => {
      cancelAnimationFrame(frame)
      page.removeEventListener('scroll', later)
      window.removeEventListener('resize', later)
    }
  }, [shown])

  if (!shown || !content) return null
  // Scrolls this page only. (scrollIntoView would also shift the fixed layers underneath, which can be
  // scrolled by script even though they never scroll by hand.)
  const jumpTo = (id: string) => {
    const page = root.current
    const target = document.getElementById(`simple-${id}`)
    if (!page || !target) return
    const bar = page.querySelector<HTMLElement>('.simple__bar')?.offsetHeight ?? 0
    const top = target.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop - bar - 14
    page.scrollTo({ top, behavior: useApp.getState().reducedMotion ? 'auto' : 'smooth' })
    // the keyboard goes with the reader: the next Tab is the first link of that section, not the bar's next one
    document.getElementById(`simple-${id}-h`)?.focus({ preventScroll: true })
  }
  // with no 3D scene to go back to there is no way out to offer
  const leave = no3d ? null : () => director.setSimple(false)
  return (
    <div ref={root} className={`simple${scrolled ? ' is-scrolled' : ''}`} tabIndex={-1} role="region" aria-label="Simple view">
      <div className="simple__bar">
        <span className="simple__mark" aria-hidden="true">
          <b>{content.profile.initials || 'AB'}</b>
        </span>
        <nav aria-label="Sections">
          {SECTIONS.map(([id, label]) => (
            <button key={id} type="button" className={here.includes(id) ? 'is-here' : undefined} aria-current={here.includes(id) ? 'true' : undefined} onClick={() => jumpTo(id)}>
              {label}
            </button>
          ))}
        </nav>
        <ResumeLink c={content} />
        {leave && (
          <button type="button" className="simple__close" aria-label="Back to the 3D site" onClick={leave}>
3D<i> site</i> <span aria-hidden="true">↗</span>
          </button>
        )}
      </div>

      <Hero c={content} onProjects={() => jumpTo('projects')} />

      <main className="simple__page">
        <Strip c={content} />
        {content.projects.length > 0 && (
          <Section id="projects" title="Selected work">
            {(head) => <Work projects={content.projects} wide={wide} rails={rails} head={head} />}
          </Section>
        )}
        <Arc />
        <About c={content} />
        <Arc flip />
        <Experience c={content} rails={rails} />
        <Skills c={content} />
        <Arc />
        <Contact c={content} />

        <Foot leave={leave} />
      </main>
    </div>
  )
}
