import { useEffect, useRef } from 'react'
import { closeLayer, openedLayer, openLayer } from '../state/places'

/** A picture shown large is a step the visitor took: Back puts it away, and leaves the page under it open. */
export function useBackCloses(open: boolean, close: () => void) {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!open) return
    openLayer('picture')
    const onPop = () => void (openedLayer() === null && latest.current())
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      closeLayer()
    }
  }, [open])
}
