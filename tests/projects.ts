import { readFileSync } from 'node:fs'
import { defaultProject, normalizePortfolio, PLANET_TYPES, type Project } from '../src/content/schema'

/** The content the site is published with. */
export const published = normalizePortfolio(JSON.parse(readFileSync(new URL('../public/data/portfolio.json', import.meta.url), 'utf8')))

/** `count` made-up projects, unlike each other in everything that shapes the system: name, size, ring and moons. */
export function projects(count: number): Project[] {
  return Array.from({ length: count }, (_, i) => {
    const project = defaultProject(`sample-${i + 1}`, i * 13 + 3)
    project.title = ['Sample', 'A sample with a longer name', 'Sample of the third kind'][i % 3]
    project.category = ['Desktop app', 'Mechanical design', 'Game'][i % 3]
    project.planet.type = PLANET_TYPES[i % PLANET_TYPES.length]
    project.planet.size = 0.6 + ((i * 37) % 11) / 10
    project.planet.ring = i % 5 === 1
    project.planet.moons = i % 4
    return project
  })
}
