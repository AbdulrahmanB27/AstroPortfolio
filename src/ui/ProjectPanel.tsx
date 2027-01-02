import { useEffect, useRef } from 'react'
import { useApp } from '../state/store'
import { director } from '../state/director'
import { bindScreen } from './screenAnchor'
import { useScrollCue } from './useScrollCue'
import { useReading } from './useReading'
import { ScreenCue } from './ScreenCue'
import { ProjectGallery } from './ProjectGallery'
import { isSafeAsset, isSafeLink } from '../content/schema'

/** A longer title than this has no room in a phone's status line, which then says only "Next project". */
const LONG_TITLE = 16

/** The project after this one, in the order of the content; the last leads back to the first. */
function useNext(id: string | null) {
  const projects = useApp((s) => s.content?.projects)
  if (!projects || projects.length < 2) return null
  const at = projects.findIndex((p) => p.id === id)
  return at < 0 ? null : projects[(at + 1) % projects.length]
}

/** Project display: real DOM laid out on the survey probe's screen. */
export function ProjectPanel() {
  const mode = useApp((s) => s.mode)
  const busy = useApp((s) => s.busy)
  const id = useApp((s) => s.projectId)
  const content = useApp((s) => s.content)
  const reading = useApp((s) => s.reading)
  const ref = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLElement>(null)
  const on = mode === 'project' && !busy
  const project = content?.projects.find((p) => p.id === id) ?? null

  useEffect(() => {
    bindScreen('probe', ref.current)
    return () => bindScreen('probe', null)
  }, [])
  useScrollCue(inner, [id, on])
  // a click on empty space steps back to the system view; the planet being looked at is not empty space
  useReading(ref, inner, on, [id], { go: () => director.closeProject(), keep: id })

  const media = project?.media.filter((m) => isSafeAsset(m.src)) ?? []
  const links = project?.links.filter((l) => isSafeLink(l.url)) ?? []
  const next = useNext(id)
  const facts: [string, string][] = project
    ? ([
        ['Category', project.category],
        ['Role', project.role],
        ['Year', project.year],
        ['Planet', project.planet.type],
      ].filter(([, v]) => v) as [string, string][])
    : []

  return (
    <>
      <button type="button" className={`backbtn backbtn--arrow${on ? ' is-on' : ''}`} onClick={() => director.closeProject()} tabIndex={on ? 0 : -1} aria-hidden={!on} aria-label="Back to orbit" title="Back to orbit">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
      </button>
      <div ref={ref} className={`screen project${on ? ' is-on' : ''}${media.length ? ' has-media' : ' no-media'}${reading ? ' is-reading' : ''}`} aria-hidden={!on} inert={!on}>
        {project && (
          <article key={project.id} ref={inner} className="project__inner scrollcue" aria-label={project.title} tabIndex={on ? 0 : -1}>
            {media.length ? (
              <ProjectGallery media={media} title={project.title} probe preview={!reading} shown={on} />
            ) : (
              <dl className="project__facts">
                {facts.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="project__text">
              {project.placeholder && <span className="tag tag--placeholder">Placeholder entry</span>}
              <h2>{project.title}</h2>
              {(project.category || project.year || project.role) && (
                <p className="project__meta dotted">
                  {project.category && <span>{project.category}</span>}
                  {project.year && <span>{project.year}</span>}
                  {project.role && <span className="project__role">{project.role}</span>}
                </p>
              )}
              {project.summary && <p className="project__summary">{project.summary}</p>}
              {project.description.map((t, i) => (
                <p key={i} className="project__desc">
                  {t}
                </p>
              ))}
            </div>
            {project.tags.length > 0 && (
              <ul className="chips project__chips">
                {project.tags.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            )}
          </article>
        )}
        {project && (
          <footer className="project__foot">
            {links.length > 0 && (
              <div className="project__links">
                {links.map((l, i) => (
                  <a key={l.url} className={`btn${i === 0 ? ' btn--primary' : ''}`} href={l.url} target="_blank" rel="noopener noreferrer" tabIndex={on ? 0 : -1}>
                    {l.label} <span aria-hidden="true">↗</span>
                  </a>
                ))}
              </div>
            )}
            <div className="project__status">
              <span className="screen__more" aria-hidden="true">
                <ScreenCue />
              </span>
              {next && (
                <button type="button" className={`project__next${next.title.length > LONG_TITLE ? ' is-long' : ''}`} aria-label={`Next project: ${next.title}`} tabIndex={on ? 0 : -1} onClick={() => director.focusProject(next.id)}>
                  <span className="project__nextname">
                    Next: <b>{next.title}</b>
                  </span>
                  <span className="project__nextshort">Next project</span> <span aria-hidden="true">→</span>
                </button>
              )}
            </div>
          </footer>
        )}
      </div>
    </>
  )
}
