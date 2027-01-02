/**
 * Runs before anything else on the page: tools/page/plugin.ts writes it into index.html, with the lists of
 * files in place of the names in capitals. src/ui/firstScreen.ts says what the rest of the site uses of it.
 */
;(() => {
  const html = document.documentElement
  const isPlain = () => /^#simple\/*$/i.test(location.hash)
  const plain = isPlain()
  html.classList.toggle('is-plain', plain)

  const page = (window.__page = { reloading: false, moved: 0 })
  /** Something arrived or was finished: the loading is not stuck. `share` is how much of it is done. */
  page.progress = (share) => {
    page.moved = performance.now()
    if (share !== undefined) html.style.setProperty('--loaded', share)
  }

  // ── files ──
  const files = new Map()
  const sizes = SCENE_FILES
  const total = Object.values(sizes).reduce((sum, size) => sum + size, 0)
  const got = {}
  const fetchFile = async (path) => {
    const answer = await fetch(path, { priority: 'low' })
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`)
    const reader = answer.body.getReader()
    const parts = []
    got[path] = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return new Blob(parts).arrayBuffer()
      parts.push(value)
      got[path] += value.length
      const first = Object.keys(sizes).reduce((sum, name) => sum + Math.min(sizes[name], got[name] ?? 0), 0)
      // the first view's files are most of the wait; getting them ready to be drawn is the rest
      page.progress(path in sizes ? 0.04 + (0.76 * first) / total : undefined)
    }
  }
  /** One of the site's files, fetched once however many ask for it, and asked for again if the line drops. */
  page.file = (path) => {
    if (!files.has(path)) {
      const again = () => new Promise((wait) => setTimeout(wait, 1200)).then(() => fetchFile(path))
      const file = fetchFile(path).catch(again)
      file.catch(() => {})
      files.set(path, file)
    }
    return files.get(path)
  }

  // what both views need first
  page.content = fetch('data/portfolio.json', { cache: 'no-cache' })
  page.content.catch(() => {})

  // What the first view of the scene needs, asked for before the code that uses it has arrived. Not for the
  // plain page, and not in a browser that cannot draw the scene.
  if (!plain && window.WebGL2RenderingContext) {
    const ask = (rel, href, as) => {
      const link = document.createElement('link')
      link.rel = rel
      link.crossOrigin = ''
      if (as) link.as = as
      link.href = href
      link.onload = () => page.progress()
      document.head.append(link)
    }
    for (const file of SCENE_CODE) ask('modulepreload', file)
    for (const file of SCENE_DECODER) ask('preload', file, 'fetch')
    Object.keys(sizes).forEach(page.file)
  }

  // ── when a file of the page is late, or gone ──
  const STUCK = 20000
  let arrived = false
  let over = false
  /** The page's own words, under this line, in place of a page that cannot be built, or is long in coming. */
  const showWords = (line) => {
    const words = document.getElementById('words') ?? document.body.appendChild(document.createElement('div'))
    words.id = 'words'
    words.innerHTML = document.querySelector('noscript').textContent
    words.querySelector('.words__note').textContent = line
  }
  page.words = (line) => {
    if (over) return
    over = true
    showWords(line)
  }
  /** The page's own script is here and takes over. False if it is too late for that. */
  page.arrive = () => {
    arrived = true
    if (!over) document.getElementById('words')?.remove()
    return !over
  }

  // until that script runs nobody else can tell whether it is coming (after that: src/state/watch.ts)
  new PerformanceObserver(() => page.progress()).observe({ type: 'resource', buffered: true })
  const look = setInterval(() => {
    const stuck = !document.hidden && performance.now() - page.moved > STUCK
    if (stuck && !arrived && !over) showWords('The full site is still loading. Here is what it says, in plain words.')
    if (stuck || arrived) clearInterval(look)
  }, 1000)
  // the way to the one-page view is pressed before there is anything to open it: say that it was heard
  addEventListener('hashchange', () => {
    const line = document.querySelector('.loader__text')
    if (!arrived && line && isPlain()) line.textContent = 'Opening the one-page portfolio'
  })

  /**
   * After a release a browser may hold an old index.html, which asks for files that were replaced: loading the
   * page again brings the new one. Done once for a page; if the same page comes back, it did not help. True if
   * the page is being loaded again.
   */
  const startOver = () => {
    if (page.reloading) return true
    const build = document.querySelector('script[type=module][src]')?.src ?? ''
    try {
      if (navigator.onLine === false || sessionStorage.getItem('reloaded') === build) return false
      sessionStorage.setItem('reloaded', build)
    } catch {
      return false
    }
    page.reloading = true
    location.reload()
    return true
  }

  // (a script of somebody else's, put here by a browser extension or stopped by one, is no loss to the page)
  const own = (address) => address.startsWith(new URL('.', document.baseURI).href)
  addEventListener(
    'error',
    ({ target }) => {
      const needed = (target instanceof HTMLScriptElement && own(target.src)) || (target instanceof HTMLLinkElement && target.rel === 'stylesheet' && own(target.href))
      if (needed && !startOver()) page.words('The full site could not be loaded. Here is what it says, in plain words.')
    },
    true,
  )
  // a part of the site that is fetched later: whoever asked for it has its own answer if this does not help
  addEventListener('vite:preloadError', (e) => {
    if (startOver()) e.preventDefault()
  })
})()
