// The resume as pictures: what the site shows when a visitor asks to see the resume before downloading it.
//   node tools/art/resume.mjs
// Reads which PDF the content names (public/data/portfolio.json, resume.pdf) and writes, beside the PDF, one
// picture for every page and a note of what they were made from (<name>.preview.json). The site shows the
// preview only when that note is there.
// The note holds the PDF's fingerprint. Run again with the same PDF, this does nothing; with a new PDF it
// makes the pictures again. The build runs it first, so a preview never shows an older resume than the PDF.
import sharp from 'sharp'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const site = join(root, 'public')
const WIDTH = 1700 // twice the widest the page is shown

const { resume } = JSON.parse(readFileSync(join(site, 'data', 'portfolio.json'), 'utf8'))
const pdfPath = String(resume?.pdf ?? '').replace(/^\.?\//, '')
if (!/\.pdf$/i.test(pdfPath) || /^[a-z][a-z0-9+.-]*:/i.test(pdfPath) || !existsSync(join(site, pdfPath))) {
  console.log('resume preview: the content names no PDF inside the site; nothing to make')
  process.exit(0)
}

const stem = pdfPath.replace(/\.pdf$/i, '')
const notePath = join(site, `${stem}.preview.json`)
const bytes = readFileSync(join(site, pdfPath))
const sha256 = createHash('sha256').update(bytes).digest('hex')

const made = existsSync(notePath) ? JSON.parse(readFileSync(notePath, 'utf8')) : null
if (made?.sha256 === sha256 && made.pages?.length && made.pages.every((page) => page.src && existsSync(join(site, page.src)))) {
  console.log(`resume preview: up to date (${made.pages.length} page${made.pages.length > 1 ? 's' : ''})`)
  process.exit(0)
}

// pictures of an earlier PDF of this name go first, so a page that no longer exists is not left behind
const folder = dirname(join(site, pdfPath))
for (const file of readdirSync(folder)) {
  if (file.startsWith(`${basename(stem)}.page`) || file === basename(notePath)) rmSync(join(folder, file))
}

const require = createRequire(import.meta.url)
const kit = pathToFileURL(dirname(require.resolve('pdfjs-dist/package.json'))).href
const { getDocument } = await import(`${kit}/legacy/build/pdf.mjs`)
const doc = await getDocument({ data: new Uint8Array(bytes), standardFontDataUrl: `${kit}/standard_fonts/`, cMapUrl: `${kit}/cmaps/`, cMapPacked: true, wasmUrl: `${kit}/wasm/`, iccUrl: `${kit}/iccs/` }).promise

const pages = []
for (let n = 1; n <= doc.numPages; n++) {
  const page = await doc.getPage(n)
  const sheet = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: WIDTH / sheet.width })
  const { canvas, context } = doc.canvasFactory.create(Math.round(viewport.width), Math.round(viewport.height))
  await page.render({ canvasContext: context, canvas, viewport }).promise
  const src = `${stem}.page${n}.webp`
  // text on white: kept exactly, which is also the smaller file
  await sharp(canvas.toBuffer('image/png')).flatten({ background: '#ffffff' }).webp({ lossless: true, effort: 6 }).toFile(join(site, src))
  pages.push({ src, width: canvas.width, height: canvas.height })
}

writeFileSync(notePath, `${JSON.stringify({ pdf: pdfPath, sha256, pages }, null, 2)}\n`)
console.log(`resume preview: ${pages.length} page${pages.length > 1 ? 's' : ''} of ${basename(pdfPath)} written to ${dirname(pdfPath)}/`)
