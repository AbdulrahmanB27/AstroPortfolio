import { normalizePortfolio, type Portfolio } from '../content/schema'
import { downloadJson, sameContent, type Draft } from './draft'

/** Where the two differ, a section to a line; for projects, which ones. */
function differences(draft: Portfolio, published: Portfolio, names: Record<string, string>): string[] {
  return (Object.keys(names) as (keyof Portfolio)[]).flatMap((key) => {
    if (sameContent(draft[key], published[key])) return []
    if (key !== 'projects') return [names[key]]
    const ids = new Set([...draft.projects, ...published.projects].map((project) => project.id))
    const changed = [...ids].flatMap((id) => {
      const [mine, theirs] = [draft, published].map(({ projects }) => projects.find((project) => project.id === id))
      if (sameContent(mine, theirs)) return []
      return [`${(mine ?? theirs)!.title}${!mine ? ' (not in the draft)' : !theirs ? ' (only in the draft)' : ''}`]
    })
    return [`${names[key]}: ${changed.length ? changed.join(', ') : 'their order'}`]
  })
}

/** Shown instead of the editor while a draft is older than what is published: nothing is lost before a choice. */
export function StaleDraft({ draft, published, names, onKeep, onLoad }: {
  draft: Draft; published: Portfolio; names: Record<string, string>; onKeep: () => void; onLoad: () => void
}) {
  return <section className="panel load-panel stale-draft" aria-labelledby="stale-heading">
    <h2 id="stale-heading">Your draft may hide newer content</h2>
    <p>
      {draft.base
        ? 'The published content has changed since you started this draft.'
        : 'This draft was saved before the studio kept track of changes, so the published content may be newer.'}
      {' '}If you export the draft as it is, it replaces whatever was published in the meantime.
    </p>
    <p>Draft last edited <time dateTime={draft.savedAt}>{new Date(draft.savedAt).toLocaleString()}</time>. The two differ in:</p>
    <ul>{differences(normalizePortfolio(draft.data), published, names).map((line) => <li key={line}>{line}</li>)}</ul>
    <div className="actions">
      <button type="button" onClick={onKeep}>Keep my draft</button>
      <button type="button" onClick={onLoad}>Load the published version</button>
      <button type="button" onClick={() => downloadJson(draft.data, 'portfolio-draft.json')}>Download the draft</button>
    </div>
    <p className="muted">Loading the published version deletes the draft from this browser. Download it first if you may want it back.</p>
  </section>
}
