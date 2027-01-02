import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { assetUrl } from '../content/load'
import type { MediaItem } from '../content/schema'
import { wantsLightGround } from './pictureGround'
import { useBackCloses } from './useBackCloses'
import './gallery.css'

/** The probe's frame takes the first picture's shape, within these bounds. */
const WIDEST = 1.8
const TALLEST = 1.15
/** How long, in ms, a display has to have been in view before its text is being read. */
const BEING_READ = 600

/** The same pictures in both views. The probe's distant preview leaves the first tap to useReading. `shown` says that the probe has arrived. */
export function ProjectGallery({ media, title, probe = false, preview = false, shown = false }: { media: MediaItem[]; title: string; probe?: boolean; preview?: boolean; shown?: boolean }) {
  const [index, setIndex] = useState(0)
  const [light, setLight] = useState('')
  /** Width over height of each picture that has loaded, by its file. */
  const [shapes, setShapes] = useState<Record<string, number>>({})
  const [frame, setFrame] = useState(1.6)
  const beingRead = useRef(false)
  const [expanded, setExpanded] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const press = useRef<{ x: number; y: number } | null>(null)
  const tapped = useRef(false)
  const count = media.length
  const current = media[index] ?? media[0]
  const step = (by: number) => setIndex((n) => (n + by + count) % count)

  useEffect(() => {
    if (!shown) return
    const timer = window.setTimeout(() => (beingRead.current = true), BEING_READ)
    return () => window.clearTimeout(timer)
  }, [shown])
  useLayoutEffect(() => {
    if (expanded) dialog.current?.showModal()
  }, [expanded])
  useBackCloses(expanded, () => dialog.current?.close())

  const swipe = {
    onPointerDown(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0) return
      if (count < 2) return
      press.current = { x: e.clientX, y: e.clientY }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerCancel() {
      press.current = null
    },
    onPointerUp(e: PointerEvent) {
      if (!press.current || !e.isPrimary) return
      const dx = e.clientX - press.current.x
      const dy = e.clientY - press.current.y
      press.current = null
      if (Math.abs(dx) > Math.max(32, Math.abs(dy) * 1.5)) {
        tapped.current = false
        step(dx < 0 ? 1 : -1)
      }
    },
  }
  const onKey = (e: KeyboardEvent) => {
    // The dialog owns Escape. Do not let it close the simple view or zoom the display back out.
    if (expanded) e.stopPropagation()
    if (count < 2 || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
    e.preventDefault()
    step(e.key === 'ArrowLeft' ? -1 : 1)
  }

  const image = {
    src: assetUrl(current.src),
    alt: current.alt,
    draggable: false,
    'data-ground': light === current.src ? 'light' : undefined,
  }
  const loaded = (img: HTMLImageElement) => {
    setLight(wantsLightGround(img) ? current.src : '')
    if (!probe || !img.naturalHeight) return
    const shape = img.naturalWidth / img.naturalHeight
    setShapes((s) => ({ ...s, [current.src]: shape }))
    if (index === 0 && !beingRead.current) setFrame(Math.min(WIDEST, Math.max(TALLEST, shape)))
  }
  const picture = <img {...image} className={probe ? undefined : 'pcard__image'} loading="lazy" onLoad={(e) => loaded(e.currentTarget)} />
  const enlarge = (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5" />
    </svg>
  )
  // On the probe the frame keeps one shape, so stepping through the pictures moves nothing, and each picture stands
  // in it whole with its own edge: no bars are drawn beside one of another shape. A first picture that comes late, on
  // a slow connection, no longer shapes the frame: it would move the text under the reader.
  const framed = (content: ReactNode) =>
    probe ? (
      <span className="gallery__frame" style={{ '--frame': frame, '--picture': shapes[current.src] ?? frame } as CSSProperties}>
        <span className="gallery__picture">{content}</span>
      </span>
    ) : (
      content
    )
  const caption = (
    <span className="gallery__caption" aria-live="polite" aria-atomic="true">
      {current.caption.replaceAll(' · ', '\u00a0· ')}
      {count > 1 && <>{current.caption && '\u00a0· '}<span>{index + 1} / {count}</span></>}
    </span>
  )
  const controls = count > 1 ? (
    <div className="gallery__controls">
      <button type="button" aria-label="Previous image" onClick={() => step(-1)}>‹</button>
      {caption}
      <button type="button" aria-label="Next image" onClick={() => step(1)}>›</button>
    </div>
  ) : current.caption ? caption : null
  return (
    <figure
      className={probe ? 'gallery project__media' : 'gallery'}
      aria-label={title + ' images'}
      onKeyDown={onKey}
      // A phone can dispatch the zoom tap's click to a new button under the finger. Only a press
      // that started on the open gallery may operate it. Keyboard activation has no pointer press.
      onPointerDownCapture={() => { tapped.current = !preview }}
      onClickCapture={(e) => {
        if (e.detail && !tapped.current) e.stopPropagation()
        tapped.current = false
      }}
    >
      {preview ? framed(picture) : (
        <button
          className="gallery__expand"
          type="button"
          aria-label={'Enlarge image of ' + title}
          aria-haspopup="dialog"
          {...swipe}
          onClick={() => setExpanded(true)}
        >
          {framed(
            <>
              {picture}
              {enlarge}
            </>,
          )}
        </button>
      )}
      {preview ? caption : controls}
      {expanded && createPortal(
        <dialog ref={dialog} className="gallery__viewer" aria-label={title + ' images'} onClose={() => setExpanded(false)} onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}>
          <header>
            <strong>{title}</strong>
            <button type="button" className="btn" onClick={() => dialog.current?.close()}>Close</button>
          </header>
          <img {...image} {...swipe} />
          {controls}
        </dialog>,
        document.body,
      )}
    </figure>
  )
}
