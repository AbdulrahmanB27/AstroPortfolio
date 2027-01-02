import { NOT_LOADED, page } from '../ui/firstScreen'
import { director } from './director'
import { app } from './store'

/** A scene that has not come a step further for this long is stuck. A slow line that still brings something is not. */
const STUCK = 20000
const LOOK = 1000

/**
 * Never leaves a visitor in front of a loading screen that is not loading: they get the plain page instead, or, if
 * it is the content itself that does not come, the page's own words.
 */
export function watchLoading() {
  let since = performance.now()
  let looked = since
  const id = window.setInterval(() => {
    const st = app()
    const now = performance.now()
    // (a computer that slept, or a tab nobody looked at, has not been waiting)
    const watched = !document.hidden && now - looked < 5 * LOOK
    const waiting = watched && (!st.content || (!st.simple && (!st.sceneReady || st.held)))
    looked = now
    if (!waiting) since = now
    else if (now - Math.max(since, page?.moved ?? 0) > STUCK) {
      if (st.content) return director.giveWay('slow')
      window.clearInterval(id)
      page?.words(NOT_LOADED)
    }
  }, LOOK)
  return () => window.clearInterval(id)
}
