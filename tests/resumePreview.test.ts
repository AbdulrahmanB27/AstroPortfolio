import { describe, expect, test, vi } from 'vitest'

const PDF = 'resume/A_Resume.pdf'
const page = { src: 'resume/A_Resume.page1.webp', width: 1700, height: 2200 }

/** The module as a visitor's browser has it, fresh, with `answer` as what the site sends for the note. */
async function visit(answer: () => Promise<unknown>) {
  vi.resetModules()
  const asked = vi.fn(answer)
  vi.stubGlobal('fetch', asked)
  const { resumePages } = await import('../src/content/resumePreview')
  return { resumePages, asked }
}
const note = (body: unknown) => () => Promise.resolve({ ok: true, json: () => Promise.resolve(body) })

describe('resumePages', () => {
  test('lists the pages of a PDF that has been made into pictures, and asks for the list once', async () => {
    const { resumePages, asked } = await visit(note({ pdf: PDF, pages: [page] }))
    expect(await resumePages(PDF)).toEqual([page])
    expect(await resumePages(`./${PDF}`)).toEqual([page])
    expect(asked).toHaveBeenCalledTimes(1)
    expect(asked).toHaveBeenCalledWith('https://site.test/folder/resume/A_Resume.preview.json')
  })

  test.each(['', 'https://elsewhere.test/a.pdf', '../a.pdf', 'resume/a.docx'])('asks for nothing when the resume is "%s"', async (pdf) => {
    const { resumePages, asked } = await visit(note({ pdf, pages: [page] }))
    expect(await resumePages(pdf)).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  const unusable: [string, unknown][] = [
    ['is empty', null],
    ['is of another PDF', { pdf: 'resume/Another.pdf', pages: [page] }],
    ['has no pages', { pdf: PDF, pages: [] }],
    ['has pages that are not a list', { pdf: PDF, pages: 'one' }],
    ['has a page outside the site', { pdf: PDF, pages: [page, { ...page, src: '../x.webp' }] }],
    ['has a page without a size', { pdf: PDF, pages: [page, { src: page.src }] }],
    ['has a page that is nothing', { pdf: PDF, pages: [page, null] }],
  ]
  test.each(unusable)('offers the download alone when the note %s', async (_, body) => {
    const { resumePages } = await visit(note(body))
    expect(await resumePages(PDF)).toBeNull()
  })

  test('offers the download alone when the note is missing or cannot be read', async () => {
    const missing = await visit(() => Promise.resolve({ ok: false, json: () => Promise.reject(new Error('not JSON')) }))
    expect(await missing.resumePages(PDF)).toBeNull()
    const offline = await visit(() => Promise.reject(new Error('offline')))
    expect(await offline.resumePages(PDF)).toBeNull()
  })
})
