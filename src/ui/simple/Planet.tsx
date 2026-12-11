import { useMemo, type CSSProperties } from 'react'
import { LIMITS, type PlanetSpec } from '../../content/schema'
import { resolvePalette } from '../../world/planetMaterial'
import { planetPicture } from './planetPicture'

/**
 * A project's planet: the same type, colours, size, ring and moons as its planet in the 3D system, so a
 * project is recognisable in both views. Its face is a picture of that planet (planetPicture.ts), laid over
 * a flat drawing in the planet's colours: the drawing is what shows until the picture arrives, and all there
 * is for a planet that has no picture yet. `size` is any CSS length; without it the planet is sized in
 * pixels from the project's own planet size.
 */
export function Planet({ spec, scale = 1, size }: { spec: PlanetSpec; scale?: number; size?: string }) {
  const [a, b, c] = useMemo(() => resolvePalette(spec).map((x) => `#${x.getHexString()}`), [spec])
  const k = (spec.size - LIMITS.planetSize.min) / (LIMITS.planetSize.max - LIMITS.planetSize.min)
  const style = { '--d': size ?? `${Math.round((20 + 22 * k) * scale)}px`, '--a': a, '--b': b, '--c': c } as CSSProperties
  const picture = useMemo(() => planetPicture(spec), [spec])
  return (
    <span className="planet" data-type={spec.type} style={style} aria-hidden="true">
      {spec.ring && <span className="planet__ring" />}
      <span className="planet__disc" />
      {picture && <span className="planet__skin" style={picture} />}
      {spec.ring && <span className="planet__ring planet__ring--front" />}
      {Array.from({ length: spec.moons }, (_, i) => (
        <span key={i} className="planet__moon" data-i={i} />
      ))}
    </span>
  )
}
