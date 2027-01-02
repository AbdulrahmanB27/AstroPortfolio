import { useApp } from '../state/store'
import { isSafeLink } from '../content/schema'

const real = (t: string) => !/^placeholder/i.test(t.trim())
const span = (...dates: string[]) => dates.filter(Boolean).join(' – ')
/** An address as it is read on paper. */
const written = (url: string) => url.replace(/^(https?:\/\/(www\.)?|mailto:)/i, '').replace(/\/$/, '')

function Address({ url }: { url: string }) {
  return <a href={url}>{written(url)}</a>
}

/**
 * Hidden on screen. What paper gets, from the 3D site and the one-page view alike: the whole portfolio as plain
 * text. It is a page of its own, so nothing on it depends on how far the visitor had scrolled or what was open.
 */
export function PrintPage() {
  const c = useApp((s) => s.content)
  if (!c) return null
  const { profile } = c
  const projects = c.projects.filter((p) => !p.placeholder)
  const links = c.contact.links.filter((l) => isSafeLink(l.url))
  return (
    <article className="print">
      <header>
        <h1>{profile.name}</h1>
        <p className="print__role">{profile.role}</p>
        {profile.tagline && <p>{profile.tagline}</p>}
        <ul className="print__contact">
          {profile.location && <li>{profile.location}</li>}
          {c.contact.email && (
            <li>
              <Address url={`mailto:${c.contact.email}`} />
            </li>
          )}
          {links.map((l) => (
            <li key={l.id}>
              <Address url={l.url} />
            </li>
          ))}
        </ul>
      </header>

      {projects.length > 0 && <h2>Projects</h2>}
      {projects.map((p) => (
        <section key={p.id}>
          <h3>
            {p.title}
            <span>{[p.category, p.year, p.role].filter(Boolean).join(' · ')}</span>
          </h3>
          <p className="print__lead">{p.summary}</p>
          {p.description.map((t) => (
            <p key={t}>{t}</p>
          ))}
          {p.tags.length > 0 && <p className="print__small">{p.tags.join(', ')}</p>}
          {p.links.filter((l) => isSafeLink(l.url)).map((l) => (
            <p key={l.url} className="print__small">
              {l.label}: <Address url={l.url} />
            </p>
          ))}
        </section>
      ))}

      {profile.about.length > 0 && <h2>About</h2>}
      {profile.about.map((t) => (
        <p key={t}>{t}</p>
      ))}
      {profile.goals.length > 0 && (
        <p>
          <strong>Goals:</strong> {profile.goals.join(' ')}
        </p>
      )}
      {profile.interests.length > 0 && (
        <p>
          <strong>Interests:</strong> {profile.interests.join(', ')}
        </p>
      )}

      {c.education.length > 0 && <h2>Education</h2>}
      {c.education.map((e) => (
        <section key={e.id}>
          <h3>
            {e.school}
            <span>{span(e.start, e.end)}</span>
          </h3>
          <p>{e.degree}</p>
          {e.details.filter(real).map((t) => (
            <p key={t}>{t}</p>
          ))}
        </section>
      ))}

      {c.experience.length > 0 && <h2>Experience</h2>}
      {c.experience.map((e) => (
        <section key={e.id}>
          <h3>
            {[e.title, e.org].filter(Boolean).join(', ')}
            <span>{span(e.start, e.end)}</span>
          </h3>
          {e.summary && <p>{e.summary}</p>}
          {e.highlights.length > 0 && (
            <ul>
              {e.highlights.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {c.skills.length > 0 && <h2>Skills</h2>}
      {c.skills.map((g) => (
        <p key={g.id}>
          <strong>{g.group}:</strong> {g.items.join(', ')}
        </p>
      ))}
    </article>
  )
}
