import type { CSSProperties } from 'react'

/** Where each entry of a held scene is up, as lengths of the scene's track: nothing to see, read by useKeptPlace. */
export function Stops({ names }: { names: string[] }) {
  return names.map((name, i) => <i key={name} className="stop" data-place={name} style={{ '--k': i } as CSSProperties} aria-hidden="true" />)
}
