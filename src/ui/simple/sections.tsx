import type { CSSProperties, ReactNode } from 'react'
import { isEmail, isSafeLink, type Portfolio } from '../../content/schema'
import { Flight } from './Flight'
import { starPicture } from './Hero'
import { useResumeLink } from '../ResumePreview'
import { useApp } from '../../state/store'

const span = (start: string, end: string) => [start, end].filter(Boolean).join(' – ')

/**
 * A section of the page: its heading in wide capitals behind a stroke, and a rule from it to the page's
 * edge. As the section comes up the window the stroke stands up and the rule is drawn.
 *
 * A section whose scene holds still while the page scrolls keeps its heading with the scene: its children are
 * then a function, which is handed the heading and places it.
 */
export function Section({ id, title, children }: { id: string; title: string; children: ReactNode | ((head: ReactNode) => ReactNode) }) {
  const head = (
    <div className="sect__head" data-fx>
      <h2 id={`simple-${id}-h`} tabIndex={-1}>
        {title}
      </h2>
      <i aria-hidden="true" />
    </div>
  )
  return (
    <section id={`simple-${id}`} className={`sect sect--${id}`} aria-labelledby={`simple-${id}-h`}>
      {typeof children === 'function' ? (
        children(head)
      ) : (
        <>
          {head}
          {children}
        </>
      )}
    </section>
  )
}

/** The rule under the header: the degree, and when it is finished. */
export function Strip({ c }: { c: Portfolio }) {
  const school = c.education[0]
  if (!school?.degree) return null
  const expected = /^expected\s+/i
  return (
    <div className="strip">
      <span>{school.degree}</span>
      <i aria-hidden="true" />
      {school.end && (
        <>
          <span>
            {expected.test(school.end) && <em>Graduating </em>}
            {school.end.replace(expected, '')}
          </span>
          <i aria-hidden="true" />
        </>
      )}
    </div>
  )
}

/** The orbit that carries on from one section to the next. A small body rides along it with the scroll. */
export function Arc({ flip = false }: { flip?: boolean }) {
  return (
    <div className={`arc${flip ? ' arc--flip' : ''}`} data-fx aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d="M0 100 Q50 -100 100 100" />
      </svg>
      <i />
    </div>
  )
}

/** What a recruiter looks for first, each under a small label. */
function Facts({ c }: { c: Portfolio }) {
  const school = c.education[0]
  const list: [string, string, string?][] = []
  if (school?.degree) list.push(['Degree', school.degree, school.school])
  if (school?.end) list.push(['Graduation', school.end])
  if (c.profile.location) list.push(['Based in', c.profile.location])
  if (c.profile.goals[0]) list.push(['Goal', c.profile.goals[0].replace(/\.$/, '')])
  return (
    <div className="facts">
      <dl>
        {list.map(([label, value, more]) => (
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
  )
}

export function About({ c }: { c: Portfolio }) {
  const p = c.profile
  const [first, ...rest] = p.about
  return (
    <Section id="about" title="About">
      <div className="about">
        <Facts c={c} />
        {/* the first paragraph is the statement, set large; its words light up in reading order as it scrolls in */}
        {first && (
          <p className="about__say" data-fx>
            {first.split(/\s+/).map((word, i, all) => (
              <span key={i} style={{ '--i': (i / all.length).toFixed(3) } as CSSProperties}>
                {word}{' '}
              </span>
            ))}
          </p>
        )}
        <div className="about__more">
          {rest.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </div>
        <div className="about__side">
          {p.goals.length > 0 && (
            <>
              <h3 className="about__label">Goals</h3>
              <ul className="slist">
                {p.goals.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </>
          )}
          {p.interests.length > 0 && (
            <>
              <h3 className="about__label">Interests</h3>
              <p className="sline">{p.interests.flatMap((t, i, all) => [i > 0 && ' ', <span key={t}>{t + (i < all.length - 1 ? ' /' : '')}</span>])}</p>
            </>
          )}
          {c.education.length > 0 && <h3 className="about__label">Education</h3>}
          {c.education.map((e) => (
            <article key={e.id} className="sentry sentry--plain">
              <h4>{e.school}</h4>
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
        </div>
      </div>
    </Section>
  )
}

/**
 * Where the page's scroll may carry the reader (`rails`), experience is a flight path travelled sideways.
 * Otherwise it is a ruled list, read down.
 */
export function Experience({ c, rails }: { c: Portfolio; rails: boolean }) {
  if (rails && c.experience.length > 1)
    return (
      <Section id="experience" title="Experience">
        {(head) => <Flight jobs={c.experience} head={head} />}
      </Section>
    )
  return (
    <Section id="experience" title="Experience">
      {/* a line down the gap between the years and the entries: drawn as far as has been read */}
      <div className="xpline">
        <span className="xpline__track" data-fx="through" data-fx-box=".xpline" aria-hidden="true">
          <i />
        </span>
        <ol className="xp">
          {c.experience.map((e) => (
            <li key={e.id} className="sentry" data-place={e.id}>
              <p className="sentry__when">{span(e.start, e.end)}</p>
              <div>
                <h3>{e.title}</h3>
                <p className="sentry__where">{e.org}</p>
                {e.summary && <p>{e.summary}</p>}
                {e.highlights.length > 0 && (
                  <ul className="slist">
                    {e.highlights.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Section>
  )
}

export function Skills({ c }: { c: Portfolio }) {
  return (
    <Section id="skills" title="Skills">
      <dl className="sskills">
        {c.skills.map((g) => (
          <div key={g.id} data-fx>
            <dt>{g.group}</dt>
            <dd>
              <ul>
                {g.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

export function Contact({ c }: { c: Portfolio }) {
  const email = isEmail(c.contact.email) ? c.contact.email : null
  const links = c.contact.links.filter((l) => isSafeLink(l.url))
  const resume = useResumeLink(c)
  return (
    <Section id="contact" title="Contact">
      <div className="scontact">
        {c.contact.note && <p className="scontact__note">{c.contact.note}</p>}
        {email && (
          <p className="simple__email" style={{ '--letters': email.length } as CSSProperties}>
            <a href={`mailto:${email}`}>{email}</a>
          </p>
        )}
        {(links.length > 0 || resume) && (
          <p className="slinks">
            {/* only where the bar has no room for it (simple.css) */}
            {resume && (
              <a className="scontact__resume" {...resume.link}>
                Resume {!resume.previews && <span aria-hidden="true">↓</span>}
              </a>
            )}
            {links.map((l) => (
              <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer">
                {l.label} <span aria-hidden="true">↗</span>
              </a>
            ))}
          </p>
        )}
      </div>
    </Section>
  )
}

/** The page's last band. The star that set behind the rock in the header comes up again over the page's edge. */
export function Foot({ leave }: { leave: (() => void) | null }) {
  // (a scene that failed on the way has a line of its own at the window's foot, with a way to try again)
  const told = useApp((s) => s.sceneNote !== null)
  return (
    <footer className="simple__foot" data-fx="rise">
      <div className="simple__foot-say">
        {leave ? (
          <>
            <p>The same portfolio is a small star system you can fly through.</p>
            <button type="button" className="slant" onClick={leave}>
              <span>
                Back to the 3D site <i aria-hidden="true">↗</i>
              </span>
            </button>
          </>
        ) : (
          !told && <p>The 3D version could not start in this browser. Everything it holds is on this page.</p>
        )}
      </div>
      <img className="simple__dawn" {...starPicture()} alt="" aria-hidden="true" loading="lazy" />
    </footer>
  )
}
