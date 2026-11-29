import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useApp } from '../state/store'
import { director } from '../state/director'
import { assetUrl } from '../content/load'
import { isEmail, isSafeAsset, isSafeLink, LIMITS, type PlanetSpec, type Portfolio, type Project } from '../content/schema'
import { resolvePalette } from '../world/planetMaterial'
import { CHART, chartSystem } from './systemChart'

const span = (start: string, end: string) => [start, end].filter(Boolean).join(' – ')

const SECTIONS = [
  ['projects', 'Projects'],
  ['about', 'About'],
  ['experience', 'Experience'],
  ['skills', 'Skills'],
  ['contact', 'Contact'],
] as const

/** The chart needs room for its labels; a narrower window gets the projects as a list. */
const CHART_FITS = '(min-width: 1180px)'

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setMatches(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}

/**
 * A project's planet as a flat drawing: the same type, colours, size, ring and moons as its planet in the
 * 3D system, so a project is recognisable in both views. `size` is any CSS length; without it the planet is
 * sized in pixels from the project's own planet size.
 */
function Planet({ spec, scale = 1, size }: { spec: PlanetSpec; scale?: number; size?: string }) {
  const [a, b, c] = useMemo(() => resolvePalette(spec).map((x) => `#${x.getHexString()}`), [spec])
  const k = (spec.size - LIMITS.planetSize.min) / (LIMITS.planetSize.max - LIMITS.planetSize.min)
  const style = { '--d': size ?? `${Math.round((20 + 22 * k) * scale)}px`, '--a': a, '--b': b, '--c': c } as CSSProperties
  return (
    <span className="planet" data-type={spec.type} style={style} aria-hidden="true">
      {spec.ring && <span className="planet__ring" />}
      <span className="planet__disc" />
      {spec.ring && <span className="planet__ring planet__ring--front" />}
      {Array.from({ length: spec.moons }, (_, i) => (
        <span key={i} className="planet__moon" data-i={i} />
      ))}
    </span>
  )
}

const metaOf = (p: Project) => [p.category, p.year, p.role].filter(Boolean).join(' · ')

