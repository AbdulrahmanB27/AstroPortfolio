import { useLayoutEffect, useRef } from 'react'
import { assetUrl } from '../../content/load'
import type { Portfolio } from '../../content/schema'
import { useResumeLink } from '../ResumePreview'

/**
 * The name is the picture: each word on its own line, the last one half as large again, set as large as
 * the room allows whatever the name is. The first line may run as far as the star's arcs; the lines under
 * it must end before the astronaut, so each word is measured against its own room. How far the buttons under
 * the name reach is measured too: where they reach over the ridge's low tail, the header keeps them above it.
 */
function useFittedName(name: string) {
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    const el = heading.current
    const under = el?.parentElement?.querySelector<HTMLElement>('.mast__room')
    if (!el || !under) return
    let fittedFor = ''
    const fit = () => {
      const rooms = [el.clientWidth, under.offsetWidth]
      const key = rooms.join('/')
      if (!rooms[0] || key === fittedFor) return
      el.style.setProperty('--name', '100px')
      const size = Math.min(...[...el.children].map((word, i) => (rooms[i === 0 ? 0 : 1] / (word as HTMLElement).offsetWidth) * 100))
      if (size > 0 && Number.isFinite(size)) el.style.setProperty('--name', `${Math.floor(size)}px`)
      const buttons = [...(el.parentElement?.querySelectorAll<HTMLElement>('.mast__actions > *') ?? [])]
      const reach = Math.max(0, ...buttons.map((b) => b.offsetLeft + b.offsetWidth))
      el.closest<HTMLElement>('.mast')?.style.setProperty('--reach', `${Math.ceil(reach)}px`)
      fittedFor = key
    }
    const again = () => {
      fittedFor = ''
      fit()
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    watch.observe(under)
    // the measurement is only right once the name's face has arrived
    void document.fonts?.ready.then(again)
    return () => watch.disconnect()
  }, [name])
  return heading
}

/** The drawn star, in the size the window needs. The page's foot shows the same picture, so it is fetched once. */
export const starPicture = () => ({
  src: assetUrl('media/site/hero-sun.webp'),
  srcSet: `${assetUrl('media/site/hero-sun-560.webp')} 560w, ${assetUrl('media/site/hero-sun-840.webp')} 840w, ${assetUrl('media/site/hero-sun.webp')} 1200w, ${assetUrl('media/site/hero-sun-1800.webp')} 1800w`,
  // the width it is drawn at: 2.21 times the header's height beside the text, 2.31 times the band's above it
  sizes: '(min-width: 900px) clamp(1015px, 117vh, 1368px), clamp(508px, 78.5vh, 831px)',
  width: 1200,
  height: 1200,
})

/**
 * The orbit round the last word of the name, in two halves so the word can stand between them. Drawn in the
 * word's measure: 100 units are its width. An ellipse 115 long and 8 deep, leaning 8 degrees, from a tip
 * left of the word to a small body past its end.
 */
function Ring({ near = false }: { near?: boolean }) {
  return (
    <svg className={`mast__ring mast__ring--${near ? 'near' : 'far'}`} viewBox="-14 -14 128 28">
      <path d={`M-5.9 8 A57.5 4 -8 0 ${near ? 0 : 1} 107.9 -8`} />
      {near && <circle cx="107.9" cy="-8" r="1.35" />}
    </svg>
  )
}

/**
 * The header: the name, what to do next, and a drawing of the place the 3D site opens on. The star is an ink
 * drawing; the ridge and the astronaut on it are one picture, two drawings laid together once
 * (tools/art/hero.mjs, tools/art/drawn/); the arcs are two circles of SVG. Nothing is drawn in 3D.
 */
export function Hero({ c, onProjects }: { c: Portfolio; onProjects: () => void }) {
  const p = c.profile
  const heading = useFittedName(p.name)
  const words = p.name.split(/\s+/)
  const resume = useResumeLink(c)
  return (
    <header className="mast" data-fx="top">
      <div className="mast__art" aria-hidden="true">
        <img className="mast__sun" {...starPicture()} alt="" />
        <svg className="mast__arcs" viewBox="-150 -150 300 300">
          <circle r="126" />
          <circle className="is-dotted" r="144" />
          <circle className="is-body" cx="-92.7" cy="-70.5" r="0.95" />
        </svg>
        <i className="mast__foot" />
        <img
          className="mast__ground"
          src={assetUrl('media/site/hero-ground.webp')}
          srcSet={`${assetUrl('media/site/hero-ground-1000.webp')} 1000w, ${assetUrl('media/site/hero-ground-1500.webp')} 1500w, ${assetUrl('media/site/hero-ground.webp')} 2200w`}
          // 2.32 times the header's height beside the text, 2.43 times the band's above it
          sizes="(min-width: 900px) clamp(1066px, 123vh, 1437px), clamp(606px, 97vh, 970px)"
          alt=""
          width={2200}
          height={653}
        />
      </div>

      <div className="mast__id">
        <h1 ref={heading} aria-label={p.name}>
          {words.map((word, i) => {
            const last = i === words.length - 1
            return (
              <span key={i} aria-hidden="true">
                {last && <Ring />}
                {word}
                {last && <Ring near />}
              </span>
            )
          })}
        </h1>
        <i className="mast__room" />
        <div className="mast__say">
          <p className="mast__role">
            {/* each part of it is its own piece, so a line breaks between two of them and never inside one */}
            <span>
              {p.role.split(/\s*·\s*/).flatMap((part, i) => [i > 0 && ' ', <em key={part}>{part}</em>])}
            </span>
          </p>
          {p.tagline && <p className="mast__tagline">{p.tagline}</p>}
          <div className="mast__actions">
            {resume && (
              <a className="slant slant--solid" {...resume.link}>
                <span>Resume</span>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  {/* a page where the resume opens on the site, an arrow down where it downloads */}
                  <path d={resume.previews ? 'M4 1.9h5.3l2.9 2.9v9.3H4zM9.1 2v3h3M6.2 8.3h3.8M6.2 10.9h3.8' : 'M8 2v8.4M4.4 6.9 8 10.4l3.6-3.5M3.4 13.6h9.2'} />
                </svg>
              </a>
            )}
            {c.projects.length > 0 && (
              <button type="button" className="slant" onClick={onProjects}>
                <span>Explore projects</span>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M2 8h11.4M9.4 4l4 4-4 4" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
