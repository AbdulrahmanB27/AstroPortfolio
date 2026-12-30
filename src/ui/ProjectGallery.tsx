import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { assetUrl } from '../content/load'
import type { MediaItem } from '../content/schema'
import { wantsLightGround } from './pictureGround'
import './gallery.css'

/** The same pictures in both views. The probe's distant preview leaves the first tap to useReading. */
export function ProjectGallery({ media, title, probe = false, preview = false }: { media: MediaItem[]; title: string; probe?: boolean; preview?: boolean }) {
  const [index, setIndex] = useState(0)
  const [light, setLight] = useState('')
  const [expanded, setExpanded] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const press = useRef<{ x: number; y: number } | null>(null)
  const tapped = useRef(false)
  const count = media.length
  const current = media[index] ?? media[0]
  const step = (by: number) => setIndex((n) => (n + by + count) % count)

  useLayoutEffect(() => {
    if (expanded) dialog.current?.showModal()
  }, [expanded])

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
  const picture = (
    <img {...image} className={probe ? undefined : 'pcard__image'} loading="lazy" onLoad={(e) => setLight(wantsLightGround(e.currentTarget) ? current.src : '')} />
  )
  const caption = (
    <span className="gallery__caption" aria-live="polite" aria-atomic="true">
      {current.caption}
      {count > 1 && <span>{current.caption && ' · '}{index + 1} / {count}</span>}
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
      {preview ? picture : (
        <button
          className="gallery__expand"
          type="button"
          aria-label={'Enlarge image of ' + title}
          aria-haspopup="dialog"
          {...swipe}
          onClick={() => setExpanded(true)}
        >
          {picture}
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5" />
          </svg>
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
