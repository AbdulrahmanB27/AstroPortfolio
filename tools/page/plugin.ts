import { readFileSync, statSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { transformWithEsbuild, type Plugin, type Rollup } from 'vite'
import { normalizePortfolio, type Portfolio } from '../../src/content/schema'
import { DECODER_FILES, HOME_MODELS } from '../../src/world/homeFiles'

const root = resolve(__dirname, '../..')
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')

const CONTENT = 'public/data/portfolio.json'
const STYLES = ['src/styles/faces.css', 'src/styles/tokens.css', 'src/ui/opening.css']
const WORDS_STYLES = 'tools/page/words.css'
const EARLY_SCRIPT = 'tools/page/early.js'

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const link = (href: string, label: string) => `<a href="${escape(href)}">${escape(label)}</a>`
const isWeb = (url: string) => /^https?:\/\//i.test(url)

/** The first screen as the page's own code will draw it (Identity and Loader in src/ui/Chrome.tsx). */
const firstScreen = ({ profile }: Portfolio) => `<div class="chrome">
      <header class="identity is-on">
        <h1 class="identity__name">${escape(profile.name)}</h1>
        <p class="identity__role">${escape(profile.role)}</p>
        <p class="identity__goal">${escape(profile.tagline)}</p>
      </header>
      <div class="loader" role="status">
        <div class="loader__mark" aria-hidden="true"><span class="loader__orbit"></span><span class="loader__star"></span></div>
        <p class="loader__text">Loading the 3D portfolio</p>
        <div class="loader__bar" aria-hidden="true"><i></i></div>
        <a class="loader__plain" href="#simple">One-page portfolio</a>
      </div>
    </div>`

/** The portfolio in plain words, for a browser without JavaScript. */
const inWords = ({ profile, projects, resume, contact }: Portfolio) => `<main class="words">
        <p class="words__note">The 3D version of this portfolio needs JavaScript. Here is what it says, in plain words.</p>
        <h1>${escape(profile.name)}</h1>
        <p>${escape(profile.role)}</p>
        <p>${escape(profile.tagline)}</p>
        <p>${[...(resume.pdf ? [link(resume.pdf, 'Resume (PDF)')] : []), ...contact.links.filter((l) => isWeb(l.url)).map((l) => link(l.url, l.label))].join(' ')}</p>
        <h2>Projects</h2>
        ${projects
          .filter((p) => !p.placeholder)
          .map((p) => `<h3>${escape(p.title)}</h3><p>${escape(p.summary)}</p>${p.links.length ? `<p>${p.links.map((l) => link(l.url, l.label)).join(' ')}</p>` : ''}`)
          .join('\n        ')}
      </main>`

/** Who the page is about, for search engines. */
function person({ profile, education, contact }: Portfolio, url: string) {
  const record = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: profile.name,
    jobTitle: profile.role.split(' · ')[0],
    description: profile.tagline,
    ...(education[0] && { affiliation: { '@type': 'CollegeOrUniversity', name: education[0].school } }),
    url,
    sameAs: contact.links.map((l) => l.url).filter(isWeb),
  }
  // nothing in a name may close the script it is written in
  return JSON.stringify(record).replace(/</g, '\\u003c')
}

/** Put `text` in the place index.html keeps for it. */
function fill(html: string, place: string, text: string) {
  const mark = `<!-- page:${place} -->`
  if (!html.includes(mark)) throw new Error(`index.html has no place for the page's ${place} (${mark})`)
  return html.replace(mark, () => text)
}

/**
 * Writes into index.html what must be there before any script runs: the first screen with its styles and faces,
 * the portfolio in plain words, and a record of whom the page is about. All of it comes from the content file,
 * so there is one source. Works the same in the dev server and in a build.
 */
export function page(): Plugin {
  let building = false
  const facesIn = (css: string) => [...css.matchAll(/url\((@fontsource[^)]+)\)/g)].map((m) => m[1])

  return {
    name: 'page',
    configResolved(config) {
      building = config.command === 'build'
    },
    buildStart() {
      if (!building) return
      for (const file of facesIn(read(STYLES[0]))) this.emitFile({ type: 'asset', name: basename(file), source: readFileSync(resolve(root, 'node_modules', file)) })
    },
    handleHotUpdate({ file, server }) {
      const own = [CONTENT, ...STYLES, WORDS_STYLES, EARLY_SCRIPT].map((f) => resolve(root, f).replace(/\\/g, '/'))
      if (own.includes(file)) server.ws.send({ type: 'full-reload' })
    },
    transformIndexHtml: {
      order: 'post',
      async handler(html, { path, bundle }) {
        if (path !== '/index.html') return
        const content = normalizePortfolio(JSON.parse(read(CONTENT)))
        const url = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] ?? ''
        const small = async (text: string, name: string) => (await transformWithEsbuild(text, name, { minify: true, target: 'es2022', sourcemap: false })).code.trim()

        const files = Object.values(bundle ?? {})
        const faceUrl = (file: string) => {
          if (!bundle) return `/node_modules/${file}`
          return `./${files.find((f) => f.type === 'asset' && f.names.includes(basename(file)))!.fileName}`
        }
        const faces = facesIn(read(STYLES[0])).map((file) => ({ file, url: faceUrl(file) }))
        let css = STYLES.map(read).join('\n').replace(/@import[^;]+;/g, '')
        for (const face of faces) css = css.replace(face.file, face.url)

        // the scene is a download of its own, which the page asks for early (tools/page/early.js)
        const chunk = (source: string) => files.find((f) => f.type === 'chunk' && f.facadeModuleId && resolve(f.facadeModuleId) === resolve(root, source)) as Rollup.OutputChunk | undefined
        const main = chunk('index.html')
        const world = chunk('src/world/World.tsx')
        const code = world ? [world.fileName, ...world.imports].filter((f) => f !== main?.fileName && !main?.imports.includes(f)) : []
        const early = read(EARLY_SCRIPT)
          .replace('SCENE_CODE', JSON.stringify(code.map((f) => `./${f}`)))
          .replace('SCENE_DECODER', JSON.stringify(DECODER_FILES))
          .replace('SCENE_FILES', JSON.stringify(Object.fromEntries(HOME_MODELS.map((f) => [f, statSync(resolve(root, 'public', f)).size]))))

        html = fill(html, 'person', `<script type="application/ld+json">${person(content, url)}</script>`)
        html = fill(
          html,
          'opening',
          [
            ...faces.map((face) => `<link rel="preload" href="${face.url}" as="font" type="font/woff2" crossorigin />`),
            `<style>${await small(css, 'opening.css')}</style>`,
            `<script>${await small(early, 'early.js')}</script>`,
          ].join('\n    '),
        )
        html = fill(html, 'first-screen', firstScreen(content))
        html = fill(html, 'words', `<style>${await small(read(WORDS_STYLES), 'words.css')}</style>\n      ${inWords(content)}`)

        // the rest of the styles wait their turn behind the first screen, which needs none of them
        const sheets = html.match(/[ \t]*<link rel="stylesheet"[^>]*>\n?/g) ?? []
        for (const sheet of sheets) html = html.replace(sheet, '')
        return html.replace(/([ \t]*)<\/body>/, (end) => `${sheets.join('')}${end}`)
      },
    },
  }
}
