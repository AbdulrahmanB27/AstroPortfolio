import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { validatePortfolio } from '../src/content/schema'
import { lookOf } from '../src/ui/simple/planetPicture'
import planetPictures from '../src/ui/simple/planetPictures.json'
import { published } from './projects'

const site = fileURLToPath(new URL('../public/', import.meta.url))
const isRemote = (src: string) => /^https?:/i.test(src)
const media = published.projects.flatMap((p) => p.media)
const files = [...media.map((m) => m.src), published.resume.pdf].filter((src) => src && !isRemote(src))

/** Whether the file is there under exactly this name: GitHub Pages tells capitals apart, Windows does not. */
function exists(path: string) {
  let folder = site
  for (const part of path.replace(/^\.?\//, '').replace(/\?.*$/, '').split('/')) {
    if (!readdirSync(folder).includes(part)) return false
    folder = join(folder, part)
  }
  return statSync(folder).isFile() && statSync(folder).size > 0
}

/** Every text in the document, with where it stands. */
function texts(value: unknown, at = ''): [string, string][] {
  if (typeof value === 'string') return [[at, value]]
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, inner]) => texts(inner, at ? `${at}.${key}` : key))
}

describe('the published content', () => {
  test('has no errors', () => expect(validatePortfolio(published).filter((i) => i.level === 'error')).toEqual([]))

  test('names the person, and has projects', () => {
    expect(published.profile.name).not.toBe('')
    expect(published.projects.length).toBeGreaterThan(0)
  })

  test('every file it names is on the site', () => expect(files.filter((src) => !exists(src))).toEqual([]))

  test('every link is https', () => {
    const links = [...published.projects.flatMap((p) => p.links), ...published.contact.links].map((l) => l.url)
    expect([...links, ...media.map((m) => m.src).filter(isRemote)].filter((url) => !url.startsWith('https://') && !url.startsWith('mailto:'))).toEqual([])
  })

  test('nothing is a placeholder', () => {
    const filler = /lorem|ipsum|\bto-?do\b|\btbd\b|\btba\b|placeholder|example\.(com|org)|your[ .-]?(name|email|title|text)|new project|\bxxx/i
    expect(texts(published).filter(([, text]) => filler.test(text))).toEqual([])
    const marked = [published.profile, ...published.education, ...published.experience, ...published.skills, ...published.projects].filter((entry) => entry.placeholder)
    expect(marked).toEqual([])
  })

  test('no id, link or picture is given twice in one place', () => {
    const twice = (all: string[]) => all.filter((one, i) => all.indexOf(one) !== i)
    for (const list of [published.projects, published.experience, published.education, published.skills, published.contact.links]) expect(twice(list.map((entry) => entry.id))).toEqual([])
    for (const p of published.projects) {
      expect(twice(p.links.map((l) => l.url))).toEqual([])
      expect(twice(p.media.map((m) => m.src))).toEqual([])
    }
  })

  test('every picture is described in words', () => expect(media.filter((m) => !m.alt).map((m) => m.src)).toEqual([]))

  test("every project's planet has its picture on the one-page view (tools/art/planeticons.mjs)", () => {
    expect(published.projects.filter((p) => !planetPictures.looks.includes(lookOf(p.planet))).map((p) => p.id)).toEqual([])
    expect(exists(planetPictures.sheet)).toBe(true)
  })

  test.skipIf(!published.resume.pdf || isRemote(published.resume.pdf))('the resume shown on the site is the resume in the PDF', () => {
    const pdf = readFileSync(join(site, published.resume.pdf))
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    const note = JSON.parse(readFileSync(join(site, published.resume.pdf.replace(/\.pdf$/i, '.preview.json')), 'utf8'))
    expect(note.pdf).toBe(published.resume.pdf)
    expect(note.sha256).toBe(createHash('sha256').update(pdf).digest('hex'))
    expect(note.pages.length).toBeGreaterThan(0)
    expect(note.pages.filter((page: { src: string }) => !exists(page.src))).toEqual([])
  })
})
