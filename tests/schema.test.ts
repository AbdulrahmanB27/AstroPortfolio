import { describe, expect, test } from 'vitest'
import { defaultProject, emptyPortfolio, hasErrors, isSafeAsset, isSafeLink, LIMITS, normalizePortfolio, serializePortfolio, slugify, uniqueId, validatePortfolio, type Portfolio } from '../src/content/schema'

const sound = (): Portfolio => {
  const p = emptyPortfolio()
  p.profile.name = 'A name'
  p.projects = [defaultProject('first', 1), defaultProject('second', 2)]
  return p
}
const faults = (p: Portfolio) => validatePortfolio(p).filter((i) => i.level === 'error').map((i) => i.path)

describe('normalizePortfolio', () => {
  const junk: [string, unknown][] = [
    ['nothing', undefined],
    ['null', null],
    ['a number', 42],
    ['text', 'portfolio'],
    ['a list', [1, 2, 3]],
    ['an empty object', {}],
    ['lists that are not lists', { projects: 'none', skills: 7, education: {}, experience: null, contact: { links: 'x' } }],
    ['entries of the wrong kind', { projects: [null, 3, 'x', {}, { planet: 'big', media: [1], links: [null], tags: [null, 4] }], skills: [null, { items: 'x' }] }],
    ['a broken profile and settings', { profile: { about: 5, goals: [{}] }, site: { settings: { grid: [], orbitSpeed: 'fast' } } }],
  ]
  test.each(junk)('makes a whole document of %s, the same one every time', (_, input) => {
    const once = normalizePortfolio(input)
    expect(Object.keys(once).sort()).toEqual(Object.keys(emptyPortfolio()).sort())
    expect(normalizePortfolio(once)).toEqual(once)
    expect(() => validatePortfolio(once)).not.toThrow()
  })

  test('keeps numbers within their limits', () => {
    const wild = (planet: object) => normalizePortfolio({ projects: [{ planet }] }).projects[0].planet
    expect(wild({ size: 99, moons: 99 })).toMatchObject({ size: LIMITS.planetSize.max, moons: LIMITS.moons.max })
    expect(wild({ size: -1, moons: -1 })).toMatchObject({ size: LIMITS.planetSize.min, moons: LIMITS.moons.min })
    expect(wild({ size: NaN, moons: Infinity, orbit: NaN, phase: 'x' })).toMatchObject({ size: 1, moons: 0, orbit: null, phase: null })
    for (const phase of [-3.25, -0.1, 0, 0.5, 1, 7.75]) {
      const kept = wild({ phase }).phase!
      expect(kept).toBeGreaterThanOrEqual(0)
      expect(kept).toBeLessThan(1)
    }
  })

  test('an unknown planet or kind of link becomes a known one', () => {
    const [project] = normalizePortfolio({ projects: [{ planet: { type: 'cheese' }, links: [{ label: 'x', url: 'https://a.test', kind: 'portal' }] }] }).projects
    expect(project.planet.type).toBe('rock')
    expect(project.links[0].kind).toBe('other')
  })

  test('what the studio exports reads back the same', () => {
    const text = serializePortfolio(sound())
    expect(serializePortfolio(normalizePortfolio(JSON.parse(text)))).toBe(text)
  })
})

describe('validatePortfolio', () => {
  test('finds nothing wrong with a sound document', () => expect(faults(sound())).toEqual([]))

  const broken: [string, string, (p: Portfolio) => void][] = [
    ['no name', 'profile.name', (p) => (p.profile.name = '')],
    ['an address that is not one', 'contact.email', (p) => (p.contact.email = 'not an address')],
    ['a link that runs code', 'contact.links[0].url', (p) => p.contact.links.push({ id: 'a', label: 'A', url: 'javascript:alert(1)' })],
    ['a resume outside the site', 'resume.pdf', (p) => (p.resume.pdf = '../secret.pdf')],
    ['two projects with one id', 'projects[1].id', (p) => (p.projects[1].id = 'first')],
    ['an id with spaces', 'projects[0].id', (p) => (p.projects[0].id = 'My Project')],
    ['a project without a title', 'projects[0].title', (p) => (p.projects[0].title = '')],
    ['a mail link on a project', 'projects[0].links[0].url', (p) => p.projects[0].links.push({ label: 'A', url: 'mailto:a@b.test', kind: 'live' })],
    ['a picture from a page address', 'projects[0].media[0].src', (p) => p.projects[0].media.push({ src: 'data:image/png;base64,AA', alt: 'a', caption: '' })],
    ['a colour that is not one', 'projects[0].planet.palette[0]', (p) => (p.projects[0].planet.palette = ['red'])],
    ['a lane that does not exist', 'projects[0].planet.orbit', (p) => (p.projects[0].planet.orbit = LIMITS.orbit.max + 1)],
  ]
  test.each(broken)('reports %s', (_, path, spoil) => {
    const p = sound()
    spoil(p)
    expect(faults(p)).toEqual([path])
    expect(hasErrors(validatePortfolio(p))).toBe(true)
  })

  test('an entry still marked as a placeholder is a warning, not an error', () => {
    const p = sound()
    p.projects[0].placeholder = true
    expect(faults(p)).toEqual([])
    expect(validatePortfolio(p).some((i) => i.path === 'projects[0]')).toBe(true)
  })
})

describe('addresses and ids', () => {
  test.each(['https://a.test', 'http://a.test/x?y=1', 'mailto:a@b.test'])('%s is a safe link', (url) => expect(isSafeLink(url)).toBe(true))
  test.each(['', 'a.test', '/x', 'javascript:alert(1)', 'data:text/html,x', 'file:///c:/x', 'mailto:nobody'])('"%s" is not', (url) => expect(isSafeLink(url)).toBe(false))
  test.each(['media/a.webp', './media/a.webp', '/media/a.webp', 'https://a.test/a.webp'])('%s is a safe file', (src) => expect(isSafeAsset(src)).toBe(true))
  test.each(['', '../a.webp', 'media/../../a', 'media//a', '//a.test/a.webp', 'media\\a.webp', 'http://a.test/a.webp', 'javascript:x', 'blob:x'])('"%s" is not', (src) => expect(isSafeAsset(src)).toBe(false))

  test('an id is lowercase letters, digits and dashes, and never one that is taken', () => {
    expect(slugify('  Crème Brûlée: 2nd  Edition! ')).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    const taken: string[] = []
    for (let i = 0; i < 5; i++) taken.push(uniqueId('New project', taken))
    expect(new Set(taken).size).toBe(5)
    expect(uniqueId('???', [])).not.toBe('')
  })
})
