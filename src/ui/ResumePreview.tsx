import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { useApp } from '../state/store'
import { director } from '../state/director'
import { assetUrl } from '../content/load'
import { isSafeAsset, type Portfolio } from '../content/schema'
import { useResumePages } from '../content/resumePreview'

/** Windows a whole page cannot be read in (the same width as in ui.css). */
const NARROW = '(max-width: 700px)'

/**
 * What a link to the resume does. Where the PDF's pages have been made into pictures it opens them on the
 * site, with the download beside them; a click with a modifier key still goes to the PDF itself. Without
 * the pictures it downloads the PDF, as a plain link would.
 */
export function useResumeLink(c: Portfolio) {
  const pdf = isSafeAsset(c.resume.pdf) ? assetUrl(c.resume.pdf) : null
  const previews = useResumePages(pdf ? c.resume.pdf : undefined) !== null
  if (!pdf) return null
  const open = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    director.setResume(true)
  }
  const link = { href: pdf, target: '_blank', rel: 'noopener noreferrer' }
  return { previews, link: previews ? { ...link, onClick: open } : { ...link, download: true } }
}

/**
 * The resume, page by page, over whatever is open. Escape, Close or a click beside the page puts it away. Where
 * the window is too narrow to read a whole page in, a tap on the page shows it at its reading size, with the
 * place that was tapped in the middle, and another tap shows it whole again.
 */
export function ResumePreview() {
  const open = useApp((s) => s.resumeOpen)
  const c = useApp((s) => s.content)
  const pages = useResumePages(c?.resume.pdf)
  const dialog = useRef<HTMLDialogElement>(null)
  // the pictures are fetched the first time they are asked for, and kept
  const [wanted, setWanted] = useState(false)
  const [large, setLarge] = useState(false)
  const tapped = useRef({ x: 0, y: 0 })

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) {
      setWanted(true)
      el.showModal()
    } else if (!open && el.open) el.close()
    if (!open) setLarge(false)
  }, [open, pages])

  useLayoutEffect(() => {
    const el = dialog.current
    const page = el?.querySelector('img')
    if (!el || !page || !large) return
    const box = page.getBoundingClientRect()
    el.scrollLeft += box.left + box.width * tapped.current.x - el.clientWidth / 2
    el.scrollTop += box.top + box.height * tapped.current.y - el.clientHeight / 2
  }, [large])

  if (!c || !isSafeAsset(c.resume.pdf)) return null
  const close = () => director.setResume(false)
  const resize = (e: MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    // (the line that says so stands for the head of the page)
    tapped.current = e.currentTarget.tagName === 'IMG' ? { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height } : { x: 0, y: 0 }
    setLarge(!large)
  }
  return (
    <dialog
      ref={dialog}
      className={`resumeview${large ? ' is-large' : ''}`}
      aria-label="Resume"
      onClose={close}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="resumeview__bar">
        <h2>Resume</h2>
        <a className="btn btn--primary" href={assetUrl(c.resume.pdf)} download>
          Download PDF
        </a>
        <button type="button" className="btn" onClick={close}>
          Close
        </button>
      </div>
      {pages && (
        <button type="button" className="resumeview__size" onClick={resize}>
          {large ? 'Tap the page to see it whole' : 'Tap the page to read it'}
        </button>
      )}
      <div className="resumeview__pages" onClick={(e) => e.target === e.currentTarget && close()}>
        {!pages && <p role="status">{pages === undefined ? 'Loading preview…' : 'Preview unavailable. You can download the PDF above.'}</p>}
        {wanted &&
          pages?.map((page, i) => (
            <img
              key={page.src}
              src={assetUrl(page.src)}
              width={page.width}
              height={page.height}
              onClick={(e) => window.matchMedia(NARROW).matches && resize(e)}
              alt={`Resume of ${c.profile.name}${pages.length > 1 ? `, page ${i + 1} of ${pages.length}` : ''}. The PDF holds the same page as text.`}
            />
          ))}
      </div>
    </dialog>
  )
}
