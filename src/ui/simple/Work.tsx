import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { useApp } from '../../state/store'
import { assetUrl } from '../../content/load'
import { isSafeAsset, isSafeLink, type Project } from '../../content/schema'
import { CHART, DOCKED_GROWS, chartSystem, labelLines, labelType, turnPart, turningAt, turningSystem, type NamePlace, type Side } from '../systemChart'
import { Planet } from './Planet'
import { ProjectGallery } from '../ProjectGallery'
import { wantsLightGround } from '../pictureGround'
import { Stops } from './Stops'
import { addRail } from './useScrollFx'

/** Type, year and role. Each is its own piece, so a narrow line breaks between them and never inside one. */
const metaOf = (p: Project) => [p.category, p.year, p.role].filter(Boolean).flatMap((part, i) => [i > 0 && ' ', <em key={i}>{part}</em>])
const two = (n: number) => String(n).padStart(2, '0')
const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`

interface ChartItem {
  project: Project
  lane: number
  /** diameter of its disc, in the chart's units */
  d: number
  side: Side
  /** how far off its planet it stands, in em, where that is further than the stylesheet has it */
  gap?: number
  /** a label with no clear place shows only while its planet is pointed at */
  shown: boolean
  /** no room for its second line */
  short?: boolean
  /** where it stands, in the chart's units; a planet that the scroll carries has no place of its own */
  at?: { x: number; y: number }
}

/** The star system drawn flat. Each planet is a button that goes to its project. */
function SystemChart({ rings, items, picked, onPick, turning = false, moved }: { rings: { rx: number; ry: number }[]; items: ChartItem[]; picked: string; onPick: (id: string) => void; turning?: boolean; moved?: RefObject<(HTMLLIElement | null)[]> }) {
  const lane = items.find((it) => it.project.id === picked)?.lane
  return (
    <div className={`chart__map${turning ? ' is-turning' : ''}`}>
      <svg className="chart__orbits" viewBox={`0 0 ${CHART.w} ${CHART.h}`} aria-hidden="true">
        {rings.map((r, i) => (
          <ellipse key={i} className={i === lane ? 'is-picked' : undefined} cx={CHART.cx} cy={CHART.cy} rx={r.rx} ry={r.ry} />
        ))}
      </svg>
      <span className="chart__star" aria-hidden="true" />
      <ol>
        {items.map((it, i) => {
          const p = it.project
          const on = p.id === picked
          return (
            <li
              key={p.id}
              ref={(el) => {
                if (moved) moved.current[i] = el
              }}
              className={on ? 'is-picked' : undefined}
              style={it.at && { left: pct(it.at.x, CHART.w), top: pct(it.at.y, CHART.h) }}
            >
              <button type="button" className={`chart__planet${on ? ' is-picked' : ''}${p.planet.ring ? ' has-ring' : ''}`} aria-pressed={on} onClick={() => onPick(p.id)}>
                <span className="chart__body">
                  <Planet spec={p.planet} size={`${(it.d / CHART.w) * 100}cqw`} />
                </span>
                {/* a name that changes sides is a new one: it comes in there, it does not jump */}
                <span key={`${it.side}${it.gap ?? ''}`} className={`chart__label${it.shown ? '' : ' is-crowded'}${it.short ? ' is-short' : ''}`} data-side={it.side} style={it.gap ? ({ '--gap': `${it.gap}em` } as CSSProperties) : undefined}>
                  <b>
                    {labelLines(p.title).map((line) => (
                      <span key={line}>{line}</span>
                    ))}
                  </b>
                  {p.category && <i>{p.category}</i>}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/**
 * How the chart sets its labels at the width it has (labelType), read again when that width changes. In steps
 * of 20 px, so a window being resized does not plan the labels afresh at every pixel. Nothing until measured.
 */
function useLabelType() {
  const chart = useRef<HTMLElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = chart.current
    if (!el) return
    const read = () => {
      // (it has no width while the page is being printed)
      if (el.clientWidth) setWidth(Math.floor(el.clientWidth / 20) * 20)
    }
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return [chart, useMemo(() => (width > 0 ? labelType(width) : null), [width])] as const
}

/** how long an arrow's move is under way, in ms: pressed again within it, the arrow goes on from where it was going */
const STEP_TAKES = 700

/** Under the chart: what to do, and the arrows from one project to the next. */
function ChartFoot({ hint, at, count, onGo }: { hint: string; at: number; count: number; onGo: (index: number) => void }) {
  const aim = useRef({ index: 0, until: 0 })
  const step = (by: number) => {
    const from = performance.now() < aim.current.until ? aim.current.index : at
    const index = Math.min(count - 1, Math.max(0, from + by))
    aim.current = { index, until: performance.now() + STEP_TAKES }
    onGo(index)
  }
  return (
    <div className="chart__foot">
      <p className="chart__hint">{hint}</p>
      {count > 1 && (
        <div className="pcard__step">
          <button type="button" aria-label="Previous project" disabled={at === 0} onClick={() => step(-1)}>
            <span aria-hidden="true">‹</span>
          </button>
          <span aria-live="polite">
            {two(at + 1)} / {two(count)}
          </span>
          <button type="button" aria-label="Next project" disabled={at === count - 1} onClick={() => step(1)}>
            <span aria-hidden="true">›</span>
          </button>
        </div>
      )}
    </div>
  )
}

/** Where to see a project: its links, each on an amber bar. */
const Links = ({ p, className = '' }: { p: Project; className?: string }) => {
  const links = p.links.filter((l) => isSafeLink(l.url))
  if (links.length === 0) return null
  return (
    <p className={`slinks ${className}`}>
      {links.map((l) => (
        <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">
          {l.label} <span aria-hidden="true">↗</span>
        </a>
      ))}
    </p>
  )
}

/** What it is and where to see it: what a reader in a hurry wants, so it comes before the picture. */
function Lead({ p }: { p: Project }) {
  return (
    <div className="pcard__lead">
      {p.placeholder && <span className="tag tag--placeholder">Placeholder entry</span>}
      {p.summary && <p className="pcard__summary">{p.summary}</p>}
      <Links p={p} />
    </div>
  )
}

/** Its picture. With none yet, or before it is wanted, its planet stands in, so every project has the same shape. */
function Shot({ p, wanted = true }: { p: Project; wanted?: boolean }) {
  const media = p.media.filter((m) => isSafeAsset(m.src))
  if (media.length && wanted) return <ProjectGallery media={media} title={p.title} />
  return (
    <div className="pcard__image pcard__plate">
      <Planet spec={p.planet} scale={3.2} />
    </div>
  )
}

const Tools = ({ p }: { p: Project }) =>
  p.tags.length > 0 && (
    <ul className="chips">
      {p.tags.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  )

const Details = ({ p }: { p: Project }) =>
  p.description.length > 0 && (
    <details onToggle={(e) => {
      const story = e.currentTarget
      const panel = story.closest<HTMLElement>('.orbit__panels .pcard')
      if (!story.open || !panel) return
      // Reveal the new text even when the disclosure sits at the foot of the panel.
      const { top, bottom } = story.getBoundingClientRect()
      const box = panel.getBoundingClientRect()
      const delta = Math.min(top - box.top, bottom - box.bottom)
      if (delta > 0) panel.scrollBy({ top: delta, behavior: 'smooth' })
    }}>
      <summary>Details</summary>
      {p.description.map((t, i) => (
        <p key={i}>{t}</p>
      ))}
    </details>
  )

/** One project beside the chart: its number, title, what it is and where to see it; its picture and tools. */
function Panel({ p, n, count, reading, wanted, ref }: { p: Project; n: number; count: number; reading: boolean; wanted?: boolean; ref?: (el: HTMLElement | null) => void }) {
  return (
    <article ref={ref} className={`pcard pcard--panel${reading ? ' is-reading' : ''}`} data-project={p.id} data-place={p.id} aria-labelledby={`simple-project-${p.id}-h`}>
      <div className="pcard__text">
        <p className="pcard__count" aria-hidden="true">
          {two(n)} / {two(count)}
        </p>
        <h3 id={`simple-project-${p.id}-h`}>{p.title}</h3>
        {metaOf(p).length > 0 && <p className="pcard__meta">{metaOf(p)}</p>}
        <Lead p={p} />
      </div>
      <Shot p={p} wanted={wanted} />
      <Tools p={p} />
      <Details p={p} />
    </article>
  )
}

/** The system rests at a project for the first and last quarters of the way to the next, and turns between. */
const REST = 0.25
/** how far the scene is still held at the last project, so a scroll that stops at the end of its track rests there */
const HELD_PAST_LAST = 24

function eased(clock: number) {
  const whole = Math.floor(clock)
  const t = Math.min(1, Math.max(0, (clock - whole - REST) / (1 - REST * 2)))
  return whole + t * t * (3 - 2 * t)
}

/**
 * Wide windows. The chart and one project's panel hold still under the heading while the page scrolls, and
 * the scroll is the system's clock: every planet runs along its lane, and each project's planet comes round
 * to the reading line in turn. There it is ringed and its panel is shown. Between two projects the system
 * turns and the panels change over, and only the planet being read keeps its name; at a project it rests, and
 * the planets are all labelled.
 * A planet, the arrows, or the Tab key go to a project. Every project is in the page in full.
 */
function ProjectsOrbit({ projects, head }: { projects: Project[]; head: ReactNode }) {
  const [chart, type] = useLabelType()
  // planned once the chart's width is known, which is before the first paint
  const system = useMemo(() => (type ? turningSystem(projects, type) : null), [projects, type])
  const [at, setAt] = useState(0)
  // While the system turns, where the name of the project being read stands: null where no side of its planet is
  // clear, and undefined at rest. A place is kept through many frames, so the chart is seldom drawn again.
  const [place, setPlace] = useState<NamePlace | null>()
  // a picture is fetched once its project is the next one or the one before
  const [reached, setReached] = useState(1)
  const track = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const moved = useRef<(HTMLLIElement | null)[]>([])
  const panels = useRef<(HTMLElement | null)[]>([])
  const last = projects.length - 1

  // Reset the outgoing panel. Never override the browser bringing a focused link into view on the next one.
  useLayoutEffect(() => {
    const panel = panels.current[at]
    return () => panel?.scrollTo(0, 0)
  }, [at])

  useEffect(() => {
    const whole = track.current
    const held = stage.current
    if (!whole || !held || !system) return
    let clock = 0
    let drawn = -1
    let shown = -1
    let placed: NamePlace | null | undefined
    return addRail({
      read() {
        // the scene is held at the top of its track, so how far it has been carried down the track is how
        // far the page has scrolled through it
        const outer = whole.getBoundingClientRect()
        const inner = held.getBoundingClientRect()
        const travel = outer.height - inner.height - HELD_PAST_LAST
        clock = travel > 0 ? Math.min(1, Math.max(0, (inner.top - outer.top) / travel)) * last : 0
      },
      write() {
        if (clock === drawn) return
        drawn = clock
        const now = eased(clock)
        system.bodies.forEach((body, i) => {
          const li = moved.current[i]
          const disc = li?.querySelector<HTMLElement>('.chart__body')
          if (!li || !disc) return
          const { x, y, near } = turningAt(body, i, now)
          const here = Math.max(0, 1 - Math.abs(now - i) * 2)
          li.style.transform = `translate(${((x / CHART.w) * 100).toFixed(3)}cqw, ${((y / CHART.w) * 100).toFixed(3)}cqw)`
          // nearer is larger and brighter; the one at the reading line is the largest, wherever its lane takes it
          disc.style.transform = `scale(${((0.8 + 0.2 * near) * (1 - here) + DOCKED_GROWS * here).toFixed(3)})`
          disc.style.opacity = (0.6 + 0.4 * Math.max(near, here)).toFixed(3)
        })
        // the panel of the nearest project is the one that is up (work.css changes them over)
        const nearest = Math.round(now)
        if (nearest !== shown) {
          shown = nearest
          setAt(nearest)
          setReached((was) => Math.max(was, nearest + 1))
        }
        const clear = now === nearest ? undefined : system.names[nearest][turnPart(nearest, now)]
        if (clear !== placed) {
          placed = clear
          setPlace(clear)
        }
      },
    })
  }, [system, last])

  const goTo = (index: number, smooth = true) => {
    const whole = track.current
    const held = stage.current
    const root = whole?.closest<HTMLElement>('.simple')
    if (!whole || !held || !root) return
    const outer = whole.getBoundingClientRect()
    const travel = outer.height - held.getBoundingClientRect().height
    // where the scene is held: that far down the window
    const heldAt = root.getBoundingClientRect().top + parseFloat(getComputedStyle(held).top)
    root.scrollTo({ top: root.scrollTop + outer.top - heldAt + (travel * index) / last, behavior: smooth && !useApp.getState().reducedMotion ? 'smooth' : 'auto' })
  }
  const items: ChartItem[] = system
    ? system.bodies.map((b, i) => {
        const item = { project: b.project, lane: b.lane, d: b.d, ...system.labels[at][i] }
        // the name of the planet being read goes with it, to whichever side of it is clear
        return i === at && place !== undefined ? { ...item, ...place, shown: place !== null } : item
      })
    : []

  // the panels change only when another project is up, not each time a name changes sides
  const articles = useMemo(
    () =>
      projects.map((p, i) => (
        <Panel
          key={p.id}
          p={p}
          n={i + 1}
          count={projects.length}
          reading={i === at}
          wanted={i <= reached}
          ref={(el) => {
            panels.current[i] = el
          }}
        />
      )),
    [projects, at, reached],
  )

  return (
    <div className="orbit" ref={track} style={{ '--steps': last, '--held-past': `${HELD_PAST_LAST}px` } as CSSProperties}>
      <Stops names={projects.map((p) => p.id)} />
      <div className="orbit__stage" ref={stage}>
        {head}
        <div className="orbit__scene">
          <nav className="chart" ref={chart} aria-label="Projects, as planets round the star">
            <SystemChart rings={system?.rings ?? []} items={items} picked={projects[at].id} onPick={(id) => goTo(projects.findIndex((p) => p.id === id))} turning={place !== undefined} moved={moved} />
            <ChartFoot hint="Scroll to turn the system, or pick a planet" at={at} count={projects.length} onGo={goTo} />
          </nav>
          {/* a link reached with the Tab key brings its own project round */}
          <div
            className="orbit__panels"
            onFocus={(e) => {
              const index = panels.current.findIndex((panel) => panel?.contains(e.target))
              if (index >= 0 && index !== at) goTo(index, false)
            }}
          >
            {articles}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Wide windows, when the page is not to carry the reader anywhere (less motion asked for, or a short window).
 * The chart stays in view on the left while every project scrolls past on the right as a panel; the chart
 * marks the one being read. A planet, or the arrows under the chart, go to a project.
 */
function ProjectsChart({ projects }: { projects: Project[] }) {
  const [nav, type] = useLabelType()
  const chart = useMemo(() => chartSystem(projects, type ?? labelType(CHART.w)), [projects, type])
  const [reading, setReading] = useState(projects[0].id)
  const panels = useRef<HTMLDivElement>(null)
  const at = Math.max(0, projects.findIndex((p) => p.id === reading))

  // the panel nearest to a line two fifths of the way down the window is the one being read
  useEffect(() => {
    const root = panels.current?.closest('.simple')
    if (!panels.current || !root) return
    const all = [...panels.current.querySelectorAll<HTMLElement>('[data-project]')]
    let due = 0
    const look = () => {
      due = 0
      const line = root.getBoundingClientRect().top + root.clientHeight * 0.4
      const away = all.map((el) => {
        const { top, bottom } = el.getBoundingClientRect()
        return Math.max(top - line, line - bottom, 0)
      })
      setReading(all[away.indexOf(Math.min(...away))].dataset.project ?? '')
    }
    const scrolled = () => {
      due ||= window.setTimeout(look, 80)
    }
    look()
    root.addEventListener('scroll', scrolled, { passive: true })
    return () => {
      window.clearTimeout(due)
      root.removeEventListener('scroll', scrolled)
    }
  }, [projects])

  const goTo = (id: string) => {
    const root = panels.current?.closest<HTMLElement>('.simple')
    const panel = panels.current?.querySelector<HTMLElement>(`[data-project="${CSS.escape(id)}"]`)
    if (!root || !panel) return
    const bar = root.querySelector<HTMLElement>('.simple__bar')?.offsetHeight ?? 0
    // its head comes to rest just above the reading line, so the chart marks it
    const top = panel.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - Math.max(bar + 20, root.clientHeight * 0.16)
    root.scrollTo({ top, behavior: useApp.getState().reducedMotion ? 'auto' : 'smooth' })
  }
  const items: ChartItem[] = chart.spots.map((s) => ({ project: s.project, lane: s.lane, d: s.d, side: s.side, shown: s.shown, short: s.short, at: s }))

  return (
    <div className="pchart">
      <nav className="chart" ref={nav} aria-label="Projects, as planets round the star">
        <SystemChart rings={chart.rings} items={items} picked={reading} onPick={goTo} />
        <ChartFoot hint="Scroll, or pick a planet" at={at} count={projects.length} onGo={(index) => goTo(projects[index].id)} />
      </nav>
      <div className="pchart__panels" ref={panels}>
        {projects.map((p, i) => (
          <Panel key={p.id} p={p} n={i + 1} count={projects.length} reading={p.id === reading} />
        ))}
      </div>
    </div>
  )
}

/**
 * A lead project's first picture, small, in its closed row. It is the row's own way in once more (so it is left
 * out of the Tab order and not read out): pressed, it gives way to the gallery, which opens where it stood.
 */
function Cover({ p, onOpen }: { p: Project; onOpen: () => void }) {
  const first = p.featured && p.media.find((m) => isSafeAsset(m.src))
  const [light, setLight] = useState(false)
  if (!first) return null
  return (
    <button type="button" className="plist__cover" tabIndex={-1} aria-hidden="true" onClick={onOpen}>
      <img src={assetUrl(first.src)} alt="" loading="lazy" decoding="async" data-ground={light ? 'light' : undefined} onLoad={(e) => setLight(wantsLightGround(e.currentTarget))} />
    </button>
  )
}

/**
 * Narrow windows: every project as a row that says what it is and where to see it; the lead projects show their
 * first picture too. A row opens in place on its pictures, its tools and its story. Opening one closes no other,
 * so nothing above the finger moves, and there is nothing further to open inside it.
 */
function ProjectsList({ projects }: { projects: Project[] }) {
  const [open, setOpen] = useState<string[]>([])
  const toggle = (id: string) => setOpen((was) => (was.includes(id) ? was.filter((other) => other !== id) : [...was, id]))
  // A row closed from its foot would leave the reader far down the page, among the rows after it. Its head
  // is brought back under the bar in the same frame, and the keyboard stays with the row.
  const closedFromFoot = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const row = closedFromFoot.current
    closedFromFoot.current = null
    const page = row?.closest<HTMLElement>('.simple')
    if (!row || !page) return
    const bar = page.querySelector<HTMLElement>('.simple__bar')?.offsetHeight ?? 0
    const above = row.getBoundingClientRect().top - page.getBoundingClientRect().top - bar - 8
    if (above < 0) page.scrollBy(0, above)
    row.querySelector<HTMLElement>('.plist__row')?.focus({ preventScroll: true })
  }, [open])
  return (
    <ol className="plist">
      {projects.map((p) => {
        const on = open.includes(p.id)
        return (
          <li key={p.id} className={on ? 'is-open' : undefined} data-place={p.id}>
            <button type="button" className="plist__row" aria-expanded={on} aria-controls={`simple-project-${p.id}`} onClick={() => toggle(p.id)}>
              {/* a ringed planet is drawn smaller, so its ring keeps inside the column */}
              <Planet spec={p.planet} size={p.planet.ring ? 'calc(var(--icon) * 0.74)' : 'var(--icon)'} />
              <span className="plist__text">
                <b>{p.title}</b>
                {metaOf(p).length > 0 && <i>{metaOf(p)}</i>}
                {p.placeholder && <em className="tag tag--placeholder">Placeholder entry</em>}
                {p.summary && <span>{p.summary}</span>}
              </span>
              <span className="plist__mark" aria-hidden="true" />
            </button>
            <Links p={p} className="plist__links" />
            <Cover p={p} onOpen={() => toggle(p.id)} />
            <div id={`simple-project-${p.id}`} className="pcard pcard--inline" hidden={!on}>
              {on && (
                <>
                  <Shot p={p} />
                  <div className="pcard__more">
                    <Tools p={p} />
                    {p.description.map((t, i) => (
                      <p key={i}>{t}</p>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="plist__close"
                    onClick={(e) => {
                      closedFromFoot.current = e.currentTarget.closest('li')
                      toggle(p.id)
                    }}
                  >
                    Close <span aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/**
 * The projects, in the form the window allows: carried round by the scroll, beside a chart that stays put,
 * or (the chart needs room for its labels) as a list. `head` is the section's heading, which the turning
 * scene keeps with it.
 */
export function Work({ projects, wide, rails, head }: { projects: Project[]; wide: boolean; rails: boolean; head: ReactNode }) {
  if (wide && rails && projects.length > 1) return <ProjectsOrbit projects={projects} head={head} />
  return (
    <>
      {head}
      {wide ? <ProjectsChart projects={projects} /> : <ProjectsList projects={projects} />}
    </>
  )
}
