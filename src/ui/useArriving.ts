import { useEffect, useState } from 'react'
import { useApp } from '../state/store'

let arrived = false

/**
 * True until the visit has come to its first place. The name is on the screen from the first paint, so a visit
 * that begins in the system view must go on showing it there and not fade it out and in.
 */
export function useArriving() {
  const there = useApp((s) => !s.busy && s.mode !== 'boot' && s.mode !== 'intro')
  const [arriving, setArriving] = useState(!arrived)
  useEffect(() => {
    if (!there) return
    arrived = true
    setArriving(false)
  }, [there])
  return arriving
}
