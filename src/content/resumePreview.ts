import { useEffect, useState } from 'react'
import { siteUrl } from './load'
import { isSafeAsset } from './schema'

/** One page of the resume as a picture (tools/art/resume.mjs makes them from the PDF). */
export interface ResumePage {
  src: string
  width: number
  height: number
}

const asked = new Map<string, Promise<ResumePage[] | null>>()

/**
 * The pictures of this PDF's pages, if they have been made: a note beside the PDF lists them. Only a PDF
 * inside the site has one. Without it the resume is a download and nothing more.
 */
export function resumePages(pdf: string): Promise<ResumePage[] | null> {
  const path = pdf.replace(/^\.?\//, '')
  if (!isSafeAsset(path) || /^https:/i.test(path) || !/\.pdf$/i.test(path)) return Promise.resolve(null)
  let pages = asked.get(path)
  if (!pages) {
    pages = fetch(siteUrl(path.replace(/\.pdf$/i, '.preview.json')))
      .then((answer) => (answer.ok ? answer.json() : null))
      .then((note: { pdf?: unknown; pages?: unknown } | null) => {
        if (!note || note.pdf !== path || !Array.isArray(note.pages)) return null
        const listed = (note.pages as Partial<ResumePage>[]).filter((p): p is ResumePage => typeof p?.src === 'string' && isSafeAsset(p.src) && Number(p.width) > 0 && Number(p.height) > 0)
        return listed.length > 0 && listed.length === note.pages.length ? listed : null
      })
      .catch(() => null)
    asked.set(path, pages)
  }
  return pages
}

export function useResumePages(pdf: string | undefined) {
  // undefined while checking the manifest, null once we know the PDF has no preview.
  const [pages, setPages] = useState<ResumePage[] | null>()
  useEffect(() => {
    let current = true
    setPages(undefined)
    if (pdf) void resumePages(pdf).then((found) => current && setPages(found))
    return () => {
      current = false
    }
  }, [pdf])
  return pages
}
