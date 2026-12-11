import type { CSSProperties } from 'react'
import type { PlanetSpec } from '../../content/schema'
import { assetUrl } from '../../content/load'
import made from './planetPictures.json'

/**
 * What a planet's picture depends on: its type, its seed and its own colours. Its size, ring and moons are
 * drawn round the picture.
 */
export const lookOf = (spec: PlanetSpec) => `${spec.type}/${spec.seed}/${spec.palette.join(',')}`

/**
 * Where this planet's picture is on the sheet of them (tools/art/planeticons.mjs draws the sheet from the 3D
 * scene's own planets). A planet whose look has changed since the sheet was drawn has none.
 */
export function planetPicture(spec: PlanetSpec): CSSProperties | null {
  const cell = made.looks.indexOf(lookOf(spec))
  if (cell < 0) return null
  return { backgroundImage: `url("${assetUrl(made.sheet)}")`, backgroundSize: `${made.looks.length * 100}% 100%`, backgroundPosition: `${made.looks.length > 1 ? (cell / (made.looks.length - 1)) * 100 : 0}% 0` }
}