/** The star system drawn flat. Each planet is a button that picks its project. */
function SystemChart({ projects, picked, onPick }: { projects: Project[]; picked: string; onPick: (id: string) => void }) {
  const chart = useMemo(() => chartSystem(projects), [projects])
  const lane = chart.spots.find((s) => s.project.id === picked)?.lane
  const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`
  return (
    <nav className="chart" aria-label="Projects, as planets round the star">
      <div className="chart__map">
        <svg className="chart__orbits" viewBox={`0 0 ${CHART.w} ${CHART.h}`} aria-hidden="true">
          {chart.rings.map((r, i) => (
            <ellipse key={i} className={i === lane ? 'is-picked' : undefined} cx={CHART.cx} cy={CHART.cy} rx={r.rx} ry={r.ry} />
          ))}
        </svg>
        <span className="chart__star" aria-hidden="true" />
        <ol>
          {chart.spots.map((s) => {
            const p = s.project
            const on = p.id === picked
            return (
              <li key={p.id} className={on ? 'is-picked' : undefined} style={{ left: pct(s.x, CHART.w), top: pct(s.y, CHART.h) }}>
                <button type="button" className={`chart__planet${on ? ' is-picked' : ''}${p.planet.ring ? ' has-ring' : ''}`} aria-pressed={on} onClick={() => onPick(p.id)}>
                  <Planet spec={p.planet} size={`${(s.d / CHART.w) * 100}cqw`} />
                  <span className="chart__label" data-side={s.side}>
                    <b>{p.title}</b>
                    {p.category && <i>{p.category}</i>}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
      <p className="chart__hint">Select a planet to read about its project</p>
    </nav>
  )
}

/** What there is to say about one project, under its title. */
function ProjectBody({ p }: { p: Project }) {
  const image = p.media.find((m) => isSafeAsset(m.src))
  const links = p.links.filter((l) => isSafeLink(l.url))
  return (
    <>
      {/* what it is and where to see it come before the picture: that is what a reader in a hurry wants */}
      <div className="pcard__lead">
        {p.placeholder && <span className="tag tag--placeholder">Placeholder entry</span>}
        {p.summary && <p className="pcard__summary">{p.summary}</p>}
        {links.length > 0 && (
          <p className="slinks">
            {links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">
                {l.label} <span aria-hidden="true">↗</span>
              </a>
            ))}
          </p>
        )}
      </div>
      {image ? (
        <img className="pcard__image" src={assetUrl(image.src)} alt={image.alt} loading="lazy" />
      ) : (
        // no picture yet: its planet stands in, so every project has the same shape
        <div className="pcard__image pcard__plate">
          <Planet spec={p.planet} scale={2.5} />
        </div>
      )}
      <div className="pcard__more">
        {p.tags.length > 0 && (
          <ul className="chips">
            {p.tags.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
        {p.description.length > 0 && (
          <details>
            <summary>Details</summary>
            {p.description.map((t, i) => (
              <p key={i}>{t}</p>
            ))}
          </details>
        )}
      </div>
    </>
  )
}

/** Wide windows: the chart, and beside it the project of the planet that is picked. */
function ProjectsChart({ projects }: { projects: Project[] }) {
  const [picked, setPicked] = useState(projects[0].id)
  const at = Math.max(0, projects.findIndex((p) => p.id === picked))
  const p = projects[at]
  const step = (by: number) => setPicked(projects[(at + by + projects.length) % projects.length].id)
  return (
    <div className="pchart">
      <SystemChart projects={projects} picked={p.id} onPick={setPicked} />
      <article className="pcard" aria-labelledby="simple-picked">
        <header className="pcard__head">
          <Planet spec={p.planet} scale={1.45} />
          <div aria-live="polite">
            <h3 id="simple-picked">{p.title}</h3>
            {metaOf(p) && <p className="pcard__meta">{metaOf(p)}</p>}
          </div>
          {projects.length > 1 && (
            <div className="pcard__step">
              <button type="button" aria-label="Previous project" onClick={() => step(-1)}>
                <span aria-hidden="true">‹</span>
              </button>
              <span>
                {at + 1} / {projects.length}
              </span>
              <button type="button" aria-label="Next project" onClick={() => step(1)}>
                <span aria-hidden="true">›</span>
              </button>
            </div>
          )}
        </header>
        <div className="pcard__body" key={p.id}>
          <ProjectBody p={p} />
        </div>
      </article>
    </div>
  )
}

/** Narrow windows: every project as a row that says what it is. One row is open at a time, in place. */
function ProjectsList({ projects }: { projects: Project[] }) {
  const [open, setOpen] = useState<string | null>(projects[0].id)
  // Opening a row closes the one that was open. If that one was above, the rows under it move up; the page
  // is scrolled by the same amount in the same frame, so the row that was pressed stays under the finger.
  const held = useRef<{ row: HTMLElement; top: number } | null>(null)
  useLayoutEffect(() => {
    const was = held.current
    held.current = null
    if (!was) return
    const moved = was.row.getBoundingClientRect().top - was.top
    if (moved) was.row.closest('.simple')?.scrollBy(0, moved)
  }, [open])
  const toggle = (id: string, row: HTMLElement) => {
    held.current = { row, top: row.getBoundingClientRect().top }
    setOpen((was) => (was === id ? null : id))
  }
  return (
    <ol className="plist">
      {projects.map((p) => {
        const on = p.id === open
        return (
          <li key={p.id} className={on ? 'is-open' : undefined}>
            <button type="button" className="plist__row" aria-expanded={on} aria-controls={`simple-project-${p.id}`} onClick={(e) => toggle(p.id, e.currentTarget)}>
              <Planet spec={p.planet} scale={0.95} />
              <span className="plist__text">
                <b>{p.title}</b>
                {metaOf(p) && <i>{metaOf(p)}</i>}
                {!on && p.summary && <span>{p.summary}</span>}
              </span>
              <span className="plist__mark" aria-hidden="true" />
            </button>
            <div id={`simple-project-${p.id}`} className="pcard pcard--inline" hidden={!on}>
              {on && <ProjectBody p={p} />}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** What a recruiter looks for first, each under a small label. */
function facts(c: Portfolio): [string, string, string?][] {
  const school = c.education[0]
  const list: [string, string, string?][] = []
  if (school?.degree) list.push(['Degree', school.degree, school.school])
  if (school?.end) list.push(['Graduation', school.end])
  if (c.profile.location) list.push(['Based in', c.profile.location])
  if (c.profile.goals[0]) list.push(['Goal', c.profile.goals[0].replace(/\.$/, '')])
  return list
}

function Page({ c, leave }: { c: Portfolio; leave: (() => void) | null }) {
  const p = c.profile
  const wide = useMedia(CHART_FITS)
  const email = isEmail(c.contact.email) ? c.contact.email : null
  const pdf = isSafeAsset(c.resume.pdf) ? assetUrl(c.resume.pdf) : null
  const links = c.contact.links.filter((l) => isSafeLink(l.url))
  return (
    <>
      {/* the place the 3D site opens on, as a still: the same scene without the cost of drawing it */}
      <header className="mast">
        <img
          className="mast__still"
          src={assetUrl('media/site/home-still.webp')}
          srcSet={`${assetUrl('media/site/home-still-1200.webp')} 1200w, ${assetUrl('media/site/home-still.webp')} 2000w`}
          sizes="(min-width: 900px) 65vw, 100vw"
          alt="An astronaut and a lander on a small rocky planet, facing a large rising star"
          width={2000}
          height={650}
        />
        <div className="mast__id">
          <h1>{p.name}</h1>
          <p className="mast__role">{p.role}</p>
          {p.tagline && <p className="mast__tagline">{p.tagline}</p>}
          <div className="mast__actions">
            {pdf && (
              <a className="btn btn--primary" href={pdf} download target="_blank" rel="noopener noreferrer">
                Download resume
              </a>
            )}
            {email && (
              <a className="btn" href={`mailto:${email}`}>
                Email
              </a>
            )}
            {links.map((l) => (
              <a key={l.id} className="btn" href={l.url} target="_blank" rel="noopener noreferrer">
                {l.label} <span aria-hidden="true">↗</span>
              </a>
            ))}
          </div>
        </div>
      </header>

      <main className="simple__page">
        <div className="facts">
          <dl>
            {facts(c).map(([label, value, more]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {value}
                  {more && <small>{more}</small>}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {c.projects.length > 0 && (
          <section id="simple-projects" aria-labelledby="simple-projects-h">
            <h2 id="simple-projects-h">Projects</h2>
            {wide ? <ProjectsChart projects={c.projects} /> : <ProjectsList projects={c.projects} />}
          </section>
        )}

        <div className="simple__pair">
          <section id="simple-about" aria-labelledby="simple-about-h">
            <h2 id="simple-about-h">About</h2>
            {p.about.map((t, i) => (
              <p key={i}>{t}</p>
            ))}
            {p.goals.length > 0 && (
              <>
                <h4>Goals</h4>
                <ul className="slist">
                  {p.goals.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </>
            )}
            {p.interests.length > 0 && (
              <>
                <h4>Interests</h4>
                <ul className="chips">
                  {p.interests.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </>
            )}
            {/* in the shorter column, so the two columns end near each other */}
            {c.education.length > 0 && <h4>Education</h4>}
            {c.education.map((e) => (
              <article key={e.id} className="sentry">
                <h3>{e.school}</h3>
                <p className="sentry__where">
                  {e.degree}
                  {span(e.start, e.end) && <em>{span(e.start, e.end)}</em>}
                </p>
                {e.details.length > 0 && (
                  <ul className="slist">
                    {e.details.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </section>

          <section id="simple-experience" aria-labelledby="simple-experience-h">
            <h2 id="simple-experience-h">Experience</h2>
            {c.experience.map((e) => (
              <article key={e.id} className="sentry">
                <h3>{e.title}</h3>
                <p className="sentry__where">
                  {e.org}
                  {span(e.start, e.end) && <em>{span(e.start, e.end)}</em>}
                </p>
                {e.summary && <p>{e.summary}</p>}
                {e.highlights.length > 0 && (
                  <ul className="slist">
                    {e.highlights.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </section>
        </div>

        <section id="simple-skills" aria-labelledby="simple-skills-h">
          <h2 id="simple-skills-h">Skills</h2>
          <div className="sskills">
            {c.skills.map((g) => (
              <div key={g.id}>
                <h4>{g.group}</h4>
                <ul className="chips">
                  {g.items.map((it) => (
                    <li key={it}>{it}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section id="simple-contact" aria-labelledby="simple-contact-h">
          <h2 id="simple-contact-h">Contact</h2>
          <div className="scontact">
            <div>
              {c.contact.note && <p>{c.contact.note}</p>}
              {email && (
                <p className="simple__email">
                  <a href={`mailto:${email}`}>{email}</a>
                </p>
              )}
            </div>
            {links.length > 0 && (
              <p className="slinks">
                {links.map((l) => (
                  <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer">
                    {l.label} <span aria-hidden="true">↗</span>
                  </a>
                ))}
              </p>
            )}
          </div>
        </section>

        <footer className="simple__foot">
          {leave ? (
            <>
              <p>The same portfolio is a small star system you can fly through.</p>
              <button type="button" className="btn" onClick={leave}>
                <span aria-hidden="true">←</span> Back to the 3D site
              </button>
            </>
          ) : (
            <p>The 3D version could not start in this browser. Everything it holds is on this page.</p>
          )}
        </footer>
      </main>
    </>
  )
}

/**
 * The whole portfolio on one page: for a quick read, a slow device or a screen reader.
 * It is themed like the 3D site but draws nothing in 3D: a still, a painted sky and a flat chart of the
 * system. It covers the 3D scene, which stops drawing while this is open.
 */
export function SimpleView() {
  const on = useApp((s) => s.simple)
  const no3d = useApp((s) => s.no3d)
  const content = useApp((s) => s.content)
  const root = useRef<HTMLDivElement>(null)
  const [here, setHere] = useState<string[]>([])
  const shown = on && !!content

  useEffect(() => {
    if (!shown) return
    root.current?.focus({ preventScroll: true })
    // back on the surface, the keyboard continues from the control that opened this page
    return () => void window.setTimeout(() => document.querySelector<HTMLElement>('.simplelink.is-on')?.focus(), 60)
  }, [shown])

  // The bar marks what is being read: every section that crosses a line a quarter of the way down the
  // window (two can share a row), and the last one once the page has reached its end.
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
  }
  // with no 3D scene to go back to there is no way out to offer
  const leave = no3d ? null : () => director.setSimple(false)
  const pdf = isSafeAsset(content.resume.pdf) ? assetUrl(content.resume.pdf) : null
  return (
    <div ref={root} className="simple" tabIndex={-1} role="region" aria-label="Simple view">
      <div className="simple__bar">
        <span className="simple__mark" aria-hidden="true">
          {content.profile.initials || 'AB'}
        </span>
        <nav aria-label="Sections">
          {SECTIONS.map(([id, label]) => (
            <button key={id} type="button" className={here.includes(id) ? 'is-here' : undefined} aria-current={here.includes(id) ? 'true' : undefined} onClick={() => jumpTo(id)}>
              {label}
            </button>
          ))}
        </nav>
        {/* the one thing a recruiter may want from anywhere on the page */}
        {pdf && (
          <a className="simple__resume" href={pdf} download target="_blank" rel="noopener noreferrer">
            Resume <span aria-hidden="true">↓</span>
          </a>
        )}
        {leave && (
          <button type="button" className="simple__close" aria-label="Back to the 3D site" onClick={leave}>
            <span aria-hidden="true">←</span>
            <i>Back to the </i>3D<i> site</i>
          </button>
        )}
      </div>
      <Page c={content} leave={leave} />
    </div>
  )
}
